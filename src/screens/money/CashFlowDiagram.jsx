import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useChartWidth } from '../../charts/useChartWidth';
import { formatMoney } from '../../lib/money';

// Where the money went (docs/decisions.md, "Cash flow shows where the money
// went"): what came in on the left, by where it came from, joined into one
// bar, then out to the right, by group, into savings and kept. Each band is as
// thick as its money, so both sides add up to the same height. The names and
// figures are links laid over the drawing, not text inside it, so they can be
// read, tabbed to and opened; the drawing itself is hidden from a screen
// reader, which reads the links. Pointing at a name dims every other band.

const NODE_W = 10;
// A name and its figure take two lines; a node thinner than that still gets
// the room for them, so two small groups' names never overlap.
const SLOT_MIN = 36;
const GAP = 6;
// The thickness the whole flow is drawn at, before the room the names add.
const FLOW_H = 300;

function stack(items, k) {
  let y = 0;
  return items.map((item) => {
    const h = Math.max(1, item.amount * k);
    const slot = Math.max(h, SLOT_MIN);
    const placed = { ...item, y: y + (slot - h) / 2, h, slotTop: y, slot };
    y += slot + GAP;
    return placed;
  });
}

function columnHeight(nodes) {
  return nodes.length ? nodes.at(-1).slotTop + nodes.at(-1).slot : 0;
}

// A band from (x0, a0..a1) on one side to (x1, b0..b1) on the other, its edges
// eased halfway across.
function band(x0, a0, a1, x1, b0, b1) {
  const mx = (x0 + x1) / 2;
  return `M${x0},${a0} C${mx},${a0} ${mx},${b0} ${x1},${b0} L${x1},${b1} C${mx},${b1} ${mx},${a1} ${x0},${a1} Z`;
}

// Each node's share of the joining bar, stacked from its top in order.
function bands(nodes, make, top) {
  const out = [];
  let at = top;
  for (const n of nodes) {
    out.push(make(n, at, at + n.h));
    at += n.h;
  }
  return out;
}

function toneOf(use) {
  if (use.kept) return 'kept';
  if (use.savings) return 'savings';
  if (use.reserves) return 'reserves';
  return 'spend';
}

export default function CashFlowDiagram({ flow, label, hrefFor }) {
  const [ref, width] = useChartWidth();
  const [active, setActive] = useState(null);
  // Narrow screens give the names less room rather than shrinking the bands
  // to nothing.
  const narrow = width < 640;
  const leftW = narrow ? 112 : 176;
  const rightW = narrow ? 132 : 216;
  const total = flow.income + flow.fromReserves;
  const sources = flow.fromReserves > 0 ? [...flow.sources, { key: 'reserves', name: 'From savings and balances', amount: flow.fromReserves, reserves: true }] : flow.sources;
  // One source is the joining bar itself: a band from it to a bar of the same
  // height would be a block of grey that says nothing.
  const single = sources.length === 1;
  const k = total > 0 ? FLOW_H / total : 0;
  const left = stack(sources, k);
  const right = stack(flow.uses, k);
  const midH = total * k;
  const height = Math.max(columnHeight(left), columnHeight(right), midH) + 28;
  // Each column, and the joining bar, sits in the middle of the height.
  const offset = (h) => (height - 28 - h) / 2 + 28;
  const lOff = offset(columnHeight(left));
  const rOff = offset(columnHeight(right));
  const mOff = offset(midH);
  const xL = leftW;
  const xR = width - rightW - NODE_W;
  // The bar that joins them sits a third of the way across, so the bands out,
  // which carry the story, have the room to fan out.
  const xM = single ? xL : Math.round(xL + (xR - xL) / 3);

  const inBands = single ? [] : bands(left, (n, a, b) => ({ key: `in-${n.key}`, node: n.key, tone: n.reserves ? 'reserves' : 'source', d: band(xL + NODE_W, lOff + n.y, lOff + n.y + n.h, xM, a, b) }), mOff);
  const outBands = bands(right, (n, a, b) => ({ key: `out-${n.key}`, node: n.key, tone: toneOf(n), d: band(xM + NODE_W, a, b, xR, rOff + n.y, rOff + n.y + n.h) }), mOff);
  const dim = (key) => (active && active !== key ? ' cf-dim' : '');
  // A share of what came in; a sliver reads "<1%", not "0%", which would say
  // nothing went there.
  const pctOf = (amount) => {
    const p = (amount / flow.income) * 100;
    return p > 0 && p < 0.5 ? '<1%' : `${Math.round(p)}%`;
  };
  const share = (amount) => (flow.income > 0 ? ` · ${pctOf(amount)}` : '');

  const nodeLabel = (n, side, top) => {
    const href = hrefFor(n);
    const body = (
      <>
        <span className="cf-name">{n.name}</span>
        <span className="cf-fig">
          {formatMoney(n.amount)}
          {side === 'right' ? share(n.amount) : ''}
        </span>
      </>
    );
    const props = {
      className: `cf-label cf-label-${side}${dim(n.key)}`,
      style: { top: `${top + n.y + n.h / 2}px`, left: `${side === 'left' ? 0 : xR + NODE_W + 12}px`, width: `${(side === 'left' ? leftW : rightW) - 12}px` },
      onMouseEnter: () => setActive(n.key),
      onMouseLeave: () => setActive(null),
      onFocus: () => setActive(n.key),
      onBlur: () => setActive(null),
    };
    return href ? (
      <Link key={n.key} to={href} {...props} aria-label={`${n.name}: ${formatMoney(n.amount)}${side === 'right' && share(n.amount) ? `, ${pctOf(n.amount)} of income` : ''}. Open its records`}>
        {body}
      </Link>
    ) : (
      <span key={n.key} {...props}>
        {body}
      </span>
    );
  };

  return (
    <div ref={ref} className="cf-diagram" role="group" aria-label={label} style={{ height: `${height}px` }}>
      <svg width={width} height={height} aria-hidden="true">
        {inBands.map((b) => (
          <path key={b.key} className={`cf-band cf-band-${b.tone}${dim(b.node)}`} d={b.d} />
        ))}
        {outBands.map((b) => (
          <path key={b.key} className={`cf-band cf-band-${b.tone}${dim(b.node)}`} d={b.d} />
        ))}
        {!single && left.map((n) => (
          <rect key={n.key} className={`cf-node cf-node-${n.reserves ? 'reserves' : 'source'}`} x={xL} y={lOff + n.y} width={NODE_W} height={n.h} rx={2} />
        ))}
        <rect className="cf-node cf-node-mid" x={xM} y={mOff} width={NODE_W} height={midH} rx={2} />
        {right.map((n) => (
          <rect key={n.key} className={`cf-node cf-node-${toneOf(n)}`} x={xR} y={rOff + n.y} width={NODE_W} height={n.h} rx={2} />
        ))}
      </svg>
      {!single && (
        <span className="cf-mid" style={{ left: `${xM + NODE_W / 2}px`, top: `${Math.max(0, mOff - 26)}px` }}>
          {formatMoney(flow.income)} came in
        </span>
      )}
      {left.map((n) => nodeLabel(single ? { ...n, y: 0, h: midH } : n, 'left', single ? mOff : lOff))}
      {right.map((n) => nodeLabel(n, 'right', rOff))}
    </div>
  );
}
