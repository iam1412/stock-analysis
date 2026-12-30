/* engine.js — สูตรคำนวณของหน้า /tools/* · pure ทั้งไฟล์ ไม่แตะ DOM/เน็ตเวิร์ก → test/tools-test.js รันตรง ๆ
 * แกนเวลา = เลขสัปดาห์ (จันทร์ถึงอาทิตย์) นับจาก 29 ธ.ค. 1969 ทุกสินทรัพย์จึงเทียบกันได้แม้วันหยุดต่างกัน
 * series = { id, cur, w0, c:[ราคาปิดรายสัปดาห์], d:[[สัปดาห์, ปันผลต่อหน่วย]] } */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.GT = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DAY = 86400000, YEAR_W = 365.25 / 7;
  function weekOfDate(iso) { return Math.floor((Date.parse(iso + 'T00:00:00Z') / DAY + 3) / 7); }
  function dateOfWeek(w) { return new Date((w * 7 - 3) * DAY); }
  // วันศุกร์ของสัปดาห์ = วันที่ของราคาปิด ใช้แบ่งปีและแสดงผล
  // สัปดาห์ที่ยังไม่จบใช้วันนี้ ไม่งั้นสัปดาห์คร่อมปีจะขึ้นเป็นปีหน้า
  function closeDate(w) { return new Date(Math.min((w * 7 + 1) * DAY, Date.now())); }
  function isoOf(d) { return d.toISOString().slice(0, 10); }
  function end(s) { return s.w0 + s.c.length - 1; }
  function px(s, w) { var i = w - s.w0; return i < 0 || i >= s.c.length ? NaN : s.c[i]; }

  // ค่าเงินรายสัปดาห์มีแท่งเพี้ยนแท่งเดียว (เช่น 32.3 คั่นกลาง 34.6 กับ 34.8) → ค่ากลาง 3 แท่ง
  function smoothFx(s) {
    var c = s.c.slice();
    for (var i = 1; i < s.c.length - 1; i++) { var a = s.c[i - 1], b = s.c[i], d = s.c[i + 1]; c[i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), d)); }
    return { id: s.id, cur: s.cur, w0: s.w0, c: c, d: [] };
  }
  // แปลงสกุลด้วยค่าเงินของสัปดาห์นั้น ๆ (ไม่ใช่ค่าเงินวันนี้) · fx = บาทต่อ 1 ดอลลาร์
  function convert(s, cur, fx) {
    if (s.cur === cur) return s;
    var toThb = s.cur === 'USD' && cur === 'THB', toUsd = s.cur === 'THB' && cur === 'USD';
    if (!toThb && !toUsd) throw new Error('แปลงสกุล ' + s.cur + ' ไม่ได้');
    var a = Math.max(s.w0, fx.w0), b = Math.min(end(s), end(fx)), c = [], k = function (w) { return toThb ? px(fx, w) : 1 / px(fx, w); };
    for (var w = a; w <= b; w++) c.push(px(s, w) * k(w));
    return { id: s.id, cur: cur, w0: a, c: c, d: s.d.filter(function (x) { return x[0] >= a && x[0] <= b; }).map(function (x) { return [x[0], x[1] * k(x[0])]; }) };
  }
  // เงินฝากสมมติ: ดอกเบี้ยคงที่ต่อปี หักภาษีแล้วทบต้น
  function deposit(id, cur, ratePct, taxPct, a, b) {
    var g = Math.pow(1 + ratePct / 100 * (1 - (taxPct || 0) / 100), 1 / YEAR_W), c = [], v = 100;
    for (var w = a; w <= b; w++) { c.push(v); v *= g; }
    return { id: id, cur: cur, w0: a, c: c, d: [] };
  }
  // ดัชนีผลตอบแทนรวม: ปันผลหลังภาษีซื้อเพิ่มที่ราคาปิดสัปดาห์ที่ขึ้นเครื่องหมาย
  function totalReturn(s, a, b, o) {
    o = o || {}; var keep = 1 - (o.divTax || 0) / 100, by = divMap(s), u = 1, out = [];
    for (var w = a; w <= b; w++) {
      if (o.div !== 'none' && w > a && by[w]) u *= 1 + by[w] * keep / px(s, w);
      out.push(u * px(s, w));
    }
    return out;
  }
  function divMap(s) { var m = {}; s.d.forEach(function (x) { m[x[0]] = (m[x[0]] || 0) + x[1]; }); return m; }

  // กำหนดการลงทุน → [{w, amt}] · freq: week | 2week | month | quarter | year · day = วันที่ของเดือน
  function schedule(o) {
    var out = [], a = o.from, b = o.to, n = 0, w;
    var stepped = function (k) { return o.amount * Math.pow(1 + (o.step || 0) / 100, k); };
    if (o.freq === 'week' || o.freq === '2week') {
      for (w = a; w <= b; w += o.freq === 'week' ? 1 : 2) out.push({ w: w, amt: stepped(Math.floor((w - a) / YEAR_W + 1e-9)) });
    } else {
      var gap = o.freq === 'year' ? 12 : o.freq === 'quarter' ? 3 : 1, d0 = o.start ? new Date(o.start + 'T00:00:00Z') : closeDate(a), y = d0.getUTCFullYear(), m = d0.getUTCMonth(), day = o.day || 1;
      for (; ; n++) {
        var t = Date.UTC(y, m + n * gap, Math.min(day, new Date(Date.UTC(y, m + n * gap + 1, 0)).getUTCDate()));
        w = Math.floor((t / DAY + 3) / 7);
        if (w > b || t > Date.now() || (o.stop && t > Date.parse(o.stop + 'T00:00:00Z'))) break;
        if (w >= a) out.push({ w: w, amt: stepped(Math.floor(n * gap / 12)) });
      }
    }
    if (o.initial > 0) { if (out.length && out[0].w === a) out[0].amt += o.initial; else out.unshift({ w: a, amt: o.initial }); }
    return out;
  }

  // อัตราผลตอบแทนต่อปีของกระแสเงินสดหลายงวด (XIRR) · flows = [[สัปดาห์, เงิน]] เงินออกกระเป๋าเป็นลบ
  function xirr(flows) {
    var pos = 0, neg = 0, w0 = Infinity, w1 = -Infinity;
    flows.forEach(function (f) { if (f[1] > 0) pos++; if (f[1] < 0) neg++; w0 = Math.min(w0, f[0]); w1 = Math.max(w1, f[0]); });
    if (!pos || !neg || w1 - w0 < 4) return NaN;
    var npv = function (r) { var s = 0; for (var i = 0; i < flows.length; i++) s += flows[i][1] * Math.pow(1 + r, -(flows[i][0] - w0) / YEAR_W); return s; };
    var lo = -0.9999, hi = 1, i = 0;
    while (npv(hi) > 0 && i++ < 40) hi = hi * 2 + 1;
    if (npv(lo) < 0 || npv(hi) > 0) return NaN;
    for (i = 0; i < 100; i++) { var mid = (lo + hi) / 2; if (npv(mid) > 0) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function drawdown(v) { // คืน { max, peak, low, back } เป็นตำแหน่งใน array · back = -1 ยังไม่กลับ
    var pk = 0, r = { max: 0, peak: 0, low: 0, back: 0 };
    for (var i = 1; i < v.length; i++) { if (v[i] > v[pk]) pk = i; var d = v[i] / v[pk] - 1; if (d < r.max) r = { max: d, peak: pk, low: i, back: -1 }; }
    if (r.max < 0) for (i = r.low; i < v.length; i++) if (v[i] >= v[r.peak]) { r.back = i; break; }
    return r;
  }

  /* จำลองลงทุนตามแผน · o = { from, to, plan:[{w,amt}], div:'reinvest'|'cash'|'none', divTax%, fee%, strategy, dipPct, dipX, vaGrow }
   * regular = ซื้อเท่ากันทุกงวด · dip = งวดที่ราคาต่ำกว่าจุดสูงสุด 52 สัปดาห์เกิน dipPct ซื้อ dipX เท่า
   * va = เติมให้มูลค่าพอร์ตโตตามเส้นเป้าหมาย (ซื้ออย่างเดียว ไม่ขาย งวดละไม่เกิน 3 เท่า) */
  function simulate(s, o) {
    var by = {}, divs = divMap(s), keep = 1 - (o.divTax || 0) / 100, fee = (o.fee || 0) / 100;
    o.plan.forEach(function (p) { by[p.w] = (by[p.w] || 0) + p.amt; });
    var units = 0, cash = 0, put = 0, paid = 0, bought = 0, value = [], invested = [], flows = [], buys = [], target = 0, dvs = 0, worst = 0, worstW = 0, under = 0;
    for (var w = o.from; w <= o.to; w++) {
      var p = px(s, w), dv = divs[w];
      if (dv && units > 0 && o.div !== 'none') {
        var net = units * dv * keep; dvs += net;
        if (o.div === 'reinvest') units += net / p; else { cash += net; flows.push([w, net]); }
      }
      var amt = by[w] || 0;
      if (amt > 0) {
        if (o.strategy === 'dip') { var hi = 0; for (var k = Math.max(s.w0, w - 52); k <= w; k++) hi = Math.max(hi, px(s, k)); if (p <= hi * (1 - (o.dipPct || 20) / 100)) amt *= o.dipX || 2; }
        else if (o.strategy === 'va') { target = target * (buys.length ? Math.pow(1 + (o.vaGrow || 0) / 100, (w - buys[buys.length - 1].w) / YEAR_W) : 1) + amt; amt = Math.min(Math.max(0, target - units * p), amt * 3); }
        if (amt > 0) { units += amt * (1 - fee) / p; bought += amt * (1 - fee); paid += amt * fee; put += amt; flows.push([w, -amt]); }
        buys.push({ w: w, amt: amt, px: p, units: units });
      }
      var v = units * p + cash; value.push(v); invested.push(put);
      if (put > 0) { var g = v / put - 1; if (g < worst) { worst = g; worstW = w; } if (g < 0) under++; }
    }
    var last = units * px(s, o.to);
    var buyUnits = buys.reduce(function (t, b, i) { return t + (b.amt > 0 ? b.amt * (1 - fee) / b.px : 0); }, 0);
    return { from: o.from, to: o.to, value: value, invested: invested, buys: buys, units: units, put: put, end: last + cash, cash: cash, dividends: dvs, fees: paid,
      profit: last + cash - put, gain: put ? (last + cash) / put - 1 : NaN, xirr: xirr(flows.concat([[o.to, last]])), avgCost: buyUnits ? put / buyUnits : NaN,
      lastPx: px(s, o.to), worst: worst, worstW: worstW, underPct: value.length ? under / value.length : 0 };
  }
  // ก้อนเดียวต้นงวดด้วยเงินรวมเท่ากัน
  function lump(s, o, total) { return simulate(s, Object.assign({}, o, { strategy: 'regular', plan: [{ w: o.from, amt: total }] })); }

  // ลองเริ่มทุกจุดในอดีตด้วยแผนเดิม ระยะเท่าเดิม → เห็นว่าผลขึ้นกับจังหวะเริ่มแค่ไหน
  function rolling(s, o, mk, stepW) {
    var len = o.to - o.from, out = [], last = end(s) - len;
    for (var a = s.w0; a <= last; a += stepW || 4) {
      var r = simulate(s, Object.assign({}, o, { from: a, to: a + len, plan: mk(a, a + len) }));
      if (r.put > 0) out.push({ w: a, gain: r.gain, xirr: r.xirr });
    }
    return out;
  }
  function quant(a, q) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), i = (s.length - 1) * q, k = Math.floor(i); return s[k] + (s[Math.min(k + 1, s.length - 1)] - s[k]) * (i - k); }
  function mean(a) { return a.reduce(function (t, x) { return t + x; }, 0) / a.length; }
  function rets(v) { var r = []; for (var i = 1; i < v.length; i++) r.push(v[i] / v[i - 1] - 1); return r; }
  function sd(a) { if (a.length < 2) return NaN; var m = mean(a); return Math.sqrt(a.reduce(function (t, x) { return t + (x - m) * (x - m); }, 0) / (a.length - 1)); }
  function corr(a, b) { var ma = mean(a), mb = mean(b), x = 0, y = 0, z = 0; for (var i = 0; i < a.length; i++) { var p = a[i] - ma, q = b[i] - mb; x += p * q; y += p * p; z += q * q; } return y && z ? x / Math.sqrt(y * z) : NaN; }
  function stats(v, rf) {
    var yrs = (v.length - 1) / YEAR_W, total = v[v.length - 1] / v[0] - 1, cagr = Math.pow(1 + total, 1 / yrs) - 1, vol = sd(rets(v)) * Math.sqrt(YEAR_W), dd = drawdown(v);
    return { years: yrs, total: total, cagr: cagr, vol: vol, dd: dd, sharpe: vol > 0 ? (cagr - (rf || 0) / 100) / vol : NaN };
  }
  // ผลตอบแทนรายปีปฏิทิน · part = ปีที่ข้อมูลไม่เต็มปี
  function yearly(v, w0) {
    var out = [], st = 0, y = closeDate(w0).getUTCFullYear(), n = v.length;
    for (var i = 1; i <= n; i++) {
      var yi = i < n ? closeDate(w0 + i).getUTCFullYear() : null;
      if (yi !== y) { var s0 = closeDate(w0 + st), fromPrev = s0.getUTCFullYear() < y; if (i - 1 > st) out.push({ y: y, r: v[i - 1] / v[st] - 1, part: (!fromPrev && s0.getUTCMonth() + s0.getUTCDate() / 31 > 0.3) || (i === n && closeDate(w0 + n - 1).getTime() < Date.UTC(y, 11, 25)) }); st = i - 1; y = yi; }
    }
    return out;
  }
  function windows(v, years) { // ผลตอบแทนต่อปีของทุกช่วงถือ N ปี
    var len = Math.round(years * YEAR_W), out = [];
    for (var i = 0; i + len < v.length; i++) out.push(Math.pow(v[i + len] / v[i], 1 / years) - 1);
    return out;
  }

  /* พอร์ตหลายสินทรัพย์ · trs = ดัชนีผลตอบแทนรวม (ยาวเท่ากัน) · w = น้ำหนักรวม 1
   * mode: none | quarter | year | band (น้ำหนักหลุดเกิน band จุด) · fee คิดกับมูลค่าที่ซื้อขาย */
  function portfolio(trs, wt, o) {
    var n = trs[0].length, by = {}, u = wt.map(function () { return 0; }), value = [], invested = [], idx = [1], put = 0, flows = [], trades = 0, fees = 0, fee = (o.fee || 0) / 100, lastKey = null, prev = 0, wts = [];
    (o.plan || []).forEach(function (p) { by[p.w - o.from] = (by[p.w - o.from] || 0) + p.amt; });
    for (var i = 0; i < n; i++) {
      var vals = u.map(function (x, k) { return x * trs[k][i]; }), tot = vals.reduce(function (a, b) { return a + b; }, 0);
      if (i) idx.push(prev > 0 ? idx[i - 1] * tot / prev : idx[i - 1]);
      var amt = by[i] || 0, d = closeDate(o.from + i), key = o.mode === 'year' ? d.getUTCFullYear() : o.mode === 'quarter' ? d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3) : 0;
      if (amt > 0) { put += amt; flows.push([o.from + i, -amt]); var net = amt * (1 - fee); fees += amt * fee; u = u.map(function (x, k) { return x + net * wt[k] / trs[k][i]; }); vals = u.map(function (x, k) { return x * trs[k][i]; }); tot += net; }
      var due = tot > 0 && lastKey !== null && (o.mode === 'band' ? vals.some(function (v, k) { return Math.abs(v / tot - wt[k]) > (o.band || 5) / 100; }) : o.mode !== 'none' && key !== lastKey);
      if (due) {
        var turn = vals.reduce(function (t, v, k) { return t + Math.abs(v - tot * wt[k]); }, 0), cost = turn * fee, before = tot; tot -= cost; fees += cost; trades++;
        u = wt.map(function (x, k) { return tot * x / trs[k][i]; }); idx[i] *= tot / before;
      }
      lastKey = key; prev = tot; value.push(tot); invested.push(put);
      wts.push(u.map(function (x, k) { return tot ? x * trs[k][i] / tot : wt[k]; }));
    }
    return { value: value, invested: invested, index: idx, put: put, end: value[n - 1], xirr: xirr(flows.concat([[o.from + n - 1, value[n - 1]]])), gain: value[n - 1] / put - 1, trades: trades, fees: fees, weights: wts };
  }

  // ── วางแผน ────────────────────────────────────────────────────────
  // มูลค่าปลายทาง: เงินต้น + เติมสิ้นเดือน เพิ่มทุกปี step%
  function future(o) { var m = Math.pow(1 + o.rate / 100, 1 / 12), v = o.now, put = o.now, path = [v], puts = [put]; for (var i = 0; i < o.months; i++) { var a = o.monthly * Math.pow(1 + (o.step || 0) / 100, Math.floor(i / 12)); v = v * m + a; put += a; path.push(v); puts.push(put); } return { end: v, put: put, path: path, puts: puts }; }
  function solve(f, lo, hi) { if (f(lo) >= 0) return lo; if (f(hi) < 0) return NaN; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (f(m) >= 0) hi = m; else lo = m; } return hi; }
  function rng(seed) { var a = seed >>> 0; return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  /* สุ่มเส้นทางรายเดือนแบบ log-normal · rate = ผลตอบแทนทบต้นต่อปีที่คาด (ค่ากลางของเส้นทาง) · vol = ความผันผวนต่อปี
   * flow(เดือน) = เงินเข้าเป็นบวก ถอนเป็นลบ · seed คงที่ ⇒ ใส่ค่าเดิมได้ผลเดิม */
  function monteCarlo(o) {
    var N = o.runs || 1000, R = rng(o.seed || 7), s = o.vol / 100 / Math.sqrt(12), mu = Math.log(1 + o.rate / 100) / 12, cols = [], ends = [], dead = 0, deadAt = [], every = o.every || 12, i, m, spare = null;
    var gauss = function () { if (spare !== null) { var x = spare; spare = null; return x; } var u = Math.sqrt(-2 * Math.log(1 - R())), t = 2 * Math.PI * R(); spare = u * Math.sin(t); return u * Math.cos(t); };
    for (m = 0; m <= o.months; m += every) cols.push([]);
    for (i = 0; i < N; i++) {
      var v = o.now, gone = false; cols[0].push(v);
      for (m = 1; m <= o.months; m++) {
        if (o.before) v += o.flow(m - 1);
        if (v < -1e-6 && o.before && !gone) { gone = true; dead++; deadAt.push(m - 1); }
        if (gone) v = 0; else v *= Math.exp(mu + s * gauss());
        if (!o.before) v += o.flow(m - 1);
        if (m % every === 0) cols[m / every].push(v);
      }
      ends.push(v);
    }
    return { bands: cols.map(function (c) { return [0.1, 0.25, 0.5, 0.75, 0.9].map(function (q) { return quant(c, q); }); }), ends: ends, success: 1 - dead / N, deadAt: deadAt };
  }
  // เกษียณ: ถอนต้นเดือน เพิ่มตามเงินเฟ้อทุกปี
  function retire(o) { return monteCarlo({ now: o.now, months: o.years * 12, rate: o.rate, vol: o.vol, runs: o.runs, seed: o.seed, before: true, flow: function (m) { return -Math.max(0, o.spend - (o.pension || 0)) * Math.pow(1 + o.infl / 100, Math.floor(m / 12)); } }); }

  // ── มูลค่า ปันผล ต้นทุน ─────────────────────────────────────────────
  // ผลตอบแทนต่อปีเมื่อกำไรโต g%/ปี n ปี แล้วขายที่ P/E pe · ปันผลปีแรก dps โตเท่ากำไร ไม่นำไปลงทุนต่อ (IRR)
  function irrOfCase(o, g, pe) {
    var f = function (r) { var s = -o.px, e = o.eps, d = o.dps || 0; for (var i = 1; i <= o.years; i++) { e *= 1 + g / 100; d *= 1 + g / 100; s += d / Math.pow(1 + r, i); } return s + e * pe / Math.pow(1 + r, o.years); };
    var lo = -0.99, hi = 5; if (f(lo) < 0 || f(hi) > 0) return NaN;
    for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // ราคานี้ต้องใช้กำไรโตปีละเท่าไร จึงได้ผลตอบแทน r%
  function impliedGrowth(o, r, pe) { if (!(o.eps > 0 && o.px > 0 && pe > 0)) return NaN; var lo = -90, hi = 300, f = function (g) { var x = irrOfCase(o, g, pe); return isNaN(x) ? (g > 0 ? 9 : -9) : x - r / 100; }; if (f(hi) < 0 || f(lo) > 0) return NaN; for (var i = 0; i < 60; i++) { var m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; }
  // ปันผลไทย: หัก 10% จบ เทียบกับนำไปยื่นรวมแล้วใช้เครดิตภาษี (มาตรา 47 ทวิ) · corp = ภาษีนิติบุคคลที่บริษัทจ่าย · marg = ขั้นภาษีสูงสุดของผู้ถือหุ้น
  function thaiDividend(gross, corp, marg) { var credit = gross * corp / (100 - corp), base = gross + credit, fin = gross * 0.9, file = gross + credit - base * marg / 100; return { credit: credit, final: fin, filed: file, better: file > fin ? 'file' : 'final' }; }
  function average(o) { // ซื้อเพิ่ม: fee คิดทุกครั้งที่ซื้อและขาย
    var f = (o.fee || 0) / 100, cost = o.qty * o.avg + o.addQty * o.addPx * (1 + f), q = o.qty + o.addQty, avg = cost / q;
    return { qty: q, cost: cost, avg: avg, even: avg / (1 - f), now: o.addPx ? q * o.addPx * (1 - f) - cost : NaN };
  }
  // ต้องซื้อเพิ่มกี่หุ้นที่ราคานี้ ต้นทุนเฉลี่ยจึงเหลือ target
  function addToReach(o, target) { var p = o.addPx * (1 + (o.fee || 0) / 100); return (target - p) * (o.avg - target) > 0 ? o.qty * (o.avg - target) / (target - p) : NaN; }
  function sizing(o) { var f = (o.fee || 0) / 100, per = o.entry * (1 + f) - o.stop * (1 - f); if (!(o.stop < o.entry && per > 0)) return null; var byRisk = o.capital * o.risk / 100 / per, cap = o.capital * (o.maxPct || 100) / 100 / (o.entry * (1 + f)), lot = o.lot || 1, q = Math.floor(Math.min(byRisk, cap) / lot + 1e-9) * lot; return { qty: q, money: q * o.entry * (1 + f), lose: q * per, capped: cap < byRisk, reward: o.target > o.entry ? (o.target * (1 - f) - o.entry * (1 + f)) / per : NaN }; }

  return { YEAR_W: YEAR_W, weekOfDate: weekOfDate, dateOfWeek: dateOfWeek, closeDate: closeDate, isoOf: isoOf, end: end, px: px, smoothFx: smoothFx, convert: convert, deposit: deposit, totalReturn: totalReturn, divMap: divMap, schedule: schedule, xirr: xirr, drawdown: drawdown, simulate: simulate, lump: lump, rolling: rolling, quant: quant, mean: mean, sd: sd, rets: rets, corr: corr, stats: stats, yearly: yearly, windows: windows, portfolio: portfolio, future: future, solve: solve, monteCarlo: monteCarlo, retire: retire, irrOfCase: irrOfCase, impliedGrowth: impliedGrowth, thaiDividend: thaiDividend, average: average, addToReach: addToReach, sizing: sizing };
});
