# NSE as a second source for Indian dividends, splits and bonuses (SHR-478)

Approved by the owner in the conversation on 24 Dec 2026, who also accepted
NSE's terms for this use. The rules marked "my call" were the author's, and
were approved with the rest.

## Why

Indian dividends, splits and bonuses come only from Yahoo, which has two gaps:

- **It lists a dividend only from its ex-date.** An announced Indian dividend
  never appears in "Coming up", as a US one does.
- **It loses one of two actions on the same day.** When a split and a bonus
  fall on one day, Yahoo lists only one of them, though it adjusts past
  amounts for both. Dividends from before that day are then stored too small,
  and "Needs you" asks a member to record the wrong split.

NSE, the exchange itself, now runs a free public server that has both.

## What was measured (23 and 24 Dec 2026)

From a cloud session, not from Supabase, on large NSE shares:

| Check | Result |
|---|---|
| Dividends over two years, 50 shares | 159 of 164 agreed with Yahoo |
| Splits and bonuses over five years, 45 shares | 17 of 19 agreed; both misses were a split and a bonus on one day |
| Dividend entries with an amount that can be read | 386 of 387; one said only "Interim Dividend" |
| Announced dividends | one, six days ahead, which Yahoo did not list |
| Time for one call | about a second, for a share's whole history |

The five dividends that differed: two came from a same-day split and bonus, two
from a share with `&` in its symbol (below), and one from Yahoo shrinking past
dividends for a rights issue.

The rules below were then tried on the five-year sample. Of the 382 dividends
both sources list, 377 come out at NSE's amount, 6 of them wrong under today's
rules. Of the 5 that still differ, 4 are one share's rights issue, and 1 is a
plain disagreement (₹3.25 on Yahoo, ₹2.25 on NSE). NSE alone listed no past
dividend, and Yahoo alone listed one, the entry with no amount.

## Goals

1. An announced Indian dividend shows in "Coming up" before its ex-date.
2. A split or bonus NSE lists and Yahoo doesn't is asked about in "Needs
   you", and the dividends before it are stored at the amount paid.
3. Where the two sources' amounts differ, a member can see both.
4. If NSE is down, empty or unreadable, the night's figures are what they
   would be without it.

## Non-goals

- Share prices, which stay on Yahoo, and US-listed shares.
- Payment dates, which NSE doesn't give. The usual 30 days stands.
- Demergers, rights issues and buybacks.
- Answering "was part of this a one-off?" from NSE's separate special
  dividend. It could be a later idea.

## Approaches

- **Chosen: Yahoo stays the main source and NSE adds to it.** What is earned
  still needs Yahoo to list it, so a fault at NSE can't create or remove a
  dividend.
- **Declined: NSE as the main source.** It gives amounts as paid, with no
  split arithmetic. But the server is new, its amounts are free text, and it
  answers "nothing" for a share it doesn't know.
- **Declined: NSE only as a check.** Less work, but announced dividends would
  still not show.

## What a member sees

- **Coming up** lists the announced dividend, worded as a declared US one is.
  It leaves on its ex-date and comes back as earned once Yahoo lists it.
- **Needs you** asks for a split or bonus the trades don't show, as now, at
  the full ratio.
- **The Feed chip's details** gain a line for NSE, and a line for each
  difference in the last 24 months:

```text
India: checked 24 Dec, 05:31 · history from 1 Jan 2002
India, NSE: checked 24 Dec, 05:31
ABC, 13 Jun: Yahoo ₹1.26 a share, NSE ₹1.30
XYZ, 2 Dec: NSE ₹3 a share, not on Yahoo
```

An NSE failure or a difference never turns the chip amber (my call): NSE never
decides whether a dividend is earned, though it can correct the amount, and an
old difference would keep the chip amber for two years. A failing NSE check says in the details when it last worked.

## Rules

**Reading NSE**

- One call a share a night, for the Indian shares Yahoo is asked about on the
  same plan (held ones nightly, sold ones weekly), beside Yahoo and inside the
  run's 90-second budget. Only symbols ending in `.NS`.
- The symbol is percent-encoded inside the request (`M%26M`), because the
  server doesn't encode it itself and answers "nothing" for a plain `&`.
- **A dividend's amount** is the sum of the amounts written after each
  "Dividend" in the entry, so an ordinary and a special dividend on one day
  add up, as Yahoo's do. An entry where any of them has no amount is left out.
- **A ratio** comes from the wording, "Bonus 1:2" or "From Rs 10 To Rs 2",
  because NSE's own factor is rounded (0.6667). It must agree with that factor,
  or the entry is left out. This also leaves out a bonus paid in debentures
  or preference shares. Two on one day are multiplied.
- **An answer counts as failed** if it carries an error or a warning, is for
  another symbol, or is empty for a share Yahoo lists dividends or splits for.
  A failed answer changes nothing.
- An entry left out changes nothing either, and is counted in the run's answer.
  So is one with an amount that isn't a dividend's ("Special - Rs 10"), and
  the day's others of its kind, which would pass for the whole.

**Announced dividends**

- A dividend only NSE lists is stored as its own, marked as NSE's. Once Yahoo
  lists the same ex-date, it becomes Yahoo's.
- One NSE stops listing in two successful checks in a row is dropped, the rule
  the feed already has.
- **Only Yahoo's listing earns a dividend.** One that only NSE lists after its
  ex-date is not earned, not counted as a past payment, and takes no part in
  deciding a moved ex-date. From seven days after the ex-date it is shown as
  "not on Yahoo" (my call), and a member can add it by hand.

**Splits and bonuses**

- Each source's splits are kept as it gives them, with its own dates, and the
  ones that count are worked out afresh from both after every answer (changed
  after the review: patching one merged list left a moved split in it twice).
- NSE's ratio wins over Yahoo's for the same split. A split only one of them
  lists still counts.
- The same split dated up to seven days apart by the two is one split, kept at
  NSE's date (my call), so it is never applied twice. One of NSE's stands for
  at most one of Yahoo's.
- Either source can change a split's date. One it leaves out is removed if a
  date new to its list is within a week of it, or if NSE had only announced
  it. Otherwise the entry just wasn't given, and it stays.

**The amount of a past dividend**

Yahoo's amount is worked back to its ex-date twice: with the splits Yahoo
lists, on Yahoo's dates, as now, and with the merged list. The second is used only when it
agrees with NSE's amount within half a percent. Otherwise Yahoo's stands, and
a difference of more than that is shown.

The check matters because NSE can list a split before Yahoo has adjusted for
it. Applying it at once would multiply dividends that were never shrunk.

| Case | Yahoo gives | Yahoo's splits | Merged | NSE paid | Stored |
|---|---|---|---|---|---|
| Split and bonus on one day | 4.40 | ×2 = 8.80 | ×10 = 44 | 44 | 44 |
| New split, Yahoo not yet adjusted | 10 | ×1 = 10 | ×5 = 50 | 10 | 10 |
| Rights issue | 1.26 | ×1 = 1.26 | ×1 = 1.26 | 1.30 | 1.26, both shown |

A corrected amount reaches the household by the rules that exist: an earned
dividend follows it, and a received, presumed or fixed one keeps its figures
and is asked about once.

## Where it changes

- **`dividend-refresh`:** an NSE reader in `sources.ts`, and its calls in
  `index.ts`.
- **One migration:** NSE as a source and a provider; a table of each source's
  own splits, which no member reads; NSE's amount kept on each dividend; the
  recording, amount and moved-date functions; and NSE's checks in
  `dividend_feed_status()`. The function running in production must keep
  working between the migration and the deploy.
- **The app:** the Feed chip's details, and leaving NSE-only past dividends
  out of payments. "Coming up" and "Needs you" already read the same rows.
- **Docs:** `docs/features.md`, and a section in `docs/decisions.md`.

It is one pull request.

## Checks

- **Before building:** one call to NSE from a temporary Edge Function on
  Supabase, for one well-known share, deleted straight after. It touches
  production, so it needs the owner's yes. If NSE refuses Supabase, the work
  stops there.
- **Tests, written first:** each wording measured above; `&`; a rounded
  factor; a bonus in debentures; an entry with no amount; an empty, failed or
  stalled NSE leaving the night as it was; each row of the table above; an
  announced dividend becoming Yahoo's, being dropped, and never being earned
  on NSE alone; the same split on two dates; the Feed chip's lines.
- **Fixtures are written by hand** in NSE's shape with made-up shares: the
  repository is public, and NSE's answers aren't ours to publish.
- **Before "apply and merge":** a read-only comparison for the shares the feed
  follows, listing every stored amount that would change, posted on the issue.

## Left to the builder

Column and function names, and the exact wording of the new lines, within the
screen's style.
