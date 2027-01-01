// sw.js — รับข้อความแจ้งเตือนราคาปิด (src/push.js) แล้วแสดง · ไม่ดักคำขอและไม่เก็บหน้าเว็บ (ไม่มี fetch handler) หน้าเว็บจึงใหม่เสมอ
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var n = {}; try { n = e.data.json().notification || {}; } catch (x) {}
  e.waitUntil(self.registration.showNotification(n.title || 'กาวหุ้น', { body: n.body || 'เปิดดูหุ้นของฉัน', tag: n.tag || 'price', renotify: true, lang: 'th', icon: '/static/icon-192.png', data: { url: n.navigate || '/all/my' } }));
});
// เบราว์เซอร์ยกเลิกที่อยู่รับข้อความเอง → ขอใหม่ไว้ หน้าหุ้นของฉันส่งที่อยู่ใหม่ให้เซิร์ฟเวอร์เมื่อเปิดครั้งถัดไป (_template/my-push.js check)
self.addEventListener('pushsubscriptionchange', function (e) {
  e.waitUntil(fetch('/api/push', { headers: { 'x-gh': '1' }, cache: 'no-store' }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (j) {
    var s = atob(j.k.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: a });
  }).catch(function () {}));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close(); var u = new URL(e.notification.data && e.notification.data.url || '/all/my', self.location.origin); if (u.hostname !== self.location.hostname) u = new URL(u.pathname, self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { for (var i = 0; i < cs.length; i++) if (cs[i].url.split('#')[0] === u.href && 'focus' in cs[i]) return cs[i].focus(); return self.clients.openWindow(u.href); }));
});
