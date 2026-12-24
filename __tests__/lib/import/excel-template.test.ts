// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { collectionTemplate } from '@/lib/import/excel/template';
import { readExcelUpload } from '@/lib/import/excel/reader';
import { mapExcelRows, suggestExcelMapping } from '@/lib/import/excel/model';
describe('downloadable Excel collection template', () => {
  it('round-trips through the real importer, leaves the Books sheet empty, and supplies examples and dropdowns separately', async () => {
    const bytes = collectionTemplate(); const workbook = await readExcelUpload(bytes, 'Collection.xlsx');
    expect(workbook.sheets.map(sheet => sheet.name)).toEqual(['Books', 'Examples', 'Read me']);
    const main = workbook.sheets[0]; const mapping = suggestExcelMapping(main.rows[0]); expect(mapping.title).toBe(0); expect(mapping.authorName).toBe(1);
    expect(mapExcelRows(main.rows, 0, mapping, 'UNKNOWN')).toEqual([]);
    expect(workbook.sheets[1].rows[1][0]).toBe('East of Eden'); expect(workbook.sheets[1].rows[2][4]).toBe('9780441172719');
    const sheet = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']); expect(sheet).toContain('sqref="C2:C5001"'); expect(sheet).toContain('Read,Unread,Currently Reading,Unknown');
  });
});
