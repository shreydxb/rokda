-- A new transfer saved again after its answer was lost is recorded once
-- (SHR-431; review pass 4, finding 3 in SHR-411).
--
-- The app names a new transfer when its form opens (p_transfer_id, which
-- becomes its link's id), as it names a new trade or dividend. A save sent
-- again finds the pair the first one wrote and writes the form as it now
-- stands onto it, as the transaction editor's retry does for a record,
-- after the same checks as a first save; nothing more is inserted. Without
-- p_transfer_id, a transfer is recorded as before.
--
-- record_transfer is as in 20261204190906_ppf_accounts but for the new last
-- parameter, which changes its signature, so the old one is dropped. No SQL
-- function calls it.
drop function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric);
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
  p_native_amount numeric default null,
  p_transfer_id uuid default null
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
  v_note text := nullif(btrim(p_note), '');
  v_on date := coalesce(p_occurred_at, household_today());
  v_shared boolean := coalesce(p_is_shared, true);
  v_owner uuid := case when coalesce(p_is_shared, true) then null else p_owner_member_id end;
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

  -- Saved already: the same pair, written as asked now. A link this caller
  -- can't see, or that isn't this household's transfer, isn't found, and
  -- the insert below refuses its id.
  if p_transfer_id is not null then
    select from_transaction_id, to_transaction_id into v_out, v_in
      from transaction_links where id = p_transfer_id and kind = 'transfer' and household_id = p_household_id;
    if found then
      perform 1 from transactions where id in (v_out, v_in) for update;
      update transactions set account_id = p_from_account_id, amount = -v_amount, currency = v_currency, native_amount = -v_native,
             note = v_note, occurred_at = v_on, is_shared = v_shared, owner_member_id = v_owner
       where id = v_out;
      update transactions set account_id = p_to_account_id, amount = v_amount, currency = v_currency, native_amount = v_native,
             note = v_note, occurred_at = v_on, is_shared = v_shared, owner_member_id = v_owner
       where id = v_in;
      return jsonb_build_object('link_id', p_transfer_id, 'from_transaction_id', v_out, 'to_transaction_id', v_in);
    end if;
  end if;

  insert into transactions (household_id, account_id, amount, currency, native_amount, kind, note, occurred_at, is_shared, owner_member_id)
  values (p_household_id, p_from_account_id, -v_amount, v_currency, -v_native, 'transfer', v_note, v_on, v_shared, v_owner)
  returning id into v_out;

  insert into transactions (household_id, account_id, amount, currency, native_amount, kind, note, occurred_at, is_shared, owner_member_id)
  values (p_household_id, p_to_account_id, v_amount, v_currency, v_native, 'transfer', v_note, v_on, v_shared, v_owner)
  returning id into v_in;

  insert into transaction_links (id, household_id, kind, from_transaction_id, to_transaction_id)
  values (coalesce(p_transfer_id, gen_random_uuid()), p_household_id, 'transfer', v_out, v_in)
  returning id into v_link;

  return jsonb_build_object('link_id', v_link, 'from_transaction_id', v_out, 'to_transaction_id', v_in);
end;
$$;

revoke execute on function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric, uuid) from public, anon;
grant execute on function public.record_transfer(uuid, uuid, uuid, numeric, date, text, boolean, uuid, text, numeric, uuid) to authenticated, service_role;
