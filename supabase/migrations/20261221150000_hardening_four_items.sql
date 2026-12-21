-- SHR-425: four small hardening items from the December review.
--
-- 1. Dividend events and splits are public market data, but their symbols come
--    from the household's holdings: a member reads only the shares their
--    household holds, as dividend_feed_status() already answers.
-- 2. The trade functions and the dividend functions' caller check find the
--    record, check the caller's household before locking anything, and answer
--    another household's record exactly as a missing one, so an id's
--    existence is not revealed.
-- 3. create_household needs the second sign-in step, like every membership
--    check.

drop policy "members can read dividend events" on dividend_events;
create policy "members read their shares' dividend events" on dividend_events
  for select to authenticated using (exists (
    select 1 from public.holdings h
    where h.price_symbol = dividend_events.symbol and private.is_household_member(h.household_id)));

drop policy "members can read splits" on dividend_splits;
create policy "members read their shares' splits" on dividend_splits
  for select to authenticated using (exists (
    select 1 from public.holdings h
    where h.price_symbol = dividend_splits.symbol and private.is_household_member(h.household_id)));

create or replace function private.dividend_caller(p_dividend_id uuid, p_change jsonb, p_member_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_member uuid;
begin
  if p_change ->> 'action' = 'add' then
    if p_dividend_id is not null then
      return jsonb_build_object('error', 'bad_input');
    end if;
    begin
      select h.household_id into v_household from public.holdings h where h.id = (p_change ->> 'holding_id')::uuid;
    exception when others then
      return jsonb_build_object('error', 'bad_input');
    end;
    if v_household is null then
      return jsonb_build_object('error', 'holding_not_found');
    end if;
  else
    select d.household_id into v_household from public.holding_dividends d where d.id = p_dividend_id;
    if v_household is null then
      return jsonb_build_object('error', 'dividend_not_found');
    end if;
  end if;
  v_member := private.trade_caller(v_household, p_member_id);
  if v_member is null then
    return jsonb_build_object('error',
      case when p_change ->> 'action' = 'add' then 'holding_not_found' else 'dividend_not_found' end);
  end if;
  if auth.uid() is not null and (p_change ? 'evidence' or p_change ? 'import_ref') then
    return jsonb_build_object('error', 'bad_input');
  end if;
  return jsonb_build_object('member', v_member, 'source', case when auth.uid() is not null then 'app' else 'bot' end);
end;
$$;

create or replace function public.preview_trade(
  p_holding_id uuid, p_kind text, p_trade_date date, p_units numeric, p_price numeric,
  p_fees numeric default 0, p_tax_withheld numeric default 0, p_traded_at timestamptz default null,
  p_funds_account_id uuid default null, p_replace_trade_id uuid default null, p_member_id uuid default null,
  p_new_trade_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_holding public.holdings%rowtype;
begin
  select * into v_holding from public.holdings where id = p_holding_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  if private.trade_caller(v_holding.household_id, p_member_id) is null then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  -- Checked again after a save whose answer was lost: it went through.
  if p_new_trade_id is not null and exists (
    select 1 from public.holding_trades t where t.id = p_new_trade_id and t.holding_id = v_holding.id
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_recorded', 'trade_id', p_new_trade_id);
  end if;
  return private.trade_effect(v_holding, p_kind, p_trade_date, p_units, p_price, p_fees, p_tax_withheld,
    p_traded_at, p_funds_account_id, p_replace_trade_id);
end;
$$;

create or replace function public.record_trade(
  p_holding_id uuid, p_kind text, p_trade_date date, p_units numeric, p_price numeric,
  p_fees numeric default 0, p_tax_withheld numeric default 0, p_traded_at timestamptz default null,
  p_funds_account_id uuid default null, p_source text default 'app', p_proposal_id uuid default null,
  p_member_id uuid default null, p_expected_version integer default null, p_tax_to_confirm boolean default false,
  p_note text default null, p_expected_confirmations jsonb default null, p_new_trade_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_holding public.holdings%rowtype;
  v_member uuid;
  v_existing uuid;
  v_effect jsonb;
  v_trade uuid;
begin
  -- The caller is checked before the holding is locked, and another
  -- household's holding reads as missing (SHR-425).
  select * into v_holding from public.holdings where id = p_holding_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  v_member := private.trade_caller(v_holding.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  -- Locked for the whole save, so two trades on one holding replay in turn.
  select * into v_holding from public.holdings where id = p_holding_id for update;
  -- A member's own call is an app trade. Only the bot (the service role)
  -- records a trade as the bot's or a statement's, or ties it to a bot
  -- proposal: a member passing either would make a trade look confirmed in
  -- Telegram when it was not, or use up another proposal's one trade.
  if auth.uid() is not null and (p_source is distinct from 'app' or p_proposal_id is not null) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  if p_source is null or p_source not in ('bot', 'app', 'statement') or p_kind = 'opening'
     or (coalesce(p_tax_to_confirm, false) and p_kind <> 'sell') then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;
  if p_proposal_id is not null then
    select id into v_existing from public.holding_trades where proposal_id = p_proposal_id;
    if found then
      return jsonb_build_object('ok', false, 'error', 'already_recorded', 'trade_id', v_existing);
    end if;
  end if;
  -- The same for an app trade sent again after its answer was lost: before
  -- the version, which the first save moved on.
  if p_new_trade_id is not null and exists (
    select 1 from public.holding_trades t where t.id = p_new_trade_id and t.holding_id = v_holding.id
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_recorded', 'trade_id', p_new_trade_id);
  end if;
  if p_expected_version is not null and p_expected_version <> v_holding.trades_version then
    return jsonb_build_object('ok', false, 'error', 'stale', 'trades_version', v_holding.trades_version);
  end if;

  perform private.lock_funds(array[coalesce(p_funds_account_id, v_holding.funds_account_id)]);
  v_effect := private.trade_effect(v_holding, p_kind, p_trade_date, p_units, p_price, p_fees, p_tax_withheld,
    p_traded_at, p_funds_account_id, null);
  if not (v_effect ->> 'ok')::boolean then
    return v_effect;
  end if;
  if not private.confirmations_unchanged(v_effect -> 'confirmations', p_expected_confirmations) then
    return jsonb_build_object('ok', false, 'error', 'fund_confirmed_since');
  end if;

  insert into public.holding_trades (
    id, household_id, holding_id, member_id, kind, trade_date, traded_at, units, price, fees, tax_withheld,
    tax_to_confirm, funds_account_id, cash_amount, source, proposal_id, note, created_by, created_at)
  values (
    coalesce(p_new_trade_id, gen_random_uuid()), v_holding.household_id, v_holding.id,
    coalesce(v_holding.owner_member_id, v_member), p_kind, p_trade_date,
    p_traded_at, (v_effect ->> 'units')::numeric, (v_effect ->> 'price')::numeric, (v_effect ->> 'fees')::numeric,
    (v_effect ->> 'tax_withheld')::numeric, coalesce(p_tax_to_confirm, false),
    (v_effect ->> 'funds_account_id')::uuid, (v_effect ->> 'cash_amount')::numeric, p_source, p_proposal_id,
    p_note, v_member, clock_timestamp())
  returning id into v_trade;

  perform private.save_replay(v_holding, v_effect);
  perform private.move_fund((v_effect ->> 'funds_account_id')::uuid, (v_effect ->> 'funds_delta')::numeric, p_source, v_member);

  return v_effect || jsonb_build_object('trade_id', v_trade, 'trades_version', v_holding.trades_version + 1);
end;
$$;

create or replace function public.fix_trade(
  p_trade_id uuid, p_trade_date date, p_units numeric, p_price numeric, p_fees numeric, p_tax_withheld numeric,
  p_traded_at timestamptz, p_funds_account_id uuid, p_tax_to_confirm boolean, p_note text, p_expected_version integer,
  p_member_id uuid default null, p_expected_confirmations jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trade public.holding_trades%rowtype;
  v_holding public.holdings%rowtype;
  v_member uuid;
  v_effect jsonb;
  v_source text := case when auth.uid() is not null then 'app' else 'bot' end;
begin
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  -- The caller is checked before the holding is locked, and another
  -- household's trade reads as missing (SHR-425).
  v_member := private.trade_caller(v_trade.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  select * into v_holding from public.holdings where id = v_trade.holding_id for update;
  -- Read the trade again now the holding is locked: a save that held the lock
  -- first may have changed or deleted it, and acting on the first read would
  -- move its money twice.
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  if p_expected_version is not null and p_expected_version <> v_holding.trades_version then
    return jsonb_build_object('ok', false, 'error', 'stale', 'trades_version', v_holding.trades_version);
  end if;
  if coalesce(p_tax_to_confirm, false) and v_trade.kind <> 'sell' then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;

  perform private.lock_funds(array[coalesce(p_funds_account_id, v_trade.funds_account_id, v_holding.funds_account_id),
    v_trade.funds_account_id]);
  v_effect := private.trade_effect(v_holding, v_trade.kind, p_trade_date, p_units, p_price, p_fees, p_tax_withheld,
    p_traded_at, p_funds_account_id, v_trade.id);
  if not (v_effect ->> 'ok')::boolean then
    return v_effect;
  end if;
  if not private.confirmations_unchanged(v_effect -> 'confirmations', p_expected_confirmations) then
    return jsonb_build_object('ok', false, 'error', 'fund_confirmed_since');
  end if;

  update public.holding_trades
  set trade_date = p_trade_date, traded_at = p_traded_at, units = (v_effect ->> 'units')::numeric,
      price = (v_effect ->> 'price')::numeric, fees = (v_effect ->> 'fees')::numeric,
      tax_withheld = (v_effect ->> 'tax_withheld')::numeric,
      tax_to_confirm = coalesce(p_tax_to_confirm, false),
      funds_account_id = (v_effect ->> 'funds_account_id')::uuid,
      cash_amount = (v_effect ->> 'cash_amount')::numeric, note = p_note
  where id = v_trade.id;

  perform private.save_replay(v_holding, v_effect);
  perform private.move_fund((v_effect ->> 'funds_account_id')::uuid, (v_effect ->> 'funds_delta')::numeric, v_source, v_member);
  perform private.move_fund((v_effect ->> 'old_funds_account_id')::uuid, (v_effect ->> 'old_funds_delta')::numeric, v_source, v_member);

  return v_effect || jsonb_build_object('trade_id', v_trade.id, 'trades_version', v_holding.trades_version + 1);
end;
$$;

create or replace function public.delete_trade(p_trade_id uuid, p_expected_version integer, p_member_id uuid default null,
  p_expected_confirmations jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trade public.holding_trades%rowtype;
  v_holding public.holdings%rowtype;
  v_fund public.accounts%rowtype;
  v_member uuid;
  v_result jsonb;
  v_delta numeric := 0;
  v_confirmations jsonb := '{}'::jsonb;
  v_source text := case when auth.uid() is not null then 'app' else 'bot' end;
begin
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  -- The caller is checked before the holding is locked, and another
  -- household's trade reads as missing (SHR-425).
  v_member := private.trade_caller(v_trade.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  select * into v_holding from public.holdings where id = v_trade.holding_id for update;
  -- Read the trade again now the holding is locked: a save that held the lock
  -- first may have changed or deleted it, and acting on the first read would
  -- move its money twice.
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  if p_expected_version is not null and p_expected_version <> v_holding.trades_version then
    return jsonb_build_object('ok', false, 'error', 'stale', 'trades_version', v_holding.trades_version);
  end if;

  if v_trade.kind = 'opening' then
    if exists (select 1 from public.holding_trades t where t.holding_id = v_holding.id and t.id <> v_trade.id) then
      return jsonb_build_object('ok', false, 'error', 'opening_has_trades');
    end if;
    -- Back to being edited by hand, keeping the last version as a negative
    -- number: going live again continues from it, so a confirmation shown
    -- before the undo is stale rather than matching a reused version.
    delete from public.holding_trades where id = v_trade.id;
    perform set_config('rokda.trade_replay', 'on', true);
    update public.holdings set trades_version = -trades_version where id = v_holding.id;
    perform set_config('rokda.trade_replay', '', true);
    return jsonb_build_object('ok', true, 'trade_id', v_trade.id, 'trades_version', -v_holding.trades_version);
  end if;

  perform private.lock_funds(array[v_trade.funds_account_id]);
  -- The fund's confirmation, read under its lock: the delete is checked and
  -- saved against it, as a fix is (SHR-418).
  if v_trade.funds_account_id is not null then
    select * into v_fund from public.accounts where id = v_trade.funds_account_id;
    v_confirmations := jsonb_build_object(v_fund.id::text, v_fund.balance_as_of::text);
    if not private.confirmations_unchanged(v_confirmations, p_expected_confirmations) then
      return jsonb_build_object('ok', false, 'error', 'fund_confirmed_since');
    end if;
  end if;
  v_result := private.replay_entries(private.holding_entries(v_holding.id, v_trade.id), private.holding_brokerage_in_average(v_holding));
  if not (v_result ->> 'ok')::boolean then
    return v_result;
  end if;

  delete from public.holding_trades where id = v_trade.id;
  perform private.write_replay(v_holding.id, v_result);

  if v_trade.funds_account_id is not null
     and private.trade_moves_fund(v_fund.balance_as_of, v_trade.trade_date, v_trade.traded_at) then
    -- The cents the trade moved, not its four-place cash: a sale at 1.005
    -- moved 1.01 and gave back 1.005, leaving a fils behind (round 2 of the
    -- outside review).
    v_delta := -round(v_trade.cash_amount, 2);
    perform private.move_fund(v_fund.id, v_delta, v_source, v_member);
  end if;

  return jsonb_build_object('ok', true, 'trade_id', v_trade.id, 'trades_version', v_holding.trades_version + 1,
    'holding_units_after', v_result -> 'units', 'holding_avg_after', v_result -> 'avg',
    'funds_account_id', v_trade.funds_account_id, 'funds_delta', v_delta, 'confirmations', v_confirmations);
end;
$$;

create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in before creating a household' using errcode = '42501';
  end if;
  -- A password alone founds nothing, as it reads nothing (SHR-425).
  if not private.mfa_satisfied() then
    raise exception 'finish the second sign-in step before creating a household' using errcode = '42501';
  end if;

  -- Two first sign-ins on an empty database would each find no household
  -- below and found one apiece. The lock makes "is there one?" and the insert
  -- a single step. It is released at the end of the transaction and blocks
  -- nothing except another call to this function.
  perform pg_advisory_xact_lock(hashtext('public.create_household'));

  -- useHousehold() resolves the caller's household with .eq('user_id', ...)
  -- .limit(1): a second membership would not give the app a second household,
  -- it would give it an arbitrary one.
  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'you already belong to a household' using errcode = '23505';
  end if;

  if exists (select 1 from public.households) then
    raise exception 'this Rokda already has its household'
      using errcode = '42501',
            hint = 'An owner of that household adds new members in Settings.';
  end if;

  if coalesce(btrim(p_name), '') = '' then
    raise exception 'a household needs a name' using errcode = '23514';
  end if;

  if coalesce(btrim(p_display_name), '') = '' then
    raise exception 'your own member row needs a display name' using errcode = '23514';
  end if;

  insert into public.households (name) values (btrim(p_name)) returning id into new_id;

  insert into public.household_members (household_id, user_id, display_name, role)
  values (new_id, auth.uid(), btrim(p_display_name), 'owner');

  return new_id;
end;
$$;
