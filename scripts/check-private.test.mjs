import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addedLines, findPrivate, parseWords } from './check-private.mjs';

// The fake secrets are assembled at run time so this file does not itself
// trip the check it tests.
const fake = (...parts) => parts.join('');
const at = (text, file = 'src/a.js') => [{ file, line: 1, text }];

describe('findPrivate', () => {
  it('finds keys and tokens, and does not print them whole', () => {
    const cases = [
      fake('sb_', 'secret_', 'abcdefghijklmnop'),
      fake('ey', 'J', 'a'.repeat(12), '.ey', 'J', 'b'.repeat(12), '.', 'c'.repeat(12)),
      fake('lin_', 'api_', 'x'.repeat(24)),
      fake('gh', 'p_', 'y'.repeat(36)),
      fake('sk-', 'or-', 'v1', 'z'.repeat(24)),
      fake('123456789', ':AA', 'q'.repeat(33)),
      fake('-----BEGIN ', 'PRIVATE KEY-----'),
    ];
    for (const secret of cases) {
      const found = findPrivate(at(`const k = '${secret}';`));
      expect(found.length).toBeGreaterThan(0);
      expect(found[0].sample).not.toContain(secret);
    }
  });

  it('flags a personal email address but not a test domain', () => {
    expect(findPrivate(at(fake('mail ', 'someone', '@', 'gmail', '.com')))).toHaveLength(1);
    expect(findPrivate(at('owner@example.test, partner@example.com'))).toHaveLength(0);
  });

  it('flags a word on the private list as a whole word, in any case', () => {
    const words = parseWords('Zebrafinch, 4321\nab');
    expect(words).toEqual(['Zebrafinch', '4321']);
    expect(findPrivate(at('paid by zebrafinch'), words)).toHaveLength(1);
    expect(findPrivate(at('card ending 4321'), words)).toHaveLength(1);
    expect(findPrivate(at('zebrafinches and 143210'), words)).toHaveLength(0);
  });

  it('skips lock files and lines marked allow', () => {
    const secret = fake('sb_', 'secret_', 'abcdefghijklmnop');
    expect(findPrivate(at(secret, 'package-lock.json'))).toHaveLength(0);
    expect(findPrivate(at(`${secret} // check-private: allow`))).toHaveLength(0);
  });

  it('passes ordinary code', () => {
    expect(findPrivate(at("const label = 'Bank card';"), ['Zebrafinch'])).toHaveLength(0);
  });
});

describe('addedLines', () => {
  it('reads the added lines and their numbers from a zero-context diff', () => {
    const diff = [
      'diff --git a/src/a.js b/src/a.js',
      '--- a/src/a.js',
      '+++ b/src/a.js',
      '@@ -3,0 +4,2 @@',
      '+first',
      '+second',
      'diff --git a/old.js b/old.js',
      '--- a/old.js',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-gone',
    ].join('\n');
    expect(addedLines(diff)).toEqual([
      { file: 'src/a.js', line: 4, text: 'first' },
      { file: 'src/a.js', line: 5, text: 'second' },
    ]);
  });

  it('reads an added line that looks like a file header, and the lines after it', () => {
    const diff = ['--- a/a.md', '+++ b/a.md', '@@ -1 +1,2 @@', '--- x', '+++ x', '+after'].join('\n');
    expect(addedLines(diff)).toEqual([
      { file: 'a.md', line: 1, text: '++ x' },
      { file: 'a.md', line: 2, text: 'after' },
    ]);
  });

  it('reads past the note that a file has no newline at its end', () => {
    const diff = ['--- a/a.md', '+++ b/a.md', '@@ -1 +1 @@', '-old', '\\ No newline at end of file', '+new'].join('\n');
    expect(addedLines(diff)).toEqual([{ file: 'a.md', line: 1, text: 'new' }]);
  });

  it('reads a file whose name git quotes, or ends with a tab', () => {
    const diff = ['+++ "b/a\\"b.js"', '@@ -0,0 +1 @@', '+one', '+++ b/a b.png\t', '@@ -0,0 +1 @@', '+two'].join('\n');
    expect(addedLines(diff).map((l) => l.file)).toEqual(['a\\"b.js', 'a b.png']);
  });
});

// Run as CI and a developer run it: a process, in a git repository. The copy
// sits in a folder with a space, where it once exited without scanning.
describe('the command', () => {
  let dir;
  let script;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
  const commit = (files) => {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    git('add', '-A');
    git('commit', '-q', '-m', 'change');
  };
  const run = (words, ...flags) => {
    const env = { ...process.env, PRIVATE_WORDS: words };
    if (words === undefined) delete env.PRIVATE_WORDS;
    const { status, stdout } = spawnSync(process.execPath, [script, '--base', 'main', ...flags], { cwd: dir, env, encoding: 'utf8' });
    return { status, stdout };
  };

  beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), 'check private '));
    dir = join(root, 'repo');
    mkdirSync(dir);
    script = join(root, 'check-private.mjs');
    copyFileSync(resolve('scripts/check-private.mjs'), script);
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    git('checkout', '-q', '-b', 'change');
  });
  afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true }));

  it('scans when its path has a space in it', () => {
    commit({ 'a.js': 'Zebrafinch\n' });
    const { status, stdout } = run('Zebrafinch', '--require-words');
    expect(status).toBe(1);
    expect(stdout).toContain('a.js:1  word on the private list');
  });

  // Windows refuses symbolic links without administrator rights.
  it.skipIf(process.platform === 'win32')('scans when started through a symbolic link', () => {
    commit({ 'a.js': 'Zebrafinch\n' });
    const link = join(dir, '..', 'link.mjs');
    symlinkSync(script, link);
    script = link;
    expect(run('Zebrafinch', '--require-words').status).toBe(1);
  });

  it.each([['unset', undefined], ['empty', ''], ['only separators and short words', ' ,\nab\n']])('fails with --require-words when the list is %s', (_, words) => {
    commit({ 'a.js': 'fine\n' });
    const { status, stdout } = run(words, '--require-words');
    expect(status).toBe(1);
    expect(stdout).toContain('PRIVATE_WORDS');
    expect(stdout).not.toContain('ok');
  });

  it('passes with a note when the list is missing and not required', () => {
    commit({ 'a.js': 'fine\n' });
    const { status, stdout } = run(undefined);
    expect(status).toBe(0);
    expect(stdout).toContain('PRIVATE_WORDS is not set');
  });

  it('passes a clean change with the list', () => {
    commit({ 'a.js': 'fine\n' });
    expect(run('Zebrafinch', '--require-words').status).toBe(0);
  });

  it.each([
    ['in a file named with an accent', { 'café.js': 'Zebrafinch\n' }, 'café.js:1'],
    ['in a file marked as not diffable', { '.gitattributes': '*.dat -diff\n', 'a.dat': 'Zebrafinch\n' }, 'a.dat:1'],
    ['after an added line starting with "++ "', { 'a.md': '++ x\nZebrafinch\n' }, 'a.md:2'],
    ['in text saved as UTF-16', { 'a.txt': Buffer.from('one\nZebrafinch\n', 'utf16le') }, 'a.txt:2'],
    ['in the name of a file', { 'Zebrafinch-notes.md': 'fine\n' }, '***-notes.md:name'],
    ['in the name of a file whose contents are skipped', { 'statement-Zebrafinch.pdf': 'fine\n' }, 'statement-***.pdf:name'],
  ])('finds a word %s', (_, files, where) => {
    commit(files);
    const { status, stdout } = run('Zebrafinch', '--require-words');
    expect(status).toBe(1);
    expect(stdout).toContain(where);
  });

  // The log is public, and outlives the branch.
  it('never prints the word, in a file name either', () => {
    commit({ 'Zebrafinch-ZEBRAFINCH.md': 'by zebrafinch\n' });
    const { status, stdout } = run('Zebra,Zebrafinch', '--require-words');
    expect(status).toBe(1);
    expect(stdout).toContain('***-***.md:name  word on the private list');
    expect(stdout).toContain('***-***.md:1  word on the private list');
    expect(stdout).not.toMatch(/zeb/i);
  });

  it.skipIf(process.platform === 'win32')('prints a file name with a line break on one line', () => {
    commit({ 'a\n::error::Zebrafinch.md': 'fine\n' });
    expect(run('Zebrafinch', '--require-words').stdout).toContain('a?::error::***.md:name');
  });

  it('counts the file names it checked', () => {
    commit({ 'a.js': 'one\ntwo\n' });
    expect(run('Zebrafinch', '--require-words').stdout).toContain('ok, 2 added line(s) and 1 new file name(s) checked');
  });

  it('finds a word in the new name of a renamed file, not in one that was there', () => {
    git('checkout', '-q', 'main');
    commit({ 'old.md': 'fine\nfine too\n', 'Zebrafinch.md': 'here before\n' });
    git('checkout', '-q', '-B', 'change');
    commit({ 'Zebrafinch.md': 'changed\n' });
    expect(run('Zebrafinch', '--require-words').status).toBe(0);
    git('mv', 'old.md', 'a-zebrafinch.md');
    git('commit', '-q', '-m', 'rename');
    expect(run('Zebrafinch', '--require-words').stdout).toContain('a-***.md:name');
  });
});
