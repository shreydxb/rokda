import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { INBOX_COUNT_EVENT } from '../shell/useInboxCount';
import { useTab } from '../lib/useTab';
import { activityHref, monthRange, sharedMonth } from '../lib/activityLink';
import { useHousehold } from '../lib/useHousehold';
import { useOverviewData } from './useOverviewData';
// The Money tabs' shared styles first, so each tab's own stylesheet, which
// its screen imports, comes after them as it did inside this one.
import './Money.css';
import Activity from './money/Activity';
import Recurring from './money/Recurring';
import Spending from './money/Spending';
import Budget from './money/Budget';
import CashFlow from './money/CashFlow';
import MonthEnd from './money/MonthEnd';
import LoadFailure from './LoadFailure';
import Freshness from './Freshness';
import BackToReview from './BackToReview';
import AedNote from './AedNote';
import TabRow from './TabRow';
import { ToolsSlot } from './PageTools';

const TABS = [
  { id: 'activity', label: 'Activity' },
  { id: 'spending', label: 'Spending' },
  { id: 'budget', label: 'Budget' },
  { id: 'cashflow', label: 'Cash flow' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'monthend', label: 'Month end' },
];

export default function Money() {
  const navigate = useNavigate();
  // The tab and Activity's filters are in the address (lib/useTab.js,
  // lib/activityLink.js), so a link from Overview or Budget opens the tab
  // and the records it means, and Back returns to where it came from.
  // Month end took Review's place (the revamp, phase 4d), so an old link to
  // the review opens it.
  const [tab, setTab] = useTab(TABS, TABS[0].id, { review: 'monthend' }, (params) => {
    const month = sharedMonth(params);
    return month ? [['month', month]] : [];
  });
  // Insights, and Activity's Calendar and Merchants, are Spending now, so an
  // old link or bookmark to any of them opens it, for its month.
  const [params, setParams] = useSearchParams();
  const retiredView = params.get('tab') === 'insights' || ['calendar', 'merchants'].includes(params.get('view'));
  // The Inbox is its own page (the revamp, phase 4c), so its old tab opens it.
  const retiredInbox = params.get('tab') === 'inbox';
  useEffect(() => {
    if (retiredInbox) navigate('/inbox', { replace: true });
  }, [retiredInbox, navigate]);
  useEffect(() => {
    if (!retiredView) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams({ tab: 'spending' });
        const month = sharedMonth(prev);
        if (month) next.set('month', month);
        return next;
      },
      { replace: true },
    );
  }, [retiredView, setParams]);
  const { household, members, me, loading: householdLoading, error: householdError, reload: reloadHousehold } = useHousehold();
  const data = useOverviewData(household?.id);
  const loading = householdLoading || data.loading;
  const pendingIntake = data.intake?.filter((i) => i.status === 'pending').length ?? 0;
  // The sidebar shows the same count (the revamp, review N1). Say it after
  // every read here, so an approval moves it at once and the sidebar settles
  // on this figure rather than an older one of its own. Not while loading,
  // nor after a failed read, when the count here is not known.
  const intakeKnown = !data.loading && !data.errors?.intake;
  const readAt = data.loadedAt?.getTime?.() ?? null;
  useEffect(() => {
    if (intakeKnown) window.dispatchEvent(new CustomEvent(INBOX_COUNT_EVENT, { detail: pendingIntake }));
  }, [intakeKnown, pendingIntake, readAt]);
  // Refresh and Try again read everything the tabs show.
  const reloadAll = async () => {
    await Promise.all([reloadHousehold(), data.reload()]);
  };

  // The header's slot for the open tab's own controls (screens/PageTools.jsx).
  const [toolsNode, setToolsNode] = useState(null);

  return (
    <div className="mn">
      <Freshness title="Money" tools={<span className="mn-tools" ref={setToolsNode} />} loadedAt={data.loadedAt} refreshing={data.refreshing} onRefresh={reloadAll} />
      <ToolsSlot node={toolsNode}>
      <AedNote household={household} />
      <LoadFailure
        errors={{ ...data.errors, ...(householdError ? { household: householdError } : {}) }}
        loadedAt={data.loadedAt}
        onRetry={reloadAll}
      />
      <BackToReview />
      <TabRow
        tabs={TABS}
        active={tab}
        onChange={setTab}
      />

      {tab === 'activity' && (
        <Activity
          household={household}
          members={members}
          me={me}
          data={data}
          loading={loading}
        />
      )}
      {tab === 'spending' && <Spending household={household} members={members} me={me} data={data} loading={loading} />}
      {tab === 'recurring' && <Recurring household={household} members={members} me={me} data={data} loading={loading} />}
      {tab === 'budget' && (
        <Budget
          household={household}
          members={members}
          me={me}
          data={data}
          loading={loading}
          onOpenRecords={({ categoryId, year, month }) => navigate(activityHref({ categoryId, ...monthRange(year, month) }))}
        />
      )}
      {tab === 'cashflow' && <CashFlow household={household} members={members} me={me} data={data} loading={loading} />}
      {tab === 'monthend' && <MonthEnd household={household} members={members} me={me} data={data} loading={loading} />}
      </ToolsSlot>
    </div>
  );
}
