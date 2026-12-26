// Home's first line: how the month is going, in words. Three parts, so the
// screen can set the figure apart: { before, figure, after, tone }.
const plain = (before) => ({ before, figure: null, after: '', tone: null });
const monthName = (d) => d.toLocaleDateString('en-GB', { month: 'long' });

export function homeStory({ month, unread = false, now = new Date(), money }) {
  if (unread) return plain('Couldn’t load your records');
  const name = monthName(now);
  if (!(month.spent > 0.005)) return plain(now.getDate() <= 7 ? `A clean page for ${name}` : `Nothing recorded for ${name} yet`);
  const amount = (v) => `${money.code} ${money.fmt(v)}`;
  // Too little of a usual month to compare with this early in one.
  if (month.usualByNow === null || month.usualByNow < 1) return { before: `${name} so far: `, figure: amount(month.spent), after: ' spent', tone: null };
  const gap = month.spent - month.usualByNow;
  if (Math.abs(gap) < month.usualByNow * 0.05) return plain(`${name} is right on your usual pace`);
  return gap < 0
    ? { before: 'You’ve spent ', figure: amount(-gap), after: ` less than usual this ${name}`, tone: 'pos' }
    : { before: 'You’ve spent ', figure: amount(gap), after: ` more than usual this ${name}`, tone: 'neg' };
}
