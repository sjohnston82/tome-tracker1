// Remove legacy cached start pages; navigation now uses a public offline shell.
self.addEventListener('activate', event => { event.waitUntil(Promise.all(['start-url', 'library-sync'].map(name => caches.delete(name)))); });
