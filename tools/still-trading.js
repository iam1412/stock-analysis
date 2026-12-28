'use strict';
/**
 * still-trading.js — พยานที่สองก่อนติดธง not-on-exchange (28 ธ.ค. 2569 · เคสจริง DUSIT)
 *
 * TradingView ไม่มี SET:DUSIT ทั้งที่หุ้นยังซื้อขายทุกวัน ⇒ canary ติดธง "สงสัยเพิกถอน" ผิด แล้ว cron หยุดอัปเดตราคา
 * และธงกลับมาใหม่ทุกวันจันทร์ · ถาม StockAnalysis เฉพาะตัวที่ TradingView ไม่พบ **และ** ไม่มีผู้สืบทอดจาก ISIN
 *
 * นับว่ายังเทรดต่อเมื่อครบทุกข้อ (ขาดข้อเดียว / ถามไม่สำเร็จ = ติดธงตามเดิม):
 *   หน้าเป็นของ ticker เดิม (เปลี่ยนชื่อแล้วต้นทางตอบ redirect ไม่ใช่ data) · state = normal และไม่ archived ·
 *   ราคา > 0 · วันซื้อขายล่าสุดห่างรอบปิดล่าสุดไม่เกิน MAX_SESSIONS
 * ห้ามใช้ Yahoo เป็นพยาน: มันเสิร์ฟราคาค้างของหุ้นที่ตายแล้ว และผูก ticker เก่ากับบริษัทใหม่เอง (THCOM→GST)
 */
const { latestClosed, marketOf } = require('./price-sessions.js');

const MAX_SESSIONS = 5;   // หนึ่งสัปดาห์ซื้อขาย = รอบของ canary: หุ้นที่เพิ่งเพิกถอนรอดได้อย่างมากรอบเดียว
const MAX_ASK = 25;       // ปกติมี 0-3 ตัว · มากกว่านี้ = มีอย่างอื่นผิด ไม่ไล่ยิงทั้งรีโป
const TIMEOUT_MS = 20000;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

/** payload ของหน้าหุ้น StockAnalysis → { date, price, state, archived } | null เมื่อไม่ใช่หน้าหุ้น เช่น redirect (บริสุทธิ์) */
function readQuote(json) {
  if (!json || json.type === 'redirect' || !Array.isArray(json.nodes)) return null;
  let quote = null, info = null;
  for (const node of json.nodes) {
    const arr = node && node.data;
    if (!Array.isArray(arr)) continue;
    for (const o of arr) {
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
      if (!quote && 'p' in o && 'td' in o && 'h52' in o) quote = { price: arr[o.p], date: arr[o.td] };
      if (!info && 'state' in o && 'archived' in o) info = { state: arr[o.state], archived: arr[o.archived] };
    }
  }
  return quote && info ? { ...quote, ...info } : null;
}

/** จำนวนรอบซื้อขายที่ปิดไปแล้วหลังวันที่ `date` · เกิน MAX_SESSIONS หยุดนับ (บริสุทธิ์) */
function sessionsSince(market, date, now) {
  let n = 0, day = latestClosed(market, now);
  while (day > date && n <= MAX_SESSIONS) {
    n++;
    day = latestClosed(market, Date.parse(`${day}T06:00:00Z`));   // 06:00 UTC = ก่อนปิดของวันนั้นทั้งสองตลาด → ได้วันก่อนหน้า
  }
  return n;
}

function isTrading(q, market, now) {
  return !!q && q.state === 'normal' && q.archived === false && Number(q.price) > 0
    && /^\d{4}-\d{2}-\d{2}$/.test(q.date || '')
    && Date.parse(q.date) <= now + 86400000
    && sessionsSince(market, q.date, now) <= MAX_SESSIONS;
}

/** dead = [{ symbol, currency }] → Map symbol → { date, price } เฉพาะตัวที่ยืนยันได้ว่ายังเทรด · ไม่โยน error */
async function confirmTrading(dead, deps = {}) {
  const { fetch: doFetch = fetch, now = Date.now() } = deps;
  const { saBases } = require('./fetch-fundamentals.js');   // require ตอนรัน: ไฟล์นั้น require update-prices → canary → ไฟล์นี้
  const { withRetry } = require('./dead-ticker-canary.js');
  const out = new Map();
  if (dead.length > MAX_ASK) {
    console.log(`⚠ TradingView ไม่พบ ${dead.length} ตัว เกินเพดาน ${MAX_ASK} — ไม่ถาม StockAnalysis`);
    return out;
  }
  for (const d of dead) {
    const market = marketOf(d.currency);
    if (!market) continue;
    for (const base of saBases(d.symbol, market === 'TH')) {
      try {
        const q = await withRetry(async () => {   // สะดุดชั่วขณะ = ธงผิดค้างทั้งสัปดาห์ จึงลองซ้ำ · 404 = คำตอบ ไม่ลองซ้ำ
          const r = await doFetch(`https://stockanalysis.com/${base}/__data.json`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
          if (r.status === 404) return null;
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return readQuote(JSON.parse(await r.text()));
        }, deps);
        if (isTrading(q, market, now)) { out.set(d.symbol, { date: q.date, price: q.price }); break; }
      } catch (e) {
        console.log(`· ${d.symbol}: ถาม StockAnalysis ไม่สำเร็จ (${e.message}) — ไม่นับเป็นหลักฐานว่ายังเทรด`);
      }
    }
  }
  return out;
}

module.exports = { MAX_SESSIONS, MAX_ASK, readQuote, sessionsSince, isTrading, confirmTrading };
