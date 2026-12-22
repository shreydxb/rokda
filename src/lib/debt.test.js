import { describe, it, expect } from 'vitest';
import { debtsWithAccounts, extraPaymentEffect, interestText, minimumOnlyPayoff, minimumOnlyText, orderDebts, payoffMonthLabel, simulatePayoffPlan } from './debt';

// QA / SHR-228: simulatePayoffPlan lost the unused part of a minimum payment
// in the very month it went unused, instead of carrying it into the same
// month's allocation. AED 200 available against AED 200 of total debt should
// clear both in one month, not two.
describe('SHR-228: unused minimum payment is not lost in the payoff month', () => {
  it('published reproduction: two debts totalling the available minimums clear in one month', () => {
    const plan = simulatePayoffPlan(
      [
        { balance: 50, apr_pct: 0, minimum_payment: 100 },
        { balance: 150, apr_pct: 0, minimum_payment: 100 },
      ],
      0,
    );
    expect(plan.months).toBe(1);
  });

  it('includes an already-paid debt without extending the payoff', () => {
    const plan = simulatePayoffPlan(
      [
        { balance: 0, apr_pct: 0, minimum_payment: 100 },
        { balance: 100, apr_pct: 0, minimum_payment: 100 },
      ],
      0,
    );
    expect(plan.months).toBe(1);
  });

  it('reports zero months when every debt is already paid off', () => {
    const plan = simulatePayoffPlan([{ balance: 0, apr_pct: 0, minimum_payment: 100 }], 0);
    expect(plan.months).toBe(0);
  });

  it('detects a payoff that lands exactly on maxMonths', () => {
    // A single debt with a fixed monthly payment and no interest clears in
    // exactly balance / payment months — here, exactly at the cap.
    const plan = simulatePayoffPlan([{ balance: 500, apr_pct: 0, minimum_payment: 100 }], 0, 5);
    expect(plan).not.toBeNull();
    expect(plan.months).toBe(5);
  });

  it('returns null when the debt cannot clear within maxMonths', () => {
    const plan = simulatePayoffPlan([{ balance: 1000, apr_pct: 0, minimum_payment: 100 }], 0, 5);
    expect(plan).toBeNull();
  });
});

describe('debtsWithAccounts', () => {
  const debt = { id: 'd', name: 'Car loan', balance: '40000', apr_pct: 3.5, minimum_payment: 2193, account_id: 'a' };
  const loan = { id: 'a', type: 'loan', currency: 'AED', balance: 38000, balance_aed: 38000, archived_at: null };

  it('owes what the linked account says, and net worth counts it', () => {
    expect(debtsWithAccounts([debt], [loan])[0]).toMatchObject({ balance: 38000, inNetWorth: true, account: loan });
  });

  it('reads a loan entered as a negative balance as the amount owed', () => {
    expect(debtsWithAccounts([debt], [{ ...loan, balance: -38000, balance_aed: -38000 }])[0]).toMatchObject({ balance: 38000, inCredit: false });
  });

  // A card in credit read as owed here while net worth and the bot read it as
  // money held (Planning audit, 0b-D).
  it('reads a card stored below zero as in credit, owing nothing', () => {
    const card = { id: 'a', type: 'credit_card', currency: 'AED', balance: -1500, balance_aed: -1500, archived_at: null };
    expect(debtsWithAccounts([debt], [card])[0]).toMatchObject({ balance: 0, inCredit: true, inNetWorth: true });
    expect(debtsWithAccounts([debt], [{ ...card, balance: 1500, balance_aed: 1500 }])[0]).toMatchObject({ balance: 1500, inCredit: false });
  });

  // Debt payoff gave a linked loan to one partner while net worth gave it to
  // the other (Planning audit, 0b-D).
  it('belongs to whoever its account does', () => {
    const own = { ...debt, is_shared: false, owner_member_id: 'm2' };
    expect(debtsWithAccounts([own], [{ ...loan, is_shared: false, owner_member_id: 'm1' }])[0]).toMatchObject({ is_shared: false, owner_member_id: 'm1' });
    expect(debtsWithAccounts([own], [{ ...loan, is_shared: true, owner_member_id: null }])[0]).toMatchObject({ is_shared: true, owner_member_id: null });
    // With no account, the debt's own owner stands.
    expect(debtsWithAccounts([{ ...own, account_id: null }], [loan])[0]).toMatchObject({ is_shared: false, owner_member_id: 'm2' });
  });

  it('keeps its own balance, outside net worth, with no account or one it cannot value', () => {
    expect(debtsWithAccounts([{ ...debt, account_id: null }], [loan])[0]).toMatchObject({ balance: 40000, inNetWorth: false, account: null });
    expect(debtsWithAccounts([debt], [{ ...loan, archived_at: '2026-09-01T00:00:00Z' }])[0]).toMatchObject({ balance: 40000, inNetWorth: false });
    expect(debtsWithAccounts([debt], [{ ...loan, currency: 'INR', balance_aed: null }])[0]).toMatchObject({ balance: 40000, inNetWorth: false });
  });
});

// A paid-off debt read as clearing in a month, and one clearing after 50
// years as never clearing (Planning audit, 0b-D).
describe('minimumOnlyPayoff: one debt at its minimum', () => {
  const one = (balance, apr_pct, minimum_payment) => minimumOnlyPayoff([{ name: 'Debt', balance, apr_pct, minimum_payment }]);

  it('counts the months paying only the minimum takes', () => {
    expect(one(1200, 0, 100).months).toBe(12);
  });

  it('owes nothing for a balance of 0 or a card in credit', () => {
    expect(one(0, 30, 500).owed).toBe(0);
    expect(one(-200, 30, 500).owed).toBe(0);
  });

  it('never clears when the minimum does not cover the interest', () => {
    const payoff = one(100000, 24, 1000);
    expect(payoff.never).toHaveLength(1);
    expect(payoff.months).toBeNull();
  });

  it('tells a very long debt from one that never clears', () => {
    const payoff = one(100000, 6, 520);
    expect(payoff.tooLong).toHaveLength(1);
    expect(payoff.never).toEqual([]);
    // A long debt with interest that does clear within the 50 years.
    expect(one(100000, 6, 700).months).toBe(252);
  });
});

// Plan's debt card leads with this date (Planning audit, 1.1).
describe('minimumOnlyPayoff', () => {
  const debt = (name, balance, apr_pct, minimum_payment) => ({ name, balance, apr_pct, minimum_payment });

  it('dates a loan paid at its minimum', () => {
    const payoff = minimumOnlyPayoff([debt('Car loan', 12000, 0, 1000)]);
    expect(payoff).toMatchObject({ owed: 1, months: 12, never: [], tooLong: [] });
    expect(payoff.last.name).toBe('Car loan');
    expect(payoffMonthLabel(payoff.months, new Date(2026, 9, 20))).toBe('Oct 2027');
  });

  it('waits for the last debt at its own minimum, not for minimums rolled on', () => {
    const debts = [debt('Card', 1000, 0, 500), debt('Loan', 6000, 0, 500)];
    const payoff = minimumOnlyPayoff(debts);
    expect(payoff.months).toBe(12);
    expect(payoff.last.name).toBe('Loan');
    // Rolling the card's freed minimum onto the loan would say month 7: the
    // two readings differ, and only the first is what the minimums commit.
    expect(simulatePayoffPlan(debts, 0).months).toBe(7);
  });

  it('leaves out what owes nothing, and has no date when nothing is owed', () => {
    expect(minimumOnlyPayoff([debt('Card', 0, 20, 100)])).toEqual({ owed: 0, months: null, last: null, never: [], tooLong: [], interest: 0, byDebt: [] });
    expect(minimumOnlyPayoff([debt('Card', 0, 20, 100), debt('Loan', 1000, 0, 500)])).toMatchObject({ owed: 1, months: 2 });
  });

  it('names a debt whose minimum never clears it, or takes more than 50 years', () => {
    const payoff = minimumOnlyPayoff([debt('Card', 10000, 24, 100), debt('Loan', 70000, 0, 100), debt('Car', 1000, 0, 500)]);
    expect(payoff.never.map((d) => d.name)).toEqual(['Card']);
    expect(payoff.tooLong.map((d) => d.name)).toEqual(['Loan']);
    expect(payoff.months).toBe(2);
  });
});

// Planning audit, 1.4: Debt payoff leads with the date at the minimums and the
// interest still to pay.
describe('minimumOnlyPayoff: interest and words', () => {
  const debt = (name, balance, apr_pct, minimum_payment) => ({ name, balance, apr_pct, minimum_payment });
  const now = new Date(2026, 9, 20);

  it('adds up the interest the minimums pay until each debt clears', () => {
    // 1% a month on 1,000, paying 600: 10 then 4.10 of interest, clear in month 2.
    const payoff = minimumOnlyPayoff([debt('Loan', 1000, 12, 600), debt('Car', 1200, 0, 100)]);
    expect(payoff.interest).toBeCloseTo(14.1, 6);
    expect(payoff.byDebt.map((r) => [r.debt.name, r.months])).toEqual([['Loan', 2], ['Car', 12]]);
    expect(interestText(payoff)).toBe('AED 14 of interest still to pay');
  });

  it('has no interest figure while a debt has no date', () => {
    const payoff = minimumOnlyPayoff([debt('Card', 10000, 24, 100), debt('Car', 1200, 0, 100)]);
    expect(payoff.interest).toBeNull();
    expect(interestText(payoff)).toBeNull();
  });

  it('says the date, or why there is none, in the same words everywhere', () => {
    expect(minimumOnlyText(minimumOnlyPayoff([debt('Car', 1200, 0, 100)]), now)).toBe('Clears about Oct 2027 at the minimum payment');
    expect(minimumOnlyText(minimumOnlyPayoff([debt('Car', 1200, 0, 100), debt('Card', 200, 0, 100)]), now)).toBe('All clear about Oct 2027 at the minimums, Car last');
    expect(minimumOnlyText(minimumOnlyPayoff([debt('Card', 10000, 24, 100)]), now)).toBe("No payoff date: the minimum on Card doesn't cover its interest");
    expect(minimumOnlyText(minimumOnlyPayoff([debt('Car', 0, 0, 100)]), now)).toBe('Nothing owed');
  });
});

// Goals & debts' Extra a month (the revamp, phase 6b): when the debts clear
// with it, what interest is left to pay, and what it saves against the
// minimums alone.
describe('extraPaymentEffect', () => {
  const debts = [
    { id: 'card', name: 'Card', balance: 6000, apr_pct: 30, minimum_payment: 300 },
    { id: 'car', name: 'Car loan', balance: 20000, apr_pct: 6, minimum_payment: 600 },
  ];

  it('is the minimums alone with no extra', () => {
    const effect = extraPaymentEffect(debts, 0);
    const min = minimumOnlyPayoff(debts);
    expect(effect).toMatchObject({ extra: 0, months: min.months, interest: min.interest, saves: null });
  });

  it('clears sooner with an extra, and says what it saves in interest', () => {
    const effect = extraPaymentEffect(debts, 500);
    const min = minimumOnlyPayoff(debts);
    const plan = simulatePayoffPlan(debts, 500);
    expect(effect.months).toBe(plan.months);
    expect(effect.months).toBeLessThan(min.months);
    expect(effect.interest).toBeCloseTo(plan.totalInterest, 6);
    expect(effect.saves).toBeCloseTo(min.interest - plan.totalInterest, 6);
    expect(effect.saves).toBeGreaterThan(0);
  });

  it('has no date when even the extra doesn\'t clear them', () => {
    const effect = extraPaymentEffect([{ id: 'x', name: 'X', balance: 1e9, apr_pct: 30, minimum_payment: 10 }], 1);
    expect(effect).toMatchObject({ extra: 1, months: null, interest: null, saves: null });
  });
});

// The fresh review of 6b: a debt whose minimum never clears it gave the
// band a date, from the debts that do clear.
describe('extraPaymentEffect: a debt that never clears at its minimum', () => {
  const debts = [
    { id: 'card', name: 'Card', balance: 10000, apr_pct: 30, minimum_payment: 100 },
    { id: 'loan', name: 'Loan', balance: 12000, apr_pct: 5, minimum_payment: 1000 },
  ];

  it('has no date at the minimums', () => {
    expect(extraPaymentEffect(debts, 0)).toMatchObject({ months: null, interest: null, saves: null });
  });

  it('dates the extra on its own, against no date at the minimums', () => {
    const effect = extraPaymentEffect(debts, 500);
    expect(effect.months).toBe(simulatePayoffPlan(debts, 500).months);
    expect(effect.minimums.months).toBeNull();
    expect(effect.saves).toBeNull();
  });
});

describe('orderDebts', () => {
  const debts = [
    { id: 'small', balance: '1000', apr_pct: '3', custom_rank: 1 },
    { id: 'dear', balance: '9000', apr_pct: '20', custom_rank: 3 },
    { id: 'mid', balance: '5000', apr_pct: '8', custom_rank: 2 },
  ];
  const ids = (strategy) => orderDebts(debts, strategy).map((d) => d.id);

  it('puts the highest rate first, the smallest balance first for snowball, and falls back to the highest rate', () => {
    expect(ids('avalanche')).toEqual(['dear', 'mid', 'small']);
    expect(ids('snowball')).toEqual(['small', 'mid', 'dear']);
    expect(ids('custom')).toEqual(['dear', 'mid', 'small']);
    expect(debts[0].id).toBe('small');
  });
});
