// The household's cash over the next 30 days, from what is already known:
// bills, pay and cards falling due. Everyday spending isn't in it, and the
// screen says so.
//
// A bill charged to a card reaches the bank when the card is paid, so only the
// card's payment counts; moving money between your own bank accounts changes
// nothing; and a card with a payment of its own scheduled isn't counted twice.
import { accountValueAed, isArchived, isCashAccount } from './accounts';
import { daysUntilDue } from './creditCard';
import { startOfDay } from './day';

const DAY = 86400000;

/**
 * @param items every occurrence due in the window (overviewMath next30Items
 *   with nothing waiting), each with dueDate, name and a signed AED amount
 */
export function cashAhead({ items, accounts, cash, now = new Date(), days = 30 }) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const today = startOfDay(now);
  const events = [];
  const scheduledCards = new Set();
  let unknown = 0;
  for (const item of items) {
    const from = byId.get(item.account_id);
    const to = byId.get(item.transfer_to_account_id);
    if (from?.type === 'credit_card' && Number(item.amount) < 0) continue;
    if (to && isCashAccount(to)) continue;
    if (to?.type === 'credit_card') scheduledCards.add(to.id);
    const day = Math.round((startOfDay(item.dueDate) - today) / DAY);
    if (day < 0 || day > days) continue;
    events.push({ key: item.occurrenceKey, day, name: item.name, amount: Number(item.amount) });
  }
  for (const card of accounts) {
    if (card.type !== 'credit_card' || isArchived(card) || scheduledCards.has(card.id)) continue;
    const owed = accountValueAed(card);
    const day = daysUntilDue(card.due_day, now);
    if ((owed ?? Number(card.balance ?? 0)) <= 0 || day === null || day > days) continue;
    if (owed === null) unknown += 1;
    else events.push({ key: `card-${card.id}`, day, name: card.name, amount: -owed });
  }
  events.sort((a, b) => a.day - b.day || b.amount - a.amount);
  const line = [];
  let left = cash;
  for (let d = 0; d <= days; d += 1) {
    for (const e of events) if (e.day === d) left += e.amount;
    line.push(Math.round(left * 100) / 100);
  }
  const lowest = Math.min(...line);
  return { line, events, low: { day: line.indexOf(lowest), value: lowest }, unknown };
}
