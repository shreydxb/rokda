// Carrying a budget into a month that has none: the latest earlier month's
// lines, for that month and the rest of its year. The month a line already has
// a budget of its own is left alone, and an archived category is not brought
// back.
const at = (year, month) => year * 12 + month - 1;

export function budgetToCarry({ budgets = [], categories = [], year, month }) {
  if (budgets.some((b) => b.year === year && b.month === month)) return null;
  const earlier = budgets.filter((b) => at(b.year, b.month) < at(year, month));
  if (earlier.length === 0) return null;
  const latest = Math.max(...earlier.map((b) => at(b.year, b.month)));
  const open = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  const lines = earlier.filter((b) => at(b.year, b.month) === latest && open.has(b.category_id));
  if (lines.length === 0) return null;
  const from = new Date(Math.floor(latest / 12), latest % 12, 1);
  const taken = new Set(budgets.map((b) => `${b.category_id} ${at(b.year, b.month)}`));
  const rows = [];
  for (let m = month; m <= 12; m += 1) {
    for (const b of lines) {
      if (taken.has(`${b.category_id} ${at(year, m)}`)) continue;
      rows.push({ household_id: b.household_id, category_id: b.category_id, year, month: m, amount: Number(b.amount), alerts_enabled: b.alerts_enabled ?? true });
    }
  }
  return { fromLabel: from.toLocaleDateString('en-GB', { month: 'long' }), until: month === 12 ? null : year, lines: lines.length, rows };
}
