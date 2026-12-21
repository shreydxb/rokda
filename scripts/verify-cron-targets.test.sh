#!/usr/bin/env bash
# Does verify-cron-targets.sql fail when production can't run its jobs? (SHR-437)
#
# Builds a fresh database once, aims its jobs at a test address and gives the
# vault both secrets, then runs the check on a copy for each case: it must
# pass on the healthy copy and fail, naming the problem, on each broken one.
#
# Connection as for fresh-catalog.sh. Every database is dropped again.
set -euo pipefail

ADMIN_DB="${PGDATABASE:-postgres}"
DB="rokda_cron_targets_test_$$"
COPY="${DB}_case"
BASE_URL='https://test-ref.supabase.co'
WORK="$(mktemp -d)"
drop() { PGOPTIONS='-c client_min_messages=warning' psql -d "$ADMIN_DB" -q -c "drop database if exists \"$1\";" > /dev/null 2>&1 || true; }
trap 'drop "$COPY"; drop "$DB"; rm -rf "$WORK"' EXIT

bash scripts/fresh-catalog.sh "$WORK/built.txt" "$DB" > /dev/null
psql -d "$DB" -v ON_ERROR_STOP=1 -q > /dev/null <<SQL
select schedule_all_jobs('$BASE_URL');
insert into vault.decrypted_secrets (name, decrypted_secret) values
  ('scheduler_secret', repeat('s', 32)),
  ('telegram_webhook_secret', 'test-telegram-secret');
SQL
failures=0

# check <label> <expected: ok | a phrase the failure must print> <sql>
check() {
  local label="$1" expected="$2" sql="$3"
  drop "$COPY"
  psql -d "$ADMIN_DB" -v ON_ERROR_STOP=1 -q -c "create database \"$COPY\" template \"$DB\";"
  if [ -n "$sql" ]; then psql -d "$COPY" -v ON_ERROR_STOP=1 -q -c "$sql" > /dev/null; fi
  local status=0
  psql -d "$COPY" -q -v base_url="$BASE_URL" -f scripts/verify-cron-targets.sql > "$WORK/case.out" 2>&1 || status=$?
  if [ "$expected" = ok ]; then
    if [ "$status" -ne 0 ]; then echo "FAILED  $label: expected a pass, got:"; tail -5 "$WORK/case.out"; failures=$((failures + 1)); return; fi
  elif [ "$status" -eq 0 ] || ! grep -qF "$expected" "$WORK/case.out"; then
    echo "FAILED  $label: expected a failure naming '$expected', got (exit $status):"; tail -5 "$WORK/case.out"; failures=$((failures + 1)); return
  fi
  # The check reads only the secrets' lengths; their values must never be printed.
  if grep -qE 'test-telegram-secret|s{32}' "$WORK/case.out"; then
    echo "FAILED  $label: the output shows a secret's value"; failures=$((failures + 1)); return
  fi
  echo "ok      $label"
}

check 'jobs aimed here, both secrets set' ok ''
check 'no Telegram secret' 'NO TELEGRAM SECRET' "delete from vault.decrypted_secrets where name = 'telegram_webhook_secret';"
check 'an empty Telegram secret' 'NO TELEGRAM SECRET' "update vault.decrypted_secrets set decrypted_secret = '' where name = 'telegram_webhook_secret';"
check 'no scheduler secret' 'NO SECRET' "delete from vault.decrypted_secrets where name = 'scheduler_secret';"
check 'a job aimed at another project' 'WRONG TARGET' "select schedule_all_jobs('https://other-ref.supabase.co');"

if [ "$failures" -gt 0 ]; then
  echo "verify-cron-targets.test: $failures case(s) failed"
  exit 1
fi
echo "verify-cron-targets.test: all cases passed"
