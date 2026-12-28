#!/usr/bin/env node
'use strict';
/**
 * median-multiples.js — ตัวคูณมัธยฐานย้อนหลังของหุ้นตัวเอง (CLAUDE.md §8 ชั้น 0.4b · 0.4e)
 *
 * ทำไมต้องมี: worker ที่ไม่มีมัธยฐานย้อนหลังจะ "ประมาณเอง" แล้วลงเอยที่ตัวคูณ **ปัจจุบัน**
 * ⇒ ขา FV คืนราคาตลาดกลับมาโดยโครงสร้าง = สมอตายวนกลับ (W18) · วัดจริง 9 ก.ย. 2569 เคส ODFL:
 * "P/E เป้าหมาย ~36x — ใกล้เคียง P/E ปัจจุบัน" ทั้งที่ปัจจุบัน 36.0x พอดี ⇒ ขานั้นห่างราคา 0.1%
 * คำเตือนเปล่า ๆ ใน prompt ไม่พอ — ต้อง **ส่งตัวเลขที่วัดจริงไปให้** (บทเรียนเดียวกับ prep-stock)
 *
 * นิยาม (ห้ามเปลี่ยนโดยไม่แก้เอกสาร):
 *   ตัวคูณของ FY หนึ่ง = ราคาปิด**เฉลี่ย**ตลอดหน้าต่าง 12 เดือนที่จบที่วันสิ้นงวดนั้น ÷ EPS(diluted) ของ FY นั้น
 *   ★ ต้องเป็นราคาเฉลี่ยของงวด **ไม่ใช่ราคา spot วันนี้** — spot ÷ EPS ย้อนหลัง = ตัวคูณปัจจุบัน ไม่ใช่ประวัติ
 *   ★ หน้าต่างผูกกับวันสิ้นงวดจริงของบริษัท (datekey) ไม่ใช่ปีปฏิทิน — บริษัทที่ FY ไม่ตรงปฏิทิน
 *     (LULU สิ้น ม.ค. · ODFL สิ้น ธ.ค.) ถ้าใช้ปีปฏิทินจะจับคู่ราคากับกำไรคนละงวด
 *   ★ ข้าม FY ที่ EPS ≤ 0 — P/E ติดลบไม่มีความหมาย (§0.4b เคส PAAS: มัธยฐาน 5.1x จากปีขาดทุน 2/5 ปี)
 *
 * ใช้:
 *   node tools/median-multiples.js ODFL LULU EXPE
 *   node tools/median-multiples.js SCC --th            # หุ้นไทย (stockanalysis.com/quote/bkk/<SYM>)
 *   node tools/median-multiples.js UMC:2303.TW         # ADR: งบสกุลท้องถิ่น → ต้องใช้ราคากระดานท้องถิ่น
 *   node tools/median-multiples.js BRK.B:BRK-B         # SA ใช้จุด (brk.b) แต่ Yahoo ใช้ขีด (BRK-B)
 *
 * ⚠️ **ตัวคูณที่ได้เป็น P/E บนกำไร GAAP diluted เสมอ** — บริษัทที่ GAAP ไม่ใช่เลนส์ที่ถูก
 *   (BRK: กำไร GAAP รวมกำไร/ขาดทุนยังไม่เกิดจริงของพอร์ตลงทุน ⇒ ปีขาดทุน/ตัวคูณแกว่งไร้ความหมาย
 *    · บริษัทที่กำไรพิเศษครอบงำ) ต้องใช้ดุลพินิจ ห้ามหยิบมัธยฐานไปคูณดื้อ ๆ
 *
 * ★ ADR/หุ้นสองกระดาน: งบของ SA เป็นสกุลท้องถิ่น (UMC = NT$) แต่ราคา ADR เป็น USD และ 1 ADR = N หุ้น
 *   ⇒ ต้องระบุ `SYM:<yahoo ticker กระดานท้องถิ่น>` ไม่งั้นได้ตัวคูณผสมสองฐาน (เคส UMC 9 ก.ย. 69:
 *   ผสมฐานได้ 20.8x · ฐาน NT$ ที่ถูกคือ 10.5x)
 * ★ ADR ที่งบเป็น USD อยู่แล้ว (SHEL: 1 ADR = 2 หุ้น) สกุลตรงกันจึงไม่ถูกปฏิเสธ แต่ราคาเป็นต่อ ADR และ EPS เป็นต่อหุ้นสามัญ
 *   ⇒ เครื่องมือหาอัตรา ADR เองแล้วคูณ EPS ให้ (`adrRatio`)
 */
const { fetchFinPage, finRow, currencyOf, fyEpsCountFromArrays, tableEpsTTM, fromStockAnalysis, fromStatistics } = require('./fetch-fundamentals.js');

const MIN_POINTS = 3;          // < 3 จุด = ประวัติสั้นเกินสรุปมัธยฐาน (CRDO/GWRE/PATH 9 ก.ย. 69)
// ★ ตัวคูณสุดขั้วต้อง **ตัดออกจากการคิดมัธยฐาน** ไม่ใช่แค่เตือน (แก้ 9 ก.ย. 69)
//   กฎ §0.4b ข้ามเฉพาะ EPS ≤ 0 — แต่ EPS ที่ "เกือบศูนย์" ให้ผลเหมือนกันทุกประการ:
//   AU ปีหนึ่ง EPS ~0.01 ⇒ P/E 2,074x ⇒ มัธยฐานดิบออกมา 47.1x ทั้งที่ปีปกติอยู่ 25–30x
//   (VRANDA เจอแบบเดียวกันที่ 1,989x) · ตัวเลขพวกนี้อันตรายเป็นพิเศษเพราะ worker จะหยิบ
//   บรรทัด "★ มัธยฐาน" ไปใช้แล้วข้ามบรรทัดเตือน — ต้องไม่ให้มีบรรทัดดาวตั้งแต่แรก
const PE_ABS_CAP = 100;        // เกินนี้ = ปีที่กำไรเกือบศูนย์ ไม่ใช่ราคาที่ตลาดยอมจ่ายจริง
const PE_REL_BAND = 3;         // ห่างมัธยฐานดิบเกิน 3 เท่า (ทั้งสูงและต่ำ) = ปีกำไรพิเศษ/ขาดทุนแฝง
const YH = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };

const med = (a) => { const s = [...a].sort((x, y) => x - y); const i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const asNum = (v) => (typeof v === 'number' && isFinite(v) ? v : (v && typeof v === 'object' && isFinite(+v.value) ? +v.value : null));

// ราคาปิดรายเดือน 8 ปี — ต้องยาวกว่าหน้าต่างงบ (SA ให้ ~6 FY) เผื่อหน้าต่างแรกกินเดือนก่อนหน้า
// สกุลเงินของ "งบ" ตามที่ StockAnalysis ประกาศเอง (node1.financial ถ้ามี ไม่งั้น node1.main)
// หน้า financials ของบริษัทที่จดข้ามตลาดจะมี 2 ค่า: main = สกุลที่ quote · financial = สกุลที่ทำงบ
async function statementCurrency(base) {
  try {
    const r = await fetch(`https://stockanalysis.com/${base}/financials/__data.json`, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) return null;
    return currencyOf((await r.json()).nodes);
  } catch (e) { /* ไม่รู้ = ไม่ฟันธง */ }
  return null;
}

const MINOR_UNITS = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ILA: 'ILS' };   // 100 หน่วยย่อย = 1 หน่วยหลัก
async function monthlyCloses(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=8y&interval=1mo`;
  const r = await fetch(url, { headers: YH });
  if (!r.ok) throw new Error(`Yahoo chart HTTP ${r.status} (${ticker})`);
  const j = await r.json();
  const res = j?.chart?.result?.[0];
  if (!res) throw new Error(`Yahoo ไม่คืนข้อมูลราคา (${ticker})`);
  const ts = res.timestamp || [], cl = res.indicators?.quote?.[0]?.close || [];
  const out = [];
  // ลอนดอน/โจฮันเนสเบิร์ก/เทลอาวีฟ: Yahoo ให้ราคาเป็นหน่วยย่อย (GBp = เพนนี) แต่งบเป็นหน่วยหลัก
  //   เจอจริง 29 ธ.ค. 69: BTI:BATS.L ได้ P/E 1,056x ทุกปีแล้วถูกตัดหมด เพราะ toUpperCase() ทำให้ GBp = GBP
  const rawCur = res.meta && res.meta.currency ? String(res.meta.currency) : null, minor = MINOR_UNITS[rawCur];
  for (let i = 0; i < ts.length; i++) if (typeof cl[i] === 'number' && isFinite(cl[i])) out.push({ t: ts[i] * 1000, c: minor ? cl[i] / 100 : cl[i] });
  if (out.length < 12) throw new Error(`ราคารายเดือนสั้นเกินไป (${out.length} จุด · ${ticker})`);
  out.currency = minor || (rawCur ? rawCur.toUpperCase() : null);
  return out;
}

/**
 * 1 ADR = กี่หุ้นสามัญ — เจอจริง 29 ธ.ค. 69: SHEL ได้ 21.6x ทั้งที่ฐานเดียวกันคือ 10.8x
 * ต้องมีหลักฐานอิสระ 2 ทางที่ได้จำนวนเต็มเดียวกัน: EPS ต่อ ADR ÷ EPS ในตาราง · หุ้นในตาราง ÷ หุ้นเทียบเท่า ADR
 *   ratio = จำนวนเต็ม (1 = ไม่ต้องปรับ) · null = สองทางชี้ว่าฐานต่างกันแต่สรุปไม่ได้
 */
function adrRatio({ quoteEps, tableEps, tableShares, sharesOut }) {
  const near = (x) => { const n = Math.round(x); return n >= 2 && Math.abs(x / n - 1) <= 0.1 ? n : null; };
  const e = quoteEps > 0 && tableEps > 0 ? quoteEps / tableEps : null;
  const s = tableShares > 0 && sharesOut > 0 ? tableShares / sharesOut : null;
  if (s >= 1.5 && e == null) return { ratio: 1, e, s, unchecked: `จำนวนหุ้นต่างกัน ${s.toFixed(1)} เท่า แต่ไม่มี EPS บวกให้เทียบ` };
  if (e == null || s == null || e < 1.5 || s < 1.5) return { ratio: 1, e, s };
  return { ratio: near(e) && near(e) === near(s) ? near(e) : null, e, s };
}

// หุ้น US ที่ใช้ราคากระดานตัวเองเท่านั้น · ดึงไม่ได้ = ไม่ปรับ (เท่าพฤติกรรมเดิม) แต่บอกว่ายังไม่ได้ตรวจ
async function fetchAdrRatio(sym, page) {
  const t = tableEpsTTM(page);
  try {
    const [q, st] = await Promise.all([fromStockAnalysis(sym, false), fromStatistics(sym, false)]);
    return adrRatio({ quoteEps: parseFloat(String(q.info.eps).replace(/,/g, '')), tableEps: t.eps, tableShares: t.shares, sharesOut: st.sharesOut.num });
  } catch (e) { return { ratio: 1, unchecked: e.message }; }
}

// ราคาเฉลี่ยของหน้าต่าง 12 เดือนที่จบที่ end (ms)
function avgWindow(closes, end) {
  const start = end - 365 * 24 * 3600 * 1000;
  const win = closes.filter((p) => p.t > start && p.t <= end);
  return win.length >= 6 ? { avg: win.reduce((s, p) => s + p.c, 0) / win.length, n: win.length } : null;
}

async function oneSymbol(spec, th, deps) {
  // ฉีด fetcher ได้ (open-item #4) — default = ของจริง · เทสฉีด fixture แทน (offline)
  const D = { fetchFinPage, monthlyCloses, statementCurrency, finRow, fetchAdrRatio, ...(deps || {}) };
  const [sym, priceTickerRaw] = spec.split(':');
  // หุ้นไทย: Yahoo ใช้ `SYMBOL.BK` (เหมือน fetch-facts/update-prices) · ระบุกระดานเองแล้วใช้ตามนั้น
  const priceTicker = priceTickerRaw || (th ? `${sym}.BK` : sym);
  const page = await D.fetchFinPage(sym, th, ['income-statement/', '']);
  const eps = D.finRow(page, ['epsDiluted', 'epsdil']);
  const dk = D.finRow(page, ['datekey']);
  if (!eps || !dk) throw new Error('อ่านแถว EPS(dil)/datekey จากงบไม่ได้');
  // ★ open-item #32: นับ "FY ที่มี EPS(dil) จริง" ด้วยกติกาเดียวกับ fetch-fundamentals.js เป๊ะ ๆ (fyEpsCountFromArrays)
  //   ไม่ใช่นับทุกคอลัมน์ FY ที่ datekey parse ได้ (`rows` ข้างล่างยังคง 1 แถว/คอลัมน์ที่ parse ได้ต่อไป — เพื่อให้
  //   worker เห็นเหตุผลที่ปีนั้นถูกข้าม — แต่ตัวเลขสรุปที่ใช้เทียบกับ vend.fyYears ต้องมาจากฟังก์ชันนี้เท่านั้น)
  const fyYears = fyEpsCountFromArrays(dk, eps);
  const closes = await D.monthlyCloses(priceTicker);
  // ★★ กับดักผสมสกุลเงิน (CLAUDE.md §8 ชั้น 0.4b — "EV ต้องใช้ราคาสกุลเดียวกับงบ")
  //   หุ้นที่จดข้ามตลาด (CPKC/CNI/แคนาดา · ADR) ทำงบสกุลหนึ่งแต่ราคากระดานที่ดึงมาเป็นอีกสกุล
  //   ⇒ P/E = ราคา USD ÷ EPS CAD เพี้ยนไปเท่าอัตราแลกเปลี่ยน (~1.4x) **เงียบ ๆ**
  //   เจอจริง 9 ก.ย. 69: CP ได้มัธยฐาน 18.3x ทั้งที่ฐานเดียวกันคือ ~25x — worker เอาไปตัด FV ผิด
  const finCur = page.currency || await D.statementCurrency(page.src);
  const pxCur = closes.currency;
  if (finCur && pxCur && finCur !== pxCur) {
    return { sym, priceTicker, rows: [], used: [], dropped: [], median: null, fyYears,
      curErr: `งบเป็น ${finCur} แต่ราคา ${priceTicker} เป็น ${pxCur} — ตัวคูณจะเพี้ยนตามอัตราแลกเปลี่ยน` };
  }

  // ไม่รู้สกุลงบ = ไม่รู้ว่าตัวคูณถูกไหม → ไม่ให้ตัวเลข (เดิมผ่านเงียบ: CNI ราคา USD ÷ กำไร CAD ได้ 16.2x)
  if (!finCur || !pxCur) {
    return { sym, priceTicker, rows: [], used: [], dropped: [], median: null, fyYears, unknownCur: true,
      curErr: `อ่านสกุลเงินของ${finCur ? 'ราคา' : 'งบ'}ไม่ได้ — ยืนยันไม่ได้ว่าราคากับกำไรเป็นสกุลเดียวกัน` };
  }

  const adr = !th && priceTicker === sym ? await D.fetchAdrRatio(sym, page) : { ratio: 1 };
  if (adr.ratio == null) {
    return { sym, priceTicker, rows: [], used: [], dropped: [], median: null, fyYears, adr,
      curErr: `กำไรต่อหุ้นในงบกับราคาอาจเป็นคนละหน่วยหุ้น (EPS ต่างกัน ${adr.e.toFixed(2)} เท่า · จำนวนหุ้นต่างกัน ${adr.s.toFixed(2)} เท่า) — หาอัตรา ADR ไม่ได้` };
  }

  const rows = [];
  for (let i = 0; i < dk.length; i++) {
    const key = String(dk[i] || '');
    if (!key || key === 'TTM') continue;                       // TTM = งวดวิ่ง ไม่ใช่ FY ปิดงบ
    const end = Date.parse(key);
    if (!isFinite(end)) continue;
    const e0 = asNum(eps[i]), e = e0 == null ? null : e0 * adr.ratio;
    const w = avgWindow(closes, end);
    const skip = e == null ? 'ไม่มี EPS' : (e <= 0 ? 'EPS ≤ 0 (ปีขาดทุน — P/E ไร้ความหมาย)' : (!w ? 'ราคาไม่ครอบคลุมงวด' : null));
    rows.push({ key, eps: e, avg: w ? w.avg : null, months: w ? w.n : 0, pe: skip ? null : w.avg / e, skip });
  }
  // รอบ 1: มัธยฐานดิบ → รอบ 2: ตัดตัวคูณสุดขั้วแล้วคิดใหม่ (ตัดจากค่ากลาง ไม่ใช่ตัดหัวท้ายเสมอ
  // เพื่อไม่ให้หุ้นที่ตัวคูณสูงจริงทั้งชุดโดนตัดผิด — ICLR อยู่ 32–37x ทั้งชุด ต้องเหลือครบ)
  const raw = rows.filter((r) => r.pe != null);
  if (raw.length) {
    const m0 = med(raw.map((r) => r.pe));
    for (const r of raw) {
      if (r.pe > PE_ABS_CAP) r.outlier = `ตัวคูณสุดขั้ว ${r.pe.toFixed(0)}x (>${PE_ABS_CAP}x — กำไรเกือบศูนย์)`;
      else if (r.pe > PE_REL_BAND * m0) r.outlier = `สูงกว่ามัธยฐานดิบ ${m0.toFixed(1)}x เกิน ${PE_REL_BAND} เท่า (กำไรทรุดชั่วคราว?)`;
      else if (r.pe * PE_REL_BAND < m0) r.outlier = `ต่ำกว่ามัธยฐานดิบ ${m0.toFixed(1)}x เกิน ${PE_REL_BAND} เท่า (กำไรพิเศษ?)`;
    }
  }
  const used = raw.filter((r) => !r.outlier).map((r) => r.pe);
  const dropped = raw.filter((r) => r.outlier);
  return { sym, priceTicker, rows, used, dropped, fyYears, adr, median: used.length >= MIN_POINTS ? med(used) : null };
}

function report(r) {
  const L = [];
  const tag = r.priceTicker !== r.sym ? ` (ราคา: ${r.priceTicker})` : '';
  // ★ หัวบล็อกต้องขึ้นต้นด้วย "=== ตัวคูณมัธยฐานย้อนหลัง" ให้ตรงกับช่อง {{MEDIANS}} ใน
  //   `_template/agent-prompt.md` และที่ SKILL.md STEP 3 อ้างถึง — worker หาบล็อกนี้ด้วยชื่อ
  L.push(`=== ตัวคูณมัธยฐานย้อนหลัง: ${r.sym}${tag} — P/E (ราคาเฉลี่ยของงวด ÷ EPS diluted ของงวดนั้น) ===`);
  // ★ ต้องตรงกับบรรทัด "FY ที่มี EPS(dil) จริง: N" ที่ fetch-fundamentals.js printFinancialTable พิมพ์ (open-item #32
  //   — สองเครื่องมือใช้ fyEpsCountFromArrays ตัวเดียวกันแล้ว เลขนี้จึงต้องตรงกันเป๊ะบนหุ้นเดียวกันเสมอ)
  if (r.fyYears != null) L.push(`  FY ที่มี EPS(dil) จริง: ${r.fyYears}`);
  if (r.adr && r.adr.ratio > 1) L.push(`  ⚠️ 1 ADR = ${r.adr.ratio} หุ้นสามัญ — EPS ข้างล่างคูณ ${r.adr.ratio} แล้ว (ต่อ ADR) · EPS ในตารางงบ [3] ยังเป็นต่อหุ้นสามัญ ห้ามเอามูลค่าต่อหุ้นสามัญไปเทียบราคา ADR`);
  if (r.adr && r.adr.unchecked) L.push(`  ⚠️ ตรวจอัตรา ADR ไม่ได้ (${r.adr.unchecked}) — ถ้าเป็น ADR ให้ยืนยันเองก่อนใช้`);
  for (const row of r.rows) {
    if (row.pe == null) { L.push(`  ${row.key}  — ข้าม: ${row.skip}`); continue; }
    const line = `  ${row.key}  EPS ${row.eps.toFixed(2)}  ราคาเฉลี่ย ${row.avg.toFixed(2)} (${row.months} เดือน)  →  P/E ${row.pe.toFixed(1)}x`;
    L.push(row.outlier ? `${line}   ⛔ ตัดออก: ${row.outlier}` : line);
  }
  if (r.curErr) {
    L.push(`  ⛔ **${r.adr ? 'คนละหน่วยหุ้น' : r.unknownCur ? 'ไม่รู้สกุลเงิน' : 'ผสมสกุลเงิน'} — ใช้ไม่ได้**: ${r.curErr}`);
    L.push(r.adr ? '  ⇒ ยืนยันอัตรา ADR จากเอกสารบริษัท (20-F) แล้วคิดมัธยฐานเองบนฐานเดียวกัน หรือใช้ขาอื่นแทน' : `  ⇒ รันใหม่โดยระบุ ticker กระดานที่ใช้สกุลเดียวกับงบ เช่น \`${r.sym}:<ticker กระดานท้องถิ่น>\` (แคนาดา = .TO · ไต้หวัน = .TW · ลอนดอน = .L)`);
    return L.join('\n');
  }
  if (r.median == null) {
    // ★ ห้ามพิมพ์บรรทัด "★ มัธยฐาน" เมื่อสรุปไม่ได้ — worker หยิบบรรทัดดาวไปใช้โดยไม่อ่านคำเตือน
    L.push(`  ⚠️ **ใช้ไม่ได้** — เหลือจุดที่เชื่อได้ ${r.used.length} จุด (ต้อง ≥ ${MIN_POINTS})${r.dropped.length ? ` · ตัดออก ${r.dropped.length} จุด` : ''}`);
    L.push('  ⇒ **ห้ามตั้งตัวคูณเป้าหมายเอง และห้ามใช้ตัวคูณปัจจุบัน** — ใช้ peer ที่วัดจริง หรือตระกูลอื่น (EV/Sales · DDM · P/BV) เป็นขาแทน แล้วเขียนกำกับว่าทำไม');
  } else {
    const lo = Math.min(...r.used), hi = Math.max(...r.used);
    L.push(`  ★ มัธยฐาน ${r.median.toFixed(1)}x   (ช่วง ${lo.toFixed(1)}–${hi.toFixed(1)}x · ${r.used.length} จุดที่เชื่อได้${r.dropped.length ? ` · ตัดปีผิดปกติออก ${r.dropped.length}` : ''})`);
    if (hi / lo > 2) L.push(`  ⚠️ ช่วงยังกว้าง ${(hi / lo).toFixed(1)} เท่า — อ่านรายปีก่อนใช้ อาจต้องเลือกช่วงที่ธุรกิจสเกลเดียวกับปัจจุบัน`);
  }
  return L.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const th = argv.includes('--th');
  const specs = argv.filter((a) => !a.startsWith('--'));
  if (!specs.length) { console.error('ใช้: node tools/median-multiples.js <SYM>[:<yahoo ticker>] … [--th]'); process.exit(1); }
  let bad = 0;
  for (const spec of specs) {
    try { console.log(report(await oneSymbol(spec, th)) + '\n'); }
    catch (e) { bad++; console.log(`=== ตัวคูณมัธยฐานย้อนหลัง: ${spec} ===\n  ✗ ดึงไม่สำเร็จ: ${e.message}\n  ⇒ **ห้ามเดาตัวคูณจากค่าปัจจุบัน** — ใช้ peer ที่วัดจริง หรือตระกูลอื่นเป็นขาแทน\n`); }
  }
  console.log('— ตัวคูณนี้เป็น "สมอที่วัดจริง" สำหรับขา FV · ห้ามตั้งเป้าหมายจากตัวคูณปัจจุบัน (W18 · §8 ชั้น 0.4e) —');
  process.exit(bad === specs.length ? 1 : 0);
}

module.exports = { oneSymbol, adrRatio, avgWindow, monthlyCloses, report, MIN_POINTS };
if (require.main === module) main().catch((e) => { console.error('✗', e.message); process.exit(1); });
