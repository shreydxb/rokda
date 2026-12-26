import { useId, useState } from 'react';
import { Axis } from '../charts/Charts';
import { handleKey, pointerHandlers } from '../charts/interaction';
import { closeTicks, niceTicks, yScale } from '../charts/scale';
import { useChartWidth } from '../charts/useChartWidth';
import '../charts/charts.css';
import './charts.css';

// The kit's charts (the revamp, phase 3; design/prototype/js/charts.js),
// drawn at the width they are given and sharing the app's chart interaction:
// hover, touch or the arrow keys pick a point, and the screen shows it in a
// readout of its own, so a value is never only reachable by hovering.

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// A bare trend for a hero panel: a line over a faint wash, the latest point
// marked, no axis (the figure above it is the scale). Points it cannot read
// are left out. `compare`, one value a point, is a second line in the
// context colour to set the first against (Plan's "Show the path": a market
// fall against the steady plan; the revamp, phase 6), on the same scale.
// `labels`, text by point index, names some points under the line, the first
// to the left and the last to the right, the last in the ink (the prototype's
// grownCard: every third month and Today). The picked point's label is
// strong too.
export function TrendLine({ points, compare = null, labels = null, height = 78, activeIndex = null, onActiveChange = () => {}, ariaLabel }) {
  const [ref, width] = useChartWidth();
  const known = points.filter((p) => finite(p.value));
  if (known.length === 0) return <div ref={ref} className="ds-trend" />;
  const n = known.length;
  const values = known.map((p) => p.value);
  // The comparison value for each point drawn, in step with `known`: a point
  // left out takes its comparison with it, and a comparison that is missing
  // or unreadable (a shorter list, a null) breaks its line there rather than
  // shifting the rest a point left (SHR-387).
  const against = compare ? points.flatMap((p, i) => (finite(p.value) ? [compare[i]] : [])) : [];
  const lo = Math.min(...values, ...against.filter(finite));
  const hi = Math.max(...values, ...against.filter(finite));
  const pad = 6;
  const x = (i) => (n === 1 ? width - pad : pad + (i / (n - 1)) * (width - pad * 2));
  const y = (v) => height - pad - ((v - lo) / (hi - lo || 1)) * (height - pad * 2);
  const line = known.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const wash = `${line} L${x(n - 1).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z`;
  const compareSteps = against.map((v, i) => (finite(v) ? `${i === 0 || !finite(against[i - 1]) ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}` : null)).filter(Boolean);
  const comparePath = against.filter(finite).length > 1 ? compareSteps.join(' ') : null;
  const active = activeIndex !== null && known[activeIndex] ? activeIndex : null;
  return (
    <div
      ref={ref}
      className="ds-trend"
      role="group"
      aria-roledescription="chart"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, activeIndex, n, onActiveChange)}
    >
      <svg width={width} height={labels ? height + X_AXIS_H : height} aria-hidden="true">
        {comparePath && <path className="ds-trend-compare" d={comparePath} />}
        {n > 1 && (
          <>
            {!comparePath && <path className="ds-trend-wash" d={wash} />}
            <path className="ds-trend-line" d={line} />
          </>
        )}
        {active !== null && active !== n - 1 && <circle className="ds-trend-pick" cx={x(active)} cy={y(known[active].value)} r={4} />}
        <circle className="ds-trend-last" cx={x(n - 1)} cy={y(known[n - 1].value)} r={3.5} />
        {labels &&
          Object.entries(labels).map(([key, text]) => {
            const i = Number(key);
            if (!(i >= 0 && i < n)) return null;
            return (
              <text key={key} className={`ch-tick ${i === n - 1 || i === active ? 'ch-tick-active' : ''}`} x={x(i)} y={height + 15} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                {text}
              </text>
            );
          })}
        <rect className="ch-hit" x={0} y={0} width={width} height={height} {...pointerHandlers(n, onActiveChange)} />
      </svg>
    </div>
  );
}

const AXIS_W = 46;
const PAD_TOP = 10;
const PAD_RIGHT = 6;
const X_AXIS_H = 22;

// Two columns a month (`a` in the neutral context colour, `b` in the accent)
// with a line over them (`line`, in green): income, spending and what was
// saved. A month with no records is a quiet dotted mark, not two empty
// columns; a month that saved less than nothing takes the line below zero.
export function PairedColumns({ groups, height = 150, formatTick = String, activeIndex = null, onActiveChange = () => {}, ariaLabel }) {
  const [ref, width] = useChartWidth();
  const count = groups.length;
  const plotW = Math.max(40, width - AXIS_W - PAD_RIGHT);
  const band = plotW / Math.max(1, count);
  const barW = Math.min(24, Math.max(4, band * 0.26));
  const values = groups.filter((g) => !g.empty).flatMap((g) => [g.a, g.b, g.line]).filter(finite);
  const { min, max, ticks } = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const scale = yScale(min, max, height);
  const y = (v) => PAD_TOP + scale(v);
  const cx = (i) => AXIS_W + band * (i + 0.5);
  const pts = groups.map((g, i) => (!g.empty && finite(g.line) ? [cx(i), y(g.line)] : null)).filter(Boolean);
  const col = (cls, x0, v, faded) => {
    if (!finite(v) || v === 0) return null;
    const top = y(Math.max(0, v));
    const bottom = y(Math.min(0, v));
    return <rect className={cls} x={x0} y={top} width={barW} height={Math.max(1, bottom - top)} rx={2} opacity={faded ? 0.6 : 1} />;
  };
  return (
    <div
      ref={ref}
      className="ch ds-cols"
      role="group"
      aria-roledescription="chart"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, activeIndex, count, onActiveChange)}
    >
      <svg width={width} height={PAD_TOP + height + X_AXIS_H} aria-hidden="true">
        <Axis ticks={ticks} y={y} width={width} formatTick={formatTick} />
        {activeIndex !== null && <rect className="ch-band" x={AXIS_W + band * activeIndex} y={PAD_TOP} width={band} height={height} />}
        {groups.map((g, i) =>
          g.empty ? (
            <line key={g.key} className="ds-col-empty" x1={cx(i) - 10} x2={cx(i) + 10} y1={y(0) - 6} y2={y(0) - 6} />
          ) : (
            <g key={g.key}>
              {col('ds-col-a', cx(i) - barW - 2, g.a, false)}
              {col('ds-col-b', cx(i) + 2, g.b, g.current)}
            </g>
          )
        )}
        {pts.length > 1 && <path className="ds-col-line" d={pts.map(([px, py], k) => `${k === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')} />}
        {pts.map(([px, py]) => (
          <circle key={`${px}`} className="ds-col-dot" cx={px} cy={py} r={3} />
        ))}
        {groups.map((g, i) => (
          <text key={g.key} className={`ch-tick ${i === activeIndex || g.current ? 'ch-tick-active' : ''}`} x={cx(i)} y={PAD_TOP + height + 15} textAnchor="middle">
            {g.label}
          </text>
        ))}
        <rect className="ch-hit" x={AXIS_W} y={0} width={plotW} height={PAD_TOP + height + X_AXIS_H} {...pointerHandlers(count, onActiveChange)} />
      </svg>
    </div>
  );
}

// A bar a month (the revamp, phase 5c; design/prototype charts.bars): what
// came in solid, a part presumed paler on top of it, and what is expected
// outlined above that; a line after the month marked `today`. The kit's
// hover, touch and arrow keys pick a month, and the screen reads it out.
export function MonthBars({ months, height = 160, formatTick = String, activeIndex = null, onActiveChange = () => {}, restIndex = null, ariaLabel }) {
  const [ref, width] = useChartWidth();
  const count = months.length;
  const plotW = Math.max(40, width - AXIS_W - PAD_RIGHT);
  const band = plotW / Math.max(1, count);
  const barW = Math.min(22, Math.max(3, band * 0.6));
  const part = (v) => (finite(v) && v > 0 ? v : 0);
  const totals = months.map((m) => part(m.solid) + part(m.pale) + part(m.outline));
  const scaleOf = niceTicks(0, Math.max(0, ...totals));
  const { min, max } = scaleOf;
  // Nothing in any month is one zero line, not an axis of rounded nothings.
  const ticks = Math.max(0, ...totals) > 0 ? scaleOf.ticks : [0];
  const scale = yScale(min, max, height);
  const y = (v) => PAD_TOP + scale(v);
  const left = (i) => AXIS_W + band * i + (band - barW) / 2;
  const seg = (cls, i, from, v) =>
    v > 0 ? <rect className={cls} x={left(i)} y={y(from + v)} width={barW} height={Math.max(1, y(from) - y(from + v))} rx={2} /> : null;
  const todayAt = months.findIndex((m) => m.today);
  return (
    <div
      ref={ref}
      className="ch ds-mbars"
      role="group"
      aria-roledescription="chart"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, activeIndex, count, onActiveChange, restIndex)}
    >
      <svg width={width} height={PAD_TOP + height + X_AXIS_H} aria-hidden="true">
        <Axis ticks={ticks} y={y} width={width} formatTick={formatTick} />
        {activeIndex !== null && <rect className="ch-band" x={AXIS_W + band * activeIndex} y={PAD_TOP} width={band} height={height} />}
        {todayAt >= 0 && <line className="ds-mb-today" x1={AXIS_W + band * (todayAt + 1)} x2={AXIS_W + band * (todayAt + 1)} y1={PAD_TOP} y2={PAD_TOP + height} />}
        {months.map((m, i) => {
          const solid = part(m.solid);
          const pale = part(m.pale);
          return (
            <g key={m.key}>
              {seg('ds-mb-solid', i, 0, solid)}
              {seg('ds-mb-pale', i, solid, pale)}
              {seg('ds-mb-outline', i, solid + pale, part(m.outline))}
            </g>
          );
        })}
        {months.map((m, i) =>
          m.label ? (
            <text key={m.key} className={`ch-tick ${i === activeIndex || m.today ? 'ch-tick-active' : ''}`} x={AXIS_W + band * (i + 0.5)} y={PAD_TOP + height + 15} textAnchor="middle">
              {m.label}
            </text>
          ) : null,
        )}
        <rect className="ch-hit" x={AXIS_W} y={0} width={plotW} height={PAD_TOP + height + X_AXIS_H} {...pointerHandlers(count, onActiveChange)} />
      </svg>
    </div>
  );
}

// The pot year by year (the revamp, phase 6; design/prototype charts.plan): a
// bar a year in the accent, paler once work stops; a grey band from the
// cautious scenario to the hopeful one; a line at the year work stops, a red
// dot at the year the money runs out, and a diamond for each goal the pot
// pays. A year still owing (a loan larger than the accounts) is drawn below
// the line. The axis stops at 1.8 times the tallest bar, so a
// hopeful edge that runs away leaves the chart rather than flatten the bars. `years` is
// [{ key, year, value, after, low?, high?, goal? }].
export function PlanBars({ years, stopYear = null, runsOutYear = null, height = 220, formatTick = String, activeIndex = null, onActiveChange = () => {}, ariaLabel }) {
  const clip = useId();
  const [ref, width] = useChartWidth();
  const count = years.length;
  const plotW = Math.max(40, width - AXIS_W - PAD_RIGHT);
  const band = plotW / Math.max(1, count);
  const barW = Math.max(2, band * 0.62);
  const values = years.map((r) => r.value).filter(finite);
  const tallest = Math.max(0, ...values);
  const banded = years.length > 0 && years.every((r) => finite(r.low) && finite(r.high));
  const capped = (v) => Math.min(v, tallest * 1.8);
  const top = banded ? Math.max(tallest, ...years.map((r) => capped(r.high))) : tallest;
  const { min, max, ticks } = niceTicks(Math.min(0, ...values), top);
  const scale = yScale(min, max, height);
  const y = (v) => PAD_TOP + scale(v);
  const cx = (i) => AXIS_W + band * (i + 0.5);
  const at = (year) => years.findIndex((r) => r.year === year);
  const bandPath = banded
    ? `${years.map((r, i) => `${i === 0 ? 'M' : 'L'}${cx(i).toFixed(1)},${y(r.high).toFixed(1)}`).join(' ')} ${years
        .map((r, i) => `L${cx(i).toFixed(1)},${y(Math.max(min, r.low)).toFixed(1)}`)
        .reverse()
        .join(' ')} Z`
    : null;
  const stopAt = stopYear === null ? -1 : at(stopYear);
  const outAt = runsOutYear === null ? -1 : at(runsOutYear);
  return (
    <div
      ref={ref}
      className="ch ds-pbars"
      role="group"
      aria-roledescription="chart"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, activeIndex, count, onActiveChange)}
    >
      <svg width={width} height={PAD_TOP + height + X_AXIS_H} aria-hidden="true">
        <Axis ticks={ticks} y={y} width={width} formatTick={formatTick} />
        {/* Past the top of the chart it runs off it, rather than along it. */}
        {bandPath && (
          <>
            <clipPath id={clip}>
              <rect x={AXIS_W} y={PAD_TOP} width={plotW} height={height} />
            </clipPath>
            <path className="ds-pb-band" d={bandPath} clipPath={`url(#${clip})`} />
          </>
        )}
        {activeIndex !== null && <rect className="ch-band" x={AXIS_W + band * activeIndex} y={PAD_TOP} width={band} height={height} />}
        {years.map((r, i) => {
          if (!finite(r.value) || r.value === 0) return null;
          const from = y(Math.max(0, r.value));
          const to = y(Math.min(0, r.value));
          const cls = `ds-pb-bar${r.after ? ' ds-pb-after' : ''}${r.value < 0 ? ' ds-pb-owed' : ''}`;
          return <rect key={r.key} className={cls} x={cx(i) - barW / 2} y={from} width={barW} height={Math.max(1, to - from)} rx={1} />;
        })}
        {stopAt >= 0 && (
          <g>
            <line className="ds-pb-stop" x1={AXIS_W + band * stopAt} x2={AXIS_W + band * stopAt} y1={PAD_TOP - 2} y2={PAD_TOP + height} />
            <text className="ds-pb-stop-label" x={AXIS_W + band * stopAt + 6} y={PAD_TOP + 6}>
              {`Stop ${stopYear}`}
            </text>
          </g>
        )}
        {outAt >= 0 && (
          <g>
            <circle className="ds-pb-out" cx={cx(outAt)} cy={y(0)} r={4.5} />
            {/* Late in the plan the label goes left of its dot, inside the plot. */}
            <text
              className="ds-pb-out-label"
              x={outAt >= count - 8 ? cx(outAt) - 9 : cx(outAt) + 9}
              y={y(0) - 8}
              textAnchor={outAt >= count - 8 ? 'end' : 'start'}
            >
              {`Runs out ${runsOutYear}`}
            </text>
          </g>
        )}
        {years.map((r, i) =>
          r.goal ? (
            <path key={`g${r.key}`} className="ds-pb-goal" d={`M${cx(i).toFixed(1)} ${(y(Math.max(0, r.value)) - 12).toFixed(1)} l4 6 l-4 6 l-4 -6 z`}>
              <title>{`${r.goal} · ${r.year}`}</title>
            </path>
          ) : null,
        )}
        {years.map((r, i) =>
          i === 0 || (r.year % 10 === 0 && i > 5) ? (
            <text key={`y${r.key}`} className={`ch-tick ds-pb-year ${i === activeIndex ? 'ch-tick-active' : ''}`} x={cx(i)} y={PAD_TOP + height + 15} textAnchor={i === 0 ? 'start' : 'middle'}>
              {r.year}
            </text>
          ) : null,
        )}
        <rect className="ch-hit" x={AXIS_W} y={0} width={plotW} height={PAD_TOP + height + X_AXIS_H} {...pointerHandlers(count, onActiveChange)} />
      </svg>
    </div>
  );
}

// A dated strip from today: one mark per bill or pay day on its day, larger
// for a larger amount, coloured by status (late, not confirmed, income).
// Each mark names itself on hover; the rows under the strip say the same in
// words, so nothing is only on the strip.
export function DatedStrip({ days = 30, marks, ariaLabel, height = 52 }) {
  const [ref, width] = useChartWidth();
  const pad = 12;
  const lineY = 22;
  const x = (d) => pad + (Math.max(0, Math.min(days, d)) / days) * (width - pad * 2);
  const big = Math.max(1, ...marks.map((m) => Math.abs(m.amount)).filter(finite));
  const weeks = [];
  for (let d = 0; d <= days; d += 7) weeks.push(d);
  return (
    <div ref={ref} className="ds-strip">
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        <line className="ds-strip-rail" x1={pad} x2={width - pad} y1={lineY} y2={lineY} />
        {weeks.map((d) => (
          <g key={d} aria-hidden="true">
            <line className="ds-strip-tick" x1={x(d)} x2={x(d)} y1={lineY - 4} y2={lineY + 4} />
            <text className={`ds-strip-label${d === 0 ? ' ds-strip-today' : ''}`} x={x(d)} y={height - 4} textAnchor={d === 0 ? 'start' : 'middle'}>
              {d === 0 ? 'today' : `+${d}d`}
            </text>
          </g>
        ))}
        {marks.map((m) => {
          const r = 4 + Math.sqrt(Math.abs(finite(m.amount) ? m.amount : 0) / big) * 7;
          return (
            <circle key={m.key} className={`ds-strip-mark ds-strip-${m.tone || 'plain'}`} cx={x(m.day)} cy={lineY} r={r.toFixed(1)}>
              <title>{m.label}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}

// Lines over days (the redesign, December 2026): this month against the usual
// one, net worth day by day, cash ahead. `lines` is [{ key, values, colour?,
// quiet?, wash?, step? }], each drawn as far as it has values; `quiet` is what
// the first is set against, dashed and grey. `ticks` is [{ i, label }] along
// the bottom, `marks` [{ i, value, label }] points worth naming, and `tip(i)`
// the words for a day: { title, rows: [{ label, value, colour? }] }, shown
// beside the pointer and said by the arrow keys. `level` fits the axis to the
// line rather than to zero.
export function DayLines({ lines, count, height = 220, formatTick = String, ticks = [], marks = [], tip, level = false, activeIndex = null, onActiveChange = () => {}, restIndex = null, ariaLabel }) {
  const [ref, width] = useChartWidth();
  const plotW = Math.max(40, width - AXIS_W - PAD_RIGHT);
  const values = lines.flatMap((l) => l.values).filter(finite);
  const lo = Math.min(...values, level ? Infinity : 0);
  const hi = Math.max(...values, level ? -Infinity : 0);
  const { min, max, ticks: levels } = level ? closeTicks(lo, hi) : niceTicks(lo, hi, 3);
  const scale = yScale(min, max, height);
  const y = (v) => PAD_TOP + scale(v);
  const band = plotW / Math.max(1, count);
  const x = (i) => AXIS_W + band * (i + 0.5);
  const path = (line) => {
    let d = '';
    line.values.forEach((v, i) => {
      if (!finite(v)) return;
      if (d === '') d = `M${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      else d += line.step ? ` H${x(i).toFixed(1)} V${y(v).toFixed(1)}` : ` L${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return d;
  };
  const colourOf = (line) => (line.quiet ? 'var(--ink3)' : (line.colour ?? 'var(--accent)'));
  const floor = y(Math.max(min, Math.min(0, max)));
  const active = activeIndex !== null && activeIndex < count ? activeIndex : null;
  const words = active !== null && tip ? tip(active) : null;
  const wide = width > 480;
  return (
    <div
      ref={ref}
      className="ch ds-days"
      role="group"
      aria-roledescription="chart"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, activeIndex, count, onActiveChange, restIndex)}
      onBlur={() => onActiveChange(null)}
    >
      <svg width={width} height={PAD_TOP + height + X_AXIS_H} aria-hidden="true">
        <Axis ticks={levels} y={y} width={width} formatTick={formatTick} />
        {lines.map((line) => {
          const d = path(line);
          if (!d) return null;
          const last = line.values.reduce((at, v, i) => (finite(v) ? i : at), 0);
          const first = line.values.findIndex(finite);
          return (
            <g key={line.key}>
              {line.wash && last > first && <path d={`${d} L${x(last).toFixed(1)},${(level ? PAD_TOP + height : floor).toFixed(1)} L${x(first).toFixed(1)},${(level ? PAD_TOP + height : floor).toFixed(1)} Z`} fill={colourOf(line)} opacity="0.12" />}
              <path className={line.quiet ? 'ds-days-quiet' : 'ds-days-line'} d={d} stroke={colourOf(line)} />
              {!line.quiet && !line.step && <circle className="ds-days-end" cx={x(last)} cy={y(line.values[last])} r={4.5} fill={colourOf(line)} />}
            </g>
          );
        })}
        {marks.map((m) => (
          <g key={`${m.i}-${m.label}`}>
            <circle className="ds-days-mark" cx={x(m.i)} cy={y(m.value)} r={4.5} />
            {(wide || m.always) && (
              <text className="ds-days-name" x={x(m.i)} y={y(m.value) + (m.below ? 20 : -11)} textAnchor={m.i < count * 0.12 ? 'start' : m.i > count * 0.88 ? 'end' : 'middle'}>
                {m.label}
              </text>
            )}
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t.i} className="ch-tick" x={x(t.i)} y={PAD_TOP + height + 16} textAnchor={t.i === 0 ? 'start' : t.i === count - 1 ? 'end' : 'middle'}>
            {t.label}
          </text>
        ))}
        {active !== null && (
          <g pointerEvents="none">
            <line className="ds-days-cross" x1={x(active)} x2={x(active)} y1={PAD_TOP} y2={PAD_TOP + height} />
            {lines.map((line) => finite(line.values[active]) && <circle key={line.key} className="ds-days-pick" cx={x(active)} cy={y(line.values[active])} r={4.5} fill={colourOf(line)} />)}
          </g>
        )}
        <rect className="ch-hit" x={AXIS_W} y={0} width={plotW} height={PAD_TOP + height + X_AXIS_H} {...pointerHandlers(count, onActiveChange)} />
      </svg>
      {/* Beside the day, on whichever side has room. */}
      <div className="ds-tip" role="status" hidden={!words} style={words ? (x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }) : undefined}>
        {words && (
          <>
            <b>{words.title}</b>
            {words.rows.map((r) => (
              <span key={r.label} className="ds-tip-row">
                <span>
                  {r.colour && <i style={{ background: r.colour }} />}
                  {r.label}
                </span>
                <strong>{r.value}</strong>
              </span>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// Months as columns, each stacked by group, to choose one from. `parts` are
// { key, name, colour, value }, bottom first; a part below nothing (a month
// of refunds) isn't drawn, and `total` is the month's true figure. `usual`
// draws a dashed line at a usual month. Each column is a button, so it can be
// chosen with the keyboard and says its month and total.
export function MonthColumns({ columns, selected = null, onSelect, usual = null, height = 260, format = String, formatTick = String, ariaLabel }) {
  const [ref, width] = useChartWidth();
  const [over, setOver] = useState(null);
  const count = columns.length;
  const plotW = Math.max(40, width - AXIS_W - PAD_RIGHT);
  const band = plotW / Math.max(1, count);
  const barW = Math.min(46, Math.max(6, band * 0.62));
  const drawn = columns.map((c) => c.parts.filter((p) => finite(p.value) && p.value > 0));
  const heights = drawn.map((parts) => parts.reduce((s, p) => s + p.value, 0));
  const { min, max, ticks } = niceTicks(0, Math.max(0, finite(usual) ? usual : 0, ...heights), 4);
  const scale = yScale(min, max, height);
  const top = PAD_TOP + 14; // room for the chosen month's figure
  const y = (v) => top + scale(v);
  const left = (i) => AXIS_W + band * i;
  const tip = over !== null ? columns[over] : null;
  return (
    <div ref={ref} className="ch ds-cols" role="group" aria-label={ariaLabel}>
      <svg width={width} height={top + height + X_AXIS_H} aria-hidden="true">
        <Axis ticks={ticks} y={y} width={width} formatTick={formatTick} />
        {columns.map((c, i) => {
          let at = 0;
          return (
            <g key={c.key}>
              {c.key === selected && <rect className="ds-cols-on" x={left(i) + 2} y={0} width={band - 4} height={top + height + X_AXIS_H} rx={10} />}
              {drawn[i].map((p) => {
                const y1 = y(at);
                at += p.value;
                const y0 = y(at);
                // Two pixels of the card between one part and the next.
                return <rect key={p.key} x={left(i) + (band - barW) / 2} y={y0} width={barW} height={Math.max(1, y1 - y0 - 2)} rx={3} fill={p.colour} />;
              })}
              {(c.key === selected || i === over) && (
                <text className="ds-cols-total" x={left(i) + band / 2} y={y(heights[i]) - 7} textAnchor="middle">
                  {formatTick(c.total)}
                </text>
              )}
              <text className={`ch-tick ds-cols-label${c.key === selected ? ' ch-tick-active' : ''}`} x={left(i) + band / 2} y={top + height + 16} textAnchor="middle">
                {c.label}
              </text>
            </g>
          );
        })}
        {finite(usual) && usual > 0 && <line className="ds-cols-usual" x1={AXIS_W} x2={width - PAD_RIGHT} y1={y(usual)} y2={y(usual)} />}
      </svg>
      {columns.map((c, i) => (
        <button
          key={c.key}
          type="button"
          className="ds-cols-hit"
          aria-pressed={c.key === selected}
          aria-label={`${c.name}, ${format(c.total)}`}
          style={{ left: left(i), width: band, height: top + height + X_AXIS_H }}
          onClick={() => onSelect(c)}
          onPointerEnter={() => setOver(i)}
          onPointerLeave={() => setOver(null)}
          onFocus={() => setOver(i)}
          onBlur={() => setOver(null)}
        />
      ))}
      <div className="ds-tip" hidden={!tip} style={tip ? (over > count / 2 ? { right: width - left(over) + 6 } : { left: left(over + 1) + 6 }) : undefined}>
        {tip && (
          <>
            <b>{tip.name}</b>
            {[...drawn[over]].sort((a, b) => b.value - a.value).map((p) => (
              <span key={p.key} className="ds-tip-row">
                <span>
                  <i style={{ background: p.colour }} />
                  {p.name}
                </span>
                <strong>{format(p.value)}</strong>
              </span>
            ))}
            {drawn[over].length !== 1 && (
              <span className="ds-tip-row ds-tip-total">
                <span>{drawn[over].length ? 'In all' : 'Nothing recorded'}</span>
                <strong>{drawn[over].length ? format(tip.total) : ''}</strong>
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
