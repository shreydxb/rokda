// Load outcomes, told honestly (QA-10, SHR-251).
//
// The data hooks used to turn a failed query into an empty array. A failed
// holdings fetch then looked exactly like "no investments", and a failed debts
// fetch like "no debts" — a network error produced a confident zero. These
// helpers keep the three outcomes distinct: loaded, empty, failed.

export const SOURCE_LABELS = {
  accounts: 'accounts',
  transactions: 'transactions',
  categories: 'categories',
  recurring: 'recurring bills',
  budgets: 'budgets',
  intake: 'the inbox',
  netWorthSnapshots: 'net-worth history',
  netWorthDays: 'net worth by night',
  holdings: 'investments',
  holdingHistory: 'holding history',
  holdingTrades: 'trades',
  holdingDividends: 'dividends',
  dividendSpecialParts: 'one-off dividend parts',
  dividendEvents: 'dividend dates and amounts',
  dividendSplits: 'share splits',
  dividendFeedStatus: 'dividend feed status',
  taxReturns: 'tax returns',
  taxReturnEvents: 'refund records',
  taxStatements: 'tax statements',
  taxStatementLines: 'tax statement lines',
  categoryRules: 'category rules',
  goals: 'goals',
  goalContributions: 'goal contributions',
  debts: 'debts',
  assumptions: 'planning assumptions',
  goalAllocations: 'goal funding',
  balanceEvents: 'balance history',
  independenceIncome: 'later income',
  afterWorkCosts: 'costs after work stops',
  memberLife: 'ages for the life plan',
  notes: 'household notes',
  statementReconciliations: 'card statements',

  backupRecords: 'backup records',
  yearlyChecks: 'yearly checks',
  transactionLinks: 'transfer links',
  subscriptionDismissals: 'subscriptions set aside',
  fxRateHistory: 'exchange-rate history',
  household: 'your household',
};

export function labelFor(key) {
  return SOURCE_LABELS[key] ?? key;
}

// Which sources failed on the most recent attempt.
export function failedSources(errors = {}) {
  return Object.entries(errors)
    .filter(([, error]) => error)
    .map(([key]) => key);
}

// True when any of the named inputs failed — a figure that depends on them
// must be withheld rather than shown as a total that happens to omit them.
export function anyFailed(errors = {}, keys = []) {
  return keys.some((key) => Boolean(errors?.[key]));
}

export function failureMessage(errors = {}) {
  const failed = failedSources(errors);
  if (failed.length === 0) return null;
  const names = failed.map(labelFor);
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Couldn’t load ${list}.`;
}

// The named sources that failed and have never loaded (useSources' `loaded`).
// What a screen holds for them is the empty placeholder, not data, so a list
// built on one must say it couldn't load rather than "none yet", and a figure
// built on one is withheld. A source that loaded before and failed on a
// refresh keeps its last records, which are still the household's own.
export function neverLoaded({ errors = {}, loaded = {} } = {}, keys = []) {
  return keys.filter((key) => Boolean(errors?.[key]) && !loaded?.[key]);
}

// "Couldn't load goals and debts." for a list of source keys.
export function couldntLoad(keys = []) {
  return failureMessage(Object.fromEntries(keys.map((key) => [key, true])));
}
