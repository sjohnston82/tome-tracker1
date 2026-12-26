'use client';
import Link from 'next/link';
import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<typeof Link>, 'href'> & { bookId: string; onOpenBook?: (id: string) => void };
export function BookDetailsLink({ bookId, onOpenBook, onClick, ...props }: Props) {
  return <Link {...props} href={`/library/book/${bookId}`} onClick={event => {
    onClick?.(event);
    if (!onOpenBook || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); event.currentTarget.focus(); onOpenBook(bookId);
  }} />;
}
