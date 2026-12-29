import { createHash } from 'node:crypto';
import { ownershipIdentity } from '@/lib/series/catalog-view';
import { normalizedExcelRow, type Draft } from './model';
export type ExistingExcelBook = { id: string; title: string; author: { name: string }; isbn13: string | null; importKey: string | null; readingStatus: string; publicationYear: number | null; publisher: string | null; seriesName: string | null; seriesNumber: number | null; updatedAt: Date };
export type ExcelReportRow = { row: number; action: 'add' | 'reuse' | 'skip' | 'duplicate' | 'review'; messages: string[]; candidates: { id: string; title: string; authorName: string; readingStatus: string }[] };
export type ExcelReport = { token: string; ready: boolean; applied: boolean; rows: ExcelReportRow[]; summary: { sourceRows: number; add: number; reuse: number; skipped: number; duplicates: number; review: number; expectedStatuses: Record<string, number> }; actualOwned?: number; actualStatuses?: Record<string, number>; reconciled?: boolean };
export const excelKey = (row: ReturnType<typeof normalizedExcelRow>) => 'xlsx:' + createHash('sha256').update(JSON.stringify([ownershipIdentity(row.title, row.authorName), row.isbn13])).digest('hex');
export function planExcelImport(draft: Draft, books: ExistingExcelBook[], ledger: Record<string, string>) {
  const identities = new Map<string, { row: number; isbn: string | null }>();
  const isbns = new Map<string, { row: number; identity: string }>();
  const seen = new Map<string, { row: number; status: string; year: number | null }>(), claimed = new Map<string, { row: number; status: string }>();
  const summary: ExcelReport['summary'] = { sourceRows: draft.rows.length, add: 0, reuse: 0, skipped: 0, duplicates: 0, review: 0, expectedStatuses: { PAUSED: 0, DNF: 0, READ: 0, UNREAD: 0, READING: 0, UNKNOWN: 0 } };
  const actions = draft.rows.map(source => {
    const value = normalizedExcelRow(source), key = excelKey(value);
    const result: ExcelReportRow = { row: source.row, action: 'review', messages: [], candidates: [] };
    let existingId: string | null = null, duplicateOf: number | null = null;
    if (source.skip || value.unowned) { result.action = 'skip'; result.messages.push(value.unowned ? 'Not owned: excluded from physical books. No missing works or series are created from this worksheet.' : 'Skipped by you.'); }
    else if (value.issues.length) result.messages.push(...value.issues);
    else if (seen.has(key)) {
      const prior = seen.get(key)!;
      if (prior.year !== null && value.publicationYear !== null && prior.year !== value.publicationYear) result.messages.push(`Duplicate of row ${prior.row} with conflicting publication years. Correct the year or skip a row.`);
      else if (prior.status !== value.readingStatus) result.messages.push(`Duplicate of row ${prior.row} with a different reading status. Correct one status or skip a row.`);
      else { result.action = 'duplicate'; duplicateOf = prior.row; result.messages.push(`Identical physical book already represented by row ${prior.row}; counted once.`); }
    } else if (value.isbn13 && isbns.has(value.isbn13) && isbns.get(value.isbn13)!.identity !== ownershipIdentity(value.title, value.authorName)) {
      result.messages.push(`ISBN is also used by row ${isbns.get(value.isbn13)!.row} with a different title or author. Correct or skip one row.`);
    } else if (identities.has(ownershipIdentity(value.title, value.authorName)) && (!value.isbn13 || !identities.get(ownershipIdentity(value.title, value.authorName))!.isbn) && !source.createSeparate) {
      result.messages.push('Another row has the same title and author but an ISBN is missing. Correct the ISBN, skip the repeated row, or explicitly add a separate physical edition.');
    } else {
      identities.set(ownershipIdentity(value.title, value.authorName), { row: source.row, isbn: value.isbn13 });
      seen.set(key, { row: source.row, status: value.readingStatus, year: value.publicationYear });
      if (value.isbn13) isbns.set(value.isbn13, { row: source.row, identity: ownershipIdentity(value.title, value.authorName) });
      const pinned = books.find(book => book.importKey === key || book.id === ledger[key]);
      const candidates = pinned ? [pinned] : books.filter(book => (value.isbn13 && book.isbn13 === value.isbn13) || ownershipIdentity(book.title, book.author.name) === ownershipIdentity(value.title, value.authorName));
      result.candidates = candidates.slice(0, 10).map(book => ({ id: book.id, title: book.title, authorName: book.author.name, readingStatus: book.readingStatus }));
      const selected = source.match ? candidates.find(book => book.id === source.match) : null;
      const single = candidates.length === 1 ? candidates[0] : null;
      const isbnConflict = !!single && !!value.isbn13 && !!single.isbn13 && value.isbn13 !== single.isbn13;
      const titleConflict = !!single && ownershipIdentity(single.title, single.author.name) !== ownershipIdentity(value.title, value.authorName);
      const existing = pinned ?? selected ?? (!source.createSeparate && single && !isbnConflict && !titleConflict ? single : null);
      if (source.match && !selected && !pinned) result.messages.push('Your selected edition is no longer an eligible match. Preview again.');
      else if (existing) {
        existingId = existing.id;
        const prior = claimed.get(existing.id);
        if (prior && prior.status !== value.readingStatus) result.messages.push(`Rows ${prior.row} and ${source.row} target one physical copy with different statuses. Correct or skip one row.`);
        else if (prior) { result.action = 'duplicate'; duplicateOf = prior.row; result.messages.push(`The same physical copy is represented by row ${prior.row}; counted once.`); }
        else {
          claimed.set(existing.id, { row: source.row, status: value.readingStatus }); result.action = 'reuse';
          if (existing.readingStatus !== value.readingStatus) result.messages.push(`Reading status differs: library ${existing.readingStatus}, sheet ${value.readingStatus}. Library status is kept.`);
          if (existing.title !== value.title || existing.author.name !== value.authorName || existing.publicationYear !== value.publicationYear || existing.isbn13 !== value.isbn13 || existing.publisher !== value.publisher || existing.seriesName !== value.seriesName || existing.seriesNumber !== value.seriesNumber) result.messages.push('Existing title, author, ISBN, year, publisher, series and covers are kept; source values remain in the saved import record.');
        }
      } else if (!candidates.length || (source.createSeparate && !candidates.some(book => value.isbn13 && book.isbn13 === value.isbn13))) { result.action = 'add'; if (candidates.length) result.messages.push('Additional physical edition explicitly selected.'); }
      else result.messages.push(candidates.some(book => value.isbn13 && book.isbn13 === value.isbn13) ? 'This ISBN matches an existing copy, but metadata differs. Choose that copy to keep its details, or correct/skip this row.' : 'An existing title matches. Choose a copy to reuse, explicitly add an additional edition, or skip this row.');
    }
    if (result.action === 'add') summary.add++;
    if (result.action === 'reuse') summary.reuse++;
    if (result.action === 'skip') summary.skipped++;
    if (result.action === 'duplicate') summary.duplicates++;
    if (result.action === 'review') summary.review++;
    if (result.action === 'add' || result.action === 'reuse') summary.expectedStatuses[value.readingStatus]++;
    return { source, value, key, existingId, duplicateOf, result };
  });
  return { actions, summary, ready: summary.review === 0 && summary.add + summary.reuse > 0 };
}
export const libraryFingerprint = (books: ExistingExcelBook[]) => createHash('sha256').update(JSON.stringify([...books].sort((a, b) => a.id.localeCompare(b.id)).map(book => [book.id, book.updatedAt, book.title, book.author.name, book.isbn13, book.readingStatus, book.importKey]))).digest('hex');
