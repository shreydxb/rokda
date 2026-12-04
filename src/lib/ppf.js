import { parseDay } from './day';

// A PPF account (accounts.scheme = 'ppf') is valued by the database from its
// passbook, its deposits and its rate (docs/decisions.md, "A PPF account is
// kept by its rules"). What the app adds is what the rules ask of the
// household: no more than a lakh and a half in a financial year, and, for an
// account held from abroad that cannot be extended, taking the money out when
// it matures.

// Rupees a financial year can take into a PPF account.
export const PPF_YEAR_LIMIT = 150000;

// How many days before maturity the To do starts asking.
const MATURITY_NOTICE_DAYS = 90;

export const isPpf = (account) => account?.scheme === 'ppf';

/**
 * The financial year (1 April to 31 March) a day falls in, as its first and
 * last days, YYYY-MM-DD.
 * @param {string} day YYYY-MM-DD
 */
export function financialYear(day) {
  const [y, m] = String(day).slice(0, 10).split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return { start: `${start}-04-01`, end: `${start + 1}-03-31`, label: `${start}–${String(start + 1).slice(2)}` };
}

/**
 * Rupees already deposited into the account in the financial year of `day`:
 * the money-in side of each transfer into it, in rupees where it was
 * recorded in rupees and at `inrPerAed` otherwise. `exceptId` leaves out the
 * deposit being edited.
 */
export function ppfYearDeposits(transactions, accountId, day, inrPerAed, exceptId = null) {
  const { start, end } = financialYear(day);
  let total = 0;
  for (const t of transactions ?? []) {
    if (t.account_id !== accountId || t.kind !== 'transfer' || t.id === exceptId) continue;
    const on = String(t.occurred_at).slice(0, 10);
    if (on < start || on > end || Number(t.amount) <= 0) continue;
    const rupees = t.currency === 'INR' && t.native_amount != null ? Number(t.native_amount) : Number(t.amount) * (Number(inrPerAed) || 0);
    total += Math.abs(rupees);
  }
  return Math.round(total * 100) / 100;
}

/**
 * To do items for PPF accounts maturing within 90 days, or matured and still
 * open: from abroad the account cannot be extended, and it earns nothing
 * after maturity, so the money is to be taken out.
 */
export function ppfMaturityItems(accounts, scopeMemberId, now = new Date()) {
  const items = [];
  for (const a of accounts ?? []) {
    if (!isPpf(a) || !a.maturity_date || a.archived_at != null) continue;
    if (!(scopeMemberId === null || a.is_shared || a.owner_member_id === scopeMemberId)) continue;
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const days = Math.round((parseDay(a.maturity_date) - today) / 86400000);
    if (days > MATURITY_NOTICE_DAYS) continue;
    const on = parseDay(a.maturity_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    items.push({
      id: `ppf-maturity-${a.id}`,
      kind: 'ppf_maturity',
      severity: days <= 0 ? 'warn' : 'info',
      title: days <= 0 ? `${a.name} has matured` : `${a.name} matures on ${on}`,
      name: a.name,
      status: days <= 0 ? `Matured ${on}` : `Matures in ${days}d`,
      accountId: a.id,
      detail: 'It earns nothing after maturity and cannot be extended from abroad: plan the withdrawal with the bank, then record it as a transfer out and archive the account.',
    });
  }
  return items;
}
