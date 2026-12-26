import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import MetadataReviewPage from '@/app/library/review/page';
import type { ReviewItem, ReviewQueue } from '@/lib/review/types';
const state = vi.hoisted(() => ({ owner: 'owner', online: true }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => state.owner }));
vi.mock('@/lib/hooks/useOfflineLibrary', () => ({ useOfflineLibrary: () => ({ isOnline: state.online }) }));
const item = (changes: Partial<ReviewItem> = {}): ReviewItem => ({ id: 'a'.repeat(64), version: 'b'.repeat(64), fingerprint: 'c'.repeat(64), category: 'conflict', code: 'PUBLICATION_CONFLICT', title: 'My Book', author: 'An Author', message: 'Existing publication year is preserved.', current: '2005', proposed: '1952', source: 'master.xlsx · row 2', ownership: 'Owned physical copy', href: '/library/book/book', linkLabel: 'Open book', resolved: false, blocking: false, actions: ['keep', 'source'], candidates: [], ...changes });
const queue = (items: ReviewItem[]): ReviewQueue => ({ items, summary: { open: items.filter(item => !item.resolved).length, reviewed: items.filter(item => item.resolved).length, categories: { conflict: 1, edition: 0, missing: 0, series: 0 } }, pendingImport: false });
const openBook = async (title = 'My Book') => { fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) })); return screen.getByRole('dialog', { name: title }); };
const patches = (fetcher: ReturnType<typeof vi.fn>) => fetcher.mock.calls.filter(([, options]) => options?.method === 'PATCH').map(([, options]) => JSON.parse(options.body as string));
beforeEach(() => { state.owner = 'owner'; state.online = true; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('metadata review center', () => {
  it('describes an available source year without claiming two known years disagree', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => queue([item({ current: 'Unknown' })]) })));
    render(<MetadataReviewPage />); const dialog = await openBook();
    expect(within(dialog).getByText('The import has a publication year')).toBeDefined();
    expect(within(dialog).queryByText('Two different publication years')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Leave year unknown' })).toBeDefined();
  });
  it('keeps historical ownership notes collapsed and outside active decisions', async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ ...queue([]), importNotes: [{ id: 'old-note', title: 'My Book', message: 'Checklist says OWNED; Excel matched 0 physical books.', source: 'old-checklist.docx · row 2' }] }) }));
    vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    await screen.findByRole('heading', { name: 'No conflicting details to check' });
    expect(screen.queryByRole('button', { name: /^My Book/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep current ownership' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    const disclosure = screen.getByText('Earlier import notes (1)');
    expect(disclosure.closest('details')?.open).toBe(false);
    fireEvent.click(disclosure);
    expect(screen.getByText(/Books you add later do not need to appear/)).toBeDefined();
    expect(screen.getByText('Checklist says OWNED; Excel matched 0 physical books.')).toBeDefined();
    expect(patches(fetcher)).toEqual([]);
  });
  it('explains the disagreement, provenance and exact impact before confirming a change', async () => {
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({ ok: true, json: async () => options?.method === 'PATCH' ? { success: true } : queue([item()]) })); vi.stubGlobal('fetch', fetcher);
    render(<MetadataReviewPage />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const dialog = await openBook();
    expect(within(dialog).getByText('2005')).toBeDefined(); expect(within(dialog).getByText('1952')).toBeDefined();
    expect(within(dialog).getByText(/master.xlsx/)).toBeDefined(); expect(within(dialog).getByText(/one describes the original book/)).toBeDefined();
    expect(within(dialog).getByRole('region', { name: 'What changes' }).textContent).toContain('Only the publication year');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use the import year…' })); expect(patches(fetcher)).toEqual([]);
    expect(within(dialog).getByText('Change “2005” to “1952”.')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' })); expect(patches(fetcher)).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use the import year…' })); fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm change' }));
    await screen.findByText('Correction saved for My Book. Other book details were preserved.');
    expect(patches(fetcher)).toEqual([{ id: item().id, version: item().version, action: 'source' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('keeps saved values without editing metadata and can reopen the decision from Reviewed', async () => {
    let reviewed = false;
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === 'PATCH') reviewed = JSON.parse(options.body as string).action === 'keep';
      return { ok: true, json: async () => options?.method === 'PATCH' ? { success: true } : queue([item({ resolved: reviewed, actions: reviewed ? ['reopen'] : ['keep', 'source'] })]) };
    }); vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    await openBook(); fireEvent.click(screen.getByRole('button', { name: 'Keep my saved year' }));
    await screen.findByText('Saved details kept. This question is now in Reviewed; no book details changed.');
    expect(screen.queryByRole('button', { name: /^My Book/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Reviewed/ })); await openBook();
    fireEvent.click(screen.getByRole('button', { name: 'Reopen question' })); await screen.findByText('Question reopened. Your saved details have not changed.');
    expect(patches(fetcher).map(input => input.action)).toEqual(['keep', 'reopen']);
  });
  it('separates optional details from real questions and confirms a verified year', async () => {
    const missing = item({ id: 'd'.repeat(64), title: 'Unowned work', category: 'missing', code: 'MISSING_WORK_YEAR', current: 'Unknown', proposed: null, ownership: 'Series work — not an owned physical book', actions: ['year'] });
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({ ok: true, json: async () => options?.method === 'PATCH' ? { success: true } : queue([item(), missing]) })); vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    await screen.findByRole('heading', { name: '1 question to check' });
    expect(screen.queryByRole('button', { name: /^Unowned work/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Missing details/ }));
    expect(screen.queryByRole('button', { name: /^My Book/ })).toBeNull();
    const dialog = await openBook('Unowned work');
    expect(within(dialog).getByText(/not an owned physical book/)).toBeDefined();
    fireEvent.click(within(dialog).getByText('I know the publication year'));
    fireEvent.change(screen.getByLabelText('Verified publication year'), { target: { value: '2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review year change' })); expect(patches(fetcher)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm change' })); await screen.findByText('Correction saved for Unowned work. Other book details were preserved.');
    expect(patches(fetcher)[0]).toMatchObject({ action: 'year', value: 2027 });
  });
  it('leaves a failed correction open and requires refreshing before another write', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => ({ ok: options?.method !== 'PATCH', json: async () => options?.method === 'PATCH' ? { message: 'The item changed. Refresh the review list.' } : queue([item()]) })));
    render(<MetadataReviewPage />); const dialog = await openBook(); fireEvent.click(screen.getByRole('button', { name: 'Keep my saved year' }));
    await within(dialog).findByRole('alert'); expect((screen.getByRole('button', { name: 'Keep my saved year' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close my book' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh review list' })); await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
  it('does not fetch or offer mutations while offline', () => {
    state.online = false; const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    expect(screen.getByText(/Reconnect to review/)).toBeDefined(); expect(fetcher).not.toHaveBeenCalled();
  });
  it('discards a previous account’s delayed response after switching accounts', async () => {
    let finish!: (response: unknown) => void;
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ ok: true, json: async () => queue([]) }));
    const { rerender } = render(<MetadataReviewPage />); state.owner = 'other'; rerender(<MetadataReviewPage />); await screen.findByRole('heading', { name: 'No conflicting details to check' });
    await act(async () => finish({ ok: true, json: async () => queue([item()]) }));
    expect(screen.queryByText('My Book')).toBeNull();
  });
  it('has one dialog, protects an unsaved year, and clears drafts when moving to another book', async () => {
    const first = item({ category: 'missing', code: 'MISSING_YEAR', actions: ['year'], proposed: null });
    const second = item({ ...first, id: 'd'.repeat(64), title: 'Another Book' });
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => queue([first, second]) })); vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Missing details/ }));
    await openBook(); fireEvent.click(screen.getByText('I know the publication year'));
    fireEvent.change(screen.getByLabelText('Verified publication year'), { target: { value: '1999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Leave for later' }));
    expect(screen.getByText('Discard your changes?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect((screen.getByLabelText('Verified publication year') as HTMLInputElement).value).toBe('1999');
    fireEvent.click(screen.getByRole('button', { name: 'Leave for later' })); fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await openBook('Another Book'); fireEvent.click(screen.getByText('I know the publication year'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect((screen.getByLabelText('Verified publication year') as HTMLInputElement).value).toBe('');
    expect(patches(fetcher)).toEqual([]);
  });
  it('only links an ambiguous row after selecting a candidate and confirming its identity', async () => {
    const ambiguous = item({ category: 'edition', code: 'AMBIGUOUS_EDITION', blocking: true, actions: ['pin'], proposed: null, candidates: [{ id: 'copy', title: 'My paperback', author: 'An Author' }] });
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({ ok: true, json: async () => options?.method === 'PATCH' ? { success: true } : queue([ambiguous]) })); vi.stubGlobal('fetch', fetcher); render(<MetadataReviewPage />);
    await openBook(); expect((screen.getByRole('button', { name: 'Link this existing record…' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Which saved record matches this row?'), { target: { value: 'copy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link this existing record…' }));
    expect(screen.getByText(/Link this row to “My paperback”/)).toBeDefined(); expect(patches(fetcher)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm change' })); await screen.findByText(/Existing record linked/);
    expect(patches(fetcher)).toEqual([{ id: ambiguous.id, version: ambiguous.version, action: 'pin', candidateId: 'copy' }]);
  });
});
