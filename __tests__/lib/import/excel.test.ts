// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { excelFixture } from '../../fixtures/excel';
import { readExcelUpload } from '@/lib/import/excel/reader';
import { mapExcelRows, suggestExcelMapping, suggestHeaderRow, normalizedExcelRow, type DraftRow, type Draft } from '@/lib/import/excel/model';
import { planExcelImport, excelKey, type ExistingExcelBook } from '@/lib/import/excel/plan';
const row = (changes: Partial<DraftRow> = {}): DraftRow => ({ row: 2, title: 'A Novel', authorName: 'A Writer', isbn: '', readingStatus: 'Read', publicationYear: '2000', publisher: '', seriesName: '', seriesNumber: '', owned: '', skip: false, match: null, createSeparate: false, ...changes });
const draft = (rows: DraftRow[]): Draft => ({ fileName: 'Books.xlsx', hash: 'a'.repeat(64), sheet: 'Collection', rows });
const book: ExistingExcelBook = { id: '11111111-1111-4111-8111-111111111111', title: 'A Novel', author: { name: 'A Writer' }, importKey: null, isbn13: null, readingStatus: 'READING', publicationYear: 1999, publisher: null, seriesName: null, seriesNumber: null, updatedAt: new Date() };
describe('Excel reading and mapped data', () => {
  it('reads multiple actual XLSX sheets, Unicode, blank rows and numeric ISBNs', async () => {
    const result = await readExcelUpload(excelFixture([{ name: 'Summary', rows: [['Notes']] }, { name: 'Collection', rows: [['Books I own'], [], ['Title', 'Author', 'ISBN'], ['A Novel & More', 'Zoë Writer', 9780451187840]] }]), 'Books.xlsx');
    expect(result.sheets.map(sheet => sheet.name)).toEqual(['Summary', 'Collection']); expect(result.sheets[1].rows[3]).toEqual(['A Novel & More', 'Zoë Writer', '9780451187840']);
    const header = suggestHeaderRow(result.sheets[1].rows); expect(header).toBe(2); const rows = mapExcelRows(result.sheets[1].rows, header, suggestExcelMapping(result.sheets[1].rows[header]), 'UNKNOWN'); expect(rows[0]).toMatchObject({ row: 4, title: 'A Novel & More', readingStatus: 'UNKNOWN' });
  });
  it('maps statuses and decimal positions without inventing dates or executing formulas', () => {
    expect(normalizedExcelRow(row({ readingStatus: 'currently-reading', seriesNumber: '0.5', isbn: '0-451-18784-9' }))).toMatchObject({ readingStatus: 'READING', seriesNumber: .5, isbn13: '9780451187840', issues: [] });
    expect(normalizedExcelRow(row({ readingStatus: 'maybe', isbn: '451187849', publicationYear: 'ancient' })).issues).toHaveLength(3);
    expect(normalizedExcelRow(row({ owned: 'No' })).unowned).toBe(true);
  });
  it('rejects unsupported, malformed, oversized, expansive and sparse workbooks', async () => {
    await expect(readExcelUpload(excelFixture(), 'Books.docx')).rejects.toThrow('.xlsx');
    await expect(readExcelUpload(new Uint8Array([80, 75, 1, 2]), 'Books.xlsx')).rejects.toThrow();
    await expect(readExcelUpload(new Uint8Array(4_000_001), 'Books.xlsx')).rejects.toThrow();
    await expect(readExcelUpload(excelFixture(undefined, { 'huge.xml': 'x'.repeat(8_000_001) }), 'Books.xlsx')).rejects.toThrow('large');
    await expect(readExcelUpload(excelFixture(undefined, { 'xl/worksheets/sheet1.xml': '<worksheet><c r="A99999999"/></worksheet>' }), 'Books.xlsx')).rejects.toThrow('10,001');
    await expect(readExcelUpload(excelFixture(undefined, { 'xl/worksheets/sheet1.xml': '<!DOCTYPE x><worksheet/>' }), 'Books.xlsx')).rejects.toThrow('XML');
  });
  it('bounds lowercase, absolute and empty sparse row references before parsing', async () => {
    for (const cell of ['<c r="a99999999"/>', '<c r="$A$99999999"/>', '<row r="99999999"/>']) await expect(readExcelUpload(excelFixture(undefined, { 'xl/worksheets/sheet1.xml': `<worksheet>${cell}</worksheet>` }), 'Books.xlsx')).rejects.toThrow('10,001');
  });
  it('requires distinct title and author mappings', () => {
    const mapping = suggestExcelMapping(['Title', 'Author']); mapping.authorName = mapping.title;
    expect(() => mapExcelRows([['Title', 'Author'], ['Book', 'Writer']], 0, mapping, 'UNKNOWN')).toThrow('different column');
  });
});
describe('Excel duplicate and correction planning', () => {
  it('reuses existing copies while preserving statuses, years, titles and other metadata', () => {
    const plan = planExcelImport(draft([row()]), [book], {}); expect(plan.ready).toBe(true); expect(plan.summary).toMatchObject({ add: 0, reuse: 1, expectedStatuses: { READ: 1 } }); expect(plan.actions[0].result.messages.join(' ')).toContain('Library status is kept');
  });
  it('counts identical rows once and blocks conflicting duplicate statuses or incomplete edition identities', () => {
    expect(planExcelImport(draft([row(), row({ row: 3 })]), [], {}).summary).toMatchObject({ add: 1, duplicates: 1 });
    expect(planExcelImport(draft([row(), row({ row: 3, readingStatus: 'Unread' })]), [], {}).ready).toBe(false);
    expect(planExcelImport(draft([row(), row({ row: 3, isbn: '9780451187840' })]), [], {}).ready).toBe(false);
  });
  it('blocks a shared ISBN on differently titled rows and conflicting source years before any writes', () => {
    expect(planExcelImport(draft([row({ isbn: '9780451187840' }), row({ row: 3, title: 'Different Book', isbn: '9780451187840' })]), [], {}).ready).toBe(false);
    expect(planExcelImport(draft([row(), row({ row: 3, publicationYear: '2001' })]), [], {}).ready).toBe(false);
  });
  it('keeps ambiguous matches available and validates explicit reuse or additional editions', () => {
    const other = { ...book, id: '22222222-2222-4222-8222-222222222222', isbn13: '9780451187840' };
    expect(planExcelImport(draft([row()]), [book, other], {}).summary.review).toBe(1);
    expect(planExcelImport(draft([row({ match: book.id })]), [book, other], {}).actions[0].existingId).toBe(book.id);
    expect(planExcelImport(draft([row({ match: '33333333-3333-4333-8333-333333333333' })]), [book], {}).ready).toBe(false);
    expect(planExcelImport(draft([row({ createSeparate: true })]), [book], {}).summary.add).toBe(1);
    expect(planExcelImport(draft([row({ isbn: other.isbn13, createSeparate: true })]), [other], {}).summary.review).toBe(1);
  });
  it('preserves source links after manual title/author/ISBN edits and skips unowned works', () => {
    const key = excelKey(normalizedExcelRow(row()));
    const corrected = { ...book, title: 'Corrected', author: { name: 'Correct Author' } };
    const plan = planExcelImport(draft([row(), row({ row: 3, title: 'Missing Work', owned: 'Missing' })]), [corrected], { [key]: book.id });
    expect(plan.summary).toMatchObject({ reuse: 1, skipped: 1, add: 0 }); expect(plan.actions[0].existingId).toBe(book.id);
  });
});
