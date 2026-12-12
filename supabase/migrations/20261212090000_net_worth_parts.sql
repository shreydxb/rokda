-- A closed month remembers what its net worth was made of (docs/decisions.md,
-- "Net worth says what changed"). A snapshot held only the two totals, so Net
-- worth could say the household grew but not where: cash, deposits,
-- investments, schemes such as PPF, or debt paid down. parts holds the same
-- totals split into those groups, in AED, when the month is closed on the live
-- balances; a month closed on figures typed by hand has none, since a typed
-- total cannot be split.

alter table net_worth_snapshots add column parts jsonb;

alter table net_worth_snapshots add constraint net_worth_snapshots_parts_object
  check (parts is null or jsonb_typeof(parts) = 'object');
