/* ReConnect AI service worker: activity pushes (likes, comments,
   requests — no payload; arrival on this subscription is the signal).
   Deep-links to the notifications page, which lists every kind. */

self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('New activity', {
      body: 'Something new happened on ReConnect — tap to catch up.',
      icon: '/reConnect_AI_Icon.png',
      badge: '/reConnect_AI_Icon.png',
      tag: 'reconnect-activity',
      data: { url: '/app/notifications' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/app/notifications';
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url.includes('/app/notifications') && 'focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(url);
      }),
  );
});
