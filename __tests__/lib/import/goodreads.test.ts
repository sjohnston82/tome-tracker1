// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseGoodreads } from '@/lib/import/goodreads/model';
import { planGoodreads } from '@/lib/import/goodreads/plan';
import { extractSeriesFromTitle } from '@/lib/import/goodreads';
import { goodreadsCSV } from '../../fixtures/goodreads';
import { readFileSync } from 'node:fs';
const draft = () => parseGoodreads(goodreadsCSV(), 'goodreads.csv');
describe('Goodreads parsing and safe import planning', () => {
  it('previews the downloadable mock export with the documented ownership, wishlist and status counts', async () => {
    const text = readFileSync('examples/goodreads/mock-goodreads.csv', 'utf8');
    const input = await parseGoodreads(text, 'mock-goodreads.csv'), plan = planGoodreads(input, [], [], {});
    expect(input.rows).toHaveLength(9);
    expect(plan.summary).toEqual({ library: 5, wishlist: 1, reused: 0, skipped: 1, duplicates: 2, review: 0, statuses: { PAUSED: 0, DNF: 1, READ: 2, UNREAD: 1, READING: 1, UNKNOWN: 0 } });
    expect(plan.ready).toBe(true);
    expect(input.rows.every(row => row.title.startsWith('[TOME TEST]'))).toBe(true);
    expect(input.rows[1].authorName.split(' / ')).toHaveLength(3);
    expect(input.rows[8].title).toBe('[TOME TEST] Three Stories (Collected Edition)');
  });
  it('keeps confirmation blocked for the downloadable invalid-ISBN example until it is corrected', async () => {
    const input = await parseGoodreads(readFileSync('examples/goodreads/mock-goodreads-needs-review.csv', 'utf8'), 'mock-goodreads-needs-review.csv');
    const invalid = planGoodreads(input, [], [], {});
    expect(invalid.ready).toBe(false); expect(invalid.summary).toMatchObject({ library: 1, wishlist: 0, review: 1 });
    input.rows[1].isbn = '';
    const corrected = planGoodreads(input, [], [], {});
    expect(corrected.ready).toBe(true); expect(corrected.summary).toMatchObject({ library: 1, wishlist: 1, review: 0 });
  });
  it('recognizes real export columns, quoted ISBNs, statuses, ownership and wishlist destinations', async () => {
    const input = await draft();
    expect(input.rows.map(row => row.destination)).toEqual(['library', 'wishlist', 'skip', 'library', 'library']);
    expect(input.rows.map(row => row.readingStatus)).toEqual(['READ', 'UNREAD', 'READ', 'READING', 'DNF']);
    expect(input.rows[0]).toMatchObject({ title: 'First Book', seriesName: 'A Series', seriesNumber: '0', publicationYear: '1952' });
    expect(input.rows[3]).toMatchObject({ title: 'Current Book (Illustrated Edition)', publicationYear: '2005' });
    expect(input.rows[4].note).toBe('');
    const plan = planGoodreads(input, [], [], {});
    expect(plan.summary).toMatchObject({ library: 3, wishlist: 1, skipped: 1, review: 0, statuses: { PAUSED: 0, DNF: 1, READ: 1, READING: 1, UNKNOWN: 0, UNREAD: 0 } });
    expect(plan.physical.actions[0].value.isbn13).toBe('9780553579901');
    expect(plan.ready).toBe(true);
  });
  it('only extracts explicit numbered series and keeps meaningful title parentheses', () => {
    expect(extractSeriesFromTitle('A Book (Series #1.5)')).toEqual({ cleanTitle: 'A Book', seriesName: 'Series', seriesNumber: 1.5 });
    expect(extractSeriesFromTitle('A Book (Expanded Edition)')).toEqual({ cleanTitle: 'A Book (Expanded Edition)' });
  });
  it('keeps additional authors separate so their names are not mistaken for surname-first notation', async () => {
    const input = await parseGoodreads('Book Id,Title,Author,Additional Authors,Exclusive Shelf,Owned Copies\n1,Novel,Arthur C. Clarke,"Gentry Lee, Larry Niven",read,1', 'goodreads.csv');
    expect(input.rows[0].authorName).toBe('Arthur C. Clarke / Gentry Lee / Larry Niven');
  });
  it('reuses existing records and preserves manually corrected metadata and reading status', async () => {
    const input = await draft(), existing = { id: 'book', title: 'First Book', author: { name: 'A Writer' }, isbn13: '9780553579901', readingStatus: 'READING', importKey: null, publicationYear: 2000, publisher: 'My Press', seriesName: null, seriesNumber: null, updatedAt: new Date() };
    const plan = planGoodreads(input, [existing], [], {});
    expect(plan.physical.actions[0].result.action).toBe('reuse');
    expect(plan.physical.actions[0].result.messages.join(' ')).toContain('Library status is kept');
    expect(existing.publicationYear).toBe(2000);
  });
  it('counts repeated wishlist rows once and prevents conflicting ISBNs from being hidden as duplicates', async () => {
    const input = await draft(), wish = input.rows[1]; input.rows = [wish, { ...wish, row: 99 }];
    expect(planGoodreads(input, [], [], {}).summary).toMatchObject({ wishlist: 1, duplicates: 1 });
    input.rows[1].title = 'Different Book';
    expect(planGoodreads(input, [], [], {}).summary).toMatchObject({ wishlist: 1, review: 1 });
  });
  it('never adds a new wishlist duplicate of a physical book included in the same file', async () => {
    const input = await draft(), owned = input.rows[0]; input.rows = [owned, { ...owned, row: 99, destination: 'wishlist' }];
    expect(planGoodreads(input, [], [], {}).summary).toMatchObject({ library: 1, wishlist: 0, duplicates: 1 });
    input.rows[1].title = 'Different Book';
    expect(planGoodreads(input, [], [], {}).summary.review).toBe(1);
  });
  it('rejects wrong files, broken CSVs and oversized exports with actionable messages', async () => {
    await expect(parseGoodreads('Title,Author\nBook,Writer', 'books.csv')).rejects.toThrow('Goodreads export');
    await expect(parseGoodreads(goodreadsCSV(), 'books.xlsx')).rejects.toThrow('CSV');
    await expect(parseGoodreads('x'.repeat(4_000_001), 'books.csv')).rejects.toThrow('4 MB');
    await expect(parseGoodreads('"broken', 'books.csv')).rejects.toThrow('could not be read');
  });
});
