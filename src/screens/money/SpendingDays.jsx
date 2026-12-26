import { formatMoney } from '../../lib/money';
import { dayAmounts } from '../../lib/spending';
import { daysInMonth } from '../../lib/budget';
import { ordinal } from '../../lib/day';
import { Card, InfoButton } from '../../design-system/kit';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// The strongest a day is coloured: the ink on it stays easy to read.
const FULL = 46;

// The month as a calendar, each day coloured by what it spent. `line` is the
// running total monthByDay gives, to today in the running month (`today`).
// Choosing a day lists its records beside it.
export default function SpendingDays({ title, year, month, line, colour, today, day, onDay }) {
  const { days, strong, most, none } = dayAmounts(line);
  const count = daysInMonth(year, month);
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Monday first
  const monthName = new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'long' });
  return (
    <Card
      title={title}
      className="sp-days"
      info={<InfoButton about="the colours">The more a day spent, the stronger its colour. It is strongest at three times your middle spending day, so one big bill doesn&rsquo;t make every other day look empty.</InfoButton>}
      right={<span className="ds-muted">Choose a day</span>}
    >
      <div className="sp-cal" role="group" aria-label={`${monthName} ${year}, day by day`}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="sp-cal-week" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const d = i + 1;
          const v = days[i];
          const ahead = v === undefined;
          const share = strong > 0 && v > 0 ? Math.min(1, v / strong) : 0;
          return (
            <button
              key={d}
              type="button"
              className="sp-day"
              disabled={ahead}
              data-today={d === today || undefined}
              aria-pressed={day === d}
              aria-label={`${d} ${monthName}, ${ahead ? 'still to come' : v < 0 ? `${formatMoney(-v)} back` : v > 0 ? formatMoney(v) : 'nothing spent'}`}
              style={{ gridColumnStart: d === 1 ? lead + 1 : undefined, background: share > 0 ? `color-mix(in oklab, ${colour} ${Math.round(7 + share * (FULL - 7))}%, var(--surface))` : undefined }}
              onClick={() => onDay(day === d ? null : d)}
            >
              <span className="sp-day-n">{d}</span>
              {!ahead && Math.abs(v) >= 0.5 && <span className="sp-day-v">{v < 0 ? `+${formatMoney(-v)}` : formatMoney(v)}</span>}
            </button>
          );
        })}
      </div>
      {most && (
        <p className="gr-note">
          {`Most on the ${ordinal(most.day)}: ${formatMoney(most.amount)}. `}
          {none === 0 ? 'Something was spent every day.' : `Nothing spent on ${none} day${none === 1 ? '' : 's'}${today ? ' so far' : ''}.`}
        </p>
      )}
    </Card>
  );
}
