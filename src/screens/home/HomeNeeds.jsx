import { useState } from 'react';
import { Link } from 'react-router';
import { parseDay } from '../../lib/day';
import { fileableCategories } from '../../lib/fileableCategories';
import { TODO_GROUPS } from '../../lib/todo';
import { couldntLoad } from '../../lib/loadState';

const SHOWN = 3;

// What is waiting on someone (lib/todo.js), kept small: the three most
// pressing as tiles, each with the one button that settles it, and the rest
// on request, by group. With nothing waiting it is one quiet line.
// unread: the sources it is built from that never loaded. With any of them,
// an empty list is not "all clear", and a list may not be all.
export default function HomeNeeds({ rows, money, categories, categorise, markReviewed, onMarkPaid, onBalances, unread = [], checking = false }) {
  const [all, setAll] = useState(false);
  const act = { money, categories, categorise, markReviewed, onMarkPaid, onBalances };
  // The most pressing first, whatever their group.
  const pressing = [...rows].sort((a, b) => (a.tone === 'neg' ? 0 : 1) - (b.tone === 'neg' ? 0 : 1));
  return (
    <section className="hm-needs" aria-label="To do">
      {rows.length === 0 ? (
        <p className="hm-clear">{checking ? 'Checking what needs you…' : unread.length > 0 ? `${couldntLoad(unread)} What needs you may not show.` : 'All clear. Nothing needs you today.'}</p>
      ) : (
        <>
          {!all && (
            <ul className="hm-needs-tiles">
              {pressing.slice(0, SHOWN).map((row) => (
                <Need key={row.id} row={row} {...act} />
              ))}
            </ul>
          )}
          {all &&
            TODO_GROUPS.map((group) => {
              const inGroup = rows.filter((r) => r.group === group);
              if (inGroup.length === 0) return null;
              return (
                <div key={group}>
                  <h2 className="hm-needs-group">{group}</h2>
                  <ul className="hm-needs-tiles">
                    {inGroup.map((row) => (
                      <Need key={row.id} row={row} {...act} />
                    ))}
                  </ul>
                </div>
              );
            })}
          <div className="hm-needs-foot">
            {rows.length > SHOWN && (
              <button type="button" className="hm-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
                {all ? 'Show fewer' : `Show all ${rows.length}`}
              </button>
            )}
            {unread.length > 0 && <span>{couldntLoad(unread)} This may not be all.</span>}
          </div>
        </>
      )}
    </section>
  );
}

function Need({ row, money, categories, categorise, markReviewed, onMarkPaid, onBalances }) {
  const { action } = row;
  const tx = action.kind === 'review' ? action.tx : null;
  const status = tx ? `${row.status} · ${parseDay(tx.occurred_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${money.fmtBalance(tx.amount)}` : row.status;
  return (
    <li className="hm-need">
      <span className={`hm-need-mark hm-need-${row.tone}`} aria-hidden="true" />
      <span className="hm-need-text">
        <span className="hm-need-title">{row.title}</span>
        <span className="hm-need-status">{status}</span>
      </span>
      {tx ? (
        <span className="hm-need-actions">
          {/* A split record's categories are its lines; it is categorised in its editor. */}
          {!tx.is_split && (
            <select className="ds-select ov-attn-select" aria-label={`Category for ${row.title}`} defaultValue="" onChange={(e) => e.target.value && categorise(tx, e.target.value)}>
              <option value="" disabled>
                Categorise…
              </option>
              {fileableCategories(categories).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="ds-btn ds-btn-sm" onClick={() => markReviewed(tx)}>
            Mark reviewed
          </button>
        </span>
      ) : action.kind === 'mark-paid' ? (
        <button type="button" className="ds-btn ds-btn-sm" onClick={() => onMarkPaid(action.recurringId, action.dueOn)}>
          {action.label}
        </button>
      ) : action.kind === 'balances' ? (
        <button type="button" className="ds-btn ds-btn-sm" onClick={onBalances}>
          {action.label}
        </button>
      ) : (
        <Link className="ds-btn ds-btn-sm" to={action.href}>
          {action.label}
        </Link>
      )}
    </li>
  );
}
