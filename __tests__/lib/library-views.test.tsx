import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CacheOwnerProvider } from '@/lib/offline/owner';
import { PreferencesProvider } from '@/lib/preferences';
const libraryState = vi.hoisted(() => ({ loading: false, error: null as string | null, empty: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/hooks/useLibrary', () => ({ useLibrary: () => ({ loading: libraryState.loading, error: libraryState.error, authors: libraryState.empty ? [] : [{ id: 'p', name: 'Terry Pratchett', books: [{ id: 'book', title: 'A Novel' }] }, { id: 'c', name: 'Arthur C. Clarke', books: [{ id: 'other-book', title: 'Space Novel' }] }], stats: { bookCount: 2, authorCount: 2 }, sync: vi.fn(), isFromCache: false }) }));
vi.mock('@/components/library/cover-enrichment', () => ({ CoverEnrichment: () => null }));
vi.mock('@/components/library/currently-reading', () => ({ CurrentlyReading: () => null }));
vi.mock('@/components/onboarding/onboarding-modal', () => ({ OnboardingModal: () => null }));
import LibraryPage from '@/app/library/page';
const view = (owner = 'owner') => <CacheOwnerProvider userId={owner}><PreferencesProvider><LibraryPage /></PreferencesProvider></CacheOwnerProvider>;
beforeEach(() => { Object.assign(libraryState, { loading: false, error: null, empty: false }); localStorage.clear(); sessionStorage.clear(); vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); }); afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('library view switching', () => {
  it.each(['list', 'shelves'])('opens quick editing in %s view and preserves search when dismissed', async libraryView => {
    localStorage.setItem('tome-preferences:owner', JSON.stringify({ libraryView }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ book: { id: 'book', title: 'A Novel', author: { name: 'Terry Pratchett' }, updatedAt: '2026-12-25T00:00:00.000Z' } }) }));
    render(view()); await waitFor(() => expect(screen.getByRole('button', { name: libraryView === 'list' ? 'Author list' : 'Book shelves' }).getAttribute('aria-pressed')).toBe('true'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Search your library' }), { target: { value: 'Pratchett' } });
    if (libraryView === 'list') fireEvent.click(screen.getByRole('button', { name: /Terry Pratchett/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit A Novel' })); await screen.findByLabelText('Title');
    expect(screen.getByRole('dialog', { name: 'Edit book' })).toBeDefined(); fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((screen.getByRole('combobox', { name: 'Search your library' }) as HTMLInputElement).value).toBe('Pratchett');
  });
  it('keeps manual entry mounted while an empty library refreshes or fails to refresh', async () => {
    libraryState.empty = true;
    const { rerender } = render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Add books' })); fireEvent.click(screen.getByRole('menuitem', { name: 'Add book manually' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'An unsaved book' } });
    libraryState.loading = true; rerender(view());
    expect(screen.getByRole('dialog', { name: 'Add a book' })).toBeDefined();
    libraryState.loading = false; libraryState.error = 'Failed to load library'; rerender(view());
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('An unsaved book');
  });
  it('switches between dropdowns and shelves and remembers the choice after remount', async () => {
    const { unmount } = render(view()); await waitFor(() => expect(screen.getByRole('button', { name: 'Book shelves' }).hasAttribute('disabled')).toBe(false));
    expect(screen.getByRole('button', { name: 'Author list' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('link', { name: /A Novel/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Book shelves' }));
    expect(screen.getByRole('list', { name: 'Books under P' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Book shelves' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('tome-preferences:owner')!).libraryView).toBe('shelves');
    unmount(); render(view()); await screen.findByRole('list', { name: 'Books under P' });
    fireEvent.click(screen.getByRole('button', { name: 'Author list' })); expect(screen.queryByRole('list', { name: 'Books under P' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Terry Pratchett/ })); expect(screen.getByRole('link', { name: /A Novel/ })).toBeDefined();
  });
  it('keeps author filtering and alphabet availability in shelf view and isolates the saved view by account', async () => {
    localStorage.setItem('tome-preferences:owner', JSON.stringify({ libraryView: 'shelves' }));
    const { rerender } = render(view()); await screen.findByRole('list', { name: 'Books under P' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Search your library' }), { target: { value: 'Pratchett' } });
    expect(screen.queryByRole('list', { name: 'Books under C' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Jump to C' }).hasAttribute('disabled')).toBe(true);
    rerender(view('other')); await waitFor(() => expect(screen.getByRole('button', { name: 'Author list' }).getAttribute('aria-pressed')).toBe('true'));
    expect(screen.queryByRole('list', { name: 'Books under P' })).toBeNull();
  });
});
