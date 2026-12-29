import { otherReadingDetails } from './other-reading';
import type { DetailReport } from './details';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { ExcelImportError } from '../excel/model';
import { excelKey } from '../excel/plan';
import { normalizedExcelRow } from '../excel/model';
import { processReadingDetails } from './details-service';
import { GOODREADS_STAGE, GOODREADS_IDS, goodreadsIds } from './identity';
import type { GoodreadsDraft } from './model';
import { EXCEL_LEDGER, loadExcelState } from '../excel/service';
import { goodreadsDraft } from './model';
import { goodreadsVersion, planGoodreads, type GoodreadsReport } from './plan';
const combineDetails = (a: DetailReport, b: DetailReport): DetailReport => ({ ratings: a.ratings + b.ratings, reviews: a.reviews + b.reviews, dates: a.dates + b.dates, notes: a.notes + b.notes, tagBooks: a.tagBooks + b.tagBooks, issues: [...a.issues, ...b.issues] });
export { GOODREADS_STAGE } from './identity';
async function state(tx: Prisma.TransactionClient, userId: string, draft: GoodreadsDraft) {
  const [library, wishes, row, sessions, reflections, journal, works, readingItems] = await Promise.all([
    loadExcelState(tx, userId), tx.wishlistItem.findMany({ where: { userId } }),
    tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: GOODREADS_IDS } } }),
    tx.readingSession.findMany({ where: { book: { userId } }, select: { id: true, version: true }, orderBy: { id: 'asc' } }),
    tx.readingReflection.findMany({ where: { userId }, select: { id: true, version: true, updatedAt: true }, orderBy: { id: 'asc' } }),
    tx.journalEntry.findMany({ where: { userId }, select: { id: true, version: true }, orderBy: { id: 'asc' } }),
    tx.work.findMany({ where: { userId }, orderBy: { id: 'asc' } }), tx.readingItem.findMany({ where: { userId }, include: { work: true }, orderBy: { id: 'asc' } }),
  ]);
  const sourceIds = row ? goodreadsIds.parse(row.report) : {}, links = { ...library.links };
  for (const source of draft.rows) {
    const id = source.readingDetails?.sourceId ? sourceIds[source.readingDetails.sourceId] : null;
    if (id && library.books.some(book => book.id === id)) links[excelKey(normalizedExcelRow(source))] = id;
  }
  const detailsVersion = createHash('sha256').update(JSON.stringify([sourceIds, sessions, reflections, journal, works, readingItems])).digest('hex');
  return { ...library, wishes, links, sourceIds, detailsVersion, readingItems, works };
}
export async function previewGoodreads(userId: string, input: unknown) {
  const draft = goodreadsDraft.parse(input);
  return retryTransaction(() => prisma.$transaction(async tx => {
    const previous = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: GOODREADS_STAGE } } });
    if (previous) {
      const old = previous.report as unknown as GoodreadsReport | null;
      if (old?.token && (old.applied || old.summary?.review || old.details?.issues?.length)) {
        const dataset = `goodreads-import:archive:${old.token}`;
        await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset } }, create: { userId, dataset, manifest: previous.manifest === null ? Prisma.JsonNull : previous.manifest, report: previous.report === null ? Prisma.JsonNull : previous.report }, update: {} });
      }
    }
    const { books, wishes, links, detailsVersion, readingItems, works } = await state(tx, userId, draft), plan = planGoodreads(draft, books, wishes, links, readingItems, works);
    const report: GoodreadsReport = { token: randomUUID(), ready: plan.ready, applied: false, summary: plan.summary, rows: plan.rows, details: combineDetails(await processReadingDetails(tx, userId, draft, plan.physical), await otherReadingDetails(tx, userId, draft, plan.readingActions)) };
    if (Buffer.byteLength(JSON.stringify(report)) > 3_000_000) throw new ExcelImportError('This preview is too large. Import a smaller batch.');
    const manifest = { ...draft, version: goodreadsVersion(books, wishes, links, detailsVersion) } as unknown as Prisma.InputJsonValue;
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
    const draft = goodreadsDraft.parse(raw), { books, wishes, links, sourceIds, detailsVersion, readingItems, works } = await state(tx, userId, draft);
    if (version !== goodreadsVersion(books, wishes, links, detailsVersion)) throw new ExcelImportError('Your library or wishlist changed after preview. Preview again before importing.', 409);
    const plan = planGoodreads(draft, books, wishes, links, readingItems, works);
    if (!plan.ready) throw new ExcelImportError('Correct or skip the rows needing review, then preview again.', 409);
    const created = new Set<number>();
    const ids = new Map<number, string>(), actualStatuses: Record<string, number> = { PAUSED: 0, DNF: 0, READ: 0, UNREAD: 0, READING: 0, UNKNOWN: 0 };
    for (const action of plan.physical.actions) {
      if (!['add', 'reuse'].includes(action.result.action)) continue;
      let id = action.existingId;
      if (id) actualStatuses[books.find(book => book.id === id)!.readingStatus]++;
      else {
        const { issues: _issues, unowned: _unowned, authorName, ...data } = action.value;
        const author = await tx.author.upsert({ where: { userId_name: { userId, name: authorName } }, update: {}, create: { userId, name: authorName } });
        const book = await tx.book.create({ data: { ...data, userId, authorId: author.id, source: 'IMPORT', importKey: action.key } });
        id = book.id; created.add(action.source.row); actualStatuses[book.readingStatus]++;
      }
      ids.set(action.source.row, id); links[action.key] = id;
      const sourceId = draft.rows.find(row => row.row === action.source.row)?.readingDetails?.sourceId; if (sourceId) sourceIds[sourceId] = id;
    }
    for (const action of plan.physical.actions) if (action.duplicateOf !== null && ids.has(action.duplicateOf)) links[action.key] = ids.get(action.duplicateOf)!;
    for (const { value, identity } of plan.wishlistAdds) await tx.wishlistItem.create({ data: { userId, identity, title: value.title, authorName: value.authorName, isbn13: value.isbn13, publicationYear: value.publicationYear } });
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: EXCEL_LEDGER } }, update: { report: links }, create: { userId, dataset: EXCEL_LEDGER, manifest: {}, report: links } });
    const actualDetails = combineDetails(await processReadingDetails(tx, userId, draft, plan.physical, { ids, created }), await otherReadingDetails(tx, userId, draft, plan.readingActions, true));
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: GOODREADS_IDS } }, create: { userId, dataset: GOODREADS_IDS, manifest: {}, report: sourceIds }, update: { report: sourceIds } });
    const completed = { ...report, applied: true, actualStatuses, actualDetails };
    await tx.collectionImport.update({ where: { id: stage.id }, data: { report: completed as unknown as Prisma.InputJsonValue } });
    return completed;
  }, { isolationLevel: 'Serializable', timeout: 120000, maxWait: 10000 }));
}
