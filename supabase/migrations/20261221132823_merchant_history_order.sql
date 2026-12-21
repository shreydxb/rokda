-- The bot reads merchant_category_counts() a thousand rows at a time. It was
-- ordered by the last day each pair was used and nothing else, so pairs last
-- used on the same day could come back in a different order on each page and
-- be read twice or not at all (SHR-435). Merchant and category break the tie:
-- each pair is one row, so the order is total and the pages are stable.
create or replace function merchant_category_counts(p_household_id uuid)
returns table (merchant text, category_id uuid, uses bigint, last_used date)
language sql
stable
security definer
set search_path = ''
as $$
  select t.merchant, t.category_id, count(*) as uses, max(t.occurred_at) as last_used
  from public.transactions t
  where t.household_id = p_household_id
    and t.merchant is not null
    and t.category_id is not null
    and t.kind = 'expense'
  group by t.merchant, t.category_id
  order by max(t.occurred_at) desc, t.merchant, t.category_id;
$$;

revoke execute on function merchant_category_counts(uuid) from public, anon, authenticated;
grant execute on function merchant_category_counts(uuid) to service_role;
