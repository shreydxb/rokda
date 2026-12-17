-- A PPF account kept by its rules, not by hand (docs/decisions.md, "A PPF
-- account is kept by its rules"). Its balance was a figure typed in once a year:
-- a deposit did not raise it and the interest it earns never showed, so net
-- worth trailed it all year. Now:
--
-- * The passbook is the anchor. principal is the balance the passbook showed
--   on balance_as_of's day, confirmed by hand as any balance is.
-- * Deposits move it. A deposit is a transfer into the account (from a bank
--   account, in rupees), and a transfer out of it is a withdrawal; each
--   changes the balance from its day on.
-- * Interest is worked out as the scheme works it: each month earns
--   rate / 12 on its balance after the 5th (the deposits made by the 5th
--   count; a withdrawal later in the month is not looked for), and the year's
--   interest is added on 31 March. Months are counted once they end. The anchor's own
--   financial year is counted from 1 April at the anchor's balance, which
--   holds when the year's deposit is made in April, before the passbook is
--   read; the next passbook balance corrects any drift, and a change in the
--   rate from the government is entered on the account.
-- * Interest stops at maturity (maturity_date): what the last year earned is
--   added then. An account held from abroad cannot be extended, so nothing
--   is assumed after it.
-- * The interest earned this financial year and not yet added is in the
--   balance (net worth counts it, as an FD's does) and on its own in
--   interest_building, so the app can say what part of it is still to come.
--
-- The value is recomputed whenever the account is written (the trigger every
-- account already has), whenever a transaction on it changes, and daily by
-- fd-accrual, which now touches PPF accounts as well as FDs.
--
-- Transfers can be in rupees: record_transfer and update_transfer take the
-- amount in the accounts' currency as well, and keep it on both sides. And a
-- bill can be a transfer (recurring.transfer_to_account_id), so the yearly
-- deposit's Mark paid records bank -> PPF rather than spending.

-- ---------------------------------------------------------------------------
-- 1. The PPF account
-- ---------------------------------------------------------------------------

alter table accounts
  add column scheme text,
  add constraint accounts_scheme_check check (scheme is null or scheme = 'ppf'),
  add column interest_building numeric(16, 2);

comment on column accounts.scheme is
  'A savings scheme whose balance the database keeps by its rules: ppf. Null for every other account.';
comment on column accounts.interest_building is
  'A PPF account''s interest earned this financial year and not yet added (it is added on 31 March); part of its balance.';

-- The PPF balance on p_today, from the passbook's p_anchor on p_anchor_day,
-- the account's deposits and withdrawals since, and the yearly rate, earning
-- nothing from p_maturity on (null: no maturity entered).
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
  -- Months are counted once they end, and none from maturity on.
  v_this_month date := least(date_trunc('month', p_today)::date, coalesce(date_trunc('month', p_maturity)::date, 'infinity'::date));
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

revoke execute on function private.ppf_value(uuid, numeric, date, numeric, date, date) from public, anon, authenticated;

-- The trigger every account has, with the PPF's value beside the FD's.
create or replace function public.compute_account_derived_fields()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- Dubai's day, not current_date (UTC): see household_today().
  v_today date := household_today();
  v_inr_per_aed numeric;
  v_days_total numeric;
  v_accrual_days numeric;
  v_years numeric;
  v_periods_per_year numeric;
begin
  if new.type = 'fd' and new.principal is not null and new.interest_rate_pct is not null
     and new.opened_date is not null and new.maturity_date is not null then
    v_days_total := greatest(new.maturity_date - new.opened_date, 0);
    v_accrual_days := least(greatest(v_today - new.opened_date, 0), v_days_total);
    v_years := v_accrual_days / 365.0;

    if new.compounding = 'monthly' then v_periods_per_year := 12;
    elsif new.compounding = 'quarterly' then v_periods_per_year := 4;
    elsif new.compounding = 'half_yearly' then v_periods_per_year := 2;
    elsif new.compounding = 'annually' then v_periods_per_year := 1;
    else v_periods_per_year := null;
    end if;

    if v_periods_per_year is null then
      new.balance := round(new.principal * (1 + (new.interest_rate_pct / 100.0) * v_years), 2);
    else
      new.balance := round(
        (new.principal * power(
          (1 + (new.interest_rate_pct / 100.0) / v_periods_per_year)::double precision,
          (v_periods_per_year * v_years)::double precision
        ))::numeric,
        2
      );
    end if;

    new.fd_status := case when v_today >= new.maturity_date then 'matured' else 'active' end;
  end if;

  -- A PPF account kept by its rules, from its passbook (private.ppf_value).
  if new.scheme = 'ppf' and new.principal is not null and new.interest_rate_pct is not null and new.balance_as_of is not null then
    select v.balance, v.building into new.balance, new.interest_building
    from private.ppf_value(new.id, new.principal, (new.balance_as_of at time zone 'Asia/Dubai')::date, new.interest_rate_pct, v_today, new.maturity_date) v;
  elsif new.scheme is null then
    new.interest_building := null;
  end if;

  if new.currency = 'AED' then
    new.balance_aed := new.balance;
  elsif new.currency = 'USD' then
    new.balance_aed := round(new.balance * 3.6725, 2);
  elsif new.currency = 'INR' then
    select inr_per_aed into v_inr_per_aed from households where id = new.household_id;
    new.balance_aed := case when v_inr_per_aed is not null and v_inr_per_aed > 0 then round(new.balance / v_inr_per_aed, 2) else null end;
  else
    new.balance_aed := null;
  end if;

  -- updated_at is when the account was last written to directly. A row
  -- re-valued from inside another trigger (accounts_follow_inr_rate, when the
  -- rupee rate moves, or a PPF account when a transaction on it changes) was
  -- not edited, so it keeps the time it had. The only other trigger-side write
  -- is a removed member's accounts losing their owner (the foreign key's ON
  -- DELETE SET NULL), which is not an edit either. A future trigger that edits
  -- accounts for real would have to set updated_at itself.
  if pg_trigger_depth() <= 1 then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- A deposit or withdrawal written, changed or removed re-values its PPF
-- account at once, rather than at the next daily run.
create or replace function private.revalue_ppf_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new uuid;
  v_old uuid;
begin
  if tg_op <> 'DELETE' then
    v_new := new.account_id;
  end if;
  if tg_op <> 'INSERT' then
    v_old := old.account_id;
  end if;
  update public.accounts set scheme = scheme
  where scheme = 'ppf' and id in (v_new, v_old);
  return null;
end;
$$;

revoke execute on function private.revalue_ppf_accounts() from public, anon, authenticated;

create trigger transactions_revalue_ppf
  after insert or update of amount, native_amount, occurred_at, account_id, kind or delete on transactions
  for each row execute function private.revalue_ppf_accounts();

-- ---------------------------------------------------------------------------
-- 2. A bill that is a transfer
-- ---------------------------------------------------------------------------

alter table recurring
  add column transfer_to_account_id uuid,
  add constraint recurring_transfer_to_account_fkey
    foreign key (household_id, transfer_to_account_id) references accounts (household_id, id) on delete set null (transfer_to_account_id);

create index recurring_household_transfer_to_idx on recurring (household_id, transfer_to_account_id);

comment on column recurring.transfer_to_account_id is
  'For a bill that moves money between the household''s own accounts (a PPF deposit): the account it goes into, from account_id. Its Mark paid records a transfer, not spending.';

-- ---------------------------------------------------------------------------
-- 3. Transfers in rupees
-- ---------------------------------------------------------------------------

-- A transfer between two rupee accounts keeps its rupee amount on both sides
-- (native_amount, currency INR); amount stays the dirhams, which every total
-- adds up and both sides still match to the cent. Without p_currency, a
-- transfer is in dirhams as before.
drop function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid);
create function public.record_transfer(
  p_household_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_occurred_at date,
  p_note text default null,
  p_is_shared boolean default true,
  p_owner_member_id uuid default null,
  p_currency text default null,
  p_native_amount numeric default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_out uuid;
  v_in uuid;
  v_link uuid;
  v_amount numeric := round(abs(coalesce(p_amount, 0)), 2);
  v_currency text := coalesce(nullif(upper(btrim(p_currency)), ''), 'AED');
  v_native numeric := case when coalesce(nullif(upper(btrim(p_currency)), ''), 'AED') = 'AED' then null else round(abs(p_native_amount), 2) end;
begin
  if v_amount = 0 then
    raise exception 'an amount is required' using errcode = '22023';
  end if;
  if v_currency <> 'AED' and coalesce(v_native, 0) = 0 then
    raise exception 'a transfer in % needs its amount in %', v_currency, v_currency using errcode = '22023';
  end if;
  if p_from_account_id is null or p_to_account_id is null or p_from_account_id = p_to_account_id then
    raise exception 'a transfer needs two different accounts' using errcode = '22023';
  end if;
  if not exists (select 1 from accounts where id = p_from_account_id and household_id = p_household_id)
     or not exists (select 1 from accounts where id = p_to_account_id and household_id = p_household_id) then
    raise exception 'both accounts must belong to this household' using errcode = '42501';
  end if;

  insert into transactions (household_id, account_id, amount, currency, native_amount, kind, note, occurred_at, is_shared, owner_member_id)
  values (p_household_id, p_from_account_id, -v_amount, v_currency, -v_native, 'transfer', nullif(btrim(p_note), ''), coalesce(p_occurred_at, household_today()),
          coalesce(p_is_shared, true), case when coalesce(p_is_shared, true) then null else p_owner_member_id end)
  returning id into v_out;

  insert into transactions (household_id, account_id, amount, currency, native_amount, kind, note, occurred_at, is_shared, owner_member_id)
  values (p_household_id, p_to_account_id, v_amount, v_currency, v_native, 'transfer', nullif(btrim(p_note), ''), coalesce(p_occurred_at, household_today()),
          coalesce(p_is_shared, true), case when coalesce(p_is_shared, true) then null else p_owner_member_id end)
  returning id into v_in;

  insert into transaction_links (household_id, kind, from_transaction_id, to_transaction_id)
  values (p_household_id, 'transfer', v_out, v_in)
  returning id into v_link;

  return jsonb_build_object('link_id', v_link, 'from_transaction_id', v_out, 'to_transaction_id', v_in);
end;
$$;

revoke execute on function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric) from public, anon;
grant execute on function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric) to authenticated, service_role;

-- Editing a rupee transfer's amount sets both its dirhams and its rupees;
-- without p_native_amount, a dirham transfer is edited as before.
drop function public.update_transfer(uuid, numeric, date, text);
create function public.update_transfer(p_link_id uuid, p_amount numeric, p_occurred_at date, p_note text default null, p_native_amount numeric default null)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_link transaction_links;
  v_amount numeric := round(abs(coalesce(p_amount, 0)), 2);
  v_native numeric := round(abs(p_native_amount), 2);
begin
  if v_amount = 0 then
    raise exception 'an amount is required' using errcode = '22023';
  end if;
  -- The link has no update policy, so it is read plainly; its two
  -- transactions are locked instead.
  select * into v_link from transaction_links where id = p_link_id and kind = 'transfer';
  if not found then
    raise exception 'transfer % not found', p_link_id using errcode = 'P0002';
  end if;
  perform 1 from transactions where id in (v_link.from_transaction_id, v_link.to_transaction_id) for update;
  update transactions set amount = -v_amount, native_amount = case when v_native is null then native_amount else -v_native end,
         occurred_at = coalesce(p_occurred_at, occurred_at), note = nullif(btrim(p_note), '')
   where id = v_link.from_transaction_id;
  update transactions set amount = v_amount, native_amount = coalesce(v_native, native_amount),
         occurred_at = coalesce(p_occurred_at, occurred_at), note = nullif(btrim(p_note), '')
   where id = v_link.to_transaction_id;
end;
$$;

revoke execute on function public.update_transfer(uuid, numeric, date, text, numeric) from public, anon;
grant execute on function public.update_transfer(uuid, numeric, date, text, numeric) to authenticated, service_role;
