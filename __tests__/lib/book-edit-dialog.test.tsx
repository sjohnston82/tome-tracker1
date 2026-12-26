import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BookEditDialog } from '@/components/library/book-edit-dialog';
const book = { id: 'book', title: 'A Novel', author: { name: 'A Writer' }, updatedAt: '2026-12-25T00:00:00.000Z', readingStatus: 'UNREAD', shelfLocation: 'Study', tags: ['favorite'], genres: ['Fantasy'], coverUrl: 'https://example.test/manual.jpg', coverLocked: true };
const response = (data: unknown, ok = true) => ({ ok, json: async () => data });
const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('book editor', () => {
  it('loads a fresh edition, sends only edited fields and the reviewed version, then reports success despite a refresh failure', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ book })).mockResolvedValue(response({ book: { ...book, shelfLocation: 'Hall', readingStatus: 'READ' } })); vi.stubGlobal('fetch', fetcher);
    const refresh = vi.fn().mockRejectedValue(new Error('Offline')), close = vi.fn();
    render(<BookEditDialog bookId="book" onClose={close} onSaved={refresh} />); await screen.findByLabelText('Title');
    enter('Shelf location', 'Hall'); enter('Reading status', 'READ'); fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Your changes were saved.'); await screen.findByText(/Changes saved. Refresh/);
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ shelfLocation: 'Hall', readingStatus: 'READ', expectedUpdatedAt: book.updatedAt });
    expect(refresh).toHaveBeenCalledOnce(); fireEvent.click(screen.getByRole('button', { name: 'Done' })); expect(close).toHaveBeenCalledOnce();
  });
  it('keeps edits after conflicts and never silently rebases the version', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ book })).mockResolvedValue(response({ message: 'This book changed elsewhere.' }, false)); vi.stubGlobal('fetch', fetcher);
    render(<BookEditDialog bookId="book" onClose={vi.fn()} onSaved={vi.fn()} />); await screen.findByLabelText('Title'); enter('Title', 'My correction');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); await screen.findByText('This book changed elsewhere.');
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('My correction');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' })); await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(JSON.parse(fetcher.mock.calls[2][1].body).expectedUpdatedAt).toBe(book.updatedAt);
  });
  it('guards Cancel, preserves drafts when continuing, and closes unchanged forms immediately', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ book }))); const close = vi.fn();
    render(<BookEditDialog bookId="book" onClose={close} onSaved={vi.fn()} />); await screen.findByLabelText('Title');
    enter('Title', 'Draft'); fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' })); expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Draft');
    enter('Title', 'A Novel'); fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Escape' }); expect(close).toHaveBeenCalledOnce();
  });
  it('rejects malformed ISBNs without sending updates and preserves the typed value', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ book })); vi.stubGlobal('fetch', fetcher);
    render(<BookEditDialog bookId="book" onClose={vi.fn()} onSaved={vi.fn()} />); await screen.findByLabelText('Title'); enter('ISBN', '123'); fireEvent.submit(document.querySelector('form')!);
    await screen.findByRole('alert'); expect(fetcher).toHaveBeenCalledOnce(); expect((screen.getByLabelText('ISBN') as HTMLInputElement).value).toBe('123');
  });
});
