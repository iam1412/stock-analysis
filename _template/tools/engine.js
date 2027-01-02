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
  // Dividends of the last 52 weeks (now) and of the year before (old). A yearly payer's dates move by a few weeks,
  // so the same dividend can fall in the window twice; the older one belongs to the year before.
  function lastYear(d, hi) {
    var pick = function (top) {
      var x = d.filter(function (e) { return e[0] <= top && e[0] > top - 52; }), last = x.reduce(function (m, e) { return Math.max(m, e[0]); }, -Infinity), gap = x.length > 6 ? 50 : 46;
      return x.filter(function (e) { return last - e[0] < gap; });
    };
    var now = pick(hi), first = now.reduce(function (m, e) { return Math.min(m, e[0]); }, Infinity), old = pick(Math.max(hi - 52, d.reduce(function (m, e) { return e[0] < first && e[0] <= hi ? Math.max(m, e[0]) : m; }, -Infinity)));
    return { now: now, old: old.filter(function (e) { return now.indexOf(e) < 0; }) };
  }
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

  // ── เงินกู้ ────────────────────────────────────────────────────────
  // ค่างวดเท่ากันทุกเดือน ดอกเบี้ยลดต้นลดดอก · rate = %ต่อปี (หาร 12)
  function pmt(P, rate, n) { var i = rate / 1200; return n <= 0 ? P : i ? P * i / (1 - Math.pow(1 + i, -n)) : P / n; }
  function loanFor(pay, rate, n) { var i = rate / 1200; return i ? pay * (1 - Math.pow(1 + i, -n)) / i : pay * n; }
  var rateAt = function (rs, m) { return rs[Math.min(rs.length - 1, Math.floor(m / 12))]; };
  /* ตารางผ่อน · o = { P, n(เดือน), rates:[ปีที่ 1, ปีที่ 2, …ตัวท้ายใช้ตลอดไป], pay(ค่างวดที่อยากจ่าย ถ้าสูงกว่าขั้นต่ำ), extra(โปะเดือนละ), lump(โปะปีละครั้ง) }
   * ค่างวดขั้นต่ำคิดใหม่เมื่อดอกเบี้ยเปลี่ยน จากตารางที่ไม่โปะ ⇒ โปะแล้วหนี้หมดเร็วขึ้น ไม่ใช่ค่างวดลดลง */
  function amort(o) {
    var plan = o.P, bal = o.P, min = 0, prev = null, pay = [], int = [], left = [o.P], ti = 0, tp = 0;
    for (var m = 0; m < o.n && bal > 0.005; m++) {
      var r = rateAt(o.rates, m); if (r !== prev) { min = pmt(plan, r, o.n - m); prev = r; }
      plan = Math.max(0, plan * (1 + r / 1200) - min);
      var i = bal * r / 1200, a = Math.max(min, o.pay || 0) + (o.extra || 0) + (o.lump && m % 12 === 11 ? o.lump : 0); if (m === o.n - 1) a = bal + i; a = Math.min(a, bal + i);
      bal = bal + i - a; if (bal < 0.005) bal = 0; ti += i; tp += a; pay.push(a); int.push(i); left.push(bal);
    }
    return { pay: pay, int: int, bal: left, months: pay.length, interest: ti, paid: tp, first: pay[0] };
  }
  var upTo = function (a, k) { var s = 0; for (var i = 0; i < k && i < a.length; i++) s += a[i]; return s; };
  /* รีไฟแนนซ์ · old/neu = อินพุตของ amort · cost = ค่าใช้จ่ายทั้งหมดที่จ่ายเป็นเงินสด · ประหยัด = ดอกเบี้ยที่ลดลง − ค่าใช้จ่าย */
  function refinance(old, neu, cost) {
    var a = amort(old), b = amort(neu), N = Math.max(a.months, b.months), path = [-cost], even = 0, x = -cost;
    for (var m = 0; m < N; m++) { x += (a.int[m] || 0) - (b.int[m] || 0); path.push(x); if (!even && x >= 0) even = m + 1; }
    return { old: a, neu: b, path: path, even: even, at: function (k) { return path[Math.min(k, N)]; } };
  }
  // เช่าซื้อแบบดอกเบี้ยคงที่ (flat): ค่างวด = (เงินต้น + เงินต้น × อัตรา × ปี) ÷ งวด → หาอัตราจริงแบบลดต้นลดดอก
  function flatPay(P, flat, n) { return P * (1 + flat / 100 * n / 12) / n; }
  function effRate(P, pay, n) { if (pay * n <= P + 1e-9) return 0; var lo = 0, hi = 400; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (pmt(P, m, n) > pay) hi = m; else lo = m; } return (lo + hi) / 2; }
  // ส่วนลดดอกเบี้ยขั้นต่ำเมื่อปิดบัญชีเช่าซื้อรถก่อนกำหนด (% ของดอกเบี้ยที่ยังไม่ถึงกำหนด) ตามสัดส่วนงวดที่จ่ายแล้ว · ประกาศ สคบ. สัญญาตั้งแต่ 10 ม.ค. 2566
  function closeOff(k, n) { return k * 3 <= n ? 60 : k * 3 <= n * 2 ? 70 : 100; }
  // ปิดก่อนกำหนดหลังจ่ายไป k งวด: ค่างวดที่เหลือ − ส่วนลดของดอกเบี้ยที่ยังไม่ถึงกำหนด (off %)
  function closeEarly(P, eff, n, k, off) { var a = amort({ P: P, n: n, rates: [eff] }), un = a.interest - upTo(a.int, k), rest = a.paid - upTo(a.pay, k); return { rest: rest, undue: un, cut: un * off / 100, due: rest - un * off / 100, bal: a.bal[k] }; }
  /* ปลดหนี้หลายก้อน · debts=[{name,bal,rate,min}] · mode: high (ดอกสูงก่อน) | small (ก้อนเล็กก่อน) | min (จ่ายขั้นต่ำเท่านั้น)
   * งบต่อเดือนคงที่ = ขั้นต่ำรวม + extra ก้อนที่หมดแล้วย้ายเงินไปก้อนถัดไป */
  function payoff(debts, extra, mode) {
    var d = debts.map(function (x, i) { return { i: i, b: x.bal, r: x.rate, min: x.min, end: 0 }; }), budget = d.reduce(function (t, x) { return t + x.min; }, 0) + extra, path = [d.reduce(function (t, x) { return t + x.b; }, 0)], ti = 0, m = 0;
    while (path[path.length - 1] > 0.005 && m < 600) {
      m++; var cash = budget;
      d.forEach(function (x) { if (x.b > 0) { var i = x.b * x.r / 1200; ti += i; x.b += i; } });
      d.forEach(function (x) { var a = Math.min(x.b, x.min, cash); x.b -= a; cash -= a; });
      if (mode !== 'min') d.filter(function (x) { return x.b > 0; }).sort(function (p, q) { return mode === 'small' ? p.b - q.b || q.r - p.r : q.r - p.r || p.b - q.b; }).forEach(function (x) { var a = Math.min(x.b, cash); x.b -= a; cash -= a; });
      d.forEach(function (x) { if (x.b < 0.005) { x.b = 0; if (!x.end) x.end = m; } });
      path.push(d.reduce(function (t, x) { return t + x.b; }, 0));
    }
    return { months: m, interest: ti, path: path, done: path[path.length - 1] <= 0.005, ends: d.map(function (x) { return x.end; }) };
  }
  /* เช่าหรือซื้อ · ทั้งสองทางใช้เงินต่อเดือนเท่ากัน ใครจ่ายน้อยกว่าเอาส่วนต่างไปลงทุน · คืนความมั่งคั่งสุทธิทุกสิ้นปี */
  function rentBuy(o) {
    var loan = o.price - o.down, a = amort({ P: loan, n: o.loanYears * 12, rates: [o.rate] }), g = Math.pow(1 + o.ret / 100, 1 / 12), bi = 0, ri = o.down + o.price * o.buyCost / 100, buy = [o.price * (1 - o.sellCost / 100) - loan], rent = [ri], even = 0, first = null;
    for (var m = 0; m < o.years * 12; m++) {
      var y = Math.floor(m / 12), v = o.price * Math.pow(1 + o.homeGrow / 100, y), cb = (a.pay[m] || 0) + v * o.keep / 1200, cr = o.rent * Math.pow(1 + o.rentGrow / 100, y); if (!m) first = { buy: cb, rent: cr };
      bi = bi * g + Math.max(0, cr - cb); ri = ri * g + Math.max(0, cb - cr);
      if (m % 12 === 11) { buy.push(o.price * Math.pow(1 + o.homeGrow / 100, y + 1) * (1 - o.sellCost / 100) - (a.bal[m + 1] || 0) + bi); rent.push(ri); if (!even && buy[y + 1] >= ri) even = y + 1; }
    }
    return { buy: buy, rent: rent, even: even, loan: a, first: first };
  }
  /* โปะหนี้หรือลงทุน · โปะ: ใส่ extra กับหนี้จนหมดแล้วลงทุนทั้งค่างวดและ extra · ลงทุน: ลงทุน extra ตลอด
   * เทียบมูลค่าพอร์ต ณ วันครบสัญญาเดิม (หนี้หมดทั้งสองทาง) */
  function prepay(o, runs) {
    var base = amort({ P: o.P, n: o.n, rates: [o.rate] }), fast = amort({ P: o.P, n: o.n, rates: [o.rate], extra: o.extra }), out = base.pay.map(function (p) { return p + o.extra; });
    var flowA = out.map(function (t, m) { return m < fast.months ? Math.max(0, t - fast.pay[m]) : t; }), grow = function (step) { var a = 0, b = 0, pa = [0], pb = [0]; for (var m = 0; m < out.length; m++) { var k = step(m); a = a * k + flowA[m]; b = b * k + o.extra; pa.push(a); pb.push(b); } return { a: a, b: b, pa: pa, pb: pb }; };
    var i = Math.pow(1 + o.ret / 100, 1 / 12), r = grow(function () { return i; }), win = 0;
    if (runs) { var R = rng(11), s = o.vol / 100 / Math.sqrt(12), mu = Math.log(1 + o.ret / 100) / 12; for (var q = 0; q < runs; q++) { var z = grow(function () { return Math.exp(mu + s * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R())); }); if (z.b > z.a) win++; } }
    return { base: base, fast: fast, pre: r.a, inv: r.b, prePath: r.pa, invPath: r.pb, chance: runs ? win / runs : NaN, even: (Math.pow(1 + o.rate / 1200, 12) - 1) * 100 };
  }
  // ภาษีขั้นบันได · br = [[เพดานของขั้น, %], …] ขั้นสุดท้ายเพดาน null
  function tax(net, br) { var t = 0, lo = 0, top = 0, rows = []; br.forEach(function (b) { var hi = b[0] == null ? Infinity : b[0], x = Math.max(0, Math.min(net, hi) - lo); if (x > 0) { top = b[1]; } t += x * b[1] / 100; rows.push({ lo: lo, hi: hi, rate: b[1], base: x, tax: x * b[1] / 100 }); lo = hi; }); return { tax: t, top: top, rows: rows }; }
  // บริษัทที่ยังไม่มีกำไร: รายได้ต่อหุ้นต้องโตปีละเท่าไร ถ้าปลายทางมีอัตรากำไร margin% และขายที่ P/E pe
  function salesGrowth(o, r) { return (Math.pow(o.px * Math.pow(1 + r / 100, o.years) / (o.pe * o.margin / 100 * o.rps), 1 / o.years) - 1) * 100; }
  function salesReturn(o, g, margin) { return Math.pow(o.rps * Math.pow(1 + g / 100, o.years) * margin / 100 * o.pe / o.px, 1 / o.years) - 1; }

  // ── เงินในชีวิตประจำวัน ──────────────────────────────────────────────
  // กองทุน: ret ก่อนหักค่าธรรมเนียม · fee หักจากมูลค่าทุกปี · front หักจากเงินที่ใส่ · คืนมูลค่าทุกสิ้นปี
  function fundFee(o) { var k = Math.pow((1 + o.ret / 100) * (1 - (o.fee || 0) / 100), 1 / 12), q = 1 - (o.front || 0) / 100, v = o.now * q, p = [v]; for (var m = 1; m <= o.years * 12; m++) { v = v * k + o.monthly * q; if (m % 12 === 0) p.push(v); } return { end: v, path: p, put: o.now + o.monthly * o.years * 12 }; }
  // เงินฝากประจำก้อนเดียว: ดอกเบี้ยไม่ทบระหว่างงวด หักภาษีแล้วทบเมื่อครบกำหนดทุก term เดือน
  function termDeposit(o) { var k = 1 + o.rate / 100 * o.term / 12 * (1 - o.tax / 100), v = o.now, p = [v]; for (var m = o.term; m <= o.years * 12; m += o.term) { v *= k; if (m % 12 === 0) p.push(v); } return { end: v, path: p, put: o.now }; }
  // ฝากเท่ากันทุกต้นเดือน: ในหนึ่งปีแต่ละงวดได้ดอกเบี้ยตามเดือนที่อยู่ในบัญชี แล้วดอกเบี้ยหลังภาษีทบเข้าเงินต้นปีละครั้ง
  function monthlyDeposit(o) { var k = o.rate / 100 * (1 - o.tax / 100), v = 0, p = [0]; for (var y = 1; y <= o.years; y++) { v += v * k + o.monthly * 12 + o.monthly * k / 12 * 78; p.push(v); } return { end: v, path: p, put: o.monthly * 12 * o.years }; }
  // ราคาตราสารหนี้ต่อหน้าตั๋ว 100 · n = จำนวนงวด · f = งวดต่อปี · ytm แบบคูณงวด
  function bondPrice(c, n, f, y) { var i = y / 100 / f, a = c / f; return i ? a * (1 - Math.pow(1 + i, -n)) / i + 100 * Math.pow(1 + i, -n) : a * n + 100; }
  function bondYield(px, c, n, f) { var lo = -50, hi = 400; for (var k = 0; k < 90; k++) { var m = (lo + hi) / 2; if (bondPrice(c, n, f, m) > px) lo = m; else hi = m; } return (lo + hi) / 2; }
  // ค่าใช้จ่ายซื้อหรือขายหนึ่งครั้ง และกำไรสุทธิทั้งสองขา
  function tradeCost(v, o) { return v > 0 ? Math.max(v * o.fee / 100, o.min || 0) * (1 + (o.vat || 0) / 100) : 0; }
  function tradeNet(o, sell) { var b = o.qty * o.buy, s = o.qty * sell; return s - tradeCost(s, o) + (o.div || 0) - b - tradeCost(b, o); }
  function tradeAt(o, goal) { var lo = 0, hi = o.buy * 4 + 4 * (goal + 4 * (o.min || 0) + 1) / o.qty; for (var k = 0; k < 100; k++) { var m = (lo + hi) / 2; if (tradeNet(o, m) >= goal) hi = m; else lo = m; } return hi; }
  // ทุนที่ต้องมีเพื่อจ่ายปีละ a (ต้นปี ค่าเงินวันนี้) นาน n ปี เมื่อเงินโต r% และของแพงขึ้น i%
  function needNow(a, n, r, i) { var k = (1 + i / 100) / (1 + r / 100), t = 0; for (var y = 0; y < n; y++) t += a * Math.pow(k, y); return t; }
  // กองทุนสำรองเลี้ยงชีพ: e/c = % ที่ลูกจ้างสะสมและนายจ้างสมทบ
  function provident(o) { var k = Math.pow(1 + o.ret / 100, 1 / 12), v = o.now, me = 0, co = 0, p = [v], put = [v]; for (var m = 0; m < o.years * 12; m++) { var s = o.salary * Math.pow(1 + o.raise / 100, Math.floor(m / 12)); me += s * o.e / 100; co += s * o.c / 100; v = v * k + s * (o.e + o.c) / 100; if (m % 12 === 11) { p.push(v); put.push(o.now + me + co); } } return { end: v, me: me, co: co, path: p, puts: put }; }
  // ค่าชดเชย: steps = [[ทำงานครบกี่เดือน, กี่วัน], …] เรียงจากน้อยไปมาก
  function severanceDays(months, steps) { var d = 0; steps.forEach(function (s) { if (months >= s[0]) d = s[1]; }); return d; }
  // ── กองทุนลดหย่อนภาษี ── วันที่เป็น yyyy-mm-dd · 29 ก.พ. ที่ไม่มีในปีปลายทางนับเป็น 1 มี.ค.
  function addYears(iso, n) { var p = iso.split('-').map(Number); return isoOf(new Date(Date.UTC(p[0] + n, p[1] - 1, p[2]))); }
  // วันซื้อทุกเดือนตั้งแต่วันนี้ถึงธันวาคมของปีเดียวกัน ถ้าเลยวันของเดือนธันวาคมแล้วเหลือวันนี้วันเดียว
  function buyDays(today, day) { var p = today.split('-').map(Number), out = []; for (var m = p[1] - 1; m < 12; m++) { var d = isoOf(new Date(Date.UTC(p[0], m, day))); if (d >= today) out.push(d); } return out.length ? out : [today]; }
  // แบ่งเงินเท่ากันทุกงวดเป็นบาทเต็ม เศษรวมในงวดสุดท้าย
  function split(v, n) { var a = Math.floor(v / n), out = []; for (var i = 0; i < n; i++) out.push(i < n - 1 ? a : Math.round(v) - a * (n - 1)); return out; }
  // กติกา Thai ESG ของปีที่ซื้อ (พ.ศ.) · ไม่มีกติกา = null
  // กองปันผลต่างประเทศ: ถือเองเทียบกับซื้อผ่านกองไทย
  // o: amt เงินลงทุน (บาท) · y เงินจ่ายของกองหลักต่อปี % · g ราคาเปลี่ยนต่อปี % · net เงินได้สุทธิก่อนรวมปันผล · years · again นำเงินที่ได้ไปซื้อเพิ่ม
  //    ถือเอง: us ภาษีหัก ณ ที่จ่ายต่างประเทศ % · home นำเงินเข้าไทย · credit ใช้เครดิตภาษีต่างประเทศได้ · buy/back ต้นทุนตอนซื้อและตอนนำเงินกลับ %
  //    กองไทย: fee ค่าใช้จ่ายรวมต่อปี % · buy ค่าธรรมเนียมซื้อ % · wht ภาษีปันผลกองทุน %
  // kind: 'own' ถือเอง · 'div' กองไทยจ่ายปันผล · 'red' กองไทยขายคืนอัตโนมัติ · 'acc' กองไทยไม่จ่ายระหว่างทาง
  // ★ y เป็นเงินที่กองหลักจ่ายจริง จึงหักภาษีภายในกองหลักไปแล้วทั้งสองทาง · ขายหน่วยลงทุนกองไทยได้รับยกเว้นภาษี (กฎกระทรวง 126 ข้อ 2 (32))
  function abroadYear(o, kind, V, br) {
    var gross = V * o.y / 100, us = 0, th = 0, back = 0, grow = V * (1 + o.g / 100);
    if (kind === 'own') {
      us = gross * o.us / 100;
      if (o.home) { var extra = tax(o.net + gross, br).tax - tax(o.net, br).tax; th = Math.max(0, extra - (o.credit ? Math.min(us, extra) : 0)); back = (gross - us) * (o.back || 0) / 100; }
      return { gross: gross, us: us, fee: 0, thai: th, back: back, cash: gross - us - th - back, keep: grow };
    }
    // จ่ายได้เท่ากับเงินที่กองหลักจ่ายมา หักค่าใช้จ่ายของกองไทย · ถ้าค่าใช้จ่ายมากกว่า ส่วนที่ขาดหักจากมูลค่า
    var fee = V * (o.fee || 0) / 100, pay = Math.max(0, gross - fee), short = Math.min(0, gross - fee);
    if (kind === 'acc') return { gross: gross, us: 0, fee: fee, thai: 0, back: 0, cash: 0, keep: grow + gross - fee };
    if (kind === 'div') th = pay * o.wht / 100;
    return { gross: gross, us: 0, fee: fee, thai: th, back: 0, cash: pay - th, keep: grow + short };
  }
  // end = เงินที่เหลือถ้าขายทั้งหมดในปีสุดท้าย · ถือเองแล้วนำเงินเข้าไทยต้องเสียภาษีส่วนกำไร กองไทยไม่ต้อง
  function abroad(o, kind, br) {
    var f = 1 - (o.buy || 0) / 100, V = o.amt * f, base = o.amt, cash = 0, first = null, path = [o.amt], exit = 0, tot = { gross: 0, us: 0, fee: 0, thai: 0, back: 0, cash: 0 };
    for (var i = 0; i < o.years; i++) {
      var r = abroadYear(o, kind, V, br); first = first || r; for (var k in tot) tot[k] += r[k]; V = r.keep;
      if (o.again) { V += r.cash * f; base += r.cash; } else cash += r.cash;
      var out = 0, leave = 0;
      if (kind === 'own' && o.home) { leave = V * (o.back || 0) / 100; var gain = Math.max(0, V - leave - base); out = tax(o.net + r.gross + gain, br).tax - tax(o.net + r.gross, br).tax; }
      exit = out; path.push(V - leave - out + cash);
    }
    return { first: first, value: V, cash: cash, exit: exit, end: path[path.length - 1], path: path, tot: tot };
  }
  // ค่าใช้จ่ายรวมต่อปีของกองไทย (%) ที่ทำให้เงินเข้ากระเป๋าปีแรกเท่ากับถือเอง · ต่ำกว่านี้กองไทยเหลือมากกว่า
  // คิดจากเงินที่ลงทุนได้จริงหลังต้นทุนซื้อของทั้งสองทาง: o.buy ของการซื้อเอง · front ของกองไทย
  function abroadFee(o, kind, br, front) { var c = abroadYear(o, 'own', o.amt * (1 - (o.buy || 0) / 100), br).cash, V = o.amt * (1 - (front || 0) / 100); return o.y - c / V * 100 / (kind === 'div' ? 1 - o.wht / 100 : 1); }
  /* หุ้นหรือกองทุนหนึ่งฝั่ง เติมเงินต้นเดือน · o = {lump, monthly, years, rate % ผลตอบแทนรวมต่อปี, y % ปันผลต่อปี, divTax %, buy %, sell %, inside % ค่าใช้จ่ายที่หักในราคาแล้ว, remit:{net, br}}
   * remit = ขายแล้วนำเงินเข้าไทย: กำไรรวมปันผลเข้าขั้นภาษี หักเครดิตภาษีต่างประเทศได้ไม่เกินภาษีไทยของส่วนปันผล */
  function versus(o) {
    var V = 0, put = 0, div = 0, us = 0, fee = 0, inside = 0, path = [0], g = Math.pow((1 + o.rate / 100) / (1 + (o.y || 0) / 100), 1 / 12), ym = Math.pow(1 + (o.y || 0) / 100, 1 / 12) - 1, last;
    var out = function () { var sell = V * (o.sell || 0) / 100, net = V - sell, gain = Math.max(0, net - put + us), extra = o.remit && gain ? tax(o.remit.net + gain, o.remit.br).tax - tax(o.remit.net, o.remit.br).tax : 0, cr = extra ? Math.min(us, extra * Math.min(1, div / gain)) : 0; return { end: net - extra + cr, exit: extra - cr, sell: sell }; };
    for (var m = 0; m < o.years * 12; m++) {
      var add = (o.monthly || 0) + (m ? 0 : o.lump || 0), b = add * (o.buy || 0) / 100; put += add; fee += b; V += add - b; if (!m) path[0] = add;
      inside += V * (o.inside || 0) / 1200; V *= g; var d = V * ym, t = d * (o.divTax || 0) / 100; div += d; us += t; V += d - t;
      if (m % 12 === 11) { last = out(); path.push(last.end); }
    }
    return { end: last.end, put: put, div: div, divTax: us, exit: last.exit, tax: us + last.exit, fee: fee + last.sell, inside: inside, path: path };
  }
  // ผลตอบแทนรวมต่อปี (%) ที่ทำให้เงินปลายทางเท่ากับ target · null = ไม่มีคำตอบในช่วงที่เป็นไปได้
  function versusRate(o, target) {
    var at = function (r) { return versus(Object.assign({}, o, { rate: r })).end; }, lo = -90, hi = 200; if (!(at(lo) <= target && at(hi) >= target)) return null;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (at(mid) < target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  // ผลตอบแทนจริงต่อปีของหุ้นในช่วง n ปีที่จบสัปดาห์ b · คืน null เมื่อราคาไม่ยาวพอ
  function pastRate(s, b, n) {
    b = Math.min(b, end(s)); var a = Math.round(b - n * YEAR_W); if (a < s.w0) return null;
    var tr = totalReturn(s, a, b), r = Math.pow(tr[tr.length - 1] / tr[0], 1 / n), p = Math.pow(px(s, b) / px(s, a), 1 / n);
    return { rate: (r - 1) * 100, y: Math.max(0, (r / p - 1) * 100), sd: sd(rets(tr)) * Math.sqrt(YEAR_W) * 100, mdd: drawdown(tr).max * 100 };
  }
  function esgRule(E, y) { if (E[y]) return E[y]; var k = Object.keys(E).filter(function (x) { return +x <= y && E[x].to >= y; })[0]; return k ? E[k] : null; }
  // กองทุนสำรองเลี้ยงชีพ: เงินสะสมของลูกจ้างหักได้ไม่เกิน pvdPct% ของค่าจ้าง (ไม่รวมโบนัส) ก่อนไปรวมเพดานเกษียณ 500,000
  function pvdDeduct(wage, paid, C) { return Math.min(paid, wage * C.pvdPct / 100); }
  // Thai ESGX จาก LTF ที่ย้ายปี 2568: ส่วนที่เกิน 300,000 ถึง 500,000 แบ่งเท่ากันใช้ในปีภาษี 2569 ถึง 2572 · moved = ยอดที่ย้ายทั้งหมด
  function esgxYear(moved, y, X) { return y >= X.from && y <= X.to ? Math.max(0, Math.min(moved, X.max) - X.first) / (X.to - X.from + 1) : 0; }
  /* สิทธิที่เหลือของปีนี้ · o = {inc ทั้งปี, pv กองทุนเกษียณอื่น, rm ซื้อ RMF แล้ว, eg ซื้อ Thai ESG แล้ว, od ลดหย่อนอื่น} */
  function fundRoom(o, R, E) {
    var C = R.caps, capR = Math.min(o.inc * C.rmfPct / 100, C.retire), capE = Math.min(o.inc * C.esgPct / 100, E.max), usedR = Math.min(o.pv + Math.min(o.rm, o.inc * C.rmfPct / 100), C.retire), usedE = Math.min(o.eg, capE);
    var rmf = Math.max(0, Math.min(capR - o.rm, C.retire - o.pv - o.rm)), esg = Math.max(0, capE - o.eg), base = o.inc - Math.min(o.inc * R.expense[0] / 100, R.expense[1]) - o.od - usedR - usedE, at = function (x) { return tax(Math.max(0, base - x), R.brackets).tax; };
    return { rmf: rmf, esg: esg, capR: capR, capE: capE, tax: at(0), save: function (x) { return at(0) - at(x); } };
  }
  /* ค่าโอนอสังหาริมทรัพย์ ผู้ขายบุคคลธรรมดา · o = {price, appraised, loan, years(เศษนับเป็นปี), gift(มรดก), resident(ทะเบียนบ้านครบ 1 ปี), reduced} · R = tax-rules.json transfer */
  function transferCost(o, R) {
    var hi = Math.max(o.price, o.appraised), y = Math.min(10, Math.max(1, Math.ceil(o.years))), sbt = !o.gift && !o.resident && o.years <= R.sbtYears;
    var ded = o.gift ? R.deductGift : R.deduct[Math.min(y, R.deduct.length) - 1], net = o.appraised * (1 - ded / 100), wht = Math.min(tax(net / y, R.brackets).tax * y, o.price * R.maxPct / 100);
    return { fee: o.appraised * (o.reduced ? R.reduced : R.fee) / 100, mortgage: o.reduced ? o.loan * R.reduced / 100 : Math.min(o.loan * R.mortgage / 100, R.mortgageMax), sbt: sbt ? hi * R.sbt / 100 : 0, stamp: sbt ? 0 : Math.ceil(hi / 200), wht: wht, ded: ded };
  }
  /* กำไรหุ้นนอกที่นำเข้าไทย (บาท) · o = {cost, sale, back เงินที่นำเข้า, base เงินได้สุทธิอื่น, div ปันผลก่อนหักภาษี, wht ภาษีปันผลที่ต่างประเทศหัก} · br = ขั้นภาษี
     ลำดับเงินต้นกับกำไรยังไม่ยืนยัน จึงคืนสองด้าน: lo = เงินต้นเข้าก่อน · hi = กำไรและปันผลเข้าก่อน · ขาดทุนไม่หักจากปันผล · ปันผลคิดจากยอดก่อนหักภาษี */
  function foreignGain(o, br) {
    var gain = o.sale - o.cost, div = o.div || 0, net = div - (o.wht || 0), pool = o.sale + net, back = Math.min(o.back, pool), won = Math.max(0, gain) + net, up = won > 0 ? (Math.max(0, gain) + div) / won : 0, at = function (x) { return tax(Math.max(0, o.base + x), br).tax; };
    var hi = Math.max(0, Math.min(back, won)), lo = Math.max(0, Math.min(hi, back - (pool - won))); hi *= up; lo *= up;
    return { gain: gain, back: back, pool: pool, lo: lo, hi: hi, taxLo: at(lo) - at(0), taxHi: at(hi) - at(0) };
  }
  /* เงินไปกลับของหุ้นนอก (บาท) · o = {cv ต้นทุน$, sv ขายได้$, dv ปันผล$, dw ภาษีปันผล%, fb ค่าเงินตอนแลกออก, fx ตอนนำกลับ, sx ส่วนต่างแลกเงินต่อเที่ยว%, t1 t2 ค่าโอนไปและกลับ, back เงินที่นำเข้า (Infinity = ทั้งหมด), base, rule เข้ากฎให้นำกำไรมารวมหรือไม่}
     out = เงินที่ใช้ไปตอนแรก · cash = เงินถึงบัญชีไทยก่อนภาษีไทย · credit = เพดานเครดิตภาษีปันผล (ยังไม่หักใน end) */
  function foreignTrip(o, br) {
    var k = o.sx / 100, cost = o.cv * o.fb, div = o.dv * o.fx, wht = div * o.dw / 100, z = foreignGain({ cost: o.cv * o.fx, sale: o.sv * o.fx, back: o.back, base: o.base, div: div, wht: wht }, br);
    z.sale = o.sv * o.fx; z.div = div; z.wht = wht; z.feeOut = cost * k; z.out = cost + z.feeOut + o.t1; z.feeBack = z.back * k; z.cash = z.back - z.feeBack - (z.back > 0 ? o.t2 : 0);
    if (!o.rule) z.taxLo = z.taxHi = 0;
    z.endLo = z.cash - z.taxHi; z.endHi = z.cash - z.taxLo; z.money = o.cv * (o.fx - o.fb); z.credit = z.hi > 0 ? Math.min(wht, z.taxHi * div / (Math.max(0, z.gain) + div)) : 0;
    return z;
  }
  /* ซื้อผ่าน DR เทียบซื้อหุ้นสหรัฐเอง · ราคาหุ้นและค่าเงินคงที่ ซื้อได้เศษหุ้น ปันผลเก็บเป็นเงินสด · miss = ปันผลที่หายเพราะได้หุ้นน้อยลง · ผลรวมของทุกรายการ = เงินไม่มีค่าใช้จ่าย − end
     o = {amt, years, y ปันผล%, fx, px ดอลลาร์, ratio, dp ราคา DR, xp ส่วนต่างตอนขาย%, df ค่านายหน้า%, dm ขั้นต่ำ, dh ค่า DR ต่อปี%, dw ภาษีปันผล%, uf, um ขั้นต่ำดอลลาร์, uw, sx ส่วนต่างแลกเงินต่อเที่ยว%} */
  function drCompare(o) {
    var A = o.amt, Y = o.years, yr = o.y / 100 * Y, buy = function (m, f, min) { return Math.max(0, Math.min(m / (1 + f / 100), m - min)); }, sell = function (v, f, min) { return Math.min(v, Math.max(v * f / 100, min)); };
    var fair = o.px * o.fx / o.ratio, prem = o.dp / fair - 1, V = buy(A, o.df, o.dm), F = V / (1 + prem), S = F * (1 + o.xp / 100), d = { buy: A - V, sell: sell(S, o.df, o.dm), fx: 0, prem: V - S, wht: F * yr * o.dw / 100, hold: F * o.dh / 100 * Y, miss: (A - F) * yr };
    var k = o.sx / 100, T = A * (1 - k), um = o.um * o.fx, U = buy(T, o.uf, um), us = { buy: T - U, sell: sell(U, o.uf, um), prem: 0, wht: U * yr * o.uw / 100, hold: 0, miss: (A - U) * yr }, back = U - us.sell + U * yr - us.wht; us.fx = A * k + back * k;
    var sum = function (x) { x.cost = x.buy + x.sell + x.fx + x.prem + x.wht + x.hold + x.miss; x.end = A * (1 + yr) - x.cost; return x; };
    return { fair: fair, prem: prem, dr: sum(d), us: sum(us), held: [F, U] };
  }
  // มาตรการลดค่าโอนและจดจำนอง: '' = เข้าเงื่อนไขตัวเลข · 'date' = หมดเวลา · 'max' = ราคาซื้อขาย ราคาประเมิน หรือวงเงินจำนองเกินเพดาน
  function reducedBar(o, R, iso) { return iso > R.reducedTo ? 'date' : Math.max(o.price, o.appraised, o.loan) > R.reducedMax ? 'max' : ''; }
  // ต้นทุนรวมของรถตลอดเวลาที่ใช้ · run = ค่าพลังงานต่อกิโลเมตร
  function carCost(o, km, years) { return o.price * (1 - o.resale / 100) + years * (o.insure + o.care + km * o.run); }

  /* กราฟ: ตำแหน่งป้ายแกน x ไม่ซ้ำเมื่อจุดน้อย · ป้ายแกน y เพิ่มทศนิยมจนไม่ซ้ำกัน */
  function tickIndexes(n, max) { var k = Math.min(n, Math.max(2, max)), r = []; for (var i = 0; i < k; i++) r.push(Math.round((n - 1) * i / Math.max(1, k - 1))); return r; }
  function tickLabels(ticks, fmt) { for (var d = 0; ; d++) { var r = ticks.map(function (v) { return fmt(v, d || undefined); }); if (d === 3 || r.every(function (x, i) { return r.indexOf(x) === i; })) return r; } }

  /* ค่าจดจำนอง pct% ของวงเงิน ไม่เกิน 200,000 บาท (กรมที่ดิน) */
  function mortgageFee(loan, pct) { return Math.min(loan * pct / 100, 200000); }

  return { drCompare: drCompare, foreignGain: foreignGain, foreignTrip: foreignTrip, versus: versus, versusRate: versusRate, pastRate: pastRate, abroad: abroad, abroadYear: abroadYear, abroadFee: abroadFee, addYears: addYears, buyDays: buyDays, split: split, esgRule: esgRule, fundRoom: fundRoom, pvdDeduct: pvdDeduct, esgxYear: esgxYear, reducedBar: reducedBar, mortgageFee: mortgageFee, tickIndexes: tickIndexes, tickLabels: tickLabels, YEAR_W: YEAR_W, fundFee: fundFee, termDeposit: termDeposit, monthlyDeposit: monthlyDeposit, bondPrice: bondPrice, bondYield: bondYield, tradeCost: tradeCost, tradeNet: tradeNet, tradeAt: tradeAt, needNow: needNow, provident: provident, carCost: carCost, severanceDays: severanceDays, transferCost: transferCost, weekOfDate: weekOfDate, dateOfWeek: dateOfWeek, closeDate: closeDate, lastYear: lastYear, isoOf: isoOf, end: end, px: px, smoothFx: smoothFx, convert: convert, deposit: deposit, totalReturn: totalReturn, divMap: divMap, schedule: schedule, xirr: xirr, drawdown: drawdown, simulate: simulate, lump: lump, rolling: rolling, quant: quant, mean: mean, sd: sd, rets: rets, corr: corr, stats: stats, yearly: yearly, windows: windows, portfolio: portfolio, future: future, solve: solve, monteCarlo: monteCarlo, retire: retire, irrOfCase: irrOfCase, impliedGrowth: impliedGrowth, thaiDividend: thaiDividend, average: average, addToReach: addToReach, sizing: sizing, pmt: pmt, loanFor: loanFor, amort: amort, upTo: upTo, refinance: refinance, flatPay: flatPay, effRate: effRate, closeOff: closeOff, closeEarly: closeEarly, payoff: payoff, rentBuy: rentBuy, prepay: prepay, tax: tax, salesGrowth: salesGrowth, salesReturn: salesReturn };
});
