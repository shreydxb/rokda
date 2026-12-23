import { useEffect, useState } from 'react';
import { useDrawerFocus } from '../../lib/useDrawerFocus';
import { supabase } from '../../lib/supabaseClient';
import { accountOptionLabel, selectableAccounts } from '../../lib/accounts';
import { householdToday } from '../../lib/day';
import { transferEdits } from '../../lib/editHistory';
import { ENTRY_TYPES } from '../../lib/entryTypes';
import { formatMoney } from '../../lib/money';
import { PPF_YEAR_LIMIT, financialYear, isPpf, ppfYearDeposits } from '../../lib/ppf';
import { foreignOf } from '../../lib/transactionForm';
import EditHistory from './EditHistory';
import './TransactionEditor.css';
import OwnerPicker from '../OwnerPicker';

// Money moved between two of the household's own accounts (docs/decisions.md,
// "Transfers are neither income nor spending"; SHR-234): paying the card from
// the current account, or putting money into savings. It is two records, one
// out and one in, for the same amount, and it is neither income nor spending.
//
// Every write goes through a database function that writes both sides and
// their link together, so a transfer is never left half there:
// record_transfer, update_transfer, unlink_transfer and delete_transfer.
// Amounts are AED, as every record's is. Between two rupee accounts (a bank
// account in India paying into a PPF, say) the amount is entered in rupees:
// both sides keep the rupees, and the AED figure is at today's rate.
// `initial` fills a new one in (a bill that moves money, marked paid).
export default function TransferEditor({ transfer, household = null, householdId, accounts, members, transactions = [], initial = null, onClose, onSaved, onSwitchType }) {
  const drawerRef = useDrawerFocus();
  // `transfer` is { link, out, in } for an existing one, null for a new one.
  const existing = !!transfer;
  const selectable = selectableAccounts(accounts, transfer?.out?.account_id ?? null).filter((a) => existing || !a.archived_at);
  const [form, setForm] = useState(() =>
    existing
      ? {
          from: transfer.out.account_id,
          to: transfer.in.account_id,
          // One recorded in rupees opens in rupees.
          amount: String(Math.abs(Number(recordedInRupees(transfer) && household?.inr_per_aed ? transfer.in.native_amount : transfer.in.amount))),
          occurred_at: transfer.out.occurred_at,
          note: transfer.out.note ?? '',
          owner: transfer.out.is_shared ? 'shared' : (transfer.out.owner_member_id ?? 'shared'),
        }
      : { from: selectable[0]?.id ?? '', to: selectable[1]?.id ?? '', amount: '', occurred_at: householdToday(), note: '', owner: 'shared', ...(initial ?? {}) },
  );
  const accountOf = (id) => accounts.find((a) => a.id === id);
  const inrPerAed = Number(household?.inr_per_aed) || null;
  // Rupees between two rupee accounts, once there is a rate to turn them into
  // AED. An existing transfer keeps the currency it was recorded in: one in
  // AED between rupee accounts (from before transfers kept rupees) stays in
  // AED, as the database refuses rupees on it (SHR-417).
  const rupees = inrPerAed != null && (existing ? recordedInRupees(transfer) : accountOf(form.from)?.currency === 'INR' && accountOf(form.to)?.currency === 'INR');
  // A new transfer is named when the form opens, so a save sent again after
  // its answer was lost finds the first pair rather than recording a second
  // (record_transfer's p_transfer_id; SHR-431).
  const [newId] = useState(() => (existing ? null : crypto.randomUUID()));
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(null); // null | 'close' | 'delete' | 'unlink'
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, confirming]);

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  function requestClose() {
    if (dirty && confirming !== 'close') {
      setConfirming('close');
      return;
    }
    onClose();
  }

  const typed = Number(form.amount);
  // The AED figure each side records.
  // An edit that leaves the rupees alone keeps the AED it was recorded at.
  const sameRupees = existing && transfer.in.native_amount != null && Math.abs(Number(transfer.in.native_amount)) === typed;
  const amount = rupees ? (sameRupees ? Math.abs(Number(transfer.in.amount)) : Math.round((typed / inrPerAed) * 100) / 100) : typed;
  // Rupees left alone aren't sent, so each side keeps its own: two records
  // joined as a transfer can hold different ones (SHR-447).
  const native = rupees && !sameRupees ? { p_native_amount: typed } : {};
  const keeps = (t) => `${accountOf(t.account_id)?.name ?? 'Unknown account'} keeps its ${t.currency} ${formatMoney(t.native_amount, { decimals: Number.isInteger(Number(t.native_amount)) ? 0 : 2 })}`;
  // Edited in AED, a side in another currency keeps its own amount.
  const kept = (existing && !rupees ? [transfer.out, transfer.in].filter(foreignOf) : []).map(keeps).join(' and ');
  // The amount shown is the money-in side's; the other can hold its own.
  const uneven = rupees && sameRupees && Math.abs(Number(transfer.out.native_amount)) !== typed;
  // A PPF takes no more than a lakh and a half in a financial year; the bank
  // refuses the rest, so the transfer is not refused here, only warned of.
  const ppfTo = isPpf(accountOf(form.to)) ? accountOf(form.to) : null;
  const yearSoFar = ppfTo && form.occurred_at ? ppfYearDeposits(transactions, ppfTo.id, form.occurred_at, inrPerAed, transfer?.in?.id ?? null) : 0;
  // Edited in AED, a money-in side in rupees still counts at its own.
  const inRupees = !rupees && transfer?.in?.currency === 'INR' && transfer.in.native_amount != null;
  const typedRupees = rupees ? typed : inRupees ? Number(transfer.in.native_amount) : typed * (inrPerAed ?? 0);
  const overLimit = ppfTo && typed > 0 && yearSoFar + typedRupees > PPF_YEAR_LIMIT;
  const problem =
    form.amount.trim() === '' || !(typed > 0)
      ? 'Enter an amount greater than zero.'
      : !form.from || !form.to
        ? 'Choose both accounts.'
        : form.from === form.to
          ? 'Choose two different accounts.'
          : '';

  // Each call writes or changes both sides at once; an error from the
  // database names what it refused.
  async function run(call) {
    setSaving(true);
    setError('');
    const { error: callError } = await call;
    setSaving(false);
    if (callError) {
      setError(callError.message);
      return false;
    }
    await onSaved();
    return true;
  }

  async function handleSave(e) {
    e.preventDefault();
    if (problem) {
      setError(problem);
      return;
    }
    if (existing) {
      setSaving(true);
      setError('');
      const { error: updateError } = await supabase.rpc('update_transfer', { p_link_id: transfer.link.id, p_amount: amount, p_occurred_at: form.occurred_at, p_note: form.note, ...native });
      if (updateError) {
        setSaving(false);
        setError(updateError.message);
        return;
      }
      // update_transfer changes both sides and records nothing, so the
      // history of each side is written here, as the transaction editor writes
      // its own (SHR-323).
      const changes = transferEdits(transfer, amount, form.occurred_at);
      if (changes.length > 0) {
        const { error: historyError } = await supabase.from('transaction_edits').insert(changes);
        if (historyError) {
          setSaving(false);
          setError(`Transfer saved, but its edit history couldn't be recorded: ${historyError.message}`);
          return;
        }
      }
      setSaving(false);
      await onSaved();
      return;
    }
    await run(
      supabase.rpc('record_transfer', {
        p_household_id: householdId,
        p_from_account_id: form.from,
        p_to_account_id: form.to,
        p_amount: amount,
        p_occurred_at: form.occurred_at,
        p_note: form.note,
        p_is_shared: form.owner === 'shared',
        p_owner_member_id: form.owner === 'shared' ? null : form.owner,
        ...(rupees ? { p_currency: 'INR', p_native_amount: typed } : {}),
        p_transfer_id: newId,
      }),
    );
  }

  async function handleUnlink() {
    if (confirming !== 'unlink') {
      setConfirming('unlink');
      return;
    }
    await run(supabase.rpc('unlink_transfer', { p_link_id: transfer.link.id }));
  }

  async function handleDelete() {
    if (confirming !== 'delete') {
      setConfirming('delete');
      return;
    }
    await run(supabase.rpc('delete_transfer', { p_link_id: transfer.link.id }));
  }

  const accountLabel = (a) => accountOptionLabel(a, { members, accounts: selectable });

  return (
    <div className="te-overlay" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className="te-drawer" ref={drawerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={existing ? 'Edit transfer' : 'Add transfer'}>
        <div className="te-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span className="ov-kicker">{existing ? 'Edit transfer' : 'New entry'}</span>
              {dirty && <span className="te-dirty-chip">Unsaved</span>}
            </div>
            <div className="te-title">Transfer between your accounts</div>
          </div>
          <button type="button" className="te-close" onClick={requestClose} aria-label="Close">
            ×
          </button>
        </div>

        <form className="te-form" onSubmit={handleSave}>
          {!existing && onSwitchType && (
            <div className="te-type">
              {['expense', 'income', 'refund'].map((type) => (
                <button key={type} type="button" className="om-seg" onClick={() => onSwitchType(type)}>
                  {type[0].toUpperCase() + type.slice(1)}
                </button>
              ))}
              <button type="button" className="om-seg" data-active="true">
                Transfer
              </button>
            </div>
          )}

          <p className="ov-muted te-type-note">
            {ENTRY_TYPES.transfer.meaning} {ENTRY_TYPES.transfer.result}
          </p>

          <div>
            <div className="te-hero-label">Amount</div>
            <div className="te-hero-row">
              <span className="te-hero-currency">{rupees ? 'INR' : 'AED'}</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className="te-hero-input"
                aria-label="Amount"
                value={form.amount}
                onChange={(e) => set('amount', e.target.value)}
                placeholder="0"
              />
            </div>
            {rupees && typed > 0 && (
              <div className="ov-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                ≈ AED {formatMoney(amount)} at 1 AED = {inrPerAed.toLocaleString('en-IN')} INR; {uneven ? `${keeps(transfer.out)} unless you change the amount, which then goes on both` : 'both accounts keep the rupees'}.
              </div>
            )}
            {kept && (
              <div className="ov-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                {kept}: the two sides match in AED, so only the AED changes here. To change that amount, unlink the two, edit that record and make them one transfer again.
              </div>
            )}
            {overLimit && (
              <p className="ov-warn" style={{ fontSize: 12, marginTop: 6 }}>
                {ppfTo.name} has had ₹{yearSoFar.toLocaleString('en-IN')} in {financialYear(form.occurred_at).label}; with this it passes the ₹{PPF_YEAR_LIMIT.toLocaleString('en-IN')} a financial year can take, and the excess earns nothing.
              </p>
            )}
          </div>

          <div className="te-fieldgrid">
            <label className="te-fieldcell">
              <span className="te-fieldlabel">From</span>
              {/* An existing transfer's accounts stay put; unlink it to move one side. */}
              <select className="te-fieldvalue" aria-label="From account" value={form.from} disabled={existing} onChange={(e) => set('from', e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {selectable.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                  </option>
                ))}
              </select>
            </label>
            <label className="te-fieldcell">
              <span className="te-fieldlabel">To</span>
              <select className="te-fieldvalue" aria-label="To account" value={form.to} disabled={existing} onChange={(e) => set('to', e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {selectable.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                  </option>
                ))}
              </select>
            </label>
            <label className="te-fieldcell">
              <span className="te-fieldlabel">Date</span>
              <input aria-label="Date" className="te-fieldvalue" type="date" value={form.occurred_at} onChange={(e) => set('occurred_at', e.target.value)} />
            </label>
          </div>

          {!existing && (
            <div>
              <span className="te-fieldlabel">Whose money</span>
              <OwnerPicker value={form.owner} members={members} onChange={(id) => set('owner', id)} />
            </div>
          )}

          <label className="te-fieldcell">
            <span className="te-fieldlabel">Note</span>
            <textarea aria-label="Note" className="te-fieldvalue" rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} />
          </label>

          {existing && (
            <EditHistory
              records={[
                { id: transfer.out.id, label: `Money out · ${accounts.find((a) => a.id === transfer.out.account_id)?.name ?? 'Unknown account'}` },
                { id: transfer.in.id, label: `Money in · ${accounts.find((a) => a.id === transfer.in.account_id)?.name ?? 'Unknown account'}` },
              ]}
              members={members}
            />
          )}

          {error && (
            <p className="ov-warn" role="alert" style={{ fontSize: 12.5 }}>
              {error}
            </p>
          )}

          <div className="te-sticky-actions">
            <div className="te-actions" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
              {existing && (
                <div className="te-actions-left">
                  <button type="button" className="om-btn te-delete" onClick={handleDelete} disabled={saving}>
                    {confirming === 'delete' ? 'Delete both sides?' : 'Delete'}
                  </button>
                  <button type="button" className="om-btn" onClick={handleUnlink} disabled={saving}>
                    {confirming === 'unlink' ? 'Make two records?' : 'Unlink'}
                  </button>
                </div>
              )}
              <div className="te-actions-right">
                {confirming === 'close' ? (
                  <>
                    <span className="ov-muted" style={{ marginRight: 8 }}>
                      Discard changes?
                    </span>
                    <button type="button" className="om-btn" onClick={onClose}>
                      Discard
                    </button>
                    <button type="button" className="om-btn" onClick={() => setConfirming(null)}>
                      Keep editing
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="om-btn" onClick={requestClose}>
                      Cancel
                    </button>
                    <button type="submit" className="om-btn ov-btn-primary" disabled={saving}>
                      {saving ? 'Saving…' : existing ? 'Save changes' : 'Add transfer'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
          {existing && confirming === 'unlink' && (
            <p className="ov-muted" style={{ fontSize: 12 }}>
              Unlinking leaves an expense on the first account and income on the second, each with the change in its history.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

// Both sides: "Make these one transfer" can join an AED record to a rupee one.
function recordedInRupees(transfer) {
  return [transfer.out, transfer.in].every((t) => t.currency === 'INR' && t.native_amount != null);
}
