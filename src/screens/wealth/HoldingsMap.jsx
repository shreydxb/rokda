import { useState } from 'react';
import { FULL, mapGroups, movers, tileColour } from '../../lib/holdingsMap';
import { treemap } from '../../lib/treemap';
import { formatPct } from '../../lib/money';
import { useChartWidth } from '../../charts/useChartWidth';
import { Card, InfoButton, Segmented } from '../../design-system/kit';
import './HoldingsMap.css';

const HEAD = 24; // a group's name over its tiles
const BY = [
  { id: 'today', label: 'Today' },
  { id: 'gain', label: 'Since bought' },
];
const signed = (v, decimals = 1) => (v === null ? '—' : `${v < 0 ? '−' : '+'}${formatPct(Math.abs(v), { decimals })}`);

// Everything held at a glance: a tile's size is what the holding is worth and
// its colour how it moved, in groups by where the money is. Each says its move
// in figures as well, so the colour is never the only thing that does, and
// opens its holding. `totals` are the page's own figures for the two moves.
export default function HoldingsMap({ holdings, scopeMemberId, money, totals, onOpen }) {
  const [ref, width] = useChartWidth(1000);
  const groups = mapGroups(holdings, scopeMemberId);
  const [chosen, setBy] = useState(null);
  const [over, setOver] = useState(null);
  if (groups.length === 0) return null;
  // On a day no price has moved yet, how each has done is the thing to show.
  const by = chosen ?? (groups.some((g) => g.tiles.some((t) => t.today !== null)) ? 'today' : 'gain');
  // Room for the small ones' names when there are many.
  const height = groups.reduce((s, g) => s + g.tiles.length, 0) > 30 ? 560 : 440;
  const all = groups.reduce((s, g) => s + g.value, 0);
  const decimals = by === 'today' ? 2 : 1;
  const total = totals[by];
  const { up, down } = movers(groups, by);
  const aed = by === 'today' ? 'todayAed' : 'gainAed';
  const list = (tiles) => tiles.map((t) => `${t.name} ${money.fmtSigned(t[aed])}`).join(', ');
  const boxes = treemap(groups, { x: 0, y: 0, w: width, h: height });
  const tip = over && boxes.flatMap((b) => b.item.tiles).find((t) => t.id === over.id);
  return (
    <Card
      title="Everything you hold"
      className="inv-map-card"
      info={<InfoButton about="the map">{`A tile’s size is what the holding is worth. Its colour is its move: green up, red down, and full at ${formatPct(FULL[by])} ${by === 'today' ? 'in a day' : 'since it was bought'} or more. A grey one has not moved, or has no figure.`}</InfoButton>}
      right={<Segmented label="Colour by" options={BY} value={by} onChange={setBy} />}
    >
      <p className="inv-map-say">
        {total?.available && (
          <>
            <strong className={total.absolute >= 0 ? 'ds-pos' : 'ds-neg'}>{`${total.absolute >= 0 ? '▲' : '▼'} ${money.fmtSigned(total.absolute)}`}</strong>
            {`${total.pct !== null ? ` (${signed(total.pct, decimals)})` : ''} ${by === 'today' ? 'today' : 'since you bought them'}. `}
          </>
        )}
        {up.length > 0 && `Helped most: ${list(up)}. `}
        {down.length > 0 && `Held back by: ${list(down)}.`}
      </p>
      <div className="inv-map" ref={ref} style={{ height }} role="group" aria-label="Holdings by size and move">
        {boxes.map(({ item: g, x, y, w, h }) => {
          const named = w > 90 && h > 70;
          const inner = { x: x + 1, y: y + (named ? HEAD : 1), w: w - 5, h: h - (named ? HEAD : 1) - 5 };
          return (
            <div key={g.id}>
              {named && (
                <div className="inv-map-group" style={{ left: x, top: y, width: w - 6 }}>
                  <i style={{ background: `var(--${g.colour})` }} />
                  <b>{g.label}</b>
                  <span>{`${money.fmt(g.value)} · ${formatPct(g.value / all)}`}</span>
                </div>
              )}
              {treemap(g.tiles, inner).map(({ item: t, ...r }) => {
                // As big as the tile and its name allow; with no room to read it, none.
                const size = Math.min(21, Math.sqrt(r.w * r.h) / 6.5, (r.w - 8) / (Math.min(t.name.length, 14) * 0.68));
                const lines = size < 8 || r.h < size * 1.4 ? 0 : r.h < size * 3 ? 1 : 2;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="inv-tile"
                    style={{ left: r.x, top: r.y, width: Math.max(1, r.w - 2), height: Math.max(1, r.h - 2), background: tileColour(t[by], FULL[by]), fontSize: Math.max(8, size) }}
                    aria-label={`${t.name}, ${money.code} ${money.fmt(t.value)}, ${t[by] === null ? 'no move known' : `${signed(t[by], decimals)} ${by === 'today' ? 'today' : 'since bought'}`}`}
                    onClick={() => onOpen(t.id)}
                    onPointerEnter={() => setOver({ id: t.id, x: r.x + r.w / 2, y: r.y })}
                    onPointerLeave={() => setOver(null)}
                    onFocus={() => setOver({ id: t.id, x: r.x + r.w / 2, y: r.y })}
                    onBlur={() => setOver(null)}
                  >
                    {lines > 0 && <span className="inv-tile-name">{t.name}</span>}
                    {lines > 1 && <span className="inv-tile-move">{signed(t[by], decimals)}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
        <div className="ds-tip" hidden={!tip} style={tip ? { top: Math.min(height - 130, over.y + 10), ...(over.x > width / 2 ? { right: width - over.x + 14 } : { left: over.x + 14 }) } : undefined}>
          {tip && (
            <>
              <b>{tip.name}</b>
              {[
                ['Worth', `${money.fmt(tip.value)} · ${formatPct(tip.value / all, { decimals: 1 })}`],
                ['Today', signed(tip.today, 2)],
                ['Since bought', tip.gain === null ? '—' : `${money.fmtSigned(tip.gainAed)} · ${signed(tip.gain)}`],
              ].map(([label, value]) => (
                <span key={label} className="ds-tip-row">
                  <span>{label}</span>
                  <strong>{value}</strong>
                </span>
              ))}
            </>
          )}
        </div>
      </div>
      <div className="inv-map-key">
        <span>{`−${formatPct(FULL[by])}`}</span>
        <i aria-hidden="true" />
        <span>{`+${formatPct(FULL[by])}`}</span>
        <span className="inv-map-hint">Size is what it’s worth. Choose a tile to open it.</span>
      </div>
    </Card>
  );
}
