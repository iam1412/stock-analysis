// my-plus.js — ส่วนเสริมของหุ้นของฉัน: ที่เก็บของพอร์ต ราคาที่รอ MOS ที่ต้องการ โน้ต ชุดรายการ ไฟล์สำรอง และสรุปตั้งแต่ครั้งก่อน
// โหลดใน /all/my และในหน้ารายงานเมื่อกดปุ่มเท่านั้น · ใช้คู่กับ _template/my.js (GM) · ES5 ล้วน ไม่มี dependency
// ที่เก็บ: localStorage "my:x1" = { v, c: เลขนับการแก้, sc: เลขที่ส่งแล้ว, xv: ลายนิ้วมือของรหัส+รุ่นที่รวมแล้ว, i: { ชื่อย่อ: รายการ } }
//   รายการ = { u: เวลาแก้, lo, hi, m: MOS, n: โน้ต, np/nd: ราคาและวันที่จด, l: [ชุด] } หรือ { u, del: 1 } · สองเครื่องแก้ตัวเดียวกัน = ใช้อันที่แก้ล่าสุด
// พอร์ต (คำนวณใน _template/my-port.js): p = { รหัสพอร์ต: { u, n } } พอร์ตหลัก = main มีเสมอ
//   h = { "พอร์ต/ชื่อย่อ": { u, q, ac, c: สกุลเงิน TH | US } ยอดตั้งต้น (ว่างได้ = เริ่มจากศูนย์) หรือ "พอร์ต/~รหัส": { u, n, k, c, q, ac, px, pd } สินทรัพย์ที่ผู้ใช้ใส่เอง }
//   t = { รหัส: { u, h, d: วันที่, k: b ซื้อ | s ขาย | x แตกพาร์, q, p: ราคา, f: ค่าธรรมเนียม } } ตอนส่งและเก็บย่อเป็น array
// ค่าเงินตอนซื้อขาย (บาทต่อดอลลาร์): r = { รหัสรายการ หรือ "พอร์ต/ชื่อย่อ" ของยอดตั้งต้น: { u, r, w: วันที่ของค่าเงินตลาดที่เติมให้ (ไม่มี = ผู้ใช้ใส่เอง) } } ไม่มี = ไม่รู้ ห้ามเดา
// คำตอบเรื่องแตกพาร์: z = { "พอร์ต/ชื่อย่อ|วันแตกพาร์": { u, k: a ปรับแล้ว (x = รหัสรายการแตกพาร์ใน t) | n ไม่ต้องปรับ } }
//   และของราคาที่รอ "~/ชื่อย่อ|วันแตกพาร์": { u, k: a ปรับแล้ว (lo, hi = ราคาเดิมไว้ย้อนกลับ) | n ไม่ต้องปรับ | o ย้อนกลับแล้ว }
//   เก็บในคีย์แยก "my:x2" = { v, xv, r, z } เพราะแท็บรุ่นเก่าเขียน my:x1 ทับด้วยเฉพาะช่องที่มันรู้จัก · ตอนซิงก์และไฟล์สำรองรวมเป็นก้อนเดียวกัน
//   xv ไม่ตรงกับ my:x1 = แท็บรุ่นเก่าเพิ่งซิงก์ไป ต้องรวมกับเซิร์ฟเวอร์ใหม่
// แผนจากเครื่องมือการเงิน: w = { รหัส: { u, t: เครื่องมือ, n: ชื่อ, q: ท้ายลิงก์ ?..., r: ผลตอนเก็บ, d: วันที่เก็บ } } · โหลดในหน้าเครื่องมือเมื่อกด "เก็บแผนนี้"
// บทเรียนที่อ่านจบ: l = { ชื่อบท: { u, d: วันที่ } } · โหลดในหน้าบทเรียนเมื่อกด "อ่านบทนี้จบแล้ว"
// ขึ้นเซิร์ฟเวอร์เป็นก้อนที่เข้ารหัสด้วยรหัส sync ในเบราว์เซอร์นี้ (AES-GCM) ที่เก็บข้อมูลมีแค่ก้อนนั้น (Worker ได้รับรหัสในทุกคำขอ จึงไม่ใช่การเข้ารหัสแบบที่เซิร์ฟเวอร์เปิดไม่ได้เลย)
var GMPlus = function (GM) {
  var XK = 'my:x1', XK2 = 'my:x2', SK = 'my:seen1', SYM = /^[A-Z0-9.\-]{1,10}$/, NOTE = 300, LNAME = 20, LISTS = 10, MAXB = 68000, KEEP = 180 * 864e5, PRE = ['รอซื้อ', 'ถืออยู่', 'หุ้นปันผล'];
  var C = window.crypto && window.crypto.subtle && window.TextEncoder ? window.crypto : null;
  var num = function (v, top) { return typeof v === 'number' && isFinite(v) && v > 0 && v < top ? v : null; };
  var txt = function (v, n) { return typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, n).trim() : ''; };
  var read = function (k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var HK = /^([a-z0-9]{1,12})\/(~[a-z0-9]{1,12}|[A-Z0-9.\-]{1,10})$/, DT = /^\d{4}-\d\d-\d\d$/, KIND = { cash: 1, fund: 1, gold: 1, coin: 1, stock: 1, other: 1 }, MAPS = ['i', 'p', 'h', 't', 'w', 'l', 'r', 'z'], NEW = ['r', 'z'], PLANS = 30, PQ = 600;
  var nn = function (v, top) { return v === 0 ? 0 : num(v, top); }, own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; };
  var stamp = function (r) { return r.u > 0 && r.u < 1e14 ? Math.floor(r.u) : 1; };
  var CLEAN = {
    i: function (r, k) { return SYM.test(k) ? entry(r) : null; },
    p: function (r, k) { var n = txt(r.n, 30); return !/^[a-z0-9]{1,12}$/.test(k) || (r.del && k === 'main') ? null : r.del || !n ? { u: stamp(r), del: 1 } : { u: stamp(r), n: n }; },
    h: function (r, k) {
      var m = HK.exec(k), e = { u: stamp(r) }, q = nn(r.q, 1e12), ac = nn(r.ac, 1e12); if (!m) return null; if (r.del) { e.del = 1; return e; }
      if (m[2].charAt(0) === '~') { e.n = txt(r.n, 40); if (!e.n) return null; e.k = own(KIND, r.k) ? r.k : 'other'; e.c = r.c === 'US' ? 'US' : 'TH'; if (num(r.px, 1e12)) e.px = r.px; if (DT.test(r.pd)) e.pd = r.pd; } else if (r.c === 'US' || r.c === 'TH') e.c = r.c;
      if (q) { e.q = q; if (ac != null) e.ac = ac; } return e;
    },
    t: function (r, k) {
      if (Array.isArray(r)) r = r.length === 1 ? { u: r[0], del: 1 } : { u: r[0], h: r[1], d: r[2], k: r[3], q: r[4], p: r[5], f: r[6] };
      var e = { u: stamp(r) }; if (!/^[a-z0-9]{1,12}$/.test(k)) return null; if (r.del) { e.del = 1; return e; }
      if (!HK.test(r.h) || !DT.test(r.d) || !/^[bsx]$/.test(r.k) || !num(r.q, 1e12)) return null; e.h = r.h; e.d = r.d; e.k = r.k; e.q = r.q;
      if (r.k !== 'x') { if (nn(r.p, 1e12) == null) return null; e.p = r.p; if (num(r.f, 1e12)) e.f = r.f; } return e;
    }
  };
  CLEAN.w = function (r, k) {
    if (!/^[a-z0-9]{1,12}$/.test(k)) return null; if (r.del) return { u: stamp(r), del: 1 };
    var e = { u: stamp(r), t: r.t, n: txt(r.n, 40), q: r.q || '' }, s = txt(r.r, 160); if (!/^[a-z]{2,20}$/.test(r.t) || !e.n || typeof e.q !== 'string' || e.q.length > PQ || !/^(\?[^\s<>"\\#]+)?$/.test(e.q)) return null;
    if (s) e.r = s; if (DT.test(r.d)) e.d = r.d; return e;
  };
  CLEAN.l = function (r, k) { var e = { u: stamp(r) }; if (!/^[a-z0-9-]{2,30}$/.test(k)) return null; if (r.del || !DT.test(r.d)) e.del = 1; else e.d = r.d; return e; };
  CLEAN.r = function (r, k) {
    if (Array.isArray(r)) r = r.length === 1 ? { u: r[0], del: 1 } : { u: r[0], r: r[1], w: r[2] > 0 && r[2] < 1e5 ? new Date(Math.floor(r[2]) * 864e5).toISOString().slice(0, 10) : undefined };
    var e = { u: stamp(r) }; if (!/^[a-z0-9]{1,12}$/.test(k) && !HK.test(k)) return null; if (r.del) { e.del = 1; return e; }
    if (!num(r.r, 1e4)) return null; e.r = r.r; if (DT.test(r.w) && Date.parse(r.w) > 0) e.w = r.w; return e;
  };
  CLEAN.z = function (r, k) {
    var e = { u: stamp(r) }, m = /^(?:[a-z0-9]{1,12}|~)\/[A-Z0-9.\-]{1,10}\|(\d{4}-\d\d-\d\d)$/.exec(k); if (!m) return null; if (r.del) { e.del = 1; return e; }
    if (!/^[ano]$/.test(r.k)) return null; e.k = r.k; if (/^[a-z0-9]{1,12}$/.test(r.x)) e.x = r.x; if (num(r.lo, 1e9)) e.lo = r.lo; if (num(r.hi, 1e9)) e.hi = r.hi; return e;
  };
  function entry(r) {
    if (!r || typeof r !== 'object') return null;
    var e = { u: stamp(r) };
    if (r.del) { e.del = 1; return e; }
    var lo = num(r.lo, 1e9), hi = num(r.hi, 1e9), m = num(r.m, 100), n = txt(r.n, NOTE), l = [];
    if (Array.isArray(r.l)) r.l.forEach(function (x) { x = txt(x, LNAME); if (x && l.indexOf(x) < 0 && l.length < LISTS) l.push(x); });
    if (lo) e.lo = lo; if (hi) e.hi = hi; if (m) e.m = m; if (l.length) e.l = l;
    if (n) { e.n = n; if (num(r.np, 1e9)) e.np = r.np; if (/^\d{4}-\d\d-\d\d$/.test(r.nd)) e.nd = r.nd; }
    return lo || hi || m || n || l.length ? e : { u: e.u, del: 1 };
  }
  // ล้างทั้งก้อน { i, p, h, t } ที่มาจากเครื่อง เซิร์ฟเวอร์ หรือไฟล์ · ของพอร์ตที่ลบแล้วไม่เก็บ
  function clean(o) {
    var d = {}; o = o && typeof o === 'object' ? o : {};
    MAPS.forEach(function (m) { var s = o[m], r = d[m] = {}; if (s && typeof s === 'object') Object.keys(s).slice(0, 3000).forEach(function (k) { var e = s[k] && typeof s[k] === 'object' && k !== '__proto__' ? CLEAN[m](s[k], k) : null; if (e && !(e.del && Date.now() - e.u > KEEP)) r[k] = e; }); });
    // รุ่นแรกเก็บจำนวนหุ้นไว้ในรายการของหุ้น → ยอดตั้งต้นของพอร์ตหลัก
    if (o.i && typeof o.i === 'object') Object.keys(d.i).forEach(function (k) { var x = o.i[k], e = num(x.q, 1e12) && CLEAN.h({ u: d.i[k].u, q: x.q, ac: x.ac || undefined }, 'main/' + k), w = d.h['main/' + k]; if (e && !(w && w.u >= e.u)) d.h['main/' + k] = e; });
    return tidy(d);
  }
  function tidy(d) {
    var live = function (k) { var id = k.split('/')[0], p = own(d.p, id); return id === 'main' || !!(p && !p.del); };
    Object.keys(d.h).forEach(function (k) { if (!live(k)) delete d.h[k]; });
    Object.keys(d.t).forEach(function (k) { var e = d.t[k], h; if (e.del) return; h = own(d.h, e.h); if (!live(e.h) || (e.h.indexOf('/~') > 0 ? !h || h.del : h && h.del && e.u <= h.u)) delete d.t[k]; });
    // ค่าเงินของรายการหรือยอดที่ไม่มีแล้ว
    Object.keys(d.r).forEach(function (k) { var o = own(k.indexOf('/') > 0 ? d.h : d.t, k); if (!d.r[k].del && (!o || o.del)) delete d.r[k]; });
    Object.keys(d.z).forEach(function (k) { if (k.charAt(0) !== '~' && !live(k)) delete d.z[k]; });
    return d;
  }
  function load() { var o = read(XK), y = read(XK2), d; NEW.forEach(function (m) { o[m] = y[m]; }); d = clean(o); d.v = 1; d.c = o.c | 0; d.sc = o.sc | 0; d.xv = (o.xv === y.xv && o.xv) || ''; return d; }
  function slim2(d, o) { o.z = d.z; o.r = {}; Object.keys(d.r).forEach(function (k) { var e = d.r[k]; o.r[k] = e.del ? [e.u] : e.w ? [e.u, e.r, Math.round(Date.parse(e.w) / 864e5)] : [e.u, e.r]; }); return o; }
  function slim(d, o) { o.i = d.i; o.p = d.p; o.h = d.h; o.w = d.w; o.l = d.l; o.t = {}; Object.keys(d.t).forEach(function (k) { var e = d.t[k]; o.t[k] = e.del ? [e.u] : e.k === 'x' ? [e.u, e.h, e.d, e.k, e.q] : e.f ? [e.u, e.h, e.d, e.k, e.q, e.p, e.f] : [e.u, e.h, e.d, e.k, e.q, e.p]; }); return JSON.stringify(o); }
  function save(d) { var y = slim2(d, { v: 1, xv: d.xv }); try { if (d.xv || read(XK2).v || NEW.some(function (m) { return Object.keys(y[m]).length; })) localStorage.setItem(XK2, JSON.stringify(y)); localStorage.setItem(XK, slim(d, { v: 1, c: d.c, sc: d.sc, xv: d.xv })); return true; } catch (e) { return false; } }
  var pack = function (d) { return slim(d, slim2(d, { v: 1 })); };
  var bytes = function (s) { return unescape(encodeURIComponent(s.replace(/[\ud800-\udfff]/g, '??'))).length; };
  var get = function (s) { var e = load().i[s]; return e && !e.del ? e : null; };
  // แก้หลายรายการในครั้งเดียว: xs = [[ก้อน, คีย์, ค่าใหม่ทั้งชุด | null = ลบ]] · คืน 'ok' | 'xfull' | 'blocked'
  function put(xs) {
    var d = load(), was = bytes(pack(d)), ch = 0, add = 0;
    xs.forEach(function (x) { var m = d[x[0]], o = own(m, x[1]), e = CLEAN[x[0]](x[2] || { del: 1 }, x[1]); if (!e || (e.del && !o && (x[0] === 'i' || NEW.indexOf(x[0]) >= 0))) return; var g = e.h && own(d.h, e.h); e.u = Math.max(Date.now(), o ? o.u + 1 : 0, g && g.del ? g.u + 1 : 0); m[x[1]] = e; ch++; if (!e.del) add = 1; });
    if (!ch) return 'ok'; tidy(d); d.c++; var now = bytes(pack(d)); if (add && now > MAXB && now >= was) return 'xfull'; // เกินอยู่แล้วยังย่อโน้ตให้สั้นลงได้
    return save(d) ? 'ok' : 'blocked';
  }
  // จดสกุลเงินของหุ้นที่ยังไม่ได้จด (by = แถวของ /data/my.json) เผื่อวันหลังหุ้นนั้นไม่มีในเว็บแล้ว
  // ไม่เปลี่ยนเวลาแก้ จึงไม่ทับของที่แก้ในเครื่องอื่น (merge: เวลาเท่ากันเลือกแบบที่ข้อมูลมากกว่า) และไม่สั่งซิงก์เอง
  function coin(by) {
    var d = load(), ks = {}, ch = 0; Object.keys(d.h).forEach(function (k) { if (!d.h[k].del) ks[k] = 1; }); Object.keys(d.t).forEach(function (k) { if (!d.t[k].del) ks[d.t[k].h] = 1; });
    Object.keys(ks).forEach(function (k) { var s = k.split('/')[1], h = own(d.h, k), x = own(by, s); if (s.charAt(0) === '~' || !x || !x[2] || (h && (h.del || h.c))) return; if (!h) h = d.h[k] = { u: 1 }; h.c = x[2]; ch++; });
    if (ch && bytes(pack(d)) <= MAXB) save(d);
  }
  var set = function (s, f) { return put([['i', s, f]]); };
  // ตัวเดียวกัน: เวลาแก้ล่าสุดชนะ เวลาเท่ากันเลือกแบบที่ข้อมูลมากกว่า (แท็บรุ่นเก่าตัดช่องที่ไม่รู้จักทิ้ง) และทุกเครื่องได้คำตอบเดียวกัน
  var more = function (a, b) { a = JSON.stringify(a); b = JSON.stringify(b); return a.length > b.length || (a.length === b.length && a > b); };
  function merge(a, b) {
    var r = {}; [a, b].forEach(function (o) { Object.keys(o).forEach(function (k) { var x = r[k], y = o[k]; if (!x || y.u > x.u || (y.u === x.u && more(y, x))) r[k] = y; }); });
    return r;
  }
  var flat = function (d) { return JSON.stringify(MAPS.map(function (m) { var i = d[m]; return Object.keys(i).sort().map(function (k) { return [k, i[k]]; }); })); };
  // ชุดที่ใช้อยู่ทั้งหมด + ชุดเริ่มต้น
  function lists() { var i = load().i, r = PRE.slice(); Object.keys(i).forEach(function (k) { (i[k].l || []).forEach(function (x) { if (r.indexOf(x) < 0) r.push(x); }); }); return r; }

  // ── เข้ารหัสและซิงก์ (GM.sync เรียก) ──
  function tag(code, rev) { var h = 2166136261, s = code + ':' + rev; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + ':' + rev; }
  function key(code) {
    var T = new TextEncoder(); return C.subtle.importKey('raw', T.encode(code), 'HKDF', false, ['deriveKey']).then(function (k) {
      return C.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: T.encode('gaohoon'), info: T.encode('my-extras-v1') }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function seal(code) {
    var d = load(), iv = C.getRandomValues(new Uint8Array(12));
    return key(code).then(function (k) { return C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(pack(d))); }).then(function (b) {
      var s = '', put = function (a) { for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); }; put(iv); put(new Uint8Array(b)); return { x: btoa(s), c: d.c };
    });
  }
  function open(code, x) {
    return key(code).then(function (k) { var s = atob(x), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return C.subtle.decrypt({ name: 'AES-GCM', iv: a.subarray(0, 12) }, k, a.subarray(12)); })
      .then(function (b) { return clean(JSON.parse(new TextDecoder().decode(b))); });
  }
  if (C) GM.x = {
    stale: function (code, rev) { return load().xv !== tag(code, rev); },
    dirty: function () { var d = load(); return d.c !== d.sc; },
    // รวมของสองเครื่องแล้วเกินที่เซิร์ฟเวอร์รับ → ไม่ส่งส่วนเสริม แต่รายชื่อหุ้นยังซิงก์ต่อ
    big: function () { return bytes(pack(load())) > 71900; },
    seal: seal,
    // ได้ของจากเซิร์ฟเวอร์ → รวม · คืน false = อ่านหรือเก็บไม่ได้ (ห้ามเขียนทับของบนเซิร์ฟเวอร์)
    got: function (code, rev, x) {
      return (x ? open(code, x) : Promise.resolve(clean())).then(function (o) {
        var d = load(); MAPS.forEach(function (m) { d[m] = merge(d[m], o[m]); }); tidy(d); d.xv = tag(code, rev); if (flat(d) === flat(o)) d.sc = d.c; else if (d.c === d.sc) d.c++; return save(d);
      }).catch(function () { return false; });
    },
    sent: function (code, rev, c) { var d = load(); d.xv = tag(code, rev); if (c != null) d.sc = c; return Promise.resolve(save(d)); }
  };

  // ── ไฟล์สำรอง ──
  function backup() { var d = load(), f = { app: 'gaohoon', v: 1, at: new Date().toISOString(), s: GM.get().s }; MAPS.forEach(function (m) { var o = f[m] = {}; Object.keys(d[m]).forEach(function (k) { if (!d[m][k].del) o[k] = d[m][k]; }); }); return JSON.stringify(f, null, 1); }
  // รวมไฟล์กับของในเครื่อง ไม่ลบอะไร · ตัวที่เคยลบไปแล้วแต่อยู่ในไฟล์ = เอากลับมา · คืน { st, n }
  function restore(text) {
    var f; try { f = JSON.parse(text); } catch (e) {} if (!f || f.app !== 'gaohoon' || !Array.isArray(f.s)) return { st: 'badfile' };
    var g = GM.get(), had = g.s.length; f.s.forEach(function (x) { if (typeof x === 'string' && SYM.test(x) && g.s.indexOf(x) < 0) g.s.push(x); });
    if (g.s.length > 200) return { st: 'full' };
    var d = load(), o = clean(f), ch = 0, side = 0; MAPS.forEach(function (w) { Object.keys(o[w]).forEach(function (k) { var m = own(d[w], k), e = o[w][k], h = w === 't' && own(d.h, e.h); if (e.del || (m && !m.del && m.u >= e.u)) return; if (m && m.del) e.u = Math.max(Date.now(), m.u + 1); if (h && h.del && e.u <= h.u) e.u = h.u + 1; d[w][k] = e; if (NEW.indexOf(w) >= 0) side = 1; else if (w !== 'p') ch++; }); }); tidy(d);
    if (ch || side) { d.c++; if (bytes(pack(d)) > MAXB) return { st: 'xfull' }; if (!save(d)) return { st: 'blocked' }; }
    try { localStorage.setItem(GM.KEY, JSON.stringify(g)); } catch (e) { return { st: 'blocked' }; }
    return { st: 'ok', n: g.s.length - had, x: ch };
  }

  // ── เทียบกับราคา: x = แถวของ /data/my.json [ชื่อย่อ, ชื่อ, ตลาด, ราคา, เปลี่ยน%, มูลค่า, MOS, ...] ──
  function hits(e, px, mos) { var r = []; if (!e || px == null) return r; if (e.lo && px <= e.lo) r.push('lo'); if (e.hi && px >= e.hi) r.push('hi'); if (e.m && mos != null && mos >= e.m) r.push('m'); return r; }
  // ตั้งแต่ครั้งก่อน: เปิดห่างกันเกิน 4 ชั่วโมง หรือรอบนี้นานเกิน 20 ชั่วโมง = เริ่มรอบใหม่ · เปิดซ้ำในรอบเดียวกันสรุปเดิมยังอยู่
  function since(by, now) {
    var t = now || Date.now(), v = read(SK), cur = {}, H = 36e5, s = GM.get().s;
    s.forEach(function (k) { var x = by[k]; if (x && x[3] != null) cur[k] = [x[3], x[5], x[6]]; });
    var old = v.cur && typeof v.cur.d === 'object' && v.cur.d ? v.cur : null;
    var start = old && t - old.last <= 4 * H && t - old.at <= 20 * H ? old.at : t, prev = !old ? null : start === t ? { at: old.last, d: old.d } : v.prev || null;
    try { localStorage.setItem(SK, JSON.stringify({ v: 1, prev: prev, cur: { at: start, last: t, d: cur } })); } catch (e) {}
    if (!prev || !(prev.at > 0) || !prev.d) return null;
    var X = load().i, rows = [];
    Object.keys(cur).forEach(function (k) {
      var a = prev.d[k], b = cur[k]; if (!Array.isArray(a) || !num(a[0], 1e12)) return;
      var pct = (b[0] / a[0] - 1) * 100, was = hits(X[k], a[0], a[2]);
      rows.push({ s: k, pct: pct, odd: pct > 100 || pct < -50, fv: num(a[1], 1e12) && b[1] && Math.abs(b[1] / a[1] - 1) > 0.0005 ? [a[1], b[1]] : null, hit: hits(X[k], b[0], b[2]).filter(function (h) { return was.indexOf(h) < 0; }) });
    });
    return { at: prev.at, rows: rows };
  }

  // ── หน้าต่างแก้ไข ──
  var CSS = '.gx{box-sizing:border-box;width:min(520px,calc(100vw - 24px));max-height:calc(100dvh - 24px);margin:auto;padding:0;border:0;border-radius:20px;background:#fff;color:#13243a;font-family:inherit;font-size:15px;line-height:1.6;text-align:left;box-shadow:0 20px 60px rgba(16,37,69,.35);overflow:auto}.gx::backdrop{background:rgba(16,37,69,.5)}.gx *{box-sizing:border-box}' +
    '.gx form{padding:20px 22px;margin:0}.gx h2{margin:0;padding:0;border:0;background:none;font-size:20px;line-height:1.4;font-weight:700;color:#13243a}.gx p{margin:2px 0 0;font-size:14px;color:#4b5a70}.gx fieldset{margin:16px 0 0;padding:0;border:0;min-width:0}.gx legend,.gx .gt{padding:0;font-size:15px;font-weight:700;color:#13243a}' +
    '.gx .g3{display:grid;align-items:end;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:6px}.gx .g2{grid-template-columns:repeat(2,minmax(0,1fr))}.gx .g3 label{font-size:13.5px;color:#4b5a70}.gx .g1{grid-template-columns:minmax(0,1fr)}.gx [hidden]{display:none!important}.gx i{font-style:normal}.gx input[type=text],.gx input[type=date],.gx select,.gx textarea{display:block;width:100%;min-height:44px;margin:2px 0 0;padding:8px 12px;border:1px solid #8a94a3;border-radius:12px;background:#fff;font:inherit;font-size:16px;color:#13243a}.gx input[type=text],.gx input[type=date],.gx select{height:46px}.gx textarea{min-height:88px;resize:vertical}' +
    '.gx .gc{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.gx .gc label{position:relative}.gx .gc input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.gx .gc span{display:flex;align-items:center;min-height:44px;padding:6px 16px;border-radius:99px;box-shadow:inset 0 0 0 1px #c3ccd9;font-size:14.5px;font-weight:600;overflow-wrap:anywhere}.gx .gc input:checked+span{background:#1557b0;color:#fff;box-shadow:none}.gx .gc input:focus-visible+span,.gx button:focus-visible{outline:3px solid #1557b0;outline-offset:2px}' +
    '.gx .gn{display:flex;gap:8px;margin-top:8px}.gx .gn input{flex:1;margin:0!important;min-width:0}.gx button{min-height:44px;padding:8px 18px;border:0;border-radius:99px;background:#eef3fb;font:inherit;font-weight:600;color:#1557b0;cursor:pointer}.gx .gb{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.gx .gb .go{background:#1557b0;color:#fff}.gx .gb .gd{margin-left:auto;background:none;color:#b3261e}.gx .ge{min-height:0;color:#b3261e;font-weight:600}.gx .ge:empty,.gx .gq:empty{display:none}.gx .gs{display:flex;align-items:center;gap:12px;min-height:44px;margin-top:12px;padding:10px 14px;border-radius:14px;background:#f1f5fc;cursor:pointer}.gx .gs b,.gx .gs small{display:block}.gx .gs b{font-size:15px}.gx .gs small{font-size:13.5px;color:#4b5a70}.gx .gs input{appearance:none;-webkit-appearance:none;flex:none;position:relative;width:48px;height:28px;margin:0;border-radius:99px;background:#8a94a3;cursor:pointer}.gx .gs input::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .15s}.gx .gs input:checked{background:#1557b0}.gx .gs input:checked::after{transform:translateX(20px)}.gx .gs input:focus-visible{outline:3px solid #1557b0;outline-offset:2px}.gx button:disabled{opacity:.6;cursor:default}';
  // เปิดหน้าต่าง: คืน { g, f: ฟอร์ม, bad(ข้อความ), shut(), done(สถานะ, cb) } · ปุ่ม data-g=no และกดนอกกล่อง = ปิด
  // กดนอกกล่องหรือ Esc ตอนกรอกค้างอยู่ = ถามก่อน · ลากจากในช่องไปปล่อยข้างนอก = ไม่ปิด · w.kept = เก็บลงเครื่องแล้ว
  var dirty = function (f) { return [].some.call(f.elements, function (e) { return /^(radio|checkbox)$/.test(e.type) ? e.checked !== e.defaultChecked : e.options ? [].some.call(e.options, function (o, i) { return o.selected !== ([].some.call(e.options, function (x) { return x.defaultSelected; }) ? o.defaultSelected : i === 0); }) : e.defaultValue != null && e.value !== e.defaultValue; }); };
  var MS = { xfull: 'ข้อมูลรวมกันเกินที่เก็บได้ ลบโน้ตหรือรายการซื้อขายเก่าบางส่วนก่อน', blocked: 'เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล ลองปิดโหมดส่วนตัว', full: 'เก็บหุ้นได้ไม่เกิน 200 ตัว ลบบางตัวก่อน' };
  function box(title, inner) {
    if (!document.getElementById('gxcss')) { var c = document.createElement('style'); c.id = 'gxcss'; c.textContent = CSS; document.head.appendChild(c); }
    var g = document.createElement('dialog'), w = { g: g }, o = document.activeElement, sig = function (x) { return [].map.call(x.attributes, function (a) { return /^data-/.test(a.name) ? a.name + '=' + a.value : ''; }).join(''); }; g.className = 'gx'; g.setAttribute('aria-labelledby', 'gxh');
    g.innerHTML = '<form novalidate><h2 id="gxh">' + esc(title) + '</h2>' + inner + '</form>'; document.body.appendChild(g);
    w.f = g.querySelector('form'); w.bad = function (t) { g.querySelector('.ge').textContent = t; }; w.shut = function () { if (g.close && g.open) g.close(); else g.remove(); };
    w.done = function (r, cb) { if (r !== 'ok') return w.bad(MS[r] || MS.blocked); w.shut(); if (cb) cb(r); };
    var from, sure = function () { return w.kept || !dirty(w.f) || window.confirm('ยังไม่ได้บันทึก ปิดหน้าต่างนี้ใช่ไหม'); };
    w.f.addEventListener('input', function () { w.kept = 0; }); g.addEventListener('pointerdown', function (ev) { from = ev.target; });
    g.addEventListener('click', function (ev) { var t = ev.target; if (t === g ? from === g && sure() : t.getAttribute && t.getAttribute('data-g') === 'no') w.shut(); });
    g.addEventListener('cancel', function (ev) { if (ev.target === g && !sure()) ev.preventDefault(); });
    // ปุ่มที่เปิดหน้าต่างถูกวาดใหม่ระหว่างเปิดอยู่ = กลับไปที่ปุ่มตัวใหม่แทน
    g.addEventListener('close', function () { g.remove(); var n = document.activeElement; if ((n && n !== document.body) || !o || document.contains(o) || !sig(o)) return; var t = [].filter.call(document.querySelectorAll(o.tagName), function (x) { return sig(x) === sig(o); })[0]; if (t) t.focus({ preventScroll: true }); }); if (g.showModal) g.showModal(); else g.setAttribute('open', '');
    return w;
  }
  // info = { name, mk, px, date } · cb(สถานะ) เรียกเมื่อบันทึกหรือล้าง
  function edit(s, info, cb) {
    var e = get(s) || {}, unit = info.mk === 'TH' ? '฿' : '$', sign = info.mk === 'TH' ? '฿' : '$', v = function (x) { return x == null ? '' : x; };
    var chip = function (x, on) { return '<label><input type="checkbox" name="l" value="' + esc(x) + '"' + (on ? ' checked' : '') + '><span>' + esc(x) + '</span></label>'; };
    var N = window.GMPush ? GMPush(GM, API) : null;
    var w = box(s + ' ราคาที่รอและโน้ต', '<p>' + (info.px != null ? 'ราคาปิดล่าสุด ' + sign + info.px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'ไม่มีข้อมูลราคาล่าสุด') + '</p>' +
      '<fieldset><legend>อยู่ในชุดไหน</legend><div class="gc">' + lists().map(function (x) { return chip(x, (e.l || []).indexOf(x) >= 0); }).join('') + '</div><div class="gn"><input type="text" name="nl" maxlength="' + LNAME + '" placeholder="ตั้งชื่อชุดเอง" aria-label="ตั้งชื่อชุดเอง" autocomplete="off"><button type="button" data-g="add">เพิ่มชุด</button></div></fieldset>' +
      '<fieldset><legend>ขึ้นป้ายเมื่อ</legend><div class="g3"><label>ราคาลงถึง (' + unit + ')<input type="text" inputmode="decimal" name="lo" autocomplete="off" value="' + v(e.lo) + '"></label><label>ราคาขึ้นถึง (' + unit + ')<input type="text" inputmode="decimal" name="hi" autocomplete="off" value="' + v(e.hi) + '"></label><label>MOS ตั้งแต่ (%)<input type="text" inputmode="decimal" name="m" autocomplete="off" value="' + v(e.m) + '"></label></div><p>เทียบกับราคาปิด ป้ายจะขึ้นในหน้าหุ้นของฉันเมื่อคุณเปิดเว็บ</p>' +
      '<label class="gs"><input type="checkbox" role="switch" name="al"' + (N && N.on(s) ? ' checked' : '') + '><span><b>แจ้งเตือนมาที่เครื่องนี้</b><small>ส่งตอนเช้าเมื่อราคาปิดถึงที่ตั้งไว้ ไม่รวม MOS</small></span></label><p class="gq" role="status"></p></fieldset>' +
      '<fieldset><label class="gt" for="gxn">โน้ต</label><textarea id="gxn" name="n" maxlength="' + NOTE + '" placeholder="เช่น ทำไมถึงสนใจหุ้นตัวนี้ รออะไรอยู่">' + esc(e.n || '') + '</textarea></fieldset><p class="ge" role="alert"></p>' +
      '<div class="gb"><button type="submit" class="go">บันทึก</button><button type="button" data-g="no">ยกเลิก</button>' + (get(s) ? '<button type="button" class="gd" data-g="del">ล้างทั้งหมด</button>' : '') + '</div>');
    var g = w.g, f = w.f, bad = w.bad, al = f.elements.al, tip = function (t) { g.querySelector('.gq').textContent = t; };
    // ราคาเก็บลงเครื่องแล้ว ค่อยบอกเซิร์ฟเวอร์ · เปิดแจ้งเตือนไม่ได้ = หน้าต่างยังอยู่พร้อมเหตุผล
    var done = function (r, on) {
      if (r !== 'ok' || !N || (!on && !N.on(s))) return w.done(r, cb); var go = f.querySelector('.go'); go.disabled = true; bad(''); tip('กำลังบันทึกการแจ้งเตือน');
      N.set(s, on, function (x) { if (x === 'ok') return w.done(r, cb); go.disabled = false; w.kept = 1; al.checked = N.on(s); tip(''); bad('บันทึกราคาแล้ว แต่' + (on ? 'เปิด' : 'ปิด') + 'แจ้งเตือนไม่สำเร็จ ' + (N.MSG[x] || N.MSG.net)); if (cb) cb(r); });
    };
    if (!N) al.parentNode.hidden = true;
    al.addEventListener('change', function () { tip(''); if (al.checked) N.ask(function (x) { if (x !== 'ok') { al.checked = false; tip(N.MSG[x] || N.MSG.no); } }); });
    function addList() { var i = f.elements.nl, x = txt(i.value, LNAME), box = g.querySelector('.gc'); if (!x) return; var all = [].slice.call(box.querySelectorAll('input')), same = all.filter(function (b) { return b.value === x; })[0]; if (same) same.checked = true; else { if (all.length >= LISTS) return bad('มีชุดได้ไม่เกิน ' + LISTS + ' ชุด'); box.insertAdjacentHTML('beforeend', chip(x)); box.lastChild.firstChild.checked = true; } i.value = ''; bad(''); return true; }
    g.addEventListener('click', function (ev) { var k = ev.target.getAttribute && ev.target.getAttribute('data-g'); if (k === 'add') { addList(); f.elements.nl.focus(); } if (k === 'del' && window.confirm('ล้างราคาที่รอ โน้ต และชุดของ ' + s + ' ใช่ไหม หุ้นยังอยู่ในรายการ')) done(set(s, null), false); });
    f.elements.nl.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addList(); } });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); if (f.elements.nl.value.trim() && !addList()) return;
      var o = {}, wrong = ''; [['lo', 1e9, 'ราคาลงถึง'], ['hi', 1e9, 'ราคาขึ้นถึง'], ['m', 100, 'MOS']].forEach(function (k) { var t = f.elements[k[0]].value.replace(/[,\s฿$%]/g, ''); if (!t) return; var n = num(/^\d*\.?\d+$|^\d+\.$/.test(t) ? +t : NaN, k[1]); if (n) o[k[0]] = n; else if (!wrong) { wrong = k[2]; f.elements[k[0]].focus(); } });
      if (wrong) return bad('ช่อง ' + wrong + ' ต้องเป็นตัวเลขมากกว่า 0' + (wrong === 'MOS' ? ' และไม่ถึง 100' : ''));
      if (o.lo && o.hi && o.lo >= o.hi) return bad('ราคาลงถึงต้องต่ำกว่าราคาขึ้นถึง');
      if (al.checked && !o.lo && !o.hi) { f.elements.lo.focus(); return bad('ใส่ราคาลงถึงหรือขึ้นถึงก่อน จึงจะแจ้งเตือนได้'); }
      o.l = [].map.call(f.querySelectorAll('.gc input:checked'), function (b) { return b.value; }); o.n = f.elements.n.value;
      if (txt(o.n, NOTE) === (e.n || '')) { o.np = e.np; o.nd = e.nd; } else { o.np = info.px; o.nd = info.date; }
      var on = GM.has(s) ? 'ok' : GM.set(s, true); done(on === 'ok' ? set(s, o) : on, al.checked);
    });
    return g;
  }
  // ── แผนที่เก็บจากเครื่องมือการเงิน ──
  function plans() { var w = load().w; return Object.keys(w).filter(function (k) { return !w[k].del; }).map(function (k) { var e = w[k]; return { id: k, u: e.u, t: e.t, n: e.n, q: e.q, r: e.r || '', d: e.d || '' }; }).sort(function (a, b) { return b.u - a.u; }); }
  // x = { t, n: ชื่อเริ่มต้น, q, r } แผนใหม่ หรือ { id } เปลี่ยนชื่อ · ชื่อซ้ำในเครื่องมือเดียวกัน = ถามก่อนทับ
  function plan(x, cb) {
    var me = x.id && plans().filter(function (p) { return p.id === x.id; })[0], sure = ''; if (x.id && !me) return;
    var w = box(me ? 'เปลี่ยนชื่อแผน' : 'เก็บแผนนี้', (me || !x.r ? '' : '<p>' + esc(x.r) + '</p>') + '<fieldset><div class="g3 g1"><label>ชื่อแผน<input type="text" name="n" maxlength="40" autocomplete="off" value="' + esc((me || x).n) + '"></label></div><p>เก็บในเครื่องนี้ เปิดดูได้ที่หน้าหุ้นของฉัน ถ้าซิงก์ด้วย Passkey หรือรหัส sync จะเห็นในเครื่องอื่นของคุณด้วย</p></fieldset><p class="ge" role="alert"></p><div class="gb"><button type="submit" class="go">บันทึก</button><button type="button" data-g="no">ยกเลิก</button></div>');
    w.f.elements.n.select();
    w.f.addEventListener('submit', function (ev) {
      ev.preventDefault(); var n = txt(w.f.elements.n.value, 40), all = plans(), t = (me || x).t, old = all.filter(function (p) { return p.t === t && p.n === n && p.id !== x.id; })[0], a = new Date();
      if (!n) return w.bad('ใส่ชื่อแผนก่อน'); if (!me && x.q.length > PQ) return w.bad('แผนนี้มีข้อมูลยาวเกินที่เก็บได้ ลองลดจำนวนรายการ');
      if (old && me) return w.bad('มีแผนชื่อนี้แล้ว'); if (old && sure !== n) { sure = n; return w.bad('มีแผนชื่อนี้แล้ว กดบันทึกอีกครั้งเพื่อทับของเดิม หรือเปลี่ยนชื่อ'); }
      if (!me && !old && all.length >= PLANS) return w.bad('เก็บได้ไม่เกิน ' + PLANS + ' แผน ลบบางแผนในหน้าหุ้นของฉันก่อน');
      var id = me ? me.id : old ? old.id : Math.random().toString(36).slice(2, 8) + (a.getTime() % 1e6).toString(36), d = a.getFullYear() + '-' + ('0' + (a.getMonth() + 1)).slice(-2) + '-' + ('0' + a.getDate()).slice(-2);
      w.done(put([['w', id, me ? { t: me.t, n: n, q: me.q, r: me.r, d: me.d } : { t: t, n: n, q: x.q, r: x.r, d: d }]]), cb);
    });
    return w.g;
  }
  var API = { KEY: XK, plans: plans, plan: plan, get: get, set: set, load: load, merge: merge, lists: lists, put: put, coin: coin, tidy: tidy, box: box, num: num, nn: nn, txt: txt, esc: esc, hits: hits, since: since, backup: backup, restore: restore, edit: edit, ok: !!C };
  return API;
};
