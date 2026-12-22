import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/dom';
import { cacheShoppingData, clearCache, enableOfflineShopping, reconcileOfflineShoppingOwner } from '@/lib/offline/db';
import { showDeviceCopy } from '@/public/offline-shopping.js';
const wishlist = { id: 'wish', title: '<script>bad()</script>', authorName: 'A Writer', note: 'Shopping note', wishlist: { id: 'wish' }, series: [], ownedBookId: null, coverUrl: null, publicationYear: 2000 };
beforeEach(async () => {
  await clearCache();
  const html = readFileSync('public/offline-shopping.html', 'utf8'); document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  await reconcileOfflineShoppingOwner('owner');
  await cacheShoppingData({ userId: 'owner', syncedAt: '2026-12-20T12:00:00Z', items: [wishlist, { ...wishlist, id: 'work', title: 'Missing Book', wishlist: null, series: [{ id: 'series', name: 'A Series', position: 2, confirmed: true }] }] as any, books: [{ id: 'book', title: 'An Omnibus', authorName: 'A Writer', includedTitles: ['Short Story'], isbn13: null, isbn10: null, coverUrl: null, readingStatus: 'READ' }] }, 'owner');
  await enableOfflineShopping('owner');
});
afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });
describe('standalone offline screen', () => {
  it('renders safe titles and collapsed series without fetching or writing library data', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); await showDeviceCopy();
    expect(document.getElementById('content')?.hidden).toBe(false);
    expect(document.getElementById('wishlist')?.textContent).toContain('<script>bad()</script>'); expect(document.querySelector('script')).toBeNull();
    const details = document.querySelector<HTMLDetailsElement>('.series')!; expect(details.open).toBe(false); expect(details.textContent).not.toContain('Missing Book');
    details.open = true; fireEvent(details, new Event('toggle')); expect(details.textContent).toContain('Missing Book');
    const search = document.getElementById('owned') as HTMLInputElement; fireEvent.input(search, { target: { value: 'Short Story' } });
    expect(document.getElementById('matches')?.textContent).toContain('An Omnibus'); expect(fetcher).not.toHaveBeenCalled();
  });
  it('hides and removes all rendered private content after device access is cleared', async () => {
    await showDeviceCopy(); await clearCache(); await showDeviceCopy(); expect(document.getElementById('content')?.hidden).toBe(true);
    expect(document.getElementById('wishlist')?.textContent).toBe(''); expect(document.getElementById('status')?.textContent).toMatch(/No shopping list/);
  });
});
