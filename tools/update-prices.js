#!/usr/bin/env node
'use strict';
/**
 * update-prices.js — cron refresh: ดึงราคาล่าสุด (Yahoo chart 1y/1mo) มาอัปเดตรายงานทุกตัว
 *
 * อัปเดตเฉพาะ "ตัวเลขโครงสร้าง" ที่ gate คุม (ราคา header + วันที่ราคา + กราฟ ~1 ปี + ป้าย % รอบปี
 * + gauge.cur + MOS + เครื่องคิดเลข + stock-meta) — **ไม่แตะ prose วิเคราะห์ / EPS / Fair Value**
 *
 * Freeze + flag (ไม่แตะไฟล์ เขียนลง price-flags.json รอ re-analysis) เมื่อ:
 *   ราคาต่างจากในรายงาน >15% · MOS พลิกเครื่องหมายเกิน dead-band ±5 จุด ·
 *   ต่าง >25% / currency ไม่ตรง (สงสัย split/ticker) · fetch/patch ไม่สำเร็จ
 *   + `bad-chart`: ซีรีส์กราฟจาก Yahoo **ผสมสองฐาน** — split ที่ Yahoo ยังไม่ปรับย้อนหลังให้ครบ
 *   (detectMixedBasis: มี bar ในหน้าต่าง 52 สัปดาห์หลุดกรอบ fiftyTwoWeekLow/High เกิน 10%)
 *   เคสจริง MNST 12 ส.ค. 2569 split 2:1: ก.ย.–ธ.ค. 25 ยังไม่ปรับ ปนกับ ม.ค. 26 ที่ปรับแล้ว ⇒ กราฟมี
 *   หน้าผา −50% ปลอม + ป้าย % รอบปี **พลิกเครื่องหมาย** (▼ −32.4% ทั้งที่จริง ▲ +35.3%) · drift ราคา ~0
 *   ⇒ ไม่มีเกณฑ์ freeze ข้ออื่นจับได้ และ gate ก็จับไม่ได้ (E36 เทียบป้ายกับปลายกราฟ = ผิดพร้อมกันทั้งคู่)
 *   ตัวที่ติด flag นี้ **ไม่ถูก patch** เพื่อกันเขียนทับกราฟที่คนแก้ถูกไว้แล้ว · flag หายเองเมื่อ Yahoo
 *   ปรับ adjclose ครบ (รอบถัดไป detectMixedBasis ผ่าน) — ไม่ต้องถอนมือ · `--force` ยังประทับ
 *   ราคา/วันที่ได้แต่คงกราฟเดิมในไฟล์ (price-only) เพราะ SKILL STEP 1 สั่ง --force ทุกรอบ re-analysis
 *   (MOS พลิกใน ±5 จุด = แกว่งรอบ FV → patch ผ่าน · ราคาหลุดขอบ gauge → ขยายขอบเอง ไม่ freeze)
 *   + `not-on-exchange`: quote ค้างหลัง cohort เดียวกัน ≥3 session (detectStaleQuotes)
 *   **และ** TradingView ยืนยันว่าไม่พบ ticker บนกระดานใด (confirmDead) — สองชั้นเพราะ
 *   regularMarketTime ค้างที่ "วันซื้อขายล่าสุด" ไม่ใช่ "session ล่าสุด" ⇒ หุ้นสภาพคล่องต่ำ
 *   หน้าตาเหมือนหุ้นตาย (วัดจริง: flag จาก timestamp เพียว ๆ = FP 99/248 วัน)
 *   ตัวที่ติด flag นี้อยู่แล้ว **หยุด patch** — ราคาเป็น no-op จริง แต่หน้าต่างกราฟ 1 ปีเลื่อน
 *   ทุกครั้งที่ข้ามเดือน ⇒ ป้าย % รอบปี/สี/chart.data จะถูกเขียนใหม่ทั้งที่หุ้นไม่ได้เทรด
 *
 * ข้าม (ไม่แตะไฟล์ ไม่เขียน flag) เมื่อ **ตลาดของตัวนั้นยังเปิดอยู่** — ราคาที่ได้เป็น intraday
 *   ไม่ใช่ราคาปิด (isIntradayQuote) · cron ตั้งเวลาให้ได้ราคาปิดอยู่แล้ว แต่ workflow_dispatch/รันมือ
 *   ตอนเย็นไทย = กลาง session US ⇒ เดิมจะ patch ราคากลางวันลงรายงานทั้งกระดาน (เคสจริง 11 ส.ค. 2569:
 *   ยิงทดสอบ 13:38 ET → patch 899 ตัว + freeze 6 ตัวจากราคา intraday) · ข้าม --allow-intraday/--force/--alive
 *
 * ใบ v3 (reports/*.json · Plan 3 P5 · spec §7): เขียน market.* อย่างเดียว (planV3 → applyV3 → IO.writeMarket — gate ก่อนเขียนใต้ lock เดียว)
 *   ค่าที่ derive จากราคาทั้งหมด compute ตอน build · freeze เกณฑ์เดียวกับ v2 · ไม่มี session ใหม่ = ไม่เขียน · --force ไม่ข้าม E50/E51
 *
 * ใช้:  node tools/update-prices.js [--write] [--force] [--allow-intraday] [SYMBOL ...]
 *   ไม่มี --write = dry-run · หลัง --write: npm run build → node tools/preserve-dates.js
 *   → npm run build → npm run verify (คงวันที่ "วิเคราะห์" เดิม — ราคา refresh ไม่ใช่ re-analysis)
 *   --force = ข้าม freeze drift/mos-flip/gauge/suspect (ใช้ตอน re-analysis UPDATE mode ที่ agent
 *   ยืนยัน cross-source แล้ว) — บังคับระบุ SYMBOL ชัด ๆ ห้ามใช้กับ full run · currency/bad-price/bad-report-price ยัง freeze
 *   --alive = ยืนยันด้วยมือว่า "ยังอยู่บนกระดานจริง" → ปลด `not-on-exchange` แล้ว patch ต่อ (เคส mapping
 *   เพี้ยนใน SKILL STEP 0 ที่ห้ามลบรายงาน) · **แยกจาก --force โดยตั้งใจ**: SKILL สั่ง `--force` เป็นคำสั่ง
 *   ประจำของ re-analysis ทุกครั้ง (STEP 1/5B/5C) ถ้าผูกกับ --force หุ้นตายจะถูก patch + ปลด flag เงียบ ๆ
 *   ทุกครั้งที่มีคนสั่ง "วิเคราะห์ X" = เปิดจุดบอด EA/BPP คืนทางประตูหลัง · ปลด flag เฉพาะตัวที่รอบนี้
 *   ไม่ได้ล้มแบบ plumbing (fetch/patch/meta) — ไม่งั้น net error ตอน --alive จะลดระดับ triage เงียบ ๆ
 *   --allow-intraday = ยอมรับราคา intraday (ตลาดยังเปิด) · --force/--alive ข้าม guard นี้ให้เองอยู่แล้ว
 *   เพราะ SKILL สั่ง `--force` ทุกรอบ re-analysis และเจ้าของรีโปทำงานตอนเย็นไทย = กลาง session US
 *   --strict-gate (Plan 4b · สาย v3 เท่านั้น · default ปิด — cron/--write --force มือเหมือนเดิม) = --force ยังข้าม decide()/intraday/freeze
 *   แต่ checkDoc ตก = **ไม่เขียน** (ทั้ง gate ของ planV3 และ gate ใต้ lock ของ IO.writeMarket) → บรรทัด `⚠ <SYM>: gate ตก (<codes>) · --strict-gate ไม่เขียน`
 *   + flag patch-rejected · E50/E51 เหมือนเดิม · preflight ของคิวส่ง `--force --strict-gate` (ไม่มีไฟล์ v3 ที่ gate ตกค้างให้ ship --prepatch)
 */
const fs = require('fs');
const path = require('path');
// ยืนยัน "ticker ตายจริงไหม" ด้วยแหล่งอิสระ — ใช้ helper ร่วมกับ canary รายสัปดาห์ (ไม่มี require วน:
// dead-ticker-canary ไม่ได้ require ไฟล์นี้ · main() ของมันรันเฉพาะเมื่อถูกเรียกเป็น entry point)
const { tvCandidates, scan: scanTickers, scan52w, classify: classifyTickers, loadTickerCache, loadIsinCache, renameResolved, resolveSuccessors, deadFlag } = require('./dead-ticker-canary.js');
const { confirmTrading } = require('./still-trading.js');
const { DEAD_REASONS, NOT_ON_EXCHANGE } = require('./flag-reasons.js');
const { entryFor } = require('./symbol-map.js');
const RM = require('./report-meta.js');   // เจ้าของเดียวของ regex stock-meta/report-data/.px
const { withLock, writeJsonAtomic } = require('./lockfile.js');   // WS4: price-flags.json มีหลาย writer

const REPORTS = path.join(__dirname, '..', 'reports');
const FLAGS = path.join(__dirname, '..', 'price-flags.json');

// ชื่อเดือน + ตัวหา "วันที่ราคา" มาจาก tools/price-date.js ที่เดียว (ใช้ร่วมกับ gate — อย่าทำสำเนา)
// ค่าที่ derive จากราคา (P/E · % ของราคาเป้า) — กติกาเดียวกับที่ gate ใช้ตรวจ E41/E42/W15 (ห้ามทำสำเนาความรู้)
// fmtMos + MOS_BIG_RE = รูป/ที่อยู่ของ .big — เจ้าของเดียวอยู่ที่ derived-values.js เพราะ W06 และ patchDerived#11 ใช้ตัวเดียวกัน
// ★ MOS_BIG_RE ต้องอ่านผ่าน DV.MOS_BIG_RE ณ จุดใช้ (ห้าม destructure) — test/v2-path-test.js สตับ export
//   นี้ให้ throw/ไม่ match เพื่อพิสูจน์ว่าทาง v2 ไม่เรียกมัน (patchReport คืนค่าก่อนถึงจุดใช้อยู่แล้ว แต่ destructure
//   ตอนโหลดจะจับค่าเดิมไว้ตายตัว ทำให้การแทนภายหลังไม่มีผล — ดู task-12-brief.md "ข้อควรระวัง")
const DV = require('./derived-values.js');
const { patchDerived, fmtMos } = DV;
const { findPriceDate, findRestatedDate, parenDateAfter, allDiscDates, renderThaiDate, THAI_MONTHS } = require('./price-date.js');
const RV = require('./report-values.js');   // ระยะ 2: format/derive มาตรฐานอยู่ที่นี่ (เจ้าของเดียว) — cron ใช้ร่วมกับ build/gate
const { mosBand, fmtPrice, annualChg, styledRD } = RV;
const { keepMap } = require('./keep-map.js');   // ระยะ 2 ส่วน D: วาง token {{rd:…}} กลับหลัง pass derived บน view ที่ render
const { footerDate } = require('./queue/footer-date.js');   // ระยะ 2 ส่วน F: "ใบใหม่" (E44) ตัดสินจาก footer "ข้อมูล ณ" ของไฟล์
const RS = require('./report-source.js');   // ใบ v2 + v3 (Plan 2b) — reportExists/คำสั่งที่ระบุ symbol ต้องเห็นใบ .json
const MK = require('./v3/market.js');   // Plan 3 (R3): ตัวสร้าง market ของใบ v3 + priceOnlyChart (ทาง v2 เรียกตัวเดียวกัน)
const IO = require('./v3/io.js');       // Plan 3 (R1): ผู้เขียนใบ v3 ของ cron = IO.writeMarket (lock เดียว · gate ก่อนเขียน)
const PSessions = require('./price-sessions.js');
const { barMonth } = PSessions;
const CronData = require('./price-cron-data.js');
const SEEDS_FILE = path.join(__dirname, 'seeds.json');   // compute ของใบ v3 ใช้ seed สีแบรนด์ (themeOf) — อ่านครั้งเดียวต่อรอบ
const MAX_PTS = 13;          // กราฟรายเดือน ~1 ปี (E37)
const DRIFT_FREEZE = 0.15;   // ราคาใหม่ต่างจากในรายงาน > 15% → freeze (prose จะผิดความหมาย · เดิม 10% — ขยับขึ้นลดภาระ re-analysis)
const SUSPECT_FREEZE = 0.25; // ต่าง > 25% → สงสัย split/ticker เปลี่ยน/ข้อมูลเพี้ยน
const MOS_FLIP_DEADBAND_PP = 5; // MOS พลิกเครื่องหมายแต่ทั้งเก่า-ใหม่อยู่ใน ±5 จุด = แกว่งรอบ FV → patch ผ่าน ไม่ freeze
                                // (3 → 5 ระยะ 1 ข้อ D: flip ในย่านนี้ไม่มีข้อมูลใหม่ · ช่องสรุป "ส่วนต่างจากราคา" cron เขียนเองทั้งช่อง จึงไม่มี prose ให้ขัด)
const GAUGE_PAD = 0.05;      // ราคาหลุดขอบ gauge → ขยายขอบเป็น ราคา±5% (ขอบเป็น display scaffolding — engine วาดจาก report-data.gauge)
const FETCH_DELAY_MS = 450;  // throttle Yahoo (~2 req/s)
const ABORT_CONSEC_FAILS = 11; // fetch พังติดกันครบ N ตัว = ต้นทางล่ม/โดนบล็อก ไม่ใช่ ticker รายตัวมีปัญหา → ยกเลิกทั้งรอบ
                               // นับ "ติดกัน" ไม่ใช่ยอดรวม: ยิงผ่าน 1 ตัว = ต้นทางยังดี → รีเซ็ตตัวนับ ⇒ หุ้นที่ล้มประปราย
                               // ทั้งรีโป (ticker เปลี่ยนชื่อ/ประวัติหาย) ไม่มีวันสะสมจนยกเลิกรอบ
                               // 11 = ค่าต่ำสุดที่ไม่ไวกว่ายามเดิม ("พังเกิน 10 ใน 20 ตัวแรก" ⇒ ต้องพัง ≥11 ถึงยกเลิก)
                               // แต่ยามเดิมเช็คครั้งเดียวที่ตัวที่ 21 ⇒ ต้นทางล่มหลังตัวที่ ~200 ไม่มีอะไรจับเลย
                               // retry backoff กินงบ job 45 นาทีจนหมดแล้วตายโดยไม่ commit อะไรสักตัว
const STALE_QUOTE_SESSIONS = 3; // ตลาดเดินหน้าไป ≥3 session แล้ว quote ตัวนี้ยังค้าง → flag stale-quote
                                // (3 = ทนสุดสัปดาห์ + วันหยุดยาว/ไม่มีเทรด 1 วันได้ แต่จับ EA ได้ในวันที่ 4 หลังปิดดีล)
const STALE_MIN_COHORT = 5;     // cohort เล็กกว่านี้ = คาลิเบรตไม่ได้ (รัน --only ไม่กี่ตัว) → ไม่ flag
const UP = { bg: 'var(--green-soft)', col: '#137333' };
const DOWN = { bg: 'var(--red-soft)', col: '#c5221f' };

// ---------- utils ----------
const round = (v, d) => { const k = Math.pow(10, d); return Math.round(v * k) / k; };
const { niceBounds, num4 } = require('./v3/scale.js');   // ย้ายไป tools/v3/scale.js (v3 compute ใช้ร่วม)
// mosBand/fmtPrice — ย้ายไป tools/report-values.js (เจ้าของเดียว, ระยะ 2) แล้ว import กลับด้านบน

// format ตัวเลขตามสไตล์เดิม (นับตำแหน่งทศนิยมจากข้อความเก่า)
function fmtLike(p, oldText) {
  const m = String(oldText).replace(/,/g, '').match(/\.(\d+)/);
  const d = m ? m[1].length : 0;
  const s = round(p, d).toFixed(d);
  const [i, dec] = s.split('.');
  return (Math.abs(p) >= 1000 ? Number(i).toLocaleString('en-US') : i) + (dec ? '.' + dec : '');
}

// styledRD — ย้ายไป tools/report-values.js (เจ้าของเดียว, ระยะ 2 ส่วน B) แล้ว import กลับด้านบน
// (export ของไฟล์นี้ยังชื่อ styledRD เหมือนเดิม — tools/fetch-facts.js import จากที่นี่อยู่ ห้ามลบ)

// ticker ที่ Yahoo ใช้คนละชื่อกับชื่อไฟล์รายงาน (บริษัทปรับโครงสร้าง/เปลี่ยนชื่อ) — override ที่ tools/symbol-map.json
const toYahooSymbol = (symbol, currency) => {
  const m = entryFor(symbol);
  if (m.yahoo) return m.yahoo;
  return currency === 'THB' ? `${symbol}.BK` : symbol;
};

// ---------- Yahoo fetch ----------
const REQ_TIMEOUT_MS = 20000; // undici default ~300 วิ — ยิงเดียวค้างกินงบ job (45 นาที); ตัดเองที่ 20 วิ (ค่าเดียวกับ dead-ticker-canary)
// Yahoo รายเดือนมักทิ้งเดือนที่เข้าตลาด (หุ้นเข้าใหม่: แท่งแรก = สิ้นเดือนถัดไป) ⇒ ป้าย "ตั้งแต่ IPO" นับผิดฐานจนกลับเครื่องหมายได้
// (SPCX +37.9% ทั้งที่จากวันแรก −7.1%) → จุดแรกของกราฟ = ราคาปิดวันซื้อขายแรก
const LISTING_MAX_SEC = 400 * 86400;   // เกินนี้ กราฟ 13 จุดไม่ถึงวันเข้าตลาดแล้ว
const DAY_SEC = 86400;

/** bars รายเดือน + แท่งวันแรก → bars ที่เริ่มจากวันซื้อขายแรก | null = ไม่แตะ (บริสุทธิ์)
 *  ไม่แตะเมื่อ: ประวัติเริ่มก่อน firstTradeDate (ticker เปลี่ยนชื่อ) · แท่งวันแรกห่าง firstTradeDate (Yahoo ไม่มีวันแรกจริง) · ยังไม่มีเดือนถัดไป */
function withListingBar(bars, first, firstTradeDate, gmtoffset) {
  if (!first || !bars.length || Math.abs(first.ts - firstTradeDate) > 20 * DAY_SEC) return null;
  if (bars[0].ts < firstTradeDate - 31 * DAY_SEC) return null;
  const key = (ts) => barMonth(ts, gmtoffset).toISOString().slice(0, 7);
  const later = bars.filter((b) => key(b.ts) > key(first.ts));
  return later.length ? [first, ...later] : null;
}

async function firstDayBar(ysym, firstTradeDate) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym)}?period1=${firstTradeDate - DAY_SEC}&period2=${firstTradeDate + 21 * DAY_SEC}&interval=1d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json()).chart.result[0];
  return firstRealBar(r.timestamp, r.indicators.quote[0]);
}

/** วันแรกที่ซื้อขายกันจริง: ข้ามวันที่ปริมาณไม่ถึง 1% ของวันที่มากสุดในช่วงแรก
 *  (หุ้นแยกกิจการซื้อขายล่วงหน้าบางมาก: HONA วันแรก 400 หุ้นที่ $200 ทั้งที่วันถัดไป $270 และวันที่ซื้อขายจริง $221) */
function firstRealBar(ts, { close, volume = [] }) {
  const need = Math.max(0, ...volume.filter(Number.isFinite)) * 0.01;
  const i = close.findIndex((c, k) => Number.isFinite(c) && (volume[k] || 0) >= need);
  return i < 0 ? null : { ts: ts[i], close: close[i] };
}

async function fetchChart(ysym, attempt = 0, interval = '1mo') {
  // รายเดือนขอ 2 ปีแล้วตัดเหลือ 13 จุด — range=1y เริ่มที่ราคาปิดเดือนเต็มแรก ป้าย "รอบปี" จึงครอบแค่ 10–11 เดือน (ASML −5.5% ทั้งที่จริงราว +26%)
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym)}?range=${interval === '1mo' ? '2y' : '1y'}&interval=${interval}`;
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }, signal: AbortSignal.timeout(REQ_TIMEOUT_MS) });
  } catch (e) {
    if (attempt < 3) { await sleep(2000 * Math.pow(3, attempt)); return fetchChart(ysym, attempt + 1, interval); }
    throw new Error(`network: ${e.message}`);
  }
  if (res.status === 429 || res.status >= 500) {
    if (attempt < 3) { await sleep(2000 * Math.pow(3, attempt)); return fetchChart(ysym, attempt + 1, interval); }
    throw new Error(`HTTP ${res.status}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !r.meta) throw new Error(j && j.chart && j.chart.error ? j.chart.error.description : 'ไม่มีข้อมูล');
  const meta = r.meta;
  const ts = r.timestamp || [];
  const closes = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
  const bars = [];
  for (let i = 0; i < ts.length; i++) if (Number.isFinite(closes[i])) bars.push({ ts: ts[i], close: closes[i] });
  if (!Number.isFinite(meta.regularMarketPrice)) throw new Error('ไม่มี regularMarketPrice');
  const reg = (meta.currentTradingPeriod && meta.currentTradingPeriod.regular) || {};
  let series = bars, listingTs = null;
  if (interval === '1mo' && Number.isFinite(meta.firstTradeDate) && meta.regularMarketTime - meta.firstTradeDate < LISTING_MAX_SEC) {
    try {
      const got = withListingBar(bars, await firstDayBar(ysym, meta.firstTradeDate), meta.firstTradeDate, meta.gmtoffset || 0);
      if (got) { series = got; listingTs = got[0].ts; }
    } catch (e) { console.warn(`⚠ ${ysym} ดึงราคาวันแรกไม่ได้ (${e.message}) — กราฟเริ่มที่สิ้นเดือนแรก`); }
  }
  return {
    price: meta.regularMarketPrice,
    currency: meta.currency,
    marketTime: meta.regularMarketTime,      // epoch วินาที ของราคาล่าสุด
    gmtoffset: meta.gmtoffset || 0,          // tz ตลาด — ใช้แปลงเป็น "วันที่ราคา"
    regularStart: reg.start,                 // ขอบ session ปกติ (epoch วินาที) — ป้อน isIntradayQuote
    regularEnd: reg.end,
    // กรอบ 52 สัปดาห์จาก meta ชุดเดียวกัน — Yahoo ปรับ split ให้แล้ว **แม้ตอนที่ซีรีส์ close ยังไม่ปรับ**
    // จึงใช้เป็นตัวชี้ขาดฐานราคาของ bars ได้ (ป้อน detectMixedBasis) · v8 chart ส่งมาให้อยู่แล้ว ไม่ต้องยิง
    // endpoint quote แยก (ซึ่งต้องใช้ crumb/cookie และล้มบ่อย)
    week52Low: meta.fiftyTwoWeekLow,
    week52High: meta.fiftyTwoWeekHigh,
    // ชื่อบริษัท/ตลาดจาก meta ชุดเดียวกัน — sidecar ของ prep ใช้เติม meta.company/exchange ของใบใหม่ (Plan 2b) · cron ไม่อ่าน
    longName: meta.longName || meta.shortName || null,
    exchangeName: meta.exchangeName || null,   // รหัสตลาดของ Yahoo (NYQ/NMS/SET …) ไม่ใช่ชื่อแสดงผล (NasdaqGS/Thailand) — fetch-facts exchangeCode() แปลงเป็นรหัสของรีโป
    bars: series,
    firstTradeDate: Number.isFinite(meta.firstTradeDate) ? meta.firstTradeDate : null,
    listingTs,   // ts ของวันซื้อขายแรกเมื่อกราฟเริ่มจากวันนั้น · null = หุ้นเก่า/ไม่มีข้อมูล
  };
}

// ---------- guard: ราคานี้เป็นราคาปิดจริง หรือ intraday? ----------
// ★ v8 chart **ไม่มี field `marketState`** (วัดจริง 11 ส.ค. 2569: AAPL + IIG.BK ได้ undefined ทั้งคู่)
// ⇒ ตัดสินจาก `currentTradingPeriod.regular` แทน · Yahoo **เลื่อนหน้าต่างไป session ถัดไปทันทีที่ปิด**
// (วัดจริง: IIG.BK ปิด 16:30 ICT แล้ว regular = 10:00–16:30 ของ *วันรุ่งขึ้น* แต่ regularMarketTime
// ยังเป็นราคาปิดวันนี้) — เลยต้องเช็คสองเงื่อนไขคู่กัน ไม่ใช่ข้อใดข้อเดียว:
//   1) marketTime ≥ regularStart = tick ล่าสุดอยู่ในหน้าต่างที่ระบบชี้อยู่ (ยังไม่เลื่อน = session นี้)
//   2) now < regularEnd        = หน้าต่างนั้นยังไม่จบ
// ปิดแล้วแต่ยังไม่เลื่อนหน้าต่าง → (1) จริง (2) เท็จ = ราคาปิด ✓ · ปิดแล้วเลื่อนแล้ว → (1) เท็จ ✓
// pre-market / หุ้นสภาพคล่องต่ำที่ยังไม่เทรดวันนี้ → marketTime = ปิดครั้งก่อน < start ⇒ (1) เท็จ
// = patch ด้วยราคาปิดเดิมตามปกติ (ไม่ false-skip — บทเรียนเดียวกับ FP 99/248 วันของ stale-quote)
// ★ ไม่มี currentTradingPeriod (Yahoo เปลี่ยนโครง) = **fail-open** ถือว่าเป็นราคาปิด — ตั้งใจต่างจาก
// currencyMatches ที่ fail-closed: currency หายแปลว่า "ticker น่าสงสัย" (freeze ตัวเดียว) แต่ field นี้
// หายแปลว่า "Yahoo เปลี่ยน schema" ⇒ fail-closed = cron ข้ามทั้งกระดานทุกวันเงียบ ๆ เสียหายกว่า
function isIntradayQuote({ marketTime, regularStart, regularEnd, nowSec }) {
  if (![marketTime, regularStart, regularEnd].every(Number.isFinite)) return false;
  const now = Number.isFinite(nowSec) ? nowSec : Math.floor(Date.now() / 1000);
  return marketTime >= regularStart && now < regularEnd;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- chart ----------
// bars รายเดือนจาก Yahoo → จุดกราฟ ≤13 จุด label ไทย "มิ.ย.25" · จุดท้าย = ราคาปัจจุบันเป๊ะ
function buildChartData(bars, currentPrice, gmtoffset) {
  const byMonth = new Map(); // "YYYY-MM" → {y, m, close} เก็บค่าท้ายสุดของเดือน (กัน bar ซ้ำเดือน)
  for (const b of bars) {
    const d = barMonth(b.ts, gmtoffset);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    byMonth.set(`${y}-${m}`, { y, m, close: b.close });
  }
  let pts = [...byMonth.values()].slice(-MAX_PTS);
  if (pts.length < 2) throw new Error(`กราฟรายเดือนมี ${pts.length} จุด (<2 — IPO ใหม่มาก?) คงกราฟเดิมไว้`);
  const data = pts.map((p) => [`${THAI_MONTHS[p.m]}${String(p.y).slice(-2)}`, round(p.close, 2)]);
  data[data.length - 1][1] = round(currentPrice, 2); // จุดท้าย = ราคา header (check-site: จุดสุดท้าย≈ราคา)
  return data;
}

// ---------- guard: ซีรีส์กราฟ "ผสมสองฐาน" (split ที่ Yahoo ยังไม่ปรับย้อนหลัง) ----------
// เคสจริง MNST 12 ส.ค. 2569 (split 2:1): v8 chart ส่ง close ที่ **ยังไม่ปรับ** สำหรับ ก.ย.–ธ.ค. 25
// (67–77) ปนกับเดือนที่ปรับแล้วตั้งแต่ ม.ค. 26 (36–48) ในซีรีส์เดียวกัน · `close === adjclose` ทุกจุด
// (ไม่มีสัญญาณว่าปรับแล้วหรือยัง) และ `events.splits` **หายไปแล้ว** ตอนวัด ⇒ เชื่อ metadata ไม่ได้เลย
// ผลถ้าปล่อยผ่าน: กราฟมีหน้าผา −50% ปลอม + ป้าย % รอบปี **พลิกเครื่องหมาย** (▼ −32.4% ทั้งที่จริง ▲ +35.3%)
// และ gate จับไม่ได้ (E36 เทียบป้ายกับปลายกราฟ — ผิดพร้อมกันทั้งคู่จึงผ่าน 39/39)
//
// ตัวชี้ขาดที่เชื่อได้ = `fiftyTwoWeekLow/High` ใน meta ชุดเดียวกัน ซึ่ง Yahoo ปรับ split แล้ว:
// bar ที่อยู่ **ในหน้าต่าง 52 สัปดาห์** ต้องอยู่ในกรอบนี้เสมอโดยนิยาม (close รายเดือน = close รายวัน
// ของวันสิ้นเดือน) ⇒ หลุดกรอบเกิน tol = ฐานคนละชุด ไม่ใช่ราคาแกว่ง
// ★ ตรวจเฉพาะ bar ในหน้าต่าง 52 สัปดาห์: range=1y คืน bar เก่ากว่านั้นได้ ซึ่งกรอบนี้ไม่ใช่ขอบเขตของมัน
//   (ts ของ bar รายเดือน = ต้นเดือน แต่ close = สิ้นเดือน ⇒ ใช้ ts ตัดเป็นการกันฝั่งปลอดภัย)
// ★ tol = ระยะกันชนล้วน ๆ **ไม่ใช่ค่าที่จูนให้พอดีข้อมูล** — วัดจริง 12 ส.ค. 2569 (สุ่ม 227/908 ตัว
//   ทั้ง USD/THB): **ทุกตัวมีจุดหลุดกรอบ = 0 แม้ตั้ง tol = 0** (ratio 1.0000 ยกแผง) ยืนยันว่า bar ใน
//   หน้าต่าง 52 สัปดาห์ถูกกรอบนี้ครอบโดยนิยามจริง ๆ · dry-run เต็มรีโป 908 ตัว → trip ตัวเดียวคือ MNST
//   ที่ 10% จึงเป็นกันชนสำหรับเคสที่ไม่ได้อยู่ในกลุ่มตัวอย่าง: **วันที่ราคา gap ทำจุดสูงใหม่แล้ว field
//   52wk ของ Yahoo ยังตามไม่ทัน** (bar ล่าสุดจะโผล่เหนือ high ชั่วคราว) · split เล็กสุดที่พบจริง
//   (5:4 = 1.25× · 3:2 = 1.5×) ยังสูงกว่า 1.10 ทุกตัว ⇒ กันชนนี้ไม่ได้แลกความไวมาเลย
// ⚠ ข้อจำกัดที่รู้ตัว: split ที่ตัวคูณเล็กพอจะยังตกในกรอบ 52wk ที่กว้างมาก จะรอดสายตาเช็คนี้ —
//   เป็น **ตัวชี้ให้ไปดู ไม่ใช่คำตัดสิน** (ปรัชญาเดียวกับ canary หุ้นตาย)
const CHART_BASIS_TOL = 0.10;
const WEEK52_SEC = 52 * 7 * 86400;

function detectMixedBasis({ bars, low, high, nowSec, gmtoffset = 0, tol = CHART_BASIS_TOL }) {
  const out = { checked: false, mixed: false, bad: [], worst: null, low, high, text: '' };
  // ไม่มี/เสีย = **fail-open** (เหตุผลเดียวกับ currentTradingPeriod ที่ isIntradayQuote): field หาย
  // แปลว่า "Yahoo เปลี่ยน schema" ⇒ fail-closed = cron freeze ทั้งกระดานทุกวันเงียบ ๆ เสียหายกว่า
  if (![low, high].every(Number.isFinite) || low <= 0 || high < low) return out;
  out.checked = true;
  const now = Number.isFinite(nowSec) ? nowSec : Math.floor(Date.now() / 1000);
  const from = now - WEEK52_SEC;
  const hiLim = high * (1 + tol), loLim = low * (1 - tol);
  for (const b of bars || []) {
    if (!Number.isFinite(b.ts) || !Number.isFinite(b.close) || b.close <= 0 || b.ts < from) continue;
    // ratio = "หลุดกรอบกี่เท่า" (>1 เสมอเมื่อหลุด) — เทียบขนาดได้ทั้งฝั่งสูง (split) และฝั่งต่ำ (reverse split)
    const ratio = b.close > hiLim ? b.close / high : b.close < loLim ? low / b.close : 0;
    if (ratio) out.bad.push({ ts: b.ts, close: b.close, ratio });
  }
  if (!out.bad.length) return out;
  out.mixed = true;
  out.worst = out.bad.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  const d = new Date((out.worst.ts + gmtoffset) * 1000);
  const lab = `${THAI_MONTHS[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(-2)}`;
  out.text = `${lab} ${round(out.worst.close, 2)} หลุดกรอบ 52 สัปดาห์ ${round(low, 2)}–${round(high, 2)} `
    + `(${out.bad.length}/${bars.length} จุดคนละฐาน — สงสัย split ที่ Yahoo ยังไม่ปรับย้อนหลัง)`;
  return out;
}

// ★ ตัวชี้ขาดสำรองของ detectMixedBasis (THCOM→GST 1 ต.ค. 69): Yahoo meta 52wk ของ ticker ที่**เพิ่งเปลี่ยนชื่อ**นับแค่
// ช่วงหลังเปลี่ยน (GST.BK 9.4–10.2) ขณะที่แท่งรายเดือนมีประวัติเต็ม (มี.ค.26 = 12.3) ⇒ ดูเหมือนผสมสองฐาน freeze bad-chart ผิด
// และถ้าเขียนผ่านได้ range52w ก็ผิดด้วย · ใช้ 52wk ของ TradingView (แหล่งอิสระ) **เฉพาะเมื่อ Yahoo บอกว่าผสม**:
//   TradingView ครอบทุกแท่ง + ราคาปัจจุบันอยู่ในกรอบ = ฐานเดียว → แทน 52wk ใน q (ปลด freeze + range52w ถูก)
//   TradingView ก็เห็นผสม (split จริง — MNST) / ไม่ตอบ / ราคาหลุดกรอบ = คง Yahoo (freeze เหมือนเดิม — fail closed)
// ส่วนบริสุทธิ์ · alt = { low, high } | null · คืน { q, note } (note null = Yahoo ไม่ผสม ไม่ได้ถาม)
function pick52w(q, chart, alt, nowSec) {
  const bars = (chart && chart.bars) || [];
  const y = detectMixedBasis({ bars, low: q.week52Low, high: q.week52High, nowSec });
  if (!y.mixed) return { q, note: null };
  if (!alt || !Number.isFinite(alt.low) || !Number.isFinite(alt.high) || alt.low <= 0 || alt.high < alt.low)
    return { q, note: 'ถาม TradingView 52wk ไม่ได้ — คง Yahoo' };
  const inBand = q.price >= alt.low * (1 - CHART_BASIS_TOL) && q.price <= alt.high * (1 + CHART_BASIS_TOL);
  if (!inBand) return { q, note: `ราคา ${round(q.price, 2)} หลุดกรอบ TradingView ${round(alt.low, 2)}–${round(alt.high, 2)} — ไม่เชื่อ คง Yahoo` };
  const t = detectMixedBasis({ bars, low: alt.low, high: alt.high, nowSec });
  if (t.mixed) return { q, note: `TradingView ${round(alt.low, 2)}–${round(alt.high, 2)} ยืนยันว่าผสมสองฐานจริง` };
  return { q: { ...q, week52Low: alt.low, week52High: alt.high }, note: `Yahoo 52wk ${round(q.week52Low, 2)}–${round(q.week52High, 2)} แคบผิด — TradingView ${round(alt.low, 2)}–${round(alt.high, 2)} ครอบทุกแท่ง (ฐานเดียว) · ใช้ของ TradingView` };
}

/** ห่อ pick52w ด้วยการถาม TradingView เฉพาะเมื่อ Yahoo บอกว่าผสม (หายาก — ยิงทีละตัว) · ถามล้ม = คง Yahoo */
async function arbitrate52w(symbol, currency, q, chart) {
  if (!detectMixedBasis({ bars: (chart && chart.bars) || [], low: q.week52Low, high: q.week52High }).mixed) return q;
  let alt = null;
  try {
    const cands = tvCandidates(symbol, currency, { cached: loadTickerCache()[symbol.toUpperCase()] });
    const rows = await scan52w(cands);
    const hit = cands.find((c) => rows.has(c));
    alt = hit ? rows.get(hit) : null;
  } catch (e) { alt = null; }
  const r = pick52w(q, chart, alt);
  console.log(`· ${symbol.padEnd(10)} bad-chart ตรวจซ้ำกับ TradingView: ${r.note}`);
  return r.q;
}

// niceBounds/num4 — ย้ายไป tools/v3/scale.js (v3 compute ใช้ร่วม) แล้ว import กลับด้านบน

// annualChg — ย้ายไป tools/report-values.js (เจ้าของเดียว, ระยะ 2) แล้ว import กลับด้านบน

// currency: Yahoo ไม่ส่ง currency = สงสัย → ไม่ผ่าน (freeze) · ไม่ fail-open (v8 chart ส่ง currency แทบทุกครั้งกับ ticker จริง)
const currencyMatches = (qCur, smCur) => qCur === smCur;

// ---------- ตัดสิน update / freeze ----------
function decide(ctx) {
  const { oldPrice, newPrice, fv, currencyOk, force } = ctx;
  if (!currencyOk) return { freeze: 'currency-mismatch' };
  if (!Number.isFinite(newPrice) || newPrice <= 0) return { freeze: 'bad-price' };
  // ราคาเดิมมาจาก stock-meta ของรายงานเอง — เสียเมื่อไร drift เสียตาม: 0 → Infinity · ไม่ใช่ตัวเลข → NaN
  // · **ติดลบ → drift ติดลบ** ซึ่งเทียบ `>` กับทุกเกณฑ์ freeze แล้วเป็นเท็จหมด ⇒ ตกไปทาง update
  // = patch ราคาใหม่ทับโดยยามทุกตัวถูกข้ามพร้อมกัน (เคสที่เงียบที่สุดของสามแบบ)
  // ต้องกันก่อนคิด drift และก่อน --force ด้วยเหตุผลเดียวกับ currency/bad-price: เป็นความไม่สมประกอบ
  // ของข้อมูล ไม่ใช่เกณฑ์เชิงนโยบายที่ agent ยืนยัน cross-source แล้วข้ามได้
  if (!Number.isFinite(oldPrice) || oldPrice <= 0) return { freeze: 'bad-report-price' };
  const drift = Math.abs(newPrice - oldPrice) / oldPrice;
  if (force) return { update: true, drift }; // re-analysis ยืนยันแล้ว — ข้าม freeze เชิงนโยบาย (currency/bad-price/bad-report-price กันไว้ก่อนถึงบรรทัดนี้)
  if (drift > SUSPECT_FREEZE) return { freeze: 'suspect-split-or-data', drift };
  if (drift > DRIFT_FREEZE) return { freeze: `drift-gt-${Math.round(DRIFT_FREEZE * 100)}pct`, drift };
  if (Number.isFinite(fv) && fv > 0) {
    const mosOld = (fv - oldPrice) / fv * 100, mosNew = (fv - newPrice) / fv * 100;
    const inDeadband = Math.abs(mosOld) <= MOS_FLIP_DEADBAND_PP && Math.abs(mosNew) <= MOS_FLIP_DEADBAND_PP;
    if (mosOld * mosNew < 0 && !inDeadband) return { freeze: 'mos-sign-flip', drift };
  }
  // ราคาหลุดขอบ gauge ไม่ freeze แล้ว — patchReport ขยายขอบเอง (drift ใหญ่จริงโดนเกณฑ์ 15%/25% ก่อนเสมอ)
  return { update: true, drift };
}

// ---------- canary: quote ค้าง = หุ้นหยุดเทรด/เพิกถอน ----------
// จุดบอดที่ฟังก์ชันนี้ปิด: หุ้นตายแล้ว Yahoo **ไม่ 404** — มัน serve ราคาปิดวันสุดท้ายค้างไปเรื่อย ๆ
// ⇒ drift = 0% ⇒ ไม่มีเกณฑ์ freeze ข้อไหนจับได้เลย (เคสจริง 8 ส.ค. 2569: EA ปิดดีล take-private,
// BPP ควบบริษัทกับ BANPU — ทั้งคู่อยู่ในรีโปมาหลายวันโดยไม่มี flag)
// วิธีวัด: เทียบ regularMarketTime กับ cohort สกุลเงินเดียวกัน**ในรอบเดียวกัน** แล้วนับ session ที่พลาด
// — relative จึงไม่ต้องมีปฏิทินวันหยุดของแต่ละตลาด · เสาร์-อาทิตย์ไม่นับ (ไม่มีใครเทรด ไม่ใช่สัญญาณ)
const localDay = (marketTime, gmtoffset) => Math.floor((marketTime + (gmtoffset || 0)) / 86400);
const dowOf = (day) => (day + 4) % 7;   // epoch day 0 = 1 ม.ค. 1970 = พฤหัส → 0=อาทิตย์ … 6=เสาร์
function missedSessions(fromDay, toDay) {
  let n = 0;
  for (let d = fromDay + 1; d <= toDay; d++) { const w = dowOf(d); if (w >= 1 && w <= 5) n++; }
  return n;
}
// ★ ข้อจำกัดสำคัญที่วัดมาแล้ว (8 ส.ค. 2569): `regularMarketTime` ค้างที่ **"วันที่มีการซื้อขายล่าสุด"**
// ไม่ใช่ "session ล่าสุดของตลาด" — ตรวจหุ้นไทยในรีโป 204/205 ตัว ตรงกับ bar ล่าสุดที่ volume > 0 เป๊ะ
// ⇒ หุ้นสภาพคล่องต่ำที่ไม่มีใครเทรดหลายวัน (ในรีโปนี้: NRF, PB, ZEN) หน้าตาเหมือนหุ้นตายทุกประการ
// replay 248 session จริงย้อนหลัง 1 ปี: ถ้าเอาผลนี้ไป flag ตรง ๆ จะ false positive **99/248 วัน**
// (NRF ติดยาว 55 session ติด) และไม่มี threshold ไหนต่ำกว่า 56 ที่ทำให้เป็นศูนย์
// ⇒ ผลของฟังก์ชันนี้เป็น **candidate ไปถาม TradingView ต่อ** (confirmDead) ไม่ใช่ข้อสรุปว่าตาย
function detectStaleQuotes(quotes, opts = {}) {
  const sessions = Number.isFinite(opts.sessions) ? opts.sessions : STALE_QUOTE_SESSIONS;
  const minCohort = Number.isFinite(opts.minCohort) ? opts.minCohort : STALE_MIN_COHORT;
  const cohorts = new Map();
  for (const q of quotes) {
    if (!Number.isFinite(q.marketTime)) continue;   // meta ไม่มี timestamp → วัดไม่ได้ ข้ามเงียบ ๆ
    const key = q.currency || '?';
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key).push({ ...q, day: localDay(q.marketTime, q.gmtoffset) });
  }
  const out = [];
  for (const [cohort, list] of cohorts) {
    if (list.length < minCohort) continue;
    const ref = list.reduce((mx, q) => Math.max(mx, q.day), -Infinity); // session ล่าสุดที่ตลาดนี้เดินถึง
    for (const q of list) {
      const missed = missedSessions(q.day, ref);
      if (missed < sessions) continue;
      out.push({
        symbol: q.symbol, signal: 'stale-quote',   // ★ `signal` ไม่ใช่ `reason` — ห้ามเขียนลง flag ตรง ๆ
        reportPrice: q.reportPrice ?? null,
        marketPrice: q.marketPrice ?? null,
        diffPct: q.diffPct ?? null,
        missedSessions: missed, cohort,
      });
    }
  }
  return out.sort((a, b) => a.symbol.localeCompare(b.symbol));
}

// เพดานจำนวน candidate ที่ยอมเชื่อว่าเป็นเรื่องจริง — เกินนี้คือ "การวัดเพี้ยน" ไม่ใช่หุ้นตายยกแผง
// (เคสที่ทำให้เพี้ยนได้จริง: quote ตัวหนึ่งมี timestamp อนาคตดัน ref ไปข้างหน้า · รอบที่คร่อม
// session boundary · ตลาดหยุดยาวหลายวัน) → log แล้วไม่ถาม ไม่ flag ปล่อย canary รายสัปดาห์จัดการ
const probeCap = (cohortSize) => Math.max(5, Math.round(cohortSize * 0.05));

// ★ เพดานต้องคิด **ต่อ cohort** ไม่ใช่ต่อทั้งรอบ — cohort คือหน่วยที่ detectStaleQuotes ใช้วัด
// (ตลาดเดียวกัน ปฏิทินเดียวกัน) เหตุที่ทำให้เพี้ยนก็เกิดต่อตลาด: SET หยุดยาวไม่ทำให้ NYSE เพี้ยน
// ป้อน quotes.length ทั้งรีโป (~782) จะได้เพดาน 39 เท่ากันทั้งสองตลาด = 5% ของ US (~578) แต่เป็น
// **19% ของ SET (~204)** ⇒ ยามที่ตั้งใจกัน 10 ตัวปล่อยผ่านได้ถึง 39 ตัวในตลาดเล็ก
function capByCohort(candidates, quotes) {
  const size = new Map();
  for (const q of quotes) {
    if (!Number.isFinite(q.marketTime)) continue;   // นับให้ตรงกับที่ detectStaleQuotes สร้าง cohort
    const k = q.currency || '?';
    size.set(k, (size.get(k) || 0) + 1);
  }
  const byCohort = new Map();
  for (const c of candidates) {
    if (!byCohort.has(c.cohort)) byCohort.set(c.cohort, []);
    byCohort.get(c.cohort).push(c);
  }
  const kept = [], over = [];
  for (const [cohort, list] of byCohort) {
    const cap = probeCap(size.get(cohort) || 0);
    if (list.length > cap) over.push({ cohort, count: list.length, cap });
    else kept.push(...list);
  }
  return { kept: kept.sort((a, b) => a.symbol.localeCompare(b.symbol)), over };
}

// ticker ที่ "ต้องเจอเสมอ" ต่อ cohort — ตัวชี้ว่า scanner ตอบจริงหรือตอบเปล่า
// **หลายตัวต่อ cohort ขอแค่ตัวใดตัวหนึ่งตอบ**: control ก็เป็นหุ้นที่ควบ/เปลี่ยนชื่อได้เหมือนกัน (เคส BKI→BKIH
// ที่ symbol-map มีไว้แก้พอดี) ถ้าใช้ตัวเดียวแล้ววันหนึ่งมันหายไป ยามจะดับการตรวจของทั้ง cohort อย่างเงียบ ๆ
const CONTROL_TICKERS = { USD: ['NASDAQ:AAPL', 'NYSE:JPM'], THB: ['SET:PTT', 'SET:AOT'] };
const controlTickers = (candidates) =>
  [...new Set(candidates.flatMap((c) => CONTROL_TICKERS[c.cohort] || []))];

// ★ ยามคู่กับ shouldAbort ของ canary รายสัปดาห์: scanner **ตอบ HTTP 200 พร้อม data ว่างได้**
// (โดนบล็อก / เปลี่ยนโครง response) — scan() ไม่ throw เพราะ body ไม่ว่างและ JSON ไม่เสีย
// ⇒ rows ว่าง ⇒ classifyStale เห็น "ไม่มี candidate ไหนอยู่บนกระดาน" = flag ยกชุด ทั้งที่ยังเทรดกันอยู่
// เช็คจาก control ticker แทน rows.size ล้วน ๆ เพราะ "candidate ตายจริงทุกตัว" (เช่นรอบที่มี candidate
// ตัวเดียวคือ EA) ก็ทำให้ rows ว่างได้เหมือนกัน — ตัวนั้นต้อง flag ได้ ไม่ใช่โดนยามเตะทิ้ง
// คืน **เซ็ตของ cohort ที่ยืนยันไม่ได้** ไม่ใช่ boolean ทั้งรอบ: เหตุที่ทำให้ scanner เงียบเกิดต่อกระดาน
// (SET หายไม่ได้แปลว่า NASDAQ หาย) และ cohort ที่ไม่มี control เลย (สกุลเงินนอก USD/THB) ต้อง
// fail closed **เฉพาะตัวมันเอง** — ไม่ลากทั้งรอบทิ้ง และไม่ปล่อยผ่านเพราะ cohort อื่นมี control
function unverifiedCohorts(candidates, rows) {
  const bad = new Set();
  for (const c of candidates) {
    const ctl = CONTROL_TICKERS[c.cohort] || [];
    if (!ctl.length || !ctl.some((t) => rows.has(t))) bad.add(c.cohort);
  }
  return bad;
}

// แยก candidate เป็น "ตายจริง (TradingView ไม่มี ticker)" กับ "แค่ไม่มีคนเทรด (ยังอยู่บนกระดาน)"
// flag ที่ออกใช้ reason `not-on-exchange` เดียวกับ canary รายสัปดาห์ — triage จึงเหมือนกันเป๊ะ
// การจับคู่ ticker→row ใช้ classify() ของ canary ตัวเดียวกัน: กฎว่า "แถวแบบไหนนับว่ายังอยู่บนกระดาน"
// ต้องมีคำตอบเดียวทั้งระบบ ไม่งั้น cron รายวันกับ canary รายสัปดาห์ตัดสินหุ้นตัวเดียวกันไม่ตรงกัน
function classifyStale(candidates, rows, probeMap) {
  const { alive } = classifyTickers(
    candidates.map((c) => ({ symbol: c.symbol, candidates: probeMap.get(c.symbol) || [] })), rows);
  const dead = [], quiet = [];
  for (const c of candidates) {
    const hit = alive.get(c.symbol);
    if (hit) quiet.push({ ...c, ticker: hit.ticker });
    else dead.push({
      symbol: c.symbol, reason: 'not-on-exchange',
      reportPrice: c.reportPrice, marketPrice: c.marketPrice, diffPct: c.diffPct,
      missedSessions: c.missedSessions, detail: 'quote ค้าง + TradingView ไม่พบ ticker',
    });
  }
  return { dead, quiet };
}

// `allDiscDates` (ทุกจุด "ราคา ณ …" ในบล็อก .disc) ย้ายไป tools/price-date.js แล้ว (ระยะ 2 ส่วน C) —
// เจ้าของเดียวของ "วันที่ราคาใน .disc" ควรถือทั้งตัวหาจุดเดียวและตัวหาทุกจุด · migrator ใช้ตัวเดียวกัน
// หา "จุดที่ต้องแทนด้วย {{rd:priceDate}}" ⇒ ที่ cron เขียนวันที่ตรงไหน token ลงตรงนั้นเป๊ะ (import ข้างบน)

// ---------- patch รายงานหนึ่งไฟล์ ----------
// คืน { html, changed } — ทุก pattern ต้อง match ไม่งั้น throw (ไป flag เป็น patch-failed)
function patchReport(html, p) {
  const { newPrice, dateParts /* {day, monIdx, yearCE} */ } = p;
  let { chartData } = p;
  const need = (re, where) => { if (!re.test(html)) throw new Error(`patch ไม่เจอ pattern: ${where}`); };
  // ★ 2 จุดเขียนที่ "ไม่พบ = ไม่ throw" โดยตั้งใจ (ใบเก่าบางใบไม่มีประโยคนั้นจริง ๆ) — แต่ห้ามเงียบ
  //   เงียบ = UNVERIFIED WRITE: cron รายงานว่า ✓ ทั้งที่ไม่ได้เขียนอะไรเลย แล้ววันที่ค้างไปเรื่อย ๆ โดยไม่มีใครรู้
  //   (W22 ตรวจ "ผล" อีกชั้น — วันที่ disclaimer/วงเล็บต้องตรงกับวันที่ราคา · บรรทัดนี้ตรวจ "การเขียน")
  const notes = [];

  // --- stock-meta (FV เป็น source of truth ของการคำนวณ mos/upside) ---
  const smM = html.match(RM.STOCK_META_PARTS_RE);
  if (!smM) throw new Error('ไม่มีบล็อก stock-meta');
  const sm = JSON.parse(smM[2]);

  // --- report-data: กราฟใหม่ทั้งเส้น + bounds + highlight + gauge.cur + สีป้ายตามทิศ ---
  const rdM = html.match(RM.REPORT_DATA_PARTS_RE);
  if (!rdM) throw new Error('ไม่มีบล็อก report-data');
  const rd = JSON.parse(rdM[2]);
  if (!rd.chart || !Array.isArray(rd.chart.data)) throw new Error('report-data.chart ใช้ไม่ได้');
  const V2 = RV.isV2(rd);
  // v2: FV เจ้าของเดียว = report-data.fv (stock-meta.fairValue เป็นกระจก) · v1: stock-meta.fairValue เหมือนเดิม
  const fv = V2 ? rd.fv : sm.fairValue;
  if (!Number.isFinite(fv) || fv <= 0) throw new Error(V2 ? 'report-data.fv ใช้ไม่ได้' : 'stock-meta.fairValue ใช้ไม่ได้');
  const mos = (fv - newPrice) / fv * 100;
  const upside = (fv - newPrice) / newPrice * 100;

  // price-only fallback: Yahoo ไม่มีประวัติพอ (ล้างประวัติ/IPO ใหม่มาก) → คงกราฟเดิม อัปเดตเฉพาะจุดท้ายเป็นราคาปัจจุบัน
  // (Plan 3 · R3: ย้ายเป็น tools/v3/market.js priceOnlyChart — สาย v3 ของ cron เรียกตัวเดียวกัน)
  if (!chartData) chartData = MK.priceOnlyChart(rd.chart.data, newPrice, RV.isoOf(dateParts));

  // v2: .chg เป็น {{rd:chg}} (อ่านคำ IPO จาก HTML ไม่ได้) — ส่วนท้ายเป็นข้อมูลของไฟล์ที่ values.chgSuffix
  let suffix;
  if (V2) suffix = '(' + rd.values.chgSuffix + ')';
  else {
    const oldChg = (html.match(/<div class="chg"[^>]*>([\s\S]*?)<\/div>/i) || [, ''])[1].replace(/<[^>]*>/g, ' ').trim();
    const title2 = (html.match(/<div class="n">2<\/div><h2>([\s\S]*?)<\/h2>/) || [, ''])[1];
    suffix = (/IPO|ตั้งแต่เข้าตลาด/i.test(oldChg) || /IPO/i.test(title2)) ? '(ตั้งแต่ IPO)' : '(รอบปี)';
  }
  const chg = annualChg(chartData, suffix);

  rd.chart.data = chartData;
  const prices = chartData.map((d) => d[1]);
  // v2 ไม่มี chart.fairLine (ยุบเข้า fv) — engine วาดเส้น FV จาก fv ⇒ bounds ต้องครอบ fv เหมือน v1 ครอบ fairLine
  const b = niceBounds(prices, V2 ? rd.fv : Number.isFinite(rd.chart.fairLine) ? rd.chart.fairLine : null);
  rd.chart.min = b.min; rd.chart.max = b.max; rd.chart.grid = b.grid;
  let iMin = 0, iMax = 0;
  prices.forEach((v, i) => { if (v < prices[iMin]) iMin = i; if (v > prices[iMax]) iMax = i; });
  rd.chart.highlight = [...new Set([iMin, iMax])].sort((x, y) => x - y);
  if (rd.gauge) {
    // v2 ห้ามมี gauge.cur (engine ใช้ values.px) — ขอบ gauge เทียบกับราคาใหม่ตัวเดียวกัน
    const curPx = round(newPrice, 2);
    if (!V2) rd.gauge.cur = curPx;
    // ราคาหลุด/ชิดขอบ gauge → ขยายขอบฝั่งนั้นเป็น ราคา±GAUGE_PAD (คงจำนวนทศนิยมเดิมของขอบ · ขยายอย่างเดียว ไม่หด)
    // check-site เตือนเมื่อ marker ชิดขอบ (v >= gmax / v <= gmin) — ×(1±5%) วางราคาไว้ในขอบแบบ strict เสมอ
    const decOf = (v) => (String(v).split('.')[1] || '').length;
    if (Number.isFinite(rd.gauge.max) && curPx >= rd.gauge.max) {
      const k = Math.pow(10, decOf(rd.gauge.max));
      rd.gauge.max = Math.ceil(curPx * (1 + GAUGE_PAD) * k) / k;
    }
    if (Number.isFinite(rd.gauge.min) && curPx <= rd.gauge.min) {
      const k = Math.pow(10, decOf(rd.gauge.min));
      rd.gauge.min = Math.max(0, Math.floor(curPx * (1 - GAUGE_PAD) * k) / k);
    }
  }
  const theme = chg.dir === 'up' ? UP : chg.dir === 'down' ? DOWN : null;
  if (theme && rd.theme) { rd.theme.chgBg = theme.bg; rd.theme.chgColor = theme.col; }

  if (V2) {
    // ── ทาง v2 (ระยะ 2 ส่วน D): สำเนาราคา/วันที่/MOS/.chg/verdict/pxIn ทุกจุดเป็น token render ตอน build จาก values
    //    ⇒ เขียน values.px/priceDate แล้ว **return ก่อนตัวเขียนสำเนา HTML ของ v1** (PX/MCUR/VERDICT/MOS_BIG ไม่ถูกเรียก)
    //    แต่การ์ดที่ derive จากราคา (P/E · Market Cap · P/S · ปันผล % · P/BV · % เป้า · หมวด 6 ที่ยังเป็น literal)
    //    ยังต้องผ่าน patchDerived — ทำบน view ที่ render แล้ว (derivedPassV2) ไม่งั้น gate ตก 446–790/869 ใบ
    // วันที่ราคาก่อน patch — ตัวเขียนวงเล็บทวนวันที่ที่เป็น literal (derivedPassV2 · fix wave F3) ใช้ระบุ "วงเล็บที่ทวนวันเดิม"
    const prevPriceDate = rd.values.priceDate;
    rd.values.px = round(newPrice, 2);
    rd.values.priceDate = RV.isoOf(dateParts);
    need(RM.STOCK_META_PARTS_RE, 'stock-meta (เขียนกลับ)');
    const out2 = html.replace(RM.REPORT_DATA_PARTS_RE, (m, a, body, z) => a + '\n' + styledRD(rd) + '\n' + z);
    // ตัวตั้ง = values.px (ปัด 2 ตำแหน่ง) ตัวเดียวกับที่ token render — ราคาดิบทำให้ช่องอย่าง "จากจุดเข้า {{rd:px}}" ถูกแก้ต่าง 1 สตางค์แล้ว token ต้องชนะเปล่า ๆ
    // prose ผูกราคา (E44 · ระยะ 2 ส่วน F): แทน literal ที่ **เท่ากับค่าที่ token render ณ ตอนนี้ทุก byte** ด้วย {{rd:…}}
    // ★ ทำ **หลังเขียน values ใหม่ ก่อน derivedPassV2** โดยเจตนา:
    //   · หลังเขียน values ⇒ เทียบกับ "ค่าหลัง patch" ⇒ รอบนี้เนื้อหาที่คนอ่านเห็นไม่เปลี่ยนแม้แต่ไบต์เดียว
    //     (ถ้าทำก่อนเขียน จะกลายเป็น cron ไปเขียนตัวเลขในย่อหน้าใหม่ = สิ่งที่ §9 ห้าม)
    //   · ก่อน derivedPassV2 ⇒ token ที่เพิ่งวางลงไปเข้าไปอยู่ใน spans ของ pass นั้นด้วย (ได้สิทธิ์ "token ชนะ")
    //     และเพราะ proseTokens เป็น render-neutral (มี tripwire ในตัว) `view` ที่ pass สร้างและส่งให้ keepMap
    //     จึงเป็นสตริงเดิมทุกไบต์ — สิ่งที่ keep-map เทียบ/การันตีไม่เปลี่ยน มีแต่ช่วงที่ถูก token คุ้มครองเพิ่มขึ้น
    // ★ จำกัดที่ "ใบใหม่" (footer ≥ PROSE_TOKEN_SINCE) = ขอบเขตเดียวกับ E44 เป๊ะ — ไม่ไล่แปลงคลังเก่า 1,534 จุด
    //   ใน 550 ใบกลางดึกโดยไม่มีใครรีวิว (fix-on-touch ของใบเก่าเป็นงานระยะ 3 ตามที่ W23 ประกาศไว้)
    const pt = proseTokensIfNew(out2, rd, sm);
    const dv2 = derivedPassV2(pt.html, rd.values.px, { prevPriceDate });
    if (dv2.overridden) notes.push(`derived v2: token ชนะ ${dv2.overridden} span (pass derived พยายามแก้ช่องที่เป็น {{rd:…}} — ตัดทิ้ง)`);
    // item (4): วงเล็บทวนวันที่ที่ parser อ่านไม่ออก → note เดียวกับทาง v1 (ไม่งั้นค้างเงียบ — cron log บรรทัดเดียวกัน)
    for (const n of dv2.notes || []) notes.push(n);
    // กระจก stock-meta เขียน **หลัง** pass และอ่าน stock-meta จากผลของ pass (fix wave F1) — แตะแค่ price/mos/upside/fairValue
    // pe/dividendYield เป็นของ pass derived (patchDerived#2/#9 บน view) เหมือน v1 ⇒ กระจกย้อนค่าที่ pass เพิ่งเขียนไม่ได้
    const out3 = RV.mirrorStockMeta(dv2.html);
    const d = RV.derive(rd, sm);
    return { html: out3, changed: out3 !== html, chg, mos: round(d.mos, 1), derived: pt.changes.concat(dv2.changes), notes };
  }

  let out = html.replace(RM.REPORT_DATA_PARTS_RE,
    (m, a, body, z) => a + '\n' + styledRD(rd) + '\n' + z);   // 3 กลุ่ม: หัว/เนื้อ/ท้าย

  // --- stock-meta: price/mos/upside (คีย์อื่นคงเดิม — freshHash ไม่นับบล็อกนี้อยู่แล้ว) ---
  sm.price = round(newPrice, 2); sm.mos = round(mos, 1); sm.upside = round(upside, 1);
  // ใช้ regex ตัวเดียวกับตอนอ่าน (report-meta.js) — เดิมเป็นสำเนาแยกที่ไม่มี need() คุม ⇒ ถ้า skeleton
  // เปลี่ยนวิธีฝัง แล้วมีคนแก้แค่ฝั่งอ่าน ตัวเขียนจะ replace ไม่โดนแล้ว "สำเร็จ" เงียบ ๆ = ราคา/กราฟถูก
  // patch แต่ stock-meta.price/mos/upside ค้างค่าเก่า (self-inconsistency ที่ gate มีไว้จับพอดี)
  need(RM.STOCK_META_PARTS_RE, 'stock-meta (เขียนกลับ)');   // ไม่มี guard = replace ไม่โดนแล้วผ่านเงียบ ๆ
  out = out.replace(RM.STOCK_META_PARTS_RE,
    (m, a, b, z) => a + '\n' + JSON.stringify(sm) + '\n' + z);   // 3 กลุ่ม: หัว/เนื้อ/ท้าย

  // --- header: ราคา .px ---
  need(RM.PX_PARTS_RE, 'ราคา header (.px)');
  out = out.replace(RM.PX_PARTS_RE, (m, a) => a + fmtPrice(newPrice));

  // --- header: วันที่ราคา (แทน **เฉพาะ token ของราคา** ตัวเดียว — คงรูปแบบ พ.ศ./ค.ศ. เดิม) ---
  // เดิมแทน date-token *ทุกตัว* ใน <header> ⇒ วันที่ที่เป็นข้อเท็จจริงในอดีต (จุดสูงสุดตลอดกาล ·
  // วันมีผลของ split/เปลี่ยนสัญลักษณ์/spin-off · วันประกาศงบ) ถูกประทับเป็นวันที่รันทุกวัน
  // — ตัวหา token อยู่ที่ tools/price-date.js ที่เดียว ใช้ร่วมกับตัวอ่านของ gate (parsePriceAge)
  const headM = out.match(/<header[\s\S]*?<\/header>/i);
  if (!headM) throw new Error('ไม่มี <header>');
  const hit = findPriceDate(headM[0]);
  // หาไม่เจอ = ถ้อยคำหน้าวันที่แปลกจนไม่มั่นใจว่าตัวไหนคือวันที่ราคา → ยอม patch-failed ให้เห็นในคิว
  // (เดาแล้วเขียนทับผิดคือบั๊กเดิม — เงียบและกลับมาเองทุกวัน)
  if (!hit || hit.monIdx < 0) throw new Error('ไม่เจอวันที่ราคาใน header');
  // เขียนกลับเป็น "วัน เดือนย่อ ปี" เสมอ แม้ของเดิมจะเป็นเดือน+ปีลอย ๆ ("ราคา ณ มิถุนายน 2569")
  // — ตัวย่อพร้อมวันคือแบบเดียวที่ parsePriceAge อ่านออก
  // + วันที่ที่ "ทวนซ้ำ" ในวงเล็บติดกัน (คนละศักราช) ต้องขยับตามด้วย ไม่งั้นหัวรายงานขัดกันเอง
  // เขียนจากขวาไปซ้าย — index ของตัวซ้ายจะได้ไม่ขยับตามความยาวที่เปลี่ยนของตัวขวา
  const restate = findRestatedDate(headM[0], hit);
  // "ช่องของวันที่ทวนซ้ำ" (วงเล็บที่ **ติดกับ token ราคาเลย**) มีวันที่อยู่ แต่ findRestatedDate ปฏิเสธ = เขียนไม่ครบโดยเงียบ
  // ★ ต้องเช็คที่ตำแหน่งติดกันเท่านั้น — วัด 12 ก.ย. 69: ถ้าเช็ค "มีวงเล็บวันที่ที่ไหนก็ได้ใน header"
  //   จะเตือนปลอมทุกวันบน 13 ใบที่วงเล็บเป็น**ข้อเท็จจริงคนละตัว** (AMKR "ร่วง ~24% วันเดียว (7 ส.ค. 2026)" · AEHR · ADVICE · AVY)
  //   ซึ่ง price-date.js ตั้งใจไม่ถือเป็นการทวนซ้ำอยู่แล้ว · แบบติดกัน = 0/908 ใบวันนี้ (ทุกใบที่มีช่องนี้อ่านออกครบ 7 ใบ)
  if (!restate && /^(?:\s|<[^>]*>)*\(\s*\d{1,2}\s*[ก-๙.]+\s*\d{4}/.test(headM[0].slice(hit.index + hit.length)))
    notes.push('วันที่ทวนในวงเล็บ: มีวงเล็บวันที่ต่อท้ายวันที่ราคา แต่อ่านไม่ออก — ไม่ได้เขียน (found:false)');
  for (const t of [restate, hit].filter(Boolean)) {
    const abs = headM.index + t.index;
    out = out.slice(0, abs)
      + renderThaiDate(dateParts.day, dateParts.monIdx, dateParts.yearCE, t.isBE)
      + out.slice(abs + t.length);
  }

  // --- disclaimer: "ราคา ณ <วันที่>" (ถ้ามี — ไม่พบ = ไม่เขียน ไม่ throw แต่ต้องบอก **เฉพาะเมื่ออ่านออก**) ---
  // ★ ตัวอ่าน = ตัวเขียน: ทั้ง gate (f12) และที่นี่เรียก `findDiscPriceDate` ตัวเดียวกัน (tools/price-date.js)
  //   เดิมที่นี่เป็น regex ฝังในไฟล์นี้ที่ห้ามตัวเลขคั่นและบังคับต้องมี "วัน" ส่วน f12 ห่อตัวสแกน**หัวรายงาน**
  //   ⇒ คนละกฎกัน: 65 ใบอ่านออกแต่เขียนไม่ได้ (55 ใบเป็น snapshot ของแหล่งที่**ห้ามเขียนทับ** · 10 ใบเป็น
  //   วันที่ระดับเดือนที่ตัวเขียนพลาดจริง) — เหตุผลของกฎใหม่ทั้งหมดอยู่ที่ price-date.js
  const discM = out.match(/<div class="disc">[\s\S]*?<\/div>/i);
  const discHits = discM ? allDiscDates(discM[0]) : [];
  if (discHits.length) {
    // เขียนจากขวาไปซ้าย — index ของตัวซ้ายจะได้ไม่ขยับตามความยาวที่เปลี่ยนของตัวขวา (กติกาเดียวกับหัวรายงาน)
    // รูปเดิมคงไว้: ระดับเดือนยังเป็นระดับเดือน · มีวันยังมีวัน · ศักราชตามของเดิมทีละ token
    let block = discM[0];
    for (const t of discHits.slice().reverse())
      block = block.slice(0, t.index)
        + renderThaiDate(dateParts.day, dateParts.monIdx, dateParts.yearCE, t.isBE, t.hasDay)
        + block.slice(t.index + t.length);
    // อ่านกลับด้วยตัวเดียวกัน — ต้องได้ครบทุกจุดและเป็นวันที่เพิ่งเขียน ไม่งั้นถือว่า "เขียนไม่ลง" แล้วไม่แตะไฟล์
    // (ด้วยตัวเรนเดอร์ปัจจุบันเงื่อนไขนี้เป็นจริงเสมอ — เก็บไว้เป็น canary ของคู่ อ่าน/เขียน ถ้าฝั่งใดฝั่งหนึ่งถูกแก้)
    const back = allDiscDates(block);
    const landed = back.length === discHits.length && back.every((b, i) =>
      b.yearCE === dateParts.yearCE && b.monIdx === dateParts.monIdx && (!discHits[i].hasDay || b.day === dateParts.day));
    if (landed) out = out.slice(0, discM.index) + block + out.slice(discM.index + discM[0].length);
    else notes.push('disclaimer: อ่านวันที่ใน .disc ออกแต่เขียนกลับไม่ลง — ไม่ได้เขียน (found:false)');
  }

  // --- ป้าย .chg ---
  need(/<div class="chg"[^>]*>[\s\S]*?<\/div>/i, 'ป้าย .chg');
  out = out.replace(/<div class="chg"[^>]*>[\s\S]*?<\/div>/i, `<div class="chg">${chg.text}</div>`);

  // --- gauge label "ปัจจุบัน $X" (เฉพาะ marker #mCur) ---
  need(RM.MCUR_LABEL_PARTS_RE, 'gauge label ปัจจุบัน');
  out = out.replace(RM.MCUR_LABEL_PARTS_RE, (m, a, old) => a + fmtLike(newPrice, old));

  // --- MOS .big (เครื่องหมายเดิม −/+ · sign flip ถูก freeze ก่อนถึงจุดนี้) ---
  // ★ regex + รูปตัวเลข = ของ derived-values.js (MOS_BIG_RE/fmtMos) เจ้าของเดียว — W06 และ patchDerived#11
  //   อ่านช่องนี้ด้วยความรู้ก้อนเดียวกัน ⇒ ย้ายสำเนาที่เคยฝังไว้ตรงนี้ออกไปแล้ว
  need(DV.MOS_BIG_RE, 'MOS .big');
  const mosTxt = fmtMos(mos);
  out = out.replace(DV.MOS_BIG_RE, () => '<div class="big">' + mosTxt + '</div>');

  // --- ช่องสรุป "ส่วนต่างจากราคา" — ตัวเขียนอยู่ที่ patchDerived#11 (ระยะ 1 ข้อ D) ---
  // เดิมตรงนี้ patch เฉพาะ "ตัวเลข" แบบมีเงื่อนไข (คำบอกทิศต้องตรงกับ MOS ใหม่ ไม่งั้นไม่แตะ)
  // ⇒ ใบที่คำกับเครื่องหมายขัดกันเองไม่เคยถูก patch เลย (BBL "+2.1% (เกือบเต็มมูลค่า)" — open-items #13)
  // ตอนนี้ทั้งช่องเป็นคลังคำคงที่ "MOS ~ ±X%" ที่ derive จาก .big ⇒ ไม่มีคำให้ cron ต้องเดาอีก (§9 ยังไม่ถูกละเมิด)
  // และมี **ตัวเขียนเดียว** คือ `patchDerived(out, newPrice)` ข้างล่าง (เรียกหลังเขียน .big ⇒ เห็นค่าใหม่เสมอ)

  // --- สีกล่อง verdict `class="mos-verdict bad|ok|good"` — sync ให้ตรงโซน MOS ใหม่ (แก้ต้นเหตุ W04) ---
  // class นี้เป็นฟังก์ชันล้วนของ MOS ไม่มีดุลพินิจ (bad ≤−10 / ok −10 ถึง 20 / good ≥20 — กติกาเดียวกับ W04 และ agent-prompt)
  // ต่างจากช่อง "ส่วนต่างจากราคา" ข้างบนที่มี "คำ" — ตรงนี้ไม่มีอะไรให้ cron ต้องเดา จึง sync ได้ทุกครั้ง
  // ★ แตะเฉพาะ 3 ค่ามาตรฐานเท่านั้น — คลาสอื่น (ถ้ามีใครตั้งใจใช้) ปล่อยไว้ให้ gate ตัดสิน
  out = out.replace(RM.VERDICT_CLASS_RE, () => `class="mos-verdict ${mosBand(mos)}"`);

  // --- เครื่องคิดเลข: ค่าตั้งต้น pxIn (E23) ---
  need(/(id="pxIn"[^>]*\bvalue=")[^"]*(")/, 'pxIn value');
  out = out.replace(/(id="pxIn"[^>]*\bvalue=")[^"]*(")/, (m, a, z) => a + String(round(newPrice, 2)) + z);

  // --- ค่าที่ derive จากราคาล้วน ๆ: P/E (การ์ด + stock-meta.pe) + % ของราคาเป้าในการ์ด (E41/E42) + Market Cap/P/S
  //     + หมวด 6 + ปันผล % (การ์ด + stock-meta.dividendYield) + P/BV (W19/W20 · 11 ก.ย. 69) ---
  // เหตุผลเดียวกับช่อง "ส่วนต่างจากราคา" ข้างบน: ตัวตั้งคือราคาที่เพิ่ง patch ไป ส่วนตัวหาร/ตัวลบ
  // (EPS · ราคาเป้า) เป็นข้อเท็จจริงที่รายงานพิมพ์ไว้เอง ⇒ ไม่ใช่ prose ไม่มีอะไรให้ cron เดา
  // ปล่อยไว้ = ค้างสะสมทุกวันที่ราคาขยับ (วัด 19 ส.ค. 69 ก่อนแก้: P/E เพี้ยน 233/908 ใบ)
  // ★ prose ไม่แตะ (§9) — % ของราคาเป้าที่เขียนในย่อหน้าเป็นหน้าที่ของคน (W15 เตือน · `--heal-derived --prose` ที่คนสั่งเอง)
  const dv = patchDerived(out, newPrice);
  out = dv.html;

  return { html: out, changed: out !== html, chg, mos: round(mos, 1), derived: dv.changes, notes };
}

// ── fix wave F3 (final review ข้อ 3): วันที่ราคาที่ยังเป็น literal บน v2 ─────────────────────────────────
// migrator คง literal ไว้ 2 จุดเมื่อแทน token ไม่ได้: วงเล็บทวนวันที่ที่มีคำขยาย (DPZ "(11 ก.ย. 2569 ตลาดปิด)" · HIG)
// และวันที่ระดับเดือนใน .disc ("ราคา ณ ก.ย. 2569" — AMATAV CKP DOHOME FNF PRINC RAM RLI TOST UTHR) · เดิมทาง v2 return
// ก่อนตัวเขียนวันที่ของ v1 ⇒ ค้างเงียบ (DPZ หลัง patch: "ราคา ณ 2 ต.ค. 2569 (11 ก.ย. 2569 ตลาดปิด)" gate 0/0)
// ⇒ derivedPassV2 เขียนสองจุดนี้บน view ที่ render แล้ว (ตัวเดียวกับ v1: renderThaiDate คงศักราช/รูปวันหรือเดือนของเดิม)
//   keep-map พากลับต้นฉบับเพราะอยู่นอก span ของ token · hit ที่ทับ span ของ token = token ชนะ (render วันใหม่อยู่แล้ว ห้ามเขียนซ้ำ)
// ★ วงเล็บทวน: บน view token ขึ้นวันใหม่ไปก่อน ⇒ findRestatedDate (ต้อง "วันเดียวกับวันที่ราคา") มองไม่เห็นวงเล็บวันเก่า
//   โดยโครงสร้าง ⇒ อ่านด้วย parenDateAfter (แกนเดียวกัน ไม่มีเงื่อนไขวัน) แล้วเขียนเฉพาะเมื่อวงเล็บถือ **วันก่อน patch**
//   (opts.prevPriceDate = คู่ของมันใน v1) หรือวันใหม่อยู่แล้ว (no-op) — วันอื่น = ไม่ใช่การทวนที่รู้จัก → ไม่เดา ปล่อยให้ tripwire
// ★ tripwire (ห้ามเงียบ): หลังประกอบกลับ render ผลแล้วอ่านทุกจุดวันที่ราคาใน header (findPriceDate + วงเล็บติดกัน) และ .disc
//   (allDiscDates) — วันไหน ≠ values.priceDate (ระดับเดือนเทียบแค่เดือน/ปี) → throw → main loop = patch-failed เห็นในคิว
const V2_HEADER_RE = /<header[\s\S]*?<\/header>/i;
const V2_DISC_RE = /<div class="disc">[\s\S]*?<\/div>/i;
const hitCE = (h) => (h.isBE ? h.year - 543 : h.year);
const hitIs = (h, pd) => !!h && h.monIdx >= 0 && !!pd && hitCE(h) === pd.yearCE && h.monIdx === pd.monIdx && (h.hasDay === false || h.day === pd.day);
// รูป "วงเล็บวันที่ติดกับวันที่ราคา" แบบหลวม — ใช้เฉพาะเพื่อ **ฟ้อง** ว่ามีของที่ parser อ่านไม่ออก
// (คำศัพท์เดียวกับ v1 ที่ patchReport ใช้อยู่แล้ว — ดูบรรทัด notes.push 'วันที่ทวนในวงเล็บ' ในตัวเขียน v1)
const PAREN_DATEISH_RE = /^(?:\s|<[^>]*>)*\(\s*\d{1,2}\s*[ก-๙.]+\s*\d{4}/;
/** จุดเขียนวันที่ literal บน view (เรียงจากท้ายไปหน้า) — [{at, len, text, what}]
 *  @param {string[]} [notes] — ★ item (4) ระยะ 2 ส่วน F: วงเล็บทวนวันที่ที่ `parenDateAfter` อ่านไม่ออก
 *    (เดือนสะกดนอกคลัง เช่น "(11 กย. 2569 ตลาดปิด)") ทาง v2 เดิม **เงียบสนิท**: ไม่มี edit (r = null) และ
 *    tripwire ก็ข้ามด้วยเหตุเดียวกัน ⇒ วันเก่าค้างในวงเล็บตลอดไปโดยไม่มีใครเห็น · v1 ฟ้องเป็น note มาตลอด
 *    ⇒ ทาง v2 ต้องฟ้องอย่างน้อยเท่ากัน (note ไม่ใช่ throw — เขียนไม่ได้ ≠ patch ทั้งใบใช้ไม่ได้ · คลังวันนี้ 0 ใบ) */
function v2DateEdits(view, spans, pd, prev, notes) {
  const inTok = (a, z) => spans.some(([s, e]) => e > s && a < e && z > s);
  const edits = [];
  const headM = view.match(V2_HEADER_RE);
  if (headM) {
    const hit = findPriceDate(headM[0]);
    const r = hit && hit.monIdx >= 0 ? parenDateAfter(headM[0], hit) : null;
    if (!r && hit && notes && PAREN_DATEISH_RE.test(headM[0].slice(hit.index + hit.length)))
      notes.push('วันที่ทวนในวงเล็บ (v2): มีวงเล็บวันที่ต่อท้ายวันที่ราคา แต่อ่านไม่ออก — ไม่ได้เขียน (found:false)');
    if (r && r.monIdx >= 0) {
      const at = headM.index + r.index;
      // v1 เขียนหัวรายงานแบบมีวันเสมอ (parsePriceAge อ่านเฉพาะรูปมีวัน) — คงกติกาเดียวกัน
      const text = renderThaiDate(pd.day, pd.monIdx, pd.yearCE, r.isBE);
      if (!inTok(at, at + r.length) && (hitIs(r, prev) || hitIs(r, pd)) && text !== r.text) edits.push({ at, len: r.length, text, what: 'restate' });
    }
  }
  const discM = view.match(V2_DISC_RE);
  if (discM) for (const t of allDiscDates(discM[0])) {
    const at = discM.index + t.index;
    if (inTok(at, at + t.length)) continue;
    const text = renderThaiDate(pd.day, pd.monIdx, pd.yearCE, t.isBE, t.hasDay);
    if (text !== t.text) edits.push({ at, len: t.length, text, what: 'disc' });
  }
  return edits.sort((x, y) => y.at - x.at);
}
function v2DateTripwire(rendered, pd, iso) {
  const bad = [];
  const headM = rendered.match(V2_HEADER_RE);
  const hit = headM ? findPriceDate(headM[0]) : null;
  if (hit && hit.monIdx >= 0) {
    if (!hitIs(hit, pd)) bad.push(`header "${hit.text}"`);
    const r = parenDateAfter(headM[0], hit);
    if (r && !hitIs(r, pd)) bad.push(`วงเล็บทวนใน header "${r.text}"`);
  }
  const discM = rendered.match(V2_DISC_RE);
  if (discM) for (const t of allDiscDates(discM[0])) if (!hitIs(t, pd)) bad.push(`disclaimer "${t.text}"`);
  if (bad.length) throw new Error(`derivedPassV2: วันที่ราคาที่โชว์ ≠ values.priceDate ${iso} — ${bad.join(' · ')} (เขียนกลับไม่ได้)`);
}

// ---------- v2: prose ผูกราคา → token (healer ของ E44) — ระยะ 2 ส่วน F ----------
// ขอบเขต = **ใบใหม่เท่านั้น** (footer "ข้อมูล ณ" ≥ RV.PROSE_TOKEN_SINCE) ซึ่งเป็นเงื่อนไขเดียวกับที่ E44 ใช้ตัดสิน
// ⇒ ตัวตรวจกับตัวซ่อมมีขอบเขตเท่ากันเป๊ะ (กติกาเดียวกับ W19/W20) และคลังเก่า 908 ใบไม่ถูกแตะแม้แต่ไฟล์เดียววันนี้
// ★ ไฟล์ที่ไม่มี footer/อ่านวันที่ไม่ออก = ไม่ใช่ "ใบใหม่" → ไม่แตะ (เดาไม่ได้ก็ไม่เขียน)
function proseTokensIfNew(html, rd, sm) {
  const f = footerDate(html);
  if (!f || f.iso < RV.PROSE_TOKEN_SINCE) return { html, changes: [] };
  return RV.proseTokens(html, rd, sm);
}

// ---------- v2: pass derived บน view ที่ render แล้ว (token เป็นเจ้าของ) — ระยะ 2 ส่วน D ----------
// ทำไมไม่เรียก patchDerived บนต้นฉบับตรง ๆ: ตัวอ่านของมันต้องเห็นค่าที่ render (currencyOf อ่าน .px = "{{rd:px}}" → null ·
// ช่องผสม "~{{rd:analystTgt}} (-3%)" ต้องรู้ราคาเป้า) · วิธี: render token ทีละตัว → view + span ต่อ token →
// patchDerived(view) → keepMap(view, patched) → วาง token กลับที่ขอบที่ map ได้
//   · span ไม่ว่างที่ "คงเดิม" (intact) = อักขระของมันคงอยู่ครบ + ต่อเนื่อง **และไม่มีอักขระแทรกชิดขอบทั้งสองฝั่ง**
//     (ขอบซ้าย: before(s) === map[s] · ขอบขวา: after(e) === map[e-1]+1) → วาง token ตรงตำแหน่งนั้น
//     ★ เงื่อนไขขอบ (fix round 1 · F1): LCS เก็บ "326.57" ไว้ใน "1326.57" ได้ครบและต่อเนื่อง ⇒ ถ้าตรวจแค่ตัว span
//       ตัวอักษรที่แทรกชิดขอบจะถูกนับเป็น literal แล้ว **ติดกับ token** ("1{{rd:pxNum}}" · "~{{rd:baseEps}}5")
//       รอบราคาถัดไปเลขค้างนั้นเกาะค่าใหม่เงียบ ๆ · แทรกชิดขอบ = กำกวมว่าเป็นของ token หรือ literal ⇒ ไปทาง token ชนะ
//       (ลบชิดขอบโดยไม่แทรกอะไร = ไม่กำกวม ยังนับ intact — ผลลัพธ์เท่ากับทาง override ทุก byte แค่ไม่นับเป็น override)
//   · span ไม่ว่างที่ถูกแก้ = **token ชนะ**: ตัด [before(s), after(e)) ของ pv ทิ้ง (ค่าที่ pass เขียนทับ + ของที่แทรกชิดขอบ) นับ overridden
//     (ค่าที่ token ถือมาจาก values — JSON เป็นเจ้าของ · regex บน literal ไม่มีสิทธิ์เขียนทับ)
//   · span ว่าง (render = "" เช่น scnNote) **ไม่เคย override** (F3): ไม่มีอักขระของตัวเองให้ตัด ⇒ แทรก token ที่ before(s)
//     ไม่ทิ้งอักขระใดของ pv — literal ที่ pass แก้/แทรกชิด token ว่างต้องอยู่รอด (เดิมถูกกลืน เช่น "•"/"◦" หายทั้งตัว)
//   · ขอบซ้ายทุกทาง clamp ≥ pos (ตำแหน่งที่ประกอบไปแล้ว) — ช่วงกำกวมของ span ที่ override ก่อนหน้าอาจกินมาถึงขอบ
//     ของ token ถัดไปที่ชิดกัน (เดิม throw "ทับ token ก่อนหน้า" เมื่อ override ชิด {{rd:scnNote}})
// invariant (throw → patch-failed เห็นในคิว ไม่เงียบ): ลำดับ token ก่อน/หลังเหมือนกันทุกตัว · และเมื่อไม่มี override
// render(ผล) ต้องเท่ากับ view ที่ patch แล้วทุก byte (tripwire ของการวาง token ผิดที่แบบที่ F1 เจอ)
// วัดทั้งคลังในหน่วยความจำ (ราคา ×1.03/×0.97/×1.1 · 869 ใบที่ย้ายได้): gate ตก 2/2607 (v1 วันนี้ 28/2607)
// fix wave (final review ส่วน D · 14 ก.ย. 2569): + scnBasis ของไฟล์ส่งให้ patchDerived#7 (F2) + วันที่ literal/tripwire (F3 ข้างบน)
//   วัดซ้ำ: 869 ใบ × 10 ราคา gate ตก 0 · กริด 0.85–1.15 ทีละ 0.005 ตก 0 ใบ (เดิม 14) · เดิน 20 วัน ±2% ตก 0 (เดิม 11) · throw 0
const RD_TOKEN_SPLIT_RE = /(\{\{rd:[A-Za-z0-9]+\}\})/;
function derivedPassV2(html, price, opts) {
  const rd = RM.readReportData(html).data, sm = RM.readStockMeta(html);
  if (!RV.isV2(rd)) throw new Error('derivedPassV2: report-data ไม่ใช่ v2');
  const { prevPriceDate, ...passOpts } = opts || {};
  const parts = html.split(RD_TOKEN_SPLIT_RE);   // คู่ = ข้อความ · คี่ = token
  const tokens = parts.filter((_, i) => i % 2);
  const spans = [];
  let view = '';
  parts.forEach((part, i) => {
    if (i % 2 === 0) { view += part; return; }
    const r = RV.renderValues(part, rd, sm);
    spans.push([view.length, view.length + r.length, part]);
    view += r;
  });
  // fix wave F3: วันที่ literal (วงเล็บทวน · .disc ระดับเดือน) เขียนบน view ก่อน pass derived — keep-map พากลับพร้อมกัน
  const pd = RV.parseIso(rd.values.priceDate);
  const prev = prevPriceDate ? RV.parseIso(prevPriceDate) : null;
  let dated = view;
  const dateChanges = [];
  const notes = [];
  for (const e of v2DateEdits(view, spans, pd, prev, notes)) {
    dated = dated.slice(0, e.at) + e.text + dated.slice(e.at + e.len);
    dateChanges.push(`วันที่ ${e.what === 'restate' ? 'วงเล็บทวนใน header' : 'disclaimer'}: ${view.slice(e.at, e.at + e.len)} → ${e.text}`);
  }
  // fix round 1 finding 2/R2: cur มาจาก sm.currency (JSON, อ่านจาก `html` ต้นฉบับก่อน render — ไม่ใช่ view)
  //   ผ่าน RV.CUR_SYMBOL ตรง ๆ — ห้ามให้ patchDerived (ส่วน 8–10 ปันผล %/P-BV) ตกไปอ่าน .px ที่ view เพิ่ง render
  // fix wave F2: scnBasis มาจาก values ของไฟล์เอง (ห้ามรับจาก opts) — patchDerived#7 ใช้ฐานที่ประกาศแทนการอนุมาน
  const dv = patchDerived(dated, price, Object.assign({}, passOpts, { cur: RV.CUR_SYMBOL[sm.currency], scnBasis: rd.values.scnBasis || undefined }));
  const changes = dateChanges.concat(dv.changes);
  if (dv.html === view) { v2DateTripwire(view, pd, rd.values.priceDate); return { html, changes, overridden: 0, notes }; }
  const pv = dv.html;
  const map = keepMap(view, pv);
  // ขอบซ้าย/ขวาใน pv ของตำแหน่งแทรก i ใน view: หลังอักขระคงอยู่ตัวสุดท้ายก่อน i · ก่อนอักขระคงอยู่ตัวแรกตั้งแต่ i
  const before = (i) => { for (let j = i - 1; j >= 0; j--) if (map[j] >= 0) return map[j] + 1; return 0; };
  const after = (i) => { for (let j = i; j < view.length; j++) if (map[j] >= 0) return map[j]; return pv.length; };
  let out = '', pos = 0, overridden = 0;
  for (const [s, e, tok] of spans) {
    let ns, ne;
    if (e === s) {
      // span ว่าง: ไม่มีอะไรให้ตัด ไม่นับ override — แทรกที่ขอบซ้ายของช่องว่าง (อักขระที่แทรกตรงนั้นอยู่ต่อท้าย token)
      ns = ne = Math.max(before(s), pos);
    } else {
      let intact = map[s] >= 0 && before(s) === map[s] && after(e) === map[e - 1] + 1;
      for (let i = s + 1; intact && i < e; i++) if (map[i] !== map[i - 1] + 1) intact = false;
      if (intact) { ns = map[s]; ne = map[e - 1] + 1; }
      else { ns = Math.max(before(s), pos); ne = Math.max(after(e), ns); overridden++; }
    }
    out += pv.slice(pos, ns) + tok;
    pos = Math.max(pos, ne);
  }
  out += pv.slice(pos);
  const back = out.split(RD_TOKEN_SPLIT_RE).filter((_, i) => i % 2);
  if (back.length !== tokens.length || back.some((t, i) => t !== tokens[i]))
    throw new Error(`derivedPassV2: ลำดับ token หลังประกอบกลับไม่ตรงต้นฉบับ (${tokens.length} → ${back.length})`);
  const rendered = RV.renderValues(out, rd, sm);
  if (!overridden && rendered !== pv)
    throw new Error('derivedPassV2: ไม่มี override แต่ render(ผล) ≠ view ที่ patch แล้ว — วาง token ผิดที่');
  v2DateTripwire(rendered, pd, rd.values.priceDate);
  return { html: out, changes, overridden, notes };
}

// v2: กระจก stock-meta — ย้ายไปเป็นเจ้าของเดียวที่ tools/report-values.js (`RV.mirrorStockMeta` · fix wave F1/F4)
// เพื่อให้ tools/apply-edits.js เรียกตัวเดียวกันได้โดยไม่ require ไฟล์ cron · เขียนแค่ price/mos/upside/fairValue
// ★ ชื่อ mirrorStockMetaV2 คงไว้เป็น alias (self-test E-policy W22 อ้างผ่าน UP.mirrorStockMetaV2) · อาร์กิวเมนต์ที่ 2 เดิม
//   (stock-meta ก่อน patch) ถูกเมินโดยตั้งใจ — กระจกต้องเริ่มจาก stock-meta **หลัง** pass derived เสมอ (ห้ามย้อน pe/dividendYield)
function mirrorStockMetaV2(html) { return RV.mirrorStockMeta(html); }

// ---------- quarantine รายไฟล์ (WS2 ข้อ 1) ----------
// เดิม: patch 908 ไฟล์ → npm run verify ทั้งรีโป → ไฟล์เดียวตก = ทิ้ง patch ดีทั้งวัน (cron ล้ม 22–24 ส.ค. · 2 ก.ย. 69)
// ใหม่: ตรวจ gate ต่อไฟล์ทันทีหลัง patch — ตก = ไม่เขียนไฟล์นั้น + flag `patch-rejected` (คนอ่าน detail แล้วแก้) push ที่เหลือ
// ★ lazy require: test/check-reports.js require ไฟล์นี้ตอนโหลด (mosBand) — require กลับที่หัวไฟล์จะเป็น cycle
//   ที่ module.exports ของเรายังว่าง ⇒ mosBand undefined ใน gate
function gateAfterPatch(html, name) {
  const g = gateCheck(html, name);
  return { ok: g.ok, codes: g.codes, detail: g.detail };
}
// ตัวตรวจ gate ต่อไฟล์ตัวเดียวที่ทั้ง cron (gateAfterPatch) และ migrator (`migrate-v2.js --cron-diff` · ระยะ 2 ส่วน E Task 14a)
//   เรียกร่วมกัน — เดิม migrator มีสำเนาของตัวนี้ (expand + checkHtml) เพื่อ expand ครั้งเดียว ⇒ drift ได้ถ้าแก้ฝั่งเดียว
//   คืนผลของ gateAfterPatch ทุกช่องเดิม (ok/codes/detail — ลำดับ code ตามที่ error โผล่) + ของที่ migrator ใช้เพิ่ม
//   (expanded = หน้าที่ expand แล้วให้ใช้ต่อโดยไม่ expand ซ้ำ · warnings) — gateAfterPatch ตัดเหลือ 3 ช่องเดิม (พฤติกรรมเดิมเป๊ะ)
function gateCheck(html, name) {
  const { checkHtml } = require('../test/check-reports.js');
  const { expandReport } = require('../build.js');
  let expanded;
  try { expanded = expandReport(html); }
  catch (e) { return { ok: false, codes: ['EXPAND'], detail: `EXPAND expandReport: ${e.message}`.slice(0, 400), expanded: null, warnings: [] }; }
  // ★ ต้องส่ง source (ต้นฉบับก่อน expand) เสมอ — ระยะ 2 ส่วน F: E44 อ่าน ctx.source เพื่อดูว่า prose ยังเป็น literal ไหม
  //   ไม่ส่ง = ctx.source กลายเป็นหน้าที่ render แล้ว ⇒ token ทุกตัวหน้าตาเป็น literal ⇒ ใบใหม่ทุกใบตกทันที
  const r = checkHtml(expanded, name, { source: html });
  if (!r.errors.length) return { ok: true, codes: [], detail: '', expanded, warnings: r.warnings };
  const codes = [...new Set(r.errors.map((e) => e.id))];
  return { ok: false, codes, detail: r.errors.map((e) => `${e.id} ${e.msg}`).join(' ; ').slice(0, 400), expanded, warnings: r.warnings };
}

// ---------- flags ----------
// ไฟล์ไม่มี = รอบแรกจริง ๆ → คิวว่าง · **มีไฟล์แต่ parse ไม่ผ่าน = ล้มทั้งรอบ ห้ามคืน [] เงียบ ๆ**
// เพราะ mergeFlags(prev=[]) จะเขียนทับคิวทั้งใบตอน --write ⇒ คิวหายยกชุด รวม not-on-exchange ที่
// ถอนได้ 3 ทางเท่านั้น (TradingView เจอ ticker กลับมา · รายงานถูกลบ · --alive) — "ไฟล์เสีย/เขียนค้าง"
// ไม่ใช่หนึ่งในนั้น · แยกด้วย e.code: ENOENT = ไม่มีไฟล์ · JSON เสีย/อ่านไม่ได้ = มีไฟล์แต่เชื่อไม่ได้
function loadFlags(file = FLAGS) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new Error(`อ่าน ${file} ไม่ได้ (${e.message}) — ไฟล์เสีย/เขียนค้าง ยกเลิกรอบนี้ ไม่เขียนทับคิวด้วยของว่าง`);
  }
}

// เหตุผลที่เครื่องมืออื่นเป็นเจ้าของ (tools/dead-ticker-canary.js รายสัปดาห์) — cron ราคารายวัน
// ตรวจเรื่องนี้เองไม่ได้ ห้ามเคลียร์ทิ้งเวลาเห็นว่า "ตัวนี้ไม่มี freeze รอบนี้" ไม่งั้น canary เขียน
// flag คืนวันจันทร์ แล้วเช้าวันอังคารหายเกลี้ยง (หุ้นตายกลับไปเงียบเหมือนเดิม)
// ถอนได้ 3 ทาง: TradingView เจอ ticker กลับมา · รายงานถูกลบ · `--alive <SYM>` (ยืนยันด้วยมือ — ไม่ใช่ --force: SKILL สั่ง --force ทุก re-analysis)
// — ทั้งสามทางถอนที่ตัวเรียก (prevFlags) ก่อนถึง mergeFlags ตัวนี้จึงกันแค่การเคลียร์แบบเงียบ ๆ
const EXTERNAL_REASONS = DEAD_REASONS;   // not-on-exchange + ticker-renamed (tools/flag-reasons.js — เจ้าของเดียว)

// snapshot: flag ของ symbol ที่ประมวลรอบนี้ = ผลรอบนี้ (เคลียร์เองเมื่อหาย) · symbol นอกรอบ (--only) คงเดิม
function mergeFlags(prev, processed, newFlags) {
  // เวลาไทยเสมอ (CLAUDE.md §7) — ไฟล์เดียวกันนี้ถูกเขียนโดย dead-ticker-canary.js ด้วย ซึ่งใช้
  // Asia/Bangkok · ถ้าตัวนี้ใช้ UTC ตาราง "ตั้งแต่" ในคิวจะปนสองปฏิทิน (รันมือ 00:00-07:00 น. ไทย
  // จะได้วันที่ของเมื่อวาน = flag ดูเหมือนเกิดก่อนเหตุที่ทำให้เกิด)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const prevBy = new Map(prev.map((f) => [f.symbol, f]));
  const external = prev.filter((f) => processed.has(f.symbol) && EXTERNAL_REASONS.has(f.reason));
  const externalSyms = new Set(external.map((f) => f.symbol));
  const kept = prev.filter((f) => !processed.has(f.symbol));
  const fresh = newFlags.filter((f) => !externalSyms.has(f.symbol)).map((f) => {
    const old = prevBy.get(f.symbol);
    // ถามราคาไม่ได้ = ยังไม่ได้ประเมินใหม่ ⇒ เหตุผลเดิม (เช่นราคาห่างมาก) ต้องอยู่ต่อ ไม่ถูกทับด้วยเรื่องเครือข่าย
    if (f.reason === 'fetch-failed' && old && old.reason !== f.reason) return old;
    return { ...f, flaggedAt: old && old.reason === f.reason ? old.flaggedAt : today };
  });
  return kept.concat(external, fresh).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

// ★ RMW ของคิวใต้ lock — อ่าน "ไฟล์ล่าสุด" ก่อน merge ไม่ใช่ snapshot ตอนเริ่มรอบ (prevAll ใช้แค่ตัดสิน deadAlready
//   ระหว่าง loop) ⇒ flag ที่ canary/controller/worker --force เขียนระหว่าง loop fetch ~8 นาทีไม่ถูกทับหาย
//   (เคสจริง 12 ส.ค. 69: worker ขนานรัน --force แล้ว flag ที่เคลียร์แล้วฟื้น — เดิมแก้ด้วยกฎ "controller pre-patch
//   ทั้งชุด process เดียว + ห้าม worker รัน" ซึ่งอยู่ใน memory เท่านั้น · ตอนนี้โค้ดกัน lost-update ของ symbol
//   ที่รอบนี้ไม่ได้ประเมินเอง · symbol ที่รอบนี้ประเมินยังใช้ผลรอบนี้ตามนิยาม mergeFlags (worker --force
//   ระหว่าง cron sweep ยังถูกผลของ cron ทับได้))
function commitFlags(p) {
  const file = p.file || FLAGS;
  return withLock(file, () => {
    const latest = loadFlags(file);   // dry-run ก็อ่านล่าสุด — ให้ preview ตรงกับที่ --write จะเขียนจริง
    const prevFlags = latest.filter((f) => !((p.quietSyms.has(f.symbol) || p.aliveConfirmed.has(f.symbol)) && DEAD_REASONS.has(f.reason)));
    const merged = mergeFlags(prevFlags, p.evaluated, p.frozenAll.concat(p.failed.map((x) => ({ ...x, reportPrice: null, marketPrice: null, diffPct: null }))))
      .filter((f) => p.reportExists.has(String(f.symbol).toUpperCase()));
    if (p.write) writeJsonAtomic(file, JSON.stringify(merged, null, 2) + '\n');
    return merged;
  });
}

// ---------- commit body (log ถาวรต่อหุ้นใน git history) ----------
// บรรทัดต่อหุ้นที่เปลี่ยน + ตัวที่ freeze — workflow เอาไปต่อท้าย commit message (git commit -F)
function commitBody(updated, frozen) {
  const fmt = (x) => `${x.symbol} ${x.old} → ${x.new} (${x.diffPct > 0 ? '+' : ''}${x.diffPct}%)`;
  const lines = updated.map(fmt);
  if (frozen.length) {
    lines.push('');
    for (const f of frozen) lines.push(`freeze ${f.symbol} [${f.reason}]${f.marketPrice != null ? ` ${f.reportPrice} → ${f.marketPrice} (${f.diffPct > 0 ? '+' : ''}${f.diffPct}%)` : ''}`);
  }
  return lines.join('\n');
}

/** symbol ที่สั่งตรง ๆ (argv ที่ไม่ใช่ --flag) → Set ตัวพิมพ์ใหญ่ · ตัด path + .html/.json (สั่ง `zts.json` / `reports/zts.json`
 *  ต้องเจอใบ v3 ตัวนั้น (เข้าสาย v3 ของ main ตามปกติ) ไม่ใช่หลุดเป็น "ZTS.JSON" / "REPORTS/ZTS" แล้ว no-op เงียบ · canary ใช้ตัวเดียวกัน) */
const onlyFromArgv = (argv) => new Set(argv.filter((a) => !a.startsWith('--')).map((s) => path.basename(s).replace(/\.(html|json)$/i, '').toUpperCase()));
/** --heal-derived ที่ระบุ symbol ใบ v3 → ข้อความปฏิเสธ (main exit 1) · null = ไม่มี (ส่วนบริสุทธิ์ · Plan 3 R7)
 *  ใบ v3 ไม่มีค่า derive ค้างให้ซ่อม (ทุกค่าที่ผูกราคา compute ตอน build) — ปฏิเสธดัง ๆ ดีกว่า exit 0 เงียบ (บทเรียน #62) */
function healV3Refusal(only, isV3) {
  const hit = [...only].filter((s) => isV3(s));
  return hit.length ? `✗ ${hit.join(' ')} เป็นใบ v3 (reports/<SYM>.json) — --heal-derived ไม่มีอะไรให้ซ่อม: ค่าที่ derive จากราคาของใบ v3 compute ตอน build ทุกค่า (spec §7)` : null;
}

/** ด่านก่อนตัดสิน — v2 และ v3 ใช้ตัวเดียวกัน (ส่วนบริสุทธิ์ · Plan 3 R10: แยกออกจาก main ให้เทสเรียกตรง)
 *  'intraday' = ตลาดของตัวนั้นยังเปิด → ข้ามทั้งตัว **ก่อน** quotes.push และไม่เข้า evaluated (flag เดิมคงอยู่)
 *  'dead' = ติด not-on-exchange อยู่และไม่ได้สั่ง --alive → ข้าม patch (ผู้เรียก push quote ให้ canary ก่อนแล้ว)
 *  null = ไปต่อ · o = { allowIntraday, deadAlready: Set, alive, nowSec? } */
function preSkip(q, symbol, o) {
  if (!o.allowIntraday && isIntradayQuote({ marketTime: q.marketTime, regularStart: q.regularStart, regularEnd: q.regularEnd, nowSec: o.nowSec })) return 'intraday';
  if (o.deadAlready.has(symbol) && !o.alive) return 'dead';
  return null;
}
/** symbol ที่ "ตัดสินแล้วรอบนี้" = ทุกใบในรอบ (v2 + v3 · R7) ลบตัวที่ข้ามเพราะตลาดเปิด **และ** ใบ v3 ที่ quote เก่ากว่า priceDate
 *  — mergeFlags เคลียร์ flag ของ symbol ใน set นี้ที่ไม่มี freeze รอบนี้ (ใบ v3 ต้องอยู่ในนี้ ไม่งั้น flag เก่าของใบ v3 ไม่มีวันเคลียร์)
 *  stale = ใบ v3 ที่ planV3 คืน unchanged เพราะ feed ค้าง/ถอยหลัง (fix round final · T3-N1): ไม่ใช่ข้อมูลใหม่ = ยังไม่ได้ประเมินซ้ำ
 *  ⇒ flag ที่ค้างคิวอยู่ต้องคงไว้แบบเดียวกับตัว intraday (ไม่งั้น drift/flip ที่รอคนดูหายเงียบ + flaggedAt ถูกรีเซ็ต) */
const evaluatedOf = (entries, intraday, stale = []) => new Set(entries.map((e) => e.symbol).filter((s) => !intraday.includes(s) && !stale.includes(s)));

/** อ่านใบ v3 หนึ่งใบสำหรับ main (ส่วนแยกให้เทสเรียกตรง · fix round final · m3) → { doc } | { failed: แถว failed `no-stock-meta` }
 *  JSON เสีย **หรือ** parse ได้แต่ไม่มี market.px / market.priceDate / currency = ล้มรายใบ (ถัง "ล้ม" ของ v3-lane) ไม่ throw ออกจากลูป
 *  (เดิม `doc.market.px` อยู่นอก try ⇒ ไฟล์เดียวที่ขาด market ทำทั้งรอบ exit 1 — ไม่มีราคา v2/v3 ใบไหนถูกเขียนคืนนั้น) */
function readV3Doc(fp, symbol) {
  try {
    const doc = IO.read(fp);
    const m = doc && typeof doc === 'object' ? doc.market : null;
    if (!m || typeof m !== 'object' || !Number.isFinite(m.px) || typeof m.priceDate !== 'string' || !doc.currency)
      throw new Error('ไฟล์ไม่ครบ — ไม่มี market.px / market.priceDate / currency (แก้ด้วย report.js export → save)');
    return { doc };
  } catch (err) { return { failed: { symbol, reason: 'no-stock-meta', detail: `v3 JSON อ่านไม่ได้: ${err.message}`.slice(0, 300) } }; }
}

/** กราฟของรอบนี้ (v2 + v3 ใช้ร่วม): รายเดือนจาก quote → ไม่พอจุด (ประวัติสั้น/Yahoo ล้างประวัติ — เคส BK) = ยิงรายสัปดาห์
 *  → ยังไม่ได้ = data null (price-only บนกราฟเดิม) · คืน bars/gmtoffset ชุดที่สร้างกราฟด้วย — detectMixedBasis ต้องตรวจ "ซีรีส์ที่ใช้จริง"
 *  (ย้ายออกจาก main ทุก byte เดิม — Plan 3 R10) */
async function chartFor(symbol, currency, q) {
  try { return { data: buildChartData(q.bars, q.price, q.gmtoffset), src: '1mo', bars: q.bars, gmtoffset: q.gmtoffset }; }
  catch (e1) {
    if (q.historical) return { data: null, src: 'old-chart', bars: [], gmtoffset: q.gmtoffset };
    try {
      const qw = await fetchChart(toYahooSymbol(symbol, currency), 0, '1wk');
      await sleep(FETCH_DELAY_MS);
      return { data: buildChartData(qw.bars, q.price, qw.gmtoffset), src: '1wk', bars: qw.bars, gmtoffset: qw.gmtoffset };
    } catch (e2) { return { data: null, src: 'old-chart', bars: [], gmtoffset: q.gmtoffset }; }
  }
}

/** สาย v3 ต่อใบ (ส่วนบริสุทธิ์ · spec §7 · Plan 3 R4/R5/R6/R10) — ตัดสินจาก doc เดิม + quote + กราฟของรอบนี้ ไม่แตะดิสก์
 *  chart = ผลของ chartFor ({ data|null, src, bars, gmtoffset }) · opts = { force, seeds, today?, nowSec? }
 *  คืน { kind: 'unchanged'|'freeze'|'write', symbol, priceDate, reportPrice, marketPrice, diffPct, chartSrc, stale?, quoteDate?, reason?, detail?, next?, view?, warnings?, forced? }
 *  ลำดับ: ลายเซ็นใบเดิม (E50 ห้าม force) → gate ใบเดิม (ต้อง compute ได้จึงรู้ FV) → quote เก่ากว่า priceDate = unchanged (R5 · M1)
 *        → decide() บน FV จาก view (FV ไม่ขึ้นกับราคา = คำตอบเดียวกับ v2) → วันเดียวกันราคาเท่าเดิม = unchanged (R5 · ICC) → bad-chart (--force = price-only) → marketFromQuote → gate ใบใหม่ในหน่วยความจำ
 *        (ตก = patch-rejected ไม่เขียน · --force ผ่านได้เฉพาะเมื่อไม่มี E50/E51 — R6) */
function planV3(prev, q, chart, opts) {
  const o = opts || {};
  const { checkDoc } = require('../test/check-v3.js');   // lazy: check-v3 → check-reports → ไฟล์นี้ = cycle ตอนโหลด
  const reportPrice = prev.market.px, marketPrice = round(q.price, 2);
  const diffPct = reportPrice > 0 && Number.isFinite(q.price) ? round((q.price - reportPrice) / reportPrice * 100, 1) : null;
  const base = { symbol: prev.symbol, priceDate: prev.market.priceDate, reportPrice, marketPrice, diffPct, chartSrc: chart ? chart.src : 'old-chart' };
  const reject = (detail) => ({ ...base, kind: 'freeze', reason: 'patch-rejected', detail });
  const errText = (errs) => errs.map((x) => `${x.id} ${x.msg}`).join(' ; ').slice(0, 300);
  if (!IO.verifySig(prev)) return reject('E50 (ค้างก่อน patch) — ลายเซ็นไม่ตรงเนื้อไฟล์ (แก้นอก io.js) · cron ไม่เซ็นทับงานแก้มือ · แก้ด้วย report.js export → save');
  const gOpt = { seeds: o.seeds, today: o.today };
  const pre = checkDoc(prev, gOpt);
  const preCodes = [...new Set(pre.errors.map((x) => x.id))];
  if (!pre.view) return reject(`${preCodes.join(',')} (ค้างก่อน patch) — ${errText(pre.errors)}`);
  // R5: ไม่มี session ใหม่ = ไม่เขียน ไม่ flag (fix round 1 · M1) · (a) ไม่ล้าง flag ที่ค้างด้วย (fix round final · T3-N1)
  //   (a) วันตลาดของ quote **ก่อน** market.priceDate = feed ค้าง/ถอยหลัง ไม่ใช่ข้อมูลใหม่ → unchanged ไม่ว่าราคาจะต่างแค่ไหน
  //       (priceDate ห้ามถอยหลัง · เช็คก่อน decide() ⇒ feed ค้างไม่สร้าง flag drift/flip/currency)
  //   (b) วันเดียวกัน + ราคาเท่าเดิม (หุ้นสภาพคล่องต่ำ — ICC) → unchanged · วันเดียวกันราคาต่าง = เขียน (ตลาดเปิดถูกกันที่ preSkip แล้ว)
  //   stale: true = บอก main ให้ตัดใบนี้ออกจาก evaluated (flag ที่ค้างคงไว้เหมือนตัว intraday — T3-N1) · (b) ไม่ติด stale = ประเมินแล้วจริง
  const qDate = MK.quoteDate(q);
  if (qDate < prev.market.priceDate && !o.replaceIntraday)
    return { ...base, kind: 'unchanged', stale: true, quoteDate: qDate };
  const d = decide({ oldPrice: reportPrice, newPrice: q.price, fv: pre.view.rd.fv, currencyOk: currencyMatches(q.currency, prev.currency), force: !!o.force });
  if (d.freeze) return { ...base, kind: 'freeze', reason: d.freeze };
  // ราคา+วันเดิม: เขียนได้กรณีเดียว = กราฟรายเดือนที่เก็บไว้ไม่ตรงแหล่ง (ซ่อมเดือนเลื่อน/จุดขาด) · นอกนั้นคง unchanged และไม่สร้าง flag
  const sameQuote = qDate === prev.market.priceDate && marketPrice === reportPrice;
  const sameChart = () => JSON.stringify(chart.data) === JSON.stringify(prev.market.chart.data);
  if (sameQuote && (!chart || chart.src !== '1mo' || !Array.isArray(chart.data) || chart.data.length < 2 || sameChart())) return { ...base, kind: 'unchanged' };
  let priceOnly = false;
  const basis = detectMixedBasis({ bars: chart ? chart.bars : [], low: q.week52Low, high: q.week52High, gmtoffset: chart ? chart.gmtoffset : q.gmtoffset, nowSec: o.nowSec });
  // KYCCF's OTC feed still mixes pre-split bars and a pre-split 52w high after its 5:1 split.
  // Use the verified post-split report as a cross-check until the feed returns a consistent chart.
  const verifiedKeyenceRange = prev.symbol === 'KYCCF' && prev.market.priceDate >= '2026-11-19' ? prev.market.range52w : null;
  const keyenceMixed = verifiedKeyenceRange && (q.week52High > verifiedKeyenceRange.hi * 2 ||
    detectMixedBasis({ bars: chart ? chart.bars : [], low: verifiedKeyenceRange.lo / 2, high: verifiedKeyenceRange.hi * 2, nowSec: o.nowSec }).mixed);
  if (sameQuote && (keyenceMixed || basis.mixed)) return { ...base, kind: 'unchanged' };
  if (keyenceMixed) {
    priceOnly = true;
    base.chartSrc = 'old-chart(KYCCF-split)';
  } else if (basis.mixed) {
    if (!o.force) return { ...base, kind: 'freeze', reason: 'bad-chart', detail: basis.text };
    priceOnly = true; base.chartSrc = 'old-chart(bad-chart)';   // --force: ประทับราคา/วันที่ได้ แต่ห้ามเขียนกราฟจากซีรีส์ผสมสองฐาน
  }
  let market;
  // The latest quote's range helps detect a split but can include trades after a historical close.
  const marketQuote = q.historical || keyenceMixed ? { ...q, week52Low: null, week52High: null } : q;
  try { market = MK.marketFromQuote(prev.market, marketQuote, chart ? chart.data : null, { priceOnly }); }
  catch (e) { return { ...base, kind: 'freeze', reason: 'patch-failed', detail: e.message }; }
  const { _sig, ...rest } = prev;
  const unsigned = { ...rest, market };
  const next = { ...unsigned, _sig: IO.sign(unsigned) };
  const g = checkDoc(next, gOpt);
  const codes = [...new Set(g.errors.map((x) => x.id))];
  let forced = null;
  if (sameQuote && codes.length) return { ...base, kind: 'unchanged' };
  if (codes.length) {
    const preExisting = codes.every((c) => preCodes.includes(c));
    const detail = `${codes.join(',')}${preExisting ? ' (ค้างก่อน patch)' : ' (patch ทำให้ตก)'} — ${errText(g.errors)}`;
    if (!o.force || codes.some((c) => c === 'E50' || c === 'E51')) return reject(detail);
    if (o.strictGate) return { ...reject(detail), strictGate: codes };   // Plan 4b I-1: --force ข้าม decide() ได้ แต่ไม่ข้าม gate
    forced = detail;
  }
  return { ...base, kind: 'write', next, view: g.view, warnings: g.warnings, forced, drift: d.drift };
}

/** ผลของ planV3 → ดิสก์ + บรรทัด log (Plan 3 R1/R10) · write จริงผ่าน IO.writeMarket (gate ซ้ำใต้ lock เดียว)
 *  opts = { write, seeds, today?, force, strictGate? (Plan 4b — gate ตก = ไม่เขียนแม้ --force) } · คืน { kind, line, flag? (แถว price-flags รูปเดียวกับ v2), row? (บรรทัด commit body) }
 *  เขียนไม่สำเร็จ = freeze ไม่ throw — ไฟล์เดิมทุก byte: gate ใต้ lock ตก (err.codes · รวมไฟล์ถูกแก้มือระหว่างรอบ = E50) = patch-rejected
 *    · throw อื่น (ไฟล์หาย/JSON เสีย/รอ lock เกิน/checkDoc throw) = patch-failed (plumbing) */
function applyV3(file, plan, opts) {
  const o = opts || {};
  const S = String(plan.symbol).padEnd(10);
  const pct = (x) => (x == null ? '-' : `${x > 0 ? '+' : ''}${x}%`);
  const flagOf = (p) => ({ symbol: p.symbol, reason: p.reason, ...(p.detail ? { detail: p.detail } : {}), reportPrice: p.reportPrice, marketPrice: p.marketPrice, diffPct: p.diffPct });
  if (plan.kind === 'unchanged' && plan.stale)
    return { kind: 'unchanged', stale: true, line: `= ${S} v3 quote เก่ากว่า priceDate (${plan.quoteDate} < ${plan.priceDate}) — feed ค้าง ไม่เขียน · flag ที่ค้างคงไว้` };
  if (plan.kind === 'unchanged') return { kind: 'unchanged', line: `= ${S} v3 ไม่มี session ใหม่ — ${plan.reportPrice} @${plan.priceDate} เท่าเดิม ไม่เขียน` };
  const strictLine = (codes) => `⚠ ${plan.symbol}: gate ตก (${codes.join(',')}) · --strict-gate ไม่เขียน`;
  if (plan.kind === 'freeze' && plan.strictGate) return { kind: 'freeze', flag: flagOf(plan), line: strictLine(plan.strictGate) };
  if (plan.kind === 'freeze') {
    const tail = plan.detail ? `${plan.detail.slice(0, 160)} — ไม่เขียนไฟล์` : `${plan.reportPrice} → ${plan.marketPrice} (${pct(plan.diffPct)})`;
    return { kind: 'freeze', flag: flagOf(plan), line: `❄ ${S} freeze [${plan.reason}] ${tail}` };
  }
  if (o.write) {
    try { IO.writeMarket(file, plan.next.market, { seeds: o.seeds, today: o.today, force: o.force && !o.strictGate }); }   // --strict-gate: gate ใต้ lock ไม่ force
    catch (e) {
      // throw ที่ไม่มี .codes = ไม่ใช่ gate (ไฟล์หาย/JSON เสีย/checkDoc throw/รอ lock เกิน) = plumbing → patch-failed (bucket เดิมของ v2)
      //   ไม่ใช่ patch-rejected — คิว triage ต้องไม่ส่งงาน plumbing ไปให้ agent re-analysis
      if (!Array.isArray(e.codes)) {
        const pf = { ...plan, reason: 'patch-failed', detail: String(e.message).slice(0, 400) };
        return { kind: 'freeze', flag: flagOf(pf), line: `⚠ ${S} patch fail (v3) ตอนเขียน — ${String(e.message).slice(0, 160)} · ไม่เขียนไฟล์` };
      }
      const p = { ...plan, reason: 'patch-rejected', detail: `${e.codes.join(',')} (ตอนเขียนใต้ lock) — ${e.message}`.slice(0, 400) };
      if (o.strictGate && o.force && !e.codes.some((c) => c === 'E50' || c === 'E51')) return { kind: 'freeze', flag: flagOf(p), line: strictLine(e.codes) };
      return { kind: 'freeze', flag: flagOf(p), line: `❄ ${S} freeze [patch-rejected] ตอนเขียน — ${e.message.slice(0, 160)} · ไม่เขียนไฟล์` };
    }
  }
  const mos = plan.view && plan.view.sm ? plan.view.sm.mos : '?';
  return {
    kind: 'write', row: { symbol: plan.symbol, old: plan.reportPrice, new: plan.marketPrice, diffPct: plan.diffPct },
    line: `${o.write ? '✓' : '·'} ${S} ${plan.reportPrice} → ${plan.marketPrice} (${pct(plan.diffPct)}) · v3 market @${plan.next.market.priceDate} · MOS ${mos}%`
      + `${plan.chartSrc !== '1mo' ? ` · chart:${plan.chartSrc}` : ''}${plan.forced ? ` · ⚠ --force เขียนทั้งที่ gate ตก ${plan.forced.slice(0, 120)} — npm run verify จะไม่ผ่านจนกว่าจะแก้` : ''}`,
  };
}
/** ผลของ applyV3 → ถังนับของบรรทัด v3-lane: patch-failed (plumbing) = 'fail' ไม่ใช่ 'freeze' (fix round 1 · M3) */
const v3BucketOf = (r) => (r.kind === 'freeze' && r.flag && r.flag.reason === 'patch-failed' ? 'fail' : r.kind);
/** บรรทัดสรุปสาย v3 ต่อรอบ — token คงที่ `v3-lane: N` ให้ grep ใน log ของ Actions (แทน `v3-skipped: N` ของ P4 · ใช้ตรวจ R11 f)
 *  ทุกถังรวมกัน = N เสมอ (M3): อัปเดต + ไม่เปลี่ยน + freeze + ล้ม (fetch-failed / JSON อ่านไม่ได้ / patch-failed) + ข้ามเพราะตลาดเปิด + ข้าม not-on-exchange */
const v3LaneLine = (c) => `ℹ v3-lane: ${c.n} ใบ · อัปเดต ${c.write} · ไม่เปลี่ยน ${c.unchanged} · freeze ${c.freeze} · ล้ม ${c.fail || 0} · ข้ามเพราะตลาดเปิด ${c.intraday} · ข้าม not-on-exchange ${c.dead}`;

// ---------- main ----------
// ---------- โหมดซ่อมค่าที่ derive จากราคา (one-off / หลัง migrate) ----------
// ใช้ "ราคาที่พิมพ์อยู่ในไฟล์แล้ว" เป็นตัวตั้ง — ไม่ยิง Yahoo เลย ⇒ รันกลาง session ได้ ไม่ชน intraday guard
// และไม่เปลี่ยนราคา/วันที่/กราฟ (แตะเฉพาะค่าที่คำนวณจากของที่พิมพ์ไว้แล้ว: P/E · stock-meta.pe · % ของราคาเป้า · Market Cap/P/S · หมวด 6
// · ปันผล % + stock-meta.dividendYield · P/BV)
//   node tools/update-prices.js --heal-derived              # dry-run ทั้งคลัง
//   node tools/update-prices.js --heal-derived --write      # เขียนจริง (การ์ด + stock-meta เท่านั้น)
//   node tools/update-prices.js --heal-derived --prose --write   # + % ของราคาเป้าที่เขียนในย่อหน้า (ต้องรีวิว diff)
// ★ หลังเขียน: npm run build → node tools/preserve-dates.js → npm run build (คืนวันที่ "อัปเดตล่าสุด" เดิม —
//   ซ่อมค่า derive ไม่ใช่ re-analysis จึงห้ามดันทั้งคลังขึ้นหน้าแรก)
// ★ รายไฟล์ try/catch (fix round 1 · F6): ทาง v2 (derivedPassV2/keepMap/renderValues) throw ได้ — เดิมไฟล์เดียว throw
//   = ทั้งรอบ --heal-derived ล้มกลางคลัง · ตอนนี้พิมพ์ "⛔ <ไฟล์> <ข้อความ>" แล้วไปต่อ · สรุปนับจำนวน · exit ≠ 0 เมื่อมีตัวล้ม
//   (opts.dir = โฟลเดอร์รายงาน สำหรับเทส · คืน { touched, total, failed } ให้ main ตั้ง exit code)
function healDerived(opts) {
  const dir = opts.dir || REPORTS;
  // ใบ v2 + v3 ผ่าน report-source (Plan 3 · R7 · ปิด residue #49) — ใบ v3 ไม่มีค่า derive ค้างให้ซ่อม (compute ตอน build) ⇒ ข้ามพร้อมบรรทัดนับ
  const all = RS.list(dir).filter((e) => !opts.only.size || opts.only.has(e.symbol.toUpperCase()));
  const v3Skipped = all.filter((e) => e.v3).length;
  const files = all.filter((e) => !e.v3).map((e) => e.name);
  if (v3Skipped) console.log(`ℹ heal-derived ข้าม ${v3Skipped} ใบ v3 (ค่าที่ derive จากราคาของใบ v3 compute ตอน build — ไม่มีอะไรให้ซ่อม)`);
  let touched = 0, total = 0, noPrice = 0;
  const failed = [];
  for (const f of files) {
    const fp = path.join(dir, f);
    try {
      const html = fs.readFileSync(fp, 'utf8');
      const rdH = (RM.readReportData(html) || {}).data;
      let px, r;
      if (RV.isV2(rdH)) {
        // v2: ราคาตัวตั้ง = values.px (header เป็น {{rd:px}}) · pass เดียวกับ cron (derivedPassV2) + กระจก stock-meta
        px = rdH.values && rdH.values.px;
        if (!(px > 0)) { noPrice++; continue; }
        const smH = RM.readStockMeta(html);
        if (!smH) { noPrice++; continue; }
        // E44 (ระยะ 2 ส่วน F): --heal-derived เป็นทางที่คน (worker/controller) ใช้เคลียร์ E44 ตอนเขียนใบใหม่
        //   ขอบเขต/ลำดับเดียวกับ cron (proseTokensIfNew ก่อน pass derived) — ไม่มีราคาใหม่ให้เขียน ตัวตั้งคือ values.px เดิม
        const pt = proseTokensIfNew(html, rdH, smH);
        const p2 = derivedPassV2(pt.html, px, { prose: opts.prose });
        const mirrored = RV.mirrorStockMeta(p2.html);
        // fix wave M7: ซ่อมที่กระจกอย่างเดียว (pass ไม่เปลี่ยนอะไร แต่ stock-meta.price/mos/upside/fairValue ไม่ตรง values/fv)
        //   ต้องนับว่า "แตะ" ด้วย — เดิมนับเฉพาะ changes ของ pass ⇒ BBL fairValue ×1.2 (E30/E31) ถูกข้ามเงียบ ไม่เขียน
        const smM = RM.readStockMeta(mirrored);
        const mirrorLine = mirrored !== p2.html ? [`stock-meta กระจก ${RV.MIRROR_KEYS.filter((k) => smH[k] !== smM[k]).map((k) => `${k} ${smH[k]} → ${smM[k]}`).join(' · ')} (จาก values.px/fv)`] : [];
        r = { html: mirrored, changes: pt.changes.concat(p2.changes, p2.overridden ? [`token ชนะ ${p2.overridden} span`] : [], mirrorLine), v2: true };
      } else {
        // ราคาที่ใช้เป็นตัวตั้ง = ราคาใน header (.px) — ตัวเดียวกับที่ gate ใช้เทียบ (E41/E42) ไม่ใช่ stock-meta
        const hp = RM.readHeaderPrice(html);
        px = hp ? hp.price : null;
        if (!(px > 0)) { noPrice++; continue; }
        r = patchDerived(html, px, { prose: opts.prose });
      }
      // v2: ตัดสินจาก html เปลี่ยนจริง (รวมกระจกล้วน — M7) · v1: เดิมทุก byte (ต้องมี changes และ html เปลี่ยน)
      if (r.v2 ? r.html === html : (!r.changes.length || r.html === html)) continue;
      touched++; total += r.changes.length;
      console.log(`${opts.write ? '✎' : '·'} ${f.replace(/\.html$/i, '').padEnd(10)} ราคา ${px}`);
      for (const c of r.changes) console.log(`    ${c}`);
      if (opts.write) {
        const g = gateAfterPatch(r.html, f);
        if (!g.ok) { console.log(`    ⛔ ไม่เขียน — gate ตก ${g.codes.join(',')} (${g.detail.slice(0, 120)})`); continue; }
        fs.writeFileSync(fp, r.html);
      }
    } catch (e) {
      failed.push(f);
      console.log(`⛔ ${f} ${e.message}`);
    }
  }
  console.log('\n' + '─'.repeat(50));
  console.log(`heal-derived: ${touched}/${files.length} ไฟล์มีค่าค้าง • แก้ ${total} จุด${opts.prose ? ' (รวม prose)' : ''}${noPrice ? ` • ข้าม ${noPrice} ไฟล์ (อ่านราคาไม่ได้)` : ''}${failed.length ? ` • ⛔ ล้ม ${failed.length} ไฟล์` : ''}`);
  if (!opts.write) console.log('(dry-run — ใส่ --write เพื่อเขียนจริง)');
  console.log('');
  return { touched, total, failed };
}

async function main() {
  const WRITE = process.argv.includes('--write');
  const FORCE = process.argv.includes('--force');
  const STRICT_GATE = process.argv.includes('--strict-gate');   // Plan 4b I-1 — สาย v3 เท่านั้น (preflight ของคิว)
  const ALIVE = process.argv.includes('--alive');
  // --force/--alive ข้าม guard ให้เองด้วย: SKILL สั่ง --force ทุกรอบ re-analysis (STEP 1/5B/5C) และ
  // เจ้าของรีโปทำงานตอนเย็นไทย = กลาง session US ⇒ ถ้า guard คุมทางนั้นด้วย "วิเคราะห์ <US SYM>"
  // ตอนเย็นจะเลิกประทับราคาเงียบ ๆ ทุกครั้ง · ทั้งสอง flag บังคับระบุ SYMBOL + มีคน/agent ยืนยันแล้ว
  const CLOSED = process.argv.includes('--closed') || !!process.env.PRICE_SNAPSHOT;
  const ALLOW_INTRADAY = !CLOSED && (process.argv.includes('--allow-intraday') || FORCE || ALIVE);
  const ONLY = onlyFromArgv(process.argv.slice(2));
  // โหมดซ่อมค่าที่ derive จากราคา — คนละทางเดินกับ cron (ไม่ fetch ไม่แตะราคา/วันที่/กราฟ/คิว flags)
  if (process.argv.includes('--heal-derived')) {
    // Plan 3 (R7): ระบุใบ v3 ตรง ๆ = exit 1 (ไม่มีอะไรให้ซ่อม — ห้าม exit 0 เงียบ) · sweep ข้ามใบ v3 พร้อมบรรทัดนับ (ใน healDerived)
    const refusal = healV3Refusal(ONLY, (s) => RS.kindOf(s, REPORTS) === 'v3');
    if (refusal) { console.error(refusal); process.exitCode = 1; return; }
    const h = healDerived({ write: WRITE, prose: process.argv.includes('--prose'), only: ONLY });
    if (h.failed.length) process.exitCode = 1;   // ไฟล์ที่ล้มต้องไม่ผ่านเงียบ (CI/คนสั่งเห็นจาก exit code)
    return;
  }
  if (FORCE && !ONLY.size) { console.error('✗ --force ต้องระบุ SYMBOL ชัด ๆ (กันข้าม freeze ทั้งรีโป)'); process.exit(1); }
  if (ALIVE && !ONLY.size) { console.error('✗ --alive ต้องระบุ SYMBOL ชัด ๆ (ปลด not-on-exchange ทั้งรีโปคือลบหลักฐานหุ้นตายทิ้ง)'); process.exit(1); }

  // ใบ v2 + v3 (Plan 3 · R7 · ปิด residue #49): เจ้าของเดียวของ "ไฟล์ไหนคือรายงาน" = report-source (throw เมื่อหุ้นเดียวมีทั้งสองไฟล์)
  const entries = RS.list(REPORTS).filter((e) => !ONLY.size || ONLY.has(e.symbol.toUpperCase()));
  const started = Number(process.env.PRICE_JOB_TIME || Date.now());
  const cron = CLOSED ? CronData.start(process.env.PRICE_SNAPSHOT,
    started, process.env.PRICE_MARKET || 'all', !ONLY.size) : null;
  const SEEDS = JSON.parse(fs.readFileSync(SEEDS_FILE, 'utf8'));
  const v3n = { n: 0, write: 0, unchanged: 0, freeze: 0, fail: 0, intraday: 0, dead: 0 };   // บรรทัด v3-lane ท้ายรอบ (ถังรวม = n — M3)

  const updated = [], skipped = [], frozen = [], failed = [], intraday = [], staleV3 = [];   // staleV3 = ใบ v3 ที่ quote เก่ากว่า priceDate (ไม่เข้า evaluated — T3-N1)
  const quotes = [];   // ทุกตัวที่ fetch สำเร็จ (รวมตัวที่ freeze) — ป้อน detectStaleQuotes หลังจบลูป
  // อ่าน flags 2 ครั้งโดยตั้งใจ (WS4): snapshot นี้ใช้แค่ตัดสิน deadAlready ระหว่าง loop fetch ~8 นาที —
  // ส่วนที่ merge/เขียนคิวจริงอ่าน "ไฟล์ล่าสุด" ใต้ lock ใน commitFlags ท้ายรอบ ⇒ flag ที่ canary/controller
  // เขียนคั่นกลางไม่ถูก snapshot เก่าทับ (ห้ามเปลี่ยน commitFlags กลับมาใช้ prevAll)
  const prevAll = loadFlags();
  // หุ้นที่รอบก่อน (cron หรือ canary รายสัปดาห์) ยืนยันแล้วว่าไม่อยู่บนกระดาน → ไม่ patch อีก
  // ticker-renamed ที่ symbol-map ชี้ไป ticker ผู้สืบทอดแล้ว = แก้แล้ว → patch ต่อ + ปลด flag รอบนี้เลย (ไม่ต้องรอ canary วันจันทร์/--alive)
  const renameFixed = new Set(prevAll.filter(renameResolved).map((f) => f.symbol));
  for (const s of renameFixed) console.log(`↻ ${s.padEnd(10)} ticker-renamed → symbol-map ชี้ผู้สืบทอดแล้ว — patch ต่อแล้วปลด flag`);
  const deadAlready = new Set(prevAll.filter((f) => DEAD_REASONS.has(f.reason) && !renameFixed.has(f.symbol)).map((f) => f.symbol));
  // --alive = ผู้ใช้ยืนยันด้วยมือว่ายังอยู่บนกระดาน → patch ต่อได้ + ปลด flag (ทางออกของเคส "mapping
  // เพี้ยน" ที่เดิมไม่มีเลยนอกจากแก้ price-flags.json มือ) · ปลดจริงหลังจบลูปเฉพาะตัวที่ไม่ล้ม plumbing
  const aliveAsserted = new Set(ALIVE ? entries.map((e) => e.symbol) : []);   // v2 + v3 (Plan 3 · R7)
  for (const e of entries) if (renameFixed.has(e.symbol)) aliveAsserted.add(e.symbol);   // ปลดเหมือน --alive (ยังกันด้วย plumbingFail ข้างล่าง)
  let consecFails = 0;
  const deferred = [];

  for (const ent of entries) {
    const symbol = ent.symbol, f = ent.name;
    const fp = path.join(REPORTS, f);
    // ใบ v3 (Plan 3 · spec §7): อ่านผ่าน io.js · สกุล/ราคาเดิม = doc.currency / market.px · JSON เสีย/ไม่มี market·currency = failed `no-stock-meta`
    //   (bucket PLUMBING เดิม — ไม่เพิ่ม reason ใหม่ให้ triage) · ใบ v2: stock-meta เหมือนเดิม
    let html = null, sm = null, doc = null;
    if (ent.v3) {
      v3n.n++;
      const rv = readV3Doc(fp, symbol);   // JSON เสีย / ไม่มี market·currency = ล้มรายใบ ไม่ล้มทั้งรอบ (m3)
      if (rv.failed) { v3n.fail++; failed.push(rv.failed); continue; }
      doc = rv.doc;
    } else {
      html = fs.readFileSync(fp, 'utf8');
      sm = RM.readStockMeta(html);
      if (!sm) { failed.push({ symbol, reason: 'no-stock-meta' }); continue; }
    }
    const currency = ent.v3 ? doc.currency : sm.currency;
    // v2: ราคาในรายงาน = values.px (เจ้าของ) ไม่ใช่กระจก sm.price (fix wave M8 — กระจกค้างได้ เช่นหลัง apply-edits แก้ values.px)
    //   ใช้ทั้ง decide (drift/MOS-flip) และ reportPrice/diffPct ใน log/flag · v1 = sm.price เดิมทุก byte · v3 = market.px
    const reportPrice = ent.v3 ? doc.market.px : pxOf(html, sm);

    const market = PSessions.marketOf(currency), ticker = toYahooSymbol(symbol, currency);
    const coverage = cron?.counts[market];
    if (cron && (!coverage || coverage.already || (coverage.pending && !coverage.pending.has(symbol)) ||
        (deadAlready.has(symbol) && !ALIVE))) {
      if (coverage) coverage.excluded++;
      deferred.push(symbol);
      if (ent.v3) v3n.unchanged++;
      continue;
    }
    let q;
    try {
      if (cron) {
        const fetch = async (interval) => {
          const row = await fetchChart(ticker, 0, interval);
          await sleep(FETCH_DELAY_MS);
          return row;
        };
        const result = await CronData.acquire(cron, { ticker, market, fetch, isIntraday: isIntradayQuote });
        q = result.quote;
        if (!q) {
          const observed = result.observed;
          coverage.missing.push(symbol);
          const bad = CronData.badQuote(observed, currency);
          if (bad) frozen.push({ symbol, reason: bad, detail: `${observed.currency} ${observed.price}`, reportPrice, marketPrice: null, diffPct: null });
          else deferred.push(symbol);
          if (Number.isFinite(observed.marketTime) && observed.currency === currency &&
              PSessions.dateAt(market, observed.marketTime) < coverage.expected) {
            quotes.push({ symbol, currency, marketTime: observed.marketTime, gmtoffset: observed.gmtoffset,
              reportPrice, marketPrice: round(observed.price, 2), diffPct: null });
          }
          if (ent.v3) v3n.unchanged++;
          console.warn(`⚠ ${symbol} closing price unavailable for ${coverage.expected}`);
          consecFails = 0;
          continue;
        }
        coverage.received++;
      } else {
        q = await fetchChart(ticker);
        await sleep(FETCH_DELAY_MS);
      }
      consecFails = 0;
    } catch (e) {
      if (coverage) coverage.missing.push(symbol);
      frozen.push({ symbol, reason: 'fetch-failed', detail: e.message, reportPrice, marketPrice: null, diffPct: null });
      if (ent.v3) v3n.fail++;   // M3: ถัง "ล้ม" ของบรรทัด v3-lane
      console.log(`⚠ ${symbol.padEnd(10)} fetch fail: ${e.message}`);
      // ยกเลิกทั้งรอบเมื่อพังติดกันครบเกณฑ์ — ยิงต่อได้แต่จะได้ flag fetch-failed ผิด ๆ ทั้งรีโป
      // และ retry backoff ของ fetchChart กินงบ job จนหมดก่อนถึงตัวสุดท้าย (เช็คตรงนี้ = จับ outage
      // ที่เริ่มตอนไหนของรอบก็ได้ ไม่ใช่แค่ 20 ตัวแรกแบบยามเดิม)
      if (++consecFails >= ABORT_CONSEC_FAILS) {
        console.error(`✗ fetch พังติดกัน ${consecFails} ตัว (ล่าสุด ${symbol}) — น่าจะโดน rate-limit/ต้นทางล่ม ยกเลิกทั้งรอบ`);
        if (cron) CronData.finish(cron, false, process.env.GITHUB_STEP_SUMMARY);
        process.exit(2);
      }
      continue;
    }

    // ตลาดของตัวนี้ยังเปิด → ราคาเป็น intraday ไม่ใช่ราคาปิด: ข้ามทั้งตัว **ก่อน** quotes.push
    // เจตนา 2 อย่างของการ push ทีหลัง: (1) ไม่เอา session ที่ยังเดินอยู่ไปเป็น cohort ให้ detectStaleQuotes
    // — ตอนตลาดเปิด marketTime ของตัวที่เทรดจะนำหน้าตัวสภาพคล่องต่ำที่ยังไม่มี tick วันนี้ = FP ยกแผง
    // (รันมือกลาง session cohort จะเหลือ < STALE_MIN_COHORT เอง → ไม่วัด = ถูกต้อง)
    // (2) ไม่ freeze/ไม่เขียน flag เพราะยังไม่ได้ "ตัดสิน" อะไร — แค่เลื่อนไปรอบที่มีราคาปิดจริง
    // ★ Plan 3: ด่านนี้ + ด่าน not-on-exchange = preSkip ตัวเดียวทั้งสองสาย (ส่วนบริสุทธิ์ที่เทสเรียกตรง)
    const skip = preSkip(q, symbol, { allowIntraday: CLOSED || ALLOW_INTRADAY, deadAlready, alive: ALIVE });
    if (skip === 'intraday') {
      intraday.push(symbol);
      if (ent.v3) v3n.intraday++;
      console.log(`⏳ ${symbol.padEnd(10)} ข้าม — ตลาดยังเปิด (session ปิด ${new Date(q.regularEnd * 1000).toISOString().slice(11, 16)} UTC) ราคา ${round(q.price, 2)} เป็น intraday ไม่ใช่ราคาปิด · ต้องการจริงใช้ --allow-intraday`);
      continue;
    }

    // ── สาย v3 (Plan 3 · spec §7): market.* อย่างเดียว · ตัดสิน = planV3 (บริสุทธิ์) · เขียน = applyV3 → IO.writeMarket ──
    //   ไม่มี patchDerived/summaryPlan/scenarioPlan/yieldPlan/derivedPassV2/keepMap/proseTokensIfNew/mirrorStockMetaV2 — ค่าที่ derive จากราคา compute ตอน build
    if (ent.v3) {
      const diffPct = reportPrice > 0 ? round((q.price - reportPrice) / reportPrice * 100, 1) : null;
      quotes.push({ symbol, currency: q.currency || currency, marketTime: q.marketTime, gmtoffset: q.gmtoffset, reportPrice, marketPrice: round(q.price, 2), diffPct });
      if (skip === 'dead') {
        skipped.push(symbol); v3n.dead++;
        console.log(`⏸ ${symbol.padEnd(10)} ข้าม patch — ติด flag not-on-exchange อยู่ (ยืนยัน/ลบรายงาน · ถ้ายังเทรดจริงใช้ --alive)`);
        continue;
      }
      if (deadAlready.has(symbol)) console.log(`↻ ${symbol.padEnd(10)} --alive ทับ flag not-on-exchange — patch ต่อแล้วปลด flag (ยืนยันด้วยมือแล้ว)`);
      let r;
      try {
        const chart = await chartFor(symbol, currency, q);
        // Targeted analysis prep may repair an old report stamped with today's intraday price.
        // Autonomous runs and replays never regress a report's price date.
        const replaceIntraday = CLOSED && FORCE && STRICT_GATE && ONLY.size &&
          doc.market.priceDate === PSessions.dateAt(market, started / 1000) && doc.market.priceDate > coverage.expected;
        r = applyV3(fp, planV3(doc, await arbitrate52w(symbol, currency, q, chart), chart,
          { force: FORCE, strictGate: STRICT_GATE, seeds: SEEDS, replaceIntraday }),
        { write: WRITE, seeds: SEEDS, force: FORCE, strictGate: STRICT_GATE });
      }
      catch (e) {   // compute/render ที่ throw นอกเหนือ gate = plumbing (เหมือน patch-failed ของ v2) — ไม่ล้มทั้งรอบ
        r = { kind: 'freeze', flag: { symbol, reason: 'patch-failed', detail: e.message, reportPrice, marketPrice: round(q.price, 2), diffPct }, line: `⚠ ${symbol.padEnd(10)} patch fail (v3): ${e.message}` };
      }
      v3n[v3BucketOf(r)]++;
      if (coverage && r.kind === 'write') coverage.updated++;
      if (coverage && r.kind === 'freeze') coverage.frozen++;
      if (r.kind === 'write') updated.push(r.row);
      else if (r.kind === 'freeze') frozen.push(r.flag);
      else { skipped.push(symbol); if (r.stale) staleV3.push(symbol); }
      console.log(r.line);
      continue;
    }

    const d = decide({
      // v2: FV เจ้าของเดียว = report-data.fv (stock-meta.fairValue เป็นกระจก) · ราคา = pxOf (values.px บน v2)
      oldPrice: reportPrice, newPrice: q.price, fv: fvOf(html, sm),
      currencyOk: currencyMatches(q.currency, sm.currency),
      force: FORCE,
    });
    const diffPct = reportPrice > 0 ? round((q.price - reportPrice) / reportPrice * 100, 1) : null; // ราคาในรายงาน ≤ 0 (corrupt) → null ไม่ให้ Infinity/NaN ซ่อน magnitude ใน triage
    // เก็บก่อนแยกทาง freeze/patch — canary ต้องเห็นทุกตัวที่ fetch ได้ ไม่ใช่แค่ตัวที่ patch
    quotes.push({
      symbol, currency: q.currency || sm.currency, marketTime: q.marketTime, gmtoffset: q.gmtoffset,
      reportPrice, marketPrice: round(q.price, 2), diffPct,
    });

    // หุ้นที่ยืนยันแล้วว่าไม่อยู่บนกระดาน: หยุด patch ทันที — ราคาเป็น no-op จริง แต่ **หน้าต่างกราฟ 1 ปี
    // เลื่อนทุกครั้งที่ข้ามเดือน** ⇒ ป้าย % รอบปี/สี/chart.data ถูกเขียนใหม่แล้ว push ขึ้นเว็บได้เรื่อย ๆ
    // ทั้งที่หุ้นไม่ได้เทรด (เคสจริง BPP: ป้ายจะพลิก +47% → −6%) · ยัง fetch ไว้เพื่อให้ canary เห็น
    // ว่ามันกลับมาเทรดหรือยัง (กลับมา = TradingView เจอ ticker → ถอน flag → รอบหน้า patch ต่อเอง)
    // ★ เงื่อนไขคือ --alive ไม่ใช่ --force: SKILL สั่ง --force เป็นคำสั่งประจำของ re-analysis ทุกครั้ง
    // (STEP 1/5B/5C) ⇒ ถ้าผูกกับ --force แค่สั่ง "วิเคราะห์ X" ตามปกติก็ patch หุ้นตายจากราคาค้างของ
    // Yahoo แล้วลบ flag ทิ้งเงียบ ๆ = จุดบอด EA/BPP กลับมาทางประตูหลัง
    if (skip === 'dead') {
      skipped.push(symbol);
      console.log(`⏸ ${symbol.padEnd(10)} ข้าม patch — ติด flag not-on-exchange อยู่ (ยืนยัน/ลบรายงาน · ถ้ายังเทรดจริงใช้ --alive)`);
      continue;
    }
    if (deadAlready.has(symbol)) console.log(`↻ ${symbol.padEnd(10)} --alive ทับ flag not-on-exchange — patch ต่อแล้วปลด flag (ยืนยันด้วยมือแล้ว)`);

    if (d.freeze) {
      frozen.push({ symbol, reason: d.freeze, reportPrice, marketPrice: round(q.price, 2), diffPct });
      console.log(`❄ ${symbol.padEnd(10)} freeze [${d.freeze}] ${reportPrice} → ${round(q.price, 2)} (${diffPct > 0 ? '+' : ''}${diffPct}%)`);
      continue;
    }

    // วันที่ราคา = วันของ regularMarketTime ตาม tz ตลาด (วันหยุดได้วันปิดล่าสุดจริง ไม่โกงวันที่)
    const md = new Date((q.marketTime + q.gmtoffset) * 1000);
    const dateParts = { day: md.getUTCDate(), monIdx: md.getUTCMonth(), yearCE: md.getUTCFullYear() };

    // เดือนไม่พอจุด (ประวัติสั้น/Yahoo ล้างประวัติ — เคส BK) → ลองรายสัปดาห์ → ยังไม่ได้ = null ให้ patchReport ใช้กราฟเดิม+จุดท้ายใหม่
    // (Plan 3: ย้ายเป็น chartFor ทุก byte เดิม — สาย v3 ใช้ตัวเดียวกัน · ต้องรู้ว่า "bars ชุดไหนสร้างกราฟนี้" เพื่อตรวจฐานราคาต่อ)
    let { data: chartData, src: chartSrc, bars: chartBars, gmtoffset: chartGmt } = await chartFor(symbol, sm.currency, q);

    // ซีรีส์ต้นทางผสมสองฐาน (split ที่ Yahoo ยังไม่ปรับย้อนหลัง) → **ห้ามเขียนกราฟนี้ลงไฟล์**
    // ไม่ใช่เกณฑ์เชิงนโยบายแบบ drift/mos-flip แต่เป็น "ข้อมูลต้นทางไม่สมประกอบ" เหมือน bad-price
    // ⇒ freeze ทั้งตัวเพื่อกันไม่ให้ patch ทับกราฟที่คนแก้ถูกไว้แล้ว (เคส MNST: drift ~0 ⇒ ไม่มียามตัวอื่นจับได้เลย)
    const q52 = await arbitrate52w(symbol, sm.currency, q, { bars: chartBars });   // สมมาตรกับสาย v3 (ใบ v2 = 0 ใบ แต่ทางยังอยู่)
    const basis = detectMixedBasis({ bars: chartBars, low: q52.week52Low, high: q52.week52High, gmtoffset: chartGmt });
    if (basis.mixed) {
      // --force = re-analysis ที่ agent ยืนยัน cross-source แล้ว: ยอมให้ประทับ "ราคา/วันที่" ต่อได้
      // แต่ยัง **ห้ามเขียนกราฟจากซีรีส์นี้** → chartData = null = ทาง price-only ที่คงกราฟเดิมในไฟล์
      // (SKILL STEP 1 สั่ง `--write --force <SYM>` เป็นคำสั่งประจำ ถ้า hard-block ทางนี้ UPDATE จะทำต่อไม่ได้เลย)
      if (!FORCE) {
        frozen.push({ symbol, reason: 'bad-chart', detail: basis.text, reportPrice, marketPrice: round(q.price, 2), diffPct });
        console.log(`❄ ${symbol.padEnd(10)} freeze [bad-chart] ${basis.text}`);
        continue;
      }
      chartData = null; chartSrc = 'old-chart(bad-chart)';
      console.log(`⚠ ${symbol.padEnd(10)} bad-chart + --force → ประทับเฉพาะราคา/วันที่ คงกราฟเดิมในไฟล์ · ${basis.text}`);
    }

    try {
      const r = patchReport(html, { newPrice: q.price, dateParts, chartData });
      if (!r.changed) { skipped.push(symbol); continue; }
      const g = gateAfterPatch(r.html, f);
      if (!g.ok) {
        // ค้างอยู่ก่อน patch ไหม (รหัสเดียวกันยิงบนไฟล์เดิม) — บอกคนอ่านว่าเป็นหนี้เก่า ไม่ใช่ patch ทำพัง
        const pre = gateAfterPatch(html, f);
        const preExisting = !pre.ok && g.codes.every((c) => pre.codes.includes(c));
        if (FORCE) {
          // re-analysis/controller สั่งเอง: เขียนต่อ (verify ก่อน push จะจับ) แต่ต้องเห็นชัด ๆ ไม่ใช่เงียบ
          console.log(`⚠ ${symbol.padEnd(10)} gate ตก ${g.codes.join(',')}${preExisting ? ' (ค้างอยู่ก่อน patch)' : ''} — --force เขียนต่อ แต่ npm run verify จะไม่ผ่านจนกว่าจะแก้`);
        } else {
          frozen.push({ symbol, reason: 'patch-rejected', detail: `${g.codes.join(',')}${preExisting ? ' (ค้างก่อน patch)' : ' (patch ทำให้ตก)'} — ${g.detail}`, reportPrice, marketPrice: round(q.price, 2), diffPct });
          console.log(`❄ ${symbol.padEnd(10)} freeze [patch-rejected] ${g.codes.join(',')}${preExisting ? ' (ค้างอยู่ก่อนแล้ว)' : ''} — ไม่เขียนไฟล์`);
          continue;
        }
      }
      if (WRITE) fs.writeFileSync(fp, r.html);
      updated.push({ symbol, old: reportPrice, new: round(q.price, 2), diffPct });
      console.log(`${WRITE ? '✓' : '·'} ${symbol.padEnd(10)} ${reportPrice} → ${round(q.price, 2)} (${diffPct > 0 ? '+' : ''}${diffPct}%) · ${r.chg.text} · MOS ${r.mos}%${chartSrc !== '1mo' ? ` · chart:${chartSrc}` : ''}${r.notes && r.notes.length ? ` · ⚠ ${r.notes.join(' · ')}` : ''}`);
    } catch (e) {
      frozen.push({ symbol, reason: 'patch-failed', detail: e.message, reportPrice, marketPrice: round(q.price, 2), diffPct });
      console.log(`⚠ ${symbol.padEnd(10)} patch fail: ${e.message}`);
    }
  }

  // quote ค้าง → **ถาม TradingView ยืนยันก่อน** ห้าม flag จาก timestamp เพียว ๆ (ดูคอมเมนต์
  // detectStaleQuotes: หุ้นสภาพคล่องต่ำหน้าตาเหมือนหุ้นตาย — วัดแล้ว FP 99/248 วันถ้า flag ตรง ๆ)
  const { kept: candidates, over } = capByCohort(detectStaleQuotes(quotes), quotes);
  for (const o of over)
    console.log(`⚠ quote ค้าง ${o.count} ตัวใน cohort ${o.cohort} เกินเพดาน ${o.cap} — ถือว่าการวัดเพี้ยน (ไม่ใช่หุ้นตายยกแผง) ไม่ถาม TradingView ไม่ flag`);
  let deadConfirmed = [], quietSyms = new Set();
  if (candidates.length) {
    try {
      const tvCache = loadTickerCache();   // ticker ที่ canary resolve ไว้แล้ว → ยิงตัวเดียวแทนทุกกระดาน
      const probeMap = new Map(candidates.map((c) =>
        [c.symbol, tvCandidates(c.symbol, c.cohort, { cached: tvCache[c.symbol.toUpperCase()] })]));
      const controls = controlTickers(candidates);
      const rows = await scanTickers([...new Set([...[...probeMap.values()].flat(), ...controls])]);
      const unverified = unverifiedCohorts(candidates, rows);
      for (const co of unverified)
        console.log(`⚠ cohort ${co}: control ticker ไม่ตอบเลย — scanner โดนบล็อก/เปลี่ยนโครง (หรือ cohort นี้ไม่มี control) ไม่ flag cohort นี้รอบนี้`);
      const verified = candidates.filter((c) => !unverified.has(c.cohort));
      if (!verified.length) throw new Error('ไม่มี cohort ไหนยืนยันได้เลย — ไม่ flag ทั้งรอบ');
      const res = classifyStale(verified, rows, probeMap);
      deadConfirmed = res.dead;
      // ตัวที่ TradingView ไม่พบ: ISIN เดิมไปโผล่ ticker ใหม่ไหม (เปลี่ยนชื่อ ≠ เพิกถอน — THCOM→GST) · ล้ม = คง not-on-exchange
      if (deadConfirmed.length) {
        const cohortOf = new Map(verified.map((c) => [c.symbol, c.cohort]));
        const succ = await resolveSuccessors(deadConfirmed.map((d) => ({ symbol: d.symbol, currency: cohortOf.get(d.symbol), candidates: probeMap.get(d.symbol) || [] })), loadIsinCache());
        deadConfirmed = deadConfirmed.map((d) => (succ.has(d.symbol)
          ? deadFlag({ symbol: d.symbol, reportPrice: d.reportPrice }, succ.get(d.symbol), { missedSessions: d.missedSessions })
          : d));
        // พยานที่สอง (กฎเดียวกับ canary): TradingView ไม่มีข้อมูล แต่ StockAnalysis ยังมีราคาซื้อขายล่าสุด = ไม่ใช่หุ้นตาย
        const trading = await confirmTrading(deadConfirmed.filter((d) => d.reason === NOT_ON_EXCHANGE).map((d) => ({ symbol: d.symbol, currency: cohortOf.get(d.symbol) })));
        for (const d of deadConfirmed) if (trading.has(d.symbol)) res.quiet.push({ ...d, ticker: `StockAnalysis (ซื้อขาย ${trading.get(d.symbol).date})` });
        deadConfirmed = deadConfirmed.filter((d) => !trading.has(d.symbol));
      }
      quietSyms = new Set(res.quiet.map((q) => q.symbol));
      for (const q of res.quiet)
        console.log(`· ${q.symbol.padEnd(10)} quote ค้าง ${q.missedSessions} session แต่ ${q.ticker} ยังอยู่บนกระดาน = ไม่มีคนเทรด ไม่ใช่หุ้นตาย`);
      for (const d of deadConfirmed)
        console.log(d.reason === 'ticker-renamed'
          ? `↪ ${d.symbol.padEnd(10)} quote ค้าง ${d.missedSessions} session · ticker เดิมหาย แต่ ${d.detail} → flag ticker-renamed (แก้ symbol-map ห้ามลบ)`
          : `☠ ${d.symbol.padEnd(10)} quote ค้าง ${d.missedSessions} session + TradingView ไม่พบ ticker → flag not-on-exchange (ยืนยันด้วยมือก่อนลบ)`);
    } catch (e) {
      console.log(`⚠ ถาม TradingView ไม่สำเร็จ (${e.message}) — ไม่ flag รอบนี้ ปล่อย canary รายสัปดาห์จัดการ · candidate: ${candidates.map((c) => c.symbol).join(', ')}`);
    }
  }
  // ถอน not-on-exchange เดิมทิ้ง (ไม่ค้างคิวตลอด) เมื่อ TradingView เจอ ticker กลับมา หรือผู้ใช้ยืนยันด้วย --alive
  // --alive ปลดเฉพาะตัวที่รอบนี้ไม่ได้ล้มแบบ plumbing — net error ระหว่างรัน --alive ไม่ควรแปลง flag
  // "ยืนยันเพิกถอนแล้วลบรายงาน" ให้กลายเป็น fetch-failed = "plumbing ไม่ใช้ agent" โดยไม่มีหลักฐานว่ายังเป็น
  const plumbingFail = new Set([...failed.map((x) => x.symbol),
    ...frozen.filter((f) => f.reason === 'fetch-failed' || f.reason === 'patch-failed').map((f) => f.symbol)]);
  const aliveConfirmed = new Set([...aliveAsserted].filter((s) => !plumbingFail.has(s)));
  for (const s of aliveAsserted) if (plumbingFail.has(s)) console.log(`⚠ ${s.padEnd(10)} --alive แต่รอบนี้ล้มแบบ plumbing — คง flag ${NOT_ON_EXCHANGE}/ticker-renamed ไว้ก่อน (ยังไม่มีหลักฐานว่ายังเทรด)`);
  const deadSyms = new Set(deadConfirmed.map((f) => f.symbol));
  const frozenAll = frozen.filter((f) => !deadSyms.has(f.symbol)).concat(deadConfirmed);

  // เขียน flags (เฉพาะ --write — dry-run ไม่ทิ้งร่องรอย) · flag ของรายงานที่ถูกลบแล้ว (หุ้นเพิกถอน) ตัดทิ้ง — ไม่งั้นค้างในคิวตลอด
  const reportExists = RS.symbols(REPORTS);   // ใบ v2 + v3 — flag ของใบ .json ต้องไม่ถูกตัดทิ้ง (Plan 2b)
  // ★ processed = ตัวที่ "ตัดสินแล้วรอบนี้" ต้อง **หักตัวที่ข้ามเพราะตลาดเปิด** ออก — mergeFlags เคลียร์
  // flag ของทุก symbol ใน processed ที่ไม่มี freeze รอบนี้ ⇒ ถ้าใส่ตัว intraday เข้าไปด้วย การรันมือ
  // กลาง session จะล้าง drift/mos-flip ที่ค้างคิวอยู่ทิ้งทั้งที่ยังไม่ได้ประเมินซ้ำเลย (คิวหายเงียบ)
  // ใบ v3 quote เก่า = ยังไม่ได้ประเมิน (T3-N1) — ยกเว้นตัวที่ canary ยืนยันตาย: ถือว่าตัดสินแล้ว ไม่งั้น mergeFlags
  // เก็บ flag เดิมไว้ **และ** เพิ่ม not-on-exchange = 2 แถวใน symbol เดียว (re-review R1 — หุ้นเพิกถอนเสิร์ฟ quote ค้าง จึงเข้าทางนี้ได้จริง)
  const evaluated = evaluatedOf(entries, intraday, [...staleV3, ...deferred].filter((s) => !deadSyms.has(s)));
  const flags = commitFlags({ write: WRITE, evaluated, frozenAll, failed, quietSyms, aliveConfirmed, reportExists });

  // log ต่อหุ้นสำหรับ commit body (ถาวรใน git history — Actions log หายใน ~90 วัน)
  if (WRITE && process.env.PRICE_COMMIT_BODY)
    fs.writeFileSync(process.env.PRICE_COMMIT_BODY, commitBody(updated, frozenAll) + '\n');

  const line = `${WRITE ? 'เขียนแล้ว' : '[dry-run]'} อัปเดต ${updated.length} · ไม่เปลี่ยน ${skipped.length}${intraday.length ? ` · ข้ามเพราะตลาดเปิด ${intraday.length}` : ''} · freeze ${frozenAll.length}${deadConfirmed.length ? ` (ในนั้น not-on-exchange ${deadConfirmed.length})` : ''} · error ${failed.length} (ทั้งหมด ${entries.length})`;
  console.log('\n' + line);
  if (v3n.n) console.log(v3LaneLine(v3n));
  if (process.env.GITHUB_STEP_SUMMARY) {
    let mdOut = `## Price refresh\n${line}\n${v3n.n ? `${v3LaneLine(v3n)}\n` : ''}`;
    if (flags.length) {
      mdOut += `\n### ⚠️ Flags รอ re-analysis (${flags.length})\n| Symbol | เหตุผล | ราคาในรายงาน | ราคาตลาด | ต่าง | ตั้งแต่ |\n|---|---|---|---|---|---|\n`;
      for (const x of flags) mdOut += `| ${x.symbol} | ${x.reason} | ${x.reportPrice ?? '-'} | ${x.marketPrice ?? '-'} | ${x.diffPct != null ? x.diffPct + '%' : '-'} | ${x.flaggedAt} |\n`;
    }
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, mdOut);
  }
  if (cron) CronData.finish(cron, WRITE, process.env.GITHUB_STEP_SUMMARY);
  if (!WRITE) console.log('ใส่ --write เพื่อเขียนจริง');
}

// fv สำหรับ decide(): v2 อ่าน report-data.fv · v1 (หรืออ่าน report-data ไม่ได้) = stock-meta.fairValue เดิม
function fvOf(html, sm) {
  const r = RM.readReportData(html);
  return r && RV.isV2(r.data) ? r.data.fv : sm.fairValue;
}
// ราคาในรายงานสำหรับ decide()/log/flag (fix wave M8): v2 อ่าน report-data.values.px (เจ้าของ) · v1 (หรืออ่านไม่ได้) = stock-meta.price เดิม
function pxOf(html, sm) {
  const r = RM.readReportData(html);
  return r && RV.isV2(r.data) && r.data.values && Number.isFinite(r.data.values.px) ? r.data.values.px : sm.price;
}

module.exports = { withListingBar, firstRealBar, pick52w, arbitrate52w, onlyFromArgv, healV3Refusal, preSkip, evaluatedOf, readV3Doc, chartFor, planV3, applyV3, v3BucketOf, v3LaneLine, derivedPassV2, proseTokensIfNew, mirrorStockMetaV2, healDerived, fvOf, pxOf, mosBand, fmtPrice, fmtLike, toYahooSymbol, fetchChart, buildChartData, niceBounds, annualChg, decide, currencyMatches, isIntradayQuote, detectMixedBasis, detectStaleQuotes, missedSessions, probeCap, capByCohort, controlTickers, unverifiedCohorts, classifyStale, patchReport, gateAfterPatch, gateCheck, mergeFlags, commitFlags, styledRD, commitBody, THAI_MONTHS, MOS_FLIP_DEADBAND_PP };

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
