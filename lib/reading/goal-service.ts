import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { GOAL_PREFIX, goalInput, type ReadingGoals } from './goals'
import { ReadingError } from './service'
export async function getGoals(userId: string, year: number): Promise<ReadingGoals> {
  goalInput.shape.year.parse(year)
  const row = await prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: `${GOAL_PREFIX}${year}` } } })
  return row ? goalInput.parse(row.report) : { year, revision: null, bookTarget: null, monthlyPageTarget: null, countRereads: true }
}
export async function saveGoals(userId: string, raw: ReadingGoals) {
  const input = goalInput.parse(raw), dataset = `${GOAL_PREFIX}${input.year}`
  return retryTransaction(() => prisma.$transaction(async tx => {
    const row = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset } } })
    const current = row ? goalInput.parse(row.report) : null
    if ((current?.revision ?? null) !== input.revision) throw new ReadingError(409, 'Your goals changed elsewhere. Reload them before saving.')
    const report = { ...input, revision: crypto.randomUUID() }
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset } }, create: { userId, dataset, manifest: {}, report }, update: { report } })
    return report
  }, { isolationLevel: 'Serializable' }))
}
