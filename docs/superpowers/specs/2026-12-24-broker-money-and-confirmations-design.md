# Share trades: broker transfers, confirmations and Indian sale tax (SHR-370)

Approved by the owner on 24 Dec 2026, who chose the options below in the
conversation. It finishes the design of 27 Oct
(`2026-10-27-share-trades-design.md`, sections 5.2, 5.3, 5.7 and 7). Where they
differ, this one wins. "My call" marks what the author settled.

## Why

Trades can be recorded by message or in the app. Three things are missing:

1. **Money in and out of a broker.** A transfer has one currency for both sides
   and moves no balance, so topping up a dollar broker can't be recorded
   properly, and the next buy seems to overdraw the fund.
2. **Reading a broker's confirmation.** A screenshot of one is read as a receipt
   today.
3. **Tax on an Indian sale.** The sale is saved as "tax not known yet", and
   nothing asks for it afterwards.

## Not included

- PDFs in the bot. The rupee broker's contract notes are locked with a personal
  tax number, which the bot must not hold. Send a screenshot.
- Working out tax. The broker's figure is the authority.
- Connecting to a broker's account.

## Approaches

| Question | Chosen | Not chosen |
|---|---|---|
| Balances on a broker transfer | **Both sides move**, so net worth stays level | Neither (today): the fund looks overdrawn. The fund only: net worth jumps until the bank is confirmed |
| Telling a confirmation from a receipt | **The receipt reader says which it is**, in the call it already makes | A caption: easy to forget, and then a trade becomes an expense |
| Getting the tax | **Ask, then read the broker's ledger** | Contract note alone: it doesn't carry the tax |

## Part 1: transfers in two currencies

**The form** (app) takes an amount for each side when the currencies differ:

- Dirhams and dollars: type either; the other fills in at 3.6725 and can be
  changed to what the bank shows.
- Dirhams and rupees: both are typed, as the bank shows them.
- Two foreign currencies: refused. The household has no such move.

Each side keeps its own currency and amount. Both keep the same dirham figure, the
one that left or reached the dirham account, so every total works as before. A
pair already joined across two currencies can now have both amounts edited. That
replaces SHR-447's explanation.

**Balances.** When one side is a broker's funds and the other a current, savings
or cash account, both balances move, each in its own currency:

- The rule is a trade's (`private.trade_moves_fund`), for each side separately: a
  balance confirmed after the transfer's day already includes it and stays.
- The transfer keeps what each side moved. Changing, deleting or unlinking it takes
  back exactly that, unless the balance was confirmed since. So a transfer from
  before this change, which moved nothing, takes nothing back. Joining two records
  into such a transfer moves the balances.
- *My call:* a balance nobody has confirmed moves too, as it does for a trade. It
  stays marked not confirmed. Moving one side only would make net worth jump.
- All five transfer functions, and the bot's, go through one helper in the
  database. Each movement is kept in the balance history.
- The bot's check of a broker's holdings statement counts such a transfer as the
  fund having moved (`fundMovedSince` in `statementMessages.ts`). Otherwise the cash
  on a statement from before a top-up would be offered, and a yes would wipe the
  top-up out.
- *My call:* a move between two brokers' funds is left out and works as today.
- The form says what will happen before saving: "Dollar broker funds: USD 100 →
  USD 1,100. Current account stays: confirmed after this day."

Every other transfer works as today: a PPF's value follows its deposits, and no
other balance moves. One between banks in two countries gains only the second
amount.

**The bot** takes the same moves: "moved 3,672.50 from the current account to the
dollar broker", "sent 1,000 dirhams, 22,600 rupees arrived". It asks for the
rupee side if it is missing, and shows both amounts and both balances before
Record.

*My call:* a transfer dated the day a balance was confirmed moves it, as a trade
does. SHR-471 is to decide whether to ask in that case; its answer should cover
both.

## Part 2: reading a broker's confirmation

- The receipt reader also returns what the photo is: a receipt, a share trade, or
  neither. A trade never becomes an expense or stays in the Inbox. "Neither" goes
  to the Inbox, as an unread photo does today. A photo captioned "holdings" is
  still the holdings check.
- A trade photo is read a second time for its trades: side, stock, units, price,
  currency, date, time, charges and tax. A field it can't read is left empty,
  never guessed.
- Each trade then follows the path a typed one does: match the holding, ask for
  what is missing, show the database's figures, and save only on Save. The
  existing warnings apply, including "looks already saved".
- One photo can hold up to 10 trades, each confirmed on its own. If the charges
  are one total, they are shared out by each trade's value, and the message says
  so.
- Trades read this way are marked "from a statement", as the holdings check's are.
- *My call:* start with the model that reads holdings screenshots, and change it
  only if it misreads the samples.

**Is brokerage in the average?** The samples answer this for each broker: units
and average before a buy, the buy with its fee, and the average after. The answer
is set once on the fund (`brokerage_in_average`), as a data change the owner
approves, before the first buy is saved. None was saved on 24 Dec. If one has been
by then, the change also restates that holding's average, so the owner sees the old
and new averages first. It gets no setting on screen.

## Part 3: tax on an Indian sale (built last)

- The broker first holds a provisional tax, then reverses it and charges the
  actual tax on the next working day. Only the final charge counts; the
  provisional lines are never read as tax.
- After an Indian sale is saved, the bot says it will ask for the tax. From the
  second morning it asks once a day, with the day's other questions, until the
  tax is given or 7 days have passed since the sale was saved. The app keeps
  showing the sale as awaiting its tax.
- The answer can be a screenshot of the ledger sent as a reply, "tax 120", or a
  **No tax** button for a sale at a loss.
- The bot shows the fix with the database's figures: tax, charges, profit after
  tax, and what the fund loses. Save records it through `fix_trade`.
- If one tax figure covers several sales, the bot says so and leaves it for the
  app.
- No new table: the sale's own `tax_to_confirm` and the day it was saved say whether to
  ask.
  `bot_proposals` gains one kind, for a trade fix.

## Checks

- Database cases first: both balances move; one stays when confirmed since; change,
  delete, unlink and join; a transfer from before this change; a statement older than a
  top-up doesn't offer its cash; net worth level across
  a top-up at 3.6725, and otherwise off only by the difference in rate; and a second
  save adds nothing.
- The bot: a receipt photo is still an expense, a trade photo never is, and a
  provisional tax line is never read as tax.
- Fixtures copy the samples' layout with invented figures. Samples stay on the
  Linear issue.
- `docs/decisions.md`: a new section for this, and a note at the top of each one it
  changes: "Account balances are manual snapshots", "A broker's cash is an account",
  "A broker statement is checked as of its own day", "The bot records transfers",
  "Transfers are neither income nor spending", "A joined transfer's sides keep their
  own rupees", and "A PPF account is kept by its rules" where it says how a transfer
  is edited.

## Build sessions

| | Session | Needs | Database change | Effort |
|---|---|---|---|---|
| 1 | Transfers in two currencies (SHR-492) | nothing | yes | medium |
| 2 | Reading a broker's confirmation (SHR-493) | a buy and a sale from each broker | none expected | medium |
| 3 | Tax on an Indian sale (SHR-494) | session 2, and a real sale's contract note and ledger | yes | medium |

Start messages:

```
start here, then SHR-492. The design is approved: session 1 of docs/superpowers/specs/2026-12-24-broker-money-and-confirmations-design.md
```

```
start here, then SHR-493. The design is approved: session 2 of docs/superpowers/specs/2026-12-24-broker-money-and-confirmations-design.md. The samples are on SHR-370.
```

```
start here, then SHR-494. The design is approved: session 3 of docs/superpowers/specs/2026-12-24-broker-money-and-confirmations-design.md. First check that SHR-493 is live. The samples are on SHR-370.
```
