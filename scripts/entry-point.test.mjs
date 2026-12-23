import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isEntryPoint } from './entry-point.mjs';

let dir;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'rokda-entry-')));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('isEntryPoint', () => {
  const file = (...path) => {
    const at = join(dir, ...path);
    mkdirSync(join(at, '..'), { recursive: true });
    writeFileSync(at, '');
    return at;
  };

  it('recognises the script run from a path with a space in it', () => {
    const script = file('a b', 'check.mjs');
    expect(isEntryPoint(pathToFileURL(script).href, script)).toBe(true);
  });

  it('is false when the module is imported by another script', () => {
    expect(isEntryPoint(pathToFileURL(file('check.mjs')).href, file('other.mjs'))).toBe(false);
  });

  // `node -e "import(…)" word` puts the word where the script's path would be.
  it('is false when node was started with no script, or with a word that is not a file', () => {
    const url = pathToFileURL(file('check.mjs')).href;
    expect(isEntryPoint(url, undefined)).toBe(false);
    expect(isEntryPoint(url, join(dir, 'word'))).toBe(false);
  });
});

// SHR-469: through a symbolic link each of these printed nothing and exited 0,
// so "not checked" could read as "passed". Started with nothing to work on,
// each says so; mask-db-password.mjs is silent then, so it gets a password.
// Windows refuses symbolic links without administrator rights.
describe.skipIf(process.platform === 'win32')('the check scripts, started through a symbolic link', () => {
  const run = (folder, script) => {
    const env = script === 'mask-db-password.mjs' ? { SUPABASE_DB_URL: 'postgresql://postgres:synthpass@db.example/postgres' } : {};
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(folder, script)], { encoding: 'utf8', env });
    return { status, stdout, stderr };
  };

  it.each([
    'compare-catalog.mjs',
    'compare-functions.mjs',
    'compare-migrations.mjs',
    'export-applied-migrations.mjs',
    'mask-db-password.mjs',
    'production-psql.mjs',
    'wait-for-cloudflare.mjs',
  ])('%s runs as it does from its real path', (script) => {
    const link = join(dir, 'linked scripts');
    symlinkSync(resolve('scripts'), link);
    const direct = run(resolve('scripts'), script);
    expect(direct.stdout + direct.stderr).not.toBe('');
    expect(run(link, script)).toEqual(direct);
  });
});
