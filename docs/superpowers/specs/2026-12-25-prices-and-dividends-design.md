# Indian prices in the evening, and two uses of NSE's dividends (SHR-482, SHR-483, SHR-484)

Approved by the owner in the conversation on 25 Dec 2026, with both answers
below. One pull request and one migration, which also gives
`dividend_special_parts` its primary key (SHR-386).

## Why

- NSE closes at 2 PM in Dubai, and prices refresh only at 3 AM, so the day's
  Indian close shows about thirteen hours late.
- Yahoo can miss an Indian dividend altogether. Only what Yahoo lists is
  earned, so one it misses is money nobody is told about.
- "Was part of it a one-off?" is asked from the size of a payment alone, though
  NSE names a special dividend as one.

## Goals

1. **Evening prices.** On a weekday evening Indian holdings show that day's
   close. The run spends none of Twelve Data's allowance, and the 3 AM run is
   unchanged.
2. **A missed dividend is asked about** in "Needs you", with its figures ready
   to save, once, and never becomes two.
3. **The part NSE calls special is the one-off,** without a question. A
   member's answer wins.

## Non-goals

Live prices; moving prices from Yahoo to NSE; earning a dividend on NSE's word
alone; one-off parts of US dividends, whose source gives one amount.

## Design

**Evening prices**

- A fifth job, `evening-price-refresh`, at 14:00 UTC (6 PM in Dubai) from
  Monday to Friday. Yahoo's last Indian close was stamped 10:08 UTC.
- It calls `price-refresh` with `{"only":"yahoo"}`: the rupee rate, then
  Yahoo's holdings alone. Any other body refreshes everything, as before.
- The day's value point is written again with the new close.

**A dividend Yahoo missed**

- Asked when all of these hold: only NSE lists it; its ex-date is a week to two
  years ago; Yahoo has no dividend at the same amount within a week; the
  holding held units on the ex-date by its trades; and it has no such dividend
  on record (same event or date, or the same amount within a week, or credited
  within 60 days when no ex-date was given).
- **Add it** opens the form to add a dividend with the date, units and amount
  filled in. It saves as any added one does.
- **Not ours** records it as skipped, on NSE's own event. "Restore" brings it
  back.
- **Yahoo lists it later:** on the same date, nothing is made beside the
  skipped row. On another date it is earned there, and can be skipped too. An added one is linked on the same date, or asked about as a
  possible duplicate within 10 days, by the rules there already are.

**NSE's special dividend**

- NSE's reader keeps how much of each dividend follows "Special Dividend". Where
  the word is anywhere else, or joined to another kind, it is not known.
- That part is left out of what is expected next year, whatever its size, when
  NSE's amount is the one on record (within half a percent). The holding's
  dividends say "a one-off, per NSE", and a member can change it there.
- What is left is still asked about when it is more than twice the usual.

## The owner's answers

1. When NSE names a special part: **use it without asking**, not ask with the
   figure filled in.
2. When a payment is unusually large and NSE calls it ordinary: **still ask**,
   adding "NSE lists it as ordinary".

## Approaches

- **Evening run:** a second job with a one-market request (chosen), or moving
  the 3 AM run, which would lose the US close, or a full second run, which
  would spend Twelve Data's allowance twice.
- **"Not ours":** a skipped dividend (chosen: it is undone with Restore, and
  the nightly run already respects one), or a table of dismissed questions,
  which the nightly run would have to learn about.
- **Special parts:** NSE's word used directly (chosen), or written as if a
  member had answered, which would hide whose word it is.
