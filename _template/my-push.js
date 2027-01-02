// my-push.js — แจ้งเตือนเครื่องนี้เมื่อราคาปิดถึงที่ตั้งไว้ มีบทวิเคราะห์ใหม่ หรือถึงวันประกาศงบ · ต่อท้าย my-plus.js เป็นไฟล์เดียวกัน (tools/daily-pages.js) · เซิร์ฟเวอร์อยู่ที่ src/push.js
// ที่เก็บ: localStorage "my:n1" = { v, s: [ชื่อย่อที่เปิดแจ้งเตือนราคาในเครื่องนี้], f: ข่าวของทั้งรายการ 1 = บทวิเคราะห์ใหม่ 2 = วันประกาศงบ (ไม่มี = ปิด), h: สิ่งที่ส่งล่าสุด, at: เวลาที่ส่ง, k: กุญแจสาธารณะของเว็บ, e: ลายนิ้วมือของที่อยู่รับข้อความที่ส่งล่าสุด }
// เปิดแยกทีละเครื่อง ไม่ซิงก์ · ส่งออกแค่ชื่อย่อ ราคาที่รอ และที่อยู่รับข้อความของเบราว์เซอร์นี้ ไม่ส่งรหัส sync
var GMPush = function (GM, P) {
  var NK = 'my:n1', W = window, WEEK = 7 * 864e5, MAX = 50;
  var get = function () { var d; try { d = JSON.parse(localStorage.getItem(NK)); } catch (e) {} d = d && Array.isArray(d.s) ? d : { v: 1, s: [] }; d.s = d.s.filter(function (x) { return typeof x === 'string'; }); if (!(d.f >= 1 && d.f <= 3)) delete d.f; return d; };
  var save = function (d) { try { if (d.s.length || d.f) localStorage.setItem(NK, JSON.stringify(d)); else localStorage.removeItem(NK); return true; } catch (e) { return false; } };
  var fail = function (c) { var e = new Error(c); e.c = c; return e; };
  // 'ok' | 'ios' ต้องเพิ่มลงหน้าจอโฮมก่อน | 'app' เปิดอยู่ในแอปอื่น | 'no' | 'denied' เคยกดไม่อนุญาต
  function can() {
    var u = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1), home = navigator.standalone || (W.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (/ Line\/|FBAN|FBAV|Instagram/.test(u)) return 'app';
    if (!W.isSecureContext || !('serviceWorker' in navigator) || !W.PushManager || !W.Notification) return ios && !home ? 'ios' : 'no';
    return Notification.permission === 'denied' ? 'denied' : 'ok';
  }
  function call(m, b) {
    return fetch('/api/push', { method: m, headers: b ? { 'x-gh': '1', 'content-type': 'application/json' } : { 'x-gh': '1' }, body: b ? JSON.stringify(b) : undefined, cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 200) return j; throw fail(r.status === 429 ? (j.error === 'full' ? 'nfull' : 'busy') : r.status === 404 ? 'lost' : r.status === 503 ? 'noff' : 'net'); }); }, function () { throw fail('net'); });
  }
  var mark = function (s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  var old = function () { return navigator.serviceWorker.getRegistration('/').then(function (r) { return r ? r.pushManager.getSubscription() : null; }); };
  function key(s) { s = atob(s.replace(/-/g, '+').replace(/_/g, '/')); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  // ที่อยู่รับข้อความของเครื่องนี้ · กุญแจของเว็บเปลี่ยน = ขอใหม่
  // เบราว์เซอร์บางตัวไม่ตอบเลยเมื่อบริการรับข้อความถูกปิดไว้ → ครบ 20 วินาทีบอกว่าเปิดไม่ได้
  function sub(d) { return Promise.race([sub1(d), new Promise(function (x, no) { setTimeout(function () { no(fail('nsub')); }, 2e4); })]); }
  function sub1(d) {
    return call('GET').then(function (j) {
      return navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(function () { return navigator.serviceWorker.ready; }).then(function (r) {
        return r.pushManager.getSubscription().then(function (s) { if (s && d.k === j.k) return s; return (s ? s.unsubscribe() : Promise.resolve()).then(function () { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(j.k) }); }); });
      }).then(function (s) { d.k = j.k; return s; }, function (e) { throw fail(e && e.name === 'NotAllowedError' ? 'denied' : 'nsub'); });
    });
  }
  // หุ้นที่ยังอยู่ในรายการและยังมีราคาที่รอ
  function watch(d) { return d.s.map(function (s) { var e = GM.has(s) && P.get(s); return e && (e.lo || e.hi) ? [s, e.lo || 0, e.hi || 0] : null; }).filter(Boolean).slice(0, MAX); }
  // หุ้นทั้งรายการ เฉพาะเมื่อเปิดแจ้งข่าวไว้
  function news(d) { var a = d.f ? GM.get().s.slice().sort() : []; return { f: a.length ? d.f : 0, s: a.join() }; }
  var seal = function (w, n) { return JSON.stringify(w) + (n.f ? n.f + mark(n.s) : ''); };
  function stop() { return old().then(function (s) { if (!s) return; return call('DELETE', { e: s.endpoint }).then(function () { return s.unsubscribe(); }); }).then(function () { try { localStorage.removeItem(NK); } catch (e) {} }); }
  function up(d) {
    var w = watch(d), n = news(d); if (!w.length && !n.f) return stop();
    return sub(d).then(function (s) { var j = s.toJSON(); d.e = mark(j.endpoint); return call('PUT', { e: j.endpoint, p: j.keys.p256dh, a: j.keys.auth, w: w, n: n }); }).then(function () { d.s = w.map(function (x) { return x[0]; }); d.h = seal(w, n); d.at = Date.now(); if (!save(d)) throw fail('blocked'); });
  }
  var end = function (p, cb) { p.then(function () { cb('ok'); }, function (e) { cb(e && e.c || 'net'); }); };
  // ต้องเรียกตอนผู้ใช้กดเท่านั้น (Safari ไม่ให้ถามถ้ามีการรออย่างอื่นก่อน)
  function ask(cb) { var c = can(); if (c !== 'ok') return cb(c); if (Notification.permission === 'granted') return cb('ok'); var n = 0, f = function (r) { if (!n++) cb(r === 'granted' ? 'ok' : r === 'denied' ? 'denied' : 'nask'); }, p = Notification.requestPermission(f); if (p && p.then) p.then(f, function () { f(''); }); }
  // เปิดหรือปิดของหุ้นหนึ่งตัว หลังบันทึกราคาที่รอแล้ว
  function set(s, on, cb) {
    var d = get(), i = d.s.indexOf(s); if (!on && i < 0) return cb('ok'); if (on && i < 0) { if (d.s.length >= MAX) return cb('nmax'); d.s.push(s); } if (!on) d.s.splice(i, 1);
    end(up(d), cb);
  }
  // เปิดหรือปิดข่าวหนึ่งชนิดของทั้งรายการ
  function kind(k, on, cb) { var d = get(); d.f = on ? d.f | k : d.f & ~k; end(up(d), cb); }
  // ตอนเปิดหน้าหุ้นของฉัน: ราคาที่รอเปลี่ยนจากเครื่องอื่น หุ้นถูกเอาออก เบราว์เซอร์เปลี่ยนที่อยู่รับข้อความ หรือครบสัปดาห์ = ส่งใหม่ · คืน 'ok' | 'lost' เครื่องหยุดรับ | อื่น ๆ
  function check(cb) {
    var d = get(); if (!d.s.length && !d.f) return cb('ok'); if (can() !== 'ok' || Notification.permission !== 'granted') return cb('lost');
    old().then(function (s) { if (!s) return cb('lost'); if (seal(watch(d), news(d)) === d.h && mark(s.endpoint) === d.e && Date.now() - d.at < WEEK) return cb('ok'); end(up(d), cb); }, function () { cb('lost'); });
  }
  function test(cb) { end(old().then(function (s) { if (!s) throw fail('lost'); return call('POST', { e: s.endpoint }); }), cb); }
  return { can: can, ask: ask, set: set, kind: kind, news: function () { return get().f || 0; }, check: check, test: test, on: function (s) { return get().s.indexOf(s) >= 0; }, list: function () { return get().s; }, redo: function (cb) { end(up(get()), cb); }, stop: function (cb) { end(stop(), cb); },
    MSG: { ios: 'iPhone และ iPad ต้องเพิ่มกาวหุ้นลงหน้าจอโฮมก่อน ดูวิธีได้ที่หน้าหุ้นของฉัน', app: 'เปิดหน้านี้ใน Safari หรือ Chrome ก่อน แอปที่คุณใช้เปิดอยู่รับแจ้งเตือนไม่ได้', no: 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ ลองใช้ Chrome, Edge, Firefox หรือ Safari รุ่นล่าสุด', denied: 'เบราว์เซอร์ปิดการแจ้งเตือนของเว็บนี้ไว้ เปิดได้ในการตั้งค่าเว็บไซต์ของเบราว์เซอร์', nask: 'ยังไม่ได้อนุญาตการแจ้งเตือน ลองใหม่ได้', nsub: 'เบราว์เซอร์นี้ยังเปิดรับแจ้งเตือนไม่ได้ ลองปิดโหมดส่วนตัว หรือใช้ Chrome, Edge, Firefox หรือ Safari รุ่นล่าสุด', nmax: 'เปิดแจ้งเตือนได้ไม่เกิน 50 ตัวต่อเครื่อง', nfull: 'วันนี้มีคนเปิดแจ้งเตือนเต็มจำนวนแล้ว ลองใหม่พรุ่งนี้', busy: 'ส่งบ่อยเกินไป รอสักครู่แล้วลองใหม่', noff: 'ระบบแจ้งเตือนปิดอยู่ชั่วคราว', lost: 'เครื่องนี้หยุดรับแจ้งเตือนแล้ว กดเปิดใหม่ได้', net: 'ต่อเซิร์ฟเวอร์ไม่ได้ตอนนี้ ลองใหม่อีกครั้ง', blocked: 'เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล ลองปิดโหมดส่วนตัว' } };
};
