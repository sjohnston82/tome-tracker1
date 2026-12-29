import { prisma } from '@/lib/db'
import { retryTransaction } from '@/lib/transaction-retry'
import { ReadingError } from '@/lib/reading/service'
import { SAVED_FILTERS, savedFiltersInput, savedFiltersState, viewNameKey, type SavedViews } from './saved-filters'
import type { z } from 'zod'
export async function getSavedFilters(userId: string): Promise<SavedViews> {
  const row = await prisma.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: SAVED_FILTERS } } })
  return row ? savedFiltersState.parse(row.report) : { revision: null, views: [] }
}
export async function changeSavedFilters(userId: string, raw: z.infer<typeof savedFiltersInput>) {
  const input = savedFiltersInput.parse(raw)
  return retryTransaction(() => prisma.$transaction(async tx => {
    const row = await tx.collectionImport.findUnique({ where: { userId_dataset: { userId, dataset: SAVED_FILTERS } } })
    const current: SavedViews = row ? savedFiltersState.parse(row.report) : { revision: null, views: [] }
    const duplicate = input.action === 'save' ? current.views.find(view => view.id !== input.id && viewNameKey(view.name) === viewNameKey(input.name)) : null
    // A lost response to an identical create can be retried without another view.
    if (input.action === 'save' && !input.id && duplicate && JSON.stringify(duplicate.filters) === JSON.stringify(input.filters)) return current
    if (current.revision !== input.revision) throw new ReadingError(409, 'Your saved views changed elsewhere. Reload before saving.')
    let views = [...current.views]
    if (input.action === 'remove') {
      if (!views.some(view => view.id === input.id)) throw new ReadingError(404, 'Saved view not found.')
      views = views.filter(view => view.id !== input.id)
    } else {
      if (duplicate) throw new ReadingError(409, 'That view name is already used. Choose a different name or update the existing view.')
      if (input.id && !views.some(view => view.id === input.id)) throw new ReadingError(404, 'Saved view not found.')
      const view = { id: input.id ?? crypto.randomUUID(), name: input.name, filters: input.filters }
      views = input.id ? views.map(old => old.id === input.id ? view : old) : [...views, view]
    }
    const report = savedFiltersState.parse({ revision: crypto.randomUUID(), views })
    await tx.collectionImport.upsert({ where: { userId_dataset: { userId, dataset: SAVED_FILTERS } }, create: { userId, dataset: SAVED_FILTERS, manifest: {}, report }, update: { report } })
    return report
  }, { isolationLevel: 'Serializable' }))
}
