import { useState } from 'react';
import { Link } from 'react-router';
import { formatMoney, formatSigned } from '../../lib/money';
import { dayRows, shops } from '../../lib/spending';
import { activityHref, monthRange, UNCATEGORISED } from '../../lib/activityLink';
import { categoryParts } from '../../lib/splits';
import { NO_GROUP } from '../../lib/monthByDay';
import { isoDay } from '../../lib/day';
import { Card, InfoButton, Segmented } from '../../design-system/kit';
import GroupIcon from '../../design-system/GroupIcon';

const STEP = 7;

// Beside the calendar: the shops most was spent at, over the month or the
// twelve on the chart (`yearRange`); or, with a day chosen, that day's records, each opening its editor.
export default function SpendingShops({ transactions, categories, scopeMemberId, now, year, month, monthName, yearRange, fresh, group, day, onDay, onOpen }) {
  // A month with nothing in it yet opens on the year.
  const [span, setSpan] = useState(fresh ? 'year' : 'month');
  const [count, setCount] = useState(STEP);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const nameOf = (id) => catById.get(id)?.name ?? null;
  const args = { transactions, categories, scopeMemberId, now, group: group?.id ?? null };
  const category = group ? (group.id === NO_GROUP ? UNCATEGORISED : group.id) : undefined;

  if (day !== null) {
    const rows = dayRows({ ...args, year, month, day });
    const date = new Date(year, month - 1, day);
    const on = isoDay(date);
    return (
      <Card
        title={date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        className="sp-shops"
        right={
          <button type="button" className="gr-link" onClick={onDay}>
            Back to shops
          </button>
        }
      >
        {rows.length === 0 ? (
          <p className="gr-note">{group ? `Nothing spent on ${group.name} that day.` : 'Nothing spent that day.'}</p>
        ) : (
          <ul className="gr-list">
            {rows.map(({ t, amount }) => {
              const names = [...new Set(categoryParts(t).map((p) => p.categoryId).filter(Boolean))].map(nameOf).filter(Boolean);
              const first = catById.get(categoryParts(t).find((p) => p.categoryId)?.categoryId);
              return (
                <li key={t.id}>
                  <button type="button" className="gr-item" onClick={() => onOpen(t)}>
                    <GroupIcon name={group?.name ?? nameOf(first?.parent_id ?? first?.id)} />
                    <span className="gr-item-main">
                      <span className="gr-item-name">{t.merchant || 'Transaction'}</span>
                      <span className="gr-item-sub">
                        {names.length ? names.join(', ') : 'Uncategorised'}
                        {t.kind === 'refund' && ' · Refund'}
                        {t.spreadOf && ` · share ${t.spreadPart} of ${t.spreadMonths}`}
                      </span>
                    </span>
                    <span className={`gr-item-amount${amount < 0 ? ' ds-pos' : ''}`}>{formatSigned(-amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > 0 && (
          <p className="gr-note">
            <Link className="ov-link" to={activityHref({ categoryId: category, from: on, to: on })}>
              Open the day in Activity →
            </Link>
          </p>
        )}
      </Card>
    );
  }

  const range = span === 'month' ? monthRange(year, month) : yearRange;
  const list = shops({ ...args, ...range });
  const total = list.reduce((s, x) => s + x.total, 0);
  const three = list.slice(0, 3).reduce((s, x) => s + x.total, 0);
  return (
    <Card
      title={group ? `Biggest shops for ${group.name}` : 'Biggest shops'}
      className="sp-shops"
      info={<InfoButton about="the shops">What was spent at each, after refunds. One shop typed in different ways (capitals, dots, spaces) counts as one. Choose it to see its records.</InfoButton>}
      right={
        <Segmented
          label="Shops over"
          options={[
            { id: 'month', label: monthName },
            { id: 'year', label: '12 months' },
          ]}
          value={span}
          onChange={(v) => {
            setSpan(v);
            setCount(STEP);
          }}
        />
      }
    >
      {list.length === 0 ? (
        <p className="gr-note">{span === 'month' ? `Nothing recorded for ${monthName} yet.` : 'Nothing recorded in these twelve months.'}</p>
      ) : (
        <>
          <ul className="gr-list">
            {list.slice(0, count).map((s) => {
              const row = (
                <>
                  <GroupIcon name={s.group === NO_GROUP ? null : nameOf(s.group)} />
                  <span className="gr-item-main">
                    <span className="gr-item-name">{s.name}</span>
                    <span className="gr-item-sub">{s.count === 1 ? '1 payment' : s.count > 1 ? `${s.count} payments, about ${formatMoney(s.total / s.count)} each` : 'Share of an earlier payment'}</span>
                  </span>
                  <span className="gr-item-amount">{formatMoney(s.total)}</span>
                </>
              );
              // Records with no shop named have no name to look them up by.
              return (
                <li key={s.key || 'none'}>
                  {s.unnamed ? (
                    <span className="gr-item sp-item-still">{row}</span>
                  ) : (
                    <Link className="gr-item" to={activityHref({ categoryId: category, search: s.name, ...range })}>
                      {row}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          {list.length > count && (
            <button type="button" className="gr-link" onClick={() => setCount((c) => c + 20)}>
              {`Show more of ${list.length}`}
            </button>
          )}
          {list.length > 3 && <p className="gr-note">{`The top three took ${Math.round((three / total) * 100)}% of it.`}</p>}
        </>
      )}
    </Card>
  );
}
