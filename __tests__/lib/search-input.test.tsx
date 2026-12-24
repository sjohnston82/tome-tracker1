import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
const account = vi.hoisted(() => ({ owner: 'one' as string | null }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => account.owner }));
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions, matchingSearchSuggestions } from '@/lib/books/search-suggestions';

beforeEach(() => { account.owner = 'one'; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const options = bookSearchSuggestions([{ title: 'Dune', authorName: 'Frank Herbert', isbn13: '9780441172719' }, { title: 'Dune Messiah', authorName: 'Frank Herbert' }]);
function Search({ catalog = false, submit = vi.fn(), picked = vi.fn() }: { catalog?: boolean; submit?: () => void; picked?: () => void }) {
  const [value, setValue] = useState('');
  return <form onSubmit={event => { event.preventDefault(); submit(); }}><SearchInput aria-label="Find books" value={value} onValueChange={setValue} suggestions={options} catalog={catalog} onSuggestionSelect={picked} /><button>Search</button></form>;
}
describe('search suggestions', () => {
  it('ranks titles and authors, deduplicates repeated authors, handles accents, ISBNs and omnibus contents', () => {
    expect(matchingSearchSuggestions(options, 'frank').filter(option => option.value === 'Frank Herbert')).toHaveLength(1);
    expect(matchingSearchSuggestions(options, '9780441172719')[0].value).toBe('Dune');
    expect(matchingSearchSuggestions([{ value: 'José Saramago' }], 'jose')[0].value).toBe('José Saramago');
    expect(matchingSearchSuggestions(bookSearchSuggestions([{ title: 'Collected Stories', authorName: 'A Writer', includedTitles: ['A Small Story'] }]), 'small')[0].detail).toBe('Included in Collected Stories');
    expect(matchingSearchSuggestions(options, ' ')).toEqual([]);
  });
  it('lets keyboard and pointer users complete a query without submitting or saving', () => {
    const submit = vi.fn(), picked = vi.fn(); render(<Search submit={submit} picked={picked} />);
    const input = screen.getByRole('combobox'); fireEvent.focus(input); fireEvent.change(input, { target: { value: 'dun' } });
    expect(screen.getAllByRole('option')).toHaveLength(2);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect((input as HTMLInputElement).value).toBe('Dune');
    expect(submit).not.toHaveBeenCalled(); expect(picked).toHaveBeenCalledOnce(); expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.change(input, { target: { value: 'herb' } });
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Frank Herbert, Author' }));
    fireEvent.click(screen.getByRole('option', { name: 'Frank Herbert, Author' }));
    expect((input as HTMLInputElement).value).toBe('Frank Herbert');
    fireEvent.change(input, { target: { value: 'dun' } }); fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.blur(input); expect(input.getAttribute('aria-expanded')).toBe('false');
  });
  it('does not intercept IME composition or force a suggestion when submitting a custom query', () => {
    render(<Search />); const input = screen.getByRole('combobox'); fireEvent.focus(input); fireEvent.change(input, { target: { value: 'dun' } });
    fireEvent.compositionStart(input); fireEvent.keyDown(input, { key: 'ArrowDown' }); fireEvent.keyDown(input, { key: 'Enter' });
    expect((input as HTMLInputElement).value).toBe('dun'); fireEvent.compositionEnd(input);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    fireEvent(input, enter); expect(enter.defaultPrevented).toBe(false); expect(screen.queryByRole('listbox')).toBeNull();
  });
  it('opens above a low search field so the options remain within the visible viewport', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 700, bottom: 748, left: 20, right: 315, width: 295, height: 48, x: 20, y: 700, toJSON: () => ({}) });
    render(<Search />); const input = screen.getByRole('combobox'); fireEvent.focus(input); fireEvent.change(input, { target: { value: 'dun' } });
    expect(screen.getByRole('listbox').classList.contains('opens-above')).toBe(true);
    expect(parseInt(screen.getByRole('listbox').style.maxHeight)).toBeGreaterThan(100);
  });
  it('debounces catalog requests and rejects late responses after query and account changes', async () => {
    vi.useFakeTimers();
    const pending: ((value: unknown) => void)[] = [];
    const fetcher = vi.fn((..._args: unknown[]) => new Promise(resolve => pending.push(resolve))); vi.stubGlobal('fetch', fetcher);
    const { rerender } = render(<Search catalog />); const input = screen.getByRole('combobox'); fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'du' } }); await act(() => vi.advanceTimersByTimeAsync(700)); expect(fetcher).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'dun' } }); await act(() => vi.advanceTimersByTimeAsync(600)); expect(fetcher).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { value: 'herbert' } }); await act(async () => { pending[0]({ ok: true, json: async () => ({ results: [{ title: 'Old result', authors: [] }] }) }); });
    expect(screen.queryByRole('option')).toBeNull(); await act(() => vi.advanceTimersByTimeAsync(600));
    account.owner = 'two'; rerender(<Search catalog />);
    await act(async () => { pending[1]({ ok: true, json: async () => ({ results: [{ title: 'Private old query', authors: [] }] }) }); });
    expect(screen.queryByRole('option')).toBeNull(); expect((fetcher.mock.calls[1][1] as RequestInit).signal?.aborted).toBe(true);
  });
  it('keeps manual search usable when catalog lookup fails and makes no suggestions requests offline', async () => {
    vi.useFakeTimers(); const fetcher = vi.fn().mockResolvedValue({ ok: false }); vi.stubGlobal('fetch', fetcher);
    render(<Search catalog />); const input = screen.getByRole('combobox'); fireEvent.focus(input); fireEvent.change(input, { target: { value: 'dune' } });
    await act(() => vi.advanceTimersByTimeAsync(600)); expect(screen.queryByRole('option')).toBeNull(); expect(input.hasAttribute('disabled')).toBe(false);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); fireEvent(window, new Event('offline'));
    fireEvent.change(input, { target: { value: 'dune messiah' } }); await act(() => vi.advanceTimersByTimeAsync(900)); expect(fetcher).toHaveBeenCalledOnce();
  });
});
