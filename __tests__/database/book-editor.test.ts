// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { updateBook } from '@/lib/books/service';
import { updateBookSchema } from '@/lib/books/validation';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Editor tests require an explicitly enabled disposable localhost database.');
const users: string[] = []; let owner: string, other: string;
beforeEach(async () => { owner = (await prisma.user.create({ data: { email: `editor-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; other = (await prisma.user.create({ data: { email: `editor-other-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; users.push(owner, other); });
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect(); });
async function copy() { const author = await prisma.author.create({ data: { userId: owner, name: 'Original Author' } }); return prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A Novel', source: 'MANUAL', readingStatus: 'READING', coverUrl: 'https://example.test/manual.jpg', coverLocked: true, tags: ['kept'], shelfLocation: 'Study' } }); }
describe('versioned book editing', () => {
  it('atomically saves metadata, status and shelf while preserving cover locks, ownership and reading history', async () => {
    const book = await copy(); const session = await prisma.readingSession.create({ data: { bookId: book.id, baselinePage: 10, totalPages: 200 } });
    const result = await updateBook(owner, book.id, updateBookSchema.parse({ expectedUpdatedAt: book.updatedAt.toISOString(), title: 'Corrected', authorName: 'Corrected Author', readingStatus: 'READ', shelfLocation: 'Hall' }));
    expect(result.success).toBe(true); expect(result.book).toMatchObject({ title: 'Corrected', readingStatus: 'READ', shelfLocation: 'Hall', userId: owner, coverLocked: true, coverUrl: book.coverUrl, tags: ['kept'], author: { name: 'Corrected Author' } });
    expect(await prisma.readingSession.findUnique({ where: { id: session.id } })).toMatchObject({ totalPages: 200, baselinePage: 10 });
  });
  it('rejects stale drafts before creating authors or replacing newer fields', async () => {
    const book = await copy(); await updateBook(owner, book.id, { shelfLocation: 'Newer shelf' });
    const result = await updateBook(owner, book.id, { expectedUpdatedAt: book.updatedAt.toISOString(), authorName: 'Stale Author', title: 'Stale', shelfLocation: 'Old shelf' });
    expect(result.error).toBe('BOOK_CHANGED'); expect(await prisma.author.count({ where: { userId: owner, name: 'Stale Author' } })).toBe(0);
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ title: 'A Novel', shelfLocation: 'Newer shelf' });
  });
  it('allows only one of two concurrent drafts to save', async () => {
    const book = await copy(); const edits = await Promise.all(['First', 'Second'].map(title => updateBook(owner, book.id, { expectedUpdatedAt: book.updatedAt.toISOString(), title })));
    expect(edits.filter(result => result.success)).toHaveLength(1); expect(edits.filter(result => result.error === 'BOOK_CHANGED')).toHaveLength(1);
  });
  it('rejects another account and foreign work links before mutating authors or copy details', async () => {
    const book = await copy(); expect((await updateBook(other, book.id, { expectedUpdatedAt: book.updatedAt.toISOString(), shelfLocation: 'Foreign' })).error).toBe('NOT_FOUND');
    const work = await prisma.work.create({ data: { userId: other, title: 'Foreign Work', authorName: 'Other Writer' } }); expect((await updateBook(owner, book.id, { expectedUpdatedAt: book.updatedAt.toISOString(), workId: work.id, authorName: 'Foreign author' })).error).toBe('WORK_NOT_FOUND');
    expect(await prisma.author.count({ where: { userId: owner, name: 'Foreign author' } })).toBe(0); expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ shelfLocation: 'Study', workId: null });
  });
});
