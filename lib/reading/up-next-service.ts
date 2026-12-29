import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import type { Prisma } from '@prisma/client'
import { UP_NEXT_DATASET, upNextInput, upNextState, type UpNext } from './up-next'
import { ReadingError } from './service'
import type { z } from 'zod'

async function load(tx: Prisma.TransactionClient, userId: string): Promise<UpNext> {
  const row = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: UP_NEXT_DATASET } } })
  const state = row ? upNextState.parse(row.report) : null
  const books = state?.bookIds.length ? await tx.book.findMany({ where: { userId, id: { in: state.bookIds } }, select: { id: true, title: true, coverUrl: true, readingStatus: true, loanedTo: true, author: { select: { name: true } } } }) : []
  const ordered = (state?.bookIds ?? []).flatMap(id => books.find(book => book.id === id) ?? [])
  return { revision: state?.revision ?? null, bookIds: ordered.map(book => book.id), books: ordered }
}
export const getUpNext = (userId: string) => prisma.$transaction(tx => load(tx, userId), { isolationLevel: 'RepeatableRead' })
export async function saveUpNext(userId: string, raw: z.infer<typeof upNextInput>) {
  const input = upNextInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const current = await load(tx, userId)
    if (input.revision !== current.revision) throw new ReadingError(409, 'Your queue changed elsewhere. Refresh it before saving.')
    const books = await tx.book.findMany({ where: { userId, id: { in: input.bookIds } }, select: { id: true, readingStatus: true } })
    if (books.length !== input.bookIds.length) throw new ReadingError(404, 'One of these owned books is no longer available.')
    if (books.some(book => !current.bookIds.includes(book.id) && book.readingStatus !== 'UNREAD')) throw new ReadingError(400, 'Choose an unread book you own for Up Next.')
    const report = { revision: crypto.randomUUID(), bookIds: input.bookIds }
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: UP_NEXT_DATASET } }, create: { userId, dataset: UP_NEXT_DATASET, manifest: {}, report }, update: { report } })
    return load(tx, userId)
  }, { isolationLevel: 'Serializable' }))
}
