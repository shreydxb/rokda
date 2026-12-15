import { describe, expect, it } from 'vitest';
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
});
