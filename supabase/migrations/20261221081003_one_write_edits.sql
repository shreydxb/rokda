-- Two editors' saves, each in one write (SHR-434; review pass 4, findings 5
-- and 6 in SHR-411).
--
-- The transaction editor removed a refund's link, or a record's split, in
-- one request and wrote the record in the next; the debt editor wrote the
-- loan account's new balance (or made its account) in one request and the
-- debt's terms in the next. A refused second request left the first done,
-- and trying again failed against it. Each function here makes the whole
-- save one statement, so a refusal anywhere leaves everything as it was.
--
-- Both run as the caller, so the tables' policies decide what they may
-- touch, as they did for the requests these replace. Each refuses a field
-- its editor doesn't send, so a field added to an editor without being
-- added here fails loudly rather than being dropped. update_transaction
-- leaves a field left out as it is; save_debt saves the whole debt, so it
-- needs every field.

-- The record as the editor sends it, after removing the refund link or the
-- split the edit gives up, if any. A field left out is left as it is.
create function public.update_transaction(
  p_id uuid,
  p_row jsonb,
  p_unlink_id uuid default null,
  p_unsplit boolean default false
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_unknown text;
begin
  select string_agg(k, ', ') into v_unknown
  from jsonb_object_keys(p_row) k
  where k not in ('household_id', 'account_id', 'category_id', 'amount', 'kind', 'currency', 'native_amount', 'aed_estimated',
                  'merchant', 'note', 'occurred_at', 'is_shared', 'owner_member_id', 'needs_review', 'covers_months');
  if v_unknown is not null then
    raise exception 'update_transaction does not write %', v_unknown using errcode = '22023';
  end if;

  -- In the order the requests ran: the database refuses a linked refund's
  -- change of type, and a split record's category, until these are gone.
  if p_unlink_id is not null then
    -- Only this record's own link, as the refund it returns.
    if not exists (select 1 from transaction_links where id = p_unlink_id and kind = 'refund' and to_transaction_id = p_id) then
      raise exception 'refund link % not found for transaction %', p_unlink_id, p_id using errcode = 'P0002';
    end if;
    perform unlink_refund(p_unlink_id);
  end if;
  if p_unsplit then
    perform unsplit_transaction(p_id, (p_row ->> 'category_id')::uuid);
  end if;

  update transactions t
     set (household_id, account_id, category_id, amount, kind, currency, native_amount, aed_estimated,
          merchant, note, occurred_at, is_shared, owner_member_id, needs_review, covers_months)
       = (select r.household_id, r.account_id, r.category_id, r.amount, r.kind, r.currency, r.native_amount, r.aed_estimated,
                 r.merchant, r.note, r.occurred_at, r.is_shared, r.owner_member_id, r.needs_review, r.covers_months
            from jsonb_populate_record(t, p_row) r)
   where t.id = p_id;
  -- Deleted, or not this caller's to change: nothing above is kept.
  if not found then
    raise exception 'transaction % not found', p_id using errcode = 'P0002';
  end if;
end;
$$;

-- A debt with its terms, and its loan account's balance with it.
-- p_new_account makes the loan account from the debt's own name, balance
-- and owner, and links the debt to it. p_balance writes a new balance to the
-- linked account, only over p_opened_balance, the one the editor showed;
-- when that has changed, nothing is written and the answer is false.
create function public.save_debt(
  p_debt_id uuid,
  p_debt jsonb,
  p_new_account boolean default false,
  p_balance numeric default null,
  p_opened_balance numeric default null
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
  v_account uuid;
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

  if p_new_account then
    insert into accounts (household_id, name, type, currency, balance, is_shared, owner_member_id, balance_as_of)
    values (v_debt.household_id, v_debt.name, 'loan', 'AED', v_debt.balance, v_debt.is_shared,
            case when v_debt.is_shared then null else v_debt.owner_member_id end, now())
    returning id into v_account;
    v_debt.account_id := v_account;
  elsif p_balance is not null then
    update accounts
       set balance = p_balance, balance_as_of = now()
     where id = v_debt.account_id and balance = p_opened_balance;
    if not found then
      return false;
    end if;
  end if;

  if p_debt_id is null then
    insert into debts (household_id, name, note, balance, original_amount, apr_pct, minimum_payment,
                       is_shared, owner_member_id, account_id, payment_category_id)
    values (v_debt.household_id, v_debt.name, v_debt.note, v_debt.balance, v_debt.original_amount, v_debt.apr_pct, v_debt.minimum_payment,
            v_debt.is_shared, v_debt.owner_member_id, v_debt.account_id, v_debt.payment_category_id);
  else
    update debts
       set household_id = v_debt.household_id, name = v_debt.name, note = v_debt.note, balance = v_debt.balance,
           original_amount = v_debt.original_amount, apr_pct = v_debt.apr_pct, minimum_payment = v_debt.minimum_payment,
           is_shared = v_debt.is_shared, owner_member_id = v_debt.owner_member_id, account_id = v_debt.account_id,
           payment_category_id = v_debt.payment_category_id
     where id = p_debt_id;
    -- Deleted, or not this caller's to change: the balance above isn't kept.
    if not found then
      raise exception 'debt % not found', p_debt_id using errcode = 'P0002';
    end if;
  end if;
  return true;
end;
$$;

revoke execute on function public.update_transaction(uuid, jsonb, uuid, boolean) from public, anon;
revoke execute on function public.save_debt(uuid, jsonb, boolean, numeric, numeric) from public, anon;
grant execute on function public.update_transaction(uuid, jsonb, uuid, boolean) to authenticated;
grant execute on function public.save_debt(uuid, jsonb, boolean, numeric, numeric) to authenticated;
