import { createHash } from 'node:crypto';
import { draftSchema, rowSchema, ExcelImportError } from '../excel/model';
import { parseCSVText } from '../parser';
import { extractSeriesFromTitle } from '../goodreads';
import { z } from 'zod';
import { readingDetailsSchema } from './details';

export const goodreadsRow = rowSchema.extend({ destination: z.enum(['library', 'wishlist', 'reading', 'skip']), shelf: z.string().max(100), note: z.string().max(1000), readingFormat: z.enum(['PRINT','EBOOK','AUDIO']).optional(), readingAccess: z.enum(['LIBRARY','BORROWED','DIGITAL']).optional(), readingDetails: readingDetailsSchema.optional() });
export const goodreadsDraft = draftSchema.safeExtend({ sheet: z.literal('Goodreads'), rows: z.array(goodreadsRow).min(1).max(5000), includeReadingDetails: z.boolean().optional(), detailFields: z.object({ ratings: z.boolean(), reviews: z.boolean(), notes: z.boolean(), tags: z.boolean(), dates: z.boolean() }).strict().optional() });
export type GoodreadsDraft = z.infer<typeof goodreadsDraft>;
export type GoodreadsRow = GoodreadsDraft['rows'][number];
export async function parseGoodreads(text: string, fileName: string): Promise<GoodreadsDraft> {
  if (!/\.csv$/i.test(fileName)) throw new ExcelImportError('Choose the original Goodreads CSV export.');
  if (Buffer.byteLength(text) > 4_000_000) throw new ExcelImportError('Choose a CSV smaller than 4 MB.', 413);
  let parsed: Awaited<ReturnType<typeof parseCSVText>>;
  try { parsed = await parseCSVText(text); } catch { throw new ExcelImportError('This CSV could not be read. Download a fresh Goodreads export and upload it without editing it in Excel.'); }
  const columns = new Map(parsed.headers.map(header => [header.trim().toLowerCase(), header]));
  if (columns.size !== parsed.headers.length) throw new ExcelImportError('The export contains duplicate column names. Download a fresh copy from Goodreads.');
  if (!['title', 'author', 'book id', 'exclusive shelf'].every(header => columns.has(header))) throw new ExcelImportError('This does not look like a Goodreads export. Use My Books → Import and export → Export Library, then upload that CSV.');
  if (!parsed.rows.length || parsed.rows.length > 5000) throw new ExcelImportError('Import between 1 and 5,000 Goodreads rows at a time.');
  const rows = parsed.rows.map((raw, index): GoodreadsRow => {
    const get = (key: string) => (raw[columns.get(key) ?? ''] ?? '').trim();
    const title = extractSeriesFromTitle(get('title'));
    const shelf = get('exclusive shelf').toLowerCase();
    const status: Record<string, string> = { read: 'READ', 'currently-reading': 'READING', 'to-read': 'UNREAD', dnf: 'DNF', 'did-not-finish': 'DNF', paused: 'PAUSED' };
    const copies = get('owned copies'), owned = /^\d+$/.test(copies) && Number(copies) > 0;
    const notes = [];
    if (!status[shelf]) notes.push(`“${shelf || 'Blank shelf'}” is not a supported reading status; imported as Unknown unless you change it.`);
    if (Number(copies) > 1) notes.push('Goodreads records multiple owned copies. This row adds one edition; add distinct physical editions separately.');
    if (!owned && shelf !== 'to-read') notes.push('Not marked as owned in Goodreads. Choose My library only if you own a physical copy.');
    const readingDetails = readingDetailsSchema.parse({ sourceId: get('book id'), rating: get('my rating'), review: get('my review'), privateNotes: get('private notes'), shelves: get('bookshelves'), dateRead: get('date read'), dateAdded: get('date added'), readCount: get('read count'), pageCount: get('number of pages') });
    return { readingDetails, row: index + 2, title: title.cleanTitle, authorName: [get('author'), ...get('additional authors').split(',').map(name => name.trim())].filter(Boolean).join(' / '), isbn: get('isbn13') || get('isbn'), readingStatus: status[shelf] ?? 'UNKNOWN', publicationYear: get('original publication year') || get('year published'), publisher: get('publisher'), seriesName: title.seriesName ?? '', seriesNumber: title.seriesNumber?.toString() ?? '', owned: 'Yes', skip: false, match: null, createSeparate: false, destination: owned ? 'library' : shelf === 'to-read' ? 'wishlist' : 'skip', shelf, note: notes.join(' ') };
  });
  return goodreadsDraft.parse({ fileName, hash: createHash('sha256').update(text).digest('hex'), sheet: 'Goodreads', rows, includeReadingDetails: true });
}
