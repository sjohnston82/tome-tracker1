import { z } from 'zod'
export const UP_NEXT_DATASET = 'tome:up-next'
export const upNextState = z.object({ revision: z.string().uuid(), bookIds: z.array(z.string().uuid()).max(5) }).strict().refine(value => new Set(value.bookIds).size === value.bookIds.length, 'Each book can appear only once.')
export const upNextInput = z.object({ revision: z.string().uuid().nullable(), bookIds: z.array(z.string().uuid()).max(5) }).strict().refine(value => new Set(value.bookIds).size === value.bookIds.length, 'Each book can appear only once.')
export type QueueBook = { id: string; title: string; coverUrl: string | null; readingStatus: string; loanedTo: string | null; author: { name: string } }
export type UpNext = { revision: string | null; bookIds: string[]; books: QueueBook[] }
export function remapUpNext(input: unknown, books: Map<string, string>) {
  const state = upNextState.parse(input)
  return { revision: state.revision, bookIds: state.bookIds.flatMap(id => books.has(id) ? [books.get(id)!] : []) }
}
