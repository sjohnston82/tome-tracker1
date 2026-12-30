// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseAudible, durationSeconds, sourceProgress } from '@/lib/import/audible/model'
import { planAudible } from '@/lib/import/audible/plan'
import { audibleCatalog } from '@/lib/import/audible/catalog'
import { audibleCSV } from '../../fixtures/audible'
const state = { items: [], works: [], catalog: null }
describe('Audible Raw data parsing and preview', () => {
  it('reads actual extractor columns, preserves narrator credits and converts explicit durations', async () => {
    const draft = await parseAudible(audibleCSV(), 'audible-library.csv'), plan = planAudible(draft, state)
    expect(draft.rows.map(row => row.readingStatus)).toEqual(['READ','READING'])
    expect(draft.rows[1].authorName).toBe('Ari Vale / Mona Reed')
    expect(plan.summary).toMatchObject({ add: 2, positions: 1, review: 0 }); expect(plan.ready).toBe(true)
    expect(plan.actions[0].value).toMatchObject({ asin: 'B000TEST01', narrators: ['Naomi Voice','Ellis Reader'], durationSeconds: 64740, totalUnits: 1079, position: null })
    expect(plan.actions[1].value.position).toBe(41)
  })
  it('accepts BOMs, quoted commas, non-ASCII credits and the exporter’s .txt extension', async () => {
    const draft = await parseAudible('\uFEFF'+audibleCSV({ Title: 'A title, with a comma', Authors: 'Zoë Author', Narrators: 'Renée Reader' }), 'export.txt')
    expect(draft.rows[0]).toMatchObject({ title: 'A title, with a comma', authorName: 'Zoë Author', narrators: 'Renée Reader' })
  })
  it('handles clock and explicit-unit durations while rejecting ambiguous, impossible and excessive lengths', () => {
    expect(durationSeconds('17:59:30')).toBe(64770); expect(durationSeconds('1 hour and 2 minutes')).toBe(3720); expect(durationSeconds('45m')).toBe(2700); expect(durationSeconds('1.5 hours')).toBe(5400)
    for (const raw of ['17','12:90','-5m','5m garbage','100000h','1h 2h']) expect(durationSeconds(raw)).toBeNull()
    expect(sourceProgress('28h 45m left', 105960)).toMatchObject({ status: 'READING', position: 41 })
    expect(sourceProgress('Finished', 100)).toMatchObject({ status: 'READ', position: null })
    expect(sourceProgress('200h left', 100)).toMatchObject({ status: 'UNKNOWN', position: null })
  })
  it('never interprets ASINs as ISBNs and flags unsafe cover URLs and missing metadata', async () => {
    const draft = await parseAudible(audibleCSV({ ASIN: 'bad', Cover: 'https://evil.example/image', Length: '600' }), 'audio.csv')
    const plan = planAudible(draft, state); expect(plan.ready).toBe(false); expect(plan.rows[0].action).toBe('review'); expect(plan.rows[0].messages.join(' ')).toContain('not an ISBN')
  })
  it('rejects formula exports, duplicate headers, wrong formats and oversized files', async () => {
    await expect(parseAudible(audibleCSV({ Title: '=HYPERLINK("url","title")' }), 'audio.csv')).rejects.toThrow('formulas')
    await expect(parseAudible('Title,Authors,ASIN,ASIN\nBook,Writer,B000TEST01,B000TEST01', 'audio.csv')).rejects.toThrow('Duplicate')
    await expect(parseAudible('PK', 'audio.xlsx')).rejects.toThrow('Raw data')
    await expect(parseAudible('x'.repeat(4000001), 'audio.csv')).rejects.toMatchObject({ status: 413 })
  })
  it('deduplicates repeated ASINs but blocks conflicting duplicates atomically', async () => {
    const draft = await parseAudible(audibleCSV(), 'audio.csv'); draft.rows.push({ ...draft.rows[0], row: 4 })
    expect(planAudible(draft, state).summary).toMatchObject({ add: 2, duplicate: 1, review: 0 })
    draft.rows[2].narrators = 'Different Reader'
    const conflict = planAudible(draft, state); expect(conflict.ready).toBe(false); expect(conflict.summary.review).toBe(2); expect(conflict.actions).toHaveLength(1)
  })
  it('holds foreign record and work selections for review instead of linking them', async () => {
    const draft = await parseAudible(audibleCSV(), 'audio.csv')
    draft.rows[0].match = crypto.randomUUID()
    draft.rows[1].workId = crypto.randomUUID()
    const plan = planAudible(draft, state)
    expect(plan.ready).toBe(false)
    expect(plan.summary.review).toBe(2)
    expect(plan.actions).toHaveLength(0)
  })
  it('rejects forged catalog keys and distinct ASINs sharing a reading record', () => {
    const itemId = crypto.randomUUID(), revision = crypto.randomUUID()
    const edition = { key: 'asin:B000TEST01', itemId, asin: 'B000TEST01', narrators: [], durationSeconds: null, progress: '', sourceFormat: '', language: '', fromPlusCatalog: '' }
    expect(audibleCatalog.safeParse({ revision, editions: [edition] }).success).toBe(true)
    expect(audibleCatalog.safeParse({ revision, editions: [{ ...edition, key: 'asin:B000TEST02' }] }).success).toBe(false)
    expect(audibleCatalog.safeParse({ revision, editions: [edition, { ...edition, key: 'asin:B000TEST02', asin: 'B000TEST02' }] }).success).toBe(false)
    expect(audibleCatalog.safeParse({ revision, editions: [edition, { ...edition, key: `fallback:${'a'.repeat(64)}`, asin: null }] }).success).toBe(true)
  })
})
