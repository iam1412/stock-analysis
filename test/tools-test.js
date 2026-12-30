#!/usr/bin/env node
'use strict';
// tools-test.js — สูตรของหน้า /tools/* (_template/tools/engine.js) + ตัวแปลงราคาย้อนหลัง (src/hist.js) · ไม่แตะเน็ตเวิร์ก
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const G = require('../_template/tools/engine.js');
let n = 0;
const near = (a, b, tol, m) => { n++; assert.ok(Math.abs(a - b) <= tol, `${m}: ได้ ${a} ต้องใกล้ ${b}`); };
const ok = (c, m) => { n++; assert.ok(c, m); };
const S = (c, d = [], w0 = 1000, cur = 'THB') => ({ id: 'T', cur, w0, c, d });
const flat = (len, v = 10) => Array(len).fill(v);

(async () => {
  // แกนเวลา
  ok(G.weekOfDate('2026-12-28') === G.weekOfDate('2027-01-03') && G.weekOfDate('2027-01-04') === G.weekOfDate('2027-01-03') + 1, 'สัปดาห์เริ่มวันจันทร์');
  ok(G.isoOf(G.dateOfWeek(G.weekOfDate('2025-12-31'))) === '2025-12-29' && G.isoOf(G.closeDate(G.weekOfDate('2025-12-31'))) === '2026-01-02', 'จันทร์/ศุกร์ของสัปดาห์');
  const today = new Date(), nowW = G.weekOfDate(G.isoOf(today));
  ok(G.closeDate(nowW) <= new Date() && G.closeDate(nowW + 1) <= new Date(), 'สัปดาห์ที่ยังไม่จบไม่เกินวันนี้');
  ok(G.schedule({ from: nowW - 60, to: nowW + 8, freq: 'month', day: 1, amount: 1 }).every((x) => x.w <= nowW), 'ไม่นับงวดที่ยังไม่ถึง');

  // กำหนดการ: รายเดือน 12 งวดในหนึ่งปี วันที่ 31 ไม่ล้นเดือน เพิ่มเงินรายปีถูกปี
  const a = G.weekOfDate('2024-01-01'), b = G.weekOfDate('2025-12-31');
  const mo = G.schedule({ from: a, to: b, start: '2024-01-01', freq: 'month', day: 31, amount: 100, step: 10 });
  ok(mo.length === 24, `รายเดือน 2 ปี = 24 งวด (${mo.length})`);
  near(mo[12].amt, 110, 1e-9, 'ปีที่สองเพิ่ม 10%');
  ok(G.schedule({ from: a, to: b, start: '2024-01-01', stop: '2025-12-31', freq: 'quarter', day: 1, amount: 1 }).length === 8 && G.schedule({ from: a, to: b, start: '2024-01-01', stop: '2025-12-31', freq: 'year', day: 1, amount: 1 }).length === 2, 'รายไตรมาส/รายปี');
  near(G.schedule({ from: a, to: b, start: '2024-01-01', freq: 'month', day: 1, amount: 5, initial: 50 })[0].amt, 55, 1e-9, 'เงินก้อนแรกรวมกับงวดแรก');
  ok(new Set(mo.map((x) => x.w)).size === 24, 'ไม่มีงวดซ้ำสัปดาห์');

  // XIRR: ฝาก 100 หนึ่งปีได้ 110 = 10%
  near(G.xirr([[0, -100], [G.YEAR_W, 110]]), 0.1, 1e-6, 'XIRR ปีเดียว');
  near(G.xirr([[0, -100], [G.YEAR_W, -100], [2 * G.YEAR_W, 100 * 1.21 + 100 * 1.1]]), 0.1, 1e-6, 'XIRR สองงวด');
  near(G.xirr([[0, -100], [G.YEAR_W, 40]]), -0.6, 1e-6, 'XIRR ขาดทุนหนัก');
  ok(isNaN(G.xirr([[0, -100]])), 'XIRR ไม่มีเงินกลับ = NaN');

  // จำลอง: ราคาเท่าเดิม ไม่มีค่าธรรมเนียม = ไม่กำไรไม่ขาดทุน
  const opt = { from: 1000, to: 1099, div: 'reinvest', divTax: 0, fee: 0 }, plan = [{ w: 1000, amt: 100 }, { w: 1050, amt: 100 }];
  let r = G.simulate(S(flat(100)), { ...opt, plan });
  near(r.profit, 0, 1e-9, 'ราคาคงที่'); near(r.avgCost, 10, 1e-9, 'ต้นทุนเฉลี่ย');
  near(G.simulate(S(flat(100)), { ...opt, plan, fee: 1 }).profit, -2, 1e-9, 'ค่าธรรมเนียม 1% ของ 200');
  // DCA ราคา 10 แล้ว 20: ต้นทุนเฉลี่ยฮาร์มอนิก 13.33 ไม่ใช่ 15
  const up = flat(100).map((v, i) => (i < 50 ? 10 : 20));
  r = G.simulate(S(up), { ...opt, plan }); near(r.avgCost, 200 / 15, 1e-9, 'ต้นทุนเฉลี่ยถ่วงจำนวนหุ้น'); near(r.end, 300, 1e-9, 'มูลค่าปลาย');
  // ปันผล 1 ต่อหุ้น สัปดาห์ 1010 ภาษี 10%: ทบ / รับสด / ไม่นับ
  const dv = S(flat(100), [[1010, 1]]), one = { ...opt, plan: [plan[0]], divTax: 10 };
  near(G.simulate(dv, one).end, 109, 1e-9, 'ปันผลทบ'); r = G.simulate(dv, { ...one, div: 'cash' }); near(r.end, 109, 1e-9, 'ปันผลสด'); near(r.cash, 9, 1e-9, 'เงินสดปันผล');
  near(G.simulate(dv, { ...one, div: 'none' }).end, 100, 1e-9, 'ไม่นับปันผล');
  near(G.simulate(S(flat(100), [[1000, 1]]), one).end, 100, 1e-9, 'ซื้อสัปดาห์ XD ไม่ได้ปันผล');
  // ย่อแล้วซื้อเพิ่ม 2 เท่า · VA เติมถึงเป้า
  const drop = flat(100).map((v, i) => (i < 50 ? 10 : 7));
  near(G.simulate(S(drop), { ...opt, plan, strategy: 'dip', dipPct: 20, dipX: 2 }).put, 300, 1e-9, 'ลง 30% ซื้อ 2 เท่า');
  near(G.simulate(S(drop), { ...opt, plan, strategy: 'dip', dipPct: 40, dipX: 2 }).put, 200, 1e-9, 'ลงไม่ถึงเกณฑ์');
  r = G.simulate(S(drop), { ...opt, plan, strategy: 'va', vaGrow: 0 }); near(r.end, 200, 1e-9, 'VA ถึงเป้า'); near(r.put, 230, 1e-9, 'VA เติมส่วนที่ขาด');
  r = G.simulate(S(drop), { ...opt, plan: [plan[0]] }); near(r.worst, -0.3, 1e-9, 'ขาดทุนสูงสุดเทียบเงินต้น');

  // ผลตอบแทนรวม = simulate ก้อนเดียวแบบทบปันผล (สองเส้นทางโค้ดต้องตรงกัน)
  const wav = Array.from({ length: 300 }, (_, i) => 50 + 10 * Math.sin(i / 9) + i / 10), ws = S(wav, [[1040, 1.2], [1140, 1.5]]);
  const tr = G.totalReturn(ws, 1000, 1299, { divTax: 10 });
  near(tr[299] / tr[0] - 1, G.lump(ws, { ...opt, to: 1299, divTax: 10 }, 1000).gain, 1e-9, 'TR ตรงกับการจำลอง');

  // แปลงสกุลใช้ค่าเงินของสัปดาห์นั้น + ตัดช่วงที่ไม่มีค่าเงิน
  const fx = { id: 'fx', cur: 'THB', w0: 1002, c: [30, 40, 35], d: [] }, cv = G.convert(S([1, 2, 3, 4, 5], [[1003, 1]], 1000, 'USD'), 'THB', fx);
  assert.deepStrictEqual([cv.w0, cv.c, cv.d], [1002, [90, 160, 175], [[1003, 40]]]); n++;
  near(G.convert(S([70], [], 1004), 'USD', fx).c[0], 2, 1e-9, 'บาทเป็นดอลลาร์');
  assert.deepStrictEqual(G.smoothFx({ w0: 0, c: [34, 32, 35, 35, 36] }).c, [34, 34, 35, 35, 36]); n++;

  // สถิติ
  const dd = G.drawdown([10, 12, 6, 9, 12, 13]); near(dd.max, -0.5, 1e-9, 'MDD'); ok(dd.peak === 1 && dd.low === 2 && dd.back === 4, 'จุดฟื้น'); ok(G.drawdown([10, 5]).back === -1, 'ยังไม่ฟื้น');
  near(G.corr([1, 2, 3], [2, 4, 6]), 1, 1e-9, 'corr'); near(G.quant([1, 2, 3, 4], 0.5), 2.5, 1e-9, 'median');
  const dep = G.deposit('d', 'THB', 2, 15, 0, Math.round(10 * G.YEAR_W)); near(G.stats(dep.c, 0).cagr, 0.017, 1e-6, 'เงินฝากหลังภาษี 15%');
  const yw = G.weekOfDate('2023-12-29'), ys = Array.from({ length: G.weekOfDate('2025-12-31') - yw + 1 }, (_, i) => 100 * Math.pow(1.1, i / G.YEAR_W)), yy = G.yearly(ys, yw);
  near(yy.reduce((t, x) => t * (1 + x.r), 1), ys[ys.length - 1] / ys[0], 1e-9, 'ผลรายปีคูณกันได้ผลรวม');
  near(G.windows(ys, 1)[0], 0.1, 0.002, 'ช่วงถือ 1 ปี');
  const rl = G.rolling(S(up), { ...opt, to: 1049 }, (x) => [{ w: x, amt: 100 }], 10); ok(rl.length === 6 && rl[0].gain === 0 && rl[1].gain === 1, 'เริ่มทุกจุด');

  // พอร์ต: ไม่ปรับสมดุล = ค่าเฉลี่ยถ่วง · ปรับแล้วน้ำหนักกลับ · ดัชนีไม่นับเงินเติม
  const f = G.weekOfDate('2024-06-03'), t1 = flat(80).map((v, i) => 1 + i / 79), t2 = flat(80, 1), pp = [{ w: f, amt: 100 }];
  near(G.portfolio([t1, t2], [0.5, 0.5], { from: f, plan: pp, mode: 'none' }).end, 150, 1e-9, 'พอร์ตไม่ปรับ');
  r = G.portfolio([t1, t2], [0.5, 0.5], { from: f, plan: pp, mode: 'quarter' }); ok(r.trades >= 5 && r.end < 150, 'ปรับรายไตรมาส');
  r = G.portfolio([t1, t2], [0.5, 0.5], { from: f, plan: pp, mode: 'band', band: 5 }); ok(r.weights.every((x) => Math.abs(x[0] - 0.5) < 0.0501), 'band คุมน้ำหนัก');
  r = G.portfolio([t1, t1], [0.3, 0.7], { from: f, plan: [...pp, { w: f + 40, amt: 500 }], mode: 'none' }); near(r.index[79], 2, 1e-9, 'ดัชนีไม่โตเพราะเติมเงิน');

  // วางแผน
  near(G.future({ now: 0, monthly: 100, months: 12, rate: 0 }).end, 1200, 1e-9, 'ออมไม่มีดอก');
  near(G.future({ now: 1000, monthly: 0, months: 24, rate: 10 }).end, 1210, 1e-6, 'ทบต้นรายปี');
  near(G.solve((x) => G.future({ now: 0, monthly: x, months: 120, rate: 0 }).end - 120000, 0, 1e6), 1000, 1e-3, 'หาเงินออมต่อเดือน');
  const mc = { now: 1e6, months: 120, rate: 6, vol: 15, runs: 4000, flow: () => 0 }, m1 = G.monteCarlo(mc);
  near(m1.bands[10][2] / 1e6, Math.pow(1.06, 10), 0.06, 'ค่ากลาง Monte Carlo = ทบต้นที่ใส่'); assert.deepStrictEqual(m1.bands, G.monteCarlo(mc).bands); n++;
  ok(G.retire({ now: 1.2e6, spend: 10000, years: 10, rate: 0, vol: 0, infl: 0, runs: 5 }).success === 1, 'เงินพอดี 10 ปี'); ok(G.retire({ now: 1.1e6, spend: 10000, years: 10, rate: 0, vol: 0, infl: 0, runs: 5 }).success === 0, 'เงินไม่พอ');

  // มูลค่า ปันผล ต้นทุน
  near(G.irrOfCase({ px: 100, eps: 10, dps: 0, years: 5 }, 10, 10), 0.1, 1e-6, 'P/E เท่าเดิม ผลตอบแทน = กำไรโต');
  near(G.impliedGrowth({ px: 100, eps: 10, dps: 0, years: 5 }, 10, 10), 10, 1e-4, 'กำไรโตที่ราคาคาดหวัง'); ok(isNaN(G.impliedGrowth({ px: 100, eps: -1, years: 5 }, 10, 10)), 'ขาดทุน = คำนวณไม่ได้');
  const td = G.thaiDividend(80, 20, 10); near(td.credit, 20, 1e-9, 'เครดิต 20/80'); near(td.filed, 90, 1e-9, 'ยื่นรวมขั้น 10%'); near(td.final, 72, 1e-9, 'หัก 10%'); ok(G.thaiDividend(80, 20, 35).better === 'final' && td.better === 'file', 'เลือกทางที่ดีกว่า');
  near(G.average({ qty: 100, avg: 10, addQty: 100, addPx: 6 }).avg, 8, 1e-9, 'ถัวเฉลี่ย'); near(G.addToReach({ qty: 100, avg: 10, addPx: 6 }, 8), 100, 1e-9, 'หาจำนวนถึงเป้า'); ok(isNaN(G.addToReach({ qty: 100, avg: 10, addPx: 6 }, 5)), 'เป้าต่ำกว่าราคา = ทำไม่ได้');
  const sz = G.sizing({ capital: 100000, risk: 1, entry: 10, stop: 9, target: 13, lot: 100 }); ok(sz.qty === 1000, 'เสี่ยง 1%'); near(sz.reward, 3, 1e-9, 'กำไรต่อความเสี่ยง'); ok(G.sizing({ capital: 1, risk: 1, entry: 10, stop: 11 }) === null, 'stop สูงกว่าราคาซื้อ');

  // hist.js
  const H = await import('../src/hist.js'), mon = Date.UTC(2024, 0, 1) / 1000, off = 25200;
  ok(H.weekOf(mon) === G.weekOfDate('2024-01-01'), 'เลขสัปดาห์ฝั่ง worker ตรงกับหน้าเว็บ');
  const ts = [0, 1, 2, 4, 5].map((k) => mon - off + k * 604800), y = (close, extra = {}) => ({ chart: { result: [{ meta: { currency: 'THB', gmtoffset: off, dataGranularity: '1wk', ...extra }, timestamp: [...ts, ts[4] + 3 * 86400], indicators: { quote: [{ close }] }, events: { dividends: { x: { amount: 0.5, date: ts[1] + 86400 } } } }] } });
  const w0 = H.weekOf(mon); assert.deepStrictEqual(H.transformHist(y([1, 2, 3, 4, 5, 6])), { cur: 'THB', w0, c: [1, 2, 3, 3, 4, 6], d: [[w0 + 1, 0.5]] }); n++;   // สัปดาห์ที่หายใช้ราคาเดิม · แท่งสดทับแท่งสัปดาห์เดียวกัน
  assert.deepStrictEqual(H.transformHist(y([1, 90, 1.1, 1, 1, 1])).c.slice(0, 3), [1, 1, 1.1]); n++;
  assert.throws(() => H.transformHist(y([1, 2, 3, 4, 5, 6], { dataGranularity: '1mo' }))); assert.throws(() => H.transformHist({})); n += 2;
  ok(H.histTicker('PTT', 'TH') === 'PTT.BK' && H.histTicker('AAPL', 'US') === 'AAPL' && H.histTicker('~BTC') === 'BTC-USD' && H.histTicker('~NOPE') === null && H.histTicker('~CONSTRUCTOR') === null, 'แปลงชื่อเป็น ticker');
  const nyMon = Date.UTC(2024, 6, 1, 4) / 1000; ok(H.weekOf(nyMon - 18000 + 7200) === G.weekOfDate('2024-07-01'), 'เวลาออมแสงไม่หล่นไปสัปดาห์ก่อน');
  console.log(`✅ tools-test ผ่าน ${n} ข้อ`);
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
