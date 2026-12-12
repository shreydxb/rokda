import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { spreadForMonths } from '../../lib/spread';
import { useNow } from '../../lib/useNow';
import { useMonthParam } from '../../lib/useMonthParam';
import { useScope } from '../../lib/ScopeContext';
import { resolveScopeMemberId } from '../../lib/scope';
import { formatMoney, formatSigned } from '../../lib/money';
import { averageRate, cashFlow, monthlyFlow } from '../../lib/cashFlow';
import { activityHref, monthRange, UNCATEGORISED } from '../../lib/activityLink';
import { Card, EmptyState, InfoButton, KpiStrip, MonthStepper, Segmented } from '../../design-system/kit';
import { neverLoaded } from '../../lib/loadState';
import Withheld from '../planning/Withheld';
import { Tools } from '../PageTools';
import CashFlowDiagram from './CashFlowDiagram';
import './CashFlow.css';

// Money -> Cash flow (docs/decisions.md, "Cash flow shows where the money
// went"): a month's or a year's money in and out, the flow from where it came
// from to where it went, and month by month how much of it was kept.

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const VIEWS = [
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
];
const pct = (v) => `${Math.round(v * 100)}%`;

export default function CashFlow({ me, members, data, loading }) {
  const { scope } = useScope();
  const scopeMemberId = resolveScopeMemberId(scope, me, members);
  const { transactions: records, categories, reload } = data;
  // A payment covering several months counts a share in each (lib/spread.js),
  // as on Budget.
  const transactions = useMemo(() => spreadForMonths(records), [records]);
  const now = useNow(data?.loadedAt);
  const [view, setView] = useState('month');
  const [cursor, setCursor] = useMonthParam(now);
  const [yearCursor, setYearCursor] = useState(now.getFullYear());

  if (loading) return <div className="ov-skel" aria-busy="true" />;
  const missing = neverLoaded(data, ['transactions', 'categories']);
  if (missing.length > 0) {
    return (
      <Withheld missing={missing} onRetry={reload}>
        Cash flow isn&rsquo;t shown, rather than shown as nothing coming in or going out.
      </Withheld>
    );
  }

  const year = view === 'year' ? yearCursor : cursor.getFullYear();
  const month = cursor.getMonth() + 1;
  const start = view === 'year' ? new Date(year, 0, 1) : new Date(year, month - 1, 1);
  const end = view === 'year' ? new Date(year + 1, 0, 1) : new Date(year, month, 1);
  const range = view === 'year' ? { from: `${year}-01-01`, to: `${year}-12-31` } : monthRange(year, month);
  const running = now >= start && now < end;
  const periodName = view === 'year' ? String(year) : `${MONTH_NAMES[month - 1]} ${year}`;
  const isFuture = start > now;

  const flow = cashFlow(transactions, categories, { start, end, scopeMemberId, now });
  // The table runs to the month on screen: the twelve before and including
  // it, or the year's months so far.
  const months = view === 'year' ? monthlyFlow(transactions, categories, { year, month: 12, count: 12, scopeMemberId, now }) : monthlyFlow(transactions, categories, { year, month, count: 12, scopeMemberId, now });
  const average = averageRate(months);

  const hrefFor = (node) => {
    if (node.kept || node.reserves || node.key === 'rest') return null;
    if (node.savings) return node.groups?.length === 1 && node.groups[0] ? activityHref({ categoryId: node.groups[0], ...range }) : null;
    return activityHref({ categoryId: node.categoryId ?? UNCATEGORISED, ...range });
  };

  const stepper =
    view === 'month' ? (
      <MonthStepper label={`${MONTH_LABELS[month - 1]} ${year}`} onPrev={() => setCursor(new Date(year, month - 2, 1))} onNext={() => setCursor(new Date(year, month, 1))} />
    ) : (
      <MonthStepper unit="year" label={String(yearCursor)} onPrev={() => setYearCursor(yearCursor - 1)} onNext={() => setYearCursor(yearCursor + 1)} />
    );

  return (
    <div className="cf">
      <Tools>
        <Segmented label="View" options={VIEWS} value={view} onChange={setView} />
        {stepper}
      </Tools>

      <Card className="cf-figures-card">
        <KpiStrip
          items={[
            { label: running ? 'Came in so far' : 'Came in', value: formatMoney(flow.income) },
            {
              label: running ? 'Went out so far' : 'Went out',
              value: formatMoney(flow.spend),
              sub: flow.putAway > 0 ? `${formatMoney(flow.putAway)} of it into savings` : 'Spending, after refunds',
            },
            { label: 'Kept', value: formatSigned(flow.kept), tone: flow.kept < 0 ? 'neg' : undefined, sub: flow.kept < 0 ? 'More went out than came in' : 'Came in, less what went out' },
            {
              label: 'Kept of income',
              info: (
                <InfoButton about="Kept of income">
                  What was kept out of what came in. Money put into a savings category counts as going out, as it does on Overview, so this is what stayed in the accounts on top of it. The average is over finished months with records, weighted by what came in.
                </InfoButton>
              ),
              value: flow.rate === null ? '—' : pct(flow.rate),
              sub: average ? `${pct(average.rate)} over the last ${average.months === 1 ? 'month' : `${average.months} months`}` : 'No finished month to compare',
            },
          ]}
        />
      </Card>

      <Card
        title="Where the money went"
        info={
          <InfoButton about="Where the money went">
            What came in, by where it came from, and where it went, by category group. Each band is as thick as its money. Transfers between your own accounts are neither; refunds count against what they refunded; a payment covering several months counts a share in each. Percentages are of what came in. Open a name for its records.
          </InfoButton>
        }
        right={
          <Link className="ov-link" to={activityHref(range)}>
            Records →
          </Link>
        }
      >
        {isFuture ? (
          <EmptyState title={`${periodName} hasn’t started`} body="Its money in and out shows here once it has." />
        ) : !flow.hasData ? (
          <EmptyState title={`Nothing recorded in ${periodName}`} body="Records you add or import for it show here." />
        ) : (
          <>
            <CashFlowDiagram flow={flow} label={`Where the money went in ${periodName}`} hrefFor={hrefFor} />
            {(flow.income === 0 || flow.hiddenRefunds > 0) && (
              <p className="cf-note">
                {flow.income === 0 ? `Nothing came in ${running ? 'so far' : ''} in ${periodName}, so it all came from savings and balances. ` : ''}
                {flow.hiddenRefunds > 0 ? `${formatMoney(flow.hiddenRefunds)} of refunds came back for a group with less spent, so it isn’t drawn; it is in the figures above.` : ''}
              </p>
            )}
          </>
        )}
      </Card>

      <MonthTable months={months} selected={view === 'month' ? `${year}-${month}` : null} average={average} onPick={(m) => {
          setView('month');
          setCursor(new Date(m.year, m.month - 1, 1));
        }} view={view} />
    </div>
  );
}

// Month by month: what came in, went out and was kept, and the rate, with the
// average under them. A month opens in the flow above.
function MonthTable({ months, selected, average, onPick, view }) {
  // Months before the first with any records are left off: a household that
  // started recording in October has no use for nine rows of nothing.
  const first = months.findIndex((m) => m.hasData);
  if (first < 0) return null;
  const shown = months.slice(first).reverse();
  return (
    <Card title={view === 'year' ? 'Each month' : 'The last 12 months'} flush>
      <div className="ds-table-wrap" role="region" aria-label="Money in and out by month" tabIndex={0}>
        <table className="ds-table cf-table">
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col" className="ds-num">
                Came in
              </th>
              <th scope="col" className="ds-num">
                Went out
              </th>
              <th scope="col" className="ds-num">
                Into savings
              </th>
              <th scope="col" className="ds-num">
                Kept
              </th>
              <th scope="col" className="ds-num">
                Kept of income
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => {
              const key = `${m.year}-${m.month}`;
              const label = `${MONTH_LABELS[m.month - 1]} ${m.year}${m.running ? ' · so far' : ''}`;
              return (
                <tr key={key} className={key === selected ? 'cf-row-on' : undefined} aria-current={key === selected ? 'true' : undefined}>
                  <th scope="row">
                    <button type="button" className="cf-month" onClick={() => onPick(m)} aria-label={`Show ${MONTH_NAMES[m.month - 1]} ${m.year}`}>
                      {label}
                    </button>
                  </th>
                  {m.hasData ? (
                    <>
                      <td className="ds-num">{formatMoney(m.income)}</td>
                      <td className="ds-num">{formatMoney(m.spend)}</td>
                      <td className="ds-num cf-quiet">{m.putAway > 0 ? formatMoney(m.putAway) : '—'}</td>
                      <td className={`ds-num${m.kept < 0 ? ' cf-neg' : ''}`}>{formatSigned(m.kept)}</td>
                      <td className="ds-num">{m.rate === null ? '—' : pct(m.rate)}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="cf-quiet">
                      No records
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {average && (
            <tfoot>
              <tr>
                <th scope="row">{`Finished months (${average.months})`}</th>
                <td className="ds-num">{formatMoney(average.income)}</td>
                <td className="ds-num">{formatMoney(average.income - average.kept)}</td>
                <td className="ds-num cf-quiet" />
                <td className={`ds-num${average.kept < 0 ? ' cf-neg' : ''}`}>{formatSigned(average.kept)}</td>
                <td className="ds-num">{pct(average.rate)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}
