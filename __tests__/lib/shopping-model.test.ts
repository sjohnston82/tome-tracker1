import { describe, expect, it } from 'vitest';
import { buildShoppingItems, searchShoppingBooks, type ShoppingBook } from '@/lib/shopping/model';
import type { ChecklistEntry, ChecklistSeries } from '@/lib/series/checklist';
const book: ShoppingBook = { id: 'copy', title: 'Collected Novellas', authorName: 'A Writer', isbn13: '9780553579901', isbn10: '0553579908', coverUrl: null, readingStatus: 'READ', includedTitles: ['The Small Story'] };
const entry = (id: string, title: string, owned = false): ChecklistEntry => ({ id, position: 2, entryType: 'MAIN', isConfirmed: true, work: { id, title, authorName: 'A Writer', publicationYear: 2000, editions: owned ? [{ id: book.id, title: book.title, readingStatus: 'READ', isbn13: book.isbn13 }] : [], containedIn: [] } });
const shelf = (id: string, entries: ChecklistEntry[], visibility: ChecklistSeries['visibility'] = 'automatic'): ChecklistSeries => ({ id, name: id, description: null, visibility, entries });
const wish = (title = 'Missing Novel') => ({ id: 'wish', version: 2, title, authorName: 'Writer, A', isbn13: null, coverUrl: null, publicationYear: 2000, note: 'From a video' });
describe('combined shopping list', () => {
  it('merges a wishlist title and overlapping series without losing notes or memberships', () => {
    const result = buildShoppingItems([wish()], [shelf('Series A', [entry('work', 'The Missing Novel'), entry('owned', 'Owned anchor', true)]), shelf('Series B', [entry('work', 'The Missing Novel'), entry('owned', 'Owned anchor', true)])], []);
    expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ wishlist: { id: 'wish', version: 2 }, workId: 'work', note: 'From a video' }); expect(result[0].series.map(link => link.name)).toEqual(['Series A', 'Series B']);
  });
  it('ignores retired shelf choices and only includes series with an owned entry', () => {
    const result = buildShoppingItems([], [shelf('hidden', [entry('hidden', 'Hidden'), entry('owned', 'Owned anchor', true)], 'hidden'), shelf('automatic', [entry('catalog', 'Catalog only')], 'automatic'), shelf('followed', [entry('followed', 'Wanted')])], []);
    expect(result.map(item => item.title)).toEqual(['Hidden']);
  });
  it('includes missing entries from an automatic series when another entry is owned', () => {
    expect(buildShoppingItems([], [shelf('owned series', [entry('owned', 'Owned Novel', true), entry('missing', 'Missing')], 'automatic')], [book]).map(item => item.title)).toEqual(['Missing']);
  });
  it('recognizes omnibus contents as owned and retains the wishlist note without marking another copy missing', () => {
    const content = entry('content', 'The Small Story'); content.work.containedIn = [{ book: { id: book.id, title: book.title, readingStatus: 'READ', isbn13: book.isbn13 } }];
    const result = buildShoppingItems([wish('The Small Story')], [shelf('novellas', [content])], [book]);
    expect(result).toHaveLength(1); expect(result[0].ownedBookId).toBe(book.id);
    expect(searchShoppingBooks([book], 'Small Story')).toEqual([book]);
  });
  it('keeps explicitly separate and split-volume works distinct', () => {
    const one = entry('one', 'Same Title'), two = entry('two', 'Same Title'); one.keepSeparate = two.keepSeparate = true;
    const result = buildShoppingItems([wish('Same Title')], [shelf('special', [one, two, entry('p1', 'A Novel, Part 1'), entry('p2', 'A Novel, Part 2'), entry('owned', 'Owned anchor', true)])], []);
    expect(result).toHaveLength(5); expect(result.find(item => item.wishlist)?.workId).toBeNull(); expect(result.find(item => item.wishlist)?.needsReview).toBe(true);
  });
  it('keeps a series work missing when its ownership match was explicitly rejected', () => {
    const physical = { ...book, title: 'The Small Story' };
    const result = buildShoppingItems([], [shelf('reviewed', [entry('separate-work', 'The Small Story'), entry('owned', 'Owned anchor', true)])], [physical]);
    expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ ownedBookId: null, needsReview: true });
  });
  it('normalizes printed ISBN10 for ownership checks and treats an empty query as no search', () => {
    expect(searchShoppingBooks([book], '0-553-57990-8')).toEqual([book]); expect(searchShoppingBooks([book], '')).toEqual([]); expect(searchShoppingBooks([book], 'Different novel')).toEqual([]);
  });
});
