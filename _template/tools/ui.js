/* ui.js — หน้าจอของ /tools/* · สูตรทั้งหมดอยู่ใน engine.js (window.GT) ไฟล์นี้มีแค่ฟอร์ม โหลดข้อมูล กราฟ และตาราง */
(function () {
  'use strict';
  var G = window.GT, root = document.getElementById('gt');
  if (!root || !G) return;
  var A = window.__GT_ASSETS__ || {}, tool = root.dataset.tool, form = document.getElementById('tform'), out = root.querySelector('.tout'), head = document.getElementById('head');
  var $ = function (id) { return document.getElementById(id); }, all = function (q, el) { return [].slice.call((el || root).querySelectorAll(q)); };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var PAL = ['#1557b0', '#c26a00', '#137333', '#8a4b9c', '#b3261e', '#0b7f8a', '#5b57c7', '#8d6e00', '#ad1457', '#455a64', '#3f7d20', '#a0522d', '#00695c', '#6a4fb3', '#7a5548'];

  // ── ตัวเลขและวันที่ ─────────────────────────────────────────────
  var CUR = 'THB', sign = function () { return CUR === 'USD' ? '$' : '฿'; };
  var nf = function (v, d) { return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−'); };
  var int = function (v) { return isFinite(v) ? nf(Math.round(v) || 0, 0) : '–'; };
  var money = function (v) { return isFinite(v) ? (v < 0 && Math.round(v) ? '−' : '') + sign() + nf(Math.abs(v), 0) : '–'; };
  var price = function (v) { return isFinite(v) ? sign() + nf(v, v < 1 ? 4 : 2) : '–'; };
  var short = function (v) { var a = Math.abs(v), s = v < 0 ? '−' : ''; return s + (a >= 1e9 ? nf(a / 1e9, a < 1e10 ? 1 : 0) + ' พันล้าน' : a >= 1e6 ? nf(a / 1e6, a < 1e7 ? 1 : 0) + ' ล้าน' : a >= 1e3 ? nf(a / 1e3, a < 1e4 && a % 1e3 ? 1 : 0) + 'k' : nf(a, a < 10 && a % 1 ? 1 : 0)); };
  var pct = function (v, d) { return isFinite(v) ? nf(v * 100, d == null ? (Math.abs(v) >= 10 ? 0 : 1) : d) + '%' : '–'; };
  var cls = function (v) { return v > 0.00005 ? 'up' : v < -0.00005 ? 'dn' : ''; };
  var pc = function (v, d) { return '<span class="' + cls(v) + '">' + (v > 0.00005 ? '+' : '') + pct(v, d) + '</span>'; };
  var dmy = function (w) { var d = G.closeDate(w); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + (d.getUTCFullYear() + 543); };
  var my = function (w) { var d = G.closeDate(w); return MON[d.getUTCMonth()] + ' ' + (d.getUTCFullYear() + 543); };
  var span = function (weeks) { var m = Math.round(weeks / G.YEAR_W * 12), y = Math.floor(m / 12); return (y ? y + ' ปี' : '') + (m % 12 ? (y ? ' ' : '') + m % 12 + ' เดือน' : '') || 'ไม่ถึงเดือน'; };

  // ── สถานะฟอร์ม ↔ ลิงก์ ────────────────────────────────────────────
  var fields = {}, defaults = {};
  all('[data-k]').forEach(function (el) { (fields[el.dataset.k] = fields[el.dataset.k] || []).push(el); });
  var raw = function (k) { var f = fields[k]; if (!f) return ''; if (f[0].type === 'radio') { var on = f.filter(function (x) { return x.checked; })[0]; return on ? on.value : ''; } return f[0].value; };
  var setRaw = function (k, v) { var f = fields[k]; if (!f) return; if (f[0].type === 'radio') f.forEach(function (x) { x.checked = x.value === v; }); else if (f[0].tagName !== 'SELECT' || [].some.call(f[0].options, function (o) { return o.value === v; })) f[0].value = v; };
  var numOf = function (k) { var el = fields[k][0], t = el.value.replace(/[,\s฿$%]/g, '').replace('−', '-'), v = t === '' ? NaN : Number(t), lo = el.dataset.min, hi = el.dataset.max; var bad = !isFinite(v) || (lo != null && v < +lo) || (hi != null && v > +hi); el.classList.toggle('bad', bad); el.setAttribute('aria-invalid', bad); return bad ? NaN : v; };
  var pretty = function (el) { var t = el.value.replace(/,/g, ''); if (el.dataset.k && el.inputMode === 'decimal' && /^-?\d+(\.\d+)?$/.test(t)) { var p = t.split('.'); el.value = p[0].replace(/\B(?=(\d{3})+$)/g, ',') + (p[1] ? '.' + p[1] : ''); } };
  Object.keys(fields).forEach(function (k) { defaults[k] = raw(k); });
  var fromUrl = {};
  new URLSearchParams(location.search).forEach(function (v, k) { if (fields[k] && v.length < 400) { fromUrl[k] = v; setRaw(k, v); } });
  // ค่าจากลิงก์ที่ไม่มีในตัวเลือก (radio) → กลับค่าเริ่มต้น
  Object.keys(fields).forEach(function (k) { if (fields[k][0].type === 'radio' && !raw(k)) setRaw(k, defaults[k]); fields[k].forEach(pretty); });
  all('.tmore').forEach(function (d) { if (all('[data-k]', d).some(function (el) { return fromUrl[el.dataset.k] != null; })) d.open = true; });
  var query = function () { var q = Object.keys(fields).filter(function (k) { return raw(k) !== defaults[k] && !(auto[k] != null && raw(k) === auto[k]); }).map(function (k) { return k + '=' + encodeURIComponent(raw(k).replace(/(\d),(?=\d{3})/g, '$1')).replace(/%2C/g, ',').replace(/%3A/g, ':'); }); return q.length ? '?' + q.join('&') : ''; };
  var auto = {}; // ช่องที่ระบบเติมให้ตามหุ้น ไม่ต้องอยู่ในลิงก์

  // ── รายชื่อหุ้น + ช่องเลือก ──────────────────────────────────────────
  var STOCKS = null, byId = {}, stockReq = null;
  var stocks = function () { return stockReq || (stockReq = fetch('/data/tools.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { STOCKS = d; d.forEach(function (x) { byId[x[0]] = x; }); return d; }).catch(function (e) { stockReq = null; throw e; })); };
  var label = function (id) { return A[id] ? A[id].short : id; };
  var market = function (id) { return A[id] ? (id === '~SET50' ? 'TH' : 'US') : (byId[id] || [])[2] || 'US'; };
  var picks = {}, colorOf = {};
  var color = function (id) { if (colorOf[id]) return colorOf[id]; var c = A[id] && A[id].color, used = Object.keys(colorOf).map(function (k) { return colorOf[k]; }); if (!c || used.indexOf(c) > -1) c = PAL.filter(function (x) { return used.indexOf(x) < 0; })[0] || PAL[used.length % PAL.length]; return (colorOf[id] = c); };
  var parse = function (v) { var seen = {}; return v.toUpperCase().split(',').map(function (x) { var p = x.trim().split(':'); return { id: p[0], n: p[1] === undefined ? null : Number(p[1]) }; }).filter(function (x) { return x.id && /^[~A-Z0-9.\-]{1,12}$/.test(x.id) && (x.id[0] !== '~' || A[x.id]) && !seen[x.id] && (seen[x.id] = 1); }); };
  var norm = function (s) { return s.toLowerCase().replace(/[\s\/.,()&'+–-]/g, ''); };

  function picker(box) {
    var k = box.dataset.pick, inp = $('p-' + k), list = $('l-' + k), chips = $('c-' + k), hid = fields[k][0], max = +box.dataset.max, only = box.dataset.only === 'stock', hold = !!$('weights'), items = [], at = -1;
    var P = picks[k] = { get: function () { return parse(hid.value).filter(function (x) { return !only || x.id[0] !== '~'; }).slice(0, max); }, set: function (xs) { hid.value = xs.map(function (x) { return x.id + (hold && x.n != null ? ':' + x.n : ''); }).join(','); draw(); if (hold) weights(); }, draw: draw };
    function draw() {
      chips.innerHTML = P.get().map(function (x) { return '<span style="--c:' + color(x.id) + '" title="' + esc(A[x.id] ? A[x.id].name : (byId[x.id] || [])[1] || '') + '">' + esc(label(x.id)) + '<button type="button" data-x="' + esc(x.id) + '" aria-label="เอา ' + esc(label(x.id)) + ' ออก">×</button></span>'; }).join('');
      inp.disabled = max > 1 && P.get().length >= max; inp.placeholder = inp.disabled ? 'ครบ ' + max + ' ตัวแล้ว' : inp.dataset.ph || (inp.dataset.ph = inp.placeholder);
    }
    function close() { list.hidden = true; at = -1; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
    function show() {
      var q = norm(inp.value), have = P.get().map(function (x) { return x.id; }), rs = [];
      if (!only) Object.keys(A).forEach(function (id) { if (have.indexOf(id) < 0 && (!q || norm(A[id].name + A[id].short + id + A[id].yahoo).indexOf(q) > -1)) rs.push({ id: id, g: A[id].group, t: '<b>' + esc(A[id].short) + '</b> ' + esc(A[id].name) }); });
      if (STOCKS && q) {
        var hit = STOCKS.filter(function (x) { return have.indexOf(x[0]) < 0 && (norm(x[0]).indexOf(q) > -1 || norm(x[1]).indexOf(q) > -1); });
        var rank = function (x) { var s = norm(x[0]); return s === q ? 0 : s.indexOf(q) === 0 ? 1 : norm(x[1]).indexOf(q) === 0 ? 2 : 3; };
        hit.sort(function (a, b) { return rank(a) - rank(b) || a[0].length - b[0].length; });
        var hs = hit.slice(0, 30).map(function (x) { return { id: x[0], g: 'หุ้น', t: '<b>' + esc(x[0]) + '</b> ' + esc(x[1]) + (x[2] === 'TH' ? ' · ไทย' : ' · สหรัฐ') }; });
        var lead = rs.some(function (x) { return norm(A[x.id].short).indexOf(q) === 0 || norm(A[x.id].name).indexOf(q) === 0 || norm(x.id.slice(1)) === q; });
        rs = hs.length && (rank(hit[0]) === 0 || (rank(hit[0]) === 1 && !lead)) ? hs.concat(rs) : rs.concat(hs);
      }
      items = rs; at = rs.length && q ? 0 : -1; var g = null;
      list.innerHTML = rs.length ? rs.map(function (x, i) { var h = x.g !== g ? '<li class="g" role="presentation">' + esc(x.g) + '</li>' : ''; g = x.g; return h + '<li role="option" id="' + k + '-o' + i + '" data-i="' + i + '" aria-selected="' + (i === at) + '">' + x.t + '</li>'; }).join('') : '<li class="g" role="presentation">' + (q ? (STOCKS ? 'ไม่พบในเว็บ ลองชื่อย่ออื่น' : 'กำลังโหลดรายชื่อหุ้น') : 'พิมพ์ชื่อย่อ เช่น PTT หรือ AAPL') + '</li>';
      list.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark();
    }
    function mark() { all('[role=option]', list).forEach(function (li) { var on = +li.dataset.i === at; li.setAttribute('aria-selected', on); if (on) { li.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', li.id); } }); }
    function add(i) { var x = items[i]; if (!x) return; var cur = P.get(); if (max === 1) cur = []; cur.push({ id: x.id, n: hold ? (tool === 'portfolio' ? 0 : 100) : null }); inp.value = ''; close(); P.set(cur); changed(k); }
    inp.addEventListener('focus', function () { stocks().then(function () { if (document.activeElement === inp) show(); }, function () {}); show(); });
    inp.addEventListener('input', show);
    inp.addEventListener('blur', function () { setTimeout(close, 150); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) show(); at = Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (!list.hidden) add(at); } else if (e.key === 'Escape') close();
      else if (e.key === 'Backspace' && !inp.value) { var c = P.get(); if (c.length) { c.pop(); P.set(c); changed(k); } }
    });
    list.addEventListener('mousedown', function (e) { var li = e.target.closest('[data-i]'); e.preventDefault(); if (li) add(+li.dataset.i); });
    chips.addEventListener('click', function (e) { var b = e.target.closest('[data-x]'); if (b) { P.set(P.get().filter(function (x) { return x.id !== b.dataset.x; })); changed(k); inp.focus({ preventScroll: true }); } });
    draw();
  }
  // น้ำหนักพอร์ต (%) หรือจำนวนหุ้น ต่อท้ายชื่อในค่าเดียวกัน (A:60,B:40)
  function weights() {
    var box = $('weights'); if (!box) return; var xs = picks.s.get(), p = tool === 'portfolio';
    box.innerHTML = xs.length ? '<div class="twt">' + xs.map(function (x, i) { return '<b title="' + esc(A[x.id] ? A[x.id].name : (byId[x.id] || [])[1] || x.id) + '">' + esc(label(x.id)) + '</b><span class="tin"><input type="text" inputmode="decimal" data-w="' + i + '" aria-label="' + (p ? 'สัดส่วน ' : 'จำนวนหุ้น ') + esc(label(x.id)) + '" value="' + (x.n || 0) + '"><i>' + (p ? '%' : 'หุ้น') + '</i></span>'; }).join('') + (p ? '<p id="wsum"></p>' : '') + '</div>' : '';
    wsum();
  }
  function wsum() { var el = $('wsum'); if (!el) return; var t = picks.s.get().reduce(function (a, x) { return a + (x.n || 0); }, 0); t = Math.round(t * 100) / 100; el.innerHTML = 'รวม ' + t + '%' + (t !== 100 && t > 0 ? ' ระบบจะปรับให้เต็ม 100% ตามสัดส่วน <button type="button" class="tbtn" id="wfix">แบ่งเท่ากัน</button>' : ''); }

  // ── ราคาย้อนหลัง ──────────────────────────────────────────────────
  var cache = {};
  var hist = function (id) { return cache[id] || (cache[id] = fetch('/api/hist/' + encodeURIComponent(id)).then(function (r) { if (!r.ok) throw new Error(r.status === 429 ? 'busy' : r.status === 404 ? 'none' : 'down'); return r.json(); }).then(function (s) { return id === '~USD' ? G.smoothFx(s) : s; }).catch(function (e) { delete cache[id]; throw e; })); };
  function load(ids, cur) {
    var why = {};
    return Promise.all(ids.map(function (id) { return hist(id).catch(function (e) { why[id] = e.message; return null; }); })).then(function (ss) {
      var need = ss.some(function (s) { return s && s.cur !== cur; });
      return (need ? hist('~USD') : Promise.resolve(null)).then(function (fx) {
        var list = []; ss.forEach(function (s, i) { if (s) try { list.push({ id: ids[i], home: s.cur, s: need ? G.convert(s, cur, fx) : s }); } catch (e) { why[ids[i]] = 'cur'; } });
        return { list: list, why: why, fx: fx };
      });
    });
  }
  var noData = function (why) { var k = Object.keys(why), gone = k.filter(function (x) { return why[x] === 'none'; }); return gone.length ? 'ไม่พบ ' + gone.map(label).join(', ') + ' ในเว็บ ลองเลือกตัวอื่น' : k.some(function (x) { return why[x] === 'busy'; }) ? 'เรียกข้อมูลถี่เกินไป รอหนึ่งนาทีแล้วลองใหม่' : 'ดึงราคาไม่ได้ในตอนนี้ ลองใหม่อีกครั้งในอีกสักครู่'; };
  var failNote = function (why) { var k = Object.keys(why); return k.length ? '<p class="sm dn">ดึงราคาของ ' + k.map(function (x) { return esc(label(x)); }).join(', ') + ' ไม่ได้ จึงไม่รวมในผลนี้' + (k.some(function (x) { return why[x] === 'busy'; }) ? ' รอหนึ่งนาทีแล้วลองใหม่' : '') + '</p>' : ''; };
  function range(list) {
    var lo = Math.max.apply(null, list.map(function (x) { return x.s.w0; })), hi = Math.min.apply(null, list.map(function (x) { return G.end(x.s); })), p = raw('p'), a = lo, b = hi, late = list.filter(function (x) { return x.s.w0 === lo; })[0], note = '', start = null, stop = null;
    if (p === 'x') { if (raw('a')) { a = G.weekOfDate(raw('a')); start = raw('a'); } if (raw('b')) { b = Math.min(hi, G.weekOfDate(raw('b'))); stop = raw('b'); } } else if (p !== 'max') a = Math.round(hi - p * G.YEAR_W);
    if (a < lo) { note = 'ข้อมูลร่วมกันเริ่ม ' + my(lo) + (list.length > 1 ? ' เพราะ ' + label(late.id) + ' มีราคาตั้งแต่ตอนนั้น' : ''); a = lo; start = null; }
    if (!(b - a >= 8)) throw new Error('ช่วงเวลานี้มีข้อมูลสั้นเกินไป ' + label(late.id) + ' มีราคาตั้งแต่ ' + my(lo) + ' ลองเลือกช่วงอื่น' + (list.length > 1 ? 'หรือเอาตัวนี้ออก' : ''));
    return { a: a, b: b, note: note, start: start, stop: stop, lo: lo };
  }
  var taxOf = function (x) { return x.home === 'THB' ? numOf('tt') : numOf('tu'); };

  // ── กราฟ (SVG) ──────────────────────────────────────────────────
  var charts = [];
  var nice = function (lo, hi, n) { var s = (hi - lo) / n || 1, p = Math.pow(10, Math.floor(Math.log(s) / Math.LN10)), m = s / p; s = p * (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10); var r = []; for (var v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-9; v += s) r.push(Math.abs(v) < s * 1e-9 ? 0 : v); return r; };
  /* o = { n, x(i)→ข้อความแกน, tip(i)→หัวป้าย, series:[{name,color,v,dash,wide}], bands:[{lo,hi,color,op}], fmt, axis, log, zero, area(ซ้อน), h, label } */
  function lines(el, o) {
    var hidden = {}, box = document.createElement('div'), lg = document.createElement('div'); el.innerHTML = ''; box.className = 'tch'; lg.className = 'tlg'; el.appendChild(box); el.appendChild(lg);
    function render() {
      var W = box.clientWidth || 640, H = o.h || Math.max(230, Math.min(360, W * 0.5)), L = 8, R = 62, T = 10, B = 24, iw = W - L - R, ih = H - T - B, sr = o.series.filter(function (s) { return !hidden[s.name]; });
      var step = Math.max(1, Math.floor(o.n / Math.max(200, iw))), idx = []; for (var i = 0; i < o.n; i += step) idx.push(i); if (idx[idx.length - 1] !== o.n - 1) idx.push(o.n - 1);
      var lo = Infinity, hi = -Infinity, see = function (v) { if (isFinite(v) && !(o.log && v <= 0)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
      if (o.area) { lo = 0; hi = 1; } else { sr.forEach(function (s) { idx.forEach(function (i) { see(s.v[i]); }); }); (o.bands || []).forEach(function (b) { idx.forEach(function (i) { see(b.lo[i]); see(b.hi[i]); }); }); if (o.zero) see(0); }
      if (!isFinite(lo)) { lo = 0; hi = 1; } if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
      var f = o.log ? Math.log : function (v) { return v; }, a = f(lo), b = f(hi), pad = o.area ? 0 : (b - a) * 0.04; if (o.log || (lo !== 0 && !o.area)) a -= pad; if (!o.area) b += pad;
      var X = function (i) { return L + iw * i / Math.max(1, o.n - 1); }, Y = function (v) { return T + ih * (1 - (f(v) - a) / (b - a)); };
      var ticks = o.log ? (function () { var r = [], e0 = Math.floor(Math.log(lo) / Math.LN10), e1 = Math.ceil(Math.log(hi) / Math.LN10), ms = e1 - e0 > 2 ? [1, 3] : [1, 2, 5]; for (var e = e0; e <= e1; e++) ms.forEach(function (m) { var v = m * Math.pow(10, e); if (f(v) >= a && f(v) <= b) r.push(v); }); return r.length > 1 ? r : [lo, hi]; })() : nice(o.area ? 0 : a, b, 5);
      var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="' + esc(o.label || 'กราฟ') + '">';
      ticks.forEach(function (v) { var y = Y(v).toFixed(1); h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="' + (v === 0 && !o.log ? '#8a94a3' : '#e5e7eb') + '"/><text x="' + (W - R + 8) + '" y="' + (+y + 4) + '">' + esc((o.axis || o.fmt)(v)) + '</text>'; });
      var nx = Math.max(2, Math.min(7, Math.floor(iw / 92))); for (i = 0; i < nx; i++) { var at = Math.round((o.n - 1) * i / (nx - 1)); h += '<text x="' + X(at).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + (i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle') + '">' + esc(o.x(at)) + '</text>'; }
      var path = function (v) { var d = '', pen = 0; idx.forEach(function (i) { if (!isFinite(v[i]) || (o.log && v[i] <= 0)) { pen = 0; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v[i]).toFixed(1); pen = 1; }); return d; };
      var region = function (p, q) { return idx.map(function (i, k) { return (k ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[i]).toFixed(1); }).join('') + idx.slice().reverse().map(function (i) { return 'L' + X(i).toFixed(1) + ' ' + Y(q[i]).toFixed(1); }).join('') + 'Z'; };
      (o.bands || []).forEach(function (b) { h += '<path d="' + region(b.lo, b.hi) + '" fill="' + b.color + '" opacity="' + b.op + '"/>'; });
      if (o.area) { var base = o.series[0].v.map(function () { return 0; }); o.series.forEach(function (s) { var top = base.map(function (v, i) { return v + s.v[i]; }); h += '<path d="' + region(base, top) + '" fill="' + s.color + '" opacity=".82"/>'; base = top; }); }
      else sr.slice().reverse().forEach(function (s) { h += '<path d="' + path(s.v) + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.wide ? 2.6 : 1.8) + '" stroke-linejoin="round"' + (s.dash ? ' stroke-dasharray="5 4"' : '') + '/>'; });
      h += '<line class="cur" y1="' + T + '" y2="' + (H - B) + '" stroke="#3c424e" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="tt" hidden></div>'; box.innerHTML = h;
      var cur = box.querySelector('.cur'), tip = box.querySelector('.tt');
      box.onpointermove = box.onpointerdown = function (e) {
        var r = box.getBoundingClientRect(), i = Math.max(0, Math.min(o.n - 1, Math.round((e.clientX - r.left - L) / iw * (o.n - 1)))), x = X(i); cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.setAttribute('visibility', 'visible');
        var rows = sr.map(function (s) { return { s: s, v: s.v[i] }; }).filter(function (z) { return isFinite(z.v); }); if (!o.keep) rows.sort(function (p, q) { return q.v - p.v; });
        tip.innerHTML = '<b>' + esc((o.tip || o.x)(i)) + '</b>' + rows.map(function (z) { return '<div><span><i style="background:' + z.s.color + '"></i>' + esc(z.s.name) + '</span><b>' + esc(o.fmt(z.v)) + '</b></div>'; }).join('') + (o.extra ? o.extra(i) : '');
        tip.hidden = false; var w = tip.offsetWidth; tip.style.left = (x + 14 + w > W ? Math.max(0, x - w - 14) : x + 14) + 'px';
      };
      box.onpointerleave = function (e) { if (e.pointerType === 'mouse') { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); } };
    }
    lg.innerHTML = o.series.map(function (s, i) { return '<button type="button" data-i="' + i + '" aria-pressed="true"><i style="background:' + s.color + '"></i>' + esc(s.name) + '</button>'; }).join('');
    if (o.area || o.series.length < 2) all('button', lg).forEach(function (b) { b.disabled = true; b.removeAttribute('aria-pressed'); });
    lg.onclick = function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; var n = o.series[+b.dataset.i].name; if (!hidden[n] && Object.keys(hidden).filter(function (k) { return hidden[k]; }).length >= o.series.length - 1) return; hidden[n] = !hidden[n]; b.setAttribute('aria-pressed', !hidden[n]); render(); };
    render(); charts.push({ el: box, w: box.clientWidth, render: render });
  }
  // แท่งแนวตั้ง: bars = [{x, v, color, tip}]
  function columns(el, o) {
    var box = document.createElement('div'); el.innerHTML = ''; box.className = 'tch'; el.appendChild(box);
    function render() {
      var W = box.clientWidth || 640, H = o.h || 220, R = 56, T = 12, B = 24, iw = W - R, ih = H - T - B, n = o.bars.length, vs = o.bars.map(function (b) { return b.v; }), hi = Math.max.apply(null, vs.concat(0)), lo = Math.min.apply(null, vs.concat(0)); if (hi === lo) hi = 1;
      var Y = function (v) { return T + ih * (1 - (v - lo) / (hi - lo)); }, bw = iw / n, h = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="' + esc(o.label) + '">', every = Math.ceil(n * 58 / iw);
      nice(lo, hi, 4).forEach(function (v) { h += '<line x1="0" x2="' + iw + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v ? '#e5e7eb' : '#8a94a3') + '"/><text x="' + (iw + 8) + '" y="' + (Y(v) + 4) + '">' + esc(o.fmt(v)) + '</text>'; });
      o.bars.forEach(function (b, i) { var y = Math.min(Y(0), Y(b.v)), ht = Math.max(b.v ? 1.5 : 0, Math.abs(Y(0) - Y(b.v))); h += '<g data-i="' + i + '"><rect x="' + i * bw + '" y="' + T + '" width="' + bw + '" height="' + ih + '" fill="transparent"/><rect x="' + (i * bw + bw * 0.12) + '" y="' + y + '" width="' + bw * 0.76 + '" height="' + ht + '" rx="' + Math.min(4, bw / 5) + '" fill="' + b.color + '"/></g>' + (i % every === 0 ? '<text x="' + (i + 0.5) * bw + '" y="' + (H - 5) + '" text-anchor="middle">' + esc(b.x) + '</text>' : ''); });
      box.innerHTML = h + '</svg><div class="tt" hidden></div>'; var tip = box.querySelector('.tt');
      box.onpointermove = box.onpointerdown = function (e) { var g = e.target.closest('[data-i]'); if (!g) { tip.hidden = true; return; } var i = +g.dataset.i; tip.innerHTML = o.bars[i].tip; tip.hidden = false; var x = (i + 0.5) * bw, w = tip.offsetWidth; tip.style.left = Math.max(0, x + 14 + w > W ? x - w - 14 : x + 14) + 'px'; };
      box.onpointerleave = function (e) { if (e.pointerType === 'mouse') tip.hidden = true; };
    }
    render(); charts.push({ el: box, w: box.clientWidth, render: render });
  }
  function scatter(el, pts) {
    var box = document.createElement('div'); el.innerHTML = ''; box.className = 'tch'; el.appendChild(box);
    function render() {
      var W = box.clientWidth || 640, H = Math.max(260, Math.min(360, W * 0.55)), R = 54, T = 14, B = 42, iw = W - R, ih = H - T - B, xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; }), x1 = Math.max.apply(null, xs) * 1.15 || 1, y0 = Math.min.apply(null, ys.concat(0)), y1 = Math.max.apply(null, ys.concat(0.01)); var pad = (y1 - y0) * 0.12; y1 += pad; if (y0 < 0) y0 -= pad;
      var X = function (v) { return iw * v / x1; }, Y = function (v) { return T + ih * (1 - (v - y0) / (y1 - y0)); }, p0 = function (v) { return pct(v, 0); }, h = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="ผลตอบแทนต่อปีเทียบความผันผวน">';
      nice(y0, y1, 5).forEach(function (v) { h += '<line x1="0" x2="' + iw + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v ? '#e5e7eb' : '#8a94a3') + '"/><text x="' + (iw + 8) + '" y="' + (Y(v) + 4) + '">' + p0(v) + '</text>'; });
      nice(0, x1, Math.min(6, iw / 80)).forEach(function (v) { h += '<text x="' + X(v) + '" y="' + (H - 22) + '" text-anchor="' + (v ? 'middle' : 'start') + '">' + p0(v) + '</text>'; });
      h += '<text x="' + iw + '" y="' + (H - 4) + '" text-anchor="end">ความผันผวนต่อปี →</text><text x="0" y="' + (T - 2) + '">↑ ผลตอบแทนต่อปี</text>'; var used = [];
      pts.forEach(function (p) { var x = X(p.x), y = Y(p.y), wide = p.name.length * 8 + 14, left = x + wide > iw, ty = y + 4, clash = function () { var a = left ? x - wide : x, b = left ? x : x + wide; return used.some(function (u) { return Math.abs(u[2] - ty) < 15 && a < u[1] && b > u[0]; }); }; if (clash() && x > wide) { left = !left; if (clash()) left = !left; } for (var g = 0; g < 8 && clash(); g++) ty += 15; used.push([left ? x - wide : x, left ? x : x + wide, ty]); h += '<circle cx="' + x + '" cy="' + y + '" r="7" fill="' + p.color + '"/><text x="' + (left ? x - 12 : x + 12) + '" y="' + ty + '" text-anchor="' + (left ? 'end' : 'start') + '" style="fill:#13151b;font-weight:600;font-size:13.5px">' + esc(p.name) + '</text>'; });
      box.innerHTML = h + '</svg>';
    }
    render(); charts.push({ el: box, w: box.clientWidth, render: render });
  }
  var rs; window.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { charts = charts.filter(function (c) { return c.el.isConnected; }); charts.forEach(function (c) { if (c.el.clientWidth !== c.w) { c.w = c.el.clientWidth; c.render(); } }); }, 120); });

  // ── ตารางและการ์ด ─────────────────────────────────────────────────
  var dot = function (id) { return '<i class="d" style="background:' + color(id) + '"></i>'; };
  // cols = [ชื่อหัว], rows = [[{h, v}|string]] · sort = เรียงได้เมื่อกดหัว
  function table(cols, rows, sort) { return '<div class="tsc"><table class="tt2"' + (sort ? ' data-sort' : '') + '><thead><tr>' + cols.map(function (c, i) { return '<th scope="col">' + (sort && i ? '<button type="button">' + c + '</button>' : c) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return c && c.h !== undefined ? '<td data-v="' + c.v + '"' + (c.s ? ' class="h" style="' + c.s + '"' : '') + '>' + c.h + '</td>' : '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'; }
  var heat = function (v, max) { if (!isFinite(v)) return ''; var a = Math.min(1, Math.abs(v) / max) * 0.42; return 'background:rgba(' + (v >= 0 ? '19,115,51' : '179,38,30') + ',' + a.toFixed(2) + ')'; };
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sort] th button'); if (!b) return; var th = b.closest('th'), tb = b.closest('table'), i = [].indexOf.call(th.parentNode.children, th), dir = th.getAttribute('aria-sort') === 'descending' ? 'ascending' : 'descending';
    all('th', tb).forEach(function (x) { x.removeAttribute('aria-sort'); }); th.setAttribute('aria-sort', dir); var body = tb.tBodies[0], n = function (r) { var v = parseFloat(r.children[i].dataset.v); return isNaN(v) ? -Infinity : v; };
    [].slice.call(body.rows).sort(function (p, q) { return (n(q) - n(p)) * (dir === 'descending' ? 1 : -1); }).forEach(function (r) { body.appendChild(r); });
  });
  var slot = function (id) { var c = $(id); c.hidden = false; return c.querySelector('.slot') || c.querySelector('.tbody'); };
  var hide = function (id) { if ($(id)) $(id).hidden = true; };
  var put = function (id, html) { slot(id).innerHTML = html; };
  var tiles = function (xs) { return '<dl>' + xs.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + (x[2] ? '<small>' + x[2] + '</small>' : '') + '</dd></div>'; }).join('') + '</dl>'; };
  var say = function (h) { head.innerHTML = h; };
  var mode = {}; // โหมดกราฟที่ผู้ใช้เลือกไว้ คงอยู่ข้ามการคำนวณใหม่
  function tabs(id, opts, draw, first) { // opts=[[key,label]]
    var el = slot(id), now = mode[id] && opts.some(function (o) { return o[0] === mode[id]; }) ? mode[id] : first || opts[0][0]; el.innerHTML = '<div class="tbar" role="group">' + opts.map(function (o) { return '<button type="button" class="tbtn" data-m="' + o[0] + '" aria-pressed="' + (o[0] === now) + '">' + o[1] + '</button>'; }).join('') + '</div><div></div>'; var area = el.lastChild;
    el.firstChild.onclick = function (e) { var b = e.target.closest('[data-m]'); if (!b) return; mode[id] = b.dataset.m; all('.tbtn', el.firstChild).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); draw(b.dataset.m, area); }; draw(now, area);
  }
  function csv(name, rows) { var b = document.createElement('a'); b.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n')], { type: 'text/csv;charset=utf-8' })); b.download = name; b.click(); setTimeout(function () { URL.revokeObjectURL(b.href); }, 5000); }
  var csvBtn = function (el, name, rows) { var b = document.createElement('button'); b.type = 'button'; b.className = 'tbtn'; b.style.marginTop = '12px'; b.textContent = 'ดาวน์โหลด CSV'; b.onclick = function () { csv(name, rows()); }; el.appendChild(b); };
  var yearTable = function (id, xs, w0) { // xs=[{id,name,v}]
    var per = xs.map(function (x) { return G.yearly(x.v, w0); }), ys = per[0].map(function (r) { return r; }); if (!ys.length) return hide(id);
    put(id, table(['ปี'].concat(xs.map(function (x) { return esc(x.name); })), ys.map(function (r, i) { return [r.y + 543 + (r.part ? ' *' : '')].concat(per.map(function (p) { var v = p[i] ? p[i].r : NaN; return { h: pct(v), v: v, s: heat(v, 0.5) }; })); }).reverse()) + (ys.some(function (r) { return r.part; }) ? '<p>* ไม่เต็มปี</p>' : ''));
  };
  var need = function () { for (var i = 0; i < arguments.length; i++) if (isNaN(numOf(arguments[i]))) throw new Error('ตรวจช่องที่เป็นสีแดง ค่าว่างหรืออยู่นอกช่วงที่ใช้ได้'); };
  var ids = function () { var x = picks.s.get(); if (!x.length) throw new Error('เลือกอย่างน้อยหนึ่งตัวก่อน'); return x; };

  var T = {};
  // ── จำลอง DCA ───────────────────────────────────────────────────
  T.dca = function () {
    need('m', 'i', 'st', 'fee', 'tt', 'tu', 'dr', 'inf', 'dp', 'dx', 'vg'); var xs = ids(); CUR = raw('cur');
    return load(xs.map(function (x) { return x.id; }), CUR).then(function (L) {
      if (!L.list.length) throw new Error(noData(L.why));
      var R = range(L.list), base = { amount: numOf('m'), freq: raw('f'), day: +raw('dy'), step: numOf('st'), initial: numOf('i') };
      var mk = function (a, b, exact) { return G.schedule(Object.assign({ from: a, to: b, start: exact ? R.start : null, stop: exact ? R.stop : null }, base)); }, plan = mk(R.a, R.b, true);
      if (!plan.length) throw new Error('ช่วงเวลานี้สั้นกว่าหนึ่งงวด ลองเลือกช่วงยาวขึ้นหรือซื้อถี่ขึ้น');
      var opt = function (x) { return { from: R.a, to: R.b, plan: plan, div: raw('dv'), divTax: x.home ? taxOf(x) : 0, fee: x.home ? numOf('fee') : 0 }; };
      var dep = { id: 'dep', s: G.deposit('dep', CUR, numOf('dr'), 15, R.a, R.b) }, rs = L.list.map(function (x) { return { x: x, id: x.id, name: label(x.id), r: G.simulate(x.s, opt(x)) }; }), m = rs[0], d = G.simulate(dep.s, opt(dep)), lp = G.lump(m.x.s, opt(m.x), m.r.put), real = (1 + m.r.xirr) / (1 + numOf('inf') / 100) - 1;
      var fq = { week: 'ทุกสัปดาห์', '2week': 'ทุก 2 สัปดาห์', month: 'ทุกเดือน', quarter: 'ทุก 3 เดือน', year: 'ทุกปี' }[base.freq], best = rs.slice().sort(function (p, q) { return q.r.end - p.r.end; })[0];
      say('<p>ซื้อ <b>' + esc(m.name) + '</b> ' + fq + ' งวดละ ' + money(base.amount) + ' ตั้งแต่ ' + my(R.a) + ' ใส่เงินรวม ' + money(m.r.put) + ' ตอนนี้มี <b>' + money(m.r.end) + '</b></p>' + (rs.length > 1 && best !== m ? '<p class="sm">ถ้าใส่เงินเท่ากันใน ' + esc(best.name) + ' จะมี ' + money(best.r.end) + '</p>' : '') + tiles([['กำไรหรือขาดทุน', '<span class="' + cls(m.r.profit) + '">' + money(m.r.profit) + '</span>', (m.r.gain > 0 ? '+' : '') + pct(m.r.gain) + ' ของเงินที่ใส่'], ['ผลตอบแทนต่อปี', pct(m.r.xirr), 'หลังเงินเฟ้อ ' + pct(real)], ['ขาดทุนหนักสุด', m.r.worst < -0.0005 ? pct(m.r.worst) : 'ไม่เคยต่ำกว่าทุน', m.r.worst < -0.0005 ? 'เทียบเงินที่ใส่ ' + my(m.r.worstW) : ''], ['ต้นทุนเฉลี่ย', price(m.r.avgCost), 'ราคาตอนนี้ ' + price(m.r.lastPx)], ['ปันผลหลังภาษี', money(m.r.dividends), raw('dv') === 'none' ? 'ไม่นับตามที่เลือก' : raw('dv') === 'cash' ? 'เก็บเป็นเงินสด' : 'ซื้อเพิ่มแล้ว']]) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : '') + failNote(L.why));
      var X = function (i) { return my(R.a + i); }, n = R.b - R.a + 1;
      tabs('r-chart', [['v', 'มูลค่า'], ['g', 'กำไร %']], function (k, el) {
        var g = k === 'g', f = function (r) { return g ? r.value.map(function (v, i) { return r.invested[i] ? v / r.invested[i] - 1 : NaN; }) : r.value; };
        lines(el, { n: n, x: X, tip: function (i) { return dmy(R.a + i); }, zero: true, fmt: g ? pct : money, axis: g ? function (v) { return pct(v, 0); } : short, label: 'มูลค่าการลงทุนตามเวลา', series: rs.map(function (r, i) { return { name: r.name, color: color(r.id), v: f(r.r), wide: !i }; }).concat([{ name: 'เงินฝาก', color: '#8a94a3', v: f(d) }], g ? [] : [{ name: 'เงินที่ใส่', color: '#13151b', v: m.r.invested, dash: 1 }]) });
      });
      var row = function (nm, r, dt) { return [(dt || '') + nm, { h: money(r.put), v: r.put }, { h: money(r.end), v: r.end }, { h: '<span class="' + cls(r.profit) + '">' + money(r.profit) + '</span>', v: r.profit }, { h: pct(r.xirr), v: r.xirr }, { h: r.worst < -0.0005 ? pct(r.worst) : '0%', v: r.worst }]; };
      put('r-cmp', table(['', 'ใส่เงิน', 'มีตอนนี้', 'กำไร', 'ต่อปี', 'ขาดทุนหนักสุด'], rs.map(function (r) { return row(esc(r.name), r.r, dot(r.id)); }).concat([row(esc(m.name) + ' ลงก้อนเดียววันแรก', lp), row('เงินฝาก ' + numOf('dr') + '% หักภาษี 15%', d)]), true));
      csvBtn(slot('r-cmp'), 'dca-' + m.id.replace('~', '') + '.csv', function () { return [['สัปดาห์', 'เงินที่ใส่สะสม'].concat(rs.map(function (r) { return r.name; }), 'เงินฝาก')].concat(m.r.value.map(function (_, i) { return [G.isoOf(G.closeDate(R.a + i)), Math.round(m.r.invested[i])].concat(rs.map(function (r) { return Math.round(r.r.value[i]); }), Math.round(d.value[i])); })); });
      // เริ่มจังหวะอื่น
      var rl = G.rolling(m.x.s, opt(m.x), function (a, b) { return mk(a, b); }, 4), mine = m.r.gain;
      if (rl.length >= 12) {
        var gs = rl.map(function (r) { return r.gain; }), lose = gs.filter(function (g) { return g < 0; }).length / gs.length, below = gs.filter(function (g) { return g <= mine; }).length / gs.length, lo = Math.min.apply(null, gs), hi = G.quant(gs, 0.98), st = nice(lo, hi, 12), sw = st[1] - st[0] || 0.1, b0 = Math.floor(lo / sw) * sw, bins = []; for (var v = b0; v < hi + 1e-9; v += sw) bins.push({ a: v, b: v + sw, n: 0 }); gs.forEach(function (g) { bins[Math.max(0, Math.min(bins.length - 1, Math.floor((g - b0) / sw + 1e-9)))].n++; });
        var el = slot('r-roll'); el.innerHTML = '<p style="margin-top:0">ลองแผนเดียวกัน ระยะ ' + span(R.b - R.a) + ' โดยเริ่มทุกเดือนตั้งแต่ ' + my(m.x.s.w0) + ' รวม ' + int(rl.length) + ' ครั้ง ' + (lose > 0 ? 'จบแบบขาดทุน <b>' + pct(lose, 0) + '</b> ของครั้งทั้งหมด' : 'ไม่มีครั้งไหนจบแบบขาดทุน') + ' ค่ากลางได้กำไร ' + pct(G.quant(gs, 0.5)) + ' แย่สุด ' + pct(lo) + ' ดีสุด ' + pct(Math.max.apply(null, gs)) + ' ช่วงที่คุณเลือกได้ผลดีกว่าหรือเท่ากับ ' + pct(below, 0) + ' ของครั้งทั้งหมด</p><div></div>';
        columns(el.lastChild, { label: 'จำนวนครั้งแยกตามกำไรรวม', fmt: int, bars: bins.map(function (b, i) { var last = i === bins.length - 1, t = pct(b.a, 0) + (last ? ' ขึ้นไป' : ' ถึง ' + pct(b.b, 0)), me = mine >= b.a && (mine < b.b || last); return { x: pct(b.a, 0), v: b.n, color: me ? '#13151b' : b.b <= 1e-9 ? '#c4554d' : '#4f8f66', tip: '<b>กำไรรวม ' + t + '</b><br>' + b.n + ' ครั้ง' + (me ? '<br>ช่วงที่คุณเลือกอยู่ตรงนี้' : '') }; }) }); el.insertAdjacentHTML('beforeend', '<p>แท่งสีดำคือช่วงที่คุณเลือก แต่ละครั้งใช้เวลาซ้อนกัน จึงไม่ใช่เหตุการณ์อิสระ</p>');
      } else put('r-roll', '<p style="margin-top:0">' + esc(m.name) + ' มีข้อมูลไม่ยาวพอจะลองเริ่มจังหวะอื่นด้วยระยะ ' + span(R.b - R.a) + ' ลองเลือกช่วงสั้นลง</p>');
      var so = function (s) { return G.simulate(m.x.s, Object.assign(opt(m.x), { strategy: s, dipPct: numOf('dp'), dipX: numOf('dx'), vaGrow: numOf('vg') })); }, dip = so('dip'), nDip = dip.buys.filter(function (b, i) { return b.amt > m.r.buys[i].amt * 1.001; }).length;
      put('r-strat', table(['', 'ใส่เงิน', 'มีตอนนี้', 'กำไร', 'ต่อปี', 'ขาดทุนหนักสุด'], [row('เท่ากันทุกงวด', m.r), row('ซื้อเพิ่มตอนย่อ', dip), row('เติมตามเป้า', so('va'))]) + '<p>วิธีซื้อเพิ่มตอนย่อได้ซื้อมากกว่าปกติ ' + nDip + ' จาก ' + dip.buys.length + ' งวด วิธีเติมตามเป้าจะเติมเงินให้พอร์ตโตตามเส้นที่ตั้งไว้ งวดที่พอร์ตโตเกินเป้าจะไม่ซื้อ และเติมไม่เกิน 3 เท่าของงวดปกติ</p>');
      var ys = {}; m.r.value.forEach(function (v, i) { var y = G.closeDate(R.a + i).getUTCFullYear(); ys[y] = { p: m.r.invested[i], v: v }; }); var prev = { p: 0, v: 0 };
      put('r-year', table(['สิ้นปี (' + esc(m.name) + ')', 'ใส่ในปีนั้น', 'ใส่สะสม', 'มูลค่า', 'กำไรสะสม'], Object.keys(ys).map(function (y) { var c = ys[y], r = [+y + 543, money(c.p - prev.p), money(c.p), money(c.v), pc(c.p ? c.v / c.p - 1 : 0)]; prev = c; return r; }).reverse()));
    });
  };

  // ── เปรียบเทียบ ─────────────────────────────────────────────────
  T.compare = function () {
    need('m', 'tt', 'tu', 'dr'); var xs = ids(); CUR = raw('cur');
    return load(xs.map(function (x) { return x.id; }), CUR).then(function (L) {
      if (!L.list.length) throw new Error(noData(L.why));
      var R = range(L.list), M = numOf('m'), n = R.b - R.a + 1, rs = L.list.map(function (x) { var tr = G.totalReturn(x.s, R.a, R.b, { div: raw('dv'), divTax: taxOf(x) }), v = tr.map(function (y) { return y / tr[0]; }); return { x: x, id: x.id, name: label(x.id), v: v, st: G.stats(v, numOf('dr')) }; }), by = rs.slice().sort(function (p, q) { return q.st.total - p.st.total; }), best = by[0], calm = rs.slice().sort(function (p, q) { return q.st.dd.max - p.st.dd.max; })[0];
      say('<p>ลงทุน ' + money(M) + ' ตั้งแต่ ' + my(R.a) + ' (' + span(R.b - R.a) + ') ' + (rs.length > 1 ? '<b>' + esc(best.name) + '</b> ได้มากที่สุด ตอนนี้เป็น <b>' : esc(best.name) + ' ตอนนี้เป็น <b>') + money(M * (1 + best.st.total)) + '</b></p><p class="sm">' + (rs.length > 1 ? (calm === best ? 'และลงจากจุดสูงสุดน้อยกว่าตัวอื่นด้วย (' + pct(best.st.dd.max, 0) + ')' : 'แต่เคยลงจากจุดสูงสุดถึง ' + pct(best.st.dd.max, 0) + ' ตัวที่ลงน้อยที่สุดคือ ' + esc(calm.name) + ' (' + pct(calm.st.dd.max, 0) + ')') : 'เคยลงจากจุดสูงสุด ' + pct(best.st.dd.max, 0)) + '</p>' + tiles(by.slice(0, 4).map(function (r) { return [dot(r.id).replace('class="d"', 'class="d" ') + esc(r.name), money(M * (1 + r.st.total)), pct(r.st.cagr) + ' ต่อปี']; })) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : '') + failNote(L.why));
      tabs('r-chart', [['v', 'มูลค่า'], ['l', 'สเกลเปอร์เซ็นต์'], ['d', 'ลงจากจุดสูงสุด']], function (k, el) {
        var dd = k === 'd';
        lines(el, { n: n, x: function (i) { return my(R.a + i); }, tip: function (i) { return dmy(R.a + i); }, log: k === 'l', zero: dd, fmt: dd ? pct : money, axis: dd ? function (v) { return pct(v, 0); } : short, label: 'เปรียบเทียบมูลค่าตามเวลา', series: rs.map(function (r) { var pk = 0; return { name: r.name, color: color(r.id), v: dd ? r.v.map(function (y) { pk = Math.max(pk, y); return y / pk - 1; }) : r.v.map(function (y) { return y * M; }) }; }) });
        if (k === 'l') el.insertAdjacentHTML('beforeend', '<p>สเกลนี้ระยะเท่ากันคือเปอร์เซ็นต์เท่ากัน เหมาะกับการเทียบสินทรัพย์ที่โตต่างกันมาก</p>');
      }, (1 + best.st.total) / (1 + by[by.length - 1].st.total) > 8 ? 'l' : 'v');
      put('r-stat', table(['', 'รวม', 'ต่อปี', 'ผันผวน', 'ลงหนักสุด', 'ใช้เวลาฟื้น', 'ต่อความเสี่ยง'], rs.map(function (r) { var s = r.st, dd = s.dd, rec = dd.max === 0 ? 0 : dd.back < 0 ? Infinity : dd.back - dd.peak; return [dot(r.id) + esc(r.name), { h: pc(s.total), v: s.total }, { h: pct(s.cagr), v: s.cagr }, { h: pct(s.vol), v: s.vol }, { h: pct(s.dd.max), v: s.dd.max }, { h: rec === Infinity ? 'ยังไม่ฟื้น' : rec ? span(rec) : '–', v: rec === Infinity ? 1e9 : rec }, { h: isFinite(s.sharpe) ? nf(s.sharpe, 2) : '–', v: s.sharpe }]; }), true) + '<p>ใช้เวลาฟื้นนับจากจุดสูงสุดก่อนลง จนราคากลับมาถึงจุดเดิม</p>');
      csvBtn(slot('r-stat'), 'compare.csv', function () { return [['สัปดาห์'].concat(rs.map(function (r) { return r.name; }))].concat(rs[0].v.map(function (_, i) { return [G.isoOf(G.closeDate(R.a + i))].concat(rs.map(function (r) { return (r.v[i] * M).toFixed(2); })); })); });
      if (rs.length > 1) { scatter(slot('r-risk'), rs.map(function (r) { return { x: r.st.vol, y: r.st.cagr, name: r.name, color: color(r.id) }; })); } else hide('r-risk');
      var H = +raw('h'), hw = rs.map(function (r) { var lo = r.x.s.w0, hi = G.end(r.x.s), tr = G.totalReturn(r.x.s, lo, hi, { div: raw('dv'), divTax: taxOf(r.x) }), w = G.windows(tr, H); return { r: r, w: w, from: lo }; }), ok = hw.filter(function (z) { return z.w.length > 12; });
      if (ok.length) {
        var mn = Math.min.apply(null, ok.map(function (z) { return G.quant(z.w, 0); }).concat(0)), mx = Math.max.apply(null, ok.map(function (z) { return Math.min(G.quant(z.w, 1), 1.5); })), pos = function (v) { return Math.max(0, Math.min(100, (Math.min(v, mx) - mn) / (mx - mn) * 100)); };
        put('r-hold', table(['', 'แย่สุด', 'ค่ากลาง', 'ดีสุด', 'ครั้งที่ขาดทุน', 'จากแย่สุดถึงดีสุด'], hw.map(function (z) { if (z.w.length <= 12) return [dot(z.r.id) + esc(z.r.name), 'ข้อมูลไม่พอ', '', '', '', '']; var a = G.quant(z.w, 0), m = G.quant(z.w, 0.5), b = G.quant(z.w, 1), l = z.w.filter(function (v) { return v < 0; }).length / z.w.length; return [dot(z.r.id) + esc(z.r.name) + '<br><span style="font-weight:400;font-size:13px;color:var(--muted)">ตั้งแต่ ' + my(z.from) + '</span>', pc(a), pc(m), pc(b), pct(l, 0), '<span style="display:block;position:relative;min-width:140px;height:14px;border-radius:7px;background:var(--bg)"><i style="position:absolute;top:0;bottom:0;border-radius:7px;opacity:.5;background:' + color(z.r.id) + ';left:' + pos(a) + '%;width:' + Math.max(1, pos(b) - pos(a)) + '%"></i><i style="position:absolute;top:-2px;bottom:-2px;width:3px;background:#13151b;left:' + pos(m) + '%"></i><i style="position:absolute;top:-4px;bottom:-4px;width:1px;background:#6b7684;left:' + pos(0) + '%"></i></span>']; })) + '<p>ผลตอบแทนต่อปีของทุกช่วงถือ ' + H + ' ปี เส้นบางคือจุดคุ้มทุน แต่ละตัวใช้ข้อมูลทั้งหมดที่มี จึงเริ่มไม่พร้อมกัน</p>');
      } else put('r-hold', '<p>ไม่มีตัวไหนมีข้อมูลยาวพอสำหรับการถือ ' + H + ' ปี</p>');
      yearTable('r-year', rs, R.a);
      if (rs.length > 1) { var rr = rs.map(function (r) { return G.rets(r.v); }), low = null; var html = table([''].concat(rs.map(function (r) { return esc(r.name); })), rs.map(function (r, i) { return [dot(r.id) + esc(r.name)].concat(rs.map(function (q, j) { var c = i === j ? 1 : G.corr(rr[i], rr[j]); if (j > i && (!low || c < low.c)) low = { c: c, a: r.name, b: q.name }; return i === j ? '–' : { h: nf(c, 2), v: c, s: 'background:rgba(21,87,176,' + (Math.max(0, c) * 0.4).toFixed(2) + ')' }; })); })); put('r-corr', html + '<p>คู่ที่ขึ้นลงพร้อมกันน้อยที่สุดคือ ' + esc(low.a) + ' กับ ' + esc(low.b) + ' (' + nf(low.c, 2) + ')</p>'); } else hide('r-corr');
    });
  };

  // ── ทดสอบพอร์ต ──────────────────────────────────────────────────
  T.portfolio = function () {
    need('i', 'm', 'bd', 'fee', 'tt', 'tu', 'dr'); var xs = ids(), sum = xs.reduce(function (t, x) { return t + (x.n > 0 ? x.n : 0); }, 0); CUR = raw('cur'); wsum();
    if (!(sum > 0)) throw new Error('ใส่สัดส่วนของสินทรัพย์อย่างน้อยหนึ่งตัว'); xs = xs.filter(function (x) { return x.n > 0; }); if (!(numOf('i') + numOf('m') > 0)) throw new Error('ใส่เงินเริ่มต้นหรือเงินที่เติมทุกเดือน');
    return load(xs.map(function (x) { return x.id; }), CUR).then(function (L) {
      if (Object.keys(L.why).length) throw new Error('ดึงราคาของ ' + Object.keys(L.why).map(label).join(', ') + ' ไม่ได้ พอร์ตจึงไม่ครบ ลองใหม่หรือเอาตัวนั้นออก');
      var R = range(L.list), n = R.b - R.a + 1, wt = xs.map(function (x) { return x.n / sum; }), trs = L.list.map(function (x) { return G.totalReturn(x.s, R.a, R.b, { divTax: taxOf(x) }); }), plan = numOf('m') > 0 ? G.schedule({ from: R.a, to: R.b, start: R.start, stop: R.stop, freq: 'month', day: 1, amount: numOf('m'), initial: numOf('i') }) : [{ w: R.a, amt: numOf('i') }];
      if (plan[0].w > R.a) plan[0].w = R.a; // พอร์ตต้องมีเงินตั้งแต่สัปดาห์แรก ไม่งั้นดัชนีเริ่มช้ากว่ากราฟ
      var run = function (md) { return G.portfolio(trs, wt, { from: R.a, plan: plan, mode: md, band: numOf('bd'), fee: numOf('fee') }); }, NM = { none: 'ไม่ปรับ', quarter: 'ทุก 3 เดือน', year: 'ทุกปี', band: 'เมื่อหลุดเป้า ' + numOf('bd') + ' จุด' }, md = raw('rb'), r = run(md), st = G.stats(r.index, numOf('dr'));
      say('<p>พอร์ตนี้ใส่เงินรวม ' + money(r.put) + ' ตั้งแต่ ' + my(R.a) + ' ตอนนี้มี <b>' + money(r.end) + '</b></p>' + tiles([['กำไรหรือขาดทุน', '<span class="' + cls(r.end - r.put) + '">' + money(r.end - r.put) + '</span>', pct(r.gain) + ' ของเงินที่ใส่'], ['ผลตอบแทนพอร์ตต่อปี', pct(st.cagr), 'ไม่ขึ้นกับจังหวะเติมเงิน'], ['ความผันผวน', pct(st.vol), 'ต่อความเสี่ยง ' + nf(st.sharpe, 2)], ['ลงหนักสุด', pct(st.dd.max), st.dd.max < 0 ? (st.dd.back < 0 ? 'ยังไม่ฟื้น' : 'ใช้เวลาฟื้น ' + span(st.dd.back - st.dd.peak)) : '']]) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : ''));
      var X = function (i) { return my(R.a + i); }, TP = function (i) { return dmy(R.a + i); };
      tabs('r-chart', [['v', 'มูลค่าพอร์ต'], ['x', 'เทียบรายตัว'], ['d', 'ลงจากจุดสูงสุด']], function (k, el) {
        if (k === 'v') return lines(el, { n: n, x: X, tip: TP, zero: true, fmt: money, axis: short, label: 'มูลค่าพอร์ต', series: [{ name: 'พอร์ตนี้', color: '#1557b0', v: r.value, wide: 1 }, { name: 'เงินที่ใส่', color: '#13151b', v: r.invested, dash: 1 }] });
        var pk = {}, f = function (v, id) { if (k === 'x') return v.map(function (y) { return y / v[0] * 100; }); pk[id] = 0; return v.map(function (y) { pk[id] = Math.max(pk[id], y); return y / pk[id] - 1; }); };
        lines(el, { n: n, x: X, tip: TP, zero: k === 'd', log: k === 'x', fmt: k === 'x' ? function (v) { return nf(v, 0); } : pct, axis: k === 'x' ? short : function (v) { return pct(v, 0); }, label: 'พอร์ตเทียบสินทรัพย์แต่ละตัว', series: [{ name: 'พอร์ตนี้', color: '#13151b', v: f(r.index, 'p'), wide: 1 }].concat(L.list.map(function (x, i) { return { name: label(x.id), color: color(x.id), v: f(trs[i], x.id) }; })) });
        if (k === 'x') el.insertAdjacentHTML('beforeend', '<p>เริ่มที่ 100 เท่ากันทุกเส้น</p>');
      });
      var ms = ['none', 'quarter', 'year', 'band'].map(function (k) { var q = k === md ? r : run(k); return { k: k, q: q, s: G.stats(q.index, numOf('dr')) }; });
      put('r-reb', table(['', 'มีตอนนี้', 'ต่อปี', 'ผันผวน', 'ลงหนักสุด', 'จำนวนครั้ง', 'ค่าธรรมเนียมรวม'], ms.map(function (z) { return [NM[z.k] + (z.k === md ? ' (ที่เลือก)' : ''), money(z.q.end), pct(z.s.cagr), pct(z.s.vol), pct(z.s.dd.max), int(z.q.trades), money(z.q.fees)]; })));
      var pr = G.rets(r.index), vp = Math.pow(G.sd(pr), 2), avg = wt.map(function (_, k) { return G.mean(r.weights.map(function (w) { return w[k]; })); }), rk = L.list.map(function (x, k) { var a = G.rets(trs[k]); return vp ? avg[k] * G.corr(a, pr) * G.sd(a) * G.sd(pr) / vp : 0; }), ts = rk.reduce(function (a, b) { return a + b; }, 0) || 1, big = rk.indexOf(Math.max.apply(null, rk));
      put('r-share', table(['', 'เป้า', 'เฉลี่ยจริง', 'ส่วนของความเสี่ยง', 'ตอนนี้'], L.list.map(function (x, k) { return [dot(x.id) + esc(label(x.id)), pct(wt[k], 0), pct(avg[k], 0), { h: pct(rk[k] / ts, 0), v: rk[k], s: heat(-rk[k] / ts, 1) }, pct(r.weights[n - 1][k], 0)]; })) + (L.list.length > 1 ? '<p>' + esc(label(L.list[big].id)) + ' ถือเฉลี่ย ' + pct(avg[big], 0) + ' ของพอร์ต แต่เป็นที่มาของความเหวี่ยง ' + pct(rk[big] / ts, 0) + '</p>' : ''));
      if (xs.length > 1) lines(slot('r-drift'), { n: n, x: X, tip: TP, area: true, keep: true, h: 220, fmt: function (v) { return pct(v, 0); }, label: 'สัดส่วนของพอร์ตตามเวลา', series: L.list.map(function (x, k) { return { name: label(x.id), color: color(x.id), v: r.weights.map(function (w) { return w[k]; }) }; }) }); else hide('r-drift');
      yearTable('r-year', [{ name: 'พอร์ตนี้', v: r.index }].concat(L.list.map(function (x, i) { return { name: label(x.id), v: trs[i] }; })), R.a);
    });
  };

  // ── วางแผนเป้าหมาย ───────────────────────────────────────────────
  var fan = function (el, mc, months, extra, x) { var yrs = mc.bands.map(function (_, i) { return i; }), col = function (q) { return mc.bands.map(function (b) { return b[q]; }); }; lines(el, { n: yrs.length, x: x, zero: true, fmt: money, axis: short, label: 'ช่วงของเงินที่เป็นไปได้ในแต่ละปี', keep: true, bands: [{ lo: col(0), hi: col(4), color: '#1557b0', op: 0.13 }, { lo: col(1), hi: col(3), color: '#1557b0', op: 0.2 }], series: [{ name: 'ค่ากลาง', color: '#1557b0', v: col(2), wide: 1 }].concat(extra), extra: function (i) { return '<div><span>8 ใน 10 เส้นทาง</span><b>' + short(mc.bands[i][0]) + ' ถึง ' + short(mc.bands[i][4]) + '</b></div>'; } }); };
  T.goal = function () {
    var q = raw('q'), use = { m: ['g', 'n', 'y', 'r', 'v'], y: ['g', 'n', 'm', 'r', 'v'], r: ['g', 'n', 'm', 'y', 'v'], e: ['n', 'm', 'y', 'r', 'v'] }[q]; CUR = 'THB';
    ['m', 'y', 'r', 'g'].forEach(function (k) { fields[k][0].closest('.tf').hidden = use.indexOf(k) < 0; });
    var pull = Promise.resolve(), h = picks.h.get()[0];
    if (h && last === 'h') pull = load([h.id], 'THB').then(function (L) { if (!L.list.length) throw new Error('ดึงสถิติของ ' + label(h.id) + ' ไม่ได้'); var x = L.list[0], b = G.end(x.s), a = Math.max(x.s.w0, b - Math.round(20 * G.YEAR_W)), s = G.stats(G.totalReturn(x.s, a, b, { divTax: x.home === 'THB' ? 10 : 15 }), 0); setRaw('r', (Math.max(-20, Math.min(50, s.cagr * 100))).toFixed(1)); setRaw('v', Math.min(120, s.vol * 100).toFixed(1)); hNote = 'ใช้สถิติ ' + label(h.id) + ' ช่วง ' + my(a) + ' ถึง ' + my(b) + ' คิดเป็นเงินบาทหลังภาษีปันผล อนาคตอาจไม่เหมือนเดิม'; });
    if (!h) hNote = '';
    return pull.then(function () {
      need.apply(null, use.concat(['st', 'inf'])); var o = {}; ['g', 'n', 'm', 'y', 'r', 'v', 'st', 'inf'].forEach(function (k) { o[k] = numOf(k); }); var real = raw('tv') === 'real', f = function (m, y, r) { return G.future({ now: o.n, monthly: m, months: Math.round(y * 12), rate: r, step: o.st }).end; }, tgt = function (y) { return real ? o.g * Math.pow(1 + o.inf / 100, y) : o.g; }, line;
      if (q === 'm') { o.m = G.solve(function (m) { return f(m, o.y, o.r) - tgt(o.y); }, 0, Math.max(1, tgt(o.y))); line = o.m <= 0 ? 'เงินที่มีอยู่น่าจะโตถึงเป้าเองใน ' + o.y + ' ปี ถ้าได้ผลตอบแทนตามที่คาด' : 'ต้องออมเดือนละ <b>' + money(Math.ceil(o.m / 10) * 10) + '</b> เป็นเวลา ' + o.y + ' ปี' + (o.st ? ' และเพิ่มปีละ ' + o.st + '%' : ''); }
      else if (q === 'y') { var hit = 0; for (var i = 1; i <= 720 && !hit; i++) if (f(o.m, i / 12, o.r) >= tgt(i / 12)) hit = i; if (!hit) throw new Error('ด้วยเงินและผลตอบแทนนี้ ยังไม่ถึงเป้าแม้ออม 60 ปี ลองเพิ่มเงินออมหรือลดเป้า'); o.y = hit / 12; line = 'จะถึงเป้าในอีก <b>' + span(o.y * G.YEAR_W) + '</b> ถ้าได้ผลตอบแทนตามที่คาด'; }
      else if (q === 'r') { o.r = G.solve(function (r) { return f(o.m, o.y, r) - tgt(o.y); }, -20, 100); if (isNaN(o.r)) throw new Error('ต้องได้ผลตอบแทนเกินปีละ 100% ซึ่งไม่สมเหตุผล ลองเพิ่มเงินออมหรือเวลา'); line = o.r <= 0 ? 'ถึงเป้าได้แม้พอร์ตไม่โตเลย' + (o.r < -0.05 ? ' หรือขาดทุนปีละ ' + nf(-o.r, 1) + '%' : '') : 'ต้องได้ผลตอบแทนปีละ <b>' + nf(o.r, 1) + '%</b> ติดต่อกัน ' + o.y + ' ปี' + (o.r > 12 ? ' ซึ่งสูงมาก แผนที่พึ่งตัวเลขนี้เสี่ยงไม่ถึงเป้า' : ''); }
      else line = 'อีก ' + o.y + ' ปีจะมีราว <b>' + money(f(o.m, o.y, o.r)) + '</b>' + (o.inf ? ' เทียบเป็นค่าเงินวันนี้ราว ' + money(f(o.m, o.y, o.r) / Math.pow(1 + o.inf / 100, o.y)) : '');
      var months = Math.max(12, Math.round(o.y * 12)), F = G.future({ now: o.n, monthly: o.m, months: months, rate: o.r, step: o.st }), sim = function (m) { return G.monteCarlo({ now: o.n, months: months, rate: o.r, vol: o.v, flow: function (i) { return m * Math.pow(1 + o.st / 100, Math.floor(i / 12)); } }); }, mc = sim(o.m), goal = tgt(months / 12), prob = function (z) { return z.ends.filter(function (e) { return e >= goal; }).length / z.ends.length; }, p = prob(mc), ts = [['ใส่เงินรวม', money(F.put), 'รวมเงินที่มีอยู่แล้ว'], ['ส่วนที่งอกมา', money(F.end - F.put), 'ถ้าได้ตามที่คาดทุกปี']];
      if (q !== 'e') { ts.unshift(['โอกาสถึงเป้า', pct(p, 0), 'จาก 1,000 เส้นทาง']); if (real && o.inf) ts.push(['เป้าในปีนั้น', money(goal), 'ปรับเงินเฟ้อปีละ ' + o.inf + '%']); if (q === 'm' && p < 0.8 && o.v > 0) { var m80 = G.solve(function (m) { return prob(sim(m)) - 0.8; }, o.m, Math.max(o.m * 6, 1000)); if (isFinite(m80)) ts.push(['ถ้าอยากมั่นใจ 80%', money(Math.ceil(m80 / 10) * 10), 'ต่อเดือน']); } }
      else ts.unshift(['8 ใน 10 เส้นทาง', short(G.quant(mc.ends, 0.1)) + ' ถึง ' + short(G.quant(mc.ends, 0.9)), 'บาท จาก 1,000 เส้นทาง']);
      say('<p>' + line + '</p>' + tiles(ts) + (hNote ? '<p class="sm">' + esc(hNote) + '</p>' : ''));
      var yr0 = new Date().getFullYear() + 543, pts = mc.bands.map(function (_, i) { return F.puts[i * 12]; });
      fan(slot('r-chart'), mc, months, [{ name: 'เงินที่ใส่', color: '#13151b', v: pts, dash: 1 }].concat(q === 'e' ? [] : [{ name: 'เป้าหมาย', color: '#c26a00', v: mc.bands.map(function (_, i) { return tgt(i); }), dash: 1 }]), function (i) { return 'ปี ' + (yr0 + i); });
      if (q === 'e' || q === 'y') hide('r-table'); else { var ys = [-5, 0, 5, 10].map(function (d) { return Math.round(o.y) + d; }).filter(function (y) { return y >= 1 && y <= 60; }), rs = [-2, -1, 0, 1, 2].map(function (d) { return Math.round((o.r + d) * 10) / 10; }); put('r-table', table(['ผลตอบแทนต่อปี'].concat(ys.map(function (y) { return y + ' ปี'; })), rs.map(function (r) { return [nf(r, 1) + '%'].concat(ys.map(function (y) { return money(G.solve(function (m) { return f(m, y, r) - tgt(y); }, 0, Math.max(1, tgt(y)))); })); }))); }
    });
  };
  var hNote = '', last = null;

  // ── เกษียณ ─────────────────────────────────────────────────────
  T.retire = function () {
    need('n', 'm', 'pn', 'y', 'r', 'v', 'inf', 'c'); CUR = 'THB'; var o = { now: numOf('n'), spend: numOf('m'), pension: numOf('pn'), years: Math.round(numOf('y')), rate: numOf('r'), vol: numOf('v'), infl: numOf('inf') }, R = G.retire(o), sure = numOf('c') / 100;
    var lite = function (x) { return G.retire(Object.assign({}, o, { runs: 500 }, x)).success; }, safe = 0, hiS = o.now / 12 + o.pension + 1, netY = Math.max(0, o.spend - o.pension) * 12;
    for (var it = 0; it < 14; it++) { var mid = (safe + hiS) / 2; if (lite({ spend: mid }) >= sure) safe = mid; else hiS = mid; }
    safe = Math.floor(safe / 100) * 100;
    var when = R.deadAt.length ? G.quant(R.deadAt, 0.5) / 12 : NaN;
    say('<p>ใช้เดือนละ ' + money(o.spend) + ' มีโอกาส <b>' + pct(R.success, 0) + '</b> ที่เงินจะพอใช้ครบ ' + o.years + ' ปี</p>' + tiles([['ใช้ได้มากสุดต่อเดือน', money(safe), 'ถ้าอยากมั่นใจ ' + numOf('c') + '%'], ['ปีแรกใช้', pct(netY / o.now), 'ของเงินทั้งก้อน'], ['เงินที่เหลือปีสุดท้าย', money(G.quant(R.ends, 0.5) / Math.pow(1 + o.infl / 100, o.years)), 'ค่ากลาง คิดเป็นค่าเงินวันแรก'], ['ถ้าเงินหมดก่อน', isFinite(when) ? 'ราวปีที่ ' + Math.max(1, Math.round(when)) : 'ไม่พบ', isFinite(when) ? 'ค่ากลางของ ' + int(R.deadAt.length) + ' เส้นทางที่เงินหมด' : 'ใน 1,000 เส้นทาง']]));
    fan(slot('r-chart'), R, o.years * 12, [], function (i) { return i ? 'ปีที่ ' + i : 'วันแรก'; });
    var sp = [0.7, 0.85, 1, 1.15, 1.3].map(function (k) { return Math.round(o.spend * k / 500) * 500; }).filter(function (v, i, a) { return v > 0 && a.indexOf(v) === i; }), rt = [-2, -1, 0, 1, 2].map(function (d) { return Math.round((o.rate + d) * 10) / 10; });
    // ตาราง 25 ช่องจำลองใหม่ทุกช่อง — ให้ผลหลักขึ้นจอก่อน
    var me = seq; return new Promise(function (ok) { setTimeout(ok, 30); }).then(function () { if (me !== seq) return; put('r-table', table(['ใช้ต่อเดือน'].concat(rt.map(function (r) { return 'ได้ปีละ ' + nf(r, 1) + '%'; })), sp.map(function (s) { return [money(s)].concat(rt.map(function (r) { var v = s === o.spend && r === o.rate ? R.success : lite({ spend: s, rate: r }); return { h: pct(v, 0), v: v, s: heat(v - 0.7, v > 0.7 ? 0.3 : 0.7) }; })); }))); });
  };

  // ── ปันผล ──────────────────────────────────────────────────────
  T.dividend = function () {
    need('g', 'tt', 'tu', 'ct'); var xs = ids().filter(function (x) { return x.n > 0; }); CUR = 'THB'; if (!xs.length) throw new Error('ใส่จำนวนหุ้นอย่างน้อยหนึ่งตัว');
    return load(xs.map(function (x) { return x.id; }), 'THB').then(function (L) {
      if (!L.list.length) throw new Error(noData(L.why));
      var mon = MON.map(function () { return { t: 0, by: [] }; }), th = 0, rows = L.list.map(function (x) {
        var q = xs.filter(function (z) { return z.id === x.id; })[0].n, hi = G.end(x.s), dv = x.s.d.filter(function (d) { return d[0] > hi - 52; }), per = dv.reduce(function (t, d) { return t + d[1]; }, 0), keep = 1 - taxOf(x) / 100, old = x.s.d.filter(function (d) { return d[0] > hi - 104 && d[0] <= hi - 52; }).reduce(function (t, d) { return t + d[1]; }, 0);
        dv.forEach(function (d) { var m = G.closeDate(d[0]).getUTCMonth(), v = d[1] * q * keep; mon[m].t += v; mon[m].by.push([x.id, v]); }); if (x.home === 'THB') th += per * q;
        return { id: x.id, q: q, val: q * G.px(x.s, hi), gross: per * q, net: per * q * keep, n: dv.length, chg: old > 0 ? per / old - 1 : NaN };
      }), sum = function (k) { return rows.reduce(function (t, r) { return t + r[k]; }, 0); }, V = sum('val'), net = sum('net'), goal = numOf('g') * 12, y = net / V;
      say('<p>ได้ปันผลหลังภาษีปีละ <b>' + money(net) + '</b> เฉลี่ยเดือนละ ' + money(net / 12) + '</p>' + (goal > 0 ? '<p class="sm">' + (net >= goal ? 'ถึงเป้าเดือนละ ' + money(goal / 12) + ' แล้ว' : 'ได้ ' + pct(net / goal, 0) + ' ของเป้า' + (y > 0 ? ' ถ้าถือสัดส่วนเดิม ต้องมีหุ้นรวม ' + money(goal / y) + ' หรือเพิ่มอีก ' + money(goal / y - V) : '')) + '</p>' : '') + tiles([['มูลค่าหุ้นรวม', money(V)], ['อัตราปันผลหลังภาษี', pct(y, 2), 'ก่อนภาษี ' + pct(sum('gross') / V, 2)], ['ภาษีที่ถูกหัก', money(sum('gross') - net), 'ต่อปี'], ['เดือนที่ไม่มีปันผล', mon.filter(function (m) { return !m.t; }).length + ' เดือน']]) + failNote(L.why));
      columns(slot('r-chart'), { label: 'ปันผลหลังภาษีแยกตามเดือน', fmt: short, bars: mon.map(function (m, i) { return { x: MON[i], v: m.t, color: '#1557b0', tip: '<b>' + MON[i] + ' ' + money(m.t) + '</b>' + m.by.map(function (b) { return '<div><span>' + esc(label(b[0])) + '</span><b>' + money(b[1]) + '</b></div>'; }).join('') }; }) });
      put('r-table', table(['', 'มูลค่า', 'ปันผลหลังภาษี', 'อัตราหลังภาษี', 'จ่ายปีละ', 'เทียบปีก่อน'], rows.map(function (r) { return ['<a href="/' + encodeURIComponent(r.id) + '" style="color:inherit">' + esc(r.id) + '</a>', { h: money(r.val), v: r.val }, { h: money(r.net), v: r.net }, { h: pct(r.net / r.val, 2), v: r.net / r.val }, { h: r.n ? r.n + ' ครั้ง' : 'ไม่จ่าย', v: r.n }, { h: isFinite(r.chg) ? pc(r.chg) : '–', v: r.chg }]; }), true) + '<p>หุ้นสหรัฐคิดเป็นบาทด้วยค่าเงินของสัปดาห์ที่ขึ้น XD การเทียบปีก่อนจึงรวมผลของค่าเงิน</p>' + rows.filter(function (r) { return r.chg > 0.5; }).map(function (r) { return '<p><b>' + esc(r.id) + '</b> จ่ายมากกว่าปีก่อน ' + pct(r.chg, 0) + ' อาจมีปันผลพิเศษที่ปีหน้าไม่ได้อีก อย่านับเป็นรายได้ประจำ</p>'; }).join(''));
      if (th > 0) { var c = G.thaiDividend(th, numOf('ct'), +raw('mg')), df = c.filed - c.final; put('r-credit', table(['ปันผลหุ้นไทยก่อนภาษี ' + money(th), 'เหลือสุทธิ'], [['ให้หัก 10% แล้วจบ', money(c.final)], ['ยื่นรวม ใช้เครดิต ' + money(c.credit), money(c.filed)]]) + '<p>' + (Math.abs(df) < 1 ? 'สองทางได้เท่ากัน' : (df > 0 ? 'ยื่นรวมได้มากกว่าราว ' : 'ให้หัก 10% แล้วจบได้มากกว่าราว ') + '<b>' + money(Math.abs(df)) + '</b> ต่อปี') + '</p>'); } else hide('r-credit');
    });
  };

  // ── ราคานี้คาดหวังอะไร ────────────────────────────────────────────
  T.expect = function () {
    var id = (picks.s.get()[0] || {}).id;
    return stocks().catch(function () { return null; }).then(function () {
      var s = byId[id]; CUR = s && s[2] === 'TH' ? 'THB' : 'USD';
      if (s && filled !== id) {
        var fresh = filled !== null || !['px', 'eps', 'd', 'pe'].some(function (k) { return fromUrl[k] != null; }), eps = s[4] > 0 ? s[3] / s[4] : null, v = { px: s[3], eps: eps && eps.toFixed(2), d: s[5] != null ? (s[3] * s[5] / 100).toFixed(2) : 0, pe: s[4] > 0 ? s[4].toFixed(1) : '' };
        Object.keys(v).forEach(function (k) { auto[k] = String(v[k] == null ? '' : v[k]); if (fresh || fromUrl[k] == null) setRaw(k, auto[k]); }); filled = id;
      }
      if (s && !(s[4] > 0) && !raw('eps')) throw new Error(id + ' ไม่มี P/E ที่ใช้ได้ในรายงาน อาจเพราะขาดทุน หน้านี้ใช้กับบริษัทที่มีกำไร ถ้าทราบกำไรระดับปกติให้ใส่เองในช่องกำไรต่อหุ้น');
      if (!s && !raw('px')) throw new Error('เลือกหุ้นก่อน หรือใส่ราคา กำไร และ P/E เอง');
      need('px', 'eps', 'd', 'pe', 'r', 'y'); var o = { px: numOf('px'), eps: numOf('eps'), dps: numOf('d'), years: Math.round(numOf('y')) }, r = numOf('r'), pe = numOf('pe'); if (!(o.eps > 0 && pe > 0 && o.px > 0)) throw new Error('ราคา กำไรต่อหุ้น และ P/E ต้องมากกว่า 0');
      var g = G.impliedGrowth(o, r, pe), grow = s ? s[6] : null, nm = s ? esc(id) : 'หุ้นนี้', flat = G.irrOfCase(o, 0, pe); if (isNaN(g)) throw new Error('หาอัตราโตที่สมเหตุผลไม่ได้จากตัวเลขชุดนี้ ลองปรับ P/E ตอนขายหรือผลตอบแทนที่อยากได้');
      say('<p>ซื้อ ' + nm + ' ที่ ' + price(o.px) + ' และอยากได้ปีละ ' + r + '% กำไรต้อง' + (g >= 0 ? 'โตปีละ <b>' : 'ไม่ลดเกินปีละ <b>') + nf(Math.abs(g), 1) + '%</b> ติดต่อกัน ' + o.years + ' ปี</p>' + (grow != null ? '<p class="sm">รายได้ของบริษัทเคยโตเฉลี่ยปีละ ' + nf(grow, 1) + '% ในงบที่เว็บเก็บไว้ ' + (g > grow + 3 ? 'ราคานี้จึงคาดหวังมากกว่าที่เคยทำได้' : g < grow - 3 ? 'ราคานี้จึงคาดหวังน้อยกว่าที่เคยทำได้' : 'ใกล้เคียงกับที่ราคานี้คาดหวัง') + ' รายได้กับกำไรอาจโตไม่เท่ากัน</p>' : '') + tiles([['P/E วันนี้', nf(o.px / o.eps, 1) + ' เท่า', 'ใช้ ' + nf(pe, 1) + ' เท่าตอนขาย'], ['กำไรต่อหุ้นปีที่ ' + o.years, price(o.eps * Math.pow(1 + g / 100, o.years)), 'จาก ' + price(o.eps) + ' วันนี้'], ['ถ้ากำไรไม่โตเลย', pct(flat), 'ผลตอบแทนต่อปี']].concat(s && s[7] ? [['มูลค่าเหมาะสมในรายงาน', price(s[7]), '<a href="/' + encodeURIComponent(id) + '">อ่านรายงาน ' + nm + '</a>']] : [])));
      var gs = [-5, 0, 5, 10, 15, 20, 25, 30], ps = [0.5, 0.75, 1, 1.25, 1.5].map(function (k) { return Math.round(pe * k * 10) / 10; });
      put('r-table', table(['กำไรโตต่อปี'].concat(ps.map(function (p) { return 'P/E ' + nf(p, 1); })), gs.map(function (x) { return [x + '%'].concat(ps.map(function (p) { var v = G.irrOfCase(o, x, p); return { h: pct(v), v: v, s: heat(v - r / 100, 0.25) }; })); })) + '<p>ช่องสีเขียวได้ถึง ' + r + '% ต่อปีตามที่อยากได้ ช่องสีแดงได้ไม่ถึง</p>');
      var N = o.years + 1, path = function (k) { return Array.apply(null, Array(N)).map(function (_, i) { return o.eps * Math.pow(1 + k / 100, i); }); }, y0 = new Date().getFullYear() + 543;
      lines(slot('r-chart'), { n: N, x: function (i) { return i ? 'ปี ' + (y0 + i) : 'วันนี้'; }, zero: true, fmt: price, axis: function (v) { return nf(v, v < 10 ? 1 : 0); }, label: 'กำไรต่อหุ้นที่ราคานี้ต้องการ', series: [{ name: 'ที่ราคานี้ต้องการ', color: '#1557b0', v: path(g), wide: 1 }].concat(grow != null && Math.abs(grow) < 60 ? [{ name: 'ถ้ากำไรโตเท่าที่รายได้เคยโต', color: '#c26a00', v: path(grow) }] : [], [{ name: 'กำไรคงที่', color: '#6b7684', v: path(0), dash: 1 }]) });
    });
  };
  var filled = null;

  // ── ถัวเฉลี่ยและขนาดการซื้อ ─────────────────────────────────────────
  T.position = function () {
    need('q', 'av', 'ap', 'aq', 'tg', 'fee', 'cp', 'rk', 'en', 'sl', 'tp', 'mx', 'lt'); CUR = 'THB'; var p2 = function (v) { return isFinite(v) ? nf(v, 2) : '–'; };
    var o = { qty: numOf('q'), avg: numOf('av'), addPx: numOf('ap'), addQty: numOf('aq'), fee: numOf('fee') }; if (!(o.qty + o.addQty > 0 && o.addPx > 0)) throw new Error('ใส่จำนวนหุ้นและราคาที่จะซื้อเพิ่ม');
    var a = G.average(o), was = o.qty ? o.addPx / o.avg - 1 : NaN, up = a.even / o.addPx - 1, more = G.addToReach(o, numOf('tg')), z = G.sizing({ capital: numOf('cp'), risk: numOf('rk'), entry: numOf('en'), stop: numOf('sl'), target: numOf('tp'), maxPct: numOf('mx'), lot: numOf('lt'), fee: o.fee });
    say('<p>ซื้อเพิ่ม ' + int(o.addQty) + ' หุ้นที่ ' + p2(o.addPx) + ' ต้นทุนเฉลี่ยเปลี่ยนจาก ' + p2(o.avg) + ' เป็น <b>' + p2(a.avg) + '</b></p>' + (z ? '<p class="sm">ถ้ายอมขาดทุนครั้งละ ' + numOf('rk') + '% ของเงินลงทุน ควรซื้อไม่เกิน <b>' + int(z.qty) + ' หุ้น</b></p>' : ''));
    put('r-avg', table(['', 'ก่อนซื้อเพิ่ม', 'หลังซื้อเพิ่ม'], [['จำนวนหุ้น', int(o.qty), int(a.qty)], ['ต้นทุนเฉลี่ย', p2(o.avg), p2(a.avg)], ['เงินที่อยู่ในหุ้นนี้', int(o.qty * o.avg), int(a.cost)], ['กำไรหรือขาดทุนที่ราคาซื้อเพิ่ม', pc(was), pc(a.now / a.cost)], ['ต้องขึ้นอีกจึงคุ้มทุน', pct(o.avg / (1 - o.fee / 100) / o.addPx - 1), pct(up)]]) + '<p>ราคาคุ้มทุนหลังค่าธรรมเนียมขายคือ <b>' + p2(a.even) + '</b> ' + (isFinite(more) && more > 0 ? 'ถ้าอยากให้ต้นทุนเหลือ ' + p2(numOf('tg')) + ' ต้องซื้อเพิ่ม <b>' + int(Math.ceil(more)) + ' หุ้น</b> ใช้เงินราว ' + int(Math.ceil(more) * o.addPx * (1 + o.fee / 100)) : 'ต้นทุน ' + p2(numOf('tg')) + ' ทำไม่ได้ด้วยการซื้อที่ราคานี้ เพราะต้นทุนใหม่จะอยู่ระหว่างต้นทุนเดิมกับราคาที่ซื้อเพิ่มเสมอ') + '</p>');
    if (z) put('r-size', table(['ตามตัวเลขที่ใส่', 'ผล'], [['จำนวนที่ควรซื้อ', '<b>' + int(z.qty) + ' หุ้น</b>'], ['ใช้เงิน', int(z.money) + ' (' + pct(z.money / numOf('cp'), 1) + ')'], ['ขาดทุนถ้าถึงจุดตัด', int(z.lose) + ' (' + pct(z.lose / numOf('cp'), 2) + ')'], ['กำไรที่หวังต่อความเสี่ยง 1 ส่วน', isFinite(z.reward) ? nf(z.reward, 1) + ' ส่วน' : 'ราคาเป้าต้องสูงกว่าราคาซื้อ'], ['ต้องถูกอย่างน้อยกี่ครั้งใน 100 จึงเท่าทุน', isFinite(z.reward) && z.reward > 0 ? int(100 / (1 + z.reward)) : '–']]) + '<p>' + (z.qty === 0 ? 'ความเสี่ยงที่ยอมรับน้อยกว่าการซื้อขั้นต่ำหนึ่งครั้ง' : z.capped ? 'จำนวนนี้ถูกจำกัดด้วยเพดานถือตัวเดียวไม่เกิน ' + numOf('mx') + '%' : 'จำนวนนี้ถูกจำกัดด้วยเงินที่ยอมขาดทุน') + '</p>'); else put('r-size', '<p>ราคาที่จะตัดขาดทุนต้องต่ำกว่าราคาซื้อ</p>');
    var top = Math.max(o.qty * 3, o.addQty * 1.5, 100), n = 61, av = [], bk = []; for (var i = 0; i < n; i++) { var c = G.average(Object.assign({}, o, { addQty: top * i / (n - 1) })); av.push(i || o.qty ? c.avg : NaN); bk.push(o.addPx); }
    lines(slot('r-chart'), { n: n, x: function (i) { return int(top * i / (n - 1)); }, tip: function (i) { return 'ซื้อเพิ่ม ' + int(top * i / (n - 1)) + ' หุ้น'; }, fmt: p2, axis: p2, label: 'ต้นทุนเฉลี่ยตามจำนวนที่ซื้อเพิ่ม', series: [{ name: 'ต้นทุนเฉลี่ย', color: '#1557b0', v: av, wide: 1 }, { name: 'ราคาที่ซื้อเพิ่ม', color: '#c26a00', v: bk, dash: 1 }] });
  };

  // ── วงจรคำนวณ ────────────────────────────────────────────────────
  var seq = 0, timer;
  function run() {
    var me = ++seq; if ($('custom')) $('custom').hidden = raw('p') !== 'x'; all('[data-cur]').forEach(function (i) { i.textContent = raw('cur') === 'USD' ? '$' : '฿'; });
    history.replaceState(null, '', location.pathname + query()); out.classList.add('busy'); charts = charts.filter(function (c) { return c.el.isConnected; });
    var fail = function (e) { if (me !== seq) return; out.classList.remove('busy'); all('.tcard', out).forEach(function (c) { c.hidden = true; }); say('<p class="terr">' + esc(e && e.message && !/undefined|function|JSON|fetch/i.test(e.message) ? (e.message === 'busy' ? 'เรียกข้อมูลถี่เกินไป รอหนึ่งนาทีแล้วลองใหม่' : e.message === 'down' || e.message === 'none' ? 'ดึงข้อมูลไม่ได้ในตอนนี้ ลองใหม่อีกครั้งในอีกสักครู่' : e.message) : 'คำนวณไม่สำเร็จ ลองเปลี่ยนตัวเลขหรือโหลดหน้าใหม่') + '</p>'); if (window.console) console.warn(e); };
    // ผลที่ช้ากว่าการแก้ครั้งใหม่ต้องไม่ทับ: load() รอเน็ตอยู่ → ตรวจ seq ก่อนวาด
    var real = load; try { load = function (a, b) { return real(a, b).then(function (x) { if (me !== seq) return new Promise(function () {}); return x; }); }; var p = T[tool](); load = real; Promise.resolve(p).then(function () { if (me === seq) { out.classList.remove('busy'); last = null; history.replaceState(null, '', location.pathname + query()); } }, fail); } catch (e) { load = real; fail(e); }
  }
  function changed(k) { last = k; clearTimeout(timer); timer = setTimeout(run, 220); }
  all('.tpick').forEach(picker); weights();
  if (document.querySelector('.tpick')) stocks().then(function () { Object.keys(picks).forEach(function (k) { picks[k].draw(); }); }, function () {});
  root.addEventListener('input', function (e) {
    var w = e.target.dataset.w; if (w != null) { var xs = picks.s.get(), v = Number(e.target.value.replace(/,/g, '')); xs[+w].n = v > 0 ? v : 0; fields.s[0].value = xs.map(function (x) { return x.id + ':' + (x.n || 0); }).join(','); wsum(); return changed('s'); }
    if (e.target.dataset.k && e.target.type !== 'radio' && e.target.tagName !== 'SELECT') changed(e.target.dataset.k);
  });
  root.addEventListener('change', function (e) { if (e.target.dataset.k && (e.target.type === 'radio' || e.target.tagName === 'SELECT')) changed(e.target.dataset.k); if (e.target.type === 'text') pretty(e.target); });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) { fields.s[0].value = b.dataset.set; picks.s.draw(); weights(); changed('s'); }
    else if (b.id === 'wfix') { var xs = picks.s.get(), n = xs.length; xs.forEach(function (x, i) { x.n = i ? Math.floor(1000 / n) / 10 : Math.round((100 - Math.floor(1000 / n) / 10 * (n - 1)) * 10) / 10; }); picks.s.set(xs); changed('s'); }
    else if (b.id === 'reset') { filled = null; fromUrl = {}; auto = {}; Object.keys(defaults).forEach(function (k) { setRaw(k, defaults[k]); }); Object.keys(picks).forEach(function (k) { picks[k].draw(); }); weights(); run(); }
    else if (b.id === 'share') { var u = location.origin + location.pathname + query(), done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'คัดลอกลิงก์ผลนี้'; }, 1800); }; if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { done('คัดลอกแล้ว'); }, function () { window.prompt('คัดลอกลิงก์นี้', u); }); else window.prompt('คัดลอกลิงก์นี้', u); }
  });
  run();
})();
