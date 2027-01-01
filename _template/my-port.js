// my-port.js — พอร์ตของฉัน: คิดยอดจากยอดตั้งต้นและรายการซื้อขาย + หน้าต่างกรอก · ใช้กับ GMPlus (_template/my-plus.js) ที่เป็นคนเก็บและซิงก์
// โหลดใน /all/port และ /all/my · ES5 ล้วน ไม่มี dependency
// ต้นทุนเฉลี่ยถ่วงน้ำหนัก: ซื้อ = บวกราคา × จำนวน + ค่าธรรมเนียม · ขาย = ตัดต้นทุนเฉลี่ยออก ส่วนต่างหลังหักค่าธรรมเนียม = กำไรที่ขายแล้ว · แตกพาร์ = คูณจำนวน ต้นทุนรวมเท่าเดิม
// ไม่รู้ต้นทุน ราคา หรือค่าเงิน = บอกว่าไม่รวม ห้ามเดา
var GMPort = function (P) {
  var KINDS = { cash: 'เงินสด', fund: 'กองทุน', gold: 'ทองคำ', coin: 'คริปโต', stock: 'หุ้นนอกเว็บ', other: 'อื่นๆ' }, ORD = { x: 0, b: 1, s: 2 }, PORTS = 10, EPS = 1e-9;
  var esc = P.esc, num = P.num, own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; };
  var id = function () { var a = new Uint8Array(8), s = ''; if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (var j = 0; j < 8; j++) a[j] = Math.random() * 256; for (var i = 0; i < 8; i++) s += (a[i] % 36).toString(36); return s; };
  var today = function () { var n = new Date(); return n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2); };
  var thai = function (d) { var p = d.split('-'); return +p[2] + ' ' + 'ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.'.split(' ')[p[1] - 1] + ' ' + (+p[0] + 543); };
  // พอร์ตทั้งหมด พอร์ตหลักอยู่แรกเสมอ
  function ports(d) { d = d || P.load(); var r = [{ id: 'main', n: (own(d.p, 'main') || {}).n || 'พอร์ตหลัก' }]; Object.keys(d.p).filter(function (k) { return k !== 'main' && !d.p[k].del; }).map(function (k) { return { id: k, n: d.p[k].n }; }).sort(function (a, b) { return a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1; }).forEach(function (x) { r.push(x); }); return r; }
  // รายการซื้อขาย เรียงตามวัน (วันเดียวกัน: แตกพาร์ ซื้อ ขาย) · key ว่าง = ทุกตัว
  function trades(d, key) { return Object.keys(d.t).filter(function (k) { return !d.t[k].del && (!key || d.t[k].h === key); }).map(function (k) { var e = d.t[k]; return { id: k, h: e.h, d: e.d, k: e.k, q: e.q, p: e.p, f: e.f || 0 }; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : ORD[a.k] - ORD[b.k] || (a.id < b.id ? -1 : 1); }); }
  // ยอดของหนึ่งรายการ: cost = null ไม่รู้ต้นทุน · real = กำไรที่ขายแล้ว (null = ไม่เคยขายหรือไม่รู้ต้นทุน) · over = ขายเกินที่มี
  function calc(h, ts) {
    h = h || {}; var r = { q: h.q || 0, cost: !h.q ? 0 : h.ac != null ? h.q * h.ac : null, real: null, over: null, unk: false, n: ts.length };
    ts.forEach(function (t) {
      if (t.k === 'x') { r.q *= t.q; return; }
      if (t.k === 'b') { r.q += t.q; if (r.cost != null) r.cost += t.q * t.p + t.f; return; }
      var q = t.q; if (q > r.q * (1 + EPS) + EPS) { r.over = r.over || t; q = r.q; }
      if (r.cost == null) r.unk = true; else { var c = r.q ? r.cost * q / r.q : 0; r.real = (r.real || 0) + q * t.p - t.f - c; r.cost -= c; }
      r.q -= q; if (r.q < EPS) { r.q = 0; r.cost = 0; }
    });
    r.ac = r.cost != null && r.q ? r.cost / r.q : null; return r;
  }
  // ทุกตัวในพอร์ต pid (ว่าง = ทุกพอร์ต) · by = แถวของ /data/my.json ตามชื่อย่อ
  function holds(d, by, pid) {
    var keys = {}, ts = {}; Object.keys(d.h).forEach(function (k) { if (!d.h[k].del) keys[k] = 1; }); trades(d).forEach(function (t) { keys[t.h] = 1; (ts[t.h] = ts[t.h] || []).push(t); });
    return Object.keys(keys).map(function (k) {
      var i = k.indexOf('/'), s = k.slice(i + 1), h = own(d.h, k), c = s.charAt(0) === '~'; if (c && (!h || h.del)) return null; var x = c ? null : own(by, s), r = calc(h && !h.del ? h : null, ts[k] || []); r.key = k; r.pid = k.slice(0, i); r.s = s; r.own = c;
      if (c) { r.kind = h.k; r.name = h.n; r.cur = h.c; r.px = h.k === 'cash' ? 1 : h.px || null; r.pd = h.pd || null; if (h.k === 'cash') { r.cost = null; r.ac = null; } } else { r.name = x ? x[1] : ''; r.cur = x ? x[2] : (h && h.c) || ''; r.px = x && num(x[3], 1e12); r.dy = x ? x[8] : null; }
      r.label = c ? h.n : s; r.v = r.px ? r.q * r.px : null; return r;
    }).filter(function (r) { return r && (!pid || r.pid === pid) && (r.q > 0 || r.n); });
  }
  // g = { c: [ชื่อกลุ่ม], g: { ชื่อย่อ: ลำดับกลุ่ม } } · fx = บาทต่อ 1 ดอลลาร์ · มีสองสกุลและรู้ค่าเงิน = รวมเป็นบาท ไม่รู้ = แยกสองก้อน
  function sum(rows, g, fx) {
    var mk = {}, miss = []; rows.forEach(function (r) { if (!r.cur || (r.q > 0 && r.v == null)) miss.push(r); else mk[r.cur] = 1; }); rows = rows.filter(function (r) { return miss.indexOf(r) < 0; });
    var mixed = !!(mk.TH && mk.US), one = function (rs, cur) {
      var p = { cur: cur, n: 0, v: 0, cost: 0, pl: null, plp: null, real: null, unk: [], div: 0, dv: 0, nodiv: [], nocost: [], rows: [], cats: [] }, held = 0, known = 0, ps = {}, cs = {}, add = function (o, k, v) { o['$' + k] = (o['$' + k] || 0) + v; };
      rs.forEach(function (r) {
        var k = r.cur === cur ? 1 : fx, v = (r.v || 0) * k; if (r.real != null) p.real = (p.real || 0) + r.real * k; if (r.unk) p.unk.push(r.label); if (!(r.q > 0)) return;
        p.n++; p.v += v; add(ps, r.label, v); add(cs, r.own ? KINDS[r.kind] : (g && g.g && g.c[own(g.g, r.s)]) || 'ไม่มีข้อมูลกลุ่ม', v);
        if (r.kind !== 'cash') { if (r.cost != null) { known = 1; held += v; p.cost += r.cost * k; } else p.nocost.push(r.label); }
        if (!r.own) { if (r.dy == null) p.nodiv.push(r.label); else { p.div += v * r.dy / 100; p.dv++; } }
      });
      if (known) { p.pl = held - p.cost; if (p.cost > 0) p.plp = (held / p.cost - 1) * 100; } // ได้มาฟรี = ต้นทุน 0 มีกำไรแต่ไม่มี %
      var arr = function (o) { return Object.keys(o).map(function (k) { return { s: k.slice(1), v: o[k], w: p.v ? o[k] / p.v * 100 : 0 }; }).sort(function (a, b) { return b.v - a.v || (a.s < b.s ? -1 : 1); }); }; p.rows = arr(ps); p.cats = arr(cs); return p;
    };
    var of = function (m) { return one(rows.filter(function (r) { return r.cur === m; }), m); };
    return { mixed: mixed, miss: miss, ps: !rows.length ? [] : !mixed ? [of(mk.TH ? 'TH' : 'US')] : num(fx, 1e4) ? [one(rows, 'TH')] : [of('TH'), of('US')] };
  }

  // ค่าเงินล่าสุด (ดึงครั้งเดียว): cb เมื่อได้ผล · rate() = null ยังไม่รู้ | 0 ดึงไม่ได้ | บาทต่อดอลลาร์
  var FX = null, asked = 0; function askFx(cb) { if (asked) return; asked = 1; fetch('/api/hist/~USD').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { var v = j && j.c && j.c[j.c.length - 1]; if (!(v > 10 && v < 100)) throw 0; FX = v; }).catch(function () { FX = 0; }).then(cb); }
  // มีทั้งบาทและดอลลาร์อยู่แล้ว = ขอค่าเงินพร้อมกับโหลดราคา ไม่ต้องรอสองรอบ
  function early(cb) { var h = P.load().h, c = {}; Object.keys(h).forEach(function (k) { if (!h[k].del) c[h[k].c] = 1; }); if (c.TH && c.US) askFx(cb); }
  // ── ข้อความและตัวเลขสรุป (ใช้ทั้ง /all/my และ /all/port) ──
  var cls = function (v) { return v > 0 ? 'up' : v < 0 ? 'dn' : ''; }, pc = function (v, k) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(k) + '%'; };
  var money = function (v, c, full) { var a = Math.abs(v), o = full || a < 1000 ? { minimumFractionDigits: full ? 2 : 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }; return (v < 0 ? '−' : '') + unit(c) + a.toLocaleString('en-US', o); };
  var some = function (a) { return a.slice(0, 5).map(esc).join(', ') + (a.length > 5 ? ' และอีก ' + (a.length - 5) + ' รายการ' : ''); };
  function tiles(p) {
    var c = p.cur, t = function (l, v, s) { return '<div><dt>' + l + '</dt><dd>' + v + (s ? '<small>' + s + '</small>' : '') + '</dd></div>'; }, g = function (v) { return '<span class="' + cls(v) + '">' + (v > 0 ? '+' : '') + money(v, c) + '</span>'; }, no = function (a) { return a.length ? '<br>ยังไม่รวม ' + some(a) : ''; };
    return '<dl class="mpt">' + t('มูลค่าตอนนี้', money(p.v, c)) + t(p.real == null ? 'กำไรขาดทุน' : 'กำไรขาดทุนที่ยังถือ', p.pl == null ? '—' : g(p.pl), p.pl == null ? 'ยังไม่ได้ใส่ต้นทุน' : (p.plp == null ? '' : pc(p.plp, 1) + ' ') + 'จากทุน ' + money(p.cost, c) + no(p.nocost)) + (p.real == null ? '' : t('กำไรที่ขายแล้ว', g(p.real), p.unk.length ? no(p.unk).slice(4) : 'หลังหักค่าธรรมเนียมที่ใส่')) + t('ปันผลต่อปีโดยประมาณ', p.dv ? money(p.div, c) : '—', p.dv ? (p.v ? (p.div / p.v * 100).toFixed(1) + '% ของมูลค่าพอร์ต' : '') + no(p.nodiv) : 'ไม่มีข้อมูลปันผล') + '</dl>';
  }

  // ── หน้าต่างกรอก · cb() เรียกเมื่อบันทึกแล้ว ──
  var inp = function (n, l, v, x) { return '<label>' + l + '<input type="text" name="' + n + '" autocomplete="off" ' + (x || 'inputmode="decimal"') + ' value="' + (v == null ? '' : esc(v)) + '"></label>'; };
  var foot = function (del) { return '<p class="ge" role="alert"></p><div class="gb"><button type="submit" class="go">บันทึก</button><button type="button" data-g="no">ยกเลิก</button>' + (del ? '<button type="button" class="gd" data-g="del">' + del + '</button>' : '') + '</div>'; };
  var pick = function (n, xs, v) { return '<select name="' + n + '">' + xs.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>'; };
  var portPick = function (pid, show) { var ps = ports(); return show && ps.length > 1 ? '<fieldset><label class="gt">ใส่ในพอร์ตไหน' + pick('pid', ps.map(function (p) { return [p.id, p.n]; }), pid) + '</label></fieldset>' : ''; };
  // อ่านช่องตัวเลข: ว่าง = undefined · ผิด = บอกแล้วคืน null · zero = รับ 0
  function val(w, n, label, zero) { var t = w.f.elements[n].value.replace(/[,\s฿$]/g, ''), v; if (!t) return undefined; v = /^\d*\.?\d+$|^\d+\.$/.test(t) ? +t : NaN; if ((zero && v === 0) || num(v, 1e12)) return v; w.f.elements[n].focus(); w.bad('ช่อง ' + label + ' ต้องเป็นตัวเลข' + (zero ? '' : 'มากกว่า 0')); return null; }
  var unit = function (c) { return c === 'US' ? '$' : c === 'TH' ? '฿' : ''; }, per = function (c) { return c ? ' (' + unit(c) + ')' : ''; }; // ไม่ทราบสกุลเงิน = ไม่ใส่เครื่องหมาย
  var pidOf = function (w, pid) { return w.f.elements.pid ? w.f.elements.pid.value : pid; };
  function start(w, fn) { w.f.addEventListener('submit', function (ev) { ev.preventDefault(); w.bad(''); fn(); }); }

  // ยอดที่ถืออยู่ตอนเริ่มจด · o = { mk, px, add: เพิ่มใหม่ (เลือกพอร์ตได้) }
  function opening(pid, s, o, cb) {
    var d = P.load(), e = own(d.h, pid + '/' + s) || {}, n = trades(d, pid + '/' + s).length, w = P.box(s + (n ? ' ยอดก่อนรายการซื้อขายแรก' : ' ที่ถืออยู่ตอนนี้'),
      '<p>' + (o.px ? 'ราคาปิดล่าสุด ' + unit(o.mk) + o.px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'ไม่มีข้อมูลราคาล่าสุด') + '</p>' + portPick(pid, o.add) +
      '<fieldset><div class="g3 g2">' + inp('q', 'จำนวนหุ้น', e.q) + inp('ac', 'ต้นทุนเฉลี่ยต่อหุ้น' + per(o.mk), e.ac) + '</div>' + (o.mk ? '' : '<div class="g3 g1"><label>สกุลเงิน' + pick('c', [['', 'ไม่ทราบ'], ['TH', 'บาท'], ['US', 'ดอลลาร์']], '') + '</label></div>') + '<p>ดูได้จากแอปโบรกเกอร์ของคุณ ถ้าไม่รู้ต้นทุนให้เว้นว่าง ระบบจะคิดมูลค่าให้แต่ไม่คิดกำไร</p></fieldset>' +
      (o.add ? '<p><button type="button" data-g="tr">บันทึกทีละครั้งที่ซื้อแทน</button></p>' : '') + foot());
    w.g.addEventListener('click', function (ev) { if (ev.target.getAttribute && ev.target.getAttribute('data-g') === 'tr') { var p = pidOf(w, pid); w.shut(); trade(p, s, { mk: o.mk, px: o.px, add: 1 }, cb); } });
    start(w, function () {
      var q = val(w, 'q', 'จำนวนหุ้น'), ac = val(w, 'ac', 'ต้นทุนเฉลี่ย', 1), k = pidOf(w, pid) + '/' + s; if (q === null || ac === null) return;
      if (!q && !(n && ac === undefined)) { w.f.elements.q.focus(); return w.bad('ใส่จำนวนหุ้นก่อน'); }
      var dd = P.load(), had = own(dd.h, k); if (o.add && ((had && !had.del && had.q) || trades(dd, k).length)) return w.bad('มีหุ้นนี้ในพอร์ตที่เลือกแล้ว ใช้ปุ่ม "ซื้อ / ขาย" หรือ "แก้ยอดตั้งต้น" ในตารางแทน');
      var bad = calc({ q: q, ac: ac }, trades(dd, k)).over; if (bad) return w.bad('ยอดนี้น้อยกว่าที่ขายไปเมื่อ ' + thai(bad.d));
      w.done(P.put([['h', k, { q: q, ac: ac, c: o.mk || w.f.elements.c.value }]]), cb);
    });
    return w.g;
  }
  // ซื้อ ขาย แตกพาร์ · tid = แก้รายการเดิม · o = { mk, px, name, add }
  function trade(pid, s, o, cb, tid) {
    var d = P.load(), e = tid ? d.t[tid] : { k: 'b', d: today() }, r = function (k, t) { return '<label><input type="radio" name="k" value="' + k + '"' + (e.k === k ? ' checked' : '') + '><span>' + t + '</span></label>'; };
    var w = P.box((tid ? 'แก้รายการ ' : 'บันทึกซื้อขาย ') + (o.name || s), portPick(pid, o.add) + '<fieldset><div class="gc">' + r('b', 'ซื้อ') + r('s', 'ขาย') + r('x', 'แตกพาร์') + '</div></fieldset><fieldset><div class="g3 g2"><label>วันที่<input type="date" name="d" max="' + today() + '" value="' + e.d + '"></label>' + inp('q', '<i data-q></i>', e.q) + '</div><div class="g3 g2" data-pf>' + inp('p', 'ราคาต่อหน่วย' + per(o.mk), e.p) + inp('f', 'ค่าธรรมเนียมรวม' + per(o.mk), e.f) + '</div><p data-h></p></fieldset>' + foot(tid ? 'ลบรายการนี้' : ''));
    var kind = function () { return w.f.querySelector('[name=k]:checked').value; }, draw = function () { var k = kind(); w.f.querySelector('[data-q]').textContent = k === 'x' ? '1 หุ้นเดิมกลายเป็นกี่หุ้น' : 'จำนวน'; w.f.querySelector('[data-pf]').hidden = k === 'x'; w.f.querySelector('[data-h]').textContent = k === 'b' ? 'ค่าธรรมเนียมจะรวมเข้าไปในต้นทุน' : k === 's' ? 'กำไรที่ขายแล้วคิดจากต้นทุนเฉลี่ยก่อนขาย' : 'เช่น แตกพาร์ 1 เป็น 10 ให้ใส่ 10 ต้นทุนรวมเท่าเดิม'; };
    w.f.addEventListener('change', draw); draw();
    w.g.addEventListener('click', function (ev) { if (ev.target.getAttribute && ev.target.getAttribute('data-g') === 'del' && window.confirm('ลบรายการนี้ใช่ไหม ยอดของ ' + (o.name || s) + ' จะคิดใหม่')) { var t = trades(P.load(), pid + '/' + s).filter(function (x) { return x.id !== tid; }), b = calc(own(P.load().h, pid + '/' + s), t).over; if (b) return w.bad('ลบไม่ได้ เพราะจำนวนจะไม่พอกับที่ขายเมื่อ ' + thai(b.d)); w.done(P.put([['t', tid, null]]), cb); } });
    start(w, function () {
      var k = kind(), dt = w.f.elements.d.value, q = val(w, 'q', k === 'x' ? 'จำนวนหุ้นใหม่' : 'จำนวน'), p = k === 'x' ? 0 : val(w, 'p', 'ราคาต่อหน่วย', 1), f = k === 'x' ? 0 : val(w, 'f', 'ค่าธรรมเนียม', 1); if (q === null || p === null || f === null) return;
      if (!/^\d{4}-\d\d-\d\d$/.test(dt) || dt > today()) { w.f.elements.d.focus(); return w.bad('เลือกวันที่ซึ่งไม่เกินวันนี้'); }
      if (!q) { w.f.elements.q.focus(); return w.bad('ใส่จำนวนก่อน'); } if (p === undefined) { w.f.elements.p.focus(); return w.bad('ใส่ราคาก่อน ถ้าได้มาฟรีให้ใส่ 0'); }
      var key = pidOf(w, pid) + '/' + s, dd = P.load(), h = own(dd.h, key), ts = trades(dd, key).filter(function (x) { return x.id !== tid; }), nw = { id: tid || '~', h: key, d: dt, k: k, q: q, p: p, f: f || 0 }; ts.push(nw);
      ts.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : ORD[a.k] - ORD[b.k]; }); var c = calc(h && !h.del ? h : null, ts); if (c.over) return w.bad('ขายเกินจำนวนที่มีในวันที่ ' + thai(c.over.d) + (c.over === nw ? '' : ' หลังแก้รายการนี้'));
      if (k === 'x' && ts.length === 1 && !(h && h.q)) return w.bad('ยังไม่มีหุ้นให้แตกพาร์ ใส่จำนวนที่ถืออยู่ก่อน');
      w.done(P.put([['t', tid || id(), { h: key, d: dt, k: k, q: q, p: p, f: f }]]), cb);
    });
    return w.g;
  }
  // สินทรัพย์ที่ใส่ราคาเอง · aid = '~รหัส' ของเดิม
  function asset(pid, aid, cb) {
    var d = P.load(), key = pid + '/' + aid, e = aid ? d.h[key] : { k: 'fund', c: 'TH' }, n = aid ? trades(d, key).length : 0, w = P.box(aid ? 'แก้ ' + e.n : 'เพิ่มสินทรัพย์อื่น', portPick(pid, !aid) +
      '<fieldset><div class="g3 g2"><label>ประเภท' + pick('k', Object.keys(KINDS).map(function (k) { return [k, KINDS[k]]; }), e.k) + '</label><label>สกุลเงิน' + pick('c', [['TH', 'บาท'], ['US', 'ดอลลาร์']], e.c) + '</label></div>' + '<div class="g3 g1">' + inp('n', 'ชื่อ', e.n, 'maxlength="40" placeholder="เช่น ชื่อกองทุน หรือทองคำแท่ง"') + '</div><div class="g3">' + inp('q', '<i data-q></i>', e.q) + '<label data-x>ต้นทุนต่อหน่วย' + '<input type="text" inputmode="decimal" name="ac" autocomplete="off" value="' + (e.ac == null ? '' : e.ac) + '"></label><label data-x>ราคาตอนนี้ต่อหน่วย<input type="text" inputmode="decimal" name="px" autocomplete="off" value="' + (e.px || '') + '"></label></div><p data-h></p></fieldset>' + foot());
    var draw = function () { var c = w.f.elements.k.value === 'cash'; w.f.elements.n.placeholder = c ? 'เช่น เงินฝากออมทรัพย์' : 'เช่น ชื่อกองทุน หรือทองคำแท่ง'; w.f.querySelector('[data-q]').textContent = c ? 'จำนวนเงิน' : n ? 'จำนวนก่อนรายการแรก' : 'จำนวนหน่วย'; [].forEach.call(w.f.querySelectorAll('[data-x]'), function (x) { x.hidden = c; }); w.f.querySelector('[data-h]').textContent = c ? 'เงินสดนับในมูลค่าพอร์ต แต่ไม่นับในกำไรขาดทุน' : 'ราคาตอนนี้ต้องเข้ามาแก้เอง เว็บจะบอกวันที่แก้ล่าสุดไว้ให้'; };
    w.f.addEventListener('change', draw); draw();
    start(w, function () {
      var el = w.f.elements, k = el.k.value, c = k === 'cash', nm = P.txt(el.n.value, 40) || (c ? 'เงินสด' : ''), q = val(w, 'q', c ? 'จำนวนเงิน' : 'จำนวนหน่วย'), ac = c ? undefined : val(w, 'ac', 'ต้นทุนต่อหน่วย', 1), px = c ? undefined : val(w, 'px', 'ราคาตอนนี้'); if (q === null || ac === null || px === null) return;
      if (!nm) { el.n.focus(); return w.bad('ใส่ชื่อก่อน'); } if (!q && !n) { el.q.focus(); return w.bad(c ? 'ใส่จำนวนเงินก่อน' : 'ใส่จำนวนหน่วยก่อน'); } if (!c && !px) { el.px.focus(); return w.bad('ใส่ราคาตอนนี้ก่อน จึงจะคิดมูลค่าได้'); }
      if (c && n) return w.bad('รายการนี้มีประวัติซื้อขาย เปลี่ยนเป็นเงินสดไม่ได้'); var b = calc({ q: q, ac: ac }, aid ? trades(P.load(), key) : []).over; if (b) return w.bad('ยอดนี้น้อยกว่าที่ขายไปเมื่อ ' + thai(b.d));
      w.done(P.put([['h', aid ? key : pidOf(w, pid) + '/~' + id(), { n: nm, k: k, c: el.c.value, q: q, ac: ac, px: px, pd: px ? (px === e.px && e.pd) || today() : undefined }]]), cb);
    });
    return w.g;
  }
  // ตั้งชื่อพอร์ต · pid ว่าง = พอร์ตใหม่ · cb(รหัสพอร์ต | null เมื่อลบ)
  function portEdit(pid, cb) {
    var ps = ports(), me = ps.filter(function (p) { return p.id === pid; })[0], w = P.box(me ? 'ตั้งค่าพอร์ต' : 'เพิ่มพอร์ตใหม่', '<fieldset><div class="g3 g1">' + inp('n', 'ชื่อพอร์ต', me && me.n, 'maxlength="30" placeholder="เช่น พอร์ตปันผล"') + '</div></fieldset>' + foot(me && pid !== 'main' ? 'ลบพอร์ตนี้' : ''));
    w.g.addEventListener('click', function (ev) { if (!ev.target.getAttribute || ev.target.getAttribute('data-g') !== 'del') return; var d = P.load(), n = holds(d, {}, pid).length, m = trades(d).filter(function (t) { return t.h.indexOf(pid + '/') === 0; }).length; if (window.confirm('ลบ "' + me.n + '" ถาวรใช่ไหม' + (n ? ' ของในพอร์ตนี้ ' + n + ' รายการ และประวัติซื้อขาย ' + m + ' ครั้งจะหายไปด้วย' : ''))) w.done(P.put([['p', pid, null]]), function () { cb(null); }); });
    start(w, function () { var n = P.txt(w.f.elements.n.value, 30), k = pid || id(); if (!n) return w.bad('ใส่ชื่อพอร์ตก่อน'); if (ps.some(function (p) { return p.n === n && p.id !== pid; })) return w.bad('มีพอร์ตชื่อนี้แล้ว'); if (!pid && ps.length >= PORTS) return w.bad('มีพอร์ตได้ไม่เกิน ' + PORTS + ' พอร์ต'); w.done(P.put([['p', k, { n: n }]]), function () { cb(k); }); });
    return w.g;
  }
  var remove = function (key) { var d = P.load(), xs = [['h', key, null]]; trades(d, key).forEach(function (t) { xs.push(['t', t.id, null]); }); return P.put(xs); };
  return { KINDS: KINDS, ports: ports, trades: trades, calc: calc, holds: holds, sum: sum, opening: opening, trade: trade, asset: asset, portEdit: portEdit, remove: remove, today: today, askFx: askFx, early: early, rate: function () { return FX; }, tiles: tiles, money: money, pc: pc, cls: cls, some: some };
};
