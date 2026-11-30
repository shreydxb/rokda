-- A payment can cover several months: a rent cheque for two, say. Counted
-- whole in the month it was paid, it put that month far over its budget and
-- left the next with nothing spent. covers_months says how many months it
-- covers, from its own month on; every total by month counts a share in each
-- (lib/spread.js), while the payment itself stays one record on its day
-- (docs/decisions.md, "A payment can cover several months").
--
-- Null means as its bill says, which is one month unless a bill paid every few
-- months matches it. A recorded payment can come from the app, the bot's
-- autopay question, a statement or a message, so the database fills it in
-- once, on the way in, rather than each of those knowing about it: a new
-- payment left null that matches an active bill repeating every N months (2
-- to 24) is taken to cover N. It matches when it is in the bill's category,
-- moves money the bill's way, is within a fifth of its amount, and is on its
-- account when the bill names one; the closest in amount wins. A yearly bill
-- is left alone. A number given is kept, 1 included.

alter table transactions
  add column covers_months smallint,
  add constraint transactions_covers_months_range check (covers_months is null or covers_months between 1 and 24);

comment on column transactions.covers_months is
  'How many months the payment covers, from its own month on: every total by month counts a share in each. Null is one month, unless its bill repeats every few months (filled in on insert).';

create or replace function private.fill_covers_months()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_months int;
begin
  if new.covers_months is not null or new.category_id is null or new.amount is null or new.amount = 0 then
    return new;
  end if;
  select case r.cadence when 'monthly' then r.interval_count when 'quarterly' then 3 * r.interval_count end
    into v_months
  from public.recurring r
  where r.household_id = new.household_id
    and r.active
    and r.category_id = new.category_id
    and r.cadence in ('monthly', 'quarterly')
    and sign(r.amount) = sign(new.amount)
    and abs(abs(r.amount) - abs(new.amount)) <= abs(r.amount) * 0.2
    and (r.account_id is null or r.account_id = new.account_id)
  order by abs(abs(r.amount) - abs(new.amount)), r.id
  limit 1;
  if v_months between 2 and 24 then
    new.covers_months := v_months;
  end if;
  return new;
end;
$$;

revoke execute on function private.fill_covers_months() from public, anon, authenticated;

create trigger transactions_fill_covers_months
  before insert on transactions
  for each row execute function private.fill_covers_months();
