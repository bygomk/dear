self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      payload = text ? { title: 'Dear', body: text } : {};
    } catch {
      payload = {};
    }
  }

  const isHeart = payload.kind === 'heart';
  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Dear';
  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim().slice(0, 180)
      : isHeart
        ? 'وضع قلباً على رسالتك'
        : 'لديك رسالة جديدة';
  const roomCode = typeof payload.roomCode === 'string' ? payload.roomCode : '';
  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : roomCode
        ? `/?room=${encodeURIComponent(roomCode)}`
        : '/';
  const tag =
    typeof payload.tag === 'string' && payload.tag
      ? payload.tag
      : isHeart
        ? roomCode
          ? `dear-heart-${roomCode}`
          : 'dear-incoming-heart'
        : roomCode
          ? `dear-room-${roomCode}`
          : 'dear-incoming-letter';

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const hasOpenAppClient = windowClients.some(
        (client) => client.visibilityState === 'visible' || client.focused
      );

      if (hasOpenAppClient) {
        return;
      }

      if (windowClients.length === 0 && self.navigator && typeof self.navigator.setAppBadge === 'function') {
        try {
          await self.navigator.setAppBadge(1);
        } catch {
          // Ignore browsers that restrict background app badging
        }
      }

      await self.registration.showNotification(title, {
        body,
        icon: '/favicon-192.png',
        badge: '/favicon-192.png',
        tag,
        renotify: true,
        data: {
          url: targetUrl,
          roomCode,
        },
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawUrl = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/';
  const roomCode = typeof data.roomCode === 'string' ? data.roomCode : '';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (roomCode && 'postMessage' in client) {
              client.postMessage({ type: 'DEAR_OPEN_ROOM', roomCode });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(rawUrl);
        }
        return undefined;
      })
  );
});
