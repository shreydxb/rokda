import { Buffer } from 'node:buffer';
import { expect } from '@playwright/test';
// A synthetic household, served to the browser in place of Supabase.
//
// These tests must never point at the real project: the ledger is one
// household's actual money, and a test that writes is a test that can lose it.
// Instead every PostgREST call is intercepted and answered from here, so the
// real React app, real CSS and real layout run against data we control.
//
// Column names are taken from the live schema rather than invented. A fixture
// missing a column the UI reads renders as a blank or a NaN and looks exactly
// like a layout bug, which would make this suite worse than useless -- it would
// manufacture findings.

const HH = '11111111-1111-4111-8111-111111111111';
const ME = '22222222-2222-4222-8222-222222222222';
const PARTNER = '22222222-2222-4222-8222-333333333333';
const USER = '33333333-3333-4333-8333-333333333333';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
// A day of this month for something that has already happened: never later
// than today. A transaction dated the 13th is in the future on the 1st, and the
// app rightly reads a future one as scheduled, not spent; the suite went red on
// 1 Nov 2026 for exactly that, with nothing wrong in the app.
export const dayThisMonth = (day) => iso(new Date(now.getFullYear(), now.getMonth(), Math.min(day, now.getDate())));
// A day of this month for something still to come (a bill's due date, a
// deposit's maturity), kept where it is whatever today is.
export const upcomingDayThisMonth = (day) => iso(new Date(now.getFullYear(), now.getMonth(), day));
const twoDaysAgo = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2));
const monthsAgo = (n) => iso(new Date(now.getFullYear(), now.getMonth() - n, 15));
const ts = (d) => `${d}T09:00:00+00:00`;

const acc = (id, name, type, extra = {}) => ({
  id, household_id: HH, owner_member_id: null, name, type, currency: 'AED',
  balance: 0, is_shared: true, created_at: ts(monthsAgo(6)), updated_at: ts(monthsAgo(1)),
  credit_limit: null, statement_day: null, due_day: null, principal: null,
  interest_rate_pct: null, compounding: null, opened_date: null, maturity_date: null,
  fd_status: 'active', balance_aed: null, archived_at: null,
  balance_as_of: ts(dayThisMonth(1)), ...extra,
});

const cat = (id, name, kind) => ({
  id, household_id: HH, name, kind, parent_id: null, created_at: ts(monthsAgo(6)), archived: false,
});

export const txn = (id, account_id, category_id, amount, occurred_at, extra = {}) => ({
  id, household_id: HH, account_id, owner_member_id: ME, category_id, amount,
  currency: 'AED', merchant: 'Merchant', note: null, occurred_at, is_shared: true,
  needs_review: false, created_at: ts(occurred_at), updated_at: ts(occurred_at),
  kind: 'expense', confidence: 0.9, ...extra,
});

const A_CURRENT = '44444444-4444-4444-8444-000000000001';
const A_SAVINGS = '44444444-4444-4444-8444-000000000002';
const A_CARD = '44444444-4444-4444-8444-000000000003';
const A_FD = '44444444-4444-4444-8444-000000000004';
const A_ARCHIVED = '44444444-4444-4444-8444-000000000005';

const C_GROCERIES = '55555555-5555-4555-8555-000000000001';
const C_RENT = '55555555-5555-4555-8555-000000000002';
const C_SALARY = '55555555-5555-4555-8555-000000000003';
const C_DINING = '55555555-5555-4555-8555-000000000004';

const H_STOCK = '66666666-6666-4666-8666-000000000001';
const H_GOLD = '66666666-6666-4666-8666-000000000002';

export const data = {
  households: [{
    id: HH, name: 'Test household', created_at: ts(monthsAgo(6)),
    inr_per_aed: 23.5, inr_rate_set_at: ts(dayThisMonth(1)), inr_rate_source: 'auto',
  }],

  household_members: [
    { id: ME, household_id: HH, user_id: USER, display_name: 'Alex', role: 'owner', created_at: ts(monthsAgo(6)), telegram_user_id: 123456, telegram_link_code: null, telegram_link_code_expires_at: null, telegram_last_question: null, telegram_last_answer: null, telegram_last_context_at: null },
    { id: PARTNER, household_id: HH, user_id: null, display_name: 'Sam', role: 'member', created_at: ts(monthsAgo(6)), telegram_user_id: null, telegram_link_code: null, telegram_link_code_expires_at: null, telegram_last_question: null, telegram_last_answer: null, telegram_last_context_at: null },
  ],

  accounts: [
    acc(A_CURRENT, 'Current account', 'checking', { balance: 24500.5, balance_aed: 24500.5 }),
    acc(A_SAVINGS, 'Savings', 'savings', { balance: 80000, balance_aed: 80000 }),
    // Statement day 10 and a limit, so the card panel renders a real cycle.
    acc(A_CARD, 'Platinum card', 'credit_card', { balance: 3200.75, balance_aed: 3200.75, credit_limit: 25000, statement_day: 10, due_day: 25 }),
    acc(A_FD, 'Term deposit', 'fd', { balance: 10600, balance_aed: 10600, principal: 10000, interest_rate_pct: 6, compounding: 'simple', opened_date: monthsAgo(12), maturity_date: upcomingDayThisMonth(28), balance_as_of: null }),
    // An unconfirmed balance and an archived account: both are states the UI
    // is meant to render differently, and both are easy to get wrong.
    acc(A_ARCHIVED, 'Old account', 'checking', { balance: 0, archived_at: ts(monthsAgo(2)) }),
  ],

  categories: [cat(C_GROCERIES, 'Groceries', 'expense'), cat(C_RENT, 'Rent', 'expense'), cat(C_SALARY, 'Salary', 'income'), cat(C_DINING, 'Dining out', 'expense')],

  transactions: [
    txn('77777777-0000-4000-8000-000000000001', A_CURRENT, C_SALARY, 18000, dayThisMonth(1), { kind: 'income', merchant: 'Employer' }),
    txn('77777777-0000-4000-8000-000000000002', A_CURRENT, C_RENT, -6500, dayThisMonth(2), { merchant: 'Landlord' }),
    txn('77777777-0000-4000-8000-000000000003', A_CARD, C_GROCERIES, -412.4, dayThisMonth(11), { merchant: 'Spinneys' }),
    txn('77777777-0000-4000-8000-000000000004', A_CARD, C_DINING, -220, dayThisMonth(12), { merchant: 'Restaurant with a very long merchant name that should not break the layout' }),
    // A refund, which nets against spend rather than counting as income.
    txn('77777777-0000-4000-8000-000000000005', A_CARD, C_GROCERIES, 60, dayThisMonth(12), { kind: 'refund', merchant: 'Spinneys' }),
    // Needs review: drives the Overview attention list.
    txn('77777777-0000-4000-8000-000000000006', A_CURRENT, null, -95.25, dayThisMonth(13), { needs_review: true, merchant: 'Unknown', confidence: 0.3 }),
    txn('77777777-0000-4000-8000-000000000007', A_CURRENT, C_GROCERIES, -300, monthsAgo(1), { merchant: 'Carrefour' }),
    txn('77777777-0000-4000-8000-000000000008', A_CURRENT, C_GROCERIES, -280, monthsAgo(2), { merchant: 'Carrefour' }),
  ],

  recurring: [
    { id: '88888888-0000-4000-8000-000000000001', household_id: HH, name: 'Rent', account_id: A_CURRENT, category_id: C_RENT, owner_member_id: null, is_shared: true, amount: -6500, currency: 'AED', cadence: 'monthly', next_due_date: upcomingDayThisMonth(28), autopay: false, is_fixed: true, active: true, created_at: ts(monthsAgo(6)), updated_at: ts(monthsAgo(1)), interval_count: 1 },
    { id: '88888888-0000-4000-8000-000000000002', household_id: HH, name: 'Streaming', account_id: A_CARD, category_id: C_DINING, owner_member_id: ME, is_shared: false, amount: -55, currency: 'AED', cadence: 'monthly', next_due_date: upcomingDayThisMonth(20), autopay: true, is_fixed: true, active: true, created_at: ts(monthsAgo(6)), updated_at: ts(monthsAgo(1)), interval_count: 1 },
  ],

  budgets: [
    { id: '99999999-0000-4000-8000-000000000001', household_id: HH, category_id: C_GROCERIES, year: now.getFullYear(), month: now.getMonth() + 1, amount: 2000, created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)), alerts_enabled: true },
    { id: '99999999-0000-4000-8000-000000000002', household_id: HH, category_id: C_DINING, year: now.getFullYear(), month: now.getMonth() + 1, amount: 150, created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)), alerts_enabled: true },
  ],

  intake: [{
    id: 'aaaaaaaa-0000-4000-8000-000000000001', household_id: HH, source: 'telegram',
    raw_text: 'spent 45 on coffee', parsed_amount: 45, parsed_merchant: 'Coffee shop',
    parsed_category_id: C_DINING, parsed_date: dayThisMonth(13), confidence: 0.8,
    status: 'pending', created_at: ts(dayThisMonth(13)), member_id: ME, source_ref: 'tg:1',
    photo_path: null, transaction_id: null, parsed_currency: 'AED', parsed_account_id: A_CARD,
  }],

  holdings: [
    { id: H_STOCK, household_id: HH, owner_member_id: null, is_shared: true, name: 'Index fund', asset_class: 'us_equity', sector: null, currency: 'USD', value_aed: 45000, last_refreshed: ts(dayThisMonth(13)), created_at: ts(monthsAgo(6)), updated_at: ts(dayThisMonth(13)), quantity: 100, avg_price: 100, current_price: 122.5, invested_value_aed: 36700, day_change_pct: 1.2, price_symbol: 'VOO', price_provider: 'stub', price_fetch_error: null, price_fetch_fail_count: 0, priced_at: ts(dayThisMonth(13)) },
    { id: H_GOLD, household_id: HH, owner_member_id: ME, is_shared: false, name: 'Gold', asset_class: 'commodity', sector: null, currency: 'AED', value_aed: 12000, last_refreshed: ts(dayThisMonth(13)), created_at: ts(monthsAgo(6)), updated_at: ts(dayThisMonth(13)), quantity: 50, avg_price: 220, current_price: 240, invested_value_aed: 11000, day_change_pct: -0.4, price_symbol: 'XAU', price_provider: 'stub', price_fetch_error: null, price_fetch_fail_count: 0, priced_at: ts(dayThisMonth(13)) },
  ],

  // No trades unless a test brings its own (e2e/trades.spec.js).
  holding_trades: [],

  holding_value_history: [
    { id: 'bbbbbbbb-0000-4000-8000-000000000001', holding_id: H_STOCK, as_of: monthsAgo(2), value_aed: 41000 },
    { id: 'bbbbbbbb-0000-4000-8000-000000000002', holding_id: H_STOCK, as_of: monthsAgo(1), value_aed: 43000 },
    { id: 'bbbbbbbb-0000-4000-8000-000000000003', holding_id: H_STOCK, as_of: dayThisMonth(1), value_aed: 45000 },
    { id: 'bbbbbbbb-0000-4000-8000-000000000004', holding_id: H_GOLD, as_of: dayThisMonth(1), value_aed: 12000 },
  ],

  net_worth_snapshots: [
    { id: 'cccccccc-0000-4000-8000-000000000001', household_id: HH, snapshot_date: monthsAgo(2), assets: 150000, liabilities: 4000, created_at: ts(monthsAgo(2)) },
    { id: 'cccccccc-0000-4000-8000-000000000002', household_id: HH, snapshot_date: monthsAgo(1), assets: 158000, liabilities: 3500, created_at: ts(monthsAgo(1)) },
  ],

  goals: [
    { id: 'dddddddd-0000-4000-8000-000000000001', household_id: HH, owner_member_id: null, is_shared: true, name: 'Emergency fund', note: null, target_amount: 100000, target_date: `${now.getFullYear() + 1}-12-31`, funding_source: 'savings', created_at: ts(monthsAgo(6)), updated_at: ts(monthsAgo(1)), counts_in_life_plan: false, done_at: null, planned_monthly: null },
    { id: 'dddddddd-0000-4000-8000-000000000002', household_id: HH, owner_member_id: null, is_shared: true, name: 'Car', note: null, target_amount: 60000, target_date: `${now.getFullYear() + 2}-06-30`, funding_source: '', created_at: ts(monthsAgo(2)), updated_at: ts(monthsAgo(1)), counts_in_life_plan: true, cost_today: true, inflation_pct: 3, priority: 1, done_at: null, planned_monthly: null }],

  goal_allocations: [{ id: 'eeeeeeee-0000-4000-8000-000000000001', household_id: HH, goal_id: 'dddddddd-0000-4000-8000-000000000001', account_id: A_SAVINGS, holding_id: null, share_pct: 100, note: null, created_at: ts(monthsAgo(3)), updated_at: ts(monthsAgo(1)) }],

  // The savings account's recorded balance changes, which a linked goal's pace is read from.
  account_balance_events: [
    { id: 1, household_id: HH, account_id: A_SAVINGS, old_balance: null, new_balance: 70000, old_balance_as_of: null, new_balance_as_of: ts(monthsAgo(4)), source: 'app', member_id: ME, recorded_at: ts(monthsAgo(4)) },
    { id: 2, household_id: HH, account_id: A_SAVINGS, old_balance: 70000, new_balance: 80000, old_balance_as_of: ts(monthsAgo(4)), new_balance_as_of: ts(monthsAgo(1)), source: 'app', member_id: ME, recorded_at: ts(monthsAgo(1)) },
  ],

  goal_contributions: [{ id: 'ffffffff-0000-4000-8000-000000000001', goal_id: 'dddddddd-0000-4000-8000-000000000001', amount: 5000, occurred_at: monthsAgo(1), created_at: ts(monthsAgo(1)) }],

  debts: [{ id: 'a1a1a1a1-0000-4000-8000-000000000001', household_id: HH, owner_member_id: null, is_shared: true, name: 'Car loan', note: null, balance: 42000, apr_pct: 4.5, minimum_payment: 1200, custom_rank: null, account_id: null, created_at: ts(monthsAgo(6)), updated_at: ts(monthsAgo(1)), original_amount: 60000, payment_category_id: null }],

  planning_assumptions: [{ household_id: HH, nominal_return_pct: 6, inflation_pct: 2.5, lean_annual_spend: 90000, debt_extra_payment: 0, assumptions_saved_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)), custom_nominal_return_pct: null, custom_inflation_pct: null, custom_updated_at: null, retirement_year: 2050, retirement_annual_spend: 110000, retirement_return_pct: 5, survivor_spend_pct: 70, planning_basis: null, records_from: null }],

  // Ages for the life plan, one member planned a little longer than the other.
  member_life: [
    { member_id: ME, household_id: HH, birth_year: 1990, life_expectancy: 85, created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
    { member_id: PARTNER, household_id: HH, birth_year: 1992, life_expectancy: 88, created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
  ],

  independence_income: [
    { id: 'a2a2a2a2-0000-4000-8000-000000000001', household_id: HH, name: 'Flat rent', kind: 'yearly', amount: 24000, starts_after_years: 0, lasts_years: null, note: '', created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
    { id: 'a2a2a2a2-0000-4000-8000-000000000002', household_id: HH, name: 'End-of-service gratuity', kind: 'lump_sum', amount: 90000, starts_after_years: 0, lasts_years: null, note: '', created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
  ],

  // Costs that start when work stops: cover for each person, rising with age,
  // and a visa fee for the household.
  after_work_costs: [
    { id: 'a2a2a2a2-0000-4000-8000-000000000011', household_id: HH, name: 'Health cover', amount: 8000, currency: 'AED', per_person: true, rise_pct: 3, starts_after_years: 0, lasts_years: null, note: '', created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
    { id: 'a2a2a2a2-0000-4000-8000-000000000012', household_id: HH, name: 'Visa fees', amount: 2000, currency: 'AED', per_person: false, rise_pct: 0, starts_after_years: 0, lasts_years: null, note: '', created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) },
  ],

  category_rules: [{ id: 'b2b2b2b2-0000-4000-8000-000000000001', household_id: HH, category_id: C_GROCERIES, pattern: 'spinneys', match_type: 'contains', archived: false, created_at: ts(monthsAgo(3)), updated_at: ts(monthsAgo(1)) }],

  transaction_edits: [],

  // Three nights of net worth, so Home has a line to draw.
  net_worth_days: [1, 2, 3].map((n) => ({ household_id: HH, day: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)), assets: 150000 - n * 400, liabilities: 3000 })),

  capture_phones: [
    { id: 'c1c1c1c1-0000-4000-8000-000000000001', household_id: HH, member_id: ME, name: 'A phone with a long name that has to wrap', created_at: ts(monthsAgo(1)), last_message_at: ts(twoDaysAgo), kept: 12, left_out: 3 },
    { id: 'c1c1c1c1-0000-4000-8000-000000000002', household_id: HH, member_id: PARTNER, name: 'Partner’s iPhone', created_at: ts(twoDaysAgo), last_message_at: null, kept: 0, left_out: 0 },
  ],

  // A recent export and an older drill, so Needs attention has no backup item
  // and Settings -> Backups has a history to lay out.
  backup_records: [
    { id: 'a5a5a5a5-0000-4000-8000-000000000001', household_id: HH, kind: 'export', result: 'passed', done_on: twoDaysAgo, note: 'Copied to the offline drive, with a long note that has to wrap on a phone without pushing the page sideways', recorded_by: ME, created_at: ts(twoDaysAgo) },
    { id: 'a5a5a5a5-0000-4000-8000-000000000002', household_id: HH, kind: 'restore_drill', result: 'passed', done_on: monthsAgo(1), note: null, recorded_by: null, created_at: ts(monthsAgo(1)) },
  ],
};

// transactions are fetched with `*, categories(id, name, kind)` embedded.
const categoryById = Object.fromEntries(data.categories.map((c) => [c.id, { id: c.id, name: c.name, kind: c.kind }]));
const EMBEDDED = {
  // A split record carries its lines inline here, as transaction_splits(...) embeds them.
  transactions: (row) => ({ ...row, categories: row.category_id ? categoryById[row.category_id] ?? null : null, transaction_splits: row.transaction_splits ?? [] }),
  household_members: (row) => ({ ...row, households: data.households[0] }),
};

export const ids = { HH, ME, PARTNER, USER, A_CURRENT, A_SAVINGS, A_CARD, A_FD, C_GROCERIES, C_DINING };

// A token shaped like Supabase's, so supabase-js can read the session's
// assurance level from it. Unsigned: the stub below is the only server.
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function tokenFor(aal) {
  const payload = { sub: USER, role: 'authenticated', aal, exp: Math.floor(Date.now() / 1000) + 86_400 };
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.c2ln`;
}

// The authenticator a signed-in member has, unless a test says otherwise.
const VERIFIED_FACTOR = { id: 'f0f0f0f0-0000-4000-8000-000000000001', factor_type: 'totp', status: 'verified', friendly_name: null, created_at: ts(monthsAgo(1)), updated_at: ts(monthsAgo(1)) };

function sessionFor(aal, factors) {
  return {
    access_token: tokenFor(aal),
    refresh_token: 'e2e-refresh-token',
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: Math.floor(Date.now() / 1000) + 86_400,
    user: {
      id: USER, aud: 'authenticated', role: 'authenticated', email: 'alex@example.test',
      app_metadata: { provider: 'email' }, user_metadata: {}, factors,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    },
  };
}

/**
 * Answer every Supabase call from the fixtures above, and pre-seed a session so
 * ProtectedRoute lets the app through. Pass `{ empty: true }` for the
 * never-used-it state, which is a real screen the app has to render and the
 * one most likely to have been written blind.
 */
// `rpc` answers a database function by name with the JSON given (the trade
// previews and saves, say); any other function answers null, as before.
export async function stubSupabase(page, { empty = false, tables = {}, failReads = [], failWrites = [], aal = 'aal2', factors = [VERIFIED_FACTOR], onRest = () => {}, rpc = {}, live = true } = {}) {
  // aal2 with an authenticator: a member who has passed the second step of
  // signing in. aal1 is a password-only session, which the app must not let
  // past its two-step screen (src/screens/TwoStep.jsx).
  const SESSION = sessionFor(aal, factors);
  const dataset = empty
    ? Object.fromEntries(Object.keys(data).map((k) => [k, k === 'households' || k === 'household_members' ? data[k] : []]))
    : { ...data, ...tables };

  await page.addInitScript((session) => {
    // supabase-js reads the session from storage before its first request.
    localStorage.setItem('rokda:keep-signed-in', 'true');
    localStorage.setItem('sb-e2e-auth-token', JSON.stringify(session));
  }, SESSION);

  // The household's private channel, as Supabase Realtime answers it: joined,
  // kept alive, and then only what the test announces. `live: false` is a
  // project where it cannot be joined.
  const lines = [];
  await page.routeWebSocket('**/realtime/v1/websocket**', (socket) => {
    socket.onMessage((message) => {
      const [joinRef, ref, topic, event] = JSON.parse(message);
      if (!['phx_join', 'heartbeat', 'phx_leave'].includes(event)) return;
      const joined = event !== 'phx_join' || live;
      if (event === 'phx_join' && live) lines.push({ socket, topic });
      socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', joined ? { status: 'ok', response: {} } : { status: 'error', response: { reason: 'Unauthorized' } }]));
    });
  });
  const announce = (table) => lines.forEach(({ socket, topic }) => socket.send(JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event: 'changed', payload: { table } }])));

  await page.route('**/auth/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/logout')) return route.fulfill({ status: 204, body: '' });
    // Adding an authenticator: what Supabase answers, with a QR code to show.
    if (url.endsWith('/factors') && route.request().method() === 'POST') {
      return route.fulfill({ json: { id: 'f0f0f0f0-0000-4000-8000-000000000002', type: 'totp', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Rokda' } } });
    }
    if (url.includes('/user')) return route.fulfill({ json: SESSION.user });
    return route.fulfill({ json: SESSION });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    onRest(request);
    const url = new URL(request.url());
    const rest = url.pathname.split('/rest/v1/')[1] ?? '';
    const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object+json');

    // A failure the way PostgREST reports one: a status and a JSON error. The
    // app must say what it could not load or save, never show an empty list
    // or a saved state in its place.
    const timeout = { status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null } };

    if (rest.startsWith('rpc/')) {
      const name = rest.slice(4).split('?')[0];
      // The transaction editor's write is a write to transactions: refused
      // as one is, and it finds only a record that is there, as the database
      // function does.
      if (name === 'update_transaction') {
        if (failWrites.includes('transactions')) return route.fulfill(timeout);
        const { p_id } = request.postDataJSON();
        if (!(dataset.transactions ?? []).some((r) => r.id === p_id)) {
          return route.fulfill({ status: 404, json: { code: 'P0002', message: `transaction ${p_id} not found`, details: null, hint: null } });
        }
      }
      // Each holding's days in one row, as the function gives them.
      if (name === 'holding_history' && !rpc[name]) {
        if (failReads.includes('holding_value_history')) return route.fulfill(timeout);
        const points = [...(dataset.holding_value_history ?? [])].sort((a, b) => (a.as_of < b.as_of ? -1 : 1));
        const held = [...new Set(points.map((p) => p.holding_id))].sort();
        return route.fulfill({ json: held.map((id) => ({ holding_id: id, days: points.filter((p) => p.holding_id === id).map((p) => p.as_of), values: points.filter((p) => p.holding_id === id).map((p) => p.value_aed) })) });
      }
      return route.fulfill({ json: rpc[name] ?? null });
    }

    const table = rest.split('?')[0];
    const failing = request.method() === 'GET' ? failReads : failWrites;
    if (failing.includes(table)) return route.fulfill(timeout);

    // Writes: acknowledge without persisting. These tests are about rendering,
    // and a stub that pretended to persist would invite tests that assert on a
    // lie. Nothing here is asserted after a write. An update that reads back
    // what it changed gets the rows its id filter matches, as PostgREST would:
    // the editor treats an update that changed nothing as not saved.
    if (request.method() !== 'GET') {
      if (request.method() === 'PATCH' && !wantsObject) {
        const id = new URL(request.url()).searchParams.get('id');
        const matched = id?.startsWith('eq.') ? (dataset[table] ?? []).filter((r) => r.id === id.slice(3)).map((r) => ({ id: r.id })) : [];
        return route.fulfill({ status: 200, json: matched });
      }
      return route.fulfill({ status: 200, json: wantsObject ? {} : [] });
    }

    // The page asked for, as PostgREST gives it: the app asks for a long
    // table's first pages together.
    const from = Number(url.searchParams.get('offset') ?? 0);
    const rows = (dataset[table] ?? []).slice(from, from + Number(url.searchParams.get('limit') ?? 1000)).map(EMBEDDED[table] ?? ((r) => r));
    if (wantsObject) return route.fulfill({ json: rows[0] ?? null });
    return route.fulfill({ json: rows, headers: { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` } });
  });
  return { announce };
}

// Picks a household scope, display currency or theme in the shell. On a
// phone the scope and the account fold behind the "Both · AED" button, so it
// is opened first; the display currency and the theme sit in the account menu
// at the foot of the sidebar (the revamp), so that is opened next. Which
// layout the page has is only known once the shell has rendered, so it waits
// for the fold button or the account button to show before deciding.
export async function pickInShell(page, group, name) {
  const folded = page.locator('.om-sidetoggle');
  const account = page.locator('.om-acct');
  const target = page.getByRole('group', { name: group }).getByRole('button', { name, exact: true });
  await expect.poll(async () => (await folded.isVisible()) || (await account.isVisible())).toBe(true);
  if ((await folded.isVisible()) && (await folded.getAttribute('aria-expanded')) !== 'true') {
    await folded.click();
    await expect(folded).toHaveAttribute('aria-expanded', 'true');
  }
  if (!(await target.isVisible()) && (await account.getAttribute('aria-expanded')) !== 'true') {
    await account.click();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
  }
  await target.click();
}
