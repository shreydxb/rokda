import { describe, it, expect } from 'vitest';
import { dayLabel, eventTime, transcriptDays } from './telegramTranscript';

const MEMBERS = [
  { id: 'm1', display_name: 'Alex' },
  { id: 'm2', display_name: 'Partner' },
];
// 13 Dec 2026, 10:00 in Dubai.
const NOW = new Date('2026-12-13T06:00:00Z');

describe('eventTime', () => {
  it("reads the household's clock, not the browser's", () => {
    // 21:30 UTC is 01:30 the next morning in Dubai.
    expect(eventTime('2026-12-12T21:30:00Z')).toBe('01:30');
  });
});

describe('dayLabel', () => {
  it('names today and yesterday, and dates the rest', () => {
    expect(dayLabel('2026-12-13', '2026-12-13')).toBe('Today');
    expect(dayLabel('2026-12-12', '2026-12-13')).toBe('Yesterday');
    expect(dayLabel('2026-12-01', '2026-12-13')).toBe('1 Dec');
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Yesterday');
    expect(dayLabel('2026-11-30', '2027-01-01')).toBe('30 Nov 2026');
  });
});

describe('transcriptDays', () => {
  it("groups by the household's day, newest first, as read", () => {
    const days = transcriptDays(
      [
        { id: 4, member_id: 'm1', direction: 'out', kind: 'reply', body: 'Bakery · AED 40', created_at: '2026-12-13T05:00:01Z' },
        { id: 3, member_id: 'm1', direction: 'in', kind: 'message', body: '40 bakery', created_at: '2026-12-13T05:00:00Z' },
        // 23:00 UTC on the 12th is already the 13th in Dubai.
        { id: 2, member_id: 'm2', direction: 'in', kind: 'message', body: 'how much on groceries?', created_at: '2026-12-12T23:00:00Z' },
        { id: 1, member_id: 'm2', direction: 'out', kind: 'morning', body: 'Good morning', created_at: '2026-12-12T05:00:00Z' },
      ],
      MEMBERS,
      NOW,
    );
    expect(days.map((d) => [d.label, d.events.map((e) => e.id)])).toEqual([
      ['Today', [4, 3, 2]],
      ['Yesterday', [1]],
    ]);
    expect(days[0].events[2].time).toBe('03:00');
  });

  it('names the sender of a message in, and whom the bot answered', () => {
    const [{ events }] = transcriptDays(
      [
        { id: 2, member_id: 'm2', direction: 'out', kind: 'reply', body: 'Recorded', created_at: '2026-12-13T05:00:01Z' },
        { id: 1, member_id: 'm2', direction: 'in', kind: 'message', body: '40 bakery', created_at: '2026-12-13T05:00:00Z' },
      ],
      MEMBERS,
      NOW,
    );
    expect(events.map((e) => e.who)).toEqual(['Bot to Partner', 'Partner']);
  });

  it('says what a tap, a reaction, a photo or a morning message was, and nothing for plain text', () => {
    const kinds = ['message', 'photo', 'file', 'button', 'reaction', 'reply', 'morning', 'edit'];
    const rows = kinds.map((kind, i) => ({
      id: i,
      member_id: 'm1',
      direction: ['message', 'photo', 'file', 'button', 'reaction'].includes(kind) ? 'in' : 'out',
      kind,
      body: 'x',
      created_at: '2026-12-13T05:00:00Z',
    }));
    const [{ events }] = transcriptDays(rows, MEMBERS, NOW);
    expect(events.map((e) => e.tag)).toEqual([null, 'Photo', 'File', 'Tapped', 'Reacted', null, 'Morning message', 'Edited']);
  });

  it('reads a member since removed as a former member', () => {
    const [{ events }] = transcriptDays(
      [
        { id: 2, member_id: null, direction: 'out', kind: 'reply', body: 'Recorded', created_at: '2026-12-13T05:00:01Z' },
        { id: 1, member_id: null, direction: 'in', kind: 'message', body: 'hi', created_at: '2026-12-13T05:00:00Z' },
      ],
      MEMBERS,
      NOW,
    );
    expect(events.map((e) => e.who)).toEqual(['Bot to A former member', 'A former member']);
  });

  it('folds a long message, by its lines or its length', () => {
    const at = '2026-12-13T05:00:00Z';
    const [{ events }] = transcriptDays(
      [
        { id: 3, member_id: 'm1', direction: 'out', kind: 'morning', body: 'a\nb\nc\nd\ne', created_at: at },
        { id: 2, member_id: 'm1', direction: 'out', kind: 'reply', body: 'y'.repeat(281), created_at: at },
        { id: 1, member_id: 'm1', direction: 'in', kind: 'message', body: 'a\nb\nc\nd', created_at: at },
      ],
      MEMBERS,
      NOW,
    );
    expect(events.map((e) => e.long)).toEqual([true, true, false]);
  });

  it('lists nothing for no events', () => {
    expect(transcriptDays([], MEMBERS, NOW)).toEqual([]);
  });
});
