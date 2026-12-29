import { z } from 'zod'
export const GOODREADS_STAGE = 'goodreads-import:preview'
export const GOODREADS_IDS = 'goodreads-import:source-ids'
export const goodreadsIds = z.record(z.string().min(1).max(100), z.string().uuid())
export function remapGoodreadsIds(input: unknown, books: Map<string, string>) {
  return Object.fromEntries(Object.entries(goodreadsIds.parse(input)).flatMap(([key, id]) => books.has(id) ? [[key, books.get(id)!]] : []))
}
