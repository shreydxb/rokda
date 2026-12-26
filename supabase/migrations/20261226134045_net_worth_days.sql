-- Net worth is recorded every night (docs/decisions.md). Until now its history
-- existed only if someone closed each month by hand, and nobody had.
--
-- The sums are the app's own (src/screens/overviewMath.js netWorthSummary):
-- open accounts at their dirham value, cards and loans as what is owed, and
-- every holding that has been priced. A night is recorded only when all of it
-- is known: with a balance never entered, a currency never converted or a
-- holding never priced, that household's night is left out, so a figure that
-- was never true can't sit in the line for good.

create table public.net_worth_days (
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  assets numeric(16, 2) not null,
  liabilities numeric(16, 2) not null,
  -- What it was made of, by account type and by asset class, for later.
  parts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (household_id, day)
);
alter table public.net_worth_days enable row level security;
create policy "members can read their household's nights" on public.net_worth_days
  for select using (private.is_household_member(household_id));
-- Only the job below writes it.
revoke all on public.net_worth_days from anon, authenticated;
grant select on public.net_worth_days to authenticated;

create function private.record_net_worth_days()
returns integer
language sql
security definer
set search_path = ''
as $$
  with a as (
    select x.household_id, x.type,
      coalesce(x.balance_aed, case when upper(coalesce(x.currency, 'AED')) = 'AED' then coalesce(x.balance, 0) end) as aed,
      -- A deposit's value, and a PPF's, is worked out from its terms.
      x.balance_as_of is not null or (x.type = 'fd' and x.scheme is null and x.principal is not null and x.interest_rate_pct is not null) as known
    from public.accounts x
    where x.archived_at is null
  ),
  account_sums as (
    select household_id, bool_and(known and aed is not null) as ready,
      coalesce(sum(aed) filter (where type not in ('credit_card', 'loan')), 0) as assets,
      coalesce(sum(aed) filter (where type in ('credit_card', 'loan')), 0) as liabilities
    from a group by household_id
  ),
  holding_sums as (
    select household_id, bool_and(priced_at is not null) as ready, sum(value_aed) as assets
    from public.holdings group by household_id
  ),
  written as (
    insert into public.net_worth_days (household_id, day, assets, liabilities, parts)
    select s.household_id, public.household_today(), s.assets + coalesce(h.assets, 0), s.liabilities,
      jsonb_build_object(
        'accounts', (select jsonb_object_agg(t.type, t.aed) from (select a.type, sum(a.aed) as aed from a where a.household_id = s.household_id group by a.type) t),
        'holdings', coalesce((select jsonb_object_agg(t.asset_class, t.aed) from (select o.asset_class, sum(o.value_aed) as aed from public.holdings o where o.household_id = s.household_id group by o.asset_class) t), '{}'::jsonb)
      )
    from account_sums s left join holding_sums h using (household_id)
    where s.ready and coalesce(h.ready, true)
    on conflict (household_id, day) do update set assets = excluded.assets, liabilities = excluded.liabilities, parts = excluded.parts, created_at = now()
    returning 1
  )
  select count(*)::integer from written;
$$;
revoke execute on function private.record_net_worth_days() from public, anon, authenticated;

comment on table public.net_worth_days is
  'Each household''s net worth at the end of each day in Dubai, written by private.record_net_worth_days at 23:50. A night when something in it was unknown has no row.';

-- The one function that sets every scheduled job, with this one added: a
-- project rebuilt from a backup gets them all from it.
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
  if exists (select 1 from cron.job j where j.jobname = 'nightly-net-worth') then
    perform cron.unschedule('nightly-net-worth');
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

  -- 23:50 in Dubai: the day's net worth, in the database itself, so it calls
  -- no URL and needs no secret.
  perform cron.schedule('nightly-net-worth', '50 19 * * *', 'select private.record_net_worth_days()');

  return query select j.jobname::text, j.schedule::text from cron.job j order by j.jobname;
end;
$$;

revoke execute on function schedule_all_jobs(text) from public, anon, authenticated;

comment on function schedule_all_jobs is
  'Creates or replaces all six scheduled jobs against a given project base URL (https://<ref>.supabase.co). The one call recovery makes to retarget everything after restoring into a replacement project -- see docs/backup-restore.md §5 and scripts/verify-cron-targets.sql.';

-- Only the new job is added here; the others keep running as they are.
select cron.schedule('nightly-net-worth', '50 19 * * *', 'select private.record_net_worth_days()');
