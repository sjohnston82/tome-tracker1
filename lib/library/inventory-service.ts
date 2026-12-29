import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ReadingError } from '@/lib/reading/service'
import { normalizeToIsbn13, isValidIsbn13, isValidIsbn10 } from '@/lib/books/isbn'
import { INVENTORY, inventoryInput, inventoryState, inventoryCounts, type InventoryState } from './inventory'
export async function getInventory(userId: string) {
  const [row, history] = await Promise.all([prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: INVENTORY } } }), prisma.collectionImport.findMany({ where: { userId, dataset: { startsWith: `${INVENTORY}:` } }, orderBy: { updatedAt: 'desc' }, take: 10 })])
  return { state: row ? inventoryState.parse(row.report) : null, history: history.map(row => { const state = inventoryState.parse(row.report); return { id: state.id, startedAt: state.startedAt, completedAt: state.completedAt, ...inventoryCounts(state) } }) }
}
export async function saveInventory(userId: string, raw: unknown) {
  const input = inventoryInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const row = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: INVENTORY } } })
    let state: InventoryState | null = row ? inventoryState.parse(row.report) : null
    if (state?.requests.includes(input.requestId)) return state
    if ((state?.revision ?? null) !== input.revision) throw new ReadingError(409, 'This inventory changed elsewhere. Refresh before continuing.')
    const now = new Date().toISOString()
    if (input.action === 'start') {
      if (state && !state.completedAt) throw new ReadingError(409, 'An inventory is already active. Resume or finish it first.')
      if (state) await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: `${INVENTORY}:${state.id}` } }, create: { userId, dataset: `${INVENTORY}:${state.id}`, manifest: {}, report: state }, update: {} })
      const books = await tx.book.findMany({ where: { userId }, include: { author: true }, orderBy: { title: 'asc' }, take: 10001 })
      if (books.length > 10000) throw new ReadingError(400, 'An inventory supports up to 10,000 copies.')
      state = { id: randomUUID(), revision: randomUUID(), startedAt: now, completedAt: null, requests: [], copies: books.map(book => ({ bookId: book.id, title: book.title, author: book.author.name, isbn13: book.isbn13, isbn10: book.isbn10, location: book.shelfLocation, loanedTo: book.loanedTo, seenAt: null })), issues: [] }
    } else {
      if (!state || state.completedAt) throw new ReadingError(409, 'Start an inventory before checking copies.')
      const see = async (id: string, seen = true) => {
        const copy = state!.copies.find(copy => copy.bookId === id)
        if (!copy || !await tx.book.findFirst({ where: { id, userId }, select: { id: true } })) throw new ReadingError(404, 'That copy is no longer part of this inventory. New additions belong in the next audit.')
        copy.seenAt = seen ? now : null
      }
      if (input.action === 'check') await see(input.bookId, input.seen)
      if (input.action === 'scan') {
        const code = input.code.replace(/[-\s]/g, '').toUpperCase()
        if (!isValidIsbn10(code) && !isValidIsbn13(code)) throw new ReadingError(400, 'Enter a valid printed ISBN or scan the book barcode, including its small supplement when needed.')
        const isbn = normalizeToIsbn13(code)
        const own = (await tx.book.findMany({ where: { userId }, select: { id: true, isbn13: true, isbn10: true } })).filter(book => (book.isbn13 && normalizeToIsbn13(book.isbn13) === isbn) || (book.isbn10 && normalizeToIsbn13(book.isbn10) === isbn))
        const candidates = own.filter(book => state!.copies.some(copy => copy.bookId === book.id))
        if (candidates.length === 1) await see(candidates[0].id)
        else {
          if (state.issues.length >= 10000) throw new ReadingError(400, 'This audit has reached its review limit.')
          if (!state.issues.some(issue => issue.code === code && !issue.resolved)) state.issues.push({ id: input.requestId, code, candidates: candidates.map(book => book.id), resolved: false, bookId: null })
        }
      }
      if (input.action === 'resolve') {
        const issue = state.issues.find(issue => issue.id === input.issueId)
        if (!issue || issue.resolved) throw new ReadingError(409, 'This review item has already changed.')
        if (input.bookId) await see(input.bookId)
        issue.resolved = true; issue.bookId = input.bookId
      }
      if (input.action === 'finish') state.completedAt = now
    }
    if (state.requests.length >= 20000) throw new ReadingError(400, 'Finish this inventory before recording more checks.')
    state.requests.push(input.requestId); state.revision = randomUUID()
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: INVENTORY } }, create: { userId, dataset: INVENTORY, manifest: {}, report: state }, update: { report: state } })
    return state
  }, { isolationLevel: 'Serializable', timeout: 30000 }))
}
