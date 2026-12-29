import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ReadingError } from './service'
import { journalInput, journalQuery } from './journal'
import type { z } from 'zod'
import type { JournalEntry } from '@prisma/client'
function replay(prior: JournalEntry, input: Extract<z.infer<typeof journalInput>, { action: 'create' }>) {
  if (prior.deletedAt || prior.bookKey !== input.bookId || prior.sessionKey !== input.sessionId || prior.kind !== input.kind || prior.text !== input.text || prior.page !== input.page || (prior.chapter ?? '') !== (input.chapter ?? '')) throw new ReadingError(409, 'This note request was already used for different or removed content.')
  return prior
}
export async function getJournal(userId: string, raw: z.infer<typeof journalQuery>, exporting = false) {
  const input = journalQuery.parse(raw)
  return prisma.$transaction(async tx => {
    let book = input.bookId ? await tx.book.findFirst({ where: { id: input.bookId, userId }, select: { title: true, readingSessions: { select: { id: true, finishedAt: true, finishedOn: true, trackedAt: true }, orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }], take: 100 } } }) : null
    if (input.bookId && !book) { const item = await tx.readingItem.findFirst({ where: { id: input.bookId, userId }, include: { work: true, readingSessions: { select: { id: true, finishedAt: true, finishedOn: true, trackedAt: true }, orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }], take: 100 } } }); if (item) book = { title: item.work.title, readingSessions: item.readingSessions }; }
    if (input.bookId && !book) throw new ReadingError(404, 'Book not found.')
    if (input.cursor && !await tx.journalEntry.findFirst({ where: { id: input.cursor, userId } })) throw new ReadingError(400, 'This journal page is no longer available. Refresh your search.')
    const entries = await tx.journalEntry.findMany({ where: { userId, deletedAt: null, ...(input.bookId ? { AND: [{ OR: [{ bookId: input.bookId }, { readingItemId: input.bookId }] }] } : {}), ...(input.kind !== 'all' ? { kind: input.kind } : {}), ...(input.q ? { OR: [{ text: { contains: input.q, mode: 'insensitive' } }, { title: { contains: input.q, mode: 'insensitive' } }, { authorName: { contains: input.q, mode: 'insensitive' } }, { chapter: { contains: input.q, mode: 'insensitive' } }] } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: exporting ? 20001 : 51, ...(input.cursor && !exporting ? { cursor: { id: input.cursor }, skip: 1 } : {}) })
    if (exporting && entries.length > 20000) throw new ReadingError(413, 'Export a smaller journal selection.')
    const visible = exporting ? entries : entries.slice(0, 50)
    return { entries: visible.map(({ userId: _user, ...note }) => note), nextCursor: !exporting && entries.length > 50 ? visible.at(-1)!.id : null, context: book ? { title: book.title, sessions: book.readingSessions } : null }
  }, { isolationLevel: 'RepeatableRead', timeout: 30000 })
}
export async function saveJournal(userId: string, raw: z.infer<typeof journalInput>) {
  const input = journalInput.parse(raw)
  try { return await retryTransaction(() => prisma.$transaction(async tx => {
    if (input.action === 'create') {
      const prior = await tx.journalEntry.findUnique({ where: { userId_requestId: { userId, requestId: input.requestId } } })
      if (prior) return replay(prior, input)
      const book = await tx.book.findFirst({ where: { id: input.bookId, userId }, include: { author: true } })
      const item = !book ? await tx.readingItem.findFirst({ where: { id: input.bookId, userId }, include: { work: true } }) : null
      if (!book && !item) throw new ReadingError(404, 'Book not found.')
      if (input.sessionId && !await tx.readingSession.findFirst({ where: { id: input.sessionId, ...(book ? { bookId: book.id } : { readingItemId: item!.id }) } })) throw new ReadingError(404, 'Reading session not found for this book.')
      if (await tx.journalEntry.count({ where: { userId } }) >= 100000) throw new ReadingError(400, 'Your journal has reached its entry limit.')
      return tx.journalEntry.create({ data: { userId, bookId: book?.id ?? null, readingItemId: item?.id ?? null, bookKey: book?.id ?? item!.id, sessionId: input.sessionId, sessionKey: input.sessionId, requestId: input.requestId, title: book?.title ?? item!.work.title, authorName: book?.author.name ?? item!.work.authorName, isbn13: book?.isbn13 ?? item?.isbn13 ?? null, kind: input.kind, text: input.text, page: input.page, chapter: input.chapter || null } })
    }
    const note = await tx.journalEntry.findFirst({ where: { id: input.id, userId } })
    if (!note) throw new ReadingError(404, 'Journal entry not found.')
    if (note.version !== input.version) throw new ReadingError(409, 'This entry changed elsewhere. Refresh before changing it.')
    if (input.action === 'edit' && note.deletedAt) throw new ReadingError(409, 'Restore this entry before editing it.')
    const changes = input.action === 'edit' ? { kind: input.kind, text: input.text, page: input.page, chapter: input.chapter || null } : { deletedAt: input.action === 'remove' ? new Date() : null }
    return tx.journalEntry.update({ where: { id: note.id, userId }, data: { ...changes, version: { increment: 1 } } })
  }, { isolationLevel: 'Serializable' })) } catch (error) {
    // A simultaneous insert can report the request-ID constraint instead of a
    // serialization failure. Read the winner only after the failed transaction.
    if (input.action === 'create' && typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      const prior = await prisma.journalEntry.findUnique({ where: { userId_requestId: { userId, requestId: input.requestId } } })
      if (prior) return replay(prior, input)
    }
    throw error
  }
}
