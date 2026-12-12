import { useId, useState } from 'react';
import { useCloseGuard } from '../../lib/useCloseGuard';
import DiscardPrompt from '../DiscardPrompt';
import { Drawer } from '../../design-system/kit';
import { supabase } from '../../lib/supabaseClient';
import { accountOptionLabel, selectableAccounts } from '../../lib/accounts';
import { CADENCES } from '../../lib/recurring';
import { convertToAed, rateNote } from '../../lib/currency';
import { formatMoney } from '../../lib/money';
import { householdToday } from '../../lib/day';
import './TransactionEditor.css';
import OwnerPicker from '../OwnerPicker';

function initialForm(item, accounts, preset = null) {
  if (item) {
    return {
      type: Number(item.amount) >= 0 ? 'income' : 'expense',
      currency: item.currency ?? 'AED',
      // A schedule in rupees is edited in rupees; its AED amount follows.
      amount: String(Math.abs(Number(item.native_amount ?? item.amount))),
      ends_on: item.ends_on ?? '',
      name: item.name ?? '',
      cadence: item.cadence ?? 'monthly',
      interval_count: String(item.interval_count ?? 1),
      next_due_date: item.next_due_date,
      account_id: item.account_id ?? '',
      transfer_to: item.transfer_to_account_id ?? '',
      category_id: item.category_id ?? '',
      owner: item.is_shared ? 'shared' : (item.owner_member_id ?? ''),
      autopay: !!item.autopay,
      is_fixed: item.is_fixed !== false,
      active: item.active !== false,
    };
  }
  // A new bill can start from what Recurring's subscription finder saw
  // (lib/subscriptions.js billFromSubscription): its fields over the blanks.
  const filled = preset ? { ...preset, amount: String(preset.amount ?? '') } : {};
  return {
    type: 'expense',
    currency: 'AED',
    amount: '',
    ends_on: '',
    name: '',
    cadence: 'monthly',
    interval_count: '1',
    next_due_date: householdToday(),
    transfer_to: '',
    category_id: '',
    owner: 'shared',
    autopay: false,
    is_fixed: true,
    active: true,
    ...filled,
    account_id: filled.account_id && accounts.some((a) => a.id === filled.account_id) ? filled.account_id : (accounts[0]?.id ?? ''),
  };
}

export default function RecurringEditor({ item, preset = null, household = null, householdId, accounts, categories, members, onClose, onSaved }) {
  const formId = useId();
  // Closed accounts stay out of new-entry choices; an existing schedule keeps
  // the account it already points at (QA-01).
  const selectable = selectableAccounts(accounts, item?.account_id ?? null);
  const [form, setForm] = useState(() => initialForm(item, selectableAccounts(accounts, item?.account_id ?? null), preset));
  const [dirty, setDirty] = useState(false);
  // The kit's drawer answers Escape itself (the revamp, phase 4).
  const { confirmingClose, requestClose, keepEditing, escapeKey } = useCloseGuard({ dirty, onClose, listen: false });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  const amountError = form.amount.trim() === '' || Number(form.amount) <= 0 ? 'Enter an amount greater than zero.' : '';
  const nameError = form.name.trim() === '' ? 'Name it.' : '';
  // A bill that moves money to another of the household's accounts (the
  // yearly PPF deposit) is paid as a transfer, from the account it is paid
  // from, so it needs that account and a different one to go to.
  const transferTo = form.type === 'expense' ? form.transfer_to : '';
  const transferError = transferTo && (!form.account_id || form.account_id === transferTo) ? 'Choose the account it is paid from, and a different one it goes to.' : '';
  const endError = form.ends_on && form.ends_on < form.next_due_date ? 'The last date cannot be before the next due date.' : '';
  // The AED figure every total uses, at today's rate for rupees.
  const amountAed = form.currency === 'AED' ? null : convertToAed(Number(form.amount) || 0, form.currency, household);
  const intervalError = !Number.isInteger(Number(form.interval_count)) || Number(form.interval_count) < 1 ? 'Enter a whole number of 1 or more.' : '';
  // Savings categories are targets, not somewhere spending is filed.
  const kindCategories = categories.filter((c) => c.kind === form.type && ((!c.archived && !c.is_savings) || c.id === form.category_id));

  async function handleSave(e) {
    e.preventDefault();
    if (amountError || nameError || intervalError || endError || transferError) {
      setError(amountError || nameError || intervalError || endError || transferError);
      return;
    }
    setSaving(true);
    setError('');

    const signed = form.type === 'income' ? Math.abs(Number(form.amount)) : -Math.abs(Number(form.amount));
    const payload = {
      household_id: householdId,
      name: form.name.trim(),
      account_id: form.account_id || null,
      transfer_to_account_id: transferTo || null,
      // A transfer is neither spending nor income, so it has no category.
      category_id: transferTo ? null : form.category_id || null,
      // For another currency the database computes `amount` from
      // `native_amount`; this AED figure is only what it is replaced with.
      amount: form.currency === 'AED' ? signed : Math.sign(signed) * Math.abs(amountAed ?? 0),
      currency: form.currency,
      native_amount: form.currency === 'AED' ? null : signed,
      ends_on: form.ends_on || null,
      cadence: form.cadence,
      interval_count: Number(form.interval_count) || 1,
      next_due_date: form.next_due_date,
      is_shared: form.owner === 'shared',
      owner_member_id: form.owner === 'shared' ? null : form.owner,
      autopay: form.autopay,
      is_fixed: form.is_fixed,
      active: form.active,
    };

    const query = item
      ? supabase.from('recurring').update(payload).eq('id', item.id)
      : supabase.from('recurring').insert(payload);

    const { error: saveError } = await query;
    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    await onSaved();
  }

  async function handleDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setSaving(true);
    const { error: delError } = await supabase.from('recurring').delete().eq('id', item.id);
    setSaving(false);
    if (delError) {
      setError(delError.message);
      return;
    }
    await onSaved();
  }

  return (
    <Drawer
      kicker={item ? 'Edit commitment' : 'New commitment'}
      title={item ? item.name : 'Add a bill or income'}
      dirty={dirty}
      onClose={requestClose}
      onEscape={escapeKey}
      footer={
        <div className="te-actions" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0, width: '100%' }}>
          {item && (
            <button type="button" className="om-btn te-delete" onClick={handleDelete} disabled={saving}>
              {confirmingDelete ? 'Confirm delete?' : 'Delete'}
            </button>
          )}
          <div className="te-actions-right">
            {confirmingClose ? (
              <DiscardPrompt onDiscard={onClose} onKeepEditing={keepEditing} />
            ) : (
              <>
                <button type="button" className="om-btn" onClick={requestClose}>
                  Cancel
                </button>
                <button type="submit" form={formId} className="om-btn ov-btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : item ? 'Save changes' : 'Add commitment'}
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
        <form className="te-form" id={formId} onSubmit={handleSave}>
          <div className="te-type">
            <button type="button" className="om-seg" data-active={form.type === 'expense'} onClick={() => set('type', 'expense')}>
              Bill
            </button>
            <button type="button" className="om-seg" data-active={form.type === 'income'} onClick={() => set('type', 'income')}>
              Expected income
            </button>
          </div>

          <div>
            <div className="te-hero-label">Amount</div>
            <div className="te-hero-row">
              <select className="te-hero-currency-select" value={form.currency} onChange={(e) => set('currency', e.target.value)} aria-label="Currency">
                {['AED', 'INR', 'USD'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className="te-hero-input"
                value={form.amount}
                onChange={(e) => set('amount', e.target.value)}
                aria-invalid={!!amountError}
                aria-label="Amount"
                placeholder="0"
              />
            </div>
            {form.currency !== 'AED' && (
              <div className="ov-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                {amountAed === null
                  ? 'Set an AED/INR rate in Settings first: totals are in AED.'
                  : `≈ AED ${formatMoney(amountAed)} at today's rate (${rateNote(form.currency, household)}), and it follows the rate.`}
              </div>
            )}
          </div>

          <div className="te-fieldgrid">
            <div className="te-fieldcell te-span2">
              <span className="te-fieldlabel">Name</span>
              <input aria-label="Name" className="te-fieldvalue" type="text" value={form.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!nameError} placeholder="e.g. Salik top-up" />
            </div>
            <div className="te-fieldcell">
              <span className="te-fieldlabel">Every</span>
              <input aria-label="Every"
                className="te-fieldvalue"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={form.interval_count}
                onChange={(e) => set('interval_count', e.target.value)}
                aria-invalid={!!intervalError}
              />
            </div>
            <div className="te-fieldcell">
              <span className="te-fieldlabel">Cadence</span>
              <select aria-label="Cadence" className="te-fieldvalue" value={form.cadence} onChange={(e) => set('cadence', e.target.value)}>
                {CADENCES.map((c) => (
                  <option key={c} value={c}>
                    {(Number(form.interval_count) || 1) > 1 ? `${c.replace('ly', '')}s` : c[0].toUpperCase() + c.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <div className="te-fieldcell">
              <span className="te-fieldlabel">Next due date</span>
              <input aria-label="Next due date" className="te-fieldvalue" type="date" value={form.next_due_date} onChange={(e) => set('next_due_date', e.target.value)} />
            </div>
            <div className="te-fieldcell">
              <label className="te-fieldlabel" htmlFor="recurring-ends-on">
                Last one on
              </label>
              <input id="recurring-ends-on" className="te-fieldvalue" type="date" value={form.ends_on} onChange={(e) => set('ends_on', e.target.value)} aria-invalid={!!endError} />
            </div>
            <div className="te-fieldcell te-span2">
              <span className="te-fieldlabel">Account</span>
              <select aria-label="Account" className="te-fieldvalue" value={form.account_id} onChange={(e) => set('account_id', e.target.value)}>
                <option value="">Not linked</option>
                {selectable.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountOptionLabel(a, { members, accounts: selectable })}
                  </option>
                ))}
              </select>
            </div>
            {form.type === 'expense' && (
              <div className="te-fieldcell te-span2">
                <span className="te-fieldlabel">Moves money to</span>
                <select aria-label="Moves money to" className="te-fieldvalue" value={form.transfer_to} onChange={(e) => set('transfer_to', e.target.value)}>
                  <option value="">Nothing: it is spending</option>
                  {selectableAccounts(accounts, item?.transfer_to_account_id ?? null)
                    .filter((a) => a.id !== form.account_id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {accountOptionLabel(a, { members, accounts: selectable })}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {!transferTo && (
          <div>
            <span className="te-fieldlabel">Category</span>
            <div className="te-chips">
              <button type="button" className="om-seg" data-active={form.category_id === ''} onClick={() => set('category_id', '')}>
                Uncategorised
              </button>
              {kindCategories.map((c) => (
                <button key={c.id} type="button" className="om-seg" data-active={form.category_id === c.id} onClick={() => set('category_id', c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          )}

          <div>
            <span className="te-fieldlabel">Paid by</span>
            <OwnerPicker value={form.owner} members={members} onChange={(id) => set('owner', id)} />
          </div>

          <button type="button" className="te-togglerow" onClick={() => set('autopay', !form.autopay)}>
            <div>
              <div className="te-togglelabel">Autopay</div>
              <div className="te-togglenote">Goes out on its own: the bot asks on Telegram from the due date until you confirm it</div>
            </div>
            <span className="te-togglestate">{form.autopay ? 'On' : 'Off'}</span>
          </button>
          <button type="button" className="te-togglerow" onClick={() => set('is_fixed', !form.is_fixed)}>
            <div>
              <div className="te-togglelabel">Fixed amount</div>
              <div className="te-togglenote">Uncheck if this bill varies month to month</div>
            </div>
            <span className="te-togglestate">{form.is_fixed ? 'Fixed' : 'Variable'}</span>
          </button>
          <button type="button" className="te-togglerow" onClick={() => set('active', !form.active)}>
            <div>
              <div className="te-togglelabel">Active</div>
              <div className="te-togglenote">Inactive items drop out of the next-30-days strip</div>
            </div>
            <span className={`te-togglestate ${form.active ? '' : 'te-togglestate-warn'}`}>{form.active ? 'Active' : 'Paused'}</span>
          </button>

          {error && (
            <p className="ov-warn" role="alert" style={{ fontSize: 12.5 }}>
              {error}
            </p>
          )}

        </form>
    </Drawer>
  );
}
