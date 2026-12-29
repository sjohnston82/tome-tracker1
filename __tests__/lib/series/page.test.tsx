import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react'
import SeriesPage from '@/app/series/page'
import type { ChecklistSeries } from '@/lib/series/checklist'

const data: ChecklistSeries = { id: 'series-one', name: 'A Series', description: null, entries: [
  { id: 'first', position: '0.5', entryType: 'NOVELLA', isConfirmed: false, work: { id: 'first-work', title: 'First novella', authorName: 'An Author', publicationYear: 1990, editions: [], containedIn: [{ book: { id: 'edition', title: 'An Omnibus', readingStatus: 'READ', isbn13: null } }] } },
  { id: 'second', position: '1', entryType: 'MAIN', isConfirmed: false, work: { id: 'second-work', title: 'Second novel', authorName: 'An Author', publicationYear: null, editions: [], containedIn: [] } },
] }
let fetcher: ReturnType<typeof vi.fn>
beforeEach(() => {
  window.history.replaceState({}, '', '/')
  fetcher = vi.fn(async (url: string, _options?: { method?: string }) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [data] } : url === '/api/library/sync' ? { authors: [{ name: 'An Author', books: [{ id: 'edition', title: 'An Omnibus' }] }] } : url === '/api/collection-import' ? { import: null } : { book: {} } }))
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('series checklist interface', () => {
  it('hides fully owned series, including omnibus contents, without hiding partial or empty checklists or writing data', async () => {
    const complete: ChecklistSeries = { ...data, id: 'complete', name: 'Complete Series', entries: data.entries.map(entry => ({ ...entry, work: { ...entry.work, editions: [{ id: `copy-${entry.id}`, title: entry.work.title, readingStatus: 'UNREAD', isbn13: null }] } })) };
    const empty: ChecklistSeries = { ...data, id: 'empty', name: 'Empty Series', entries: [] };
    fetcher.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [data, complete, empty] } : { import: null } }));
    render(<SeriesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Complete Series/ }));
    fireEvent.click(screen.getByLabelText('Hide fully owned series'));
    expect(screen.queryByRole('article', { name: 'Complete Series shelf' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Complete Series checklist' })).toBeNull();
    expect(screen.getByRole('article', { name: 'A Series shelf' })).toBeDefined();
    fireEvent.click(screen.getByLabelText('Show series with no owned books'));
    expect(screen.getByRole('article', { name: 'Empty Series shelf' })).toBeDefined();
    expect(screen.queryByRole('article', { name: 'Complete Series shelf' })).toBeNull();
    fireEvent.click(screen.getByLabelText('Hide fully owned series'));
    expect(screen.getByRole('article', { name: 'Complete Series shelf' })).toBeDefined();
    expect(fetcher.mock.calls.every(call => !call[1]?.method || call[1].method === 'GET')).toBe(true);
  });
  it('opens a linked checklist once and allows normal selection afterward', async () => {
    window.history.replaceState({}, '', '/series?series=series-one')
    render(<SeriesPage />)
    await screen.findByRole('region', { name: 'A Series checklist' })
    fireEvent.click(screen.getByRole('button', { name: /^A Series/ }))
    expect(screen.queryByRole('region', { name: 'A Series checklist' })).toBeNull()
  })
  it('opens the saved manifest import from a review link without selecting a series', async () => {
    window.history.replaceState({}, '', '/series?import=1')
    render(<SeriesPage />)
    await screen.findByRole('heading', { name: 'Import your verified collection' })
    expect(screen.queryByRole('region', { name: 'A Series checklist' })).toBeNull()
  })
  it('starts with no series selected', async () => {
    render(<SeriesPage />)
    const button = await screen.findByRole('button', { name: /A Series/ })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('region', { name: 'A Series checklist' })).toBeNull()
  })
  it('expands details immediately after the clicked series and collapses on a second click', async () => {
    const other = { ...data, id: 'series-two', name: 'Another Series', entries: [] }
    fetcher.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [data, other] } : url === '/api/library/sync' ? { authors: [] } : { import: null } }))
    render(<SeriesPage />)
    await screen.findByRole('button', { name: /A Series/ })
    fireEvent.click(screen.getByLabelText('Show series with no owned books'))
    const button = await screen.findByRole('button', { name: /Another Series/ })
    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('article', { name: 'Another Series shelf' }).contains(screen.getByRole('region', { name: 'Another Series checklist' }))).toBe(true)
    expect(screen.queryByRole('region', { name: 'A Series checklist' })).toBeNull()
    fireEvent.click(button)
    expect(screen.queryByRole('region', { name: 'Another Series checklist' })).toBeNull()
  })
  it('shows owned omnibus contents, missing works, and unknown years', async () => {
    render(<SeriesPage />)
    fireEvent.click(await screen.findByRole('button', { name: /A Series/ }))
    expect(within(screen.getByRole('region', { name: 'A Series checklist' })).getByText('First novella')).toBeDefined()
    expect(within(screen.getByRole('region', { name: 'A Series checklist' })).getByText('Second novel')).toBeDefined()
    expect(screen.getByText(/Year unknown/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'An Omnibus' }).getAttribute('href')).toBe('/library/book/edition')
  })
  it('filters missing works without changing ownership', async () => {
    render(<SeriesPage />); fireEvent.click(await screen.findByRole('button', { name: /A Series/ })); await screen.findByRole('region', { name: 'A Series checklist' })
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'missing' } })
    expect(within(screen.getByRole('region', { name: 'A Series checklist' })).queryByText('First novella')).toBeNull()
    expect(screen.getByRole('list', { name: 'Books in A Series' }).querySelectorAll('li')).toHaveLength(2)
    expect(within(screen.getByRole('region', { name: 'A Series checklist' })).getByText('Second novel')).toBeDefined()
    expect(fetcher.mock.calls.every(call => !call[1]?.method || call[1].method === 'GET')).toBe(true)
  })
  it('updates the physical edition reading status rather than the literary work', async () => {
    render(<SeriesPage />); fireEvent.click(await screen.findByRole('button', { name: /A Series/ })); await screen.findByRole('region', { name: 'A Series checklist' })
    fireEvent.click(screen.getByRole('button', { name: 'Manage checklist' }))
    fireEvent.change(screen.getByLabelText('Reading status for An Omnibus'), { target: { value: 'READING' } })
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/books/edition', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ readingStatus: 'READING' }) })))
  })
  it('offers existing-work membership and manual publication/order corrections', async () => {
    render(<SeriesPage />); fireEvent.click(await screen.findByRole('button', { name: /A Series/ })); await screen.findByRole('region', { name: 'A Series checklist' })
    fireEvent.click(screen.getByRole('button', { name: 'Manage checklist' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    expect(screen.getByLabelText('Original publication year')).toBeDefined()
    expect(screen.getByLabelText('Series position')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Look up metadata' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Review ownership for First novella' })).toBeDefined()
  })
})

it('searches by author or a title while retaining the whole matching shelf', async () => {
  render(<SeriesPage />)
  await screen.findByRole('button', { name: /A Series/ })
  for (const search of ['An Author', 'Second novel']) {
    fireEvent.change(screen.getByLabelText('Search series, authors or titles'), { target: { value: search } })
    expect(screen.getByRole('list', { name: 'Books in A Series' }).querySelectorAll('li')).toHaveLength(2)
  }
})

it('hides catalog-only series until requested', async () => {
  const missingOnly = { ...data, id: 'missing-only', name: 'Malazan short fiction', entries: [data.entries[1]] }
  fetcher.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [data, missingOnly] } : url === '/api/library/sync' ? { authors: [] } : { import: null } }))
  render(<SeriesPage />)
  await screen.findByRole('button', { name: /A Series/ })
  expect(screen.queryByRole('article', { name: 'Malazan short fiction shelf' })).toBeNull()
  fireEvent.click(screen.getByLabelText('Show series with no owned books'))
  expect(screen.getByRole('article', { name: 'Malazan short fiction shelf' })).toBeDefined()
})

it('derives visibility from owned books and removes legacy shelf tracking controls', async () => {
  const followed = { ...data, id: 'followed', name: 'Following Series', visibility: 'following', entries: [data.entries[1]] }
  const hidden = { ...data, id: 'hidden', name: 'Hidden Owned Series', visibility: 'hidden' }
  fetcher.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [followed, hidden] } : { import: null } }))
  render(<SeriesPage />)
  await screen.findByRole('article', { name: 'Hidden Owned Series shelf' })
  expect(screen.queryByRole('article', { name: 'Following Series shelf' })).toBeNull()
  expect(screen.queryByLabelText(/Shelf preference/)).toBeNull()
  expect(screen.queryByLabelText('Show hidden series')).toBeNull()
  fireEvent.click(screen.getByLabelText('Show series with no owned books'))
  expect(screen.getByRole('article', { name: 'Following Series shelf' })).toBeDefined()
  expect(fetcher.mock.calls.every(call => !call[1]?.method || call[1].method === 'GET')).toBe(true)
})
it('has a single contextual manager and regenerates drafts and writes for the selected series', async () => {
  const other = { ...data, id: 'series-two', name: 'Another Series', entries: [{ ...data.entries[0], id: 'other-entry', work: { ...data.entries[0].work, id: 'other-work', title: 'Other story' } }] }
  fetcher.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url === '/api/series' ? { series: [data, other] } : url === '/api/works' ? { work: { id: 'fresh-work' } } : { import: null } }))
  render(<SeriesPage />)
  const first = await screen.findByRole('button', { name: /^A Series/ })
  expect(screen.queryByRole('button', { name: 'Manage checklist' })).toBeNull()
  fireEvent.click(first)
  expect(screen.getAllByRole('button', { name: 'Manage checklist' })).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add entry' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Manage checklist' }))
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Draft for A' } })
  fireEvent.change(screen.getByLabelText('Position (optional)'), { target: { value: '0.5' } })
  fireEvent.change(screen.getByLabelText('Entry type'), { target: { value: 'NOVELLA' } })
  fireEvent.change(screen.getByLabelText('Filter entries'), { target: { value: 'missing' } })
  fireEvent.click(screen.getByRole('button', { name: 'Close manage checklist' }))
  expect(screen.getByText('Discard your changes?')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Draft for A')
  fireEvent.click(screen.getByRole('button', { name: 'Close manage checklist' })); fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  fireEvent.click(screen.getByRole('button', { name: /^Another Series/ }))
  expect(screen.getAllByRole('button', { name: 'Manage checklist' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Manage checklist' }))
  const manager = screen.getByRole('dialog', { name: 'Manage checklist' })
  expect(within(manager).getByText('Another Series')).toBeDefined()
  expect(within(manager).getByText('Other story')).toBeDefined()
  expect(within(manager).queryByText('First novella')).toBeNull()
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('Position (optional)') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('Entry type') as HTMLSelectElement).value).toBe('MAIN')
  expect((screen.getByLabelText('Filter entries') as HTMLSelectElement).value).toBe('all')
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'New B entry' } })
  fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'An Author' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }))
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/series/series-two/entries', expect.objectContaining({ method: 'POST', body: JSON.stringify({ workId: 'fresh-work', position: null, entryType: 'MAIN', isConfirmed: false }) })))
  await within(manager).findByText('Checklist entry added. Ownership has not changed.')
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('')
})
