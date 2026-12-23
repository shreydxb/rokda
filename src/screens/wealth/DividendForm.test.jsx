import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { act } from 'react';
import { renderScreen } from '../../test/renderScreen';

// The dividend functions, answered per name. Each test sets what the
// database says; every call is recorded so a test can check what was sent.
const calls = [];
let answers = {};
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: async (name, args) => {
      calls.push({ name, args });
      const answer = answers[name];
      const data = await (typeof answer === 'function' ? answer(args, calls.filter((c) => c.name === name).length) : answer);
      // An Error stands for a call that got no answer.
      if (data instanceof Error) return { data: null, error: { message: data.message } };
      return { data: data ?? null, error: null };
    },
  },
}));

const { default: DividendForm } = await import('./DividendForm');
const { shortDate } = await import('../../lib/dividends');

const ABC = { id: 'h-abc', name: 'ABC', currency: 'USD', asset_class: 'us_equity', dividend_tax_pct: 30 };
const ACCOUNTS = [
  { id: 'f-usd', name: 'Dollar funds', type: 'broker_funds', currency: 'USD', balance: 100, balance_as_of: '2026-10-20T00:00:00+04:00', archived_at: null },
  { id: 'a-bank', name: 'Bank', type: 'checking', currency: 'USD', balance: 0, balance_as_of: null, archived_at: null },
  { id: 'f-inr', name: 'Rupee funds', type: 'broker_funds', currency: 'INR', balance: 0, balance_as_of: null, archived_at: null },
];
const EARNED = {
  id: 'd-1', holding_id: 'h-abc', currency: 'USD', status: 'earned', ex_date: '2026-10-15', pay_date: '2026-10-20', credited_on: null, units: 40, per_share: 0.25,
  tax_pct: 30, expected_gross: 10, expected_tax: 3, expected_fees: 0, expected_net: 7, version: 2, paid_into_account_id: 'f-usd', event_id: 'e-1',
};
const CONFIRMATIONS = { 'f-usd': '2026-10-19 20:00:00+00' };
const preview = (over = {}) => ({
  ok: true, dividend: { ...EARNED, status: 'received', received_net: 7, credited_on: '2026-10-20' },
  movements: [{ account_id: 'f-usd', account_name: 'Dollar funds', currency: 'USD', delta: 7, balance_after: 107 }],
  confirmations: CONFIRMATIONS, version: 2, asks: null, warnings: [], ...over,
});

beforeEach(() => {
  calls.length = 0;
  answers = {};
  cleanup();
});

function open({ dividend = EARNED, action = 'record', onSaved = vi.fn().mockResolvedValue(undefined), onCancel = vi.fn() } = {}) {
  renderScreen(<DividendForm holding={ABC} dividend={dividend} action={action} accounts={ACCOUNTS} onCancel={onCancel} onSaved={onSaved} />);
  return { onSaved, onCancel };
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (name) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const saveButton = () => screen.getByRole('button', { name: 'Save dividend' });

// The outside review, E-01: a check that comes back after the figures were
// changed is about figures no longer on screen, so it is dropped, and Save
// stays off until the figures shown are checked.
describe('a check answered after the figures changed', () => {
  it('does not offer to save the figures it checked', async () => {
    let release;
    answers.preview_dividend = () => new Promise((resolve) => {
      release = () => resolve(preview());
    });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    type('Fees (USD)', '0.2');
    await act(async () => {
      release();
    });
    expect(screen.getByRole('button', { name: 'Save dividend' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Check' }).disabled).toBe(false);
  });
});

describe('DividendForm: recording one that arrived', () => {
  it('checks the change with the database and says what it does to the fund', async () => {
    answers.preview_dividend = preview();
    open();
    expect(saveButton().disabled).toBe(true);
    await press('Check');
    expect(calls).toEqual([{ name: 'preview_dividend', args: { p_dividend_id: 'd-1', p_change: { action: 'record' } } }]);
    expect(screen.getByText('Net USD 7.00')).toBeTruthy();
    expect(screen.getByText('Adds USD 7.00 to Dollar funds')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('saves what was checked, on the version and confirmations it was checked against', async () => {
    answers.preview_dividend = preview();
    answers.save_dividend = { ok: true };
    const { onSaved } = open();
    await press('Check');
    await press('Save dividend');
    expect(calls.at(-1)).toEqual({
      name: 'save_dividend',
      args: { p_dividend_id: 'd-1', p_change: { action: 'record' }, p_expected_version: 2, p_expected_confirmations: CONFIRMATIONS },
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('sends a credit date or received figures only when they were given', async () => {
    answers.preview_dividend = preview();
    open();
    expect(screen.getByLabelText('Credited on').value).toBe('2026-10-20');
    type('Credited on', '2026-10-22');
    type('Tax withheld (USD)', '2.5');
    await press('Check');
    expect(calls[0].args.p_change).toEqual({ action: 'record', credited_on: '2026-10-22', received_tax: 2.5 });
  });

  it('asks whether it was already in a balance confirmed on or after it, and saves only with an answer', async () => {
    // The day the question names is the preview's own, not the screen's copy
    // of the fund, which may be older.
    answers.preview_dividend = (args) =>
      args.p_change.already_included === undefined ? preview({ asks: 'already_included', asks_confirmed_on: '2026-10-21' }) : preview({ movements: [] });
    answers.save_dividend = { ok: true };
    open();
    await press('Check');
    expect(saveButton().disabled).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByLabelText(`Already in the balance confirmed on ${shortDate('2026-10-21')}`));
    });
    expect(calls.at(-1).args.p_change).toEqual({ action: 'record', already_included: true });
    expect(screen.getByText('Moves no balance')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
    await press('Save dividend');
    expect(calls.at(-1).args.p_change).toEqual({ action: 'record', already_included: true });
  });

  // SHR-418: the answer is about the confirmation the question named. The
  // fund confirmed again since (twice on one day, so the date alone does not
  // tell them apart), the answer is asked again rather than saved against the
  // newer confirmation.
  it('asks again when the fund was confirmed again after the question, even on the same day', async () => {
    const FIRST = { 'f-usd': '2026-10-21 05:00:00+00' };
    const SECOND = { 'f-usd': '2026-10-21 09:00:00+00' };
    let stamps = FIRST;
    answers.preview_dividend = (args) =>
      args.p_change.already_included === undefined
        ? preview({ asks: 'already_included', asks_confirmed_on: '2026-10-21', confirmations: stamps })
        : preview({ movements: [], confirmations: stamps });
    answers.save_dividend = { ok: true };
    const { onSaved } = open();
    await press('Check');
    // A member confirms the fund again before this one answers.
    stamps = SECOND;
    await act(async () => {
      fireEvent.click(screen.getByLabelText(`Already in the balance confirmed on ${shortDate('2026-10-21')}`));
    });
    expect(screen.getByText('The fund\'s balance was confirmed again since you were asked. Answer again for that confirmation.')).toBeTruthy();
    expect(screen.getByLabelText(`Already in the balance confirmed on ${shortDate('2026-10-21')}`).checked).toBe(false);
    expect(saveButton().disabled).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Arrived after it'));
    });
    expect(saveButton().disabled).toBe(false);
    await press('Save dividend');
    const saved = calls.find((c) => c.name === 'save_dividend');
    expect(saved.args.p_change).toEqual({ action: 'record', already_included: false });
    expect(saved.args.p_expected_confirmations).toEqual(SECOND);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('clears the check when a field changes', async () => {
    answers.preview_dividend = preview();
    open();
    await press('Check');
    expect(saveButton().disabled).toBe(false);
    type('Fees (USD)', '0.2');
    expect(saveButton().disabled).toBe(true);
    expect(screen.queryByText('Adds USD 7.00 to Dollar funds')).toBeNull();
  });

  it('shows a refusal in words and keeps what was typed', async () => {
    answers.preview_dividend = preview();
    answers.save_dividend = { ok: false, error: 'stale' };
    const { onSaved } = open();
    type('Fees (USD)', '0.2');
    await press('Check');
    await press('Save dividend');
    expect(screen.getByRole('alert').textContent).toBe('This dividend changed since you opened it. Check it again.');
    expect(screen.getByLabelText('Fees (USD)').value).toBe('0.2');
    expect(saveButton().disabled).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('DividendForm: fixing, skipping and adding', () => {
  it('fixes the amount, the withholding and where it is paid', async () => {
    answers.preview_dividend = preview();
    open({ action: 'fix' });
    // Only funds and accounts in the dividend's currency can take it.
    const options = [...screen.getByLabelText('Paid into').querySelectorAll('option')].map((o) => o.textContent);
    expect(options).toEqual(['Dollar funds', 'Bank']);
    type('Amount per share (USD)', '0.3');
    type('Withholding (%)', '25');
    type('Paid into', 'a-bank');
    await press('Check');
    expect(calls[0].args.p_change).toEqual({ action: 'fix', per_share: 0.3, tax_pct: 25, paid_into_account_id: 'a-bank' });
  });

  it('skips one that never came, after checking what it moves', async () => {
    answers.preview_dividend = preview({ movements: [] });
    open({ action: 'skip' });
    expect(screen.queryByLabelText('Credited on')).toBeNull();
    await press('Check');
    expect(calls[0].args).toEqual({ p_dividend_id: 'd-1', p_change: { action: 'skip' } });
    expect(screen.getByText('Moves no balance')).toBeTruthy();
  });

  it('adds one the feed missed', async () => {
    answers.preview_dividend = preview({ version: 0 });
    answers.save_dividend = { ok: true };
    open({ dividend: null, action: 'add' });
    type('Ex-date', '2026-06-12');
    type('Units held on the ex-date', '40');
    type('Amount per share (USD)', '0.25');
    await press('Check');
    expect(calls[0].args).toEqual({
      p_dividend_id: null,
      p_change: { action: 'add', id: expect.any(String), holding_id: 'h-abc', ex_date: '2026-06-12', units: 40, per_share: 0.25, tax_pct: 30, paid_into_account_id: 'f-usd' },
    });
    await press('Save dividend');
    expect(calls.at(-1).args.p_dividend_id).toBeNull();
  });

  // Round 2 of the outside review (C2-1): the form names the dividend it
  // adds once, when it opens, so a save sent again after a lost answer finds
  // the first instead of recording it twice.
  it('sends the same id for the dividend it adds, check after check and save after save', async () => {
    answers.preview_dividend = preview({ version: 0 });
    // The first save's answer is lost; the member saves again.
    answers.save_dividend = (_args, n) => (n === 1 ? { ok: false, error: 'timeout' } : { ok: true, existing: true });
    open({ dividend: null, action: 'add' });
    type('Credited on (blank if not yet)', '2026-10-20');
    type('Units held on the ex-date', '40');
    type('Amount per share (USD)', '0.25');
    await press('Check');
    await press('Save dividend');
    await press('Check');
    await press('Save dividend');
    const ids = calls.map((c) => c.args.p_change.id);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  // The fresh review of round 2: a check sent after a save whose answer was
  // lost finds the dividend already saved. Offering Save then would close the
  // form as saved and drop any figures changed since, without a word.
  it('says when the dividend it adds was saved already, and offers no Save', async () => {
    answers.preview_dividend = preview({ version: 1, existing: true, movements: [] });
    open({ dividend: null, action: 'add' });
    type('Credited on (blank if not yet)', '2026-10-20');
    type('Units held on the ex-date', '40');
    type('Amount per share (USD)', '0.25');
    await press('Check');
    expect(screen.getByText(/already saved/)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  it('asks for the figures an added dividend needs before checking', async () => {
    open({ dividend: null, action: 'add' });
    await press('Check');
    expect(calls).toEqual([]);
    expect(screen.getByText('Enter the ex-date or the day it was credited.')).toBeTruthy();
    expect(screen.getByText('Enter the units held.')).toBeTruthy();
  });
});

// SHR-450: a save that got no answer may have gone through, so the form says
// it can't tell, and leaving it reloads the dividends.
describe('DividendForm: a save that got no answer', () => {
  const saveWithNoAnswer = async (options) => {
    answers.preview_dividend = preview();
    answers.save_dividend = new Error('Failed to fetch');
    const handlers = open(options);
    await press('Check');
    await press('Save dividend');
    return handlers;
  };

  it("says it can't tell whether it was saved, and Back reloads", async () => {
    const { onSaved, onCancel } = await saveWithNoAnswer();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't tell whether this dividend was saved (Failed to fetch). Check it again before saving.");
    expect(saveButton().disabled).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    await press('Back to dividends');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('sends the member back to the list when checking again finds the dividend has moved on', async () => {
    await saveWithNoAnswer();
    answers.preview_dividend = { ok: false, error: 'wrong_status' };
    await press('Check');
    expect(screen.getByRole('alert').textContent).toBe('This dividend has changed, so your save probably went through. Go back to dividends to see it.');
  });

  it("still says the save may have gone through when the check gets no answer either", async () => {
    await saveWithNoAnswer();
    answers.preview_dividend = new Error('Failed to fetch');
    await press('Check');
    expect(screen.getByRole('alert').textContent).toBe("Couldn't check this dividend: Failed to fetch. Your save may still have gone through.");
  });

  // A fix never puts a dividend in a state that refuses the same fix again,
  // so a refusal means something else changed it.
  it('does not credit a fix with a change it cannot have made', async () => {
    await saveWithNoAnswer({ action: 'fix' });
    answers.preview_dividend = { ok: false, error: 'wrong_status' };
    await press('Check');
    expect(screen.getByRole('alert').textContent).toBe('This dividend has changed since you opened it. Go back to dividends to see it.');
  });

  it('leaves without a reload when nothing was sent', async () => {
    const { onSaved, onCancel } = open();
    await press('Back to dividends');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
  });
});
