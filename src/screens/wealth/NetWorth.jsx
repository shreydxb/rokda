import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { neverLoaded } from '../../lib/loadState';
import Withheld from '../planning/Withheld';
import { useNow } from '../../lib/useNow';
import { useScope } from '../../lib/ScopeContext';
import { resolveScopeMemberId } from '../../lib/scope';
import { accountTypeLabel, archivedAccounts, isCashAccount } from '../../lib/accounts';
import { unconfirmedAccounts } from '../../lib/balance';
import { byMonth, dailyNetWorth, inRange, recordedDays } from '../../lib/netWorthDays';
import { isClosedHolding, scopedHoldingValue, visibleHoldings } from '../../lib/holdings';
import { stalePrice } from '../../lib/investmentsView';
import { assetGroups, liabilityRows } from '../../lib/netWorthLedger';
import { debtToAssets, liquidity, netWorthParts, nextMilestone, whatChanged } from '../../lib/netWorthInsights';
import { netWorthBridge } from '../../lib/netWorthBridge';
import { convertFromAed } from '../../lib/currency';
import { useMoneyDisplay } from '../../lib/CurrencyContext';
import { supabase } from '../../lib/supabaseClient';
import { netWorthSummary, runwaySummary } from '../overviewMath';
import { Avatar, Card, Chip, EmptyState, Fold, InfoButton, ProgressBar, Segmented } from '../../design-system/kit';
import { Tools } from '../PageTools';
import BalancesSheet from './BalancesSheet';
import Currencies from './Currencies';
import NetWorthHero from './NetWorthHero';
import './NetWorth.css';

// Wealth -> Net worth (docs/decisions.md, "Net worth goes by its nightly
// record"): the panel Home leads with, what changed over the days it shows and
// why, the currencies it is held in, and below them the accounts. An account
// opens its drawer through the address (`?account=`), so any page can link to
// one.

const GROUPINGS = [
  { id: 'type', label: 'By type' },
  { id: 'owner', label: 'By owner' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const durationText = (months) => {
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} year${years === 1 ? '' : 's'}${rest ? ` ${rest} month${rest === 1 ? '' : 's'}` : ''}`;
};

const countText = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
export default function NetWorth({ household, me, members, data, loading }) {
  const { scope } = useScope();
  const scopeMemberId = resolveScopeMemberId(scope, me, members);
  const money = useMoneyDisplay(household);
  const { accounts = [], netWorthSnapshots = [], netWorthDays = [], holdings = [], transactions = [], categories = [], holdingHistory = [], holdingTrades = [], debts: debtRecords = [], fxRateHistory = [], reload } = data;
  const now = useNow(data?.loadedAt);
  const [, setParams] = useSearchParams();
  const [by, setBy] = useState('type');
  const [changeView, setChangeView] = useState('where');
  // The days shown: the line, what changed and why all go by them.
  const [range, setRange] = useState('91');
  const [balancesOpen, setBalancesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // The account drawer is opened through the address, so a link from any page
  // opens the same thing (screens/wealth/AccountDrawer.jsx). Opened from here
  // it is a step Back undoes, and closing it goes back (`state.drawer`).
  const openAccount = (id, view) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('account', id);
        if (view) next.set('view', view);
        else next.delete('view');
        return next;
      },
      { state: { drawer: true } },
    );

  const inView = useMemo(() => accounts.filter((a) => scopeMemberId === null || a.is_shared || a.owner_member_id === scopeMemberId), [accounts, scopeMemberId]);
  const open = useMemo(() => inView.filter((a) => !a.archived_at), [inView]);
  // Sold-out holdings are not held: their last price only ages, as on
  // Investments (the fresh review of 5a).
  const held = useMemo(() => visibleHoldings(holdings, scopeMemberId).filter((h) => !isClosedHolding(h)), [holdings, scopeMemberId]);
  // Totals come from the shared basis, so Wealth, Overview and the plan
  // cannot drift apart (QA-03).
  const summary = useMemo(() => netWorthSummary(accounts, scopeMemberId, holdings), [accounts, scopeMemberId, holdings]);
  const groups = useMemo(() => assetGroups(accounts, { by, members, scopeMemberId, now }), [accounts, by, members, scopeMemberId, now]);
  const debts = useMemo(() => liabilityRows(accounts, transactions, { scopeMemberId, now }), [accounts, transactions, scopeMemberId, now]);
  const runway = useMemo(() => runwaySummary(transactions, accounts, scopeMemberId, now), [transactions, accounts, scopeMemberId, now]);
  // The record is the household's, so it only means something in the
  // household's view.
  const isHousehold = scopeMemberId === null;
  const points = useMemo(() => (isHousehold ? dailyNetWorth(recordedDays(netWorthDays, netWorthSnapshots), summary, now) : []), [isHousehold, netWorthDays, netWorthSnapshots, summary, now]);
  // The live figure split into its groups, set against the first record in
  // the days shown that kept its own.
  const liveParts = useMemo(() => netWorthParts(accounts, holdings, scopeMemberId), [accounts, holdings, scopeMemberId]);
  const since = useMemo(() => inRange(points, range).find((p) => p.parts) ?? null, [points, range]);
  const changed = useMemo(() => (since ? whatChanged(since.parts, liveParts) : null), [since, liveParts]);
  // And why (docs/decisions.md, "Net worth says why it changed"): the same
  // change, by cause rather than by group.
  const why = useMemo(
    () =>
      since
        ? netWorthBridge({ snapshot: { snapshot_date: since.key, created_at: since.takenAt, parts: since.parts }, liveParts, accounts, holdings, holdingHistory, holdingTrades, transactions, categories, debts: debtRecords, fxRateHistory, inrPerAedNow: household?.inr_per_aed, now })
        : null,
    [since, liveParts, accounts, holdings, holdingHistory, holdingTrades, transactions, categories, debtRecords, fxRateHistory, household?.inr_per_aed, now],
  );
  const scale = convertFromAed(1, money.code, household) ?? 1;
  const milestone = useMemo(() => nextMilestone(summary.netWorth, points.map((p) => ({ date: p.date, net: p.value })), scale), [summary.netWorth, points, scale]);

  if (loading) return <div className="ov-skel" aria-busy="true" />;
  // A total worked out without the accounts or holdings that failed to load
  // is not the household's (outside review, E-03).
  const missing = neverLoaded(data, ['accounts', 'holdings']);
  if (missing.length > 0) {
    return (
      <Withheld missing={missing} onRetry={reload}>
        Net worth isn&rsquo;t shown, rather than worked out without them.
      </Withheld>
    );
  }

  const unconfirmed = unconfirmedAccounts(open);
  const investmentsTotal = held.reduce((s, h) => s + scopedHoldingValue(h, scopeMemberId), 0);
  // Stale as Investments counts it (investmentsView.js stalePrice): a failed
  // feed is stale, a holding never valued is not (the review of the whole
  // revamp).
  const staleHoldings = held.filter((h) => stalePrice(h, now)).length;
  // The cycle's figures rest on the records: never "0 this cycle" without them.
  const txRead = neverLoaded(data, ['transactions']).length === 0;
  const closed = archivedAccounts(inView);
  const memberTone = new Map(members.map((m, i) => [m.id, i === 0 ? 'a' : 'b']));
  const owner = (a) => {
    if (a.is_shared) return <Avatar name="Shared" initial="S" />;
    const m = members.find((x) => x.id === a.owner_member_id);
    return m ? <Avatar name={m.display_name} initial={m.display_name.slice(0, 1).toUpperCase()} tone={memberTone.get(m.id)} /> : null;
  };

  async function reopen(account) {
    setBusy(true);
    setError(null);
    const { error: writeError } = await supabase.from('accounts').update({ archived_at: null, updated_at: new Date().toISOString() }).eq('id', account.id);
    setBusy(false);
    if (writeError) {
      setError(writeError.message);
      return;
    }
    await reload();
  }

  // A row opens its account; its name is the button a keyboard reaches.
  const nameCell = (row, extra) => (
    <td>
      <button type="button" className="nw-name" onClick={() => openAccount(row.account.id)}>
        {row.account.name}
      </button>
      {extra ?? (row.sub && <div className="nw-sub">{row.sub}</div>)}
    </td>
  );
  const statusCell = (row) => (
    <td className="nw-status">
      {row.status?.kind === 'unset' && (
        <span className="nw-status-in">
          <Chip tone="warn">Not confirmed</Chip>
          <button type="button" className="ds-btn ds-btn-sm" aria-label={`Confirm ${row.account.name}`} onClick={() => openAccount(row.account.id)}>
            Confirm
          </button>
        </span>
      )}
      {row.status?.kind === 'stale' && <Chip>{`Checked ${row.status.days}d ago`}</Chip>}
    </td>
  );
  // A liability is owed, so shown below zero; a card in credit is money held,
  // shown above it, so the column adds up to its total.
  const amount = (row, liability = false) =>
    row.value !== null ? (
      <span className={liability && row.value > 0 ? 'nw-neg' : undefined}>{money.fmtBalance(liability ? -row.value : row.value)}</span>
    ) : (
      <span className="nw-ink3">{row.native}</span>
    );
  const groupRow = (key, label, total) => (
    <tr key={key} className="nw-group">
      <td colSpan={3}>{label}</td>
      <td className="ds-num">{total == null ? '' : money.fmtBalance(total)}</td>
    </tr>
  );

  const owedShare = debtToAssets(summary.assets, summary.liabilities);
  const reach = liquidity(liveParts);
  // Cash nobody has entered is not cash that has run out.
  const cashMissing = unconfirmed.some(isCashAccount);
  const months = byMonth(points);

  return (
    <div className="nw">
      <Tools>
        <Segmented label="Group the accounts" options={GROUPINGS} value={by} onChange={setBy} />
        <button type="button" className="ds-btn ds-btn-primary" onClick={() => openAccount('new')}>
          + Account
        </button>
      </Tools>
      {error && (
        <div className="nw-error" role="alert">
          {`Couldn’t update the account: ${error}`}
        </div>
      )}

      <NetWorthHero
        scope={scope}
        me={me}
        members={members}
        money={money}
        nw={summary}
        accounts={accounts}
        holdings={held}
        scopeMemberId={scopeMemberId}
        missing={unconfirmed.length}
        points={points}
        range={range}
        onRange={setRange}
        height={240}
        onBalances={() => setBalancesOpen(true)}
      >
        <dl className="nh-stats">
          <div>
            <dt>You own</dt>
            <dd>{money.fmtBalance(summary.assets)}</dd>
          </div>
          <div>
            <dt>You owe</dt>
            <dd>{money.fmtBalance(-summary.liabilities)}</dd>
          </div>
          <div>
            <dt>
              Debt ratio <InfoButton about="Debt ratio">What is owed as a share of what is owned. Under 30% is healthy; from 30% it is worth watching, and from 50% the debts are a large claim on the assets.</InfoButton>
            </dt>
            <dd className={owedShare?.tone === 'high' ? 'nw-neg' : undefined}>
              {owedShare ? (
                <>
                  {`${Math.round(owedShare.ratio * 100)}%`} <span>{owedShare.label.toLowerCase()}</span>
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt>
              Runway <InfoButton about="Runway">Cash in current, savings and cash accounts, divided by an average month of spending over the months just ended.</InfoButton>
            </dt>
            <dd>
              {runway.available && !cashMissing ? (
                <>
                  {Math.round(runway.months)} <span>{Math.round(runway.months) === 1 ? 'month' : 'months'}</span>
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt>
              Within reach <InfoButton about="Within reach">{`What could be yours in days: cash, bank and investments. The rest, ${money.code} ${money.fmt(reach.locked)}, is held until a date or a rule lets it go: deposits and schemes.`}</InfoButton>
            </dt>
            <dd>
              {reach.share !== null ? (
                <>
                  {`${Math.round(reach.share * 100)}%`} <span>{money.fmt(reach.liquid)}</span>
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
        {months.length > 1 && (
          <div className="nw-months">
            <Fold label="Month by month">
              <table className="ds-table nw-history">
                <thead>
                  <tr>
                    <th scope="col">Recorded</th>
                    <th scope="col" className="ds-num">
                      Assets
                    </th>
                    <th scope="col" className="ds-num">
                      Liabilities
                    </th>
                    <th scope="col" className="ds-num">
                      Net worth
                    </th>
                    <th scope="col" className="ds-num">
                      Change
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((p, i) => (
                    <tr key={p.key}>
                      <td>{p.label}</td>
                      <td className="ds-num nw-ink3">{money.fmtBalance(p.assets)}</td>
                      <td className="ds-num nw-ink3">{money.fmtBalance(-p.liabilities)}</td>
                      <td className="ds-num">{money.fmtBalance(p.value)}</td>
                      <td className="ds-num">{months[i + 1] ? money.fmtSigned(p.value - months[i + 1].value) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Fold>
          </div>
        )}
      </NetWorthHero>

      <div className="nw-insights">
        <Card title="What changed" right={since && <span className="nw-ink3">{`Since ${since.label}`}</span>} flush>
          {!isHousehold ? (
            <div className="nw-note">What changed is kept for the household: switch to Both to see it.</div>
          ) : !changed ? (
            <div className="nw-note">
              From the first night Rokda records, this lists what moved since: cash and bank, deposits, investments, schemes and what is owed, with debt paid down counted as a gain.{unconfirmed.length > 0 && ' It records once every balance is entered.'}
            </div>
          ) : changed.rows.length === 0 ? (
            <div className="nw-note">{`Nothing has moved since ${since.label}.`}</div>
          ) : (
            <>
            <div className="nw-changed-bar">
              <Segmented
                label="What changed, shown"
                options={[
                  { id: 'where', label: 'By group' },
                  { id: 'why', label: 'By cause' },
                ]}
                value={changeView}
                onChange={setChangeView}
              />
            </div>
            {changeView === 'why' && why ? (
              <WhyTable why={why} money={money} />
            ) : (
            <table className="ds-table nw-changed">
              <thead>
                <tr>
                  <th scope="col">Group</th>
                  <th scope="col" className="ds-num">
                    Then
                  </th>
                  <th scope="col" className="ds-num">
                    Now
                  </th>
                  <th scope="col" className="ds-num">
                    Effect
                  </th>
                </tr>
              </thead>
              <tbody>
                {changed.rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      {r.label}
                      {r.debt && <span className="nw-sub">{r.effect > 0 ? ' · paid down' : ' · more owed'}</span>}
                    </td>
                    <td className="ds-num nw-ink3">{money.fmtBalance(r.debt ? -r.from : r.from)}</td>
                    <td className="ds-num">{money.fmtBalance(r.debt ? -r.to : r.to)}</td>
                    <td className={`ds-num ${r.effect > 0 ? 'nw-pos' : 'nw-neg'}`}>{money.fmtSigned(r.effect)}</td>
                  </tr>
                ))}
                <tr className="nw-total">
                  <td colSpan={3}>Net worth</td>
                  <td className={`ds-num${Math.abs(changed.total) < 0.5 ? '' : changed.total > 0 ? ' nw-pos' : ' nw-neg'}`}>{money.fmtSigned(changed.total)}</td>
                </tr>
              </tbody>
            </table>
            )}
            </>
          )}
        </Card>

        <Currencies accounts={inView} holdings={held} scopeMemberId={scopeMemberId} household={household} money={money} />
      </div>

      <div className="nw-ledger">
        <Card title="Assets" right={<span className="nw-ink3">{countText(groups.reduce((s, g) => s + g.rows.length, 0), 'account')}</span>} flush>
          {groups.length === 0 && held.length === 0 ? (
            // Beside a listed card or loan, "No accounts yet" is not true.
            debts.length > 0 ? (
              <EmptyState title="No assets yet" body="Add a current or savings account, cash or a deposit to set against what is owed." />
            ) : (
              <EmptyState title="No accounts yet" body="Add an account to start tracking net worth." />
            )
          ) : (
            <div className="ds-table-wrap" tabIndex={0} role="region" aria-label="Assets by account">
              <table className="ds-table nw-table">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col" className="nw-col-owner">
                      Owner
                    </th>
                    <th scope="col" className="nw-col-status" aria-label="Status" />
                    <th scope="col" className="ds-num nw-col-amt">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.flatMap((g) => [
                    groupRow(g.id, g.label, g.total),
                    ...g.rows.map((row) => (
                      <tr key={row.account.id} className="nw-row" onClick={(e) => !e.target.closest('button') && openAccount(row.account.id)}>
                        {nameCell(row)}
                        <td>{owner(row.account)}</td>
                        {statusCell(row)}
                        <td className="ds-num">{amount(row)}</td>
                      </tr>
                    )),
                  ])}
                  {held.length > 0 && [
                    groupRow('invested', 'Invested', null),
                    <tr key="investments" className="nw-row" onClick={(e) => !e.target.closest('button') && setParams({ tab: 'investments' })}>
                      <td>
                        <button type="button" className="nw-name" onClick={() => setParams({ tab: 'investments' })}>
                          Investments
                        </button>
                        <div className="nw-sub">{`${held.length} holding${held.length === 1 ? '' : 's'}`}</div>
                      </td>
                      <td />
                      <td className="nw-status">{staleHoldings > 0 && <Chip tone="warn">{`${staleHoldings} stale price${staleHoldings === 1 ? '' : 's'}`}</Chip>}</td>
                      <td className="ds-num">
                        {money.fmt(investmentsTotal)} <span className="nw-ink3">→</span>
                      </td>
                    </tr>,
                  ]}
                  <tr className="nw-total">
                    <td colSpan={3}>Total assets</td>
                    <td className="ds-num">{money.fmtBalance(summary.assets)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="nw-stack">
          <Card title="Liabilities" right={<span className="nw-ink3">{countText(debts.length, 'account')}</span>} flush>
            {debts.length === 0 ? (
              <EmptyState title="Nothing owed" />
            ) : (
              <div className="ds-table-wrap" tabIndex={0} role="region" aria-label="Liabilities by account">
                <table className="ds-table nw-table">
                  <thead>
                    <tr>
                      <th scope="col">Account</th>
                      <th scope="col" className="nw-col-owner">
                        Owner
                      </th>
                      <th scope="col" className="nw-col-limit">
                        Limit used
                      </th>
                      <th scope="col" className="ds-num nw-col-owed">
                        Owed
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {debts.map((row) => (
                      <tr key={row.account.id} className="nw-row" onClick={(e) => !e.target.closest('button') && openAccount(row.account.id)}>
                        {nameCell(
                          row,
                          <div className="nw-sub">
                            {row.cycle && txRead ? `${money.fmtBalance(row.cycle.spent)} this cycle · ${row.cycle.closesIn === 0 ? 'closes today' : `closes in ${row.cycle.closesIn}d`}` : row.sub}
                            {row.status?.kind === 'unset' && (
                              <>
                                {' '}
                                <Chip tone="warn">Not confirmed</Chip>
                              </>
                            )}
                            {/* As the assets say it: the old Accounts tab flagged a card
                                or loan checked long ago (the review of the whole revamp). */}
                            {row.status?.kind === 'stale' && (
                              <>
                                {' '}
                                <Chip>{`Checked ${row.status.days}d ago`}</Chip>
                              </>
                            )}
                          </div>,
                        )}
                        <td>{owner(row.account)}</td>
                        <td>
                          {row.limitUsed && <LimitUsed used={row.limitUsed} name={row.account.name} money={money} />}
                        </td>
                        <td className="ds-num">{amount(row, true)}</td>
                      </tr>
                    ))}
                    <tr className="nw-total">
                      <td colSpan={3}>Total liabilities</td>
                      <td className={`ds-num${summary.liabilities > 0 ? ' nw-neg' : ''}`}>{money.fmtBalance(-summary.liabilities)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            {closed.length > 0 && (
              <Fold label="Closed" count={closed.length}>
                <ul className="nw-closed">
                  {closed.map((a) => (
                    <li key={a.id}>
                      <span className="nw-closed-main">
                        {/* Opens the account as any row does: its details, its
                            history and Reopen (SHR-387). */}
                        <button type="button" className="nw-name nw-closed-name" onClick={() => openAccount(a.id)}>
                          {a.name}
                        </button>
                        <span className="nw-sub">{`${accountTypeLabel(a.type)} · stays in history`}</span>
                      </span>
                      <button type="button" className="ds-btn ds-btn-sm" disabled={busy} onClick={() => reopen(a)}>
                        Reopen
                      </button>
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
          </Card>

          <Card title="Next milestone" right={milestone && <span className="nw-ink3">{`${money.code} ${money.fmt(milestone.target)}`}</span>}>
            {milestone ? (
              <div className="nw-goal">
                <div className="nw-goal-fig">
                  {money.fmt(milestone.remaining)} <span className="nw-unit">to go</span>
                </div>
                <ProgressBar label={`Net worth on the way from ${money.fmt(milestone.from)} to ${money.fmt(milestone.target)}`} value={milestone.progress * 100} max={100} format={(n) => `${Math.round(n)}%`} />
                <div className="nw-goal-ends">
                  <span>{money.fmt(milestone.from)}</span>
                  <span>{money.fmt(milestone.target)}</span>
                </div>
                <p className="nw-goal-eta">
                  {!isHousehold
                    ? 'A date is worked out from the household’s record: switch to Both to see it.'
                    : milestone.eta
                      ? `About ${monthYear(milestone.eta)}, in ${durationText(milestone.months)}, at the past year’s pace of ${money.fmt(milestone.pace)} a month.`
                      : milestone.pace !== null
                        ? 'Net worth has not grown over the days recorded, so there is no date to give.'
                        : 'A date needs a month of record to measure the pace from.'}
                </p>
              </div>
            ) : (
              <div className="nw-note">Past every milestone this page counts.</div>
            )}
          </Card>
        </div>
      </div>

      {balancesOpen && <BalancesSheet accounts={accounts} members={members} onClose={() => setBalancesOpen(false)} onSaved={reload} />}
    </div>
  );
}

// A card's limit used: the share with its bar, the limit in the display
// currency (in its own when the card's is another), or why there is no share.
// A cycle of refunds uses none of it.
export function LimitUsed({ used, name, money }) {
  const limit = used.currency === 'AED' ? money.fmt(used.limit) : `${used.currency} ${Number(used.limit).toLocaleString('en-AE')}`;
  if (used.share === null) return <span className="nw-sub">{`${limit} limit · ${used.reason === 'unconfirmed' ? 'balance not confirmed' : 'not comparable with AED spending'}`}</span>;
  const share = Math.max(0, used.share);
  return (
    <div className="nw-util">
      <ProgressBar label={`${name}, limit used`} value={share * used.limit} max={used.limit} tone={share > 0.8 ? 'neg' : 'accent'} />
      <span className="nw-sub">{`${Math.round(share * 100)}% of ${limit}`}</span>
    </div>
  );
}

// What changed by cause (lib/netWorthBridge.js): each cause with what it was
// worked out from, what the records cannot explain on a line of its own, and
// the change in net worth they add up to.
const WHY_NOTES = {
  market: 'Holdings, after what was bought and sold',
  new: 'Accounts and holdings added to Rokda since',
};

function WhyTable({ why, money }) {
  const note = (r) => {
    if (r.key === 'kept') return `${money.fmtBalance(r.detail.income)} came in, ${money.fmtBalance(r.detail.spend)} went out`;
    if (r.key === 'principal') return `Of ${money.fmtBalance(r.detail.paid)} paid on loans`;
    if (r.key === 'rupee') return `${Number(r.detail.from).toFixed(2)} to ${Number(r.detail.to).toFixed(2)} rupees to the dirham`;
    return WHY_NOTES[r.key];
  };
  const tone = (n) => (Math.abs(n) < 0.5 ? '' : n > 0 ? ' nw-pos' : ' nw-neg');
  const unexplainedNote = ['Balances updated on other days, interest and anything not yet recorded'];
  if (why.missing.length > 0) unexplainedNote.push(`no value on record at the close for ${why.missing.join(', ')}`);
  return (
    <table className="ds-table nw-changed">
      <thead>
        <tr>
          <th scope="col">Cause</th>
          <th scope="col" className="ds-num">
            Effect
          </th>
        </tr>
      </thead>
      <tbody>
        {why.rows.map((r) => (
          <tr key={r.key}>
            <td>
              <div className="nw-why">
                {r.label}
                <span className="nw-sub">{note(r)}</span>
              </div>
            </td>
            <td className={`ds-num${tone(r.amount)}`}>{money.fmtSigned(r.amount)}</td>
          </tr>
        ))}
        {Math.abs(why.unexplained) >= 0.5 && (
          <tr>
            <td>
              <div className="nw-why">
                Not explained by the records
                <span className="nw-sub">{unexplainedNote.join('; ')}</span>
              </div>
            </td>
            <td className="ds-num nw-ink3">{money.fmtSigned(why.unexplained)}</td>
          </tr>
        )}
        <tr className="nw-total">
          <td>Net worth</td>
          <td className={`ds-num${tone(why.total)}`}>{money.fmtSigned(why.total)}</td>
        </tr>
      </tbody>
    </table>
  );
}
