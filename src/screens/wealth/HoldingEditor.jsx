import { useEffect, useId, useRef, useState } from 'react';
import { useCloseGuard } from '../../lib/useCloseGuard';
import { useBackGuard } from '../../lib/useBackGuard';
import DiscardPrompt from '../DiscardPrompt';
import { supabase } from '../../lib/supabaseClient';
import { ASSET_CLASS_LABELS, paysDividends } from '../../lib/holdings';
import { Drawer, EmptyState } from '../../design-system/kit';
import { daysSincePriced, historyPointFor, isPendingValuation, todayISODate, valuationChanged } from '../../lib/valuation';
import { formValuation, holdingProblems, holdingSave, initialForm, isAutoValued } from '../../lib/holdingForm';
import { hasBuysOrSales } from '../../lib/trades';
import HoldingTrades from './HoldingTrades';
import HoldingDividends from './HoldingDividends';
import HoldingFields from './HoldingFields';
import '../money/TransactionEditor.css';

const NO_TRADES = [];

// A saved holding's three tabs (the revamp, phase 5b; design/prototype
// openHolding). A new one is only its details.
const TABS = [
  { id: 'details', label: 'Details' },
  { id: 'trades', label: 'Trades' },
  { id: 'dividends', label: 'Dividends' },
];

export default function HoldingEditor({
  holding: holdingAsOpened,
  // Deleted elsewhere since it was opened: the draft stays, and says so.
  gone = false,
  householdId,
  members,
  trades = NO_TRADES,
  tradesFailed = false,
  dividends = NO_TRADES,
  specialParts = NO_TRADES,
  dividendEvents = NO_TRADES,
  // A dividend to open the add form on, and what to call when it is left.
  addDividend = null,
  onAddLeft,
  dividendsFailed = false,
  accounts = NO_TRADES,
  onClose,
  onSaved,
  onStale,
  onTradesChanged,
  // The tab shown, when the address keeps it (HoldingDrawer.jsx); otherwise
  // the editor keeps its own.
  tab: tabProp,
  onTab,
  focusTab = false,
}) {
  // The editor works from the holding as it was when opened. The screen
  // re-reads its data every few minutes and after a refused save, and the row
  // it hands over then may be newer (a trade from Telegram, a price): taking
  // it would move figures under someone's edits, and judge a plain rename a
  // new valuation. A save from an older version is refused by the database,
  // and a trade made here opens the editor afresh (Investments).
  const [holding] = useState(holdingAsOpened);
  const formId = useId();
  const lockId = useId();
  // One editor behind the three tabs, each kept drawn and only the chosen one
  // shown: a look at the trades doesn't cost what was typed in the details,
  // nor a trade half typed a look at the details.
  const [ownTab, setOwnTab] = useState('details');
  const tab = holding ? (tabProp ?? ownTab) : 'details';
  const pickTab = onTab ?? setOwnTab;
  const [form, setForm] = useState(() => initialForm(holding));
  // A valuation is only as of a date someone states. Editing a name must not
  // silently certify the stored price as current (QA-04).
  const [asOf, setAsOf] = useState(() => todayISODate());
  const [dirty, setDirty] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Explicit reconfirmation of an unchanged valuation (SHR-245): distinct from
  // an ordinary numeric edit, so it must be a deliberate, separate act.
  const [confirmUnchanged, setConfirmUnchanged] = useState(false);
  // Once the holdings insert for a brand-new holding succeeds, its id is kept
  // here so a retry (e.g. after the history write fails) reuses it instead of
  // inserting a second row (SHR-246: a stable id makes the retry idempotent).
  const [createdId, setCreatedId] = useState(null);
  // A trade being recorded or fixed has its own way back and its own save.
  const [tradeFormOpen, setTradeFormOpen] = useState(false);
  // So has a dividend being recorded, fixed or added (SHR-366).
  const [dividendFormOpen, setDividendFormOpen] = useState(!!addDividend);
  const subFormOpen = tradeFormOpen || dividendFormOpen;
  // A trade's or a dividend's save, delete or answer got no answer back, so it
  // may have gone through: closing the drawer reloads, as the form's own Back
  // does, and an answer lost once it has closed reloads then (SHR-476,
  // SHR-485). The browser's Back takes the editor away without asking when
  // nothing is typed, so leaving is noticed when it goes, whichever way.
  const mayHaveSaved = useRef(false);
  const left = useRef(false);
  const staleRef = useRef(onStale);
  useEffect(() => {
    staleRef.current = onStale;
  }, [onStale]);
  useEffect(() => {
    left.current = false;
    return () => {
      if (!left.current && mayHaveSaved.current) staleRef.current?.();
      left.current = true;
    };
  }, []);
  const unclearSave = () => {
    mayHaveSaved.current = true;
    if (left.current) staleRef.current?.();
  };
  // Saved: the data is read again, and this editor opened afresh on it. Left
  // meanwhile, another may be open with something typed in it, so only the
  // data is read (SHR-486).
  const changed = async () => {
    mayHaveSaved.current = false;
    await staleRef.current?.();
    if (!left.current) onTradesChanged?.();
  };
  // A trade or a dividend being typed is as much unsaved work as an edited
  // field.
  // The kit's drawer answers Escape on itself (lib/useCloseGuard.js).
  // Back asks before it takes unsaved work away, as Cancel and Escape do;
  // every way out on purpose takes the guard away first (lib/useBackGuard.js).
  const { release } = useBackGuard({ dirty: dirty || subFormOpen, onBack: () => requestClose() });
  const leaveNow = () => {
    left.current = true;
    return release(mayHaveSaved.current ? onSaved : onClose);
  };
  // The holding itself was saved or deleted: the drawer closes, unless it was
  // left meanwhile, when closing would take away the one open by then (SHR-486).
  const finished = () => {
    if (left.current) return staleRef.current?.();
    left.current = true;
    return release(onSaved);
  };
  const { confirmingClose, requestClose, keepEditing, escapeKey } = useCloseGuard({ dirty: dirty || subFormOpen, onClose: leaveNow, listen: false });
  // Another tab keeps what was typed (every tab stays drawn), but a Delete
  // armed on Details is disarmed: coming back, one press shouldn't delete
  // (SHR-387).
  const chooseTab = (next) => {
    setConfirmingDelete(false);
    release(() => pickTab(next), { leaving: false });
  };

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  // What is wrong with the form, and whether the feed values it
  // (lib/holdingForm.js).
  const problems = holdingProblems(form);
  const problem = problems.name || problems.symbol || problems.rate || problems.fee;
  const dividendFields = paysDividends(form.asset_class);
  const autoValued = isAutoValued(form);

  // An auto-valued holding whose value field is blank because it is disabled
  // and nothing has priced it yet. `Number('') || 0` turned that into a
  // confirmed zero: stamped priced_at, wrote a zero history point, and showed
  // a 100% loss against any cost basis until the first refresh landed -- or
  // permanently, if that refresh failed (QA #6). The stored 0 stays (the
  // column is not null), but nothing is allowed to treat it as a measurement.
  const pendingValuation = isPendingValuation({ holding, valueField: form.value_aed, autoValued });

  // Whether this edit touches the numbers at all — drives both the copy above
  // and whether priced_at moves on save.
  const repricing = !holding || valuationChanged(holding, formValuation(form));
  // Once a holding has its opening entry, its units and average price come
  // only from its trades (SHR-367).
  const traded = (holding?.trades_version ?? 0) > 0;
  // The database refuses to delete a holding with buys or sales (their money
  // moved through a fund); saying so beats offering a button that fails.
  // Trades that never loaded can't show whether there are any, so a traded
  // holding then offers no Delete either.
  const buysOrSales = holding && hasBuysOrSales(trades, holding.id);
  // Nor one with received or presumed dividends: they are tax records, and
  // received ones moved money (round 2 of the outside review). Dividends that
  // never loaded can't show whether there are any, so no Delete then either.
  const receivedDividends = holding && dividends.some((d) => d.holding_id === holding.id && (d.status === 'received' || d.status === 'presumed'));
  // Its trades and dividends are in its currency, so the database refuses to
  // change it once there are any (SHR-420). Dividends that never loaded
  // can't show whether there are any, so the currency is held then too.
  const currencyFixed =
    traded || (!!holding && dividends.some((d) => d.holding_id === holding.id))
      ? 'Fixed: this holding’s trades and dividends are recorded in it.'
      : holding && dividendsFailed
        ? 'Can’t be changed until this holding’s dividends load.'
        : null;
  const deletable = holding && !gone && !(traded && tradesFailed) && !buysOrSales && !dividendsFailed && !receivedDividends;
  // A holding deleted elsewhere is only shown, to copy from: a save, a
  // trade or a dividend would act on nothing (the fresh review of PR 5).
  const goneReason = gone ? 'This holding was deleted elsewhere.' : null;
  const daysOld = holding ? daysSincePriced(holding) : null;
  const lastValuedLabel =
    daysOld === null ? 'No valuation confirmed yet.' : `Unchanged numbers keep the existing valuation date (${daysOld}d ago).`;

  async function handleSave(e) {
    e.preventDefault();
    if (gone) return;
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError('');

    // The row, its figures, and whether a dated history point goes with them
    // (lib/holdingForm.js).
    const { payload, valuation, writesHistory } = holdingSave(form, { holding, householdId, asOf, confirmUnchanged });

    // A brand-new holding's id is generated and recorded BEFORE the first
    // write is dispatched — not read back from a successful response — so a
    // retry can recover regardless of what actually happened to that first
    // attempt. That's the part a plain update-on-retry got wrong (SHR-246,
    // 81a6bb3 recheck): if the first attempt's insert failed before it ever
    // committed, no row exists yet, and an update matches zero rows without
    // raising an error — every retry after that stayed on update forever,
    // never actually creating the holding. Upserting on the known id instead
    // handles both outcomes of that first attempt with the same call: if it
    // never committed, this inserts; if it committed but the response was
    // lost, this updates in place. Either way, retrying never risks a second
    // row, and never silently no-ops on a row that was never written.
    let holdingId = holding?.id ?? createdId;
    if (holding) {
      // Saved only if no trade or go-live moved the holding since the editor
      // opened: otherwise this save would put back what that trade changed.
      const { data: saved, error: saveError } = await supabase
        .from('holdings')
        .update(payload)
        .eq('id', holding.id)
        .eq('trades_version', holding.trades_version ?? 0)
        .select('id');
      if (saveError) {
        setSaving(false);
        setError(saveError.message);
        return;
      }
      if (!saved?.length) {
        setSaving(false);
        setError('This holding changed or was removed after you opened it, so nothing was saved. Close it and open it again to see the latest.');
        // The screen opened this editor with the row it had loaded. Reading
        // its data afresh now is what makes opening it again show the change.
        await onStale?.();
        return;
      }
    } else {
      if (!holdingId) {
        holdingId = crypto.randomUUID();
        setCreatedId(holdingId);
      }
      const { error: saveError } = await supabase.from('holdings').upsert({ id: holdingId, ...payload }, { onConflict: 'id' });
      if (saveError) {
        setSaving(false);
        setError(saveError.message);
        return;
      }
    }

    // A confirmed valuation is also a dated history point. Upserting on
    // (holding_id, as_of) makes confirming the same day twice idempotent
    // rather than duplicating the point (QA-05).
    if (writesHistory && holdingId) {
      const point = historyPointFor(holdingId, asOf, valuation.value_aed);
      const { error: historyError } = await supabase
        .from('holding_value_history')
        .upsert(point, { onConflict: 'holding_id,as_of' });
      if (historyError) {
        setSaving(false);
        setError(`Saved the holding, but its valuation history point failed: ${historyError.message}`);
        return;
      }
    }

    setSaving(false);
    await finished();
  }

  async function handleDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setSaving(true);
    const { error: delError } = await supabase.from('holdings').delete().eq('id', holding.id);
    setSaving(false);
    if (delError) {
      setError(delError.message);
      return;
    }
    await finished();
  }

  const discard = (
    <DiscardPrompt question={tradeFormOpen ? 'Discard this trade?' : dividendFormOpen ? 'Discard this dividend?' : 'Discard changes?'} onDiscard={leaveNow} onKeepEditing={keepEditing} />
  );
  // The details' own actions: Delete, Cancel and Save. While a trade or a
  // dividend is being typed its form has its own way back and its own save,
  // so the holding's fields are locked and there is no Save of their own.
  const detailsFooter = (
    <div className="te-actions" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0, width: '100%' }}>
      {!subFormOpen && deletable && (
        <button type="button" className="om-btn te-delete" onClick={handleDelete} disabled={saving}>
          {confirmingDelete ? 'Confirm delete?' : 'Delete'}
        </button>
      )}
      {!subFormOpen && holding && !gone && !(traded && tradesFailed) && buysOrSales && (
        <span className="ov-muted" style={{ fontSize: 11.5, maxWidth: 260 }}>
          A holding with buys or sales can&rsquo;t be deleted. Delete its trades first, or keep it: sold to zero, it moves to Sold.
        </span>
      )}
      {!subFormOpen && holding && !gone && !buysOrSales && receivedDividends && (
        <span className="ov-muted" style={{ fontSize: 11.5, maxWidth: 260 }}>
          A holding with received dividends can&rsquo;t be deleted: they are tax records. Keep it: sold to zero, it moves to Sold.
        </span>
      )}
      <div className="te-actions-right">
        {confirmingClose ? (
          discard
        ) : (
          <>
            <button type="button" className="om-btn" onClick={requestClose}>
              Cancel
            </button>
            {!gone && !subFormOpen && (
              <button type="submit" form={formId} className="om-btn ov-btn-primary" disabled={saving}>
                {saving ? 'Saving…' : holding ? 'Save changes' : 'Add holding'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
  // Trades and Dividends save in their own forms; here there is only the way
  // out, asking first when something is unsaved.
  const closeFooter = (
    <div className="te-actions" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0, width: '100%' }}>
      <div className="te-actions-right">
        {confirmingClose ? (
          discard
        ) : (
          <button type="button" className="om-btn" onClick={requestClose}>
            Close
          </button>
        )}
      </div>
    </div>
  );
  const disabledFor = (other) => goneReason ?? (dirty ? 'Save or discard your changes to the holding first.' : other);

  return (
    <Drawer
      kicker={holding ? `Holding · ${ASSET_CLASS_LABELS[holding.asset_class] ?? 'Other'}` : 'New holding'}
      title={holding ? holding.name : 'Add a holding'}
      dirty={dirty}
      tabs={holding ? TABS : undefined}
      tab={holding ? tab : undefined}
      onTab={chooseTab}
      wide
      focusTab={focusTab}
      onClose={requestClose}
      onEscape={escapeKey}
      footer={tab === 'details' ? detailsFooter : closeFooter}
    >
      {gone && (
        <p className="ov-warn" role="alert" style={{ marginTop: 0, fontSize: 12.5 }}>
          This holding was deleted elsewhere. Copy what you need from your draft, then close.
        </p>
      )}
      <div hidden={tab !== 'details'}>
        {/* With the trade or dividend on its own tab, the locked details say
            why, and where to finish it (the fresh review of 5b). */}
        {subFormOpen && (
          <p className="ov-muted he-locked" id={lockId}>
            {tradeFormOpen ? 'Finish the trade first: its form is open on Trades.' : 'Finish the dividend first: its form is open on Dividends.'}
          </p>
        )}
        <form className="te-form" id={formId} onSubmit={handleSave}>
          {/* The holding's own fields lock while a trade is recorded or fixed:
              saving the trade reloads the holding, and an edit made meanwhile
              would be lost. */}
          <HoldingFields
            form={form}
            set={set}
            holding={holding}
            members={members}
            problems={problems}
            traded={traded}
            currencyFixed={currencyFixed}
            autoValued={autoValued}
            pendingValuation={pendingValuation}
            repricing={repricing}
            dividendFields={dividendFields}
            lastValuedLabel={lastValuedLabel}
            asOf={asOf}
            setAsOf={setAsOf}
            confirmUnchanged={confirmUnchanged}
            setConfirmUnchanged={setConfirmUnchanged}
            setDirty={setDirty}
            subFormOpen={subFormOpen}
            lockedBy={subFormOpen ? lockId : undefined}
          />
        </form>
        {/* The details' own save and delete: their error stays with them
            rather than showing on every tab (SHR-387). */}
        {error && (
          <p className="ov-warn" role="alert" style={{ fontSize: 12.5 }}>
            {error}
          </p>
        )}
      </div>
      {holding && (
        <>
          {/* `hidden` sits on a plain wrapper: the form's own display rule
              would outrank it on the same element. */}
          <div hidden={tab !== 'trades'}>
            <div className="te-form">
              {traded ? (
                <HoldingTrades
                  holding={holding}
                  trades={trades}
                  failed={tradesFailed}
                  accounts={accounts}
                  disabledReason={disabledFor(dividendFormOpen ? 'Finish the dividend first.' : null)}
                  onChanged={changed}
                  onFormOpen={setTradeFormOpen}
                  onUnsure={unclearSave}
                />
              ) : (
                <EmptyState title="No trade history yet" body="Its units and average price are kept in its details until its history starts with an opening entry." />
              )}
            </div>
          </div>
          {/* A share the dividend feeds cover. A dividend saved reloads the
              screen as a trade does. */}
          <div hidden={tab !== 'dividends'}>
            <div className="te-form">
              {paysDividends(holding.asset_class) ? (
                <HoldingDividends
                  holding={holding}
                  dividends={dividends}
                  specialParts={specialParts}
                  events={dividendEvents}
                  adding={addDividend}
                  onAddLeft={onAddLeft}
                  failed={dividendsFailed}
                  accounts={accounts}
                  disabledReason={disabledFor(tradeFormOpen ? 'Finish the trade first.' : null)}
                  onChanged={changed}
                  onFormOpen={setDividendFormOpen}
                  onUnsure={unclearSave}
                />
              ) : (
                <EmptyState title="No dividends" body="Dividends are followed on shares listed in the US, abroad or in India." />
              )}
            </div>
          </div>
        </>
      )}
    </Drawer>
  );
}
