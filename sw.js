const CACHE_NAME = 'starwish-v4.0.0';
const MAX_CACHE_ENTRIES = 50;
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/styles.css',
    '/app.js',
    '/api.js',
    '/audio-engine.js',
    '/user-system.js',
    '/mood-tracker.js',
    '/i18n.js',
    '/manifest.json',
    '/icon.svg'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache =>
            Promise.all(STATIC_ASSETS.map(url =>
                cache.add(url).catch(e => console.warn('[SW] cache add failed:', url, e.message))
            ))
        ).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        )
    );
    self.clients.claim();
});

async function trimCache(cache, maxEntries) {
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
        await Promise.all(keys.slice(0, keys.length - maxEntries).map(k => cache.delete(k)));
    }
}

self.addEventListener('fetch', event => {
    const { request } = event;

    // Skip non-http(s) requests (extensions, data:, etc.)
    if (!request.url.startsWith('http://') && !request.url.startsWith('https://')) return;

    // API requests: network only (AI streaming cannot be cached)
    if (request.url.includes('/api/')) {
        event.respondWith(
            fetch(request).catch(() => {
                return new Response(JSON.stringify({ error: 'offline', message: 'Network unavailable, please try again later' }), {
                    headers: { 'Content-Type': 'application/json' },
                    status: 503
                });
            })
        );
        return;
    }

    // Static assets: stale-while-revalidate
    event.respondWith(
        caches.open(CACHE_NAME).then(cache => {
            return cache.match(request).then(cached => {
                if (cached) console.log('[SW] cache HIT:', request.url.split('/').pop() || '/');
                else console.log('[SW] cache MISS:', request.url.split('/').pop() || '/');

                const fetched = fetch(request).then(response => {
                    if (response.ok) {
                        cache.put(request, response.clone());
                        trimCache(cache, MAX_CACHE_ENTRIES);
                    }
                    return response;
                }).catch(() => cached || new Response('', { status: 504, statusText: 'Offline' }));

                return cached || fetched;
            });
        }).catch(() => {
            if (request.mode === 'navigate') {
                return caches.match('/index.html');
            }
            return new Response('', { status: 504, statusText: 'Offline' });
        })
    );
});

// Push notification handler
self.addEventListener('push', event => {
    let data = { title: 'Star Wish Bottle', body: 'You have a new message' };
    try { data = event.data.json(); } catch (e) {}
    event.waitUntil(
        self.registration.showNotification(data.title, {
            body: data.body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            data: data.url || '/',
            tag: 'starwish-push'
        })
    );
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(
        clients.matchAll({ type: 'window' }).then(windowClients => {
            const url = event.notification.data || '/';
            for (const client of windowClients) {
                if (client.url.includes(self.location.origin) && 'focus' in client) {
                    client.navigate(url);
                    return client.focus();
                }
            }
            return clients.openWindow(url);
        })
    );
});
