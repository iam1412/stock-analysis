// sw.js — รับข้อความแจ้งเตือนราคาปิด (src/push.js) แล้วแสดง · ไม่ดักคำขอและไม่เก็บหน้าเว็บ (ไม่มี fetch handler) หน้าเว็บจึงใหม่เสมอ
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var n = {}; try { n = e.data.json().notification || {}; } catch (x) {}
  e.waitUntil(self.registration.showNotification(n.title || 'กาวหุ้น', { body: n.body || 'เปิดดูหุ้นของฉัน', tag: n.tag || 'price', renotify: true, lang: 'th', icon: '/static/icon-192.png', data: { url: n.navigate || '/all/my' } }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close(); var u = new URL(e.notification.data && e.notification.data.url || '/all/my', self.location.origin); if (u.hostname !== self.location.hostname) u = new URL(u.pathname, self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { for (var i = 0; i < cs.length; i++) if (cs[i].url.split('#')[0] === u.href && 'focus' in cs[i]) return cs[i].focus(); return self.clients.openWindow(u.href); }));
});
