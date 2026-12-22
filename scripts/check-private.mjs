#!/usr/bin/env node
// Fails when a change adds something that must never reach this public
// repository: a key or token, a personal email address, or a word from the
// owner's private list (names, card digits and the like, kept outside the
// repo in the PRIVATE_WORDS secret, one per line or comma-separated).
//
// Only the lines the change adds, and the names of files it adds or renames,
// are read, so text already in the history does not block new work. A line
// carrying `check-private: allow` is skipped, for the rare fixture that has to
// look like a secret.
//
//   node scripts/check-private.mjs --base origin/main   (lines added since base)
//   node scripts/check-private.mjs --stdin < file        (any text)
//
// CI adds --require-words: with no word list the check fails, because "not
// checked" must never read as "ok" (SHR-429).

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Each rule names what it found without printing the match whole, so a real
// secret is not copied into the CI log. A private word isn't printed at all.
export const SECRET_RULES = [
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'JWT (service role or session token)', re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'Linear API key', re: /lin_(?:api|oauth)_[A-Za-z0-9]{20,}/ },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/ },
  { name: 'AI service key', re: /\bsk-(?:or-|ant-|proj-)?[A-Za-z0-9_-]{20,}/ },
  { name: 'Telegram bot token', re: /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

// Test fixtures use example domains; an address at a personal mail provider
// is almost always a real person's.
const PERSONAL_MAIL = /[A-Za-z0-9._%+-]+@(?:gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|aol|proton|protonmail|gmx|zoho|yandex|rediffmail)\.[A-Za-z.]{2,}/i;

const SKIP_FILES = [/(^|\/)package-lock\.json$/, /(^|\/)deno\.lock$/, /\.(png|jpe?g|gif|webp|ico|pdf|woff2?)$/i];

export function parseWords(text) {
  return (text || '')
    .split(/[\n,]/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mask(s) {
  return s.length <= 6 ? '***' : `${s.slice(0, 3)}…${s.slice(-2)}`;
}

const wordRe = (w) => new RegExp(`(?<![A-Za-z0-9])${escape(w)}(?![A-Za-z0-9])`, 'i');

// A file name fit for the public CI log: what the check finds in it is masked
// (the longest word first, as one can hold another), and a line break can't
// start a line of its own.
function printable(name, words) {
  const res = [...SECRET_RULES.map((rule) => rule.re), PERSONAL_MAIL, ...words.toSorted((a, b) => b.length - a.length).map(wordRe)];
  return res.reduce((out, re) => out.replace(new RegExp(re.source, `${re.flags}g`), '***'), name).replace(/\p{Cc}/gu, '?');
}

// lines: [{ file, line, text }]; a file's own name is one too, with line
// 'name', and is read even where the contents are skipped.
// Returns [{ file, line, rule, sample }].
export function findPrivate(lines, words = []) {
  const wordRes = words.map(wordRe);
  const found = [];
  for (const { file, line, text: raw } of lines) {
    if (line !== 'name' && SKIP_FILES.some((re) => re.test(file))) continue;
    // UTF-16 text has a NUL beside every plain letter, so match without them too.
    const text = raw.includes('\0') ? `${raw} ${raw.replaceAll('\0', '')}` : raw;
    if (text.includes('check-private: allow')) continue;
    for (const { name, re } of SECRET_RULES) {
      const m = text.match(re);
      if (m) found.push({ file, line, rule: name, sample: mask(m[0]) });
    }
    const mail = text.match(PERSONAL_MAIL);
    if (mail) found.push({ file, line, rule: 'personal email address', sample: mask(mail[0]) });
    for (const re of wordRes) {
      if (re.test(text)) found.push({ file, line, rule: 'word on the private list', sample: '***' });
    }
  }
  return found;
}

// Turns `git diff --unified=0` output into the lines it adds. Each hunk's
// header says how many lines it removes and adds, and they are counted: an
// added line can itself start with "++ " and look like a file header.
export function addedLines(diff) {
  const out = [];
  let file = null;
  let next = 0;
  let removed = 0;
  let added = 0;
  for (const raw of diff.split('\n')) {
    if (removed > 0 && raw.startsWith('-')) {
      removed -= 1;
    } else if (added > 0 && raw.startsWith('+')) {
      out.push({ file, line: next, text: raw.slice(1) });
      next += 1;
      added -= 1;
    } else if (raw.startsWith('+++ ')) {
      // Git quotes a name with unusual characters, and ends one with a space
      // in it with a tab.
      file = raw.slice(4).replace(/\t$/, '').replace(/^"(.*)"$/, '$1').replace(/^b\//, '');
    } else {
      const m = raw.match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (m) {
        removed = Number(m[1] ?? 1);
        next = Number(m[2]);
        added = Number(m[3] ?? 1);
      }
    }
  }
  return out;
}

function main(argv) {
  const words = parseWords(process.env.PRIVATE_WORDS);
  if (!words.length && argv.includes('--require-words')) {
    console.log('check-private: the PRIVATE_WORDS secret is missing or empty, so this change was not checked. GitHub never gives it to a pull request from a fork, and forks are not accepted (docs/decisions.md). On a branch of this repository, set it under Settings, Secrets and variables, Actions.');
    process.exit(1);
  }
  let lines;
  let names = [];
  if (argv.includes('--stdin')) {
    lines = readFileSync(0, 'utf8').split('\n').map((text, i) => ({ file: '<stdin>', line: i + 1, text }));
  } else {
    const at = argv.indexOf('--base');
    const base = at >= 0 ? argv[at + 1] : 'origin/main';
    // --text: .gitattributes can mark a file as not diffable, and git then prints none of its lines.
    const gitDiff = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', 'diff', ...args, `${base}...HEAD`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    lines = addedLines(gitDiff('--unified=0', '--no-color', '--no-ext-diff', '--no-textconv', '--text'));
    names = gitDiff('--name-only', '--diff-filter=ACR', '-z').split('\0').filter(Boolean).map((file) => ({ file, line: 'name', text: file }));
  }
  if (!words.length) console.log('check-private: PRIVATE_WORDS is not set; checking keys and personal email addresses only.');
  const found = findPrivate([...names, ...lines], words);
  for (const f of found) console.log(`${printable(f.file, words)}:${f.line}  ${f.rule} (${f.sample})`);
  if (found.length) {
    console.log(`\ncheck-private: ${found.length} finding(s). Take them out of the change: this repository is public (AGENTS.md).`);
    process.exit(1);
  }
  console.log(`check-private: ok, ${lines.length} added line(s) and ${names.length} new file name(s) checked.`);
}

// pathToFileURL, not file:// plus the path: on Windows the two never matched, so
// the check exited without scanning anything (SHR-425). realpathSync, because
// through a symbolic link they don't match either (SHR-429).
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2));
