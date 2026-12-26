import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabaseClient';
import { useHousehold } from './useHousehold';
import { SourcesContext } from './useSources';
import { createSourceStore } from './sourceStore';

// A save often touches several tables, and each announces itself: they are
// gathered for a moment and read once. A job that writes record after record
// (the nightly prices) is followed at this pace, not read for each one.
const GATHER_MS = 300;
const PACE_MS = 2000;

// Holds the household's records for every page inside it, and keeps them
// current (docs/decisions.md, "Pages share what they have read" and "An open
// page hears of a change").
//
// `sources` is everything the pages read: once the open page has its own, the
// rest are read behind it, so the next page opens at once. `onQuiet` runs
// then too, for fetching the other pages' code.
export default function SourcesProvider({ sources, onQuiet, children }) {
  const { household, reload: reloadHousehold } = useHousehold();
  const householdId = household?.id ?? null;
  const [store] = useState(createSourceStore);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!householdId) return undefined;
    let timer = null;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (store.busy(householdId)) return;
        stop();
        onQuiet?.();
        store.ensure(householdId, sources);
      }, 50);
    };
    const stop = store.subscribe(check);
    check();
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [store, householdId, sources, onQuiet]);

  useEffect(() => {
    if (!householdId) return undefined;
    const waiting = new Set();
    let timer = null;
    let readAt = 0;
    let missed = false;
    // A tab out of sight catches up when it is looked at.
    const flush = () => {
      timer = null;
      if (document.visibilityState === 'hidden' || waiting.size === 0) return;
      const tables = [...waiting];
      waiting.clear();
      readAt = Date.now();
      store.changed(householdId, tables);
      if (tables.includes('households') || tables.includes('household_members')) reloadHousehold();
    };
    // A turn later, so the page's own reads set out first, and so React's
    // double run of effects in development opens one line, not two.
    let channel = null;
    const opening = setTimeout(() => {
      channel = supabase
        .channel(`household:${householdId}`, { config: { private: true } })
        .on('broadcast', { event: 'changed' }, ({ payload }) => {
          if (typeof payload?.table !== 'string') return;
          waiting.add(payload.table);
          timer ??= setTimeout(flush, Math.max(GATHER_MS, readAt + PACE_MS - Date.now()));
        })
        .subscribe((status) => {
          const on = status === 'SUBSCRIBED';
          setLive(on);
          // Whatever changed while the line was down was announced to nobody.
          if (on && missed) store.refresh(householdId);
          missed = !on;
        });
    }, 0);
    document.addEventListener('visibilitychange', flush);
    return () => {
      clearTimeout(opening);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', flush);
      if (channel) supabase.removeChannel(channel);
    };
  }, [store, householdId, reloadHousehold]);

  const value = useMemo(() => ({ store, live }), [store, live]);
  return <SourcesContext.Provider value={value}>{children}</SourcesContext.Provider>;
}
