import { useState } from 'react';
import { Link } from 'react-router';
import { scopeLabel, incompleteNote, visibleAccounts } from '../overviewMath';
import { unvaluedAccounts } from '../../lib/accounts';
import { visibleHoldings } from '../../lib/holdings';
import { isAwaitingFirstValuation } from '../../lib/valuation';
import { changeAcross, inRange, RANGES } from '../../lib/netWorthDays';
import { madeOf } from '../../lib/madeOf';
import { formatPct } from '../../lib/money';
import { Segmented } from '../../design-system/kit';
import PartsBar from '../../design-system/PartsBar';
import DatedLine from './DatedLine';
import '../../design-system/groups.css';
import './NetWorthHero.css';

const DAY = 86400000;

// Net worth, the figure Home and Wealth lead with: today's, how it moved over
// the days shown, the line itself once a few nights are recorded, and what it
// is made of. While a balance has never been entered it says how many are
// missing and offers the sheet that sets them, rather than passing a part off
// as the whole. `points` are dailyNetWorth's, the household's (one person's
// view has none: their today joined to the household's past drew a false
// drop). `range` and `onRange` let the page share the days shown; `children`
// go under the bar.
export default function NetWorthHero({ scope, me, members, trustworthy = true, money, nw, accounts, holdings, scopeMemberId, missing, points, onBalances, link = null, height = 200, range: asked, onRange, children }) {
  const [own, setOwn] = useState('91');
  const range = asked ?? own;
  const title = `Net worth${scope !== 'both' ? ` · ${scopeLabel(scope, me, members)}` : ''}`;
  if (!trustworthy) {
    return (
      <section className="ds-card nh-hero" aria-label={title}>
        <div className="nh-label">{title}</div>
        <div className="nh-figure ov-muted">Not available</div>
      </section>
    );
  }
  const shown = inRange(points, range);
  const change = changeAcross(shown);
  const span = points.length > 1 ? (points[points.length - 1].date - points[0].date) / DAY : 0;
  const incomplete = incompleteNote({ accounts: nw.unvalued, holdings: nw.unpricedHoldings }, { capitalised: false });
  const left = [...unvaluedAccounts(visibleAccounts(accounts, scopeMemberId)), ...visibleHoldings(holdings, scopeMemberId).filter(isAwaitingFirstValuation)].map((r) => r.name).filter(Boolean);
  return (
    <section className="ds-card nh-hero" aria-label={title}>
      <div className="nh-hero-top">
        <div>
          <div className="nh-label">
            {missing > 0 ? `${title}, so far` : title}
            {money.rateNote && <span className="ov-muted"> · {money.rateNote}</span>}
          </div>
          <div className="nh-figure">
            <span className="gr-code">{money.code}</span>
            {money.fmtBalance(nw.netWorth)}
          </div>
          {change && (
            <div className="nh-change">
              <strong className={change.absolute >= 0 ? 'ds-pos' : 'ds-neg'}>
                {change.absolute >= 0 ? '▲' : '▼'} {money.fmtSigned(change.absolute)}
              </strong>{' '}
              since {change.since}
              {change.pct !== null && Math.abs(change.pct) < 10 && `, ${change.pct < 0 ? '−' : '+'}${formatPct(Math.abs(change.pct), { decimals: 1 })}`}
            </div>
          )}
        </div>
        <div className="nh-hero-tools">
          {span > 30 && <Segmented label="Days shown" options={RANGES.filter((r, i) => i === 0 || r.days === null || span > RANGES[i - 1].days)} value={range} onChange={onRange ?? setOwn} />}
          {missing === 0 && (
            <button type="button" className="ds-btn" onClick={onBalances}>
              Update balances
            </button>
          )}
          {link && (
            <Link className="ov-link" to={link}>
              Net worth →
            </Link>
          )}
        </div>
      </div>

      {missing > 0 && (
        <div className="nh-missing">
          <span>
            <strong>{missing === 1 ? 'One balance is missing' : `${missing} balances are missing`}</strong>, so this isn’t the whole picture yet.
          </span>
          <button type="button" className="ds-btn ds-btn-primary" onClick={onBalances}>
            Enter balances
          </button>
        </div>
      )}
      {incomplete && <div className="gr-note ds-warn-ink">{`Incomplete — ${incomplete}${left.length > 0 ? ` (${left.join(', ')})` : ''}`}</div>}

      {shown.length > 2 ? (
        <DatedLine key={range} points={shown} name="Net worth" money={money} height={height} ariaLabel={`Net worth over ${Math.round((shown[shown.length - 1].date - shown[0].date) / DAY)} days`} />
      ) : (
        scope === 'both' && missing === 0 && <p className="gr-note">Rokda now records this every night by itself, so its line grows from here.</p>
      )}

      <PartsBar
        label="What you own"
        parts={madeOf(accounts, holdings, scopeMemberId)}
        format={money.fmt}
        after={
          nw.liabilities > 0.5 && (
            <>
              You owe <b>−{money.fmt(nw.liabilities)}</b>
            </>
          )
        }
      />
      {children}
    </section>
  );
}
