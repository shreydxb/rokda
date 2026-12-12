-- Merchants the household has said are not a subscription (docs/decisions.md,
-- "Recurring finds what looks like a subscription"). Money -> Recurring looks
-- through the records for a merchant charged at a steady rhythm for about the
-- same amount, and offers each one it finds as a bill. A merchant the
-- household has told it is not one is kept here, by the same reduced name the
-- finder groups by (lib/merchants.js normaliseMerchant), so it is not offered
-- again to either person.
create table subscription_dismissals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  merchant_key text not null,
  created_at timestamptz not null default now(),
  constraint subscription_dismissals_key_present check (length(btrim(merchant_key)) > 0),
  unique (household_id, merchant_key)
);

alter table subscription_dismissals enable row level security;

create policy "members can read subscription dismissals" on subscription_dismissals
  for select using (private.is_household_member(household_id));
create policy "members can add subscription dismissals" on subscription_dismissals
  for insert with check (private.is_household_member(household_id));
-- No separate WITH CHECK: Postgres applies USING to the new row as well, so a
-- member cannot move a row into another household by rewriting household_id.
create policy "members can update subscription dismissals" on subscription_dismissals
  for update using (private.is_household_member(household_id));
create policy "members can delete subscription dismissals" on subscription_dismissals
  for delete using (private.is_household_member(household_id));

comment on table subscription_dismissals is
  'Merchants the household said are not a subscription, by their reduced name, so Recurring does not offer them as one again.';
