import { useEffect, useRef } from 'react';

// The browser's Back, for a drawer with unsaved work (SHR-387). A drawer
// opened through the address closes when Back takes the address away, and
// whatever was typed went with it, without the "Discard changes?" that
// Cancel and Escape ask first.
//
// While `dirty`, this puts one extra history entry on top, at the same
// address. Back then only takes that entry away: the address does not
// change, the drawer stays, and `onBack` runs (the editor asks "Discard
// changes?", as Escape does). The entry goes back on while the work stays
// unsaved, so each Back asks.
//
// The app's router can't block a navigation (it isn't a data router), which
// is why the guard is an entry rather than a refusal. Every way the editor
// leaves on purpose (Save, Discard, a tab) calls `release` first, which takes
// the entry away again and resolves once it has gone, so the drawer's own
// close steps back from where it was opened rather than onto the guard.
const MARK = 'rokdaBackGuard';

export function useBackGuard({ dirty, onBack }) {
  const armed = useRef(false);
  const releasing = useRef(null);
  // Released to leave: the entry doesn't go back on in the moment before the
  // drawer closes.
  const left = useRef(false);
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!dirty || armed.current || releasing.current || left.current) return;
    window.history.pushState({ ...(window.history.state ?? {}), [MARK]: true }, '');
    armed.current = true;
  });

  useEffect(() => {
    const onPop = () => {
      if (!armed.current) return;
      armed.current = false;
      const done = releasing.current;
      if (done) {
        releasing.current = null;
        done();
        return;
      }
      onBackRef.current?.();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Left some other way (the account deleted elsewhere): the entry is
      // taken away if it is still the one shown, so a later Back isn't spent
      // on it. After a link, the entry is behind the new page and stays.
      if (armed.current && window.history.state?.[MARK]) window.history.back();
      armed.current = false;
    };
  }, []);

  // Takes the guard entry away before the editor leaves; resolves at once
  // when there is none.
  const release = () => {
    left.current = true;
    if (!armed.current) return Promise.resolve();
    return new Promise((resolve) => {
      releasing.current = resolve;
      window.history.back();
    });
  };

  return { release };
}
