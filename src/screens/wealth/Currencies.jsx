import { currencySplit } from '../../lib/currencySplit';
import { convertFromAed } from '../../lib/currency';
import { formatPct } from '../../lib/money';
import { Card, InfoButton } from '../../design-system/kit';
import PartsBar from '../../design-system/PartsBar';

const SIGNS = { USD: '$', INR: '₹' };

// What is owned in each currency, in its own money and in the page's, and
// what the one that moves against the dirham could do to it.
export default function Currencies({ accounts, holdings, scopeMemberId, household, money }) {
  const { parts, total, rupee } = currencySplit(accounts, holdings, scopeMemberId);
  if (!(total > 0)) return null;
  // Rupees are read in lakhs, dollars in thousands.
  const inOwn = (p) => {
    const amount = p.id === 'AED' ? null : convertFromAed(p.value, p.id, household);
    return amount === null ? null : `${SIGNS[p.id]}${Math.round(amount).toLocaleString(p.id === 'INR' ? 'en-IN' : 'en-US')}`;
  };
  const rate = Number(household?.inr_per_aed);
  return (
    <Card
      title="Your currencies"
      info={<InfoButton about="your currencies">Accounts count in the currency they are kept in, and holdings in the one they are priced in. A world fund priced in dollars holds companies from many countries, but its price is in dollars.</InfoButton>}
      right={rate > 0 && parts.some((p) => p.id === 'INR') && <span className="nw-ink3">{`₹${rate.toFixed(2)} to the dirham`}</span>}
    >
      <PartsBar label="What you own, by currency" parts={parts} format={money.fmt} names={false} />
      <ul className="nw-ccy">
        {parts.map((p) => (
          <li key={p.id}>
            <i style={{ background: `var(--${p.colour})` }} />
            <span className="nw-ccy-name">
              {p.label}
              <span className="nw-sub">{[formatPct(p.value / total), inOwn(p)].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="nw-ccy-fig">{money.fmt(p.value)}</span>
          </li>
        ))}
      </ul>
      {rupee > 0.5 && (
        <p className="nw-ccy-say">
          The dirham is fixed to the dollar, so the rupee is the one that moves. If it fell 10%, you’d have about <b>{`${money.code} ${money.fmt(rupee * 0.1)}`}</b> less.
        </p>
      )}
    </Card>
  );
}
