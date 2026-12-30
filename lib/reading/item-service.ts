import { AUDIBLE_CATALOG, audibleCatalog } from '@/lib/import/audible/catalog'
import { createHash } from 'node:crypto'
import { prisma } from '@/lib/db'
import type { Prisma } from '@prisma/client'
import { retryTransaction } from '@/lib/transaction-retry'
import { ownershipIdentity } from '@/lib/series/catalog-view'
import { normalizeToIsbn13 } from '@/lib/books/isbn'
import { ReadingError } from './service'
import { readingItemInput } from './items'
import { isFinishedRead } from './dates'
export async function createReadingItemWithClient(tx: Prisma.TransactionClient, userId: string, raw: unknown, importKey?: string, editionKey?: string) {
  const input = readingItemInput.parse(raw)
  const identity = createHash('sha256').update(JSON.stringify([ownershipIdentity(input.title, input.authorName), input.format, input.access, ...(editionKey ? [editionKey] : [])])).digest('hex')
  const replay = await tx.readingItem.findFirst({ where: { userId, OR: [{ requestId: input.requestId }, ...(importKey ? [{ importKey }] : []), { identity }] }, include: { work: true } })
  if (replay) { if (replay.requestId === input.requestId && replay.identity !== identity) throw new ReadingError(409, 'This reading-record request was already used for a different title or format.'); return { item: replay, created: false } }
  if (await tx.readingItem.count({ where: { userId } }) >= 10000) throw new ReadingError(400, 'Your other-reading list supports up to 10,000 records.')
  let work = input.workId ? await tx.work.findFirst({ where: { id: input.workId, userId } }) : null
  if (input.workId && !work) throw new ReadingError(404, 'Work not found.')
  if (!work) {
    const matches = (await tx.work.findMany({ where: { userId } })).filter(work => ownershipIdentity(work.title, work.authorName) === ownershipIdentity(input.title, input.authorName))
    if (matches.length > 1) throw new ReadingError(409, 'Several catalog works match this title. Resolve their metadata or choose an exact work before adding this reading record.')
    work = matches[0] ?? await tx.work.create({ data: { userId, title: input.title, authorName: input.authorName } })
  }
  const item = await tx.readingItem.create({ data: { userId, workId: work.id, identity, importKey, requestId: input.requestId, format: input.format, access: input.access, isbn13: input.isbn ? normalizeToIsbn13(input.isbn) : null, coverUrl: input.coverUrl, totalUnits: input.totalUnits, readingStatus: input.readingStatus }, include: { work: true } })
  if (input.finishedOn) await tx.readingSession.create({ data: { readingItemId: item.id, finishedOn: input.finishedOn, totalPages: input.totalUnits, source: importKey ? 'goodreads' : 'manual', importKey: importKey ?? 'initial-date' } })
  return { item, created: true }
}
export const createReadingItem = (userId: string, raw: unknown) => retryTransaction(() => prisma.$transaction(tx => createReadingItemWithClient(tx, userId, raw), { isolationLevel: 'Serializable' }))
export async function getReadingItems(userId: string) {
  const [items, catalog] = await Promise.all([prisma.readingItem.findMany({ where: { userId }, include: { work: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }), prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: AUDIBLE_CATALOG } } })])
  const editions = catalog ? audibleCatalog.parse(catalog.report).editions : []
  return items.map(item => { const audioEdition = editions.find(edition => edition.itemId === item.id); return audioEdition ? { ...item, audioEdition: { ...audioEdition, asin: editions.find(edition => edition.itemId === item.id && edition.asin)?.asin ?? audioEdition.asin } } : item })
}
export async function getReadingItem(userId: string, id: string) {
  const item = await prisma.readingItem.findFirst({ where: { id, userId }, include: { work: true } }); if (!item) return null
  const catalog = item.format === 'AUDIO' ? await prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: AUDIBLE_CATALOG } } }) : null
  const editions = catalog ? audibleCatalog.parse(catalog.report).editions : []
  const audioEdition = editions.find(edition => edition.itemId === id)
  return audioEdition ? { ...item, audioEdition: { ...audioEdition, asin: editions.find(edition => edition.itemId === id && edition.asin)?.asin ?? audioEdition.asin } } : item
}
export async function setItemPlan(userId: string, id: string, version: number, readingStatus: 'UNREAD' | 'READING') {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const item = await tx.readingItem.findFirst({ where: { id, userId } }); if (!item) throw new ReadingError(404, 'Reading record not found.')
    if (item.version !== version) throw new ReadingError(409, 'This record changed elsewhere. Refresh before planning another read.')
    const session = await tx.readingSession.findFirst({ where: { readingItemId: id }, orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }] })
    if (session && !isFinishedRead(session)) throw new ReadingError(409, 'Use Reading progress to pause, resume or finish this active read.')
    return tx.readingItem.update({ where: { id, userId }, data: { readingStatus, version: { increment: 1 } }, include: { work: true } })
  }, { isolationLevel: 'Serializable' }))
}
