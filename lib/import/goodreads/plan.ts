import type { DetailReport } from './details';
import { normalizedExcelRow, type DraftRow } from '../excel/model';
import { planExcelImport, libraryFingerprint, type ExistingExcelBook, type ExcelReportRow } from '../excel/plan';
import type { GoodreadsDraft } from './model';
import { wishlistIdentity } from '@/lib/wishlist/validation';
import { createHash } from 'node:crypto';
export type ExistingWish = { id: string; title: string; authorName: string; identity: string; isbn13: string | null; updatedAt: Date };
export type GoodreadsReport = { token: string; applied: boolean; ready: boolean; rows: (ExcelReportRow & { destination: string })[]; summary: { library: number; wishlist: number; reused: number; skipped: number; duplicates: number; review: number; statuses: Record<string, number> }; actualStatuses?: Record<string, number>; details?: DetailReport; actualDetails?: DetailReport };
export const goodreadsVersion = (books: ExistingExcelBook[], wishes: ExistingWish[], links: Record<string, string>, detailsVersion = '') => createHash('sha256').update(JSON.stringify([libraryFingerprint(books), [...wishes].sort((a,b) => a.id.localeCompare(b.id)).map(item => [item.id, item.updatedAt]), Object.entries(links).sort(([a], [b]) => a.localeCompare(b)), ...(detailsVersion ? [detailsVersion] : [])])).digest('hex');
export function planGoodreads(draft: GoodreadsDraft, books: ExistingExcelBook[], wishes: ExistingWish[], links: Record<string, string>) {
  const physical = planExcelImport({ ...draft, rows: draft.rows.filter(row => row.destination === 'library').map(({ destination: _d, shelf: _s, note: _n, ...row }): DraftRow => ({ ...row, owned: 'Yes', skip: false })) }, books, links);
  const summary: GoodreadsReport['summary'] = { library: physical.summary.add, wishlist: 0, reused: physical.summary.reuse, skipped: 0, duplicates: physical.summary.duplicates, review: physical.summary.review, statuses: physical.summary.expectedStatuses };
  const wishlistAdds: { row: number; value: ReturnType<typeof normalizedExcelRow>; identity: string }[] = [];
  const seen = new Set<string>();
  const seenIsbns = new Map<string, string>();
  const rows = draft.rows.map(source => {
    if (source.destination === 'library') return { ...physical.actions.find(action => action.source.row === source.row)!.result, destination: 'library' };
    const result: GoodreadsReport['rows'][number] = { row: source.row, destination: source.destination, action: 'skip', messages: [], candidates: [] };
    if (source.destination === 'skip') { summary.skipped++; result.messages.push('Left out of this import. Your existing records are unchanged.'); return result; }
    const value = normalizedExcelRow({ ...source, readingStatus: 'UNKNOWN', owned: 'No' }), identity = wishlistIdentity(value.title, value.authorName);
    const matches = [...books.map(book => ({ title: book.title, authorName: book.author.name, isbn13: book.isbn13 })), ...wishes].filter(book => (value.isbn13 && book.isbn13 === value.isbn13) || wishlistIdentity(book.title, book.authorName) === identity);
    if (value.issues.length || matches.some(book => value.isbn13 && book.isbn13 === value.isbn13 && wishlistIdentity(book.title, book.authorName) !== identity) || (value.isbn13 && seenIsbns.has(value.isbn13) && seenIsbns.get(value.isbn13) !== identity)) {
      result.action = 'review'; result.messages = value.issues.length ? value.issues : ['This ISBN belongs to a different title or author. Correct the row or skip it.']; summary.review++;
    } else if (matches.length) { result.action = 'reuse'; result.messages.push('Already in your library or wishlist. The saved record is kept without changes.'); summary.reused++; }
    else if (seen.has(identity) || (value.isbn13 && seen.has(value.isbn13))) { result.action = 'duplicate'; result.messages.push('Repeated wishlist entry; counted once.'); summary.duplicates++; }
    else { result.action = 'add'; seen.add(identity); if (value.isbn13) { seen.add(value.isbn13); seenIsbns.set(value.isbn13, identity); } wishlistAdds.push({ row: source.row, value, identity }); summary.wishlist++; }
    return result;
  });
  // A title deliberately sent to My library should never also become a new
  // wishlist entry in the same import.
  for (const item of [...wishlistAdds]) if (physical.actions.some(action => ['add', 'reuse'].includes(action.result.action) && ((item.value.isbn13 && action.value.isbn13 === item.value.isbn13) || wishlistIdentity(action.value.title, action.value.authorName) === item.identity))) {
    wishlistAdds.splice(wishlistAdds.indexOf(item), 1); summary.wishlist--;
    const row = rows.find(row => row.row === item.row)!;
    if (physical.actions.some(action => ['add', 'reuse'].includes(action.result.action) && item.value.isbn13 && action.value.isbn13 === item.value.isbn13 && wishlistIdentity(action.value.title, action.value.authorName) !== item.identity)) {
      summary.review++; row.action = 'review'; row.messages = ['This ISBN is used for a different physical book in this import. Correct the ISBN or skip the row.'];
    } else { summary.duplicates++; row.action = 'duplicate'; row.messages = ['This book is included in My library in this import; it will not also be added to the wishlist.']; }
  }
  const sourceIds = new Map<string, string>();
  for (const source of draft.rows.filter(row => row.destination === 'library' && row.readingDetails?.sourceId)) {
    const key = source.readingDetails!.sourceId, action = physical.actions.find(action => action.source.row === source.row);
    if (!action) continue;
    const previous = sourceIds.get(key);
    if (previous && previous !== action.key) { const result = rows.find(row => row.row === source.row)!; if (result.action !== 'review') summary.review++; result.action = 'review'; result.messages.push('This Goodreads book ID refers to conflicting physical editions. Correct or skip this row; the importer will not choose one.'); }
    sourceIds.set(key, action.key);
  }
  return { physical, wishlistAdds, rows, summary, ready: summary.review === 0 && summary.library + summary.wishlist + summary.reused > 0 };
}
