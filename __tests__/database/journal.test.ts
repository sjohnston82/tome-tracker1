// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getJournal, saveJournal } from '@/lib/reading/journal-service'
import { journalQuery } from '@/lib/reading/journal'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { libraryAction } from '@/lib/books/library-actions'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Journal tests require an enabled disposable local database.')
describe('private reading journal persistence', () => {
  let owner: string, other: string, target: string, bookId: string, sessionId: string, noteId: string
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other', 'restore'].map(label => prisma.user.create({ data: { email: `journal-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other, target] = users.map(user => user.id)
    const author = await prisma.author.create({ data: { userId: owner, name: 'Journal Writer' } })
    bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'Anchor book', source: 'MANUAL', readingStatus: 'READING' } })).id
    sessionId = (await prisma.readingSession.create({ data: { bookId, totalPages: 300 } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other, target].filter(Boolean) } } }); await prisma.$disconnect() })
  const create = (requestId = crypto.randomUUID()) => ({ action: 'create' as const, bookId, sessionId, requestId, kind: 'QUOTE' as const, text: 'The Lighthouse passage stays with me.', page: 224, chapter: 'Chapter 12' })
  it('captures anchors once on retry, protects sessions/accounts and does not log pages', async () => {
    const input = create()
    await expect(saveJournal(other, input)).rejects.toMatchObject({ status: 404 })
    await expect(saveJournal(owner, { ...input, sessionId: crypto.randomUUID() })).rejects.toMatchObject({ status: 404 })
    const results = await Promise.all([saveJournal(owner, input), saveJournal(owner, input)])
    noteId = results[0].id
    expect(results[1].id).toBe(noteId)
    await expect(saveJournal(owner, { ...input, text: 'Different content' })).rejects.toMatchObject({ status: 409 })
    expect(results[0]).toMatchObject({ page: 224, chapter: 'Chapter 12', bookKey: bookId, sessionKey: sessionId })
    expect(await prisma.readingLog.count({ where: { sessionId } })).toBe(0)
  })
  it('searches text/type privately and rejects stale edits while supporting removal undo', async () => {
    expect((await getJournal(owner, journalQuery.parse({ q: 'lighthouse', kind: 'QUOTE' }))).entries).toHaveLength(1)
    expect((await getJournal(other, journalQuery.parse({ q: 'lighthouse' }))).entries).toHaveLength(0)
    await expect(getJournal(other, journalQuery.parse({ bookId }))).rejects.toMatchObject({ status: 404 })
    const edited = await saveJournal(owner, { action: 'edit', id: noteId, version: 0, kind: 'THOUGHT', text: 'Changed my interpretation', page: 224, chapter: 'Chapter 12' })
    await expect(saveJournal(owner, { action: 'remove', id: noteId, version: 0 })).rejects.toMatchObject({ status: 409 })
    await expect(saveJournal(other, { action: 'remove', id: noteId, version: edited.version })).rejects.toMatchObject({ status: 404 })
    const removed = await saveJournal(owner, { action: 'remove', id: noteId, version: edited.version })
    expect((await getJournal(owner, journalQuery.parse({}))).entries).toHaveLength(0)
    await saveJournal(owner, { action: 'restore', id: noteId, version: removed.version })
    expect((await getJournal(owner, journalQuery.parse({}))).entries[0].text).toBe('Changed my interpretation')
  })
  it('preserves edition snapshots through metadata corrections, deletion and copy undo', async () => {
    await prisma.book.update({ where: { id: bookId }, data: { title: 'Corrected title' } })
    expect((await getJournal(owner, journalQuery.parse({}))).entries[0].title).toBe('Anchor book')
    const book = await prisma.book.findUniqueOrThrow({ where: { id: bookId } })
    const action = await libraryAction(owner, { action: 'remove', id: bookId, updatedAt: book.updatedAt.toISOString() })
    const orphan = (await getJournal(owner, journalQuery.parse({}))).entries[0]
    expect(orphan).toMatchObject({ bookId: null, sessionId: null, page: 224, title: 'Anchor book' })
    if (!('undo' in action) || !action.undo) throw new Error('Expected undo')
    await libraryAction(owner, { action: 'undo', token: action.undo.token })
    expect((await getJournal(owner, journalQuery.parse({}))).entries[0]).toMatchObject({ bookId, sessionId, page: 224 })
  })
  it('backs up and remaps notes without losing their anchor or content', async () => {
    const backup = await exportBackup(owner)
    await restoreBackup(target, backup)
    const restored = await exportBackup(target)
    expect(restored.journal[0]).toMatchObject({ text: 'Changed my interpretation', page: 224, chapter: 'Chapter 12', title: 'Anchor book' })
    expect(restored.journal[0].bookId).not.toBe(bookId)
    expect(restored.journal[0].bookKey).toBe(restored.journal[0].bookId)
    expect(restored.journal[0].sessionKey).toBe(restored.journal[0].sessionId)
  })
  it('paginates without exposing another account’s cursor', async () => {
    await prisma.journalEntry.createMany({ data: Array.from({ length: 52 }, (_, index) => ({ userId: owner, bookId, bookKey: bookId, requestId: crypto.randomUUID(), title: 'Anchor book', authorName: 'Journal Writer', kind: 'QUESTION', text: `Pagination note ${index}` })) })
    const first = await getJournal(owner, journalQuery.parse({ kind: 'QUESTION' }))
    expect(first.entries).toHaveLength(50)
    const second = await getJournal(owner, journalQuery.parse({ kind: 'QUESTION', cursor: first.nextCursor }))
    expect(second.entries).toHaveLength(2)
    expect(second.entries.some(note => first.entries.some(old => old.id === note.id))).toBe(false)
    await expect(getJournal(other, journalQuery.parse({ cursor: first.nextCursor }))).rejects.toMatchObject({ status: 400 })
  })
})
