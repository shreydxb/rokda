# Checking a statement file in Month end (SHR-302)

Approved by the owner on 24 Dec 2026, who chose the options below in the
conversation. "My call" marks what the author settled.

## Why

A card statement is checked by hand today, line by line, outside the app. Month
end can only mark it checked. So statements wait, and the records behind them
stay incomplete.

A first version (shreydxb/rokda#111, October) was closed unmerged. It read only
CSV and added rows. The household's statements have been PDFs, and most of their
lines are already recorded, so the job is **comparing**, then adding what is
missing.

## Goals

1. Choose a statement file in Month end and see what matches, what is missing
   and what differs.
2. Save the corrections together, or not at all, and mark the statement
   reconciled only when the figures agree.
3. Checking the same file twice adds nothing.
4. The file never leaves the browser.

## Not included

- Bank logins or a paid service that connects to banks.
- Excel files. Save one as CSV.
- Scanned PDFs, which hold no text.
- Holdings. The bot already checks a broker's holdings statement.
- Recording card payments as transfers.

## Approaches

| | Trade-off |
|---|---|
| **A. Read the file in the browser, compare in Month end** (chosen) | Private. Each bank's layout has to be built from a sample |
| B. The bot reads it with the AI service | Copes with more layouts, but a whole statement goes to an outside company, and a long list is hard to review in a chat |
| C. Finish October's CSV import | Quickest, but can't read the files the household has |

SHR-292 doesn't need to come first: nothing here uses it.

## How it works

**1. Choose.** Each card statement in Month end's step 2 has "Check with the
file". It takes a PDF or a CSV. A locked PDF asks for its password, which is used
once and never kept.

**2. Read** (in the browser).

- PDFs use `pdfjs-dist`, loaded only when a PDF is chosen, with its worker served
  by the app. The page's security policy already allows that.
- Each bank has a small layout: how a line looks, how a credit is marked, and
  where the period and balances are. A bank with no layout is told so, and CSV
  still works.
- CSV reading comes from October's `src/lib/csvImport.js`: the column guess, date
  order, and decimal point or comma. It is commit `504d131`, after
  `git fetch origin refs/pull/111/head`.
- **Proof of a full read:** the opening balance plus the lines must give the
  closing balance. If not, the screen gives the difference and names the lines it
  couldn't read, and the statement can't be reconciled from that file. If the
  file doesn't give both balances, the person types them from the statement; without
  them it can be compared but not reconciled.
- A file for another card or another period is refused, with the reason.

**3. Compare.** Each statement line is matched to at most one record on the same
card: same amount to the cent, same direction, within 3 days, nearest day first,
then the closer name.

| Result | What it offers |
|---|---|
| Recorded | nothing to do |
| Recorded, but its date is outside the statement | move it to the statement's date |
| Recorded from an estimated rate, within 5% | set the dirhams actually charged (a split record is opened instead, since its parts must add up) |
| Waiting in the Inbox | approve it with the statement's date and amount |
| Missing | add it |
| Card payment | left out |
| In Rokda, not on the statement (transfers aren't listed) | open the record, or move it to the day after the statement closes when it will be on the next one; never deleted here |

Any line can be left out by hand, such as a purchase made for someone else.

Money back on a card (a refund, cashback, a reversed fee) is added as a refund, so
it nets against spending. It can be changed to income, which isn't counted in the
statement's spending. So the statement's spending is its purchases and fees, less
its refunds, without card payments, income or left-out lines.

**4. Save.** One database function does all of it in one transaction:

- Adds the missing records, as shared, with the statement's description and a
  category from the household's rules, then from how that merchant was filed
  before, else none.
- Approves the chosen Inbox entries (`approve_intake`), and makes the chosen date
  and amount changes, with their history.
- Keeps the left-out lines, the closing balance and the statement's spending on the
  statement's own row (`statement_reconciliations`).
- Works out Rokda's spending for the period itself. Equal to the cent is
  Reconciled; anything else is Doesn't match.

Each added record carries the statement it came from and a key, unique per account,
made from its date, amount, description and how many identical lines came before it
in the file (October's `withImportKeys`). So a second try adds nothing, and two
identical lines on one day stay two.

**5. Undo.** Removes the records added from that statement, by every check of it,
that nobody has changed since, then reopens the statement. It says what it left:
changed records, approved Inbox entries, and date or amount fixes.

*My call:* October's separate `import_batches` table isn't needed. A card has one
row per statement already, and that row is the batch.

## Bank accounts (session 3)

- The same check, opened from a current or savings account's drawer. The file
  gives the period.
- Card payments and moves between the household's own accounts are left out.
- Reconciled means something else here, since salary and transfers aren't
  spending: Rokda's records for the period, money in less money out and without
  its transfers, equal the statement's change in balance without the left-out
  lines. A rupee account is compared in rupees.
- After saving, the closing balance is offered as the account's balance on the
  statement's last day. It isn't offered if the balance was confirmed since, or if a
  transfer to or from a broker dated that day or later moved it (SHR-492): setting it
  would undo that move.
- A rupee account keeps the rupees and an estimated dirham figure at the day's
  rate, as records in rupees do today.
- Its rows in `statement_reconciliations` show only in the account's drawer. Month
  end's statements, its count of what is left and the bot's questions stay about
  cards, and a test holds that.

## Privacy

- Samples stay on the Linear issue. Tests use invented lines in the same layout,
  with generic names and round numbers.
- Nothing from the file is stored except the kept lines, the left-out lines and
  the balances.

## Checks

- Unit tests first for each layout, the proof of a full read, and every row of
  the compare table.
- Database cases: a second save adds nothing, a failure halfway saves nothing,
  undo keeps changed records, and another household is refused.
- A browser test with an invented PDF, on a real build, so the security policy is
  tested too.
- Before calling it done, the owner checks one real statement.

## Build sessions

| | Session | Needs | Changes | Effort |
|---|---|---|---|---|
| 1 | Read a card statement and compare it, saving nothing (SHR-489) | a sample from each card's bank | `package.json` | medium |
| 2 | Save the corrections, reconcile and undo (SHR-490) | session 1 | database | medium |
| 3 | Bank accounts (SHR-491) | session 2, a sample from each bank | database, if any | medium |

Session 1 is useful alone: it shows what is missing, to add by hand. It can start
with the banks whose samples have arrived. Start messages:

```
start here, then SHR-489. The design is approved: session 1 of docs/superpowers/specs/2026-12-24-statement-check-design.md. The samples are on SHR-302.
```

```
start here, then SHR-490. The design is approved: session 2 of docs/superpowers/specs/2026-12-24-statement-check-design.md. First check that SHR-489 is live.
```

```
start here, then SHR-491. The design is approved: session 3 of docs/superpowers/specs/2026-12-24-statement-check-design.md. First check that SHR-490 is live. The samples are on SHR-302.
```
