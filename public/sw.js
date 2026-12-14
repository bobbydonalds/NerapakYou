self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

function orderPath(orderId) {
  return typeof orderId === 'string' && /^NY-[A-F0-9]{8}$/.test(orderId) ? '/#chat/' + orderId : '/#chat';
}

self.addEventListener('push', event => {
  let orderId;
  try { orderId = event.data?.json()?.orderId; } catch { /* The chat inbox is the fallback. */ }
  const path = orderPath(orderId);
  event.waitUntil(self.registration.showNotification('Pesan baru di NerapakYou', {
    body: 'Kurir mengirim pesan untuk pesanan Anda.',
    icon: '/app-icon-192.png',
    tag: 'nerapakyou-chat-' + (path.split('/').at(-1) || 'inbox'),
    renotify: true,
    data: { orderId }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(orderPath(event.notification.data?.orderId), self.location.origin);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const current = windows.find(client => new URL(client.url).pathname === '/');
    if (current) {
      try {
        if (current.url === url.href) { await current.focus(); return; }
        const changed = await current.navigate(url.href);
        if (changed) { await changed.focus(); return; }
      } catch { /* Open a new customer window if the previous tab closed. */ }
    }
    await self.clients.openWindow(url.href);
  })());
});
