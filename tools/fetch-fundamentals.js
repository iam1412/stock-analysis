#!/usr/bin/env node
'use strict';
/**
 * fetch-fundamentals.js — ดึง EPS/P/E/ปันผล/เป้านักวิเคราะห์/52wk จาก **2 แหล่งอิสระ** ในคำสั่งเดียว
 * (Yahoo quoteSummary + StockAnalysis) เป็นบล็อกสั้นให้ worker ใช้ cross-verify ตาม SKILL STEP 1–2
 * + ตาราง **งบย้อนหลัง 5 ปี + TTM** (รายได้/NI/EPS/FCF/margin/shares/cash/debt/D-E/ROE จาก
 * StockAnalysis /financials 3 หน้า) — worker ใช้เขียน section งบ/แนวโน้ม/scenario ได้เลย
 * ไม่ต้อง WebFetch หน้า financials เอง (จูนรอบ 5: ตัด WebFetch 3-6 call/หุ้น)
 * — token-lean: output รวม ~25 บรรทัด · ไม่แตะไฟล์ใด ๆ
 *
 * + **[2b] หุ้นคงเหลือ/มูลค่าตลาด** จาก /statistics/ — แถว `Shares` ในตาราง [3] เป็น**ถัวเฉลี่ยถ่วงน้ำหนัก
 * ปรับลด (TTM)** ไม่ใช่หุ้นคงเหลือ · วัดจริง 17 ส.ค. 2569 ต่างกัน −30%..+11% (POET/AAOI/CAMT) และ
 * **ทิศทางเดาไม่ได้** (CAMT ปรับลด > คงเหลือ เพราะหุ้นกู้แปลงสภาพ) ⇒ ต้องดึงค่าจริง ห้ามอนุมาน
 * + **Δ EPS(quote↔ตาราง[3])** — verdict "2 vendor ตรงกัน" ไม่ใช่ใบรับรอง (AMATA: quote ทั้งคู่ ฿4.48
 * แต่ตาราง = ฿3.22 = NI 3,698 ÷ 1,149M หุ้น ต่าง 39%) ⇒ เทียบทางที่ 3 ที่ย้อนกลับได้เสมอ
 *
 * + **[2c] ปีงบของ epsFwd** (/forecast/) — Yahoo forwardEps เป็นปีงบถัดไป *อีกปี* ได้ (vendor เรียก "forward"
 * เหมือนกันแต่คนละงวด) ⇒ เทียบกับ EPS ประมาณการรายปีของ SA แล้วบอกงวด + เตือนเมื่อไม่ใช่ปีงบถัดไป
 *
 * ใช้:  node tools/fetch-fundamentals.js SYMBOL [--th] [--json]
 *   --json = พิมพ์ JSON บรรทัดเดียว (snapshotJson — งบ TTM/FY/หุ้นคงเหลือ/ปันผล) ให้ sidecar ของ prep (spec §6.4) แทนบล็อกข้อความ
 *   --th = หุ้นไทย (Yahoo = SYMBOL.BK · StockAnalysis = quote/bkk/SYMBOL) — ★ ต้องระบุเอง กัน ticker ชนกัน
 *
 * script ล่มแหล่งใดแหล่งหนึ่ง → พิมพ์ ✗ พร้อมเหตุผล — agent ยิง WebFetch targeted แหล่งนั้นแทน (fallback เดิม)
 * ตารางงบ: หน้าไหนล่มก็ข้ามแถวของหน้านั้นเงียบ ๆ (พิมพ์เท่าที่ได้ ไม่ crash)
 * ticker ที่ Yahoo เปลี่ยนชื่อ → ใช้ tools/symbol-map.json อัตโนมัติ (ผ่าน toYahooSymbol)
 */
const { toYahooSymbol, fetchChart, isIntradayQuote } = require('./update-prices.js');
const { closingQuote } = require('./price-cron-data.js');
const { latestClosed } = require('./price-sessions.js');
const { entryFor } = require('./symbol-map.js');

const H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' };
// quoteSummary คืน {} เปล่าเมื่อไม่มีค่า — ต้องได้ undefined ไม่ใช่ object
const raw = (v) => (v && typeof v === 'object') ? ('raw' in v ? v.raw : undefined) : v;
const asNum = (v) => { const n = typeof v === 'string' ? parseFloat(v.replace(/[,$%]/g, '')) : v; return Number.isFinite(n) ? n : null; };
const fmt = (v, d = 2) => Number.isFinite(v) ? +v.toFixed(d) : (v == null || v === '' ? '-' : v);
const pct = (v) => Number.isFinite(v) ? +(v * 100).toFixed(2) + '%' : '-';

// ---------- แหล่ง 1: Yahoo quoteSummary (crumb flow) ----------
/** cookie+crumb ของ Yahoo — quoteSummary ทุก module ต้องใช้คู่นี้ · ใช้ซ้ำได้ทั้งรอบ ไม่ต้องขอใหม่ต่อ symbol
 *  (tools/earnings-calendar.js ขอครั้งเดียวแล้วยิง 908 ตัว — Task 17) */
async function yahooSession() {
  const r1 = await fetch('https://fc.yahoo.com', { headers: H, redirect: 'manual' });
  const cookie = (r1.headers.get('set-cookie') || '').split(';')[0];
  if (!cookie) throw new Error('ไม่ได้ cookie จาก fc.yahoo.com');
  const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', { headers: { ...H, cookie } });
  const crumb = await r2.text();
  if (!r2.ok || !crumb || crumb.includes('<')) throw new Error('ไม่ได้ crumb (HTTP ' + r2.status + ')');
  return { cookie, crumb };
}
async function fromYahoo(ysym) {
  const { cookie, crumb } = await yahooSession();
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(ysym)}` +
    `?modules=defaultKeyStatistics,financialData,summaryDetail&crumb=${encodeURIComponent(crumb)}`;
  const r3 = await fetch(url, { headers: { ...H, cookie } });
  if (!r3.ok) throw new Error('quoteSummary HTTP ' + r3.status);
  const j = await r3.json();
  const res = j.quoteSummary && j.quoteSummary.result && j.quoteSummary.result[0];
  if (!res) throw new Error((j.quoteSummary && j.quoteSummary.error && j.quoteSummary.error.description) || 'ไม่มีข้อมูล');
  const ks = res.defaultKeyStatistics || {}, fd = res.financialData || {}, sd = res.summaryDetail || {};
  return {
    price: raw(fd.currentPrice), epsTTM: raw(ks.trailingEps), epsFwd: raw(ks.forwardEps),
    pe: raw(sd.trailingPE), fwdPE: raw(sd.forwardPE), divYield: raw(sd.dividendYield),
    target: raw(fd.targetMeanPrice), analysts: raw(fd.numberOfAnalystOpinions),
    beta: raw(sd.beta) ?? raw(ks.beta),
    lo52: raw(sd.fiftyTwoWeekLow), hi52: raw(sd.fiftyTwoWeekHigh), roe: raw(fd.returnOnEquity),
    finCur: fd.financialCurrency, cur: sd.currency,
  };
}

/** งบกับราคาคนละสกุลตาม Yahoo → บรรทัดเตือน | null (บริสุทธิ์) — ตาราง [3] เป็นสกุลงบ ห้ามใส่ใบตรง ๆ (ATS: CAD ในใบ USD) */
const mixedCurrency = (y) => (y && y.finCur && y.cur && y.finCur !== y.cur ? `    ⛔ ผสมสกุลเงิน: งบเป็น ${y.finCur} แต่ราคาเป็น ${y.cur} — ตัวเลขในตาราง [3] ต้องแปลงสกุลก่อนใช้` : null);

// ---------- แหล่ง 2: StockAnalysis __data.json (SvelteKit devalue: object = map key→index ใน array เดียวกัน) ----------
function findObj(nodes, requiredKeys) {
  for (const node of nodes || []) {
    if (!node || !Array.isArray(node.data)) continue;
    for (const el of node.data) {
      if (el && typeof el === 'object' && !Array.isArray(el) && requiredKeys.every((k) => k in el))
        return { arr: node.data, obj: el };
    }
  }
  return null;
}
function resolveKeys(found, keys) {
  const out = {};
  if (!found) return out;
  for (const k of keys) {
    const i = found.obj[k];
    if (typeof i === 'number' && i >= 0 && i < found.arr.length) {
      const v = found.arr[i];
      if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = v;
    }
  }
  return out;
}
// ticker US ที่เทรด OTC (ADR/F-share เช่น FANUY, KYCCF, ABBNY) อยู่ namespace quote/otc/ ไม่ใช่ stocks/
// → ลอง stocks/ ก่อน (เคสปกติจบที่ request แรก) พังค่อย fallback otc
function saBases(symbol, th) {
  const saSym = entryFor(symbol).sa || symbol;
  return th ? [`quote/bkk/${saSym}`] : [`stocks/${saSym}`, `quote/otc/${saSym}`];
}
async function fromStockAnalysis(symbol, th) {
  let lastErr = null;
  for (const pathPart of saBases(symbol, th)) {
    let j;
    try {
      const r = await fetch(`https://stockanalysis.com/${pathPart}/__data.json`, { headers: H });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      j = await r.json();
      if (!j.nodes || JSON.stringify(j).length < 500) throw new Error('payload ว่าง (ticker ไม่มีใน StockAnalysis?)');
    } catch (e) { lastErr = e; continue; }
    const info = resolveKeys(findObj(j.nodes, ['eps', 'peRatio', 'target']),
      ['eps', 'peRatio', 'forwardPE', 'dividend', 'dps', 'dividendYield', 'target', 'analysts', 'earningsDate', 'marketCap', 'payoutRatio']);
    const quote = resolveKeys(findObj(j.nodes, ['p', 'h52', 'l52']), ['p', 'cl', 'u', 'h52', 'l52', 'td', 'ms']);
    if (!('eps' in info)) { lastErr = new Error('หา info object (eps/peRatio/target) ในผลลัพธ์ไม่เจอ — โครง payload อาจเปลี่ยน'); continue; }
    return { src: pathPart, info, quote };
  }
  throw lastErr;
}

function stockAnalysisClose(quote, market, expected) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(quote?.td)) return null;
  if (quote.td === expected && quote.ms === 'closed') return asNum(quote.p);
  if (quote.td > expected && latestClosed(market, Date.parse(`${quote.td}T06:00:00Z`)) === expected)
    return asNum(quote.cl);
  return null;
}

// ---------- แหล่งเสริม 1: /statistics/ = หุ้นคงเหลือจริง + market cap (คนละนิยามกับแถว Shares ใน [3]) ----------
// payload เป็น devalue เหมือนหน้าอื่น แต่ค่าอยู่ในการ์ด {id,title,value,hover} — hover = เลขเต็มไม่ปัด
// ("46,044,477" ขณะ value="46.04M") ⇒ ใช้ hover เป็นหลัก
const STAT_IDS = { sharesout: 'sharesOut', sharesOutClass: 'sharesOutClass', marketcap: 'marketCap', beta: 'beta' };
function statNum(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (typeof s !== 'string') return null;
  const m = s.replace(/,/g, '').trim().match(/^(-?\d+(?:\.\d+)?)\s*([KMBT])?$/i);
  if (!m) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[(m[2] || '').toUpperCase()] || 1;
  return parseFloat(m[1]) * mult;
}
// เดินทุก node หา object ที่มี id/title/value (index ชี้กลับเข้า arr เดียวกัน) แล้วเก็บเฉพาะ id ที่รู้จัก
function statsFromPayload(j) {
  const out = {};
  for (const node of (j && j.nodes) || []) {
    if (!node || !Array.isArray(node.data)) continue;
    const arr = node.data;
    const deref = (i) => (typeof i === 'number' && i >= 0 && i < arr.length ? arr[i] : undefined);
    for (const el of arr) {
      if (!el || typeof el !== 'object' || Array.isArray(el)) continue;
      if (!('id' in el) || !('value' in el)) continue;
      const key = STAT_IDS[deref(el.id)];
      if (!key || out[key]) continue;
      const value = deref(el.value), hover = deref(el.hover);
      const num = statNum(hover) != null ? statNum(hover) : statNum(value);
      if (num == null) continue;
      out[key] = { num, text: typeof value === 'string' ? value : String(num) };
    }
  }
  return out;
}
// ★ ห้าม fallback ไป saPrimaryPath: หุ้นคงเหลือของตลาดแม่ ÷ ราคา OTC = ผสมฐาน (กับดักเดียวกับงบสกุลท้องถิ่น)
async function fromStatistics(symbol, th) {
  let lastErr = null;
  for (const base of saBases(symbol, th)) {
    try {
      const r = await fetch(`https://stockanalysis.com/${base}/statistics/__data.json`, { headers: H });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const stats = statsFromPayload(await r.json());
      if (!stats.sharesOut) throw new Error('ไม่เจอการ์ด Shares Outstanding (โครง payload อาจเปลี่ยน)');
      return stats;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('ไม่มีแหล่ง');
}

// ---------- แหล่งเสริม 2: งบย้อนหลัง 5 ปี + TTM (StockAnalysis /financials 3 หน้า — SvelteKit devalue เหมือนข้างบน) ----------
// แถว: [label, aliases, fmt] — หุ้น US/TH ใช้ชื่อ key ต่างกัน (US=epsDiluted,netIncome · TH=epsdil,netinccmn)
const SHARES_LABEL = 'Shares(wAvgDil)';
const SHARES_NOTE = `    ★ แถว ${SHARES_LABEL} = หุ้นถัวเฉลี่ยถ่วงน้ำหนักปรับลด (TTM) — ห้ามใช้เป็นหุ้นคงเหลือ (ฐาน market cap/มูลค่าต่อหุ้นอยู่ใน [2b])`;
const FIN_ROWS = [
  ['Revenue', ['revenue'], 'm'], ['  YoY%', ['revenueGrowth'], 'pct'],
  ['GrossM%', ['grossMargin'], 'pct'], ['OpM%', ['operatingMargin'], 'pct'], ['NetM%', ['profitMargin'], 'pct'],
  ['NetIncome', ['netIncome', 'netinccmn', 'netinc'], 'm'], ['EPS(dil)', ['epsDiluted', 'epsdil'], 'num'],
  // ★ ป้ายต้องบอกนิยามในตัวเอง — เดิมชื่อ 'Shares' เฉย ๆ ทำให้ controller/worker เอาไปคูณราคาเป็น market cap
  // (คำอธิบายเต็มอยู่ใต้ตาราง SHARES_NOTE — ใส่ในป้ายตรง ๆ ไม่ได้ เพราะ labelW ดันทุกแถวกว้างขึ้น 50 ตัวอักษร)
  ['FCF', ['fcf'], 'm'], [SHARES_LABEL, ['sharesDiluted', 'sharesBasic'], 'm'],
];
const BS_ROWS = [['Cash', ['totalcash', 'cashneq'], 'm'], ['Debt', ['debt'], 'm']];
const RATIO_ROWS = [['D/E', ['debtequity'], 'num'], ['ROE%', ['roe'], 'pct']];
// SA ย้าย income statement: /financials/ กลายเป็นหน้า overview (financialData ว่าง) ตั้งแต่ ~ส.ค. 2569
// → ลอง income-statement/ ก่อน แล้ว fallback path เก่า '' (เผื่อ namespace bkk/OTC ยังโครงเดิม)
const FIN_SUBS = [['income-statement/', ''], ['balance-sheet/'], ['ratios/']];

// ADR/F-share บน OTC: SA เก็บงบเต็มไว้ใต้ตลาดแม่เท่านั้น — payload หน้า quote มี primaryPath ชี้ไป (เช่น /quote/tyo/6954/)
const primaryPathCache = {};
function saPrimaryPath(symbol, th) {
  if (!(symbol in primaryPathCache)) {
    primaryPathCache[symbol] = (async () => {
      for (const base of saBases(symbol, th)) {
        try {
          const r = await fetch(`https://stockanalysis.com/${base}/__data.json`, { headers: H });
          if (!r.ok) continue;
          const j = await r.json();
          const pp = resolveKeys(findObj(j.nodes, ['primaryPath']), ['primaryPath']).primaryPath;
          if (typeof pp === 'string' && pp.startsWith('/quote/')) return pp.replace(/^\/+|\/+$/g, '');
        } catch (e) { /* ลอง base ถัดไป */ }
      }
      return null;
    })();
  }
  return primaryPathCache[symbol];
}
// สกุลเงินของงบ (financial) ถ้าไม่มีใช้สกุลที่ quote (main) — มีในหน้างบที่ดึงอยู่แล้ว ไม่ต้องยิงซ้ำ · ไม่พบ = null
function currencyOf(nodes) {
  for (const n of nodes || []) {
    if (!n || !Array.isArray(n.data)) continue;
    for (const o of n.data) {
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
      for (const k of ['financial', 'main']) { const v = typeof o[k] === 'number' ? n.data[o[k]] : null; if (typeof v === 'string' && /^[A-Z]{3}$/.test(v)) return v; }
    }
  }
  return null;
}
async function finPageFrom(base, sub) {
  const r = await fetch(`https://stockanalysis.com/${base}/financials/${sub}__data.json`, { headers: H });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  for (const node of j.nodes || []) {
    if (!node || !Array.isArray(node.data)) continue;
    const root = node.data[0];
    if (!root || typeof root !== 'object' || Array.isArray(root) || typeof root.financialData !== 'number') continue;
    const fd = node.data[root.financialData];
    if (fd && typeof fd === 'object' && !Array.isArray(fd)) {
      injectRevenueGrowth(node.data, root, fd);
      return { arr: node.data, fd, src: base, currency: currencyOf(j.nodes) };
    }
  }
  throw new Error('ไม่พบ financialData ใน payload');
}
// SA เลิกส่งแถว revenueGrowth สำเร็จรูป (~ส.ค. 2569 พร้อมย้าย income-statement) — เหลือ root.prior
// (ค่าปีก่อนคอลัมน์เก่าสุด) + root.ttmPrior (ค่า TTM ย้อน 1 ปี) ให้ client คิด YoY เอง
// → สังเคราะห์กลับเป็น fd.revenueGrowth ในโครง devalue เดิม เพื่อให้แถว YoY% ใน FIN_ROWS ใช้ต่อได้
// (annual เท่านั้น: YoY ของคอลัมน์ i = revenue[i]/revenue[i+1] − 1 · คอลัมน์เก่าสุดใช้ prior · TTM ใช้ ttmPrior)
function injectRevenueGrowth(arr, root, fd) {
  if ('revenueGrowth' in fd) return;
  const page = { arr, fd };
  const rev = finRow(page, ['revenue']), dk = finRow(page, ['datekey']);
  if (!rev || !dk) return;
  const deref = (i) => (typeof i === 'number' && i >= 0 && i < arr.length) ? arr[i] : undefined;
  const priorObj = deref(root.prior), ttmObj = deref(root.ttmPrior);
  const priorList = priorObj ? deref(priorObj.revenue) : undefined;
  const priorRev = Array.isArray(priorList) ? deref(priorList[0]) : undefined;
  const ttmPrevRev = ttmObj ? deref(ttmObj.revenue) : undefined;
  const idxs = rev.map((v, i) => {
    const den = asNum(dk[i] === 'TTM' ? ttmPrevRev : (i + 1 < rev.length ? rev[i + 1] : priorRev));
    const num = asNum(v);
    if (num == null || den == null || den <= 0) return -1; // devalue: ติดลบ = cell ว่าง
    arr.push(num / den - 1);
    return arr.length - 1;
  });
  arr.push(idxs);
  fd.revenueGrowth = arr.length - 1;
}
async function fetchFinPage(symbol, th, subCandidates) {
  let lastErr = null;
  for (const sub of subCandidates) {
    for (const base of saBases(symbol, th)) {
      try { return await finPageFrom(base, sub); } catch (e) { lastErr = e; }
    }
    const pp = th ? null : await saPrimaryPath(symbol, th);
    if (pp) { try { return await finPageFrom(pp, sub); } catch (e) { lastErr = e; } }
  }
  throw lastErr;
}
// คืน array ค่าต่อคอลัมน์ของ alias แรกที่มี (devalue: สมาชิก list = index ชี้กลับเข้า arr เดียวกัน · ติดลบ = undefined/NaN)
function finRow(page, aliases) {
  if (!page) return null;
  for (const k of aliases) {
    const idx = page.fd[k];
    const list = (typeof idx === 'number' && idx >= 0) ? page.arr[idx] : null;
    if (!Array.isArray(list)) continue;
    return list.map((i) => {
      if (typeof i !== 'number' || i < 0 || i >= page.arr.length) return null;
      const v = page.arr[i];
      return (typeof v === 'number' || typeof v === 'string') ? v : null;
    });
  }
  return null;
}
const fmtCell = (v, kind) => {
  const n = asNum(v);
  if (!Number.isFinite(n)) return '-';
  if (kind === 'm') { const m = n / 1e6; return Math.abs(m) >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1); }
  if (kind === 'pct') return (n * 100).toFixed(1);
  return n.toFixed(2);
};

// ---------- ทางที่ 3 ของ cross-verify: EPS ที่ "ย้อนกลับได้" จากตาราง [3] ----------
const EPS_TABLE_PASS_PCT = 2;    // Δ quote↔ตาราง ≤2% = ฐานเดียวกัน
const EPS_TABLE_ABS_TOL = 0.03;  // หุ้นขาดทุน/EPS ใกล้ 0: −0.77 vs −0.79 = 2.5% แต่ต่างจริงแค่ 0.02 ⇒ ไม่ใช่ conflict
const SHARES_WARN_PCT = 3;       // Δ หุ้นคงเหลือ vs ถัวเฉลี่ยปรับลด เกินนี้ = ห้ามสลับฐาน
const YIELD_WARN_PP = 0.2;       // divYield ของ vendor ต่างจาก dps÷ราคา เกินนี้ (จุด %) = ยึดค่าที่ย้อนกลับได้

function tableEpsTTM(fin) {
  if (!fin) return { err: 'ไม่มีตาราง [3]' };
  const dk = finRow(fin, ['datekey']) || [];
  const col = dk.indexOf('TTM');
  // ไม่มีคอลัมน์ TTM = เทียบไม่ได้ ห้ามเอา FY ล่าสุดมาเทียบ EPS(TTM) ของ quote (คนละงวด = warn ปลอม)
  if (col < 0) return { err: 'ตาราง [3] ไม่มีคอลัมน์ TTM' };
  const cell = (aliases) => { const row = finRow(fin, aliases); return row ? asNum(row[col]) : null; };
  const eps = cell(['epsDiluted', 'epsdil']);
  const ni = cell(['netIncome', 'netinccmn', 'netinc']);
  const shares = cell(['sharesDiluted', 'sharesBasic']);
  const derived = (ni != null && shares) ? ni / shares : null;
  const val = eps != null ? eps : derived;
  if (val == null) return { err: 'ตาราง [3] ไม่มี EPS(dil)/NetIncome ของ TTM', shares };
  return { eps: val, from: eps != null ? 'EPS(dil) TTM' : 'NI÷Shares', ni, shares, derived };
}

// ★ EPS ปรับลด "ย้อนกลับได้" จริงไหม — ตัวตั้งของมันไม่ใช่แถว NetIncome เสมอไป: แถว NetIncome ของ SA คือ
// NetIncomeLossAvailableToCommonStockholdersBasic (กำไร**ส่วนผู้ถือหุ้นสามัญ** = หักปันผลบุริมสิทธิแล้ว) แต่ตราสารแปลงสภาพ
// ทำให้ EPS ปรับลดใช้ฐาน if-converted = บวก**กลับ**ตัวตั้ง (ปันผลบุริมสิทธิ / ดอกเบี้ยหุ้นกู้แปลงสภาพหลังภาษี) ÷ หุ้นปรับลด
// (COHR 19 ส.ค. 69 บุริมสิทธิแปลงสภาพ: 770 ÷ 195.4 = 3.95 แต่ EPS จริง = 4.12 = 805 ÷ 195.4 · CAMT หุ้นกู้แปลงสภาพ: 0.74 vs 0.78
//  — ยืนยันด้วย SEC XBRL companyconcept EarningsPerShareDiluted)
// ⇒ พิมพ์สูตร "= NI ÷ Shares" ได้เฉพาะตอนที่มันตรงกับค่าที่แสดงจริง ไม่งั้น worker ที่หารตามจะได้เลขผิดฐานทั้งใบ
function epsReconcile(table) {
  if (!table || !Number.isFinite(table.eps)) return { show: false };
  const d = asNum(table.derived);
  if (!Number.isFinite(d)) return { show: false };
  if (table.from === 'NI÷Shares') return { show: true, derived: d, pct: 0 };  // ค่าที่แสดง = ผลหารนั้นเอง
  const gap = Math.abs(table.eps - d);
  const pct = Math.abs(table.eps) > 0 ? gap / Math.abs(table.eps) * 100 : Infinity;
  // ใช้เกณฑ์เดียวกับ Δ quote↔ตาราง — ห้ามตั้งค่าคงที่ใหม่ (หุ้นขาดทุน/EPS ใกล้ 0 ต้องไม่ถูกฟ้องเพราะ %)
  return (gap <= EPS_TABLE_ABS_TOL || pct <= EPS_TABLE_PASS_PCT) ? { show: true, derived: d, pct } : { show: false, derived: d, pct };
}

// บรรทัดเตือนเมื่อ EPS(dil) กับ NI÷Shares ไม่ตรงกัน (คืน null = ตรงกัน/เทียบไม่ได้)
function epsBasisNote(table, rec) {
  if (!rec || rec.show || !Number.isFinite(rec.derived)) return null;
  return `    ★ ตัวตั้งของ EPS ปรับลด **ไม่ใช่** แถว NetIncome: NI ${fmtCell(table.ni, 'm')} ÷ ${fmtCell(table.shares, 'm')}M หุ้น = ${fmt(rec.derived)}`
    + ` ต่าง ${rec.pct.toFixed(1)}% จาก EPS(dil) ที่แสดง (${fmt(table.eps)}) — แถว NetIncome ของ SA = กำไรส่วนผู้ถือหุ้นสามัญ (หักปันผลบุริมสิทธิแล้ว)`
    + ` ขณะที่บริษัทที่มีตราสารแปลงสภาพคิด EPS ปรับลดบนฐาน if-converted = บวกกลับตัวตั้ง (ปันผลบุริมสิทธิ / ดอกเบี้ยหุ้นกู้แปลงสภาพหลังภาษี) ÷ หุ้นปรับลด`
    + ` (เคส COHR 19 ส.ค. 69 บุริมสิทธิแปลงสภาพ: ตัวตั้งที่ถูกคือกำไรรวม 805 ไม่ใช่ 770 ⇒ EPS 4.12 ยืนยันด้วย XBRL · CAMT หุ้นกู้แปลงสภาพ: 0.74 vs 0.78)`
    + ` ⇒ **ห้ามหาร NI÷Shares เอง** แล้วเอาไปคิด EPS/FV/P-E ทั้งใบ — ยึด EPS(dil) แถวนี้ หรือยืนยันด้วย SEC XBRL companyconcept EarningsPerShareDiluted`;
}

// บรรทัดนี้ prep-stock.js แกะด้วย regex (parseDeltas) — แก้ format ต้องแก้ทั้งคู่ + test:prep คุม round-trip ไว้
function epsTableLine(quoteEps, quoteSrc, table) {
  const pre = 'Δ EPS(quote↔ตาราง[3])=';
  const tail = ' — ตาราง [3] ย้อนกลับได้ (NI÷Shares) จึงเป็นทางที่ 3 ที่ชี้ขาด: verdict ✅ ข้างบนแปลว่า "vendor 2 เจ้าพูดตรงกัน" เท่านั้น';
  if (!Number.isFinite(quoteEps)) return `${pre}เทียบไม่ได้ (ไม่มี EPS จาก quote)${tail}`;
  if (!table || !Number.isFinite(table.eps) || table.eps === 0)
    return `${pre}เทียบไม่ได้ (${(table && table.err) || 'ตาราง [3] ไม่มี EPS'})${tail}`;
  const d = Math.abs(quoteEps - table.eps) / Math.abs(table.eps) * 100;
  const rec = epsReconcile(table);
  // ★ พิมพ์สูตรที่มาได้เฉพาะตอน NI÷Shares ให้ค่าเดียวกับที่แสดงจริง — ไม่งั้นเป็นคำอธิบายที่มาที่ผิด (บั๊ก COHR 19 ส.ค. 69)
  const how = rec.show && table.ni != null && table.shares
    ? ` = NI ${fmtCell(table.ni, 'm')} ÷ ${fmtCell(table.shares, 'm')}M หุ้น`
    : (Number.isFinite(rec.derived) ? ' [แถว EPS(dil) — ★ ห้ามหาร NI÷Shares เอง ดูบรรทัดล่าง]' : '');
  const note = epsBasisNote(table, rec);
  const suffix = note ? `\n${note}` : '';
  const head = `${pre}${d.toFixed(1)}% (quote[${quoteSrc}]=${fmt(quoteEps)} · ตาราง=${fmt(table.eps)}${how})`;
  if (Math.abs(quoteEps - table.eps) <= EPS_TABLE_ABS_TOL || d <= EPS_TABLE_PASS_PCT)
    return `${head} — ✅ ฐานเดียวกัน (cross-verify ครบ 3 ทาง: Yahoo · StockAnalysis · ตาราง [3])${suffix}`;
  return `${head} — ⚠ ขัดกัน >${EPS_TABLE_PASS_PCT}% แม้ quote 2 เจ้าจะตรงกัน (vendor ดึงฟีดเดียวกันได้)` +
    ` · ตัวตัดสินรอง: epsFwd ของ vendor เองต้องอยู่บนฐานเดียวกับ TTM (AMATA epsFwd 3.27 นั่งบนฐาน ~3.2 ⇒ 3.22 คือฐานจริง ไม่ใช่ 4.48)` +
    (table.from === 'NI÷Shares'
      ? ` · ★ ตาราง [3] ไม่มีแถว EPS(dil) — ค่าที่แสดงคือ NI÷Shares ที่คำนวณเอง ซึ่ง**ผิดฐาน**ถ้าบริษัทมีตราสารแปลงสภาพ (if-converted บวกกลับปันผลบุริมสิทธิ/ดอกเบี้ยหลังภาษีเข้าตัวตั้ง ⇒ ค่าที่หารเองจะต่ำกว่าจริง เคส COHR/CAMT) ⇒ ยืนยันด้วย SEC XBRL EarningsPerShareDiluted ก่อนตัดสิน`
      : '') +
    ` · แยกให้ออกว่า "ตัดงวด" (ใช้ค่าใหม่) หรือ "นิยามต่าง" (freeze + เปิดเผยทั้งสองค่า) ตาม SKILL STEP 2 ก่อนเขียน${suffix}`;
}

// ---------- 6O (data-source-traps) + "SA cap ล้าหลัง": กับดัก vendor เชิงกล (WS9(a)) ----------
const ENTITY_MISMATCH_PCT = 40;   // NI[3]÷Shares[2b] vs EPS(dil): ถัวเฉลี่ย↔คงเหลือต่างได้ −30..+11% (POET/AAOI) · VMRK ต่าง >70%
const CAP_WARN_PCT = 5;
// ตัวเลขเงินแบบ string ของ vendor ("5.0B" / "$4.2B" / ตัวเลขล้วน) → จำนวนเต็ม · ไม่ใช่ตัวเลข/parse ไม่ออก → null
// ★ ใช้ statNum() ตัวเดียวกับ [2b] แทนการ parse เอง — statNum end-anchored (`^...$`) จึงไม่รับข้อความหาง
//   ที่ parse ไม่ครบ (เดิม regex ไม่มี `$` ปล่อยผ่านตัวเลขนำหน้าขยะต่อท้ายได้) และรองรับเครื่องหมายลบอยู่แล้ว
const amount = (v) => (typeof v === 'number' ? v : statNum(String(v).replace(/^\s*\$/, '')));
// stats.sharesOut มาได้ 2 รูป: ตัวเลขล้วน (fixture ทดสอบ) หรือ { num, text } ของจริงจาก fromStatistics/statsFromPayload
const sharesOf = (v) => (v && typeof v === 'object' ? v.num : v);
/** 6O (data-source-traps): EPS ของ vendor หลังควบรวม = กำไรบริษัทเก่า ÷ หุ้นบริษัทใหม่ — จับด้วย NI[3] ÷ Shares[2b] vs EPS(dil)
 *  ★ สาเหตุไม่ได้มีแค่ควบรวม — IPO/dilution ระหว่างงวด TTM ก็ทำให้หุ้นคงเหลือ [2b] (ปัจจุบัน) กับหุ้นถัวเฉลี่ยที่ EPS(dil)
 *  ยืนอยู่ (ทั้งปี) ต่างกันมากได้เหมือนกัน ⇒ ข้อความห้ามฟันธงว่าเป็นควบรวมอย่างเดียว ต้องบอกให้ตรวจงวดก่อนเสมอ */
function entityMismatchLine(table, stats) {
  const so = sharesOf(stats && stats.sharesOut);
  if (!table || !Number.isFinite(table.eps) || table.eps === 0 || !Number.isFinite(table.ni) || !(so > 0)) return null;
  const eps2 = table.ni / so;
  const d = Math.abs(eps2 - table.eps) / Math.abs(table.eps) * 100;
  if (d <= ENTITY_MISMATCH_PCT) return null;
  // ตาราง [3] ไม่มีแถว EPS(dil) เอง (table.from === 'NI÷Shares') → ฝั่งขวาคือ NI[3]÷Shares[3] ไม่ใช่ EPS(dil)[3]
  // (ไม่มีแถว EPS(dil) ให้อ้างจริง — พิมพ์ผิดจะทำให้ worker ไปหาแถวที่ไม่มีอยู่ในตาราง)
  const rightSide = table.from === 'NI÷Shares' ? `NI[3]÷Shares[3] = ${fmt(table.eps)}` : `EPS(dil)[3] = ${fmt(table.eps)}`;
  return `⚠ entity mismatch? NI[3] ÷ Shares[2b] = ${fmt(eps2)} แต่ ${rightSide} (ต่าง ${d.toFixed(0)}%) — กำไรบริษัทเก่า ÷ หุ้นบริษัทใหม่ (ควบรวม) หรือ IPO/dilution ใน TTM — ตรวจงวดก่อนใช้ P/E (เคส VMRK 23 ส.ค. 69) ⇒ ห้ามมีขา P/E จนยืนยัน XBRL EarningsPerShareDiluted`;
}
/** SA market cap ล้าหลัง quote ของตัวเอง (memory data-source-traps) — เทียบกับ หุ้นคงเหลือ [2b] × ราคา */
function capLine(stats, price, info) {
  const so = sharesOf(stats && stats.sharesOut);
  const cap = amount(info && info.marketCap);
  if (!(so > 0) || !(price > 0) || !(cap > 0)) return null;
  const calc = so * price;
  const d = Math.abs(calc - cap) / cap * 100;
  if (d <= CAP_WARN_PCT) return null;
  return `⚠ SA market cap ${fmtCell(cap, 'm')}M ≠ หุ้น ${fmtCell(so, 'm')}M × ราคา ${fmt(price)} = ${fmtCell(calc, 'm')}M (ต่าง ${d.toFixed(0)}%) — SA cap ล้าหลัง quote ของตัวเอง ใช้ หุ้น×ราคา (memory: SA market cap ล้าหลัง)`;
}

// [2b] — หุ้นคงเหลือจริง ≠ แถว Shares ใน [3] · คืน array บรรทัด (test เรียกตรงได้ ไม่ต้องยิงเน็ต)
// capFires: true เมื่อ capLine(...) ของบล็อกนี้จะยิง ⚠ ตามหลัง — ต้องรู้ล่วงหน้าเพื่อไม่ให้สองบรรทัดขัดกันเอง
// (เดิมบรรทัดนี้สั่ง "ห้ามคิดเองจากฐานอื่น" พร้อมกับบรรทัด ⚠ ที่บอกว่าเลข SA ล้าหลังให้ใช้ หุ้น×ราคา แทน — ขัดกันเอง)
function statsLines(stats, statsErr, tableShares, capFires) {
  if (!stats || !stats.sharesOut)
    return [`[2b] หุ้นคงเหลือ/มูลค่าตลาด: ✗ ${statsErr || 'ดึงไม่ได้'} — WebFetch stockanalysis.com/.../statistics/ เอา Shares Outstanding ก่อนคิด Market Cap/มูลค่าต่อหุ้น (ห้ามใช้แถว Shares ใน [3] แทน)`];
  const out = ['[2b] หุ้นคงเหลือ/มูลค่าตลาด (StockAnalysis /statistics/) — ★ ใช้ค่านี้เป็นฐาน Market Cap/มูลค่าต่อหุ้น:'];
  let l = `    Shares Outstanding=${Math.round(stats.sharesOut.num).toLocaleString('en-US')} (${stats.sharesOut.text})`;
  if (stats.marketCap) l += capFires
    ? ` · Market Cap=${stats.marketCap.text} (SA ล้าหลัง — ดูบรรทัด ⚠ ถัดไป)`
    : ` · Market Cap=${stats.marketCap.text} (ตามที่ SA แสดง — ห้ามคิดเองจากฐานอื่น)`;
  out.push(l);
  const cls = stats.sharesOutClass;
  if (cls && Math.abs(cls.num - stats.sharesOut.num) / stats.sharesOut.num > 0.005)
    out.push(`    ⚠ หลายคลาสหุ้น: คลาสที่จดทะเบียน=${cls.text} vs รวมทุกคลาส=${stats.sharesOut.text} — ★ Market Cap ของ SA = ราคา × **หุ้นรวมทุกคลาส** (วัดจริง 18 ส.ค. 69: RDDT 31.65B ÷ 192.40M = $164.50 = ราคาปัจจุบันเป๊ะ · GOOGL 4.21T ÷ 12.23B = $344 — ถ้าคิดจากคลาสจดทะเบียนจะได้ $216.6/$717 ซึ่งไม่ใช่ราคา) ⇒ มูลค่าต่อหุ้นให้หารด้วยหุ้นรวมทุกคลาส ไม่ใช่คลาสที่จดทะเบียน`);
  if (Number.isFinite(tableShares) && tableShares > 0) {
    const d = (stats.sharesOut.num - tableShares) / tableShares * 100;
    out.push(Math.abs(d) > SHARES_WARN_PCT
      ? `    ⚠ คงเหลือ ${d > 0 ? 'สูงกว่า' : 'ต่ำกว่า'}แถว Shares ใน [3] ${Math.abs(d).toFixed(1)}% (ถัวเฉลี่ยถ่วงน้ำหนักปรับลด TTM=${fmtCell(tableShares, 'm')}M) — ทิศทางเดาไม่ได้ (ออกหุ้นเพิ่ม→คงเหลือสูงกว่า · หุ้นกู้แปลงสภาพ→ปรับลดสูงกว่า เคส CAMT) ⇒ ห้ามสลับฐาน: EPS×หุ้นคงเหลือ / กำไร÷หุ้นคงเหลือ = ผิดทั้งคู่`
      : `    ✅ ต่างจากแถว Shares ใน [3] เพียง ${d.toFixed(1)}% (dilution ต่ำ) — ยังต้องใช้ค่าคงเหลือบรรทัดบนเป็นฐานต่อหุ้น`);
  }
  return out;
}

/** [2d] เบตา 5 ปีรายเดือนจาก 2 แหล่งที่ดึงอยู่แล้ว — ต่างกันเกิน 0.15 หรือมีแหล่งเดียว = ไม่พิมพ์ `beta=` (โค้ดคิวใช้เฉพาะค่าที่สองแหล่งตรงกัน) (บริสุทธิ์) */
function betaLine(yahoo, sa) {
  const ok = (x) => Number.isFinite(x) && x > 0, a = ok(yahoo), b = ok(sa);
  if (!a && !b) return null;
  const shown = `Yahoo ${a ? yahoo.toFixed(2) : '-'} · StockAnalysis ${b ? sa.toFixed(2) : '-'}`;
  return a && b && Math.abs(yahoo - sa) <= 0.15 ? `[2d] beta=${((yahoo + sa) / 2).toFixed(2)} (5 ปีรายเดือน · ${shown})` : `[2d] เบตายืนยันไม่ได้ (${shown})`;
}

// ปันผล: yield ของ vendor มัก reconcile ไม่ลงตัว — ★ ไม่แปลงหน่วยให้เงียบ ๆ พิมพ์ค่าที่ vendor ส่งมาตรง ๆ แล้วให้คนตัดสิน
function yieldLine(dps, price, yDivYieldRaw, saYield) {
  if (!(dps > 0) || !(price > 0)) return null;
  const recon = dps / price * 100;
  const seen = [];
  if (Number.isFinite(yDivYieldRaw)) seen.push(['Yahoo', yDivYieldRaw * 100]);
  if (Number.isFinite(saYield)) seen.push(['SA', saYield]);
  const bad = seen.filter(([, v]) => Math.abs(v - recon) > YIELD_WARN_PP);
  const shown = seen.map(([n, v]) => `${n}=${v.toFixed(2)}%`).join(' · ');
  const head = `    ปันผล reconcile: dps ${fmt(dps)} ÷ ราคา ${fmt(price)} = ${recon.toFixed(2)}%${shown ? ` (vendor: ${shown})` : ''}`;
  if (!seen.length) return `${head} — ใช้ค่านี้เป็น yield ในรายงาน`;
  return bad.length
    ? `${head} — ⚠ ${bad.map(([n]) => n).join('/')} ไม่ลงตัว (>${YIELD_WARN_PP}pp) มัก = คิดจากราคาเก่า/ปันผลคนละงวด ⇒ ยึดค่าที่ย้อนกลับได้ (dps÷ราคา) แล้วใช้ให้ตรงกันทุกจุด`
    : `${head} — ✅ ตรงกับ vendor`;
}

/** #7/#2 (GABLE — data-source-traps 6N, ระยะ 1 review): จำนวน FY ที่มี EPS(dil) จริง นับจาก**แถวเต็ม**ของ
 *  epsDiluted/epsdil (ไม่ใช่คอลัมน์ที่ตัดเหลือ nCol=6 ของตารางที่พิมพ์) — ตาราง [3] พิมพ์ได้สูงสุด TTM+5 ปี
 *  แต่บริษัทอาจมีงบ 8+ ปี ⇒ ต้องนับจากอาร์เรย์เต็มเสมอ ไม่งั้น `checkFyYears` จะเทียบกับเพดานพิมพ์ ไม่ใช่ความจริง
 *  TTM ไม่นับเป็น FY (ใช้ datekey ตัดออก — แนวเดียวกับ tableEpsTTM) · ไม่มีแถว EPS(dil) เลย → null (เทียบไม่ได้)
 */
/** ส่วนบริสุทธิ์ของ fyEpsCount — แยกออกมาให้ tools/median-multiples.js เรียกใช้ตัวเดียวกันได้ (open-item #32:
 *  เดิม median-multiples.js มีลอจิกนับ FY ของตัวเอง (นับทุกคอลัมน์ที่ datekey parse ได้ ไม่สนว่ามี EPS จริงไหม)
 *  ⇒ ขัดกับกติกานี้ (นับเฉพาะคอลัมน์ที่มี EPS(dil) จริง) ได้บนหุ้นตัวเดียวกัน — export ฟังก์ชันนี้แทนให้ทั้งสองที่
 *  เรียกกฎเดียวกันเป๊ะ ๆ ไม่ต้องคัดลอกลอจิก (และไม่มีทางดริฟท์กันอีก) */
function fyEpsCountFromArrays(dk, eps) {
  if (!dk || !eps) return null;
  let n = 0;
  for (let i = 0; i < eps.length; i++) {
    if (dk[i] === 'TTM') continue;
    if (Number.isFinite(asNum(eps[i]))) n++;
  }
  return n;
}
function fyEpsCount(fin) {
  if (!fin) return null;
  const dk = finRow(fin, ['datekey']);
  const eps = finRow(fin, ['epsDiluted', 'epsdil']);
  return fyEpsCountFromArrays(dk, eps);
}
function printFinancialTable(pages, finErr) {
  const [fin, bs, ratio] = pages;
  const master = fin || bs || ratio;
  const dk = finRow(master, ['datekey']) || [];
  const nCol = Math.min(dk.length, 6); // TTM + 5 ปีล่าสุดพอ — คุม output ไม่บวม
  if (!master || !nCol) {
    console.log(`[3] งบย้อนหลัง 5 ปี: ✗ ${finErr || 'ไม่มีข้อมูล'} — WebFetch หน้า financials ของ stockanalysis แทนเฉพาะที่จำเป็น`);
    return;
  }
  const fy = finRow(master, ['fiscalYear']) || [];
  const heads = dk.slice(0, nCol).map((d, i) => d === 'TTM' ? 'TTM' : 'FY' + (fy[i] != null ? fy[i] : String(d).slice(0, 4)));
  const rows = [];
  for (const [page, spec] of [[fin, FIN_ROWS], [bs, BS_ROWS], [ratio, RATIO_ROWS]]) {
    if (!page) continue; // degrade เงียบ: หน้าไหนล่มก็ข้ามแถวของหน้านั้น
    const d = finRow(page, ['datekey']) || [];
    const map = dk.slice(0, nCol).map((key) => d.indexOf(key)); // align คอลัมน์ข้ามหน้าด้วย datekey
    for (const [label, aliases, kind] of spec) {
      const vals = finRow(page, aliases);
      if (vals) rows.push([label, map.map((i) => (i >= 0 ? fmtCell(vals[i], kind) : '-'))]);
    }
  }
  if (!rows.length) {
    console.log(`[3] งบย้อนหลัง 5 ปี: ✗ โครง payload เปลี่ยน (ไม่เจอแถวที่รู้จัก) — WebFetch หน้า financials แทน`);
    return;
  }
  const srcNote = master.src && /^quote\/(?!bkk\/)/.test(master.src)
    ? ` — จาก ${master.src} (ตลาดแม่ — ตัวเลขเป็นสกุลท้องถิ่น ไม่ใช่ USD)` : '';
  console.log(`[3] งบย้อนหลัง (StockAnalysis /financials${srcNote}) — Revenue/NI/FCF/Shares/Cash/Debt หน่วยล้าน · margin/ROE = %:`);
  const all = [['', heads], ...rows];
  const labelW = Math.max(...all.map((r) => r[0].length));
  const colW = heads.map((_, c) => Math.max(...all.map((r) => String(r[1][c]).length)));
  for (const [label, cells] of all)
    console.log('    ' + label.padEnd(labelW) + cells.map((v, c) => String(v).padStart(colW[c] + 2)).join(''));
  // ★ นับจากแถวเต็ม ไม่ใช่คอลัมน์ที่พิมพ์ (nCol คุมไว้ที่ TTM+5) — tools/queue/prep.js parseFyYears อ่านบรรทัดนี้
  //   เป็นหลัก (regex `FY ที่มี EPS\(dil\) จริง:`) แล้วถอยไปนับคอลัมน์ที่พิมพ์เองเฉพาะตอนไม่มีบรรทัดนี้ (fallback)
  const fyCount = fyEpsCount(fin);
  if (fyCount != null) console.log(`    FY ที่มี EPS(dil) จริง: ${fyCount}`);
  if (rows.some(([label]) => label === SHARES_LABEL)) console.log(SHARES_NOTE);
  // ★ ตัวชี้สั้น ๆ ตรงจุดที่ worker อ่านจริง — เห็น 3 แถวนี้ติดกันแล้วหารเองคือกับดัก (คำอธิบายเต็มอยู่บรรทัด Δ EPS(quote↔ตาราง[3]))
  const tEps = tableEpsTTM(fin), tRec = epsReconcile(tEps);
  if (Number.isFinite(tRec.derived) && !tRec.show)
    console.log(`    ★ EPS(dil) TTM (${fmt(tEps.eps)}) ≠ NetIncome ÷ ${SHARES_LABEL} (${fmt(tRec.derived)}) ต่าง ${tRec.pct.toFixed(1)}% — ตัวตั้งของ EPS ปรับลดไม่ใช่แถว NetIncome (ตราสารแปลงสภาพ/if-converted) ⇒ ห้ามหารเอง ยึดแถว EPS(dil) · เหตุผลเต็มอยู่บรรทัด Δ EPS(quote↔ตาราง[3]) ข้างบน`);
  console.log('    ↑ ใช้ตารางนี้เขียน section งบ/แนวโน้ม/scenario ได้เลย — ห้าม WebFetch หน้า financials/balance-sheet/ratios/cash-flow ซ้ำ');
}

// ---------- แหล่งเสริม 3: /forecast/ = ปีงบของ EPS ประมาณการ (WS9(a) — กับดัก "fwd EPS คนละปีงบ") ----------
// vendor เรียก "forward EPS" เหมือนกันแต่คนละงวด: Yahoo forwardEps เป็นปีงบ **ถัดไปอีกปี** ได้
// ⇒ เอาไปหารราคาเป็น fwd P/E หรือใช้เป็นขา FV = ผิดงวดเงียบ ๆ (memory: data-source-traps)
// โครง payload — probe จริง 12 ก.ย. 2569 (https://stockanalysis.com/stocks/aapl/forecast/__data.json · 14,000 B · 3 nodes):
//   nodes[2].data[0].estimates
//     → .stats.annual.epsThis.this = EPS ประมาณการ "ปีงบปัจจุบัน" · .epsNext.this = "ปีงบถัดไป" (ฐาน adjusted)
//     → .table.annual.fiscalYear[] = ป้ายปีงบ · .lastDate = index ของปีงบสุดท้ายที่ **ปิดแล้ว**
//   AAPL: lastDate=4 ⇒ fiscalYear[4]='2025' ปิดแล้ว · [5]='2026' (epsThis 8.82876) · [6]='2027' (epsNext 9.57372)
//   ★ ช่อง eps/adjustedEps ของปีที่ยังไม่ถึงเป็นสตริง "[PRO]" (ต้องจ่ายเงินถึงเห็น) ⇒ ค่าประมาณการต้องอ่านจาก
//     stats เท่านั้น — ตารางให้ได้แค่ "ป้ายปีงบ" (ของฟรี) ซึ่งก็คือสิ่งที่เราต้องการจริง ๆ
const FWD_FY_TOL_PCT = 3;   // epsFwd ห่างจาก EPS ประมาณการของปีงบไหน ≤3% = ถือว่าเป็นงวดนั้น
// ★ 3% นี้เทียบกับ epsFwd ของ **Yahoo** เท่านั้น (fc.years มาจาก SA /forecast/ — คนละ vendor) ไม่ใช่เกณฑ์ทั่วไป
//   ระหว่าง vendor · เสมอกันสองปีงบ (ระยะห่าง d เท่ากันพอดี) เลือกปีที่เจอ**ก่อน**ในลำดับ fc.years (ใหม่→เก่า)
//   เพราะเงื่อนไขเลือกเป็น `d < best.d` (strict less-than) ไม่ใช่ `<=`
// ★ ช่วงเปลี่ยนผ่าน (transient): ตอน SA ปิดงบปีใหม่ (lastDate ของ /forecast/ เลื่อน) แต่ /financials/ (ตาราง [3])
//   ยังไม่มีคอลัมน์ปีนั้น (รอ SA sync ข้ามหน้า) ⇒ currentFY ที่ใช้ตัดสิน "ปีงบถัดไป" (มาจากตาราง [3] ผ่าน
//   closedFYFromTable) จะตามหลัง lastClosedFY ของ /forecast/ ไปชั่วคราวไม่กี่สัปดาห์ ⇒ warn "⚠ ไม่ใช่ปีงบถัดไป"
//   ยิงเท็จได้ในช่วงนั้น — บรรทัด head พิมพ์ทั้งสองปีงบ (FYนี้/FYถัดไป) เสมอ ให้ตรวจเองว่าเป็นช่วงเปลี่ยนผ่านไหม

function forecastFromPayload(j) {
  const found = findObj(j && j.nodes, ['estimates', 'targets']);
  if (!found) return null;
  const arr = found.arr;
  const deref = (i) => (typeof i === 'number' && i >= 0 && i < arr.length) ? arr[i] : undefined;
  const obj = (i) => { const v = deref(i); return (v && typeof v === 'object' && !Array.isArray(v)) ? v : null; };
  const est = obj(found.obj.estimates);
  const stats = est && obj(est.stats), table = est && obj(est.table);
  const sAnn = stats && obj(stats.annual), tAnn = table && obj(table.annual);
  if (!sAnn || !tAnn) return null;
  const fyList = deref(tAnn.fiscalYear), lastIdx = deref(tAnn.lastDate);
  if (!Array.isArray(fyList) || !Number.isFinite(lastIdx)) return null;
  const fyAt = (k) => { const v = deref(fyList[k]); return /^\d{4}$/.test(String(v)) ? String(v) : null; };
  const epsOf = (k) => { const o = obj(sAnn[k]); const v = o ? asNum(deref(o.this)) : null; return Number.isFinite(v) ? v : null; };
  // เรียง **ใหม่→เก่า** เหมือนคอลัมน์ datekey ของตาราง [3] ⇒ years[0] = ปีงบไกลสุดที่มีประมาณการ
  const years = [
    { fy: fyAt(lastIdx + 2), eps: epsOf('epsNext') },
    { fy: fyAt(lastIdx + 1), eps: epsOf('epsThis') },
  ].filter((r) => r.fy && Number.isFinite(r.eps));
  return years.length ? { years, lastClosedFY: fyAt(lastIdx) } : null;
}
async function fromForecast(symbol, th, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  for (const base of saBases(symbol, th)) {
    try {
      const r = await doFetch(`https://stockanalysis.com/${base}/forecast/__data.json`, { headers: H });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const fc = forecastFromPayload(await r.json());
      if (fc) return fc;
    } catch (e) { /* หน้าเสริม: ล่ม/โครงเปลี่ยน → ลอง base ถัดไป แล้วคืน null ห้ามล้มทั้ง script */ }
  }
  return null;
}
// ปีงบล่าสุดที่ "ปิดแล้ว" จากตาราง [3] = คอลัมน์แรกที่ไม่ใช่ TTM (คอลัมน์เรียงใหม่→เก่าอยู่แล้ว)
function closedFYFromTable(page) {
  const dk = finRow(page, ['datekey']) || [], fy = finRow(page, ['fiscalYear']) || [];
  for (let i = 0; i < dk.length; i++) {
    if (dk[i] == null || dk[i] === 'TTM') continue;
    const v = fy[i] != null ? String(fy[i]) : String(dk[i]).slice(0, 4);
    if (/^\d{4}$/.test(v)) return v;
  }
  return null;
}
// sa (ผลของ fromStockAnalysis) รับไว้ให้ครบสัญญาแต่ยังไม่ใช้ตัดสิน — fwdPE ของ SA เป็นตัวคูณที่นิยามจากราคา spot
// การถอด EPS กลับมาจากมัน (ราคา ÷ fwdPE) คือ "สมอตายวนกลับ" (CLAUDE.md §8 ชั้น 0.4e) ⇒ ห้ามใช้เป็นตัวเทียบงวด
function forecastLine(y, sa, fc, currentFY) {
  if (!fc || !Array.isArray(fc.years) || !fc.years.length) return null;
  // พิมพ์เก่า→ใหม่ให้อ่านเป็นไทม์ไลน์ (fc.years เก็บใหม่→เก่าตามแบบตาราง [3])
  const head = '[2c] forecast (SA /forecast/): ' + fc.years.slice().reverse().map((r) => `FY${r.fy}e EPS ${fmt(r.eps)}`).join(' · ');
  // ★ #35: asNum() คืน null เฉพาะตอน parse ไม่ได้/ไม่มีค่า (vendor ไม่ส่งมา) — ต่างจาก 0 ที่เป็นตัวเลขจริง
  // (forward estimate จริงเป็น 0 ได้) ⇒ ห้ามเช็ค `v === 0` เป็น "ไม่มีค่า" อีกต่อไป — ใช้ sentinel `v == null` เท่านั้น
  const v = asNum(y && y.epsFwd);
  if (v == null) return `${head} — ไม่มี epsFwd จาก Yahoo ให้เทียบงวด (ตรวจเองว่าตัวเลข forward ที่จะใช้เป็นปีงบไหน)`;
  let best = null;
  for (const r of fc.years) {
    const d = Math.abs(r.eps - v) / Math.abs(v);
    if (d <= FWD_FY_TOL_PCT / 100 && (!best || d < best.d)) best = { fy: r.fy, d };
  }
  if (!best)
    return `${head} — epsFwd ${fmt(v)} ไม่ตรง FY ไหน (≤${FWD_FY_TOL_PCT}%) — ตรวจงวดเองจาก /forecast/ ก่อนใช้เป็น fwd P/E หรือขา FV`;
  // ปีงบที่ปิดแล้ว: จากตาราง [3] ก่อน (แหล่งเดียวกับที่ worker อ่าน) · ไม่มีค่อยใช้ lastDate ของ vendor เอง
  const cur = /^\d{4}$/.test(String(currentFY == null ? '' : currentFY)) ? String(currentFY) : fc.lastClosedFY;
  const warn = (cur && best.fy !== String(+cur + 1))
    ? ` ⚠ ไม่ใช่ปีงบถัดไป (ปีงบที่ปิดแล้ว = FY${cur} ⇒ ถัดไป = FY${+cur + 1}) — vendor "forward" เป็น FY ถัดไปอีกปีได้ ตรวจงวดก่อนใช้ใน FV/fwd P/E`
    : '';
  return `${head} — epsFwd ${fmt(v)} ตรง FY${best.fy}e${warn}`;
}

/** ข้อมูลเครื่องอ่านของ sidecar (spec §6.4 · ส่วนบริสุทธิ์) — ตัวเลขเต็มหน่วย (ไม่หารล้าน) · margin/ROE = หน่วย %
 *  งบกำไรขาดทุน: คอลัมน์ TTM เท่านั้น (ไม่มี = null — ห้ามเอา FY มาแทน เหตุผลเดียวกับ tableEpsTTM) · งบดุล/อัตราส่วน: TTM หรือคอลัมน์ล่าสุด
 *  fy = คอลัมน์ FY ปิดงบล่าสุด · sharesOut = หุ้นคงเหลือ [2b] (ไม่ใช่ถัวเฉลี่ยปรับลด) · rating = SA info.analysts เมื่อเป็นข้อความ */
function snapshotJson({ y, s, stats, pages, yErr, sErr, statsErr, finErr }) {
  const [fin, bs, ratio] = pages || [];
  const keysOf = (page) => (page && finRow(page, ['datekey'])) || [];
  const ttmCol = (page) => { const i = keysOf(page).indexOf('TTM'); return i >= 0 ? i : null; };
  const latestCol = (page) => { const i = ttmCol(page); return i != null ? i : keysOf(page).length ? 0 : null; };
  const cell = (page, aliases, i) => { if (!page || i == null) return null; const row = finRow(page, aliases); return row ? asNum(row[i]) : null; };
  const pct1 = (v) => (v == null ? null : Math.round(v * 1000) / 10);
  const tI = ttmCol(fin), bI = latestCol(bs), rI = latestCol(ratio);
  const dk = keysOf(fin), fyI = dk.findIndex((k) => k != null && k !== 'TTM');
  const fyYear = fyI >= 0 ? ((finRow(fin, ['fiscalYear']) || [])[fyI] ?? String(dk[fyI]).slice(0, 4)) : null;
  const NI = ['netIncome', 'netinccmn', 'netinc'], EPS = ['epsDiluted', 'epsdil'];
  const so = stats && stats.sharesOut;
  return {
    ttm: {
      revenue: cell(fin, ['revenue'], tI), netIncome: cell(fin, NI, tI), epsDil: cell(fin, EPS, tI), fcf: cell(fin, ['fcf'], tI),
      sharesDil: cell(fin, ['sharesDiluted', 'sharesBasic'], tI),
      grossMargin: pct1(cell(fin, ['grossMargin'], tI)), opMargin: pct1(cell(fin, ['operatingMargin'], tI)), netMargin: pct1(cell(fin, ['profitMargin'], tI)),
      cash: cell(bs, ['totalcash', 'cashneq'], bI), debt: cell(bs, ['debt'], bI),
      debtToEquity: cell(ratio, ['debtequity'], rI), roe: pct1(cell(ratio, ['roe'], rI)),
    },
    fy: fyI >= 0 ? { period: `FY${fyYear}`, revenue: cell(fin, ['revenue'], fyI), netIncome: cell(fin, NI, fyI), eps: cell(fin, EPS, fyI) } : null,
    sharesOut: so == null ? null : typeof so === 'number' ? so : asNum(so.num),
    dps: s && s.info ? asNum(s.info.dps != null ? s.info.dps : s.info.dividend) : null,
    epsForward: y ? asNum(y.epsFwd) : null,
    rating: s && s.info && typeof s.info.analysts === 'string' ? s.info.analysts : null,
    // แหล่งที่ล้ม (ข้อความ หรือ null) — ห้ามกลืนเงียบ: ค่า null ข้างบนแยกไม่ออกว่า "ไม่มีข้อมูล" หรือ "ดึงไม่ได้" · sidecar ตัดสินต่อ
    errors: { yahoo: yErr || null, sa: sErr || null, stats: statsErr || null, fin: finErr || null },
  };
}

/**
 * 1 ADR = กี่หุ้นสามัญ — เจอจริง 29 ธ.ค. 69: SHEL ได้ 21.6x ทั้งที่ฐานเดียวกันคือ 10.8x
 * ต้องมีหลักฐานอิสระ 2 ทางที่ได้จำนวนเต็มเดียวกัน: EPS ต่อ ADR ÷ EPS ในตาราง · หุ้นในตาราง ÷ หุ้นเทียบเท่า ADR
 *   ratio = จำนวนเต็ม หรือ 1/จำนวนเต็ม (ADS เล็กกว่าหุ้นสามัญ: GMAB 10 ADS = 1 หุ้น → 0.1) · 1 = ไม่ต้องปรับ · null = สองทางชี้ว่าฐานต่างกันแต่สรุปไม่ได้
 */
function adrRatio({ quoteEps, tableEps, tableShares, sharesOut }) {
  const near = (x) => { const n = Math.round(x); return n >= 2 && Math.abs(x / n - 1) <= 0.1 ? n : null; };
  const e = quoteEps > 0 && tableEps > 0 ? quoteEps / tableEps : null;
  const s = tableShares > 0 && sharesOut > 0 ? tableShares / sharesOut : null;
  // ฝั่งกลับ: ยึดจำนวนหุ้นเป็นจำนวนเต็ม แล้วให้ EPS ยืนยันในกรอบ 10% (EPS 2 เจ้าปัด/แปลง FX ต่างกันได้)
  if (s > 0 && s <= 1 / 1.5 && e == null) return { ratio: 1, e, s, unchecked: `จำนวนหุ้นต่างกัน ${(1 / s).toFixed(1)} เท่า แต่ไม่มี EPS บวกให้เทียบ` };
  // e เล็กกว่า s หลายเท่า = งบคนละสกุลเงิน (PKX วอน) ไม่ใช่อัตรา ADS → ปล่อยให้ตัวตรวจสกุลเงินจัดการ
  if (s > 0 && s <= 1 / 1.5 && e <= 1 / 1.5 && e >= s / 3) {
    const n = near(1 / s);
    return { ratio: n && Math.abs(1 / e / n - 1) <= 0.1 ? 1 / n : null, e, s };
  }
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

// ตาราง SA ของ ADR บางตัวเป็นต่อหุ้นสามัญ ขณะที่ราคา/ปันผล/หุ้นคงเหลือเป็นต่อ ADR (DEO: EPS 0.78 → 3.12) — แปลงแถวต่อหุ้นให้เป็นต่อ ADR
// เติมค่าใหม่ท้าย arr แทนแก้ของเดิม: devalue ใช้ index เดียวร่วมกันหลายช่องได้
const PER_SHARE_ROWS = ['epsDiluted', 'epsdil', 'epsBasic', 'epsbasic', 'bvps', 'tangibleBookValuePerShare', 'tbvps'];
const SHARE_ROWS = ['sharesDiluted', 'sharesBasic'];
function toAdrBasis(page, ratio) {
  if (!page || !(ratio > 0) || ratio === 1) return page;
  const arr = page.arr.slice(), fd = { ...page.fd };
  const scale = (keys, factor) => keys.forEach((k) => {
    const list = typeof fd[k] === 'number' && fd[k] >= 0 ? arr[fd[k]] : null;
    if (!Array.isArray(list)) return;
    fd[k] = arr.push(list.map((i) => {
      const v = i >= 0 ? page.arr[i] : null, n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
      return Number.isFinite(n) ? arr.push(Math.round(n * factor * 1e6) / 1e6) - 1 : i;
    })) - 1;
  });
  scale(PER_SHARE_ROWS, ratio); scale(SHARE_ROWS, 1 / ratio);
  return { ...page, arr, fd };
}

// ---------- main ----------
async function main() {
  const args = process.argv.slice(2);
  const th = args.includes('--th');
  const symbol = (args.find((a) => !a.startsWith('--')) || '').toUpperCase();
  if (!symbol) { console.error('ใช้: node tools/fetch-fundamentals.js SYMBOL [--th] [--json]'); process.exit(1); }
  const ysym = toYahooSymbol(symbol, th ? 'THB' : 'USD');
  const closed = args.includes('--closed'), market = th ? 'TH' : 'US', now = Date.now();
  const session = closed ? latestClosed(market, now) : null;

  let y = null, yErr = null, s = null, sErr = null, stats = null, statsErr = null;
  let fc = null;   // [2c] /forecast/ — หน้าเสริม ล่มแล้วข้ามได้
  let yahooClose = null;
  const finPages = [null, null, null]; let finErr = null;
  await Promise.all([
    ...(closed ? [closingQuote(market, ysym, (interval) => fetchChart(ysym, 0, interval), isIntradayQuote, now)
      .then((q) => { yahooClose = q; }).catch((e) => console.error(`⚠ Yahoo closing price: ${e.message}`))] : []),
    fromYahoo(ysym).then((v) => { y = v; }).catch((e) => { yErr = e.message; }),
    fromStockAnalysis(symbol, th).then((v) => { s = v; }).catch((e) => { sErr = e.message; }),
    fromStatistics(symbol, th).then((v) => { stats = v; }).catch((e) => { statsErr = e.message; }),
    fromForecast(symbol, th).then((v) => { fc = v; }).catch(() => { /* หน้าเสริม — เงียบ */ }),
    ...FIN_SUBS.map((sub, i) =>
      fetchFinPage(symbol, th, sub).then((v) => { finPages[i] = v; }).catch((e) => { finErr = finErr || e.message; })),
  ]);
  if (closed && yahooClose) y = { ...y, price: yahooClose.price };
  else if (closed && y) y.price = null;
  if (closed && s) s.quote = { ...s.quote, p: stockAnalysisClose(s.quote, market, session), u: `ปิด ${session}` };
  const adr = !th && s && stats && finPages[0] && stats.sharesOut
    ? adrRatio({ quoteEps: asNum(s.info.eps), tableEps: tableEpsTTM(finPages[0]).eps, tableShares: tableEpsTTM(finPages[0]).shares, sharesOut: asNum(stats.sharesOut.num ?? stats.sharesOut) })
    : { ratio: 1 };
  if (adr.ratio && adr.ratio !== 1) finPages.forEach((p, i) => { finPages[i] = toAdrBasis(p, adr.ratio); });
  if (args.includes('--json')) {   // sidecar ของ prep (Plan 2b · spec §6.4) — JSON บรรทัดเดียว ไม่พิมพ์ตาราง/บรรทัดเทียบ
    const snap = snapshotJson({ y, s, stats, pages: finPages, yErr, sErr, statsErr, finErr });
    for (const [k, e] of Object.entries(snap.errors)) if (e) console.error(`✗ ${k}: ${e}`);   // stderr — stdout คง JSON ล้วน
    console.log(JSON.stringify(snap));
    return;
  }

  console.log(`=== FUNDAMENTALS ${symbol} (${th ? 'TH' : 'US'}) — 2 แหล่งอิสระสำหรับ cross-verify (SKILL STEP 2) ===`);
  if (closed) console.log(`ราคาอ้างอิง: ราคาปิด ${session}`);
  if (y) {
    console.log(`[1] Yahoo quoteSummary (${ysym}):`);
    console.log(`    price=${fmt(y.price)} epsTTM=${fmt(y.epsTTM)} epsFwd=${fmt(y.epsFwd)} PE=${fmt(y.pe, 1)} fwdPE=${fmt(y.fwdPE, 1)}` +
      ` divYield=${pct(y.divYield)} target=${fmt(y.target)}${Number.isFinite(y.analysts) ? ` (n=${y.analysts})` : ''}` +
      ` 52wk=${fmt(y.lo52)}–${fmt(y.hi52)} ROE=${pct(y.roe)}`);
    if (mixedCurrency(y)) console.log(mixedCurrency(y));
  } else console.log(`[1] Yahoo quoteSummary (${ysym}): ✗ ${yErr} — ใช้ WebFetch targeted แทนแหล่งนี้`);
  if (s) {
    const i = s.info, q = s.quote;
    console.log(`[2] StockAnalysis (${s.src}):`);
    console.log(`    price=${fmt(q.p)}${q.u ? ` (ณ ${q.u})` : ''} epsTTM=${fmt(i.eps)} PE=${fmt(i.peRatio, 1)} fwdPE=${fmt(i.forwardPE, 1)}` +
      ` div=${fmt(i.dps != null ? i.dps : i.dividend)}${i.dividendYield != null ? ` (yield=${fmt(i.dividendYield)})` : ''}` +
      ` target=${fmt(i.target)}${i.analysts != null ? ` (${i.analysts})` : ''} 52wk=${fmt(q.l52)}–${fmt(q.h52)}` +
      `${i.earningsDate ? ` earnings=${i.earningsDate}` : ''}`);
  } else console.log(`[2] StockAnalysis: ✗ ${sErr} — ใช้ WebFetch targeted แทนแหล่งนี้`);
  if (s && s.src.startsWith('quote/otc/'))
    console.log('    ⚠ OTC listing (ADR/F-share) — งบข้างล่างอาจเป็นสกุลท้องถิ่นของตลาดแม่ (เช่น JPY) ขณะที่ราคา/epsTTM บรรทัดบนเป็น USD ต่อหน่วย OTC — ห้ามเอา EPS จากงบไปหารราคา USD ตรง ๆ ต้องเช็ค ADR ratio + FX ก่อน');

  const sPrice = s && asNum(s.quote.p), sEps = s && asNum(s.info.eps);

  // ปันผล: reconcile จาก dps ของ SA (ราคาใช้ของ SA ก่อน — มาจากงบชุดเดียวกัน) แล้วเทียบ yield ที่ vendor แสดง
  if (s) {
    const dl = yieldLine(asNum(s.info.dps != null ? s.info.dps : s.info.dividend), sPrice || (y && y.price),
      y ? y.divYield : null, asNum(s.info.dividendYield));
    if (dl) console.log(dl);
  }

  // [2b] หุ้นคงเหลือ — ต้องมาก่อนบรรทัด Δ เพื่อให้ controller เห็นฐานที่ถูกก่อนตัดสินใจ
  const table = tableEpsTTM(finPages[0]);
  // ★ ต้องคำนวณ capLine ก่อนพิมพ์บรรทัด Market Cap ของ statsLines — ไม่งั้นสองบรรทัดสั่งขัดกันเอง (ข้อ 3)
  const capMsg = capLine(stats, sPrice || (y && y.price), s && s.info);
  for (const line of statsLines(stats, statsErr, table.shares, !!capMsg)) console.log(line);
  const bl = betaLine(y && y.beta, stats && stats.beta && stats.beta.num);
  if (bl) console.log(bl);
  // กับดักเชิงกล (WS9(a)) — entity mismatch (6O) + SA market cap ล้าหลัง quote ของตัวเอง — WARN เท่านั้น ไม่เปลี่ยน exit code
  for (const l of [entityMismatchLine(table, stats), capMsg]) if (l) console.log(l);
  // [2c] epsFwd ของ Yahoo อยู่ปีงบไหน — currentFY = ปีงบที่ปิดแล้วจากตาราง [3] (แหล่งเดียวกับที่ worker อ่าน)
  const fcLine = forecastLine(y, s, fc, closedFYFromTable(finPages[0]));
  if (fcLine) console.log(fcLine);
  // ดึงไม่ได้/โครงเปลี่ยน = เงียบไม่ได้ (บทเรียนเดียวกับ [2b]) — บอกว่า "ยังไม่รู้งวด" เฉพาะตอนมี epsFwd ให้ใช้จริง
  else if (y && Number.isFinite(y.epsFwd))
    console.log(`[2c] forecast (SA /forecast/): ✗ ดึงหน้า /forecast/ ไม่ได้ (หรือโครง payload เปลี่ยน) — epsFwd ${fmt(y.epsFwd)} ยังไม่รู้ว่าเป็นปีงบไหน (vendor "forward" เป็น FY ถัดไปอีกปีได้) ⇒ ตรวจงวดเองก่อนใช้เป็น fwd P/E หรือขา FV`);

  if (y && s && Number.isFinite(y.price) && sPrice) {
    const dP = Math.abs(y.price - sPrice) / sPrice * 100;
    const dE = (Number.isFinite(y.epsTTM) && sEps)
      ? Math.abs(y.epsTTM - sEps) / Math.abs(sEps) * 100 : null;
    console.log(`Δ ราคา=${dP.toFixed(2)}%${dE != null ? ` · Δ EPS(TTM)=${dE.toFixed(1)}%` : ' · Δ EPS(TTM)=เทียบไม่ได้'}` +
      ` — เกณฑ์: ราคา ≤2% · EPS ตรงกัน/±2% → ผ่าน · ขัดกัน = หยุดตาม SKILL (อย่าเดา)`);
  } else {
    console.log('⚠ ได้แหล่งเดียว — ต้องยืนยันแหล่งอิสระที่ 2 ก่อนเขียนตัวเลข (WebFetch targeted)');
  }

  // ทางที่ 3 — เทียบ quote กับตาราง [3] เสมอ แม้ Δ ข้างบนจะ 0% (เคส AMATA: quote ตรงกันทั้งคู่แต่ผิดทั้งคู่)
  // อ้าง SA ก่อน: quote กับตารางมาจาก vendor เจ้าเดียวกัน — ไม่ตรงกันเอง = สัญญาณ "นิยามต่าง" ที่สะอาดที่สุด
  const cmpEps = Number.isFinite(sEps) ? sEps : (y ? y.epsTTM : null);
  console.log(epsTableLine(cmpEps, Number.isFinite(sEps) ? 'SA' : 'Yahoo', table));

  if (adr.ratio && adr.ratio !== 1) console.log(`    ★ ADR: 1 ADR = ${+adr.ratio.toFixed(4)} หุ้นสามัญ — EPS/BVPS/จำนวนหุ้นในตาราง [3] แปลงเป็นต่อ ADR แล้ว`);
  if (adr.ratio === null) console.log('    ⚠ ตาราง [3] กับราคาอาจเป็นคนละหน่วยหุ้น และหาอัตรา ADR ไม่ได้ — ห้ามใช้ EPS/BVPS จากตาราง');
  printFinancialTable(finPages, finErr);
}

module.exports = { saBases, currencyOf, fromStockAnalysis, fromStatistics, mixedCurrency, betaLine,
  stockAnalysisClose,
  statsFromPayload, statNum, tableEpsTTM, epsTableLine, epsReconcile, epsBasisNote, statsLines, yieldLine,
  // cookie/crumb ของ Yahoo — tools/earnings-calendar.js ใช้ต่อ (ขอครั้งเดียวต่อรอบ)
  yahooSession, adrRatio, fetchAdrRatio, toAdrBasis,
  // ตัวดึงงบรายปี — ใช้ร่วมกับ tools/median-multiples.js (ตัวคูณมัธยฐานย้อนหลัง · CLAUDE.md §8 ชั้น 0.4b)
  fetchFinPage, finRow,
  // จำนวน FY ที่มี EPS(dil) จริง — เจ้าของเดียวของกติกานับ (open-item #7/#32): fyEpsCount ใช้กับ printFinancialTable
  // เอง · fyEpsCountFromArrays ให้ tools/median-multiples.js เรียกตรงบนอาร์เรย์ dk/eps ที่ตัวเองดึงมาแล้ว (กัน DI ของเทสพัง)
  fyEpsCount, fyEpsCountFromArrays,
  // ตัวพิมพ์ตาราง [3] — export ให้ test/prep-stock-test.js ยืนยันว่า SHARES_NOTE ถูกพิมพ์จริงเมื่อมีแถว shares (Task 24 · open-item #10)
  printFinancialTable,
  SHARES_LABEL, SHARES_NOTE, EPS_TABLE_PASS_PCT, EPS_TABLE_ABS_TOL, SHARES_WARN_PCT, YIELD_WARN_PP,
  // WS9(a) — กับดัก vendor เชิงกล: entity mismatch (6O) + SA market cap ล้าหลัง quote ของตัวเอง (Task 21)
  amount, entityMismatchLine, capLine, ENTITY_MISMATCH_PCT, CAP_WARN_PCT,
  // WS9(a) — ปีงบของ epsFwd จากหน้า /forecast/ (Task 22)
  fromForecast, forecastFromPayload, forecastLine, closedFYFromTable, FWD_FY_TOL_PCT,
  // sidecar ของ prep (Plan 2b · spec §6.4) — ส่วนบริสุทธิ์ของ --json
  snapshotJson,
};
// ★ ต้อง guard — test:prep require ไฟล์นี้เพื่อเทียบ format กับ prep-stock (offline) ถ้าไม่ guard จะยิงเน็ตจริง
if (require.main === module) main().catch((e) => { console.error('✗', e.message); process.exit(1); });
