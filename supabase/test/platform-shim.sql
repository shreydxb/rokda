-- Enough of the Supabase platform for the repository's migrations to apply to a
-- plain PostgreSQL instance (QA-12, SHR-253).
--
-- The migrations reference platform objects a hosted Supabase project
-- provides but a bare Postgres does not: the `auth.users` table that
-- household_members points at, `auth.uid()`, and `auth.role()` -- every RLS
-- policy is written against one or the other. This shim creates just those,
-- so `scripts/verify-migrations.sh` can prove a fresh database is buildable
-- from the repository alone.
--
-- It is a TEST harness. It is never applied to a real environment, and it is
-- deliberately not a migration.

-- Every hosted Supabase project has these three roles built in; migrations
-- grant/revoke against them by name (e.g. `revoke execute ... from anon,
-- authenticated`) without ever creating them, since on Supabase they already
-- exist. `do` + exception guards them against a second run of this shim.
do $$
begin
  create role anon;
exception when duplicate_object then null;
end
$$;

do $$
begin
  create role authenticated;
exception when duplicate_object then null;
end
$$;

do $$
begin
  create role service_role;
exception when duplicate_object then null;
end
$$;

-- On Supabase the Edge Functions' role reads and writes past row-level
-- security; a test that runs as it has to as well.
alter role service_role bypassrls;

-- Supabase grants these to its API roles on every project; a bare Postgres
-- grants nothing, so without them `set role authenticated` cannot reach a
-- single table and RLS policies can never actually be exercised. Default
-- privileges rather than a one-off grant, because every table here is created
-- later, by the migrations.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to anon, authenticated, service_role;
-- And every function created in public is executable by them, as Supabase
-- grants by default (its pg_default_acl): a function a migration does not
-- revoke is callable there, so here too. The release check compares what each
-- of these roles may do with production's (round 2 of the outside review).
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;

create schema if not exists auth;

-- auth.uid() and auth.role() are called from inside RLS policies and trigger
-- functions that run as the CALLER, so the API roles need to reach them.
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

-- On Supabase this reads the JWT claim. Here it simply returns null unless a
-- test sets request.jwt.claim.sub, which is all the policies need to compile.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- On Supabase this reads the JWT's `role` claim (typically 'authenticated',
-- 'anon', or 'service_role'). Here it falls back to the current Postgres
-- role name unless a test sets request.jwt.claim.role, which is enough for
-- an RLS policy referencing auth.role() to compile and be exercised.
create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
$$;

-- On Supabase this returns the request's JWT claims. Here it returns them
-- when a test sets request.jwt.claims, and otherwise builds them from the
-- single claims the tests set (request.jwt.claim.sub, .role and .aal), so
-- a policy can see a session's assurance level.
create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb,
    jsonb_strip_nulls(jsonb_build_object(
      'sub', nullif(current_setting('request.jwt.claim.sub', true), ''),
      'role', nullif(current_setting('request.jwt.claim.role', true), ''),
      'aal', nullif(current_setting('request.jwt.claim.aal', true), '')
    ))
  );
$$;

-- The authenticators Supabase Auth keeps per user, as far as the second-step
-- rule reads them (status is an enum on Supabase; text here).
create table if not exists auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  factor_type text not null default 'totp',
  status text not null default 'unverified'
);

-- Enough of Supabase Storage for one migration's bucket seed + RLS policy:
-- the buckets/objects tables an insert and a `create policy` reference, and
-- storage.foldername(), which splits an object path into its directory
-- segments the same way the real extension does.
create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text
);

-- As on Supabase: row-level security on, and the API roles granted the
-- tables, so the receipt photos' policy is what decides who reads them.
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;

create or replace function storage.foldername(name text)
returns text[]
language plpgsql
immutable
as $$
declare
  parts text[];
begin
  parts := string_to_array(name, '/');
  return parts[1:array_length(parts, 1) - 1];
end;
$$;

-- Enough of Supabase Vault for the functions that read secrets by name
-- (get_telegram_webhook_secret and the cron job bodies) to compile against a
-- real relation. Empty on a fresh database -- there is no secret to
-- decrypt here, only the shape a `select ... from vault.decrypted_secrets
-- where name = ...` needs to exist.
create schema if not exists vault;

create table if not exists vault.decrypted_secrets (
  id uuid primary key default gen_random_uuid(),
  name text,
  decrypted_secret text
);

-- Enough of Supabase Realtime for the live updates: the table a message sent
-- from the database lands in, which the Realtime service then passes on, the
-- topic a listener asked for, and send() with the real one's signature and its
-- habit of warning rather than failing. On Supabase the table is partitioned
-- by day, which nothing here depends on.
create schema if not exists realtime;

create table if not exists realtime.messages (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false,
  updated_at timestamp not null default now(),
  inserted_at timestamp not null default now()
);
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon, authenticated, service_role;
grant select, insert, update on realtime.messages to anon, authenticated, service_role;

create or replace function realtime.topic()
returns text
language sql
stable
as $$
  select nullif(current_setting('realtime.topic', true), '')::text;
$$;

create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void
language plpgsql
as $$
begin
  begin
    execute format('set local realtime.topic to %L', topic);
    insert into realtime.messages (payload, event, topic, private, extension)
    values (payload, event, topic, private, 'broadcast');
  exception when others then
    raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
  end;
end;
$$;
