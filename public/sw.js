self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // No interceptar peticiones no-GET ni llamadas externas (Supabase, APIs, OAuth)
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // Solo gestionar navegación HTML sin cachear respuestas dinámicas
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawTargetUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/social';
  const resolvedTarget = new URL(rawTargetUrl, self.location.origin).toString();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            typeof client.url === 'string' &&
            client.url.startsWith(self.location.origin)
          ) {
            if (typeof client.navigate === 'function') {
              return client
                .navigate(resolvedTarget)
                .then((navigatedClient) => (navigatedClient || client).focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(resolvedTarget);
      })
  );
});
