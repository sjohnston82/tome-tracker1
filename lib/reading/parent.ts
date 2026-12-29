import type { Prisma, ReadingStatus } from '@prisma/client'
export type ReadingKind = 'book' | 'item'
export const sessionParent = (id: string, kind: ReadingKind) => kind === 'item' ? { readingItemId: id } : { bookId: id }
export const readingOwner = (userId: string): Prisma.ReadingSessionWhereInput => ({ OR: [{ book: { userId } }, { readingItem: { userId } }] })
export async function readingParent(tx: Prisma.TransactionClient, userId: string, id: string, kind: ReadingKind) {
  if (kind === 'book') return tx.book.findFirst({ where: { id, userId }, select: { id: true, readingStatus: true, editionPages: true } })
  const item = await tx.readingItem.findFirst({ where: { id, userId }, select: { id: true, readingStatus: true, totalUnits: true } })
  return item ? { id: item.id, readingStatus: item.readingStatus, editionPages: item.totalUnits } : null
}
export async function setReadingStatus(tx: Prisma.TransactionClient, id: string, kind: ReadingKind, status: ReadingStatus) {
  if (kind === 'book') await tx.book.update({ where: { id }, data: { readingStatus: status } })
  else await tx.readingItem.update({ where: { id }, data: { readingStatus: status, version: { increment: 1 } } })
}
export const readingHref = (id: string) => id.startsWith('reading-item:') ? `/library/reading/${id.slice('reading-item:'.length)}` : `/library/book/${id}`
