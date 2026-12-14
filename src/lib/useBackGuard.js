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

  // Takes the guard entry away, then does `then` (the editor's close, save
  // or tab), and returns what it returns, in a promise. With no guard on, it
  // does it at once, in the same moment. `{ leaving: false }` is for a step
  // that changes the address but stays in the editor (a tab of a drawer that
  // keeps every tab drawn): the step lands on the real entry, and the guard
  // goes back on top of it.
  const release = (then = () => {}, { leaving = true } = {}) => {
    if (leaving) left.current = true;
    if (!armed.current) return Promise.resolve(then());
    return new Promise((resolve) => {
      releasing.current = () => resolve(then());
      window.history.back();
    });
  };

  return { release };
}
