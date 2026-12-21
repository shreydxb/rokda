// Synced copy of src/lib/trades.js -- see scope.js in this same directory for
// why. Trimmed to warningLines and the two formatters it uses: the bot's trade
// confirmation words a preview's warnings exactly as the trade form does, so
// the two never disagree about a fund (SHR-435); and salesProfit, so the bot's
// profit from sales is Investments' own sum (SHR-426).

import { formatMoney } from './money.js';
import { estimateAed } from './fxHistory.js';
import { scopedValue } from './scope.js';

const round2 = (n) => Math.round(n * 100) / 100;

// What sales on the given holdings made, in dirhams: each sale's recorded
// profit at its own date's rate (dollars at the peg, rupees at that day's
// rate or, failing any, the household's), scoped like every other figure on
// Investments. A sale with no rate to value it at makes the whole figure
// unknown rather than guessed. `from` is inclusive and `to` exclusive, as
// YYYY-MM-DD; either may be left out.
export function salesProfit(trades, holdings, { from = null, to = null, scopeMemberId = null, fxHistory = [], inrPerAed = null } = {}) {
  const byId = new Map((holdings ?? []).map((h) => [h.id, h]));
  let available = true;
  let profit = 0;
  let tax = 0;
  let sales = 0;
  let taxToConfirm = 0;
  for (const t of trades ?? []) {
    const holding = byId.get(t.holding_id);
    if (t.kind !== 'sell' || !holding) continue;
    if ((from && t.trade_date < from) || (to && t.trade_date >= to)) continue;
    sales += 1;
    if (t.tax_to_confirm) taxToConfirm += 1;
    const value = estimateAed(Number(t.realised ?? 0), holding.currency, t.trade_date, fxHistory, inrPerAed);
    const taxValue = estimateAed(Number(t.tax_withheld ?? 0), holding.currency, t.trade_date, fxHistory, inrPerAed);
    if (!value || !taxValue) {
      available = false;
      continue;
    }
    profit += scopedValue(value.aed, holding, scopeMemberId);
    tax += scopedValue(taxValue.aed, holding, scopeMemberId);
  }
  return { available, profitAed: round2(profit), taxAed: round2(tax), sales, taxToConfirm };
}

const money2 = (n) => formatMoney(n, { decimals: 2 });
const signedMoney = (currency, n) => `${currency} ${Number(n) < 0 ? '-' : ''}${money2(n)}`;

// What the preview warns about, one line each, in the order the bot gives them.
// A fund nobody has confirmed a balance for yet (both funds start at 0 on
// go-live) would otherwise warn on every buy that it is going below zero;
// what is actually true is that its balance has not been set.
// (The type below is for Deno's checker, which would otherwise read lastPrice
// as always null from its default; the copy's code is unchanged.)
/**
 * @param {{ warnings?: unknown[], funds_balance_after?: unknown }} effect
 * @param {{ holdingName: string, fundName: string, fundConfirmed: boolean, currency: string, lastPrice?: number | null }} ctx
 */
export function warningLines(effect, { holdingName, fundName, fundConfirmed, currency, lastPrice = null }) {
  const warnings = Array.isArray(effect?.warnings) ? effect.warnings.map(String) : [];
  const lines = [];
  if (warnings.includes('possible_duplicate')) {
    lines.push('This looks like a trade already saved: same stock, units and price within two days.');
  }
  if (warnings.includes('fund_below_zero')) {
    const after = signedMoney(currency, effect.funds_balance_after);
    lines.push(
      fundConfirmed
        ? `${fundName} would go to ${after}. If you added money, record that too.`
        : `${fundName} has no confirmed balance yet, so it would show ${after} until you set it.`,
    );
  }
  if (warnings.includes('price_off_market')) {
    lines.push(lastPrice ? `Check the price: ${holdingName} was last ${currency} ${money2(lastPrice)}.` : 'Check the price: it is far from the last price.');
  }
  if (warnings.includes('fund_confirmed_after')) {
    lines.push(`${fundName} is not moved: its balance was confirmed after this trade.`);
  }
  return lines;
}
