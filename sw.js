/* FY space 2.1.2 Service Worker — iOS & Android Web Push Lockscreen Banner */
const CACHE_NAME = 'fy-space-v212-push';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// 接收云端 Web Push 并在 iPhone 锁屏 / 顶部弹出横幅通知
self.addEventListener('push', (event) => {
  let payload = {
    title: '法恩',
    body: '想你了，忙完记得过来找我 ♡',
    url: './'
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch {
      try {
        const txt = event.data.text();
        if (txt) payload.body = txt;
      } catch {}
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || '法恩', {
      body: payload.body || '过来看看我吧 ♡',
      icon: './apple-touch-icon.png',
      badge: './apple-touch-icon.png',
      tag: 'fy-space-proactive',
      renotify: true,
      data: { url: payload.url || './' }
    })
  );
});

// 点击锁屏横幅直接唤起或打开 FY space
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
