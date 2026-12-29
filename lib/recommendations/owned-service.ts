import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { listSeries } from '@/lib/series/service'
import { getUpNext } from '@/lib/reading/up-next-service'
import { ReadingError } from '@/lib/reading/service'
import { summaryExcerpt } from './summaries'
import { OWNED_FEEDBACK, ownedFeedback, ownedFeedbackInput, ownedFilters, selectOwnedPicks, type OwnedFilters, type TasteSignal } from './owned'
import type { z } from 'zod'
export async function getOwnedRecommendations(userId: string, raw: OwnedFilters) {
  const filters = ownedFilters.parse(raw)
  const snapshot = await prisma.$transaction(async tx => {
    const [books, catalog, opinions, row] = await Promise.all([
      tx.book.findMany({ where: { userId }, include: { author: true, work: true, readingSessions: { orderBy: [{ trackedAt: 'desc' }, { id: 'desc' }], take: 1 } } }),
      listSeries(userId, tx),
      tx.readingReflection.findMany({ where: { userId }, include: { work: { include: { editions: { where: { userId }, select: { genres: true } } } } }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }),
      tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: OWNED_FEEDBACK } } }),
    ])
    const feedback = row ? ownedFeedback.parse(row.report) : null
    const signals: TasteSignal[] = opinions.map(opinion => ({ workId: opinion.workId, rating: opinion.rating, updatedAt: opinion.updatedAt.toISOString(), authorName: opinion.work.authorName, genres: [...new Set(opinion.work.editions.flatMap(book => book.genres))] }))
    return { books: books.map(book => ({ id: book.id, title: book.title, authorName: book.author.name, coverUrl: book.coverUrl, loanedTo: book.loanedTo, readingStatus: book.readingStatus, workId: book.workId, openLibraryId: book.work?.openLibraryId ?? null, genres: book.genres, totalPages: book.editionPages ?? book.readingSessions[0]?.totalPages ?? null })), catalog, signals, feedback }
  }, { isolationLevel: 'RepeatableRead', timeout: 30000 })
  const queue = await getUpNext(userId)
  const picks = selectOwnedPicks(snapshot.books, snapshot.catalog, snapshot.signals, snapshot.feedback, filters, queue.bookIds)
  // Only verified catalog identifiers are used. Unknown metadata stays unknown;
  // a summary never changes the ranking or blocks a local suggestion.
  const suggestions = await Promise.all(picks.map(async book => {
    let summary: string | null = null
    if (/^(?:\/works\/)?OL\d+W$/.test(book.openLibraryId ?? '')) try {
      const key = book.openLibraryId!.replace('/works/', '')
      const response = await fetch(`https://openlibrary.org/works/${key}.json`, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(3000), redirect: 'error' })
      if (response.ok) summary = summaryExcerpt((await response.json()).description)
    } catch { /* Suggestions remain usable without external metadata. */ }
    return { ...book, summary }
  }))
  return { userId, suggestions, queue, genres: [...new Set(snapshot.books.filter(book => book.readingStatus === 'UNREAD').flatMap(book => book.genres))].sort(), feedbackRevision: snapshot.feedback?.revision ?? null, hiddenCount: snapshot.feedback?.items.length ?? 0 }
}
export async function saveOwnedFeedback(userId: string, raw: z.infer<typeof ownedFeedbackInput>) {
  const input = ownedFeedbackInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const row = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: OWNED_FEEDBACK } } })
    const current = row ? ownedFeedback.parse(row.report) : null
    if ((current?.revision ?? null) !== input.revision) throw new ReadingError(409, 'Your recommendation preferences changed. Refresh before saving.')
    if (input.action !== 'reset' && (!input.bookId || !await tx.book.findFirst({ where: { id: input.bookId, userId } }))) throw new ReadingError(404, 'Owned book not found.')
    const items = input.action === 'reset' ? [] : [...(current?.items ?? []).filter(item => item.bookId !== input.bookId), { bookId: input.bookId!, kind: input.action, at: new Date().toISOString() }]
    const report = ownedFeedback.parse({ revision: crypto.randomUUID(), items })
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: OWNED_FEEDBACK } }, create: { userId, dataset: OWNED_FEEDBACK, manifest: {}, report }, update: { report } })
    return { revision: report.revision }
  }, { isolationLevel: 'Serializable' }))
}
