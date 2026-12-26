import { formatPct } from '../lib/money';
import './PartsBar.css';

// A whole in its parts: one bar in the parts' colours, and under it each
// part's name and amount. `parts` are { id, label, value, colour }, the colour
// a token's name (k1) or any CSS colour; `after` sits at the end of the names.
// Without `names` the caller lists the parts itself.
const paint = (colour) => (/^k\d$/.test(colour) ? `var(--${colour})` : colour);

export default function PartsBar({ label, parts: given, format, after = null, names = true }) {
  const parts = given.filter((p) => p.value > 0);
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!(total > 0)) return null;
  return (
    <div className="ds-parts">
      <div className="ds-parts-bar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${formatPct(p.value / total)}`).join(', ')}`}>
        {parts.map((p) => (
          <span key={p.id} data-colour={p.colour} title={`${p.label}: ${format(p.value)}`} style={{ flexGrow: p.value, background: paint(p.colour) }}>
            {p.value / total > 0.09 ? formatPct(p.value / total) : ''}
          </span>
        ))}
      </div>
      {names && (
        <ul className="ds-parts-keys">
          {parts.map((p) => (
            <li key={p.id}>
              <i style={{ background: paint(p.colour) }} />
              {p.label} <b>{format(p.value)}</b>
            </li>
          ))}
          {after && <li className="ds-parts-after">{after}</li>}
        </ul>
      )}
    </div>
  );
}
