import { liquidTotalAed, unvaluedLiquidAccounts } from './cashCover';

// The household's cash reserve (Planning audit, 2.11), from the liquid cash
// Overview and the Telegram bot's cash-cover check count, as months of
// spending.

// The cash reserve: the open current, savings and cash accounts, as months of
// the plan's spending (`monthlySpend`, on its chosen basis), against the money
// the household keeps rather than spends (`keptCost`, its kept goals, like an
// emergency fund) as the target. Months are null without spending to divide
// by, and the target null without a kept goal. A liquid account with no AED
// value counts as nothing, and `unvalued` says how many there are.
export function cashReserve({ accounts = [], monthlySpend = null, keptCost = 0 }) {
  const liquid = liquidTotalAed(accounts);
  const perMonth = monthlySpend > 0 ? monthlySpend : null;
  return {
    liquid,
    unvalued: unvaluedLiquidAccounts(accounts).length,
    months: perMonth ? liquid / perMonth : null,
    target: keptCost > 0 ? keptCost : null,
    targetMonths: perMonth && keptCost > 0 ? keptCost / perMonth : null,
  };
}
