'use client';
import { createContext, useContext, useEffect, useId } from 'react';

export type BookFormState = { dirty: boolean; busy: boolean };
export const BookSurfaceState = createContext<((id: string, state: BookFormState | null) => void) | null>(null);

// Existing book tools can report unsaved work without knowing whether they live in a page or a sheet.
export function useBookFormState(dirty: boolean, busy: boolean) {
  const report = useContext(BookSurfaceState), id = useId();
  useEffect(() => { report?.(id, { dirty, busy }); }, [report, id, dirty, busy]);
  useEffect(() => () => report?.(id, null), [report, id]);
}
