// CampusRide — Progressive Web App Service Worker (v8.0)
// High-Speed App Shell Caching & Instant Cold-Start Masking
const CACHE_NAME = 'campusride-app-v11.16';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/driver',
  '/parent',
  '/staff',
  '/admin',
  '/driver/mobile',
  '/parent/mobile',
  '/staff/mobile',
  '/admin/mobile',
  '/driver.html',
  '/parent.html',
  '/staff.html',
  '/admin.html',
  '/driver-mobile.html',
  '/parent-mobile.html',
  '/staff-mobile.html',
  '/admin-mobile.html',
  '/favicon.ico',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/css/tailwind.css?v=2026-12-13-5',
  '/css/app.css?v=2026-12-15-6',
  '/css/mobile.css',
  '/manifest.json',
  '/manifest-staff.json',
  '/manifest-driver.json',
  '/manifest-parent.json',
  '/manifest-admin.json',
  '/js/intro-boot.js?v=2026-12-14-8',
  '/js/security-guard.js?v=2026-12-21-4',
  '/js/jsqr.js?v=2026-12-18-1',
  '/js/sounds.js?v=2026-12-16-3',
  '/js/i18n.js?v=2026-12-21-24',
  '/js/api.js?v=2026-12-25-3',
  '/js/firebase-client.js?v=6.1',
  '/js/qr.js?v=2026-12-18-1',
  '/js/components/Header.js?v=2026-12-21-5',
  '/js/components/LanguageGate.js?v=6.1',
  '/js/components/LiveMap.js?v=2026-12-22-5',
  '/js/components/CampusTour.js?v=2026-12-21-23',
  '/js/pages/LiveMapPage.js?v=2026-12-21-10',
  '/js/pages/Login.js?v=6.1',
  '/js/pages/StaffRegister.js?v=6.1',
  '/js/pages/DriverRegister.js?v=2026-12-15-4',
  '/js/pages/ParentRegister.js?v=2026-12-22-4',
  '/js/pages/ForgotPassword.js?v=6.1',
  '/js/pages/ForgotUsername.js?v=6.1',
  '/js/pages/AdminDashboard.js?v=2026-12-16-5',
  '/js/pages/StaffHome.js?v=2026-12-21-21',
  '/js/pages/EntryExitScanner.js?v=2026-12-25-4',
  '/js/cv-anpr.js?v=2026-12-26-1',
  '/js/pages/PlateScanner.js?v=2026-12-26-1',
  '/js/pages/RegistrationScanner.js?v=6.1',
  '/js/pages/VanRegister.js?v=2026-12-25-3',
  '/js/pages/DriversRegistry.js?v=2026-12-16-4',
  '/js/pages/DriverHome.js?v=2026-12-22-3',
  '/js/pages/ParentHome.js?v=2026-12-22-4',
  '/js/pages/Directories.js?v=2026-12-15-5',
  '/js/pages/WorkingStaff.js?v=6.1',
  '/js/pages/Settings.js?v=2026-12-22-4',
  '/js/app.js?v=2026-12-21-15'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        PRECACHE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      );
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // Never intercept cross-origin requests (OpenStreetMap tiles, Leaflet CDN, Firebase, fonts)
  if (url.origin !== self.location.origin) {
    return;
  }

  // 1. Never cache API routes, APK/EXE downloads, Range video requests, or non-GET calls
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/downloads/') ||
    url.pathname === '/apk-9f4k2m7q8w3x5r1n6v' ||
    url.pathname.endsWith('.apk') ||
    url.pathname === '/exe-7h3p8z2c9t4b6m1y5d' ||
    url.pathname.endsWith('.exe') ||
    url.pathname.endsWith('.zip') ||
    url.pathname.endsWith('.mp4') ||
    req.headers.has('range') ||
    req.method !== 'GET'
  ) {
    return;
  }

  // 2. Navigation requests (HTML pages): Network-First with 1.5s timeout fallback to cache so offline/dead Wi-Fi opens instantly
  if (req.mode === 'navigate' || req.destination === 'document') {
    e.respondWith((async () => {
      const p = url.pathname.toLowerCase();
      const roleMatch = ['driver', 'parent', 'staff', 'admin'].find(r => p === `/${r}` || p.startsWith(`/${r}/`));
      const roleFallback = roleMatch
        ? (p.includes('/mobile') ? `/${roleMatch}-mobile.html` : `/${roleMatch}.html`)
        : null;
      const getCachedDoc = async () =>
        (await caches.match(req)) ||
        (roleFallback ? await caches.match(roleFallback) : null) ||
        (await caches.match('/index.html'));

      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, 1500) : null;
        const networkRes = await fetch(req, ctrl ? { signal: ctrl.signal } : undefined);
        if (tid) clearTimeout(tid);
        if (networkRes && networkRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, networkRes.clone());
        }
        return networkRes;
      } catch {
        return (await getCachedDoc()) || Response.error();
      }
    })());
    return;
  }

  // 3. Scripts & Stylesheets: Network-First with 1.5s timeout fallback to cache
  if (url.pathname.startsWith('/js/') || url.pathname.startsWith('/css/')) {
    e.respondWith((async () => {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, 1500) : null;
        const networkRes = await fetch(req, ctrl ? { signal: ctrl.signal } : undefined);
        if (tid) clearTimeout(tid);
        if (networkRes && networkRes.ok) {
          caches.open(CACHE_NAME).then((cache) => cache.put(req, networkRes.clone()));
        }
        return networkRes;
      } catch {
        return (await caches.match(req)) || Response.error();
      }
    })());
    return;
  }

  // 4. Other Static assets: Stale-while-revalidate for instant load
  e.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok) {
          caches.open(CACHE_NAME).then((cache) => cache.put(req, networkRes.clone()));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

const NOTIF_PREF_CACHE = 'campusride-notif-pref';

self.addEventListener('message', (e) => {
  const data = e && e.data;
  if (data && data.type === 'SET_NOTIF_ENABLED') {
    e.waitUntil(
      caches.open(NOTIF_PREF_CACHE).then((c) => {
        if (data.enabled) return c.delete('/__cr_notif_muted');
        return c.put('/__cr_notif_muted', new Response('1'));
      }).catch(() => {})
    );
  }
});

// 5. Background Push Notifications (Fires even when browser or app is completely closed)
self.addEventListener('push', (e) => {
  let payload = {};
  try {
    payload = e.data ? e.data.json() : {};
  } catch {
    payload = { body: e.data ? e.data.text() : 'New CampusRide transit update' };
  }

  const title = payload.title || 'CampusRide Update';
  const options = {
    body: payload.body || 'Tap to view latest pickup, drop, or gate update.',
    icon: '/assets/icon-192.png?v=logo-van-2026',
    badge: '/assets/icon-192.png?v=logo-van-2026',
    vibrate: [200, 100, 200],
    tag: payload.tag || 'campusride-alert',
    renotify: true,
    data: {
      url: payload.url || '/parent',
      timestamp: payload.timestamp || Date.now()
    }
  };

  e.waitUntil(
    caches.open(NOTIF_PREF_CACHE)
      .then((c) => c.match('/__cr_notif_muted'))
      .then((muted) => {
        if (muted) return;
        return self.registration.showNotification(title, options);
      })
      .catch(() => self.registration.showNotification(title, options))
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const targetPath = (e.notification && e.notification.data && e.notification.data.url) || '/parent';

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && (client.url.includes('/parent') || client.url.endsWith('/'))) {
          return client.focus().then((focused) => {
            if (focused && 'navigate' in focused) {
              return focused.navigate(client.url).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetPath);
      }
    })
  );
});
