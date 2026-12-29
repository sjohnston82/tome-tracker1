import { readingOwner } from './parent'
import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ReadingError } from './service'
import { timeInput } from './timer'
export async function getReadingTime(userId: string, sessionId: string) {
  if (!await prisma.readingSession.findFirst({ where: { id: sessionId, ...readingOwner(userId) }, select: { id: true } })) throw new ReadingError(404, 'Reading session not found.')
  return prisma.readingTime.findMany({ where: { sessionId }, orderBy: [{ beganAt: 'desc' }, { id: 'desc' }] })
}
export async function saveReadingTime(userId: string, sessionId: string, raw: unknown) {
  const input = timeInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const session = await tx.readingSession.findFirst({ where: { id: sessionId, ...readingOwner(userId) } })
    if (!session) throw new ReadingError(404, 'Reading session not found.')
    if (input.action === 'create') {
      const replay = await tx.readingTime.findUnique({ where: { sessionId_requestId: { sessionId, requestId: input.requestId } } })
      if (replay) {
        if (replay.seconds !== input.seconds || replay.beganAt.toISOString() !== input.beganAt || replay.endedAt.toISOString() !== input.endedAt || replay.startPage !== input.startPage || replay.endPage !== input.endPage) throw new ReadingError(409, 'This timer interval was already saved with different values. Refresh before editing it.')
        return replay
      }
      if (await tx.readingTime.count({ where: { sessionId } }) >= 10000) throw new ReadingError(400, 'This read has reached its timer interval limit.')
    }
    const current = input.action === 'create' ? null : await tx.readingTime.findFirst({ where: { id: input.id, sessionId } })
    if (input.action !== 'create' && !current) throw new ReadingError(404, 'Timer interval not found.')
    if (input.action !== 'create' && current!.version !== input.version) throw new ReadingError(409, 'This interval changed elsewhere. Refresh before editing.')
    if (input.action === 'remove') return tx.readingTime.delete({ where: { id: input.id } })
    const beganAt = input.action === 'create' ? new Date(input.beganAt) : current!.beganAt, endedAt = input.action === 'create' ? new Date(input.endedAt) : current!.endedAt
    if (endedAt < beganAt || endedAt.getTime() > Date.now() + 60000 || beganAt.getTime() < session.trackedAt.getTime() - 2000 || input.seconds * 1000 > endedAt.getTime() - beganAt.getTime() + 2000) throw new ReadingError(400, 'Measured time must fit within a real interval after tracking began. Suspended or hidden time is not estimated.')
    if ((input.startPage === null) !== (input.endPage === null) || (input.startPage !== null && input.endPage !== null && (input.endPage < input.startPage || input.startPage < session.baselinePage || (session.totalPages !== null && input.endPage > session.totalPages)))) throw new ReadingError(400, 'Choose a valid start/end page pair, or leave both unknown.')
    const overlap = await tx.readingTime.findFirst({ where: { session: readingOwner(userId), id: { not: current?.id }, beganAt: { lt: endedAt }, endedAt: { gt: beganAt } } })
    if (overlap) throw new ReadingError(409, 'Another saved reading timer overlaps this interval. Review it instead of counting the same time twice.')
    const data = { seconds: input.seconds, startPage: input.startPage, endPage: input.endPage }
    return input.action === 'create' ? tx.readingTime.create({ data: { ...data, sessionId, requestId: input.requestId, beganAt, endedAt } }) : tx.readingTime.update({ where: { id: current!.id }, data: { ...data, source: 'manual', version: { increment: 1 } } })
  }, { isolationLevel: 'Serializable' }))
}
