import { useMemo, useRef, useState } from 'react';
import { useNow } from '../lib/useNow';
import { useNavigate } from 'react-router';
import { useHousehold } from '../lib/useHousehold';
import { useScope } from '../lib/ScopeContext';
import { resolveScopeMemberId } from '../lib/scope';
import { expectedIncome } from '../lib/expectedIncome';
import { buildAttentionItems } from '../lib/attention';
import { buildTodo } from '../lib/todo';
import { budgetGroupSpend, monthBudgetTrack, monthPace } from '../lib/budget';
import { billsInMonth, monthOutlook } from '../lib/budgetInsights';
import { monthByDay } from '../lib/monthByDay';
import { budgetToCarry } from '../lib/budgetCarry';
import { cashAhead } from '../lib/cashAhead';
import { homeStory } from '../lib/homeStory';
import { isCashAccount } from '../lib/accounts';
import { spreadForMonths } from '../lib/spread';
import { statementRows } from '../lib/statements';
import { buildDividendInput, needsYou } from '../lib/dividendSummary';
import { liquidTotalAed } from '../lib/cashCover';
import { billPaymentInitial, billTransferInitial } from '../lib/transactionForm';
import { householdToday, isPosted } from '../lib/day';
import { useMoneyDisplay } from '../lib/CurrencyContext';
import { supabase } from '../lib/supabaseClient';
import { useOverviewData } from './useOverviewData';
import { usePlanningData } from './usePlanningData';
import { usePlanFigures } from './planning/usePlanFigures';
import { netWorthSummary, visibleAccounts, periodSummary, buildChartColumns, dataQuality, visibleRows, next30Items } from './overviewMath';
import { neverLoaded } from '../lib/loadState';
import { unconfirmedAccounts } from '../lib/balance';
import OverviewEmpty from './overview/OverviewEmpty';
import OverviewFlow from './overview/OverviewFlow';
import OverviewPlan from './overview/OverviewPlan';
import HomeNeeds from './home/HomeNeeds';
import NetWorthHero from './wealth/NetWorthHero';
import { dailyNetWorth, recordedDays } from '../lib/netWorthDays';
import HomeMonth from './home/HomeMonth';
import HomeSpending from './home/HomeSpending';
import HomeCash from './home/HomeCash';
import HomeRecent from './home/HomeRecent';
import BalancesSheet from './wealth/BalancesSheet';
import { QualityChip, QualityPanel } from './overview/OverviewQuality';
import RecordEditor from './money/RecordEditor';
import LoadFailure from './LoadFailure';
import Freshness from './Freshness';
import './Overview.css';
import './overview/Cockpit.css';
import './home/Home.css';

const PERIODS = [
  { id: 'mtd', label: 'Month' },
  { id: 'qtd', label: 'Quarter' },
  { id: 'ytd', label: 'Year' },
];
const RECENT_COUNT = 7;
// The records a dividend question rests on (wealth/Dividends.jsx).
const DIVIDEND_SOURCES = ['holdings', 'holdingDividends', 'holdingTrades', 'dividendEvents', 'dividendSplits', 'dividendSpecialParts', 'accounts'];

// Home (the redesign, December 2026; docs/decisions.md, "Home answers three
// questions a day"): how the month is going, what the household is worth and
// what is coming, with whatever needs a decision first. Every figure is one
// the app already works out elsewhere; this lays them out.
export default function Overview() {
  const navigate = useNavigate();
  const { household, members, me, loading: householdLoading, error: householdError, reload: reloadHousehold } = useHousehold();
  const { scope } = useScope();
  const scopeMemberId = resolveScopeMemberId(scope, me, members);
  const money = useMoneyDisplay(household);

  const data = useOverviewData(household?.id, { debts: false });
  const { loading: dataLoading, accounts, transactions, categories, recurring, budgets, netWorthSnapshots, holdings, backupRecords, yearlyChecks, statementReconciliations, errors, loaded, loadedAt, refreshing, reload } = data;
  // The Plan strip's records, read beside Overview's own (the revamp, phase 3).
  const planning = usePlanningData(household?.id, { notes: false });
  const sources = {
    errors: { ...errors, ...planning.errors, ...(householdError ? { household: householdError } : {}) },
    loaded: { ...loaded, ...planning.loaded, household: Boolean(household) },
  };
  const plan = usePlanFigures({ household, members, me, accounts, transactions, recurring, holdings, budgets, categories, data: planning, sources });

  const [period, setPeriod] = useState('mtd');
  const [qualityOpen, setQualityOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [balancesOpen, setBalancesOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const now = useNow(loadedAt);
  const loading = householdLoading || dataLoading;
  // A household with nothing recorded, not one whose records did not
  // arrive: a failed read is not "Day one" (outside review, E-03).
  const unread = neverLoaded({ errors, loaded }, ['accounts', 'transactions', 'holdings']);
  const isEmpty = !loading && unread.length === 0 && accounts.length === 0 && transactions.length === 0 && holdings.length === 0;

  const accountRows = useMemo(() => visibleAccounts(accounts, scopeMemberId), [accounts, scopeMemberId]);
  const nw = useMemo(() => netWorthSummary(accounts, scopeMemberId, holdings), [accounts, scopeMemberId, holdings]);
  // A total that silently omits a failed input is worse than no total. Net
  // worth is withheld outright when accounts or holdings never loaded
  // (QA-10); one that loaded before and failed on a refresh keeps its last
  // figures, with the banner, as Wealth does (the review of the whole
  // revamp).
  const netWorthTrustworthy = neverLoaded({ errors, loaded }, ['accounts', 'holdings']).length === 0;
  // What rests on the records or the recurring bills is withheld when they
  // never loaded, and says why: it read as zeros, "none yet" and "All clear"
  // (the review of the whole revamp).
  const txUnread = neverLoaded({ errors, loaded }, ['transactions']);
  const recurringUnread = neverLoaded({ errors, loaded }, ['recurring']);
  const todoUnread = [
    ...new Set([
      ...neverLoaded({ errors, loaded }, ['transactions', 'recurring', 'accounts', 'holdings', 'statementReconciliations', 'backupRecords', 'yearlyChecks', 'netWorthSnapshots', ...DIVIDEND_SOURCES]),
      ...plan.goalsMissing,
    ]),
  ];
  // Arithmetic over balances nobody has confirmed is provisional, and says so
  // rather than presenting itself as the household's position (QA-02).
  const unconfirmed = unconfirmedAccounts(accountRows);

  // Totals by month count a payment covering several months a share in each
  // (lib/spread.js); bills and lists keep the payment as it was made.
  const spent = useMemo(() => spreadForMonths(transactions), [transactions]);
  const p = useMemo(() => periodSummary(spent, 'mtd', scopeMemberId, now), [spent, scopeMemberId, now]);
  // Pay still to come this period, so Income reading 0 before payday says why.
  const expected = useMemo(() => expectedIncome(recurring, transactions, { kind: 'mtd', start: p.start, now, scopeMemberId }), [recurring, transactions, p.start, now, scopeMemberId]);
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  // The budget is the household's, so its track is shown to both of you:
  // one person's share against it read as well under budget (fresh review of
  // the cockpit; Budget says the same).
  const budget = useMemo(() => (scope === 'both' ? monthBudgetTrack({ budgets, categories, transactions: spent, year, month, scopeMemberId, now }) : null), [scope, budgets, categories, spent, year, month, scopeMemberId, now]);
  // What is safe to spend a day, as Budget works it out (money/Budget.jsx).
  const outlook = useMemo(() => {
    if (!budget) return null;
    const catById = new Map(categories.map((c) => [c.id, c]));
    const rows = budgets.filter((b) => b.year === year && b.month === month);
    const spend = budgetGroupSpend(spent, rows.map((r) => r.category_id), catById, year, month, scopeMemberId, now);
    const bills = billsInMonth({ recurring, transactions: spent, groupIds: new Set(spend.groups.keys()), catById, year, month, scopeMemberId, now });
    return monthOutlook({ spent: budget.spent, limit: budget.budgeted, pace: monthPace(year, month, now), bills });
  }, [budget, budgets, categories, recurring, spent, year, month, scopeMemberId, now]);
  // A month with no budget is offered the last one (lib/budgetCarry.js).
  const carry = useMemo(() => (neverLoaded({ errors, loaded }, ['budgets', 'categories']).length > 0 ? null : budgetToCarry({ budgets: budgets ?? [], categories, year, month })), [errors, loaded, budgets, categories, year, month]);
  const columns = useMemo(() => buildChartColumns(spent, period, scopeMemberId, now), [spent, period, scopeMemberId, now]);
  // The month day by day, against the usual one, and by group.
  const byDay = useMemo(() => monthByDay({ transactions: spent, categories, scopeMemberId, now }), [spent, categories, scopeMemberId, now]);
  const attention = useMemo(
    () => buildAttentionItems({ transactions, recurring, accounts, holdings, categories, snapshots: netWorthSnapshots, backupRecords, yearlyChecks, scopeMemberId, now }),
    [transactions, recurring, accounts, holdings, categories, netWorthSnapshots, backupRecords, yearlyChecks, scopeMemberId, now]
  );
  // Statements and dividend questions only from records that loaded: with
  // them unread, every card read "To check" (fresh review of the cockpit), as
  // the Statements and Dividends tabs already guard. The cards in the scope.
  const statementsRead = neverLoaded({ errors, loaded }, ['accounts', 'transactions', 'statementReconciliations']).length === 0;
  const statements = useMemo(
    () => (statementsRead ? statementRows({ accounts: visibleAccounts(accounts, scopeMemberId), reconciliations: statementReconciliations, transactions, now }) : []),
    [statementsRead, accounts, scopeMemberId, statementReconciliations, transactions, now]
  );
  const today = householdToday(now);
  const dividendsRead = neverLoaded({ errors, loaded }, DIVIDEND_SOURCES).length === 0;
  const { holdingDividends, holdingTrades, dividendEvents, dividendSplits, dividendSpecialParts, dividendFeedStatus, fxRateHistory } = data;
  const dividendInput = useMemo(
    () => buildDividendInput({ data: { holdings, holdingDividends, holdingTrades, dividendEvents, dividendSplits, dividendSpecialParts, dividendFeedStatus, accounts, fxRateHistory }, household, scopeMemberId, today }),
    [holdings, holdingDividends, holdingTrades, dividendEvents, dividendSplits, dividendSpecialParts, dividendFeedStatus, accounts, fxRateHistory, household, scopeMemberId, today]
  );
  const todo = useMemo(
    () =>
      buildTodo({
        attention,
        statements,
        dividendQuestions: dividendsRead ? needsYou(dividendInput) : [],
        holdings: dividendInput.holdings,
        goalsShort: plan.goalsMissing.length === 0 ? plan.shortOfCash : [],
      }),
    [attention, statements, dividendsRead, dividendInput, plan.goalsMissing, plan.shortOfCash]
  );

  const next30 = useMemo(() => next30Items(recurring, attention, scopeMemberId, now), [recurring, attention, scopeMemberId, now]);
  // The cash ahead is the household's, whoever is shown, as the bot's morning
  // check is. A bill waiting to be confirmed isn't counted again: it has
  // usually left the bank.
  const ahead = useMemo(
    () => (neverLoaded({ errors, loaded }, ['accounts', 'recurring']).length > 0 ? null : cashAhead({ items: next30Items(recurring, [], null, now), accounts, cash: liquidTotalAed(accounts), now })),
    [errors, loaded, accounts, recurring, now]
  );
  // The record is the household's, so one person's figure has no line.
  const netWorthPoints = scope === 'both' ? dailyNetWorth(recordedDays(data.netWorthDays, data.netWorthSnapshots), nw, now) : [];
  const missingCash = unconfirmedAccounts(visibleAccounts(accounts, null)).filter(isCashAccount).length;

  const quality = useMemo(() => dataQuality(accounts, transactions, now), [accounts, transactions, now]);
  // The four checks behind the Data chip.
  const qualityOk = {
    transactions: quality.daysSinceLastTx !== null && quality.daysSinceLastTx <= 3,
    categorisation: quality.categorisedPct !== null && quality.categorisedPct >= 0.9,
    review: quality.openReview === 0,
    accounts: accounts.length > 0,
  };
  const qualityIssues = Object.values(qualityOk).filter((ok) => !ok).length;

  // A glance, not a ledger: Activity is where records are looked into (SHR-328).
  // Newest first, whatever order the rows arrived in.
  // Posted only, as Activity shows by default: one scheduled for later is not
  // among the newest (the review of the whole revamp).
  const recent = [...visibleRows(transactions, scopeMemberId)].filter((t) => isPosted(t, now)).sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0)).slice(0, RECENT_COUNT);

  const story = isEmpty ? { before: 'Welcome. Let’s start with what you have', figure: null, after: '', tone: null } : homeStory({ month: byDay, unread: txUnread.length > 0, now, money });
  // The Data chip's checks are about the records and accounts themselves.
  const qualityRead = neverLoaded({ errors, loaded }, ['transactions', 'accounts']).length === 0;

  function showToast(message, undo) {
    setToast({ message, undo });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }

  // A quick action worked only if it changed the one record: a failed
  // write, or a record deleted elsewhere, used to be told it had worked,
  // with an undo for a change never made (outside review, E-11).
  async function changeRecord(tx, change) {
    const { data: rows, error } = await supabase.from('transactions').update(change).eq('id', tx.id).select('id');
    return !error && (rows?.length ?? 0) === 1;
  }

  async function quickAction(tx, change, { done, failed }) {
    const name = `"${tx.merchant ?? 'transaction'}"`;
    const before = Object.fromEntries(Object.keys(change).map((k) => [k, tx[k]]));
    const ok = await changeRecord(tx, change);
    await reload();
    if (!ok) {
      showToast(`Couldn't ${failed(name)}: it may have changed or been deleted elsewhere. Nothing was changed.`, null);
      return;
    }
    showToast(done(name), async () => {
      const undone = await changeRecord(tx, before);
      await reload();
      if (!undone) showToast(`Couldn't undo that: ${name} may have changed elsewhere.`, null);
    });
  }

  const markReviewed = (tx) => quickAction(tx, { needs_review: false }, { done: (name) => `Marked ${name} reviewed`, failed: (name) => `mark ${name} reviewed` });
  const categorise = (tx, categoryId) => quickAction(tx, { category_id: categoryId, needs_review: false }, { done: (name) => `Categorised ${name}`, failed: (name) => `categorise ${name}` });
  // "Mark paid" opens the transaction editor filled from the bill, as
  // Recurring's does (lib/transactionForm.js).
  // Dated the day it was due, so the payment settles it (fresh review of the
  // cockpit).
  const markPaid = (recurringId, dueOn) => {
    const bill = recurring.find((r) => r.id === recurringId);
    if (!bill) return;
    // A bill that moves money between the household's accounts is paid as a transfer.
    if (bill.transfer_to_account_id) setEditing({ transferInitial: billTransferInitial(bill, accounts, dueOn ?? today) });
    else setEditing({ initial: billPaymentInitial(bill, accounts, dueOn ?? today) });
  };

  const reloadAll = async () => {
    await Promise.all([reloadHousehold(), reload(), planning.reload()]);
  };

  if (loading) {
    return <div className="ov-skel" aria-busy="true" />;
  }

  return (
    <div className="ov hm">
      <LoadFailure errors={{ ...errors, ...planning.errors, ...(householdError ? { household: householdError } : {}) }} loadedAt={loadedAt} onRetry={reloadAll} />
      <Freshness
        title={
          <>
            {story.before}
            {story.figure && <span className={story.tone ? `ds-${story.tone}` : undefined}>{story.figure}</span>}
            {story.after}
          </>
        }
        kicker={<span>{now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
        tools={
          <button type="button" className="ds-btn ds-btn-primary" onClick={() => setEditing('new')}>
            + Transaction
          </button>
        }
        loadedAt={loadedAt}
        refreshing={refreshing}
        onRefresh={reloadAll}
      />

      {isEmpty ? (
        <OverviewEmpty navigate={navigate} onAddTransaction={() => setEditing('new')} />
      ) : (
        <div className="hm-grid">
          <HomeNeeds
            // Missing balances are asked for once, on net worth itself.
            rows={unconfirmed.length > 0 && netWorthTrustworthy ? todo.filter((r) => r.id !== 'balances') : todo}
            money={money}
            categories={categories}
            categorise={categorise}
            markReviewed={markReviewed}
            onMarkPaid={markPaid}
            onBalances={() => setBalancesOpen(true)}
            unread={todoUnread}
            checking={planning.loading}
          />
          <NetWorthHero
            scope={scope}
            me={me}
            members={members}
            trustworthy={netWorthTrustworthy}
            money={money}
            nw={nw}
            accounts={accounts}
            holdings={holdings}
            scopeMemberId={scopeMemberId}
            missing={unconfirmed.length}
            points={netWorthPoints}
            link="/wealth"
            onBalances={() => setBalancesOpen(true)}
          />
          <HomeMonth p={p} money={money} now={now} expected={expected} budget={budget} outlook={outlook} carry={carry} onCarried={reload} household={scope === 'both'} unread={txUnread} />
          <HomeSpending month={byDay} money={money} now={now} unread={txUnread} />
          <HomeCash
            items={next30}
            ahead={ahead}
            missingCash={missingCash}
            money={money}
            now={now}
            household={scope !== 'both'}
            hasRecurring={recurring.length > 0}
            unread={recurringUnread}
          />
          <HomeRecent recent={recent} money={money} categories={categories} accounts={accounts} scopeMemberId={scopeMemberId} onOpen={(tx) => setEditing(tx)} unread={txUnread} />
          <OverviewFlow period={period} onPeriod={setPeriod} periods={PERIODS} columns={columns} money={money} now={now} unread={txUnread} />
          {planning.loading ? <div className="ov-skel ov-skel-plan hm-plan" aria-busy="true" /> : <OverviewPlan f={plan} scope={scope} unread={neverLoaded(sources, ['household'])} onRetry={reloadAll} />}
          {qualityRead && (
            <div className="hm-quality">
              <QualityChip issues={qualityIssues} open={qualityOpen} onToggle={() => setQualityOpen((v) => !v)} />
              {qualityOpen && <QualityPanel qualityOk={qualityOk} quality={quality} accounts={accounts} />}
            </div>
          )}
        </div>
      )}

      {balancesOpen && (
        <BalancesSheet
          accounts={accounts}
          members={members}
          onClose={() => setBalancesOpen(false)}
          onSaved={async (n) => {
            if (n > 0) showToast(`Saved ${n} balance${n === 1 ? '' : 's'}`, null);
            await reload();
          }}
        />
      )}

      {editing && (
        <RecordEditor
          editing={editing}
          setEditing={setEditing}
          household={household}
          accounts={accounts}
          categories={categories}
          members={members}
          transactions={transactions}
          links={data.transactionLinks ?? []}
          categoryRules={data.categoryRules ?? []}
          fxHistory={data.fxRateHistory}
          onSaved={async ({ notice } = {}) => {
            // The editor's own word on the save ("Saved, and remembered…"),
            // as Activity shows it (fresh review of the cockpit).
            if (notice?.text) showToast(notice.text, null);
            await reload();
          }}
        />
      )}

      {toast && (
        <div className="ov-toast" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
