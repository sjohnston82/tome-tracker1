import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null, refresh: vi.fn() }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
import { ExcelImport } from '@/components/import/excel-import';
const workbook = { fileName: 'Books.xlsx', hash: 'a'.repeat(64), notes: [], sheets: [{ name: 'Summary', rows: [['Notes']] }, { name: 'Collection', rows: [['Title', 'Author', 'Reading Status'], ['A Novel', 'A Writer', 'Read']] }] };
const report = { token: '11111111-1111-4111-8111-111111111111', ready: true, applied: false, summary: { sourceRows: 1, add: 1, reuse: 0, skipped: 0, duplicates: 0, review: 0, expectedStatuses: { READ: 1, UNREAD: 0, READING: 0, UNKNOWN: 0 } }, rows: [{ row: 2, action: 'add', candidates: [], messages: [] }] };
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
function setup(applyResponse = response({ ...report, applied: true, actualOwned: 1, actualStatuses: { READ: 1 }, reconciled: true })) {
  const fetcher = vi.fn().mockImplementation((url, options) => {
    if (url === '/api/import/excel/parse') return Promise.resolve(response(workbook));
    if (options?.method !== 'POST') return Promise.resolve(response({ userId: mocks.owner, saved: null }));
    return Promise.resolve(JSON.parse(options.body).mode === 'preview' ? response(report) : applyResponse);
  }); vi.stubGlobal('fetch', fetcher); return fetcher;
}
async function upload() { fireEvent.change(screen.getByLabelText(/Excel workbook/), { target: { files: [new File(['xlsx'], 'Books.xlsx')] } }); await screen.findByText('Books.xlsx'); fireEvent.click(screen.getByRole('button', { name: 'Review mapped rows' })); }
beforeEach(() => { vi.resetAllMocks(); mocks.owner = 'owner'; vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('reviewable Excel upload', () => {
  it('selects a worksheet, maps columns, previews before writing and clears successful inputs', async () => {
    const fetcher = setup(); render(<ExcelImport />); await upload();
    expect((screen.getByLabelText('Worksheet') as HTMLSelectElement).value).toBe('1'); expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST' && options.body instanceof FormData === false)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Preview against my library' })); await screen.findByText('Library preview');
    const preview = fetcher.mock.calls.find(([, options]) => options?.body && typeof options.body === 'string' && JSON.parse(options.body).mode === 'preview'); expect(JSON.parse(preview![1].body).draft.rows[0]).toMatchObject({ title: 'A Novel', readingStatus: 'Read' });
    fireEvent.click(screen.getByRole('button', { name: /Confirm import/ })); await screen.findByText('Import complete'); expect(screen.queryByLabelText('Title row 2')).toBeNull(); expect(screen.queryByText('Books.xlsx')).toBeNull(); expect(mocks.refresh).toHaveBeenCalledOnce();
  });
  it('invalidates confirmation after edits and preserves drafts after rejected confirmation', async () => {
    setup(response({ message: 'Your library changed after preview.' }, 409)); render(<ExcelImport />); await upload(); fireEvent.click(screen.getByRole('button', { name: 'Preview against my library' })); await screen.findByText('Library preview');
    fireEvent.change(screen.getByLabelText('Title row 2'), { target: { value: 'Corrected title' } }); expect(screen.getByRole('button', { name: /Confirm import/ }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh library preview' })); await screen.findByText('Library preview'); fireEvent.click(screen.getByRole('button', { name: /Confirm import/ })); await screen.findByRole('alert'); expect((screen.getByLabelText('Title row 2') as HTMLInputElement).value).toBe('Corrected title'); expect(screen.getByRole('button', { name: /Confirm import/ }).hasAttribute('disabled')).toBe(true);
  });
  it('disables mutations offline and reports wrong file types clearly', async () => {
    const fetcher = setup(); render(<ExcelImport />); fireEvent.change(screen.getByLabelText(/Excel workbook/), { target: { files: [new File(['PK'], 'Books.docx')] } }); await screen.findByRole('alert'); expect(fetcher.mock.calls.some(([url]) => url === '/api/import/excel/parse')).toBe(false);
    fireEvent(window, new Event('offline')); vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); fireEvent(window, new Event('offline')); expect(screen.getByLabelText(/Excel workbook/).hasAttribute('disabled')).toBe(true);
  });
});
