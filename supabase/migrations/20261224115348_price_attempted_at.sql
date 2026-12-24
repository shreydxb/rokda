-- The price refresh starts with what its last run skipped (SHR-475).
--
-- A run that uses up its time leaves some holdings for the next one. The
-- order was by when a price was last fetched, which a failed lookup doesn't
-- move, so with a provider down the holdings that failed stayed ahead of the
-- ones skipped, and those might never get their turn.

alter table holdings add column price_attempted_at timestamptz;

comment on column holdings.price_attempted_at is
  'When price-refresh last tried to fetch this holding''s price, whether it came or not. It orders the next run; price_fetched_at says when a price last came.';

-- The first run after this goes in the order it would have had.
update holdings set price_attempted_at = price_fetched_at where price_fetched_at is not null;
