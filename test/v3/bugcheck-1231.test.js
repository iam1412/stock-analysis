'use strict';
// บั๊กจากรอบเพิ่มหุ้น 31 ธ.ค. 2569: จุดแรกกราฟหุ้น IPO · 52wk หลัง spin-off · ADS เล็กกว่าหุ้นสามัญ · W26 ที่ขอบปัด
const F = require('../../tools/fetch-fundamentals.js');
const U = require('../../tools/update-prices.js');
const DV = require('../../tools/derived-values.js');
const { parseVendor } = require('../../tools/queue/prep.js');
let bad = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) bad++; };

const ts = (d) => Date.parse(d + 'T14:30:00Z') / 1000;
const monthly = [{ ts: ts('2026-03-02'), close: 11.75 }, { ts: ts('2026-04-01'), close: 10.74 }];
const first = { ts: ts('2026-02-06'), close: 17.02 };
ok(U.withListingBar(monthly, first, first.ts, 0)[0].close === 17.02, 'IPO: เดือนเข้าตลาดที่ Yahoo ทิ้ง ถูกเติมด้วยราคาปิดวันแรก');
const same = U.withListingBar([{ ts: ts('2026-02-09'), close: 20 }, ...monthly], first, first.ts, 0);
ok(same.length === 3 && same[0].close === 17.02, 'IPO: เดือนเดียวกัน แทนสิ้นเดือนด้วยวันแรก (ไม่มีป้ายเดือนซ้ำ)');
ok(U.withListingBar([{ ts: ts('2025-06-02'), close: 1 }, ...monthly], first, first.ts, 0) === null, 'ประวัติยาวก่อน firstTradeDate (เปลี่ยนชื่อ) → ไม่แตะ');
ok(U.withListingBar(monthly, { ts: ts('2026-12-30'), close: 1 }, first.ts, 0) === null, 'แท่งรายวันห่างวันเข้าตลาด → ไม่แตะ');

const D = [1, 2, 3, 4];
ok(U.firstRealBar(D, { close: [200, 270, 221.01, 220.19], volume: [400, 9e3, 4.1e6, 1e7] }).close === 221.01, 'HONA: ข้ามวันซื้อขายล่วงหน้าที่แทบไม่มีปริมาณ');
ok(U.firstRealBar(D, { close: [73.79, 73.1, 75, 75], volume: [28, 151, 1000, 900] }).close === 73.79, 'SUNB: วันแรกปริมาณ 2.8% ยังนับเป็นวันจริง');
ok(U.firstRealBar(D, { close: [null, 5, 6, 7] }).close === 5, 'ไม่มีข้อมูลปริมาณ → วันแรกที่มีราคา');

const v = parseVendor('[1] Yahoo quoteSummary (REZI):\n    price=19.95 epsTTM=1.73 epsFwd=2.2 PE=11.5 fwdPE=9.1 divYield=0% target=31.5 (n=6) 52wk=15.9–29.89 ROE=20.33%\n[2] StockAnalysis (stocks/REZI):\n    price=20 epsTTM=1.58 PE=12.66 div=n/a target=31.50 52wk=15.9–42.95 earnings=x\n');
ok(v.hi52 === 29.89 && v.lo52 === 15.9 && v.epsTTM === 1.58, '52wk ยึด Yahoo (ปรับ spin-off) · ช่องอื่นยังยึด SA');

const gmab = F.adrRatio({ quoteEps: 1.10, tableEps: 11.69, tableShares: 62.4e6, sharesOut: 632950310 });
ok(gmab.ratio === 0.1, 'GMAB: 1 ADS = 0.1 หุ้นสามัญ');
ok(F.adrRatio({ quoteEps: 1, tableEps: 1, tableShares: 62e6, sharesOut: 620e6 }).ratio === 1, 'หุ้นเพิ่มแต่ EPS ฐานเดียว → ไม่ปรับ');
ok(F.adrRatio({ quoteEps: 2.89, tableEps: 15427, tableShares: 75.7e6, sharesOut: 302e6 }).ratio === 1, 'งบคนละสกุล (PKX) → พฤติกรรมเดิม ให้ตัวตรวจสกุลเงินจัดการ');
const page = { fd: { datekey: 0, epsdil: 1, sharesDiluted: 2 }, arr: [[3], [4], [5], 'TTM', 11.69, 62.4] };
const out = F.toAdrBasis(page, 0.1);
ok(F.finRow(out, ['epsdil'])[0] === 1.169 && F.finRow(out, ['sharesDiluted'])[0] === 624, 'ratio 0.1: EPS ÷10 · หุ้น ×10');

const html = (big, cls) => `<div class="mos-verdict ok"><div class="big">${big}</div></div><div class="vcell"><div class="k">ส่วนต่างจากราคา</div><div class="v ${cls}">MOS ~ ${big}</div></div>`;
const colorOk = (big, cls) => DV.summaryPlan(html(big, cls)).colorOk;
ok(colorOk('+20%', 'ok') && colorOk('+20%', 'good') && colorOk('−10%', 'ok') && colorOk('−10%', 'bad'), 'W26: สีจาก MOS ดิบใกล้ขอบที่ปัดเศษ ไม่เตือน');
ok(!colorOk('+20%', 'bad') && !colorOk('+15%', 'bad') && !colorOk('+21%', 'ok') && !colorOk('−11%', 'ok') && !colorOk('+5%', 'bad'), 'W26: สีผิดจริงยังเตือน');
if (bad) process.exitCode = 1;   // v3-test รันหลายไฟล์ใน process เดียว
