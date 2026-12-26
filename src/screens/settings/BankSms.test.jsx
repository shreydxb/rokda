import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderScreen } from '../../test/renderScreen';

const db = vi.hoisted(() => ({ phones: [], rpcs: [], readError: null, rpcError: null, cols: [] }));
vi.mock('../../lib/supabaseClient', () => ({
  supabase: {
    from: () => ({
      select: (cols) => {
        db.cols.push(cols);
        return {
          eq: (column, value) => ({
            order: async () => (db.readError ? { data: null, error: db.readError } : { data: db.phones, error: null }),
            maybeSingle: async () => ({ data: db.phones.find((p) => p[column] === value) ?? null, error: null }),
          }),
        };
      },
    }),
    rpc: async (name, args) => {
      db.rpcs.push({ name, args });
      if (db.rpcError) return { data: null, error: db.rpcError };
      if (name === 'add_capture_phone') {
        db.phones = [...db.phones, phone({ id: 'p9', member_id: args.p_member_id, name: args.p_name, last_message_at: null, kept: 0, left_out: 0 })];
        return { data: { id: 'p9', key: 'ab'.repeat(32) }, error: null };
      }
      db.phones = db.phones.filter((p) => p.id !== args.p_phone_id);
      return { data: null, error: null };
    },
  },
}));
const { default: BankSms } = await import('./BankSms');

const OWNER = { id: 'm1', display_name: 'Alex', role: 'owner' };
const PARTNER = { id: 'm2', display_name: 'Sam', role: 'member' };
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const phone = (over = {}) => ({ id: 'p1', member_id: 'm1', name: "Alex's Android", created_at: ago(30), last_message_at: ago(1), kept: 12, left_out: 3, ...over });
const draw = async (me = OWNER) => {
  renderScreen(<BankSms household={{ id: 'h1' }} members={[OWNER, PARTNER]} me={me} loading={false} />);
  await act(async () => {});
};
const press = (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => Object.assign(db, { phones: [], rpcs: [], readError: null, rpcError: null, cols: [] }));
afterEach(() => vi.useRealTimers());

describe('Bank SMS', () => {
  it('says whether each phone is working, waiting or gone quiet', async () => {
    db.phones = [phone(), phone({ id: 'p2', name: 'Old', last_message_at: ago(9) }), phone({ id: 'p3', name: 'New', last_message_at: null })];
    await draw();
    expect(screen.getByText('Last message 1d ago · 12 to the Inbox, 3 left out')).toBeTruthy();
    for (const chip of ['Working', 'Quiet', 'Waiting']) expect(screen.getByText(chip)).toBeTruthy();
  });

  it('never asks for a key back', async () => {
    await draw();
    expect(db.cols.join()).not.toMatch(/key|digest|\*/);
  });

  it('adds the partner’s iPhone, shows its key once, and says when it is connected', async () => {
    vi.useFakeTimers();
    await draw();
    await press('+ Phone');
    fireEvent.change(screen.getByLabelText('Whose phone'), { target: { value: 'm2' } });
    fireEvent.change(screen.getByLabelText('Which kind'), { target: { value: 'iphone' } });
    await press('Add this phone');
    expect(db.rpcs).toEqual([{ name: 'add_capture_phone', args: { p_member_id: 'm2', p_name: "Sam's iPhone" } }]);
    expect(screen.getByText('ab'.repeat(32))).toBeTruthy();
    expect(screen.getByText('Waiting for its first message')).toBeTruthy();
    db.phones = db.phones.map((p) => ({ ...p, last_message_at: ago(0) }));
    await act(async () => vi.advanceTimersByTimeAsync(4100));
    expect(screen.getByText('Connected')).toBeTruthy();
    await press('Done');
    expect(screen.queryByText('ab'.repeat(32))).toBeNull();
    expect(screen.getByText("Sam's iPhone")).toBeTruthy();
  });

  it('gives an Android a settings file holding its key', async () => {
    await draw();
    await press('+ Phone');
    await press('Add this phone');
    const file = screen.getByRole('link', { name: 'Download the settings file' });
    expect(decodeURIComponent(file.getAttribute('href'))).toContain('ab'.repeat(32));
    expect(file.getAttribute('download')).toBe('rokda-sms.json');
  });

  it('asks before removing a phone', async () => {
    db.phones = [phone()];
    await draw();
    await press("Remove Alex's Android");
    expect(db.rpcs).toEqual([]);
    await press('Keep it');
    await press("Remove Alex's Android");
    await press('Remove');
    expect(db.rpcs).toEqual([{ name: 'remove_capture_phone', args: { p_phone_id: 'p1' } }]);
    expect(screen.getByText('No phones yet')).toBeTruthy();
  });

  it('lets a member add and remove only their own', async () => {
    db.phones = [phone(), phone({ id: 'p2', member_id: 'm2', name: "Sam's iPhone" })];
    await draw(PARTNER);
    expect(screen.queryByRole('button', { name: "Remove Alex's Android" })).toBeNull();
    expect(screen.getByRole('button', { name: "Remove Sam's iPhone" })).toBeTruthy();
    await press('+ Phone');
    expect(within(screen.getByLabelText('Whose phone')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sam']);
  });

  it('says so when the phones can’t be read or one can’t be added', async () => {
    db.readError = { message: 'offline' };
    await draw();
    expect(screen.getByRole('alert').textContent).toMatch(/offline/);
    expect(screen.queryByText('No phones yet')).toBeNull();
    db.readError = null;
    await press('Try again');
    db.rpcError = { message: 'ten phones is the most: remove one first' };
    await press('+ Phone');
    await press('Add this phone');
    expect(screen.getByRole('alert').textContent).toMatch(/ten phones/);
  });
});
