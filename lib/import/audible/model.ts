import { normalizedHeader } from './headers'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import Papa from 'papaparse'
import { parseCSVText } from '../parser'
import { ExcelImportError } from '../excel/model'

export const audibleRow = z.object({ row: z.number().int().min(2).max(10001), title: z.string().max(500), authorName: z.string().max(200), asin: z.string().max(50), narrators: z.string().max(2000), duration: z.string().max(100), progress: z.string().max(200), coverUrl: z.string().max(2000), readingStatus: z.enum(['UNKNOWN','UNREAD','READING','READ','PAUSED','DNF']), sourceFormat: z.string().max(200), language: z.string().max(100), fromPlusCatalog: z.string().max(100), skip: z.boolean(), match: z.string().uuid().nullable(), workId: z.string().uuid().nullable(), separate: z.boolean() }).strict()
export const audibleDraft = z.object({ fileName: z.string().min(1).max(250), hash: z.string().regex(/^[a-f0-9]{64}$/), rows: z.array(audibleRow).min(1).max(5000), importPosition: z.boolean() }).strict().refine(value => new Set(value.rows.map(row => row.row)).size === value.rows.length, 'Source row numbers must be unique.')
export type AudibleRow = z.infer<typeof audibleRow>
export type AudibleDraft = z.infer<typeof audibleDraft>
export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
// Explicit units or clock notation only. Bare numbers in Length are ambiguous.
export function durationSeconds(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(/\band\b/g, '').replace(/,/g, ' ').replace(/\s+/g, ' ')
  let seconds: number
  const clock = value.match(/^(\d{1,5}):(\d{2})(?::(\d{2}))?$/)
  if (clock) { if (+clock[2] > 59 || (clock[3] && +clock[3] > 59)) return null; seconds = +clock[1] * 3600 + +clock[2] * 60 + +(clock[3] ?? 0) }
  else {
    const units = /([0-9]+(?:\.[0-9]+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g
    const matches = [...value.matchAll(units)]
    if (!matches.length || value.replace(units, '').trim()) return null
    const seen = new Set<string>(); seconds = 0
    for (const match of matches) { const unit = match[2][0]; if (seen.has(unit)) return null; seen.add(unit); seconds += Number(match[1]) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1) }
  }
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 60000000 ? Math.round(seconds) : null
}
export function sourceProgress(raw: string, total: number | null) {
  const value = raw.trim().toLowerCase()
  if (!value || /^(0|0\s*%|not started|unread|to[- ]read)$/.test(value)) return { status: 'UNREAD' as const, position: null as number | null, warning: '' }
  if (/^(finished|completed|read|100\s*%)$/.test(value)) return { status: 'READ' as const, position: null, warning: '' }
  const remaining = value.match(/^(.*?)\s*(?:left|remaining)$/)
  if (remaining) {
    const seconds = durationSeconds(remaining[1])
    if (total !== null && seconds !== null && seconds > 0 && seconds < total) return { status: 'READING' as const, position: Math.floor((total - seconds) / 60), warning: '' }
    if (seconds === total && total !== null) return { status: 'UNREAD' as const, position: null, warning: '' }
    return { status: 'UNKNOWN' as const, position: null, warning: 'Remaining time could not be reconciled with the duration. Choose a status; no listening position will be invented.' }
  }
  if (/^(in progress|started|currently reading|reading|[0-9]+(?:\.[0-9]+)?\s*%)$/.test(value) && (!value.includes('%') || parseFloat(value) < 100)) return { status: 'READING' as const, position: null, warning: 'Status is retained, but no exact listening position was supplied. Set your starting minute when you begin tracking.' }
  return { status: 'UNKNOWN' as const, position: null, warning: 'This listening status was not recognized. Choose a status or keep Unknown.' }
}
const aliases = { title: ['title','book title'], authorName: ['authors','author','author name'], asin: ['asin','audible asin'], narrators: ['narrators','narrator'], duration: ['length','duration','duration hh mm ss'], progress: ['progress','listening progress','status'], coverUrl: ['cover','cover url','image url'], sourceFormat: ['format'], language: ['language'], fromPlusCatalog: ['from plus catalog','frompluscatalog'] }
export async function parseAudible(text: string, fileName: string): Promise<AudibleDraft> {
  if (!/\.(csv|txt)$/i.test(fileName)) throw new ExcelImportError('Choose Audible Library Extractor’s Raw data CSV export (or its .txt equivalent).')
  if (Buffer.byteLength(text) > 4000000) throw new ExcelImportError('Choose a CSV smaller than 4 MB.', 413)
  const first = Papa.parse<string[]>(text, { header: false, preview: 1 }).data[0] ?? []
  const originalHeaders = first.map(normalizedHeader)
  if (originalHeaders.length !== new Set(originalHeaders).size) throw new ExcelImportError('Duplicate column names were found. Export a fresh Raw data CSV.')
  const parsed = await parseCSVText(text).catch(() => { throw new ExcelImportError('This CSV could not be read. Export Raw data, without Google Sheets formulas.') })
  const headers = parsed.headers.map(normalizedHeader)
  if (headers.length !== new Set(headers).size) throw new ExcelImportError('Duplicate column names were found. Export a fresh Raw data CSV.')
  if (!headers.includes('title') && !headers.includes('book title') || !headers.some(header => aliases.authorName.includes(header))) throw new ExcelImportError('The CSV needs Title and Authors columns. Use the Raw data export, not the Goodreads or Google Sheets format.')
  if (!headers.some(header => [...aliases.asin,...aliases.duration,...aliases.narrators].includes(header))) throw new ExcelImportError('This does not look like an Audible collection. Include ASIN, Length or Narrators in the Raw data export.')
  if (!parsed.rows.length || parsed.rows.length > 5000) throw new ExcelImportError('Import between 1 and 5,000 audiobook rows at a time.')
  const rows = parsed.rows.map((raw, index) => {
    const values = Object.fromEntries(Object.entries(aliases).map(([field, names]) => { const matches = parsed.headers.filter(header => names.includes(normalizedHeader(header))); if (matches.length > 1) throw new ExcelImportError(`More than one column matches ${field}. Keep one column for each field.`); return [field, matches.length ? (raw[matches[0]] ?? '').trim() : ''] })) as Record<keyof typeof aliases, string>
    const formula = Object.values(values).some(value => /^\s*=/.test(value))
    if (formula) throw new ExcelImportError('This export contains spreadsheet formulas. Select Raw data in Audible Library Extractor and export again.')
    const authorParts = values.authorName.split(/,\s*/).map(name => name.trim())
    if (authorParts.length > 1 && authorParts.every(name => name.split(/\s+/).length > 1)) values.authorName = authorParts.join(' / ')
    return { ...values, row: index + 2, readingStatus: headers.some(header => aliases.progress.includes(header)) ? sourceProgress(values.progress, durationSeconds(values.duration)).status : 'UNKNOWN', skip: false, match: null, workId: null, separate: false }
  })
  return audibleDraft.parse({ fileName, hash: hash(text), rows, importPosition: true })
}
