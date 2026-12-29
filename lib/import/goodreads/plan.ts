import { normalizeReadingDetails } from './details';
import { ownershipIdentity } from '@/lib/series/catalog-view';
import type { DetailReport } from './details';
import { normalizedExcelRow, type DraftRow } from '../excel/model';
import { planExcelImport, libraryFingerprint, type ExistingExcelBook, type ExcelReportRow } from '../excel/plan';
import type { GoodreadsDraft } from './model';
import { wishlistIdentity } from '@/lib/wishlist/validation';
import { createHash } from 'node:crypto';
export type ExistingWish = { id: string; title: string; authorName: string; identity: string; isbn13: string | null; updatedAt: Date };
export type GoodreadsReport = { token: string; applied: boolean; ready: boolean; rows: (ExcelReportRow & { destination: string })[]; summary: { library: number; wishlist: number; reading?: number; reused: number; skipped: number; duplicates: number; review: number; statuses: Record<string, number> }; actualStatuses?: Record<string, number>; details?: DetailReport; actualDetails?: DetailReport };
export const goodreadsVersion = (books: ExistingExcelBook[], wishes: ExistingWish[], links: Record<string, string>, detailsVersion = '') => createHash('sha256').update(JSON.stringify([libraryFingerprint(books), [...wishes].sort((a,b) => a.id.localeCompare(b.id)).map(item => [item.id, item.updatedAt]), Object.entries(links).sort(([a], [b]) => a.localeCompare(b)), ...(detailsVersion ? [detailsVersion] : [])])).digest('hex');
export function planGoodreads(draft: GoodreadsDraft, books: ExistingExcelBook[], wishes: ExistingWish[], links: Record<string, string>, readingItems: { id: string; importKey: string | null; format: string; access: string; work: { title: string; authorName: string } }[] = [], works: { id: string; title: string; authorName: string }[] = []) {
  const physical = planExcelImport({ ...draft, rows: draft.rows.filter(row => row.destination === 'library').map(({ destination: _d, shelf: _s, note: _n, ...row }): DraftRow => ({ ...row, owned: 'Yes', skip: false })) }, books, links);
  const summary: GoodreadsReport['summary'] = { library: physical.summary.add, wishlist: 0, reused: physical.summary.reuse, skipped: 0, duplicates: physical.summary.duplicates, review: physical.summary.review, statuses: physical.summary.expectedStatuses };
  const wishlistAdds: { row: number; value: ReturnType<typeof normalizedExcelRow>; identity: string }[] = [];
  const readingActions: { row: number; existingId: string | null; importKey: string }[] = [];
  const readingSeen = new Set<string>();
  const seen = new Set<string>();
  const seenIsbns = new Map<string, string>();
  const rows = draft.rows.map(source => {
    if (source.destination === 'library') return { ...physical.actions.find(action => action.source.row === source.row)!.result, destination: 'library' };
    const result: GoodreadsReport['rows'][number] = { row: source.row, destination: source.destination, action: 'skip', messages: [], candidates: [] };
    if (source.destination === 'skip') { summary.skipped++; result.messages.push('Left out of this import. Your existing records are unchanged.'); return result; }
    if (source.destination === 'reading') {
      summary.reading ??= 0;
      const value = normalizedExcelRow({ ...source, owned: 'No' }), format = source.readingFormat ?? 'PRINT', access = source.readingAccess ?? 'LIBRARY';
      const identity = ownershipIdentity(value.title, value.authorName), key = JSON.stringify([identity, format, access]);
      const importKey = `goodreads:${source.readingDetails?.sourceId || createHash('sha256').update(key).digest('hex')}`;
      const matches = readingItems.filter(item => item.importKey === importKey || (item.format === format && item.access === access && ownershipIdentity(item.work.title, item.work.authorName) === identity));
      if (value.issues.length || matches.length > 1 || (!matches.length && works.filter(work => ownershipIdentity(work.title, work.authorName) === identity).length > 1)) { result.action = 'review'; result.messages = value.issues.length ? value.issues : ['More than one reading record or catalog work matches. Resolve the ambiguity or skip this row.']; summary.review++; }
      else if (readingSeen.has(key) || readingSeen.has(importKey)) { result.action = 'duplicate'; result.messages.push('Repeated other-reading entry; counted once.'); summary.duplicates++; }
      else { result.action = matches.length ? 'reuse' : 'add'; if (matches.length) summary.reused++; else summary.reading++; readingSeen.add(key); readingSeen.add(importKey); readingActions.push({ row: source.row, existingId: matches[0]?.id ?? null, importKey }); result.messages.push('Separate reading record only. No owned physical copy will be added; existing reading history and opinions are kept.'); }
      return result;
    }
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
  const markReadingReview = (row: number, message: string) => { const result = rows.find(result => result.row === row)!; if (result.action !== 'review') summary.review++; result.action = 'review'; result.messages.push(message); };
  const readingSources = new Map<string, { row: number; key: string }>();
  for (const source of draft.rows.filter(row => row.destination === 'reading')) {
    const identity = ownershipIdentity(source.title, source.authorName), key = JSON.stringify([identity, source.readingFormat ?? 'PRINT', source.readingAccess ?? 'LIBRARY']);
    if (physical.actions.some(action => ['add','reuse'].includes(action.result.action) && ownershipIdentity(action.value.title, action.value.authorName) === identity)) markReadingReview(source.row, 'This work is also being imported as an owned copy. Choose one destination for its exported history to avoid duplicate completions.');
    const id = source.readingDetails?.sourceId;
    if (id) { const prior = readingSources.get(id); if (prior && prior.key !== key) { markReadingReview(source.row, 'The same Goodreads ID has conflicting titles or reading formats. Review both rows.'); markReadingReview(prior.row, 'The same Goodreads ID has conflicting titles or reading formats. Review both rows.'); } else readingSources.set(id, { row: source.row, key }); }
    const peers = draft.rows.filter(peer => peer.destination === 'reading' && peer.row !== source.row && ownershipIdentity(peer.title, peer.authorName) === identity);
    if (draft.includeReadingDetails !== false && source.readingDetails) {
      const opinion = (raw: NonNullable<typeof source.readingDetails>) => { const value = normalizeReadingDetails(raw); return JSON.stringify([draft.detailFields?.ratings === false ? null : value.rating, draft.detailFields?.reviews === false ? '' : value.review]); };
      if (peers.some(peer => peer.readingDetails && opinion(peer.readingDetails) !== opinion(source.readingDetails!))) markReadingReview(source.row, 'These rows disagree about the shared work rating/review. Correct or skip the conflicting source rows.');
      if (peers.some(peer => (peer.readingFormat ?? 'PRINT') === (source.readingFormat ?? 'PRINT') && (peer.readingAccess ?? 'LIBRARY') === (source.readingAccess ?? 'LIBRARY') && peer.readingDetails && JSON.stringify([draft.detailFields?.dates === false ? '' : peer.readingDetails.dateRead, draft.detailFields?.notes === false ? '' : peer.readingDetails.privateNotes]) !== JSON.stringify([draft.detailFields?.dates === false ? '' : source.readingDetails!.dateRead, draft.detailFields?.notes === false ? '' : source.readingDetails!.privateNotes]))) markReadingReview(source.row, 'Repeated reading records disagree about dates or private notes. Review them rather than choosing one silently.');
    }
  }
  return { physical, wishlistAdds, readingActions: readingActions.filter(action => rows.find(row => row.row === action.row)!.action !== 'review'), rows, summary, ready: summary.review === 0 && summary.library + summary.wishlist + summary.reused + (summary.reading ?? 0) > 0 };
}
