import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { ExcelImportError } from '../excel/model';
import { EXCEL_LEDGER, loadExcelState } from '../excel/service';
import { goodreadsDraft } from './model';
import { goodreadsVersion, planGoodreads, type GoodreadsReport } from './plan';
export const GOODREADS_STAGE = 'goodreads-import:preview';
async function state(tx: Prisma.TransactionClient, userId: string) {
  const [library, wishes] = await Promise.all([loadExcelState(tx, userId), tx.wishlistItem.findMany({ where: { userId } })]);
  return { ...library, wishes };
}
export async function previewGoodreads(userId: string, input: unknown) {
  const draft = goodreadsDraft.parse(input);
  return retryTransaction(() => prisma.$transaction(async tx => {
    const { books, wishes, links } = await state(tx, userId), plan = planGoodreads(draft, books, wishes, links);
    const report: GoodreadsReport = { token: randomUUID(), ready: plan.ready, applied: false, summary: plan.summary, rows: plan.rows };
    if (Buffer.byteLength(JSON.stringify(report)) > 3_000_000) throw new ExcelImportError('This preview is too large. Import a smaller batch.');
    const manifest = { ...draft, version: goodreadsVersion(books, wishes, links) } as unknown as Prisma.InputJsonValue;
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: GOODREADS_STAGE } }, update: { manifest, report: report as unknown as Prisma.InputJsonValue }, create: { userId, dataset: GOODREADS_STAGE, manifest, report: report as unknown as Prisma.InputJsonValue } });
    return report;
  }, { isolationLevel: 'Serializable', timeout: 30000 }));
}
export async function applyGoodreads(userId: string, token: string) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const stage = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: GOODREADS_STAGE } } });
    const report = stage?.report as unknown as GoodreadsReport | undefined;
    if (!stage || report?.token !== token) throw new ExcelImportError('This preview is no longer current. Preview your Goodreads file again.', 409);
    if (report.applied) return report;
    if (Date.now() - stage.updatedAt.getTime() > 24 * 3600_000) throw new ExcelImportError('This preview expired. Preview the file again.', 409);
    const { version, ...raw } = stage.manifest as Record<string, unknown>;
    const draft = goodreadsDraft.parse(raw), { books, wishes, links } = await state(tx, userId);
    if (version !== goodreadsVersion(books, wishes, links)) throw new ExcelImportError('Your library or wishlist changed after preview. Preview again before importing.', 409);
    const plan = planGoodreads(draft, books, wishes, links);
    if (!plan.ready) throw new ExcelImportError('Correct or skip the rows needing review, then preview again.', 409);
    const ids = new Map<number, string>(), actualStatuses: Record<string, number> = { PAUSED: 0, DNF: 0, READ: 0, UNREAD: 0, READING: 0, UNKNOWN: 0 };
    for (const action of plan.physical.actions) {
      if (!['add', 'reuse'].includes(action.result.action)) continue;
      let id = action.existingId;
      if (id) actualStatuses[books.find(book => book.id === id)!.readingStatus]++;
      else {
        const { issues: _issues, unowned: _unowned, authorName, ...data } = action.value;
        const author = await tx.author.upsert({ where: { userId_name: { userId, name: authorName } }, update: {}, create: { userId, name: authorName } });
        const book = await tx.book.create({ data: { ...data, userId, authorId: author.id, source: 'IMPORT', importKey: action.key } });
        id = book.id; actualStatuses[book.readingStatus]++;
      }
      ids.set(action.source.row, id); links[action.key] = id;
    }
    for (const action of plan.physical.actions) if (action.duplicateOf !== null && ids.has(action.duplicateOf)) links[action.key] = ids.get(action.duplicateOf)!;
    for (const { value, identity } of plan.wishlistAdds) await tx.wishlistItem.create({ data: { userId, identity, title: value.title, authorName: value.authorName, isbn13: value.isbn13, publicationYear: value.publicationYear } });
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: EXCEL_LEDGER } }, update: { report: links }, create: { userId, dataset: EXCEL_LEDGER, manifest: {}, report: links } });
    const completed = { ...report, applied: true, actualStatuses };
    await tx.collectionImport.update({ where: { id: stage.id }, data: { report: completed as unknown as Prisma.InputJsonValue } });
    return completed;
  }, { isolationLevel: 'Serializable', timeout: 120000, maxWait: 10000 }));
}
