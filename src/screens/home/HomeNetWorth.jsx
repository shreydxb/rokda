import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { scopeLabel, incompleteNote } from '../overviewMath';
import { changeAcross, dailyNetWorth, lastDays } from '../../lib/netWorthDays';
import { madeOf } from '../../lib/madeOf';
import { formatPct } from '../../lib/money';
import { Segmented } from '../../design-system/kit';
import { DayLines } from '../../design-system/charts';

const DAY = 86400000;
const RANGES = [
  { id: '30', label: '1M', days: 30 },
  { id: '91', label: '3M', days: 91 },
  { id: '365', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: null },
];

// Net worth, the figure Home leads with: today's, how it moved over the days
// shown, the line itself once a few nights are recorded (net_worth_days), and
// what it is made of. While a balance has never been entered it says how many
// are missing and offers the sheet that sets them, rather than passing a part
// off as the whole.
export default function HomeNetWorth({ scope, me, members, trustworthy, money, nw, accounts, holdings, scopeMemberId, missing, days, now, onBalances }) {
  const [range, setRange] = useState('91');
  const [pick, setPick] = useState(null);
  const title = `Net worth${scope !== 'both' ? ` · ${scopeLabel(scope, me, members)}` : ''}`;
  const parts = useMemo(() => madeOf(accounts, holdings, scopeMemberId), [accounts, holdings, scopeMemberId]);
  // The record is the household's, so one person's figure has no line: their
  // today joined to the household's past drew a false drop.
  const points = useMemo(() => (scope === 'both' ? dailyNetWorth(days, nw.netWorth, now) : []), [scope, days, nw.netWorth, now]);
  if (!trustworthy) {
    return (
      <section className="ds-card hm-hero" aria-label={title}>
        <div className="hm-label">{title}</div>
        <div className="hm-figure ov-muted">Not available</div>
      </section>
    );
  }
  const shown = lastDays(points, RANGES.find((r) => r.id === range).days);
  const change = changeAcross(shown);
  const span = points.length > 1 ? (points[points.length - 1].date - points[0].date) / DAY : 0;
  const incomplete = incompleteNote({ accounts: nw.unvalued, holdings: nw.unpricedHoldings }, { capitalised: false });
  const total = parts.reduce((s, p) => s + p.value, 0);
  const every = Math.max(1, Math.ceil(shown.length / 5));
  return (
    <section className="ds-card hm-hero" aria-label={title}>
      <div className="hm-hero-top">
        <div>
          <div className="hm-label">
            {missing > 0 ? `${title}, so far` : title}
            {money.rateNote && <span className="ov-muted"> · {money.rateNote}</span>}
          </div>
          <div className="hm-figure">
            <span className="hm-code">{money.code}</span>
            {money.fmtBalance(nw.netWorth)}
          </div>
          {change && (
            <div className="hm-change">
              <strong className={change.absolute >= 0 ? 'ds-pos' : 'ds-neg'}>
                {change.absolute >= 0 ? '▲' : '▼'} {money.fmtSigned(change.absolute)}
              </strong>{' '}
              since {change.since}
              {change.pct !== null && Math.abs(change.pct) < 10 && `, ${change.pct < 0 ? '−' : '+'}${formatPct(Math.abs(change.pct), { decimals: 1 })}`}
            </div>
          )}
        </div>
        <div className="hm-hero-tools">
          {span > 30 && <Segmented label="Days shown" options={RANGES.filter((r, i) => i === 0 || r.days === null || span > RANGES[i - 1].days)} value={range} onChange={setRange} />}
          {missing === 0 && (
            <button type="button" className="ds-btn" onClick={onBalances}>
              Update balances
            </button>
          )}
          <Link className="ov-link" to="/wealth">
            Net worth →
          </Link>
        </div>
      </div>

      {missing > 0 && (
        <div className="hm-missing">
          <span>
            <strong>{missing === 1 ? 'One balance is missing' : `${missing} balances are missing`}</strong>, so this isn’t the whole picture yet.
          </span>
          <button type="button" className="ds-btn ds-btn-primary" onClick={onBalances}>
            Enter balances
          </button>
        </div>
      )}
      {incomplete && <div className="hm-note ds-warn-ink">Incomplete — {incomplete}</div>}

      {shown.length > 2 ? (
        <DayLines
          ariaLabel={`Net worth over ${Math.round((shown[shown.length - 1].date - shown[0].date) / DAY)} days`}
          count={shown.length}
          height={200}
          level
          formatTick={(v) => money.fmtCompact(v)}
          lines={[{ key: 'net', values: shown.map((p) => p.value), wash: true }]}
          ticks={shown.map((p, i) => ({ i, label: p.label })).filter((t) => t.i === shown.length - 1 || (t.i % every === 0 && t.i < shown.length - every / 2))}
          activeIndex={pick}
          onActiveChange={setPick}
          tip={(i) => ({ title: shown[i].label, rows: [{ label: 'Net worth', value: `${money.code} ${money.fmtBalance(shown[i].value)}`, colour: 'var(--accent)' }] })}
        />
      ) : (
        scope === 'both' && missing === 0 && <p className="hm-note">Rokda now records this every night by itself, so its line grows from here.</p>
      )}

      {total > 0 && (
        <div className="hm-made">
          <div className="hm-made-bar" role="img" aria-label={`What you own: ${parts.map((p) => `${p.label} ${formatPct(p.value / total)}`).join(', ')}`}>
            {parts.map((p) => (
              <span key={p.id} title={`${p.label}: ${money.code} ${money.fmt(p.value)}`} style={{ flexGrow: p.value, background: `var(--${p.colour})` }}>
                {p.value / total > 0.09 ? formatPct(p.value / total) : ''}
              </span>
            ))}
          </div>
          <ul className="hm-keys">
            {parts.map((p) => (
              <li key={p.id}>
                <i style={{ background: `var(--${p.colour})` }} />
                {p.label} <b>{money.fmt(p.value)}</b>
              </li>
            ))}
            {nw.liabilities > 0.5 && (
              <li className="hm-owed">
                You owe <b>−{money.fmt(nw.liabilities)}</b>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
