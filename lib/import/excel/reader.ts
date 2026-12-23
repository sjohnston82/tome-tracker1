import { createHash } from 'node:crypto';
import { Unzip, UnzipInflate, strFromU8 } from 'fflate';
import readExcelFile from 'read-excel-file/universal-single-thread';
import { ExcelImportError, type WorkbookData } from './model';
export const MAX_EXCEL_BYTES = 4_000_000;
function checkArchive(bytes: Uint8Array) {
  let total = 0, entries = 0;
  const paths = new Set<string>();
  const unzip = new Unzip(file => {
    if (++entries > 1000 || paths.has(file.name) || file.name.includes('..') || file.name.startsWith('/') || /vbaProject/i.test(file.name)) throw new ExcelImportError('This workbook contains unsupported or duplicate archive entries.');
    paths.add(file.name);
    if ((file.originalSize ?? 0) > 8_000_000) throw new ExcelImportError('A worksheet is too large. Export a smaller collection-only workbook.');
    let size = 0; const chunks: Uint8Array[] = [];
    file.ondata = (error, chunk, final) => {
      if (error) throw error instanceof ExcelImportError ? error : new ExcelImportError('The Excel archive is damaged or encrypted.');
      size += chunk.length; total += chunk.length;
      if (size > 8_000_000 || total > 24_000_000) throw new ExcelImportError('The expanded workbook is too large. Export a smaller collection-only workbook.');
      if (/\.xml$/.test(file.name)) chunks.push(chunk);
      if (final && chunks.length) {
        const xml = strFromU8(Buffer.concat(chunks));
        if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ExcelImportError('This workbook contains unsupported XML declarations.');
        if (/^xl\/worksheets\/.*\.xml$/.test(file.name)) {
          for (const row of xml.matchAll(/<(?:[\w.-]+:)?row\b[^>]*\br=["'](\d+)["']/g)) if (Number(row[1]) > 10001) throw new ExcelImportError('Keep worksheets within 10,001 rows.');
          let cells = 0;
          for (const match of xml.matchAll(/\b(?:r|ref)=["']\$?([A-Za-z]+)\$?(\d+)(?::\$?([A-Za-z]+)\$?(\d+))?["']/g)) {
            const column = (value: string) => [...value.toUpperCase()].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
            if (Number(match[2]) > 10001 || Number(match[4] ?? 0) > 10001 || column(match[1]) > 64 || (match[3] && column(match[3]) > 64) || ++cells > 100_000) throw new ExcelImportError('Keep worksheets within 10,001 rows and 64 columns. Export just the collection data.');
          }
        }
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Small compressed chunks bound each inflation step before checking actual output bytes.
  for (let offset = 0; offset < bytes.length; offset += 1024) unzip.push(bytes.subarray(offset, offset + 1024), offset + 1024 >= bytes.length);
  if (!paths.has('xl/workbook.xml') || !paths.has('[Content_Types].xml')) throw new ExcelImportError('Choose an Excel .xlsx workbook, not a Word document, CSV or encrypted file.');
}
export async function readExcelUpload(buffer: Uint8Array, fileName: string): Promise<WorkbookData> {
  if (!/\.xlsx$/i.test(fileName) || buffer.length < 4 || buffer[0] !== 80 || buffer[1] !== 75) throw new ExcelImportError('Choose an .xlsx workbook. Older .xls, Word and password-protected files are not supported.');
  if (buffer.length > MAX_EXCEL_BYTES) throw new ExcelImportError('Excel uploads must be 4 MB or smaller.', 413);
  try {
    checkArchive(buffer);
    const sheets = await readExcelFile(buffer, { detailed: true, parseNumber: value => value });
    if (!sheets.length || sheets.length > 20) throw new ExcelImportError('Choose a workbook with one to twenty worksheets.');
    let count = 0, formulas = 0, merged = 0;
    const result = sheets.map(sheet => {
      merged += sheet.mergedCells.length;
      const rows = Array.from(sheet.cells, row => Array.from(row ?? [], cell => {
        if (!cell) return '';
        if (cell.formula) formulas++;
        const value = cell.value;
        let text = value instanceof Date ? value.toISOString().slice(0, 10) : value === null || value === undefined ? '' : String(value);
        if (cell.format && /^0{10,13}$/.test(cell.format) && /^\d+$/.test(text)) text = text.padStart(cell.format.length, '0');
        if (text.length > 2000) throw new ExcelImportError('Some cells are too long. Export only the book collection fields.');
        return text;
      }));
      count += rows.length;
      if (count > 20000) throw new ExcelImportError('The workbook has too many rows. Export only the collection worksheet.');
      return { name: sheet.sheet, rows };
    });
    const output = { fileName: fileName.slice(0, 250), hash: createHash('sha256').update(buffer).digest('hex'), sheets: result, notes: [...(formulas ? [`${formulas} formula cells use their saved values; formulas are never executed. Check the mapped preview.`] : []), ...(merged ? ['Merged cells are not expanded into duplicate books. Check your header row and mapping.'] : [])] };
    if (Buffer.byteLength(JSON.stringify(output)) > 3_000_000) throw new ExcelImportError('The workbook contains too much text. Export only the collection worksheet.');
    return output;
  } catch (error) { if (error instanceof ExcelImportError) throw error; throw new ExcelImportError('This workbook could not be read. Save a fresh .xlsx copy in Excel or LibreOffice and retry.'); }
}
