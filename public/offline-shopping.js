// A public shell only: private data is read from an explicitly enabled device snapshot.
// Kept self-contained so a cold offline launch needs no application bundle or network.
export function canonicalIsbn(value) {
  const digits = (value || '').replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(digits)) {
    if ([...digits].reduce((sum, digit, index) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0) % 11) return null;
    const prefix = '978' + digits.slice(0, 9);
    return prefix + ((10 - [...prefix].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10) % 10);
  }
  return /^97[89]\d{10}$/.test(digits) && [...digits].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0 ? digits : null;
}
export function matches(item, term) {
  const isbn = canonicalIsbn(term);
  return [item.title, item.authorName, item.note, ...(item.includedTitles || []), ...(item.series || []).map(link => link.name), item.isbn13, item.isbn10].filter(Boolean).some(value => value.toLowerCase().includes(term.toLowerCase().trim())) || (!!isbn && [item.isbn13, item.isbn10].some(value => canonicalIsbn(value) === isbn));
}
export async function readDeviceCopy(factory = indexedDB) {
  const db = await new Promise((resolve, reject) => {
    const request = factory.open('tome-tracker', 1);
    request.onupgradeneeded = () => { request.transaction.abort(); };
    request.onerror = () => reject(new Error('No shopping list has been saved on this device.'));
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('metadata', 'readonly'), store = tx.objectStore('metadata');
      let result = null;
      const pointer = store.get('shopping-device');
      pointer.onsuccess = () => {
        if (!pointer.result?.value) return;
        const request = store.get(`shopping:${pointer.result.value}`);
        request.onsuccess = () => {
          try {
            const row = request.result, snapshot = JSON.parse(row?.value || 'null');
            if (snapshot?.userId === pointer.result.value && Array.isArray(snapshot.items) && Array.isArray(snapshot.books) && Number.isFinite(Date.parse(snapshot.syncedAt))) result = { snapshot, savedAt: row.updatedAt };
          } catch { /* Corrupt snapshots are not displayed. */ }
        };
      };
      tx.oncomplete = () => resolve(result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export async function forgetDeviceCopy(factory = indexedDB) {
  const request = factory.open('tome-tracker', 1);
  request.onupgradeneeded = () => { request.transaction.abort(); }; // Never create an empty database that would block the app's schema upgrade.
  await new Promise((resolve, reject) => { request.onerror = () => reject(request.error); request.onsuccess = () => { const db = request.result, tx = db.transaction('metadata', 'readwrite'), store = tx.objectStore('metadata'), pointer = store.get('shopping-device'); pointer.onsuccess = () => { if (pointer.result?.value) store.delete(`shopping:${pointer.result.value}`); store.delete('shopping-device'); }; tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => { db.close(); reject(tx.error); }; }; });
}
const node = (tag, text, className) => { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; return el; };
let generation = 0;
function card(item) {
  const article = node('article', '', 'book'), art = node('div', 'No saved cover', 'art'), body = node('div');
  article.append(art, body); body.append(node('h3', item.title), node('p', item.authorName));
  if (item.note) body.append(node('p', item.note));
  if (item.wishlist) body.append(node('p', 'Wishlist'));
  if (item.needsReview) body.append(node('p', 'Check the exact edition — catalog match needs review.'));
  if (item.publicationYear == null || /untitled|forthcoming/i.test(item.title)) body.append(node('p', 'Check release date and edition.'));
  for (const link of item.series || []) body.append(node('p', `${link.name} · ${link.position == null ? 'Order unknown' : '#' + link.position}${link.confirmed ? '' : ' · Order unverified'}`));
  const run = generation;
  if (item.coverUrl && typeof caches !== 'undefined') void (async () => {
    const url = new URL(item.coverUrl);
    if (url.protocol !== 'https:' || !['covers.openlibrary.org', 'books.google.com'].includes(url.hostname)) return;
    if (url.hostname === 'covers.openlibrary.org') url.searchParams.set('default', 'false');
    const variants = [url.toString(), url.toString().replace(/-[SML]\.jpg/, '-M.jpg')];
    const cache = await caches.open('offline-covers');
    for (const value of variants) {
      const response = await cache.match('/api/account/cover-download?url=' + encodeURIComponent(value));
      if (!response?.ok) continue;
      const blob = await response.blob(); if (run !== generation || !article.isConnected) return;
      const image = node('img'); image.alt = item.title; const objectURL = URL.createObjectURL(blob); image.onload = image.onerror = () => URL.revokeObjectURL(objectURL); image.src = objectURL; art.replaceChildren(image); return;
    }
  })().catch(() => {});
  return article;
}
export async function showDeviceCopy() {
  const status = document.getElementById('status'), content = document.getElementById('content');
  const run = ++generation;
  content.hidden = true;
  try {
    const saved = await readDeviceCopy(); if (run !== generation) return;
    if (!saved) throw new Error('No shopping list is ready to reopen on this device. Connect, sign in and choose Save for shopping first.');
    const stale = Date.now() - Date.parse(saved.snapshot.syncedAt) > 24 * 60 * 60 * 1000;
    content.hidden = false; status.textContent = `Saved ${new Date(saved.savedAt).toLocaleString()}. Ownership checked ${new Date(saved.snapshot.syncedAt).toLocaleString()} · ${saved.snapshot.books.length} physical books. ${stale ? 'This ownership check is more than a day old. ' : ''}Read-only device copy; reconnect before buying.`;
    const { items, books } = saved.snapshot;
    const draw = () => {
      const term = document.getElementById('wanted').value;
      const wanted = items.filter(item => !item.ownedBookId && matches(item, term));
      const wishes = wanted.filter(item => item.wishlist), wishlist = document.getElementById('wishlist'); wishlist.replaceChildren(...wishes.map(card)); if (!wishes.length) wishlist.append(node('p', 'No wishlist books match.'));
      const groups = new Map();
      for (const item of wanted) for (const link of item.series || []) { if (!groups.has(link.id)) groups.set(link.id, { name: link.name, items: [] }); groups.get(link.id).items.push(item); }
      const series = document.getElementById('series'); series.replaceChildren();
      for (const [id, group] of groups) {
        const details = node('details', '', 'series'); details.append(node('summary', `${group.name} · ${group.items.length} missing`));
        details.addEventListener('toggle', () => { if (!details.open || details.childElementCount > 1) return; const grid = node('div', '', 'grid'); const pos = item => { const value = item.series.find(link => link.id === id).position; return value == null || !Number.isFinite(Number(value)) ? Infinity : Number(value); }; group.items.sort((a, b) => pos(a) - pos(b) || a.title.localeCompare(b.title)); grid.append(...group.items.map(card)); details.append(grid); }); series.append(details);
      }
      if (!groups.size) series.append(node('p', 'No missing series books match.'));
    };
    document.getElementById('wanted').oninput = draw; draw();
    const own = () => { const term = document.getElementById('owned').value.trim(), target = document.getElementById('matches'); target.replaceChildren(); if (!term) return; const found = books.filter(book => matches(book, term)); for (const book of found.slice(0, 30)) { const row = node('div'); row.append(node('strong', book.title), node('p', book.authorName + ' · Already owned')); if (book.includedTitles?.length) row.append(node('p', 'Includes: ' + book.includedTitles.join(', '))); target.append(row); } if (!found.length) target.append(node('p', 'No matches in this saved snapshot. Reconnect to verify the edition before buying.')); else if (found.length > 30) target.append(node('p', 'Showing the first 30 copies. Narrow your search.')); };
    document.getElementById('owned').oninput = own; own();
  } catch (error) { if (run !== generation) return; content.hidden = true; for (const id of ['wishlist', 'series', 'matches']) document.getElementById(id).replaceChildren(); status.textContent = error instanceof Error ? error.message : 'Saved shopping storage is unavailable.'; }
}
if (typeof document !== 'undefined' && document.getElementById('status')) {
  document.getElementById('forget').onclick = async () => { await forgetDeviceCopy().catch(() => {}); await showDeviceCopy(); };
  if (typeof BroadcastChannel !== 'undefined') { const channel = new BroadcastChannel('tome-shopping-cache'); channel.onmessage = () => void showDeviceCopy(); }
  window.addEventListener('focus', () => void showDeviceCopy());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void showDeviceCopy(); });
  window.addEventListener('online', () => { document.getElementById('status').textContent += ' Connection restored. Return to online shopping to refresh.'; });
  void showDeviceCopy();
}
