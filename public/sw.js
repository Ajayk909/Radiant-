// Radiant's service worker. It only exists so browsers offer "Install app"; it caches nothing,
// so you always see your library as it is now.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
