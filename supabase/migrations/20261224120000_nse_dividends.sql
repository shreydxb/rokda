-- NSE beside Yahoo for Indian shares (SHR-478).
--
-- Design: docs/superpowers/specs/2026-12-24-nse-dividends-design.md. Yahoo
-- lists an Indian dividend only from its ex-date, and only one of a split and
-- a bonus that fall on one day. NSE lists both, so its answer is merged into
-- the rows the app and the earning already read. It adds and corrects, never
-- removes: only a dividend Yahoo lists is earned.

-- ---------------------------------------------------------------------------
-- 1. What NSE says, beside what Yahoo says
-- ---------------------------------------------------------------------------

alter table dividend_events add column nse_amount numeric(18,6) check (nse_amount > 0);
comment on column dividend_events.nse_amount is
  'What NSE lists for this ex-date, per share as paid; null when it lists none. It decides which splits Yahoo''s amount is multiplied back by, and is shown where it differs.';
alter table dividend_splits add column yahoo_ratio numeric(18,8) check (yahoo_ratio > 0);
comment on column dividend_splits.yahoo_ratio is
  'The ratio Yahoo lists for this split, null when it lists none. `ratio` is the one that counts: NSE''s where it lists the split.';
update dividend_splits set yahoo_ratio = ratio where source = 'yahoo';

alter table dividend_events drop constraint dividend_events_source_check;
alter table dividend_events add constraint dividend_events_source_check check (source in ('alphavantage', 'yahoo', 'nse'));
alter table dividend_splits drop constraint dividend_splits_source_check;
alter table dividend_splits add constraint dividend_splits_source_check check (source in ('alphavantage', 'yahoo', 'nse'));
alter table dividend_feed_state drop constraint dividend_feed_state_provider_check;
alter table dividend_feed_state add constraint dividend_feed_state_provider_check check (provider in ('alphavantage', 'yahoo', 'nse'));

-- ---------------------------------------------------------------------------
-- 2. The amount on the ex-date's basis
-- ---------------------------------------------------------------------------

-- The product of the ratios of a share's splits after an ex-date and before a
-- day: every split known, or only as Yahoo lists them.
drop function private.split_factor_after(text, date, date);
create function private.split_factor_after(p_symbol text, p_ex_date date, p_before date, p_yahoo_only boolean)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_factor numeric := 1;
  v_ratio numeric;
begin
  for v_ratio in
    select case when p_yahoo_only then s.yahoo_ratio else s.ratio end from public.dividend_splits s
    where s.symbol = p_symbol and s.effective_date > p_ex_date and s.effective_date < coalesce(p_before, 'infinity'::date)
      and (s.yahoo_ratio is not null or not p_yahoo_only)
  loop
    v_factor := v_factor * v_ratio;
  end loop;
  return round(v_factor, 8);
end;
$$;

-- Puts every event of a share back on its ex-date's basis from the splits
-- known now. Yahoo's amount is multiplied by the splits Yahoo lists, unless
-- every split known gives the amount NSE says was paid (within half a
-- percent): then Yahoo had adjusted for one it doesn't list. Without that
-- agreement a split NSE lists before Yahoo has adjusted for it would multiply
-- an amount that was never shrunk.
create or replace function private.recompute_event_amounts(p_symbol text)
returns void
language sql
set search_path = ''
as $$
  update public.dividend_events e
  set source_factor = x.factor, amount = round(e.source_amount * x.factor, 6)
  from (
    select ev.id,
      case
        when not private.source_adjusts_for_splits(ev.source) then 1
        when abs(ev.source_amount * f.every_split - ev.nse_amount) <= 0.005 * ev.nse_amount then f.every_split
        else f.yahoos
      end as factor
    from public.dividend_events ev
    cross join lateral (select
      private.split_factor_after(ev.symbol, ev.ex_date, ev.source_fetched_on, false) as every_split,
      private.split_factor_after(ev.symbol, ev.ex_date, ev.source_fetched_on, true) as yahoos) f
    where ev.symbol = p_symbol
  ) x
  where e.id = x.id and (e.source_factor is distinct from x.factor or e.amount is distinct from round(e.source_amount * x.factor, 6));
$$;

-- ---------------------------------------------------------------------------
-- 3. Recording what the sources return
-- ---------------------------------------------------------------------------

-- As 20261102181711_dividends has it, with three changes: one check of a
-- share at a time, so two sources recorded together each see the other's; a
-- split NSE lists keeps NSE's date and ratio; and Yahoo's check doesn't count
-- a dividend only NSE lists as missed.
create or replace function public.record_dividend_fetch(
  p_symbol text, p_provider text, p_kind text, p_result jsonb, p_now timestamptz default clock_timestamp())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb := p_result -> 'items';
  v_item jsonb;
  v_split record;
  v_today date := (p_now at time zone 'Asia/Dubai')::date;
  v_currency text;
  v_old public.dividend_events%rowtype;
  v_changed integer := 0;
  v_valid boolean := true;
begin
  if p_symbol is null or btrim(p_symbol) = '' or p_provider not in ('yahoo', 'alphavantage') or p_kind not in ('dividends', 'splits') then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('dividend_feed:' || p_symbol, 0));
  insert into public.dividend_feed_state (symbol, provider, kind) values (p_symbol, p_provider, p_kind)
  on conflict (symbol, provider, kind) do nothing;
  perform 1 from public.dividend_feed_state
  where symbol = p_symbol and provider = p_provider and kind = p_kind for update;

  -- Every item must read before anything is written: a list half-read would
  -- unlist the events it failed on.
  if not coalesce((p_result ->> 'ok')::boolean, false) or jsonb_typeof(v_items) is distinct from 'array' then
    v_valid := false;
  else
    begin
      for v_item in select * from jsonb_array_elements(v_items) loop
        if p_kind = 'dividends' then
          if (v_item ->> 'ex_date')::date is null or (v_item ->> 'amount')::numeric is null or (v_item ->> 'amount')::numeric < 0 then
            v_valid := false;
          end if;
          perform (v_item ->> 'pay_date')::date, (v_item ->> 'record_date')::date, (v_item ->> 'declared_on')::date;
        else
          if (v_item ->> 'effective_date')::date is null or not ((v_item ->> 'ratio')::numeric > 0) then
            v_valid := false;
          end if;
        end if;
      end loop;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      v_valid := false;
    end;
    -- A source that suddenly lists no dividends for a share it listed some
    -- for has failed to answer, not told us the share never paid.
    if v_valid and p_kind = 'dividends' and jsonb_array_length(v_items) = 0 and exists (
      select 1 from public.dividend_events e
      join public.dividend_feed_state st on st.symbol = e.symbol and st.provider = p_provider and st.kind = 'dividends'
      where e.symbol = p_symbol and e.last_seen_at = st.last_success_at) then
      v_valid := false;
      p_result := jsonb_set(p_result, '{error}', '"the source listed no dividends for a share it had listed some for"');
    end if;
  end if;

  if not v_valid then
    update public.dividend_feed_state
    set last_attempt_at = p_now, last_failure_at = p_now, fail_count = fail_count + 1,
        last_error = left(coalesce(p_result ->> 'error', 'the response did not read as a list'), 500)
    where symbol = p_symbol and provider = p_provider and kind = p_kind;
    return jsonb_build_object('ok', true, 'failed', true, 'listed', 0, 'changed_past', 0);
  end if;

  if p_kind = 'splits' then
    -- Two splits on one date are one split of both ratios. One NSE lists
    -- within a week is the same split: NSE's date and ratio stand, with what
    -- Yahoo says beside them.
    for v_split in
      select (i ->> 'effective_date')::date as day, round(exp(sum(ln((i ->> 'ratio')::numeric)))::numeric, 8) as ratio
      from jsonb_array_elements(v_items) i
      group by 1 order by 1
    loop
      update public.dividend_splits set yahoo_ratio = v_split.ratio
      where p_provider = 'yahoo' and symbol = p_symbol and effective_date = (
        select n.effective_date from public.dividend_splits n
        where n.symbol = p_symbol and n.source = 'nse' and abs(n.effective_date - v_split.day) <= 7
        order by abs(n.effective_date - v_split.day), n.effective_date limit 1);
      if not found then
        insert into public.dividend_splits (symbol, effective_date, ratio, yahoo_ratio, source, first_seen_at, last_seen_at)
        values (p_symbol, v_split.day, v_split.ratio, case when p_provider = 'yahoo' then v_split.ratio end, p_provider, p_now, p_now)
        on conflict (symbol, effective_date) do update set
          ratio = excluded.ratio, yahoo_ratio = excluded.yahoo_ratio, source = excluded.source, last_seen_at = excluded.last_seen_at;
      end if;
    end loop;
    -- A splits check answers the question a changed past amount raised.
    update public.dividend_feed_state set needs_splits = false
    where symbol = p_symbol and provider = p_provider and kind = 'dividends';
  else
    -- The currency the source states, else the share's own.
    v_currency := coalesce(
      (select h.currency from public.holdings h where h.price_symbol = p_symbol order by h.created_at, h.id limit 1),
      case when p_provider = 'alphavantage' then 'USD' else 'INR' end);
    -- Two dividends on one ex-date (a regular and a supplemental one) are one
    -- dividend of both amounts.
    v_items := (
      select coalesce(jsonb_agg(jsonb_build_object(
        'ex_date', g.ex_date, 'amount', g.amount, 'currency', g.currency,
        'pay_date', g.pay_date, 'record_date', g.record_date, 'declared_on', g.declared_on) order by g.ex_date), '[]'::jsonb)
      from (
        select (i ->> 'ex_date')::date as ex_date, sum((i ->> 'amount')::numeric) as amount,
          max(nullif(i ->> 'currency', '')) as currency, max((i ->> 'pay_date')::date) as pay_date,
          max((i ->> 'record_date')::date) as record_date, max((i ->> 'declared_on')::date) as declared_on
        from jsonb_array_elements(v_items) i
        group by (i ->> 'ex_date')::date
      ) g);
    for v_item in select * from jsonb_array_elements(v_items) loop
      select * into v_old from public.dividend_events where symbol = p_symbol and ex_date = (v_item ->> 'ex_date')::date;
      if found and v_old.source_amount <> (v_item ->> 'amount')::numeric and v_old.ex_date < v_today then
        v_changed := v_changed + 1;
      end if;
      insert into public.dividend_events (
        symbol, ex_date, amount, source_amount, source_factor, source_fetched_on, currency,
        pay_date, record_date, declared_on, source, first_seen_at, last_seen_at)
      values (
        p_symbol, (v_item ->> 'ex_date')::date, (v_item ->> 'amount')::numeric, (v_item ->> 'amount')::numeric, 1, v_today,
        coalesce(nullif(v_item ->> 'currency', ''), v_currency),
        (v_item ->> 'pay_date')::date, (v_item ->> 'record_date')::date, (v_item ->> 'declared_on')::date, p_provider, p_now, p_now)
      on conflict (symbol, ex_date) do update set
        source_amount = excluded.source_amount,
        source_fetched_on = excluded.source_fetched_on,
        currency = excluded.currency,
        -- A date the source once gave is not forgotten when a later answer omits it.
        pay_date = coalesce(excluded.pay_date, dividend_events.pay_date),
        record_date = coalesce(excluded.record_date, dividend_events.record_date),
        declared_on = coalesce(excluded.declared_on, dividend_events.declared_on),
        source = excluded.source,
        last_seen_at = excluded.last_seen_at,
        -- Listed again: whatever replaced it did not, after all.
        missed_checks = 0,
        superseded_by = null;
    end loop;
    update public.dividend_events set missed_checks = missed_checks + 1
    where symbol = p_symbol and source <> 'nse' and last_seen_at <> p_now;
  end if;

  update public.dividend_feed_state
  set last_attempt_at = p_now, last_success_at = p_now, fail_count = 0, last_error = null,
      covered_from = (p_result ->> 'covered_from')::date,
      needs_splits = case when p_kind = 'dividends' and p_provider = 'alphavantage' and v_changed > 0 then true else needs_splits end
  where symbol = p_symbol and provider = p_provider and kind = p_kind;

  perform private.recompute_event_amounts(p_symbol);
  return jsonb_build_object('ok', true, 'listed', jsonb_array_length(v_items), 'changed_past', v_changed);
end;
$$;

-- Records one answer of NSE's for one share: every dividend and split it
-- lists. A dividend Yahoo has too only gets NSE's amount beside it; one it
-- hasn't is kept as NSE's, and earns nothing until Yahoo lists it. A failed
-- answer changes nothing, and an empty one for a share with dividends or
-- splits is a failed one, since NSE gives the same for a share it doesn't
-- know. `p_now` exists for tests. Service role only.
create function public.record_nse_actions(p_symbol text, p_result jsonb, p_now timestamptz default clock_timestamp())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dividends jsonb := p_result -> 'dividends';
  v_splits jsonb := p_result -> 'splits';
  v_today date := (p_now at time zone 'Asia/Dubai')::date;
  v_split record;
  v_error text;
begin
  if p_symbol is null or btrim(p_symbol) = '' then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('dividend_feed:' || p_symbol, 0));
  insert into public.dividend_feed_state (symbol, provider, kind) values (p_symbol, 'nse', 'dividends')
  on conflict (symbol, provider, kind) do nothing;

  -- Every entry must read before anything is written.
  if not coalesce((p_result ->> 'ok')::boolean, false)
     or jsonb_typeof(v_dividends) is distinct from 'array' or jsonb_typeof(v_splits) is distinct from 'array' then
    v_error := coalesce(p_result ->> 'error', 'the response did not read as a list');
  else
    begin
      if exists (select 1 from jsonb_array_elements(v_dividends) i where ((i ->> 'ex_date')::date is not null and (i ->> 'amount')::numeric > 0) is not true)
         or exists (select 1 from jsonb_array_elements(v_splits) i where ((i ->> 'effective_date')::date is not null and (i ->> 'ratio')::numeric > 0) is not true) then
        v_error := 'an entry could not be read';
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      v_error := 'an entry could not be read';
    end;
    if v_error is null and jsonb_array_length(v_dividends) + jsonb_array_length(v_splits) = 0
       and (exists (select 1 from public.dividend_events where symbol = p_symbol) or exists (select 1 from public.dividend_splits where symbol = p_symbol)) then
      v_error := 'NSE listed nothing for a share with dividends or splits';
    end if;
  end if;

  if v_error is not null then
    update public.dividend_feed_state
    set last_attempt_at = p_now, last_failure_at = p_now, fail_count = fail_count + 1, last_error = left(v_error, 500)
    where symbol = p_symbol and provider = 'nse' and kind = 'dividends';
    return jsonb_build_object('ok', true, 'failed', true, 'listed', 0);
  end if;

  -- An announced split has no day behind it yet: one NSE no longer lists was
  -- moved or withdrawn, and would count twice beside its new day.
  delete from public.dividend_splits s
  where s.symbol = p_symbol and s.source = 'nse' and s.yahoo_ratio is null and s.effective_date > v_today
    and not exists (select 1 from jsonb_array_elements(v_splits) i where (i ->> 'effective_date')::date = s.effective_date);
  -- Two on one day (a split and a bonus) are one split of both ratios. The
  -- split Yahoo lists within a week is the same one, and takes NSE's day.
  for v_split in
    select (i ->> 'effective_date')::date as day, round(exp(sum(ln((i ->> 'ratio')::numeric)))::numeric, 8) as ratio
    from jsonb_array_elements(v_splits) i
    group by 1 order by 1
  loop
    if not exists (select 1 from public.dividend_splits where symbol = p_symbol and effective_date = v_split.day and source = 'nse') then
      update public.dividend_splits set effective_date = v_split.day
      where symbol = p_symbol and effective_date = (
        select y.effective_date from public.dividend_splits y
        where y.symbol = p_symbol and y.source = 'yahoo' and abs(y.effective_date - v_split.day) <= 7
        order by abs(y.effective_date - v_split.day), y.effective_date limit 1);
    end if;
    insert into public.dividend_splits (symbol, effective_date, ratio, source, first_seen_at, last_seen_at)
    values (p_symbol, v_split.day, v_split.ratio, 'nse', p_now, p_now)
    on conflict (symbol, effective_date) do update set ratio = excluded.ratio, source = excluded.source, last_seen_at = excluded.last_seen_at;
  end loop;

  -- Two on one ex-date (an ordinary and a special one) are one of both amounts.
  insert into public.dividend_events as e (
    symbol, ex_date, amount, source_amount, source_fetched_on, currency, source, nse_amount, first_seen_at, last_seen_at)
  select p_symbol, g.day, g.amount, g.amount, v_today, 'INR', 'nse', g.amount, p_now, p_now
  from (
    select (i ->> 'ex_date')::date as day, sum((i ->> 'amount')::numeric) as amount
    from jsonb_array_elements(v_dividends) i
    group by 1
  ) g
  on conflict (symbol, ex_date) do update set
    nse_amount = excluded.nse_amount,
    amount = case when e.source = 'nse' then excluded.amount else e.amount end,
    source_amount = case when e.source = 'nse' then excluded.source_amount else e.source_amount end,
    last_seen_at = case when e.source = 'nse' then excluded.last_seen_at else e.last_seen_at end,
    missed_checks = case when e.source = 'nse' then 0 else e.missed_checks end;
  update public.dividend_events set missed_checks = missed_checks + 1
  where symbol = p_symbol and source = 'nse' and last_seen_at <> p_now;

  update public.dividend_feed_state
  set last_attempt_at = p_now, last_success_at = p_now, fail_count = 0, last_error = null
  where symbol = p_symbol and provider = 'nse' and kind = 'dividends';

  perform private.recompute_event_amounts(p_symbol);
  return jsonb_build_object('ok', true, 'listed', jsonb_array_length(v_dividends) + jsonb_array_length(v_splits));
end;
$$;

-- As 20261102181711_dividends has it, except that a dividend only NSE lists
-- replaces none that Yahoo dropped.
create or replace function private.supersede_moved_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.dividend_events%rowtype;
  v_next uuid;
  v_count integer := 0;
begin
  for a in
    select e.* from public.dividend_events e
    where e.missed_checks >= 2 and e.superseded_by is null
      and exists (select 1 from public.holding_dividends d where d.event_id = e.id)
    order by e.symbol, e.ex_date
  loop
    select case when count(*) = 1 then min(x.id::text)::uuid end into v_next
    from public.dividend_events x
    where x.symbol = a.symbol and x.id <> a.id and x.superseded_by is null and x.missed_checks = 0 and x.source <> 'nse'
      and abs(x.ex_date - a.ex_date) <= 15;
    if v_next is not null then
      update public.dividend_events set superseded_by = v_next where id = a.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. What members read
-- ---------------------------------------------------------------------------

-- As 20261103104639_dividend_tab has it, with NSE's checks of the Indian
-- shares, which are followed on Yahoo.
create or replace function public.dividend_feed_status()
returns table (
  symbol text, provider text, kind text, last_success_at timestamptz, last_failure_at timestamptz,
  fail_count integer, covered_from date)
language sql
stable
security definer
set search_path = ''
as $$
  select s.symbol, s.provider, s.kind, s.last_success_at, s.last_failure_at, s.fail_count, s.covered_from
  from public.dividend_feed_state s
  where exists (
    select 1 from public.holdings h
    where h.price_symbol = s.symbol
      and private.dividend_provider(h) = case when s.provider = 'nse' then 'yahoo' else s.provider end
      and private.is_household_member(h.household_id))
  order by s.symbol, s.provider, s.kind;
$$;

revoke execute on function private.split_factor_after(text, date, date, boolean) from public, anon, authenticated;
revoke execute on function public.record_nse_actions(text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.record_nse_actions(text, jsonb, timestamptz) to service_role;
