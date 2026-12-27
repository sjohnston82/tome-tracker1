import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
import { GoodreadsImport } from '@/components/import/goodreads-import';
const row = { row: 2, title: 'Owned Book', authorName: 'A Writer', isbn: '', readingStatus: 'READ', publicationYear: '2000', publisher: '', seriesName: '', seriesNumber: '', owned: 'Yes', skip: false, match: null, createSeparate: false, destination: 'library', shelf: 'read', note: '' };
const draft = { fileName: 'goodreads.csv', hash: 'a'.repeat(64), sheet: 'Goodreads', rows: [row, { ...row, row: 3, title: 'Wanted Book', destination: 'wishlist', shelf: 'to-read', readingStatus: 'UNREAD' }] };
const report = { token: '11111111-1111-4111-8111-111111111111', applied: false, ready: true, summary: { library: 1, wishlist: 1, reused: 0, skipped: 0, duplicates: 0, review: 0, statuses: { READ: 1, UNREAD: 0, READING: 0, UNKNOWN: 0 } }, rows: [{ row: 2, action: 'add', candidates: [], messages: [] }, { row: 3, action: 'add', candidates: [], messages: [] }] };
const response = (data: unknown, ok = true) => ({ ok, json: async () => data });
function setup(fail = false) {
  const fetcher = vi.fn(async (_url: string, options: RequestInit) => options.body instanceof FormData ? response({ draft }) : JSON.parse(options.body as string).mode === 'preview' ? response(report) : fail ? response({ message: 'Your library changed. Preview again.' }, false) : response({ ...report, applied: true, actualStatuses: { READ: 1, UNREAD: 0, READING: 0, UNKNOWN: 0 } }));
  vi.stubGlobal('fetch', fetcher); return fetcher;
}
async function upload() { fireEvent.change(screen.getByLabelText(/Goodreads CSV/), { target: { files: [new File(['CSV'], 'goodreads.csv')] } }); await screen.findByText('2 books in goodreads.csv'); }
beforeEach(() => { mocks.owner = 'owner'; vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('Goodreads import screen', () => {
  it('keeps uploads read-only, previews explicit destinations, confirms by token and clears accepted inputs', async () => {
    const fetcher = setup(); render(<GoodreadsImport />); await upload();
    expect(fetcher).toHaveBeenCalledOnce(); expect((screen.getByLabelText(/Goodreads CSV/) as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Preview against my library and wishlist' })); await screen.findByText('Your library preview');
    const input = JSON.parse(fetcher.mock.calls[1][1].body as string); expect(input.draft.rows.map((row: any) => row.destination)).toEqual(['library', 'wishlist']);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Goodreads import' })); await screen.findByText('Import complete');
    expect(JSON.parse(fetcher.mock.calls[2][1].body as string)).toEqual({ mode: 'apply', token: report.token });
    expect(screen.queryByLabelText('Title row 2')).toBeNull(); expect(screen.queryByText('2 books in goodreads.csv')).toBeNull();
  });
  it('requires a new preview after ownership edits and retains choices when confirmation fails', async () => {
    setup(true); render(<GoodreadsImport />); await upload();
    fireEvent.click(screen.getByRole('button', { name: 'Preview against my library and wishlist' })); await screen.findByText('Your library preview');
    fireEvent.click(screen.getByText(/^Row 2:/));
    fireEvent.change(screen.getByLabelText('Destination for row 2'), { target: { value: 'wishlist' } });
    expect(screen.getByRole('button', { name: 'Confirm Goodreads import' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Goodreads preview' })); await screen.findByText('Your library preview');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Goodreads import' })); await screen.findByRole('alert');
    expect((screen.getByLabelText('Destination for row 2') as HTMLSelectElement).value).toBe('wishlist');
    expect(screen.getByRole('button', { name: 'Confirm Goodreads import' }).hasAttribute('disabled')).toBe(true);
  });
  it('blocks offline uploads and clears private rows when the account changes', async () => {
    setup(); const view = render(<GoodreadsImport />); await upload();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); fireEvent(window, new Event('offline'));
    expect(screen.getByLabelText(/Goodreads CSV/).hasAttribute('disabled')).toBe(true);
    mocks.owner = 'other'; view.rerender(<GoodreadsImport />);
    expect(screen.queryByText('2 books in goodreads.csv')).toBeNull();
  });
  it('ignores a delayed file response from a previous account', async () => {
    let finish!: (value: unknown) => void; vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve; })));
    const view = render(<GoodreadsImport />);
    fireEvent.change(screen.getByLabelText(/Goodreads CSV/), { target: { files: [new File(['CSV'], 'goodreads.csv')] } });
    mocks.owner = 'other'; view.rerender(<GoodreadsImport />);
    await act(async () => finish(response({ draft })));
    expect(screen.queryByText('2 books in goodreads.csv')).toBeNull();
  });
});
