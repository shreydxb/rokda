import { useState } from 'react';
import { Link } from 'react-router';
import { tabHref } from '../../lib/activityLink';
import { nativeAmountLabel } from '../../lib/recurring';
import { Card, Chip } from '../../design-system/kit';
import { DatedStrip, DayLines } from '../../design-system/charts';
import Unread from '../overview/Unread';

const ROWS = 5;
const DAY = 86400000;
const dayText = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).replace('Sept', 'Sep');

// The next 30 days: the household's cash as a line stepping down with each
// bill and card and up with pay (lib/cashAhead.js), the lowest it gets, and
// the next few in words. Until every bank and cash balance is entered there is
// no line, only when things are due.
// unread: the recurring bills, when they never loaded: "nothing due" would be
// a guess.
export default function HomeCash({ items, ahead, missingCash = 0, money, now, household = false, hasRecurring = true, unread = [] }) {
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState(null);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const onDay = (d) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
  const statusOf = (it) => (it.late ? 'late' : it.unconfirmed ? 'unconfirmed' : null);
  const tone = (it) => (Number(it.amount) > 0 ? 'pos' : it.late ? 'neg' : it.unconfirmed ? 'warn' : '');
  const amountText = (it) => (Number(it.amount) > 0 ? '+' : '−') + money.fmt(Math.abs(Number(it.amount)));
  const line = ahead && missingCash === 0;
  const short = line && ahead.low.value < 0;
  const biggest = line ? [...ahead.events].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 2) : [];
  return (
    <Card
      title="Next 30 days"
      className="hm-cash"
      right={
        <Link className="ov-link" to={tabHref('/money', 'recurring')}>
          Recurring →
        </Link>
      }
    >
      {unread.length > 0 && <Unread sources={unread} what="Bills and pay due aren’t shown." />}
      {unread.length === 0 && line && (
        <>
          <p className="hm-cash-say">
            {short ? (
              <>
                {household ? 'The household is' : 'You’re'} <strong className="ds-neg">short by {money.code} {money.fmt(-ahead.low.value)}</strong> on {dayText(onDay(ahead.low.day))}.
              </>
            ) : ahead.events.length === 0 ? (
              <>Nothing due is set up, so cash stays as it is.</>
            ) : (
              <>
                {household ? 'The household’s cash' : 'Your cash'} never drops below <strong>{money.code} {money.fmt(ahead.low.value)}</strong>
                {ahead.low.day > 0 && ` (${dayText(onDay(ahead.low.day))})`}.
              </>
            )}{' '}
            <span className="ov-muted">Before everyday spending.</span>
            {ahead.unknown > 0 && (
              <>
                {' '}
                <Chip tone="warn">{`${ahead.unknown} card${ahead.unknown === 1 ? '' : 's'} not converted`}</Chip>
              </>
            )}
          </p>
          <DayLines
            ariaLabel="Cash over the next 30 days"
            count={ahead.line.length}
            height={150}
            formatTick={(v) => money.fmtCompact(v)}
            lines={[{ key: 'cash', values: ahead.line, colour: short ? 'var(--neg)' : 'var(--k3)', wash: true, step: true }]}
            marks={biggest.map((e) => ({ i: e.day, value: ahead.line[e.day], label: e.name, below: e.amount < 0 }))}
            ticks={[0, 7, 14, 21, 30].map((i) => ({ i, label: i === 0 ? 'Today' : dayText(onDay(i)) }))}
            restIndex={0}
            activeIndex={pick}
            onActiveChange={setPick}
            tip={(i) => ({
              title: i === 0 ? 'Today' : dayText(onDay(i)),
              rows: [{ label: 'Cash', value: money.fmtBalance(ahead.line[i]), colour: 'var(--k3)' }, ...ahead.events.filter((e) => e.day === i).map((e) => ({ label: e.name, value: money.fmtSigned(e.amount) }))],
            })}
          />
        </>
      )}
      {unread.length === 0 && !line && items.length > 0 && (
        <>
          {missingCash > 0 && (
            <p className="hm-cash-say">
              With your bank and cash balances in, this shows whether they cover what’s due.
            </p>
          )}
          <DatedStrip
            days={30}
            ariaLabel={`${items.length} bills and pay days in the next 30 days`}
            marks={items.map((it) => ({ key: it.occurrenceKey, day: Math.max(0, Math.round((it.dueDate - today) / DAY)), amount: Number(it.amount), tone: tone(it), label: `${dayText(it.dueDate)} · ${it.name} · ${amountText(it)}` }))}
          />
        </>
      )}
      {items.length === 0 ? (
        unread.length > 0 ? null : <div className="ov-muted">{hasRecurring ? 'Nothing due in the next 30 days.' : 'No recurring bills or income set up yet.'}</div>
      ) : (
        <>
          <ul className="hm-list hm-due" role="list" id="hm-due">
            {(all ? items : items.slice(0, ROWS)).map((it) => {
              // The native amount sits with the amount, never in the name that
              // may be cut short.
              const native = nativeAmountLabel(it);
              const status = statusOf(it);
              return (
                <li key={it.occurrenceKey} className="hm-due-row">
                  <span className="hm-due-date">
                    <b>{it.dueDate.getDate()}</b>
                    {it.dueDate.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)}
                  </span>
                  <span className="hm-item-main">
                    <span className="hm-item-name">{it.name}</span>
                    <span className="hm-item-sub">{Number(it.amount) > 0 ? 'expected' : it.autopay ? 'autopay' : 'you pay this one'}</span>
                  </span>
                  {status === 'late' && <Chip tone="neg">Late</Chip>}
                  {status === 'unconfirmed' && <Chip tone="warn">Not confirmed</Chip>}
                  <span className={`hm-item-amount${Number(it.amount) > 0 ? ' ds-pos' : ''}`}>
                    {amountText(it)}
                    {native && <span className="hm-item-sub">{native}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {items.length > ROWS && (
            <button type="button" className="hm-link" aria-expanded={all} aria-controls="hm-due" onClick={() => setAll((v) => !v)}>
              {all ? 'Show fewer' : `Show all ${items.length}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
