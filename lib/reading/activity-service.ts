import { readingOwner } from './parent';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { buildReadingActivity } from './activity';

export async function getReadingActivity(userId: string, year: number, timeZone: string) {
  return prisma.$transaction(async tx => {
    const [sessions, undated, unownedUndated] = await Promise.all([
      tx.readingSession.findMany({
        where: readingOwner(userId),
        select: { id: true, baselinePage: true, readingItem: { select: { id: true, format: true, work: { select: { title: true, authorName: true } } } }, finishedAt: true, finishedOn: true, book: { select: { id: true, title: true, author: { select: { name: true } } } }, logs: { select: { id: true, page: true, occurredAt: true, createdAt: true } } },
      }),
      tx.book.count({ where: { userId, readingStatus: 'READ', readingSessions: { none: { OR: [{ finishedAt: { not: null } }, { finishedOn: { not: null } }] } } } }),
      tx.readingItem.count({ where: { userId, readingStatus: 'READ', readingSessions: { none: { OR: [{ finishedAt: { not: null } }, { finishedOn: { not: null } }] } } } }),
    ]);
    const mapped = sessions.map(session => ({ ...session, book: session.book ?? { id: `reading-item:${session.readingItem!.id}`, title: session.readingItem!.work.title, author: { name: session.readingItem!.work.authorName } }, dateOnly: !!session.finishedOn, finishedAt: session.finishedAt?.toISOString() ?? session.finishedOn, logs: session.logs.map(log => ({ ...log, occurredAt: log.occurredAt.toISOString(), createdAt: log.createdAt.toISOString() })) }));
    const result = buildReadingActivity(mapped.map(session => session.readingItem?.format === 'AUDIO' ? { ...session, baselinePage: 0, logs: session.logs.map(log => ({ ...log, page: 0 })) } : session), year, timeZone, undated + unownedUndated);
    const audio = mapped.filter(session => session.readingItem?.format === 'AUDIO');
    return audio.length ? { ...result, listeningMinutes: buildReadingActivity(audio, year, timeZone).totals.pages } : result;

  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 });
}
