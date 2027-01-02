'use strict';
/**
 * screen-data.js — ข้อมูลและกติกาของหน้าคัดกรองหุ้น (/all/screen) และหน้าเทียบหุ้น (/all/compare)
 *
 * ไฟล์ /data/screen.json: แถวละหนึ่งหุ้น ตัวเลขปัดเท่าที่แสดงบนหน้า ตัวกรองจึงตรงกับเลขที่ผู้อ่านเห็นเสมอ
 * ไม่มีค่า = null เสมอ ห้ามแทนด้วยศูนย์ · เหตุผลที่ไม่มีค่าอยู่ใน x: L ขาดทุน · O กำไรในรายงานไม่ตรงกับงบล่าสุด · D กำลังถูกซื้อกิจการ · T ทุนต่ำมาก (ค่า ROE ยังแสดง)
 * ★ readScreen, runScreen, screenQuery และ readCompare ฝังลงหน้าเว็บด้วย String(fn) ต้องเป็น ES5 และไม่มีตัวแปรนอกฟังก์ชัน
 */
const SP = require('./site-pages.js');
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const at = (v, d) => (num(v) == null ? null : Math.round(v * 10 ** d) / 10 ** d);

const price = (v) => at(v, v < 1 ? 3 : 2);   // หุ้นต่ำกว่า 1 บาทต้องเห็นเศษสตางค์

// ลำดับช่องในแถว
const COL = ['s', 'n', 'mk', 'px', 'fv', 'mos', 'pe', 'yield', 'roe', 'cap', 'g', 't', 'x', 'd'];

/** reports = ผลของ build.js · o = { cats:[{slug,label}], themes:[{slug,label,category}], retired, catOf(sym) } */
function screenData(reports, o) {
  const ci = new Map(o.cats.map((c, i) => [c.slug, i])), ti = new Map(o.themes.map((t, i) => [t.slug, i]));
  const mkOf = (r) => ((r.metrics || {}).market === 'TH' ? 'TH' : 'US'), d = {};
  for (const r of reports) if (r.priceDate && r.priceDate > (d[mkOf(r)] || '')) d[mkOf(r)] = r.priceDate;
  const rows = reports.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : 1)).map((r) => {
    const m = r.metrics || {}, q = r.quote || {}, v = r.val || {}, mk = mkOf(r), pe = SP.peerVal(r, 'pe');
    const loss = pe == null && (num(v.eps) <= 0 && num(v.eps) != null || num(m.pe) != null && m.pe <= 0);
    const x = (loss ? 'L' : pe == null && r.peOff ? 'O' : '') + (r.deal ? 'D' : '') + (r.roeThin ? 'T' : '');
    return [r.symbol, SP.plainName(r), mk === 'TH' ? 0 : 1, price(q.price), r.deal ? null : price(q.fairValue), r.deal ? null : at(m.mos, 1), at(pe, 2), at(m.dividendYield, 2), at(SP.peerVal(r, 'roe'), 1),
      v.shares > 0 && v.px > 0 ? Math.round(v.shares * v.px / 1e6) : null, ci.has(o.catOf(r.symbol)) ? ci.get(o.catOf(r.symbol)) : -1, (r.tags || []).filter((t) => ti.has(t)).map((t) => ti.get(t)), x, r.priceDate === d[mk] ? 0 : r.priceDate || null];
  });
  return { d, g: o.cats.map((c) => c.slug), t: o.themes.map((t) => t.slug), r: o.retired || {}, rows };
}

/** ที่อยู่หน้า → ตัวกรอง · bad = มีค่าที่อ่านไม่ได้จึงข้ามไป (หน้าเว็บบอกผู้อ่าน) */
function readScreen(search, D) {
  var p = new URLSearchParams(search || ''), f = { mk: '', g: -1, t: -1, r: {}, deal: p.get('deal') === '1', sort: '', n: 50, bad: false }, v, m, lo, hi;
  v = p.get('market'); if (v === 'TH' || v === 'US') f.mk = v; else if (v) f.bad = true;
  v = p.get('tag'); if (v) { if (Object.prototype.hasOwnProperty.call(D.r, v)) v = D.r[v]; f.t = D.t.indexOf(v); if (f.t < 0) f.bad = true; }
  v = p.get('group'); if (v && f.t < 0) { f.g = D.g.indexOf(v); if (f.g < 0) f.bad = true; }
  ['mos', 'pe', 'yield', 'roe', 'cap'].forEach(function (k) {
    v = p.get(k); if (!v) return;
    m = /^(-?\d{1,9}(?:\.\d{1,4})?)?\.\.(-?\d{1,9}(?:\.\d{1,4})?)?$/.exec(v);
    if (!m || (m[1] == null && m[2] == null) || (k === 'cap' && !f.mk)) { f.bad = true; return; }
    lo = m[1] == null ? null : +m[1]; hi = m[2] == null ? null : +m[2];
    f.r[k] = [lo, hi];
  });
  v = p.get('sort') || ''; m = /^(-?)(mos|pe|yield|roe|cap)$/.exec(v);
  if (m && (m[2] !== 'cap' || f.mk)) f.sort = v; else if (v) f.bad = true;
  v = p.get('n'); if (/^[1-9]\d{1,3}$/.test(v || '')) f.n = Math.min(2000, Math.ceil(v / 50) * 50);
  return f;
}

/** ตัวกรอง → ที่อยู่หน้า (คงพารามิเตอร์อื่นไว้) */
function screenQuery(search, f, D) {
  var p = new URLSearchParams(search || ''), set = function (k, v) { if (v) p.set(k, v); else p['delete'](k); };
  set('market', f.mk); set('tag', f.t >= 0 ? D.t[f.t] : ''); set('group', f.t < 0 && f.g >= 0 ? D.g[f.g] : '');
  ['mos', 'pe', 'yield', 'roe', 'cap'].forEach(function (k) { var r = f.r[k]; set(k, r ? (r[0] == null ? '' : r[0]) + '..' + (r[1] == null ? '' : r[1]) : ''); });
  set('deal', f.deal ? '1' : ''); set('sort', f.sort); set('n', f.n > 50 ? String(f.n) : '');
  var s = p.toString(); return s ? '?' + s : '';
}

/** rows + ตัวกรอง → { hit แถวที่ตรง, pool จำนวนที่นำมากรอง, deals จำนวนที่เว้นไว้เพราะมีดีล, miss จำนวนที่ไม่มีค่าของแต่ละตัวกรอง } */
function runScreen(rows, f) {
  var at = { mos: 5, pe: 6, yield: 7, roe: 8, cap: 9 }, keys = Object.keys(f.r), out = { hit: [], pool: 0, deals: 0, miss: {} }, desc = f.sort.charAt(0) === '-', col = at[f.sort.replace('-', '')];
  keys.forEach(function (k) { out.miss[k] = 0; });
  rows.forEach(function (r) {
    if (f.mk && r[2] !== (f.mk === 'TH' ? 0 : 1)) return;
    if (f.t >= 0 ? r[11].indexOf(f.t) < 0 : f.g >= 0 && r[10] !== f.g) return;
    if (!f.deal && r[12].indexOf('D') >= 0) { out.deals++; return; }
    out.pool++;
    var ok = true;
    keys.forEach(function (k) {
      var v = r[at[k]], a = f.r[k];
      if (v === null) { out.miss[k]++; ok = false; } else if ((a[0] !== null && v < a[0]) || (a[1] !== null && v > a[1])) ok = false;
    });
    if (ok) out.hit.push(r);
  });
  if (col) out.hit.sort(function (a, b) {
    var x = a[col], y = b[col];
    if (x === null || y === null) { if (x !== y) return x === null ? 1 : -1; } else if (x !== y) return desc ? y - x : x - y;
    return a[0] < b[0] ? -1 : 1;
  });
  return out;
}

// ── หน้าเทียบหุ้น (/all/compare) ── /data/compare.json = { ชื่อย่อ: แถวตาม CMP_COL } ใช้คู่กับ screen.json
const CMP_COL = ['basis', 'pbv', 'rev', 'ni', 'from', 'to', 'de', 'nd', 'fyEnd', 'cur'];
/** โตเฉลี่ยต่อปีจากงบปีที่มี (สูงสุด 5 ปี อย่างน้อย 4 ปีติดกัน) · กำไรที่เริ่มหรือจบด้วยขาดทุนคิดเป็น % ไม่ได้ จึงคืนรหัส: a กลายเป็นขาดทุน · b พ้นขาดทุน · c ขาดทุนทั้งต้นและปลาย */
function growth(fin) {
  const fy = ((fin && fin.fy) || []).slice(0, 5), n = fy.length - 1, none = { rev: null, ni: null, from: null, to: fy[0] ? fy[0].end : null };
  if (n < 3) return none;
  for (let i = 0; i < n; i++) { const d = (Date.parse(fy[i].end) - Date.parse(fy[i + 1].end)) / 864e5; if (!(d > 330 && d < 400)) return none; }
  const last = fy[0], old = fy[n], rate = (a, b) => at((Math.pow(a / b, 1 / n) - 1) * 100, 1), L = num(last.ni), O = num(old.ni);
  return { rev: last.rev > 0 && old.rev > 0 ? rate(last.rev, old.rev) : null, ni: L == null || O == null ? null : L > 0 && O > 0 ? rate(L, O) : L <= 0 && O <= 0 ? 'c' : L <= 0 ? 'a' : 'b', from: old.end, to: last.end };
}
function compareData(reports, fin) {
  return Object.fromEntries(reports.map((r) => {
    const v = r.val || {}, g = growth(fin[r.symbol]), bv = num(v.bvps), q = (r.quote || {}).price;
    const fx = v.reportCurrency && v.reportCurrency !== v.currency ? num(v.fx) : 1;   // งบคนละสกุลแต่ไม่มีอัตราแลก = แปลงไม่ได้
    return [r.symbol, [num(v.eps) == null ? '' : v.epsBasis || '', bv == null ? null : bv <= 0 ? 'neg' : q > 0 ? at(q / bv, 2) : null, g.rev, g.ni, g.from, g.to, num(v.de) == null ? null : v.de < 0 ? 'neg' : at(v.de, 2),
      num(v.netDebt) == null || !fx ? null : Math.round(v.netDebt * fx / 1e6), g.to, v.reportCurrency && v.reportCurrency !== v.currency ? v.reportCurrency : '']];
  }));
}

/** ?s=PTT,AOT → { ok ชื่อที่มีรายงาน ไม่เกิน 4, no ชื่อที่ไม่พบ, more จำนวนที่เกิน } */
function readCompare(search, has) {
  var out = { ok: [], no: [], more: 0 }, seen = {};
  (new URLSearchParams(search || '').get('s') || '').split(',').slice(0, 30).forEach(function (x) {
    var s = x.trim().toUpperCase().slice(0, 12); if (!s) return;
    if (!has(s)) s = s.replace(/\.BK$/, '').replace(/[.\s\/]/g, '-');
    if (seen['$' + s]) return; seen['$' + s] = 1;
    if (!has(s)) out.no.push(s); else if (out.ok.length < 4) out.ok.push(s); else out.more++;
  });
  return out;
}

module.exports = { CMP_COL, growth, compareData, readCompare, COL, screenData, readScreen, screenQuery, runScreen };
