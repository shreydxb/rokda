// A payment that covers several months (a rent cheque for two, say) is
// counted in each month it covers, a share in each, wherever spending is
// added up by month: Budget, Overview's month, Month end, the bot's budget
// and spending checks. Activity still lists the one payment on the day it
// went. transactions.covers_months says how many months, from the payment's
// own month on (docs/decisions.md, "A payment can cover several months").
//
// spreadForMonths turns each such payment into one row per month it covers,
// on the same day of each month (the last day where a month is shorter),
// with the amount, and a split record's lines, divided between them. The
// first share keeps the payment's id and any cent left over, so the shares add
// up to the payment exactly. Every other row is passed through unchanged. A
// share dated after today is not yet posted, so it counts once its month
// comes, as a scheduled record would. A share is marked spreadOf (the
// payment's id), spreadPart and spreadMonths, so a list can say what it is.
// The bot shares this file (supabase/functions/_shared/applib/spread.js).

const MAX_MONTHS = 24;

/**
 * How many months a payment covers: a whole number from 1 to 24, and 1 for
 * anything else.
 * @param {{ covers_months?: number|string|null }|null|undefined} t
 */
export function coversMonths(t) {
  const n = Number(t?.covers_months);
  return Number.isInteger(n) && n > 1 && n <= MAX_MONTHS ? n : 1;
}

// The same day `add` months on, as YYYY-MM-DD, clamped to the month's end.
function monthsOn(occurredAt, add) {
  const [y, m, d] = String(occurredAt).slice(0, 10).split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + add, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(d, last);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// An amount divided into n parts in whole cents, the first taking what is
// left over, so the parts add up to the amount.
function parts(amount, n) {
  const cents = Math.round(Number(amount) * 100);
  const each = Math.trunc(cents / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? cents - each * (n - 1) : each) / 100);
}

// A split record's lines divided the same way. Each line but the last is
// divided on its own; the last takes what each month's share of the lines'
// total leaves, so a month's lines add up to that month's share of the
// payment and each line's months add up to the line.
function lineParts(lines, n) {
  if (!lines.length) return [];
  const own = lines.slice(0, -1).map((line) => parts(line.amount, n));
  const total = parts(lines.reduce((sum, line) => sum + Math.round(Number(line.amount) * 100), 0) / 100, n);
  const last = total.map((month, i) => (Math.round(month * 100) - own.reduce((sum, p) => sum + Math.round(p[i] * 100), 0)) / 100);
  return [...own, last];
}

/**
 * @template {{ id: string, amount: number|string, occurred_at: string, covers_months?: number|string|null, transaction_splits?: Array<{ amount: number|string }> }} T
 * @param {T[]} transactions
 * @returns {Array<T & { spreadOf?: string, spreadPart?: number, spreadMonths?: number }>}
 */
export function spreadForMonths(transactions) {
  const out = [];
  for (const t of transactions ?? []) {
    const n = coversMonths(t);
    if (n === 1 || !t?.occurred_at) {
      out.push(t);
      continue;
    }
    const amounts = parts(t.amount, n);
    const lines = lineParts(t.transaction_splits ?? [], n);
    for (let i = 0; i < n; i++) {
      out.push({
        ...t,
        id: i === 0 ? t.id : `${t.id}#${i + 1}`,
        amount: amounts[i],
        occurred_at: monthsOn(t.occurred_at, i),
        ...(t.transaction_splits ? { transaction_splits: t.transaction_splits.map((line, k) => ({ ...line, amount: lines[k][i] })) } : {}),
        spreadOf: t.id,
        spreadPart: i + 1,
        spreadMonths: n,
      });
    }
  }
  return out;
}
