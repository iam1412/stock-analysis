// my-plus.js — ส่วนเสริมของหุ้นของฉัน: จำนวนหุ้นและต้นทุน (พอร์ต) ราคาที่รอ MOS ที่ต้องการ โน้ต ชุดรายการ ไฟล์สำรอง และสรุปตั้งแต่ครั้งก่อน
// โหลดใน /all/my และในหน้ารายงานเมื่อกดปุ่มเท่านั้น · ใช้คู่กับ _template/my.js (GM) · ES5 ล้วน ไม่มี dependency
// ที่เก็บ: localStorage "my:x1" = { v, c: เลขนับการแก้, sc: เลขที่ส่งแล้ว, xv: ลายนิ้วมือของรหัส+รุ่นที่รวมแล้ว, i: { ชื่อย่อ: รายการ } }
//   รายการ = { u: เวลาแก้, lo, hi, m: MOS, q: จำนวนหุ้น, ac: ต้นทุนเฉลี่ยต่อหุ้น, n: โน้ต, np/nd: ราคาและวันที่จด, l: [ชุด] } หรือ { u, del: 1 } · สองเครื่องแก้ตัวเดียวกัน = ใช้อันที่แก้ล่าสุด
// ขึ้นเซิร์ฟเวอร์เป็นก้อนที่เข้ารหัสด้วยรหัส sync ในเบราว์เซอร์นี้ (AES-GCM) ที่เก็บข้อมูลมีแค่ก้อนนั้น (Worker ได้รับรหัสในทุกคำขอ จึงไม่ใช่การเข้ารหัสแบบที่เซิร์ฟเวอร์เปิดไม่ได้เลย)
var GMPlus = function (GM) {
  var XK = 'my:x1', SK = 'my:seen1', SYM = /^[A-Z0-9.\-]{1,10}$/, NOTE = 300, LNAME = 20, LISTS = 10, MAXB = 45000, KEEP = 180 * 864e5, PRE = ['รอซื้อ', 'ถืออยู่', 'หุ้นปันผล'];
  var C = window.crypto && window.crypto.subtle && window.TextEncoder ? window.crypto : null;
  var num = function (v, top) { return typeof v === 'number' && isFinite(v) && v > 0 && v < top ? v : null; };
  var txt = function (v, n) { return typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, n).trim() : ''; };
  var read = function (k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function entry(r) {
    if (!r || typeof r !== 'object') return null;
    var e = { u: r.u > 0 && r.u < 1e14 ? Math.floor(r.u) : 1 };
    if (r.del) { e.del = 1; return e; }
    var lo = num(r.lo, 1e9), hi = num(r.hi, 1e9), m = num(r.m, 100), q = num(r.q, 1e12), ac = num(r.ac, 1e9), n = txt(r.n, NOTE), l = [];
    if (Array.isArray(r.l)) r.l.forEach(function (x) { x = txt(x, LNAME); if (x && l.indexOf(x) < 0 && l.length < LISTS) l.push(x); });
    if (lo) e.lo = lo; if (hi) e.hi = hi; if (m) e.m = m; if (q) { e.q = q; if (ac) e.ac = ac; } if (l.length) e.l = l;
    if (n) { e.n = n; if (num(r.np, 1e9)) e.np = r.np; if (/^\d{4}-\d\d-\d\d$/.test(r.nd)) e.nd = r.nd; }
    return lo || hi || m || q || n || l.length ? e : { u: e.u, del: 1 };
  }
  function items(o) {
    var r = {}; if (o && typeof o === 'object') Object.keys(o).slice(0, 600).forEach(function (k) { var e = SYM.test(k) && entry(o[k]); if (e && !(e.del && Date.now() - e.u > KEEP)) r[k] = e; });
    return r;
  }
  function load() { var d = read(XK); return { v: 1, c: d.c | 0, sc: d.sc | 0, xv: d.xv || '', i: items(d.i) }; }
  function save(d) { try { localStorage.setItem(XK, JSON.stringify(d)); return true; } catch (e) { return false; } }
  var pack = function (i) { return JSON.stringify({ v: 1, i: i }); };
  var bytes = function (s) { return unescape(encodeURIComponent(s.replace(/[\ud800-\udfff]/g, '??'))).length; };
  var get = function (s) { var e = load().i[s]; return e && !e.del ? e : null; };
  // f = ค่าใหม่ทั้งชุด หรือ null = ลบ · คืน 'ok' | 'xfull' | 'blocked'
  function set(s, f) {
    var d = load(), o = d.i[s], e = entry(f || { del: 1 }), was = bytes(pack(d.i)), now; if (!SYM.test(s) || !e) return 'ok';
    e.u = Math.max(Date.now(), o ? o.u + 1 : 0); if (e.del && !o) return 'ok';
    d.i[s] = e; d.c++; now = bytes(pack(d.i)); if (!e.del && now > MAXB && now >= was) return 'xfull'; // เกินอยู่แล้วยังย่อโน้ตให้สั้นลงได้
    return save(d) ? 'ok' : 'blocked';
  }
  // ตัวเดียวกัน: เวลาแก้ล่าสุดชนะ เวลาเท่ากันเลือกแบบที่ข้อมูลมากกว่า (แท็บรุ่นเก่าตัดช่องที่ไม่รู้จักทิ้ง) และทุกเครื่องได้คำตอบเดียวกัน
  var more = function (a, b) { a = JSON.stringify(a); b = JSON.stringify(b); return a.length > b.length || (a.length === b.length && a > b); };
  function merge(a, b) {
    var r = {}; [a, b].forEach(function (o) { Object.keys(o).forEach(function (k) { var x = r[k], y = o[k]; if (!x || y.u > x.u || (y.u === x.u && more(y, x))) r[k] = y; }); });
    return r;
  }
  var flat = function (i) { return JSON.stringify(Object.keys(i).sort().map(function (k) { return [k, i[k]]; })); };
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
    return key(code).then(function (k) { return C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(pack(d.i))); }).then(function (b) {
      var s = '', put = function (a) { for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); }; put(iv); put(new Uint8Array(b)); return { x: btoa(s), c: d.c };
    });
  }
  function open(code, x) {
    return key(code).then(function (k) { var s = atob(x), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return C.subtle.decrypt({ name: 'AES-GCM', iv: a.subarray(0, 12) }, k, a.subarray(12)); })
      .then(function (b) { return items(JSON.parse(new TextDecoder().decode(b)).i); });
  }
  if (C) GM.x = {
    stale: function (code, rev) { return load().xv !== tag(code, rev); },
    dirty: function () { var d = load(); return d.c !== d.sc; },
    // รวมของสองเครื่องแล้วเกินที่เซิร์ฟเวอร์รับ → ไม่ส่งส่วนเสริม แต่รายชื่อหุ้นยังซิงก์ต่อ
    big: function () { return bytes(pack(load().i)) > 47900; },
    seal: seal,
    // ได้ของจากเซิร์ฟเวอร์ → รวม · คืน false = อ่านหรือเก็บไม่ได้ (ห้ามเขียนทับของบนเซิร์ฟเวอร์)
    got: function (code, rev, x) {
      return (x ? open(code, x) : Promise.resolve({})).then(function (o) {
        var d = load(); d.i = merge(d.i, o); d.xv = tag(code, rev); if (flat(d.i) === flat(o)) d.sc = d.c; else if (d.c === d.sc) d.c++; return save(d);
      }).catch(function () { return false; });
    },
    sent: function (code, rev, c) { var d = load(); d.xv = tag(code, rev); if (c != null) d.sc = c; return Promise.resolve(save(d)); }
  };

  // ── ไฟล์สำรอง ──
  function backup() { var i = load().i, o = {}; Object.keys(i).forEach(function (k) { if (!i[k].del) o[k] = i[k]; }); return JSON.stringify({ app: 'gaohoon', v: 1, at: new Date().toISOString(), s: GM.get().s, i: o }, null, 1); }
  // รวมไฟล์กับของในเครื่อง ไม่ลบอะไร · ตัวที่เคยลบไปแล้วแต่อยู่ในไฟล์ = เอากลับมา · คืน { st, n }
  function restore(text) {
    var f; try { f = JSON.parse(text); } catch (e) {} if (!f || f.app !== 'gaohoon' || !Array.isArray(f.s)) return { st: 'badfile' };
    var g = GM.get(), had = g.s.length; f.s.forEach(function (x) { if (typeof x === 'string' && SYM.test(x) && g.s.indexOf(x) < 0) g.s.push(x); });
    if (g.s.length > 200) return { st: 'full' };
    var d = load(), o = items(f.i), ch = 0; Object.keys(o).forEach(function (k) { var m = d.i[k], e = o[k]; if (e.del || (m && !m.del && m.u >= e.u)) return; if (m && m.del) e.u = Math.max(Date.now(), m.u + 1); d.i[k] = e; ch++; });
    if (ch) { d.c++; if (bytes(pack(d.i)) > MAXB) return { st: 'xfull' }; if (!save(d)) return { st: 'blocked' }; }
    try { localStorage.setItem(GM.KEY, JSON.stringify(g)); } catch (e) { return { st: 'blocked' }; }
    return { st: 'ok', n: g.s.length - had, x: ch };
  }

  // ── เทียบกับราคา: x = แถวของ /data/my.json [ชื่อย่อ, ชื่อ, ตลาด, ราคา, เปลี่ยน%, มูลค่า, MOS, ...] ──
  function hits(e, px, mos) { var r = []; if (!e || px == null) return r; if (e.lo && px <= e.lo) r.push('lo'); if (e.hi && px >= e.hi) r.push('hi'); if (e.m && mos != null && mos >= e.m) r.push('m'); return r; }
  // ── พอร์ต: หุ้นในรายการที่ใส่จำนวนไว้ · g = { c: [ชื่อกลุ่ม], g: { ชื่อย่อ: ลำดับกลุ่ม } } · fx = บาทต่อ 1 ดอลลาร์ ──
  // คืน { ps: [พอร์ต], miss: [ตัวที่ไม่มีราคา], mixed } · มีสองตลาดและรู้ค่าเงิน = รวมเป็นบาท ไม่รู้ = แยกสองพอร์ต ไม่เดา
  function port(by, g, fx) {
    var X = load().i, miss = [], rs = [], mk = {};
    GM.get().s.forEach(function (s) { var e = X[s], x = by[s]; if (!e || e.del || !e.q) return; if (!x || !num(x[3], 1e12)) { miss.push(s); return; } mk[x[2]] = 1; rs.push({ s: s, e: e, x: x }); });
    var mixed = !!(mk.TH && mk.US), one = function (rows, cur, rate) {
      var p = { cur: cur, n: rows.length, v: 0, cost: 0, pl: null, plp: null, div: 0, nodiv: [], nocost: [], rows: [], cats: [] }, held = 0, cs = {};
      rows.forEach(function (r) {
        var k = r.x[2] === cur ? 1 : rate, v = r.e.q * r.x[3] * k, c = g && g.g ? g.c[g.g[r.s]] : null; p.v += v; p.rows.push({ s: r.s, v: v });
        if (r.e.ac) { held += v; p.cost += r.e.q * r.e.ac * k; } else p.nocost.push(r.s);
        if (r.x[8] == null) p.nodiv.push(r.s); else p.div += v * r.x[8] / 100;
        c = c || 'ไม่มีข้อมูลกลุ่ม'; cs[c] = (cs[c] || 0) + v;
      });
      if (p.cost > 0) { p.pl = held - p.cost; p.plp = (held / p.cost - 1) * 100; }
      p.cats = Object.keys(cs).map(function (c) { return { s: c, v: cs[c] }; });
      [p.rows, p.cats].forEach(function (a) { a.sort(function (m, n) { return n.v - m.v || (m.s < n.s ? -1 : 1); }); a.forEach(function (o) { o.w = o.v / p.v * 100; }); });
      return p;
    }, of = function (m) { return one(rs.filter(function (r) { return r.x[2] === m; }), m, 1); };
    return { mixed: mixed, miss: miss, ps: !rs.length ? [] : !mixed ? [of(mk.TH ? 'TH' : 'US')] : num(fx, 1e4) ? [one(rs, 'TH', fx)] : [of('TH'), of('US')] };
  }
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
    '.gx .g3{display:grid;align-items:end;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:6px}.gx .g2{grid-template-columns:repeat(2,minmax(0,1fr))}.gx .g3 label{font-size:13.5px;color:#4b5a70}.gx input[type=text],.gx textarea{display:block;width:100%;min-height:44px;margin:2px 0 0;padding:8px 12px;border:1px solid #8a94a3;border-radius:12px;background:#fff;font:inherit;font-size:16px;color:#13243a}.gx textarea{min-height:88px;resize:vertical}' +
    '.gx .gc{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.gx .gc label{position:relative}.gx .gc input[type=checkbox]{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}.gx .gc span{display:flex;align-items:center;min-height:44px;padding:6px 16px;border-radius:99px;box-shadow:inset 0 0 0 1px #c3ccd9;font-size:14.5px;font-weight:600;overflow-wrap:anywhere}.gx .gc input:checked+span{background:#1557b0;color:#fff;box-shadow:none}.gx .gc input:focus-visible+span,.gx button:focus-visible{outline:3px solid #1557b0;outline-offset:2px}' +
    '.gx .gn{display:flex;gap:8px;margin-top:8px}.gx .gn input{flex:1;margin:0!important;min-width:0}.gx button{min-height:44px;padding:8px 18px;border:0;border-radius:99px;background:#eef3fb;font:inherit;font-weight:600;color:#1557b0;cursor:pointer}.gx .gb{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.gx .gb .go{background:#1557b0;color:#fff}.gx .gb .gd{margin-left:auto;background:none;color:#b3261e}.gx .ge{min-height:0;color:#b3261e;font-weight:600}.gx .ge:empty{display:none}';
  // info = { name, mk, px, date } · cb(สถานะ) เรียกเมื่อบันทึกหรือล้าง
  function edit(s, info, cb) {
    if (!document.getElementById('gxcss')) { var c = document.createElement('style'); c.id = 'gxcss'; c.textContent = CSS; document.head.appendChild(c); }
    var e = get(s) || {}, unit = info.mk === 'TH' ? '฿' : '$', sign = info.mk === 'TH' ? '฿' : '$', g = document.createElement('dialog'), v = function (x) { return x == null ? '' : x; };
    var chip = function (x, on) { return '<label><input type="checkbox" name="l" value="' + esc(x) + '"' + (on ? ' checked' : '') + '><span>' + esc(x) + '</span></label>'; };
    g.className = 'gx'; g.setAttribute('aria-labelledby', 'gxh');
    g.innerHTML = '<form novalidate><h2 id="gxh">' + esc(s) + ' จำนวนหุ้น ราคาที่รอ และโน้ต</h2><p>' + (info.px != null ? 'ราคาปิดล่าสุด ' + sign + info.px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'ไม่มีข้อมูลราคาล่าสุด') + '</p>' +
      '<fieldset><legend>ถืออยู่เท่าไร</legend><div class="g3 g2"><label>จำนวนหุ้น<input type="text" inputmode="decimal" name="q" autocomplete="off" value="' + v(e.q) + '"></label><label>ต้นทุนเฉลี่ยต่อหุ้น (' + unit + ')<input type="text" inputmode="decimal" name="ac" autocomplete="off" value="' + v(e.ac) + '"></label></div><p>ใส่ถ้าอยากเห็นกำไรขาดทุนในพอร์ตของฉัน ถ้าไม่ได้ถือให้เว้นว่าง</p></fieldset>' +
      '<fieldset><legend>อยู่ในชุดไหน</legend><div class="gc">' + lists().map(function (x) { return chip(x, (e.l || []).indexOf(x) >= 0); }).join('') + '</div><div class="gn"><input type="text" name="nl" maxlength="' + LNAME + '" placeholder="ตั้งชื่อชุดเอง" aria-label="ตั้งชื่อชุดเอง" autocomplete="off"><button type="button" data-g="add">เพิ่มชุด</button></div></fieldset>' +
      '<fieldset><legend>ขึ้นป้ายเมื่อ</legend><div class="g3"><label>ราคาลงถึง (' + unit + ')<input type="text" inputmode="decimal" name="lo" autocomplete="off" value="' + v(e.lo) + '"></label><label>ราคาขึ้นถึง (' + unit + ')<input type="text" inputmode="decimal" name="hi" autocomplete="off" value="' + v(e.hi) + '"></label><label>MOS ตั้งแต่ (%)<input type="text" inputmode="decimal" name="m" autocomplete="off" value="' + v(e.m) + '"></label></div><p>เทียบกับราคาปิด ป้ายจะขึ้นในหน้าหุ้นของฉันเมื่อคุณเปิดเว็บ</p></fieldset>' +
      '<fieldset><label class="gt" for="gxn">โน้ต</label><textarea id="gxn" name="n" maxlength="' + NOTE + '" placeholder="เช่น ทำไมถึงสนใจหุ้นตัวนี้ รออะไรอยู่">' + esc(e.n || '') + '</textarea></fieldset><p class="ge" role="alert"></p>' +
      '<div class="gb"><button type="submit" class="go">บันทึก</button><button type="button" data-g="no">ยกเลิก</button>' + (get(s) ? '<button type="button" class="gd" data-g="del">ล้างทั้งหมด</button>' : '') + '</div></form>';
    document.body.appendChild(g);
    var f = g.querySelector('form'), bad = function (t) { g.querySelector('.ge').textContent = t; }, shut = function () { if (g.close && g.open) g.close(); else g.remove(); };
    var MS = { xfull: 'โน้ตรวมกันยาวเกินที่เก็บได้ ลบโน้ตของหุ้นบางตัวก่อน', blocked: 'เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล ลองปิดโหมดส่วนตัว', full: 'เก็บหุ้นได้ไม่เกิน 200 ตัว ลบบางตัวก่อน' };
    var done = function (r) { if (r !== 'ok') return bad(MS[r] || MS.blocked); shut(); if (cb) cb(r); };
    function addList() { var i = f.elements.nl, x = txt(i.value, LNAME), box = g.querySelector('.gc'); if (!x) return; var all = [].slice.call(box.querySelectorAll('input')), same = all.filter(function (b) { return b.value === x; })[0]; if (same) same.checked = true; else { if (all.length >= LISTS) return bad('มีชุดได้ไม่เกิน ' + LISTS + ' ชุด'); box.insertAdjacentHTML('beforeend', chip(x, true)); } i.value = ''; bad(''); return true; }
    g.addEventListener('click', function (ev) { var k = ev.target.getAttribute && ev.target.getAttribute('data-g'); if (k === 'add') { addList(); f.elements.nl.focus(); } if (k === 'no' || ev.target === g) shut(); if (k === 'del' && window.confirm('ล้างจำนวนหุ้น ต้นทุน ราคาที่รอ โน้ต และชุดของ ' + s + ' ใช่ไหม หุ้นยังอยู่ในรายการ')) done(set(s, null)); });
    f.elements.nl.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addList(); } });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); if (f.elements.nl.value.trim() && !addList()) return;
      var o = {}, wrong = ''; [['q', 1e12, 'จำนวนหุ้น'], ['ac', 1e9, 'ต้นทุนเฉลี่ย'], ['lo', 1e9, 'ราคาลงถึง'], ['hi', 1e9, 'ราคาขึ้นถึง'], ['m', 100, 'MOS']].forEach(function (k) { var t = f.elements[k[0]].value.replace(/[,\s฿$%]/g, ''); if (!t) return; var n = num(/^\d*\.?\d+$|^\d+\.$/.test(t) ? +t : NaN, k[1]); if (n) o[k[0]] = n; else if (!wrong) { wrong = k[2]; f.elements[k[0]].focus(); } });
      if (wrong) return bad('ช่อง ' + wrong + ' ต้องเป็นตัวเลขมากกว่า 0' + (wrong === 'MOS' ? ' และไม่ถึง 100' : ''));
      if (o.ac && !o.q) { f.elements.q.focus(); return bad('ใส่จำนวนหุ้นด้วย จึงจะคิดกำไรขาดทุนได้'); }
      if (o.lo && o.hi && o.lo >= o.hi) return bad('ราคาลงถึงต้องต่ำกว่าราคาขึ้นถึง');
      o.l = [].map.call(f.querySelectorAll('.gc input:checked'), function (b) { return b.value; }); o.n = f.elements.n.value;
      if (txt(o.n, NOTE) === (e.n || '')) { o.np = e.np; o.nd = e.nd; } else { o.np = info.px; o.nd = info.date; }
      var on = GM.has(s) ? 'ok' : GM.set(s, true); done(on === 'ok' ? set(s, o) : on);
    });
    g.addEventListener('close', function () { g.remove(); });
    if (g.showModal) g.showModal(); else g.setAttribute('open', '');
    return g;
  }
  return { KEY: XK, get: get, set: set, load: load, merge: merge, lists: lists, hits: hits, port: port, since: since, backup: backup, restore: restore, edit: edit, ok: !!C };
};
