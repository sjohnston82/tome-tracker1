import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BulkEditor } from '@/components/library/bulk-editor';
import { CopyDetails } from '@/components/library/copy-details';
import { useLibraryMemory, parseLibraryMemory } from '@/lib/hooks/use-library-memory';
const response = (body: unknown, status = 200) => ({ ok: status < 400, json: async () => body });
const book = { id: '11111111-1111-4111-8111-111111111111', title: 'A Novel', authorName: 'A Writer', updatedAt: '2026-12-24T00:00:00.000Z' };
beforeEach(() => { sessionStorage.clear(); vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('copy details and bulk editing', () => {
  it('submits only selected bulk fields, uses versions, and clears successful inputs', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ undo: { token: 'undo' }, books: [] })); vi.stubGlobal('fetch', fetcher); const changed = vi.fn().mockResolvedValue(undefined);
    render(<BulkEditor books={[book]} disabled={false} onChanged={changed} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('A Novel by A Writer')); fireEvent.change(screen.getByLabelText('Reading status'), { target: { value: 'READ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply to 1 books' }));
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt }], changes: { readingStatus: 'READ' } });
    expect((screen.getByLabelText('Reading status') as HTMLSelectElement).value).toBe(''); expect(screen.getByText('0 selected')).toBeDefined();
  });
  it('preserves bulk choices after rejection and disables writes for an offline snapshot', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'Changed elsewhere' }, 409)));
    const { rerender } = render(<BulkEditor books={[book]} disabled={false} onChanged={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('A Novel by A Writer')); fireEvent.change(screen.getByLabelText('Reading status'), { target: { value: 'READ' } }); fireEvent.click(screen.getByRole('button', { name: 'Apply to 1 books' }));
    await screen.findByText('Changed elsewhere'); expect((screen.getByLabelText('Reading status') as HTMLSelectElement).value).toBe('READ');
    rerender(<BulkEditor books={[book]} disabled onChanged={vi.fn()} onClose={vi.fn()} />); expect(screen.getByRole('button', { name: 'Apply to 1 books' }).hasAttribute('disabled')).toBe(true);
  });
  it('stores decimal price as cents, clears a returned loan, and keeps drafts when saving fails', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ message: 'Changed elsewhere' }, 409)).mockResolvedValue(response({ undo: { token: 'undo' } })); vi.stubGlobal('fetch', fetcher); const saved = vi.fn().mockResolvedValue(undefined);
    render(<CopyDetails book={{ ...book, loanedTo: 'Alex', loanedAt: '2026-12-01T00:00:00.000Z' }} onSaved={saved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit copy details' })); fireEvent.change(screen.getByLabelText('Purchase price'), { target: { value: '4.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark returned (save to confirm)' })); fireEvent.click(screen.getByRole('button', { name: 'Save copy details' }));
    await screen.findByText('Changed elsewhere'); expect((screen.getByLabelText('Purchase price') as HTMLInputElement).value).toBe('4.25');
    fireEvent.click(screen.getByRole('button', { name: 'Save copy details' })); await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(JSON.parse(fetcher.mock.calls[1][1].body).changes).toMatchObject({ purchasePrice: 425, currency: 'USD', loanedTo: null, loanedAt: null }); expect(screen.queryByRole('button', { name: 'Save copy details' })).toBeNull();
  });
  it('keeps the originally reviewed version when a background refresh arrives during a draft', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ message: 'Changed elsewhere' }, 409)); vi.stubGlobal('fetch', fetcher);
    const { rerender } = render(<CopyDetails book={book} onSaved={vi.fn()} />); fireEvent.click(screen.getByRole('button', { name: 'Edit copy details' }));
    fireEvent.change(screen.getByLabelText('Shelf location'), { target: { value: 'My draft' } });
    rerender(<CopyDetails book={{ ...book, updatedAt: '2026-12-24T01:00:00.000Z' }} onSaved={vi.fn()} />); fireEvent.click(screen.getByRole('button', { name: 'Save copy details' })); await screen.findByText('Changed elsewhere');
    expect(JSON.parse(fetcher.mock.calls[0][1].body).books[0].updatedAt).toBe(book.updatedAt); expect((screen.getByLabelText('Shelf location') as HTMLInputElement).value).toBe('My draft');
  });
});
function Memory({ owner }: { owner: string }) { const memory = useLibraryMemory(owner, true); return <><input aria-label="Remembered search" value={memory.value.search} onChange={e => memory.update({ search: e.target.value, status: 'UNREAD', expandedAuthors: ['author-one'] })} /><output>{memory.value.status}</output></>; }
describe('account-scoped library view memory', () => {
  it('captures the final position when navigation starts between scroll events', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'scrollY');
    try {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 });
      render(<Memory owner="one" />); await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
      fireEvent.scroll(window);
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 800 });
      fireEvent.pointerDown(document.body);
      expect(JSON.parse(sessionStorage.getItem('tome-library-view:one')!).y).toBe(800);
    } finally { if (original) Object.defineProperty(window, 'scrollY', original); }
  });
  it('saves the outgoing library position instead of a new page scroll reset', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'scrollY');
    try {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 });
      const view = render(<Memory owner="one" />);
      await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
      fireEvent.scroll(window);
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      view.unmount();
      expect(JSON.parse(sessionStorage.getItem('tome-library-view:one')!).y).toBe(640);
    } finally { if (original) Object.defineProperty(window, 'scrollY', original); }
  });
  it('restores search/filter/expansion state on return and keeps accounts separate', async () => {
    const { unmount } = render(<Memory owner="one" />); fireEvent.change(screen.getByLabelText('Remembered search'), { target: { value: 'Pratchett' } }); unmount();
    const result = render(<Memory owner="one" />); await waitFor(() => expect((screen.getByLabelText('Remembered search') as HTMLInputElement).value).toBe('Pratchett'));
    expect(screen.getByText('UNREAD')).toBeDefined(); expect(JSON.parse(sessionStorage.getItem('tome-library-view:one')!).expandedAuthors).toEqual(['author-one']);
    result.rerender(<Memory owner="two" />); await waitFor(() => expect((screen.getByLabelText('Remembered search') as HTMLInputElement).value).toBe(''));
  });
  it('rejects invalid saved filter values and bounds stored scroll positions', () => {
    expect(parseLibraryMemory({ status: 'bad', y: -1, expandedAuthors: ['a', 3], availability: 'bad' })).toMatchObject({ status: 'all', y: 0, expandedAuthors: ['a'], availability: 'all' });
    expect(parseLibraryMemory({ y: Infinity }).y).toBe(0);
  });
  it('restores a saved scroll position after the library becomes ready', async () => {
    sessionStorage.setItem('tome-library-view:one', JSON.stringify({ y: 640 })); render(<Memory owner="one" />);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith({ top: 640, behavior: 'instant' }));
  });
});
