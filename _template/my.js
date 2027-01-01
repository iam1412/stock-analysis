// my.js — รายชื่อหุ้นของฉัน เก็บในเบราว์เซอร์ + ซิงก์ผ่าน /api/list เมื่อมีรหัส (src/lists.js)
// ฝังในหน้ารายงาน /all/my และ /all/today · ES5 ล้วน ไม่มี dependency
// ที่เก็บ: localStorage "my:v1" = { v, s: [ชื่อย่อ], code?, rev?, base?: [รายการตอนซิงก์ล่าสุด], t?: [หุ้นที่ส่งไปว่าเพิ่มหรือลบแต่ยังไม่ได้คำตอบ], old?: รหัสที่เลิกเชื่อมแต่ยังอยู่บนเซิร์ฟเวอร์ }
var GM = (function () {
  var GM, K = 'my:v1', E = /^[A-Z0-9.\-]{1,10}$/, MAX = 200, busy = 0, wait = [];
  function get() {
    var d = null; try { d = JSON.parse(localStorage.getItem(K)); } catch (e) {}
    if (!d || !Array.isArray(d.s)) d = { v: 1, s: [] };
    d.s = d.s.filter(function (x, i, a) { return typeof x === 'string' && E.test(x) && a.indexOf(x) === i; });
    return d;
  }
  function put(d) { try { localStorage.setItem(K, JSON.stringify(d)); return true; } catch (e) { return false; } }
  function has(x) { return get().s.indexOf(x) >= 0; }
  // คืน 'ok' | 'full' | 'blocked' (เบราว์เซอร์ไม่ยอมให้เก็บ)
  function set(x, on) {
    var d = get(), i = d.s.indexOf(x);
    if (on && i < 0) { if (d.s.length >= MAX) return 'full'; d.s.push(x); } else if (!on && i >= 0) d.s.splice(i, 1);
    return put(d) ? 'ok' : 'blocked';
  }
  // รวมสามทาง: ของล่าสุดบนเซิร์ฟเวอร์ + สิ่งที่เครื่องนี้เพิ่ม − สิ่งที่เครื่องนี้ลบ (เทียบกับ base)
  // t = ที่เคยส่งแล้วคำตอบหาย เซิร์ฟเวอร์อาจบันทึกไปแล้ว → ยึดสิ่งที่เครื่องนี้มีตอนนี้
  function merge(base, mine, theirs, t) {
    t = t || []; var out = theirs.filter(function (x) { return (base.indexOf(x) < 0 && t.indexOf(x) < 0) || mine.indexOf(x) >= 0; });
    mine.forEach(function (x) { if ((base.indexOf(x) < 0 || t.indexOf(x) >= 0) && out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  function call(method, code, body) {
    var h = {}; if (code) h['x-list-token'] = code; if (body) h['content-type'] = 'application/json';
    var b = body ? JSON.stringify(body) : undefined; // keepalive รับได้ไม่เกิน 64 KB
    return fetch('/api/list', { method: method, headers: h, body: b, keepalive: !b || b.length < 6e4, cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; });
    });
  }
  var same = function (a, b) { return a.join() === b.join(); };
  // จบด้วยสถานะ: off ไม่ได้ใช้รหัส · ok · gone รหัสถูกลบแล้ว · full · busy เรียกถี่เกิน · net ต่อเน็ตไม่ได้
  function sync(cb) {
    cb = cb || function () {};
    if (busy) { wait.push(cb); return; }
    busy = 1;
    var end = function (st) { busy = 0; cb(st); if (wait.length) { var w = wait; wait = []; sync(function (s) { w.forEach(function (f) { f(s); }); }); } };
    (function step(n, P) { // P = GM.x จาก my-plus.js (ราคาที่รอ โน้ต ชุด) · หน้าที่ไม่ได้โหลดจะซิงก์แค่รายชื่อ เซิร์ฟเวอร์เก็บส่วนเสริมไว้เหมือนเดิม
      var d = get(), code = d.code; if (!code) return end('off'); if (n > 4) return end('net');
      var base = d.base || [], sent = d.s.slice(), px = function () { return P && P.dirty() && !P.big(); }, w = !(P && P.stale(code, d.rev)) && (!same(base, sent) || px());
      if (sent.length > MAX) return end('full');
      if (w) { d.t = (d.t || []).concat(sent.filter(function (x) { return base.indexOf(x) < 0; }), base.filter(function (x) { return sent.indexOf(x) < 0; })).filter(function (x, i, a) { return a.indexOf(x) === i; }); put(d); }
      (w && px() ? P.seal(code) : Promise.resolve({})).then(function (z) {
        return call(w ? 'PUT' : 'GET', code, w ? { base: d.rev || 0, s: sent, x: z.x } : null).then(function (r) { r.c = z.c; return r; });
      }).then(function (r) {
        var won = w && r.status === 200; if (get().code !== code) return end('off');
        if (r.status === 404) { leave(); forget(); return end('gone'); }
        if (r.status === 429) return end('busy'); if (r.status === 413) return end('xfull');
        if ((r.status !== 200 && r.status !== 409) || !Array.isArray(r.s)) return end('net');
        (P ? won ? P.sent(code, r.rev, r.c) : P.got(code, r.rev, r.x) : Promise.resolve(0)).then(function (k) {
          var now = get(); if (now.code !== code) return end('off'); if (!k) P = 0;
          now.s = won ? merge(sent, now.s, r.s) : merge(base, now.s, r.s, now.t); delete now.t; now.base = r.s; now.rev = r.rev;
          if (!put(now)) return end('blocked');
          if (same(now.s, now.base) && !px()) end(P && P.big() ? 'xfull' : 'ok'); else step(n + 1, P);
        });
      }, function () { end('net'); });
    })(0, GM.x);
  }
  // จบด้วย 'back' = ได้รหัสเดิมของเบราว์เซอร์นี้ (ยังอยู่บนเซิร์ฟเวอร์) · 'ok' = รหัสใหม่
  // pass = 1: สร้างพร้อม Passkey (_template/my-pass.js) เซิร์ฟเวอร์นับโควตาต่อเครือข่ายแยกกัน
  function start(cb, pass) {
    var d = get(); if (!put(d)) return cb('blocked'); // เก็บรหัสไม่ได้ = อย่าสร้างรหัสที่ผู้ใช้จะไม่มีวันเห็น
    if (d.old) join(d.old, function (s) { if (s === 'none') { forget(); make(cb, pass); } else cb(s === 'ok' ? 'back' : s); }); else make(cb, pass);
  }
  function make(cb, pass) {
    call('POST', null, pass ? { s: get().s, p: 1 } : { s: get().s }).then(function (r) {
      if (r.status !== 201 || !r.code) return cb(r.error === 'daily_limit' ? 'daily' : r.error === 'ip_daily' ? 'ip' : r.status === 429 ? 'busy' : 'net');
      var n = get(); n.code = r.code; n.rev = r.rev; n.base = r.s; cb(put(n) ? 'ok' : 'blocked');
    }, function () { cb('net'); });
  }
  function clean(raw) { var c = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(c) ? c : null; }
  // เชื่อมเครื่องนี้กับรหัสที่มีอยู่ — รวมหุ้นของทั้งสองเครื่อง ไม่ทับของเดิม
  function join(raw, cb) {
    var code = clean(raw); if (!code) return cb('bad');
    call('GET', code).then(function (r) {
      if (r.status === 404) return cb('none'); if (r.status === 429) return cb('busy'); if (r.status !== 200) return cb('net');
      var n = get(), s = merge([], n.s, r.s); if (s.length > MAX) return cb('full');
      n.s = s; n.code = code; delete n.old; delete n.t; n.rev = r.rev; n.base = r.s; if (!put(n)) return cb('blocked'); sync(cb);
    }, function () { cb('net'); });
  }
  function forget() { var d = get(); delete d.old; put(d); }
  function leave() { var d = get(); if (d.code) d.old = d.code; delete d.code; delete d.rev; delete d.base; delete d.t; put(d); }
  function wipe(cb) { var c = get().code; if (!c) return cb('off'); call('DELETE', c).then(function (r) { if (r.status !== 200) return cb('net'); leave(); forget(); cb('ok'); }, function () { cb('net'); }); }
  return GM = { KEY: K, get: get, has: has, set: set, merge: merge, sync: sync, start: start, join: join, leave: leave, forget: forget, wipe: wipe, clean: clean };
})();
