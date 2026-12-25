// When the household's data was last backed up and last restored from a
// backup (docs/decisions.md, "A backup is recorded, and an old one says so";
// SHR-238).
//
// A job outside Supabase takes an export every night, restores it into an
// empty database to prove it, and records one a week in backup_records, and
// any that failed (docs/decisions.md, "The backup runs every night, from
// outside Supabase"). One can also be taken and recorded by hand. These helpers read that record: the latest of
// each kind, whether the newest export failed, and whether the last one that
// passed is too old to count on.
import { daysBetweenDays, parseDay } from './day';

// The nightly job records a good export every seven days, with a few days'
// slack before it is called overdue: past this, the job has stopped.
export const EXPORT_DUE_DAYS = 10;

const newestFirst = (a, b) =>
  a.done_on !== b.done_on ? (a.done_on < b.done_on ? 1 : -1) : String(a.created_at ?? '') < String(b.created_at ?? '') ? 1 : -1;

export function latestRecord(records = [], kind, { passedOnly = false } = {}) {
  return records.filter((r) => r.kind === kind && (!passedOnly || r.result === 'passed')).sort(newestFirst)[0] ?? null;
}

export function backupStatus(records = [], now = new Date()) {
  const lastExport = latestRecord(records, 'export');
  const lastPassedExport = latestRecord(records, 'export', { passedOnly: true });
  const lastPassedDrill = latestRecord(records, 'restore_drill', { passedOnly: true });
  const lastDrill = latestRecord(records, 'restore_drill');
  const daysSinceExport = lastPassedExport ? daysBetweenDays(parseDay(lastPassedExport.done_on), now) : null;
  return {
    lastExport,
    lastPassedExport,
    lastPassedDrill,
    lastDrill,
    daysSinceExport,
    // The newest export is the one that failed: whatever passed before it is
    // older than anyone believed.
    lastExportFailed: lastExport?.result === 'failed',
    lastDrillFailed: lastDrill?.result === 'failed',
    exportDue: daysSinceExport === null || daysSinceExport > EXPORT_DUE_DAYS,
  };
}
