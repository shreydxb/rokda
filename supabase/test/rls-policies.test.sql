-- Row-level security, exercised as real API roles rather than as a superuser.
--
-- migration-behaviour.test.sql deliberately runs as a superuser, which bypasses
-- RLS: it proves constraints and functions, and explicitly cannot prove a
-- policy. This file is the other half. It does `set role authenticated` and
-- sets the JWT claims the way PostgREST does, so every statement below goes
-- through the same policy evaluation a signed-in user gets.
--
-- That distinction is not academic. The last-owner trigger passed every
-- superuser test while still letting a signed-in last owner delete themselves:
-- once they removed their own row they stopped being a member, RLS hid the
-- household from them, and the trigger's "the household is being cascaded away"
-- escape hatch matched. Only a test that runs as the user could see it.
--
-- Run against a database built by scripts/verify-migrations.sh.

\set ON_ERROR_STOP on

begin;

-- One household per Rokda. On an empty database the first signed-in user
-- founds it with create_household() and becomes its owner; after that nobody
-- founds another -- not the founder, and not a signed-in stranger. This has to
-- run before the fixtures below, because they are households too.
insert into auth.users (id, email) values
  ('0f000000-0000-0000-0000-00000000000f', 'founder@example.test'),
  ('0e000000-0000-0000-0000-00000000000e', 'latecomer@example.test');

-- One day's exchange rate, the same for every household.
insert into fx_rate_history (base, quote, day, rate, source) values ('AED', 'INR', '2026-10-01', 23.5, 'test');

set role authenticated;
set request.jwt.claim.role = 'authenticated';
set request.jwt.claim.sub = '0f000000-0000-0000-0000-00000000000f';
-- Every session below has passed its second step unless a case says
-- otherwise: a password alone reads nothing (two-step sign-in, below).
-- A password alone founds nothing either (SHR-425).
set request.jwt.claim.aal = 'aal1';
do $$
begin
  perform create_household('First household', 'Founder');
  raise exception 'one-household FAILED: a password alone founded the household';
exception when insufficient_privilege then
  raise notice 'one-household ok: a password alone cannot found the household';
end $$;
set request.jwt.claim.aal = 'aal2';

do $$
declare founded uuid; n int;
begin
  founded := create_household('First household', 'Founder');
  if (not is_household_owner(founded)) is not false then
    raise exception 'one-household FAILED: the founder does not own the household they founded';
  end if;
  select count(*) into n from household_members where household_id = founded;
  if (n <> 1) is not false then raise exception 'one-household FAILED: a new household started with % members, expected 1', n; end if;

  -- useHousehold() resolves one membership per user; a second would make
  -- which household you see arbitrary.
  begin
    perform create_household('Second household', 'Founder again');
    raise exception 'one-household FAILED: the founder created a second household';
  exception
    when unique_violation then null;
  end;
  raise notice 'one-household ok: the first sign-in founds the household, once';
end $$;

set request.jwt.claim.sub = '0e000000-0000-0000-0000-00000000000e';
do $$
begin
  begin
    perform create_household('Latecomer household', 'Latecomer');
    raise exception 'one-household FAILED: a second household was founded beside the first';
  exception
    when insufficient_privilege then null;
  end;

  -- Refused before its input is even looked at: blank names get the same
  -- answer, not a hint about which field was missing.
  begin
    perform create_household('', '');
    raise exception 'one-household FAILED: a refused caller''s blank input was validated before they were refused';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'one-household ok: once a household exists, a stranger cannot found another';
end $$;

-- Checked as the superuser, who sees every row: a refusal leaves nothing.
reset role;
reset request.jwt.claim.sub;
reset request.jwt.claim.role;
do $$
declare n int;
begin
  select count(*) into n from households;
  if (n <> 1) is not false then raise exception 'one-household FAILED: % households exist, expected the founder''s 1', n; end if;
  if (exists (select 1 from household_members where user_id = '0e000000-0000-0000-0000-00000000000e')) is not false then
    raise exception 'one-household FAILED: a refused founding left a roster row behind';
  end if;
end $$;

-- The fixtures below build their own households.
delete from households;

-- Two logins and one placeholder member with no login at all, which is what a
-- household looks like in practice: one person administers it, the other is
-- tracked in the ledger before they ever sign in.
insert into auth.users (id, email) values
  ('0a000000-0000-0000-0000-00000000000a', 'owner@example.test'),
  ('0b000000-0000-0000-0000-00000000000b', 'member@example.test'),
  -- The other household's owner needs a login of its own now: an owner row
  -- with no user_id is refused outright (household_members_owner_has_login,
  -- QA #3). Nothing below ever signs in as them -- they exist to be reached
  -- for, and failed to be reached.
  ('0d000000-0000-0000-0000-00000000000d', 'their-owner@example.test');

insert into households (id, name) values
  ('d1000000-0000-0000-0000-000000000001', 'Ours'),
  ('d2000000-0000-0000-0000-000000000002', 'Theirs');

insert into household_members (id, household_id, display_name, role, user_id) values
  ('e1000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001', 'Owner', 'owner', '0a000000-0000-0000-0000-00000000000a'),
  ('e1000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001', 'Member', 'member', '0b000000-0000-0000-0000-00000000000b'),
  ('e1000000-0000-0000-0000-00000000000c', 'd1000000-0000-0000-0000-000000000001', 'Placeholder', 'member', null),
  ('e2000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000002', 'Their owner', 'owner', '0d000000-0000-0000-0000-00000000000d');

-- Independence income: one row in the other household, to be reached for.
insert into independence_income (id, household_id, name, kind, amount) values
  ('f2000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', 'Their rent', 'yearly', 36000);

-- Costs after work stops: one row in the other household, to be reached for.
insert into after_work_costs (id, household_id, name, amount) values
  ('f2000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their cover', 9000);

-- Subscription dismissals: one in the other household, to be reached for.
insert into subscription_dismissals (id, household_id, merchant_key) values
  ('f2000000-0000-0000-0000-000000000003', 'd2000000-0000-0000-0000-000000000002', 'their gym');

-- What was said in Telegram: one row in each household.
insert into telegram_events (household_id, member_id, direction, kind, body) values
  ('d1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000a', 'in', 'message', 'ours'),
  ('d2000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-00000000000a', 'in', 'message', 'theirs');

-- Household notes: one in the other household, to be reached for.
insert into household_notes (id, household_id, title, body) values
  ('f3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', 'Their plan', 'Private');

-- Life plan ages: the other household's owner has theirs set.
insert into member_life (member_id, household_id, birth_year, life_expectancy) values
  ('e2000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000002', 1980, 85);

-- Balance history and bot proposals: an account and a proposal in each
-- household. Opening each account records its first event.
insert into accounts (id, household_id, name, type, balance, is_shared) values
  ('f4000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Our bank', 'checking', 100, true),
  ('f4000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their bank', 'checking', 100, true);
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
  ('f5000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000a', 'account_balances', '{"items": []}', 1),
  ('f5000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-00000000000a', 'account_balances', '{"items": []}', 2);

-- Card statements: one in each household, on that household's account.
insert into statement_reconciliations (id, household_id, account_id, statement_date, period_start) values
  ('f6000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', '2026-09-28', '2026-08-29'),
  ('f6000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', '2026-09-28', '2026-08-29');

insert into backup_records (id, household_id, kind, result, done_on) values
  ('f7000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'export', 'passed', '2026-09-19'),
  ('f7000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'export', 'passed', '2026-09-19');

-- A second account each, and a transfer in the other household.
insert into accounts (id, household_id, name, type, balance, is_shared) values
  ('f4000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001', 'Our savings', 'savings', 0, true),
  ('f4000000-0000-0000-0000-000000000004', 'd2000000-0000-0000-0000-000000000002', 'Their savings', 'savings', 0, true);
do $$ begin perform record_transfer('d2000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000004', 50, '2026-10-01', p_transfer_id => 'fa000000-0000-0000-0000-000000000002'); end $$;
-- A purchase in the other household, which no member here may refund.
insert into transactions (id, household_id, account_id, amount, kind, occurred_at, is_shared) values
  ('f8000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', -70, 'expense', '2026-10-01', true);
-- An expense the bot recorded for the member, noted for /undo (bot_recordings).
insert into transactions (id, household_id, account_id, amount, kind, occurred_at, is_shared) values
  ('f8000000-0000-0000-0000-0000000000b1', 'd1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', -9, 'expense', '2026-10-01', true);
insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, status, transaction_id) values
  ('f8000000-0000-0000-0000-0000000000b2', 'd1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000b', 'telegram', 'cafe 9', 9, 'approved', 'f8000000-0000-0000-0000-0000000000b1');
insert into bot_recordings (household_id, intake_id, member_id, transaction_id) values
  ('d1000000-0000-0000-0000-000000000001', 'f8000000-0000-0000-0000-0000000000b2', 'e1000000-0000-0000-0000-00000000000b', 'f8000000-0000-0000-0000-0000000000b1');
-- Opening a balance records it; these two aren't part of the balance-history
-- case below, which counts its own.
delete from account_balance_events where account_id in ('f4000000-0000-0000-0000-000000000003', 'f4000000-0000-0000-0000-000000000004');

-- Planning records in the other household, to be reached for: a goal with a
-- contribution and a link to their account, a debt, their assumptions, and a
-- budget on a category of theirs.
insert into goals (id, household_id, name, target_amount) values
  ('f9000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002', 'Their goal', 1000);
insert into goal_contributions (id, goal_id, amount, occurred_at) values
  ('f9000000-0000-0000-0000-000000000002', 'f9000000-0000-0000-0000-000000000001', 100, '2026-10-01');
insert into goal_allocations (id, household_id, goal_id, account_id, share_pct) values
  ('f9000000-0000-0000-0000-000000000003', 'd2000000-0000-0000-0000-000000000002', 'f9000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000002', 50);
insert into debts (id, household_id, name, balance, apr_pct, minimum_payment) values
  ('f9000000-0000-0000-0000-000000000004', 'd2000000-0000-0000-0000-000000000002', 'Their loan', 1000, 5, 100);
insert into planning_assumptions (household_id, debt_extra_payment) values ('d2000000-0000-0000-0000-000000000002', 300);
insert into categories (id, household_id, name, kind) values
  ('f9000000-0000-0000-0000-000000000005', 'd2000000-0000-0000-0000-000000000002', 'Their groceries', 'expense'),
  ('f9000000-0000-0000-0000-000000000006', 'd1000000-0000-0000-0000-000000000001', 'Our groceries', 'expense');
insert into budgets (id, household_id, category_id, year, month, amount) values
  ('f9000000-0000-0000-0000-000000000007', 'd2000000-0000-0000-0000-000000000002', 'f9000000-0000-0000-0000-000000000005', 2026, 10, 1500);

set role authenticated;
set request.jwt.claim.role = 'authenticated';

-- ---------------------------------------------------------------- non-owner
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';

-- A holding's cost is worked out as the member who saves it, from their own
-- household's rupee rate, and follows that rate when the member changes it.
do $$
declare inv numeric;
begin
  update households set inr_per_aed = 25 where id = 'd1000000-0000-0000-0000-000000000001';
  insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed)
  values ('f6000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Rupee share', 'india_equity', 'INR', 10, 1000, 0);
  select invested_value_aed into inv from holdings where id = 'f6000000-0000-0000-0000-000000000001';
  if (inv is distinct from 400.00) is not false then raise exception 'holding cost FAILED: as a member the rupee cost is %, expected 400.00', inv; end if;
  update households set inr_per_aed = 20 where id = 'd1000000-0000-0000-0000-000000000001';
  select invested_value_aed into inv from holdings where id = 'f6000000-0000-0000-0000-000000000001';
  if (inv is distinct from 500.00) is not false then raise exception 'holding cost FAILED: as a member the cost did not follow the rate (got %)', inv; end if;
  delete from holdings where id = 'f6000000-0000-0000-0000-000000000001';
  raise notice 'holding cost ok: worked out and re-valued as a signed-in member';
end $$;

-- Independence income is household data like any other planning row: a
-- member reads and writes their own household's, and cannot see, add to or
-- move a row into another household.
do $$
declare n int;
begin
  insert into independence_income (household_id, name, kind, amount, starts_after_years, lasts_years)
  values ('d1000000-0000-0000-0000-000000000001', 'Flat rent', 'yearly', 48000, 0, null);
  select count(*) into n from independence_income;
  if (n <> 1) is not false then raise exception 'independence_income FAILED: a member sees % rows, expected only their own 1', n; end if;

  begin
    insert into independence_income (household_id, name, kind, amount)
    values ('d2000000-0000-0000-0000-000000000002', 'Planted', 'lump_sum', 1000);
    raise exception 'independence_income FAILED: a member wrote into another household';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update independence_income set household_id = 'd2000000-0000-0000-0000-000000000002' where name = 'Flat rent';
    raise exception 'independence_income FAILED: a member moved a row into another household';
  exception
    when insufficient_privilege then null;
  end;

  update independence_income set amount = 1 where id = 'f2000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'independence_income FAILED: a member updated another household''s row'; end if;

  delete from independence_income where name = 'Flat rent';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'independence_income FAILED: a member could not delete their own row'; end if;
  raise notice 'independence_income ok: own household only, in every direction';
end $$;

-- Costs after work stops, likewise (Planning audit, 3.13).
do $$
declare n int;
begin
  insert into after_work_costs (household_id, name, amount, per_person, rise_pct)
  values ('d1000000-0000-0000-0000-000000000001', 'Health cover', 12000, true, 3);
  select count(*) into n from after_work_costs;
  if (n <> 1) is not false then raise exception 'after_work_costs FAILED: a member sees % rows, expected only their own 1', n; end if;

  begin
    insert into after_work_costs (household_id, name, amount)
    values ('d2000000-0000-0000-0000-000000000002', 'Planted', 1000);
    raise exception 'after_work_costs FAILED: a member wrote into another household';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update after_work_costs set household_id = 'd2000000-0000-0000-0000-000000000002' where name = 'Health cover';
    raise exception 'after_work_costs FAILED: a member moved a row into another household';
  exception
    when insufficient_privilege then null;
  end;

  update after_work_costs set amount = 1 where id = 'f2000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'after_work_costs FAILED: a member updated another household''s row'; end if;

  delete from after_work_costs where name = 'Health cover';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'after_work_costs FAILED: a member could not delete their own row'; end if;
  raise notice 'after_work_costs ok: own household only, in every direction';
end $$;

-- Subscription dismissals, likewise.
do $$
declare n int;
begin
  insert into subscription_dismissals (household_id, merchant_key) values ('d1000000-0000-0000-0000-000000000001', 'corner shop');
  select count(*) into n from subscription_dismissals;
  if (n <> 1) is not false then raise exception 'subscription_dismissals FAILED: a member sees % rows, expected only their own 1', n; end if;

  begin
    insert into subscription_dismissals (household_id, merchant_key) values ('d2000000-0000-0000-0000-000000000002', 'planted');
    raise exception 'subscription_dismissals FAILED: a member wrote into another household';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update subscription_dismissals set household_id = 'd2000000-0000-0000-0000-000000000002' where merchant_key = 'corner shop';
    raise exception 'subscription_dismissals FAILED: a member moved a row into another household';
  exception
    when insufficient_privilege then null;
  end;

  delete from subscription_dismissals where id = 'f2000000-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'subscription_dismissals FAILED: a member deleted another household''s row'; end if;

  delete from subscription_dismissals where merchant_key = 'corner shop';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'subscription_dismissals FAILED: a member could not delete their own row'; end if;
  raise notice 'subscription_dismissals ok: own household only, in every direction';
end $$;

-- What was said in Telegram: a member reads their own household's, and
-- nobody signed in writes, changes or removes a row; only the bot does.
do $$
declare n int;
begin
  select count(*) into n from telegram_events;
  if (n <> 1) is not false then raise exception 'telegram_events FAILED: a member sees % rows, expected only their own household''s 1', n; end if;
  if ((select body from telegram_events) <> 'ours') is not false then raise exception 'telegram_events FAILED: a member read another household''s row'; end if;

  begin
    insert into telegram_events (household_id, direction, kind, body) values ('d1000000-0000-0000-0000-000000000001', 'out', 'reply', 'planted');
    raise exception 'telegram_events FAILED: a member wrote a row';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update telegram_events set body = 'changed';
    raise exception 'telegram_events FAILED: a member changed a row';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from telegram_events;
    raise exception 'telegram_events FAILED: a member deleted a row';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform record_telegram_event(1, 'in', 'message', 'planted', null);
    raise exception 'telegram_events FAILED: a member called the bot''s recorder';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'telegram_events ok: own household read only, and the bot alone writes';
end $$;

-- Life plan ages: a member sets them for anyone in their own household --
-- including a placeholder with no login, which is how a partner is often
-- tracked -- and cannot see or reach the other household's.
do $$
declare n int;
begin
  insert into member_life (member_id, household_id, birth_year, life_expectancy) values
    ('e1000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001', 1994, 80),
    ('e1000000-0000-0000-0000-00000000000c', 'd1000000-0000-0000-0000-000000000001', 1994, 85);
  select count(*) into n from member_life;
  if (n <> 2) is not false then raise exception 'member_life FAILED: a member sees % rows, expected their own household''s 2', n; end if;

  begin
    insert into member_life (member_id, household_id, birth_year, life_expectancy)
    values ('e2000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000002', 1990, 90);
    raise exception 'member_life FAILED: a member wrote into another household';
  exception
    when insufficient_privilege then null;
  end;

  update member_life set life_expectancy = 99 where member_id = 'e2000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'member_life FAILED: a member updated another household''s row'; end if;

  update member_life set life_expectancy = 82 where member_id = 'e1000000-0000-0000-0000-00000000000c';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'member_life FAILED: a member could not update their household''s placeholder'; end if;
  raise notice 'member_life ok: own household only, placeholders included';
end $$;

-- Goals, their contributions and links, debts, the assumptions and budgets:
-- the plan's figures, own household only. A contribution has no household of
-- its own and reaches it through its goal, so it is reached for through
-- another household's goal too (Planning audit, 0b-C).
do $$
declare n int; ours uuid;
begin
  insert into goals (household_id, name, target_amount) values ('d1000000-0000-0000-0000-000000000001', 'Our goal', 5000) returning id into ours;
  select count(*) into n from goals;
  if (n <> 1) is not false then raise exception 'goals FAILED: a member sees % goals, expected only their own 1', n; end if;
  begin
    insert into goals (household_id, name, target_amount) values ('d2000000-0000-0000-0000-000000000002', 'Planted', 1);
    raise exception 'goals FAILED: a member wrote into another household';
  exception when insufficient_privilege then null;
  end;
  begin
    update goals set household_id = 'd2000000-0000-0000-0000-000000000002' where id = ours;
    raise exception 'goals FAILED: a member moved a goal into another household';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;
  update goals set target_amount = 1 where id = 'f9000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'goals FAILED: a member edited another household''s goal'; end if;

  insert into goal_contributions (goal_id, amount, occurred_at) values (ours, 250, '2026-10-02');
  select count(*) into n from goal_contributions;
  if (n <> 1) is not false then raise exception 'goal_contributions FAILED: a member sees % contributions, expected only their own 1', n; end if;
  begin
    insert into goal_contributions (goal_id, amount, occurred_at) values ('f9000000-0000-0000-0000-000000000001', 1, '2026-10-02');
    raise exception 'goal_contributions FAILED: a member logged a contribution to another household''s goal';
  exception when insufficient_privilege then null;
  end;
  begin
    update goal_contributions set goal_id = 'f9000000-0000-0000-0000-000000000001' where goal_id = ours;
    raise exception 'goal_contributions FAILED: a member moved a contribution onto another household''s goal';
  exception when insufficient_privilege then null;
  end;
  delete from goal_contributions where id = 'f9000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'goal_contributions FAILED: a member deleted another household''s contribution'; end if;

  insert into goal_allocations (household_id, goal_id, account_id, share_pct) values ('d1000000-0000-0000-0000-000000000001', ours, 'f4000000-0000-0000-0000-000000000001', 40);
  select count(*) into n from goal_allocations;
  if (n <> 1) is not false then raise exception 'goal_allocations FAILED: a member sees % links, expected only their own 1', n; end if;
  begin
    -- Our goal, their account: refused by the policy or by the guard.
    insert into goal_allocations (household_id, goal_id, account_id, share_pct) values ('d1000000-0000-0000-0000-000000000001', ours, 'f4000000-0000-0000-0000-000000000002', 10);
    raise exception 'goal_allocations FAILED: a member linked another household''s account to a goal';
  exception when insufficient_privilege or check_violation or foreign_key_violation then null;
  end;
  begin
    -- The guard runs before the policy, and cannot see their goal either.
    insert into goal_allocations (household_id, goal_id, account_id, share_pct) values ('d2000000-0000-0000-0000-000000000002', 'f9000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000002', 10);
    raise exception 'goal_allocations FAILED: a member wrote a link into another household';
  exception when insufficient_privilege or check_violation then null;
  end;
  update goal_allocations set share_pct = 100 where id = 'f9000000-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'goal_allocations FAILED: a member edited another household''s link'; end if;

  insert into debts (household_id, name, balance, apr_pct, minimum_payment) values ('d1000000-0000-0000-0000-000000000001', 'Our card', 2000, 30, 100);
  select count(*) into n from debts;
  if (n <> 1) is not false then raise exception 'debts FAILED: a member sees % debts, expected only their own 1', n; end if;
  begin
    insert into debts (household_id, name, balance, apr_pct, minimum_payment) values ('d2000000-0000-0000-0000-000000000002', 'Planted', 1, 1, 1);
    raise exception 'debts FAILED: a member wrote into another household';
  exception when insufficient_privilege then null;
  end;
  begin
    update debts set household_id = 'd2000000-0000-0000-0000-000000000002' where name = 'Our card';
    raise exception 'debts FAILED: a member moved a debt into another household';
  exception when insufficient_privilege then null;
  end;
  update debts set apr_pct = 1 where id = 'f9000000-0000-0000-0000-000000000004';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'debts FAILED: a member edited another household''s debt'; end if;
  delete from debts where id = 'f9000000-0000-0000-0000-000000000004';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'debts FAILED: a member deleted another household''s debt'; end if;

  insert into planning_assumptions (household_id, debt_extra_payment) values ('d1000000-0000-0000-0000-000000000001', 500);
  select count(*) into n from planning_assumptions;
  if (n <> 1) is not false then raise exception 'planning_assumptions FAILED: a member sees % rows, expected only their own 1', n; end if;
  begin
    -- The drawer's save is an upsert: on their household's row it must not
    -- become an update of it.
    insert into planning_assumptions (household_id, debt_extra_payment) values ('d2000000-0000-0000-0000-000000000002', 0)
    on conflict (household_id) do update set debt_extra_payment = excluded.debt_extra_payment;
    raise exception 'planning_assumptions FAILED: a member wrote another household''s assumptions';
  exception when insufficient_privilege then null;
  end;
  update planning_assumptions set debt_extra_payment = 0 where household_id = 'd2000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'planning_assumptions FAILED: a member edited another household''s assumptions'; end if;

  insert into budgets (household_id, category_id, year, month, amount) values ('d1000000-0000-0000-0000-000000000001', 'f9000000-0000-0000-0000-000000000006', 2026, 10, 2000);
  select count(*) into n from budgets;
  if (n <> 1) is not false then raise exception 'budgets FAILED: a member sees % budgets, expected only their own 1', n; end if;
  begin
    insert into budgets (household_id, category_id, year, month, amount) values ('d2000000-0000-0000-0000-000000000002', 'f9000000-0000-0000-0000-000000000005', 2026, 11, 1);
    raise exception 'budgets FAILED: a member wrote into another household';
  exception when insufficient_privilege then null;
  end;
  update budgets set amount = 1 where id = 'f9000000-0000-0000-0000-000000000007';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'budgets FAILED: a member edited another household''s budget'; end if;

  delete from goals where id = ours;
  delete from debts where name = 'Our card';
  delete from planning_assumptions where household_id = 'd1000000-0000-0000-0000-000000000001';
  delete from budgets where household_id = 'd1000000-0000-0000-0000-000000000001';
  raise notice 'planning tables ok: goals, contributions, links, debts, assumptions and budgets are own household only';
end $$;

-- Household notes: the plan in words is as private as the figures.
do $$
declare n int;
begin
  insert into household_notes (household_id, title, body) values ('d1000000-0000-0000-0000-000000000001', 'Our plan', 'Rent is shared');
  select count(*) into n from household_notes;
  if (n <> 1) is not false then raise exception 'household_notes FAILED: a member sees % notes, expected only their own 1', n; end if;
  begin
    insert into household_notes (household_id, title) values ('d2000000-0000-0000-0000-000000000002', 'Planted');
    raise exception 'household_notes FAILED: a member wrote into another household';
  exception
    when insufficient_privilege then null;
  end;
  begin
    update household_notes set household_id = 'd2000000-0000-0000-0000-000000000002' where title = 'Our plan';
    raise exception 'household_notes FAILED: a member moved a note into another household';
  exception
    when insufficient_privilege then null;
  end;
  update household_notes set body = 'x' where id = 'f3000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'household_notes FAILED: a member edited another household''s note'; end if;
  delete from household_notes where title = 'Our plan';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'household_notes FAILED: a member could not delete their own note'; end if;
  raise notice 'household_notes ok: own household only, in every direction';
end $$;

-- Balance history: a member reads their own household's, and a change they
-- make in the app is recorded as theirs. Nobody writes or edits the history
-- through the API; the trigger is its only writer.
do $$
declare n int; e record;
begin
  select count(*) into n from account_balance_events;
  if (n <> 1) is not false then raise exception 'balance history FAILED: a member sees % events, expected their household''s 1', n; end if;

  update accounts set balance = 150 where id = 'f4000000-0000-0000-0000-000000000001';
  select * into e from account_balance_events where account_id = 'f4000000-0000-0000-0000-000000000001' order by id desc limit 1;
  if (e.source <> 'app' or e.member_id is distinct from 'e1000000-0000-0000-0000-00000000000b'
     or e.old_balance <> 100 or e.new_balance <> 150) is not false then
    raise exception 'balance history FAILED: a member''s change was recorded as %', row_to_json(e);
  end if;

  begin
    insert into account_balance_events (household_id, account_id, new_balance, source)
    values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 1, 'app');
    raise exception 'balance history FAILED: a member wrote a history row';
  exception
    when insufficient_privilege then null;
  end;
  update account_balance_events set new_balance = 1;
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'balance history FAILED: a member edited % history rows', n; end if;
  delete from account_balance_events;
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'balance history FAILED: a member deleted % history rows', n; end if;
  raise notice 'balance history ok: own household only, read-only, and a member''s change is theirs';
end $$;

-- Bot proposals: a member sees their household's, and only the bot decides
-- one. apply_bot_proposal() is not callable from the API at all.
do $$
declare n int;
begin
  select count(*) into n from bot_proposals;
  if (n <> 1) is not false then raise exception 'bot proposals FAILED: a member sees % proposals, expected their household''s 1', n; end if;

  begin
    insert into bot_proposals (household_id, member_id, kind, payload, chat_id)
    values ('d1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000b', 'account_balances', '{"items": []}', 1);
    raise exception 'bot proposals FAILED: a member created a proposal';
  exception
    when insufficient_privilege then null;
  end;
  update bot_proposals set status = 'applied', decided_at = now();
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'bot proposals FAILED: a member decided % proposals', n; end if;

  begin
    perform apply_bot_proposal('f5000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000a');
    raise exception 'bot proposals FAILED: a member applied a proposal through the API';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'bot proposals ok: own household only, read-only, applied only by the bot';
end $$;

-- What the bot recorded (the revamp, phase 8d): only the bot reads it. A
-- member who could write a row could name the partner's approval in the app
-- as the bot's, for /undo to take back.
do $$
begin
  begin
    perform 1 from bot_recordings;
    raise exception 'bot recordings FAILED: a member read them';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into bot_recordings (household_id, intake_id, member_id, transaction_id)
    values ('d1000000-0000-0000-0000-000000000001', gen_random_uuid(), 'e1000000-0000-0000-0000-00000000000a', gen_random_uuid());
    raise exception 'bot recordings FAILED: a member wrote one';
  exception
    when insufficient_privilege then null;
  end;
  -- Without a grant on the notes, a member still deletes an expense the bot
  -- recorded: its note goes with it (the foreign key's cascade).
  delete from transactions where id = 'f8000000-0000-0000-0000-0000000000b1';
  if (exists (select 1 from transactions where id = 'f8000000-0000-0000-0000-0000000000b1')) is not false then
    raise exception 'bot recordings FAILED: a member could not delete an expense the bot recorded';
  end if;
  raise notice 'bot recordings ok: the bot''s alone';
end $$;

-- Card statements: a member sees and marks their own household's, never
-- another's, and cannot delete one. Only the bot reads merchant history
-- through merchant_category_counts().
do $$
declare n int;
begin
  select count(*) into n from statement_reconciliations;
  if (n <> 1) is not false then raise exception 'statements FAILED: a member sees % statements, expected their household''s 1', n; end if;

  update statement_reconciliations set status = 'confirmed', closed_at = now(), closed_by_member_id = 'e1000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'statements FAILED: a member marked % of their statements done, expected 1', n; end if;
  update statement_reconciliations set status = 'confirmed', closed_at = now() where id = 'f6000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'statements FAILED: a member marked another household''s statement done'; end if;

  insert into statement_reconciliations (household_id, account_id, statement_date, period_start, status, closed_at)
  values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', '2026-08-28', '2026-07-29', 'confirmed', now());
  begin
    insert into statement_reconciliations (household_id, account_id, statement_date, period_start)
    values ('d2000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', '2026-08-28', '2026-07-29');
    raise exception 'statements FAILED: a member recorded a statement in another household';
  exception
    when insufficient_privilege then null;
  end;

  -- SHR-414: where the bot asked about a statement is the bot's alone to
  -- write. When a statement is settled, the bot edits each message listed,
  -- so a planted entry would have it overwrite some other message.
  begin
    insert into statement_reconciliations (household_id, account_id, statement_date, period_start, asked_prompts)
    values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', '2026-10-28', '2026-09-29',
            '[{"chat_id": 1, "message_id": 1, "member_id": "e1000000-0000-0000-0000-00000000000b"}]');
    raise exception 'statements FAILED: a member recorded a statement with questions already asked';
  exception
    when insufficient_privilege then null;
  end;
  begin
    update statement_reconciliations
      set asked_prompts = '[{"chat_id": 1, "message_id": 1, "member_id": "e1000000-0000-0000-0000-00000000000b"}]'
      where id = 'f6000000-0000-0000-0000-000000000001';
    raise exception 'statements FAILED: a member changed where the bot asked about a statement';
  exception
    when insufficient_privilege then null;
  end;

  delete from statement_reconciliations;
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'statements FAILED: a member deleted % statements', n; end if;

  begin
    perform merchant_category_counts('d1000000-0000-0000-0000-000000000001');
    raise exception 'statements FAILED: a member read merchant history through the bot''s function';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'statements ok: own household only, marked done by a member, never deleted; merchant history is the bot''s';
end $$;

-- Backup records: a member reads and adds their own household's, as
-- themselves whatever they send, and can neither change nor remove one.
do $$
declare n int; who uuid;
begin
  select count(*) into n from backup_records;
  if (n <> 1) is not false then raise exception 'backups FAILED: a member sees % backup records, expected their household''s 1', n; end if;

  insert into backup_records (id, household_id, kind, result, done_on, recorded_by)
  values ('f7000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001', 'restore_drill', 'passed', '2026-10-01', 'e1000000-0000-0000-0000-00000000000a');
  select recorded_by into who from backup_records where id = 'f7000000-0000-0000-0000-000000000003';
  if (who is distinct from 'e1000000-0000-0000-0000-00000000000b') is not false then
    raise exception 'backups FAILED: a record was attributed to % rather than the member who made it', who;
  end if;

  begin
    insert into backup_records (household_id, kind, result, done_on) values ('d2000000-0000-0000-0000-000000000002', 'export', 'passed', '2026-10-01');
    raise exception 'backups FAILED: a member recorded a backup for another household';
  exception
    when insufficient_privilege then null;
  end;

  update backup_records set result = 'failed';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'backups FAILED: a member changed % backup records', n; end if;
  delete from backup_records;
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'backups FAILED: a member deleted % backup records', n; end if;
  raise notice 'backups ok: own household only, recorded as the caller, never changed or removed';
end $$;

-- Transfers: a member records, edits, unlinks and deletes their own
-- household's, and can neither see nor touch another household's.
do $$
declare
  n int;
  made jsonb;
  theirs uuid;
  their_tx uuid;
  who uuid;
begin
  select count(*) into n from transaction_links;
  if (n <> 0) is not false then raise exception 'transfers FAILED: a member sees % of another household''s transfer links', n; end if;
  select id, from_transaction_id into theirs, their_tx from transaction_links limit 1;

  made := record_transfer('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000003', 120, '2026-10-02');
  select count(*) into n from transaction_links;
  if (n <> 1) is not false then raise exception 'transfers FAILED: a member''s own transfer is not visible to them'; end if;
  select created_by into who from transaction_links where id = (made ->> 'link_id')::uuid;
  if (who is distinct from 'e1000000-0000-0000-0000-00000000000b') is not false then
    raise exception 'transfers FAILED: the link was attributed to % rather than the member who made it', who;
  end if;
  perform update_transfer((made ->> 'link_id')::uuid, 130, '2026-10-02');
  perform unlink_transfer((made ->> 'link_id')::uuid);
  perform link_transfer((made ->> 'from_transaction_id')::uuid, (made ->> 'to_transaction_id')::uuid);

  begin
    perform record_transfer('d2000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000002', 'f4000000-0000-0000-0000-000000000004', 10, '2026-10-02');
    raise exception 'transfers FAILED: a member recorded a transfer in another household';
  exception when insufficient_privilege then null;
  end;
  begin
    perform record_transfer('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000002', 10, '2026-10-02');
    raise exception 'transfers FAILED: a member moved money to another household''s account';
  exception when insufficient_privilege then null;
  end;
  -- A transfer named with another household's transfer id (SHR-431) finds
  -- nothing to rewrite, and its link can't take that id.
  begin
    perform record_transfer('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000003', 10, '2026-10-02',
                            p_transfer_id => 'fa000000-0000-0000-0000-000000000002');
    raise exception 'transfers FAILED: a member''s transfer took another household''s transfer id';
  exception when unique_violation then null;
  end;
  begin
    insert into transaction_links (household_id, kind, from_transaction_id, to_transaction_id)
    values ('d2000000-0000-0000-0000-000000000002', 'transfer', (made ->> 'from_transaction_id')::uuid, (made ->> 'to_transaction_id')::uuid);
    raise exception 'transfers FAILED: a member wrote a link into another household';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  select id into theirs from transaction_links where household_id = 'd2000000-0000-0000-0000-000000000002';
  if (theirs is not null) is not false then raise exception 'transfers FAILED: another household''s link was readable'; end if;

  select id into theirs from transaction_links where from_transaction_id = (made ->> 'from_transaction_id')::uuid;
  perform delete_transfer(theirs);
  select count(*) into n from transactions where id in ((made ->> 'from_transaction_id')::uuid, (made ->> 'to_transaction_id')::uuid);
  if (n <> 0) is not false then raise exception 'transfers FAILED: deleting a transfer left % of its sides', n; end if;
  raise notice 'transfers ok: own household only; record, edit, unlink, link and delete as a member';
end $$;

-- Splits: a member splits their own household's transactions, and can't see,
-- write or use another household's lines or categories.
do $$
declare
  n int;
  ours uuid;
  cat_a uuid;
  cat_b uuid;
  their_cat uuid;
begin
  select count(*) into n from transaction_splits;
  if (n <> 0) is not false then raise exception 'splits FAILED: a member sees % of another household''s split lines', n; end if;

  insert into categories (household_id, name, kind) values ('d1000000-0000-0000-0000-000000000001', 'Our split A', 'expense') returning id into cat_a;
  insert into categories (household_id, name, kind) values ('d1000000-0000-0000-0000-000000000001', 'Our split B', 'expense') returning id into cat_b;
  insert into transactions (household_id, account_id, amount, kind, occurred_at, is_shared)
  values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', -90, 'expense', '2026-10-03', true)
  returning id into ours;

  perform split_transaction(ours, jsonb_build_array(jsonb_build_object('category_id', cat_a, 'amount', 60), jsonb_build_object('category_id', cat_b, 'amount', 30)));
  select count(*) into n from transaction_splits where transaction_id = ours;
  if (n <> 2) is not false then raise exception 'splits FAILED: a member could not split their own transaction'; end if;

  select id into their_cat from categories where household_id = 'd2000000-0000-0000-0000-000000000002' limit 1;
  if (their_cat is not null) is not false then raise exception 'splits FAILED: another household''s category was readable'; end if;
  begin
    perform split_transaction(ours, jsonb_build_array(jsonb_build_object('category_id', cat_a, 'amount', 60), jsonb_build_object('category_id', 'c9000000-0000-0000-0000-000000000009', 'amount', 30)));
    raise exception 'splits FAILED: a line was filed under a category outside the household';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into transaction_splits (household_id, transaction_id, category_id, amount)
    values ('d2000000-0000-0000-0000-000000000002', ours, cat_a, -1);
    raise exception 'splits FAILED: a member wrote a line into another household';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  perform unsplit_transaction(ours, cat_a);
  delete from transactions where id = ours;
  delete from categories where id in (cat_a, cat_b);
  raise notice 'splits ok: own household only; split and unsplit as a member';
end $$;

-- Refund links: a member links a refund to their own household's purchase,
-- and can neither link to another household's nor see its links.
do $$
declare
  n int;
  purchase uuid;
  refund uuid;
  made jsonb;
begin
  insert into transactions (household_id, account_id, amount, kind, occurred_at, is_shared)
  values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', -80, 'expense', '2026-10-03', true)
  returning id into purchase;
  insert into transactions (household_id, account_id, amount, kind, occurred_at, is_shared)
  values ('d1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 30, 'refund', '2026-10-05', true)
  returning id into refund;

  made := link_refund(purchase, refund);
  select count(*) into n from transaction_links where kind = 'refund';
  if (n <> 1) is not false then raise exception 'refund links FAILED: a member could not link their own refund'; end if;
  perform unlink_refund((made ->> 'link_id')::uuid);

  begin
    perform link_refund('f8000000-0000-0000-0000-000000000002', refund);
    raise exception 'refund links FAILED: a refund was linked to another household''s purchase';
  exception when no_data_found then null;
  end;
  begin
    insert into transaction_links (household_id, kind, from_transaction_id, to_transaction_id)
    values ('d2000000-0000-0000-0000-000000000002', 'refund', 'f8000000-0000-0000-0000-000000000002', refund);
    raise exception 'refund links FAILED: a member wrote a refund link into another household';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  delete from transactions where id in (purchase, refund);
  raise notice 'refund links ok: own household only; link and unlink as a member';
end $$;

-- Exchange-rate history (SHR-321): the same market rates for everyone
-- signed in, written only by the price refresh.
do $$
declare n int;
begin
  select count(*) into n from fx_rate_history;
  if (n <> 1) is not false then raise exception 'fx history FAILED: a member sees % rows, expected the 1 on record', n; end if;
  begin
    insert into fx_rate_history (base, quote, day, rate, source) values ('AED', 'INR', '2026-01-01', 1, 'test');
    raise exception 'fx history FAILED: a member wrote an exchange rate';
  exception when insufficient_privilege then null;
  end;
  raise notice 'fx history ok: readable by members (% rows), written by nobody but the service role', n;
end $$;

-- QA §8: a member cannot promote themselves.
do $$
begin
  begin
    update household_members set role = 'owner' where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'QA-§8 FAILED: a member promoted themselves to owner';
  exception
    when insufficient_privilege then
      raise notice 'QA-§8 ok: self-promotion refused';
  end;
end $$;

-- QA §8: a member cannot move themselves into another household. The UPDATE
-- policy alone would allow this -- `user_id = auth.uid()` is just as true in
-- the destination -- so only the guard trigger stops it.
do $$
begin
  begin
    update household_members set household_id = 'd2000000-0000-0000-0000-000000000002'
    where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'QA-§8 FAILED: a member moved themselves into another household';
  exception
    when insufficient_privilege then
      raise notice 'QA-§8 ok: self-transfer into another household refused';
  end;
end $$;

-- QA §8: a member cannot touch anyone else's row. These are not errors --
-- RLS makes the rows invisible to the write, so the statements simply affect
-- nothing, which is why they have to be asserted by row count.
do $$
declare n int;
begin
  with x as (update household_members set role = 'member'
             where id = 'e1000000-0000-0000-0000-00000000000a' returning 1)
  select count(*) into n from x;
  if (n <> 0) is not false then raise exception 'QA-§8 FAILED: a member demoted the owner'; end if;

  with x as (delete from household_members
             where id = 'e1000000-0000-0000-0000-00000000000a' returning 1)
  select count(*) into n from x;
  if (n <> 0) is not false then raise exception 'QA-§8 FAILED: a member deleted the owner'; end if;

  with x as (update household_members set display_name = 'hijacked'
             where id = 'e1000000-0000-0000-0000-00000000000c' returning 1)
  select count(*) into n from x;
  if (n <> 0) is not false then raise exception 'QA-§8 FAILED: a member edited a placeholder member'; end if;

  raise notice 'QA-§8 ok: a member cannot demote, delete or edit anyone else';
end $$;

-- QA §8: but a member can still correct their own name. A policy that refused
-- this would pass every test above and be a regression.
do $$
declare n int;
begin
  update household_members set display_name = 'Renamed by self'
  where id = 'e1000000-0000-0000-0000-00000000000b';
  select count(*) into n from household_members
  where id = 'e1000000-0000-0000-0000-00000000000b' and display_name = 'Renamed by self';
  if (n <> 1) is not false then raise exception 'QA-§8 FAILED: a member could not rename themselves'; end if;
  raise notice 'QA-§8 ok: a member can still edit their own row';
end $$;

-- QA pass 3 P1: the same escalation, taken through INSERT instead of UPDATE.
-- Every one of these was ALLOWED before 20260913153028, and the first two were
-- reproduced against production as a real `authenticated` role.
do $$
declare n int;
begin
  -- Leave, then come back as an owner. guard_household_member_role() is a
  -- BEFORE UPDATE trigger and never sees this; only the INSERT policy can
  -- refuse it. The delete is real, so this runs in its own subtransaction --
  -- catching the exception below rolls the delete back along with it.
  begin
    delete from household_members where id = 'e1000000-0000-0000-0000-00000000000b';
    insert into household_members (id, household_id, display_name, role, user_id)
    values ('e1000000-0000-0000-0000-00000000000b', 'd1000000-0000-0000-0000-000000000001',
            'Escalated', 'owner', '0b000000-0000-0000-0000-00000000000b');
    raise exception 'QA-P1 FAILED: a member left and rejoined as an owner';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into n from household_members
  where id = 'e1000000-0000-0000-0000-00000000000b' and role = 'member';
  if (n <> 1) is not false then raise exception 'QA-P1 FAILED: the delete/re-insert attempt did not roll back cleanly'; end if;

  -- Walk into a household they were never in, as its owner. This one is a
  -- cross-tenant read, not merely a wrong role: the roster row is what makes
  -- every other table's policy return that household's rows.
  begin
    insert into household_members (household_id, display_name, role, user_id)
    values ('d2000000-0000-0000-0000-000000000002', 'Intruder', 'owner',
            '0b000000-0000-0000-0000-00000000000b');
    raise exception 'QA-P1 FAILED: a signed-in user self-joined another household';
  exception
    when insufficient_privilege then null;
  end;

  -- And a member may not add anyone at all, placeholder included.
  begin
    insert into household_members (household_id, display_name, role, user_id)
    values ('d1000000-0000-0000-0000-000000000001', 'Added by a member', 'member', null);
    raise exception 'QA-P1 FAILED: a member added a roster row';
  exception
    when insufficient_privilege then null;
  end;

  if (exists (select 1 from household_members
             where household_id = 'd2000000-0000-0000-0000-000000000002'
               and user_id = '0b000000-0000-0000-0000-00000000000b')) is not false then
    raise exception 'QA-P1 FAILED: an intruder row survived';
  end if;
  raise notice 'QA-P1 ok: INSERT cannot mint an owner, join a household, or add a member';
end $$;

-- A member who sets the rupee rate re-values every rupee account in the
-- household, the owner's included. The re-valuation runs as them: it needs
-- members to be able to update every account in their household, and to
-- execute household_today(), which the account trigger calls.
do $$
declare aed numeric;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared, owner_member_id)
  values ('f1000000-0000-0000-0000-0000000000c1', 'd1000000-0000-0000-0000-000000000001', 'Owner rupee account', 'savings', 'INR', 50000, false, 'e1000000-0000-0000-0000-00000000000a');
  update households set inr_per_aed = 20 where id = 'd1000000-0000-0000-0000-000000000001';
  select balance_aed into aed from accounts where id = 'f1000000-0000-0000-0000-0000000000c1';
  if (aed is distinct from 2500) is not false then
    raise exception 'rupee rate FAILED: a member''s new rate left the owner''s rupee account at %', aed;
  end if;
  raise notice 'rupee rate ok: a member''s new rate re-values every rupee account in the household';
end $$;

-- ------------------------------------------------------------------- owner
set request.jwt.claim.sub = '0a000000-0000-0000-0000-00000000000a';

-- QA pass 3 P1: the owner-gated policy must still allow the only roster insert
-- the app actually performs -- Settings adding a placeholder member -- and must
-- not let an owner of one household reach into another.
do $$
declare n int;
begin
  insert into household_members (id, household_id, display_name, role, user_id)
  values ('e1000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001',
          'Added by owner', 'member', null);
  select count(*) into n from household_members where id = 'e1000000-0000-0000-0000-00000000000d';
  if (n <> 1) is not false then raise exception 'QA-P1 FAILED: an owner could not add a placeholder member'; end if;

  begin
    insert into household_members (household_id, display_name, role, user_id)
    values ('d2000000-0000-0000-0000-000000000002', 'Reaching across', 'owner', null);
    raise exception 'QA-P1 FAILED: an owner added a member to a household they do not own';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'QA-P1 ok: an owner adds members to their own household only';
end $$;

-- SHR-414: a member added from the app comes in unlinked. A Telegram account
-- is tied to a member only by redeeming a code, so an owner cannot add a row
-- with any link field already filled in.
do $$
begin
  begin
    insert into household_members (household_id, display_name, role, telegram_user_id)
    values ('d1000000-0000-0000-0000-000000000001', 'Pre-linked', 'member', 777001);
    raise exception 'SHR-414 FAILED: an owner added a member with a Telegram account already linked';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into household_members (household_id, display_name, role, telegram_link_code, telegram_link_code_expires_at)
    values ('d1000000-0000-0000-0000-000000000001', 'Pre-coded', 'member', 'planted-code', now() + interval '1 hour');
    raise exception 'SHR-414 FAILED: an owner added a member with a link code already set';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into household_members (household_id, display_name, role, telegram_link_code_expires_at)
    values ('d1000000-0000-0000-0000-000000000001', 'Pre-dated', 'member', now() + interval '1 hour');
    raise exception 'SHR-414 FAILED: an owner added a member with a link code expiry already set';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'SHR-414 ok: a member added from the app comes in unlinked';
end $$;

do $$
declare n int;
begin
  update household_members set display_name = 'Renamed by owner'
  where id = 'e1000000-0000-0000-0000-00000000000c';
  select count(*) into n from household_members
  where id = 'e1000000-0000-0000-0000-00000000000c' and display_name = 'Renamed by owner';
  if (n <> 1) is not false then raise exception 'QA-§8 FAILED: an owner could not edit a placeholder member'; end if;

  update household_members set role = 'owner' where id = 'e1000000-0000-0000-0000-00000000000b';
  select count(*) into n from household_members
  where household_id = 'd1000000-0000-0000-0000-000000000001' and role = 'owner';
  if (n <> 2) is not false then raise exception 'QA-§8 FAILED: an owner could not promote a member'; end if;

  -- Stepping down is allowed while somebody else still has the keys.
  update household_members set role = 'member' where id = 'e1000000-0000-0000-0000-00000000000a';
  raise notice 'QA-§8 ok: an owner manages the roster and may step down while another owner remains';
end $$;

-- --------------------------------------------------- the last-owner invariant
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';

do $$
declare n int;
begin
  begin
    update household_members set role = 'member' where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'QA-§8 FAILED: the last owner demoted themselves';
  exception
    when check_violation then null;
  end;

  begin
    delete from household_members where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'QA-§8 FAILED: the last owner deleted themselves';
  exception
    when check_violation then null;
  end;

  -- One statement demoting every row at once: a per-row BEFORE trigger would
  -- judge each against a half-changed roster and let this through.
  begin
    update household_members set role = 'member'
    where household_id = 'd1000000-0000-0000-0000-000000000001';
    raise exception 'QA-§8 FAILED: every owner was demoted in a single statement';
  exception
    when check_violation then null;
  end;

  select count(*) into n from household_members
  where household_id = 'd1000000-0000-0000-0000-000000000001' and role = 'owner';
  if (n <> 1) is not false then raise exception 'QA-§8 FAILED: the household ended with % owners, expected 1', n; end if;
  raise notice 'QA-§8 ok: the last owner cannot be demoted, deleted, or demoted en masse';
end $$;

-- ------------------------------------------- an owner who can actually sign in
--
-- QA #3, reproduced exactly as reported: the real owner promotes the
-- placeholder member (user_id null), then demotes themselves. Both writes used
-- to succeed, leaving owner_rows = 1 and zero owners able to sign in --
-- is_household_owner() false for everybody, and a roster nobody can ever
-- repair. The last-owner trigger could not see it, because it counts the label
-- and the label was still there.
--
-- Signed in as the household's only owner. e1...000b was demoted in the block
-- above, so 000b is the owner now.
do $$
declare n int;
begin
  begin
    update household_members set role = 'owner'
    where id = 'e1000000-0000-0000-0000-00000000000c';
    raise exception 'QA-#3 FAILED: a placeholder with no login was made an owner';
  exception
    when check_violation then null;
  end;

  -- The step the promotion was for. It must still be refused, and for the
  -- original reason: there is still only one owner.
  begin
    update household_members set role = 'member'
    where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'QA-#3 FAILED: the last owner stepped down after a failed promotion';
  exception
    when check_violation then null;
  end;

  select count(*) into n from household_members
  where household_id = 'd1000000-0000-0000-0000-000000000001'
    and role = 'owner' and user_id is not null;
  if (n <> 1) is not false then
    raise exception 'QA-#3 FAILED: the household has % owners who can sign in, expected 1', n;
  end if;

  -- And the thing this must not have broken: promoting someone who DOES have a
  -- login still works, and only then can the current owner step down.
  update household_members set role = 'owner'
  where id = 'e1000000-0000-0000-0000-00000000000a';
  update household_members set role = 'member'
  where id = 'e1000000-0000-0000-0000-00000000000b';

  select count(*) into n from household_members
  where household_id = 'd1000000-0000-0000-0000-000000000001'
    and role = 'owner' and user_id is not null;
  if (n <> 1) is not false then
    raise exception 'QA-#3 FAILED: handing over ownership left % signed-in owners, expected 1', n;
  end if;
  raise notice 'QA-#3 ok: a placeholder cannot be made owner, and handover between logins still works';
end $$;

-- QA §7 seen from the API side: the tenant-qualified keys hold for a signed-in
-- user too, not only for the superuser the constraint tests use.
do $$
declare their_account uuid;
begin
  reset role;
  insert into accounts (id, household_id, name, type)
  values ('f2000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000002', 'Their account', 'checking')
  returning id into their_account;
  set local role authenticated;

  begin
    insert into transactions (household_id, account_id, amount, occurred_at)
    values ('d1000000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-00000000000a', -10, '2026-09-01');
    raise exception 'QA-§7 FAILED: a signed-in user referenced another household''s account';
  exception
    when foreign_key_violation then
      raise notice 'QA-§7 ok: tenant-qualified keys hold for a signed-in user as well';
  end;
end $$;

-- QA pass 3 P1: bootstrap. Closing the self-join clause removed the only route
-- by which a household could be created, and create_household() replaced it
-- -- for the first sign-in on an empty database only (one household per
-- Rokda; that path is proven at the top of this file). Here, with households
-- already in place, a signed-in stranger has no way in at all.
reset role;
insert into auth.users (id, email) values
  ('0c000000-0000-0000-0000-00000000000c', 'newcomer@example.test');

set role authenticated;
set request.jwt.claim.sub = '0c000000-0000-0000-0000-00000000000c';

do $$
begin
  -- A stranger still cannot let themselves into an existing household. This is
  -- the property the old bootstrap clause traded away to get bootstrap.
  begin
    insert into household_members (household_id, display_name, role, user_id)
    values ('d1000000-0000-0000-0000-000000000001', 'Stranger', 'owner',
            '0c000000-0000-0000-0000-00000000000c');
    raise exception 'QA-P1 FAILED: a stranger self-joined an existing household';
  exception
    when insufficient_privilege then null;
  end;

  -- Nor build a tenancy by hand out of a raw household row.
  begin
    insert into households (id, name)
    values ('d3000000-0000-0000-0000-000000000003', 'Handmade');
    raise exception 'QA-P1 FAILED: a household was created outside create_household()';
  exception
    when insufficient_privilege then null;
  end;

  -- Nor found a household of their own beside this one.
  begin
    perform create_household('Newcomer household', 'Newcomer');
    raise exception 'QA-P1 FAILED: a stranger founded a second household';
  exception
    when insufficient_privilege then null;
  end;

  if (is_household_member('d1000000-0000-0000-0000-000000000001')) is not false then
    raise exception 'QA-P1 FAILED: a refused stranger became a member of an existing household';
  end if;

  raise notice 'QA-P1 ok: a stranger can neither join a household nor found another';
end $$;

-- QA §10: the internal helpers are no longer reachable as RPCs. The point of
-- doing this here, after every invariant above has already been proven against
-- the same database, is that the invariants are proven WITH the grants revoked
-- -- a trigger keeps firing without EXECUTE, and these tests are the evidence.
do $$
begin
  begin
    perform household_members_keep_an_owner();
    raise exception 'QA-§10 FAILED: a SECURITY DEFINER trigger helper was callable directly';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform guard_household_member_role();
    raise exception 'QA-§10 FAILED: the role guard was callable directly';
  exception
    when insufficient_privilege then null;
  end;

  -- The membership helper must stay callable by a signed-in user: the RLS
  -- policies that use it (private.is_household_member) are evaluated as the
  -- caller, and a function body reaches it by name through the public
  -- wrapper. Revoking either from authenticated would take them down.
  perform is_household_member('d1000000-0000-0000-0000-000000000001');
  perform private.is_household_member('d1000000-0000-0000-0000-000000000001');
  raise notice 'QA-§10 ok: trigger helpers are not RPCs; the membership helper still is';
end $$;

-- The membership helpers now live in private (private_membership_helpers).
-- Every test above already ran through them, because a policy follows its
-- function by OID; this states it outright, as a signed-in member: the
-- policies still show exactly one household, the definer functions answer for
-- the caller, the public wrappers agree with them, and the role guard -- which
-- calls is_household_owner() by name -- still refuses self-promotion.
-- e1...000b handed ownership back to e1...000a in the QA #3 block above, so
-- 000b is a plain member here.
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare n int;
begin
  select count(*) into n from households;
  if (n <> 1) is not false then raise exception 'helpers FAILED: a member sees % households, expected their own 1', n; end if;

  select count(*) into n from household_members where household_id = 'd2000000-0000-0000-0000-000000000002';
  if (n <> 0) is not false then raise exception 'helpers FAILED: a member sees % rows of another household''s roster', n; end if;

  if (not private.is_household_member('d1000000-0000-0000-0000-000000000001')
     or private.is_household_member('d2000000-0000-0000-0000-000000000002')
     or private.is_household_owner('d1000000-0000-0000-0000-000000000001')) is not false then
    raise exception 'helpers FAILED: the private helpers answer wrongly for a plain member';
  end if;

  if (is_household_member('d1000000-0000-0000-0000-000000000001')
       is distinct from private.is_household_member('d1000000-0000-0000-0000-000000000001')
     or is_household_owner('d1000000-0000-0000-0000-000000000001')
       is distinct from private.is_household_owner('d1000000-0000-0000-0000-000000000001')) is not false then
    raise exception 'helpers FAILED: the public wrappers disagree with the functions they wrap';
  end if;

  begin
    update household_members set role = 'owner' where id = 'e1000000-0000-0000-0000-00000000000b';
    raise exception 'helpers FAILED: the role guard let a member promote themselves';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'helpers ok: policies, the private helpers, their wrappers and the role guard agree';
end $$;

-- The owner's side of the same: the wrapper and the function behind it both
-- say yes, and generate_telegram_link_code() -- the other function that calls
-- a helper by name -- still issues a code for their own household's member and
-- refuses one for another household's. Settings calls it as an RPC; on the
-- hosted project authenticated holds EXECUTE on it through Supabase's default
-- privileges, which a bare PostgreSQL does not have, so the grant is made here
-- the way the platform makes it (and rolled back with the rest).
reset role;
grant execute on function generate_telegram_link_code(uuid) to authenticated;
set role authenticated;
set request.jwt.claim.sub = '0a000000-0000-0000-0000-00000000000a';
do $$
declare code text;
begin
  if (not (is_household_owner('d1000000-0000-0000-0000-000000000001')
          and private.is_household_owner('d1000000-0000-0000-0000-000000000001'))) is not false then
    raise exception 'helpers FAILED: the owner is not an owner through the helpers';
  end if;
  code := generate_telegram_link_code('e1000000-0000-0000-0000-00000000000a');
  if (code is null or length(code) <> 32) is not false then
    raise exception 'helpers FAILED: generate_telegram_link_code() did not issue a code (%)', code;
  end if;
  begin
    perform generate_telegram_link_code('e2000000-0000-0000-0000-00000000000a');
    raise exception 'helpers FAILED: a link code was issued for another household''s member';
  exception
    when insufficient_privilege then null;
  end;
  -- An owner links another member too: a partner with no login of their own
  -- is linked to Telegram this way.
  code := generate_telegram_link_code('e1000000-0000-0000-0000-00000000000b');
  if (code is null) is not false then
    raise exception 'link code FAILED: an owner could not issue a code for another member';
  end if;
  raise notice 'helpers ok: the owner check and the link code still resolve the helpers by name';
end $$;

-- A member who is not an owner links their own Telegram only (SHR-314):
-- a code for the owner would let them talk to the bot as the owner.
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare code text;
begin
  code := generate_telegram_link_code('e1000000-0000-0000-0000-00000000000b');
  if (code is null or length(code) <> 32) is not false then
    raise exception 'link code FAILED: a member could not issue a code for themselves (%)', code;
  end if;
  begin
    perform generate_telegram_link_code('e1000000-0000-0000-0000-00000000000a');
    raise exception 'link code FAILED: a member issued a link code for the owner';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'link code ok: a member links only themselves; an owner links anyone in the household';
end $$;

-- The roster is readable by every member, so it never holds a live code,
-- only the code's SHA-256: a member who reads the owner's row cannot send
-- the owner's code to the bot.
set request.jwt.claim.sub = '0a000000-0000-0000-0000-00000000000a';
do $$
begin
  perform set_config('rokda.test_owner_code', generate_telegram_link_code('e1000000-0000-0000-0000-00000000000a'), false);
end $$;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare code text := current_setting('rokda.test_owner_code'); stored text;
begin
  select telegram_link_code into stored from household_members where id = 'e1000000-0000-0000-0000-00000000000a';
  if (stored is null or stored = code or stored <> encode(sha256(convert_to(code, 'UTF8')), 'hex')) is not false then
    raise exception 'link code FAILED: another member read % for the owner''s code %', stored, code;
  end if;
  raise notice 'link code ok: the roster holds only the code''s digest';
end $$;

reset role;
set role anon;
do $$
begin
  begin
    perform is_household_member('d1000000-0000-0000-0000-000000000001');
    raise exception 'QA-§10 FAILED: anon could still execute is_household_member()';
  exception
    when insufficient_privilege then null;
  end;
  -- Nor the definer function behind it, which anon cannot even name: it has
  -- no USAGE on private.
  begin
    perform private.is_household_member('d1000000-0000-0000-0000-000000000001');
    raise exception 'helpers FAILED: anon could execute private.is_household_member()';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'QA-§10 ok: anon cannot execute the membership helper, in public or in private';
end $$;
reset role;

-- The scheduler secret runs either nightly job; nobody calling the API as a
-- visitor or a signed-in member may read it.
set role anon;
do $$
begin
  begin
    perform get_scheduler_secret();
    raise exception 'scheduler secret FAILED: anon could read the scheduler secret';
  exception
    when insufficient_privilege then null;
  end;
end $$;
reset role;
set role authenticated;
do $$
begin
  begin
    perform get_scheduler_secret();
    raise exception 'scheduler secret FAILED: a signed-in member could read the scheduler secret';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'scheduler secret ok: neither anon nor a signed-in member can read it';
end $$;
reset role;

-- Two-step sign-in (SHR-312): a password-only (aal1) session reads and
-- writes nothing of the household, whether or not the member has added an
-- authenticator yet, and a session that has passed its code (aal2) reads and
-- writes as before (QA re-review, 17 October: a member with no authenticator
-- used to be let through at aal1).
reset role;
insert into auth.mfa_factors (user_id, status) values ('0b000000-0000-0000-0000-00000000000b', 'verified');
set role authenticated;
set request.jwt.claim.role = 'authenticated';
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
set request.jwt.claim.aal = 'aal1';
do $$
declare n int;
begin
  select count(*) into n from household_members;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a password-only session read % roster rows', n; end if;
  select count(*) into n from accounts;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a password-only session read % accounts', n; end if;
  select count(*) into n from household_notes;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a password-only session read % notes', n; end if;
  begin
    insert into household_notes (household_id, title) values ('d1000000-0000-0000-0000-000000000001', 'Written without a code');
    raise exception 'two-step FAILED: a password-only session wrote a note';
  exception
    when insufficient_privilege then null;
  end;
  update accounts set name = 'Renamed without a code';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a password-only session renamed % accounts', n; end if;
  -- Their own roster row too: "edit yourself" waits for the code as well.
  update household_members set display_name = 'Renamed without a code' where user_id = '0b000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a password-only session renamed its own roster row'; end if;

  perform set_config('request.jwt.claim.aal', 'aal2', true);
  select count(*) into n from accounts;
  if (n = 0) is not false then raise exception 'two-step FAILED: a session that passed its code read no accounts'; end if;
  insert into household_notes (household_id, title) values ('d1000000-0000-0000-0000-000000000001', 'Written with a code');
  raise notice 'two-step ok: a member with an authenticator needs a code for every read and write';
end $$;
set request.jwt.claim.aal = 'aal1';
set request.jwt.claim.sub = '0a000000-0000-0000-0000-00000000000a';
do $$
declare n int;
begin
  -- No authenticator added yet: still nothing on a password alone. Adding one
  -- goes through Supabase Auth, which reads no household table.
  select count(*) into n from accounts;
  if (n <> 0) is not false then raise exception 'two-step FAILED: a member with no authenticator yet read % accounts on a password alone', n; end if;
  raise notice 'two-step ok: a member with no authenticator yet reads nothing on a password alone';
end $$;
set request.jwt.claim.aal = 'aal2';
reset role;

-- Only an owner removes a member (QA re-review, 17 October). Removing a
-- member takes their name off everything recorded as theirs, so a member who
-- is not an owner can't remove themselves, even with their code.
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare n int;
begin
  delete from household_members where id = 'e1000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if (n <> 0) is not false then raise exception 'owner removal FAILED: a member who is not an owner removed themselves'; end if;
  update household_members set display_name = 'Member' where id = 'e1000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if (n <> 1) is not false then raise exception 'owner removal FAILED: a member could not rename themselves with their code'; end if;
  raise notice 'owner removal ok: a member renames themselves but only an owner removes anyone';
end $$;
reset role;

-- Share trades (SHR-367): members read their household's trades and no one
-- else's; nobody writes a trade directly, only through the trade functions.
reset role;
insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed) values
  ('fb000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Our share', 'us_equity', 'USD', 10, 100, 0),
  ('fb000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their share', 'us_equity', 'USD', 10, 100, 0);
insert into holding_trades (id, household_id, holding_id, kind, trade_date, units, price, source) values
  ('fb100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'fb000000-0000-0000-0000-000000000001', 'opening', '2026-10-01', 10, 100, 'opening'),
  ('fb100000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'fb000000-0000-0000-0000-000000000002', 'opening', '2026-10-01', 10, 100, 'opening');
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare n int;
begin
  select count(*) into n from holding_trades;
  if (n <> 1) is not false then raise exception 'trades RLS FAILED: a member sees % trades, expected their household''s 1', n; end if;
  begin
    insert into holding_trades (household_id, holding_id, kind, trade_date, units, price, source)
    values ('d1000000-0000-0000-0000-000000000001', 'fb000000-0000-0000-0000-000000000001', 'split', '2026-10-02', 2, null, 'app');
    raise exception 'trades RLS FAILED: a member inserted a trade directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update holding_trades set units = 99 where id = 'fb100000-0000-0000-0000-000000000001';
    raise exception 'trades RLS FAILED: a member edited a trade directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from holding_trades where id = 'fb100000-0000-0000-0000-000000000001';
    raise exception 'trades RLS FAILED: a member deleted a trade directly';
  exception when insufficient_privilege then null;
  end;
  raise notice 'trades RLS ok: a member reads only their household''s trades and writes none directly';
end $$;
reset role;

-- Recording a trade as a signed-in member: on their household's holding it
-- works; on another household's it is refused; signed out, it can't be called.
reset role;
select set_config('rokda.trade_replay', 'on', true);
update holdings set trades_version = 1 where id in ('fb000000-0000-0000-0000-000000000001', 'fb000000-0000-0000-0000-000000000002');
select set_config('rokda.trade_replay', '', true);
insert into accounts (id, household_id, name, type, currency, balance, is_shared) values
  ('fb200000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Our broker funds', 'broker_funds', 'USD', 1000, true),
  ('fb200000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their broker funds', 'broker_funds', 'USD', 1000, true);
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare r jsonb;
begin
  r := record_trade('fb000000-0000-0000-0000-000000000001', 'buy', '2026-10-02', 1, 100, 0,
    p_funds_account_id => 'fb200000-0000-0000-0000-000000000001');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'trade functions FAILED: a member could not record on their own holding: %', r; end if;
  r := record_trade('fb000000-0000-0000-0000-000000000002', 'buy', '2026-10-02', 1, 100, 0,
    p_funds_account_id => 'fb200000-0000-0000-0000-000000000002');
  if (r ->> 'error' is distinct from 'holding_not_found') is not false then raise exception 'trade functions FAILED: another household''s holding gave %', r; end if;
  -- Another household's trade answers as a missing one (SHR-425).
  r := fix_trade('fb100000-0000-0000-0000-000000000002', '2026-10-02', 1, 100, 0, 0, null, null, false, null, null);
  if (r ->> 'error' is distinct from 'trade_not_found') is not false then raise exception 'trade functions FAILED: fixing another household''s trade gave %', r; end if;
  r := delete_trade('fb100000-0000-0000-0000-000000000002', null);
  if (r ->> 'error' is distinct from 'trade_not_found') is not false then raise exception 'trade functions FAILED: deleting another household''s trade gave %', r; end if;
  -- Only the bot marks a trade as the bot's, or ties it to a bot proposal
  -- (M5): a member's own call is an app trade.
  r := record_trade('fb000000-0000-0000-0000-000000000001', 'buy', '2026-10-02', 1, 100, 0,
    p_funds_account_id => 'fb200000-0000-0000-0000-000000000001', p_source => 'bot');
  if (r ->> 'error' is distinct from 'not_allowed') is not false then raise exception 'trade functions FAILED: a member marked a trade as the bot''s: %', r; end if;
  r := record_trade('fb000000-0000-0000-0000-000000000001', 'buy', '2026-10-02', 1, 100, 0,
    p_funds_account_id => 'fb200000-0000-0000-0000-000000000001', p_proposal_id => gen_random_uuid());
  if (r ->> 'error' is distinct from 'not_allowed') is not false then raise exception 'trade functions FAILED: a member tied a trade to a proposal: %', r; end if;
  raise notice 'trade functions ok: a member records on their household''s holding and no one else''s';
end $$;
-- The bot-trade functions (SHR-370): a member works only in their own
-- household, and only the bot marks a new holding's buy as the bot's.
do $$
declare r jsonb;
begin
  r := preview_new_holding_trade(jsonb_build_object('owner_member_id', 'e2000000-0000-0000-0000-00000000000a', 'name', 'XYZ',
    'asset_class', 'us_equity', 'currency', 'USD'), '2026-10-02', 1, 10, p_funds_account_id => 'fb200000-0000-0000-0000-000000000002');
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'bot trades FAILED: previewing in another household gave %', r; end if;
  r := record_new_holding_trade(jsonb_build_object('owner_member_id', 'e2000000-0000-0000-0000-00000000000a', 'name', 'XYZ',
    'asset_class', 'us_equity', 'currency', 'USD'), '2026-10-02', 1, 10, p_funds_account_id => 'fb200000-0000-0000-0000-000000000002');
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'bot trades FAILED: recording in another household gave %', r; end if;
  r := preview_delete_trade('fb100000-0000-0000-0000-000000000002');
  if (r ->> 'error' is distinct from 'trade_not_found') is not false then raise exception 'bot trades FAILED: previewing another household''s undo gave %', r; end if;
  r := record_new_holding_trade(jsonb_build_object('owner_member_id', 'e1000000-0000-0000-0000-00000000000b', 'name', 'XYZ',
    'asset_class', 'us_equity', 'currency', 'USD'), '2026-10-02', 1, 10, p_funds_account_id => 'fb200000-0000-0000-0000-000000000001',
    p_source => 'bot');
  if (r ->> 'error' is distinct from 'not_allowed') is not false then raise exception 'bot trades FAILED: a member marked a new holding''s buy as the bot''s: %', r; end if;
  if (exists (select 1 from holdings where name = 'XYZ')) is not false then raise exception 'bot trades FAILED: a refused buy left a holding'; end if;
  raise notice 'bot trades ok: a member previews and records only in their household, and never as the bot';
end $$;
set role anon;
do $$
begin
  begin
    perform record_trade('fb000000-0000-0000-0000-000000000001', 'buy', '2026-10-02', 1, 100, 0);
    raise exception 'trade functions FAILED: a signed-out caller recorded a trade';
  exception when insufficient_privilege then null;
  end;
  begin
    perform preview_new_holding_trade('{}'::jsonb, '2026-10-02', 1, 10);
    raise exception 'bot trades FAILED: a signed-out caller previewed a new holding';
  exception when insufficient_privilege then null;
  end;
  begin
    perform record_new_holding_trade('{}'::jsonb, '2026-10-02', 1, 10);
    raise exception 'bot trades FAILED: a signed-out caller recorded a new holding';
  exception when insufficient_privilege then null;
  end;
  begin
    perform preview_delete_trade('fb100000-0000-0000-0000-000000000001');
    raise exception 'bot trades FAILED: a signed-out caller previewed an undo';
  exception when insufficient_privilege then null;
  end;
  raise notice 'trade functions ok: signed out, the trade functions cannot be called';
end $$;
reset role;

-- Dividends (SHR-366): the feed's reference data is readable by a member for
-- the shares their household holds (SHR-425);
-- a household's dividends and one-off answers only by its own; the feed's
-- bookkeeping by nobody signed in. Nobody writes any of it directly.
reset role;
insert into dividend_events (id, symbol, ex_date, amount, source_amount, currency, source, first_seen_at, last_seen_at) values
  ('fd000000-0000-0000-0000-000000000001', 'ABC', '2026-10-10', 0.5, 0.5, 'USD', 'alphavantage', now(), now()),
  ('fd000000-0000-0000-0000-000000000009', 'THEIRS', '2026-10-10', 0.5, 0.5, 'USD', 'alphavantage', now(), now());
insert into dividend_splits (symbol, effective_date, ratio, source, first_seen_at, last_seen_at) values
  ('ABC', '2026-06-10', 2, 'alphavantage', now(), now()),
  ('THEIRS', '2026-06-10', 2, 'alphavantage', now(), now());
insert into dividend_feed_state (symbol, provider, kind, last_attempt_at, last_success_at) values
  ('ABC', 'alphavantage', 'dividends', now(), now());
insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol) values
  ('fd200000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Our payer', 'us_equity', 'USD', 10, 100, 0, 'ABC'),
  ('fd200000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their payer', 'us_equity', 'USD', 10, 100, 0, 'THEIRS');
-- Our row lands in our broker fund, so the household-deletion case below also
-- proves a household with dividends can still be deleted.
insert into holding_dividends (id, household_id, holding_id, event_id, ex_date, currency, units, units_basis, per_share, tax_pct,
  expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id) values
  ('fd100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'fd200000-0000-0000-0000-000000000001', 'fd000000-0000-0000-0000-000000000001',
   '2026-10-10', 'USD', 10, 'trades', 0.5, 30, 5, 1.5, 0, 3.5, 'earned', 'feed', 'fb200000-0000-0000-0000-000000000001'),
  ('fd100000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'fd200000-0000-0000-0000-000000000002', 'fd000000-0000-0000-0000-000000000001',
   '2026-10-10', 'USD', 10, 'trades', 0.5, 30, 5, 1.5, 0, 3.5, 'earned', 'feed', null);
insert into dividend_special_parts (household_id, event_id, special_per_share) values
  ('d1000000-0000-0000-0000-000000000001', 'fd000000-0000-0000-0000-000000000001', 0.1),
  ('d2000000-0000-0000-0000-000000000002', 'fd000000-0000-0000-0000-000000000001', 0.2);
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare n int;
begin
  select count(*) into n from dividend_events;
  if (n <> 1) is not false then raise exception 'dividends RLS FAILED: a member sees % dividend events, expected their share''s 1', n; end if;
  select count(*) into n from dividend_splits;
  if (n <> 1) is not false then raise exception 'dividends RLS FAILED: a member sees % splits, expected their share''s 1', n; end if;
  select count(*) into n from holding_dividends;
  if (n <> 1) is not false then raise exception 'dividends RLS FAILED: a member sees % dividends, expected their household''s 1', n; end if;
  select count(*) into n from dividend_special_parts;
  if (n <> 1) is not false then raise exception 'dividends RLS FAILED: a member sees % one-off answers, expected their household''s 1', n; end if;
  begin
    select count(*) into n from dividend_feed_state;
    if (n <> 0) is not false then raise exception 'dividends RLS FAILED: a member reads the feed''s bookkeeping'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into dividend_events (symbol, ex_date, amount, source_amount, currency, source) values ('XYZ', '2026-10-01', 1, 1, 'USD', 'yahoo');
    raise exception 'dividends RLS FAILED: a member inserted a dividend event';
  exception when insufficient_privilege then null;
  end;
  begin
    update dividend_splits set ratio = 3;
    raise exception 'dividends RLS FAILED: a member edited a split';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from dividend_feed_state;
    raise exception 'dividends RLS FAILED: a member deleted the feed''s bookkeeping';
  exception when insufficient_privilege then null;
  end;
  begin
    update holding_dividends set units = 99 where id = 'fd100000-0000-0000-0000-000000000001';
    raise exception 'dividends RLS FAILED: a member edited a dividend directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into dividend_special_parts (household_id, event_id, special_per_share)
    values ('d1000000-0000-0000-0000-000000000001', 'fd000000-0000-0000-0000-000000000001', 0);
    raise exception 'dividends RLS FAILED: a member wrote a one-off answer directly';
  exception when insufficient_privilege then null;
  end;
  raise notice 'dividends RLS ok: reference data for all members, a household''s dividends for its own, no direct writes';
end $$;
reset role;

-- Dividend receipts (SHR-366, PR 2): a member checks and saves their own
-- household's dividend, not another's, and the movement is the app's; signed
-- out, neither function can be called.
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare p jsonb; r jsonb;
begin
  p := preview_dividend('fd100000-0000-0000-0000-000000000001', '{"action": "record", "credited_on": "2026-10-20"}');
  if ((p ->> 'ok')::boolean is not true) is not false then raise exception 'dividend receipts RLS FAILED: a member could not preview their own: %', p; end if;
  r := save_dividend('fd100000-0000-0000-0000-000000000001', '{"action": "record", "credited_on": "2026-10-20"}', (p ->> 'version')::int, p -> 'confirmations');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'dividend receipts RLS FAILED: a member could not save their own: %', r; end if;
  p := preview_dividend('fd100000-0000-0000-0000-000000000002', '{"action": "record"}');
  if (p ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'dividend receipts RLS FAILED: another household''s dividend gave %', p; end if;
  r := save_dividend('fd100000-0000-0000-0000-000000000002', '{"action": "record"}', 1, '{}'::jsonb);
  if (r ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'dividend receipts RLS FAILED: saving another household''s gave %', r; end if;
  -- Adding to another household's holding, whether or not the call also
  -- names one of our own dividends, is refused before anything is read.
  p := preview_dividend('fd100000-0000-0000-0000-000000000001',
    '{"action": "add", "holding_id": "fd200000-0000-0000-0000-000000000002", "ex_date": "2026-09-01", "units": 1000, "per_share": 5}');
  if ((p ->> 'ok')::boolean is not false) is not false then raise exception 'dividend receipts RLS FAILED: an add to another household''s holding, named with our dividend, previewed: %', p; end if;
  r := save_dividend('fd100000-0000-0000-0000-000000000001',
    '{"action": "add", "holding_id": "fd200000-0000-0000-0000-000000000002", "ex_date": "2026-09-01", "units": 1000, "per_share": 5}', 0, '{}'::jsonb);
  if ((r ->> 'ok')::boolean is not false) is not false then raise exception 'dividend receipts RLS FAILED: an add to another household''s holding, named with our dividend, saved: %', r; end if;
  p := preview_dividend(null, '{"action": "add", "holding_id": "fd200000-0000-0000-0000-000000000002", "ex_date": "2026-09-01", "units": 1000, "per_share": 5}');
  if (p ->> 'error' is distinct from 'holding_not_found') is not false then raise exception 'dividend receipts RLS FAILED: an add to another household''s holding previewed: %', p; end if;
  r := save_dividend(null, '{"action": "add", "holding_id": "fd200000-0000-0000-0000-000000000002", "ex_date": "2026-09-01", "units": 1000, "per_share": 5}', 0, '{}'::jsonb);
  if (r ->> 'error' is distinct from 'holding_not_found') is not false then raise exception 'dividend receipts RLS FAILED: an add to another household''s holding saved: %', r; end if;
end $$;
reset role;
do $$
begin
  if ((select source from account_balance_events where account_id = 'fb200000-0000-0000-0000-000000000001' order by id desc limit 1) <> 'app') is not false then
    raise exception 'dividend receipts RLS FAILED: a member''s receipt was not recorded as the app''s';
  end if;
  if ((select count(*) from holding_dividends where holding_id = 'fd200000-0000-0000-0000-000000000002') <> 1) is not false then
    raise exception 'dividend receipts RLS FAILED: a dividend was added to another household''s holding';
  end if;
end $$;
set role anon;
do $$
begin
  begin
    perform preview_dividend('fd100000-0000-0000-0000-000000000001', '{"action": "record"}');
    raise exception 'dividend receipts RLS FAILED: signed out, a preview ran';
  exception when insufficient_privilege then null;
  end;
  begin
    perform save_dividend('fd100000-0000-0000-0000-000000000001', '{"action": "record"}', 1, '{}'::jsonb);
    raise exception 'dividend receipts RLS FAILED: signed out, a save ran';
  exception when insufficient_privilege then null;
  end;
  raise notice 'dividend receipts RLS ok: members check and save their own household''s dividends only';
end $$;
reset role;

-- Review and one-off answers: a member keeps, links and answers for their own
-- household's dividends only.
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare r jsonb;
begin
  r := keep_dividend('fd100000-0000-0000-0000-000000000001', (select version from holding_dividends where id = 'fd100000-0000-0000-0000-000000000001'));
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'dividend review RLS FAILED: a member could not keep their own: %', r; end if;
  r := keep_dividend('fd100000-0000-0000-0000-000000000002', 1);
  if (r ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'dividend review RLS FAILED: keeping another household''s gave %', r; end if;
  r := link_dividend('fd100000-0000-0000-0000-000000000002', 'fd000000-0000-0000-0000-000000000001', 1);
  if (r ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'dividend review RLS FAILED: linking another household''s gave %', r; end if;
  r := set_special_part('fd000000-0000-0000-0000-000000000001', 0.3);
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'dividend review RLS FAILED: a member could not answer for their own: %', r; end if;
  raise notice 'dividend review RLS ok: members keep, link and answer for their own household only';
end $$;
reset role;
-- "Not ours" (SHR-483): for a member's own holding only, and not signed out.
insert into dividend_events (id, symbol, ex_date, amount, source_amount, currency, source, nse_amount, first_seen_at, last_seen_at) values
  ('fd000000-0000-0000-0000-000000000005', 'THEIRS', '2026-10-11', 0.5, 0.5, 'USD', 'nse', 0.5, now(), now());
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare r jsonb;
begin
  r := skip_missed_dividend('fd200000-0000-0000-0000-000000000002', 'fd000000-0000-0000-0000-000000000005');
  if (not (r ->> 'error' = 'holding_not_found')) is not false then raise exception 'missed dividends RLS FAILED: skipping on another household''s holding gave %', r; end if;
  -- Ours gets past the household check, and is refused for having no history.
  r := skip_missed_dividend('fd200000-0000-0000-0000-000000000001', 'fd000000-0000-0000-0000-000000000001');
  if (not (r ->> 'error' = 'bad_input')) is not false then raise exception 'missed dividends RLS FAILED: our own holding gave %', r; end if;
end $$;
reset role;
set role anon;
do $$
begin
  begin
    perform skip_missed_dividend('fd200000-0000-0000-0000-000000000001', 'fd000000-0000-0000-0000-000000000001');
    raise exception 'missed dividends RLS FAILED: signed out, a skip ran';
  exception when insufficient_privilege then null;
  end;
  raise notice 'missed dividends RLS ok: a member answers for their own household''s holdings only';
end $$;
reset role;
delete from dividend_events where id = 'fd000000-0000-0000-0000-000000000005';
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
begin
  begin
    perform mark_dividends_asked(array['fd100000-0000-0000-0000-000000000001'::uuid]);
    raise exception 'dividend asking RLS FAILED: a member marked a dividend asked';
  exception when insufficient_privilege then null;
  end;
  raise notice 'dividend asking RLS ok: only the bot marks what it asked';
end $$;
reset role;
-- The feed's freshness (SHR-366, PR 3): a member reads it for the shares
-- their own household follows, never another's, and never the feed's raw
-- error, which can quote a provider's request URL; signed out, not at all.
update holdings set price_symbol = 'ABC' where id = 'fd200000-0000-0000-0000-000000000001';
update holdings set price_symbol = 'XYZ' where id = 'fd200000-0000-0000-0000-000000000002';
insert into dividend_feed_state (symbol, provider, kind, last_attempt_at, last_success_at, last_error) values
  ('XYZ', 'alphavantage', 'dividends', now(), now(), 'not for members');
update dividend_feed_state set last_error = 'not for members' where symbol = 'ABC';
-- An Indian share is checked on Yahoo and on NSE (SHR-478): both are its
-- household's to see, and what NSE lists is nobody's to write.
insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol, price_provider) values
  ('fd200000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001', 'Our Indian payer', 'india_equity', 'INR', 10, 100, 0, 'OURS.NS', 'yahoo'),
  ('fd200000-0000-0000-0000-000000000004', 'd2000000-0000-0000-0000-000000000002', 'Their Indian payer', 'india_equity', 'INR', 10, 100, 0, 'THEIRS.NS', 'yahoo');
insert into dividend_feed_state (symbol, provider, kind, last_attempt_at, last_success_at) values
  ('OURS.NS', 'yahoo', 'dividends', now(), now()), ('OURS.NS', 'nse', 'dividends', now(), now()), ('THEIRS.NS', 'nse', 'dividends', now(), now());
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
begin
  if ((select count(*) from dividend_feed_status() where symbol = 'ABC') <> 1) is not false then
    raise exception 'dividend freshness RLS FAILED: a member could not read their own share''s feed state';
  end if;
  if (not ((select array_agg(provider order by provider) from dividend_feed_status() where symbol = 'OURS.NS') = array['nse', 'yahoo'])) is not false then
    raise exception 'dividend freshness RLS FAILED: a member could not read both checks of their Indian share';
  end if;
  begin
    perform record_nse_actions('OURS.NS', '{"ok": true, "dividends": [], "splits": []}');
    raise exception 'dividend freshness RLS FAILED: a member recorded an answer of NSE''s';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from dividend_split_listings;
    raise exception 'dividend freshness RLS FAILED: a member read each source''s own splits';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into dividend_split_listings (symbol, source, effective_date, ratio, last_seen_at) values ('OURS.NS', 'nse', '2026-10-01', 5, now());
    raise exception 'dividend freshness RLS FAILED: a member wrote a source''s split';
  exception when insufficient_privilege then null;
  end;
  if (exists (select 1 from dividend_feed_status() where symbol in ('XYZ', 'THEIRS.NS'))) is not false then
    raise exception 'dividend freshness RLS FAILED: a member read another household''s share';
  end if;
  if (exists (select 1 from dividend_feed_status() s where to_jsonb(s) ? 'last_error')) is not false then
    raise exception 'dividend freshness RLS FAILED: the feed''s raw error reached a member';
  end if;
end $$;
reset role;
set role anon;
do $$
begin
  begin
    perform dividend_feed_status();
    raise exception 'dividend freshness RLS FAILED: signed out, the feed state was read';
  exception when insufficient_privilege then null;
  end;
  raise notice 'dividend freshness RLS ok: members read their own shares'' feed state, without its errors';
end $$;
reset role;

-- Dividend tax years (SHR-366): a household's returns, what happened to them
-- and the department's statements are read by its own members only, and
-- written by nobody directly. The household deletion below proves a household
-- with tax records can still be deleted.
reset role;
insert into tax_returns (id, household_id, member_id, financial_year, revision, filed_on) values
  ('fe100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000b', 2025, 1, '2026-07-20'),
  ('fe100000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-00000000000a', 2025, 1, '2026-07-20');
insert into tax_return_events (household_id, return_id, revision, kind, happened_on, refund_determined, refund_interest) values
  ('d1000000-0000-0000-0000-000000000001', 'fe100000-0000-0000-0000-000000000001', 1, 'processed', '2026-09-01', 1000, 0),
  ('d2000000-0000-0000-0000-000000000002', 'fe100000-0000-0000-0000-000000000002', 1, 'processed', '2026-09-01', 1000, 0);
insert into tax_statements (id, household_id, member_id, financial_year, source, as_of) values
  ('fe200000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000b', 2025, '26as', '2026-06-15'),
  ('fe200000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-00000000000a', 2025, '26as', '2026-06-15');
insert into tax_statement_lines (household_id, statement_id, symbol, payer, gross, tds) values
  ('d1000000-0000-0000-0000-000000000001', 'fe200000-0000-0000-0000-000000000001', null, 'ABC Limited', 1000, 208),
  ('d2000000-0000-0000-0000-000000000002', 'fe200000-0000-0000-0000-000000000002', null, 'ABC Limited', 1000, 208);
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
begin
  if ((select count(*) from tax_returns) <> 1 or (select count(*) from tax_return_events) <> 1
     or (select count(*) from tax_statements) <> 1 or (select count(*) from tax_statement_lines) <> 1) is not false then
    raise exception 'tax years RLS FAILED: a member does not see exactly their household''s rows';
  end if;
  begin
    insert into tax_returns (household_id, member_id, financial_year)
    values ('d1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000b', 2024);
    raise exception 'tax years RLS FAILED: a member inserted a return directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update tax_statement_lines set tds = 0;
    raise exception 'tax years RLS FAILED: a member edited a statement line directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from tax_return_events;
    raise exception 'tax years RLS FAILED: a member deleted an event directly';
  exception when insufficient_privilege then null;
  end;
  raise notice 'tax years RLS ok: a household''s tax records for its own members, no direct writes';
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
begin
  begin
    perform import_tax_statement('e1000000-0000-0000-0000-00000000000b', 2025, '26as', '2026-06-15', '[]', 1);
    raise exception 'tax years RLS FAILED: a signed-in member imported a statement';
  exception when insufficient_privilege then null;
  end;
  raise notice 'tax import RLS ok: only the service role imports statements';
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare r jsonb;
begin
  r := save_tax_return('e1000000-0000-0000-0000-00000000000b', 2024, '{"claim_basis": "treaty", "claim_rate_pct": 10}', 0);
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'tax returns RLS FAILED: a member could not save their own: %', r; end if;
  r := save_tax_return('e1000000-0000-0000-0000-00000000000a', 2024, '{"claim_basis": "treaty", "claim_rate_pct": 10}', 0);
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'tax returns RLS FAILED: a member could not save their partner''s: %', r; end if;
  r := save_tax_return('e2000000-0000-0000-0000-00000000000a', 2024, '{"claim_basis": "treaty", "claim_rate_pct": 10}', 0);
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'tax returns RLS FAILED: another household''s member gave %', r; end if;
  r := save_tax_return_event('e1000000-0000-0000-0000-00000000000b', 2025, '{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": 1000}');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'tax returns RLS FAILED: a member could not record a refund: %', r; end if;
end $$;
reset role;
set role anon;
do $$
begin
  begin
    perform save_tax_return('e1000000-0000-0000-0000-00000000000b', 2024, '{}', 1);
    raise exception 'tax returns RLS FAILED: signed out, a return was saved';
  exception when insufficient_privilege then null;
  end;
  raise notice 'tax returns RLS ok: members save their household''s returns, nobody else''s';
end $$;
reset role;
insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol) values
  ('fe300000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Our Indian payer', 'india_equity', 'INR', 10, 100, 0, 'OURS.NS'),
  ('fe300000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000002', 'Their Indian payer', 'india_equity', 'INR', 10, 100, 0, 'THEIRS.NS');
insert into holding_dividends (id, household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
  expected_gross, expected_tax, expected_fees, expected_net, received_gross, received_tax, received_fees, received_net,
  status, evidence, credited_on, source)
select ('fe400000-0000-0000-0000-00000000000' || n)::uuid, hh::uuid, h::uuid, '2026-03-25', 'INR', 10, 'trades', 100, 20.8,
  1000, 208, 0, 792, 1000, 208, 0, 792, 'received', 'intimation', '2026-04-10', 'import'
from (values (1, 'd1000000-0000-0000-0000-000000000001', 'fe300000-0000-0000-0000-000000000001'),
             (2, 'd2000000-0000-0000-0000-000000000002', 'fe300000-0000-0000-0000-000000000002')) v(n, hh, h);
set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
declare r jsonb;
begin
  r := set_dividend_tax_year('fe400000-0000-0000-0000-000000000001', 2025, 'declared', 1);
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'dividend tax year RLS FAILED: a member could not set their own: %', r; end if;
  r := set_dividend_tax_year('fe400000-0000-0000-0000-000000000002', 2025, 'declared', 1);
  if (r ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'dividend tax year RLS FAILED: another household''s gave %', r; end if;
  raise notice 'dividend tax year RLS ok: a member sets their own household''s, nobody else''s';
end $$;
reset role;

-- A PPF account is re-valued by the account trigger, which runs as whoever
-- writes the row, so every writer needs private.ppf_value (SHR-416): a member
-- saving a passbook, the daily job touching it, and the price feed moving the
-- rupee rate, which re-values every rupee account. Its value is set stale
-- with triggers off first, so each write has to work it out again.
reset role;
insert into accounts (id, household_id, name, type, currency, balance, is_shared, scheme, principal, interest_rate_pct, balance_as_of)
values ('e1000000-0000-0000-0000-0000000000f1', 'd1000000-0000-0000-0000-000000000001', 'PPF', 'investment', 'INR', 0, true, 'ppf', 100000, 12, now() - interval '400 days');
create function pg_temp.expected_ppf() returns numeric language sql as $$
  select v.balance from accounts a, private.ppf_value(a.id, a.principal, (a.balance_as_of at time zone 'Asia/Dubai')::date, a.interest_rate_pct, household_today(), a.maturity_date) v
  where a.id = 'e1000000-0000-0000-0000-0000000000f1';
$$;
create procedure pg_temp.stale_ppf() language plpgsql as $$
begin
  set local session_replication_role = replica;
  update accounts set balance = 1 where id = 'e1000000-0000-0000-0000-0000000000f1';
  set local session_replication_role = origin;
end;
$$;
call pg_temp.stale_ppf();

set role authenticated;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
update accounts set principal = 120000, balance_as_of = now() - interval '200 days' where id = 'e1000000-0000-0000-0000-0000000000f1';
reset role;
do $$
begin
  if ((select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1') <> pg_temp.expected_ppf()) is not false then
    raise exception 'ppf writers FAILED: a member''s passbook left the balance at %', (select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1');
  end if;
end $$;
call pg_temp.stale_ppf();

-- The daily job's touch (fd-accrual), as the service role, with no member
-- signed in: it reaches the row past row-level security, as on Supabase.
reset request.jwt.claim.sub;
set role service_role;
set request.jwt.claim.role = 'service_role';
update accounts set scheme = 'ppf' where id = 'e1000000-0000-0000-0000-0000000000f1';
reset role;
do $$
begin
  if ((select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1') <> pg_temp.expected_ppf()) is not false then
    raise exception 'ppf writers FAILED: the daily touch left the balance at %', (select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1');
  end if;
end $$;
call pg_temp.stale_ppf();

-- The price feed's new rupee rate (price-refresh), as the service role.
set role service_role;
update households set inr_per_aed = 22 where id = 'd1000000-0000-0000-0000-000000000001';
reset role;
reset request.jwt.claim.role;
set request.jwt.claim.sub = '0b000000-0000-0000-0000-00000000000b';
do $$
begin
  if ((select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1') <> pg_temp.expected_ppf()) is not false then
    raise exception 'ppf writers FAILED: a new rupee rate left the balance at %', (select balance from accounts where id = 'e1000000-0000-0000-0000-0000000000f1');
  end if;
  raise notice 'ppf writers ok: a member''s passbook, the daily touch and a new rupee rate each re-value a PPF account';
end $$;

-- SHR-434: the editors' one-write saves run as the member, so the policies
-- decide what they touch: another household's record or debt isn't found,
-- and nothing can be written into that household through them.
set role authenticated;
set request.jwt.claim.sub = '0a000000-0000-0000-0000-00000000000a';
do $$
declare ok boolean;
begin
  begin
    perform update_transaction('f8000000-0000-0000-0000-000000000002', '{"note": "planted"}');
    raise exception 'one write FAILED: a member edited another household''s record';
  exception when no_data_found then null;
  end;
  insert into transactions (id, household_id, account_id, amount, kind, occurred_at, is_shared) values
    ('f8000000-0000-0000-0000-000000000434', 'd1000000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', -5, 'expense', '2026-10-01', true);
  begin
    perform update_transaction('f8000000-0000-0000-0000-000000000434', '{"household_id": "d2000000-0000-0000-0000-000000000002", "account_id": "f4000000-0000-0000-0000-000000000002"}');
    raise exception 'one write FAILED: a member moved a record into another household';
  exception when insufficient_privilege then null;
  end;
  begin
    perform save_debt('f9000000-0000-0000-0000-000000000004', '{"household_id": "d1000000-0000-0000-0000-000000000001", "name": "Taken", "note": "", "balance": 1, "apr_pct": 1, "minimum_payment": 1, "is_shared": true, "original_amount": null, "owner_member_id": null, "account_id": null, "payment_category_id": null}');
    raise exception 'one write FAILED: a member edited another household''s debt';
  exception when no_data_found then null;
  end;
  begin
    perform save_debt(null, '{"household_id": "d2000000-0000-0000-0000-000000000002", "name": "Planted", "note": "", "balance": 1, "apr_pct": 1, "minimum_payment": 1, "is_shared": true, "original_amount": null, "owner_member_id": null, "account_id": null, "payment_category_id": null}', p_new_account => true);
    raise exception 'one write FAILED: a member made a loan account in another household';
  exception when insufficient_privilege then null;
  end;
  ok := save_debt(null, '{"household_id": "d1000000-0000-0000-0000-000000000001", "name": "Our loan", "note": "", "balance": 900, "apr_pct": 4, "minimum_payment": 50, "is_shared": true, "original_amount": null, "owner_member_id": null, "account_id": null, "payment_category_id": null}', p_new_account => true);
  if (not ok or not exists (select 1 from debts d join accounts a on a.id = d.account_id where d.name = 'Our loan' and a.balance = 900)) is not false then
    raise exception 'one write FAILED: a member couldn''t add a debt with its loan account';
  end if;
  -- A new debt named as another household's debt or account (SHR-457) reaches neither.
  begin
    perform save_debt(null, '{"household_id": "d1000000-0000-0000-0000-000000000001", "name": "Taken", "note": "", "balance": 1, "apr_pct": 1, "minimum_payment": 1, "is_shared": true, "original_amount": null, "owner_member_id": null, "account_id": null, "payment_category_id": null}', p_new_debt_id => 'f9000000-0000-0000-0000-000000000004');
    raise exception 'one write FAILED: a new debt was written onto another household''s';
  exception when unique_violation then null;
  end;
  begin
    perform save_debt(null, '{"household_id": "d1000000-0000-0000-0000-000000000001", "name": "Taken", "note": "", "balance": 1, "apr_pct": 1, "minimum_payment": 1, "is_shared": true, "original_amount": null, "owner_member_id": null, "account_id": null, "payment_category_id": null}', p_new_account => true, p_new_debt_id => 'f4000000-0000-0000-0000-000000000002');
    raise exception 'one write FAILED: a new debt''s loan account was written onto another household''s account';
  exception when insufficient_privilege then null;
  end;
  raise notice 'one write ok: a member''s one-write saves stay in their household';
end $$;

-- A household can still be deleted outright: the cascade takes the roster with
-- it, and that is not "a household left without an owner".
reset role;
do $$
declare n int;
begin
  delete from households where id = 'd1000000-0000-0000-0000-000000000001';
  select count(*) into n from household_members where household_id = 'd1000000-0000-0000-0000-000000000001';
  if (n <> 0) is not false then raise exception 'QA-§8 FAILED: deleting a household left % roster rows', n; end if;
  raise notice 'QA-§8 ok: deleting a household still cascades its roster away';
end $$;

-- Nothing in public or private can be run signed out. Every function's
-- access is given by name to signed-in members or the service role;
-- approve_intake kept the access Postgres gives everyone by default, and
-- only its running as the caller, who can see no Inbox row, made that
-- harmless (found reading the Data API's settings, SHR-381).
do $$
declare open_to_anon text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into open_to_anon
  from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and has_function_privilege('anon', p.oid, 'execute')
    -- An extension's own functions (pgcrypto, in public on a bare Postgres).
    and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if (open_to_anon is not null) is not false then
    raise exception 'signed-out functions FAILED: anon can execute %', open_to_anon;
  end if;
  raise notice 'signed-out functions ok: anon can execute nothing in public or private';
end $$;

-- The nightly backup's login reads every record, past row-level security, and
-- can add a line to backup_records. It can change and remove nothing.
insert into households (id, name) values ('b0000000-0000-0000-0000-000000000001', 'Backed up');
set role rokda_backup;
do $$
declare n int; denied int := 0; tbl text; tried int := 0; act text;
begin
  select count(*) into n from households where id = 'b0000000-0000-0000-0000-000000000001';
  if (n <> 1) is not false then raise exception 'backup login FAILED: it cannot read past row-level security'; end if;
  perform 1 from auth.users limit 1;
  insert into backup_records (household_id, kind, result, done_on, note) values ('b0000000-0000-0000-0000-000000000001', 'export', 'passed', '2026-12-26', 'nightly');
  for tbl in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    foreach act in array array['delete from public.%I', 'truncate public.%I cascade'] loop
      tried := tried + 1;
      begin
        execute format(act, tbl);
      exception when insufficient_privilege then denied := denied + 1;
      end;
    end loop;
  end loop;
  if (tried <= 100 or denied <> tried) is not false then raise exception 'backup login FAILED: % of % deletes were refused', denied, tried; end if;
  begin
    update households set name = 'Changed' where id = 'b0000000-0000-0000-0000-000000000001';
    raise exception 'backup login FAILED: it changed a household';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into transactions (household_id) values ('b0000000-0000-0000-0000-000000000001');
    raise exception 'backup login FAILED: it added a transaction';
  exception when insufficient_privilege then null;
  end;
  begin
    update backup_records set result = 'failed';
    raise exception 'backup login FAILED: it changed a backup record';
  exception when insufficient_privilege then null;
  end;
  raise notice 'backup login ok: it reads everything, records a backup, and all % deletes were refused', tried;
end $$;
reset role;

-- Phones that forward bank messages. An owner adds one for anyone in the
-- household, a member for themselves; nobody reads a key back, writes the
-- table, or reaches another household's.
reset role;
insert into auth.users (id, email) values
  ('ca000000-0000-0000-0000-000000000001', 'capture-owner@example.test'),
  ('ca000000-0000-0000-0000-000000000002', 'capture-member@example.test'),
  ('ca000000-0000-0000-0000-000000000003', 'capture-stranger@example.test');
insert into households (id, name) values ('cb000000-0000-0000-0000-000000000001', 'Capture'), ('cb000000-0000-0000-0000-000000000002', 'Elsewhere');
insert into household_members (id, household_id, user_id, display_name, role) values
  ('cc000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001', 'Owner', 'owner'),
  ('cc000000-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000002', 'Member', 'member'),
  ('cc000000-0000-0000-0000-000000000003', 'cb000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-000000000003', 'Stranger', 'owner');
set role authenticated;
set request.jwt.claim.aal = 'aal2';
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000001';
do $$
declare v jsonb; n int;
begin
  v := add_capture_phone('cc000000-0000-0000-0000-000000000002', ' Pixel ');
  if (v ->> 'key' !~ '^[0-9a-f]{64}$') is not false then raise exception 'capture phones FAILED: the key is %', length(v ->> 'key'); end if;
  select count(*) into n from capture_phones where id = (v ->> 'id')::uuid and name = 'Pixel' and member_id = 'cc000000-0000-0000-0000-000000000002';
  if (n <> 1) is not false then raise exception 'capture phones FAILED: an owner cannot see the phone they added'; end if;
  begin
    perform key_digest from capture_phones;
    raise exception 'capture phones FAILED: a key''s digest can be read';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into capture_phones (household_id, member_id, name, key_digest) values ('cb000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', 'Own', 'x');
    raise exception 'capture phones FAILED: a phone was written directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from capture_phones;
    raise exception 'capture phones FAILED: phones were deleted directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from capture_receipts;
    raise exception 'capture phones FAILED: the receipts can be read';
  exception when insufficient_privilege then null;
  end;
  begin
    perform record_captured_sms((v ->> 'id')::uuid, 'x', now(), 'kept', null);
    raise exception 'capture phones FAILED: a member recorded a message';
  exception when insufficient_privilege then null;
  end;
  begin
    perform add_capture_phone('cc000000-0000-0000-0000-000000000003', 'Theirs');
    raise exception 'capture phones FAILED: a phone was added to another household';
  exception when insufficient_privilege then null;
  end;
end $$;
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000003';
do $$
declare n int;
begin
  select count(*) into n from capture_phones where household_id = 'cb000000-0000-0000-0000-000000000001';
  if (n <> 0) is not false then raise exception 'capture phones FAILED: another household sees % phones', n; end if;
end $$;
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000002';
do $$
declare v_phone uuid; v jsonb;
begin
  begin
    perform add_capture_phone('cc000000-0000-0000-0000-000000000001', 'Not mine');
    raise exception 'capture phones FAILED: a member added the owner''s phone';
  exception when insufficient_privilege then null;
  end;
  select id into v_phone from capture_phones where name = 'Pixel';
  perform remove_capture_phone(v_phone);
  if (exists (select 1 from capture_phones)) is not false then raise exception 'capture phones FAILED: a member could not remove their own phone'; end if;
  v := add_capture_phone('cc000000-0000-0000-0000-000000000002', 'Mine');
end $$;
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000003';
do $$
begin
  perform remove_capture_phone((select id from capture_phones limit 1));
  raise exception 'capture phones FAILED: removing no phone was accepted';
exception when no_data_found then null;
end $$;
set request.jwt.claim.aal = 'aal1';
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000001';
do $$
begin
  perform add_capture_phone('cc000000-0000-0000-0000-000000000001', 'Password only');
  raise exception 'capture phones FAILED: a password alone added a phone';
exception when insufficient_privilege then
  raise notice 'capture phones ok: added by an owner or for yourself, keys unreadable, nothing written directly';
end $$;
set request.jwt.claim.aal = 'aal2';
reset role;

-- Net worth by night: read by the household, written only by the job.
insert into net_worth_days (household_id, day, assets, liabilities) values ('cb000000-0000-0000-0000-000000000001', '2026-12-26', 100, 10);
set role authenticated;
set request.jwt.claim.aal = 'aal2';
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000002';
do $$
declare n int;
begin
  select count(*) into n from net_worth_days;
  if (n <> 1) is not false then raise exception 'net worth nights FAILED: a member sees % of 1', n; end if;
  begin
    insert into net_worth_days (household_id, day, assets, liabilities) values ('cb000000-0000-0000-0000-000000000001', '2026-12-27', 1, 0);
    raise exception 'net worth nights FAILED: a member wrote one';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.record_net_worth_days();
    raise exception 'net worth nights FAILED: a member ran the job';
  exception when insufficient_privilege then null;
  end;
end $$;
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000003';
do $$
declare n int;
begin
  select count(*) into n from net_worth_days;
  if (n <> 0) is not false then raise exception 'net worth nights FAILED: another household sees %', n; end if;
  raise notice 'net worth nights ok: read by the household, written only by the job';
end $$;
reset role;

-- Reading a list asks who you are once, not once per row: every read rule in
-- public goes through private.my_household_ids(), which answers for a member
-- past their second step and for nobody else.
do $$
declare
  slow text; other text;
begin
  select string_agg(tablename, ', ') into slow from pg_policies
  where schemaname = 'public' and cmd = 'SELECT' and qual ~ 'is_household_(member|owner)\(';
  if (slow is not null) is not false then raise exception 'one check FAILED: % ask once per row', slow; end if;
  select string_agg(tablename, ', ' order by tablename) into other from pg_policies
  where schemaname = 'public' and cmd = 'SELECT' and qual !~ '\( SELECT private\.my_household_ids\(\)';
  -- Exchange rates are the same for everyone signed in.
  if (other is distinct from 'fx_rate_history, fx_rates') is not false then raise exception 'one check FAILED: read rules without the household check: %', other; end if;
  if (has_function_privilege('anon', 'private.my_household_ids()', 'execute') or has_function_privilege('anon', 'public.holding_history()', 'execute')) is not false then
    raise exception 'one check FAILED: a signed-out caller can run it';
  end if;
end $$;

insert into holdings (id, household_id, name, asset_class, value_aed) values
  ('cd000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-000000000001', 'Ours', 'us_equity', 30);
insert into holding_value_history (holding_id, as_of, value_aed) values
  ('cd000000-0000-0000-0000-000000000001', '2026-12-02', 20.55), ('cd000000-0000-0000-0000-000000000001', '2026-12-01', 10)
on conflict (holding_id, as_of) do update set value_aed = excluded.value_aed;
set role authenticated;
set request.jwt.claim.aal = 'aal2';
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000002';
do $$
declare r record;
begin
  if (private.my_household_ids() is distinct from array['cb000000-0000-0000-0000-000000000001'::uuid]) is not false then raise exception 'one check FAILED: a member may read %', private.my_household_ids(); end if;
  select * into r from holding_history() where holding_id = 'cd000000-0000-0000-0000-000000000001';
  if (r.days[1:2] is distinct from array['2026-12-01', '2026-12-02']::date[] or r."values"[1:2] is distinct from array[10, 20.55]::numeric[]) is not false then raise exception 'price history FAILED: %', r; end if;
end $$;

-- Live updates: a member hears their own household's channel, and only that.
reset role;
delete from realtime.messages;
select realtime.send('{"table": "transactions"}', 'changed', 'household:cb000000-0000-0000-0000-000000000001');
set role authenticated;
set realtime.topic = 'household:cb000000-0000-0000-0000-000000000001';
do $$
declare n int;
begin
  select count(*) into n from realtime.messages;
  if (n <> 1) is not false then raise exception 'live updates FAILED: a member hears % of 1 on their own channel', n; end if;
  begin
    insert into realtime.messages (topic, extension, payload, event, private) values ('household:cb000000-0000-0000-0000-000000000001', 'broadcast', '{"table": "accounts"}', 'changed', true);
    raise exception 'live updates FAILED: a member put a message on the channel';
  exception when insufficient_privilege then null;
  end;
end $$;
-- The same member with only a password; then someone outside the household.
set request.jwt.claim.aal = 'aal1';
do $$
begin
  if (cardinality(private.my_household_ids()) <> 0 or exists (select 1 from holding_history()) or exists (select 1 from transactions) or exists (select 1 from realtime.messages)) is not false then
    raise exception 'one check FAILED: a password alone reads or hears something';
  end if;
end $$;
set request.jwt.claim.aal = 'aal2';
set request.jwt.claim.sub = 'ca000000-0000-0000-0000-000000000003';
do $$
begin
  if (exists (select 1 from holding_history() where holding_id = 'cd000000-0000-0000-0000-000000000001') or exists (select 1 from realtime.messages)) is not false then
    raise exception 'live updates FAILED: another household reads or hears this one';
  end if;
  raise notice 'one check, price history and live updates ok: the household''s own members, past their second step';
end $$;
reset role;

rollback;
