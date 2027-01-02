#!/usr/bin/env node
'use strict';
// funds-test.js — กองทุนลดหย่อนภาษี: แปลงข้อมูลดิบ กันข้อมูลหาย กุญแจไม่รั่ว และหน้าเว็บ · ข้อมูลจำลองทั้งหมด ไม่แตะเน็ต
const assert = require('node:assert'), vm = require('node:vm');
const F = require('../tools/fetch-funds.js'), P = require('../tools/fund-pages.js');
let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); }, eq = (a, b, m) => { n++; assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m); };

const prof = (c, o = {}) => ({ proj_id: 'M1', proj_abbr_name: 'K-TEST/A RMF', proj_name_th: 'กองทุนทดสอบ', proj_name_en: 'Test', comp_name_th: 'บริษัทหลักทรัพย์จัดการกองทุน ทดสอบ จำกัด (มหาชน)', policy_desc: 'ตราสารทุน', invest_country_flag: '3', fund_class_name: c, regis_date: '2020-01-02', ...o });
const spec = (c, s) => ({ proj_id: 'M1', fund_class_name: c, spec_code: s });
const D = '2026-11-30', perf = (c, t, r, v, d = D) => ({ fund_class_name: c, start_date: d, performance_type_desc: t, reference_period: r, performance_value: v });
const fee = (c, t, a, r, d = D) => ({ fund_class_name: c, start_date: d, fee_type_desc: t, actual_value: a, rate: r });
const FUND = 'ผลตอบแทนกองทุนรวม';
const raw = {
  fees: [fee('main', 'รวม (Total Fee)', '1.5', '2.14'), fee('main', 'จัดการ (Management Fee)', 0, 1), fee('main', 'รับซื้อคืน (Back-end)', null, ''), fee('main', 'ออก (SWITCHING OUT)', 200, 200), fee('main', 'รวม (Total Fee)', '9', '9', '2026-10-31')],
  perf: [perf('main', FUND, '1 year', '-1.25'), perf('main', FUND, '3 years', ''), perf('main', FUND, '2025', '1,000.5'), perf('main', 'ผลตอบแทนตัวชี้วัด', '1 year', 0), perf('main', FUND, '5 years', 7, '2026-10-31'), perf('other', FUND, '1 year', 99)],
  risk: [{ start_date: D, risk_spectrum: 'RS6', risk_spectrum_desc: 'หุ้น' }], alloc: [{ start_date: D, asset_seq: 1, asset_name: 'หุ้น', asset_ratio: 98 }], top5: [{ start_date: D, asset_seq: 1, asset_name: '<b>PTT</b>', asset_ratio: 9 }],
  min: [{ fund_class_name: 'main', start_date: D, minimum_sub: 0, minimum_sub_cur: 'THB' }], urls: [{ fund_class_name: 'main', as_of_date: D, pdf_factsheet: 'javascript:alert(1)' }],
  port: [{ period: 202606, as_of_date: '2026-06-30', assetliab_id: '101', isin_code: 'TH1', issue_code: 'OLD', percent_nav: 5 }, { period: 202609, as_of_date: '2026-09-30', assetliab_id: '101', isin_code: 'TH2', issue_code: 'PTT ', percent_nav: 4.444 }, { period: 202609, as_of_date: '2026-09-30', assetliab_id: '101', isin_code: 'US1', issue_code: 'AAPL', percent_nav: 9 }],
};
const f = F.compact('M1', [prof('main'), prof('plain')], [spec('main', 'RMF'), spec('main', 'IND')], raw), c = f.cls[0];

// ── แปลงข้อมูล: ว่าง = null ไม่ใช่ 0 · ใช้เฉพาะเอกสารล่าสุด ──
eq([f.s, f.amc, f.t, f.at, f.idx, f.risk], ['K-TEST-A-RMF', 'ทดสอบ', ['RMF'], 'th', true, 6], 'ข้อมูลหลัก');
eq(f.cls.map((x) => x.c), ['main'], 'หน่วยที่ไม่มีสิทธิลดหย่อนไม่ถูกนับ');
eq(c.fee, { total: [1.5, 2.14], mgmt: [0, 1], back: [null, null], swout: [200, 200] }, 'ค่าธรรมเนียม: ว่าง = null · 0 = 0 · ไม่ปนเดือนเก่า');
eq(c.perf.f, { '1y': -1.25, 2025: 1000.5 }, 'ผลตอบแทน: ช่องว่างหายไป ไม่กลายเป็น 0 และไม่เติมจากเอกสารเก่า'); eq(c.perf.b, {}, 'ผลตอบแทน 0 พอดี = ช่องว่าง ไม่ใช่ 0%');
ok(F.compact('M1', [prof('main')], [spec('main', 'RMF')], { ...raw, stat: [{ fund_class_name: 'main', start_date: D, maximum_drawdown: 0, sharpe_ratio: 0, tracking_error: 0 }] }).cls[0].mdd === null, 'ค่าความเสี่ยง 0 พอดีในกองหุ้น = ช่องว่าง');
ok(c.pdf === null, 'ลิงก์เอกสารรับเฉพาะ https'); eq(c.min, [0, 'THB'], 'ซื้อขั้นต่ำ 0');
eq(f.port, { at: '2026-09-30', th: [['PTT', 4.44]] }, 'หุ้นไทยจากไตรมาสล่าสุดเท่านั้น');
{ const a = F.compact('M1', [prof('main')], [spec('main', 'RMF')], raw), b = F.compact('M1', [prof('main')], [spec('main', 'RMF')], { ...raw, perf: [...raw.perf].reverse(), fees: [...raw.fees].reverse() }); ok(raw.perf.length > 1 && JSON.stringify(a) === JSON.stringify(b), 'ต้นทางสลับลำดับแถว ไฟล์ที่ได้ต้องเหมือนเดิม'); }
ok(F.compact('M1', [prof('main')], [spec('main', 'SSF')], raw) === null, 'กองที่ไม่ใช่ RMF/Thai ESG = ไม่เก็บ');
ok(F.compact('M1', [prof('main')], [spec('main', 'TESG')], {}).cls[0].fee.total === undefined, 'ไม่มีข้อมูลดิบเลยก็ไม่พัง');
eq([F.num(''), F.num(null), F.num('0'), F.num('x'), F.text('-'), F.text('N/A')], [null, null, 0, null, null, null], 'num / text');
eq(F.navOf([{ fund_class_name: 'main', nav_date: '2026-12-29', last_val: 10, net_asset: 5.4 }, { fund_class_name: 'main', nav_date: '2026-12-30', last_val: 0, net_asset: 0 }, { fund_class_name: 'x', nav_date: '2026-12-30', last_val: 1 }], ['main']), { main: ['2026-12-29', 10, 5] }, 'NAV 0 = ยังไม่ส่ง ใช้วันก่อน');

// ── กองหุ้นต่างประเทศ: จ่ายปันผล ขายคืนอัตโนมัติ เน้นหุ้นปันผล ──
{ const q = (o) => ({ proj_id: 'X', proj_abbr_name: 'X', fund_class_name: 'main', policy_desc: 'ตราสารทุน', invest_country_flag: '1', proj_retail_type: 'R', proj_name_th: 'กองทดสอบ', ...o }), w = (o, codes = [], d) => F.payoutOf(q(o), new Set(codes), d);
  eq([w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล' }), w({ fund_class_detail: 'ชนิดรับซื้อคืนอัตโนมัติ' }), w({}, [], { dividend_policy: 'Y' }), w({ feederfund_master_fund: 'Global Dividend Fund' }), w({ fund_class_detail: 'ชนิดสะสมมูลค่า', proj_name_en: 'Equity Income' }), w({ proj_abbr_name: 'M-JEPQ' })], ['DIV', 'RED', 'DIV', 'HD', 'HD', 'RED'], 'วิธีจ่ายของหน่วย');
  eq([w({}), w({ fund_class_detail: 'ชนิดสะสมมูลค่า' }), w({ fund_class_detail: 'ชนิดผู้ลงทุนสถาบันและจ่ายเงินปันผล' }), w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล สำหรับนิติบุคคล (ID)' }), w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล' }, ['SSF']), w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล', invest_country_flag: '3' }), w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล', proj_retail_type: 'A' }), w({ fund_class_detail: 'ชนิดจ่ายเงินปันผล', fund_class_name: 'X-USD-D' })], ['EQ', 'EQ', null, null, null, 'DIV', null, null], 'กองทั่วไป = EQ · หน่วยสถาบัน นิติบุคคล SSF กองที่ไม่ขายคนทั่วไป และหน่วยดอลลาร์ = ไม่เก็บ');
  eq([w({ policy_desc: 'ผสม' }), w({ proj_term_flag: 'Y' }), w({ fund_class_detail: 'ชนิด F', fund_class_description: 'สำหรับผู้ลงทุนที่เป็นกองทุนรวม และ/หรือกองทุนส่วนบุคคล' }), w({ fund_class_detail: 'ชนิดครบเงื่อนไขทางภาษี(สะสมมูลค่า)' }), w({ proj_name_th: 'กองทดสอบเพื่อการออม' })], Array(5).fill(null), 'ไม่ใช่กองหุ้น มีกำหนดอายุ หน่วยของกองทุนด้วยกัน หรือปิดรับเงินใหม่ = ไม่เก็บ');
  { const codes = (c) => new Set(c === 'R' ? ['RMF'] : []), qs = [q({ fund_class_name: 'R' }), q({ fund_class_name: 'A' })]; eq([F.kindsOf(qs, codes, () => null), F.kindsOf(qs.slice(1), codes, () => null)], [{ R: 'RMF' }, { A: 'EQ' }], 'กองที่มีหน่วยลดหย่อนเก็บเฉพาะหน่วยลดหย่อน');
    const e = (t, at, y) => ({ t: [t], at, cls: [{ perf: { f: y ? { '1y': 1 } : { '3m': 1 } } }] }), nav = (m) => ({ a: ['d', 1, m * 1e6] });
    eq([F.wanted(e('EQ', 'th', 1), nav(100)), F.wanted(e('EQ', 'th', 1), nav(99)), F.wanted(e('EQ', 'th', 1), nav(60), true), F.wanted(e('EQ', 'th', 1), nav(49), true), F.wanted(e('EQ', 'out', 0), nav(900)), F.wanted(e('DIV', 'out', 0), {}), F.wanted(e('DIV', 'th', 1), nav(9)), F.wanted(e('RMF', 'th', 0), {})], [true, false, true, false, false, true, false, true], 'เกณฑ์ขนาดและอายุของกองหุ้นทั่วไป'); }
  eq([w({ fund_class_detail: 'ชนิดจ่ายเงินปันผลสำหรับบุคคลธรรมดาและนิติบุคคล' }), w({ fund_class_detail: 'ชนิดรับซื้อคืนอัตโนมัติและไม่มีสิทธิประโยชน์ประกัน' })], ['DIV', 'RED'], 'คนทั่วไปซื้อได้');
  const pay = (d, v, n = 'X-D') => ({ proj_id: 'X', class_abbr_name: n, dividend_date: d + ' 00:00:00', dividend_value: v });
  eq(F.paidOf([pay('2026-03-01', 0.1), pay('2026-03-01', 0.1), pay('2026-09-01', 0.2), pay('2026-01-01', 9), pay('2026-05-01', 9, 'X-A'), pay('2027-02-01', 9)], 'X', 'X-D', '2027-01-01'), [['2026-09-01', 0.2], ['2026-03-01', 0.1]], 'ปันผล 12 เดือน: ไม่นับซ้ำ ไม่ปนหน่วยอื่น');
  eq(F.opened([{ id: 'X', t: ['DIV', 'RED'], cls: [{ c: 'D', t: 'DIV' }, { c: 'R', t: 'RED' }] }, { id: 'Y', t: ['RED'], cls: [{ c: 'R', t: 'RED' }] }, { id: 'Z', t: ['RMF'], cls: [{ c: 'main', t: 'RMF' }] }], { X: { D: ['2026-12-30', 1, 1] } }).map((x) => [x.id, x.t]), [['X', ['DIV']], ['Z', ['RMF']]], 'หน่วยที่ยังไม่เปิดขายไม่แสดง');
  eq(F.keep([['S', 9e7], ['B', 2e8]].map(([id]) => ({ id, at: 'out', t: ['DIV', 'EQ'], cls: [{ c: 'D', t: 'DIV', perf: { f: {} } }, { c: 'A', t: 'EQ', perf: { f: { '1y': 1 } } }] })), { S: { A: ['2026-12-30', 1, 9e7] }, B: { A: ['2026-12-30', 1, 2e8] } }).map((x) => [x.id, x.t]), [['B', ['EQ']]], 'หน่วยปันผลยังไม่เปิดขาย = ใช้เกณฑ์กองหุ้นทั่วไป');
  const g = { ...f, id: 'G', s: 'G-D', a: 'G-D', t: ['DIV'], at: 'out', cls: [{ ...c, t: 'DIV', paid: [['2026-09-01', 0.5]] }] }, z = P.pages([g], { G: { main: ['2026-12-30', 10, 1e9] } }, new Set()), h = z.funds[0].body;
  ok(/5\.00% ของราคาล่าสุด/.test(h) && /ลดหย่อนภาษีไม่ได้/.test(h) && !/คำนวณสิทธิและวันที่ขายได้/.test(h) && /data-l="ปันผล 12 เดือน">5\.00%/.test(z.hubs.find((x) => x.href === '/funds/foreign-dividend').body), 'หน้ากองปันผล: ยอดจ่ายจริงและไม่มีเงื่อนไขลดหย่อน');
  ok(P.toolData([g], { G: { main: ['2026-12-30', 10, 1e9] } })[0][22] === 5, 'ปันผล 12 เดือนในเครื่องมือ'); }

// ── กันข้อมูลหายทับชุดเดิม ──
const many = Array.from({ length: 10 }, (_, i) => ({ ...f, id: 'M' + i, s: 'S' + i })), navs = Object.fromEntries(many.map((x) => [x.id, { main: ['2026-12-29', 10 + 1 / 3, 1e9] }]));
eq(F.guard(many, many, navs), [], 'ชุดปกติผ่าน');
ok(F.guard(many.slice(0, 8), many, navs).length === 1 && F.guard(many, many, {}).length === 1 && F.guard([], null, null).length > 0, 'กองหาย NAV หาย หรือว่าง = ไม่บันทึก');
{ // P4: ราคาเก่า ราคาหาย
  const ids = many.map((x) => x.id || x.s), at = (d) => Object.fromEntries(ids.map((id, i) => [id + i, { main: [d, 10, 5] }]));
  ok(!F.guard(many, many, at('2026-12-24'), '2027-01-04').length && /median nav date 2026-12-20/.test(F.guard(many, many, at('2026-12-20'), '2027-01-02').join()), 'NAV เก่าเกิน 5 วันทำการ = ไม่บันทึก');
  eq(F.carry({ A: { x: ['2026-12-30', 2, 1] } }, { A: { x: ['2026-12-29', 1, 1], y: ['2026-12-28', 3, 1] }, B: { m: ['2026-12-29', 4, null] }, OLD: { m: ['2026-11-01', 4, 1] }, GONE: { m: ['2026-12-29', 4, 1] } }, { A: ['x', 'y'], B: ['m'], OLD: ['m'] }, '2027-01-02'),
    { A: { x: ['2026-12-30', 2, 1], y: ['2026-12-28', 3, 1] }, B: { m: ['2026-12-29', 4, null] } }, 'ไม่มีราคารอบนี้ = ใช้ราคาเดิมพร้อมวันที่เดิม · เก่าเกิน 30 วันหรือไม่อยู่ในรายชื่อแล้ว = ตัดออก');
}
ok(F.guard(many.map((x) => ({ ...x, s: 'A' })), many, navs).length === 1, 'ที่อยู่ซ้ำ = ไม่บันทึก');
eq(JSON.parse(F.dump(many)), JSON.parse(JSON.stringify(many)), 'dump อ่านกลับได้'); eq(JSON.parse(F.dumpNav(navs)), JSON.parse(JSON.stringify(navs)), 'dumpNav อ่านกลับได้');

// ── กองไทยที่ลงทุนใน JEPQ ──
{ const q = (c, o = {}) => ({ proj_id: 'J1', fund_class_name: c, proj_abbr_name: 'J', proj_name_en: 'X Nasdaq Equity Premium Income', comp_name_th: 'บริษัทหลักทรัพย์จัดการกองทุน ทดสอบ จำกัด', ...o }), fe = (c, v, d = '2026-11-30') => ({ proj_id: 'J1', fund_class_name: c, start_date: d, fee_type_desc: 'Total Fee', actual_value: v });
  const J = F.jepqOf([q('J-R', { fund_class_detail: 'ชนิดขายคืนหน่วยลงทุนอัตโนมัติ', exchange_rate_protection_policy: 'ไม่ป้องกัน' }), q('J-D', { fund_class_detail: 'ชนิดจ่ายเงินปันผล', exchange_rate_protection_policy: 'ป้องกัน' }), q('J-A', { fund_class_detail: 'ชนิดสะสมมูลค่า' }), q('main'), q('J-0'), q('J-Z', { proj_name_en: 'Other' })], [fe('J-R', '9', '2026-10-31'), fe('J-R', '1.2'), fe('J-D', '1'), fe('J-A', '1'), fe('main', '1'), fe('J-0', '0'), fe('J-Z', '1')], []);
  eq(J.map((x) => [x.c, x.kind, x.fx, x.fee]), [['J', null, null, 1], ['J-A', 'acc', null, 1], ['J-D', 'div', 1, 1], ['J-R', 'red', 0, 1.2]], 'วิธีจ่าย ค่าเงิน ค่าใช้จ่ายล่าสุด · ไม่มีค่าใช้จ่ายจริงหรือกองหลักอื่น = ไม่เก็บ');
  const real = require('../funds-jepq.json'), txt = require('fs').readFileSync(require('path').join(__dirname, '../funds-jepq.json'), 'utf8'); ok(F.dumpJepq(real) === txt, 'รูปแบบ funds-jepq.json ตรงกับที่ตัวดึงเขียน');
  ok(real.master.y > 3 && real.master.y < 25 && real.funds.length >= 5 && real.funds.every((x) => x.c && x.amc && x.fee > 0 && x.fee < 5 && ['red', 'div', 'acc', null].includes(x.kind)) && real.funds.some((x) => x.kind === 'red') && new Set(real.funds.map((x) => x.c)).size === real.funds.length, 'ข้อมูลจริงอยู่ในช่วงที่เป็นไปได้'); }

// ── กองไหนถือหุ้นตัวนี้ ──
{ const g = (s, at, th, o = {}) => ({ s, a: s, amc: 'ก', t: ['EQ'], pol: 'ตราสารทุน', at: 'th', port: th && { at, th }, ...o }), Q = '2026-09-30';
  const H = P.holders([g('A', Q, [['PTT', 2], ['X<', 0]]), g('B', Q, [['PTT', 9.5]], { t: ['RMF'], a: 'B <i>' }), g('OLD', '2026-03-31', [['PTT', 50]]), g('NO', Q, null), g('E', Q, []), ...Array.from({ length: 22 }, (_, i) => g('M' + String(i).padStart(2, '0'), Q, [['BIG', 1]]))]);
  eq([H.at, H.of, H.by.get('PTT').map(([f, v]) => [f.s, v])], [Q, 24, [['B', 9.5], ['A', 2]]], 'ไม่นับพอร์ตที่เก่ากว่าสองไตรมาส เรียงมากไปน้อย');
  { const M = P.holders([g('N', Q, [['PTT', 1]]), g('P', '2026-06-30', [['PTT', 3], ['AOT', 1]]), g('SOLD', Q, [['AOT', 2]])]), x = P.holdersHtml('PTT', M);
    ok(/มี 2 กองถือ PTT ตามข้อมูลล่าสุดของแต่ละกอง จาก 3 กอง/.test(x) && (x.match(/ข้อมูล 30 มิ\.ย\. 2569/g) || []).length === 1 && !x.includes('SOLD'), 'ช่วงเปลี่ยนไตรมาส: กองที่ยังไม่ส่งไม่หาย กองที่ขายหมดแล้วหลุดออก'); }
  const a = P.holdersHtml('PTT', H), b = P.holdersHtml('BIG', H), c = (s, r) => (s.match(r) || []).length;
  ok(/มี 2 กองถือ PTT ณ 30 ก\.ย\. 2569 จาก 24 กอง/.test(a) && a.includes('B &lt;i&gt;') && a.includes('RMF · บลจ. ก') && a.includes('หุ้นไทย · บลจ. ก') && !a.includes('<details'), 'ข้อความ ประเภทกอง และหนีอักขระ');
  ok(c(b, /href="\/funds\/M/g) === 20 && /ดูอีก 15 กอง/.test(b) && /แสดง 20 กองแรกจาก 22 กอง/.test(b), 'แสดง 5 แล้วกางได้ถึง 20');
  ok(P.holdersHtml('ZZZ', H) === '' && P.holdersHtml('PTT', P.holders([])) === '' && /ไม่ถึง 0\.01%/.test(P.holdersHtml('X<', H)), 'ไม่มีกองถือ = ไม่มีกล่อง · สัดส่วนที่ปัดแล้วเป็นศูนย์');
  const real = P.holders(require('../funds.json')); ok(real.of > 200 && real.by.get('PTT').length > 50 && real.by.get('PTT').every(([, v]) => v >= 0 && v < 40), 'ข้อมูลจริงใช้ได้'); }

(async () => {
  // ── ตัวเรียก API ──
  const KEY = 'secret-key-123', res = (status, body, h = {}) => ({ ok: status < 300, status, headers: { get: (k) => h[k] }, json: async () => body, text: async () => String(body) });
  const mk = (list) => { const seen = [], waits = []; return { seen, waits, api: F.client(KEY, { gap: 0, wait: async (ms) => void waits.push(ms), fetch: async (u, o) => { seen.push([u, o]); const x = list.shift(); if (x instanceof Error) throw x; return x; } }) }; };
  let m = mk([res(429, '', { 'retry-after': '7' }), res(200, { items: [1], next_cursor: 'a b' }), res(204), res(200, { items: [9] })]);
  eq(await m.api.all('x?y=1'), [1], 'รอแล้วลองใหม่ ต่อหน้าถัดไป และ 204 = จบ');
  ok(m.waits.some((w) => w > 6500 && w <= 7000) && m.seen[2][0].endsWith('next_cursor=a%20b') && m.seen.every(([u, o]) => !u.includes(KEY) && o.headers['Ocp-Apim-Subscription-Key'] === KEY), 'กุญแจอยู่ใน header ไม่อยู่ในที่อยู่');
  m = mk([...Array.from({ length: 8 }, () => res(429, '', { 'retry-after': '1' })), res(200, { items: [5] })]); eq(await m.api.all('x'), [5], 'โดนจำกัดหลายครั้งติดกันยังไม่ล้ม');
  ok(m.waits.at(-1) > 60e3, 'ยิ่งโดนซ้ำยิ่งรอนานขึ้น');
  m = mk(Array.from({ length: 12 }, () => res(429, ''))); await assert.rejects(m.api.all('x'), /HTTP 429 x gave up/); n++;
  m = mk([res(429, '', { 'retry-after': '20' }), res(200, { items: [1] }), res(200, { items: [2] })]); await m.api.all('a'); await m.api.all('b');
  ok(m.waits.at(-1) > 19e3, 'คำขออื่นหยุดรอด้วย');
  m = mk([res(400, 'bad ' + KEY)]); await assert.rejects(m.api.all('x'), (e) => !e.message.includes(KEY) && /HTTP 400/.test(e.message)); n++;
  m = mk(Array.from({ length: 5 }, () => new Error(KEY))); await assert.rejects(m.api.all('x'), (e) => !e.message.includes(KEY)); n++;
  m = mk([res(200, { items: [1], next_cursor: 'a' }), res(200, { items: [1], next_cursor: 'a' })]); await assert.rejects(m.api.all('x'), /cursor repeats/); n++;
  m = mk([res(200, {})]); await assert.rejects(m.api.all('x'), /no items/); n++;

  // ── หน้าเว็บจากข้อมูลจำลอง ──
  const two = { ...f, id: 'M9', s: 'ZERO', a: 'ZERO <x>', cls: [{ ...c, fee: {}, perf: { f: {}, b: {}, g: {}, sf: {}, sb: {} } }], port: null, top: [], alloc: [], risk: null };
  const out = P.pages([...many, two], navs, new Set(['PTT'])), html = out.funds[0].body, none = out.funds[10].body;
  eq(out.hubs.map((h) => h.href), ['/funds', '/funds/rmf', '/funds/thai-stocks', '/funds/all'], 'หมวดที่ไม่มีกองไม่มีหน้า'); ok(out.funds.length === 11 && P.pages([], {}, new Set()).hubs.length === 0, 'จำนวนหน้า · ไม่มีข้อมูล = ไม่มีหน้า');
  ok(/ต่อปี หักจากราคาต่อหน่วยแล้ว/.test(html) && !/ต่อปี หักจากราคาต่อหน่วยแล้ว/.test(none), 'ไม่มีค่าใช้จ่ายรวม = ไม่มีคำต่อท้าย (F12)');
  ok([...out.hubs, ...out.funds].every((p) => p.date === '' || /^20\d\d-\d\d-\d\d$/.test(p.date)) && out.funds[0].date === [f.fact, c.at, f.port && f.port.at, ...Object.values(navs[many[0].id] || {}).map((x) => x[0])].filter(Boolean).sort().pop() && P.pages([{ ...two, fact: null, cls: [{ ...two.cls[0], at: null }] }], {}, new Set()).funds[0].date === '', 'วันที่ของหน้ากองมาจากข้อมูล ไม่มีวันที่ = ว่าง (F13)');
  { // เบราว์เซอร์คืนค่าเมนูบริษัทหรือคำค้นหลังโหลดซ้ำ → รายชื่อต้องกรองตามนั้น (F7)
    const go = async (qv, mv) => {
      const el = (o = {}) => ({ value: '', hidden: false, textContent: '', addEventListener() {}, getAttribute: () => '', ...o }), ids = { fq: el({ value: qv }), fsort: el({ value: 'z-', selectedIndex: 0 }), fmore: el(), fn: el(), list: el() };
      const box = el({ getAttribute: (k) => (k === 'data-src' ? '/x' : ''), firstElementChild: {}, insertBefore() {} }), sel = el({ value: mv, getAttribute: () => 'm' });
      const rows = [['AAA', 'aaa', 'ก', 'หนึ่ง', 6, [1, 1, 1, 1, 1], 'EQ', 'p', 'th', ''], ['BBB', 'bbb', 'ข', 'สอง', 6, [1, 1, 1, 1, 1], 'EQ', 'p', 'th', '']];
      let n = 0; new Function('document', 'window', 'fetch', P.LIST_JS)({ getElementById: (i) => ids[i], querySelector: () => box, querySelectorAll: (s) => (s === 'select[data-k]' ? [sel] : []) }, { addEventListener() {} }, () => { n++; return Promise.resolve({ ok: true, json: () => rows }); });
      await new Promise((r) => setTimeout(r, 5)); return [n, (box.innerHTML || '').includes('AAA'), (box.innerHTML || '').includes('BBB')];
    };
    eq([await go('', ''), await go('', 'สอง'), await go('aaa', '')], [[0, false, false], [1, false, true], [1, true, false]], 'ตัวกรองที่เบราว์เซอร์คืนค่ามีผลทันที'); }
  { // แถวใน HTML กับแถวที่เบราว์เซอร์สร้างจาก JSON ต้องเหมือนกัน
    const src = P.LIST_JS.slice(P.LIST_JS.indexOf('var norm='), P.LIST_JS.indexOf('function load()')), row = (pay) => new Function('pay', src + ';return row')(pay), real = P.join(require('../funds.json'), require('../funds-nav.json')).slice(0, 150);
    for (const l of [{}, { pay: 1 }]) for (const g of [...real, ...P.join([two], navs)]) { const x = JSON.parse(JSON.stringify(P.rowOf(g, l))); eq(row(l.pay ? '1' : '')(x), P.rowHtml(x, l), 'แถวสองทางเหมือนกัน ' + g.s); } }
  { const G = require('../tools/fund-groups.js').groupsOf, g = (n, at = 'out', o = {}) => G({ pol: 'ตราสารทุน', n, at, ...o });
    eq([g('หุ้นไทย', 'th'), g('X', 'out', { master: 'iShares Core S&P 500 ETF' }), g('Emerging Markets ex China'), g('Asia Pacific ex Japan'), g('US China Equity'), g('Vietnam Equity'), g('Indonesia Fund'), g('Latin America Fund'), g('Global Technology'), g('Healthcare Innovators'), g('Global Biotechnology'), g('ทองคำ', 'out', { pol: 'ทรัพย์สินทางเลือก' }), g('Nuclear Energy'), g('Nuclear Technologies'), g('Bharata', 'out', { master: 'Nippon India Equity Fund' }), g('ASEAN Equity', 'mix'), g('Vietnam Equity', 'mix')], [['th'], ['us'], ['asia'], ['asia'], ['asia'], ['vietnam'], ['asia'], ['asia'], ['world', 'tech'], ['health'], ['world', 'health'], [], [], [], ['india'], ['asia'], []], 'หมวดประเทศและธีม · ไม่ชัด = ไม่จัด'); }
  { const fs = require('fs'), path = require('path'), src = new Set([...out.hubs, ...out.funds].flatMap((p) => [...(p.hd + p.body).matchAll(/src="(\/static\/img\/[^"]+)"/g)].map((m) => m[1])));
    ok(src.size > 8 && [...src].every((x) => fs.existsSync(path.join(__dirname, '..', x))), 'รูปในหน้ากองทุนมีไฟล์จริงทุกรูป');
    ok(out.hubs[0].body.includes('href="/funds/rmf"') && ['/tools/taxfund', '/tools/fundcompare', '/tools/stockfund', '/tools/jepq', '/knowledge/funds'].every((h) => out.hubs.every((p) => p.body.includes(`href="${h}"`))), 'เมนูหน้ารวมครบทุกเครื่องมือ'); }
  ok(/200 บาท/.test(html) && !/200\.00%/.test(html), 'ค่าสับเปลี่ยน 200 = บาทต่อรายการ ไม่ใช่ 200%');
  ok(/−1\.25%/.test(html) && /href="\/PTT"/.test(html) && /10\.3333/.test(html), 'ผลตอบแทน ลิงก์หุ้น และราคา');
  { const no = { f: {}, b: {}, g: {}, sf: {}, sb: {} }, z = P.pages([{ ...f, cls: [{ ...c, c: 'Q-SW', perf: no }, { ...c, c: 'Q-N' }] }], { [f.id]: { 'Q-SW': ['2026-12-29', 10, 9e9], 'Q-N': ['2026-12-29', 10, 1e6] } }, new Set()).funds[0]; ok(!z.noindex && /แต่หน่วย [^<]*N มีแล้ว/.test(z.body), 'หน่วยใหญ่ไม่มีผลตอบแทนแต่หน่วยอื่นมี = บอกหน่วยนั้น ไม่ซ่อนหน้า'); }
  ok(out.funds[10].noindex && /content="noindex,follow"/.test(out.funds[10].head) && !out.funds[0].noindex && !out.funds[0].head, 'กองที่ไม่มีผลตอบแทนเลยไม่ให้ Google เก็บ กองอื่นไม่เปลี่ยน');
  ok(/fgap">ไม่มีข้อมูล: [^<]*ค่าใช้จ่ายรวมที่เก็บจริง[^<]*ผลตอบแทน 1 ปี</.test(none) && /fgap">ไม่มีข้อมูล: เคยลดลงลึกสุด, เวลาที่ใช้ฟื้นกลับ/.test(none) && !/<th scope="row">[^<]*<\/th>(<td class="num"><span class="fno">ไม่มีข้อมูล<\/span><\/td>)+<\/tr><tr><th scope="row">[^<]*<\/th>(<td class="num"><span class="fno">ไม่มีข้อมูล<\/span><\/td>)+<\/tr>/.test(none) && !/ZERO <x>/.test(none + out.hubs[0].body), 'ช่องว่างแสดง "ไม่มีข้อมูล" และหนีอักขระ');

  { const z = P.pages([{ ...f, cls: [{ ...c, fee: { total: [0, 2], mgmt: [1.6, 1.6] } }] }], {}, new Set()); ok(!/รวมทุกอย่าง ต่อปี<\/th><td class="num">0\.00%/.test(z.funds[0].body) && z.hubs[0].data[1][0][5][1] === null, 'ค่าใช้จ่ายรวม 0 = ยังไม่สรุป ไม่ใช่ถูกที่สุด'); }

  // ── หน้าเว็บจากข้อมูลจริงในคลัง ──
  const TP_TRY = ['SCBRMS50', 'SCBRMS-P500', 'K-GDRMF', 'KFS100RMF'], CMP = require('../tools/tool-pages.js').TOOLS.find((t) => t.slug === 'fundcompare'), CMP_IDS = [...CMP.try.flatMap(([, q]) => (new URLSearchParams(q).get('f') || '').split(',')), ...CMP.form.match(/data-k="f" value="([^"]+)"/)[1].split(',')].filter(Boolean);
  const real = require('../funds.json'), rn = require('../funds-nav.json'), R = P.pages(real, rn, new Set(['PTT'])), all = [...R.hubs, ...R.funds];
  eq(F.guard(real, null, rn), [], 'funds.json ผ่านเกณฑ์เดียวกับตอนดึง');
  for (const p of all) {
    const t = [p.title, p.desc, p.lead, p.body].join('\n').replace(/data-pdf="[^"]*"/g, '').replace(/<script>[\s\S]*?<\/script>/g, '');
    const hit = /undefined|NaN|\[object|ก\.ล\.ต|sec\.or\.th|คณะกรรมการกำกับ|\bnull\b/.exec(t); ok(!hit, `${p.href}: ${hit && hit[0]}`);
    const wide = [...t.matchAll(/([\d.]+)%<\/td>/g)].find((x) => +x[1] >= 1000); ok(!wide, `${p.href}: ${wide && wide[0]}`);
  }
  { const D = P.toolData(real), hrefs = new Set(R.funds.map((p) => p.href)); ok(D.length === real.reduce((s, f) => s + f.cls.length, 0) && new Set(D.map((x) => x[0])).size === D.length && D.every((x) => /^[A-Z0-9-]{1,40}$/.test(x[0]) && x[1] && hrefs.has(x[13]) && (x[9] === null || x[9] > 0) && (x[10] === null || x[10] < 20)), 'รายชื่อกองของเครื่องมือ: รหัสไม่ซ้ำ ลิงก์มีจริง ค่าใช้จ่าย 0 = ไม่มีข้อมูล'); ok(TP_TRY.every((id) => D.some((x) => x[0] === id && x[6][5] != null)), 'คู่ตัวอย่างมีผลตอบแทนจริง'); ok(CMP_IDS.length >= 8 && CMP_IDS.every((id) => D.some((x) => x[0] === id)), 'ตัวอย่างหน้าเทียบกองทุนมีจริง'); const bad = R.funds.flatMap((p) => [...p.body.matchAll(/fundcompare\?f=([^"]+)/g)].flatMap((m) => m[1].split(','))).filter((id) => !D.some((x) => x[0] === id)); ok(!bad.length, 'ลิงก์เทียบจากหน้ารายกองชี้กองที่มีจริง ' + bad[0]); }
  ok(new Set(all.map((p) => p.href)).size === all.length && !R.funds.some((p) => R.hubs.some((h) => h.href.toLowerCase() === p.href.toLowerCase())), 'ที่อยู่ไม่ซ้ำและไม่ชนหน้ารวม');
  ok(all.every((p) => !/กุญแจ|Subscription-Key/i.test(p.body)), 'ไม่มีเรื่องกุญแจในหน้า'); new vm.Script(P.LIST_JS); n++;
  console.log(`funds-test: ${n} ผ่าน · ${real.length} กอง`);
})().catch((e) => { console.error('✗ ' + (e.stack || e)); process.exit(1); });
