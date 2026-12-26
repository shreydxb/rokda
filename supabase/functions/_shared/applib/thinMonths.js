// Synced copy of src/lib/thinMonths.js.
// A month nobody kept up with is not a usual month. December 2026 held five
// records against a hundred in the months before it, and would have halved
// "your usual month" and flattered the retirement plan from 1 January.
//
// A finished month is thin when it holds under a third of the records its
// household usually keeps (the median finished month). With a median under ten
// there is no habit to compare with, so nothing is thin.
const HABIT = 10;

/** @param {Map<string, number>} counts records by month key, finished months only */
export function thinMonthKeys(counts) {
  const sorted = [...counts.values()].filter((n) => n > 0).sort((a, b) => a - b);
  if (sorted.length < 3) return new Set();
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  if (median < HABIT) return new Set();
  return new Set([...counts].filter(([, n]) => n > 0 && n * 3 < median).map(([key]) => key));
}
