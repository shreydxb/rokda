-- A new debt saved again after its answer was lost is saved once (SHR-457).
--
-- The app names a new debt when its drawer opens (p_new_debt_id), as it
-- names a new transfer. The loan account made with the debt takes the same
-- id, so a save sent again finds both and writes the form as it now stands
-- onto them; an account the first try made and this one no longer wants is
-- removed. Without p_new_debt_id, a debt is added as before.
--
-- A typed balance already on the account counts as written: the first try
-- put it there, for a new debt and an edited one alike.
--
-- save_debt is as in 20261221081003_one_write_edits but for that and the new
-- last parameter, which changes its signature, so the old one is dropped. No
-- SQL function calls it.
drop function public.save_debt(uuid, jsonb, boolean, numeric, numeric);
create function public.save_debt(
  p_debt_id uuid,
  p_debt jsonb,
  p_new_account boolean default false,
  p_balance numeric default null,
  p_opened_balance numeric default null,
  p_new_debt_id uuid default null
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_fields constant text[] := array['household_id', 'name', 'note', 'balance', 'original_amount', 'apr_pct', 'minimum_payment',
                                    'is_shared', 'owner_member_id', 'account_id', 'payment_category_id'];
  v_unknown text;
  v_missing text;
  v_debt debts;
  v_id uuid := p_debt_id;
  v_was uuid;
begin
  select string_agg(k, ', ') into v_unknown from jsonb_object_keys(p_debt) k where k <> all (v_fields);
  if v_unknown is not null then
    raise exception 'save_debt does not write %', v_unknown using errcode = '22023';
  end if;
  -- A field left out would be saved empty, so each is sent, null if it has none.
  select string_agg(f, ', ') into v_missing from unnest(v_fields) f where not p_debt ? f;
  if v_missing is not null then
    raise exception 'save_debt needs %', v_missing using errcode = '22023';
  end if;
  v_debt := jsonb_populate_record(null::debts, p_debt);

  if p_new_debt_id is not null then
    -- A second try waits for a first still being written, then finds it.
    perform pg_advisory_xact_lock(hashtextextended(p_new_debt_id::text, 0));
    select id, account_id into v_id, v_was from debts where id = p_new_debt_id and household_id = v_debt.household_id;
  end if;

  if p_new_account then
    insert into accounts (id, household_id, name, type, currency, balance, is_shared, owner_member_id, balance_as_of)
    values (coalesce(p_new_debt_id, gen_random_uuid()), v_debt.household_id, v_debt.name, 'loan', 'AED', v_debt.balance, v_debt.is_shared,
            case when v_debt.is_shared then null else v_debt.owner_member_id end, now())
    on conflict (id) do update
       set name = excluded.name, balance = excluded.balance, is_shared = excluded.is_shared,
           owner_member_id = excluded.owner_member_id, balance_as_of = excluded.balance_as_of
    returning id into v_debt.account_id;
  elsif p_balance is not null then
    update accounts
       set balance = p_balance, balance_as_of = now()
     where id = v_debt.account_id and balance in (p_opened_balance, round(p_balance, 2));
    if not found then
      return false;
    end if;
  end if;

  if v_id is null then
    insert into debts (id, household_id, name, note, balance, original_amount, apr_pct, minimum_payment,
                       is_shared, owner_member_id, account_id, payment_category_id)
    values (coalesce(p_new_debt_id, gen_random_uuid()), v_debt.household_id, v_debt.name, v_debt.note, v_debt.balance, v_debt.original_amount, v_debt.apr_pct, v_debt.minimum_payment,
            v_debt.is_shared, v_debt.owner_member_id, v_debt.account_id, v_debt.payment_category_id);
  else
    update debts
       set household_id = v_debt.household_id, name = v_debt.name, note = v_debt.note, balance = v_debt.balance,
           original_amount = v_debt.original_amount, apr_pct = v_debt.apr_pct, minimum_payment = v_debt.minimum_payment,
           is_shared = v_debt.is_shared, owner_member_id = v_debt.owner_member_id, account_id = v_debt.account_id,
           payment_category_id = v_debt.payment_category_id
     where id = v_id;
    -- Deleted, or not this caller's to change: the balance above isn't kept.
    if not found then
      raise exception 'debt % not found', v_id using errcode = 'P0002';
    end if;
    -- Only an account the first try made has the new debt's id.
    if v_was = p_new_debt_id and v_debt.account_id is distinct from v_was then
      delete from accounts where id = v_was;
    end if;
  end if;
  return true;
end;
$$;

revoke execute on function public.save_debt(uuid, jsonb, boolean, numeric, numeric, uuid) from public, anon;
grant execute on function public.save_debt(uuid, jsonb, boolean, numeric, numeric, uuid) to authenticated;
