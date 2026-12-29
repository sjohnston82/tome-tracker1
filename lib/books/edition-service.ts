import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ReadingError } from '@/lib/reading/service'
import { editionData, editionInput } from './edition'

export async function correctEdition(userId: string, bookId: string, raw: unknown) {
  const input = editionInput.parse(raw), data = editionData(input.changes)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const book = await tx.book.findFirst({ where: { id: bookId, userId } })
    if (!book) throw new ReadingError(404, 'Book not found.')
    if (book.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new ReadingError(409, 'This copy changed. Reopen edition correction before saving.')
    if (data.isbn13 && await tx.book.findFirst({ where: { userId, isbn13: data.isbn13, id: { not: bookId } } })) throw new ReadingError(409, 'Another owned copy already uses this ISBN. Review the copies before changing it.')
    // Deliberately update only selected edition fields. Sessions, import keys,
    // work/omnibus relationships and physical identity are never rewritten.
    return tx.book.update({ where: { id: bookId, userId }, data: { ...data, updatedAt: new Date(Math.max(Date.now(), book.updatedAt.getTime() + 1)) }, include: { author: true } })
  }, { isolationLevel: 'Serializable' }))
}
