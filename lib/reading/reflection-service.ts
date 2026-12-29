import { sessionParent, type ReadingKind } from './parent'
import { isFinishedRead } from './dates';
import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ownershipIdentity } from '@/lib/series/catalog-view'
import { ReadingError } from './service'
import { reflectionInput } from './reflections'
import type { Prisma } from '@prisma/client'
import type { z } from 'zod'

export async function reflectionSubject(tx: Prisma.TransactionClient, userId: string, bookId: string, create = false, kind: ReadingKind = 'book') {
  if (kind === 'item') {
    const item = await tx.readingItem.findFirst({ where: { id: bookId, userId }, include: { work: true } })
    if (!item || item.work.userId !== userId) throw new ReadingError(404, 'Reading record not found.')
    const session = await tx.readingSession.findFirst({ where: sessionParent(bookId, kind), orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }] })
    const dated = isFinishedRead(session) && !session?.finishedOn
    return { work: item.work, readKey: dated ? session!.id : 'overall', workTitle: item.work.title, sessionId: dated ? session!.id : null }
  }
  const book = await tx.book.findFirst({ where: { id: bookId, userId }, include: { author: true, work: true, contents: true } })
  if (!book) throw new ReadingError(404, 'Book not found.')
  const session = await tx.readingSession.findFirst({ where: { bookId }, orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }] })
  const datedSession = isFinishedRead(session) && !session?.finishedOn
  const readKey = datedSession ? session!.id : 'overall'
  const linked = book.work?.userId === userId && (book.contents.length < 2 || ownershipIdentity(book.work.title, book.work.authorName) === ownershipIdentity(book.title, book.author.name)) ? book.work : null
  const matches = linked ? [linked] : (await tx.work.findMany({ where: { userId } })).filter(work => ownershipIdentity(work.title, work.authorName) === ownershipIdentity(book.title, book.author.name))
  if (matches.length > 1) throw new ReadingError(409, 'More than one catalog work matches this book. Resolve its duplicate metadata before saving a shared opinion.')
  let work = matches[0] ?? null
  if (!work && create) work = await tx.work.create({ data: { userId, title: book.title, authorName: book.author.name } })
  // A reflection must not replace an existing edition/omnibus relationship.
  if (create && work && !book.workId && !book.contents.length) await tx.book.update({ where: { id: book.id, userId }, data: { workId: work.id } })
  return { work, readKey, workTitle: work?.title ?? book.title, sessionId: datedSession ? session!.id : null }
}
async function load(tx: Prisma.TransactionClient, userId: string, bookId: string, kind: ReadingKind = 'book') {
  const target = await reflectionSubject(tx, userId, bookId, false, kind)
  const history = target.work ? await tx.readingReflection.findMany({ where: { userId, workId: target.work.id }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }) : []
  return { current: history.find(item => item.readKey === target.readKey) ?? null, history, workId: target.work?.id ?? null, readKey: target.readKey, workTitle: target.workTitle }
}
export const getReflection = (userId: string, bookId: string, kind: ReadingKind = 'book') => prisma.$transaction(tx => load(tx, userId, bookId, kind), { isolationLevel: 'RepeatableRead' })
export async function saveReflection(userId: string, bookId: string, raw: z.infer<typeof reflectionInput>, kind: ReadingKind = 'book') {
  const input = reflectionInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    let target = await reflectionSubject(tx, userId, bookId, false, kind)
    if (input.workId !== (target.work?.id ?? null) || input.readKey !== target.readKey) throw new ReadingError(409, 'The edition or reading session changed. Reopen this reflection before saving.')
    if (!target.work) target = await reflectionSubject(tx, userId, bookId, true, kind)
    const key = { userId, workId: target.work!.id, readKey: target.readKey }
    const current = await tx.readingReflection.findUnique({ where: { userId_workId_readKey: key } })
    if ((current?.version ?? null) !== input.version) throw new ReadingError(409, 'This reflection changed elsewhere. Refresh before saving.')
    const { version: _version, workId: _workId, readKey: _readKey, ...values } = input
    await tx.readingReflection.upsert({ where: { userId_workId_readKey: key }, create: { ...key, ...values, sessionId: target.sessionId }, update: { ...values, source: 'manual', version: { increment: 1 } } })
    return load(tx, userId, bookId, kind)
  }, { isolationLevel: 'Serializable' }))
}
