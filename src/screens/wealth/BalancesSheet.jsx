import { useId, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { asOfMoment, balanceSections, balanceToStore, readAmount } from '../../lib/balanceSheet';
import { balanceStatus } from '../../lib/balance';
import { householdToday, parseDay } from '../../lib/day';
import { formatBalance } from '../../lib/money';
import { useCloseGuard } from '../../lib/useCloseGuard';
import { Drawer } from '../../design-system/kit';
import DiscardPrompt from '../DiscardPrompt';
import './BalancesSheet.css';

const dayOf = (iso) => parseDay(householdToday(new Date(iso))).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Every balance a person has to say, on one sheet: type what each account
// holds today, skip what you don't know, save once. Each is saved with the
// day it is as of, exactly as the account's own editor saves it. What fails
// stays on the sheet with what was typed, and is not reported as saved.
export default function BalancesSheet({ accounts, members = [], onClose, onSaved }) {
  const formId = useId();
  const [typed, setTyped] = useState({});
  const [asOf, setAsOf] = useState(() => householdToday());
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const entries = Object.entries(typed).filter(([, text]) => String(text).trim() !== '');
  const { confirmingClose, requestClose, keepEditing, escapeKey } = useCloseGuard({ dirty: entries.length > 0, onClose, listen: false });
  const sections = balanceSections(accounts);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const names = accounts.map((a) => a.name);
  const ownerOf = (a) => (names.filter((n) => n === a.name).length > 1 ? (a.is_shared ? 'Joint' : members.find((m) => m.id === a.owner_member_id)?.display_name) : null);

  async function save(e) {
    e.preventDefault();
    const bad = Object.fromEntries(entries.filter(([, text]) => readAmount(text) === null).map(([id]) => [id, 'Enter a number.']));
    if (Object.keys(bad).length > 0 || !asOf) {
      setErrors(bad);
      setNote(asOf ? '' : 'Choose the day these are as of.');
      return;
    }
    setSaving(true);
    setErrors({});
    setNote('');
    const stamp = asOfMoment(asOf);
    const results = await Promise.all(
      entries.map(async ([id, text]) => {
        const { data, error } = await supabase
          .from('accounts')
          .update({ balance: balanceToStore(byId.get(id), readAmount(text)), balance_as_of: stamp, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('id');
        return { id, error: error?.message ?? ((data?.length ?? 0) === 1 ? null : 'Not saved: it may have been removed elsewhere.') };
      }),
    );
    setSaving(false);
    const failed = results.filter((r) => r.error);
    await onSaved(results.length - failed.length);
    if (failed.length === 0) {
      onClose();
      return;
    }
    setTyped(Object.fromEntries(failed.map((r) => [r.id, typed[r.id]])));
    setErrors(Object.fromEntries(failed.map((r) => [r.id, r.error])));
    setNote(`${results.length - failed.length} saved, ${failed.length} not. Try the rest again.`);
  }

  return (
    <Drawer
      kicker="Balances"
      title="What do you have today?"
      dirty={entries.length > 0}
      onClose={requestClose}
      onEscape={escapeKey}
      footer={
        <div className="bs-foot">
          {confirmingClose ? (
            <DiscardPrompt onDiscard={onClose} onKeepEditing={keepEditing} />
          ) : (
            <>
              <label className="bs-asof">
                As of
                <input type="date" className="ds-select" value={asOf} max={householdToday()} onChange={(e) => setAsOf(e.target.value)} />
              </label>
              <button type="submit" form={formId} className="ds-btn ds-btn-primary" disabled={saving || entries.length === 0}>
                {saving ? 'Saving…' : entries.length === 0 ? 'Save balances' : `Save ${entries.length} balance${entries.length === 1 ? '' : 's'}`}
              </button>
            </>
          )}
        </div>
      }
    >
      <form id={formId} className="bs" onSubmit={save} noValidate>
        <p className="bs-intro">Open your bank apps and copy each figure across. Leave one empty to skip it.</p>
        {sections.map((s) => (
          <fieldset key={s.id} className="bs-section">
            <legend>
              {s.label} <span>{s.hint}</span>
            </legend>
            {s.accounts.map((a) => {
              const unset = balanceStatus(a) === 'unset';
              const owner = ownerOf(a);
              return (
                <label key={a.id} className="bs-row">
                  <span className="bs-name">
                    {a.name}
                    {owner && ` · ${owner}`}
                    <span className={unset ? 'bs-was ds-warn-ink' : 'bs-was'}>{unset ? 'Never entered' : `${formatBalance(a.balance, { decimals: 2 })} on ${dayOf(a.balance_as_of)}`}</span>
                  </span>
                  <span className="bs-field">
                    <span>{a.currency ?? 'AED'}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={typed[a.id] ?? ''}
                      aria-invalid={errors[a.id] ? true : undefined}
                      onChange={(e) => setTyped((t) => ({ ...t, [a.id]: e.target.value }))}
                    />
                  </span>
                  {errors[a.id] && (
                    <span className="bs-error" role="alert">
                      {errors[a.id]}
                    </span>
                  )}
                </label>
              );
            })}
          </fieldset>
        ))}
        {sections.length === 0 && <p className="bs-intro">No accounts to set yet. Add one in Wealth first.</p>}
        {note && (
          <p className="bs-error" role="alert">
            {note}
          </p>
        )}
      </form>
    </Drawer>
  );
}
