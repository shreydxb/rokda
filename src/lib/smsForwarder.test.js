import { describe, expect, it } from 'vitest';
import { ANDROID_FILTER, androidRules } from './smsForwarder';

// Java's (?si) at the front is JavaScript's flags.
const sends = (text) => new RegExp(ANDROID_FILTER.replace('(?si)', ''), 'si').test(text);

describe('what the Android phone sends', () => {
  it.each([
    'Purchase of AED 42.50 with Credit Card ending 0001 at CORNER MARKET, DUBAI. Avl Cr. Limit is AED 9,000.00',
    'Purchase of AED 150.00 with Credit Card ending 0001 at TELCO ONE-TIME PAY, DUBAI. Avl Cr. Limit is AED 9,000.00',
    'Purchase of AED 90.00 with Credit Card ending 0001 at HOTPOINT, DUBAI. Avl Cr. Limit is AED 9,000.00',
    'Dear UPI user A/C X1234 debited by 250.0 on date 25Dec26 trf to CORNER TEA STALL Refno 123456789012',
    'INR2,500.00 debited from A/c XX1234\non 25-12-26',
  ])('sends %s', (text) => expect(sends(text)).toBe(true));

  it.each([
    '123456 is your OTP for AED 250.00 at CORNER MARKET with card ending 0001',
    'Do not share it.\nYour one-time password for AED 99.00 is 445566',
    'Use verification code 445566 to approve AED 99.00',
    'Dinner at 8?',
    'Your parcel arrives tomorrow',
  ])('keeps on the phone: %s', (text) => expect(sends(text)).toBe(false));
});

it('the settings file carries the key, and one rule that replaces itself', () => {
  const [rule, ...rest] = JSON.parse(androidRules('k1'));
  expect(rest).toEqual([]);
  expect(rule.key).toBe('rokda');
  expect(JSON.parse(rule.headers)).toEqual({ 'X-Rokda-Key': 'k1' });
  expect(JSON.parse(rule.template.replace('%receivedStamp%', '1'))).toEqual({ text: '%text%', receivedStamp: 1 });
});
