import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

// One click that carries the last budget into a month with none, and through
// the rest of its year (lib/budgetCarry.js). `carry` is budgetToCarry's
// answer. A line someone set meanwhile is kept, never written over.
export default function CarryBudget({ carry, onSaved, small = false }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (!carry) return null;
  async function save() {
    setSaving(true);
    setError('');
    const { error: saveError } = await supabase.from('budgets').upsert(carry.rows, { onConflict: 'household_id,category_id,year,month', ignoreDuplicates: true });
    if (saveError) setError(saveError.message);
    else await onSaved();
    setSaving(false);
  }
  return (
    <>
      <button type="button" className={`ds-btn${small ? ' ds-btn-sm' : ' ds-btn-primary'}`} disabled={saving} onClick={save} title={`${carry.lines} limits${carry.until ? `, for every month left in ${carry.until}` : ''}`}>
        {saving ? 'Carrying it over…' : `Use ${carry.fromLabel}’s budget`}
      </button>
      {error && (
        <p className="ds-warn-ink" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
