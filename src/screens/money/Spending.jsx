import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { spreadForMonths } from '../../lib/spread';
import { useNow } from '../../lib/useNow';
import { useMonthParam } from '../../lib/useMonthParam';
import { useScope } from '../../lib/ScopeContext';
import { resolveScopeMemberId } from '../../lib/scope';
import { formatCompact, formatMoney } from '../../lib/money';
import { monthKey, ordinal } from '../../lib/day';
import { monthActualsByCategory } from '../../lib/budget';
import { monthByDay, NO_GROUP } from '../../lib/monthByDay';
import { categoryLook } from '../../lib/categoryLook';
import { monthEnd, twelveMonths, whyDifferent } from '../../lib/spending';
import { activityHref, monthRange, tabHref, UNCATEGORISED } from '../../lib/activityLink';
import { neverLoaded } from '../../lib/loadState';
import { Card, EmptyState, InfoButton, MonthStepper } from '../../design-system/kit';
import { MonthColumns } from '../../design-system/charts';
import { ChartLegend } from '../../charts/Charts';
import GroupRows from '../../design-system/GroupRows';
import Withheld from '../planning/Withheld';
import { Tools } from '../PageTools';
import RecordEditor from './RecordEditor';
import SpendingDays from './SpendingDays';
import SpendingShops from './SpendingShops';
import './Spending.css';

// Money -> Spending (docs/decisions.md, "Spending is one question asked three
// ways"): twelve months by group, the chosen month day by day, and the shops.
// Choosing a month or a group changes all of it, and both are in the address,
// so Back from a record's list returns to the same view.
const GREY = 'k0';
const ORDER = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8'];
const longMonth = (year, month) => new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const shortMonth = (year, month) => new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'short' }).replace('Sept', 'Sep');

export default function Spending({ household, members, me, data, loading }) {
  const { scope } = useScope();
  const scopeMemberId = resolveScopeMemberId(scope, me, members);
  const { transactions: records, categories, reload } = data;
  // A payment covering several months counts a share in each (lib/spread.js),
  // as on Home and Budget.
  const transactions = useMemo(() => spreadForMonths(records), [records]);
  const now = useNow(data?.loadedAt);
  const [asked, setCursor] = useMonthParam(now);
  // Nothing has been spent in a month still to come, so the page stops at
  // this one.
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const cursor = asked > thisMonth ? thisMonth : asked;
  const year = cursor.getFullYear();
  const month = cursor.getMonth() + 1;
  const [params, setParams] = useSearchParams();
  const group = params.get('group');
  const setGroup = (id) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('group', id);
        else next.delete('group');
        return next;
      },
      { replace: true },
    );
  // The day chosen on the calendar, for the view it was chosen in.
  const [picked, setPicked] = useState(null);
  const [editing, setEditing] = useState(null);

  if (loading) return <div className="ov-skel" aria-busy="true" />;
  const missing = neverLoaded(data, ['transactions', 'categories']);
  if (missing.length > 0) {
    return (
      <Withheld missing={missing} onRetry={reload}>
        Spending isn&rsquo;t shown, rather than shown as nothing spent.
      </Withheld>
    );
  }
  if (records.length === 0) {
    return (
      <Card>
        <EmptyState title="Nothing recorded yet" body="Your spending shows here from the first purchase you add." />
      </Card>
    );
  }

  const args = { transactions, categories, scopeMemberId };
  // The last twelve months stay put while one of them is chosen, so the newer
  // ones can still be; a month before them brings its own twelve.
  const recent = cursor > new Date(now.getFullYear(), now.getMonth() - 12, 1);
  const last = recent ? thisMonth : cursor;
  const months = twelveMonths({ ...args, year: last.getFullYear(), month: last.getMonth() + 1, now });
  const shown = monthByDay({ ...args, now: monthEnd(year, month, now) });
  const running = cursor.getTime() === thisMonth.getTime();
  const name = longMonth(year, month);
  const monthName = name.split(' ')[0];
  const catById = new Map(categories.map((c) => [c.id, c]));
  const nameOf = (id) => (id === NO_GROUP ? 'Uncategorised' : (catById.get(id)?.name ?? 'Uncategorised'));
  // A group with nothing in this month or its usual one can still be the one
  // chosen: it reads as nothing spent, and its other months are drawn.
  const known = group && (group === NO_GROUP || catById.has(group));
  const chosen = known ? (shown.groups.find((g) => g.id === group) ?? { id: group, name: nameOf(group), spent: 0, usualByNow: shown.usual ? 0 : null, usualMonth: shown.usual ? 0 : null, line: shown.line.map(() => 0) }) : null;
  const focus = chosen ?? shown;
  const groups = chosen && !shown.groups.some((g) => g.id === chosen.id) ? [...shown.groups, chosen] : shown.groups;
  const fresh = !(shown.spent > 0.005);
  const gap = !fresh && focus.usualByNow !== null && focus.usualByNow >= 1 ? focus.spent - focus.usualByNow : null;
  const why = chosen || fresh ? [] : whyDifferent(shown);
  const range = monthRange(year, month);
  const category = chosen ? (chosen.id === NO_GROUP ? UNCATEGORISED : chosen.id) : undefined;

  // More groups than colours: the grey ones share a part of each column.
  const greys = new Set(months.flatMap((m) => [...m.groups].filter(([id, v]) => v > 0.005 && categoryLook(nameOf(id)).colour === GREY).map(([id]) => id)));
  const greyName = greys.size === 1 ? nameOf([...greys][0]) : 'Smaller groups';
  const columns = months.map((m) => ({
    key: m.key,
    year: m.year,
    month: m.month,
    label: shortMonth(m.year, m.month),
    name: longMonth(m.year, m.month) + (m.running ? ', so far' : ''),
    total: chosen ? (m.groups.get(chosen.id) ?? 0) : m.total,
    parts: chosen ? [{ key: chosen.id, name: chosen.name, colour: `var(--${categoryLook(chosen.name).colour})`, value: m.groups.get(chosen.id) ?? 0 }] : stack(m.groups, nameOf, greyName),
  }));

  // The chosen group's own categories this month.
  const byCategory = monthActualsByCategory(transactions, year, month, scopeMemberId, now);
  const linesOf = (id) =>
    [...byCategory]
      .filter(([c, amount]) => (catById.get(c)?.parent_id ?? c) === id && Math.abs(amount) > 0.005)
      .map(([c, amount]) => ({ id: c, name: c === id ? `${nameOf(id)}, no subcategory` : nameOf(c), amount }))
      .sort((a, b) => b.amount - a.amount);

  const viewKey = `${monthKey(cursor)} ${chosen?.id ?? ''} ${scopeMemberId ?? ''}`;
  const day = picked?.key === viewKey ? picked.day : null;

  return (
    <div className="sp">
      <Tools>
        <MonthStepper label={`${shortMonth(year, month)} ${year}`} onPrev={() => setCursor(new Date(year, month - 2, 1))} onNext={() => setCursor(new Date(year, month, 1))} nextDisabled={running} />
      </Tools>
      <div className="sp-grid">
        <Card
          title={chosen ? `${chosen.name}, twelve months` : 'Twelve months'}
          className="sp-year"
          info={
            <InfoButton about="twelve months">
              What was spent each month, after refunds. Moves between your own accounts don&rsquo;t count, and a payment covering several months counts a share in each. The dashed line is your usual month: the average of up to six finished months before this one, with a nearly empty month left out.
            </InfoButton>
          }
          right={
            <>
              <Link className="ov-link" to={activityHref({ categoryId: category, ...range })}>
                See the records →
              </Link>
              {chosen && (
                <button type="button" className="gr-link" onClick={() => setGroup(null)}>
                  Show all spending
                </button>
              )}
            </>
          }
        >
          <div className="gr-head">
            <span className="gr-mid">
              <span className="gr-code">AED</span>
              {formatMoney(focus.spent)}
            </span>
            <span className="gr-gap">
              {fresh ? (
                <>
                  {running ? `so far in ${monthName}` : `spent in ${name}`}
                  {(focus.usualMonth ?? 0) >= 1 && `. A usual month takes ${formatMoney(focus.usualMonth)}.`}
                </>
              ) : gap === null ? (
                running ? `so far in ${monthName}` : `spent in ${name}`
              ) : (
                <>
                  {running ? `so far in ${monthName}, ` : `in ${name}, `}
                  {Math.abs(gap) < 0.5 ? (
                    'the same as usual'
                  ) : (
                    <>
                      <strong className={gap > 0 ? 'ds-neg' : 'ds-pos'}>{formatMoney(Math.abs(gap))}</strong> {gap > 0 ? 'more' : 'less'} than usual
                    </>
                  )}
                  {running ? ` by the ${ordinal(shown.today)}` : ''}
                </>
              )}
            </span>
          </div>
          {why.length > 0 && (
            <p className="gr-why">
              Mostly {why.map((g) => `${g.name} (${formatMoney(Math.abs(g.gap))} ${g.gap > 0 ? 'more' : 'less'})`).join(' and ')}.
            </p>
          )}
          <MonthColumns
            ariaLabel={`${chosen ? chosen.name : 'Spending'} by month, choose one`}
            columns={columns}
            selected={monthKey(cursor)}
            onSelect={(c) => setCursor(new Date(c.year, c.month - 1, 1))}
            usual={focus.usualMonth}
            height={300}
            format={formatMoney}
            formatTick={formatCompact}
          />
          <ChartLegend items={[...((focus.usualMonth ?? 0) >= 1 ? [{ label: 'Your usual month', color: 'var(--ink2)', kind: 'dash' }] : []), ...(!chosen && greys.size > 0 ? [{ label: greyName, color: `var(--${GREY})` }] : [])]} />
        </Card>

        <Card
          title={fresh && groups.length > 0 ? 'Where it usually goes' : 'Where it went'}
          className="sp-where"
          right={
            <Link className="ov-link" to={tabHref('/money', 'budget', running ? {} : { month: monthKey(cursor) })}>
              Budget →
            </Link>
          }
        >
          {groups.length === 0 ? (
            <p className="gr-note">{`No spending in ${name}.`}</p>
          ) : (
            <>
              <GroupRows groups={groups} fresh={fresh} done={!running} format={formatMoney} chosen={chosen?.id ?? null} onChoose={setGroup} linesOf={linesOf} />
              {shown.usual && !fresh && <p className="gr-note">The mark on each bar is your usual whole month.</p>}
            </>
          )}
        </Card>

        <SpendingDays title={chosen ? `${chosen.name} by day` : 'By day'} year={year} month={month} line={focus.line} colour={chosen ? `var(--${categoryLook(chosen.name).colour})` : 'var(--accent)'} today={running ? now.getDate() : null} day={day} onDay={(d) => setPicked(d === null ? null : { key: viewKey, day: d })} />

        <SpendingShops {...args} key={viewKey} now={now} year={year} month={month} monthName={monthName} fresh={fresh} yearRange={{ from: `${months[0].key}-01`, to: monthRange(last.getFullYear(), last.getMonth() + 1).to }} group={chosen} day={day} onDay={() => setPicked(null)} onOpen={(t) => setEditing(records.find((r) => r.id === (t.spreadOf ?? t.id)) ?? null)} />
      </div>

      {editing && (
        <RecordEditor
          editing={editing}
          setEditing={setEditing}
          household={household}
          accounts={data.accounts}
          categories={categories}
          members={members}
          transactions={records}
          links={data.transactionLinks ?? []}
          categoryRules={data.categoryRules ?? []}
          fxHistory={data.fxRateHistory}
          onSaved={reload}
        />
      )}
    </div>
  );
}

// A month's column: each coloured group in the one order the colours were
// checked in (lib/categoryLook.js), then every grey one as a single part.
function stack(groups, nameOf, greyName) {
  const parts = [];
  let grey = 0;
  for (const [id, value] of groups) {
    const { colour } = categoryLook(nameOf(id));
    if (colour === GREY) grey += value;
    else parts.push({ key: id, name: nameOf(id), colour: `var(--${colour})`, value, at: ORDER.indexOf(colour) });
  }
  parts.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
  if (grey > 0.005) parts.push({ key: GREY, name: greyName, colour: `var(--${GREY})`, value: grey });
  return parts;
}
