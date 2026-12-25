-- Indian prices in the evening, NSE's special dividends, and a dividend Yahoo
-- missed (SHR-482, SHR-484, SHR-483); and a primary key (SHR-386).
--
-- Design: docs/superpowers/specs/2026-12-25-prices-and-dividends-design.md.

-- ---------------------------------------------------------------------------
-- 1. The part of a dividend NSE calls special
-- ---------------------------------------------------------------------------

alter table dividend_events add column nse_special numeric(18,6) check (nse_special between 0 and nse_amount);
comment on column dividend_events.nse_special is
  'How much of nse_amount NSE calls a special dividend, per share; 0 when it calls none of it that, null when not known. The app leaves it out of what it expects next year, unless a member answered.';

-- As 20261224102925_nse_dividends has it, keeping each dividend's special part.
create or replace function public.record_nse_actions(p_symbol text, p_result jsonb, p_now timestamptz default clock_timestamp())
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
      if exists (select 1 from jsonb_array_elements(v_dividends) i where ((i ->> 'ex_date')::date is not null and (i ->> 'amount')::numeric > 0
             and coalesce((i ->> 'special')::numeric, 0) between 0 and (i ->> 'amount')::numeric) is not true)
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

  perform private.list_splits(p_symbol, 'nse', v_splits, p_now);

  -- Two on one ex-date (an ordinary and a special one) are one of both amounts.
  -- The special part is unknown unless every one of them says.
  insert into public.dividend_events as e (
    symbol, ex_date, amount, source_amount, source_fetched_on, currency, source, nse_amount, nse_special, first_seen_at, last_seen_at)
  select p_symbol, g.day, g.amount, g.amount, v_today, 'INR', 'nse', g.amount, g.special, p_now, p_now
  from (
    select (i ->> 'ex_date')::date as day, sum((i ->> 'amount')::numeric) as amount,
      case when bool_and((i ->> 'special') is not null) then sum((i ->> 'special')::numeric) end as special
    from jsonb_array_elements(v_dividends) i
    group by 1
  ) g
  on conflict (symbol, ex_date) do update set
    nse_amount = excluded.nse_amount,
    nse_special = excluded.nse_special,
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

-- ---------------------------------------------------------------------------
-- 2. "Not ours", about a dividend only NSE lists
-- ---------------------------------------------------------------------------

-- Records one of a share's dividends as skipped on a holding that held units
-- on its ex-date, so it is not asked about again; Restore brings it back. It
-- is kept on the event itself, so when Yahoo lists that date later the
-- nightly run finds this row and makes no second one. Adding the dividend
-- instead goes through save_dividend, as any other.
create function public.skip_missed_dividend(p_holding_id uuid, p_event_id uuid, p_member_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_h public.holdings%rowtype;
  e public.dividend_events%rowtype;
  v_member uuid;
  v_units numeric;
  v_exp jsonb;
begin
  select * into v_h from public.holdings where id = p_holding_id;
  if found then
    v_member := private.trade_caller(v_h.household_id, p_member_id);
  end if;
  if v_member is null then
    return jsonb_build_object('ok', false, 'error', 'holding_not_found');
  end if;
  select * into v_h from public.holdings where id = p_holding_id for update;
  select * into e from public.dividend_events where id = p_event_id and symbol = v_h.price_symbol and ex_date <= public.household_today();
  if found then
    v_units := private.units_on_ex_date(v_h.id, e.ex_date);
  end if;
  if coalesce(v_units, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'bad_input');
  end if;
  v_exp := private.dividend_expected(v_units, e.amount, v_h.dividend_tax_pct, v_h.dividend_fee_per_share);
  insert into public.holding_dividends (
    household_id, holding_id, event_id, ex_date, record_date, pay_date, currency, units, units_basis, per_share, tax_pct,
    expected_gross, expected_tax, expected_fees, expected_net, status, paid_into_account_id, source, updated_by)
  values (
    v_h.household_id, v_h.id, e.id, e.ex_date, e.record_date, e.pay_date, v_h.currency, v_units, 'trades', e.amount, v_h.dividend_tax_pct,
    (v_exp ->> 'gross')::numeric, (v_exp ->> 'tax')::numeric, (v_exp ->> 'fees')::numeric, (v_exp ->> 'net')::numeric,
    'skipped', private.dividend_destination(v_h), 'app', v_member);
  return jsonb_build_object('ok', true);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'already_recorded');
end;
$$;

revoke execute on function public.skip_missed_dividend(uuid, uuid, uuid) from public, anon;
grant execute on function public.skip_missed_dividend(uuid, uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The one-off answers' primary key
-- ---------------------------------------------------------------------------

-- The pair was unique already; as the primary key it is that and the row's
-- identity, with one index, not two.
alter table dividend_special_parts drop constraint dividend_special_parts_household_id_event_id_key;
alter table dividend_special_parts add primary key (household_id, event_id);

-- ---------------------------------------------------------------------------
-- 4. Indian prices the same evening
-- ---------------------------------------------------------------------------

-- The whole of schedule_all_jobs as 20261224105123_saturday_price_refresh.sql
-- has it, with one job more.
create or replace function schedule_all_jobs(p_base_url text)
returns table (jobname text, schedule text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base text := rtrim(coalesce(p_base_url, ''), '/');
begin
  -- A bare ref, an http:// URL or a /functions/v1 suffix each produce jobs
  -- that dispatch successfully and are answered by nothing -- cheap to refuse
  -- here, expensive to notice later. A trailing slash is the one mistake
  -- worth absorbing rather than rejecting: it is what copying the URL out of
  -- the dashboard gives you, and the rtrim above has already removed it.
  if v_base !~ '^https://[a-z0-9-]+\.supabase\.co$' then
    raise exception 'base url must look like https://<project-ref>.supabase.co, got %', p_base_url
      using errcode = '22023',
            hint = 'Pass the replacement project''s URL, with no trailing slash and no /functions/v1 suffix.';
  end if;

  -- cron.schedule replaces a job of the same name, so this is idempotent and
  -- safe to re-run. The unschedule is kept for the jobs that already exist
  -- under these names, matching what the earlier migrations did.
  if exists (select 1 from cron.job j where j.jobname = 'weekday-price-refresh') then
    perform cron.unschedule('weekday-price-refresh');
  end if;
  if exists (select 1 from cron.job j where j.jobname = 'evening-price-refresh') then
    perform cron.unschedule('evening-price-refresh');
  end if;
  if exists (select 1 from cron.job j where j.jobname = 'daily-recurring-nudge-check') then
    perform cron.unschedule('daily-recurring-nudge-check');
  end if;
  if exists (select 1 from cron.job j where j.jobname = 'daily-fd-accrual') then
    perform cron.unschedule('daily-fd-accrual');
  end if;
  if exists (select 1 from cron.job j where j.jobname = 'daily-dividend-refresh') then
    perform cron.unschedule('daily-dividend-refresh');
  end if;

  -- The secret is read when the job runs, not written into the job, so
  -- rotating it in the vault needs no reschedule. An unset secret sends an
  -- empty header, which the function refuses and logs as a 403, rather than
  -- a job that errors before any request is made. 120s: a real refresh paces
  -- Twelve Data batches a minute apart, and a shorter timeout reports a
  -- client-side failure while the function is still running fine.
  -- 3am in Dubai, Monday to Saturday, after the US close. Saturday's run
  -- records Friday's close, which waited until Monday without it (SHR-482).
  perform cron.schedule(
    'weekday-price-refresh',
    '0 23 * * 0,1,2,3,4,5',
    format($job$select net.http_post(
    url := %L,
    headers := jsonb_build_object(
      'X-Rokda-Scheduler-Secret', coalesce(public.get_scheduler_secret(), ''),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )$job$, v_base || '/functions/v1/price-refresh')
  );

  -- 6pm in Dubai, Monday to Friday, four hours after the Indian market closes,
  -- so the day's close shows that evening. Only Yahoo's holdings: Twelve
  -- Data's daily allowance is for the US close above (SHR-482).
  perform cron.schedule(
    'evening-price-refresh',
    '0 14 * * 1,2,3,4,5',
    format($job$select net.http_post(
    url := %L,
    headers := jsonb_build_object(
      'X-Rokda-Scheduler-Secret', coalesce(public.get_scheduler_secret(), ''),
      'Content-Type', 'application/json'
    ),
    body := '{"only":"yahoo"}'::jsonb,
    timeout_milliseconds := 120000
  )$job$, v_base || '/functions/v1/price-refresh')
  );

  -- The webhook rejects any request without this shared secret, before it
  -- parses anything -- including this one.
  perform cron.schedule(
    'daily-recurring-nudge-check',
    '0 5 * * *',
    format($job$select net.http_get(
    url := %L,
    headers := jsonb_build_object('X-Telegram-Bot-Api-Secret-Token', get_telegram_webhook_secret()),
    timeout_milliseconds := 60000
  )$job$, v_base || '/functions/v1/telegram-webhook?run_recurring_check=1')
  );

  perform cron.schedule(
    'daily-fd-accrual',
    '0 23 * * *',
    format($job$select net.http_post(
    url := %L,
    headers := jsonb_build_object(
      'X-Rokda-Scheduler-Secret', coalesce(public.get_scheduler_secret(), ''),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )$job$, v_base || '/functions/v1/fd-accrual')
  );

  -- SHR-366: the dividend run, before the morning check (05:00) so what it
  -- earns is there to ask about. 120s: up to five Alpha Vantage calls are
  -- spaced twelve seconds apart, after the Indian shares.
  perform cron.schedule(
    'daily-dividend-refresh',
    '30 1 * * *',
    format($job$select net.http_post(
    url := %L,
    headers := jsonb_build_object(
      'X-Rokda-Scheduler-Secret', coalesce(public.get_scheduler_secret(), ''),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )$job$, v_base || '/functions/v1/dividend-refresh')
  );

  return query select j.jobname::text, j.schedule::text from cron.job j order by j.jobname;
end;
$$;

revoke execute on function schedule_all_jobs(text) from public, anon, authenticated;

comment on function schedule_all_jobs is
  'Creates or replaces all five scheduled jobs against a given project base URL (https://<ref>.supabase.co). The one call recovery makes to retarget everything after restoring into a replacement project -- see docs/backup-restore.md §5 and scripts/verify-cron-targets.sql.';

select schedule_all_jobs('https://erggbzbbutsvhleqcddq.supabase.co');
