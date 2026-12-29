import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { draftSchema, ExcelImportError } from './model';
import { libraryFingerprint, planExcelImport, type ExcelReport } from './plan';
export const EXCEL_STAGE = 'excel-import:preview', EXCEL_LEDGER = 'excel-import:links';
export { state as loadExcelState };
async function state(tx: Prisma.TransactionClient, userId: string) {
  const [books, row] = await Promise.all([tx.book.findMany({ where: { userId }, include: { author: { select: { name: true } } } }), tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: EXCEL_LEDGER } }, select: { report: true } })]);
  const links: Record<string, string> = {};
  if (row?.report && typeof row.report === 'object' && !Array.isArray(row.report)) for (const [key, value] of Object.entries(row.report)) if (/^xlsx:[a-f0-9]{64}$/.test(key) && typeof value === 'string') links[key] = value;
  return { books, links };
}
export async function previewExcelImport(userId: string, input: unknown) {
  const draft = draftSchema.parse(input);
  return retryTransaction(() => prisma.$transaction(async tx => {
    const { books, links } = await state(tx, userId), plan = planExcelImport(draft, books, links);
    const report: ExcelReport = { token: randomUUID(), ready: plan.ready, applied: false, summary: plan.summary, rows: plan.actions.map(action => action.result) };
    if (Buffer.byteLength(JSON.stringify(report)) > 3_000_000) throw new ExcelImportError('This preview has too many review details. Import a smaller batch.');
    const manifest = { ...draft, libraryVersion: libraryFingerprint(books) };
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: EXCEL_STAGE } }, update: { manifest: manifest as Prisma.InputJsonValue, report: report as unknown as Prisma.InputJsonValue }, create: { userId, dataset: EXCEL_STAGE, manifest: manifest as Prisma.InputJsonValue, report: report as unknown as Prisma.InputJsonValue } });
    return report;
  }, { isolationLevel: 'Serializable', timeout: 30000 }));
}
export async function applyExcelImport(userId: string, token: string) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const stage = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: EXCEL_STAGE } } });
    const report = stage?.report as unknown as ExcelReport | undefined;
    if (!stage || report?.token !== token) throw new ExcelImportError('This preview is no longer current. Preview the spreadsheet again.', 409);
    if (report.applied) return report;
    if (Date.now() - stage.updatedAt.getTime() > 24 * 3600_000) throw new ExcelImportError('This preview expired. Preview the spreadsheet again.', 409);
    const stored = stage.manifest as unknown as Record<string, unknown>;
    const { libraryVersion, ...rawDraft } = stored;
    const draft = draftSchema.parse(rawDraft), { books, links } = await state(tx, userId);
    if (libraryFingerprint(books) !== libraryVersion) throw new ExcelImportError('Your library changed after preview. Preview again to check the latest matches.', 409);
    const plan = planExcelImport(draft, books, links);
    if (!plan.ready) throw new ExcelImportError('Resolve or skip the rows needing review, then preview again.', 409);
    const ids = new Map<number, string>();
    const actualStatuses = { PAUSED: 0, DNF: 0, READ: 0, UNREAD: 0, READING: 0, UNKNOWN: 0 };
    for (const action of plan.actions) {
      if (!['add', 'reuse'].includes(action.result.action)) continue;
      let id = action.existingId;
      if (id) {
        const existing = books.find(book => book.id === id)!; actualStatuses[existing.readingStatus]++;
      } else {
        const { issues, unowned, authorName, ...data } = action.value;
        const author = await tx.author.upsert({ where: { userId_name: { userId, name: authorName } }, update: {}, create: { userId, name: authorName } });
        const book = await tx.book.create({ data: { userId, authorId: author.id, ...data, source: 'IMPORT', importKey: action.key } });
        id = book.id; actualStatuses[book.readingStatus]++;
      }
      ids.set(action.source.row, id); links[action.key] = id;
    }
    for (const action of plan.actions) if (action.duplicateOf !== null && ids.has(action.duplicateOf)) links[action.key] = ids.get(action.duplicateOf)!;
    const completed: ExcelReport = { ...report, applied: true, actualOwned: ids.size, actualStatuses, reconciled: Object.entries(actualStatuses).every(([status, count]) => count === plan.summary.expectedStatuses[status]) };
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: EXCEL_LEDGER } }, update: { report: links }, create: { userId, dataset: EXCEL_LEDGER, manifest: {}, report: links } });
    await tx.collectionImport.update({ where: { id: stage.id }, data: { report: completed as unknown as Prisma.InputJsonValue } });
    return completed;
  }, { isolationLevel: 'Serializable', timeout: 120000, maxWait: 10000 }));
}
