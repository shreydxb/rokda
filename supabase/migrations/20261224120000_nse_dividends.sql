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

-- Each source's splits of an Indian share, as it gives them: its own day and
-- its own ratio. dividend_splits is worked out afresh from the two lists
-- after every answer (private.merge_splits), so a day either source changes
-- leaves nothing behind. The feed's own bookkeeping: no member reads it.
create table dividend_split_listings (
  symbol text not null,
  source text not null check (source in ('yahoo', 'nse')),
  effective_date date not null,
  ratio numeric(18,8) not null check (ratio > 0),
  last_seen_at timestamptz not null,
  primary key (symbol, source, effective_date)
);
alter table dividend_split_listings enable row level security;
revoke all on dividend_split_listings from anon, authenticated;
insert into dividend_split_listings (symbol, source, effective_date, ratio, last_seen_at)
select symbol, 'yahoo', effective_date, ratio, last_seen_at from dividend_splits where source = 'yahoo';

alter table dividend_events drop constraint dividend_events_source_check;
alter table dividend_events add constraint dividend_events_source_check check (source in ('alphavantage', 'yahoo', 'nse'));
alter table dividend_splits drop constraint dividend_splits_source_check;
alter table dividend_splits add constraint dividend_splits_source_check check (source in ('alphavantage', 'yahoo', 'nse'));
alter table dividend_feed_state drop constraint dividend_feed_state_provider_check;
alter table dividend_feed_state add constraint dividend_feed_state_provider_check check (provider in ('alphavantage', 'yahoo', 'nse'));

-- ---------------------------------------------------------------------------
-- 2. The amount on the ex-date's basis
-- ---------------------------------------------------------------------------

-- As private.split_factor_after, by the splits Yahoo lists on Yahoo's own
-- days: the ones it had applied to an amount it gave before p_before.
create function private.yahoo_split_factor_after(p_symbol text, p_ex_date date, p_before date)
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
    select l.ratio from public.dividend_split_listings l
    where l.symbol = p_symbol and l.source = 'yahoo' and l.effective_date > p_ex_date and l.effective_date < coalesce(p_before, 'infinity'::date)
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
      private.split_factor_after(ev.symbol, ev.ex_date, ev.source_fetched_on) as every_split,
      private.yahoo_split_factor_after(ev.symbol, ev.ex_date, ev.source_fetched_on) as yahoos) f
    where ev.symbol = p_symbol
  ) x
  where e.id = x.id and (e.source_factor is distinct from x.factor or e.amount is distinct from round(e.source_amount * x.factor, 6));
$$;

-- ---------------------------------------------------------------------------
-- 3. Recording what the sources return
-- ---------------------------------------------------------------------------

-- Works out the splits that count for an Indian share from what each source
-- lists. A split NSE lists counts on its day and at its ratio (it gives a
-- split and a bonus on one day, where Yahoo loses one), and stands for at most
-- one of Yahoo's within a week of it: one on the same day, else one of the
-- same ratio, else the nearest. Every other split of Yahoo's counts as its own.
create function private.merge_splits(p_symbol text, p_now timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_pair record;
  v_yahoo date[] := '{}';
  v_nse date[] := '{}';
begin
  for v_pair in
    select y.effective_date as yahoo, n.effective_date as nse
    from public.dividend_split_listings y
    join public.dividend_split_listings n on n.symbol = y.symbol and n.source = 'nse' and abs(n.effective_date - y.effective_date) <= 7
    where y.symbol = p_symbol and y.source = 'yahoo'
    order by n.effective_date <> y.effective_date, n.ratio <> y.ratio, abs(n.effective_date - y.effective_date), y.effective_date, n.effective_date
  loop
    if v_pair.yahoo <> all (v_yahoo) and v_pair.nse <> all (v_nse) then
      v_yahoo := v_yahoo || v_pair.yahoo;
      v_nse := v_nse || v_pair.nse;
    end if;
  end loop;

  delete from public.dividend_splits s
  where s.symbol = p_symbol and not exists (
    select 1 from public.dividend_split_listings l
    where l.symbol = p_symbol and l.effective_date = s.effective_date and (l.source = 'nse' or l.effective_date <> all (v_yahoo)));
  insert into public.dividend_splits (symbol, effective_date, ratio, source, first_seen_at, last_seen_at)
  select p_symbol, l.effective_date, l.ratio, l.source, p_now, l.last_seen_at
  from public.dividend_split_listings l
  where l.symbol = p_symbol and (l.source = 'nse' or l.effective_date <> all (v_yahoo))
  on conflict (symbol, effective_date) do update set ratio = excluded.ratio, source = excluded.source, last_seen_at = excluded.last_seen_at;
end;
$$;

-- As 20261102181711_dividends has it, with three changes: one check of a
-- share at a time, so two sources recorded together each see the other's;
-- Yahoo's splits are kept as its own and merged with NSE's; and Yahoo's check
-- doesn't count a dividend only NSE lists as missed.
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
    -- Two splits on one date are one split of both ratios.
    if p_provider = 'yahoo' then
      insert into public.dividend_split_listings (symbol, source, effective_date, ratio, last_seen_at)
      select p_symbol, 'yahoo', (i ->> 'effective_date')::date, round(exp(sum(ln((i ->> 'ratio')::numeric)))::numeric, 8), p_now
      from jsonb_array_elements(v_items) i
      group by (i ->> 'effective_date')::date
      on conflict (symbol, source, effective_date) do update set ratio = excluded.ratio, last_seen_at = excluded.last_seen_at;
      perform private.merge_splits(p_symbol, p_now);
    else
      insert into public.dividend_splits (symbol, effective_date, ratio, source, first_seen_at, last_seen_at)
      select p_symbol, x.effective_date, round(exp(sum(ln(x.ratio)))::numeric, 8), p_provider, p_now, p_now
      from (select (i ->> 'effective_date')::date as effective_date, (i ->> 'ratio')::numeric as ratio from jsonb_array_elements(v_items) i) x
      group by x.effective_date
      on conflict (symbol, effective_date) do update set ratio = excluded.ratio, source = excluded.source, last_seen_at = excluded.last_seen_at;
    end if;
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

  -- A split NSE leaves out has moved if NSE only ever announced it (it wasn't
  -- listed on or after its day), or if a day new to NSE's list is within a
  -- week of it. Any other was only not read this time, and stays.
  delete from public.dividend_split_listings l
  where l.symbol = p_symbol and l.source = 'nse'
    and not exists (select 1 from jsonb_array_elements(v_splits) i where (i ->> 'effective_date')::date = l.effective_date)
    and ((l.last_seen_at at time zone 'Asia/Dubai')::date < l.effective_date
      or exists (
        select 1 from jsonb_array_elements(v_splits) i
        where abs((i ->> 'effective_date')::date - l.effective_date) <= 7
          and not exists (
            select 1 from public.dividend_split_listings k
            where k.symbol = p_symbol and k.source = 'nse' and k.effective_date = (i ->> 'effective_date')::date)));
  -- Two on one day (a split and a bonus) are one split of both ratios.
  insert into public.dividend_split_listings (symbol, source, effective_date, ratio, last_seen_at)
  select p_symbol, 'nse', (i ->> 'effective_date')::date, round(exp(sum(ln((i ->> 'ratio')::numeric)))::numeric, 8), p_now
  from jsonb_array_elements(v_splits) i
  group by (i ->> 'effective_date')::date
  on conflict (symbol, source, effective_date) do update set ratio = excluded.ratio, last_seen_at = excluded.last_seen_at;
  perform private.merge_splits(p_symbol, p_now);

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

revoke execute on function private.yahoo_split_factor_after(text, date, date) from public, anon, authenticated;
revoke execute on function private.merge_splits(text, timestamptz) from public, anon, authenticated;
revoke execute on function public.record_nse_actions(text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.record_nse_actions(text, jsonb, timestamptz) to service_role;
