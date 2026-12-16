-- SHR-414: two fields the bot trusts, written by the bot alone.
--
-- 1. The Telegram link fields on household_members were guarded only on
--    update. An owner adding a roster row could fill in telegram_user_id, and
--    the bot would take that Telegram account as the member without a code
--    ever being redeemed. The same guard now runs when a row is added.
--
-- 2. statement_reconciliations.asked_prompts lists the chats and messages
--    where the bot asked about a statement. When the statement is settled the
--    bot edits each of them, so a member writing that list could have it
--    overwrite some other message. Members may still add and mark statements
--    (RLS allows the row); only the bot changes where it asked. RLS works on
--    rows, not columns, so this is a trigger, like the link guard.

create or replace function guard_telegram_link_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (case when tg_op = 'INSERT' then
        new.telegram_user_id is not null
        or new.telegram_link_code is not null
        or new.telegram_link_code_expires_at is not null
      else
        new.telegram_user_id is distinct from old.telegram_user_id
        or new.telegram_link_code is distinct from old.telegram_link_code
        or new.telegram_link_code_expires_at is distinct from old.telegram_link_code_expires_at
      end)
     and auth.role() <> 'service_role'
     and coalesce(current_setting('app.bypass_telegram_link_guard', true), 'off') <> 'on'
  then
    raise exception 'telegram link fields can only be changed by the linking flow' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger household_members_guard_telegram_link on household_members;
create trigger household_members_guard_telegram_link
  before insert or update on household_members
  for each row execute function guard_telegram_link_columns();

create or replace function guard_statement_asked_prompts()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (case when tg_op = 'INSERT' then new.asked_prompts <> '[]'::jsonb
      else new.asked_prompts is distinct from old.asked_prompts end)
     and auth.role() <> 'service_role'
  then
    raise exception 'only the bot records where it asked about a statement' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger statement_reconciliations_guard_asked_prompts
  before insert or update on statement_reconciliations
  for each row execute function guard_statement_asked_prompts();

-- A trigger function is not an RPC (20260913153028_restrict_roster_insert).
revoke execute on function guard_statement_asked_prompts() from public, anon, authenticated;

comment on column statement_reconciliations.asked_prompts is
  'The bot''s questions about this statement, one {chat_id, message_id, member_id} each. A reply or a reaction is an answer only when its chat and message match one of these. Written by the bot alone (guard_statement_asked_prompts).';
