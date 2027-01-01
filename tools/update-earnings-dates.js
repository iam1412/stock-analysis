#!/usr/bin/env node
'use strict';
/**
 * update-earnings-dates.js — วันประกาศงบครั้งถัดไปต่อหุ้น สำหรับหน้า /all/today และ /all/my
 *   node tools/update-earnings-dates.js   → tools/earnings-dates.json { checked, d: { SYM: 'YYYY-MM-DD' }, tv: [SYM, …], past, miss? }
 *     past = วันประกาศงบที่ผ่านมาแล้วครั้งล่าสุด (ไม่เกิน PAST วัน) ใช้เลือกหุ้นที่ต้องดึงงบใหม่ใน tools/refresh-financials.js · miss = ถามไม่สำเร็จติดกันกี่รอบ
 *     หุ้นไทยมีวันที่น้อยกว่า TH_FLOOR = ต้นทางมีปัญหา: เก็บวันเดิมที่ยังไม่ถึง เผยแพร่หุ้นสหรัฐ แล้วแจ้งเตือน
 *
 * ★ คนละไฟล์กับ earnings-calendar.json โดยตั้งใจ: ไฟล์นั้นมีผลต่อคิววิเคราะห์ (triage) และยังไม่เปิดใช้เพราะ
 *   หุ้นไทยมีวันที่น้อย (docs/price-refresh.md) · ไฟล์นี้ใช้แสดงผลอย่างเดียว ไม่มีวันที่ = ไม่แสดง ไม่เดา
 * วันที่มาจากปฏิทินของ Yahoo ซึ่งบางส่วนเป็นวันประมาณการ — หน้าเว็บจึงต้องบอกว่าอาจเลื่อน
 * หุ้นไทยที่ Yahoo ไม่มีวันที่ เติมจาก TradingView (คำขอเดียวทั้งตลาด) · รายชื่อใน `tv` = วันคาดการณ์ หน้าเว็บกำกับไว้
 *   TradingView ล้ม = ใช้วันเดิมของกลุ่มนั้นต่อ ไม่ทำให้ทั้งรอบล้ม
 * exit 0 = เขียนแล้ว · 1 = ได้ข้อมูลไม่พอ ไม่เขียน (ของเดิมอยู่ต่อ)
 */
const fs = require('fs');
const path = require('path');
const CR = require('./ci-report.js');
const EC = require('./earnings-calendar.js');
const { yahooSession } = require('./fetch-fundamentals.js');
const { withRetry } = require('./dead-ticker-canary.js');
const FILE = path.join(__dirname, 'earnings-dates.json');
const TV_URL = 'https://scanner.tradingview.com/thailand/scan';
const TV_COLS = ['name', 'earnings_release_next_date', 'earnings_release_next_calendar_date'];   // วันประกาศครั้งหน้า · วันสิ้นงวดของงบนั้น
const TV_MAX_LAG = 92;   // งบต้องออกหลังสิ้นงวดไม่เกิน 3 เดือน (เส้นตายงบปีของ SET) — เกินนี้คือวันที่เพี้ยน ไม่ใช้
const TH_FLOOR = 0.4, PAST = 150, MOVED = 45;   // วันใหม่ห่างวันเดิมไม่เกิน MOVED วัน = เลื่อนประกาศ ไม่ใช่ประกาศแล้ว
const AHEAD = 120;   // วันที่ไกลกว่านี้ไม่ใช้แสดง ไม่เก็บ

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { checked: null, d: {} }; } };
const bkk = (sec) => new Date(sec * 1000 + 7 * 36e5).toISOString().slice(0, 10);
/** คำตอบของ TradingView → { ชื่อใน SET: 'YYYY-MM-DD' } เฉพาะวันที่เป็นไปได้ (บริสุทธิ์) */
function readTv(j) {
  const out = {};
  for (const { d: [name, next, end] } of j.data) if (Number.isFinite(next) && Number.isFinite(end) && next >= end && next - end <= TV_MAX_LAG * 86400) out[name] = bkk(next);
  return out;
}
async function fetchTv() {
  const r = await fetch(TV_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ columns: TV_COLS, range: [0, 5000] }), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('TradingView HTTP ' + r.status);
  const out = readTv(await r.json());
  if (Object.keys(out).length < 100) throw new Error(`TradingView ให้วันที่แค่ ${Object.keys(out).length} ตัว`);
  return out;
}
/** วันที่ของหุ้นไทยจาก TradingView · tv = null (ถามไม่สำเร็จ) → ใช้วันเดิมที่เคยได้จาก TradingView (บริสุทธิ์) */
function thaiDates(symbols, tv, old) {
  const out = {}, was = new Set(old.tv || []);
  for (const [s, y] of symbols) if (/\.BK$/i.test(y)) { const d = tv ? tv[y.replace(/\.BK$/i, '')] : was.has(s) ? old.d[s] : null; if (d) out[s] = d; }
  return out;
}
/** ผลจากปฏิทิน → ไฟล์ที่แสดงผล (บริสุทธิ์) */
function pack(cal, today, th = {}) {
  const end = new Date(Date.parse(today) + AHEAD * 864e5).toISOString().slice(0, 10), d = {}, tv = [], ok = (n) => n && n >= today && n <= end;
  for (const s of Object.keys(cal.symbols).sort()) { const n = cal.symbols[s].next; if (ok(n)) d[s] = n; else if (ok(th[s])) { d[s] = th[s]; tv.push(s); } }
  return { checked: today, d, tv };
}
/** ข้อมูลพอเผยแพร่ไหม → ข้อความปัญหา | null */
function problem(cal) {
  const { us, th, failed, total } = cal.stats;
  if (failed > total * 0.1) return `ถามไม่สำเร็จ ${failed}/${total} ตัว`;
  if (us.total && us.dated < us.total * 0.6) return `หุ้นสหรัฐมีวันที่แค่ ${us.dated}/${us.total} ตัว`;
  return th.total || us.total ? null : 'ไม่มีหุ้นให้ถาม';
}
/** หุ้นไทยมีวันที่น้อยผิดปกติ → เติมวันเดิมที่ยังไม่ถึง และคืนข้อความเตือน | null (บริสุทธิ์ ยกเว้นเติม out) */
function thaiFloor(out, old, symbols, today) {
  const th = symbols.filter(([, y]) => /\.BK$/i.test(y)).map(([s]) => s), n = th.filter((s) => out.d[s]).length;
  if (!th.length || n >= th.length * TH_FLOOR) return null;
  const was = new Set(old.tv || []); let kept = 0;
  for (const s of th) if (!out.d[s] && old.d[s] >= today) { out.d[s] = old.d[s]; kept++; if (was.has(s)) out.tv.push(s); }
  out.d = Object.fromEntries(Object.keys(out.d).sort().map((s) => [s, out.d[s]])); out.tv.sort();
  return `earnings-dates: only ${n} of ${th.length} Thai stocks have a date; kept ${kept} earlier dates`;
}
/** วันประกาศงบที่ผ่านไปแล้วต่อหุ้น จากวันที่เคยบันทึกไว้ (บริสุทธิ์) */
function pastDates(old, next, today) {
  const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5, out = {};
  for (const s of [...new Set([...Object.keys(old.past || {}), ...Object.keys(old.d)])].sort()) {
    const d = old.d[s], n = next[s], done = d && d < today && !(n && days(d, n) <= MOVED) ? d : (old.past || {})[s];
    if (done && days(done, today) <= PAST) out[s] = done;
  }
  return out;
}
async function main() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }), old = load(), symbols = EC.reportSymbols(), was = new Set(old.tv || []), failed = [], symOf = new Map(symbols.map(([s, y]) => [y, s]));
  const sess = await yahooSession();
  const cal = await EC.build({
    symbols, today, delayMs: 250,
    prev: { symbols: Object.fromEntries(Object.entries(old.d).filter(([s]) => !was.has(s)).map(([s, next]) => [s, { last: null, next }])) },
    fetchNext: (y) => withRetry(() => EC.fetchNextEarnings(y, sess), { delays: EC.RETRY_DELAYS }).catch((e) => { failed.push(symOf.get(y) || y); throw e; }),
    onProgress: (i, st) => { if (i % 100 === 0) console.log(`  ${i} · มีวันที่ ${st.dated} · ล้ม ${st.failed}`); },
  });
  const tv = await withRetry(fetchTv, { delays: EC.RETRY_DELAYS }).catch((e) => { console.log(`::warning::${e.message} — ใช้วันเดิมของหุ้นไทยกลุ่มนี้`); return null; });
  const bad = problem(cal), out = pack(cal, today, thaiDates(symbols, tv, old)), s = cal.stats;
  console.log(`วันประกาศงบ: ${Object.keys(out.d).length} ตัวใน ${AHEAD} วัน · TH ${s.th.dated}/${s.th.total} · US ${s.us.dated}/${s.us.total} · เติมจาก TradingView ${out.tv.length} · ล้ม ${s.failed}`);
  if (bad) throw new Error(bad + ' — ไม่เขียนไฟล์');
  const miss = CR.misses(old.miss, failed), low = thaiFloor(out, old, symbols, today);
  out.past = pastDates(old, out.d, today); if (Object.keys(miss).length) out.miss = miss;
  CR.report('earnings-dates', miss, low ? [low] : []);
  fs.writeFileSync(FILE, JSON.stringify(out).replace(/("[^"]+":"[\d-]+",)/g, '$1\n').replace(/"(d|past)":\{/g, '"$1":{\n') + '\n');
}
module.exports = { pack, problem, load, readTv, fetchTv, thaiDates, thaiFloor, pastDates, FILE, AHEAD };
if (require.main === module) main().catch((e) => { console.error('✗', e.message); process.exit(1); });
