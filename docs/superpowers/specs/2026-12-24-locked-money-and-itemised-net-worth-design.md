# Net worth: money the plan can't reach, and every item on one list (SHR-292)

Approved by the owner on 24 Dec 2026, who chose the options below in the
conversation. "My call" marks what the author settled.

## Why

SHR-292 asked for one net worth calculation, and for the household's rules on
property, locked money, reserves and ownership. Checked on 24 Dec:

| Asked for | Today |
|---|---|
| One calculation on every screen and in the bot | Built: `netWorthSummary` (`src/screens/overviewMath.js` and its `applib` copy) |
| A missing rate or price is a gap, never zero | Built, with tests across every surface (`src/shr292-incomplete-totals.test.jsx`) |
| A debt counts once | Built |
| Locked money and reserves | **Missing.** The Life plan can spend a PPF and the emergency fund in any year |
| Each figure can be checked against its statement | **Partly.** The ledger lists accounts, but holdings are one row, and no row says where its figure came from |

So no new adapter is built. What is left is the last two rows.

## Goals

1. The Life plan never spends money before it can be reached.
2. The Life plan never spends the emergency fund, and holds it back once.
3. One list shows every account and holding with its value, its date and where
   the figure came from, and adds up to the net worth above it.

## Not included

- A property type. It can be added when one is needed.
- Ownership shares. Shared items stay half each in one person's view.
- Gratuity in net worth. It stays income in the plan.
- A date for other accounts. Only a PPF is locked, and its maturity date is
  already stored.
- Exporting the list.

## Approaches

| | Trade-off |
|---|---|
| **A. Hold money back inside the plan's year loop** (chosen) | One rule, so the stop year, the ranges, the market fall and the rupee case all follow it |
| B. A second pot for locked money | Clearer in theory, but every solver and chart would need both pots |
| C. A warning only | Small, but the stop year would still rest on money that can't be spent |

For the list, a fold on Net worth was chosen over a new page: the ledger is
already there.

## Part 1: the plan holds money back

**What is locked.** A PPF account until its maturity date, already stored on the
account, so the database doesn't change. *My calls:* a PPF with no maturity date
stays reachable, and Plan says so with a link to add one. Fixed deposits stay
reachable, since one can be broken early.

**In the plan** (`lifePlan` in `src/lib/lifePlan.js`, fed by `planningModel` and
`lifePlanBasis`):

- A year's spending and goals are paid from the pot less what is held back:
  each PPF not yet matured, plus the emergency fund.
- A PPF is reachable from the first year that starts on or after its maturity.
  One that matures on 31 March 2029 counts from 2030, because the plan takes a
  year's spending at its start.
- Its held-back value grows as the plan's invested money does, market fall
  included, and follows the rupee case.
- The emergency fund is the target of every goal marked as kept and not done, in
  today's money. It is held back in every year and never grows.
- While work goes on, a year that spends more than it earns also draws on the pot.
  Any part of that which only held-back money could cover is a shortfall in that
  year. With nothing held back, such a year is carried on as today.
- The pot itself, and so net worth and the chart, does not change.
- "Needed then" (`potNeededAt`) counts both. It starts at the stop year, so it is
  given what a PPF still locked then is worth by then. "Short by" stays the
  difference between the two figures above it.
- A goal that only held-back money could pay is short, as a goal the pot can't pay
  is today, whether or not work has stopped.

**What Plan says:**

- When only a lock causes the gap: "Short in 2041: the rest is locked until
  2044," where 2044 is the first year it can be used. The same words replace "runs
  out" wherever it is said: the verdict chips, the chart's marker, the year rows and
  Overview's plan strip.
- When only the emergency fund would cover it: "From 2071 it would use the
  emergency fund."
- "Left at the end" says it includes the emergency fund.

**Known limit.** Deposits still to be made into a PPF are counted as reachable.
Plan's (i) says so.

**Example,** leaving growth out. The pot is 1,000: 300 in a PPF that matures on
31 March 2029, and an emergency fund of 100. In 2028 and 2029 the plan can spend
600; from 2030, 900.

## Part 2: every item on one list

A fold, "Every item", under the ledger on Net worth, for whoever is in view.

| Column | Accounts | Holdings |
|---|---|---|
| Name and owner | as in the ledger | as in Investments |
| In its own currency | balance | units × price |
| In the display currency | as counted; a card or loan as owed | as counted |
| As of | the day the balance was confirmed; today for a fixed deposit or a PPF | the day of the price |
| Set by | App, Telegram, or Worked out | the price feed, or By hand |

- Rows sit under Assets and Liabilities, and the total equals the figure at the
  top. A test holds the two equal on the SHR-292 household, in each person's view.
- An item that isn't counted stays on the list and says why: no rate, or never
  valued.
- "Set by" is Worked out for a fixed deposit or a PPF. For other accounts it is the
  source of the latest `account_balance_events` row, and "Not recorded" with none.
  Confirming an unchanged balance adds no such row, so only "As of" moves then. The
  source `system` reads Rokda.
- A holding on a price feed says so; any other says By hand.
- *My call:* closed accounts and sold holdings are left out, as in the total.

## Checks

- Unit tests first for the plan: a PPF before and after it matures, the rupee
  case, the emergency fund held once, a pot smaller than the fund, a working
  year that spends more than it earns, and the solvers.
- With no PPF and no kept goal, every plan figure is the same as before.
- A section in `docs/decisions.md` for each part, and `docs/features.md`.

## Build sessions

| | Session | Needs | Database change | Effort |
|---|---|---|---|---|
| 1 | The plan holds money back (SHR-487) | nothing | no | high |
| 2 | Every item on one list (SHR-488) | nothing | no | medium |

They don't depend on each other. Start messages:

```
start here, then SHR-487. The design is approved: session 1 of docs/superpowers/specs/2026-12-24-locked-money-and-itemised-net-worth-design.md
```

```
start here, then SHR-488. The design is approved: session 2 of docs/superpowers/specs/2026-12-24-locked-money-and-itemised-net-worth-design.md
```
