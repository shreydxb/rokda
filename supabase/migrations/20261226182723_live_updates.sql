-- An open page hears that something changed (docs/decisions.md, "An open page
-- hears of a change"). Until now a record from the bot, the other member or a
-- nightly job showed only after a refresh: by hand, on coming back to the tab,
-- or within five minutes.
--
-- Each table the app reads announces its name, and nothing else, on the
-- household's own private Realtime channel. The page then reads that table
-- again, under the same rules as always. No record, amount or name travels in
-- the announcement.

create function private.announce_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb;
  hh text;
  said text;
begin
  if tg_op = 'UPDATE' and new is not distinct from old then
    return null;
  end if;
  rec := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  hh := case tg_table_name
    when 'households' then rec ->> 'id'
    when 'goal_contributions' then (select g.household_id::text from public.goals g where g.id = (rec ->> 'goal_id')::uuid)
    when 'holding_value_history' then (select h.household_id::text from public.holdings h where h.id = (rec ->> 'holding_id')::uuid)
    else rec ->> 'household_id'
  end;
  -- A child deleted along with its parent: the parent announces it.
  if hh is null then
    return null;
  end if;

  -- Once a table for each transaction, however many rows it writes: nothing
  -- is sent before the transaction commits, and one announcement covers it.
  said := coalesce(nullif(current_setting('rokda.announced', true), ''), ' ');
  if position(' ' || tg_table_name || '@' || hh || ' ' in said) > 0 then
    return null;
  end if;
  perform set_config('rokda.announced', said || tg_table_name || '@' || hh || ' ', true);

  perform realtime.send(jsonb_build_object('table', tg_table_name), 'changed', 'household:' || hh, true);
  return null;
exception when others then
  -- Saving a record matters more than announcing it: the page still reads
  -- again by itself every few minutes.
  raise warning 'change to % not announced: %', tg_table_name, sqlerrm;
  return null;
end;
$$;
revoke all on function private.announce_change() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'after_work_costs', 'backup_records', 'budgets', 'categories', 'category_rules', 'debts',
    'dividend_special_parts', 'goal_allocations', 'goal_contributions', 'goals', 'holding_dividends',
    'holding_trades', 'holding_value_history', 'holdings', 'household_members', 'household_notes', 'households',
    'independence_income', 'intake', 'member_life', 'net_worth_days', 'net_worth_snapshots',
    'planning_assumptions', 'recurring', 'statement_reconciliations', 'subscription_dismissals',
    'tax_return_events', 'tax_returns', 'tax_statement_lines', 'tax_statements', 'transaction_links',
    'transaction_splits', 'transactions'
  ] loop
    execute format('create trigger announce_change after insert or update or delete on public.%I for each row execute function private.announce_change()', t);
  end loop;
end
$$;

-- Only the household's own members, past their second step, may listen, and
-- only to their own channel. There is no rule for sending, so nobody signed in
-- can put a message on it.
create policy "members hear their household's changes" on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) = any (
      select 'household:' || h from unnest((select private.my_household_ids())) h
    )
  );
