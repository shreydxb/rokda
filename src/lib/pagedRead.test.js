import { describe, expect, it } from 'vitest';
import { readAllPages, readPagesTogether } from './pagedRead';

// A table of `total` rows served `cap` at a time, like the API's max_rows.
function table(total, { failOnPage = null } = {}) {
  const calls = [];
  const makeQuery = () => ({
    range(from, to) {
      calls.push([from, to]);
      if (failOnPage != null && calls.length - 1 === failOnPage) return Promise.resolve({ data: null, error: { message: 'timeout' } });
      const rows = [];
      for (let i = from; i <= to && i < total; i++) rows.push({ id: i });
      return Promise.resolve({ data: rows, error: null });
    },
  });
  return { makeQuery, calls };
}

describe('readAllPages', () => {
  it('reads past the per-request cap until a short page comes back', async () => {
    const { makeQuery, calls } = table(2500);
    const { data, error } = await readAllPages(makeQuery, 1000);
    expect(error).toBeNull();
    expect(data).toHaveLength(2500);
    expect(data.at(-1)).toEqual({ id: 2499 });
    expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('asks once more when the last page is exactly full', async () => {
    const { makeQuery, calls } = table(2000);
    const { data } = await readAllPages(makeQuery, 1000);
    expect(data).toHaveLength(2000);
    expect(calls).toHaveLength(3);
  });

  it('reads a small table in one request', async () => {
    const { makeQuery, calls } = table(3);
    expect((await readAllPages(makeQuery, 1000)).data).toHaveLength(3);
    expect(calls).toHaveLength(1);
  });

  it('reports a failed page as a failed read, not a shorter list', async () => {
    const { makeQuery } = table(2500, { failOnPage: 1 });
    const result = await readAllPages(makeQuery, 1000);
    expect(result.data).toBeNull();
    expect(result.error).toEqual({ message: 'timeout' });
  });
});

describe('readPagesTogether', () => {
  const table = (n) => {
    const asked = [];
    const query = () => ({
      range: (from, to) => {
        asked.push(from);
        return Promise.resolve({ data: Array.from({ length: Math.max(0, Math.min(n, to + 1) - from) }, (_, i) => from + i), error: null });
      },
    });
    return { asked, query };
  };

  it('asks for the first pages at once and stops there when they hold everything', async () => {
    const { asked, query } = table(15);
    const { data } = await readPagesTogether(query, 2, 10);
    expect(data).toEqual(Array.from({ length: 15 }, (_, i) => i));
    expect(asked).toEqual([0, 10]);
  });

  it('goes on past them, without a gap or a repeat', async () => {
    const { data } = await readPagesTogether(table(47).query, 2, 10);
    expect(data).toEqual(Array.from({ length: 47 }, (_, i) => i));
    expect((await readPagesTogether(table(20).query, 2, 10)).data).toHaveLength(20);
  });

  it('reports a failed page as a failed read, not a shorter list', async () => {
    const query = () => ({ range: (from) => Promise.resolve(from === 0 ? { data: [1], error: null } : { data: null, error: { message: 'timeout' } }) });
    expect(await readPagesTogether(query, 2, 1)).toEqual({ data: null, error: { message: 'timeout' } });
  });
});
