import type { Prisma } from '@prisma/client'
import { createHash } from 'node:crypto'
import { ownershipIdentity } from '@/lib/series/catalog-view'
import { reflectionSubject } from '@/lib/reading/reflection-service'
import { emptyDetailReport, normalizeReadingDetails, type DetailReport, type ReadingDetails } from './details'
import type { GoodreadsDraft } from './model'
import type { planExcelImport } from '../excel/plan'
export const requestUUID = (key: string) => { const h = createHash('sha256').update(key).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}` }

// Preview and apply use the same decisions. Existing history/opinions always win;
// raw source strings remain in the saved manifest for explicit manual review.
export async function processReadingDetails(tx: Prisma.TransactionClient, userId: string, draft: GoodreadsDraft, physical: ReturnType<typeof planExcelImport>, apply?: { ids: Map<number, string>; created: Set<number> }): Promise<DetailReport> {
  const report = emptyDetailReport()
  if (draft.includeReadingDetails === false) return report
  const rows = new Map(draft.rows.map(row => [row.row, row]))
  const [books, works, sessions, opinions, notes] = await Promise.all([
    tx.book.findMany({ where: { userId }, include: { author: true, contents: true } }), tx.work.findMany({ where: { userId } }),
    tx.readingSession.findMany({ where: { book: { userId } } }), tx.readingReflection.findMany({ where: { userId } }), tx.journalEntry.findMany({ where: { userId }, select: { requestId: true } }),
  ])
  const selected = draft.detailFields
  const selectedRaw = (raw: ReadingDetails) => ({ ...raw, ...(selected ? { rating: selected.ratings ? raw.rating : '', review: selected.reviews ? raw.review : '', privateNotes: selected.notes ? raw.privateNotes : '', shelves: selected.tags ? raw.shelves : '', dateRead: selected.dates ? raw.dateRead : '', readCount: selected.dates ? raw.readCount : '' } : {}) })
  const blockedRows = new Set<number>()
  const signature = (value: unknown) => JSON.stringify(value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([key]) => !['sourceId', 'dateAdded'].includes(key))) : null)
  for (const action of physical.actions) if (action.duplicateOf !== null && signature(rows.get(action.source.row)?.readingDetails ? selectedRaw(rows.get(action.source.row)!.readingDetails!) : null) !== signature(rows.get(action.duplicateOf)?.readingDetails ? selectedRaw(rows.get(action.duplicateOf)!.readingDetails!) : null)) blockedRows.add(action.duplicateOf)
  const opinionGroups = new Map<string, Set<string>>()
  for (const row of draft.rows.filter(row => row.destination === 'library' && row.readingDetails)) {
    const value = normalizeReadingDetails(selectedRaw(row.readingDetails!)), key = ownershipIdentity(row.title, row.authorName)
    if (value.rating !== null || value.review) { const entries = opinionGroups.get(key) ?? new Set(); entries.add(JSON.stringify([value.rating, value.review])); opinionGroups.set(key, entries) }
  }
  const planned = new Set<string>()
  for (const action of physical.actions) {
    if (!['add', 'reuse'].includes(action.result.action)) continue
    const row = rows.get(action.source.row)!, raw = row.readingDetails
    if (!raw) continue
    const bookId = apply?.ids.get(row.row) ?? action.existingId ?? undefined
    const issue = (message: string) => report.issues.push({ row: row.row, title: row.title, ...(bookId ? { bookId } : {}), message })
    if (blockedRows.has(row.row)) { issue('Repeated rows disagree about reading details. Those details are held for review; the physical edition is still counted once.'); continue }
    const value = normalizeReadingDetails(selectedRaw(raw))
    value.issues.forEach(issue)
    const book = books.find(book => book.id === bookId)
    const isNew = apply ? apply.created.has(row.row) : action.result.action === 'add'
    const sourceKey = raw.sourceId || action.key
    const ownSessions = bookId ? sessions.filter(session => session.bookId === bookId) : []
    const imported = ownSessions.find(session => session.importKey === `goodreads:${sourceKey}`)
    if (value.date) {
      if (row.readingStatus !== 'READ' || (book && book.readingStatus !== 'READ')) issue('The source finish date is preserved, but this row is not marked Read. No completion is invented.')
      else if (imported) { if (imported.finishedOn !== value.date) issue(`Your saved finish date (${imported.finishedOn ?? 'timestamped history'}) is kept; the export says ${value.date}. Correct it from the book’s reading history if needed.`) }
      else if (ownSessions.length) issue('This book already has reading history. Its saved sessions are kept; the source finish date remains available for review.')
      else {
        report.dates++
        if (apply && bookId) sessions.push(await tx.readingSession.create({ data: { bookId, finishedOn: value.date, source: 'goodreads', importKey: `goodreads:${sourceKey}`, totalPages: value.pages } }))
      }
    }
    if (value.tags.length) {
      if (!isNew) { if (value.tags.some(tag => !book?.tags.includes(tag))) issue('Existing tags are kept. Source custom shelves remain available here rather than replacing your organization.') }
      else { report.tagBooks++; if (apply && bookId) await tx.book.update({ where: { id: bookId, userId }, data: { tags: value.tags } }) }
    }
    if (value.rating !== null || value.review) {
      const identity = ownershipIdentity(book?.title ?? row.title, book?.author.name ?? row.authorName)
      const sourceIdentity = ownershipIdentity(row.title, row.authorName)
      const linked = book?.workId ? works.find(work => work.id === book.workId && (book.contents.length < 2 || ownershipIdentity(work.title, work.authorName) === identity)) : null
      const matches = linked ? [linked] : works.filter(work => ownershipIdentity(work.title, work.authorName) === identity)
      const existing = matches.length === 1 ? opinions.find(opinion => opinion.workId === matches[0].id) : undefined
      if ((opinionGroups.get(sourceIdentity)?.size ?? 0) > 1) issue('Rows propose different shared ratings/reviews for this work. They are held for manual review instead of choosing one.')
      else if (matches.length > 1) issue('More than one catalog work matches this opinion. Resolve the duplicate metadata before importing its rating/review.')
      else if (existing) { if ((value.rating !== null && existing.rating !== value.rating) || (value.review && existing.reflection !== value.review)) issue('Your saved rating/reflection is kept. The different source opinion is available in this report and the source details.') }
      else if (!planned.has(matches[0]?.id ?? identity)) {
        planned.add(matches[0]?.id ?? identity); if (value.rating !== null) report.ratings++; if (value.review) report.reviews++
        if (apply && bookId) {
          const target = await reflectionSubject(tx, userId, bookId, true)
          if (!works.some(work => work.id === target.work!.id)) works.push(target.work!)
          opinions.push(await tx.readingReflection.create({ data: { userId, workId: target.work!.id, readKey: 'overall', source: 'goodreads', rating: value.rating, reflection: value.review } }))
        }
      }
    }
    if (value.privateNotes) {
      const requestId = requestUUID(`goodreads-private-note:${sourceKey}`)
      if (!notes.some(note => note.requestId === requestId)) {
        report.notes++
        if (apply && bookId && book) { await tx.journalEntry.create({ data: { userId, bookId, bookKey: bookId, requestId, title: book.title, authorName: book.author.name, isbn13: book.isbn13, kind: 'THOUGHT', text: value.privateNotes } }); notes.push({ requestId }) }
      }
    }
  }
  return report
}
