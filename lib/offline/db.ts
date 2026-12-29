import { openDB, type DBSchema, type IDBPDatabase } from "idb";

interface LibraryDB extends DBSchema {
  authors: {
    key: string;
    value: {
      id: string;
      name: string;
      bio: string | null;
      photoUrl: string | null;
    };
    indexes: { "by-name": string };
  };
  books: {
    key: string;
    value: {
      id: string;
      authorId: string;
      title: string;
      isbn13: string | null;
      coverUrl: string | null;
      coverLocked?: boolean;
      publicationYear?: number | null;
      shelfLocation?: string | null;
      loanedTo?: string | null;
      loanedAt?: string | null;
      updatedAt?: string;
      seriesName: string | null;
      seriesNumber: number | null;
      readingStatus?: 'UNKNOWN' | 'UNREAD' | 'READING' | 'READ' | 'PAUSED' | 'DNF';
    };
    indexes: { "by-author": string; "by-isbn": string };
  };
  metadata: {
    key: string;
    value: {
      key: string;
      value: string;
      updatedAt: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<LibraryDB>> | null = null;
let generation = 0;
function notifyShoppingCacheChange() {
  if (typeof BroadcastChannel === 'undefined') return;
  try { const channel = new BroadcastChannel('tome-shopping-cache'); channel.postMessage('changed'); channel.close(); } catch { /* Focus checks remain available. */ }
}
export const cacheRevision = () => generation;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<LibraryDB>("tome-tracker", 1, {
      upgrade(db) {
        const authorStore = db.createObjectStore("authors", { keyPath: "id" });
        authorStore.createIndex("by-name", "name");

        const bookStore = db.createObjectStore("books", { keyPath: "id" });
        bookStore.createIndex("by-author", "authorId");
        bookStore.createIndex("by-isbn", "isbn13");

        db.createObjectStore("metadata", { keyPath: "key" });
      },
    }).catch(error => { dbPromise = null; throw error; });
  }
  return dbPromise;
}

export async function cacheShoppingData(snapshot: import('@/lib/shopping/model').ShoppingSnapshot, userId: string, revision = generation) {
  const db = await getDB();
  if (revision !== generation || snapshot.userId !== userId) return false;
  await db.put('metadata', { key: `shopping:${userId}`, value: JSON.stringify(snapshot), updatedAt: new Date().toISOString() });
  return true;
}
export async function invalidateShoppingCache(userId: string) {
  const db = await getDB();
  await db.delete('metadata', `shopping:${userId}`);
}
export async function getCachedShopping(userId: string | null): Promise<import('@/lib/shopping/model').SavedShopping | null> {
  if (!userId) return null;
  const db = await getDB(), row = await db.get('metadata', `shopping:${userId}`);
  if (!row) return null;
  try { const snapshot = JSON.parse(row.value) as import('@/lib/shopping/model').ShoppingSnapshot; return snapshot.userId === userId && Array.isArray(snapshot.items) && Array.isArray(snapshot.books) && typeof snapshot.syncedAt === 'string' && Number.isFinite(Date.parse(snapshot.syncedAt)) ? { snapshot, savedAt: row.updatedAt } : null; } catch { return null; }
}

// Only an explicit Save for shopping enables the standalone device copy.
export async function isOfflineShoppingEnabled(userId: string) {
  const db = await getDB(), tx = db.transaction('metadata', 'readonly');
  const [pointer, owner, saved] = await Promise.all([tx.store.get('shopping-device'), tx.store.get('shopping-device-owner'), tx.store.get(`shopping:${userId}`)]);
  await tx.done;
  if (pointer?.value !== userId || owner?.value !== userId || !saved) return false;
  try { const snapshot = JSON.parse(saved.value); return snapshot?.userId === userId && Array.isArray(snapshot.items) && Array.isArray(snapshot.books) && Number.isFinite(Date.parse(snapshot.syncedAt)); } catch { return false; }
}

export async function enableOfflineShopping(userId: string, revision = generation) {
  const db = await getDB();
  if (revision !== generation) return false;
  const tx = db.transaction('metadata', 'readwrite');
  const saved = await tx.store.get(`shopping:${userId}`);
  const owner = await tx.store.get('shopping-device-owner');
  if (!saved || owner?.value !== userId || revision !== generation) { await tx.done; return false; }
  await tx.store.put({ key: 'shopping-device', value: userId, updatedAt: new Date().toISOString() });
  await tx.done; return true;
}
export async function reconcileOfflineShoppingOwner(userId: string | null) {
  const db = await getDB(), tx = db.transaction('metadata', 'readwrite');
  const pointer = await tx.store.get('shopping-device');
  if (pointer && pointer.value !== userId) await tx.store.delete('shopping-device');
  if (userId) await tx.store.put({ key: 'shopping-device-owner', value: userId, updatedAt: new Date().toISOString() });
  else await tx.store.delete('shopping-device-owner');
  await tx.done;
  if (pointer && pointer.value !== userId) notifyShoppingCacheChange();
}

export async function cacheWishlistData(items: import('@/lib/wishlist/validation').WishlistItem[], userId: string, revision = generation) {
  const db = await getDB();
  if (revision !== generation) return false;
  await db.put('metadata', { key: 'wishlist', value: JSON.stringify({ userId, items }), updatedAt: new Date().toISOString() });
  return true;
}
export async function getCachedWishlist(userId: string | null) {
  const db = await getDB(), row = await db.get('metadata', 'wishlist');
  if (!row || !userId) return null;
  try {
    const saved = JSON.parse(row.value) as { userId: string; items: import('@/lib/wishlist/validation').WishlistItem[] };
    return saved.userId === userId ? { items: saved.items, savedAt: row.updatedAt } : null;
  } catch { return null; }
}

export async function cacheLibraryData(
  authors: LibraryDB["authors"]["value"][],
  books: LibraryDB["books"]["value"][],
  userId: string,
  revision = generation
) {
  const db = await getDB();
  if (revision !== generation) return false;
  const tx = db.transaction(["authors", "books", "metadata"], "readwrite");
  try {
    await tx.objectStore("authors").clear();
    await tx.objectStore("books").clear();

    for (const author of authors) {
      await tx.objectStore("authors").put(author);
    }

    for (const book of books) {
      await tx.objectStore("books").put(book);
    }

    const now = new Date().toISOString();
    await tx.objectStore('metadata').put({ key: 'owner', value: userId, updatedAt: now });
    await tx.objectStore("metadata").put({
      key: "lastSync",
      value: now,
      updatedAt: now,
    });

    await tx.done;
    return true;
  } catch (error) {
    try { tx.abort(); } catch { /* It may already have aborted. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

export async function getCachedLibrary(userId: string | null = null) {
  const db = await getDB();
  const tx = db.transaction(['authors', 'books', 'metadata'], 'readonly');
  const [authors, books, syncMeta, owner] = await Promise.all([
    tx.objectStore('authors').getAll(),
    tx.objectStore('books').getAll(),
    tx.objectStore('metadata').get('lastSync'),
    tx.objectStore('metadata').get('owner'),
  ]);
  await tx.done;
  if (!userId || owner?.value !== userId) return { authors: [], books: [], lastSync: null };

  return {
    authors,
    books,
    lastSync: syncMeta?.value || null,
  };
}

export async function checkOwnershipOffline(isbn13: string, userId: string | null = null): Promise<boolean> {
  return (await getCachedLibrary(userId)).books.some(book => book.isbn13 === isbn13);
}

export async function searchBooksOffline(query: string, userId: string | null = null) {
  const { books, authors } = await getCachedLibrary(userId);

  const authorMap = new Map(authors.map((author) => [author.id, author]));
  const lowerQuery = query.toLowerCase();

  return books.filter((book) => {
    const author = authorMap.get(book.authorId);
    return (
      book.title.toLowerCase().includes(lowerQuery) ||
      author?.name.toLowerCase().includes(lowerQuery)
    );
  });
}

export async function getCacheStats(userId: string | null = null) {
  const db = await getDB();

  const tx = db.transaction(['authors', 'books', 'metadata'], 'readonly');
  const [authorCount, bookCount, syncMeta, owner] = await Promise.all([
    tx.objectStore('authors').count(),
    tx.objectStore('books').count(),
    tx.objectStore('metadata').get('lastSync'),
    tx.objectStore('metadata').get('owner'),
  ]);
  await tx.done;
  if (!userId || owner?.value !== userId) return { authorCount: 0, bookCount: 0, lastSync: null };

  return {
    authorCount,
    bookCount,
    lastSync: syncMeta?.value || null,
  };
}

export async function clearCache() {
  generation++;
  const db = await getDB();
  const tx = db.transaction(["authors", "books", "metadata"], "readwrite");

  await tx.objectStore("authors").clear();
  await tx.objectStore("books").clear();
  await tx.objectStore("metadata").clear();

  await tx.done;
  notifyShoppingCacheChange();
  if (typeof caches !== 'undefined') await Promise.all(['library-sync', 'cover-images', 'google-covers', 'offline-covers'].map(name => caches.delete(name)));
}
