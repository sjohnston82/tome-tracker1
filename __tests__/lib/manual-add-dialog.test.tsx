import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ManualAddDialog } from '@/components/library/manual-add-dialog';
vi.mock('@/lib/preferences', () => ({ usePreferences: () => ({ preferences: { autoCovers: true } }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const response = (data: unknown, ok = true) => ({ ok, json: async () => data });

describe('manual book dialog', () => {
  it('confirms closing unsaved entries and preserves them when editing continues', () => {
    const close = vi.fn(); render(<ManualAddDialog onClose={close} />);
    expect(document.activeElement).toBe(screen.getByLabelText('Title'));
    enter('Title', 'My draft'); fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Escape' });
    expect(close).not.toHaveBeenCalled(); expect(screen.getByText('Discard this book?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' })); expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('My draft');
    fireEvent.click(screen.getByRole('button', { name: 'Close add book' })); fireEvent.click(screen.getByRole('button', { name: 'Discard changes' })); expect(close).toHaveBeenCalledOnce();
  });
  it('normalizes ISBN lookup and fills empty details without replacing manual corrections', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ metadata: { title: 'Catalog title', authors: ['Catalog Author'], publisher: 'Catalog Publisher', publishedYear: 1952 }, owned: false })); vi.stubGlobal('fetch', fetcher);
    render(<ManualAddDialog onClose={vi.fn()} />); enter('Title', 'My corrected title'); enter('Publisher', 'My publisher'); enter('ISBN (optional)', '0-670-03003-1');
    fireEvent.click(screen.getByRole('button', { name: 'Look up ISBN' }));
    await waitFor(() => expect((screen.getByLabelText('Author') as HTMLInputElement).value).toBe('Catalog Author'));
    expect(fetcher.mock.calls[0][0]).toBe('/api/lookup/isbn/9780670030033');
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('My corrected title'); expect((screen.getByLabelText('Publisher') as HTMLInputElement).value).toBe('My publisher');
  });
  it('sends selected status, prevents repeat submissions, and keeps success when shelf refresh fails', async () => {
    let finish!: (value: unknown) => void;
    const fetcher = vi.fn().mockReturnValue(new Promise(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetcher);
    const close = vi.fn(), refresh = vi.fn().mockRejectedValue(new Error('Offline'));
    render(<ManualAddDialog onClose={close} onSaved={refresh} />); enter('Title', ' New book '); enter('Author', 'An Author'); enter('Reading status', 'READ');
    const form = document.querySelector('form')!; fireEvent.submit(form); fireEvent.submit(form); expect(fetcher).toHaveBeenCalledOnce();
    const payload = JSON.parse(fetcher.mock.calls[0][1].body); expect(payload.title).toBe('New book'); expect(payload.readingStatus).toBe('READ');
    finish(response({ book: { id: 'new-book' } })); await screen.findByRole('region', { name: 'Book added' }); await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.getByText(/Book saved. Refresh/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add another' })); expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(''); expect((screen.getByLabelText('Reading status') as HTMLSelectElement).value).toBe('UNREAD');
    fireEvent.click(screen.getByRole('button', { name: 'Close add book' })); expect(close).toHaveBeenCalledOnce();
  });
  it('preserves rejected entries and links to an existing ISBN instead of navigating away', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'You already own this book', error_code: 'DUPLICATE_ISBN', details: { existingBookId: 'existing' } }, false)));
    render(<ManualAddDialog onClose={vi.fn()} />); enter('Title', 'Lake Wobegon'); enter('Author', 'Garrison Keillor'); enter('ISBN (optional)', '0-670-03003-1'); fireEvent.submit(document.querySelector('form')!);
    await screen.findByRole('alert'); expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Lake Wobegon'); expect(screen.getByRole('link', { name: /Lake Wobegon/ }).getAttribute('href')).toBe('/library/book/existing');
  });
});
