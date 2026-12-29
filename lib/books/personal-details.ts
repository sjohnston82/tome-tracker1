import { z } from 'zod';
const optionalText = (max: number) => z.string().trim().max(max).nullable();
export const personalDetails = {
  shelfLocation: optionalText(200),
  format: z.enum(['Paperback', 'Hardcover', 'Mass-market paperback', 'Leather-bound', 'Other']).nullable(),
  condition: z.enum(['New', 'Like new', 'Good', 'Fair', 'Poor']).nullable(),
  purchasePrice: z.number().int().min(0).max(100_000_000).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, such as USD.').nullable(),
  personalNotes: optionalText(5000),
  loanedTo: optionalText(200),
  loanedAt: z.iso.date().nullable(),
};
export const libraryPatchSchema = z.object({ ...personalDetails, readingStatus: z.enum(['READ', 'UNREAD', 'READING', 'UNKNOWN', 'PAUSED', 'DNF']), tags: z.array(z.string().trim().min(1).max(50)).max(20) }).partial().strict().refine(value => Object.keys(value).length > 0, 'Choose at least one field to change.');
export function libraryPatchData(input: z.infer<typeof libraryPatchSchema>) {
  return { ...input, ...('loanedAt' in input ? { loanedAt: input.loanedAt ? new Date(`${input.loanedAt}T00:00:00.000Z`) : null } : {}), ...(input.loanedTo === null || input.loanedTo === '' ? { loanedTo: null, loanedAt: null } : {}) };
}
