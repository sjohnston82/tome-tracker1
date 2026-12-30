import type { Prisma } from '@prisma/client'
import { ownershipIdentity } from '@/lib/series/catalog-view'
import { audibleCatalog, type AudioEdition } from './catalog'
import { audibleDraft, durationSeconds, sourceProgress, hash, type AudibleDraft, type AudibleRow } from './model'

export type ExistingAudio = { id: string; format: string; access: string; totalUnits: number | null; coverUrl: string | null; readingStatus: string; workId: string; work: { id: string; title: string; authorName: string }; readingSessions: { id: string; version: number }[] }
export function normalizeAudible(row: AudibleRow) {
  const errors: string[] = [], warnings: string[] = [], title = row.title.trim(), authorName = row.authorName.trim(), asin = row.asin.trim().toUpperCase()
  if (!title || !authorName) errors.push('Title and author are required.')
  if (asin && !/^[A-Z0-9]{10}$/.test(asin)) errors.push('ASIN must contain exactly ten letters or digits. It is not an ISBN; correct it or leave it blank.')
  const narrators = row.narrators.split(/\s*[;|]\s*|,\s*/).map(value => value.trim()).filter(Boolean)
  if (narrators.length > 30 || narrators.some(value => value.length > 200)) errors.push('Use at most 30 narrator names, up to 200 characters each.')
  const seconds = durationSeconds(row.duration)
  if (row.duration && (seconds === null || seconds === 0)) errors.push('Use a duration such as 17h 59m or 17:59:00, or clear an unknown length. Bare numbers have no assumed unit.')
  const duration = seconds && seconds > 0 ? seconds : null
  if (!duration) warnings.push('Duration is unknown. You can set it later; no page count will be substituted.')
  let coverUrl: string | null = row.coverUrl.trim() || null
  if (coverUrl) try { const url = new URL(coverUrl); if (url.protocol !== 'https:' || url.username || url.password || url.port || !['m.media-amazon.com','images-na.ssl-images-amazon.com','images-eu.ssl-images-amazon.com','images.amazon.com','covers.openlibrary.org','books.google.com','books.googleusercontent.com'].includes(url.hostname)) throw new Error(); } catch { errors.push('Use a supported HTTPS Amazon, Open Library or Google Books cover address, or clear it.'); coverUrl = null }
  const source = sourceProgress(row.progress, duration)
  if (source.warning) warnings.push(source.warning)
  if (row.readingStatus === 'READ') warnings.push('The export supplies no finish date. Existing dated history is kept; no new completion date is inferred.')
  if (!asin) warnings.push('No ASIN was supplied. Matching uses the title, authors, narrators and edition description; changed titles may need review on a later import.')
  const key = asin ? `asin:${asin}` : `fallback:${hash([ownershipIdentity(title, authorName), narrators.map(name => name.toLowerCase()).sort(), row.sourceFormat.trim().toLowerCase(), row.language.trim().toLowerCase()])}`
  return { title, authorName, asin: asin || null, narrators, durationSeconds: duration, totalUnits: duration ? Math.ceil(duration / 60) : null, coverUrl, key, position: row.readingStatus === 'READING' ? source.position : null, errors, warnings }
}
export type AudibleReport = { token: string; applied: boolean; ready: boolean; summary: { add: number; reuse: number; duplicate: number; skip: number; review: number; positions: number }; rows: { row: number; title: string; action: 'add' | 'reuse' | 'duplicate' | 'skip' | 'review'; messages: string[]; itemId: string | null; candidates: { id: string; title: string; authorName: string; asin: string | null }[]; works: { id: string; title: string; authorName: string }[] }[] }
export async function loadAudibleState(tx: Prisma.TransactionClient, userId: string) {
  const [items, works, catalogRow] = await Promise.all([
    tx.readingItem.findMany({ where: { userId }, include: { work: true, readingSessions: { select: { id: true, version: true }, orderBy: { id: 'asc' } } }, orderBy: { id: 'asc' } }),
    tx.work.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
    tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: 'audible-import:catalog' } } }),
  ])
  const catalog = catalogRow ? audibleCatalog.parse(catalogRow.report) : null
  return { items, works, catalog, version: hash([items, works, catalog]) }
}
export function planAudible(raw: AudibleDraft, state: { items: ExistingAudio[]; works: { id: string; title: string; authorName: string }[]; catalog: { editions: AudioEdition[] } | null }) {
  const draft = audibleDraft.parse(raw), summary = { add: 0, reuse: 0, duplicate: 0, skip: 0, review: 0, positions: 0 }
  const seen = new Map<string, { row: number; signature: string }>(), targetRows = new Map<string, number>()
  const rows: AudibleReport['rows'] = []
  const actions: { source: AudibleRow; value: ReturnType<typeof normalizeAudible>; itemId: string | null; workId: string | null }[] = []
  for (const source of draft.rows) {
    const value = normalizeAudible(source), result: AudibleReport['rows'][number] = { row: source.row, title: value.title, action: 'skip', itemId: null, messages: [], candidates: [], works: [] }; rows.push(result)
    if (source.skip) { summary.skip++; result.messages.push('Skipped. Existing records stay unchanged.'); continue }
    result.messages.push(...value.warnings)
    const identity = ownershipIdentity(value.title, value.authorName), linked = state.catalog?.editions.find(entry => entry.key === value.key)
    const existing = linked ? state.items.find(item => item.id === linked.itemId && item.format === 'AUDIO' && item.access === 'DIGITAL') : undefined
    const candidates = state.items.filter(item => item.format === 'AUDIO' && item.access === 'DIGITAL' && ownershipIdentity(item.work.title, item.work.authorName) === identity)
    result.candidates = candidates.map(item => ({ id: item.id, title: item.work.title, authorName: item.work.authorName, asin: state.catalog?.editions.find(entry => entry.itemId === item.id && entry.asin)?.asin ?? null }))
    result.works = state.works.filter(work => ownershipIdentity(work.title, work.authorName) === identity).map(work => ({ id: work.id, title: work.title, authorName: work.authorName }))
    const review = (message: string) => { result.action = 'review'; result.messages.push(message) }
    if (value.errors.length) value.errors.forEach(review)
    if (source.match && source.separate) review('Choose an existing match or a separate edition, not both.')
    let item = existing ?? (source.match ? candidates.find(item => item.id === source.match) : undefined)
    if (source.match && (!item || (existing && source.match !== existing.id))) review('The selected audiobook does not match this account and source. Refresh or correct the title/author before matching.')
    if (linked && !existing) review('This saved Audible link no longer identifies an available audiobook. Review it rather than silently creating another copy.')
    if (item && state.catalog?.editions.some(entry => entry.itemId === item!.id && value.asin && entry.asin && entry.asin !== value.asin)) { review('This record belongs to another Audible ASIN. Keep distinct audiobook editions separate.'); item = undefined }
    if (!item && !source.separate && !source.match && candidates.some(candidate => !value.asin || !state.catalog?.editions.some(entry => entry.itemId === candidate.id && entry.asin))) review('A matching audiobook already exists. Choose it below or explicitly keep this Audible edition separate.')
    if (source.workId && !result.works.some(work => work.id === source.workId)) review('The selected catalog work does not match this row and account.')
    if (!item && !source.workId && result.works.length > 1) review('Several works match this title. Choose the correct catalog work or skip this row.')
    const signature = hash([value.title,value.authorName,value.narrators,value.durationSeconds,value.coverUrl,source.readingStatus,source.progress,source.match,source.separate,source.workId])
    const prior = seen.get(value.key)
    if (prior && prior.signature !== signature) {
      review('Repeated source identifiers disagree. Correct or skip the conflicting rows; the importer will not choose one.')
      const earlier = rows.find(row => row.row === prior.row)!; if (earlier.action !== 'review') { summary[earlier.action as 'add'|'reuse'|'duplicate'|'skip']--; earlier.action = 'review'; summary.review++ } earlier.messages.push('Another row with this identifier has conflicting details.')
    } else if (prior && result.action !== 'review') { result.action = 'duplicate'; summary.duplicate++; result.messages.push('Repeated audiobook; counted once.'); continue }
    if (!prior) seen.set(value.key, { row: source.row, signature })
    if (item && targetRows.has(item.id) && !prior) review('Another row is linked to this same reading record. Choose one source row or keep separate editions.')
    if (result.action === 'review') { summary.review++; continue }
    result.action = item ? 'reuse' : 'add'; result.itemId = item?.id ?? null; summary[result.action]++
    if (item) {
      targetRows.set(item.id, source.row)
      result.messages.push('Existing title, status, cover, length, narrator metadata and listening history are kept. This import only links the source identifier.')
      const differences: [string, unknown, unknown][] = [['Title', item.work.title, value.title], ['Authors', item.work.authorName, value.authorName], ['Status', item.readingStatus, source.readingStatus], ['Length in tracking minutes', item.totalUnits, value.totalUnits], ['Cover', item.coverUrl, value.coverUrl], ...(linked ? [['Narrators', linked.narrators.join(' / '), value.narrators.join(' / ')] as [string,unknown,unknown], ['Exact duration in seconds', linked.durationSeconds, value.durationSeconds] as [string,unknown,unknown]] : [])]
      for (const [field, saved, incoming] of differences) if (JSON.stringify(saved) !== JSON.stringify(incoming)) result.messages.push(`${field}: saved ${saved ?? '(unknown)'}; export ${incoming ?? '(unknown)'}. Saved value kept.`)
      if (item.totalUnits !== value.totalUnits || item.coverUrl !== value.coverUrl || item.readingStatus !== source.readingStatus || item.work.title !== value.title || item.work.authorName !== value.authorName || (linked && (JSON.stringify(linked.narrators) !== JSON.stringify(value.narrators) || linked.durationSeconds !== value.durationSeconds))) result.messages.push('Some source details differ from the saved record. The raw source remains in the saved report for manual review.')
    } else if (draft.importPosition && value.position !== null) summary.positions++
    actions.push({ source, value, itemId: item?.id ?? null, workId: source.workId ?? result.works[0]?.id ?? null })
  }
  summary.positions = actions.filter(action => rows.find(row => row.row === action.source.row)!.action !== 'review' && !action.itemId && draft.importPosition && action.value.position !== null).length
  return { rows, summary, actions: actions.filter(action => rows.find(row => row.row === action.source.row)!.action !== 'review'), ready: summary.review === 0 && summary.add + summary.reuse > 0 }
}
