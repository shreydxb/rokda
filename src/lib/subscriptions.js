import { addMonthsClamped, isPosted, parseDay, startOfDay } from './day';
import { isoDay } from './statements';
import { scopedValue } from './scope';
import { isTransfer } from './transactionKind';
import { normaliseMerchant } from './merchants';

// Money -> Recurring's subscription finder (docs/decisions.md, "Recurring
// finds what looks like a subscription"): merchants charged at a steady
// rhythm for about the same amount that are not set up as a bill yet, each
// offered as one. Nothing is stored about them; a merchant the household says
// is not a subscription is kept in subscription_dismissals by its reduced
// name, and is not offered again.

const DAY_MS = 86400000;

// The rhythms a subscription can have, with the gaps between charges each
// accepts (a monthly charge lands on the 28th one month and the 3rd the
// next), how many charges it takes to believe it, and how many a year it is.
const RHYTHMS = [
  { cadence: 'weekly', min: 6, max: 8, charges: 3, perYear: 52, step: (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n) },
  { cadence: 'monthly', min: 26, max: 35, charges: 3, perYear: 12, step: (d, n) => addMonthsClamped(d, n) },
  { cadence: 'quarterly', min: 84, max: 98, charges: 3, perYear: 4, step: (d, n) => addMonthsClamped(d, 3 * n) },
  { cadence: 'yearly', min: 350, max: 380, charges: 2, perYear: 1, step: (d, n) => addMonthsClamped(d, 12 * n) },
];

// How far a charge may be from the usual one and still be the same
// subscription: a price rise of up to this much stays one subscription.
const AMOUNT_TOLERANCE = 0.15;

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

// A merchant's charges split by amount, so two subscriptions billed by one
// company (two app subscriptions, say) are told apart: each charge joins the
// first group whose usual amount it is close to.
function byAmount(charges) {
  const groups = [];
  for (const c of [...charges].sort((a, b) => a.date - b.date)) {
    const group = groups.find((g) => Math.abs(c.amount - median(g.map((x) => x.amount))) <= median(g.map((x) => x.amount)) * AMOUNT_TOLERANCE);
    if (group) group.push(c);
    else groups.push([c]);
  }
  return groups;
}

// The rhythm every gap between the charges fits, or null.
function rhythmOf(charges) {
  if (charges.length < 2) return null;
  const gaps = [];
  for (let i = 1; i < charges.length; i += 1) gaps.push(Math.round((charges[i].date - charges[i - 1].date) / DAY_MS));
  return RHYTHMS.find((r) => charges.length >= r.charges && gaps.every((g) => g >= r.min && g <= r.max)) ?? null;
}

const mostCommon = (values) => {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = null;
  for (const [v, n] of counts) if (!best || n > best[1]) best = [v, n];
  return best?.[0] ?? null;
};

// Whether a bill already set up covers this subscription: its name reduces to
// the merchant's (or one contains the other), or it is for about the same
// amount in the same category.
function coveredBy(recurring, key, amount, categoryId) {
  return recurring.some((r) => {
    if (!(Number(r.amount) < 0)) return false;
    const name = normaliseMerchant(r.name);
    if (name && (name === key || name.includes(key) || key.includes(name))) return true;
    const close = Math.abs(Math.abs(Number(r.amount)) - amount) <= amount * 0.2;
    return close && !!categoryId && r.category_id === categoryId;
  });
}

// The subscriptions found in the records, largest yearly cost first. Each
// has its merchant as last written, its rhythm, its latest amount (the
// person's part in their own view) and what it costs a year, when it was last
// charged and is next expected, its category, account and owner as charged,
// its latest change of price, and whether it seems to have
// stopped: two expected charges missed (one, a month on, for a yearly one).
// One that stopped long ago, three charges back, is not listed.
export function findSubscriptions({ transactions = [], recurring = [], dismissed = new Set(), scopeMemberId = null, now = new Date() }) {
  const today = startOfDay(now);
  const byMerchant = new Map();
  for (const t of transactions) {
    if (isTransfer(t) || t.kind === 'refund' || !(Number(t.amount) < 0) || !isPosted(t, now)) continue;
    const key = normaliseMerchant(t.merchant);
    if (!key || dismissed.has(key)) continue;
    const amount = Math.abs(scopedValue(Number(t.amount), t, scopeMemberId));
    if (!(amount > 0)) continue;
    if (!byMerchant.has(key)) byMerchant.set(key, []);
    byMerchant.get(key).push({ t, amount, date: startOfDay(parseDay(t.occurred_at)) });
  }

  const found = [];
  for (const [key, charges] of byMerchant) {
    for (const group of byAmount(charges)) {
      const rhythm = rhythmOf(group);
      if (!rhythm) continue;
      const last = group[group.length - 1];
      const usual = median(group.map((c) => c.amount));
      const categoryId = mostCommon(group.map((c) => c.t.category_id));
      if (coveredBy(recurring, key, usual, categoryId)) continue;
      const next = rhythm.step(last.date, 1);
      const after = (n, days) => today - rhythm.step(last.date, n) > days * DAY_MS;
      // Gone three charges back (two, for a yearly one): not a subscription
      // any more.
      if (rhythm.cadence === 'yearly' ? after(2, 30) : after(3, 30)) continue;
      const stopped = rhythm.cadence === 'yearly' ? after(1, 30) : after(2, 7);
      // The latest change of price, however many charges ago.
      let priceChange = null;
      for (let i = group.length - 1; i > 0 && !priceChange; i -= 1) {
        const [before, after] = [group[i - 1], group[i]];
        if (Math.abs(after.amount - before.amount) >= Math.max(1, before.amount * 0.02)) priceChange = { from: before.amount, to: after.amount, on: after.date };
      }
      const shared = group.every((c) => c.t.is_shared);
      found.push({
        key: group.length === charges.length ? key : `${key}#${Math.round(usual)}`,
        merchantKey: key,
        name: String(last.t.merchant).trim(),
        cadence: rhythm.cadence,
        amount: last.amount,
        yearly: last.amount * rhythm.perYear,
        count: group.length,
        last: last.date,
        next,
        stopped,
        priceChange,
        categoryId,
        accountId: last.t.account_id ?? null,
        isShared: shared,
        ownerMemberId: shared ? null : (last.t.owner_member_id ?? null),
      });
    }
  }
  return found.sort((a, b) => Number(a.stopped) - Number(b.stopped) || b.yearly - a.yearly);
}

// What the subscriptions still running cost a year.
export function yearlyTotal(found) {
  return found.filter((s) => !s.stopped).reduce((sum, s) => sum + s.yearly, 0);
}

// The bill a subscription is offered as, for the Recurring editor: its name,
// amount, rhythm, next date (rolled on to today or later), category, account
// and owner. Amounts are AED, as the records are.
export function billFromSubscription(s, now = new Date()) {
  const rhythm = RHYTHMS.find((r) => r.cadence === s.cadence);
  const today = startOfDay(now);
  let next = s.next;
  for (let n = 2; next < today && n < 1000; n += 1) next = rhythm.step(s.last, n);
  return {
    name: s.name,
    amount: Math.round(s.amount * 100) / 100,
    cadence: s.cadence,
    next_due_date: isoDay(next),
    category_id: s.categoryId ?? '',
    account_id: s.accountId ?? '',
    owner: s.isShared ? 'shared' : (s.ownerMemberId ?? 'shared'),
  };
}
