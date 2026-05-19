const CACHE_NAME = 'starwish-v4.5.0';
const MAX_CACHE_ENTRIES = 50;
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/styles.css',
    '/api.js',
    '/audio-engine.js',
    '/user-system.js',
    '/mood-tracker.js',
    '/i18n.js',
    '/core/state.js',
    '/core/utils.js',
    '/core/router.js',
    '/components/toast.js',
    '/components/modal.js',
    '/components/particles.js',
    '/services/letter-api.js',
    '/services/drift-api.js',
    '/pages/home.js',
    '/pages/chat.js',
    '/pages/drift.js',
    '/pages/letterbox.js',
    '/pages/mood.js',
    '/pages/login.js',
    '/pages/profile.js',
    '/pages/subscribe.js',
    '/app.js',
    '/manifest.json',
    '/icon.svg'
];

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache =>
            Promise.all(STATIC_ASSETS.map(url =>
                cache.add(url).catch(e => console.warn('[SW] cache add failed:', url, e.message))
            ))
        )
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;

    if (!request.url.startsWith('http://') && !request.url.startsWith('https://')) return;

    // API requests: network only
    if (request.url.includes('/api/')) {
        event.respondWith(
            fetch(request).catch(() => {
                return new Response(JSON.stringify({ error: 'offline', message: 'Network unavailable' }), {
                    headers: { 'Content-Type': 'application/json' },
                    status: 503
                });
            })
        );
        return;
    }

    // ALL requests: network-first (never serve stale)
    event.respondWith(
        fetch(request).then(async (response) => {
            if (response.ok) {
                const cache = await caches.open(CACHE_NAME);
                cache.put(request, response.clone());
                var keys = await cache.keys();
                if (keys.length > MAX_CACHE_ENTRIES) {
                    await Promise.all(keys.slice(0, keys.length - MAX_CACHE_ENTRIES).map(k => cache.delete(k)));
                }
            }
            return response;
        }).catch(async () => {
            // Offline fallback: serve from cache
            const cache = await caches.open(CACHE_NAME);
            const cached = await cache.match(request);
            return cached || new Response('Offline', { status: 504 });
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
