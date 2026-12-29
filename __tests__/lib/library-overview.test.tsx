import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
vi.mock('@/components/library/currently-reading', () => ({ CurrentlyReading: () => <label>Reading note<input /></label> }));
import { LibraryOverview } from '@/components/library/library-overview';
import { ActionMenu } from '@/components/ui/action-menu';

afterEach(cleanup);
const props = { authors: [{ name: 'A Writer', books: [
  { id: '1', title: 'Read book', readingStatus: 'READ' },
  { id: '2', title: 'Active book', readingStatus: 'READING' },
  { id: '3', title: 'Unread book', readingStatus: 'UNREAD' },
  { id: '4', title: 'Unknown book' },
] }], authorCount: 1, showCurrentlyReading: true, onChanged: vi.fn() };

describe('compact library overview', () => {
  it('keeps paused and DNF copies in ownership totals without counting them as completed', () => {
    render(<LibraryOverview {...props} authors={[{ name: 'Writer', books: [{ id: 'p', title: 'Paused book', readingStatus: 'PAUSED' }, { id: 'd', title: 'Stopped book', readingStatus: 'DNF' }] }]} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Collection stats' }))
    expect(screen.getByText('0 of 2 books read')).toBeDefined()
    expect(screen.getByText('Paused').nextElementSibling?.textContent).toBe('1')
    expect(screen.getByText('Did not finish').nextElementSibling?.textContent).toBe('1')
  })
  it('starts expanded, exposes one accessible panel, and retains an unfinished reading entry after switching and collapsing', () => {
    render(<LibraryOverview {...props} />);
    const note = screen.getByRole('textbox', { name: 'Reading note' });
    fireEvent.change(note, { target: { value: 'Stopped on page 224' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Collection stats' }));
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Owned books read' }).getAttribute('value')).toBe('1');
    expect(screen.getByText('1 of 4 books read')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse reading overview' }));
    expect(screen.queryByRole('tab')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand reading overview' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Currently reading' }));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Stopped on page 224');
  });
  it('supports arrow/Home keyboard selection and swiping, and respects the currently-reading preference', () => {
    const { container, rerender } = render(<LibraryOverview {...props} />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Currently reading' }), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Collection stats' }));
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    const viewport = container.querySelector('.overview-panels')!;
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 320 });
    fireEvent.pointerDown(viewport);
    fireEvent.scroll(viewport, { target: { scrollLeft: 320 } });
    expect(screen.getByRole('tab', { name: 'Collection stats' }).getAttribute('aria-selected')).toBe('true');
    rerender(<LibraryOverview {...props} showCurrentlyReading={false} />);
    expect(screen.queryByRole('tab', { name: 'Currently reading' })).toBeNull();
    expect(screen.getByRole('tabpanel').textContent).toContain('1 of 4 books read');
  });
});

describe('contextual action menu', () => {
  it('keeps actions hidden until opened, supports keyboard navigation and Escape focus restoration, and dismisses outside', () => {
    render(<ActionMenu label="Add books" add items={[{ label: 'Add book manually', href: '/library/add' }, { label: 'Import collection', href: '/library/import' }]} />);
    const trigger = screen.getByRole('button', { name: 'Add books' });
    expect(screen.queryByRole('menuitem')).toBeNull();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Add book manually');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement?.getAttribute('href')).toBe('/library/import');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('runs contextual commands once and closes the menu', () => {
    const action = vi.fn();
    render(<ActionMenu label="Series actions" items={[{ label: 'Import series checklist', onSelect: action }]} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem'));
    expect(action).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
