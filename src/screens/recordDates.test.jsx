// A record's date is a calendar day. Read as midnight UTC it was the evening
// before in a browser west of UTC, so these rows showed the day before
// (SHR-473). In Dubai they were right either way.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { renderScreen } from '../test/renderScreen';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

const { default: OverviewTodo } = await import('./overview/OverviewTodo');
const { default: OverviewRecent } = await import('./overview/OverviewRecent');
const { default: DuplicateNotice } = await import('./money/DuplicateNotice');
const { default: Inbox } = await import('./money/Inbox');

const money = { fmtBalance: String, fmtSigned: String };
const TX = { id: 't1', account_id: 'a1', merchant: 'Grocer', amount: -120, kind: 'expense', occurred_at: '2026-10-05', is_shared: true, needs_review: true };
const show = (ui) => renderScreen(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => vi.stubEnv('TZ', 'America/New_York'));
afterEach(() => vi.unstubAllEnvs());

it('dates a record to review in To do by its own day', () => {
  show(<OverviewTodo rows={[{ id: 'r', group: 'Today', tone: 'warn', title: 'Grocer', status: 'Needs review', action: { kind: 'review', tx: TX } }]} money={money} categories={[]} />);
  expect(document.querySelector('.ov-todo-status').textContent).toContain('5 Oct');
});

it('dates a record in Recent by its own day', () => {
  show(<OverviewRecent recent={[TX]} money={money} categories={[]} accounts={[]} onOpen={() => {}} />);
  expect(document.querySelector('.ov-recent-date').textContent).toBe('5 Oct');
});

it('dates the record a new one looks like by its own day', () => {
  show(<DuplicateNotice duplicate={TX} onBothReal={() => {}} />);
  expect(screen.getByRole('status').textContent).toContain('5 Oct');
});

it('dates the record an Inbox message looks like by its own day', () => {
  const item = { id: 'i1', household_id: 'hh', status: 'pending', source: 'manual', raw_text: 'Grocer 120', parsed_amount: 120, parsed_merchant: 'Grocer', parsed_category_id: null, parsed_date: '2026-10-06', confidence: 0.9 };
  const accounts = [{ id: 'a1', name: 'Bank card', type: 'credit_card', archived_at: null, is_shared: true }];
  show(<Inbox members={[]} accounts={accounts} categories={[]} loading={false} data={{ intake: [item], transactions: [TX], categoryRules: [], reload: vi.fn() }} />);
  expect(screen.getByText('A record like this already exists').parentElement.textContent).toContain('5 Oct');
});
