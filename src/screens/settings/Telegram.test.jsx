import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { screen, within, fireEvent, waitFor } from '@testing-library/react';
import { act, StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { renderScreen } from '../../test/renderScreen';

// The prefs row as the database holds it: every signal on, the default.
const ROW = {
  recurring_enabled: true,
  credit_card_enabled: true,
  cash_cover_enabled: true,
  brief_enabled: true,
  unusual_spend_enabled: false,
  balance_checkin_enabled: true,
  statement_enabled: true,
  dividends_enabled: true,
  autopay_enabled: true,
};
const calls = vi.hoisted(() => ({ selected: [], upserts: [], rpcs: [], log: [], events: [], eventPages: [], rpcError: null, rpcEmpty: false, member: { telegram_user_id: null, telegram_link_code_expires_at: null } }));
vi.mock('../../lib/supabaseClient', () => {
  const chain = (table) => {
    let before = null;
    const c = {
      select: (cols) => {
        calls.selected.push({ table, cols });
        return c;
      },
      eq: () => c,
      gte: () => c,
      lt: (col, value) => {
        before = value;
        return c;
      },
      order: () => c,
      // A page of the transcript, newest first, as telegram_events is read.
      limit: (n) => {
        calls.eventPages.push(before);
        const rows = calls.events.filter((e) => before === null || e.id < before).sort((a, b) => b.id - a.id);
        return Promise.resolve({ data: rows.slice(0, n), error: null });
      },
      // A page of the log, as the API returns at most 1,000 rows a request.
      range: (from, to) => Promise.resolve({ data: calls.log.slice(from, Math.min(to + 1, from + 1000)), error: null }),
      upsert: (row) => {
        calls.upserts.push({ table, row });
        // A save held open, to look at the switch while it saves.
        if (calls.hold) return new Promise((resolve) => (calls.release = () => resolve({ error: null })));
        return Promise.resolve({ error: null });
      },
      // Returns only the columns asked for, as PostgREST does.
      maybeSingle: () => {
        // The member's row, as the link drawer reads it while a code shows.
        if (table === 'household_members') return Promise.resolve({ data: calls.member, error: null });
        const cols = calls.selected.at(-1).cols.split(',').map((x) => x.trim());
        return Promise.resolve({ data: Object.fromEntries(cols.map((k) => [k, ROW[k]])), error: null });
      },
    };
    return c;
  };
  return {
    supabase: {
      from: chain,
      rpc: async (name, args) => {
        calls.rpcs.push({ name, args });
        if (calls.rpcError) return { data: null, error: calls.rpcError };
        return { data: calls.rpcEmpty ? null : '0123456789abcdef0123456789abcdef', error: null };
      },
    },
  };
});

const { default: Telegram } = await import('./Telegram');
const { askToLink } = await import('../../lib/linkIntent');

beforeEach(() => {
  calls.selected.length = 0;
  calls.upserts.length = 0;
  calls.rpcs.length = 0;
  calls.log = [];
  calls.events = [];
  calls.eventPages.length = 0;
  calls.rpcError = null;
  calls.rpcEmpty = false;
  calls.member = { telegram_user_id: null, telegram_link_code_expires_at: null };
  calls.hold = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Expiry times still to come, so the drawer reads the code as live.
const LIVE = '2099-01-01T10:15:00Z';
const LATER = '2099-01-01T10:20:00Z';

const ME = { id: 'm1', display_name: 'Alex', role: 'owner', user_id: 'u1', telegram_user_id: 1 };
const PARTNER = { id: 'm2', display_name: 'Sam', role: 'member', user_id: 'u2', telegram_user_id: null };

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
}
const where = () => screen.getByTestId('where').textContent;

async function renderTelegram({ me = ME, at = '/settings?tab=telegram', reload = vi.fn(), strict = false } = {}) {
  const page = (
    <MemoryRouter initialEntries={[at]}>
      <Telegram household={{ id: 'h1' }} members={[ME, PARTNER]} me={me} loading={false} reload={reload} />
      <Where />
    </MemoryRouter>
  );
  await act(async () => {
    renderScreen(strict ? <StrictMode>{page}</StrictMode> : page);
  });
}
// The drawer opened from the page, by its Link button: only then does it
// make a code at once (SHR-387).
async function openLink(name, options) {
  await renderTelegram(options);
  await act(async () => fireEvent.click(screen.getByRole('button', { name })));
}
const morning = () => screen.getByRole('region', { name: 'Morning message' });
const questions = () => screen.getByRole('region', { name: 'Questions that need an answer' });

// Settings -> Telegram like the prototype (the revamp, phase 7): two cards of
// switches, the linked accounts with the link drawer, and Diagnostics folded.
describe('Telegram: the switches', () => {
  it('groups what comes in the morning apart from the questions', async () => {
    await renderTelegram();
    expect(within(morning()).getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual(['Missed bills', 'Card due dates', 'Cash cover', 'Unusual spending', 'Weekly and month-end brief']);
    expect(within(questions()).getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual(['Autopay bills', 'Card statements', 'Dividends', 'Month-end balances']);
    expect(within(morning()).getByRole('link', { name: 'Budget →' }).getAttribute('href')).toBe('/money?tab=budget');
  });

  it('reads each as it is stored, Card statements among them', async () => {
    await renderTelegram();
    expect(within(questions()).getByRole('switch', { name: 'Card statements' }).getAttribute('aria-checked')).toBe('true');
    expect(within(morning()).getByRole('switch', { name: 'Unusual spending' }).getAttribute('aria-checked')).toBe('false');
    expect(calls.selected.find((s) => s.table === 'telegram_notification_prefs').cols).toMatch(/statement_enabled/);
  });

  // The review of the whole revamp: autopay questions were switched off by
  // Missed bills, listed with the morning message, which needs no answer.
  it('lists autopay bills among the questions, saved as autopay_enabled', async () => {
    await renderTelegram();
    const toggle = within(questions()).getByRole('switch', { name: 'Autopay bills' });
    await act(async () => fireEvent.click(toggle));
    expect(calls.upserts.at(-1)).toEqual({ table: 'telegram_notification_prefs', row: { household_id: 'h1', autopay_enabled: false } });
    expect(within(morning()).queryByRole('switch', { name: 'Autopay bills' })).toBeNull();
  });

  // SHR-387: the switch was disabled while it saved, which dropped the
  // keyboard to the page.
  it('keeps the keyboard on a switch while it saves, and takes no second press', async () => {
    calls.hold = true;
    await renderTelegram();
    const toggle = within(questions()).getByRole('switch', { name: 'Dividends' });
    toggle.focus();
    await act(async () => fireEvent.click(toggle));
    expect(toggle.disabled).toBe(false);
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-busy')).toBe('true');
    await act(async () => fireEvent.click(toggle));
    expect(calls.upserts).toHaveLength(1);
    await act(async () => calls.release());
    expect(toggle.getAttribute('aria-busy')).toBeNull();
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('saves the dividend question as dividends_enabled', async () => {
    await renderTelegram();
    const toggle = within(questions()).getByRole('switch', { name: 'Dividends' });
    await act(async () => fireEvent.click(toggle));
    expect(calls.upserts.at(-1)).toEqual({ table: 'telegram_notification_prefs', row: { household_id: 'h1', dividends_enabled: false } });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  // The outside review, E-08: each switch saves only its own column, so two
  // switched in quick succession cannot undo each other.
  it("saves each switch on its own, never the other one's old value", async () => {
    await renderTelegram();
    await act(async () => {
      fireEvent.click(within(questions()).getByRole('switch', { name: 'Dividends' }));
      fireEvent.click(within(questions()).getByRole('switch', { name: 'Card statements' }));
    });
    expect(calls.upserts.map((u) => u.row)).toEqual([
      { household_id: 'h1', dividends_enabled: false },
      { household_id: 'h1', statement_enabled: false },
    ]);
  });

  it('says when each one comes', async () => {
    await renderTelegram();
    expect(within(questions()).getByText('When one closes, and 3 days before it is due')).toBeTruthy();
    expect(within(morning()).getByText('Set per category, at 80%, 90% and over')).toBeTruthy();
  });
});

describe('Telegram: linked accounts', () => {
  it('lists each member with a chip, and Link for each to an owner', async () => {
    await renderTelegram();
    const linked = screen.getByRole('region', { name: 'Linked accounts' });
    expect(within(linked).getByRole('button', { name: 'Link again Alex' })).toBeTruthy();
    expect(within(linked).getByRole('button', { name: 'Link Sam' })).toBeTruthy();
    expect(within(linked).getByText('Not linked')).toBeTruthy();
  });

  it('offers a member Link for themselves only', async () => {
    await renderTelegram({ me: PARTNER });
    const linked = screen.getByRole('region', { name: 'Linked accounts' });
    expect(within(linked).queryByRole('button', { name: 'Link again Alex' })).toBeNull();
    expect(within(linked).getByRole('button', { name: 'Link Sam' })).toBeTruthy();
  });

  it('opens the link drawer through the address', async () => {
    await renderTelegram();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Link Sam' })));
    expect(where()).toBe('/settings?tab=telegram&link=m2');
    expect(screen.getByRole('dialog', { name: 'Link Sam' })).toBeTruthy();
  });
});

describe('Telegram: the link drawer', () => {
  it('makes a code for the member, with Copy, and says it works once', async () => {
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(calls.rpcs).toEqual([{ name: 'generate_telegram_link_code', args: { p_member_id: 'm2' } }]);
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(within(drawer).getByText('Works once, for 15 minutes.')).toBeTruthy();
  });

  it('opens the bot with the code, and draws it as a QR code, when the bot is named', async () => {
    vi.stubEnv('VITE_TELEGRAM_BOT', 'test_bot');
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByRole('link', { name: 'Open Telegram' }).getAttribute('href')).toBe('https://t.me/test_bot?start=0123456789abcdef0123456789abcdef');
    expect(await within(drawer).findByRole('img', { name: 'QR code to open Telegram' })).toBeTruthy();
  });

  it('gives the code alone when the bot is not named', async () => {
    vi.stubEnv('VITE_TELEGRAM_BOT', '');
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).queryByRole('link', { name: 'Open Telegram' })).toBeNull();
    expect(within(drawer).getByText('Send this code to the bot.')).toBeTruthy();
  });

  it('closes by taking the member out of the address', async () => {
    await renderTelegram({ at: '/settings?tab=telegram&link=m2' });
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    await act(async () => fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' }).at(-1)));
    expect(where()).toBe('/settings?tab=telegram');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('makes no code for another member when not an owner', async () => {
    await renderTelegram({ me: PARTNER, at: '/settings?tab=telegram&link=m1' });
    const drawer = screen.getByRole('dialog', { name: 'Link Alex' });
    expect(within(drawer).getByText('Only an owner can link another member.')).toBeTruthy();
    expect(calls.rpcs).toHaveLength(0);
  });

  it('says when no code could be made, and tries again', async () => {
    calls.rpcError = { message: 'not allowed' };
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByRole('alert').textContent).toBe('not allowed');
    calls.rpcError = null;
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: 'Try again' })));
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
  });

  it('says so, rather than waiting, when no code comes back', async () => {
    calls.rpcEmpty = true;
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByRole('alert').textContent).toBe('No code came back. Try again.');
    expect(within(drawer).queryByRole('img')).toBeNull();
  });

  // The fresh review of 7a: the old editor made no code for a member already
  // linked, and a live code moves the link to whichever Telegram sends it.
  it('makes a new code for someone already linked only when asked', async () => {
    await renderTelegram({ at: '/settings?tab=telegram&link=m1' });
    const drawer = screen.getByRole('dialog', { name: 'Link Alex' });
    expect(calls.rpcs).toHaveLength(0);
    expect(within(drawer).getByText('Linked. A new code moves the link to whichever Telegram sends it.')).toBeTruthy();
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: 'Make a new code' })));
    expect(calls.rpcs).toEqual([{ name: 'generate_telegram_link_code', args: { p_member_id: 'm1' } }]);
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
  });

  it('says so when the code could not be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: 'Copy' })));
    expect(within(drawer).queryByRole('button', { name: 'Copied' })).toBeNull();
    expect(within(drawer).getByText("Couldn't copy. Select the code instead.")).toBeTruthy();
    delete navigator.clipboard;
  });

  it('opens for no one when the address names no member, and takes the id out of it', async () => {
    await renderTelegram({ at: '/settings?tab=telegram&link=gone' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.rpcs).toHaveLength(0);
    await waitFor(() => expect(where()).toBe('/settings?tab=telegram'));
  });

  // SHR-387: a reload kept `?link=` and made a fresh code, which stopped the
  // one already on the phone.
  it('makes no code by itself when opened by the address, as after a reload', async () => {
    await renderTelegram({ at: '/settings?tab=telegram&link=m2' });
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(calls.rpcs).toHaveLength(0);
    expect(within(drawer).getByText('A code made before this page was reloaded still works for 15 minutes. A new one stops it.')).toBeTruthy();
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: 'Make a new code' })));
    expect(calls.rpcs).toHaveLength(1);
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
  });

  it('makes a code at once when asked for from a member\'s drawer', async () => {
    askToLink('m2');
    await renderTelegram({ at: '/settings?tab=telegram&link=m2' });
    expect(calls.rpcs).toEqual([{ name: 'generate_telegram_link_code', args: { p_member_id: 'm2' } }]);
  });

  it('stops showing the code once it is used, and reads the household again', async () => {
    const reload = vi.fn();
    calls.member = { telegram_user_id: null, telegram_link_code_expires_at: LIVE };
    await renderTelegram({ reload });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Link Sam' })));
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
    calls.member = { telegram_user_id: 99, telegram_link_code_expires_at: null };
    await waitFor(() => expect(within(drawer).getByRole('status').textContent).toBe("Linked. Sam's Telegram sent the code, so it no longer works."), { timeout: 6000 });
    expect(within(drawer).queryByText('0123456789abcdef0123456789abcdef')).toBeNull();
    expect(reload).toHaveBeenCalled();
  }, 10000);

  it('says so when a newer code was made elsewhere', async () => {
    calls.member = { telegram_user_id: null, telegram_link_code_expires_at: LIVE };
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    calls.member = { telegram_user_id: null, telegram_link_code_expires_at: LATER };
    await waitFor(() => expect(within(drawer).getByText('A newer code was made elsewhere, so this one no longer works.')).toBeTruthy(), { timeout: 6000 });
    expect(within(drawer).queryByText('0123456789abcdef0123456789abcdef')).toBeNull();
  }, 10000);

  // SHR-415: the bot no longer takes a code past its 15 minutes, so the
  // drawer stops offering it.
  it('stops showing the code once it has expired, and offers a new one', async () => {
    calls.member = { telegram_user_id: null, telegram_link_code_expires_at: LIVE };
    await openLink('Link Sam');
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
    // The drawer left open past the code's expiry.
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(LIVE) + 1000);
    await waitFor(() => expect(within(drawer).getByText('This code has expired. A code works for 15 minutes.')).toBeTruthy(), { timeout: 6000 });
    expect(within(drawer).queryByText('0123456789abcdef0123456789abcdef')).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Copy' })).toBeNull();
    vi.mocked(Date.now).mockRestore();
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: 'Make a new code' })));
    expect(calls.rpcs).toHaveLength(2);
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
  }, 10000);

  // SHR-415: development's Strict Mode runs the drawer's effects twice, and
  // each run made a code, the second stopping the first.
  it('makes one code per click, in Strict Mode too', async () => {
    await openLink('Link Sam', { strict: true });
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    expect(within(drawer).getByText('0123456789abcdef0123456789abcdef')).toBeTruthy();
    expect(calls.rpcs).toHaveLength(1);
    calls.rpcError = { message: 'not allowed' };
    await act(async () => fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' }).at(-1)));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Link Sam' })));
    expect(calls.rpcs).toHaveLength(2);
    calls.rpcError = null;
    await act(async () => fireEvent.click(within(screen.getByRole('dialog', { name: 'Link Sam' })).getByRole('button', { name: 'Try again' })));
    expect(calls.rpcs).toHaveLength(3);
  });

  it('hands the keyboard to the member\'s Link when it closes and what opened it is gone', async () => {
    askToLink('m2');
    await renderTelegram({ at: '/settings?tab=telegram&link=m2' });
    const drawer = screen.getByRole('dialog', { name: 'Link Sam' });
    await act(async () => fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' }).at(-1)));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Link Sam' }));
  });
});

describe('Telegram: diagnostics', () => {
  it('counts the AI calls and those without error, by day, folded', async () => {
    const day = new Date().toISOString().slice(0, 10);
    calls.log = [
      { occurred_at: `${day}T08:00:00Z`, success: true },
      { occurred_at: `${day}T09:00:00Z`, success: true },
      { occurred_at: `${day}T10:00:00Z`, success: false },
      { occurred_at: `${day}T11:00:00Z`, success: true },
    ];
    await renderTelegram();
    const fold = screen.getByText('Diagnostics · last 30 days').closest('details');
    expect(fold.open).toBe(false);
    // Each row is one call the bot made to its AI (a question is two, a retry
    // one more), not a message: the fresh review of 7a.
    await waitFor(() => expect(within(fold).getByText('AI calls')).toBeTruthy());
    expect(within(fold).getByText('Without error')).toBeTruthy();
    expect([...fold.querySelectorAll('.st-diag-fig')].map((f) => f.textContent)).toEqual(['4', '75%', 'Not reported']);
    expect(within(fold).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Day', 'Calls', 'Cost']);
    expect(calls.selected.find((s) => s.table === 'telegram_call_log').cols).not.toMatch(/tokens/);
  });

  // What the calls cost, as the AI service reported it; a call that reported
  // nothing is unknown, not free (docs/decisions.md, "The bot's AI calls say
  // what they cost").
  it('adds up what the calls cost, and says when some reported none', async () => {
    const day = new Date().toISOString().slice(0, 10);
    calls.log = [
      { occurred_at: `${day}T08:00:00Z`, success: true, cost: 0.0002 },
      { occurred_at: `${day}T09:00:00Z`, success: true, cost: 0.0003 },
      { occurred_at: `${day}T10:00:00Z`, success: false, cost: null },
    ];
    await renderTelegram();
    const fold = screen.getByText('Diagnostics · last 30 days').closest('details');
    await waitFor(() => expect(within(fold).getByText('AI calls')).toBeTruthy());
    expect([...fold.querySelectorAll('.st-diag-fig')].map((f) => f.textContent)).toEqual(['3', '67%', 'US$ 0.0005']);
    expect(within(fold).getByText(/1 call reported no cost/)).toBeTruthy();
    expect(within(fold).getAllByRole('row')[1].textContent).toMatch(/3US\$ 0\.0005/);
    expect(calls.selected.find((s) => s.table === 'telegram_call_log').cols).toMatch(/cost/);
  });

  // The review of the whole revamp: one request stopped at 1,000 calls, and
  // said nothing.
  it('counts every call, past the first thousand', async () => {
    const day = new Date().toISOString().slice(0, 10);
    calls.log = Array.from({ length: 1200 }, (_, i) => ({ occurred_at: `${day}T08:00:00Z`, success: i % 2 === 0 }));
    await renderTelegram();
    const fold = screen.getByText('Diagnostics · last 30 days').closest('details');
    await waitFor(() => expect(within(fold).getByText('AI calls')).toBeTruthy());
    expect([...fold.querySelectorAll('.st-diag-fig')].map((f) => f.textContent)).toEqual(['1200', '50%', 'Not reported']);
  });

  it('says when there were none', async () => {
    await renderTelegram();
    const fold = screen.getByText('Diagnostics · last 30 days').closest('details');
    await waitFor(() => expect(within(fold).getByText('No calls in the last 30 days.')).toBeTruthy());
  });
});

// What was said to the bot and what it said back, 90 days of it
// (docs/decisions.md, "The bot keeps 90 days of what was said").
describe('Telegram: messages', () => {
  const fold = () => screen.getByText('Messages · last 90 days').closest('details');
  const at = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

  it('lists both chats together, newest first, folded, saying who and what', async () => {
    calls.events = [
      { id: 1, member_id: 'm2', direction: 'out', kind: 'morning', body: 'Good morning', created_at: at(30) },
      { id: 2, member_id: 'm1', direction: 'in', kind: 'message', body: '40 bakery', created_at: at(20) },
      { id: 3, member_id: 'm1', direction: 'out', kind: 'reply', body: 'Bakery · AED 40', created_at: at(20) },
      { id: 4, member_id: 'm1', direction: 'in', kind: 'button', body: 'Record', created_at: at(10) },
    ];
    await renderTelegram();
    expect(fold().open).toBe(false);
    await waitFor(() => expect(within(fold()).getAllByRole('listitem')).toHaveLength(4));
    expect(within(fold()).getAllByRole('listitem').map((li) => li.querySelector('.st-tx-who').textContent)).toEqual(['Alex', 'Bot to Alex', 'Alex', 'Bot to Sam']);
    expect(within(fold()).getByText('Tapped')).toBeTruthy();
    expect(within(fold()).getByText('Morning message')).toBeTruthy();
    expect(within(fold()).getByText('Bakery · AED 40')).toBeTruthy();
    expect(calls.selected.find((s) => s.table === 'telegram_events').cols).toBe('id, member_id, direction, kind, body, created_at');
  });

  it('folds a long message to its first lines, and opens it', async () => {
    calls.events = [{ id: 1, member_id: 'm1', direction: 'out', kind: 'morning', body: 'one\ntwo\nthree\nfour\nfive', created_at: at(5) }];
    await renderTelegram();
    const more = await within(fold()).findByRole('button', { name: 'Show all' });
    expect(fold().querySelector('.st-tx-body').className).toMatch(/st-tx-folded/);
    fireEvent.click(more);
    expect(within(fold()).getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');
    expect(fold().querySelector('.st-tx-body').className).not.toMatch(/st-tx-folded/);
  });

  it('reads 100 at a time, and the next 100 on Show older', async () => {
    calls.events = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, member_id: 'm1', direction: 'in', kind: 'message', body: `m${i + 1}`, created_at: at(200 - i) }));
    await renderTelegram();
    await waitFor(() => expect(within(fold()).getAllByRole('listitem')).toHaveLength(100));
    expect(within(fold()).getByText('m150')).toBeTruthy();
    await act(async () => fireEvent.click(within(fold()).getByRole('button', { name: 'Show older' })));
    await waitFor(() => expect(within(fold()).getAllByRole('listitem')).toHaveLength(150));
    expect(calls.eventPages).toEqual([null, 51]);
    expect(within(fold()).queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('says when there was nothing', async () => {
    await renderTelegram();
    await waitFor(() => expect(within(fold()).getByText('Nothing in the last 90 days.')).toBeTruthy());
    expect(within(fold()).queryByRole('button', { name: 'Show older' })).toBeNull();
  });
});
