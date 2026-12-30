import { z } from 'zod'
export const AUDIBLE_CATALOG = 'audible-import:catalog'
export const AUDIBLE_STAGE = 'audible-import:preview'
export const audioEdition = z.object({ key: z.string().min(1).max(150), itemId: z.string().uuid(), asin: z.string().regex(/^[A-Z0-9]{10}$/).nullable(), narrators: z.array(z.string().min(1).max(200)).max(30), durationSeconds: z.number().int().positive().max(60000000).nullable(), progress: z.string().max(200), sourceFormat: z.string().max(200), language: z.string().max(100), fromPlusCatalog: z.string().max(100) }).strict()
export type AudioEdition = z.infer<typeof audioEdition>
export const audibleCatalog = z.object({ revision: z.string().uuid(), editions: z.array(audioEdition).max(10000) }).strict().superRefine((value, ctx) => {
  const keys = new Set<string>(), asinsByItem = new Map<string, string>()
  for (const entry of value.editions) {
    if (keys.has(entry.key)) ctx.addIssue({ code: 'custom', message: 'Duplicate Audible source identifiers.' })
    keys.add(entry.key)
    const validKey = entry.asin ? entry.key === `asin:${entry.asin}` : /^fallback:[a-f0-9]{64}$/.test(entry.key)
    if (!validKey) ctx.addIssue({ code: 'custom', message: 'Invalid Audible source key.' })
    if (entry.asin) {
      const prior = asinsByItem.get(entry.itemId)
      if (prior && prior !== entry.asin) ctx.addIssue({ code: 'custom', message: 'Distinct ASIN editions cannot share one reading record.' })
      asinsByItem.set(entry.itemId, entry.asin)
    }
  }
})
export function remapAudibleCatalog(raw: unknown, items: Map<string, string>) { const catalog = audibleCatalog.parse(raw); return { ...catalog, editions: catalog.editions.flatMap(edition => items.has(edition.itemId) ? [{ ...edition, itemId: items.get(edition.itemId)! }] : []) } }
