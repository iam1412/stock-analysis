// sw.js — (1) แจ้งเตือนราคาปิด (src/push.js) (2) หน้าแรกจากเครื่องเมื่อเน็ตช้า และหน้าบอกว่าออฟไลน์ · docs/app.md
// เก็บเฉพาะหน้าแรกกับไฟล์ 3 ตัวของมัน · ขอจากเว็บก่อนเสมอ ใช้ของในเครื่องเมื่อรอเกิน WAIT หรือเน็ตล่ม · หน้าอื่น (รายงาน ราคา) ไม่เก็บ จึงไม่เห็นราคาเก่า
var BOX = 'home-v1', PARTS = ['/static/site/home.js', '/data/cards.json', '/static/icon.svg'], WAIT = 600, OLD_WAIT = 3000, OLD = 3 * 864e5, JUST = 15000, kept = {}, state = {};
var buildOf = function (t) { return (/<meta name="gh-build" content="(\w+)"/.exec(t) || [])[1] || ''; };
var OFFLINE = '<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ไม่มีอินเทอร์เน็ต | กาวหุ้น</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:14px;text-align:center;padding:24px;box-sizing:border-box;background:#f4f5f7;color:#102545;font:16px/1.6 Sarabun,system-ui,sans-serif}h1{margin:0;font-size:26px}p{margin:0}a,button{display:block;box-sizing:border-box;width:100%;min-height:48px;padding:11px;border-radius:12px;border:0;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}button{background:#1557b0;color:#fff}a{background:#fff;color:#1557b0}</style><h1>ไม่มีอินเทอร์เน็ต</h1><p>ต่อเน็ตแล้วหน้านี้จะโหลดให้เอง</p><button onclick="location.reload()">ลองอีกครั้ง</button><a href="/">ไปหน้าแรก</a><script>addEventListener("online",function(){location.reload()})</script></html>';
// เก็บหน้าแรกเป็นชุดเดียวกับไฟล์ของมัน · ไฟล์ไหนโหลดไม่ได้ = ไม่เก็บ ใช้ชุดเดิมต่อ · คืน true เมื่อเป็นรุ่นใหม่
function save(res) {
  return Promise.all([res.text(), caches.open(BOX)]).then(function (a) {
    var text = a[0], box = a[1], id = buildOf(text); if (!id) return false;
    return box.match('/').then(function (old) { return old ? old.headers.get('x-build') : ''; }).then(function (was) {
      var h = new Headers(res.headers); h.delete('content-encoding'); h.delete('content-length'); h.set('x-build', id); h.set('x-at', Date.now());
      var page = function () { return box.put('/', new Response(text, { headers: h })); };
      if (was === id) return page().then(function () { return false; });
      return Promise.all(PARTS.map(function (p) { return fetch(p).then(function (r) { if (!r.ok) throw r.status; return r; }); })).then(function (rs) { return Promise.all(rs.map(function (r, i) { return box.put(PARTS[i], r); })); }).then(page).then(function () { return !!was; });
    });
  });
}
// เน็ตล่มรู้ผลก่อนหน้าเปิดเสร็จ → จดไว้ หน้าแรกถามกลับมาเองด้วย 'how'
function tell(id, t) { state[id] = t; return self.clients.get(id).then(function (c) { if (c) c.postMessage({ t: t }); }); }
function front(e) {
  var net = Promise.resolve(e.preloadResponse).then(function (r) { return r || fetch(e.request); }), id = e.resultingClientId, good = function (r) { return r.ok && !r.redirected; };
  return caches.open(BOX).then(function (b) { return b.match('/'); }).catch(function () {}).then(function (old) {
    if (!old) return net.then(function (r) { if (good(r)) e.waitUntil(save(r.clone()).catch(function () {})); return r; }, offline);
    var age = Date.now() - old.headers.get('x-at');
    return new Promise(function (done) {
      var sent = false, local = function () { if (!sent) { sent = true; kept[id] = 1; done(old); } }, timer = setTimeout(local, age < JUST ? 0 : age > OLD ? OLD_WAIT : WAIT);
      e.waitUntil(net.then(function (r) {
        clearTimeout(timer);
        if (!sent && r.status < 500) { sent = true; done(r.clone()); return good(r) && save(r).catch(function () {}); }
        local(); if (!good(r)) return;
        return save(r).then(function (fresh) { return tell(id, fresh ? 'new' : 'same'); });
      }).catch(function () { clearTimeout(timer); local(); return tell(id, 'off'); }));
    });
  });
}
function offline() { return new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }); }
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    if (u.pathname === '/' && !u.search) return e.respondWith(front(e));
    return e.respondWith(Promise.resolve(e.preloadResponse).then(function (r) { return r || fetch(e.request); }).catch(offline));
  }
  // หน้าแรกที่มาจากเครื่องต้องได้ไฟล์ชุดเดียวกัน · นอกนั้นใช้ของในเครื่องเมื่อเน็ตล่มเท่านั้น
  if (PARTS.indexOf(u.pathname) < 0) return;
  var mine = function () { return caches.open(BOX).then(function (b) { return b.match(u.pathname); }); };
  e.respondWith(kept[e.clientId] ? mine().then(function (r) { return r || fetch(e.request); }) : fetch(e.request).catch(function (x) { return mine().then(function (r) { if (r) return r; throw x; }); }));
});
self.addEventListener('message', function (e) {
  var t = e.data && e.data.t; if (t === 'how' && e.source && state[e.source.id]) e.source.postMessage({ t: state[e.source.id] });
  if (t === 'keep') e.waitUntil(fetch('/').then(function (r) { if (r.ok && !r.redirected) return save(r); }).catch(function () {}));
});
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  var nav = self.registration.navigationPreload;
  e.waitUntil(Promise.all([self.clients.claim(), nav && nav.enable(), caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return k !== BOX && caches.delete(k); })); })]));
});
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
