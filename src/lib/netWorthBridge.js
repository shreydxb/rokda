import { accountValueAed, isArchived } from './accounts';
import { cashFlow } from './cashFlow';
import { debtPayments } from './debtPayments';
import { householdToday, parseDay } from './day';
import { AED_PER_USD, inrPerAedOn } from './fxHistory';
import { isAwaitingFirstValuation } from './valuation';
import { PART_GROUPS } from './netWorthInsights';

// Why net worth changed since a month was closed (docs/decisions.md, "Net
// worth says why it changed"; SHR-232). What changed says where: cash, deposits,
// investments, debts. This says why, in the causes a household can act on:
// what was kept from income, what markets did to the holdings, what the rupee
// did to money held in it, loan principal that the records count as spending,
// and accounts and holdings first recorded since. Moving money between the
// household's own accounts, or from a fund into a holding, changes none of
// these, as it changes nothing in the total. Whatever the records cannot
// explain is shown as its own line, never spread over the others: balances
// are typed in on their own days, and interest nobody recorded lands there.

const DAY_MS = 86400000;

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// The net worth a set of parts adds up to.
export function partsNet(parts = {}) {
  let net = 0;
  for (const g of PART_GROUPS) net += (g.debt ? -1 : 1) * Number(parts[g.key] ?? 0);
  return net;
}

const DEBT_TYPES = new Set(['credit_card', 'loan']);

// An amount in a currency, in AED at one rupee rate: the close's, so a
// holding's value then, its trades and its value now are all measured alike,
// and what the rupee did is kept apart. Null when it cannot be converted.
function aedAt(amount, currency, inrPerAed) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const code = String(currency ?? 'AED').toUpperCase();
  if (code === 'AED') return n;
  if (code === 'USD') return n * AED_PER_USD;
  if (code === 'INR') return inrPerAed > 0 ? n / inrPerAed : null;
  return null;
}

/**
 * The change in net worth since `snapshot` was taken, split into its causes.
 *
 * `snapshot` is the closed month the comparison starts from (it has `parts`).
 * Its `created_at` is when its parts were read from the live balances, so the
 * period runs from the day after that to today: records dated on the day of
 * the close are taken to be in it already.
 *
 * Returns `{ since, total, rows, unexplained, missing }`: `rows` are the causes
 * that moved anything, each with `key`, `label`, `amount` (its effect on net
 * worth, in AED) and `detail`; `unexplained` is the rest of `total`; `missing`
 * names holdings whose value at the close is not known, whose movement is left
 * in `unexplained` rather than guessed. Household figures only: a closed
 * month is the household's.
 */
export function netWorthBridge({ snapshot, liveParts, accounts = [], holdings = [], holdingHistory = [], holdingTrades = [], transactions = [], categories = [], debts = [], fxRateHistory = [], inrPerAedNow = null, now = new Date() }) {
  if (!snapshot?.parts) return null;
  const takenDay = householdToday(new Date(snapshot.created_at ?? `${snapshot.snapshot_date}T23:59:59+04:00`));
  const start = new Date(parseDay(takenDay).getTime() + DAY_MS);
  const today = parseDay(householdToday(now));
  const end = new Date(today.getTime() + DAY_MS);
  const after = (value) => value != null && householdToday(new Date(value)) > takenDay;
  const startDay = isoDay(start);
  const todayDay = isoDay(today);
  const inPeriod = (day) => day != null && String(day).slice(0, 10) >= startDay && String(day).slice(0, 10) <= todayDay;

  const total = partsNet(liveParts) - partsNet(snapshot.parts);

  const closeRate = inrPerAedOn(fxRateHistory, takenDay)?.rate ?? null;
  const nowRate = Number(inrPerAedNow) > 0 ? Number(inrPerAedNow) : null;
  const rupeeKnown = closeRate !== null && nowRate !== null;

  // Kept from income: what came in less what went out, by the same rules as
  // Cash flow (transfers are neither, a refund nets against spending).
  const flow = cashFlow(transactions, categories, { start, end, now });

  // Loan principal the records count as spending. An instalment is filed as
  // an expense under its debt's category, yet the part of it that paid the
  // loan down moved money from cash to the debt: net worth did not fall by
  // it. That part is at most what was paid and at most what the loans fell.
  const loanCategories = new Set(debts.map((d) => d.payment_category_id).filter(Boolean));
  let loanPaid = 0;
  for (const categoryId of loanCategories) {
    for (const p of debtPayments(transactions, categoryId, now)) if (inPeriod(p.date) && parseDay(p.date) <= today) loanPaid += p.amount;
  }
  const loansFell = Math.max(0, Number(snapshot.parts.loans ?? 0) - Number(liveParts.loans ?? 0));
  const principal = Math.min(loanPaid, loansFell);

  // Accounts first recorded since: their whole balance is new to the
  // records, not something that happened to the household's money.
  let newRecords = 0;
  let rupee = 0;
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  for (const a of accounts) {
    if (isArchived(a)) continue;
    const aed = accountValueAed(a);
    if (aed === null) continue;
    const sign = DEBT_TYPES.has(a.type) ? -1 : 1;
    if (after(a.created_at)) {
      newRecords += sign * aed;
      continue;
    }
    // Money held in rupees: what today's balance would have been worth at the
    // close's rate, against what it is worth now.
    if (rupeeKnown && String(a.currency ?? 'AED').toUpperCase() === 'INR') {
      rupee += sign * (aed - Number(a.balance) / closeRate);
    }
  }

  // Holdings: what the market did is the value now, at the close's rupee
  // rate, less the value at the close, less the money put in (buys) and plus
  // the money taken out (sales). A holding first recorded since (an opening,
  // or one entered by hand with no trades) is new to the records.
  const tradesBy = new Map();
  for (const t of holdingTrades) {
    if (!inPeriod(t.trade_date)) continue;
    if (!tradesBy.has(t.holding_id)) tradesBy.set(t.holding_id, []);
    tradesBy.get(t.holding_id).push(t);
  }
  let market = 0;
  const missing = [];
  const valueAt = (holdingId) => {
    let best = null;
    for (const p of holdingHistory) {
      if (p.holding_id !== holdingId || String(p.as_of).slice(0, 10) > takenDay) continue;
      if (!best || String(p.as_of) > String(best.as_of)) best = p;
    }
    return best ? Number(best.value_aed) : null;
  };
  const rate = closeRate ?? nowRate;
  for (const h of holdings) {
    if (isAwaitingFirstValuation(h)) continue;
    const nowAed = Number(h.value_aed ?? 0);
    const isRupee = String(h.currency ?? 'AED').toUpperCase() === 'INR';
    // Today's value at the close's rate; the rest of it is the rupee's doing.
    const nowAtClose = isRupee && rupeeKnown ? (nowAed * nowRate) / closeRate : nowAed;
    if (isRupee && rupeeKnown) rupee += nowAed - nowAtClose;

    const trades = tradesBy.get(h.id) ?? [];
    let putIn = 0;
    let opened = 0;
    let unconvertible = false;
    for (const t of trades) {
      if (t.kind === 'buy' || t.kind === 'sell') {
        const fund = accountById.get(t.funds_account_id);
        const aed = aedAt(-Number(t.cash_amount), fund?.currency ?? h.currency, rate);
        if (aed === null) unconvertible = true;
        else putIn += aed;
      } else if (t.kind === 'opening') {
        const aed = aedAt(Number(t.units) * Number(t.price), h.currency, rate);
        if (aed === null) unconvertible = true;
        else opened += aed;
      }
    }

    const createdSince = after(h.created_at);
    let before = createdSince ? 0 : valueAt(h.id);
    if (createdSince && trades.length === 0) {
      // Entered by hand since the close: all of it is new to the records.
      newRecords += nowAed;
      if (isRupee && rupeeKnown) rupee -= nowAed - nowAtClose;
      continue;
    }
    if (before === null || unconvertible) {
      missing.push(h.name);
      if (isRupee && rupeeKnown) rupee -= nowAed - nowAtClose;
      continue;
    }
    newRecords += opened;
    market += nowAtClose - before - putIn - opened;
  }

  const rows = [
    { key: 'kept', label: 'Kept from income', amount: flow.kept, detail: { income: flow.income, spend: flow.spend } },
    { key: 'principal', label: 'Loan paid down, counted as spending', amount: principal, detail: { paid: loanPaid } },
    { key: 'market', label: 'Markets', amount: market, detail: null },
    { key: 'rupee', label: 'The rupee', amount: rupeeKnown ? rupee : 0, detail: rupeeKnown ? { from: closeRate, to: nowRate } : null },
    { key: 'new', label: 'First recorded since', amount: newRecords, detail: null },
  ].filter((r) => Math.abs(r.amount) >= 0.5);
  const explained = rows.reduce((s, r) => s + r.amount, 0);
  return { since: takenDay, total, rows, unexplained: total - explained, missing, rupeeKnown };
}
