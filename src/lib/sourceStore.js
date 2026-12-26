// The household's records as last read, held once for the whole app while it
// is open (docs/decisions.md, "Pages share what they have read"). Each page
// used to read everything again on opening and show a grey block until all of
// it arrived; now it opens on what is here and reads behind it.
//
// Held in memory only, never in the browser's storage, and dropped with the
// signed-in part of the app: signing out leaves nothing behind.
//
// A source is { key, run, empty?, tables? }: `run(householdId)` answers
// { data, error }, and `tables` names the database tables it rests on.

const NEW = { data: undefined, error: null, loaded: false, attempted: false, at: null, startedAt: 0, reading: 0, ticket: 0, source: null };

// Reading the same rows again must not look like new ones: every total on a
// page is worked out again when its records are a new list. Lists are compared
// as the JSON they arrived as.
function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

async function answer(source, householdId) {
  try {
    return await source.run(householdId);
  } catch (error) {
    return { data: null, error };
  }
}

export function createSourceStore() {
  // Entries are replaced, never changed, so a page can tell what moved.
  const entries = new Map();
  const listeners = new Set();
  const id = (householdId, key) => `${householdId}/${key}`;
  const get = (householdId, key) => entries.get(id(householdId, key)) ?? NEW;
  const set = (householdId, key, change) => entries.set(id(householdId, key), { ...get(householdId, key), ...change });
  const notify = () => listeners.forEach((listener) => listener());

  // Reads the sources together and puts them on screen together, so a page
  // never shows new balances beside old records. Only the newest read of a
  // source may land: a slow earlier one must not overwrite it.
  async function read(householdId, sources) {
    if (sources.length === 0) return;
    const startedAt = Date.now();
    const tickets = sources.map((source) => {
      const { ticket, reading } = get(householdId, source.key);
      set(householdId, source.key, { source, startedAt, ticket: ticket + 1, reading: reading + 1 });
      return ticket + 1;
    });
    notify();
    const results = await Promise.all(sources.map((source) => answer(source, householdId)));
    const at = new Date();
    sources.forEach((source, i) => {
      const entry = get(householdId, source.key);
      const change = { reading: entry.reading - 1 };
      if (entry.ticket === tickets[i]) {
        const { data, error } = results[i];
        change.attempted = true;
        change.error = error ?? null;
        // A source that fails keeps what it last had rather than turning into
        // an empty list, which reads as "you have none of these" (QA-10).
        if (!error) {
          const fresh = data ?? source.empty ?? [];
          Object.assign(change, { data: entry.loaded && same(entry.data, fresh) ? entry.data : fresh, loaded: true, at });
        }
      }
      set(householdId, source.key, change);
    });
    notify();
  }

  const held = (householdId) => [...entries].filter(([name, entry]) => name.startsWith(`${householdId}/`) && entry.source).map(([, entry]) => entry);

  return {
    get,
    read,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // Reads what is missing, or was last read longer than maxAge ago. What is
    // already on its way is left to arrive.
    ensure(householdId, sources, maxAge = Infinity) {
      const wanted = sources.filter((source) => {
        const entry = get(householdId, source.key);
        if (entry.reading > 0) return false;
        return !entry.attempted || (maxAge !== Infinity && (!entry.at || Date.now() - entry.at.getTime() > maxAge));
      });
      return read(householdId, wanted);
    },
    // Everything held that has not been asked for since `since`, give or take
    // the moment two parts of a page take to ask together.
    refresh(householdId, since = Infinity) {
      return read(householdId, held(householdId).filter((entry) => entry.startedAt < since - 50).map((entry) => entry.source));
    },
    // The held sources that rest on any of these tables.
    changed(householdId, tables) {
      return read(householdId, held(householdId).filter((entry) => (entry.source.tables ?? []).some((table) => tables.includes(table))).map((entry) => entry.source));
    },
    busy: (householdId) => held(householdId).some((entry) => entry.reading > 0),
  };
}

// What a page sees of the sources it asked for. Answers the same object until
// one of them moves, so a read for another page does not draw this one again.
export function viewOf(store, householdId, sources, emptyState) {
  let last = null;
  let seen = [];
  return () => {
    const now = sources.map((source) => (householdId ? store.get(householdId, source.key) : NEW));
    if (last && now.every((entry, i) => entry === seen[i])) return last;
    seen = now;
    const attempted = now.every((entry) => entry.attempted);
    const times = now.filter((entry) => entry.at).map((entry) => entry.at.getTime());
    last = {
      ...emptyState,
      loading: Boolean(householdId) && !attempted,
      refreshing: Boolean(householdId) && attempted && now.some((entry) => entry.reading > 0),
      errors: {},
      // `loaded` names every source that has loaded at least once. One that
      // failed before it ever loaded still holds its empty placeholder, which
      // a screen must not show as "you have none" (lib/loadState.js,
      // neverLoaded).
      loaded: {},
      // The oldest of them: everything on the page is at least this fresh.
      loadedAt: times.length > 0 ? new Date(Math.min(...times)) : null,
    };
    now.forEach((entry, i) => {
      const { key } = sources[i];
      if (entry.loaded) {
        last[key] = entry.data;
        last.loaded[key] = true;
      }
      if (entry.error) last.errors[key] = entry.error;
    });
    return last;
  };
}
