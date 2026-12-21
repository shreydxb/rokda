import { Link } from 'react-router-dom';
import { EmptyState } from '../../design-system/kit';
import { activityHref } from '../../lib/activityLink';
import { parseDay } from '../../lib/day';
import { debtPayments, paymentSummary } from '../../lib/debtPayments';
import { formatMoney } from '../../lib/money';

// A debt's Payments tab: what has been paid on it, from the records filed
// under its payment category (lib/debtPayments.js). The totals say how far
// back Rokda's record goes, so a loan older than that is not read as paid
// only since then; the bank's own figures stay in the debt's balance.

const NONE = [];
const day = (iso) => parseDay(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace('Sept', 'Sep');

export default function DebtPayments({ debt, categoryId, transactions = NONE, accounts = NONE, categories = NONE, onChooseCategory }) {
  const category = categories.find((c) => c.id === categoryId) ?? null;
  if (!category) {
    return (
      <EmptyState
        title="Which category are its payments filed under?"
        body={`Choose it on Details ("Payments filed under") and every payment filed there is listed here, with what has been paid on ${debt.name}.`}
        action={onChooseCategory ? { label: 'Choose on Details', onClick: onChooseCategory } : undefined}
      />
    );
  }
  const rows = debtPayments(transactions, category.id);
  const summary = paymentSummary(rows);
  const accountName = (id) => accounts.find((a) => a.id === id)?.name ?? '—';
  const inActivity = activityHref({ categoryId: category.id, allDates: true, who: 'both' });
  if (!rows.length) {
    return <EmptyState title="No payments recorded yet" body={`Nothing filed under ${category.name} has gone out yet. Payments filed there are listed here once their day comes.`} />;
  }
  return (
    <div className="gd-payments">
      <div className="gd-pay-sum">
        <div className="gd-pay-label">Paid so far</div>
        <div className="gd-pay-total fig">{formatMoney(summary.total)}</div>
        <div className="ds-muted">{`${summary.count} ${summary.count === 1 ? 'payment' : 'payments'} recorded · last ${day(summary.last)}`}</div>
        <div className="ds-muted">{`Rokda's record starts ${day(summary.first)}; payments before then are not in it.`}</div>
      </div>
      <div className="ds-table-wrap">
        <table className="ds-table gd-pay-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">From</th>
              <th scope="col" className="ds-num">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{day(r.date)}</td>
                <td>
                  {accountName(r.accountId)}
                  {r.split && <span className="ds-muted"> · part of a split</span>}
                </td>
                <td className="ds-num">{formatMoney(r.amount, { decimals: 2 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Link className="ds-link ds-link-accent gd-pay-more" to={inActivity}>
        See them in Activity, under {category.name}
      </Link>
    </div>
  );
}
