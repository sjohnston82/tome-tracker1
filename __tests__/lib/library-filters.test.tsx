import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { LibraryFilters } from '@/components/library/library-filters';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Filters({ location = 'all' }: { location?: string }) {
  const [filters, setFilters] = useState({ status: 'all', location, availability: 'all', search: 'Dune' });
  return <><output>{filters.search}</output><LibraryFilters value={filters} locations={['Study / Shelf 3', 'Living room']} onChange={changes => setFilters(previous => ({ ...previous, ...changes }))} /></>;
}
describe('compact library filters', () => {
  it('starts quiet, applies filters live, shows counted removable chips, and clears filters without clearing search', () => {
    render(<Filters />); expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const dialog = screen.getByRole('dialog', { name: 'Filter your library' });
    expect(within(dialog).queryByRole('button', { name: 'Clear all' })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Reading status'), { target: { value: 'UNREAD' } });
    fireEvent.change(within(dialog).getByLabelText('Availability'), { target: { value: 'loan' } });
    expect(screen.getByRole('button', { name: 'Filters, 2 active' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Remove Unread filter' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Unread filter' }));
    const trigger = screen.getByRole('button', { name: 'Filters, 1 active' }); expect(document.activeElement).toBe(trigger); fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull(); expect(screen.getByText('Dune')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Done' })); expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
  });
  it('focuses the controls, traps Tab, closes on Escape, restores focus and releases the scroll lock', () => {
    render(<Filters />); const trigger = screen.getByRole('button', { name: 'Filters' }); fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog'); expect(document.activeElement).toBe(within(dialog).getByLabelText('Reading status')); expect(document.body.style.overflow).toBe('hidden');
    const done = within(dialog).getByRole('button', { name: 'Done' }); done.focus(); fireEvent.keyDown(done, { key: 'Tab' }); expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close filters' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' }); expect(screen.queryByRole('dialog')).toBeNull(); expect(document.activeElement).toBe(trigger); expect(document.body.style.overflow).not.toBe('hidden');
  });
  it('keeps a remembered location reviewable even when no current books use it', () => {
    render(<Filters location="Old shelf" />); fireEvent.click(screen.getByRole('button', { name: 'Filters, 1 active' }));
    expect((screen.getByLabelText('Shelf location') as HTMLSelectElement).value).toBe('Old shelf'); expect(screen.getByRole('option', { name: 'Old shelf' })).toBeDefined();
  });
});
