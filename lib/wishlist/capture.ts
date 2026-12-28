import { extractIsbnFromBarcode } from '@/lib/books/isbn';
import type { WishlistInput } from './validation';

export function captureWishlist(value: string, author = ''): WishlistInput {
  const text = value.trim();
  if (!text || text.length > 500) throw new Error('Enter a title or book link, up to 500 characters.');
  let title = text, authorName = author.trim(), note = '', isbn13: string | null = null;
  if (/^(?:https?:\/\/|www\.)/i.test(text)) {
    const url = new URL(text.startsWith('www.') ? `https://${text}` : text);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a public http or https book link without login details.');
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(?:fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    const source = url.toString();
    if (source.length > 480) throw new Error('This link is too long. Enter the title instead.');
    const candidates = [url.searchParams.get('isbn'), ...url.pathname.split('/')];
    isbn13 = candidates.map(value => value ? extractIsbnFromBarcode(value) : null).find(Boolean) ?? null;
    // A link is a reference, not verified catalog metadata. Keep its identity until reviewed.
    title = `Book link: ${source}`;
    note = `Source: ${source}`;
  } else {
    isbn13 = extractIsbnFromBarcode(text);
    if (isbn13) title = `ISBN ${isbn13}`;
    if (!authorName) {
      const parts = text.match(/^(.+?)\s+by\s+(.+)$/i);
      if (parts) { title = parts[1].trim(); authorName = parts[2].trim(); }
    }
  }
  return { title, authorName: authorName || 'Unknown author', isbn13, coverUrl: null, publicationYear: null, note };
}
export function captureSearch(title: string, author: string, isbn: string | null) {
  if (isbn) return isbn;
  if (title.startsWith('Book link: ')) {
    try { const url = new URL(title.slice(11)); return decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || '').replace(/^\d+[.-]?/, '').replace(/[-_]/g, ' ').trim(); } catch { return ''; }
  }
  return `${title} ${author === 'Unknown author' ? '' : author}`.trim();
}
