import { useState } from 'react';
import { Link } from 'react-router';
import { activityHref, monthRange, tabHref, UNCATEGORISED } from '../../lib/activityLink';
import { categoryLook } from '../../lib/categoryLook';
import { NO_GROUP } from '../../lib/monthByDay';
import { Card, InfoButton } from '../../design-system/kit';
import { DayLines } from '../../design-system/charts';
import { ChartLegend } from '../../charts/Charts';
import Icon from '../../design-system/Icon';
import Unread from '../overview/Unread';

const SHOWN = 6;

export function GroupIcon({ name, icon }) {
  const look = categoryLook(name);
  return (
    <span className="hm-ic" data-colour={look.colour} style={{ background: `var(--${look.colour})` }}>
      <Icon name={icon ?? look.icon} />
    </span>
  );
}

// This month's spending, two ways that answer each other: a line by day
// against the usual month, and the groups under it. Choosing a group draws
// its own line; choosing it again goes back to all of them.
export default function HomeSpending({ month, money, now, unread = [] }) {
  const [group, setGroup] = useState(null);
  const [pick, setPick] = useState(null);
  const [all, setAll] = useState(false);
  const name = now.toLocaleDateString('en-GB', { month: 'long' });
  if (unread.length > 0) {
    return (
      <>
        <Card title={`${name} day by day`} className="hm-days">
          <Unread sources={unread} what="The line isn’t shown." />
        </Card>
        <Card title="Where it went" className="hm-where">
          <Unread sources={unread} what="Where it went isn’t shown." />
        </Card>
      </>
    );
  }
  const chosen = month.groups.find((g) => g.id === group) ?? null;
  const view = chosen ?? month;
  const colour = chosen ? `var(--${categoryLook(chosen.name).colour})` : 'var(--accent)';
  // Nothing recorded yet: a month to compare with, not a saving to cheer.
  const fresh = !(month.spent > 0.005);
  const gap = !fresh && view.usualByNow !== null && view.usualByNow >= 1 ? view.spent - view.usualByNow : null;
  const range = monthRange(now.getFullYear(), now.getMonth() + 1);
  const biggest = Math.max(1, ...month.groups.map((g) => Math.max(g.spent, g.usualMonth ?? 0)));
  const rows = all ? month.groups : month.groups.slice(0, SHOWN);
  const ticks = [0, 7, 14, 21, month.days - 1].map((i) => ({ i, label: String(i + 1) }));
  return (
    <>
      <Card
        title={chosen ? `${chosen.name} day by day` : `${name} day by day`}
        className="hm-days"
        info={
          <InfoButton about="the usual month">
            Your usual month is the average of the last {month.monthsUsed || 'few'} finished months, day by day. A month with hardly any records is left out, so it can&apos;t make a normal month look high.
          </InfoButton>
        }
        right={
          chosen ? (
            <>
              <Link className="ov-link" to={activityHref({ categoryId: chosen.id === NO_GROUP ? UNCATEGORISED : chosen.id, ...range })}>
                See these records →
              </Link>
              <button type="button" className="hm-link" onClick={() => setGroup(null)}>
                Show all spending
              </button>
            </>
          ) : null
        }
      >
        <div className="hm-days-head">
          <span className="hm-mid">
            <span className="hm-code">{money.code}</span>
            {money.fmt(view.spent)}
          </span>
          {fresh && month.usualMonth > 1 && <span className="hm-days-gap">so far. A usual month takes {money.fmt(view.usualMonth)}.</span>}
          {gap !== null && (
            <span className="hm-days-gap">
              <strong className={gap > 0 ? 'ds-neg' : 'ds-pos'}>{money.fmt(Math.abs(gap))}</strong> {gap > 0 ? 'more' : 'less'} than usual by the {ordinal(month.today)}
            </span>
          )}
        </div>
        {month.usual || month.spent > 0 ? (
          <>
            <DayLines
              ariaLabel={`${chosen ? chosen.name : 'Spending'} so far in ${name}${month.usual ? ', against the usual month' : ''}`}
              count={month.days}
              height={296}
              formatTick={(v) => money.fmtCompact(v)}
              lines={[...(view.usual ? [{ key: 'usual', values: view.usual, quiet: true }] : []), { key: 'now', values: view.line, colour, wash: true }]}
              ticks={ticks}
              restIndex={month.today - 1}
              activeIndex={pick}
              onActiveChange={setPick}
              tip={(i) => ({
                title: `${i + 1} ${name}`,
                rows: [...(i < view.line.length ? [{ label: 'This month', value: money.fmt(view.line[i]), colour }] : []), ...(view.usual ? [{ label: 'Usual', value: money.fmt(view.usual[i]), colour: 'var(--ink3)' }] : [])],
              })}
            />
            <ChartLegend items={[{ label: 'This month', color: colour, kind: 'line' }, ...(view.usual ? [{ label: 'Your usual month', color: 'var(--ink3)', kind: 'dash' }] : [])]} />
          </>
        ) : (
          <p className="hm-note">The line starts with the first purchase you record.</p>
        )}
      </Card>

      <Card
        title={fresh && month.groups.length > 0 ? 'Where it usually goes' : 'Where it went'}
        className="hm-where"
        right={
          <Link className="ov-link" to={tabHref('/money', 'budget')}>
            Budget →
          </Link>
        }
      >
        {month.groups.length === 0 ? (
          <div className="ov-muted">No spending this month.</div>
        ) : (
          <>
            <ul className="hm-groups">
              {rows.map((g) => {
                const over = g.usualByNow !== null && g.usualByNow >= 1 && g.spent - g.usualByNow > 50 && g.spent > g.usualByNow * 1.2;
                return (
                  <li key={g.id}>
                    <button type="button" className="hm-group" aria-pressed={group === g.id} onClick={() => setGroup(group === g.id ? null : g.id)}>
                      <GroupIcon name={g.name} />
                      <span className="hm-group-main">
                        <span className="hm-group-top">
                          <span className="hm-group-name">{g.name}</span>
                          <span className="hm-group-amount">{money.fmt(fresh ? g.usualMonth : g.spent)}</span>
                        </span>
                        <span className="hm-bar" aria-hidden="true">
                          <span style={{ width: `${(Math.max(0, fresh ? g.usualMonth : g.spent) / biggest) * 100}%`, background: `var(--${categoryLook(g.name).colour})`, opacity: fresh ? 0.45 : undefined }} />
                          {!fresh && (g.usualMonth ?? 0) >= 1 && <i style={{ left: `${(g.usualMonth / biggest) * 100}%` }} />}
                        </span>
                        <span className="hm-group-sub">
                          {fresh ? 'in a usual month' : g.usualByNow === null ? 'No usual month yet' : g.usualMonth < 1 ? 'Not in your usual month' : g.usualByNow < 1 ? `Usually ${money.fmt(g.usualMonth)} a month, later on` : `Usually ${money.fmt(g.usualByNow)} by now`}
                          {over && <strong className="ds-neg"> · running high</strong>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {month.groups.length > SHOWN && (
              <button type="button" className="hm-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
                {all ? 'Show fewer' : `Show all ${month.groups.length}`}
              </button>
            )}
            {month.usual && !fresh && <p className="hm-note">The mark on each bar is your usual whole month.</p>}
          </>
        )}
      </Card>
    </>
  );
}

const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
