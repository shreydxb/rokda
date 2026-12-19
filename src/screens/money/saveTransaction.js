import { supabase } from '../../lib/supabaseClient';
import { confirmedPairRow } from '../../lib/duplicates';

// The database steps of saving one record from the transaction editor, in
// order (moved out of TransactionEditor.jsx, the round 2 cleanup, SHR-383).
// The editor checks the form first, and handles what comes after: the
// merchant rule, and what the person is told.
//
// Returns { error } when a step failed and nothing after it ran;
// { historyError } when the record is saved but its edit history is not;
// or {} once every step is done.
//
// A new record is named when its editor opens (`newId`), and inserted under
// that id. `memory` lasts as long as the editor: a new record saved before a
// step after it failed (its split, its link to the purchase, "both are
// real") is not inserted again, as it once was (outside review, E-02), and
// neither is one whose save went through but whose answer was lost: the
// database refuses its id a second time, which says it is there (SHR-431).
// Either way a retry writes the form as it now stands to that record, so
// what was changed since is saved (the fresh review of group 4), then runs
// the steps not yet done. The split replaces its lines, so it is safe to run
// again; linking the refund is not, and runs once.
export async function saveTransaction(
  { tx, newId, householdId, payload, lines, amountAed, unlinkId, unsplit, linkTo, keptAlongside, edits },
  memory,
) {
  // A linked refund stops being one only once it is unlinked from its
  // purchase; the database refuses the change otherwise.
  if (unlinkId) {
    const { error } = await supabase.rpc('unlink_refund', { p_link_id: unlinkId });
    if (error) return { error: error.message };
  }

  // Was split and no longer is: one category again first, so the update
  // below can set it.
  if (unsplit) {
    const { error } = await supabase.rpc('unsplit_transaction', { p_transaction_id: tx.id, p_category_id: payload.category_id });
    if (error) return { error: error.message };
  }

  const splitting = lines != null;
  const { covers_months: covers, ...rest } = payload;
  // Months covered sent with any try of a new record may be saved in it.
  if (!tx && covers != null) memory.coversSent = true;
  let rewrite = !!tx || memory.saved;
  if (!rewrite) {
    const { error } = await supabase.from('transactions').insert({ ...payload, id: newId });
    // 23505 is a unique key refused; every unique key on transactions holds
    // the id, so the first save of this record went through.
    if (error && error.code !== '23505') return { error: error.message };
    // Saved by this try: only its months covered can be in the record.
    if (!error) memory.coversSent = covers != null;
    memory.saved = true;
    rewrite = !!error;
  }
  // An update that changed no row was not a save: the record was deleted
  // elsewhere, or the change wasn't allowed. Nothing after it (the split,
  // the history) runs, and the editor stays open (QA re-review, 17 October).
  const id = tx ? tx.id : newId;
  if (rewrite) {
    // A new record's months covered, left blank, were filled from a bill's
    // schedule when it was inserted (transactions_fill_covers_months), which
    // an update doesn't do again: the rewrite leaves them be, unless a try
    // before sent some, which blanking them now clears.
    const row = !tx && covers == null && !memory.coversSent ? rest : payload;
    const { data, error } = await supabase.from('transactions').update(row).eq('id', id).select('id');
    if (error) return { error: error.message };
    if ((data?.length ?? 0) !== 1) return { error: "This record wasn't saved: it may have been deleted or changed elsewhere. Close it, refresh, and open it again." };
  }

  if (splitting) {
    const { error } = await supabase.rpc('split_transaction', { p_transaction_id: id, p_lines: lines, p_amount: amountAed });
    if (error) return { error: tx ? error.message : `Saved, but not split: ${error.message}. Press Add transaction to try the split again; the record itself is saved.` };
  }

  if (linkTo && !memory.stepsDone.has('link')) {
    const { error } = await supabase.rpc('link_refund', { p_purchase_id: linkTo, p_refund_id: id });
    if (error) {
      return { error: tx ? error.message : `Saved, but not linked to the purchase: ${error.message}. Press Add transaction to try linking it again; the record itself is saved.` };
    }
  }
  if (linkTo && !tx) memory.stepsDone.add('link');

  if (!tx && keptAlongside && !memory.stepsDone.has('pair')) {
    const { error } = await supabase.from('transaction_links').insert(confirmedPairRow(householdId, { id }, keptAlongside));
    if (error) return { error: `Saved, but "both are real" wasn't remembered: ${error.message}. Month end will ask about the pair again.` };
  }

  if (tx && edits.length > 0) {
    const { error } = await supabase.from('transaction_edits').insert(
      edits.map((c) => ({ transaction_id: tx.id, field: c.field, old_value: c.old_value, new_value: c.new_value })),
    );
    if (error) return { historyError: error.message };
  }
  return {};
}
