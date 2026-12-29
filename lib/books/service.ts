import { prisma } from '@/lib/db'
import { CreateBookInput, UpdateBookInput } from './validation'
import { normalizeToIsbn13 } from './isbn'
import { findBookCover } from '@/lib/metadata/covers'
import { Prisma } from '@prisma/client'
import { retryTransaction } from '@/lib/transaction-retry'
import { LibraryActionError } from './library-actions'

export async function createBook(userId: string, input: CreateBookInput, autoCovers = true) {
  const isbn13 = input.isbn13 ? normalizeToIsbn13(input.isbn13) : null

  if (isbn13) {
    const existing = await prisma.book.findUnique({
      where: { userId_isbn13: { userId, isbn13 } },
    })

    if (existing) {
      return { success: false, error: 'DUPLICATE_ISBN', existingBook: existing }
    }
  }

  const author = await prisma.author.upsert({
    where: { userId_name: { userId, name: input.authorName } },
    update: {},
    create: { userId, name: input.authorName },
  })

  const book = await prisma.book.create({
    data: {
      userId,
      authorId: author.id,
      title: input.title,
      isbn13,
      isbn10: input.isbn10,
      publisher: input.publisher,
      publicationYear: input.publicationYear,
      coverUrl: input.coverUrl || (!input.coverLocked && autoCovers ? await findBookCover(input.title, input.authorName, isbn13) : null),
      coverLocked: input.coverLocked ?? false,
      seriesName: input.seriesName,
      seriesNumber: input.seriesNumber,
      readingStatus: input.readingStatus ?? 'UNKNOWN',
      tags: input.tags,
      genres: input.genres,
      source: input.source,
    },
    include: { author: true },
  })

  return { success: true, book }
}

export async function getBookById(userId: string, bookId: string) {
  return prisma.book.findFirst({
    where: { id: bookId, userId },
    include: { author: true },
  })
}

export async function updateBook(
  userId: string,
  bookId: string,
  input: UpdateBookInput
) {
  if (input.expectedUpdatedAt) return retryTransaction(() => prisma.$transaction(tx => updateBookWithClient(tx, userId, bookId, input), { isolationLevel: 'Serializable' }));
  return updateBookWithClient(prisma, userId, bookId, input);
}

async function updateBookWithClient(db: Prisma.TransactionClient, userId: string, bookId: string, input: UpdateBookInput) {
  const existing = await db.book.findFirst({
    where: { id: bookId, userId },
  })

  if (!existing) {
    return { success: false, error: 'NOT_FOUND' }
  }

  if (input.expectedUpdatedAt && existing.updatedAt.toISOString() !== input.expectedUpdatedAt) return { success: false, error: 'BOOK_CHANGED' };
  if (input.readingStatus && input.readingStatus !== existing.readingStatus && [input.readingStatus, existing.readingStatus].some(status => ['PAUSED', 'DNF'].includes(status))) {
    if (await db.readingSession.findFirst({ where: { bookId, finishedAt: null, finishedOn: null } })) throw new LibraryActionError('Use Reading progress to pause, stop or resume this tracked read. Its history will be preserved.');
  }

  if (input.isbn13 && input.isbn13 !== existing.isbn13) {
    const duplicate = await db.book.findUnique({
      where: { userId_isbn13: { userId, isbn13: input.isbn13 } },
    })

    if (duplicate && duplicate.id !== bookId) {
      return { success: false, error: 'DUPLICATE_ISBN' }
    }
  }

  // Validate work ownership before any author mutation.
  if (input.workId) {
    const work = await db.work.findFirst({ where: { id: input.workId, userId }, select: { id: true } })
    if (!work) return { success: false, error: 'WORK_NOT_FOUND' }
  }

  let authorId = existing.authorId
  if (input.authorName) {
    const author = await db.author.upsert({
      where: { userId_name: { userId, name: input.authorName } },
      update: {},
      create: { userId, name: input.authorName },
    })
    authorId = author.id
  }

  const { authorName, expectedUpdatedAt, ...bookData } = input

  const book = await db.book.update({
    where: { id: bookId, userId },
    data: { ...bookData, ...('coverUrl' in input ? { coverLocked: true } : {}), authorId, updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)) },
    include: { author: true },
  })

  return { success: true, book }
}

export async function deleteBook(userId: string, bookId: string) {
  const existing = await prisma.book.findFirst({
    where: { id: bookId, userId },
  })

  if (!existing) {
    return { success: false, error: 'NOT_FOUND' }
  }

  await prisma.book.delete({ where: { id: bookId } })
  await cleanupOrphanedAuthors(userId)

  return { success: true }
}

async function cleanupOrphanedAuthors(userId: string) {
  await prisma.author.deleteMany({
    where: { userId, books: { none: {} } },
  })
}

export async function checkOwnership(userId: string, isbn13: string) {
  const book = await prisma.book.findUnique({
    where: { userId_isbn13: { userId, isbn13 } },
  })
  return book !== null
}
