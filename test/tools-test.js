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

// เปิดหน้าเครื่องมือจริง (ฟอร์ม + ui.js) ใน DOM จำลองเล็กๆ ไม่แตะเน็ต · at = ท้ายที่อยู่ เช่น '?bk=GSB' หรือ '#bk=GSB'
const openTool = async (TP, slug, at = '', stocks = [], today = null) => {
  const html = TP.toolPage(TP.TOOLS.find((t) => t.slug === slug), 'a.js', {}).body, attr = (x, k) => (new RegExp(` ${k}="([^"]*)"`).exec(x) || [])[1];
  const el = (o = {}) => { const kid = {}, on = {}, e = { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, innerHTML: '', textContent: '', value: '', hidden: false, isConnected: true, on, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, appendChild() {}, insertAdjacentHTML() {}, scrollIntoView() {}, focus() {}, getBoundingClientRect: () => ({ top: 0, left: 0, width: 600, height: 300 }), addEventListener: (k, f) => { (on[k] = on[k] || []).push(f); }, querySelector: (q) => (kid[q] = kid[q] || el()), querySelectorAll: () => [], closest: (q) => (kid[q] = kid[q] || el()), ...o }; ['children', 'firstChild', 'lastChild', 'firstElementChild', 'parentNode'].forEach((k) => Object.defineProperty(e, k, { get: () => (kid[k] = kid[k] || (k === 'children' ? [el(), el(), el()] : el())) })); return e; };
  const data = (x) => Object.fromEntries([...x.matchAll(/ data-([a-z]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const inputs = [...html.matchAll(/<(input)\b[^>]* data-k="[^>]*>|<(select)\b[^>]* data-k="[\s\S]*?<\/select>/g)].map((m) => { const tag = m[0].slice(0, m[0].indexOf('>') + 1), ops = [...m[0].matchAll(/<option[^>]*>/g)].map((x) => x[0]); const e = el({ tagName: (m[1] || m[2]).toUpperCase(), type: attr(tag, 'type') || '', inputMode: attr(tag, 'inputmode'), dataset: data(tag), checked: / checked/.test(tag), value: attr(tag, 'value') || '', options: ops.map((x) => ({ value: attr(x, 'value') })) }); if (ops.length) e.value = attr(ops.find((x) => / selected/.test(x)) || ops[0], 'value'); return e; });
  const picks = [...html.matchAll(/<[^>]* data-pick="[^>]*>/g)].map((m) => el({ dataset: data(m[0]) })), ids = {}, root = el({ dataset: { tool: slug }, querySelectorAll: (q) => (q === '[data-k]' ? inputs : q === '.tpick' ? picks : []) }); ids.gt = root;
  const url = new URL('https://x.test/tools/' + slug + at), asked = [], errs = [], win = { on: {} }, move = (u) => { const v = new URL(u, url); ['search', 'hash'].forEach((k) => { url[k] = v[k]; }); };
  const box = { document: { getElementById: (i) => ids[i] || (html.includes(`id="${i}"`) ? (ids[i] = el()) : null), querySelector: (q) => (q === '.tpick' && picks.length ? picks[0] : null), createElement: () => el(), head: el(), addEventListener() {} }, location: url, history: { replaceState: (a, b, u) => move(u) }, navigator: {}, innerHeight: 800, innerWidth: 1366, console: { warn: (e) => { if (!/ไม่มีเน็ต/.test(e.message) && !/[ก-๙]/.test(e.message)) errs.push(e.stack); } }, URLSearchParams, setTimeout, clearTimeout, matchMedia: () => ({ matches: false }), addEventListener: (k, f) => { win.on[k] = f; },
    fetch: async (u) => { asked.push([u, url.search]); if (u !== '/data/tools.json') throw new Error('ไม่มีเน็ต'); return { ok: true, json: async () => stocks }; }, GT: G };
  if (today) box.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [today])); } static now() { return +new Date(today); } };
  box.window = box; for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) require('node:vm').runInNewContext(m[1], box);
  const settle = () => new Promise((r) => setTimeout(r, 300));
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../_template/tools/ui.js'), 'utf8'), box); await settle();
  const fire = (t) => { const k = t.type === 'radio' || t.tagName === 'SELECT' ? 'change' : 'input'; root.on[k].forEach((f) => f({ target: t })); };
  return { url, asked, text: (id = 'head') => { ok(!errs.length, 'สคริปต์หน้า ' + slug + ' พัง ' + errs[0]); const e = ids[id] || el(), b = ['.slot', '.tbody'].map((q) => e.innerHTML || e.querySelector(q).innerHTML).find(Boolean) || ''; return b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); },
    hid: (k) => inputs.find((x) => x.dataset.k === k).closest('.tf').hidden,
    val: (k) => { const f = inputs.filter((x) => x.dataset.k === k); return (f[0].type === 'radio' ? f.find((x) => x.checked) : f[0]).value; },
    set: async (k, v) => { const f = inputs.filter((x) => x.dataset.k === k); let t = f[0]; if (t.type === 'radio') f.forEach((x) => { x.checked = x.value === v; if (x.checked) t = x; }); else t.value = v; fire(t); await settle(); },
    go: async (hash) => { move(hash); if (win.on.hashchange) win.on.hashchange(); await settle(); } };
};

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

  // เงินกู้: เทียบสูตรปิด งวดมาตรฐาน 1 ล้าน 6% 30 ปี = 5,995.51
  near(G.pmt(1e6, 6, 360), 5995.505, 0.001, 'ค่างวดมาตรฐาน'); near(G.pmt(1200, 0, 12), 100, 1e-9, 'ดอกเบี้ย 0%'); near(G.loanFor(G.pmt(1e6, 6, 360), 6, 360), 1e6, 1e-4, 'กู้ได้เท่าไร');
  let am = G.amort({ P: 1e6, n: 360, rates: [6] }); near(am.paid - am.interest, 1e6, 0.01, 'เงินต้นรวมครบ'); near(am.paid, 5995.505 * 360, 0.5, 'จ่ายรวม'); ok(am.months === 360 && am.bal[360] === 0, 'หมดตรงงวด');
  am = G.amort({ P: 3e6, n: 360, rates: [2, 3, 4, 6] }); near(am.paid - am.interest, 3e6, 0.01, 'ดอกเบี้ยขั้นบันไดเงินต้นครบ'); near(am.pay[0], G.pmt(3e6, 2, 360), 1e-6, 'งวดปีแรก'); near(am.pay[36], G.pmt(am.bal[36], 6, 324), 1e-6, 'งวดหลังปีที่ 3 คิดจากหนี้ที่เหลือ'); ok(am.months === 360, 'ครบสัญญา');
  const ex = G.amort({ P: 3e6, n: 360, rates: [2, 3, 4, 6], extra: 5000 }); ok(ex.months < 260 && ex.interest < am.interest, 'โปะแล้วหมดเร็ว'); near(ex.pay[40], am.pay[40] + 5000, 1e-6, 'โปะไม่ลดค่างวดขั้นต่ำ'); near(ex.paid - ex.interest, 3e6, 0.01, 'โปะแล้วเงินต้นครบ');
  ok(G.amort({ P: 1000, n: 12, rates: [0], lump: 500 }).months === 12 && G.amort({ P: 2400, n: 24, rates: [0], lump: 1200 }).months === 12, 'โปะปีละครั้ง');
  // รีไฟแนนซ์: ดอกเท่าเดิม = เสียค่าใช้จ่ายเปล่า · ดอกต่ำกว่า = มีจุดคุ้ม
  const od = { P: 2e6, n: 240, rates: [6] }; let rf = G.refinance(od, od, 1e4); near(rf.at(240), -1e4, 1e-6, 'รีไฟแนนซ์ดอกเท่าเดิม'); ok(rf.even === 0, 'ไม่มีจุดคุ้ม');
  rf = G.refinance(od, { ...od, rates: [3] }, 25000); ok(rf.even >= 5 && rf.even <= 6, `คุ้มราวเดือนที่ 5-6 (${rf.even})`); near(rf.at(240), rf.old.interest - rf.neu.interest - 25000, 1e-6, 'ประหยัดรวม');
  // เช่าซื้อ: flat 3% 60 งวด ≈ 5.64% ลดต้นลดดอก
  const fp = G.flatPay(6e5, 3, 60); near(fp, 11500, 1e-9, 'ค่างวด flat'); near(G.effRate(6e5, fp, 60), 5.64, 0.02, 'flat เป็นอัตราจริง'); near(G.effRate(6e5, 1e4, 60), 0, 1e-9, 'ดอก 0%');
  const ce = G.closeEarly(6e5, G.effRate(6e5, fp, 60), 60, 24, 100); ok([1, 20, 21, 40, 41, 59].map((k) => G.closeOff(k, 60)).join() === '60,60,70,70,100,100', 'ส่วนลดขั้นต่ำตามงวดที่จ่าย'); near(ce.due, ce.bal, 0.01, 'ลดดอกเต็ม 100% = จ่ายเงินต้นที่เหลือ'); near(G.closeEarly(6e5, 5.64, 60, 24, 0).due, G.pmt(6e5, 5.64, 60) * 36, 0.01, 'ไม่มีส่วนลด = จ่ายครบทุกงวด');
  // ปลดหนี้: ดอกสูงก่อนเสียดอกน้อยสุดเสมอ
  const ds = [{ bal: 80000, rate: 16, min: 4000 }, { bal: 30000, rate: 25, min: 1500 }, { bal: 20000, rate: 5, min: 1000 }], hi = G.payoff(ds, 3000, 'high'), sm = G.payoff(ds, 3000, 'small'), mi = G.payoff(ds, 3000, 'min');
  ok(hi.done && sm.done && hi.interest <= sm.interest && sm.interest < mi.interest && hi.months < mi.months, 'ลำดับวิธีปลดหนี้'); ok(sm.ends[2] < hi.ends[2], 'ก้อนเล็กหมดก่อน'); ok(!G.payoff([{ bal: 1e5, rate: 24, min: 1000 }], 0, 'high').done, 'จ่ายไม่ทันดอกเบี้ย');
  near(G.payoff([{ bal: 1200, rate: 0, min: 100 }], 100, 'high').months, 6, 0, 'ไม่มีดอก');
  // เช่าหรือซื้อ: ซื้อสด ไม่มีต้นทุน บ้านโตเท่าผลตอบแทนลงทุน ค่าเช่า 0 = เท่ากัน
  const rb = G.rentBuy({ price: 1e6, down: 1e6, rate: 5, loanYears: 30, rent: 0, rentGrow: 0, homeGrow: 4, keep: 0, buyCost: 0, sellCost: 0, ret: 4, years: 10 }); near(rb.buy[10], rb.rent[10], 0.01, 'เช่าเท่ากับซื้อ'); near(rb.buy[10], 1e6 * Math.pow(1.04, 10), 0.01, 'มูลค่าบ้าน');
  // โปะหรือลงทุน: ผลตอบแทนเท่าดอกเบี้ยจริง = เท่ากันพอดี
  const pr = { P: 2e6, n: 240, rate: 6, extra: 5000, vol: 0 }, evn = G.prepay({ ...pr, ret: 5 }).even, eqv = G.prepay({ ...pr, ret: evn }); near(eqv.pre / eqv.inv, 1, 1e-6, 'จุดคุ้มโปะกับลงทุน'); ok(G.prepay({ ...pr, ret: 3 }).pre > G.prepay({ ...pr, ret: 3 }).inv && G.prepay({ ...pr, ret: 9 }).pre < G.prepay({ ...pr, ret: 9 }).inv, 'ดอกสูงกว่าผลตอบแทน = โปะดีกว่า');
  // ภาษีขั้นบันไดและบริษัทที่ยังไม่มีกำไร
  const br = [[150000, 0], [300000, 5], [500000, 10], [null, 15]]; near(G.tax(600000, br).tax, 7500 + 20000 + 15000, 1e-9, 'ขั้นบันได'); ok(G.tax(300000, br).top === 5 && G.tax(0, br).tax === 0, 'ขั้นสูงสุด');
  const rv = { px: 100, rps: 5, pe: 20, margin: 20, years: 5 }, sg = G.salesGrowth(rv, 10); near(G.salesReturn(rv, sg, 20), 0.1, 1e-9, 'รายได้ที่ต้องโต');

  // ดอกเบี้ยธนาคาร: ทุกแถวต้องมีลิงก์ วันที่ และเลขที่คิดจาก MRR ต้องตรงกับ MRR ของธนาคารนั้น
  const LR = require('../tools/loan-rates.json'), iso = /^20\d\d-\d\d-\d\d$/, ids = [...LR.refs, ...LR.home, ...LR.car].map((x) => x.id); ok(new Set(ids).size === ids.length, 'รหัสแพ็กเกจซ้ำ');
  LR.refs.forEach((x) => ok(x.mrr > 3 && x.mrr < 12 && iso.test(x.from) && /^https:\/\//.test(x.src), 'MRR ' + x.id));
  LR.home.forEach((x) => { const m = LR.refs.find((r) => r.id === x.ref), sp = /^MRR (ลบ|บวก) ([\d.]+)%$/.exec(x.after || ''); ok(x.y.length === 4 && x.y.every((v) => v > 0 && v < 15) && iso.test(x.checked) && /^https:\/\//.test(x.src) && x.use.length, 'แพ็กเกจ ' + x.id); if (sp) near(x.y[3], m.mrr + (sp[1] === 'ลบ' ? -1 : 1) * sp[2], 1e-6, 'อัตราหลังปีที่ 3 ของ ' + x.id); });

  // เงินในชีวิตประจำวัน: เทียบเลขที่คิดมือได้
  near(G.fundFee({ now: 100, monthly: 0, years: 10, ret: 7, fee: 0 }).end, 100 * 1.07 ** 10, 1e-9, 'กองทุนไม่มีค่าธรรมเนียม'); near(G.fundFee({ now: 100, monthly: 0, years: 2, ret: 10, fee: 1, front: 2 }).end, 98 * (1.1 * 0.99) ** 2, 1e-9, 'ค่าธรรมเนียมรายปีและค่าซื้อ');
  { const n = (d, hi) => { const r = G.lastYear(d.map((w) => [w, 1]), hi); return [r.now.length, r.old.length].join(); };
    ok(n([0, 51, 102], 102) === '1,1' && n([0, 48, 97], 97) === '1,1', 'ปันผลปีละครั้งที่ขยับวันไม่นับซ้ำ');
    ok(n([0, 26, 52, 78, 104], 104) === '2,2' && n([0, 13, 26, 39, 52, 65, 78, 91, 104], 104) === '4,4', 'ปันผล 2 และ 4 ครั้งต่อปีนับครบ');
    ok(n(Array.from({ length: 25 }, (_, i) => Math.round(i * 52.18 / 12)), 104) === '12,12', 'ปันผลรายเดือนนับ 12 ครั้ง'); ok(n([0], 60) === '0,1' && n([], 60) === '0,0', 'หยุดจ่ายปันผล'); }
  near(G.termDeposit({ now: 1e5, rate: 1.5, term: 12, years: 1, tax: 15 }).end, 101275, 1e-6, 'ฝากประจำ 1 ปี'); near(G.termDeposit({ now: 1e5, rate: 4, term: 3, years: 1, tax: 0 }).end, 1e5 * 1.01 ** 4, 1e-6, 'ทบทุก 3 เดือน'); near(G.monthlyDeposit({ monthly: 1000, rate: 12, years: 1, tax: 0 }).end, 12780, 1e-6, 'ฝากทุกเดือน 12+11+…+1 เดือน');
  near(G.bondPrice(4, 6, 2, 4), 100, 1e-9, 'ดอกเบี้ยเท่าตลาด = ราคาหน้าตั๋ว'); near(G.bondPrice(0, 2, 1, 10), 100 / 1.21, 1e-9, 'ไม่มีดอกเบี้ย'); near(G.bondYield(G.bondPrice(3, 20, 2, 5.5), 3, 20, 2), 5.5, 1e-6, 'ราคาแปลงกลับเป็นผลตอบแทน');
  const tdx = { qty: 1000, buy: 30, fee: 0.16, min: 0, vat: 7 }; near(G.tradeNet(tdx, 33), 2892.144, 1e-6, 'กำไรสุทธิซื้อขาย'); near(G.tradeNet(tdx, G.tradeAt(tdx, 0)), 0, 1e-4, 'ราคาคุ้มทุน'); near(G.tradeCost(2000, { fee: 0.16, min: 50, vat: 7 }), 53.5, 1e-9, 'ค่านายหน้าขั้นต่ำ');
  near(G.needNow(1000, 10, 3, 3), 10000, 1e-6, 'โตเท่าเงินเฟ้อ'); ok(G.needNow(1000, 10, 5, 2) < 10000, 'โตกว่าเงินเฟ้อใช้เงินน้อยลง'); const pf = G.provident({ salary: 100, raise: 10, e: 5, c: 3, years: 2, ret: 0, now: 50 }); near(pf.end, 50 + 96 + 105.6, 1e-9, 'กองทุนสำรองเลี้ยงชีพ'); near(pf.co, 36 + 39.6, 1e-9, 'ส่วนนายจ้าง');
  near(G.carCost({ price: 100, resale: 40, insure: 5, care: 1, run: 0.5 }, 10, 2), 82, 1e-9, 'ต้นทุนรถ');
  const X = require('../tools/tax-rules.json'); near(G.tax(431000, X.tax.brackets).tax, 20600, 1e-9, 'เงินเดือน 50,000 ลดหย่อนพื้นฐาน'); near(G.tax(6e6, X.tax.brackets).tax, 1265000 + 350000, 1e-6, 'ครบทุกขั้น');
  assert.deepStrictEqual([3, 4, 11, 12, 35, 36, 71, 72, 119, 120, 239, 240, 500].map((m) => G.severanceDays(m, X.severance.steps)), [0, 30, 30, 90, 90, 180, 180, 240, 240, 300, 300, 400, 400]); n++;
  const tq = { price: 3e6, appraised: 2.5e6, loan: 2.7e6, years: 4 }, tz = G.transferCost(tq, X.transfer); near(tz.fee, 50000, 1e-9, 'ค่าโอน'); near(tz.mortgage, 27000, 1e-9, 'จดจำนอง'); near(tz.sbt, 99000, 1e-6, 'ภาษีธุรกิจเฉพาะ'); near(tz.wht, 36250, 1e-6, 'หัก ณ ที่จ่าย 2.5 ล้าน ถือ 4 ปี');
  ok(tz.stamp === 0 && G.transferCost({ ...tq, years: 6 }, X.transfer).stamp === 15000 && G.transferCost({ ...tq, resident: true }, X.transfer).sbt === 0 && G.transferCost({ ...tq, gift: true }, X.transfer).ded === 50, 'ยกเว้นภาษีธุรกิจเฉพาะ'); ok(G.transferCost({ ...tq, loan: 5e7 }, X.transfer).mortgage === 200000, 'เพดานค่าจดจำนอง');
  const TP = require('../tools/tool-pages.js'), uiSrc = fs.readFileSync(path.join(__dirname, '../_template/tools/ui.js'), 'utf8'); ok(new Set(TP.TOOLS.map((t) => t.slug)).size === TP.TOOLS.length, 'slug ซ้ำ');
  // การ์ดใต้เครื่องมือ: เนื้อหาเดิมต้องครบทุกย่อหน้า และตัวเลขในข้อสั้นต้องมีอยู่ในเนื้อหาของหัวข้อนั้น
  { const TN = require('../tools/tool-notes.js'), nums = (x) => String(x).replace(/<[^>]+>/g, ' ').match(/\d[\d,.]*\d|\d/g) || [];
    const shell = (t) => TP.toolPage(t, 'a.js', []).body.match(/<article class="doc tdoc">([\s\S]*?)<\/article>/)[1];
    TP.TOOLS.forEach((t) => { const out = shell(t), secs = t.article.split(/(?=<h2>)/).map((x) => /^<h2>([\s\S]*?)<\/h2>\s*([\s\S]*)$/.exec(x.trim())).filter(Boolean);
      const lost = (t.article.match(/<(p|li|figcaption)[ >][\s\S]*?<\/\1>/g) || []).filter((x) => !out.includes(x)); ok(secs.length && !lost.length, 'การ์ดทำเนื้อหาหาย ' + t.slug + ' ' + lost[0]);
      secs.forEach(([, h, b]) => { const n = TN.NOTES[t.slug][h]; if (!n) return; const has = nums(h + ' ' + b), txt = n.src || [n.p, n.after, n.alert, n.big, n.vs].flat(3).filter(Boolean).join(' '); const no = nums(txt).filter((x) => !has.includes(x)); ok(!no.length, 'ตัวเลขในการ์ดไม่มีในเนื้อหา ' + t.slug + ' "' + h + '" ' + no); }); });
    let stop = 0; try { TN.render('dca', '<h2>หัวข้อใหม่</h2><p>x</p>'); } catch (e) { stop = 1; } ok(stop, 'หัวข้อที่ไม่มีใจความต้องหยุด build'); }
  TP.TOOLS.forEach((t) => { const ks = [...t.form.matchAll(/ id="f-([a-z0-9]+)"/g)].map((m) => m[1]); ok(new Set(ks).size === ks.length, 'ช่องซ้ำใน ' + t.slug); ok(uiSrc.includes(`T.${t.slug} = function`), 'ไม่มีหน้าจอของ ' + t.slug); t.try.forEach(([, q]) => new URLSearchParams(q).forEach((v, k) => ok(t.form.includes(`data-k="${k}"`), `ตัวอย่างของ ${t.slug} อ้างช่อง ${k} ที่ไม่มี`))); });

  // แกนกราฟ: เงินฝาก 1 ปีมี 2 จุด ป้ายต้องไม่ซ้ำ · แกน y ช่วงแคบต้องไม่พิมพ์ค่าเดิมซ้ำ
  assert.deepStrictEqual(G.tickIndexes(2, 7), [0, 1]); assert.deepStrictEqual(G.tickIndexes(1, 7), [0]); assert.deepStrictEqual(G.tickIndexes(13, 4), [0, 4, 8, 12]); n += 3;
  const kf = (v, d) => (v / 1000).toFixed(d || 0) + 'k'; assert.deepStrictEqual(G.tickLabels([100000, 100500, 101000], kf), ['100.0k', '100.5k', '101.0k']); assert.deepStrictEqual(G.tickLabels([100000, 101000], kf), ['100k', '101k']); n += 2;

  // ประกันสังคมมาตรา 33: ค่าจ้างสูงสุด 17,500 × 5% × 12 = 10,500 เป็นทั้งค่าตั้งต้นและเพดาน
  ok(X.tax.ssoWage * 0.05 * 12 === X.tax.caps.sso && X.tax.ssoTo === 2571 && X.tax.caps.sso === 10500 && TP.TOOLS.find((t) => t.slug === 'tax').form.includes('data-k="ss" type="text" inputmode="decimal" autocomplete="off" value="10,500"') && uiSrc.includes('cap(o.ss, C.sso)'), 'เพดานประกันสังคม');
  { const E = X.tax.caps.esg, f = TP.TOOLS.find((t) => t.slug === 'tax').form; ok(E[2569].max === 300000 && E[2569].hold === 5 && E[2570].max === 100000 && E[2570].hold === 8 && Object.keys(E).every((y) => f.includes(`data-k="ty" value="${y}"`)), 'Thai ESG: เพดานและปีถือแยกตามปีที่ซื้อ และเลือกได้ในฟอร์ม'); }
  // กองทุนลดหย่อน: สิทธิที่เหลือ แผนรายเดือน และวันที่ขายได้
  { const E = G.esgRule(X.tax.caps.esg, 2570), rm = (o) => G.fundRoom({ inc: 1200000, pv: 0, rm: 0, eg: 0, od: 70500, ...o }, X.tax, E);
    ok(G.esgRule(X.tax.caps.esg, 2569).max === 300000 && G.esgRule(X.tax.caps.esg, 2575).max === 100000 && G.esgRule(X.tax.caps.esg, 2576) === null && G.esgRule(X.tax.caps.esg, 2566) === null, 'กติกา Thai ESG ตามปีที่ซื้อ');
    const a = rm({}); ok(a.rmf === 360000 && a.esg === 100000 && a.tax === 122375 && a.save(100000) === 21475 && a.save(460000) === 84450, 'สิทธิเต็มของรายได้ 1.2 ล้าน');
    const c = rm({ inc: 1800000, pv: 270000, rm: 100000, eg: 40000 }); ok(c.rmf === 130000 && c.esg === 60000, 'เพดานเกษียณรวม 500,000');
    const d = rm({ pv: 600000, rm: 500000, eg: 200000 }); ok(d.rmf === 0 && d.esg === 0, 'ซื้อเกินแล้วไม่ติดลบ');
    ok(rm({ inc: 200000 }).tax === 0 && rm({ inc: 200000 }).save(50000) === 0, 'ไม่เสียภาษี ไม่มีส่วนประหยัด');
    ok(G.addYears('2027-01-25', 8) === '2035-01-25' && G.addYears('2028-02-29', 5) === '2033-03-01', 'ครบกำหนดถือ');
    ok(G.buyDays('2027-01-01', 25).length === 12 && G.buyDays('2027-01-25', 25)[0] === '2027-01-25' && G.buyDays('2027-01-26', 25)[0] === '2027-02-25' && G.buyDays('2027-12-28', 25).join() === '2027-12-28', 'วันซื้อที่เหลือของปี');
    ok(G.split(100000, 12).reduce((x, y) => x + y) === 100000 && G.split(100000, 12)[0] === 8333 && G.split(0, 3).join() === '0,0,0', 'แบ่งเงินรายเดือนรวมเท่าเดิม'); }
  // หุ้นเทียบกองทุน: ดอกเบี้ยทบต้น ภาษี ค่าธรรมเนียม จุดเท่ากัน และผลตอบแทนย้อนหลัง
  { const B = X.tax.brackets, v = (p) => G.versus({ lump: 1e5, monthly: 0, years: 5, rate: 8, ...p }), e8 = 1e5 * 1.08 ** 5;
    near(v().end, e8, 1e-4, 'เงินก้อนทบต้นตามอัตราที่ใส่'); near(v({ y: 3 }).end, e8, 1e-4, 'แยกปันผลแล้วผลรวมเท่าเดิมเมื่อไม่มีภาษี'); near(v({ buy: 1, sell: 1 }).end, e8 * 0.99 * 0.99, 1e-4, 'ค่าซื้อและค่าขาย');
    const t = v({ y: 3, divTax: 10 }); ok(t.end < e8 && t.exit === 0 && Math.abs(t.divTax - t.div * 0.1) < 1e-6 && t.path.length === 6 && t.path[0] === 1e5 && t.path[5] === t.end, 'ภาษีปันผล และเส้นกราฟครบปี');
    const us = v({ y: 3, divTax: 15, remit: { net: 3e6, br: B } }), stay = v({ y: 3, divTax: 15 }), gain = stay.end - 1e5 + stay.divTax, extra = gain * 0.3; near(us.exit, extra - Math.min(stay.divTax, extra * stay.div / gain), 1e-4, 'นำเงินเข้าไทย: กำไรรวมปันผลเข้าขั้นภาษี หักเครดิต'); ok(v({ rate: -20, y: 0, remit: { net: 3e6, br: B } }).exit === 0, 'ขาดทุนไม่เสียภาษี');
    const m = v({ lump: 0, monthly: 1000, years: 1, rate: 0 }); ok(Math.abs(m.end - 12000) < 1e-6 && m.put === 12000 && m.path[0] === 1000, 'เติมรายเดือน'); near(v({ inside: 1, rate: 0, years: 1 }).inside, 1000, 1e-6, 'ค่าใช้จ่ายในกองเป็นตัวเลขแสดง ไม่หักซ้ำ'); near(v({ inside: 1 }).end, e8, 1e-4, 'ค่าใช้จ่ายในกองไม่หักซ้ำ');
    const o = { lump: 1e5, monthly: 2000, years: 5, y: 3, divTax: 15, buy: 0.2, sell: 0.2, remit: { net: 429500, br: B } }, r = G.versusRate(o, 250000); near(G.versus({ ...o, rate: r }).end, 250000, 0.01, 'จุดเท่ากัน'); ok(G.versusRate(o, 1e12) === null, 'ไม่มีจุดเท่ากัน');
    const wk = 53 + Math.round(G.YEAR_W), s = { id: 'x', cur: 'THB', w0: 100, c: Array.from({ length: wk }, (_, i) => 100 * 1.1 ** (i / G.YEAR_W)), d: [] }, p = G.pastRate(s, 100 + wk - 1, 1); ok(Math.abs(p.rate - 10) < 0.1 && p.y === 0 && p.mdd === 0 && G.pastRate(s, 100 + wk - 1, 3) === null, 'ผลตอบแทนย้อนหลังต่อปี และราคาไม่ยาวพอ = null'); }
  // JEPQ ซื้อเองเทียบกองไทย: ภาษีสหรัฐ เครดิตภาษี และจุดคุ้มของค่าใช้จ่ายกองทุน
  { const B = X.tax.brackets, o = (p) => ({ amt: 1e6, net: 340000, y: 10, g: 0, years: 1, us: 15, wht: 10, fee: 1, buy: 0, back: 0, home: true, credit: true, ...p }), own = (p) => G.abroadYear(o(p), 'own', 1e6, B), th = (k, p) => G.abroadYear(o(p), k, 1e6, B);
    near(own().cash, 85000, 1e-6, 'ขั้น 10%: เครดิต 15% คลุมภาษีไทยหมด'); near(own({ net: 3e6 }).cash, 70000, 1e-6, 'ขั้น 30%: จ่ายส่วนต่าง 15%'); near(own({ net: 3e6, credit: false }).cash, 55000, 1e-6, 'ไม่ใช้เครดิตเสียสองทาง'); near(own({ net: 3e6, home: false }).cash, 85000, 1e-6, 'ไม่นำเข้าไทย'); near(own({ us: X.tax.abroad.usDefault }).cash, 70000, 1e-6, 'ไม่ยื่น W-8BEN'); near(own({ back: 1 }).cash, 84150, 1e-6, 'ค่าแลกเงินกลับ');
    near(th('red').cash, 90000, 1e-6, 'ขายคืนอัตโนมัติ'); near(th('div').cash, 81000, 1e-6, 'ปันผลหัก 10%'); ok(th('acc').cash === 0 && th('acc').keep === 1090000 && th('red', { fee: 12 }).cash === 0 && th('red', { fee: 12 }).keep === 980000, 'ไม่จ่ายระหว่างทาง และค่าใช้จ่ายมากกว่าเงินที่ได้');
    ['red', 'div'].forEach((k) => [0, 340000, 3e6].forEach((net) => { const f = G.abroadFee(o({ net }), k, B); near(th(k, { fee: f }).cash, own({ net }).cash, 1e-6, 'จุดคุ้มของค่าใช้จ่าย ' + k); }));
    ['own', 'red', 'div', 'acc'].forEach((k) => { const r = G.abroad(o({ years: 5, buy: 1 }), k, B); near(r.tot.gross, r.tot.us + r.tot.fee + r.tot.thai + r.tot.back + r.tot.cash + (k === 'acc' ? r.value - 990000 : 0), 1e-6, 'เงินทุกบาทมีที่ไป ' + k); ok(r.path.length === 6 && r.path[0] === 1e6 && r.end === r.path[5], 'เส้นกราฟครบปี ' + k); });
    const e = G.abroad(o({ net: 3e6, g: 10 }), 'own', B); near(e.exit, 30000, 1e-6, 'ภาษีกำไรตอนขายและนำเงินเข้า'); ok(G.abroad(o({ years: 5, again: true }), 'red', B).cash === 0 && G.abroad(o({ years: 5, again: true }), 'red', B).end > G.abroad(o({ years: 5 }), 'red', B).end, 'ลงทุนต่อแล้วทบต้น');
    ok(!TP.TOOLS.find((t) => t.slug === 'jepq').form.includes('data-k="bk"'), 'jepq ห้ามใช้ช่อง bk ที่ freshRates ใช้'); }
  // ค่าจดจำนองรีไฟแนนซ์ 1% ไม่เกิน 200,000
  ok(G.mortgageFee(2500000, 1) === 25000 && G.mortgageFee(3e7, 1) === 200000 && G.mortgageFee(3e7, 1) === G.transferCost({ price: 1, appraised: 1, loan: 3e7, years: 9 }, X.transfer).mortgage && uiSrc.includes("G.mortgageFee(P, numOf('mg'))"), 'เพดานค่าจดจำนองรีไฟแนนซ์');

  // ── หน้าเครื่องมือกับลิงก์ ──
  { const AAOI = [['AAOI', 'Applied Opto', 'US', 20, null, null, 12, 30, 6], ['NVDA', 'NVIDIA', 'US', 180, 40, 0.02, 60, 200]], again = async (p, slug, rows) => { const q = await openTool(TP, slug, p.url.search + p.url.hash, rows); ok(q.text() === p.text(), `เปิดลิงก์ ${slug} แล้วผลต้องเท่าเดิม: ${p.text()} → ${q.text()}`); return q; };
    const h = await openTool(TP, 'home'); await h.set('bk', 'GSB'); await h.set('r4', '5.5'); ok((await again(h, 'home')).val('r4') === '5.5', 'ดอกเบี้ยที่แก้กลับเป็นค่าตั้งต้นต้องอยู่ในลิงก์');
    const r = await openTool(TP, 'refinance'); await r.set('bk', 'LH-RF2'); ok(r.val('mg') === '0', 'แพ็กเกจฟรีค่าจดจำนอง'); await r.set('mg', '1'); ok((await again(r, 'refinance')).val('mg') === '1', 'ค่าจดจำนองที่แก้เองต้องอยู่ในลิงก์');
    const x = await openTool(TP, 'expect', '?s=AAOI', AAOI); ok(x.val('md') === 'rev', 'หุ้นไม่มีกำไรเริ่มที่รายได้'); await x.set('md', 'eps'); await x.set('eps', '5'); await x.set('pe', '20'); ok((await again(x, 'expect', AAOI)).val('md') === 'eps', 'วิธีคิดที่เลือกเองต้องอยู่ในลิงก์');
    const nv = await openTool(TP, 'expect', '?s=NVDA', AAOI); ok(/NVDA/.test(nv.text()) && !/(px|eps|pe|md)=/.test(nv.url.href), 'ค่าที่ระบบเติมไม่ต้องอยู่ในลิงก์'); await nv.set('s', ''); ok(/px=180/.test(nv.url.href), 'เอาหุ้นออกแล้วราคาที่ยังใช้อยู่ต้องอยู่ในลิงก์');
    const off = await openTool(TP, 'home', '?r4=5.5&bk=GSB'); ok(off.val('r4') === '5.5', 'ลิงก์ที่ใส่ค่าตั้งต้นมาเองต้องใช้ค่านั้น'); }

  { const t = (q) => openTool(TP, 'home', q).then((p) => p.text()), flat = await t('?r4=3&lp=100000');
    ok(!/ขึ้นเป็น/.test(flat) && /หมดใน 14 ปี 2 เดือน/.test(flat), 'ดอกเบี้ยคงที่และโปะรายปี ห้ามบอกว่าค่างวดขึ้น: ' + flat.slice(0, 120)); ok(/11,384 แล้วขึ้นเป็น ฿14,981/.test(await t('')) && /13,384 แล้วขึ้นเป็น ฿16,981/.test(await t('?x=2000')), 'ดอกเบี้ยขึ้นจริงยังบอกค่างวดใหม่ รวมเงินโปะรายเดือน'); }
  { const p = await openTool(TP, 'goal', '?q=y&g=120000&n=100000&m=10000&r=6&v=12&st=0&inf=0'), t = p.text(); ok(/2 เดือน/.test(t) && /ใส่เงินรวม ฿120,000/.test(t) && /ส่วนที่งอกมา ฿1,0\d\d/.test(t) && !/โอกาสถึงเป้า 100%/.test(t), 'เป้าที่ใกล้กว่าหนึ่งปี: ทุกช่องต้องนับช่วงเดียวกัน: ' + t); }
  [[5, 2.5, 316627], [20, 2.5, 1493117], [30, 5, 3589915]].forEach(([years, rate, want]) => { const d = G.monthlyDeposit({ monthly: 5000, rate, years, tax: 15 }); near(d.end, want, 1, 'ฝากทุกเดือนทบต้นปีละครั้ง ' + years + ' ปี'); ok(d.path.length === years + 1 && d.path[years] === d.end && d.put === 60000 * years, 'เส้นกราฟฝากทุกเดือน'); });
  for (const fr of [0, 1, 1.5]) { const lim = async (fe) => { const p = await openTool(TP, 'jepq', `?fd=x&fe=${fe}&fr=${fr}`); return [Number(/ขายคืนอัตโนมัติ ไม่เกิน ([\d.]+)%/.exec(p.text('r-even'))[1]), p.text()]; }, [m, head] = await lim(1.78); if (fr === 1.5) ok(/น้อยกว่า ?ซื้อเอง/.test(head) && m < 1.78, 'เกินเพดานแล้วพาดหัวต้องบอกว่าน้อยกว่า: ' + m + ' ' + head);
    ok(!/เหลือเงินน้อยกว่า/.test((await lim(m))[1]) && /เหลือเงินน้อยกว่า/.test((await lim((m + 0.02).toFixed(2)))[1]), 'เพดานค่าใช้จ่ายต้องตรงกับพาดหัว เมื่อค่าซื้อ ' + fr + '% เพดาน ' + m); }
  for (const [tp, want] of [['36.4', 34], ['39', 27]]) { const t = (await openTool(TP, 'position', '?tp=' + tp)).text('r-size'), z = G.sizing({ capital: 5e5, risk: 1, entry: 30, stop: 27, target: +tp, maxPct: 20, lot: 100, fee: 0.2 }), got = Number(/จึงเท่าทุน (\d+)/.exec(t)[1]); ok(got === want && got * z.reward >= 100 - got && (got - 1) * z.reward < 101 - got, 'จำนวนครั้งที่ต้องถูกอย่างน้อย ' + got + ' จาก ' + z.reward); }
  { const all = TP.TOOLS.map((t) => TP.toolPage(t, 'a.js', {}).body).join(''); ok(!/กำไรแล้วเท่านั้น/.test(all) && !uiSrc.includes('มีเฉพาะ RMF') && /จะเริ่มนับทีหลังโดยไม่ตัดช่วงของตัวอื่น/.test(all), 'คำอธิบายต้องตรงกับที่เครื่องมือทำได้'); }
  { const q = 'inc=61000&bo=5000', a = await openTool(TP, 'tax', '?' + q), b = await openTool(TP, 'tax', '#' + q), c = await openTool(TP, 'tax', '#start?' + q), d = await openTool(TP, 'tax');
    ok(a.text() === b.text() && b.text() === c.text() && a.text() !== d.text(), 'ลิงก์เก่า (?) ลิงก์ใหม่ (#) และฟอร์มหน้าแรกต้องได้ผลเดียวกัน'); ok([a, b, c].every((p) => p.url.search === '' && p.url.hash === '#ty=2570&' + q), 'ตัวเลขต้องย้ายไปหลัง # เท่านั้น ' + a.url.href); ok(d.url.href.endsWith('/tools/tax'), 'ค่าตั้งต้นไม่ต้องมีอะไรต่อท้าย');
    await d.set('inc', '77000'); ok(d.url.search === '' && /^#ty=\d{4}&inc=77000$/.test(d.url.hash), 'กรอกแล้วเงินเดือนไม่อยู่ในส่วนที่ส่งไปเซิร์ฟเวอร์'); await d.go('#' + q); ok(d.text() === a.text(), 'วางลิงก์ใหม่ทับในแท็บเดิมต้องเปลี่ยนผล');
    const s = await openTool(TP, 'expect', '?s=NVDA', [['NVDA', 'NVIDIA', 'US', 180, 40, 0.02, 60, 200]]); ok(s.val('s') === 'NVDA' && s.url.hash === '#s=NVDA' && s.asked.length && s.asked.every((x) => x[1] === ''), 'ลิงก์จากหน้าหุ้นยังเปิดได้ และคำขอข้อมูลไม่มีตัวเลขติดไป'); ok((await openTool(TP, 'tax', '#top')).text() === (await openTool(TP, 'tax')).text(), 'จุดยึดธรรมดาไม่ใช่ค่าฟอร์ม');
    const pg = require('../tools/daily-pages.js'), src = fs.readFileSync(path.join(__dirname, '../tools/daily-pages.js'), 'utf8'); ok(!/'\/tools\/'\+p\.t\+E\(p\.q\)/.test(src) && (src.match(/E\(p\.q\.replace\('\?','#'\)\)/g) || []).length === 2 && pg, 'แผนที่เก็บไว้เปิดด้วย #'); }
  // เครื่องมือที่รวมแล้ว: ที่อยู่เดิมต้องเปิดที่ใหม่ด้วยค่าเดิม ทั้งลิงก์ ? ลิงก์ # และแผนที่เก็บไว้ · ตัวเลขที่ต้องได้คือผลของหน้าเดิมก่อนรวม
  { const src = fs.readFileSync(path.join(__dirname, '../src/worker.js'), 'utf8'), W = JSON.parse((/const MOVED_TOOLS = (\{[^}]*\});/.exec(src) || [])[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"')); assert.deepStrictEqual(W, TP.MOVED, 'รายการส่งต่อของ Worker ต้องตรงกับ MOVED'); n++;
    const old = async (from, tail = '') => { const [q, h = ''] = tail.split('#'), p = await openTool(TP, TP.MOVED[from], '?from=' + from + (q ? '&' + q.slice(1) : '') + (h ? '#' + h : '')); ok(p.url.search === '' && !/from=/.test(p.url.hash), 'ชื่อเดิมต้องไม่ค้างในลิงก์ ' + p.url.href); const again = await openTool(TP, TP.MOVED[from], p.url.hash); ok(again.text() === p.text(), 'เปิดลิงก์ที่แปลงแล้วซ้ำต้องได้ผลเดิม ' + p.url.hash); return p; };
    ok(Object.entries(TP.MOVED).every(([a, b]) => !TP.TOOLS.some((t) => t.slug === a) && TP.TOOLS.some((t) => t.slug === b)), 'ชื่อเดิมไม่มีหน้า ชื่อใหม่มีหน้า');
    const fa = G.fundFee({ now: 100000, monthly: 5000, years: 20, ret: 7, fee: 1.5, front: 0 }).end, fb = G.fundFee({ now: 100000, monthly: 5000, years: 20, ret: 7, fee: 0.5, front: 0 }).end, thb = (v) => '฿' + Math.round(v).toLocaleString('en-US');
    ok((await old('fee')).text().includes(thb(fb - fa)), 'ค่าตั้งต้นของเครื่องมือค่าธรรมเนียม');
    for (const t of ['?sa=1.5&n=500000&m=0&y=10', '#sa=1.5&n=500000&m=0&y=10']) { const p = await old('fee', t); ok(p.val('md') === 'own' && p.val('sa') === '1.5' && p.val('n') === '500,000' && p.val('y') === '10' && p.text('r-table').length > 50, 'ลิงก์ค่าธรรมเนียม ' + t); }
    ok(/กำไรสุทธิ ฿2,892.14/.test((await old('trade')).text()), 'ซื้อ 1,000 หุ้นที่ 30 ขาย 33: 3,000 − (30,000 + 33,000) × 0.16% × 1.07 = 2,892.14');
    for (const t of ['?q=100&bp=20&sp=21&mn=50', '#q=100&bp=20&sp=21&mn=50']) { const p = await old('trade', t); ok(/ขาดทุนสุทธิ ฿7.00/.test(p.text()) && !p.hid('bp') && p.hid('av') && p.hid('cp') && p.text('r-small').length > 50, 'ขั้นต่ำ 50 บาทสองขา: 100 − 107 = −7 ' + p.text()); }
    ok(/ใส่จำนวนหุ้นก่อน/.test((await old('trade', '#q=0')).text()), 'ไม่มีหุ้นคิดกำไรไม่ได้');
    { const p = await old('inflation'); ok(p.val('q') === 'i' && /อีก 20 ปี เงิน ฿1,000,000 จะซื้อของได้เท่ากับ ฿672,971/.test(p.text()) && /ราคาราว ฿1,485,947/.test(p.text()), '1,000,000 ÷ 1.02^20 = 672,971: ' + p.text()); }
    for (const t of ['?n=100000&y=15&i=5&r=4', '#n=100000&y=15&i=5&r=4', '#i=5&n=100000&y=15&r=4']) { const p = await old('inflation', t); ok(/฿48,102/.test(p.text()) && p.val('inf') === '5' && p.hid('v') && p.hid('m') && p.hid('g') && !p.hid('inf') && p.text('r-idle').length > 50, '100,000 ÷ 1.05^15 = 48,102 ' + t); }
    ok((await old('inflation', '#i=-3')).val('inf') === '-3', 'เงินเฟ้อติดลบยังใส่ได้');
    // ลิงก์เก่าของหน้าที่รับเข้ามา
    { const a = await openTool(TP, 'position'), b = await openTool(TP, 'position', '?q=2000&av=50&ap=30&aq=2000&tg=38'), c = await openTool(TP, 'position', '#cp=200000&en=5000&sl=4500&tp=6500&lt=1'), d = await openTool(TP, 'position', '#md=avg&cp=900000');
      ok(a.val('md') === 'avg' && /เป็น 35.03/.test(a.text()) && b.val('md') === 'avg' && /^#md=avg&q=2000/.test(b.url.hash), '(40,000 + 30,000 × 1.002) ÷ 2,000 = 35.03'); ok(c.val('md') === 'size' && /ไม่เกิน 3 หุ้น/.test(c.text()) && c.hid('q') && !c.hid('fee'), 'ลิงก์ที่มีแต่ช่องขนาดการซื้อ'); ok(d.val('md') === 'avg', 'โหมดที่ระบุมาต้องคงไว้'); await d.go('#cp=200000'); ok(d.val('md') === 'size', 'วางลิงก์เก่าทับในแท็บเดิม'); }
    { const p = await openTool(TP, 'goal', '#q=m&g=500000&n=50000&y=4&r=3&v=4'); ok(!p.hid('g') && /ต้องออมเดือนละ/.test(p.text()), 'ลิงก์เก่าของหน้าเป้าหมาย'); await p.set('q', 'i'); ok(p.hid('g') && p.hid('v') && /จะซื้อของได้เท่ากับ/.test(p.text()), 'สลับไปดูค่าเงิน'); await p.set('n', '0'); ok(/ใส่จำนวนเงินก่อน/.test(p.text()), 'เงินศูนย์'); }
    ok(/หลังภาษีและเงินเฟ้อ −0.71%/.test((await openTool(TP, 'deposit')).text()), '1.5% หลังภาษี 15% = 1.275% และ 1.01275 ÷ 1.02 − 1 = −0.71%');
    const DP = fs.readFileSync(path.join(__dirname, '../tools/daily-pages.js'), 'utf8'); ok(/TP\.MOVED|MOVED/.test(DP), 'แผนที่เก็บด้วยชื่อเดิมต้องยังแสดง'); }
  // กำไรหุ้นนอก: สูตร ต้นทุน 340,000 ขาย 487,500 กำไร 147,500 · หน้าเว็บใช้อัตราวันที่นำเงินเข้าอัตราเดียว (15,000 − 10,000) × 32.5 = 162,500 ภาษี 60,000 × 10% + 102,500 × 15% = 21,375 · เงินได้สุทธิเดิม 600,000 − 100,000 − 60,000 = 440,000 (ภาษี 21,500)
  { const br = require('../tools/tax-rules.json').tax.brackets, g = (back, x = {}) => G.foreignGain({ cost: 340000, sale: 487500, back, base: 440000, ...x }, br), same = (a, b, m) => { assert.deepStrictEqual([a.gain, a.lo, a.hi, a.taxLo, a.taxHi].map((v) => Math.round(v * 100) / 100), b, m); n++; };
    same(g(487500), [147500, 147500, 147500, 19125, 19125], 'นำเข้าครบ: 60,000 × 10% + 87,500 × 15% = 19,125'); same(g(200000), [147500, 0, 147500, 0, 19125], 'นำเข้า 200,000: เงินต้นก่อน = 0'); same(g(400000), [147500, 60000, 147500, 6000, 19125], 'นำเข้า 400,000: เงินต้นก่อนเหลือกำไร 60,000 × 10%'); same(g(100000), [147500, 0, 100000, 0, 12000], '60,000 × 10% + 40,000 × 15%'); same(g(9e6), [147500, 147500, 147500, 19125, 19125], 'นำเข้าเกินเงินขายนับแค่เงินขาย'); same(g(300000, { sale: 300000 }), [-40000, 0, 0, 0, 0], 'ขาดทุน'); same(g(487500, { base: -60000 }), [147500, 147500, 147500, 0, 0], 'ลดหย่อนที่เหลือใช้กับกำไรได้');
    // เงินไปกลับ: ใช้ไป 325,000 + ส่วนต่าง 0.25% 812.50 = 325,812.50 · ขายได้ 487,500 − 1,218.75 − ภาษี 21,375 = 464,906.25 · กำไรสุทธิ 139,093.75
    const trip = (x = {}) => G.foreignTrip({ cv: 10000, sv: 15000, dv: 0, dw: 15, fb: 32.5, fx: 32.5, sx: 0.25, t1: 0, t2: 0, back: Infinity, base: 440000, rule: true, ...x }, br), T0 = trip();
    near(T0.out, 325812.5, 1e-6, 'เงินที่ใช้ไป'); near(T0.endLo, 464906.25, 1e-6, 'เข้ากระเป๋า'); ok(T0.endLo === T0.endHi, 'นำกลับทั้งหมดมีตัวเลขเดียว'); near(T0.endLo - T0.out, 139093.75, 1e-6, 'กำไรสุทธิ');
    { const z = trip({ dv: 500 }); near(z.hi, 178750, 1e-6, 'ปันผลก่อนหักภาษี 16,250 รวมกับกำไร 162,500'); near(z.taxHi, 23812.5, 1e-6, '60,000 × 10% + 118,750 × 15%'); near(z.pool, 501312.5, 1e-6, 'ปันผลถึงบัญชี 13,812.50'); near(z.credit, 23812.5 * 16250 / 178750, 1e-6, 'เครดิตไม่เกินภาษีไทยของปันผล'); near(z.endLo, 501312.5 * 0.9975 - 23812.5, 1e-6, 'เครดิตยังไม่หัก'); }
    { const z = trip({ sv: 9000, dv: 300 }); near(z.hi, 9750, 1e-6, 'ขาดทุนไม่หักจากปันผล'); near(z.taxHi, 975, 1e-6, '9,750 × 10%'); }
    { const z = trip({ fb: 36, t1: 500, t2: 700 }), y = trip({ fb: 36, t1: 500, t2: 700, rule: false }); near(z.money, -35000, 1e-6, 'ค่าเงินทำให้เงินต้นลด 10,000 × 3.5'); near(z.endLo - z.out, 162500 - 35000 - 900 - 500 - 1218.75 - 700 - 21375, 1e-6, 'ทุกรายการรวมกันเท่ากำไรสุทธิ'); near(y.endLo - z.endLo, 21375, 1e-6, 'ไม่เข้ากฎ ไม่บวกภาษี'); ok(y.taxHi === 0 && y.credit === 0 || y.taxHi === 0, 'ไม่เข้ากฎ'); }
    { const z = trip({ back: 200000 }); near(z.endHi, 199500, 1e-6, 'เงินต้นก่อน'); near(z.endLo, 199500 - 21375, 1e-6, 'กำไรก่อน'); ok(trip({ back: 0, t2: 700 }).cash === 0, 'ไม่นำกลับไม่เสียค่าโอน'); }
    const at = (q) => openTool(TP, 'foreigntax', q), d = await at(''); ok(/^เหลือเข้ากระเป๋าราว ฿464,906 /.test(d.text()) && /กำไรสุทธิ ฿139,094/.test(d.text()) && /ภาษีไทยที่เพิ่ม ฿21,375/.test(d.text()) && d.hid('back'), 'ตั้งต้นนำกลับทั้งหมด ' + d.text()); ok(/เกณฑ์ปี 2569/.test(d.text('r-step')), 'ปีของอัตรา');
    ok(/500,001 ถึง 750,000 15% ฿102,500 ฿15,375/.test(d.text('r-step')) && /ตรวจเมื่อ 2 ม.ค. 2570/.test(d.text('r-check')), 'ขั้นภาษีและวันที่ตรวจ'); ok(/เข้ากระเป๋า ฿464,906/.test(d.text('r-trip')) && /ภาษีไทย ฿21,375/.test(d.text('r-trip')) && /ค่าโอนยังเป็น 0/.test(d.text('r-trip')), 'ตารางเงินหายไปกับอะไร ' + d.text('r-trip'));
    const pt = await at('#rt=part&back=200000&fb=32.5&fx=32.5'); ok(/฿178,125 ถึง ฿199,500/.test(pt.text()) && /ให้ประเมินเองตามข้อเท็จจริง/.test(pt.text()) && /ยังอยู่ต่างประเทศ ฿287,500/.test(pt.text()) && !pt.hid('back'), 'นำกลับบางส่วน ' + pt.text());
    await d.set('sv', '16000'); ok(['rt=all', 'fb=32.5', 'fx=32.5', 'sv=16000'].every((x) => d.url.hash.includes(x)), 'ลิงก์ต้องพกค่าเงินไปด้วย ' + d.url.hash);
    // ลิงก์และแผนที่เก็บไว้ก่อนมีช่อง rt ต้องได้ภาษีเท่าเดิม
    for (const [q, want] of [['#back=487500', /ภาษีไทยที่เพิ่ม ฿21,375/], ['#ft=5000', /ภาษีไทยที่เพิ่ม ฿0 ถึง ฿21,375/], ['?back=100000', /ภาษีไทยที่เพิ่ม ฿0 ถึง ฿12,000/], ['#ty=0', /ยังไม่ได้นำเงินเข้าไทย ถ้านำเข้าภายหลัง/], ['#fx=30&back=450000', /ภาษีไทยที่เพิ่ม ฿19,500/]]) { const p = await at(q); ok(want.test(p.text()), 'ลิงก์เก่า ' + q + ' ' + p.text()); }
    { const p = await at('#fx=30&back=450000'); ok(p.val('fb') === '30', 'ลิงก์เก่ามีค่าเงินเดียว'); const no = await at('#ty=0'); ok(no.hid('back') && no.val('rt') === 'none', 'ยังไม่นำเข้า'); }
    ok(/ก่อน 1 ม.ค. 2567/.test((await at('#sy=0')).text()) && /ไม่ถึง 180 วัน/.test((await at('#st=0')).text()), 'กรณีที่ไม่เข้ากฎ');
    { const p = await at('#sv=9000&rt=all'); ok(/ขายขาดทุน ฿32,500/.test(p.text()) && /ไม่พบหลักเกณฑ์ทางการ/.test(p.text()) && /ขาดทุนสุทธิ/.test(p.text()), '1,000 × 32.5 = 32,500'); } ok(/ต้องไม่ก่อนปีที่ขาย/.test((await at('#sy=2569&ty=2568')).text()), 'ปีสลับกัน'); ok(/ยังไม่ได้หักให้/.test((await at('#ft=5000')).text('r-check')), 'ภาษีต่างประเทศแสดงแต่ไม่หัก'); ok(/ค่าโอนกลับมากกว่า/.test((await at('#rt=part&back=100&t2=700')).text()), 'ค่าโอนเกินเงิน');
    const t = TP.TOOLS.find((x) => x.slug === 'foreigntax'); ok(!/ไม่เสียภาษี|ไม่ต้องเสียภาษี|เลี่ยง/.test(t.article + t.card + t.desc + uiSrc.slice(uiSrc.indexOf('T.foreigntax ='), uiSrc.indexOf('T.taxfund ='))), 'ห้ามสรุปว่าไม่เสียภาษีหรือแนะวิธีเลี่ยง'); }
  // อัตราแปลง DR: แถวที่ผิดรูปต้องบอกชื่อแถวและสาเหตุ
  { const D = require('../tools/dr-ratios.json'), iso = (x) => /^20\d\d-\d\d-\d\d$/.test(x) && !isNaN(Date.parse(x)), why = (r) => [!/^[A-Z]{2,10}\d\d$/.test(r.dr || '') && 'ชื่อ DR', !/^[A-Z-]{1,6}$/.test(r.us || '') && 'ชื่อหุ้น', !(Number.isInteger(r.ratio) && r.ratio >= 10 && r.ratio <= 20000) && 'อัตราแปลง', !['KTB', 'PI', 'INVX', 'BLS'].includes(r.by) && 'ผู้ออก', !(iso(r.at) && r.at <= D.checked) && 'วันที่', !/^https:\/\/(weblink\.set\.or\.th\/dat\/news\/\d{6}\/\w+\.pdf|www\.set\.or\.th\/(en|th)\/market\/product\/dr\/(marketdata|quote\/\w+\/company-profile))$/.test(r.src || '') && 'เอกสาร'].filter(Boolean);
    ok(D.asOf === '2026-11-30' && iso(D.checked) && D.rows.length >= 20, 'หัวของ dr-ratios.json'); D.rows.forEach((r, i) => { ok(!why(r).length, `dr-ratios.json แถวที่ ${i + 1} (${r.dr}) ผิดที่: ${why(r).join(', ')}`); const p = path.join(__dirname, '../reports', r.us + '.json'); ok(fs.existsSync(p), r.dr + ': ไม่มีรายงานของ ' + r.us); const v = JSON.parse(fs.readFileSync(p, 'utf8')).market.px * 32.5 / r.ratio; ok(v > 0.2 && v < 100, `${r.dr}: ราคาที่ควรเป็น ${v.toFixed(2)} บาทผิดปกติ ตรวจอัตราแปลงหรือการแตกพาร์`); });
    // จำนวน DR ต่อหุ้นที่ราคาตลาดจริงบอก = ราคาหุ้นสหรัฐ × 33.966 ÷ ราคาปิด DR 30 ธ.ค. 2569 · แก้อัตราแปลงเมื่อไรต้องคำนวณเลขนี้ใหม่จากราคาวันนั้น
    const IMPLIED = {AAOI03: 2998, AAPL80: 996, ABBV80: 990, ALAB03: 4967, AMAT80: 5401, AMD23: 2343, AMD80: 4919, BRKB80: 9870, COSTCO80: 10031, DELL03: 6013, DELL80: 5019, FABRINET03: 9941, GEV23: 10911, INTEL80: 977, META80: 7961, MRVL23: 1179, MSFT80: 1991, NVDA03: 1487, NVDA80: 198, PLTR23: 1892, PLTR80: 1711, QCOM80: 1680, SEAGATE80: 8860, TSLA80: 5095, TTMI80: 1478, TXN03: 3948, VISA80: 7804, VRT80: 978, VRTX80: 5440, WMT80: 996};
    D.rows.forEach((r) => { const v = IMPLIED[r.dr]; if (v) ok(Math.abs(r.ratio / v - 1) < 0.06, `${r.dr}: อัตราแปลง ${r.ratio} ไม่ตรงกับราคาตลาด (ราว ${v})`); });
    ok(new Set(D.rows.map((r) => r.dr)).size === D.rows.length, 'DR ซ้ำ'); assert.deepStrictEqual([why({ dr: 'X', us: 'NVDA', ratio: '200', by: 'KTB', at: '2026-13-40', src: 'x' }).join(), ['AAPL19', 'NVDA23', 'TSLA23', 'KLAC01', 'GOOG80'].filter((x) => D.rows.some((r) => r.dr === x))], ['ชื่อ DR,อัตราแปลง,วันที่,เอกสาร', []], 'แถวผิดต้องถูกจับ และตัวที่ยังไม่ยืนยันต้องไม่อยู่'); n += 2;
    // มือคิด: 100,000 บาท 2 ปี ปันผล 5% · DR: ค่านายหน้า 1% ขั้นต่ำ 0 ราคาแพงกว่าจริง 10% (1.1 เทียบ 100 × 30 ÷ 3,000 = 1)
    const o = { amt: 101000, years: 2, y: 5, fx: 30, px: 100, ratio: 3000, dp: 1.1, xp: 0, df: 1, dm: 0, dh: 0.5, dw: 15, uf: 0, um: 10, uw: 15, sx: 1 }, z = G.drCompare(o), F = 100000 / 1.1;
    near(z.fair, 1, 1e-9, 'ราคาที่ควรเป็น'); near(z.prem, 0.1, 1e-9, 'ส่วนต่าง 10%'); near(z.dr.buy, 1000, 1e-6, 'ค่านายหน้าซื้อ'); near(z.dr.prem, 9090.91, 0.01, '100,000 − 90,909.09'); near(z.dr.sell, 909.09, 0.01, '1% ของ 90,909.09'); near(z.dr.wht, 1363.64, 0.01, '90,909.09 × 10% × 15%'); near(z.dr.hold, 909.09, 0.01, '0.5% × 2 ปี'); near(z.dr.end, F * (1 - 0.01 + 0.1 * 0.85 - 0.01), 0.01, 'เงินที่เหลือของ DR');
    near(z.us.buy, 300, 1e-6, 'ขั้นต่ำ 10 ดอลลาร์ × 30'); near(z.us.sell, 300, 1e-6, 'ขั้นต่ำตอนขาย'); near(z.held[1], 99690, 1e-6, '101,000 × 99% − 300'); near(z.us.end, (99690 - 300 + 9969 * 0.85) * 0.99, 0.01, 'เงินที่เหลือของซื้อเอง');
    const free = G.drCompare({ ...o, dp: 1, df: 0, dh: 0, dw: 0, um: 0, uw: 0, sx: 0 }); near(free.dr.end, 111100, 1e-6, 'ไม่มีค่าใช้จ่าย'); near(free.us.cost, 0, 1e-6, 'ไม่มีค่าใช้จ่าย = 0'); near(G.drCompare({ ...o, xp: 10 }).dr.prem, 0, 1e-6, 'ขายได้ส่วนต่างเท่าเดิม = ไม่เสีย'); ok(G.drCompare({ ...o, amt: 200 }).held[1] === 0, 'เงินไม่พอขั้นต่ำ');
    const L = [['NVDA', 'NVIDIA', 'US', 200], ['AAPL', 'Apple', 'US', 300]], p = await openTool(TP, 'dr', '', L); ok(p.val('px') === '200' && p.val('dp') === '32.5000' && p.url.hash === '' && /ยังเป็นค่าที่คำนวณให้/.test(p.text()) && /ณ 30 พ.ย. 2569/.test(p.text('r-price')), '200 × 32.5 ÷ 200 = 32.5 ' + p.text());
    await p.set('dp', '33.15'); ok(/#dp=33.15&px=200&fx=32.5$/.test(p.url.hash) && /\+2.00%/.test(p.text()), '33.15 ÷ 32.5 = +2%'); const q = await openTool(TP, 'dr', p.url.hash, [['NVDA', 'NVIDIA', 'US', 250]]); ok(q.text() === p.text(), 'ลิงก์ต้องได้ผลเดิมแม้ราคาในเว็บเปลี่ยน'); await p.set('d', 'AAPL80'); ok(p.val('px') === '300' && p.val('dp') === '9.7500' && p.url.hash === '#d=AAPL80', 'เลือกตัวใหม่ต้องล้างราคาเดิม ' + p.url.hash); await p.set('fx', '30'); ok(p.val('dp') === '9.0000', 'แก้ค่าเงินแล้วราคาที่ควรเป็นเปลี่ยนตาม');
    ok(/ใส่ราคาหุ้น NVDA เป็นดอลลาร์/.test((await openTool(TP, 'dr')).text()), 'ไม่มีราคาในเว็บต้องถาม'); const t = TP.TOOLS.find((x) => x.slug === 'dr'); ok(!/แนะนำ|คุ้มกว่า|ผู้ชนะ/.test(t.article + t.card + t.desc + uiSrc.slice(uiSrc.indexOf('T.dr ='), uiSrc.indexOf('T.foreigntax ='))), 'ไม่ชี้ผู้ชนะ'); }
  // ปีภาษีตามวันที่ และแหล่งของเพดาน
  { const at = (q, d) => openTool(TP, 'tax', q, [], d), y69 = await at('#ty=2569&inc=90000', '2027-03-01'), y70 = await at('#ty=2570&inc=90000', '2027-03-01'), later = await at('#ty=2570&inc=90000', '2028-02-01');
    ok(/ปี 2569 จบแล้ว .*ของปี 2570/.test(y69.text('r-more')) && !/ยังไม่มีคู่มือ/.test(y69.text()), 'ปี 2569 มีคู่มือแล้ว'); ok(/ปี 2570 ยังไม่มีคู่มือ.*เกณฑ์ปี 2569/.test(y70.text()) && !/จบแล้ว/.test(y70.text('r-more')), 'ปี 2570 ต้องบอกว่าใช้เกณฑ์ปี 2569'); ok(/ปี 2570 จบแล้ว .*ของปี 2571/.test(later.text('r-more')), 'ขึ้นปีใหม่แล้วข้อความเปลี่ยนเอง');
    ok(/คู่มือ ภ.ง.ด.91 ปีภาษี 2569 ตรวจเมื่อ 2 ม.ค. 2570/.test(y70.text('r-ded')) && /Ins91_131169/.test(X.tax.allowSrc), 'แหล่งของเพดาน'); ok(/ไม่เกินเดือนละ ฿17,500 หักได้ปีละไม่เกิน ฿10,500/.test(y70.text('r-ded')) && /Thai ESGและประกันสังคม/.test(y70.text().replace(/ESG และ/, 'ESGและ')), 'ประกันสังคมยืนยันแล้วทั้งสองปี');
    const mk = (y) => require('../tools/money-tools.js')({ num: () => '', sel: () => '', more: () => '', card: () => '', esc: String, pick: () => '', seg: (k, l, o, v) => (k === 'ty' ? JSON.stringify([o.map((x) => x[0]), v]) : '') }, X, require('../funds-jepq.json'), y).find((t) => t.slug === 'tax').form; ok(mk(2570).startsWith('[["2570","2569"],"2570"]') && mk(2571).startsWith('[["2571","2570","2569"],"2571"]'), 'ปีให้เลือกมาจากวันที่'); ok((await at('?utm_source=x')).url.href.endsWith('/tools/tax') && (await at('?inc=90000')).url.hash === '#ty=2570&inc=90000', 'ลิงก์เก่าที่ไม่ระบุปีคือปี 2570 ส่วนป้ายติดตามไม่ใช่ค่าฟอร์ม'); }
  // กองทุนสำรองเลี้ยงชีพ: 15% ของค่าจ้าง และเพดานเกษียณรวม
  { const C = X.tax.caps, t = (s, q) => openTool(TP, s, q, [], '2027-03-01'); ok(C.pvdPct === 15 && G.pvdDeduct(600000, 120000, C) === 90000 && G.pvdDeduct(600000, 30000, C) === 30000, 'เพดาน 15%');
    const a = await t('tax', '#ty=2570&pv=120000&bo=100000'), b = await t('tax', '#ty=2570&pv=90000&bo=100000'); ok(/15% ของค่าจ้าง จาก ฿120,000 จึงใช้ได้ ฿90,000/.test(a.text()) && !/15% ของค่าจ้าง/.test(b.text()) && a.text('r-ded') === b.text('r-ded'), 'หน้าภาษีตัดที่ 15% ของเงินเดือน ไม่นับโบนัส และบอกเหตุผล');
    ok(/RMF ฿500,000/.test((await t('tax', '#ty=2570&inc=300000&pv=400000&rm=300000')).text('r-ded')), 'รวมไม่เกิน 500,000');
    const f = await t('taxfund', '#inc=150000&pf=400000'), g = await t('taxfund', '#inc=150000&pf=270000'), old = await t('taxfund', '#inc=150000&pv=270000'); ok(/จึงใช้ได้ ฿270,000/.test(f.text()) && f.text('r-room') === g.text('r-room') && /RMF ฿500,000 ฿230,000/.test(g.text('r-room')) && old.text('r-room') === g.text('r-room'), 'สิทธิที่เหลือใช้เพดานเดียวกัน และลิงก์เก่าได้ผลเดิม ' + g.text('r-room')); }
  { const Z = X.tax.caps.esgx; assert.deepStrictEqual([[500000, 2569], [500000, 2572], [900000, 2570], [420000, 2570], [300000, 2570], [500000, 2568], [500000, 2573]].map(([m, y]) => G.esgxYear(m, y, Z)), [50000, 50000, 50000, 30000, 0, 0, 0]); n++;
    const a = await openTool(TP, 'tax', '#ty=2570&inc=100000&ex=500000'), b = await openTool(TP, 'tax', '#ty=2570&inc=100000'); ok(/LTF ที่ย้าย ฿50,000/.test(a.text('r-ded')) && /ไม่ได้บอกว่าส่วนของ Thai ESGX นับรวม/.test(a.text('r-ded')) && !/ESGX/.test(b.text('r-ded') + b.text()), 'Thai ESGX จาก LTF: ปีละไม่เกิน 50,000 และบอกสิ่งที่ยังไม่ชัด'); ok(/ใช้สิทธิได้เฉพาะปี 2568/.test((await openTool(TP, 'tax', '#ty=2570&ex=200000')).text()), 'ย้ายไม่เกิน 300,000 ไม่เหลือสิทธิ'); }
  { const at = async (q, d = '2027-06-30T05:00:00Z') => (await openTool(TP, 'transfer', q, [], d)), on = await at('#cut=1'), big = await at('#cut=1&pr=7000001'), edge = await at('#cut=1&pr=7000000&ap=7000000&ln=7000000'), off = await at('#cut=1', '2027-06-30T17:00:00Z'), plain = await at('');
    ok(/ค่าธรรมเนียมโอน 0.01%/.test(on.text('r-table')) && /ใช้ได้ถึง 30 มิ.ย. 2570/.test(on.text()) && /0.01%/.test(edge.text('r-table')), 'วันสุดท้ายยังใช้ได้'); ok(/ค่าธรรมเนียมโอน 2%/.test(big.text('r-table')) && /เกิน ฿7,000,000/.test(big.text()), 'เกิน 7 ล้านไม่ได้สิทธิ');
    ok(/ค่าธรรมเนียมโอน 2%/.test(off.text('r-table')) && /หมดเมื่อ 30 มิ.ย. 2570/.test(off.text()) && off.hid('cut') && !plain.hid('cut'), 'หลัง 30 มิ.ย. 2570 เวลาไทย เลิกให้เลือกเอง'); ok(!/ยืนยันไม่ได้|ยืนยันไม่/.test(TP.toolPage(TP.TOOLS.find((t) => t.slug === 'transfer'), 'a.js', {}).body), 'ข้อความเก่าหายแล้ว'); }
  for (const s of ['dca', 'compare', 'portfolio', 'dividend', 'stockfund']) ok(/\(ADR\) อาจถูกหักอัตราอื่น/.test(TP.toolPage(TP.TOOLS.find((t) => t.slug === s), 'a.js', {}).body), 'บอกว่า ADR อัตราอาจต่าง ' + s);
  // ── จบหน้าเครื่องมือกับลิงก์ ──
  // hist.js
  const H = await import('../src/hist.js'), mon = Date.UTC(2024, 0, 1) / 1000, off = 25200;
  ok(H.weekOf(mon) === G.weekOfDate('2024-01-01'), 'เลขสัปดาห์ฝั่ง worker ตรงกับหน้าเว็บ');
  const ts = [0, 1, 2, 4, 5].map((k) => mon - off + k * 604800), y = (close, extra = {}) => ({ chart: { result: [{ meta: { currency: 'THB', gmtoffset: off, dataGranularity: '1wk', ...extra }, timestamp: [...ts, ts[4] + 3 * 86400], indicators: { quote: [{ close }] }, events: { dividends: { x: { amount: 0.5, date: ts[1] + 86400 } } } }] } });
  const w0 = H.weekOf(mon); assert.deepStrictEqual(H.transformHist(y([1, 2, 3, 4, 5, 6])), { cur: 'THB', w0, c: [1, 2, 3, 3, 4, 6], d: [[w0 + 1, 0.5]] }); n++;   // สัปดาห์ที่หายใช้ราคาเดิม · แท่งสดทับแท่งสัปดาห์เดียวกัน
  assert.deepStrictEqual(H.transformHist(y([1, 90, 1.1, 1, 1, 1])).c.slice(0, 3), [1, 1, 1.1]); n++;
  // แตกพาร์: ค่าจริงจาก Yahoo (NVDA, LCID, GE) · ตัวปรับราคาของ spin-off ไม่ใช่แตกพาร์ · วันที่เป็นของตลาดนั้น
  { const ev = (...a) => Object.fromEntries(a.map(([date, numerator, denominator], i) => [i, { date, numerator, denominator }])), sp = (...a) => H.splitsOf(ev(...a), -18000);
    assert.deepStrictEqual(sp([1718026200, 10, 1], [1189517400, 3, 2], [1756819800, 1, 10], [1627911000, 1, 8]), [['2007-09-11', 3, 2], ['2021-08-02', 1, 8], ['2024-06-10', 10, 1], ['2025-09-02', 1, 10]]); n++;
    assert.deepStrictEqual(sp([1672842600, 1281, 1000], [1712064600, 1253, 1000], [1551191400, 104, 100], [1, 1, 1], [1, 0, 5], [1, 2.5, 1]), []); n++; assert.deepStrictEqual(H.splitsOf(undefined, 0), []); n++;
    const z = y([1, 2, 3, 4, 5, 6]); z.chart.result[0].events.splits = ev([1718026200, 10, 1]); assert.deepStrictEqual(H.transformHist(z).s, [['2024-06-10', 10, 1]]); n++; }
  assert.throws(() => H.transformHist(y([1, 2, 3, 4, 5, 6], { dataGranularity: '1mo' }))); assert.throws(() => H.transformHist({})); n += 2;
  ok(H.histTicker('PTT', 'TH') === 'PTT.BK' && H.histTicker('AAPL', 'US') === 'AAPL' && H.histTicker('~BTC') === 'BTC-USD' && H.histTicker('~NOPE') === null && H.histTicker('~CONSTRUCTOR') === null, 'แปลงชื่อเป็น ticker');
  const nyMon = Date.UTC(2024, 6, 1, 4) / 1000; ok(H.weekOf(nyMon - 18000 + 7200) === G.weekOfDate('2024-07-01'), 'เวลาออมแสงไม่หล่นไปสัปดาห์ก่อน');
  // ตัวดึงดอกเบี้ยธนาคาร (tools/update-loan-rates.js) — ข้อความตัวอย่างย่อจากหน้าจริง 31 ธ.ค. 2569
  const U = require('../tools/update-loan-rates.js'), T0 = '2027-01-02', clone = () => JSON.parse(JSON.stringify(LR));
  const base = clone(); [...base.refs, ...base.home].forEach((x) => { x.checked = '2026-12-31'; }); const put = (id, o) => Object.assign(base.refs.find((r) => r.id === id), o);
  put('GSB', { mrr: 6.045, mlr: 6.025, mor: 5.695, from: '2026-03-02' }); put('TTB', { mrr: 7.105, mlr: 6.95, mor: 6.6, from: '2026-03-02' }); put('LHB', { mrr: 8.18, mlr: 7.225, mor: 7.3, from: '2026-03-06' }); put('SCB', { mrr: 6.575, from: '2026-03-02' });
  const pk = { 'GSB-RF': [[4.245, 4.245, 4.245, 5.295], [-1.8, -1.8, -1.8, -0.75]], 'GSB-RF0': [[4.745, 4.745, 4.745, 5.795], [-1.3, -1.3, -1.3, -0.25]], 'LH-RF2': [[3.15, 3.15, 3.15, 5.17]], 'LH-RF3': [[3.05, 3.05, 3.05, 5.17]], 'LH-RF4': [[3.25, 3.25, 3.25, 5.17]] }; base.home.forEach((x) => { if (pk[x.id]) { x.y = pk[x.id][0]; x.float = pk[x.id][1] || [null, null, null, -3.01]; } });
  const web = (o = {}) => ({ banks: {
    GSB: U.textOf(`<td>(MLR) MINIMUM LENDING RATE</td><td>6.025</td><td>(MOR) MINIMUM OVERDRAFT RATE</td><td>5.695</td><td>(MRR) MINIMUM RETAIL RATE</td><td>${o.gsb || '6.045'}</td><p>ทั้งนี้ตั้งแต่วันที่ ${o.date || '2 มีนาคม 2569'} เป็นต้นไป</p>`),
    TTB: U.textOf('PLR <b>2.250</b> % MLR 6.950 % MOR 6.600 % MRR 7.105 % CPR 18.000 % หมายเหตุ : มีผลบังคับใช้&nbsp;วันที่ 02 มีนาคม 2569'), LHB: U.textOf('<td>MLR</td><td>7.225</td><td>MOR</td><td>7.300</td><td>MRR</td><td>8.180</td> ปัจจุบัน วันที่มีผล : 06/03/2569'), SCB: U.textOf('(MRR ตามประกาศ ณ วันที่ 2 มีนาคม 2569 = 6.575% ต่อปี)') },
  packs: { GSB: U.textOf('ปีที่ 1 &#8211; 3 MRR – 1.800% MRR – 1.300% ปีที่ 4 เป็นต้นไป MRR – 0.750% MRR – 0.250%'), LHB: U.textOf('ทำประกัน MRTA/MLTA ฟรีค่าจดจำนอง 3.15% 3.15% 3.15% MRR-3.01% (5.17%) ทำประกัน MRTA/MLTA ไม่ ฟรีค่าจดจำนอง 1.59%* 3.63% 3.63% MRR-3.01% ไม่ ทำประกัน MRTA/MLTA ฟรีค่าจดจำนอง 3.25% 3.25% 3.25% MRR-3.01% (5.17%) ไม่ ทำประกัน MRTA/MLTA ไม่ ฟรีค่าจดจำนอง 3.05% 3.05% 3.05% MRR-3.01%') } });
  if (LR.home.map((x) => x.id).join() === 'GSB-RF,GSB-RF0,LH-RF2,LH-RF3,LH-RF4') {
    let p = U.plan(base, web(), T0); ok(p.alive === 4 && !p.issues.length && !p.changed, 'ดอกเบี้ยตรงเดิม = ไม่แก้ไฟล์ ' + p.issues.join(' | '));
    p = U.plan(base, web(), '2027-01-09'); ok(p.changed && p.data.refs.find((r) => r.id === 'GSB').checked === '2027-01-09' && p.data.refs.find((r) => r.id === 'KKP').checked === '2026-12-31', 'เกิน 7 วันขยับวันที่ตรวจเฉพาะที่อ่านได้');
    p = U.plan(base, web({ gsb: '5.795', date: '1 มกราคม 2570' }), T0); ok(p.changed && !p.issues.length && p.data.refs.find((r) => r.id === 'GSB').from === '2027-01-01' && !U.validate(p.data).length, 'MRR ลดแล้วแก้ไฟล์'); near(p.data.home[0].y[0], 3.995, 1e-9, 'แพ็กเกจลอยตัวคิดใหม่'); near(p.data.home[2].y[0], 3.15, 1e-9, 'ดอกเบี้ยคงที่ไม่ขยับ');
    const held = (o, m) => { const q = U.plan(base, web(o), T0); ok(q.data.refs.find((r) => r.id === 'GSB').mrr === 6.045, m); return q; };
    ok(held({ gsb: '4.045', date: '1 มกราคม 2570' }, 'เปลี่ยนเกิน 1 จุดไม่ใช้').issues.length === 1 && held({ gsb: '5.9', date: '1 มกราคม 2569' }, 'วันที่มีผลเก่ากว่าเดิมไม่ใช้').issues.length === 1, 'ค่าที่ไม่ใช้ต้องแจ้ง');
    ok(held({ gsb: '5.795', date: '15 มกราคม 2570' }, 'ยังไม่ถึงวันมีผล').issues.length === 0, 'ประกาศล่วงหน้าไม่เปิด issue');
    const w = web(); w.banks.TTB = 'หน้าใหม่'; w.packs.LHB = 'โปรใหม่'; p = U.plan(base, w, T0); ok(p.issues.length === 4 && p.data.home[2].y[0] === 3.15, 'หน้าเปลี่ยนรูปแบบ = เก็บค่าเดิมและแจ้ง');
    const dead = { banks: {}, packs: {} }; p = U.plan(base, dead, T0); ok(!p.alive && !p.issues.length && !p.changed, 'เปิดไม่ได้ชั่วคราวไม่แจ้งทันที'); ok(U.plan(base, dead, '2027-02-15').issues.length === LR.refs.length + LR.home.length, 'ค้างนานต้องแจ้งทุกรายการ');
  }
  ok(JSON.stringify(JSON.parse(U.dump(LR))) === JSON.stringify(LR) && fs.readFileSync(path.join(__dirname, '../tools/loan-rates.json'), 'utf8') === U.dump(LR), 'รูปแบบไฟล์ loan-rates.json ตรงกับที่ตัวดึงเขียน');
  LR.home.forEach((x) => { const m = LR.refs.find((r) => r.id === x.ref); ok(x.float.length === 4, 'float ' + x.id); x.float.forEach((f, i) => { if (f != null) near(x.y[i], m.mrr + f, 1e-6, 'ดอกเบี้ยลอยตัวของ ' + x.id); }); });
  LR.refs.forEach((r) => ok((r.auto === false || !!U.BANKS[r.id]) && (!U.BANKS[r.id] || U.BANKS[r.id].url === r.src), 'ธนาคารอัตโนมัติต้องตรงกับตัวดึง ' + r.id));
  // สร้างเว็บซ้ำโดยแก้ทีละเรื่อง แล้วนับหน้าที่เปลี่ยน (T5)
  { const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'page-change-test.js')], { encoding: 'utf8' }); ok(r.status === 0, 'page-change-test: ' + r.stderr); }
  console.log(`✅ tools-test ผ่าน ${n} ข้อ`);
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
