-- Trades save exactly what was checked (SHR-418; review pass 2, findings 4,
-- 5 and 8 in SHR-411). Finding 6, the dividend form's answer, is the app's.
--
-- * A trade recorded in the app is named once, when its form opens
--   (p_new_trade_id, which becomes the trade's id). A save sent again after
--   its answer was lost finds the first and records nothing, as an added
--   dividend does; the check says so too. The bot's trades already have
--   their proposal's id.
-- * A check gives the confirmation of every fund the trade touches (the new
--   fund and, on a fix, the old one; on a delete, the trade's). Record, fix
--   and delete take them back (p_expected_confirmations) and refuse the save
--   if one changed, since a balance confirmed in between decides afresh
--   whether the trade moves its fund. Not sent (the bot's proposals), it is
--   not checked, as p_expected_version is not.
--
-- private.trade_effect is as in 20261110172819_review_round_two but for the
-- confirmations it returns. The four public functions are as before but for
-- their new last parameters, which change their signatures, so the old ones
-- are dropped; the SQL callers (apply_bot_proposal, record_new_holding_trade,
-- preview_delete_trade) pass their arguments in order and are unchanged.

-- Whether a save's fund confirmations are the ones its check saw. Every fund
-- the save touches is compared as JSON, so a fund the check never saw is not
-- taken for one never confirmed (null); none sent means none checked.
create or replace function private.confirmations_unchanged(p_now jsonb, p_expected jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_expected is null or not exists (
    select 1 from jsonb_object_keys(coalesce(p_now, '{}'::jsonb)) k
    where (p_now -> k) is distinct from (p_expected -> k));
$$;
revoke execute on function private.confirmations_unchanged(jsonb, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.trade_effect(p_holding public.holdings, p_kind text, p_trade_date date, p_units numeric, p_price numeric, p_fees numeric, p_tax_withheld numeric, p_traded_at timestamp with time zone, p_funds_account_id uuid, p_replace_trade_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  -- Inputs are rounded to the scales they are stored at, so the replay here
  -- works on exactly the figures that will be saved.
  v_units numeric := round(p_units, 8);
  v_price numeric := round(p_price, 6);
  v_fees numeric := round(coalesce(p_fees, 0), 4);
  v_tax numeric := round(coalesce(p_tax_withheld, 0), 4);
  v_old public.holding_trades%rowtype;
  v_old_fund public.accounts%rowtype;
  v_fund public.accounts%rowtype;
  v_fund_id uuid;
  v_cash numeric := 0;
  v_moves boolean := false;
  v_old_moves boolean := false;
  v_delta numeric := 0;
  v_old_delta numeric := 0;
  v_entries jsonb;
  v_result jsonb;
  v_new jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_confirmations jsonb := '{}'::jsonb;
begin
  if p_kind is null or p_kind not in ('opening', 'buy', 'sell', 'split') or p_trade_date is null
     or v_units is null or v_units <= 0 or v_fees < 0 or v_tax < 0
     or not (private.is_finite_number(v_units) and private.is_finite_number(v_price) and private.is_finite_number(v_fees) and private.is_finite_number(v_tax))
     or (p_kind = 'split') <> (v_price is null) or coalesce(v_price, 0) < 0
     or (p_kind <> 'sell' and v_tax <> 0) or (p_kind in ('opening', 'split') and v_fees <> 0) then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;

  if p_replace_trade_id is not null then
    select * into v_old from public.holding_trades where id = p_replace_trade_id and holding_id = p_holding.id;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'trade_not_found');
    end if;
    -- An opening entry stays an opening entry, and nothing else becomes one.
    if (v_old.kind = 'opening') <> (p_kind = 'opening') then
      return jsonb_build_object('ok', false, 'error', 'bad_input');
    end if;
  elsif p_kind = 'opening' then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;

  if p_holding.trades_version <= 0 then
    return jsonb_build_object('ok', false, 'error', 'no_opening');
  end if;
  if p_holding.asset_class = 'india_equity' and p_kind <> 'split' and v_units <> trunc(v_units) then
    return jsonb_build_object('ok', false, 'error', 'whole_units_only');
  end if;

  -- The fund named, else the fund the trade already used (a fix that leaves
  -- the fund alone keeps it), else the holding's usual one.
  if p_kind in ('buy', 'sell') then
    v_fund_id := coalesce(p_funds_account_id, v_old.funds_account_id, p_holding.funds_account_id);
    if v_fund_id is null then
      return jsonb_build_object('ok', false, 'error', 'fund_required');
    end if;
    select * into v_fund from public.accounts where id = v_fund_id and household_id = p_holding.household_id;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'fund_required');
    end if;
    -- A trade's money sits with the broker; a card or a bank account would
    -- take the trade's cash into spending and the cash cover.
    if v_fund.type <> 'broker_funds' then
      return jsonb_build_object('ok', false, 'error', 'not_broker_funds');
    end if;
    if v_fund.currency is distinct from p_holding.currency then
      return jsonb_build_object('ok', false, 'error', 'currency_mismatch');
    end if;
    if v_fund.archived_at is not null then
      return jsonb_build_object('ok', false, 'error', 'fund_archived');
    end if;
    v_cash := round(case when p_kind = 'buy' then -(v_units * v_price + v_fees) else v_units * v_price - v_fees - v_tax end, 4);
    v_moves := private.trade_moves_fund(v_fund.balance_as_of, p_trade_date, p_traded_at);
  end if;

  v_entries := private.holding_entries(p_holding.id, p_replace_trade_id) || jsonb_build_array(jsonb_build_object(
    'id', 'new', 'kind', p_kind, 'trade_date', p_trade_date, 'traded_at', p_traded_at,
    'created_at', coalesce(v_old.created_at, clock_timestamp()), 'units', v_units, 'price', v_price, 'fees', v_fees,
    'brokerage_in_average', v_fund.brokerage_in_average));
  v_result := private.replay_entries(v_entries, private.holding_brokerage_in_average(p_holding));
  if not (v_result ->> 'ok')::boolean then
    return v_result;
  end if;
  select x into v_new from jsonb_array_elements(v_result -> 'entries') x where x ->> 'id' = 'new';

  -- The money: the new trade's, less the replaced trade's where that had
  -- moved its fund. A different fund is reversed on its own. A balance is
  -- kept in fils, so each trade moves its cash in fils: a fix moves the
  -- difference of the two in fils, not the rounded difference of their
  -- four-place cash, so a fix then a delete gives back what was moved
  -- (round 2 of the outside review).
  if v_moves then v_delta := round(v_cash, 2); end if;
  if v_old.funds_account_id is not null then
    select * into v_old_fund from public.accounts where id = v_old.funds_account_id;
    v_old_moves := private.trade_moves_fund(v_old_fund.balance_as_of, v_old.trade_date, v_old.traded_at);
    if v_old_moves then
      if v_old.funds_account_id = v_fund_id then
        v_delta := v_delta - round(v_old.cash_amount, 2);
      else
        v_old_delta := -round(v_old.cash_amount, 2);
      end if;
    end if;
  end if;
  v_delta := round(v_delta, 2);
  v_old_delta := round(v_old_delta, 2);

  if p_kind in ('buy', 'sell') then
    if not v_moves then
      v_warnings := v_warnings || '"fund_confirmed_after"'::jsonb;
    end if;
    if v_fund.balance + v_delta < 0 then
      v_warnings := v_warnings || '"fund_below_zero"'::jsonb;
    end if;
    if p_holding.current_price > 0 and abs(v_price / p_holding.current_price - 1) > 0.20 then
      v_warnings := v_warnings || '"price_off_market"'::jsonb;
    end if;
    if exists (
      select 1 from public.holding_trades t
      where t.holding_id = p_holding.id and t.kind = p_kind and t.units = v_units and t.price = v_price
        and abs(t.trade_date - p_trade_date) <= 2 and t.id is distinct from p_replace_trade_id
    ) then
      v_warnings := v_warnings || '"possible_duplicate"'::jsonb;
    end if;
  end if;

  -- The confirmation of every fund the trade touches, as it is now: the new
  -- fund's and, on a fix, the fund the trade used before. A save sends them
  -- back, and is refused if one changed, since a confirmation in between can
  -- change whether the trade moves its fund (SHR-418).
  if v_fund_id is not null then
    v_confirmations := v_confirmations || jsonb_build_object(v_fund_id::text, v_fund.balance_as_of::text);
  end if;
  if v_old.funds_account_id is not null then
    v_confirmations := v_confirmations || jsonb_build_object(v_old.funds_account_id::text, v_old_fund.balance_as_of::text);
  end if;

  return jsonb_build_object(
    'ok', true,
    'units', v_units,
    'price', v_price,
    'fees', v_fees,
    'tax_withheld', v_tax,
    'trades_version', p_holding.trades_version,
    'units_before', p_holding.quantity,
    'avg_before', p_holding.avg_price,
    'units_after', v_new -> 'units_after',
    'avg_after', v_new -> 'avg_after',
    'realised', v_new -> 'realised',
    'holding_units_after', v_result -> 'units',
    'holding_avg_after', v_result -> 'avg',
    'cash_amount', v_cash,
    'funds_account_id', v_fund_id,
    'funds_moves', v_moves,
    'funds_balance_before', v_fund.balance,
    'funds_balance_after', v_fund.balance + v_delta,
    'funds_delta', v_delta,
    'old_funds_account_id', case when v_old_delta <> 0 then v_old.funds_account_id end,
    'old_funds_delta', v_old_delta,
    'confirmations', v_confirmations,
    'warnings', v_warnings);
end;
$function$;

drop function public.preview_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, uuid, uuid);
create function public.preview_trade(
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
    return jsonb_build_object('ok', false, 'error', 'not_member');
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
revoke execute on function public.preview_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.preview_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, uuid, uuid, uuid) to authenticated, service_role;

drop function public.record_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, text, uuid, uuid, integer, boolean, text);
create function public.record_trade(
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
  -- Locked for the whole save, so two trades on one holding replay in turn.
  select * into v_holding from public.holdings where id = p_holding_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  v_member := private.trade_caller(v_holding.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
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
revoke execute on function public.record_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, text, uuid, uuid, integer, boolean, text, jsonb, uuid) from public, anon;
grant execute on function public.record_trade(uuid, text, date, numeric, numeric, numeric, numeric, timestamptz, uuid, text, uuid, uuid, integer, boolean, text, jsonb, uuid) to authenticated, service_role;

drop function public.fix_trade(uuid, date, numeric, numeric, numeric, numeric, timestamptz, uuid, boolean, text, integer, uuid);
create function public.fix_trade(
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
  select * into v_holding from public.holdings where id = v_trade.holding_id for update;
  -- Read the trade again now the holding is locked: a save that held the lock
  -- first may have changed or deleted it, and acting on the first read would
  -- move its money twice.
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  v_member := private.trade_caller(v_holding.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'not_member');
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
revoke execute on function public.fix_trade(uuid, date, numeric, numeric, numeric, numeric, timestamptz, uuid, boolean, text, integer, uuid, jsonb) from public, anon;
grant execute on function public.fix_trade(uuid, date, numeric, numeric, numeric, numeric, timestamptz, uuid, boolean, text, integer, uuid, jsonb) to authenticated, service_role;

drop function public.delete_trade(uuid, integer, uuid);
create function public.delete_trade(p_trade_id uuid, p_expected_version integer, p_member_id uuid default null,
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
  select * into v_holding from public.holdings where id = v_trade.holding_id for update;
  -- Read the trade again now the holding is locked: a save that held the lock
  -- first may have changed or deleted it, and acting on the first read would
  -- move its money twice.
  select * into v_trade from public.holding_trades where id = p_trade_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'trade_not_found');
  end if;
  v_member := private.trade_caller(v_holding.household_id, p_member_id);
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'not_member');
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
revoke execute on function public.delete_trade(uuid, integer, uuid, jsonb) from public, anon;
grant execute on function public.delete_trade(uuid, integer, uuid, jsonb) to authenticated, service_role;
