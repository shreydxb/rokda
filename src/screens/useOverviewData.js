import { supabase } from '../lib/supabaseClient';
import { readAllPages } from '../lib/pagedRead';
import { useSources } from '../lib/useSources';
import { householdToday } from '../lib/day';
import { addMonths } from '../lib/dividendHistory';

// One entry per query. Failures are reported per source rather than collapsed
// into a single flag, so a screen can say exactly what is missing (QA-10).
//
// Every source is read a page at a time (readAllPages): the API stops at
// 1,000 rows without saying so. Each query ends in a unique column, so the
// pages cannot overlap or skip a row.
const SOURCES = [
  { key: 'accounts', query: (id) => supabase.from('accounts').select('*').eq('household_id', id).order('created_at').order('id') },
  {
    key: 'transactions',
    query: (id) =>
      supabase
        .from('transactions')
        // A split record's lines come with it (lib/splits.js).
        .select('*, categories(id, name, kind), transaction_splits(id, category_id, amount)')
        .eq('household_id', id)
        .order('occurred_at', { ascending: false })
        .order('id'),
  },
  { key: 'categories', query: (id) => supabase.from('categories').select('*').eq('household_id', id).order('name').order('id') },
  { key: 'recurring', query: (id) => supabase.from('recurring').select('*').eq('household_id', id).order('next_due_date').order('id') },
  { key: 'budgets', query: (id) => supabase.from('budgets').select('*').eq('household_id', id).order('id') },
  { key: 'intake', query: (id) => supabase.from('intake').select('*').eq('household_id', id).order('created_at', { ascending: false }).order('id') },
  {
    key: 'netWorthSnapshots',
    query: (id) => supabase.from('net_worth_snapshots').select('*').eq('household_id', id).order('snapshot_date').order('id'),
  },
  // Net worth each night, for Home's line (docs/decisions.md, "Net worth is
  // recorded every night").
  { key: 'netWorthDays', query: (id) => supabase.from('net_worth_days').select('day, assets, liabilities, parts, created_at').eq('household_id', id).order('day') },
  // Which spending paid a loan: an instalment is filed under its debt's
  // category, and Net worth's why gives back the principal part of it.
  { key: 'debts', query: (id) => supabase.from('debts').select('*').eq('household_id', id).order('created_at').order('id') },
  { key: 'holdings', query: (id) => supabase.from('holdings').select('*').eq('household_id', id).order('created_at').order('id') },
  // RLS scopes this to the caller's household via a join on holdings, so no explicit filter needed.
  { key: 'holdingHistory', query: () => supabase.from('holding_value_history').select('*').order('as_of').order('id') },
  // A holding's trades, for its editor and what sales made (SHR-371).
  // Members read them; only the trade functions write them.
  {
    key: 'holdingTrades',
    query: (id) => supabase.from('holding_trades').select('*').eq('household_id', id).order('trade_date').order('created_at').order('id'),
  },
  // A holding's dividends and the one-off parts of the feed's dividends
  // (SHR-366), for its editor. Members read them; only the dividend
  // functions write them.
  {
    key: 'holdingDividends',
    query: (id) => supabase.from('holding_dividends').select('*').eq('household_id', id).order('created_at').order('id'),
  },
  // One row per event in a household, so the event orders it.
  { key: 'dividendSpecialParts', query: (id) => supabase.from('dividend_special_parts').select('*').eq('household_id', id).order('event_id') },
  // What each share the feed follows has paid, and its splits, for the
  // Dividends tab: market data, the same for every household. Five years of
  // events is all its sums look back over (a one-off is judged against the
  // 24 months before a payment of the last 24).
  {
    key: 'dividendEvents',
    query: () => supabase.from('dividend_events').select('*').gte('ex_date', addMonths(householdToday(), -60)).order('symbol').order('ex_date').order('id'),
  },
  { key: 'dividendSplits', query: () => supabase.from('dividend_splits').select('*').order('symbol').order('effective_date') },
  // When the feed last checked the household's shares (never its errors).
  { key: 'dividendFeedStatus', query: () => supabase.rpc('dividend_feed_status').order('symbol').order('provider').order('kind') },
  // Each member's tax returns, what became of their refunds, and the AIS and
  // Form 26AS read from the department (dividend tax years). Members read
  // them; only the tax functions write them.
  { key: 'taxReturns', query: (id) => supabase.from('tax_returns').select('*').eq('household_id', id).order('financial_year').order('id') },
  {
    key: 'taxReturnEvents',
    query: (id) => supabase.from('tax_return_events').select('*').eq('household_id', id).order('happened_on').order('created_at').order('id'),
  },
  {
    key: 'taxStatements',
    query: (id) => supabase.from('tax_statements').select('*').eq('household_id', id).order('financial_year').order('source').order('id'),
  },
  {
    key: 'taxStatementLines',
    query: (id) => supabase.from('tax_statement_lines').select('*').eq('household_id', id).order('statement_id').order('payer'),
  },
  { key: 'categoryRules', query: (id) => supabase.from('category_rules').select('*').eq('household_id', id).order('created_at').order('id') },
  {
    key: 'statementReconciliations',
    query: (id) => supabase.from('statement_reconciliations').select('*').eq('household_id', id).order('statement_date', { ascending: false }).order('id'),
  },
  { key: 'backupRecords', query: (id) => supabase.from('backup_records').select('*').eq('household_id', id).order('done_on', { ascending: false }).order('id') },
  // Notes the household checks once a year, for Needs attention (lib/yearlyChecks.js).
  {
    key: 'yearlyChecks',
    query: (id) => supabase.from('household_notes').select('id, title, check_yearly, checked_on').eq('household_id', id).eq('check_yearly', true).order('position').order('id'),
  },
  // Which transactions are two sides of one transfer (docs/decisions.md,
  // "Transfers are neither income nor spending").
  { key: 'transactionLinks', query: (id) => supabase.from('transaction_links').select('*').eq('household_id', id).order('created_at').order('id') },
  // Merchants the household said are not a subscription, for Recurring's
  // finder (docs/decisions.md, "Recurring finds what looks like a subscription").
  { key: 'subscriptionDismissals', query: (id) => supabase.from('subscription_dismissals').select('*').eq('household_id', id).order('created_at').order('id') },
  // Rupees per dirham by day, so a payment in rupees is estimated at its own
  // date's rate (docs/decisions.md, "A payment in rupees keeps both amounts").
  // The same for every household. One pair, so the day is unique.
  {
    key: 'fxRateHistory',
    query: () => supabase.from('fx_rate_history').select('base, quote, day, rate').eq('base', 'AED').eq('quote', 'INR').order('day'),
  },
].map((source) => ({ ...source, run: (id) => readAllPages(() => source.query(id)) }));

// The sources this hook loads, so a test can check each has a name to fail with.
export const OVERVIEW_SOURCE_KEYS = SOURCES.map((source) => source.key);

const EMPTY_STATE = {
  loading: false,
  accounts: [],
  transactions: [],
  categories: [],
  recurring: [],
  budgets: [],
  intake: [],
  netWorthSnapshots: [],
  netWorthDays: [],
  debts: [],
  holdings: [],
  holdingHistory: [],
  holdingTrades: [],
  holdingDividends: [],
  dividendSpecialParts: [],
  dividendEvents: [],
  dividendSplits: [],
  dividendFeedStatus: [],
  categoryRules: [],
  statementReconciliations: [],
  backupRecords: [],
  yearlyChecks: [],
  transactionLinks: [],
  subscriptionDismissals: [],
  fxRateHistory: [],
  errors: {},
  loadedAt: null,
};

// Overview reads debts with Planning's records (usePlanningData), so it leaves
// them out here (SHR-441).
const SOURCES_WITHOUT_DEBTS = SOURCES.filter((source) => source.key !== 'debts');

export function useOverviewData(householdId, { debts = true } = {}) {
  return useSources(householdId, debts ? SOURCES : SOURCES_WITHOUT_DEBTS, EMPTY_STATE);
}

// The six of these that Planning's tabs read. Planning used to load all
// fourteen, wait for every one before showing anything, and name a failed
// backup or rule read in its own banner.
export const PLANNING_INPUT_KEYS = ['accounts', 'transactions', 'categories', 'recurring', 'budgets', 'holdings'];
const PLANNING_INPUT_SOURCES = SOURCES.filter((source) => PLANNING_INPUT_KEYS.includes(source.key));
const PLANNING_INPUT_EMPTY = { loading: false, accounts: [], transactions: [], categories: [], recurring: [], budgets: [], holdings: [], errors: {}, loadedAt: null };

export function usePlanningInputs(householdId) {
  return useSources(householdId, PLANNING_INPUT_SOURCES, PLANNING_INPUT_EMPTY);
}

// The six the Inbox's review reads (SHR-432). It used to load all of
// Overview's, wait for every one, and name a failed tax-return read in its
// own banner.
const INBOX_INPUT_KEYS = ['accounts', 'categories', 'intake', 'categoryRules', 'transactions', 'fxRateHistory'];
const INBOX_INPUT_SOURCES = SOURCES.filter((source) => INBOX_INPUT_KEYS.includes(source.key));
const INBOX_INPUT_EMPTY = { loading: false, accounts: [], categories: [], intake: [], categoryRules: [], transactions: [], fxRateHistory: [], errors: {}, loadedAt: null };

export function useInboxInputs(householdId) {
  return useSources(householdId, INBOX_INPUT_SOURCES, INBOX_INPUT_EMPTY);
}

export { isLiabilityAccount } from '../lib/accounts';
