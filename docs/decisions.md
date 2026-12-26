# Product decisions

Every product decision, and why it was made, so screens, the bot and the
maths rely on one answer rather than mixing two. What each screen does is in
`docs/features.md`.

## Index by area

Sections are in the order they were decided; this index finds an area's. A later section can supersede an earlier one, and says so at its top.

**The whole app (shell, layout, data loading):** [A list is read with one membership check](#a-list-is-read-with-one-membership-check) · [Pages share what they have read](#pages-share-what-they-have-read) · [An open page hears of a change](#an-open-page-hears-of-a-change) · [A phone opens on the page, not the controls](#a-phone-opens-on-the-page-not-the-controls) · [Labels and toolbars say one thing one way](#labels-and-toolbars-say-one-thing-one-way) · [Fewer rows that say nothing, and a clearer first choice](#fewer-rows-that-say-nothing-and-a-clearer-first-choice) · [Today is Dubai's day, wherever the code runs](#today-is-dubais-day-wherever-the-code-runs) · [A screen reads every row, a page at a time](#a-screen-reads-every-row-a-page-at-a-time) · [The same money reads the same on every screen](#the-same-money-reads-the-same-on-every-screen) · [Links keep their context](#links-keep-their-context) · [Open pages stay fresh](#open-pages-stay-fresh) · [Context survives Back, reload and a save](#context-survives-back-reload-and-a-save) · [A refreshed token keeps the page on screen](#a-refreshed-token-keeps-the-page-on-screen) · [Drawers and controls for everyone](#drawers-and-controls-for-everyone) · [Desktop first; phones tested later](#desktop-first-phones-tested-later) · [What the feature review changed](#what-the-feature-review-changed) · [The shell, and fewer words](#the-shell-and-fewer-words) · [The revamp: the look and the shell](#the-revamp-the-look-and-the-shell) · [The revamp: the shared kit](#the-revamp-the-shared-kit) · [The review of the whole revamp](#the-review-of-the-whole-revamp)

**Overview:** [Income says when pay is still to come](#income-says-when-pay-is-still-to-come) · [Needs attention shows the most pressing first](#needs-attention-shows-the-most-pressing-first) · [The dashboard leads with the month and what needs doing](#the-dashboard-leads-with-the-month-and-what-needs-doing) · [Overview: the decisions first](#overview-the-decisions-first) · [Overview, the cockpit](#overview-the-cockpit) · [Overview, Money and the Inbox: leftovers from the revamp](#overview-money-and-the-inbox-leftovers-from-the-revamp) · [A late bill is late from a date its schedule names](#a-late-bill-is-late-from-a-date-its-schedule-names) · [Overview's figures and links match what they open](#overviews-figures-and-links-match-what-they-open) · [Home answers three questions a day](#home-answers-three-questions-a-day) · [Net worth is recorded every night](#net-worth-is-recorded-every-night) · [A nearly empty month is not a usual one](#a-nearly-empty-month-is-not-a-usual-one)

**Money:** [Planned versus posted](#planned-versus-posted) · [Budget totals are built from the rows they sit under](#budget-totals-are-built-from-the-rows-they-sit-under) · [Savings categories are targets, not spending](#savings-categories-are-targets-not-spending) · [Reminders that end, and reminders in rupees](#reminders-that-end-and-reminders-in-rupees) · [Salary arrives on a moving date](#salary-arrives-on-a-moving-date) · [Statements read card by card, figures first](#statements-read-card-by-card-figures-first) · [The monthly review ends in what to do next](#the-monthly-review-ends-in-what-to-do-next) · [Recurring and Debt payoff read like Statements](#recurring-and-debt-payoff-read-like-statements) · [One history for linked records](#one-history-for-linked-records) · [Whose cost a category is, and the household share](#whose-cost-a-category-is-and-the-household-share) · [A month closes on complete totals](#a-month-closes-on-complete-totals) · [A savings rate needs income](#a-savings-rate-needs-income) · [Autopay bills are confirmed, not entered](#autopay-bills-are-confirmed-not-entered) · [A statement is reconciled, and Rokda records it](#a-statement-is-reconciled-and-rokda-records-it) · [A statement is compared to the cent](#a-statement-is-compared-to-the-cent) · [A month that has not closed says so](#a-month-that-has-not-closed-says-so) · [Activity's filters](#activitys-filters) · [Transfers are neither income nor spending](#transfers-are-neither-income-nor-spending) · [A transaction can be split across categories](#a-transaction-can-be-split-across-categories) · [A month is reviewed, then closed](#a-month-is-reviewed-then-closed) · [A refund is linked to its purchase](#a-refund-is-linked-to-its-purchase) · [A pair confirmed as two real records stays confirmed](#a-pair-confirmed-as-two-real-records-stays-confirmed) · [A payment in rupees keeps both amounts](#a-payment-in-rupees-keeps-both-amounts) · [A correction can remember its merchant](#a-correction-can-remember-its-merchant) · [Money: Activity and Recurring like the prototype](#money-activity-and-recurring-like-the-prototype) · [Money: Budget like the prototype, and Insights retired](#money-budget-like-the-prototype-and-insights-retired) · [The Inbox, its own page](#the-inbox-its-own-page) · [Month end, in place of Review and Statements](#month-end-in-place-of-review-and-statements) · [A calendar day opens in a dialog, not beneath the calendar](#a-calendar-day-opens-in-a-dialog-not-beneath-the-calendar) · [A payment can cover several months](#a-payment-can-cover-several-months) · [Budget says what is safe to spend](#budget-says-what-is-safe-to-spend) · [Recurring finds what looks like a subscription](#recurring-finds-what-looks-like-a-subscription) · [Cash flow shows where the money went](#cash-flow-shows-where-the-money-went) · [Month end's leftovers from the revamp](#month-ends-leftovers-from-the-revamp) · [A new record or transfer saved again is saved once](#a-new-record-or-transfer-saved-again-is-saved-once) · [The Inbox approves in bulk only against the records](#the-inbox-approves-in-bulk-only-against-the-records) · [An edit is saved whole, or says what wasn't](#an-edit-is-saved-whole-or-says-what-wasnt) · [A joined transfer's sides keep their own rupees](#a-joined-transfers-sides-keep-their-own-rupees) · [Spending is one question asked three ways](#spending-is-one-question-asked-three-ways)

**Wealth:** [Account balances are manual snapshots](#account-balances-are-manual-snapshots) · [Holding valuations are dated, and only confirmed valuations are fresh](#holding-valuations-are-dated-and-only-confirmed-valuations-are-fresh) · [Closed accounts, not deleted ones](#closed-accounts-not-deleted-ones) · [Rupee balances follow the rate](#rupee-balances-follow-the-rate) · [A holding's cost is its units at their average price](#a-holdings-cost-is-its-units-at-their-average-price) · [A price is as old as its quote](#a-price-is-as-old-as-its-quote) · [A concentration line on Wealth](#a-concentration-line-on-wealth) · [Indian holdings keep their broker's sectors](#indian-holdings-keep-their-brokers-sectors) · [Trades are the record of a holding](#trades-are-the-record-of-a-holding) · [A holding's currency is fixed once it has trades or dividends](#a-holdings-currency-is-fixed-once-it-has-trades-or-dividends) · [A broker's cash is an account](#a-brokers-cash-is-an-account) · [The price feed values a holding as it writes](#the-price-feed-values-a-holding-as-it-writes) · [Trades in the app](#trades-in-the-app) · [Dividends are their own records](#dividends-are-their-own-records) · [Dividend tax years](#dividend-tax-years) · [Wealth: Net worth with the accounts ledger](#wealth-net-worth-with-the-accounts-ledger) · [Wealth: Investments like the prototype, and a holding drawer](#wealth-investments-like-the-prototype-and-a-holding-drawer) · [Wealth: Dividends like the prototype](#wealth-dividends-like-the-prototype) · [A PPF account is kept by its rules](#a-ppf-account-is-kept-by-its-rules) · [Net worth says what changed](#net-worth-says-what-changed) · [Net worth says why it changed](#net-worth-says-why-it-changed) · [Net worth's leftovers from the revamp](#net-worths-leftovers-from-the-revamp) · [Investments' leftovers from the revamp](#investments-leftovers-from-the-revamp) · [Dividends' leftovers from the revamp](#dividends-leftovers-from-the-revamp) · [Trades and dividends save exactly what was checked](#trades-and-dividends-save-exactly-what-was-checked) · [The price feed says what it didn't do](#the-price-feed-says-what-it-didnt-do) · [A split counts from its day, and the Feed chip shows both checks](#a-split-counts-from-its-day-and-the-feed-chip-shows-both-checks) · [A declared dividend is paid on the units held at its ex-date](#a-declared-dividend-is-paid-on-the-units-held-at-its-ex-date) · [NSE beside Yahoo for Indian dividends](#nse-beside-yahoo-for-indian-dividends) · [Indian prices the same evening](#indian-prices-the-same-evening) · [What NSE says about a dividend is used, or asked about](#what-nse-says-about-a-dividend-is-used-or-asked-about) · [Net worth goes by its nightly record](#net-worth-goes-by-its-nightly-record) · [The holdings are a map first](#the-holdings-are-a-map-first)

**Planning:** [Goals: one derivation, and a monthly figure with no assumed growth](#goals-one-derivation-and-a-monthly-figure-with-no-assumed-growth) · [Forecast figures follow the display currency](#forecast-figures-follow-the-display-currency) · [Other income once working stops](#other-income-once-working-stops) · [Goals: today's cost, their own inflation, and funding in priority order](#goals-todays-cost-their-own-inflation-and-funding-in-priority-order) · [Life plan: one timeline, from today to the last life expectancy](#life-plan-one-timeline-from-today-to-the-last-life-expectancy) · [A budget stands in for spending history, until three months close](#a-budget-stands-in-for-spending-history-until-three-months-close) · [Drawdown tests a market fall, early or late](#drawdown-tests-a-market-fall-early-or-late) · [One answer to "when can we stop working"](#one-answer-to-when-can-we-stop-working) · [Forecast leads with the stop year](#forecast-leads-with-the-stop-year) · [A debt's balance lives in its loan account](#a-debts-balance-lives-in-its-loan-account) · [Sums paid in a set year](#sums-paid-in-a-set-year) · [Spending after work stops leaves out what will have stopped](#spending-after-work-stops-leaves-out-what-will-have-stopped) · [Drawdown is the Life plan's stress test](#drawdown-is-the-life-plans-stress-test) · [Goals shows one monthly figure](#goals-shows-one-monthly-figure) · [One assumptions bar for the planning views](#one-assumptions-bar-for-the-planning-views) · [The household plan is written down in the app, not the repository](#the-household-plan-is-written-down-in-the-app-not-the-repository) · [The goal editor keeps what you type](#the-goal-editor-keeps-what-you-type) · [What never loaded is not shown as none](#what-never-loaded-is-not-shown-as-none) · [Planning editors check what they save](#planning-editors-check-what-they-save) · [The planning engine's edge cases](#the-planning-engines-edge-cases) · [Planning works its figures out once](#planning-works-its-figures-out-once) · [Plan tells the truth](#plan-tells-the-truth) · [Your budget beside the records](#your-budget-beside-the-records) · [Defaults are called defaults](#defaults-are-called-defaults) · [Debt payoff dates the loan](#debt-payoff-dates-the-loan) · [Goals: one honest number](#goals-one-honest-number) · [A goal can be done, and has a plan](#a-goal-can-be-done-and-has-a-plan) · [One source of saved, and a goal's pace](#one-source-of-saved-and-a-goals-pace) · [The household chooses the basis](#the-household-chooses-the-basis) · [A loan is counted once](#a-loan-is-counted-once) · [Plan's monthly check](#plans-monthly-check) · [One planning model, and the Life plan's range](#one-planning-model-and-the-life-plans-range) · [One drawer for the plan's assumptions](#one-drawer-for-the-plans-assumptions) · [The return after work stops](#the-return-after-work-stops) · [Costs that start when work stops](#costs-that-start-when-work-stops) · [The stress test runs through the Life plan](#the-stress-test-runs-through-the-life-plan) · [Five Planning tabs](#five-planning-tabs) · [Planning on a phone](#planning-on-a-phone) · [A yearly check is a note](#a-yearly-check-is-a-note) · [Cash earns a cash rate](#cash-earns-a-cash-rate) · [If the rupee weakens](#if-the-rupee-weakens) · [Planning: three tabs, and Plan like the prototype](#planning-three-tabs-and-plan-like-the-prototype) · [Planning: Goals & debts like the prototype](#planning-goals--debts-like-the-prototype) · [Planning: Notes like the prototype](#planning-notes-like-the-prototype) · [An avatar stays beside its name on Goals & debts](#an-avatar-stays-beside-its-name-on-goals--debts) · [A debt's payments are the records filed under its category](#a-debts-payments-are-the-records-filed-under-its-category) · [Planning's leftovers from the revamp](#plannings-leftovers-from-the-revamp) · [An edit is saved whole, or says what wasn't](#an-edit-is-saved-whole-or-says-what-wasnt) · [A goal contribution's note is unused, and goes with the next planning migration](#a-goal-contributions-note-is-unused-and-goes-with-the-next-planning-migration) · [Plan answers as you drag](#plan-answers-as-you-drag)

**Settings:** [Settings: Household and Telegram like the prototype](#settings-household-and-telegram-like-the-prototype) · [Settings: Categories & rules and Backups like the prototype](#settings-categories--rules-and-backups-like-the-prototype) · [Settings' leftovers from the revamp](#settings-leftovers-from-the-revamp) · [A failed load or save never leaves a screen waiting](#a-failed-load-or-save-never-leaves-a-screen-waiting) · [Bank messages arrive by themselves](#bank-messages-arrive-by-themselves)

**Telegram bot:** [A month-end balance check-in over Telegram](#a-month-end-balance-check-in-over-telegram) · [A pasted SMS with no date is not dated today](#a-pasted-sms-with-no-date-is-not-dated-today) · [A guessed date is set or confirmed before it is approved](#a-guessed-date-is-set-or-confirmed-before-it-is-approved) · [The bot asks before it changes a balance or a goal](#the-bot-asks-before-it-changes-a-balance-or-a-goal) · [The bot categorises from the household's own history](#the-bot-categorises-from-the-households-own-history) · [The bot says when an expense is not recorded](#the-bot-says-when-an-expense-is-not-recorded) · [The bot tries again when the assistant is busy](#the-bot-tries-again-when-the-assistant-is-busy) · [The bot reads every row, and says when it cannot](#the-bot-reads-every-row-and-says-when-it-cannot) · [A statement answer belongs to the chat it was asked in](#a-statement-answer-belongs-to-the-chat-it-was-asked-in) · [The bot records transfers](#the-bot-records-transfers) · [The bot records trades](#the-bot-records-trades) · [The bot: one format, short failures, the brief](#the-bot-one-format-short-failures-the-brief) · [The bot: a tap on Record records, with Undo for ten minutes](#the-bot-a-tap-on-record-records-with-undo-for-ten-minutes) · [The bot: buttons on a pasted list, a transfer and a trade](#the-bot-buttons-on-a-pasted-list-a-transfer-and-a-trade) · [The bot: the morning message in short grouped lines](#the-bot-the-morning-message-in-short-grouped-lines) · [The bot: the morning's questions are answered with buttons](#the-bot-the-mornings-questions-are-answered-with-buttons) · [The bot: commands and linking](#the-bot-commands-and-linking) · [The bot checks a broker statement](#the-bot-checks-a-broker-statement) · [A broker statement is checked as of its own day](#a-broker-statement-is-checked-as-of-its-own-day) · [The bot's AI calls say what they cost](#the-bots-ai-calls-say-what-they-cost) · [The bot keeps 90 days of what was said](#the-bot-keeps-90-days-of-what-was-said) · [The bot's leftovers from the revamp](#the-bots-leftovers-from-the-revamp) · [Only the bot writes what the bot trusts](#only-the-bot-writes-what-the-bot-trusts) · [The bot's Record and its /undo note are one write](#the-bots-record-and-its-undo-note-are-one-write) · [The bot's answers match what is stored](#the-bots-answers-match-what-is-stored) · [Money is rounded the same way everywhere](#money-is-rounded-the-same-way-everywhere)

**Security, release and operations:** [A household is a boundary the database enforces, not one the app remembers](#a-household-is-a-boundary-the-database-enforces-not-one-the-app-remembers) · [Edge Functions pin their Supabase imports to an exact version](#edge-functions-pin-their-supabase-imports-to-an-exact-version) · [One household per Rokda, and no sign-ups](#one-household-per-rokda-and-no-sign-ups) · [A reset link asks for a new password before anything else](#a-reset-link-asks-for-a-new-password-before-anything-else) · [Membership checks live outside the API schema](#membership-checks-live-outside-the-api-schema) · [The Netlify site: headers, deep links, and builds only when the site changes](#the-netlify-site-headers-deep-links-and-builds-only-when-the-site-changes) · [Who may run an Edge Function](#who-may-run-an-edge-function) · [The nightly jobs carry their own secret](#the-nightly-jobs-carry-their-own-secret) · [What came over from the older finance app](#what-came-over-from-the-older-finance-app) · [updated_at is kept by the database](#updated_at-is-kept-by-the-database) · [The browser checks run in CI](#the-browser-checks-run-in-ci) · [Every foreign key has a covering index](#every-foreign-key-has-a-covering-index) · [The browser checks fail a read and a save](#the-browser-checks-fail-a-read-and-a-save) · [A backup is recorded, and an old one says so](#a-backup-is-recorded-and-an-old-one-says-so) · [The backup runs every night, from outside Supabase](#the-backup-runs-every-night-from-outside-supabase) · [Signing in takes a password and a code](#signing-in-takes-a-password-and-a-code) · [A second member signs in as a member](#a-second-member-signs-in-as-a-member) · [Cloudflare Pages as a third host](#cloudflare-pages-as-a-third-host) · [One locked address](#one-locked-address) · [Cloudflare only](#cloudflare-only) · [What the outside review changed](#what-the-outside-review-changed) · [Retired columns and indexes go](#retired-columns-and-indexes-go) · [Large files are split by what they do](#large-files-are-split-by-what-they-do) · [Where each fact lives, and how agents write it down](#where-each-fact-lives-and-how-agents-write-it-down) · [What must pass before a merge, and what proves a release](#what-must-pass-before-a-merge-and-what-proves-a-release) · [The production token never meets a pull request's code](#the-production-token-never-meets-a-pull-requests-code) · [Ponytail's rules, folded in; two reviewer agents; which model does what](#ponytails-rules-folded-in-two-reviewer-agents-which-model-does-what) · [Sessions: how they start, how they end, and what each task used](#sessions-how-they-start-how-they-end-and-what-each-task-used) · [Caveman considered; four habits folded in](#caveman-considered-four-habits-folded-in) · [Only the bot writes what the bot trusts](#only-the-bot-writes-what-the-bot-trusts) · [A connection string the release check can't split stops it](#a-connection-string-the-release-check-cant-split-stops-it) · [The price feed says what it didn't do](#the-price-feed-says-what-it-didnt-do) · [The release check needs the Telegram secret and reads every migration row](#the-release-check-needs-the-telegram-secret-and-reads-every-migration-row) · [Another household's record reads as missing](#another-households-record-reads-as-missing) · [The privacy check fails when it can't check](#the-privacy-check-fails-when-it-cant-check)

## Account balances are manual snapshots

A balance is **what a household member last confirmed it to be, as of a date**.
It is not derived from an opening balance plus transactions, and the two models
are never mixed.

Consequences, all implemented:

- `accounts.balance_as_of` records the confirmation. Null means nobody has
  confirmed it: the balance is **unknown**, not zero.
- The account editor asks for the confirmation explicitly, including for a zero
  ("Confirm this balance — including that it is zero"). Editing a name or a due
  day leaves the existing as-of date alone.
- A balance confirmed in the app for today is stamped with that moment, and one
  for an earlier day with the last second of that day in Dubai, as a broker
  statement's cash is (SHR-451). The moment decides which trades and dividends
  a fund's balance already holds ("Never counted twice", in "A broker's cash is
  an account"). It was the day's start in UTC, 04:00 in Dubai, so a trade timed
  later in a day already confirmed moved the fund again. A trade with no
  time counts at the end of its day, so it moves a balance confirmed on that
  day; the app asks about one first, as about a dividend credited that day
  ("Trades in the app").
  The bot's answer about a balance gives its Dubai day too. Balances confirmed
  before this keep their stamp. A PPF passbook's date stays at noon.
- Unconfirmed accounts render as "Balance not set" / "Set balance" rather than
  as AED 0, and a credit card cannot say "Nothing owed" until someone says so.
- Net worth is labelled **provisional** while any contributing account is
  unconfirmed, and Overview's headline cannot read "All caught up" in that
  state — the gap appears in the attention list instead.
- A confirmation older than 45 days is shown as stale. Stale is not unset: the
  figure is still a stated fact, just an ageing one.

Transactions remain the record of what happened; they do not move a balance.
Changing that would be a different product, and would need its own decision.

## Holding valuations are dated, and only confirmed valuations are fresh

`holdings.priced_at` is the date a stored value is a valuation *as of*.
`updated_at` is when the record was last edited. Reloading the Investments
screen changes neither; renaming a holding changes only the second. A holding is
stale until someone confirms a valuation, and confirming one writes a dated
point into `holding_value_history`.

There is no live price or FX feed, and none is a prerequisite for a reliable
manual ledger. *Superseded in part (September 2026): a price and exchange-rate
feed now runs (price-refresh, SHR-237; "A price is as old as its quote"). What
still holds is the rule above: a value is fresh only from a dated valuation,
by hand or from the feed's own quote time, never from a reload or an edit.*

## Closed accounts, not deleted ones

An account with transactions is closed, never deleted — the ledger outlives the
account. Hard deletion stays available only for an account that was never used,
and the `transactions.account_id` foreign key enforces that independently of the
UI.

## Planned versus posted

A transaction dated after today is **planned**. It is excluded from actual
spend, income, averages and the running chart column, and its date is never
rewritten to make that true. Overview reports the newest *posted* record and
says how many records are planned.

## A household is a boundary the database enforces, not one the app remembers

Every reference from one household-scoped row to another carries `household_id`
through a composite foreign key, against a `unique (household_id, id)` on the
parent. A transaction in one household cannot point at another household's
account, category or member — the database refuses the write, whoever makes it.

This replaced 21 plain single-column foreign keys. Each of those proved the
referenced row *existed* and said nothing about whose it was, and row-level
security did not cover the gap: the policies test the row's own `household_id`,
so a row with a correct `household_id` and a foreign `account_id` satisfied
them. Until this landed, the only thing keeping the ledger clean was
application code getting it right every time.

The 10 September QA pass ran 25 integrity checks against production and found
nothing wrong. That was true and nearly uninformative: production holds one
household, so no cross-household check in that list *could* fail. The
regression suite now builds a second household specifically so those checks can
fail, and asserts they don't.

Two mechanics this depends on, both easy to get wrong:

- **MATCH SIMPLE** (the default) is what keeps optional references optional. A
  composite key with any NULL column is not checked, so an unset `category_id`
  still means unset. `MATCH FULL` would demand all-or-nothing across the pair
  and break every optional reference.
- **`ON DELETE SET NULL (column)`** — with the column list — is required. A bare
  `SET NULL` nulls every column in the key including `household_id`, which is
  `NOT NULL`, so removing a member would fail outright instead of clearing the
  owner. Needs PostgreSQL 15 or newer.

`approve_intake()` also checks its three id parameters against the intake row's
household before writing. The constraints already make a cross-household
approval impossible; the function's checks exist so the caller gets a sentence
naming the offending parameter rather than a foreign-key violation naming a
constraint.

Not yet covered: `transaction_edits` holds no `household_id` of its own, so its
`edited_by` and `transaction_id` could in principle disagree. Constraining it
needs a column added first, which is its own change.

## Budget totals are built from the rows they sit under

The Budget screen groups spending by top-level category, and a group row counts
everything spent in that group: its subcategories and anything posted to the
parent itself (`rollupActualsByGroup`). Every total on the screen is built from
those same group figures (`budgetGroupSpend`), so the month hero, the rows, the
footer and the year view all read one month identically, and each adds up:

- **Budgeted subtotal** is the sum of the group rows.
- **Outside budget** is everything else, including uncategorised spending.
- **Budgeted subtotal + outside budget = all spending**, always.
- **Net saved** is income minus *all* spending (QA-09, unchanged).

In the year view, a group with several budgeted subcategories shows each of them
plus an **Other** row for spend none of them holds, so the rows add up to the
group.

Per-category alerts (Telegram budget watch, Overview attention) still judge each
budgeted category on its own spend. That is a narrower question, "is DEWA over
DEWA's budget", and it agrees with the subcategory rows.

## Goals: one derivation, and a monthly figure with no assumed growth

Saved-so-far, status and ETA come from `scopedGoalRows` wherever they appear.
The Plan summary used to derive them separately and left out linked accounts
and holdings, so it disagreed with the Goals tab for any account-funded goal.

The "needs X a month" figure spreads what is left over the whole calendar months
to the target date. It assumes no investment growth: a goal carries no return
assumption, and a monthly figure that quietly counted on one would be a promise
the app cannot keep.

## Forecast figures follow the display currency

*Superseded by "Five Planning tabs": Forecast is gone. Its figures live on
the Life plan, which follows the display currency the same way.*

Every figure on Forecast is shown in the selected display currency, not only the
hero. A USD hero above AED detail lines read as two different targets. Stored
values stay in AED.

## Other income once working stops

`independence_income` holds money a household expects after it stops working,
other than its own savings: yearly (rent, part-time work) or a one-off sum (an
end-of-service gratuity, a planned sale). Amounts are AED in today's money;
timing counts from the first year of independence, not a calendar year.

- **Drawdown** spends it before the pot each year. Income above the year's
  spending, and every lump sum, goes into the pot.
- **The independence target** (Forecast, Drawdown, Plan summary, all through
  `independenceTarget`) drops only by yearly income that starts at
  independence and lasts for good. That income does exactly what spending
  less would. A later start, an end date or a lump sum has no honest place in
  a multiple-of-spend target, so those are counted on Drawdown and Forecast
  says how many were left out.
- Amounts are entered after tax. Nothing in the app models tax.

## Savings categories are targets, not spending

`categories.is_savings` marks an expense category that holds money set aside
rather than spent (a household's "Savings & Investments", say).

- **Its budget is a savings target.** The Budget screen shows it apart from the
  spending budget, against what the month actually saved: income less all
  spending, the same net saved shown everywhere else. It is never part of the
  budgeted subtotal, so a savings allocation cannot make a month look
  underspent.
- **Nothing is filed under it as spending.** The transaction, recurring, Inbox
  and rule pickers leave savings categories out, as do the Telegram bot's
  category lists (expense capture, parsing, category spend and budget status).
  A record already filed there keeps showing its category rather than silently
  losing it.
- Transaction arithmetic is unchanged: spend and income are still decided by
  `transactionKind.js` alone, in the app and the bot alike.
- **The editor says so, rather than asking for a subcategory it will not
  offer.** A new record pre-filled from a recurring commitment filed under a
  savings group used to answer "Choose a subcategory of ..." while the picker
  hid every subcategory, all of them savings too. It now says the category
  holds money set aside, and to choose where the money was spent.

## Goals: today's cost, their own inflation, and funding in priority order

A goal years away is easier to state at today's cost, and different goals rise
at different rates. Education and medical costs rise faster than prices in
general, and a UAE goal slower than an Indian one.

- **`goals.cost_today`:** the target is today's cost and grows at
  `goals.inflation_pct` (or the household's general inflation when blank)
  until its date (`goalCostAtDate`). Otherwise the target is already the amount
  on the date, as before. A rate on an amount-on-the-date is refused by the
  database.
- **Progress is measured against the cost on the date**, on Goals and the Plan
  summary alike. Today's price saved is not shown as funded, and the monthly
  figure spreads the grown amount.
- **The Life plan** moves a today's cost by its own rate less general
  inflation, so a goal rising faster than prices costs more of today's money
  each year it waits.
- **Funding in priority order** is the financial plan's view. *(No screen
  shows it any more, and its code is gone, SHR-440.)* What each dated goal
  needs set aside today (its cost on the date, discounted at Forecast's
  expected return) is covered first by money already earmarked for that goal. The rest of net worth then covers goals in priority
  order, unnumbered goals last and earliest first; what is left is the top-up.
  It is household-wide, so it shows for Both only. The sum of what is needed
  today is the adviser's "Financial Freedom Number" without retirement, which
  is on the Life plan.

## Life plan: one timeline, from today to the last life expectancy

An adviser's "cash adequacy" sheet answers one question: does the money last?
Forecast and Drawdown each answered half of it, and goals sat on a screen of
their own. The Life plan tab puts them on one timeline (`lib/lifePlan.js`).

- **One formula for every year.** While working, the pot grows at the real
  return and the year's saving is added at the end, exactly as Forecast
  projects. Once work stops, spending comes out at the start of the year, other
  income first, exactly as in Drawdown. A goal is paid at the start of its
  year. The pot never goes below zero, and the first year it cannot pay is the
  year the plan runs out. The adviser's sheets computed some years differently
  from their neighbours; a single loop cannot.
- **Ages are per member** (`member_life`: birth year, age to plan to), kept
  apart from `household_members`, which carries roles and ownership guards. A
  person is planned for to the end of the year they reach that age; the plan
  ends when the last of them does.
- **Stopping work is a year**, saved as `planning_assumptions.retirement_year`.
  The screen's stepper is a what-if until "Make this the plan". Until a year
  is saved, 60 is assumed and the screen says so.
- **After work stops:** spending (`retirement_annual_spend`, today's money),
  the return (`retirement_return_pct`, which moves with the scenario) and
  spending once one person remains (`survivor_spend_pct`) are optional. Blank
  means the same as now.
- **Goals:** a dated goal is paid out of the pot in its year, and its target is
  taken as the cost on that date, brought back to today's money.
  `goals.counts_in_life_plan` marks a goal that is money kept rather than spent,
  such as an emergency fund. Undated goals are listed but not on the timeline.
- **What it would take** gives three levers: the earliest year work could stop,
  extra saving a month, and the most that could be spent. When a goal falls
  short while still working, stopping later does not help, so the screen names
  the goal and the gap instead.
- **Today's money by default.** "Future money" shows the same figures grown at
  the scenario's inflation, the way an adviser's sheets show them.
- The maths reproduces the adviser's retirement corpus to the rupee (a test
  pins it). Not yet modelled: a separate inflation rate per goal, dated changes
  to cash flow such as a loan ending, and tax.

## A budget stands in for spending history, until three months close

Forecast, Drawdown and the Plan summary estimate a year's spending from the
average of at least three closed months. A household that has only just
started recording has none, and saw "Not enough to project" on all three for
months.

- **Until three months close, the budget stands in** (`budgetPlan`,
  `forecastInputs`). Spending is the monthly spending budget, not counting
  savings categories. Saving is the savings target. Both are averaged over the
  budgeted months from this one forward, up to a year out, or else the latest
  twelve budgeted months.
- **It is the household's own stated plan, not a figure the app made up**,
  which is the line the empty state has always held. Every screen that uses it
  says so, in the same note (`BudgetBasis`), and the Plan summary card adds
  "from your budget".
- **It steps aside on its own.** Once the third month closes, recorded spending
  is used and the note goes away.
- A budget has no income in it, so income is taken as spending plus the savings
  target. Nothing else reads it.

## Drawdown tests a market fall, early or late

A steady return every year hides the biggest risk to a pot being spent: a
fall in the first years, when selling to live locks the loss in. Drawdown
offers one fall, not a simulation.

- **The fall.** −20% then −10% real, in two consecutive years, and the
  scenario's steady real return every other year (`MARKET_FALL`,
  `marketReturns`). It is roughly what a mix of investments and cash lost
  after inflation in a stretch like 2008. It is illustrative, not a forecast,
  and the screen says so.
- **Year 1 against year 10.** The two choices are the same set of returns in
  a different order, so any difference between them is sequence risk and
  nothing else. A comparison row shows all three outcomes, and picking one
  sets the rest of the screen.
- **Everything follows the choice:** how long the pot lasts, the KPIs, and
  "Make it last", which then answers what spending survives that fall. With a
  fall, the solvers use bisection on `drawdownPath` itself, since the
  closed-form annuity only holds for a steady return.
- No Monte Carlo. Random runs would give a probability that looks precise
  but rests on a guessed distribution. One named, repeatable fall is easier to
  reason about and to check.

## Edge Functions pin their Supabase imports to an exact version

All four Edge Functions (telegram-webhook, price-refresh, fd-accrual and
dividend-refresh) import `jsr:@supabase/supabase-js@2.117.2` and
`jsr:@supabase/functions-js@2.117.2`, not `@2` or an unversioned
specifier.

- **Why.** Deno will not resolve a package published less than 24 hours ago.
  Supabase publishes each release to JSR about two minutes before its npm
  dependencies (`@supabase/auth-js` and the rest). With `@2`, a `deno check`
  that runs inside that window takes the new JSR release, then cannot resolve
  its npm dependencies. That broke main's CI for #47: the check ran 24h 0m 22s
  after `supabase-js` 2.117.2 reached JSR and 1m 40s too early for `auth-js`.
  An exact version resolves the same way every time.
- **What it costs.** A new Supabase release is no longer picked up by the next
  deploy on its own. To take one, change the version in every function's
  `index.ts` together. Keep the two packages on the same version, and
  wait until the release is more than a day old.
- The age check itself stays on. It is a supply-chain guard, and turning it
  off to get green would trade a real protection for a timing race.

## One answer to "when can we stop working"

Forecast and the Plan summary used to answer with the year net worth reaches
25× spending, money that lasts forever. The Life plan answers with the first
year the money lasts to the last life expectancy. For this household that was
2068 against 2058, on three screens that looked like they were asking the same
question.

- **Once ages are set, the Life plan is the answer.** The Plan summary's card
  becomes "Stop working", with the Life plan's earliest year and the ages then,
  and links to the Life plan. Forecast shows the same year above its figures
  and links to it. Before ages are set, both keep the 25× year.
- **Forecast keeps its target** as the stricter comparison, relabelled "Lasts
  forever by": a pot that never shrinks, where the Life plan's may be spent
  down to zero at the end.
- **One basis.** All three screens build the plan with `lifePlanBasis`, so
  they cannot drift on returns, spending, goals or other income. Forecast runs
  it on the scenario it has selected; the Plan summary on the baseline.

## Forecast leads with the stop year

*Superseded by "Five Planning tabs": Forecast is gone, and the Life plan
leads with the stop year.*

With ages set, Forecast still opened on the lasts-forever target, with the
Life plan's year in a box below it and a third year, the lean number, beside
the bar. Each was defensible; the reader had to work out which one answered
"when can we stop working" (QA re-review, 17 Oct).

- **The Life plan's year is the headline,** with the ages then, the spending
  after work stops it assumes and how it was chosen (as today, less what
  stops, your plan, essentials only), and the year the money lasts to. The
  first figure under it says whether the plan's own stop year lasts, or the
  year it runs out.
- **The lasts-forever target folds away** under "Other ways to look at the
  plan", with the lean number, the progress bar and the year it is reached,
  and a line on why it is stricter. Nothing is removed. The sections below
  (what it would take, the projection, scenarios) still measure against it,
  and now say "lasts-forever target" rather than "independent by".
- **The Plan summary puts Stop working first,** ahead of goals and debt, and
  names the spending it assumes.
- **Before ages are set, nothing changes:** the independence target is the
  answer, as it was.

## A debt's balance lives in its loan account

Debt payoff kept its own balances, and accounts kept theirs. A loan entered
only on Debt payoff never reached net worth; one entered in both drifted
apart.

- **`debts.account_id`** links a debt to a loan or credit card account in the
  same household (tenant foreign key, one debt per account, a trigger refusing
  asset accounts). Deleting the account unlinks the debt rather than deleting
  it.
- **The account's balance is the amount owed.** Debt payoff and the Plan
  summary read it (`debtsWithAccounts`). A new balance entered on the debt is
  written to the account and dates its confirmation. An account in another
  currency is updated in Wealth, where its currency is.
- **A new debt creates its loan account by default**, so net worth counts it
  from the start. "Not linked" is still offered, and such a debt is marked
  "not in net worth".
- The debt keeps what an account has no place for: the rate, the minimum
  payment and the original amount.

## Reminders that end, and reminders in rupees

- **`recurring.ends_on`** is the last date a schedule falls on (the last EMI,
  premium or deposit). Nothing after it is shown, totalled, flagged as missing
  on Overview, or nudged by the bot.
- **`amount` stays AED.** A schedule set in INR or USD keeps its own figure in
  `native_amount`, and a trigger computes `amount` from it: the peg for USD,
  `households.inr_per_aed` for INR. When the rate changes, the INR rows follow
  it. Every screen and the bot already read `amount` as AED, so none of them
  needed a conversion of their own. A rupee reminder is refused until a rate
  exists, rather than guessed.

## Sums paid in a set year

A policy maturing in 2044 pays in 2044 whatever year work stops, so other
income timed "N years after work stops" cannot place it.

- **`independence_income.in_year`** marks a lump sum paid in a fixed calendar
  year. Its amount is what will be paid then, like a goal's amount on its
  date. `currency` lets any row be in rupees or dollars.
- **Only the Life plan counts it.** The plan runs by calendar year, so it adds
  the sum to the pot at the start of that year, working or not. It converts at
  today's rate and brings the sum back to today's money at the plan's
  inflation. Drawdown and the independence target count only income timed
  from the stop year.
- **The rupee's drift against the dirham is not modelled.** A maturity in 20
  years converted at today's rate probably overstates it in dirhams. The note
  under the plan says so. A currency assumption would be one more guess
  presented as precision.

## Spending after work stops leaves out what will have stopped

Today's spending includes rent and loan instalments. Copied unchanged into
retirement, it pushed the stop year later than the household's own plan
would.

- **`categories.stops_after_work`** marks spending expected to have ended by
  then. The Life plan's editor lists the spending categories with a year's
  spending in each, and hints at names like rent or EMI. It never ticks them
  by default: which home will be owned is the household's call.
- **"Less what stops" becomes the default** spending after work stops,
  whenever something is marked. It is today's spending on the same basis
  (budget or closed months) less those categories, and the screen names what
  it left out. A figure saved in the plan still wins.

## Drawdown is the Life plan's stress test

Drawdown and the Life plan both answered "does the money last", from
different starting points. Drawdown started from the 25× target, ran for 40
years whatever the ages, and could not see goals or policy maturities.

- **Once ages are set, Drawdown starts where the Life plan leaves off**
  (`lifePlanHandover`). It takes the pot on the day work stops, the plan's
  spending after, and the years to the plan's end. It also takes the plan's
  other income from that year, with a policy maturing after the stop as a lump
  sum in its year. It uses the scenario Drawdown has selected.
- **What stays Drawdown's own:** the market fall early or late, the return
  after independence, and "Make it last". They answer how much room the plan
  has, which the Life plan does not.
- The target and "stopping today" stay as choices. Spending for one, and goals
  after the stop, are counted only on the Life plan, and the screen says so.

## Goals shows one monthly figure

Goals said a goal needed its whole remainder spread over the months left,
with no growth, while the priority table below said the same goal was already
covered by other savings. Both were called a monthly need.

- **For the household, the monthly figure is the priority plan's.** It is the
  top-up still missing after what is set aside and the rest of net worth cover
  goals in priority order, saved each month to the goal's date at the
  expected return. Valued today, those payments equal the top-up exactly. The
  summary, each goal and the table's "Or a month" column all show it.
- **For one person it stays the plain remainder over the months left.** Net
  worth is not split by person, so there is no priority plan to take it from.

## Salary arrives on a moving date

Payday moves with bank holidays and payroll cut-offs, sometimes into the next
month.

- **Income gets a wider window.** An expected-income reminder counts as
  received within 10 days either side of its date (`matchWindowDays`).
  Bills keep 5 days. Until the window has passed, income shows as
  "Expected", not "Late". Overview only calls it missing, and the bot only
  nudges, after that.
- **A salary counts in the month it is for.** Say an income transaction
  matches an expected-income reminder: same account and category where the
  reminder names them, amount within 20%, and inside the window of one of
  its dates. It is then counted in the month of that date
  (`payMonthTransactions`), not the day it landed. A salary paid on 1 Oct
  for 30 Sep counts in September. Otherwise one month would show no salary
  and the next two, which swings every average built on a few closed
  months.

## One assumptions bar for the planning views

Forecast, Life plan and Drawdown each placed the scenario, today's or
future money, growth and spending differently, and called them different
things ("Nominal" on one, "Future money" on another). The reader had to
reread each tab to know what it assumed (QA re-review, 17 Oct).

- **The same bar, first, on all three:** Scenario, Show, Growth, Spending,
  then one line saying which assumptions are the household's saved ones and
  which scenario is a look for now. Edit assumptions is on every one.
- **Shared means shared.** Return, inflation and the withdrawal rate are the
  household's saved assumptions; the bar on each view shows the same figures
  and edits the same row.
- **A scenario follows you between the tabs.** Picked on any of the three, it
  holds on the others until changed, and is never saved. So does today's or
  future money; Drawdown, which is today's money only, says so in the same
  place.
- **Each view's own controls stay with it:** the Life plan's stop year,
  Drawdown's starting pot, markets and return after independence. Spending
  moves into the bar on all three, because it is what each figure rests on.

## Statements read card by card, figures first

The statements page was one long list mixing every card's statements, each
row a name and up to five lines of small grey text, with the buttons in a
column on the right that moved from row to row and stacked when there were
two. The comparison that decides a statement was a sentence, and a card's
statements to check looked like its settled ones (SHR-338).

- **One section per card,** saying when it closes and is due. What is still
  to check comes first; what is settled folds under "Checked", so a card
  with nothing to do takes a line.
- **Three figures, side by side:** in Rokda, on the statement ("Not entered"
  until it is), and the difference, in words and colour ("AED 0.01 lower in
  Rokda", "Matches").
- **Buttons in one place:** a row under the figures, the action that settles
  the statement first, its transactions next, and "Reopen…" last and quiet.
- **Nothing about the checking changed:** the same statuses, notes, bot
  prompts and records.

## The monthly review ends in what to do next

The review made a month's records right and closed it, then stopped. Nothing
said what the month meant for the plan, or what to do about it, so the review
was something to admire rather than act on (SHR-301).

- **One next step, first.** The first check still holding the month up, with
  its link; once they are all done, the first action. A check settled on
  another page leaves a "Back to the review" link there, carried in the
  address (`reviewing=YYYY-MM`), so the next check is one tap away.
- **What goes into history, before it goes.** Income, spending, saving and
  its rate, and the net worth a close would record against the last month
  closed. A close records today's balances, so the figure is today's, and it
  says so; open checks are named as a reason the figures may still move. Once
  closed, the figure is the one recorded.
- **A few actions, most pressing first, worked out from the records:** bills
  due in the next 30 days that pay expected and the current and savings
  accounts won't cover, goals behind the pace their date needs, spending over
  its budget, saving short of its target. Each goes once it no longer
  applies, so nothing is stored. Stale balances aren't repeated here: they
  are a check, and the next step names them.
- **Not yet:** explaining the net-worth change by contributions, markets and
  FX needed SHR-232's ledger first (since built: "Net worth says why it
  changed"); accepting a new plan baseline and a
  Telegram summary are left for later.


## A phone opens on the page, not the controls

A layout audit at 390px (21 Oct) found the phone header taking about a third
of the first screen: the nav, then the household and currency switches,
light mode, the login and the build. Overview's title counted the decisions
waiting, but they sat under the figures and the chart, about 1,000px down.
Budget's Pace column ran past the margin, and the holdings table scrolled
sideways with value and profit off the screen.

- **The controls fold behind one button** that says what is chosen ("Both ·
  AED ▾"). It opens the household and currency switches, light mode,
  sign-out and the build, and closes when a page is picked. The bar with the
  nav stays pinned to the top, now with the page's ground behind it. On a
  desktop nothing changes.
- **Decisions before the chart.** On a phone, Needs attention comes straight
  after the period's figures; on a desktop it stays beside the chart.
- **Tables fit rather than scroll.** Budget's pace moves under its row, full
  width; the household share's columns may shrink. Each holding becomes two
  lines: name and value, then profit, today's move and every other column,
  labelled and smaller. Nothing is dropped.
- **The skill's app-screen rules were the checklist** (CLAUDE.md), and Rokda's
  own look stayed as it was.

## Recurring and Debt payoff read like Statements

The same audit found both pages placing things the way Statements did before
it was redone. Recurring's amounts sat about 900px from their names, each
status had a line to itself, and "Mark paid" appeared under one row only,
stacked. Debt payoff ended each debt in three unlabelled numbers, and on a
phone squeezed the name to one word a line.

- **Recurring: what needs doing first.** Late bills, then those due soon,
  then the rest by next date; ended schedules fold under "Ended". A late
  bill says when it was due, not only when the next one is.
- **One line of terms, one place for the action.** Name and amount, then the
  status chip with the cadence, dates, owner and autopay, and "Mark paid" in
  a column of its own, kept for every row once one row needs it so the
  amounts line up. The page is capped so the amount sits near its name.
- **Debt payoff: every figure labelled** (owed, rate, minimum); on a phone
  they move under the name. The order sits on the left and "+ Debt" on the
  right, the total owed on its own line.
- **The projection says what it is missing.** "Neither is set" showed even
  with one of the two set; it now names the missing one, and an extra
  payment of 0 counts as not committed.

## Labels and toolbars say one thing one way

The rest of the layout audit: stored values reaching the screen, and every
toolbar built its own way.

- **Account types are words.** One map (`ACCOUNT_TYPE_LABELS` in
  lib/accounts.js) names every type the database allows: "Credit card",
  "Fixed deposit", never "credit_card" or "fd". Net worth, Accounts, the
  account editor and the account pickers all use it, and Accounts groups by
  type in its order, cash-like accounts first. Compounding and the Inbox's
  source get the same treatment, and a card's due day is an ordinal ("1st",
  not "1th").
- **One rule for toolbars.** Filters and view switches on the left; actions
  in a group at the right end, the one "+ Add …" last; every control in a
  toolbar the same 30px height. A button that cannot be pressed looks it.
  "Show closed" was a page tab in a row of buttons; closed accounts now fold
  under "Closed (n)" like ended bills and checked statements.
- **One way to re-read a page.** Investments had Reload beside Refresh
  prices and the page's own Refresh; Reload did what Refresh does and is
  gone. "Nothing to bulk-approve" was a disabled button standing in for a
  sentence; the Inbox now offers bulk approval only when something read
  cleanly.
- **Finished things fold.** The monthly review folds finished checks away so
  what is still open leads. Its label counts them the way the progress line
  does, "Done (3)", with the suggestions that found nothing apart ("Nothing
  to do (2)"); "Checked (5)" under "3 of 5 done" read as everything done.
- **On a phone,** an Activity record is two lines (merchant and amount, then
  date, category, account and owner) and tabs scroll sideways in their row,
  the open one kept in view and the edge faded while more lie beyond it,
  rather than wrapping.
- **Left for a decision:** chips. `design/` draws status chips in capitals;
  most of the app's are sentence case and a few are capitals. They need one
  answer before they are changed.
## One history for linked records

A purchase, its refunds and the two sides of a transfer change together, but
each record's history listed only its own rows. "Why did this refund's
category move?" meant opening the purchase to find out (QA re-review, 17 Oct).

- **The editor's history covers the linked records too:** a refund shows its
  purchase's edits, a purchase its refunds', a transfer both sides. Each line
  names its record when there is more than one.
- **Grouped into saves.** Edits by the same person within a minute are one
  save, which is how a purchase's category change and the refund that
  followed it appear together. Saves are listed newest first.
- **Nothing new in the database.** It reads `transaction_edits` for each
  record. Two gaps are closed in the app: a transfer's change of amount or
  date is now recorded on both sides (`update_transfer` records nothing),
  and so is a record's change of date.
- **"Automatic"** is an edit with no member behind it: the bot, or a member
  since removed (their rows lose the name).

## Fewer rows that say nothing, and a clearer first choice

Three small changes from the QA re-review of 17 October.

- **Forecast's alternatives that change nothing fold away** into "3 make no
  change", which opens. A list of "no change" rows hid the one that moved the
  year.
- **Overview shows five recent records,** not eight, and links to the rest in
  Activity. Overview is a glance; Activity is where records are looked into.
- **The type choice explains itself.** Under Expense, Income, Refund and
  Transfer, one line says what each is for, with an everyday example, and
  what saving it makes. A new expense adds "Moved money between your own
  accounts? Choose Transfer.", the mistake that turned card payments into
  spending. The wording lives in one place (`lib/entryTypes.js`), so the
  transaction and transfer editors say the same.

## Income says when pay is still to come

Overview's Income is what has been recorded so far this period. Pay lands
late in the month, so from the 1st to payday Income read 0, every month, with
nothing to say a salary was on its way.

- **Under Income, the pay still expected:** "Pay expected 25 and 30 Oct ·
  18,000", or "More pay expected…" once some has arrived. It lists each date
  of an expected-income reminder inside the whole month, quarter or year that
  has no income recorded near it, by the same rule a reminder is marked
  received (within its window, amount within 20%).
- **The figure itself does not change.** Income stays what has been recorded;
  adding pay that has not arrived would make "income less spending" and the
  savings rate claim money the household does not have yet.
- **A date past its window is left out:** it is late, not expected, and Needs
  attention already says so.

## A month-end balance check-in over Telegram

Balances are entered by hand and never derived from transactions. Without a
prompt they go stale, and net worth and every plan start from them.

- **On the 1st** (Dubai), the daily job sends each linked member the
  accounts they look after: shared ones, their own, and those of a member
  with no Telegram link, so no account is left unasked. Each line shows what
  is on record and when it was last confirmed. It asks for the closing
  figures, once per household per month (`brief_sends`, kind
  `balance_checkin`). It can be switched off in Settings → Telegram.
- **Any message stating balances proposes them**, on any day
  (`update_account_balances`), and a "yes" saves them (see "The bot asks
  before it changes a balance or a goal" below). A name resolves the way a
  card does in an expense. When two members have an account with the same
  name, "<partner> Bank" picks the partner's and a bare "Bank" picks the
  sender's own. A card or loan is stored as the amount owed. The question
  lists every change with its old figure, so a misread shows before it is
  saved, and anything it could not match is named rather than guessed.
- The question and the answer are written from the figures, not paraphrased
  by the model: they are about a write, and a write is stated exactly.

## Whose cost a category is, and the household share

Two earners on very different salaries, with some costs that are plainly one
person's (his car loan, her family remittance) and the rest the household's.

- **A category belongs to someone or to the household**
  (`categories.owner_member_id`, null for shared). It is set in Settings →
  Categories. A subcategory with no owner of its own follows its group, so
  marking a group as his covers every line under it. The budget shows the
  owner beside each such line.
- **Shared costs are split in proportion to income**, read from the income
  reminders (salaries), so each person gives the same fraction of what they
  earn and keeps the same fraction for themselves. With no income on record
  the split is even. There is no manual override yet. The split follows the
  salaries as they change.
- **The Household share section** on the month's budget shows each person's
  plan (their own lines plus their split of the shared ones, savings
  separately). Below that it shows what each has paid against their part of
  what was spent and the one transfer that evens it up. Paid is spending from
  the person's own accounts and cards. Spending from a joint account counts by
  the split, and uncategorised spending counts as shared. It is always
  household-wide, whatever the Both/Me/Partner scope, because a split is
  between the two people.
- The existing Me/Partner scope still halves shared rows. Scope answers "what
  is mine to look at" while the share answers "who pays what", so the two
  are kept apart.

## The household plan is written down in the app, not the repository

The figures (goals, budgets, owners) live in their tables, but the reasoning
behind them (why this split, why this goal first, what is still open) had no
home except a chat. It goes in **Planning → Notes** (`household_notes`):
titled notes in plain text with light markdown, readable and editable by the
household only. It is not stored in the repository because the repository is
public. Notes are rendered as elements, never as HTML, so a note can hold
anything without it being run as markup.

## A pasted SMS with no date is not dated today

Some bank SMS carry no date. Pasted into the bot days later, each one used to
be dated the day it was pasted, and a "yes" recorded it that way.

- The parser returns a date only when one is written in the message or on
  the receipt ("yesterday" and "on Friday" count). It says where the text
  came from: a bank SMS, a receipt, or something typed.
- **Typed with no date** ("12 coffee") is still today. That is almost always
  when it was spent, and it keeps the one-word confirm.
- **A bank SMS or receipt with no date** is dated the day it was forwarded,
  when Telegram says, or else today. It is marked `date_guessed`, and is
  never offered for a "yes" or bulk approval. The reply says it had no date.
  The Inbox flags the date and opens the editor when Approve is pressed.

## Today is Dubai's day, wherever the code runs

Six forms offered today's date as `new Date().toISOString().slice(0, 10)`,
which is the UTC date: until 04:00 in Dubai it is still yesterday. An
expense, a bill marked paid, an Inbox item with no date, a new reminder, a
new deposit term or a goal contribution entered after midnight was dated a
day early. Fixed deposits accrued to the database's `current_date`, also UTC,
so the nightly run at 03:00 Dubai valued each one as of the day before and
matured it a day late. The bot's answers about bills and spending read the
UTC day too.

- **A day taken from a moment names its zone.** Forms and as-of fields use
  `householdToday()`. The bot hands `householdDay()` to the date helpers it
  shares with the app. The database uses `household_today()`, which is
  `now()` read in Asia/Dubai, for deposit interest and for a transaction
  saved with no date. A stored date such as `occurred_at` is already a
  calendar day and needs no zone.
- **Screens still read the browser's clock** for "this month" and "due soon".
  In Dubai that is the household's day. A member looking from another zone
  sees their own day there, but the dates the forms offer are Dubai's.
- **Price history is dated the Dubai day it was fetched.** The run at 03:00
  Dubai used to be dated the day before. It runs from Monday to Saturday, so
  each close is on record the next morning: until December 2026 there was no
  Saturday run, Friday's close was first recorded on Monday, and the weekend
  showed Thursday's prices (SHR-482). The month-end check-in shows
  the Dubai date a balance was confirmed.

## Rupee balances follow the rate

An account held in rupees keeps its AED value in `balance_aed`, and that was
worked out only when the account was saved. The rupee rate refreshes every
weekday, and holdings and rupee reminders already followed it. Net worth
therefore added rupee accounts, valued at whatever rate applied when each was
last edited, to holdings valued at today's.

- **When a household's rupee rate changes, every rupee account in it is
  re-valued** at the new rate, whether the feed changed it or a person did.
  The trigger re-runs the same calculation that values an account when it is
  saved, so there is one formula. Dollar accounts need nothing, since the peg
  does not move.
- **No rate means no AED value.** If the rate is cleared, rupee accounts show
  as not converted and every total says so. A missing rate is never treated
  as 1:1.
- **Re-valuing is not editing.** It leaves `updated_at` alone.
- **Closed months are not rewritten.** A net-worth snapshot keeps the totals
  it was closed with.
- Converting when read, rather than storing the AED figure, would have meant
  every screen and the bot fetching the rate. All of them already read
  `balance_aed`.

## One household per Rokda, and no sign-ups

Rokda is one household's ledger. Its logins are made by hand in the Supabase
dashboard (Authentication → Users → Add user), and new sign-ups are switched
off there (Authentication → Sign In / Providers → "Allow new users to sign
up"). The publishable key ships in every build, so with sign-ups on, anyone
could have made a login with it.

A login alone could not read the household's records, but it could call
`create_household()`, the way the first owner founds an empty database, and
get a household of its own to write into. That function now founds the
household only when there is none: once any household exists it refuses
everyone, and it still refuses someone who already belongs to one. Two first
sign-ins racing on an empty database are serialised, so only one founds it.

People join the existing household the way they already did: an owner adds
them in Settings → Household (as a placeholder until they have a login), and
their login is linked to that member row.

`supabase/config.toml` records `enable_signup = false` and the redirect URLs,
but the hosted project is not known to read its `[auth]` section. The
dashboard is what is live; `docs/environments.md` lists what to check there.

## A reset link asks for a new password before anything else

"Forgot password?" emails a link that signs the person in. It used to do only
that: the link opened the app with the old password still unknown and no way
to set another. It also pointed at `/login` on the host's root, which is
outside the app on GitHub Pages, where Rokda lives under `/rokda/`.

Now the link lands on the app's own root, base path included, and the app
shows **Set a new password** and nothing else until a new password is saved
(`supabase.auth.updateUser`) or the person signs out.

- Recovery starts on supabase-js's `PASSWORD_RECOVERY` event, or as soon as
  the page sees `type=recovery` in the link, so the ledger does not flash
  first.
- It survives a reload of that screen (sessionStorage), and ends only when
  the password is saved or the person signs out. `SIGNED_IN` does not end it:
  supabase-js emits that on every reload and whenever the tab regains focus.
  supabase-js relays auth events to every open tab. A Sign in tab that asked
  for the link shows the screen too when it shares the session ("Keep me
  signed in" on), and saving the password in either tab (`USER_UPDATED`)
  ends it in both and opens the app. For these two events the app reads the
  tab's own session, never the relayed one, and acts only when the event is
  about the user that tab is signed in as. With "Keep me signed in" off each
  tab has a session of its own: a tab with none stays on Sign in, and a tab
  signed in as another member is not moved by someone else's reset.
- It is a prompt, not a lock. The link's session is a real session either
  way; the screen exists so the person leaves with a password they know.
- A link that has expired or was already used signs nobody in. Supabase sends
  the person back with the reason in the address, and Sign in opens on
  **Reset password** saying so, ready to send a new link. The wording is the
  app's own: the description in the address is never shown, because anyone
  can write a link that carries one. The message is gone once anyone signs
  in.
- The redirect has to be on the project's allow-list (Authentication → URL
  Configuration → Redirect URLs), or Supabase silently sends the link to the
  Site URL instead. Both hosts are on it: the Netlify site, which is the main
  address, and the GitHub Pages fallback.

## Membership checks live outside the API schema

Every row-level policy asks one of two questions: is the caller a member of
this household (`is_household_member`), or an owner of it
(`is_household_owner`). Both are SECURITY DEFINER, because they read
`household_members`, which is itself behind RLS. They used to sit in
`public`, the schema the REST API serves, so any signed-in user could call
them as RPCs. That leaked nothing, since they only answer about the caller,
but a definer function in the API schema is one careless edit from leaking
something, and the security advisor flagged it on every run.

They now live in `private`, which the API does not serve, with an empty
`search_path` and fully qualified names. The move left every policy as it
was: a policy stores the function it calls by identity, not by name, so the
policies followed the functions without being rewritten.

Two function bodies call them by name (`generate_telegram_link_code()` and
the roster role guard), so `public` keeps thin wrappers with the old names.
They run with the caller's rights and only pass the question on.

New policies for writing call `private.is_household_member(...)` and
`private.is_household_owner(...)` directly (those for reading, see "A list is
read with one membership check"); the behaviour tests refuse a
policy that calls a wrapper. `create_household()` and
`generate_telegram_link_code()` stay in `public` on purpose. They are the
RPCs, and the advisor's note on them is expected.

## A guessed date is set or confirmed before it is approved

An SMS or receipt with no date waits in the Inbox dated the day it was sent
(see above). A backlog pasted in one sitting would all land on that day if it
were approved as read.

- **The queue marks each one** "No date", and the summary counts them.
- **Approve opens the editor** for such an entry. The editor approves it once
  a date has been picked, or "Paid on this day" ticked for the one shown.
  "Approve N confident" leaves these entries out. There is no date picker in
  the review pane itself; the editor is one more click per entry.
- **The database refuses it too.** `approve_intake` takes `p_date_confirmed`
  (default false) and refuses a `date_guessed` entry without it, checking its
  own copy of the entry, so a screen showing an older copy, or a bot "yes",
  cannot record a guess. Only the Inbox editor sends it, and only once a date
  was picked or ticked there; bulk approval and the bot never do.
- The entry keeps `date_guessed` and `parsed_date` as the bot wrote them, a
  record of what it guessed. The transaction carries the day that was
  confirmed. A correction sent to the bot that gives the date clears the flag,
  as it already did.
- This guards against an accident, not against a member: any member can
  edit an intake row, the flag included.

## The Netlify site: headers, deep links, and builds only when the site changes

Until `netlify.toml`, the main address served no security headers and had no
fallback for client-side routes, so opening a link such as `/money` directly
got Netlify's 404. Each published production deploy also costs 15 of the free
plan's monthly credits, and in September they ran out: the site stayed on a
10 September build for three weeks while `main` moved on, and only GitHub
Pages showed the current app.

- **The Content-Security-Policy is a `<meta>` tag in the build**
  (`scripts/csp.mjs`, added by `vite.config.js`), not a Netlify header. GitHub
  Pages cannot send headers, so this is the only way both addresses get it,
  and the browser suite serves the same build, so a policy that blocks
  something the app needs fails the suite. Scripts come only from the app
  itself. The app may connect to, and show images from (receipt photos are
  signed Storage URLs), only the Supabase project it was built against, not
  `*.supabase.co`: after an injected script, a wildcard would
  let the page send data to any project, including one made for the purpose.
  `npm run verify:build` fails a build without the tag.
- **What a meta tag cannot carry is a header** in `netlify.toml`:
  `frame-ancestors 'none'` and `X-Frame-Options` (never framed), `nosniff`,
  a referrer policy, a permissions policy and HSTS. GitHub Pages goes without
  these; it is the fallback, not the main address.
- **Every unknown path serves `index.html`** with status 200, as Pages' 404
  copy already did.
- **Netlify builds only when the site changed** (`scripts/netlify-ignore.sh`):
  the files the site is built from, compared with the last commit Netlify
  built. A merge that changes only migrations, Edge Functions, docs or tests
  builds nothing. Any doubt builds. `[skip netlify]` in a commit message still
  skips a build that would otherwise run, for batching site changes into one
  release.
- **The build checks itself**: `npm run build && npm run verify:build`. A
  build without the Supabase variables used to publish a blank app. Now it
  fails, publishes nothing, costs nothing, and the site keeps the last good
  version.

## Who may run an Edge Function

`price-refresh` and `fd-accrual` were deployed with `verify_jwt = true`, which
proves only that a token was issued by this project. The publishable key's
anonymous role and any login passed that too, and both functions then worked
as the service role: one rewrites every fixed deposit, the other spends the
price feed's daily quota and sets every household's rupee rate.

- **`fd-accrual` runs only for the daily job.** Nothing in the app calls it.
- **`price-refresh` runs for the weekday job or a signed-in household
  member**, since Investments has a Refresh button. A user token is checked
  with the Auth server, not only decoded, and then looked up in
  `household_members`. It answers the browser's CORS preflight without
  doing anything, and its replies carry CORS headers. Before, every request
  was treated as a refresh, and no reply carried the headers a browser needs
  before it lets the page read the answer.
- **How the jobs are recognised** changed with the next section: they used to
  send the vault's `service_role_key`, a legacy JWT, and the functions read
  its role from the claims, trusting `verify_jwt` for the signature.
- **Every shared secret is compared in constant time.** `!==` returns at the
  first differing character, so an endpoint anyone can reach would leak the
  secret a character at a time to someone patient enough to time it. The
  comparison walks the whole expected secret whatever is presented. It
  stays synchronous: a first version hashed both values with
  `crypto.subtle`, whose answer arrives from another thread at an
  unpredictable moment, and the handler test of two concurrent deliveries
  of one update began failing about one run in twenty.

## The nightly jobs carry their own secret

The weekday price refresh and the daily fixed-deposit accrual authenticated
with the vault's `service_role_key`, a legacy JWT. Supabase stopped issuing
legacy keys to projects created or restored from 1 November 2025, and lists
deleting them altogether for late 2026. After that, both jobs would fail every
night, here and in any restored project, and nothing would say so except
balances and prices that stop moving.

- **A secret of their own.** The vault holds `scheduler_secret`, 64 random
  hexadecimal characters. Both jobs send it as `X-Rokda-Scheduler-Secret`,
  read from the vault when the job runs (`get_scheduler_secret()`), so
  rotating it needs no reschedule. Both functions read the same value
  through the same function, with the service-role client they already use,
  and compare it with `secretsMatch`. This is the webhook's pattern.
- **One place, so one value.** The secret is not also an Edge Function
  environment variable. Two copies of one secret can disagree, and the jobs
  then fail every night while each copy looks right.
- **Fails closed.** An unset secret, one shorter than 32 characters, or a
  lookup that fails refuses every scheduled call. An empty header, which is
  what a job sends while the secret is unset, matches nothing. A request
  without the header costs no database lookup.
- **`verify_jwt = false` for both.** The jobs send no JWT, so the gateway
  must not ask for one. Nothing trusts an unverified token instead: the
  functions no longer read claims at all, and `price-refresh` sends a
  member's token to the Auth server, which checks its signature. A request
  that carries the scheduler header is judged on that alone, so a wrong
  secret is refused even beside a valid login.
- **Nobody signed in can read it.** `get_scheduler_secret()` is executable by
  the service role and the database owner only, with an empty `search_path`.
- **The owner makes the value**, in the SQL Editor, from
  `gen_random_uuid()` inside the database, so it never appears in this
  repository, a chat or a terminal. The steps are in
  `docs/backup-restore.md` §5 (a restored project) and the pull request
  that introduced this (production).
- **Deploy checks know the difference between a change and drift.**
  `verify:functions` treats `verify_jwt` disagreeing with `config.toml` as
  drift, which always blocks. A commit that changes `verify_jwt` differs
  from production until it deploys, as a source change does, so the check
  now reads `config.toml` at the base too (main for a branch, the previous
  commit on main). When production still has the base's value, the
  difference is that commit's change: advisory on a branch, waited for on
  main.
- **Still open.** The functions' own database client uses
  `SUPABASE_SERVICE_ROLE_KEY`, which the platform injects. Whether that keeps
  working when legacy keys are deleted is the platform's to settle, and is
  not changed here.

## The bot asks before it changes a balance or a goal

The bot used to write an account balance or a goal contribution the moment
the model read one from a message. One misread figure changed net worth, and
the figure it replaced survived only in the chat. Expenses never had this
problem: they wait in the Inbox, or for a "yes".

- **A proposal, then a yes.** The bot saves what it read (`bot_proposals`)
  and replies with the change: "Bank: AED 9,000.00 → AED 10,000.00", or
  "Record AED 500.00 toward House, dated …". Nothing is written until the
  sender answers that message: "yes" or 👍 saves it, "no" drops it. A bare
  "yes" counts when it is the only thing waiting from the last 20 minutes;
  with an expense or a second proposal also waiting, the bot asks which one
  is meant instead of guessing. A proposal lapses after a day. A figure the
  model read as negative keeps its minus sign in the question, and a card
  or loan stored as negative reads "in credit" rather than "owed", so a
  sign misread cannot look like no change. The bot sets cards and loans
  only as an amount owed; a card in credit is set in the app.
- **Saved once, in one transaction** (`apply_bot_proposal()`, service role
  only). A second "yes" changes nothing more: as a reply to the question at
  any time, or bare within five minutes, it repeats what was saved, so a
  "yes" Telegram delivers twice is not taken for a new message. A 👍 on a
  question already answered changes nothing and says nothing. A bare "no"
  names what it dropped, and counts only when nothing else waits for an
  answer.
- **The question and the saved change match.** A proposal whose question
  did not reach the member is deleted, and Telegram delivers the message
  again; the retry proposes what it reads then, which may differ. A
  question whose message id could not be recorded is withdrawn before the
  retry asks again, so an answer cannot land on a question that no longer
  says what will be saved. A redelivered message never makes a second
  proposal: one already asked about is left alone, and one never asked
  about takes the new reading before it is asked. The one gap is the bot
  stopping between sending a question and recording it; the retry then asks
  again, and the reply to the first question is refused as one the bot no
  longer tracks.
- **Only over the figure the member saw.** Each balance is set only if it
  still holds the figure shown in the question. If someone changed it in the
  app in between, that line is left alone and the reply says what the app
  shows now.
- **Every balance change is kept** (`account_balance_events`), written by a
  trigger on `accounts`, so the app, the debt editor and the bot all record
  one: the old and new figures, the source (app, bot or system) and the
  member. Members can read their household's history; nothing can write or
  edit it through the API. Fixed deposits are left out, because their
  balance is recomputed every day rather than entered.
- Goal contributions confirmed this way keep the Telegram message as their
  delivery key, so a message the bot recorded directly before this change is
  not recorded a second time.

## What came over from the older finance app

Rokda replaced an older household finance app whose design notes set out rules
for money data. Before that app is retired, each rule was checked against
Rokda. Most were already here: a missing rate is unknown, never 1:1; the
household's day is Dubai's; amounts are stored in AED when they are saved,
and saving one without a rate is refused (the app's editor, and
`approve_intake` for the bot); membership is the only authorization; delivered
messages have one effect; the bot asks before it changes a balance or a goal.

Four rules were missing and are adopted in the sections below: a holding's
cost comes from its units, a price is as old as its quote, a month closes on
complete totals, and a savings rate needs income.

Not adopted, deliberately:

- **Soft-deleted transactions.** Rokda records every edit in
  `transaction_edits`, and an account with history cannot be deleted.
- **Typed transfers and category splits.** Wanted, and already their own
  backlog items (SHR-234, SHR-233), not something to copy wholesale.
- **A daily, server-captured net-worth close with publication policies.**
  Built for an automated daily series. Rokda closes a month, by a person; the
  rule that matters, no partial totals in history, is kept below.
- **An immutable audit log for every action, an economic-party model and
  category system codes.** Sized for many people and many households. Rokda is
  one household, and `transaction_edits` and `account_balance_events` keep the
  history that matters to it.

## A holding's cost is its units at their average price

A holding's cost was a fixed AED figure, typed in or worked out at the rupee
rate of the day it was entered, while its value follows today's rate. The gain
on a rupee holding therefore mixed share performance with however far the rate
had moved since.

- **With units and an average price, the cost is worked out, not entered**
  (`holdings_derive_cost`): units × average price in the holding's own
  currency, converted the way its value is. AED as is, USD at the peg, INR at
  the household's current rate. The editor shows "Units × avg price" instead
  of a box the save would overwrite.
- **Rupee holdings follow the rate** (`holdings_follow_inr_rate`), as rupee
  accounts do: when the rate changes, their cost and their value from the last
  price move with it. That is not a reprice, so `priced_at` and the value
  history stay as they are.
- **No rate, no cost.** If the rupee rate is cleared, a rupee holding's cost is
  unknown and its gain is not shown. The value keeps its last figure.
- **Without units, or in a currency Rokda does not convert**, the cost is what
  a person entered, as before.
- The gain shown is now in today's dirhams: what the holdings are worth less
  what they cost, both at today's rate. Currency movement is not counted as
  gain or loss.

## A price is as old as its quote

`priced_at` is how old a holding's value is, and staleness is measured against
it. The price feed used to set it to the moment it ran, so a price the exchange
quoted days earlier (a suspended share, a fund whose NAV had not been
published) looked fresh.

- **The feed writes the provider's quote time into `priced_at`**: the last
  trade time from Yahoo and Twelve Data, CoinGecko's update time, and for a
  fund the NAV's date at the Indian market close.
- **A quote with no usable time leaves `priced_at` where it was.** The price is
  still stored, and the holding keeps ageing rather than looking new. A time
  more than an hour in the future is treated as unusable.
- **When the feed ran is kept separately** in `price_fetched_at`, which is what
  Investments shows as when prices were last refreshed. Only that:
  `last_refreshed` also moves when a value is typed by hand, which showed as a
  refresh that never happened (SHR-479).

## A month closes on complete totals

A closed month is compared against for years. Closing one used to start from
today's totals even when they left something out: an account with no AED value,
or a holding never valued. Confirming those as they stood stored a partial
balance sheet as history.

- **A total with a gap is not offered.** The review names what is missing and
  leaves the figures empty. The month stays open until the gaps are fixed, or
  someone types what it actually closed at.
- **A missing figure is refused, not stored as zero** (`closeRowFor`).
- An account whose balance is unconfirmed is still counted, as zero, and says
  so. That is a figure someone can confirm, not a missing conversion.

## A savings rate needs income

A savings rate is what was kept out of what came in. With nothing coming in, it
is unknown, not 0% and not a large negative percentage. The period figures
already said so; the cash-flow chart's monthly figure now agrees, so no column
shows a rate the headline refuses. Amounts are already in AED when saved, so a
missing exchange rate cannot reach the rate.

## Autopay bills are confirmed, not entered

A bill on autopay, such as a loan instalment taken from a bank account every
month, leaves the account on its own. Nobody types it in, so Rokda waited for an
entry that never came, and the missed-bill nudge, three days late and once only,
asked about a payment that had most likely gone through.

- **The bot asks on the due date** (the daily check, 09:00 Dubai), and every
  morning after, until someone answers or the next due date arrives: "Has it
  been deducted from the account?". It applies to an outgoing bill marked
  autopay that names the account it leaves from. Everyone the bill belongs to
  is asked; the first answer settles it for both.
- **Answers are read generously, and only as whole messages**
  (`applib/autopay.js`): "yes", "paid", "deducted", "done", "it's paid",
  "already paid", "EMI deducted", 👍, ✅ or 👌 record it; "not yet", "no",
  "pending" or 👎 mean ask again tomorrow. Anything with another word in it
  ("paid 40 for lunch") is not an answer, and goes on to be an ordinary
  message. A "not" anywhere makes it "not yet", which is the safe direction:
  a missed confirmation costs another question tomorrow, a wrong one records
  a payment that did not happen.
- **Any of the messages counts.** A reply to, or a reaction on, the first
  question or any morning's reminder, or a bare answer at any time that day,
  as long as nothing else is waiting for an answer. "paid 2,050" records the
  amount given.
- **Recorded once** (`apply_bot_proposal`): one expense on the bill's account
  and category, dated its due date. A second "yes", another member's answer,
  or the bill already logged another way (a pasted bank SMS, the app) records
  nothing more. The bot stops asking as soon as it sees the payment in Rokda,
  however it got there.
- These bills are no longer nudged once, three days late; Needs attention says
  the debit is waiting for its confirmation rather than that it has not
  posted.

## Needs attention shows the most pressing first

Overview listed every open item, and with several holdings or accounts to
look at the list pushed the rest of the page out of sight. It now shows the
four most pressing, with a payment due ahead of a warning and a warning ahead
of something stale, and "Show all N" opens the rest. The count beside the
heading is still the whole number.

## A statement is reconciled, and Rokda records it

Card statements are where Rokda's record of spending is checked against the
bank's: missing entries added, doubles removed, the balance corrected. That
check happened when someone remembered it, and nothing recorded whether it had.

- **One record per card per statement** (`statement_reconciliations`): the
  period it covers, its due date, the statement's own figures when someone
  records them, and a status. *Waiting* until someone checks it; then
  *confirmed* (a member says it is done), *reconciled* (checked line by line
  and the figures agree) or *mismatch* (checked, and they do not).
- **The bot asks from the day after a statement closes**, every morning, until
  it is no longer waiting or the next statement closes. (Since November 2026
  it asks once and reminds once: see "What the feature review changed".) Not on the closing day
  itself: its last day's spending can still post. "done", "reconciled",
  "checked" or a 👍 settle it; "not yet", or "sent" without "checked", asks
  again tomorrow (see "A statement answer belongs to the chat it was asked
  in"). A reply or a
  reaction to any of its questions counts. A bare "done" counts only when
  exactly one statement is waiting and no other question is, and a bare
  "yes" never does: that belongs to the expense and balance questions.
- **The record is the state.** No bot proposal: nothing is applied on a
  "done" except marking the statement, so the question's messages are kept on
  the statement's own row. Members can mark one done from Wealth ->
  Statements too. Nobody can delete one.
- A statement covers the day after the previous close through the closing
  day, as the banks print it ("29 Mar to 28 Apr"), and is due on the first due
  day on or after it closes, so a card paid in full on its statement day is
  due that same day.
- On by default, switched off in Settings -> Telegram like every other nudge.

## The bot categorises from the household's own history

The bot already preferred how the household had categorised a merchant before
over the model's guess, but it read only the latest 200 transactions, and
statement names never matched what people type: "EPPCO SITE 1077" against
"eppco", "NOON MINUTES LLC DUBAI ARE" against "noon minutes". The rules in
Settings -> Categories & rules were used by the Inbox only.

- **A rule wins**, because someone wrote it on purpose. Then the category
  used most for the same merchant across all of history, the most recent on a
  tie (`merchant_category_counts()`, grouped in the database and callable by
  the bot only). Only then the model's guess.
- **Names are compared without what statements add** (`applib/merchants.js`):
  store numbers, the city and country, the legal form, a payment processor's
  prefix. Whole words only, and still one-directional: a shortened name
  inherits from a fuller one, but a brand never inherits from its own
  sub-service ("Careem" is a ride, "Careem Food" is not).
- **What couldn't be read is not "none"** (SHR-461). A failed page of the
  history was taken for the end of it, and rules that couldn't be read for no
  rules, so a merchant the household knows was offered for Record under the
  model's guess. The category is now left empty, in a new entry or a corrected
  one: the bot asks "Which category?", and a list's entry waits in the Inbox.
  A rule that matches still files its merchant when only the history failed,
  since a rule wins anyway. Considered, not done: keeping the guess with a
  line saying so, which is easy to tap past.

## A screen reads every row, a page at a time

The Supabase API returns at most 1,000 rows per request and says nothing when
it stops there. Screens read whole tables, so a household past 1,000
transactions would have lost its oldest spending from Budget and Insights, and
past 1,000 days of holding prices, its newest. Every source the screens load
is now read a page at a time until a short page comes back
(`src/lib/pagedRead.js`), each query ending in a unique column so the pages
cannot overlap or skip a row. A failed page fails the read; it is never shown
as a shorter list.

## The bot says when an expense is not recorded

"du wifi paid today using marriot card 200" went to the Inbox: the parser
named no merchant, and without one the bot does not offer its quick "yes".
Its reply, "Got it — check the Inbox to review", read as if the payment had
been recorded, so it was sent again.

- **The parser is told what a merchant is**: whoever was paid, named even in
  passing and in lower case ("du" in "du wifi paid"). When nobody is named it
  gives a short description of what was paid for ("Flight ticket"), so a
  typed payment is not held back for want of a name.
- **A single expense that is not recorded says so** (`inboxReason`): "Not
  recorded yet: I couldn't tell who was paid, so it's in the Inbox", naming
  what was missing (the amount, who was paid, the card or account, the
  category, an AED amount), or that it looks like one already recorded.

## The bot tries again when the assistant is busy

"What's our net worth?" was filed in the Inbox. The AI service answered "too
many requests" to both the call that tells a question from an expense and the
call that reads an expense. The bot keeps any message it cannot route, so an
expense is never lost, and replied "Got it — check the Inbox to review", as
if it had understood (SHR-373).

- **One more try.** A 429 or 5xx from the AI service is tried once more after
  a second, for routing and for reading. Both attempts are logged in
  `telegram_call_log`, so the failure still shows.
- **Then it says so.** If routing still fails and nothing could be read, the
  message stays in the Inbox and the reply is "I couldn't read that just now,
  so it's saved in the Inbox. If it was a question, ask again in a minute."
  An expense read while routing was busy gets its ordinary reply.

## The bot reads every row, and says when it cannot

The screens were made to read past 1,000 rows (above); the bot was not. It
read each source in one request, so with more than 1,000 transactions its
monthly total, budget alerts and unusual-spend check summed whichever 1,000
came back first, often none of this month's, and its portfolio change read
part of the price history. A failed read came back as no rows, so a database
hiccup was stated as "AED 0 spent" or a net worth with nothing in it.

- **Only the window a figure needs, a page at a time.** A month's total reads
  that month; a category's spend, the months its periods cover; the unusual
  spend check, this month and the six before it. Each is filtered by the
  database and read in pages in a stable order (`applib/pagedRead.js`, the same
  helper as the screens). Accounts, holdings, categories and bills are paged
  too, so nothing depends on them staying small.
- **"Was it paid?" is asked as "is there one".** The daily missed-bill and
  autopay checks used to read a bill's window and look for the payment in
  what came back, which was only the first page. They now ask the database
  whether a record within 20% of the amount exists in the window, so the
  answer doesn't depend on how many other records the window holds (QA,
  17 October).
- **A figure read in part is not stated.** A failed read stops the answer:
  the bot says it could not read the figures and asks to be asked again, and
  does not hand the model anything to phrase. The brief and the monthly
  review keep what they could read and say "couldn't be read just now" on
  the line they could not. Budget alerts, unusual spending and the "did you
  pay this?" nudge skip a household or category whose figures failed, and the
  next morning's run tries again.
- A duplicate check that cannot read leaves the entry in the Inbox rather
  than offering a quick "yes".

## A statement answer belongs to the chat it was asked in

The bot kept only the message ids of its statement questions, and took a reply
or a reaction to any message with one of those ids as an answer. Telegram
numbers messages per chat, so each member's chat has its own message 42: a
"yes" to an expense question in one chat could settle a statement asked about
in the other. A refused write was still answered "marked as reconciled", and
"sent to Claude" ended the reminders before anything had been checked.

- **Each question is kept with its chat and member** (`asked_prompts`). A
  reply or a reaction is an answer only in the chat the question was sent to.
  A bare "done" counts only for statements this member was asked about.
  `asked_message_ids` is no longer used; it is left in place rather than
  dropped. *(Dropped since: "Retired columns and indexes go".)* Questions asked before the change are not matched to a chat, so a
  reply to one of those is not taken as an answer; the next morning's
  question is.
- **A question counts once it is tied to its statement.** The daily run saves
  each question's chat and message on the statement after sending it. If that
  save fails (after one retry), or the statement stopped waiting in the
  meantime, the question is deleted from the chat rather than left where
  "done" would settle nothing, and the next morning asks again (QA,
  17 October).
- **Sent is not checked.** "Sent", "uploaded" or "shared" keeps the statement
  waiting: the bot thanks the member and asks again the next morning until
  someone says it is done. "Sent and checked" is done; "sent, not checked" is
  not yet.
- **Thanked only for what was saved.** The bot replies that a statement is
  done only once the write has gone through. If it was refused, the bot says
  so and the statement stays waiting. If someone settled it first, the bot
  says what it is now: done, reconciled, or checked and not matching. A
  member's "done" is recorded as *confirmed*, and the reply says "marked as
  done", not "reconciled": reconciled means the figures were compared.
- If the bot cannot read which statement a message answers, it says so and
  changes nothing, rather than treating the message as something else.

## A statement is compared to the cent

Wealth -> Statements showed Rokda's figure and the statement's with the
whole-number magnitude formatter used for budget bars. A net refund of 50.49
read "50", and totals of 100.01 and 100.02 both read "100" beside a "doesn't
match". A statement marked as not matching had no action at all, and one
marked done by mistake could not be opened again.

- **Signed, to the cent, in AED.** Figures keep their sign (a net refund is
  −50.49) and two decimals, labelled AED, which is how Rokda stores them,
  whatever the display currency. The difference is said in words: "Rokda is
  AED 0.01 lower". Showing a statement in its own currency waits on
  amounts in their own currency (SHR-321).
- **The comparison is spending in the period.** Rokda does not keep a card's
  balance on each day, only the one someone last entered, so it cannot say
  what the card owed at the close. A closing balance recorded from the
  statement is shown as the statement's, not compared.
- **A statement's transactions are listed on its row,** with each line signed
  as the statement prints it (a purchase positive, a refund negative), so a
  difference can be found without leaving the screen.
- **A mismatch is resolved, and anything done can be reopened.** "Resolve…"
  and "Reopen…" ask for an optional reason, kept as the statement's note.
  Resolving records who did it and when, as "Mark done" does; reopening sets
  it waiting again, and the bot asks about it the next morning if it is still
  the card's latest statement. Only the latest reason is kept, not a history.
- A write that changed nothing (the statement changed elsewhere) says so
  rather than reloading as if it had worked.

## updated_at is kept by the database

Fifteen tables have an `updated_at` column, and only `accounts` kept it
(`compute_account_derived_fields`). Elsewhere it moved only when a screen
remembered to send it. The transaction editor never did, so an edited
transaction kept its creation time, and the bot and intake approval never
set it either (SHR-307).

- **Every direct edit sets it** (`touch_updated_at()`, a trigger on each of
  those tables): whatever the client sends, the database's clock decides.
- **A re-valuation is not an edit.** A row changed from inside another
  trigger, such as a rupee bill or holding following the rate, keeps the
  time it had. That is the rule `accounts` already followed.
- Holdings now move it on a price refresh too. Nothing reads it for
  freshness: `priced_at` and `price_fetched_at` say how old a price is.
- A transaction's edit and its history rows (`transaction_edits`) are still
  two writes. The editor says so if the second fails. Making them one write
  is a server function, left for when history needs to be trusted as complete.

The editor's history also compares the signed amount it saves. A refund is
stored positive, but the history diffed it as negative, so saving an
untouched refund recorded "+75 → −75". A change of type (a refund turned into
income) is recorded too, since its amount and sign can stay the same.

## The browser checks run in CI

*Superseded in part by "Desktop first; phones tested later" (8 Nov 2026): CI
runs the desktop viewport only, and the phone one runs with
`PLAYWRIGHT_PHONE=1`.*

The Playwright suite (`e2e/`) renders every route and tabbed view on a
desktop and a phone viewport against a stubbed Supabase. It checks for
console errors, raw values such as "NaN" in the page, and sideways scrolling,
plus focus, theme, the Content-Security-Policy and the receipt viewer. It was
only ever run by hand. It now runs on every push and pull request (the
`browser` job), and keeps its screenshots for a week, with one of the page as
it was when a test failed. The repository is public, so anyone can download
them: the browser tests show made-up data only. In CI a failing test is
retried once and reported as flaky if the retry passes; locally there is no
retry.

## Every foreign key has a covering index

The advisor flagged four foreign keys added since the last re-audit, each
`(household_id, member or account)` with no index leading on those columns:
`categories` owner, `household_notes` author, and a statement's account and
closer. Each now has one. Removing a member or an account no longer scans the
whole table to find what to null out or cascade.

A behaviour test now fails on any public foreign key without a non-partial
index whose leading columns are its own, so the next table cannot wait for
the advisor to be noticed. The advisor's "unused index" findings are still
left alone, for the reason given in the SHR-149 re-audit: the tables are too
young and too small for usage statistics to mean anything.

## A month that has not closed says so

Months close by hand, on purpose ("A month closes on complete totals"), and
nothing reminded anyone to do it. Production had no closed month at all, so
Net Worth had no history and never would have from waiting.

Needs attention now lists the month that just ended until it is closed
("September 2026 hasn't been closed"), and opens Wealth, where Net Worth
closes it. It is a warning, after anything due: a payment matters more than
history. Only the newest completed month is asked about. An older month left
open stays open, because asking for a backlog of closes on balances that have
since changed would only invite figures nobody can vouch for. A household with
no open accounts has nothing to close and is not asked.

## The browser checks fail a read and a save

The browser checks only ever saw data that loaded and writes that succeeded,
so nothing showed what a person sees when either fails. The stub can now fail
any table's reads or writes the way PostgREST does, and the checks cover a
failed read on Overview, Wealth and Planning, and a failed save on Statements
and in the transaction editor: each must name what failed, offer "Try again"
or keep the editor open, and never show the empty or saved state in its
place.

Running them found two gaps, both fixed:

- Five sources had no name to fail with, so a failed statements read said
  "Couldn't load statementReconciliations." Every source a screen loads now
  has one, and a unit test fails on a new source without a label.
- Planning's sources were still read in one request each. "A screen reads
  every row, a page at a time" said every source was paged; Planning's now
  are, so goal contributions past 1,000 cannot drop off unseen.

## A backup is recorded, and an old one says so

The household's data has one copy unless someone exports it
(`docs/backup-restore.md`), and the record of when that last happened was a
table in that document, where nobody would notice it going stale (SHR-238).

- **Each export and restore drill is recorded in the app**
  (`backup_records`): what was done, the day, whether it passed, and a note.
  Settings → Backups shows the latest of each and the history. The member who
  recorded it is set by the database, not taken from the client. A record is
  never edited or deleted: a mistake is corrected by recording again.
- **Needs attention says when one is late or failed.** An export is due every
  35 days. With none recorded, or the last passing one older than that, it
  says so; if the newest export failed, it says that, whatever passed before.
  A household with no open accounts is not asked.
- **This is what someone says they did, not a check the app ran.** The export
  itself is still by hand. Automating it, to storage outside this Supabase
  account, needs somewhere to put it and credentials for it, which is a
  decision of its own (SHR-238, item 1).

## Signing in takes a password and a code

Rokda signed in with a password alone. The household's financial records now
need a second factor, as the older finance app required (SHR-312).

- **A code from an authenticator app**, through Supabase Auth's TOTP factors.
  After the password, a member with an authenticator enters its 6-digit code.
  A member without one is shown a QR code (and the key, for an app that
  cannot scan) and confirms it with its first code. An attempt left
  unconfirmed is removed before a new one is offered.
- **Nothing of the household renders until the session has passed** (aal2).
  The gate is the first thing `App` checks, so no screen, and none of the data
  hooks behind them, makes a single read before it. The browser checks
  assert that a password-only session makes no request to the data API at
  all. It comes before a reset link's new password too: Supabase refuses to
  change the password of a member with an authenticator until they have
  entered its code.
- **The database holds the same rule.** Every household policy calls
  `private.is_household_member()`, `private.is_household_owner()` or
  `private.my_household_ids()`, and each requires `private.mfa_satisfied()`:
  the session is aal2. So a password alone reads and writes nothing through
  the API either, including a member's own roster row. A member with no authenticator yet was let through at first, so
  nobody was locked out before adding one; the QA re-review (17 October)
  showed that left a new login, or one whose factor had been reset, open to a
  password alone. Nobody needed it: adding an authenticator goes through
  Supabase Auth, which reads no household table, and the app has every member
  add one before it shows anything (`20261017100000_code_always_and_owner_removal`).
- **The check is asked of the server.** Whether a code is needed comes from
  the session's own token and the user as the server has them now, not from a
  copy cached in the tab, so an authenticator the owner has removed is not
  still demanded. If the check fails, nothing is shown and the screen offers
  "Try again".
- **A lost phone:** the owner opens the Supabase dashboard, Authentication →
  Users, opens the member, and deletes their MFA factor. (Or, in the SQL
  editor: `delete from auth.mfa_factors where user_id = '<their user id>';`.)
  The member signs in with their password and adds a new authenticator. Losing
  the owner's own phone needs someone with dashboard access, so keep the key
  shown at setup somewhere safe, or add the same key to a second device.

## The same money reads the same on every screen

A product review (15 October) found views of the same records disagreeing. Each
consumer now uses the arithmetic Overview and Budget already used.

- **Activity's calendar** adds up a day the way the list's summary line adds
  up the whole list (`src/lib/activity.js`): the selected person's share, and
  refunds netted against spend. A shared expense of 100 and a shared refund of
  20 used to read, under Me, as 100 spent and 20 earned on the calendar and 40
  out, nothing in, above it. Both now say 40 spent. A day whose refunds
  outweigh its purchases shows the money back, not income.
- **Posted / Scheduled / All on Activity**, Posted by default. Its totals
  counted records dated next week, which no other screen does; the line says
  how many scheduled records it left out and switches to All on a tap.
- **A person's share is shown, not only used.** Under Me or the partner's
  name, totals counted half of each shared record while rows showed the whole
  amount. Rows show the share, with the whole under it ("half of …"); the
  summary says shared records count half. (Worded as Activity shows it,
  SHR-424; Overview's Recent does the same.)
- **Top merchants follows the month Insights shows**, counts posted records
  only, and is net of refunds: the same basis as the category figures beside
  it. It ranked all of history, so changing the month changed nothing.
- **Overview converts every figure** to the display currency, as Forecast
  already did, at the rate it shows. Picking USD converted the net worth and
  left income, spend and the chart in AED, so a dirham figure read as dollars.
- **Money, Plan, Goals and Debt payoff stay in AED** and say so when another
  display currency is picked. They show what was recorded or entered in AED,
  and converting past spending properly needs each day's rate, which waits on
  rate history (SHR-321). Overview's conversion uses today's rate for past
  months, as net worth's history already does.

## Links keep their context

The product review (15 October) found summaries linking to a screen's first
tab, or to all of a category's history for a monthly figure. Every tab, and
Activity's filters, now live in the address.

- **Tabs are in the URL** (`/money?tab=recurring`, `/wealth?tab=accounts`)
  on Money, Wealth, Planning and Settings. A link opens the tab it means, and
  Back returns to the tab you came from. Settings used to read its tab from
  navigation state, which a reload lost.
- **Activity's filters are in the URL**: category, date range, search, needs
  review, which dates count, and list or calendar. Back, reload and a
  bookmark land on the same list, and the list keeps its filters around an
  edit. Typing a search replaces the history entry rather than adding one per
  letter.
- **Each summary opens its own records.** Insights' categories, cards and
  merchants open the month on screen. A budget's editor has "See the records"
  for its month and category. Overview's period and chart bars open their
  dates. Needs attention opens what resolves each item: Recurring for a bill
  that hasn't posted, the month's category records for one running high,
  Accounts for a card or an unset balance, Investments for a stale price,
  Backups for a backup.
- **The person and currency are not in the link.** They are the sidebar's
  and already apply on every screen, so a link made under Me opens under Me.
  The monthly review is the exception: it counts the whole household, so its
  links say `who=both` (see "Context survives Back, reload and a save").
- **A category includes its subcategories** in Activity, as Budget rolls them
  up, so a group's budget opens all of the records it counts.
- **A date range has no picker yet.** A link sets it and a chip clears it.
  Choosing dates by hand belongs with the Activity filter layout, which is
  still to be decided.

## Open pages stay fresh

Pages read the household's records when opened and after their own saves, so
an expense the bot logged, or the other member's edit, stayed invisible on an
open page until a reload by hand (product review, 15 October).

- **Read again on return.** When the tab comes back into view, or the browser
  comes back online, a page reads again if what it shows is more than a
  minute old (`src/lib/useSources.js`).
- **Read again every five minutes while in view**, so an open page is never
  more than about five minutes behind. A hidden tab doesn't poll. Since
  December this is the safety net: a change is shown as it happens ("An open
  page hears of a change").
- **"Loaded 14:32 · Refresh"** at the top of every page says when the page
  last read, and reads again on request. It is the page's read time only: a
  balance keeps its "as of" date and a price its "priced" date, and reading
  again changes neither.
- **Only the first load shows the skeleton.** Every later read, including the
  one after a save, keeps the figures on screen and swaps them when the new
  ones arrive, so an open editor and what has been typed into it are left
  alone. If two reads overlap, only the newer one lands.
- A failed read still keeps what was last shown and says which source failed
  (QA-10), so a refresh that fails never blanks a page.

## Activity's filters

Activity lacked the controls needed to explain a particular total (product
review, 15 October). The layout decisions, made on the household's behalf:

- **One date select, with presets**: All dates, This month, Last month, Last
  90 days, This year, and Custom dates, which shows two date fields. A range
  set by a link that isn't a preset shows by name ("August 2026") in the same
  select. This replaces the chip from "Links keep their context". All dates
  stays the default, so nothing disappears from the list unasked.
- **Two rows.** Search, dates, list or calendar, and Add sit on the first.
  Category, account, type (expenses, income, refunds), Posted / Scheduled /
  All, Needs review and sort sit on the second. On a phone the second row
  folds behind "Filters (n)", which counts the filters set. It starts open
  when a link arrives with one of them set. "Clear filters" resets all of them
  but keeps the view and the sort.
- **The summary splits net spend**: "Net spend AED 40 (purchases 50 less
  refunds 10) · Income AED 0", and names the date range when there is one.
  Gross purchases and net spend are both real figures; the line shows how one
  becomes the other rather than choosing.
- **200 rows at a time**, with "Show 200 more". The totals always cover every
  matching record, not just the rows on screen. A new set of filters starts
  again from the first 200.
- **Dates carry the year** once they aren't this year's. Rows read the stored
  day as a local calendar day, as everything else does (QA-06), instead of
  parsing it as UTC.
- **Not done here:** an amount range and a merchant filter separate from
  search. Search already matches merchant, note and amount; neither seemed
  worth another control yet.

## The dashboard leads with the month and what needs doing

Net worth led Overview and data quality took a screen's height, while the
month's money and the action list came lower (product review, 15 October). The
layout decisions, made on the household's behalf:

- **Order**: the period's figures; the cash-flow chart beside Needs
  attention; the next 30 days; net worth; data quality; categories, recent
  activity and accounts. Net worth is smaller and still says which balances
  it rests on.
- **Each figure against the same days of the period before**: month to date
  on the 15th against the 1st to the 15th of last month, never against a
  whole month. Money moves are shown as a difference in the display currency
  ("▲ 6,855"), not a percentage, because against a month's first quiet days
  an ordinary week reads as +2,000%. The savings rate moves in points.
- **Names say what is counted**: "Net spend" (after refunds) for "Spend", and
  "Income less spending" for "Saved". The headline "On pace to save 60%" read
  as a forecast; it now says "Saved 60% of income so far this month".
- **The chart says what it shows.** Its title names the grouping, since the
  period toggle switches it between months, quarters and years while the
  figures above stay period to date. It shows the figure at the top of its
  scale, marks the running period "so far" and draws it lighter, and a
  period with no records says "no records" instead of drawing nothing, which
  read as a verified zero.
- **Data quality is one line** ("2 of 4 checks need a look") that opens to
  the four checks.
- **Not done:** a cumulative-spend-against-budget view, and a separate net
  cash flow plot. Budget already shows the month against its plan; both can
  follow if the simpler chart proves too little.

## Transfers are neither income nor spending

Moving money between the household's own accounts (paying the card from the
current account, putting money into savings) was recorded as an expense on
one side and income on the other, so it inflated both, and the savings rate
with them (product review, 15 October; SHR-234).

- **A transfer is its own kind**: two transactions, money out of one account
  (negative) and the same money into another (positive), joined by a row in
  `transaction_links`. `transactionKind.js` (and the bot's copy) counts
  neither side as income or spending, so every total that goes through it
  (Overview, Budget, Insights, Activity, the calendar, Forecast, the bot)
  leaves transfers out. Activity says how many it left out.
- **The database keeps the pair whole.** A transfer row always has exactly one
  other side, on a different account, the other way, for the same amount to
  the cent, in the same household. The checks run at commit, so any write path
  (the app, the bot, the SQL editor) that would leave half a transfer, or two
  sides that disagree, is refused. The app writes through functions that
  change both sides at once: `record_transfer`, `update_transfer`,
  `unlink_transfer`, `delete_transfer` and `link_transfer`.
- **Same amount, or it isn't a transfer.** A fee or an exchange difference is
  real money gone, so it is recorded as its own expense rather than hidden as
  a gap between the two sides.
- **Existing records can be joined.** Opening an expense or income whose other
  side is already in the ledger (the same amount the other way on another
  account, within four days) offers "Make these one transfer". Each side keeps
  its date, account, merchant and note; only its type changes, and the change
  is in its edit history. Unlinking reverses it: an expense on the first
  account and income on the second.
- **Editing a transfer edits both sides**: the amount, the day and the note
  are the transfer's. Its accounts stay put; to move one side, unlink it.
  Deleting a transfer deletes both sides.
- **A transfer has no category.** It is neither income nor spending, and it is
  left out of the categorisation figure in data quality.
- **Not yet:** a refund linked to the purchase it reverses, remembering a
  confirmed duplicate (both use `transaction_links`, SHR-234), turning a
  single record into a transfer whose other side was never recorded, and
  transfers from the bot.

## A transaction can be split across categories

A supermarket receipt of 400 groceries and 100 household goods had to be filed
under one of them, so one category read 100 too high and the other 100 too low
in Budget, Insights, Overview's categories and the "running high" check
(SHR-233).

- **One record, several lines.** A split keeps the one transaction (the money
  that left the account, as the bank shows it) and adds lines in
  `transaction_splits`: a category and an amount each, signed like the record.
  The record itself then has no category.
- **The database keeps the lines honest.** A split record has at least two
  lines, one per category, each the same direction as the record, adding up to
  its amount to the cent. A transfer is never split. A record that isn't split
  has no lines. The checks run at commit. `split_transaction` sets the lines
  and, when given, the new total in one call; `unsplit_transaction` goes back
  to one category. Both write the change to the edit history.
- **Every total by category goes through one helper**, `categoryParts` in
  `lib/splits.js` (and the bot's copy). An ordinary record is one part; a
  split record is one part per line. Budget, Insights and its evidence,
  Overview's categories, Forecast's spending by category, the "running high"
  check, the household share and the bot all count the lines. Totals that
  aren't by category (income, net spend, the savings rate) are unchanged: the
  lines add up to the record.
- **Whose spending.** The Me / Partner view still follows the record's owner,
  as before. In the household share, each line's category decides whose
  responsibility it is, so one receipt can be partly shared and partly one
  person's own.
- **Activity** shows a split record once, at its full amount, with its
  categories ("Groceries + Household"). Narrowed to one category, it shows the
  line in that category under the amount, and the summary and calendar count
  only that line.
- **In AED.** Lines are entered in AED, the currency the record is stored in,
  so they can be checked against it to the cent.
- **Not here:** a refund against a split purchase takes one category of its
  own; netting it line by line belongs with refund linking (SHR-234).

## A month is reviewed, then closed

Closing a month was one button under Wealth → Net Worth, and nothing asked
whether the month's records were right before its totals went into history.
Money → Review is the list of what to settle first, in the order it is worth
doing.

- **Worked out, not ticked.** Each check is computed from what is recorded:
  flagged records in the month, records with no category (a transfer has none
  to give, and a split record's are its lines), card statements that closed in
  the month and aren't settled, open accounts whose balance nobody has
  confirmed since the month ended, and whether the month is closed. Fixing
  something anywhere ticks its check off, so nothing extra is stored and no
  migration was needed. The close is the one recorded act, and it is what
  marks the month reviewed.
- **The order is the work's order.** Records first, then statements, then
  balances, then the close, because the close records the balances and the
  balances should be right first. Once a month is closed it no longer asks
  about balances.
- **Suggestions never hold a month up.** Pairs that look like one transfer
  recorded as two (the same amount out of one account and into another within
  a few days) are listed with "Make one transfer", but two records can match
  by chance and there is nowhere to record "not a transfer", so they aren't
  counted in "N of M done" and get no tick. The same goes for an earlier month
  that was never closed: a close records today's totals as the month just
  ended's, so it can't be closed now, and the review says so rather than
  asking for it.
- **The whole household.** A month closes for the household, so the review
  counts both people's records whoever is selected in the sidebar.
- **Statements, by the month they closed in.** A refund often lands on a later
  statement than the purchase it returns (a card refund posts when the shop
  processes it, sometimes weeks later), so the review says so beside an
  unsettled statement rather than treating a difference as an error.
- **Links go where the work is.** Flagged and uncategorised records open
  Activity for the month with that filter ("Uncategorised" is a new category
  filter, `cat=none`). Statements, balances and the close open their Wealth
  tab. Overview's "hasn't been closed" item now opens the review rather than
  Net Worth.
- **Not here:** a recurring bill that didn't arrive in the month (Overview
  already flags it while it is current), and a saved "reviewed" mark separate
  from the close.

## A refund is linked to its purchase

A refund was an island: positive, kind `refund`, netting against spend in
whatever category someone gave it. Nothing said which purchase it returned,
so a refund filed under the wrong category (or none) made one category read
too low, and the purchase looked unreturned (SHR-234).

- **A link, from the purchase to the refund**, in `transaction_links` (kind
  `refund`). A refund returns one purchase; a purchase can have several
  refunds (a partial return, then the rest).
- **Linking files the refund where the money was spent.** `link_refund` gives
  the refund the purchase's category. For a split purchase it gets a line in
  each of the purchase's categories, in proportion, cut to the cent, with the
  largest line taking what is left so the lines add up exactly. Both changes go
  in the refund's history. Unlinking leaves the category as it is, and it can
  be changed like any other.
- **Totals don't change shape.** A refund already nets against spending in its
  own category (`transactionKind.js`), so no total needed a new rule; the link
  only makes sure that category is the right one.
- **The rules hold through every edit, not just the link** (QA re-review,
  17 October). Editing a linked refund's amount is checked against the cap
  as linking is; the purchase is locked for that check, so two refunds
  edited at once are counted together. A linked refund's categories follow
  its purchase's: recategorising or splitting the purchase, or changing the
  refund's amount, sets the refund's allocation again, with the change in its
  history. Filing a linked refund elsewhere on its own is refused; the editor
  shows its category as following the purchase, and unlinking is the way to
  move it.
- **To the cent, not only by category** (QA re-check, 17 October). Checking
  only that a refund's lines were among the purchase's categories let a
  refund of 20 on a 75/25 purchase be re-split 5/15 through the API: the
  total and the categories were right, and each category's spending was
  wrong. One function now works out the allocation; the sync writes it and
  the commit check requires exactly it, so any other split, a single
  category for a split purchase, or a line edited by hand is refused
  (`20261017160000_refund_allocation_exact`). The editor sends only a
  linked refund's amount and leaves its lines to the database, which shares
  them out again; it used to hold the old lines to the new amount, so a
  linked split refund's amount couldn't be changed (QA regression check,
  17 October).
- **A refund counts in the month it arrives**, as the card statement and the
  bank show it. A September purchase refunded in October lowers October's
  spend in that category, not September's, so a closed month never changes
  after the fact.
- **The database keeps it honest**, checked at commit: a refund link joins an
  expense to a refund; the refund is dated on or after the purchase; while
  linked, neither changes type; and a purchase's refunds come to no more than
  it cost, plus 5% for a refund converted at a different exchange rate than
  the purchase was. A refund for a purchase that was never recorded, or that
  can't be told apart, stays unlinked, which is allowed.
- **Suggested, never guessed.** A refund's editor offers up to three earlier
  purchases (within four months) from the same shop or on the same account,
  with enough not yet refunded, the same shop first. A refund that matches
  neither isn't suggested anything, and nothing is linked without someone
  choosing it. A card refund usually lands on the same card, often on a later
  statement; one paid to a replacement card or as store credit won't match by
  account, so the shop's name still finds it.
- **Shown both ways.** Activity labels a linked refund "refund for Shop,
  20 Sept" and its purchase "refunded" or "part refunded"; the purchase's
  editor lists its refunds. The monthly review notes refunds not yet linked,
  without holding the month up.
- **Not here:** remembering a confirmed duplicate pair, and transfers recorded
  from the bot (the rest of SHR-234). The bot records refunds as before; they
  are linked in the app.

## A pair confirmed as two real records stays confirmed

Two records on the same account, at the same shop, for the same amount within
a few days, were flagged only while the second was being entered (the record
editor, the Inbox, the bot). "Both are real" dismissed the warning for that
moment and was forgotten. Nothing looked at records already saved, so a charge
entered twice by two routes (the bot and by hand) stayed counted twice
(SHR-234).

- **The monthly review asks about records already saved.** "Possible
  duplicates" lists pairs in the month: same account, same merchant, same
  direction, same amount to the cent, within three days, never a transfer.
  Each pair offers "Both are real" or "Delete one" (the one recorded later,
  after a second press). This check holds the month up, because unlike a
  transfer suggestion it can always be settled.
- **"Both are real" is remembered** as a `transaction_links` row of kind
  `duplicate_confirmed`, the lower id first so the same pair always makes the
  same row. A confirmed pair is never asked about again. The editor and the
  Inbox save the same row when "Both are real" was pressed for the record being
  entered: the Inbox only if the entry still matches that record when it is
  approved.
- **No migration.** `transaction_links` already allowed the kind, with
  household-scoped policies and foreign keys, when transfers added it.
  Deleting either record removes the row with it.
- **The bot is unchanged.** It checks a new message against what is already
  recorded, before there is a second record to pair with, and sends a likely
  duplicate to the Inbox.

## The bot records transfers

"Paid the card 3,000 from the current account" sent to the bot was captured as
an expense, so it counted as spending until someone changed it in the app
(SHR-234).

- **Proposed, then recorded on a yes.** The bot has a `log_transfer` tool. It
  matches both accounts the way it matches a card named in an expense, and
  only when each names exactly one open account; otherwise it says which one
  it couldn't find and records nothing. The proposal states the amount, both
  accounts and the date, and is recorded by `apply_bot_proposal` on a "yes"
  or 👍, like a goal contribution or a balance. Amounts are AED.
- **Never twice.** A transfer already recorded between the two accounts, for
  the amount, within four days, is not recorded again: confirming in the app
  and on Telegram leaves one transfer.
- **A side already recorded is joined, not copied.** The card payment is often
  in the ledger already, pasted from the bank's SMS as an expense; the money
  arriving on the card may be there as income. Such a record (on the right
  account, the same amount, within four days, not split and linked to nothing)
  becomes that side of the transfer, with the change in its history, and only
  the missing side is added. This is also how a single record becomes a
  transfer whose other side was never recorded.
- **The rules are the transfer rules.** Both sides and the link are checked at
  commit by the transfers migration's triggers, whichever path wrote them.
- **The proposal kinds grew by one**, which meant replacing
  `bot_proposals_kind_check` (`20261016160000_bot_transfers`); nothing else is
  dropped.

## A second member signs in as a member

One member signed in; the other was a placeholder row that owned records and
had Telegram linked but no login (SHR-314).

- **The owner makes the login by hand.** Sign-ups stay closed. The owner adds
  the user in the Supabase dashboard and attaches it to the member row that
  already exists, so everything recorded against that row stays theirs. The
  member then sets their own password through the reset link and enrols an
  authenticator, as two-step sign-in requires. The steps are in
  `docs/second-member.md`, with no names or addresses in the repository.
- **They join as a member, not an owner.** The database already made the
  roster owner-only (`owner_role_authorization`): a member can't add, change or
  remove anyone else, or change any role, their own included. A member can't
  remove themselves either: that took their name off everything recorded as
  theirs, so it is an owner's act (QA re-review, 17 October). Everything else
  is shared, as it is between two people keeping one ledger: every money
  record, account, budget, plan and setting, including the household's name
  and rupee rate.
- **A member links only their own Telegram.** `generate_telegram_link_code`
  checked only that the caller was in the household, so a member could make a
  code for the owner, send it from their own phone, and be treated by the bot
  as the owner. Now the code is for the caller's own row, or the caller is an
  owner (`20261016114323_link_code_self_or_owner`). An owner still links a
  member who has no login, which is how such a member is linked at all.
- **The screen says what the database will refuse.** Settings → Household's
  member editor offered rename, role, remove and "Generate code" to everyone,
  so a member was shown a raw policy error. A member now sees others read-only
  ("Only an owner can change or remove another member"), and edits their own
  name with the role chips disabled.
- **Not here:** an invite email sent from the app. Sign-ups are closed, and a
  two-person household adds a login once; the dashboard steps are enough.

## A payment in rupees keeps both amounts

Money sent home is agreed in rupees and debited in dirhams. A transaction held
only the AED, so the rupee figure went into the note, and every conversion
used the latest rate because `fx_rates` keeps only the latest (SHR-321).

- **AED is still the amount that counts.** `transactions.amount` stays the AED
  every total reads. `transactions.currency` now means the currency the
  payment was made in, as `recurring.currency` already did, and
  `native_amount` is the amount in it, signed the same way. An AED payment has
  none. The database holds the two together: a foreign payment always has its
  own amount, and an AED one never has another.
- **The AED debited, or an estimate that says so.** The statement shows the
  AED that actually left the account, with any card or transfer markup; this
  app can't know that markup. When it isn't known yet, the AED is estimated
  from the rupee amount at the payment date's rate and marked
  `aed_estimated`. Activity shows "INR … · AED estimated" under the amount and
  can filter to such records, and the monthly review asks for the AED debited
  in any month that had a foreign payment. Entering it replaces the estimate.
  A missing rate is never one-for-one: with no rate, the AED debited is
  required.
- **A rate per day.** `fx_rate_history` keeps one rate per day per pair. The
  daily price refresh writes the day's rupee rate, and once fills the days
  before the history began from the ECB's reference rates (rupees per dollar,
  through the dirham's dollar peg). A day without a rate (a Sunday, a failed
  refresh) uses the latest one before it. Before history reaches a date,
  today's rate is used and the estimate says it is today's.
- **Dollars convert at the peg** (3.6725), but are still estimates until the
  AED debited is entered, as a card adds its own markup.
- **The Inbox keeps both.** A rupee amount the bot read used to be blanked,
  and the reviewer typed an AED figure with the rupees lost. It now opens with
  the rupee amount and an "AED debited" field; `approve_intake` takes the
  native amount and the estimate flag. The bot says the entry is in rupees and
  that it can be approved with the AED debited or as an estimate.
- **Bills set in rupees are paid in rupees.** Recurring's "Mark paid" opens the
  editor in the bill's own currency.
- **Not here:** a rupee transfer the bot reads ("sent 40k INR home") as a
  transfer between the household's own accounts; it is recorded as an expense
  to the payee, as before, now with both amounts.

## Context survives Back, reload and a save

The QA re-review (17 October) found four places where a screen lost what it
was showing, and one where a failed save looked like a success.

- **The month is in the address** on Insights and Budget (`month=2026-09`),
  as it already was on the review. Back from a drill-down into Activity
  returns to the month it came from. Moving between months replaces the
  history entry rather than adding one, so Back leaves the screen instead of
  stepping through every month looked at, and the current month is left out
  of the address.
- **The person is remembered in this browser**, so a reload keeps the totals
  on screen. It is not in every address: it is the sidebar's, and a link
  shared or bookmarked opens under whoever is looking. A link can still
  choose it with `who=`, which the app applies and then takes out of the
  address, so the sidebar stays the one control for it.
- **The review's links open what it counted.** The review counts both
  people's records, so its links to Activity say `who=both`; one opened under
  Me used to show none of a partner's flagged records it had counted. Its
  statements link opens the statements that closed in the month reviewed
  (`month=` on Wealth → Statements, with "Show recent statements" to go
  back), not the six most recent, which for an old month did not include it.
- **A save has to change the record.** An edit that matches no row, because
  the record was deleted or changed elsewhere, returns no error from the
  database. The editor now reads back the row it changed and, when there is
  none, stays open and says the record wasn't saved rather than closing as
  if it had been.

## A correction can remember its merchant

Moving a record to the right category was the moment the household knew
where a merchant belongs, but saying so took a second trip to Settings to
write the rule by hand. The transaction editor now offers it, using the rules
that already exist (`category_rules`), so the bot and the Inbox use it with
no change of their own.

- **Offered narrowly.** Only for an ordinary expense already in the ledger,
  with a merchant, moved to another category. A split's categories are its
  lines, a refund follows its purchase, and a transfer has no category, so a
  merchant-wide rule says nothing true about them. It starts unticked: saving
  without it is the same save as before.
- **Shown before it is added.** The pattern starts as the whole merchant name
  and can be shortened; Contains or Starts with, as in Settings; the category
  is the one just chosen. The wording says what the rule matches, that letter
  case doesn't matter and that it is the household's. A pattern that would not
  match the merchant itself is refused before anything is written.
- **The record first, the rule after.** A failed save, or one that changed no
  row, adds no rule. A rule that fails after the record saved says
  "Transaction saved; merchant rule wasn't saved." and the editor then offers
  only "Try the rule again": the record and its edit history are not written a
  second time. The rules are read again before each attempt, so one added in
  the meantime, or by an attempt whose answer was lost, is not added twice.
  Nothing in the database forbids two equal rules; this check is the only
  guard, which is enough for two people.
- **Existing rules keep their place.** The earliest active rule that matches
  decides, in the app and the bot (`firstMatchingRule`), and a new rule goes
  last. So a rule that already files the merchant under the chosen category
  means nothing to add, and one that files it elsewhere would keep winning:
  the editor names it, links to it in Settings (in a new tab, so the record
  stays open as typed) and saves the correction without a rule. Changing
  which rule wins is done on the rule. Archived rules are ignored, as they are
  for matching, and stay archived.
- **Only the record changes.** Past records from the same merchant keep their
  categories; "Apply now" in Settings stays the one way to file them, and it
  still touches only uncategorised ones. After saving, Activity keeps its
  filters and person, and says what was remembered, with a link to the rule
  (`/settings?tab=categories&rule=<id>`, which opens its editor).

## A refreshed token keeps the page on screen

Supabase refreshes a signed-in member's token about hourly, and a refresh in
one tab reaches every tab of the same browser. Each new token was checked for
its second step from scratch: the app went back to "checking", which shows the
two-step screen in place of every page, so an open editor closed and whatever
had been typed in it was lost.

- **A member who has passed stays on screen** while their new token is
  checked. Only a different member, a new sign-in after signing out, or a
  session not yet through waits for the answer as before.
- **An answer still counts.** If the server says the refreshed session has
  not passed (a code is needed, or an authenticator must be added), the
  two-step screen takes over as it always did.
- **A check that could not be made** (the network, say) leaves a member who
  had passed where they were, rather than showing the error screen over their
  work. Nothing is weakened by it: the database refuses every read and write
  without the code (`private.mfa_satisfied()`), whatever the tab believes.
- **Two tabs that refresh at once both stay signed in** (SHR-428). Both ask
  for a new token with the same refresh token, and one wins. Before
  supabase-js 2.117.1 the other tab took losing as being signed out, and the
  read waiting on it went out without the member's token. The app's client
  stays at 2.117.1 or later, and `e2e/token-refresh.spec.js` makes two tabs'
  refreshes overlap and checks every read carries the winning token.

## Cloudflare Pages as a third host

Netlify's free plan allows about twenty production deploys a month and stops
publishing when its credits run out, which left the site on a mid-October
build. Cloudflare Pages has a free tier of 500 builds a month and no charge
for a static site's bandwidth, and can later put Cloudflare Access (an email
code for listed addresses) in front of the app on a custom domain.

- **Added, not swapped.** Netlify and GitHub Pages stay until the household
  decides which host to keep. Every copy can sign in to the live data, so
  each host is another account to secure; the fewest hosts is the safest end
  state, and GitHub Pages, which can send no security headers, the first to go.
- **One list of headers.** netlify.toml stays the source; the Cloudflare
  build translates it into `_headers`, and a test pins the result. The file is
  generated only in that build: Netlify reads a `_headers` file too and would
  send each header twice.
- **The host never holds the household's data.** It serves the app's code;
  the records come from Supabase to the signed-in browser. What a host can do
  wrong is serve altered code, which is why the hosting account needs a passkey
  and the page's Content-Security-Policy allows only the household's own
  Supabase project.
- **No previews.** Branch builds are off, as on Netlify, until a database
  holding only synthetic data exists for them.

## One locked address

Cloudflare Pages became a third host so the site would keep publishing when
Netlify's credits ran out. The household then gave it a domain of its own and
put Cloudflare Access in front: an email code, for listed addresses only,
before the app's code even loads. That is the address the household uses.

- **GitHub Pages is retired.** It could send no security headers and could not
  sit behind Access, so it was the weakest way in. Its workflow is deleted and
  the site unpublished; `vite.config.js` no longer builds for a `/rokda/` base.
- **Netlify stays for now,** deployed only by hand, until the household
  decides. `netlify.toml` remains the one place the security headers are
  written either way, since the Cloudflare build reads it.
- **The domain is not in the repository.** It carries a household member's
  name, and this repository is public. The docs say "the household's own
  domain"; the Cloudflare and Supabase dashboards name it.
- **Access adds a lock, it does not replace one.** It covers the app's code on
  that one hostname. The data stays guarded where it always was: Supabase's
  household rules and the authenticator code on every request.


## Cloudflare only

Once Cloudflare Pages served the household's locked address, Netlify was a
second way in: still on a mid-October build, reachable without the Access
lock, and spending credits the household had to ration. The household retired
it, leaving one host.

- **One host, behind one lock.** Every copy of the app can sign in to the live
  data, so each host was another account to secure and another address to
  lock. Cloudflare serves the household's domain behind Access and builds
  every merge, with no credits to run out.
- **The headers live in `public/_headers`.** netlify.toml was their source only
  so two hosts could not drift apart; with one host, Cloudflare's own file is
  the plain choice. Vite copies it into the build, `verify:build` fails a build
  without it, and a test pins every value. `npm run build:cloudflare` keeps
  its name so the Cloudflare dashboard's build command still works.
- **If Cloudflare ever fails,** the app is static files and any host can serve
  `dist/` with that `_headers` file. The data stays in Supabase whatever
  serves the code.
- **CI runs on pull requests and on `main`.** Branch pushes used to run it a
  second time for every pull request push, which costs nothing on a public
  repository but counts against the free minutes of a private one. A newer
  push to a pull request cancels the run it supersedes.


## The goal editor keeps what you type

A code review of Planning found the goal editor losing work. Enter after a
contribution amount saved the goal instead, so the drawer closed and the
amount was gone. Logging, linking and removing closed the drawer too, dropping
unsaved edits to the goal, and Remove deleted at once, failure or not.

- **One form per action.** The goal's own fields, a contribution and a link
  are separate forms in the one drawer, so Enter does the action of the field
  it is in. Logging, linking and removing keep the drawer open and the goal's
  unsaved edits; only Save and Delete close it. What was typed clears as soon
  as its write lands, and the drawer takes no second press until the records
  have reloaded, so nothing is sent twice.
- **Typed but not logged is unsaved.** An amount not yet logged, or a share
  not yet updated, shows the Unsaved chip; closing asks first, and Save says
  to log, update or clear it, rather than dropping it.
- **Remove asks first,** and a failure is said in the section it happened in.
  A linked share is changed on its own row, which the database always allowed;
  linking the same account again used to fail with a raw duplicate-key error.
- **Only money the household has can back a goal.** The link list offers open
  accounts that are not loans or cards, and holdings. A loan's or a card's
  balance is what is owed, so linking one counted debt as saved, and a closed
  account holds nothing. A link made before this rule counts as nothing, and
  its row says so; the database guard comes with the next goals migration.
- **Fields are labelled, and marked wrong only once a save is tried,** each
  with its own message, and focus goes to the first. Remove turns into
  "Confirm remove" on the same button, so focus stays on it, and Escape steps
  back out of a confirmation before it closes the drawer.
- **Every drawer's fields shrink to fit a phone** instead of running past its
  edge. A select whose words need the room (a holding's provider, a deposit's
  compounding) takes the whole row.


## What never loaded is not shown as none

A code review of Planning found it telling a household what it did not know.
With goals and debts unread, Plan showed no goals, no debts, "All clear" and an
earlier stop year under the banner that said they had not loaded; Refresh
blanked every page and lost a note being written; and Planning read the
household twice and eight tables it never used.

- **A source that never loaded is withheld, not shown as empty.** useSources
  names every source that has loaded at least once, and the household lookup
  counts as one. One that failed before it
  ever did still holds its empty placeholder, so a list built on it says
  "Couldn't load goals" with Try again, and a figure built on it is not worked
  out: Plan's cards, its stop year and "What needs a decision", which says
  "Not checked" rather than "All clear". A source that loaded before and fails
  on a refresh keeps its last records, which are still the household's own.
- **Refresh keeps the page.** The household lookup shows its loading state
  only the first time; a later one refreshes in place, and a failed one keeps
  the household it had. Every page used to fall back to its skeleton on
  Refresh, unmounting whatever was open.
- **One household lookup for the app.** The shell loads it and every screen
  reads that one, rather than each making the same two round trips before its
  own reads could start. Since December it is one request: the rules show a
  member their household's people, themselves included.
- **Planning reads its six tables, once.** It reads only the accounts,
  transactions, categories, recurring bills, budgets and holdings its tabs
  use. No read starts while one is on its way, so coming back to a tab, which
  fires two events, reads once; the household is read again on the same
  schedule as the records.
- **What each part rests on.** Goals rest on the assumptions too (inflation
  and return); Debt payoff's list does not, only its projection; the budget
  counts only until three months have closed. Plan offers each decision whose
  records loaded and names the rest once as not checked.
- **A note is not lost or overwritten.** Cancel, and closing or reloading the
  browser tab, ask before dropping a changed note. A save goes through only
  over the version the edit was opened from, kept by the editor however often
  the note is read again meanwhile, so one partner's edit no longer replaces
  the other's without a word.

## Planning editors check what they save

The Planning audit's code review found the editors saving what no plan can
use. A cleared field in the assumptions drawer was stored as 0%, so a
withdrawal rate left blank made the independence target 0 and read as
independence already reached; any number was taken, and inflation of −100%
made every projection infinite. A debt saved with its rate or minimum blank
was stored as 0, and Debt payoff then called both "Known". Nothing in the
database stopped any of it.

- **A blank is the default, never 0.** On Baseline a cleared return,
  inflation or withdrawal rate saves the default its placeholder names (6.0,
  2.5, 4.0). On Custom it saves nothing, and that figure follows Baseline's,
  then and after Baseline changes. A 0 that was typed stays 0.
- **Out of range is refused, in the editor and the database.** A return
  between −20% and 50% and inflation between −10% and 30%, the ranges the
  after-work return and a goal's rise already had; a withdrawal rate between
  1% and 10%; an essentials-only spend above zero; an extra payment of zero or
  more. Each field says what is wrong with it, the way the goal editor does.
- **A debt needs its rate and its minimum.** Neither is taken for 0 when
  left blank. Both can be 0, since an interest-free instalment or a loan from
  family is real, and Debt payoff names debts at 0 for checking rather than
  calling their terms known. The database keeps rates between 0% and 100% and
  balances and minimums at zero or more.
- **A balance changed elsewhere is not saved over.** The debt editor writes
  a linked account's balance only when a new one was typed, and only over the
  balance it showed; if the account changed meanwhile, here or through the
  bot, it says so and saves neither.
- **What the Life plan editor marks shows at once.** Which spending stops
  when work does is kept on the categories, so saving the plan reads them
  again too, rather than waiting for the next refresh.

## The planning engine's edge cases

The Planning audit's code review found the engine giving wrong figures at
its edges, each from data a household can reach.

- **Pay counts only inside recorded history.** A salary is counted in the
  month it is for (payMonthTransactions), but at the start of the records
  that made two months that are not the household's: pay for the month
  before the first record, counted as a month of saving with nothing spent,
  and a first month with its spending but not its pay. planningMonths never
  counts the first and leaves out the second. Spending by category is
  averaged over the very months the totals are, so "less what stops" is a
  share of the same year.
- **A pot below zero is debt, not a shortfall.** A loan larger than the
  accounts made the Life plan book a shortfall in its first year and then
  forget the rest of the debt. While working the pot can now be below zero:
  it earns nothing (the loan's cost is already in the recorded spending),
  saving repays it, and it cannot pay a goal. Once work stops nothing repays
  it, so what is still owed then is a shortfall. Figures below zero are
  shown with their minus sign, and "still owed" in words.
- **Why no year lasts is said from its cause.** Plan and Forecast blamed a
  goal whenever no stop year lasted. They now name the goal that falls
  short, say that more is spent than earned, say the saving is not enough,
  or say the plan has run its course.
- **This year counts only what is left of it.** The Life plan credited the
  current year with a whole year of saving and growth, so its answer was the
  same on 2 January and on 30 December, and moved a year overnight on
  1 January. The first year now gets the share still to come; every later
  year is a whole one.
- **A plan everyone has outlived asks for a later age.** With every person
  past the age the plan runs to, the Life plan threw and took the whole app
  with it.
- **One sign rule for cards and loans.** A card stored below zero is in
  credit and owes nothing, as net worth and the bot already read it; Debt
  payoff called it owed. A loan cannot be in credit, so the account editor
  asks for a loan's amount owed and stores it as positive.
- **Paid-off and very long debts are said plainly.** Paying the minimum on
  nothing owed read "clears in 1 mo", and a debt clearing after more than 50
  years read "revolves indefinitely", the words for one that never clears.
- **A linked debt belongs to whoever its account does.** The debt editor
  showed its own owner chooser, so Debt payoff could give a loan to one
  partner while net worth gave it to the other. While an account is linked
  the owner is the account's, changed in Wealth.
- **Income with no rate is named, not dropped.** Other income in rupees
  before the household sets its AED/INR rate is left out of every figure, as
  before; the income list, its editor and the Life plan now say so.

## Planning works its figures out once

Moving along the Life plan's chart rebuilt the whole page: a new number
formatter for each of a few hundred figures, the plan and its four solvers,
and the year-by-year table, though that sits closed by default.

- **One formatter per number of decimals**, made the first time it is asked
  for (lib/money.js). Building an Intl.NumberFormat costs some forty times
  what using one does.
- **The plan is worked out once for each change of input**, not on each step
  along the chart; missing props share one empty list, so a fresh one does
  not count as a change.
- **The year-by-year table is built when it is opened.**
- **Each figure is counted once**: Plan and Forecast take the month count
  forecastInputs already found, and the Life plan editor takes each
  category's year from the spending that stops rather than working it out
  again.

A chart step went from about 19 ms to about 8 ms in a test render with two
years of records.

## Drawers and controls for everyone

The planning screens worked with a mouse and good eyesight. A keyboard, a
screen reader or a thumb on a phone each met something that didn't.

- **An editor drawer is a real modal.** It said aria-modal, but focus stayed
  on the button that opened it and Tab walked on through the page behind.
  Every drawer now takes focus when it opens, keeps Tab and Shift+Tab inside
  it, makes the page behind inert, and gives focus back to its opener when
  it closes (lib/useDrawerFocus.js). The drawer itself takes focus rather
  than its first field, so a screen reader announces the dialog and a
  phone's keyboard stays closed until a field is chosen.
- **What is selected is said, not only shown.** The open tab carries
  aria-current; Planning's segmented choices (scenario, today's or future
  money, spending, start from, markets) carry aria-pressed and sit in a named
  group. Before, the choice was only an underline or a border.
- **A finger gets 44px.** On a phone, or under any coarse pointer, buttons,
  segments, tabs and the Inbox's field rows are at least 44px tall, and the
  drawer's close button and the solver's steps 44px square. Text links
  (Refresh, "Open Goals", a note's Edit) keep their size and reach 44px with
  an invisible margin, so the line they sit in keeps its shape. A tab grows
  upwards, so its label stays over its underline. The width test is there
  because some phones report a fine pointer.
- **Caveats are readable.** The muted lines that qualify a figure ("from
  your budget", "not counted: no rate yet"), Overview's quiet chips, Debt
  payoff's figure labels and chart table headings were --ink3, about 3.5:1
  on the ground and 10.5px in places. They are --ink2 at 11px or more, which
  clears 4.5:1 in both themes. This departs from design/, which sets them in
  --ink3; --ink3 stays for what is decoration, not information.
- **Plan's cards are buttons.** The whole card opened its tab on a click but
  was a div, so a keyboard could not reach it. It is a button named for where
  it goes, its figure and note read as its description, and the tab it opens
  takes focus.
- **Labels fit above their fields.** "Investment return (nominal %/yr)" and
  "Minimum payment (AED/mo)" wrapped to two lines in a two-column row and pushed their
  field below its neighbour's; they are "Return (%/yr)" and "Minimum
  (AED/mo)", and the assumptions editor says the return is before inflation.

## Plan tells the truth

Plan's cards and its list of decisions said more than the records support
(Planning audit, 1.1).

- **The debt card dates the debt.** It said "No payoff date set" until an
  extra payment was committed, though the minimums alone clear a loan on a
  date. It now says when the debts in view clear at their minimums, each on
  its own (lib/debt.js, minimumOnlyPayoff). A minimum freed when one debt
  clears is not assumed to move on to the next: nothing commits it there, and
  assuming it can bring the date years closer. With an extra payment
  committed and both of you selected, the card gives that plan's date
  instead. In one partner's view it used to show a household date that Debt
  payoff refuses to show.
- **The list holds checks that change what you do.** "N goals behind pace"
  went. It measured each goal by what was logged to it in the last 90 days,
  so goals with no date, or fed through a linked account, read as behind
  while Goals called them covered. The review's "Fund <goal>" actions used
  the same measure and went with it, so Money no longer reads the planning
  tables for the review. A goal check comes back with Goals' 3-year rule
  (1.5). The nudge to commit an extra debt payment went too: it pressed for
  prepaying a loan before any cash reserve was in place. New: balances not
  entered, by name, with a link to Wealth → Accounts, since every figure
  counts them as 0.
- **The stop card says what it assumes.** A stop year nobody chose was
  called "your plan's". It is now "assumed", with whose 60th birthday it is.
  That default is the eldest person's 60th, the first by name on a tie,
  rather than the first in a roster order the database doesn't fix. While
  balances are not entered the answer is provisional, and says so. A member
  with no ages is named as left out, here and on the Life plan. In one
  partner's view, the card says the year is the household's.
- **Plan's cards start at the top of their row.** As buttons they centred
  what they held, so a shorter card's label sat lower than its neighbours'.

## Your budget beside the records

Once three months have ended, the plan runs on recorded months and the
budget used to drop out of view, though it is the plan as the household wrote
it down. The first save of the assumptions also froze the recorded average as
the baseline, months recorded only in part included, and nothing could undo
it (Planning audit, 1.2).

- **Both answers, side by side.** *(No longer shown since the plan was
  trimmed to the prototype, and its code is gone, SHR-440.)* Plan's stop
  card and the Life plan give the stop year on the budget's figures beside
  the one on recorded months (lib/forecast.js, budgetInputs). The Life plan also says what each basis
  spends and saves a month, and whether the chosen stop year lasts on the
  budget. Everything else still runs on the recorded months; choosing the
  basis, and when records start counting, is 2.9.
- **The baseline is the budget's savings target.** *Superseded by "Five
  Planning tabs": only Forecast compared against this baseline, and it is no
  longer set; its columns stay, unread, and have since been dropped
  ("Retired columns and indexes go").* The first Baseline save
  takes the budget's monthly savings target as the saving the plan is
  measured against. With no savings target in the budget, no baseline is
  taken, and the editor says so, so a later save once there is one sets it.
  The return and inflation it records are unchanged.

## Defaults are called defaults

The planning assumptions read as the household's choice when nobody had made
one (Planning audit, 1.3).

- **A saved marker.** The database fills the return, inflation and
  withdrawal rate with its defaults whenever any editor first creates the
  row, the life plan's or the debt plan's included, so a row of 6%, 2.5% and
  4% showed as "Your saved assumptions". `assumptions_saved_at` (migration
  `assumptions_saved_marker`) is set when the assumptions drawer saves
  Baseline, and backfilled where a baseline was taken, since only that save
  ever took one. Until it is set, Baseline reads "Defaults, nothing saved".
  The figures don't change: the app's defaults are the database's.
- **One set of defaults in code**, lib/planningDefaults.js, in place of the
  copies six screens and two libraries kept. A test holds it to the
  database's column defaults.
- **Spending after work stops says how it was chosen.** Forecast called it
  "(your life plan)" whatever it was; it now says "your plan" only for a
  figure saved for the plan, and "today's, less what stops" and the rest for
  one the app works out, as Plan and the Life plan do.
- **A stop year left blank stays blank.** Saving the Life plan editor with
  the year empty wrote the suggested 60th-birthday year, which then read as
  chosen. It saves nothing, and the editor says the year is assumed until
  one is chosen.

## Debt payoff dates the loan

Debt payoff showed no date until an extra payment and a card-usage answer
were entered, though every loan clears on its own minimum (Planning audit,
1.4).

- **It leads with the date at the minimums** and the interest still to pay
  until then, worked out debt by debt (lib/debt.js, minimumOnlyPayoff), the
  same words Plan uses. Each debt in the list says when it clears.
- **An extra payment is a what-if.** It is optional; once set, the page gives
  its date and interest against the minimums', with a rule of thumb beside
  it: fill the cash reserve before paying extra on a loan at a low rate. It
  stays the household's, shown with both partners selected.
- **The card-usage setting is gone.** Its answer changed nothing the page
  worked out, but a date waited on it. The column is left as it was, unread.
  *(Dropped since: "Retired columns and indexes go".)*
- **The order is saved, and only offered when it matters.** Avalanche or
  snowball is kept for the household (migration `debt_order`), so it holds
  for both partners and Plan's projection follows it; it was forgotten on
  every reload and Plan always used avalanche. The switch shows from two
  debts owed, since with one it changes nothing. "Custom order" is gone until
  a debt's rank can be set.
- **A 0 rate or minimum is named for checking**, since every date rests on
  them and a 0 is also what a blank was once saved as.

## Goals: one honest number

Goals showed several figures a row, and covered a trip months away with
equities: "AED 0 a month, invested at 6%" (Planning audit, 1.5 and 1.6).
This reverses "Goals shows one monthly figure" above.

- **The 3-year rule.** A goal due within 3 years is paid from cash: what is
  logged to it and the current, savings and cash accounts linked to it (the
  accounts Overview's cash cover counts), never holdings, with no growth. Its
  monthly figure is plain cash, each goal's remainder spread to its own date,
  so the total falls as each date passes, and it sits beside the budget's
  planned saving. Many planners use 3 to 5 years; 3 is the shorter end.
- **Later goals are the Life plan's.** It pays every dated goal from
  everything, in its year, so a later goal's state, paid or short, is read
  from its timeline (lib/goals.js, goalStatuses, on lifePlan's rows for the
  saved plan), and the two tabs can't disagree. Goals had called a goal covered
  that the Life plan found short.
- **One status per row,** from the rule for its kind; the 90-day pace and its
  projected date are gone from the row. Kept money, an emergency fund, is
  held in cash; a goal with no date is in no plan and says so.
- **The priority table covers later goals only,** closed, as "If your
  investments paid for these", with what would be left over.
- **The goal checks come back** on Plan (a goal due within 3 years short of
  cash, a goal with no date) and in the monthly review (set aside for a goal
  due within 3 years), from the same rule. Plan's Goals card leads with the
  next 3 years in cash.
- **Kept or spent is set in the goal editor** (1.6), not only on the Life
  plan.

## A goal can be done, and has a plan

A goal reached or spent could only be deleted, contributions and all, and
there was nowhere to say what the household means to put towards a goal each
month (Planning audit, 2.7).

- **Done, not deleted.** `goals.done_at` marks a goal done from its editor,
  at once and only with nothing unsaved. A done goal keeps its contributions,
  is listed apart on Goals, and is left out of every status, the Life plan's
  timeline, Plan's checks, the monthly review and the Telegram bot, which
  says the goal is done rather than that it does not exist. Reopen clears it.
  A goal proposed in Telegram before it was marked done is still recorded on
  a "yes": rare, visible on the goal, and not worth changing the proposal
  function for.
- **A planned monthly amount.** `goals.planned_monthly`: blank is no plan, 0
  is a plan of nothing. For a goal held in cash it is measured against what
  the date needs: covered on time ("Planned"), or short with the month it
  would get there ("Plan short"). A plan that rounds to the whole dirhams
  shown counts as on time. Plan's "short of cash" check leaves out a goal its
  plan covers, and the monthly review says what was planned. For a later or
  undated goal it is said, not measured: the Life plan pays a later goal from
  everything, and an undated one has no date to be on time for.
- **The bot reads goals in full** and says so when it can't, rather than
  answering that no goal matched.

## One source of saved, and a goal's pace

A goal linked to an account counted the same money twice when a transfer
into that account was also logged as a contribution, and the Telegram bot
made that easy. Its pace could only come from what was logged (Planning
audit, 2.8).

- **One source.** A goal with accounts or holdings linked to it counts what
  they hold; what is logged to it stays its record and is not added on top.
  A goal with nothing linked counts what is logged. The rule is the same for
  its cash (a goal due within 3 years, or kept money), for what a later goal
  shows as set aside and the priority table counts, and for Plan's Goals
  card. The
  goal editor says so once a link exists. A per-goal switch was not added:
  linking an account already says where the money is.
- **Pace from the same source,** for a goal held in cash: the change in its
  linked current, savings and cash accounts' balances at their share, or
  what was logged to it, over about the last three months. It is read from
  the balance changes the database records (`account_balance_events`, since
  October 2026), never from `balance_as_of`, which can be back-dated and is
  not stamped on every save. The balance before an account's first recorded
  change is not known to have held for any time, so the record starts there,
  and no pace is given until there is a month of it. Each change is converted
  at today's rate, so the rupee's drift is not money going in.
- **Pace is said, not judged.** It is a line under the goal ("Going in from
  its linked accounts: about X a month over the last 3 months"), with "below
  the X you plan" when it is. The chip stays the plan against the need (2.7):
  a pace is history, and three months of it is too short to overrule a plan.
  Fixed deposits and holdings give no pace: an FD's balance is worked out,
  not entered, and a holding moves with its market, and neither counts as
  cash for a goal due soon.

## The household chooses the basis

The plan used the budget until three months had ended, then switched to the
recorded months on its own, and a first month recorded only in part counted
like any other (Planning audit, 2.9). Saving on the recorded months can run
far ahead of the plan the household wrote down, and moves the stop year more
than any other input but the scenario.

- **A choice, saved with the assumptions:** `planning_basis` is the budget or
  the recorded months, and `records_from` the month the records count from.
  Both partners and every tab use the same choice.
- **Each stands in for the other only when it can't be used,** and the line
  says so: the records while no month has a spending budget, the budget
  until three months have ended. Blank keeps the old rule, said as not
  chosen.
- **One always-on line** on Plan, Life plan, Forecast and Drawdown says which
  figures the projection rests on, why, and since when, with Change basis.
  The Life plan's "budget beside the records" (1.2) stays while the records
  are the basis, without repeating the recorded figures the line gives.
- **Records counted from a month, not a day:** the months are what is
  averaged, and the drawer offers every month from the first recorded to
  this one.
- **Ended months, not closed months,** in what the tabs say.

## A loan is counted once

The plan took a loan's balance off the starting pot and kept its whole
instalment in spending until work stopped: the principal counted twice, and
saving never rose when the loan cleared, years before (Planning audit, 2.10).

- **Which loans:** those whose instalment is part of the spending the plan
  uses (`loansInSpending`). A card is left alone, since its purchases are the
  spending, and so is a loan paid by transfers into its own account in the
  last twelve months, which the records already count as saving. A loan its
  instalment never clears has no date and is left as it was.
- **Start from assets for those loans:** the plan starts from what the
  household owns before what they owe (only for a loan net worth counts),
  and the instalment repays it inside spending. The audit's other option,
  starting from net worth and counting only the interest, would have meant
  splitting every recorded instalment into interest and principal.
- **Saving rises once each one clears,** from the month after its last
  instalment at the minimum (Debt payoff's date), by the instalment in
  today's money then. A loan clearing after work stops lowers spending from
  then, when that spending is today's; a figure saved for the plan, or
  today's less what stops, is left as it is.
- **The Life plan says so** under its timeline, and a projection waits for
  the debts to load rather than counting the loan twice again.

## Plan's monthly check

Plan never said whether saving was on target, or how long the cash to hand
would last (Planning audit, 2.11). Three versions of that check already
existed: Review's saving check, the cash cover Overview and the bot use, and
the budget. Plan now shows the first two, reused rather than made a fourth
time.

- **Saving:** the month just ended, the one Review opens on, against the
  budget's savings target for it, as Review's "Catch up on saving" did. A
  running month has its pay still to come. *(No screen shows it any more,
  and its code is gone, SHR-440.)*
- **Cash reserve:** the open current, savings and cash accounts (the
  cash-cover set), as months of the plan's spending on its chosen basis,
  against what the kept goals hold, like an emergency fund. Without a kept
  goal it says no target is set; without spending to divide by, it gives the
  cash alone.
- **The household's, whoever is shown,** as the review is, and the section
  says so. Each line says what it couldn't check when its records didn't
  load. The decisions list follows it.

## One planning model, and the Life plan's range

Every Planning tab built its own copy of the same figures, and Plan and
Forecast worked out the Life plan's answer again, so each change to how the
plan is worked out had to be made five times over. And every headline was one
zero-margin year at one return (Planning audit, 3.12).

- **One module** (`lib/planningModel.js`) builds the start, the budget's
  month, the inputs on the chosen basis, what stops when work does, the
  loans paid out of spending, the people planned for and the Life plan's
  basis and answer. Plan, Goals, the Life plan, Forecast and Drawdown take
  them from it, so no tab can tell a different story.
- **The headline is the year work stops:** the one saved, one being tried, or
  "assumed: the year X turns 60" until one is chosen. Beside it are
  Baseline and Conservative at that same year, each with what is left at the
  end or the year the money runs out. The scenario chosen on the tab still
  drives the timeline and figures below.
- **The earliest year is a lever, not the answer.** It sits under "What it
  would take", labelled "nothing to spare", with Conservative's beside it.
- **Plan quotes the same pair** on its Stop working card, and the budget's
  figures beside the records say what Baseline gives on them.
  *(The budget's figures are no longer shown, and their code is gone,
  SHR-440.)*
- **A new plan suggests planning to 95,** a careful age for a couple; the
  age stays the household's to set.

## One drawer for the plan's assumptions

The plan's assumptions were edited in three places: Forecast's assumptions
drawer, Drawdown's other income and the Life plan editor, while every tab's
figures rest on all of them (Planning audit, 3.13). They are one drawer now,
the Life plan's, in the order a plan is thought through: who it is for, when
work stops, spending after that, the costs that start then, other income,
and growth.

- **Every Edit opens it:** Edit plan at the top, Edit assumptions on the
  assumptions bar at the growth figures, Drawdown's Edit in the plan at
  other income.
- **Income and costs are rows of their own,** so each opens in a drawer over
  the plan's and is saved as it is added, as before; Escape closes the one on
  top.
- **Growth figures are written only when one is changed.** Saving the people
  or the stop year no longer marks the defaults as the household's choice,
  and the baseline Forecast compares against is set the first time they
  change, as it was set the first time the old drawer saved. *(That
  baseline is superseded by "Five Planning tabs" and no longer set.)*
- **Custom keeps its own figures:** opened on the Custom scenario, the
  growth section edits Custom's, as Forecast's drawer did.

## The return after work stops

A pot being spent is usually held more cautiously than one being built, and
the plan assumed the same return either side of the stop year unless told
otherwise, which flattered every plan (Planning audit, 3.13).

- **A point below the working return** until the household sets its own
  (`AFTER_WORK_RETURN_GAP`): 6% before work stops is 5% after. The drawer's
  field says so in its placeholder.
- **The scenarios move both returns together.** Conservative is two points
  lower before work stops, so it is two points lower after too, whether the
  return after is the default or the household's own.

## Costs that start when work stops

The plan was built on today's spending, which leaves out exactly the costs
the household does not pay today: health cover an employer pays until work
stops, and residence visa fees (Planning audit, 3.13). They are rows of their
own (`after_work_costs`), on top of the spending after work stops.

- **A year's cost at today's prices and ages,** in dirhams, rupees or dollars
  like other income; a rupee cost with no rate yet is left out and named.
- **For the household or for each person.** A cost for each person counts
  once for each person still planned for, so cover for two halves when one
  remains. Spending for one does not apply to them.
- **Rising above inflation, from now.** Health cover costs more with age, so
  cover priced at today's ages costs more by the time work stops and goes on
  rising. The rise counts from the plan's first year even where the plan is
  worked out from the stop year (the pot needed then).
- **Timed from the year work stops,** with a start after and a length, as
  other income is.
- **Where they count:** the Life plan's timeline and every answer built on it
  (Plan's Stop working card, Goals, Forecast's stop year), which say the
  costs beside the spending. Drawdown's handover adds what they come to in
  the stop year; their rise after that is the Life plan's alone. The
  independence target, a multiple of spending, leaves them out, as it leaves
  out income that does not start at once and last.

## The stress test runs through the Life plan

Drawdown's market fall ran on a simpler drawdown of its own that left out
spending for one, goals after work stops and the rise in the costs that start
then, so it could say the money lasted where the Life plan said it didn't
(Planning audit, 3.14). It is a section of the Life plan now, "If markets
fall", and runs through the Life plan's own engine with a return for the fall
years in place of the steady one.

- **The same fall, early or late:** a pot loses 20% then 10% after inflation
  over two years, starting the year work stops or ten years in, beside a
  steady return. The fall moves with the stop year, so the section can say
  which year would weather the early one.
- **Sized for the mix assumed after work stops,** a more cautious pot than
  today's (the return after work stops is a point lower): about what a mixed
  pot lost in 2008. An all-equity pot fell about twice as far in 1973-74;
  sizing the fall from today's mix would contradict the lower return.
- **On Baseline, whatever the scenario,** and it says so on any other: a fall
  on top of Conservative would count caution twice.
- **One line on the first year's draw:** what the pot pays towards spending
  the year work stops, after other income, and that as a share of what it
  holds. Drawdown's sixty-year totals don't come across.
- **The fall's path is drawn against the steady one** over the plan's own
  years, from the stop year to the end, in place of Drawdown's chart.

## Five Planning tabs

Forecast and Drawdown each drew the plan a second and third time, on bases
that could drift from the Life plan's: Forecast's projection paid no goals,
its target was money that lasts forever, and Drawdown's own simulator left
out spending for one (Planning audit, 3.15). With the range (3.12), the one
drawer (3.13) and the stress test (3.14) on the Life plan, neither had a job
of its own, so both tabs went. Planning is Plan, Life plan, Goals, Debt
payoff and Notes.

- **What they showed that the Life plan didn't, moved there.** Forecast's
  saving-versus-growth split is a view on the Life plan's chart, over the
  working years: what each year's saving adds against what the pot earns,
  and the year the pot starts earning more. Each year's two flows rather
  than running totals, so a goal paid from the pot takes nothing from either
  and the view cannot drift from the pot beside it. Its list of what a
  projection still needs, and its notes on what the start leaves out and on
  balances never entered, are on the Life plan; the planning model works the
  start's gaps out once, for Plan and the Life plan alike.
- **The 25× target goes everywhere.** Plan's card gave it until ages were
  set; it asks for the ages now. The withdrawal rate fed only that target, so
  the plan's drawer no longer asks for it, and Forecast's baseline, which
  only Forecast compared against, is no longer set. Their columns stay, unread.
  *(Dropped since: "Retired columns and indexes go".)*
- **Old links still land.** `?tab=forecast` and `?tab=drawdown` open the
  Life plan, through an alias in `useTab`. The bot links to neither and reads
  no assumptions.

## Planning on a phone

At 390px the assumptions bar was a screen and a half of buttons before the
first figure, and the Life plan and Goals tables scrolled sideways, so the
pot or the amount a goal needs sat off the right edge (Planning audit, 3.16).

- **The bar folds to what it says.** Below 640px it is a summary, the
  scenario, the money shown, the return and the spending after work, with
  Change to open the rest. It opens folded every time: the summary already
  says what the plan stands on, and choosing again is the rarer act. Wider
  screens keep the open bar.
- **A table row becomes two lines, not fewer columns.** The first line is
  what the row is and the figure it is read for: the year and the pot, the
  goal and what it needs today. The rest follow on the second line, each
  labelled from its column's header, since the header row is hidden. Every
  column stays: dropping one on a phone would make the phone a different
  plan. Line two may wrap where a row has many figures; it never scrolls.
- **The same markup at every width.** The cells carry their labels and their
  place (`ch-row-id`, `ch-row-key`) and CSS does the rest, so there is one
  table to keep right, not a phone copy beside it.

## A concentration line on Wealth

When much of a portfolio sits in one sector, nothing in the app said so:
the allocation boxes split by asset class, which a single sector cuts
across (Planning audit, 4.17). Wealth, where the holdings are, now has
one line under Allocation naming the largest concentration and its share.

- **A sector is tagged, not typed as a share.** A sector share entered by
  hand is stale the day prices move, so each share or share fund carries its
  sector once, from the eleven market sectors, and the share is worked out
  from current values. A fixed list rather than free text, so one sector is
  never two spellings. Cash, gold, crypto and sukuk have no sector and are
  not asked for one.
- **A broad fund is in no sector.** A world or index fund is tagged "Spread
  across sectors": it counts in the whole but in no sector, and is not a
  concentration on its own. Untagged, it would read as one large holding.
- **The larger of a sector and a single holding.** A sector wins only when
  it is more than its largest holding, so one holding alone in its sector is
  named as itself. Holdings not tagged yet count only on their own, and the
  line says how many there are.
- **Of investments, in the scope shown.** The share is of everything held
  but cash, as Wealth's Both, Me or a partner shows it, and the line shows
  only when no asset-class filter is on, since it is about the whole.
- **The cap is the household's, set beside the line.** One cap covers any
  sector or holding, as the household's own rule (for example, no more than
  25% in one place); it is blank until set, and the line says above or
  within. It is saved with the household and set on Wealth, not in
  Settings, where it would be out of sight of what it governs. No currency
  line: the dirham is pegged to the dollar, and the rupee's drift is its own
  item.

## A yearly check is a note

Insurance, wills and nominations fail when nobody looks at them, and nothing
in the app asked (Planning audit, 4.18). A note in Planning → Notes can be
checked once a year: the note is what to check, and the app keeps only the
day it was last checked.

- **A note, not a reminder in Recurring.** Recurring reminders are payments:
  they have an amount, are matched against records, count in cash cover and
  the forecast, and the bot asks about them as bills. A check has none of
  that, and fitting it in would have touched every one. A note already holds
  text the household writes and edits together, so two columns on it do the
  job and no new table is needed.
- **Due a year after it was last checked, and at once until it first is.**
  Marking a note yearly asks for the first check, so a list written today is
  gone through today. Checking early is fine: the next one is a year from
  whenever it was done. A check on 29 February comes round on 28 February.
- **Asked for on Overview.** It joins Needs attention as information, after
  anything due to be paid, and opens Notes. The bot does not send it.

## Cash earns a cash rate

The Life plan grew every dirham at the investment return, the cash in
current and savings accounts included, so a household holding much of its
money in cash looked better off than it was (Planning audit, 4.19).

- **Today's cash stays cash.** The current, savings, cash and fixed-deposit
  accounts and cash holdings at the start are kept as cash, in today's
  money, at the return on cash; everything else, and all saving from now on,
  earns the investment return. Once the pot is smaller than that cash, it is
  all cash. A market fall in the stress test falls on the invested part only.
- **3% until the household sets its own.** About what a UAE savings account
  or short deposit pays, before inflation. It is set in the plan's drawer
  with the other returns and is the same in every scenario: a scenario is
  about markets, and cash does not move with them.
- **Kept in today's money, not as a share.** Holding the same cash in real
  terms is what a household keeping a reserve does; a fixed share would have
  moved saving into cash for ever.

## If the rupee weakens

Policies, income and costs set in rupees were converted at today's rate for
every year of the plan, and rupee holdings kept their dirham value, as if
the rupee would never move against the dirham (Planning audit, 4.19).

- **A stress, beside the plan.** The plan itself stays at today's rate, like
  the steady return. "If the rupee weakens" puts the plan, on Baseline at its
  stop year, through the rupee losing 3% a year against the dirham from this
  one, about its pace against the dollar over the past twenty years, with
  nothing in rupees making up for it. It shows what is left at the end and
  the earliest stop year both ways.
- **Everything in rupees moves.** Income and sums paid in a set year are
  worth less, costs in rupees cost less, and the share of what the plan
  starts from that is held in rupees, in accounts and holdings, loses value
  each year. A rupee debt is left out of that share, so the case errs
  towards harm. Shown only when something is in rupees.

## Indian holdings keep their broker's sectors

The sector tag was one list, the eleven market sectors. An Indian broker's
holdings statement gives each share a sector of its own, and the household
wants its Indian holdings tagged as the statement tags them, so the app and
the statement agree line by line.

- **A second list, not free text.** The statement's sectors (Software
  services, Financial services, Defence, Engineering & capital goods,
  Healthcare, Auto ancillary, Automobile, Metals, Chemicals, Building
  materials, FMCG, Retail) are added beside the market sectors, and the
  editor shows the two as groups. A fixed list still means one sector is
  never two spellings. The statement's Energy is the market sector of that
  name. Another sector on a later statement is added the same way.
- **Each tag counts on its own.** The concentration line adds up holdings by
  tag, so Software services and Technology are two sectors, as are
  Financial services and Financials. That keeps the statement's own grouping
  of the Indian holdings, at the cost of not merging them with the US ones.

## Trades are the record of a holding

A holding changed only when someone edited it, so nothing recorded a sale,
what it made, or where its money went (SHR-367). From each holding's fresh
start, every buy, sell and split is a dated trade, and the holding's units
and average price are worked out from them.

- **A fresh start, not history.** Each holding gets one opening entry at the
  units and average price the broker shows on the day its owner goes live.
  Nothing before it is rebuilt: a later sale's profit is worked against that
  average, the way the broker works it.
- **One replay, in the database.** One function replays a holding's entries
  in order (trade date, the opening first on its day, then time where known,
  then the order recorded): a buy re-averages, a sale keeps the average and
  records profit against it, a split multiplies units and divides the
  average. The preview the bot and the app show and the save run the same
  function on figures already rounded to the places they are stored at, and
  the save is undone if its result differs from the preview, so what is
  confirmed is exactly what is saved. A fixed or
  back-dated trade replays everything after it, and is refused when a later
  sale would then sell more than was held.
- **Written only by the trade functions.** Members read their household's
  trades; nobody writes them directly, and a traded holding's units,
  average and version are refused from anywhere but the replay. A trade, its
  holding, its fund and the holding's value change in one transaction, or not
  at all; two saves on one holding take turns, and one that waited reads the
  trade again, so a sale deleted twice at once is reversed once.
- **Once per confirmation.** A bot confirmation records at most one trade,
  and a confirmation shown on an older version of the holding is refused.
  A version never comes round again: undoing a holding's fresh start keeps
  its last version as a negative number, and going live again continues
  from it. Only the bot marks a trade as the bot's or ties it to a bot
  confirmation; a member's own trade is the app's.
- **An editor never undoes a trade.** The holding editor saves only while
  the holding's version is the one it opened with. Otherwise it saves
  nothing, reloads the screen's data and says to reopen it, so the reopened
  editor shows the change. For a traded holding the feed prices, it never
  sends a value or price, which the database works out. The account editor
  sends a balance only when one was typed or the type changed (a loan stores
  what it owes), so renaming a broker fund keeps the balance its trades
  moved.
- **Eight decimals.** Units keep eight places, as a broker of fractional
  shares shows them; at four, selling a whole fractional holding read as
  selling more than was held.

## A holding's currency is fixed once it has trades or dividends

A holding's currency stayed editable after it had trades or dividends
(SHR-420, from SHR-411 pass 2). A trade's price, fees, tax and profit carry
no currency of their own, so changing the holding's currency re-read every
past sale in another one: one edit to a holding's details changed what its
sales made, in dirhams.

- **Fixed in the database.** Once a holding has any trade (its opening entry
  counts) or any dividend, the database refuses to change its currency
  (`holdings_currency_fixed`). Other edits, and saving the same currency
  again, go through. The editor shows the currency read-only then, and says
  why; it also holds it when the holding's dividends didn't load.
- **A dividend counts in its own currency.** Each dividend already stores
  the currency it was recorded in, which had to be its holding's. Dividend
  totals and "coming up" now read that, not the holding's.
- **Not here:** correcting a holding created in the wrong currency. One with
  only its opening entry, or dividends not yet received, can be deleted and
  added again; one with buys, sales or received dividends can't, and would
  need a flow of its own.

## A broker's cash is an account

Money from a sale stays at the broker until it buys something or is moved
out, so a broker's uninvested cash is an account of its own kind, Broker
funds, in the broker's currency. Every buy pays from it and every sale pays
into it, so net worth does not jump or drop on the day of a trade.

- **Cash, but not for bills.** Broker funds count in net worth and in the
  Life plan's starting cash. They stay out of Overview's liquid money, cash
  cover and near-term goals paid from cash, and the bot never takes one as
  the account an expense was paid from. The other way round, a trade's fund
  must be a Broker funds account, so a trade's money never lands in a card or
  a bank account. A fix that names no fund keeps the trade's own.
- **Closed, not deleted, once money moved through it.** A fund that is only
  a holding's usual fund can be deleted, and the holding is left without
  one. A fund that trades went through is refused, and the editor offers
  to close it, which keeps everything recorded through it.
- **The monthly check-in sets the truth.** Fees and payouts to the bank move
  a broker's cash without a trade; the 1st-of-month check-in confirms the
  balance, as for any account. A dividend paid into a fund is recorded as
  one (see "Dividends are their own records"), and moves the fund once a
  member confirms it arrived, under the same rule as a trade.
- **Never counted twice.** A trade that happened before the fund's balance
  was last confirmed does not move it, whether it is recorded late,
  back-dated, fixed or deleted: the confirmed figure already includes it.
  A trade's moment is its time, or the end of its trade date in Dubai. A
  balance confirmed while a trade is being saved waits for the trade, or the
  trade waits for it, so the two never both count.
- **Brokerage in the average is per broker.** Some brokers add a buy's
  brokerage into the average price and some do not; each fund says which,
  so the app's average matches the broker's.

## The bot records trades

Most trades happen on a phone, so the household tells the bot (SHR-370). A
trade moves a holding and a broker fund at once, and a misread figure costs
real money, so the bot never saves one the member has not seen.

- **Confirmed with the database's own figures.** A trade message is read by
  the router (`log_trade`), matched to the sender's holding (or the member
  named), and previewed by the database: `preview_trade`, or for a share not
  yet held `preview_new_holding_trade`, which makes the holding and rolls it
  back. The confirmation shows those figures and nothing worked out in the
  bot. It is saved only on the sender's "yes" or 👍, through
  `apply_bot_proposal`, at the holding's version and the fund's confirmation
  when it was shown: if either changed in between, nothing is saved and the trade is confirmed
  again with today's figures.
- **One question at a time.** Whatever is missing (which of two lots, how
  many, the currency of a share not yet held, the price) is asked for in
  turn, the draft kept as an `asking` proposal no "yes" can apply. An answer
  is a reply to any of the draft's questions, or the next message soon after
  one that reads as an answer; anything else is a message of its own. A price
  given or answered in another currency is asked again, never converted.
- **Dates are read against today.** The router is told today's date, a day
  and month with no year is this year, and a confirmation shows the year of
  a trade dated in another one.
- **A first buy starts a holding from an empty opening entry.** The holding
  gets its price-feed symbol (".NS" for an Indian share), class and the
  owner's broker fund in its currency, all shown before the yes. It is priced
  at the buy, dated at the trade, until the feed prices it, so net worth
  counts it the moment the fund pays for it. A second first buy of the same share
  confirmed later goes into that holding, not a second one.
- **Undo is for the sender's last trade.** "undo last trade" proposes deleting
  the most recent trade the sender recorded, previewed the same way. Anything
  older is fixed in the app.
- **A large move asks about a split.** A traded holding whose value moves by
  more than 40% between its last two price days, with no trade between them,
  gets a question to its owner, once for that point: an unrecorded split
  would halve the value with the price. The move is read from the holding's
  own value history, not the feed's day change, which providers adjust for a
  split.
- **Not yet:** reading a broker's screenshot or statement, the Indian-sale
  tax follow-up and brokerage in the average per broker wait for the
  household's samples; transfers between a bank account and a fund in two
  currencies get their own plan.

## The price feed values a holding as it writes

The nightly feed read every holding's units first and wrote each value from
them afterwards, so a trade saved in between would have been written over
with the value of the old units. It now writes through one database function
that takes the holding's row lock and works the value, and today's value
point, from the units at that moment. A rupee holding is valued at the
household's stored rate, which the feed refreshes first, the same rate every
other rupee figure uses. A holding its trades sold to zero is not priced at
all; one without trades is priced whatever its units, so a zero typed by hand
values it at zero instead of keeping the last value.

A failed lookup's error is saved on the holding and shown beside its value,
with any API key blanked first (SHR-412): Twelve Data's key travels in the
request's address, and a network error quotes the address. The dividend feed
blanks its errors the same way, with the same shared function.

## Trades in the app

Most trades come in through Telegram; the app is where they are seen, and
where an older one is fixed or deleted (SHR-371). Nothing new is worked out
here: every figure a trade produces comes from the same database functions
the bot uses.

- **Check, then save exactly what was checked.** "Check" asks
  `preview_trade` (or `preview_delete_trade`) and shows its answer: units and
  average after, a sale's profit, the fund's movement, any warning. "Save
  trade" saves that trade at the holding's version the check was worked out
  on; changing any figure clears the check. If the holding moved in between
  (a trade from Telegram), nothing is saved, the form keeps what was typed,
  and checking again works from the holding as it now is.
- **Trades wait for the holding's own edits.** A saved trade reloads the
  holding, which would throw away edits not yet saved and make the next save
  of them stale, so the trade buttons are off until the holding is saved or
  its changes discarded. While a trade is being recorded or fixed, the
  holding's own Cancel and Save are hidden: under a trade's figures, "Save
  changes" would read as saving the trade, and the holding's own fields are
  locked, so no edit is made that the trade's reload would throw away;
  closing the editor on a trade being typed asks first. An open editor keeps the holding
  as it was opened: the screen's own refreshes (every few minutes, and after
  a refused save) leave it and whatever is typed in it alone, and only a
  trade made in it opens it afresh on the new figures.
- **A trade dated the day its fund was confirmed is asked about** (SHR-471).
  The form has no time, so only the member knows whether the balance they
  confirmed already held the trade; always moving the fund took its money
  twice. "Already in" saves the trade with a time one second before the
  confirmation (22:00 in Dubai at the latest), so the database's own rule
  leaves the fund alone, now and if it is deleted later; "Arrived after it" saves none, as before. A fix asks
  only when its date or fund changes. The time also places the trade before
  that day's trades that have none or a later one: a sale of shares bought the same day can
  then be refused, or show another profit, in the check. A mark of its own in
  the database would avoid that, for a migration; the case was judged too rare.
  The time also gives the trade's day at its exchange, which decides the
  dividends it earns ("Dividends are their own records"). Later than 22:30 in
  Dubai is the next day in India, hence the 22:00. A dollar trade already in a
  balance confirmed before New York's day begins (08:00 or 09:00 in Dubai)
  counts for the day before there: it can only have been made then.
  The bot doesn't ask yet: a trade told to it with no time still moves the
  fund. A move between a bank and a broker (SHR-492) follows the same rule.
- **The opening entry is fixed, not deleted.** Its units and average can be
  corrected; its date is where the history starts and stays. Undoing a
  holding's fresh start is not offered in the app.
- **A holding with buys or sales is not deleted.** The database refuses it,
  since their money moved through a fund; the editor says so and why, in
  place of a Delete that would fail.
- **Sold-out holdings are kept apart.** A holding sold down to nothing leaves
  the holdings table and the figures above it for a "Sold" fold: when its
  last units went and what its sales made. Buying it again brings it back.
  The freshness lines leave sold holdings out, since the price feed no longer
  prices them.
- **What sales made has its own figure.** "Profit on sales this year" sits
  beside the gains on what is still held, renamed "Profit not yet taken" so
  neither reads as the whole. It is in dirhams, each sale at its own date's
  rate (the dollar at the peg; the rupee at that day's rate, or the
  household's when none is kept), scoped like the screen's other figures (a
  shared holding's half in one member's view), and unknown rather than
  guessed when a rupee sale has no rate at all. Tax withheld and Indian sales
  still waiting for the broker's tax figure are said beside it.
- **Trades that did not load are not none.** If the trades never loaded,
  "Profit on sales this year" says so instead of "None this year", the
  editor says it couldn't load the holding's trades and offers no Delete;
  if the exchange rates never loaded, a rupee sale's profit is unknown
  rather than worked at today's rate. The figure also stays when every
  holding in view is sold.
- **An unconfirmed fund is said to be unconfirmed.** A fund nobody has set a
  balance for (both start at 0 on go-live) would otherwise warn on every buy
  that it is going below zero; the warning says instead that it has no
  confirmed balance yet.
- **Not in the app:** a fund's "brokerage in the average", which would
  re-average past buys if switched after trades exist; a trade's time of day
  and its note, which a fix keeps as they are.

## Dividends are their own records

The household wants to see dividends as passive income: what came in, what
is coming, and whether it grows into a real share of what it lives on
(SHR-366). The first part records them, the second their receipts and the
bot's question, the third the Dividends tab.

- **Not income transactions.** Recorded income feeds the Life plan's monthly
  saving, and the plan's return already includes dividends, so a dividend
  logged as income would count twice. Transactions also never move a
  balance, and a dividend paid into a broker's fund must.
- **Earned, expected, received.** A dividend is earned on its ex-date, at the
  units the trades say were held on the market days before it (a US trade
  confirmed after midnight in Dubai belongs to the day before in New York),
  from each holding's opening entry on. Units before that are unknown, so
  nothing earlier is estimated; past dividends are imported from evidence.
  What it should pay (expected) is kept apart from what arrived (received).
- **Withholding is a default, not a fact.** 30% on a US-listed share at the
  household's dollar broker, 20.8% on an Indian share held as a non-resident
  without a Tax Residency Certificate. Each holding has its own rate and a
  fee per share, since a US-listed share of a foreign company is withheld by
  its home country and a depositary may take a fee. A new rate re-works only
  dividends nobody has received or fixed.
- **Where it lands.** A broker fund says where its holdings' dividends are
  paid: itself (the dollar broker credits its cash) or an open account in
  its currency (Indian companies pay the bank account linked to the demat
  account). A dividend paid into a bank account moves no balance and is
  never asked about: it is presumed received 30 days after its ex-date (an
  Indian company must pay within 30 days of declaring) and shown as not
  checked until the company's credit intimation or a member's fix checks it.
- **Free sources, read whole.** Yahoo gives Indian shares' dividends and
  splits (bonus issues included), from the ex-date on, with no payment date;
  Alpha Vantage gives US-listed shares' dividends with every date, including
  declared ones, on a free key, at most five calls a night. Every check reads
  a share's whole history, so a gap of any length is caught up by one
  success, and an event is listed exactly when the latest successful check
  listed it. A failure, or an answer that does not read as a list, changes
  nothing.
- **The ex-date's share basis.** Yahoo adjusts past amounts for later splits;
  Alpha Vantage gives them as paid. Each amount is stored on its ex-date's
  basis, multiplied back by the splits the source had applied by the day it
  answered, so a split learnt of later never shrinks a dividend and one the
  source had not applied is never applied twice.
- **A moved date replaces, never doubles.** Only an event a check made after
  its ex-date still lists is earned. One answer that leaves an event out
  changes nothing; only two successful checks in a row count as the source
  dropping it. Then, if exactly one listed event of that share within 15
  days can have replaced it, that is decided once for the share, and an
  earned dividend nobody fixed moves to it unless the holding already has
  one on that date; anything else is asked about. An event listed again is
  no longer replaced.
- **One bad answer or holding stops nothing.** An answer with an item that
  cannot be read, or with no dividends for a share that has some, is a
  failed check. Two dividends on one ex-date are one dividend of both
  amounts. Each holding is earned in its own subtransaction, so one that
  cannot be done is reported and the rest are earned; a trade is never
  refused because its dividends could not be re-worked.
- **Trades re-work what was earned.** A trade saved, fixed or deleted, a late
  split included, re-works the holding's dividends from the day before it, in
  the same transaction. Earned dividends follow; received and fixed ones keep
  their figures and are asked about once, unless a member already kept them.
- **The holding first.** Every writer of a holding's dividends locks the
  holding first, then its dividends, then funds. The trade functions already
  lock the holding and re-work dividends through a trigger under that lock,
  and moved dates are decided before any holding is locked, so a trade and
  the nightly run may wait for each other but never deadlock.
- **A closed destination falls back to the fund.** Closing the account a
  fund's dividends go to never stops the fund's trades or balance; new
  dividends then land in the fund itself.
- **Received is a member's word.** A dividend becomes received when a member
  says it arrived, in the app or to the bot, or from the company's own
  credit intimation. Its figures are what was expected unless the member
  gives the broker's; the net is always worked out from them, never taken
  from the client. It is never dated after today: one recorded before its
  pay date arrived today, since a future date would count after every later
  confirmation of the fund, even one that already holds it.
- **A receipt moves its fund once, by the trades' rule.** Received into a
  broker's fund after the fund's last confirmed balance, it adds its net;
  before it, the confirmed balance already holds it. Nothing about the
  effect is stored: every change (a fix, a skip, a move to another fund)
  moves each fund by what the receipt adds now less what it added before,
  both against the fund's current confirmation, so a balance confirmed later
  takes the receipt in rather than counting it twice. A bank balance is a
  snapshot and never moves.
- **When the date cannot say, the member does.** An app confirmation is
  dated at the start of its day, so a receipt on the pay date with the fund
  confirmed on or after it, or one credited on the confirmation's own day,
  could be either side of it: the app and the bot ask whether it was already
  in that balance, and the answer places it.
- **Saved as shown.** Every change is checked first and saved only at the
  version and the fund confirmations it was checked against; anything that
  moved since is refused, and checked again, never saved on figures the
  member did not see.
- **The morning question.** Each morning the bot asks once about the
  dividends due in each broker's fund, of the holding's owner, or every
  linked member for a shared holding: one message per fund, with each line's
  sum, withholding and net. A "yes" or 👍 records them all or none, and
  answers every other member's question about them; "not yet" (or 👎) asks
  again the next morning; "no" leaves them for the app. Something changed
  since, and nothing is recorded: what still waits is asked about again. A
  question about a confirmed balance records on "no" too, so a bare answer
  counts for it only for a few minutes, not all day. A bank account's
  dividends are not asked about (above). It has its own switch in Telegram
  settings, on by default.
- **A dividend typed as income is not logged,** in a household with a share
  the feeds cover: the bot leaves it out and says where dividends live, so
  the money is never counted as both income and a dividend. In a message of
  several items only the dividend is left out. A household with no such
  share has nowhere else to record one, so there it is income as before.
- **What a member keeps stays kept.** "Keep as it is" adds to what was kept
  before: a feed amount, a trade change, a split on the ex-date, or that an
  added dividend is not the feed's one. The nightly run does not ask again,
  and a dividend kept apart from the feed's leaves the feed's own to be
  earned beside it.
- **The tab is cash flow, not a second return.** The Life plan's return
  already includes dividends, so the Dividends tab shows what came in and
  what is coming, never a yield added to net worth. Received is the last
  twelve months by credit date, with the presumed part said apart; expected
  is the next twelve months; both in dirhams.
- **Today's basis.** A past amount per share is divided by the splits after
  its ex-date (a split on the ex-date itself is already in it), so a
  projection at today's units never multiplies an old amount by a split
  that came later. A split a member has recorded as a trade counts before
  the feed lists it (a US share's splits are checked monthly); a feed split
  and a split trade of the same ratio within a month are the same split,
  counted once, and Needs you asks only about a feed split no trade shows.
- **One-offs are asked, not guessed.** A payment more than twice the median
  of the share's payments in the 24 months before it, with at least three
  of them, may hold a one-off part. Until a member answers, its excess is
  left out of projections; the answer then rules. Only the last 24 months
  are asked about.
- **Projections from the share's own rhythm.** A share pays yearly,
  half-yearly, quarterly or monthly when its ordinary payments over the
  last 24 months (or what the source covers, if less) come strictly within
  25% of that; otherwise it is irregular, and expected is its average a
  year, with no month. Each ordinary payment of the last twelve months
  recurs a year later at today's units, less withholding and fees, in the
  month its usual ex-date-to-pay gap gives, if that is within the twelve
  months: a dividend earned and not yet paid counts as earned, and its
  repeat a year on is paid after them, so Expected does not jump on an
  ex-date. A declared dividend replaces the nearest projected one within
  half the interval, never more than one. A share that has not paid for one
  and a half intervals, with nothing declared, may have stopped; one with
  too little history cannot be projected. Neither shows a zero expected or
  a yield: the row says why, and the headline says how many holdings are
  not projected. A sold holding has no yield either.
- **Dirhams by the day that fixes them.** An earned dividend at its
  ex-date's rate, a received one at its credit date's, a projection at
  today's. A rupee figure with no rate is not counted, and the total says
  how many were left out instead of counting them as zero.
- **Coverage, said once.** Each market counts from its holdings' earliest
  opening entry (or an earlier imported receipt). When that is under a
  year ago, the headline says "since" the date, and when the two markets
  start apart it says so. A market none of whose holdings has an opening
  entry records nothing and says so, as does each holding without one. The
  month chart starts where the record does, at most 24 months back: a month
  nobody tracked is not shown as nothing received. Beside spending, from
  three closed months of it: received over the last twelve closed months
  once there are twelve and every market's record covers them, else
  expected over a year at the average month.
- **Feed health is the members' to see.** `dividend_feed_status()` gives a
  member the last success, failures and coverage of the symbols their
  household follows, never the error text, which could carry a key; the
  nightly run also strips the key from what it records.
- **Three files of sums.** `dividendHistory.js` reads the feed (today's
  basis, one-offs, frequency), `dividendForecast.js` projects one holding,
  and `dividendSummary.js` turns them into the tab's figures in dirhams and
  scope. Each is pure and tested alone, and the screen only lays them out.

## Dividend tax years

Indian dividends paid to a member living abroad have tax withheld, and the
member claims some of it back in an Indian return each year (SHR-366's tax
years; `docs/superpowers/specs/2026-11-04-dividend-tax-years-design.md`).
The first part stores each member's returns, what became of their refunds
and the department's statements, and works out each year's figures in
`src/lib/dividendTax.js`. The screen comes in the second part.

- **The AIS for income, Form 26AS for tax credit.** The department's
  guidance is to rely on 26AS for tax credit where the two differ. Each is
  imported as its own statement, the AIS's dividend income from its annual
  dividend stream only, so the same dividend is never counted twice. A
  dividend or tax missing from a statement is "not reflected", never
  "cannot be claimed": income is reported from the household's own records.
- **The claim basis is set per year.** Domestic, treaty or manual, with its
  rate. A year without its own basis shows facts and last year's basis as
  reference, never an estimate made on it: the residence and documents a
  treaty rate needs are a fact of each year.
- **A surplus or shortfall, not "the dividend part of the refund".** The
  26AS tax credit on the year's dividends less the tax the return computes
  on them, signed, shown apart from the whole return's refund, which
  capital gains and other income also make up.
- **The refund stays in this panel.** Its principal is tax coming back, not
  income; its interest is income of the year it arrives. Neither becomes a
  transaction; the bank balance takes the credit at its next check-in.
- **What happened to a return is dated events.** A processing records the
  return's totals to date; credits and offsets are money that moved, added
  up across revisions; a failed refund moved nothing. A revised return keeps
  the earlier one's events, and cannot go back past a revision with events.
- **Shares, not holdings, are compared,** and every difference is shown to
  the paisa. Up to ₹1 per dividend is "within rounding", since companies
  round withholding differently. Anything more is offered possible causes
  (the neighbouring year, an extra deduction, presumed figures), else called
  unexplained: the check reports, it doesn't decide which side is right.
- **A tax year is the credit date's unless set.** A final dividend declared
  in March and paid in April is income of the March year; a member can move
  one dividend to the neighbouring year, saying why. A presumed dividend's
  year is provisional while its credit date is an estimate.
- **One person's return.** A shared Indian holding's dividends are listed
  apart, asking whose they are. A holding's owner is today's, so its past
  dividends move with it. A member with tax records cannot be removed from
  the household; deleting the household still deletes them.
- **No identifiers, no documents.** Notes and payer names with PAN-shaped
  text or nine or more digits in a row are refused. The AIS, 26AS, return
  and intimation are read in a working session, shown as a worksheet, saved
  through the functions on the household's go, and deleted. Only the
  service role imports a statement.
- **The screen (part 2).** "Tax years" closes the Dividends tab, in rupees
  as the department reckons them, never converted. One row per member and
  year says the year in one line: the dividends, how many differences the
  statements show (rounding is not one), and the surplus or the estimate.
  An estimate appears only at the claim basis set for that year, last
  year's shown beside as reference. A failed read of the tax records is
  said in the section and never hides the rest of the tab, and tax history
  still shows once no dividend-paying holding is left.

## Desktop first; phones tested later

The household uses Rokda on a desktop and through Telegram, and has not used
the phone layout (8 Nov 2026). Building every feature twice, desktop and
phone, cost a share of each feature's time and doubled the browser checks
for screens nobody opened on a phone.

- **Built for desktop, checked on desktop.** New work is planned, tested and
  screenshotted at desktop width only. Playwright's phone project is off by
  default; `PLAYWRIGHT_PHONE=1` runs it.
- **The phone layouts stay.** The screen-width rules (about 1% of the code)
  also keep the site usable in a narrow desktop window, and removing them
  would touch every screen for little gain. A change near them keeps them
  working, but nothing checks the phone until the product is built and phones
  are tested again, as one pass.

## What the outside review changed

In November 2026 the household had the whole codebase reviewed by a second
AI model (Codex), in six passes: security, money sums, the database's money
functions, the bot, the screens, and the tests and CI. Each finding was
checked against the code before anything changed, and each fix comes with a
test that failed first. The first group, security and the database:

- **The Telegram link code is stored as its digest.** Every member can read
  the household's roster, so a live code kept there could be sent to the bot
  by another member to link Telegram as its owner. The roster holds the
  code's SHA-256; the bot hashes what it is sent. The code is random, so the
  digest gives nothing away.
- **A password alone refreshes nothing.** The price refresh looked members
  up with the service role, which skips the database's second-step check, so
  it now asks for a session that passed the second step itself.
- **Edits are made at the version they were opened on.** A refund record now
  carries a version, like the return it belongs to, so an edit opened before
  a correction is refused instead of writing its older figures back.
- **Simultaneous "yes" answers do one thing.** Two first buys of one stock
  confirmed on Telegram take turns on the household, owner and name, so only
  one holding is made; the same transfer confirmed by both members locks its
  two accounts first, so it is recorded once. (A first buy in the app racing
  one on Telegram is not covered yet.)
- **A "yes" is to the question as it was shown.** An autopay question keeps
  the account and category it named, and each morning's reminder updates
  them to the bill as it is that day; only a message that named the current
  account answers it. If the bill has moved to another account or category
  since the question that was answered, nothing is recorded, the bot says
  why, and the question stays open to be asked again the next morning, so a
  payment is never left unasked about because the bill was corrected. If it
  has come off autopay, nothing will ask about it again, so the question is
  closed, every member's copy with it, and the bot points to Mark paid.
- **Rules hold in the table, not only in the functions.** A received
  dividend needs all four of its figures, since the data imports write
  through privileged SQL.
- **A step and its follow-up happen together.** "Not yet" cancels the
  question and clears its dividends' asked marks in one call, so the promised
  reminder is never lost to a half-done change.

The second group, the bot's own retries. Telegram delivers a message again
whenever the bot does not finish it, so each of these comes down to the same
rule: an update either does its whole job or is handed back for Telegram to
retry, and a retry repeats nothing and decides nothing afresh.

- **A receipt is kept, or tried again.** A photo whose download or storage
  failed used to be captured without it, so a photo with no caption ended
  with nothing saved. Now the update is handed back; nothing has been
  written by then. A file over the 20 MB a bot may download is said instead.
- **A trade question nobody received is asked again.** One Telegram
  refused, or whose message could not be recorded, left a draft no reply
  could reach. Now the update is handed back, and the draft remembers the
  message that made it, so the retry asks again rather than reading that
  message as the answer.
- **A correction unbinds the old question.** Correcting an expense clears
  the question that showed the old figures in the same write, so a "yes" to
  it records nothing; only the question about the corrected figures can.
- **A bare "yes" delivered again answers what it first meant.** When a bare
  "yes" or "no" is about one question or entry, that target is recorded with
  the update before anything is done, so a retry answers it, never a
  question asked or an entry captured in between. (One that was about
  nothing is not recorded yet, so its retry is read afresh.)
- **A failed member lookup is not a stranger** (SHR-436). It was read as
  "not linked", so a linked member was sent the linking instructions and
  their receipt never reached the Inbox. A message or a reaction is handed
  back; a tap says it couldn't check, as the other taps do.
- **A command's answer is sent, or tried again** (SHR-436). Telegram can
  refuse a send without anything failing, so a brief (typed or /brief) refused for now was
  marked done with no answer. A refusal for now hands the update back; one
  for good (the member blocked the bot) does not, as with reminders. /undo's
  answers follow the same rule (SHR-462, "The bot: commands and linking").
- **Record is offered only for details that were saved** (SHR-436). The
  first item's details failing to save still showed them with Record,
  though the Inbox held only the message. Every item whose save or lookup
  failed is named in the reply instead, and none is shown with buttons.

The third group, the app's money sums: figures that read wrong.

- **One rule settles a reminder.** Four copies of the rule for what pays a
  bill or brings in an expected income each dropped a different condition.
  There is one now: a posted record (not a planned one), moving money the
  reminder's way, on its account and in its category when it names them (a
  transfer, or a split record with a line in it, counts as in it), its
  owner's or shared, within its window and within 20% of its amount. It is
  stricter than the bot's own check, which ignores direction, owner and
  whether a record has posted. Mark paid starts the payment on the bill's
  own account, so it settles the bill. A planned salary is no longer moved
  into a closed month and counted as that month's pay.
- **The chart says what it leaves out.** A day on the portfolio chart sums
  the holdings held then: one bought later counts from when it was added,
  so the line steps up on the purchase day, as the portfolio did. A holding
  held but with no value recorded for a day is left out of it, and the
  chart names it. A stored day is read as a calendar day everywhere, so
  nothing changes at 04:00.
- **The dividend forecast holds only the next twelve months.** A
  declaration paid after them is not counted in them; fees never make a
  receipt negative; an earned dividend from before a split counts on
  today's basis; "next" is the earliest payment; figures keep four places
  until they are shown; and a member's withholding rate comes from their
  own figures.
- **Money is summed in fils and rounded as the database rounds.** A goal
  paid in full is covered, not short by a floating-point crumb, and a loss
  rounds the same way as a gain. A goal dated after the Life plan ends is
  beyond the plan, not paid.
- **Tests test what their names say.** The time-zone test runs in each
  zone, and the others are named for what they check.

The fourth group, the screens: what a member sees and does.

- **What is saved is what is shown.** A Check that comes back after the
  figures changed is dropped, so Save never records figures no longer on
  screen; a retry after a failed split or link runs only that step, never
  adding the record twice; and a quick action, a deleted account or a
  failed history read says what happened, instead of reading as done or as
  empty.
- **A failed read is not "none".** Accounts, Net worth and Overview say
  what could not be loaded, with Try again, as Planning and Dividends do;
  no month is closed on a total missing what failed, and "Day one" is only
  for a household with nothing recorded.
- **What a member is doing is theirs.** A background refresh no longer
  replaces a name or rate being typed, a note deleted elsewhere keeps the
  open draft, two Telegram switches flipped together each save only
  themselves, and the concentration cap saved is read back.
- **"Today" moves.** Every screen shares one clock that moves at midnight in
  Dubai and with each refresh, so a page left open does not count from the
  day it was opened.
- **The keyboard reaches everything.** A holding opens from a button in its
  name, Overview's links are real links, and every editor field has an
  accessible name.

The fifth group, the tests and CI: checks that could pass without checking.

- **A database test fails on an unknown.** In SQL a condition that comes out
  null is not true, so an assertion written `if x <> y then raise` passed
  whenever `x` was missing. Every assertion in the two database suites is
  written `if (...) is not false then raise`, and a test of the suites
  refuses the old form.
- **The FD accrual's loop is tested.** A stand-in for the database lets the
  test run the job over several deposits, so dropping one, stopping at the
  first failure or miscounting fails it.
- **The release check fails on what it could not see.** In release mode, a
  declared Edge Function whose `verify_jwt` or serving status the platform
  did not report fails the check instead of passing on its source, the row
  says which field is missing, and the check does not wait for a deploy to
  fix it.
- **Production is compared with what the migrations build.** After a
  release, every function, column, constraint, index, policy, trigger and
  view on production, what signed-out and signed-in callers may do with
  each, and the receipt photos' policy and bucket, are compared with a
  database built fresh from the same commit. A change made by hand in the
  dashboard, such as a guard trigger switched off or a function opened to
  signed-out callers, fails the check even though the migration history
  still matches. Line endings are not counted: 53 functions were applied
  from an editor that saved Windows line endings, and the code is the same.
  The scheduled jobs are checked against this project on every release too,
  not only after a recovery.

### Round 2

In November 2026 the same review ran again on the fixed code, to check that
the fixes held and find what they missed. Its money-sums pass found six more:

- **A split receipt settles a bill by its line in the bill's category.** It
  was measured whole, so a 1-dirham rent line on a 1,000 receipt paid a
  1,000 rent bill. A transfer, which has no lines, still counts whole. A
  bill paid by one record split across categories (rent and a service
  charge, say) is measured by its own category's line, so its reminder's
  amount should be that line. (The bot's own "was it paid?" check still
  reads a split record's category only, not its lines.)
- **"The next twelve months" holds only what is paid in them,** earned
  dividends included. One paid later is still owed, and Coming up lists it.
- **Cash cover gives no verdict when both sides are unknown.** With a bill
  that has no AED amount and an account with no conversion, it says it can't
  tell, with both reasons, instead of "short by at least".
- **A month of only transfers is not a month of records.** Nor, in one
  member's view, is a month of only the other member's own records. Either
  read as a month of nothing earned or spent, which cut the averages built
  on the months: the Life plan's, Insights' "vs average" and the bot's
  unusual-spend nudge, and the Dividends tab's spending equivalent.
- **Money is rounded as the database rounds.** Half a fils or a paisa
  rounds away from zero, and a goal's linked accounts are added before the
  total is rounded, so two halves of 5,000.01 are not 5,000.02.

Its security and database passes found no way into another household's
data, and these:

- **A link code is never kept, even from a linked account.** Sent from
  Telegram that is already linked, it is answered there and then, and never
  reaches the AI service or the inbox, where the other member could read it.
  A code is checked for expiry when it is redeemed, not only when it is
  looked up.
- **A dividend added twice is recorded once.** The app names a dividend it
  adds when the form opens, so a save sent again after a lost answer finds
  the first; a check that finds it says it was saved already.
- **A holding with received dividends cannot be deleted.** Received and
  presumed dividends are tax records, and received ones moved money; keep
  the holding (sold to zero, it moves to Sold). The editor offers no Delete
  for one, as for a holding with buys or sales.
- **Money is a number.** Postgres accepts NaN and infinity as numerics, and
  NaN passes every "not negative" check; trades, dividends and every fund
  move refuse them, and a balance or a record's amount cannot hold NaN.
- **A correction moves whole cents.** A dividend's cash, and a trade's, is
  rounded to cents on its own, and a fix moves the difference of the two
  in cents, so a fix then a skip, or a sale fixed then deleted, leaves no
  stray fils.
- **The bot's access is granted, not assumed.** It reads its webhook secret
  by an explicit grant, as the scheduler's, rather than by the platform's
  defaults.

Its bot pass found three more about what the bot says happened:

- **A reminder is "sent" only when it arrived.** Telegram can refuse a
  message without an error (too many at once, say), and every scheduled
  reminder was recorded as sent regardless, so it never went again. Now it
  is recorded only when every member it was for got it; otherwise the next
  run sends it again, to both, since a repeat beats a reminder nobody got.
  A refusal for good is not tried again: a member who blocked the bot, or
  whose chat is gone, would otherwise have the other member sent the same
  reminder every day. The weekly brief, the monthly review and the balance
  check-in run on their own day only, so each may still go out on the two
  days after, while unsent for that week or month.
- **"Captured" counts only what was saved.** A message of several expenses
  whose second failed to save was answered "2 expenses captured". Now the
  reply counts what was saved and names what wasn't, to be sent again.
- **An amount is read however it is grouped.** "Paid 1,00,000" and "paid
  1,000,000" answer an autopay question; a grouping that is neither is not
  guessed at.

Its tests and CI pass found the release check itself short in places:

- **The release check compares what the bot and the jobs may do,** not only
  members, whether receipt storage still enforces its policy, and what each
  scheduled job runs and when. A job pointed at the wrong function or moved
  to another day used to pass.
- **A database address it can't read safely is refused,** rather than handed
  to psql whole, where a parse error could print the password into the
  public log.
- **A function declared and never built or deployed is named** and fails,
  on a pull request as on a release: no deploy can supply it.
- **A test checks what its name says.** The theme test passed with no theme
  button on the page.
- **Nothing runs signed out.** `approve_intake` kept the access Postgres
  gives everyone to a new function. It runs as its caller, who signed out
  can see no Inbox row, so nothing could be approved that way; the access is
  taken away all the same, and a test now fails if any function in `public`
  or `private` can be run signed out.

Its screens pass found these:

- **A form saves what it was opened on.** A refund record's version, a
  dividend's tax year's version, a budget's month and a holding's row are
  fixed when the form opens. A background refresh used to hand a refund
  record the partner's newer version, so a note change overwrote their
  correction; a budget editor left open past midnight at a month's end saved
  into the next month; and a holding deleted by the partner while open took
  the editor and its draft with it, where now the draft stays, says why, and
  offers only Close.
- **A first read that failed is not none,** on four more tabs: Budget,
  Investments, Statements and the Inbox say what couldn't load and offer
  Try again, rather than "0 spent", "No holdings", every statement not
  matching, or "Inbox zero".
- **Typing during a save is kept.** The household's name and rupee rate are
  set to what was saved only if the field still holds what was sent.
- **Smaller ones.** The Investments chart no longer goes blank when its
  range shortens under a picked point. Overview's section links are real
  links. The scope and currency choices say which is pressed. On Money's
  review tab, Try again and Refresh read the goals and plan again too.

## Retired columns and indexes go

Columns kept "unread" when a feature changed still had to be read past in
every migration, fixture and review, and the outside review's cleanup pass
listed them (SHR-383). Nothing in the app, the bot or the database's
functions used them, so the migration `retired_columns` drops them.

- **The columns:** the withdrawal rate and its Custom copy, Forecast's four
  baseline columns, and the debt plan's card-usage answer (all superseded by
  "Five Planning tabs" and the debt payoff page); an account's closing note,
  which nothing asked for or showed; and a statement's saved Rokda spend and
  its question message ids, which nothing wrote or read since questions are
  kept with their chat. Planning had no baseline values worth archiving, and
  the one closing note said only that the account was closed.
- **The indexes:** thirteen single-column `household_id` indexes, and the
  holding history's `holding_id` one, each a copy of the first column of a
  full index on the same table (a unique key, or the `(household_id, ...)`
  index every household foreign key has). Their scan counts were small and
  the planner uses the wider index instead.
- **One stays.** `holding_trades_proposal_idx` sits beside a unique index on
  the same column, but that one is partial, and the rule tested in "fk
  indexes" is that a foreign key has a full index of its own.

## Large files are split by what they do

The outside review's cleanup pass (SHR-383) split the files every later task
had to read whole: the bot's webhook and its tests, five large screens or
modules, and the three tab stylesheets. The splits are moves; what each
part does is unchanged.

- **A screen keeps its state, its checks and the order things happen in.**
  Its form as data (what it opens with, what is wrong with it, the row a
  save writes) is in `src/lib/<thing>Form.js` with tests of its own, a save
  with several database steps in its own module beside the screen, and each
  large section in a component of its own.
- **Each tab's styles are in its own stylesheet,** imported by the tab's
  screen; what the tabs share stays in `Money.css`, `Wealth.css` or
  `Planning.css`. The shared one is imported before the tabs' screens, so
  each tab's rules still come after the shared ones, as they did inside one
  file. The split was checked by recording every element's computed style
  on every tab, with a drawer open on three, on a desktop and a phone, before
  and after: nothing changed.

## What the feature review changed

In November 2026 the household looked at which features it had used, by
counting what each had recorded. Several had recorded nothing. Two of them
were not unwanted, only out of the way:

- **A month is closed from its review.** No month had been closed, so there
  was no net worth history. The close was the last of the review's checks
  and was done on another page (Wealth → Net worth). The review now closes
  the month itself, at any point: the checks still open are named beside the
  figures, not in the way, and can be finished after. That is safe because a
  close records only the balances; the month's income and spending are
  always worked out from its records. The balances are the exception: an
  account not confirmed since the month ended goes into the close as it
  stands, and a closed month can't be changed, so the form says which those
  are. No close is offered while the accounts or holdings never loaded. Net worth keeps its own Close, the
  same form. This revises "A month is reviewed, then closed": the order is
  advice, no longer a gate.
- **A merchant is remembered in the Inbox.** With 78 merchants seen three
  times or more the household had no rule, because a rule was offered only
  when a saved record was moved to another category, which nobody did. The
  Inbox's editor now offers "Remember this merchant", unticked, for an
  expense with a category chosen whose merchant no rule covers. The entry is
  approved first and the rule added after it; a rule that can't be added is
  said, with the entry kept approved. The transaction editor's offer
  ("A correction can remember its merchant") stays as it was.
- **Only an expense waits in the Inbox.** Four of the entries rejected there
  were never expenses: a question the AI service could not read, a
  correction with nothing to correct, a note. The Inbox holds entries
  someone can approve, and each has an amount. So a message the AI service
  could not read, with no digit and no photo, is answered and not kept
  ("nothing was saved; send it again in a minute"), and one read in full
  that holds no expense, income or refund is set aside with a reply saying
  how to send one. Anything else is kept as before: a message with an amount
  that could not be read, an answer from the parser that could not be used,
  and any photo, since a person can read those. A message the router called
  an expense always reaches the parser, which reads an amount in words.
- **One date for the undated entries of one message.** Bank SMS pasted a
  week's worth at a time carry no dates, and 19 of 55 approvals had each
  waited for its own. The Inbox offers the undated entries of one message
  that read cleanly otherwise together, for one date. The date field starts
  empty, because the day the message was sent is only when it was pasted;
  giving the date is the person's confirmation, and each entry is approved
  as confirmed. Entries paid on different days are opened one at a time, as
  before.
- **An undated entry already recorded is marked.** One paste a week after
  the first repeated many entries already recorded, and nothing said so:
  its undated SMS were dated the day of the paste, a week from the records
  they repeated, past the 3-day duplicate check. An undated entry is now
  checked against the two weeks up to the day it was pasted: the same card,
  the same amount to the fils, the same kind (an expense never matches a
  refund), and a merchant starting with the same word once the bank's
  additions are taken off, or the same two words after a generic first one
  ("Al", "Dubai", a payment service) (lib/alreadyRecorded.js, which the bot
  shares). Each record answers for one entry at most, and never for a
  record made from another entry of the same message, so two real fares of
  the same amount are not both taken for one. The Inbox marks it, names the
  record, leaves it out of the batch date, and sets the marked entries aside
  at once; the bot's reply after the paste says how many. Checked read-only
  against that paste, it marked most of the repeats and none of the entries
  kept; a repeat whose original was not recorded yet, or which the bank
  named differently, is left to a person.
- **A pasted batch is finished in Telegram.** Every paste of several
  entries ended in a trip to the Inbox. Now the bot answers with a numbered
  list of the entries it read in full (up to 20) and takes a reply to that
  list: "all on 2 Oct", "1-5, 7 on 2 Oct", "drop 4". A day is required
  whenever a listed entry had none in the SMS, and never put over a day the
  SMS gave: "all on 2 Oct" dates only the undated, and a list whose entries
  all had dates takes "all" alone. A day and month is the latest such day
  not after today, but a paste covers recent days: a year back is taken
  only within the last two months ("28 Dec" said in January), and any other
  day ahead is refused as a slip, as is a day after the paste. An entry
  whose line no longer reads as the list showed it (changed in the Inbox
  since) is left there, so a reply never records an amount it was not
  shown. Entries already recorded, or missing
  something, are named and left in the Inbox; only the person who pasted can
  answer, and only by replying to the list (an unaddressed "all on 2 Oct", a
  bare "yes" or a 👍 is told how), so a second paste can never take the
  first's reply. Each entry goes through approve_intake as the Inbox's do,
  marked as confirmed only when the person gave its day, and is checked for
  a repeat again on that day first, leaving out records the same reply just
  made. A number not on the list refuses the whole reply. Each listed entry
  is bound to the list through the confirm_chat_id and confirm_message_id an
  entry's own "reply yes" prompt uses, so no table changed; a message of one
  entry keeps that prompt. Changing a category, amount, card or merchant
  stays in the Inbox.
- **A statement is asked about once, and reminded once.** In a month the
  daily statement question was most of what the bot sent: four statements
  left waiting were asked about every morning, to the card's owner. The
  household reconciles statements by sharing them in a Claude session, so
  the bot has nothing to collect; it only says one has closed. It now asks
  the morning after the close and reminds once three days before the payment
  is due (ten days after the close when no due date is set), then stops; the
  statement stays open in Wealth -> Statements. "not yet" and "sent" are
  answered with that, no longer with "again tomorrow". A shared card's
  questions still go to both members, a personal card's to its owner only,
  as before.
- **Only a category with no subcategories is chosen.** Of the 20 categories
  changed on approval, 10 were a group ("Food & Dining", "Transport")
  guessed where one of its subcategories was meant, and 7 were Shopping
  taken as the fallback for food. A record is now filed only under a
  category with no active subcategories (lib/fileableCategories.js, which
  the bot shares): the bot is offered those, named "Group › Category", and
  a group it names anyway, or one a merchant was filed under before, is not
  taken, so the entry waits for a person to choose. The parser is told that
  a Shopping category is never where food or drink goes. The Inbox and
  Overview list subcategories only; the transaction editor asks for a
  subcategory once a group is chosen ("Choose…"), refusing to save the group
  itself. A record already filed under a group keeps it ("General"), and a
  household rule is followed as written. A group whose subcategories are
  all archived is filed under itself, as Shopping now is.
- **Categories tidied with the household.** Categories with no budget, no
  bill and no use in months were archived (a finished trip, a cancelled
  subscription, a one-off licence, a trading loss now told by the trades),
  and a small drinks category merged into eating out, with what was drunk
  kept in a record's note. Categories never used but holding a monthly
  budget stay: they are lines of the plan. Insurance categories stay too,
  for premiums still to start.
- **One morning message instead of many reminders.** Each reminder that
  needs no answer was its own message: a bill not seen, a card due, a budget
  passed, cash cover, unusual spending. The morning check now gathers them
  into one message per person ("Good morning. 3 things today:"), sent only
  when there is something to say (checks/digest.ts). Each line keeps its own
  rule for when it is due and its own record that it was sent, and goes to
  the people its message went to before, so a personal card stays in its
  owner's digest. A line is recorded once everyone it was for received
  their message; one that did not reach someone comes again the next
  morning, as before. On a Monday the lines follow the weekly brief, and on
  the 1st the monthly review and each member's balance check-in are one
  message, the lines after them, so that morning is still one message. The
  questions (autopay, dividends, statements, a split) stay separate: each
  answer is tied to its own message. A morning longer than Telegram takes
  (4,096 characters, refused for good) goes in parts, broken between lines,
  and is recorded only if every part arrived; a record the database refuses
  is not counted, and the lines gathered are sent even if another check
  fails.
- **A missing category or card is chosen in Telegram.** An entry read in
  full but for its category or card waited in the Inbox for one tap there.
  The bot now asks with buttons under its reply (choices.ts): six
  categories, the merchant's own first and then the household's most used,
  subcategories only; or the cards and accounts that take spending, the
  sender's first; and "In the Inbox". Category is asked before card. A tap
  saves the choice and turns the message into the usual "reply yes" prompt,
  so the person still sees the whole entry before it counts; one with no
  date in the SMS waits in the Inbox for the day. After a pasted list, up to
  three such entries are asked about. A button carries the entry's and the
  choice's ids, written compactly for Telegram's 64 bytes, and nothing in it
  is trusted: each tap must be the member's own pending entry and a
  category or account of their household. Telegram sends taps only to a bot
  registered for them, so the webhook is registered again with
  "callback_query" after this ships.

## The shell, and fewer words

The revamp audit (November 2026) found the same things on every screen, and
the household asked for fewer words and a cleaner, more professional look.
The shared pieces now do this for every screen at once:

- **A title on every screen.** Money, Wealth, Planning and Settings open
  with their name as a title, where a small spaced-out label sat.
- **Labels in sentence case.** The 21 styles that set labels and table
  headers in spaced-out capitals now use plain sentence case.
- **The sidebar runs the full height,** with the household and currency
  switches under the menu and the account at the foot. The phone layout is
  unchanged.
- **Technical details leave everyday view.** The build id moved to
  Settings → Household → About. "Loaded 14:32 · Refresh" became "Refresh",
  with the time on hover and still announced to screen readers.
- **At most one line of help per block.** Anything longer (how a figure is
  worked out, why it may differ, what a feed does) sits behind "How this is
  worked out", a closed disclosure. *(Its component was replaced by the
  kit's (i) and is gone, SHR-440.)* Warnings, errors and statuses never go
  there; they stay in view. This PR moves the longest
  passages (Budget's household share, the Investments feed note, Settings →
  Household's currency and members notes, the planning basis line, the Life
  plan's assumptions); each screen's own PR trims the rest.

## Overview: the decisions first

The revamp audit found Overview's title ("3 things need a decision") above
a chart, with the decisions beside it, net worth below the first screen and
the next 30 days as two half-empty boxes. Now, under the title and its data
quality line: the period's figures with net worth as the fifth, then Needs
attention beside the next 30 days (one row a bill), then the chart at half
its height (months with no records in a thin slot) beside categories, then
recent records and accounts. A figure against nothing says "new" in grey
instead of a coloured rise. Assets, liabilities and the 12-month change
moved off Overview to Wealth → Net worth, a link away; the runway stays as
net worth's one line of help. No figure is worked out differently.


## The revamp: the look and the shell

- **An independent review set the plan.** The household asked for a fresh
  view of the whole app. A separate review of every screen and the bot,
  with a clickable prototype built from it, was adopted as the plan for the
  rest of the revamp (SHR-385); `design/prototype/` replaces "Command Center
  v3" as the reference for the look. The review is kept privately, because
  it carries the household's own notes.
- **Graphite and iris, with Geist.** Three looks were compared on the real
  Overview: graphite and iris with Geist, the same palette with the old
  fonts, and the old look. The first was chosen. The old gold accent and
  amber warnings were almost the same hue, so data, buttons and warnings
  read as one colour; iris has no money meaning, which leaves green, red and
  amber to mean status only. Today's token names point at the new values,
  so screens not yet rebuilt take the new look at once.
- **Light or dark follows the device on a first visit**, then the choice
  made in the app.
- **The Inbox is in the sidebar, with its count**, because it is the queue
  worked every day. It opens Money's Inbox tab until it has a page of its
  own; the Money screen announces the count when an item is approved, so the
  sidebar follows without asking again.
- **Display currency, light or dark and sign-out are in one account menu**
  at the foot of the sidebar: they are changed rarely, and the household
  switch, used often, stays at the top as "Showing".
- **The refresh button shows the time it last read**, as an icon and a
  time, with the full "Loaded …" as its hover and for screen readers.
- **On a phone** the menu is one line of words that scrolls sideways, and
  the household switch and the account fold behind one button, as before.

## The revamp: the shared kit

- **One kit for every rebuilt screen** (`src/design-system/kit.jsx`): card,
  figure strip, chip, warning row, info button, month stepper, segmented
  switch, on/off switch, fold, empty state, banner with "Try again", drawer,
  progress bar, stacked bar and ranked bar list, plus the table's look
  (`.ds-table`). Screens compose them and do not restyle them, so a chip or
  a warning looks and reads the same everywhere. Their classes are prefixed
  `ds-`, so the new look never meets a screen's old classes while screens
  are rebuilt one at a time.
- **What each piece says and how it answers the keyboard is pinned once,**
  in its tests: a card is a region named by its title; the info button
  opens in place and closes on Escape with focus back; the stepper's arrows
  are "Previous month" and "Next month"; a switch is a switch; the drawer is
  a modal dialog that holds focus, closes on Escape and takes the editor's
  own "Discard changes?" check.
- **The charts the prototype adds** (trend line, paired columns, dated
  strip, year bars) are built with Overview, the first screen to need them,
  rather than ahead of any screen that uses them.
- **A gallery of the kit** opens at `/kit` in development, or in a build
  made with `VITE_KIT=1`; production builds leave it out.

## Overview, the cockpit

- **The prototype's Overview, from the kit.** Net worth beside the period's
  figures; To do beside the next 30 days; income and spending beside where
  it went; the Plan strip; recent transactions. Every figure is one the app
  already works out elsewhere: the budget's track is Budget's
  (`monthBudgetTrack`), the cash cover is the bot's morning check over 30
  days, Where it went and What changed are Insights', and the Plan strip is
  Planning → Plan's (`usePlanFigures`, moved out of the Plan tab so both use
  one computation).
- **To do is the one list** (`lib/todo.js`): Needs attention's items, the
  latest statement to check on each card, dividends' questions and goals
  short of cash. A button is named for what it does, and opens the place the
  job is done; a record to review keeps its quick actions in place, and
  Mark paid opens the transaction editor filled from the bill, as Recurring
  does (`billPaymentInitial`). A category running high is a finding, not a
  decision, so it moved to What changed. A card with several unchecked
  statements is one row, the latest, saying how many older ones wait.
- **Where it went is this month, net of refunds.** The design said it would
  stay before refunds, as the old spending list was. Its tick is the
  category's usual month, which Insights works out net of refunds, so the
  bars are counted the same way: a bar and its tick agree, and both agree
  with Insights and Budget. It no longer follows the period switch.
- **What left Overview:** the change against the same days of the last
  period under each figure (the six-month chart carries the trend); runway
  (the Plan strip's cash reserve says it in months of spending); the
  Accounts list (Wealth has it); the gross spending total; and the data
  quality section, now a chip that opens the same checks.
- **Overview reads Planning's records too**, for the Plan strip; while they
  load, only the strip waits, and a tile whose records failed says so. The
  strip's figures are in dirhams, as Planning's are, and say so; it keeps the
  Plan tab's warnings (Provisional, an assumed year, someone not in the
  plan, an unvalued account in the reserve) as chips, and under one person
  marks the figures that are the household's.
- **The fresh review of the cockpit** changed these:
  - **Mark paid is dated the day the bill was due**, so the payment settles
    it; dated today, a bill more than a few days late stayed "Late". Pay is
    **Mark received**.
  - **What changed is Needs attention's pace check** (spent so far against
    the usual month pro rata), the finding that left To do, not Insights'
    whole-month comparison, which misread a month in progress.
  - **The cash cover is the household's whoever is shown**, as the bot's
    morning check is, and counts what falls due from today: a bill already
    waiting (an autopay not confirmed has usually left the bank) is not
    counted again.
  - **One person's view** draws no net worth trend (the closed months are
    the household's) and no budget track (the budget is the household's),
    and lists only that person's and shared cards' statements.
  - **Statements and dividend questions** come only from records that
    loaded, as their own tabs guard.
  - **Recent** names a split record's categories and marks one needing
    review; **Next 30 days** shows every bill on request, not only the first
    five; the editor's notice after a save shows on Overview as on Activity.
- **On a phone** the cockpit is one column, so To do follows net worth and
  the month: within the first two screens rather than the first. Tables
  scroll inside their card rather than widening the page.
- **Activity and Overview open a record the same way** (`RecordEditor`).

## Money: Activity and Recurring like the prototype

The revamp's phase 4a (design note `docs/superpowers/specs/2026-11-15-money-design.md`).

- **Each tab's controls are in the page header**, beside Refresh, as on the
  prototype: a tab draws them into a slot Money's header holds
  (`money/MoneyTools.jsx`), so they stay with the state they act on.
- **Activity shows this month by default.** It showed every date, which the
  prototype and every other Money figure do not. The month is in the
  address and Budget shares it, so a switch of tab keeps it; a link's range
  that is one whole month is that month, so the stepper lands on it.
- **A category is chosen in place** for a record with none. It is saved only
  while the record still has none, so a category set elsewhere meanwhile is
  never overwritten, and goes into the record's history as the editor's
  change would.
- **One person's view shows their part** of a shared row, with the whole
  beneath, so the amounts add up to the totals above them. It showed the
  whole with the part beneath.
- **Merchants moved from Insights** into Activity. It is the month's
  spending as a whole, so Activity's filters are not offered there.
- **Recurring's monthly figures are a month's share.** They added each
  schedule's amount whatever its cadence, so a yearly bill counted in full
  every month; a paused schedule counted too. Now a yearly bill is a twelfth
  of itself and ended and paused ones are left out (`lib/recurringTotals.js`,
  the app's alone, so the bot's shared schedule logic is unchanged).
- **An autopay bill past its date reads Not confirmed**, in amber: with
  nothing recorded the money most likely left on time and the record has not
  arrived. A manual bill stays Late, in red. Paid and Received replace
  Posted. Only the app's words changed; the bot's are phase 8.
- **Recurring follows the person shown**, as Overview's Next 30 days does:
  the other person's own schedules are left out and a shared one counts half.
- **The fresh review of 4a** changed these:
  - **A schedule past its last date is ended only once nothing is left to
    mark.** A bill ending on the 10th whose payment on the 5th was unpaid sat
    in the Ended fold with no Mark paid while To do called it late; it now
    stays among the bills, and counts to mark paid.
  - **Mark paid on Recurring dates the payment the day the bill was due**
    when it is late, as Overview's To do does, so the payment settles it;
    dated today, a bill more than a few days late stayed Late.
  - **A paused schedule reads Paused** and offers no Mark paid, as the strip
    and To do already leave it out.
  - **Spent keeps its sign**: refunds that outweigh purchases are money back.
  - **A linked refund has no category to choose in the list**: it is filed
    under its purchase's, and the database refuses one of its own.
  - **A merchant chosen on Merchants opens its records with no other filter
    on**, since that view offers none to see.
  - **A link's whole month is shared with the other tabs**, as a month chosen
    on the stepper is.
  - **Possible duplicates are worked out once for the whole ledger**, by
    grouping, rather than each row against every record on every keystroke.

## Money: Budget like the prototype, and Insights retired

The revamp's phase 4b (design note `docs/superpowers/specs/2026-11-15-money-design.md`).

- **Budget's month is the prototype's.** The figures are the same ones
  (`budgetGroupSpend`); `lib/budgetTable.js` lays them out as the table:
  group header rows with Other for spending no line holds (as the year view
  already did), and one row for a group with one budgeted line, counting the
  whole group, so a purchase filed under the group still counts.
- **The verdict is new.** Over by an amount past the limit; over pace when
  the share of the limit spent is more than ten points ahead of the share of
  the month gone; on pace; within budget once the month is over. It replaces
  the sentence that said the same at more length.
- **Usual is over six months**, the same average Overview's What changed
  used and Insights showed (the design note's decision 4), not the
  prototype's three. "+N%" shows once a month is ten per cent or more above
  it.
- **A limit is typed in place** for its month; the editor stays where a
  budget is set for the whole year or deleted, and opens from a line's
  records. Text with no number in it is left as it was, not saved as 0.
- **The year view lost its two charts**: net saved each month and saved so
  far. Overview's months show income, spending and what was saved, and the
  grid's last rows give both figures.
- **Insights is retired.** Its usual month is Budget's Usual column, its top
  merchants Activity's Merchants view, and what moved Overview's What
  changed. An old link opens Merchants for the month it named.
  `notableMoves` stays in `lib/insights.js`: the bot's spending check uses
  its mirrored copy.
- **The fresh review of 4b** changed these:
  - **The pace says nothing until a third of the month has gone.** Rent on
    the 1st put most households "over pace" for half of every month; Budget's
    projection always waited the same third (`monthPace`'s `canProject`).
    Over by an amount still shows at once.
  - **A limit is saved only when its text was changed**, and shows pence
    when it has them: passing through a limit of 1,200.50 saved 1,201.
    Only a plain amount is taken; "1e3", "-500" and "1.5k" are refused.
  - **A "· general" line lists only what was filed to the group itself**,
    with no link to Activity, whose category takes in its subcategories.
  - **Other keeps its sign** when refunds filed to the group outweigh what
    was spent there, so the rows add up on screen.
  - **"+N%" shows from ten per cent above the usual**, as written above.
  - **Test figures are generic**: a category named after a real place and
    two amounts that read as real ones became generic.

## The Inbox, its own page

The revamp's phase 4c (design note `docs/superpowers/specs/2026-11-15-money-design.md`).

- **The Inbox is a page, `/inbox`**, not a Money tab: it is worked every
  day, and the sidebar already named it. Its count is in the title, and an
  old link to Money's Inbox tab opens it.
- **What was read is edited in place.** The read-only summary and its "Edit
  first" step are gone: every field is in view, so nothing is approved that
  was not shown. The approval itself did not change (one `approve_intake`
  call, then "both are real" and the merchant rule).
- **An account is chosen, never guessed.** The editor filled in the first
  open account when the message named none; behind "Edit first" that was
  seen, but with the fields always in view an Approve would take it
  unnoticed. It starts empty when the household has more than one open
  account.
- **Reject replaces "Not a spend"**, as the prototype words it; both kept
  the entry in the Inbox's history as rejected, only if still waiting.
- **The next message is chosen** after an approval or a rejection, and A, R
  and the arrows work the list (review S-inbox-7). In a field, or with an
  editor open, they are only keys.
- **Category is a select** of the categories a record can be filed under,
  as the prototype has it, rather than a row of buttons.
- **Approving as read changed with the summary.** Its one-click Approve sent
  the parsed values as they stood: a message in another currency went in as
  AED, its foreign figure counted as dirhams. Every approval is the form's
  now, so the foreign amount is kept with the AED debited or an estimate;
  the category starts from a matching rule, as the form's did; and a
  message with no date starts on today, marked as not read.
- **The list lost its confidence dots** (and its under-50% note) and the
  oldest message's age: Read cleanly, No date and Already recorded say what
  the dots said, in words.
- **The fresh review of 4c** changed these:
  - **A key held down acts once.** Held, R rejected one message after
    another, and nothing brings a rejected one back. The keys are left
    alone inside a menu or dialog, and while a save or bulk action runs.
  - **An error belongs to its message**: choosing another clears it.
  - **The message on screen is held by its id**, so a newer one arriving on
    a refresh does not replace it while it is being worked on.
  - **The chip reads the form as it stands**: it asked to check marked
    fields when a rule or the only account had filled them.
  - **A date or amount not read says so**, and income shows with a plus in
    the list.
  - **The count waits for the Inbox to be read**: the title said "0 waiting",
    and the sidebar was told 0, while the household was still loading.


## Month end, in place of Review and Statements

The revamp's phase 4d (design note `docs/superpowers/specs/2026-11-15-money-design.md`).

- **Money's fourth tab is Month end**, and Wealth → Statements is part of
  it: the card statements are checked on the running month and in the
  month's step 2, beside the other things a month asks for. `?tab=review`
  opens Month end, and `/wealth?tab=statements` opens it (with a month, on
  that month's step 2).
- **The page follows where the month is** (lib/monthEnd.js): the running
  month, the month just ended to close, an earlier month never closed (two
  steps, no close: a close records today's totals as the month just
  ended's), or a closed month on a page. It opens on the running month, as
  every Money tab does; while the month just ended isn't closed, the
  running month offers "Close October", and Overview's item opens that month.
- **The steps are the review's checks** (lib/monthlyReview.js), gathered
  three ways: tidy the records, check statements and balances, close. A
  step is done once none of its required checks is still to do; a transfer
  suggestion or a refund to link is shown, but never holds a step up, as it
  never held the review up.
- **The close keeps its two presses.** The prototype puts the Assets and
  Liabilities fields beside the Close button. The app's close shows the
  figures it will record first, and writes nothing until Confirm & close
  (SHR-246), so "Close October" opens that form. It waits for the holdings,
  as it did on the review.
- **Nothing shows until the records it reads have loaded**: accounts,
  transactions, statements and closes. A failed read of the closes would
  have shown a closed month as one still to close.
- **No statement total is typed in** (the design note's decision 2): the
  Statement column shows a recorded total or a dash.
- **Several statements can be marked done at once**, ticked. One that
  doesn't match is resolved on its own, since Resolve asks what was done.
  A write that fails names its statement and stays ticked.
- **The running month's balances** count one nobody has confirmed, or not
  for 45 days, as Overview does; a month being closed counts those not
  confirmed since it ended, as the review did.
- **Biggest changes** are by category as recorded, against the six-month
  usual Budget and Overview use (decision 4), and include a usual category
  not spent on at all. Until there is a usual month, the biggest categories
  instead.
- **A closed month keeps its checks** beneath its page: a month can be closed
  with steps still open, and its statements reopened later.
- **What left with the review**: the Next step card, What to do next (and
  `monthActions`, which only it used), and Prev / Next, which the header's
  stepper replaces. Its goal set-asides are on Overview's To do, its cash and
  saving lines on Planning → Plan and Budget's savings target. The goals,
  read only for it, are no longer read on Money.
- **The fresh review of 4d** changed these:
  - **A figure refunds took below nothing keeps its minus**: Biggest changes,
    Spent and the budget figure showed −200 as 200.
  - **Biggest changes keep their ranking**: the bar list sorted them by what
    was spent, so it can now keep the order it is given. The change sits
    with the amount, where it is never cut short.
  - **The month just ended always has its close**, even when the records
    start after it: "Close October" opened "No records in October".
  - **A closed month keeps its checks** (above).
  - **"Mark n done" shows only while step 2 is open**, where a failure can
    be seen.
  - **Links to Accounts and Budget open them for the household**
    (`who=both`): in one person's view, Confirm balance opened Accounts
    without the account it named.
  - **Nothing shows without the transfer links or categories**: without the
    links, a pair already kept as two real records was offered for
    deleting. Budgets that never loaded say so, rather than "No budget was
    set".
  - **A statement is only settled or reopened while it has the status on
    screen**: the bot may have recorded a mismatch since, and a ticked
    Mark done would have settled it unseen.

## Wealth: Net worth with the accounts ledger

The revamp's phase 5a (design note `docs/superpowers/specs/2026-11-16-wealth-design.md`).

- **The Accounts tab is Net worth's ledger** (review N5): the same accounts
  were listed twice. `?tab=accounts` opens Net worth.
- **An account has an address**, `/wealth?account={id}` (`&view=statements`
  or `details`), and opens in a drawer over whichever tab is open. Month
  end's card names and Confirm balance, To do's Confirm balance and Open
  card, and Needs attention's card and balance items open the account
  itself, not the list it was in.
- **A card is followed through its drawer** (review H10): This cycle,
  Statements and Details, as the old card box was, now one tab apart.
- **The ledger counts a balance nobody confirmed as the total does**, as it
  stands (the shared basis, `netWorthSummary`, counts it, and Overview and
  the plan read that). The old page's rows said "Not set" while the total
  counted the figure; now the row shows it with "Not confirmed", and the
  hero says the balance isn't confirmed rather than that it counts as zero,
  which held only while the stored balance was the default 0.
- **A card's cycle is counted as its statement will be**: from the day after
  the last statement closed through the next closing day. The old estimate
  ran from the closing day to the day before the next, so a charge on the
  closing day counted in both the statement and the new cycle.
- **The month is closed in Month end alone.** Net worth's "Close {month}"
  opens it; the close's tests drive the shared close directly.
- **A cycle's transactions open in Activity**, through "All transactions on
  this card": the kit's drawer sits above the older editors, so an editor
  opened from inside it would open underneath.
- **What goes**: the Monthly change list (the chart and its table say it),
  the card boxes and "+ Add card" (one "+ Account", the type chosen in the
  drawer), and the sentence "Every completed month is closed".
- **Runway** is `runwaySummary`, which worked it out with nothing showing it:
  the cash accounts over an average month of spending, once two months are
  complete. A balance reads "Checked {n}d ago" at 45 days, as To do and
  Month end call it old (decision 4).
- The header's tools slot moves to `screens/PageTools.jsx`, shared by Money,
  the Inbox and Wealth.
- **The fresh review of 5a** changed these:
  - **A save sends the balance only when it was typed** against the
    balance the editor opened with. The drawer is handed the live account,
    which a refresh replaces, so a rename could write back a balance a trade
    had moved meanwhile (SHR-367).
  - **A card in credit is money held**: the Owed column is signed, so it
    adds up to Total liabilities, and Liabilities show their sign.
  - **Closing a drawer opened from the page goes back**, so Back leaves the
    page rather than landing on it again; one opened from a link replaces
    its address.
  - **The ledger stacks below 1,240 px**: side by side, the figures at the
    tables' right edge were cut off.
  - **A limit in another currency says why there is no share** ("USD 1,000
    limit · not comparable with AED spending"), as the card box did, and the
    card's drawer gives what it owes in its own currency. A limit and a
    payment due are in the display currency.
  - **Sold holdings are not counted** on the investments row, as on
    Investments.
  - **The keyboard stays on a card's tabs** when Details is chosen: the kit's
    drawer can open with its tab focused.
  - **In one person's view a card's row is their part**, as its owed figure
    is: their own records and half the shared ones. The limit used, and the
    card's drawer, are the whole card's, and the drawer says so.
  - **A cycle of refunds is money back**, shown below zero, using none of the
    limit; "closes today" on the statement day; the hero's Confirm opens a
    card on its details.

## Wealth: Investments like the prototype, and a holding drawer

The revamp's phase 5b (design note `docs/superpowers/specs/2026-11-16-wealth-design.md`).

- **A holding has an address**, `/wealth?tab=investments&holding={id}`
  (`&view=trades` or `dividends`), as an account has one, and opens in a
  drawer over whichever Wealth tab is open. To do's and Needs attention's
  "Update price" open the stale holding itself, the "{n} untagged" chip the
  holding most worth tagging (the largest without a sector), and Dividends
  (in 5c) a holding on its dividends. The design note gave the account an
  address and asked the untagged chip and Dividends' By holding to open a
  holding; one address is how all of them do it.
- **The holding's Details, Trades and Dividends are tabs of one editor**,
  each kept drawn and only the chosen one shown. A look at the trades
  doesn't cost what was typed in the details, nor a trade half typed a look
  at the details; the actions that wait while the holding has unsaved
  changes still wait, and say why. Details keeps Delete, Cancel and Save;
  the other two tabs have only Close, which asks first when something is
  unsaved. A holding with no trade history yet, or of a class whose
  dividends aren't followed, says so on that tab.
- **The figures are one strip**, Value the hero: Invested, Profit not yet
  taken (and its share of cost), Profit on sales this year (how many sales,
  what tax took, how many await the broker's tax) and Change today. A
  holding not valued yet is said under Value, as before.
- **The app's seven ranges stay** (1W, 1M, 3M, 6M, YTD, 1Y, 5Y; decision 1
  of the design note, which counted six). A range or group chosen goes
  back to today's point, as before.
- **One explanation beside "Value over time"**: that the change includes
  money added or withdrawn; when some days leave a holding out, a "Partial
  history" chip whose (i) names them and says the same.
- **The concentration is a bar** under Allocation: the largest sector or
  single holding against the whole (cash left out), the cap a tick on it,
  "Above / Within {n}% cap" and "{n} untagged". The share is drawn of the
  whole, not scaled up as the prototype's is, so the bar reads as the
  figure beside it. The cap is still set in place, for the household.
- **The Prices stamp holds the footer notes**: the oldest valuation, how
  many are never valued, the live feeds, a failing feed's names and what
  each refresh does. A failed refresh is the kit's banner with Try again;
  holdings whose feed failed are a warning banner naming them, and a
  "Stale price" chip in their row. A stale price is a failed refresh or one
  confirmed 30 days ago or more; never valued is its own state.
- **The holdings table** is largest first; prices are in the holding's own
  currency, the code in grey, with "manual" where no feed sets them; Today
  is a dash while the feed is failing, since the change left behind is not
  today's. Invested and Value keep the display currency in their headings,
  beside prices in other currencies.
- The pricing paragraphs in a holding's details sit behind an (i). The kit's
  strip can draw a page's first figure as its hero.
- A tab's panel hides on a plain wrapper: a class that sets `display` on
  the same element outranks `hidden`, and the dividends showed on the
  Trades tab until a browser check caught it (jsdom applies no CSS).
- **The fresh review of 5b** changed these:
  - **A drawer closes at once on a save or a delete**, then the page reads
    its data again. Reading first left Save and Delete live for that second;
    pressed again, the holding was saved twice and the second close went back
    past the page, out of Wealth, and a delete briefly called the holding
    deleted elsewhere. The account drawer from 5a did the same, and changes
    with it.
  - **A strip led by a hero gives it more room**, and its figures scale with
    the window: a seven-figure total ran into Invested at 1,100 and 1,280 px
    (a browser check holds each figure to its own column).
  - **The page header's tools wrap** on a line no wider than the page: with
    every group, Investments' tools pushed the page sideways below about
    1,320 px.
  - **Locked details say why**: with a trade or a dividend half typed on its
    own tab, the details name which to finish first.
  - **Change today leaves out a holding whose feed failed**, as its row does.
  - **A sold holding is not asked for a price** in To do: the feed no longer
    refreshes it, so the item could never be cleared, and its link now opens
    the holding.
  - **The page keeps to a phone's screen** (two columns of figures, the
    ranges under the chart's title), though phones aren't planned for.

## Wealth: Dividends like the prototype

The revamp's phase 5c (design note `docs/superpowers/specs/2026-11-16-wealth-design.md`).

- **Income and Tax years are two views**, in the page header beside the
  Feed chip, kept on the page as Net worth's By type / By owner is: nothing
  links to Tax years from elsewhere, and `view` in the address is a drawer's
  tab.
- **By month covers the last twelve months and the next twelve**
  (decision 2), as the strip's "12 months"; older months stay in Activity.
  Its readout gives this year so far and next year's expected, which names
  the months it holds ("2027 expected (Jan–Nov)") because the twelve
  months ahead reach December only in December.
- **Expected's change on the last twelve months** is shown only once the
  record covers all twelve: a shorter record would read as growth that is
  only the record starting. "A month" is Expected over twelve, as before.
- **"Where it comes from" and "How fresh this is" go** (design note): the
  market grouping says where the money comes from and what is withheld
  there; the Feed chip says how fresh it is; what the figures leave out and
  where each market is counted from sit behind Received's (i). The
  sector split of the year ahead goes with them; each share's sector is
  in its row.
- **A market with no opening entry is a warning row without an action.**
  The design note asked for "Add opening trade", but the app can't create
  an opening entry: a holding's history is started for a member outside the
  app (`open_trade_history`), so the row says what is missing.
- **Coming up's "⋯" holds Fix and Skip** for an earned dividend, opening
  the form in place; the rarer answers (Keep as it is, It's this one, a
  one-off part) are in the holding's Dividends tab, which Needs you and By
  holding open, rather than a second copy of every action.
- **A row opens the holding on its dividends**, through the holding's
  address, where the old tab unfolded the holding's dividends under its
  row; a flagged dividend's Review and a split's "Record the split" go to
  the holding too.
- **Tax years are one table**, its cells short ("Agrees", "Filed 20 Jul",
  "… credited 5 Oct"); a year's drawer holds everything the old unfolded
  row did (decision 3), with the year in full words above it.
- **Dates read "Sep"** in the dividend views, as everywhere else; en-GB's own
  short month is "Sept". The kit gains a month bars chart, and a Popover can
  be named apart from its label (a "⋯", a chip).
- **The fresh review of 5c** changed these:
  - **A form open in a tax year's drawer is unsaved work**: closing the
    drawer (×, a click outside, Close, Escape) asks first, and Escape inside
    a form steps back out of the form only. Before, Escape in the return's
    form closed the whole year, and Close dropped what was typed.
  - **Expected is set against the last twelve months only once every
    market's record covers them**, and every figure is counted; while one
    market's record is shorter, the strip says where it is counted from, in
    view. The first cut checked only the earliest market's, and showed
    "+236%" that was a US record starting.
  - **The readout's year ahead is whichever holds more of the twelve
    months**: next year from about midsummer, the rest of this one before
    ("2027 still expected (Feb–Dec)" in January, not "2028 (Jan–Jan)").
  - **A market's "no opening entry" row** follows the strip's rule: shown
    only when the market has no record at all, not beside its own imported
    receipts.
  - **The Feed chip's pop-over gives each market's history**, as "How fresh
    this is" did, its times in the household's time zone and "Sep".
  - **Coming up keeps the year** on a date in another year, so last
    December's dividend, not yet recorded, isn't read as months away.
  - **Tax years stay a view away** when a source Income needs didn't load.

## Planning: three tabs, and Plan like the prototype

The revamp's phase 6a (design note `docs/superpowers/specs/2026-11-17-planning-design.md`).
The household asked to take the prototype and drop what the old screens
added beyond it, unless it is in use or worth keeping; the note lists each.

- **Three tabs: Plan, Goals & debts, Notes.** The Plan summary is retired
  (decision 1): since phase 3 Overview's Plan strip shows its stop year,
  goals, debts and cash reserve, and To do raises its items; saving
  against the target is Budget's savings line. The Life plan is Plan, and
  Debt payoff sits under the goals until phase 6b rebuilds both. Old links
  land where their content went, and Overview's tiles open the new tabs.
- **"Short by" is the gap at the stop year** (decision 2): what the pot
  must hold then less what it will, so it reads straight off the two
  figures above it. It was every year's shortfall added up, a sum in
  today's money across decades that no figure on the screen explained. A
  goal the pot can't pay while still working is short by its own gap,
  since stopping later doesn't help. Each year's shortfall is in the
  chart's readout.
- **One market fall, the year work stops** (decision 3): the prototype's,
  and the harder of the two the app tested. The stop year that weathers it
  is behind the card's (i).
- **Trimmed to the prototype.** Today's or Future money, the Saving and
  growth chart, the fall ten years in, the every-year table (the fold has
  every fifth year and the stop year), the tick boxes on the timeline
  (Kept or Spent is the goal's own), "Your budget beside the records" and
  the Assumptions paragraph (now behind the rates' (i)) go. So do the
  Custom scenario and spending "for one" in the plan's drawer, neither in
  use; the sums keep reading a figure saved for either, and the drawer
  leaves it as it is rather than clearing it.
- **Kept beyond the prototype**: "Could stop as early as {year}" with Try
  when the plan already lasts, since it answers the page's own question
  and the prototype says nothing then; the categories that stop when work
  stops, which are in use; the warnings about the start, someone left out
  and income with no rate, as warning rows.
- **The figures are in dirhams without the code**, as the prototype draws
  them; the AED note says so when another display currency is picked.
- **A cost or an income is edited in place**, inside its fold of the plan's
  drawer, where it was a drawer over the drawer: the prototype has none.
  Escape steps back out of it alone, and one being typed counts as unsaved
  work on the plan. It is not a form of its own (it sits inside the
  plan's), so Enter in one of its fields saves it.
- **The kit gains the plan chart** (bars, band, stop line, runs-out dot,
  goal diamonds) **and a comparison line on the trend line**, for "Show
  the path".
- **Goals on the timeline link to `/planning?tab=goals&goal={id}`**, the
  goal's address phase 6b adds; until then it opens Goals & debts.
- **The fresh review of 6a** changed these:
  - **Plan is in dirhams whatever the display currency.** With USD or INR
    picked, its figures were converted under the AED note saying they were
    dirhams, so every one read wrong by the rate.
  - **A goal dated after the plan ends reads "Beyond the plan"**, as Goals
    says, where it read "Paid" in green.
  - **A year is "Nothing left" only when the pot can't pay it.** A goal
    short while still working marked every year after work empty against a
    healthy pot. The chart's "Runs out" is the first year after work the
    pot can't pay.
  - **Nothing typed in Edit plan is lost.** Save plan over a cost or income
    being typed says to add or cancel it first; one is open at a time;
    focus goes into it and back to + Cost or + Income; a second Enter adds
    nothing; a problem in a closed fold opens the fold; reading a row isn't
    a change.
  - **Saving below nothing keeps its minus** in the strip; the year made the
    plan holds while the plan is read again; the readouts are announced; a
    late "Runs out" label stays inside the chart; the wording that still
    named the Life plan says Plan.

## Planning: Goals & debts like the prototype

The revamp's phase 6b (design note `docs/superpowers/specs/2026-11-17-planning-design.md`).

- **One tab, goals then debts**, as the prototype's. The old Goals and Debt
  payoff screens are retired, and so is the extra payment's own drawer.
- **A goal's state is one chip**, whose tooltip is the sentence it rests
  on; the two lines of words under each goal went, and so did the pace
  sentences (the Pace column, amber when low, says it). The "falling to"
  step-down and the "If your investments paid for these" what-if went, as
  the design note trimmed them. The priority that what-if used, which every
  goal has, now orders the goals within a group.
- **Extra a month is typed in place** (decision 4): shown at once, saved
  with Make this the plan, with Not saved and Reset until then, as the stop
  year is. What it saves in interest is against each debt at its own
  minimum, as the band's figures are without it (`extraPaymentEffect`).
- **The cash reserve sits under the kept goals**, where Overview's Cash
  reserve tile leads: it was the retired Plan summary's Monthly check. It
  is the household's, so it shows in Both; with no kept goal it is a card
  of its own.
- **A goal and a debt have addresses**, `?goal=` (with `&view=contributions`
  or `links`) and `?debt=`, and open over any Planning tab, as an account
  and a holding do. To do's Open goal and Plan's timeline open the goal
  itself.
- **The goal drawer has tabs**: Details, Contributions and Linked accounts,
  every tab drawn and hidden so what is typed in one survives a look at
  another; a problem in Details brings it back into view. Mark done or
  Reopen moves to the drawer's foot. A goal priced at today's cost went
  from the form, never used; one saved that way keeps it.
- **Columns are the prototype's fixed widths**, so the goal cards line up.
- **The fresh review of 6b** changed these:
  - **A debt its minimum never clears leaves the debts with no date**, as
    Overview says. "Clears" gave the other debts' date beside that debt's
    own "Never", and an extra payment then read as clearing later.
  - **A falling pace and an overdrawn reserve keep their minus**; money
    coming out of a goal's accounts read as going in.
  - **The drawers' foot spans the drawer**, Delete on the left and Save on
    the right, and the goal's tabs keep the editor's field spacing.
  - **A drawer closes once**: closing it while its save was in flight went
    back two pages when the save finished.
  - **A goal whose date has come stays out of its group's need a month.**
  - **The goal's form leaves its checks to the editor**, so a Save from
    another tab is never stopped without a word; Details comes back with
    focus on the field. Plan's goals open over Plan. Escape over a debt's
    pending delete steps back out of it.

## Planning: Notes like the prototype

The revamp's phase 6c (design note `docs/superpowers/specs/2026-11-17-planning-design.md`).

- **The list beside the chosen note**, as the prototype's, in place of every
  note in full one under another. The list goes due checks first, then
  yearly notes, then the rest, each in its saved order (decision 5,
  `orderNotes`): the order is worked out, not stored.
- **A note has an address**, `?note={id}`, as a goal and a debt do. Picking
  a note replaces the address, so Back leaves the tab rather than stepping
  through every note looked at; an unknown id shows the first note. To do's
  Open note and Overview's reminder open the note that is due.
- **A note is written in the kit's drawer**, not in place. The old editor's
  guards stay: a save goes only over the version it was opened from, a
  draft survives its note being deleted elsewhere, and closing or leaving
  with unsaved changes asks first.
- **Checked today shows only while the check is due**, as the prototype has
  it. Checked within the year, the row says when and when it is next due.
- **The empty state's button is + Note**, as the header's is.
- **A draft and the page's own refresh**: the drawer covers the header's
  Refresh, but the read every few minutes, or on coming back to the tab,
  still keeps the draft (`e2e/freshness.spec.js`).
- **The chosen note is marked as Inbox's chosen message is**, in ink. The
  prototype's selected row borrows its select box's class by accident, so
  its outline is not copied.
- **The fresh review of 6c** changed these:
  - **The note acted on stays on screen.** Checking a note moves it down the
    list, and the next due note took its place under the same Checked today,
    where a second press would mark it checked unread. A save that turns the
    check on or off moved the note too, and a new note joined at the end
    with the one before it still shown. Each now puts the note's id in the
    address.
  - **"Deleted elsewhere" is said aloud again**, as the old editor's was.

## Settings: Household and Telegram like the prototype

The revamp's phase 7a (design note `docs/superpowers/specs/2026-11-18-settings-design.md`).

- **The household's fields save when they are left** (decision 3), or on
  Enter, and say "Saved", in place of their Save buttons. A refusal, an
  empty name or a rate that isn't above zero says so where it applies and
  puts the field back, so nothing on screen looks saved that isn't. The
  guards on typing while the household is read again, or while a save is
  under way, stay.
- **Members are a table**, Name, Role, Login and Telegram, each a word or a
  chip. A member's drawer says in one line why a role can't change ("The
  only owner. Add another first.", "An owner needs a login.").
- **The switches stay the household's** (decision 1). The prototype's
  "Alerts for {person}" needs the bot and the database to keep them per
  person, which is the bot's phase.
- **Linking moves to the Telegram tab** (decision 2), at
  `?tab=telegram&link={member}`, so a member's drawer and the Linked
  accounts card open the same drawer. It makes the code as it opens and
  offers Open Telegram (`https://t.me/{bot}?start={code}`, which the bot
  already reads as "/start {code}"), a QR code of that link, and the code
  with Copy. The bot's username is the build setting `VITE_TELEGRAM_BOT`,
  so the public repository names no household's bot; without it the drawer
  gives the code alone. The QR code is drawn from `uqr` (MIT, no
  dependencies), loaded only when the drawer opens. Unlink is not offered:
  it needs a new database function, and linking again moves the link.
- **Diagnostics fold away**: AI calls, those without error, and calls by
  day; the token count goes.
- **The fresh review of 7a** changed these:
  - **Switching windows doesn't save.** A window losing focus blurs the
    field too, and a rate half typed was saved, re-valuing every rupee
    account, holding and bill.
  - **"Saved" and "Copied" only when true**: not under text typed while the
    save was under way, and not when the clipboard refused the code. A
    refusal's note clears once the field is typed in again, and a rate of 0
    is refused when none was set yet.
  - **Link answers "Discard changes?"** when it is up: it went nowhere and
    closed the drawer.
  - **A member already linked gets a new code only on "Make a new code"**,
    as the old editor made none for them: a live code moves the link to
    whichever Telegram sends it.
  - **Diagnostics name what they count**: AI calls, not messages (a question
    is two calls, a retry one more).
  - **The QR library is its own file**, fetched when the drawer draws a
    code; it had gone into the bundle every page loads.
  - **The bot's linking messages say Settings → Telegram**, where codes are
    now made.

## Settings: Categories & rules and Backups like the prototype

The revamp's phase 7b (design note `docs/superpowers/specs/2026-11-18-settings-design.md`).
With it, every screen of the prototype is built.

- **The categories are one table**, grouped as the prototype groups them:
  Income, each group of expense subcategories, Other for those in no group,
  then savings (`lib/categoryTable.js`). A group is a category with
  subcategories, as the app has always filed them, not the prototype's
  free-text field; its heading opens it. Budget a month is this month's.
- **Archived categories fold at the foot** (decision 4), beside the starter
  set (decision 6).
- **A category's group can be changed**, which it couldn't before, but only
  to a category that already is a group, of its kind and its savings or
  not. A record is filed under a category with no subcategories, so one that
  holds records is never offered as a group, and a group can't sit in
  another (`groupChoices`).
- **"Stops when work stops" is in the category drawer** (decision 5), as in
  the prototype; the Edit plan drawer keeps its list, and both set the same
  column.
- **A category's and a rule's switches save with the rest.** Archived used
  to save the moment it was pressed; now Savings, Stops when work stops,
  Archived and a rule's Active are saved by Save, as the prototype has it.
- **A rule filing under a category no longer offered** (archived, or
  savings) keeps it when its drawer is saved, rather than the first category
  listed taking its place.
- **Backups' Latest has a chip each** (review S-backups-3): OK, Late,
  Failed or Missing, and a drill whose newest run failed says so
  (`backupStatus` names the newest drill). The runbook is a link, the rest
  behind an (i), and the form's fields are labelled.
- **The fresh review of 7b** changed these:
  - **A group keeps its kind and its savings.** Changing them on the group
    alone took it, and everything in it, out of the table, with no way back
    from Settings. And the table now shows every category in view once,
    whatever its kind: an income group has its heading, and a subcategory
    sits under its group even when its own kind differs.
  - **A category whose subcategories are all archived is not a group** for
    the Group field, as the pickers already count it: records are filed
    under it.
  - **Whose cost is the one the split uses**: a subcategory with no owner
    of its own shows its group's, in grey, and a group's heading shows its
    own owner and its own budget.
  - **A category never leaves its group unasked**: the group it is in stays
    offered when Savings or Kind is switched.
  - **A backup can't be dated after today**, which the form's own check had
    done before; day counts are the household's, and read "today" and
    "1 day ago".

## The bot: one format, short failures, the brief

The revamp's phase 8a (design note `docs/superpowers/specs/2026-11-23-telegram-bot-design.md`;
the UI review's T17, T18, T21, T22, T24 and T25). The prototype has no bot, so
the review is the target.

- **One way of writing money and dates** (`_shared/applib/botFormat.js`):
  "AED 1,234", with decimals only when they are not zero, in the currency
  that was read; "3 Oct", the year only when not this year; "·" between
  facts. Bot-only: the app has its own formatters. 8a writes the brief and
  the failures through it; 8b and 8c write the messages they rebuild
  through it, with the three outcome words (Recorded, In the Inbox,
  Cancelled), so no message is rewritten twice.
- **A failure says what happened and what is safe, in a few words**:
  "Couldn't read that. It's in the Inbox." or "Nothing saved — send
  again." The explanations went (Telegram's file limit, a confirmation that
  "will only be saved once").
- **The brief gives one label and figure a line**, and what net worth
  leaves out on a ⚠ line of its own ("⚠ 1 account not converted"): it rode
  in brackets as a long sentence. QA #4 asked only that the note travel with
  the figure, which a line right under it still does. Cash cover keeps the
  sentence it shares with the app, whose caveats are QA #4 itself; the
  morning message restyles it (8c).
- **An answer leads with its figure**, in the same format, and names the
  period ("Groceries this month: AED 1,234").
- **The fresh review of 8a** changed these:
  - **Money stays in its own currency in an answer**: the prompt asked for
    "AED 1,234" beside data holding rupee balances and dollar profits,
    which is how 20,000 rupees could read as dirhams (QA #4). It now asks
    for the currency the data gives, and for an "incomplete" or "note" the
    data carries to be said right after the figure.
  - **The period is the one the figure was worked out for**: a period the
    tool doesn't know is summed as this month and now says so, and an
    answer names a period only when the data gives one. The prompt is
    given today's date, to judge the year by.
  - **The busy reply still says to ask again** if it was a question, and
    the failures that need a retry say "in a minute".
  - **What net worth leaves out says so**: "⚠ Leaves out 1 account not
    converted".
  - **money() never says "-0", "NaN" or zero for an unknown amount**, and
    puts a minus before the code, as the trade messages do; day() reads a
    moment as the household's day.

## The bot: a tap on Record records, with Undo for ten minutes

The revamp's phase 8b, its first part (design note
`docs/superpowers/specs/2026-11-23-telegram-bot-design.md`, decisions 1 to 4;
the UI review's T1 to T7). The pasted list, transfers and trades follow in the
next pull request, so the change to how an expense is recorded is reviewed
on its own.

- **A tap on Record records** (decision 1). A tap never recorded before: the
  typed "yes" was the safety step, and a tap only filled in a missing
  category or card ("A missing category or card is chosen in Telegram").
  The message now shows the whole entry in two lines before the tap, and
  Undo stands for ten minutes after it, so the tap records. A typed "yes"
  and a 👍 still record it.
- **Only the message tied to the entry records it, as it shows it.** An
  entry is tied to the message that offers Record (confirm_message_id), as
  it was to the "reply yes" prompt. Record on any other message (an older
  one, after a correction asked again) records nothing: that message is
  shown the entry as it is now, and records on the next tap. Before
  recording, the bot looks once more for the same expense recorded in the
  meantime; one found sends the entry to the Inbox instead.
- **Undo puts it back where it was** (decision 2): the transaction is
  removed and the entry waits again with its buttons, to change and record
  again or discard. The database decides (`undo_intake_approval`, for the
  bot's service role only): only the transaction the bot's own Record made,
  which the Undo button names, for the member who sent the entry, within ten
  minutes of recording, and only while nobody has changed it since (an edit,
  a line in the shared edit history, a split or a link). Otherwise it stays, and
  the bot says where to change it. A 👍 turns the entry's message into the
  tick line with Undo; a typed "yes" gets the tick line with Undo as a new
  message, and the message it answered loses its buttons, since the answer
  may be far down the chat from it.
- **Discard, and "no", set an entry aside** (decision 3), as Reject does in
  the Inbox: "no" as a reply to its message, or bare while it is the one
  waiting. A "no" about nothing waiting is still read as ordinary text.
  With several waiting, a bare answer is told "Which one? Tap Record on the
  message you mean."
- **Category and Account change it before it is recorded**, from the same
  short lists the question for a missing one offers. A choice from those
  lists replaces what is there; the question for a missing one still fills
  only a field left empty, so an old question never overwrites a choice made
  in the app since.
- **An entry that waits says so first**: `In the Inbox · needs a category`
  (or the amount, who was paid, the card, the day it was paid, a check), then
  what was read. "Open Inbox" needs the app's address, which the public
  repository does not name: it is the Edge Function secret `APP_URL`
  (decision 4), and until it is set the button is left off.
- **The fresh review of 8b** changed these:
  - **Undo only takes back what the bot recorded.** The approval in the app
    leaves the entry tied to the bot's message, so a tap there after the
    partner approved it in the Inbox (at another amount, say) offered Undo,
    and Undo removed the partner's record. Undo now names the transaction
    the bot's own Record made, and the database refuses any other; an entry
    found recorded already is shown as its record has it, with no Undo.
  - **A bare "no" with a list open is told to reply to the list**, as a
    bare "yes" was: it could set aside one of the list's entries and write
    over the list.
  - **A message is tied to its entry only once it shows it.** The tie was
    made before the message was edited, so an edit Telegram refused left
    old figures on screen with a Record that would save the new ones. An
    edit that fails now unties it, and Telegram's "message is not modified"
    counts as showing it.


## The bot: buttons on a pasted list, a transfer and a trade

The revamp's phase 8b, its second part (design note
`docs/superpowers/specs/2026-11-23-telegram-bot-design.md`; the UI review's
T8, T14 and T15). Buttons are added, not swapped in: every typed answer still
works.

- **A transfer and a goal contribution are one line with Record and
  Cancel** (T14): `Transfer AED 3,000 · Current account → Savings · 20 Sep`,
  `AED 500 toward House · 3 Oct`. The sentences that explained a transfer
  went. A goal contribution is not in the review's list, but it is a
  proposal like a transfer and took a typed "yes" the same way, so it got the
  same buttons rather than staying the one that needs typing.
- **A trade keeps its lines, in the one format, with Save and Cancel**
  (T15): `Sell 6 ABC at USD 150 · 27 Oct · brokerage USD 1`, the holding
  before and after, profit and fund; each warning on a line starting ⚠; an
  Indian sale without its tax says "Tax: not known yet". Dollars and rupees
  are written "USD 150" and "INR 1,500", as 8a writes every amount, rather
  than "$150" and "₹1,500". Undoing a trade asks with Undo trade and Cancel.
- **A tap turns the message into what was done**: `✓ …` (with the
  transfer's joined side, or the holding and fund after a trade), or
  `Cancelled · …`, and a toast says Recorded or Cancelled. Only the member
  it was proposed to, and only on the message that asked about it, can tap;
  a tap on one already settled says how it was settled. A typed answer gets
  the same words as a new message, and the question loses its buttons, as an
  expense's does; a 👍 turns the question into the outcome. A trade that
  changed since is cancelled with "changed since" and shown again with
  today's figures and its own buttons.
- **Balances, an autopay bill and dividends keep their typed answers** until
  the morning's questions are rebuilt (8c): their words and buttons come
  together there.
- **A pasted list has buttons** (T8): Record all when every entry has its
  day, or Today, Yesterday and Other day when one has none (the day goes only
  to the entries the SMS gave none, and never one after the paste); Other day
  says to reply with the day. Choose… shows a button an entry, ticked when
  tapped, then Record (or the days) and Discard for those ticked, and Back.
  A "yes" to the list reads as "all" when every entry has its day; otherwise
  it asks which day.
- **A tap on a list records only what the list shows.** Telegram sends the
  list's text with the tap, as with a reply, and an entry whose line reads
  differently now (changed in the Inbox) is left there. A 👍 carries no text,
  so a 👍 on a list records nothing and says to tap Record all or reply yes.
- **The list shows each entry as it stands** after any tap or reply:
  `✓ …` recorded, `Cancelled · …` set aside, `In the Inbox · … · changed
  since` or `· looks recorded already`, or `Already recorded · …` when it was
  settled in the app. Only what the list showed is repeated, never figures
  read since. The buttons fit what it still offers, and go when nothing is
  left. The numbers keep their meaning: a typed "2" is always the second
  entry the list showed.
- **The list's lines are in the one format**: `1. City Taxi · AED 20 ·
  Transport · Card •0004 · 3 Oct` (who first, as an expense's message), with
  the day when the SMS gave one. A list sent before this change is still
  checked against its own older lines, so a reply to it records as before.
- **The fresh review of this part** changed these:
  - **A bare "yes" or "no" never reaches an entry on a list**, even the last
    one it offers. After Choose… had recorded the others, the old guard,
    which counted the entries still waiting, let a bare "yes" record the one
    left at an amount changed since in the Inbox, and replace the list with
    one line. A message bound to two or more entries, whatever their state,
    is a list, and a bare answer is told to use it.
  - **A correction never takes an entry off a list.** It unbound the entry,
    and the list's numbers, which follow its entries in order, then named the
    wrong ones. An entry on a list is not a correction's target.
  - **A list is read on the day it was sent**: a day written "28 Dec" on 30
    December no longer reads as changed in January.
  - **The list names an entry as it showed it** (not as renamed in the Inbox
    since), is drawn again when a tap finds it out of date, and a 👍 on it
    points to the list rather than to a button that may not be there.
  - **Choose…'s button is "Discard N"**, the word an expense's message uses,
    not "Set aside".
  - **A settled trade answered by a typed "yes" or "no" is said in the new
    words**, and a cancel whose result cannot be read leaves the question as
    it is rather than calling it lapsed.

## The bot: the morning message in short grouped lines

The revamp's phase 8c, its first part (design note
`docs/superpowers/specs/2026-11-23-telegram-bot-design.md`; the UI review's
T9 and T23). The questions' buttons (T10 to T13) follow in the next pull
request.

- **The morning keeps its nudges and restyles them, rather than mirroring
  Overview's To do.** The design note asks for "the same items, order and
  words as Overview's To do". To do is a standing list (reviews, balances,
  prices, month close, backups, statements, dividends, goals); the morning
  message is one-off nudges, each sent once and recorded. Listing all of To
  do every morning would mean porting the app's attention logic into the bot
  and repeating standing items daily, so the household chose to restyle the
  nudges: same items as before, written the way To do writes the same kind
  of item.
- **Short grouped lines** (`checks/morningWords.ts`): under "Today", a bill
  not seen (`Rent · Late · was due 3 Oct · AED 6,500`, To do's "Late · was
  due"), a card due (`Bank card · Payment due in 2d · AED 1,200 owed`, To
  do's "Payment due in 2d") or still owing after its date (`· Late · was due
  …`), and cash cover; under "This month", a budget passed (`Groceries · 80%
  of budget · AED 1,600 of AED 2,000`) and unusual spending (`Eating Out ·
  AED 1,200 this month · usually AED 600 · biggest AED 400 at Bistro`). The
  "Good morning. 3 things today:" opener and the bullets went. On a brief's
  morning the brief comes first, as before, then the groups.
- **Cash cover's caveats are ⚠ lines**: the figures and a verdict on one
  line, then "⚠ 1 bill due has no AED amount, so more is due" or "⚠ Leaves
  out 1 account not converted". The verdict follows the shared sentence's
  rules (QA #4): no "covered" when a bill's amount is unknown, "at least"
  on a shortfall, no verdict when the money is understated too. The brief
  and the monthly review write it the same way, as "Cash cover: …"
  (`botFormat.js` `cashCoverLine`). The SHR-292 test holds these words, not
  only the shared sentence (`formatCashCoverLine`), to that rule.
- **Open Overview under the message**, on its last part, when `APP_URL` is
  set, as Open Inbox is.
- **The message comes first, then the questions** (T23). The questions ran
  alongside the checks that gather the message, so they reached the chat
  before it. Now the message is sent once its checks are done, and the
  questions are asked after. Every check still runs if another fails; the run
  then fails, so the failure is seen.
- **A card's amount is in its own currency when it has no AED value**: the
  check now reads the card's currency, which it named in the line but never
  selected, so a dollar card's balance went out as dirhams (QA #4).
- **The fresh review of this part** changed these:
  - **Cash cover is said once on a brief's morning**: the weekly brief and
    the monthly review give it a line, so a cash cover nudge that morning
    is left out of the message (and recorded, as sent).
  - **The SHR-292 test checks the words the bot sends**, now that they are
    not the shared sentence.
  - **A message whose button Telegram refuses goes again without it**:
    refused for good, its nudges would have been recorded and never sent.
  - **The groups are apart, and a long message breaks between them**, so a
    group's title stays with its lines.
  - **A budget line gives the month's share** ("98% of budget"), not the
    threshold that set it off, and a card's "in 2d" is the check's own count.

## The bot: the morning's questions are answered with buttons

The revamp's phase 8c, its second part (design note
`docs/superpowers/specs/2026-11-23-telegram-bot-design.md`, decision 5; the
UI review's T10 to T13). Every typed answer and reaction still works.

- **An autopay bill is one line with Paid, Not yet and Other amount** (T10):
  `Car EMI · AED 2,000 · due today from Bank. Gone out?`, "due 3 Oct" when
  first asked after its date, and "Gone out yet?" on the mornings after.
  Paid records it at the scheduled amount, and the message becomes `✓ Car
  EMI · AED 2,000 · 3 Oct · next due 3 Nov`. Not yet changes nothing on the
  message: the bot asks again tomorrow, and Paid still works later the same
  day. Other amount asks for the amount as a typed answer ("paid 2,050"),
  which already records what was said, rather than a number pad Telegram
  does not have.
- **Any morning's question about a bill can be tapped**, as any of them
  could be replied to: the message tapped, or the one a 👍 was put on, is
  the one that turns into the outcome.
- **A card statement is one line with Checked and Open Month end** (T11):
  `Bank card statement closed 3 Oct · due 28 Oct.`, and `… from 3 Oct still
  to check · due 28 Oct.` as the one reminder. It no longer tells anyone to
  send the PDF elsewhere (decision 5); that routine, if it is still the
  household's, is for /help (8d). Checked marks it done, as "done" does, and
  says "checked", not reconciled: it is a member's word, not a comparison of
  the figures. Open Month end needs `APP_URL`, as Open Inbox does.
- **Checked settles every copy of the question**: a shared card's statement
  is asked in both members' chats, and both questions turn into `✓ Bank card
  statement · 3 Oct · checked`, so no Checked is left to tap.
- **The words where the statement lives say Month end**, not "Wealth ->
  Statements", which the revamp moved (phase 4d).
- **A 👍 answers in place**: on an autopay bill or a statement it turns the
  question into the outcome, with no new message, as it does on an expense.
- **Dividends are asked in the one format, with their buttons** (T12): the
  lines (`ABC · 40 × USD 0.25 = USD 10 · USD 3 withheld · USD 7`), then
  "Arrived? USD 10.50 in all." with Received, Not yet and Leave for the app;
  about a balance confirmed on or after the pay date, "Dollar funds was
  confirmed 12 Nov. Already in that balance?" with Already in the balance,
  Arrived after and Not yet. Amounts lose ".00" as every amount in 8a did;
  an amount per share keeps up to four digits. "Leave for the app" is said
  back as "Left for the app", the one outcome word the review did not list:
  it names what the button did, where "Cancelled" would read as undone.
- **The month-end check-in is its own message, with All unchanged** (T13,
  T23). It rode in the morning message, where a button cannot go, and now
  follows it as a question: the list (`Bank (Sam) · AED 5,000 · confirmed 1
  Sep`), one line of how to reply, and All unchanged. All unchanged is the
  Save of a balance proposal made as the check-in is sent, holding each
  balance as it shows it: a tap confirms those figures (nothing changes but
  the date each was confirmed), one changed in the app since is left alone
  and said so, and a second tap finds it done. A balance never set is left
  out and said so ("Not confirmed · Card has no balance yet: reply with it"):
  confirming the 0 it shows would make "unknown" read as nothing owed
  (QA-02). Only a reply or the button answers it, never a bare "yes".
- **A balance read from a message has Save and Cancel**, as the check-in's
  answers do: "Set these balances?" with each change (`Bank · AED 0 → AED
  10,000`), then a tick line a balance, or "Not saved · …" and why.
- **The fresh review of this part** changed these:
  - **An amount on its own, replying to an autopay question, is the amount
    that went out.** Other amount asks for just that, and "2,050" went to the
    Inbox as an expense while the bill stayed unrecorded.
  - **A settled bill turns every copy of its question**, each morning's and
    each member's, as Checked does a statement's; a paid bill left Paid on
    the others.
  - **A tap on a question already answered, or whose cycle is over, says
    so** rather than asking for an amount or promising tomorrow.
  - **The failure lines are under fifteen words**, and a statement's Checked
    stops the button's spinner before it turns each chat's question.
  - **All unchanged is made when the check-in is sent** (above). Made at the
    tap, it confirmed a never-set balance as 0, confirmed what was there at
    the tap rather than what the check-in showed, and a second tap broke on
    the one-proposal-a-question key and said "try again" forever.
  - **A "no" to "Arrived?" means not yet**, as 👎 does: it left the
    dividends for the app for good, where its yes/no question invites "no"
    for "not yet". Leave for the app is the button; to the question about a
    confirmed balance, "no" still means they arrived after it.
  - **On a shared holding, the other member's dividend question says it was
    answered** once one member records them (Received, or either answer
    about a confirmed balance), and stops offering buttons, as a bill's
    copies do. Leave for the app and Not yet leave the other member's
    question open: the dividends are still theirs to record.
- **The review of the whole revamp** changed these:
  - **Only All unchanged or the balances answer a check-in.** A 👍 on it
    ("seen") confirmed every balance as today's, and a reply "no" (to "what
    did each close at?": nothing changed) cancelled All unchanged and turned
    the check-in into a line, its list gone. Now a 👍 does nothing and a
    reply "yes" or "no" is told how to answer.
  - **All unchanged's outcome names accounts as the check-in did**
    (`Bank (Sam)`), and one changed in the app since is "Not confirmed ·
    Bank (Sam) changed in the app since: AED 12,000.": nothing was sent, so
    "Not saved … send it again" was wrong.
  - **A dividend question asked again says when they were due** ("on 12
    Nov", or "since" the earliest), not "today".
  - **"Which one?" names no button**: a bare "yes" with a bill and dividends
    both waiting was told to tap Record, which neither has.
  - **The morning job clears old rows before it reports a failed check**,
    so one check that keeps failing no longer stops it. An autopay question
    that can't be answered gives its date in the one format.

## The bot: commands and linking

The revamp's phase 8d (the UI review's T19 and T20; the design note
`docs/superpowers/specs/2026-11-23-telegram-bot-design.md`). The bot had no
/help and no command menu, /start from a linked account went to the AI, and
the reply on linking was a long sentence of examples.

- **A command menu of four**: /help, /brief, /inbox and /undo, registered by
  the setup (`?setup=1`, `setMyCommands`, in private chats only) from the
  same list /help gives, so the two never disagree. The setup must be run
  once after this deploys for the menu to appear.
- **/help is a few lines**: what to send, what a paste of several does, what
  to ask, the statement routine and the morning, then the commands. It is
  where the explanations go that the short failure lines (8a) left out, and
  the statement routine the reminder no longer spells out (decision 5 of
  the design note): "check it against Rokda in Month end, or send the PDF to
  Claude, then tap Checked".
- **/start from a linked account, and a command the bot does not know, get
  help.** Neither is an expense or a question; both went to the AI.
- **/inbox counts as the app's sidebar does**: the household's pending
  entries, "99+" past 99, with Open Inbox when `APP_URL` is set; "The Inbox
  is clear." when none wait.
- **/undo takes back the expense the sender last recorded, within ten
  minutes**, through the same database check as the Undo button
  (`undo_intake_approval`); sent as a reply, it takes back the one that
  message shows. It says "expense" (income and refunds recorded the same way
  count too) because a transfer, a goal contribution and a list's Record all
  have no Undo, and "your last Record" promised them. To know what the bot's
  own Record made without finding its message, the bot notes each Record in
  a new table, `bot_recordings` (the entry, the member, the transaction, all
  named with the household, which gives `intake` the `unique (household_id,
  id)` that needs), which only the bot's service role can read or write: a
  member who could write a row could name an approval made in the app as the
  bot's. A row goes with its transaction or its entry, so an undo leaves
  nothing for /undo to find and a second /undo takes back the Record before;
  the daily job clears rows older than a day. Undone, the line that said
  `✓ …` says `Undone · …` and loses its button, and the entry is sent again
  under the /undo with its buttons and "Undone.", as a typed "yes" gets its
  answer as a new message. Left recorded (changed in the app, or too late),
  the line loses its Undo and the reply says why, as the button's does; a
  latest Record changed in the app stays the latest, so /undo says so rather
  than reaching past it. The note is saved with the Record, or neither is
  ("The bot's Record and its /undo note are one write").
- **/undo stops at a pasted list** (the review of the whole revamp). A
  list's entries are expenses too, with no Undo, so after Record all /undo
  took back the expense recorded before the list. Record all now notes its
  entries as not undoable, and /undo, or /undo sent as a reply to the list,
  says "Your last expenses came from a list, which has no undo. Change them
  in the app." A transfer or goal contribution is not an expense, so /undo
  still reaches the expense before one.
- **A delivery Telegram sends again is about the same expense.** /undo keeps
  the entry it chose with the update before undoing, so a resend after a
  failure part way never takes back the Record before it.
- **Every /undo answer is sent, or tried again** (SHR-462). One Telegram
  refused for now was marked done, so the member could have an expense taken
  back and never hear of it. The resend undoes nothing twice: the update also
  keeps the transaction it took back, so an entry recorded again meanwhile
  stays recorded. It turns the line above if that was refused too, and answers
  once, with the entry and its buttons, or "Undone. It has been recorded or
  discarded since." when it no longer waits. An entry or a Record that can't
  be read is answered "Couldn't undo that just now" or tried again, and once
  undone always tried again; it is never "nothing to undo". Accepted: a
  /undo that undid nothing because it found nothing, met a list or couldn't
  look keeps no expense, so when resent it looks again, as a bare "yes" about
  nothing does, and could take back one recorded in between; the answer shows
  it with Record.
- **Known, as with the Undo button**: after a typed "yes", the message it
  answered also says `✓ …`, and stays so after an undo; only the tick reply,
  which the entry is tied to, turns.
- **Linking says who, what to send and where help is**: `Linked as Alex.
  Send a receipt, "42 groceries", or a question. /help for more.`

## The review of the whole revamp

After phase 8, six reviewers read the revamp whole, a slice each (the shell
and Overview, Money, Wealth, Planning and Settings, the bot's 8a–8b and
8c–8d), for what the parts' own reviews could not see: features lost, the
same figure worked out two ways, failed loads read as none, words that
disagree. No security problem was found. What changed:

- **Pay due is not a bill.** The bot's upcoming bills took every recurring
  item, pay included, so cash cover in the brief, the monthly review and the
  morning nudge read "short by AED 19,000" on a pay week where Overview said
  covered. Only amounts going out are bills; pay is listed apart for the
  bot's answers.
- **A failed load is never shown as none.** Overview, with the records or
  the recurring bills never loaded, said "All clear", zeros and "none yet";
  each panel resting on them now says it couldn't load them, and the title
  says "Couldn't check everything". Net worth and the cash cover are
  withheld only when their sources never loaded, as Wealth does. Tax years
  checks the holdings and dividends it is built from.
- **Insights' breakdown is not brought back.** Every category against its
  usual (unbudgeted ones too), "came in under", and the purchases behind a
  move went with Insights (phase 4b). Budget's Usual column and Overview's
  Where it went cover the common case; the household chose to record the
  loss rather than rebuild it.
- **Autopay questions have their own switch**, "Autopay bills", under the
  questions in Settings → Telegram (`autopay_enabled`, a migration). They
  were switched off by "Missed bills", a morning nudge that needs no answer.
  A household with missed bills off keeps autopay questions off.
- **A statement is "Checked"**, in the app as in the bot: "Mark checked",
  "Checked by …", "Checked (n)". One the bot is asking about reads "To
  check", as To do says, not a grey "Waiting".
- **"Stops when work stops" on a group stops its subcategories**: their
  records are where the spending is, so marking the group changed nothing.
- **Smaller disagreements, made to agree** (each was two places with two
  answers):
  - Recurring's strip counts late pay among those to mark paid; Net worth
    counts stale prices as Investments does and flags a card or loan checked
    long ago; Overview says unconfirmed balances are "counted as entered";
    Budget keeps the minus sign where refunds outweigh spending.
  - Where it went shows uncategorised spending; Recent lists posted records
    only; What changed names its three-month window.
  - Month end does not ask for a category on a refund filed with its
    purchase; a rule whose category is archived offers no Apply; Goals &
    debts says where the household's cash reserve is in one person's view;
    a new card lists no statements from before it was added.
  - The bot: a range change leaves sold holdings out; a failed feed gives no
    day change; a shared holding's sale profit is halved in one person's
    view; a balance never set is said to be not confirmed; a bare "yes"
    counts only an entry whose message offers Record; two taps on Record at
    once keep the first's Undo; a paste that can't be listed answers in the
    one format and offers Record or a question where it can.
- **Code the revamp left behind** went: helpers only their tests used, and
  about fifty unused Overview classes. Two shared with the bot's library
  (`liquidAssets`, `formatCashCoverLine`) stay for now, as their tests
  reach across both copies.

## An avatar stays beside its name on Goals & debts

On a narrow window the name column of the goal and debt tables was squeezed
to a sliver, and the row's flex-wrap pushed the avatar onto a line above a
long name, so the initial and the name no longer lined up.

- **The avatar and the name are one line.** The cell no longer wraps; a long
  name wraps inside its own block, next to the avatar, which is centred on it.
- **The name column keeps room, and a laptop needs no scrollbar.** Each fixed
  column is as wide as its content needs (the longest status, "Beyond the
  plan", sets the last), and the name column takes the rest. The tables'
  minimum width fits a 1280px window, a 1920px screen at 150%, without a
  scrollbar; only a narrower window scrolls the card rather than squeezing the
  name. A first version set the minimum at 1,000px and put a scrollbar under
  every goal card at that width.
- **A number's header sits over its numbers.** Target, Saved, Needs a month,
  Pace, Owed, Rate and Minimum are right-aligned like their cells; the table's
  own left-aligned headers had won over the column's alignment.
- **A debt's flags sit under its name.** "Not in net worth" and "Link account"
  were siblings of the avatar and wrapped on their own; they are now part of
  the name block.
- Every other avatar-and-name cell in the app was checked in a browser at
  1008px wide and none wraps.

## A debt's payments are the records filed under its category

A loan's instalments are recorded as ordinary expenses under the category the
household keeps for them (Car EMI, say), so nothing tied a debt to what was
paid on it, and its drawer could not say how much had gone in.

- **One setting ties them:** `debts.payment_category_id`, chosen on the
  debt's details as "Payments filed under". The Payments tab lists the money
  that went out under it: a whole record filed there, or a split record's
  line filed there. Money coming back in under it is not a payment.
- **A category, not a link per payment.** Every instalment is already filed
  under it, by hand, the bot or a statement, so nothing more has to be done
  for each one, and a payment recorded later shows at once.
- **Honest about how far back it goes.** The tab says where Rokda's record
  starts: a loan paid for months before the household started recording is
  not read as paid only since then. The bank's own balance stays the debt's
  balance; the payments are not subtracted from it.
- **An instalment dated after today is planned, not paid** (SHR-421). It is
  left out of the list and the totals until its day, rather than listed as
  Scheduled: the tab says what has been paid, and Activity's Scheduled view
  already lists what is coming.
- **In the drawer, not a row that expands.** The drawer already opens from
  the row, and a table that grows under one debt would push the others down.
- **Each tab starts at its top.** The drawer's tabs share one scrolling body,
  so Payments chosen after scrolling down Details to its category opened part
  way down the payments. Every kit drawer now scrolls a newly chosen tab to
  its top.
- Payments are not transfers into the loan's account: an instalment is part
  interest, which is spending, and the household records the whole of it as
  the expense it budgets for.

## A calendar day opens in a dialog, not beneath the calendar

A day chosen on Activity's calendar listed its records under the whole month,
so they had to be scrolled to and scrolled back from.

- **A dialog in the middle of the screen** (the kit's Modal): the day, how
  many records and what was spent and earned that day, then every record of
  the day, the dialog scrolling on its own rather than offering Show more.
  It closes with ×, Escape or a click on the dimmed page.
- **Not a side drawer.** The drawer is where a record is edited; a day is
  read and closed, and a dialog over the calendar keeps the month in view
  around it.
- **Opening a record closes the day.** The transaction editor is a modal of
  its own, and two modals cannot both hold focus, so the day's dialog closes
  as the editor opens.
- **The kit's Modal** holds focus, makes the page behind inert and gives
  focus back to what opened it, as the drawer does.
- **In the middle of the page, beside the sidebar.** Centred on the whole
  window, the wide dialog covered the menu; it now centres in the page beside
  the 240px sidebar, and is at most 960px wide. Below 900px, where the
  sidebar is a bar on top, it uses the width.

## A payment can cover several months

The rent is paid by post-dated cheques, each for two months. Counted whole in
the month it cleared, a cheque put that month twice over the Rent budget and
left the next with nothing spent, so the budget and the month's spending read
wrong every month.

- **`transactions.covers_months`** (1 to 24; null is one) says how many
  months a payment covers, from its own month on.
- **Every total by month counts a share in each** (`lib/spread.js`,
  `spreadForMonths`): Budget (the month, the year, a line's records, who
  carries what), Overview's month, its chart, Where it went and the budget
  track, To do's category running high, Month end's closed month, and the
  bot's budget alerts, spending checks, brief and category questions (one
  copy in `applib/spread.js`). The shares are divided in whole cents, the
  first taking what is left over, on the same day of each month (the last
  day where a month is shorter). A share dated after today counts once its
  month comes, as a scheduled record would.
- **The payment itself is still one record on its day.** Activity lists it as
  paid, with "Covers 2 months"; a bill is settled by it; duplicates,
  statements and the editor see it as it is. A line's records in Budget show
  the share, marked "share 2 of 2".
- **Filled in from the bill, once, in the database.** A payment can be
  recorded by the app, the bot's autopay question, a statement or a message,
  so a trigger fills it in on the way in rather than each path knowing: a new
  payment left blank that matches an active bill repeating every N months (2
  to 24) covers N. It matches when it is in the bill's category, moves money
  the bill's way, is within a fifth of its amount, and is on its account when
  the bill names one. Mark paid fills the editor's "Covers" the same way; a
  number chosen is kept.
- **Yearly bills are left alone for now.** Spreading an annual premium over
  twelve months was not asked for; a yearly payment counts in its month.
- **Planning's long-run averages still read payments on their dates.** Over
  several months the difference is a share moved by a month, and those
  inputs also match pay and loans to their records, which need the records
  as made.
- The bot reads payments covering several months made up to 23 months before
  a window as well, so a share inside it is not missed.


## A PPF account is kept by its rules

A PPF account grew by a deposit each April and by interest nobody typed in,
so its balance was a figure entered by hand that was wrong most of the year,
and the deposit was a bill recorded as spending, which it is not.

- **The value is worked out, as a fixed deposit's is** (`accounts.scheme =
  'ppf'`, `private.ppf_value`). It starts from the passbook: the balance
  (`principal`) on the day it was read (`balance_as_of`). Each month earns
  the yearly rate over twelve on the balance after its 5th (a deposit by the
  5th counts that month), the year's interest is added on 31 March, and
  nothing is earned from maturity on, when the last year's interest is
  added. `accounts.interest_building` holds what this year has earned and
  not yet been added. The daily FD job touches the account so it moves with
  the calendar; a deposit, edit or deletion re-values it at once.
- **No extension is assumed.** An account held from abroad cannot be
  extended past maturity, so To do asks for the withdrawal from 90 days
  before it, and the value stops growing at maturity. The last deposit is
  the April before maturity.
- **A deposit is a transfer, in rupees.** It moves money between two of the
  household's accounts, so it is neither spending nor income, and it is
  recorded in rupees on both sides (`record_transfer` and `update_transfer`
  take a currency and the rupee amount), the AED figure at the day's rate.
  An edit that leaves the rupees alone keeps the AED it was recorded at.
  A transfer keeps the currency it was recorded in: one recorded in AED
  between two rupee accounts (from before transfers kept rupees, or made
  before a rate was set) is edited in AED, and is not converted; so is one
  whose sides "Make these one transfer" joined in two currencies (SHR-417).
- **The yearly deposit is a bill that moves money**
  (`recurring.transfer_to_account_id`). It reminds like any bill, and Mark
  paid opens a transfer from the account it is paid from to the PPF. Such a
  bill has no category. It is not meant to be autopay: the bot's autopay
  confirmation records spending.
- **The ₹1,50,000 limit is warned of, not refused.** The bank refuses the
  excess; the app only says the year's deposits would pass it.
- **The passbook corrects drift.** Bank rounding and a rate change mid-year
  are not modelled; entering the next passbook balance and its day starts the
  sum again from there.
- **Everyone who writes the account can work out its value** (SHR-416). The
  account trigger runs as whoever writes the row: a member saving a
  passbook, the daily job, and the price feed storing a new rupee rate,
  which re-values every rupee account. So members and the service role may
  run `private.ppf_value`, as they may run `household_today()`. It runs as
  its caller, under row-level security, and the API does not serve the
  private schema, so it reads nothing the caller could not read already.
- **A month that ends on the day of maturity counts.** A PPF matures at the
  end of a financial year, on 31 March, and March earns its interest before
  the last year's is added.
- **The bot never sets a PPF account's balance**, as it never sets an FD's.
  The check-in leaves it out, a balance typed for one is refused with the
  reason (it is worked out; a new passbook goes in the app), and
  `apply_bot_proposal` skips it: confirming one would set its passbook day
  to today with the old passbook balance, so the deposits since would fall
  out of it.

## Net worth says what changed

Net worth gave the figure and its trend, but not where a month's change came
from, how much of it could be reached, or what it was heading for. Three
things are added, from figures the app already has, and no Ask box: the
household reads the page rather than querying it.

- **What changed is measured against a closed month.** A closed month now
  keeps what its totals were made of (`net_worth_snapshots.parts`: cash and
  bank, fixed deposits, investments, schemes, other assets, credit cards,
  loans, in AED). Today's parts are set against the latest month that has
  them. Rebuilding a past month from balance edits and price history was
  ruled out: balances are snapshots typed in on different days, so a
  rebuilt month would be a guess.
- **Parts are kept only for a month closed on the live totals.** A total
  edited by hand cannot be split, and parts that did not add up to the
  totals beside them would mislead for good, so such a month keeps none and
  the comparison uses an earlier one, or waits.
- **Debt paid down is a gain.** Each group is shown by its effect on net
  worth, so a smaller loan reads as a plus, as it is.
- **Broker funds sit with investments, and schemes are their own group.**
  Broker cash is waiting to buy holdings; a PPF or provident fund is held by
  a rule, so it is not "investments" that can be sold.
- **Within reach means days.** Cash, bank balances and investments that can
  be sold are within reach; fixed deposits, schemes and other assets are held
  until a date or a rule lets them go. Breaking a deposit early is possible
  but costs, so it is counted as held.
- **The debt ratio has three plain bands**: under 30% healthy, under 50%
  worth watching, above that high. Only high is coloured.
- **A milestone is a round number in the currency on screen** (1, 2.5 and
  5 times a power of ten), so a household viewing in rupees sees a round
  rupee figure. Its date uses the pace from the oldest closed month within a
  year to today; with no closed month, or no growth, no date is promised.

## Net worth says why it changed

What changed says where net worth moved: cash, deposits, investments, debts.
It couldn't say why, and a bigger investments line reads the same whether
the household put money in or markets rose (SHR-232). Share trades now
record every buy and sale with its cash, holdings keep a value a day, and
the rupee rate has a history, so the change can be split by cause from
records alone. **By cause** beside **By group** in the What changed card.

- **The causes are what the household can act on:** kept from income
  (income less spending, by Cash flow's rules), loan principal that
  instalments counted as spending, markets, the rupee, and accounts and
  holdings first recorded since. Moving money between the household's own
  accounts, or from a broker fund into a holding, is none of these, as it
  changes nothing in the total.
- **The period starts the day after the parts were taken.** A close reads
  today's balances, so a month closed on the 3rd holds the 3rd's. Records
  dated on the day of the close are taken to be in it already.
- **Markets are measured holding by holding:** its value now, at the
  close's rupee rate, less its value on the day of the close, less what was
  bought and plus what was sold since. A buy at an unchanged price is
  nothing; a deposit is never a gain, and a withdrawal never a loss.
- **The rupee is its own line,** on today's rupee balances and holdings:
  what they are worth now against what they would be at the close's rate.
  The dollar is pegged, so it has none.
- **Loan principal is given back once.** An instalment is filed as spending
  under its debt's category, yet the part that paid the loan down moved
  money from cash to the debt. That part is at most what was paid and at
  most what the loans fell, so it is never counted twice.
- **What the records don't explain is shown, never spread.** Balances are
  typed in on their own days, deposit interest is not recorded, and some
  spending is entered late; all of that lands on "Not explained by the
  records", with the causes summing to the change exactly once it is added.
  A holding with no value on record at the close is named there rather than
  given a guessed market movement.
- **Household only,** as What changed is: a closed month is the
  household's. Debts are now read with the page's other data, for their
  payment categories.

## Budget says what is safe to spend

Budget said how much of the month's budget was spent and whether that was on
pace, but not what could still be spent each day, where the month would
end, how earlier months went, or where the household spends with no budget.

- **Safe a day sets the bills aside first.** What is left of the budget,
  less the bills still due this month in the budgeted categories, over the
  days to go with today counted. Without that, the day the rent goes out
  would make every earlier day look generous. A bill is a recurring row with
  a category in a budgeted group; one without a category cannot be placed,
  so it is left out. A bill whose day has passed unpaid is still to come.
- **The forecast separates bills from day-to-day spending.** It adds to
  what was spent the bills still to come, and carries the rest of the
  month's spending (spent less the bills already paid) at its daily rate.
  Carrying everything at one rate would count the rent again for every
  remaining week. It waits until a third of the month has gone, as the pace
  verdict does.
- **The track record reads each month as Budget read it then**
  (`monthBudgetTrack`): months with no spending budget are skipped, not
  counted as within.
- **Not budgeted yet uses Budget's usual month** (up to six earlier months
  with records), from 100 a month, five at most, savings categories left
  out. + Budget offers the usual rounded up to the next 50, as a starting
  figure to change.

## Recurring finds what looks like a subscription

Subscriptions were only known once someone added them as bills, so one
paid on a card went unnoticed, and so did a price rise. Recurring now looks
through the records for them and offers each as a bill.

- **A steady rhythm and a steady amount.** Charges from one merchant
  (grouped by the reduced name the bot uses, `normaliseMerchant`) count when
  every gap fits one rhythm: weekly 6–8 days, monthly 26–35, quarterly
  84–98, yearly 350–380. It takes three charges, or two a year apart, and
  each within 15% of the usual amount. Shopping at one shop rarely passes
  both; whatever does can be set aside.
- **One company, two subscriptions.** Charges are grouped by amount within a
  merchant, so two plans billed by one company are two rows; a price rise
  within 15% stays one row and is shown as the latest change.
- **What a bill already covers is not offered.** A bill whose name reduces
  to the merchant's (or contains it), or one for about the same amount in
  the same category, covers it. Every bill in the household counts, so one
  person's view does not offer the other's bill again.
- **Stopped is said, not guessed away.** Two missed charges (for a yearly
  one, a month past its date) reads May have stopped, so a cancelled one
  can be checked; three missed, and it is no longer listed. Stopped ones
  are left out of the yearly total.
- **Not one is kept for the household**, in `subscription_dismissals` by
  the reduced merchant name, not in the browser, so neither person sees it
  again on any device. Nothing else is stored: the list is worked out from
  the records each time.
- **Add as bill is an ordinary bill**, filled in and saved by a person, so
  it gets reminders, settles by matching as any bill does, and counts in
  Budget's bills to come.

## Cash flow shows where the money went

Overview's chart says how much came in and went out each month, and Budget
says how a month went against its plan; neither showed where a month's money
went as a whole, or how much of it was kept over time. Money has a Cash flow
tab for that, after Budget.

- **One flow, both sides equal.** Income by group on the left, joined into
  one bar, then out to spending groups, savings and kept on the right, each
  band as thick as its money. When more went out than came in, the gap is
  drawn as "From savings and balances" on the left, so the two sides always
  add up and nothing is drawn as negative. With one source, the source is
  the joining bar, rather than a block of grey that says nothing.
- **Savings are going out, as on Overview.** Money into a savings category
  is its own band and its own column, but Went out and Kept count it as
  Overview does, so this page's figures agree with Overview's month. Kept is
  what stayed in the accounts on top of it.
- **Seven bands at most on the right**, the six biggest groups and
  Everything else, then savings and kept: past that the bands are too thin
  to read or to click. Groups, not categories, as on Budget.
- **The names are links, not text in the drawing**, so they can be read by
  a screen reader, tabbed to and opened (a group's records for the period).
  Kept, Everything else and money from reserves have no records of their own
  and are not links.
- **A refund larger than its group's spending** cannot be a band; it is left
  out of the drawing, said in a line under it, and kept in the figures.
- **The rate over time is weighted by income**: all that was kept over all
  that came in, over the finished months, not an average of monthly
  percentages, where a month of little income would count as much as a
  month of a bonus. The running month is left out, as on Budget's year.
- **Nothing is stored.** Everything is worked out from the records, by the
  same rules as every other total (`lib/cashFlow.js`).
- **Not done:** income by account rather than category, and a flow through
  subcategories; both can follow if groups prove too coarse.

## The bot checks a broker statement

Units drift from the broker when a trade goes unrecorded, and finding which
one meant comparing every holding by hand (SHR-372, share trades step 5). A
member now sends the bot the broker's holdings download, or screenshots of
the broker app captioned "holdings", and gets the trades that explain each
difference to confirm.

- **Every proposal is an ordinary trade confirmation.** A difference becomes
  the same draft a typed trade does, previewed by the database and saved by
  `apply_bot_proposal` only on a yes, so nothing a statement says is written
  without being seen. Each is recorded with source `statement`, which
  `apply_bot_proposal` now takes from the proposal (`statement`, or else
  `bot`; never anything else). Each of a statement's proposals has a key of
  its own, so a redelivered message finds them instead of asking again.
- **Only what the figures explain is proposed.** More units: a buy of the
  difference at the price that moves the app's average to the statement's.
  Units times a whole number with the average divided by it: a split. A stock
  only on the statement: a new holding, if the statement gives its currency.
  Anything else (a line not read in full, another currency, a buy price at
  or below zero, a sale that moved the average, the same units with another
  average, a line matching two holdings) is listed for the app. Averages
  within half a percent agree, since brokers round them and differ on
  brokerage.
- **A sale is not proposed.** A holdings statement has no sale price, and the
  bot asks one question at a time, so asking for several would hold every
  other proposal up. The reply gives the message that records each sale, for
  the member to send with its price.
- **Nothing is sold or deleted for being missing.** A holding at the broker
  that a download leaves out is listed. A screenshot shows part of a list,
  so nothing is listed as missing from one. The broker is the fund most of
  the matched holdings pay from; with none matched, nothing is called missing.
- **The broker's cash is offered, not applied**, as the fund's balance. When
  it is offered, and as of which moment, is in "A broker statement is checked
  as of its own day".
- **Dated the statement's day**, read from it where it says, or today. A day
  after today is a misreading and is not used.
- **A spreadsheet is read without the AI service**: its heading row is found
  by column names (symbol or name, quantity, average), so a file that isn't
  a holdings download (a bank export) goes on as any file does. `.xlsx` is
  read with SheetJS from npm (0.18.5, the last version there). Its known
  advisories concern crafted files; only a linked member's files reach it.
  The column names are the common ones and are to be checked against the
  household's own downloads, which stay out of this public repository.


## A broker statement is checked as of its own day

The check compared an older statement with today's units and dated each
correction the statement's day, so a sale recorded correctly after the
statement came back as a made-up buy. An older statement's cash, confirmed,
was stamped as today's balance, dropping the trades and dividends since. And
rows for one stock in two currencies were added up, the result depending on
which row came first (SHR-419; review pass 2, findings 3 and 9 in SHR-411).

- **What moved since is listed, not compared.** A holding with a trade dated
  on or after the statement's day is listed for the app ("traded on or after
  the statement's day") and gets no proposal. The statement's own day counts
  as after it, since a broker's holdings can leave out that day's trades.
  Working out each holding's units on the statement's day was the
  alternative; it would copy the database's replay into the bot for a case a
  fresh download avoids. A holding traded since is not called missing from
  the statement either: it may have been bought after it.
- **A fund that moved since keeps its balance.** The cash is shown and not
  offered when, on or after the statement's day, a buy or sale went through
  the fund, a dividend was paid into it, or its balance was confirmed.
  Setting the balance then would lose that money, so the member confirms the
  balance in the app, whatever else the statement leaves.
- **Cash waits for what the statement leaves to do.** The cash already holds
  every trade behind the statement's differences (a buy to confirm, a sale to
  send) and behind most lines left for the app (a stock in another currency,
  a sale that moved the average). Offered beside them, whichever was
  confirmed first would throw the other out: the trade would move the fund
  under the cash, or the cash would fail its check for having moved. So
  while any is left, the cash is shown and the balance is set in the app
  once they are done. The one exception is the same units with a different
  average, which moves no money.
- **Cash keeps its statement's day.** Confirmed, it is the balance at the
  last second of the statement's day in Dubai, or now for a statement of
  today. Every reader of the date (the month-end check-in, the dividend
  question, the app) then sees the statement's day, and the trades and
  dividends after it move the fund as usual ("Never counted twice", in "A
  broker's cash is an account"). A trade dated the statement's day with no
  time, recorded later, moves the fund too: the statement's own day counts as
  after it, for the cash as for the holdings. One given a time on that day
  counts as in the cash, since its moment is before the stamp.
  `apply_bot_proposal` takes the day from the proposal (`as_of`) and skips a
  statement's cash, as changed, if the balance was confirmed after that
  moment.
- **One stock, one currency.** Rows for a stock are added up only when their
  currencies agree; a row without one does not agree with a row that has
  one. Otherwise the stock is listed ("listed in more than one currency"),
  whatever the order of the rows.

## The bot's AI calls say what they cost

Every AI call was logged with its tokens (SHR-288), but not its cost, so the
household could see how much the bot was used and not what it came to. The
AI service reports a cost with every answer (`usage.cost`, in its credits,
which are US dollars); the bot dropped it. It is now kept on each call
(`telegram_call_log.cost`) and shown in Settings → Telegram, Diagnostics:
the 30 days' total and each day's.

- **Only as reported.** A call turned away, one that failed, and every call
  made before this change reported no cost. They are counted as unknown and
  the page says how many, so the total may be a little low; the cost is never
  worked out from the tokens and a price list, which changes without notice.
- **In dollars, as billed.** The AI service charges in dollars; converting a
  fraction of a cent into dirhams or rupees would add a rate and no meaning.
- **Not a transcript.** The log still holds no message or reply text. What
  was said is kept apart, for 90 days (below).


## The bot keeps 90 days of what was said

The household could not look back at a conversation with the bot: only the
last question and answer were kept, the reminder tables say that a reminder
went out but not what it said, and a message the bot read and set aside left
no trace. Now every message in from a linked member and every message out to
one is kept in `telegram_events` for 90 days, and Settings → Telegram lists
it under Messages, newest first, a hundred at a time.

- **90 days, then deleted.** A record of a household's money talk is
  sensitive, so keeping it is a choice with a limit (the household chose 90
  days). The morning run deletes anything older, and the page asks for no
  more than that.
- **Both members read both chats.** The transcript is the household's, like
  the transactions it talks about; each message says who sent it or whom the
  bot answered. Only the bot writes it: members can read it and nothing else.
- **A link code is never kept.** A message is recorded only after the bot has
  checked it for a link code and answered one, and a message from a Telegram
  account that isn't linked is not recorded at all. The check reads exactly
  what would be recorded, so a code in a file's name counts too (SHR-415).
- **Only the member's own chat is kept.** A tap or a reaction is recorded
  only when it comes from the member's private chat with the bot, the check
  every button already makes before acting: what happens in a group is not
  the household's to keep (SHR-415).
- **What is recorded**: text, a photo's caption, a file's name and caption,
  the label of a tapped button, a reaction's emoji, and every message the bot
  sent or changed (an answered question becomes `✓ …`, recorded as Edited).
  The morning run's messages are marked Morning message. Pictures and files
  themselves are not copied; receipts are kept where they always were.
- **Best effort.** A row that cannot be written never holds up a reply or a
  reminder, so the transcript can miss a message; it is a record to look
  back at, not the ledger. A long message is kept to Telegram's own limit of
  4,096 characters.
- **Telegram's retries are recorded once**: a message in carries Telegram's
  update number, and the same update is not recorded twice.


## Month end's leftovers from the revamp

The fresh review of Month end (the revamp, phase 4d) left small findings for
later (SHR-387). Most were plain fixes: a step a link names that the month
hasn't, a future month left in the address, steps that weren't headings, a
duplicate's Delete that nothing announced, two quick category choices that
undid each other's box, the old Statements address showing Net worth for a
moment, and ticks kept for statements settled elsewhere. These were choices:

- **A category new this month is a change from nothing.** Once there is a
  usual month to compare with, a category with no earlier spending has a
  usual of nothing, so a large first spend on it is among the biggest
  changes; it was left out however large. Until there is a usual month, the
  card lists the biggest categories, and its (i) now says so rather than
  explaining a usual it doesn't show.
- **Against budget says what was spent outside the budget**, as the review
  did before the revamp and Budget's Outside budget row does.
- **No close is offered from the running month while no account is open**,
  as on Net worth: a close records the accounts' balances.
- **`step=all` opens every step, and closing one leaves the others open.** A
  click on a closed step still opens it alone, as the prototype's steps do.
- **The statements table wraps a long difference** rather than widening:
  it sits in the page from about 1,170 px wide, where a statement that
  didn't match pushed it past 1,240. Narrower, it scrolls, as every table
  does. Both tables keep the tick column, empty in the checked one, so their
  columns line up.
- **A month in another year is named with its year** in a closed month's
  changes ("on Dec 2025"), where a close a year back read as last month's.
- **Links out of a closed month offer the way back** to its page, as the
  steps' links always did.

## Net worth's leftovers from the revamp

The fresh review of Net worth and the account drawer (the revamp, phase 5a)
left small findings for later (SHR-387). Most were plain fixes: "Closes on
the nullth" for a card with no statement day, "1 accounts", "No accounts
yet" beside a listed card, Escape answering the wrong question while the
drawer asked about leaving for a tab, a ticked Confirm that didn't count as
a change, an unknown account left in the address, the unconverted balance's
note only in a tooltip, Confirm buttons that didn't name their account,
closed accounts that no longer opened, and Planning and an empty Overview
still linking to the Accounts tab (they now open the add-account drawer).
"Checked {n}d ago" on a card or loan was already fixed by the review of the
whole revamp. These were choices:

- **The browser's Back asks before it takes unsaved changes away.** The
  account drawer is opened through the address, so Back closed it and lost
  what was typed. The app's router can't refuse a navigation, so while there
  are changes the drawer puts one extra step in the history at the same
  address: Back takes only that step, and the drawer asks "Discard
  changes?" as Escape does. Save, Discard and the tabs take the step away
  first, so nothing is left for a later Back to land on. The holding and
  goal drawers have the same finding and can use the same guard
  (`lib/useBackGuard.js`).
- **The month change says from when.** With the month just ended not
  closed, "this month" compared today with an older close; it now says
  "since {month} closed".
- **A month not closed is named, whatever is in view.** The line under the
  chart named the month just ended only while the close could be offered,
  and said "Every month is closed" past an older month that was skipped; it
  now names them. The Close button still needs an open account, as Month
  end's close does.
- **The chart names its months** (every third, and Today), as the
  prototype does, and **the history table keeps assets and liabilities**
  beside net worth and the change, as the old Accounts tab's did: the
  prototype's three columns lost what each month was made of.
- **No limit used from a balance nobody confirmed.** On a card without a
  statement day the share comes from the balance, and from an unconfirmed
  one it looked as sure as any other; it now says the balance isn't
  confirmed. With a statement day the share comes from the cycle's records,
  as before.
- **The account drawer says when the balance was last confirmed**, on a
  card's Details too, where only the ledger's chips hinted at it.

## Investments' leftovers from the revamp

The fresh review of Investments and the holding drawer (the revamp, phase
5b) left small findings for later (SHR-387). Most were plain fixes: "1
have" for one holding, a Sold row's profit with no currency, the
concentration's name cut short, a stale-price chip that said only "{n}
stale", an old valuation's date with no year, a price-feed failure shown at
the foot of the form below where To do's Update price lands, Confirm delete
still armed after a look at another tab, a failed save's error on every tab,
and the keyboard left on the drawer rather than its tab after a trade saved.
These were choices:

- **"{n} untagged" counts what the table's chips count.** It counted only
  holdings with a value, so a new holding not yet priced had a chip in the
  table and no place in the count.
- **Allocation leaves out a holding with no confirmed valuation**, as the
  Value figure and the concentration do. A feed price with no quote time
  stores a value but no valuation date, and the bar added it to a total the
  figure beside it didn't. The bot's copy of the function changes with it.
- **Exchange rates that fail on their own say so.** A refresh whose prices
  came in but whose rates didn't was reported as done; it now warns that
  rupee holdings are valued at the last rate (dollars use the fixed peg).
- **Try again waits for the refresh it started.** Pressed twice, it started
  two.
- **All nine columns fit from 1,100 px.** The table needed about 950 px of a
  card that had 780 to 900, and Today scrolled out of sight. Below 1,240 px
  the columns sit closer, a price's currency goes under its figure and a
  holding's chips under its name; no column was dropped.
- **The chart names its days**, three dates and Today, as Net worth's chart
  names its months.
- **Back asks before it takes unsaved work away in the holding drawer**, with
  the guard Net worth's account drawer has (`lib/useBackGuard.js`). Choosing
  another tab takes the guard away before the address changes, and puts it
  back once there, so the tab's own address doesn't strand it.
- **A holding the household doesn't have leaves the address**, once the
  holdings were read, as an unknown account does. One that was open when it
  was deleted elsewhere stays, so its draft can be copied.

Left for later: the page on a phone, as the app is built desktop first.

## Dividends' leftovers from the revamp

The fresh review of Dividends (the revamp, phase 5c) left small findings
for later (SHR-387). Some were plain fixes: two button groups both named
"Show" (now "Income or tax years" and "Received or earned"), and the tax
year drawer's values starting lower-case, as the same words do mid-line
elsewhere. These were choices:

- **Coming up keeps a form a row.** It had one form at a time, so opening
  Record on a second row dropped what was typed in the first. Each row now
  keeps its own until it is saved or left, and closing one hands the
  keyboard back to that row's Record or "⋯" (or to the list, when the row
  went with it).
- **The "⋯" opens a small menu to its right.** It used the kit's 280 px
  panel, anchored at its right edge, which at 1,100 px hung off the card's
  left side. The kit's panel is unchanged; this menu is narrower.
- **What "presumed" means is a press away**, on the chip itself, as the
  Feed chip's details are: a tooltip never shows to a keyboard or a touch.
- **The chart's arrow keys step from this month.** By month runs twelve
  months past today, and with nothing picked the keys started from the last
  of them. The kit's key handling takes a resting point for such a chart;
  the others still rest on their last point.
- **A tax year that leaves the list stays open.** A refresh that took its
  dividends away, or a change of view to the other member, closed the
  drawer and whatever was typed in it. It now stays on what it last showed,
  with a warning, as a holding deleted elsewhere does.

Left for later: the one-off question on a phone, as the app is built
desktop first.

## Planning's leftovers from the revamp

The fresh reviews of Planning (the revamp, phases 6a to 6c) left small
findings for later (SHR-387). Some were plain fixes: Plan's bands named
twice to a screen reader (by the heading and again by the card), the
comparison line drawn across a missing value, Plan's figures carrying the
retired summary's extras, a done shared goal at full size in one person's
view, "saves 0" in interest, and Edit opening while Checked today was still
saving (its read then closed the drawer). Plan's Cash reserve tile and its
timeline goals already opened the right place (#195), and a failed Checked
today was already dropped with the note (#204). These were choices:

- **Extra a month refuses what it can't read.** A number field reads "2e"
  as empty, so it was taken as no extra at all; the browser's own flag now
  marks it, as an amount below nothing is. A figure typed while the last
  was saving is kept, and one person's view shows the saved figure, never
  one typed in Both.
- **"Not in net worth" says why and leads to the fix.** Link account was
  offered for an account that was closed or had no value in dirhams, where
  it changed nothing. The chip gives the reason when pressed, and the way
  in is Link account (no account), Change account (a closed one) or Value
  its account (opens that account).
- **Status chips say why on a press**, not in a tooltip, which never shows
  to a keyboard or a touch.
- **A goal's drawer behaves like a holding's.** Deleted elsewhere it stays
  with its draft and says so, with only Close; an address naming no goal
  is cleared; Back asks before unsaved changes go.
- **A click outside a drawer only asks.** The second click outside a
  drawer with unsaved changes discarded them, with nothing to say it
  would. That was the kit's, so every drawer changes: outside clicks ask,
  and only Discard, the close button or Escape pressed again close it.
- **A drawer takes focus back when its focused button goes.** With a note
  deleted elsewhere, Save went and focus fell to the page, where Escape no
  longer reached the drawer. Every kit drawer now takes focus itself when
  that happens.

Left for later: the chosen note sitting below the fold on a phone, as the
app is built desktop first.

## Settings' leftovers from the revamp

The fresh reviews of Settings (the revamp, phases 7a and 7b) left small
findings for later (SHR-387). Some were plain fixes: `?link=` naming a
member no longer in the household is cleared, closing a link drawer opened
from a member's drawer hands the keyboard to that member's Link, every
category archived says so rather than "0 in 0 groups", and a rule filing
under a category no longer offered names it. These were choices:

- **A link drawer makes a code at once only when asked for in the app.**
  The address keeps `?link=`, so a reload opened the drawer again and made
  a new code, which stopped the one already sent to the phone. A Link
  button, on Telegram or in a member's drawer, still makes one at once; a
  drawer opened by the address offers Make a new code and says the earlier
  one still works. Which member was asked for is held in memory only, so a
  reload never counts.
- **The drawer watches its code.** It kept showing a code after a Telegram
  had used it. While a code shows it reads the member's row every 4 seconds:
  the bot clears the code's expiry when it is used, and a newer code
  changes it. A used code says the member is linked and reads the household
  again; a replaced one offers a new code, as does one past its 15 minutes,
  which the bot no longer takes (SHR-415). Nothing is read once the drawer
  closes. Each Link, Make a new code or Try again asks for one code, even
  where development's Strict Mode opens the drawer twice.
- **A switch saving is busy, not disabled.** Disabling it dropped the
  keyboard to the page. The kit's switch takes `busy`: it says so to a
  screen reader, ignores a second press, and keeps focus. Every switch can
  use it.
- **The empty states carry their own button.** Starter set, + Category or
  + Rule sits in the empty card as well as in the header or the card's
  foot, since the empty card is where the eye goes.

## The bot's leftovers from the revamp

The fresh reviews of the bot (the revamp, phase 8) left small findings for
later (SHR-387). Some were plain fixes: an Undo whose entry could not be
read back says Undone and drops its button rather than keeping the tick,
and `APP_URL` is read as a whole address (https, a named host, no login,
port, query or fragment) rather than by its first characters. These were
choices:

- **A typed "yes" leaves the question pointing at its answer.** The answer
  is a new tick line with Undo; the question was edited to the same tick,
  so after an Undo below it still said recorded. It now says `Answered
  below · …`. When the answer fails to send, the question itself shows the
  tick and the Undo, so there is always one way back.
- **A "yes" Telegram sends again finishes what the first one owed.** The
  first delivery recorded the entry and died before its tick line went: the
  retry only said it was recorded, with no Undo. When the record is the
  bot's own from the last ten minutes, the retry sends the tick line with
  Undo and ties the entry to it. A record made elsewhere is only named.
  The same holds for a trade answered yes that came back changed or lapsed:
  a retry whose new preview never sent sends it now, once, and a later tap
  on the old question is only told it is settled.
- **Record says why it did not record.** On a message whose tie to the
  entry was never saved, the entry is as it was shown, so Record no longer
  says it changed: it says "Here it is as it stands", ties the message and
  records on the next tap. An older message, or one that needs more, still
  says it changed.
- **A list's message answers only the list's buttons.** A single entry's
  button on a list message can only be crafted, and would record one line
  behind the list's back, so it does nothing and says to use the list.
- **A 👍 on a list stays a pointer to the list.** It records nothing and
  says to use the list's buttons or reply to it, as now: a reaction cannot
  say which entries, and recording the whole list on a thumb is too much
  for a gesture.

## Overview, Money and the Inbox: leftovers from the revamp

The fresh reviews of Overview, Money and the Inbox (the revamp, phases 3,
4a, 4b and 4c) left small findings for later (SHR-387). Some were plain
fixes: Overview no longer reads Planning's notes; Budget's bars, records
and group rows name their line, month and owner; the Household share card
ends with the shared lines again; the pop-over closes when Tab leaves it;
an avatar beside a written name is not read twice; and the Inbox puts focus
on the next message (or the empty Inbox) after Approve or Reject, and moves
it with the arrows. "Usual months" was already one constant. These were
choices:

- **Overview's title waits for Planning.** The goals short of cash join To
  do once Planning's records arrive, so the count rose a moment after the
  page drew. Until the first read lands the title says "Checking what needs
  a decision…" rather than a number that will change.
- **A range longer than a month is counted whole where it can be.**
  Merchants counts every date in it and names the range. A calendar draws
  one month, so it draws the range's latest month up to today, says that
  the list holds every date, and the stepper names that month.
- **Both custom dates cleared is All dates.** No limit at either end is no
  limit, which is what All dates says; it went back to this month while the
  select still said Custom.
- **Budget's headline reads monthBudgetTrack.** Overview's budget track
  already did; the table's Budgeted row is worked out beside it, and a test
  holds the two equal.
- **A failed Inbox read never says "Inbox zero".** One that never loaded was
  already withheld; one that failed after an earlier empty read now says it
  couldn't check.

## Where each fact lives, and how agents write it down

Rokda is built mostly by Claude, with other AI tools now and then, each
session starting cold. The same facts lived in the repository's docs, Linear
documents, handover pages and issue descriptions, so sessions rediscovered
things, opened duplicate issues, and left statuses that no longer said what
was true (design: `docs/superpowers/specs/2026-12-15-ways-of-working-design.md`).

- **One home for each kind of fact.** The repository holds what the app does
  and why, because those change in the same pull request as the code and
  cannot drift from it. Linear holds the work (what's next, in progress,
  blocked), the owner's own steps, and anything private. The data stays in
  Supabase.
- **One set of rules for every tool**, `AGENTS.md`, which `CLAUDE.md` imports.
  A rule written for one tool only would be followed by that tool only.
- **An agent signs what it writes in Linear**, with the tool, the date and
  the session link. Every agent posts as the owner's account, so the
  sign-off is the only record of who wrote it.
- **A pull request refers to its issue without closing it** ("Refs SHR-n").
  A merge is not the change being live: a migration may still need
  applying, and the release check may fail. The agent closes the issue
  after checking.
- **A privacy check in CI** reads only the lines a pull request adds, and
  fails on a key, a personal email address, or a word from the owner's
  private list, kept as a repository secret so the list itself is never
  public. Text already in the history does not block new work.
- **The QA labels are retired.** The September process (one agent builds,
  another verifies, labels mark each stage) is replaced by a review form any
  tool can fill in and attach to the issue.

## What must pass before a merge, and what proves a release

CI tested every pull request, and "production matches main" proved after
each merge that the database and Edge Functions matched the commit. Four
gaps remained (design: `docs/superpowers/specs/2026-12-15-release-checks-design.md`).

- **Every test job is required.** The browser checks and the Edge Function
  tests ran but were not in the `main` ruleset, so a pull request could
  merge with either red. Both are now required (`docs/main-ruleset.json`).
- **"Apply, then merge" is a check, not a memory.** "Migrations applied to
  production" is red while a pull request has a migration missing from the
  committed ledger, and green once it is applied and recorded. It is its own
  check, so waiting for "apply and merge" reads as exactly that and leaves
  every other check green.
- **A release includes the site.** Cloudflare posts a "Cloudflare Pages"
  check run on each `main` commit it deploys. The release job waits up to
  ten minutes for it on its own commit, and fails if the deploy failed or
  never reported: a skipped build or a disconnected integration must not
  read as live. Fetching the site would have needed Cloudflare Access
  credentials in CI, and Cloudflare's API a token; the check run needs
  neither and is Cloudflare's own word for that commit.
- **No isolated preview environment.** A second Supabase project for
  previews would pause after a week idle on the free plan and need its
  schema and synthetic data kept in step. The local database suites
  (behaviour, row-level security as a signed-in user, concurrency) and the
  browser checks against a stubbed backend already test writes and retries
  away from the household's data. This closes the last open item of the
  September release contract (SHR-254).

## Ponytail's rules, folded in; two reviewer agents; which model does what

Agents tend to write more code than a task needs, and from the end of
December there is no second AI model for reviews. The ponytail plugin
(github.com/DietrichGebert/ponytail) tackles the first, but installed it
would inject rules into every session and every sub-agent, reviewers
included, and some of them contradict Rokda's: tests after the code, comments
in one line only, a `shortcut:` comment for known limits, nothing about docs
(design: discussion of 15 Dec 2026, SHR-406).

- **Its best rules are in `AGENTS.md`, fitted to Rokda**, so every tool
  follows them: does it need to exist, then reuse, then the platform, then
  the least code; no code "for later"; find every caller before fixing a
  bug; moved code keeps its checks; say what was skipped.
- **Comments get shorter:** the why, in a line or two. Long explanations
  belong in `docs/decisions.md`, which a comment can point to.
- **Test-first stays where it pays:** money, dates, the database, the bot
  and anything with a branch. Copy, styling and docs-only changes need no
  test, which is where ponytail's saving is real.
- **Two read-only agents** (`.claude/agents/`): `reviewer`, on the most
  capable model, reviews a pull request in `AGENTS.md`'s review form before
  merge; `lean-reviewer` says what could be smaller when asked. Their files
  are plain instructions, so another tool can be given them too.
- **Not installed:** the plugin's hooks, commands, status bar and its local
  session log. Superpowers and the copied design skill stay as they were.
- **Which model does what is written down, and agents start without
  asking** (later the same day). Claude Code's own default is to start a
  sub-agent only when asked and never pick a costlier model unasked, so
  without a rule every delegated job ran as the session did, or not at
  all. `AGENTS.md` now says which self-contained jobs to hand off (design and
  talk with the owner stay in the session), routes searching to Haiku,
  planned tasks to Sonnet and debugging and the review to Opus, lets the
  main model start them itself, and runs the `reviewer` before every merge
  or migration, its review posted on the issue. Effort stays at its
  default: forcing a level would raise the cost of every call.
- **The versions are Opus 5.6, Sonnet 5.6 and Haiku 5.5** (22 Dec 2026).
  `AGENTS.md` names them. The reviewers' files keep the short names, which
  follow the newest version by themselves.

## Sessions: how they start, how they end, and what each task used

A session starts with no memory of earlier chats, and the household wants
to know which model did each task and what it cost, from a record rather
than an agent's word (SHR-408).

- **"Start here" is enough to start.** The agent reads `AGENTS.md` and
  Linear's "Start here", then works on a named issue, answers a question,
  or summarises what is open and asks. The owner need not know issue
  numbers.
- **Wrap-up before a session ends.** What a chat decided or raised but did
  not write down is lost to the next session, so the agent records each
  decision, idea and open question, then lists what it recorded for the
  owner to check.
- **One task per session.** Every turn re-reads the whole conversation; a
  long session makes each later task dearer, while a fresh one reads only
  the rules, the issue and the docs it needs.
- **A Run line on the comment that closes a task:** model, effort, the
  task's output and cache-read tokens and cost (the session record's usage
  at the end less the start figures, which are posted on the issue when the
  task starts so a later session can use them), and each sub-agent's
  reported total, for reference only. Copied from tool output, never
  estimated; "not reported" where a tool gives nothing. The cost is the
  tool's API-price equivalent, not a charge. An agent
  copying figures can still copy them wrongly, so the session link stays
  the evidence: its transcript shows what really ran.
- **The session record counts only finished turns** (found on SHR-411):
  a new session shows no usage at its start, which means zero, and a
  reading taken mid-turn is short. So a new session posts zero as its
  start figures, and the end figures are read after the last turn has
  finished, from a later turn or another session, rather than written
  "not reported".
- **A whole-project review from another tool** gets an issue of its own,
  the review as its document, and each agreed finding becomes work linked
  to it; a disagreement goes to the owner with reasons.
- **After a review, fixes that change code are reviewed again** on the
  final version; wording-only fixes are not.

## Caveman considered; four habits folded in

The household wants agents to spend fewer tokens, and looked at the caveman
plugin (github.com/JuliusBrussee/caveman) (SHR-410).

- **Not installed.** Its saving comes mostly from an add-on that routes
  every request to the model through its own proxy and rewrites tool output
  before the agent reads it, test results included. That sends the
  household's working context through third-party software, sends usage
  data by default, and could hide the failing test that test-first relies
  on. By its README's own figures (read 15 Dec 2026), its terse voice saves
  about 3% against "be concise" over 10 cases, while its rules cost about
  1,160 tokens on every request, and it writes in fragments a
  non-technical reader struggles with. Like
  ponytail, its hooks would also inject its rules into every session and
  every reviewer.
- **Four habits are in `AGENTS.md` ("Sessions") instead:** long command
  output goes to a file outside the repository and is read from its end or
  searched, never shortened before a failing test is read; chat answers
  come first, in plain sentences, with no restating or recap (the closing
  note on what was not checked stays); code shown in chat is the changed
  lines; no commentary between routine steps, but anything unexpected said
  when it happens.
- **The larger saving is elsewhere:** most of a long session's cost is
  re-reading the conversation on every turn, which "one task per session"
  ("Sessions: how they start, how they end, and what each task used")
  addresses.
- **Any tool or person can review**, in the same form, attached to the
  issue: the `reviewer` agent, ChatGPT, Codex, or a separate Claude chat.
  The review before a merge is still the `reviewer` agent's.

## Only the bot writes what the bot trusts

Two fields the bot acts on could be written from the app (a whole-project
review, December 2026, SHR-414). The link guard on a member's Telegram fields
ran only when a row changed, so an owner adding a member could fill in a
Telegram account, and the bot would take it as that member without a code
being redeemed. And any member could write the list of chats and messages
where the bot asked about a statement; when the statement is settled the bot
edits each of them, so a planted entry could have it overwrite some other
message.

- **A member is added unlinked.** The link guard now runs when a row is added
  as well as when one changes: a new row from the app with any Telegram link
  field set is refused. Redeeming a code stays the only way to link.
- **Where the bot asked is the bot's alone.** Members still add statements and
  mark them done from the app, but only the bot changes `asked_prompts`; a
  statement added from the app starts with none. RLS works on rows, not
  columns, so both guards are triggers.
- **The bot edits questions only in the named member's own chat.** When a
  statement is settled, the bot edits a question only in the chat that is,
  today, the Telegram account of the member the question names, since it
  asks each member in their own chat. It does not check the message number
  against what it sent; with nothing new able to be planted, the chat check
  is a second line. Anything else is left alone; so is everything if the
  roster can't be read. The statement is saved either way, and a tap on a
  question left unedited says it is settled already.

## The production token never meets a pull request's code

The outside review (SHR-411, pass 1) found CI's Edge Function check running
on pull requests: it checked out the proposed change and ran that change's
own `verify-function-parity.sh` with the production management token
loaded, so a pull request, or a package it pulled in, could read the token.
Pass 6 added that a pull request which changed no function still passed over
drift already in production (SHR-413; design:
`docs/superpowers/specs/2026-12-16-ci-token-main-only-design.md`).

- **The check runs only on `main`**, in `.github/workflows/functions.yml`:
  after each push, once a day, and by hand. Pull requests no longer check
  production at all, so none can pass over drift either. The cost: drift
  is found after a merge or within a day, not before a merge. Drift comes
  from deploying by hand, which is rare, and the release check compares
  after every merge too.
- **Not a trusted pull-request check.** Running `main`'s code on each pull
  request (`pull_request_target`) would have kept a gate before the merge,
  but GitHub has blocked that trigger by default in public repositories
  since 2 Dec 2026, it needs an opt-in, and it runs with secrets on every
  pull request, a fork's included.
- **The secrets live in a `production` environment that only `main` may
  use.** Moving the script was not enough: on a pull request GitHub runs
  the workflow file as the pull request has it, so any branch could add a
  step that prints a repository secret. The environment holds the
  management token, the project reference and the database connection
  string, for the function check and the release job.
- **The required checks drop "deployed Edge Functions match this commit"**,
  which a pull request no longer reports.
- **The Supabase command-line tool is pinned** in the job that holds the
  token, so it runs a version that was chosen.
- **The branch mode is gone** from `compare-functions.mjs`: a source or
  `verify_jwt` difference now always blocks.

## A connection string the release check can't split stops it

On 17 Dec the first release check after SHR-413 failed at its first
database read, and its error printed the production connection string,
password included, in the public Actions log (SHR-445). The saved password
had an `@` and then a `/` in it, unencoded. The URL parser read that as a
short password, a host and a path, so only the short part was taken out:
the rest went to psql, and psql's command line came back in the error.
GitHub didn't hide it, because it hides a secret only where its whole saved
value appears.

- **A connection string is split only when it is unambiguous:** one `@`, a
  user, a password and a host, and it rebuilds to exactly the string given,
  which it does only when nothing in it needed encoding. Anything else stops
  the release check with a message that quotes no part of it and says how
  to write the password: letters and digits, or percent-encoded. Guessing
  at what was meant would send a wrong password, or a piece of the right
  one, to the wrong host.
- **A missing password is refused too.** Before, psql went without one and
  `-w` kept it from asking; the release job's local `PGPASSWORD` was taken
  out so it couldn't be sent instead. The only connection string the job
  has ever needed carries a password, so none is a mistake.
- **The password goes before the `@`, never in the query.** A
  `?password=` used to be taken out of the query, but an unencoded `&` in it
  cut it short and left the rest for psql to quote. Supabase's connection
  strings put it before the `@`, so one place is enough.
- **A psql failure is told from psql's own output and exit status,** never
  from the error's message, which repeats the command line. psql's error
  output is captured, not let through to the log, and printed with the
  password and the connection string blanked.
- **The release job masks the password on its own** before any other step
  runs, as a second guard. It reads everything between the user and the
  last `@`, so a password the scripts would refuse is still masked whole.
  It doesn't mask pieces of it: a piece can be short enough to blank
  ordinary words across the log, and the first guard keeps pieces from
  being printed.


## Trades and dividends save exactly what was checked

A trade or dividend saves what its check showed ("Trades in the app",
"Dividends are their own records"). The outside review found four ways a
save could still differ from the check (SHR-418).

- **An app trade has a name before it is saved.** "Record a trade" names
  the new trade once, when its form opens, and keeps that name through
  every check. A save that went through but whose answer was lost, then
  sent again, finds the first trade and books nothing more. Checking again
  says the trade was saved already, and going back reloads the trades so
  it shows. A dividend added in the app already worked this way. The bot's
  trades are tied to the bot's own question, which does the same for them.
- **No answer is not "nothing saved".** When a trade's save gets no
  answer, the form says it can't tell whether it was saved and asks for a
  check before saving again; going back reloads the trades, since a fresh
  form would give the trade a new name. For a fix, saving the same figures
  twice changes nothing more. For a delete, refreshing the page shows
  whether it went. The dividend form does the same (SHR-450): it can't tell,
  asks for a check, and going back reloads. If the check then finds that the
  dividend has moved on, it says the save probably went through and sends the
  member back to the list, since checking again would be refused each time.
  A fix can't cause that refusal itself, so there it says only that the
  dividend has changed. Closing the whole holding drawer after such a save
  reloads too, and a check that also gets no answer says the save may still
  have gone through (SHR-476). So do a trade's delete, a flagged dividend's
  answers and a one-off part, however the drawer is left (SHR-485). On
  Dividends and Tax years the page reads its data again at once, since what is
  typed there survives it; a new refund record says to look before saving it
  again, because the database can't tell a second one from the first.
- **A save belongs to the drawer it was made in.** One that finishes after
  that drawer was closed only has the data read again: opening the editor
  afresh then took what was being typed in the next one (SHR-486).
- **A trade is saved against the fund confirmations it was checked
  against,** like a dividend: the new fund's, and on a fix the fund it
  leaves, or on a delete the trade's own fund. A balance confirmed in
  between decides again whether the trade moves the fund, so the save is
  refused and checked again.
- **A bot trade is saved against them too (SHR-448).** Its question keeps the
  confirmations its preview showed: a trade, a statement's trade, a first buy
  and an undo. If the fund was confirmed before the yes, nothing is saved, and
  the bot says it was the fund's balance, not the holding, that changed. A
  trade is asked again with today's figures; an undo has to be sent again. A
  question asked before this was live has no confirmations kept, and is
  checked by the holding's version alone.
- **A dividend's answer belongs to the confirmation it was asked about.**
  If the fund is confirmed again before the member answers (even twice on
  one day), the form asks again about the new confirmation rather than
  saving the answer against it.
- **A fix keeps a trade's time of day, on its new day.** A timed trade
  moved to another date has its time moved by the same number of days.
  Left at the old time, its place against a fund's confirmation was decided
  by the old day. Whole days keep a New York trade's date and its Dubai time
  the same distance apart.

## The price feed says what it didn't do

The price feed and the two nightly jobs could get something wrong and still
report success (SHR-430). A blank price was stored as zero. A refused write was
counted as done. A source that stopped answering held up the whole refresh
until Supabase cut it off, and the jobs reported their failures inside a
success.

- **A missing, blank or zero price is a failed lookup.** Each provider's reader
  takes only a positive price. Anything else is saved on the holding as its
  error, counts as failed, and leaves the stored price and its history alone.
  No holding the feed prices is worth nothing, so zero is no price either.
  A check in the database's price write was considered and declined: every
  price passes through a reader, and the readers are where the zero came from.
- **Only what the database kept counts.** A refused price write counts as
  failed, and Investments names the holding. A failed read of the holdings
  is a failed refresh, not one with nothing to do. A refused rate write makes
  the exchange rates' result a failure, and says which write.
- **A run keeps to its time.**
  - Each request to a price, rate or dividend source gets ten seconds, body
    included.
  - A price run's requests get 100 seconds from its arrival. Its writes come
    after them, so its answer still arrives inside the nightly job's
    120-second wait, and inside Supabase's 150.
    The providers are asked side by side, so Twelve Data's minute between
    batches holds up no one else.
  - A request that couldn't finish in time isn't started. Its holdings are
    left as they were, and Investments names them.
  - The holdings tried longest ago go first, so the next run starts with
    what this one missed. Ordered by when a price last came, as it first was,
    the holdings a stalled provider failed stayed ahead of the ones skipped,
    which could wait until it recovered (SHR-475). The time of the last try
    is kept apart from `price_fetched_at`, which Investments shows as when
    prices were refreshed: a run whose every lookup failed must not move it.
  - The page itself stops waiting after 150 seconds.
  - A dividend run's requests get 90 seconds (SHR-454), so many stalled
    sources can't keep it from earning, which comes last. Yahoo and Alpha
    Vantage are read side by side, so one that is down doesn't use up the
    other's time. Alpha Vantage's calls start twelve seconds apart, so a
    night's five always fit.
  - The Indian shares tried longest ago go first, not those that last
    answered longest ago: with Yahoo down, the shares a run tried and the
    ones it skipped have equally old answers, and the skipped ones would
    never get their turn. A skipped share is counted in the run's answer,
    not recorded as a failure.
- **Every kind of failure a refresh hit is named** (SHR-455), each in a
  banner of its own, in this order: the refresh failed, prices not saved,
  exchange rates, holdings not reached, feeds that failed. Showing only the
  first hid the rest. A holding is named once, for what this refresh did,
  and only the first banner has Try again, as one press retries everything.
- **"Valued at the last rate" is said only when it's so,** and only of rupee
  holdings: dollars use the fixed peg. Rupee holdings are valued from the
  household's own rate, so when that was saved and only the latest rate's
  record or the day's entry in the history was refused, the warning says
  just that. The feed says which it was, so the page needn't read it
  out of an error message.
- **A nightly job that fails says so in its status.** The dividend run
  answers with an error status when earning the dividends fails, and the
  accrual when any account was left behind. Each keeps the same body, and a
  night with nothing to do succeeds. Alerting on these results is not built.


## A new record or transfer saved again is saved once

When a new expense or transfer was saved but the answer never came back,
the editor stayed open with a network error, and saving again recorded it
a second time: nothing in the first save let the database see it was the
same entry (SHR-431, from the outside review's fourth pass).

- **A new entry is named when its editor opens**, as a new trade or
  dividend already was ("Trades and dividends save exactly what was
  checked"). A record is inserted under that id; a transfer's link takes
  it (`record_transfer`'s `p_transfer_id`). A new entry, even for the same
  payment, gets a new name, so it is still recorded.
- **Saving again writes the form as it now stands onto the first.** For a
  record, the database refuses the same id twice, and that refusal is read
  as "already saved"; the save then goes on as the editor's retry already
  did after a later step failed (the record rewritten, the steps not yet
  done run). For a transfer, `record_transfer` finds the pair and rewrites
  both sides, after the same checks as a first save. Returning the first
  pair untouched was the smaller choice, but would silently drop anything
  changed between the error and the second save; the owner chose the
  rewrite. Like the record's retry, the rewrite adds no edit history: the
  entry is still the one being created. A record's months covered, left
  blank, keep what the database filled from a bill's schedule when it was
  inserted ("A payment can cover several months"); blanked after a try that
  sent a number and may have saved it (its answer was lost), they are
  cleared. A try the database refused saved nothing, and doesn't count.
- **A transfer saved again while the first save is still running waits for
  it,** then finds its pair like any later repeat (SHR-456). The two used to
  miss each other, and the second showed a raw database error. A debt's save
  waits the same way.
- **Not covered:** the bot's approvals, which already refuse the same Inbox
  entry twice, and the Inbox's batch approval (SHR-432).

## The Inbox approves in bulk only against the records

With the Inbox read but the transactions not, the page still offered "Approve
N read cleanly", the undated batch and "Set aside": the check for a payment
already recorded compared against an empty placeholder, so a payment could
be recorded twice. The page also read all of Overview's tables, waited for
every one, and named a failed tax-return read in its own banner (SHR-432, from
the outside review's fourth and fifth passes).

- **No bulk action until the records have loaded once.** One message at a
  time is still shown and can be approved, since a person looks at it; a
  note in place of the batch says entries already recorded can't be spotted,
  and another beside Approve says so for the message chosen, since A
  approves without passing the first.
  Records that loaded before and failed on a refresh are still the
  household's own, so bulk approval stays.
- **The Inbox reads its six tables:** accounts, categories, the Inbox
  itself, category rules, transactions and the exchange-rate history, as
  Planning reads its six ("What never loaded is not shown as none").

## The bot's Record and its /undo note are one write

The bot recorded an expense with `approve_intake`, then noted it for /undo in
a second write whose failure was only logged. With the expense saved and its
note lost, a bare /undo found the note before it and took back an earlier
expense still within its ten minutes, while the one the member meant to undo
stayed recorded. A pasted list's Record all had the same gap: without its
notes, /undo reached past the list (SHR-433, from the outside review's fourth
pass).

- **One write.** `bot_record_intake` approves the entry and writes its
  `bot_recordings` row in the same database transaction, for a single
  Record and for a list's Record all alike; only the bot's service role may
  call it. This replaces "a note that fails to save costs /undo, never the
  Record" ("The bot: commands and linking").
- **A note that can't be saved fails the Record.** The member is told
  "Couldn't record that. Nothing saved — try again in a minute.", the entry
  keeps its buttons and waits in the Inbox, and /undo takes back the expense
  that really is the latest. Both writes go to the same database at once, so
  a note failing alone is rare; a Record failing is said, where a lost note
  was silent.
- **Considered, not done:** /undo comparing its note against the sender's
  newest approved entry. It left the cause in place, and would decline when
  the other member approved one of the sender's entries in the app within
  the ten minutes.

## An edit is saved whole, or says what wasn't

Three editors saved in several requests, and a refusal after the first left
the record half changed. A debt's new balance reached its loan account while
its terms didn't, and saving again said neither was saved, because the
balance was no longer the one the drawer showed. A refund changed to income
lost its link to the purchase before its own write was refused, and saving
again stopped on "refund link not found"; a record taken back to one
category lost its split the same way. Save plan showed only the first error
of its writes (SHR-434, from the outside review's fourth pass).

- **A debt is one write.** `save_debt` makes a new loan account from the
  debt's own name, balance and owner, or writes a new balance only over the
  one the editor showed, then saves the debt's terms, in one database
  transaction. A refusal leaves the account and the debt as they were, and
  the same drawer can save again. A balance changed elsewhere still writes
  nothing and says so ("A debt's balance lives in its loan account").
- **A record's write carries what the edit gives up.** Every save of an
  existing record from the transaction editor is `update_transaction`: it
  unlinks the refund or undoes the split, when the edit does, then writes the
  record, in one transaction. A record deleted elsewhere is reported as not
  found, so the editor still says it wasn't saved. Adding a split and linking
  a refund stay separate steps after the write: each is safe to try again,
  and the editor already says which is left.
- **Save plan names the parts.** Its writes (who it is for, which
  spending stops, and the stop year, spending and returns) stay separate:
  each is safe to send again. When one is refused the drawer says which were
  saved and which weren't, and Save plan sends them all again. One write
  would also have kept the plan whole if the drawer were closed after a
  refusal; that was judged not worth a third function, since the drawer says
  exactly what is missing.
- **Closing after a failed Save plan reloads Planning (SHR-458),** so the
  saved parts show without a refresh. It does so after any failure, not only
  a named partial one: a part that got no answer may have been saved too.
- **Both functions run as the member**, so the tables' policies decide what
  they may touch, and each refuses a field its editor doesn't send rather
  than dropping it. `save_debt` also needs every field, since one left out
  would be saved empty, and `update_transaction` removes only the record's
  own refund link. A debt deleted elsewhere is reported in a plain sentence,
  not the database's message.
- **A new debt saved again is saved once** (SHR-457), as in "A new record or
  transfer saved again is saved once": it is named when its drawer opens
  (`save_debt`'s `p_new_debt_id`), and a save sent again after a lost answer
  writes the form as it now stands onto the first. The loan account made
  with it has the same id, so the next try updates that account, or removes
  it when another account, or none, is chosen instead. A second save sent
  while the first is still running waits for it.
- **A typed balance already on the account counts as saved**, for a new debt
  and an edited one: the first try put it there. A different balance typed
  between the two tries, the opening one included, is still refused as
  changed elsewhere, since the database can't tell whose the first one was;
  nothing is doubled. Known limit: a balance typed for one account, its
  answer lost, stays on that account if another is then chosen.

## The release check needs the Telegram secret and reads every migration row

A review (SHR-411, pass 6) found two ways "production matches main" could
pass while production couldn't do its job (SHR-437).

- **The Telegram secret must be set.** The check confirmed that the bill
  check's job sends the Telegram header, but not that the vault holds a
  value for it. Without one the bot answers every reminder and every
  message with "unauthorized". `scripts/verify-cron-targets.sql` now fails
  when the secret is missing or empty. It reads only the length, as it
  already did for the scheduler secret. Telegram accepts a secret of any
  length from 1 character, so empty is the only length refused.
  `scripts/verify-cron-targets.test.sh`, run in CI, builds a fresh database
  and proves the check passes when all is well and fails on a missing or
  empty Telegram secret, a missing scheduler secret and a job aimed
  elsewhere, without printing either secret.
- **Every production migration row is matched once.** The comparison kept
  only the last applied row for each name, so an older row with the same
  name and other contents was dropped and the result read "equivalent".
  Now each repository migration takes one row: the one with its own version
  first, else the first of its name. Any row left over, a second copy
  included, is drift, printed with its version.

## A late bill is late from a date its schedule names

A review (SHR-411, pass 2) found that Overview's To do could call a bill
late from a date it was never due (SHR-422). To find the due date that had
passed, it stepped one plain month or week back from the next one. That
ignored "every 2 months" and let the 31st spill into the next month: a
schedule starting on 31 March read "Late · was due 3 Mar" on 15 March, and
an every-other-month schedule was due in the month in between. Mark paid
then dated the payment on that invented day.

- **The last due date is counted from the schedule's first date**, with
  `lastDueOccurrence` in `src/lib/recurring.js`, the same way every other
  date of a schedule is found. The bot already used it for its reminder
  questions, so the app and the bot now share one copy, which the parity
  test compares.
- **Nothing is late before the first date.** A schedule that has not
  started has no due date behind it.

## A split counts from its day, and the Feed chip shows both checks

A review (SHR-411, passes 2 and 3) found two faults on Dividends
(SHR-423). The forecast put a past dividend on today's basis by every split
after it, including one announced for a later day. While the holding still
held its units from before the split, an announced 10-for-1 split cut the
projected payout to a tenth. The Feed chip also read only each share's
dividend check, so a failed split check stayed hidden behind a good one.
Its caption also called the last success "failing since".

- **A split counts from its effective day.** `todayFactor` in
  `src/lib/dividendHistory.js` counts only splits in effect by today. "Needs
  you" already left out splits after today.
- **The chip turns amber for a failed check of either kind** and says which
  ("Split check failing for ABC"). The time the feed last checked, and how
  far back each market's history goes, are still the dividend check's.
- **Each failing check gives its last success and its latest failure**
  ("last worked 30 Oct, last tried 3 Nov", or "never worked"). The issue
  asked for the first failure, but the database keeps only the latest one.
  The owner chose this wording over adding a column for the first failure.

## The bot's answers match what is stored

A review (SHR-411, passes 4 to 6) found four places where the bot's reply
could disagree with the records (SHR-435).

- **The partner's figures need the roster.** A question about the
  partner's figures reads the household's members first. A failed read used
  to count as "no partner", and the bot then answered from the joint accounts
  alone. It now gets the usual "Couldn't read your figures" reply, as any
  figure read in part does. A question about the member's own figures, or
  both members' figures, does not read the roster.
- **The bot words a trade's warnings as the trade form does.** It reads
  whether each broker fund's balance was ever confirmed, and takes its ⚠
  lines from `warningLines`, shared with the app through
  `applib/trades.js`, a trimmed copy that the parity test compares. A fund
  nobody has confirmed "has no confirmed balance yet" instead of "would go
  to" a negative balance with a prompt to record money added. The other
  warnings now use the app's wording and its figures, two decimals with a
  plain minus ("USD -120.00").
- **A goal contribution or transfer is drafted once.** A draft that holds
  is proposed with Record and Cancel. One that does not (no such goal or
  account, no amount) is given to the reply as it is. It used to be built a
  second time for the reply, and a second read that found a match was
  answered without the proposal. Accounts that could not be read now say so
  ("Couldn't read your accounts"), as goals already did, instead of reading
  as none.
- **Merchant history comes in a fixed order.** `merchant_category_counts()`
  orders by the day each merchant and category was last used, then by
  merchant, then by category. Each pair is one row, so the pages the bot
  reads a thousand rows at a time neither repeat nor skip a pair when many
  share a day.

## Overview's figures and links match what they open

A review (SHR-411, pass 3) found five places on Overview, and one in
Activity, where a figure or a link told a different story from what it
opened (SHR-424).

- **Net worth's change names its baseline.** The change is measured from a
  close. Overview now words it as Wealth does, from one shared rule
  (`changeCaption` in `src/lib/netWorth.js`): "this month" when the month
  just ended is closed, otherwise "since <month> closed". It used to say
  "this month" whatever the baseline, and added "since" the chart's first
  month, which is not where the change starts. A close 12 months old or more
  is named with its year ("since October 2025 closed"): its month alone reads
  as the latest one of that name (SHR-472). The line naming the months not
  closed, under Wealth's growth chart, follows the same rule (SHR-481).
  With the month just ended not closed, the change is measured from the
  close nearest to a month ago, never from today's own point, which was
  often nearer and left no change showing (SHR-463). The 12-month change uses
  the same rule, so with no close for two years or more it would be measured
  from that older close: accepted, as a household closing months never gets
  there.
- **The transaction count is Activity's.** Totals by month still count a
  payment covering several months a share in each. The count beside them
  opens the period's records in Activity, which lists that payment once, on
  the day it went, so it counts the payment there and not its later parts.
- **A merchant opens over the dates Merchants counted.** A range or All
  dates stays; it used to fall back to one month, which could be empty.
- **Recent shows one person's share** of a shared record under Me or the
  partner's name, with the whole under it, as Activity does.
- **"All records in Activity" opens All dates.** It opened this month. The
  person shown stays the sidebar's, as on every screen.

## Another household's record reads as missing

Four small items from the December review (SHR-411, pass 1; SHR-425),
none of which exposed a household figure:

- **The trade and dividend functions answer another household's record as
  a missing one.** They used to say "not found" for a missing id and
  `not_member` for someone else's, which told a caller which ids exist.
  `preview_trade`, `record_trade`, `fix_trade`, `delete_trade` and every
  function behind `private.dividend_caller` now check the caller's
  household first and give `trade_not_found`, `holding_not_found` or
  `dividend_not_found` either way. They lock the holding only after that
  check, so an outsider's call can't hold up a member's save. Functions
  that take a member or a market event rather than a household's record,
  such as `set_special_part`, `record_new_holding_trade` and the tax
  answer naming a member, still say `not_member`.
- **Dividend events and splits are read for the household's own shares.**
  The rows are public market data, but which symbols are in the tables
  follows the household's holdings. A signed-in login now reads only the
  shares its household holds, as `dividend_feed_status()` already did.
- **Founding the household needs the second sign-in step**, like every
  membership check. Only an empty installation could be founded anyway.
- **The privacy check runs on Windows.** It compares its own URL with
  `pathToFileURL`, which matches there; it used to exit without scanning.

## Money is rounded the same way everywhere

Three differences of a fils or a paisa from the December review (SHR-411,
pass 2; SHR-426):

- **The bot's profit from sales is Investments' own sum.** It halved a
  shared sale before converting and rounding; Investments converts each
  sale, then halves, and rounds once. The bot now calls the same
  `salesProfit` (shared through `applib/trades.js`), and says how many
  sales still await their tax from the broker's statement.
- **A split payment spread over months keeps both totals whole.** Each
  category line but the last is divided on its own; the last takes what
  is left of each month's share, so a month's lines add up to that
  month's payment and each line's months add up to the line.
- **The refund estimate works in whole hundredths of a percent.** A rate
  such as 1.14% multiplied as a decimal could round an exact half paisa
  down.

## A goal contribution's note is unused, and goes with the next planning migration

`goal_contributions.note` (from the planning migration) is written by
neither the app nor the bot, and shown nowhere; on 21 Dec 2026 no stored
contribution had one (SHR-427). A migration of its own, applied to
production, was not worth one empty column, so it waited for another to go
with. Done: the transfers migration of 23 Dec 2026 dropped it, after a check
that every stored one was still blank (SHR-465).

## A failed load or save never leaves a screen waiting

Two screens said "Saving…" or "Loading…" for good after a failure, from
the December review (SHR-411, pass 4; SHR-439):

- **Recording a backup needs the household.** Record is disabled until it
  has loaded, and the form says to try again above. Any failed save frees
  the button, says what failed, and keeps what was typed.
- **A backup recorded again after a lost answer is listed once** (SHR-466).
  The form sends an id that stays the same while the details do, until they
  are saved, and the database refusing it means the first try was saved.
  Details changed in between are recorded on their own, and both are listed
  if the first try went through: a record is never edited, and taking the
  change for the first save would silently drop it. With no answer the
  message says it can't tell, not that nothing was saved, and History is
  read again. Leaving the tab forgets the id, so History is the check then.
- **A receipt photo that can't be loaded says so, with Try again.** That
  covers a link that can't be fetched and an image that fails, as on a link
  past its five minutes. Try again fetches a fresh link. A photo already on
  screen is left alone when its link expires, and the entry can be approved
  or rejected without it.

## A declared dividend is paid on the units held at its ex-date

The review of SHR-423 found that a dividend declared for after an announced
split was forecast too low: its amount is per share after the split, but it
was multiplied by the units from before it (SHR-460).

- **The units follow the splits up to the ex-date.** A declared dividend uses
  today's units times each split the feed lists up to and including its
  ex-date that the holding's own trades don't show.
- **A split already in effect counts only after the opening entry,** the rule
  "Needs you" uses, and both now read the same list. A holding with no
  opening entry counts only splits still to come: its units may already have
  the past ones.
- **The yield stays on today's basis.** Today's price is from before a split
  still to come, so the declared amount is multiplied by that split. For a
  split already in effect the price has moved, so it isn't.
- **An earned dividend still follows the trades.** From its ex-date a
  dividend is worked out from the recorded trades, so it is low until the
  split is recorded. "Needs you" asks for that, and recording it corrects
  the dividend.
- **Until a split in effect is recorded, other figures are rough too.** The
  declared dividend multiplies all of today's units, so units bought after
  the split are multiplied as well and it reads high; projected payments and
  the yield on cost read low. Recording the split corrects all of them, so
  the forecast doesn't rebuild the units at each date for this short gap.

## The privacy check fails when it can't check

The outside review (SHR-411, pass 6) found that the check could say "ok"
without having looked: with no word list it printed a note and passed, so
every pull request passed that way until the secret was set. It also ran the
pull request's own copy of the script with the list loaded (SHR-429; design:
`docs/superpowers/specs/2026-12-22-privacy-check-design.md`).

- **No word list, no pass.** In CI a missing or empty list fails the check.
  On a developer's machine, where the list isn't, it still prints a note and
  checks keys and email addresses.
- **Pull requests from forks are not accepted.** GitHub gives them no
  secrets, so their check fails, and the owner doesn't merge them. Checking
  them would take a second workflow with write access, for contributors the
  project doesn't have. The list stays a repository secret, so whoever can
  push a branch here is trusted with it: the owner and the agents.
- **The list never meets a pull request's code.** The check is a job of its
  own that installs nothing and runs `main`'s copy of the script on the
  pull request's text. A change to the script takes effect once merged.
- **Every added line is read, and every new file name.** A file name with an
  accent, a file marked as not diffable, or an added line starting with
  `++ ` used to hide lines from the check, and text saved as UTF-16 never
  matched. Names count even for the files whose contents are skipped, such
  as PDFs and images.
- **It is a required check** (`docs/main-ruleset.json`): as a separate job
  it would otherwise fail without stopping a merge.

## A joined transfer's sides keep their own rupees

"Make these one transfer" matches two records on their AED, so it can join an
AED record to a rupee one, or two rupee records with different rupees. Editing
the first kind changed the AED on both sides and left the rupees as they were
without saying so. Saving the second kind, even for a new note, copied the
money-in side's rupees onto the money-out side (SHR-447).

- **The editor says the rupees are kept, and why.** A pair in two currencies
  is edited in AED, the figure its sides must match in. Under the amount it
  names the side that keeps its own ("India bank keeps its INR 50,000"), and
  says to unlink the two, edit that record and make them one transfer again
  to change that. A second amount field was the other choice; no such pair
  had been recorded, so the owner chose the explanation. Into a PPF, the pair
  counts toward the year's limit at the rupees the PPF keeps.
- **Rupees left alone are left alone.** A pair in rupees on both sides sends
  its rupees only when the amount was changed; the new figure then goes on
  both sides, as before. Where the two differ, the editor shows the money-in
  side's and names the other's.

## NSE beside Yahoo for Indian dividends

Yahoo lists an Indian dividend only from its ex-date, so an announced one
never showed in "Coming up". It also lists only one of a split and a bonus
that fall on the same day, though it adjusts past amounts for both: of 19
splits and bonuses of large shares over five years, it had 2 wrong, both that
way. NSE now runs a free public server that has both (SHR-478; design:
`docs/superpowers/specs/2026-12-24-nse-dividends-design.md`).

- **Yahoo stays first, and NSE adds.** Only a dividend Yahoo lists is earned,
  so a fault at NSE can't make or lose one. NSE as the only source was
  weighed twice and declined: its server is new, what it pays is in words,
  and dropping Yahoo frees nothing, since each source has its own limit.
- **An empty answer proves nothing.** NSE gives the same empty list, with no
  error, for a share it doesn't know. For a share with dividends or splits
  on record it counts as a failed check. Its server also needs a `&` in a
  symbol sent already encoded.
- **What can't be read whole is left out.** Amounts and ratios come from
  NSE's wording, because its own factor is rounded. A dividend with an amount
  missing, or a bonus in debentures, is counted and skipped, never guessed,
  and so are that day's others of its kind, which would pass for the whole.
- **A past amount needs NSE's agreement.** Yahoo's amount is worked back
  with every split known only when that gives what NSE says was paid, within
  half a percent. NSE can list a split before Yahoo has adjusted for it, and
  applying it then would multiply dividends that were never shrunk.
  Otherwise Yahoo's amount stands, and the difference is shown.
- **Each source's splits are kept as it gives them,** and the ones that count
  are worked out afresh from both after every answer. A first version patched
  one merged list, and the review showed a split whose day moved staying in it
  twice, which made past dividends five times too big. Yahoo's amounts are
  worked back by Yahoo's own dates.
- **One split, one row.** A split NSE lists stands for at most one of Yahoo's
  within a week of it, on NSE's day and at its ratio. When either source
  changes a split's day by up to a week, the old day goes. So does one NSE had
  only announced and stops listing. Any other a source leaves out stays. A
  split and a bonus a member recorded as two trades match the one ratio the
  feed gives.
- **The chip stays quiet about NSE.** NSE never decides whether a dividend is
  earned, though it can correct the amount, and an old difference would keep
  the chip amber for two years. With NSE's checks failing, an announced
  dividend that was moved or cancelled stays in "Coming up" until its ex-date.
  NSE's checks and the differences are behind the chip. A dividend Yahoo
  hasn't listed a week after its ex-date is among them, to add by hand, unless
  Yahoo has the same amount within a week of that date.
- **Kite CLI was looked at and left out.** Zerodha's command line needs a
  password and code typed in every day, and the same login can place orders.

## Indian prices the same evening

NSE closes at 2 PM in Dubai, but prices refreshed only at 3 AM, so the day's
Indian close showed about thirteen hours late (SHR-482; design:
`docs/superpowers/specs/2026-12-25-prices-and-dividends-design.md`).

- **A second, smaller run at 6 PM in Dubai, Monday to Friday.** Yahoo's last
  close is stamped a few minutes after 2 PM; 6 PM leaves room, and the 3 AM run
  corrects anything late.
- **Only what Yahoo prices.** The run asks nothing of Twelve Data, whose daily
  allowance the US close needs. The rupee rate is refreshed first, as in every
  run, since rupee holdings are valued at it.
- **The evening mixes two days, on purpose.** "Change today" then holds today's
  Indian move and the US one of the day before, until 3 AM. The day's point on
  the value chart is written again with the new close.

## What NSE says about a dividend is used, or asked about

NSE's list has two things the app only showed or ignored: a dividend Yahoo
never listed (SHR-483), and which part of a dividend was special (SHR-484).
The owner chose both rules on 25 Dec 2026.

- **A dividend Yahoo missed is asked about, still not earned.** Yahoo's listing
  decides what is earned ("NSE beside Yahoo for Indian dividends"). A week
  after the ex-date, "Needs you" asks a holding whose trades show units held
  then. It is not asked with the dividend already on record, by its date or by
  the same amount near it.
- **"Not ours" is a skipped dividend,** not a dismissed question: it is seen
  with the holding's others, Restore undoes it, and the nightly run already
  makes nothing beside it on that date. If Yahoo then lists the dividend under
  another date, it is earned there and can be skipped too: a dividend shown
  that isn't ours is better than one left out unseen.
- **The part NSE calls special is a one-off, without a question,** whatever its
  size, and is left out of what is expected next year. It is shown as NSE's
  word, and a member's answer wins. It is used only when NSE's amount is the
  one on record.
- **A large payment NSE calls ordinary is still asked about,** and the question
  says what NSE calls it: a company can pay an unusual amount for one year
  without naming it special.
- **"Special" counts only as "Special Dividend"** (or "Special Interim
  Dividend"). Anywhere else in NSE's wording, or joined to another kind
  ("Final & Special Dividend"), how much is special would be a guess, so it is
  not known, and the question is asked as before.

## The backup runs every night, from outside Supabase

This replaces the decision of 16 October to take backups by hand.

- **A job in a private repository of its own** takes one every night, encrypts
  it and keeps it there. Not in this repository: it is public, and so are its
  logs. It costs nothing.
- **A backup counts only once it has been restored.** Each one is loaded into an
  empty database and compared, table by table, with what was read. One that
  doesn't match is a failure, not a backup.
- **Its login can read everything and change nothing** (`rokda_backup`), except
  to add a line to `backup_records`. The password is made by the migration and
  kept in the vault, so it never passes through this repository or a chat.
- **One a week is listed in Settings → Backups, and every failure.** A line a
  night would bury what matters. Late is now 10 days, not 35: past that, the
  job has stopped.
- **A sudden fall in the number of records fails the night's run**, and nothing
  older is deleted, so a mass deletion can't push the good copies out.
- **Not covered:** the receipt photos' files. What was read from each is in the
  records; the pictures need a key that can also write, which this job
  deliberately doesn't have.

## Bank messages arrive by themselves

Typing or pasting each payment is the chore that makes people stop. Banks here
already send an SMS for every one, so each phone forwards its own.

- **They wait in the Inbox; nothing is recorded unseen.** "Approve N read
  cleanly" takes them together. Recording them without a look can come after a
  trial shows how often the reading is wrong.
- **No AI.** A bank writes the same few sentences every time, so they are read
  by rules, cost nothing and are sent to no other company. A wording not known
  in full is kept with a low confidence, for a look.
- **A one-time code never stays.** The Android sends only messages with money
  in them and no code. The iPhone can't be told what to leave out, so the
  server drops a code before anything is saved or logged. What is left out is
  counted, so a phone that works can be told from one that doesn't.
- **A phone has its own key, which can only add an Inbox entry.** It is shown
  once and kept as a digest. A lost phone is removed, and its key stops.
- **A message sent twice is taken once:** the same words within ten minutes. A
  bank puts what is left on the card in each message, so two payments never
  read the same.
- **One payment, logged twice, is not counted twice.** A captured message that
  matches a record made by hand or through the bot (same card, amount and shop,
  within a day) is marked Already recorded and left out of bulk approval. Two
  captured messages are always two payments.
- **A "yes" to the bot never means a captured message,** as it was never said
  in that chat.
- **Paying the card's bill is left out,** not recorded as income: it moves
  money between the household's own accounts.
- **The forwarding is done by others' apps:** an open-source one on Android, as
  Google's store allows no app that forwards SMS, and Shortcuts on the iPhone,
  which gives no app access to messages. The iPhone doesn't try again when it
  has no signal, so a message then is lost.

## Home answers three questions a day

The redesign, December 2026. It replaces "Overview, the cockpit" and "The
dashboard leads with the month and what needs doing". The household wanted a
page worth opening every day, from a clean start on 1 January 2027.

- **How is the month going, what are we worth, what is coming.** In that order,
  under the few things that need a decision. The title is an answer in words,
  not a count of chores.
- **The month is set against the usual month, day by day.** "Last month" is one
  month, and may be an odd one; an average by day says whether today is normal.
- **Colour means a thing.** A group of spending has one icon and one colour on
  every screen (`src/lib/categoryLook.js`), and so has a kind of asset
  (`src/lib/madeOf.js`). This replaces the rule of one accent colour. The eight
  hues are in an order checked for colour-blind readers, and never the only
  thing telling two groups apart. Green, red and amber still mean status only.
- **What is missing is asked for once, where it matters.** A balance never
  entered makes net worth "so far", with one button to a sheet that sets them
  all.
- **Cash ahead counts each payment once.** A bill charged to a card is paid
  with the card, a move between your own bank accounts changes nothing, and a
  card with a payment scheduled isn't added again. It leaves everyday spending
  out, and says so.
- **A month with no budget is offered the last one,** for every month left in
  its year. A limit already set is never written over.
- **Desktop only for now.** The household rarely opens Rokda on a phone, so no
  phone layout was made for the new screens. That waits until the whole site is
  done.

## Net worth is recorded every night

- **By the database, at 23:50 in Dubai** (`net_worth_days`), with the app's own
  sum. History used to need someone to close each month, and nobody had.
- **Only on a night when all of it is known.** With a balance never entered, a
  currency never converted or a holding never priced, that night has no row. A
  gap is honest; a figure that was never true would stay in the line for good.
  So the history starts by itself the day the last balance is entered.
- **Closing a month is still a review,** and keeps its own record
  (`net_worth_snapshots`). The nights don't close it.

## A nearly empty month is not a usual one

- A finished month with under a third of the records the household usually keeps
  is left out of every average: the usual month, the plan's saving and
  spending, the runway, and the bot's unusual-spending check. December 2026 had
  five records against about a hundred, and would have made every month after it
  look expensive and the retirement date look early.
- With fewer than three finished months, or fewer than ten records in a typical
  one, there is no habit to judge by, and nothing is left out.
- Its records still count wherever they are listed or added up for that month.

## Spending is one question asked three ways

The redesign, December 2026. Money gets a Spending tab, in place of Activity's
Calendar and Merchants views ("A calendar day opens in a dialog, not beneath
the calendar" and the Merchants part of "Money: Activity and Recurring like
the prototype" no longer apply).

- **Which months, which days, which shops** are the same question, so they are
  one page and one choice changes all of it. As views of Activity each stood
  alone, and none showed more than one month.
- **The same rows as Home and Budget** (`monthSpendRows`), so a month's figure
  is one figure. A finished month is compared with the months before it, as
  Budget's Usual is, not with the ones after.
- **The last twelve months stay in place** while one of them is chosen. Ending
  the chart at the chosen month took away the newer ones, and the way back.
- **The calendar's colour is full at three times the middle spending day.** Set
  to the biggest day, the rent made every other day look empty.
- **A shop is its letters and digits.** The records spell one shop several
  ways, which split its total. Nothing stored is changed, and Activity's
  search matches the same way, so a shop's list holds what its total counted.
- **Budget wears the same colours**: each group has its icon, its bar is in its
  colour until it is over, when it is red, and the bar at the top shows what
  the budget went on.

## Net worth goes by its nightly record

The redesign, December 2026. Net worth's history, What changed and the
milestone's pace all waited for a month to be closed by hand, and none had
been. They go by the nightly record now ("Net worth is recorded every night").

- **One panel on Home and on Wealth** (`NetWorthHero`), so the two cannot show
  different figures. Wealth adds what is under it.
- **One choice of days for the page.** The line, the change, What changed and
  why all start from the first record in the days shown.
- **A night's parts are read into a closed month's groups** (`recordedDays`),
  so nothing about What changed or its causes is worked out differently. A
  month closed before the nights began still counts, at the end of its month: it
  is stored under its first day, and drawn there would be a month early.
- **The line is true to its dates.** Spaced by record, a week with nothing
  recorded looked like a day.
- **Net worth no longer asks to close the month** or names the months not
  closed. That was for the sake of history. Closing is still a review, asked
  for on Home and done in Month end.
- **The rupee's effect is said in money.** The dirham is pegged to the dollar,
  so of the three currencies only the rupee moves; a tenth is a round number to
  think with, not a forecast.
- **No runway while a cash balance is missing.** Months of 0 read as money run
  out, when it was money not yet entered.

## The holdings are a map first

The redesign, December 2026. The household holds dozens of shares, and a table
of them answers "how is this one doing", not "how are they doing".

- **Size is worth, colour is the move,** today's or since it was bought. Every
  tile large enough says its name and its move, so colour is never the only
  thing that tells them apart.
- **What helped and what held back is by money, not by per cent:** a small
  holding up 8% moves less than a large one up 1%.
- **The scale is fixed** (3% in a day, 40% since bought), so a quiet day looks
  quiet and one colour means the same thing tomorrow.
- **Grouped by where the money is,** in Home's groups and colours.
- **No comparison with an index yet.** It needs an index's history, which
  nothing records.

## Plan answers as you drag

The redesign, December 2026. Plan gave a verdict on one year at a time, with a
stepper, two menus and three figures to work the answer back from. The question
people bring is "when could we stop, and what would change it".

- **The earliest year leads, with a careful one beside it.** An earlier decision
  ("One planning model, and the Life plan's range") kept the earliest year out of
  the headline because it has nothing to spare. It leads now, and says so in the
  same breath, next to the earliest year if markets do worse. The plan's own year
  stands beside both, and still falls back to the eldest's 60th.
- **The sliders are what-ifs on the plan's own basis** (`lifePlanBasis`'
  `saving`, `spend`, `returnPct`), not a simpler sum: a figure tried and the same
  figure saved give the same answer, which a test holds.
- **The spending slider starts at what the plan spends after work**, with the
  loans cleared by then taken off, so a small move is a small change.
- **Growth moves every scenario,** so weaker markets are always worse than what
  is on the slider. The Scenario menu went: it was a second way to ask the same.
- **Saving a month can't be saved.** It is what the records or the budget say;
  storing a wish beside them would make the plan a wish. It is aimed for in Budget.
- **What would make it last is offered as a button on its slider,** rounded to
  the next hundred that still does it. More than comes in is said, not offered.
- **As expected, Weaker markets, Stronger markets** replace Baseline,
  Conservative and Optimistic, here and on Home.
- **Nothing above the sliders changes height while one is dragged,** or it would
  move from under the finger.

## A list is read with one membership check

December 2026. Reading the household's records took the database about a
quarter of a second, nearly all of it spent on one question. Every read rule
called `private.is_household_member(household_id)`, a function Postgres can
neither fold into the query nor remember the answer of, so it ran once for
each of some 1,300 rows.

- **The question is asked once:** `private.my_household_ids()` answers which
  households the caller may read, and each row is compared with the answer. On
  a copy with as many rows, records and budgets read about seven times quicker.
- **The same people read the same rows.** It gives nothing to a session that
  has not passed its second step. The access tests hold every read rule to it.
- **Writes keep the rules they had.** They touch a row or two.
- **Price history arrives as one row for each holding** (`holding_history()`).
  A row a day for each was over 3,000 by December, in four requests one after
  another, and 45 more each trading day.

## Pages share what they have read

December 2026. Every page read everything again on opening, behind one grey
block, though the page before it had just read the same records.

- **Held once for the whole app** (`src/lib/sourceStore.js`). A page opens on
  what is there and reads behind it.
- **The first page waits only for what it shows;** the rest of the records, and
  the other pages' code, come in behind it, so the next page opens at once.
- **In memory only.** Never in the browser's storage, where a household's
  figures would outlive the visit, and gone with a sign-out.
- **A save reads the open page again, then everything else held,** so a page
  opened next never shows the figures from before it.
- **The sidebar's Inbox count is counted from the Inbox's own records,** in
  place of a count of its own.
- **The fonts come with the site.** Asking Google for them held up the first
  paint, and told it of every visit. The security policy no longer allows
  another site's styles or fonts.
- **Each card does not appear by itself as its data lands.** With the slow
  reads fixed they land together, and a page that fills in piece by piece moves
  under the eye.

## An open page hears of a change

Asked for by the owner in December 2026: a change made anywhere shows on every
open page by itself. It replaces "five minutes is enough" ("Open pages stay
fresh"), whose timer stays as the safety net.

- **The database announces the table's name, and nothing else,** on the
  household's own private channel (Supabase Realtime, within the free plan). The
  page reads that table again under the same rules. No amount, shop or name
  travels in the announcement.
- **From inside the database** (`private.announce_change()`), so the bot, the
  other member, another tab and the nightly jobs are all covered by one rule.
- **Only the household's members, past their second step, can listen,** and
  nobody signed in can send.
- **Announcing never stops a save.** If it can't be sent, the record is saved
  and the timer catches up.
- **Said once for each transaction, read at a pace:** several tables at once are
  read together, and a job writing record after record is followed every couple
  of seconds.
- **After a dropped connection everything held is read again,** since what
  changed meanwhile was announced to nobody. A tab out of sight waits until it
  is looked at.
- **"Live" at the top of a page** says it is listening. Without it the page shows
  when it last read, as before.
- **Not announced:** the dividend feed's own overnight tables, which come in with
  the next refresh. Share prices show when they are saved, which is still once
  a day.
