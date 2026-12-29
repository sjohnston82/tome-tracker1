// @vitest-environment node
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
const { snapshot, canonical } = createRequire(import.meta.url)('../../scripts/verified-migrate.cjs')
describe('reviewed migration preservation guard', () => {
  it('retains timestamps and stable numeric data in comparisons', () => {
    expect(canonical({ updatedAt: new Date('2026-12-01T00:00:00.000Z'), count: BigInt(2) })).toEqual({ count: '2', updatedAt: '2026-12-01T00:00:00.000Z' })
  })
  it('ignores row order while detecting changed existing fields including dates', async () => {
    let rows = [{ id: 'a', updatedAt: new Date('2026-12-01T00:00:00.000Z') }, { id: 'b', updatedAt: new Date('2026-12-02T00:00:00.000Z') }]
    const tx = { $queryRawUnsafe: async () => rows }, db = { $transaction: (read: (tx: unknown) => unknown) => read(tx) }
    const before = await snapshot(db, { books: ['id', 'updatedAt'] }); rows.reverse(); expect(await snapshot(db, { books: ['id', 'updatedAt'] })).toEqual(before)
    rows[0].updatedAt = new Date('2026-12-03T00:00:00.000Z'); expect(await snapshot(db, { books: ['id', 'updatedAt'] })).not.toEqual(before)
  })
})
