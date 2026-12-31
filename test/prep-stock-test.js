#!/usr/bin/env node
'use strict';
/**
 * prep-stock-test.js — unit-test tools/prep-stock.js แบบ offline (ไม่ยิง network)
 * ตรวจ parseDeltas (อ่าน Δ จาก output ของ fetch-fundamentals — format ของเราเอง)
 * + verdict (เกณฑ์ ✅≤2 / ⚠2–5 / 🛑>5 exit 2 ตาม invariant CLAUDE.md §2) + parseArgs
 * + ★ จุดบอด 2 ข้อที่ทำเลขเผยแพร่ผิดจริง (17 ส.ค. 2569 — เคลียร์คิว price-flags 12 ตัว):
 *   (1) หุ้นคงเหลือ [2b] แยกจากแถว Shares ถัวเฉลี่ยปรับลดใน [3]  (2) EPS ทางที่ 3 จากตาราง [3]
 * round-trip: สร้างบรรทัดด้วย formatter ของ fetch-fundamentals จริง → ป้อนเข้า parseDeltas
 * (require ไฟล์นั้นได้เพราะ main() ถูก guard ด้วย require.main — ถ้า guard หลุด test นี้จะยิงเน็ต)
 */
const P = require('../tools/prep-stock.js');
const F = require('../tools/fetch-fundamentals.js');

let nOK = 0, nFail = 0;
function ok(cond, label, detail) {
  if (cond) { nOK++; return; }
  nFail++;
  console.error(`✗ ${label}${detail ? ' — ' + detail : ''}`);
}
// เคสแบบ async (fromForecast คืน promise) — tally ท้ายไฟล์ต้องรอก่อนพิมพ์ (แบบเดียวกับ test/update-prices-test.js)
let pending = null;

// ---------- fixture builders (โครง devalue: object เก็บ index ชี้กลับเข้า array เดียวกัน) ----------
function makeFinPage(rows) {
  const arr = []; const fd = {};
  const push = (v) => { arr.push(v); return arr.length - 1; };
  for (const [k, vals] of Object.entries(rows)) fd[k] = push(vals.map((v) => (v == null ? -1 : push(v))));
  return { arr, fd, src: 'test' };
}
function makeStatsPayload(cards) {
  const arr = []; const objs = [];
  const push = (v) => { arr.push(v); return arr.length - 1; };
  for (const c of cards)
    objs.push({ id: push(c.id), title: push(c.title), value: push(c.value), hover: c.hover == null ? -1 : push(c.hover) });
  objs.forEach((o) => arr.push(o));
  return { nodes: [{ type: 'data', data: ['noise', 42] }, { type: 'data', data: arr }] };
}
// AMATA 17 ส.ค. 2569 — quote 2 เจ้าตรงกันที่ ฿4.48 แต่ตารางย้อนกลับได้ = ฿3.22
const amataFin = makeFinPage({
  datekey: ['TTM', '2025-12-31'], epsDiluted: [3.22, 2.74],
  netIncome: [3698e6, 3149e6], sharesDiluted: [1149e6, 1150e6],
});

// ---------- parseDeltas (fixture = format จริงจาก fetch-fundamentals.js) ----------
const outBoth = 'Δ ราคา=0.12% · Δ EPS(TTM)=1.5% — เกณฑ์: ราคา ≤2% · EPS ตรงกัน/±2% → ผ่าน · ขัดกัน = หยุดตาม SKILL (อย่าเดา)\n'
  + F.epsTableLine(1.23, 'SA', F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], epsDiluted: [1.21], netIncome: [674e6], sharesDiluted: [557e6] })));
const d1 = P.parseDeltas(outBoth);
ok(d1.dP === 0.12 && d1.dE === 1.5 && d1.single === false, 'parseDeltas: อ่าน Δ ราคา+EPS', JSON.stringify(d1));

const outNoEps = 'Δ ราคา=3.40% · Δ EPS(TTM)=เทียบไม่ได้ — เกณฑ์: ...';
const d2 = P.parseDeltas(outNoEps);
ok(d2.dP === 3.4 && d2.dE === null, 'parseDeltas: EPS เทียบไม่ได้ → dE null', JSON.stringify(d2));

const outSingle = '⚠ ได้แหล่งเดียว — ต้องยืนยันแหล่งอิสระที่ 2 ก่อนเขียนตัวเลข (WebFetch targeted)';
const d3 = P.parseDeltas(outSingle);
ok(d3.dP === null && d3.single === true, 'parseDeltas: แหล่งเดียว → single', JSON.stringify(d3));

// ---------- verdict — เกณฑ์ราคา: ≤2 ✅ · 2–5 ⚠ · >5 🛑 exit 2 ----------
const vPass = P.verdict(d1); // d1 = ราคา 0.12 + EPS 1.5 + ตาราง [3] ตรง → ✅ ครบ 3 บรรทัด
ok(vPass.exitCode === 0 && /✅/.test(vPass.text) && !/⚠|🛑/.test(vPass.text), 'verdict: ราคา 0.12 + EPS 1.5 + ตาราง ตรง → ✅ ล้วน', vPass.text);
ok(vPass.text.split('\n').length === 3, 'verdict: มี 3 บรรทัด (ราคา · EPS quote · EPS ตาราง [3])', vPass.text);

ok(P.verdict({ dP: 2.0, dE: 1.0, single: false }).exitCode === 0 && /✅/.test(P.verdict({ dP: 2.0, dE: 1.0, single: false }).text.split('\n')[0]), 'verdict: ขอบเขตราคา 2.0 พอดี → ✅');
const vWarn = P.verdict({ dP: 2.1, dE: 1.0, single: false });
ok(vWarn.exitCode === 0 && /⚠/.test(vWarn.text), 'verdict: ราคา 2.1 → ⚠ ตรวจเพิ่ม (exit 0)', vWarn.text);
ok(P.verdict({ dP: 5.0, dE: 1.0, single: false }).exitCode === 0, 'verdict: ขอบเขตราคา 5.0 พอดี → ยัง exit 0');
const vStop = P.verdict({ dP: 5.1, dE: 1.0, single: false });
ok(vStop.exitCode === 2 && /🛑/.test(vStop.text) && /หยุด/.test(vStop.text), 'verdict: ราคา 5.1 → 🛑 exit 2 (invariant >5%)', vStop.text);

// EPS: เกิน 2 → ⚠ ขัดกัน (ไม่ hard-fail) · เทียบไม่ได้ → ⚠
const vEps = P.verdict({ dP: 0.5, dE: 8.0, single: false });
ok(vEps.exitCode === 0 && /⚠/.test(vEps.text) && /EPS/.test(vEps.text), 'verdict: EPS 8% → ⚠ ขัดกัน exit 0', vEps.text);
const vEpsNull = P.verdict({ dP: 0.5, dE: null, single: false });
ok(vEpsNull.exitCode === 0 && /⚠/.test(vEpsNull.text), 'verdict: EPS เทียบไม่ได้ → ⚠');

// แหล่งเดียว → ⚠ cross-verify มือ, exit 0 (fallback WebFetch targeted ยังใช้ได้)
const vSingle = P.verdict({ dP: null, dE: null, single: true });
ok(vSingle.exitCode === 0 && /⚠/.test(vSingle.text) && /แหล่ง/.test(vSingle.text), 'verdict: แหล่งเดียว → ⚠ exit 0', vSingle.text);

// ================= จุดบอด 2: EPS ทางที่ 3 (quote ↔ ตาราง [3]) =================
// AMATA regression — quote 2 เจ้าตรงกันเป๊ะ (dE=0) แต่ตารางที่ย้อนกลับได้ต่าง 39% ⇒ ต้อง ⚠ และ **ห้าม** เปลี่ยน exit code
const t3 = F.tableEpsTTM(amataFin);
ok(t3.eps === 3.22 && t3.shares === 1149e6 && !t3.err, 'tableEpsTTM: อ่านคอลัมน์ TTM (EPS 3.22 · shares 1,149M)', JSON.stringify(t3));

const amataLine = F.epsTableLine(4.48, 'SA', t3);
const dA = P.parseDeltas('Δ ราคา=0.00% · Δ EPS(TTM)=0.0% — เกณฑ์: ...\n' + amataLine);
ok(dA.hasT === true && Math.abs(dA.dT - 39.2) < 0.2 && dA.epsQuote === 4.48 && dA.epsTable === 3.22,
  'round-trip: epsTableLine (AMATA) → parseDeltas ได้ dT/quote/ตาราง', JSON.stringify(dA) + ' | ' + amataLine);

const vA = P.verdict({ dP: 0, dE: 0, single: false, ...dA });
const lA = vA.text.split('\n');
ok(vA.exitCode === 0, '★ AMATA: EPS ขัดตาราง 39% → WARN เท่านั้น exit ยัง 0 (สัญญา exit code ไม่เปลี่ยน)', String(vA.exitCode));
ok(vA.exitCode !== 2, '★ AMATA: ห้าม hard-fail เป็น exit 2 (สงวนไว้ให้ราคาขัด >5% เท่านั้น)');
ok(/^✅/.test(lA[0]) && /^✅/.test(lA[1]) && /^⚠/.test(lA[2]) && /ตาราง \[3\]/.test(lA[2]),
  '★ AMATA: ราคา ✅ · EPS(TTM) ✅ · ตาราง [3] ⚠ (false pass ถูกจับได้)', vA.text);
ok(/4\.48/.test(lA[2]) && /3\.22/.test(lA[2]) && /epsFwd/.test(lA[2]),
  'AMATA: บรรทัดเตือนมีทั้งสองค่า + ตัวตัดสินรอง epsFwd', lA[2]);

// หุ้นขาดทุน EPS ใกล้ 0 — −0.77 vs −0.79 = 2.5% แต่ต่างจริง 0.02 ⇒ ทั้งสองไฟล์ต้องตัดสินตรงกันว่า ✅
const aaoiT = F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], epsDiluted: [-0.79], netIncome: [-57e6], sharesDiluted: [72.9e6] }));
const aaoiLine = F.epsTableLine(-0.77, 'SA', aaoiT);
ok(/✅/.test(aaoiLine), 'epsTableLine: EPS ใกล้ 0 ต่าง 0.02 → ✅ (abs tolerance)', aaoiLine);
const vAaoi = P.verdict({ dP: 0.5, dE: 2.5, single: false, ...P.parseDeltas('Δ ราคา=0.50%\n' + aaoiLine) });
ok(/✅ EPS quote ↔ ตาราง/.test(vAaoi.text), '★ verdict ต้องไม่ขัดกับบรรทัด ✅ ของ fetch-fundamentals (abs tolerance ตรงกัน)', vAaoi.text);

// ไม่มีคอลัมน์ TTM → เทียบไม่ได้ (ห้ามเอา FY ล่าสุดมาเทียบ EPS(TTM) = warn ปลอม)
const noTtm = F.tableEpsTTM(makeFinPage({ datekey: ['2025-12-31'], epsDiluted: [2.74] }));
ok(noTtm.err && noTtm.eps == null, 'tableEpsTTM: ไม่มีคอลัมน์ TTM → err', JSON.stringify(noTtm));
const naLine = F.epsTableLine(4.48, 'SA', noTtm);
const dNa = P.parseDeltas('Δ ราคา=0.00%\n' + naLine);
ok(dNa.hasT === true && dNa.dT === null, 'parseDeltas: "เทียบไม่ได้" → hasT true แต่ dT null', naLine);
const vNa = P.verdict({ dP: 0, dE: 0, single: false, ...dNa });
ok(vNa.exitCode === 0 && /⚠.*ตาราง \[3\] เทียบไม่ได้/.test(vNa.text), 'verdict: ตาราง [3] เทียบไม่ได้ → ⚠ exit 0', vNa.text);

// ไม่มีตาราง [3] เลย (financials ล่ม) → ยังต้องได้บรรทัด "เทียบไม่ได้" ไม่ใช่ crash
ok(/เทียบไม่ได้/.test(F.epsTableLine(4.48, 'SA', F.tableEpsTTM(null))), 'epsTableLine: ไม่มีตาราง → เทียบไม่ได้');
ok(/เทียบไม่ได้/.test(F.epsTableLine(null, 'SA', t3)), 'epsTableLine: ไม่มี EPS จาก quote → เทียบไม่ได้');

// back-compat: output รุ่นเก่า/ไม่มีบรรทัดนี้ → verdict ต้องไม่พัง และเตือนว่ายังไม่ได้เทียบทางที่ 3
const vNoLine = P.verdict({ dP: 0.1, dE: 0.1, single: false });
ok(vNoLine.exitCode === 0 && /⚠ ไม่มีบรรทัดเทียบ EPS/.test(vNoLine.text), 'verdict: ไม่มีบรรทัดตาราง [3] → ⚠ (ไม่ throw)', vNoLine.text);
// แหล่ง quote เหลือเจ้าเดียว แต่ยังเทียบกับตารางได้ — ต้องไม่ถูกกลืนโดย early-return "ได้แหล่งเดียว"
const dSingleT = P.parseDeltas('⚠ ได้แหล่งเดียว — ต้องยืนยันแหล่งอิสระที่ 2\n' + amataLine);
ok(dSingleT.single === true && Math.abs(dSingleT.dT - 39.2) < 0.2, 'parseDeltas: แหล่งเดียว + ยังอ่าน dT ได้', JSON.stringify(dSingleT));
const vSingleT = P.verdict(dSingleT);
ok(vSingleT.exitCode === 0 && /แหล่งเดียว/.test(vSingleT.text) && /ตาราง \[3\]/.test(vSingleT.text),
  'verdict: แหล่งเดียว → ยังโชว์ผลเทียบตาราง [3]', vSingleT.text);

// ===== จุดบอด 3: คำอธิบายที่มาของ EPS ในตาราง [3] (บั๊ก COHR 19 ส.ค. 2569) =====
// เดิมพิมพ์ "= NI 770 ÷ 195M หุ้น" ต่อท้าย EPS 4.12 ทั้งที่ 770÷195 = 3.95 — verdict (Δ 0.0%) ถูก แต่ "ที่มา" ผิด
// อันตรายเพราะ SKILL ห้าม worker WebFetch ซ้ำ ⇒ ใครหารตามสูตรนั้นจะได้ 3.95 แล้วไล่แก้ EPS/FV/P-E ผิดฐานทั้งใบ
// ตัวตั้งที่ถูก = กำไร**รวมก่อน**ปันผลบุริมสิทธิ (if-converted) 805 ÷ 195.4 = 4.12 — ยืนยันด้วย SEC XBRL EarningsPerShareDiluted
const cohrT = F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], epsDiluted: [4.12], netIncome: [769.9e6], sharesDiluted: [195.4e6] }));
ok(cohrT.eps === 4.12 && cohrT.from === 'EPS(dil) TTM' && Math.abs(cohrT.derived - 3.94) < 0.01,
  'tableEpsTTM: คืน derived (NI÷Shares) แยกจาก eps ที่แสดง', JSON.stringify(cohrT));
const recCohr = F.epsReconcile(cohrT);
ok(recCohr.show === false && Math.abs(recCohr.pct - 4.4) < 0.2, 'epsReconcile: COHR ย้อนกลับไม่ได้ (ต่าง 4.4%) → ห้ามพิมพ์สูตร', JSON.stringify(recCohr));

const cohrLine = F.epsTableLine(4.12, 'SA', cohrT);
ok(!/= NI [\d,.]+ ÷/.test(cohrLine), '★ COHR: ห้ามพิมพ์สูตร "= NI … ÷ … หุ้น" ที่คำนวณไม่ตรงกับ EPS ที่แสดง (บั๊กเดิม)', cohrLine);
ok(!/ตาราง=4\.12 = NI/.test(cohrLine), '★ COHR: บรรทัดเดิม "ตาราง=4.12 = NI 770 ÷ 195M หุ้น" ต้องหายไป', cohrLine);
ok(/✅ ฐานเดียวกัน/.test(cohrLine), '★ COHR: verdict เดิมต้องไม่เปลี่ยน — quote 4.12 ↔ ตาราง 4.12 ยังเป็น ✅', cohrLine);
ok(/บุริมสิทธิแปลงสภาพ/.test(cohrLine) && /if-converted/.test(cohrLine) && /EarningsPerShareDiluted/.test(cohrLine),
  '★ COHR: มีคำเตือนพร้อมสาเหตุ (บุริมสิทธิ/if-converted) + ทางยืนยัน (XBRL)', cohrLine);
ok(/ห้ามหาร NI÷Shares เอง/.test(cohrLine) && /3\.94/.test(cohrLine),
  'COHR: คำเตือนบอกทั้งค่าที่หารเองได้ (3.94) และคำสั่งห้ามใช้', cohrLine);

// ★ สาเหตุไม่ได้มีแค่บุริมสิทธิ — CAMT (หุ้นกู้แปลงสภาพ) ตกกับดักเดียวกัน วัดจริง 19 ส.ค. 69: EPS(dil) 0.78 vs NI÷Shares 0.74
// ถ้าคำเตือนพูดถึงแต่ "บุริมสิทธิ" worker ที่ดู CAMT (ไม่มีบุริมสิทธิ) จะปัดตกคำเตือนแล้วหารเองต่อ
ok(/ดอกเบี้ย/.test(cohrLine) && /หุ้นกู้แปลงสภาพ/.test(cohrLine) && /CAMT/.test(cohrLine),
  '★ คำเตือนต้องครอบคลุมหุ้นกู้แปลงสภาพ (ดอกเบี้ยหลังภาษีบวกกลับ) ไม่ใช่บุริมสิทธิอย่างเดียว', cohrLine);

// round-trip — format contract ต้องไม่พัง: dT=0 · ตาราง=4.12 (ไม่ใช่ 3.95 ที่หารเอง)
const dC = P.parseDeltas('Δ ราคา=0.00% · Δ EPS(TTM)=0.0% — เกณฑ์: ...\n' + cohrLine);
ok(dC.hasT === true && dC.dT === 0 && dC.epsQuote === 4.12 && dC.epsTable === 4.12,
  '★ round-trip: parseDeltas ยังอ่าน COHR ได้ครบ (dT=0 · ตาราง=4.12)', JSON.stringify(dC) + ' | ' + cohrLine);
const vC = P.verdict({ dP: 0, dE: 0, single: false, ...dC });
ok(vC.exitCode === 0 && /✅ EPS quote ↔ ตาราง/.test(vC.text), '★ COHR: verdict ยัง ✅ exit 0 (บั๊กอยู่ที่คำอธิบาย ไม่ใช่คำตัดสิน)', vC.text);

// ตาราง [3] ไม่มีแถว EPS(dil) → ค่าที่แสดง = NI÷Shares จริง ๆ ⇒ ต้องพิมพ์สูตรตามเดิม + เตือนความเสี่ยง if-converted
const derT = F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], netIncome: [770e6], sharesDiluted: [195.4e6] }));
ok(derT.from === 'NI÷Shares' && F.epsReconcile(derT).show === true, 'epsReconcile: ค่าที่แสดงคือผลหารเอง → พิมพ์สูตรได้', JSON.stringify(derT));
const derLine = F.epsTableLine(4.12, 'SA', derT);
ok(/= NI 770 ÷ 195M หุ้น/.test(derLine), 'epsTableLine: เส้นทาง NI÷Shares ยังพิมพ์สูตรเหมือนเดิม', derLine);
ok(/ไม่มีแถว EPS\(dil\)/.test(derLine) && /ตราสารแปลงสภาพ/.test(derLine) && /COHR\/CAMT/.test(derLine),
  '★ derived path: เตือนว่าอาจผิดฐานถ้ามีบุริมสิทธิแปลงสภาพ (ตัวหารเองต่ำกว่าจริง)', derLine);

// ไม่ regress ของเดิม: AMATA/AAOI/first fixture ย้อนกลับได้ ⇒ สูตรต้องยังอยู่
ok(/= NI 3,698 ÷ 1,149M หุ้น/.test(amataLine), 'ไม่ regress: AMATA (3698÷1149=3.22) ยังพิมพ์สูตร', amataLine);
ok(/= NI -57\.0 ÷ 72\.9M หุ้น/.test(aaoiLine), 'ไม่ regress: AAOI (EPS ใกล้ 0, abs tol) ยังพิมพ์สูตร', aaoiLine);
ok(/= NI 674 ÷ 557M หุ้น/.test(outBoth), 'ไม่ regress: fixture แรก (674÷557=1.21) ยังพิมพ์สูตร', outBoth);
ok(F.epsBasisNote(cohrT, F.epsReconcile(cohrT)) != null && F.epsBasisNote(amataFin && t3, F.epsReconcile(t3)) === null,
  'epsBasisNote: คืนบรรทัดเตือนเฉพาะเคสที่ไม่ตรง (COHR) · เคสที่ตรง (AMATA) = null');
ok(F.epsBasisNote(F.tableEpsTTM(null), F.epsReconcile(F.tableEpsTTM(null))) === null, 'epsBasisNote: ไม่มีตาราง → null ไม่ throw');

// ================= จุดบอด 1: หุ้นคงเหลือ ≠ แถว Shares ถัวเฉลี่ยปรับลด =================
ok(F.statNum('46,044,477') === 46044477 && F.statNum('7.61B') === 7.61e9 && F.statNum('46.04M') === 46.04e6
  && F.statNum('1.15B') === 1.15e9 && F.statNum('-') === null && F.statNum(undefined) === null, 'statNum: คอมมา/K-M-B-T/ค่าเสีย');

const camtStats = F.statsFromPayload(makeStatsPayload([
  { id: 'sharesOutClass', title: 'Current Share Class', value: '46.04M', hover: '46,044,477' },
  { id: 'sharesout', title: 'Shares Outstanding', value: '46.04M', hover: '46,044,477' },
  { id: 'marketcap', title: 'Market Cap', value: '7.61B' },
  { id: 'float', title: 'Float', value: '28.48M', hover: '28,481,079' },
]));
ok(camtStats.sharesOut.num === 46044477 && camtStats.marketCap.text === '7.61B' && camtStats.sharesOut.text === '46.04M',
  '★ statsFromPayload: ได้หุ้นคงเหลือเต็มความละเอียดจาก hover (ไม่ใช่ 46.04M ที่ปัดแล้ว)', JSON.stringify(camtStats));

// CAMT: ปรับลด (51.0M) > คงเหลือ (46.04M) — ทิศทางเดาไม่ได้ ⇒ ต้องเตือน
const lCamt = F.statsLines(camtStats, null, 51.0e6).join('\n');
ok(/Shares Outstanding=46,044,477/.test(lCamt) && /⚠/.test(lCamt) && /ต่ำกว่า.*9\.7%|ต่ำกว่า.*9\.8%/.test(lCamt),
  '★ statsLines: Δ vs แถว Shares [3] เกิน 3% → ⚠ พร้อมทิศทาง', lCamt);
ok(/ห้ามสลับฐาน/.test(lCamt), 'statsLines: เตือนห้ามสลับฐาน (EPS×คงเหลือ / กำไร÷คงเหลือ)', lCamt);
ok(!/หลายคลาสหุ้น/.test(lCamt), 'statsLines: คลาสเดียว → ไม่ต้องเตือน multi-class', lCamt);

// dilution ต่ำ (AMATA 1.150B vs 1.149B) → ✅ แต่ยังสั่งให้ใช้ค่าคงเหลือเป็นฐาน
const lAmata = F.statsLines(F.statsFromPayload(makeStatsPayload([
  { id: 'sharesout', title: 'Shares Outstanding', value: '1.15B', hover: '1,150,000,000' },
  { id: 'marketcap', title: 'Market Cap', value: '35.94B', hover: '35,937,500,000' },
])), null, 1149e6).join('\n');
ok(/✅/.test(lAmata) && !/⚠/.test(lAmata) && /ฐานต่อหุ้น/.test(lAmata), 'statsLines: dilution ต่ำ → ✅', lAmata);

// RDDT: หลายคลาส — ★ SA คิด market cap จาก "หุ้นรวมทุกคลาส" (แก้ข้อความที่เคยเขียนกลับด้าน 18 ส.ค. 69)
const lRddt = F.statsLines(F.statsFromPayload(makeStatsPayload([
  { id: 'sharesOutClass', title: 'Current Share Class', value: '146.10M', hover: '146,103,200' },
  { id: 'sharesout', title: 'Shares Outstanding', value: '192.40M', hover: '192,396,510' },
  { id: 'marketcap', title: 'Market Cap', value: '34.26B' },
])), null, 203e6).join('\n');
ok(/หลายคลาสหุ้น/.test(lRddt) && /146\.10M/.test(lRddt) && /192,396,510/.test(lRddt),
  '★ statsLines: dual-class → เตือนพร้อมบอกทั้งสองฐาน', lRddt);
// ★ ข้อความต้องชี้ว่า market cap หารด้วย "หุ้นรวมทุกคลาส" — เคยเขียนกลับด้านจนเกือบทำให้ worker คิดมูลค่าต่อหุ้นผิด (เคส CBRS 18 ส.ค. 69)
ok(/รวมทุกคลาส/.test(lRddt) && !/คิดจากคลาสที่จดทะเบียนเท่านั้น/.test(lRddt),
  '★ statsLines: ต้องไม่บอกว่า Market Cap คิดจากคลาสจดทะเบียนเท่านั้น (ผิด — วัดจริง 31.65B ÷ 192.40M = ราคาจริง)', lRddt);

// ★ ระยะ 1 review ข้อ 3: เมื่อ capLine(...) จะยิง ⚠ ตามหลัง บรรทัด Market Cap ของ statsLines ต้องไม่ขัดกันเอง
// (เดิมสั่ง "ห้ามคิดเองจากฐานอื่น" พร้อมกับ ⚠ ที่บอกให้ใช้ หุ้น×ราคา แทน — ขัดกันตรง ๆ)
const statsForCap = { sharesOut: { num: 100e6, text: '100.00M' }, marketCap: { text: '4,200M' } };
const lCapFires = F.statsLines(statsForCap, null, null, true).join('\n');
ok(!/ห้ามคิดเองจากฐานอื่น/.test(lCapFires) && /SA ล้าหลัง — ดูบรรทัด ⚠ ถัดไป/.test(lCapFires),
  '★ statsLines: capFires=true → Market Cap ไม่พูด "ห้ามคิดเอง" แล้วชี้ไปบรรทัด ⚠ แทน', lCapFires);
const lCapQuiet = F.statsLines(statsForCap, null, null, false).join('\n');
ok(/ห้ามคิดเองจากฐานอื่น/.test(lCapQuiet) && !/SA ล้าหลัง/.test(lCapQuiet),
  'statsLines: capFires=false (หรือไม่ส่งพารามิเตอร์) → suffix เดิมคงอยู่ (back-compat)', lCapQuiet);
const lCapDefault = F.statsLines(statsForCap, null, null).join('\n');
ok(/ห้ามคิดเองจากฐานอื่น/.test(lCapDefault), 'statsLines: ไม่ส่ง capFires เลย → default = เดิม (back-compat กับ call site เก่า)', lCapDefault);

// /statistics/ ล่ม → บอกทางออก ไม่ใช่เงียบ (silent degrade = จุดบอดเดิม)
const lFail = F.statsLines(null, 'HTTP 403', 51e6).join('\n');
ok(/✗/.test(lFail) && /403/.test(lFail) && /statistics/.test(lFail) && /ห้ามใช้แถว Shares ใน \[3\]/.test(lFail),
  'statsLines: ดึงไม่ได้ → ✗ + สั่งห้ามใช้แถว Shares แทน', lFail);
ok(F.statsLines(null, null, null).length === 1, 'statsLines: ไม่มีทั้งสถิติและตาราง → 1 บรรทัด ไม่ throw');
// ★ pin ตัวแยกแยะที่ canary ใช้: บรรทัด ✗ ต้อง **ไม่มี** "Shares Outstanding=" ไม่งั้น grep ของ canary ผ่านทั้งที่แหล่งตาย
ok(!lFail.includes('Shares Outstanding=') && lCamt.includes('Shares Outstanding='),
  '★ canary discriminator: "Shares Outstanding=" มีเฉพาะตอนดึงได้จริง', lFail);

// ป้ายแถวในตาราง [3] ต้องบอกนิยามในตัวเอง + footnote ใช้ถ้อยคำเต็มตามที่เจ้าของกำหนด
ok(F.SHARES_LABEL === 'Shares(wAvgDil)' && /Shares/.test(F.SHARES_LABEL), 'SHARES_LABEL: มีคำว่า Shares (canary grep ยังผ่าน)');
ok(F.SHARES_NOTE.includes('หุ้นถัวเฉลี่ยถ่วงน้ำหนักปรับลด (TTM) — ห้ามใช้เป็นหุ้นคงเหลือ') && F.SHARES_NOTE.includes(F.SHARES_LABEL),
  '★ SHARES_NOTE: ถ้อยคำเตือนครบตามที่กำหนด', F.SHARES_NOTE);

// #10 (open-items — CAMT/POET/AAOI): SHARES_NOTE มีข้อความอยู่แล้วตั้งแต่ 17 ส.ค. 69 แต่ไม่เคยมีเทสยืนยันว่า
// printFinancialTable *พิมพ์จริง* เมื่อตาราง [3] มีแถว Shares(wAvgDil) — จับ console.log แทน (ฟังก์ชันพิมพ์ตรง ไม่คืนสตริง)
function captureLog(fn) {
  const lines = [];
  const orig = console.log;
  console.log = (s) => lines.push(String(s));
  try { fn(); } finally { console.log = orig; }
  return lines.join('\n');
}
const tableWithShares = captureLog(() => F.printFinancialTable([amataFin, null, null], null));
ok(tableWithShares.includes(F.SHARES_NOTE), 'printFinancialTable: พิมพ์ SHARES_NOTE เมื่อตาราง [3] มีแถว Shares(wAvgDil) (fixture amataFin)', tableWithShares);
ok(tableWithShares.includes(F.SHARES_LABEL), 'printFinancialTable: หัวแถวใช้ป้าย SHARES_LABEL จริง (ไม่ใช่ "Shares" เฉย ๆ)', tableWithShares);
const noSharesFin = makeFinPage({ datekey: ['TTM', '2025-12-31'], epsDiluted: [3.22, 2.74] });
const tableNoShares = captureLog(() => F.printFinancialTable([noSharesFin, null, null], null));
ok(!tableNoShares.includes(F.SHARES_NOTE), 'printFinancialTable: ไม่มีแถว Shares ในตาราง [3] → ไม่พิมพ์ SHARES_NOTE (ไม่ฟ้องเดา)', tableNoShares);

// ★ ระยะ 1 review ข้อ 2: "FY ที่มี EPS(dil) จริง: N" ต้องนับจาก**แถวเต็ม** ไม่ใช่คอลัมน์ที่ถูกตัดด้วยเพดานพิมพ์ nCol=6
// (TTM+5 ปี) — เดิม tools/queue/prep.js ต้องพึ่ง parseFyYears นับ token บนตารางที่พิมพ์จริงเท่านั้น ⇒ บริษัทที่มีงบ
// >5 ปีจริงจะถูกรายงานว่ามี FY น้อยกว่าจริง (ปนกับเพดานพิมพ์)
ok(/FY ที่มี EPS\(dil\) จริง: 1/.test(tableWithShares), 'printFinancialTable: พิมพ์ "FY ที่มี EPS(dil) จริง: N" (fixture amataFin มี TTM+1 FY)', tableWithShares);
const eightFY = makeFinPage({
  datekey: ['TTM', '2025-12-31', '2024-12-31', '2023-12-31', '2022-12-31', '2021-12-31', '2020-12-31', '2019-12-31', '2018-12-31'],
  epsDiluted: [5.0, 4.8, 4.6, 4.4, 4.2, 4.0, 3.8, 3.6, 3.4],
});
const eightOut = captureLog(() => F.printFinancialTable([eightFY, null, null], null));
ok(/FY ที่มี EPS\(dil\) จริง: 8/.test(eightOut), '★ printFinancialTable: บริษัทมีงบ 8 ปีจริง (TTM+8) → นับจากแถวเต็ม ได้ 8 (ไม่ใช่เพดานพิมพ์)', eightOut);
const headerLine = eightOut.split('\n').find((l) => /FY2025/.test(l));
ok(!!headerLine && (headerLine.match(/FY\d{4}/g) || []).length === 5,
  '★ printFinancialTable: ตารางที่พิมพ์จริงยังคุมเพดาน TTM+5 ปี (5 คอลัมน์ FY) แม้บริษัทมีงบ 8 ปีจริง', headerLine);

// ---------- ปันผล: yield ที่ย้อนกลับได้ (dps ÷ ราคา) ----------
const yA = F.yieldLine(1.10, 31.25, 0.0432, 3.52); // AMATA: Yahoo 4.32% ย้อนกลับไม่ลงตัว · SA 3.52% ลงตัว
ok(/= 3\.52%/.test(yA) && /⚠/.test(yA) && /Yahoo/.test(yA) && !/⚠ SA/.test(yA), 'yieldLine: Yahoo ไม่ลงตัว → ⚠ ยึด dps÷ราคา', yA);
ok(/Yahoo=4\.32%/.test(yA), 'yieldLine: พิมพ์ค่า vendor ตรง ๆ ไม่แปลงหน่วยเงียบ ๆ', yA);
ok(/✅/.test(F.yieldLine(1.10, 31.25, 0.0352, 3.52)), 'yieldLine: ลงตัวทั้งคู่ → ✅');
ok(F.yieldLine(0, 31.25, 0.04, 4) === null && F.yieldLine(1.1, 0, null, null) === null, 'yieldLine: ไม่มี dps/ราคา → null (ไม่พิมพ์)');

// ---------- parseArgs ----------
const a1 = P.parseArgs(['AAPL']);
ok(a1.symbol === 'AAPL' && a1.th === false && a1.update === false && a1.brand === null, 'parseArgs: default NEW/US');
const a2 = P.parseArgs(['advanc', '--th', '--update']);
ok(a2.symbol === 'ADVANC' && a2.th === true && a2.update === true, 'parseArgs: --th --update + upper-case');
const a3 = P.parseArgs(['CGNX', '--brand', '#ffcc00']);
ok(a3.brand === '#ffcc00', 'parseArgs: --brand hex');
ok(P.parseArgs([]).error != null, 'parseArgs: ไม่มี symbol → error');
ok(P.parseArgs(['CGNX', '--brand', 'ffcc00']).error != null, 'parseArgs: brand ไม่ใช่ #rrggbb → error');
ok(P.parseArgs(['CGNX', '--brand']).error != null, 'parseArgs: --brand ไม่มีค่า → error');

// ---------- WS9(a) ระยะ 1: entity mismatch (6O) + SA cap vs หุ้น×ราคา ----------
{
  const vmrkFin = F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], epsDiluted: [3.10], netIncome: [310e6], sharesDiluted: [100e6] }));   // EPS จริงของบริษัทเก่า
  const statsNew = { sharesOut: 400e6 };                                                                                                   // หุ้นบริษัทใหม่หลังควบรวม
  const l1 = F.entityMismatchLine(vmrkFin, statsNew);
  ok(l1 && /entity mismatch/.test(l1) && /VMRK/.test(l1) && /ห้ามมีขา P\/E/.test(l1), 'entityMismatchLine: NI÷Shares[2b] ต่างจาก EPS(dil) 75% → เตือน', l1);
  // ระยะ 1 review ข้อ 5: ข้อความต้องครอบคลุม IPO/dilution ไม่ใช่ฟันธงว่าเป็นควบรวมอย่างเดียว
  ok(/\(ควบรวม\)/.test(l1) && /IPO\/dilution ใน TTM/.test(l1) && /ตรวจงวดก่อนใช้ P\/E/.test(l1),
    '★ entityMismatchLine: ข้อความใหม่ครอบคลุม IPO/dilution ในงวด TTM ด้วย ไม่ใช่แค่ควบรวม', l1);
  ok(/EPS\(dil\)\[3\] = 3\.1\b/.test(l1), 'entityMismatchLine: มีแถว EPS(dil) จริง → ฝั่งขวาอ้าง EPS(dil)[3]', l1);
  ok(F.entityMismatchLine(vmrkFin, { sharesOut: 110e6 }) == null, 'entityMismatchLine: ต่าง 10% (ถัวเฉลี่ย vs คงเหลือ) → เงียบ');
  ok(F.entityMismatchLine(vmrkFin, null) == null && F.entityMismatchLine({ eps: null }, statsNew) == null, 'entityMismatchLine: ข้อมูลไม่ครบ → null ไม่ throw');
  ok(F.ENTITY_MISMATCH_PCT === 40, 'ENTITY_MISMATCH_PCT = 40 (กว้างกว่าช่วงถัวเฉลี่ย/คงเหลือ −30..+11%)');
  // ระยะ 1 review ข้อ 5: ตาราง [3] ไม่มีแถว EPS(dil) เอง (from === 'NI÷Shares') → ฝั่งขวาต้องพูดว่า NI[3]÷Shares[3]
  // ไม่ใช่ EPS(dil)[3] (ไม่มีแถวนั้นให้อ้างจริง)
  const vmrkFinDerived = F.tableEpsTTM(makeFinPage({ datekey: ['TTM'], netIncome: [310e6], sharesDiluted: [100e6] }));
  ok(vmrkFinDerived.from === 'NI÷Shares', 'fixture ควบคุม: ไม่มีแถว EPS(dil) → tableEpsTTM.from = NI÷Shares');
  const l1d = F.entityMismatchLine(vmrkFinDerived, statsNew);
  ok(l1d && /NI\[3\]÷Shares\[3\] = 3\.1\b/.test(l1d) && !/EPS\(dil\)\[3\]/.test(l1d),
    '★ entityMismatchLine: table.from===NI÷Shares → ฝั่งขวาพูด NI[3]÷Shares[3] ไม่ใช่ EPS(dil)[3] ที่ไม่มีจริง', l1d);
  const l2 = F.capLine({ sharesOut: 100e6 }, 50, { marketCap: 4.2e9 });
  ok(l2 && /SA market cap/.test(l2) && /หุ้น×ราคา|× ราคา/.test(l2), 'capLine: SA cap 4.2B vs 100M×50 = 5.0B (ต่าง ~19% (|calc−cap|/cap)) → เตือน', l2);
  // ระยะ 1 review ข้อ 4: cap/calc ต้องมีหน่วย M ต่อท้าย (เดิม fmtCell('m') ไม่ใส่หน่วยเอง — หุ้นมี M แต่ cap/calc ไม่มี)
  ok(/SA market cap 4,200M ≠/.test(l2) && /= 5,000M \(ต่าง/.test(l2),
    '★ capLine: cap (4,200M) และ calc (5,000M) มีหน่วย M ต่อท้ายทั้งคู่ (ระยะ 1 review ข้อ 4)', l2);
  ok(F.capLine({ sharesOut: 100e6 }, 50, { marketCap: 5.1e9 }) == null, 'capLine: ต่าง 2% → เงียบ');
  ok(F.capLine({ sharesOut: 100e6 }, 50, {}) == null && F.capLine(null, 50, { marketCap: 1 }) == null, 'capLine: ไม่มี cap/ไม่มี stats → null');
  // marketCap เป็น string suffix (SA ส่งมาแบบนี้จริง — ต้องผ่าน amount() แล้วยังเตือนเหมือนตัวเลขล้วน)
  const l3 = F.capLine({ sharesOut: 100e6 }, 50, { marketCap: '4.2B' });
  ok(l3 && /SA market cap/.test(l3), 'capLine: marketCap เป็น string "4.2B" → amount() parse suffix ได้ ยังเตือนเหมือนตัวเลข', l3);
  // stats.sharesOut รูปจริงจาก fromStatistics/statsFromPayload = { num, text } ไม่ใช่ตัวเลขล้วน — ต้องอ่าน .num ได้เหมือนกัน
  const statsWrapped = { sharesOut: { num: 400e6, text: '400.00M' } };
  ok(F.entityMismatchLine(vmrkFin, statsWrapped) != null, 'entityMismatchLine: stats.sharesOut รูป { num, text } จริงจาก fromStatistics → อ่าน .num ได้', JSON.stringify(statsWrapped));
  ok(F.capLine({ sharesOut: { num: 100e6, text: '100.00M' } }, 50, { marketCap: 4.2e9 }) != null,
    'capLine: stats.sharesOut รูป { num, text } จริง → อ่าน .num ได้เหมือนกัน');
  // amount(): parse suffix T/B/M/K + comma + $ + ตัวเลขผ่านตรง ๆ + ค่าเสีย → null (ไม่ throw) · end-anchored + negatives (ระยะ 1 review ข้อ 8)
  ok(F.amount('5.0B') === 5.0e9 && F.amount('$4.2B') === 4.2e9 && F.amount('1,234M') === 1234e6
    && F.amount(4.2e9) === 4.2e9 && F.amount(null) == null && F.amount(undefined) == null && F.amount('abc') == null,
    'amount: suffix B/M/K/T + comma + $ + number passthrough + ค่าเสีย → null', JSON.stringify([F.amount('5.0B'), F.amount('$4.2B'), F.amount('1,234M')]));
  ok(F.amount('-5.0B') === -5.0e9, '★ amount: ค่าติดลบ (end-anchored, negatives ผ่าน statNum) → parse ได้', String(F.amount('-5.0B')));
  ok(F.CAP_WARN_PCT === 5, 'CAP_WARN_PCT = 5');
}


// ---------- WS9(a): /forecast/ — ปีงบของ epsFwd (fixture แช่แข็ง test/fixtures/vendor/AAPL-forecast.json) ----------
// กับดัก: vendor เรียก "forward EPS" เหมือนกันแต่คนละงวด — Yahoo forwardEps อาจเป็นปีงบถัดไป *อีกปี*
// (fixture = payload จริงของ AAPL ตัดเหลือ node เดียว ⇒ ตัวเลขในเคสมาจาก payload ทั้งหมด ไม่มี hard-code)
{
  const payload = require('./fixtures/vendor/AAPL-forecast.json');
  const fetchOK = async () => ({ ok: true, json: async () => payload });
  pending = F.fromForecast('AAPL', false, fetchOK).then(async (fc) => {
    ok(fc && Array.isArray(fc.years) && fc.years.length >= 2 && fc.years.every((r) => /^\d{4}$/.test(r.fy) && Number.isFinite(r.eps)),
      'fromForecast: อ่าน FY+EPS estimate ≥2 ปี จาก fixture', JSON.stringify(fc));
    const [a, b] = fc.years;
    // สัญญาลำดับ: ใหม่→เก่า (เหมือนคอลัมน์ datekey ของตาราง [3]) และต้องต่อจากปีงบที่ปิดแล้วพอดี
    ok(+a.fy === +b.fy + 1 && +b.fy === +fc.lastClosedFY + 1,
      'fromForecast: years เรียงใหม่→เก่า + ต่อจาก lastClosedFY (ผูกกับ lastDate ใน payload ไม่ใช่ค่าคงที่)',
      JSON.stringify({ years: fc.years.map((r) => r.fy), lastClosedFY: fc.lastClosedFY }));
    const lWarn = F.forecastLine({ epsFwd: b.eps }, null, fc, a.fy);
    ok(/FY\d{4}e/.test(F.forecastLine({ epsFwd: b.eps }, null, fc)) && /⚠/.test(lWarn),
      'forecastLine: epsFwd ตรง FY ถัดไปอีกปี → ⚠ ไม่ใช่ปีงบถัดไป', lWarn);
    const lOK = F.forecastLine({ epsFwd: a.eps }, null, fc, String(+a.fy - 1));
    ok(!/⚠/.test(lOK) && new RegExp(`ตรง FY${a.fy}e`).test(lOK), 'forecastLine: epsFwd ตรง FY ถัดไป → ไม่เตือน', lOK);
    const lMiss = F.forecastLine({ epsFwd: a.eps * 1.5 }, null, fc);
    ok(/ไม่ตรง FY ไหน/.test(lMiss), 'forecastLine: ไม่ตรงปีไหน → บอกให้ตรวจเอง', lMiss);
    // หน้าเสริม: ล่ม/โครงเปลี่ยน → null เงียบ ๆ ห้าม throw (ไม่งั้น fetch-fundamentals ล้มทั้ง script เพราะหน้าเสริม)
    ok(await F.fromForecast('AAPL', false, async () => ({ ok: false, status: 404 })) === null, 'fromForecast: หน้าล่ม → null ไม่ throw');
    ok(await F.fromForecast('AAPL', false, async () => ({ ok: true, json: async () => ({ nodes: [{ data: [{ x: 1 }] }] }) })) === null,
      'fromForecast: โครง payload เปลี่ยน (ไม่เจอ estimates) → null ไม่เดา');
    ok(F.forecastLine({ epsFwd: 1 }, null, null, '2025') === null, 'forecastLine: ไม่มี fc → null (ไม่พิมพ์บรรทัด [2c])');
    ok(/ไม่มี epsFwd/.test(F.forecastLine(null, null, fc, '2025')), 'forecastLine: Yahoo ล่ม/ไม่มี epsFwd → พิมพ์ปีงบไว้ให้ worker เทียบเอง');
    ok(/ไม่มี epsFwd/.test(F.forecastLine({ epsFwd: undefined }, null, fc, '2025')), 'forecastLine: y.epsFwd undefined (vendor ไม่ส่งค่ามา) → "ไม่มี epsFwd"');
    ok(/ไม่มี epsFwd/.test(F.forecastLine({}, null, fc, '2025')), 'forecastLine: y ไม่มีคีย์ epsFwd เลย (vendor ไม่ส่งค่ามา) → "ไม่มี epsFwd"');
    // open-item #35: epsFwd ที่ vendor ส่งมาจริงเท่ากับ 0 (ไม่ใช่ "ไม่มีค่า") ต้องแยกออกจากกรณีข้างบน —
    // ต้องพิมพ์ผลเทียบ FY จริง (ไม่ตรง FY ไหนเพราะ 0 ห่างจากทุกปีเกิน tolerance) ไม่ใช่ "ไม่มี epsFwd"
    const lZero = F.forecastLine({ epsFwd: 0 }, null, fc, a.fy);
    ok(!/ไม่มี epsFwd/.test(lZero), '★ #35 forecastLine: epsFwd = 0 จริง (forward estimate จริงเป็น 0) ≠ "ไม่มีค่า" — ต้องไม่พิมพ์ "ไม่มี epsFwd"', lZero);
    ok(/ไม่ตรง FY ไหน/.test(lZero), '★ #35 forecastLine: epsFwd = 0 ห่างทุกปีเกิน tolerance → "ไม่ตรง FY ไหน" (ตัดสินได้จริง ไม่ใช่ค่าว่าง)', lZero);
  });
}
// currentFY ของบรรทัด [2c] = ปีงบล่าสุดที่ปิดแล้วจากตาราง [3] (คอลัมน์แรกที่ไม่ใช่ TTM)
ok(F.closedFYFromTable(makeFinPage({ datekey: ['TTM', '2025-09-27', '2024-09-28'], fiscalYear: [null, '2025', '2024'] })) === '2025',
  'closedFYFromTable: ข้าม TTM → ปีงบที่ปิดแล้วปีล่าสุด');
ok(F.closedFYFromTable(makeFinPage({ datekey: ['TTM', '2025-12-31'] })) === '2025', 'closedFYFromTable: ไม่มีแถว fiscalYear → ใช้ปีจาก datekey');
ok(F.closedFYFromTable(null) === null && F.closedFYFromTable(makeFinPage({ datekey: ['TTM'] })) === null, 'closedFYFromTable: ไม่มีคอลัมน์ปิดงวด → null');

// ===== open-item #4: tools/median-multiples.js ก็ต้องมี fixture test ของตัวมันเอง (offline) =====
// รวมเข้ามาที่นี่แทนเพิ่มขั้น verify แยก (`test:prep` ครอบทั้งคู่) — ดู test/median-multiples-test.js
const pendingMM = require('./median-multiples-test.js')(ok);
for (const f of ['adr-basis-test.js', 'news-facts-test.js', 'cron-tools-test.js']) ok(require('node:child_process').spawnSync(process.execPath, [require('node:path').join(__dirname, f)], { stdio: 'inherit' }).status === 0, f + ' ผ่าน');

function tally() {
  console.log(nFail ? `\n✗ prep-stock-test: ${nFail} failed / ${nOK} passed` : `\n✓ prep-stock-test: ${nOK} passed`);
  process.exit(nFail ? 1 : 0);
}
Promise.all([pending, pendingMM]).then(tally, (e) => { nFail++; console.error('✗ เคส async โยน error —', (e && e.message) || e); tally(); });
