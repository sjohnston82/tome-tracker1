import { z } from 'zod';
import { normalizeToIsbn13 } from '@/lib/books/isbn';
export const FIELDS = [
  ['title', 'Title'], ['authorName', 'Author'], ['isbn', 'ISBN'], ['readingStatus', 'Reading status'],
  ['publicationYear', 'Publication year'], ['publisher', 'Publisher'], ['seriesName', 'Series'], ['seriesNumber', 'Series number'], ['owned', 'Owned?'],
] as const;
export type Field = typeof FIELDS[number][0];
export type Mapping = Record<Field, number | null>;
export type WorkbookData = { fileName: string; hash: string; notes: string[]; sheets: { name: string; rows: string[][] }[] };
export const STATUSES = ['UNKNOWN', 'UNREAD', 'READING', 'READ', 'PAUSED', 'DNF'] as const;
export const rowSchema = z.object({ row: z.number().int().min(1).max(10001), title: z.string().max(500), authorName: z.string().max(250), isbn: z.string().max(80), readingStatus: z.string().max(100), publicationYear: z.string().max(100), publisher: z.string().max(250), seriesName: z.string().max(250), seriesNumber: z.string().max(100), owned: z.string().max(50), skip: z.boolean().default(false), match: z.string().uuid().nullable().default(null), createSeparate: z.boolean().default(false) }).strict();
export const draftSchema = z.object({ fileName: z.string().trim().min(1).max(250), hash: z.string().regex(/^[a-f0-9]{64}$/), sheet: z.string().max(250), rows: z.array(rowSchema).min(1).max(5000) }).strict().superRefine((value, ctx) => { if (new Set(value.rows.map(row => row.row)).size !== value.rows.length) ctx.addIssue({ code: 'custom', message: 'Duplicate source row numbers' }); });
export type Draft = z.infer<typeof draftSchema>;
export type DraftRow = Draft['rows'][number];
export class ExcelImportError extends Error { constructor(message: string, public status = 400) { super(message); } }
const aliases: Record<Field, string[]> = {
  title: ['title', 'book title', 'book', 'book name'], authorName: ['author', 'authors', 'author name', 'author(s)', 'writer'], isbn: ['isbn', 'isbn13', 'isbn-13', 'isbn 13', 'isbn10', 'isbn-10'], readingStatus: ['reading status', 'read status', 'status', 'exclusive shelf'], publicationYear: ['original publication year', 'publication year', 'year published', 'published year', 'year'], publisher: ['publisher'], seriesName: ['series', 'series name'], seriesNumber: ['series number', 'series order', 'book number', 'number in series'], owned: ['owned', 'ownership', 'i own this book', 'owned?'],
};
export function suggestExcelMapping(headers: string[]): Mapping {
  const names = headers.map(header => header.trim().toLowerCase());
  return Object.fromEntries(FIELDS.map(([field]) => { const index = names.findIndex(name => aliases[field].includes(name)); return [field, index < 0 ? null : index]; })) as Mapping;
}
export function suggestHeaderRow(rows: string[][]) {
  let best = 0, score = -1;
  rows.slice(0, 30).forEach((row, index) => { const mapping = suggestExcelMapping(row); const points = Object.values(mapping).filter(value => value !== null).length + (mapping.title !== null ? 5 : 0) + (mapping.authorName !== null ? 5 : 0); if (points > score) { score = points; best = index; } });
  return best;
}
export function mapExcelRows(rows: string[][], header: number, mapping: Mapping, defaultStatus: typeof STATUSES[number]): DraftRow[] {
  if (mapping.title === null || mapping.authorName === null) throw new ExcelImportError('Choose the Title and Author columns.');
  const selected = Object.values(mapping).filter((value): value is number => value !== null);
  if (new Set(selected).size !== selected.length) throw new ExcelImportError('Use a different column for each field.');
  return rows.slice(header + 1).flatMap((cells, index) => {
    if (!cells.some(value => value.trim())) return [];
    const values = Object.fromEntries(FIELDS.map(([field]) => [field, mapping[field] === null ? '' : cells[mapping[field]!] ?? ''])) as Record<Field, string>;
    return [{ ...values, readingStatus: values.readingStatus.trim() || defaultStatus, row: header + index + 2, skip: false, match: null, createSeparate: false }];
  });
}
export function normalizedExcelRow(row: DraftRow) {
  const issues: string[] = [];
  const title = row.title.trim(), authorName = row.authorName.trim();
  if (!title || !authorName) issues.push('Title and author are required.');
  const compact = row.isbn.trim().replace(/^['=]+|["']/g, '').replace(/[\s-]/g, '');
  const isbn13 = compact ? normalizeToIsbn13(compact) : null;
  if (compact && !isbn13) issues.push('ISBN is invalid or lost digits in Excel. Correct it or clear it.');
  const statusKey = row.readingStatus.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  const statuses: Record<string, typeof STATUSES[number]> = { paused: 'PAUSED', dnf: 'DNF', 'did not finish': 'DNF', read: 'READ', finished: 'READ', completed: 'READ', unread: 'UNREAD', 'to read': 'UNREAD', 'currently reading': 'READING', reading: 'READING', unknown: 'UNKNOWN', 'not read': 'UNREAD' };
  const readingStatus = statuses[statusKey];
  if (!readingStatus) issues.push('Choose Read, Unread, Currently reading or Unknown.');
  const yearText = row.publicationYear.trim();
  const publicationYear = yearText ? Number(/^\d{4}-\d{2}-\d{2}/.test(yearText) ? yearText.slice(0, 4) : yearText) : null;
  if (publicationYear !== null && (!Number.isInteger(publicationYear) || publicationYear < 1 || publicationYear > 9999)) issues.push('Enter a publication year from 1 to 9999, or clear it.');
  const numberText = row.seriesNumber.trim(), seriesNumber = numberText ? Number(numberText) : null;
  if (seriesNumber !== null && (!Number.isFinite(seriesNumber) || seriesNumber < 0 || seriesNumber > 99999.999)) issues.push('Enter a valid series number, or clear it.');
  const ownedText = row.owned.trim().toLowerCase();
  const unowned = ['no', 'false', '0', 'unowned', 'missing', 'not owned', 'wishlist'].includes(ownedText);
  if (ownedText && !unowned && !['yes', 'true', '1', 'owned'].includes(ownedText)) issues.push('Ownership must be Yes/Owned or No/Missing.');
  return { title, authorName, isbn13, readingStatus: readingStatus ?? 'UNKNOWN', publicationYear, publisher: row.publisher.trim() || null, seriesName: row.seriesName.trim() || null, seriesNumber, unowned, issues };
}
