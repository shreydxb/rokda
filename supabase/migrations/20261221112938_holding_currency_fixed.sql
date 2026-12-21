-- A holding's trades and dividends are in its currency: a trade's price, fees,
-- tax and profit carry no currency of their own, and a dividend must match its
-- holding's when it is recorded. Changing the currency afterwards would re-read
-- every past sale and receipt in another currency, so once a holding has any,
-- its currency is fixed (SHR-420). A holding with neither can still be
-- corrected. Security definer, like the delete guard on traded holdings, so
-- the check sees every trade and dividend whatever a member's read policies.
create or replace function private.check_holding_currency_fixed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency is distinct from old.currency
     and (exists (select 1 from public.holding_trades t where t.holding_id = old.id)
          or exists (select 1 from public.holding_dividends d where d.holding_id = old.id)) then
    raise exception 'a holding''s currency is fixed once it has trades or dividends' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function private.check_holding_currency_fixed() from public, anon, authenticated;

create trigger holdings_currency_fixed
  before update of currency on holdings
  for each row execute function private.check_holding_currency_fixed();
