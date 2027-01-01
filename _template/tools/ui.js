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
  var short = function (v, d) { var a = Math.abs(v), s = v < 0 ? '−' : ''; return s + (a >= 1e9 ? nf(a / 1e9, d || (a < 1e10 ? 1 : 0)) + ' พันล้าน' : a >= 1e6 ? nf(a / 1e6, d || (a < 1e7 ? 1 : 0)) + ' ล้าน' : a >= 1e3 ? nf(a / 1e3, d || (a < 1e4 && a % 1e3 ? 1 : 0)) + 'k' : nf(a, a < 10 && a % 1 ? 1 : 0)); };
  var pct = function (v, d) { return isFinite(v) ? nf(v * 100, d == null ? (Math.abs(v) >= 10 ? 0 : 1) : d) + '%' : '–'; };
  var cls = function (v) { return v > 0.00005 ? 'up' : v < -0.00005 ? 'dn' : ''; };
  var pc = function (v, d) { return '<span class="' + cls(v) + '">' + (v > 0.00005 ? '+' : '') + pct(v, d) + '</span>'; };
  var dmy = function (w) { var d = G.closeDate(w); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + (d.getUTCFullYear() + 543); };
  var xw = function (R) { return function (i) { return R.b - R.a < 60 ? dmy(R.a + i).replace(/ \d+$/, '') : my(R.a + i); }; };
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
  // ★ ค่าที่กรอกอยู่หลัง # เท่านั้น เบราว์เซอร์ไม่ส่งส่วนนี้ไปเซิร์ฟเวอร์ · #start? = มาจากฟอร์มหน้าแรก · ? = ลิงก์แบบเก่าและลิงก์ที่ส่งแค่ชื่อหุ้น
  var inHash = function () { var h = location.hash.replace(/^#(start\?)?/, ''); return h.indexOf('=') > 0 ? h : ''; };
  var fromHome = location.hash.indexOf('#start?') === 0, initial = inHash() || location.search.slice(1), showUrl = function (q) { history.replaceState(null, '', location.pathname + (q ? '#' + q : '')); };
  if (location.search || initial) showUrl(initial); // ย้ายก่อนโหลดข้อมูลใดๆ คำขอถัดไปจึงไม่มีตัวเลขติดไปกับที่อยู่ของหน้า
  var readState = function (q) {
    fromUrl = {}; new URLSearchParams(q).forEach(function (v, k) { if (Object.prototype.hasOwnProperty.call(fields, k) && v.length < 400) { fromUrl[k] = v; setRaw(k, v); } });
    // ค่าจากลิงก์ที่ไม่มีในตัวเลือก (radio) → กลับค่าเริ่มต้น
    Object.keys(fields).forEach(function (k) { if (fields[k][0].type === 'radio' && !raw(k)) setRaw(k, defaults[k]); fields[k].forEach(pretty); });
  };
  var has = function (k) { return new RegExp('(^|&)' + k + '=').test(initial); };
  readState(fields.ty && !fromHome && !has('ty') && Object.keys(fields).some(has) ? 'ty=2570&' + initial : initial);
  all('.tmore').forEach(function (d) { if (all('[data-k]', d).some(function (el) { return fromUrl[el.dataset.k] != null; })) d.open = true; });
  // ระบบเติมช่องไหนให้ เทียบกับค่าที่เติม ไม่เทียบกับค่าตั้งต้นของฟอร์ม · ช่องที่ลิงก์ระบุมาคงไว้ ไม่อย่างนั้นเปิดซ้ำแล้วได้ผลคนละตัว
  var bare = function (v) { return v.replace(/(\d),(?=\d{3})/g, '$1'); };
  // ปีภาษี (ty) ตั้งต้นเปลี่ยนเองทุกปี จึงใส่ในลิงก์เสมอเมื่อมีช่องอื่นด้วย · ลิงก์เก่าที่ไม่มี ty มาจากตอนค่าตั้งต้นคือ 2570
  var query = function () { var ks = Object.keys(fields).filter(function (k) { return auto[k] != null ? bare(raw(k)) !== bare(auto[k]) : fromUrl[k] != null || raw(k) !== defaults[k]; }); if (fields.ty && ks.length && ks.indexOf('ty') < 0) ks.unshift('ty'); var q = ks.map(function (k) { return k + '=' + encodeURIComponent(bare(raw(k))).replace(/%2C/g, ',').replace(/%3A/g, ':'); }); return q.join('&'); };
  var auto = {}; // ช่องที่ระบบเติมให้ตามหุ้น ไม่ต้องอยู่ในลิงก์

  // ── รายชื่อหุ้น + ช่องเลือก ──────────────────────────────────────────
  var STOCKS = null, byId = {}, stockReq = null;
  var stocks = function () { return stockReq || (stockReq = fetch('/data/tools.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { STOCKS = d; d.forEach(function (x) { byId[x[0]] = x; }); return d; }).catch(function (e) { stockReq = null; throw e; })); };
  var label = function (id) { return A[id] ? A[id].short : id; };
  var market = function (id) { return A[id] ? (id === '~SET50' ? 'TH' : 'US') : (byId[id] || [])[2] || 'US'; };
  // รายชื่อกองทุน (dist/data/funds.json จาก fund-pages.js toolData)
  var FUNDS = null, fundBy = {}, fundReq = null;
  var funds = function () { return fundReq || (fundReq = fetch('/data/funds.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { FUNDS = d; d.forEach(function (x) { fundBy[x[0]] = x; }); return d; }).catch(function (e) { fundReq = null; throw e; })); };
  var FT = { RMF: 'RMF', TESG: 'Thai ESG', TESGX: 'Thai ESGX', DIV: 'จ่ายปันผล', RED: 'ขายคืนอัตโนมัติ', HD: 'เน้นหุ้นปันผล', EQ: 'กองหุ้นทั่วไป' };
  var parseFund = function (v) { return v.toUpperCase().split(',').filter(function (x) { return /^[A-Z0-9-]{1,40}$/.test(x); }).map(function (x) { return { id: x, n: null }; }); };
  var FUNDC = '#874900', FOUR = [['●', '#1557b0'], ['■', '#965500'], ['▲', '#006b58'], ['◆', '#842d79']], picks = {}, colorOf = {};
  var color = function (id) { if (colorOf[id]) return colorOf[id]; var c = A[id] && A[id].color, used = Object.keys(colorOf).map(function (k) { return colorOf[k]; }); if (!c || used.indexOf(c) > -1) c = PAL.filter(function (x) { return used.indexOf(x) < 0; })[0] || PAL[used.length % PAL.length]; return (colorOf[id] = c); };
  var parse = function (v) { var seen = {}; return v.toUpperCase().split(',').map(function (x) { var p = x.trim().split(':'); return { id: p[0], n: p[1] === undefined ? null : Number(p[1]) }; }).filter(function (x) { return x.id && /^[~A-Z0-9.\-]{1,12}$/.test(x.id) && (x.id[0] !== '~' || A[x.id]) && !seen[x.id] && (seen[x.id] = 1); }); };
  var norm = function (s) { return s.toLowerCase().replace(/[\s\/.,()&'+–-]/g, ''); };

  function picker(box) {
    var k = box.dataset.pick, inp = $('p-' + k), list = $('l-' + k), chips = $('c-' + k), hid = fields[k][0], max = +box.dataset.max, only = box.dataset.only === 'stock', isF = box.dataset.only === 'fund', src = isF ? funds : stocks, hold = !!$('weights'), items = [], at = -1;
    var P = picks[k] = { get: function () { return (isF ? parseFund : parse)(hid.value).filter(function (x) { return !only || x.id[0] !== '~'; }).slice(0, max); }, set: function (xs) { hid.value = xs.map(function (x) { return x.id + (hold && x.n != null ? ':' + x.n : ''); }).join(','); draw(); if (hold) weights(); }, draw: draw };
    function draw() {
      chips.innerHTML = P.get().map(function (x, xi) { if (isF || tool === 'stockfund') { var fx = isF && fundBy[x.id], nm = isF ? (fx ? fx[1] : x.id) : x.id; return '<span style="--c:' + (max > 1 ? FOUR[xi][1] : isF ? FUNDC : '#1557b0') + '" title="' + esc(isF ? (fx ? fx[2] || '' : '') : (byId[x.id] || [])[1] || '') + '"' + (max > 1 ? ' class="mk"><b>' + FOUR[xi][0] + '</b> ' : '>') + esc(nm) + '<button type="button" data-x="' + esc(x.id) + '" aria-label="เอา ' + esc(nm) + ' ออก">×</button></span>'; } return '<span style="--c:' + color(x.id) + '" title="' + esc(A[x.id] ? A[x.id].name : (byId[x.id] || [])[1] || '') + '">' + esc(label(x.id)) + '<button type="button" data-x="' + esc(x.id) + '" aria-label="เอา ' + esc(label(x.id)) + ' ออก">×</button></span>'; }).join('');
      inp.disabled = max > 1 && P.get().length >= max; inp.placeholder = inp.disabled ? 'ครบ ' + max + (isF ? ' กองแล้ว' : ' ตัวแล้ว') : inp.dataset.ph || (inp.dataset.ph = inp.placeholder);
    }
    function close() { list.hidden = true; at = -1; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
    function show() {
      var q = norm(inp.value), have = P.get().map(function (x) { return x.id; }), rs = [];
      if (isF) {
        if (FUNDS && q) { var fr = function (x) { var s = norm(x[1]); return s === q ? 0 : s.indexOf(q) === 0 ? 1 : s.indexOf(q) > 0 ? 2 : 3; }; rs = FUNDS.filter(function (x) { return have.indexOf(x[0]) < 0 && norm(x[1] + '|' + (x[2] || '') + '|' + (x[3] || '')).indexOf(q) > -1; }).sort(function (a, b) { return fr(a) - fr(b) || a[1].length - b[1].length; }).slice(0, 40).map(function (x) { return { id: x[0], g: 'กองทุน', t: '<b>' + esc(x[1]) + '</b> ' + FT[x[4]] + ' · ' + esc(x[2] || '') + ' · ' + esc(x[3] || '') }; }); }
      } else {
      if (!only) Object.keys(A).forEach(function (id) { if (have.indexOf(id) < 0 && (!q || norm(A[id].name + A[id].short + id + A[id].yahoo).indexOf(q) > -1)) rs.push({ id: id, g: A[id].group, t: '<b>' + esc(A[id].short) + '</b> ' + esc(A[id].name) }); });
      if (STOCKS && q) {
        var hit = STOCKS.filter(function (x) { return have.indexOf(x[0]) < 0 && (norm(x[0]).indexOf(q) > -1 || norm(x[1]).indexOf(q) > -1); });
        var rank = function (x) { var s = norm(x[0]); return s === q ? 0 : s.indexOf(q) === 0 ? 1 : norm(x[1]).indexOf(q) === 0 ? 2 : 3; };
        hit.sort(function (a, b) { return rank(a) - rank(b) || a[0].length - b[0].length; });
        var hs = hit.slice(0, 30).map(function (x) { return { id: x[0], g: 'หุ้น', t: '<b>' + esc(x[0]) + '</b> ' + esc(x[1]) + (x[2] === 'TH' ? ' · ไทย' : ' · สหรัฐ') }; });
        var lead = rs.some(function (x) { return norm(A[x.id].short).indexOf(q) === 0 || norm(A[x.id].name).indexOf(q) === 0 || norm(x.id.slice(1)) === q; });
        rs = hs.length && (rank(hit[0]) === 0 || (rank(hit[0]) === 1 && !lead)) ? hs.concat(rs) : rs.concat(hs);
      }
      }
      // ตัวที่เลือกไว้แล้วไม่อยู่ในผลค้นหา: บอกว่ามีแล้ว และไม่ให้ Enter ไปหยิบตัวอื่นที่ชื่อคล้ายกัน
      var nameOf = function (id) { return isF ? (fundBy[id] || [])[1] || id : label(id); }, same = q ? have.filter(function (id) { return norm(id) === q || norm(nameOf(id)) === q; })[0] : null;
      if (!same && q && !rs.length) same = have.filter(function (id) { return norm(id + '|' + nameOf(id) + '|' + (A[id] ? A[id].name : (isF ? '' : (byId[id] || [])[1]) || '')).indexOf(q) > -1; })[0];
      var note = same ? '<li class="g" role="presentation">' + esc(nameOf(same)) + ' อยู่ในรายการที่เลือกแล้ว</li>' : '';
      items = rs; at = rs.length && q && !same ? 0 : -1; var g = null;
      list.innerHTML = note && !rs.length ? note : rs.length ? note + rs.map(function (x, i) { var h = x.g !== g ? '<li class="g" role="presentation">' + esc(x.g) + '</li>' : ''; g = x.g; return h + '<li role="option" id="' + k + '-o' + i + '" data-i="' + i + '" aria-selected="' + (i === at) + '">' + x.t + '</li>'; }).join('') : '<li class="g" role="presentation">' + (isF ? (q ? (FUNDS ? 'ไม่พบ ตอนนี้มี RMF Thai ESG กองหุ้นนอกปันผล และกองหุ้นทั่วไป' : 'กำลังโหลดรายชื่อกองทุน') : 'พิมพ์ชื่อกอง บลจ. หรือคำ เช่น SET50 หรือ ทองคำ') : q ? (STOCKS ? 'ไม่พบในเว็บ ลองชื่อย่ออื่น' : 'กำลังโหลดรายชื่อหุ้น') : 'พิมพ์ชื่อย่อ เช่น PTT หรือ AAPL') + '</li>';
      list.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark();
    }
    function mark() { all('[role=option]', list).forEach(function (li) { var on = +li.dataset.i === at; li.setAttribute('aria-selected', on); if (on) { li.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', li.id); } }); }
    function add(i) { var x = items[i]; if (!x) return; var cur = P.get(); if (max === 1) cur = []; cur.push({ id: x.id, n: hold ? (tool === 'portfolio' ? 0 : 100) : null }); inp.value = ''; close(); P.set(cur); changed(k); }
    inp.addEventListener('focus', function () { src().then(function () { if (document.activeElement === inp) show(); }, function () {}); show(); });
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
  /* หุ้นที่เข้าตลาดยังไม่ครบปีและไม่ใช่ตัวแรก (late) เริ่มช้ากว่าตัวอื่นแทนที่จะลากทุกตัวให้สั้นลง · ถ้าเป็นตัวแรก ทุกตัวเริ่มพร้อมมัน
   * strict = พอร์ต ต้องมีราคาครบทุกตัวตลอดช่วง */
  function range(list, strict) {
    var hi = Math.min.apply(null, list.map(function (x) { return G.end(x.s); })), young = function (x) { return hi - x.s.w0 < 51; }, base = strict || young(list[0]) ? list : list.filter(function (x) { return !young(x); });
    var lo = Math.max.apply(null, base.map(function (x) { return x.s.w0; })), p = raw('p'), a = lo, b = hi, last = base.filter(function (x) { return x.s.w0 === lo; })[0], note = '', start = null, stop = null;
    if (p === 'x') { if (raw('a')) { a = G.weekOfDate(raw('a')); start = raw('a'); } if (raw('b')) { b = Math.min(hi, G.weekOfDate(raw('b'))); stop = raw('b'); } } else if (p !== 'max') a = Math.round(hi - p * G.YEAR_W);
    if (a < lo) { note = 'เริ่มนับ ' + my(lo) + ' เพราะ ' + label(last.id) + ' มีราคาตั้งแต่ตอนนั้น'; a = lo; start = null; }
    if (!(b - a >= 4)) throw new Error('ช่วงเวลานี้มีข้อมูลสั้นเกินไป ' + label(last.id) + ' มีราคาตั้งแต่ ' + my(lo) + ' ลองเลือกช่วงอื่น' + (list.length > 1 ? 'หรือเอาตัวนี้ออก' : ''));
    list.forEach(function (x) { x.from = Math.max(a, x.s.w0); x.late = x.from > a; });
    var use = list.filter(function (x) { return b - x.from >= 2; }), late = use.filter(function (x) { return x.late; });
    if (late.length) note += (note ? ' ' : '') + late.map(function (x) { return label(x.id) + ' เพิ่งเข้าตลาด ' + my(x.s.w0); }).join(' และ ') + ' จึงเริ่มนับจากตอนนั้น';
    if (b - a < 51) note += (note ? ' ' : '') + 'ข้อมูลยังไม่ครบปี จึงไม่แสดงผลตอบแทนต่อปี';
    return { a: a, b: b, note: note, start: start, stop: stop, lo: lo, list: use, short: b - a < 51 };
  }
  var pad = function (v, x, a) { return x.late ? Array.apply(null, Array(x.from - a)).map(function () { return NaN; }).concat(v) : v; };
  var yr = function (v, w) { return w < 51 ? 'ไม่ถึงปี' : pct(v); };
  var taxOf = function (x) { return x.home === 'THB' ? numOf('tt') : numOf('tu'); };

  // ── กราฟ (SVG) ──────────────────────────────────────────────────
  var charts = [], gradN = 0;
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
      var yl = G.tickLabels(ticks, o.axis || o.fmt);
      ticks.forEach(function (v, ti) { var y = Y(v).toFixed(1); h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="' + (v === 0 && !o.log ? '#8a94a3' : '#edf0f4') + '"/><text x="' + (W - R + 8) + '" y="' + (+y + 4) + '">' + esc(yl[ti]) + '</text>'; });
      var xt = G.tickIndexes(o.n, Math.min(7, Math.floor(iw / 92))); xt.forEach(function (at, i) { h += '<text x="' + X(at).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + (i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle') + '">' + esc(o.x(at)) + '</text>'; });
      var path = function (v) { var d = '', pen = 0; idx.forEach(function (i) { if (!isFinite(v[i]) || (o.log && v[i] <= 0)) { pen = 0; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v[i]).toFixed(1); pen = 1; }); return d; };
      var region = function (p, q) { return idx.map(function (i, k) { return (k ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[i]).toFixed(1); }).join('') + idx.slice().reverse().map(function (i) { return 'L' + X(i).toFixed(1) + ' ' + Y(q[i]).toFixed(1); }).join('') + 'Z'; };
      (o.bands || []).forEach(function (b) { h += '<path d="' + region(b.lo, b.hi) + '" fill="' + b.color + '" opacity="' + b.op + '"/>'; });
      if (o.area) { var base = o.series[0].v.map(function () { return 0; }); o.series.forEach(function (s) { var top = base.map(function (v, i) { return v + s.v[i]; }); h += '<path d="' + region(base, top) + '" fill="' + s.color + '" opacity=".82"/>'; base = top; }); }
      else sr.slice().reverse().forEach(function (s) {
        var li = -1; s.v.forEach(function (v, i) { if (isFinite(v)) li = i; });
        if (s.wide && !o.log && !o.bands && li > 0) { var fi = 0; while (!isFinite(s.v[fi])) fi++; var gid = 'gt-g' + (++gradN); h += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + s.color + '" stop-opacity=".22"/><stop offset="1" stop-color="' + s.color + '" stop-opacity="0"/></linearGradient></defs><path d="' + path(s.v) + 'L' + X(li).toFixed(1) + ' ' + (H - B) + 'L' + X(fi).toFixed(1) + ' ' + (H - B) + 'Z" fill="url(#' + gid + ')"/>'; }
        if (!s.dash && li >= 0 && !(o.log && s.v[li] <= 0)) h += '<circle cx="' + X(li).toFixed(1) + '" cy="' + Y(s.v[li]).toFixed(1) + '" r="' + (s.wide ? 4.5 : 3.5) + '" fill="' + s.color + '" stroke="#fff" stroke-width="1.5"/>';
        h += '<path d="' + path(s.v) + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.wide ? 3 : 2) + '" stroke-linejoin="round"' + (s.dash ? ' stroke-dasharray="5 4"' : '') + ' stroke-linecap="round"/>'; });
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
      nice(lo, hi, 4).forEach(function (v) { h += '<line x1="0" x2="' + iw + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v ? '#edf0f4' : '#8a94a3') + '"/><text x="' + (iw + 8) + '" y="' + (Y(v) + 4) + '">' + esc(o.fmt(v)) + '</text>'; });
      o.bars.forEach(function (b, i) { var y = Math.min(Y(0), Y(b.v)), ht = Math.max(b.v ? 1.5 : 0, Math.abs(Y(0) - Y(b.v))); h += '<g data-i="' + i + '"><rect x="' + i * bw + '" y="' + T + '" width="' + bw + '" height="' + ih + '" fill="transparent"/><rect x="' + (i * bw + bw * 0.12) + '" y="' + y + '" width="' + bw * 0.76 + '" height="' + ht + '" rx="' + Math.min(4, bw / 5) + '" fill="' + b.color + '"/>' + (b.w ? '<rect x="' + (i * bw + bw * 0.12) + '" y="' + y + '" width="' + bw * 0.76 + '" height="' + Math.abs(Y(0) - Y(b.w)) + '" rx="' + Math.min(4, bw / 5) + '" fill="' + b.under + '"/>' : '') + '</g>' + (i % every === 0 ? '<text x="' + (i + 0.5) * bw + '" y="' + (H - 5) + '" text-anchor="middle">' + esc(b.x) + '</text>' : ''); });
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
      nice(y0, y1, 5).forEach(function (v) { h += '<line x1="0" x2="' + iw + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v ? '#edf0f4' : '#8a94a3') + '"/><text x="' + (iw + 8) + '" y="' + (Y(v) + 4) + '">' + p0(v) + '</text>'; });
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
  function table(cols, rows, sort) { return '<div class="tsc" tabindex="0" role="group" aria-label="ตาราง เลื่อนไปด้านข้างได้"><table class="tt2"' + (sort ? ' data-sort' : '') + '><thead><tr>' + cols.map(function (c, i) { return '<th scope="col">' + (sort && i && c ? '<button type="button">' + c + '</button>' : c || '<span class="vh">' + (i ? 'ตัวเลือก' : 'รายการ') + '</span>') + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return c && c.h !== undefined ? '<td data-v="' + c.v + '"' + (c.s ? ' class="h" style="' + c.s + '"' : '') + '>' + c.h + '</td>' : '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>'; }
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
  var yearTable = function (id, xs, w0) { // xs=[{name,v,w0}]
    var per = xs.map(function (x) { return G.yearly(x.v, x.w0 || w0); }), ys = per[0]; if (!ys.length) return hide(id);
    put(id, table(['ปี'].concat(xs.map(function (x) { return esc(x.name); })), ys.map(function (r, i) { return [r.y + 543 + (r.part ? ' *' : '')].concat(per.map(function (p) { var hit = p.filter(function (z) { return z.y === r.y; })[0], v = hit ? hit.r : NaN; return { h: pct(v), v: v, s: heat(v, 0.5) }; })); }).reverse()) + (ys.some(function (r) { return r.part; }) ? '<p>* ไม่เต็มปี</p>' : ''));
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
      var opt = function (x) { var f = x.from || R.a; return { from: f, to: R.b, plan: plan.filter(function (q) { return q.w >= f; }), div: raw('dv'), divTax: x.home ? taxOf(x) : 0, fee: x.home ? numOf('fee') : 0 }; };
      var dep = { id: 'dep', s: G.deposit('dep', CUR, numOf('dr'), 15, R.a, R.b) }, rs = R.list.map(function (x) { return { x: x, id: x.id, name: label(x.id), late: x.late, r: G.simulate(x.s, opt(x)) }; }).filter(function (r) { return r.r.put > 0; }), m = rs[0], d = G.simulate(dep.s, opt(dep)), lp = G.lump(m.x.s, opt(m.x), m.r.put), real = (1 + m.r.xirr) / (1 + numOf('inf') / 100) - 1;
      var fq = { week: 'ทุกสัปดาห์', '2week': 'ทุก 2 สัปดาห์', month: 'ทุกเดือน', quarter: 'ทุก 3 เดือน', year: 'ทุกปี' }[base.freq], best = rs.filter(function (r) { return !r.late; }).sort(function (p, q) { return q.r.end - p.r.end; })[0];
      say('<p>ซื้อ <b>' + esc(m.name) + '</b> ' + fq + ' งวดละ ' + money(base.amount) + ' ตั้งแต่ ' + my(R.a) + ' ใส่เงินรวม ' + money(m.r.put) + ' ตอนนี้มี <b>' + money(m.r.end) + '</b></p>' + (rs.length > 1 && best !== m ? '<p class="sm">ถ้าใส่เงินเท่ากันใน ' + esc(best.name) + ' จะมี ' + money(best.r.end) + '</p>' : '') + tiles([['กำไรหรือขาดทุน', '<span class="' + cls(m.r.profit) + '">' + money(m.r.profit) + '</span>', (m.r.gain > 0 ? '+' : '') + pct(m.r.gain) + ' ของเงินที่ใส่'], ['ผลตอบแทนต่อปี', yr(m.r.xirr, R.b - R.a), R.short ? '' : 'หลังเงินเฟ้อ ' + pct(real)], ['ขาดทุนหนักสุด', m.r.worst < -0.0005 ? pct(m.r.worst) : 'ไม่เคยต่ำกว่าทุน', m.r.worst < -0.0005 ? 'เทียบเงินที่ใส่ ' + my(m.r.worstW) : ''], ['ต้นทุนเฉลี่ย', price(m.r.avgCost), 'ราคาตอนนี้ ' + price(m.r.lastPx)], ['ปันผลหลังภาษี', money(m.r.dividends), raw('dv') === 'none' ? 'ไม่นับตามที่เลือก' : raw('dv') === 'cash' ? 'เก็บเป็นเงินสด' : 'ซื้อเพิ่มแล้ว']]) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : '') + failNote(L.why));
      var X = xw(R), n = R.b - R.a + 1;
      tabs('r-chart', [['v', 'มูลค่า'], ['g', 'กำไร %']], function (k, el) {
        var g = k === 'g', f = function (r) { return g ? r.value.map(function (v, i) { return r.invested[i] ? v / r.invested[i] - 1 : NaN; }) : r.value; };
        lines(el, { n: n, x: X, tip: function (i) { return dmy(R.a + i); }, zero: true, fmt: g ? pct : money, axis: g ? function (v) { return pct(v, 0); } : short, label: 'มูลค่าการลงทุนตามเวลา', series: rs.map(function (r, i) { return { name: r.name, color: color(r.id), v: pad(f(r.r), r.x, R.a), wide: !i }; }).concat([{ name: 'เงินฝาก', color: '#8a94a3', v: f(d) }], g ? [] : [{ name: 'เงินที่ใส่', color: '#13151b', v: m.r.invested, dash: 1 }]) });
      });
      var row = function (nm, r, dt) { return [(dt || '') + nm, { h: money(r.put), v: r.put }, { h: money(r.end), v: r.end }, { h: '<span class="' + cls(r.profit) + '">' + money(r.profit) + '</span>', v: r.profit }, { h: yr(r.xirr, r.to - r.from), v: r.to - r.from < 51 ? NaN : r.xirr }, { h: r.worst < -0.0005 ? pct(r.worst) : '0%', v: r.worst }]; };
      put('r-cmp', table(['', 'ใส่เงิน', 'มีตอนนี้', 'กำไร', 'ต่อปี', 'ขาดทุนหนักสุด'], rs.map(function (r) { return row(esc(r.name) + (r.late ? ' ตั้งแต่ ' + my(r.x.from) : ''), r.r, dot(r.id)); }).concat([row(esc(m.name) + ' ลงก้อนเดียววันแรก', lp), row('เงินฝาก ' + numOf('dr') + '% หักภาษี 15%', d)]), true));
      csvBtn(slot('r-cmp'), 'dca-' + m.id.replace('~', '') + '.csv', function () { return [['สัปดาห์', 'เงินที่ใส่สะสม'].concat(rs.map(function (r) { return r.name; }), 'เงินฝาก')].concat(m.r.value.map(function (_, i) { return [G.isoOf(G.closeDate(R.a + i)), Math.round(m.r.invested[i])].concat(rs.map(function (r) { var v = pad(r.r.value, r.x, R.a)[i]; return isFinite(v) ? Math.round(v) : ''; }), Math.round(d.value[i])); })); });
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
      var R = range(L.list), M = numOf('m'), n = R.b - R.a + 1, rs = R.list.map(function (x) { var tr = G.totalReturn(x.s, x.from, R.b, { div: raw('dv'), divTax: taxOf(x) }), u = tr.map(function (y) { return y / tr[0]; }); return { x: x, id: x.id, name: label(x.id), late: x.late, wk: R.b - x.from, u: u, v: pad(u, x, R.a), st: G.stats(u, numOf('dr')) }; }), full = rs.filter(function (r) { return !r.late; }), by = full.slice().sort(function (p, q) { return q.st.total - p.st.total; }), best = by[0], calm = full.slice().sort(function (p, q) { return q.st.dd.max - p.st.dd.max; })[0];
      say('<p>ลงทุน ' + money(M) + ' ตั้งแต่ ' + my(R.a) + ' (' + span(R.b - R.a) + ') ' + (full.length > 1 ? esc(best.name) + ' ได้มากที่สุด ตอนนี้เป็น <b>' : esc(best.name) + ' ตอนนี้เป็น <b>') + money(M * (1 + best.st.total)) + '</b></p><p class="sm">' + (full.length > 1 ? (calm === best || pct(best.st.dd.max, 0) === pct(calm.st.dd.max, 0) ? 'และลงจากจุดสูงสุดน้อยที่สุดด้วย (' + pct(best.st.dd.max, 0) + ')' : 'แต่เคยลงจากจุดสูงสุดถึง ' + pct(best.st.dd.max, 0) + ' ตัวที่ลงน้อยที่สุดคือ ' + esc(calm.name) + ' (' + pct(calm.st.dd.max, 0) + ')') : 'เคยลงจากจุดสูงสุด ' + pct(best.st.dd.max, 0)) + '</p>' + tiles(by.slice(0, 4).concat(rs.filter(function (r) { return r.late; })).slice(0, 5).map(function (r) { return [dot(r.id) + esc(r.name), money(M * (1 + r.st.total)), r.wk < 51 ? (r.st.total > 0 ? '+' : '') + pct(r.st.total) + (r.late ? ' ตั้งแต่ ' + my(r.x.from) : '') : pct(r.st.cagr) + ' ต่อปี']; })) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : '') + failNote(L.why));
      tabs('r-chart', [['v', 'มูลค่า'], ['l', 'สเกลเปอร์เซ็นต์'], ['d', 'ลงจากจุดสูงสุด']], function (k, el) {
        var dd = k === 'd';
        lines(el, { n: n, x: xw(R), tip: function (i) { return dmy(R.a + i); }, log: k === 'l', zero: dd, fmt: dd ? pct : money, axis: dd ? function (v) { return pct(v, 0); } : short, label: 'เปรียบเทียบมูลค่าตามเวลา', series: rs.map(function (r) { var pk = 0; return { name: r.name, color: color(r.id), v: dd ? r.v.map(function (y) { if (isNaN(y)) return y; pk = Math.max(pk, y); return y / pk - 1; }) : r.v.map(function (y) { return y * M; }) }; }) });
        if (k === 'l') el.insertAdjacentHTML('beforeend', '<p>สเกลนี้ระยะเท่ากันคือเปอร์เซ็นต์เท่ากัน เหมาะกับการเทียบสินทรัพย์ที่โตต่างกันมาก</p>');
      }, (1 + best.st.total) / (1 + by[by.length - 1].st.total) > 8 ? 'l' : 'v');
      put('r-stat', table(['', 'รวม', 'ต่อปี', 'ผันผวน', 'ลงหนักสุด', 'ใช้เวลาฟื้น', 'ต่อความเสี่ยง'], rs.map(function (r) { var s = r.st, dd = s.dd, rec = dd.max === 0 ? 0 : dd.back < 0 ? Infinity : dd.back - dd.peak; return [dot(r.id) + esc(r.name) + (r.late ? '<br><small>ตั้งแต่ ' + my(r.x.from) + '</small>' : ''), { h: pc(s.total), v: s.total }, { h: yr(s.cagr, r.wk), v: r.wk < 51 ? NaN : s.cagr }, { h: r.wk < 26 ? '–' : pct(s.vol), v: r.wk < 26 ? NaN : s.vol }, { h: pct(s.dd.max), v: s.dd.max }, { h: rec === Infinity ? 'ยังไม่ฟื้น' : rec ? span(rec) : '–', v: rec === Infinity ? 1e9 : rec }, { h: isFinite(s.sharpe) && r.wk > 50 ? nf(s.sharpe, 2) : '–', v: r.wk > 50 ? s.sharpe : NaN }]; }), true) + '<p>ใช้เวลาฟื้นนับจากจุดสูงสุดก่อนลง จนราคากลับมาถึงจุดเดิม</p>');
      csvBtn(slot('r-stat'), 'compare.csv', function () { return [['สัปดาห์'].concat(rs.map(function (r) { return r.name; }))].concat(rs[0].v.map(function (_, i) { return [G.isoOf(G.closeDate(R.a + i))].concat(rs.map(function (r) { return isFinite(r.v[i]) ? (r.v[i] * M).toFixed(2) : ''; })); })); });
      if (full.length > 1 && !R.short) { scatter(slot('r-risk'), full.map(function (r) { return { x: r.st.vol, y: r.st.cagr, name: r.name, color: color(r.id) }; })); } else hide('r-risk');
      var H = +raw('h'), hw = rs.map(function (r) { var lo = r.x.s.w0, hi = G.end(r.x.s), tr = G.totalReturn(r.x.s, lo, hi, { div: raw('dv'), divTax: taxOf(r.x) }), w = G.windows(tr, H); return { r: r, w: w, from: lo }; }), ok = hw.filter(function (z) { return z.w.length > 12; });
      if (ok.length) {
        var mn = Math.min.apply(null, ok.map(function (z) { return G.quant(z.w, 0); }).concat(0)), mx = Math.max.apply(null, ok.map(function (z) { return Math.min(G.quant(z.w, 1), 1.5); })), pos = function (v) { return Math.max(0, Math.min(100, (Math.min(v, mx) - mn) / (mx - mn) * 100)); };
        put('r-hold', table(['', 'แย่สุด', 'ค่ากลาง', 'ดีสุด', 'ครั้งที่ขาดทุน', 'จากแย่สุดถึงดีสุด'], hw.map(function (z) { if (z.w.length <= 12) return [dot(z.r.id) + esc(z.r.name), 'ข้อมูลไม่พอ', '', '', '', '']; var a = G.quant(z.w, 0), m = G.quant(z.w, 0.5), b = G.quant(z.w, 1), l = z.w.filter(function (v) { return v < 0; }).length / z.w.length; return [dot(z.r.id) + esc(z.r.name) + '<br><span style="font-weight:400;font-size:13px;color:var(--muted)">ตั้งแต่ ' + my(z.from) + '</span>', pc(a), pc(m), pc(b), pct(l, 0), '<span style="display:block;position:relative;min-width:140px;height:14px;border-radius:7px;background:var(--bg)"><i style="position:absolute;top:0;bottom:0;border-radius:7px;opacity:.5;background:' + color(z.r.id) + ';left:' + pos(a) + '%;width:' + Math.max(1, pos(b) - pos(a)) + '%"></i><i style="position:absolute;top:-2px;bottom:-2px;width:3px;background:#13151b;left:' + pos(m) + '%"></i><i style="position:absolute;top:-4px;bottom:-4px;width:1px;background:#6b7684;left:' + pos(0) + '%"></i></span>']; })) + '<p>ผลตอบแทนต่อปีของทุกช่วงถือ ' + H + ' ปี เส้นบางคือจุดคุ้มทุน แต่ละตัวใช้ข้อมูลทั้งหมดที่มี จึงเริ่มไม่พร้อมกัน</p>');
      } else put('r-hold', '<p>ไม่มีตัวไหนมีข้อมูลยาวพอสำหรับการถือ ' + H + ' ปี</p>');
      yearTable('r-year', rs.map(function (r) { return { name: r.name, v: r.u, w0: r.x.from }; }));
      var cr = rs.filter(function (r) { return r.wk >= 26; }); if (cr.length > 1) { rs = cr; var rr = rs.map(function (r) { return G.rets(r.u); }), low = null; var html = table([''].concat(rs.map(function (r) { return esc(r.name); })), rs.map(function (r, i) { return [dot(r.id) + esc(r.name)].concat(rs.map(function (q, j) { var c = i === j ? 1 : G.corr(rr[i], rr[j]); if (j > i && (!low || c < low.c)) low = { c: c, a: r.name, b: q.name }; return i === j ? '–' : { h: nf(c, 2), v: c, s: 'background:rgba(21,87,176,' + (Math.max(0, c) * 0.4).toFixed(2) + ')' }; })); })); put('r-corr', html + '<p>คู่ที่ขึ้นลงพร้อมกันน้อยที่สุดคือ ' + esc(low.a) + ' กับ ' + esc(low.b) + ' (' + nf(low.c, 2) + ')</p>'); } else hide('r-corr');
    });
  };

  // ── ทดสอบพอร์ต ──────────────────────────────────────────────────
  T.portfolio = function () {
    need('i', 'm', 'bd', 'fee', 'tt', 'tu', 'dr'); var xs = ids(), sum = xs.reduce(function (t, x) { return t + (x.n > 0 ? x.n : 0); }, 0); CUR = raw('cur'); wsum();
    if (!(sum > 0)) throw new Error('ใส่สัดส่วนของสินทรัพย์อย่างน้อยหนึ่งตัว'); xs = xs.filter(function (x) { return x.n > 0; }); if (!(numOf('i') + numOf('m') > 0)) throw new Error('ใส่เงินเริ่มต้นหรือเงินที่เติมทุกเดือน');
    return load(xs.map(function (x) { return x.id; }), CUR).then(function (L) {
      if (Object.keys(L.why).length) throw new Error('ดึงราคาของ ' + Object.keys(L.why).map(label).join(', ') + ' ไม่ได้ พอร์ตจึงไม่ครบ ลองใหม่หรือเอาตัวนั้นออก');
      var R = range(L.list, true), n = R.b - R.a + 1, wt = xs.map(function (x) { return x.n / sum; }), trs = L.list.map(function (x) { return G.totalReturn(x.s, R.a, R.b, { divTax: taxOf(x) }); }), plan = numOf('m') > 0 ? G.schedule({ from: R.a, to: R.b, start: R.start, stop: R.stop, freq: 'month', day: 1, amount: numOf('m'), initial: numOf('i') }) : [{ w: R.a, amt: numOf('i') }];
      if (plan[0].w > R.a) plan[0].w = R.a; // พอร์ตต้องมีเงินตั้งแต่สัปดาห์แรก ไม่งั้นดัชนีเริ่มช้ากว่ากราฟ
      var run = function (md) { return G.portfolio(trs, wt, { from: R.a, plan: plan, mode: md, band: numOf('bd'), fee: numOf('fee') }); }, NM = { none: 'ไม่ปรับ', quarter: 'ทุก 3 เดือน', year: 'ทุกปี', band: 'เมื่อหลุดเป้า ' + numOf('bd') + ' จุด' }, md = raw('rb'), r = run(md), st = G.stats(r.index, numOf('dr'));
      say('<p>พอร์ตนี้ใส่เงินรวม ' + money(r.put) + ' ตั้งแต่ ' + my(R.a) + ' ตอนนี้มี <b>' + money(r.end) + '</b></p>' + tiles([['กำไรหรือขาดทุน', '<span class="' + cls(r.end - r.put) + '">' + money(r.end - r.put) + '</span>', pct(r.gain) + ' ของเงินที่ใส่'], ['ผลตอบแทนพอร์ตต่อปี', yr(st.cagr, n), 'ไม่ขึ้นกับจังหวะเติมเงิน'], ['ความผันผวน', pct(st.vol), R.short ? '' : 'ต่อความเสี่ยง ' + nf(st.sharpe, 2)], ['ลงหนักสุด', pct(st.dd.max), st.dd.max < 0 ? (st.dd.back < 0 ? 'ยังไม่ฟื้น' : 'ใช้เวลาฟื้น ' + span(st.dd.back - st.dd.peak)) : '']]) + (R.note ? '<p class="sm">' + esc(R.note) + '</p>' : ''));
      var X = xw(R), TP = function (i) { return dmy(R.a + i); };
      tabs('r-chart', [['v', 'มูลค่าพอร์ต'], ['x', 'เทียบรายตัว'], ['d', 'ลงจากจุดสูงสุด']], function (k, el) {
        if (k === 'v') return lines(el, { n: n, x: X, tip: TP, zero: true, fmt: money, axis: short, label: 'มูลค่าพอร์ต', series: [{ name: 'พอร์ตนี้', color: '#1557b0', v: r.value, wide: 1 }, { name: 'เงินที่ใส่', color: '#13151b', v: r.invested, dash: 1 }] });
        var pk = {}, f = function (v, id) { if (k === 'x') return v.map(function (y) { return y / v[0] * 100; }); pk[id] = 0; return v.map(function (y) { pk[id] = Math.max(pk[id], y); return y / pk[id] - 1; }); };
        lines(el, { n: n, x: X, tip: TP, zero: k === 'd', log: k === 'x', fmt: k === 'x' ? function (v) { return nf(v, 0); } : pct, axis: k === 'x' ? short : function (v) { return pct(v, 0); }, label: 'พอร์ตเทียบสินทรัพย์แต่ละตัว', series: [{ name: 'พอร์ตนี้', color: '#13151b', v: f(r.index, 'p'), wide: 1 }].concat(L.list.map(function (x, i) { return { name: label(x.id), color: color(x.id), v: f(trs[i], x.id) }; })) });
        if (k === 'x') el.insertAdjacentHTML('beforeend', '<p>เริ่มที่ 100 เท่ากันทุกเส้น</p>');
      });
      var ms = ['none', 'quarter', 'year', 'band'].map(function (k) { var q = k === md ? r : run(k); return { k: k, q: q, s: G.stats(q.index, numOf('dr')) }; });
      put('r-reb', table(['', 'มีตอนนี้', 'ต่อปี', 'ผันผวน', 'ลงหนักสุด', 'จำนวนครั้ง', 'ค่าธรรมเนียมรวม'], ms.map(function (z) { return [NM[z.k] + (z.k === md ? ' (ที่เลือก)' : ''), money(z.q.end), yr(z.s.cagr, n), pct(z.s.vol), pct(z.s.dd.max), int(z.q.trades), money(z.q.fees)]; })));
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
      var months = Math.max(1, Math.round(o.y * 12)), F = G.future({ now: o.n, monthly: o.m, months: months, rate: o.r, step: o.st }), sim = function (m, len) { return G.monteCarlo({ now: o.n, months: len || months, rate: o.r, vol: o.v, flow: function (i) { return m * Math.pow(1 + o.st / 100, Math.floor(i / 12)); } }); }, mc = sim(o.m), goal = tgt(months / 12), prob = function (z) { return z.ends.filter(function (e) { return e >= goal; }).length / z.ends.length; }, p = prob(mc), ts = [['ใส่เงินรวม', money(F.put), 'รวมเงินที่มีอยู่แล้ว'], ['ส่วนที่งอกมา', money(F.end - F.put), 'ถ้าได้ตามที่คาดทุกปี']];
      if (q !== 'e') { ts.unshift(['โอกาสถึงเป้า', pct(p, 0), 'จาก 1,000 เส้นทาง']); if (real && o.inf) ts.push(['เป้าในปีนั้น', money(goal), 'ปรับเงินเฟ้อปีละ ' + o.inf + '%']); if (q === 'm' && p < 0.8 && o.v > 0) { var m80 = G.solve(function (m) { return prob(sim(m)) - 0.8; }, o.m, Math.max(o.m * 6, 1000)); if (isFinite(m80)) ts.push(['ถ้าอยากมั่นใจ 80%', money(Math.ceil(m80 / 10) * 10), 'ต่อเดือน']); } }
      else ts.unshift(['8 ใน 10 เส้นทาง', short(G.quant(mc.ends, 0.1)) + ' ถึง ' + short(G.quant(mc.ends, 0.9)), 'บาท จาก 1,000 เส้นทาง']);
      say('<p>' + line + '</p>' + tiles(ts) + (hNote ? '<p class="sm">' + esc(hNote) + '</p>' : ''));
      var yr0 = new Date().getFullYear() + 543, long = Math.max(12, months), mcL = long === months ? mc : sim(o.m, long), FL = long === months ? F : G.future({ now: o.n, monthly: o.m, months: long, rate: o.r, step: o.st }), pts = mcL.bands.map(function (_, i) { return FL.puts[i * 12]; }); // กราฟแสดงอย่างน้อยหนึ่งปี ตัวเลขสรุปใช้เวลาจริง
      fan(slot('r-chart'), mcL, long, [{ name: 'เงินที่ใส่', color: '#13151b', v: pts, dash: 1 }].concat(q === 'e' ? [] : [{ name: 'เป้าหมาย', color: '#c26a00', v: mcL.bands.map(function (_, i) { return tgt(i); }), dash: 1 }]), function (i) { return 'ปี ' + (yr0 + i); });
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
        var q = xs.filter(function (z) { return z.id === x.id; })[0].n, hi = G.end(x.s), yr = G.lastYear(x.s.d, hi), dv = yr.now, per = dv.reduce(function (t, d) { return t + d[1]; }, 0), keep = 1 - taxOf(x) / 100, old = yr.old.reduce(function (t, d) { return t + d[1]; }, 0);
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
      var s = byId[id]; if (!s) auto = {}; CUR = s && s[2] === 'TH' ? 'THB' : 'USD';
      var fresh2 = s && filled !== id ? (filled !== null ? 2 : 1) : 0;
      if (s && filled !== id) {
        var fresh = filled !== null || !['px', 'eps', 'd', 'pe'].some(function (k) { return fromUrl[k] != null; }), eps = s[4] > 0 ? s[3] / s[4] : null, v = { px: s[3], eps: eps && eps.toFixed(2), d: s[5] != null ? (s[3] * s[5] / 100).toFixed(2) : 0, pe: s[4] > 0 ? s[4].toFixed(1) : '' };
        Object.keys(v).forEach(function (k) { auto[k] = String(v[k] == null ? '' : v[k]); if (fresh || fromUrl[k] == null) setRaw(k, auto[k]); }); filled = id;
      }
      if (s) { auto.md = s[4] > 0 ? 'eps' : s[8] > 0 ? 'rev' : 'eps'; if (fresh2) { if (fresh2 === 2 || fromUrl.md == null) setRaw('md', auto.md); auto.rps = s[8] > 0 ? String(s[8]) : ''; if (fresh2 === 2 || fromUrl.rps == null) setRaw('rps', auto.rps); } }
      var rev = raw('md') === 'rev'; ['eps', 'd', 'pe'].forEach(function (k) { fields[k][0].closest('.tf').hidden = rev; }); ['rps', 'mg', 'xp'].forEach(function (k) { fields[k][0].closest('.tf').hidden = !rev; });
      if (rev) return sales(s, id);
      if (s && !(s[4] > 0) && !raw('eps')) throw new Error(id + ' ไม่มี P/E ที่ใช้ได้ในรายงาน อาจเพราะขาดทุน ลองเปลี่ยนไปคิดจากรายได้ หรือใส่กำไรต่อหุ้นระดับปกติเอง');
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
  // บริษัทที่ยังไม่มีกำไร: รายได้ต่อหุ้นต้องโตเท่าไรจึงคุ้มราคานี้ ถ้าปลายทางมีอัตรากำไรและ P/E ตามที่สมมติ
  function sales(s, id) {
    need('px', 'rps', 'mg', 'xp', 'r', 'y'); var o = { px: numOf('px'), rps: numOf('rps'), pe: numOf('xp'), margin: numOf('mg'), years: Math.round(numOf('y')) }, r = numOf('r'), nm = s ? esc(id) : 'หุ้นนี้'; if (!(o.px > 0 && o.rps > 0 && o.pe > 0 && o.margin > 0)) throw new Error('ราคา รายได้ต่อหุ้น อัตรากำไร และ P/E ต้องมากกว่า 0');
    var g = G.salesGrowth(o, r), grow = s ? s[6] : null, x = Math.pow(1 + g / 100, o.years);
    say('<p>ซื้อ ' + nm + ' ที่ ' + price(o.px) + ' และอยากได้ปีละ ' + r + '% รายได้ต่อหุ้นต้อง' + (g >= 0 ? 'โตปีละ <b>' : 'ไม่ลดเกินปีละ <b>') + nf(Math.abs(g), 1) + '%</b> ติดต่อกัน ' + o.years + ' ปี และปลายทางต้องมีกำไร ' + o.margin + '% ของรายได้</p>' + tiles([['ราคาเทียบรายได้วันนี้', nf(o.px / o.rps, 1) + ' เท่า', 'P/S'], ['รายได้ต่อหุ้นปีที่ ' + o.years, price(o.rps * x), nf(x, 1) + ' เท่าของวันนี้'], ['กำไรต่อหุ้นปีที่ ' + o.years, price(o.rps * x * o.margin / 100), 'ขายที่ P/E ' + nf(o.pe, 0)]].concat(s && s[7] ? [['มูลค่าเหมาะสมในรายงาน', price(s[7]), '<a href="/' + encodeURIComponent(id) + '">อ่านรายงาน ' + nm + '</a>']] : [])) + '<p class="sm">บริษัทนี้ยังไม่มีกำไรให้คิด P/E อัตรากำไรและ P/E ปลายทางเป็นค่าสมมติที่ปรับได้ ผลไวต่อสองค่านี้มาก</p>');
    var c = Math.max(0, Math.round(g / 10) * 10), gs = [-30, -20, -10, 0, 10, 20, 30].map(function (d) { return c + d; }).filter(function (v) { return v >= 0; }), ms = [0.5, 0.75, 1, 1.25, 1.5].map(function (k) { return Math.round(o.margin * k * 10) / 10; });
    put('r-table', table(['รายได้โตต่อปี'].concat(ms.map(function (m) { return 'กำไร ' + m + '%'; })), gs.map(function (q) { return [q + '%'].concat(ms.map(function (m) { var v = G.salesReturn(o, q, m); return { h: pct(v), v: v, s: heat(v - r / 100, 0.25) }; })); })) + '<p>แนวนอนคืออัตรากำไรในปีที่ขาย ช่องสีเขียวได้ถึง ' + r + '% ต่อปีตามที่อยากได้</p>');
    var N = o.years + 1, path = function (k) { return Array.apply(null, Array(N)).map(function (_, i) { return o.rps * Math.pow(1 + k / 100, i); }); }, y0 = new Date().getFullYear() + 543;
    lines(slot('r-chart'), { n: N, x: function (i) { return i ? 'ปี ' + (y0 + i) : 'วันนี้'; }, zero: true, fmt: price, axis: function (v) { return nf(v, v < 10 ? 1 : 0); }, label: 'รายได้ต่อหุ้นที่ราคานี้ต้องการ', series: [{ name: 'รายได้ต่อหุ้นที่ราคานี้ต้องการ', color: '#1557b0', v: path(g), wide: 1 }, { name: 'ถ้าโตครึ่งหนึ่งของนั้น', color: '#c26a00', v: path(g / 2) }, { name: 'รายได้คงที่', color: '#6b7684', v: path(0), dash: 1 }] });
  }

  // ── ถัวเฉลี่ยและขนาดการซื้อ ─────────────────────────────────────────
  T.position = function () {
    need('q', 'av', 'ap', 'aq', 'tg', 'fee', 'cp', 'rk', 'en', 'sl', 'tp', 'mx', 'lt'); CUR = 'THB'; var p2 = function (v) { return isFinite(v) ? nf(v, 2) : '–'; };
    var o = { qty: numOf('q'), avg: numOf('av'), addPx: numOf('ap'), addQty: numOf('aq'), fee: numOf('fee') }; if (!(o.qty + o.addQty > 0 && o.addPx > 0)) throw new Error('ใส่จำนวนหุ้นและราคาที่จะซื้อเพิ่ม');
    var a = G.average(o), was = o.qty ? o.addPx / o.avg - 1 : NaN, up = a.even / o.addPx - 1, more = G.addToReach(o, numOf('tg')), z = G.sizing({ capital: numOf('cp'), risk: numOf('rk'), entry: numOf('en'), stop: numOf('sl'), target: numOf('tp'), maxPct: numOf('mx'), lot: numOf('lt'), fee: o.fee });
    say('<p>ซื้อเพิ่ม ' + int(o.addQty) + ' หุ้นที่ ' + p2(o.addPx) + ' ต้นทุนเฉลี่ยเปลี่ยนจาก ' + p2(o.avg) + ' เป็น <b>' + p2(a.avg) + '</b></p>' + (z ? '<p class="sm">ถ้ายอมขาดทุนครั้งละ ' + numOf('rk') + '% ของเงินลงทุน ควรซื้อไม่เกิน <b>' + int(z.qty) + ' หุ้น</b></p>' : ''));
    put('r-avg', table(['', 'ก่อนซื้อเพิ่ม', 'หลังซื้อเพิ่ม'], [['จำนวนหุ้น', int(o.qty), int(a.qty)], ['ต้นทุนเฉลี่ย', p2(o.avg), p2(a.avg)], ['เงินที่อยู่ในหุ้นนี้', int(o.qty * o.avg), int(a.cost)], ['กำไรหรือขาดทุนที่ราคาซื้อเพิ่ม', pc(was), pc(a.now / a.cost)], ['ต้องขึ้นอีกจึงคุ้มทุน', pct(o.avg / (1 - o.fee / 100) / o.addPx - 1), pct(up)]]) + '<p>ราคาคุ้มทุนหลังค่าธรรมเนียมขายคือ <b>' + p2(a.even) + '</b> ' + (isFinite(more) && more > 0 ? 'ถ้าอยากให้ต้นทุนเหลือ ' + p2(numOf('tg')) + ' ต้องซื้อเพิ่ม <b>' + int(Math.ceil(more)) + ' หุ้น</b> ใช้เงินราว ' + int(Math.ceil(more) * o.addPx * (1 + o.fee / 100)) : 'ต้นทุน ' + p2(numOf('tg')) + ' ทำไม่ได้ด้วยการซื้อที่ราคานี้ เพราะต้นทุนใหม่จะอยู่ระหว่างต้นทุนเดิมกับราคาที่ซื้อเพิ่มเสมอ') + '</p>');
    if (z) put('r-size', table(['ตามตัวเลขที่ใส่', 'ผล'], [['จำนวนที่ควรซื้อ', '<b>' + int(z.qty) + ' หุ้น</b>'], ['ใช้เงิน', int(z.money) + ' (' + pct(z.money / numOf('cp'), 1) + ')'], ['ขาดทุนถ้าถึงจุดตัด', int(z.lose) + ' (' + pct(z.lose / numOf('cp'), 2) + ')'], ['กำไรที่หวังต่อความเสี่ยง 1 ส่วน', isFinite(z.reward) ? nf(z.reward, 1) + ' ส่วน' : 'ราคาเป้าต้องสูงกว่าราคาซื้อ'], ['ต้องถูกอย่างน้อยกี่ครั้งใน 100 จึงเท่าทุน', isFinite(z.reward) && z.reward > 0 ? int(Math.ceil(100 / (1 + z.reward) - 1e-9)) : '–']]) + '<p>' + (z.qty === 0 ? 'ความเสี่ยงที่ยอมรับน้อยกว่าการซื้อขั้นต่ำหนึ่งครั้ง' : z.capped ? 'จำนวนนี้ถูกจำกัดด้วยเพดานถือตัวเดียวไม่เกิน ' + numOf('mx') + '%' : 'จำนวนนี้ถูกจำกัดด้วยเงินที่ยอมขาดทุน') + '</p>'); else put('r-size', '<p>ราคาที่จะตัดขาดทุนต้องต่ำกว่าราคาซื้อ</p>');
    var top = Math.max(o.qty * 3, o.addQty * 1.5, 100), n = 61, av = [], bk = []; for (var i = 0; i < n; i++) { var c = G.average(Object.assign({}, o, { addQty: top * i / (n - 1) })); av.push(i || o.qty ? c.avg : NaN); bk.push(o.addPx); }
    lines(slot('r-chart'), { n: n, x: function (i) { return int(top * i / (n - 1)); }, tip: function (i) { return 'ซื้อเพิ่ม ' + int(top * i / (n - 1)) + ' หุ้น'; }, fmt: p2, axis: p2, label: 'ต้นทุนเฉลี่ยตามจำนวนที่ซื้อเพิ่ม', series: [{ name: 'ต้นทุนเฉลี่ย', color: '#1557b0', v: av, wide: 1 }, { name: 'ราคาที่ซื้อเพิ่ม', color: '#c26a00', v: bk, dash: 1 }] });
  };

  // ── ดอกเบี้ยธนาคาร ────────────────────────────────────────────────
  // LR = tools/loan-rates.json ที่ build ฝังมาเฉพาะหน้าเงินกู้ (ค่าสำรอง) แล้ว freshRates() โหลด /data/loan-rates.json ล่าสุดมาแทน · เลือกแพ็กเกจแล้วระบบเติมช่องดอกเบี้ย แก้ต่อได้
  var LR = window.__GT_RATES__ || {}, isoNow = G.isoOf(new Date());
  var thDate = function (iso) { var p = iso.split('-'); return +p[2] + ' ' + MON[p[1] - 1] + ' ' + (+p[0] + 543); };
  var link = function (u, t) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener nofollow">' + esc(t) + '</a>'; };
  var packs = function (kind) { return (LR.home || []).filter(function (x) { return x.use.indexOf(kind) > -1; }); };
  var gone = function (x) { return x.to && x.to < isoNow; };
  var p2 = function (v) { return isFinite(v) ? nf(v, 2) : '–'; };
  function bank(kind) {
    if (!fields.bk) return null; var x = packs(kind).filter(function (q) { return q.id === raw('bk'); })[0], ref = !x && (LR.refs || []).filter(function (q) { return q.id === raw('bk'); })[0], el = $('src'), KS = ['r1', 'r2', 'r3', 'r4'], fresh = last === 'bk' || bankOn === null; bankOn = raw('bk');
    fields.sp[0].closest('.tf').hidden = !ref; KS.forEach(function (k) { delete auto[k]; });
    if (x) KS.forEach(function (k, i) { auto[k] = String(x.y[i]); if (last === 'bk' || fresh && fromUrl[k] == null) setRaw(k, auto[k]); });
    if (ref) { auto.r4 = String(Math.max(0, Math.round((ref.mrr - numOf('sp')) * 1000) / 1000)); if (last === 'bk' || last === 'sp' || fresh && fromUrl.r4 == null) setRaw('r4', auto.r4); }
    if (fields.mg) { delete auto.mg; if (x && x.fee) { auto.mg = String(x.fee.mg); if (last === 'bk' || fresh && fromUrl.mg == null) setRaw('mg', auto.mg); } else if (last === 'bk' && feeOn) setRaw('mg', defaults.mg); feeOn = !!(x && x.fee); }
    var touched = x && KS.some(function (k, i) { return numOf(k) !== x.y[i]; });
    if (el) el.innerHTML = x ? (touched ? '<b>แก้จากแพ็กเกจเดิมแล้ว</b> ' : '') + (x.after ? 'หลังปีที่ 3 คิด ' + esc(x.after) + ' ' : '') + (x.note ? esc(x.note) + ' ' : '') + (x.to ? (gone(x) ? '<b class="dn">หมดเขตเมื่อ ' : 'ยื่นกู้ได้ถึง ') + thDate(x.to) + (gone(x) ? '</b>' : '') + ' ' : '') + link(x.src, 'ดูประกาศ') + ' ตรวจเมื่อ ' + seen(x.checked)
      : ref ? 'MRR ' + ref.mrr + '% มีผล ' + thDate(ref.from) + ' ' + link(ref.src, 'ดูประกาศ') + ' ตรวจเมื่อ ' + seen(ref.checked) + ' ดอกเบี้ย 3 ปีแรกและส่วนลดให้ใส่ตามใบเสนอของธนาคาร' : 'ใส่ดอกเบี้ยจากใบเสนอของธนาคารได้เอง หรือเลือกธนาคารเพื่อดึง MRR ที่ประกาศล่าสุด';
    refs(); return x || null;
  }
  // วันที่ตรวจ + เตือนเมื่อเก่าเกิน 60 วัน
  var seen = function (iso) { return thDate(iso) + ((Date.now() - Date.parse(iso)) / 864e5 > 60 ? ' <b class="dn">(เกิน 60 วันแล้ว ให้ถามธนาคารอีกครั้ง)</b>' : ''); };
  // รับเฉพาะไฟล์ที่รูปร่างและช่วงตัวเลขถูกต้อง ไม่อย่างนั้นใช้ค่าที่ฝังมากับหน้า
  function goodRates(d) {
    var iso = /^20\d\d-\d\d-\d\d$/, id = /^[A-Z0-9-]{2,12}$/, web = /^https:\/\/[\w.-]+\//, mr = function (v) { return typeof v === 'number' && v > 3 && v < 12; };
    return !!d && Array.isArray(d.refs) && d.refs.length > 0 && Array.isArray(d.home) && Array.isArray(d.car) && iso.test(d.checked)
      && d.refs.every(function (r) { return id.test(r.id) && typeof r.bank === 'string' && mr(r.mrr) && (r.mlr == null || mr(r.mlr)) && (r.mor == null || mr(r.mor)) && iso.test(r.from) && iso.test(r.checked) && web.test(r.src); })
      && d.home.every(function (x) { return id.test(x.id) && typeof x.bank === 'string' && Array.isArray(x.use) && Array.isArray(x.y) && x.y.length === 4 && x.y.every(function (v) { return typeof v === 'number' && v > 0 && v < 15; }) && iso.test(x.checked) && web.test(x.src); });
  }
  function freshRates() {
    if (!window.__GT_RATES__ || !fields.bk || !window.fetch) return;
    fetch('/data/loan-rates.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!goodRates(d) || JSON.stringify(d) === JSON.stringify(LR)) return;
      // ช่องที่ยังเป็นค่าที่ระบบเติมให้ทั้งหมด = เติมค่าใหม่ได้ · ผู้ใช้แก้ไว้แม้ช่องเดียว = ไม่แตะ
      var ks = ['r1', 'r2', 'r3', 'r4', 'mg'].filter(function (k) { return auto[k] != null; }), mine = ks.some(function (k) { return raw(k) !== auto[k]; });
      LR = d; var el = fields.bk[0], names = {}; d.refs.forEach(function (r) { names[r.id] = r.bank + ' MRR ' + r.mrr + '%'; }); d.home.forEach(function (x) { names[x.id] = x.bank + ' ' + x.name; });
      all('option', el).forEach(function (o) { if (!o.value) return; if (names[o.value]) o.textContent = names[o.value]; else if (!d.car.some(function (c) { return c.id === o.value; })) o.remove(); });
      last = ks.length && !mine ? 'bk' : 'rates'; clearTimeout(timer); run();
    }).catch(function () {});
  }
  function refs() {
    var xs = (LR.refs || []).slice().sort(function (p, q) { return p.mrr - q.mrr; }), now = raw('bk'); if (!xs.length) return hide('r-ref'); var pc3 = function (v, x) { return v == null ? '–' : Math.round(v * 1000) / 1000 + '%'; };
    put('r-ref', table(['ธนาคาร', 'MRR', 'MLR', 'MOR', 'มีผล', 'ตรวจเมื่อ', ''], xs.map(function (x) { return [link(x.src, x.bank), { h: '<b>' + (Math.round(x.mrr * 1000) / 1000) + '%</b>', v: x.mrr }, { h: pc3(x.mlr), v: x.mlr }, { h: pc3(x.mor), v: x.mor }, { h: thDate(x.from), v: Date.parse(x.from) }, { h: thDate(x.checked), v: Date.parse(x.checked) }, '<button type="button" class="tbtn" data-bk="' + x.id + '" aria-pressed="' + (x.id === now) + '">' + (x.id === now ? 'กำลังใช้' : 'ใช้') + '</button>']; }), true) + '<p>ระบบเทียบกับหน้าของธนาคารทุกวัน: ' + names(true) + ' ส่วนธนาคารอื่น (' + names(false) + ') ตรวจด้วยมือเป็นระยะ กดชื่อธนาคารเพื่อดูประกาศ MRR ต่ำไม่ได้แปลว่าถูกกว่าเสมอ เพราะแต่ละธนาคารให้ส่วนลดจาก MRR ไม่เท่ากัน</p>');
  }
  var names = function (on) { return LR.refs.filter(function (r) { return (r.auto !== false) === on; }).map(function (r) { return esc(r.bank); }).join(', '); };
  var feeOn = false, bankOn = null, rates = function () { return ['r1', 'r2', 'r3', 'r4'].map(numOf); };
  // เทียบทุกแพ็กเกจด้วยเงินกู้ของผู้ใช้ · f(pack.y) → {pay, y3, all}
  function banks(kind, f) {
    var ps = packs(kind); if (!ps.length) return hide('r-banks');
    var rows = ps.map(function (x) { return { x: x, r: f(x.y, x) }; }).sort(function (p, q) { return p.r.y3 - q.r.y3; }), now = raw('bk'), lo = rows[0].r.y3;
    put('r-banks', table(['', 'เฉลี่ย 3 ปีแรก', 'หลังจากนั้น', 'งวดแรก', kind === 'refi' ? 'ประหยัดใน 3 ปี' : 'ดอกเบี้ย 3 ปีแรก', ''], rows.map(function (z) { var x = z.x; return ['<b>' + esc(x.bank) + '</b><br><small>' + esc(x.name) + (gone(x) ? ' <span class="dn">หมดเขตแล้ว</span>' : '') + '</small>', { h: p2((x.y[0] + x.y[1] + x.y[2]) / 3) + '%', v: x.y[0] + x.y[1] + x.y[2] }, { h: p2(x.y[3]) + '%', v: x.y[3] }, { h: money(z.r.pay), v: z.r.pay }, { h: (kind === 'refi' ? pcMoney(-z.r.y3) : money(z.r.y3)) + (z.r.y3 === lo && rows.length > 1 ? '<br><small class="up">' + (kind === 'refi' ? 'ประหยัดสุดในตาราง' : 'ต่ำสุดในตาราง') + '</small>' : ''), v: z.r.y3 }, '<button type="button" class="tbtn" data-bk="' + esc(x.id) + '" aria-pressed="' + (x.id === now) + '">' + (x.id === now ? 'กำลังใช้' : 'ใช้') + '</button>']; }), true) + '<p>คิดจากเงินกู้และระยะเวลาที่คุณใส่ เป็นอัตราที่ธนาคารประกาศ อัตราที่ได้จริงขึ้นกับรายได้ อาชีพ หลักประกัน และการทำประกัน' + (ps.some(function (x) { return x.ins; }) ? ' แพ็กเกจที่ทำประกันยังไม่รวมค่าเบี้ย ซึ่งอาจสูงกว่าดอกเบี้ยที่ลดให้' : '') + ' ให้ขอใบเสนอจากธนาคารก่อนตัดสินใจ</p>');
  }
  var pcMoney = function (v) { return '<span class="' + (v > 0.5 ? 'up' : v < -0.5 ? 'dn' : '') + '">' + money(v) + '</span>'; };
  var mspan = function (m) { var y = Math.floor(m / 12); return ((y ? y + ' ปี ' : '') + (m % 12 ? m % 12 + ' เดือน' : '')).trim() || '0 เดือน'; };
  var yearsOf = function (n) { return function (i) { return i % 12 ? 'เดือนที่ ' + i : i ? 'ปีที่ ' + i / 12 : 'วันแรก'; }; }, axisY = function (i) { return i < 6 ? 'วันแรก' : 'ปีที่ ' + Math.round(i / 12); };
  var fill = function (v, n) { return v.concat(Array.apply(null, Array(Math.max(0, n - v.length))).map(function () { return 0; })); };

  T.home = function () {
    CUR = 'THB'; bank('home'); need('sp', 'pr', 'dn', 'y', 'r1', 'r2', 'r3', 'r4', 'x', 'lp', 'pay'); var P = numOf('pr') * (1 - numOf('dn') / 100), n = Math.round(numOf('y') * 12), rs = rates(), mk = function (o) { return G.amort(Object.assign({ P: P, n: n, rates: rs, pay: numOf('pay') }, o)); }; if (!(numOf('pr') > 0)) throw new Error('ใส่ราคาบ้านก่อน'); if (!(P > 0)) throw new Error('เงินดาวน์เท่ากับราคาบ้านแล้ว ไม่ต้องกู้');
    var base = mk({}), a = mk({ extra: numOf('x'), lump: numOf('lp') }), plus = a.months < base.months, up = a.months > 37 && base.pay[36] > base.pay[0] * 1.005, y3 = G.upTo(a.int, 36), pr3 = G.upTo(a.pay, 36) - y3;
    say('<p>กู้ ' + money(P) + ' ผ่อนเดือนละ <b>' + money(Math.ceil(a.pay[0])) + '</b>' + (up ? 'แล้วขึ้นเป็น ' + money(Math.ceil(a.pay[36])) + ' หลังปีที่ 3' : 'หมดใน ' + mspan(a.months)) + '</p>' + (plus ? '<p class="sm">โปะตามแผนนี้หมดหนี้เร็วขึ้น <b>' + mspan(base.months - a.months) + '</b> และประหยัดดอกเบี้ย <b>' + money(base.interest - a.interest) + '</b></p>' : '') + tiles([['ดอกเบี้ยตลอดสัญญา', money(a.interest), pct(a.interest / P, 0) + ' ของเงินที่กู้'], ['จ่ายรวม', money(a.paid), 'ไม่รวมเงินดาวน์'], ['ดอกเบี้ย 3 ปีแรก', money(y3), 'เงินต้นลดลง ' + money(pr3)], ['หนี้หมดใน', mspan(a.months), plus ? 'เดิม ' + mspan(base.months) : '']]));
    var N = base.months + 1;
    tabs('r-chart', [['b', 'หนี้ที่เหลือ'], ['i', 'แต่ละปีจ่ายอะไร']], function (k, el) {
      if (k === 'b') return lines(el, { n: N, x: axisY, tip: yearsOf(N), zero: true, fmt: money, axis: short, label: 'หนี้ที่เหลือตามเวลา', series: [{ name: plus ? 'โปะตามแผน' : 'หนี้ที่เหลือ', color: '#1557b0', v: fill(a.bal, N), wide: 1 }].concat(plus ? [{ name: 'ผ่อนตามปกติ', color: '#6b7684', v: base.bal, dash: 1 }] : []) });
      split(el, a);
    });
    banks('home', function (y) { var b = G.amort({ P: P, n: n, rates: y, pay: numOf('pay'), extra: numOf('x'), lump: numOf('lp') }); return { pay: b.pay[0], y3: G.upTo(b.int, 36) }; });
    put('r-extra', table(['โปะเพิ่มเดือนละ', 'หนี้หมดใน', 'เร็วขึ้น', 'ประหยัดดอกเบี้ย', 'ทุก 1 บาทที่โปะ ลดดอกเบี้ย'], [1000, 2000, 3000, 5000, 10000].map(function (x) { var b = mk({ extra: x }), sv = base.interest - b.interest; return [money(x), mspan(b.months), mspan(base.months - b.months), '<b>' + money(sv) + '</b>', nf(sv / (x * b.months), 2) + ' บาท']; })) + '<p>เทียบกับการผ่อนตามปกติโดยไม่โปะ ก่อนโปะให้เช็กสัญญาว่ามีค่าปรับในช่วงแรกหรือไม่</p>');
    put('r-years', table(['ผ่อน', 'งวดแรก', 'หลังปีที่ 3', 'ดอกเบี้ยรวม'], [15, 20, 25, 30, 35, 40].map(function (y) { var b = G.amort({ P: P, n: y * 12, rates: rs }); return [y + ' ปี' + (y * 12 === n ? ' (ที่เลือก)' : ''), money(b.pay[0]), money(b.pay[36]), money(b.interest)]; })));
    sheet('r-year', a, 'home-loan.csv');
  };
  // แท่งซ้อนไม่จำเป็น: ใช้พื้นที่ซ้อนเป็นสัดส่วนดอกเบี้ยกับเงินต้นรายปี
  function byYear(a) { var out = []; for (var y = 0; y * 12 < a.months; y++) { var s = y * 12, e = Math.min(a.months, s + 12), i = 0, p = 0; for (var m = s; m < e; m++) { i += a.int[m]; p += a.pay[m]; } out.push({ y: y + 1, int: i, pay: p, prin: p - i, bal: a.bal[e] }); } return out; }
  function split(el, a) { var ys = byYear(a); columns(el, { label: 'ดอกเบี้ยที่จ่ายแต่ละปี', fmt: short, bars: ys.map(function (r) { return { x: 'ปี ' + r.y, v: r.pay, w: r.int, color: '#1557b0', under: '#e0912f', tip: '<b>ปีที่ ' + r.y + '</b><div><span><i style="background:#1557b0"></i>เงินต้น</span><b>' + money(r.prin) + '</b></div><div><span><i style="background:#e0912f"></i>ดอกเบี้ย</span><b>' + money(r.int) + '</b></div>' }; }) }); el.insertAdjacentHTML('beforeend', '<div class="tlg"><span><i style="background:#1557b0"></i>เงินต้น</span><span><i style="background:#e0912f"></i>ดอกเบี้ย</span></div>'); }
  function sheet(id, a, file) { put(id, table(['ปีที่', 'จ่ายรวม', 'ดอกเบี้ย', 'เงินต้น', 'หนี้ที่เหลือ'], byYear(a).map(function (r) { return [String(r.y), money(r.pay), money(r.int), money(r.prin), money(r.bal)]; }))); csvBtn(slot(id), file, function () { return [['เดือนที่', 'ค่างวด', 'ดอกเบี้ย', 'เงินต้น', 'หนี้ที่เหลือ']].concat(a.pay.map(function (p, i) { return [i + 1, p.toFixed(2), a.int[i].toFixed(2), (p - a.int[i]).toFixed(2), a.bal[i + 1].toFixed(2)]; })); }); }

  T.refinance = function () {
    CUR = 'THB'; bank('refi'); need('sp', 'b', 'n', 'r0', 'p0', 'y', 'r1', 'r2', 'r3', 'r4', 'mg', 'sd', 'ap', 'pn'); var P = numOf('b'), n0 = Math.round(numOf('n') * 12), n1 = Math.round(numOf('y') * 12), same = raw('k') === 'same', p0 = Math.max(numOf('p0'), G.pmt(P, numOf('r0'), n0)), raised = p0 > numOf('p0') + 1, old = { P: P, n: n0, rates: [numOf('r0')], pay: numOf('p0') };
    var fees = [['ค่าจดจำนอง', G.mortgageFee(P, numOf('mg'))], ['อากรแสตมป์', Math.min(10000, P * numOf('sd') / 100)], ['ค่าประเมินและอื่นๆ', numOf('ap')], ['ค่าปรับปิดก่อนกำหนด', P * numOf('pn') / 100]], cost = fees.reduce(function (t, x) { return t + x[1]; }, 0), mk = function (rs) { return { P: P, n: n1, rates: rs, pay: same ? p0 : 0 }; }, z = G.refinance(old, mk(rates()), cost), s3 = z.at(36), all = z.path[z.path.length - 1];
    say((s3 > 0 ? '<p>รีไฟแนนซ์แล้วประหยัดสุทธิใน 3 ปีแรก <b>' + money(s3) + '</b>หลังหักค่าใช้จ่าย ' + money(cost) + ' แล้ว</p>' : '<p>รีไฟแนนซ์แบบนี้ยังไม่คุ้มใน 3 ปีแรก ขาดอยู่ <b>' + money(-s3) + '</b>เพราะดอกเบี้ยที่ลดได้น้อยกว่าค่าใช้จ่าย ' + money(cost) + '</p>') + (raised ? '<p class="sm">ค่างวดที่ใส่น้อยกว่าที่ต้องใช้เพื่อหมดหนี้ตามเวลา จึงคิดที่ ' + money(p0) + '</p>' : '') + tiles([['คุ้มค่าใช้จ่ายใน', z.even ? z.even + ' เดือน' : 'ไม่คุ้ม', 'นับจากวันที่ย้าย'], ['ค่างวด', money(z.neu.pay[0]), 'เดิม ' + money(z.old.pay[0])], ['หนี้หมดใน', mspan(z.neu.months), 'เดิม ' + mspan(z.old.months)], ['ประหยัดตลอดสัญญา', pcMoney(all), 'ถ้าไม่ย้ายอีกเลย']]));
    lines(slot('r-chart'), { n: Math.min(z.path.length, 121), x: axisY, tip: yearsOf(), zero: true, fmt: money, axis: short, label: 'เงินที่ประหยัดสะสมหลังหักค่าใช้จ่าย', series: [{ name: 'ประหยัดสะสมหลังหักค่าใช้จ่าย', color: '#137333', v: z.path.slice(0, 121), wide: 1 }] });
    var d36 = G.upTo(z.old.int, 36), keep = G.solve(function (r) { return G.upTo(G.amort({ P: P, n: n0, rates: [r], pay: p0 }).int, 36) - (G.upTo(z.neu.int, 36) + cost); }, 0, 30);
    put('r-keep', '<p style="margin-top:0">' + (keep > 0 && keep < numOf('r0') ? 'ถ้าธนาคารเดิมยอมลดให้เหลือเฉลี่ย <b>' + nf(keep, 2) + '%</b> หรือต่ำกว่าในช่วง 3 ปี อยู่ที่เดิมจะคุ้มเท่ากับย้ายหรือดีกว่า โดยไม่ต้องทำเรื่องใหม่ ลองขอเลขนี้ก่อน' : 'ดอกเบี้ยที่จ่ายอยู่ต่ำพอแล้วเมื่อเทียบกับแพ็กเกจนี้ การย้ายไม่ช่วยใน 3 ปีแรก') + '</p>');
    put('r-table', table(['', 'อยู่ที่เดิม', 'รีไฟแนนซ์'], [['ค่างวดเดือนแรก', money(z.old.pay[0]), money(z.neu.pay[0])], ['ดอกเบี้ย 3 ปีแรก', money(d36), money(G.upTo(z.neu.int, 36))], ['หนี้ที่เหลือหลัง 3 ปี', money(z.old.bal[36] || 0), money(z.neu.bal[36] || 0)], ['ดอกเบี้ยตลอดสัญญา', money(z.old.interest), money(z.neu.interest)], ['ค่าใช้จ่ายในการย้าย', '–', money(cost)], ['หมดหนี้ใน', mspan(z.old.months), mspan(z.neu.months)]]) + '<p>ค่าใช้จ่าย: ' + fees.filter(function (f) { return f[1] > 0; }).map(function (f) { return f[0] + ' ' + money(f[1]); }).join(' · ') + '</p>');
    var mg0 = feeOn ? Number(defaults.mg) : numOf('mg'), rest = cost - fees[0][1]; // ค่าจดจำนองที่ธนาคารออกให้เป็นของแพ็กเกจนั้นเท่านั้น
    banks('refi', function (y, x) { var q = G.refinance(old, mk(y), rest + G.mortgageFee(P, x.fee ? x.fee.mg : mg0)); return { pay: q.neu.pay[0], y3: -q.at(36) }; });
  };

  T.car = function () {
    CUR = 'THB'; var lead = (LR.car || []).filter(function (x) { return x.id === raw('bk'); })[0], el = $('src'); if (lead) { auto.r = String(lead.rate); auto.k = lead.type; if (last === 'bk' || bankOn === null) { if (last === 'bk' || fromUrl.r == null) setRaw('r', auto.r); if (last === 'bk' || fromUrl.k == null) setRaw('k', auto.k); } } else { delete auto.r; delete auto.k; } bankOn = raw('bk');
    if (el) el.innerHTML = lead ? (lead.note ? esc(lead.note) + ' ' : '') + (lead.to ? (gone(lead) ? '<b class="dn">หมดเขตเมื่อ ' + thDate(lead.to) + '</b> ' : 'ถึง ' + thDate(lead.to) + ' ') : '') + link(lead.src, 'ดูประกาศ') + ' ตรวจเมื่อ ' + thDate(lead.checked || LR.checked) : 'ถามผู้ขายให้ชัดว่าเป็นดอกเบี้ยคงที่หรือลดต้นลดดอก';
    need('cl'); var off = String(G.closeOff(Math.min(+raw('n') - 1, Math.round(numOf('cl'))), +raw('n'))), typed = last === 'of' || (auto.of == null ? fromUrl.of != null : raw('of') !== auto.of); auto.of = off; if (!typed) setRaw('of', off); // ส่วนลดขั้นต่ำตามงวดที่จ่ายแล้ว จนกว่าผู้ใช้จะใส่เอง
    need('pr', 'dn', 'r', 'cl', 'of'); var P = numOf('pr') * (1 - numOf('dn') / 100), n = +raw('n'), flat = raw('k') === 'flat', r = numOf('r'), get = function (P, n) { var p = flat ? G.flatPay(P, r, n) : G.pmt(P, r, n), e = flat ? G.effRate(P, p, n) : r; return { pay: p, eff: e, int: p * n - P }; }; if (!(numOf('pr') > 0)) throw new Error('ใส่ราคารถก่อน'); if (!(P > 0)) throw new Error('เงินดาวน์เท่ากับราคารถแล้ว ไม่ต้องกู้');
    var a = get(P, n), run = G.amort({ P: P, n: n, rates: [a.eff] }), k = Math.min(n - 1, Math.round(numOf('cl'))), half = numOf('pr') * numOf('dn') / 100;
    say('<p>จัดไฟแนนซ์ ' + money(P) + ' ผ่อน ' + n + ' งวด งวดละ <b>' + money(Math.ceil(a.pay)) + '</b></p>' + (flat && r > 0 ? '<p class="sm">ดอกเบี้ยคงที่ ' + p2(r) + '% เท่ากับดอกเบี้ยแบบลดต้นลดดอกราว <b>' + p2(a.eff) + '% ต่อปี</b> ใช้ตัวเลขนี้เวลาเทียบกับสินเชื่ออื่น</p>' : '') + tiles([['ดอกเบี้ยรวม', money(a.int), pct(a.int / P) + ' ของยอดจัด'], ['จ่ายทั้งหมด', money(half + a.pay * n), 'รวมเงินดาวน์ ' + money(half)], ['ดอกเบี้ยแท้จริง', p2(a.eff) + '%', 'ต่อปี แบบลดต้นลดดอก'], ['ผ่อนหมดใน', mspan(n)]]));
    lines(slot('r-chart'), { n: n + 1, x: function (i) { return i ? 'งวด ' + i : 'วันแรก'; }, zero: true, fmt: money, axis: short, label: 'หนี้รถที่เหลือ', series: [{ name: 'เงินต้นที่เหลือ', color: '#1557b0', v: run.bal, wide: 1 }] });
    put('r-table', table(['จำนวนงวด', 'งวดละ', 'ดอกเบี้ยรวม', 'ดอกเบี้ยแท้จริง'], [36, 48, 60, 72, 84].map(function (m) { var z = get(P, m); return [m + ' งวด' + (m === n ? ' (ที่เลือก)' : ''), money(z.pay), money(z.int), p2(z.eff) + '%']; })) + '<p>ใช้ดอกเบี้ยเดียวกันทุกแถว ในทางปฏิบัติยิ่งผ่อนยาว ดอกเบี้ยที่เสนอมักสูงขึ้น</p>');
    put('r-down', table(['ดาวน์', 'เงินดาวน์', 'งวดละ', 'ดอกเบี้ยรวม'], [10, 15, 20, 25, 30, 40].map(function (d) { var z = get(numOf('pr') * (1 - d / 100), n); return [d + '%', money(numOf('pr') * d / 100), money(z.pay), money(z.int)]; })));
    var c = G.closeEarly(P, a.eff, n, k, numOf('of'));
    put('r-close', '<p style="margin-top:0">ปิดบัญชีหลังจ่าย ' + k + ' งวด ต้องจ่ายราว <b>' + money(c.due) + '</b> แทนที่จะผ่อนต่ออีก ' + money(c.rest) + ' ประหยัด <b>' + money(c.cut) + '</b></p>' + table(['', 'จำนวน'], [['ค่างวดที่เหลือ', money(c.rest)], ['ดอกเบี้ยที่ยังไม่ถึงกำหนด', money(c.undue)], ['ส่วนลด ' + numOf('of') + '% ของดอกเบี้ยนั้น', money(-c.cut)], ['ยอดปิดบัญชีโดยประมาณ', '<b>' + money(c.due) + '</b>']]) + '<p>' + (numOf('of') === +off ? 'ใช้ส่วนลดขั้นต่ำตามประกาศของ สคบ. ' + off + '% เพราะจ่ายแล้ว ' + k + ' จาก ' + n + ' งวด' + (k * 3 === n ? ' ครบ 1 ใน 3 พอดีเข้าได้ทั้งขั้น 60% และ 70% ที่นี่ใช้ค่าต่ำกว่า' : '') : 'ใช้ส่วนลดที่คุณใส่เอง ขั้นต่ำตามประกาศของ สคบ. คือ ' + off + '%') + '</p>' + table(['จ่ายมาแล้ว', 'ส่วนลดขั้นต่ำ'], [['ไม่เกิน 1 ใน 3 ของงวดทั้งหมด', '60%'], ['ตั้งแต่ 1 ใน 3 แต่ไม่เกิน 2 ใน 3', '70%'], ['เกิน 2 ใน 3', '100%']]) + '<p>ใช้กับรถที่บุคคลธรรมดาเช่าซื้อไว้ใช้ส่วนตัว สัญญาตั้งแต่ 10 มกราคม 2566 สัญญาก่อนหน้านั้นให้ใส่ส่วนลดตามสัญญา และขอยอดปิดบัญชีจากไฟแนนซ์ก่อนตัดสินใจ ' + link('https://ratchakitcha.soc.go.th/documents/17229725.pdf', 'ดูประกาศ') + '</p>');
  };

  T.afford = function () {
    CUR = 'THB'; need('inc', 'dbt', 'ds', 'r', 'y', 'sv', 'lt', 'fe'); var room = Math.max(0, numOf('inc') * numOf('ds') / 100 - numOf('dbt')), n = Math.round(numOf('y') * 12), L = numOf('lt') / 100, fee = numOf('fe') / 100, sv = numOf('sv');
    if (!(room > 0)) throw new Error('หนี้ที่ผ่อนอยู่เต็มเพดาน ' + numOf('ds') + '% ของรายได้แล้ว ต้องลดหนี้เดิมก่อนจึงจะกู้เพิ่มได้ตามเกณฑ์นี้');
    // ราคาบ้านสูงสุด: เงินที่มีต้องพอดาวน์และค่าใช้จ่ายวันโอน และเงินกู้ไม่เกินทั้งความสามารถผ่อนและ LTV
    var top = function (room, r, sv) { var cap = G.loanFor(room, r, n), byPay = (cap + sv) / (1 + fee), byLtv = 1 - L + fee > 0 ? sv / (1 - L + fee) : Infinity, price = Math.max(0, Math.min(byPay, byLtv, L > 0 ? Math.max(byPay, 0) : 0)); return { cap: cap, price: price, loan: Math.min(cap, price * L, Math.max(0, price * (1 + fee) - sv)), tight: byLtv < byPay }; }, z = top(room, numOf('r'), sv), pay = G.pmt(z.loan, numOf('r'), n);
    say('<p>บ้านที่ซื้อได้โดยไม่ตึงเกินไปราคาไม่เกินราว <b>' + money(Math.floor(z.price / 1e4) * 1e4) + '</b>กู้ ' + money(z.loan) + ' ผ่อนเดือนละ ' + money(pay) + '</p><p class="sm">' + (z.tight ? 'สิ่งที่จำกัดอยู่คือเงินดาวน์ ถ้ามีเงินเก็บเพิ่มจะซื้อได้แพงขึ้น' : 'สิ่งที่จำกัดอยู่คือรายได้ต่อเดือน เงินดาวน์ที่เพิ่มขึ้นช่วยได้บาทต่อบาท') + '</p>' + tiles([['ผ่อนได้อีกเดือนละ', money(room), 'เพดาน ' + numOf('ds') + '% หักหนี้เดิม'], ['กู้ได้ตามรายได้', money(z.cap), 'ที่ดอกเบี้ย ' + p2(numOf('r')) + '%'], ['หนี้ต่อรายได้หลังซื้อ', pct((pay + numOf('dbt')) / numOf('inc'), 0), 'รวมหนี้เดิม'], ['เหลือใช้ต่อเดือน', money(numOf('inc') - pay - numOf('dbt')), 'ก่อนภาษีและค่าใช้จ่าย']]));
    columns(slot('r-chart'), { label: 'ราคาบ้านตามสัดส่วนหนี้ต่อรายได้', fmt: short, bars: [25, 30, 35, 40, 45, 50, 60].map(function (d) { var q = top(Math.max(0, numOf('inc') * d / 100 - numOf('dbt')), numOf('r'), sv); return { x: d + '%', v: q.price, color: d === numOf('ds') ? '#13151b' : d <= 40 ? '#4f8f66' : '#c98a2b', tip: '<b>หนี้ไม่เกิน ' + d + '% ของรายได้</b><div><span>ราคาบ้าน</span><b>' + money(q.price) + '</b></div><div><span>กู้</span><b>' + money(q.loan) + '</b></div>' }; }) });
    var ys = [20, 25, 30, 35, 40], rs = [-2, -1, 0, 1, 2].map(function (d) { return Math.round((numOf('r') + d) * 100) / 100; }).filter(function (v) { return v >= 0; });
    put('r-table', table(['ดอกเบี้ย'].concat(ys.map(function (y) { return 'ผ่อน ' + y + ' ปี'; })), rs.map(function (r) { return [p2(r) + '%'].concat(ys.map(function (y) { return money(G.loanFor(room, r, y * 12)); })); })) + '<p>วงเงินกู้สูงสุดจากเงินผ่อนเดือนละ ' + money(room) + ' ยังไม่คิดเพดาน LTV</p>');
    put('r-debt', table(['ถ้าลดหนี้เดิมลงเดือนละ', 'กู้ได้เพิ่ม'], [1000, 2000, 5000, 10000].filter(function (x) { return x <= numOf('dbt'); }).map(function (x) { return [money(x), '<b>' + money(G.loanFor(x, numOf('r'), n)) + '</b>']; }).concat([[numOf('dbt') > 0 ? 'ปิดหนี้เดิมทั้งหมด (' + money(numOf('dbt')) + ')' : 'ไม่มีหนี้เดิม', '<b>' + money(G.loanFor(numOf('dbt'), numOf('r'), n)) + '</b>']])));
  };

  T.debt = function () {
    CUR = 'THB'; need('x'); var ds = []; for (var i = 1; i <= 4; i++) { need('b' + i, 'a' + i, 'm' + i); if (numOf('b' + i) > 0) ds.push({ name: DN[i - 1], bal: numOf('b' + i), rate: numOf('a' + i), min: numOf('m' + i) }); } if (!ds.length) throw new Error('ใส่ยอดหนี้อย่างน้อยหนึ่งก้อน');
    var x = numOf('x'), hi = G.payoff(ds, x, 'high'), sm = G.payoff(ds, x, 'small'), mi = G.payoff(ds, 0, 'min'), total = ds.reduce(function (t, d) { return t + d.bal; }, 0), bud = ds.reduce(function (t, d) { return t + d.min; }, 0) + x;
    if (!hi.done) { var bad = ds.filter(function (d) { return d.min <= d.bal * d.rate / 1200; })[0]; throw new Error('จ่ายเดือนละ ' + money(bud) + ' ไม่พอจะปลดหนี้ได้ใน 50 ปี' + (bad ? ' เพราะ' + bad.name + 'มีดอกเบี้ยเดือนละ ' + money(bad.bal * bad.rate / 1200) + ' มากกว่าหรือเท่ากับที่จ่าย' : '') + ' ลองเพิ่มเงินที่จ่ายต่อเดือน'); }
    var sv = mi.interest - hi.interest;
    say('<p>จ่ายรวมเดือนละ ' + money(bud) + ' โดยปิดก้อนดอกเบี้ยสูงก่อน จะหมดหนี้ใน <b>' + mspan(hi.months) + '</b></p><p class="sm">' + (mi.done && sv < 1 ? 'ตอนนี้จ่ายเท่าขั้นต่ำ ลองเพิ่มเงินต่อเดือนเพื่อดูว่าหมดเร็วขึ้นแค่ไหน' : mi.done ? 'ถ้าจ่ายแค่ขั้นต่ำจะใช้เวลา ' + mspan(mi.months) + ' และเสียดอกเบี้ยมากกว่า ' + money(sv) : 'ถ้าจ่ายแค่ขั้นต่ำ หนี้ชุดนี้จะไม่หมดใน 50 ปี') + '</p>' + tiles([['หนี้ทั้งหมด', money(total), ds.length + ' ก้อน'], ['ดอกเบี้ยที่ต้องจ่าย', money(hi.interest), 'ถ้าปิดดอกสูงก่อน'], ['ปิดก้อนเล็กก่อน', mspan(sm.months), sm.interest - hi.interest > 1 ? 'เสียดอกเพิ่ม ' + money(sm.interest - hi.interest) : 'ดอกเบี้ยเท่ากัน']]));
    var N = Math.min(mi.done ? mi.months : hi.months * 2, Math.max(hi.months * 3, 24)) + 1, cut = function (v) { return fill(v.slice(0, N), N); };
    lines(slot('r-chart'), { n: N, x: function (i) { return i ? 'เดือนที่ ' + i : 'วันนี้'; }, zero: true, fmt: money, axis: short, label: 'หนี้รวมที่เหลือ', series: [{ name: 'ดอกสูงก่อน', color: '#1557b0', v: cut(hi.path), wide: 1 }, { name: 'ก้อนเล็กก่อน', color: '#c26a00', v: cut(sm.path) }, { name: 'จ่ายแค่ขั้นต่ำ', color: '#6b7684', v: mi.path.length < N ? fill(mi.path, N) : mi.path.slice(0, N), dash: 1 }] });
    var ord = ds.map(function (d, i) { return { d: d, h: hi.ends[i], s: sm.ends[i] }; }).sort(function (p, q) { return p.h - q.h; });
    put('r-order', table(['ก้อนหนี้', 'ดอกเบี้ยเดือนนี้', 'หมดเมื่อ (ดอกสูงก่อน)', 'หมดเมื่อ (ก้อนเล็กก่อน)'], ord.map(function (z) { return [esc(z.d.name) + '<br><small>' + money(z.d.bal) + ' ที่ ' + p2(z.d.rate) + '%</small>', money(z.d.bal * z.d.rate / 1200), 'เดือนที่ ' + z.h, 'เดือนที่ ' + z.s]; })) + '<p>ก้อนไหนหมดแล้ว เงินที่เคยจ่ายก้อนนั้นจะย้ายไปก้อนถัดไป ยอดที่จ่ายต่อเดือนจึงเท่าเดิมตลอด วิธีดอกสูงก่อนเสียดอกน้อยที่สุด วิธีก้อนเล็กก่อนเห็นหนี้หมดไปทีละก้อนเร็วกว่า</p>');
    put('r-table', table(['จ่ายเพิ่มจากขั้นต่ำ', 'หมดหนี้ใน', 'ดอกเบี้ยรวม'], [0, 1000, 2000, 5000, 10000, 20000].concat([0, 1000, 2000, 5000, 10000, 20000].indexOf(x) < 0 ? [x] : []).sort(function (p, q) { return p - q; }).map(function (e) { var z = G.payoff(ds, e, 'high'); return [money(e) + (e === x ? ' (ที่เลือก)' : ''), z.done ? mspan(z.months) : 'ไม่หมดใน 50 ปี', z.done ? money(z.interest) : '–']; })));
  };
  var DN = ['บัตรเครดิต', 'สินเชื่อส่วนบุคคล', 'ผ่อนรถ', 'หนี้อื่น'];

  T.rentbuy = function () {
    CUR = 'THB'; need('pr', 'dn', 'r', 'ly', 'rt', 'y', 'hg', 'rg', 'ret', 'kp', 'bc', 'sc'); var o = { price: numOf('pr'), down: numOf('pr') * numOf('dn') / 100, rate: numOf('r'), loanYears: Math.round(numOf('ly')), rent: numOf('rt'), rentGrow: numOf('rg'), homeGrow: numOf('hg'), keep: numOf('kp'), buyCost: numOf('bc'), sellCost: numOf('sc'), ret: numOf('ret'), years: Math.round(numOf('y')) }, z = G.rentBuy(o), Y = o.years, d = z.buy[Y] - z.rent[Y], f = z.first, long = G.rentBuy(Object.assign({}, o, { years: 40 }));
    var par = G.solve(function (r) { var q = G.rentBuy(Object.assign({}, o, { rent: r })); return q.buy[Y] - q.rent[Y]; }, 0, o.price / 20);
    say('<p>ถ้าอยู่ ' + Y + ' ปี ' + (Math.abs(d) < o.price * 0.01 ? 'สองทางแทบไม่ต่างกัน ห่างกันเพียง <b>' : (d >= 0 ? 'ซื้อ' : 'เช่า') + 'แล้วรวยกว่าราว <b>') + money(Math.abs(d)) + '</b>' + (isFinite(par) ? 'จุดที่เท่ากันคือค่าเช่าเดือนละ ' + money(Math.round(par / 100) * 100) : '') + '</p><p class="sm">' + (long.even ? 'ด้วยตัวเลขชุดนี้ การซื้อเริ่มคุ้มกว่าเมื่ออยู่ตั้งแต่ ' + long.even + ' ปีขึ้นไป' : 'ด้วยตัวเลขชุดนี้ การซื้อไม่คุ้มกว่าการเช่าแม้อยู่ 40 ปี') + '</p>' + tiles([['ซื้อ จ่ายเดือนแรก', money(f.buy), 'ผ่อน ' + money(z.loan.pay[0] || 0) + ' และค่าดูแล'], ['เช่า จ่ายเดือนแรก', money(f.rent), 'ส่วนต่าง ' + money(Math.abs(f.buy - f.rent)) + ' นำไปลงทุน'], ['เงินที่ใช้ตอนซื้อ', money(o.down + o.price * o.buyCost / 100), 'ดาวน์และค่าใช้จ่ายวันโอน'], ['ค่าเช่าต่อราคาบ้าน', pct(o.rent * 12 / o.price), 'ต่อปี']]));
    lines(slot('r-chart'), { n: Y + 1, x: function (i) { return i ? 'ปีที่ ' + i : 'วันแรก'; }, fmt: money, axis: short, zero: true, label: 'ความมั่งคั่งสุทธิของการซื้อเทียบกับเช่า', series: [{ name: 'ซื้อ (ขายบ้านหักหนี้แล้ว)', color: '#1557b0', v: z.buy, wide: 1 }, { name: 'เช่าแล้วลงทุนส่วนต่าง', color: '#c26a00', v: z.rent }] });
    var hs = [-1, 0, 1, 2, 3, 5], rr = [2, 4, 6, 8];
    put('r-table', table(['บ้านขึ้นปีละ'].concat(rr.map(function (r) { return 'ลงทุนได้ปีละ ' + r + '%'; })), hs.map(function (h) { return [h + '%'].concat(rr.map(function (r) { var q = G.rentBuy(Object.assign({}, o, { homeGrow: h, ret: r })), v = q.buy[Y] - q.rent[Y]; return { h: (v >= 0 ? 'ซื้อ +' : 'เช่า +') + short(Math.abs(v)), v: v, s: heat(v, o.price * 0.6) }; })); })) + '<p>ใครได้มากกว่าเมื่อครบ ' + Y + ' ปี สีเขียวคือซื้อดีกว่า สีแดงคือเช่าดีกว่า</p>');
  };

  T.prepay = function () {
    CUR = 'THB'; need('b', 'r', 'n', 'x', 'ret', 'v'); var o = { P: numOf('b'), rate: numOf('r'), n: Math.round(numOf('n') * 12), extra: numOf('x'), ret: numOf('ret'), vol: numOf('v') }; if (!(o.P > 0 && o.extra > 0)) throw new Error('ใส่หนี้ที่เหลือและเงินที่มีเหลือต่อเดือน'); var z = G.prepay(o, 1000), d = z.inv - z.pre, N = z.prePath.length;
    say('<p>เมื่อครบสัญญาเดิม ' + (d >= 0 ? 'ลงทุน' : 'โปะหนี้') + 'น่าจะมีเงินมากกว่าอีกทาง <b>' + money(Math.abs(d)) + '</b>' + 'ถ้าลงทุนได้ปีละ ' + o.ret + '% ตามที่คาด</p><p class="sm">โปะหนี้เท่ากับได้ผลตอบแทนแน่นอนปีละ ' + p2(z.even) + '% การลงทุนต้องได้มากกว่านี้หลังภาษีและค่าธรรมเนียมจึงจะชนะ</p>' + tiles([['โอกาสที่ลงทุนชนะ', pct(z.chance, 0), 'จาก 1,000 เส้นทางตลาด'], ['โปะแล้วหมดหนี้ใน', mspan(z.fast.months), 'เร็วขึ้น ' + mspan(z.base.months - z.fast.months)], ['ดอกเบี้ยที่ประหยัด', money(z.base.interest - z.fast.interest), 'ถ้าโปะ'], ['ค่างวดปกติ', money(z.base.pay[0]), 'จ่ายทั้งสองทาง']]));
    lines(slot('r-chart'), { n: N, x: axisY, tip: yearsOf(), zero: true, fmt: money, axis: short, label: 'พอร์ตลงทุนหักหนี้บ้าน', series: [{ name: 'ลงทุน', color: '#137333', v: z.invPath.map(function (v, i) { return v - (z.base.bal[i] || 0); }), wide: 1 }, { name: 'โปะหนี้', color: '#1557b0', v: z.prePath.map(function (v, i) { return v - (z.fast.bal[i] || 0); }) }] });
    slot('r-chart').insertAdjacentHTML('beforeend', '<p>เส้นคือเงินลงทุนลบหนี้บ้านที่เหลือ ใครอยู่สูงกว่าคือฐานะดีกว่าในตอนนั้น</p>');
    put('r-table', table(['ลงทุนได้ปีละ', 'โปะหนี้', 'ลงทุน', 'ส่วนต่าง'], [2, 3, 4, 5, 6, 7, 8, 10].map(function (r) { var q = G.prepay(Object.assign({}, o, { ret: r })); return [r + '%', money(q.pre), money(q.inv), pcMoney(q.inv - q.pre) + (q.inv >= q.pre ? ' ลงทุน' : ' โปะ')]; })) + '<p>เงินที่มีในวันครบสัญญาเดิม หลังไม่มีหนี้บ้านแล้วทั้งสองทาง</p>');
  };

  // ── เงินในชีวิตประจำวัน ────────────────────────────────────────────
  var BLUE = '#1557b0', GREEN = '#137333', AMBER = '#c26a00', GREY = '#6b7684', RED = '#b3261e', yearN = function (i) { return i ? 'ปีที่ ' + i : 'วันนี้'; }, sum = function (a) { return a.reduce(function (t, x) { return t + x; }, 0); };
  var bars = function (el, name, xs) { columns(el, { label: name, fmt: short, bars: xs.map(function (x) { return { x: x[0], v: x[1], color: x[2], tip: '<b>' + esc(x[0]) + '</b><div><span>' + (x[3] || 'จำนวน') + '</span><b>' + money(x[1]) + '</b></div>' }; }) }); };
  var vals = function () { var o = {}; [].forEach.call(arguments, function (k) { need(k); o[k] = numOf(k); }); return o; };
  var picked = function (list, v) { return (list.indexOf(v) < 0 ? list.concat([v]) : list.slice()).sort(function (p, q) { return p - q; }); };

  T.budget = function () {
    CUR = 'THB'; var o = vals('inc', 'hm', 'fd', 'tr', 'bi', 'de', 'ot', 'fu', 'sh'), f = raw('f').split('-').map(Number), I = o.inc; if (!(I > 0)) throw new Error('ใส่เงินเข้าต่อเดือนก่อน');
    var nd = sum([o.hm, o.fd, o.tr, o.bi, o.de, o.ot]), wt = o.fu + o.sh, sv = I - nd - wt, names = ['ของจำเป็น', 'ของที่อยากได้', 'เงินออมและลงทุน'], act = [nd, wt, sv], over = [nd - I * f[0] / 100, wt - I * f[1] / 100], big = over[0] >= over[1] ? 0 : 1;
    say('<p>' + (sv < 0 ? 'ใช้เกินรายได้เดือนละ <b>' + money(-sv) + '</b> ต้องลดรายจ่ายหรือหารายได้เพิ่มก่อน' : 'เหลือออมเดือนละ <b>' + money(sv) + '</b>คิดเป็น ' + pct(sv / I, 0) + ' ของเงินที่เข้า') + '</p><p class="sm">' + (over[big] > 0.5 ? names[big] + 'เกินสูตรอยู่เดือนละ ' + money(over[big]) : 'รายจ่ายทั้งสองกลุ่มอยู่ในสูตรแล้ว') + '</p>' + tiles([['ของจำเป็น', pct(nd / I, 0), money(nd)], ['ของที่อยากได้', pct(wt / I, 0), money(wt)], ['ออมทั้งปี', money(sv * 12), 'ถ้าทำได้ทุกเดือน']]));
    put('r-table', table(['', 'ใช้จริง', 'ตามสูตร', 'ต่างกัน'], names.map(function (n, i) { var d = act[i] - I * f[i] / 100, good = i === 2 ? d >= 0 : d <= 0; return [n, money(act[i]) + ' <small>(' + pct(act[i] / I, 0) + ')</small>', money(I * f[i] / 100) + ' <small>(' + f[i] + '%)</small>', '<span class="' + (Math.abs(d) < 0.5 ? '' : good ? 'up' : 'dn') + '">' + (d > 0.5 ? '+' : '') + money(d) + '</span>']; })));
    bars(slot('r-chart'), 'รายจ่ายแต่ละกลุ่มต่อเดือน', [['ที่อยู่', o.hm, BLUE], ['อาหาร', o.fd, BLUE], ['เดินทาง', o.tr, BLUE], ['บิล', o.bi, BLUE], ['ผ่อนหนี้', o.de, BLUE], ['อื่นๆ', o.ot, BLUE], ['เที่ยว', o.fu, AMBER], ['ช้อป', o.sh, AMBER], ['ออม', sv, sv < 0 ? RED : GREEN]].filter(function (x) { return x[1]; }));
    if (sv > 0) put('r-save', table(['ออมต่อเนื่อง', 'ไม่ได้ดอกเบี้ย', 'โตปีละ 3%', 'โตปีละ 6%'], [1, 3, 5, 10].map(function (y) { return [y + ' ปี'].concat([0, 3, 6].map(function (r) { return money(G.future({ now: 0, monthly: sv, months: y * 12, rate: r }).end); })); }))); else hide('r-save');
  };

  T.emergency = function () {
    CUR = 'THB'; var o = vals('m', 'k', 'n', 's', 'r'); if (!(o.m > 0)) throw new Error('ใส่รายจ่ายจำเป็นต่อเดือนก่อน');
    var when = function (goal) { if (o.n >= goal) return 0; var F = G.future({ now: o.n, monthly: o.s, months: 600, rate: o.r }).path; for (var i = 1; i < F.length; i++) if (F[i] >= goal - 0.5) return i; return -1; }, goal = o.m * o.k, t = when(goal), have = o.n / o.m, F = G.future({ now: o.n, monthly: o.s, months: Math.max(12, t > 0 ? t + 3 : 36), rate: o.r }).path, tx = function (x) { return x === 0 ? 'ครบแล้ว' : x < 0 ? 'ไม่ครบใน 50 ปี' : mspan(x); };
    say('<p>' + (t === 0 ? 'เงินสำรองครบแล้ว อยู่ได้ <b>' + nf(have, 1) + ' เดือน</b>' : 'ต้องมี ' + money(goal) + ' ขาดอีก <b>' + money(goal - o.n) + '</b>') + '</p><p class="sm">' + (t === 0 ? 'เงินที่เกินเป้าอยู่ ' + money(o.n - goal) + ' นำไปลงทุนต่อได้' : t < 0 ? 'เก็บเท่านี้ยังไม่ถึงเป้า ลองเพิ่มเงินที่เก็บต่อเดือน' : 'เก็บเดือนละ ' + money(o.s) + ' จะครบใน ' + mspan(t)) + '</p>' + tiles([['ตอนนี้อยู่ได้', nf(have, 1) + ' เดือน', 'ถ้าไม่มีรายได้เลย'], ['เป้าหมาย', money(goal), o.k + ' เดือน'], ['มีแล้ว', pct(Math.min(1, o.n / goal), 0), 'ของเป้าหมาย']]));
    lines(slot('r-chart'), { n: F.length, x: function (i) { return i ? 'เดือนที่ ' + i : 'วันนี้'; }, zero: true, fmt: money, axis: short, label: 'เงินสำรองในแต่ละเดือน', series: [{ name: 'เงินสำรอง', color: BLUE, v: F, wide: 1 }, { name: 'เป้าหมาย', color: AMBER, v: F.map(function () { return goal; }), dash: 1 }] });
    put('r-table', table(['อยู่ได้', 'ต้องมี', 'ขาดอีก', 'ครบใน'], picked([1, 3, 6, 9, 12], o.k).map(function (k) { return [k + ' เดือน' + (k === o.k ? ' (ที่เลือก)' : ''), money(o.m * k), money(Math.max(0, o.m * k - o.n)), tx(when(o.m * k))]; })));
  };

  T.networth = function () {
    CUR = 'THB'; var o = vals('ca', 'iv', 'pv', 'ho', 'cr', 'oa', 'hl', 'cl', 'cd', 'ol', 'inc', 'ex', 'pay'), A = [['เงินสด', o.ca], ['หุ้นและกองทุน', o.iv], ['กองทุนเกษียณ', o.pv], ['บ้าน', o.ho], ['รถ', o.cr], ['อื่นๆ', o.oa]], D = [['หนี้บ้าน', o.hl], ['หนี้รถ', o.cl], ['บัตรและสินเชื่อ', o.cd], ['หนี้อื่น', o.ol]], a = sum(A.map(function (x) { return x[1]; })), d = sum(D.map(function (x) { return x[1]; })), net = a - d;
    say('<p>ทรัพย์สินสุทธิ <b>' + money(net) + '</b></p><p class="sm">ถ้าขายทุกอย่างวันนี้แล้วปิดหนี้หมด จะเหลือเงินเท่านี้</p>' + tiles([['ของที่มี', money(a)], ['หนี้ทั้งหมด', money(d), a ? pct(d / a, 0) + ' ของที่มี' : ''], ['ไม่นับบ้านและรถ', money(net - o.ho - o.cr + o.hl + o.cl), 'เงินที่ใช้ได้จริงกว่า'], ['เหลือต่อเดือน', money(o.inc - o.ex)]]));
    var ck = function (n, v, tx, ok, mid, rule) { return [n, isFinite(v) ? tx : '–', isFinite(v) ? '<span class="' + (ok ? 'up' : mid ? '' : 'dn') + '">' + (ok ? 'ดี' : mid ? 'พอใช้' : 'ควรปรับ') + '</span>' : '–', rule]; }, q1 = o.ex ? o.ca / o.ex : NaN, q2 = a ? d / a : NaN, q3 = o.inc ? o.pay / o.inc : NaN, q4 = o.inc ? (o.inc - o.ex) / o.inc : NaN, q5 = net > 0 ? (o.iv + o.pv) / net : NaN;
    put('r-check', table(['', 'ของคุณ', 'ผล', 'แนวทางคร่าวๆ'], [ck('เงินสดอยู่ได้กี่เดือน', q1, nf(q1, 1) + ' เดือน', q1 >= 6, q1 >= 3, '3 ถึง 6 เดือนขึ้นไป'), ck('หนี้ต่อของที่มี', q2, pct(q2, 0), q2 <= 0.5, q2 <= 0.7, 'ไม่เกิน 50%'), ck('ค่าผ่อนต่อรายได้', q3, pct(q3, 0), q3 <= 0.35, q3 <= 0.45, 'ไม่เกิน 35%'), ck('ออมต่อรายได้', q4, pct(q4, 0), q4 >= 0.2, q4 >= 0.1, '10% ถึง 20% ขึ้นไป'), ck('เงินลงทุนต่อทรัพย์สินสุทธิ', q5, pct(q5, 0), q5 >= 0.5, q5 >= 0.25, '50% ขึ้นไป')]));
    bars(slot('r-chart'), 'ของที่มีเป็นบวก หนี้เป็นลบ', A.map(function (x) { return [x[0], x[1], BLUE]; }).concat(D.map(function (x) { return [x[0], -x[1], RED]; })).filter(function (x) { return x[1]; }));
    if (a > 0) put('r-table', table(['ของที่มี', 'มูลค่า', 'สัดส่วน'], A.filter(function (x) { return x[1]; }).map(function (x) { return [x[0], money(x[1]), pct(x[1] / a, 0)]; }))); else hide('r-table');
  };

  T.cover = function () {
    CUR = 'THB'; var o = vals('m', 'y', 'de', 'ed', 'fi', 'as', 'co', 'r', 'inf'), Y = Math.round(o.y), live = function (y) { return G.needNow(o.m * 12, y, o.r, o.inf); }, total = function (y) { return live(y) + o.de + o.ed + o.fi; }, all0 = total(Y), gap = all0 - o.as - o.co;
    say('<p>' + (gap > 0 ? 'ควรมีทุนประกันเพิ่มอีกราว <b>' + money(Math.ceil(gap / 10000) * 10000) + '</b>' : 'เงินและทุนประกันที่มี <b>พอแล้ว</b> เกินอยู่ราว ' + money(-gap)) + '</p><p class="sm">ถ้าวันนี้ไม่มีรายได้ของคุณ ครอบครัวต้องใช้เงินรวม ' + money(all0) + '</p>' + tiles([['ค่าใช้จ่ายครอบครัว', money(live(Y)), Y + ' ปี คิดเป็นเงินก้อนวันนี้'], ['หนี้และค่าเรียน', money(o.de + o.ed)], ['มีแล้ว', money(o.as + o.co), 'เงินที่ใช้ได้และทุนประกัน']]));
    put('r-table', table(['รายการ', 'จำนวน'], [['ครอบครัวใช้เดือนละ ' + money(o.m) + ' นาน ' + Y + ' ปี', money(live(Y))], ['ปิดหนี้', money(o.de)], ['ค่าเรียนลูก', money(o.ed)], ['ค่าใช้จ่ายครั้งสุดท้าย', money(o.fi)], ['<b>ต้องใช้ทั้งหมด</b>', '<b>' + money(all0) + '</b>'], ['หัก เงินและการลงทุนที่ใช้ได้', money(-o.as)], ['หัก ทุนประกันที่มี', money(-o.co)], [gap > 0 ? '<b>ยังขาด</b>' : '<b>เกินอยู่</b>', '<b>' + money(Math.abs(gap)) + '</b>']]));
    if (o.m > 0) { var v = live(Y), p = [v]; for (var i = 0; i < Y; i++) { v = (v - o.m * 12 * Math.pow(1 + o.inf / 100, i)) * (1 + o.r / 100); p.push(Math.max(0, v)); } lines(slot('r-chart'), { n: Y + 1, x: function (i) { return i ? 'ปีที่ ' + i : 'วันแรก'; }, zero: true, fmt: money, axis: short, label: 'เงินก้อนสำหรับค่าใช้จ่ายครอบครัวที่เหลือ', series: [{ name: 'เงินที่เหลือ', color: BLUE, v: p, wide: 1 }] }); slot('r-chart').insertAdjacentHTML('beforeend', '<p>เฉพาะเงินก้อนสำหรับค่าใช้จ่ายรายเดือน ถอนเพิ่มตามเงินเฟ้อทุกปี</p>'); } else hide('r-chart');
    put('r-more', table(['ต้องดูแลอีก', 'ต้องใช้ทั้งหมด', 'ทุนที่ยังขาด'], picked([5, 10, 15, 20, 25, 30], Y).map(function (y) { return [y + ' ปี' + (y === Y ? ' (ที่เลือก)' : ''), money(total(y)), money(Math.max(0, total(y) - o.as - o.co))]; })));
  };

  // The deposit formula works in whole years, so say so when the input is not one.
  var whole = function (y, Y) { return Math.abs(y - Y) > 1e-9 ? 'คิดเป็นปีเต็ม ' + Y + ' ปี ' : ''; };
  T.deposit = function () {
    CUR = 'THB'; var one = raw('q') === 'n'; ['n', 't'].forEach(function (k) { fields[k][0].closest('.tf').hidden = !one; }); fields.m[0].closest('.tf').hidden = one;
    var o = vals(one ? 'n' : 'm', 'r', 'y', 'tx', 'inf'), Y = Math.round(o.y), go = function (r) { return one ? G.termDeposit({ now: o.n, rate: r, term: +raw('t'), years: Y, tax: o.tx }) : G.monthlyDeposit({ monthly: o.m, rate: r, years: Y, tax: o.tx }); }, z = go(o.r), got = z.end - z.put, netR = o.r * (1 - o.tx / 100), real = z.path.map(function (v, i) { return v / Math.pow(1 + o.inf / 100, i); }); if (!(z.put > 0)) throw new Error('ใส่จำนวนเงินที่ฝากก่อน');
    say('<p>ได้ดอกเบี้ยเข้ากระเป๋า <b>' + money(got) + '</b>ใน ' + Y + ' ปี</p><p class="sm">' + whole(o.y, Y) + (netR >= o.inf ? 'หลังภาษีเหลือปีละราว ' + p2(netR) + '% ยังไม่แพ้เงินเฟ้อที่ตั้งไว้' : 'หลังภาษีเหลือปีละราว ' + p2(netR) + '% น้อยกว่าเงินเฟ้อที่ตั้งไว้ กำลังซื้อจึงลดลง') + '</p>' + tiles([['เงินทั้งหมด', money(z.end)], ['เงินที่ฝาก', money(z.put)], ['ภาษีที่ถูกหัก', money(o.tx < 100 ? got / (1 - o.tx / 100) - got : 0)], ['คิดเป็นค่าเงินวันนี้', money(real[Y]), 'ถ้าของแพงขึ้นปีละ ' + o.inf + '%']]));
    put('r-table', table(['ดอกเบี้ยต่อปี', 'ดอกเบี้ยหลังภาษี', 'เงินทั้งหมด'], picked([0.5, 1, 1.5, 2, 2.5, 3], o.r).map(function (r) { var q = go(r); return [r + '%' + (r === o.r ? ' (ที่เลือก)' : ''), money(q.end - q.put), money(q.end)]; })));
    lines(slot('r-chart'), { n: Y + 1, x: yearN, zero: !one, fmt: money, axis: short, label: 'เงินในบัญชีเทียบกำลังซื้อ', series: [{ name: 'เงินในบัญชี', color: BLUE, v: z.path, wide: 1 }, { name: 'ค่าเงินวันนี้', color: AMBER, v: real, dash: 1 }] });
  };

  T.bond = function () {
    CUR = 'THB'; var o = vals('n', 'px', 'c', 'y', 'tx'), f = +raw('f'), N = Math.max(1, Math.round(o.y * f)), Y = N / f, ytm = G.bondYield(o.px, o.c, N, f), net = G.bondYield(o.px, o.c * (1 - o.tx / 100), N, f), units = o.n / o.px, cp = units * o.c * (1 - o.tx / 100);
    say('<p>ถือจนครบกำหนดได้ผลตอบแทนปีละ <b>' + p2(net) + '%</b>หลังหักภาษีดอกเบี้ย</p><p class="sm">' + (Math.abs(Y - o.y) > 1e-9 ? 'คิดเป็นงวดเต็ม ' + nf(Y, 2) + ' ปี ' : '') + 'ก่อนภาษี ' + p2(ytm) + '% ต่อปี เทียบกับดอกเบี้ยหน้าตั๋ว ' + p2(o.c) + '%</p>' + tiles([['ดอกเบี้ยรับต่อปี', money(cp), 'หลังภาษี'], ['เงินคืนเมื่อครบกำหนด', money(units * 100)], ['กำไรรวมหลังภาษี', money(cp * Y + units * 100 - o.n), 'ตลอด ' + nf(Y, Y % 1 ? 2 : 0) + ' ปี']]));
    put('r-table', table(['ดอกเบี้ยตลาด', 'ราคาต่อ 100', 'เงินของคุณถ้าขายวันนี้', 'เปลี่ยน'], [-2, -1, -0.5, 0, 0.5, 1, 2, 3].map(function (d) { var p = G.bondPrice(o.c, N, f, ytm + d); return [(d > 0 ? 'ขึ้น ' + d + '%' : d < 0 ? 'ลง ' + -d + '%' : 'เท่าเดิม'), p2(p), money(units * p), pc(p / o.px - 1)]; })));
    var ys = []; for (var i = 1; i <= Math.ceil(Y); i++) { var k = Math.min(1, Y - i + 1); ys.push(['ปีที่ ' + i, cp * k + (i === Math.ceil(Y) ? units * 100 : 0), i === Math.ceil(Y) ? GREEN : BLUE, i === Math.ceil(Y) ? 'ดอกเบี้ยและเงินต้น' : 'ดอกเบี้ย']); } bars(slot('r-chart'), 'เงินที่ได้รับแต่ละปีหลังภาษี', ys);
  };

  T.inflation = function () {
    CUR = 'THB'; var o = vals('n', 'i', 'y', 'r'), Y = Math.round(o.y), k = 1 + o.i / 100, up = o.n * Math.pow(k, Y), left = o.n / Math.pow(k, Y), rr = (1 + o.r / 100) / k - 1, idle = [], inv = []; for (var y = 0; y <= Y; y++) { idle.push(o.n / Math.pow(k, y)); inv.push(o.n * Math.pow(1 + rr, y)); }
    say('<p>อีก ' + Y + ' ปี เงิน ' + money(o.n) + ' จะซื้อของได้เท่ากับ <b>' + money(left) + '</b>ของวันนี้</p><p class="sm">ของที่ราคา ' + money(o.n) + ' วันนี้ จะราคาราว ' + money(up) + '</p>' + tiles([['กำลังซื้อที่เปลี่ยนไป', pc(left / o.n - 1, 0), 'ถ้าเก็บไว้เฉยๆ'], ['ผลตอบแทนหลังเงินเฟ้อ', pc(rr, 2), 'ต่อปี ถ้าได้ปีละ ' + o.r + '%'], ['ถ้าฝากหรือลงทุน', money(inv[Y]), 'คิดเป็นค่าเงินวันนี้']].concat(o.i > 0 ? [['ของแพงขึ้นเท่าตัวใน', nf(Math.log(2) / Math.log(k), 0) + ' ปี']] : [])));
    lines(slot('r-chart'), { n: Y + 1, x: yearN, zero: true, fmt: money, axis: short, label: 'กำลังซื้อคิดเป็นค่าเงินวันนี้', series: [{ name: 'เก็บไว้เฉยๆ', color: AMBER, v: idle, wide: 1 }, { name: 'ได้ปีละ ' + o.r + '%', color: BLUE, v: inv }] });
    var ys = [5, 10, 20, 30]; put('r-table', table(['เงินเฟ้อต่อปี'].concat(ys.map(function (y) { return y + ' ปี'; })), picked([1, 2, 3, 4, 5], o.i).map(function (i) { return [i + '%'].concat(ys.map(function (y) { var v = o.n / Math.pow(1 + i / 100, y); return { h: money(v), v: v, s: heat(v / o.n - 1, 1) }; })); })));
  };

  T.fee = function () {
    CUR = 'THB'; var o = vals('n', 'm', 'y', 'r', 'fa', 'sa', 'fb', 'sb'), Y = Math.round(o.y), go = function (f, s) { return G.fundFee({ now: o.n, monthly: o.m, years: Y, ret: o.r, fee: f, front: s }); }, a = go(o.fa, o.sa), b = go(o.fb, o.sb), z = go(0, 0), d = b.end - a.end, w = d >= 0 ? 'กองที่ 2' : 'กองที่ 1', hiF = d >= 0 ? o.fa : o.fb, loF = d >= 0 ? o.fb : o.fa; if (!(z.put > 0)) throw new Error('ใส่เงินก้อนแรกหรือเงินลงทุนต่อเดือน');
    say('<p>' + (Math.abs(d) < 0.5 ? 'สองกองนี้เหลือเงิน <b>เท่ากัน</b>' : 'เลือก' + w + ' แล้วมีเงินมากกว่าราว <b>' + money(Math.abs(d)) + '</b>เมื่อครบ ' + Y + ' ปี') + '</p>' + (hiF > loF && Math.abs(d) >= 0.5 ? '<p class="sm">อีกกองต้องทำผลตอบแทนก่อนหักค่าธรรมเนียมได้ปีละ ' + p2(((1 + o.r / 100) * (1 - loF / 100) / (1 - hiF / 100) - 1) * 100) + '% จึงจะชดเชยค่าใช้จ่ายรายปีที่สูงกว่า</p>' : '') + tiles([['กองที่ 1 เหลือ', money(a.end), 'หายไปกับค่าธรรมเนียม ' + money(z.end - a.end)], ['กองที่ 2 เหลือ', money(b.end), 'หายไปกับค่าธรรมเนียม ' + money(z.end - b.end)], ['เงินที่ใส่', money(z.put)]]));
    lines(slot('r-chart'), { n: Y + 1, x: yearN, zero: true, fmt: money, axis: short, label: 'มูลค่ากองทุนหลังหักค่าธรรมเนียม', series: [{ name: 'ไม่มีค่าธรรมเนียม', color: GREY, v: z.path, dash: 1 }, { name: 'กองที่ 2', color: BLUE, v: b.path, wide: 1 }, { name: 'กองที่ 1', color: AMBER, v: a.path }] });
    put('r-table', table(['ค่าใช้จ่ายต่อปี', 'เงินที่เหลือ', 'หายไป', 'คิดเป็น'], [0.1, 0.25, 0.5, 1, 1.5, 2, 2.5].map(function (f) { var q = go(f, 0); return [f + '%', money(q.end), money(z.end - q.end), pct(1 - q.end / z.end, 0)]; })) + '<p>เทียบกับกองที่ไม่มีค่าธรรมเนียมเลย รวมผลตอบแทนที่เสียโอกาสไป</p>');
  };

  T.pvd = function () {
    CUR = 'THB'; var o = vals('s', 'e', 'c', 'y', 'r', 'g', 'n', 'inf'), Y = Math.round(o.y), go = function (e) { return G.provident({ salary: o.s, raise: o.g, e: e, c: o.c, years: Y, ret: o.r, now: o.n }); }, z = go(o.e), real = function (v) { return v / Math.pow(1 + o.inf / 100, Y); }; if (!(o.s > 0)) throw new Error('ใส่เงินเดือนก่อน');
    say('<p>อีก ' + Y + ' ปีจะมีราว <b>' + money(z.end) + '</b></p><p class="sm">เทียบเป็นค่าเงินวันนี้ราว ' + money(real(z.end)) + '</p>' + tiles([['คุณสะสม', money(z.me), 'เริ่มเดือนละ ' + money(o.s * o.e / 100)], ['นายจ้างสมทบ', money(z.co), 'เริ่มเดือนละ ' + money(o.s * o.c / 100)], ['ผลตอบแทน', money(z.end - z.me - z.co - o.n), 'ถ้าโตปีละ ' + o.r + '%']]));
    lines(slot('r-chart'), { n: Y + 1, x: yearN, zero: true, fmt: money, axis: short, label: 'เงินในกองทุนสำรองเลี้ยงชีพ', series: [{ name: 'เงินในกองทุน', color: BLUE, v: z.path, wide: 1 }, { name: 'เงินที่ใส่เข้าไป', color: AMBER, v: z.puts, dash: 1 }] });
    put('r-table', table(['คุณสะสม', 'หักเดือนแรก', 'เงินตอนครบ ' + Y + ' ปี', 'ค่าเงินวันนี้', 'เทียบกับที่เลือก'], picked([3, 5, 7, 10, 15], o.e).map(function (e) { var q = go(e); return [e + '%' + (e === o.e ? ' (ที่เลือก)' : ''), money(o.s * e / 100), money(q.end), money(real(q.end)), e === o.e ? '–' : pcMoney(q.end - z.end)]; })) + '<p>ให้นายจ้างสมทบคงที่ ' + o.c + '% ถ้าบริษัทสมทบตามที่คุณเลือก ผลต่างจะมากกว่านี้</p>');
  };

  T.trade = function () {
    CUR = 'THB'; var o = vals('q', 'bp', 'sp', 'dv', 'fe', 'mn', 'vt'), t = { qty: o.q, buy: o.bp, div: o.dv, fee: o.fe, min: o.mn, vat: o.vt }, b = o.q * o.bp, s = o.q * o.sp, cb = G.tradeCost(b, t), cs = G.tradeCost(s, t), net = G.tradeNet(t, o.sp), even = G.tradeAt(t, 0), put0 = b + cb, m2 = function (v) { return (v < 0 && Math.abs(v) >= 0.005 ? '−' : '') + '฿' + nf(Math.abs(v), 2); };
    say('<p>' + (net >= 0 ? 'กำไรสุทธิ' : 'ขาดทุนสุทธิ') + ' <b>' + m2(Math.abs(net)) + '</b>คิดเป็น ' + pc(net / put0, 2) + ' ของเงินที่ลง</p><p class="sm">' + (even > 0 ? 'ราคาขายที่คุ้มทุนคือ ' + nf(even, 3) + (even >= o.bp ? ' สูงกว่า' : ' ต่ำกว่า') + 'ราคาซื้อ ' + pct(Math.abs(even / o.bp - 1), 2) : 'ปันผลที่ได้คุ้มเงินที่ลงแล้ว') + '</p>' + tiles([['ค่าใช้จ่ายรวม', m2(cb + cs), 'ซื้อและขาย'], ['กำไรก่อนหักค่าใช้จ่าย', m2(s - b), 'ไม่รวมปันผล'], ['ใช้เงินซื้อ', m2(put0)]]));
    put('r-table', table(['', 'ซื้อ', 'ขาย'], [['มูลค่าหุ้น', m2(b), m2(s)], ['ค่านายหน้าและค่าธรรมเนียม', m2(cb / (1 + o.vt / 100)), m2(cs / (1 + o.vt / 100))], ['ภาษีมูลค่าเพิ่ม', m2(cb - cb / (1 + o.vt / 100)), m2(cs - cs / (1 + o.vt / 100))], ['<b>จ่ายหรือรับจริง</b>', '<b>' + m2(put0) + '</b>', '<b>' + m2(s - cs) + '</b>']]));
    put('r-goal', table(['กำไรสุทธิ', 'ขายที่ราคา', 'ราคาต้องขึ้น'], [-10, -5, 0, 5, 10, 20, 30, 50].map(function (g) { var p = G.tradeAt(t, put0 * g / 100); return [(g > 0 ? '+' : '') + String(g).replace('-', '−') + '%', nf(p, 3), pc(p / o.bp - 1, 2)]; })) + '<p>รวมปันผลที่ใส่ไว้แล้ว ราคาจริงให้ปัดขึ้นตามช่วงราคาของตลาด</p>');
    put('r-size', table(['ซื้อครั้งละ', 'ค่าใช้จ่ายซื้อและขาย', 'คิดเป็น'], [1000, 5000, 10000, 50000, 100000, 500000].map(function (v) { var c = 2 * G.tradeCost(v, t); return [money(v), m2(c), pct(c / v, 2)]; })));
  };

  T.ev = function () {
    CUR = 'THB'; var o = vals('km', 'y', 'pe', 'el', 'ke', 'ie', 'me', 're', 'pg', 'ga', 'kl', 'ig', 'mg', 'rg'), Y = Math.round(o.y), E = { price: o.pe, resale: o.re, insure: o.ie, care: o.me, run: o.el * o.ke / 100 }, P = { price: o.pg, resale: o.rg, insure: o.ig, care: o.mg, run: o.ga / o.kl }, e = G.carCost(E, o.km, Y), g = G.carCost(P, o.km, Y), d = g - e, save = P.run - E.run, fix = G.carCost(E, 0, Y) - G.carCost(P, 0, Y), even = save > 0 ? fix / save / Y : NaN;
    say('<p>ใช้ ' + Y + ' ปี ' + (d >= 0 ? 'รถไฟฟ้า' : 'รถน้ำมัน') + 'ประหยัดกว่าราว <b>' + money(Math.abs(d)) + '</b></p><p class="sm">' + (!(save > 0) ? 'ค่าพลังงานของรถไฟฟ้าต่อกิโลเมตรไม่ได้ถูกกว่า ขับมากขึ้นก็ไม่ช่วยให้คุ้ม' : even <= 0 ? 'ด้วยตัวเลขชุดนี้ รถไฟฟ้าถูกกว่าแม้ขับน้อยมาก' : 'รถไฟฟ้าเริ่มคุ้มเมื่อขับตั้งแต่ปีละ ' + int(Math.ceil(even / 100) * 100) + ' กม.') + '</p>' + tiles([['พลังงานรถไฟฟ้า', '฿' + nf(E.run, 2), 'ต่อกิโลเมตร'], ['พลังงานรถน้ำมัน', '฿' + nf(P.run, 2), 'ต่อกิโลเมตร'], ['ค่าพลังงานที่ต่างกัน', money(save * o.km), 'ต่อปี']]));
    var row = function (n, f) { return [n, money(f(E)), money(f(P)), pcMoney(f(P) - f(E))]; };
    put('r-table', table(['ตลอด ' + Y + ' ปี', 'รถไฟฟ้า', 'รถน้ำมัน', 'รถไฟฟ้าประหยัดได้'], [row('มูลค่ารถที่หายไป', function (x) { return x.price * (1 - x.resale / 100); }), row('ค่าพลังงาน', function (x) { return x.run * o.km * Y; }), row('ประกัน', function (x) { return x.insure * Y; }), row('ดูแลรักษา', function (x) { return x.care * Y; }), row('<b>รวม</b>', function (x) { return G.carCost(x, o.km, Y); }), row('เฉลี่ยต่อเดือน', function (x) { return G.carCost(x, o.km, Y) / Y / 12; })]));
    var top = Math.max(30000, Math.ceil(o.km * 1.6 / 5000) * 5000), n = 31, at = function (i) { return top * i / (n - 1); }, idx = Array.apply(null, Array(n)).map(function (_, i) { return i; });
    lines(slot('r-chart'), { n: n, x: function (i) { return int(at(i)) + ' กม.'; }, tip: function (i) { return 'ขับปีละ ' + int(at(i)) + ' กม.'; }, fmt: money, axis: short, label: 'ต้นทุนรวมตามระยะที่ขับต่อปี', series: [{ name: 'รถไฟฟ้า', color: GREEN, v: idx.map(function (i) { return G.carCost(E, at(i), Y); }), wide: 1 }, { name: 'รถน้ำมัน', color: AMBER, v: idx.map(function (i) { return G.carCost(P, at(i), Y); }) }] });
  };

  // ── ภาษี ค่าชดเชย ค่าโอน (ตัวเลขจาก tools/tax-rules.json) ───────────────────
  // คู่มือกรมสรรพากรที่ตรวจแล้วถึงปีภาษี R.allowYear · ปีหลังจากนั้นใช้เกณฑ์เดิมและต้องบอกผู้ใช้
  var guide = function (R, y) { return +y > R.allowYear ? '<p class="sm">ปี ' + y + ' ยังไม่มีคู่มือของกรมสรรพากรที่เราตรวจได้ เพดานลดหย่อนในหน้านี้ใช้เกณฑ์ปี ' + R.allowYear + ' ไปก่อน ยกเว้น Thai ESG ที่มีกฎของปี ' + y + ' แล้ว</p>' : ''; };
  T.tax = function () {
    CUR = 'THB'; var R = LR.tax, C = R.caps, ty = raw('ty'), thisYear = new Date().getFullYear() + 543, E = G.esgRule(C.esg, +ty) || { max: 0, hold: 0 }, o = vals('inc', 'bo', 'pv', 'rm', 'eg', 'hm', 'par', 'k1', 'k2', 'ss', 'li', 'he', 'ph', 'don', 'wh'), I = o.inc * 12 + o.bo, cap = Math.min, exp = cap(I * R.expense[0] / 100, R.expense[1]); if (!(I > 0)) throw new Error('ใส่เงินเดือนก่อน');
    var rows = [['ส่วนตัว', R.personal], ['คู่สมรส', +raw('sp') * R.spouse], ['ลูก', Math.floor(o.k1) * R.child + Math.floor(o.k2) * R.child2], ['เลี้ยงดูพ่อแม่', Math.floor(o.par) * R.parent], ['ประกันสังคม', cap(o.ss, C.sso)], ['ประกันชีวิตและสุขภาพ', cap(o.li + cap(o.he, C.health), C.life)], ['ประกันสุขภาพพ่อแม่', cap(o.ph, C.parentHealth)], ['ดอกเบี้ยบ้าน', cap(o.hm, C.mortgage)], ['กองทุนสำรองเลี้ยงชีพและ RMF', cap(o.pv + cap(o.rm, I * C.rmfPct / 100), C.retire)], ['Thai ESG', cap(o.eg, I * C.esgPct / 100, E.max)]], pre = Math.max(0, I - exp - sum(rows.map(function (x) { return x[1]; }))), don = cap(o.don, pre * C.donatePct / 100), net = pre - don, z = G.tax(net, R.brackets), less = function (x) { return z.tax - G.tax(Math.max(0, net - x), R.brackets).tax; }, due = z.tax - o.wh;
    say('<p>ภาษีปี ' + ty + ' ราว <b>' + money(z.tax) + '</b>จากรายได้ ' + money(I) + (z.top ? ' ขั้นสูงสุดที่เสียคือ ' + z.top + '%' : '') + '</p>' + (o.ss > C.sso ? '<p class="sm">ประกันสังคมที่ใส่เกิน ' + money(C.sso) + ' หักได้เท่าเพดานของมาตรา 33</p>' : '') + (o.eg > E.max ? '<p class="sm">Thai ESG ที่ซื้อในปี ' + ty + ' หักได้ไม่เกิน ' + money(E.max) + '</p>' : '') + tiles([['เงินได้สุทธิ', money(net), 'หลังหักค่าใช้จ่ายและลดหย่อน'], ['ภาษีต่อรายได้', pct(z.tax / I), 'เฉลี่ยทั้งก้อน'], ['เฉลี่ยเดือนละ', money(z.tax / 12)], o.wh > 0 ? [due >= 0 ? 'ต้องจ่ายเพิ่ม' : 'ขอคืนได้', money(Math.abs(due)), 'หลังหักภาษีที่ถูกหักไว้'] : ['ลดหย่อนเพิ่ม 10,000', money(less(10000)), 'ภาษีที่ประหยัดได้']]) + guide(R, ty));
    if (z.tax > 0) put('r-more', table(['ถ้าลดหย่อนเพิ่มอีก', 'ประหยัดภาษี', 'คิดเป็น'], [10000, 30000, 50000, 100000, 200000].map(function (x) { return [money(x), '<b>' + money(less(x)) + '</b>', pct(less(x) / x, 0)]; })) + '<p>เงินที่ใส่กองทุนยังเป็นของคุณ แต่ถอนไม่ได้จนครบเงื่อนไข อย่าซื้อเกินที่ใช้ชีวิตไหวเพียงเพื่อลดภาษี <a href="/tools/taxfund">ดูสิทธิที่เหลือและแผนซื้อรายเดือน</a></p>' + (+ty < thisYear ? '<p>ปี ' + ty + ' จบแล้ว ซื้อกองทุนเพิ่มตอนนี้จะนับเป็นของปี ' + thisYear + '</p>' : '<p>Thai ESG ที่ซื้อในปี ' + ty + ' หักได้ไม่เกิน 30% ของรายได้และไม่เกิน ' + money(E.max) + ' ต้องถือ ' + E.hold + ' ปีนับจากวันที่ซื้อ ' + link(R.fundSrc, 'กฎกระทรวง ฉบับที่ 126 ข้อ 2 (105)') + '</p>')); else put('r-more', '<p>รายได้นี้ไม่ต้องเสียภาษีแล้ว การลดหย่อนเพิ่มจึงไม่ช่วยประหยัด</p>');
    put('r-table', table(['เงินได้สุทธิ', 'อัตรา', 'เงินในช่วงนี้', 'ภาษี'], z.rows.map(function (r) { return [int(r.lo + (r.lo ? 1 : 0)) + (r.hi === Infinity ? ' ขึ้นไป' : ' ถึง ' + int(r.hi)), r.rate ? r.rate + '%' : 'ยกเว้น', money(r.base), money(r.tax)]; })) + '<p>' + link(R.src, 'อัตราของกรมสรรพากร') + ' ตรวจเมื่อ ' + thDate(LR.checked) + '</p>');
    put('r-ded', table(['รายการ', 'หักได้'], [['ค่าใช้จ่ายเหมา', money(exp)]].concat(rows.filter(function (x) { return x[1] > 0; }).map(function (x) { return [x[0], money(x[1])]; }), don ? [['เงินบริจาค', money(don)]] : [])) + '<p>จำนวนที่เกินเพดานถูกตัดออกให้แล้ว ' + link(R.allowSrc, 'คู่มือ ภ.ง.ด.91 ปีภาษี ' + R.allowYear) + ' ตรวจเมื่อ ' + thDate(R.allowChecked) + '</p>');
  };

  T.taxfund = function () {
    CUR = 'THB'; var R = LR.tax, C = R.caps, o = vals('inc', 'bo', 'pv', 'rm', 'eg', 'od', 'wr', 'we', 'dy', 'by'), t = new Date(), now = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2), Y = t.getFullYear() + 543, E = G.esgRule(C.esg, Y), I = o.inc * 12 + o.bo; if (!(I > 0)) throw new Error('ใส่เงินเดือนก่อน'); if (!E) throw new Error('ยังไม่มีกติกา Thai ESG ของปี ' + Y);
    var z = G.fundRoom({ inc: I, pv: o.pv, rm: o.rm, eg: o.eg, od: o.od }, R, E), wr = Math.min(o.wr, z.rmf), we = Math.min(o.we, z.esg), days = G.buyDays(now, Math.round(o.dy)), pr = G.split(wr, days.length), pe = G.split(we, days.length), all2 = z.rmf + z.esg;
    say('<p>ปี ' + Y + ' ซื้อกองทุนลดหย่อนได้อีกสูงสุด <b>' + money(all2) + '</b>' + (z.tax > 0 ? 'ถ้าซื้อเต็มจะประหยัดภาษีราว ' + money(z.save(all2)) : 'แต่รายได้นี้ไม่ต้องเสียภาษีแล้ว ซื้อเพิ่มจึงไม่ช่วยประหยัด') + '</p>' + tiles([['RMF ซื้อได้อีก', money(z.rmf), 'รวมกับกองทุนเกษียณอื่นไม่เกิน ' + money(C.retire)], ['Thai ESG ซื้อได้อีก', money(z.esg), 'เพดานแยกจาก RMF'], ['แผนนี้ประหยัดภาษี', money(z.save(wr + we)), 'จากเงินที่ซื้อเพิ่ม ' + money(wr + we)]]) + guide(R, Y));
    put('r-room', table(['กองทุน', 'เพดาน', 'ซื้อได้อีก', 'ประหยัด'], [['RMF', money(z.capR), '<b>' + money(z.rmf) + '</b>', money(z.save(z.rmf))], ['Thai ESG', money(z.capE), '<b>' + money(z.esg) + '</b>', money(z.save(z.esg))]]) + '<p>' + (o.pv > 0 ? 'กองทุนเกษียณอื่น ' + money(o.pv) + ' ใช้เพดาน ' + money(C.retire) + ' ร่วมกับ RMF ' : '') + 'ช่องประหยัดคือภาษีที่ลดลงถ้าซื้อเต็มสิทธิ ซื้อสองอย่างพร้อมกันอาจประหยัดได้น้อยกว่าเอาสองช่องมาบวกกัน เพราะรายได้ส่วนท้ายเสียภาษีในขั้นที่ต่ำลง</p>');
    put('r-plan', (o.wr > z.rmf || o.we > z.esg ? '<p>จำนวนที่ใส่เกินสิทธิ แผนนี้จึงใช้เท่าที่ลดหย่อนได้</p>' : '') + (wr + we > 0 ? table(['ซื้อปี ' + Y, 'RMF', 'Thai ESG', 'ขาย ESG ได้'], days.map(function (d, i) { return [thDate(d).replace(/ \d+$/, ''), pr[i] ? money(pr[i]) : '–', pe[i] ? money(pe[i]) : '–', pe[i] ? thDate(G.addYears(d, E.hold)) : '–']; }).concat([['<b>รวม</b>', '<b>' + money(wr) + '</b>', '<b>' + money(we) + '</b>', '']])) + '<p>ช่องขวาสุดคือวันแรกที่ขาย Thai ESG ก้อนนั้นได้ ถ้าวันซื้อตรงกับวันหยุด ให้ซื้อวันทำการก่อนหน้า วันสุดท้ายของปีที่รับคำสั่งให้ถามบริษัทจัดการกองทุน</p>' : '<p>ใส่จำนวนที่อยากซื้อเพิ่มเพื่อดูแผนรายเดือน</p>'));
    var first = raw('f1') || (wr > 0 ? days[0] : ''), y55 = Math.round(o.by) + C.rmfAge, d5 = first ? G.addYears(first, C.rmfHold) : '', y5 = d5 ? +d5.slice(0, 4) + 543 : 0;
    put('r-sell', '<p><b>RMF</b> ขายได้เมื่อ ' + (!d5 ? 'ถือครบ ' + C.rmfHold + ' ปีและอายุครบ ' + C.rmfAge + ' ปี ใส่วันที่ซื้อครั้งแรกเพื่อดูวัน' : y5 > y55 ? '<b>' + thDate(d5) + '</b>' : y5 < y55 ? '<b>วันเกิดครบ ' + C.rmfAge + ' ปี ในปี ' + y55 + '</b>' : '<b>ปี ' + y55 + '</b> วันที่ช้ากว่าระหว่าง ' + thDate(d5) + ' กับวันเกิดครบ ' + C.rmfAge + ' ปี') + '<br>ต้องถือ ' + C.rmfHold + ' ปีนับจากวันซื้อครั้งแรก และอายุครบ ' + C.rmfAge + ' ปี คิดจากปีเกิด ' + Math.round(o.by) + '</p><p><b>Thai ESG</b> ' + (we > 0 ? 'ก้อนแรกขายได้ <b>' + thDate(G.addYears(days[0], E.hold)) + '</b><br>' : '') + 'ที่ซื้อปี ' + Y + ' ต้องถือ ' + E.hold + ' ปีนับจากวันที่ซื้อแต่ละก้อน</p>' + '<p>ขาย Thai ESG ก่อนครบจะหมดสิทธิและต้องเสียภาษีส่วนที่เคยลดหย่อนไป ยกเว้นทุพพลภาพหรือเสียชีวิต</p><p><b>อย่าลืม</b><br>RMF ต้องซื้ออย่างน้อยปีละครั้ง เว้นติดกันเกิน 1 ปีไม่ได้ ถ้าย้ายไป RMF อื่น เงินต้องเข้ากองใหม่ภายใน 5 วันทำการ<br>ตอนซื้อให้แจ้งบริษัทจัดการว่าจะใช้สิทธิลดหย่อน และก่อนขายให้ยืนยันวันที่อีกครั้ง</p><p><a href="/funds">ดูและเทียบกองทุนลดหย่อนภาษี</a><br><a href="/knowledge/funds">อ่านเงื่อนไขและวิธีดูข้อมูลกองทุน</a></p><p>' + link(R.fundSrc, 'กฎกระทรวง ฉบับที่ 126 ข้อ 2 (55) และ (105)') + '</p>');
  };

  // ── หุ้นหนึ่งตัวเทียบกองทุนหนึ่งกอง ────────────────────────────────────
  T.stockfund = function () {
    CUR = 'THB'; var sid = (picks.s.get()[0] || {}).id, fid = (picks.f.get()[0] || {}).id, o = vals('amt', 'm', 'fs', 'tt', 'tu', 'inc', 'od'), N = +raw('yr');
    if (!sid && !fid) throw new Error('เลือกหุ้น 1 ตัวและกองทุน 1 กองก่อน'); if (!sid) throw new Error('เลือกหุ้น 1 ตัวก่อน'); if (!fid) throw new Error('เลือกกองทุน 1 กองก่อน'); if (!(o.amt + o.m > 0)) throw new Error('ใส่เงินก้อนแรกหรือเงินเติมทุกเดือน');
    var own = function (k) { return raw(k).trim() === '' ? null : vals(k)[k]; }, gs = own('gs'), gf = own('gf');
    return Promise.all([stocks(), funds()]).then(function () {
      var F = fundBy[fid]; if (!F) throw new Error('ไม่พบกองทุนนี้ในเว็บ ลองเลือกกองอื่น'); if (!byId[sid]) throw new Error('ไม่พบ ' + sid + ' ในเว็บ ลองเลือกตัวอื่น');
      return load([sid], 'THB').then(function (L) {
        if (!L.list.length) throw new Error(noData(L.why));
        var s = L.list[0].s, th = byId[sid][2] === 'TH', at = F[5] ? Math.min(G.end(s), G.weekOfDate(F[5])) : G.end(s), past = G.pastRate(s, at, N), fr = gf != null ? gf : F[6][N], sr = gs != null ? gs : past && past.rate, Y = N + ' ปี';
        fields.gs[0].placeholder = past ? p2(past.rate) : 'ไม่มีข้อมูล'; fields.gf[0].placeholder = F[6][N] != null ? p2(F[6][N]) : 'ไม่มีข้อมูล';
        if (sr == null) throw new Error(sid + ' มีราคาไม่ถึง ' + Y + ' ลองเลือกช่วงสั้นลง หรือใส่ผลตอบแทนเองใน "ปรับละเอียด"');
        if (fr == null) { var can = [10, 5, 3, 1].filter(function (y) { return F[6][y] != null; }); throw new Error(F[1] + ' ไม่มีผลตอบแทน ' + Y + (can.length ? ' ลองเลือก ' + can[0] + ' ปี หรือใส่' : ' ให้ใส่') + 'ผลตอบแทนเองใน "ปรับละเอียด"'); }
        var R = LR.tax, year = new Date().getFullYear() + 543, E0 = G.esgRule(R.caps.esg, year), I = o.inc * 12, exp = Math.min(I * R.expense[0] / 100, R.expense[1]), net = Math.max(0, I - exp - o.od), home = raw('hm') === '1';
        var S = { lump: o.amt, monthly: o.m, years: N, rate: sr, y: past ? past.y : 0, divTax: th ? o.tt : o.tu, buy: o.fs, sell: o.fs, remit: !th && home ? { net: net, br: R.brackets } : null }, Q = { lump: o.amt, monthly: o.m, years: N, rate: fr, inside: F[9] || 0, buy: F[10] || 0, sell: F[11] || 0 };
        // ภาษีที่ลดหย่อนได้ของแต่ละปี ตามเพดานของปีนั้น · Thai ESGX ซื้อใหม่ไม่ได้สิทธิแล้ว
        var save = [0], ded = 0; for (var i = 0; i < N; i++) { var E = G.esgRule(R.caps.esg, year + i), x = (i ? 0 : o.amt) + 12 * o.m, z = I > 0 && (F[4] === 'RMF' || (F[4] === 'TESG' && E)) ? G.fundRoom({ inc: I, pv: 0, rm: 0, eg: 0, od: o.od }, R, E || E0 || { max: 0 }) : null; ded += z ? z.save(Math.min(x, F[4] === 'RMF' ? z.rmf : z.esg)) : 0; save.push(ded); }
        var nt = /^(DIV|RED|HD|EQ)$/.test(F[4]), plus = raw('tx') === '1' ? save : save.map(function () { return 0; }), a = G.versus(S), b = G.versus(Q), fEnd = b.end + plus[N], d = a.end - fEnd, name = F[1], even = G.versusRate(S, fEnd), typed = gs != null || gf != null, same = Math.abs(d) < 0.5;
        say('<p>' + (typed ? 'ตามผลตอบแทนที่คุณใส่ ' : 'ถ้าผลตอบแทนเท่ากับ ' + Y + 'ที่ผ่านมา ') + (same ? 'ทั้งสองทาง<b>เหลือเท่ากัน</b>' : (d > 0 ? 'หุ้น ' + esc(sid) + ' เหลือเงินมากกว่า ' + esc(name) : esc(name) + ' เหลือเงินมากกว่าหุ้น ' + esc(sid)) + '<b>' + money(Math.abs(d)) + '</b>') + '</p><p class="sm">' + (o.amt ? 'เงินก้อน ' + money(o.amt) : '') + (o.m ? (o.amt ? ' และ' : '') + 'เติมเดือนละ ' + money(o.m) : '') + ' ลงทุน ' + Y + ' ใส่เงินรวม ' + money(a.put) + ' หักค่าธรรมเนียมและภาษีแล้ว</p>' + (ded > 0 ? '<p class="sm">' + (plus[N] ? 'นับภาษีที่ลดหย่อนได้ของกองทุน ' + money(ded) + ' แล้ว' : 'กองทุนนี้ลดหย่อนภาษีได้อีกราว ' + money(ded) + ' ซึ่งยังไม่นับในผลนี้') + '</p>' : ''));
        var NA = 'ไม่มีข้อมูล', row = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'; }, box = function (c, mark, n, v, rows) { return '<div class="' + c + '"><b>' + mark + ' ' + esc(n) + '</b><small>เงินที่เหลือ</small><strong>' + money(v) + '</strong><dl>' + rows.join('') + '</dl></div>'; };
        put('r-two', '<div class="sv">' + box('sv1', '●', sid, a.end, [row('ผลตอบแทนต่อปี', p2(sr) + '%'), row('ปันผลที่ได้', past ? money(a.div) : NA), row('ค่าธรรมเนียม', money(a.fee)), row('ภาษี', money(a.tax)), row('เคยลดลงมากสุด', past ? pct(past.mdd / 100) : NA), row('ลดหย่อนภาษีได้', 'ไม่ได้')]) + box('sv2', '■', name, fEnd, [row('ผลตอบแทนต่อปี', p2(fr) + '%'), row('ปันผลที่ได้', F[4] === 'RED' ? 'ขายคืนอัตโนมัติแทน' : F[12] === false ? 'ไม่จ่าย' : F[22] ? '12 เดือนล่าสุด ' + p2(F[22]) + '%' : F[12] ? 'จ่าย ไม่มีข้อมูลจำนวน' : NA), row('ค่าธรรมเนียม', F[9] ? money(b.inside + b.fee) : NA), row('ภาษี', F[12] === false ? money(0) : 'ไม่รวมภาษีปันผล'), row('เคยลดลงมากสุด', F[8] != null ? pct(F[8] / 100) : NA), row('ลดหย่อนภาษีได้', nt ? 'ไม่ได้' : F[4] === 'TESGX' ? 'ซื้อใหม่ไม่ได้สิทธิ' : ded > 0 ? money(ded) : 'รายได้นี้ไม่เสียภาษี')]) + '</div><p>ค่าใช้จ่ายรายปีของกองทุนหักอยู่ในผลตอบแทนแล้ว ตัวเลขข้างบนประเมินให้เห็นว่าเป็นเงินเท่าไร' + (F[12] ? ' ผลตอบแทนของกองนี้ถือว่านำปันผลกลับไปลงทุนโดยยังไม่หักภาษี 10%' : F[4] === 'RED' ? ' ผลตอบแทนของกองนี้ถือว่านำเงินที่ได้จากการขายคืนกลับไปลงทุน' : '') + '</p>');
        var vs = past ? past.sd : null, vk = [N, 10, 5, 3, 1].filter(function (y) { return F[7][y] != null; })[0], vf = vk ? F[7][vk] : null, both = vs != null && vf != null, shift = function (r, v, k) { return Math.max(-60, r + k * v / Math.sqrt(N)); };
        tabs('r-chart', [['0', 'ปกติ']].concat(both ? [['-1', 'ตลาดแย่'], ['1', 'ตลาดดี']] : []), function (k, el) {
          var q = both ? +k : 0, ra = q ? shift(sr, vs, q) : sr, rb = q ? shift(fr, vf, q) : fr, pa = G.versus(Object.assign({}, S, { rate: ra })).path, pb = G.versus(Object.assign({}, Q, { rate: rb })).path.map(function (v, i) { return v + plus[i]; }); el.innerHTML = '<div></div><div></div>';
          lines(el.firstChild, { n: N + 1, x: yearN, fmt: money, axis: short, keep: 1, label: 'เงินที่เหลือถ้าขายสิ้นปีนั้น', series: [{ name: '● ' + sid, color: BLUE, v: pa, wide: 1 }, { name: '■ ' + name, color: FUNDC, v: pb, dash: 1 }] });
          el.lastChild.innerHTML = table(['ถ้าขายสิ้นปี', '● ' + esc(sid), '■ ' + esc(name)], pa.map(function (v, i) { return [yearN(i), money(v), money(pb[i])]; }).slice(1)) + '<p>' + (q ? (q < 0 ? 'ตลาดแย่' : 'ตลาดดี') + 'ใช้ผลตอบแทนปีละ ' + p2(ra) + '% สำหรับหุ้น และ ' + p2(rb) + '% สำหรับกองทุน คิดจากความผันผวนจริงของแต่ละฝั่งใน ' + Y + 'ที่ผ่านมา ผลที่แย่หรือดีกว่านี้เกิดขึ้นได้ราว 1 ใน 6 ครั้ง' + (vk !== N ? ' ความผันผวนของกองทุนใช้ช่วง ' + vk + ' ปี เพราะไม่มีข้อมูลช่วง ' + Y : '') : 'ใช้ผลตอบแทนเฉลี่ยเท่ากันทุกปี ของจริงจะขึ้นลงระหว่างทาง' + (both ? '' : ' ไม่มีข้อมูลความผันผวนของกองนี้ จึงยังจำลองตลาดแย่และตลาดดีไม่ได้')) + '</p>';
        });
        put('r-even', (even == null ? '<p>ไม่มีข้อมูล จุดเท่ากันอยู่นอกช่วงที่เป็นไปได้</p>' : '<p class="svb">หุ้นต้องให้ผลตอบแทนเกินปีละ <b>' + p2(even) + '%</b> รวมปันผล จึงจะเหลือมากกว่ากองทุน</p>') + table(['ถ้าหุ้นได้ปีละ', 'หุ้นเหลือ', 'เทียบกองทุน'], [-5, 0, 5, 10, 15, 20].map(function (r) { var v = G.versus(Object.assign({}, S, { rate: r })).end, x = v - fEnd; return [nf(r, 0) + '%', money(v), '<span class="' + cls(x) + '">' + (x > 0 ? '+' : '') + money(x) + '</span>']; })) + '<p>กองทุนใช้ผลตอบแทนปีละ ' + p2(fr) + '% เท่าเดิมทุกแถว</p>');
        var hold = F[4] === 'RMF' ? 'ถือครบ ' + R.caps.rmfHold + ' ปีและอายุครบ ' + R.caps.rmfAge + ' ปี' : F[4] === 'TESG' && E0 ? 'ถือครบ ' + E0.hold + ' ปีนับจากวันซื้อแต่ละก้อน' : nt ? 'ขายได้ตามวันที่กองรับซื้อคืน' : 'ตามเงื่อนไขของกอง', where = { th: 'ในไทย', out: 'ต่างประเทศ', mix: 'ทั้งไทยและต่างประเทศ' }[F[15]] || '';
        put('r-fit', table(['เรื่องที่เทียบ', '● ' + esc(sid), '■ ' + esc(name)], [['เงินกระจายแค่ไหน', 'อยู่ในบริษัทเดียว', (F[14] ? esc(F[14]) + ' ' + where : NA) + (F[16] ? '<br>5 อันดับแรกรวม ' + nf(F[16], 1) + '%' : '')], ['ราคาแกว่งต่อปี', vs != null ? pct(vs / 100) : NA, vf != null ? pct(vf / 100) : NA], ['เวลาที่ต้องดูแล', 'ตามงบและข่าวบริษัทเอง', 'ผู้จัดการกองทุนดูแล คุณตามผลงานและค่าใช้จ่าย'], ['ขายได้เมื่อไร', 'ขายได้ทุกวันทำการ', hold], ['เหมาะกับคนที่', 'เข้าใจธุรกิจนี้และรับการแกว่งของบริษัทเดียวได้', nt ? 'อยากกระจายเงินไปต่างประเทศโดยไม่ต้องเปิดบัญชีหุ้นนอก' : 'อยากกระจายเงิน ใช้สิทธิลดหย่อน และไม่รีบใช้เงิน']]).replace('class="tt2"', 'class="tt2 svt"') + (nt ? '' : '<p>ถ้าขายกองทุนก่อนครบเงื่อนไข ต้องคืนภาษีที่เคยลดหย่อน และกำไรอาจต้องเสียภาษี</p>') + '<p><a href="/' + esc(sid) + '">อ่านรายงานหุ้น ' + esc(sid) + '</a> · <a href="' + esc(F[13]) + '">ดูข้อมูลกอง ' + esc(name) + '</a></p><p>ผลตอบแทนกองทุนจากชุดข้อมูลเปิดของภาครัฐ' + (F[5] ? ' ณ ' + thDate(F[5]) + ' หุ้นใช้ราคาช่วงเดียวกัน' : '') + (th ? '' : ' แปลงเป็นเงินบาทตามค่าเงินแต่ละช่วง') + '</p>');
      });
    });
  };

  // ── เทียบกองทุน 2 ถึง 4 กอง ──────────────────────────────────────────
  T.fundcompare = function () {
    CUR = 'THB'; var ids = picks.f.get().map(function (x) { return x.id; }), o = vals('amt', 'yr'), Y = Math.round(o.yr); if (ids.length < 2) throw new Error(ids.length ? 'เลือกเพิ่มอีกอย่างน้อย 1 กองเพื่อเทียบกัน' : 'เลือกกองทุน 2 ถึง 4 กองเพื่อเทียบกัน');
    return funds().then(function () {
      var lost = ids.filter(function (i) { return !fundBy[i]; }), F = ids.filter(function (i) { return fundBy[i]; }).map(function (i) { return fundBy[i]; }); if (F.length < 2) throw new Error('ไม่พบกองทุนนี้ในเว็บ ลองเลือกกองอื่น');
      var NA = '<span class="fcn">ไม่มีข้อมูล</span>', nm = function (i) { return '<span style="color:' + FOUR[i][1] + '">' + FOUR[i][0] + ' ' + esc(F[i][1]) + '</span>'; }, pv = function (v, plus) { return v == null ? NA : (plus && v > 0 ? '+' : '') + nf(v, 2) + '%'; };
      var kind = function (f) { return [f[14] === 'ตราสารทุน' ? 'หุ้น' : f[14], { th: 'ในไทย', out: 'ต่างประเทศ', mix: 'ทั้งไทยและต่างประเทศ' }[f[15]]].filter(Boolean).join(' '); }, kinds = F.map(kind).filter(function (x, i, a) { return a.indexOf(x) === i; }), diff = kinds.length > 1;
      var cost = F.map(function (f) { return f[9] == null ? null : o.amt * (f[9] / 100 * Y + (f[10] || 0) / 100 + (f[11] || 0) / 100); }), known = cost.filter(function (x) { return x != null; }), gap = known.length > 1 ? Math.max.apply(null, known) - Math.min.apply(null, known) : null;
      say('<p>' + (gap == null ? 'เทียบ ' + F.length + ' กองเคียงกัน<b>' + F.length + ' กอง</b>' : 'เงิน ' + money(o.amt) + ' ถือ ' + Y + ' ปี ค่าใช้จ่ายของกองที่เลือกต่างกันได้ถึง<b>' + money(gap) + '</b>') + '</p>' + (diff ? '<p class="sm"><strong>กองที่เลือกลงทุนต่างประเภทกัน</strong> ' + kinds.map(esc).join(' / ') + ' ความเสี่ยงและเป้าหมายต่างกัน อย่าดูผลตอบแทนอย่างเดียว</p>' : '<p class="sm">ทุกกองลงทุนในแบบเดียวกัน (' + esc(kinds[0]) + ') จึงเทียบผลตอบแทนและค่าใช้จ่ายกันได้ตรงกว่า</p>') + (lost.length ? '<p class="sm dn">ไม่พบ ' + lost.map(esc).join(', ') + ' ในเว็บ</p>' : ''));
      var P = [1, 3, 5, 10], vs = [0]; F.forEach(function (f) { P.forEach(function (y) { if (f[6][y] != null) vs.push(f[6][y]); }); }); var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), w = hi - lo || 1, zero = -lo / w * 100;
      put('r-ret', '<div class="fcb">' + P.map(function (y) { return '<div><h3>' + y + ' ปี' + (y > 1 ? ' <small>เฉลี่ยต่อปี</small>' : '') + '</h3>' + F.map(function (f, i) { var v = f[6][y]; return '<div class="fcr">' + nm(i) + '<b>' + pv(v, 1) + '</b><i aria-hidden="true"><u style="left:' + zero.toFixed(1) + '%"></u>' + (v == null ? '' : '<s class="k' + i + '" style="left:' + ((Math.min(v, 0) - lo) / w * 100).toFixed(1) + '%;width:' + (Math.abs(v) / w * 100).toFixed(1) + '%"></s>') + '</i></div>'; }).join('') + '</div>'; }).join('') + '</div><p>เส้นตั้งคือ 0% ทุกช่องใช้มาตราส่วนเดียวกัน ผลตอบแทนหักค่าใช้จ่ายรายปีแล้ว' + (F.some(function (f) { return f[5] !== F[0][5]; }) ? ' วันที่ของข้อมูลแต่ละกองไม่ตรงกัน ดูในตาราง' : F[0][5] ? ' ณ ' + thDate(F[0][5]) : '') + '</p>');
      var sdk = function (f) { return [3, 5, 1, 10].filter(function (y) { return f[7][y] != null; })[0]; }, tops = F.map(function (f) { return f[20] || []; }), share = function (i) { return tops[i].filter(function (n) { return tops.some(function (t, j) { return j !== i && t.indexOf(n) > -1; }); }); };
      var part = function (h, rows) { return '<h3>' + h + '</h3><table class="fct"><thead><tr><th scope="col">รายการ</th>' + F.map(function (f, i) { return '<th scope="col">' + nm(i) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th>' + F.map(function (f, i) { return '<td><em aria-hidden="true">' + nm(i) + '</em><span>' + r[1](f, i) + '</span></td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
      put('r-info', part('ข้อมูลทั่วไป', [['ประเภท', function (f) { return FT[f[4]] + (f[21] ? ' กองดัชนี' : ''); }], ['ลงทุนใน', function (f) { return esc(kind(f)) || NA; }], ['บริษัทจัดการ', function (f) { return f[3] ? 'บลจ. ' + esc(f[3]) : NA; }], ['ขนาด', function (f) { return f[18] == null ? NA : nf(f[18], f[18] < 10 ? 1 : 0) + ' ล้านบาท'; }]])
        + part('ค่าใช้จ่ายที่เก็บจริง', [['รวมทุกอย่าง ต่อปี', function (f) { return pv(f[9]); }], ['ตอนซื้อ', function (f) { return pv(f[10]); }], ['ตอนขาย', function (f) { return pv(f[11]); }]])
        + part('ความเสี่ยง', [['ระดับความเสี่ยง', function (f) { return f[17] ? f[17] + ' จาก 8' : NA; }], ['เคยลดลงมากสุด', function (f) { return pv(f[8]); }], ['ราคาแกว่งต่อปี', function (f) { var k = sdk(f); return k ? pv(f[7][k]) + ' <small>(' + k + ' ปี)</small>' : NA; }]])
        + part('นโยบายและสิ่งที่ถือ', [['ปันผล', function (f) { return f[4] === 'RED' ? 'ขายคืนอัตโนมัติ' : f[22] ? 'จ่าย<br><small>12 เดือนล่าสุด ' + p2(f[22]) + '% ของราคา</small>' : f[12] == null ? NA : f[12] ? 'จ่าย' : 'ไม่จ่าย'; }], ['ป้องกันค่าเงิน', function (f) { return f[15] === 'th' ? 'ลงทุนในไทย' : pv(f[19]); }], ['5 อันดับแรก', function (f) { return f[20] && f[20].length ? f[20].map(esc).join('<br>') + (f[16] ? '<br>รวม ' + nf(f[16], 1) + '%' : '') : NA; }], ['ถือซ้ำกับกองอื่น', function (f, i) { var s = share(i); return !tops[i].length ? NA : s.length ? s.map(esc).join('<br>') : 'ไม่ซ้ำใน 5 อันดับแรก'; }], ['ข้อมูล ณ', function (f) { return f[5] ? thDate(f[5]) : NA; }], ['รายละเอียด', function (f) { return '<a href="' + esc(f[13]) + '">เปิดหน้ากองทุน</a>'; }]]));
      put('r-cost', table(['กองทุน', 'ต่อปี', 'รวม ' + Y + ' ปี'], F.map(function (f, i) { return [nm(i), f[9] == null ? NA : money(o.amt * f[9] / 100), cost[i] == null ? NA : '<b>' + money(cost[i]) + '</b>']; })) + '<p>คิดจากเงินต้นคงที่ ' + money(o.amt) + ' คูณค่าใช้จ่ายรวมต่อปี แล้วบวกค่าซื้อและค่าขายถ้ามี ค่าใช้จ่ายรายปีหักอยู่ในราคาหน่วยแล้ว ไม่ต้องจ่ายเพิ่ม</p>');
    });
  };

  // ── JEPQ ซื้อเอง / ผ่านกองไทย ──────────────────────────────────────
  T.jepq = function () {
    CUR = 'THB'; var R = LR.tax, J = LR.jepq, f = J.funds.filter(function (x) { return x.c === raw('fd'); })[0]; $('ownfee').hidden = !!f;
    var o = vals.apply(null, ['amt', 'inc', 'yr', 'y', 'g', 'by', 'bc', 'bo', 'od'].concat(f ? [] : ['fe', 'fr'])); if (!(o.amt > 0)) throw new Error('ใส่เงินลงทุนก่อน'); if (!(o.y > 0)) throw new Error('ใส่อัตราที่ JEPQ จ่ายต่อปี');
    var I = o.inc * 12 + o.bo, net = Math.max(0, I - Math.min(I * R.expense[0] / 100, R.expense[1]) - o.od), Y = Math.round(o.yr), home = raw('hm') === '1', br = R.brackets;
    var q = { amt: o.amt, y: o.y, g: o.g, net: net, years: Y, us: +raw('us'), home: home, credit: raw('cr') === '1', buy: o.by, back: o.bc, wht: R.abroad.fundDiv, again: raw('ag') === '1' }, mix = function (fee, front) { return Object.assign({}, q, { fee: fee, buy: front || 0 }); }, F = f ? mix(f.fee, f.front) : mix(o.fe, o.fr), nm = f ? esc(f.c) : 'กองไทย', kind = f ? f.kind : 'red';
    var W = [['own', 'ซื้อ JEPQ เอง', '●', '#1557b0'], ['red', 'กองไทย ขายคืนอัตโนมัติ', '▲', '#006b58'], ['div', 'กองไทย จ่ายปันผล', '■', '#965500'], ['acc', 'กองไทย ไม่จ่ายระหว่างทาง', '◆', '#842d79']].map(function (w) { return { k: w[0], name: w[1], mark: '<span style="color:' + w[3] + '" aria-hidden="true">' + w[2] + '</span> ', color: w[3], r: G.abroad(w[0] === 'own' ? q : F, w[0], br) }; }), by = {}; W.forEach(function (w) { by[w.k] = w; });
    var own = by.own.r.first, me = by[kind].r.first, d = me.cash - own.cash, way = kind === 'red' ? 'แบบขายคืนอัตโนมัติ' : 'แบบจ่ายปันผล', near = Math.abs(d) < 1, top = G.tax(net, br).top;
    say('<p>' + nm + ' ' + way + (near ? ' เหลือเงิน <b>เท่ากัน</b>กับซื้อเอง' : ' เหลือเงิน' + (d > 0 ? 'มากกว่า' : 'น้อยกว่า') + 'ซื้อเองปีละ <b>' + money(Math.abs(d)) + '</b>') + '</p><p class="sm">คิดจากเงินลงทุน ' + money(o.amt) + ' ในปีแรก ' + (home ? 'รายได้ของคุณอยู่ในขั้นภาษี ' + (top || 0) + '%' : 'ซื้อเองและไม่นำเงินเข้าไทย จึงยังไม่มีภาษีไทย') + '</p>' + tiles([['ซื้อเอง ได้เงิน', money(own.cash), 'เฉลี่ยเดือนละ ' + money(own.cash / 12)], ['กองไทย ได้เงิน', money(me.cash), 'เฉลี่ยเดือนละ ' + money(me.cash / 12)], ['ภาษีที่ซื้อเองต้องจ่าย', money(own.us + own.thai), 'สหรัฐ ' + money(own.us) + ' ไทย ' + money(own.thai)]]));
    put('r-way', '<div class="jw">' + W.map(function (w) { var c = w.r.first.cash, x = c - own.cash; return '<div' + (w.k === kind ? ' class="me"' : '') + '>' + w.mark + '<b>' + w.name + '</b><strong>' + money(c) + '</strong>' + (w.k === 'own' ? 'ใช้เป็นตัวเทียบ' : w.k === 'acc' ? 'เงินอยู่ในกองและลงทุนต่อ' : Math.abs(x) < 1 ? 'เท่ากับซื้อเอง' : (x > 0 ? 'มากกว่า' : 'น้อยกว่า') + 'ซื้อเอง ' + money(Math.abs(x))) + '</div>'; }).join('') + '</div><p>' + (f ? 'กองไทยทั้งสามแบบใช้ค่าใช้จ่ายของ ' + nm + ' คือปีละ ' + p2(f.fee) + '% และค่าธรรมเนียมซื้อ ' + (f.front == null ? 'ไม่มีข้อมูล' : p2(f.front) + '%') : 'กองไทยทั้งสามแบบใช้ค่าใช้จ่ายที่คุณกรอก') + '</p>');
    put('r-100', W.map(function (w) { var r = w.r.first, u = 100 / r.gross, rest = w.k === 'acc' ? r.gross - r.fee : r.cash, xs = [['j1', 'ภาษีสหรัฐ', r.us], ['j2', w.k === 'own' ? 'ค่าแลกเงินกลับ' : 'ค่ากองทุน', w.k === 'own' ? r.back : Math.min(r.fee, r.gross)], ['j3', 'ภาษีไทย', r.thai], ['j4', w.k === 'acc' ? 'อยู่ในกองต่อ' : 'เข้ากระเป๋า', Math.max(0, rest)]]; return '<div class="jb">' + w.mark + '<b>' + w.name + '</b><div aria-hidden="true">' + xs.map(function (x) { return '<i class="' + x[0] + '" style="width:' + (x[2] * u).toFixed(2) + '%"></i>'; }).join('') + '</div><ul>' + xs.map(function (x) { return '<li><i class="' + x[0] + '"></i>' + x[1] + '<span>' + nf(x[2] * u, 1) + ' บาท</span></li>'; }).join('') + '</ul></div>'; }).join('') + '<p>กองไทยไม่มีช่องภาษีสหรัฐ เพราะซื้อกองหลักในไอร์แลนด์ ภาษีที่กองหลักถูกหักจากหุ้นที่ถืออยู่ถูกหักก่อนจ่ายแล้ว จึงไม่อยู่ใน 100 บาทนี้</p>');
    var fr = G.abroadFee(q, 'red', br, F.buy), fd = G.abroadFee(q, 'div', br, F.buy), lim = function (v) { v = Math.floor(v * 100 + 1e-9) / 100; return v > 0 ? 'ไม่เกิน <b>' + p2(v) + '%</b> ต่อปี' : '<b>ไม่มีทางมากกว่า</b> ด้วยตัวเลขชุดนี้'; }, lo = 0;
    put('r-even', '<p>กองไทยให้เงินปีแรกมากกว่าซื้อเอง เมื่อค่าใช้จ่ายรวมของกอง (คิดค่าซื้อของกอง ' + p2(F.buy) + '% และค่าซื้อ JEPQ เอง ' + p2(q.buy) + '% แล้ว)</p><ul><li>แบบขายคืนอัตโนมัติ ' + lim(fr) + '</li><li>แบบจ่ายปันผล ' + lim(fd) + '</li></ul>' + (home ? table(['ขั้นภาษีของคุณ', 'ซื้อเอง', 'ขายคืนอัตโนมัติ', 'จ่ายปันผล'], br.map(function (b) { var n = lo; lo = b[0]; return [(b[1] === top || (!top && !b[1]) ? '<b>' + b[1] + '%</b> (ของคุณ)' : b[1] + '%'), money(G.abroadYear(Object.assign({}, q, { net: n }), 'own', o.amt * (1 - q.buy / 100), br).cash), money(by.red.r.first.cash), money(by.div.r.first.cash)]; })) + '<p>แต่ละแถวคิดจากคนที่รายได้เพิ่งเข้าขั้นนั้น ปันผลก้อนใหญ่อาจดันบางส่วนขึ้นขั้นถัดไป</p>' : ''));
    lines(slot('r-chart'), { n: Y + 1, x: yearN, fmt: money, axis: short, label: 'เงินรวมถ้าขายทั้งหมดในแต่ละปี', keep: 1, series: W.map(function (w) { return { name: w.name, color: w.color, v: w.r.path, dash: w.k === 'div' || w.k === 'acc' }; }) });
    slot('r-chart').insertAdjacentHTML('beforeend', table(['ครบ ' + Y + ' ปี', 'ได้ระหว่างทาง', 'ถ้าขายหมดเหลือรวม'], W.map(function (w) { return [w.mark + w.name, w.k === 'acc' ? money(0) : money(w.r.tot.cash), '<b>' + money(w.r.end) + '</b>']; })) + '<p>' + (q.again ? 'เงินที่ได้รับถูกนำไปซื้อเพิ่มทุกปี' : 'แบบไม่จ่ายระหว่างทางลงทุนต่อในกอง จึงโตแบบทบต้น ส่วนทางอื่นนับเงินที่ได้รับเป็นเงินสด') + ' ราคาเปลี่ยนปีละ ' + p2(o.g) + '% ตามที่ใส่ไว้' + (home ? ' ซื้อเองคิดภาษีไทยจากกำไรตอนขายแล้ว' : '') + '</p>');
    var K = { red: 'ขายคืนอัตโนมัติ', div: 'จ่ายปันผล', acc: 'ไม่จ่ายระหว่างทาง' };
    put('r-funds', table(['กองทุน', 'วิธีจ่าย', 'ป้องกันค่าเงิน', 'ค่าใช้จ่ายต่อปี', 'ค่าธรรมเนียมซื้อ', 'เงินปีแรก'], J.funds.filter(function (x) { return !x.sell; }).map(function (x) { var c = x.kind === 'red' || x.kind === 'div' ? G.abroad(mix(x.fee, x.front), x.kind, br).first.cash : null; return [(f && f.c === x.c ? '<b>' + esc(x.c) + '</b> (ที่เลือก)' : esc(x.c)) + '<br><small>บลจ. ' + esc(x.amc) + '</small>', K[x.kind] || 'ไม่มีข้อมูล', x.fx === 1 ? 'มี' : x.fx === 0 ? 'ไม่มี' : 'ไม่มีข้อมูล', p2(x.fee) + '%', x.front == null ? 'ไม่มีข้อมูล' : p2(x.front) + '%', c == null ? '–' : money(c)]; })) + '<p>ค่าใช้จ่ายจากชุดข้อมูลเปิดของภาครัฐ ตามเอกสารของแต่ละกอง ณ ' + thDate(J.funds.reduce(function (a, x) { return x.at > a ? x.at : a; }, '')) + ' บางกองยังไม่รวมค่าใช้จ่ายอื่น อ่านหนังสือชี้ชวนก่อนซื้อ</p><p>JEPQ จ่าย ' + p2(J.master.y) + '% ในรอบ 12 เดือน ณ ' + thDate(J.master.at) + ' ' + link(J.master.src, 'หน้ากองทุนของ J.P. Morgan') + ' การยกเว้นภาษีเงินจากการขายหน่วยลงทุนอยู่ใน' + link(R.fundSrc, 'กฎกระทรวง ฉบับที่ 126 ข้อ 2 (32)') + '</p><p>อ่านต้นฉบับ: ' + link(R.abroad.treatySrc, 'อนุสัญญาภาษีซ้อนไทยกับสหรัฐ ข้อ 10 และ 25') + ' · ' + link(R.abroad.remitSrc, 'คำสั่ง ป.161/2566') + ' และ ' + link(R.abroad.remitSrc2, 'ป.162/2566') + ' · ' + link(R.abroad.returnSrc, 'หนังสือ กค 0702/3659') + '</p>');
  };

  T.severance = function () {
    CUR = 'THB'; var S = LR.severance, o = vals('s', 'y', 'mo', 'nt', 'ex'), M = Math.floor(o.y) * 12 + Math.floor(o.mo), day = o.s / 30, d = G.severanceDays(M, S.steps), pay = day * d, extra = day * o.nt, laid = raw('w') === 'l', free = laid ? Math.min(pay, day * S.exemptDays, S.exemptMax) : 0, next = S.steps.filter(function (x) { return x[0] > M; })[0];
    say('<p>' + (d ? 'ได้ค่าชดเชยอย่างน้อย <b>' + money(pay) + '</b>เท่ากับค่าจ้าง ' + d + ' วัน' : 'อายุงานยังไม่ถึง 120 วัน จึง <b>ไม่ได้ค่าชดเชย</b>') + '</p>' + (next ? '<p class="sm">ถ้าทำงานต่ออีก ' + mspan(next[0] - M) + ' จะขึ้นเป็น ' + next[1] + ' วัน หรือ ' + money(day * next[1]) + '</p>' : '') + tiles([['รวมเงินที่ได้', money(pay + extra), o.nt ? 'รวมค่าบอกกล่าว ' + money(extra) : 'ไม่รวมเงินเดือนค้างจ่าย'], ['ยกเว้นภาษี', money(free), laid ? 'เฉพาะค่าชดเชย' : 'เกษียณไม่ได้รับยกเว้นข้อนี้']].concat(o.ex > 0 ? [['อยู่ได้ราว', nf((pay + extra) / o.ex, 1) + ' เดือน', 'ถ้าใช้เดือนละ ' + money(o.ex)]] : [])));
    var nm = ['120 วัน แต่ไม่ถึง 1 ปี', '1 ปี แต่ไม่ถึง 3 ปี', '3 ปี แต่ไม่ถึง 6 ปี', '6 ปี แต่ไม่ถึง 10 ปี', '10 ปี แต่ไม่ถึง 20 ปี', '20 ปีขึ้นไป'];
    put('r-table', table(['ทำงานครบ', 'ค่าชดเชย', 'เป็นเงิน'], S.steps.map(function (x, i) { var me = x[1] === d; return [(me ? '<b>' : '') + nm[i] + (me ? '</b> (ของคุณ)' : ''), x[1] + ' วัน', money(day * x[1])]; })) + '<p>ค่าจ้างต่อวันคิดจากเงินเดือนหาร 30</p>');
    put('r-tax', table(['', 'จำนวน'], [['ค่าชดเชยตามกฎหมาย', money(pay)], ['ได้รับยกเว้นภาษี', money(free)], ['ค่าชดเชยส่วนที่ต้องนำไปคิดภาษี', money(pay - free)], ['ค่าจ้างแทนการบอกล่วงหน้า (คิดภาษี)', money(extra)]]) + '<p>คนที่ทำงานมาตั้งแต่ 5 ปีอาจเลือกคำนวณภาษีเงินก้อนนี้แยกจากรายได้อื่นได้ ถามกรมสรรพากรหรือฝ่ายบุคคลก่อนยื่น ' + link(S.taxSrc, 'กฎกระทรวงฉบับที่ 126') + ' ตรวจเมื่อ ' + thDate(LR.checked) + '</p>');
  };

  T.transfer = function () {
    CUR = 'THB'; var R = LR.transfer, o = vals('pr', 'ap', 'ln', 'y', 'bs'), q = { price: o.pr, appraised: o.ap, loan: o.ln, years: o.y, gift: raw('g') === 'm', resident: raw('rg') === '1', reduced: raw('cut') === '1' }, z = G.transferCost(q, R), bf = z.fee * o.bs / 100, buyer = bf + z.mortgage, seller = z.fee - bf + z.sbt + z.stamp + z.wht, all1 = buyer + seller, cell = function (v) { return v ? money(v) : '–'; };
    say('<p>วันโอนต้องเตรียมเงินรวม <b>' + money(all1) + '</b></p><p class="sm">ผู้ขายจ่าย ' + money(seller) + ' ผู้ซื้อจ่าย ' + money(buyer) + ' ไม่รวมเงินค่าบ้าน</p>' + tiles([['ผู้ขายเหลือ', money(o.pr - seller), 'ก่อนปิดหนี้เดิม'], ['คิดเป็น', pct(all1 / o.pr, 1), 'ของราคาซื้อขาย'], [z.sbt ? 'ภาษีธุรกิจเฉพาะ' : 'อากรแสตมป์', money(z.sbt || z.stamp), z.sbt ? 'เพราะถือไม่เกิน 5 ปี' : 'ไม่ต้องเสียภาษีธุรกิจเฉพาะ']]));
    put('r-table', table(['รายการ', 'ผู้ขาย', 'ผู้ซื้อ'], [['ค่าธรรมเนียมโอน ' + (q.reduced ? R.reduced : R.fee) + '%', cell(z.fee - bf), cell(bf)], ['ค่าจดจำนอง ' + (q.reduced ? R.reduced : R.mortgage) + '%', '–', cell(z.mortgage)], ['ภาษีธุรกิจเฉพาะ ' + R.sbt + '%', cell(z.sbt), '–'], ['อากรแสตมป์ ' + R.stamp + '%', cell(z.stamp), '–'], ['ภาษีหัก ณ ที่จ่าย (ประมาณ)', cell(z.wht), '–'], ['<b>รวม</b>', '<b>' + money(seller) + '</b>', '<b>' + money(buyer) + '</b>']]) + '<p>ภาษีหัก ณ ที่จ่ายคิดจากราคาประเมิน หักค่าใช้จ่ายเหมา ' + z.ded + '% แล้วเฉลี่ยตามปีที่ถือ ' + link(R.src, 'อัตราของกรมที่ดิน') + ' ตรวจเมื่อ ' + thDate(LR.checked) + '</p>');
    put('r-year', table(['ถือมา', 'ภาษีธุรกิจเฉพาะหรืออากร', 'ภาษีหัก ณ ที่จ่าย', 'ผู้ขายจ่ายรวม'], picked([1, 2, 3, 4, 5, 6, 8, 10], Math.ceil(o.y)).map(function (y) { var w = G.transferCost(Object.assign({}, q, { years: y }), R); return [y + ' ปี' + (y === Math.ceil(o.y) ? ' (ที่เลือก)' : ''), money(w.sbt + w.stamp), money(w.wht), money(w.fee * (1 - o.bs / 100) + w.sbt + w.stamp + w.wht)]; })));
  };

  // ── วงจรคำนวณ ────────────────────────────────────────────────────
  var seq = 0, timer, bar = $('tbarm');
  var slide = function () { all('[data-r]').forEach(function (r) { var v = Number(raw(r.dataset.r).replace(/,/g, '')); if (isFinite(v)) { r.value = v; r.style.setProperty('--p', Math.max(0, Math.min(100, (v - r.min) / (r.max - r.min) * 100)) + '%'); } }); };
  var quick = function () { all('[data-quick]').forEach(function (b) { var k = b.closest('[data-for]').dataset.for, xs = picks[k].get(); b.hidden = xs.length >= +b.closest('[data-for]').dataset.max || xs.some(function (x) { return x.id === b.dataset.quick; }); }); };
  var peek = function () { if (!bar) return; var b = head.querySelector('p:first-child b:last-of-type'); bar.firstElementChild.textContent = b ? b.textContent : head.querySelector('.terr') ? 'ตรวจตัวเลขที่ใส่' : 'ผลลัพธ์'; };
  var preset = function (q) { filled = null; bankOn = null; hNote = ''; auto = {}; last = null; clearTimeout(timer); Object.keys(defaults).forEach(function (k) { setRaw(k, defaults[k]); }); readState(q); Object.keys(picks).forEach(function (k) { picks[k].draw(); }); weights(); run(); };
  function run() {
    var me = ++seq; slide(); quick(); if ($('custom')) $('custom').hidden = raw('p') !== 'x'; all('[data-cur]').forEach(function (i) { i.textContent = raw('cur') === 'USD' ? '$' : '฿'; });
    showUrl(query()); out.classList.add('busy'); charts = charts.filter(function (c) { return c.el.isConnected; });
    var fail = function (e) { if (me !== seq) return; out.classList.remove('busy'); all('.tcard', out).forEach(function (c) { c.hidden = true; }); say('<p class="terr">' + esc(e && e.message && !/undefined|function|JSON|fetch/i.test(e.message) ? (e.message === 'busy' ? 'เรียกข้อมูลถี่เกินไป รอหนึ่งนาทีแล้วลองใหม่' : e.message === 'down' || e.message === 'none' ? 'ดึงข้อมูลไม่ได้ในตอนนี้ ลองใหม่อีกครั้งในอีกสักครู่' : e.message) : 'คำนวณไม่สำเร็จ ลองเปลี่ยนตัวเลขหรือโหลดหน้าใหม่') + '</p>'); peek(); if (window.console) console.warn(e); };
    // ผลที่ช้ากว่าการแก้ครั้งใหม่ต้องไม่ทับ: load() รอเน็ตอยู่ → ตรวจ seq ก่อนวาด
    var real = load; try { load = function (a, b) { return real(a, b).then(function (x) { if (me !== seq) return new Promise(function () {}); return x; }); }; var p = T[tool](); load = real; Promise.resolve(p).then(function () { if (me === seq) { out.classList.remove('busy'); last = null; slide(); peek(); showUrl(query()); } }, fail); } catch (e) { load = real; fail(e); }
  }
  function changed(k) { last = k; clearTimeout(timer); timer = setTimeout(run, 220); }
  all('.tpick').forEach(picker); weights();
  if (document.querySelector('[data-only="fund"]')) funds().then(function () { Object.keys(picks).forEach(function (k) { picks[k].draw(); }); }, function () {});
  if (document.querySelector('.tpick')) stocks().then(function () { Object.keys(picks).forEach(function (k) { picks[k].draw(); }); }, function () {});
  root.addEventListener('input', function (e) {
    var rk = e.target.dataset.r; if (rk) { setRaw(rk, e.target.value); pretty(fields[rk][0]); return changed(rk); }
    var w = e.target.dataset.w; if (w != null) { var xs = picks.s.get(), v = Number(e.target.value.replace(/,/g, '')); xs[+w].n = v > 0 ? v : 0; fields.s[0].value = xs.map(function (x) { return x.id + ':' + (x.n || 0); }).join(','); wsum(); return changed('s'); }
    if (e.target.dataset.k && e.target.type !== 'radio' && e.target.tagName !== 'SELECT') changed(e.target.dataset.k);
  });
  root.addEventListener('change', function (e) { if (e.target.dataset.k && (e.target.type === 'radio' || e.target.tagName === 'SELECT')) changed(e.target.dataset.k); if (e.target.type === 'text') pretty(e.target); });
  if (bar && window.IntersectionObserver) new IntersectionObserver(function (es) { bar.classList.toggle('on', !es[0].isIntersecting && head.getBoundingClientRect().top > 0); }).observe(head);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  // ★ แผนเก็บท้ายลิงก์เป็น ?… รูปแบบเดิมต่อไป (my-plus.js ตรวจรูปนี้ และเครื่องที่ยังเป็นรุ่นเก่าซิงก์ด้วยได้) หน้าหุ้นของฉันเปลี่ยนเป็น # ตอนสร้างลิงก์
  // เก็บแผนนี้: โหลดตัวเก็บเมื่อกดครั้งแรกเท่านั้น (GM + GMPlus)
  var kit = null, keep = function (b) {
    var flash = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'เก็บแผนนี้'; }, 2500); }, open = function () {
      kit = kit || window.GMPlus(window.GM); var p = head.querySelector('p:first-child:not(.terr)'), r = p && !out.classList.contains('busy') ? p.innerText.replace(/\s+/g, ' ').trim() : '';
      kit.plan({ t: tool, n: b.dataset.n, q: query().replace(/^(?=.)/, '?'), r: r }, function () { flash('เก็บแล้ว'); $('plans').hidden = false; window.GM.sync(); });
    };
    if (window.GMPlus && window.GM) return open(); b.disabled = true; var s = document.createElement('script'); s.src = b.dataset.src;
    s.onload = function () { b.disabled = false; open(); }; s.onerror = function () { b.disabled = false; s.remove(); flash('โหลดไม่ได้ ลองอีกครั้ง'); }; document.head.appendChild(s);
  };
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; if (b.id === 'save') return keep(b);
    if (b.dataset.set) { fields.s[0].value = b.dataset.set; picks.s.draw(); weights(); changed('s'); }
    else if (b.id === 'wfix') { var xs = picks.s.get(), n = xs.length; xs.forEach(function (x, i) { x.n = i ? Math.floor(1000 / n) / 10 : Math.round((100 - Math.floor(1000 / n) / 10 * (n - 1)) * 10) / 10; }); picks.s.set(xs); changed('s'); }
    else if (b.id === 'reset') preset('');
    else if (b.dataset.try != null) { preset(b.dataset.try); all('[data-try]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }
    else if (b.dataset.quick) { var qk = b.closest('[data-for]').dataset.for, cur = picks[qk].get(), one = +b.closest('[data-for]').dataset.max === 1; cur = one ? [] : cur; cur.push({ id: b.dataset.quick, n: $('weights') ? (tool === 'portfolio' ? 10 : 100) : null }); picks[qk].set(cur); changed(qk); }
    else if (b.dataset.bk) { setRaw('bk', b.dataset.bk); changed('bk'); }
    else if (b.id === 'tgo') { var away = head.getBoundingClientRect().top > innerHeight * 0.6; (away ? head : form).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (b.id === 'share') { var sq = query(), u = location.origin + location.pathname + (sq ? '#' + sq : ''), done = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'คัดลอกลิงก์ผลนี้'; }, 1800); }; if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { done('คัดลอกแล้ว'); }, function () { window.prompt('คัดลอกลิงก์นี้', u); }); else window.prompt('คัดลอกลิงก์นี้', u); }
  });
  var here = document.querySelector('.tnav [aria-current]'); if (here) here.parentNode.scrollLeft = here.offsetLeft - here.parentNode.offsetLeft - 16;
  // วางลิงก์ของเครื่องมือเดิมทับในแท็บเดียวกัน: เบราว์เซอร์ไม่โหลดหน้าใหม่ให้
  window.addEventListener('hashchange', function () { if (inHash()) preset(inHash()); });
  run(); freshRates();
})();
