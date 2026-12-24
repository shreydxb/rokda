-- Prices refresh on Saturday too, so Friday's close is recorded (SHR-482).
--
-- The price job ran at 3am in Dubai from Monday to Friday, and each run
-- records the close before it. Nothing followed Friday's close until Monday,
-- so the weekend showed Thursday's prices. The job's name stays: the release
-- check and the recovery steps know it by it.

-- The whole of schedule_all_jobs as 20261102181711_dividends.sql has it, with
-- the price job's schedule a day longer.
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

select schedule_all_jobs('https://erggbzbbutsvhleqcddq.supabase.co');
