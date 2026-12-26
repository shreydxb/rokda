-- Bank messages arrive by themselves: a phone forwards each one, and it waits
-- in the Inbox (docs/decisions.md, "Bank messages arrive by themselves").
--
-- A phone has a key of its own, kept here as a digest and shown once, when it
-- is made. The key can do one thing: hand a message to the sms-capture
-- function, which can only add an Inbox entry. A lost phone's key reads
-- nothing and changes nothing, and is ended by removing the phone.

alter table public.intake drop constraint intake_source_check;
alter table public.intake add constraint intake_source_check check (source in ('telegram', 'manual', 'sms'));

create table public.capture_phones (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 60),
  key_digest text not null unique,
  created_at timestamptz not null default now(),
  -- When it last sent anything, and what became of what it has sent.
  last_message_at timestamptz,
  kept integer not null default 0,
  left_out integer not null default 0,
  constraint capture_phones_member_fk foreign key (household_id, member_id)
    references public.household_members (household_id, id) on delete cascade
);
create index capture_phones_member_idx on public.capture_phones (household_id, member_id);
alter table public.capture_phones enable row level security;
create policy "members can read their household's phones" on public.capture_phones
  for select using (private.is_household_member(household_id));
-- Read without the digest; made and removed only by the functions below.
revoke all on public.capture_phones from anon, authenticated;
grant select (id, household_id, member_id, name, created_at, last_message_at, kept, left_out) on public.capture_phones to authenticated;
-- The function finds a phone by its key's digest, and writes nothing itself.
grant select on public.capture_phones to service_role;

-- What each phone sent, never what it said: a digest, so the same message
-- sent twice is taken once, and what became of it.
create table public.capture_receipts (
  id bigint generated always as identity primary key,
  phone_id uuid not null references public.capture_phones (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  digest text not null,
  result text not null,
  received_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index capture_receipts_digest_idx on public.capture_receipts (household_id, digest, received_at);
create index capture_receipts_phone_idx on public.capture_receipts (phone_id, created_at);
alter table public.capture_receipts enable row level security;
revoke all on public.capture_receipts from anon, authenticated;

-- A key for a phone, returned this once. For yourself, or for anyone in the
-- household when you own it, as linking Telegram is.
create function public.add_capture_phone(p_member_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_self boolean;
  v_key text;
  v_id uuid;
begin
  select m.household_id, m.user_id is not null and m.user_id = auth.uid() into v_household, v_self
  from public.household_members m where m.id = p_member_id;
  if v_household is null or not private.is_household_member(v_household) then
    raise exception 'not a member of this household' using errcode = '42501';
  end if;
  if not v_self and not private.is_household_owner(v_household) then
    raise exception 'only an owner can add another member''s phone' using errcode = '42501';
  end if;
  if (select count(*) from public.capture_phones p where p.household_id = v_household) >= 10 then
    raise exception 'ten phones is the most: remove one first' using errcode = '23514';
  end if;
  v_key := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.capture_phones (household_id, member_id, name, key_digest)
  values (v_household, p_member_id, btrim(p_name), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'key', v_key);
end;
$$;

create function public.remove_capture_phone(p_phone_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_self boolean;
begin
  select p.household_id, m.user_id is not null and m.user_id = auth.uid() into v_household, v_self
  from public.capture_phones p join public.household_members m on m.id = p.member_id
  where p.id = p_phone_id;
  if v_household is null or not private.is_household_member(v_household) then
    raise exception 'phone not found' using errcode = 'P0002';
  end if;
  if not v_self and not private.is_household_owner(v_household) then
    raise exception 'only an owner can remove another member''s phone' using errcode = '42501';
  end if;
  delete from public.capture_phones where id = p_phone_id;
end;
$$;

-- One message from a phone, recorded whole or not at all: the receipt, the
-- Inbox entry when it is a payment, and the phone's counts.
--
-- The same words within ten minutes are the same message: a forwarder tries
-- again when an answer is lost, and a card two phones watch is announced on
-- both. Banks put what is left on the card in the message, so two payments
-- never read the same.
create function public.record_captured_sms(p_phone_id uuid, p_digest text, p_received_at timestamptz, p_result text, p_entry jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone public.capture_phones;
begin
  select * into v_phone from public.capture_phones where id = p_phone_id;
  if not found then return 'no_phone'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_phone.household_id::text || p_digest, 0));

  if exists (
    select 1 from public.capture_receipts r
    where r.household_id = v_phone.household_id and r.digest = p_digest
      and r.received_at between p_received_at - interval '10 minutes' and p_received_at + interval '10 minutes'
  ) then
    update public.capture_phones set last_message_at = now() where id = p_phone_id;
    return 'repeat';
  end if;
  -- A stolen key can add Inbox entries and nothing else; this bounds how many.
  if (select count(*) from public.capture_receipts r where r.phone_id = p_phone_id and r.created_at > now() - interval '1 day') >= 200 then
    return 'too_many';
  end if;

  if p_entry is not null then
    insert into public.intake (household_id, member_id, source, raw_text, parsed_amount, parsed_merchant, parsed_category_id, parsed_date, parsed_currency, parsed_account_id, parsed_kind, confidence, date_guessed)
    values (
      v_phone.household_id, v_phone.member_id, 'sms', p_entry ->> 'raw_text', (p_entry ->> 'amount')::numeric, p_entry ->> 'merchant',
      (p_entry ->> 'category_id')::uuid, (p_entry ->> 'date')::date, p_entry ->> 'currency', (p_entry ->> 'account_id')::uuid,
      p_entry ->> 'kind', (p_entry ->> 'confidence')::numeric, false
    );
  end if;

  insert into public.capture_receipts (phone_id, household_id, digest, result, received_at)
  values (p_phone_id, v_phone.household_id, p_digest, p_result, p_received_at);
  update public.capture_phones
  set last_message_at = now(), kept = kept + (p_entry is not null)::int, left_out = left_out + (p_entry is null)::int
  where id = p_phone_id;
  delete from public.capture_receipts r where r.phone_id = p_phone_id and r.created_at < now() - interval '30 days';
  return p_result;
end;
$$;

revoke execute on function public.add_capture_phone(uuid, text) from public, anon;
revoke execute on function public.remove_capture_phone(uuid) from public, anon;
revoke execute on function public.record_captured_sms(uuid, text, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.add_capture_phone(uuid, text) to authenticated;
grant execute on function public.remove_capture_phone(uuid) to authenticated;
grant execute on function public.record_captured_sms(uuid, text, timestamptz, text, jsonb) to service_role;

comment on table public.capture_phones is
  'Phones that forward bank messages to the Inbox: whose, when each last sent one, and how many were kept. The key is a digest nobody can read back. Settings -> Bank SMS.';
comment on table public.capture_receipts is
  'Each message a phone sent, as a digest and what became of it, so one sent twice is taken once. Never what it said; kept 30 days.';
