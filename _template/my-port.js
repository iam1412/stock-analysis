// my-port.js — พอร์ตของฉัน: คิดยอดจากยอดตั้งต้นและรายการซื้อขาย + หน้าต่างกรอก · ใช้กับ GMPlus (_template/my-plus.js) ที่เป็นคนเก็บและซิงก์
// โหลดใน /all/port และ /all/my · ES5 ล้วน ไม่มี dependency
// ต้นทุนเฉลี่ยถ่วงน้ำหนัก: ซื้อ = บวกราคา × จำนวน + ค่าธรรมเนียม · ขาย = ตัดต้นทุนเฉลี่ยออก ส่วนต่างหลังหักค่าธรรมเนียม = กำไรที่ขายแล้ว · แตกพาร์ = คูณจำนวน ต้นทุนรวมเท่าเดิม
// ไม่รู้ต้นทุน ราคา หรือค่าเงิน = บอกว่าไม่รวม ห้ามเดา
// กำไรเป็นบาทของของที่เป็นดอลลาร์ = มูลค่า × ค่าเงินวันนี้ − ต้นทุนบาทเฉลี่ย (ทุกครั้งที่ซื้อ × ค่าเงินวันนั้น) แยกเป็น
//   จากตัวหุ้น = กำไรดอลลาร์ × ค่าเงินวันนี้ · จากค่าเงิน = ต้นทุนดอลลาร์ × ค่าเงินวันนี้ − ต้นทุนบาท · ที่ขายแล้วใช้ค่าเงินวันขายแทนวันนี้
var GMPort = function (P) {
  var KINDS = { cash: 'เงินสด', fund: 'กองทุน', gold: 'ทองคำ', coin: 'คริปโต', stock: 'หุ้นนอกเว็บ', other: 'อื่นๆ' }, ORD = { x: 0, b: 1, s: 2 }, PORTS = 10, EPS = 1e-9;
  var esc = P.esc, num = P.num, own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; };
  var id = function () { var a = new Uint8Array(8), s = ''; if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (var j = 0; j < 8; j++) a[j] = Math.random() * 256; for (var i = 0; i < 8; i++) s += (a[i] % 36).toString(36); return s; };
  var today = function () { var n = new Date(); return n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2); };
  var thai = function (d) { var p = d.split('-'); return +p[2] + ' ' + 'ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.'.split(' ')[p[1] - 1] + ' ' + (+p[0] + 543); };
  // พอร์ตทั้งหมด พอร์ตหลักอยู่แรกเสมอ
  function ports(d) { d = d || P.load(); var r = [{ id: 'main', n: (own(d.p, 'main') || {}).n || 'พอร์ตหลัก' }]; Object.keys(d.p).filter(function (k) { return k !== 'main' && !d.p[k].del; }).map(function (k) { return { id: k, n: d.p[k].n }; }).sort(function (a, b) { return a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1; }).forEach(function (x) { r.push(x); }); return r; }
  // ค่าเงินที่เก็บไว้ · ค่าเงินตลาดที่เติมให้ของวันอื่น (วันที่ถูกแก้จากแท็บรุ่นเก่า) = ไม่รู้
  function rateOf(d, k, day) { var e = own(d.r, k); return e && !e.del && (!e.w || !day || e.w === day) ? e.r : null; }
  var byDay = function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : ORD[a.k] - ORD[b.k] || (a.id < b.id ? -1 : 1); };
  // รายการซื้อขาย เรียงตามวัน (วันเดียวกัน: แตกพาร์ ซื้อ ขาย) · key ว่าง = ทุกตัว
  function trades(d, key) { return Object.keys(d.t).filter(function (k) { return !d.t[k].del && (!key || d.t[k].h === key); }).map(function (k) { var e = d.t[k]; return { id: k, h: e.h, d: e.d, k: e.k, q: e.q, p: e.p, f: e.f || 0, u: e.u, r: rateOf(d, k, e.d) }; }).sort(byDay); }
  // cb = ต้นทุนเป็นบาท rb = กำไรที่ขายแล้วเป็นบาท rs = ส่วนของ rb ที่มาจากตัวหุ้น (null = ไม่รู้ค่าเงินบางครั้ง) · nr = รายการที่ยังไม่มีค่าเงิน h0 = ยอดตั้งต้นยังไม่มี · fr = ค่าเงินของยอดตั้งต้น
  // ยอดของหนึ่งรายการ: cost = null ไม่รู้ต้นทุน · real = กำไรที่ขายแล้ว (null = ไม่เคยขายหรือไม่รู้ต้นทุน) · over = ขายเกินที่มี
  function calc(h, ts, fr) {
    h = h || {}; var r = { q: h.q || 0, cost: !h.q ? 0 : h.ac != null ? h.q * h.ac : null, real: null, over: null, unk: false, n: ts.length, rb: 0, rs: 0, nr: [] };
    r.cb = !r.cost ? r.cost : fr ? r.cost * fr : null; r.h0 = r.cost > 0 && !fr;
    ts.forEach(function (t) {
      if (t.k === 'x') { r.q *= t.q; return; }
      if (t.k === 'b') { r.q += t.q; var b = t.q * t.p + t.f; if (r.cost != null) r.cost += b; if (b && !t.r) { r.nr.push(t.id); r.cb = null; } else if (r.cb != null) r.cb += b * t.r; return; }
      var q = t.q; if (q > r.q * (1 + EPS) + EPS) { r.over = r.over || t; q = r.q; }
      if (r.cost == null) r.unk = true; else { var c = r.q ? r.cost * q / r.q : 0; var net = q * t.p - t.f, cb = r.cb == null ? null : r.q ? r.cb * q / r.q : 0; r.real = (r.real || 0) + net - c; r.cost -= c; if ((net || c) && !t.r) r.nr.push(t.id); if (r.rb != null) { if (cb == null || (!t.r && (net || c))) r.rb = r.rs = null; else { r.rb += net * (t.r || 0) - cb; r.rs += (net - c) * (t.r || 0); } } if (cb != null) r.cb -= cb; }
      r.q -= q; if (r.q < EPS) { r.q = 0; r.cost = 0; r.cb = 0; }
    });
    r.ac = r.cost != null && r.q ? r.cost / r.q : null; return r;
  }
  // ทุกตัวในพอร์ต pid (ว่าง = ทุกพอร์ต) · by = แถวของ /data/my.json ตามชื่อย่อ
  function holds(d, by, pid) {
    var keys = {}, ts = {}; Object.keys(d.h).forEach(function (k) { if (!d.h[k].del) keys[k] = 1; }); trades(d).forEach(function (t) { keys[t.h] = 1; (ts[t.h] = ts[t.h] || []).push(t); });
    return Object.keys(keys).map(function (k) {
      var i = k.indexOf('/'), s = k.slice(i + 1), h = own(d.h, k), c = s.charAt(0) === '~'; if (c && (!h || h.del)) return null; var x = c ? null : own(by, s), r = calc(h && !h.del ? h : null, ts[k] || [], rateOf(d, k)); r.key = k; r.pid = k.slice(0, i); r.s = s; r.own = c;
      if (c) { r.kind = h.k; r.name = h.n; r.cur = h.c; r.px = h.k === 'cash' ? 1 : h.px || null; r.pd = h.pd || null; if (h.k === 'cash') { r.cost = null; r.ac = null; } } else { r.name = x ? x[1] : ''; r.cur = x ? x[2] : (h && h.c) || ''; r.px = x && num(x[3], 1e12); r.dy = x ? x[8] : null; }
      r.label = c ? h.n : s; r.v = r.px ? r.q * r.px : null; return r;
    }).filter(function (r) { return r && (!pid || r.pid === pid) && (r.q > 0 || r.n); });
  }
  // ของที่เป็นดอลลาร์ → กำไรเป็นบาท · rows = ผลของ holds · คืน null = ไม่มีของที่เป็นดอลลาร์และรู้ต้นทุน
  // miss = ยังไม่รู้ค่าเงินครบ (ไม่นับในยอดรวม) · nr = รหัสรายการที่เติมค่าเงินตลาดได้ · h0 = ยอดตั้งต้นที่ต้องใส่เอง
  function baht(rows, fx) {
    var o = { a: 0, s: 0, f: 0, held: 0, sold: 0, any: false, rows: [], miss: [], nr: [], h0: [] }; if (!num(fx, 1e4)) return null;
    rows.forEach(function (r) {
      if (r.cur !== 'US' || r.kind === 'cash') return; var hold = r.q > 0 && r.cost != null && r.v != null, sell = r.real != null && !r.unk, x; if (!hold && !sell) return;
      o.nr = o.nr.concat(r.nr); if (r.h0) o.h0.push(r.label); if ((hold && r.cb == null) || (sell && r.rb == null)) { o.miss.push(r.label); return; }
      x = { label: r.label, held: hold ? r.v * fx - r.cb : 0, sold: sell ? r.rb : 0, s: (hold ? (r.v - r.cost) * fx : 0) + (sell ? r.rs : 0), ar: hold && r.cost ? r.cb / r.cost : null, hold: hold, sell: sell }; x.a = x.held + x.sold; x.f = x.a - x.s;
      o.a += x.a; o.s += x.s; o.f += x.f; o.held += x.held; o.sold += x.sold; if (sell) o.any = true; o.rows.push(x);
    });
    o.rows.sort(function (a, b) { return Math.abs(b.a) - Math.abs(a.a) || (a.label < b.label ? -1 : 1); }); return o.rows.length || o.miss.length ? o : null;
  }
  // g = { c: [ชื่อกลุ่ม], g: { ชื่อย่อ: ลำดับกลุ่ม } } · fx = บาทต่อ 1 ดอลลาร์ · มีสองสกุลและรู้ค่าเงิน = รวมเป็นบาท ไม่รู้ = แยกสองก้อน
  function sum(rows, g, fx) {
    var mk = {}, miss = []; rows.forEach(function (r) { if (!r.cur || (r.q > 0 && r.v == null)) miss.push(r); else mk[r.cur] = 1; }); rows = rows.filter(function (r) { return miss.indexOf(r) < 0; });
    var mixed = !!(mk.TH && mk.US), one = function (rs, cur) {
      var p = { cur: cur, n: 0, v: 0, cost: 0, pl: null, plp: null, real: null, unk: [], div: 0, dv: 0, nodiv: [], nocost: [], rows: [], cats: [], fh: 0, fs: 0 }, held = 0, known = 0, ps = {}, cs = {}, add = function (o, k, v) { o['$' + k] = (o['$' + k] || 0) + v; };
      // ต้นทุนเป็นบาทใช้ค่าเงินวันที่ซื้อเมื่อรู้ครบทุกรายการเท่านั้น ไม่อย่างนั้นใช้ค่าเงินวันนี้ทั้งหมดและบอกไว้ (fh ที่ยังถือ fs ที่ขายแล้ว: 0 ไม่มีของต่างสกุล 1 รวมผลค่าเงินแล้ว 2 ยังไม่รวม)
      var mark = function (k, ok) { p[k] = p[k] === 2 || !ok ? 2 : 1; }; rs.forEach(function (r) { if (r.cur === cur || r.kind === 'cash') return; if (r.q > 0 && r.cost != null) mark('fh', r.cb != null); if (r.real != null) mark('fs', r.rb != null); });
      rs.forEach(function (r) {
        var k = r.cur === cur ? 1 : fx, v = (r.v || 0) * k; if (r.real != null) p.real = (p.real || 0) + (k !== 1 && p.fs === 1 ? r.rb : r.real * k); if (r.unk) p.unk.push(r.label); if (!(r.q > 0)) return;
        p.n++; p.v += v; add(ps, r.label, v); add(cs, r.own ? KINDS[r.kind] : (g && g.g && g.c[own(g.g, r.s)]) || 'ไม่มีข้อมูลกลุ่ม', v);
        if (r.kind !== 'cash') { if (r.cost != null) { known = 1; held += v; p.cost += r.cur !== cur && p.fh === 1 ? r.cb : r.cost * k; } else p.nocost.push(r.label); }
        if (!r.own) { if (r.dy == null) p.nodiv.push(r.label); else { p.div += v * r.dy / 100; p.dv++; } }
      });
      if (known) { p.pl = held - p.cost; if (p.cost > 0) p.plp = (held / p.cost - 1) * 100; } // ได้มาฟรี = ต้นทุน 0 มีกำไรแต่ไม่มี %
      var arr = function (o) { return Object.keys(o).map(function (k) { return { s: k.slice(1), v: o[k], w: p.v ? o[k] / p.v * 100 : 0 }; }).sort(function (a, b) { return b.v - a.v || (a.s < b.s ? -1 : 1); }); }; p.rows = arr(ps); p.cats = arr(cs); return p;
    };
    var of = function (m) { return one(rows.filter(function (r) { return r.cur === m; }), m); };
    return { mixed: mixed, miss: miss, ps: !rows.length ? [] : !mixed ? [of(mk.TH ? 'TH' : 'US')] : num(fx, 1e4) ? [one(rows, 'TH')] : [of('TH'), of('US')] };
  }

  // ค่าเงินล่าสุด (ดึงครั้งเดียว): cb เมื่อได้ผล · rate() = null ยังไม่รู้ | 0 ดึงไม่ได้ | บาทต่อดอลลาร์
  var FX = null, FS = null, FP = null, asked = 0, okFx = function (v) { return v > 10 && v < 100; };
  function fxs() { return FP || (FP = fetch('/api/hist/~USD').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { var v = j && j.c && j.c[j.c.length - 1]; if (!okFx(v)) throw 0; FX = v; FS = j; }).catch(function () { FX = FX || 0; FP = null; })); }
  function askFx(cb) { if (asked) return; asked = 1; fxs().then(cb); }
  // ค่าเงินตลาดของวันนั้น = ราคาปิดของสัปดาห์นั้น (แหล่งเดียวกับเครื่องมือ DCA) · null = ไม่มีข้อมูล
  function rateOn(day) { var i = FS && Math.floor((Date.parse(day) / 864e5 + 3) / 7) - FS.w0, n = FS && FS.c.length, v = FS && i >= 0 && i <= n ? FS.c[Math.min(i, n - 1)] : 0; return okFx(v) ? Math.round(v * 1e4) / 1e4 : null; }
  // เติมค่าเงินตลาดให้รายการที่ยังไม่มี (ผู้ใช้กดเอง) · cb(สถานะ, จำนวนที่เติม, จำนวนที่ไม่มีข้อมูล)
  function fill(ids, cb) { fxs().then(function () { if (!FS) return cb('nofx'); var d = P.load(), xs = [], no = 0; ids.forEach(function (id) { var t = own(d.t, id), v; if (!t || t.del || rateOf(d, id, t.d)) return; v = rateOn(t.d); if (v) xs.push(['r', id, { r: v, w: t.d }]); else no++; }); cb(P.put(xs), xs.length, no); }); }
  // มีดอลลาร์อยู่แล้ว = ขอค่าเงินพร้อมกับโหลดราคา ไม่ต้องรอสองรอบ
  function early(cb) { var h = P.load().h; if (Object.keys(h).some(function (k) { return !h[k].del && h[k].c === 'US'; })) askFx(cb); }
  // ── ข้อความและตัวเลขสรุป (ใช้ทั้ง /all/my และ /all/port) ──
  var cls = function (v) { return v > 0 ? 'up' : v < 0 ? 'dn' : ''; }, pc = function (v, k) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(k) + '%'; };
  var money = function (v, c, full) { var a = Math.abs(v), o = full || a < 1000 ? { minimumFractionDigits: full ? 2 : 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }; return (v < 0 ? '−' : '') + unit(c) + a.toLocaleString('en-US', o); };
  var some = function (a) { return a.slice(0, 5).map(esc).join(', ') + (a.length > 5 ? ' และอีก ' + (a.length - 5) + ' รายการ' : ''); };
  function tiles(p) {
    var c = p.cur, t = function (l, v, s) { return '<div><dt>' + l + '</dt><dd>' + v + (s ? '<small>' + s + '</small>' : '') + '</dd></div>'; }, g = function (v) { return '<span class="' + cls(v) + '">' + (v > 0 ? '+' : '') + money(v, c) + '</span>'; }, no = function (a) { return a.length ? '<br>ยังไม่รวม ' + some(a) : ''; };
    var nf = function (k) { return k === 2 ? '<br>ยังไม่รวมผลของค่าเงิน' : k === 1 ? '<br>รวมผลของค่าเงินแล้ว' : ''; };
    return '<dl class="mpt">' + t('มูลค่าตอนนี้', money(p.v, c)) + t(p.real == null ? 'กำไรขาดทุน' : 'กำไรขาดทุนที่ยังถือ', p.pl == null ? '—' : g(p.pl), p.pl == null ? 'ยังไม่ได้ใส่ต้นทุน' : (p.plp == null ? '' : pc(p.plp, 1) + ' ') + 'จากทุน ' + money(p.cost, c) + nf(p.fh) + no(p.nocost)) + (p.real == null ? '' : t('กำไรที่ขายแล้ว', g(p.real), (p.unk.length ? no(p.unk).slice(4) : 'หลังหักค่าธรรมเนียมที่ใส่') + nf(p.fs))) + t('ปันผลต่อปีโดยประมาณ', p.dv ? money(p.div, c) : '—', p.dv ? (p.v ? (p.div / p.v * 100).toFixed(1) + '% ของมูลค่าพอร์ต' : '') + no(p.nodiv) : 'ไม่มีข้อมูลปันผล') + '</dl>';
  }

  // กำไรส่วนที่เป็นดอลลาร์คิดเป็นบาท: สรุปหนึ่งบรรทัด รายตัวอยู่หลังปุ่ม · b = ผลของ baht()
  var SG = function (v) { v = Math.round(v); return '<span class="' + cls(v) + '">' + (v > 0 ? '+' : '') + money(v, 'TH') + '</span>'; };
  function fxBox(b) {
    var n = b.nr.length, li = function (x) { return '<li><b>' + esc(x.label) + '</b> <span>' + SG(x.a) + '</span><small>ตัวหุ้น ' + SG(x.s) + ' · ค่าเงิน ' + SG(Math.round(x.a) - Math.round(x.s)) + (x.ar ? ' · ต้นทุนเฉลี่ย ' + x.ar.toFixed(2) + ' บาทต่อดอลลาร์' : '') + (x.sell ? (x.hold ? ' · รวมที่ขายแล้ว ' + SG(x.sold) : ' · ขายหมดแล้ว') : '') + '</small></li>'; }, t = function (l, v, s) { return '<div><dt>' + l + '</dt><dd>' + v + '<small>' + s + '</small></dd></div>'; };
    return '<div class="pfx"><h3>กำไรส่วนที่เป็นดอลลาร์ คิดเป็นบาท</h3>' + (b.rows.length ? '<dl class="mpt">' + t('กำไรขาดทุนจริง', SG(b.a), b.any ? 'ยังถือ ' + SG(b.held) + ' ขายแล้ว ' + SG(b.sold) : 'เทียบกับเงินบาทที่จ่ายไป') + t('จากตัวหุ้น', SG(b.s), 'ราคาที่ขึ้นลงเป็นดอลลาร์') + t('จากค่าเงิน', SG(Math.round(b.a) - Math.round(b.s)), Math.round(b.f) === 0 ? 'ค่าเงินไม่มีผล' : b.f > 0 ? 'ดอลลาร์แพงขึ้นช่วยให้ได้บาทมากขึ้น' : 'ดอลลาร์ถูกลงทำให้ได้บาทน้อยลง') + '</dl>' : '') +
      (b.miss.length ? '<p class="pbig">' + (b.rows.length ? 'ยังไม่รวม ' : 'ยังคิดไม่ได้สำหรับ ') + some(b.miss) + ' เพราะไม่รู้ค่าเงินตอนซื้อขาย' + (b.h0.length ? ' ยอดตั้งต้นของ ' + some(b.h0) + ' ไม่มีวันที่ซื้อ ให้กด "แก้ยอดตั้งต้น" หรือ "แก้ราคา" ในตารางแล้วใส่ค่าเงินเฉลี่ยเอง' : '') + '</p>' : '') +
      (n ? '<p class="mrow"><button type="button" class="mbtn main" data-p="fill">เติมค่าเงินตลาดของวันซื้อขาย ' + n + ' ครั้ง</button></p><p>ใช้ค่าเงินปิดของสัปดาห์นั้น อาจไม่ตรงกับที่คุณแลกจริง แก้ทีละครั้งได้ในประวัติซื้อขาย</p>' : '') +
      (b.rows.length ? '<details class="mpn"><summary>ดูรายตัวและวิธีคิด</summary><ul class="pfl">' + b.rows.map(li).join('') + '</ul><p>จากตัวหุ้น คือกำไรเป็นดอลลาร์คูณค่าเงินวันนี้ จากค่าเงิน คือต้นทุนเป็นดอลลาร์คูณส่วนต่างของค่าเงินวันนี้กับวันที่ซื้อ ส่วนที่ขายแล้วใช้ค่าเงินวันที่ขาย ไม่รวมปันผล เพราะพอร์ตไม่ได้จดปันผลที่ได้รับ</p></details>' : '') + '</div>';
  }

  // ── แตกพาร์ที่ยังไม่ได้จด ──
  // แหล่ง: วันและอัตราแตกพาร์ใน /api/hist (HD[ชื่อย่อ] = ข้อมูล | 0 ไม่มี) · ไม่ปรับให้เอง ผู้ใช้กดเท่านั้น · ปรับ = เพิ่มรายการ "แตกพาร์" ลงวันแตกพาร์ จึงไม่แตะรายการตั้งแต่วันนั้น และต้นทุนรวมเท่าเดิม
  var HD = {}, HQ = [], HB = 0, HC = null, L = function (v) { return Math.abs(Math.log(v)); }, TOL = Math.log(1.35);
  function watch(rows, cb) { HC = cb; rows.forEach(function (r) { if (!r.own && r.px != null && r.q > 0 && HD[r.s] === undefined) { HD[r.s] = null; HQ.push(r.s); } }); for (var i = HB; i < 3; i++) pull(); }
  function pull() {
    var s = HQ.shift(), wait = 0; if (!s) return; HB++;
    fetch('/api/hist/' + encodeURIComponent(s)).then(function (r) { if (r.status === 429) { wait = 1; throw 0; } if (!r.ok) throw 0; return r.json(); }).then(function (j) { HD[s] = j && Array.isArray(j.c) && j.c.length ? j : 0; }).catch(function () { if (wait) HQ.push(s); else HD[s] = 0; })
      .then(function () { if (wait) return setTimeout(function () { HB--; pull(); }, 65e3); HB--; if (HQ.length) pull(); else if (!HB && HC) HC(); });
  }
  var weekAt = function (j, day) { var i = Math.floor((Date.parse(day) / 864e5 + 3) / 7) - j.w0; return i >= 0 && i <= j.c.length ? Math.min(i, j.c.length - 1) : -1; };
  // แตกพาร์ที่ต้องถามของหนึ่งรายการ (ทีละครั้ง เก่าสุดก่อน) · คืน null | { st, key, s, d, k: 1 หุ้นเดิมเป็นกี่หุ้น, r: รายการ, to: ยอดหลังปรับ, tg: ราคาที่รอหลังปรับ }
  //   st: ask ปรับได้ · tg ปรับเฉพาะราคาที่รอ · wait ราคาในเว็บยังเป็นราคาก่อนแตกพาร์ · mix รายการบางส่วนดูเหมือนปรับแล้ว · guess ไม่มีประกาศยืนยัน เห็นจากราคาเท่านั้น
  function split(d, r) {
    var j = HD[r.s]; if (!j || r.own || !(r.q > 0)) return null;
    var h = own(d.h, r.key), ts = trades(d, r.key), xs = ts.filter(function (t) { return t.k === 'x'; }), bs = ts.filter(function (t) { return t.k !== 'x'; }), open = r.cur === 'TH' ? 3 : 13.5, e = own(d.i, r.s), last = j.c[j.c.length - 1]; h = h && !h.del && h.q ? h : null; if (e && (e.del || !(e.lo || e.hi))) e = null;
    var S = (j.s || []).map(function (x) { return { d: x[0], k: x[1] / x[2], t: Date.parse(x[0]) + open * 36e5 }; }), near = function (a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) <= 30 * 864e5; }, skip = function (k, day) { var z = own(d.z, k + '|' + day); return z && !z.del && z.k === 'n'; };
    S.forEach(function (x) { x.rec = xs.some(function (t) { return near(t.d, x.d) && L(t.q / x.k) < .02; }); x.yes = h && h.u < x.t ? 1 : 0; x.no = h && h.u >= x.t ? 1 : 0; });
    // ตัวเลขที่จดก่อนวันแตกพาร์จริง = ยังไม่ปรับแน่นอน · จดย้อนหลัง = ดูว่าราคาที่ใส่ใกล้ราคาก่อนหรือหลังปรับ แยกไม่ได้ = ไม่นับ
    bs.forEach(function (t) {
      var a = S.filter(function (x) { return x.d > t.d; }), n = a.filter(function (x) { return x.t <= t.u; }).length, w = weekAt(j, t.d), base = w >= 0 && t.p > 0 && j.c[w], m = -1, best = TOL, i, f;
      if (base) for (i = 0; i <= n; i++) { f = a.slice(i).reduce(function (v, x) { return v * x.k; }, 1); if (L(t.p / base / f) < best) { best = L(t.p / base / f); m = i; } }
      a.forEach(function (x, i) { if (i >= n) x.yes++; else if (m >= 0 && L(x.k) > .18) { if (i >= m) x.yes++; else x.no++; } });
    });
    var i, x, q, tz, tg, f;
    for (i = 0; i < S.length; i++) {
      x = S[i]; f = { key: r.key, s: r.s, d: x.d, k: x.k, r: r }; tz = own(d.z, '~/' + r.s + '|' + x.d); if (tz && tz.del) tz = null;
      tg = e && (tz ? tz.k === 'o' && e.u <= tz.u : e.u < x.t) ? { lo: e.lo && +(e.lo / x.k).toPrecision(6), hi: e.hi && +(e.hi / x.k).toPrecision(6), was: e } : null;
      var old = L(x.k) > .4 && r.px && L(r.px / last / x.k) < L(r.px / last), no = x.rec || skip(r.key, x.d);
      q = calc(h, ts.filter(function (t) { return t.d < x.d; })).q;
      if (!no && x.yes && q > 0) { f.tg = tg; f.to = calc(h, ts.concat({ id: '', d: x.d, k: 'x', q: x.k }).sort(byDay)); f.st = old ? 'wait' : x.no ? 'mix' : 'ask'; return f; }
      if (tg && !old) { f.tg = tg; f.st = 'tg'; return f; }
    }
    return guess(r, j, h, bs, xs, S, near, skip, last);
  }
  // ไม่มีประกาศแตกพาร์ แต่ราคาบอกว่าน่าจะมี: ราคาที่ใส่ต่างจากราคาย้อนหลังเป็นจำนวนเท่าลงตัว หรือราคารายสัปดาห์กระโดดตั้งแต่สามเท่าลงตัว · ไม่รู้วันหรืออัตราจริง จึงให้จดเองเท่านั้น
  function guess(r, j, h, bs, xs, S, near, skip, last) {
    var whole = function (v, min) { var g = v >= 1 ? v : 1 / v, n = Math.round(g); return n >= min && n <= 100 && L(g / n) < .08 ? (v >= 1 ? n : 1 / n) : 0; }, hit = null, bad = 0, from = h ? weekAt(j, new Date(h.u).toISOString().slice(0, 10)) : -1, i, n, day, out = function (k, day) { return skip(r.key, day) ? null : { st: 'guess', key: r.key, s: r.s, d: day, k: k, r: r }; };
    bs.forEach(function (t) {
      var w = weekAt(j, t.d), v, k; if (w < 0) return; if (from < 0 || w < from) from = w; if (!(t.p > 0)) return;
      v = t.p / j.c[w]; if (L(v) < TOL) return; xs.forEach(function (x) { if (x.d > t.d) v /= x.q; }); if (L(v) < TOL) return; if (S.some(function (x) { return x.d > t.d; })) { bad = 1; return; }
      k = whole(v, 2); if (!k || (hit && hit.k !== k)) bad = 1; else hit = hit || { k: k, d: t.d };
    });
    if (hit && !bad && r.px && L(r.px / last) < TOL) return out(hit.k, hit.d);
    for (i = Math.max(from, 0) + 1; from >= 0 && i < j.c.length; i++) {
      n = L(j.c[i] / j.c[i - 1]) > 1 && Math.min(j.c[i], j.c[i - 1]) > .5 ? whole(j.c[i - 1] / j.c[i], 3) : 0; if (!n) continue; day = new Date(((j.w0 + i) * 7 - 3) * 864e5).toISOString().slice(0, 10);
      if (!xs.some(function (x) { return near(x.d, day); }) && !S.some(function (x) { return near(x.d, day); })) return out(n, day);
    }
    return null;
  }
  // กดปรับ · คืน 'ok' | 'over' ขายเกินหลังปรับ | สถานะของ put
  function adjust(f) {
    var d = P.load(), tid = id(), xs = [], e; if (f.st !== 'ask' && f.st !== 'tg') return 'ok';
    if (f.st === 'ask') { if (f.to.over && !f.r.over) return 'over'; xs.push(['t', tid, { h: f.key, d: f.d, k: 'x', q: f.k }], ['z', f.key + '|' + f.d, { k: 'a', x: tid }]); }
    if (f.tg) { e = own(d.i, f.s); xs.push(['i', f.s, { m: e.m, n: e.n, np: e.np, nd: e.nd, l: e.l, lo: f.tg.lo, hi: f.tg.hi }], ['z', '~/' + f.s + '|' + f.d, { k: 'a', lo: e.lo, hi: e.hi }]); }
    return bell(P.put(xs), f.tg && f.s);
  }
  function ignore(f) { var xs = []; if (f.st !== 'tg') xs.push(['z', f.key + '|' + f.d, { k: 'n' }]); if (f.tg && f.st !== 'mix') xs.push(['z', '~/' + f.s + '|' + f.d, { k: 'n' }]); return P.put(xs); }
  // ย้อนที่กดปรับหรือกดข้าม · ราคาที่รอกลับเป็นของเดิมเมื่อยังไม่ได้แก้เองหลังจากนั้น และไม่มีพอร์ตอื่นที่ปรับหุ้นเดียวกันอยู่
  function undo(key, day) {
    var d = P.load(), s = key.split('/')[1], k = key + '|' + day, z = own(d.z, k), tk = '~/' + s + '|' + day, tz = own(d.z, tk), e = own(d.i, s), xs = [], t, back = 0;
    if (z && z.k === 'a' && (t = own(d.t, z.x)) && !t.del) { if (calc(own(d.h, key), trades(d, key).filter(function (x) { return x.id !== z.x; })).over) return 'over'; xs.push(['t', z.x, null]); }
    if (z && !z.del) xs.push(['z', k, null]);
    if (tz && tz.k === 'n') xs.push(['z', tk, null]);
    if (tz && tz.k === 'a' && !Object.keys(d.z).some(function (o) { var y = d.z[o], u = y.k === 'a' && o !== k && o.charAt(0) !== '~' && o.slice(o.indexOf('/')) === k.slice(k.indexOf('/')) && own(d.t, y.x); return u && !u.del; }) && e && !e.del && e.u <= tz.u) { back = 1; xs.push(['i', s, { m: e.m, n: e.n, np: e.np, nd: e.nd, l: e.l, lo: tz.lo, hi: tz.hi }], ['z', tk, { k: 'o' }]); }
    return bell(P.put(xs), back && s);
  }
  // ราคาที่รอเปลี่ยน = บอกเซิร์ฟเวอร์ที่ส่งแจ้งเตือนของเครื่องนี้
  function bell(st, s) { if (st === 'ok' && s && window.GMPush) { var N = GMPush(GM, P); if (N.on(s)) N.check(function () {}); } return st; }
  var byApp = function (d, t) { return Object.keys(d.z).some(function (k) { return d.z[k].k === 'a' && d.z[k].x === t.id && k === t.h + '|' + t.d; }); };
  var ratio = function (k) { var n = function (v) { return String(+v.toFixed(4)); }; return k > 1 ? 'แตกพาร์ 1 หุ้นเป็น ' + n(k) + ' หุ้น' : 'รวมหุ้น ' + n(1 / k) + ' หุ้นเป็น 1 หุ้น'; };
  // ข้อความและปุ่มใต้หุ้นตัวนั้น · done = เพิ่งกดไป { a: a ปรับ | n ข้าม }
  function note(f, done) {
    var c = f.r.cur, a = ' data-k="' + esc(f.key) + '" data-d="' + f.d + '"', bt = function (p, t, go) { return '<button type="button"' + (go ? ' class="go"' : '') + ' data-p="' + p + '"' + a + '>' + t + '</button>'; }, nq = function (v) { return v.toLocaleString('en-US', { maximumFractionDigits: 4 }); }, m = function (v) { return money(v, c, 1); }, name = '<b>' + esc(f.s) + '</b> ', w = ' เมื่อ ' + thai(f.d), ps = '', bs = '', tl = [];
    if (done) return '<p>' + name + (done === 'a' ? 'ปรับตามการ' + ratio(f.k) + w + ' แล้ว' : 'ข้ามการ' + ratio(f.k) + w + ' แล้ว') + '</p><div class="mx">' + bt('spun', 'เลิกทำ') + '</div>';
    if (f.tg) { if (f.tg.lo) tl.push('ลงถึง ' + m(f.tg.was.lo) + ' เป็น ' + m(f.tg.lo)); if (f.tg.hi) tl.push('ขึ้นถึง ' + m(f.tg.was.hi) + ' เป็น ' + m(f.tg.hi)); }
    if (f.st === 'guess') { ps = '<p>' + name + 'อาจ' + (f.k > 1 ? 'แตกพาร์' : 'รวมหุ้น') + 'หลังจากที่คุณจด เพราะราคาต่างกันราว ' + nq(f.k > 1 ? f.k : 1 / f.k) + ' เท่า</p><p>เว็บยังไม่มีข้อมูลยืนยัน ตรวจจำนวนหุ้นในแอปโบรกเกอร์ก่อน ถ้าใช่ให้จดเองพร้อมวันที่จริง</p>'; bs = bt('spman', 'จดการแตกพาร์เอง') + bt('spno', 'ไม่ใช่'); }
    else if (f.st === 'tg') { ps = '<p>' + name + ratio(f.k) + w + ' แต่ราคาที่รอยังเป็นของเดิม</p><p>ปรับราคาที่รอ ' + tl.join(' และ') + '</p>'; bs = bt('sp', 'ปรับราคาที่รอ', 1) + bt('spno', 'ไม่ต้องปรับ'); }
    else {
      ps = '<p>' + name + ratio(f.k) + w + ' แต่พอร์ตยังไม่ได้ปรับ</p>';
      if (f.st === 'wait') ps += '<p>ราคาในเว็บยังเป็นราคาก่อน' + (f.k > 1 ? 'แตกพาร์' : 'รวมหุ้น') + ' ปุ่มปรับจะขึ้นเมื่อราคาใหม่เข้ามา</p>';
      else if (f.st === 'mix') { ps += '<p>รายการบางส่วนดูเหมือนใส่ตัวเลขหลังปรับแล้ว จึงปรับทั้งหมดให้ไม่ได้ ตรวจราคาและจำนวนในประวัติซื้อขาย</p>'; bs = bt('spno', 'ซ่อนข้อความนี้'); }
      else { ps += '<p>จำนวนจาก ' + nq(f.r.q) + ' เป็น ' + nq(f.to.q) + ' หุ้น' + (f.r.ac ? ' ต้นทุนต่อหุ้นจาก ' + m(f.r.ac) + ' เป็น ' + m(f.to.ac) + ' ต้นทุนรวมเท่าเดิม' : '') + (tl.length ? ' และราคาที่รอ ' + tl.join(' และ') : '') + (f.to.q % 1 > EPS && f.r.q % 1 < EPS ? ' ถ้าโบรกเกอร์จ่ายเศษหุ้นเป็นเงิน ให้จดขายเศษนั้นเพิ่ม' : '') + '</p>'; bs = bt('sp', 'ปรับตามนี้', 1) + bt('spno', 'ไม่ต้องปรับ'); }
    }
    return ps + (bs ? '<div class="mx">' + bs + '</div>' : '');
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

  // ช่องค่าเงิน · บาทต่อ 1 ดอลลาร์ ว่างได้ = ไม่รู้ · undefined ว่าง | null ผิด
  var fxIn = function (l, v) { return '<div class="g3 g1" data-fx>' + inp('r', l, v, 'inputmode="decimal" placeholder="เช่น 33.50"') + '</div>'; };
  function fxVal(w) { var v = val(w, 'r', 'ค่าเงิน'); if (v == null || okFx(v)) return v; w.f.elements.r.focus(); w.bad('ค่าเงินต้องอยู่ระหว่าง 10 ถึง 100 บาทต่อ 1 ดอลลาร์'); return null; }
  // เขียนค่าเงินเฉพาะเมื่อเปลี่ยน · w = วันที่ของค่าเงินตลาด
  function fxPut(d, k, v, w) { var o = own(d.r, k), had = o && !o.del; return v === undefined ? (had ? [['r', k, null]] : []) : had && o.r === v && (o.w || '') === (w || '') ? [] : [['r', k, { r: v, w: w || undefined }]]; }
  var same = function (a, b, ks) { return a && !a.del && ks.every(function (k) { return (a[k] || 0) === (b[k] || 0) && (a[k] == null) === (b[k] == null); }); };
  // ยอดที่ถืออยู่ตอนเริ่มจด · o = { mk, px, add: เพิ่มใหม่ (เลือกพอร์ตได้) }
  function opening(pid, s, o, cb) {
    var d = P.load(), e = own(d.h, pid + '/' + s) || {}, n = trades(d, pid + '/' + s).length, w = P.box(s + (n ? ' ยอดก่อนรายการซื้อขายแรก' : ' ที่ถืออยู่ตอนนี้'),
      '<p>' + (o.px ? 'ราคาปิดล่าสุด ' + unit(o.mk) + o.px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'ไม่มีข้อมูลราคาล่าสุด') + '</p>' + portPick(pid, o.add) +
      '<fieldset><div class="g3 g2">' + inp('q', 'จำนวนหุ้น', e.q) + inp('ac', 'ต้นทุนเฉลี่ยต่อหุ้น' + per(o.mk), e.ac) + '</div>' + (o.mk ? '' : '<div class="g3 g1"><label>สกุลเงิน' + pick('c', [['', 'ไม่ทราบ'], ['TH', 'บาท'], ['US', 'ดอลลาร์']], '') + '</label></div>') + '<p>ดูได้จากแอปโบรกเกอร์ของคุณ ถ้าไม่รู้ต้นทุนให้เว้นว่าง ระบบจะคิดมูลค่าให้แต่ไม่คิดกำไร</p>' + (o.mk === 'US' ? fxIn('ค่าเงินเฉลี่ยตอนซื้อ (บาทต่อ 1 ดอลลาร์)', rateOf(d, pid + '/' + s)) + '<p>ใส่แล้วจะแยกกำไรจากหุ้นกับกำไรจากค่าเงินให้ ไม่รู้ให้เว้นว่าง</p>' : '') + '</fieldset>' +
      (o.add ? '<p><button type="button" data-g="tr">บันทึกทีละครั้งที่ซื้อแทน</button></p>' : '') + foot());
    w.g.addEventListener('click', function (ev) { if (ev.target.getAttribute && ev.target.getAttribute('data-g') === 'tr') { var p = pidOf(w, pid); w.shut(); trade(p, s, { mk: o.mk, px: o.px, add: 1 }, cb); } });
    start(w, function () {
      var q = val(w, 'q', 'จำนวนหุ้น'), ac = val(w, 'ac', 'ต้นทุนเฉลี่ย', 1), k = pidOf(w, pid) + '/' + s, r = o.mk === 'US' ? fxVal(w) : undefined; if (q === null || ac === null || r === null) return;
      if (!q && !(n && ac === undefined)) { w.f.elements.q.focus(); return w.bad('ใส่จำนวนหุ้นก่อน'); }
      var dd = P.load(), had = own(dd.h, k); if (o.add && ((had && !had.del && had.q) || trades(dd, k).length)) return w.bad('มีหุ้นนี้ในพอร์ตที่เลือกแล้ว ใช้ปุ่ม "ซื้อ / ขาย" หรือ "แก้ยอดตั้งต้น" ในตารางแทน');
      var bad = calc({ q: q, ac: ac }, trades(dd, k)).over; if (bad) return w.bad('ยอดนี้น้อยกว่าที่ขายไปเมื่อ ' + thai(bad.d));
      // ยอดเดิมไม่เปลี่ยน = ไม่เขียนใหม่ เวลาแก้จึงยังบอกว่าใส่ยอดไว้เมื่อไร
      var e2 = { q: q, ac: ac, c: o.mk || w.f.elements.c.value }; w.done(P.put((same(had, e2, ['q', 'ac', 'c']) ? [] : [['h', k, e2]]).concat(o.mk === 'US' ? fxPut(dd, k, r) : [])), cb);
    });
    return w.g;
  }
  // ซื้อ ขาย แตกพาร์ · tid = แก้รายการเดิม · o = { mk, px, name, add }
  function trade(pid, s, o, cb, tid) {
    var us = o.mk === 'US', d = P.load(), e = tid ? d.t[tid] : o.x ? { k: 'x', d: '', q: o.x } : { k: 'b', d: today() }, r = function (k, t) { return '<label><input type="radio" name="k" value="' + k + '"' + (e.k === k ? ' checked' : '') + '><span>' + t + '</span></label>'; };
    var w = P.box((tid ? 'แก้รายการ ' : 'บันทึกซื้อขาย ') + (o.name || s), portPick(pid, o.add) + '<fieldset><div class="gc">' + r('b', 'ซื้อ') + r('s', 'ขาย') + r('x', 'แตกพาร์') + '</div></fieldset><fieldset><div class="g3 g2"><label>วันที่<input type="date" name="d" max="' + today() + '" value="' + e.d + '"></label>' + inp('q', '<i data-q></i>', e.q) + '</div><div class="g3 g2" data-pf>' + inp('p', 'ราคาต่อหน่วย' + per(o.mk), e.p) + inp('f', 'ค่าธรรมเนียมรวม' + per(o.mk), e.f) + '</div>' + (us ? fxIn('ค่าเงินวันนั้น (บาทต่อ 1 ดอลลาร์)', rateOf(d, tid, e.d)) + '<p data-rh></p><p><button type="button" data-g="fx">ใช้ค่าเงินตลาดของวันนั้น</button></p>' : '') + '<p data-h></p></fieldset>' + foot(tid ? 'ลบรายการนี้' : ''));
    var kind = function () { return w.f.querySelector('[name=k]:checked').value; }, draw = function () { var k = kind(); w.f.querySelector('[data-q]').textContent = k === 'x' ? '1 หุ้นเดิมกลายเป็นกี่หุ้น' : 'จำนวน'; w.f.querySelector('[data-pf]').hidden = k === 'x'; w.f.querySelector('[data-h]').textContent = k === 'b' ? 'ค่าธรรมเนียมจะรวมเข้าไปในต้นทุน' : k === 's' ? 'กำไรที่ขายแล้วคิดจากต้นทุนเฉลี่ยก่อนขาย' : 'เช่น แตกพาร์ 1 เป็น 10 ให้ใส่ 10 ถ้ารวมหุ้น 10 เป็น 1 ให้ใส่ 0.1 ต้นทุนรวมเท่าเดิม'; };
    w.f.addEventListener('change', draw); draw();
    // ค่าเงิน: รายการใหม่เติมค่าเงินตลาดให้เห็นในช่องก่อนบันทึก รายการเก่าไม่เติมเอง ต้องกดปุ่ม · mw = วันที่ของค่าเงินตลาดที่อยู่ในช่อง
    var ri = us && w.f.elements.r, or = tid && own(d.r, tid), mw = or && !or.del && or.w === e.d ? or.w : '', auto = !tid || !!mw;
    var hint = function () { if (ri) { w.f.querySelector('[data-rh]').textContent = mw ? 'ค่าเงินตลาด ปิดสัปดาห์ของวันที่ ' + thai(mw) + ' แก้เป็นที่คุณแลกจริงได้' : 'ใช้แยกกำไรจากหุ้นกับกำไรจากค่าเงิน ไม่รู้ให้เว้นว่าง'; var x = kind() === 'x'; w.f.querySelector('[data-fx]').hidden = w.f.querySelector('[data-rh]').hidden = x; w.f.querySelector('[data-g=fx]').parentNode.hidden = x || (mw && mw === w.f.elements.d.value); } };
    var market = function (ask) { var dt = w.f.elements.d.value; if (!/^\d{4}-\d\d-\d\d$/.test(dt)) return; fxs().then(function () { if (w.f.elements.d.value !== dt || (!ask && !auto)) return; var v = rateOn(dt), was = ri.value === ri.defaultValue; if (v) { ri.value = v; if (was && !ask) ri.defaultValue = ri.value; mw = dt; auto = true; } else { if (mw) { ri.value = ''; mw = ''; } if (ask) w.bad('ไม่มีข้อมูลค่าเงินของวันนั้นตอนนี้ ใส่เองได้'); } hint(); }); };
    if (ri) { hint(); if (!tid) market(); w.f.addEventListener('change', function (ev) { hint(); if (ev.target.name === 'd' && auto) market(); }); ri.addEventListener('input', function () { auto = false; mw = ''; hint(); }); w.g.addEventListener('click', function (ev) { if (ev.target.getAttribute && ev.target.getAttribute('data-g') === 'fx') { w.bad(''); market(1); } }); }
    w.g.addEventListener('click', function (ev) { if (ev.target.getAttribute && ev.target.getAttribute('data-g') === 'del' && window.confirm('ลบรายการนี้ใช่ไหม ยอดของ ' + (o.name || s) + ' จะคิดใหม่')) { var t = trades(P.load(), pid + '/' + s).filter(function (x) { return x.id !== tid; }), b = calc(own(P.load().h, pid + '/' + s), t).over; if (b) return w.bad('ลบไม่ได้ เพราะจำนวนจะไม่พอกับที่ขายเมื่อ ' + thai(b.d)); w.done(P.put([['t', tid, null]]), cb); } });
    start(w, function () {
      var k = kind(), dt = w.f.elements.d.value, q = val(w, 'q', k === 'x' ? 'จำนวนหุ้นใหม่' : 'จำนวน'), p = k === 'x' ? 0 : val(w, 'p', 'ราคาต่อหน่วย', 1), f = k === 'x' ? 0 : val(w, 'f', 'ค่าธรรมเนียม', 1), fr = us && k !== 'x' ? fxVal(w) : undefined; if (q === null || p === null || f === null || fr === null) return;
      if (!/^\d{4}-\d\d-\d\d$/.test(dt) || dt > today()) { w.f.elements.d.focus(); return w.bad('เลือกวันที่ซึ่งไม่เกินวันนี้'); }
      if (!q) { w.f.elements.q.focus(); return w.bad('ใส่จำนวนก่อน'); } if (p === undefined) { w.f.elements.p.focus(); return w.bad('ใส่ราคาก่อน ถ้าได้มาฟรีให้ใส่ 0'); }
      var key = pidOf(w, pid) + '/' + s, dd = P.load(), h = own(dd.h, key), ts = trades(dd, key).filter(function (x) { return x.id !== tid; }); if (mw && mw !== dt) fr = undefined; var nw = { id: tid || '~', h: key, d: dt, k: k, q: q, p: p, f: f || 0 }; ts.push(nw);
      ts.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : ORD[a.k] - ORD[b.k]; }); var c = calc(h && !h.del ? h : null, ts); if (c.over) return w.bad('ขายเกินจำนวนที่มีในวันที่ ' + thai(c.over.d) + (c.over === nw ? '' : ' หลังแก้รายการนี้'));
      if (k === 'x' && ts.length === 1 && !(h && h.q)) return w.bad('ยังไม่มีหุ้นให้แตกพาร์ ใส่จำนวนที่ถืออยู่ก่อน');
      var nid = tid || id(), t2 = { h: key, d: dt, k: k, q: q, p: p, f: f }, ot = tid && own(dd.t, tid); w.done(P.put((same(ot, t2, ['h', 'd', 'k', 'q', 'p', 'f']) ? [] : [['t', nid, t2]]).concat(us ? fxPut(dd, nid, fr, mw === dt ? mw : '') : [])), cb);
    });
    return w.g;
  }
  // สินทรัพย์ที่ใส่ราคาเอง · aid = '~รหัส' ของเดิม
  function asset(pid, aid, cb) {
    var d = P.load(), key = pid + '/' + aid, e = aid ? d.h[key] : { k: 'fund', c: 'TH' }, n = aid ? trades(d, key).length : 0, w = P.box(aid ? 'แก้ ' + e.n : 'เพิ่มสินทรัพย์อื่น', portPick(pid, !aid) +
      '<fieldset><div class="g3 g2"><label>ประเภท' + pick('k', Object.keys(KINDS).map(function (k) { return [k, KINDS[k]]; }), e.k) + '</label><label>สกุลเงิน' + pick('c', [['TH', 'บาท'], ['US', 'ดอลลาร์']], e.c) + '</label></div>' + '<div class="g3 g1">' + inp('n', 'ชื่อ', e.n, 'maxlength="40" placeholder="เช่น ชื่อกองทุน หรือทองคำแท่ง"') + '</div><div class="g3">' + inp('q', '<i data-q></i>', e.q) + '<label data-x>ต้นทุนต่อหน่วย' + '<input type="text" inputmode="decimal" name="ac" autocomplete="off" value="' + (e.ac == null ? '' : e.ac) + '"></label><label data-x>ราคาตอนนี้ต่อหน่วย<input type="text" inputmode="decimal" name="px" autocomplete="off" value="' + (e.px || '') + '"></label></div>' + fxIn('ค่าเงินเฉลี่ยตอนซื้อ (บาทต่อ 1 ดอลลาร์)', aid ? rateOf(d, key) : null) + '<p data-h></p></fieldset>' + foot());
    var draw = function () { var c = w.f.elements.k.value === 'cash'; w.f.querySelector('[data-fx]').hidden = c || w.f.elements.c.value !== 'US'; w.f.elements.n.placeholder = c ? 'เช่น เงินฝากออมทรัพย์' : 'เช่น ชื่อกองทุน หรือทองคำแท่ง'; w.f.querySelector('[data-q]').textContent = c ? 'จำนวนเงิน' : n ? 'จำนวนก่อนรายการแรก' : 'จำนวนหน่วย'; [].forEach.call(w.f.querySelectorAll('[data-x]'), function (x) { x.hidden = c; }); w.f.querySelector('[data-h]').textContent = c ? 'เงินสดนับในมูลค่าพอร์ต แต่ไม่นับในกำไรขาดทุน' : 'ราคาตอนนี้ต้องเข้ามาแก้เอง เว็บจะบอกวันที่แก้ล่าสุดไว้ให้'; };
    w.f.addEventListener('change', draw); draw();
    start(w, function () {
      var el = w.f.elements, k = el.k.value, c = k === 'cash', nm = P.txt(el.n.value, 40) || (c ? 'เงินสด' : ''), q = val(w, 'q', c ? 'จำนวนเงิน' : 'จำนวนหน่วย'), ac = c ? undefined : val(w, 'ac', 'ต้นทุนต่อหน่วย', 1), px = c ? undefined : val(w, 'px', 'ราคาตอนนี้'), r = c || el.c.value !== 'US' ? undefined : fxVal(w); if (q === null || ac === null || px === null || r === null) return;
      if (!nm) { el.n.focus(); return w.bad('ใส่ชื่อก่อน'); } if (!q && !n) { el.q.focus(); return w.bad(c ? 'ใส่จำนวนเงินก่อน' : 'ใส่จำนวนหน่วยก่อน'); } if (!c && !px) { el.px.focus(); return w.bad('ใส่ราคาตอนนี้ก่อน จึงจะคิดมูลค่าได้'); }
      if (c && n) return w.bad('รายการนี้มีประวัติซื้อขาย เปลี่ยนเป็นเงินสดไม่ได้'); var b = calc({ q: q, ac: ac }, aid ? trades(P.load(), key) : []).over; if (b) return w.bad('ยอดนี้น้อยกว่าที่ขายไปเมื่อ ' + thai(b.d));
      var k2 = aid ? key : pidOf(w, pid) + '/~' + id(); w.done(P.put([['h', k2, { n: nm, k: k, c: el.c.value, q: q, ac: ac, px: px, pd: px ? (px === e.px && e.pd) || today() : undefined }]].concat(fxPut(P.load(), k2, r))), cb);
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
  var remove = function (key) { var d = P.load(), xs = [['h', key, null], ['r', key, null]]; trades(d, key).forEach(function (t) { xs.push(['t', t.id, null]); }); Object.keys(d.z).forEach(function (k) { if (k.split('|')[0] === key) xs.push(['z', k, null]); }); return P.put(xs); };
  return { KINDS: KINDS, ports: ports, trades: trades, calc: calc, holds: holds, sum: sum, baht: baht, fxBox: fxBox, rateOn: rateOn, fill: fill, watch: watch, split: split, adjust: adjust, ignore: ignore, undo: undo, note: note, ratio: ratio, byApp: byApp, opening: opening, trade: trade, asset: asset, portEdit: portEdit, remove: remove, today: today, askFx: askFx, early: early, rate: function () { return FX; }, tiles: tiles, money: money, pc: pc, cls: cls, some: some };
};
