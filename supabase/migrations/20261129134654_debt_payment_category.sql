-- A debt's payments are ordinary expenses (a loan's instalments, filed under
-- the category the household keeps for them), so nothing tied a debt to what
-- was paid on it and its drawer could not list them. payment_category_id names
-- that category: the debt's Payments tab lists the transactions filed under
-- it. The category is the household's own; deleting it leaves the debt, with
-- no category.

alter table debts
  add column payment_category_id uuid,
  add constraint debts_payment_category_id_fkey
    foreign key (household_id, payment_category_id) references categories (household_id, id) on delete set null (payment_category_id);

create index debts_household_payment_category_idx on debts (household_id, payment_category_id);

comment on column debts.payment_category_id is
  'The category the debt''s payments are filed under; its Payments tab lists the transactions in it. Null until chosen.';
