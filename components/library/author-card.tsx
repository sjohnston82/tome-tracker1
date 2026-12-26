"use client";

import { useId, useState } from "react";
import { BookDetailsLink } from './book-details-link';
import { sortAuthorBooks } from '@/lib/books/book-order';
import { Icon } from '@/components/ui/icon';
import { cn } from "@/lib/utils";
import { BookCover } from '@/components/library/book-cover';
import { EditBookButton } from './edit-book-button';

export function AuthorCard({
  author,
  groupBySeries, defaultExpanded = false, bookSort = "series", expanded: controlledExpanded, onExpandedChange, onEditBook, onOpenBook,
}: {
  author: any; expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; onEditBook?: (id: string) => void; onOpenBook?: (id: string) => void;
  groupBySeries: boolean; defaultExpanded?: boolean; bookSort?: "title" | "series" | "year";
}) {
  const [localExpanded, setExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? localExpanded;
  const [opened, setOpened] = useState(defaultExpanded);
  const panelId = useId();

  return (
    <div className="author-card">
      <button
        onClick={() => { setOpened(true); setExpanded(!expanded); onExpandedChange?.(!expanded); }}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="w-full px-5 py-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50"
      >
        <div className="flex items-center gap-3">
          <div className="text-left">
            <h3 className="text-lg sm:text-xl font-semibold">{author.name}</h3>
            <p className="text-sm text-gray-500">{author.books.length} books</p>
          </div>
        </div>
        <span
          className={cn("transition-transform text-gray-400", expanded && "rotate-180")}
        >
          <Icon name="chevron" width="18" height="18" />
        </span>
      </button>
      {(opened || expanded) && (
        <div id={panelId} hidden={!expanded} className="px-4 pb-4 border-t border-gray-100 dark:border-gray-700 space-y-2 mt-3">
          {sortAuthorBooks(author.books, bookSort).map((book: any) => (
            <div key={book.id} className="book-editable-row">
            <BookDetailsLink bookId={book.id} onOpenBook={onOpenBook}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50"
            >
              <BookCover url={book.coverUrl} title={book.title} thumbnail />
              <div>
                <p className="font-medium">{book.title}</p>{book.loanedTo && <span className="loan-badge">On loan</span>}{book.shelfLocation && <p className="text-xs text-gray-500">{book.shelfLocation}</p>}
                {groupBySeries && book.seriesName && (
                  <p className="text-sm text-gray-500">
                    {book.seriesName}{book.seriesNumber != null ? ` #${book.seriesNumber}` : ''}
                  </p>
                )}
              </div>
            </BookDetailsLink>
            {onEditBook && <EditBookButton id={book.id} title={book.title} onEdit={onEditBook} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
