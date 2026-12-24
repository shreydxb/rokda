#!/usr/bin/env bash
# Race conditions, which a single session structurally cannot find (SHR-238
# follow-on; "true concurrency" in every QA pass so far).
#
# supabase/test/*.test.sql run in ONE psql session. That proves constraints,
# policies and retry idempotency, and it cannot prove anything about two
# clients acting at the same instant -- the case where each transaction reads a
# snapshot taken before the other committed. This runs real concurrent psql
# sessions against a database built from supabase/migrations.
#
# Each race starts both sessions together, has them pause mid-transaction so
# the two genuinely overlap, and asserts on the state left behind.
#
#   PGHOST=/var/run/postgresql PGUSER=postgres scripts/verify-concurrency.sh
set -euo pipefail

ADMIN_DB="${PGDATABASE:-postgres}"
DB="rokda_concurrency_$$"
fail=0

psql -d "$ADMIN_DB" -v ON_ERROR_STOP=1 -q -c "create database \"$DB\";"
OUT=$(mktemp -d)
trap 'rm -r "${OUT:?}"; psql -d "$ADMIN_DB" -q -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true' EXIT

echo "verify-concurrency: building $DB from supabase/migrations"
psql -d "$DB" -v ON_ERROR_STOP=1 -q -f supabase/test/platform-shim.sql
for file in supabase/migrations/*.sql; do
  psql -d "$DB" -v ON_ERROR_STOP=1 -q -f "$file"
done

seed() {
  psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
set client_min_messages = warning;
truncate household_members, households, accounts, categories, transactions, intake cascade;
delete from auth.users;
insert into auth.users (id, email) values
  ('0a000000-0000-4000-8000-00000000000a', 'o1@example.test'),
  ('0b000000-0000-4000-8000-00000000000b', 'o2@example.test');
insert into households (id, name) values ('d1000000-0000-4000-8000-000000000001', 'Race household');
insert into household_members (id, household_id, user_id, display_name, role) values
  ('e1000000-0000-4000-8000-00000000000a', 'd1000000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-00000000000a', 'Owner one', 'owner'),
  ('e1000000-0000-4000-8000-00000000000b', 'd1000000-0000-4000-8000-000000000001', '0b000000-0000-4000-8000-00000000000b', 'Owner two', 'owner');
SQL
}

# Run the SQL on stdin as one caller of a race. Its output, errors included,
# and then its exit status are kept in $OUT/<name>: a race that reads only the
# tables cannot tell a caller that waited its turn from one that failed.
session() { # name
  local status=0
  psql -d "$DB" -At -v ON_ERROR_STOP=1 > "$OUT/$1" 2>&1 || status=$?
  echo "exit $status" >> "$OUT/$1"
}

# Run a transaction that pauses before AND after its write, so two of them
# started together are guaranteed to overlap.
overlap() { # name sql
  session "$1" <<SQL
begin;
select pg_sleep(0.4);
$2
select pg_sleep(0.6);
commit;
SQL
}

# What callers a and b were each told, sorted: the first text matching the
# pattern ("-" if none), then the exit status.
replies() { # pattern
  local name
  for name in a b; do
    echo "$(grep -oE "$1" "$OUT/$name" | head -1 || true) $(tail -1 "$OUT/$name")" | sed 's/^ /- /'
  done | LC_ALL=C sort | paste -sd, -
}

# Every caller's output, for a race that failed.
show_callers() {
  tail -n +1 "$OUT/a" "$OUT/b" >&2
}

check() { # name expected actual, each "counts;replies"
  if [ "$2" = "$3" ]; then
    echo "  ok   $1 (counts;replies=$3)"
  else
    echo "  FAIL $1 — expected counts;replies=$2, got $3" >&2
    show_callers
    fail=1
  fi
}

echo "verify-concurrency: last owner, two sessions deleting different owners"
seed
overlap a "delete from household_members where id='e1000000-0000-4000-8000-00000000000a';" &
overlap b "delete from household_members where id='e1000000-0000-4000-8000-00000000000b';" &
wait
check "two concurrent owner deletes cannot empty the household" "1;- exit 0,at least one owner exit 3" \
  "$(psql -At -d "$DB" -c "select count(*) from household_members where role='owner'");$(replies 'at least one owner')"

echo "verify-concurrency: last owner, a demotion racing a delete"
seed
# Owner one steps down as themselves: only an owner may change a role.
overlap a "set local request.jwt.claim.sub = '0a000000-0000-4000-8000-00000000000a'; set local request.jwt.claim.aal = 'aal2'; update household_members set role='member' where id='e1000000-0000-4000-8000-00000000000a';" &
overlap b "delete from household_members where id='e1000000-0000-4000-8000-00000000000b';" &
wait
check "a demote racing a delete cannot empty the household" "1;- exit 0,at least one owner exit 3" \
  "$(psql -At -d "$DB" -c "select count(*) from household_members where role='owner'");$(replies 'at least one owner')"

echo "verify-concurrency: two sessions approving the same intake"
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into accounts (id, household_id, name, type) values
  ('f1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'Current', 'checking');
insert into categories (id, household_id, name, kind) values
  ('c1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'Groceries', 'expense');
insert into intake (id, household_id, source, raw_text, parsed_amount, status, member_id) values
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'telegram', 'spent 45', 45, 'pending', 'e1000000-0000-4000-8000-00000000000a');
SQL
APPROVE="select approve_intake('a1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001',45,'2026-09-14','expense','c1000000-0000-4000-8000-000000000001','AED','Coffee',true,'e1000000-0000-4000-8000-00000000000a');"
overlap a "$APPROVE" &
overlap b "$APPROVE" &
wait
txns=$(psql -At -d "$DB" -c "select count(*) from transactions")
told=$(replies '"already_approved": (true|false)')
if [ "$txns;$told" = '1;"already_approved": false exit 0,"already_approved": true exit 0' ]; then
  echo "  ok   a double approval yields exactly one transaction, and the second is told so (transactions=$txns)"
else
  echo "  FAIL a double approval gave transactions;replies=$txns;$told, expected 1, one approval and one already approved" >&2
  show_callers
  fail=1
fi

echo "verify-concurrency: a new debt saved again while its first save is still running (SHR-457)"
# Neither would see the other's debt; the second waits, then finds it.
seed
DEBT="select save_debt(null, '{\"household_id\": \"d1000000-0000-4000-8000-000000000001\", \"name\": \"Loan\", \"note\": \"\", \"balance\": 900, \"apr_pct\": 4, \"minimum_payment\": 50, \"is_shared\": true, \"original_amount\": null, \"owner_member_id\": null, \"account_id\": null, \"payment_category_id\": null}', p_new_account => true, p_new_debt_id => 'b1000000-0000-4000-8000-000000000457');"
overlap a "$DEBT" &
overlap b "$DEBT" &
wait
check "two overlapping saves of one new debt add one debt and one loan account" "1,1;t exit 0,t exit 0" \
  "$(psql -At -d "$DB" -c "select (select count(*) from debts) || ',' || (select count(*) from accounts)");$(replies '^t$')"

echo "verify-concurrency: a new transfer saved again while its first save is still running (SHR-456)"
# Neither would see the other's pair, and the link's id would refuse the second.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into accounts (id, household_id, name, type) values
  ('f1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'Current', 'checking'),
  ('f1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'Savings', 'savings');
SQL
TRANSFER="select record_transfer('d1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 250, '2026-10-01', p_transfer_id => 'b1000000-0000-4000-8000-000000000456') ->> 'link_id';"
overlap a "$TRANSFER" &
overlap b "$TRANSFER" &
wait
check "two overlapping saves of one new transfer record one pair, and both are told so" \
  "2,1;b1000000-0000-4000-8000-000000000456 exit 0,b1000000-0000-4000-8000-000000000456 exit 0" \
  "$(psql -At -d "$DB" -c "select (select count(*) from transactions) || ',' || (select count(*) from transaction_links)");$(replies '^b1000000-0000-4000-8000-000000000456$')"

echo "verify-concurrency: two deliveries of the same Telegram update (SHR-303)"
# Telegram retries a webhook it thinks failed, so the same update_id can arrive
# while the first delivery is still being processed. Exactly one may claim it;
# the other must be told it is busy -- never fresh, and never "completed",
# which would make the caller answer 200 and end Telegram's retries.
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
set client_min_messages = warning;
create table if not exists race_claims (result text);
truncate race_claims;
delete from telegram_update_log;
SQL
CLAIM="insert into race_claims select claim_telegram_update(9100001);"
overlap a "$CLAIM" &
overlap b "$CLAIM" &
wait
outcome=$(psql -At -d "$DB" -c "select string_agg(result, ',' order by result) from race_claims")
told=$(replies 'ERROR.*')
if [ "$outcome;$told" = "busy,claimed;- exit 0,- exit 0" ]; then
  echo "  ok   concurrent claims of one update: exactly one claimed ($outcome)"
else
  echo "  FAIL concurrent claims of one update gave '$outcome' ($told), expected 'busy,claimed' and no error" >&2
  show_callers
  fail=1
fi

echo "verify-concurrency: two first sign-ins founding the household at once"
# create_household() founds the household only on an empty database. Two
# callers racing there would each see no household and found one apiece,
# without the advisory lock that serialises them.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
set client_min_messages = warning;
truncate household_members, households, accounts, categories, transactions, intake cascade;
SQL
overlap a "set local request.jwt.claim.sub = '0a000000-0000-4000-8000-00000000000a'; set local request.jwt.claim.aal = 'aal2'; select create_household('Race household', 'First');" &
overlap b "set local request.jwt.claim.sub = '0b000000-0000-4000-8000-00000000000b'; set local request.jwt.claim.aal = 'aal2'; select create_household('Race household', 'Second');" &
wait
founded=$(psql -At -d "$DB" -c "select count(*) from households")
told=$(replies 'already has its household')
if [ "$founded;$told" = "1;- exit 0,already has its household exit 3" ]; then
  echo "  ok   two concurrent foundings leave exactly one household, and the second is told why (households=$founded)"
else
  echo "  FAIL two concurrent foundings gave households;replies=$founded;$told, expected 1, one founded and one refused" >&2
  show_callers
  fail=1
fi

echo "verify-concurrency: two confirmations of the same bot proposal"
# A "yes" and a thumbs-up on the same message, or a "yes" Telegram redelivers,
# can reach apply_bot_proposal() at the same instant. The row lock on the
# proposal makes the second wait and then find it applied: one balance change,
# one history row.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL'
set client_min_messages = warning;
insert into accounts (id, household_id, name, type, balance) values
  ('f1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'Bank', 'checking', 100);
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
  ('b1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-00000000000a', 'account_balances',
   '{"items": [{"account_id": "f1000000-0000-4000-8000-000000000002", "old_balance": 100, "new_balance": 250}]}', 1);
SQL
APPLY="select apply_bot_proposal('b1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-00000000000a');"
overlap a "$APPLY" &
overlap b "$APPLY" &
wait
# The stored result is what every later "yes" repeats, so it is checked too:
# without the proposal's row lock the balance still comes out right (the
# second session finds it changed and skips it), but the second session then
# overwrites the result with "skipped", and the member is told nothing saved.
applied=$(psql -At -d "$DB" -c "select (select balance from accounts where id = 'f1000000-0000-4000-8000-000000000002') || ',' || (select count(*) from account_balance_events where account_id = 'f1000000-0000-4000-8000-000000000002' and source = 'bot') || ',' || (select jsonb_array_length(result -> 'applied') || '/' || jsonb_array_length(result -> 'skipped') from bot_proposals where id = 'b1000000-0000-4000-8000-000000000001')")
# Both callers must be told the saved result, not just one of them.
saved=$(psql -At -d "$DB" -c "select '\"applied\": ' || (result -> 'applied')::text from bot_proposals where id = 'b1000000-0000-4000-8000-000000000001'")
told=$(replies '"applied": \[[^]]+\]')
outcomes=$(replies '"outcome": "[a-z_]+"')
if [ "$applied" = "250.00,1,1/0" ] && [ "$told" = "$saved exit 0,$saved exit 0" ] && [ "$outcomes" = '"outcome": "applied" exit 0,"outcome": "applied" exit 0' ]; then
  echo "  ok   two concurrent confirmations apply the change once, record it once and both get the saved result (balance,bot events,applied/skipped=$applied)"
else
  echo "  FAIL two concurrent confirmations gave balance,bot events,applied/skipped=$applied, expected 250.00,1,1/0, and both told $saved" >&2
  show_callers
  fail=1
fi

# A household with a dollar broker fund of 1000 and one holding of 10 units at
# 100 bought through it, opened for trades.
seed_trades() {
  seed
  psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
select set_config('request.jwt.claim.role', 'service_role', false);
insert into accounts (id, household_id, name, type, currency, balance) values
  ('f1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000001', 'Broker funds', 'broker_funds', 'USD', 1000);
insert into holdings (id, household_id, owner_member_id, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id) values
  ('a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-00000000000a', 'Share', 'us_equity', 'USD', 10, 100, 100, 3672.5, 'f1000000-0000-4000-8000-000000000003');
select open_trade_history('e1000000-0000-4000-8000-00000000000a', '2026-10-01');
SQL
}

echo "verify-concurrency: two deletes of the same sale"
# The app and the bot, or two taps on Delete, can delete one sale at the same
# instant. Both find the trade before either has locked its holding; the one
# that waits for the lock must then find it gone, or it reverses the sale's
# money a second time.
seed_trades
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
select set_config('request.jwt.claim.role', 'service_role', false);
select record_trade('a1000000-0000-4000-8000-000000000001', 'sell', '2026-10-20', 5, 120, p_source => 'bot', p_member_id => 'e1000000-0000-4000-8000-00000000000a');
SQL
sale=$(psql -At -d "$DB" -c "select id from holding_trades where kind = 'sell'")
DELETE="select set_config('request.jwt.claim.role', 'service_role', true); select delete_trade('$sale', null, 'e1000000-0000-4000-8000-00000000000a');"
overlap a "$DELETE" &
overlap b "$DELETE" &
wait
deleted=$(psql -At -d "$DB" -c "select (select balance from accounts where id = 'f1000000-0000-4000-8000-000000000003') || ',' || (select quantity from holdings where id = 'a1000000-0000-4000-8000-000000000001') || ',' || (select count(*) from holding_trades)")
told=$(replies '"ok": true|"error": "[a-z_]+"')
if [ "$deleted;$told" = '1000.00,10.00000000,1;"error": "trade_not_found" exit 0,"ok": true exit 0' ]; then
  echo "  ok   two concurrent deletes of a sale reverse its money once (fund,units,trades left=$deleted)"
else
  echo "  FAIL two concurrent deletes of a sale gave fund,units,trades left=$deleted and replies $told, expected 1000.00,10.00000000,1, one deleted and one not found" >&2
  show_callers
  fail=1
fi

echo "verify-concurrency: a buy saved while the fund's balance is checked in"
# A member enters the fund's balance from the broker's screen, a figure that
# already includes a buy, while the bot saves that buy. Whichever commits
# second must see the other: the buy is either inside the checked-in balance
# or moves the fund, never both.
seed_trades
session a <<'SQL' &
begin;
update accounts set balance = 500, balance_as_of = '2026-10-21 00:00+04' where id = 'f1000000-0000-4000-8000-000000000003';
select pg_sleep(1);
commit;
SQL
session b <<'SQL' &
begin;
select pg_sleep(0.3);
select set_config('request.jwt.claim.role', 'service_role', true);
select record_trade('a1000000-0000-4000-8000-000000000001', 'buy', '2026-10-20', 5, 100, p_traded_at => '2026-10-20 10:00+04', p_source => 'bot', p_member_id => 'e1000000-0000-4000-8000-00000000000a');
commit;
SQL
wait
checked=$(psql -At -d "$DB" -c "select balance || ',' || (select quantity from holdings where id = 'a1000000-0000-4000-8000-000000000001') from accounts where id = 'f1000000-0000-4000-8000-000000000003'")
# A failed check-in would leave the same 500: 1000 less the buy.
told=$(replies 'UPDATE [0-9]+|"ok": (true|false)')
if [ "$checked;$told" = '500.00,15.00000000;"ok": true exit 0,UPDATE 1 exit 0' ]; then
  echo "  ok   a buy racing a balance check-in is counted once (fund,units=$checked)"
else
  echo "  FAIL a buy racing a balance check-in gave fund,units=$checked and replies $told, expected 500.00,15.00000000 and both saved" >&2
  show_callers
  fail=1
fi

echo "verify-concurrency: a trade racing the nightly dividend run (SHR-366)"
# A trade re-works its holding's dividends under the holding lock it already
# holds; the nightly run locks each holding before it touches its dividends.
# Neither may deadlock the other, and the dividend must end up at the units
# the trades say, whichever goes first.
seed_trades
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
delete from dividend_events where symbol = 'RACE';
delete from dividend_feed_state where symbol = 'RACE';
update holdings set price_symbol = 'RACE', price_provider = 'twelvedata' where id = 'a1000000-0000-4000-8000-000000000001';
select record_dividend_fetch('RACE', 'alphavantage', 'dividends', '{"ok": true, "items": [{"ex_date": "2026-10-15", "amount": 0.5}]}');
select earn_dividends();
SQL
psql -d "$DB" -v ON_ERROR_STOP=1 > /tmp/rokda_race_trade.$$ 2>&1 <<'SQL' &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select record_trade('a1000000-0000-4000-8000-000000000001', 'buy', '2026-10-10', 5, 100, p_source => 'bot', p_member_id => 'e1000000-0000-4000-8000-00000000000a');
select pg_sleep(0.6);
commit;
SQL
psql -d "$DB" -v ON_ERROR_STOP=1 > /tmp/rokda_race_earn.$$ 2>&1 <<'SQL' &
begin;
select pg_sleep(0.2);
select earn_dividends();
commit;
SQL
wait
units=$(psql -At -d "$DB" -c "select units from holding_dividends where holding_id = 'a1000000-0000-4000-8000-000000000001'")
if grep -qi "error" /tmp/rokda_race_trade.$$ /tmp/rokda_race_earn.$$; then
  echo "  FAIL a trade racing the dividend run errored:" >&2
  grep -hi "error" /tmp/rokda_race_trade.$$ /tmp/rokda_race_earn.$$ >&2
  fail=1
elif [ "$units" = "15.00000000" ]; then
  echo "  ok   a trade racing the dividend run: no deadlock, dividend at the trades' units ($units)"
else
  echo "  FAIL a trade racing the dividend run left the dividend at $units units, expected 15" >&2
  fail=1
fi
rm -f /tmp/rokda_race_trade.$$ /tmp/rokda_race_earn.$$

echo "verify-concurrency: Yahoo and NSE recorded at once (SHR-478)"
# The night asks both side by side. One split the two date a day apart is one
# split: read without waiting, neither would see the other's, and a past
# dividend would be multiplied by it twice.
overlap a "select record_dividend_fetch('BOTH.NS', 'yahoo', 'splits', '{\"ok\": true, \"items\": [{\"effective_date\": \"2026-10-16\", \"ratio\": 5}]}');" &
overlap b "select record_nse_actions('BOTH.NS', '{\"ok\": true, \"dividends\": [], \"splits\": [{\"effective_date\": \"2026-10-15\", \"ratio\": 5}]}');" &
wait
splits=$(psql -At -d "$DB" -c "select string_agg(effective_date || ' ' || source || ' ' || ratio::int || ' ' || coalesce(yahoo_ratio::int::text, '-'), ';' order by effective_date) from dividend_splits where symbol = 'BOTH.NS'")
told=$(replies '"ok": (true|false)')
if [ "$splits;$told" = '2026-10-15 nse 5 5;"ok": true exit 0,"ok": true exit 0' ]; then
  echo "  ok   one split recorded by both sources at once is kept once ($splits)"
else
  echo "  FAIL one split recorded by both sources at once left $splits and replies $told" >&2
  show_callers
  fail=1
fi

# A household whose dollar fund was confirmed at 100 on 1 October, with a
# dividend of net 7 paid into it on 20 October, earned and not yet received.
FUND=f1000000-0000-4000-8000-000000000003
DIVIDEND=b1000000-0000-4000-8000-000000000001
seed_dividend() {
  seed_trades
  psql -d "$DB" -v ON_ERROR_STOP=1 -q <<SQL >/dev/null
set client_min_messages = warning;
update accounts set balance = 100, balance_as_of = '2026-10-01 00:00+04' where id = '$FUND';
insert into holding_dividends (id, household_id, holding_id, ex_date, pay_date, currency, units, units_basis, per_share, tax_pct,
  expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id)
values ('$DIVIDEND', 'd1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', '2026-10-15', '2026-10-20', 'USD',
  10, 'trades', 1, 30, 10, 3, 0, 7, 'earned', 'feed', '$FUND');
-- What the member was shown before saving: the version and the fund's
-- confirmation the save must still find.
select set_config('request.jwt.claim.role', 'service_role', false);
drop table if exists race_preview;
create table race_preview as
  select preview_dividend('$DIVIDEND', '{"action": "record"}', 'e1000000-0000-4000-8000-00000000000a') as pv;
SQL
}
SAVE_DIVIDEND="select set_config('request.jwt.claim.role', 'service_role', true);
select save_dividend('$DIVIDEND', '{\"action\": \"record\"}', (pv ->> 'version')::integer, pv -> 'confirmations', 'MEMBER') from race_preview;"

echo "verify-concurrency: two members recording the same dividend (SHR-366)"
# Both were shown the same version. The one that waits for the holding's lock
# must find it moved on and be told so, or the fund moves twice.
seed_dividend
events_before=$(psql -At -d "$DB" -c "select count(*) from account_balance_events where account_id = '$FUND'")
psql -d "$DB" -At > /tmp/rokda_race_save_a.$$ 2>&1 <<SQL &
begin;
select pg_sleep(0.4);
${SAVE_DIVIDEND/MEMBER/e1000000-0000-4000-8000-00000000000a}
select pg_sleep(0.6);
commit;
SQL
psql -d "$DB" -At > /tmp/rokda_race_save_b.$$ 2>&1 <<SQL &
begin;
select pg_sleep(0.4);
${SAVE_DIVIDEND/MEMBER/e1000000-0000-4000-8000-00000000000b}
select pg_sleep(0.6);
commit;
SQL
wait
saved=$(cat /tmp/rokda_race_save_a.$$ /tmp/rokda_race_save_b.$$ | grep -c '"ok": true' || true)
stale=$(cat /tmp/rokda_race_save_a.$$ /tmp/rokda_race_save_b.$$ | grep -c '"error": "stale"' || true)
recorded=$(psql -At -d "$DB" -c "select balance || ',' || (select count(*) from account_balance_events where account_id = '$FUND') - $events_before from accounts where id = '$FUND'")
if [ "$saved,$stale,$recorded" = "1,1,107.00,1" ]; then
  echo "  ok   two members recording one dividend: one saves, one is stale (fund,new balance events=$recorded)"
else
  echo "  FAIL two members recording one dividend gave saved=$saved stale=$stale fund,new balance events=$recorded, expected 1,1,107.00,1" >&2
  fail=1
fi
rm -f /tmp/rokda_race_save_a.$$ /tmp/rokda_race_save_b.$$

# A member enters the fund's balance from the broker's screen, 107 as of the
# day after the dividend arrived, so it includes it, while another records
# the dividend from an earlier preview. Whichever commits second must see the
# other: the dividend is inside the checked-in balance or moves the fund,
# never both.
CHECK_IN="update accounts set balance = 107, balance_as_of = '2026-10-21 00:00+04' where id = '$FUND';"

echo "verify-concurrency: a dividend recorded while the fund is checked in, check-in first (SHR-366)"
seed_dividend
psql -d "$DB" <<SQL >/dev/null 2>&1 &
begin;
$CHECK_IN
select pg_sleep(1);
commit;
SQL
psql -d "$DB" -At > /tmp/rokda_race_receipt.$$ 2>&1 <<SQL &
begin;
select pg_sleep(0.3);
${SAVE_DIVIDEND/MEMBER/e1000000-0000-4000-8000-00000000000a}
commit;
SQL
wait
refused=$(grep -c '"error": "fund_confirmed_since"' /tmp/rokda_race_receipt.$$ || true)
after=$(psql -At -d "$DB" -c "select balance || ',' || (select status from holding_dividends where id = '$DIVIDEND') from accounts where id = '$FUND'")
if [ "$refused,$after" = "1,107.00,earned" ]; then
  echo "  ok   a check-in committed first refuses the receipt's save (fund,dividend=$after)"
else
  echo "  FAIL a check-in committed first gave refused=$refused fund,dividend=$after, expected 1,107.00,earned" >&2
  fail=1
fi

echo "verify-concurrency: a dividend recorded while the fund is checked in, receipt first (SHR-366)"
# The save locks the fund first and moves it to 107; the check-in waits and
# then sets the balance the member read, which already holds the dividend.
seed_dividend
psql -d "$DB" -At > /tmp/rokda_race_receipt.$$ 2>&1 <<SQL &
begin;
${SAVE_DIVIDEND/MEMBER/e1000000-0000-4000-8000-00000000000a}
select pg_sleep(1);
commit;
SQL
session b <<SQL &
begin;
select pg_sleep(0.3);
$CHECK_IN
commit;
SQL
wait
saved=$(grep -c '"ok": true' /tmp/rokda_race_receipt.$$ || true)
after=$(psql -At -d "$DB" -c "select balance || ',' || (select status from holding_dividends where id = '$DIVIDEND') from accounts where id = '$FUND'")
# A failed check-in would leave the same 107: the receipt's own.
checkin=$(tail -1 "$OUT/b")
if [ "$saved,$after,$checkin" = "1,107.00,received,exit 0" ]; then
  echo "  ok   a receipt committed first is then inside the check-in (fund,dividend=$after)"
else
  echo "  FAIL a receipt committed first gave saved=$saved fund,dividend=$after check-in=$checkin, expected 1,107.00,received,exit 0" >&2
  fail=1
fi
rm -f /tmp/rokda_race_receipt.$$

echo "verify-concurrency: two imports of one statement at once (SHR-366, tax years)"
# Both were told no statement was held (expected revision 0). The second waits
# for the first's lock, then must find a statement it was not shown and be
# told so, never overwrite it or add a second.
seed
IMPORT="select set_config('request.jwt.claim.role', 'service_role', true);
select import_tax_statement('e1000000-0000-4000-8000-00000000000a', 2025, '26as', '2026-06-15',
  '[{\"symbol\": null, \"payer\": \"ABC Limited\", \"gross\": 1000, \"tds\": TDS}]', 0);"
for tds in 208 210; do
  psql -d "$DB" -At > /tmp/rokda_race_import_$tds.$$ 2>&1 <<SQL &
begin;
select pg_sleep(0.4);
${IMPORT/TDS/$tds}
select pg_sleep(0.6);
commit;
SQL
done
wait
imported=$(cat /tmp/rokda_race_import_208.$$ /tmp/rokda_race_import_210.$$ | grep -c '"ok": true' || true)
stale=$(cat /tmp/rokda_race_import_208.$$ /tmp/rokda_race_import_210.$$ | grep -c '"error": "stale"' || true)
winner=$(grep -l '"ok": true' /tmp/rokda_race_import_208.$$ /tmp/rokda_race_import_210.$$ | sed -E 's/.*_([0-9]+)\..*/\1/' || true)
held=$(psql -At -d "$DB" -c "select count(*) || ',' || max(s.revision) || ',' || string_agg(l.tds::text, ',') from tax_statements s join tax_statement_lines l on l.statement_id = s.id")
if [ "$imported,$stale,$held" = "1,1,1,1,$winner.00" ]; then
  echo "  ok   two imports of one statement: one saves, one is stale (statements,revision,tds=$held)"
else
  echo "  FAIL two imports of one statement gave imported=$imported stale=$stale statements,revision,tds=$held, expected 1,1,1,1,$winner.00" >&2
  fail=1
fi
rm -f /tmp/rokda_race_import_208.$$ /tmp/rokda_race_import_210.$$

echo "verify-concurrency: fixing an event while it is removed (SHR-366, tax years)"
# The removal starts first and holds the event until it commits; the fix
# found the event before that and must not then report a save that wrote
# nothing.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
insert into tax_returns (id, household_id, member_id, financial_year, revision, filed_on) values
  ('fe100000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-00000000000a', 2025, 1, '2026-07-20');
insert into tax_return_events (id, household_id, return_id, revision, kind, happened_on, amount) values
  ('fe500000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'fe100000-0000-4000-8000-000000000001', 1, 'refund_credited', '2026-09-20', 100);
SQL
psql -d "$DB" -At > /tmp/rokda_race_remove.$$ 2>&1 <<SQL &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_sleep(0.2);
select remove_tax_return_event('e1000000-0000-4000-8000-00000000000a', 'fe500000-0000-4000-8000-000000000001', 1);
select pg_sleep(0.8);
commit;
SQL
psql -d "$DB" -At > /tmp/rokda_race_fix.$$ 2>&1 <<SQL &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_sleep(0.5);
select save_tax_return_event('e1000000-0000-4000-8000-00000000000a', 2025, '{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": 200}', 'fe500000-0000-4000-8000-000000000001', 1);
commit;
SQL
wait
fixed=$(grep -o '"error": "[a-z_]*"\|"ok": true' /tmp/rokda_race_fix.$$ | head -1)
left=$(psql -At -d "$DB" -c "select count(*) from tax_return_events")
if [ "$fixed,$left" = '"error": "event_not_found",0' ]; then
  echo "  ok   a fix racing a removal is told the event is gone (events left=$left)"
else
  echo "  FAIL a fix racing a removal gave $fixed with $left events left, expected \"error\": \"event_not_found\",0" >&2
  fail=1
fi
rm -f /tmp/rokda_race_remove.$$ /tmp/rokda_race_fix.$$

echo "verify-concurrency: two edits of one refund record (the outside review, C-01)"
# Both were opened at version 1. The second waits for the return's lock and
# must find the record moved on, not write its older figures over the first.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
insert into tax_returns (id, household_id, member_id, financial_year, revision, filed_on) values
  ('fe100000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-00000000000a', 2025, 1, '2026-07-20');
insert into tax_return_events (id, household_id, return_id, revision, kind, happened_on, amount) values
  ('fe500000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'fe100000-0000-4000-8000-000000000002', 1, 'refund_credited', '2026-09-20', 1000);
SQL
for amount in 1200 1000; do
  psql -d "$DB" -At > /tmp/rokda_race_edit_$amount.$$ 2>&1 <<SQL &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_sleep(0.4);
select save_tax_return_event('e1000000-0000-4000-8000-00000000000a', 2025, '{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": $amount}', 'fe500000-0000-4000-8000-000000000002', 1);
select pg_sleep(0.6);
commit;
SQL
done
wait
saved=$(cat /tmp/rokda_race_edit_1200.$$ /tmp/rokda_race_edit_1000.$$ | grep -c '"ok": true' || true)
stale=$(cat /tmp/rokda_race_edit_1200.$$ /tmp/rokda_race_edit_1000.$$ | grep -c '"error": "stale"' || true)
winner=$(grep -l '"ok": true' /tmp/rokda_race_edit_1200.$$ /tmp/rokda_race_edit_1000.$$ | sed -E 's/.*_([0-9]+)\..*/\1/' || true)
held=$(psql -At -d "$DB" -c "select amount || ',' || version from tax_return_events where id = 'fe500000-0000-4000-8000-000000000002'")
if [ "$saved,$stale,$held" = "1,1,$winner.00,2" ]; then
  echo "  ok   two edits of one refund record: one saves, one is stale (amount,version=$held)"
else
  echo "  FAIL two edits of one refund record gave saved=$saved stale=$stale amount,version=$held, expected 1,1,$winner.00,2" >&2
  fail=1
fi
rm -f /tmp/rokda_race_edit_1200.$$ /tmp/rokda_race_edit_1000.$$

echo "verify-concurrency: two first buys of one stock confirmed at once (the outside review, C-02/D-04)"
# Each member was asked about a first buy of RACECO, which neither holds. Both
# say yes at the same instant. One holding is made; the other confirmation is
# stale, so the bot asks again on the holding that now exists.
seed_trades
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id)
select ('b5000000-0000-4000-8000-00000000000' || n)::uuid, 'd1000000-0000-4000-8000-000000000001', m::uuid, 'trade', jsonb_build_object(
  'new_holding', jsonb_build_object('owner_member_id', 'e1000000-0000-4000-8000-00000000000a', 'name', 'RACECO', 'asset_class', 'us_equity', 'currency', 'USD',
    'funds_account_id', 'f1000000-0000-4000-8000-000000000003'),
  'kind', 'buy', 'trade_date', '2026-10-20', 'units', 1, 'price', 10, 'fees', 0), 1
from (values (1, 'e1000000-0000-4000-8000-00000000000a'), (2, 'e1000000-0000-4000-8000-00000000000b')) v(n, m);
SQL
for pair in "1 e1000000-0000-4000-8000-00000000000a" "2 e1000000-0000-4000-8000-00000000000b"; do
  set -- $pair
  psql -d "$DB" -At > /tmp/rokda_race_firstbuy_$1.$$ 2>&1 <<SQL &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_sleep(0.4);
select apply_bot_proposal('b5000000-0000-4000-8000-00000000000$1', '$2') ->> 'outcome';
select pg_sleep(0.6);
commit;
SQL
done
wait
outcomes=$(cat /tmp/rokda_race_firstbuy_1.$$ /tmp/rokda_race_firstbuy_2.$$ | grep -E '^(applied|stale)$' | sort | tr '\n' ',')
holdings=$(psql -At -d "$DB" -c "select count(*) from holdings where lower(name) = 'raceco'")
if [ "$outcomes$holdings" = "applied,stale,1" ]; then
  echo "  ok   two first buys of one stock at once: one holding, the other stale"
else
  echo "  FAIL two first buys of one stock at once gave outcomes=$outcomes holdings=$holdings, expected applied,stale, and 1" >&2
  fail=1
fi
rm -f /tmp/rokda_race_firstbuy_1.$$ /tmp/rokda_race_firstbuy_2.$$

echo "verify-concurrency: the same transfer confirmed by both members at once (the outside review, D-03)"
# Each member told the bot about the same card payment and says yes at the
# same instant. One transfer is recorded; the other finds it.
seed
psql -d "$DB" -v ON_ERROR_STOP=1 -q <<'SQL' >/dev/null
set client_min_messages = warning;
insert into accounts (id, household_id, name, type, balance) values
  ('f1000000-0000-4000-8000-000000000011', 'd1000000-0000-4000-8000-000000000001', 'Current', 'checking', 0),
  ('f1000000-0000-4000-8000-000000000012', 'd1000000-0000-4000-8000-000000000001', 'Card', 'credit_card', 0);
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id)
select ('b6000000-0000-4000-8000-00000000000' || n)::uuid, 'd1000000-0000-4000-8000-000000000001', m::uuid, 'transfer', jsonb_build_object(
  'from_account_id', 'f1000000-0000-4000-8000-000000000011', 'to_account_id', 'f1000000-0000-4000-8000-000000000012',
  'amount', 1000, 'occurred_at', '2026-10-20'), 1
from (values (1, 'e1000000-0000-4000-8000-00000000000a'), (2, 'e1000000-0000-4000-8000-00000000000b')) v(n, m);
SQL
for pair in "1 e1000000-0000-4000-8000-00000000000a" "2 e1000000-0000-4000-8000-00000000000b"; do
  set -- $pair
  session "$([ "$1" = 1 ] && echo a || echo b)" <<SQL &
begin;
select set_config('request.jwt.claim.role', 'service_role', true);
select pg_sleep(0.4);
select apply_bot_proposal('b6000000-0000-4000-8000-00000000000$1', '$2') ->> 'outcome';
select pg_sleep(0.6);
commit;
SQL
done
wait
links=$(psql -At -d "$DB" -c "select count(*) || ',' || (select count(*) from transactions where account_id in ('f1000000-0000-4000-8000-000000000011', 'f1000000-0000-4000-8000-000000000012')) from transaction_links")
told=$(replies '^(applied|stale)$')
if [ "$links;$told" = "1,2;applied exit 0,applied exit 0" ]; then
  echo "  ok   the same transfer confirmed twice at once is recorded once (links,transactions=$links)"
else
  echo "  FAIL the same transfer confirmed twice at once gave links,transactions=$links and replies $told, expected 1,2 and both applied" >&2
  show_callers
  fail=1
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-concurrency: FAILED" >&2
  exit 1
fi
echo "verify-concurrency: ok"
