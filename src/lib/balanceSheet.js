// The accounts one sheet sets the balances of, and what each entry saves
// (screens/wealth/BalancesSheet.jsx).
import { isArchived, isCashAccount, isDerivedBalance, isLiabilityAccount } from './accounts';

const SECTIONS = [
  { id: 'bank', label: 'Bank and cash', hint: 'What each holds today' },
  { id: 'owed', label: 'Cards and loans', hint: 'What you owe today' },
  { id: 'broker', label: 'Cash at brokers', hint: 'Money not invested yet' },
  { id: 'other', label: 'Everything else', hint: 'What each is worth today' },
];
const sectionOf = (a) => (isCashAccount(a) ? 'bank' : isLiabilityAccount(a) ? 'owed' : a.type === 'broker_funds' ? 'broker' : 'other');

// Open accounts whose balance is a person's word. A deposit's and a PPF's are
// worked out from their terms, so they are not asked for; one missing its
// terms is set in its own editor.
export function balanceSections(accounts = []) {
  const asked = accounts.filter((a) => !isArchived(a) && !isDerivedBalance(a) && a.type !== 'fd' && a.scheme !== 'ppf');
  return SECTIONS.map((s) => ({ ...s, accounts: asked.filter((a) => sectionOf(a) === s.id) })).filter((s) => s.accounts.length > 0);
}

// "12,500.50", "12 500" or "-300" as a number; null when it isn't one.
export function readAmount(text) {
  const bare = String(text ?? '').replace(/[,\s]/g, '').replace('−', '-');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(bare) ? Number(bare) : null;
}

// A loan can't be in credit, so one typed below zero is what it owes, as the
// account's own editor reads it.
export const balanceToStore = (account, amount) => (account.type === 'loan' ? Math.abs(amount) : amount);

// The end of the day given in Dubai, or now while that is still ahead: the
// moment decides which trades and dividends a balance already holds.
export const asOfMoment = (day, now = new Date()) => new Date(Math.min(new Date(`${day}T23:59:59+04:00`), now)).toISOString();
