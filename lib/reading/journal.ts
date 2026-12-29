import { z } from 'zod'
export const journalKinds = ['THOUGHT', 'QUOTE', 'QUESTION', 'SUMMARY'] as const
export const journalLabels = { THOUGHT: 'Thought', QUOTE: 'Quote', QUESTION: 'Question', SUMMARY: 'Summary' }
const values = { kind: z.enum(journalKinds), text: z.string().min(1).max(10000).refine(value => value.trim().length > 0, 'Write a note.'), page: z.number().int().min(0).max(1000000).nullable(), chapter: z.string().trim().max(100).nullable() }
export const journalInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), bookId: z.string().uuid(), sessionId: z.string().uuid().nullable(), requestId: z.string().uuid(), ...values }).strict(),
  z.object({ action: z.literal('edit'), id: z.string().uuid(), version: z.number().int().nonnegative(), ...values }).strict(),
  z.object({ action: z.enum(['remove', 'restore']), id: z.string().uuid(), version: z.number().int().nonnegative() }).strict(),
])
export const journalQuery = z.object({ q: z.string().trim().max(200).default(''), bookId: z.string().uuid().nullable().default(null), kind: z.enum([...journalKinds, 'all']).default('all'), cursor: z.string().uuid().nullable().default(null) })
export type JournalNote = { id: string; bookId: string | null; readingItemId?: string | null; bookKey: string; sessionId: string | null; sessionKey: string | null; requestId: string; title: string; authorName: string; isbn13: string | null; kind: typeof journalKinds[number]; text: string; page: number | null; chapter: string | null; version: number; deletedAt: string | null; createdAt: string; updatedAt: string }
export type JournalResult = { entries: JournalNote[]; nextCursor: string | null; context: { title: string; sessions: { id: string; finishedAt: string | null; finishedOn?: string | null; trackedAt: string }[] } | null }
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\\`*_{}\[\]()#+.!|-]/g, '\\$&')
export function journalMarkdown(notes: Pick<JournalNote, 'title' | 'authorName' | 'kind' | 'page' | 'chapter' | 'text' | 'createdAt' | 'deletedAt'>[]) {
  return '# Tome Tracker — Private reading journal\n\n' + notes.filter(note => !note.deletedAt).map(note => `## ${escape(note.title.replace(/[\r\n]+/g, ' '))}\n\n${escape(note.authorName.replace(/[\r\n]+/g, ' '))} · ${journalLabels[note.kind]}${note.page === null ? '' : ` · Page ${note.page}`}${note.chapter ? ` · ${escape(note.chapter)}` : ''}\n\nCaptured ${note.createdAt}\n\n${note.text.split(/\r?\n/).map(line => '> ' + escape(line)).join('\n')}\n`).join('\n')
}
