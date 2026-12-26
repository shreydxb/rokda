import { useState } from 'react';
import { onDays } from '../../lib/netWorthDays';
import { DayLines } from '../../design-system/charts';

// A value over time, true to its dates: a week with nothing recorded is a week
// wide. `points` are { date, label, value } (at least two), oldest first.
// Hover, touch or the arrow keys read a day that was recorded.
export default function DatedLine({ points, name, money, height = 200, ariaLabel }) {
  const [pick, setPick] = useState(null);
  const line = onDays(points);
  const picked = pick !== null && pick < line.count ? pick : null;
  return (
    <DayLines
      ariaLabel={ariaLabel}
      count={line.count}
      height={height}
      level
      formatTick={(v) => money.fmtCompact(v)}
      lines={[{ key: 'value', values: line.values, wash: true }]}
      ticks={line.ticks}
      activeIndex={picked}
      onActiveChange={(i) => setPick((was) => line.near(i, was))}
      tip={(i) => {
        const p = line.point(i);
        return p && { title: p.label, rows: [{ label: name, value: `${money.code} ${money.fmtBalance(p.value)}`, colour: 'var(--accent)' }] };
      }}
    />
  );
}
