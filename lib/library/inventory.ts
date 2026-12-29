import { z } from 'zod'
export const INVENTORY = 'tome:inventory-audit'
const copy = z.object({ bookId: z.string().uuid().nullable(), title: z.string().max(10000), author: z.string().max(10000), isbn13: z.string().nullable(), isbn10: z.string().nullable(), location: z.string().nullable(), loanedTo: z.string().nullable(), seenAt: z.iso.datetime().nullable() }).strict()
const issue = z.object({ id: z.string().uuid(), code: z.string().max(40), candidates: z.array(z.string().uuid()).max(100), resolved: z.boolean(), bookId: z.string().uuid().nullable() }).strict()
export const inventoryState = z.object({ id: z.string().uuid(), revision: z.string().uuid(), startedAt: z.iso.datetime(), completedAt: z.iso.datetime().nullable(), copies: z.array(copy).max(10000), issues: z.array(issue).max(10000), requests: z.array(z.string().uuid()).max(20000) }).strict()
export type InventoryState = z.infer<typeof inventoryState>
const context = { revision: z.string().uuid(), requestId: z.string().uuid() }
export const inventoryInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), revision: z.string().uuid().nullable(), requestId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('scan'), ...context, code: z.string().trim().max(40) }).strict(),
  z.object({ action: z.literal('check'), ...context, bookId: z.string().uuid(), seen: z.boolean() }).strict(),
  z.object({ action: z.literal('resolve'), ...context, issueId: z.string().uuid(), bookId: z.string().uuid().nullable() }).strict(),
  z.object({ action: z.literal('finish'), ...context }).strict(),
])
export function inventoryCounts(state: InventoryState) { return { total: state.copies.length, seen: state.copies.filter(copy => copy.seenAt).length, unchecked: state.copies.filter(copy => !copy.seenAt).length, review: state.issues.filter(issue => !issue.resolved).length } }
export function remapInventory(raw: unknown, books: Map<string, string>) {
  const state = inventoryState.parse(raw)
  return { ...state, copies: state.copies.map(copy => ({ ...copy, bookId: copy.bookId ? books.get(copy.bookId) ?? null : null })), issues: state.issues.map(issue => ({ ...issue, candidates: issue.candidates.flatMap(id => books.has(id) ? [books.get(id)!] : []), bookId: issue.bookId ? books.get(issue.bookId) ?? null : null })) }
}
export const isInventory = (dataset: string) => dataset === INVENTORY || dataset.startsWith(`${INVENTORY}:`)
