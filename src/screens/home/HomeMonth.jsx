import { Link } from 'react-router';
import { activityHref, tabHref } from '../../lib/activityLink';
import { isoDay } from '../../lib/day';
import { expectedDatesLabel } from '../../lib/expectedIncome';
import { formatPct } from '../../lib/money';
import { ProgressBar } from '../../design-system/kit';
import CarryBudget from '../money/CarryBudget';
import Unread from '../overview/Unread';

// The month in four figures: what came in, what went, what was kept, and what
// is safe to spend a day for the rest of it. The last is Budget's own figure
// (lib/budgetInsights.js monthOutlook), and its bar is Budget's track. The
// budget is the household's, so one person's view leaves it out.
export default function HomeMonth({ p, money, now, expected, budget, outlook, carry, onCarried, household, unread = [] }) {
  if (unread.length > 0) {
    return (
      <section className="ds-card hm-month" aria-label="This month">
        <Unread sources={unread} what="Income, spending and saving aren’t shown." />
      </section>
    );
  }
  const used = budget && budget.budgeted > 0 ? budget.spent / budget.budgeted : null;
  return (
    <section className="ds-card hm-month" aria-label="This month">
      <Tile label="Came in" value={money.fmt(p.income)}>
        {expected.items.length > 0 ? `${p.income > 0 ? 'More pay' : 'Pay'} expected ${expectedDatesLabel(expected.items)} · ${money.fmt(expected.total)}` : null}
      </Tile>
      <Tile label="Went out" value={money.fmt(p.spend)}>
        <Link className="ov-link" to={activityHref({ from: isoDay(p.start), to: isoDay(now) })}>
          {p.count} transaction{p.count === 1 ? '' : 's'}
        </Link>
      </Tile>
      <Tile label="Kept" value={money.fmtSigned(p.saved)} tone={p.saved < 0 ? 'neg' : null}>
        {p.rate !== null ? `${formatPct(p.rate)} of income` : null}
      </Tile>
      {household &&
        (budget ? (
          <Tile label={outlook?.perDay > 0 ? 'Safe to spend a day' : 'Budget left'} value={outlook?.perDay > 0 ? money.fmt(outlook.perDay) : money.fmtBalance(budget.budgeted - budget.spent)} tone={used > 1 ? 'neg' : null}>
            <ProgressBar label="Budget" value={budget.spent} max={budget.budgeted} tick={budget.elapsedFraction * budget.budgeted} tone={used > 1 ? 'neg' : 'accent'} format={money.fmt} />
            <Link className="ov-link" to={tabHref('/money', 'budget')}>
              {money.fmt(budget.spent)} of {money.fmt(budget.budgeted)}
            </Link>
          </Tile>
        ) : (
          <Tile label="Safe to spend a day" value="—">
            {carry ? (
              <CarryBudget carry={carry} onSaved={onCarried} small />
            ) : (
              <Link className="ov-link" to={tabHref('/money', 'budget')}>
                Set a budget →
              </Link>
            )}
          </Tile>
        ))}
    </section>
  );
}

function Tile({ label, value, tone, children }) {
  return (
    <div className="hm-tile">
      <div className="hm-label">{label}</div>
      <div className={`hm-tile-figure${tone ? ` ds-${tone}` : ''}`}>{value}</div>
      <div className="hm-tile-sub">{children}</div>
    </div>
  );
}
