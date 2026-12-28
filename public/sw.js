// Shows push notifications. It caches nothing: private pages are never stored on the device.
self.addEventListener("push", (event) => {
  const { title, body, icon } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, icon, tag: "lembretes", renotify: true }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/notificacoes"));
});
