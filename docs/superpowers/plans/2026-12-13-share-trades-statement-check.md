# Share trades 5/5: check a broker statement against the app — plan

Step 5 of the share-trades work (spec: `specs/2026-10-27-share-trades-design.md`,
"Statement check"; Linear SHR-372). Steps 1–4 are built: trades are the record
of a holding, the bot records them, the app shows and edits them.

## What it does

A member sends the bot a broker holdings statement: an Indian broker's holdings
spreadsheet (`.xlsx` or `.csv`), or screenshots of a broker app's holdings list
with a caption such as "holdings". The bot reads every line (stock, units,
average price, currency, and the broker's cash where shown), compares it with
the sender's holdings at that broker, and replies with a summary:

```
Checked 12 holdings against the statement of 13 Dec.
10 match. 2 differ, each below to confirm or skip:
· Example Co: 10 more units on the statement
· Sample Ltd: split 5 for 1
1 is in the app but not on the statement: Other Inc (left as it is).
```

Then one proposal message per difference, each with Yes / Skip, using the
existing trade confirmation and `apply_bot_proposal`:

- **More units** → a buy of the difference, at the price that moves the
  average from the app's to the statement's:
  `price = (avg_new × units_new − avg_old × units_old) ÷ (units_new − units_old)`.
  A price that comes out at or below zero is not proposed; the line says the
  average does not add up and to fix it in the app.
- **Fewer units** → a sale of the difference. The sale price is not on a
  holdings statement, and the bot asks one question at a time, so the reply
  gives the message that records it ("sold 6 Example Co at PRICE on 13 Dec")
  for the member to send with the price. (Changed while building: asking for
  several prices at once would hold every other proposal up.)
- **Units × n and average ÷ n** (within rounding) → a split n for 1.
- **On the statement, not in the app** → a first buy at the statement's units
  and average (`preview_new_holding_trade`), currency from the statement.
- **In the app, not on the statement** → listed only. Never sold or deleted.
- **Broker cash shown** → an `account_balances` proposal setting the fund to
  that figure, sent last.

Every trade is dated the statement's date (today when the statement shows
none), recorded with source `statement`, and moves the broker fund as a typed
trade does. More than 10 differences: the first 10 are proposed, the rest are
listed to fix in the app.

## Done when (each is a test)

1. A statement that matches gets "Everything matches" and no proposal.
2. More units on the statement: a proposed buy, units the difference, price
   from the change in the average; fewer units: the sale listed with the
   message that records it.
3. Units × n with the average ÷ n: a proposed split.
4. A stock only on the statement: a proposed new holding; one only in the app:
   listed as "not on the statement", never changed.
5. Every proposal is confirmed like a typed trade and saved by the same
   database functions, with source `statement`.
6. Cash on the statement is offered as the fund's confirmed balance.
7. Every check in CLAUDE.md passes.

## Pieces

1. **`supabase/functions/telegram-webhook/statementCheck.ts`** (pure, tested):
   `compareStatement(lines, holdings)` → `{ matches, differences, notOnStatement }`,
   each difference with its proposed trade; `statementSummary(...)` for the
   reply. Matching by price symbol first, then normalised name
   (`normaliseSymbol`), within the sender's holdings at the statement's broker.
   Units compare exactly (to 6 places); averages within 0.5%, since brokers
   round and may or may not include brokerage (`accounts.brokerage_in_average`).
2. **Reading the statement** (`statementRead.ts`):
   - Spreadsheet: parse `.csv` directly, `.xlsx` with SheetJS (`npm:xlsx`,
     version pinned), find the header row by its column names (symbol,
     quantity, average price), and read every line. No AI call.
   - Screenshots: one OpenRouter call, as receipts do, returning
     `[{ name, symbol, units, avg_price, currency }]` plus `cash` and `as_of`.
     Several screenshots sent together are read as one statement (Telegram's
     `media_group_id`).
   - A line the reader cannot read in full is named in the summary, not
     guessed.
3. **Routing in `index.ts`:** a spreadsheet whose header has those columns, or
   a photo captioned with "holdings" / "statement", goes to the statement
   check instead of receipt intake. Anything else is unchanged.
4. **Migration:** `apply_bot_proposal` takes the trade's source from the
   payload, `bot` or `statement` only (anything else refused), so a statement
   trade is labelled as one in the app's trade list.
5. **Docs:** decisions "The bot checks a broker statement", features (bot
   section), and `docs/features.md`'s trade list noting the source.

## Not in this step

Reading tax or charges off an Indian contract note (the Indian-sale tax
follow-up), transaction-history statements (trade by trade), and proposing
fixes to the average alone when units match (listed, fixed in the app).

## Needs from the household

The real column names of the Indian broker's holdings download and one set of
broker-app screenshots, to test the reader against. They stay out of the
repository (it is public): the tests use made-up files with the same columns.
