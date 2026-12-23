-- A new transfer saved again while its first save is still running finds that
-- save's pair (SHR-456). Neither save could see the other's, so the second
-- went on to insert, and the link's id refused it with a raw database error.
-- The second now waits for the first, as save_debt's does.
--
-- record_transfer is as in 20261219151204_transfer_named_on_open but for the
-- lock; its signature and grants stay.
create or replace function public.record_transfer(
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
    -- A second try waits for a first still being written, then finds it.
    perform pg_advisory_xact_lock(hashtextextended(p_transfer_id::text, 0));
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

-- Written and shown nowhere, by the app or the bot; every stored one is blank
-- (docs/decisions.md, "A goal contribution's note is unused"; SHR-465).
alter table public.goal_contributions drop column note;
