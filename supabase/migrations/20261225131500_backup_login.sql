-- A login for the nightly backup that can read every record and change none
-- (docs/decisions.md, "The backup runs every night, from outside Supabase").
--
-- The backup job runs outside Supabase, so its password lives in one more
-- place. This keeps a leaked one from doing harm beyond reading: the login
-- has no right to update, delete or truncate anything. The one thing it may
-- add is a line in backup_records, so Settings -> Backups shows what it did.
--
-- pg_read_all_data rather than grants table by table: a table added later is
-- in the next backup without anyone remembering it. bypassrls because pg_dump
-- refuses to run where row-level security could hide rows from it.
--
-- The password is made here and kept in the vault, so it is never in this
-- public file or in a chat. The owner copies it from Supabase -> Vault
-- (`backup_login_password`) into the backup repository's secrets.
do $$
declare
  v_password text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if exists (select 1 from pg_roles where rolname = 'rokda_backup') then
    return;
  end if;
  execute format('create role rokda_backup with login bypassrls connection limit 5 password %L', v_password);
  -- The test database has no real vault, only the view migrations read.
  if to_regprocedure('vault.create_secret(text, text, text, uuid)') is not null then
    execute 'select vault.create_secret($1, $2, $3)'
      using v_password, 'backup_login_password', 'Password of the rokda_backup login, for the nightly backup only.';
  end if;
end;
$$;

grant pg_read_all_data to rokda_backup;
alter role rokda_backup set default_transaction_read_only = on;
grant insert (household_id, kind, result, done_on, note) on public.backup_records to rokda_backup;
