import { Link } from 'react-router';
import { Card, Chip } from '../../design-system/kit';
import { parseDay } from '../../lib/day';
import { isTransfer } from '../../lib/transactionKind';
import { categoryParts } from '../../lib/splits';
import { shareOf } from '../../lib/activity';
import { activityHref } from '../../lib/activityLink';
import Unread from '../overview/Unread';
import GroupIcon from '../../design-system/GroupIcon';

// The latest records, a glance and not a ledger: Activity is where records
// are looked into. Each opens in its editor here.
export default function HomeRecent({ recent, money, categories, accounts, scopeMemberId = null, onOpen, unread = [] }) {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  return (
    <Card
      title="Latest"
      className="hm-recent"
      right={
        <Link className="ov-link" to={activityHref({ allDates: true })}>
          All records →
        </Link>
      }
    >
      {unread.length > 0 ? (
        <Unread sources={unread} what="Recent records aren’t shown." />
      ) : recent.length === 0 ? (
        <div className="ov-muted">No transactions yet.</div>
      ) : (
        <ul className="gr-list">
          {recent.map((t) => {
            // One person's share, with the whole under it, as Activity shows it.
            const full = Number(t.amount);
            const shown = scopeMemberId === null ? full : shareOf(t, scopeMemberId);
            const cats = [...new Set(categoryParts(t).map((p) => p.categoryId).filter(Boolean))].map((id) => catById.get(id)).filter(Boolean);
            const first = cats[0];
            const group = first ? (catById.get(first.parent_id) ?? first).name : null;
            const income = full > 0 && t.kind !== 'refund';
            return (
              <li key={t.id}>
                <button type="button" className="gr-item" onClick={() => onOpen(t)}>
                  <GroupIcon name={group} icon={isTransfer(t) ? 'swap' : income ? 'income' : undefined} />
                  <span className="gr-item-main">
                    <span className="gr-item-name">{t.merchant ?? 'Transaction'}</span>
                    <span className="gr-item-sub">
                      {parseDay(t.occurred_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {isTransfer(t) ? 'Transfer' : cats.length ? cats.map((c) => c.name).join(', ') : 'Uncategorised'}
                      {accName.has(t.account_id) && ` · ${accName.get(t.account_id)}`}
                    </span>
                  </span>
                  {t.needs_review && <Chip tone="warn">Needs review</Chip>}
                  <span className={`gr-item-amount${full > 0 ? ' ds-pos' : ''}`}>
                    {money.fmtSigned(shown)}
                    {shown !== full && <span className="gr-item-sub">half of {money.fmtSigned(full)}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
