-- Behaviour the new migrations are supposed to guarantee, executed against a
-- database built from the repository by scripts/verify-migrations.sh.
--
-- Run as a superuser, so row-level security is bypassed: this proves the
-- constraints and the approval function, not the policies. Real RLS and
-- two-user behaviour still need a hosted environment (docs/environments.md).

\set ON_ERROR_STOP on

begin;

insert into households (id, name) values ('11111111-1111-1111-1111-111111111111', 'Test');
insert into household_members (id, household_id, display_name)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Tester');
insert into accounts (id, household_id, name, type, balance, is_shared)
values ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Test card', 'credit_card', 0, true);
insert into transactions (id, household_id, account_id, amount, occurred_at, is_shared)
values
  ('44444444-4444-4444-4444-444444444441', '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', -100, '2026-06-01', true),
  ('44444444-4444-4444-4444-444444444442', '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', -50, '2026-07-01', true),
  ('44444444-4444-4444-4444-444444444443', '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', -25, '2026-08-01', true);

-- QA-01: the database itself refuses to delete an account that has history.
do $$
begin
  begin
    delete from accounts where id = '33333333-3333-3333-3333-333333333333';
    raise exception 'QA-01 FAILED: deleting an account with transactions was allowed';
  exception
    when foreign_key_violation then
      raise notice 'QA-01 ok: delete refused by transactions_account_id_fkey';
  end;
end $$;

-- QA-01: closing keeps every transaction.
update accounts set archived_at = now() where id = '33333333-3333-3333-3333-333333333333';
do $$
declare n int;
begin
  select count(*) into n from transactions where account_id = '33333333-3333-3333-3333-333333333333';
  if (n <> 3) is not false then raise exception 'QA-01 FAILED: % transactions survived closure, expected 3', n; end if;
  raise notice 'QA-01 ok: all 3 transactions survive closure';
end $$;
update accounts set archived_at = null where id = '33333333-3333-3333-3333-333333333333';

-- QA-11: approving the same intake row twice yields exactly one transaction.
insert into intake (id, household_id, source, raw_text, parsed_amount, status)
values ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111', 'manual', 'Carrefour 120', 120, 'pending');

do $$
declare
  first jsonb;
  second jsonb;
  n int;
begin
  first := approve_intake(
    '55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333',
    120, date '2026-09-05', 'expense');
  second := approve_intake(
    '55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333',
    120, date '2026-09-05', 'expense');

  if ((first ->> 'already_approved')::boolean) is not false then
    raise exception 'QA-11 FAILED: the first approval reported itself as a repeat';
  end if;
  if (not (second ->> 'already_approved')::boolean) is not false then
    raise exception 'QA-11 FAILED: the retry was not recognised as already approved';
  end if;
  if ((first ->> 'transaction_id') is distinct from (second ->> 'transaction_id')) is not false then
    raise exception 'QA-11 FAILED: the retry returned a different transaction';
  end if;

  select count(*) into n from transactions where id = (first ->> 'transaction_id')::uuid;
  if (n <> 1) is not false then raise exception 'QA-11 FAILED: % transactions written, expected 1', n; end if;

  select count(*) into n from transactions where merchant is null and amount = -120;
  if (n <> 1) is not false then raise exception 'QA-11 FAILED: % transactions of -120 exist, expected 1', n; end if;

  raise notice 'QA-11 ok: retry yields exactly one transaction';
end $$;

-- QA-11: an expense is signed negative, income positive, from the kind alone.
insert into intake (id, household_id, source, parsed_amount, status)
values ('55555555-5555-5555-5555-555555555556', '11111111-1111-1111-1111-111111111111', 'manual', 500, 'pending');
do $$
declare result jsonb; amount numeric;
begin
  result := approve_intake(
    '55555555-5555-5555-5555-555555555556', '33333333-3333-3333-3333-333333333333',
    500, date '2026-09-05', 'income');
  select t.amount into amount from transactions t where t.id = (result ->> 'transaction_id')::uuid;
  if (amount <> 500) is not false then raise exception 'QA-11 FAILED: income recorded as %', amount; end if;
  raise notice 'QA-11 ok: kind decides the sign';
end $$;

-- QA-11: a rejected row cannot be approved.
insert into intake (id, household_id, source, parsed_amount, status)
values ('55555555-5555-5555-5555-555555555557', '11111111-1111-1111-1111-111111111111', 'manual', 10, 'rejected');
do $$
begin
  begin
    perform approve_intake('55555555-5555-5555-5555-555555555557', '33333333-3333-3333-3333-333333333333', 10, date '2026-09-05', 'expense');
    raise exception 'QA-11 FAILED: a rejected row was approved';
  exception
    when raise_exception then
      if position('already rejected' in sqlerrm) = 0 then raise; end if;
      raise notice 'QA-11 ok: a rejected row is refused';
  end;
end $$;

-- QA-11: a source message delivered twice cannot enqueue twice.
insert into intake (household_id, source, source_ref, parsed_amount, status)
values ('11111111-1111-1111-1111-111111111111', 'telegram', 'update-42', 10, 'pending');
do $$
begin
  begin
    insert into intake (household_id, source, source_ref, parsed_amount, status)
    values ('11111111-1111-1111-1111-111111111111', 'telegram', 'update-42', 10, 'pending');
    raise exception 'QA-11 FAILED: the same source message was enqueued twice';
  exception
    when unique_violation then
      raise notice 'QA-11 ok: duplicate source_ref refused';
  end;
end $$;

-- QA-05: closing a month twice is idempotent.
do $$
declare n int;
begin
  insert into net_worth_snapshots (household_id, snapshot_date, assets, liabilities)
  values ('11111111-1111-1111-1111-111111111111', date '2026-08-01', 1000, 400)
  on conflict (household_id, snapshot_date) do update set assets = excluded.assets, liabilities = excluded.liabilities;

  insert into net_worth_snapshots (household_id, snapshot_date, assets, liabilities)
  values ('11111111-1111-1111-1111-111111111111', date '2026-08-01', 1000, 400)
  on conflict (household_id, snapshot_date) do update set assets = excluded.assets, liabilities = excluded.liabilities;

  select count(*) into n from net_worth_snapshots
   where household_id = '11111111-1111-1111-1111-111111111111' and snapshot_date = date '2026-08-01';
  if (n <> 1) is not false then raise exception 'QA-05 FAILED: % snapshots for one month, expected 1', n; end if;
  raise notice 'QA-05 ok: closing a month twice leaves one point';
end $$;

-- A closed month's parts are an object of group totals, or nothing.
do $$
begin
  insert into net_worth_snapshots (household_id, snapshot_date, assets, liabilities, parts)
  values ('11111111-1111-1111-1111-111111111111', date '2026-07-01', 1000, 400, '{"cash": 600, "cards": 400}');
  begin
    insert into net_worth_snapshots (household_id, snapshot_date, assets, liabilities, parts)
    values ('11111111-1111-1111-1111-111111111111', date '2026-06-01', 1000, 400, '[600, 400]');
    raise exception 'net worth parts FAILED: a list was stored as parts';
  exception
    when check_violation then null;
  end;
  delete from net_worth_snapshots where household_id = '11111111-1111-1111-1111-111111111111' and snapshot_date = date '2026-07-01';
  raise notice 'net worth parts ok: an object or nothing';
end $$;

-- A merchant is dismissed once per household, and never by a blank name.
do $$
begin
  insert into subscription_dismissals (household_id, merchant_key) values ('11111111-1111-1111-1111-111111111111', 'corner shop');
  begin
    insert into subscription_dismissals (household_id, merchant_key) values ('11111111-1111-1111-1111-111111111111', 'corner shop');
    raise exception 'subscription dismissals FAILED: one merchant dismissed twice';
  exception
    when unique_violation then null;
  end;
  begin
    insert into subscription_dismissals (household_id, merchant_key) values ('11111111-1111-1111-1111-111111111111', '  ');
    raise exception 'subscription dismissals FAILED: a blank merchant was stored';
  exception
    when check_violation then null;
  end;
  delete from subscription_dismissals where household_id = '11111111-1111-1111-1111-111111111111';
  raise notice 'subscription dismissals ok: once per merchant, never blank';
end $$;

-- QA-05 / QA-04: two confirmed valuations give two dated points; the same day
-- twice gives one.
insert into holdings (id, household_id, name, asset_class, value_aed, is_shared)
values ('66666666-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', 'VWRA', 'intl_equity', 10000, true);
do $$
declare n int;
begin
  insert into holding_value_history (holding_id, as_of, value_aed)
  values ('66666666-6666-6666-6666-666666666666', date '2026-07-31', 10000)
  on conflict (holding_id, as_of) do update set value_aed = excluded.value_aed;
  insert into holding_value_history (holding_id, as_of, value_aed)
  values ('66666666-6666-6666-6666-666666666666', date '2026-08-31', 11000)
  on conflict (holding_id, as_of) do update set value_aed = excluded.value_aed;
  insert into holding_value_history (holding_id, as_of, value_aed)
  values ('66666666-6666-6666-6666-666666666666', date '2026-08-31', 11500)
  on conflict (holding_id, as_of) do update set value_aed = excluded.value_aed;

  select count(*) into n from holding_value_history where holding_id = '66666666-6666-6666-6666-666666666666';
  if (n <> 2) is not false then raise exception 'QA-05 FAILED: % history points, expected 2', n; end if;
  raise notice 'QA-05 ok: two valuations, two dated points; same day twice stays one';
end $$;

-- SHR-252: a refund is signed positive, like income, but its kind is now
-- persisted so the application can tell them apart.
insert into intake (id, household_id, source, parsed_amount, status)
values ('55555555-5555-5555-5555-555555555558', '11111111-1111-1111-1111-111111111111', 'manual', 75, 'pending');
do $$
declare result jsonb; amount numeric; txn_kind text;
begin
  result := approve_intake(
    '55555555-5555-5555-5555-555555555558', '33333333-3333-3333-3333-333333333333',
    75, date '2026-09-05', 'refund');
  select t.amount, t.kind into amount, txn_kind from transactions t where t.id = (result ->> 'transaction_id')::uuid;
  if (amount <> 75) is not false then raise exception 'SHR-252 FAILED: refund recorded as %, expected 75', amount; end if;
  if (txn_kind <> 'refund') is not false then raise exception 'SHR-252 FAILED: kind recorded as %, expected refund', txn_kind; end if;
  raise notice 'SHR-252 ok: a refund is signed positive and its kind is persisted';
end $$;

-- SHR-252, SHR-321: approval never stores an unconverted amount that every
-- dashboard total would misread as AED. A payment in another currency is
-- approved only with both figures: the AED that counts, and the amount in its
-- own currency.
insert into intake (id, household_id, source, parsed_amount, status)
values ('55555555-5555-5555-5555-555555555559', '11111111-1111-1111-1111-111111111111', 'manual', 40, 'pending');
do $$
declare result jsonb;
begin
  begin
    perform approve_intake(
      '55555555-5555-5555-5555-555555555559', '33333333-3333-3333-3333-333333333333',
      40, date '2026-09-05', 'expense', null, 'USD');
    raise exception 'SHR-252 FAILED: a USD approval without its USD amount was accepted';
  exception
    when invalid_parameter_value then null;
  end;
  begin
    perform approve_intake(
      '55555555-5555-5555-5555-555555555559', '33333333-3333-3333-3333-333333333333',
      40, date '2026-09-05', 'expense', p_native_amount => 10);
    raise exception 'SHR-321 FAILED: an AED approval carried another amount';
  exception
    when invalid_parameter_value then null;
  end;
  result := approve_intake(
    '55555555-5555-5555-5555-555555555559', '33333333-3333-3333-3333-333333333333',
    146.9, date '2026-09-05', 'expense', null, 'USD', p_native_amount => 40, p_aed_estimated => true);
  if (not exists (select 1 from transactions where id = (result ->> 'transaction_id')::uuid
                 and amount = -146.9 and currency = 'USD' and native_amount = -40 and aed_estimated)) is not false then
    raise exception 'SHR-321 FAILED: a USD approval did not keep the AED, the USD amount and the estimate flag';
  end if;
  raise notice 'SHR-252 ok: a payment in another currency is approved only with both its amounts';
end $$;

-- SHR-321: a payment's own-currency amount and the AED that counts agree.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  tx constant uuid := '44444444-4444-4444-4444-4444444444e1';
begin
  insert into transactions (id, household_id, account_id, amount, currency, native_amount, aed_estimated, occurred_at, is_shared)
  values (tx, hh, card, -1000, 'INR', -23000, true, '2026-09-10', true);
  begin
    update transactions set native_amount = null where id = tx;
    raise exception 'SHR-321 FAILED: a rupee payment lost its rupee amount';
  exception when check_violation then null;
  end;
  begin
    update transactions set native_amount = 23000 where id = tx;
    raise exception 'SHR-321 FAILED: the two amounts went in different directions';
  exception when check_violation then null;
  end;
  begin
    insert into transactions (household_id, account_id, amount, currency, native_amount, occurred_at, is_shared)
    values (hh, card, -5, 'AED', -5, '2026-09-10', true);
    raise exception 'SHR-321 FAILED: an AED payment carried another amount';
  exception when check_violation then null;
  end;
  begin
    insert into transactions (household_id, account_id, amount, aed_estimated, occurred_at, is_shared)
    values (hh, card, -5, true, '2026-09-10', true);
    raise exception 'SHR-321 FAILED: an AED payment was marked as estimated';
  exception when check_violation then null;
  end;
  -- The AED actually debited replaces the estimate.
  update transactions set amount = -1004.5, aed_estimated = false where id = tx;
  delete from transactions where id = tx;
  raise notice 'SHR-321 ok: the rupee amount and the AED agree, and only a foreign payment carries an estimate';
end $$;

-- SHR-254 (762a6c4 recheck): the sync is one-directional. A new-client write
-- to priced_at propagates to last_refreshed (a legacy reader's benefit), but
-- a legacy client's write to last_refreshed must NOT move priced_at — that
-- would resurrect SHR-245 (a rename/refresh falsely certifying a stale
-- valuation) via the migration's own compatibility shim.
insert into holdings (id, household_id, name, asset_class, value_aed, is_shared, priced_at)
values ('77777777-7777-7777-7777-777777777777', '11111111-1111-1111-1111-111111111111', 'Old-client holding', 'intl_equity', 5000, true, '2026-06-01T00:00:00Z');
do $$
declare priced timestamptz; refreshed timestamptz;
begin
  -- The legacy client "refreshes" (or renames, or reloads) and writes only
  -- last_refreshed, the same way it always has. priced_at must stay exactly
  -- as it was — a legacy touch is not a confirmed valuation.
  update holdings set last_refreshed = '2026-09-06T00:00:00Z' where id = '77777777-7777-7777-7777-777777777777';
  select priced_at, last_refreshed into priced, refreshed from holdings where id = '77777777-7777-7777-7777-777777777777';
  if (priced is distinct from '2026-06-01T00:00:00Z'::timestamptz) is not false then
    raise exception 'SHR-254 FAILED: a legacy last_refreshed write moved priced_at to %', priced;
  end if;
  if (refreshed is distinct from '2026-09-06T00:00:00Z'::timestamptz) is not false then
    raise exception 'SHR-254 FAILED: the legacy client''s own write to last_refreshed did not stick (got %)', refreshed;
  end if;

  -- The new client confirms a real valuation and writes only priced_at.
  -- That DOES propagate — a genuine confirmed valuation is safe to also
  -- offer to a legacy reader via last_refreshed.
  update holdings set priced_at = '2026-09-06T12:00:00Z' where id = '77777777-7777-7777-7777-777777777777';
  select priced_at, last_refreshed into priced, refreshed from holdings where id = '77777777-7777-7777-7777-777777777777';
  if (refreshed is distinct from priced) is not false then
    raise exception 'SHR-254 FAILED: last_refreshed (%) did not follow a genuine priced_at write (%)', refreshed, priced;
  end if;

  raise notice 'SHR-254 ok: a legacy refresh cannot move priced_at; a genuine reprice still updates last_refreshed for legacy readers';
end $$;

-- QA-04 / QA-02: the new columns exist and default to "not confirmed".
do $$
declare priced timestamptz; confirmed timestamptz;
begin
  select h.priced_at into priced from holdings h where h.id = '66666666-6666-6666-6666-666666666666';
  if (priced is not null) is not false then raise exception 'QA-04 FAILED: a new holding claims a valuation date'; end if;
  select a.balance_as_of into confirmed from accounts a where a.id = '33333333-3333-3333-3333-333333333333';
  if (confirmed is not null) is not false then raise exception 'QA-02 FAILED: a new account claims a confirmed balance'; end if;
  raise notice 'QA-04/QA-02 ok: valuations and balances start unconfirmed';
end $$;

-- QA §7: a second household, so the cross-household checks can actually fail.
--
-- Every tenant-integrity check QA ran against production came back clean while
-- production held exactly one household -- which made those checks incapable
-- of failing. These build the second household the real database does not have
-- yet, and then try to commit the corruption on purpose.
insert into households (id, name) values ('99999999-9999-9999-9999-999999999999', 'Other household');
insert into household_members (id, household_id, display_name)
values ('99999999-9999-9999-9999-99999999000a', '99999999-9999-9999-9999-999999999999', 'Other member');
insert into accounts (id, household_id, name, type, balance, is_shared)
values ('99999999-9999-9999-9999-99999999000b', '99999999-9999-9999-9999-999999999999', 'Other card', 'credit_card', 0, true);
insert into categories (id, household_id, name, kind)
values ('99999999-9999-9999-9999-99999999000c', '99999999-9999-9999-9999-999999999999', 'Other food', 'expense');
insert into categories (id, household_id, name, kind)
values ('88888888-8888-8888-8888-88888888000c', '11111111-1111-1111-1111-111111111111', 'Our food', 'expense');

-- QA §7: the database refuses a reference that reaches into another household.
do $$
declare
  attempts text[] := array[
    'insert into transactions (household_id, account_id, amount, occurred_at) values (''11111111-1111-1111-1111-111111111111'', ''99999999-9999-9999-9999-99999999000b'', -10, ''2026-09-01'')',
    'insert into transactions (household_id, account_id, category_id, amount, occurred_at) values (''11111111-1111-1111-1111-111111111111'', ''33333333-3333-3333-3333-333333333333'', ''99999999-9999-9999-9999-99999999000c'', -10, ''2026-09-01'')',
    'insert into transactions (household_id, account_id, owner_member_id, amount, occurred_at) values (''11111111-1111-1111-1111-111111111111'', ''33333333-3333-3333-3333-333333333333'', ''99999999-9999-9999-9999-99999999000a'', -10, ''2026-09-01'')',
    'insert into recurring (household_id, name, amount, cadence, next_due_date, account_id) values (''11111111-1111-1111-1111-111111111111'', ''Rent'', 100, ''monthly'', ''2026-10-01'', ''99999999-9999-9999-9999-99999999000b'')',
    'insert into categories (household_id, name, kind, parent_id) values (''11111111-1111-1111-1111-111111111111'', ''Dining'', ''expense'', ''99999999-9999-9999-9999-99999999000c'')',
    'insert into budgets (household_id, category_id, year, month, amount) values (''11111111-1111-1111-1111-111111111111'', ''99999999-9999-9999-9999-99999999000c'', 2026, 10, 500)',
    'insert into accounts (household_id, name, type, owner_member_id) values (''11111111-1111-1111-1111-111111111111'', ''Joint'', ''savings'', ''99999999-9999-9999-9999-99999999000a'')',
    'insert into intake (household_id, parsed_account_id) values (''11111111-1111-1111-1111-111111111111'', ''99999999-9999-9999-9999-99999999000b'')',
    'insert into intake (household_id, parsed_category_id) values (''11111111-1111-1111-1111-111111111111'', ''99999999-9999-9999-9999-99999999000c'')',
    'insert into category_rules (household_id, category_id, pattern) values (''11111111-1111-1111-1111-111111111111'', ''99999999-9999-9999-9999-99999999000c'', ''x'')'
  ];
  stmt text;
  allowed int := 0;
begin
  foreach stmt in array attempts loop
    begin
      execute stmt;
      allowed := allowed + 1;
      raise warning 'QA-§7 FAILED: cross-household write was allowed: %', stmt;
    exception
      when foreign_key_violation then null;  -- the tenant-qualified key did its job
    end;
  end loop;
  if (allowed > 0) is not false then
    raise exception 'QA-§7 FAILED: % cross-household write(s) accepted', allowed;
  end if;
  raise notice 'QA-§7 ok: all % cross-household writes refused', array_length(attempts, 1);
end $$;

-- QA §7: the same references WITHIN one household still work. A constraint
-- that refuses everything would pass the test above and break the product.
do $$
declare txn uuid;
begin
  insert into transactions (household_id, account_id, category_id, owner_member_id, amount, occurred_at)
  values ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333',
          '88888888-8888-8888-8888-88888888000c', '22222222-2222-2222-2222-222222222222', -42, '2026-09-02')
  returning id into txn;
  if (txn is null) is not false then raise exception 'QA-§7 FAILED: a legitimate same-household insert was refused'; end if;

  -- MATCH SIMPLE: an unset optional reference is still unset, not a violation.
  insert into transactions (household_id, account_id, amount, occurred_at)
  values ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', -7, '2026-09-02');
  raise notice 'QA-§7 ok: same-household and null-optional references still accepted';
end $$;

-- QA §7: ON DELETE SET NULL must null ONLY the reference, not household_id.
--
-- A bare SET NULL on a composite key nulls every column in it, household_id
-- included, and household_id is NOT NULL -- so this would fail outright rather
-- than clear the owner. The column list in the constraint is what prevents it.
do $$
declare n int;
begin
  insert into household_members (id, household_id, display_name)
  values ('88888888-8888-8888-8888-88888888000a', '11111111-1111-1111-1111-111111111111', 'Leaver');
  insert into transactions (id, household_id, account_id, owner_member_id, amount, occurred_at)
  values ('88888888-8888-8888-8888-88888888000d', '11111111-1111-1111-1111-111111111111',
          '33333333-3333-3333-3333-333333333333', '88888888-8888-8888-8888-88888888000a', -5, '2026-09-03');

  delete from household_members where id = '88888888-8888-8888-8888-88888888000a';

  select count(*) into n from transactions
  where id = '88888888-8888-8888-8888-88888888000d'
    and owner_member_id is null
    and household_id = '11111111-1111-1111-1111-111111111111';
  if (n <> 1) is not false then raise exception 'QA-§7 FAILED: removing a member did not cleanly null the owner'; end if;
  raise notice 'QA-§7 ok: removing a member nulls the owner and keeps household_id';
end $$;

-- QA #3: an owner whose login goes away must not stay an owner.
--
-- household_members.user_id is `on delete set null`, so deleting an auth user
-- rewrites the roster row with nobody asking. The row used to keep
-- role = 'owner' while losing the only thing is_household_owner() resolves it
-- through -- a label pointing at no one, which the last-owner trigger happily
-- counts as an owner.
--
-- Deleting one of two owners' accounts demotes that row, because the household
-- can afford to lose it. Deleting the last owner's account is refused outright,
-- because it cannot.
do $$
declare role_now text; owners_with_login int;
begin
  insert into households (id, name) values ('aaaaaaaa-0000-0000-0000-00000000000b', 'Unlink test');
  insert into auth.users (id, email) values
    ('aaaaaaaa-1111-0000-0000-00000000000c', 'first@example.test'),
    ('aaaaaaaa-1111-0000-0000-00000000000d', 'second@example.test');
  insert into household_members (id, household_id, display_name, role, user_id) values
    ('aaaaaaaa-2222-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000b', 'First', 'owner', 'aaaaaaaa-1111-0000-0000-00000000000c'),
    ('aaaaaaaa-2222-0000-0000-00000000000d', 'aaaaaaaa-0000-0000-0000-00000000000b', 'Second', 'owner', 'aaaaaaaa-1111-0000-0000-00000000000d');

  delete from auth.users where id = 'aaaaaaaa-1111-0000-0000-00000000000d';

  select role into role_now from household_members where id = 'aaaaaaaa-2222-0000-0000-00000000000d';
  if (role_now <> 'member') is not false then
    raise exception 'QA-#3 FAILED: an owner whose login was deleted is still role %', role_now;
  end if;

  select count(*) into owners_with_login from household_members
  where household_id = 'aaaaaaaa-0000-0000-0000-00000000000b' and role = 'owner' and user_id is not null;
  if (owners_with_login <> 1) is not false then
    raise exception 'QA-#3 FAILED: % owners can sign in, expected 1', owners_with_login;
  end if;

  -- Now the same deletion for the LAST owner. There is nobody to fall back to,
  -- so the account deletion itself must fail -- with the ownership message,
  -- not a constraint nobody deleting an account has heard of.
  begin
    delete from auth.users where id = 'aaaaaaaa-1111-0000-0000-00000000000c';
    raise exception 'QA-#3 FAILED: deleting the last owner''s login left the household ownerless';
  exception
    when check_violation then null;
  end;

  select count(*) into owners_with_login from household_members
  where household_id = 'aaaaaaaa-0000-0000-0000-00000000000b' and role = 'owner' and user_id is not null;
  if (owners_with_login <> 1) is not false then
    raise exception 'QA-#3 FAILED: the household ended with % signed-in owners, expected 1', owners_with_login;
  end if;
  raise notice 'QA-#3 ok: losing a login demotes the row; losing the last owner''s login is refused';
end $$;

-- QA #3: the trigger order this depends on, asserted rather than assumed.
--
-- household_members_unlinked_owner_demotes must fire AFTER
-- household_members_guard_role. PostgreSQL fires BEFORE triggers on one event
-- in alphabetical name order, and that is the only thing putting them in the
-- right order -- "u" sorts after "g", and nothing says so anywhere the next
-- person renaming a trigger would look.
--
-- Running the wrong way round does not fail visibly here: the demote sets
-- new.role, the guard then sees a role change it did not authorise, and an
-- ORDINARY ACCOUNT DELETION starts failing with "only an owner can change a
-- member's role" -- an error about roles, raised by deleting a login, nowhere
-- near the trigger that caused it. Cheap to assert, miserable to debug.
do $$
declare demote_name text; guard_name text;
begin
  select tgname into guard_name from pg_trigger
  where tgrelid = 'public.household_members'::regclass
    and not tgisinternal and tgname = 'household_members_guard_role';
  select tgname into demote_name from pg_trigger
  where tgrelid = 'public.household_members'::regclass
    and not tgisinternal and tgname = 'household_members_unlinked_owner_demotes';

  if (guard_name is null or demote_name is null) is not false then
    raise exception 'QA-#3 FAILED: expected both the role guard and the demote trigger, found guard=% demote=%',
      guard_name, demote_name;
  end if;

  if (demote_name <= guard_name) is not false then
    raise exception 'QA-#3 FAILED: % must sort AFTER % so it fires second; renaming either one breaks deleting an auth account',
      demote_name, guard_name;
  end if;

  raise notice 'QA-#3 ok: the demote trigger is ordered after the role guard, which is what makes an account deletion work';
end $$;

-- QA #3: the label and the login cannot be separated by hand either.
do $$
begin
  begin
    insert into household_members (household_id, display_name, role, user_id)
    values ('aaaaaaaa-0000-0000-0000-00000000000b', 'Unloggable', 'owner', null);
    raise exception 'QA-#3 FAILED: an owner row with no login was inserted';
  exception
    when check_violation then null;
  end;

  begin
    update household_members set user_id = null
    where id = 'aaaaaaaa-2222-0000-0000-00000000000c';
    raise exception 'QA-#3 FAILED: the last owner unlinked their own login';
  exception
    when check_violation then null;
  end;
  raise notice 'QA-#3 ok: an owner row cannot be created or edited into having no login';
end $$;

-- QA #7: the scheduled jobs the migrations create must at least be well formed.
--
-- The pg_cron/pg_net stubs record a job and never execute its body, so nothing
-- here proves the HTTP call succeeds -- that needs the real project, and a
-- successful pg_cron dispatch is not proof of downstream HTTP success even
-- there. What this does prove is the part that is decidable offline and was
-- checked by nothing: that each job exists, on the schedule intended, calling
-- the endpoint intended, carrying the authentication that endpoint requires.
--
-- Worth having because every one of those can be broken silently. The webhook
-- rejects any request without its shared secret, and price-refresh and
-- fd-accrual reject any without the scheduler secret: drop either header while
-- editing these migrations and cron keeps dispatching happily while the far
-- end refuses every night.
do $$
declare cmd text; sched text;
begin
  select command, schedule into cmd, sched from cron.job where jobname = 'weekday-price-refresh';
  if (cmd is null) is not false then raise exception 'QA-#7 FAILED: the migrations do not create weekday-price-refresh'; end if;
  -- 3am in Dubai, Monday to Saturday: Saturday's run records Friday's close
  -- (SHR-482).
  if (sched <> '0 23 * * 0,1,2,3,4,5') is not false then
    raise exception 'QA-#7 FAILED: weekday-price-refresh runs on %, expected 23:00 from Sunday to Friday', sched;
  end if;
  if (position('/functions/v1/price-refresh' in cmd) = 0) is not false then
    raise exception 'QA-#7 FAILED: weekday-price-refresh does not call the price-refresh function';
  end if;
  -- price-refresh accepts the job only with the vault's scheduler secret,
  -- read when the job runs rather than pasted into the migration. The legacy
  -- service-role JWT is gone: Supabase is deleting legacy keys.
  if (position('X-Rokda-Scheduler-Secret' in cmd) = 0 or position('get_scheduler_secret()' in cmd) = 0) is not false then
    raise exception 'scheduler secret FAILED: weekday-price-refresh does not send the scheduler secret from the vault';
  end if;
  if (position('service_role_key' in cmd) > 0 or position('Authorization' in cmd) > 0) is not false then
    raise exception 'scheduler secret FAILED: weekday-price-refresh still sends the legacy service-role key';
  end if;

  -- SHR-482: Indian shares again at 6pm in Dubai, four hours after their
  -- market closes, and nothing else: Twelve Data's allowance is the US run's.
  select command, schedule into cmd, sched from cron.job where jobname = 'evening-price-refresh';
  if (not (sched = '0 14 * * 1,2,3,4,5' and position('/functions/v1/price-refresh' in cmd) > 0 and position('{"only":"yahoo"}' in cmd) > 0
    and position('X-Rokda-Scheduler-Secret' in cmd) > 0 and position('get_scheduler_secret()' in cmd) > 0)) is not false then
    raise exception 'SHR-482 FAILED: evening-price-refresh is % on %', cmd, sched;
  end if;

  -- QA #1: this one existed only in production. It was scheduled by hand and
  -- was in no migration, so a rebuilt project never accrued fixed-deposit
  -- interest -- silently, because the app keeps working and the numbers just
  -- stop moving.
  select command, schedule into cmd, sched from cron.job where jobname = 'daily-fd-accrual';
  if (cmd is null) is not false then raise exception 'QA-#1 FAILED: the migrations do not create daily-fd-accrual'; end if;
  if (sched <> '0 23 * * *') is not false then
    raise exception 'QA-#1 FAILED: daily-fd-accrual runs on %, expected daily at 23:00', sched;
  end if;
  if (position('/functions/v1/fd-accrual' in cmd) = 0) is not false then
    raise exception 'QA-#1 FAILED: daily-fd-accrual does not call the fd-accrual function';
  end if;
  if (position('X-Rokda-Scheduler-Secret' in cmd) = 0 or position('get_scheduler_secret()' in cmd) = 0) is not false then
    raise exception 'scheduler secret FAILED: daily-fd-accrual does not send the scheduler secret from the vault';
  end if;
  if (position('service_role_key' in cmd) > 0 or position('Authorization' in cmd) > 0) is not false then
    raise exception 'scheduler secret FAILED: daily-fd-accrual still sends the legacy service-role key';
  end if;

  select command, schedule into cmd, sched from cron.job where jobname = 'daily-recurring-nudge-check';
  if (cmd is null) is not false then raise exception 'QA-#7 FAILED: the migrations do not create daily-recurring-nudge-check'; end if;
  if (sched <> '0 5 * * *') is not false then
    raise exception 'QA-#7 FAILED: daily-recurring-nudge-check runs on %, expected daily at 05:00', sched;
  end if;
  if (position('run_recurring_check=1' in cmd) = 0) is not false then
    raise exception 'QA-#7 FAILED: daily-recurring-nudge-check does not call the recurring-check route';
  end if;
  -- The webhook checks this header before parsing anything; without it every
  -- nightly run is rejected and nothing says so.
  if (position('X-Telegram-Bot-Api-Secret-Token' in cmd) = 0) is not false then
    raise exception 'QA-#7 FAILED: daily-recurring-nudge-check sends no shared secret';
  end if;

  raise notice 'QA-#7/#1 ok: the scheduled jobs are created by migrations, well formed and authenticated';
end $$;

-- The scheduler secret: one reader, for the jobs and the two functions, and
-- nobody signed in. A login that could read it could run either job.
do $$
declare v text;
begin
  if (not exists (
    select 1 from pg_proc
    where oid = 'public.get_scheduler_secret()'::regprocedure
      and prosecdef
      and proconfig @> array['search_path=""']
  )) is not false then
    raise exception 'scheduler secret FAILED: get_scheduler_secret() is not SECURITY DEFINER with an empty search_path';
  end if;
  if (has_function_privilege('anon', 'public.get_scheduler_secret()', 'execute')
     or has_function_privilege('authenticated', 'public.get_scheduler_secret()', 'execute')
     or not has_function_privilege('service_role', 'public.get_scheduler_secret()', 'execute')) is not false then
    raise exception 'scheduler secret FAILED: get_scheduler_secret() is callable by someone other than the service role';
  end if;

  -- Unset reads as null, which the functions refuse and the jobs send as an
  -- empty header.
  if (get_scheduler_secret() is not null) is not false then
    raise exception 'scheduler secret FAILED: an unset secret read as %', get_scheduler_secret();
  end if;

  -- It reads this secret and no other: not the service-role key beside it.
  insert into vault.decrypted_secrets (name, decrypted_secret) values
    ('service_role_key', 'legacy-jwt'),
    ('scheduler_secret', repeat('ab', 32));
  v := get_scheduler_secret();
  if (v is distinct from repeat('ab', 32)) is not false then
    raise exception 'scheduler secret FAILED: read % instead of the vault''s scheduler_secret', v;
  end if;
  delete from vault.decrypted_secrets where name in ('service_role_key', 'scheduler_secret');

  raise notice 'scheduler secret ok: only the service role reads it, and it reads the vault''s scheduler_secret';
end $$;

-- QA #8: the link token must come from somewhere unguessable.
--
-- It was `lpad(floor(random() * 1000000)::text, 6, '0')` -- one of a million
-- values, from a PRNG that is not meant to be unpredictable, live for fifteen
-- minutes and checked against every unlinked sender who messages the bot.
--
-- generate_telegram_link_code() is SECURITY DEFINER but still checks
-- is_household_member(), which resolves through auth.uid() -- so the claim has
-- to be set even here, where RLS itself is bypassed. Set transaction-locally
-- and cleared at the end of the block so nothing after it inherits an
-- identity.
do $$
declare
  v_member uuid := 'bbbbbbbb-2222-0000-0000-00000000000a';
  v_codes text[] := '{}';
  v_code text;
  v_expires timestamptz;
  i int;
begin
  insert into households (id, name) values ('bbbbbbbb-0000-0000-0000-00000000000a', 'Link token test');
  insert into auth.users (id, email) values ('bbbbbbbb-1111-0000-0000-00000000000a', 'link@example.test');
  insert into household_members (id, household_id, display_name, role, user_id)
  values (v_member, 'bbbbbbbb-0000-0000-0000-00000000000a', 'Linker', 'owner', 'bbbbbbbb-1111-0000-0000-00000000000a');

  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-0000-0000-00000000000a', true);
  perform set_config('request.jwt.claim.aal', 'aal2', true);

  for i in 1..25 loop
    v_code := generate_telegram_link_code(v_member);

    -- Six digits was the whole problem. Anything that short is guessable
    -- inside the token's own lifetime whatever the source.
    if (length(v_code) <> 32) is not false then
      raise exception 'QA-#8 FAILED: link token is % characters, expected 32', length(v_code);
    end if;
    if (v_code !~ '^[0-9a-f]{32}$') is not false then
      raise exception 'QA-#8 FAILED: link token % is not lowercase hex', v_code;
    end if;
    -- A generator that can repeat inside one session is not drawing from what
    -- it claims to be drawing from.
    if (v_code = any(v_codes)) is not false then
      raise exception 'QA-#8 FAILED: generate_telegram_link_code repeated a token within % calls', i;
    end if;
    v_codes := v_codes || v_code;
  end loop;

  -- The token's digest is stored on the row and expires; both are what the
  -- webhook checks before redeeming. The roster never holds the token itself
  -- (the outside review, 8 Nov 2026): every member can read it.
  select telegram_link_code, telegram_link_code_expires_at into v_code, v_expires
  from household_members where id = v_member;
  if (v_code is distinct from encode(sha256(convert_to(v_codes[array_length(v_codes, 1)], 'UTF8')), 'hex')) is not false then
    raise exception 'QA-#8 FAILED: the member row holds %, not the latest token''s digest', v_code;
  end if;
  if (v_expires is null or v_expires <= now() or v_expires > now() + interval '16 minutes') is not false then
    raise exception 'QA-#8 FAILED: token expiry is %, expected within the next 15 minutes', v_expires;
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'QA-#8 ok: link tokens are 32 hex characters from a cryptographic source, stored as their digest with a 15-minute expiry';
end $$;

-- QA #8: failed attempts have somewhere to be counted, and it is not readable
-- by a household.
do $$
begin
  if (to_regclass('public.telegram_link_attempts') is null) is not false then
    raise exception 'QA-#8 FAILED: telegram_link_attempts does not exist, so nothing can rate-limit guessing';
  end if;
  if (not exists (
    select 1 from pg_tables where schemaname = 'public' and tablename = 'telegram_link_attempts' and rowsecurity
  )) is not false then
    raise exception 'QA-#8 FAILED: telegram_link_attempts has RLS disabled';
  end if;
  -- No policies is the intent, not an oversight: the sender is by definition
  -- not in a household, so there is no household to scope these rows to.
  if (exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'telegram_link_attempts')) is not false then
    raise exception 'QA-#8 FAILED: telegram_link_attempts has a policy; it should be service-role only';
  end if;
  raise notice 'QA-#8 ok: failed link attempts are recorded service-role-only, invisible to every client';
end $$;

-- QA §7: approve_intake names the offending parameter instead of leaving the
-- caller to decode a constraint violation, and writes nothing when it refuses.
do $$
declare
  before_count int;
  after_count int;
begin
  select count(*) into before_count from transactions;

  insert into intake (id, household_id, source, raw_text, parsed_amount, status)
  values ('77777777-7777-7777-7777-77777777000a', '11111111-1111-1111-1111-111111111111', 'manual', 'x', 50, 'pending');

  begin
    perform approve_intake('77777777-7777-7777-7777-77777777000a',
                           '99999999-9999-9999-9999-99999999000b', 50, date '2026-09-04');
    raise exception 'QA-§7 FAILED: approve_intake accepted another household''s account';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform approve_intake('77777777-7777-7777-7777-77777777000a',
                           '33333333-3333-3333-3333-333333333333', 50, date '2026-09-04',
                           'expense', '99999999-9999-9999-9999-99999999000c');
    raise exception 'QA-§7 FAILED: approve_intake accepted another household''s category';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform approve_intake('77777777-7777-7777-7777-77777777000a',
                           '33333333-3333-3333-3333-333333333333', 50, date '2026-09-04',
                           'expense', null, 'AED', null, true, '99999999-9999-9999-9999-99999999000a');
    raise exception 'QA-§7 FAILED: approve_intake accepted another household''s member';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into after_count from transactions;
  if (after_count <> before_count) is not false then
    raise exception 'QA-§7 FAILED: a refused approval still wrote % transaction(s)', after_count - before_count;
  end if;

  -- And the same call, entirely within one household, still works.
  perform approve_intake('77777777-7777-7777-7777-77777777000a',
                         '33333333-3333-3333-3333-333333333333', 50, date '2026-09-04',
                         'expense', '88888888-8888-8888-8888-88888888000c');
  if ((select status from intake where id = '77777777-7777-7777-7777-77777777000a') <> 'approved') is not false then
    raise exception 'QA-§7 FAILED: a legitimate approval did not go through';
  end if;
  raise notice 'QA-§7 ok: approve_intake refuses foreign ids, writes nothing, still approves its own';
end $$;

-- A guessed date (intake.date_guessed): approve_intake refuses it until a
-- person has set or confirmed the day, writes nothing when it refuses, and
-- records the day the caller gave once confirmed. An entry whose message gave
-- its date needs no confirmation, so the bot's fast confirm is unchanged.
do $$
declare
  before_count int;
  result jsonb;
  occurred date;
begin
  -- One approve_intake only: a leftover ten-argument overload would make
  -- PostgREST calls ambiguous and would still approve a guess.
  if ((select count(*) from pg_proc where proname = 'approve_intake' and pronamespace = 'public'::regnamespace) <> 1) is not false then
    raise exception 'guessed date FAILED: approve_intake has more than one definition';
  end if;
  -- Granted by name, not left to default privileges: the Inbox calls it as
  -- authenticated and the bot as service_role.
  if ((select count(distinct a.grantee)
        from pg_proc p, aclexplode(p.proacl) a
       where p.oid = 'approve_intake(uuid, uuid, numeric, date, text, uuid, text, text, boolean, uuid, boolean, numeric, boolean)'::regprocedure
         and a.privilege_type = 'EXECUTE'
         and a.grantee in ('authenticated'::regrole, 'service_role'::regrole)) <> 2) is not false then
    raise exception 'guessed date FAILED: approve_intake is not granted to authenticated and service_role';
  end if;

  insert into intake (id, household_id, source, raw_text, parsed_amount, parsed_date, date_guessed, status)
  values ('55555555-5555-5555-5555-55555555d001', '11111111-1111-1111-1111-111111111111', 'telegram', 'AED 40 spent at Cafe', 40, '2026-09-29', true, 'pending');
  select count(*) into before_count from transactions;

  begin
    perform approve_intake('55555555-5555-5555-5555-55555555d001', '33333333-3333-3333-3333-333333333333', 40, date '2026-09-29', 'expense');
    raise exception 'guessed date FAILED: approved as read';
  exception
    when invalid_parameter_value then
      if position('no date' in sqlerrm) = 0 then raise; end if;
  end;
  begin
    perform approve_intake('55555555-5555-5555-5555-55555555d001', '33333333-3333-3333-3333-333333333333', 40, date '2026-09-29', 'expense',
                           p_date_confirmed => false);
    raise exception 'guessed date FAILED: approved with p_date_confirmed false';
  exception
    when invalid_parameter_value then null;
  end;
  if ((select count(*) from transactions) <> before_count
     or (select status from intake where id = '55555555-5555-5555-5555-55555555d001') <> 'pending') is not false then
    raise exception 'guessed date FAILED: a refused approval wrote something';
  end if;

  result := approve_intake('55555555-5555-5555-5555-55555555d001', '33333333-3333-3333-3333-333333333333', 40, date '2026-09-21', 'expense',
                           p_date_confirmed => true);
  select t.occurred_at into occurred from transactions t where t.id = (result ->> 'transaction_id')::uuid;
  if (occurred is distinct from date '2026-09-21') is not false then
    raise exception 'guessed date FAILED: the confirmed day was not recorded (got %)', occurred;
  end if;
  -- The entry keeps what the bot wrote, as the record of its guess.
  if ((select date_guessed and parsed_date = date '2026-09-29' from intake where id = '55555555-5555-5555-5555-55555555d001') is not true) is not false then
    raise exception 'guessed date FAILED: the record of the guess was overwritten';
  end if;

  -- A retry of the approved entry still returns its transaction: the
  -- approved check comes before the date check.
  result := approve_intake('55555555-5555-5555-5555-55555555d001', '33333333-3333-3333-3333-333333333333', 40, date '2026-09-21', 'expense');
  if (not (result ->> 'already_approved')::boolean) is not false then
    raise exception 'guessed date FAILED: a retry of the approved entry was not recognised';
  end if;

  insert into intake (id, household_id, source, raw_text, parsed_amount, parsed_date, status)
  values ('55555555-5555-5555-5555-55555555d002', '11111111-1111-1111-1111-111111111111', 'telegram', 'AED 15 at Cafe on 20 Sep', 15, '2026-09-20', 'pending');
  result := approve_intake('55555555-5555-5555-5555-55555555d002', '33333333-3333-3333-3333-333333333333', 15, date '2026-09-20', 'expense');
  if ((result ->> 'already_approved')::boolean) is not false then
    raise exception 'guessed date FAILED: a dated entry was not approved';
  end if;

  raise notice 'guessed date ok: refused until confirmed, nothing written on refusal, the confirmed day recorded, dated entries unchanged';
end $$;

-- SHR-303: an update claim records whether processing finished, so a crash
-- before capture is retried instead of being suppressed forever.
do $$
declare r text;
begin
  -- A fresh update is claimed, and a second claim while it is live is not.
  if (claim_telegram_update(9000001) <> 'claimed') is not false then
    raise exception 'SHR-303 FAILED: a fresh update was not claimed';
  end if;
  -- A live claim is 'busy', not 'completed': the caller must answer non-200
  -- so Telegram retries, rather than 200, which would end the retries.
  if (claim_telegram_update(9000001) <> 'busy') is not false then
    raise exception 'SHR-303 FAILED: a live claim was not reported busy';
  end if;

  -- A handler that caught an error releases the claim; the next redelivery
  -- must reclaim it rather than drop it. This is the silent-loss case.
  update telegram_update_log set status = 'failed' where update_id = 9000001;
  if (claim_telegram_update(9000001) <> 'claimed') is not false then
    raise exception 'SHR-303 FAILED: a failed update was not reclaimed on redelivery';
  end if;
  if ((select attempts from telegram_update_log where update_id = 9000001) <> 2) is not false then
    raise exception 'SHR-303 FAILED: reclaiming did not count the attempt';
  end if;

  -- A crash that ran no handler at all leaves 'processing' behind. Within the
  -- lease it is still someone else's; past it, it is reclaimable.
  update telegram_update_log set claimed_at = now() - interval '10 minutes' where update_id = 9000001;
  if (claim_telegram_update(9000001) <> 'claimed') is not false then
    raise exception 'SHR-303 FAILED: a claim abandoned past its lease was not reclaimable';
  end if;

  -- A completed update is never processed again, however old.
  update telegram_update_log set status = 'completed', claimed_at = now() - interval '10 minutes'
   where update_id = 9000001;
  if (claim_telegram_update(9000001) <> 'completed') is not false then
    raise exception 'SHR-303 FAILED: a completed update was not reported completed';
  end if;
  raise notice 'SHR-303 ok: fresh, busy, failed, abandoned and completed claims each behave';
end $$;

-- SHR-303: the ordinary app roles cannot claim updates.
do $$
begin
  if (has_function_privilege('authenticated', 'claim_telegram_update(bigint, interval)', 'execute')
     or has_function_privilege('anon', 'claim_telegram_update(bigint, interval)', 'execute')) is not false then
    raise exception 'SHR-303 FAILED: claim_telegram_update is executable by an app role';
  end if;
  raise notice 'SHR-303 ok: only service_role can claim updates';
end $$;

-- SHR-303: a redelivered goal contribution is one row, not two.
insert into goals (id, household_id, name, target_amount)
values ('55555555-5555-5555-5555-555555550001', '11111111-1111-1111-1111-111111111111', 'House', 100000),
       ('55555555-5555-5555-5555-555555550002', '11111111-1111-1111-1111-111111111111', 'Car', 50000);
do $$
begin
  insert into goal_contributions (goal_id, amount, occurred_at, source, source_ref)
  values ('55555555-5555-5555-5555-555555550001', 500, date '2026-09-24', 'telegram', '9000002');
  begin
    insert into goal_contributions (goal_id, amount, occurred_at, source, source_ref)
    values ('55555555-5555-5555-5555-555555550001', 500, date '2026-09-24', 'telegram', '9000002');
    raise exception 'SHR-303 FAILED: the same delivery recorded a goal contribution twice';
  exception
    when unique_violation then null;
  end;

  -- Keyed per goal: one message funding two goals is not a redelivery.
  insert into goal_contributions (goal_id, amount, occurred_at, source, source_ref)
  values ('55555555-5555-5555-5555-555555550002', 200, date '2026-09-24', 'telegram', '9000002');

  -- Contributions entered in the app carry no source_ref and are unconstrained.
  insert into goal_contributions (goal_id, amount, occurred_at)
  values ('55555555-5555-5555-5555-555555550001', 500, date '2026-09-24'),
         ('55555555-5555-5555-5555-555555550001', 500, date '2026-09-24');
  raise notice 'SHR-303 ok: a redelivered contribution is refused; two goals and app entries are not';
end $$;

-- Independence income: the shapes that mean nothing are refused at the source.
do $$
begin
  insert into independence_income (household_id, name, kind, amount, starts_after_years, lasts_years)
  values ('11111111-1111-1111-1111-111111111111', 'Rent', 'yearly', 48000, 2, 20);
  insert into independence_income (household_id, name, kind, amount, starts_after_years)
  values ('11111111-1111-1111-1111-111111111111', 'Gratuity', 'lump_sum', 90000, 0);

  begin
    insert into independence_income (household_id, name, kind, amount, lasts_years)
    values ('11111111-1111-1111-1111-111111111111', 'Sale', 'lump_sum', 1000, 5);
    raise exception 'independence_income FAILED: a lump sum accepted a duration';
  exception when check_violation then null;
  end;
  begin
    insert into independence_income (household_id, name, kind, amount)
    values ('11111111-1111-1111-1111-111111111111', 'Nothing', 'yearly', 0);
    raise exception 'independence_income FAILED: a zero amount was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into independence_income (household_id, name, kind, amount)
    values ('11111111-1111-1111-1111-111111111111', '   ', 'yearly', 100);
    raise exception 'independence_income FAILED: a blank name was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into independence_income (household_id, name, kind, amount)
    values ('11111111-1111-1111-1111-111111111111', 'Pension', 'monthly', 100);
    raise exception 'independence_income FAILED: an unknown kind was accepted';
  exception when check_violation then null;
  end;
  raise notice 'independence_income ok: lump sums take no duration; amounts, names and kinds are checked';
end $$;

-- A savings category is an expense category set aside; income cannot be one.
do $$
begin
  insert into categories (household_id, name, kind, is_savings)
  values ('11111111-1111-1111-1111-111111111111', 'Savings & Investments', 'expense', true);
  begin
    insert into categories (household_id, name, kind, is_savings)
    values ('11111111-1111-1111-1111-111111111111', 'Interest', 'income', true);
    raise exception 'is_savings FAILED: an income category was marked as savings';
  exception when check_violation then null;
  end;
  raise notice 'is_savings ok: only expense categories can be savings';
end $$;

-- Life plan: ages belong to a member of the same household, in a sane range;
-- the retirement settings refuse figures that mean nothing.
do $$
declare n int;
begin
  insert into household_members (id, household_id, display_name)
  values ('abababab-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Planner');
  insert into member_life (member_id, household_id, birth_year, life_expectancy)
  values ('abababab-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 1994, 85);

  begin
    -- A member of another household, filed under this one.
    insert into member_life (member_id, household_id, birth_year, life_expectancy)
    values ('99999999-9999-9999-9999-99999999000a', '11111111-1111-1111-1111-111111111111', 1994, 85);
    raise exception 'life plan FAILED: ages were filed against another household''s member';
  exception when foreign_key_violation then null;
  end;
  begin
    update member_life set life_expectancy = 30 where member_id = 'abababab-0000-0000-0000-000000000001';
    raise exception 'life plan FAILED: a life expectancy of 30 was accepted';
  exception when check_violation then null;
  end;
  begin
    update member_life set birth_year = 1850 where member_id = 'abababab-0000-0000-0000-000000000001';
    raise exception 'life plan FAILED: a birth year of 1850 was accepted';
  exception when check_violation then null;
  end;

  insert into planning_assumptions (household_id, retirement_year, retirement_annual_spend, retirement_return_pct, survivor_spend_pct)
  values ('11111111-1111-1111-1111-111111111111', 2054, 61000, 8.5, 50)
  on conflict (household_id) do update set retirement_year = excluded.retirement_year;
  begin
    update planning_assumptions set survivor_spend_pct = 0 where household_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'life plan FAILED: spending of 0%% for one person was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set retirement_annual_spend = -1 where household_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'life plan FAILED: negative retirement spending was accepted';
  exception when check_violation then null;
  end;

  -- A goal counts on the timeline unless the household says otherwise.
  insert into goals (id, household_id, name, target_amount, target_date)
  values ('abababab-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Second car', 45000, date '2027-06-01');
  select count(*) into n from goals where id = 'abababab-0000-0000-0000-000000000002' and counts_in_life_plan;
  if (n <> 1) is not false then raise exception 'life plan FAILED: a new goal was left off the timeline'; end if;

  -- Removing the member removes their ages with them.
  delete from household_members where id = 'abababab-0000-0000-0000-000000000001';
  select count(*) into n from member_life where member_id = 'abababab-0000-0000-0000-000000000001';
  if (n <> 0) is not false then raise exception 'life plan FAILED: ages outlived the member they belong to'; end if;
  raise notice 'life plan ok: ages stay in their household and range; retirement settings are checked';
end $$;

-- Goal costs: a today's cost may carry its own rate; a rate on an amount-on-
-- the-date means nothing and is refused, as are rates and priorities out of range.
do $$
begin
  insert into goals (household_id, name, target_amount, target_date, cost_today, inflation_pct, priority)
  values ('11111111-1111-1111-1111-111111111111', 'Villa', 5000000, date '2044-09-01', true, 8, 1);
  begin
    insert into goals (household_id, name, target_amount, cost_today, inflation_pct)
    values ('11111111-1111-1111-1111-111111111111', 'Rated', 100, false, 5);
    raise exception 'goal costs FAILED: a rate was accepted on an amount on the date';
  exception when check_violation then null;
  end;
  begin
    insert into goals (household_id, name, target_amount, cost_today, inflation_pct)
    values ('11111111-1111-1111-1111-111111111111', 'Wild', 100, true, 45);
    raise exception 'goal costs FAILED: a 45%% yearly rise was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into goals (household_id, name, target_amount, priority)
    values ('11111111-1111-1111-1111-111111111111', 'Zero', 100, 0);
    raise exception 'goal costs FAILED: a priority of 0 was accepted';
  exception when check_violation then null;
  end;
  raise notice 'goal costs ok: rates only on today''s costs, rates and priorities in range';
end $$;

-- Debt accounts: a debt links to one loan or card account in its own
-- household, never to an asset, and never two debts to one account. Closing
-- the loan's account by deleting it leaves the debt, unlinked.
do $$
declare
  linked uuid;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared)
  values ('cdcdcdcd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Car loan', 'loan', 40000, true);
  insert into debts (id, household_id, name, balance, apr_pct, minimum_payment, account_id)
  values ('cdcdcdcd-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Car loan', 40000, 3.5, 2193, 'cdcdcdcd-0000-0000-0000-000000000001');
  begin
    insert into debts (household_id, name, balance, apr_pct, minimum_payment, account_id)
    values ('11111111-1111-1111-1111-111111111111', 'Twice', 1, 1, 1, 'cdcdcdcd-0000-0000-0000-000000000001');
    raise exception 'debt accounts FAILED: two debts were linked to one account';
  exception when unique_violation then null;
  end;
  begin
    insert into accounts (id, household_id, name, type, balance, is_shared)
    values ('cdcdcdcd-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Savings', 'savings', 10, true);
    insert into debts (household_id, name, balance, apr_pct, minimum_payment, account_id)
    values ('11111111-1111-1111-1111-111111111111', 'Asset', 1, 1, 1, 'cdcdcdcd-0000-0000-0000-000000000003');
    raise exception 'debt accounts FAILED: a savings account was accepted as a debt';
  exception when check_violation then null;
  end;
  begin
    insert into debts (household_id, name, balance, apr_pct, minimum_payment, account_id)
    values ('11111111-1111-1111-1111-111111111111', 'Theirs', 1, 1, 1, '99999999-9999-9999-9999-99999999000b');
    raise exception 'debt accounts FAILED: another household''s card was accepted';
  exception when foreign_key_violation then null;
  end;
  delete from accounts where id = 'cdcdcdcd-0000-0000-0000-000000000001';
  select account_id into linked from debts where id = 'cdcdcdcd-0000-0000-0000-000000000002';
  if (linked is not null) is not false then
    raise exception 'debt accounts FAILED: the debt kept a deleted account';
  end if;
  raise notice 'debt accounts ok: one loan or card account per debt, in its own household';
end $$;

-- Debt payment categories: a debt's payments are filed under one of its own
-- household's categories, and deleting the category leaves the debt with none.
do $$
declare
  kept uuid;
begin
  insert into categories (id, household_id, name, kind)
  values ('cdcdcdcd-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'Car EMI', 'expense');
  insert into debts (id, household_id, name, balance, apr_pct, minimum_payment, payment_category_id)
  values ('cdcdcdcd-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-111111111111', 'Car loan', 40000, 3.5, 2193, 'cdcdcdcd-0000-0000-0000-0000000000c1');
  begin
    update debts set payment_category_id = '99999999-9999-9999-9999-99999999000c' where id = 'cdcdcdcd-0000-0000-0000-0000000000d1';
    raise exception 'debt payment categories FAILED: another household''s category was accepted';
  exception when foreign_key_violation then null;
  end;
  delete from categories where id = 'cdcdcdcd-0000-0000-0000-0000000000c1';
  select payment_category_id into kept from debts where id = 'cdcdcdcd-0000-0000-0000-0000000000d1';
  if (kept is not null) is not false then
    raise exception 'debt payment categories FAILED: the debt kept a deleted category';
  end if;
  if (not exists (select 1 from debts where id = 'cdcdcdcd-0000-0000-0000-0000000000d1')) is not false then
    raise exception 'debt payment categories FAILED: deleting the category deleted the debt';
  end if;
  raise notice 'debt payment categories ok: the household''s own, cleared when the category goes';
end $$;

-- Months a payment covers: a payment matching a bill paid every two months
-- covers two; a number given is kept; one off the bill's amount, or a yearly
-- bill's, is left as one month; more than 24 is refused.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  acct constant uuid := '33333333-3333-3333-3333-333333333333';
  cat constant uuid := 'cdcdcdcd-0000-0000-0000-0000000000c2';
  yearly constant uuid := 'cdcdcdcd-0000-0000-0000-0000000000c3';
  got int;
begin
  insert into categories (id, household_id, name, kind) values (cat, hh, 'Rent', 'expense'), (yearly, hh, 'Insurance', 'expense');
  insert into recurring (household_id, name, amount, cadence, interval_count, next_due_date, category_id)
  values (hh, 'Rent', -1000, 'monthly', 2, '2026-11-06', cat), (hh, 'Insurance', -1200, 'yearly', 1, '2027-06-01', yearly);

  insert into transactions (id, household_id, account_id, category_id, amount, occurred_at)
  values ('cdcdcdcd-0000-0000-0000-0000000000e1', hh, acct, cat, -1000, '2026-11-06');
  select covers_months into got from transactions where id = 'cdcdcdcd-0000-0000-0000-0000000000e1';
  if (got <> 2) is not false then
    raise exception 'covers months FAILED: a payment of a bill paid every two months covers % months', got;
  end if;

  insert into transactions (id, household_id, account_id, category_id, amount, occurred_at, covers_months)
  values ('cdcdcdcd-0000-0000-0000-0000000000e2', hh, acct, cat, -1000, '2026-11-07', 1);
  select covers_months into got from transactions where id = 'cdcdcdcd-0000-0000-0000-0000000000e2';
  if (got <> 1) is not false then
    raise exception 'covers months FAILED: a one-month payment given was changed to %', got;
  end if;

  insert into transactions (id, household_id, account_id, category_id, amount, occurred_at)
  values ('cdcdcdcd-0000-0000-0000-0000000000e3', hh, acct, cat, -400, '2026-11-08'),
         ('cdcdcdcd-0000-0000-0000-0000000000e4', hh, acct, yearly, -1200, '2026-11-09');
  if (exists (select 1 from transactions where id in ('cdcdcdcd-0000-0000-0000-0000000000e3', 'cdcdcdcd-0000-0000-0000-0000000000e4') and covers_months is not null)) is not false then
    raise exception 'covers months FAILED: a payment off the bill''s amount, or a yearly bill''s, was spread';
  end if;

  begin
    insert into transactions (household_id, account_id, category_id, amount, occurred_at, covers_months)
    values (hh, acct, cat, -1000, '2026-11-10', 25);
    raise exception 'covers months FAILED: 25 months was accepted';
  exception when check_violation then null;
  end;
  delete from transactions where id::text like 'cdcdcdcd-0000-0000-0000-0000000000e%';
  raise notice 'covers months ok: filled from a bill paid every few months, kept when given, 1 to 24';
end $$;

-- A PPF account follows its rules: 1% a month (12% a year, for round sums) on
-- the balance by each month's 5th, added on 31 March, from the passbook's
-- 1,00,000 on 10 April 2026, with 50,000 paid in on 3 May (in May's balance)
-- and 10,000 on 20 June (in July's). By 15 May 2027 the year to March earned
-- 1,000 + 1,500 + 1,500 + 9 x 1,600 = 18,400, added on 31 March, and April
-- 2027 has earned 1,784 on 1,78,400 so far.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  ppf constant uuid := 'cdcdcdcd-0000-0000-0000-0000000000f1';
  bank constant uuid := 'cdcdcdcd-0000-0000-0000-0000000000f2';
  r jsonb;
  v record;
  side record;
  now_balance numeric;
begin
  update households set inr_per_aed = 25 where id = hh;
  insert into accounts (id, household_id, name, type, currency, balance, is_shared)
  values (bank, hh, 'India bank', 'checking', 'INR', 0, true);
  insert into accounts (id, household_id, name, type, currency, balance, is_shared, scheme, principal, interest_rate_pct, balance_as_of)
  values (ppf, hh, 'PPF', 'investment', 'INR', 0, true, 'ppf', 100000, 12, '2026-04-10T12:00:00+04:00');

  -- Rupee transfers keep their rupees on both sides.
  r := record_transfer(hh, bank, ppf, 2000, '2026-05-03', null, true, null, 'INR', 50000);
  select currency, native_amount, amount into side from transactions where id = (r ->> 'from_transaction_id')::uuid;
  if (side.currency <> 'INR' or side.native_amount <> -50000 or side.amount <> -2000) is not false then
    raise exception 'ppf FAILED: the rupee transfer''s out side is % % (% AED)', side.currency, side.native_amount, side.amount;
  end if;
  perform record_transfer(hh, bank, ppf, 400, '2026-06-20', null, true, null, 'INR', 10000);

  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2027-05-15', null);
  if (v.balance <> 180184 or v.building <> 1784) is not false then
    raise exception 'ppf FAILED: balance % with % building, expected 180184 with 1784', v.balance, v.building;
  end if;
  -- Maturing on 1 May 2027, April's 1,784 is added then and nothing after.
  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2027-09-15', date '2027-05-01');
  if (v.balance <> 180184 or v.building <> 0) is not false then
    raise exception 'ppf FAILED: after maturity balance % with % building, expected 180184 with 0', v.balance, v.building;
  end if;
  -- Maturing on 31 March 2027, March earns its 1,600 and the year's 18,400 is
  -- added once: on the day, the day after and a year on (SHR-416). The day
  -- before, March has not ended and is not counted.
  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2027-03-30', date '2027-03-31');
  if (v.balance <> 176800 or v.building <> 16800) is not false then
    raise exception 'ppf FAILED: the day before a 31 March maturity, balance % with % building, expected 176800 with 16800', v.balance, v.building;
  end if;
  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2027-03-31', date '2027-03-31');
  if (v.balance <> 178400 or v.building <> 0) is not false then
    raise exception 'ppf FAILED: on a 31 March maturity, balance % with % building, expected 178400 with 0', v.balance, v.building;
  end if;
  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2027-04-01', date '2027-03-31');
  if (v.balance <> 178400 or v.building <> 0) is not false then
    raise exception 'ppf FAILED: the day after a 31 March maturity, balance % with % building, expected 178400 with 0', v.balance, v.building;
  end if;
  select * into v from private.ppf_value(ppf, 100000, date '2026-04-10', 12, date '2028-04-01', date '2027-03-31');
  if (v.balance <> 178400 or v.building <> 0) is not false then
    raise exception 'ppf FAILED: a year after a 31 March maturity, balance % with % building, expected 178400 with 0', v.balance, v.building;
  end if;

  -- Editing a rupee transfer sets its rupees too.
  perform update_transfer((select id from transaction_links where from_transaction_id = (r ->> 'from_transaction_id')::uuid), 2400, '2026-05-03', null, 60000);
  select native_amount into side from transactions where id = (r ->> 'to_transaction_id')::uuid;
  if (side.native_amount <> 60000) is not false then
    raise exception 'ppf FAILED: an edited rupee transfer kept % rupees', side.native_amount;
  end if;

  -- A transfer recorded in AED between the two rupee accounts (from before
  -- transfers kept rupees) is edited in AED: a note-only edit keeps both
  -- sides as they were, and rupees on it are refused (SHR-417).
  r := record_transfer(hh, bank, ppf, 300, '2026-07-01');
  perform update_transfer((select id from transaction_links where from_transaction_id = (r ->> 'from_transaction_id')::uuid), 300, '2026-07-01', 'Yearly deposit');
  if (exists (select 1 from transactions where id in ((r ->> 'from_transaction_id')::uuid, (r ->> 'to_transaction_id')::uuid)
              and (currency <> 'AED' or native_amount is not null or abs(amount) <> 300 or note is distinct from 'Yearly deposit'))) is not false then
    raise exception 'ppf FAILED: a note-only edit of an AED transfer between rupee accounts changed its amount or currency';
  end if;
  begin
    perform update_transfer((select id from transaction_links where from_transaction_id = (r ->> 'from_transaction_id')::uuid), 12, '2026-07-01', null, 300);
    raise exception 'ppf FAILED: rupees were written on an AED transfer';
  exception when check_violation then null;
  end;

  -- A deposit re-values the account at once, whatever today is: anchored
  -- yesterday, a deposit today is in the balance.
  update accounts set principal = 100000, balance_as_of = now() - interval '1 day' where id = ppf;
  perform record_transfer(hh, bank, ppf, 200, household_today(), null, true, null, 'INR', 5000);
  select balance into now_balance from accounts where id = ppf;
  if (now_balance < 105000) is not false then
    raise exception 'ppf FAILED: a deposit today left the balance at %', now_balance;
  end if;

  -- A bot balance proposal, All unchanged included, leaves a PPF account
  -- alone: confirming it would move the passbook's day past the deposits
  -- and drop them (SHR-416).
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id)
  values ('cdcdcdcd-0000-4000-8000-0000000000f3', hh, '22222222-2222-2222-2222-222222222222', 'account_balances',
          jsonb_build_object('items', jsonb_build_array(jsonb_build_object('account_id', ppf, 'name', 'PPF', 'old_balance', now_balance, 'new_balance', now_balance))), 1001);
  r := apply_bot_proposal('cdcdcdcd-0000-4000-8000-0000000000f3', '22222222-2222-2222-2222-222222222222');
  if (jsonb_array_length(r -> 'applied') <> 0 or r -> 'skipped' -> 0 ->> 'reason' <> 'unavailable') is not false then
    raise exception 'ppf FAILED: a bot balance proposal for a PPF account gave %', r;
  end if;
  if ((select balance from accounts where id = ppf) <> now_balance
      or (select balance_as_of from accounts where id = ppf) > now() - interval '1 day') is not false then
    raise exception 'ppf FAILED: a bot balance proposal moved the PPF account''s passbook';
  end if;
  -- The proposal marked this transaction's balance changes as the bot's,
  -- and this file is one transaction: later cases are not the bot's.
  perform set_config('rokda.balance_source', '', true);
  perform set_config('rokda.balance_member', '', true);

  begin
    update recurring set transfer_to_account_id = '99999999-9999-9999-9999-99999999000b'
    where id = (select id from recurring where household_id = hh limit 1);
    if found then
      raise exception 'ppf FAILED: a bill was pointed at another household''s account';
    end if;
  exception when foreign_key_violation then null;
  end;
  raise notice 'ppf ok: by its rules from the passbook, deposits re-value it, transfers in rupees';
end $$;

-- A holding's cost is its units at their average price, in its own currency,
-- converted the way its value is: AED as is, USD at the peg, INR at the
-- household's current rate. No rate, no AED cost. Without units, the cost is
-- what a person entered. A rate change moves rupee holdings' cost and value,
-- and is not a reprice.
do $$
declare
  h1 constant uuid := 'c0570000-0000-0000-0000-000000000001';
  h2 constant uuid := 'c0570000-0000-0000-0000-000000000002';
  h3 constant uuid := 'c0570000-0000-0000-0000-000000000003';
  h4 constant uuid := 'c0570000-0000-0000-0000-000000000004';
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  inv numeric;
  val numeric;
  priced timestamptz;
begin
  update households set inr_per_aed = 25 where id = hh;
  insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, current_price, value_aed, invested_value_aed, priced_at) values
    (h1, hh, 'Rupee share', 'india_equity', 'INR', 10, 1000, 1100, 440, 999, '2026-10-01T10:00:00Z'),
    (h2, hh, 'Dollar share', 'us_equity', 'USD', 2, 100, 110, 807.95, 1, null),
    (h3, hh, 'Dirham fund', 'uae_equity', 'AED', 3, 50, null, 150, 1, null),
    (h4, hh, 'Manual fund', 'india_mf', 'INR', null, null, null, 500, 450, null);

  -- A typed-in cost is replaced where units and an average price exist.
  select invested_value_aed into inv from holdings where id = h1;
  if (inv <> 400.00) is not false then raise exception 'holding cost FAILED: rupee cost is %, expected 400.00 (10 x 1000 / 25)', inv; end if;
  select invested_value_aed into inv from holdings where id = h2;
  if (inv <> 734.50) is not false then raise exception 'holding cost FAILED: dollar cost is %, expected 734.50 (2 x 100 x 3.6725)', inv; end if;
  select invested_value_aed into inv from holdings where id = h3;
  if (inv <> 150.00) is not false then raise exception 'holding cost FAILED: dirham cost is %, expected 150.00', inv; end if;
  select invested_value_aed into inv from holdings where id = h4;
  if (inv <> 450) is not false then raise exception 'holding cost FAILED: a cost entered without units was overwritten (got %)', inv; end if;

  -- Buying more moves the cost with the units.
  update holdings set quantity = 12, avg_price = 1050 where id = h1;
  select invested_value_aed into inv from holdings where id = h1;
  if (inv <> 504.00) is not false then raise exception 'holding cost FAILED: after a purchase the cost is %, expected 504.00', inv; end if;

  -- The rate moves: cost and value follow it; priced_at does not.
  update households set inr_per_aed = 28 where id = hh;
  select invested_value_aed, value_aed, priced_at into inv, val, priced from holdings where id = h1;
  if (inv <> 450.00) is not false then raise exception 'holding cost FAILED: cost did not follow the rate (got %, expected 450.00)', inv; end if;
  if (val <> 471.43) is not false then raise exception 'holding cost FAILED: value did not follow the rate (got %, expected 471.43 = 12 x 1100 / 28)', val; end if;
  if (priced is distinct from '2026-10-01T10:00:00Z'::timestamptz) is not false then
    raise exception 'holding cost FAILED: a rate change moved priced_at to %', priced;
  end if;
  select invested_value_aed into inv from holdings where id = h4;
  if (inv <> 450) is not false then raise exception 'holding cost FAILED: a rate change rewrote an entered cost (got %)', inv; end if;
  select invested_value_aed into inv from holdings where id = h2;
  if (inv <> 734.50) is not false then raise exception 'holding cost FAILED: a rupee rate change touched a dollar holding (got %)', inv; end if;

  -- No rate: the rupee cost is unknown, never 1:1, and the value is kept.
  update households set inr_per_aed = null where id = hh;
  select invested_value_aed, value_aed into inv, val from holdings where id = h1;
  if (inv is not null) is not false then raise exception 'holding cost FAILED: with no rate the rupee cost is % instead of unknown', inv; end if;
  if (val <> 471.43) is not false then raise exception 'holding cost FAILED: clearing the rate changed the value to %', val; end if;

  update households set inr_per_aed = 26 where id = hh;
  delete from holdings where id in (h1, h2, h3, h4);
  raise notice 'holding cost ok: units x average price, at the peg or the current rate, unknown without one';
end $$;

-- Policies and plans: a reminder in rupees keeps its rupee figure and an AED
-- amount that follows the household's rate; one in rupees is refused until a
-- rate exists; an end date cannot come before the schedule starts. A dated
-- lump sum is a lump sum. A category can be marked as stopping with work.
do $$
declare
  aed numeric;
begin
  update households set inr_per_aed = null where id = '11111111-1111-1111-1111-111111111111';
  begin
    insert into recurring (household_id, name, amount, currency, native_amount, cadence, next_due_date)
    values ('11111111-1111-1111-1111-111111111111', 'LIC', 0, 'INR', -89554, 'yearly', '2026-11-11');
    raise exception 'policies FAILED: a rupee reminder was accepted with no rate';
  exception when check_violation then null;
  end;
  update households set inr_per_aed = 26 where id = '11111111-1111-1111-1111-111111111111';
  insert into recurring (id, household_id, name, amount, currency, native_amount, cadence, next_due_date, ends_on)
  values ('efefefef-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'LIC', 0, 'INR', -89554, 'yearly', '2026-11-11', '2034-11-11');
  select amount into aed from recurring where id = 'efefefef-0000-0000-0000-000000000001';
  if (aed <> -3444.38) is not false then
    raise exception 'policies FAILED: ₹89,554 at 26 became % AED', aed;
  end if;
  update households set inr_per_aed = 25 where id = '11111111-1111-1111-1111-111111111111';
  select amount into aed from recurring where id = 'efefefef-0000-0000-0000-000000000001';
  if (aed <> -3582.16) is not false then
    raise exception 'policies FAILED: the AED amount did not follow the new rate (got %)', aed;
  end if;
  update recurring set amount = -1 where id = 'efefefef-0000-0000-0000-000000000001';
  select amount into aed from recurring where id = 'efefefef-0000-0000-0000-000000000001';
  if (aed <> -3582.16) is not false then
    raise exception 'policies FAILED: an AED amount written over a rupee reminder stuck (got %)', aed;
  end if;
  begin
    insert into recurring (household_id, name, amount, currency, native_amount, cadence, next_due_date)
    values ('11111111-1111-1111-1111-111111111111', 'Half', -5, 'AED', -5, 'monthly', '2026-10-01');
    raise exception 'policies FAILED: an AED reminder carried a second amount';
  exception when check_violation then null;
  end;
  begin
    insert into recurring (household_id, name, amount, cadence, next_due_date, ends_on)
    values ('11111111-1111-1111-1111-111111111111', 'Backwards', -5, 'monthly', '2026-10-01', '2026-09-01');
    raise exception 'policies FAILED: a schedule ending before it starts was accepted';
  exception when check_violation then null;
  end;
  insert into independence_income (household_id, name, kind, amount, in_year, currency)
  values ('11111111-1111-1111-1111-111111111111', 'LIC A maturity', 'lump_sum', 4350000, 2044, 'INR');
  begin
    insert into independence_income (household_id, name, kind, amount, in_year)
    values ('11111111-1111-1111-1111-111111111111', 'Pension', 'yearly', 1000, 2044);
    raise exception 'policies FAILED: a yearly income was given a calendar year';
  exception when check_violation then null;
  end;
  update categories set stops_after_work = true where household_id = '11111111-1111-1111-1111-111111111111';
  raise notice 'policies ok: rupee reminders follow the rate, schedules end, dated lump sums, stopping categories';
end $$;

-- Balance check-in: one per household per month, and a switch that is on
-- unless turned off.
do $$
declare
  enabled boolean;
begin
  insert into brief_sends (household_id, kind, period_key) values ('11111111-1111-1111-1111-111111111111', 'balance_checkin', '2026-09');
  begin
    insert into brief_sends (household_id, kind, period_key) values ('11111111-1111-1111-1111-111111111111', 'balance_checkin', '2026-09');
    raise exception 'balance check-in FAILED: the same month was recorded twice';
  exception when unique_violation then null;
  end;
  begin
    insert into brief_sends (household_id, kind, period_key) values ('11111111-1111-1111-1111-111111111111', 'daily', '2026-09-01');
    raise exception 'balance check-in FAILED: an unknown kind was accepted';
  exception when check_violation then null;
  end;
  insert into telegram_notification_prefs (household_id) values ('11111111-1111-1111-1111-111111111111')
  on conflict (household_id) do nothing;
  select balance_checkin_enabled into enabled from telegram_notification_prefs where household_id = '11111111-1111-1111-1111-111111111111';
  if (enabled is not true) is not false then
    raise exception 'balance check-in FAILED: the check-in is not on by default';
  end if;
  raise notice 'balance check-in ok: once a month, on by default';
end $$;

-- Category owner: a member of the same household, or null for shared.
do $$
declare
  cat uuid;
begin
  insert into categories (household_id, name, kind, owner_member_id)
  values ('11111111-1111-1111-1111-111111111111', 'Own car', 'expense', '22222222-2222-2222-2222-222222222222')
  returning id into cat;
  begin
    insert into households (id, name) values ('11111111-1111-1111-1111-11111111aaaa', 'Other');
    insert into household_members (id, household_id, display_name)
    values ('22222222-2222-2222-2222-22222222aaaa', '11111111-1111-1111-1111-11111111aaaa', 'Stranger');
    update categories set owner_member_id = '22222222-2222-2222-2222-22222222aaaa' where id = cat;
    raise exception 'category owner FAILED: a member of another household owned a category';
  exception when foreign_key_violation then null;
  end;
  if ((select owner_member_id from categories where id = cat) is distinct from '22222222-2222-2222-2222-222222222222') is not false then
    raise exception 'category owner FAILED: the owner was not kept';
  end if;
  raise notice 'category owner ok: same-household members only';
end $$;

-- Intake dates: a date the message did not give is marked as a guess, and an
-- entry is taken as dated unless the bot says otherwise.
do $$
declare
  guessed boolean;
begin
  insert into intake (household_id, source, raw_text, parsed_date)
  values ('11111111-1111-1111-1111-111111111111', 'telegram', 'AED 20 at Cafe', '2026-09-29')
  returning date_guessed into guessed;
  if (guessed is distinct from false) is not false then
    raise exception 'intake date FAILED: a new entry was taken as undated (got %)', guessed;
  end if;
  insert into intake (household_id, source, raw_text, parsed_date, date_guessed)
  values ('11111111-1111-1111-1111-111111111111', 'telegram', 'AED 30 at Shop', '2026-09-29', true)
  returning date_guessed into guessed;
  if (guessed is not true) is not false then
    raise exception 'intake date FAILED: the guess was not kept';
  end if;
  raise notice 'intake date ok: dated unless marked a guess';
end $$;

-- The household's day, and rupee balances that follow the rate.
--
-- household_today() is Dubai's date at any moment. Fixed deposits accrue to
-- it and a transaction saved with no date takes it, whatever zone the session
-- is in. Between them the two zones below disagree with Dubai's date at every
-- hour (UTC-12 before 16:00 Dubai, UTC+14 from 14:00), so a return to
-- current_date fails here whenever this runs. A rupee account follows its own
-- household's rate, has no AED value without one, and is not edited by a new
-- one; a dollar account stays on the peg.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  other_hh constant uuid := 'acacacac-0000-0000-0000-000000000001';
  rupee constant uuid := 'acacacac-0000-0000-0000-000000000002';
  dollar constant uuid := 'acacacac-0000-0000-0000-000000000003';
  theirs constant uuid := 'acacacac-0000-0000-0000-000000000004';
  growing constant uuid := 'acacacac-0000-0000-0000-000000000005';
  maturing constant uuid := 'acacacac-0000-0000-0000-000000000006';
  backdated constant timestamptz := '2026-01-01 00:00:00+00';
  saved_tz text := current_setting('timezone');
  session_zone text;
  aed numeric;
  touched timestamptz;
  bal numeric;
  fd_state text;
  dated date;
begin
  if (household_today('2026-09-15 21:30:00+00') <> date '2026-09-16') is not false then
    raise exception 'household day FAILED: 01:30 in Dubai on the 16th was dated %', household_today('2026-09-15 21:30:00+00');
  end if;
  if (household_today('2026-09-15 19:30:00+00') <> date '2026-09-15') is not false then
    raise exception 'household day FAILED: 23:30 in Dubai on the 15th was dated %', household_today('2026-09-15 19:30:00+00');
  end if;

  insert into accounts (id, household_id, name, type, balance, principal, interest_rate_pct, compounding, opened_date, maturity_date, is_shared)
  values
    (growing, hh, 'Deposit', 'fd', 0, 10000, 3.65, 'simple', household_today() - 100, household_today() + 265, true),
    (maturing, hh, 'Deposit ending today', 'fd', 0, 10000, 3.65, 'simple', household_today() - 365, household_today(), true);

  foreach session_zone in array array['Etc/GMT+12', 'Pacific/Kiritimati'] loop
    perform set_config('timezone', session_zone, true);
    -- What fd-accrual does every night: a no-op write the trigger re-values.
    update accounts set fd_status = 'active' where id in (growing, maturing);
    select balance into bal from accounts where id = growing;
    if (bal <> 10100) is not false then
      raise exception 'household day FAILED: 100 days of 10,000 at 3.65%% came to % with the session in %', bal, session_zone;
    end if;
    select balance, fd_status into bal, fd_state from accounts where id = maturing;
    if (fd_state <> 'matured' or bal <> 10365) is not false then
      raise exception 'household day FAILED: a deposit maturing today was % at % with the session in %', fd_state, bal, session_zone;
    end if;
    insert into transactions (household_id, account_id, amount, is_shared)
    values (hh, '33333333-3333-3333-3333-333333333333', -1, true)
    returning occurred_at into dated;
    if (dated <> household_today()) is not false then
      raise exception 'household day FAILED: a transaction with no date was dated % with the session in %', dated, session_zone;
    end if;
  end loop;
  perform set_config('timezone', saved_tz, true);

  insert into households (id, name, inr_per_aed) values (other_hh, 'Other household', 30);
  insert into accounts (id, household_id, name, type, currency, balance, is_shared)
  values (theirs, other_hh, 'Their rupee account', 'savings', 'INR', 30000, true);

  update households set inr_per_aed = 20 where id = hh;
  insert into accounts (id, household_id, name, type, currency, balance, is_shared)
  values
    (rupee, hh, 'Rupee savings', 'savings', 'INR', 100000, true),
    (dollar, hh, 'Dollar account', 'checking', 'USD', 1000, true);
  select balance_aed into aed from accounts where id = rupee;
  if (aed <> 5000) is not false then
    raise exception 'rupee rate FAILED: 100,000 rupees at 20 became % AED', aed;
  end if;

  -- now() is fixed for the whole transaction, so backdate the last edit (with
  -- triggers off) to be able to see whether a later write moves it.
  perform set_config('session_replication_role', 'replica', true);
  update accounts set updated_at = backdated where id = rupee;
  perform set_config('session_replication_role', 'origin', true);

  update households set inr_per_aed = 25 where id = hh;
  select balance_aed, updated_at into aed, touched from accounts where id = rupee;
  if (aed <> 4000) is not false then
    raise exception 'rupee rate FAILED: the AED value did not follow the new rate (got %)', aed;
  end if;
  if (touched <> backdated) is not false then
    raise exception 'rupee rate FAILED: a new rate counted as an edit (updated_at %)', touched;
  end if;
  if ((select balance_aed from accounts where id = dollar) <> 3672.50) is not false then
    raise exception 'rupee rate FAILED: a dollar account moved off the peg';
  end if;
  if ((select balance_aed from accounts where id = theirs) <> 1000) is not false then
    raise exception 'rupee rate FAILED: another household''s rupee account followed this household''s rate';
  end if;

  update households set inr_per_aed = null where id = hh;
  select balance_aed into aed from accounts where id = rupee;
  if (aed is not null) is not false then
    raise exception 'rupee rate FAILED: with no rate, a rupee balance was valued at % AED', aed;
  end if;

  update accounts set name = 'Rupee savings, renamed' where id = rupee;
  if ((select updated_at from accounts where id = rupee) = backdated) is not false then
    raise exception 'rupee rate FAILED: renaming an account no longer counts as an edit';
  end if;

  update households set inr_per_aed = 25 where id = hh;
  raise notice 'household day ok: Dubai''s date for deposits and undated transactions; rupee accounts follow their own household''s rate, are unknown without one, and are not edited by it';
end $$;

-- The membership helpers live in private, out of the API schema, and every
-- policy is still bound to them there. The move relies on PostgreSQL storing
-- the function a policy calls by OID, so this checks the result rather than
-- trusting the mechanism: no policy may call the public names (now
-- invoker-rights wrappers), anon must reach neither, and the two roles
-- policies run as must keep EXECUTE.
do $$
declare
  n int;
  receipts text;
begin
  select count(*) into n
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'private'
    and p.proname in ('is_household_member', 'is_household_owner')
    and p.prosecdef
    and p.proconfig @> array['search_path=""'];
  if (n <> 2) is not false then
    raise exception 'helpers FAILED: % of 2 membership helpers are SECURITY DEFINER in private with an empty search_path', n;
  end if;

  if (exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname in ('is_household_member', 'is_household_owner') and p.prosecdef
  )) is not false then
    raise exception 'helpers FAILED: a SECURITY DEFINER membership helper is still in the API schema';
  end if;

  -- pg_policies prints a function's schema only when its bare name would not
  -- resolve to it, and the bare names now resolve to the public wrappers. So
  -- a policy bound to private reads "private.is_household_...(", and one
  -- bound to a wrapper reads the bare name.
  select count(*) into n from pg_policies
  where concat_ws(' ', qual, with_check) ~ '(^|[^.[:alnum:]_])is_household_(member|owner)\(';
  if (n <> 0) is not false then
    raise exception 'helpers FAILED: % policies call the public wrappers rather than private.*', n;
  end if;

  select count(*) into n from pg_policies
  where concat_ws(' ', qual, with_check) ~ 'private\.(is_household_(member|owner)|my_household_ids)\(';
  if (n < 50) is not false then
    raise exception 'helpers FAILED: only % policies call the private helpers; the move lost some', n;
  end if;

  select qual into receipts from pg_policies
  where schemaname = 'storage' and policyname = 'household members can read their receipt photos';
  if (receipts is null or receipts not like '%private.is_household_member(%') is not false then
    raise exception 'helpers FAILED: the receipt bucket policy does not call private.is_household_member() (%)', receipts;
  end if;

  if (has_schema_privilege('anon', 'private', 'usage')
     or has_function_privilege('anon', 'private.is_household_member(uuid)', 'execute')
     or has_function_privilege('anon', 'private.is_household_owner(uuid)', 'execute')
     or has_function_privilege('anon', 'private.my_household_ids()', 'execute')
     or has_function_privilege('anon', 'public.is_household_member(uuid)', 'execute')
     or has_function_privilege('anon', 'public.is_household_owner(uuid)', 'execute')) is not false then
    raise exception 'helpers FAILED: anon can reach a membership helper';
  end if;

  if (not (has_schema_privilege('authenticated', 'private', 'usage')
      and has_function_privilege('authenticated', 'private.is_household_member(uuid)', 'execute')
      and has_function_privilege('authenticated', 'private.is_household_owner(uuid)', 'execute')
      and has_function_privilege('authenticated', 'private.my_household_ids()', 'execute')
      and has_function_privilege('service_role', 'private.is_household_member(uuid)', 'execute')
      and has_function_privilege('service_role', 'private.is_household_owner(uuid)', 'execute'))) is not false then
    raise exception 'helpers FAILED: authenticated or service_role lost EXECUTE on a helper every policy calls';
  end if;

  raise notice 'helpers ok: membership helpers are private definer functions, every policy calls them there, anon reaches neither';
end $$;

-- One household per Rokda: create_household() keeps the shape the helpers
-- have (definer rights, nothing on its path) and stays out of anon's reach.
do $$
begin
  if (not exists (
    select 1 from pg_proc
    where oid = 'public.create_household(text, text)'::regprocedure
      and prosecdef
      and proconfig @> array['search_path=""']
  )) is not false then
    raise exception 'one-household FAILED: create_household() is not SECURITY DEFINER with an empty search_path';
  end if;
  if (has_function_privilege('anon', 'public.create_household(text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.create_household(text, text)', 'execute')) is not false then
    raise exception 'one-household FAILED: create_household() grants changed';
  end if;
  raise notice 'one-household ok: create_household() is a definer function with an empty path, for signed-in callers only';
end $$;

-- Balance history: every change to an entered balance is kept, with the
-- figure it replaced and where it came from. Fixed deposits, whose balance is
-- recomputed daily, are not.
insert into accounts (id, household_id, name, type, balance, is_shared)
values ('abcd0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'History bank', 'checking', 1000, true),
       ('abcd0000-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111', 'History card', 'credit_card', 200, true);
insert into accounts (id, household_id, name, type, balance, is_shared, principal, interest_rate_pct, compounding, opened_date, maturity_date)
values ('abcd0000-0000-4000-8000-000000000003', '11111111-1111-1111-1111-111111111111', 'History deposit', 'fd', 0, true, 10000, 5, 'simple', date '2026-01-01', date '2027-01-01');
do $$
declare n int; e record;
begin
  select * into e from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001';
  if (e.old_balance is not null or e.new_balance <> 1000 or e.source <> 'system' or e.member_id is not null) is not false then
    raise exception 'balance history FAILED: opening an account recorded %', row_to_json(e);
  end if;

  update accounts set balance = 1250.50, balance_as_of = '2026-10-01T08:00:00Z' where id = 'abcd0000-0000-4000-8000-000000000001';
  -- Not a balance change: nothing recorded.
  update accounts set name = 'History bank (renamed)' where id = 'abcd0000-0000-4000-8000-000000000001';
  update accounts set balance = 1250.50 where id = 'abcd0000-0000-4000-8000-000000000001';
  select count(*) into n from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001';
  if (n <> 2) is not false then raise exception 'balance history FAILED: % events for one opening and one change, expected 2', n; end if;
  select * into e from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001' order by id desc limit 1;
  if (e.old_balance <> 1000 or e.new_balance <> 1250.50 or e.old_balance_as_of is not null
     or e.new_balance_as_of <> '2026-10-01T08:00:00Z'::timestamptz or e.source <> 'system') is not false then
    raise exception 'balance history FAILED: a change was recorded as %', row_to_json(e);
  end if;

  update accounts set fd_status = 'active' where id = 'abcd0000-0000-4000-8000-000000000003';
  select count(*) into n from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000003';
  if (n <> 0) is not false then raise exception 'balance history FAILED: a fixed deposit''s computed balance was recorded % times', n; end if;

  -- A signed-in member is the app, and is named.
  perform set_config('request.jwt.claim.sub', '0c000000-0000-4000-8000-00000000000c', true);
  insert into auth.users (id, email) values ('0c000000-0000-4000-8000-00000000000c', 'history@example.test');
  update household_members set user_id = '0c000000-0000-4000-8000-00000000000c' where id = '22222222-2222-2222-2222-222222222222';
  update accounts set balance = 1300 where id = 'abcd0000-0000-4000-8000-000000000001';
  select * into e from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001' order by id desc limit 1;
  if (e.source <> 'app' or e.member_id is distinct from '22222222-2222-2222-2222-222222222222') is not false then
    raise exception 'balance history FAILED: a member''s change was recorded as %', row_to_json(e);
  end if;
  update household_members set user_id = null where id = '22222222-2222-2222-2222-222222222222';
  perform set_config('request.jwt.claim.sub', '', true);

  -- Deleting an account takes its history with it: an account opened and
  -- changed once has two events, and none outlive it.
  delete from accounts where id = 'abcd0000-0000-4000-8000-000000000003';
  insert into accounts (id, household_id, name, type, balance, is_shared)
  values ('abcd0000-0000-4000-8000-000000000004', '11111111-1111-1111-1111-111111111111', 'Short-lived', 'checking', 10, true);
  update accounts set balance = 20 where id = 'abcd0000-0000-4000-8000-000000000004';
  select count(*) into n from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000004';
  if (n <> 2) is not false then raise exception 'balance history FAILED: % events before the delete, expected 2', n; end if;
  delete from accounts where id = 'abcd0000-0000-4000-8000-000000000004';
  select count(*) into n from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000004';
  if (n <> 0) is not false then raise exception 'balance history FAILED: % events outlived their account', n; end if;
  raise notice 'balance history ok: openings and changes recorded with their source, renames and deposits not';
end $$;

-- A proposal from the bot is applied once, only for its own member, only to
-- balances still at the figure the member was shown, and within its expiry.
insert into goals (id, household_id, name, target_amount)
values ('99999999-9999-9999-9999-99999999000d', '99999999-9999-9999-9999-999999999999', 'Their goal', 1000);
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, source_ref)
values
  ('abcd0000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'account_balances',
   jsonb_build_object('items', jsonb_build_array(
     jsonb_build_object('account_id', 'abcd0000-0000-4000-8000-000000000001', 'name', 'History bank', 'old_balance', 1300, 'new_balance', 1400),
     -- Shown as 150, but it is 200 now: changed since, so left alone.
     jsonb_build_object('account_id', 'abcd0000-0000-4000-8000-000000000002', 'name', 'History card', 'old_balance', 150, 'new_balance', 175),
     -- Another household's account, planted in the payload.
     jsonb_build_object('account_id', '99999999-9999-9999-9999-99999999000b', 'name', 'Other card', 'old_balance', 0, 'new_balance', 999)
   )), 1001, '9100001'),
  ('abcd0000-0000-4000-8000-0000000000a2', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'goal_contribution',
   jsonb_build_object('goal_id', '55555555-5555-5555-5555-555555550001', 'goal_name', 'House', 'amount', 750, 'occurred_at', '2026-10-02'), 1001, '9100002'),
  -- The same message the bot already recorded directly before proposals
  -- existed (source_ref 9000002, above).
  ('abcd0000-0000-4000-8000-0000000000a3', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'goal_contribution',
   jsonb_build_object('goal_id', '55555555-5555-5555-5555-555555550001', 'goal_name', 'House', 'amount', 500), 1001, '9000002'),
  -- A goal of another household.
  ('abcd0000-0000-4000-8000-0000000000a4', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'goal_contribution',
   jsonb_build_object('goal_id', '99999999-9999-9999-9999-99999999000d', 'amount', 10), 1001, null);
insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, created_at, expires_at)
values ('abcd0000-0000-4000-8000-0000000000a5', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'account_balances',
        jsonb_build_object('items', jsonb_build_array(jsonb_build_object('account_id', 'abcd0000-0000-4000-8000-000000000001', 'old_balance', 1400, 'new_balance', 1))),
        1001, now() - interval '2 days', now() - interval '1 day');
do $$
declare r jsonb; again jsonb; n int; e record; bal numeric;
begin
  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a1', '99999999-9999-9999-9999-99999999000a');
  if (r ->> 'outcome' <> 'not_yours') is not false then raise exception 'bot proposal FAILED: another member applied a proposal (%)', r; end if;
  if ((select status from bot_proposals where id = 'abcd0000-0000-4000-8000-0000000000a1') <> 'proposed') is not false then
    raise exception 'bot proposal FAILED: a refused confirmation changed the proposal';
  end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a1', '22222222-2222-2222-2222-222222222222');
  if (r ->> 'outcome' <> 'applied' or jsonb_array_length(r -> 'applied') <> 1 or jsonb_array_length(r -> 'skipped') <> 2) is not false then
    raise exception 'bot proposal FAILED: applying gave %', r;
  end if;
  select balance into bal from accounts where id = 'abcd0000-0000-4000-8000-000000000001';
  if (bal <> 1400) is not false then raise exception 'bot proposal FAILED: the balance is %, expected 1400', bal; end if;
  select balance into bal from accounts where id = 'abcd0000-0000-4000-8000-000000000002';
  if (bal <> 200) is not false then raise exception 'bot proposal FAILED: a balance changed since it was shown was overwritten (%)', bal; end if;
  select balance into bal from accounts where id = '99999999-9999-9999-9999-99999999000b';
  if (bal <> 0) is not false then raise exception 'bot proposal FAILED: another household''s account was changed (%)', bal; end if;
  if (not exists (select 1 from jsonb_array_elements(r -> 'skipped') x where x ->> 'reason' = 'changed' and (x ->> 'balance')::numeric = 200)) is not false then
    raise exception 'bot proposal FAILED: the skipped item does not say what the balance is now (%)', r;
  end if;
  select * into e from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001' order by id desc limit 1;
  if (e.source <> 'bot' or e.member_id is distinct from '22222222-2222-2222-2222-222222222222' or e.old_balance <> 1300 or e.new_balance <> 1400) is not false then
    raise exception 'bot proposal FAILED: the change was recorded as %', row_to_json(e);
  end if;

  again := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a1', '22222222-2222-2222-2222-222222222222');
  if (again ->> 'outcome' <> 'applied' or again -> 'result' -> 'applied' <> r -> 'applied') is not false then
    raise exception 'bot proposal FAILED: a second yes did not repeat the first answer (%)', again;
  end if;
  select count(*) into n from account_balance_events where account_id = 'abcd0000-0000-4000-8000-000000000001' and source = 'bot';
  if (n <> 1) is not false then raise exception 'bot proposal FAILED: a second yes changed the balance again (% bot events)', n; end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a2', '22222222-2222-2222-2222-222222222222');
  select count(*) into n from goal_contributions where source_ref = '9100002' and amount = 750 and occurred_at = date '2026-10-02';
  if (r ->> 'outcome' <> 'applied' or n <> 1) is not false then raise exception 'bot proposal FAILED: a goal contribution gave % (% rows)', r, n; end if;
  perform apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a2', '22222222-2222-2222-2222-222222222222');
  select count(*) into n from goal_contributions where source_ref = '9100002';
  if (n <> 1) is not false then raise exception 'bot proposal FAILED: a second yes recorded the contribution again'; end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a3', '22222222-2222-2222-2222-222222222222');
  select count(*) into n from goal_contributions where goal_id = '55555555-5555-5555-5555-555555550001' and source_ref = '9000002';
  if (n <> 1 or (r -> 'applied' -> 0 ->> 'already_recorded')::boolean is not true) is not false then
    raise exception 'bot proposal FAILED: a message the bot had already recorded was recorded again (% rows, %)', n, r;
  end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a4', '22222222-2222-2222-2222-222222222222');
  if (jsonb_array_length(r -> 'applied') <> 0 or jsonb_array_length(r -> 'skipped') <> 1) is not false then
    raise exception 'bot proposal FAILED: a contribution to another household''s goal gave %', r;
  end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000a5', '22222222-2222-2222-2222-222222222222');
  select balance into bal from accounts where id = 'abcd0000-0000-4000-8000-000000000001';
  if (r ->> 'outcome' <> 'expired' or bal <> 1400
     or (select status from bot_proposals where id = 'abcd0000-0000-4000-8000-0000000000a5') <> 'expired') is not false then
    raise exception 'bot proposal FAILED: an expired proposal gave % and left the balance at %', r, bal;
  end if;

  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000ff', '22222222-2222-2222-2222-222222222222');
  if (r ->> 'outcome' <> 'not_found') is not false then raise exception 'bot proposal FAILED: an unknown proposal gave %', r; end if;

  -- A decided proposal records when; an open one does not.
  begin
    insert into bot_proposals (household_id, member_id, kind, payload, chat_id, status)
    values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'goal_contribution', '{}', 1001, 'applied');
    raise exception 'bot proposal FAILED: a proposal was decided without a time';
  exception
    when check_violation then null;
  end;
  -- One proposal per Telegram update.
  begin
    insert into bot_proposals (household_id, member_id, kind, payload, chat_id, source_ref)
    values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'goal_contribution', '{}', 1001, '9100002');
    raise exception 'bot proposal FAILED: one update proposed twice';
  exception
    when unique_violation then null;
  end;
  raise notice 'bot proposal ok: applied once, by its member, to unchanged balances in its household, until it expires';
end $$;

do $$
begin
  if (not exists (
    select 1 from pg_proc
    where oid = 'public.apply_bot_proposal(uuid, uuid)'::regprocedure
      and prosecdef
      and proconfig @> array['search_path=""']
  )) is not false then
    raise exception 'bot proposal FAILED: apply_bot_proposal() is not SECURITY DEFINER with an empty search_path';
  end if;
  if (has_function_privilege('anon', 'public.apply_bot_proposal(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.apply_bot_proposal(uuid, uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.apply_bot_proposal(uuid, uuid)', 'execute')) is not false then
    raise exception 'bot proposal FAILED: apply_bot_proposal() is callable by someone other than the bot';
  end if;
  raise notice 'bot proposal ok: only service_role can apply a proposal';
end $$;

-- An autopay bill confirmed over Telegram is recorded once: one expense on the
-- bill's account and category, dated its due date, whoever confirms it, how
-- many times, or whether it was also logged another way.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  m1 constant uuid := '22222222-2222-2222-2222-222222222222';
  m2 constant uuid := 'a7000000-0000-4000-8000-000000000002';
  bank constant uuid := 'a7000000-0000-4000-8000-0000000000b1';
  cat constant uuid := 'a7000000-0000-4000-8000-0000000000c1';
  emi constant uuid := 'a7000000-0000-4000-8000-0000000000e1';
  r jsonb;
  n int;
  t transactions%rowtype;
begin
  insert into household_members (id, household_id, display_name) values (m2, hh, 'Partner');
  insert into accounts (id, household_id, name, type, balance, is_shared) values (bank, hh, 'Bank', 'checking', 10000, true);
  insert into categories (id, household_id, name, kind) values (cat, hh, 'Car EMI', 'expense');
  insert into recurring (id, household_id, name, account_id, category_id, is_shared, amount, cadence, next_due_date, autopay)
  values (emi, hh, 'Car EMI', bank, cat, true, -2000, 'monthly', '2026-10-03', true);

  -- The new kind is accepted; anything else still is not.
  begin
    insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m1, 'something_else', '{}', 1);
    raise exception 'autopay FAILED: an unknown proposal kind was accepted';
  exception when check_violation then null;
  end;

  -- The same question, asked of both members.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, source_ref) values
    ('a7000000-0000-4000-8000-0000000000f1', hh, m1, 'autopay_payment',
     jsonb_build_object('recurring_id', emi, 'name', 'Car EMI', 'amount', 2000, 'due_date', '2026-10-03', 'next_due', '2026-11-03', 'asked_message_ids', '[11, 12]'::jsonb),
     1001, 'autopay:emi:2026-10-03:m1'),
    ('a7000000-0000-4000-8000-0000000000f2', hh, m2, 'autopay_payment',
     jsonb_build_object('recurring_id', emi, 'name', 'Car EMI', 'amount', 2000, 'due_date', '2026-10-03', 'next_due', '2026-11-03'),
     1002, 'autopay:emi:2026-10-03:m2');

  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f1', m1);
  if (r ->> 'outcome' <> 'applied' or (r -> 'applied' -> 0 ->> 'already_recorded')::boolean) is not false then
    raise exception 'autopay FAILED: confirming gave %', r;
  end if;
  select * into t from transactions where id = (r -> 'applied' -> 0 ->> 'transaction_id')::uuid;
  if (t.amount <> -2000 or t.account_id <> bank or t.category_id <> cat or t.occurred_at <> '2026-10-03' or t.kind <> 'expense'
     or t.merchant <> 'Car EMI' or t.needs_review or not t.is_shared) is not false then
    raise exception 'autopay FAILED: recorded as %', row_to_json(t);
  end if;

  -- A second "yes" repeats the answer; the other member's question is closed.
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f1', m1);
  if (r ->> 'outcome' <> 'applied' or r -> 'result' is null) is not false then raise exception 'autopay FAILED: a second yes gave %', r; end if;
  if ((select status from bot_proposals where id = 'a7000000-0000-4000-8000-0000000000f2') <> 'expired') is not false then
    raise exception 'autopay FAILED: the other member''s question stayed open';
  end if;
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f2', m2);
  if (r ->> 'outcome' <> 'expired') is not false then raise exception 'autopay FAILED: answering the closed question gave %', r; end if;
  select count(*) into n from transactions where account_id = bank and category_id = cat;
  if (n <> 1) is not false then raise exception 'autopay FAILED: % transactions for one bill', n; end if;

  -- Logged by hand for November (a pasted SMS): a "yes" records nothing more.
  insert into transactions (household_id, account_id, category_id, amount, occurred_at, is_shared, merchant)
  values (hh, bank, cat, -2010, '2026-11-04', true, 'BANK SMS');
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, source_ref) values
    ('a7000000-0000-4000-8000-0000000000f3', hh, m1, 'autopay_payment',
     jsonb_build_object('recurring_id', emi, 'name', 'Car EMI', 'amount', 2000, 'due_date', '2026-11-03'), 1001, 'autopay:emi:2026-11-03:m1');
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f3', m1);
  if (not (r -> 'applied' -> 0 ->> 'already_recorded')::boolean) is not false then raise exception 'autopay FAILED: a logged bill was recorded again (%)', r; end if;
  select count(*) into n from transactions where account_id = bank and category_id = cat;
  if (n <> 2) is not false then raise exception 'autopay FAILED: % transactions after a logged month, expected 2', n; end if;

  -- An amount the member gave is the amount recorded.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, source_ref) values
    ('a7000000-0000-4000-8000-0000000000f4', hh, m1, 'autopay_payment',
     jsonb_build_object('recurring_id', emi, 'name', 'Car EMI', 'amount', 2050, 'due_date', '2026-12-03'), 1001, 'autopay:emi:2026-12-03:m1');
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f4', m1);
  if ((select amount from transactions where occurred_at = '2026-12-03' and account_id = bank) <> -2050) is not false then
    raise exception 'autopay FAILED: the amount given was not the amount recorded (%)', r;
  end if;

  -- A bill with no account, or one from another household, records nothing.
  update recurring set account_id = null where id = emi;
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('a7000000-0000-4000-8000-0000000000f5', hh, m1, 'autopay_payment', jsonb_build_object('recurring_id', emi, 'amount', 2000, 'due_date', '2027-01-03'), 1001),
    ('a7000000-0000-4000-8000-0000000000f6', hh, m1, 'autopay_payment', jsonb_build_object('recurring_id', gen_random_uuid(), 'amount', 2000, 'due_date', '2027-01-03'), 1001);
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f5', m1);
  if (jsonb_array_length(r -> 'applied') <> 0 or r -> 'skipped' -> 0 ->> 'reason' <> 'unavailable') is not false then raise exception 'autopay FAILED: a bill with no account gave %', r; end if;
  r := apply_bot_proposal('a7000000-0000-4000-8000-0000000000f6', m1);
  if (jsonb_array_length(r -> 'applied') <> 0) is not false then raise exception 'autopay FAILED: an unknown bill gave %', r; end if;
  select count(*) into n from transactions where category_id = cat;
  if (n <> 3) is not false then raise exception 'autopay FAILED: % transactions, expected 3', n; end if;

  delete from bot_proposals where id::text like 'a7000000-%';
  delete from transactions where category_id = cat;
  delete from recurring where id = emi;
  delete from categories where id = cat;
  delete from accounts where id = bank;
  delete from household_members where id = m2;
  raise notice 'autopay ok: a confirmed bill is recorded once, at the amount given, and never on top of one already logged';
end $$;

-- A card statement is recorded once, waits until it is closed with a time,
-- and its period cannot end before it starts. The statement question is on by
-- default. merchant_category_counts() groups a household's own expenses and
-- only the bot can call it.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  m1 constant uuid := '22222222-2222-2222-2222-222222222222';
  card constant uuid := 'a8000000-0000-4000-8000-0000000000c1';
  fuel constant uuid := 'a8000000-0000-4000-8000-0000000000f1';
  wash constant uuid := 'a8000000-0000-4000-8000-0000000000f2';
  enabled boolean;
  n int;
  r record;
  paged text;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared, statement_day, due_day)
  values (card, hh, 'Bank card', 'credit_card', 0, true, 28, 22);

  insert into statement_reconciliations (household_id, account_id, statement_date, period_start, due_date)
  values (hh, card, '2026-09-28', '2026-08-29', '2026-10-22');
  if ((select status from statement_reconciliations where account_id = card) <> 'waiting') is not false then
    raise exception 'statements FAILED: a new statement is not waiting';
  end if;
  begin
    insert into statement_reconciliations (household_id, account_id, statement_date, period_start) values (hh, card, '2026-09-28', '2026-08-29');
    raise exception 'statements FAILED: the same statement was recorded twice';
  exception when unique_violation then null;
  end;
  begin
    insert into statement_reconciliations (household_id, account_id, statement_date, period_start) values (hh, card, '2026-08-28', '2026-09-01');
    raise exception 'statements FAILED: a period that ends before it starts was accepted';
  exception when check_violation then null;
  end;
  begin
    update statement_reconciliations set status = 'confirmed' where account_id = card;
    raise exception 'statements FAILED: a statement was closed without saying when';
  exception when check_violation then null;
  end;
  begin
    update statement_reconciliations set closed_at = now() where account_id = card;
    raise exception 'statements FAILED: a waiting statement carried a closing time';
  exception when check_violation then null;
  end;
  begin
    update statement_reconciliations set status = 'settled', closed_at = now() where account_id = card;
    raise exception 'statements FAILED: an unknown status was accepted';
  exception when check_violation then null;
  end;
  update statement_reconciliations set status = 'confirmed', closed_at = now(), closed_by_member_id = m1 where account_id = card;
  -- A question is found by its chat and message together, never by the
  -- message id alone: each chat numbers its own messages. Only the bot
  -- writes where it asked (SHR-414), so these writes are made as the bot.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  update statement_reconciliations set asked_prompts = '[{"chat_id": 501, "message_id": 42, "member_id": "x"}]' where account_id = card;
  if (not exists (select 1 from statement_reconciliations where account_id = card and asked_prompts @> '[{"chat_id": 501, "message_id": 42}]')) is not false then
    raise exception 'statements FAILED: a question is not found by its chat and message';
  end if;
  if (exists (select 1 from statement_reconciliations where account_id = card and asked_prompts @> '[{"chat_id": 502, "message_id": 42}]')) is not false then
    raise exception 'statements FAILED: the same message id in another chat was taken for the question';
  end if;
  begin
    update statement_reconciliations set asked_prompts = '{"chat_id": 501}' where account_id = card;
    raise exception 'statements FAILED: asked_prompts accepted something other than a list';
  exception when check_violation then null;
  end;
  perform set_config('request.jwt.claim.role', '', true);
  begin
    insert into statement_reconciliations (household_id, account_id, statement_date, period_start)
    values ('33333333-3333-3333-3333-333333333333', card, '2026-07-28', '2026-06-29');
    raise exception 'statements FAILED: a statement was filed under another household''s card';
  exception when foreign_key_violation then null;
  end;

  insert into telegram_notification_prefs (household_id) values (hh) on conflict (household_id) do nothing;
  select statement_enabled into enabled from telegram_notification_prefs where household_id = hh;
  if (enabled is not true) is not false then raise exception 'statements FAILED: the statement question is not on by default'; end if;
  -- Autopay questions have their own switch (the review of the whole revamp), on by default.
  select autopay_enabled into enabled from telegram_notification_prefs where household_id = hh;
  if (enabled is not true) is not false then raise exception 'telegram prefs FAILED: the autopay question is not on by default'; end if;

  insert into categories (id, household_id, name, kind) values (fuel, hh, 'Fuel', 'expense'), (wash, hh, 'Car Wash', 'expense');
  insert into transactions (household_id, account_id, category_id, amount, occurred_at, is_shared, merchant, kind) values
    (hh, card, fuel, -100, '2026-01-01', true, 'EPPCO SITE 1077', 'expense'),
    (hh, card, fuel, -100, '2026-02-01', true, 'EPPCO SITE 1077', 'expense'),
    (hh, card, wash, -30, '2026-03-01', true, 'EPPCO SITE 1077', 'expense'),
    (hh, card, fuel, 20, '2026-03-02', true, 'EPPCO SITE 1077', 'refund'),
    (hh, card, null, -10, '2026-03-03', true, 'EPPCO SITE 1077', 'expense');
  select count(*) into n from merchant_category_counts(hh) where merchant = 'EPPCO SITE 1077';
  if (n <> 2) is not false then raise exception 'statements FAILED: % merchant/category pairs, expected 2', n; end if;
  select * into r from merchant_category_counts(hh) where category_id = fuel;
  if (r.uses <> 2 or r.last_used <> '2026-02-01') is not false then raise exception 'statements FAILED: fuel counted as % uses, last %', r.uses, r.last_used; end if;
  -- The bot reads it in pages. Pairs last used on the same day come in
  -- merchant and category order, so pages of two read every pair once
  -- (SHR-435). Grouped by hashing, as the planner may group a long history,
  -- the old order by day alone returned ALPHA, MID, ZED, MID.
  insert into transactions (household_id, account_id, category_id, amount, occurred_at, is_shared, merchant, kind) values
    (hh, card, fuel, -5, '2026-04-01', true, 'ZED', 'expense'),
    (hh, card, wash, -5, '2026-04-01', true, 'MID', 'expense'),
    (hh, card, fuel, -5, '2026-04-01', true, 'MID', 'expense'),
    (hh, card, fuel, -5, '2026-04-01', true, 'ALPHA', 'expense');
  perform set_config('enable_sort', 'off', true);
  select string_agg(merchant || '/' || case category_id when fuel then 'fuel' else 'wash' end, ' | ' order by page, pos) into paged from (
    select 1 as page, * from (select * from merchant_category_counts(hh) with ordinality as f(merchant, category_id, uses, last_used, pos) limit 2 offset 0) a
    union all
    select 2, * from (select * from merchant_category_counts(hh) with ordinality as f(merchant, category_id, uses, last_used, pos) limit 2 offset 2) b
    union all
    select 3, * from (select * from merchant_category_counts(hh) with ordinality as f(merchant, category_id, uses, last_used, pos) limit 2 offset 4) c
  ) pages;
  perform set_config('enable_sort', 'on', true);
  if (paged <> 'ALPHA/fuel | MID/fuel | MID/wash | ZED/fuel | EPPCO SITE 1077/wash | EPPCO SITE 1077/fuel') is not false then
    raise exception 'statements FAILED: merchant history paged as %', paged;
  end if;
  if (has_function_privilege('authenticated', 'merchant_category_counts(uuid)', 'execute')
     or has_function_privilege('anon', 'merchant_category_counts(uuid)', 'execute')) is not false then
    raise exception 'statements FAILED: merchant_category_counts() is callable by someone other than the bot';
  end if;

  delete from transactions where account_id = card;
  delete from categories where id in (fuel, wash);
  delete from statement_reconciliations where account_id = card;
  delete from accounts where id = card;
  raise notice 'statements ok: one record per statement, closed with a time, asked by default; merchant history counted for the bot only, in a stable order';
end $$;

-- updated_at moves on every direct edit, including one that does not send it
-- (the transaction editor never did, SHR-307), and not when another trigger
-- re-values a row: a rupee bill following the rate was not edited.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  acct constant uuid := 'a9000000-0000-4000-8000-0000000000a1';
  tx constant uuid := 'a9000000-0000-4000-8000-0000000000b1';
  bill constant uuid := 'a9000000-0000-4000-8000-0000000000c1';
  backdated constant timestamptz := '2000-01-01T00:00:00Z';
  missing text;
  touched timestamptz;
begin
  select string_agg(c.table_name, ', ') into missing
  from information_schema.columns c
  where c.table_schema = 'public' and c.column_name = 'updated_at' and c.table_name <> 'accounts'
    and not exists (
      select 1 from information_schema.triggers t
      where t.event_object_schema = 'public' and t.event_object_table = c.table_name
        and t.action_statement = 'EXECUTE FUNCTION touch_updated_at()' and t.event_manipulation = 'UPDATE'
    );
  if (missing is not null) is not false then
    raise exception 'updated_at FAILED: no touch_updated_at trigger on %', missing;
  end if;

  insert into accounts (id, household_id, name, type, balance, is_shared) values (acct, hh, 'Touch account', 'checking', 0, true);
  insert into transactions (id, household_id, account_id, amount, occurred_at, is_shared, kind) values (tx, hh, acct, -75, '2026-10-01', true, 'expense');
  insert into recurring (id, household_id, name, amount, currency, native_amount, cadence, next_due_date, is_shared)
  values (bill, hh, 'Rupee bill', -1, 'INR', -2500, 'monthly', '2026-11-01', true);

  -- now() is fixed for the whole transaction, so backdate the last edit (with
  -- triggers off) to be able to see whether a later write moves it.
  perform set_config('session_replication_role', 'replica', true);
  update transactions set updated_at = backdated where id = tx;
  update recurring set updated_at = backdated where id = bill;
  perform set_config('session_replication_role', 'origin', true);

  update transactions set note = 'edited' where id = tx;
  select updated_at into touched from transactions where id = tx;
  if (touched <> now()) is not false then raise exception 'updated_at FAILED: an edit left a transaction at %', touched; end if;

  -- A writer that sends its own time is overruled: the database's clock decides.
  update transactions set updated_at = backdated, note = 'again' where id = tx;
  select updated_at into touched from transactions where id = tx;
  if (touched <> now()) is not false then raise exception 'updated_at FAILED: a sent updated_at of % was kept', touched; end if;

  update households set inr_per_aed = 31 where id = hh;
  select updated_at into touched from recurring where id = bill;
  if (touched <> backdated) is not false then raise exception 'updated_at FAILED: following the rupee rate moved a bill to %', touched; end if;
  update recurring set name = 'Rupee bill renamed' where id = bill;
  select updated_at into touched from recurring where id = bill;
  if (touched <> now()) is not false then raise exception 'updated_at FAILED: renaming a bill left it at %', touched; end if;

  delete from recurring where id = bill;
  delete from transactions where id = tx;
  delete from accounts where id = acct;
  raise notice 'updated_at ok: every direct edit moves it, a trigger-side re-valuation does not';
end $$;

-- Every foreign key in public has an index whose leading columns are the
-- foreign key's own columns, in order, so removing a referenced row never
-- scans the referencing table. A partial index does not count: it cannot
-- serve every row the foreign key touches.
do $$
declare
  missing text;
begin
  select string_agg(format('%s.%s', c.conrelid::regclass, c.conname), ', ' order by 1) into missing
  from pg_constraint c
  where c.contype = 'f'
    and c.connamespace = 'public'::regnamespace
    and not exists (
      select 1 from pg_index i
      where i.indrelid = c.conrelid
        and i.indpred is null
        and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey
    );
  if (missing is not null) is not false then
    raise exception 'fk indexes FAILED: no covering index for %', missing;
  end if;
  raise notice 'fk indexes ok: every public foreign key has a covering index';
end $$;

-- A backup record names what was done and how it went, and nothing else.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into backup_records (household_id, kind, result, done_on) values (hh, 'export', 'passed', '2026-10-01');
  begin
    insert into backup_records (household_id, kind, result, done_on) values (hh, 'snapshot', 'passed', '2026-10-01');
    raise exception 'backups FAILED: an unknown kind was recorded';
  exception when check_violation then null;
  end;
  begin
    insert into backup_records (household_id, kind, result, done_on) values (hh, 'export', 'maybe', '2026-10-01');
    raise exception 'backups FAILED: an unknown result was recorded';
  exception when check_violation then null;
  end;
  begin
    insert into backup_records (household_id, kind, result, done_on, note) values (hh, 'export', 'passed', '2026-10-01', repeat('x', 2001));
    raise exception 'backups FAILED: an oversized note was recorded';
  exception when check_violation then null;
  end;
  begin
    insert into backup_records (household_id, kind, result) values (hh, 'export', 'passed');
    raise exception 'backups FAILED: a record without a day was accepted';
  exception when not_null_violation then null;
  end;
  if (has_function_privilege('authenticated', 'set_backup_record_author()', 'execute')) is not false then
    raise exception 'backups FAILED: the author trigger function is callable through the API';
  end if;
  delete from backup_records where household_id = hh;
  raise notice 'backups ok: kind, result, day and note size are enforced';
end $$;


-- The second-step rule is part of both membership helpers, runs with the
-- definer's rights (to read auth.mfa_factors), and is closed to anon.
do $$
begin
  if (pg_get_functiondef('private.is_household_member(uuid)'::regprocedure) not like '%private.mfa_satisfied()%'
     or pg_get_functiondef('private.my_household_ids()'::regprocedure) not like '%private.mfa_satisfied()%'
     or pg_get_functiondef('private.is_household_owner(uuid)'::regprocedure) not like '%private.mfa_satisfied()%') is not false then
    raise exception 'two-step FAILED: a membership helper does not check the second step';
  end if;
  if (not (select prosecdef from pg_proc where oid = 'private.mfa_satisfied()'::regprocedure)) is not false then
    raise exception 'two-step FAILED: mfa_satisfied() cannot read auth.mfa_factors as its caller';
  end if;
  if (has_function_privilege('anon', 'private.mfa_satisfied()', 'execute')) is not false then
    raise exception 'two-step FAILED: anon can call mfa_satisfied()';
  end if;
  raise notice 'two-step ok: both membership helpers check the second step';
end $$;

-- Transfers: two sides, one link, the same amount out of one account and into
-- another. The rules are checked at commit; `set constraints all immediate`
-- runs them now, so each case can be tested inside this transaction.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  savings constant uuid := '33333333-3333-3333-3333-33333333aaaa';
  made jsonb;
  link uuid;
  out_id uuid;
  in_id uuid;
  n int;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values (savings, hh, 'Test savings', 'savings', 0, true);

  made := record_transfer(hh, savings, card, 250, date '2026-10-01', 'Card payment');
  link := (made ->> 'link_id')::uuid;
  out_id := (made ->> 'from_transaction_id')::uuid;
  in_id := (made ->> 'to_transaction_id')::uuid;
  set constraints all immediate;
  set constraints all deferred;
  select count(*) into n from transactions where id in (out_id, in_id) and kind = 'transfer';
  if (n <> 2 or (select amount from transactions where id = out_id) <> -250 or (select amount from transactions where id = in_id) <> 250) is not false then
    raise exception 'transfers FAILED: record_transfer did not write -250 out and +250 in';
  end if;

  -- One side changed on its own breaks the pair.
  begin
    update transactions set amount = -240 where id = out_id;
    set constraints all immediate;
    raise exception 'transfers FAILED: the sides were allowed to differ';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    update transactions set kind = 'expense' where id = out_id;
    set constraints all immediate;
    raise exception 'transfers FAILED: one side stopped being a transfer while linked';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    delete from transactions where id = in_id;
    set constraints all immediate;
    raise exception 'transfers FAILED: one side was deleted and the other kept';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- Both sides together.
  perform update_transfer(link, 300, date '2026-10-02', 'Card payment, corrected');
  set constraints all immediate;
  set constraints all deferred;
  if ((select amount from transactions where id = in_id) <> 300 or (select occurred_at from transactions where id = out_id) <> date '2026-10-02') is not false then
    raise exception 'transfers FAILED: update_transfer did not change both sides';
  end if;

  -- Unlinked: an expense out and income in, each with the change in its history.
  perform unlink_transfer(link);
  set constraints all immediate;
  set constraints all deferred;
  if ((select kind from transactions where id = out_id) <> 'expense' or (select kind from transactions where id = in_id) <> 'income'
     or exists (select 1 from transaction_links where id = link)) is not false then
    raise exception 'transfers FAILED: unlink_transfer did not leave an expense and an income';
  end if;
  select count(*) into n from transaction_edits where transaction_id in (out_id, in_id) and field = 'kind' and old_value = 'Transfer';
  if (n <> 2) is not false then raise exception 'transfers FAILED: unlinking was not recorded in the edit history'; end if;

  -- And linked again.
  link := (link_transfer(out_id, in_id) ->> 'link_id')::uuid;
  set constraints all immediate;
  set constraints all deferred;

  -- A pair that doesn't balance, or sits on one account, can't be linked.
  insert into transactions (id, household_id, account_id, amount, occurred_at, is_shared)
  values ('44444444-4444-4444-4444-4444444444a1', hh, card, -80, '2026-10-03', true),
         ('44444444-4444-4444-4444-4444444444a2', hh, savings, 75, '2026-10-03', true),
         ('44444444-4444-4444-4444-4444444444a3', hh, card, 80, '2026-10-03', true);
  begin
    perform link_transfer('44444444-4444-4444-4444-4444444444a1', '44444444-4444-4444-4444-4444444444a2');
    set constraints all immediate;
    raise exception 'transfers FAILED: 80 out and 75 in were linked';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    perform link_transfer('44444444-4444-4444-4444-4444444444a1', '44444444-4444-4444-4444-4444444444a3');
    set constraints all immediate;
    raise exception 'transfers FAILED: two records on one account were linked';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    perform record_transfer(hh, card, card, 10, date '2026-10-03');
    raise exception 'transfers FAILED: a transfer from an account to itself was recorded';
  exception when invalid_parameter_value then null;
  end;

  -- Deleting the transfer takes both sides and the link.
  perform delete_transfer(link);
  set constraints all immediate;
  set constraints all deferred;
  if (exists (select 1 from transactions where id in (out_id, in_id)) or exists (select 1 from transaction_links where id = link)) is not false then
    raise exception 'transfers FAILED: delete_transfer left something behind';
  end if;

  if (has_function_privilege('authenticated', 'check_transfer(uuid)', 'execute')
     or has_function_privilege('authenticated', 'set_transaction_link_author()', 'execute')
     or has_function_privilege('anon', 'record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric, uuid)', 'execute')) is not false then
    raise exception 'transfers FAILED: an internal function is callable through the API';
  end if;

  delete from transactions where id in ('44444444-4444-4444-4444-4444444444a1', '44444444-4444-4444-4444-4444444444a2', '44444444-4444-4444-4444-4444444444a3');
  delete from accounts where id = savings;
  raise notice 'transfers ok: both sides, one link, equal amounts on two accounts, kept together through edit, unlink and delete';
end $$;


-- A new transfer saved again after its answer was lost (SHR-431): the app
-- names it when its form opens, and a save sent again with that name writes
-- the form as it now stands onto the pair already there. Another name, for
-- the same money moved again, is a pair of its own.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  savings constant uuid := '33333333-3333-3333-3333-33333333aaaa';
  named constant uuid := '44444444-4444-4444-4444-4444444444d1';
  first jsonb;
  again jsonb;
  other jsonb;
  n int;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values (savings, hh, 'Test savings', 'savings', 0, true);

  first := record_transfer(hh, savings, card, 250, date '2026-10-01', 'Card payment', p_transfer_id => named);
  if ((first ->> 'link_id')::uuid <> named) is not false then
    raise exception 'transfer named on open FAILED: the link did not take the name it was given';
  end if;
  again := record_transfer(hh, savings, card, 260, date '2026-10-02', 'Card payment, corrected', p_transfer_id => named);
  set constraints all immediate;
  set constraints all deferred;
  if (again <> first) is not false then
    raise exception 'transfer named on open FAILED: the repeat answered % rather than the first pair %', again, first;
  end if;
  select count(*) into n from transactions where account_id = savings;
  if (n <> 1) is not false then raise exception 'transfer named on open FAILED: the repeat left % records on the new account, not 1', n; end if;
  if ((select amount from transactions where id = (first ->> 'from_transaction_id')::uuid) <> -260
      or (select amount from transactions where id = (first ->> 'to_transaction_id')::uuid) <> 260
      or (select occurred_at from transactions where id = (first ->> 'to_transaction_id')::uuid) <> date '2026-10-02'
      or (select note from transactions where id = (first ->> 'from_transaction_id')::uuid) <> 'Card payment, corrected') is not false then
    raise exception 'transfer named on open FAILED: the repeat did not write the form as it stood onto the first pair';
  end if;

  -- The repeat is checked as a first save is.
  begin
    perform record_transfer(hh, card, card, 260, date '2026-10-02', p_transfer_id => named);
    raise exception 'transfer named on open FAILED: a repeat moved the pair onto one account';
  exception when invalid_parameter_value then null;
  end;

  other := record_transfer(hh, savings, card, 260, date '2026-10-02', 'Card payment, corrected', p_transfer_id => '44444444-4444-4444-4444-4444444444d2');
  set constraints all immediate;
  set constraints all deferred;
  select count(*) into n from transaction_links where kind = 'transfer' and id in (named, (other ->> 'link_id')::uuid);
  if (n <> 2) is not false then raise exception 'transfer named on open FAILED: the same money moved again under a new name was not recorded'; end if;

  perform delete_transfer(named);
  perform delete_transfer((other ->> 'link_id')::uuid);
  set constraints all immediate;
  set constraints all deferred;
  delete from accounts where id = savings;
  raise notice 'transfer named on open ok: a repeat rewrites the first pair and adds nothing; a new name is a new pair';
end $$;

-- "Make these one transfer" joins two records on their AED, so their rupees can
-- differ, or be on one side only (SHR-447). An edit that sends no rupees keeps
-- each side's own; rupees sent go on both, and are refused beside an AED side.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  india constant uuid := '33333333-3333-3333-3333-33333333aaaa';
  aed_out constant uuid := '44444444-4444-4444-4444-4444444444e1';
  inr_in constant uuid := '44444444-4444-4444-4444-4444444444e2';
  inr_out constant uuid := '44444444-4444-4444-4444-4444444444e3';
  inr_in_2 constant uuid := '44444444-4444-4444-4444-4444444444e4';
  mixed uuid;
  uneven uuid;
  got text;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared) values (india, hh, 'India bank', 'savings', 'INR', 0, true);
  insert into transactions (id, household_id, account_id, amount, currency, native_amount, occurred_at, is_shared)
  values (aed_out, hh, card, -2000, 'AED', null, '2026-10-01', true), (inr_in, hh, india, 2000, 'INR', 50000, '2026-10-01', true),
         (inr_out, hh, card, -400, 'INR', -10100, '2026-10-01', true), (inr_in_2, hh, india, 400, 'INR', 10000, '2026-10-01', true);
  mixed := (link_transfer(aed_out, inr_in) ->> 'link_id')::uuid;
  uneven := (link_transfer(inr_out, inr_in_2) ->> 'link_id')::uuid;

  perform update_transfer(mixed, 2100, date '2026-10-01');
  perform update_transfer(uneven, 400, date '2026-10-02');
  set constraints all immediate;
  set constraints all deferred;
  select string_agg(concat_ws(' ', amount, currency, native_amount), ', ' order by id) into got from transactions where id in (aed_out, inr_in, inr_out, inr_in_2);
  if (got <> '-2100.00 AED, 2100.00 INR 50000.00, -400.00 INR -10100.00, 400.00 INR 10000.00') is not false then
    raise exception 'joined rupees FAILED: with no rupees sent, the sides became %', got;
  end if;

  perform update_transfer(uneven, 480, date '2026-10-02', null, 12000);
  select string_agg(concat_ws(' ', amount, currency, native_amount), ', ' order by id) into got from transactions where id in (inr_out, inr_in_2);
  if (got <> '-480.00 INR -12000.00, 480.00 INR 12000.00') is not false then
    raise exception 'joined rupees FAILED: with 12000 rupees sent, the sides became %', got;
  end if;
  begin
    perform update_transfer(mixed, 2100, date '2026-10-01', null, 52500);
    raise exception 'joined rupees FAILED: rupees were written on an AED side';
  exception when check_violation then null;
  end;

  perform delete_transfer(mixed);
  perform delete_transfer(uneven);
  set constraints all immediate;
  set constraints all deferred;
  delete from accounts where id = india;
  raise notice 'joined rupees ok: each side keeps its own unless new rupees are sent';
end $$;

-- Splits: one transaction, several categories, lines that add up to it. The
-- rules run at commit; `set constraints all immediate` runs them now.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  tx constant uuid := '44444444-4444-4444-4444-4444444444b1';
  groceries constant uuid := '66666666-6666-6666-6666-6666666666b1';
  household constant uuid := '66666666-6666-6666-6666-6666666666b2';
  n int;
  total numeric;
  made jsonb;
begin
  insert into categories (id, household_id, name, kind) values (groceries, hh, 'Split groceries', 'expense'), (household, hh, 'Split household', 'expense');
  insert into transactions (id, household_id, account_id, amount, kind, category_id, occurred_at, is_shared)
  values (tx, hh, card, -500, 'expense', groceries, '2026-10-05', true);

  perform split_transaction(tx, jsonb_build_array(jsonb_build_object('category_id', groceries, 'amount', 400), jsonb_build_object('category_id', household, 'amount', 100)));
  set constraints all immediate;
  set constraints all deferred;
  select count(*), sum(amount) into n, total from transaction_splits where transaction_id = tx;
  if (n <> 2 or total <> -500 or (select category_id from transactions where id = tx) is not null or not (select is_split from transactions where id = tx)) is not false then
    raise exception 'splits FAILED: split_transaction did not leave two lines of -400 and -100 on an uncategorised split';
  end if;

  -- The lines must add up.
  begin
    update transaction_splits set amount = -390 where transaction_id = tx and category_id = groceries;
    set constraints all immediate;
    raise exception 'splits FAILED: lines that no longer add up were kept';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    update transactions set amount = -520 where id = tx;
    set constraints all immediate;
    raise exception 'splits FAILED: the total changed without its lines';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    update transactions set category_id = groceries where id = tx;
    set constraints all immediate;
    raise exception 'splits FAILED: a split transaction took a category of its own';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    perform split_transaction(tx, jsonb_build_array(jsonb_build_object('category_id', groceries, 'amount', 500)));
    raise exception 'splits FAILED: a one-line split was accepted';
  exception when invalid_parameter_value then null;
  end;

  -- The total and its lines change together.
  perform split_transaction(tx, jsonb_build_array(jsonb_build_object('category_id', groceries, 'amount', 420), jsonb_build_object('category_id', household, 'amount', 100)), 520);
  set constraints all immediate;
  set constraints all deferred;
  if ((select amount from transactions where id = tx) <> -520) is not false then raise exception 'splits FAILED: the new total was not saved'; end if;

  -- And back to one category, with the change in the history.
  perform unsplit_transaction(tx, household);
  set constraints all immediate;
  set constraints all deferred;
  if (exists (select 1 from transaction_splits where transaction_id = tx) or (select is_split from transactions where id = tx)
     or (select category_id from transactions where id = tx) <> household) is not false then
    raise exception 'splits FAILED: unsplit_transaction did not leave one category';
  end if;
  select count(*) into n from transaction_edits where transaction_id = tx and field = 'category' and (new_value like 'Split:%' or old_value like 'Split:%');
  if (n < 2) is not false then raise exception 'splits FAILED: splitting and unsplitting were not in the edit history (% rows)', n; end if;

  -- A transfer has no category, so it is never split.
  insert into accounts (id, household_id, name, type, balance, is_shared) values ('33333333-3333-3333-3333-33333333bbbb', hh, 'Split test savings', 'savings', 0, true);
  made := record_transfer(hh, '33333333-3333-3333-3333-33333333bbbb', card, 50, date '2026-10-06');
  begin
    perform split_transaction((made ->> 'from_transaction_id')::uuid, jsonb_build_array(jsonb_build_object('category_id', groceries, 'amount', 30), jsonb_build_object('category_id', household, 'amount', 20)));
    raise exception 'splits FAILED: a transfer was split';
  exception when invalid_parameter_value then null;
  end;
  perform delete_transfer((made ->> 'link_id')::uuid);
  set constraints all immediate;
  set constraints all deferred;
  delete from accounts where id = '33333333-3333-3333-3333-33333333bbbb';

  if (has_function_privilege('authenticated', 'check_split(uuid)', 'execute')
     or has_function_privilege('anon', 'split_transaction(uuid, jsonb, numeric)', 'execute')) is not false then
    raise exception 'splits FAILED: an internal function is callable through the API';
  end if;

  delete from transactions where id = tx;
  delete from categories where id in (groceries, household);
  raise notice 'splits ok: lines add up, same direction, no category of its own, never a transfer, kept together through edit and unsplit';
end $$;



-- Refund links: a refund joined to the purchase it returns, taking its
-- category; the rules run at commit.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  purchase constant uuid := '44444444-4444-4444-4444-4444444444c1';
  refund constant uuid := '44444444-4444-4444-4444-4444444444c2';
  second constant uuid := '44444444-4444-4444-4444-4444444444c3';
  receipt constant uuid := '44444444-4444-4444-4444-4444444444c4';
  back constant uuid := '44444444-4444-4444-4444-4444444444c5';
  groceries constant uuid := '66666666-6666-6666-6666-6666666666c1';
  household constant uuid := '66666666-6666-6666-6666-6666666666c2';
  link uuid;
  n int;
begin
  insert into categories (id, household_id, name, kind) values (groceries, hh, 'Refund groceries', 'expense'), (household, hh, 'Refund household', 'expense');
  insert into transactions (id, household_id, account_id, amount, kind, category_id, merchant, occurred_at, is_shared) values
    (purchase, hh, card, -200, 'expense', groceries, 'Shop', '2026-09-20', true),
    (refund, hh, card, 50, 'refund', null, 'Shop', '2026-10-02', true),
    (second, hh, card, 165, 'refund', null, 'Shop', '2026-10-03', true);

  -- Linked, the refund takes the purchase's category, with both in its history.
  link := (link_refund(purchase, refund) ->> 'link_id')::uuid;
  set constraints all immediate;
  set constraints all deferred;
  if ((select category_id from transactions where id = refund) is distinct from groceries) is not false then
    raise exception 'refund links FAILED: the refund did not take the purchase''s category';
  end if;
  select count(*) into n from transaction_edits where transaction_id = refund and field in ('refund_for', 'category');
  if (n <> 2) is not false then raise exception 'refund links FAILED: linking was not in the refund''s history (% rows)', n; end if;

  -- More back than was paid (beyond 5% for exchange rates) is refused.
  begin
    perform link_refund(purchase, second);
    set constraints all immediate;
    raise exception 'refund links FAILED: refunds of 215 were linked to a purchase of 200';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  update transactions set amount = 155 where id = second;
  perform link_refund(purchase, second);
  set constraints all immediate;
  set constraints all deferred;

  -- One purchase per refund, a refund never before its purchase, and neither
  -- changes kind while linked.
  begin
    insert into transactions (id, household_id, account_id, amount, kind, occurred_at, is_shared) values ('44444444-4444-4444-4444-4444444444c6', hh, card, -10, 'expense', '2026-09-01', true);
    perform link_refund('44444444-4444-4444-4444-4444444444c6', refund);
    raise exception 'refund links FAILED: one refund was linked to two purchases';
  exception when unique_violation then null;
  end;
  begin
    update transactions set occurred_at = '2026-09-19' where id = refund;
    set constraints all immediate;
    raise exception 'refund links FAILED: a refund was dated before its purchase';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    update transactions set kind = 'income' where id = refund;
    set constraints all immediate;
    raise exception 'refund links FAILED: a linked refund became income';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    update transactions set amount = -100 where id = purchase;
    set constraints all immediate;
    raise exception 'refund links FAILED: a purchase was cut below what was refunded on it';
  exception when check_violation then null;
  end;
  set constraints all deferred;
  begin
    perform link_refund(refund, second);
    raise exception 'refund links FAILED: a refund was linked to another refund';
  exception when invalid_parameter_value then null;
  end;

  -- Unlinked, the refund keeps its category; deleting the purchase takes the link.
  perform unlink_refund(link);
  set constraints all immediate;
  set constraints all deferred;
  if (exists (select 1 from transaction_links where id = link) or (select category_id from transactions where id = refund) is distinct from groceries) is not false then
    raise exception 'refund links FAILED: unlinking did not leave the refund as it was';
  end if;
  delete from transactions where id = purchase;
  set constraints all immediate;
  set constraints all deferred;
  if (exists (select 1 from transaction_links where to_transaction_id = second)) is not false then
    raise exception 'refund links FAILED: a deleted purchase left its link';
  end if;

  -- A refund of a split purchase is shared out in proportion, adding up to the cent.
  insert into transactions (id, household_id, account_id, amount, kind, category_id, occurred_at, is_shared) values
    (receipt, hh, card, -300, 'expense', null, '2026-09-20', true),
    (back, hh, card, 100, 'refund', null, '2026-10-02', true);
  perform split_transaction(receipt, jsonb_build_array(jsonb_build_object('category_id', groceries, 'amount', 200), jsonb_build_object('category_id', household, 'amount', 100)));
  perform link_refund(receipt, back);
  set constraints all immediate;
  set constraints all deferred;
  if (not (select is_split from transactions where id = back)
     or (select amount from transaction_splits where transaction_id = back and category_id = groceries) <> 66.67
     or (select amount from transaction_splits where transaction_id = back and category_id = household) <> 33.33) is not false then
    raise exception 'refund links FAILED: a refund of a split purchase was not shared out 66.67 / 33.33';
  end if;

  if (has_function_privilege('authenticated', 'check_refund(uuid)', 'execute')
     or has_function_privilege('anon', 'link_refund(uuid, uuid)', 'execute')) is not false then
    raise exception 'refund links FAILED: an internal function is callable through the API';
  end if;

  delete from transactions where id in (refund, second, receipt, back, '44444444-4444-4444-4444-4444444444c6');
  delete from categories where id in (groceries, household);
  raise notice 'refund links ok: an expense to a refund, one purchase each, never more back than paid, the category followed and shared out';
end $$;


-- Transfers from the bot: recorded on a yes as both sides and a link, once,
-- joining a side already in the ledger rather than copying it.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  member constant uuid := '22222222-2222-2222-2222-222222222222';
  bank constant uuid := '33333333-3333-3333-3333-3333333333d1';
  card constant uuid := '33333333-3333-3333-3333-3333333333d2';
  paid constant uuid := '44444444-4444-4444-4444-4444444444d1';
  r jsonb;
  n int;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values
    (bank, hh, 'Bot transfer bank', 'checking', 0, true),
    (card, hh, 'Bot transfer card', 'credit_card', 0, true);
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, source_ref) values
    ('abcd0000-0000-4000-8000-0000000000d1', hh, member, 'transfer',
     jsonb_build_object('from_account_id', bank, 'to_account_id', card, 'amount', 300, 'occurred_at', '2026-10-10'), 1001, '9200001'),
    ('abcd0000-0000-4000-8000-0000000000d2', hh, member, 'transfer',
     jsonb_build_object('from_account_id', bank, 'to_account_id', card, 'amount', 300, 'occurred_at', '2026-10-11'), 1001, '9200002'),
    ('abcd0000-0000-4000-8000-0000000000d3', hh, member, 'transfer',
     jsonb_build_object('from_account_id', bank, 'to_account_id', card, 'amount', 450, 'occurred_at', '2026-10-13'), 1001, '9200003'),
    ('abcd0000-0000-4000-8000-0000000000d4', hh, member, 'transfer',
     jsonb_build_object('from_account_id', bank, 'to_account_id', '99999999-9999-9999-9999-99999999000b', 'amount', 10, 'occurred_at', '2026-10-13'), 1001, '9200004');

  -- Both sides and the link, checked at commit like any transfer.
  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000d1', member);
  set constraints all immediate;
  set constraints all deferred;
  select count(*) into n from transactions where account_id in (bank, card) and kind = 'transfer' and abs(amount) = 300;
  if (r ->> 'outcome' <> 'applied' or n <> 2 or not exists (
       select 1 from transaction_links l join transactions o on o.id = l.from_transaction_id
       where l.kind = 'transfer' and o.account_id = bank and o.amount = -300)) is not false then
    raise exception 'bot transfers FAILED: a confirmed transfer was not recorded as two sides and a link (%)', r;
  end if;

  -- The same transfer again, a day later, is recognised rather than doubled.
  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000d2', member);
  select count(*) into n from transactions where account_id in (bank, card) and abs(amount) = 300;
  if (n <> 2 or not (r -> 'applied' -> 0 ->> 'already_recorded')::boolean) is not false then
    raise exception 'bot transfers FAILED: a transfer already recorded was recorded again (%)', r;
  end if;

  -- The payment already pasted as an expense becomes the money-out side.
  insert into transactions (id, household_id, account_id, amount, kind, merchant, occurred_at, is_shared)
  values (paid, hh, bank, -450, 'expense', 'Card payment', '2026-10-12', true);
  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000d3', member);
  set constraints all immediate;
  set constraints all deferred;
  select count(*) into n from transactions where account_id = bank and abs(amount) = 450;
  if ((select kind from transactions where id = paid) <> 'transfer' or n <> 1
     or not (r -> 'applied' -> 0 ->> 'joined_out')::boolean
     or not exists (select 1 from transaction_links where kind = 'transfer' and from_transaction_id = paid)
     or not exists (select 1 from transaction_edits where transaction_id = paid and field = 'kind' and new_value = 'Transfer')) is not false then
    raise exception 'bot transfers FAILED: the expense already recorded was not joined as the money-out side (%)', r;
  end if;

  -- Another household's account, planted in the payload, records nothing.
  r := apply_bot_proposal('abcd0000-0000-4000-8000-0000000000d4', member);
  if (jsonb_array_length(r -> 'skipped') <> 1 or exists (select 1 from transactions where account_id = bank and amount = -10)) is not false then
    raise exception 'bot transfers FAILED: a transfer to another household''s account was recorded (%)', r;
  end if;

  delete from transactions where account_id in (bank, card);
  delete from bot_proposals where id::text like 'abcd0000-0000-4000-8000-0000000000d%';
  set constraints all immediate;
  set constraints all deferred;
  delete from accounts where id in (bank, card);
  raise notice 'bot transfers ok: both sides and a link on a yes, never twice, a side already recorded joined, own household only';
end $$;


-- A linked refund keeps its purchase's rules through later edits (QA
-- re-review, 17 October): the cap holds when the refund is edited, and its
-- categories follow the purchase's.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  purchase constant uuid := '44444444-4444-4444-4444-4444444444f1';
  refund constant uuid := '44444444-4444-4444-4444-4444444444f2';
  first_cat constant uuid := '66666666-6666-6666-6666-6666666666f1';
  second_cat constant uuid := '66666666-6666-6666-6666-6666666666f2';
begin
  insert into categories (id, household_id, name, kind) values (first_cat, hh, 'Integrity first', 'expense'), (second_cat, hh, 'Integrity second', 'expense');
  insert into transactions (id, household_id, account_id, amount, kind, category_id, occurred_at, is_shared) values
    (purchase, hh, card, -100, 'expense', first_cat, '2026-09-01', true),
    (refund, hh, card, 20, 'refund', null, '2026-09-10', true);
  perform link_refund(purchase, refund);
  set constraints all immediate;
  set constraints all deferred;

  -- Editing the refund past the cap is refused, as linking past it is.
  begin
    update transactions set amount = 200 where id = refund;
    set constraints all immediate;
    raise exception 'refund integrity FAILED: a linked refund was edited to 200 on a purchase of 100';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- Filing the refund elsewhere on its own is refused.
  begin
    update transactions set category_id = second_cat where id = refund;
    set constraints all immediate;
    raise exception 'refund integrity FAILED: a linked refund was moved to another category';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- Recategorising the purchase moves its refund with it, in the history.
  update transactions set category_id = second_cat where id = purchase;
  set constraints all immediate;
  set constraints all deferred;
  if ((select category_id from transactions where id = refund) is distinct from second_cat) is not false then
    raise exception 'refund integrity FAILED: the refund did not follow its purchase to the new category';
  end if;
  if (not exists (select 1 from transaction_edits where transaction_id = refund and field = 'category' and new_value like '%follows the purchase%')) is not false then
    raise exception 'refund integrity FAILED: following the purchase was not in the refund''s history';
  end if;

  -- Splitting the purchase shares the refund out; changing the refund's
  -- amount shares it out again, adding up to the cent.
  perform split_transaction(purchase, jsonb_build_array(jsonb_build_object('category_id', first_cat, 'amount', 75), jsonb_build_object('category_id', second_cat, 'amount', 25)));
  set constraints all immediate;
  set constraints all deferred;
  if (not (select is_split from transactions where id = refund)
     or (select amount from transaction_splits where transaction_id = refund and category_id = first_cat) <> 15
     or (select amount from transaction_splits where transaction_id = refund and category_id = second_cat) <> 5) is not false then
    raise exception 'refund integrity FAILED: the refund of a split purchase was not shared out 15 / 5';
  end if;
  update transactions set amount = 30 where id = refund;
  set constraints all immediate;
  set constraints all deferred;
  if ((select sum(amount) from transaction_splits where transaction_id = refund) <> 30
     or (select amount from transaction_splits where transaction_id = refund and category_id = first_cat) <> 22.5) is not false then
    raise exception 'refund integrity FAILED: a changed refund amount was not shared out again';
  end if;

  -- Back to one category: the refund follows again.
  perform unsplit_transaction(purchase, first_cat);
  set constraints all immediate;
  set constraints all deferred;
  if ((select is_split from transactions where id = refund) or (select category_id from transactions where id = refund) is distinct from first_cat) is not false then
    raise exception 'refund integrity FAILED: the refund did not follow its purchase back to one category';
  end if;

  delete from transactions where id in (purchase, refund);
  delete from categories where id in (first_cat, second_cat);
  raise notice 'refund integrity ok: the cap holds through edits, and a linked refund follows its purchase''s categories';
end $$;

-- A linked refund's lines match its purchase's to the cent (QA re-check, 17
-- October): re-splitting the refund itself at the same total, or unsplitting
-- it into one of the purchase's categories, is refused; re-splitting the
-- purchase still moves the refund with it.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  purchase constant uuid := '44444444-4444-4444-4444-4444444444f3';
  refund constant uuid := '44444444-4444-4444-4444-4444444444f4';
  first_cat constant uuid := '66666666-6666-6666-6666-6666666666f3';
  second_cat constant uuid := '66666666-6666-6666-6666-6666666666f4';
begin
  insert into categories (id, household_id, name, kind) values (first_cat, hh, 'Allocation first', 'expense'), (second_cat, hh, 'Allocation second', 'expense');
  insert into transactions (id, household_id, account_id, amount, kind, category_id, occurred_at, is_shared) values
    (purchase, hh, card, -100, 'expense', first_cat, '2026-09-01', true),
    (refund, hh, card, 20, 'refund', null, '2026-09-10', true);
  perform split_transaction(purchase, jsonb_build_array(jsonb_build_object('category_id', first_cat, 'amount', 75), jsonb_build_object('category_id', second_cat, 'amount', 25)));
  perform link_refund(purchase, refund);
  set constraints all immediate;
  set constraints all deferred;

  -- The reviewer's case: 15 / 5 redistributed as 5 / 15.
  begin
    perform split_transaction(refund, jsonb_build_array(jsonb_build_object('category_id', first_cat, 'amount', 5), jsonb_build_object('category_id', second_cat, 'amount', 15)));
    set constraints all immediate;
    raise exception 'refund allocation FAILED: a linked refund was re-split 5 / 15 against a 75 / 25 purchase';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- All of it into one of the purchase's categories.
  begin
    perform unsplit_transaction(refund, first_cat);
    set constraints all immediate;
    raise exception 'refund allocation FAILED: a linked refund of a split purchase was filed under one of its categories';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- One line's amount changed by hand.
  begin
    update transaction_splits set amount = 16 where transaction_id = refund and category_id = first_cat;
    update transaction_splits set amount = 4 where transaction_id = refund and category_id = second_cat;
    set constraints all immediate;
    raise exception 'refund allocation FAILED: a linked refund''s lines were changed by hand';
  exception when check_violation then null;
  end;
  set constraints all deferred;

  -- Re-splitting the purchase still takes the refund with it.
  perform split_transaction(purchase, jsonb_build_array(jsonb_build_object('category_id', first_cat, 'amount', 50), jsonb_build_object('category_id', second_cat, 'amount', 50)));
  set constraints all immediate;
  set constraints all deferred;
  if ((select amount from transaction_splits where transaction_id = refund and category_id = first_cat) <> 10
     or (select amount from transaction_splits where transaction_id = refund and category_id = second_cat) <> 10) is not false then
    raise exception 'refund allocation FAILED: the refund did not follow its purchase to 50 / 50';
  end if;

  -- Unlinked, it can be filed any way.
  delete from transaction_links where kind = 'refund' and to_transaction_id = refund;
  perform split_transaction(refund, jsonb_build_array(jsonb_build_object('category_id', first_cat, 'amount', 5), jsonb_build_object('category_id', second_cat, 'amount', 15)));
  set constraints all immediate;
  set constraints all deferred;

  delete from transactions where id in (purchase, refund);
  delete from categories where id in (first_cat, second_cat);
  raise notice 'refund allocation ok: a linked refund''s lines match its purchase''s share to the cent, and follow it when it changes';
end $$;

-- Planning value ranges: the assumptions and a debt's terms stay within what
-- a plan can use, and 0 stays allowed where it is a real answer.
do $$
declare hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into planning_assumptions (household_id) values (hh) on conflict (household_id) do nothing;
  update planning_assumptions
     set nominal_return_pct = 0, inflation_pct = 0, debt_extra_payment = 0,
         custom_nominal_return_pct = null, custom_inflation_pct = null, custom_updated_at = now()
   where household_id = hh;

  begin
    update planning_assumptions set nominal_return_pct = -40 where household_id = hh;
    raise exception 'planning ranges FAILED: a return of -40%% was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set custom_nominal_return_pct = 60 where household_id = hh;
    raise exception 'planning ranges FAILED: a Custom return of 60%% was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set inflation_pct = -100 where household_id = hh;
    raise exception 'planning ranges FAILED: inflation of -100%% was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set custom_inflation_pct = 31 where household_id = hh;
    raise exception 'planning ranges FAILED: Custom inflation of 31%% was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set lean_annual_spend = 0 where household_id = hh;
    raise exception 'planning ranges FAILED: a lean spend of 0 was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set debt_extra_payment = -1 where household_id = hh;
    raise exception 'planning ranges FAILED: a negative extra payment was accepted';
  exception when check_violation then null;
  end;

  -- 0% return and inflation, a 0 extra payment and a blank Custom figure stand.
  if (not exists (select 1 from planning_assumptions where household_id = hh and nominal_return_pct = 0 and inflation_pct = 0 and debt_extra_payment = 0 and custom_inflation_pct is null)) is not false then
    raise exception 'planning ranges FAILED: a 0%% figure or a blank Custom figure was refused';
  end if;

  insert into debts (id, household_id, name, balance, apr_pct, minimum_payment)
  values ('abababab-0000-0000-0000-0000000000d1', hh, 'Family loan', 6000, 0, 0);
  begin
    update debts set apr_pct = -1 where id = 'abababab-0000-0000-0000-0000000000d1';
    raise exception 'planning ranges FAILED: a negative rate was accepted';
  exception when check_violation then null;
  end;
  begin
    update debts set apr_pct = 101 where id = 'abababab-0000-0000-0000-0000000000d1';
    raise exception 'planning ranges FAILED: a rate above 100%% was accepted';
  exception when check_violation then null;
  end;
  begin
    update debts set minimum_payment = -50 where id = 'abababab-0000-0000-0000-0000000000d1';
    raise exception 'planning ranges FAILED: a negative minimum was accepted';
  exception when check_violation then null;
  end;
  begin
    update debts set balance = -1 where id = 'abababab-0000-0000-0000-0000000000d1';
    raise exception 'planning ranges FAILED: a negative balance was accepted';
  exception when check_violation then null;
  end;
  delete from debts where id = 'abababab-0000-0000-0000-0000000000d1';
  raise notice 'planning ranges ok: assumptions and debt terms stay in range, and 0 stands where it is real';
end $$;

-- The saved marker: a row created by another editor holds the database's
-- defaults and says nothing was saved; the assumptions drawer's save says it
-- was (Planning audit, 1.3).
do $$
declare hh constant uuid := '11111111-1111-1111-1111-111111111111';
declare r record;
begin
  delete from planning_assumptions where household_id = hh;
  insert into planning_assumptions (household_id, retirement_year) values (hh, 2050);
  select * into r from planning_assumptions where household_id = hh;
  if (r.nominal_return_pct <> 6 or r.inflation_pct <> 2.5) is not false then
    raise exception 'saved marker FAILED: a new row did not hold the defaults the app shows (%, %)', r.nominal_return_pct, r.inflation_pct;
  end if;
  if (r.assumptions_saved_at is not null) is not false then
    raise exception 'saved marker FAILED: a row the life plan created reads as saved assumptions';
  end if;
  update planning_assumptions set nominal_return_pct = 7, assumptions_saved_at = now() where household_id = hh;
  if ((select assumptions_saved_at from planning_assumptions where household_id = hh) is null) is not false then
    raise exception 'saved marker FAILED: the marker did not keep';
  end if;
  raise notice 'saved marker ok: a row another editor creates holds the defaults and is not saved until the drawer saves';
end $$;

-- The saved payoff order: avalanche or snowball, and nothing else (Planning
-- audit, 1.4).
do $$
declare hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into planning_assumptions (household_id) values (hh) on conflict (household_id) do nothing;
  update planning_assumptions set debt_order = 'snowball' where household_id = hh;
  update planning_assumptions set debt_order = null where household_id = hh;
  begin
    update planning_assumptions set debt_order = 'custom' where household_id = hh;
    raise exception 'debt order FAILED: a custom order was accepted before a rank can be set';
  exception when check_violation then null;
  end;
  raise notice 'debt order ok: avalanche, snowball or blank, and nothing else';
end $$;

-- A goal's done mark and planned monthly amount: a plan is never below
-- nothing, and a done goal reopens (Planning audit, 2.7).
do $$
declare hh constant uuid := '11111111-1111-1111-1111-111111111111';
declare g uuid;
begin
  insert into goals (household_id, name, target_amount) values (hh, 'Trip', 1000) returning id into g;
  if ((select done_at from goals where id = g) is not null or (select planned_monthly from goals where id = g) is not null) is not false then
    raise exception 'goal done and planned FAILED: a new goal reads as done or planned';
  end if;
  update goals set planned_monthly = 0 where id = g;
  update goals set planned_monthly = 250, done_at = now() where id = g;
  update goals set done_at = null where id = g;
  begin
    update goals set planned_monthly = -1 where id = g;
    raise exception 'goal done and planned FAILED: a negative monthly plan was accepted';
  exception when check_violation then null;
  end;
  raise notice 'goal done and planned ok: open by default, a plan of 0 or more, and a done goal reopens';
end $$;

-- The planning basis: budget, recorded or blank, and records counted from
-- the first of a month (Planning audit, 2.9).
do $$
declare hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into planning_assumptions (household_id) values (hh) on conflict (household_id) do nothing;
  if ((select planning_basis from planning_assumptions where household_id = hh) is not null) is not false then
    raise exception 'planning basis FAILED: a row reads as having chosen a basis';
  end if;
  update planning_assumptions set planning_basis = 'budget', records_from = '2026-10-01' where household_id = hh;
  update planning_assumptions set planning_basis = 'recorded', records_from = null where household_id = hh;
  update planning_assumptions set planning_basis = null where household_id = hh;
  begin
    update planning_assumptions set planning_basis = 'forecast' where household_id = hh;
    raise exception 'planning basis FAILED: a basis other than budget or recorded was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set records_from = '2026-10-15' where household_id = hh;
    raise exception 'planning basis FAILED: records counted from the middle of a month';
  exception when check_violation then null;
  end;
  raise notice 'planning basis ok: budget, recorded or blank, from the first of a month';
end $$;

-- Costs that start when work stops: amounts, names, currencies, the rise and
-- the timing are checked at the source (Planning audit, 3.13).
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  c uuid;
begin
  insert into after_work_costs (household_id, name, amount) values (hh, 'Visa fees', 2000) returning id into c;
  if ((select (per_person, rise_pct, starts_after_years, lasts_years, currency) from after_work_costs where id = c)
     is distinct from row(false, 0.00::numeric(5, 2), 0, null::int, 'AED'::text)) is not false then
    raise exception 'after_work_costs FAILED: a new cost is not for the household, level, from the stop, for good, in AED';
  end if;
  insert into after_work_costs (household_id, name, amount, currency, per_person, rise_pct, starts_after_years, lasts_years)
  values (hh, 'Health cover', 30000, 'INR', true, 3.5, 0, 30);
  begin
    insert into after_work_costs (household_id, name, amount) values (hh, 'Nothing', 0);
    raise exception 'after_work_costs FAILED: a zero amount was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into after_work_costs (household_id, name, amount) values (hh, '  ', 100);
    raise exception 'after_work_costs FAILED: a blank name was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into after_work_costs (household_id, name, amount, currency) values (hh, 'Cover', 100, 'EUR');
    raise exception 'after_work_costs FAILED: a currency the app cannot convert was accepted';
  exception when check_violation then null;
  end;
  begin
    update after_work_costs set rise_pct = 12 where id = c;
    raise exception 'after_work_costs FAILED: a rise above 10%% a year was accepted';
  exception when check_violation then null;
  end;
  begin
    update after_work_costs set rise_pct = -1 where id = c;
    raise exception 'after_work_costs FAILED: a falling cost was accepted';
  exception when check_violation then null;
  end;
  begin
    update after_work_costs set starts_after_years = 61 where id = c;
    raise exception 'after_work_costs FAILED: a start beyond 60 years was accepted';
  exception when check_violation then null;
  end;
  begin
    update after_work_costs set lasts_years = 0 where id = c;
    raise exception 'after_work_costs FAILED: a cost lasting no years was accepted';
  exception when check_violation then null;
  end;
  raise notice 'after_work_costs ok: amounts, names, currencies, the rise and the timing are checked';
end $$;

-- A holding's sector comes from the fixed list, and the household's
-- concentration cap is a share above nothing and at most the whole
-- (Planning audit, 4.17).
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  h uuid;
begin
  insert into holdings (household_id, name, asset_class, value_aed) values (hh, 'Sector test', 'us_equity', 1000) returning id into h;
  if ((select sector from holdings where id = h) is not null) is not false then
    raise exception 'holding sector FAILED: a new holding was given a sector';
  end if;
  update holdings set sector = 'technology' where id = h;
  update holdings set sector = 'broad' where id = h;
  update holdings set sector = null where id = h;
  begin
    update holdings set sector = 'Technology' where id = h;
    raise exception 'holding sector FAILED: a sector off the list was accepted';
  exception when check_violation then null;
  end;
  begin
    update holdings set sector = '' where id = h;
    raise exception 'holding sector FAILED: a blank sector was accepted';
  exception when check_violation then null;
  end;
  if ((select concentration_cap_pct from households where id = hh) is not null) is not false then
    raise exception 'concentration cap FAILED: a household starts with a cap';
  end if;
  update households set concentration_cap_pct = 25 where id = hh;
  update households set concentration_cap_pct = 100 where id = hh;
  update households set concentration_cap_pct = null where id = hh;
  begin
    update households set concentration_cap_pct = 0 where id = hh;
    raise exception 'concentration cap FAILED: a cap of nothing was accepted';
  exception when check_violation then null;
  end;
  begin
    update households set concentration_cap_pct = 101 where id = hh;
    raise exception 'concentration cap FAILED: a cap above the whole was accepted';
  exception when check_violation then null;
  end;
  raise notice 'holding sector and concentration cap ok: the list, blank, and a cap between nothing and the whole';
end $$;

-- A note checked once a year: an ordinary note by default, never checked
-- until marked (Planning audit, 4.18).
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  n uuid;
begin
  insert into household_notes (household_id, title) values (hh, 'Protection') returning id into n;
  if ((select (check_yearly, checked_on) from household_notes where id = n) is distinct from row(false, null::date)) is not false then
    raise exception 'yearly check FAILED: a new note is a yearly check, or already checked';
  end if;
  update household_notes set check_yearly = true, checked_on = '2026-10-26' where id = n;
  if ((select checked_on from household_notes where id = n) <> date '2026-10-26') is not false then
    raise exception 'yearly check FAILED: the day it was checked was not kept';
  end if;
  begin
    update household_notes set check_yearly = null where id = n;
    raise exception 'yearly check FAILED: a note neither yearly nor not was accepted';
  exception when not_null_violation then null;
  end;
  raise notice 'yearly check ok: off by default, the day kept, never null';
end $$;

-- What cash earns in the Life plan: blank is the default, and a figure is a
-- plausible rate (Planning audit, 4.19).
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into planning_assumptions (household_id) values (hh) on conflict (household_id) do nothing;
  if ((select cash_return_pct from planning_assumptions where household_id = hh) is not null) is not false then
    raise exception 'cash return FAILED: a household starts with a cash rate of its own';
  end if;
  update planning_assumptions set cash_return_pct = 3.5 where household_id = hh;
  update planning_assumptions set cash_return_pct = -5 where household_id = hh;
  begin
    update planning_assumptions set cash_return_pct = 25 where household_id = hh;
    raise exception 'cash return FAILED: cash earning 25%% a year was accepted';
  exception when check_violation then null;
  end;
  begin
    update planning_assumptions set cash_return_pct = -6 where household_id = hh;
    raise exception 'cash return FAILED: cash losing 6%% a year was accepted';
  exception when check_violation then null;
  end;
  raise notice 'cash return ok: blank by default, between -5%% and 20%%';
end $$;

-- An Indian holding can carry its broker's sector; anything off both lists
-- is still refused.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  h uuid;
begin
  insert into holdings (household_id, name, asset_class, currency, value_aed) values (hh, 'Broker sector test', 'india_equity', 'INR', 1000) returning id into h;
  update holdings set sector = 'defence' where id = h;
  update holdings set sector = 'engineering_capital_goods' where id = h;
  update holdings set sector = 'fmcg' where id = h;
  begin
    update holdings set sector = 'textiles' where id = h;
    raise exception 'broker sectors FAILED: a sector on neither list was accepted';
  exception when check_violation then null;
  end;
  raise notice 'broker sectors ok: the statement''s sectors, and nothing else';
end $$;

-- ---------------------------------------------------------------------------
-- Share trades (SHR-367): trades are the record of a holding. Fixtures for
-- every B2 case below: a dollar broker fund, a rupee broker fund, and helpers
-- that build a holding with an opening entry.
-- ---------------------------------------------------------------------------

-- B2-01: a broker's cash is an account of its own kind, in its currency.
insert into accounts (id, household_id, name, type, currency, balance, is_shared)
values ('b2000000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'Dollar broker funds', 'broker_funds', 'USD', 1000, false);
insert into accounts (id, household_id, name, type, currency, balance, is_shared)
values ('b2000000-0000-0000-0000-0000000000f2', '11111111-1111-1111-1111-111111111111', 'Rupee broker funds', 'broker_funds', 'INR', 100000, false);
do $$ begin raise notice 'B2-01 ok: a broker funds account in dollars and one in rupees'; end $$;

-- B2-02: units keep eight decimals, so a fractional holding sold whole is not
-- read as selling more than was held.
do $$
declare q numeric;
begin
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed)
  values ('b2000000-0000-0000-0000-000000000101', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'ABC', 'us_equity', 'USD', 1.23456789, 100.123456, 0);
  select quantity into q from holdings where id = 'b2000000-0000-0000-0000-000000000101';
  if (q <> 1.23456789) is not false then raise exception 'B2-02 FAILED: units stored as %', q; end if;
  raise notice 'B2-02 ok: 1.23456789 units kept exactly';
end $$;

-- B2-03: one opening entry per holding.
do $$
begin
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 1.23456789, 100.123456, 'opening');
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-02', 1, 100, 'opening');
    raise exception 'B2-03 FAILED: a second opening entry was accepted';
  exception when unique_violation then null;
  end;
  raise notice 'B2-03 ok: a second opening entry is refused';
end $$;

-- B2-04: a buy carries a fund and a price; a split carries neither.
do $$
begin
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'buy', '2026-10-03', 1, 100, 'app');
    raise exception 'B2-04 FAILED: a buy without a fund was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'split', '2026-10-03', 10, 5, 'app');
    raise exception 'B2-04 FAILED: a split with a price was accepted';
  exception when check_violation then null;
  end;
  raise notice 'B2-04 ok: a buy needs a fund, a split takes no price';
end $$;

-- B2-05: the fund is in the holding's currency and still open.
do $$
begin
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, funds_account_id, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'buy', '2026-10-03', 1, 100, 'b2000000-0000-0000-0000-0000000000f2', 'app');
    raise exception 'B2-05 FAILED: a dollar holding''s buy through a rupee fund was accepted';
  exception when check_violation then null;
  end;
  update accounts set archived_at = now() where id = 'b2000000-0000-0000-0000-0000000000f1';
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, funds_account_id, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000101', '22222222-2222-2222-2222-222222222222', 'buy', '2026-10-03', 1, 100, 'b2000000-0000-0000-0000-0000000000f1', 'app');
    raise exception 'B2-05 FAILED: a buy through a closed fund was accepted';
  exception when check_violation then null;
  end;
  update accounts set archived_at = null where id = 'b2000000-0000-0000-0000-0000000000f1';
  raise notice 'B2-05 ok: the fund must match the currency and be open';
end $$;

-- B2-06: a traded holding's units and average change only through the replay.
do $$
begin
  perform set_config('rokda.trade_replay', 'on', true);
  update holdings set trades_version = 1 where id = 'b2000000-0000-0000-0000-000000000101';
  perform set_config('rokda.trade_replay', '', true);
  begin
    update holdings set quantity = quantity + 1 where id = 'b2000000-0000-0000-0000-000000000101';
    raise exception 'B2-06 FAILED: units of a traded holding were edited by hand';
  exception when check_violation then null;
  end;
  begin
    update holdings set avg_price = 1 where id = 'b2000000-0000-0000-0000-000000000101';
    raise exception 'B2-06 FAILED: the average of a traded holding was edited by hand';
  exception when check_violation then null;
  end;
  perform set_config('rokda.trade_replay', 'on', true);
  update holdings set quantity = 2 where id = 'b2000000-0000-0000-0000-000000000101';
  perform set_config('rokda.trade_replay', '', true);
  update holdings set quantity = 2, name = 'ABC renamed' where id = 'b2000000-0000-0000-0000-000000000101';
  perform set_config('rokda.trade_replay', 'on', true);
  update holdings set trades_version = 0 where id = 'b2000000-0000-0000-0000-000000000101';
  perform set_config('rokda.trade_replay', '', true);
  update holdings set quantity = 3 where id = 'b2000000-0000-0000-0000-000000000101';
  raise notice 'B2-06 ok: hand edits refused on a traded holding, allowed to the replay and on untraded holdings';
end $$;

-- B2-07: a holding with buys or sells is kept; one with only its opening goes.
do $$
declare n int;
begin
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed)
  values ('b2000000-0000-0000-0000-000000000102', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'XYZ', 'us_equity', 'USD', 10, 100, 0);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000102', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening');
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, funds_account_id, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000102', '22222222-2222-2222-2222-222222222222', 'buy', '2026-10-02', 1, 100, 'b2000000-0000-0000-0000-0000000000f1', 'app');
  begin
    delete from holdings where id = 'b2000000-0000-0000-0000-000000000102';
    raise exception 'B2-07 FAILED: a holding with a buy was deleted';
  exception when check_violation then null;
  end;
  delete from holdings where id = 'b2000000-0000-0000-0000-000000000101';
  select count(*) into n from holding_trades where holding_id = 'b2000000-0000-0000-0000-000000000101';
  if (n <> 0) is not false then raise exception 'B2-07 FAILED: % entries outlived their holding', n; end if;
  delete from holding_trades where holding_id = 'b2000000-0000-0000-0000-000000000102';
  delete from holdings where id = 'b2000000-0000-0000-0000-000000000102';
  raise notice 'B2-07 ok: a holding with buys or sells is kept, one with only its opening is deleted with it';
end $$;

-- B2-10 to B2-15: the replay, the one place units, average and profit are
-- worked out. Entries are given as JSON, as the trade functions pass them.
do $$
declare r jsonb; sell jsonb; buy jsonb;
begin
  -- B2-10: the spec's worked example, brokerage kept out of the average.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":5,"price":130,"fees":1},
    {"id":"s","kind":"sell","trade_date":"2026-10-03","created_at":"2026-10-03T08:00:00Z","units":6,"price":150,"fees":1}
  ]'::jsonb, false);
  select x into buy from jsonb_array_elements(r -> 'entries') x where x ->> 'id' = 'b';
  select x into sell from jsonb_array_elements(r -> 'entries') x where x ->> 'id' = 's';
  if ((r ->> 'ok')::boolean is not true or (r ->> 'units')::numeric <> 9 or (r ->> 'avg')::numeric <> 110
     or (sell ->> 'realised')::numeric <> 239 or (buy ->> 'avg_after')::numeric <> 110 or (buy ->> 'units_after')::numeric <> 15) is not false then
    raise exception 'B2-10 FAILED: %', r;
  end if;
  raise notice 'B2-10 ok: 10 at 100, buy 5 at 130, sell 6 at 150 leaves 9 at 110 and a profit of 239';

  -- B2-11: a broker that puts brokerage into the average.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":5,"price":130,"fees":1}
  ]'::jsonb, true);
  if ((r ->> 'avg')::numeric <> 110.066667) is not false then raise exception 'B2-11 FAILED: average %', r ->> 'avg'; end if;
  raise notice 'B2-11 ok: brokerage in the average gives 110.066667';

  -- B2-12: a split multiplies units and divides the average; no profit.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":9,"price":110,"fees":0},
    {"id":"x","kind":"split","trade_date":"2026-10-05","created_at":"2026-10-05T08:00:00Z","units":10,"price":null,"fees":0}
  ]'::jsonb, false);
  select x into sell from jsonb_array_elements(r -> 'entries') x where x ->> 'id' = 'x';
  if ((r ->> 'units')::numeric <> 90 or (r ->> 'avg')::numeric <> 11 or sell -> 'realised' <> 'null'::jsonb) is not false then
    raise exception 'B2-12 FAILED: %', r;
  end if;
  raise notice 'B2-12 ok: a 10-for-1 split of 9 at 110 gives 90 at 11';

  -- B2-13: a sale back-dated before the buy it needed is refused.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-10","created_at":"2026-10-10T08:00:00Z","units":5,"price":100,"fees":0},
    {"id":"s","kind":"sell","trade_date":"2026-10-05","created_at":"2026-10-11T08:00:00Z","units":12,"price":100,"fees":0}
  ]'::jsonb, false);
  if ((r ->> 'ok')::boolean is not false or r ->> 'error' <> 'exceeds_units' or r ->> 'entry_id' <> 's') is not false then
    raise exception 'B2-13 FAILED: %', r;
  end if;
  raise notice 'B2-13 ok: a sale before the buy it needed is refused';

  -- B2-14: nothing before the opening entry, and nothing without one.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-05","created_at":"2026-10-05T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-01","created_at":"2026-10-06T08:00:00Z","units":5,"price":100,"fees":0}
  ]'::jsonb, false);
  if (r ->> 'error' is distinct from 'before_opening') is not false then raise exception 'B2-14 FAILED: %', r; end if;
  r := private.replay_entries('[
    {"id":"b","kind":"buy","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":5,"price":100,"fees":0}
  ]'::jsonb, false);
  if (r ->> 'error' is distinct from 'no_opening') is not false then raise exception 'B2-14 FAILED: %', r; end if;
  raise notice 'B2-14 ok: a trade before the opening entry, or with none, is refused';

  -- B2-15 (Review Focus 4): two trades on one day with no time replay in the
  -- order they were recorded.
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"s","kind":"sell","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":12,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-02","created_at":"2026-10-02T09:00:00Z","units":5,"price":100,"fees":0}
  ]'::jsonb, false);
  if (r ->> 'error' is distinct from 'exceeds_units') is not false then raise exception 'B2-15 FAILED: sell first was %', r; end if;
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"s","kind":"sell","trade_date":"2026-10-02","created_at":"2026-10-02T09:00:00Z","units":12,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":5,"price":100,"fees":0}
  ]'::jsonb, false);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'units')::numeric <> 3) is not false then raise exception 'B2-15 FAILED: buy first was %', r; end if;
  raise notice 'B2-15 ok: same-day trades with no time replay in the order recorded';
end $$;

-- B2-20 to B2-29: preview and record a trade. The bot calls these as the
-- service role for the member who confirmed; the fixtures are a dollar
-- holding of 10 at 100, priced at 150, live (opening entry, version 1), whose
-- trades go through the dollar fund of 1000 that nobody has confirmed yet.
do $$ begin perform set_config('request.jwt.claim.role', 'service_role', true); end $$;
update accounts set balance = 1000, balance_as_of = null, archived_at = null where id = 'b2000000-0000-0000-0000-0000000000f1';
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id)
values ('b2000000-0000-0000-0000-000000000201', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'ABC', 'us_equity', 'USD', 10, 100, 150, 5508.75, 'b2000000-0000-0000-0000-0000000000f1');
insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source, units_after, avg_after)
values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000201', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening', 10, 100);
select set_config('rokda.trade_replay', 'on', true);
update holdings set trades_version = 1 where id = 'b2000000-0000-0000-0000-000000000201';
select set_config('rokda.trade_replay', '', true);

-- B2-20 (and Review Focus 1): a buy moves the holding, the never-confirmed
-- fund, the value and today's value point together.
do $$
declare r jsonb; h holdings; f accounts; hist numeric; ev account_balance_events;
begin
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-02', 5, 130, 1,
    p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000201';
  select * into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  select value_aed into hist from holding_value_history where holding_id = h.id and as_of = household_today();
  select * into ev from account_balance_events where account_id = f.id order by id desc limit 1;
  if ((r ->> 'ok')::boolean is not true or r ->> 'trade_id' is null) is not false then raise exception 'B2-20 FAILED: %', r; end if;
  if (h.quantity <> 15 or h.avg_price <> 110 or h.trades_version <> 2) is not false then raise exception 'B2-20 FAILED: holding % at %, version %', h.quantity, h.avg_price, h.trades_version; end if;
  if (f.balance <> 349) is not false then raise exception 'B2-20 FAILED: fund %, expected 349', f.balance; end if;
  if (f.balance_as_of is not null) is not false then raise exception 'B2-20 FAILED: a trade set the fund''s confirmed date'; end if;
  if (h.value_aed <> 8263.13 or hist is distinct from 8263.13) is not false then raise exception 'B2-20 FAILED: value %, history %', h.value_aed, hist; end if;
  if (ev.source <> 'bot' or ev.new_balance <> 349 or ev.member_id <> '22222222-2222-2222-2222-222222222222') is not false then raise exception 'B2-20 FAILED: balance event %', row_to_json(ev); end if;
  raise notice 'B2-20 ok: holding, fund, value and its history moved together; the fund''s history names the bot';
end $$;

-- B2-22 and B2-21: the preview's figures are the save's, and the sale lands
-- in the fund.
do $$
declare p jsonb; r jsonb; t holding_trades; f accounts;
begin
  p := preview_trade('b2000000-0000-0000-0000-000000000201', 'sell', '2026-10-03', 6, 150, 1, p_member_id => '22222222-2222-2222-2222-222222222222');
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'sell', '2026-10-03', 6, 150, 1,
    p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into t from holding_trades where id = (r ->> 'trade_id')::uuid;
  select * into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  if ((p ->> 'units_after')::numeric <> t.units_after or (p ->> 'avg_after')::numeric <> t.avg_after
     or (p ->> 'realised')::numeric <> t.realised or (p ->> 'cash_amount')::numeric <> t.cash_amount) is not false then
    raise exception 'B2-22 FAILED: preview % against saved %', p, row_to_json(t);
  end if;
  raise notice 'B2-22 ok: the preview''s figures are exactly what was saved';
  if (t.realised <> 239 or t.cash_amount <> 899 or f.balance <> 1248) is not false then raise exception 'B2-21 FAILED: profit %, cash %, fund %', t.realised, t.cash_amount, f.balance; end if;
  raise notice 'B2-21 ok: the sale made 239 and the fund is 1000 - 651 + 899 = 1248';
end $$;

-- B2-23: an oversized sale is refused and nothing changes.
do $$
declare r jsonb; n int; h holdings; f accounts;
begin
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'sell', '2026-10-04', 100, 150, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select count(*) into n from holding_trades where holding_id = 'b2000000-0000-0000-0000-000000000201';
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000201';
  select * into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  if (r ->> 'error' is distinct from 'exceeds_units' or n <> 3 or h.quantity <> 9 or f.balance <> 1248) is not false then
    raise exception 'B2-23 FAILED: %, % entries, % units, fund %', r, n, h.quantity, f.balance;
  end if;
  raise notice 'B2-23 ok: selling more than held is refused and changes nothing';
end $$;

-- B2-24: a confirmation made on an older version of the holding is refused.
do $$
declare r jsonb;
begin
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-04', 1, 150, 0, p_source => 'bot',
    p_member_id => '22222222-2222-2222-2222-222222222222', p_expected_version => 2);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'B2-24 FAILED: %', r; end if;
  raise notice 'B2-24 ok: a stale confirmation is refused';
end $$;

-- B2-25: one bot confirmation records one trade, however often it arrives.
do $$
declare prop uuid; r1 jsonb; r2 jsonb; n int;
begin
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'account_balances', '{}', 1)
  returning id into prop;
  r1 := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-04', 1, 150, 0, p_source => 'bot', p_proposal_id => prop, p_member_id => '22222222-2222-2222-2222-222222222222');
  r2 := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-04', 1, 150, 0, p_source => 'bot', p_proposal_id => prop, p_member_id => '22222222-2222-2222-2222-222222222222');
  select count(*) into n from holding_trades where proposal_id = prop;
  if ((r1 ->> 'ok')::boolean is not true or r2 ->> 'error' is distinct from 'already_recorded' or r2 ->> 'trade_id' <> r1 ->> 'trade_id' or n <> 1) is not false then
    raise exception 'B2-25 FAILED: % then %, % trades', r1, r2, n;
  end if;
  raise notice 'B2-25 ok: the same proposal records one trade';
end $$;

-- B2-26: a trade from before the fund's confirmed balance is recorded but
-- leaves the fund alone, and the preview says why.
do $$
declare p jsonb; r jsonb; before numeric; after numeric;
begin
  update accounts set balance_as_of = '2026-10-20 12:00+04' where id = 'b2000000-0000-0000-0000-0000000000f1';
  select balance into before from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  p := preview_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-10', 1, 150, 0, p_member_id => '22222222-2222-2222-2222-222222222222');
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-10', 1, 150, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select balance into after from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  if ((p ->> 'funds_moves')::boolean is not false or not (p -> 'warnings') ? 'fund_confirmed_after' or (r ->> 'ok')::boolean is not true or after <> before) is not false then
    raise exception 'B2-26 FAILED: preview %, record %, fund % -> %', p, r, before, after;
  end if;
  update accounts set balance_as_of = null where id = 'b2000000-0000-0000-0000-0000000000f1';
  raise notice 'B2-26 ok: a trade before the confirmed balance leaves the fund alone, and the preview says so';
end $$;

-- B2-27: the preview's warnings.
do $$
declare p jsonb;
begin
  p := preview_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-25', 1, 200, 0, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (not (p -> 'warnings') ? 'price_off_market') is not false then raise exception 'B2-27 FAILED: 200 against a price of 150 gave %', p; end if;
  update accounts set balance = 100 where id = 'b2000000-0000-0000-0000-0000000000f1';
  p := preview_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-25', 5, 130, 0, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (not (p -> 'warnings') ? 'fund_below_zero' or (p ->> 'funds_balance_after')::numeric <> -550) is not false then raise exception 'B2-27 FAILED: a fund of 100 paying 650 gave %', p; end if;
  update accounts set balance = 1000 where id = 'b2000000-0000-0000-0000-0000000000f1';
  perform record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-25', 1, 151, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  p := preview_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-26', 1, 151, 0, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (not (p -> 'warnings') ? 'possible_duplicate') is not false then raise exception 'B2-27 FAILED: the same buy a day later gave %', p; end if;
  raise notice 'B2-27 ok: price far from the market, fund below zero and a possible duplicate are flagged';
end $$;

-- B2-28 (Review Focus 2 and 3): a holding never priced, or a rupee holding
-- with no rupee rate, keeps the value it had.
do $$
declare v numeric;
begin
  perform set_config('rokda.trade_replay', 'on', true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version)
  values ('b2000000-0000-0000-0000-000000000202', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'Unpriced', 'us_equity', 'USD', 10, 100, null, 500, 'b2000000-0000-0000-0000-0000000000f1', 1);
  perform set_config('rokda.trade_replay', '', true);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000202', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening');
  perform record_trade('b2000000-0000-0000-0000-000000000202', 'buy', '2026-10-02', 1, 100, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select value_aed into v from holdings where id = 'b2000000-0000-0000-0000-000000000202';
  if (v <> 500) is not false then raise exception 'B2-28 FAILED: an unpriced holding''s value became %', v; end if;

  update households set inr_per_aed = null where id = '11111111-1111-1111-1111-111111111111';
  perform set_config('rokda.trade_replay', 'on', true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version)
  values ('b2000000-0000-0000-0000-000000000203', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'Rupee share', 'india_equity', 'INR', 10, 1000, 1000, 777, 'b2000000-0000-0000-0000-0000000000f2', 1);
  perform set_config('rokda.trade_replay', '', true);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000203', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 1000, 'opening');
  perform record_trade('b2000000-0000-0000-0000-000000000203', 'buy', '2026-10-02', 1, 1000, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select value_aed into v from holdings where id = 'b2000000-0000-0000-0000-000000000203';
  if (v <> 777) is not false then raise exception 'B2-28 FAILED: a rupee holding with no rate was valued at %', v; end if;
  raise notice 'B2-28 ok: no price or no rupee rate keeps the value as it was';
end $$;

-- B2-29: whole units for Indian shares, and the fund in the holding's currency.
do $$
declare r jsonb;
begin
  r := record_trade('b2000000-0000-0000-0000-000000000203', 'buy', '2026-10-03', 1.5, 1000, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'whole_units_only') is not false then raise exception 'B2-29 FAILED: half a share gave %', r; end if;
  r := record_trade('b2000000-0000-0000-0000-000000000203', 'buy', '2026-10-03', 1, 1000, 0, p_funds_account_id => 'b2000000-0000-0000-0000-0000000000f1',
    p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'currency_mismatch') is not false then raise exception 'B2-29 FAILED: a rupee share through a dollar fund gave %', r; end if;
  raise notice 'B2-29 ok: Indian shares in whole units, through a rupee fund';
end $$;

-- B2-30 to B2-35: fix and delete a trade. A fresh holding of 10 at 100,
-- priced at 150, with two unconfirmed dollar funds of 1000.
update accounts set balance = 1000, balance_as_of = null where id = 'b2000000-0000-0000-0000-0000000000f1';
insert into accounts (id, household_id, name, type, currency, balance, is_shared)
values ('b2000000-0000-0000-0000-0000000000f3', '11111111-1111-1111-1111-111111111111', 'Second dollar fund', 'broker_funds', 'USD', 1000, false);
select set_config('rokda.trade_replay', 'on', true);
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version)
values ('b2000000-0000-0000-0000-000000000301', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'DEF', 'us_equity', 'USD', 10, 100, 150, 5508.75, 'b2000000-0000-0000-0000-0000000000f1', 1);
select set_config('rokda.trade_replay', '', true);
insert into holding_trades (id, household_id, holding_id, member_id, kind, trade_date, units, price, source, units_after, avg_after)
values ('b2000000-0000-0000-0000-000000000310', '11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000301', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening', 10, 100);
create temporary table b2_ids (name text primary key, id uuid);

-- B2-30: fixing the buy's price replays the average and the later sale's
-- profit; the fund moves only by the difference.
do $$
declare b jsonb; sl jsonb; r jsonb; t holding_trades; h holdings; f numeric;
begin
  b := record_trade('b2000000-0000-0000-0000-000000000301', 'buy', '2026-10-02', 5, 130, 1, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  sl := record_trade('b2000000-0000-0000-0000-000000000301', 'sell', '2026-10-03', 6, 150, 1, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  insert into b2_ids values ('buy', (b ->> 'trade_id')::uuid), ('sell', (sl ->> 'trade_id')::uuid);
  r := fix_trade((b ->> 'trade_id')::uuid, '2026-10-02', 5, 120, 1, 0, null, 'b2000000-0000-0000-0000-0000000000f1', false, null, null,
    p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into t from holding_trades where id = (sl ->> 'trade_id')::uuid;
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  select balance into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  if ((r ->> 'ok')::boolean is not true or t.realised <> 259 or h.avg_price <> 106.666667 or h.quantity <> 9 or f <> 1298) is not false then
    raise exception 'B2-30 FAILED: %, sale profit %, holding % at %, fund %', r, t.realised, h.quantity, h.avg_price, f;
  end if;
  raise notice 'B2-30 ok: a fixed buy price replays the sale''s profit (259) and moves the fund by the difference only (1298)';
end $$;

-- B2-31: deleting the sale restores its units and reverses its money.
do $$
declare r jsonb; h holdings; f numeric;
begin
  r := delete_trade((select id from b2_ids where name = 'sell'), null, p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  select balance into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  if ((r ->> 'ok')::boolean is not true or h.quantity <> 15 or f <> 399 or exists (select 1 from holding_trades where id = (select id from b2_ids where name = 'sell'))) is not false then
    raise exception 'B2-31 FAILED: %, % units, fund %', r, h.quantity, f;
  end if;
  raise notice 'B2-31 ok: deleting the sale gives back 15 units and takes its 899 out of the fund';
end $$;

-- B2-32: a fix that would leave a later sale selling more than was held is
-- refused, and nothing changes.
do $$
declare s2 jsonb; r jsonb; h holdings; f numeric; u numeric;
begin
  s2 := record_trade('b2000000-0000-0000-0000-000000000301', 'sell', '2026-10-04', 12, 150, 0, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  select balance into f from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  r := fix_trade((select id from b2_ids where name = 'buy'), '2026-10-02', 1, 120, 1, 0, null, 'b2000000-0000-0000-0000-0000000000f1', false, null, null,
    p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  select units into u from holding_trades where id = (select id from b2_ids where name = 'buy');
  if (r ->> 'error' is distinct from 'exceeds_units' or h.quantity <> 3 or u <> 5
     or (select balance from accounts where id = 'b2000000-0000-0000-0000-0000000000f1') <> f) is not false then
    raise exception 'B2-32 FAILED: %, holding %, buy units %', r, h.quantity, u;
  end if;
  perform delete_trade((s2 ->> 'trade_id')::uuid, null, p_member_id => '22222222-2222-2222-2222-222222222222');
  raise notice 'B2-32 ok: a fix that a later sale cannot survive is refused';
end $$;

-- B2-33 (Review Focus 5): moving a trade to another fund reverses the first
-- fund and moves the second.
do $$
declare r jsonb; f1 numeric; f3 numeric;
begin
  r := fix_trade((select id from b2_ids where name = 'buy'), '2026-10-02', 5, 120, 1, 0, null, 'b2000000-0000-0000-0000-0000000000f3', false, null, null,
    p_member_id => '22222222-2222-2222-2222-222222222222');
  select balance into f1 from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
  select balance into f3 from accounts where id = 'b2000000-0000-0000-0000-0000000000f3';
  if ((r ->> 'ok')::boolean is not true or f1 <> 1000 or f3 <> 399) is not false then
    raise exception 'B2-33 FAILED: %, first fund %, second fund %', r, f1, f3;
  end if;
  raise notice 'B2-33 ok: the first fund gets its 601 back and the second pays it';
end $$;

-- B2-34: fixing or deleting a trade from before the fund's confirmed balance
-- changes the trade and the holding, never the fund.
do $$
declare r jsonb; f3 numeric; h holdings;
begin
  update accounts set balance_as_of = '2026-10-20 12:00+04' where id = 'b2000000-0000-0000-0000-0000000000f3';
  r := fix_trade((select id from b2_ids where name = 'buy'), '2026-10-02', 5, 110, 1, 0, null, 'b2000000-0000-0000-0000-0000000000f3', false, null, null,
    p_member_id => '22222222-2222-2222-2222-222222222222');
  select balance into f3 from accounts where id = 'b2000000-0000-0000-0000-0000000000f3';
  if ((r ->> 'ok')::boolean is not true or f3 <> 399) is not false then raise exception 'B2-34 FAILED: a fix moved a confirmed fund to %', f3; end if;
  r := delete_trade((select id from b2_ids where name = 'buy'), null, p_member_id => '22222222-2222-2222-2222-222222222222');
  select balance into f3 from accounts where id = 'b2000000-0000-0000-0000-0000000000f3';
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  if ((r ->> 'ok')::boolean is not true or f3 <> 399 or h.quantity <> 10) is not false then raise exception 'B2-34 FAILED: delete gave %, fund %, units %', r, f3, h.quantity; end if;
  update accounts set balance_as_of = null where id = 'b2000000-0000-0000-0000-0000000000f3';
  raise notice 'B2-34 ok: a trade from before the confirmed balance is fixed and deleted without moving the fund';
end $$;

-- B2-35: selling everything closes the holding at no value; buying again
-- reopens it; the opening entry stays while trades exist.
do $$
declare r jsonb; h holdings;
begin
  perform record_trade('b2000000-0000-0000-0000-000000000301', 'sell', '2026-10-05', 10, 150, 0, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  if (h.quantity <> 0 or h.value_aed <> 0) is not false then raise exception 'B2-35 FAILED: sold out left % units worth %', h.quantity, h.value_aed; end if;
  perform record_trade('b2000000-0000-0000-0000-000000000301', 'buy', '2026-10-06', 3, 100, 0, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000301';
  if (h.quantity <> 3 or h.avg_price <> 100) is not false then raise exception 'B2-35 FAILED: bought again gives % at %', h.quantity, h.avg_price; end if;
  r := delete_trade('b2000000-0000-0000-0000-000000000310', null, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'opening_has_trades') is not false then raise exception 'B2-35 FAILED: deleting the opening gave %', r; end if;
  raise notice 'B2-35 ok: sold out is worth 0, buying again reopens it, and the opening entry stays';
end $$;

-- SHR-418: a trade saves exactly what was checked. A dollar holding of 10 at
-- 100 whose trades go through two funds of its own, so nothing above moves
-- them.
insert into accounts (id, household_id, name, type, currency, balance, is_shared) values
  ('b4180000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'Trade check fund A', 'broker_funds', 'USD', 1000, false),
  ('b4180000-0000-0000-0000-0000000000f2', '11111111-1111-1111-1111-111111111111', 'Trade check fund B', 'broker_funds', 'USD', 1000, false);
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id)
values ('b4180000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'MNO', 'us_equity', 'USD', 10, 100, 100, 3672.5, 'b4180000-0000-0000-0000-0000000000f1');
insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source, units_after, avg_after)
values ('11111111-1111-1111-1111-111111111111', 'b4180000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening', 10, 100);
select set_config('rokda.trade_replay', 'on', true);
update holdings set trades_version = 1 where id = 'b4180000-0000-0000-0000-000000000001';
select set_config('rokda.trade_replay', '', true);

-- SHR-418-1: an app trade sent again after its answer was lost records
-- nothing more; checking it again says it was saved.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  op constant uuid := 'b4180000-0000-0000-0000-0000000000a1';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  p jsonb; r jsonb;
begin
  p := preview_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_member_id => m, p_new_trade_id => op);
  r := record_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_member_id => m, p_expected_version => (p ->> 'trades_version')::integer,
    p_expected_confirmations => p -> 'confirmations', p_new_trade_id => op);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'trade_id')::uuid <> op) is not false then raise exception 'SHR-418-1 FAILED: the first save gave %', r; end if;
  -- The answer is lost; checked again, the database says it was saved.
  p := preview_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_member_id => m, p_new_trade_id => op);
  if (p ->> 'error' is distinct from 'already_recorded') is not false then raise exception 'SHR-418-1 FAILED: the recheck gave %', p; end if;
  -- Sent again as the app sends it, on the version it was checked against
  -- (now stale), it is found, not refused as stale; on a fresh version too.
  r := record_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_member_id => m, p_expected_version => 1, p_new_trade_id => op);
  if (r ->> 'error' is distinct from 'already_recorded') is not false then raise exception 'SHR-418-1 FAILED: the resend on the checked version gave %', r; end if;
  r := record_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_member_id => m, p_expected_version => 2, p_new_trade_id => op);
  if (r ->> 'error' is distinct from 'already_recorded'
     or (select count(*) from holding_trades where holding_id = h and kind = 'buy') <> 1
     or (select quantity from holdings where id = h) <> 11
     or (select balance from accounts where id = 'b4180000-0000-0000-0000-0000000000f1') <> 900) is not false then
    raise exception 'SHR-418-1 FAILED: the second save gave %, % buys, fund %', r,
      (select count(*) from holding_trades where holding_id = h and kind = 'buy'), (select balance from accounts where id = 'b4180000-0000-0000-0000-0000000000f1');
  end if;
  raise notice 'SHR-418-1 ok: a trade sent twice is recorded once, and its recheck says so';
end $$;

-- SHR-418-2: a balance confirmed between the check and the save refuses a
-- new trade, and nothing moves; checked again, it saves.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  p jsonb; r jsonb;
begin
  p := preview_trade(h, 'buy', '2026-10-03', 1, 100, 0, p_member_id => m);
  if ((p -> 'confirmations') <> '{"b4180000-0000-0000-0000-0000000000f1": null}'::jsonb) is not false then
    raise exception 'SHR-418-2 FAILED: the check gave confirmations %', p -> 'confirmations';
  end if;
  update accounts set balance_as_of = '2026-10-04 09:00+04' where id = 'b4180000-0000-0000-0000-0000000000f1';
  r := record_trade(h, 'buy', '2026-10-03', 1, 100, 0, p_member_id => m, p_expected_version => (p ->> 'trades_version')::integer,
    p_expected_confirmations => p -> 'confirmations');
  if (r ->> 'error' is distinct from 'fund_confirmed_since' or (select quantity from holdings where id = h) <> 11
     or (select balance from accounts where id = 'b4180000-0000-0000-0000-0000000000f1') <> 900) is not false then
    raise exception 'SHR-418-2 FAILED: the save gave %', r;
  end if;
  p := preview_trade(h, 'buy', '2026-10-03', 1, 100, 0, p_member_id => m);
  r := record_trade(h, 'buy', '2026-10-03', 1, 100, 0, p_member_id => m, p_expected_version => (p ->> 'trades_version')::integer,
    p_expected_confirmations => p -> 'confirmations');
  -- Dated before the new confirmation, it does not move the fund.
  if ((r ->> 'ok')::boolean is not true or (r ->> 'funds_moves')::boolean
     or (select balance from accounts where id = 'b4180000-0000-0000-0000-0000000000f1') <> 900) is not false then
    raise exception 'SHR-418-2 FAILED: checked again, the save gave %', r;
  end if;
  -- A fund the check never saw is not taken for one never confirmed: the
  -- second fund has no confirmation, and a save that says it saw none is
  -- refused.
  r := record_trade(h, 'buy', '2026-10-03', 1, 100, 0, p_funds_account_id => 'b4180000-0000-0000-0000-0000000000f2', p_member_id => m,
    p_expected_confirmations => '{}'::jsonb);
  if (r ->> 'error' is distinct from 'fund_confirmed_since'
     or (select balance from accounts where id = 'b4180000-0000-0000-0000-0000000000f2') <> 1000) is not false then
    raise exception 'SHR-418-2 FAILED: a fund missing from the check gave %', r;
  end if;
  raise notice 'SHR-418-2 ok: a confirmation after the check, or a fund it never saw, refuses the trade; checked again it saves as shown';
end $$;

-- SHR-418-3: a fix that moves a trade to the other fund is checked against
-- both funds' confirmations: the fund it leaves as well as the one it joins.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  buy constant uuid := 'b4180000-0000-0000-0000-0000000000a1';
  p jsonb; r jsonb;
begin
  p := preview_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_funds_account_id => 'b4180000-0000-0000-0000-0000000000f2', p_replace_trade_id => buy, p_member_id => m);
  if (not (p -> 'confirmations') ? 'b4180000-0000-0000-0000-0000000000f1' or not (p -> 'confirmations') ? 'b4180000-0000-0000-0000-0000000000f2') is not false then
    raise exception 'SHR-418-3 FAILED: the check gave confirmations %', p -> 'confirmations';
  end if;
  update accounts set balance_as_of = '2026-10-05 09:00+04' where id = 'b4180000-0000-0000-0000-0000000000f1';
  r := fix_trade(buy, '2026-10-02', 1, 100, 0, 0, null, 'b4180000-0000-0000-0000-0000000000f2', false, null,
    (p ->> 'trades_version')::integer, m, p -> 'confirmations');
  if (r ->> 'error' is distinct from 'fund_confirmed_since'
     or (select funds_account_id from holding_trades where id = buy) <> 'b4180000-0000-0000-0000-0000000000f1') is not false then
    raise exception 'SHR-418-3 FAILED: a confirmation of the fund left gave %', r;
  end if;
  p := preview_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_funds_account_id => 'b4180000-0000-0000-0000-0000000000f2', p_replace_trade_id => buy, p_member_id => m);
  update accounts set balance_as_of = '2026-10-05 10:00+04' where id = 'b4180000-0000-0000-0000-0000000000f2';
  r := fix_trade(buy, '2026-10-02', 1, 100, 0, 0, null, 'b4180000-0000-0000-0000-0000000000f2', false, null,
    (p ->> 'trades_version')::integer, m, p -> 'confirmations');
  if (r ->> 'error' is distinct from 'fund_confirmed_since') is not false then
    raise exception 'SHR-418-3 FAILED: a confirmation of the fund joined gave %', r;
  end if;
  p := preview_trade(h, 'buy', '2026-10-02', 1, 100, 0, p_funds_account_id => 'b4180000-0000-0000-0000-0000000000f2', p_replace_trade_id => buy, p_member_id => m);
  r := fix_trade(buy, '2026-10-02', 1, 100, 0, 0, null, 'b4180000-0000-0000-0000-0000000000f2', false, null,
    (p ->> 'trades_version')::integer, m, p -> 'confirmations');
  if ((r ->> 'ok')::boolean is not true or (select funds_account_id from holding_trades where id = buy) <> 'b4180000-0000-0000-0000-0000000000f2') is not false then
    raise exception 'SHR-418-3 FAILED: checked again, the fix gave %', r;
  end if;
  raise notice 'SHR-418-3 ok: a fix is refused when either fund was confirmed since its check';
end $$;

-- SHR-418-4: a delete is checked against its fund's confirmation the same way.
do $$
declare
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  buy constant uuid := 'b4180000-0000-0000-0000-0000000000a1';
  p jsonb; r jsonb;
begin
  p := preview_delete_trade(buy, m);
  if (not (p -> 'confirmations') ? 'b4180000-0000-0000-0000-0000000000f2') is not false then
    raise exception 'SHR-418-4 FAILED: the check gave %', p;
  end if;
  update accounts set balance_as_of = '2026-10-06 09:00+04' where id = 'b4180000-0000-0000-0000-0000000000f2';
  r := delete_trade(buy, (p ->> 'trades_version')::integer - 1, m, p -> 'confirmations');
  if (r ->> 'error' is distinct from 'fund_confirmed_since' or not exists (select 1 from holding_trades where id = buy)) is not false then
    raise exception 'SHR-418-4 FAILED: the delete gave %', r;
  end if;
  p := preview_delete_trade(buy, m);
  r := delete_trade(buy, (p ->> 'trades_version')::integer - 1, m, p -> 'confirmations');
  if ((r ->> 'ok')::boolean is not true or exists (select 1 from holding_trades where id = buy)) is not false then
    raise exception 'SHR-418-4 FAILED: checked again, the delete gave %', r;
  end if;
  raise notice 'SHR-418-4 ok: a delete is refused when its fund was confirmed since its check';
end $$;

-- SHR-418-5: a timed trade fixed onto a later day, its time moved with it (as
-- the app sends it), is placed by the new instant: after the fund's
-- confirmation, so the fix now moves the fund.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  f constant uuid := 'b4180000-0000-0000-0000-0000000000f1';
  r jsonb; buy uuid; before numeric;
begin
  update accounts set balance_as_of = '2026-10-08 12:00+04' where id = f;
  r := record_trade(h, 'buy', '2026-10-07', 1, 100, 0, p_traded_at => '2026-10-07 10:00+04', p_funds_account_id => f, p_member_id => m);
  buy := (r ->> 'trade_id')::uuid;
  before := (select balance from accounts where id = f);
  if ((r ->> 'funds_moves')::boolean) is not false then raise exception 'SHR-418-5 FAILED: a trade before the confirmation moved the fund: %', r; end if;
  r := fix_trade(buy, '2026-10-09', 1, 100, 0, 0, '2026-10-09 10:00+04', f, false, null, null, m);
  if ((r ->> 'ok')::boolean is not true or (select balance from accounts where id = f) <> before - 100
     or (select traded_at from holding_trades where id = buy) <> '2026-10-09 10:00+04') is not false then
    raise exception 'SHR-418-5 FAILED: the fix gave %, fund % (was %)', r, (select balance from accounts where id = f), before;
  end if;
  raise notice 'SHR-418-5 ok: a timed trade moved past a confirmation moves the fund';
end $$;

-- SHR-451: the app stamps a balance confirmed today with the moment it was
-- confirmed. A trade timed earlier that day and recorded afterwards is already
-- in it and does not move the fund again; one timed later does.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  f constant uuid := 'b4180000-0000-0000-0000-0000000000f1';
  r jsonb;
begin
  update accounts set balance = 1000, balance_as_of = '2026-10-12 20:00+04' where id = f;
  r := record_trade(h, 'buy', '2026-10-12', 1, 100, 0, p_traded_at => '2026-10-12 15:00+04', p_funds_account_id => f, p_member_id => m);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'funds_moves')::boolean or (select balance from accounts where id = f) <> 1000) is not false then
    raise exception 'SHR-451 FAILED: a trade already in the balance gave %, fund %', r, (select balance from accounts where id = f);
  end if;
  r := record_trade(h, 'buy', '2026-10-12', 1, 100, 0, p_traded_at => '2026-10-12 21:00+04', p_funds_account_id => f, p_member_id => m);
  if ((r ->> 'ok')::boolean is not true or (select balance from accounts where id = f) <> 900) is not false then
    raise exception 'SHR-451 FAILED: a trade after the balance gave %, fund %', r, (select balance from accounts where id = f);
  end if;
  raise notice 'SHR-451 ok: a balance confirmed late in the day holds that day''s earlier trades, not its later ones';
end $$;

-- SHR-471: the app's answer to "already in the balance?" is a time one second
-- before the confirmation the check returned. The trade then leaves the fund
-- alone, and deleting it gives nothing back; with no time it moves the fund.
do $$
declare
  h constant uuid := 'b4180000-0000-0000-0000-000000000001';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  f constant uuid := 'b4180000-0000-0000-0000-0000000000f1';
  p jsonb; r jsonb;
begin
  update accounts set balance = 1000, balance_as_of = '2026-10-13 20:00:00.123456+04' where id = f;
  p := preview_trade(h, 'buy', '2026-10-13', 1, 100, p_funds_account_id => f, p_member_id => m);
  if ((p ->> 'funds_delta')::numeric <> -100) is not false then raise exception 'SHR-471 FAILED: a trade with no time gave %', p; end if;
  r := record_trade(h, 'buy', '2026-10-13', 1, 100, 0, p_traded_at => (p -> 'confirmations' ->> f::text)::timestamptz - interval '1 second',
    p_funds_account_id => f, p_member_id => m, p_expected_confirmations => p -> 'confirmations');
  if ((r ->> 'ok')::boolean is not true or (select balance from accounts where id = f) <> 1000) is not false then
    raise exception 'SHR-471 FAILED: a trade already in the balance gave %', r;
  end if;
  r := delete_trade((r ->> 'trade_id')::uuid, null, m);
  if ((r ->> 'ok')::boolean is not true or (select balance from accounts where id = f) <> 1000) is not false then
    raise exception 'SHR-471 FAILED: deleting it gave %', r;
  end if;
  raise notice 'SHR-471 ok: a trade answered as already in the balance leaves the fund alone';
end $$;

-- B2-40 to B2-42: the fresh start for one member. A second member with a
-- dollar fund, two rupee funds and three holdings (one without an average);
-- the first member's holding must be left alone.
insert into household_members (id, household_id, display_name)
values ('22222222-2222-2222-2222-0000000000b2', '11111111-1111-1111-1111-111111111111', 'Partner');
insert into accounts (id, household_id, owner_member_id, name, type, currency, balance, is_shared) values
  ('b2000000-0000-0000-0000-0000000004f1', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', 'Partner dollar funds', 'broker_funds', 'USD', 0, false),
  ('b2000000-0000-0000-0000-0000000004f2', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', 'Partner rupee funds A', 'broker_funds', 'INR', 0, false),
  ('b2000000-0000-0000-0000-0000000004f3', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', 'Partner rupee funds B', 'broker_funds', 'INR', 0, false);
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed) values
  ('b2000000-0000-0000-0000-000000000401', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', false, 'GHI', 'us_equity', 'USD', 4.12345678, 50, 60, 908.64),
  ('b2000000-0000-0000-0000-000000000402', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', false, 'JKL', 'india_equity', 'INR', 3, 1000, 1100, 140),
  ('b2000000-0000-0000-0000-000000000403', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b2', false, 'Valued only', 'us_equity', 'USD', 2, null, null, 300),
  ('b2000000-0000-0000-0000-000000000404', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'Not theirs', 'us_equity', 'USD', 1, 10, 10, 36.73),
  ('b2000000-0000-0000-0000-000000000405', '11111111-1111-1111-1111-111111111111', null, true, 'Shared', 'us_equity', 'USD', 1, 10, 10, 36.73);

-- B2-40: opening entries for the member's holdings with units and an
-- average, and only theirs; nothing about the holdings themselves changes.
do $$
declare r jsonb; n int; h holdings;
begin
  r := open_trade_history('22222222-2222-2222-2222-0000000000b2', '2026-10-27');
  n := (r ->> 'opened')::int;
  if (n <> 2 or (r ->> 'shared_left')::int <> 1) is not false then raise exception 'B2-40 FAILED: %, expected 2 opened and the 1 shared holding reported', r; end if;
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000401';
  if (h.trades_version <> 1 or h.quantity <> 4.12345678 or h.avg_price <> 50 or h.value_aed <> 908.64) is not false then
    raise exception 'B2-40 FAILED: the dollar holding is now % at %, worth %, version %', h.quantity, h.avg_price, h.value_aed, h.trades_version;
  end if;
  if (not exists (select 1 from holding_trades where holding_id = h.id and kind = 'opening' and units = 4.12345678 and price = 50 and trade_date = '2026-10-27' and units_after = 4.12345678)) is not false then
    raise exception 'B2-40 FAILED: the opening entry does not match the holding';
  end if;
  if ((select trades_version from holdings where id = 'b2000000-0000-0000-0000-000000000403') <> 0
     or (select trades_version from holdings where id = 'b2000000-0000-0000-0000-000000000404') <> 0
     or exists (select 1 from holding_trades where holding_id in ('b2000000-0000-0000-0000-000000000403', 'b2000000-0000-0000-0000-000000000404'))) is not false then
    raise exception 'B2-40 FAILED: a holding without an average, or another member''s, was opened';
  end if;
  raise notice 'B2-40 ok: two opening entries, the holdings unchanged, the rest untouched';
end $$;

-- B2-41: running it again makes nothing.
do $$
declare n int;
begin
  n := (open_trade_history('22222222-2222-2222-2222-0000000000b2', '2026-10-28') ->> 'opened')::int;
  if (n <> 0 or (select count(*) from holding_trades where holding_id = 'b2000000-0000-0000-0000-000000000401') <> 1) is not false then
    raise exception 'B2-41 FAILED: a second run made % entries', n;
  end if;
  raise notice 'B2-41 ok: the fresh start happens once';
end $$;

-- B2-42: a holding is linked to the member's one fund in its currency; with
-- two, it waits for the member to choose.
do $$
begin
  if ((select funds_account_id from holdings where id = 'b2000000-0000-0000-0000-000000000401') is distinct from 'b2000000-0000-0000-0000-0000000004f1') is not false then
    raise exception 'B2-42 FAILED: the dollar holding was not linked to the one dollar fund';
  end if;
  if ((select funds_account_id from holdings where id = 'b2000000-0000-0000-0000-000000000402') is not null) is not false then
    raise exception 'B2-42 FAILED: a rupee holding was linked although there are two rupee funds';
  end if;
  raise notice 'B2-42 ok: linked to the one fund in its currency, left alone with two';
end $$;

-- B2-50: the nightly price update writes a holding's value from its units as
-- they are when the price is written, so a trade in between is never undone.
do $$
declare v numeric; h holdings; hist numeric;
begin
  update accounts set balance = 1000, balance_as_of = null where id = 'b2000000-0000-0000-0000-0000000000f1';
  perform set_config('rokda.trade_replay', 'on', true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version, price_fetch_error, price_fetch_fail_count)
  values ('b2000000-0000-0000-0000-000000000501', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'MNO', 'us_equity', 'USD', 10, 100, 100, 3672.5, 'b2000000-0000-0000-0000-0000000000f1', 1, 'old error', 2);
  perform set_config('rokda.trade_replay', '', true);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000501', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening');
  v := set_holding_price('b2000000-0000-0000-0000-000000000501', 150, 1.5, '2026-10-26 20:00+00', now());
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000501';
  select value_aed into hist from holding_value_history where holding_id = h.id and as_of = household_today();
  if (v <> 5508.75 or h.value_aed <> 5508.75 or hist <> 5508.75 or h.current_price <> 150 or h.day_change_pct <> 1.5
     or h.priced_at <> '2026-10-26 20:00+00' or h.price_fetch_error is not null or h.price_fetch_fail_count <> 0) is not false then
    raise exception 'B2-50 FAILED: value %, holding %', v, row_to_json(h);
  end if;
  perform record_trade('b2000000-0000-0000-0000-000000000501', 'buy', '2026-10-02', 5, 150, 0, p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  v := set_holding_price('b2000000-0000-0000-0000-000000000501', 160, null, null, now());
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000501';
  if (v <> 8814.00 or h.value_aed <> 8814.00 or h.priced_at <> '2026-10-26 20:00+00') is not false then
    raise exception 'B2-50 FAILED: after the trade the value is % (priced at %)', v, h.priced_at;
  end if;
  raise notice 'B2-50 ok: the price update values the units as they are now, and keeps the quote time when none is given';
end $$;

-- Review fixes (SHR-368). B2-16 (C1): the replay keeps units at eight
-- decimals at every step, so after a split by a fractional ratio the units
-- shown are the units that can be sold.
do $$
declare r jsonb;
begin
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":3.12345678,"price":10,"fees":0},
    {"id":"x","kind":"split","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":0.1,"price":null,"fees":0},
    {"id":"s","kind":"sell","trade_date":"2026-10-03","created_at":"2026-10-03T08:00:00Z","units":0.31234568,"price":100,"fees":0}
  ]'::jsonb, false);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'units')::numeric <> 0) is not false then raise exception 'B2-16 FAILED: %', r; end if;
  raise notice 'B2-16 ok: after a reverse split the units shown can all be sold';
end $$;

-- B2-17 (I2): brokerage goes into the average by the fund each buy went
-- through, not by the holding's default.
do $$
declare r jsonb;
begin
  r := private.replay_entries('[
    {"id":"o","kind":"opening","trade_date":"2026-10-01","created_at":"2026-10-01T08:00:00Z","units":10,"price":100,"fees":0},
    {"id":"b","kind":"buy","trade_date":"2026-10-02","created_at":"2026-10-02T08:00:00Z","units":5,"price":130,"fees":1,"brokerage_in_average":true}
  ]'::jsonb, false);
  if ((r ->> 'avg')::numeric <> 110.066667) is not false then raise exception 'B2-17 FAILED: average %', r ->> 'avg'; end if;
  raise notice 'B2-17 ok: a buy through a fund that averages brokerage includes it';
end $$;

-- B2-36 (C1): a sale of the exact units after a reverse split closes the
-- holding; inputs are rounded to what is stored, so nothing is saved with
-- figures the replay cannot reproduce, and the fund preview is in fils.
do $$
declare r jsonb; p jsonb; h holdings;
begin
  update accounts set balance = 1000, balance_as_of = null where id = 'b2000000-0000-0000-0000-0000000000f1';
  perform set_config('rokda.trade_replay', 'on', true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version)
  values ('b2000000-0000-0000-0000-000000000601', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'PQR', 'us_equity', 'USD', 3.12345678, 10, 100, 1147.08, 'b2000000-0000-0000-0000-0000000000f1', 1);
  perform set_config('rokda.trade_replay', '', true);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000601', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 3.12345678, 10, 'opening');
  r := record_trade('b2000000-0000-0000-0000-000000000601', 'split', '2026-10-02', 0.1, null, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000601';
  if (h.quantity <> 0.31234568) is not false then raise exception 'B2-36 FAILED: after the split the holding shows %', h.quantity; end if;
  p := preview_trade('b2000000-0000-0000-0000-000000000601', 'sell', '2026-10-03', 0.312345678, 100.0000001, 0.00001, p_member_id => '22222222-2222-2222-2222-222222222222');
  if ((p ->> 'funds_balance_after')::numeric <> round((p ->> 'funds_balance_after')::numeric, 2)) is not false then raise exception 'B2-36 FAILED: fund preview in more than fils: %', p; end if;
  r := record_trade('b2000000-0000-0000-0000-000000000601', 'sell', '2026-10-03', 0.312345678, 100.0000001, 0.00001, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000601';
  if ((r ->> 'ok')::boolean is not true or h.quantity <> 0 or h.avg_price is null or h.value_aed <> 0
     or (select balance from accounts where id = 'b2000000-0000-0000-0000-0000000000f1') <> (p ->> 'funds_balance_after')::numeric) is not false then
    raise exception 'B2-36 FAILED: %, holding % at %, worth %', r, h.quantity, h.avg_price, h.value_aed;
  end if;
  r := record_trade('b2000000-0000-0000-0000-000000000601', 'buy', '2026-10-04', 0.000000001, 100, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'B2-36 FAILED: a buy of less than a hundred-millionth of a unit gave %', r; end if;
  raise notice 'B2-36 ok: a reverse split then selling the units shown closes the holding, with the preview''s fund figure stored';
end $$;

-- B2-37 (I1): a fix that names no fund keeps the trade's own fund.
do $$
declare b jsonb; r jsonb;
begin
  b := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-27', 1, 150, 0, p_funds_account_id => 'b2000000-0000-0000-0000-0000000000f3',
    p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  r := fix_trade((b ->> 'trade_id')::uuid, '2026-10-27', 1, 150, 2, 0, null, null, false, null, null, p_member_id => '22222222-2222-2222-2222-222222222222');
  if ((r ->> 'ok')::boolean is not true or (select funds_account_id from holding_trades where id = (b ->> 'trade_id')::uuid) <> 'b2000000-0000-0000-0000-0000000000f3') is not false then
    raise exception 'B2-37 FAILED: %, fund now %', r, (select funds_account_id from holding_trades where id = (b ->> 'trade_id')::uuid);
  end if;
  raise notice 'B2-37 ok: a fix that names no fund keeps the trade''s fund';
end $$;

-- B2-38 (I2): a buy through a fund that puts brokerage into the average
-- includes it, whatever the holding's default fund says.
do $$
declare h holdings;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared, brokerage_in_average)
  values ('b2000000-0000-0000-0000-0000000000f5', '11111111-1111-1111-1111-111111111111', 'Averaging fund', 'broker_funds', 'USD', 1000, false, true);
  perform set_config('rokda.trade_replay', 'on', true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id, trades_version)
  values ('b2000000-0000-0000-0000-000000000602', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'STU', 'us_equity', 'USD', 10, 100, 100, 3672.5, 'b2000000-0000-0000-0000-0000000000f1', 1);
  perform set_config('rokda.trade_replay', '', true);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000602', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening');
  perform record_trade('b2000000-0000-0000-0000-000000000602', 'buy', '2026-10-02', 5, 130, 1, p_funds_account_id => 'b2000000-0000-0000-0000-0000000000f5',
    p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  select * into h from holdings where id = 'b2000000-0000-0000-0000-000000000602';
  if (h.avg_price <> 110.066667) is not false then raise exception 'B2-38 FAILED: average %', h.avg_price; end if;
  raise notice 'B2-38 ok: brokerage in the average follows the fund the buy went through';
end $$;

-- B2-39 (I3): only a broker funds account can be a trade's fund.
do $$
declare r jsonb;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared)
  values ('b2000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'Dollar card', 'credit_card', 'USD', 0, false);
  r := record_trade('b2000000-0000-0000-0000-000000000201', 'buy', '2026-10-27', 1, 150, 0, p_funds_account_id => 'b2000000-0000-0000-0000-0000000000c1',
    p_source => 'app', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'not_broker_funds') is not false then raise exception 'B2-39 FAILED: a card as the fund gave %', r; end if;
  begin
    insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, funds_account_id, source)
    values ('11111111-1111-1111-1111-111111111111', 'b2000000-0000-0000-0000-000000000201', '22222222-2222-2222-2222-222222222222', 'buy', '2026-10-27', 1, 150, 'b2000000-0000-0000-0000-0000000000c1', 'app');
    raise exception 'B2-39 FAILED: a trade through a card was inserted';
  exception when check_violation then null;
  end;
  raise notice 'B2-39 ok: a card is refused as a trade''s fund';
end $$;

-- B2-08 (I4): a holding's version moves only with the replay, so it cannot be
-- reset to unlock its units or forged to pass the stale check.
do $$
begin
  begin
    update holdings set trades_version = 0 where id = 'b2000000-0000-0000-0000-000000000201';
    raise exception 'B2-08 FAILED: a traded holding''s version was reset by hand';
  exception when check_violation then null;
  end;
  begin
    update holdings set trades_version = trades_version + 5 where id = 'b2000000-0000-0000-0000-000000000202';
    raise exception 'B2-08 FAILED: a version was moved by hand';
  exception when check_violation then null;
  end;
  begin
    update holdings set trades_version = 1 where id = 'b2000000-0000-0000-0000-000000000404';
    raise exception 'B2-08 FAILED: an untraded holding was marked traded by hand';
  exception when check_violation then null;
  end;
  begin
    insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, trades_version)
    values ('b2000000-0000-0000-0000-000000000701', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'VWX', 'us_equity', 'USD', 1, 1, 1, 3.67, 1);
    raise exception 'B2-08 FAILED: a holding was created already marked traded';
  exception when check_violation then null;
  end;
  raise notice 'B2-08 ok: versions move only with the replay';
end $$;

-- B2-60 (M2): undoing a fresh start never lets a version come round again. A
-- confirmation shown at version 1, before the undo, must not apply to the
-- holding gone live a second time.
insert into household_members (id, household_id, display_name)
values ('22222222-2222-2222-2222-0000000000b6', '11111111-1111-1111-1111-111111111111', 'Third');
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id)
values ('b2000000-0000-0000-0000-000000000801', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b6', false, 'YZA', 'us_equity', 'USD', 5, 10, 10, 183.63, 'b2000000-0000-0000-0000-0000000000f1');
do $$
declare r jsonb; v int; opening uuid;
begin
  perform open_trade_history('22222222-2222-2222-2222-0000000000b6', '2026-10-20');
  select id into opening from holding_trades where holding_id = 'b2000000-0000-0000-0000-000000000801' and kind = 'opening';
  r := delete_trade(opening, null, '22222222-2222-2222-2222-0000000000b6');
  select trades_version into v from holdings where id = 'b2000000-0000-0000-0000-000000000801';
  if ((r ->> 'ok')::boolean is not true or v <> -1) is not false then raise exception 'B2-60 FAILED: undoing the fresh start gave %, version %', r, v; end if;
  update holdings set quantity = 6 where id = 'b2000000-0000-0000-0000-000000000801';
  perform open_trade_history('22222222-2222-2222-2222-0000000000b6', '2026-10-21');
  select trades_version into v from holdings where id = 'b2000000-0000-0000-0000-000000000801';
  if (v <> 2) is not false then raise exception 'B2-60 FAILED: going live again gave version %, expected 2', v; end if;
  r := record_trade('b2000000-0000-0000-0000-000000000801', 'buy', '2026-10-22', 1, 10, p_member_id => '22222222-2222-2222-2222-0000000000b6', p_expected_version => 1);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'B2-60 FAILED: a confirmation from before the undo gave %', r; end if;
  raise notice 'B2-60 ok: a version is never reused after a fresh start is undone';
end $$;

-- B2-61 (M3): a fund that is only a holding's usual fund can be deleted, and
-- the holding is left with none; a fund money moved through cannot.
insert into accounts (id, household_id, name, type, currency, balance, is_shared)
values ('b2000000-0000-0000-0000-0000000000f6', '11111111-1111-1111-1111-111111111111', 'Unused dollar fund', 'broker_funds', 'USD', 0, false);
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id)
values ('b2000000-0000-0000-0000-000000000802', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'BCD', 'us_equity', 'USD', 1, 10, 10, 36.73, 'b2000000-0000-0000-0000-0000000000f6');
do $$
begin
  delete from accounts where id = 'b2000000-0000-0000-0000-0000000000f6';
  if ((select funds_account_id from holdings where id = 'b2000000-0000-0000-0000-000000000802') is not null) is not false then
    raise exception 'B2-61 FAILED: the holding still points at the deleted fund';
  end if;
  begin
    delete from accounts where id = 'b2000000-0000-0000-0000-0000000000f1';
    raise exception 'B2-61 FAILED: a fund with trades through it was deleted';
  exception when foreign_key_violation then null;
  end;
  raise notice 'B2-61 ok: a fund that is only a default can go; one with trades cannot';
end $$;

-- ---------------------------------------------------------------------------
-- Bot trades (SHR-370). Fixtures for the B3 cases: a member of their own, so
-- going live opens only their holdings, a dollar and a rupee broker fund with
-- known balances, and ABC at 15 shares averaging 110 from 20 Oct.
-- ---------------------------------------------------------------------------
insert into household_members (id, household_id, display_name)
values ('22222222-2222-2222-2222-0000000000b7', '11111111-1111-1111-1111-111111111111', 'Trader');
insert into accounts (id, household_id, name, type, currency, balance, is_shared, owner_member_id) values
  ('b3000000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'Trader dollar funds', 'broker_funds', 'USD', 1000, false, '22222222-2222-2222-2222-0000000000b7'),
  ('b3000000-0000-0000-0000-0000000000f2', '11111111-1111-1111-1111-111111111111', 'Trader rupee funds', 'broker_funds', 'INR', 100000, false, '22222222-2222-2222-2222-0000000000b7');
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, current_price, value_aed, funds_account_id)
values ('b3000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'ABC', 'us_equity', 'USD', 15, 110, 150, 8263.13, 'b3000000-0000-0000-0000-0000000000f1');
select open_trade_history('22222222-2222-2222-2222-0000000000b7', '2026-10-20');

-- B3-01: a holding bought new starts from an empty opening entry; a buy of
-- nothing is still refused.
do $$
declare h uuid;
begin
  insert into holdings (household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, value_aed)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'B3 empty', 'us_equity', 'USD', 0, 0)
  returning id into h;
  insert into holding_trades (household_id, holding_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', h, 'opening', '2026-10-20', 0, 0, 'opening');
  begin
    insert into holding_trades (household_id, holding_id, kind, trade_date, units, price, funds_account_id, source)
    values ('11111111-1111-1111-1111-111111111111', h, 'buy', '2026-10-21', 0, 10, 'b3000000-0000-0000-0000-0000000000f1', 'app');
    raise exception 'B3-01 FAILED: a buy of no units was accepted';
  exception when check_violation then null;
  end;
  raise notice 'B3-01 ok: an empty opening entry is accepted, a buy of nothing is not';
end $$;

-- B3-02: the preview of a buy of a stock not yet held shows the database's
-- figures and leaves nothing behind.
do $$
declare r jsonb;
begin
  r := preview_new_holding_trade(
    jsonb_build_object('owner_member_id', '22222222-2222-2222-2222-0000000000b7', 'name', 'NEWCO', 'asset_class', 'us_equity',
      'currency', 'USD', 'price_symbol', 'NEWCO', 'price_provider', 'twelvedata', 'sector', null,
      'funds_account_id', 'b3000000-0000-0000-0000-0000000000f1'),
    '2026-10-25', 10, 50, 1, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true or (r ->> 'holding_units_after')::numeric <> 10
     or (r ->> 'holding_avg_after')::numeric <> 50 or (r ->> 'funds_delta')::numeric <> -501
     or (r ->> 'new_holding')::boolean is not true) is not false then
    raise exception 'B3-02 FAILED: the preview gave %', r;
  end if;
  if (exists (select 1 from holdings where name = 'NEWCO')) is not false then
    raise exception 'B3-02 FAILED: the preview left a holding behind';
  end if;
  if ((select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1') <> 1000) is not false then
    raise exception 'B3-02 FAILED: the preview moved the fund';
  end if;
  raise notice 'B3-02 ok: a new holding''s buy is previewed and nothing is saved';
end $$;

-- B3-03: recording it makes the holding from an empty opening entry and the buy.
do $$
declare r jsonb; h holdings%rowtype; n int;
begin
  r := record_new_holding_trade(
    jsonb_build_object('owner_member_id', '22222222-2222-2222-2222-0000000000b7', 'name', 'NEWCO', 'asset_class', 'us_equity',
      'currency', 'USD', 'price_symbol', 'NEWCO', 'price_provider', 'twelvedata', 'sector', null,
      'funds_account_id', 'b3000000-0000-0000-0000-0000000000f1'),
    '2026-10-25', 10, 50, 1, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  select * into h from holdings where name = 'NEWCO';
  if ((r ->> 'ok')::boolean is not true or (r ->> 'holding_id')::uuid is distinct from h.id) is not false then
    raise exception 'B3-03 FAILED: recording gave %', r;
  end if;
  if (h.quantity <> 10 or h.avg_price <> 50 or h.trades_version <> 2 or h.owner_member_id <> '22222222-2222-2222-2222-0000000000b7') is not false then
    raise exception 'B3-03 FAILED: the holding is % at %, version %', h.quantity, h.avg_price, h.trades_version;
  end if;
  -- Priced at the buy, and dated, so net worth counts it until the feed
  -- prices it: a holding with no price date is left out of net worth.
  if (h.current_price <> 50 or h.priced_at is null) is not false then
    raise exception 'B3-03 FAILED: the new holding is priced at %, dated %', h.current_price, h.priced_at;
  end if;
  select count(*) into n from holding_trades where holding_id = h.id;
  if (n <> 2 or not exists (select 1 from holding_trades where holding_id = h.id and kind = 'opening' and units = 0)) is not false then
    raise exception 'B3-03 FAILED: % entries, or no empty opening entry', n;
  end if;
  if ((select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1') <> 499) is not false then
    raise exception 'B3-03 FAILED: the fund is %, expected 499', (select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1');
  end if;
  raise notice 'B3-03 ok: a new holding at 10 / 50, two entries, and the fund down 501';
end $$;

-- B3-04: a refused buy leaves no empty holding behind.
do $$
declare r jsonb;
begin
  r := record_new_holding_trade(
    jsonb_build_object('owner_member_id', '22222222-2222-2222-2222-0000000000b7', 'name', 'MISMATCH', 'asset_class', 'us_equity',
      'currency', 'USD', 'price_symbol', 'MISMATCH', 'price_provider', 'twelvedata', 'sector', null,
      'funds_account_id', 'b3000000-0000-0000-0000-0000000000f2'),
    '2026-10-25', 1, 10, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'currency_mismatch') is not false then raise exception 'B3-04 FAILED: a dollar buy through a rupee fund gave %', r; end if;
  if (exists (select 1 from holdings where name = 'MISMATCH')) is not false then
    raise exception 'B3-04 FAILED: a refused buy left its holding behind';
  end if;
  raise notice 'B3-04 ok: a refused buy leaves nothing';
end $$;

-- B3-05: the preview of undoing a sale shows the units before and after, and
-- changes nothing.
do $$
declare r jsonb; sale uuid; bal numeric;
begin
  r := record_trade('b3000000-0000-0000-0000-000000000001', 'sell', '2026-10-27', 6, 150, 1,
    p_member_id => '22222222-2222-2222-2222-0000000000b7');
  sale := (r ->> 'trade_id')::uuid;
  select balance into bal from accounts where id = 'b3000000-0000-0000-0000-0000000000f1';
  r := preview_delete_trade(sale, '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true or (r ->> 'units_before')::numeric <> 9 or (r ->> 'holding_units_after')::numeric <> 15
     or (r ->> 'avg_before')::numeric <> 110 or (r ->> 'funds_delta')::numeric <> -899) is not false then
    raise exception 'B3-05 FAILED: the undo preview gave %', r;
  end if;
  if (not exists (select 1 from holding_trades where id = sale)
     or (select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1') <> bal
     or (select quantity from holdings where id = 'b3000000-0000-0000-0000-000000000001') <> 9) is not false then
    raise exception 'B3-05 FAILED: the undo preview changed the sale, the fund or the holding';
  end if;
  raise notice 'B3-05 ok: undoing the sale would take ABC from 9 back to 15, and nothing changed';
end $$;

-- B3-06 to B3-12: trade proposals, applied once by their own member, refused
-- when the holding has moved on or the trade cannot be made.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  m constant uuid := '22222222-2222-2222-2222-0000000000b7';
  abc constant uuid := 'b3000000-0000-0000-0000-000000000001';
  v int; r jsonb; again jsonb; n int; bal numeric; buy uuid;
begin
  select trades_version into v from holdings where id = abc;
  select balance into bal from accounts where id = 'b3000000-0000-0000-0000-0000000000f1';

  -- B3-06: applied twice, recorded once.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000006', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'buy', 'trade_date', '2026-10-28', 'units', 1, 'price', 150, 'fees', 0,
      'tax_withheld', 0, 'tax_to_confirm', false, 'funds_account_id', null, 'expected_version', v), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000006', m);
  again := apply_bot_proposal('b3a00000-0000-4000-8000-000000000006', m);
  select count(*) into n from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000006';
  if (r ->> 'outcome' <> 'applied' or n <> 1 or again ->> 'outcome' <> 'applied' or again -> 'result' -> 'effect' is null) is not false then
    raise exception 'B3-06 FAILED: applying gave % then % (% trades)', r, again, n;
  end if;
  select id into buy from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000006';
  if ((select source from holding_trades where id = buy) <> 'bot' or (select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1') <> bal - 150) is not false then
    raise exception 'B3-06 FAILED: the trade is not the bot''s, or the fund moved by other than 150';
  end if;
  raise notice 'B3-06 ok: a trade proposal applied twice records one trade and repeats its answer';

  -- B3-07: a confirmation shown on an older version is stale.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000007', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'buy', 'trade_date', '2026-10-28', 'units', 2, 'price', 150, 'fees', 0,
      'expected_version', v), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000007', m);
  if (r ->> 'outcome' <> 'stale' or exists (select 1 from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000007')
     or (select status from bot_proposals where id = 'b3a00000-0000-4000-8000-000000000007') <> 'expired') is not false then
    raise exception 'B3-07 FAILED: a stale confirmation gave %', r;
  end if;
  raise notice 'B3-07 ok: a confirmation on an older version records nothing and expires';

  -- A first buy of a stock the member has bought into since they were shown
  -- it (NEWCO, from B3-03) is stale too: no second holding of one stock.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000017', hh, m, 'trade', jsonb_build_object(
      'new_holding', jsonb_build_object('owner_member_id', m, 'name', 'newco', 'asset_class', 'us_equity', 'currency', 'USD',
        'price_symbol', 'NEWCO', 'price_provider', 'twelvedata', 'funds_account_id', 'b3000000-0000-0000-0000-0000000000f1'),
      'kind', 'buy', 'trade_date', '2026-10-28', 'units', 1, 'price', 50, 'fees', 0), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000017', m);
  if (r ->> 'outcome' <> 'stale' or (select count(*) from holdings where lower(name) = 'newco') <> 1) is not false then
    raise exception 'B3-07 FAILED: a second first buy of NEWCO gave %', r;
  end if;
  raise notice 'B3-07 ok: a first buy of a stock already held since is stale, and makes no second holding';

  -- B3-08: a sale of more than is held is refused, with the replay's reason.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000008', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'sell', 'trade_date', '2026-10-28', 'units', 500, 'price', 150, 'fees', 0,
      'expected_version', v + 1), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000008', m);
  if (r ->> 'outcome' <> 'refused' or r ->> 'error' <> 'exceeds_units') is not false then
    raise exception 'B3-08 FAILED: selling more than is held gave %', r;
  end if;
  raise notice 'B3-08 ok: a sale of more than is held is refused as exceeds_units';

  -- B3-09: an undo deletes the trade and reverses its money, once.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000009', hh, m, 'trade_undo', jsonb_build_object('trade_id', buy, 'expected_version', v + 1), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000009', m);
  perform apply_bot_proposal('b3a00000-0000-4000-8000-000000000009', m);
  if (r ->> 'outcome' <> 'applied' or exists (select 1 from holding_trades where id = buy)
     or (select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1') <> bal) is not false then
    raise exception 'B3-09 FAILED: undoing gave %, fund %', r, (select balance from accounts where id = 'b3000000-0000-0000-0000-0000000000f1');
  end if;
  raise notice 'B3-09 ok: an undo deletes the trade and gives its money back once';

  -- B3-10: a trade still being asked about cannot be applied.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id, status) values
    ('b3a00000-0000-4000-8000-000000000010', hh, m, 'trade', jsonb_build_object('draft', jsonb_build_object('stock', 'ABC')), 1, 'asking');
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000010', m);
  if (r ->> 'outcome' <> 'asking' or (select status from bot_proposals where id = 'b3a00000-0000-4000-8000-000000000010') <> 'asking') is not false then
    raise exception 'B3-10 FAILED: an asking proposal gave %', r;
  end if;
  raise notice 'B3-10 ok: an asking proposal cannot be applied';

  -- B3-11: only the sender confirms.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000011', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'buy', 'trade_date', '2026-10-28', 'units', 1, 'price', 150, 'expected_version', v + 2), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000011', '22222222-2222-2222-2222-222222222222');
  if (r ->> 'outcome' <> 'not_yours') is not false then raise exception 'B3-11 FAILED: another member confirming gave %', r; end if;
  raise notice 'B3-11 ok: another member cannot confirm a trade';

  -- B3-12: the new kinds and status are accepted; an unknown kind is not.
  begin
    insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'share_swap', '{}'::jsonb, 1);
    raise exception 'B3-12 FAILED: an unknown kind was accepted';
  exception when check_violation then null;
  end;
  raise notice 'B3-12 ok: trade, trade_undo and asking are accepted; an unknown kind is not';
end $$;

-- Statement trades (SHR-372): a trade proposal read from a broker's statement
-- is recorded with source 'statement'; any other source in the payload is
-- recorded as the bot's, never taken as given.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  m constant uuid := '22222222-2222-2222-2222-0000000000b7';
  abc constant uuid := 'b3000000-0000-0000-0000-000000000001';
  v int; r jsonb;
begin
  select trades_version into v from holdings where id = abc;
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000031', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'buy', 'trade_date', '2026-10-28', 'units', 1, 'price', 150, 'fees', 0,
      'source', 'statement', 'expected_version', v), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000031', m);
  if (r ->> 'outcome' <> 'applied'
     or (select source from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000031') <> 'statement') is not false then
    raise exception 'statement trade FAILED: gave %, source %', r, (select source from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000031');
  end if;
  select trades_version into v from holdings where id = abc;
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('b3a00000-0000-4000-8000-000000000032', hh, m, 'trade', jsonb_build_object(
      'holding_id', abc, 'kind', 'buy', 'trade_date', '2026-10-28', 'units', 1, 'price', 150, 'fees', 0,
      'source', 'app', 'expected_version', v), 1);
  r := apply_bot_proposal('b3a00000-0000-4000-8000-000000000032', m);
  if (r ->> 'outcome' <> 'applied'
     or (select source from holding_trades where proposal_id = 'b3a00000-0000-4000-8000-000000000032') <> 'bot') is not false then
    raise exception 'statement trade FAILED: a payload naming the app gave %', r;
  end if;
  raise notice 'statement trades ok: a statement''s trade is recorded as one, and any other source as the bot''s';
end $$;

-- B3-13: the day a split was asked about is kept on a traded holding without
-- touching its units, average or version, which only its trades move.
do $$
declare v int;
begin
  select trades_version into v from holdings where id = 'b3000000-0000-0000-0000-000000000001';
  update holdings set split_asked_for = '2026-10-29' where id = 'b3000000-0000-0000-0000-000000000001';
  if ((select split_asked_for from holdings where id = 'b3000000-0000-0000-0000-000000000001') <> '2026-10-29'
     or (select trades_version from holdings where id = 'b3000000-0000-0000-0000-000000000001') <> v) is not false then
    raise exception 'B3-13 FAILED: the split question''s day was not kept, or the version moved';
  end if;
  raise notice 'B3-13 ok: a split question''s day is kept without touching the trade guards';
end $$;

-- ---------------------------------------------------------------------------
-- Dividends (SHR-366), PR 1. Fixtures: a dollar and a rupee broker fund, a
-- rupee bank account, and one holding in each currency.
-- ---------------------------------------------------------------------------
insert into accounts (id, household_id, name, type, currency, balance, is_shared) values
  ('d1a00000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'D1 dollar funds', 'broker_funds', 'USD', 1000, true),
  ('d1a00000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'D1 rupee funds', 'broker_funds', 'INR', 1000, true),
  ('d1a00000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'D1 rupee bank', 'checking', 'INR', 1000, true);
insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol, funds_account_id) values
  ('d1b00000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'D1 ABC', 'us_equity', 'USD', 100, 10, 3672.5, 'ABC', 'd1a00000-0000-0000-0000-000000000001'),
  ('d1b00000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'D1 DEF', 'india_equity', 'INR', 100, 500, 1000, 'DEF.NS', 'd1a00000-0000-0000-0000-000000000002');
insert into dividend_events (id, symbol, ex_date, amount, source_amount, currency, source, first_seen_at, last_seen_at) values
  ('d1c00000-0000-0000-0000-000000000001', 'ABC', '2026-10-10', 0.5, 0.5, 'USD', 'alphavantage', now(), now());

-- D1-01: a new holding's withholding comes from its class, unless one is given.
do $$
declare r record;
begin
  insert into holdings (id, household_id, name, asset_class, currency, quantity, value_aed) values
    ('d1b10000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'D1-01 in', 'india_equity', 'INR', 1, 0),
    ('d1b10000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'D1-01 us', 'us_equity', 'USD', 1, 0),
    ('d1b10000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'D1-01 intl', 'intl_equity', 'USD', 1, 0),
    ('d1b10000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'D1-01 gold', 'commodity', 'USD', 1, 0);
  insert into holdings (id, household_id, name, asset_class, currency, quantity, value_aed, dividend_tax_pct) values
    ('d1b10000-0000-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111', 'D1-01 set', 'us_equity', 'USD', 1, 0, 15);
  for r in select name, dividend_tax_pct as pct from holdings where id::text like 'd1b10000%' loop
    if ((r.name = 'D1-01 in' and r.pct is distinct from 20.8) or (r.name in ('D1-01 us', 'D1-01 intl') and r.pct is distinct from 30)
       or (r.name = 'D1-01 gold' and r.pct is not null) or (r.name = 'D1-01 set' and r.pct is distinct from 15)) is not false then
      raise exception 'D1-01 FAILED: % got withholding %', r.name, r.pct;
    end if;
  end loop;
  if ((select dividend_fee_per_share from holdings where id = 'd1b10000-0000-0000-0000-000000000002') <> 0) is not false then
    raise exception 'D1-01 FAILED: a new holding''s fee per share is not 0';
  end if;
  raise notice 'D1-01 ok: withholding defaults by class, and a given rate is kept';
end $$;

-- D1-02: a dividend's figures add up, received figures come only with a
-- receipt, a receipt has its credit date, and one holding earns an event once.
do $$
begin
  begin
    insert into holding_dividends (household_id, holding_id, event_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, status, source)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', null, '2026-10-10', 'USD', 100, 'trades', 0.5, 30,
      50, 15, 0, 36, 'earned', 'feed');
    raise exception 'D1-02 FAILED: an expected net that does not add up was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, received_gross, received_tax, received_fees, received_net, status, source)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', '2026-10-11', 'USD', 100, 'trades', 0.5, 30,
      50, 15, 0, 35, 50, 15, 0, 35, 'earned', 'feed');
    raise exception 'D1-02 FAILED: received figures were accepted on an earned dividend';
  exception when check_violation then null;
  end;
  begin
    insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, received_gross, received_tax, received_fees, received_net, status, evidence, source)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', '2026-10-12', 'USD', 100, 'trades', 0.5, 30,
      50, 15, 0, 35, 50, 15, 0, 35, 'received', 'member', 'app');
    raise exception 'D1-02 FAILED: a receipt without a credit date was accepted';
  exception when check_violation then null;
  end;
  insert into holding_dividends (household_id, holding_id, event_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', 'd1c00000-0000-0000-0000-000000000001', '2026-10-10', 'USD', 100, 'trades', 0.5, 30,
    50, 15, 0, 35, 'earned', 'feed');
  begin
    insert into holding_dividends (household_id, holding_id, event_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, status, source)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', 'd1c00000-0000-0000-0000-000000000001', '2026-10-13', 'USD', 100, 'trades', 0.5, 30,
      50, 15, 0, 35, 'earned', 'feed');
    raise exception 'D1-02 FAILED: one holding earned one event twice';
  exception when unique_violation then null;
  end;
  delete from holding_dividends where holding_id = 'd1b00000-0000-0000-0000-000000000001';
  raise notice 'D1-02 ok: figures add up, receipts carry their figures and date, an event is earned once per holding';
end $$;

-- D1-03: a dividend is in its holding's currency, and lands only in an
-- account of that currency.
do $$
begin
  begin
    insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, status, source)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000002', '2026-10-10', 'USD', 100, 'trades', 0.5, 20.8,
      50, 10.4, 0, 39.6, 'earned', 'feed');
    raise exception 'D1-03 FAILED: a dollar dividend was accepted on a rupee holding';
  exception when check_violation then null;
  end;
  begin
    insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
      expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id)
    values ('11111111-1111-1111-1111-111111111111', 'd1b00000-0000-0000-0000-000000000001', '2026-10-10', 'USD', 100, 'trades', 0.5, 30,
      50, 15, 0, 35, 'earned', 'feed', 'd1a00000-0000-0000-0000-000000000003');
    raise exception 'D1-03 FAILED: a dollar dividend was accepted into a rupee account';
  exception when check_violation then null;
  end;
  raise notice 'D1-03 ok: a dividend keeps its holding''s currency and its destination''s';
end $$;

-- D1-04: only a broker fund names where its dividends land, and only an open
-- account of its own household and currency.
do $$
begin
  begin
    update accounts set dividends_into_account_id = 'd1a00000-0000-0000-0000-000000000002' where id = 'd1a00000-0000-0000-0000-000000000003';
    raise exception 'D1-04 FAILED: a bank account was given a dividend destination';
  exception when check_violation then null;
  end;
  begin
    update accounts set dividends_into_account_id = 'd1a00000-0000-0000-0000-000000000003' where id = 'd1a00000-0000-0000-0000-000000000001';
    raise exception 'D1-04 FAILED: a dollar fund was pointed at a rupee account';
  exception when check_violation then null;
  end;
  update accounts set dividends_into_account_id = 'd1a00000-0000-0000-0000-000000000003' where id = 'd1a00000-0000-0000-0000-000000000002';
  if ((select dividends_into_account_id from accounts where id = 'd1a00000-0000-0000-0000-000000000002') is distinct from 'd1a00000-0000-0000-0000-000000000003') is not false then
    raise exception 'D1-04 FAILED: a rupee fund could not point at the rupee bank account';
  end if;
  raise notice 'D1-04 ok: a broker fund names a destination of its own household and currency';
end $$;

-- D1-05: a member's one-off part is never more than the dividend itself.
do $$
begin
  begin
    insert into dividend_special_parts (household_id, event_id, special_per_share)
    values ('11111111-1111-1111-1111-111111111111', 'd1c00000-0000-0000-0000-000000000001', 0.6);
    raise exception 'D1-05 FAILED: a one-off part above the amount was accepted';
  exception when check_violation then null;
  end;
  insert into dividend_special_parts (household_id, event_id, special_per_share)
  values ('11111111-1111-1111-1111-111111111111', 'd1c00000-0000-0000-0000-000000000001', 0.4);
  raise notice 'D1-05 ok: a one-off part is between nothing and the whole amount';
end $$;


-- D1-06: a failed check changes no event and keeps the last success, so the
-- events it listed stay listed.
do $$
declare r jsonb; s record;
begin
  r := record_dividend_fetch('D6', 'alphavantage', 'dividends',
    '{"ok": true, "covered_from": "2025-01-01", "items": [{"ex_date": "2025-03-01", "amount": 1}, {"ex_date": "2025-06-01", "amount": 1}]}',
    '2026-07-01 10:00+04');
  r := record_dividend_fetch('D6', 'alphavantage', 'dividends', '{"ok": false, "error": "limit reached"}', '2026-07-02 10:00+04');
  select * into s from dividend_feed_state where symbol = 'D6' and kind = 'dividends';
  if (s.fail_count <> 1 or s.last_success_at <> '2026-07-01 10:00+04' or s.last_failure_at <> '2026-07-02 10:00+04' or s.last_error <> 'limit reached') is not false then
    raise exception 'D1-06 FAILED: the failure was recorded as %', row_to_json(s);
  end if;
  if ((select count(*) from dividend_events where symbol = 'D6' and last_seen_at = s.last_success_at) <> 2) is not false then
    raise exception 'D1-06 FAILED: a failed check unlisted an event';
  end if;
  -- A response with one unreadable item is a failure too, not a shorter list.
  r := record_dividend_fetch('D6', 'alphavantage', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 1}, {"ex_date": "None", "amount": 1}]}', '2026-07-03 10:00+04');
  if ((r ->> 'failed')::boolean is not true
     or (select count(*) from dividend_events where symbol = 'D6' and last_seen_at = '2026-07-01 10:00+04') <> 2) is not false then
    raise exception 'D1-06 FAILED: an unreadable item was taken as a shorter list: %', r;
  end if;
  raise notice 'D1-06 ok: a failed check changes no event and keeps them listed';
end $$;

-- D1-07: a check that no longer lists an event leaves it unlisted, never
-- deleted, and keeps the listed one's first sighting.
do $$
declare r jsonb; first_seen timestamptz;
begin
  r := record_dividend_fetch('D7', 'alphavantage', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 1}, {"ex_date": "2025-06-01", "amount": 1}]}', '2026-07-01 10:00+04');
  select first_seen_at into first_seen from dividend_events where symbol = 'D7' and ex_date = '2025-03-01';
  r := record_dividend_fetch('D7', 'alphavantage', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 1}]}', '2026-07-02 10:00+04');
  if ((r ->> 'listed')::int <> 1) is not false then raise exception 'D1-07 FAILED: the check reported %', r; end if;
  if ((select count(*) from dividend_events where symbol = 'D7') <> 2) is not false then raise exception 'D1-07 FAILED: an unlisted event was deleted'; end if;
  if ((select last_seen_at from dividend_events where symbol = 'D7' and ex_date = '2025-06-01') <> '2026-07-01 10:00+04') is not false then
    raise exception 'D1-07 FAILED: the unlisted event looks listed';
  end if;
  if ((select first_seen_at from dividend_events where symbol = 'D7' and ex_date = '2025-03-01') <> first_seen) is not false then
    raise exception 'D1-07 FAILED: a listed event''s first sighting moved';
  end if;
  raise notice 'D1-07 ok: an event the source drops is unlisted, not deleted';
end $$;

-- D1-08: amounts are kept on their ex-date's share basis. Yahoo adjusts past
-- amounts for splits it has applied by the day of the check.
do $$
declare r jsonb;
begin
  r := record_dividend_fetch('D8.NS', 'yahoo', 'splits', '{"ok": true, "items": [{"effective_date": "2026-06-10", "ratio": 10}]}', '2026-07-01 10:00+04');
  r := record_dividend_fetch('D8.NS', 'yahoo', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2026-03-05", "amount": 0.004, "currency": "INR"}, {"ex_date": "2026-06-20", "amount": 0.01, "currency": "INR"}]}',
    '2026-07-01 10:00+04');
  if ((select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-03-05') <> 0.04
     or (select source_factor from dividend_events where symbol = 'D8.NS' and ex_date = '2026-03-05') <> 10
     or (select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-06-20') <> 0.01) is not false then
    raise exception 'D1-08 FAILED: amounts after the first split are %',
      (select jsonb_agg(jsonb_build_object('ex', ex_date, 'amount', amount, 'factor', source_factor)) from dividend_events where symbol = 'D8.NS');
  end if;
  -- A later split the source had not applied when it gave the amount is not applied to it.
  r := record_dividend_fetch('D8.NS', 'yahoo', 'splits',
    '{"ok": true, "items": [{"effective_date": "2026-06-10", "ratio": 10}, {"effective_date": "2026-08-01", "ratio": 2}]}', '2026-08-05 10:00+04');
  if ((select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-03-05') <> 0.04) is not false then
    raise exception 'D1-08 FAILED: a split applied twice made %', (select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-03-05');
  end if;
  -- Once the source re-adjusts, the amount on the ex-date's basis is the same.
  r := record_dividend_fetch('D8.NS', 'yahoo', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2026-03-05", "amount": 0.002, "currency": "INR"}, {"ex_date": "2026-06-20", "amount": 0.005, "currency": "INR"}]}',
    '2026-08-05 10:00+04');
  if ((select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-03-05') <> 0.04
     or (select amount from dividend_events where symbol = 'D8.NS' and ex_date = '2026-06-20') <> 0.01) is not false then
    raise exception 'D1-08 FAILED: after the source re-adjusted, amounts are %',
      (select jsonb_agg(jsonb_build_object('ex', ex_date, 'amount', amount)) from dividend_events where symbol = 'D8.NS');
  end if;
  raise notice 'D1-08 ok: amounts stay on their ex-date''s basis across later splits';
end $$;

-- D1-08b: a split learnt of after the source already applied it is applied
-- as soon as it is known.
do $$
declare r jsonb;
begin
  r := record_dividend_fetch('D8B.NS', 'yahoo', 'splits', '{"ok": true, "items": [{"effective_date": "2026-06-10", "ratio": 10}]}', '2026-08-05 10:00+04');
  r := record_dividend_fetch('D8B.NS', 'yahoo', 'dividends', '{"ok": true, "items": [{"ex_date": "2026-03-05", "amount": 0.002}]}', '2026-08-05 10:00+04');
  if ((select amount from dividend_events where symbol = 'D8B.NS') <> 0.02) is not false then
    raise exception 'D1-08b FAILED: before the second split was known the amount is %', (select amount from dividend_events where symbol = 'D8B.NS');
  end if;
  r := record_dividend_fetch('D8B.NS', 'yahoo', 'splits',
    '{"ok": true, "items": [{"effective_date": "2026-06-10", "ratio": 10}, {"effective_date": "2026-08-01", "ratio": 2}]}', '2026-08-06 10:00+04');
  if ((select amount from dividend_events where symbol = 'D8B.NS') <> 0.04) is not false then
    raise exception 'D1-08b FAILED: once the split was known the amount is %', (select amount from dividend_events where symbol = 'D8B.NS');
  end if;
  raise notice 'D1-08b ok: a split learnt of late is applied once known';
end $$;

-- D1-09: Alpha Vantage gives amounts as paid. A past amount that changes
-- asks for that share's splits on the next run; a splits check answers it.
do $$
declare r jsonb;
begin
  r := record_dividend_fetch('D9', 'alphavantage', 'dividends', '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 0.5}]}', '2026-07-01 10:00+04');
  if ((select amount from dividend_events where symbol = 'D9') <> 0.5) is not false then raise exception 'D1-09 FAILED: an Alpha Vantage amount was adjusted'; end if;
  r := record_dividend_fetch('D9', 'alphavantage', 'dividends', '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 0.25}]}', '2026-07-02 10:00+04');
  if ((r ->> 'changed_past')::int <> 1 or not (select needs_splits from dividend_feed_state where symbol = 'D9' and kind = 'dividends')) is not false then
    raise exception 'D1-09 FAILED: a changed past amount did not ask for splits: %', r;
  end if;
  r := record_dividend_fetch('D9', 'alphavantage', 'splits', '{"ok": true, "items": []}', '2026-07-03 10:00+04');
  if ((select needs_splits from dividend_feed_state where symbol = 'D9' and kind = 'dividends')) is not false then
    raise exception 'D1-09 FAILED: a splits check left the question open';
  end if;
  raise notice 'D1-09 ok: a changed past amount asks for splits, and a splits check answers it';
end $$;

-- D1-10: the feed follows held shares, shares with a dividend still owed, and
-- shares sold within a year; not commodities, funds or unpriced holdings.
do $$
declare r jsonb; n int; row record;
begin
  insert into holdings (id, household_id, name, asset_class, currency, quantity, value_aed, price_symbol, price_provider) values
    ('d1b20000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'D10 in', 'india_equity', 'INR', 5, 0, 'D10IN.NS', 'yahoo'),
    ('d1b20000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'D10 us', 'us_equity', 'USD', 5, 0, 'D10US', 'twelvedata'),
    ('d1b20000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'D10 gold', 'commodity', 'USD', 5, 0, 'D10GOLD', 'twelvedata'),
    ('d1b20000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'D10 fund', 'india_mf', 'INR', 5, 0, 'D10MF', 'mfapi'),
    ('d1b20000-0000-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111', 'D10 none', 'us_equity', 'USD', 5, 0, null, null),
    ('d1b20000-0000-0000-0000-000000000006', '11111111-1111-1111-1111-111111111111', 'D10 sold recently', 'us_equity', 'USD', 0, 0, 'D10SOLD', 'twelvedata'),
    ('d1b20000-0000-0000-0000-000000000007', '11111111-1111-1111-1111-111111111111', 'D10 sold long ago', 'us_equity', 'USD', 0, 0, 'D10OLD', 'twelvedata');
  insert into holding_trades (household_id, holding_id, kind, trade_date, units, price, funds_account_id, source) values
    ('11111111-1111-1111-1111-111111111111', 'd1b20000-0000-0000-0000-000000000006', 'opening', household_today() - 200, 5, 10, null, 'opening'),
    ('11111111-1111-1111-1111-111111111111', 'd1b20000-0000-0000-0000-000000000006', 'sell', household_today() - 100, 5, 12, 'd1a00000-0000-0000-0000-000000000001', 'app'),
    ('11111111-1111-1111-1111-111111111111', 'd1b20000-0000-0000-0000-000000000007', 'opening', household_today() - 500, 5, 10, null, 'opening'),
    ('11111111-1111-1111-1111-111111111111', 'd1b20000-0000-0000-0000-000000000007', 'sell', household_today() - 400, 5, 12, 'd1a00000-0000-0000-0000-000000000001', 'app');
  -- D10US was last checked two days ago, and has an event that went ex since.
  r := record_dividend_fetch('D10US', 'alphavantage', 'dividends',
    jsonb_build_object('ok', true, 'items', jsonb_build_array(jsonb_build_object('ex_date', household_today() - 1, 'amount', 0.1))),
    (household_today() - 2)::timestamp at time zone 'Asia/Dubai' + interval '6 hours');
  select count(*) into n from dividend_symbols() s where s.symbol like 'D10%';
  if (n <> 3) is not false then raise exception 'D1-10 FAILED: the feed follows % D10 symbols, expected 3: %', n,
    (select jsonb_agg(s.symbol) from dividend_symbols() s where s.symbol like 'D10%'); end if;
  for row in select * from dividend_symbols() s where s.symbol like 'D10%' loop
    if ((row.symbol = 'D10IN.NS' and (row.provider <> 'yahoo' or not row.held))
       or (row.symbol = 'D10US' and (row.provider <> 'alphavantage' or not row.held or not row.ex_passed_since_success))
       or (row.symbol = 'D10SOLD' and (row.provider <> 'alphavantage' or row.held))) is not false then
      raise exception 'D1-10 FAILED: % came back as %', row.symbol, row_to_json(row);
    end if;
  end loop;
  raise notice 'D1-10 ok: the feed follows held, owed and recently sold shares, and nothing it cannot price';
end $$;

-- Earning (Task 3). Each case gives its holding its own symbol, an opening
-- entry and its trades directly, and its events through record_dividend_fetch
-- at today's time, so the check that lists them comes after their ex-dates.
create or replace function pg_temp.d1_holding(p_id uuid, p_symbol text, p_class text, p_currency text, p_fund uuid, p_opening date, p_units numeric,
  p_provider text default 'twelvedata')
returns void language sql as $$
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol, price_provider, funds_account_id)
  values (p_id, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, p_symbol, p_class, p_currency, p_units, 10, 0, p_symbol, p_provider, p_fund);
  insert into holding_trades (household_id, holding_id, kind, trade_date, units, price, source)
  select '11111111-1111-1111-1111-111111111111', p_id, 'opening', p_opening, p_units, 10, 'opening' where p_opening is not null;
  -- Live, as open_trade_history leaves a holding, so the trade functions take it.
  select set_config('rokda.trade_replay', 'on', true);
  update holdings set trades_version = 1 where id = p_id and p_opening is not null;
  select set_config('rokda.trade_replay', '', true);
$$;
create or replace function pg_temp.d1_trade(p_holding uuid, p_kind text, p_date date, p_units numeric, p_at timestamptz default null)
returns void language sql as $$
  insert into holding_trades (household_id, holding_id, kind, trade_date, traded_at, units, price, funds_account_id, source)
  values ('11111111-1111-1111-1111-111111111111', p_holding, p_kind, p_date, p_at, p_units, case when p_kind = 'split' then null else 10 end,
    case when p_kind in ('buy', 'sell') then (select funds_account_id from holdings where id = p_holding) end, 'app');
$$;
create or replace function pg_temp.d1_events(p_symbol text, p_provider text, p_items jsonb)
returns jsonb language sql as $$
  select record_dividend_fetch(p_symbol, p_provider, 'dividends', jsonb_build_object('ok', true, 'items', p_items));
$$;

-- D1-11: units on an ex-date count the trades of the market days before it.
do $$
declare h uuid := 'd1b30000-0000-0000-0000-000000000011';
begin
  perform pg_temp.d1_holding(h, 'D11', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', '2026-10-01', 100);
  perform pg_temp.d1_trade(h, 'buy', '2026-10-09', 10);
  perform pg_temp.d1_trade(h, 'buy', '2026-10-10', 7);
  -- Confirmed in Dubai just after midnight: the 9th in New York.
  perform pg_temp.d1_trade(h, 'buy', '2026-10-10', 5, '2026-10-10 00:30+04');
  if (private.units_on_ex_date(h, '2026-10-10') <> 115) is not false then
    raise exception 'D1-11 FAILED: units on 10 Oct are %, expected 115', private.units_on_ex_date(h, '2026-10-10');
  end if;
  if (private.units_on_ex_date(h, '2026-10-11') <> 122) is not false then
    raise exception 'D1-11 FAILED: units on 11 Oct are %, expected 122', private.units_on_ex_date(h, '2026-10-11');
  end if;
  if (private.units_on_ex_date(h, '2026-10-01') <> 100) is not false then
    raise exception 'D1-11 FAILED: an ex-date on the opening day gave %', private.units_on_ex_date(h, '2026-10-01');
  end if;
  if (private.units_on_ex_date(h, '2026-09-30') is not null) is not false then
    raise exception 'D1-11 FAILED: an ex-date before the opening gave units';
  end if;
  raise notice 'D1-11 ok: units on an ex-date count the market days before it';
end $$;

-- D1-11b: an Indian buy the app saved as already in a balance confirmed that
-- day has 22:00 in Dubai at the latest, still its own day in India, so it
-- earns the next day's dividend. A second before a day's last second would not
-- (SHR-471).
do $$
declare h uuid := 'd1b30000-0000-0000-0000-00000000011b';
begin
  perform pg_temp.d1_holding(h, 'D11B', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', '2026-10-01', 100);
  perform pg_temp.d1_trade(h, 'buy', '2026-10-13', 10, '2026-10-13 22:00+04');
  perform pg_temp.d1_trade(h, 'buy', '2026-10-13', 7, '2026-10-13 23:59:58+04');
  if (private.units_on_ex_date(h, '2026-10-14') <> 110) is not false then
    raise exception 'D1-11b FAILED: units on 14 Oct are %, expected 110', private.units_on_ex_date(h, '2026-10-14');
  end if;
  raise notice 'D1-11b ok: 22:00 in Dubai is the same day in India';
end $$;

-- D1-12: each holding earns each listed event after its opening, at its own
-- units and withholding, into its fund; nothing for what cannot pay.
do $$
declare t date := household_today(); d holding_dividends%rowtype; n int;
begin
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000012', 'D12', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000112', 'D12', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 15, 20);
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000212', 'D12', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', null, 30);
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000312', 'D12GOLD', 'commodity', 'USD', null, t - 40, 1);
  perform pg_temp.d1_events('D12', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5, 'pay_date', t - 5),
    jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform pg_temp.d1_events('D12GOLD', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 1)));
  perform earn_dividends();
  select count(*) into n from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000012';
  if (n <> 2) is not false then raise exception 'D1-12 FAILED: the holding earned % dividends, expected 2', n; end if;
  select * into d from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000012' and ex_date = t - 20;
  if (d.status <> 'earned' or d.units <> 100 or d.per_share <> 0.5 or d.tax_pct <> 30 or d.expected_gross <> 50 or d.expected_tax <> 15
     or d.expected_fees <> 0 or d.expected_net <> 35 or d.paid_into_account_id <> 'd1a00000-0000-0000-0000-000000000001'
     or d.units_basis <> 'trades' or d.source <> 'feed' or d.pay_date <> t - 5 or d.currency <> 'USD') is not false then
    raise exception 'D1-12 FAILED: the dividend was recorded as %', row_to_json(d);
  end if;
  if ((select count(*) from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000112') <> 1
     or (select ex_date from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000112') <> t - 10) is not false then
    raise exception 'D1-12 FAILED: a holding opened after an ex-date earned it';
  end if;
  if (exists (select 1 from holding_dividends where holding_id in ('d1b30000-0000-0000-0000-000000000212', 'd1b30000-0000-0000-0000-000000000312'))) is not false then
    raise exception 'D1-12 FAILED: a holding without an opening, or a commodity, earned a dividend';
  end if;
  raise notice 'D1-12 ok: each holding earns each listed event after its opening, at its own units';
end $$;

-- D1-13: a pay date before the ex-date, or a split on it, is left for a member.
do $$
declare t date := household_today(); r jsonb;
begin
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000013', 'D13', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  r := record_dividend_fetch('D13', 'alphavantage', 'splits', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('effective_date', t - 10, 'ratio', 2))));
  perform pg_temp.d1_events('D13', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 5, 'pay_date', t - 25),
    jsonb_build_object('ex_date', t - 10, 'amount', 0.5),
    jsonb_build_object('ex_date', t - 5, 'amount', 0.5)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000013') <> 1
     or (select ex_date from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000013') <> t - 5) is not false then
    raise exception 'D1-13 FAILED: earned %', (select jsonb_agg(ex_date) from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000013');
  end if;
  raise notice 'D1-13 ok: a pay date before the ex-date, or a split on it, is not earned automatically';
end $$;

-- D1-14: a dividend added by hand on the event's ex-date is linked, not
-- doubled; one a few days off is never doubled either, but asked about.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000014'; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D14', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source) values
    ('11111111-1111-1111-1111-111111111111', h, t - 20, 'USD', 100, 'stated', 0.6, 30, 60, 18, 0, 42, 'earned', 'app'),
    ('11111111-1111-1111-1111-111111111111', h, t - 2, 'USD', 100, 'stated', 0.5, 30, 50, 15, 0, 35, 'earned', 'app');
  perform pg_temp.d1_events('D14', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5),
    jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 2) is not false then
    raise exception 'D1-14 FAILED: % rows after linking, expected 2', (select count(*) from holding_dividends where holding_id = h);
  end if;
  select * into d from holding_dividends where holding_id = h and ex_date = t - 20;
  if (d.event_id is null or d.per_share <> 0.6 or d.review_reason is distinct from 'feed_changed') is not false then
    raise exception 'D1-14 FAILED: the same-day row became %', row_to_json(d);
  end if;
  select * into d from holding_dividends where holding_id = h and ex_date = t - 2;
  if (d.event_id is not null or d.review_reason is distinct from 'possible_duplicate'
     or d.review_event_id is distinct from (select id from dividend_events where symbol = 'D14' and ex_date = t - 10)) is not false then
    raise exception 'D1-14 FAILED: the near row became %', row_to_json(d);
  end if;
  raise notice 'D1-14 ok: a hand-added dividend is linked on its ex-date and asked about when near';
end $$;

-- D1-15: a corrected amount or date reaches an earned row, and is only
-- flagged on a received one, unless a member already kept that figure.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000015'; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D15', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D15', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5, 'pay_date', t - 5),
    jsonb_build_object('ex_date', t - 12, 'amount', 0.5)));
  perform earn_dividends();
  update holding_dividends set status = 'received', evidence = 'member', credited_on = t - 3,
    received_gross = 50, received_tax = 15, received_fees = 0, received_net = 35
  where holding_id = h and ex_date = t - 12;
  perform pg_temp.d1_events('D15', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.6, 'pay_date', t - 4),
    jsonb_build_object('ex_date', t - 12, 'amount', 0.7)));
  perform earn_dividends();
  select * into d from holding_dividends where holding_id = h and ex_date = t - 20;
  if (d.per_share <> 0.6 or d.expected_gross <> 60 or d.expected_net <> 42 or d.pay_date <> t - 4 or d.review_reason is not null) is not false then
    raise exception 'D1-15 FAILED: the earned row became %', row_to_json(d);
  end if;
  select * into d from holding_dividends where holding_id = h and ex_date = t - 12;
  if (d.per_share <> 0.5 or d.received_net <> 35 or d.review_reason is distinct from 'feed_changed') is not false then
    raise exception 'D1-15 FAILED: the received row became %', row_to_json(d);
  end if;
  update holding_dividends set review_reason = null, review_baseline = jsonb_build_object('per_share', 0.7, 'units', 100, 'ex_date', t - 12)
  where id = d.id;
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = d.id) is not null) is not false then
    raise exception 'D1-15 FAILED: a kept figure was flagged again';
  end if;
  raise notice 'D1-15 ok: corrections reach earned rows, and are flagged once on received ones';
end $$;

-- D1-16: a dividend paid into a bank account is presumed received 30 days
-- after its ex-date; one paid into a broker fund waits for a member.
do $$
declare t date := household_today(); d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000016', 'D16.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 60, 100, 'yahoo');
  perform pg_temp.d1_holding('d1b30000-0000-0000-0000-000000000116', 'D16US', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 60, 100);
  perform pg_temp.d1_events('D16.NS', 'yahoo', jsonb_build_array(
    jsonb_build_object('ex_date', t - 40, 'amount', 5, 'currency', 'INR'),
    jsonb_build_object('ex_date', t - 10, 'amount', 5, 'currency', 'INR')));
  perform pg_temp.d1_events('D16US', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 40, 'amount', 0.5)));
  perform earn_dividends();
  select * into d from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000016' and ex_date = t - 40;
  if (d.status <> 'presumed' or d.credited_on <> t - 10 or not d.credited_on_estimated
     or d.paid_into_account_id <> 'd1a00000-0000-0000-0000-000000000003' or d.expected_net <> 396 or d.received_net is not null) is not false then
    raise exception 'D1-16 FAILED: the older rupee dividend is %', row_to_json(d);
  end if;
  if ((select status from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000016' and ex_date = t - 10) <> 'earned') is not false then
    raise exception 'D1-16 FAILED: a rupee dividend was presumed before 30 days';
  end if;
  if ((select status from holding_dividends where holding_id = 'd1b30000-0000-0000-0000-000000000116') <> 'earned') is not false then
    raise exception 'D1-16 FAILED: a broker-fund dividend was presumed received';
  end if;
  raise notice 'D1-16 ok: a bank dividend is presumed after 30 days; a fund''s waits for a member';
end $$;

-- D1-17: a holding sold after the ex-date keeps its dividend.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000017';
begin
  perform pg_temp.d1_holding(h, 'D17', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_trade(h, 'sell', t - 19, 100);
  perform pg_temp.d1_events('D17', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  if ((select units from holding_dividends where holding_id = h) is distinct from 100) is not false then
    raise exception 'D1-17 FAILED: a holding sold after the ex-date earned %', (select units from holding_dividends where holding_id = h);
  end if;
  raise notice 'D1-17 ok: a holding sold after the ex-date keeps its dividend';
end $$;

-- D1-18: one check after a long gap earns every dividend in it.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000018';
begin
  perform pg_temp.d1_holding(h, 'D18', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 200, 100);
  perform pg_temp.d1_events('D18', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 150, 'amount', 0.5), jsonb_build_object('ex_date', t - 120, 'amount', 0.5),
    jsonb_build_object('ex_date', t - 90, 'amount', 0.5), jsonb_build_object('ex_date', t - 60, 'amount', 0.5),
    jsonb_build_object('ex_date', t - 30, 'amount', 0.5)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 5) is not false then
    raise exception 'D1-18 FAILED: % of 5 dividends earned after the gap', (select count(*) from holding_dividends where holding_id = h);
  end if;
  raise notice 'D1-18 ok: one check after a gap earns every dividend in it';
end $$;

-- D1-19: running again changes nothing.
do $$
declare r jsonb; v_versions bigint; v_touched timestamptz;
begin
  perform earn_dividends();
  select sum(version), max(updated_at) into v_versions, v_touched from holding_dividends;
  r := earn_dividends();
  if ((r ->> 'made')::int + (r ->> 'updated')::int + (r ->> 'removed')::int + (r ->> 'flagged')::int + (r ->> 'presumed')::int <> 0
     or (select sum(version) from holding_dividends) <> v_versions or (select max(updated_at) from holding_dividends) <> v_touched) is not false then
    raise exception 'D1-19 FAILED: a second run reported % and moved rows', r;
  end if;
  raise notice 'D1-19 ok: earning again changes nothing';
end $$;

-- D1-20: an ex-date that moves before the first check after it is earned
-- once, on its new date.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000020'; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D20', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  r := record_dividend_fetch('D20', 'alphavantage', 'dividends', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('ex_date', t - 10, 'amount', 0.5))), (t - 15)::timestamp at time zone 'Asia/Dubai' + interval '6 hours');
  r := record_dividend_fetch('D20', 'alphavantage', 'dividends', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('ex_date', t - 8, 'amount', 0.5))), (t - 7)::timestamp at time zone 'Asia/Dubai' + interval '6 hours');
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 1 or (select ex_date from holding_dividends where holding_id = h) <> t - 8) is not false then
    raise exception 'D1-20 FAILED: earned %', (select jsonb_agg(ex_date) from holding_dividends where holding_id = h);
  end if;
  raise notice 'D1-20 ok: a date moved before its first check is earned once, on the new date';
end $$;

-- D1-21: an ex-date that moves after it was earned moves the earned dividend
-- with it; there is never a second one.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000021'; d holding_dividends%rowtype; a uuid; b uuid; v int;
begin
  perform pg_temp.d1_holding(h, 'D21', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_trade(h, 'buy', t - 9, 50);
  perform pg_temp.d1_events('D21', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform earn_dividends();
  -- The source drops the old date in two answers in a row.
  perform pg_temp.d1_events('D21', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 7, 'amount', 0.5)));
  perform pg_temp.d1_events('D21', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 7, 'amount', 0.5)));
  perform earn_dividends();
  select id into a from dividend_events where symbol = 'D21' and ex_date = t - 10;
  select id into b from dividend_events where symbol = 'D21' and ex_date = t - 7;
  if ((select count(*) from holding_dividends where holding_id = h) <> 1) is not false then
    raise exception 'D1-21 FAILED: % dividends after the date moved, expected 1', (select count(*) from holding_dividends where holding_id = h);
  end if;
  select * into d from holding_dividends where holding_id = h;
  if (d.event_id <> b or d.ex_date <> t - 7 or d.units <> 150 or d.expected_gross <> 75
     or (select superseded_by from dividend_events where id = a) is distinct from b) is not false then
    raise exception 'D1-21 FAILED: the moved dividend is %', row_to_json(d);
  end if;
  v := d.version;
  perform earn_dividends();
  if ((select version from holding_dividends where id = d.id) <> v) is not false then raise exception 'D1-21 FAILED: a further run moved it again'; end if;
  raise notice 'D1-21 ok: an earned dividend moves with its ex-date, never doubled';
end $$;

-- D1-22: a received dividend keeps its date when the feed moves it, is asked
-- about, and the new date earns nothing more for that holding.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000022'; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D22', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D22', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform earn_dividends();
  update holding_dividends set status = 'received', evidence = 'member', credited_on = t - 2,
    received_gross = 50, received_tax = 15, received_fees = 0, received_net = 35
  where holding_id = h;
  -- The source drops the old date in two answers in a row.
  perform pg_temp.d1_events('D22', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 7, 'amount', 0.5)));
  perform pg_temp.d1_events('D22', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 7, 'amount', 0.5)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 1) is not false then
    raise exception 'D1-22 FAILED: the new date earned a second dividend';
  end if;
  select * into d from holding_dividends where holding_id = h;
  if (d.ex_date <> t - 10 or d.review_reason is distinct from 'moved_ex_date' or d.received_net <> 35) is not false then
    raise exception 'D1-22 FAILED: the received dividend became %', row_to_json(d);
  end if;
  raise notice 'D1-22 ok: a received dividend keeps its date and is asked about';
end $$;

-- D1-23: when it is not clear which new date replaced the old, nothing moves,
-- nothing new is earned beside it, and it is asked about.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000023'; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D23', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D23', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform earn_dividends();
  perform pg_temp.d1_events('D23', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 7, 'amount', 0.5), jsonb_build_object('ex_date', t - 4, 'amount', 0.5)));
  perform pg_temp.d1_events('D23', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 7, 'amount', 0.5), jsonb_build_object('ex_date', t - 4, 'amount', 0.5)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 1) is not false then
    raise exception 'D1-23 FAILED: % dividends with an unclear move, expected 1', (select count(*) from holding_dividends where holding_id = h);
  end if;
  select * into d from holding_dividends where holding_id = h;
  if (d.ex_date <> t - 10 or d.review_reason is distinct from 'moved_ex_date') is not false then
    raise exception 'D1-23 FAILED: the dividend became %', row_to_json(d);
  end if;
  if ((select superseded_by from dividend_events where symbol = 'D23' and ex_date = t - 10) is not null) is not false then
    raise exception 'D1-23 FAILED: an unclear move was recorded as a replacement';
  end if;
  raise notice 'D1-23 ok: an unclear move changes nothing and is asked about';
end $$;

-- D1-24: recording a trade re-works the dividends it changes, at once; a
-- received one keeps its figures and is asked about, unless already kept.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000024'; r jsonb; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D24', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D24', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5), jsonb_build_object('ex_date', t - 12, 'amount', 0.5)));
  perform earn_dividends();
  update holding_dividends set status = 'received', evidence = 'member', credited_on = t - 2,
    received_gross = 50, received_tax = 15, received_fees = 0, received_net = 35
  where holding_id = h and ex_date = t - 12;
  r := record_trade(h, 'buy', t - 25, 10, 10, 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D1-24 FAILED: the buy was refused: %', r; end if;
  select * into d from holding_dividends where holding_id = h and ex_date = t - 20;
  if (d.units <> 110 or d.expected_gross <> 55 or d.expected_net <> 38.5) is not false then
    raise exception 'D1-24 FAILED: the earned dividend after the buy is %', row_to_json(d);
  end if;
  select * into d from holding_dividends where holding_id = h and ex_date = t - 12;
  if (d.units <> 100 or d.received_net <> 35 or d.review_reason is distinct from 'trades_changed') is not false then
    raise exception 'D1-24 FAILED: the received dividend after the buy is %', row_to_json(d);
  end if;
  update holding_dividends set review_reason = null, review_baseline = jsonb_build_object('units', 110, 'per_share', 0.5, 'ex_date', t - 12)
  where id = d.id;
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = d.id) is not null) is not false then
    raise exception 'D1-24 FAILED: units a member kept were flagged again';
  end if;
  raise notice 'D1-24 ok: a trade re-works earned dividends and flags received ones once';
end $$;

-- D1-25: fixing or deleting a trade re-works them the same way.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000024'; h2 uuid := 'd1b30000-0000-0000-0000-000000000025';
  r jsonb; v_buy uuid; v_sell uuid;
begin
  select id into v_buy from holding_trades where holding_id = h and kind = 'buy';
  r := fix_trade(v_buy, t - 15, 10, 10, 0, 0, null, 'd1a00000-0000-0000-0000-000000000001', false, null,
    (select trades_version from holdings where id = h), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D1-25 FAILED: the fix was refused: %', r; end if;
  if ((select units from holding_dividends where holding_id = h and ex_date = t - 20) <> 100) is not false then
    raise exception 'D1-25 FAILED: moving the buy after the ex-date left %', (select units from holding_dividends where holding_id = h and ex_date = t - 20);
  end if;

  perform pg_temp.d1_holding(h2, 'D25', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  r := record_trade(h2, 'sell', t - 30, 100, 10, 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  v_sell := (r ->> 'trade_id')::uuid;
  perform pg_temp.d1_events('D25', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  if (exists (select 1 from holding_dividends where holding_id = h2)) is not false then raise exception 'D1-25 FAILED: an emptied holding earned'; end if;
  r := delete_trade(v_sell, (select trades_version from holdings where id = h2), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D1-25 FAILED: the delete was refused: %', r; end if;
  if ((select units from holding_dividends where holding_id = h2) is distinct from 100) is not false then
    raise exception 'D1-25 FAILED: deleting the sale did not earn the dividend at once';
  end if;
  raise notice 'D1-25 ok: fixing or deleting a trade re-works its dividends at once';
end $$;

-- D1-26: a split recorded before an ex-date doubles that dividend's units.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000026'; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D26', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D26', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  r := record_trade(h, 'split', t - 25, 2, null, 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D1-26 FAILED: the split was refused: %', r; end if;
  if ((select units from holding_dividends where holding_id = h) <> 200 or (select expected_gross from holding_dividends where holding_id = h) <> 100) is not false then
    raise exception 'D1-26 FAILED: after the split the dividend is %', (select row_to_json(d) from holding_dividends d where holding_id = h);
  end if;
  raise notice 'D1-26 ok: a split recorded late reaches the dividend';
end $$;

-- D1-27: a new withholding rate re-works earned dividends nobody fixed, and
-- leaves received ones as they were.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000024';
begin
  update holdings set dividend_tax_pct = 15 where id = h;
  if ((select tax_pct from holding_dividends where holding_id = h and ex_date = t - 20) <> 15
     or (select expected_tax from holding_dividends where holding_id = h and ex_date = t - 20) <> 7.5) is not false then
    raise exception 'D1-27 FAILED: the earned dividend kept its old rate';
  end if;
  if ((select tax_pct from holding_dividends where holding_id = h and ex_date = t - 12) <> 30) is not false then
    raise exception 'D1-27 FAILED: a received dividend took the new rate';
  end if;
  raise notice 'D1-27 ok: a new rate reaches earned dividends only';
end $$;

-- D1-28: a holding with only its opening entry can still be deleted, and its
-- dividends go with it.
do $$
declare t date := household_today(); h uuid := 'd1b30000-0000-0000-0000-000000000028';
begin
  perform pg_temp.d1_holding(h, 'D28', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D28', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  delete from holdings where id = h;
  if (exists (select 1 from holding_dividends where holding_id = h) or exists (select 1 from holding_trades where holding_id = h)) is not false then
    raise exception 'D1-28 FAILED: the deleted holding left rows behind';
  end if;
  raise notice 'D1-28 ok: deleting a holding with only its opening entry takes its dividends with it';
end $$;

-- Cases from the final review.

-- D1-29 (C1): archiving the account a fund's dividends go to leaves the fund
-- and its trades working, and new dividends then land in the fund itself.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000029'; r jsonb;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared) values
    ('d1a40000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'D29 rupee funds', 'broker_funds', 'INR', 1000, true),
    ('d1a40000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'D29 rupee bank', 'checking', 'INR', 1000, true);
  update accounts set dividends_into_account_id = 'd1a40000-0000-0000-0000-000000000002' where id = 'd1a40000-0000-0000-0000-000000000001';
  perform pg_temp.d1_holding(h, 'D29.NS', 'india_equity', 'INR', 'd1a40000-0000-0000-0000-000000000001', t - 40, 100, 'yahoo');
  update accounts set archived_at = now() where id = 'd1a40000-0000-0000-0000-000000000002';
  update accounts set name = 'D29 rupee funds renamed' where id = 'd1a40000-0000-0000-0000-000000000001';
  r := record_trade(h, 'buy', t - 30, 1, 10, 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D1-29 FAILED: a trade on the fund was refused: %', r; end if;
  perform pg_temp.d1_events('D29.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 5, 'currency', 'INR')));
  perform earn_dividends();
  if ((select paid_into_account_id from holding_dividends where holding_id = h) is distinct from 'd1a40000-0000-0000-0000-000000000001') is not false then
    raise exception 'D1-29 FAILED: a dividend was paid into an archived account';
  end if;
  raise notice 'D1-29 ok: an archived destination leaves the fund working and dividends land in the fund';
end $$;

-- D1-30 (I1): when one holding sold between an old and a new date, a move
-- decided for the share does not crash the run for another holding that
-- already earned the new date; that one is asked about instead.
do $$
declare t date := household_today(); h1 uuid := 'd1b40000-0000-0000-0000-000000000030'; h2 uuid := 'd1b40000-0000-0000-0000-000000000130'; r jsonb;
begin
  perform pg_temp.d1_holding(h1, 'D30', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_holding(h2, 'D30', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_trade(h1, 'sell', t - 17, 100);
  perform pg_temp.d1_events('D30', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5), jsonb_build_object('ex_date', t - 14, 'amount', 0.5)));
  perform earn_dividends();
  -- The source drops the earlier date, twice.
  perform pg_temp.d1_events('D30', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 14, 'amount', 0.5)));
  perform pg_temp.d1_events('D30', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 14, 'amount', 0.5)));
  r := earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h2) <> 2
     or (select review_reason from holding_dividends where holding_id = h2 and ex_date = t - 20) is distinct from 'moved_ex_date') is not false then
    raise exception 'D1-30 FAILED: the second holding''s dividends are %',
      (select jsonb_agg(jsonb_build_object('ex', ex_date, 'reason', review_reason)) from holding_dividends where holding_id = h2);
  end if;
  raise notice 'D1-30 ok: a move decided for the share never crashes another holding''s run';
end $$;

-- D1-31 (I4): one answer that leaves out a dividend changes nothing; when the
-- next lists it again, both dividends are earned.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000031';
begin
  perform pg_temp.d1_holding(h, 'D31', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D31', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  perform pg_temp.d1_events('D31', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 12, 'amount', 3)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 1
     or (select ex_date from holding_dividends where holding_id = h) <> t - 20
     or (select review_reason from holding_dividends where holding_id = h) is not null) is not false then
    raise exception 'D1-31 FAILED: one incomplete answer changed the dividends to %',
      (select jsonb_agg(jsonb_build_object('ex', ex_date, 'reason', review_reason)) from holding_dividends where holding_id = h);
  end if;
  perform pg_temp.d1_events('D31', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5), jsonb_build_object('ex_date', t - 12, 'amount', 3)));
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 2) is not false then
    raise exception 'D1-31 FAILED: after both were listed again, % dividends', (select count(*) from holding_dividends where holding_id = h);
  end if;
  raise notice 'D1-31 ok: one incomplete answer changes nothing';
end $$;

-- D1-32 (I3): an answer with no dividends for a share that has some is a
-- failure, and a flag raised because a dividend went missing clears when it
-- is listed again.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000032'; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D32.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 40, 100, 'yahoo');
  perform pg_temp.d1_events('D32.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 5, 'currency', 'INR')));
  perform earn_dividends();
  r := pg_temp.d1_events('D32.NS', 'yahoo', '[]'::jsonb);
  if ((r ->> 'failed')::boolean is not true) is not false then raise exception 'D1-32 FAILED: an empty answer for a paying share was a success: %', r; end if;
  -- Two answers that list something else unlist it; the row is asked about.
  perform pg_temp.d1_events('D32.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 100, 'amount', 5, 'currency', 'INR')));
  perform pg_temp.d1_events('D32.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 100, 'amount', 5, 'currency', 'INR')));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where holding_id = h) is distinct from 'moved_ex_date') is not false then
    raise exception 'D1-32 FAILED: a dividend gone from the source was not asked about';
  end if;
  perform pg_temp.d1_events('D32.NS', 'yahoo', jsonb_build_array(
    jsonb_build_object('ex_date', t - 100, 'amount', 5, 'currency', 'INR'), jsonb_build_object('ex_date', t - 20, 'amount', 5, 'currency', 'INR')));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where holding_id = h) is not null) is not false then
    raise exception 'D1-32 FAILED: the flag stayed after the dividend was listed again';
  end if;
  raise notice 'D1-32 ok: an empty answer is a failure, and a missing-dividend flag clears when it returns';
end $$;

-- D1-33 (I5): two dividends on one ex-date are one dividend of both amounts,
-- and two splits on one date multiply.
do $$
declare r jsonb;
begin
  r := record_dividend_fetch('D33', 'alphavantage', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 0.5}, {"ex_date": "2025-03-01", "amount": 10}]}', '2026-07-01 10:00+04');
  if ((select amount from dividend_events where symbol = 'D33') <> 10.5 or (r ->> 'listed')::int <> 1) is not false then
    raise exception 'D1-33 FAILED: two same-day dividends became % (%)', (select amount from dividend_events where symbol = 'D33'), r;
  end if;
  r := record_dividend_fetch('D33', 'alphavantage', 'dividends',
    '{"ok": true, "items": [{"ex_date": "2025-03-01", "amount": 0.5}, {"ex_date": "2025-03-01", "amount": 10}]}', '2026-07-02 10:00+04');
  if ((r ->> 'changed_past')::int <> 0 or (select needs_splits from dividend_feed_state where symbol = 'D33' and kind = 'dividends')) is not false then
    raise exception 'D1-33 FAILED: the same answer again read as a changed amount: %', r;
  end if;
  r := record_dividend_fetch('D33', 'alphavantage', 'splits',
    '{"ok": true, "items": [{"effective_date": "2025-06-01", "ratio": 2}, {"effective_date": "2025-06-01", "ratio": 3}]}', '2026-07-03 10:00+04');
  if ((select ratio from dividend_splits where symbol = 'D33') <> 6) is not false then
    raise exception 'D1-33 FAILED: two same-day splits became %', (select ratio from dividend_splits where symbol = 'D33');
  end if;
  raise notice 'D1-33 ok: same-day dividends add up and same-day splits multiply';
end $$;

-- D1-34 (I2): one holding whose dividends cannot be recorded does not stop
-- the others; the run reports it.
do $$
declare t date := household_today(); bad uuid := 'd1b40000-0000-0000-0000-000000000034'; good uuid := 'd1b40000-0000-0000-0000-000000000134'; r jsonb;
begin
  perform pg_temp.d1_holding(bad, 'D34.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 40, 100, 'yahoo');
  perform pg_temp.d1_holding(good, 'D34US', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  -- A currency that disagrees with its fund: its dividends would land in an
  -- account of another currency, which the database refuses. The editor can
  -- no longer change a traded holding's currency (SHR-420), so the bad row is
  -- made with that check off, as a holding saved before it would be.
  alter table holdings disable trigger holdings_currency_fixed;
  update holdings set currency = 'USD' where id = bad;
  alter table holdings enable trigger holdings_currency_fixed;
  perform pg_temp.d1_events('D34.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 5, 'currency', 'INR')));
  perform pg_temp.d1_events('D34US', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  r := earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = good) <> 1) is not false then
    raise exception 'D1-34 FAILED: one holding''s error stopped another''s dividends';
  end if;
  if (coalesce(jsonb_array_length(r -> 'failures'), 0) < 1
     or not exists (select 1 from jsonb_array_elements(r -> 'failures') f where f ->> 'holding_id' = bad::text)) is not false then
    raise exception 'D1-34 FAILED: the run did not report the holding it could not do: %', r;
  end if;
  alter table holdings disable trigger holdings_currency_fixed;
  update holdings set currency = 'INR' where id = bad;
  alter table holdings enable trigger holdings_currency_fixed;
  raise notice 'D1-34 ok: one holding''s error is reported and the others are earned';
end $$;

-- D1-35 (M6): a split later found on an earned dividend's ex-date is asked
-- about; a dividend whose date went missing is not presumed received.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000035'; h2 uuid := 'd1b40000-0000-0000-0000-000000000135'; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D35', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D35', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  r := record_dividend_fetch('D35', 'alphavantage', 'splits', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('effective_date', t - 20, 'ratio', 2))));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where holding_id = h) is distinct from 'split_on_ex_date') is not false then
    raise exception 'D1-35 FAILED: a split on an earned dividend''s ex-date was not asked about';
  end if;
  perform pg_temp.d1_holding(h2, 'D35B.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 60, 100, 'yahoo');
  perform pg_temp.d1_events('D35B.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 40, 'amount', 5, 'currency', 'INR')));
  -- Presumed before it goes missing? Ex-date 40 days ago, so make it go missing first.
  delete from holding_dividends where holding_id = h2;
  perform pg_temp.d1_events('D35B.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 100, 'amount', 5, 'currency', 'INR')));
  perform pg_temp.d1_events('D35B.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 100, 'amount', 5, 'currency', 'INR')));
  insert into holding_dividends (household_id, holding_id, event_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id, review_reason)
  values ('11111111-1111-1111-1111-111111111111', h2, (select id from dividend_events where symbol = 'D35B.NS' and ex_date = t - 40), t - 40, 'INR', 100, 'trades', 5, 20.8,
    500, 104, 0, 396, 'earned', 'feed', 'd1a00000-0000-0000-0000-000000000003', 'moved_ex_date');
  perform earn_dividends();
  if ((select status from holding_dividends where holding_id = h2 and ex_date = t - 40) <> 'earned') is not false then
    raise exception 'D1-35 FAILED: a dividend gone from the source was presumed received';
  end if;
  raise notice 'D1-35 ok: a split on the ex-date is asked about, and a missing dividend is not presumed';
end $$;

-- D1-36 (M7): a dividend added by hand near two feed dividends is asked about
-- once; running again changes nothing.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000036'; v int;
begin
  perform pg_temp.d1_holding(h, 'D36', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values ('11111111-1111-1111-1111-111111111111', h, t - 15, 'USD', 100, 'stated', 0.5, 30, 50, 15, 0, 35, 'earned', 'app');
  perform pg_temp.d1_events('D36', 'alphavantage', jsonb_build_array(
    jsonb_build_object('ex_date', t - 20, 'amount', 0.5), jsonb_build_object('ex_date', t - 10, 'amount', 0.5)));
  perform earn_dividends();
  select version into v from holding_dividends where holding_id = h and event_id is null;
  perform earn_dividends();
  perform earn_dividends();
  if ((select version from holding_dividends where holding_id = h and event_id is null) <> v) is not false then
    raise exception 'D1-36 FAILED: the possible-duplicate question moved on every run';
  end if;
  raise notice 'D1-36 ok: a possible duplicate is asked about once';
end $$;

-- D1-37 (M1): a holding whose class becomes a share class takes that class's
-- withholding when it has none.
do $$
begin
  insert into holdings (id, household_id, name, asset_class, currency, quantity, value_aed)
  values ('d1b40000-0000-0000-0000-000000000037', '11111111-1111-1111-1111-111111111111', 'D37', 'commodity', 'USD', 1, 0);
  update holdings set asset_class = 'us_equity' where id = 'd1b40000-0000-0000-0000-000000000037';
  if ((select dividend_tax_pct from holdings where id = 'd1b40000-0000-0000-0000-000000000037') is distinct from 30) is not false then
    raise exception 'D1-37 FAILED: the new share class left withholding at %', (select dividend_tax_pct from holdings where id = 'd1b40000-0000-0000-0000-000000000037');
  end if;
  raise notice 'D1-37 ok: a holding becoming a share takes its class''s withholding';
end $$;

-- D1-38 (M11): a dividend before a 10:1 split, first fetched after it from a
-- source that adjusts, is earned at the units on the ex-date times the amount
-- on the ex-date's basis.
do $$
declare t date := household_today(); h uuid := 'd1b40000-0000-0000-0000-000000000038'; r jsonb; d holding_dividends%rowtype;
begin
  perform pg_temp.d1_holding(h, 'D38.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 60, 100, 'yahoo');
  perform pg_temp.d1_trade(h, 'split', t - 10, 10);
  r := record_dividend_fetch('D38.NS', 'yahoo', 'splits', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('effective_date', t - 10, 'ratio', 10))));
  perform pg_temp.d1_events('D38.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 30, 'amount', 0.5, 'currency', 'INR')));
  perform earn_dividends();
  select * into d from holding_dividends where holding_id = h;
  if (d.units <> 100 or d.per_share <> 5 or d.expected_gross <> 500) is not false then
    raise exception 'D1-38 FAILED: the dividend before the split is %', row_to_json(d);
  end if;
  raise notice 'D1-38 ok: a dividend fetched after a split is earned on its ex-date''s basis';
end $$;

-- ---------------------------------------------------------------------------
-- Dividends (SHR-366), PR 2: receipts. Each case gets its own dollar broker
-- fund (balance 100, confirmed at the start of the 1st of last month), a
-- holding in it, and an earned dividend of 10 units at 1.00 with 30% withheld
-- (net 7), ex-dated the 2nd and paid the 5th of last month.
-- ---------------------------------------------------------------------------
create or replace function pg_temp.d2_m1() returns date language sql as $$
  select (date_trunc('month', household_today()) - interval '1 month')::date;
$$;
create or replace function pg_temp.d2_case(p_confirmed timestamptz default 'epoch') returns jsonb language plpgsql as $$
declare v_fund uuid := gen_random_uuid(); v_holding uuid := gen_random_uuid(); v_div uuid := gen_random_uuid(); m1 date := pg_temp.d2_m1();
begin
  insert into accounts (id, household_id, name, type, currency, balance, balance_as_of, is_shared)
  values (v_fund, '11111111-1111-1111-1111-111111111111', 'D2 fund ' || left(v_fund::text, 4), 'broker_funds', 'USD', 100,
    case when p_confirmed = 'epoch' then m1::timestamp at time zone 'Asia/Dubai' else p_confirmed end, true);
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, funds_account_id)
  values (v_holding, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'D2 ' || left(v_holding::text, 4), 'us_equity', 'USD', 10, 10, 0, v_fund);
  insert into holding_dividends (id, household_id, holding_id, ex_date, pay_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id)
  values (v_div, '11111111-1111-1111-1111-111111111111', v_holding, m1 + 1, m1 + 4, 'USD', 10, 'trades', 1, 30, 10, 3, 0, 7, 'earned', 'feed', v_fund);
  return jsonb_build_object('fund', v_fund, 'holding', v_holding, 'dividend', v_div);
end $$;
create or replace function pg_temp.d2_bal(p_fund uuid) returns numeric language sql as $$ select balance from accounts where id = p_fund; $$;
-- Preview, then save exactly what was previewed.
create or replace function pg_temp.d2_save(p_dividend uuid, p_change jsonb) returns jsonb language plpgsql as $$
declare p jsonb;
begin
  p := preview_dividend(p_dividend, p_change, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if not coalesce((p ->> 'ok')::boolean, false) then return p; end if;
  return save_dividend(p_dividend, p_change, (p ->> 'version')::int, p -> 'confirmations', p_member_id => '22222222-2222-2222-2222-0000000000b7');
end $$;
create or replace function pg_temp.d2_fix_confirmation(p_fund uuid, p_balance numeric, p_day date) returns void language sql as $$
  update accounts set balance = p_balance, balance_as_of = p_day::timestamp at time zone 'Asia/Dubai' where id = p_fund;
$$;

-- D2-01: recording a dividend received into its fund moves the fund once.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb; d holding_dividends%rowtype;
begin
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record"}');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D2-01 FAILED: record refused: %', r; end if;
  select * into d from holding_dividends where id = (c ->> 'dividend')::uuid;
  if (d.status <> 'received' or d.received_net <> 7 or d.evidence <> 'member' or d.credited_on <> pg_temp.d2_m1() + 4) is not false then
    raise exception 'D2-01 FAILED: the dividend is %', row_to_json(d);
  end if;
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107) is not false then raise exception 'D2-01 FAILED: the fund is %', pg_temp.d2_bal((c ->> 'fund')::uuid); end if;
  if ((select count(*) from account_balance_events where account_id = (c ->> 'fund')::uuid and new_balance = 107) <> 1) is not false then
    raise exception 'D2-01 FAILED: the movement was not recorded as a balance change';
  end if;
  raise notice 'D2-01 ok: a receipt moves its fund once';
end $$;

-- D2-02: every change follows the balance rule (spec 5.4's table).
do $$
declare c jsonb; f uuid; dv uuid; b jsonb; r jsonb; m1 date := pg_temp.d2_m1();
begin
  -- Fixed to 6.80 before any later confirmation: -0.20.
  c := pg_temp.d2_case(); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := pg_temp.d2_save(dv, '{"action": "fix", "received_gross": 10, "received_tax": 3, "received_fees": 0.2}');
  if (pg_temp.d2_bal(f) <> 106.8) is not false then raise exception 'D2-02 FAILED: fixed to 6.80 the fund is %', pg_temp.d2_bal(f); end if;
  -- Then confirmed at 106.80 on the 10th and fixed to 6.60: the confirmation holds the real figure.
  perform pg_temp.d2_fix_confirmation(f, 106.8, m1 + 9);
  r := pg_temp.d2_save(dv, '{"action": "fix", "received_gross": 10, "received_tax": 3, "received_fees": 0.4}');
  if ((r ->> 'ok')::boolean is not true or pg_temp.d2_bal(f) <> 106.8) is not false then
    raise exception 'D2-02 FAILED: a fix after a later confirmation moved the fund to % (%)', pg_temp.d2_bal(f), r;
  end if;

  -- Its credit date moved to before the confirmation: -7.
  c := pg_temp.d2_case(); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := pg_temp.d2_save(dv, jsonb_build_object('action', 'fix', 'credited_on', m1 - 1));
  if (pg_temp.d2_bal(f) <> 100) is not false then raise exception 'D2-02 FAILED: moved before the confirmation the fund is % (%)', pg_temp.d2_bal(f), r; end if;

  -- Moved to fund B, confirmed on the 6th: A -7, B unchanged.
  c := pg_temp.d2_case(); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  b := pg_temp.d2_case(m1 + 5);
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := pg_temp.d2_save(dv, jsonb_build_object('action', 'fix', 'paid_into_account_id', b ->> 'fund'));
  if (pg_temp.d2_bal(f) <> 100 or pg_temp.d2_bal((b ->> 'fund')::uuid) <> 100) is not false then
    raise exception 'D2-02 FAILED: moving funds left A at %, B at % (%)', pg_temp.d2_bal(f), pg_temp.d2_bal((b ->> 'fund')::uuid), r;
  end if;

  -- Skipped after the confirmation: -7; restored: nothing until received again.
  c := pg_temp.d2_case(); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := pg_temp.d2_save(dv, '{"action": "skip"}');
  if (pg_temp.d2_bal(f) <> 100) is not false then raise exception 'D2-02 FAILED: skipping left the fund at %', pg_temp.d2_bal(f); end if;
  r := pg_temp.d2_save(dv, '{"action": "restore"}');
  if (pg_temp.d2_bal(f) <> 100 or (select status from holding_dividends where id = dv) <> 'earned') is not false then
    raise exception 'D2-02 FAILED: restoring moved the fund to % or left it %', pg_temp.d2_bal(f), (select status from holding_dividends where id = dv);
  end if;

  -- Skipped when the fund was confirmed on the 7th: nothing moves.
  c := pg_temp.d2_case(); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  perform pg_temp.d2_fix_confirmation(f, 107, m1 + 6);
  r := pg_temp.d2_save(dv, '{"action": "skip"}');
  if (pg_temp.d2_bal(f) <> 107) is not false then raise exception 'D2-02 FAILED: a skip before the confirmation moved the fund to %', pg_temp.d2_bal(f); end if;
  raise notice 'D2-02 ok: fixes, moves, skips and restores follow the balance rule';
end $$;

-- D2-03: a fund never confirmed is moved by every receipt, without a question.
do $$
declare c jsonb := pg_temp.d2_case(null); p jsonb; r jsonb;
begin
  p := preview_dividend((c ->> 'dividend')::uuid, '{"action": "record"}', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (p ->> 'asks' is not null) is not false then raise exception 'D2-03 FAILED: an unconfirmed fund asked %', p ->> 'asks'; end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record"}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107) is not false then raise exception 'D2-03 FAILED: the fund is %', pg_temp.d2_bal((c ->> 'fund')::uuid); end if;
  raise notice 'D2-03 ok: an unconfirmed fund is moved, with no question';
end $$;

-- D2-04: a fund confirmed on the pay date asks whether the dividend was
-- already in that balance, and the answer decides.
do $$
declare m1 date := pg_temp.d2_m1(); c jsonb; p jsonb; r jsonb;
begin
  c := pg_temp.d2_case((m1 + 4)::timestamp at time zone 'Asia/Dubai');
  p := preview_dividend((c ->> 'dividend')::uuid, '{"action": "record"}', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (p ->> 'asks' is distinct from 'already_included' or (p ->> 'asks_confirmed_on')::date is distinct from m1 + 4) is not false then
    raise exception 'D2-04 FAILED: the preview asked %', p;
  end if;
  r := save_dividend((c ->> 'dividend')::uuid, '{"action": "record"}', (p ->> 'version')::int, p -> 'confirmations', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'needs_answer') is not false then raise exception 'D2-04 FAILED: a save without the answer gave %', r; end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record", "already_included": true}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 100 or (select credited_on from holding_dividends where id = (c ->> 'dividend')::uuid) <> m1 + 4) is not false then
    raise exception 'D2-04 FAILED: already included moved the fund to % (%)', pg_temp.d2_bal((c ->> 'fund')::uuid), r;
  end if;
  c := pg_temp.d2_case((m1 + 4)::timestamp at time zone 'Asia/Dubai');
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record", "already_included": false}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107 or (select credited_on from holding_dividends where id = (c ->> 'dividend')::uuid) <> household_today()) is not false then
    raise exception 'D2-04 FAILED: arrived after left the fund at % (%)', pg_temp.d2_bal((c ->> 'fund')::uuid), r;
  end if;
  raise notice 'D2-04 ok: a same-day confirmation is asked about, and the answer decides';
end $$;

-- D2-05: a save at an older version, or after the fund was confirmed since
-- the preview, saves nothing.
do $$
declare c jsonb := pg_temp.d2_case(); dv uuid; p jsonb; r jsonb;
begin
  dv := (c ->> 'dividend')::uuid;
  p := preview_dividend(dv, '{"action": "record"}', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  r := save_dividend(dv, '{"action": "record"}', (p ->> 'version')::int - 1, p -> 'confirmations', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'D2-05 FAILED: an old version gave %', r; end if;
  perform pg_temp.d2_fix_confirmation((c ->> 'fund')::uuid, 100, pg_temp.d2_m1() + 2);
  r := save_dividend(dv, '{"action": "record"}', (p ->> 'version')::int, p -> 'confirmations', p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'fund_confirmed_since') is not false then raise exception 'D2-05 FAILED: a changed confirmation gave %', r; end if;
  if ((select status from holding_dividends where id = dv) <> 'earned' or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 100) is not false then
    raise exception 'D2-05 FAILED: a refused save changed something';
  end if;
  raise notice 'D2-05 ok: a stale version or confirmation saves nothing';
end $$;

-- D2-06: received net is worked out from gross, withholding and fees.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb;
begin
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record", "received_gross": 10, "received_tax": 3, "received_fees": 0.5, "received_net": 99}');
  if ((select received_net from holding_dividends where id = (c ->> 'dividend')::uuid) <> 6.5) is not false then
    raise exception 'D2-06 FAILED: net is % (%)', (select received_net from holding_dividends where id = (c ->> 'dividend')::uuid), r;
  end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "fix", "received_gross": 10, "received_tax": 11}');
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'D2-06 FAILED: withholding above gross gave %', r; end if;
  raise notice 'D2-06 ok: net is gross less withholding and fees, and impossible figures are refused';
end $$;

-- D2-07: a dividend into a bank account, or with no destination, moves
-- nothing; a presumed one fixed with the company's figures is received.
do $$
declare c jsonb; dv uuid := gen_random_uuid(); r jsonb; d holding_dividends%rowtype; bank uuid := gen_random_uuid();
  h uuid := 'd2b00000-0000-0000-0000-000000000007'; m1 date := pg_temp.d2_m1();
begin
  -- An Indian share paying the rupee bank account, presumed received, then
  -- fixed with the company's credit intimation.
  perform pg_temp.d1_holding(h, 'D207.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', m1 - 60, 100, 'yahoo');
  insert into accounts (id, household_id, name, type, currency, balance, balance_as_of, is_shared)
  values (bank, '11111111-1111-1111-1111-111111111111', 'D2 rupee bank', 'checking', 'INR', 500, now() - interval '60 days', true);
  insert into holding_dividends (id, household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, credited_on, credited_on_estimated, source, paid_into_account_id)
  values (dv, '11111111-1111-1111-1111-111111111111', h, m1 - 30, 'INR', 100, 'trades', 0.1, 20.8, 10, 2.08, 0, 7.92,
    'presumed', m1, true, 'feed', bank);
  r := pg_temp.d2_save(dv, '{"action": "fix", "received_gross": 10, "received_tax": 2.08, "received_fees": 0}');
  select * into d from holding_dividends where id = dv;
  if (d.status <> 'received' or d.evidence <> 'member' or d.received_net <> 7.92 or pg_temp.d2_bal(bank) <> 500) is not false then
    raise exception 'D2-07 FAILED: the presumed dividend became % and the bank %', row_to_json(d), pg_temp.d2_bal(bank);
  end if;
  c := pg_temp.d2_case(); dv := (c ->> 'dividend')::uuid;
  update holding_dividends set paid_into_account_id = null where id = dv;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  if ((select status from holding_dividends where id = dv) <> 'received' or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 100) is not false then
    raise exception 'D2-07 FAILED: a dividend with no destination moved a fund (%)', r;
  end if;
  raise notice 'D2-07 ok: a bank or no destination moves nothing; a presumed dividend fixed is received';
end $$;

-- D2-08: a destination in another currency is refused.
do $$
declare c jsonb := pg_temp.d2_case(); p jsonb; r jsonb;
begin
  p := preview_dividend((c ->> 'dividend')::uuid, jsonb_build_object('action', 'fix', 'paid_into_account_id', 'd1a00000-0000-0000-0000-000000000002'),
    p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (p ->> 'error' is distinct from 'currency_mismatch') is not false then raise exception 'D2-08 FAILED: a rupee destination gave %', p; end if;
  r := save_dividend((c ->> 'dividend')::uuid, jsonb_build_object('action', 'fix', 'paid_into_account_id', 'd1a00000-0000-0000-0000-000000000002'), 1, '{}'::jsonb,
    p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'currency_mismatch') is not false then raise exception 'D2-08 FAILED: the save gave %', r; end if;
  raise notice 'D2-08 ok: a destination in another currency is refused';
end $$;

-- D2-09: a received dividend in a fund since closed cannot move it.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb;
begin
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record"}');
  update accounts set archived_at = now() where id = (c ->> 'fund')::uuid;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "skip"}');
  if (r ->> 'error' is distinct from 'fund_archived' or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107) is not false then
    raise exception 'D2-09 FAILED: skipping in a closed fund gave % (fund %)', r, pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  raise notice 'D2-09 ok: a closed fund is not moved';
end $$;

-- D2-10: a dividend added by hand, and an import run twice.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb; m1 date := pg_temp.d2_m1(); n int;
begin
  r := pg_temp.d2_save(null, jsonb_build_object('action', 'add', 'holding_id', c ->> 'holding', 'ex_date', m1 + 15, 'units', 10, 'per_share', 0.5,
    'credited_on', m1 + 20, 'received_gross', 5, 'received_tax', 1.5, 'received_fees', 0));
  if ((r ->> 'ok')::boolean is not true or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 103.5
     or not exists (select 1 from holding_dividends where holding_id = (c ->> 'holding')::uuid and source = 'app' and units_basis = 'stated' and status = 'received')) is not false then
    raise exception 'D2-10 FAILED: the added dividend gave % (fund %)', r, pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  r := pg_temp.d2_save(null, jsonb_build_object('action', 'add', 'holding_id', c ->> 'holding', 'units', 10, 'per_share', 0.5));
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'D2-10 FAILED: an add with no dates gave %', r; end if;
  for n in 1..2 loop
    r := pg_temp.d2_save(null, jsonb_build_object('action', 'add', 'holding_id', c ->> 'holding', 'ex_date', m1 + 25, 'units', 10, 'per_share', 0.5,
      'credited_on', m1 + 27, 'received_gross', 5, 'received_tax', 1.5, 'received_fees', 0, 'evidence', 'intimation', 'import_ref', 'X1'));
  end loop;
  if ((select count(*) from holding_dividends where import_ref = 'X1') <> 1 or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107) is not false then
    raise exception 'D2-10 FAILED: an import run twice made % rows and left the fund at %',
      (select count(*) from holding_dividends where import_ref = 'X1'), pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  raise notice 'D2-10 ok: added and imported dividends, an import rerun changes nothing';
end $$;

-- D2-11: keeping a received dividend's figures after the feed or the trades
-- changed under it is not asked about again.
do $$
declare t date := household_today(); h uuid := 'd2b00000-0000-0000-0000-000000000011'; dv uuid; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D211', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D211', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  select id into dv from holding_dividends where holding_id = h;
  r := pg_temp.d2_save(dv, jsonb_build_object('action', 'record', 'credited_on', t - 5));
  perform pg_temp.d1_events('D211', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.6)));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is distinct from 'feed_changed') is not false then raise exception 'D2-11 FAILED: the feed change was not flagged'; end if;
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is not null) is not false then raise exception 'D2-11 FAILED: a kept feed figure was flagged again (%)', r; end if;
  r := record_trade(h, 'buy', t - 30, 10, 10, 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((select review_reason from holding_dividends where id = dv) is distinct from 'trades_changed') is not false then raise exception 'D2-11 FAILED: the trade change was not flagged'; end if;
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is not null) is not false then raise exception 'D2-11 FAILED: kept units were flagged again'; end if;
  raise notice 'D2-11 ok: what a member keeps is not asked about again';
end $$;

-- D2-12: a possible duplicate kept apart is not asked about again.
do $$
declare t date := household_today(); h uuid := 'd2b00000-0000-0000-0000-000000000012'; dv uuid; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D212', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values ('11111111-1111-1111-1111-111111111111', h, t - 15, 'USD', 100, 'stated', 0.5, 30, 50, 15, 0, 35, 'earned', 'app')
  returning id into dv;
  perform pg_temp.d1_events('D212', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is distinct from 'possible_duplicate') is not false then raise exception 'D2-12 FAILED: not asked about'; end if;
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is not null) is not false then raise exception 'D2-12 FAILED: a kept duplicate question came back'; end if;
  -- Kept apart, the feed's dividend is another one, so it is earned beside it.
  if ((select count(*) from holding_dividends where holding_id = h and event_id is not null and units = 100) <> 1) is not false then
    raise exception 'D2-12 FAILED: the feed''s dividend was never earned beside the one kept apart';
  end if;
  raise notice 'D2-12 ok: a possible duplicate kept apart stays answered, and the feed''s own is earned';
end $$;

-- D2-13: a possible duplicate linked to the feed's dividend is one dividend.
do $$
declare t date := household_today(); h uuid := 'd2b00000-0000-0000-0000-000000000013'; dv uuid; ev uuid; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D213', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values ('11111111-1111-1111-1111-111111111111', h, t - 15, 'USD', 100, 'stated', 0.5, 30, 50, 15, 0, 35, 'earned', 'app')
  returning id into dv;
  perform pg_temp.d1_events('D213', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  select id into ev from dividend_events where symbol = 'D213';
  r := link_dividend(dv, ev, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'D2-13 FAILED: link refused: %', r; end if;
  perform earn_dividends();
  if ((select count(*) from holding_dividends where holding_id = h) <> 1 or (select event_id from holding_dividends where holding_id = h) <> ev
     or (select review_reason from holding_dividends where holding_id = h) is not null) is not false then
    raise exception 'D2-13 FAILED: after linking, %', (select jsonb_agg(to_jsonb(d)) from holding_dividends d where holding_id = h);
  end if;
  r := link_dividend(dv, ev, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'already_linked') is not false then raise exception 'D2-13 FAILED: a second link gave %', r; end if;
  raise notice 'D2-13 ok: a linked duplicate is one dividend';
end $$;

-- D2-14: a member's answer about a one-off part.
do $$
declare t date := household_today(); h uuid := 'd2b00000-0000-0000-0000-000000000014'; ev uuid; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D214.NS', 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', t - 40, 100, 'yahoo');
  perform pg_temp.d1_events('D214.NS', 'yahoo', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 76, 'currency', 'INR')));
  perform earn_dividends();
  select id into ev from dividend_events where symbol = 'D214.NS';
  r := set_special_part(ev, 66, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if ((select special_per_share from dividend_special_parts where event_id = ev) is distinct from 66) is not false then raise exception 'D2-14 FAILED: 66 not stored (%)', r; end if;
  r := set_special_part(ev, 80, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'D2-14 FAILED: 80 gave %', r; end if;
  r := set_special_part(ev, null, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (exists (select 1 from dividend_special_parts where event_id = ev)) is not false then raise exception 'D2-14 FAILED: clearing left the answer'; end if;
  r := set_special_part((select id from dividend_events where symbol = 'D6' limit 1), 0, p_member_id => '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'D2-14 FAILED: an event the household has nothing on gave %', r; end if;
  raise notice 'D2-14 ok: a one-off answer is stored, bounded and cleared';
end $$;

-- The bot's morning question about dividends paid into a fund (Task 3). A
-- second holding in the same fund, with a dividend of net 3.50.
create or replace function pg_temp.d2_more(p_fund uuid) returns uuid language plpgsql as $$
declare v_holding uuid := gen_random_uuid(); v_div uuid := gen_random_uuid(); m1 date := pg_temp.d2_m1();
begin
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, funds_account_id)
  values (v_holding, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, 'D2 more', 'us_equity', 'USD', 5, 10, 0, p_fund);
  insert into holding_dividends (id, household_id, holding_id, ex_date, pay_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source, paid_into_account_id)
  values (v_div, '11111111-1111-1111-1111-111111111111', v_holding, m1 + 1, m1 + 4, 'USD', 5, 'trades', 1, 30, 5, 1.5, 0, 3.5, 'earned', 'feed', p_fund);
  return v_div;
end $$;
-- A proposal as the morning check makes it, for these dividends in this fund.
create or replace function pg_temp.d2_proposal(p_fund uuid, p_dividends uuid[], p_ask text default null, p_answer text default null) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id, status)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', 'dividends_received',
    jsonb_build_object('fund_id', p_fund, 'fund_name', 'D2 fund', 'currency', 'USD',
      'confirmation', (select balance_as_of::text from accounts where id = p_fund), 'ask', p_ask, 'answer', p_answer,
      'lines', (select jsonb_agg(jsonb_build_object('dividend_id', d.id, 'version', d.version, 'holding_name', 'D2', 'net', d.expected_net, 'pay_date', d.pay_date) order by d.id)
                from holding_dividends d where d.id = any(p_dividends))),
    1, 'proposed')
  returning id into v_id;
  return v_id;
end $$;

-- D2-15: one "yes" receives every dividend in the question, once.
do $$
declare c jsonb := pg_temp.d2_case(); f uuid; d1 uuid; d2 uuid; p uuid; r jsonb;
begin
  f := (c ->> 'fund')::uuid; d1 := (c ->> 'dividend')::uuid; d2 := pg_temp.d2_more(f);
  p := pg_temp.d2_proposal(f, array[d1, d2]);
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'applied' or (select count(*) from holding_dividends where id in (d1, d2) and status = 'received' and proposal_id = p) <> 2
     or pg_temp.d2_bal(f) <> 110.5 or (r ->> 'moved')::numeric <> 10.5 or (r ->> 'total')::numeric <> 10.5
     or (select count(*) from jsonb_array_elements(r -> 'lines') l where (l ->> 'moved')::numeric = (l ->> 'net')::numeric
           and (l ->> 'gross')::numeric > 0 and (l ->> 'tax')::numeric > 0 and l ? 'per_share' and l ? 'units' and l ? 'pay_date') <> 2) is not false then
    raise exception 'D2-15 FAILED: applying gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'applied' or pg_temp.d2_bal(f) <> 110.5) is not false then raise exception 'D2-15 FAILED: a second yes gave % and the fund %', r, pg_temp.d2_bal(f); end if;
  raise notice 'D2-15 ok: one yes receives every line, once';
end $$;

-- D2-16: a line changed since the question: nothing is saved.
do $$
declare c jsonb := pg_temp.d2_case(); f uuid; d1 uuid; d2 uuid; p uuid; r jsonb;
begin
  f := (c ->> 'fund')::uuid; d1 := (c ->> 'dividend')::uuid; d2 := pg_temp.d2_more(f);
  p := pg_temp.d2_proposal(f, array[d1, d2]);
  r := pg_temp.d2_save(d2, '{"action": "fix", "note": "changed"}');
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'stale' or exists (select 1 from holding_dividends where id in (d1, d2) and status = 'received') or pg_temp.d2_bal(f) <> 100) is not false then
    raise exception 'D2-16 FAILED: a changed line gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  raise notice 'D2-16 ok: a line changed since the question saves nothing';
end $$;

-- D2-17: the fund confirmed since the question: nothing is saved.
do $$
declare c jsonb := pg_temp.d2_case(); f uuid; p uuid; r jsonb;
begin
  f := (c ->> 'fund')::uuid;
  p := pg_temp.d2_proposal(f, array[(c ->> 'dividend')::uuid]);
  perform pg_temp.d2_fix_confirmation(f, 100, pg_temp.d2_m1() + 2);
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'stale' or pg_temp.d2_bal(f) <> 100) is not false then raise exception 'D2-17 FAILED: gave % and the fund %', r, pg_temp.d2_bal(f); end if;
  raise notice 'D2-17 ok: a fund confirmed since the question saves nothing';
end $$;

-- D2-18: asked whether it was already in the balance confirmed on the pay
-- date, the answer decides.
do $$
declare m1 date := pg_temp.d2_m1(); c jsonb; f uuid; dv uuid; p uuid; r jsonb;
begin
  c := pg_temp.d2_case((m1 + 4)::timestamp at time zone 'Asia/Dubai'); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  p := pg_temp.d2_proposal(f, array[dv], 'already_included', 'included');
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'applied' or pg_temp.d2_bal(f) <> 100 or (select credited_on from holding_dividends where id = dv) <> m1 + 4
     or (r ->> 'moved')::numeric <> 0 or (r -> 'lines' -> 0 ->> 'moved')::numeric <> 0) is not false then
    raise exception 'D2-18 FAILED: "included" gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  c := pg_temp.d2_case((m1 + 4)::timestamp at time zone 'Asia/Dubai'); f := (c ->> 'fund')::uuid; dv := (c ->> 'dividend')::uuid;
  p := pg_temp.d2_proposal(f, array[dv], 'already_included', 'not_included');
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'applied' or pg_temp.d2_bal(f) <> 107 or (select credited_on from holding_dividends where id = dv) <> household_today()) is not false then
    raise exception 'D2-18 FAILED: "not included" gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  raise notice 'D2-18 ok: the answer about the confirmed balance decides';
end $$;

-- D2-19: the morning check marks a dividend asked about, and can clear it to
-- ask again.
do $$
declare c jsonb := pg_temp.d2_case(); dv uuid;
begin
  dv := (c ->> 'dividend')::uuid;
  perform mark_dividends_asked(array[dv]);
  if ((select asked_at from holding_dividends where id = dv) is null) is not false then raise exception 'D2-19 FAILED: not marked asked'; end if;
  perform mark_dividends_asked(array[dv], false);
  if ((select asked_at from holding_dividends where id = dv) is not null) is not false then raise exception 'D2-19 FAILED: not cleared'; end if;
  raise notice 'D2-19 ok: asked is marked and cleared';
end $$;

-- D2-20: a line refused after another was saved rolls that one back too. The
-- fund was confirmed at the start of one line's pay date, so that line needs
-- the answer this question never asked; the other is paid later and saves.
do $$
declare m1 date := pg_temp.d2_m1(); c jsonb; f uuid; d1 uuid; d2 uuid; p uuid; r jsonb;
begin
  c := pg_temp.d2_case((m1 + 4)::timestamp at time zone 'Asia/Dubai'); f := (c ->> 'fund')::uuid; d1 := (c ->> 'dividend')::uuid;
  d2 := pg_temp.d2_more(f);
  -- The first line saved (by id) is the one paid later.
  update holding_dividends set pay_date = m1 + 6 where id = least(d1, d2);
  p := pg_temp.d2_proposal(f, array[d1, d2]);
  r := apply_bot_proposal(p, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'stale' or exists (select 1 from holding_dividends where id in (d1, d2) and status = 'received') or pg_temp.d2_bal(f) <> 100) is not false then
    raise exception 'D2-20 FAILED: gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  raise notice 'D2-20 ok: a refused line rolls back the lines saved before it';
end $$;

-- D2-21: a save at a version someone else has moved on from is stale, even
-- when what they did (recording it first) would also refuse the change.
do $$
declare c jsonb := pg_temp.d2_case(); dv uuid; pv jsonb; r jsonb;
begin
  dv := (c ->> 'dividend')::uuid;
  pv := preview_dividend(dv, '{"action": "record"}', '22222222-2222-2222-2222-0000000000b7');
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := save_dividend(dv, '{"action": "record"}', (pv ->> 'version')::integer, pv -> 'confirmations', '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'stale' or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 107) is not false then
    raise exception 'D2-21 FAILED: the second save gave % and the fund %', r, pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  raise notice 'D2-21 ok: a save on a version since moved on is stale';
end $$;

-- D2-22: a fund confirmed since the preview refuses the save as such, even
-- when the new confirmation would also ask whether it was already in: the
-- member is shown the change again, question and all.
do $$
declare c jsonb := pg_temp.d2_case(); dv uuid; f uuid; pv jsonb; r jsonb;
begin
  dv := (c ->> 'dividend')::uuid; f := (c ->> 'fund')::uuid;
  pv := preview_dividend(dv, '{"action": "record"}', '22222222-2222-2222-2222-0000000000b7');
  perform pg_temp.d2_fix_confirmation(f, 107, pg_temp.d2_m1() + 5);
  r := save_dividend(dv, '{"action": "record"}', (pv ->> 'version')::integer, pv -> 'confirmations', '22222222-2222-2222-2222-0000000000b7');
  if (pv ->> 'asks' is not null or r ->> 'error' is distinct from 'fund_confirmed_since' or pg_temp.d2_bal(f) <> 107) is not false then
    raise exception 'D2-22 FAILED: the preview asked % and the save gave % with the fund %', pv ->> 'asks', r, pg_temp.d2_bal(f);
  end if;
  raise notice 'D2-22 ok: a fund confirmed since the preview is reported before a new question';
end $$;

-- D2-23: a receipt is never dated after today. Recorded before its pay date,
-- it arrived today; a credit date after today is refused, for a record, a fix
-- and an add alike, since a future date would count after every later
-- confirmation of the fund, including one that already holds it.
do $$
declare c jsonb := pg_temp.d2_case(); dv uuid; f uuid; pv jsonb; r jsonb; h uuid;
begin
  dv := (c ->> 'dividend')::uuid; f := (c ->> 'fund')::uuid; h := (c ->> 'holding')::uuid;
  update holding_dividends set pay_date = household_today() + 10 where id = dv;
  pv := preview_dividend(dv, '{"action": "record"}', '22222222-2222-2222-2222-0000000000b7');
  if ((pv -> 'dividend' ->> 'credited_on')::date is distinct from household_today()) is not false then
    raise exception 'D2-23 FAILED: recorded before its pay date, it was credited on %', pv -> 'dividend' ->> 'credited_on';
  end if;
  r := preview_dividend(dv, jsonb_build_object('action', 'record', 'credited_on', household_today() + 1), '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'credited_in_future') is not false then raise exception 'D2-23 FAILED: a record dated tomorrow gave %', r; end if;
  r := pg_temp.d2_save(dv, '{"action": "record"}');
  r := preview_dividend(dv, jsonb_build_object('action', 'fix', 'credited_on', household_today() + 30), '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'credited_in_future') is not false then raise exception 'D2-23 FAILED: a fix dated next month gave %', r; end if;
  r := preview_dividend(null, jsonb_build_object('action', 'add', 'holding_id', h, 'credited_on', household_today() + 1, 'units', 5, 'per_share', 1),
    '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'credited_in_future') is not false then raise exception 'D2-23 FAILED: an add dated tomorrow gave %', r; end if;
  if (pg_temp.d2_bal(f) <> 107) is not false then raise exception 'D2-23 FAILED: the fund is %', pg_temp.d2_bal(f); end if;
  raise notice 'D2-23 ok: a receipt is never dated after today';
end $$;

-- D2-24: a split on the ex-date kept as it is is not asked about again, and
-- keeping it does not undo a feed change kept before it.
do $$
declare t date := household_today(); h uuid := 'd2b00000-0000-0000-0000-000000000024'; dv uuid; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D224', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D224', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.5)));
  perform earn_dividends();
  select id into dv from holding_dividends where holding_id = h;
  r := pg_temp.d2_save(dv, jsonb_build_object('action', 'record', 'credited_on', t - 5));
  perform pg_temp.d1_events('D224', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 20, 'amount', 0.6)));
  perform earn_dividends();
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  r := record_dividend_fetch('D224', 'alphavantage', 'splits', jsonb_build_object('ok', true, 'items', jsonb_build_array(
    jsonb_build_object('effective_date', t - 20, 'ratio', 2))));
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is distinct from 'split_on_ex_date') is not false then raise exception 'D2-24 FAILED: the split was not asked about'; end if;
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  perform earn_dividends();
  perform earn_dividends();
  if ((select review_reason from holding_dividends where id = dv) is not null) is not false then
    raise exception 'D2-24 FAILED: a kept split came back as %', (select review_reason from holding_dividends where id = dv);
  end if;
  raise notice 'D2-24 ok: a kept split stays answered, with what was kept before it';
end $$;

-- D2-25: once one member's "yes" records dividends, every other question
-- still open about any of them is answered; a dividend only that other
-- question asked about is asked about again.
do $$
declare c jsonb := pg_temp.d2_case(); f uuid; d1 uuid; d2 uuid; p1 uuid; p2 uuid; r jsonb;
begin
  f := (c ->> 'fund')::uuid; d1 := (c ->> 'dividend')::uuid; d2 := pg_temp.d2_more(f);
  p1 := pg_temp.d2_proposal(f, array[d1]);
  p2 := pg_temp.d2_proposal(f, array[d1, d2]);
  update holding_dividends set asked_at = now() where id in (d1, d2);
  r := apply_bot_proposal(p1, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'applied') is not false then raise exception 'D2-25 FAILED: the first yes gave %', r; end if;
  if ((select status from bot_proposals where id = p2) <> 'expired' or (select result ->> 'error' from bot_proposals where id = p2) is distinct from 'answered') is not false then
    raise exception 'D2-25 FAILED: the other question was left %', (select row_to_json(b) from bot_proposals b where b.id = p2);
  end if;
  if ((select asked_at from holding_dividends where id = d2) is not null or (select asked_at from holding_dividends where id = d1) is null) is not false then
    raise exception 'D2-25 FAILED: what is asked again is wrong';
  end if;
  r := apply_bot_proposal(p2, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'outcome' <> 'expired' or r -> 'result' ->> 'error' <> 'answered' or pg_temp.d2_bal(f) <> 107) is not false then
    raise exception 'D2-25 FAILED: a yes to the answered question gave % and the fund %', r, pg_temp.d2_bal(f);
  end if;
  raise notice 'D2-25 ok: one yes answers every question about the same dividends';
end $$;

-- D3-01: a one-off can be answered for any event of a share a holding
-- follows, though the household earned nothing on it (it came before the
-- holding's opening entry); never for a share no holding follows.
do $$
declare t date := household_today(); h uuid := 'd3b00000-0000-0000-0000-000000000001'; r jsonb;
begin
  perform pg_temp.d1_holding(h, 'D301', 'us_equity', 'USD', 'd1a00000-0000-0000-0000-000000000001', t - 40, 100);
  perform pg_temp.d1_events('D301', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 200, 'amount', 2)));
  perform pg_temp.d1_events('D301X', 'alphavantage', jsonb_build_array(jsonb_build_object('ex_date', t - 200, 'amount', 2)));
  if (exists (select 1 from holding_dividends where holding_id = h)) is not false then raise exception 'D3-01 FAILED: the fixture earned a dividend'; end if;
  r := set_special_part((select id from dividend_events where symbol = 'D301'), 1.5, '22222222-2222-2222-2222-0000000000b7');
  if ((r ->> 'ok')::boolean is not true or (select special_per_share from dividend_special_parts where event_id = (select id from dividend_events where symbol = 'D301')) <> 1.5) is not false then
    raise exception 'D3-01 FAILED: an answer on a followed share gave %', r;
  end if;
  r := set_special_part((select id from dividend_events where symbol = 'D301X'), 1, '22222222-2222-2222-2222-0000000000b7');
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'D3-01 FAILED: an answer on a share nobody follows gave %', r; end if;
  raise notice 'D3-01 ok: a one-off is answered for any event of a followed share';
end $$;

-- ---------------------------------------------------------------------------
-- NSE beside Yahoo for Indian shares (SHR-478). NSE adds announced dividends
-- and the splits Yahoo loses, and its amounts say which of Yahoo's are right.
-- Only Yahoo's listing earns a dividend. t is today; each case has its share.
-- ---------------------------------------------------------------------------
create or replace function pg_temp.d4_nse(p_symbol text, p_dividends jsonb, p_splits jsonb default '[]', p_now timestamptz default clock_timestamp())
returns jsonb language sql as $$
  select record_nse_actions(p_symbol, jsonb_build_object('ok', true, 'dividends', p_dividends, 'splits', p_splits, 'unread', 0), p_now);
$$;
create or replace function pg_temp.d4_yahoo(p_symbol text, p_kind text, p_items jsonb, p_now timestamptz default clock_timestamp())
returns jsonb language sql as $$
  select record_dividend_fetch(p_symbol, 'yahoo', p_kind, jsonb_build_object('ok', true, 'items', p_items), p_now);
$$;
create or replace function pg_temp.d4_div(p_day date, p_amount numeric) returns jsonb language sql as $$
  select jsonb_build_object('ex_date', p_day, 'amount', p_amount);
$$;
create or replace function pg_temp.d4_split(p_day date, p_ratio numeric) returns jsonb language sql as $$
  select jsonb_build_object('effective_date', p_day, 'ratio', p_ratio);
$$;
-- What the feeds know of a share, without ids or times.
create or replace function pg_temp.d4_known(p_symbol text) returns jsonb language sql as $$
  select jsonb_build_object(
    'events', (select jsonb_agg(jsonb_build_object('ex', ex_date, 'amount', amount, 'factor', source_factor, 'nse', nse_amount, 'source', source,
      'missed', missed_checks) order by ex_date) from dividend_events where symbol = p_symbol),
    'splits', (select jsonb_agg(jsonb_build_object('on', effective_date, 'ratio', ratio, 'source', source) order by effective_date)
      from dividend_splits where symbol = p_symbol));
$$;
create or replace function pg_temp.d4_holding(p_id uuid, p_symbol text) returns void language sql as $$
  select pg_temp.d1_holding(p_id, p_symbol, 'india_equity', 'INR', 'd1a00000-0000-0000-0000-000000000002', household_today() - 40, 100, 'yahoo');
$$;

-- D4-01: a dividend only NSE lists is kept as its own, and earns nothing.
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000001'; e dividend_events%rowtype; r jsonb;
begin
  perform pg_temp.d4_holding(h, 'D401.NS');
  r := pg_temp.d4_nse('D401.NS', jsonb_build_array(pg_temp.d4_div(t + 6, 3)));
  if (not ((r ->> 'ok')::boolean and (r ->> 'listed')::int = 1)) is not false then raise exception 'D4-01 FAILED: the check gave %', r; end if;
  perform pg_temp.d4_yahoo('D401.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 200, 2)));
  select * into e from dividend_events where symbol = 'D401.NS' and ex_date = t + 6;
  if (not (e.source = 'nse' and e.amount = 3 and e.nse_amount = 3 and e.currency = 'INR' and e.missed_checks = 0)) is not false then
    raise exception 'D4-01 FAILED: the announced dividend is %', row_to_json(e);
  end if;
  perform earn_dividends();
  if (exists (select 1 from holding_dividends where holding_id = h)) is not false then raise exception 'D4-01 FAILED: it was earned'; end if;
  raise notice 'D4-01 ok: an announced dividend is kept, not earned, and not Yahoo''s to drop';
end $$;

-- D4-02: once Yahoo lists the same ex-date it is Yahoo's, and earned once.
-- One NSE alone lists after its ex-date is never earned.
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000002'; first_id uuid; e dividend_events%rowtype; n int;
begin
  perform pg_temp.d4_holding(h, 'D402.NS');
  perform pg_temp.d4_nse('D402.NS', jsonb_build_array(pg_temp.d4_div(t - 1, 3)), '[]', now() - interval '3 days');
  select id into first_id from dividend_events where symbol = 'D402.NS';
  perform pg_temp.d4_nse('D402.NS', jsonb_build_array(pg_temp.d4_div(t - 1, 3)));
  perform pg_temp.d4_yahoo('D402.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 200, 2)));
  perform earn_dividends();
  if (exists (select 1 from holding_dividends where holding_id = h)) is not false then raise exception 'D4-02 FAILED: NSE''s listing alone earned it'; end if;
  perform pg_temp.d4_yahoo('D402.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 200, 2), pg_temp.d4_div(t - 1, 3)));
  select * into e from dividend_events where symbol = 'D402.NS' and ex_date = t - 1;
  if (not (e.id = first_id and e.source = 'yahoo' and e.amount = 3 and e.nse_amount = 3)) is not false then raise exception 'D4-02 FAILED: Yahoo''s listing left %', row_to_json(e); end if;
  perform earn_dividends();
  perform earn_dividends();
  select count(*) into n from holding_dividends where holding_id = h and ex_date = t - 1 and per_share = 3;
  if (not (n = 1 and (select count(*) from holding_dividends where holding_id = h) = 1)) is not false then raise exception 'D4-02 FAILED: it was earned % times', n; end if;
  raise notice 'D4-02 ok: Yahoo''s listing earns an announced dividend, once';
end $$;

-- D4-03: an announced dividend NSE stops listing counts its missed checks;
-- an empty answer is a failed check and counts as nothing.
do $$
declare t date := household_today(); r jsonb; missed int[] := '{}'; s dividend_feed_state%rowtype;
begin
  perform pg_temp.d4_nse('D403.NS', jsonb_build_array(pg_temp.d4_div(t - 100, 2), pg_temp.d4_div(t + 6, 3)));
  for i in 1..2 loop
    perform pg_temp.d4_nse('D403.NS', jsonb_build_array(pg_temp.d4_div(t - 100, 2)));
    missed := missed || (select missed_checks from dividend_events where symbol = 'D403.NS' and ex_date = t + 6);
  end loop;
  r := pg_temp.d4_nse('D403.NS', '[]');
  missed := missed || (select missed_checks from dividend_events where symbol = 'D403.NS' and ex_date = t + 6);
  select * into s from dividend_feed_state where symbol = 'D403.NS' and provider = 'nse' and kind = 'dividends';
  if (not (missed = '{1,2,2}' and (r ->> 'failed')::boolean and s.fail_count = 1 and s.last_success_at < s.last_failure_at)) is not false then
    raise exception 'D4-03 FAILED: missed %, the empty answer gave %, state %', missed, r, row_to_json(s);
  end if;
  -- Listed again, it is announced again.
  perform pg_temp.d4_nse('D403.NS', jsonb_build_array(pg_temp.d4_div(t - 100, 2), pg_temp.d4_div(t + 6, 3.5)));
  if (not ((select missed_checks = 0 and amount = 3.5 and nse_amount = 3.5 from dividend_events where symbol = 'D403.NS' and ex_date = t + 6))) is not false then
    raise exception 'D4-03 FAILED: listed again it is %', pg_temp.d4_known('D403.NS');
  end if;
  raise notice 'D4-03 ok: two checks without it drop an announced dividend, an empty answer never does';
end $$;

-- D4-04a, 05 and 07: a split and a bonus on one day. Yahoo adjusts for both
-- and lists one; NSE's amount says the merged ratio is the right one. The
-- order the sources are read in changes nothing, nor does Yahoo's next answer.
do $$
declare t date := household_today(); a jsonb; b jsonb; s text;
  expected jsonb := jsonb_build_object(
    'events', jsonb_build_array(jsonb_build_object('ex', t - 30, 'amount', 44, 'factor', 10, 'nse', 44, 'source', 'yahoo', 'missed', 0)),
    'splits', jsonb_build_array(jsonb_build_object('on', t - 10, 'ratio', 10, 'source', 'nse')));
begin
  foreach s in array array['D404A.NS', 'D404B.NS'] loop
    if s = 'D404B.NS' then
      perform pg_temp.d4_nse(s, jsonb_build_array(pg_temp.d4_div(t - 30, 44)), jsonb_build_array(pg_temp.d4_split(t - 10, 5), pg_temp.d4_split(t - 10, 2)));
    end if;
    perform pg_temp.d4_yahoo(s, 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 2)));
    perform pg_temp.d4_yahoo(s, 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 4.4)));
    if s = 'D404A.NS' then
      if (not ((select amount from dividend_events where symbol = s) = 8.8)) is not false then raise exception 'D4-04a FAILED: Yahoo alone gave %', pg_temp.d4_known(s); end if;
      perform pg_temp.d4_nse(s, jsonb_build_array(pg_temp.d4_div(t - 30, 44)), jsonb_build_array(pg_temp.d4_split(t - 10, 5), pg_temp.d4_split(t - 10, 2)));
    end if;
  end loop;
  a := pg_temp.d4_known('D404A.NS'); b := pg_temp.d4_known('D404B.NS');
  if (not (a = expected)) is not false then raise exception 'D4-04a FAILED: % where % was expected', a, expected; end if;
  if (not (b = expected)) is not false then raise exception 'D4-07 FAILED: read NSE first, it is %', b; end if;
  perform pg_temp.d4_yahoo('D404A.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 2)));
  perform pg_temp.d4_yahoo('D404A.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 4.4)));
  a := pg_temp.d4_known('D404A.NS');
  if (not (a = expected)) is not false then raise exception 'D4-05 FAILED: Yahoo''s next answer left %', a; end if;
  raise notice 'D4-04a, 05, 07 ok: a split and a bonus on one day correct the amount, in either order, for good';
end $$;

-- D4-04b: NSE lists a split before Yahoo has adjusted for it. The amount as
-- paid says so, and it is not multiplied.
do $$
declare t date := household_today();
begin
  perform pg_temp.d4_yahoo('D404C.NS', 'splits', '[]');
  perform pg_temp.d4_yahoo('D404C.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 10)));
  perform pg_temp.d4_nse('D404C.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 10)), jsonb_build_array(pg_temp.d4_split(t - 2, 5)));
  if (not ((select amount from dividend_events where symbol = 'D404C.NS') = 10)) is not false then raise exception 'D4-04b FAILED: before Yahoo adjusted it is %', pg_temp.d4_known('D404C.NS'); end if;
  perform pg_temp.d4_yahoo('D404C.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 2, 5)));
  perform pg_temp.d4_yahoo('D404C.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 2)));
  if (not ((select amount from dividend_events where symbol = 'D404C.NS') = 10)) is not false then raise exception 'D4-04b FAILED: once Yahoo adjusted it is %', pg_temp.d4_known('D404C.NS'); end if;
  raise notice 'D4-04b ok: a split Yahoo has not adjusted for yet multiplies nothing';
end $$;

-- D4-04c: where no split explains the difference, Yahoo's amount stands and
-- NSE's is kept beside it. Without an amount of NSE's, Yahoo's splits rule.
do $$
declare t date := household_today();
begin
  perform pg_temp.d4_yahoo('D404D.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 60, 4.4), pg_temp.d4_div(t - 30, 1.26)));
  perform pg_temp.d4_nse('D404D.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 1.3)), jsonb_build_array(pg_temp.d4_split(t - 45, 5)));
  if (not ((select amount = 1.26 and nse_amount = 1.3 from dividend_events where symbol = 'D404D.NS' and ex_date = t - 30)
      and (select amount = 4.4 and nse_amount is null from dividend_events where symbol = 'D404D.NS' and ex_date = t - 60))) is not false then
    raise exception 'D4-04c FAILED: the amounts are %', pg_temp.d4_known('D404D.NS');
  end if;
  raise notice 'D4-04c ok: a difference no split explains leaves Yahoo''s amount, with NSE''s beside it';
end $$;

-- D4-06: one split the two sources date a day apart is one split, on NSE's
-- date, whichever is read first; a split weeks away is another.
do $$
declare t date := household_today(); s text; expected jsonb := jsonb_build_array(
    jsonb_build_object('on', t - 60, 'ratio', 2, 'source', 'yahoo'),
    jsonb_build_object('on', t - 11, 'ratio', 5, 'source', 'nse'));
begin
  foreach s in array array['D406A.NS', 'D406B.NS'] loop
    if s = 'D406B.NS' then perform pg_temp.d4_nse(s, '[]', jsonb_build_array(pg_temp.d4_split(t - 11, 5))); end if;
    perform pg_temp.d4_yahoo(s, 'splits', jsonb_build_array(pg_temp.d4_split(t - 60, 2), pg_temp.d4_split(t - 10, 5)));
    if s = 'D406A.NS' then perform pg_temp.d4_nse(s, '[]', jsonb_build_array(pg_temp.d4_split(t - 11, 5))); end if;
    perform pg_temp.d4_yahoo(s, 'splits', jsonb_build_array(pg_temp.d4_split(t - 60, 2), pg_temp.d4_split(t - 10, 5)));
    if (not (pg_temp.d4_known(s) -> 'splits' = expected)) is not false then raise exception 'D4-06 FAILED: % has %', s, pg_temp.d4_known(s) -> 'splits'; end if;
  end loop;
  raise notice 'D4-06 ok: a split dated a day apart is one split';
end $$;

-- D4-08: an answer that failed, can't be read, or lists nothing for a share
-- with dividends or splits changes nothing.
do $$
declare t date := household_today(); before jsonb; bad jsonb; n int := 0; r jsonb;
begin
  perform pg_temp.d4_yahoo('D408.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 10)));
  perform pg_temp.d4_nse('D408.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 10), pg_temp.d4_div(t + 6, 3)));
  before := pg_temp.d4_known('D408.NS');
  foreach bad in array array[
    '{"ok": false, "error": "no answer"}'::jsonb,
    '{"ok": true}'::jsonb,
    '{"ok": true, "dividends": [{"ex_date": "2026-02-31", "amount": 1}], "splits": []}'::jsonb,
    '{"ok": true, "dividends": [{"ex_date": "2026-02-01", "amount": 0}], "splits": []}'::jsonb,
    '{"ok": true, "dividends": [{"ex_date": "2026-02-01", "amount": 1}], "splits": [{"effective_date": "2026-02-01", "ratio": 0}]}'::jsonb,
    '{"ok": true, "dividends": [{"ex_date": "2026-02-01"}], "splits": []}'::jsonb,
    '{"ok": true, "dividends": [], "splits": []}'::jsonb] loop
    n := n + 1;
    r := record_nse_actions('D408.NS', bad);
    if (not ((r ->> 'failed')::boolean and pg_temp.d4_known('D408.NS') = before
        and (select fail_count from dividend_feed_state where symbol = 'D408.NS' and provider = 'nse') = n)) is not false then
      raise exception 'D4-08 FAILED: % gave % and left %', bad, r, pg_temp.d4_known('D408.NS');
    end if;
  end loop;
  perform pg_temp.d4_yahoo('D408B.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 30, 2)));
  r := pg_temp.d4_nse('D408B.NS', '[]');
  if (not ((r ->> 'failed')::boolean)) is not false then raise exception 'D4-08 FAILED: empty for a share with a split gave %', r; end if;
  -- A share nothing is known of may well have none.
  r := pg_temp.d4_nse('D408C.NS', '[]');
  if (not ((r ->> 'ok')::boolean and not coalesce((r ->> 'failed')::boolean, false)
      and (select last_success_at is not null and fail_count = 0 from dividend_feed_state where symbol = 'D408C.NS'))) is not false then
    raise exception 'D4-08 FAILED: empty for a share with nothing gave %', r;
  end if;
  raise notice 'D4-08 ok: an answer NSE can''t stand behind changes nothing';
end $$;

-- D4-09: a dividend only NSE lists replaces none that Yahoo dropped.
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000009';
begin
  perform pg_temp.d4_holding(h, 'D409.NS');
  perform pg_temp.d4_yahoo('D409.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 200, 2), pg_temp.d4_div(t - 10, 3)));
  perform earn_dividends();
  perform pg_temp.d4_nse('D409.NS', jsonb_build_array(pg_temp.d4_div(t - 7, 3)));
  for i in 1..2 loop perform pg_temp.d4_yahoo('D409.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 200, 2))); end loop;
  perform earn_dividends();
  if (not ((select superseded_by is null from dividend_events where symbol = 'D409.NS' and ex_date = t - 10)
      and (select ex_date = t - 10 and review_reason = 'moved_ex_date' from holding_dividends where holding_id = h))) is not false then
    raise exception 'D4-09 FAILED: the dividend is %', (select row_to_json(d) from holding_dividends d where holding_id = h);
  end if;
  raise notice 'D4-09 ok: what NSE alone lists decides no moved ex-date';
end $$;

-- D4-10: a corrected amount reaches an earned dividend, and a received one is
-- asked about once.
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000010'; dv uuid; r jsonb;
begin
  perform pg_temp.d4_holding(h, 'D410.NS');
  perform pg_temp.d4_yahoo('D410.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 2, 2)));
  perform pg_temp.d4_yahoo('D410.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 20, 4.4), pg_temp.d4_div(t - 10, 1.2)));
  perform earn_dividends();
  select id into dv from holding_dividends where holding_id = h and ex_date = t - 20;
  r := pg_temp.d2_save(dv, jsonb_build_object('action', 'record', 'credited_on', t - 5));
  if (not ((r ->> 'ok')::boolean)) is not false then raise exception 'D4-10 FAILED: the fixture could not be received: %', r; end if;
  perform pg_temp.d4_nse('D410.NS', jsonb_build_array(pg_temp.d4_div(t - 20, 44), pg_temp.d4_div(t - 10, 12)), jsonb_build_array(pg_temp.d4_split(t - 2, 5), pg_temp.d4_split(t - 2, 2)));
  perform earn_dividends();
  if (not ((select per_share = 12 and status = 'earned' and review_reason is null and expected_gross = 1200 from holding_dividends where holding_id = h and ex_date = t - 10)
      and (select per_share = 8.8 and status = 'received' and review_reason = 'feed_changed' from holding_dividends where id = dv))) is not false then
    raise exception 'D4-10 FAILED: the dividends are %', (select jsonb_agg(row_to_json(d)) from holding_dividends d where holding_id = h);
  end if;
  r := keep_dividend(dv, (select version from holding_dividends where id = dv), p_member_id => '22222222-2222-2222-2222-0000000000b7');
  perform earn_dividends();
  perform earn_dividends();
  if (not ((select review_reason is null from holding_dividends where id = dv))) is not false then raise exception 'D4-10 FAILED: a kept dividend was asked about again'; end if;
  raise notice 'D4-10 ok: a corrected amount follows the rules a changed one has';
end $$;

-- D4-11: one dividend the two sources date a day apart is earned once, on
-- Yahoo's date.
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000011';
begin
  perform pg_temp.d4_holding(h, 'D411.NS');
  perform pg_temp.d4_nse('D411.NS', jsonb_build_array(pg_temp.d4_div(t - 4, 3)));
  perform pg_temp.d4_yahoo('D411.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 5, 3)));
  perform earn_dividends();
  perform earn_dividends();
  if (not ((select array_agg(ex_date) from holding_dividends where holding_id = h) = array[t - 5])) is not false then
    raise exception 'D4-11 FAILED: earned on %', (select array_agg(ex_date) from holding_dividends where holding_id = h);
  end if;
  raise notice 'D4-11 ok: a dividend dated a day apart is earned once';
end $$;

-- D4-12: an announced split whose day moves is not left on both days; one
-- that has taken effect stays.
do $$
declare t date := household_today();
begin
  perform pg_temp.d4_nse('D412.NS', '[]', jsonb_build_array(pg_temp.d4_split(t - 90, 2), pg_temp.d4_split(t + 5, 5)));
  perform pg_temp.d4_nse('D412.NS', '[]', jsonb_build_array(pg_temp.d4_split(t + 20, 5)));
  if (not ((select array_agg(effective_date order by effective_date) from dividend_splits where symbol = 'D412.NS') = array[t - 90, t + 20])) is not false then
    raise exception 'D4-12 FAILED: the splits are %', pg_temp.d4_known('D412.NS') -> 'splits';
  end if;
  raise notice 'D4-12 ok: an announced split that moves is listed once';
end $$;

-- D4-13: a split whose day NSE changes is still one split, and the dividend
-- before it stays at what was paid: (a) corrected after the fact, (b)
-- announced for one day and made on another Yahoo lists first, (c) announced
-- again for later once the old day has passed.
do $$
declare t date := household_today(); paid jsonb := jsonb_build_array(pg_temp.d4_div(household_today() - 40, 10));
  one jsonb := jsonb_build_array(pg_temp.d4_div(household_today() - 40, 2)); wrong text := '';
begin
  perform pg_temp.d4_yahoo('D413A.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 5)), now() - interval '2 days');
  perform pg_temp.d4_yahoo('D413A.NS', 'dividends', one, now() - interval '2 days');
  perform pg_temp.d4_nse('D413A.NS', paid, jsonb_build_array(pg_temp.d4_split(t - 11, 5)), now() - interval '2 days');
  perform pg_temp.d4_nse('D413A.NS', paid, jsonb_build_array(pg_temp.d4_split(t - 10, 5)), now() - interval '1 day');
  perform pg_temp.d4_yahoo('D413A.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 5)));
  perform pg_temp.d4_yahoo('D413A.NS', 'dividends', one);

  perform pg_temp.d4_yahoo('D413B.NS', 'dividends', paid, now() - interval '12 days');
  perform pg_temp.d4_nse('D413B.NS', paid, jsonb_build_array(pg_temp.d4_split(t - 6, 5)), now() - interval '12 days');
  perform pg_temp.d4_yahoo('D413B.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 3, 5)), now() - interval '2 days');
  perform pg_temp.d4_yahoo('D413B.NS', 'dividends', one, now() - interval '2 days');
  if (not ((select amount from dividend_events where symbol = 'D413B.NS') = 10)) is not false then wrong := wrong || ' before NSE said so ' || pg_temp.d4_known('D413B.NS'); end if;
  perform pg_temp.d4_nse('D413B.NS', paid, jsonb_build_array(pg_temp.d4_split(t - 3, 5)), now() - interval '1 day');
  perform pg_temp.d4_yahoo('D413B.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 3, 5)));
  perform pg_temp.d4_yahoo('D413B.NS', 'dividends', one);

  perform pg_temp.d4_yahoo('D413C.NS', 'dividends', paid, now() - interval '12 days');
  perform pg_temp.d4_nse('D413C.NS', paid, jsonb_build_array(pg_temp.d4_split(t - 6, 5)), now() - interval '12 days');
  perform pg_temp.d4_nse('D413C.NS', paid, jsonb_build_array(pg_temp.d4_split(t + 20, 5)));
  perform pg_temp.d4_yahoo('D413C.NS', 'dividends', paid);

  if (not ((select jsonb_agg(jsonb_build_array(symbol, effective_date, ratio) order by symbol, effective_date) from dividend_splits where symbol like 'D413%')
      = jsonb_build_array(jsonb_build_array('D413A.NS', t - 10, 5), jsonb_build_array('D413B.NS', t - 3, 5), jsonb_build_array('D413C.NS', t + 20, 5))
      and (select array_agg(distinct amount) from dividend_events where symbol like 'D413%') = array[10::numeric] and wrong = '')) is not false then
    raise exception 'D4-13 FAILED:% %, %, %', wrong, pg_temp.d4_known('D413A.NS'), pg_temp.d4_known('D413B.NS'), pg_temp.d4_known('D413C.NS');
  end if;
  raise notice 'D4-13 ok: a split whose day changes is one split';
end $$;

-- D4-14: where the two date a split differently, Yahoo's amounts are worked
-- back by Yahoo's own day. Ex-dates before, on and between the two days, and
-- a night between them.
do $$
declare t date := household_today(); got jsonb;
begin
  -- Yahoo's day first, and both dividends since paid on the new shares by its account.
  perform pg_temp.d4_yahoo('D414A.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 5)));
  perform pg_temp.d4_yahoo('D414A.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 2), pg_temp.d4_div(t - 10, 3), pg_temp.d4_div(t - 9, 3), pg_temp.d4_div(t - 8, 3)));
  perform pg_temp.d4_nse('D414A.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 10), pg_temp.d4_div(t - 10, 3), pg_temp.d4_div(t - 9, 3), pg_temp.d4_div(t - 8, 3)), jsonb_build_array(pg_temp.d4_split(t - 8, 5)));
  -- NSE's day first.
  perform pg_temp.d4_nse('D414B.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 10), pg_temp.d4_div(t - 10, 3), pg_temp.d4_div(t - 9, 3)), jsonb_build_array(pg_temp.d4_split(t - 10, 5)));
  perform pg_temp.d4_yahoo('D414B.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 8, 5)));
  perform pg_temp.d4_yahoo('D414B.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 2), pg_temp.d4_div(t - 10, 0.6), pg_temp.d4_div(t - 9, 0.6)));
  -- Tonight falls between Yahoo's day and NSE's.
  perform pg_temp.d4_yahoo('D414C.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 2, 5)));
  perform pg_temp.d4_yahoo('D414C.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 30, 2)));
  perform pg_temp.d4_nse('D414C.NS', jsonb_build_array(pg_temp.d4_div(t - 30, 10)), jsonb_build_array(pg_temp.d4_split(t + 1, 5)));
  select jsonb_object_agg(symbol, a) into got from (select symbol, jsonb_agg(trim_scale(amount) order by ex_date) as a from dividend_events where symbol like 'D414%' group by symbol) x;
  if (not (got = '{"D414A.NS": [10, 3, 3, 3], "D414B.NS": [10, 3, 3], "D414C.NS": [10]}')) is not false then
    raise exception 'D4-14 FAILED: the amounts are %', got;
  end if;
  raise notice 'D4-14 ok: a split dated differently leaves every amount as paid';
end $$;

-- D4-15: an NSE split takes one of Yahoo's, the one it is, and leaves any
-- other close to it as Yahoo's own, in either order.
do $$
declare t date := household_today(); s text; y jsonb; n jsonb; want jsonb;
begin
  foreach s in array array['D415A.NS', 'D415B.NS', 'D415C.NS', 'D415D.NS'] loop
    -- A and B: NSE's other entry couldn't be read. C and D: its day is as near to both.
    if s < 'D415C' then
      y := jsonb_build_array(pg_temp.d4_split(t - 14, 5), pg_temp.d4_split(t - 10, 2)); n := jsonb_build_array(pg_temp.d4_split(t - 14, 5));
      want := jsonb_build_array(jsonb_build_array(t - 14, 5, 'nse'), jsonb_build_array(t - 10, 2, 'yahoo'));
    else
      y := jsonb_build_array(pg_temp.d4_split(t - 13, 2), pg_temp.d4_split(t - 11, 5)); n := jsonb_build_array(pg_temp.d4_split(t - 12, 5));
      want := jsonb_build_array(jsonb_build_array(t - 13, 2, 'yahoo'), jsonb_build_array(t - 12, 5, 'nse'));
    end if;
    if s in ('D415B.NS', 'D415D.NS') then perform pg_temp.d4_nse(s, '[]', n); end if;
    perform pg_temp.d4_yahoo(s, 'splits', y);
    perform pg_temp.d4_yahoo(s, 'dividends', jsonb_build_array(pg_temp.d4_div(t - 40, 1)));
    if s in ('D415A.NS', 'D415C.NS') then perform pg_temp.d4_nse(s, '[]', n); end if;
    perform pg_temp.d4_yahoo(s, 'splits', y);
    if (not ((select jsonb_agg(jsonb_build_array(effective_date, ratio, source) order by effective_date) from dividend_splits where symbol = s) = want
        and (select amount from dividend_events where symbol = s) = 10)) is not false then
      raise exception 'D4-15 FAILED: % has %', s, pg_temp.d4_known(s);
    end if;
  end loop;
  raise notice 'D4-15 ok: two splits close together stay two';
end $$;

-- D4-16: a split whose day Yahoo changes is one split too, whether NSE had it
-- there already (A) or moved as well (B). An answer of Yahoo's that only
-- leaves one out, or lists none, takes nothing away (C).
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000016'; paid jsonb := jsonb_build_array(pg_temp.d4_div(household_today() - 20, 10));
  shrunk jsonb := jsonb_build_array(pg_temp.d4_div(household_today() - 20, 2)); s text;
begin
  perform pg_temp.d4_holding(h, 'D416A.NS');
  foreach s in array array['D416A.NS', 'D416B.NS'] loop
    perform pg_temp.d4_yahoo(s, 'splits', jsonb_build_array(pg_temp.d4_split(t - 9, 5)), now() - interval '2 days');
    perform pg_temp.d4_yahoo(s, 'dividends', shrunk, now() - interval '2 days');
    perform pg_temp.d4_nse(s, paid, jsonb_build_array(pg_temp.d4_split(case when s = 'D416A.NS' then t - 10 else t - 9 end, 5)), now() - interval '2 days');
    perform pg_temp.d4_yahoo(s, 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 5)));
    perform pg_temp.d4_yahoo(s, 'dividends', shrunk);
    perform pg_temp.d4_nse(s, paid, jsonb_build_array(pg_temp.d4_split(t - 10, 5)));
  end loop;
  perform pg_temp.d4_yahoo('D416C.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 90, 2), pg_temp.d4_split(t - 14, 3), pg_temp.d4_split(t - 10, 5)), now() - interval '2 days');
  perform pg_temp.d4_yahoo('D416C.NS', 'splits', jsonb_build_array(pg_temp.d4_split(t - 10, 5)), now() - interval '1 day');
  perform pg_temp.d4_yahoo('D416C.NS', 'splits', '[]');
  perform earn_dividends();
  if (not ((select jsonb_agg(jsonb_build_array(symbol, effective_date, ratio) order by symbol, effective_date) from dividend_splits where symbol like 'D416%')
      = jsonb_build_array(jsonb_build_array('D416A.NS', t - 10, 5), jsonb_build_array('D416B.NS', t - 10, 5),
        jsonb_build_array('D416C.NS', t - 90, 2), jsonb_build_array('D416C.NS', t - 14, 3), jsonb_build_array('D416C.NS', t - 10, 5))
      and (select array_agg(distinct amount) from dividend_events where symbol like 'D416%') = array[10::numeric]
      and (select per_share = 10 and expected_gross = 1000 from holding_dividends where holding_id = h))) is not false then
    raise exception 'D4-16 FAILED: %, %, %', pg_temp.d4_known('D416A.NS'), pg_temp.d4_known('D416B.NS'), pg_temp.d4_known('D416C.NS') -> 'splits';
  end if;
  raise notice 'D4-16 ok: a split whose day Yahoo changes is one split';
end $$;

-- D4-17: the part NSE calls special is kept beside its amount, two entries of
-- a day added up; unknown when any of them doesn't say (SHR-484).
do $$
declare t date := household_today(); r jsonb; got jsonb; bad jsonb;
begin
  r := pg_temp.d4_nse('D417.NS', jsonb_build_array(
    pg_temp.d4_div(t - 20, 24) || '{"special": 0}', pg_temp.d4_div(t - 20, 6) || '{"special": 6}',
    pg_temp.d4_div(t - 50, 5) || '{"special": 0}', pg_temp.d4_div(t - 80, 4) || '{"special": null}', pg_temp.d4_div(t - 80, 1) || '{"special": 1}',
    pg_temp.d4_div(t - 90, 3)));
  select jsonb_agg(jsonb_build_array(nse_amount, nse_special) order by ex_date desc) into got from dividend_events where symbol = 'D417.NS';
  if (not (got = '[[30, 6], [5, 0], [5, null], [3, null]]'::jsonb)) is not false then raise exception 'D4-17 FAILED: % gave %', r, got; end if;
  -- Yahoo listing it leaves NSE's word; NSE saying otherwise replaces it.
  perform pg_temp.d4_yahoo('D417.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 20, 30)));
  if (not ((select nse_special from dividend_events where symbol = 'D417.NS' and ex_date = t - 20) = 6)) is not false then raise exception 'D4-17 FAILED: Yahoo''s check lost it'; end if;
  perform pg_temp.d4_nse('D417.NS', jsonb_build_array(pg_temp.d4_div(t - 20, 30) || '{"special": 0}'));
  if (not ((select nse_special from dividend_events where symbol = 'D417.NS' and ex_date = t - 20) = 0)) is not false then raise exception 'D4-17 FAILED: NSE''s correction was not taken'; end if;
  foreach bad in array array['{"special": -1}'::jsonb, '{"special": 31}', '{"special": "x"}'] loop
    r := pg_temp.d4_nse('D417.NS', jsonb_build_array(pg_temp.d4_div(t - 20, 30) || bad));
    if (not ((r ->> 'failed')::boolean)) is not false then raise exception 'D4-17 FAILED: % was taken: %', bad, r; end if;
  end loop;
  raise notice 'D4-17 ok: the part NSE calls special is kept';
end $$;

-- D4-18: "Not ours" about a dividend only NSE lists is one skipped dividend,
-- which stays the only one when Yahoo lists it after all (SHR-483).
do $$
declare t date := household_today(); h uuid := 'd4b00000-0000-0000-0000-000000000018'; e uuid; other uuid; early uuid; r jsonb; d holding_dividends%rowtype;
  m constant uuid := '22222222-2222-2222-2222-0000000000b7';
begin
  perform pg_temp.d4_holding(h, 'D418.NS');
  perform pg_temp.d4_nse('D418.NS', jsonb_build_array(pg_temp.d4_div(t - 20, 3), pg_temp.d4_div(t - 200, 2), pg_temp.d4_div(t + 5, 2)));
  perform pg_temp.d4_nse('D418X.NS', jsonb_build_array(pg_temp.d4_div(t - 20, 3)));
  select id into e from dividend_events where symbol = 'D418.NS' and ex_date = t - 20;
  select id into early from dividend_events where symbol = 'D418.NS' and ex_date = t - 200;
  select id into other from dividend_events where symbol = 'D418X.NS';
  -- Another share's, one from before the holding's history, one still to come.
  if (not (skip_missed_dividend(h, other, m) ->> 'error' = 'bad_input' and skip_missed_dividend(h, early, m) ->> 'error' = 'bad_input'
    and skip_missed_dividend(h, (select id from dividend_events where symbol = 'D418.NS' and ex_date = t + 5), m) ->> 'error' = 'bad_input'
    and skip_missed_dividend(gen_random_uuid(), e, m) ->> 'error' = 'holding_not_found')) is not false then
    raise exception 'D4-18 FAILED: one that is not this holding''s was skipped';
  end if;
  r := skip_missed_dividend(h, e, m);
  select * into d from holding_dividends where holding_id = h;
  if (not ((r ->> 'ok')::boolean and d.status = 'skipped' and d.event_id = e and d.ex_date = t - 20 and d.units = 100 and d.per_share = 3
    and d.expected_gross = 300 and d.expected_tax = 62.4 and d.expected_net = 237.6 and d.credited_on is null and d.updated_by = m)) is not false then
    raise exception 'D4-18 FAILED: % left %', r, row_to_json(d);
  end if;
  -- Answered twice (two members, or a lost answer): still one.
  if (not (skip_missed_dividend(h, e, m) ->> 'error' = 'already_recorded')) is not false then raise exception 'D4-18 FAILED: skipped twice'; end if;
  perform pg_temp.d4_yahoo('D418.NS', 'dividends', jsonb_build_array(pg_temp.d4_div(t - 20, 3)));
  perform earn_dividends();
  if (not ((select count(*) = 1 and bool_and(status = 'skipped' and review_reason is null) from holding_dividends where holding_id = h))) is not false then
    raise exception 'D4-18 FAILED: once Yahoo listed it there are %', (select jsonb_agg(row_to_json(x)) from holding_dividends x where holding_id = h);
  end if;
  -- A change of mind: Restore brings it back with its figures.
  r := pg_temp.d2_save(d.id, '{"action": "restore"}');
  if (not ((select status = 'earned' and expected_net = 237.6 from holding_dividends where id = d.id))) is not false then raise exception 'D4-18 FAILED: restoring gave %', r; end if;
  raise notice 'D4-18 ok: a dividend that is not ours is skipped once, and can be restored';
end $$;

-- D4-19: one a member added from NSE's listing is the dividend Yahoo lists
-- later, on the same day or a day apart: never two (SHR-483).
do $$
declare t date := household_today(); h uuid; r jsonb; i int; s text; m constant uuid := '22222222-2222-2222-2222-0000000000b7';
begin
  foreach i in array array[0, 1] loop
    h := ('d4b00000-0000-0000-0000-00000000019' || i)::uuid; s := 'D419' || i || '.NS';
    perform pg_temp.d4_holding(h, s);
    perform pg_temp.d4_nse(s, jsonb_build_array(pg_temp.d4_div(t - 20, 3)));
    r := jsonb_build_object('action', 'add', 'holding_id', h, 'ex_date', t - 20, 'units', 100, 'per_share', 3);
    r := save_dividend(null, r, 0, preview_dividend(null, r, m) -> 'confirmations', m);
    if (not ((r ->> 'ok')::boolean)) is not false then raise exception 'D4-19 FAILED: the add gave %', r; end if;
    perform pg_temp.d4_yahoo(s, 'dividends', jsonb_build_array(pg_temp.d4_div(t - 20 + i, 3)));
    perform earn_dividends();
    if (not ((select count(*) = 1 and bool_and(case i when 0 then event_id is not null and review_reason is null else review_reason = 'possible_duplicate' end)
      from holding_dividends where holding_id = h))) is not false then
      raise exception 'D4-19 FAILED: % days apart there are %', i, (select jsonb_agg(row_to_json(x)) from holding_dividends x where holding_id = h);
    end if;
  end loop;
  raise notice 'D4-19 ok: one added from NSE''s listing stays one';
end $$;

-- SHR-386: a household has one answer an event, and the table a primary key.
do $$
begin
  if (not ((select array_agg(a.attname::text order by a.attname) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = 'public.dividend_special_parts'::regclass and i.indisprimary) = array['event_id', 'household_id']
    and (select count(*) from pg_index where indrelid = 'public.dividend_special_parts'::regclass and indisunique) = 1)) is not false then
    raise exception 'SHR-386 FAILED: dividend_special_parts has no primary key of its own, or a second unique index';
  end if;
  raise notice 'SHR-386 ok: dividend_special_parts has its primary key';
end $$;


-- ---------------------------------------------------------------------------
-- Dividend tax years (SHR-366), part 1. Member 2222…00b7 of household 1111…
-- owns every holding below; returns and statements are hers. Each refused
-- write runs in its own block, so the rest of the file goes on.
-- ---------------------------------------------------------------------------
create or replace function pg_temp.tx_holding(p_id uuid, p_symbol text, p_class text default 'india_equity')
returns void language sql as $$
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol)
  values (p_id, '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', false, p_symbol,
    p_class, case when p_class = 'india_equity' then 'INR' else 'USD' end, 10, 100, 0, p_symbol);
$$;
-- Runs one statement and says which error class it raised, or 'ok'.
create or replace function pg_temp.tx_try(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception
  when check_violation then return 'check_violation';
  when unique_violation then return 'unique_violation';
  when foreign_key_violation then return 'foreign_key_violation: ' || sqlerrm;
end $$;

-- TX-01: a day's financial year starts on 1 April.
do $$
begin
  if (private.financial_year_of('2026-03-31') <> 2025 or private.financial_year_of('2026-04-01') <> 2026
     or private.financial_year_of('2025-12-31') <> 2025) is not false then
    raise exception 'TX-01 FAILED: financial years came out wrong';
  end if;
  raise notice 'TX-01 ok: a financial year runs from 1 April';
end $$;

-- TX-02: a return's figures follow its filing.
do $$
declare ins text := 'insert into tax_returns (household_id, member_id, financial_year, revision, filed_on, claim_basis, claim_rate_pct, dividend_tax, dividend_tds_claimed, tds_claimed_total) values (''11111111-1111-1111-1111-111111111111'', ''22222222-2222-2222-2222-0000000000b7'', ';
  r text;
begin
  r := pg_temp.tx_try(ins || '2019, 0, ''2020-07-01'', null, null, null, null, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-02 FAILED: an unfiled return with a filing date gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 1, null, null, null, null, null, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-02 FAILED: a filed return without a date gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 0, null, null, null, 100, null, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-02 FAILED: figures on an unfiled return gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 0, null, ''treaty'', null, null, null, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-02 FAILED: a basis without a rate gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 1, ''2020-07-01'', null, null, null, 300, 200)');
  if (r <> 'check_violation') is not false then raise exception 'TX-02 FAILED: dividend tax credit over the total gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 1, ''2020-07-01'', ''treaty'', 10, 100, 200, 300)');
  if (r <> 'ok') is not false then raise exception 'TX-02 FAILED: a sound return gave %', r; end if;
  r := pg_temp.tx_try(ins || '2019, 0, null, null, null, null, null, null)');
  if (r <> 'unique_violation') is not false then raise exception 'TX-02 FAILED: a second return for the year gave %', r; end if;
  delete from tax_returns where financial_year = 2019;
  raise notice 'TX-02 ok: a return''s figures follow its filing, one per member and year';
end $$;

-- TX-03: PAN-shaped text and long numbers are never stored.
do $$
declare r text; st uuid;
begin
  if (not private.has_identifier('ABCDE1234F') or not private.has_identifier('abcde1234f') or not private.has_identifier('ref 123456789012')
     or private.has_identifier('Paid 1,20,000 on 5 Oct') or private.has_identifier('Filed late') or private.has_identifier(null)) is not false then
    raise exception 'TX-03 FAILED: has_identifier judged wrongly';
  end if;
  r := pg_temp.tx_try('insert into tax_returns (household_id, member_id, financial_year, note) values (''11111111-1111-1111-1111-111111111111'', ''22222222-2222-2222-2222-0000000000b7'', 2019, ''PAN ABCDE1234F'')');
  if (r <> 'check_violation') is not false then raise exception 'TX-03 FAILED: a PAN in a note gave %', r; end if;
  insert into tax_statements (household_id, member_id, financial_year, source, as_of)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', 2019, 'ais', '2020-06-01') returning id into st;
  r := pg_temp.tx_try(format('insert into tax_statement_lines (household_id, statement_id, payer, gross) values (''11111111-1111-1111-1111-111111111111'', %L, ''ABC 123456789'', 1)', st));
  if (r <> 'check_violation') is not false then raise exception 'TX-03 FAILED: a long number in a payer gave %', r; end if;
  delete from tax_statements where id = st;
  raise notice 'TX-03 ok: PAN-shaped text and long numbers are refused';
end $$;

-- TX-04: what happened to a return carries the figures of its kind.
do $$
declare ret uuid; ins text; r text;
begin
  insert into tax_returns (household_id, member_id, financial_year, revision, filed_on)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', 2019, 1, '2020-07-01') returning id into ret;
  ins := format('insert into tax_return_events (household_id, return_id, revision, kind, happened_on, refund_determined, refund_interest, amount) values (''11111111-1111-1111-1111-111111111111'', %L, 1, ', ret);
  r := pg_temp.tx_try(ins || '''processed'', ''2020-09-01'', null, 0, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-04 FAILED: a processing without its refund gave %', r; end if;
  r := pg_temp.tx_try(ins || '''refund_credited'', ''2020-09-01'', null, null, null)');
  if (r <> 'check_violation') is not false then raise exception 'TX-04 FAILED: a credit without an amount gave %', r; end if;
  r := pg_temp.tx_try(ins || '''refund_credited'', ''2020-09-01'', null, 10, 100)');
  if (r <> 'check_violation') is not false then raise exception 'TX-04 FAILED: a credit with interest gave %', r; end if;
  r := pg_temp.tx_try(ins || '''processed'', ''2020-09-01'', -500, 0, null)');
  if (r <> 'ok') is not false then raise exception 'TX-04 FAILED: a demand gave %', r; end if;
  delete from tax_returns where id = ret;
  raise notice 'TX-04 ok: each kind of event carries its own figures';
end $$;

-- TX-05: a statement names each payer once, with sound figures.
do $$
declare st uuid; ins text; r text;
begin
  insert into tax_statements (household_id, member_id, financial_year, source, as_of)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', 2019, '26as', '2020-06-01') returning id into st;
  ins := format('insert into tax_statement_lines (household_id, statement_id, payer, gross, tds) values (''11111111-1111-1111-1111-111111111111'', %L, ', st);
  r := pg_temp.tx_try(ins || '''ABC Limited'', 100, 20)');
  if (r <> 'ok') is not false then raise exception 'TX-05 FAILED: a sound line gave %', r; end if;
  r := pg_temp.tx_try(ins || ''' abc limited '', 100, 20)');
  if (r <> 'unique_violation') is not false then raise exception 'TX-05 FAILED: the same payer twice gave %', r; end if;
  r := pg_temp.tx_try(ins || '''XYZ Limited'', -1, 0)');
  if (r <> 'check_violation') is not false then raise exception 'TX-05 FAILED: a negative gross gave %', r; end if;
  r := pg_temp.tx_try(ins || '''XYZ Limited'', 100, 101)');
  if (r <> 'check_violation') is not false then raise exception 'TX-05 FAILED: tax over the gross gave %', r; end if;
  delete from tax_statements where id = st;
  raise notice 'TX-05 ok: one line per payer, with sound figures';
end $$;

-- TX-06: a dividend's own tax year always says why.
do $$
declare h uuid := 'd7b00000-0000-0000-0000-000000000006'; d uuid := gen_random_uuid(); r text;
begin
  perform pg_temp.tx_holding(h, 'TX06.NS');
  insert into holding_dividends (id, household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values (d, '11111111-1111-1111-1111-111111111111', h, '2026-03-25', 'INR', 10, 'trades', 100, 20.8, 1000, 208, 0, 792, 'earned', 'feed');
  r := pg_temp.tx_try(format('update holding_dividends set tax_financial_year = 2025 where id = %L', d));
  if (r <> 'check_violation') is not false then raise exception 'TX-06 FAILED: a year without a basis gave %', r; end if;
  r := pg_temp.tx_try(format('update holding_dividends set tax_financial_year = 2025, tax_year_basis = ''other'' where id = %L', d));
  if (r <> 'check_violation') is not false then raise exception 'TX-06 FAILED: an unknown basis gave %', r; end if;
  r := pg_temp.tx_try(format('update holding_dividends set tax_financial_year = 2025, tax_year_basis = ''declared'' where id = %L', d));
  if (r <> 'ok') is not false then raise exception 'TX-06 FAILED: a year with its basis gave %', r; end if;
  raise notice 'TX-06 ok: a dividend''s own tax year comes with its basis';
end $$;

-- TX-07: a member with tax records cannot be removed from under them.
do $$
declare r text;
begin
  insert into tax_returns (household_id, member_id, financial_year)
  values ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-0000000000b7', 2019);
  r := pg_temp.tx_try('delete from household_members where id = ''22222222-2222-2222-2222-0000000000b7''');
  if (r not like 'foreign_key_violation%tax_returns%') is not false then raise exception 'TX-07 FAILED: removing a member with a return gave %', r; end if;
  delete from tax_returns where financial_year = 2019;
  raise notice 'TX-07 ok: a member with tax records stays';
end $$;

-- Importing a statement (Task 2), as the service role. Two Indian holdings
-- for the member; her 2025 statements are imported through tx_import.
select pg_temp.tx_holding('d7b00000-0000-0000-0000-0000000000a1', 'TXA.NS');
select pg_temp.tx_holding('d7b00000-0000-0000-0000-0000000000b1', 'TXB.NS');
create or replace function pg_temp.tx_import(p_source text, p_as_of date, p_lines jsonb, p_expected integer, p_replace boolean default false,
  p_year integer default 2025) returns jsonb language sql as $$
  select import_tax_statement('22222222-2222-2222-2222-0000000000b7', p_year, p_source, p_as_of, p_lines, p_expected, p_replace);
$$;
create or replace function pg_temp.tx_26as() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('symbol', 'TXA.NS', 'payer', 'TXA Limited', 'gross', 1000, 'tds', 208),
    jsonb_build_object('symbol', null, 'payer', 'Old Co Limited', 'gross', 500, 'tds', 104));
$$;
create or replace function pg_temp.tx_lines(p_source text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('symbol', l.symbol, 'payer', l.payer, 'gross', l.gross, 'tds', l.tds) order by l.payer), '[]')
  from tax_statement_lines l join tax_statements s on s.id = l.statement_id
  where s.member_id = '22222222-2222-2222-2222-0000000000b7' and s.financial_year = 2025 and s.source = p_source;
$$;

-- TX-08: a first import stores the statement and its lines.
do $$
declare r jsonb;
begin
  r := pg_temp.tx_import('26as', '2026-06-15', pg_temp.tx_26as(), 0);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'revision')::int <> 1 or (r ->> 'lines')::int <> 2 or (r ->> 'unchanged')::boolean) is not false then
    raise exception 'TX-08 FAILED: the first import gave %', r;
  end if;
  if ((select count(*) from tax_statements where member_id = '22222222-2222-2222-2222-0000000000b7' and source = '26as' and as_of = '2026-06-15') <> 1
     or (select count(*) from tax_statement_lines where symbol is null and payer = 'Old Co Limited') <> 1) is not false then
    raise exception 'TX-08 FAILED: the statement is %', pg_temp.tx_lines('26as');
  end if;
  raise notice 'TX-08 ok: a statement is imported with its lines';
end $$;

-- TX-09: the same statement again changes nothing, and says so.
do $$
declare r jsonb; at timestamptz := (select imported_at from tax_statements where source = '26as' and financial_year = 2025);
begin
  r := pg_temp.tx_import('26as', '2026-06-15', pg_temp.tx_26as(), 0);
  if ((r ->> 'ok')::boolean is not true or not (r ->> 'unchanged')::boolean or (r ->> 'revision')::int <> 1) is not false then
    raise exception 'TX-09 FAILED: importing again gave %', r;
  end if;
  if ((select imported_at from tax_statements where source = '26as' and financial_year = 2025) <> at) is not false then
    raise exception 'TX-09 FAILED: a no-op touched the statement';
  end if;
  raise notice 'TX-09 ok: importing the same statement again is a no-op';
end $$;

-- TX-10: changed content raises the revision; a save at an old one is stale.
do $$
declare r jsonb;
begin
  r := pg_temp.tx_import('26as', '2026-06-15', jsonb_set(pg_temp.tx_26as(), '{0,tds}', '210'), 1);
  if ((r ->> 'revision')::int is distinct from 2 or (r ->> 'lines')::int <> 2) is not false then raise exception 'TX-10 FAILED: a change gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-06-15', jsonb_set(pg_temp.tx_26as(), '{0,tds}', '212'), 1);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'TX-10 FAILED: a change at an old revision gave %', r; end if;
  if ((select tds from tax_statement_lines where symbol = 'TXA.NS') <> 210) is not false then raise exception 'TX-10 FAILED: a stale import changed a line'; end if;
  raise notice 'TX-10 ok: a change raises the revision, a stale one is refused';
end $$;

-- TX-11: an older statement does not replace a newer one unless told to.
do $$
declare r jsonb;
begin
  r := pg_temp.tx_import('26as', '2026-05-01', jsonb_set(pg_temp.tx_26as(), '{0,tds}', '210'), 2);
  if (r ->> 'error' is distinct from 'older_than_held') is not false then raise exception 'TX-11 FAILED: an older statement gave %', r; end if;
  if ((select as_of from tax_statements where source = '26as' and financial_year = 2025) <> '2026-06-15') is not false then raise exception 'TX-11 FAILED: it was replaced'; end if;
  r := pg_temp.tx_import('26as', '2026-05-01', jsonb_set(pg_temp.tx_26as(), '{0,tds}', '210'), 2, true);
  if ((r ->> 'revision')::int is distinct from 3) is not false then raise exception 'TX-11 FAILED: replacing on purpose gave %', r; end if;
  raise notice 'TX-11 ok: an older statement replaces a newer one only on purpose';
end $$;

-- TX-12: a statement with nothing on it is still imported.
do $$
declare r jsonb;
begin
  r := pg_temp.tx_import('ais', '2026-06-15', '[]', 0);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'lines')::int <> 0) is not false then raise exception 'TX-12 FAILED: an empty import gave %', r; end if;
  if ((select count(*) from tax_statements where source = 'ais' and financial_year = 2025) <> 1) is not false then raise exception 'TX-12 FAILED: no statement was kept'; end if;
  raise notice 'TX-12 ok: an empty statement is imported, nothing reported';
end $$;

-- TX-13: every line is checked before anything is written.
do $$
declare r jsonb; held jsonb := pg_temp.tx_lines('26as'); base jsonb := pg_temp.tx_26as();
  one jsonb := '{"symbol": null, "payer": "XYZ Limited", "gross": 100, "tds": 20}';
begin
  -- other household's share
  insert into holdings (id, household_id, name, asset_class, currency, quantity, avg_price, value_aed, price_symbol)
  values ('d7b00000-0000-0000-0000-0000000000c1', '99999999-9999-9999-9999-999999999999', 'Theirs', 'india_equity', 'INR', 1, 1, 0, 'TXC.NS');
  r := pg_temp.tx_import('ais', '2025-06-15', '[{"symbol": "txb.ns", "payer": "TXB Limited", "gross": 100, "tds": null}]', 0, false, 2024);
  if ((r ->> 'ok')::boolean is not true or (select symbol from tax_statement_lines where payer = 'TXB Limited') <> 'TXB.NS') is not false then
    raise exception 'TX-13 FAILED: a symbol in another case gave % and stored %', r, (select symbol from tax_statement_lines where payer = 'TXB Limited');
  end if;
  r := pg_temp.tx_import('26as', '2026-07-01', base || one || jsonb_set(one, '{gross}', '-1') , 3);
  if (r ->> 'error' is distinct from 'bad_figures' or (r ->> 'line')::int is distinct from 3) is not false then raise exception 'TX-13 FAILED: a negative gross gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{gross}', '"1,000.50"')), 3);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-13 FAILED: a gross in text gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{gross}', '10.005')), 3);
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'TX-13 FAILED: a third decimal gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{symbol}', '"NOPE.NS"')), 3);
  if (r ->> 'error' is distinct from 'unknown_share') is not false then raise exception 'TX-13 FAILED: an unknown share gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{symbol}', '"TXC.NS"')), 3);
  if (r ->> 'error' is distinct from 'unknown_share') is not false then raise exception 'TX-13 FAILED: another household''s share gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{payer}', '"ABC Ltd"'), jsonb_set(one, '{payer}', '"abc ltd "')), 3);
  if (r ->> 'error' is distinct from 'duplicate_payer') is not false then raise exception 'TX-13 FAILED: a payer twice gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{payer}', '"ABCDE1234F"')), 3);
  if (r ->> 'error' is distinct from 'identifier_in_text') is not false then raise exception 'TX-13 FAILED: a PAN as payer gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(one - 'tds'), 3);
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'TX-13 FAILED: a 26AS line without tax gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(jsonb_set(one, '{tds}', '101')), 3);
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'TX-13 FAILED: tax over gross gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(one || '{"pan": "x"}'), 3);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-13 FAILED: an unknown key gave %', r; end if;
  r := pg_temp.tx_import('26as', '2026-07-01', jsonb_build_array(one), 3, false, 2099);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-13 FAILED: a future year gave %', r; end if;
  r := pg_temp.tx_import('26as', household_today() + 1, jsonb_build_array(one), 3);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-13 FAILED: a future date gave %', r; end if;
  if (pg_temp.tx_lines('26as') <> held or (select revision from tax_statements where source = '26as' and financial_year = 2025) <> 3) is not false then
    raise exception 'TX-13 FAILED: a refused import changed the statement';
  end if;
  raise notice 'TX-13 ok: an import with any bad line saves nothing';
end $$;

-- Returns and what happened to them (Task 3), as the service role for the
-- member, her 2025 return unless a case says otherwise.
create or replace function pg_temp.tx_save(p_change jsonb, p_version integer, p_year integer default 2025) returns jsonb language sql as $$
  select save_tax_return('22222222-2222-2222-2222-0000000000b7', p_year, p_change, p_version);
$$;
create or replace function pg_temp.tx_event(p_event jsonb, p_id uuid default null, p_year integer default 2025, p_version integer default null) returns jsonb language sql as $$
  select save_tax_return_event('22222222-2222-2222-2222-0000000000b7', p_year, p_event, p_id, p_version);
$$;
-- A refund record's version now, for the calls that change or remove it.
create or replace function pg_temp.tx_event_version(p_id uuid) returns integer language sql as $$
  select version from tax_return_events where id = p_id;
$$;
create or replace function pg_temp.tx_version() returns integer language sql as $$
  select version from tax_returns where member_id = '22222222-2222-2222-2222-0000000000b7' and financial_year = 2025;
$$;

-- TX-14: a return is created on its first save and saved at its version.
do $$
declare r jsonb; t tax_returns%rowtype;
begin
  r := pg_temp.tx_save('{"claim_basis": "treaty", "claim_rate_pct": 10}', 0);
  if ((r ->> 'ok')::boolean is not true or (r ->> 'version')::int <> 1) is not false then raise exception 'TX-14 FAILED: the first save gave %', r; end if;
  r := pg_temp.tx_save('{"claim_basis": "domestic", "claim_rate_pct": 20.8}', 0);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'TX-14 FAILED: a second first save gave %', r; end if;
  r := pg_temp.tx_save('{"revision": 1, "filed_on": "2026-07-20", "dividend_income": 10000, "dividend_tax": 1000, "dividend_tds_claimed": 2080, "tds_claimed_total": 5000}', 1);
  select * into t from tax_returns where member_id = '22222222-2222-2222-2222-0000000000b7' and financial_year = 2025;
  if ((r ->> 'version')::int is distinct from 2 or t.claim_basis <> 'treaty' or t.claim_rate_pct <> 10 or t.revision <> 1 or t.dividend_tax <> 1000
     or t.updated_by <> '22222222-2222-2222-2222-0000000000b7') is not false then
    raise exception 'TX-14 FAILED: filing gave % and %', r, row_to_json(t);
  end if;
  raise notice 'TX-14 ok: a return is saved at the version it was changed against';
end $$;

-- TX-15: a return outside the rules is refused, one reason each, nothing saved.
do $$
declare r jsonb; c record;
begin
  for c in select * from (values
    ('{"pan": "x"}', 2025, 'bad_input'),
    ('{"claim_rate_pct": null}', 2025, 'basis_needs_rate'),
    ('{"claim_basis": "other"}', 2025, 'bad_input'),
    ('{"revision": 1}', 2024, 'filed_on_needed'),
    ('{"dividend_tax": 100}', 2024, 'not_filed'),
    ('{"filed_on": "2026-03-15"}', 2025, 'filed_before_year_end'),
    ('{"filed_on": "' || (household_today() + 1) || '"}', 2025, 'in_future'),
    ('{"revision": 1}', 2099, 'bad_input'),
    ('{"dividend_tax": -1}', 2025, 'bad_figures'),
    ('{"dividend_tax": 10.005}', 2025, 'bad_figures'),
    ('{"dividend_tax": "1,000"}', 2025, 'bad_input'),
    ('{"dividend_tds_claimed": 6000}', 2025, 'bad_figures'),
    ('{"note": "ack 123456789012345"}', 2025, 'identifier_in_text')) v(change, year, code)
  loop
    r := pg_temp.tx_save(c.change::jsonb, case when c.year = 2025 then 2 else 0 end, c.year);
    if (r ->> 'error' is distinct from c.code) is not false then raise exception 'TX-15 FAILED: % for % gave %, expected %', c.change, c.year, r, c.code; end if;
  end loop;
  if (pg_temp.tx_version() <> 2 or exists (select 1 from tax_returns where financial_year in (2024, 2099))) is not false then
    raise exception 'TX-15 FAILED: a refused save changed something';
  end if;
  raise notice 'TX-15 ok: each figure outside the rules is refused with its reason';
end $$;

-- TX-16: what happened to a filed return, added, replaced and removed.
do $$
declare r jsonb; credit uuid; processed uuid;
begin
  r := pg_temp.tx_event('{"kind": "processed", "happened_on": "2025-09-01", "refund_determined": 1, "refund_interest": 0}', null, 2024);
  if (r ->> 'error' is distinct from 'not_filed') is not false then raise exception 'TX-16 FAILED: an event on an unfiled year gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "processed", "happened_on": "2026-09-01", "refund_determined": 5000, "refund_interest": 150, "tds_allowed_total": 5000}');
  processed := (r ->> 'id')::uuid;
  if ((r ->> 'ok')::boolean is not true or (select revision from tax_return_events where id = processed) <> 1) is not false then raise exception 'TX-16 FAILED: processing gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": 5150}');
  credit := (r ->> 'id')::uuid;
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'TX-16 FAILED: a credit gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "refund_credited", "happened_on": "2026-09-20"}');
  if (r ->> 'error' is distinct from 'bad_figures') is not false then raise exception 'TX-16 FAILED: a credit without an amount gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": 1, "revision": 3}');
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-16 FAILED: a later revision gave %', r; end if;
  r := pg_temp.tx_event(jsonb_build_object('kind', 'refund_credited', 'happened_on', household_today() + 1, 'amount', 1));
  if (r ->> 'error' is distinct from 'in_future') is not false then raise exception 'TX-16 FAILED: a future date gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "processed", "happened_on": "2026-03-01", "refund_determined": 1, "refund_interest": 0}');
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-16 FAILED: a date before the year ended gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "refund_credited", "happened_on": "2026-09-20", "amount": 5100}', credit, 2025, pg_temp.tx_event_version(credit));
  if ((r ->> 'ok')::boolean is not true or (select string_agg(amount::text, ',') from tax_return_events where kind = 'refund_credited'
      and return_id = (select id from tax_returns where member_id = '22222222-2222-2222-2222-0000000000b7' and financial_year = 2025)) <> '5100.00') is not false then
    raise exception 'TX-16 FAILED: replacing the credit gave %', r;
  end if;
  r := remove_tax_return_event('22222222-2222-2222-2222-0000000000b7', credit, pg_temp.tx_event_version(credit));
  if ((r ->> 'ok')::boolean is not true) is not false then raise exception 'TX-16 FAILED: removing gave %', r; end if;
  r := remove_tax_return_event('22222222-2222-2222-2222-0000000000b7', credit, 2);
  if (r ->> 'error' is distinct from 'event_not_found') is not false then raise exception 'TX-16 FAILED: removing again gave %', r; end if;
  r := remove_tax_return_event('99999999-9999-9999-9999-99999999000a', processed, 1);
  if (r ->> 'error' is distinct from 'event_not_found') is not false then raise exception 'TX-16 FAILED: another household''s member gave %', r; end if;
  r := remove_tax_return_event('22222222-2222-2222-2222-222222222222', processed, 1);
  if (r ->> 'error' is distinct from 'event_not_found' or not exists (select 1 from tax_return_events where id = processed)) is not false then
    raise exception 'TX-16 FAILED: another member of the household gave %', r;
  end if;
  raise notice 'TX-16 ok: what happened to a return is added, replaced and removed';
end $$;

-- TX-17: a revised return keeps what happened to the earlier one, and
-- cannot go back past what is recorded against it.
do $$
declare r jsonb;
begin
  r := pg_temp.tx_save('{"revision": 2}', pg_temp.tx_version());
  if ((r ->> 'ok')::boolean is not true or (select revision from tax_return_events where kind = 'processed' and refund_determined = 5000) <> 1) is not false then
    raise exception 'TX-17 FAILED: revising gave %', r;
  end if;
  r := pg_temp.tx_event('{"kind": "refund_credited", "happened_on": "2026-10-20", "amount": 100}');
  if ((select revision from tax_return_events where id = (r ->> 'id')::uuid) <> 2) is not false then raise exception 'TX-17 FAILED: a new event is not on revision 2'; end if;
  r := pg_temp.tx_save('{"revision": 1}', pg_temp.tx_version());
  if (r ->> 'error' is distinct from 'events_on_later_revision') is not false then raise exception 'TX-17 FAILED: going back gave %', r; end if;
  raise notice 'TX-17 ok: a revised return keeps the earlier one''s events';
end $$;

-- TX-18: a call naming nobody is refused.
do $$
declare r jsonb;
begin
  r := save_tax_return(null, 2025, '{}', 0);
  if (r ->> 'error' is distinct from 'not_member') is not false then raise exception 'TX-18 FAILED: naming nobody gave %', r; end if;
  raise notice 'TX-18 ok: a call naming nobody is refused';
end $$;

-- A dividend's own tax year (Task 4): a final declared in March and paid in
-- April, and a US dividend, which has no Indian tax year.
select pg_temp.tx_holding('d7b00000-0000-0000-0000-0000000000d1', 'TXD.NS');
select pg_temp.tx_holding('d7b00000-0000-0000-0000-0000000000e1', 'TXE', 'us_equity');
insert into holding_dividends (id, household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
  expected_gross, expected_tax, expected_fees, expected_net, received_gross, received_tax, received_fees, received_net,
  status, evidence, credited_on, source) values
  ('d7d00000-0000-0000-0000-0000000000d1', '11111111-1111-1111-1111-111111111111', 'd7b00000-0000-0000-0000-0000000000d1', '2026-03-25', 'INR',
   10, 'trades', 100, 20.8, 1000, 208, 0, 792, 1000, 208, 0, 792, 'received', 'intimation', '2026-04-10', 'import');
insert into holding_dividends (id, household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
  expected_gross, expected_tax, expected_fees, expected_net, status, source) values
  ('d7d00000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'd7b00000-0000-0000-0000-0000000000e1', '2026-03-25', 'USD',
   10, 'trades', 1, 30, 10, 3, 0, 7, 'earned', 'feed');
create or replace function pg_temp.tx_year(p_dividend uuid, p_year integer, p_basis text, p_version integer default null) returns jsonb language sql as $$
  select set_dividend_tax_year(p_dividend, p_year, p_basis,
    coalesce(p_version, (select version from holding_dividends where id = p_dividend)), '22222222-2222-2222-2222-0000000000b7');
$$;

-- TX-19: a dividend takes the year it was declared in, keeps it through a
-- sync, and can go back to its credit date's.
do $$
declare d uuid := 'd7d00000-0000-0000-0000-0000000000d1'; v integer := (select version from holding_dividends where id = d); r jsonb; row holding_dividends%rowtype;
begin
  r := pg_temp.tx_year(d, 2025, 'declared');
  select * into row from holding_dividends where id = d;
  if ((r ->> 'ok')::boolean is not true or (r ->> 'version')::int <> v + 1 or row.version <> v + 1
     or row.tax_financial_year <> 2025 or row.tax_year_basis <> 'declared') is not false then
    raise exception 'TX-19 FAILED: setting the year gave % and %', r, row_to_json(row);
  end if;
  perform private.sync_holding_dividends('d7b00000-0000-0000-0000-0000000000d1', null);
  if ((select tax_financial_year from holding_dividends where id = d) is distinct from 2025) is not false then raise exception 'TX-19 FAILED: a sync undid the year'; end if;
  r := pg_temp.tx_year(d, null, null);
  if ((r ->> 'ok')::boolean is not true or (select tax_financial_year is not null or tax_year_basis is not null from holding_dividends where id = d)) is not false then
    raise exception 'TX-19 FAILED: clearing gave %', r;
  end if;
  raise notice 'TX-19 ok: a dividend''s own tax year is set, kept and cleared';
end $$;

-- TX-20: only an Indian dividend, only to a neighbouring year, with its basis.
do $$
declare d uuid := 'd7d00000-0000-0000-0000-0000000000d1'; r jsonb;
begin
  r := pg_temp.tx_year('d7d00000-0000-0000-0000-0000000000e1', 2025, 'declared');
  if (r ->> 'error' is distinct from 'not_indian') is not false then raise exception 'TX-20 FAILED: a US dividend gave %', r; end if;
  r := pg_temp.tx_year(d, 2023, 'declared');
  if (r ->> 'error' is distinct from 'year_too_far') is not false then raise exception 'TX-20 FAILED: two years back gave %', r; end if;
  r := pg_temp.tx_year(d, 2025, null);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-20 FAILED: a year without a basis gave %', r; end if;
  r := pg_temp.tx_year(d, 2025, 'other');
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'TX-20 FAILED: an unknown basis gave %', r; end if;
  r := pg_temp.tx_year(d, 2025, 'declared', 1);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'TX-20 FAILED: an old version gave %', r; end if;
  r := pg_temp.tx_year(gen_random_uuid(), 2025, 'declared', 1);
  if (r ->> 'error' is distinct from 'dividend_not_found') is not false then raise exception 'TX-20 FAILED: an unknown dividend gave %', r; end if;
  if ((select tax_financial_year from holding_dividends where id = d) is not null) is not false then raise exception 'TX-20 FAILED: a refusal saved a year'; end if;
  raise notice 'TX-20 ok: a tax year is refused outside the rules';
end $$;

-- ---------------------------------------------------------------------------
-- The outside review (8 Nov 2026): hardening.
-- ---------------------------------------------------------------------------

-- RH-03: a received dividend has all four received figures or none. A null
-- among them made the arithmetic check null, which a CHECK accepts.
do $$
declare d uuid := 'd7d00000-0000-0000-0000-0000000000d1'; r text; f text;
begin
  foreach f in array array['received_tax', 'received_fees', 'received_net'] loop
    r := pg_temp.tx_try(format('update holding_dividends set %I = null where id = %L', f, d));
    if (r <> 'check_violation') is not false then raise exception 'RH-03 FAILED: a received dividend without % gave %', f, r; end if;
  end loop;
  r := pg_temp.tx_try(format('update holding_dividends set received_tax = null, received_net = 999 where id = %L', d));
  if (r <> 'check_violation') is not false then raise exception 'RH-03 FAILED: a made-up net beside a missing tax gave %', r; end if;
  raise notice 'RH-03 ok: a receipt has all its figures or none';
end $$;

-- RH-01: a refund record is changed or removed only at the version it was
-- opened on, so a correction saved meanwhile is never silently undone.
do $$
declare r jsonb; e uuid;
begin
  r := pg_temp.tx_event('{"kind": "offset_against_demand", "happened_on": "2026-10-01", "amount": 1000}');
  e := (r ->> 'id')::uuid;
  if ((r ->> 'version')::int is distinct from 1) is not false then raise exception 'RH-01 FAILED: a new record gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "offset_against_demand", "happened_on": "2026-10-01", "amount": 1200}', e, 2025, 1);
  if ((r ->> 'version')::int is distinct from 2) is not false then raise exception 'RH-01 FAILED: a correction gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "offset_against_demand", "happened_on": "2026-10-01", "amount": 1000, "note": "late"}', e, 2025, 1);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'RH-01 FAILED: an edit opened before the correction gave %', r; end if;
  r := pg_temp.tx_event('{"kind": "offset_against_demand", "happened_on": "2026-10-01", "amount": 1000}', e, 2025, null);
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'RH-01 FAILED: a change without its version gave %', r; end if;
  r := remove_tax_return_event('22222222-2222-2222-2222-0000000000b7', e, 1);
  if (r ->> 'error' is distinct from 'stale') is not false then raise exception 'RH-01 FAILED: a removal opened before the correction gave %', r; end if;
  if ((select amount from tax_return_events where id = e) <> 1200) is not false then raise exception 'RH-01 FAILED: the correction was undone'; end if;
  raise notice 'RH-01 ok: a refund record changes only at the version it was opened on';
end $$;

-- RH-05: an autopay question records on the account and category it named.
-- If the bill moved to another account or category, or came off autopay,
-- since it was asked, the "yes" records nothing and says so, and the question
-- stays open for the morning check to ask again about the bill as it is now.
do $$
declare hh uuid := '11111111-1111-1111-1111-111111111111'; m uuid := '22222222-2222-2222-2222-0000000000b7';
  bank_a uuid := 'a5000000-0000-4000-8000-0000000000a1'; bank_b uuid := 'a5000000-0000-4000-8000-0000000000b1';
  cat uuid := 'a5000000-0000-4000-8000-0000000000c1'; bill uuid := 'a5000000-0000-4000-8000-0000000000e1'; r jsonb; n int;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values (bank_a, hh, 'RH Bank A', 'checking', 0, true), (bank_b, hh, 'RH Bank B', 'checking', 0, true);
  insert into categories (id, household_id, name, kind) values (cat, hh, 'RH EMI', 'expense');
  insert into recurring (id, household_id, name, account_id, category_id, is_shared, amount, cadence, next_due_date, autopay)
  values (bill, hh, 'RH EMI', bank_a, cat, true, -2000, 'monthly', '2026-10-03', true);
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('a5000000-0000-4000-8000-0000000000f1', hh, m, 'autopay_payment',
     jsonb_build_object('recurring_id', bill, 'name', 'RH EMI', 'amount', 2000, 'due_date', '2026-10-03', 'account_id', bank_a, 'category_id', cat), 1),
    ('a5000000-0000-4000-8000-0000000000f2', hh, m, 'autopay_payment',
     jsonb_build_object('recurring_id', bill, 'name', 'RH EMI', 'amount', 2000, 'due_date', '2026-11-03', 'account_id', bank_a, 'category_id', cat), 1),
    ('a5000000-0000-4000-8000-0000000000f3', hh, m, 'autopay_payment',
     jsonb_build_object('recurring_id', bill, 'name', 'RH EMI', 'amount', 2000, 'due_date', '2026-12-03', 'account_id', bank_a, 'category_id', cat), 1);
  -- The bill moved to Bank B after the October question was asked.
  update recurring set account_id = bank_b where id = bill;
  r := apply_bot_proposal('a5000000-0000-4000-8000-0000000000f1', m);
  if (r ->> 'outcome' is distinct from 'changed' or jsonb_array_length(r -> 'applied') <> 0 or r -> 'skipped' -> 0 ->> 'reason' is distinct from 'changed') is not false then
    raise exception 'RH-05 FAILED: a bill moved to another account gave %', r;
  end if;
  if ((select status from bot_proposals where id = 'a5000000-0000-4000-8000-0000000000f1') <> 'proposed') is not false then
    raise exception 'RH-05 FAILED: a question refused as changed was closed (%)', (select status from bot_proposals where id = 'a5000000-0000-4000-8000-0000000000f1');
  end if;
  -- Back on Bank A but off autopay: nothing recorded, and nothing will ask
  -- about it again, so the question and the other member's copy are closed.
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    ('a5000000-0000-4000-8000-0000000000f4', hh, '22222222-2222-2222-2222-222222222222', 'autopay_payment',
     jsonb_build_object('recurring_id', bill, 'name', 'RH EMI', 'amount', 2000, 'due_date', '2026-11-03', 'account_id', bank_a, 'category_id', cat), 2);
  update recurring set account_id = bank_a, autopay = false where id = bill;
  r := apply_bot_proposal('a5000000-0000-4000-8000-0000000000f2', m);
  if (r ->> 'outcome' is distinct from 'not_autopay' or r -> 'skipped' -> 0 ->> 'reason' is distinct from 'not_autopay') is not false then
    raise exception 'RH-05 FAILED: a bill off autopay gave %', r;
  end if;
  if ((select count(*) from bot_proposals where id in ('a5000000-0000-4000-8000-0000000000f2', 'a5000000-0000-4000-8000-0000000000f4') and status = 'expired') <> 2) is not false then
    raise exception 'RH-05 FAILED: a bill off autopay left its questions open';
  end if;
  select count(*) into n from transactions where account_id in (bank_a, bank_b);
  if (n <> 0) is not false then raise exception 'RH-05 FAILED: % payments recorded for a changed bill', n; end if;
  -- As asked: recorded on the account the question named.
  update recurring set autopay = true where id = bill;
  r := apply_bot_proposal('a5000000-0000-4000-8000-0000000000f3', m);
  if ((select account_id from transactions where id = (r -> 'applied' -> 0 ->> 'transaction_id')::uuid) is distinct from bank_a) is not false then
    raise exception 'RH-05 FAILED: an unchanged bill gave %', r;
  end if;
  raise notice 'RH-05 ok: an autopay "yes" records only on the account and category it named';
end $$;

-- RH-08: "not yet" cancels the question and clears its dividends' asked
-- marks together, so the morning check asks again; a question already
-- answered, or someone else's, is left as it is.
do $$
declare hh uuid := '11111111-1111-1111-1111-111111111111'; m uuid := '22222222-2222-2222-2222-0000000000b7';
  d uuid := 'd7d00000-0000-0000-0000-0000000000d1'; p uuid := 'a8000000-0000-4000-8000-0000000000f1'; r jsonb;
begin
  update holding_dividends set asked_at = now() where id = d;
  insert into bot_proposals (id, household_id, member_id, kind, payload, chat_id) values
    (p, hh, m, 'dividends_received', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('dividend_id', d))), 1);
  r := postpone_dividends_proposal(p, '22222222-2222-2222-2222-222222222222');
  if (r ->> 'status' is distinct from 'not_yours') is not false then raise exception 'RH-08 FAILED: another member''s "not yet" gave %', r; end if;
  r := postpone_dividends_proposal(p, m);
  if ((r ->> 'ok')::boolean is not true or (select status from bot_proposals where id = p) <> 'cancelled'
     or (select asked_at from holding_dividends where id = d) is not null) is not false then
    raise exception 'RH-08 FAILED: "not yet" gave % and left %', r, (select row_to_json(x) from (select status, result from bot_proposals where id = p) x);
  end if;
  r := postpone_dividends_proposal(p, m);
  if ((r ->> 'ok')::boolean or r ->> 'status' is distinct from 'cancelled') is not false then raise exception 'RH-08 FAILED: a second "not yet" gave %', r; end if;
  raise notice 'RH-08 ok: "not yet" puts off the question and its dividends together';
end $$;


-- RH-09: what a bare answer resolved to is a proposal or an entry, by id, or
-- nothing; anything else is refused rather than read as no target.
do $$
declare r text;
begin
  insert into telegram_update_log (update_id, status) values (9000909, 'processing');
  update telegram_update_log set answer_target = '{"kind": "proposal", "id": "a8000000-0000-4000-8000-0000000000f1"}' where update_id = 9000909;
  update telegram_update_log set answer_target = '{"kind": "intake", "id": "a8000000-0000-4000-8000-0000000000f1"}' where update_id = 9000909;
  foreach r in array array['{"kind": "proposal"}', '{"id": "a8000000-0000-4000-8000-0000000000f1"}', '{"kind": "goal", "id": "a8000000-0000-4000-8000-0000000000f1"}', '{"kind": "intake", "id": "7"}', '["proposal"]', '"proposal"'] loop
    if (pg_temp.tx_try(format('update telegram_update_log set answer_target = %L where update_id = 9000909', r)) <> 'check_violation') is not false then
      raise exception 'RH-09 FAILED: the target % was accepted', r;
    end if;
  end loop;
  raise notice 'RH-09 ok: a recorded answer names a proposal or an entry by id';
end $$;
-- ---------------------------------------------------------------------------
-- Round 2 of the outside review (20261110_review_round_two)
-- ---------------------------------------------------------------------------

-- R2-01 (C2-1): a dividend added with the app's own id, saved twice (a retry
-- after a lost response), is recorded once and moves its fund once. It was
-- given a new id on every save, so with no ex-date nothing stopped a repeat.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb; m1 date := pg_temp.d2_m1(); n int;
  v_id uuid := 'a2000000-0000-0000-0000-000000000001'; v_change jsonb;
begin
  v_change := jsonb_build_object('action', 'add', 'id', v_id, 'holding_id', c ->> 'holding', 'units', 10, 'per_share', 0.5,
    'credited_on', m1 + 5, 'received_gross', 5, 'received_tax', 1.5, 'received_fees', 0);
  for n in 1..2 loop
    r := pg_temp.d2_save(null, v_change);
    if (coalesce((r ->> 'ok')::boolean, false) is not true) is not false then raise exception 'R2-01 FAILED: save % gave %', n, r; end if;
  end loop;
  if ((select count(*) from holding_dividends where holding_id = (c ->> 'holding')::uuid and source = 'app') <> 1
      or (select id from holding_dividends where holding_id = (c ->> 'holding')::uuid and source = 'app') <> v_id
      or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 103.5) is not false then
    raise exception 'R2-01 FAILED: a retried add made % rows and left the fund at %',
      (select count(*) from holding_dividends where holding_id = (c ->> 'holding')::uuid and source = 'app'), pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  if ((r ->> 'existing')::boolean is not true) is not false then raise exception 'R2-01 FAILED: the retry did not say it found the first save: %', r; end if;
  raise notice 'R2-01 ok: a retried add is recorded once';
end $$;

-- R2-02 (C2-2): a holding with a received dividend cannot be deleted. Its
-- receipts cascaded away with it, though they moved money and are tax
-- records. One with only an earned dividend still can be.
do $$
declare c jsonb := pg_temp.d2_case(); d jsonb := pg_temp.d2_case(); r jsonb; refused boolean := false;
begin
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record"}');
  begin
    delete from holdings where id = (c ->> 'holding')::uuid;
  exception when check_violation then refused := true;
  end;
  if (refused is not true or not exists (select 1 from holding_dividends where id = (c ->> 'dividend')::uuid)) is not false then
    raise exception 'R2-02 FAILED: a holding with a received dividend was deleted';
  end if;
  delete from holdings where id = (d ->> 'holding')::uuid;
  if (exists (select 1 from holdings where id = (d ->> 'holding')::uuid)) is not false then
    raise exception 'R2-02 FAILED: a holding with only an earned dividend could not be deleted';
  end if;
  raise notice 'R2-02 ok: received dividends keep their holding';
end $$;

-- R2-03 (C2-3): NaN and infinity are refused wherever money comes in. 'NaN'
-- is a valid numeric in Postgres, greater than every number and equal to
-- itself, so it passed every "not negative" check and poisoned a balance.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb; refused boolean := false;
  h uuid := 'a2000000-0000-0000-0000-000000000003'; fund uuid := gen_random_uuid();
begin
  insert into accounts (id, household_id, name, type, currency, balance, balance_as_of, is_shared)
  values (fund, '11111111-1111-1111-1111-111111111111', 'R2 fund', 'broker_funds', 'USD', 100, now() - interval '60 days', true);
  perform pg_temp.d1_holding(h, 'R2NAN', 'us_equity', 'USD', fund, household_today() - 30, 10);
  r := record_trade(h, 'buy', household_today(), 1, 'NaN'::numeric, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'bad_input' or pg_temp.d2_bal(fund) <> 100) is not false then raise exception 'R2-03 FAILED: a NaN price gave % (fund %)', r, pg_temp.d2_bal(fund); end if;
  r := record_trade(h, 'buy', household_today(), 'Infinity'::numeric, 1, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (r ->> 'error' is distinct from 'bad_input') is not false then raise exception 'R2-03 FAILED: infinite units gave %', r; end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record", "received_gross": "NaN"}');
  if (r ->> 'error' is distinct from 'bad_input' or pg_temp.d2_bal((c ->> 'fund')::uuid) <> 100) is not false then
    raise exception 'R2-03 FAILED: a NaN dividend gave % (fund %)', r, pg_temp.d2_bal((c ->> 'fund')::uuid);
  end if;
  begin
    perform private.move_fund(fund, 'NaN'::numeric, 'app', null);
  exception when others then refused := true;
  end;
  if (refused is not true or pg_temp.d2_bal(fund) <> 100) is not false then raise exception 'R2-03 FAILED: a fund moved by NaN'; end if;
  raise notice 'R2-03 ok: NaN and infinity move no money';
end $$;

-- R2-04 (C2-4): a correction leaves no stray fils. A dividend's cash was the
-- difference of four-place figures rounded once, so 1.0049 corrected to
-- 1.0051 moved nothing and skipping it then took 1.01 back; and a deleted
-- sale gave back its four-place cash, not the cents it moved.
do $$
declare c jsonb := pg_temp.d2_case(); r jsonb;
  h uuid := 'a2000000-0000-0000-0000-000000000004'; fund uuid := gen_random_uuid();
begin
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "record", "received_gross": 1.0049, "received_tax": 0, "received_fees": 0}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 101) is not false then raise exception 'R2-04 FAILED: recording 1.0049 left the fund at %', pg_temp.d2_bal((c ->> 'fund')::uuid); end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "fix", "received_gross": 1.0051, "received_tax": 0, "received_fees": 0}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 101.01) is not false then raise exception 'R2-04 FAILED: fixing it to 1.0051 left the fund at %', pg_temp.d2_bal((c ->> 'fund')::uuid); end if;
  r := pg_temp.d2_save((c ->> 'dividend')::uuid, '{"action": "skip"}');
  if (pg_temp.d2_bal((c ->> 'fund')::uuid) <> 100) is not false then raise exception 'R2-04 FAILED: skipping it left the fund at %', pg_temp.d2_bal((c ->> 'fund')::uuid); end if;

  insert into accounts (id, household_id, name, type, currency, balance, balance_as_of, is_shared)
  values (fund, '11111111-1111-1111-1111-111111111111', 'R2 sale fund', 'broker_funds', 'USD', 100, now() - interval '60 days', true);
  perform pg_temp.d1_holding(h, 'R2SALE', 'us_equity', 'USD', fund, household_today() - 30, 10);
  r := record_trade(h, 'sell', household_today(), 1, 1.005, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  if (pg_temp.d2_bal(fund) <> 101.01) is not false then raise exception 'R2-04 FAILED: the sale left the fund at % (%)', pg_temp.d2_bal(fund), r; end if;
  perform delete_trade((r ->> 'trade_id')::uuid, null, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (pg_temp.d2_bal(fund) <> 100) is not false then raise exception 'R2-04 FAILED: deleting the sale left the fund at %', pg_temp.d2_bal(fund); end if;
  -- A sale fixed, then deleted: the fix moves the cents between the two, and
  -- the deletion gives back the cents the fixed sale moved (the fresh review).
  r := record_trade(h, 'sell', household_today(), 1, 1.005, 0, p_source => 'bot', p_member_id => '22222222-2222-2222-2222-222222222222');
  perform fix_trade((r ->> 'trade_id')::uuid, household_today(), 1, 1.0149, 0, 0, null, fund, false, null, null, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (pg_temp.d2_bal(fund) <> 101.01) is not false then raise exception 'R2-04 FAILED: fixing the sale to 1.0149 left the fund at %', pg_temp.d2_bal(fund); end if;
  perform delete_trade((r ->> 'trade_id')::uuid, null, p_member_id => '22222222-2222-2222-2222-222222222222');
  if (pg_temp.d2_bal(fund) <> 100) is not false then raise exception 'R2-04 FAILED: deleting the fixed sale left the fund at %', pg_temp.d2_bal(fund); end if;
  raise notice 'R2-04 ok: corrections and deletions leave no stray fils';
end $$;

-- R2-06 (C2-3, the fresh review): a balance and a record's amount, which
-- every total is built on, refuse NaN however they are written, not only
-- through the functions that check their inputs.
do $$
declare refused int := 0; acc uuid := gen_random_uuid();
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared)
  values (acc, '11111111-1111-1111-1111-111111111111', 'R2 NaN', 'checking', 'AED', 10, true);
  begin
    update accounts set balance = 'NaN' where id = acc;
  exception when check_violation then refused := refused + 1;
  end;
  begin
    insert into transactions (household_id, account_id, amount, occurred_at, kind, is_shared)
    values ('11111111-1111-1111-1111-111111111111', acc, 'NaN', household_today(), 'expense', true);
  exception when check_violation then refused := refused + 1;
  end;
  if (refused <> 2 or (select balance from accounts where id = acc) <> 10) is not false then
    raise exception 'R2-06 FAILED: % of 2 NaN writes refused', refused;
  end if;
  raise notice 'R2-06 ok: a balance and an amount are numbers';
end $$;

-- R2-05 (A2-2): the bot reads its webhook secret by an explicit grant, not
-- only by the platform's default privileges, so a rebuild keeps it working.
do $$
begin
  if (has_function_privilege('service_role', 'public.get_telegram_webhook_secret()', 'execute') is not true) is not false then
    raise exception 'R2-05 FAILED: the service role cannot read the webhook secret';
  end if;
  if (has_function_privilege('authenticated', 'public.get_telegram_webhook_secret()', 'execute')
      or has_function_privilege('anon', 'public.get_telegram_webhook_secret()', 'execute')) is not false then
    raise exception 'R2-05 FAILED: a client role can read the webhook secret';
  end if;
  raise notice 'R2-05 ok: only the service role reads the webhook secret';
end $$;

-- Retired columns and indexes (the round 2 cleanup, SHR-383, and SHR-465): the
-- columns nothing reads or writes any more are gone, and so is each single-column
-- index that another full index on the same table already leads with. That
-- every foreign key still leads a full index is "fk indexes", above.
do $$
declare gone text; still_there text;
begin
  select string_agg(format('%s.%s', attrelid::regclass, attname), ', ') into gone
  from pg_attribute
  where not attisdropped and attnum > 0
    and (attrelid, attname) in (
      ('public.planning_assumptions'::regclass, 'safe_withdrawal_pct'), ('public.planning_assumptions'::regclass, 'custom_safe_withdrawal_pct'),
      ('public.planning_assumptions'::regclass, 'debt_assume_no_new_card_spend'), ('public.planning_assumptions'::regclass, 'baseline_nominal_return_pct'),
      ('public.planning_assumptions'::regclass, 'baseline_inflation_pct'), ('public.planning_assumptions'::regclass, 'baseline_monthly_saving'),
      ('public.planning_assumptions'::regclass, 'baseline_set_at'), ('public.accounts'::regclass, 'closing_note'),
      ('public.statement_reconciliations'::regclass, 'rokda_spend'), ('public.statement_reconciliations'::regclass, 'asked_message_ids'),
      ('public.goal_contributions'::regclass, 'note'));
  if (gone is not null) is not false then
    raise exception 'retired columns FAILED: still present: %', gone;
  end if;

  select string_agg(c.relname, ', ') into still_there
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'i'
    and c.relname in ('household_members_household_id_idx', 'categories_household_id_idx', 'accounts_household_id_idx',
      'transactions_household_id_idx', 'recurring_household_id_idx', 'budgets_household_id_idx', 'intake_household_id_idx',
      'net_worth_snapshots_household_id_idx', 'holdings_household_id_idx', 'goals_household_id_idx', 'debts_household_id_idx',
      'category_rules_household_id_idx', 'independence_income_household_id_idx', 'holding_value_history_holding_id_idx');
  if (still_there is not null) is not false then
    raise exception 'retired indexes FAILED: still present: %', still_there;
  end if;
  raise notice 'retired columns and indexes ok: gone';
end $$;

-- The bot's Undo (the revamp, phase 8b): an expense recorded from Telegram is
-- put back where it was, by the member who sent it, within ten minutes, and
-- only while nobody has changed it since. Anything else leaves it recorded.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  other constant uuid := '99999999-9999-9999-9999-99999999000a';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  partner constant uuid := 'dddd0000-0000-4000-8000-0000000000b0';
  r jsonb;
  t uuid;
  st text;
  n int;
begin
  insert into household_members (id, household_id, display_name) values (partner, hh, 'Partner');

  -- Recorded through approve_intake, as the bot records: undone by its sender.
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, status)
  values ('dddd0000-0000-4000-8000-0000000000a1', hh, me, 'telegram', 'bakery 42', 42, 'Bakery', '2026-10-03', 'pending');
  r := approve_intake('dddd0000-0000-4000-8000-0000000000a1', card, 42, date '2026-10-03', 'expense', null, 'AED', 'Bakery');
  t := (r ->> 'transaction_id')::uuid;
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a1', partner, t);
  if (r ->> 'outcome' <> 'not_yours' or not exists (select 1 from transactions where id = t)) is not false then
    raise exception 'undo FAILED: another member undid an entry they did not send (%)', r;
  end if;
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a1', other, t);
  if (r ->> 'outcome' <> 'not_yours') is not false then
    raise exception 'undo FAILED: a member of another household undid an entry (%)', r;
  end if;
  -- Naming another transaction than the one recorded: refused.
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a1', me, 'dddd0000-0000-4000-8000-0000000000c9');
  if (r ->> 'outcome' <> 'changed' or not exists (select 1 from transactions where id = t)) is not false then
    raise exception 'undo FAILED: an undo naming another transaction was carried out (%)', r;
  end if;
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a1', me, t);
  select status into st from intake where id = 'dddd0000-0000-4000-8000-0000000000a1';
  if (r ->> 'outcome' <> 'undone' or exists (select 1 from transactions where id = t) or st <> 'pending'
      or (select transaction_id from intake where id = 'dddd0000-0000-4000-8000-0000000000a1') is not null) is not false then
    raise exception 'undo FAILED: the sender''s undo did not put the entry back (%, status %)', r, st;
  end if;
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a1', me, t);
  if (r ->> 'outcome' <> 'not_recorded') is not false then
    raise exception 'undo FAILED: undoing twice did not say it is no longer recorded (%)', r;
  end if;
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000ff', me, t);
  if (r ->> 'outcome' <> 'not_found') is not false then
    raise exception 'undo FAILED: an entry that does not exist was not reported (%)', r;
  end if;

  -- The sender's entry approved by the partner in the app, at another
  -- amount: the bot never recorded it, so nothing it shows can undo it.
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, status)
  values ('dddd0000-0000-4000-8000-0000000000a7', hh, me, 'telegram', 'bakery 42', 42, 'Bakery', '2026-10-03', 'pending');
  r := approve_intake('dddd0000-0000-4000-8000-0000000000a7', card, 45, date '2026-10-03', 'expense', null, 'AED', 'Bakery', false, partner);
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a7', me, null);
  if (r ->> 'outcome' <> 'changed' or not exists (select 1 from transactions where id = (r ->> 'transaction_id')::uuid or id = (select transaction_id from intake where id = 'dddd0000-0000-4000-8000-0000000000a7'))) is not false then
    raise exception 'undo FAILED: an approval made in the app was undone from the bot (%)', r;
  end if;

  -- Recorded eleven minutes ago: too late, and it stays.
  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at)
  values ('dddd0000-0000-4000-8000-0000000000c2', hh, card, -10, '2026-10-03', 'Old', now() - interval '11 minutes', now() - interval '11 minutes');
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000a2', hh, me, 'telegram', 10, 'approved', 'dddd0000-0000-4000-8000-0000000000c2');
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a2', me, 'dddd0000-0000-4000-8000-0000000000c2');
  if (r ->> 'outcome' <> 'too_late' or not exists (select 1 from transactions where id = 'dddd0000-0000-4000-8000-0000000000c2')
      or (select status from intake where id = 'dddd0000-0000-4000-8000-0000000000a2') <> 'approved') is not false then
    raise exception 'undo FAILED: an entry recorded eleven minutes ago was undone (%)', r;
  end if;

  -- Recorded a minute ago and then edited: it stays.
  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at)
  values ('dddd0000-0000-4000-8000-0000000000c3', hh, card, -20, '2026-10-03', 'Edited', now() - interval '1 minute', now() - interval '1 minute');
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000a3', hh, me, 'telegram', 20, 'approved', 'dddd0000-0000-4000-8000-0000000000c3');
  update transactions set merchant = 'Edited in the app' where id = 'dddd0000-0000-4000-8000-0000000000c3';
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a3', me, 'dddd0000-0000-4000-8000-0000000000c3');
  if (r ->> 'outcome' <> 'changed' or not exists (select 1 from transactions where id = 'dddd0000-0000-4000-8000-0000000000c3')) is not false then
    raise exception 'undo FAILED: an entry changed since it was recorded was undone (%)', r;
  end if;

  -- An edit on record (the shared history) counts as a change too.
  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at)
  values ('dddd0000-0000-4000-8000-0000000000c4', hh, card, -30, '2026-10-03', 'Logged', now() - interval '1 minute', now() - interval '1 minute');
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000a4', hh, me, 'telegram', 30, 'approved', 'dddd0000-0000-4000-8000-0000000000c4');
  insert into transaction_edits (transaction_id, edited_by, field, old_value, new_value)
  values ('dddd0000-0000-4000-8000-0000000000c4', partner, 'note', null, 'shared');
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a4', me, 'dddd0000-0000-4000-8000-0000000000c4');
  if (r ->> 'outcome' <> 'changed') is not false then
    raise exception 'undo FAILED: an entry with an edit on record was undone (%)', r;
  end if;

  -- Split, or linked to another record, since it was recorded: it stays
  -- (the review of the whole revamp: neither had a case).
  insert into categories (id, household_id, name, kind) values
    ('dddd0000-0000-4000-8000-0000000000e8', hh, 'Undo split A', 'expense'),
    ('dddd0000-0000-4000-8000-0000000000e9', hh, 'Undo split B', 'expense');
  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at)
  values ('dddd0000-0000-4000-8000-0000000000d7', hh, card, -60, '2026-10-03', 'Split since', now() - interval '1 minute', now() - interval '1 minute');
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000b7', hh, me, 'telegram', 60, 'approved', 'dddd0000-0000-4000-8000-0000000000d7');
  perform split_transaction('dddd0000-0000-4000-8000-0000000000d7', jsonb_build_array(
    jsonb_build_object('category_id', 'dddd0000-0000-4000-8000-0000000000e8', 'amount', 40),
    jsonb_build_object('category_id', 'dddd0000-0000-4000-8000-0000000000e9', 'amount', 20)));
  update transactions set updated_at = created_at where id = 'dddd0000-0000-4000-8000-0000000000d7';
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000b7', me, 'dddd0000-0000-4000-8000-0000000000d7');
  if (r ->> 'outcome' <> 'changed' or not exists (select 1 from transactions where id = 'dddd0000-0000-4000-8000-0000000000d7')) is not false then
    raise exception 'undo FAILED: an entry split since it was recorded was undone (%)', r;
  end if;

  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at) values
    ('dddd0000-0000-4000-8000-0000000000d8', hh, card, -70, '2026-10-03', 'Linked since', now() - interval '1 minute', now() - interval '1 minute'),
    ('dddd0000-0000-4000-8000-0000000000d9', hh, card, 70, '2026-10-04', 'Its refund', now() - interval '1 minute', now() - interval '1 minute');
  update transactions set kind = 'refund' where id = 'dddd0000-0000-4000-8000-0000000000d9';
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000b8', hh, me, 'telegram', 70, 'approved', 'dddd0000-0000-4000-8000-0000000000d8');
  insert into transaction_links (household_id, kind, from_transaction_id, to_transaction_id)
  values (hh, 'refund', 'dddd0000-0000-4000-8000-0000000000d8', 'dddd0000-0000-4000-8000-0000000000d9');
  update transactions set updated_at = created_at where id = 'dddd0000-0000-4000-8000-0000000000d8';
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000b8', me, 'dddd0000-0000-4000-8000-0000000000d8');
  if (r ->> 'outcome' <> 'changed' or not exists (select 1 from transactions where id = 'dddd0000-0000-4000-8000-0000000000d8')) is not false then
    raise exception 'undo FAILED: an entry linked since it was recorded was undone (%)', r;
  end if;

  -- A minute old and untouched: undone.
  insert into transactions (id, household_id, account_id, amount, occurred_at, merchant, created_at, updated_at)
  values ('dddd0000-0000-4000-8000-0000000000c5', hh, card, -40, '2026-10-03', 'Fresh', now() - interval '1 minute', now() - interval '1 minute');
  insert into intake (id, household_id, member_id, source, parsed_amount, status, transaction_id)
  values ('dddd0000-0000-4000-8000-0000000000a5', hh, me, 'telegram', 40, 'approved', 'dddd0000-0000-4000-8000-0000000000c5');
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a5', me, 'dddd0000-0000-4000-8000-0000000000c5');
  select count(*) into n from transactions where id = 'dddd0000-0000-4000-8000-0000000000c5';
  if (r ->> 'outcome' <> 'undone' or n <> 0) is not false then
    raise exception 'undo FAILED: a minute-old untouched entry was not undone (%)', r;
  end if;

  -- An entry set aside is not recorded, so there is nothing to undo.
  insert into intake (id, household_id, member_id, source, parsed_amount, status)
  values ('dddd0000-0000-4000-8000-0000000000a6', hh, me, 'telegram', 50, 'rejected');
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000a6', me, null);
  if (r ->> 'outcome' <> 'not_recorded') is not false then
    raise exception 'undo FAILED: an entry set aside was treated as recorded (%)', r;
  end if;
  raise notice 'undo ok: only what the bot recorded, for its sender, within ten minutes, while unchanged';
end $$;

do $$
begin
  if (not exists (
    select 1 from pg_proc
    where oid = 'public.undo_intake_approval(uuid, uuid, uuid)'::regprocedure
      and prosecdef
      and proconfig @> array['search_path=""']
  )) is not false then
    raise exception 'undo FAILED: undo_intake_approval() is not SECURITY DEFINER with an empty search_path';
  end if;
  if (has_function_privilege('anon', 'public.undo_intake_approval(uuid, uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.undo_intake_approval(uuid, uuid, uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.undo_intake_approval(uuid, uuid, uuid)', 'execute')) is not false then
    raise exception 'undo FAILED: undo_intake_approval() is callable by someone other than the bot';
  end if;
  raise notice 'undo ok: only service_role can undo';
end $$;

-- What the bot recorded (the revamp, phase 8d): /undo reads the latest. A
-- row names an entry, the member who sent it and the transaction the bot's
-- own Record made, all in one household, and goes when the transaction or
-- the entry goes, so an undo leaves nothing for /undo to find.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  other constant uuid := '99999999-9999-9999-9999-99999999000a';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  r jsonb;
  t uuid;
begin
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, status)
  values ('dddd0000-0000-4000-8000-0000000000e1', hh, me, 'telegram', 'cafe 9', 9, 'Cafe', '2026-10-03', 'pending');
  r := approve_intake('dddd0000-0000-4000-8000-0000000000e1', card, 9, date '2026-10-03', 'expense', null, 'AED', 'Cafe');
  t := (r ->> 'transaction_id')::uuid;
  insert into bot_recordings (intake_id, household_id, member_id, transaction_id) values ('dddd0000-0000-4000-8000-0000000000e1', hh, me, t);

  -- A member of another household cannot be named against this one.
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, status)
  values ('dddd0000-0000-4000-8000-0000000000e2', hh, me, 'telegram', 'cafe 4', 4, 'Cafe', '2026-10-03', 'pending');
  begin
    insert into bot_recordings (intake_id, household_id, member_id, transaction_id) values ('dddd0000-0000-4000-8000-0000000000e2', hh, other, t);
    raise exception 'bot recordings FAILED: a member of another household was named';
  exception
    when foreign_key_violation then null;
  end;
  delete from intake where id = 'dddd0000-0000-4000-8000-0000000000e2';

  -- Nor another household's entry, or this one's under another household.
  begin
    insert into bot_recordings (intake_id, household_id, member_id, transaction_id) values ('dddd0000-0000-4000-8000-0000000000e1', '99999999-9999-9999-9999-999999999999', other, t);
    raise exception 'bot recordings FAILED: an entry was named under another household';
  exception
    when foreign_key_violation then null;
  end;

  -- Undone: the transaction goes, and its row with it.
  r := undo_intake_approval('dddd0000-0000-4000-8000-0000000000e1', me, t);
  if (r ->> 'outcome' <> 'undone' or exists (select 1 from bot_recordings where intake_id = 'dddd0000-0000-4000-8000-0000000000e1')) is not false then
    raise exception 'bot recordings FAILED: an undone recording was left for /undo to find (%)', r;
  end if;

  -- An entry deleted takes its row with it too.
  r := approve_intake('dddd0000-0000-4000-8000-0000000000e1', card, 9, date '2026-10-03', 'expense', null, 'AED', 'Cafe');
  insert into bot_recordings (intake_id, household_id, member_id, transaction_id) values ('dddd0000-0000-4000-8000-0000000000e1', hh, me, (r ->> 'transaction_id')::uuid);
  delete from intake where id = 'dddd0000-0000-4000-8000-0000000000e1';
  if (exists (select 1 from bot_recordings where intake_id = 'dddd0000-0000-4000-8000-0000000000e1')) is not false then
    raise exception 'bot recordings FAILED: a deleted entry left its row';
  end if;
  delete from transactions where id = (r ->> 'transaction_id')::uuid;
  raise notice 'bot recordings ok: one household, gone with its transaction or its entry';
end $$;

do $$
begin
  if (has_table_privilege('authenticated', 'public.bot_recordings', 'select')
     or has_table_privilege('authenticated', 'public.bot_recordings', 'insert')
     or has_table_privilege('anon', 'public.bot_recordings', 'select')) is not false then
    raise exception 'bot recordings FAILED: a signed-in member or anyone can read or write them';
  end if;
  raise notice 'bot recordings ok: the bot''s alone';
end $$;

-- The bot's Record and its note for /undo are one write
-- (20261220100510_bot_record_intake, SHR-433): a note that can't be saved
-- takes the Record with it, so /undo never reaches past an expense it has no
-- note of to the one before.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  other constant uuid := '99999999-9999-9999-9999-99999999000a';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  r jsonb;
  t uuid;
  before_count bigint;
begin
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, status)
  values ('dddd0000-0000-4000-8000-0000000000f1', hh, me, 'telegram', 'cafe 9', 9, 'Cafe', '2026-10-03', 'pending'),
         ('dddd0000-0000-4000-8000-0000000000f2', hh, me, 'telegram', 'cafe 4', 4, 'Cafe', '2026-10-03', 'pending'),
         ('dddd0000-0000-4000-8000-0000000000f3', hh, me, 'telegram', 'cafe 5', 5, 'Cafe', '2026-10-03', 'pending');

  r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f1', me, true, card, 9, date '2026-10-03', 'expense', null, 'Cafe');
  t := (r ->> 'transaction_id')::uuid;
  if ((r ->> 'already_approved')::boolean
      or (select status from intake where id = 'dddd0000-0000-4000-8000-0000000000f1') <> 'approved'
      or not exists (select 1 from bot_recordings where intake_id = 'dddd0000-0000-4000-8000-0000000000f1' and household_id = hh and member_id = me and transaction_id = t and undoable)) is not false then
    raise exception 'bot record FAILED: the Record was not noted with its transaction (%)', r;
  end if;

  -- Recorded already (a second tap): the same transaction, the note as it was.
  r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f1', me, false, card, 9, date '2026-10-03', 'expense', null, 'Cafe');
  if (not (r ->> 'already_approved')::boolean or (r ->> 'transaction_id')::uuid <> t
      or not (select undoable from bot_recordings where intake_id = 'dddd0000-0000-4000-8000-0000000000f1')) is not false then
    raise exception 'bot record FAILED: recording again changed the note (%)', r;
  end if;

  -- A list's Record all notes its entries as not undoable.
  r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f2', me, false, card, 4, date '2026-10-03', 'expense', null, 'Cafe');
  if ((select undoable from bot_recordings where intake_id = 'dddd0000-0000-4000-8000-0000000000f2')) is not false then
    raise exception 'bot record FAILED: a list''s entry was noted as undoable';
  end if;

  -- A note that can't be saved (here, naming a member of another household)
  -- records nothing: the entry waits, and no transaction is left behind.
  select count(*) into before_count from transactions where household_id = hh;
  begin
    r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f3', other, true, card, 5, date '2026-10-03', 'expense', null, 'Cafe');
    raise exception 'bot record FAILED: recorded without its note (%)', r;
  exception
    when foreign_key_violation then null;
  end;
  if ((select status from intake where id = 'dddd0000-0000-4000-8000-0000000000f3') <> 'pending'
      or (select transaction_id from intake where id = 'dddd0000-0000-4000-8000-0000000000f3') is not null
      or (select count(*) from transactions where household_id = hh) <> before_count) is not false then
    raise exception 'bot record FAILED: a Record whose note failed was kept';
  end if;

  -- An entry whose date was guessed (a list's Record all on an undated
  -- paste) is refused until the date is confirmed, then recorded in AED.
  insert into intake (id, household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_date, date_guessed, status)
  values ('dddd0000-0000-4000-8000-0000000000f4', hh, me, 'telegram', 'cafe 7', 7, 'Cafe', '2026-10-03', true, 'pending');
  begin
    r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f4', me, false, card, 7, date '2026-10-03', 'expense', null, 'Cafe');
    raise exception 'bot record FAILED: a guessed date was recorded without being confirmed (%)', r;
  exception
    when invalid_parameter_value then null;
  end;
  r := bot_record_intake('dddd0000-0000-4000-8000-0000000000f4', me, false, card, 7, date '2026-10-03', 'expense', null, 'Cafe', true);
  if ((select currency from transactions where id = (r ->> 'transaction_id')::uuid) <> 'AED'
      or (select status from intake where id = 'dddd0000-0000-4000-8000-0000000000f4') <> 'approved') is not false then
    raise exception 'bot record FAILED: a confirmed date was not recorded in AED (%)', r;
  end if;

  delete from transactions where id in (select transaction_id from intake where id in ('dddd0000-0000-4000-8000-0000000000f1', 'dddd0000-0000-4000-8000-0000000000f2', 'dddd0000-0000-4000-8000-0000000000f4'));
  delete from intake where id in ('dddd0000-0000-4000-8000-0000000000f1', 'dddd0000-0000-4000-8000-0000000000f2', 'dddd0000-0000-4000-8000-0000000000f3', 'dddd0000-0000-4000-8000-0000000000f4');
  raise notice 'bot record ok: the Record and its note are saved together or not at all';
end $$;

do $$
begin
  if (has_function_privilege('anon', 'public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean)', 'execute')
     or has_function_privilege('authenticated', 'public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean)', 'execute')
     or not has_function_privilege('service_role', 'public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean)', 'execute')) is not false then
    raise exception 'bot record FAILED: bot_record_intake() is callable by someone other than the bot';
  end if;
  raise notice 'bot record ok: only service_role can record';
end $$;

-- What an AI call cost: as reported, or unknown; never below zero
-- (20261213104553_telegram_call_cost).
do $$
begin
  insert into telegram_call_log (call_kind, latency_ms, success, cost) values ('phrase_answer', 10, true, 0.00002);
  insert into telegram_call_log (call_kind, latency_ms, success, cost) values ('phrase_answer', 10, false, null);
  begin
    insert into telegram_call_log (call_kind, latency_ms, success, cost) values ('phrase_answer', 10, true, -0.01);
    raise exception 'call cost FAILED: a negative cost was kept';
  exception
    when check_violation then null;
  end;
  if ((select cost from telegram_call_log where success and cost is not null order by id desc limit 1) <> 0.00002) is not false then
    raise exception 'call cost FAILED: a small cost was rounded away';
  end if;
  raise notice 'call cost ok';
end $$;

-- What was said in Telegram (20261213125523_telegram_events): recorded for a
-- linked member only, a message in once however often it is delivered, cut
-- at Telegram's longest message, and what comes in is a member's kind.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  n int;
begin
  update household_members set telegram_user_id = 555001 where id = me;
  perform record_telegram_event(555001, 'in', 'message', 'spent 40 at cafe', 9001);
  perform record_telegram_event(555001, 'in', 'message', 'spent 40 at cafe', 9001);
  perform record_telegram_event(555001, 'out', 'reply', 'Recorded.', 9001);
  perform record_telegram_event(555999, 'in', 'message', 'a stranger', 9002);
  perform record_telegram_event(555001, 'out', 'morning', repeat('x', 5000));
  select count(*) into n from telegram_events;
  if (n <> 3) is not false then
    raise exception 'telegram events FAILED: % rows, expected the message once, its reply and the morning message', n;
  end if;
  if (not exists (select 1 from telegram_events where household_id = hh and member_id = me and direction = 'in' and body = 'spent 40 at cafe' and update_id = 9001)) is not false then
    raise exception 'telegram events FAILED: the message in was not recorded for its member';
  end if;
  if ((select update_id from telegram_events where kind = 'reply') is not null) is not false then
    raise exception 'telegram events FAILED: a message out kept an update id';
  end if;
  if ((select char_length(body) from telegram_events where kind = 'morning') <> 4096) is not false then
    raise exception 'telegram events FAILED: a long message was not cut at 4,096 characters';
  end if;
  begin
    insert into telegram_events (household_id, member_id, direction, kind, body) values (hh, me, 'in', 'reply', 'x');
    raise exception 'telegram events FAILED: a reply was recorded as coming in';
  exception
    when check_violation then null;
  end;
  delete from telegram_events;
  update household_members set telegram_user_id = null where id = me;
  raise notice 'telegram events ok';
end $$;

-- SHR-414: the link fields are now guarded when a member is added
-- (rls-policies.test.sql), but the bot, which links members, is not held back.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
begin
  insert into household_members (household_id, display_name, telegram_user_id) values (hh, 'Linked by the bot', 555002);
  if (not exists (select 1 from household_members where telegram_user_id = 555002)) is not false then
    raise exception 'link guard FAILED: the bot could not add a linked member';
  end if;
  delete from household_members where telegram_user_id = 555002;
  raise notice 'link guard ok: the bot still adds a linked member';
end $$;

do $$
begin
  if (has_function_privilege('authenticated', 'public.record_telegram_event(bigint, text, text, text, bigint)', 'execute')
     or has_function_privilege('anon', 'public.record_telegram_event(bigint, text, text, text, bigint)', 'execute')
     or has_table_privilege('authenticated', 'public.telegram_events', 'insert')
     or has_table_privilege('anon', 'public.telegram_events', 'select')) is not false then
    raise exception 'telegram events FAILED: a signed-in member or anyone can write them, or anyone can read them';
  end if;
  raise notice 'telegram events ok: the bot writes, members read';
end $$;

-- SHR-419: a broker statement's cash is confirmed as the fund's balance at
-- the last second of the statement's day (or now, for today's), and not over
-- a balance confirmed after it. A check-in item, with no day, is not held to
-- that.
insert into accounts (id, household_id, name, type, currency, balance, balance_as_of, is_shared) values
  ('b4190000-0000-0000-0000-0000000000f1', '11111111-1111-1111-1111-111111111111', 'Statement fund A', 'broker_funds', 'USD', 1000, now() - interval '30 days', false),
  ('b4190000-0000-0000-0000-0000000000f2', '11111111-1111-1111-1111-111111111111', 'Statement fund B', 'broker_funds', 'USD', 1000, now() - interval '30 days', false),
  ('b4190000-0000-0000-0000-0000000000f3', '11111111-1111-1111-1111-111111111111', 'Statement fund C', 'broker_funds', 'USD', 1000, now() - interval '5 days', false),
  -- Stamped a few hours ahead, as the app's editor can stamp today's balance.
  ('b4190000-0000-0000-0000-0000000000f4', '11111111-1111-1111-1111-111111111111', 'Check-in fund D', 'broker_funds', 'USD', 1000, now() + interval '3 hours', false);
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  statement_day constant date := household_today() - 10;
  r jsonb;
  a record;
  v_id uuid;
begin
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, me, 'account_balances', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('account_id', 'b4190000-0000-0000-0000-0000000000f1', 'name', 'Statement fund A', 'old_balance', 1000, 'new_balance', 1500, 'as_of', statement_day),
    jsonb_build_object('account_id', 'b4190000-0000-0000-0000-0000000000f2', 'name', 'Statement fund B', 'old_balance', 1000, 'new_balance', 1200, 'as_of', household_today()),
    -- Confirmed five days ago, after the statement's day: newer than it.
    jsonb_build_object('account_id', 'b4190000-0000-0000-0000-0000000000f3', 'name', 'Statement fund C', 'old_balance', 1000, 'new_balance', 900, 'as_of', statement_day),
    jsonb_build_object('account_id', 'b4190000-0000-0000-0000-0000000000f4', 'name', 'Check-in fund D', 'old_balance', 1000, 'new_balance', 1000)
  )), 1001) returning id into v_id;
  r := apply_bot_proposal(v_id, me);
  if (jsonb_array_length(r -> 'applied') <> 3 or jsonb_array_length(r -> 'skipped') <> 1
      or r -> 'skipped' -> 0 ->> 'reason' <> 'changed' or (r -> 'skipped' -> 0 ->> 'balance')::numeric <> 1000) is not false then
    raise exception 'statement cash FAILED: applying gave %', r;
  end if;
  select balance, balance_as_of into a from accounts where id = 'b4190000-0000-0000-0000-0000000000f1';
  if (a.balance <> 1500 or a.balance_as_of <> ((statement_day + 1)::timestamp at time zone 'Asia/Dubai' - interval '1 second')
      or (a.balance_as_of at time zone 'Asia/Dubai')::date <> statement_day) is not false then
    raise exception 'statement cash FAILED: an older statement''s cash was stamped % (balance %)', a.balance_as_of, a.balance;
  end if;
  select balance, balance_as_of into a from accounts where id = 'b4190000-0000-0000-0000-0000000000f2';
  if (a.balance <> 1200 or a.balance_as_of <> now()) is not false then
    raise exception 'statement cash FAILED: today''s statement''s cash was stamped %, not now', a.balance_as_of;
  end if;
  select balance into a from accounts where id = 'b4190000-0000-0000-0000-0000000000f3';
  if (a.balance <> 1000) is not false then
    raise exception 'statement cash FAILED: an older statement overwrote a newer confirmed balance (%)', a.balance;
  end if;
  select balance_as_of into a from accounts where id = 'b4190000-0000-0000-0000-0000000000f4';
  if (a.balance_as_of <> now()) is not false then
    raise exception 'statement cash FAILED: a check-in item was held to a statement''s day (%)', r;
  end if;
  raise notice 'statement cash ok: dated the statement''s day, never over a newer balance';
end $$;

-- SHR-434: an edit that removes a refund's link or a record's split saves in
-- one write with the record (update_transaction), and a debt's new balance
-- or new loan account saves in one write with its terms (save_debt). Each
-- is one statement, so one request's transaction: a step refused after the
-- first raises, and nothing is kept. Here each call runs in a block of its
-- own, which rolls back the same way; what the checks below prove is that
-- the refusal is raised, not swallowed, and that the next try then works.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  card constant uuid := '33333333-3333-3333-3333-333333333333';
  purchase constant uuid := '4434aaaa-0000-0000-0000-000000000001';
  refund constant uuid := '4434aaaa-0000-0000-0000-000000000002';
  receipt constant uuid := '4434aaaa-0000-0000-0000-000000000003';
  food constant uuid := '4434aaaa-0000-0000-0000-0000000000c1';
  home constant uuid := '4434aaaa-0000-0000-0000-0000000000c2';
  link uuid;
  n int;
  t record;
begin
  insert into categories (id, household_id, name, kind) values (food, hh, 'One write food', 'expense'), (home, hh, 'One write home', 'expense');
  insert into transactions (id, household_id, account_id, amount, kind, category_id, merchant, occurred_at, is_shared) values
    (purchase, hh, card, -200, 'expense', food, 'Shop', '2026-09-20', true),
    (refund, hh, card, 50, 'refund', null, 'Shop', '2026-10-02', true),
    (receipt, hh, card, -100, 'expense', null, 'Shop', '2026-10-05', true);
  link := (link_refund(purchase, refund) ->> 'link_id')::uuid;
  perform split_transaction(receipt, jsonb_build_array(jsonb_build_object('category_id', food, 'amount', 60), jsonb_build_object('category_id', home, 'amount', 40)));
  set constraints all immediate;
  set constraints all deferred;

  -- A link that isn't this record's is not removed through it.
  begin
    perform update_transaction(receipt, jsonb_build_object('note', 'x'), p_unlink_id => link);
    raise exception 'one write FAILED: another record''s refund link was removed';
  exception when no_data_found then null;
  end;

  -- The refund made income, with the record's write refused: the link stays.
  begin
    perform update_transaction(refund, jsonb_build_object('kind', 'income', 'account_id', '4434aaaa-0000-0000-0000-0000000000ff'), p_unlink_id => link);
    raise exception 'one write FAILED: a refused write still reported success';
  exception when foreign_key_violation then null;
  end;
  if (not exists (select 1 from transaction_links where id = link)) is not false then
    raise exception 'one write FAILED: the refund lost its link though its record wasn''t saved';
  end if;
  -- Tried again, the link goes and the record is written, together.
  perform update_transaction(refund, jsonb_build_object('kind', 'income', 'category_id', home, 'note', 'Not a refund'), p_unlink_id => link);
  set constraints all immediate;
  set constraints all deferred;
  select kind, category_id, note into t from transactions where id = refund;
  if (exists (select 1 from transaction_links where id = link) or t.kind <> 'income' or t.category_id <> home or t.note <> 'Not a refund') is not false then
    raise exception 'one write FAILED: unlinking and writing the refund gave %', t;
  end if;

  -- One category again, with the record's write refused: the split stays.
  begin
    perform update_transaction(receipt, jsonb_build_object('category_id', food, 'covers_months', 99), p_unsplit => true);
    raise exception 'one write FAILED: a refused write still reported success';
  exception when check_violation then null;
  end;
  select count(*) into n from transaction_splits where transaction_id = receipt;
  if (n <> 2 or not (select is_split from transactions where id = receipt)) is not false then
    raise exception 'one write FAILED: the record lost its split though it wasn''t saved (% lines)', n;
  end if;
  perform update_transaction(receipt, jsonb_build_object('category_id', food, 'merchant', 'Market'), p_unsplit => true);
  set constraints all immediate;
  set constraints all deferred;
  select is_split, category_id, merchant into t from transactions where id = receipt;
  if (t.is_split or t.category_id <> food or t.merchant <> 'Market' or exists (select 1 from transaction_splits where transaction_id = receipt)) is not false then
    raise exception 'one write FAILED: unsplitting and writing the record gave %', t;
  end if;

  -- A field it doesn't write is refused before anything is changed, and a
  -- record that isn't there (deleted, or another household's) is not found.
  begin
    perform update_transaction(receipt, jsonb_build_object('is_split', true));
    raise exception 'one write FAILED: a field outside the editor''s was written';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform update_transaction('4434aaaa-0000-0000-0000-0000000000ee', jsonb_build_object('note', 'x'));
    raise exception 'one write FAILED: a missing record was reported saved';
  exception when no_data_found then null;
  end;
  -- A key the record has, left out, is left as it is.
  perform update_transaction(receipt, jsonb_build_object('note', 'Kept'));
  if ((select merchant from transactions where id = receipt) is distinct from 'Market') is not false then
    raise exception 'one write FAILED: a field left out was changed';
  end if;
  if (has_function_privilege('anon', 'public.update_transaction(uuid, jsonb, uuid, boolean)', 'execute')
      or not has_function_privilege('authenticated', 'public.update_transaction(uuid, jsonb, uuid, boolean)', 'execute')) is not false then
    raise exception 'one write FAILED: update_transaction is callable by anyone, or not by a member';
  end if;
  raise notice 'one write ok: a refund''s link and a record''s split go only with the record';
end $$;

do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  loan constant uuid := '4434bbbb-0000-0000-0000-000000000001';
  debt constant uuid := '4434bbbb-0000-0000-0000-000000000002';
  terms jsonb := jsonb_build_object('household_id', hh, 'name', 'Car loan', 'note', '', 'balance', 36000, 'original_amount', null,
    'apr_pct', 3.9, 'minimum_payment', 2000, 'is_shared', true, 'owner_member_id', null, 'account_id', loan, 'payment_category_id', null);
  d record;
  a record;
  ok boolean;
  n int;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values (loan, hh, 'Car loan', 'loan', 40000, true);
  insert into debts (id, household_id, name, balance, apr_pct, minimum_payment, account_id) values (debt, hh, 'Car loan', 40000, 3.5, 2193, loan);

  -- A new balance with terms that are refused: neither is saved.
  begin
    perform save_debt(debt, terms || jsonb_build_object('apr_pct', 150), p_balance => 36000, p_opened_balance => 40000);
    raise exception 'one write FAILED: refused terms still reported success';
  exception when check_violation then null;
  end;
  select balance into a from accounts where id = loan;
  select apr_pct into d from debts where id = debt;
  if (a.balance <> 40000 or d.apr_pct <> 3.5) is not false then
    raise exception 'one write FAILED: refused terms left the balance at % and the rate at %', a.balance, d.apr_pct;
  end if;
  -- Tried again from the same drawer, over the same balance, both are saved.
  ok := save_debt(debt, terms, p_balance => 36000, p_opened_balance => 40000);
  select balance, balance_as_of into a from accounts where id = loan;
  select apr_pct, minimum_payment, balance into d from debts where id = debt;
  if (not ok or a.balance <> 36000 or a.balance_as_of <> now() or d.apr_pct <> 3.9 or d.minimum_payment <> 2000 or d.balance <> 36000) is not false then
    raise exception 'one write FAILED: saving again gave account % and debt %', a, d;
  end if;
  -- A balance changed since the drawer opened: nothing is written, and it says so.
  ok := save_debt(debt, terms || jsonb_build_object('apr_pct', 4.5, 'balance', 30000), p_balance => 30000, p_opened_balance => 40000);
  select balance into a from accounts where id = loan;
  select apr_pct into d from debts where id = debt;
  if (ok or a.balance <> 36000 or d.apr_pct <> 3.9) is not false then
    raise exception 'one write FAILED: a balance changed elsewhere was written over (%, %, %)', ok, a.balance, d.apr_pct;
  end if;

  -- A new debt makes its loan account from its own name, balance and owner;
  -- refused terms leave no account behind.
  begin
    perform save_debt(null, terms || jsonb_build_object('name', 'Card plan', 'balance', 5000, 'account_id', null, 'minimum_payment', -1, 'is_shared', false, 'owner_member_id', me), p_new_account => true);
    raise exception 'one write FAILED: refused terms still reported success';
  exception when check_violation then null;
  end;
  if (exists (select 1 from accounts where name = 'Card plan')) is not false then
    raise exception 'one write FAILED: a refused new debt left its loan account';
  end if;
  ok := save_debt(null, terms || jsonb_build_object('name', 'Card plan', 'balance', 5000, 'account_id', null, 'is_shared', false, 'owner_member_id', me), p_new_account => true);
  select a2.id, a2.type, a2.currency, a2.balance, a2.is_shared, a2.owner_member_id, a2.household_id into a from accounts a2 where a2.name = 'Card plan';
  select d2.account_id, d2.balance into d from debts d2 where d2.name = 'Card plan';
  if (not ok or a.type <> 'loan' or a.currency <> 'AED' or a.balance <> 5000 or a.is_shared or a.owner_member_id <> me or a.household_id <> hh or d.account_id <> a.id or d.balance <> 5000) is not false then
    raise exception 'one write FAILED: a new debt''s loan account was % and the debt %', a, d;
  end if;

  begin
    perform save_debt(debt, terms || jsonb_build_object('custom_rank', 1));
    raise exception 'one write FAILED: a field outside the editor''s was written';
  exception when invalid_parameter_value then null;
  end;
  -- Every field is sent: one left out would be cleared, not kept.
  begin
    perform save_debt(debt, terms - 'note');
    raise exception 'one write FAILED: a debt missing a field was saved';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform save_debt('4434bbbb-0000-0000-0000-0000000000ee', terms);
    raise exception 'one write FAILED: a missing debt was reported saved';
  exception when no_data_found then null;
  end;
  if (has_function_privilege('anon', 'public.save_debt(uuid, jsonb, boolean, numeric, numeric, uuid)', 'execute')
      or not has_function_privilege('authenticated', 'public.save_debt(uuid, jsonb, boolean, numeric, numeric, uuid)', 'execute')) is not false then
    raise exception 'one write FAILED: save_debt is callable by anyone, or not by a member';
  end if;
  raise notice 'one write ok: a debt''s balance, its new account and its terms are saved together';
end $$;

-- SHR-457: a new debt is named when its drawer opens (p_new_debt_id), so a
-- save sent again after a lost answer finds the first and writes the form as
-- it now stands onto it. Each pair of calls below is that: the first answer
-- is dropped.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  me constant uuid := '22222222-2222-2222-2222-222222222222';
  loan constant uuid := '4457bbbb-0000-0000-0000-000000000001';
  first constant uuid := '4457bbbb-0000-0000-0000-000000000002';
  linked constant uuid := '4457bbbb-0000-0000-0000-000000000003';
  other constant uuid := '4457bbbb-0000-0000-0000-000000000004';
  terms jsonb := jsonb_build_object('household_id', hh, 'name', 'Lost loan', 'note', '', 'balance', 5000, 'original_amount', null,
    'apr_pct', 4, 'minimum_payment', 100, 'is_shared', true, 'owner_member_id', null, 'account_id', null, 'payment_category_id', null);
  debts_before int;
  accounts_before int;
  d record;
  a record;
  ok boolean;
begin
  insert into accounts (id, household_id, name, type, balance, is_shared) values (loan, hh, 'Old loan', 'loan', 40000, true);
  select count(*) into debts_before from debts;
  select count(*) into accounts_before from accounts;

  perform save_debt(null, terms, p_new_account => true, p_new_debt_id => first);
  ok := save_debt(null, terms || jsonb_build_object('name', 'Lost loan, renamed', 'balance', 4500, 'is_shared', false, 'owner_member_id', me), p_new_account => true, p_new_debt_id => first);
  select * into d from debts where id = first;
  select * into a from accounts where id = d.account_id;
  if (not ok or (select count(*) from debts) <> debts_before + 1 or (select count(*) from accounts) <> accounts_before + 1
      or d.name <> 'Lost loan, renamed' or d.balance <> 4500 or a.name <> 'Lost loan, renamed' or a.type <> 'loan' or a.balance <> 4500
      or a.is_shared or a.owner_member_id <> me) is not false then
    raise exception 'named debt FAILED: saved again, the debt was % and its account %', d, a;
  end if;

  -- Linked to another account on the second try: the loan account the first
  -- try made goes, or net worth would count the loan twice.
  ok := save_debt(null, terms || jsonb_build_object('account_id', loan), p_new_debt_id => first);
  if (not ok or (select account_id from debts where id = first) <> loan or (select count(*) from accounts) <> accounts_before
      or (select balance from accounts where id = loan) <> 40000) is not false then
    raise exception 'named debt FAILED: linking another account on the second try left the first one, or changed the other';
  end if;
  -- And back again: the account it was linked to is not its own, so it stays.
  ok := save_debt(null, terms, p_new_account => true, p_new_debt_id => first);
  if (not ok or (select account_id from debts where id = first) = loan or (select count(*) from accounts) <> accounts_before + 1
      or not exists (select 1 from accounts where id = loan and name = 'Old loan')) is not false then
    raise exception 'named debt FAILED: going back to a new loan account touched the linked one';
  end if;
  -- Its own account chosen from the list, once the page has read it: kept.
  ok := save_debt(null, terms || jsonb_build_object('account_id', (select account_id from debts where id = first)), p_new_debt_id => first);
  if (not ok or (select account_id from debts where id = first) is null or (select count(*) from accounts) <> accounts_before + 1) is not false then
    raise exception 'named debt FAILED: choosing the account it made removed it';
  end if;

  -- A new balance typed for a linked account: the second try finds its own
  -- first write there, which is not a change made elsewhere.
  perform save_debt(null, terms || jsonb_build_object('account_id', loan, 'balance', 39000), p_balance => 39000, p_opened_balance => 40000, p_new_debt_id => linked);
  ok := save_debt(null, terms || jsonb_build_object('account_id', loan, 'balance', 39000), p_balance => 39000, p_opened_balance => 40000, p_new_debt_id => linked);
  if (not ok or (select balance from accounts where id = loan) <> 39000 or (select count(*) from debts where account_id = loan) <> 1) is not false then
    raise exception 'named debt FAILED: a linked balance saved again was refused';
  end if;

  -- An edit's typed balance, saved again the same way.
  perform save_debt(linked, terms || jsonb_build_object('account_id', loan, 'balance', 38000), p_balance => 38000, p_opened_balance => 39000);
  ok := save_debt(linked, terms || jsonb_build_object('account_id', loan, 'balance', 38000), p_balance => 38000, p_opened_balance => 39000);
  if (not ok or (select balance from accounts where id = loan) <> 38000) is not false then
    raise exception 'named debt FAILED: an edited balance saved again was refused';
  end if;

  -- The same debt entered as a new one is another debt.
  perform save_debt(null, terms, p_new_account => true, p_new_debt_id => other);
  if ((select count(*) from debts) <> debts_before + 3 or (select count(distinct account_id) from debts where id in (first, linked, other)) <> 3) is not false then
    raise exception 'named debt FAILED: a second debt with the same details was not added';
  end if;
  raise notice 'named debt ok: a new debt saved again is one debt with one loan account';
end $$;

-- SHR-420: a holding's trades and dividends are in its currency, so once it
-- has any, the currency can't change: a change would re-read every past sale
-- and receipt in another currency. Other edits, and resending the same
-- currency, still save; a holding with no history can still be corrected.
do $$
declare c text;
begin
  insert into holdings (id, household_id, owner_member_id, is_shared, name, asset_class, currency, quantity, avg_price, value_aed, funds_account_id) values
    ('42000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'C1 sold', 'us_equity', 'USD', 10, 100, 0, 'd1a00000-0000-0000-0000-000000000001'),
    ('42000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'C1 paid', 'us_equity', 'USD', 10, 100, 0, null),
    ('42000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', false, 'C1 new', 'us_equity', 'USD', 10, 100, 0, null);
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, source)
  values ('11111111-1111-1111-1111-111111111111', '42000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'opening', '2026-10-01', 10, 100, 'opening');
  insert into holding_trades (household_id, holding_id, member_id, kind, trade_date, units, price, funds_account_id, source)
  values ('11111111-1111-1111-1111-111111111111', '42000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'sell', '2026-10-02', 1, 120, 'd1a00000-0000-0000-0000-000000000001', 'app');
  insert into holding_dividends (household_id, holding_id, ex_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, source)
  values ('11111111-1111-1111-1111-111111111111', '42000000-0000-0000-0000-000000000002', '2026-10-10', 'USD', 10, 'trades', 0.5, 30,
    5, 1.5, 0, 3.5, 'earned', 'feed');

  begin
    update holdings set currency = 'INR' where id = '42000000-0000-0000-0000-000000000001';
    raise exception 'SHR-420 FAILED: a sold holding''s currency changed';
  exception when check_violation then null;
  end;
  begin
    update holdings set currency = 'AED' where id = '42000000-0000-0000-0000-000000000002';
    raise exception 'SHR-420 FAILED: the currency of a holding with a dividend changed';
  exception when check_violation then null;
  end;
  update holdings set name = 'C1 sold, renamed', currency = 'USD' where id = '42000000-0000-0000-0000-000000000001';
  select currency into c from holdings where id = '42000000-0000-0000-0000-000000000001';
  if (c <> 'USD') is not false then raise exception 'SHR-420 FAILED: a sold holding is in %', c; end if;
  update holdings set currency = 'INR' where id = '42000000-0000-0000-0000-000000000003';
  select currency into c from holdings where id = '42000000-0000-0000-0000-000000000003';
  if (c <> 'INR') is not false then raise exception 'SHR-420 FAILED: a holding with no history could not be corrected (%)', c; end if;
  raise notice 'SHR-420 ok: a holding''s currency is fixed once it has trades or dividends';
end $$;

-- SHR-448: a bot trade, a first buy, a statement's trade and an undo are each
-- saved against the fund confirmations their question showed. A balance
-- confirmed between the question and the yes makes it stale: nothing is saved,
-- and asked again it saves as then shown.
do $$
declare
  hh constant uuid := '11111111-1111-1111-1111-111111111111';
  m constant uuid := '22222222-2222-2222-2222-222222222222';
  f constant uuid := '44800000-0000-0000-0000-0000000000f1';
  stock constant jsonb := jsonb_build_object('owner_member_id', m, 'name', 'CONFCO', 'asset_class', 'us_equity', 'currency', 'USD',
    'price_symbol', 'CONFCO', 'price_provider', 'twelvedata', 'sector', null, 'funds_account_id', f);
  p jsonb; r jsonb; q uuid; h uuid; buy uuid; v int;
begin
  insert into accounts (id, household_id, name, type, currency, balance, is_shared) values (f, hh, 'Confirmed mid-question', 'broker_funds', 'USD', 1000, false);

  -- A first buy, on a fund nobody had confirmed.
  p := preview_new_holding_trade(stock, '2026-10-03', 1, 100, 0, p_member_id => m);
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade', jsonb_build_object(
    'new_holding', stock, 'kind', 'buy', 'trade_date', '2026-10-03', 'units', 1, 'price', 100, 'fees', 0, 'confirmations', p -> 'confirmations'), 1) returning id into q;
  update accounts set balance_as_of = '2026-10-04 09:00+04' where id = f;
  r := apply_bot_proposal(q, m);
  if (not (r ->> 'outcome' = 'stale' and r ->> 'error' = 'fund_confirmed_since' and not exists (select 1 from holdings where name = 'CONFCO')
     and (select balance from accounts where id = f) = 1000 and (select status from bot_proposals where id = q) = 'expired')) is not false then
    raise exception 'SHR-448 FAILED: a first buy with its fund confirmed since gave %', r;
  end if;
  p := preview_new_holding_trade(stock, '2026-10-03', 1, 100, 0, p_member_id => m);
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade', jsonb_build_object(
    'new_holding', stock, 'kind', 'buy', 'trade_date', '2026-10-03', 'units', 1, 'price', 100, 'fees', 0, 'confirmations', p -> 'confirmations'), 1) returning id into q;
  r := apply_bot_proposal(q, m);
  select id into h from holdings where name = 'CONFCO';
  -- Dated before the confirmation, it does not move the fund.
  if (not (r ->> 'outcome' = 'applied' and h is not null and (select balance from accounts where id = f) = 1000)) is not false then
    raise exception 'SHR-448 FAILED: the first buy asked again gave %', r;
  end if;

  -- A trade on a holding, here a statement's: shown moving the fund.
  p := preview_trade(h, 'buy', '2026-10-05', 1, 100, 0, p_member_id => m);
  if (not ((p ->> 'funds_moves')::boolean)) is not false then raise exception 'SHR-448 FAILED: the buy was not shown moving its fund: %', p; end if;
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade', jsonb_build_object(
    'holding_id', h, 'kind', 'buy', 'trade_date', '2026-10-05', 'units', 1, 'price', 100, 'fees', 0, 'source', 'statement',
    'expected_version', p -> 'trades_version', 'confirmations', p -> 'confirmations'), 1) returning id into q;
  update accounts set balance_as_of = '2026-10-06 09:00+04' where id = f;
  r := apply_bot_proposal(q, m);
  if (not (r ->> 'outcome' = 'stale' and r ->> 'error' = 'fund_confirmed_since' and (select quantity from holdings where id = h) = 1
     and (select status from bot_proposals where id = q) = 'expired')) is not false then
    raise exception 'SHR-448 FAILED: a trade with its fund confirmed since gave %', r;
  end if;
  p := preview_trade(h, 'buy', '2026-10-05', 1, 100, 0, p_member_id => m);
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade', jsonb_build_object(
    'holding_id', h, 'kind', 'buy', 'trade_date', '2026-10-05', 'units', 1, 'price', 100, 'fees', 0, 'source', 'statement',
    'expected_version', p -> 'trades_version', 'confirmations', p -> 'confirmations'), 1) returning id into q;
  r := apply_bot_proposal(q, m);
  select id into buy from holding_trades where proposal_id = q;
  if (not (r ->> 'outcome' = 'applied' and buy is not null and (select balance from accounts where id = f) = 1000)) is not false then
    raise exception 'SHR-448 FAILED: the trade asked again gave %', r;
  end if;

  -- Its undo.
  p := preview_delete_trade(buy, m);
  select trades_version into v from holdings where id = h;
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade_undo', jsonb_build_object(
    'trade_id', buy, 'expected_version', v, 'confirmations', p -> 'confirmations'), 1) returning id into q;
  update accounts set balance_as_of = '2026-10-07 09:00+04' where id = f;
  r := apply_bot_proposal(q, m);
  if (not (r ->> 'outcome' = 'stale' and r ->> 'error' = 'fund_confirmed_since' and exists (select 1 from holding_trades where id = buy))) is not false then
    raise exception 'SHR-448 FAILED: an undo with its fund confirmed since gave %', r;
  end if;
  p := preview_delete_trade(buy, m);
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade_undo', jsonb_build_object(
    'trade_id', buy, 'expected_version', v, 'confirmations', p -> 'confirmations'), 1) returning id into q;
  r := apply_bot_proposal(q, m);
  if (not (r ->> 'outcome' = 'applied' and not exists (select 1 from holding_trades where id = buy))) is not false then
    raise exception 'SHR-448 FAILED: the undo asked again gave %', r;
  end if;

  -- A question asked before confirmations were kept with it still saves.
  select trades_version into v from holdings where id = h;
  insert into bot_proposals (household_id, member_id, kind, payload, chat_id) values (hh, m, 'trade', jsonb_build_object(
    'holding_id', h, 'kind', 'buy', 'trade_date', '2026-10-05', 'units', 1, 'price', 100, 'fees', 0, 'expected_version', v), 1) returning id into q;
  update accounts set balance_as_of = '2026-10-08 09:00+04' where id = f;
  r := apply_bot_proposal(q, m);
  if (not (r ->> 'outcome' = 'applied')) is not false then raise exception 'SHR-448 FAILED: a question without confirmations gave %', r; end if;
  raise notice 'SHR-448 ok: a bot trade, first buy or undo is stale when its fund was confirmed since the question';
end $$;

-- A bank message from a phone: one Inbox entry, once, whichever phone sent it.
select set_config('rokda.balance_member', '', true), set_config('rokda.balance_source', '', true), set_config('request.jwt.claim.sub', '', true);
insert into households (id, name) values ('cd000000-0000-0000-0000-000000000001', 'Capture'), ('cd000000-0000-0000-0000-000000000002', 'Elsewhere');
insert into household_members (id, household_id, display_name, role) values ('ce000000-0000-0000-0000-000000000001', 'cd000000-0000-0000-0000-000000000001', 'A', 'member');
insert into accounts (id, household_id, name, type, currency, balance) values
  ('cf000000-0000-0000-0000-000000000001', 'cd000000-0000-0000-0000-000000000001', 'Card', 'credit_card', 'AED', 0),
  ('cf000000-0000-0000-0000-000000000002', 'cd000000-0000-0000-0000-000000000002', 'Theirs', 'credit_card', 'AED', 0);
insert into capture_phones (id, household_id, member_id, name, key_digest) values
  ('c0000000-0000-0000-0000-000000000001', 'cd000000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'One', 'd1'),
  ('c0000000-0000-0000-0000-000000000002', 'cd000000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'Two', 'd2');
do $$
declare
  one constant uuid := 'c0000000-0000-0000-0000-000000000001';
  two constant uuid := 'c0000000-0000-0000-0000-000000000002';
  at constant timestamptz := now() - interval '1 hour';
  entry constant jsonb := '{"raw_text": "Purchase", "kind": "expense", "amount": 12.5, "currency": "AED", "merchant": "Shop", "date": "2026-12-26", "confidence": 0.95, "account_id": "cf000000-0000-0000-0000-000000000001", "category_id": null}';
  r intake; n int; got text;
begin
  got := record_captured_sms(one, 'a', at, 'kept', entry);
  select * into r from intake where household_id = 'cd000000-0000-0000-0000-000000000001';
  if (not (got = 'kept' and r.source = 'sms' and r.status = 'pending' and r.parsed_amount = 12.5 and r.parsed_date = '2026-12-26' and not r.date_guessed
      and r.member_id = 'ce000000-0000-0000-0000-000000000001' and r.parsed_account_id = 'cf000000-0000-0000-0000-000000000001')) is not false then
    raise exception 'sms capture FAILED: % saved as %', got, r;
  end if;

  got := concat_ws(',', record_captured_sms(one, 'a', at, 'kept', entry), record_captured_sms(two, 'a', at + interval '9 minutes', 'kept', entry), record_captured_sms(one, 'a', at + interval '11 minutes', 'kept', entry));
  select count(*) into n from intake where household_id = 'cd000000-0000-0000-0000-000000000001';
  if (got <> 'repeat,repeat,kept' or n <> 2) is not false then raise exception 'sms capture FAILED: sent again gave % and % entries', got, n; end if;

  if ((select last_message_at is null or kept <> 0 from capture_phones where id = two)) is not false then raise exception 'sms capture FAILED: a phone that sent only a repeat reads as silent, or as having kept one'; end if;

  got := record_captured_sms(one, 'b', at, 'code', null);
  select count(*) into n from intake where household_id = 'cd000000-0000-0000-0000-000000000001';
  if (got <> 'code' or n <> 2) is not false then raise exception 'sms capture FAILED: a code gave % and % entries', got, n; end if;
  if ((select (kept, left_out) <> (2, 1) or last_message_at is null from capture_phones where id = one)) is not false then raise exception 'sms capture FAILED: the phone''s counts are wrong'; end if;

  begin
    perform record_captured_sms(one, 'c', at, 'kept', entry || '{"account_id": "cf000000-0000-0000-0000-000000000002"}');
    raise exception 'sms capture FAILED: an entry took another household''s account';
  exception when foreign_key_violation then null;
  end;
  if (exists (select 1 from capture_receipts where digest = 'c')) is not false then raise exception 'sms capture FAILED: a refused message left a receipt, so it would never be taken'; end if;

  insert into capture_receipts (phone_id, household_id, digest, result, received_at) select two, 'cd000000-0000-0000-0000-000000000001', 'x' || g, 'other', at from generate_series(1, 200) g;
  got := concat_ws(',', record_captured_sms(two, 'd', at, 'kept', entry), record_captured_sms('c0000000-0000-0000-0000-000000000009', 'd', at, 'kept', entry));
  if (got <> 'too_many,no_phone') is not false then raise exception 'sms capture FAILED: a full day, then no phone, gave %', got; end if;

  delete from capture_phones where id = one;
  select count(*) into n from intake where household_id = 'cd000000-0000-0000-0000-000000000001';
  if (n <> 2) is not false then raise exception 'sms capture FAILED: removing a phone took its entries, leaving %', n; end if;
  raise notice 'sms capture ok: one entry a message, once, across phones; codes counted only; a full day stops';
end $$;

-- Net worth by night: the app's own sum, once a day, and only when all of it
-- is known.
insert into households (id, name, inr_per_aed) values ('da000000-0000-0000-0000-000000000001', 'Nights', 25), ('da000000-0000-0000-0000-000000000002', 'Half entered', 25), ('da000000-0000-0000-0000-000000000003', 'No accounts', 25);
insert into accounts (household_id, name, type, currency, balance, balance_as_of) values
  ('da000000-0000-0000-0000-000000000001', 'Bank', 'checking', 'AED', 1000, now()),
  ('da000000-0000-0000-0000-000000000001', 'Rupees', 'savings', 'INR', 2500, now()),
  ('da000000-0000-0000-0000-000000000001', 'Card', 'credit_card', 'AED', 300, now()),
  ('da000000-0000-0000-0000-000000000001', 'Card in credit', 'credit_card', 'AED', -50, now()),
  ('da000000-0000-0000-0000-000000000001', 'Loan', 'loan', 'AED', 400, now()),
  ('da000000-0000-0000-0000-000000000002', 'Bank', 'checking', 'AED', 1000, now()),
  ('da000000-0000-0000-0000-000000000002', 'Cash', 'cash', 'AED', 0, null);
insert into accounts (household_id, name, type, currency, balance, archived_at) values ('da000000-0000-0000-0000-000000000001', 'Closed, never entered', 'checking', 'AED', 77, now());
insert into accounts (household_id, name, type, currency, principal, interest_rate_pct, compounding, opened_date, maturity_date) values ('da000000-0000-0000-0000-000000000001', 'Deposit', 'fd', 'AED', 500, 0, 'simple', '2026-01-01', '2030-01-01');
insert into holdings (household_id, name, asset_class, value_aed, priced_at) values ('da000000-0000-0000-0000-000000000001', 'Fund', 'us_equity', 2000, now());
do $$
declare
  one constant uuid := 'da000000-0000-0000-0000-000000000001';
  r net_worth_days; n int;
begin
  perform private.record_net_worth_days();
  select * into r from net_worth_days where household_id = one;
  -- 1000 + 2500/25 + 500 + 2000, less 300 - 50 + 400.
  if (r.assets <> 3600 or r.liabilities <> 650 or r.day <> household_today()) is not false then raise exception 'net worth night FAILED: recorded %', r; end if;
  if ((r.parts #>> '{accounts,checking}')::numeric <> 1000 or (r.parts #>> '{holdings,us_equity}')::numeric <> 2000) is not false then raise exception 'net worth night FAILED: made of %', r.parts; end if;
  select count(*) into n from net_worth_days where household_id <> one and household_id::text like 'da%';
  if (n <> 0) is not false then raise exception 'net worth night FAILED: % recorded with a balance never entered, or nothing at all', n; end if;

  update accounts set balance = 1500 where household_id = one and name = 'Bank';
  perform private.record_net_worth_days();
  select count(*) into n from net_worth_days where household_id = one and assets = 4100;
  if (n <> 1) is not false then raise exception 'net worth night FAILED: a second run the same day left % right rows', n; end if;

  delete from net_worth_days where household_id = one;
  insert into holdings (household_id, name, asset_class) values (one, 'Not priced yet', 'us_equity');
  perform private.record_net_worth_days();
  if (exists (select 1 from net_worth_days where household_id = one)) is not false then raise exception 'net worth night FAILED: recorded with a holding never priced'; end if;

  select count(*) into n from schedule_all_jobs('https://test-ref.supabase.co') j where j.jobname = 'nightly-net-worth' and j.schedule = '50 19 * * *';
  if (n <> 1) is not false then raise exception 'net worth night FAILED: a rebuilt project would not schedule it'; end if;
  raise notice 'net worth night ok: the app''s own sum, once a day, and only when all of it is known';
end $$;

-- Live updates: a change announces the name of its table on the household's
-- private channel, once for each transaction, and never what changed. One DO
-- block is one statement here, so the setting that remembers what has been
-- said is cleared between cases, as a new transaction would.
do $$
declare
  one constant uuid := 'da000000-0000-0000-0000-000000000001';
  acc uuid; h uuid; n int; m realtime.messages;
begin
  select id into acc from accounts where household_id = one and name = 'Bank';
  select id into h from holdings where household_id = one and name = 'Fund';
  delete from realtime.messages;
  perform set_config('rokda.announced', '', true);
  insert into transactions (household_id, account_id, amount, merchant, occurred_at)
  select one, acc, -10 - g, 'Private shop', '2026-12-01' from generate_series(1, 3) g;
  select count(*) into n from realtime.messages where payload ->> 'table' = 'transactions';
  if (n <> 1) is not false then raise exception 'live updates FAILED: three records announced % times', n; end if;
  select * into m from realtime.messages where payload ->> 'table' = 'transactions';
  if (m.payload is distinct from '{"table": "transactions"}'::jsonb or m.topic is distinct from 'household:' || one or m.event is distinct from 'changed' or m.private is not true) is not false then
    raise exception 'live updates FAILED: announced %', m;
  end if;
  if (exists (select 1 from realtime.messages where payload::text like '%shop%')) is not false then raise exception 'live updates FAILED: a record travelled in the announcement'; end if;

  -- Another table is announced too; a write that changes nothing is not.
  delete from realtime.messages;
  perform set_config('rokda.announced', '', true);
  update recurring set name = name where household_id = one;
  update categories set name = name where household_id = one;
  if (exists (select 1 from realtime.messages)) is not false then raise exception 'live updates FAILED: a write that changed nothing was announced'; end if;
  insert into holding_value_history (holding_id, as_of, value_aed) values (h, '2026-11-01', 5);
  delete from transactions where household_id = one and merchant = 'Private shop';
  update households set name = 'Renamed' where id = one;
  select count(*) into n from realtime.messages where topic = 'household:' || one and payload ->> 'table' in ('holding_value_history', 'transactions', 'households');
  if (n <> 3) is not false then raise exception 'live updates FAILED: % of 3 changes announced', n; end if;
  raise notice 'live updates ok: the table''s name, once for each transaction, to the household';
end $$;

-- An announcement that cannot be sent never stops the save.
alter function realtime.send(jsonb, text, text, boolean) rename to send_away;
do $$
declare one constant uuid := 'da000000-0000-0000-0000-000000000001';
begin
  perform set_config('rokda.announced', '', true);
  set local client_min_messages = error;
  update accounts set balance = 1234 where household_id = one and name = 'Bank';
  if ((select balance from accounts where household_id = one and name = 'Bank') <> 1234) is not false then raise exception 'live updates FAILED: a save was lost with its announcement'; end if;
end $$;
alter function realtime.send_away(jsonb, text, text, boolean) rename to send;

rollback;
