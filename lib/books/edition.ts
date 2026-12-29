import { z } from 'zod'
import { isValidIsbn10, isValidIsbn13, normalizeToIsbn13 } from './isbn'
import { personalDetails } from './personal-details'

export const editionFields = ['isbn', 'publisher', 'format', 'coverUrl', 'editionPages'] as const
export type EditionField = typeof editionFields[number]
export const editionChanges = z.object({
  isbn: z.string().transform(value => value.replace(/[-\s]/g, '').toUpperCase()).refine(value => !value || isValidIsbn10(value) || isValidIsbn13(value), 'Use a valid ISBN-10 or ISBN-13.').nullable().optional(),
  publisher: z.string().trim().max(200).nullable().optional(),
  format: personalDetails.format.optional(),
  coverUrl: z.url().refine(value => new URL(value).protocol === 'https:', 'Use an HTTPS cover address.').nullable().optional(),
  editionPages: z.number().int().positive().max(1000000).nullable().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Select at least one field.')
export const editionInput = z.object({ expectedUpdatedAt: z.iso.datetime(), changes: editionChanges }).strict()
export function editionData(changes: z.infer<typeof editionChanges>) {
  const { isbn, ...fields } = changes
  return { ...fields, ...('isbn' in changes ? { isbn13: isbn ? normalizeToIsbn13(isbn) : null, isbn10: isbn?.length === 10 ? isbn : null } : {}), ...('coverUrl' in changes ? { coverLocked: true } : {}) }
}
