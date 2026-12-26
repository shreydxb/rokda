import './charts.css';

// The y axis the kit's charts share (src/design-system/charts.jsx), and a
// legend for them.

const AXIS_W = 46; // left gutter for tick labels
const PAD_RIGHT = 6;

export function Axis({ ticks, y, width, formatTick }) {
  return (
    <g aria-hidden="true">
      {ticks.map((t) => (
        <g key={t}>
          <line className={t === 0 ? 'ch-zero' : 'ch-grid'} x1={AXIS_W} x2={width - PAD_RIGHT} y1={y(t)} y2={y(t)} />
          <text className="ch-tick" x={AXIS_W - 8} y={y(t)} dy="0.32em" textAnchor="end">
            {formatTick(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

// Legend keys mirror the mark: a square for bars and areas, a short stroke
// for lines. Text stays in ink; the colour is only ever on the key.
export function ChartLegend({ items }) {
  return (
    <div className="ch-legend">
      {items.map((item) => (
        <span key={item.label} className="ch-key">
          {item.kind === 'line' || item.kind === 'dash' ? (
            <i className="ch-linekey" style={{ borderColor: item.color, borderTopStyle: item.kind === 'dash' ? 'dashed' : undefined }} />
          ) : (
            <i className="ch-swatch" style={{ background: item.color }} />
          )}
          {item.label}
        </span>
      ))}
    </div>
  );
}
