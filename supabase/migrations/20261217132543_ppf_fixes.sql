-- PPF fixes before the first PPF account (SHR-416; review pass 2, findings 1,
-- 2 and 10 in SHR-411).
--
-- * Every writer of a PPF account can work out its value. The account
--   trigger runs as whoever writes the row, and it calls private.ppf_value,
--   which nobody but the owner could execute: a member saving a passbook, the
--   daily job touching the account and the price feed storing a new rupee
--   rate (which re-values every rupee account) were each refused. Like
--   household_today(), it is not a helper to hide: it runs as its caller,
--   under row-level security, so it reads only what the caller can read, and
--   the API does not serve the private schema.
-- * A month that ends on the day of maturity is counted. The loop stopped
--   before maturity's month, so a 31 March maturity never earned March, and
--   the final year was added without it. Nothing else in the function
--   changes. (The header of 20261204190906_ppf_accounts now says what it
--   computes, a month's balance after its 5th, as docs/decisions.md records;
--   it said "the lowest balance between the 5th and the month's end".)
-- * The bot's balance proposals leave a PPF account alone, as they leave a
--   fixed deposit. Confirming one (All unchanged) set its balance_as_of to
--   now with the old passbook balance, so deposits since fell out of it.
--   apply_bot_proposal is as in 20261213080654_statement_trade_source but
--   for that one condition.

-- The PPF balance on p_today, from the passbook's p_anchor on p_anchor_day,
-- the account's deposits and withdrawals since, and the yearly rate, earning
-- nothing after p_maturity (null: no maturity entered).
create or replace function private.ppf_value(
  p_account_id uuid, p_anchor numeric, p_anchor_day date, p_rate numeric, p_today date, p_maturity date,
  out balance numeric, out building numeric)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_inr_per_aed numeric;
  v_month date;
  -- Months are counted once they end, and none after maturity. From the day
  -- it matures, a month that ends on it (31 March) counts at once.
  v_this_month date := date_trunc('month', case when p_today >= p_maturity then p_maturity + 1 else p_today end)::date;
  v_base numeric := p_anchor;
  v_moved numeric;
  v_year numeric := 0;
begin
  select h.inr_per_aed into v_inr_per_aed
  from public.accounts a join public.households h on h.id = a.household_id
  where a.id = p_account_id;

  -- 1 April of the anchor's financial year.
  v_month := make_date(extract(year from p_anchor_day)::int - case when extract(month from p_anchor_day) < 4 then 1 else 0 end, 4, 1);
  while v_month < v_this_month loop
    -- What was moved in or out after the passbook, by this month's 5th.
    select coalesce(sum(coalesce(t.native_amount, t.amount * v_inr_per_aed)), 0) into v_moved
    from public.transactions t
    where t.account_id = p_account_id and t.kind = 'transfer'
      and t.occurred_at > p_anchor_day and t.occurred_at <= v_month + 4;
    v_year := v_year + (v_base + v_moved) * p_rate / 100.0 / 12.0;
    -- The year's interest is added on 31 March.
    if extract(month from v_month) = 3 then
      v_base := v_base + round(v_year, 2);
      v_year := 0;
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  -- At maturity what the last year earned is added.
  if p_maturity is not null and p_today >= p_maturity then
    v_base := v_base + round(v_year, 2);
    v_year := 0;
  end if;

  select coalesce(sum(coalesce(t.native_amount, t.amount * v_inr_per_aed)), 0) into v_moved
  from public.transactions t
  where t.account_id = p_account_id and t.kind = 'transfer'
    and t.occurred_at > p_anchor_day and t.occurred_at <= p_today;
  building := round(v_year, 2);
  balance := round(v_base + v_moved + v_year, 2);
end;
$$;

grant execute on function private.ppf_value(uuid, numeric, date, numeric, date, date) to authenticated, service_role;

create or replace function apply_bot_proposal(p_proposal_id uuid, p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proposal public.bot_proposals%rowtype;
  v_item jsonb;
  v_account public.accounts%rowtype;
  v_new numeric;
  v_goal public.goals%rowtype;
  v_inserted int;
  v_applied jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_now timestamptz := now();
  v_recurring public.recurring%rowtype;
  v_amount numeric;
  v_due date;
  v_tx uuid;
  v_from public.accounts%rowtype;
  v_to public.accounts%rowtype;
  v_day date;
  v_link uuid;
  v_out uuid;
  v_in uuid;
  v_joined_out boolean;
  v_joined_in boolean;
  v_note text;
  v_trade jsonb;
  v_dividends jsonb;
begin
  select * into v_proposal from public.bot_proposals where id = p_proposal_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  if v_proposal.member_id is distinct from p_member_id then
    return jsonb_build_object('outcome', 'not_yours');
  end if;
  if v_proposal.status <> 'proposed' then
    return jsonb_build_object('outcome', v_proposal.status, 'result', v_proposal.result);
  end if;
  if v_proposal.expires_at <= v_now then
    update public.bot_proposals set status = 'expired', decided_at = v_now where id = v_proposal.id;
    return jsonb_build_object('outcome', 'expired');
  end if;

  -- Read by the balance-history trigger, for this transaction only.
  perform set_config('rokda.balance_source', 'bot', true);
  perform set_config('rokda.balance_member', v_proposal.member_id::text, true);

  if v_proposal.kind = 'dividends_received' then
    v_dividends := private.apply_dividends_proposal(v_proposal);
    if coalesce((v_dividends ->> 'ok')::boolean, false) then
      v_result := jsonb_build_object('kind', v_proposal.kind, 'lines', v_dividends -> 'lines', 'total', v_dividends -> 'total',
        'moved', v_dividends -> 'moved');
      update public.bot_proposals set status = 'applied', decided_at = v_now, result = v_result where id = v_proposal.id;
      return jsonb_build_object('outcome', 'applied') || v_result;
    end if;
    v_result := jsonb_build_object('kind', v_proposal.kind, 'error', v_dividends ->> 'error');
    update public.bot_proposals set status = 'expired', decided_at = v_now, result = v_result where id = v_proposal.id;
    if v_dividends ->> 'error' = 'stale' then
      return jsonb_build_object('outcome', 'stale', 'kind', v_proposal.kind);
    end if;
    return jsonb_build_object('outcome', 'refused', 'kind', v_proposal.kind, 'error', v_dividends ->> 'error');
  end if;

  if v_proposal.kind in ('trade', 'trade_undo') then
    -- Two first buys of one stock confirmed at once (by two members, or two
    -- questions) each found no holding and made one. They now take turns on
    -- the household, owner and name, so the second finds the first's holding
    -- below and is stale (the outside review, C-02/D-04).
    if v_proposal.payload ? 'new_holding' then
      perform pg_advisory_xact_lock(hashtextextended('new_holding:' || v_proposal.household_id || ':'
        || coalesce(v_proposal.payload -> 'new_holding' ->> 'owner_member_id', '') || ':'
        || lower(btrim(v_proposal.payload -> 'new_holding' ->> 'name')), 0));
    end if;
    if v_proposal.kind = 'trade_undo' then
      v_trade := public.delete_trade((v_proposal.payload ->> 'trade_id')::uuid,
        (v_proposal.payload ->> 'expected_version')::integer, v_proposal.member_id);
    elsif v_proposal.payload ? 'new_holding' and exists (
      select 1 from public.holdings h
      where h.household_id = v_proposal.household_id
        and h.owner_member_id = (v_proposal.payload -> 'new_holding' ->> 'owner_member_id')::uuid
        and lower(h.name) = lower(btrim(v_proposal.payload -> 'new_holding' ->> 'name'))
    ) then
      -- The member has a holding of that name now (another first buy of the
      -- stock was confirmed first): this one is stale, so the bot asks again
      -- on that holding rather than making a second one.
      v_trade := jsonb_build_object('ok', false, 'error', 'stale');
    elsif v_proposal.payload ? 'new_holding' then
      v_trade := public.record_new_holding_trade(v_proposal.payload -> 'new_holding',
        (v_proposal.payload ->> 'trade_date')::date, (v_proposal.payload ->> 'units')::numeric,
        (v_proposal.payload ->> 'price')::numeric, coalesce((v_proposal.payload ->> 'fees')::numeric, 0),
        (v_proposal.payload ->> 'traded_at')::timestamptz, (v_proposal.payload ->> 'funds_account_id')::uuid,
        case when v_proposal.payload ->> 'source' = 'statement' then 'statement' else 'bot' end, v_proposal.id, v_proposal.member_id);
    else
      v_trade := public.record_trade((v_proposal.payload ->> 'holding_id')::uuid, v_proposal.payload ->> 'kind',
        (v_proposal.payload ->> 'trade_date')::date, (v_proposal.payload ->> 'units')::numeric,
        (v_proposal.payload ->> 'price')::numeric, coalesce((v_proposal.payload ->> 'fees')::numeric, 0),
        coalesce((v_proposal.payload ->> 'tax_withheld')::numeric, 0), (v_proposal.payload ->> 'traded_at')::timestamptz,
        (v_proposal.payload ->> 'funds_account_id')::uuid,
        case when v_proposal.payload ->> 'source' = 'statement' then 'statement' else 'bot' end, v_proposal.id, v_proposal.member_id,
        (v_proposal.payload ->> 'expected_version')::integer,
        coalesce((v_proposal.payload ->> 'tax_to_confirm')::boolean, false));
    end if;
    if coalesce((v_trade ->> 'ok')::boolean, false) then
      v_result := jsonb_build_object('kind', v_proposal.kind, 'effect', v_trade);
      update public.bot_proposals set status = 'applied', decided_at = v_now, result = v_result where id = v_proposal.id;
      return jsonb_build_object('outcome', 'applied') || v_result;
    end if;
    v_result := jsonb_build_object('kind', v_proposal.kind, 'error', v_trade ->> 'error');
    update public.bot_proposals set status = 'expired', decided_at = v_now, result = v_result where id = v_proposal.id;
    if v_trade ->> 'error' = 'stale' then
      return jsonb_build_object('outcome', 'stale', 'kind', v_proposal.kind);
    end if;
    return jsonb_build_object('outcome', 'refused', 'kind', v_proposal.kind, 'error', v_trade ->> 'error');
  end if;

  if v_proposal.kind = 'account_balances' then
    for v_item in select value from jsonb_array_elements(coalesce(v_proposal.payload -> 'items', '[]'::jsonb)) loop
      v_new := (v_item ->> 'new_balance')::numeric;
      select * into v_account
      from public.accounts a
      where a.id = (v_item ->> 'account_id')::uuid
        and a.household_id = v_proposal.household_id
        and a.archived_at is null
      for update;
      -- A fixed deposit's or PPF account's balance is worked out, never
      -- entered: confirming one would move a PPF passbook's day past the
      -- deposits since and drop them (SHR-416).
      if not found or v_account.type = 'fd' or v_account.scheme is not null or v_new is null then
        v_skipped := v_skipped || jsonb_build_object('account_id', v_item -> 'account_id', 'name', v_item -> 'name', 'reason', 'unavailable');
        continue;
      end if;
      if v_account.balance is distinct from (v_item ->> 'old_balance')::numeric then
        v_skipped := v_skipped || jsonb_build_object(
          'account_id', v_account.id, 'name', v_account.name, 'type', v_account.type, 'currency', v_account.currency,
          'reason', 'changed', 'balance', v_account.balance);
        continue;
      end if;
      update public.accounts
      set balance = v_new, balance_as_of = v_now, updated_at = v_now
      where id = v_account.id;
      v_applied := v_applied || jsonb_build_object(
        'account_id', v_account.id, 'name', v_account.name, 'type', v_account.type, 'currency', v_account.currency,
        'old_balance', v_account.balance, 'new_balance', v_new);
    end loop;

  elsif v_proposal.kind = 'goal_contribution' then
    select * into v_goal
    from public.goals g
    where g.id = (v_proposal.payload ->> 'goal_id')::uuid
      and g.household_id = v_proposal.household_id;
    if not found or coalesce((v_proposal.payload ->> 'amount')::numeric, 0) <= 0 then
      v_skipped := v_skipped || jsonb_build_object('goal_id', v_proposal.payload -> 'goal_id', 'reason', 'unavailable');
    else
      -- Keyed like the bot's direct writes used to be, so a contribution the
      -- bot recorded before this migration for the same message is not
      -- recorded a second time.
      insert into public.goal_contributions (goal_id, amount, occurred_at, source, source_ref)
      values (
        v_goal.id,
        (v_proposal.payload ->> 'amount')::numeric,
        coalesce((v_proposal.payload ->> 'occurred_at')::date, public.household_today(v_now)),
        'telegram',
        coalesce(v_proposal.source_ref, v_proposal.id::text)
      )
      on conflict (goal_id, source, source_ref) where source_ref is not null do nothing;
      get diagnostics v_inserted = row_count;
      v_applied := v_applied || jsonb_build_object(
        'goal_id', v_goal.id, 'name', v_goal.name,
        'amount', (v_proposal.payload ->> 'amount')::numeric,
        'occurred_at', coalesce((v_proposal.payload ->> 'occurred_at')::date, public.household_today(v_now)),
        'already_recorded', v_inserted = 0);
    end if;

  elsif v_proposal.kind = 'autopay_payment' then
    v_amount := (v_proposal.payload ->> 'amount')::numeric;
    v_due := (v_proposal.payload ->> 'due_date')::date;
    -- Locked, so two members confirming the same bill at the same moment
    -- record it once: the second waits here, then finds the first's.
    select * into v_recurring
    from public.recurring r
    where r.id = (v_proposal.payload ->> 'recurring_id')::uuid
      and r.household_id = v_proposal.household_id
    for update;
    if not found or v_recurring.account_id is null or v_amount is null or v_amount <= 0 or v_due is null then
      v_skipped := v_skipped || jsonb_build_object('recurring_id', v_proposal.payload -> 'recurring_id', 'name', v_proposal.payload -> 'name', 'reason', 'unavailable');
    elsif v_recurring.active is false or v_recurring.autopay is not true then
      -- No longer on autopay, or stopped, since it was asked: nothing is
      -- recorded (the outside review, D-05), and the morning check will not
      -- ask about it again, so this question and every other member's copy
      -- of it are closed. Left open, they would wait all cycle and make every
      -- bare "yes" ambiguous (the fresh review of the second group).
      v_result := jsonb_build_object('kind', v_proposal.kind, 'applied', '[]'::jsonb,
        'skipped', jsonb_build_array(jsonb_build_object('recurring_id', v_recurring.id, 'name', v_recurring.name, 'reason', 'not_autopay')));
      update public.bot_proposals p
      set status = 'expired', decided_at = v_now, result = v_result
      where p.household_id = v_proposal.household_id
        and p.kind = 'autopay_payment'
        and p.status = 'proposed'
        and p.payload ->> 'recurring_id' = v_recurring.id::text
        and p.payload ->> 'due_date' = v_due::text;
      return jsonb_build_object('outcome', 'not_autopay') || v_result;
    elsif (v_proposal.payload ? 'account_id' and v_recurring.account_id::text is distinct from v_proposal.payload ->> 'account_id')
       or (v_proposal.payload ? 'account_id' and v_recurring.category_id::text is distinct from v_proposal.payload ->> 'category_id') then
      -- Moved to another account or category since it was asked. The "yes"
      -- was to the question as shown, so nothing is recorded (D-05). A
      -- question saved before the account was kept with it (no account_id)
      -- is checked as before. Left open rather than decided: the morning
      -- check asks again about the bill as it is now, and that question's
      -- "yes" records it. Deciding it here left the cycle unasked, and the
      -- payment unrecorded, after the likeliest reason for the change: the
      -- question named the wrong account.
      return jsonb_build_object('outcome', 'changed', 'kind', v_proposal.kind, 'applied', '[]'::jsonb,
        'skipped', jsonb_build_array(jsonb_build_object('recurring_id', v_recurring.id, 'name', v_recurring.name, 'reason', 'changed')));
    else
      -- Recorded already: confirmed by someone else, or logged another way
      -- (a pasted bank SMS, the app). Same match as the bot's own check: the
      -- bill's account and category, an amount within 20%, a few days either
      -- side of the due date.
      select t.id into v_tx
      from public.transactions t
      where t.household_id = v_recurring.household_id
        and t.account_id = v_recurring.account_id
        and (v_recurring.category_id is null or t.category_id = v_recurring.category_id)
        and t.occurred_at between v_due - 5 and v_due + 5
        and abs(abs(t.amount) - v_amount) <= v_amount * 0.2
      order by abs(t.occurred_at - v_due), t.created_at
      limit 1;
      if v_tx is null then
        insert into public.transactions
          (household_id, account_id, category_id, owner_member_id, is_shared, amount, currency, kind, merchant, note, occurred_at, needs_review)
        values (
          v_recurring.household_id, v_recurring.account_id, v_recurring.category_id, v_recurring.owner_member_id, v_recurring.is_shared,
          -v_amount, 'AED', 'expense', v_recurring.name, 'Autopay, confirmed on Telegram', v_due, false
        )
        returning id into v_tx;
        v_inserted := 1;
      else
        v_inserted := 0;
      end if;
      v_applied := v_applied || jsonb_build_object(
        'recurring_id', v_recurring.id, 'name', v_recurring.name, 'transaction_id', v_tx,
        'amount', v_amount, 'occurred_at', v_due, 'next_due', v_proposal.payload -> 'next_due',
        'already_recorded', v_inserted = 0);
      -- The same question asked of another member is answered now.
      update public.bot_proposals p
      set status = 'expired', decided_at = v_now
      where p.household_id = v_proposal.household_id
        and p.kind = 'autopay_payment'
        and p.status = 'proposed'
        and p.id <> v_proposal.id
        and p.payload ->> 'recurring_id' = v_recurring.id::text
        and p.payload ->> 'due_date' = v_due::text;
    end if;

  elsif v_proposal.kind = 'transfer' then
    v_amount := round((v_proposal.payload ->> 'amount')::numeric, 2);
    v_day := (v_proposal.payload ->> 'occurred_at')::date;
    v_note := nullif(btrim(v_proposal.payload ->> 'note'), '');
    -- Two members confirming the same transfer at once each found none and
    -- recorded one. Locking both accounts, always in the same order, makes
    -- the second wait and then find the first's (the outside review, D-03).
    perform 1 from public.accounts a
    where a.household_id = v_proposal.household_id
      and a.id in ((v_proposal.payload ->> 'from_account_id')::uuid, (v_proposal.payload ->> 'to_account_id')::uuid)
    order by a.id
    for update;
    select * into v_from from public.accounts a
    where a.id = (v_proposal.payload ->> 'from_account_id')::uuid and a.household_id = v_proposal.household_id and a.archived_at is null;
    select * into v_to from public.accounts a
    where a.id = (v_proposal.payload ->> 'to_account_id')::uuid and a.household_id = v_proposal.household_id and a.archived_at is null;
    if v_from.id is null or v_to.id is null or v_from.id = v_to.id or v_amount is null or v_amount <= 0 or v_day is null then
      v_skipped := v_skipped || jsonb_build_object('name', v_proposal.payload -> 'from_name', 'reason', 'unavailable');
    else
      -- Recorded already: a transfer between these two accounts, for this
      -- amount, within the four days the app's own matching allows.
      select l.id into v_link
      from public.transaction_links l
      join public.transactions o on o.id = l.from_transaction_id
      join public.transactions i on i.id = l.to_transaction_id
      where l.kind = 'transfer' and l.household_id = v_proposal.household_id
        and o.account_id = v_from.id and i.account_id = v_to.id and i.amount = v_amount
        and o.occurred_at between v_day - 4 and v_day + 4
      limit 1;
      if v_link is not null then
        v_applied := v_applied || jsonb_build_object(
          'from_name', v_from.name, 'to_name', v_to.name, 'amount', v_amount, 'occurred_at', v_day, 'already_recorded', true);
      else
        -- A side already in the ledger as an ordinary record (the card
        -- payment pasted from the bank's SMS as an expense, the money
        -- arriving as income) becomes that side, rather than a second copy of
        -- it. Only a record nothing else is linked to, and never a split one.
        select t.id into v_out from public.transactions t
        where t.household_id = v_proposal.household_id and t.account_id = v_from.id and t.kind = 'expense'
          and t.amount = -v_amount and not t.is_split and t.occurred_at between v_day - 4 and v_day + 4
          and not exists (select 1 from public.transaction_links l where l.from_transaction_id = t.id or l.to_transaction_id = t.id)
        order by abs(t.occurred_at - v_day), t.created_at
        limit 1;
        select t.id into v_in from public.transactions t
        where t.household_id = v_proposal.household_id and t.account_id = v_to.id and t.kind = 'income'
          and t.amount = v_amount and not t.is_split and t.occurred_at between v_day - 4 and v_day + 4
          and not exists (select 1 from public.transaction_links l where l.from_transaction_id = t.id or l.to_transaction_id = t.id)
        order by abs(t.occurred_at - v_day), t.created_at
        limit 1;
        v_joined_out := v_out is not null;
        v_joined_in := v_in is not null;

        if v_joined_out then
          update public.transactions set kind = 'transfer', category_id = null where id = v_out;
          insert into public.transaction_edits (transaction_id, field, old_value, new_value) values (v_out, 'kind', 'Expense', 'Transfer');
        else
          insert into public.transactions (household_id, account_id, amount, currency, kind, note, occurred_at, is_shared, owner_member_id, needs_review)
          values (v_proposal.household_id, v_from.id, -v_amount, 'AED', 'transfer', coalesce(v_note, 'Transfer, confirmed on Telegram'), v_day, true, null, false)
          returning id into v_out;
        end if;
        if v_joined_in then
          update public.transactions set kind = 'transfer', category_id = null where id = v_in;
          insert into public.transaction_edits (transaction_id, field, old_value, new_value) values (v_in, 'kind', 'Income', 'Transfer');
        else
          insert into public.transactions (household_id, account_id, amount, currency, kind, note, occurred_at, is_shared, owner_member_id, needs_review)
          values (v_proposal.household_id, v_to.id, v_amount, 'AED', 'transfer', coalesce(v_note, 'Transfer, confirmed on Telegram'), v_day, true, null, false)
          returning id into v_in;
        end if;
        insert into public.transaction_links (household_id, kind, from_transaction_id, to_transaction_id)
        values (v_proposal.household_id, 'transfer', v_out, v_in);

        v_applied := v_applied || jsonb_build_object(
          'from_name', v_from.name, 'to_name', v_to.name, 'amount', v_amount, 'occurred_at', v_day,
          'joined_out', v_joined_out, 'joined_in', v_joined_in, 'already_recorded', false);
      end if;
    end if;
  end if;

  v_result := jsonb_build_object('kind', v_proposal.kind, 'applied', v_applied, 'skipped', v_skipped);
  update public.bot_proposals
  set status = 'applied', decided_at = v_now, result = v_result
  where id = v_proposal.id;
  return jsonb_build_object('outcome', 'applied') || v_result;
end;
$$;

revoke execute on function apply_bot_proposal(uuid, uuid) from public, anon, authenticated;
grant execute on function apply_bot_proposal(uuid, uuid) to service_role;
