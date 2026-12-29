"use client";
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useCacheOwner } from '@/lib/offline/owner';
import { ExcelImportError, FIELDS, STATUSES, mapExcelRows, normalizedExcelRow, suggestExcelMapping, suggestHeaderRow, type DraftRow, type Mapping, type WorkbookData } from '@/lib/import/excel/model';
import type { ExcelReport } from '@/lib/import/excel/plan';
const statusName: Record<string, string> = { READ: 'Read', UNREAD: 'Unread', READING: 'Currently reading', PAUSED: 'Paused', DNF: 'Did not finish', UNKNOWN: 'Unknown' };
const emptyMapping = () => Object.fromEntries(FIELDS.map(([field]) => [field, null])) as Mapping;
async function readResponse(response: Response) {
  const data = await response.json().catch(() => { throw new Error(response.status === 413 ? 'The upload is too large. Use a workbook smaller than 4 MB.' : 'The server response could not be read. Please retry.'); });
  if (!response.ok) throw new ExcelImportError(data.message || 'The import could not be completed.', response.status);
  return data;
}
export function ExcelImport() {
  const owner = useCacheOwner(), router = useRouter();
  const [workbook, setWorkbook] = useState<WorkbookData | null>(null), [sheetIndex, setSheetIndex] = useState(0), [header, setHeader] = useState(0);
  const [mapping, setMapping] = useState<Mapping>(emptyMapping), [fallback, setFallback] = useState<typeof STATUSES[number]>('UNKNOWN');
  const [rows, setRows] = useState<DraftRow[] | null>(null), [report, setReport] = useState<ExcelReport | null>(null), [reviewed, setReviewed] = useState(false);
  const [source, setSource] = useState<{ fileName: string; hash: string; sheet: string } | null>(null);
  const [onlyReview, setOnlyReview] = useState(false);
  const [limit, setLimit] = useState(25), [busy, setBusy] = useState(false), [online, setOnline] = useState(true), [error, setError] = useState('');
  const revision = useRef(0), savedDraft = useRef<unknown>(null);
  const lifetime = useRef<AbortController | null>(null), locked = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller; const run = ++revision.current; savedDraft.current = null; locked.current = false;
    setWorkbook(null); setSource(null); setRows(null); setReport(null); setReviewed(false); setError(''); setBusy(false); setLimit(25); setOnlyReview(false); setMapping(emptyMapping()); setFallback('UNKNOWN'); setOnline(navigator.onLine);
    if (owner && navigator.onLine) void fetch('/api/import/excel', { cache: 'no-store', signal: controller.signal }).then(readResponse).then(data => {
      if (controller.signal.aborted || run !== revision.current || data.userId !== owner || locked.current || !data.saved) return;
      const { draft, report } = data.saved; savedDraft.current = draft;
      setReport(report); setReviewed(false);
      if (!report.applied && Array.isArray(draft.rows)) { setSource({ fileName: draft.fileName, hash: draft.hash, sheet: draft.sheet }); setRows(draft.rows); }
    }).catch(() => {});
    const connection = () => setOnline(navigator.onLine); window.addEventListener('online', connection); window.addEventListener('offline', connection);
    return () => { controller.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, [owner]);
  const disabled = !owner || !online || busy;
  const sheet = workbook?.sheets[sheetIndex];
  function chooseSheet(data: WorkbookData, index: number) { const header = suggestHeaderRow(data.sheets[index].rows); setSheetIndex(index); setHeader(header); setMapping(suggestExcelMapping(data.sheets[index].rows[header] ?? [])); setRows(null); setReport(null); setReviewed(false); setLimit(25); }
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file || disabled || locked.current) return;
    const signal = lifetime.current?.signal; revision.current++; savedDraft.current = null; locked.current = true; setBusy(true); setError(''); setWorkbook(null); setSource(null); setRows(null); setReport(null); setReviewed(false);
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 4_000_000) throw new Error('Choose an .xlsx workbook smaller than 4 MB.');
      const form = new FormData(); form.append('file', file);
      const data: WorkbookData = await readResponse(await fetch('/api/import/excel/parse', { method: 'POST', body: form, signal }));
      if (signal?.aborted) return;
      if (!data.sheets?.length) throw new Error('The workbook has no readable worksheets.');
      setWorkbook(data); const preferred = data.sheets.findIndex(sheet => /collection|library|books/i.test(sheet.name)); chooseSheet(data, preferred < 0 ? 0 : preferred);
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not read the workbook.'); }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  }
  function updateRow(number: number, changes: Partial<DraftRow>) {
    setRows(previous => previous?.map(row => row.row === number ? { ...row, ...(('title' in changes || 'authorName' in changes || 'isbn' in changes) ? { match: null, createSeparate: false } : {}), ...changes } : row) ?? null); setReviewed(false);
  }
  async function submit(mode: 'preview' | 'apply') {
    const signal = lifetime.current?.signal;
    if (disabled || locked.current || !source || !rows || signal?.aborted || (mode === 'apply' && (!reviewed || !report?.ready))) return;
    locked.current = true; setBusy(true); setError('');
    try {
      const data: ExcelReport = await readResponse(await fetch('/api/import/excel', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mode === 'preview' ? { mode, draft: { ...source, rows } } : { mode, token: report!.token }) }));
      if (signal?.aborted) return;
      savedDraft.current = { ...source, rows }; setReport(data); setReviewed(true); setOnlyReview(data.summary.review > 0);
      if (data.applied) { setWorkbook(null); setSource(null); setRows(null); setMapping(emptyMapping()); setFallback('UNKNOWN'); router.refresh(); }
    } catch (cause) { if (!signal?.aborted) { if (cause instanceof ExcelImportError && cause.status === 409) setReviewed(false); setError(cause instanceof Error ? cause.message : 'The import could not be completed.'); } }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  }
  const visibleRows = (rows ?? []).filter(row => !onlyReview || report?.rows.find(result => result.row === row.row)?.action === 'review');
  function download() { if (!report) return; const blob = new Blob([JSON.stringify({ report, source: savedDraft.current }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'tome-tracker-excel-import-report.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6"><header className="page-heading"><p className="page-kicker">Bring your shelves with you</p><h1>Import from Excel</h1><p className="page-subtitle">Upload your spreadsheet, choose the columns, and review it against your library before adding books.</p></header>
    {!owner && <p>Sign in to import books.</p>}{!online && <p role="status">Reconnect to upload, preview or import. Your current choices are kept on this screen.</p>}{error && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3">{error}</p>}
    <section className="shopping-readiness"><h2>Choose a workbook</h2><a href="/api/import/excel/template" download className="text-sm underline">Download Excel template</a><p className="text-sm">Fill in the Books sheet. Examples and instructions are on separate sheets, so sample books are not imported with your collection.</p><p className="text-sm">One row represents one physical book you own. An omnibus stays one copy; this upload does not create complete series checklists. Existing library details and reading progress are kept.</p><label className="text-sm font-medium">Excel workbook (.xlsx, up to 4 MB)<input className="block mt-2 max-w-full" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={disabled} onChange={event => void upload(event)} /></label>{busy && <p role="status">Checking your import…</p>}<Link className="text-sm underline" href="/series">Have the original collection JSON and series checklists? Use Series → Import collection.</Link></section>
    <details className="shopping-check group">
      <summary className="cursor-pointer rounded-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">How should I format my spreadsheet?</summary>
      <div className="mt-4 space-y-4 text-sm">
        <p>Use a simple table with a header row and one physical book per row. Only <strong>Title</strong> and <strong>Author</strong> are required, in separate columns. Column names and order can vary: after uploading, choose the worksheet and header row, then map your columns.</p>
        <div className="max-w-full overflow-x-auto" role="region" aria-label="Example spreadsheet" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <caption className="mb-2 text-left font-medium">Example book collection</caption>
            <thead><tr>{['Title', 'Author', 'Reading status', 'Publication year'].map(label => <th key={label} scope="col" className="border-b p-2 whitespace-nowrap">{label}</th>)}</tr></thead>
            <tbody>
              <tr><td className="border-b p-2">East of Eden</td><td className="border-b p-2">John Steinbeck</td><td className="border-b p-2">Currently Reading</td><td className="border-b p-2">1952</td></tr>
              <tr><td className="border-b p-2">Dune</td><td className="border-b p-2">Frank Herbert</td><td className="border-b p-2">Unread</td><td className="border-b p-2">1965</td></tr>
            </tbody>
          </table>
        </div>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>Optional columns:</strong> ISBN, Reading status, Publication year, Publisher, Series, Series number and Owned.</li>
          <li><strong>Reading statuses:</strong> Read, Unread, Currently Reading or Unknown. Blank or unmapped statuses use the default you choose, initially Unknown.</li>
          <li><strong>ISBNs:</strong> Format these cells as Text in Excel before entering ISBNs to preserve leading zeros. Hyphens are fine.</li>
          <li><strong>Ownership:</strong> Without an Owned column, included rows are treated as owned. If you map one, use Yes for owned books and No or Missing for books to exclude. Excluded rows do not become wishlist or missing-series entries.</li>
          <li><strong>Editions:</strong> Keep an omnibus as one row. Keep separately owned split volumes on separate rows.</li>
          <li><strong>File limits:</strong> Save as .xlsx, smaller than 4 MB, with up to 5,000 book rows per import. Old .xls and Word files are not supported here.</li>
        </ul>
        <p>You can correct or skip problem rows and preview matches before confirming. Existing library details and reading statuses are preserved.</p>
      </div>
    </details>
    {report && <section className="shopping-check space-y-3" aria-label="Excel import report"><h2>{report.applied ? 'Import complete' : reviewed ? 'Library preview' : 'Previous preview — refresh after your changes'}</h2><p>{report.summary.add} books to add · {report.summary.reuse} existing copies to reuse · {report.summary.duplicates} repeated rows counted once · {report.summary.skipped} skipped · {report.summary.review} needing review</p><p className="text-sm">Source reading statuses (unique included books): {Object.entries(report.summary.expectedStatuses).map(([key, count]) => `${count} ${statusName[key]}`).join(' · ')}</p>{report.applied && <><p role="status">Processed {report.actualOwned} physical books. {report.reconciled ? 'Reading counts match the included source rows.' : 'Reading counts differ because existing library statuses were kept.'}</p><p className="text-sm">Actual reading statuses: {Object.entries(report.actualStatuses ?? {}).map(([key, count]) => `${count} ${statusName[key]}`).join(' · ')}</p><Link className="underline" href="/library">View your library</Link></>}
      <Button variant="secondary" onClick={download}>Download import report</Button>{!report.applied && report.summary.add + report.summary.reuse === 0 && <p>No owned book rows are ready to import. Correct the rows, or choose another worksheet.</p>}
      {!report.applied && <Button disabled={disabled || !reviewed || !report.ready} onClick={() => void submit('apply')}>Confirm import ({report.summary.add} new books)</Button>}
    </section>}
    {workbook && sheet && <section className="shopping-check space-y-4" aria-label="Spreadsheet mapping"><p className="text-sm font-semibold">{workbook.fileName}</p>{workbook.notes.map(note => <p className="text-sm text-amber-700" key={note}>{note}</p>)}<div className="grid sm:grid-cols-2 gap-4"><label>Worksheet<select className="block w-full border rounded-lg p-2" value={sheetIndex} disabled={disabled} onChange={event => chooseSheet(workbook, Number(event.target.value))}>{workbook.sheets.map((sheet, index) => <option value={index} key={sheet.name}>{sheet.name}</option>)}</select></label><label>Header row<input className="block w-full border rounded-lg p-2" type="number" min="1" max={sheet.rows.length} value={header + 1} disabled={disabled} onChange={event => { const value = Number(event.target.value) - 1; if (value >= 0 && value < sheet.rows.length) { setHeader(value); setMapping(suggestExcelMapping(sheet.rows[value])); setRows(null); setReport(null); } }} /></label></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{FIELDS.map(([field, label]) => <label key={field} className="text-sm">Map {label}{['title', 'authorName'].includes(field) ? ' (required)' : ''}<select className="block w-full border rounded-lg p-2" disabled={disabled} value={mapping[field] ?? ''} onChange={event => { setMapping(previous => ({ ...previous, [field]: event.target.value === '' ? null : Number(event.target.value) })); setRows(null); setReport(null); }}><option value="">Not in this sheet</option>{(sheet.rows[header] ?? []).map((name, index) => <option key={index} value={index}>{index + 1}: {name || '(blank header)'}</option>)}</select></label>)}</div>
      <label className="block text-sm">For blank or unmapped reading statuses<select className="block w-full border rounded-lg p-2" value={fallback} disabled={disabled} onChange={event => { setFallback(event.target.value as typeof STATUSES[number]); setRows(null); setReport(null); }}>{STATUSES.map(status => <option key={status} value={status}>{statusName[status]}</option>)}</select></label><p className="text-sm">If you map Owned?, No/Missing rows are excluded from physical books. With no ownership column, included rows are treated as owned. Blank rows are ignored; other incomplete rows stay available for correction or skipping.</p>
      <div className="overflow-x-auto"><table className="text-xs w-full"><caption className="text-left mb-2">First five rows below this header</caption><tbody>{sheet.rows.slice(header + 1, header + 6).map((cells, index) => <tr key={index}><th className="p-2 border">Row {header + index + 2}</th>{cells.map((value, column) => <td className="p-2 border max-w-48 break-words" key={column}>{value}</td>)}</tr>)}</tbody></table></div>
      <Button disabled={disabled} onClick={() => { try { const mapped = mapExcelRows(sheet.rows, header, mapping, fallback); if (!mapped.length || mapped.length > 5000) throw new Error('Choose a worksheet with 1 to 5,000 book rows.'); setRows(mapped); setSource({ fileName: workbook.fileName, hash: workbook.hash, sheet: sheet.name }); setReport(null); setReviewed(false); setLimit(25); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Check the column mapping.'); } }}>Review mapped rows</Button>
    </section>}
    {rows && <section className="space-y-4" aria-label="Mapped book rows"><h2>{rows.length} mapped rows</h2>{source && <p className="text-sm">{source.fileName} · {source.sheet}</p>}<p className="text-sm">Check the data below, then preview against your library. Any edit requires a fresh preview before confirmation. Unrecognized reading statuses and invalid ISBNs must be corrected or skipped.</p><Button disabled={disabled} onClick={() => void submit('preview')}>Preview against my library</Button>
      {report && <label className="flex gap-2 text-sm"><input type="checkbox" checked={onlyReview} onChange={event => { setOnlyReview(event.target.checked); setLimit(25); }} />Show only rows needing review</label>}
      {visibleRows.slice(0, limit).map(row => { const result = report?.rows.find(result => result.row === row.row); const normalized = normalizedExcelRow(row); return <details className="shopping-check" key={row.row} open={result?.action === 'review' || normalized.issues.length > 0}><summary className="cursor-pointer">Row {row.row}: {row.title || '(missing title)'} — {row.authorName || '(missing author)'}{result ? ` · ${result.action}` : ''}{row.skip ? ' · skipped' : ''}</summary><div className="space-y-3 mt-4">{[...new Set([...(result?.messages ?? []), ...normalized.issues])].map(message => <p className="text-sm text-amber-700" key={message}>{message}</p>)}<label className="flex gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={row.skip} onChange={event => updateRow(row.row, { skip: event.target.checked })} />Skip row {row.row}</label><div className="grid sm:grid-cols-2 gap-3">{FIELDS.map(([field, label]) => <label className="text-sm" key={field}>{label} row {row.row}{field === 'readingStatus' ? <select className="block w-full border rounded-lg p-2" disabled={disabled} value={normalized.issues.some(issue => issue.startsWith('Choose Read')) ? row.readingStatus : normalized.readingStatus} onChange={event => updateRow(row.row, { readingStatus: event.target.value })}>{normalized.issues.some(issue => issue.startsWith('Choose Read')) && <option value={row.readingStatus}>{row.readingStatus || '(blank)'}</option>}{STATUSES.map(status => <option value={status} key={status}>{statusName[status]}</option>)}</select> : <input className="block w-full border rounded-lg p-2" disabled={disabled} value={row[field]} onChange={event => updateRow(row.row, { [field]: event.target.value })} />}</label>)}</div>
        {!!result?.candidates.length && <label className="block text-sm">Match row {row.row} to an existing copy<select className="block w-full border rounded-lg p-2" disabled={disabled} value={row.match ?? ''} onChange={event => updateRow(row.row, { match: event.target.value || null, createSeparate: false })}><option value="">Use automatic matching / review</option>{result.candidates.map(book => <option key={book.id} value={book.id}>{book.title} — {book.authorName} ({statusName[book.readingStatus]})</option>)}</select></label>}
        {(!!result?.candidates.length || result?.messages.some(message => message.includes('same title and author'))) && <label className="flex gap-2 text-sm"><input type="checkbox" checked={row.createSeparate} disabled={disabled} onChange={event => updateRow(row.row, { createSeparate: event.target.checked, match: null })} />This row is an additional physical edition; add it separately if its ISBN is not already owned.</label>}
      </div></details>; })}
      {visibleRows.length > limit && <Button variant="secondary" onClick={() => setLimit(previous => previous + 25)}>Show 25 more rows ({visibleRows.length - limit} remaining)</Button>}
      <Button disabled={disabled} onClick={() => void submit('preview')}>Refresh library preview</Button>
    </section>}
  </div>;
}
