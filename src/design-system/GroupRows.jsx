import { useState } from 'react';
import { categoryLook } from '../lib/categoryLook';
import GroupIcon from './GroupIcon';

const SHOWN = 6;

// A month's groups of spending as rows to choose from (monthByDay's groups):
// each amount as a bar, with a mark at its usual whole month. `fresh` is a
// month with nothing in it yet, which shows the usual one instead; `done` one
// that is over, so what is usual is all of it. `linesOf` gives the chosen
// group's own categories, listed under it.
export default function GroupRows({ groups, fresh = false, done = false, format, chosen = null, onChoose, linesOf = null }) {
  const [all, setAll] = useState(false);
  const biggest = Math.max(1, ...groups.map((g) => Math.max(g.spent, g.usualMonth ?? 0)));
  // The chosen one stays in view when the list is short.
  const rows = all ? groups : groups.filter((g, i) => i < SHOWN || g.id === chosen);
  const usualText = (g) => {
    if (fresh) return 'in a usual month';
    if (g.usualByNow === null) return 'No usual month yet';
    if (g.usualMonth < 1) return 'Not in your usual month';
    if (done) return `Usually ${format(g.usualMonth)}`;
    return g.usualByNow < 1 ? `Usually ${format(g.usualMonth)} a month, later on` : `Usually ${format(g.usualByNow)} by now`;
  };
  return (
    <>
      <ul className="gr-groups">
        {rows.map((g) => {
          const over = g.usualByNow !== null && g.usualByNow >= 1 && g.spent - g.usualByNow > 50 && g.spent > g.usualByNow * 1.2;
          const shown = fresh ? g.usualMonth : g.spent;
          const lines = g.id === chosen && linesOf ? linesOf(g.id) : [];
          return (
            <li key={g.id}>
              <button type="button" className="gr-group" aria-pressed={chosen === g.id} onClick={() => onChoose(chosen === g.id ? null : g.id)}>
                <GroupIcon name={g.name} />
                <span className="gr-group-main">
                  <span className="gr-group-top">
                    <span className="gr-group-name">{g.name}</span>
                    <span className="gr-group-amount">{format(shown)}</span>
                  </span>
                  <span className="gr-bar" aria-hidden="true">
                    <span style={{ width: `${(Math.max(0, shown) / biggest) * 100}%`, background: `var(--${categoryLook(g.name).colour})`, opacity: fresh ? 0.45 : undefined }} />
                    {!fresh && (g.usualMonth ?? 0) >= 1 && <i style={{ left: `${(g.usualMonth / biggest) * 100}%` }} />}
                  </span>
                  <span className="gr-group-sub">
                    {usualText(g)}
                    {over && !fresh && <strong className="ds-neg"> · {done ? 'ran high' : 'running high'}</strong>}
                  </span>
                </span>
              </button>
              {lines.length > 1 && (
                <ul className="gr-lines" aria-label={`${g.name}, by category`}>
                  {lines.map((l) => (
                    <li key={l.id}>
                      <span>{l.name}</span>
                      <span>{format(l.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {groups.length > SHOWN && (
        <button type="button" className="gr-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${groups.length}`}
        </button>
      )}
    </>
  );
}
