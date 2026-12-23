import { beforeEach, describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import { renderScreen } from '../../test/renderScreen';
import LifePlanEditor from './LifePlanEditor';

// `refuse` names tables whose next write is refused.
const calls = vi.hoisted(() => ({ upserts: [], deletes: [], updates: [], inserts: [], refuse: new Set() }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: (table) => ({
      upsert: async (row, options) => {
        calls.upserts.push({ table, row, options });
        return { error: calls.refuse.delete(table) ? { message: `${table} refused` } : null };
      },
      insert: async (row) => {
        calls.inserts.push({ table, row });
        return { error: null };
      },
      update: (patch) => ({
        eq: async (column, value) => {
          calls.updates.push({ table, patch, value });
          return { error: null };
        },
      }),
      delete: () => ({
        in: async (column, values) => {
          calls.deletes.push({ table, column, values });
          return { error: null };
        },
      }),
    }),
  },
}));

const MEMBERS = [
  { id: 'm1', display_name: 'Alex' },
  { id: 'm2', display_name: 'Sam' },
];

function renderEditor(props = {}) {
  const onSaved = vi.fn();
  renderScreen(<LifePlanEditor householdId="h" members={MEMBERS} memberLife={[]} assumptions={null} onClose={vi.fn()} onSaved={onSaved} {...props} />);
  return { onSaved };
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  calls.refuse.clear();
  calls.upserts.length = 0;
  calls.deletes.length = 0;
  calls.updates.length = 0;
  calls.inserts.length = 0;
});

describe('LifePlanEditor', () => {
  it('needs a birth year and an age for at least one person', () => {
    renderEditor();
    fireEvent.click(screen.getByText('Save plan'));
    expect(screen.getByRole('alert').textContent).toMatch(/at least one person/);
    type("Alex's birth year", '1994');
    fireEvent.click(screen.getByText('Save plan'));
    expect(screen.getByRole('alert').textContent).toBe('Plan Alex to an age between 40 and 120.');
    expect(calls.upserts).toEqual([]);
  });

  it('suggests stopping at 60 and shows the ages then', () => {
    renderEditor();
    type("Alex's birth year", '1994');
    expect(screen.getByLabelText('Stop working in').getAttribute('placeholder')).toBe('2054');
    expect(screen.getByText('Assumed until you choose a year · Alex 60')).toBeTruthy();
    type('Stop working in', '2044');
    expect(screen.getByText('Alex 50')).toBeTruthy();
  });

  // Planning audit, 1.3: it wrote the suggested year, which then read as chosen.
  it('leaves a stop year left blank unsaved', async () => {
    const { onSaved } = renderEditor();
    type("Alex's birth year", '1994');
    type('Age to plan Alex to', '80');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const assumptions = calls.upserts.find((c) => c.table === 'planning_assumptions');
    expect(assumptions.row.retirement_year).toBeNull();
  });

  it('saves the ages and the plan together', async () => {
    const { onSaved } = renderEditor();
    type("Alex's birth year", '1994');
    type('Age to plan Alex to', '80');
    type("Sam's birth year", '1994');
    type('Age to plan Sam to', '85');
    type('Stop working in', '2054');
    type('Spending a year after work stops', '61000');
    expect(screen.queryByLabelText('Spending once one person remains')).toBeNull();
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const byTable = Object.fromEntries(calls.upserts.map((c) => [c.table, c]));
    expect(byTable.member_life.row).toEqual([
      expect.objectContaining({ member_id: 'm1', household_id: 'h', birth_year: 1994, life_expectancy: 80 }),
      expect.objectContaining({ member_id: 'm2', household_id: 'h', birth_year: 1994, life_expectancy: 85 }),
    ]);
    expect(byTable.member_life.options).toEqual({ onConflict: 'member_id' });
    expect(byTable.planning_assumptions.row).toEqual(
      expect.objectContaining({ household_id: 'h', retirement_year: 2054, retirement_annual_spend: 61000, retirement_return_pct: null, lean_annual_spend: null }),
    );
    // Spending for one went from the drawer with the revamp, never used; a
    // figure saved before is left as it is, not cleared.
    expect(byTable.planning_assumptions.row).not.toHaveProperty('survivor_spend_pct');
    // The growth figures were left alone, so they are not written, and the
    // defaults do not become the household's choice.
    expect(byTable.planning_assumptions.row).not.toHaveProperty('nominal_return_pct');
    expect(byTable.planning_assumptions.row).not.toHaveProperty('assumptions_saved_at');
    expect(calls.deletes).toEqual([]);
  });

  // SHR-434: the parts are separate writes. One refused, the drawer says
  // what was saved and what wasn't, and Save plan sends the rest again.
  it('names what was saved when one part is refused, and saves the rest on the next try', async () => {
    calls.refuse.add('planning_assumptions');
    const { onSaved } = renderEditor();
    type("Alex's birth year", '1994');
    type('Age to plan Alex to', '80');
    type('Stop working in', '2054');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Saved who it is for, but not the stop year, spending and returns: planning_assumptions refused. Press Save plan to save the rest.'),
    );
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.upserts.filter((c) => c.table === 'planning_assumptions').map((c) => c.row.retirement_year)).toEqual([2054, 2054]);
  });

  // SHR-458: Planning kept the figures from before a partly saved plan until
  // the page was refreshed. onSaved is what closes the drawer and reloads.
  it('reloads Planning when the drawer is closed after a partly saved plan', async () => {
    calls.refuse.add('planning_assumptions');
    const onClose = vi.fn();
    const { onSaved } = renderEditor({ onClose });
    type("Alex's birth year", '1994');
    type('Age to plan Alex to', '80');
    fireEvent.click(screen.getByText('Save plan'));
    await screen.findByText(/^Saved who it is for, but not/);
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes without a reload when no save was tried', () => {
    const onClose = vi.fn();
    const { onSaved } = renderEditor({ onClose });
    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows the error alone when nothing was saved', async () => {
    calls.refuse.add('planning_assumptions');
    calls.refuse.add('member_life');
    renderEditor();
    type("Alex's birth year", '1994');
    type('Age to plan Alex to', '80');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('member_life refused'));
  });

  it('takes a person out of the plan when their fields are cleared', async () => {
    const memberLife = [
      { member_id: 'm1', birth_year: 1994, life_expectancy: 80 },
      { member_id: 'm2', birth_year: 1994, life_expectancy: 85 },
    ];
    const { onSaved } = renderEditor({ memberLife, assumptions: { retirement_year: 2054 } });
    type("Sam's birth year", '');
    type('Age to plan Sam to', '');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.deletes).toEqual([{ table: 'member_life', column: 'member_id', values: ['m2'] }]);
  });

  it('refuses a plan that would already have ended', () => {
    renderEditor();
    type("Alex's birth year", '1930');
    type('Age to plan Alex to', '80');
    fireEvent.click(screen.getByText('Save plan'));
    expect(screen.getByRole('alert').textContent).toMatch(/already have ended/);
  });
});

// The fresh review of 6a: a stop year saved in the past blocks every save,
// and its field was in a closed fold, where it couldn't be seen or focused.
describe('LifePlanEditor: a problem in a closed fold', () => {
  it('opens the fold the problem is in, and goes to the field', () => {
    const memberLife = [{ member_id: 'm1', birth_year: 1994, life_expectancy: 90 }];
    const { onSaved } = renderEditor({ memberLife, assumptions: { retirement_year: 2020 } });
    const field = screen.getByLabelText('Stop working in');
    expect(field.closest('details').open).toBe(false);
    fireEvent.click(screen.getByText('Save plan'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(field.closest('details').open).toBe(true);
    expect(document.activeElement).toBe(field);
  });
});

describe('LifePlanEditor: spending that stops', () => {
  const categories = [
    { id: 'rent', name: 'Rent', kind: 'expense' },
    { id: 'emi', name: 'Car EMI', kind: 'expense', stops_after_work: true },
    { id: 'food', name: 'Groceries', kind: 'expense' },
    { id: 'save', name: 'Savings & Investments', kind: 'expense', is_savings: true },
  ];
  const spendByCategory = new Map([
    ['rent', 70200],
    ['emi', 26316],
    ['food', 24000],
  ]);
  const memberLife = [{ member_id: 'm1', birth_year: 1994, life_expectancy: 80 }];

  it('lists spending categories by size, hints at the usual ones, and saves only what changed', async () => {
    const { onSaved } = renderEditor({ categories, spendByCategory, memberLife });
    const labels = [...document.querySelectorAll('.lp-stop-list label')].map((l) => l.textContent);
    expect(labels).toEqual(['Rent70,200 a year· often stops', 'Car EMI26,316 a year', 'Groceries24,000 a year']);
    fireEvent.click(screen.getByLabelText(/^Rent/));
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls.updates).toEqual([{ table: 'categories', patch: { stops_after_work: true }, value: 'rent' }]);
  });

  // The review of the whole revamp: a marked group stops its subcategories,
  // so the list shows them stopping with it, not as boxes left unticked.
  it('shows the subcategories of a group that stops as stopping with it', () => {
    const grouped = [
      { id: 'housing', name: 'Housing', kind: 'expense', stops_after_work: true },
      { id: 'flat', name: 'Flat rent', kind: 'expense', parent_id: 'housing' },
      { id: 'food', name: 'Groceries', kind: 'expense' },
    ];
    renderEditor({ categories: grouped, spendByCategory: new Map([['flat', 50000], ['food', 24000]]), memberLife });
    const flat = screen.getByLabelText(/^Flat rent/);
    expect([flat.checked, flat.disabled]).toEqual([true, true]);
    expect(flat.closest('label').textContent).toMatch(/with its group/);
    expect(screen.getByLabelText(/^Groceries/).disabled).toBe(false);
  });
});

// Planning audit, 3.13: Forecast's assumptions joined this drawer. A cleared
// field was saved as 0%, and any number was stored as typed, with nothing in
// the database to stop either (0b-C).
describe('LifePlanEditor: growth, on Baseline', () => {
  const SAVED = { household_id: 'h', nominal_return_pct: 7, inflation_pct: 3, lean_annual_spend: null };
  const memberLife = [{ member_id: 'm1', birth_year: 1994, life_expectancy: 90 }];
  const input = (label) => screen.getByLabelText(label);
  const RETURN = 'Investment return, nominal percent a year';
  const INFLATION = 'Inflation, percent a year';
  const LEAN = 'Essentials-only annual spend';
  const AFTER = 'Return after work stops';
  const saved = () => calls.upserts.find((c) => c.table === 'planning_assumptions').row;

  // The withdrawal rate and Forecast's baseline went with Forecast
  // (Planning audit, 3.15): neither is asked for or written.
  it('saves what was typed, and marks it as the household\'s', async () => {
    const { onSaved } = renderEditor({ memberLife, assumptions: null });
    expect(screen.queryByLabelText('Safe withdrawal rate, percent a year')).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
    expect(input(RETURN).value).toBe('6');
    type(RETURN, '7.5');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saved()).toMatchObject({ household_id: 'h', nominal_return_pct: 7.5, inflation_pct: 2.5, lean_annual_spend: null });
    expect(saved()).not.toHaveProperty('safe_withdrawal_pct');
    expect(saved()).not.toHaveProperty('baseline_set_at');
    // From now on they are the household's, not the defaults.
    expect(saved().assumptions_saved_at).toEqual(expect.any(String));
  });

  it('saves a cleared field as the default its placeholder names, never 0', async () => {
    const { onSaved } = renderEditor({ memberLife, assumptions: SAVED });
    type(INFLATION, '');
    expect(input(INFLATION).placeholder).toBe('blank: 2.5');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saved()).toMatchObject({ nominal_return_pct: 7, inflation_pct: 2.5 });
  });

  // Planning audit, 4.19: what cash earns, blank for the default, which a
  // scenario does not move.
  it('saves the return on cash, blank as the default, and refuses one out of range', async () => {
    const CASH = 'Return on cash held today';
    const { onSaved } = renderEditor({ memberLife, assumptions: SAVED });
    expect(input(CASH).value).toBe('');
    expect(input(CASH).placeholder).toBe('blank: 3.0');
    type(CASH, '25');
    fireEvent.click(screen.getByText('Save plan'));
    expect(screen.getByRole('alert').textContent).toBe('A return on cash between −5% and 20%.');
    type(CASH, '4');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saved()).toMatchObject({ cash_return_pct: 4 });
  });

  it('keeps 0% when 0 is what was typed, and saves the essentials-only spend', async () => {
    const { onSaved } = renderEditor({ memberLife, assumptions: SAVED });
    type(INFLATION, '0');
    type(LEAN, '40000');
    fireEvent.click(screen.getByText('Save plan'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(saved()).toMatchObject({ inflation_pct: 0, lean_annual_spend: 40000 });
  });

  it('refuses figures out of range, marks each, and saves nothing', () => {
    renderEditor({ memberLife, assumptions: SAVED });
    type(RETURN, '-40');
    type(INFLATION, '-100');
    type(LEAN, '-1');
    type(AFTER, '60');
    fireEvent.click(screen.getByText('Save plan'));
    // The first problem in the drawer, by the Save button; each beside its field.
    expect(screen.getByRole('alert').textContent).toBe('Essentials-only spend is an amount above zero.');
    expect(screen.getAllByText('Essentials-only spend is an amount above zero.')).toHaveLength(2);
    expect(screen.getByText('A return between −20% and 50%.')).toBeTruthy();
    expect(screen.getByText('Inflation between −10% and 30%.')).toBeTruthy();
    expect(screen.getByText('A return after work stops between −20% and 50%.')).toBeTruthy();
    expect(input(RETURN).getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input(LEAN));
    expect(calls.upserts).toEqual([]);
  });

  it('takes the message away as the field is corrected', () => {
    renderEditor({ memberLife, assumptions: SAVED });
    type(RETURN, '60');
    fireEvent.click(screen.getByText('Save plan'));
    expect(screen.getAllByText('A return between −20% and 50%.')).toHaveLength(2);
    type(RETURN, '8');
    expect(screen.getByRole('alert').textContent).toBe('A return between −20% and 50%.');
    expect(document.querySelector('.te-fieldproblem')).toBeNull();
    expect(input(RETURN).getAttribute('aria-invalid')).toBe('false');
  });

  it('says the return after work stops is a point below the working return until one is set', () => {
    renderEditor({ memberLife, assumptions: SAVED });
    expect(input(AFTER).placeholder).toBe('blank: 6.0, a point below');
    type(RETURN, '9');
    expect(input(AFTER).placeholder).toBe('blank: 8.0, a point below');
  });
});

// Drawdown's other income joined this drawer, beside the costs that start
// when work stops (3.13). Each is added and edited in place, inside its fold:
// the prototype has no drawer over a drawer (the revamp, phase 6).
describe('LifePlanEditor: other income and costs after work', () => {
  const costs = [{ id: 'c1', name: 'Health cover', amount: 8000, currency: 'AED', per_person: true, rise_pct: 3, starts_after_years: 0, lasts_years: null }];
  const incomes = [{ id: 'i1', name: 'Flat rent', kind: 'yearly', amount: 24000, currency: 'AED', starts_after_years: 0, lasts_years: null }];
  const PLAN = 'Who it is for, and what it assumes';
  const escapeIn = (el) => fireEvent.keyDown(el, { key: 'Escape' });

  it('lists both, each with what it is', () => {
    renderEditor({ costs, incomes });
    expect(screen.getByText('Health cover')).toBeTruthy();
    expect(screen.getByText('Each person · rising 3% a year above inflation · from the year work stops, for good')).toBeTruthy();
    expect(screen.getByText('Flat rent')).toBeTruthy();
    expect(screen.getByText('From the first year, for good')).toBeTruthy();
  });

  it('adds a cost in place, inside its fold, and leaves the plan open', async () => {
    const onRowsChanged = vi.fn();
    renderEditor({ costs: [], incomes, onRowsChanged });
    expect(screen.getByText(/None added\. Health cover an employer pays until then/)).toBeTruthy();
    fireEvent.click(screen.getByText('+ Cost'));
    const form = screen.getByRole('group', { name: 'Add cost' });
    expect(form.closest('details').querySelector('summary').textContent).toBe('Costs that start then');
    expect(screen.queryAllByRole('dialog')).toHaveLength(1);
    // Escape steps back out of the cost, and the plan stays open.
    escapeIn(screen.getByLabelText('Amount a year'));
    expect(screen.queryByRole('group', { name: 'Add cost' })).toBeNull();
    expect(screen.getByRole('dialog', { name: PLAN })).toBeTruthy();
    fireEvent.click(screen.getByText('+ Cost'));
    fireEvent.change(screen.getByLabelText('Amount a year'), { target: { value: '2000' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Visa fees' } });
    fireEvent.click(screen.getByText('Add cost'));
    await waitFor(() => expect(onRowsChanged).toHaveBeenCalled());
    expect(calls.inserts).toEqual([{ table: 'after_work_costs', row: expect.objectContaining({ household_id: 'h', name: 'Visa fees', amount: 2000, per_person: false, rise_pct: 0 }) }]);
    expect(screen.queryByRole('group', { name: 'Add cost' })).toBeNull();
    expect(screen.getByRole('dialog', { name: PLAN })).toBeTruthy();
  });

  // The fresh review of PR #168: with changes in both, each Escape speaks for
  // the one in hand. The cost asks, then closes alone; only then does the
  // plan ask about its own changes.
  it('asks about the cost first when both have changes', () => {
    const onClose = vi.fn();
    renderEditor({ costs: [], incomes, onClose });
    type('Essentials-only annual spend', '60000');
    fireEvent.click(screen.getByText('+ Cost'));
    type('Amount a year', '2000');
    const amount = screen.getByLabelText('Amount a year');
    escapeIn(amount);
    expect(screen.getByRole('group', { name: 'Add cost' })).toBeTruthy();
    expect(screen.getAllByText('Discard changes?')).toHaveLength(1);
    escapeIn(amount);
    expect(screen.queryByRole('group', { name: 'Add cost' })).toBeNull();
    expect(screen.queryByText('Discard changes?')).toBeNull();
    const drawer = screen.getByRole('dialog', { name: PLAN });
    escapeIn(drawer);
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    escapeIn(drawer);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('counts a cost being typed as unsaved work on the plan', () => {
    const onClose = vi.fn();
    renderEditor({ costs: [], incomes, onClose });
    fireEvent.click(screen.getByText('+ Cost'));
    type('Amount a year', '2000');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard changes?')).toBeTruthy();
  });

  it('opens an income to edit it, in place', () => {
    renderEditor({ incomes });
    fireEvent.click(screen.getByText('Flat rent'));
    expect(screen.getByRole('group', { name: 'Edit income' })).toBeTruthy();
  });

  // The fresh review of 6a: Save plan, or Enter in a plan field, closed the
  // drawer and dropped a cost being typed; one form at a time, and nothing
  // typed is thrown away without a word.
  it('won\'t save the plan while a cost is being typed, and says so', () => {
    const { onSaved } = renderEditor({ costs: [], incomes });
    fireEvent.click(screen.getByText('+ Cost'));
    type('Amount a year', '2000');
    fireEvent.click(screen.getByText('Save plan'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText('Add the cost, or cancel it, before saving the plan.')).toBeTruthy();
    expect(calls.upserts).toEqual([]);
  });

  it('opens one cost or income at a time', () => {
    renderEditor({ costs, incomes });
    fireEvent.click(screen.getByText('+ Cost'));
    expect(screen.getByRole('button', { name: '+ Income' }).disabled).toBe(true);
    expect(screen.getByText('Flat rent').closest('button').disabled).toBe(true);
  });

  it('takes focus into a cost as it opens, and back to + Cost as it closes', () => {
    renderEditor({ costs: [], incomes });
    fireEvent.click(screen.getByText('+ Cost'));
    expect(screen.getByRole('group', { name: 'Add cost' }).contains(document.activeElement)).toBe(true);
    escapeIn(document.activeElement);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Cost' }));
  });

  it('adds a cost once however fast Enter is pressed', async () => {
    const onRowsChanged = vi.fn();
    renderEditor({ costs: [], incomes, onRowsChanged });
    fireEvent.click(screen.getByText('+ Cost'));
    type('Amount a year', '2000');
    type('Name', 'Visa fees');
    const name = screen.getByLabelText('Name');
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect(onRowsChanged).toHaveBeenCalled());
    expect(calls.inserts).toHaveLength(1);
  });

  it('opening a cost to read it is not a change to the plan', () => {
    const onClose = vi.fn();
    renderEditor({ costs, incomes, onClose });
    fireEvent.click(screen.getByText('Health cover'));
    expect(screen.queryByText('Unsaved')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens with the part it was opened for unfolded, and the others folded', () => {
    renderEditor({ section: 'growth' });
    const open = [...document.querySelectorAll('details')].filter((d) => d.open).map((d) => d.querySelector('summary').textContent);
    expect(open).toEqual(['Growth']);
    document.body.innerHTML = '';
    renderEditor();
    const first = [...document.querySelectorAll('details')].filter((d) => d.open).map((d) => d.querySelector('summary').textContent);
    expect(first).toEqual(['Who it is for']);
  });
});
