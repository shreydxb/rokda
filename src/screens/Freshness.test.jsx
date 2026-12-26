import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Freshness from './Freshness';
import { SourcesContext } from '../lib/useSources';
import { loadedLabel } from '../lib/freshness';

describe('loadedLabel', () => {
  const now = new Date(2026, 9, 15, 16, 0);
  it('gives the time for a read today and the date as well for an older one', () => {
    expect(loadedLabel(new Date(2026, 9, 15, 14, 32), now)).toBe('Loaded 14:32');
    expect(loadedLabel(new Date(2026, 9, 14, 9, 5), now)).toBe('Loaded 14 Oct, 09:05');
    expect(loadedLabel(null, now)).toBeNull();
  });
});

describe('Freshness', () => {
  it('says when the page was read and reads it again on request', () => {
    const onRefresh = vi.fn();
    render(<Freshness title="Money" loadedAt={new Date()} refreshing={false} onRefresh={onRefresh} />);
    expect(screen.getByText(/^Loaded \d{2}:\d{2}/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' }).title).toMatch(/^Loaded \d{2}:\d{2}/);
    // The shell (November 2026): the screen's name is its title.
    expect(screen.getByRole('heading', { level: 1, name: 'Money' })).toBeTruthy();
    // The revamp: the refresh button shows the time it last read, as the
    // prototype's header does.
    expect(screen.getByRole('button', { name: 'Refresh' }).textContent).toMatch(/^\d{2}:\d{2}$/);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('says it is refreshing, and does not offer a second refresh meanwhile', () => {
    render(<Freshness title="Money" loadedAt={new Date()} refreshing onRefresh={() => {}} />);
    expect(screen.getByText(/Refreshing…/)).toBeTruthy();
    // The fresh review of the shell: a status stays in view; only the time
    // it last read is kept to the hover.
    expect(screen.getByText(/Refreshing…/).closest('.fresh-when')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' }).disabled).toBe(true);
  });
});

// The revamp (review P1): one header row on every screen, the title on the
// left with an optional line above it, the screen's own controls on the
// right before refresh.
describe('Freshness: the page header', () => {
  it('takes a line above the title and the screen controls beside refresh', () => {
    render(<Freshness title="4 things need a decision" kicker={<span>Saturday 14 Nov</span>} tools={<button type="button">+ Transaction</button>} loadedAt={new Date()} onRefresh={() => {}} />);
    const heading = screen.getByRole('heading', { level: 1, name: '4 things need a decision' });
    expect(heading.previousElementSibling.textContent).toBe('Saturday 14 Nov');
    const tools = screen.getByRole('button', { name: '+ Transaction' });
    const refresh = screen.getByRole('button', { name: 'Refresh' });
    expect(tools.compareDocumentPosition(refresh) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says Live in place of the time while changes are heard as they happen', () => {
    const page = (live) => (
      <SourcesContext.Provider value={{ store: null, live }}>
        <Freshness title="Money" loadedAt={new Date()} refreshing={false} onRefresh={() => {}} />
      </SourcesContext.Provider>
    );
    const { rerender } = render(page(true));
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' }).textContent).toBe('');
    rerender(page(false));
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' }).textContent).toMatch(/^\d{2}:\d{2}$/);
  });
});
