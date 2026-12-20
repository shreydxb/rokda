-- The bot's Record and its note for /undo, in one write (SHR-433;
-- docs/decisions.md, "The bot's Record and its /undo note are one write").
-- The bot approved an entry with approve_intake, then wrote its bot_recordings row
-- (20261127173426_bot_recordings) as a second, separate call whose failure
-- was only logged. With the expense saved and its note lost, a bare /undo
-- found the note before it and took back an earlier expense still within its
-- ten minutes, leaving the one the member meant to undo recorded. A pasted
-- list's Record all had the same gap: its entries' notes stop /undo, and
-- without them /undo reached past the list.
--
-- This approves the entry and notes it in the same transaction, so the two
-- are saved together or not at all: a note that can't be saved fails the
-- Record, and the entry waits in the Inbox. An entry approved already (a
-- second tap, or in the app) makes no transaction and is not noted, as
-- before. It takes only what the bot passes: an AED amount, and the date
-- confirmed when a list's Record all set it.
--
-- It runs as its caller, like approve_intake; only the bot, with its service
-- role, may call it, as only the bot may write bot_recordings.
create function public.bot_record_intake(
  p_intake_id uuid,
  p_member_id uuid,
  p_undoable boolean,
  p_account_id uuid,
  p_amount numeric,
  p_occurred_at date,
  p_kind text default 'expense',
  p_category_id uuid default null,
  p_merchant text default null,
  p_date_confirmed boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  v_result := public.approve_intake(
    p_intake_id => p_intake_id,
    p_account_id => p_account_id,
    p_amount => p_amount,
    p_occurred_at => p_occurred_at,
    p_kind => p_kind,
    p_category_id => p_category_id,
    p_currency => 'AED',
    p_merchant => p_merchant,
    p_date_confirmed => p_date_confirmed
  );
  if not (v_result ->> 'already_approved')::boolean then
    insert into public.bot_recordings (household_id, intake_id, member_id, transaction_id, undoable)
    select i.household_id, i.id, p_member_id, (v_result ->> 'transaction_id')::uuid, p_undoable
    from public.intake i
    where i.id = p_intake_id
    on conflict (household_id, intake_id) do update
      set member_id = excluded.member_id,
          transaction_id = excluded.transaction_id,
          undoable = excluded.undoable,
          recorded_at = now();
  end if;
  return v_result;
end;
$$;

comment on function public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean) is
  'The bot''s Record: approves an entry (approve_intake, in AED) and notes it in bot_recordings for /undo, in one transaction, so a note that can''t be saved fails the Record. p_undoable is false for a pasted list''s Record all. An entry approved already is returned as approve_intake returns it, and not noted. For the bot (service_role) only.';

revoke execute on function public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.bot_record_intake(uuid, uuid, boolean, uuid, numeric, date, text, uuid, text, boolean) to service_role;
