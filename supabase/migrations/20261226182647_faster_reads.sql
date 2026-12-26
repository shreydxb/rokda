-- Reading a list asks who you are once, not once per row (docs/decisions.md,
-- "A list is read with one membership check").
--
-- Every household rule called private.is_household_member(household_id). It is
-- a definer function with its own search path, so Postgres can neither fold it
-- into the query nor remember its answer: it ran once for each row, and
-- reading some 1,300 records spent nearly all its time asking the same
-- question. The question is now asked once, "which households may I read?",
-- and each row is compared with the answer.
--
-- The same people read the same rows: a member of the household, in a session
-- that has passed its second step. Only the read rules change. Writes touch a
-- row or two at a time and keep the rules they had.

create function private.my_household_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.household_id), '{}'::uuid[])
  from public.household_members m
  where m.user_id = auth.uid() and private.mfa_satisfied();
$$;
comment on function private.my_household_ids() is
  'The households the caller may read: those they belong to, in a session that has passed its second step; otherwise none. Called as (select private.my_household_ids()) so a query asks it once.';
revoke all on function private.my_household_ids() from public, anon;
grant execute on function private.my_household_ids() to authenticated, service_role;

-- Tables that carry their household.
alter policy "members can read balance history" on public.account_balance_events
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read accounts" on public.accounts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read after-work costs" on public.after_work_costs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read backup records" on public.backup_records
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read bot proposals" on public.bot_proposals
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read brief_sends" on public.brief_sends
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read budget_alert_nudges" on public.budget_alert_nudges
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read budgets" on public.budgets
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their household's phones" on public.capture_phones
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read cash_cover_nudges" on public.cash_cover_nudges
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read categories" on public.categories
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read category rules" on public.category_rules
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read debts" on public.debts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their one-off answers" on public.dividend_special_parts
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read goal allocations" on public.goal_allocations
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read goals" on public.goals
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their dividends" on public.holding_dividends
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read trades" on public.holding_trades
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read holdings" on public.holdings
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read household roster" on public.household_members
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read household notes" on public.household_notes
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their household" on public.households
  using (id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read independence income" on public.independence_income
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read intake" on public.intake
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read member life" on public.member_life
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their household's nights" on public.net_worth_days
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read net worth snapshots" on public.net_worth_snapshots
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read planning assumptions" on public.planning_assumptions
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read recurring" on public.recurring
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read statement reconciliations" on public.statement_reconciliations
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read subscription dismissals" on public.subscription_dismissals
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read what happened to their returns" on public.tax_return_events
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their tax returns" on public.tax_returns
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their tax statement lines" on public.tax_statement_lines
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read their tax statements" on public.tax_statements
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read telegram_call_log" on public.telegram_call_log
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read telegram events" on public.telegram_events
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read telegram_notification_prefs" on public.telegram_notification_prefs
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read transaction links" on public.transaction_links
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read split lines" on public.transaction_splits
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read transactions" on public.transactions
  using (household_id = any ((select private.my_household_ids())::uuid[]));
alter policy "members can read unusual_spend_nudges" on public.unusual_spend_nudges
  using (household_id = any ((select private.my_household_ids())::uuid[]));

-- Tables that belong to a household through another record.
alter policy "members can read credit_card_nudges" on public.credit_card_nudges
  using (account_id in (select p.id from public.accounts p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members read their shares' dividend events" on public.dividend_events
  using (symbol in (select p.price_symbol from public.holdings p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members read their shares' splits" on public.dividend_splits
  using (symbol in (select p.price_symbol from public.holdings p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members can read goal contributions" on public.goal_contributions
  using (goal_id in (select p.id from public.goals p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members can read holding history" on public.holding_value_history
  using (holding_id in (select p.id from public.holdings p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members can read recurring_nudges" on public.recurring_nudges
  using (recurring_id in (select p.id from public.recurring p where p.household_id = any ((select private.my_household_ids())::uuid[])));
alter policy "members can read transaction edits" on public.transaction_edits
  using (transaction_id in (select p.id from public.transactions p where p.household_id = any ((select private.my_household_ids())::uuid[])));

-- Each holding's values by day as one row, instead of a row a day for each:
-- the app read some 3,300 rows in four requests, one after another, and 45
-- more each trading day. Runs as the caller, so the rules above decide what
-- it returns.
create function public.holding_history()
returns table (holding_id uuid, days date[], "values" numeric[])
language sql
stable
set search_path = ''
as $$
  select h.holding_id, array_agg(h.as_of order by h.as_of), array_agg(h.value_aed order by h.as_of)
  from public.holding_value_history h
  group by h.holding_id;
$$;
revoke all on function public.holding_history() from public, anon;
grant execute on function public.holding_history() to authenticated;
