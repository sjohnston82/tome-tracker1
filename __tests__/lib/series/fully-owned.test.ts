import { describe, expect, it } from 'vitest';
import { isSeriesFullyOwned, type ChecklistSeries, type EditionSummary } from '@/lib/series/checklist';
const book: EditionSummary = { id: 'omnibus', title: 'Omnibus', readingStatus: 'UNREAD', isbn13: null };
const entry = (id: string) => ({ id, position: null, entryType: 'MAIN', isConfirmed: false, work: { id, title: id, authorName: 'An Author', publicationYear: null, editions: [] as EditionSummary[], containedIn: [] as { book: EditionSummary }[] } });
const series = (entries: ChecklistSeries['entries']): ChecklistSeries => ({ id: 'series', name: 'Series', description: null, entries });
describe('fully owned series', () => {
  it('counts physical editions and omnibus contents regardless of reading status', () => {
    expect(isSeriesFullyOwned(series([{ ...entry('first'), work: { ...entry('first').work, editions: [book] } }, { ...entry('second'), work: { ...entry('second').work, containedIn: [{ book }] } }]))).toBe(true);
  });
  it('keeps an empty checklist and any series with a missing entry visible', () => {
    expect(isSeriesFullyOwned(series([]))).toBe(false);
    expect(isSeriesFullyOwned(series([{ ...entry('owned'), work: { ...entry('owned').work, editions: [book] } }, entry('forthcoming')]))).toBe(false);
    expect(isSeriesFullyOwned(series([entry('missing')]))).toBe(false);
  });
});
