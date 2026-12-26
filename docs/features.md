# What Rokda does

A map of the app as built: every screen, what the Telegram bot understands,
and what runs on its own. The reasons behind each piece are in
`docs/decisions.md`; open work and ideas are Linear issues. The household's own
plan (goals, split, open items) is kept in the app under Planning → Notes, not
here, because this repository is public.

## Every page

- The look follows `design/prototype/`: graphite and iris, in dark or light
  (a first visit follows the device; the choice is remembered), with Geist.
- The sidebar: "Showing: Both / Me / Partner" at the top, which applies
  throughout; Home, Inbox (with how many wait), Money, Wealth, Planning
  and Settings; and the account at the foot, whose menu holds the display
  currency, light or dark, and sign-out.
- Each screen opens with its name as a title, and labels are in sentence
  case.
- "Live" at the top right means a change made anywhere (the bot, the other
  member, another tab, a nightly job) shows on the open page by itself, within
  a moment or two. The refresh button beside it reads the page again. When the
  page can't listen, the button shows when it last read ("14:32"; "Loaded
  14:32" on hover). Either way pages read again when the tab comes back into
  view (if more than a minute old), every five minutes while in view, and on
  refresh, without closing an open editor.
- A page opens at once on what another page has already read, and reads again
  behind it.
- On a phone the top bar holds the menu, as one line that scrolls sideways,
  and one button showing the household scope and display currency ("Both ·
  AED ▾"); it opens the scope and the account. The build this is shows
  at the foot of Settings → Household.
- Longer explanations (how a figure is worked out, what a feed does) sit
  behind a small "How this is worked out" link that opens in place.

## Signing in

- Email and password, with "Keep me signed in". Sign-ups are closed: logins
  are added in the Supabase dashboard.
- Then a 6-digit code from an authenticator app. A member without one adds it
  first, from a QR code. Nothing of the household loads before the code, and
  the database refuses a password-only session for a member who has an
  authenticator. A lost phone: the owner deletes the member's factor in the
  Supabase dashboard (Authentication → Users), and the member adds a new one.
- **Forgot password?** emails a link that opens **Set a new password**; the
  app opens once the new one is saved. A link that has expired or was already
  used opens **Reset password** instead, saying so.

## Home (`/`)

How the month is going, what the household is worth and what is coming, with
whatever needs a decision first (the redesign, December 2026).

- The header: the date, one line on the month ("You've spent AED 400 less than
  usual this January", or "A clean page for January" on a month's first days),
  **+ Transaction** (the editor opens here) and refresh.
- **To do**: the three most pressing things waiting, each with the button that
  settles it, and "Show all" for the rest in Today / Month end / Planning. A
  record to review is categorised or marked reviewed in place; a late bill or
  an unconfirmed autopay is **Mark paid** (**Mark received** for pay; the
  editor opens filled from the bill, dated the day it was due); several
  balances to check are one row that opens the balances sheet; a card payment
  due, a holding to reprice, a dividend question, the latest statement to check
  on each card, a month not closed, a backup due, a goal due within 3 years
  short of cash, and a yearly check each open their own place.
- **Net worth**: today's figure, its change over the days shown and since
  when, a line of every night recorded (1M / 3M / 1Y / All once there are
  enough), and a bar of what it is made of: cash, world shares, India shares
  and funds, deposits and PPF, gold and commodities, money waiting at brokers,
  everything else, and what is owed. While a balance has never been entered it
  is "so far", says how many are missing, and offers **Enter balances**.
  Incomplete when a value is not converted. One person's view has no line: the
  nights are the household's.
- **The balances sheet** (Enter balances, or Update balances): every open
  account whose balance a person has to say, in Bank and cash, Cards and loans,
  Cash at brokers and Everything else, each with its currency and what it last
  was. Type what you know, skip the rest, choose the day, save once. What fails
  to save stays on the sheet and says so. Fixed deposits and PPF accounts are
  worked out, so they are not asked for.
- **This month**: what came in (with any pay still expected), what went out
  (its transactions open in Activity), what was kept and its share of income,
  and, for both of you, what is safe to spend a day with the budget's track. A
  month with no budget offers the last one: "Use December's budget".
- **The month day by day**: spending so far as a line against the usual month
  (the average of up to six finished months, day by day, a nearly empty month
  left out), with how far above or below it is today.
- **Where it went**: each group of spending with its icon, colour, amount, a
  mark at its usual whole month and what it usually is by now; "running high"
  when it is a fifth and 50 dirhams over. Choosing a group draws its own line,
  with a link to its records. A month with nothing recorded shows what a usual
  month takes instead.
- **Next 30 days**: the household's cash as a line, down with each bill and
  card and up with pay, the lowest it gets and when, or by how much it falls
  short; then the next five as rows (late or not confirmed marked, a foreign
  amount shown as well) and the rest on request. A bill charged to a card
  counts when the card is paid. With a bank or cash balance never entered
  there is no line, only when things are due.
- **Latest**: the seven newest transactions (a split one with its lines'
  categories, one needing review marked; under Me or Partner a shared one
  shows the person's share, with the whole under it), each opening in its
  editor, with a link to every record in Activity.
- **Income and spending** over six months, four quarters or five years:
  income and spent as columns, saved as a line, with an axis; a period with
  no records says so; pick one to read its figures.
- **Plan**: when work can stop (Baseline and Conservative), the goals for the
  next 3 years in cash, the debts and when they clear, and the cash reserve
  in months of spending, in dirhams, each opening its Planning page; the same
  figures and warnings as Planning → Plan.
- **Data: N to check**, at the foot, opens the four data checks in place.
- The Both / Me / Partner scope in the sidebar applies throughout (shared rows
  split evenly between the two individual scopes).
- **First run**: a household with nothing recorded yet sees one card,
  "Figures appear with the first record.", with **+ Transaction** and
  **+ Account**, in place of the figures, which stay blank rather than
  reading as zero.

## Money (`/money`)

- **Activity**: every transaction, as a table, with the month stepper and
  + Transaction in the page header. It shows this month unless the address names another;
  the Dates filter also offers All dates and a custom range (both ends
  cleared is All dates), and a link's range that is one whole month is that
  month. Posted / Scheduled / All
  (under More) picks which dates count, Posted by default like every other
  total; "N scheduled not counted" on the table shows them. Filters: search,
  dates, category (a group includes its subcategories, and "Uncategorised"
  shows records with none) and account in one row; type, which dates count,
  Needs review only and AED estimated only under More. Each filter set is a
  chip that takes it off, with Clear. They are all in the address, so Back,
  reload and a bookmark keep them. The table's card gives the count, Spent
  (purchases less refunds, its (i) says so) and Income; Date and Amount sort
  from their headings. A row says what it is with chips (Needs review, a
  low-confidence reading, Refund, Refunded, Scheduled, Possible duplicate),
  the owner's initial sits beside the account, and a record with no category
  gets one chosen in place, saved only while it still has none and written to
  its history. Under Me or the partner's name, totals are that person's share
  and a shared row shows their half with the whole beneath. A
  payment covering several months is marked "Covers N months" (see Budget).
  The search looks in the merchant, the note and the amount, and finds a shop
  typed with other capitals, dots or spaces. The list shows 200 rows
  at a time; the totals cover everything matching. The month is shared with
  Budget: switching tab keeps it.
- **Spending**: twelve months of it by group, the chosen month by day, and the
  shops. A month (its column, or the stepper), a group and a day are each one
  click; a month or a group changes the whole page, and both are in the
  address, so Back from a list of records returns to the same view.
  - The month's figure against the usual one, by today in the running month
    and whole in a finished one, and the one or two groups that made most of
    the difference.
  - **Twelve months** as columns stacked by group in the groups' colours, the
    grey ones as one part ("Smaller groups"), with a dashed line at the usual
    month. Hovering a column lists its groups. The last twelve months stay in
    place while one is chosen; an earlier month brings the twelve before it.
  - **Where it went**: the groups as on Home. Choosing one draws its own
    twelve months, days and shops, and lists its categories under it.
  - **By day**: the month as a calendar, a day's colour stronger the more it
    spent (full at three times the middle spending day), with the biggest day
    and how many had nothing spent. A day chosen lists its records beside the
    calendar; each opens its editor there.
  - **Biggest shops** over the month or the twelve on the chart, net of
    refunds, with how many payments and about how much each. A shop typed in
    several ways (capitals, dots, spaces) is one. Each opens its records in
    Activity over the same dates.
  - It shows this month at the latest, as nothing has been spent in one still
    to come. A month with nothing recorded shows what a usual one takes. Old
    links to Insights, and to Activity's Calendar and Merchants, open it for
    their month.
- **Remember this merchant**: moving an ordinary expense to another category
  offers, unticked, a household rule for its merchant. Ticked, it shows the
  rule before saving: the pattern (the whole merchant name to begin with),
  Contains or Starts with, and the category; matching ignores letter case.
  The record is saved first and the rule after it; a rule that fails says
  "Transaction saved; merchant rule wasn't saved." and can be tried again on
  its own. A rule already filing the merchant there adds nothing, and one
  filing it elsewhere is named, with a link to it in Settings, and the
  correction saves without a new rule. Not offered for splits, transfers,
  refunds, income or new entries. Only the record being edited changes;
  "Apply now" in Settings stays the way to file past records.
- **Payments in other currencies** (money sent home in rupees, a purchase in
  dollars): the record keeps the amount paid in that currency beside the AED
  that counts. The AED debited is entered when known; until then it is
  estimated at the payment date's rate (from the daily rate history) and
  marked "AED estimated", which Activity can filter to and Month end asks
  about. The Inbox takes a rupee entry from the bot the same way.
- **Splits**: one record across several categories ("Split across
  categories" in the editor), each line an amount in AED, adding up to the
  record. Every category total counts each line under its own category;
  Activity shows the record once with its categories.
- **Choosing the type** of an entry (Expense, Income, Refund, Transfer):
  under the choice, what it is for with an everyday example, and what saving
  it makes (one record, a refund linked to its purchase, or a transfer's two
  sides). A new expense also says "Moved money between your own accounts?
  Choose Transfer."
- **Saving again after no answer** (a dropped connection): a new record or
  transfer is named when its editor opens, so saving it again finds the one
  already saved and writes what the form now shows onto it, rather than
  recording it twice, even if the first save is still running. The same
  payment entered again as a new entry is a record of its own.
- **Transfers** between your own accounts (paying the card, saving): two
  sides, one out and one in, for the same amount, counted as neither income
  nor spending. Add one with Transfer on a new entry; an existing record whose
  other side is already in the ledger offers "Make these one transfer".
  Editing or deleting a transfer changes both sides; Unlink makes them an
  expense and an income again. Between two rupee accounts the amount is
  entered in rupees: both sides keep the rupees and the AED figure is at
  today's rate; an older one recorded in AED is edited in AED. So is a pair
  joined from an AED record and a rupee one: the editor says the rupee side
  keeps its rupees, and how to change them. Into a PPF
  account, a transfer that would take the financial year (April to March)
  past ₹1,50,000 is warned of.
- **Refunds** are linked to the purchase they return: a refund's editor
  offers earlier purchases from the same shop or on the same account (within
  four months, with enough not yet refunded), and saving links the chosen one.
  Linked, the refund takes the purchase's category (its share of each line,
  for a split purchase). Activity labels it "refund for Shop, 20 Sept" and
  the purchase "refunded" or "part refunded"; a purchase's editor lists its
  refunds. A refund still counts in the month it arrives.
- **History** in a record's editor: every change, who made it and when, in
  saves ("15 Oct · Partner A"). A purchase's history includes its refunds'
  changes and a refund's its purchase's, each line naming its record, so a
  refund whose category followed the purchase shows both in the same save. A
  transfer's history shows both sides. Dates are recorded too. A change with
  no member behind it (the bot) reads "Automatic".
- **A payment covering several months** (a rent cheque for two) counts a
  share in each month it covers in every total by month: Budget, Overview's
  month and chart, Month end and the bot's budget and spending answers. The
  transaction editor's "Covers" sets how many (1 to 12 months); a payment of
  a bill paid every few months covers its months by itself, filled in when it
  is saved, and Mark paid shows it. A split payment's category lines are
  divided so each month's lines add up to that month's share. Activity keeps
  the payment on its day.
- **Budget**: month and year views (Month / Year, the stepper and
  + Budget in the page header). Spending is budgeted by subcategory and
  rolled up to its group. The month opens with the spent of budget, its bar
  in the colours of the groups it went on and ticked at how far through the
  month it is, and a verdict: over by an
  amount, over pace (more than ten points ahead of the month), on pace, or
  within budget once the month is over. The current month also gives
  what is Left (and the days to go), Safe a day (what is left less the
  bills still due this month in the budgeted categories, over the days to
  go, today included, naming those bills) and the Month-end forecast (what
  was spent, the bills to come, and the day-to-day spending so far carried
  at its daily rate; from a third of the month on). By category is a table: a group with
  several budgeted lines has a header row, and Other holds what none of them
  does; a group with one budgeted line is one row counting the whole group.
  Each line gives what was spent, its limit (typed in place; a whole year or
  deleting is the editor's), its usual month (the average over up to six
  earlier months with records, with how far above it this month is once ten
  per cent or more) and its pace. A line opens its records beneath it, with
  All in Activity and Edit budget. Then Budgeted in all, and Outside budget,
  whose uncategorised part and Activity link open those records. Savings
  categories are savings targets measured against what the month actually
  saved (and its share of income), never counted as spending. One person's
  own lines carry their initial. **Household share** shows each person's plan
  (own lines plus their split of the shared ones, by income when salaries
  are set up), their part so far, what each paid, and the one transfer that
  evens it up. **Track record** lists up to six months before with a
  spending budget, each one's spent, budget and how far under or over, and
  "Within budget in {n} of {m} months". **Not budgeted yet** lists up to
  five categories with a usual month of 100 or more and no budget this
  month, with this month so far and + Budget, which opens the editor at the
  usual month rounded up to the next 50. The year is a grid of months, months ahead in italics.
- **Cash flow**: a month or a year (Month / Year and the stepper in the
  header; the month is shared with Activity and Budget). Came in, Went out
  (how much of it went into savings categories), Kept and Kept of income,
  with the rate over the finished months of the last twelve, weighted by
  what came in. **Where the money went** draws it as a flow: income by
  group on the left, joined into one bar, then out by spending group (the
  six biggest, the rest as Everything else), into savings and kept, each
  band as thick as its money, with each one's share of income. When more
  went out than came in, the difference comes "From savings and balances".
  Pointing at a name dims the other bands; a name opens its records for the
  period in Activity. **The last 12 months** (a year's months in Year) is a
  row a month from the first with records: came in, went out, into savings,
  kept and kept of income, with the finished months' total under them; a
  month opens its flow. Transfers, refunds, split records and payments
  covering several months count as everywhere else.
- **Recurring**: bills and expected income on a cadence, with an optional
  last date and amounts in AED, USD or INR. A strip gives Fixed a month,
  Variable (about) a month, Expected income a month and To mark paid: each
  schedule counts its share of a month (a yearly bill a twelfth), and ended
  and paused ones are left out. Bills and expected income are tables:
  status, name, every, next due (or when it was due, for one not yet
  marked) and how far off, owner, paid by (Autopay or Manual) or paid into,
  amount ("about" for a variable bill) and Mark paid. A bill reads Paid and
  income Received once recorded; an autopay bill past its date with nothing
  recorded reads Not confirmed, a manual one Late. Income is matched within
  10 days of its date, bills within 5, and a salary counts in the month it
  was due. What needs marking comes first, the rest by next date; ended
  schedules fold under "Ended" once nothing is left to mark, and a paused one
  reads Paused. Mark paid opens the payment filled from the bill, dated the
  day it was due when it is late. A bill that **moves money to** another of
  the household's accounts (a yearly PPF deposit from a bank account) has no
  category, and its Mark paid opens a transfer between the two instead. Under one person, the other's own schedules
  are left out and a shared one counts half. + Bill is in the page header.
  **Looks like a subscription**, beneath the bills (or alone before the
  first one), lists merchants charged weekly, monthly, quarterly or yearly
  for about the same amount (within 15%; three charges, or two a year
  apart) that no bill covers (by name, or about the same amount in the same
  category): merchant as written and its charges, every, last charged, next
  (or May have stopped, two charges missed; one stopped three charges back
  is dropped), amount with its latest price change, and a year, with "{n}
  running · {x} a year" in the header. A company billing two amounts is two
  rows. Add as bill opens + Bill filled in (name, amount, every, next date,
  category, card); Not one sets the merchant aside for the household
  (`subscription_dismissals`), and it is not offered again.
- Money and the AED-entered plans (Plan, Goals & debts) stay in AED
  whatever the display currency, and say so when another one is picked.
- **Categories**: a record is filed under a category with no subcategories;
  pickers list them as "Group › Category" (Shopping, with none, stands
  alone). A record already under a group keeps it.
- **Inbox** (`/inbox`, its own page in the sidebar; `/money?tab=inbox`
  opens it): transactions the bot was not sure of, and bank messages the
  phones sent, to confirm or fix. The
  title says how many wait. The list is newest first, each message tagged
  text or photo, with who sent it, when, and a chip: Already recorded, No
  date or Read cleanly. Beside it, the message chosen and what was read
  from it as fields edited in place: merchant, amount (and the AED debited
  for another currency), date, category, account, type and whose. An
  account the message did not name is chosen, never filled in, when the
  household has more than one. Approve and Reject; then the next message
  is chosen, with keyboard focus on it (or on the empty Inbox after the
  last). A, R and the arrow keys do the same, except while typing in a
  field; the arrows move focus with the choice. "Approve N read cleanly" in the header approves the messages read
  cleanly and dated by the message itself. An entry whose message had no
  date is marked "No date" and is approved only once its date is set or
  "Paid on this day" is ticked, never in bulk. The undated entries of one
  message that read cleanly otherwise are offered together above the
  list: one date, given by hand, approves them all. An undated entry that
  repeats a record made in the two weeks before it was sent (same card,
  same amount, same merchant) is marked "Already recorded", left out of
  that, and "Set aside N already recorded" rejects them together.
  Until the transactions have loaded once, nothing is approved or set
  aside in bulk: entries already recorded can't be spotted, and a note says
  so, above the list and beside the message chosen. The page reads only the six tables the review uses.
  A receipt photo that can't be loaded, or whose link has expired, says
  "Couldn't load the receipt" with Try again, which fetches a fresh link.
  "Remember this merchant" is offered, unticked, for an expense with a
  category chosen whose merchant no rule covers: the entry is approved,
  then the rule is added.
- **Month end**: which page a month shows depends on where it is, with the
  month stepper in the header (never past the running month). It covers the
  whole household, whoever is selected.
  - **The running month** ("November is still running", closes after the
    30th): a strip of records with no category so far (Categorise →), card
    statements to check ("1 doesn't match") and balances not confirmed or
    not for 45 days (Accounts →), then every card statement still open.
    While the month just ended isn't closed, and an account is open, "Close
    October" opens it. A month still to come in the address opens the
    running month, and leaves the address.
  - **The month just ended**, three steps, "n of 3 steps done", each a
    heading, the step still open shown open and any other opened by a click
    (a link can name one, `step=2`, or open them all, `step=all`; closing
    one of those leaves the rest open, and a step the month hasn't opens the
    one still open). **Tidy transactions**: records with no category, each
    with a category chosen in place, its choice kept showing while it saves;
    possible duplicates ("Both are real", remembered, or "Delete one", which
    asks again; a screen reader hears which was done); flagged records and AED
    estimates, linked to their records; transfer suggestions ("Make one
    transfer") and refunds to link, which never hold the step up; the checks
    that are clear fold under "Nothing to do (n)". **Check statements and
    balances**: the statements that closed in the month and the balances
    not confirmed since it ended, each with Confirm balance. **Close**:
    Income, Spent, Saved and its share of income, Net worth (Provisional
    while an account or holding has no value), a note when a step is still
    open ("you can close now and finish after"), then "Close October", which
    shows the Assets and Liabilities the close will record before Confirm &
    close. Not offered until the holdings have loaded.
  - **An earlier month never closed** has the first two steps, and says it
    can't be closed now: a close records today's totals as the month just
    ended's.
  - **A closed month**, the month on a page: Income and Spent with the change
    on the month before, Saved and its share of income, Net worth at close
    with the change on the close before (a month in another year named with
    its year); Biggest changes, the three categories furthest from their
    usual month (the six-month average; a category new this month from
    nothing), in that order, a tick at the usual, each opening its records,
    or the biggest categories, explained as such, until there is a usual
    month; and Against budget, with a chip for each group over and what was
    spent outside the budget. Its links offer the way back to the page.
    Beneath it, its Checks: steps 1
    and 2, open at anything still to finish, so a month closed early can be
    finished and its statements reopened.
  - **Card statements** (one table, on the running month and in step 2): a
    row per statement under its card (Period, Due, In Rokda to the cent and
    signed, the statement's own total when one is recorded, the difference
    and which way it goes, wrapping rather than widening the table, Status:
    "To check", also while the bot asks
    about it, "Doesn't match" or "Checked"), what is still to check first
    and the checked ones under "Checked (n)", in the same columns. "Mark
    checked", "Resolve…" for
    one that didn't match (asking what was done) and "Reopen…" (asking why);
    tick boxes and "Mark n checked" for several at once, though one that
    doesn't match is resolved on its own, and a statement settled elsewhere
    loses its tick. A period opens its transactions, the statement's
    closing balance and who checked it. No statement total is typed here.
    The bot asks about each once and reminds once before it is due
    (`statement_reconciliations`).
  - Each link out of a step offers "← Back to Month end for October" on the
    page it opens, and links to Accounts and Budget open them for the whole
    household, as Month end counts it. Overview's "hasn't been closed" item opens the month;
    `?tab=review` and `/wealth?tab=statements` (with a month, its step 2)
    still work, the latter without showing Net worth first.

## Wealth (`/wealth`)

Three tabs: Net worth, Investments, Dividends. An old link to Accounts opens
Net worth, which holds the accounts.

- **Net worth** opens on the panel Home leads with: today's figure, its
  change over the days shown (1M / 3M / 1Y / All) and since when, the line of
  every night recorded, and the bar of what it is made of. The line is true to
  its dates, a gap as wide as the time it covers, and months closed in Month
  end from before the nights stand on it at their last day. "So far", how many
  balances are missing and **Enter balances** (or **Update balances**) are
  Home's too. Under the bar: You own, You owe, Debt ratio (owed as a share of
  owned: healthy under 30%, worth watching under 50%, high above), Runway
  (months of spending the cash accounts cover; none while a cash balance is
  missing) and Within reach (cash, bank and investments, against deposits and
  schemes held until a date or a rule lets them go), then **Month by month**,
  the last record of each month as a table with its change. The record is the
  household's, so one person's view has no line. Under the panel, **What
  changed** over the same days, since the first night (or closed month) in
  them: each group (cash and bank, fixed deposits, investments, schemes, other
  assets, credit cards, loans) then and now, and its effect on net worth, debt
  paid down counted as a gain, biggest first, with the change in net worth
  beneath (the household's view only). **By cause** shows the same change by
  why it happened: kept from income (what came in less what went out), loan
  principal the instalments counted as spending, markets (holdings after what
  was bought and sold), the rupee (on money held in it), and accounts and
  holdings first recorded since, with what the records don't explain on a line
  of its own. **Your currencies**: what is owned in dollars, rupees and
  dirhams, in each one's own money and in the page's, the day's rupee rate, and
  what a tenth off the rupee would take (less what is owed in rupees). Below,
  the accounts ledger:
  **Assets** grouped By type or By owner (in the header, with + Account),
  each row with its owner, a status ("Not confirmed" with Confirm, or
  "Checked {n}d ago" after 45 days) and its amount (a balance with no rate
  to AED gives its own currency and says beneath its name that it isn't
  counted), "No assets yet" while only cards or loans are listed, a group's total, the
  investments as one row that opens Investments, and Total assets;
  **Liabilities**, a card with "{x} this cycle · closes in {n}d" and the
  share of its limit used (none from a balance nobody confirmed, on a card
  with no statement day), a loan with its type, and Total liabilities, the
  closed accounts folded under "Closed (n)", each opening its drawer, with
  Reopen (they stay in history); and **Next milestone**: the next round number
  (10k, 25k, 50k, 100k, 250k and so on, in the currency on screen), how much
  is to go, a bar from the last one, and about when it is reached at the pace
  of the past year's record (no date without a month of it, or when net worth
  has not grown).
- **An account** opens in a drawer from its row, or from its address
  (`/wealth?account={id}`, which Month end, To do and Needs attention link
  to): bank, card, loan, cash, investment, fixed-deposit and broker funds
  accounts (a broker's uninvested cash, which trades move). Balances are
  entered by hand and confirmed, never derived. Every change is kept with the
  figure it replaced, where it came from (app, bot or system) and who made it
  (`account_balance_events`). A balance in rupees is valued at the
  household's current rate, and moves when the rate does. Cards carry a
  limit, statement day and due day; a loan account can carry its debt terms.
  A **credit card** opens on **This cycle**: owed (and when checked), spent
  this cycle (from the day after its last statement through the next,
  counted as the statement will be), the limit used, the cycle's dates, the
  payment due (the latest statement's while it is ahead, with what it holds),
  the cycle's transactions and "All transactions on this card" (Activity);
  **Statements** lists its statements with the way to check them in Month
  end ("No statement day set" on a card without one); **Details** is the
  editor, which says when the balance was last confirmed and asks before
  discarding changes when another tab is chosen (Escape steps back out of
  that question). A balance confirmed as of today counts from that moment, and
  one as of an earlier day from the end of that day in Dubai: a broker fund
  isn't moved again by a trade or dividend timed before it. A trade with no
  time counts at the end of its day; recorded in the app and dated that day,
  it is asked about first. A cleared day is asked for before saving.
  Ticking "Confirm this balance" counts as a change, and the
  browser's Back asks before it takes changes away, as Cancel and Escape do.
  An address naming an account the household doesn't have opens nothing and
  is taken out of the address. "+ Account" adds one, its type chosen in the drawer;
  Close account (or Delete for one never used) sits in its footer. Account
  types read as words ("Credit card", "Fixed deposit"), never as stored.
  An investment account can be marked **a PPF account**: from its passbook
  balance and the day it was read, its rate and its maturity, its value is
  worked out every day (interest each month on the balance on the
  5th, added each 31 March and at maturity, none after it; a maturity on
  31 March earns March), deposits and withdrawals
  being transfers into and out of it. The editor shows the value and the
  interest building this year; from 90 days before maturity To do asks for
  the withdrawal, as an account held from abroad cannot be extended.
- **Investments**: holdings with prices pulled daily where a symbol is set,
  and FX rates for USD and INR. The header holds the groups (All, Global,
  India and the rest present), the Prices stamp (when the feed last ran; its
  pop-over gives the oldest valuation, the live feeds, any that failed, and
  that the page's own Refresh re-reads what is stored while "Refresh prices"
  fetches; a valuation from another year gives its year), a "{n} stale
  prices" chip opening the first, Refresh prices and + Holding. A failed
  refresh, or one that couldn't read the holdings, is a banner with Try
  again. Prices that came in but weren't saved, holdings a refresh had no
  time for (a refresh stops asking after 100 seconds, and the next starts
  with what it missed) and holdings whose feed failed are each named in a
  warning banner, and exchange rates that failed while the prices came in
  have a warning of their own, which says rupee holdings are valued at the
  last rate only when they are. A refresh that hits several of these shows a
  banner for each, the first with Try again, which waits while a refresh
  runs. A missing, blank or zero price from a feed is a failed lookup, never
  a price. Then one strip: Value, Invested,
  Profit not yet taken (and its share of cost), Profit on sales this year (in
  dirhams, a rupee sale at its own day's rate; how many sales, after tax, and
  any awaiting the broker's tax) and Change today. **Everything you
  hold** is a map: a tile for each holding, its size what it is worth and its
  colour its move, Today (full at 3%) or Since bought (full at 40%), green up
  and red down with the figure on it, grouped by where the money is (world,
  India, gold and the rest, each with its worth and share). Above it, the move
  in all and the two holdings that helped most and held it back most, in money.
  Hovering a tile gives its worth, both moves and its profit; choosing it opens
  the holding. **Value over time** draws the daily value over 1W to 5Y, true to
  its dates, with an axis and a day's value on hover (a "Partial history" chip
  names the holdings some days leave out), and the change over the range and
  today's value beneath.
  **Allocation** stacks the holdings with a confirmed valuation (as Value
  counts them) by asset class, in the colours of the place each is in, with
  amounts, and under it the largest concentration, a sector or a
  single holding, as a share of investments (cash left out) on a bar with
  the household's cap as a tick: "Above 25% cap" in warning colour, or
  within it, "{n} untagged" (every untagged holding, as the table's chips
  count them) opening the holding most worth tagging, and "Set
  a cap" or "Change cap" in place, for the household. **Holdings**, largest
  first or sorted by Value, Profit (as a share of cost) or Today from their
  headings: name (Stale price and Untagged chips; class and sector beneath),
  owner, units, average price and price now in the holding's currency
  ("manual" where no feed sets it), invested, value (share of total), profit
  (share of cost) and today's change, all nine in view from 1,100 px; a
  holding sold down to nothing moves to a "Sold" fold with what its sales
  made, in the page's currency.
- **A holding** opens in a drawer from its row, or from its address
  (`/wealth?tab=investments&holding={id}`, which To do's Update price links
  to), on **Details**, **Trades** or **Dividends**, one editor behind the
  three tabs, so nothing typed is lost between them. The browser's Back asks
  before it takes unsaved work away, a holding the household doesn't have is
  taken out of the address, and a failed price refresh is said beside the
  value. A share or share fund
  is tagged with its sector once, in its details: one of the market
  sectors, or for an Indian holding the sector its broker's statement gives
  it (Defence, FMCG, Auto ancillary and the like); a fund spread across
  sectors is tagged so, and counts in no sector. Each holding's buys, sells
  and splits are kept as dated trades from its fresh start
  (`holding_trades`); its units and average price are worked out from them,
  and read-only in its details once it has them. Its currency is read-only
  too once it has a trade or a dividend, which are recorded in it. A trade moves the broker's
  funds account and the holding's value together. The Trades tab lists a
  traded holding's trades, newest first, with brokerage, tax, what each
  sale made and "from a statement" on one the bot read off a broker's
  statement; "Record a trade" (buy, sell or split), "Fix" and "Delete" are
  checked by the database first, and saved exactly as shown: a save is
  refused if the holding changed or its fund's balance was confirmed since
  the check, and a trade saved again after its answer was lost is found,
  not booked twice. After a save with no answer, going back or closing the
  drawer reloads the trades, as it does after a delete with no answer. A
  buy or sale dated the day its fund's balance was confirmed asks whether that
  balance already holds it ("Already in the balance confirmed on …" or
  "Arrived after it"), and a fix asks when its date or fund changes. A fix that moves a timed trade to another day keeps its
  time of day on the new day.
  A US-listed or Indian share has a withholding rate on dividends (30% and
  20.8% by default) and a fee per share in its editor, and a broker fund
  says where its holdings' dividends are paid. Each night the dividend feed
  records what every holding earned on each ex-date, at the units its trades
  say it held (`holding_dividends`); a dividend paid into a bank account is
  presumed received 30 days after its ex-date. A share's Dividends tab lists
  its dividends, newest first: date and net, status (earned,
  received, presumed received and not checked, skipped), the sum it came
  from and where it goes, with the reason when the feed has flagged it.
  "Record", "Fix", "Skip" and "Restore" are checked by the database first,
  showing the net and what each fund gains or loses, and asking whether a
  receipt was already in a balance confirmed on its day (asked again if the
  fund is confirmed again before the answer). A save that gets no answer
  says it can't tell whether it was saved, and going back, or closing the
  drawer, reloads the dividends. "Add a dividend"
  adds one the feed missed. A flagged one can be kept as it is or linked to
  the feed's dividend, and a feed dividend's one-off part given; with no
  answer back, these too say they can't tell, and closing the drawer reloads.
  A save that finishes after its drawer was closed reloads the data and leaves
  whatever is open by then alone.
- **Dividends**: dividends as passive income, in the display currency and in the scope
  chosen, with **Income** and **Tax years** as two views in the header
  beside the Feed chip (when the feed last checked, amber naming a share
  whose dividend or split check fails; behind it each market's last check,
  NSE's own checks of Indian shares and each dividend of the last two years
  where NSE and Yahoo differ (neither turns the chip amber),
  and for each failing check when it last worked and was last tried).
  **Income**:
  "Needs you", a boxed card only while something waits (the flagged
  dividends, opening their holding to review; the one-off questions, "Yes,
  part was a one-off" / "No, all ordinary", saying so when NSE lists the
  payment as ordinary; what NSE calls special counts as a one-off without
  being asked, and the holding's dividends say "per NSE"; splits the trades don't show,
  opening the holding's trades; dividends to add by hand; and one NSE lists
  that Yahoo hasn't a week after its ex-date, for a holding that held units
  then: "Add it" opens the form with its date, units and amount in, "Not ours"
  records it as skipped); then one strip:
  received over the last twelve months (or since the record starts, the
  presumed part as a chip that says, pressed, what presumed means, and
  behind its (i) what the figures leave out and
  where each market is counted from), expected over the next twelve (with
  its change on the last twelve once the record covers them, and how many
  holdings aren't projected), about so much a month, and against recorded
  spending. "By month" draws the last twelve months and the next twelve, a
  bar a month (received solid, presumed paler, expected outlined, today
  marked; the arrow keys step from this month), switching between Received
  and Earned (a receipt with no
  ex-date is left out of Earned, and it says how many), with this year so
  far and next year's expected (named by the months the twelve ahead hold);
  beside it "Coming up", the earned and declared dividends still to come
  in (an Indian one from when NSE announces it; a declared one at the units the holding will have on its ex-date, an
  announced split included), "Record" for one that arrived and Fix or Skip under "⋯", each row's
  form open on its own, so another row's doesn't take what was typed. "By holding"
  is a table grouped by market (the group row giving what is withheld there
  and the market's received and expected): each share's sector, rhythm,
  last amount, received, expected, yield on value and on cost, and next
  payment, opening the holding on its dividends; a market whose holdings
  have no opening entry says nothing is recorded until one has; the shares
  that paid nothing, whose checks fail or that are not checked yet are
  folded with why. **Tax years**: each member's Indian dividends by tax
  year, in rupees, a row per member and year: the dividends and tax
  withheld, a provisional year marked, the check against the AIS and Form
  26AS as a chip ("Agrees", "1 difference", "26AS not added"), the return
  ("Filed 20 Jul") and the refund ("… credited 5 Oct", "… unexplained",
  before filing what could come back). A year opens in a drawer: where it
  stands in full (before filing, what could come back at that year's claim
  basis; after, the dividend tax surplus or shortfall and the refund), each
  share against both statements with any possible cause, its dividends with
  "Set tax year" (a final dividend declared in March counts in the March
  year), the return with "Edit" (claim basis, filed or revised, the
  dividend figures), and what happened to the refund with "Add", "Fix" and
  "Remove". A year that leaves the list while it is open (its dividends
  changed, or the view moved to another member) stays open on what it
  showed and says so. Shared holdings are named apart, since a return is
  one person's.
## Planning (`/planning`)

Three tabs, as the prototype has them (the revamp, phase 6): Plan, Goals &
debts, Notes. Old links land where their content went: the Life plan,
Forecast and Drawdown on Plan, Debt payoff on Goals & debts. The Plan summary
went: Overview's Plan strip and To do say what it said.

- **Plan** (it was the Life plan): the household's whole financial life on
  one timeline, in dirhams, whoever is selected (a Household chip says so in
  one person's view). Edit plan sits in the page header.
  - **The answer**: the earliest year work could stop, with the ages then and
    how long the money lasts, and beside it the earliest if markets do worse,
    and the plan's own year (saved, being tried, or assumed) with whether the
    money lasts. A line under it says how many years sooner or later that is
    than as things stand, once a slider has moved. With no year that works it
    says why. Warnings above it say who isn't in the plan, what the start
    leaves out or hasn't confirmed, and income not counted for want of a rate.
  - **Try it**: four sliders, each with a mark where the plan stands and the
    way back to it. Save each month (to at least what comes in), Spend each
    month after work (with the figures the plan has: Planned, Less what stops,
    Today's or Budgeted, Essentials), Investments grow by (before inflation,
    with what that is above prices), and Stop working in. The whole page follows
    as they move. Nothing is saved until **Make this the plan**, which keeps
    the year, and the spending and the growth when they were tried. What is
    saved a month comes from the records or the budget, so it is never stored:
    the page says so and points to Budget's savings target. Put everything back
    undoes it all. What the plan assumes (weaker markets, cash at its own
    return, loans counted once, the costs after work, sums paid in a set year)
    is behind the (i). Under the sliders, what today's figures come from
    ("recorded months · spending 4,000 · saving 6,000 a month") and Change,
    which chooses the budget or the recorded months and the month records count
    from, saved for the household. A choice not in effect yet stays in view
    ("Recorded months: 1 of 3 ended").
  - **The pot, year by year**, at the year chosen: whether it lasts as expected
    and with weaker markets; Pot in that year, Needed then, Goals on the way,
    and Short by (what is needed then less what the pot holds; for a goal the
    pot can't pay while still working, that goal's gap) or Left at the end.
    When it doesn't last, the ways that would make it, each a button that sets
    its slider: stop in a later year, save a figure a month (said rather than
    offered when it is more than comes in), or spend at most a figure a month.
    Beside it a bar a year, paler once work stops, a grey band from weaker to
    stronger markets, the stop year, the year the money runs out
    and a diamond for each goal the pot pays, with a readout of the year
    picked. Year by year folds every fifth year and the stop year;
    Goals on the timeline folds each open goal with how the plan pays it
    (Paid, From cash, Kept, No date, or Short), each opening the goal.
  - **What could go wrong?**: a two-year market fall the year work stops,
    and, when anything is in rupees, the rupee losing 3% a year against the
    dirham. Each is as expected otherwise, with its
    verdict, one line against the steady plan, how it is tested behind its
    (i), and its path against the steady one under "Show the path". They follow
    the sliders too.
  - With not enough to project it lists what is missing, item by item, with
    where to add it; with no ages it asks who the plan is for; with everyone
    past the age the plan runs to, it asks for a later age.
- **The plan's drawer** (Edit plan) holds every planning assumption, a fold
  for each part: who the plan is for and the age to plan each person to, the
  year work stops, spending after it (a planned figure, essentials only, and
  the categories that stop), the costs that start when work stops, other
  income, and growth: the return, inflation, the return after work stops,
  which is a point below the return until one is set and moves with the
  scenario, and the return on cash, 3% until one is set. A cost or an income
  is added and edited in place inside its fold and saved as it is added.
  If Save plan is refused for one part, the drawer says which parts were
  saved and which weren't, and Save plan again saves the rest. Closing it
  instead reloads Planning, so the saved parts show.
- **Plan on a phone** stacks the stop year over the chart; the goal and
  debt tables scroll inside their cards.
- **Goals & debts**, like the prototype (the revamp, phase 6b), in dirhams.
  + Debt and + Goal sit in the page header.
  - **Goals**: a table card a group, each saying what it has saved of its
    target and needs a month. Next 3 years: paid from cash (the current,
    savings and cash accounts linked to a goal or, with none linked, what is
    logged to it; no growth), with the cash a month to its date. Kept, like
    an emergency fund: held in cash, with the cash reserve beneath (what
    the current, savings and cash accounts hold, in months of spending, and
    whether it covers the kept goals; the household's, so in Both). Later:
    paid by the plan, whose timeline says paid, short or beyond it. No date:
    in no plan. A row: the owner, the name and its note, the target and its
    date, what is saved and its share, what it needs a month, its pace over
    about three months (amber below what is planned, or with nothing going
    in), and one status chip that, pressed, gives the sentence it rests on. Rows
    follow priority, then date. Done folds at the foot (a shared goal at
    half in one person's view); a done goal is out of every plan and the
    bot, and can be reopened.
  - **A goal** opens through its address (`/planning?goal={id}`, from any
    Planning tab, To do's Open goal or Plan's timeline) in the kit's drawer:
    Details (the target, spent on its date or kept, name, date, what is
    planned a month, owner, note, priority and funding source),
    Contributions and Linked accounts as tabs, and Delete, Mark done or
    Reopen, Cancel and Save. Back asks before unsaved changes go. A goal
    deleted elsewhere while open stays with its draft and says so, with
    only Close; an address naming no goal opens nothing and is cleared. A
    goal has one source of saved: its linked accounts and holdings, or, with
    none, what is logged to it.
  - **Debts**: how many, Avalanche or Snowball from two debts up (saved for
    the household), then Owed, when they clear (at the minimums, or with the
    extra) and the interest still to pay. A table gives each debt's owner,
    name and note, a Not in net worth chip that says why when pressed (no
    account, a closed one, or one with no value in dirhams) beside Link
    account, Change account or Value its account, what is owed (or In credit), the rate, the minimum,
    when it clears at its minimum and how far it is paid down. A rate or
    minimum of 0 is named for checking. **Extra a month** is typed in
    place: it says at once when the debts clear and what it saves in
    interest against the minimums (no saving is named under 1), and Make
    this the plan saves it (Not saved and Reset until then); a figure the
    browser can't read is refused, and one typed while a save is in flight
    is kept. In one person's view it shows the saved figure, read only: the
    extra is the household's.
  - **A debt** opens through its address (`/planning?debt={id}`) in the
    kit's drawer: the balance, the account that carries it (or Create a
    loan account), name, note, rate, minimum, original amount, owner and the
    category its payments are filed under. A new debt saved again after the
    connection dropped is saved once. Its **Payments** tab
    (`&view=payments`) lists every payment filed under that category (a
    split record's line included), newest first, with the date, the account
    it came from and the amount; above them, what has been paid so far, how
    many payments, the last one, and where Rokda's record starts; and a link
    to them in Activity. An instalment dated after today is left out of
    the list and the totals until its day. Until a category is chosen it
    asks for one.
- **Notes**: the household plan in words, private to the household. The
  list of notes sits beside the chosen one, due checks first, then yearly
  notes, then the rest; the chosen note is in the address
  (`/planning?tab=notes&note={id}`). A note's body takes `#` headings, `-`
  bullets and `**bold**`, and is written in the kit's drawer (+ Note, or
  Edit on the note). A note can be checked once a year (insurance, wills,
  nominations): it says when it was last checked, "Checked today" records it
  while it is due (Edit waits until it has saved), and Overview's Needs attention asks for it a year later,
  or at once until it first is; its Open note opens that note.

## Settings (`/settings`)

- **Household**: the household's name and rupee rate in a card, each saved
  when it is left, with when the rate was last set; beside it the members as
  a table (Name, Role, Login, Telegram), and + Member in the page header. A
  member opens in a drawer: name, role, and Login and Telegram as chips with
  Link. A placeholder member stands for a partner who has not signed in. An
  owner manages the roster; a member who is not an owner renames themselves,
  links their own Telegram, and sees the others read-only. A second member's
  login is made by the owner (`docs/second-member.md`).
- **Categories & rules**: the categories as one table, grouped (Income,
  each group of subcategories, Other, then savings), with whose cost each is
  (shared or one person's), this month's budget, and chips for savings and
  what stops when work stops; archived ones fold at the foot, beside the
  starter set. A category opens in a drawer: name, kind, group (one that
  already is a group), whose cost, and switches for savings, stopping with
  work and archived. Beside them the merchant rules, as a table with Apply,
  which files past uncategorised transactions. `?tab=categories&rule=<id>`
  opens one rule's drawer; a rule filing under a category no longer offered
  names it, as archived or savings. Each card's empty state has its own next
  step: Starter set with no categories, + Category when every one is
  archived, + Rule with no rules.
- **Telegram**: what the bot sends, as two cards of switches (the
  household's): the morning message (missed bills, card due dates, cash
  cover, unusual spending, the weekly and month-end brief, and budget alerts,
  which are set on Budget) and the questions that need an answer (autopay
  bills, card statements, dividends, month-end balances). Linked accounts shows who is
  linked; Link opens a drawer (`?tab=telegram&link=<member>`) with Open
  Telegram, a QR code of the same link and the one-time code with Copy. Open
  Telegram and the QR code need the bot's username as the build setting
  `VITE_TELEGRAM_BOT`; without it the code alone is offered. For a member
  already linked, or a drawer opened by its address (a reload), a new code
  is made only on "Make a new code". While a code shows, the drawer looks
  every few seconds for it being used (it then says so and reads the
  household again) or replaced by a newer one; once its 15 minutes are up it
  says the code has expired and offers a new one. A switch keeps the keyboard
  while it saves. Diagnostics,
  folded, count the bot's AI calls over 30 days, how many ended without
  error and what they cost in US dollars as the AI service reported it, with
  each day's calls and cost; calls that reported no cost are counted as
  unknown, not free. Messages, folded, list what was said to the bot and what
  it sent back over 90 days, both members' chats together and newest first,
  a hundred at a time with Show older: each under its day, with the time,
  who sent it (or "Bot to" whom), what it was when not plain text (Photo,
  File, Tapped, Reacted, Morning message, Edited) and the text, a long one
  folded to four lines with Show all.
- **Bank SMS**: the phones that send their bank messages to the Inbox by
  themselves: whose each is, when it last sent one, how many went to the Inbox
  and how many were left out, and a chip (Waiting, Working, or Quiet after 7
  days of nothing). + Phone opens a drawer: whose and which kind, then the
  steps for an Android (an app and a settings file it imports) or an iPhone (a
  Shortcuts automation, with each value to copy), and Connected once its first
  message arrives. The phone's key is shown only then. An owner adds and
  removes anyone's phone, a member their own; removing one stops it at once
  and keeps what it sent.
- **Backups**: when the data was last exported and last restored from an
  export, each with a chip (OK, Late, Failed or Missing), a form to record
  one (`backup_records`; not while the household hasn't loaded, and a
  failed save says so, or that it can't tell when no answer came, and can be
  pressed again without listing the same details twice), and the history as
  a table. A job outside Supabase takes an encrypted export every night,
  restores it into an empty database to prove it, and lists one here each
  week and any that failed. Needs attention says when none has been listed
  for more than 10 days or the last one failed.

## Bank messages (`supabase/functions/sms-capture`)

Each phone sends its bank SMS here with a key of its own. Purchases,
withdrawals, money in and refunds become Inbox entries, read without AI: the
amount, currency, shop, day (the message's own, else the day the phone got it),
the account whose name holds the card's last four digits, and the category
from the household's rules, then its history. A message in a wording not known
in full is kept with a low confidence, so it isn't approved in bulk. One-time
codes, declined payments, statements, card bill payments and everything else
are counted and not saved. The same words twice within ten minutes are taken
once, whichever phone sent them, and a phone can send 200 a day.

## Telegram bot (`supabase/functions/telegram-webhook`)

- Keeps what was said for 90 days (`telegram_events`, read in Settings →
  Telegram): every message in from a linked member, after any link code in
  it or in a file's name has been answered (a code is never kept), taps and
  reactions in the member's own chat only, and every message the bot
  sends or changes. The morning run deletes what is older.
- Linking: the code (or the link, or the QR code) from Settings → Telegram,
  sent to the bot, links the account and is answered `Linked as Alex. Send a
  receipt, "42 groceries", or a question. /help for more.` The command menu
  holds /help (what the bot does, in a few lines; also the answer to /start
  once linked, and to a command it does not know), /brief, /inbox (`2 in the
  Inbox` with Open Inbox, or "The Inbox is clear.") and /undo, which takes
  back the expense the sender last recorded with Record, within ten minutes,
  as Undo does (sent as a reply, the one that message shows): only what the
  bot itself recorded, never an approval made in the app or the other
  member's. The line that said it was recorded says `Undone · …`, and the
  entry comes back under the /undo with its buttons. A Record is saved
  together with what /undo needs, or not at all, so /undo never reaches past
  the latest expense to one before it. A command's answer that Telegram
  refuses for a moment is sent when Telegram delivers the command again; an
  /undo sent again undoes nothing twice.
- Records share trades from a message: "bought 10 ABC at 120.5", "sold 2 ABC
  at 150 on 24 Oct, brokerage 1", "Partner bought 3 XYZ at 600", "ABC split 10
  for 1". It asks one question at a time for whatever is missing (which
  holding, how many, the currency of a share not yet held, the price; a price
  in another currency is asked again, never converted), then confirms with
  the database's own figures (the holding before and after, the profit, the
  broker fund's movement, and any warning on a ⚠ line, worded as the trade
  form words it, so a fund nobody has confirmed is said to have no confirmed
  balance rather than to go below zero; "Tax: not known yet"
  on an Indian sale) and saves only on Save (or a "yes" or 👍); Cancel, or a
  "no", drops it. A trade whose holding changed, or whose fund's balance
  was confirmed, since the question is not saved: the bot says which and shows
  it again with today's figures. A share bought for the first time becomes a new holding with its
  price-feed symbol and fund shown. "undo last trade" undoes the sender's
  latest trade the same way (Undo trade, Cancel; if either changed since, it
  says so and asks for the undo to be sent again), and "what did I make on ABC
  this year?" answers from the
  recorded sales, with the dirham figure Investments shows and how many
  sales still await their tax. A traded holding whose value moves by more than 40% between
  two price days with no trade between gets a question about a split.
- Checks a broker's holdings statement against the app: a spreadsheet
  download (.csv or .xlsx, recognised by its symbol, quantity and average
  columns), or a screenshot of a broker app's holdings captioned "holdings"
  or "portfolio" (read by the AI service; a photo without that caption is a
  receipt, as before). It replies with what matched and what differs, then a
  confirmation for each difference (up to 10; the rest are listed to fix in
  the app): more units is a buy at the price that explains the new average,
  units times n with the average divided by n a split, a stock only on the
  statement a new holding. Fewer units is a sale the statement has no price
  for, so the reply gives the message to send with it ("sold 6 ABC at PRICE
  on 13 Dec"). A holding at that broker missing from a download is listed,
  never changed; a screenshot checks only what it shows. Lines it cannot
  explain (unreadable, another currency, one stock in two currencies, an
  average that doesn't add up) are listed for the app, as is a holding traded
  on or after the statement's day. The broker's cash on a screenshot is
  offered last as the fund's balance on the statement's day, unless the
  statement leaves anything to record or fix (bar a different average alone)
  or the fund has moved since (a buy or sale, a dividend, a confirmed
  balance); then it is only shown. Trades are dated the statement's day, or today when it shows none,
  and recorded with source "statement".
- Records transfers between the household's own accounts ("paid the card
  3000 from the current account"): `Transfer AED 3,000 · Current account →
  Bank card · 3 Oct`, with Record and Cancel (a "yes", 👍 or "no" works too);
  once answered, the message becomes `✓ …` or `Cancelled · …`. A side already recorded (the payment
  pasted from the bank's SMS as an expense) becomes part of the transfer
  rather than a second copy, and a transfer already recorded is not recorded
  again.

- Logs expenses, income and refunds from plain text or pasted bank SMS,
  several at once. An SMS or receipt with no date is dated the day it was sent and flagged in the Inbox for the real date. It picks the account by card name or last digits. The
  category comes from a household rule first, then the category the household
  used most for the same merchant across all of its history
  (`merchant_category_counts`), and only then the model's guess. When the
  rules or that history can't be read, the category is left empty and asked
  about, not guessed (a rule that matches needs no history). Anything
  uncertain goes to the Inbox. A message read in full that holds no
  expense, income or refund is answered and not kept there, nor is one with
  no amount and no photo that the AI service could not read. An item of a
  message whose details could not be saved is named in the reply: the first
  waits in the Inbox as sent ("I couldn't fill in …"), a later one is to be
  sent again ("I couldn't save …"). Neither is shown with Record.
- An expense read in full is shown in two lines (`Bakery · AED 42`, then
  `Groceries · Bank card · 3 Oct`) with Record, Category, Account and
  Discard. Record records it, after a last look for the same expense
  recorded meanwhile, and the message becomes `✓ Bakery · AED 42 ·
  Groceries` with Undo, which for ten minutes puts it back with its buttons
  (only the sender, and only while nobody has changed it). Category and
  Account list the usual ones and change it before it is recorded; Discard,
  or a "no", sets it aside. A typed "yes" or a 👍 still records it; a typed
  "yes" gets the tick line with Undo as a new message, and the question
  above it becomes `Answered below · …`. An entry
  missing only its category or card is asked about with buttons (six
  categories, or the cards, and "In the Inbox"); one that needs more says
  `In the Inbox · needs a category` (or why else it waits), with Open Inbox
  when the `APP_URL` secret is set (a plain https address of a named host;
  anything else leaves the buttons off).
- A paste of several entries is answered with a numbered list of those read
  in full (up to 20; repeats of records already made, and entries missing
  something, are named and left in the Inbox). Under it, Record all when
  every SMS had its date, or Today, Yesterday and Other day when one had
  none, and Choose… to tick some and record or discard just those. A reply
  still works: "all on 2 Oct", "1-3, 5 on 2 Oct", "all" (or "yes") when
  every SMS had its date, "drop 4". The list then shows each entry as it
  stands (`✓ …`, `Cancelled · …`, or in the Inbox and why), and records only
  what it showed. Only the sender's tap or reply counts; a bare "yes" or
  "no", or a correction, never reaches an entry on a list.
- Answers questions: spending by category, net worth, account balances,
  upcoming bills, budget status, holdings. Every figure is read in full; if a
  read fails, it says it could not answer rather than giving a partial figure.
  An answer leads with its figure, in the currency the data gives, with any
  caveat right after it.
- Writes money and dates one way (`_shared/applib/botFormat.js`): "AED 1,234",
  with decimals only when not zero, in the currency that was read; "3 Oct",
  with the year only when not this year; "·" between facts. A failure says
  what happened and what is safe in a few words ("Couldn't read that. It's in
  the Inbox; ask again if it was a question."). The brief (/brief, and on
  Mondays) gives one label and figure a line, with what a figure leaves out
  on a ⚠ line of its own ("⚠ Leaves out 1 account not converted").
- Reads goal contributions and account balances from a message and asks
  first: a goal contribution is one line (`AED 500 toward House · 3 Oct`)
  with Record and Cancel; balances are "Set these balances?" with each change
  (`Bank · AED 0 → AED 10,000`), Save and Cancel ("yes", 👍 and "no" still
  work), saved as a tick line a balance.
- Nudges and briefs (daily job): bills due and overdue, card payments, budget
  alerts, cash cover and unusual spending go out as one morning message per
  person, after the weekly brief on Mondays and after the monthly review on
  the 1st (one message that morning too). Its lines are
  short and grouped, Today then This month, worded as Overview's To do words
  the same item (`Rent · Late · was due 3 Oct · AED 6,500`, `Bank card ·
  Payment due in 2d · AED 1,200 owed`), with Open Overview when the
  `APP_URL` secret is set; cash cover's caveats are ⚠ lines. The day's
  questions (autopay, statements, splits, dividends, and on the 1st the
  month-end check-in) follow it, each its own message. The check-in lists the
  balances each member looks after (`Bank (Sam) · AED 5,000 · confirmed 1
  Sep`), one line of how to reply, and All unchanged, which confirms the
  balances as the check-in showed them (one never set, or changed in the app
  since, is left alone and said so). A fixed deposit or a PPF account is
  never in it, and a balance typed for one is not set: the bot says its
  value is worked out and that a new passbook or deposit goes in the app. An autopay bill is asked about on its due date and each morning
  after until answered, in one line (`Car EMI · AED 2,000 · due today from
  Bank. Gone out?`) with Paid, Not yet and Other amount (which asks for the
  amount, alone or as "paid 2,050"); "paid", "not yet", 👍 and 👎 still
  work, and every copy of the question becomes `✓ Car EMI · AED 2,000 · 3 Oct
  · next due 3 Nov`.
  Each card statement is asked about on its own (`Bank card statement closed
  3 Oct · due 28 Oct.`, with Checked and Open Month end): the morning after
  it closes, and once more three days before it is due, unless someone says
  it is checked (Checked, "done" or 👍). Checked turns every copy of the
  question, in each chat it went to, into `✓ Bank card statement · 3 Oct ·
  checked`.
- Asks each morning about dividends due in a broker's fund, once, one
  message per fund with each line's sum, withholding and net (`ABC · 40 ×
  USD 0.25 = USD 10 · USD 3 withheld · USD 7`), then "Arrived?" with
  Received, Not yet and Leave for the app ("yes" or 👍 records them; "not
  yet", "no" or 👎 asks again tomorrow). When the fund was confirmed on or after the pay date it
  asks whether they were already in that balance instead, with Already in
  the balance, Arrived after and Not yet. A dividend typed in as
  income is not logged in a household with a US or Indian share: the bot
  says where dividends live.

## Scheduled jobs (pg_cron)

| Job | When (UTC) | What |
|---|---|---|
| `daily-recurring-nudge-check` | 05:00 daily | Runs the bot's nudges, briefs and the month-start check-in |
| `weekday-price-refresh` | 23:00 Sun–Fri (3:00 Mon–Sat in Dubai) | Prices, and the rupee rate that re-values holdings, rupee accounts and rupee reminders (`price-refresh`) |
| `evening-price-refresh` | 14:00 Mon–Fri (18:00 in Dubai) | The day's Indian close: the rupee rate, then only the holdings priced from Yahoo (`price-refresh`) |
| `daily-fd-accrual` | 23:00 daily | Re-values fixed deposits and PPF accounts for the Dubai day (`fd-accrual`) |
| `nightly-net-worth` | 19:50 daily (23:50 in Dubai) | Records the household's net worth for the day (`private.record_net_worth_days`), when every balance and price in it is known |
| `daily-dividend-refresh` | 01:30 daily | What each followed share pays (Yahoo for Indian shares, with what NSE adds; Alpha Vantage for US-listed ones), then what each holding earned (`dividend-refresh`) |

`fd-accrual` and `dividend-refresh` run only for their jobs, which send the vault's scheduler secret.
A job that fails answers with an error status: `dividend-refresh` when earning
the dividends fails, `fd-accrual` when any account was left behind. A night
with nothing to do succeeds. Every request to a price, rate or dividend source
gives up after ten seconds. `dividend-refresh` stops asking its sources after
90 seconds, so it always goes on to work out what was earned; the shares it
had no time for are read first the next night. `price-refresh` stops after
100 seconds, and the holdings it had no time for go first in the next run,
before those it tried, whether they answered or failed.
`price-refresh` runs for its two jobs, or for a signed-in household member pressing
Refresh prices on the Investments screen. The bot's webhook needs its own shared
secret. Every secret is compared in constant time.

## Where things live

- App: React + Vite in `src/`; screens in `src/screens`, maths in `src/lib`
  (each with tests alongside).
- Database: Supabase Postgres, schema in `supabase/migrations`, row-level
  security on every table, tests in `supabase/test`.
- Bot and jobs: Deno Edge Functions in `supabase/functions`. Logic shared with
  the app lives in `_shared/applib` and must match `src/lib` (a parity test
  enforces it).
