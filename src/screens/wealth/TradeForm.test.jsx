import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { act } from 'react';
import { renderScreen } from '../../test/renderScreen';
import { householdToday } from '../../lib/day';

// The trade functions, answered per name. Each test sets what the database
// says; every call is recorded so a test can check exactly what was sent.
const calls = [];
let answers = {};
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    rpc: async (name, args) => {
      calls.push({ name, args });
      const answer = answers[name];
      const data = await (typeof answer === 'function' ? answer(args, calls.filter((c) => c.name === name).length) : answer);
      // An Error stands for a call whose answer never came back.
      if (data instanceof Error) return { data: null, error: { message: data.message } };
      return { data: data ?? null, error: null };
    },
  },
}));

const { default: TradeForm } = await import('./TradeForm');

const TODAY = householdToday();
const ABC = { id: 'h-abc', name: 'ABC', currency: 'USD', asset_class: 'us_equity', quantity: 15, avg_price: 110, current_price: 140, trades_version: 3, funds_account_id: 'f-usd' };
const XYZ = { id: 'h-xyz', name: 'XYZ', currency: 'INR', asset_class: 'india_equity', quantity: 4, avg_price: 1000, current_price: 1100, trades_version: 2, funds_account_id: 'f-inr' };
const fund = (id, name, currency, extra = {}) => ({ id, name, type: 'broker_funds', currency, balance: 1000, balance_as_of: '2026-10-01T00:00:00Z', archived_at: null, ...extra });
const ACCOUNTS = [
  fund('f-other', 'Other broker funds', 'USD'),
  fund('f-usd', 'Dollar broker funds', 'USD'),
  fund('f-closed', 'Closed broker funds', 'USD', { archived_at: '2026-09-01T00:00:00Z' }),
  fund('f-inr', 'Rupee broker funds', 'INR'),
  { id: 'a-bank', name: 'Bank', type: 'checking', currency: 'USD', balance: 0, balance_as_of: null, archived_at: null },
];
const SALE_EFFECT = {
  ok: true, units: 6, price: 150, fees: 1, tax_withheld: 0, trades_version: 3, units_before: 15, avg_before: 110,
  holding_units_after: 9, holding_avg_after: 110, realised: 239, funds_account_id: 'f-usd', funds_delta: 899,
  funds_balance_after: 1899, confirmations: { 'f-usd': '2026-10-01 00:00:00+00' }, warnings: [],
};

beforeEach(() => {
  calls.length = 0;
  answers = {};
  cleanup();
});

function open(holding = ABC, { accounts = ACCOUNTS, onSaved = vi.fn().mockResolvedValue(undefined), onCancel = vi.fn() } = {}) {
  renderScreen(<TradeForm holding={holding} trade={null} trades={[]} accounts={accounts} onCancel={onCancel} onSaved={onSaved} />);
  return { onSaved, onCancel };
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function check() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
  });
}
async function save() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save trade' }));
  });
}
function fillSale() {
  fireEvent.click(screen.getByRole('button', { name: 'Sell' }));
  type('Units traded', '6');
  type('Price (USD)', '150');
  type('Brokerage (USD)', '1');
}

// The outside review, E-01: a check that comes back after the figures were
// changed is about figures no longer on screen, so it is dropped, and Save
// stays off until the figures shown are checked.
describe('a check answered after the figures changed', () => {
  it('does not offer to save the figures it checked', async () => {
    let release;
    answers.preview_trade = () => new Promise((resolve) => {
      release = () => resolve(SALE_EFFECT);
    });
    open();
    fillSale();
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    type('Units traded', '7');
    await act(async () => {
      release();
    });
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Check' }).disabled).toBe(false);
  });
});

describe('TradeForm: recording a trade', () => {
  it('checks a sale with the database and shows what it would do', async () => {
    answers.preview_trade = SALE_EFFECT;
    open();
    expect(screen.getByLabelText('Date').value).toBe(TODAY);
    fillSale();
    await check();
    expect(calls).toEqual([{
      name: 'preview_trade',
      args: { p_holding_id: 'h-abc', p_kind: 'sell', p_trade_date: TODAY, p_units: 6, p_price: 150, p_fees: 1, p_tax_withheld: 0, p_traded_at: null, p_funds_account_id: 'f-usd', p_replace_trade_id: null, p_new_trade_id: expect.any(String) },
    }]);
    expect(screen.getByText('ABC: 15 → 9 shares, average USD 110.00')).toBeTruthy();
    expect(screen.getByText('Profit USD 239.00')).toBeTruthy();
    expect(screen.getByText('Dollar broker funds +USD 899.00')).toBeTruthy();
  });

  it('shows the average moving on a buy', async () => {
    answers.preview_trade = { ...SALE_EFFECT, units: 5, price: 130, fees: 0, units_before: 10, avg_before: 100, holding_units_after: 15, holding_avg_after: 110, realised: null, funds_delta: -650 };
    open();
    type('Units traded', '5');
    type('Price (USD)', '130');
    await check();
    expect(screen.getByText('ABC: 10 → 15 shares, average USD 100.00 → USD 110.00')).toBeTruthy();
    expect(screen.getByText('Dollar broker funds -USD 650.00')).toBeTruthy();
    expect(screen.queryByText(/^Profit/)).toBeNull();
  });

  it('saves exactly the checked trade, on the version and fund confirmation it was checked against', async () => {
    answers.preview_trade = SALE_EFFECT;
    answers.record_trade = { ...SALE_EFFECT, trade_id: 't-new', trades_version: 4 };
    const { onSaved } = open();
    fillSale();
    await check();
    await save();
    const record = calls.find((c) => c.name === 'record_trade');
    expect(record.args).toEqual({
      p_holding_id: 'h-abc', p_kind: 'sell', p_trade_date: TODAY, p_units: 6, p_price: 150, p_fees: 1, p_tax_withheld: 0, p_traded_at: null, p_funds_account_id: 'f-usd',
      p_expected_version: 3, p_expected_confirmations: { 'f-usd': '2026-10-01 00:00:00+00' }, p_tax_to_confirm: false, p_new_trade_id: calls[0].args.p_new_trade_id,
    });
    // A member's trade is the app's: only the bot passes either of these.
    expect(record.args).not.toHaveProperty('p_source');
    expect(record.args).not.toHaveProperty('p_proposal_id');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('clears the check when a figure changes, and will not save until checked again', async () => {
    answers.preview_trade = SALE_EFFECT;
    open();
    fillSale();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    await check();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(false);
    type('Price (USD)', '151');
    expect(screen.queryByText('Profit USD 239.00')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
  });

  it('says what is missing before asking the database', async () => {
    open();
    await check();
    expect(screen.getByText('Enter the units.')).toBeTruthy();
    expect(screen.getByText('Enter the price.')).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('says which date a sale would oversell on', async () => {
    answers.preview_trade = { ok: false, error: 'exceeds_units', entry_id: 'new' };
    open();
    fillSale();
    type('Date', '2026-10-24');
    await check();
    expect(screen.getByText('This would sell more ABC than was held on 24 Oct. Nothing was saved.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
  });

  it('refuses a save the holding moved under, and asks to check again', async () => {
    // A trade from Telegram lands between the check and the save.
    answers.preview_trade = (args, n) => ({ ...SALE_EFFECT, trades_version: n === 1 ? 3 : 4 });
    answers.record_trade = (args) => (args.p_expected_version === 3 ? { ok: false, error: 'stale', trades_version: 4 } : { ...SALE_EFFECT, trade_id: 't-new', trades_version: 5 });
    const { onSaved } = open();
    fillSale();
    await check();
    await save();
    expect(screen.getByText('ABC changed since you checked this trade. Check it again. Nothing was saved.')).toBeTruthy();
    expect(screen.queryByText('Profit USD 239.00')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    // What was typed is kept, so checking again needs no retyping.
    expect(screen.getByLabelText('Units traded').value).toBe('6');
    expect(onSaved).not.toHaveBeenCalled();
    await check();
    await save();
    expect(calls.filter((c) => c.name === 'record_trade').map((c) => c.args.p_expected_version)).toEqual([3, 4]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('refuses a save a fund confirmation came between, and asks to check again', async () => {
    answers.preview_trade = SALE_EFFECT;
    answers.record_trade = { ok: false, error: 'fund_confirmed_since' };
    const { onSaved } = open();
    fillSale();
    await check();
    await save();
    expect(screen.getByText('The fund\'s balance was confirmed since you checked this trade. Check it again. Nothing was saved.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
  });

  // SHR-418: the save went through but its answer was lost. The form cannot
  // say nothing was saved; the trade keeps the id it was given when the form
  // opened, so checking again finds it, and nothing is booked twice.
  it('says when it cannot tell whether a save went through, and finds the trade when checked again', async () => {
    answers.preview_trade = (args, n) => (n === 1 ? SALE_EFFECT : { ok: false, error: 'already_recorded', trade_id: args.p_new_trade_id });
    answers.record_trade = new Error('Failed to fetch');
    const { onSaved, onCancel } = open();
    fillSale();
    await check();
    await save();
    expect(screen.getByText('Couldn\'t tell whether this trade was saved (Failed to fetch). Check it again before saving: if it was saved, the check says so.')).toBeTruthy();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    await check();
    // Enter in a field checks no more once the trade is known to be saved.
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText('Units traded'), { key: 'Enter' });
    });
    expect(calls.filter((c) => c.name === 'preview_trade')).toHaveLength(2);
    const previews = calls.filter((c) => c.name === 'preview_trade');
    expect(previews[1].args.p_new_trade_id).toBe(previews[0].args.p_new_trade_id);
    expect(screen.getByText('This trade was saved already: the answer to the first save was lost on the way back. Go back to trades to see it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    // Back reloads the screen, so the trades show the one that was saved.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to trades' }));
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.name === 'record_trade')).toHaveLength(1);
  });

  // A check that fails too says nothing about the save before it (SHR-476).
  it('does not say nothing was saved when the check after an unclear save gets no answer either', async () => {
    answers.preview_trade = (args, n) => (n === 1 ? SALE_EFFECT : new Error('Failed to fetch'));
    answers.record_trade = new Error('Failed to fetch');
    open();
    fillSale();
    await check();
    await save();
    await check();
    expect(screen.getByText('Couldn\'t check this trade: Failed to fetch. Your save may still have gone through.')).toBeTruthy();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
  });

  // Leaving a form whose save got no answer reloads the trades, so a trade
  // that was saved shows, and is not recorded again from a fresh form.
  it('reloads the trades when Back leaves a save that got no answer', async () => {
    answers.preview_trade = SALE_EFFECT;
    answers.record_trade = new Error('Failed to fetch');
    const { onSaved, onCancel } = open();
    fillSale();
    await check();
    await save();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to trades' }));
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  // The first save can land only after the second check, whose figures may
  // differ: the trade kept is the first one, so the form says so rather than
  // closing as if what is on screen were saved.
  it('says so when a save sent again finds the trade already saved, and Back reloads', async () => {
    answers.preview_trade = SALE_EFFECT;
    answers.record_trade = (args, n) => (n === 1 ? new Error('Failed to fetch') : { ok: false, error: 'already_recorded', trade_id: args.p_new_trade_id });
    const { onSaved, onCancel } = open();
    fillSale();
    await check();
    await save();
    await check();
    await save();
    const records = calls.filter((c) => c.name === 'record_trade');
    expect(records[1].args.p_new_trade_id).toBe(records[0].args.p_new_trade_id);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText('This trade was saved already: the answer to the first save was lost on the way back. Go back to trades to see it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Check' }).disabled).toBe(true);
    // An edit leaves the reason Check and Save are off on screen.
    type('Units traded', '7');
    expect(screen.getByText('This trade was saved already: the answer to the first save was lost on the way back. Go back to trades to see it.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to trades' }));
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('marks a rupee sale with no tax as to confirm', async () => {
    answers.preview_trade = { ...SALE_EFFECT, units: 1, price: 1200, fees: 20, units_before: 4, avg_before: 1000, holding_units_after: 3, holding_avg_after: 1000, realised: 180, funds_account_id: 'f-inr', funds_delta: 1180 };
    answers.record_trade = { ok: true, trade_id: 't-new', trades_version: 3 };
    open(XYZ);
    fireEvent.click(screen.getByRole('button', { name: 'Sell' }));
    type('Units traded', '1');
    type('Price (INR)', '1200');
    type('Brokerage (INR)', '20');
    expect(screen.getByLabelText('Tax withheld (leave blank if not known yet)').value).toBe('');
    await check();
    expect(screen.getByText('Tax: to confirm from the broker\'s statement.')).toBeTruthy();
    await save();
    expect(calls.find((c) => c.name === 'record_trade').args).toMatchObject({ p_tax_withheld: 0, p_tax_to_confirm: true, p_funds_account_id: 'f-inr' });
  });

  it('offers only open Broker funds in the holding\'s currency, the holding\'s own first', () => {
    open();
    const options = within(screen.getByLabelText('Fund')).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Dollar broker funds', 'Other broker funds']);
    expect(screen.getByLabelText('Fund').value).toBe('f-usd');
  });

  it('says when there is no fund to trade through', () => {
    open(ABC, { accounts: [fund('f-inr', 'Rupee broker funds', 'INR')] });
    expect(screen.getByText('There is no USD Broker funds account. Add one in Accounts.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check' }).disabled).toBe(true);
  });

  it('records a split with no price or brokerage', async () => {
    answers.preview_trade = { ...SALE_EFFECT, units: 10, price: null, fees: 0, units_before: 15, avg_before: 110, holding_units_after: 150, holding_avg_after: 11, realised: null, funds_account_id: null, funds_delta: 0 };
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(screen.getByRole('button', { name: 'Split' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByLabelText('Price (USD)')).toBeNull();
    expect(screen.queryByLabelText('Brokerage (USD)')).toBeNull();
    expect(screen.queryByLabelText('Fund')).toBeNull();
    type('New units per old unit', '10');
    await check();
    expect(calls[0].args).toMatchObject({ p_kind: 'split', p_units: 10, p_price: null, p_fees: 0, p_funds_account_id: null });
    expect(screen.getByText('ABC: 15 → 150 shares, average USD 110.00 → USD 11.00')).toBeTruthy();
  });

  it('warns about an unconfirmed fund in the words the preview gives', async () => {
    answers.preview_trade = { ...SALE_EFFECT, realised: null, funds_delta: -650, funds_balance_after: -650, warnings: ['fund_below_zero'] };
    open(ABC, { accounts: [fund('f-usd', 'Dollar broker funds', 'USD', { balance: 0, balance_as_of: null })] });
    type('Units traded', '5');
    type('Price (USD)', '130');
    await check();
    expect(screen.getByText('Dollar broker funds has no confirmed balance yet, so it would show USD -650.00 until you set it.')).toBeTruthy();
  });

  it('runs the check on Enter instead of submitting the holding around it', async () => {
    answers.preview_trade = SALE_EFFECT;
    open();
    fillSale();
    let notPrevented;
    await act(async () => {
      notPrevented = fireEvent.keyDown(screen.getByLabelText('Price (USD)'), { key: 'Enter' });
    });
    expect(notPrevented).toBe(false);
    expect(calls.map((c) => c.name)).toEqual(['preview_trade']);
  });

  it('will not save twice while the screen reloads after a save', async () => {
    answers.preview_trade = SALE_EFFECT;
    answers.record_trade = { ...SALE_EFFECT, trade_id: 't-new', trades_version: 4 };
    // The reload the save asks for is still running.
    open(ABC, { onSaved: vi.fn(() => new Promise(() => {})) });
    fillSale();
    await check();
    await save();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    await save();
    expect(calls.filter((c) => c.name === 'record_trade')).toHaveLength(1);
  });

  it('announces the preview through a region that was there before it', async () => {
    answers.preview_trade = SALE_EFFECT;
    open();
    const region = document.querySelector('[aria-live="polite"]');
    expect(region).toBeTruthy();
    expect(region.textContent).toBe('');
    fillSale();
    await check();
    expect(region.textContent).toContain('Profit USD 239.00');
  });

  it('goes back to the list without saving', () => {
    const { onCancel } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Back to trades' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('TradeForm: fixing a trade', () => {
  const BUY = { id: 't-buy', holding_id: 'h-abc', kind: 'buy', trade_date: '2026-10-28', traded_at: '2026-10-28T09:30:00Z', created_at: '2026-10-28T10:00:00Z', units: 5, price: 130, fees: 2, tax_withheld: 0, tax_to_confirm: false, funds_account_id: 'f-usd', note: 'typed in the app', realised: null };
  const OPENING = { ...BUY, id: 't-open', kind: 'opening', trade_date: '2026-10-27', traded_at: null, units: 10, price: 100, fees: 0, funds_account_id: null, note: null };
  const SELL = { ...BUY, id: 't-sell', kind: 'sell', trade_date: '2026-10-29', traded_at: null, units: 6, price: 150, fees: 1, realised: 239, note: null };
  const fix = (trade, extra = {}) => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    renderScreen(<TradeForm holding={ABC} trade={trade} trades={[OPENING, BUY, SELL]} accounts={ACCOUNTS} onCancel={vi.fn()} onSaved={onSaved} {...extra} />);
    return { onSaved };
  };

  it('fixes a trade through the database, keeping its time and note', async () => {
    answers.preview_trade = { ...SALE_EFFECT, realised: null, units_before: 9, holding_units_after: 9, holding_avg_after: 110.4, funds_delta: -5 };
    answers.fix_trade = { ok: true, trade_id: 't-buy', trades_version: 4 };
    const { onSaved } = fix(BUY);
    expect(screen.queryByRole('group', { name: 'Kind of trade' })).toBeNull();
    expect(screen.getByLabelText('Units traded').value).toBe('5');
    expect(screen.getByLabelText('Price (USD)').value).toBe('130');
    expect(screen.getByLabelText('Brokerage (USD)').value).toBe('2');
    type('Price (USD)', '131');
    await check();
    expect(calls[0]).toEqual({
      name: 'preview_trade',
      args: { p_holding_id: 'h-abc', p_kind: 'buy', p_trade_date: '2026-10-28', p_units: 5, p_price: 131, p_fees: 2, p_tax_withheld: 0, p_traded_at: '2026-10-28T09:30:00Z', p_funds_account_id: 'f-usd', p_replace_trade_id: 't-buy' },
    });
    await save();
    expect(calls.find((c) => c.name === 'fix_trade').args).toEqual({
      p_trade_id: 't-buy', p_trade_date: '2026-10-28', p_units: 5, p_price: 131, p_fees: 2, p_tax_withheld: 0,
      p_traded_at: '2026-10-28T09:30:00Z', p_funds_account_id: 'f-usd', p_tax_to_confirm: false, p_note: 'typed in the app', p_expected_version: 3,
      p_expected_confirmations: { 'f-usd': '2026-10-01 00:00:00+00' },
    });
    expect(calls.find((c) => c.name === 'fix_trade').args).not.toHaveProperty('p_new_trade_id');
    expect(calls.some((c) => c.name === 'record_trade')).toBe(false);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('says when it cannot tell whether a fix went through', async () => {
    answers.preview_trade = { ...SALE_EFFECT, realised: null, funds_delta: -5 };
    answers.fix_trade = new Error('Failed to fetch');
    const { onSaved } = fix(BUY);
    type('Price (USD)', '131');
    await check();
    await save();
    expect(screen.getByText('Couldn\'t tell whether this fix was saved (Failed to fetch). Check it again before saving: saving the same figures twice changes nothing more.')).toBeTruthy();
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save trade' }).disabled).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
  });

  // SHR-418: kept at its old instant, a trade moved past a fund's
  // confirmation would still count as before it.
  it('moves a timed trade\'s time with its date, keeping the time of day', async () => {
    answers.preview_trade = { ...SALE_EFFECT, realised: null, funds_delta: -652 };
    answers.fix_trade = { ok: true, trade_id: 't-buy', trades_version: 4 };
    fix(BUY);
    type('Date', '2026-10-30');
    await check();
    expect(calls[0].args.p_traded_at).toBe('2026-10-30T09:30:00.000Z');
    await save();
    expect(calls.find((c) => c.name === 'fix_trade').args.p_traded_at).toBe('2026-10-30T09:30:00.000Z');
  });

  it('lets an opening entry change its units and price, not its date', async () => {
    answers.preview_trade = { ...SALE_EFFECT, realised: null, funds_account_id: null, funds_delta: 0 };
    answers.fix_trade = { ok: true, trade_id: 't-open', trades_version: 4 };
    fix(OPENING);
    expect(screen.getByLabelText('Date').readOnly).toBe(true);
    expect(screen.queryByLabelText('Brokerage (USD)')).toBeNull();
    expect(screen.queryByLabelText('Fund')).toBeNull();
    type('Units traded', '12');
    await check();
    expect(calls[0].args).toMatchObject({ p_kind: 'opening', p_units: 12, p_price: 100, p_fees: 0, p_funds_account_id: null, p_replace_trade_id: 't-open' });
    await save();
    expect(calls.find((c) => c.name === 'fix_trade').args).toMatchObject({ p_trade_id: 't-open', p_trade_date: '2026-10-27', p_units: 12, p_funds_account_id: null, p_note: null });
  });

  it('keeps a rupee sale\'s tax confirmed as none when fixing something else', async () => {
    // A loss-making Indian sale has no tax withheld, and that was confirmed.
    const rupeeSale = { ...SELL, id: 't-xyz', holding_id: 'h-xyz', price: 900, units: 1, fees: 20, realised: -120, tax_withheld: 0, tax_to_confirm: false, funds_account_id: 'f-inr' };
    answers.preview_trade = { ...SALE_EFFECT, funds_account_id: 'f-inr', realised: -125 };
    answers.fix_trade = { ok: true, trade_id: 't-xyz', trades_version: 3 };
    renderScreen(<TradeForm holding={XYZ} trade={rupeeSale} trades={[rupeeSale]} accounts={ACCOUNTS} onCancel={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.getByLabelText('Tax withheld (leave blank if not known yet)').value).toBe('0');
    type('Brokerage (INR)', '25');
    await check();
    expect(screen.queryByText('Tax: to confirm from the broker\'s statement.')).toBeNull();
    await save();
    expect(calls.find((c) => c.name === 'fix_trade').args).toMatchObject({ p_tax_withheld: 0, p_tax_to_confirm: false });
  });

  it('leaves a rupee sale\'s tax blank while it is still to confirm', () => {
    const waiting = { ...SELL, id: 't-xyz', holding_id: 'h-xyz', tax_withheld: 0, tax_to_confirm: true, funds_account_id: 'f-inr' };
    renderScreen(<TradeForm holding={XYZ} trade={waiting} trades={[waiting]} accounts={ACCOUNTS} onCancel={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByLabelText('Tax withheld (leave blank if not known yet)').value).toBe('');
  });

  it('names the sale a fix would oversell', async () => {
    answers.preview_trade = { ok: false, error: 'exceeds_units', entry_id: 't-sell' };
    fix(BUY);
    type('Date', '2026-10-30');
    await check();
    expect(screen.getByText('This would sell more ABC than was held on 29 Oct. Nothing was saved.')).toBeTruthy();
  });
});

// A trade in the app has no time, so one dated the day its fund was confirmed
// moved the fund even when that balance held it already. The form asks, as a
// dividend's does (SHR-471).
describe('TradeForm: a trade dated the day its fund was confirmed', () => {
  const CONFIRMED = `${TODAY} 08:00:00.5+00`;
  const effectAt = (confirmed, extra = {}) => ({ ...SALE_EFFECT, confirmations: { 'f-usd': confirmed }, ...extra });
  const saveButton = () => screen.getByRole('button', { name: 'Save trade' });
  const included = () => screen.queryByLabelText(/^Already in the balance confirmed on/);
  const pick = (el) => act(async () => fireEvent.click(el));
  const previews = () => calls.filter((c) => c.name === 'preview_trade').map((c) => c.args.p_traded_at);

  it('asks before it can be saved, and "already in" saves it just before the confirmation', async () => {
    answers.preview_trade = (args) => effectAt(CONFIRMED, args.p_traded_at ? { funds_delta: 0, warnings: ['fund_confirmed_after'] } : {});
    answers.record_trade = { ok: true };
    const { onSaved } = open();
    fillSale();
    await check();
    expect(included()).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    // Whether the fund moves waits for the answer.
    expect(screen.queryByText('Dollar broker funds +USD 899.00')).toBeNull();
    await pick(included());
    expect(screen.getByText('Dollar broker funds is not moved: its balance was confirmed after this trade.')).toBeTruthy();
    await save();
    expect(previews()).toEqual([null, `${TODAY}T07:59:59.500Z`]);
    expect(calls.at(-1)).toMatchObject({ name: 'record_trade', args: { p_traded_at: `${TODAY}T07:59:59.500Z`, p_expected_confirmations: { 'f-usd': CONFIRMED } } });
    expect(onSaved).toHaveBeenCalled();
  });

  it('"arrived after it" moves the fund, as a trade with no time does', async () => {
    answers.preview_trade = effectAt(CONFIRMED);
    answers.record_trade = { ok: true };
    open();
    fillSale();
    await check();
    await pick(screen.getByLabelText('Arrived after it'));
    expect(screen.getByText('Dollar broker funds +USD 899.00')).toBeTruthy();
    await save();
    expect(calls.at(-1)).toMatchObject({ name: 'record_trade', args: { p_traded_at: null } });
  });

  it('asks nothing when the fund was confirmed another day or never, or for a split', async () => {
    open();
    fillSale();
    for (const confirmed of ['2026-10-01 00:00:00+00', null]) {
      answers.preview_trade = effectAt(confirmed);
      await check();
      expect(included()).toBeNull();
      expect(saveButton().disabled).toBe(false);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    answers.preview_trade = effectAt(CONFIRMED, { funds_account_id: null, funds_delta: 0, confirmations: {} });
    await check();
    expect(included()).toBeNull();
  });

  // A timed trade moved to the confirmation's day may be placed before it.
  it('says nothing of the fund until the question is answered', async () => {
    answers.preview_trade = effectAt(CONFIRMED, { funds_delta: 0, warnings: ['fund_confirmed_after', 'price_off_market'] });
    open();
    fillSale();
    await check();
    expect(included()).toBeTruthy();
    expect(screen.queryByText(/is not moved/)).toBeNull();
    expect(screen.getByText(/^Check the price/)).toBeTruthy();
  });

  it('forgets the question when a figure changes', async () => {
    answers.preview_trade = effectAt(CONFIRMED);
    open();
    fillSale();
    await check();
    type('Units traded', '7');
    expect(included()).toBeNull();
  });

  it('asks again when the fund was confirmed again since the question', async () => {
    const AGAIN = `${TODAY} 09:00:00+00`;
    answers.preview_trade = (_args, n) => effectAt(n === 1 ? CONFIRMED : AGAIN);
    open();
    fillSale();
    await check();
    await pick(included());
    expect(screen.getByRole('alert').textContent).toMatch(/confirmed again since you were asked/);
    expect(included().checked).toBe(false);
    expect(saveButton().disabled).toBe(true);
    await pick(included());
    expect(previews().at(-1)).toBe(`${TODAY}T08:59:59.000Z`);
    expect(saveButton().disabled).toBe(false);
  });

  it('asks about a fix only when its date or its fund changes', async () => {
    const BUY = { id: 't-buy', holding_id: 'h-abc', kind: 'buy', trade_date: '2026-10-28', traded_at: null, created_at: '2026-10-28T10:00:00Z', units: 5, price: 130, fees: 0, tax_withheld: 0, tax_to_confirm: false, funds_account_id: 'f-usd', note: null, realised: null };
    answers.preview_trade = (args) => effectAt('2026-10-28 08:00:00+00', { funds_account_id: args.p_funds_account_id, confirmations: { 'f-usd': '2026-10-28 08:00:00+00', 'f-other': '2026-10-28 08:00:00+00' } });
    renderScreen(<TradeForm holding={ABC} trade={BUY} trades={[BUY]} accounts={ACCOUNTS} onCancel={vi.fn()} onSaved={vi.fn()} />);
    type('Units traded', '6');
    await check();
    expect(included()).toBeNull();
    type('Fund', 'f-other');
    await check();
    expect(included()).toBeTruthy();
    answers.fix_trade = { ok: true };
    await pick(included());
    await save();
    expect(calls.at(-1)).toMatchObject({ name: 'fix_trade', args: { p_traded_at: '2026-10-28T07:59:59.000Z' } });
  });
});
