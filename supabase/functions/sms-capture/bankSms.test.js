import { describe, expect, it } from 'vitest';
import { readBankSms } from './bankSms.js';

// Real wordings, with made-up shops, cards and amounts.
const AT = Date.parse('2026-12-26T09:30:00+04:00');
const read = (text, at = AT) => readBankSms(text, at);

describe('a card purchase', () => {
  it('reads "Purchase of … at SHOP, CITY", and not the limit after it', () => {
    expect(read('Purchase of AED 1,045.50 with Credit Card ending 0001 at CORNER MARKET LLC K, DUBAI. Avl Cr. Limit is AED 20,000.00')).toEqual({
      keep: true, kind: 'expense', amount: 1045.5, currency: 'AED', merchant: 'CORNER MARKET LLC K', last4: '0001', date: '2026-12-26', confidence: 0.95,
    });
  });
  it('reads "Payment of … to SHOP with Credit Card"', () => {
    expect(read('Payment of AED 32.00 to Quick Grocer with Credit Card ending 0002. Avl Cr. Limit is AED 9,000.00.')).toMatchObject({ amount: 32, merchant: 'Quick Grocer', last4: '0002', confidence: 0.95 });
  });
  it('reads "You have spent … at SHOP on your credit card", dated by the message', () => {
    expect(read('You have spent AED 210.00 at CITY POWER AND on your credit card ending with 0003 on 24/12/26 18:05:11. Available Limit: AED 5,000.00')).toMatchObject({ amount: 210, merchant: 'CITY POWER AND', last4: '0003', date: '2026-12-24' });
  });
  it('keeps a shop whose name holds "at", a dot, a site number or "balance"', () => {
    expect(read('Purchase of AED 20.00 with Credit Card ending 0001 at Car Washing at FUEL SITE 1234, DUBAI. Avl Cr. Limit is AED 1.00').merchant).toBe('Car Washing at FUEL SITE 1234');
    expect(read('Purchase of AED 20.00 with Credit Card ending 0001 at FUEL-SITE NO.12, DUBAI. Avl Cr. Limit is AED 1.00').merchant).toBe('FUEL-SITE NO.12');
    expect(read('Purchase of AED 20.00 with Credit Card ending 0001 at www.shop.com, Dubai. Avl Cr. Limit is AED 1.00').merchant).toBe('www.shop.com');
    expect(read('Purchase of AED 300.00 with Credit Card ending 0001 at NEW BALANCE, DUBAI. Avl Cr. Limit is AED 1.00')).toMatchObject({ merchant: 'NEW BALANCE', amount: 300 });
  });
  it('keeps the currency it was charged in', () => {
    expect(read('Payment of USD 9.99 to CLOUD HOST with Credit Card ending 0001. Avl Cr. Limit is AED 9,000.00. Pls refer stmt for exact amt')).toMatchObject({ amount: 9.99, currency: 'USD', merchant: 'CLOUD HOST' });
  });
  it('is not fooled by a shop called "one-time pay"', () => {
    expect(read('Purchase of AED 150.00 with Credit Card ending 0001 at TELCO ONE-TIME PAY, DUBAI. Avl Cr. Limit is AED 9,000.00')).toMatchObject({ keep: true, merchant: 'TELCO ONE-TIME PAY' });
  });
});

describe('a bank account', () => {
  it('reads a debit, a cash withdrawal and money in', () => {
    expect(read('AED 500.00 has been debited from your account XXXX1234 on 25-12-2026. Avl Bal AED 100.00')).toMatchObject({ kind: 'expense', amount: 500, last4: '1234', date: '2026-12-25', merchant: null, confidence: 0.6 });
    expect(read('AED 1,000.00 withdrawn from your account ending 1234 at an ATM. Available balance AED 5.00')).toMatchObject({ kind: 'expense', merchant: 'Cash withdrawal' });
    expect(read('Your salary of AED 9,000.00 has been credited to your account XXXX1234. Avl Bal AED 9,100.00')).toMatchObject({ kind: 'income', amount: 9000, merchant: 'Salary' });
  });
  it('reads an Indian UPI debit, in rupees though it names none', () => {
    expect(read('Dear UPI user A/C X1234 debited by 250.0 on date 25Dec26 trf to CORNER TEA STALL Refno 123456789012. If not u? call 1800000000. -SBI')).toMatchObject({ kind: 'expense', amount: 250, currency: 'INR', merchant: 'CORNER TEA STALL', last4: '1234', date: '2026-12-25', confidence: 0.95 });
  });
  it('reads an amount written against its currency', () => {
    expect(read('INR2,500.00 debited from A/c XX1234 on 25-12-26 at CORNER STORE. Avl bal INR10,000.00')).toMatchObject({ amount: 2500, currency: 'INR', merchant: 'CORNER STORE', last4: '1234' });
    expect(read('Rs.99.50 debited from a/c XX1234 on 25-12-26')).toMatchObject({ amount: 99.5, currency: 'INR' });
  });
  it('reads a payment that came in as money in, not out', () => {
    expect(read('Payment of AED 500.00 from A FRIEND has been credited to your account XXXX1234. Avl Bal AED 900.00')).toMatchObject({ kind: 'income', amount: 500, merchant: 'A FRIEND' });
    expect(read('You have received a payment of AED 500.00 in your account XXXX1234')).toMatchObject({ kind: 'income', amount: 500 });
    expect(read('Rs.250 debited from a/c XX1234 on 25-12-26 and credited to CORNER STORE')).toMatchObject({ kind: 'expense', amount: 250 });
  });
  it('reads a refund as one', () => {
    expect(read('Refund of AED 75.00 from SHOE SHOP has been credited to your Credit Card ending 0001. Avl Cr. Limit is AED 9,000.00')).toMatchObject({ kind: 'refund', amount: 75, last4: '0001', merchant: 'SHOE SHOP' });
  });
});

describe('what is left alone', () => {
  it.each([
    ['code', '123456 is your OTP for AED 250.00 at CORNER MARKET with card ending 0001. Do not share it.'],
    ['code', 'Your one time password for the purchase of AED 99.00 on card ending 0001 is 445566'],
    ['code', 'Use verification code 445566 to sign in to your account'],
    ['declined', 'Your purchase of AED 250.00 with Credit Card ending 0001 at CORNER MARKET was declined due to insufficient limit.'],
    ['card_payment', 'Payment of AED 3,000.00 has been received towards your Credit Card ending 0001. Thank you.'],
    ['card_payment', 'We have received your payment of AED 3,000.00 on credit card ending 0001.'],
    ['card_payment', 'Payment of AED 3,000.00 has been credited to your Credit Card ending 0001.'],
    ['statement', 'Your Credit Card ending 0001 statement is ready. Total amount due AED 1,200.00, minimum due AED 60.00 by 20/01/27'],
    ['other', 'Get 20% off on purchase of AED 500 or more with your credit card this weekend!'],
    ['other', 'Your order of AED 45.00 is on its way'],
    ['other', 'Dinner at 8? I paid AED 100 for the tickets'],
    ['other', ''],
  ])('%s: %s', (reason, text) => {
    expect(read(text)).toEqual({ keep: false, reason });
  });
});

describe('the day', () => {
  it('is the day the phone received it, in Dubai, when the message gives none', () => {
    const text = 'Purchase of AED 5.00 with Credit Card ending 0001 at TEA SHOP, DUBAI. Avl Cr. Limit is AED 1.00';
    expect(read(text, Date.parse('2026-12-25T21:30:00Z')).date).toBe('2026-12-26');
  });
  it('ignores a date far from the day it was received, or one that is not a date', () => {
    const on = (d) => read(`You have spent AED 5.00 at TEA SHOP on your credit card ending with 0003 on ${d} 10:00:00. Available Limit: AED 1.00`).date;
    expect(on('24/12/20')).toBe('2026-12-26');
    expect(on('45/13/26')).toBe('2026-12-26');
  });
});
