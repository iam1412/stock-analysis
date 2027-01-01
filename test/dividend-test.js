#!/usr/bin/env node
'use strict';
// dividend-test.js — ประวัติปันผลและหน้า /all/dividend · ข้อมูลจำลองทั้งหมด ไม่แตะเน็ต
const assert = require('node:assert'), vm = require('node:vm');
const U = require('../tools/update-dividends.js'), P = require('../tools/dividend-page.js');
let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); }, eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
const T = '2027-01-01', ev = (from, to, f, days = ['03-05', '09-05']) => { const o = []; for (let y = from; y <= to; y++) days.forEach((d, i) => { const a = f(y, i); if (a) o.push([y + '-' + d, a]); }); return o; };

// readYahoo
const pay = (g, d) => ({ chart: { result: [{ meta: { dataGranularity: g, gmtoffset: 25200 }, events: { dividends: d } }] } });
eq(U.readYahoo(pay('1wk', { a: { date: Date.UTC(2026, 8, 4, 20) / 1000, amount: 2 }, b: { date: Date.UTC(2026, 2, 4) / 1000, amount: 1 }, c: { date: 1, amount: 0 } })), [['2026-03-04', 1], ['2026-09-05', 2]], 'เรียงวันที่ตามเวลาตลาด ตัดยอดศูนย์');
n++; assert.throws(() => U.readYahoo(pay('3mo', {})), /รายสัปดาห์/, 'ไม่รับข้อมูลรายไตรมาส');
n++; assert.throws(() => U.readYahoo({}), /payload/);

// analyze
const up = U.analyze(ev(2000, 2026, (y) => y - 1999), T);
eq([up.run, up.up, up.m, up.y.length, up.y[9], up.t, up.cut, up.hi], [20, 20, [3, 9], 10, 54, 54, undefined, undefined], 'จ่ายและเพิ่มทุกปี จำกัดที่ 20 ปี');
const gap = U.analyze(ev(2017, 2026, (y) => (y === 2022 ? 0 : 1)), T);
eq([gap.run, gap.up, gap.y[5]], [4, 0, 0], 'ปีที่ไม่จ่ายตัดความต่อเนื่อง');
ok(U.analyze(ev(2017, 2026, (y) => (y === 2026 ? 0.8 : 1)), T).cut === 1, 'ลดปันผล');
ok(U.analyze(ev(2017, 2026, (y) => (y === 2026 ? 3 : 1)), T).hi === 1, 'ปีล่าสุดสูงกว่าปกติ');
const Q = ['02-05', '05-05', '08-05', '11-05'], sp = U.analyze([...ev(2017, 2026, (y) => y - 2000, Q), ['2025-12-01', 500]], T);
eq([sp.up, sp.cut], [9, undefined], 'ก้อนพิเศษไม่ทำให้นับว่าลดปันผล');
eq(U.analyze(ev(2000, 2010, () => 1), T), null, 'เลิกจ่ายไปนานแล้วไม่อยู่ในไฟล์');
ok(U.problem({ A: 1 }, {}, 100, 6) && U.problem({ A: 1 }, { A: 1, B: 1 }, 100, 0) && U.problem({}, {}, 1, 0) && !U.problem({ A: 1 }, { A: 1 }, 100, 5), 'ข้อมูลหายต้องไม่เขียนไฟล์');

// rows / pass / row
const rep = (symbol, market, o = {}, x = {}) => ({ symbol, name: symbol + ' Co', quote: { price: 100, currency: market === 'TH' ? 'THB' : 'USD' }, metrics: { market, dividendYield: 5, mos: 20, pe: 10, ...o }, ...x });
const h = { last: 2026, d: { UP: { ...up, t: 5 }, LOW: { ...up, t: 1 }, CUT: { ...gap, t: 5, cut: 1 } } }, opt = { name: (r) => r.name, noPayout: (r) => r.symbol === 'REIT' };
const R = P.rows([rep('UP', 'TH'), rep('LOW', 'US', { dividendYield: 4 }), rep('CUT', 'TH', { pe: 25, dividendYield: 6 }), rep('REIT', 'TH', { dividendYield: 3 }), rep('NO', 'US', { dividendYield: 0 }), rep('DEAL', 'US', {}, { deal: {} })], h, opt), by = Object.fromEntries(R.map((x) => [x[0], x]));
eq(R.map((x) => x[0]), ['CUT', 'UP', 'LOW', 'REIT'], 'เรียงปันผลมากไปน้อย ไม่รวมหุ้นไม่จ่ายและหุ้นมีดีล');
eq([by.UP[6], by.CUT[6], by.REIT[6], by.CUT[11], by.LOW[7], by.LOW[9]], [50, 150, null, 'cp', null, 0], 'จ่ายจากกำไร ป้าย และประวัติไม่ครบ');
const F = P.FLOOR; eq(['run', 'up', 'high', 'value', ''].map((g) => R.filter((x) => P.pass(x, g, F)).map((x) => x[0]).join()), ['UP', 'UP', 'CUT,UP,LOW', 'CUT,UP,LOW', 'CUT,UP,LOW,REIT'], 'ตัวเลือก 4 แบบ');
const o = { amt: 100000, tax: P.TAX, last: 2026, mon: P.MON, bars: P.bars };
ok(P.row(by.UP, o).includes('฿4,500') && P.row(by.LOW, o).includes('฿3,400'), 'เงินหลังภาษี ไทย 10% สหรัฐ 15%');
ok(P.row(by.LOW, o).includes('ไม่มีข้อมูล') && P.row(by.CUT, o).includes('ลดปันผล') && P.row(by.UP, o).includes('20+ ปี'), 'ข้อมูลไม่มีต้องบอก และป้ายตรง');
ok(P.row(by.UP, o).includes('class="gflag th"') && P.row(by.LOW, o).includes('class="gflag us"'), 'ธงตรงกับตลาด');
const evil = by.UP.slice(); evil[1] = '<img src=x onerror=1>"'; ok(!P.row(evil, o).includes('<img') && P.row(evil, o).includes('&lt;img'), 'ชื่อบริษัทถูก escape');
ok((P.bars([0, 1, 0, 2], 2026).match(/<rect/g) || []).length === 3 && /ปี 2568 ไม่จ่าย/.test(P.bars([0, 1, 0, 2], 2026)) && !/2566/.test(P.bars([0, 1, 0, 2], 2026)), 'แท่งรายปีมีคำอ่าน ก่อนปีแรกที่จ่ายเว้นว่าง');

// ช่องเงินลงทุน: วางยอดจากแอปธนาคารแล้วต้องไม่คูณร้อย และพิมพ์จุดทศนิยมทีละตัวก็ต้องไม่เพี้ยน
{ const js = P.JS(2026), at = (k) => js.slice(js.indexOf('function ' + k + '('), js.indexOf('\n', js.indexOf('function ' + k + '('))), box = { value: '' }, c = vm.runInNewContext(`var $=function(){return box};${at('amt')};${at('amtShow')};({amt:amt,show:amtShow})`, { box });
  const put = (v) => { box.value = v; const a = c.amt(); c.show(); return [a, box.value, c.amt()]; };
  eq(['100,000.00', '฿1,234,567.89', '100000', '250 000 บาท', '', 'abc', '0'].map((v) => put(v)[0]), [100000, 1234567, 100000, 250000, 0, 0, 0], 'อ่านยอดที่วางได้ถูก');
  ok(['100,000.00', '฿1,234,567.89', '12', ''].every((v) => { const r = put(v); return r[0] === r[2]; }), 'จัดรูปแล้วค่าเท่าเดิม');
  box.value = ''; for (const ch of '100000.50') { box.value += ch; c.show(); } ok(c.amt() === 100000 && box.value === '100,000.50', 'พิมพ์ทีละตัว ' + box.value); }

// หน้าเว็บ และข้อมูลจริงในไฟล์
const pg = P.page(R, h, '1 ม.ค. 2570'); ok(!/undefined|NaN/.test(pg.body) && (pg.body.match(/data-g=/g) || []).length >= 4, 'หน้าไม่มีค่าว่าง'); new vm.Script(P.JS(2026)); n++; ok(/\(ADR\) อาจถูกหักอัตราอื่น/.test(pg.body), 'บอกว่าหุ้นต่างชาติในสหรัฐอัตราอาจต่าง');
const real = U.load(), ks = Object.keys(real.d);
ok(ks.length > 800 && ks.every((k) => { const v = real.d[k]; return v.y.length === U.YEARS && v.y.every((a) => a >= 0) && v.run <= U.CAP && v.up <= U.CAP && v.m.every((m) => m >= 1 && m <= 12); }), 'dividends.json รูปแบบครบ');
console.log('dividend-test ผ่าน ' + n + ' ข้อ');
