-- What was said in Telegram, kept for 90 days (docs/decisions.md, "The bot
-- keeps 90 days of what was said"; docs/ideas.md, the Telegram activity log).
-- telegram_call_log records the AI calls, never their text, and the members'
-- rows keep only the last question and answer, so a message the bot misread,
-- a reply nobody remembers, or what a morning message said could not be
-- looked at afterwards. One row per message in (a message, a photo, a file, a
-- button tapped, a reaction) and per message out (a reply, a morning message,
-- or an edit to one already sent), for a linked member only.
--
-- The bot writes the rows through record_telegram_event, and deletes the ones
-- older than 90 days on its morning run. Members of the household read them in
-- Settings → Telegram; nobody signed in writes them. A link code never reaches
-- this table: the bot answers a code before it records anything.
create table telegram_events (
  id bigint generated always as identity primary key,
  household_id uuid not null references households (id) on delete cascade,
  member_id uuid,
  direction text not null check (direction in ('in', 'out')),
  kind text not null check (kind in ('message', 'photo', 'file', 'button', 'reaction', 'reply', 'morning', 'edit')),
  body text not null default '' check (char_length(body) <= 4096),
  -- The update a message in came with, so a delivery Telegram repeats is
  -- recorded once.
  update_id bigint,
  created_at timestamptz not null default now(),
  constraint telegram_events_member_fk foreign key (household_id, member_id)
    references household_members (household_id, id) on delete set null (member_id),
  -- What comes in is a member's; what goes out is the bot's.
  constraint telegram_events_kind_by_direction check ((direction = 'in') = (kind in ('message', 'photo', 'file', 'button', 'reaction')))
);

create index telegram_events_household_created_idx on telegram_events (household_id, created_at desc, id desc);
create index telegram_events_created_idx on telegram_events (created_at);
create index telegram_events_household_member_idx on telegram_events (household_id, member_id);
create unique index telegram_events_update_once on telegram_events (update_id) where direction = 'in' and update_id is not null;

comment on table telegram_events is
  'What was said in Telegram, in and out, for linked members; kept 90 days (the bot''s morning run deletes older rows). Never a link code.';

alter table telegram_events enable row level security;

create policy "members can read telegram events" on telegram_events
  for select using (private.is_household_member(household_id));

revoke all on telegram_events from anon;
revoke insert, update, delete on telegram_events from authenticated;

-- Records one message for the member whose Telegram account this is, and
-- nothing for an account no member has linked. A message in that Telegram
-- delivers again is recorded once. The text is cut at 4,096 characters,
-- Telegram's own longest message.
create or replace function record_telegram_event(p_telegram_user_id bigint, p_direction text, p_kind text, p_body text, p_update_id bigint default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.telegram_events (household_id, member_id, direction, kind, body, update_id)
  select m.household_id, m.id, p_direction, p_kind, left(coalesce(p_body, ''), 4096), case when p_direction = 'in' then p_update_id end
  from public.household_members m
  where m.telegram_user_id = p_telegram_user_id
  on conflict do nothing;
$$;

revoke execute on function record_telegram_event(bigint, text, text, text, bigint) from public, anon, authenticated;
grant execute on function record_telegram_event(bigint, text, text, text, bigint) to service_role;
