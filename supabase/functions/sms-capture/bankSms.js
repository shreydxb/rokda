// Reads a bank's SMS: what was paid, where, on which card and when. No AI:
// a bank writes the same few sentences every time, so these never leave for
// the AI service and cost nothing (docs/decisions.md, "Bank messages arrive
// by themselves").
//
// Anything not clearly a payment is left alone, with why. One that is, but in
// a wording not known in full, is kept with a low confidence, so the Inbox
// asks for a look.
import { householdToday } from '../_shared/applib/day.js';

const CURRENCY = 'AED|USD|INR|EUR|GBP|SAR|QAR|OMR|BHD|KWD|CHF|THB|TRY|Dhs?|Rs|₹';
const MONEY = new RegExp(`(?:\\b(${CURRENCY})(?![a-z])\\.?|(₹))\\s*([\\d,]+(?:\\.\\d+)?)|\\b([\\d,]+(?:\\.\\d+)?)\\s*(${CURRENCY})\\b`, 'i');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MS = 86400000;

// A one-time code is never kept, whatever else the message says.
const CODE = /\botp\b|\bone[- ]?time[- ]?(?:password|passcode|pin|code)\b|\b(?:verification|activation|security|authori[sz]ation) code\b|\bpasscode\b/i;
const DECLINED = /\b(?:declined|unsuccessful|not successful|failed|rejected|could not be (?:processed|completed))\b/i;
const STATEMENT = /\b(?:statement is|e-?statement|minimum (?:amount |payment )?due|total (?:amount )?due|payment due|due date)\b/i;
const REFUND = /\b(?:refund(?:ed)?|revers(?:ed|al))\b/i;
// Paying the card is a transfer between your own accounts, not income.
const CARD_PAID = /\bpayment\b.{0,60}\b(?:received|credited)\b.*\bcard\b|\breceived\b.{0,30}\bpayment\b.*\bcard\b/i;
// In this order: money sent is often "debited … and credited to" someone, and
// a "payment of" can be one that came in.
const OUT = /\b(?:purchase of|spent|debited|withdrawn|withdrawal|charged)\b/i;
const IN = /\b(?:credited|deposited|received)\b/i;
const PAID = /\bpayment of\b/i;
const LAST4 = /\b(?:card|a\/c|acc(?:oun)?t)\b[^\d.]{0,24}?(\d{4})\b/i;

// The amount left on the card, or in the account, is said after the payment.
const LEFT_OVER = /\b(?:avl|avail|available)\b|\bbal(?:ance)?\s*(?:is\b|:|(?:AED|INR|Rs)\b)/i;

const number = (s) => Number(String(s).replace(/,/g, ''));

function currencyOf(word) {
  const w = String(word).toUpperCase();
  if (w === 'DH' || w === 'DHS') return 'AED';
  if (w === 'RS' || w === '₹') return 'INR';
  return w;
}

function money(text) {
  const m = MONEY.exec(text);
  if (m) return { currency: currencyOf(m[1] ?? m[2] ?? m[5]), amount: number(m[3] ?? m[4]) };
  // State Bank's UPI message names no currency.
  const upi = /\bdebited by ([\d,]+(?:\.\d+)?)/i.exec(text);
  return upi ? { currency: 'INR', amount: number(upi[1]) } : null;
}

// The day written in the message, day first as banks here write it, when it
// is a real one within two months before it was received.
function writtenDay(text, receivedAt) {
  let y, m, d;
  const digits = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/.exec(text);
  const named = /\b(\d{1,2})[ -]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ -]?(\d{4}|\d{2})\b/i.exec(text);
  if (digits) [d, m, y] = digits.slice(1).map(Number);
  else if (named) [d, m, y] = [Number(named[1]), MONTHS.indexOf(named[2].toLowerCase()) + 1, Number(named[3])];
  else return null;
  if (y < 100) y += 2000;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  const age = Date.parse(householdToday(new Date(receivedAt))) - at.getTime();
  return age >= 0 && age <= 62 * DAY_MS ? at.toISOString().slice(0, 10) : null;
}

// "SHOP NAME LLC, DUBAI" is the shop, then the city: a last part of up to
// three words with no number in it.
const withoutCity = (s) => s.replace(/,\s*[^,\d]+$/, (city) => (city.trim().split(/\s+/).length <= 4 ? '' : city));
const tidy = (s) => withoutCity(s.replace(/\s+/g, ' ').trim()).replace(/[\s.,;:-]+$/, '').trim() || null;

function shop(text, kind) {
  if (/\b(?:withdrawn|withdrawal)\b/i.test(text)) return 'Cash withdrawal';
  if (kind === 'income' && /\bsalary\b/i.test(text)) return 'Salary';
  const end = '(?=\\s+(?:on your|on \\d|using|with your|with (?:credit|debit) card|(?:has been|was|refno|ref)\\b)|\\.\\s|\\.?$)';
  const found =
    kind === 'expense'
      ? (/\bpayment of\s+\S+\s+[\d,.]+\s+to\s+(.+?)\s+(?:with|using|from|on|via)\s/i.exec(text) ??
        /\btrf to\s+(.+?)\s+ref/i.exec(text) ??
        new RegExp(`\\bat\\s+(.+?)${end}`, 'i').exec(text))
      : new RegExp(`\\bfrom\\s+(?!your\\b)(.+?)${end}`, 'i').exec(text);
  return found ? tidy(found[1]) : null;
}

/**
 * @typedef {{ keep: false, reason: 'code' | 'statement' | 'declined' | 'card_payment' | 'other' }} LeftOut
 * @typedef {{ keep: true, kind: 'expense' | 'income' | 'refund', amount: number, currency: string, merchant: string | null, last4: string | null, date: string, confidence: number }} Payment
 * @param {string} raw the message
 * @param {number} receivedAt when the phone got it, in milliseconds
 * @returns {LeftOut | Payment}
 */
export function readBankSms(raw, receivedAt) {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  /** @type {(reason: LeftOut['reason']) => LeftOut} */
  const skip = (reason) => ({ keep: false, reason });
  if (CODE.test(text)) return skip('code');
  if (!text || !/\b(?:card|a\/c|acc(?:oun)?t)\b/i.test(text)) return skip('other');
  if (STATEMENT.test(text)) return skip('statement');
  if (DECLINED.test(text)) return skip('declined');
  const refund = REFUND.test(text);
  if (!refund && CARD_PAID.test(text)) return skip('card_payment');

  const over = LEFT_OVER.exec(text);
  const said = over ? text.slice(0, over.index).trim() : text;
  const last4 = LAST4.exec(said)?.[1] ?? null;
  const kind = refund ? 'refund' : OUT.test(said) ? 'expense' : IN.test(said) ? 'income' : PAID.test(said) ? 'expense' : null;
  const paid = money(said);
  // An advert talks of a purchase and a card too, but never of whose card.
  const own = last4 !== null || /\b(?:debited|withdrawn|credited|received)\b/i.test(said);
  if (!kind || !own || !paid || !(paid.amount > 0)) return skip('other');

  const merchant = shop(said, kind);
  return {
    keep: true,
    kind,
    amount: paid.amount,
    currency: paid.currency,
    merchant,
    last4,
    date: writtenDay(said, receivedAt) ?? householdToday(new Date(receivedAt)),
    confidence: merchant && last4 ? 0.95 : 0.6,
  };
}
