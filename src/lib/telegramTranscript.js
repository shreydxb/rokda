import { householdToday, HOUSEHOLD_TIME_ZONE } from './day';
import { shortDate } from './dividends';

// What was said to the bot and what it said back (Settings → Telegram,
// Messages), from telegram_events: newest first, under the household's day.
// The bot keeps 90 days of it and deletes the rest on the morning run
// (docs/decisions.md, "The bot keeps 90 days of what was said").

export const TRANSCRIPT_DAYS = 90;
export const TRANSCRIPT_PAGE = 100;

// The kinds a plain message or reply needs no word for; the rest say what
// they were, before the text.
const TAGS = {
  photo: 'Photo',
  file: 'File',
  button: 'Tapped',
  reaction: 'Reacted',
  morning: 'Morning message',
  edit: 'Edited',
};

// A message longer than this opens folded to its first lines: a morning
// message can run to thirty.
const LONG_LINES = 4;
const LONG_CHARS = 280;

// "09:05", on the household's clock, whatever the browser's is.
export function eventTime(at, timeZone = HOUSEHOLD_TIME_ZONE) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
}

// "Today", "Yesterday", else "12 Dec" (with the year when it isn't this one).
export function dayLabel(day, today) {
  if (day === today) return 'Today';
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (day === yesterday.toISOString().slice(0, 10)) return 'Yesterday';
  return shortDate(day, today);
}

/**
 * The events, as read newest first, under one heading per household day.
 * A message in names its sender; one out names the bot and whom it went to,
 * since both members' chats are listed together. A member since removed
 * leaves no name (member_id is set to null), so they read as "A former member".
 *
 * @param {Array<{ id: number, member_id: string|null, direction: 'in'|'out', kind: string, body: string, created_at: string }>} rows
 * @param {Array<{ id: string, display_name: string }>} members
 */
export function transcriptDays(rows = [], members = [], now = new Date()) {
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  const today = householdToday(now);
  const days = [];
  for (const r of rows) {
    const day = householdToday(new Date(r.created_at));
    if (days.at(-1)?.day !== day) days.push({ day, label: dayLabel(day, today), events: [] });
    const name = names.get(r.member_id) ?? 'A former member';
    const body = r.body ?? '';
    days.at(-1).events.push({
      id: r.id,
      time: eventTime(r.created_at),
      direction: r.direction,
      who: r.direction === 'in' ? name : `Bot to ${name}`,
      tag: TAGS[r.kind] ?? null,
      body,
      long: body.split('\n').length > LONG_LINES || body.length > LONG_CHARS,
    });
  }
  return days;
}
