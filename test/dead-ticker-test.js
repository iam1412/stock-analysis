#!/usr/bin/env node
'use strict';
/**
 * dead-ticker-test.js — unit-test tools/dead-ticker-canary.js แบบ offline (ไม่ยิง network)
 * ตรวจ 5 ส่วนที่พลาดแล้วเสียหาย: สร้าง candidate ticker ถูกกระดาน · parse response ·
 * แยกเป็น/ตาย · merge flag โดยไม่ลบ flag ของหุ้นที่ยังเทรดอยู่ · retry ตอน scanner สะอึก
 */
const C = require('../tools/dead-ticker-canary.js');

let nOK = 0, nFail = 0;
function ok(cond, label, detail) {
  if (cond) { nOK++; return; }
  nFail++;
  console.error(`✗ ${label}${detail ? ' — ' + detail : ''}`);
}

// ---------- tvCandidates ----------
const th = C.tvCandidates('PTT', 'THB');
ok(th.length === 1 && th[0] === 'SET:PTT', 'candidates: หุ้นไทย → SET: ตัวเดียว', JSON.stringify(th));

const us = C.tvCandidates('AAPL', 'USD');
ok(us[0] === 'NASDAQ:AAPL', 'candidates: หุ้น US เริ่มที่ NASDAQ', JSON.stringify(us));
ok(us.includes('NYSE:AAPL') && us.includes('AMEX:AAPL'), 'candidates: ครอบ NYSE + AMEX');
ok(us.includes('OTC:AAPL'), 'candidates: ครอบ OTC (ADR ญี่ปุ่น/ยุโรป เช่น FANUY/ABBNY/KYCCF)');
ok(us.includes('CBOE:AAPL'), 'candidates: ครอบ CBOE (เคส CBOE:CBOE)');

// หุ้นสองคลาส: ไฟล์ใช้ขีด TradingView ใช้จุด — ต้องลองจุดก่อน แต่ยังเก็บแบบขีดไว้ด้วย
const brk = C.tvCandidates('BRK-B', 'USD');
ok(brk.indexOf('NYSE:BRK.B') < brk.indexOf('NYSE:BRK-B'), 'candidates: BRK-B → ลอง BRK.B ก่อน BRK-B', JSON.stringify(brk.slice(0, 4)));
ok(brk.includes('NASDAQ:BRK.B'), 'candidates: ใช้ชื่อจุดกับทุกกระดาน');

// symbol-map = ชื่อ ticker ปัจจุบันของบริษัทที่เปลี่ยนชื่อ (ไฟล์ยังใช้ชื่อเดิม)
ok(C.tvCandidates('STEC', 'THB')[0] === 'SET:STECON', 'candidates: symbol-map ไทย (STEC→STECON)');
ok(C.tvCandidates('LANC', 'USD')[0] === 'NASDAQ:MZTI', 'candidates: symbol-map US (LANC→MZTI)');
ok(C.tvCandidates('BKI', 'THB')[0] === 'SET:BKIH', 'candidates: symbol-map ไทย (BKI→BKIH)');

// symbol-map เป็น "Yahoo override" ตามสัญญาในไฟล์ — `sa` เป็นฟิลด์เสริม entry ที่มีแต่ `yahoo` ก็ถูกต้อง
// ถ้าไม่ fallback จะยิงชื่อไฟล์เดิม → ไม่เจอ → flag not-on-exchange (triage = ลบรายงาน) บนหุ้นที่แค่เปลี่ยนชื่อ
ok(C.tvBaseName('BKI', { yahoo: 'BKIH.BK', sa: 'BKIH' }) === 'BKIH', 'tvBaseName: sa มาก่อน');
ok(C.tvBaseName('BKI', { yahoo: 'BKIH.BK' }) === 'BKIH', 'tvBaseName: มีแต่ yahoo → ถอด suffix ตลาด (.BK) ไม่ตกกลับชื่อเดิม');
ok(C.tvBaseName('LANC', { yahoo: 'MZTI' }) === 'MZTI', 'tvBaseName: yahoo US ไม่มี suffix → ใช้ตรง ๆ');
ok(C.tvBaseName('BRK-B', { yahoo: 'BRK-B' }) === 'BRK-B', 'tvBaseName: ขีดของหุ้นสองคลาสไม่ถูกถอด');
ok(C.tvBaseName('NEW', { yahoo: 'OLD.BK', sa: 'OLD', tv: 'NEWCO' }) === 'NEWCO', 'tvBaseName: tv ทับทุกฟิลด์');
ok(C.tvBaseName('PTT', {}) === 'PTT', 'tvBaseName: ไม่มี entry → ชื่อไฟล์');

// cache = ticker ที่ resolve ได้รอบก่อน → ถามก่อนเสมอ และไม่ซ้ำในลิสต์
const cached = C.tvCandidates('FANUY', 'USD', { cached: 'OTC:FANUY' });
ok(cached[0] === 'OTC:FANUY', 'candidates: cache มาก่อน', JSON.stringify(cached.slice(0, 3)));
ok(new Set(cached).size === cached.length, 'candidates: ไม่มี ticker ซ้ำ', JSON.stringify(cached));

// ---------- parseRows ----------
const rows = C.parseRows({ totalCount: 2, data: [
  { s: 'NASDAQ:NVDA', d: [223.96, 'USD'] },
  { s: 'SET:PTT', d: [38.75, 'THB'] },
  { s: null, d: [1] },            // แถวเสีย → ข้าม ไม่ throw
] });
ok(rows.size === 2, 'parseRows: ข้ามแถวเสีย', String(rows.size));
ok(rows.get('NASDAQ:NVDA').price === 223.96 && rows.get('SET:PTT').currency === 'THB', 'parseRows: อ่านราคา+สกุลเงินถูก');
ok(C.parseRows({}).size === 0 && C.parseRows(null).size === 0, 'parseRows: response ว่าง/null → Map ว่าง ไม่ throw');

// ---------- classify ----------
const probes = [
  { symbol: 'NVDA', candidates: ['NASDAQ:NVDA', 'NYSE:NVDA'] },
  { symbol: 'FANUY', candidates: ['NASDAQ:FANUY', 'OTC:FANUY'] },   // เจอที่ candidate ตัวที่ 2
  { symbol: 'EA', candidates: ['NASDAQ:EA', 'NYSE:EA'] },
];
const cls = C.classify(probes, C.parseRows({ data: [
  { s: 'NASDAQ:NVDA', d: [223.96, 'USD'] },
  { s: 'OTC:FANUY', d: [21.0, 'USD'] },
] }));
ok(cls.alive.size === 2 && cls.dead.length === 1, 'classify: แยกเป็น/ตายถูก', JSON.stringify([...cls.alive.keys()]));
ok(cls.alive.get('FANUY').ticker === 'OTC:FANUY', 'classify: เก็บ ticker ที่เจอจริง (ไม่ใช่ตัวแรกที่ถาม)');
ok(cls.dead[0].symbol === 'EA', 'classify: ตัวที่ไม่มีกระดานไหนตอบ = ต้องสงสัย');

// ---------- mergeDeadFlags ----------
const prev = [
  { symbol: 'IT', reason: 'drift-gt-15pct', reportPrice: 151.53, flaggedAt: '2026-08-07' },
  { symbol: 'EA', reason: 'not-on-exchange', reportPrice: 209.7, flaggedAt: '2026-08-01' },
  { symbol: 'AAOI', reason: 'suspect-split-or-data', flaggedAt: '2026-08-05' },
];
const dead = [{ symbol: 'BPP', reason: 'not-on-exchange', reportPrice: 12 }, { symbol: 'EA', reason: 'not-on-exchange', reportPrice: 209.7 }];
const m = C.mergeDeadFlags(prev, dead, ['IT', 'AAOI'], '2026-08-08');
const bySym = new Map(m.map((f) => [f.symbol, f]));
ok(bySym.get('IT') && bySym.get('IT').reason === 'drift-gt-15pct', 'mergeDeadFlags: flag drift ของหุ้นที่ยังเทรดอยู่ ไม่ถูกลบ');
ok(bySym.get('AAOI') && bySym.get('AAOI').flaggedAt === '2026-08-05', 'mergeDeadFlags: flag อื่นคงวันเดิม');
ok(bySym.get('BPP') && bySym.get('BPP').flaggedAt === '2026-08-08', 'mergeDeadFlags: ตัวใหม่ได้วันนี้');
ok(bySym.get('EA').flaggedAt === '2026-08-01', 'mergeDeadFlags: เหตุผลเดิม → คงวันที่ flag เดิม (ไม่รีเซ็ตทุกสัปดาห์)');
ok(m.map((f) => f.symbol).join(',') === 'AAOI,BPP,EA,IT', 'mergeDeadFlags: เรียงตาม symbol', m.map((f) => f.symbol).join(','));

// หุ้นที่เคยสงสัยแล้วกลับมาเทรด → ถอน flag ทิ้ง (ไม่ค้างคิวตลอด)
const revived = C.mergeDeadFlags(prev, [], ['EA', 'IT'], '2026-08-08');
ok(!revived.find((f) => f.symbol === 'EA'), 'mergeDeadFlags: ตัวที่ฟื้น → ถอน not-on-exchange');
ok(revived.find((f) => f.symbol === 'IT'), 'mergeDeadFlags: ตัวที่ฟื้นแต่ flag คนละเหตุผล → คงไว้');
// ticker-renamed (THCOM→GST): เพิ่ม symbol-map แล้ว canary เจอ ticker ใหม่ → ถอนเหมือน not-on-exchange
const renRev = C.mergeDeadFlags([{ symbol: 'THCOM', reason: 'ticker-renamed', detail: 'ISIN TH0380010Y07 → SET:GST', flaggedAt: '2026-10-05' }], [], ['THCOM'], '2026-10-12');
ok(!renRev.length, 'mergeDeadFlags: ticker-renamed ที่ TradingView เจอแล้ว (หลังเพิ่ม symbol-map) → ถอน');
const renUp = C.mergeDeadFlags([{ symbol: 'THCOM', reason: 'not-on-exchange', flaggedAt: '2026-09-28' }], [{ symbol: 'THCOM', reason: 'ticker-renamed', detail: 'ISIN TH0380010Y07 → SET:GST' }], [], '2026-10-05');
ok(renUp.length === 1 && renUp[0].reason === 'ticker-renamed' && renUp[0].flaggedAt === '2026-10-05', 'mergeDeadFlags: not-on-exchange → ticker-renamed ทับ + วันใหม่ (triage เปลี่ยนจากลบเป็น symbol-map)');

// ตัวที่ตายแต่เดิมมี flag เหตุผลอื่น → ทับด้วย not-on-exchange + วันใหม่ (triage เปลี่ยนเป็น "ยืนยันแล้วลบ")
const upgraded = C.mergeDeadFlags(prev, [{ symbol: 'AAOI', reason: 'not-on-exchange', reportPrice: 94.32 }], ['IT'], '2026-08-08');
const a = upgraded.find((f) => f.symbol === 'AAOI');
ok(a.reason === 'not-on-exchange' && a.flaggedAt === '2026-08-08', 'mergeDeadFlags: ทับเหตุผลเดิม + รีเซ็ตวันที่');
ok(upgraded.filter((f) => f.symbol === 'AAOI').length === 1, 'mergeDeadFlags: ไม่เกิด entry ซ้ำ symbol เดียวกัน');

// เคสจริง BPP (ควบกับ BANPU · วัด 8 ส.ค. 2569): Yahoo ยังเสิร์ฟ 12.00 บาท เด้ง −20% ⇒ เกินเกณฑ์
// freeze 15% ⇒ cron รายวัน flag ให้จริง **แต่ผิดเหตุผล** — `drift-gt-15pct` สั่ง triage = UPDATE-LIGHT
// ⇒ ไล่ re-analyze หุ้นที่ไม่มีอยู่บนกระดานแล้ว · ต่างจาก EA ที่ drift 0% แล้วหลุดตาข่ายไปเลย
// canary ต้องทับเป็น not-on-exchange (triage = ยืนยันแหล่งปฐมภูมิแล้วลบรายงาน)
const bpp = C.mergeDeadFlags(
  [{ symbol: 'BPP', reason: 'drift-gt-15pct', reportPrice: 15, marketPrice: 12, diffPct: -20, flaggedAt: '2026-08-07' }],
  [{ symbol: 'BPP', reason: 'not-on-exchange', reportPrice: 15, marketPrice: null, diffPct: null, probed: 1 }],
  [], '2026-08-08');
const b = bpp.find((f) => f.symbol === 'BPP');
ok(b.reason === 'not-on-exchange', 'BPP: drift-gt-15pct → not-on-exchange (triage พลิกจาก re-analyze เป็นยืนยันแล้วลบ)');
ok(b.flaggedAt === '2026-08-08', 'BPP: เหตุผลเปลี่ยน → รีเซ็ตวันเป็นวันที่ตัดสินว่าตาย ไม่ใช่วันที่ราคาเพี้ยน');
ok(b.marketPrice === null && b.diffPct === null,
  'BPP: ตัวเลข drift เดิมต้องไม่ติดมา (ป้าย not-on-exchange ที่โชว์ −20% อ่านเหมือนราคายังเดินอยู่)',
  JSON.stringify({ marketPrice: b.marketPrice, diffPct: b.diffPct }));
ok(bpp.length === 1, 'BPP: ไม่เกิด entry ซ้ำ');

// ---------- symbol-map.json จริง: `tv` = ชื่อฐานล้วน (canary เติม `SET:`/กระดาน US เอง) ----------
// เคสจริง 1 ต.ค. 69: entry THCOM ใส่ tv "SET:GST" → canary จะยิง SET:SET:GST → ไม่เจอ → flag หุ้นตายซ้ำ
{
  const map = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'tools', 'symbol-map.json'), 'utf8'));
  for (const [sym, e] of Object.entries(map)) {
    if (sym.startsWith('_')) continue;
    ok(e && typeof e.yahoo === 'string' && e.yahoo, `symbol-map ${sym}: มี yahoo`);
    for (const k of ['tv', 'sa']) if (e[k] != null) ok(/^[A-Z0-9.\-]+$/.test(e[k]), `symbol-map ${sym}.${k} = ชื่อฐานล้วน ห้ามมี exchange prefix`, e[k]);
    const c = C.tvCandidates(sym, sym === 'LANC' ? 'USD' : 'THB');
    ok(c.every((t) => (t.match(/:/g) || []).length === 1), `symbol-map ${sym}: candidate มี ':' ตัวเดียว`, JSON.stringify(c));
  }
}

// ---------- renameResolved (cron ปลด ticker-renamed เองเมื่อ symbol-map ชี้ผู้สืบทอดแล้ว) ----------
{
  const f = { symbol: 'THCOM', reason: 'ticker-renamed', successor: 'SET:GST' };
  ok(C.renameResolved(f, () => ({ yahoo: 'GST.BK', sa: 'NOPE', tv: 'GST' })) === true, 'renameResolved: tv ชนะ sa (ลำดับเดียวกับ tvBaseName)');
  ok(C.renameResolved(f, () => ({ yahoo: 'GST.BK', sa: 'GST' })) === true, 'renameResolved: symbol-map ชี้ GST (sa/yahoo) = แก้แล้ว');
  ok(C.renameResolved(f, () => ({ yahoo: 'GST.BK' })) === true, 'renameResolved: entry มีแค่ yahoo ก็พอ (ถอด .BK)');
  ok(C.renameResolved(f, () => undefined) === false, 'renameResolved: ยังไม่มี entry = ยังไม่แก้');
  ok(C.renameResolved({ symbol: 'THCOM', reason: 'ticker-renamed' }, () => ({ yahoo: 'GST.BK' })) === false, 'renameResolved: flag ไม่มี successor = ทางเดิม');
  ok(C.renameResolved({ symbol: 'THCOM', reason: 'not-on-exchange', successor: 'SET:GST' }, () => ({ yahoo: 'GST.BK' })) === false, 'renameResolved: เฉพาะ ticker-renamed');
}

// ---------- shouldAbort (ยามกัน mass-flag) ----------
ok(C.shouldAbort({ onlyMode: false, probed: 784, aliveCount: 120 }) === true, 'shouldAbort: sweep เต็มเจอ alive 15% → ยกเลิกรอบ (โดนบล็อก)');
ok(C.shouldAbort({ onlyMode: false, probed: 784, aliveCount: 782 }) === false, 'shouldAbort: sweep เต็มปกติ 99.7% → ไปต่อ');
ok(C.shouldAbort({ onlyMode: false, probed: 100, aliveCount: 80 }) === false, 'shouldAbort: 80% พอดี → ไปต่อ (ขอบเขตบน)');
ok(C.shouldAbort({ onlyMode: false, probed: 100, aliveCount: 79 }) === true, 'shouldAbort: 79% → ยกเลิก (ขอบเขตล่าง)');
// รันเจาะจงต้องไม่โดนยาม: "ถาม 2 ตัว ตายทั้งคู่" = คำตอบที่ถูก ไม่ใช่สัญญาณว่าโดนบล็อก
ok(C.shouldAbort({ onlyMode: true, probed: 2, aliveCount: 0 }) === false, 'shouldAbort: --only ตายทั้งคู่ → ไม่ใช้ยาม (ไม่งั้น debug run โดนเตะทิ้ง)');
ok(C.shouldAbort({ onlyMode: false, probed: 8, aliveCount: 0 }) === false, 'shouldAbort: ตัวอย่าง < 20 → อัตราส่วนไม่มีความหมาย ไม่ใช้ยาม');

// ---------- scan + withRetry (ยิงจริงไม่ได้ในเทสต์ → ฉีด fetch/หน่วงปลอม) ----------
// scanner คืน body ว่างเป็นช่วง ๆ · canary รันสัปดาห์ละครั้ง ไม่มีรอบถัดไปให้แก้ตัว → ต้องลองใหม่เอง
// ⚠ ห้ามตั้งชื่อ param ว่า `ok` — จะบัง ok() ที่ใช้ assert ทั้งไฟล์ (assert ที่เขียนในนี้จะระเบิดหรือเงียบ)
const res = (body, okFlag = true, status = 200) => ({ ok: okFlag, status, text: async () => body });
const PTT = JSON.stringify({ data: [{ s: 'SET:PTT', d: [38.75, 'THB'] }] });
const noWait = { sleep: async () => {} };
const quiet = async (fn) => {                       // กลบ log "ลองใหม่ใน N วิ" ให้ผลเทสต์อ่านง่าย
  const log = console.log; console.log = () => {};
  try { return await fn(); } finally { console.log = log; }
};

(async () => {
  // โหมดล้มที่เจอจริง — ของเดิม JSON.parse('') ระเบิด → ทิ้งทั้งรอบ
  let n = 0;
  const got = await quiet(() => C.scan(['SET:PTT'], { ...noWait, fetch: async () => res(++n === 1 ? '' : PTT) }));
  ok(n === 2 && got.get('SET:PTT').price === 38.75, 'scan: body ว่าง → ลองใหม่แล้วผ่าน', `ยิง ${n} ครั้ง`);

  // เชื่อมต่อค้างจน AbortSignal.timeout เตะ (undici default ~300 วิ = กินงบ job ไปหนึ่งในสาม)
  let n2 = 0;
  await quiet(() => C.scan(['SET:PTT'], { ...noWait, fetch: async () => {
    if (++n2 === 1) { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; }
    return res(PTT);
  } }));
  ok(n2 === 2, 'scan: timeout → ลองใหม่แล้วผ่าน', `ยิง ${n2} ครั้ง`);

  let n3 = 0;
  await quiet(() => C.scan(['SET:PTT'], { ...noWait, fetch: async () => res(++n3 === 1 ? '' : PTT, n3 !== 1, n3 === 1 ? 502 : 200) }));
  ok(n3 === 2, 'scan: HTTP 502 → ลองใหม่แล้วผ่าน', `ยิง ${n3} ครั้ง`);

  let n4 = 0;
  await quiet(() => C.scan(['SET:PTT'], { ...noWait, fetch: async () => res(++n4 === 1 ? '<html>blocked</html>' : PTT) }));
  ok(n4 === 2, 'scan: JSON เสีย (หน้า HTML) → ลองใหม่แล้วผ่าน', `ยิง ${n4} ครั้ง`);

  // ต้นทางล่มยาว → ยอมแพ้แล้วโยน ไม่กลืน error เป็น "หาย = ตาย" (main จับ → exit 1 ไม่เขียน flag)
  let n5 = 0, threw = null;
  try { await quiet(() => C.scan(['SET:PTT'], { ...noWait, fetch: async () => { n5++; return res(''); } })); }
  catch (e) { threw = e; }
  ok(threw !== null, 'scan: ล้มทุกรอบ → โยน error (ห้ามคืน Map ว่าง = จะกลายเป็น mass-flag ผิด)');
  ok(n5 === 3, 'scan: ยิงครบ 1 + retry 2 ครั้งแล้วหยุด (ไม่วนไม่รู้จบ)', `ยิง ${n5} ครั้ง`);

  // ปกติต้องไม่หน่วง/ไม่ยิงซ้ำ — sweep เต็ม ~784 ตัว retry เกินจำเป็นคือค่าใช้จ่ายล้วน
  let n6 = 0, slept = 0;
  await C.scan(['SET:PTT'], { fetch: async () => { n6++; return res(PTT); }, sleep: async () => { slept++; } });
  ok(n6 === 1 && slept === 0, 'scan: รอบแรกผ่าน → ไม่ retry ไม่หน่วง', `ยิง ${n6} · หน่วง ${slept}`);

  ok(await C.withRetry(async () => 'ok', noWait) === 'ok', 'withRetry: คืนค่าที่ fn คืน');

  // ---------- ผู้สืบทอดจาก ISIN (เคสจริง THCOM→GST 1 ต.ค. 69 · LANC→MZTI) ----------
  // fixture = ผล symbol-search จริง (ย่อ) — มี dr/alien/ต่างกระดานปนมา ต้องเหลือแค่หุ้นกระดานเดียวกัน ISIN ตรงเป๊ะ
  const GST_SEARCH = { symbols: [
    { symbol: 'GST', exchange: 'SET', type: 'stock', isin: 'TH0380010Y07' },
    { symbol: 'HI11', exchange: 'GETTEX', type: 'stock', isin: 'TH0380010Y15' },
    { symbol: 'GST.R', exchange: 'SET', type: 'dr', isin: 'TH0380010R14' },
    { symbol: 'GST.F', exchange: 'SET', type: 'stock', isin: 'TH0380010Y15' },
    { symbol: 'NYVP', exchange: 'MUN', type: 'dr', isin: 'TH0380010R14' },
  ] };
  ok(JSON.stringify(C.successorCandidates(GST_SEARCH, { isin: 'TH0380010Y07', currency: 'THB', exclude: ['SET:THCOM'] })) === '["SET:GST"]', 'successorCandidates: THCOM → SET:GST เท่านั้น (ตัด dr · alien ISIN ต่าง · ต่างกระดาน)');
  const MZTI_SEARCH = { symbols: [{ symbol: 'MZTI', exchange: 'NASDAQ', type: 'stock', isin: 'US5138471033' }, { symbol: 'LC1', exchange: 'GETTEX', type: 'stock', isin: 'US5138471033' }] };
  ok(JSON.stringify(C.successorCandidates(MZTI_SEARCH, { isin: 'US5138471033', currency: 'USD', exclude: ['NASDAQ:LANC'] })) === '["NASDAQ:MZTI"]', 'successorCandidates: LANC → NASDAQ:MZTI (US cohort)');
  ok(!C.successorCandidates({ symbols: [{ symbol: 'THCOM', exchange: 'SET', type: 'stock', isin: 'TH0380010Y07' }] }, { isin: 'TH0380010Y07', currency: 'THB', exclude: ['SET:THCOM'] }).length, 'successorCandidates: เจอ ticker เดิม = scanner สะอึก ไม่ใช่เปลี่ยนชื่อ → ว่าง');
  ok(!C.successorCandidates(GST_SEARCH, { isin: null, currency: 'THB' }).length, 'successorCandidates: ไม่มี ISIN → ว่าง');
  ok(JSON.stringify(C.successorCandidates({ symbols: [{ symbol: '<em>GST</em>', exchange: 'SET', type: 'stock', isin: 'th0380010y07' }] }, { isin: 'TH0380010Y07', currency: 'THB' })) === '["SET:GST"]', 'successorCandidates: ถอด <em> highlight · ISIN ไม่สนตัวพิมพ์');

  const deadTH = [{ symbol: 'THCOM', currency: 'THB', reportPrice: 9.95, candidates: ['SET:THCOM'] }];
  const fake = (scanBody, calls) => async (url) => { calls.push(String(url)); return res(/symbol-search/.test(url) ? JSON.stringify(GST_SEARCH) : scanBody); };
  let calls = [];
  const r1 = await quiet(() => C.resolveSuccessors(deadTH, { THCOM: 'TH0380010Y07' }, { ...noWait, fetch: fake(JSON.stringify({ data: [{ s: 'SET:GST', d: [9.4, 'THB', 'TH0380010Y07'] }] }), calls) }));
  ok(r1.get('THCOM') && r1.get('THCOM').successor === 'SET:GST' && r1.get('THCOM').isin === 'TH0380010Y07', 'resolveSuccessors: ค้น ISIN → ยืนยัน scanner → THCOM = SET:GST', JSON.stringify([...r1]));
  ok(calls.length === 2 && /TH0380010Y07/.test(calls[0]), 'resolveSuccessors: ค้น 1 + scan ยืนยัน 1', JSON.stringify(calls));
  calls = [];
  const r2 = await quiet(() => C.resolveSuccessors(deadTH, { THCOM: 'TH0380010Y07' }, { ...noWait, fetch: fake(JSON.stringify({ data: [] }), calls) }));
  ok(!r2.size, 'resolveSuccessors: ผลค้นหาเจอแต่ scanner ไม่ยืนยัน = ไม่ใช่ผู้สืบทอด (ผลค้นหาไม่ใช่หลักฐาน)');
  const r3 = await quiet(() => C.resolveSuccessors(deadTH, { THCOM: 'TH0380010Y07' }, { ...noWait, fetch: fake(JSON.stringify({ data: [{ s: 'SET:GST', d: [9.4, 'THB', 'TH9999999999'] }] }), []) }));
  ok(!r3.size, 'resolveSuccessors: scanner ตอบ ISIN คนละตัว = ไม่ใช่ผู้สืบทอด');
  calls = [];
  const r4 = await quiet(() => C.resolveSuccessors(deadTH, {}, { ...noWait, fetch: fake('{}', calls) }));
  ok(!r4.size && !calls.length, 'resolveSuccessors: ไม่มี ISIN ใน cache → ไม่ยิงเลย (not-on-exchange เหมือนเดิม)');
  const r5 = await quiet(() => C.resolveSuccessors(deadTH, { THCOM: 'TH0380010Y07' }, { ...noWait, fetch: async () => res('') }));
  ok(!r5.size, 'resolveSuccessors: ค้นล้มทุกรอบ → Map ว่าง ไม่โยน (ไม่ล้มทั้ง sweep)');

  const fR = C.deadFlag(deadTH[0], r1.get('THCOM'), { probed: 1 });
  ok(fR.reason === 'ticker-renamed' && fR.successor === 'SET:GST' && fR.detail === 'ISIN TH0380010Y07 → SET:GST' && fR.probed === 1 && fR.marketPrice === null, 'deadFlag: มีผู้สืบทอด → ticker-renamed + successor/isin/detail', JSON.stringify(fR));
  const fD = C.deadFlag(deadTH[0], undefined, { probed: 1 });
  ok(fD.reason === 'not-on-exchange' && !('successor' in fD), 'deadFlag: ไม่มีผู้สืบทอด → not-on-exchange เดิม');
  ok(C.renameResolved(fR, () => ({ yahoo: 'GST.BK', sa: 'GST' })), 'ปลายทาง: flag จาก deadFlag + symbol-map ที่ triage สั่ง → renameResolved = true');

  const rows3 = C.parseRows({ data: [{ s: 'SET:GST', d: [9.4, 'THB', 'th0380010y07'] }, { s: 'SET:PTT', d: [38.75, 'THB'] }] });
  ok(rows3.get('SET:GST').isin === 'TH0380010Y07' && rows3.get('SET:PTT').isin === null, 'parseRows: คอลัมน์ isin (ไม่มี = null)');
  ok(C.SCAN_COLUMNS.join() === 'close,currency,isin', 'SCAN_COLUMNS: ลำดับตรงกับ parseRows');

  // ---------- พยานที่สองก่อนติดธง (เคสจริง DUSIT 28 ธ.ค. 69: TradingView ไม่มี SET:DUSIT ทั้งที่เทรดทุกวัน) ----------
  const T = require('../tools/still-trading.js');
  const NOW = Date.parse('2026-12-28T12:00:00Z');   // จันทร์ 19:00 น. ไทย · รอบปิดล่าสุด TH = 28 ธ.ค. · US = 24 ธ.ค.
  const page = (o = {}) => { const v = { p: 10.05, td: '2026-12-28', state: 'normal', archived: false, ...o };
    return { type: 'data', nodes: [null, { type: 'data', data: [{ state: 1, archived: 2 }, v.state, v.archived] }, { type: 'data', data: [{ p: 1, td: 2, h52: 3 }, v.p, v.td, 12] }] }; };
  const askSA = async (list, body) => { const urls = []; const got = await quiet(() => T.confirmTrading(list, { ...noWait, now: NOW, fetch: async (u) => { urls.push(String(u)); const b = typeof body === 'function' ? body(String(u)) : body; return typeof b === 'number' ? { ok: false, status: b } : res(typeof b === 'string' ? b : JSON.stringify(b)); } })); return { got, urls }; };
  const DUSIT = [{ symbol: 'DUSIT', currency: 'THB' }];
  const s1 = await askSA(DUSIT, page());
  ok(s1.got.get('DUSIT') && s1.got.get('DUSIT').date === '2026-12-28' && /quote\/bkk\/DUSIT\//.test(s1.urls[0]), 'พยานที่สอง: DUSIT ซื้อขายล่าสุดวันนี้ → ยังเทรด', JSON.stringify(s1.urls));
  ok((await askSA(DUSIT, page({ td: '2026-12-21' }))).got.size === 1, 'พยานที่สอง: ห่าง 5 รอบ (สภาพคล่องต่ำ) → ยังเทรด');
  ok((await askSA(DUSIT, page({ td: '2026-12-18' }))).got.size === 0, 'พยานที่สอง: ห่าง 6 รอบ → ติดธงตามเดิม');
  ok((await askSA(DUSIT, page({ td: '2026-07-16', state: 'delisted', archived: true }))).got.size === 0, 'พยานที่สอง: BPP (เพิกถอน 16 ก.ค.) → ติดธง');
  ok((await askSA(DUSIT, page({ state: 'delisted', archived: true }))).got.size === 0, 'พยานที่สอง: เพิ่งเพิกถอนวันนี้ วันที่ยังใหม่ → ติดธง');
  ok((await askSA(DUSIT, page({ p: null }))).got.size === 0, 'พยานที่สอง: ไม่มีราคา → ติดธง');
  ok((await askSA(DUSIT, page({ td: '2027-02-01' }))).got.size === 0, 'พยานที่สอง: วันที่ในอนาคต → ติดธง');
  ok((await askSA(DUSIT, { type: 'redirect', location: '/quote/bkk/GST/' })).got.size === 0, 'พยานที่สอง: THCOM→GST ตอบ redirect → ไม่ใช่หลักฐานของ ticker เดิม');
  ok((await askSA(DUSIT, 503)).got.size === 0 && (await askSA(DUSIT, '<html>')).got.size === 0, 'พยานที่สอง: ถามไม่สำเร็จ / payload เสีย → ติดธงตามเดิม ไม่โยน error');
  const s2 = await askSA([{ symbol: 'FANUY', currency: 'USD' }], (u) => (/\/stocks\//.test(u) ? 404 : page({ td: '2026-12-24' })));
  ok(s2.got.has('FANUY') && s2.urls.length === 2, 'พยานที่สอง: US ลอง stocks/ แล้วต่อ quote/otc/', JSON.stringify(s2.urls));
  let hiccup = 0;
  const s4 = await askSA(DUSIT, () => (hiccup++ ? page() : 503));
  ok(s4.got.has('DUSIT') && s4.urls.length === 2, 'พยานที่สอง: สะดุดครั้งเดียว → ลองซ้ำแล้วผ่าน', JSON.stringify(s4.urls));
  const s3 = await askSA(Array.from({ length: T.MAX_ASK + 1 }, (_, i) => ({ symbol: `X${i}`, currency: 'USD' })), page());
  ok(!s3.got.size && !s3.urls.length, 'พยานที่สอง: เกินเพดาน → ไม่ยิงเลย');
  const cleared = C.mergeDeadFlags([{ symbol: 'DUSIT', reason: 'not-on-exchange', flaggedAt: '2026-12-21' }, { symbol: 'EA', reason: 'not-on-exchange', flaggedAt: '2026-12-21' }], [{ symbol: 'EA', reason: 'not-on-exchange' }], [...s1.got.keys()], '2026-12-28');
  ok(cleared.length === 1 && cleared[0].symbol === 'EA', 'พยานที่สอง: ถอนธงเดิมของ DUSIT · EA ยังติด', JSON.stringify(cleared));

  console.log(nFail ? `\n✗ dead-ticker-test: ${nFail} failed / ${nOK} passed` : `\n✓ dead-ticker-test: ${nOK} passed`);
  process.exit(nFail ? 1 : 0);
})();
