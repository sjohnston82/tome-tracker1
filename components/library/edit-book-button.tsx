'use client';
export function EditBookButton({ id, title, onEdit }: { id: string; title: string; onEdit: (id: string) => void }) {
  return <button type="button" className="book-quick-edit" aria-label={`Edit ${title}`} title={`Edit ${title}`} onClick={() => onEdit(id)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15l-1 5Z" /></svg></button>;
}
