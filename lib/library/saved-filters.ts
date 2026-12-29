import { z } from 'zod'
export const SAVED_FILTERS = 'tome:saved-library-filters'
export const filterValues = z.object({ search: z.string().max(300).default(''), status: z.enum(['all', 'READ', 'UNREAD', 'READING', 'PAUSED', 'DNF', 'UNKNOWN']).default('all'), location: z.string().max(200).default('all'), availability: z.enum(['all', 'home', 'loan']).default('all'), genre: z.string().max(100).default('all'), tag: z.string().max(50).default('all') })
export type SavedFilterValues = z.infer<typeof filterValues>
export const savedView = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60), filters: filterValues.strict() }).strict()
export const viewNameKey = (name: string) => name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
export const savedFiltersState = z.object({ revision: z.string().uuid(), views: z.array(savedView).max(20) }).strict().superRefine((value, ctx) => {
  if (new Set(value.views.map(view => view.id)).size !== value.views.length || new Set(value.views.map(view => viewNameKey(view.name))).size !== value.views.length) ctx.addIssue({ code: 'custom', message: 'Saved filter names and IDs must be unique.' })
})
export const savedFiltersInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), revision: z.string().uuid().nullable(), id: z.string().uuid().nullable(), name: savedView.shape.name, filters: filterValues.strict() }).strict(),
  z.object({ action: z.literal('remove'), revision: z.string().uuid().nullable(), id: z.string().uuid() }).strict(),
])
export type SavedViews = { revision: string | null; views: z.infer<typeof savedView>[] }
export function matchesLibraryFilters(book: { title: string; readingStatus?: string; shelfLocation?: string | null; loanedTo?: string | null; genres?: string[]; tags?: string[] }, authorName: string, filters: SavedFilterValues) {
  const search = filters.search.toLowerCase()
  return (book.title.toLowerCase().includes(search) || authorName.toLowerCase().includes(search)) &&
    (filters.status === 'all' || (book.readingStatus ?? 'UNKNOWN') === filters.status) &&
    (filters.location === 'all' || book.shelfLocation === filters.location) &&
    (filters.availability === 'all' || (filters.availability === 'loan' ? !!book.loanedTo : !book.loanedTo)) &&
    (filters.genre === 'all' || !!book.genres?.some(genre => genre.toLowerCase() === filters.genre.toLowerCase())) &&
    (filters.tag === 'all' || !!book.tags?.some(tag => tag.toLowerCase() === filters.tag.toLowerCase()))
}
