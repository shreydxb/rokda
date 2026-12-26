import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { REFRESH_EVERY_MS, STALE_AFTER_MS, useBackgroundRefresh } from './useBackgroundRefresh';
import { createSourceStore, viewOf } from './sourceStore';

// Loading a screen's records, and keeping them fresh while it is open.
//
// One entry per source, failures reported per source rather than collapsed
// into one flag (QA-10), and a source that fails keeps what it last had rather
// than turning into an empty list.
//
// The records are held once for the whole app (lib/sourceStore.js), so a page
// opens on what another has read. They are read again:
//   - at once when the database says one of their tables changed
//     (lib/SourcesProvider.jsx);
//   - when the tab comes back into view or the browser comes back online,
//     if they are more than a minute old;
//   - every five minutes while the tab is in view;
//   - when "Refresh" is pressed, and after a save.
// Only the first load shows the skeleton. Every later one keeps the figures on
// screen and swaps them when the new ones arrive, so an open editor and its
// unsaved input are left alone.
export { REFRESH_EVERY_MS, STALE_AFTER_MS } from './useBackgroundRefresh';

// { store, live }: `live` while the page hears of changes as they happen. A
// screen rendered on its own, as in a test, holds its own records.
export const SourcesContext = createContext(null);
export const useLive = () => useContext(SourcesContext)?.live ?? false;

export function useSources(householdId, sources, emptyState) {
  const shared = useContext(SourcesContext);
  const [own] = useState(createSourceStore);
  const store = shared?.store ?? own;
  const live = shared?.live ?? false;
  const view = useMemo(() => viewOf(store, householdId, sources, emptyState), [store, householdId, sources, emptyState]);
  const state = useSyncExternalStore(store.subscribe, view);

  useEffect(() => {
    // While changes are announced, what is held is current; without that, a
    // minute is as long as it is trusted, as on coming back to the tab.
    if (householdId) store.ensure(householdId, sources, live ? REFRESH_EVERY_MS : STALE_AFTER_MS);
  }, [store, householdId, sources, live]);

  // After a save, or Refresh: this page's records first, which the caller
  // waits for, then whatever else is held, which the save may have moved too.
  // Not left to the announcement: a page opened next must never show the
  // figures from before your own save.
  const reload = useCallback(async () => {
    if (!householdId) return;
    const startedAt = Date.now();
    await store.read(householdId, sources);
    store.refresh(householdId, startedAt);
  }, [store, householdId, sources]);

  const loadedAtRef = useRef(null);
  const inFlightRef = useRef(false);
  useEffect(() => {
    loadedAtRef.current = state.loadedAt;
    inFlightRef.current = state.loading || state.refreshing;
  }, [state]);
  const again = useCallback(() => {
    if (householdId) store.ensure(householdId, sources, STALE_AFTER_MS);
  }, [store, householdId, sources]);
  useBackgroundRefresh({ reload: again, loadedAtRef, inFlightRef });

  return useMemo(() => ({ ...state, reload }), [state, reload]);
}
