'use strict';
/** median-multiples-test — offline (open-item #4: เครื่องมือของ controller ก็ต้องตรวจ — เคส AU 2,074x · CP ผสมสกุล 9–10 ก.ย. 69)
 * เรียกจาก test/prep-stock-test.js (ไม่เพิ่มขั้น verify แยก — รวมอยู่ใต้ prep-stock-test)
 * fixture: monthlyCloses จริงคืน **array** ของ {t (ms), c} พร้อมพร็อพเพอร์ตี้ `.currency` แปะบน array เอง
 * (ดู tools/median-multiples.js:69-82) — ไม่ใช่ { currency, points } ตามรูปร่างที่ไม่ตรงกับโค้ดจริง
 */
module.exports = function medianTest(ok) {
  const MM = require('../tools/median-multiples.js');
  const fy = (y) => `${y}-12-31`;
  const page = { src: 'x', fd: {}, arr: [] };
  const finRowStub = { datekey: ['TTM', fy(2025), fy(2024), fy(2023), fy(2022), fy(2021)], epsDiluted: [5, 5, 4, 0.01, -2, 3] };
  // ราคาปิดรายเดือน 9 ปี คงที่ 100 → P/E = 100/EPS: 20 · 25 · 10,000 (สุดขั้ว) · ขาดทุน · 33.3
  const closes = [];
  for (let y = 2018; y <= 2026; y++) for (let m = 1; m <= 12; m++) closes.push({ t: Date.UTC(y, m - 1, 15), c: 100 });
  closes.currency = 'USD';
  const deps = { fetchFinPage: async () => page, monthlyCloses: async () => closes, statementCurrency: async () => 'USD', finRow: (p, keys) => finRowStub[keys[0]] || null, fetchAdrRatio: async () => ({ ratio: 1 }) };
  // ราคาเพนนี (BATS.L) ต้องกลายเป็นปอนด์ก่อนหารกำไร — 29 ธ.ค. 69 ได้ P/E 1,056x แล้วถูกตัดทุกปี
  const realFetch = global.fetch, chart = (currency) => async () => ({ ok: true, json: async () => ({ chart: { result: [{ meta: { currency }, timestamp: closes.map((x) => x.t / 1000), indicators: { quote: [{ close: closes.map(() => 3685) }] } }] } }) });
  const pence = async () => {
    try {
      global.fetch = chart('GBp'); const a = await MM.monthlyCloses('BATS.L');
      ok(a.currency === 'GBP' && Math.abs(a[0].c - 36.85) < 1e-9, 'ราคาหน่วยเพนนี (GBp) → ปอนด์ ÷100');
      global.fetch = chart('GBP'); const b = await MM.monthlyCloses('X.L');
      ok(b.currency === 'GBP' && b[0].c === 3685, 'ราคาหน่วยปอนด์ (GBP) ไม่ถูกหาร');
    } finally { global.fetch = realFetch; }
  };
  return pence().then(() => MM.oneSymbol('X', false, deps)).then((r) => {
    ok(r.rows.length === 5 && r.rows.every((x) => x.key !== 'TTM'), 'oneSymbol: ข้าม TTM · 5 FY');
    ok(r.rows.find((x) => x.key === fy(2022)).skip && /EPS ≤ 0/.test(r.rows.find((x) => x.key === fy(2022)).skip), 'ปี EPS ≤ 0 ถูกข้าม (ไม่เข้ามัธยฐาน)');
    ok(r.dropped.some((d) => d.key === fy(2023) && /สุดขั้ว/.test(d.outlier)), 'P/E 10,000x ถูกตัดเป็น outlier (เคส AU 2,074x)');
    ok(r.used.length === 3 && Math.abs(r.median - 25) < 1e-9, 'มัธยฐานจาก 3 ปีปกติ = 25x');
    ok(/มัธยฐาน/.test(MM.report(r)) && !/10000|10,000/.test(MM.report(r).split('★')[1] || ''), 'report: บรรทัด ★ ไม่มีค่าสุดขั้ว');
    return MM.oneSymbol('CP', false, { ...deps, statementCurrency: async () => 'CAD' });
  }).then((r) => {
    ok(r.median == null && r.curErr && /CAD/.test(r.curErr) && /USD/.test(r.curErr), 'ผสมสกุล (งบ CAD · ราคา USD) → median null + curErr (เคส CP)');
    return MM.oneSymbol('CNI', false, { ...deps, statementCurrency: async () => null });
  }).then((r) => {
    const { currencyOf } = require('../tools/fetch-fundamentals.js');
    ok(r.median == null && r.unknownCur && /ไม่รู้สกุลเงิน/.test(MM.report(r)), 'ไม่รู้สกุลงบ → ไม่ให้มัธยฐาน (เคส CNI 16.2x)');
    ok(currencyOf([{ data: [{ main: 1, financial: 2 }, 'USD', 'CAD'] }]) === 'CAD' && currencyOf([{ data: [{ main: 1 }, 'THB'] }]) === 'THB' && currencyOf([]) === null, 'currencyOf: สกุลงบมาก่อนสกุลที่ quote · ไม่พบ = null');
  }).then(() => MM.oneSymbol('Y', false, { ...deps, finRow: (p, keys) => ({ datekey: ['TTM', fy(2025), fy(2024)], epsDiluted: [5, 5, 4] })[keys[0]] })).then((r) => {
    ok(r.median == null && r.used.length === 2, `MIN_POINTS: 2 ปี < ${MM.MIN_POINTS} → median null`);
    // open-item #32: median-multiples.js เคยนับทุกคอลัมน์ FY ที่ datekey parse ได้ (rows.length) ส่วน
    // fyYears ของ tools/fetch-fundamentals.js (Task 24) นับเฉพาะคอลัมน์ที่มี EPS(dil) จริง — สองตัวขัดกันได้
    // บนหุ้นเดียวกัน (FY ที่ไม่มี EPS แต่ datekey ยัง parse ได้ เช่น pre-IPO/ก่อนเข้าตลาด) ⇒ ตอนนี้ต้องนับเลขเดียวกัน
    return MM.oneSymbol('Z', false, { ...deps, finRow: (p, keys) => ({ datekey: ['TTM', fy(2025), fy(2024), fy(2023), fy(2022)], epsDiluted: [5, 5, 4, '-', 3] })[keys[0]] });
  }).then((r) => {
    ok(r.rows.length === 4, 'open-item #32: rows ยังมีครบ 4 คอลัมน์ FY ที่ datekey parse ได้ (คงไว้ให้ worker เห็นเหตุผลที่ปีนั้นถูกข้าม)');
    ok(r.fyYears === 3, 'open-item #32: fyYears นับเฉพาะ FY ที่มี EPS(dil) จริง (FY2023="-" ไม่นับ) = 3 ไม่ใช่ 4');
    const FF = require('../tools/fetch-fundamentals.js');
    ok(r.fyYears === FF.fyEpsCountFromArrays(['TTM', fy(2025), fy(2024), fy(2023), fy(2022)], [5, 5, 4, '-', 3]),
      'open-item #32: median-multiples.js ใช้ fyEpsCountFromArrays ตัวเดียวกับ fetch-fundamentals.js เป๊ะ — กันสองเครื่องมือดริฟท์กันอีก');
    // SHEL 29 ธ.ค. 69: ราคาต่อ ADR ÷ EPS ต่อหุ้นสามัญ ได้ P/E สองเท่าของจริง
    const A = MM.adrRatio, shel = { quoteEps: 11.04, tableEps: 5.74, tableShares: 5697e6, sharesOut: 2864748765 };
    ok(A(shel).ratio === 2, 'adrRatio: SHEL 1 ADR = 2 หุ้น');
    ok(A({ ...shel, quoteEps: 5.74, sharesOut: 5600e6 }).ratio === 1 && A({ ...shel, sharesOut: 5600e6 }).ratio === 1 && A({ ...shel, quoteEps: -1 }).ratio === 1, 'adrRatio: หุ้นปกติ · หลักฐานทางเดียว · ขาดทุน → ไม่ปรับ');
    ok(/ไม่มี EPS บวก/.test(A({ ...shel, quoteEps: -1 }).unchecked), 'adrRatio: หุ้นต่างกันแต่ขาดทุน → เตือน ไม่เงียบ');
    ok(A({ ...shel, quoteEps: 5.74 * 3 }).ratio === null, 'adrRatio: สองทางขัดกัน → null');
    return MM.oneSymbol('SHEL', false, { ...deps, fetchAdrRatio: async () => A(shel) });
  }).then((r) => {
    ok(Math.abs(r.median - 12.5) < 1e-9 && /1 ADR = 2/.test(MM.report(r)), 'oneSymbol: EPS คูณอัตรา ADR → มัธยฐาน 25x เหลือ 12.5x');
    return MM.oneSymbol('SHEL', false, { ...deps, fetchAdrRatio: async () => ({ ratio: null, e: 3, s: 2 }) });
  }).then((r) => {
    ok(r.median == null && /คนละหน่วยหุ้น/.test(MM.report(r)) && !/★ มัธยฐาน/.test(MM.report(r)), 'oneSymbol: หาอัตรา ADR ไม่ได้ → ไม่ให้มัธยฐาน');
    return MM.oneSymbol('SHEL:SHEL.L', false, { ...deps, fetchAdrRatio: async () => { throw new Error('ห้ามเรียก'); } });
  }).then((r) => {
    ok(Math.abs(r.median - 25) < 1e-9, 'oneSymbol: ระบุกระดานท้องถิ่นเอง → ไม่ปรับ ADR');
  });
};
