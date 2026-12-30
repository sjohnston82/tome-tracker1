import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { createReadingItemWithClient } from '@/lib/reading/item-service'
import { ExcelImportError } from '../excel/model'
import { audibleDraft, hash } from './model'
import { AUDIBLE_STAGE, AUDIBLE_CATALOG, audibleCatalog } from './catalog'
import { loadAudibleState, planAudible, type AudibleReport } from './plan'
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value))
const requestId = (key: string) => { const h = hash(key); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}` }
export async function previewAudible(userId: string, raw: unknown) {
  const draft = audibleDraft.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const prior = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: AUDIBLE_STAGE } } })
    if (prior) {
      const report = prior.report as unknown as AudibleReport
      if (report?.token && (report.applied || report.summary?.review || report.rows?.some(row => row.messages.length))) {
        const dataset = `audible-import:archive:${report.token}`
        await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset } }, create: { userId, dataset, manifest: prior.manifest ?? Prisma.JsonNull, report: prior.report ?? Prisma.JsonNull }, update: {} })
      }
    }
    const state = await loadAudibleState(tx, userId), plan = planAudible(draft, state)
    const report: AudibleReport = { token: randomUUID(), ready: plan.ready, applied: false, summary: plan.summary, rows: plan.rows }
    if (Buffer.byteLength(JSON.stringify(report)) > 3000000) throw new ExcelImportError('This preview is too large. Import a smaller batch.')
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: AUDIBLE_STAGE } }, create: { userId, dataset: AUDIBLE_STAGE, manifest: json({ draft, version: state.version }), report: json(report) }, update: { manifest: json({ draft, version: state.version }), report: json(report) } })
    return report
  }, { isolationLevel: 'Serializable', timeout: 30000 }))
}
export async function applyAudible(userId: string, token: string) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const stage = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: AUDIBLE_STAGE } } })
    const report = stage?.report as unknown as AudibleReport
    if (!stage || report?.token !== token) throw new ExcelImportError('This preview is no longer current. Preview the Audible export again.', 409)
    if (report.applied) return report
    if (Date.now() - stage.updatedAt.getTime() > 86400000) throw new ExcelImportError('This preview expired. Preview the file again.', 409)
    const manifest = stage.manifest as { draft: unknown; version: string }, draft = audibleDraft.parse(manifest.draft), state = await loadAudibleState(tx, userId)
    if (state.version !== manifest.version) throw new ExcelImportError('Your reading records changed after preview. Preview again before importing.', 409)
    const plan = planAudible(draft, state)
    if (!plan.ready) throw new ExcelImportError('Correct or skip rows needing review, then preview again.', 409)
    const editions = [...(state.catalog?.editions ?? [])]
    if (editions.length + plan.actions.filter(action => !editions.some(entry => entry.key === action.value.key)).length > 10000) throw new ExcelImportError('The Audible catalog supports up to 10,000 source editions.')
    for (const action of plan.actions) {
      const { source, value } = action
      let itemId = action.itemId
      if (!itemId) {
        const { item, created } = await createReadingItemWithClient(tx, userId, { requestId: requestId(`audible:${value.key}`), title: value.title, authorName: value.authorName, ...(action.workId ? { workId: action.workId } : {}), format: 'AUDIO', access: 'DIGITAL', totalUnits: value.totalUnits, readingStatus: source.readingStatus, coverUrl: value.coverUrl }, `audible:${value.key}`, value.key)
        if (!created) throw new ExcelImportError('An audiobook changed during confirmation. Preview again to review the match.', 409)
        itemId = item.id
        if (draft.importPosition && value.position !== null) await tx.readingSession.create({ data: { readingItemId: itemId, baselinePage: value.position, totalPages: value.totalUnits, startedAt: null, source: 'audible', importKey: `audible:${value.key}` } })
      }
      if (!editions.some(entry => entry.key === value.key)) editions.push({ key: value.key, itemId, asin: value.asin, narrators: value.narrators, durationSeconds: value.durationSeconds, progress: source.progress, sourceFormat: source.sourceFormat, language: source.language, fromPlusCatalog: source.fromPlusCatalog })
    }
    const catalog = audibleCatalog.parse({ revision: randomUUID(), editions })
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: AUDIBLE_CATALOG } }, create: { userId, dataset: AUDIBLE_CATALOG, manifest: {}, report: json(catalog) }, update: { report: json(catalog) } })
    const applied = { ...report, applied: true }
    await tx.collectionImport.update({ where: { id: stage.id }, data: { report: json(applied) } })
    return applied
  }, { isolationLevel: 'Serializable', timeout: 120000 }))
}
export async function getAudibleSource(userId: string, dataset = AUDIBLE_STAGE) {
  if (dataset !== AUDIBLE_STAGE && !/^audible-import:archive:[0-9a-f-]{36}$/.test(dataset)) throw new ExcelImportError('Choose a saved Audible source.')
  const [row, sources] = await Promise.all([prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset } } }), prisma.collectionImport.findMany({ where: { userId, OR: [{ dataset: AUDIBLE_STAGE }, { dataset: { startsWith: 'audible-import:archive:' } }] }, orderBy: { updatedAt: 'desc' }, select: { dataset: true, updatedAt: true }, take: 50 })])
  const saved = row ? { draft: audibleDraft.parse((row.manifest as { draft: unknown }).draft), report: row.report as unknown as AudibleReport } : null
  return { sources, saved }
}
