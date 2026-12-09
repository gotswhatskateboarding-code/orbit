/* Orbit gate service worker.
 *
 * - Everything under <scope>app/ is served from the decrypted files the gate
 *   page stored in Cache Storage (the server never has them in plain text).
 * - The gate page itself is network-first with a cached fallback, so it also
 *   opens with no connection.
 */
const GATE = 'orbit-gate-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(GATE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('orbit-gate-') && k !== GATE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope).pathname;

  if (url.pathname.startsWith(scope + 'app/')) {
    event.respondWith(serveApp(url, scope));
    return;
  }
  if (/\/(app\.bin|version\.txt)$/.test(url.pathname)) return; // always network
  event.respondWith(networkFirst(req));
});

async function serveApp(url, scope) {
  const base = url.origin + url.pathname;
  const tries = [base];
  if (base.endsWith('/')) tries.push(base + 'index.html');
  for (const t of tries) {
    const hit = await caches.match(t, { ignoreSearch: true });
    if (hit) return hit;
  }
  return new Response('Locked. Open ' + scope + ' and enter the password.', {
    status: 404,
    headers: { 'Content-Type': 'text/plain' },
  });
}

async function networkFirst(req) {
  try {
    const fresh = await fetch(req.url, { cache: 'no-cache' });
    if (fresh.ok) {
      const c = await caches.open(GATE);
      c.put(req, fresh.clone());
    }
    return fresh;
  } catch (e) {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
