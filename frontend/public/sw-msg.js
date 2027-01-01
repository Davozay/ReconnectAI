/* ReConnect AI service worker: message pushes (no payload — the fact a
   push arrived on this subscription IS the signal). Shows a notification
   that deep-links to the inbox. */

self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('New message', {
      body: 'Someone messaged you on ReConnect — tap to read.',
      icon: '/reConnect_AI_Icon.png',
      badge: '/reConnect_AI_Icon.png',
      tag: 'reconnect-message',
      data: { url: '/app/messages' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/app/messages';
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url.includes('/app/messages') && 'focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(url);
        return undefined;
      }),
  );
});
