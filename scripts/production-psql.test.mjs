import { describe, expect, it } from 'vitest';
import { runProductionPsql } from './production-psql.mjs';

// The release check reads production's catalog and cron jobs with psql over
// SUPABASE_DB_URL (outside review, F-02). The password must never reach argv
// or a log: CI logs for this repository are public.

const PASSWORD = 's3cret-pa55';
const DB_URL = `postgresql://postgres.abcdefghijklmnopqrst:${PASSWORD}@aws-0-region.pooler.supabase.com:5432/postgres`;

function fakePsql({ status = 0, stdout = '', stderr = '' } = {}) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, env: options.env });
    return { status, stdout, stderr };
  };
  return { spawn, calls };
}

describe('runProductionPsql', () => {
  it('passes the password in PGPASSWORD, never in the arguments', () => {
    const { spawn, calls } = fakePsql({ stdout: 'ok\n' });
    const result = runProductionPsql({ dbUrl: DB_URL, projectRef: 'abcdefghijklmnopqrst', args: ['-At', '-c', 'select 1'], spawn, env: {} });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('ok\n');
    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe('psql');
    expect(calls[0].args.join(' ')).not.toContain(PASSWORD);
    expect(calls[0].args[0]).toContain('pooler.supabase.com');
    expect(calls[0].args.slice(1)).toEqual(['-w', '-v', 'ON_ERROR_STOP=1', '-At', '-c', 'select 1']);
    expect(calls[0].env.PGPASSWORD).toBe(PASSWORD);
  });

  // The release job sets PGHOST, PGUSER and PGPASSWORD for its local build.
  // The URL's own host, user and password must win; a URL with no password
  // is refused (SHR-445), so the local one can never be sent instead.
  it("never sends the release job's local password to production", () => {
    const local = { PGHOST: 'localhost', PGUSER: 'postgres', PGPASSWORD: 'postgres' };
    const withPassword = fakePsql();
    runProductionPsql({ dbUrl: DB_URL, projectRef: 'abcdefghijklmnopqrst', args: [], spawn: withPassword.spawn, env: local });
    expect(withPassword.calls[0].env.PGPASSWORD).toBe(PASSWORD);
    const without = fakePsql();
    expect(() => runProductionPsql({ dbUrl: 'postgresql://postgres.abcdefghijklmnopqrst@aws-0-region.pooler.supabase.com:5432/postgres', projectRef: 'abcdefghijklmnopqrst', args: [], spawn: without.spawn, env: local })).toThrow(/SUPABASE_DB_URL/);
    expect(without.calls).toHaveLength(0);
  });

  // SHR-445: the 17 Dec connection string, with an unencoded @ and then a /
  // in its password, is refused before psql runs.
  it('refuses a connection string it cannot split cleanly, quoting none of it', () => {
    const { spawn, calls } = fakePsql();
    const bad = 'postgresql://postgres.abcdefghijklmnopqrst:Synth@Tail/Part@aws-0-region.pooler.supabase.com:5432/postgres';
    let thrown;
    try {
      runProductionPsql({ dbUrl: bad, projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} });
    } catch (err) {
      thrown = err;
    }
    expect(thrown?.message).toMatch(/SUPABASE_DB_URL/);
    for (const piece of ['Synth', 'Tail', 'Part']) expect(thrown.message).not.toContain(piece);
    expect(calls).toHaveLength(0);
  });

  it('redacts the password from anything psql prints, and keeps its exit status', () => {
    const { spawn } = fakePsql({ status: 2, stdout: `echo ${PASSWORD}`, stderr: `could not connect with ${PASSWORD}` });
    const result = runProductionPsql({ dbUrl: DB_URL, projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} });
    expect(result.status).toBe(2);
    expect(result.stdout).not.toContain(PASSWORD);
    expect(result.stderr).not.toContain(PASSWORD);
    expect(result.stderr).toContain('***');
  });

  it('refuses a connection to another project than SUPABASE_PROJECT_REF names', () => {
    const { spawn, calls } = fakePsql();
    expect(() => runProductionPsql({ dbUrl: DB_URL, projectRef: 'zzzzzzzzzzzzzzzzzzzz', args: [], spawn, env: {} })).toThrow(/Refusing/);
    expect(calls).toHaveLength(0);
  });

  it('refuses to run without a connection string, rather than reading a local database', () => {
    const { spawn, calls } = fakePsql();
    expect(() => runProductionPsql({ dbUrl: '', projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} })).toThrow(/SUPABASE_DB_URL/);
    expect(calls).toHaveLength(0);
  });

  it('reports psql that could not start as a failure, by its error code alone', () => {
    const spawn = (_c, args) => ({ status: null, error: Object.assign(new Error(`spawnSync psql ENOENT ${args.join(' ')} ${PASSWORD}`), { code: 'ENOENT' }) });
    const result = runProductionPsql({ dbUrl: DB_URL, projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ENOENT');
    expect(result.stderr).not.toContain(PASSWORD);
    expect(result.stderr).not.toContain('postgresql://');
  });

  // Second review: a %00 decoded to a NUL, which Node refuses to put in
  // psql's environment with an error quoting the password.
  it('refuses a NUL in the password before spawning psql', () => {
    const { spawn, calls } = fakePsql();
    const bad = 'postgresql://postgres.abcdefghijklmnopqrst:Synth%00Tail@aws-0-region.pooler.supabase.com:5432/postgres';
    expect(() => runProductionPsql({ dbUrl: bad, projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} })).toThrow(/SUPABASE_DB_URL/);
    expect(calls).toHaveLength(0);
  });

  it('reports a spawn that throws by its error code alone', () => {
    const spawn = () => {
      throw Object.assign(new Error(`Received '${PASSWORD}'`), { code: 'ERR_INVALID_ARG_VALUE' });
    };
    const result = runProductionPsql({ dbUrl: DB_URL, projectRef: 'abcdefghijklmnopqrst', args: [], spawn, env: {} });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('psql could not run: ERR_INVALID_ARG_VALUE\n');
  });
});
