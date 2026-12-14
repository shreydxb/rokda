import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { neverLoaded } from '../../lib/loadState';
import GoalEditor from './GoalEditor';

// A goal opened through the address, `?goal={id}` (the revamp, phase 6b;
// design/prototype open-goal), from Goals & debts' tables, Plan's "Goals on
// the timeline" or To do's Open goal. It opens on its details, with its
// contributions and linked accounts a tab away (`&view=contributions` or
// `links`); `?goal=new` adds one. Drawn over whichever Planning tab is open,
// as Wealth draws an account or a holding.

const NONE = [];
const VIEWS = ['contributions', 'links'];

export default function GoalDrawer({ household, members = NONE, accounts = NONE, holdings = NONE, data }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = params.get('goal');
  const goals = data?.goals ?? NONE;
  const current = id && id !== 'new' ? (goals.find((g) => g.id === id) ?? null) : null;
  // The goal this address opened. Deleted elsewhere while open, it stays
  // drawn with what was typed and says so, as a holding does (SHR-387).
  const [opened, setOpened] = useState(null);
  if (current && opened?.id !== current.id) setOpened(current);
  else if (!current && opened && opened.id !== id) setOpened(null);
  const gone = !!id && id !== 'new' && !current && opened?.id === id;
  // A goal the household doesn't have, and that wasn't open here, opens
  // nothing, so it doesn't stay in the address either. Only once the goals
  // were read.
  const unknown = !!id && id !== 'new' && !current && !gone && neverLoaded(data, ['goals']).length === 0;
  // The goal this drawer is closing on. A save or a delete closes at once
  // and only then has the page read its data again, so Save and Delete
  // aren't live for that second (as the holding drawer does, the fresh
  // review of 5b). Nothing is drawn while the address catches up.
  const [closedFor, setClosedFor] = useState(null);
  if (closedFor && closedFor !== id) setClosedFor(null);
  // A close already made. A save finishing after the drawer was closed some
  // other way called close again from its own render, and went back a
  // second page (the fresh review of 6b); the ref is read at call time.
  // Cleared only when a drawer is newly opened, so a late call from the
  // one just closed still finds it.
  const closing = useRef(null);
  const shown = useRef(null);
  useEffect(() => {
    if (id && shown.current !== id) closing.current = null;
    shown.current = id;
  }, [id]);
  useEffect(() => {
    if (!unknown) return;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete('goal');
        p.delete('view');
        return p;
      },
      { replace: true },
    );
  }, [unknown, setParams]);
  if (!id || closedFor === id) return null;
  if (id !== 'new' && !current && !gone) return null;
  const goal = current ?? (gone ? opened : null);

  const view = params.get('view');
  const tab = VIEWS.includes(view) ? view : 'details';
  const setTab = (next) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'details') p.delete('view');
        else p.set('view', next);
        return p;
      },
      { replace: true, state: location.state },
    );
  // Closing leaves the page as it was under the drawer. Opened from the page
  // (`state.drawer`), it was a step forward, so closing goes back; opened
  // from a link or a reload, the address is replaced.
  const close = () => {
    if (closedFor === id || closing.current === id) return;
    closing.current = id;
    setClosedFor(id);
    if (location.state?.drawer) {
      navigate(-1);
      return;
    }
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete('goal');
        p.delete('view');
        return p;
      },
      { replace: true },
    );
  };

  return (
    <GoalEditor
      key={id}
      goal={goal}
      gone={gone}
      contributions={goal ? (data.goalContributions ?? NONE).filter((c) => c.goal_id === goal.id) : NONE}
      allocations={goal ? (data.goalAllocations ?? NONE).filter((a) => a.goal_id === goal.id) : NONE}
      accounts={accounts}
      holdings={holdings}
      householdId={household?.id}
      members={members}
      tab={tab}
      onTab={setTab}
      onClose={close}
      onSaved={async () => {
        close();
        await data.reload();
      }}
      onChanged={data.reload}
    />
  );
}
