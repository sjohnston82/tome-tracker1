import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BookDetailsDialog } from '@/components/library/book-details-dialog';
import { BookDetailsLink } from '@/components/library/book-details-link';
import { CurrentlyReading } from '@/components/library/currently-reading';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/preferences', () => ({ usePreferences: () => ({ preferences: { progressUnit: 'pages' } }) }));
const book = { id: 'book', title: 'A Novel', author: { name: 'A Writer' }, updatedAt: '2026-12-25T00:00:00.000Z', readingStatus: 'READING', shelfLocation: 'Study', tags: ['favorite'], genres: ['Fantasy'], coverUrl: null, source: 'MANUAL' };
const session = { id: 'session', baselinePage: 10, totalPages: 200, trackedAt: '2026-12-25T00:00:00.000Z', startedAt: null, finishedAt: null, version: 1, logs: [] };
const response = (data: unknown, ok = true) => ({ ok, json: async () => data });
const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
function fixture(update?: (url: string, options: any) => unknown) {
  let current = book;
  const fetcher = vi.fn(async (url: string, options: any = {}) => {
    if (options.method === 'PATCH' && url === '/api/books/book' && !update) { current = { ...current, ...JSON.parse(options.body) }; return response({ book: current }); }
    if (options.method && options.method !== 'GET') return update?.(url, options);
    if (url.endsWith('/reading')) return response({ session });
    if (url.includes('/covers?')) return response({ options: [{ url: 'https://example.test/cover.jpg', title: 'A Novel', authors: ['A Writer'], source: 'Open Library' }], warnings: [] });
    return response({ book: current });
  }); vi.stubGlobal('fetch', fetcher); return fetcher;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('book details in one surface', () => {
  it('shows reading progress first, collapses secondary details, and retains a full-page link', async () => {
    fixture(); render(<BookDetailsDialog bookId="book" onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByRole('progressbar', { name: 'Book page progress' });
    expect(screen.getByText('Reading progress & history').closest('details')?.open).toBe(true);
    expect(screen.getByText('Book information').closest('details')?.open).toBe(false);
    expect(screen.getByText('Your copy & lending').closest('details')?.open).toBe(false);
    const link = screen.getByRole('link', { name: /Open full page/ }); expect(link.getAttribute('href')).toBe('/library/book/book'); expect(link.getAttribute('target')).toBe('_blank');
  });
  it('edits and returns to updated details without opening a second dialog', async () => {
    const fetcher = fixture(), changed = vi.fn(); render(<BookDetailsDialog bookId="book" onClose={vi.fn()} onChanged={changed} />);
    await screen.findByRole('button', { name: 'Edit details' }); fireEvent.click(screen.getByRole('button', { name: 'Edit details' })); await screen.findByLabelText('Title');
    expect(screen.getAllByRole('dialog')).toHaveLength(1); enter('Title', 'Corrected title'); fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Your changes were saved.'); await waitFor(() => expect(changed).toHaveBeenCalledOnce()); fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { name: 'Corrected title' }); expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const call = fetcher.mock.calls.find(([, options]) => options?.method === 'PATCH')!; expect(JSON.parse(call[1].body)).toEqual({ title: 'Corrected title', expectedUpdatedAt: book.updatedAt });
  });
  it('protects unsaved copy notes when closing and preserves them after Keep editing', async () => {
    fixture(); const close = vi.fn(); render(<BookDetailsDialog bookId="book" onClose={close} onChanged={vi.fn()} />); await screen.findByRole('button', { name: 'Edit details' });
    fireEvent.click(screen.getByText('Your copy & lending')); fireEvent.click(screen.getByRole('button', { name: 'Edit copy details' })); enter('Personal notes', 'My unsaved notes');
    fireEvent.click(screen.getByRole('button', { name: 'Close book details' })); expect(close).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect((screen.getByLabelText('Personal notes') as HTMLTextAreaElement).value).toBe('My unsaved notes');
    expect(screen.getByRole('button', { name: 'Edit details' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close book details' })); fireEvent.click(screen.getByRole('button', { name: 'Discard changes' })); expect(close).toHaveBeenCalledOnce();
  });
  it('guards an unfinished reading entry and blocks closing during its save', async () => {
    let finish!: (value: unknown) => void; fixture(() => new Promise(resolve => { finish = resolve; })); const close = vi.fn();
    render(<BookDetailsDialog bookId="book" onClose={close} onChanged={vi.fn()} />); await screen.findByRole('button', { name: 'Log progress' }); fireEvent.click(screen.getByRole('button', { name: 'Log progress' })); enter('Stopped on page', '20');
    fireEvent.click(screen.getByRole('button', { name: 'Close book details' })); fireEvent.click(screen.getByRole('button', { name: 'Keep editing' })); expect((screen.getByLabelText('Stopped on page') as HTMLInputElement).value).toBe('20');
    fireEvent.click(screen.getByRole('button', { name: 'Save progress' })); fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }); expect(close).not.toHaveBeenCalled(); expect(screen.getByRole('button', { name: 'Close book details' }).hasAttribute('disabled')).toBe(true);
    finish(response({ session: { ...session, version: 2 } })); await screen.findByText('Reading log saved.'); await waitFor(() => expect(screen.getByRole('button', { name: 'Close book details' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Close book details' })); expect(close).toHaveBeenCalledOnce();
  });
  it('keeps cover selection in the same dialog and Escape dismisses the picker first', async () => {
    fixture(); const close = vi.fn(); render(<BookDetailsDialog bookId="book" onClose={close} onChanged={vi.fn()} />); await screen.findByRole('button', { name: 'Edit details' });
    fireEvent.click(screen.getByText('Cover options')); fireEvent.click(screen.getByRole('button', { name: 'Choose cover' }));
    const preview = await screen.findByRole('button', { name: /Preview cover 1/ }); fireEvent.click(preview);
    expect(screen.getAllByRole('dialog')).toHaveLength(1); fireEvent.keyDown(screen.getByRole('region', { name: 'Choose a book cover' }), { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Choose a book cover' })).toBeNull(); expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close book details' })); expect(close).toHaveBeenCalledOnce();
  });
  it('keeps embedded edit drafts when cancelling back to details', async () => {
    fixture(); render(<BookDetailsDialog bookId="book" onClose={vi.fn()} onChanged={vi.fn()} initialEdit />); await screen.findByLabelText('Title'); enter('Title', 'Draft');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' })); expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Draft');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); fireEvent.click(within(screen.getByRole('region', { name: 'Unsaved book edits' })).getByRole('button', { name: 'Discard changes' }));
    expect(screen.getByRole('dialog', { name: 'Book details' })).toBeDefined();
  });
});
describe('library book links', () => {
  it('opens the reading overview book title in the same details surface', () => {
    fixture(); const open = vi.fn(); render(<CurrentlyReading authors={[{ name: 'A Writer', books: [book] }]} onChanged={vi.fn()} onOpenBook={open} />);
    fireEvent.click(screen.getByRole('link', { name: 'A Novel' })); expect(open).toHaveBeenCalledWith('book');
  });
  it('opens normal clicks in the dialog while preserving modified clicks and the real URL', () => {
    const open = vi.fn(); render(<BookDetailsLink bookId="book" onOpenBook={open}>A Novel</BookDetailsLink>); const link = screen.getByRole('link');
    fireEvent.click(link); expect(open).toHaveBeenCalledWith('book'); open.mockClear();
    // Prevent jsdom navigation after checking that a modified click was not intercepted.
    let prevented = true; document.addEventListener('click', event => { prevented = event.defaultPrevented; event.preventDefault(); }, { once: true });
    fireEvent.click(link, { ctrlKey: true }); expect(open).not.toHaveBeenCalled(); expect(prevented).toBe(false); expect(link.getAttribute('href')).toBe('/library/book/book');
  });
});
