"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useCacheOwner } from '@/lib/offline/owner';
import { useUndo } from '@/components/library/undo-provider';

export function useBook(id: string | null) {
  const { offerUndo } = useUndo();
  const owner = useCacheOwner();
  const scope = `${owner}:${id}`; const currentScope = useRef(scope); currentScope.current = scope;
  const active = useRef<AbortController | null>(null);
  const hasBook = useRef(false);
  const [book, setBook] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBook = useCallback(async () => {
    if (!id) {
      setBook(null);
      setError("Book not found");
      setLoading(false);
      return;
    }

    active.current?.abort(); const request = new AbortController(); active.current = request;
    if (!hasBook.current) setLoading(true); setError(null);
    try {
      const res = await fetch(`/api/books/${id}`, { signal: request.signal, cache: 'no-store' });
      if (!res.ok) {
        throw new Error(res.status === 404 ? "Book not found" : "Failed to load");
      }
      const data = await res.json();
      if (request.signal.aborted || currentScope.current !== scope) return;
      hasBook.current = true; setBook(data.book);
    } catch (error) {
      if (!request.signal.aborted && currentScope.current === scope) setError(error instanceof Error ? error.message : "Error");
    } finally {
      if (!request.signal.aborted && currentScope.current === scope) setLoading(false);
    }
  }, [id, scope]);

  useEffect(() => {
    hasBook.current = false; setBook(null); void fetchBook();
    return () => active.current?.abort();
  }, [fetchBook]);
  useEffect(() => { const refresh = () => { void fetchBook(); }; window.addEventListener('tome-library-changed', refresh); return () => window.removeEventListener('tome-library-changed', refresh); }, [fetchBook]);

  const updateBook = async (updates: any) => {
    if (!id) return { success: false };
    const statusOnly = Object.keys(updates).length === 1 && 'readingStatus' in updates;
    const res = await fetch(statusOnly ? '/api/library/actions' : `/api/books/${id}`, {
      method: statusOnly ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(statusOnly ? { action: 'patch', books: [{ id, updatedAt: book.updatedAt }], changes: updates } : updates),
    });
    if (!res.ok) return { success: false };
    const data = await res.json();
    if (currentScope.current !== scope) return { success: false };
    setBook(data.book ?? data.books?.[0]);
    if (data.undo) offerUndo(data.undo, 'Reading status updated.');
    return { success: true };
  };

  const deleteBook = async () => {
    if (!id) return { success: false };
    const res = await fetch('/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remove', id, updatedAt: book.updatedAt }) });
    const data = await res.json(); if (currentScope.current !== scope) return { success: false }; if (res.ok) offerUndo(data.undo, `${book.title} removed.`);
    else setError(data.message || 'Book could not be removed.');
    return { success: res.ok };
  };

  return { book, loading, error, updateBook, deleteBook, refresh: fetchBook };
}
