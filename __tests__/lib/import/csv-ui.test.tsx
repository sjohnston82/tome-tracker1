import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import CsvImport from '@/components/import/csv-import';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('CSV mapping extraction preserves the import flow', () => {
  it('previews, remaps columns, imports the original file, and resets on completion', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ preview: { format: 'csv', totalRows: 1, columns: ['Name', 'Writer', 'Alternate'], suggestedMapping: { title: 'Name', author: 'Writer' }, sampleRows: [{ Name: 'A Book', Writer: 'An Author', Alternate: 'Another Title' }] } }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ result: { imported: 1, duplicates: 0, errors: [] } }) });
    vi.stubGlobal('fetch', fetcher); const { container } = render(<CsvImport />);
    const file = new File(['Name,Writer\nA Book,An Author'], 'books.csv', { type: 'text/csv' });
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } });
    await screen.findByText('Column Mapping'); expect(screen.getByText('A Book')).toBeDefined();
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'Alternate' } }); expect(screen.getByText('Another Title')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 books' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const body = fetcher.mock.calls[1][1].body as FormData;
    expect(body.get('file')).toBe(file); expect(JSON.parse(String(body.get('mapping')))).toMatchObject({ title: 'Alternate', author: 'Writer' });
    await screen.findByText(/Import Complete/i);
  });
});
