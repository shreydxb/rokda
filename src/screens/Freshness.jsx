import { loadedLabel } from '../lib/freshness';
import { useLive } from '../lib/useSources';
import Icon from '../design-system/Icon';
import './Freshness.css';

// When this page last read the household's records, and a way to read them
// again (product review, 15 October). It is the page's own read time: a
// balance keeps its "as of" date and a price its "priced" date, and reading
// the page again changes neither. The page also reads again by itself when it
// comes back into view and every few minutes (lib/useSources.js).
export default function Freshness({ title, kicker = null, tools = null, loadedAt, refreshing, onRefresh }) {
  const live = useLive();
  const label = refreshing ? 'Refreshing…' : loadedLabel(loadedAt);
  // The revamp (design/prototype): the button is a refresh icon with the time
  // it last read beside it; the full "Loaded 14 Nov, 14:32" is its hover.
  // While changes are heard as they happen, the mark says more than a time.
  const time = loadedAt && !live ? loadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <div className="fresh-row">
      {/* One header row on every screen (review P1): an optional line above
          the title, then the screen's own controls before refresh. */}
      <div className="fresh-left">
        {kicker && <div className="fresh-kicker">{kicker}</div>}
        {title ? <h1 className="fresh-title">{title}</h1> : <span />}
      </div>
      <div className="fresh-right">
      {tools}
      {/* Changes are heard as they happen (lib/SourcesProvider.jsx); without
          the mark the page still reads again by itself every few minutes. */}
      {live && (
        <span className="fresh-live" title="Changes from Telegram, your other devices and your partner show here by themselves">
          Live
        </span>
      )}
      <span className="fresh" aria-live="polite">
        {/* "Refreshing…" is a status and shows; "Loaded 14:32" is said to
            screen readers, and shown as the button's time. */}
        <span className={refreshing ? 'fresh-status' : 'fresh-when'}>{label}</span>
        {onRefresh && (
          <button type="button" className="fresh-btn" data-spin={refreshing || undefined} onClick={onRefresh} disabled={refreshing} title={label || undefined} aria-label="Refresh">
            <Icon name="refresh" />
            {time && <span aria-hidden="true">{time}</span>}
          </button>
        )}
      </span>
      </div>
    </div>
  );
}
