import { ownershipIdentity } from '@/lib/series/catalog-view'
import { normalizedExcelRow } from '../excel/model'
import type { Prisma } from '@prisma/client'
import { createReadingItemWithClient } from '@/lib/reading/item-service'
import { emptyDetailReport, normalizeReadingDetails } from './details'
import { requestUUID } from './details-service'
import type { GoodreadsDraft } from './model'
import type { planGoodreads } from './plan'

export async function otherReadingDetails(tx: Prisma.TransactionClient, userId: string, draft: GoodreadsDraft, actions: ReturnType<typeof planGoodreads>['readingActions'], apply = false) {
  const report = emptyDetailReport(), selected = draft.detailFields
  const opinions = new Set<string>(), dates = new Set<string>(), notes = new Set<string>()
  for (const action of actions) {
    const row = draft.rows.find(row => row.row === action.row)!, raw = row.readingDetails
    const existing = action.existingId ? await tx.readingItem.findFirstOrThrow({ where: { id: action.existingId, userId }, include: { work: true, readingSessions: true } }) : null
    const result = apply ? existing ? { item: existing, created: false } : await createReadingItemWithClient(tx, userId, { requestId: requestUUID(`reading-item:${action.importKey}`), title: row.title, authorName: row.authorName, format: row.readingFormat ?? 'PRINT', access: row.readingAccess ?? 'LIBRARY', isbn: normalizedExcelRow({ ...row, owned: 'No' }).isbn13 ?? '', readingStatus: row.readingStatus }, action.importKey) : null
    if (draft.includeReadingDetails === false || !raw) continue
    const value = normalizeReadingDetails({ ...raw, ...(selected ? { rating: selected.ratings ? raw.rating : '', review: selected.reviews ? raw.review : '', privateNotes: selected.notes ? raw.privateNotes : '', shelves: selected.tags ? raw.shelves : '', dateRead: selected.dates ? raw.dateRead : '', readCount: selected.dates ? raw.readCount : '' } : {}) })
    const item = result?.item ?? existing, work = item?.work ?? (await tx.work.findMany({ where: { userId } })).find(work => ownershipIdentity(work.title, work.authorName) === ownershipIdentity(row.title, row.authorName))
    const workKey = work?.id ?? ownershipIdentity(row.title, row.authorName)
    const issue = (message: string) => report.issues.push({ row: row.row, title: row.title, message })
    value.issues.forEach(issue)
    if (value.pages && row.readingFormat === 'AUDIO') issue('The CSV page count is not an audiobook duration. Audio length remains unknown; enter minutes in its reading settings.')
    if (value.tags.length) {
      if (!existing) { report.tagBooks++; if (apply && item) await tx.readingItem.update({ where: { id: item.id, userId }, data: { tags: value.tags } }) }
      else if (value.tags.some(tag => !existing.tags.includes(tag))) issue('Saved reading-record tags are kept; source shelves remain here for review.')
    }
    if (apply && item && !existing && (row.readingFormat ?? 'PRINT') !== 'AUDIO' && value.pages) await tx.readingItem.update({ where: { id: item.id, userId }, data: { totalUnits: value.pages } })
    const sessions = item ? await tx.readingSession.findMany({ where: { readingItemId: item.id } }) : []
    if (value.date) {
      const elsewhere = work ? await tx.readingSession.findFirst({ where: { finishedOn: value.date, OR: [{ book: { userId, workId: work.id } }, { readingItem: { userId, workId: work.id } }] } }) : null
      if (row.readingStatus !== 'READ' || (item && item.readingStatus !== 'READ')) issue('The source finish date is kept for review because this record is not currently Read.')
      else if (sessions.length) { if (!sessions.some(session => session.finishedOn === value.date)) issue('Your saved reading history is kept; the different source finish date remains available for review.') }
      else if (elsewhere || dates.has(`${workKey}:${value.date}`)) issue('This work already has a completion on that source date. Another completion is not invented from the same export.')
      else { dates.add(`${workKey}:${value.date}`); report.dates++; if (apply && item) await tx.readingSession.create({ data: { readingItemId: item.id, finishedOn: value.date, source: 'goodreads', importKey: action.importKey, totalPages: (row.readingFormat ?? 'PRINT') === 'AUDIO' ? null : value.pages } }) }
    }
    if (value.rating !== null || value.review) {
      const opinion = work ? await tx.readingReflection.findFirst({ where: { userId, workId: work.id } }) : null
      if (opinion) { if ((value.rating !== null && opinion.rating !== value.rating) || (value.review && opinion.reflection !== value.review)) issue('Your saved work opinion is kept; the different source opinion remains available here.') }
      else if (!opinions.has(workKey)) { opinions.add(workKey); if (value.rating !== null) report.ratings++; if (value.review) report.reviews++; if (apply && item) await tx.readingReflection.create({ data: { userId, workId: item.workId, readKey: 'overall', source: 'goodreads', rating: value.rating, reflection: value.review } }) }
    }
    if (value.privateNotes) {
      const requestId = requestUUID(`goodreads-private-note:${raw.sourceId || action.importKey}`)
      if (!notes.has(requestId) && !await tx.journalEntry.findUnique({ where: { userId_requestId: { userId, requestId } } })) { notes.add(requestId); report.notes++; if (apply && item) await tx.journalEntry.create({ data: { userId, readingItemId: item.id, bookKey: item.id, requestId, title: item.work.title, authorName: item.work.authorName, isbn13: item.isbn13, kind: 'THOUGHT', text: value.privateNotes } }) }
    }
  }
  return report
}
