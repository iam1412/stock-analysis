#!/usr/bin/env node
'use strict';
/**
 * update-earnings-dates.js — วันประกาศงบครั้งถัดไปต่อหุ้น สำหรับหน้า /all/today และ /all/my
 *   node tools/update-earnings-dates.js   → tools/earnings-dates.json { checked, d: { SYM: 'YYYY-MM-DD' } }
 *
 * ★ คนละไฟล์กับ earnings-calendar.json โดยตั้งใจ: ไฟล์นั้นมีผลต่อคิววิเคราะห์ (triage) และยังไม่เปิดใช้เพราะ
 *   หุ้นไทยมีวันที่น้อย (docs/price-refresh.md) · ไฟล์นี้ใช้แสดงผลอย่างเดียว ไม่มีวันที่ = ไม่แสดง ไม่เดา
 * วันที่มาจากปฏิทินของ Yahoo ซึ่งบางส่วนเป็นวันประมาณการ — หน้าเว็บจึงต้องบอกว่าอาจเลื่อน
 * exit 0 = เขียนแล้ว · 1 = ได้ข้อมูลไม่พอ ไม่เขียน (ของเดิมอยู่ต่อ)
 */
const fs = require('fs');
const path = require('path');
const EC = require('./earnings-calendar.js');
const { yahooSession } = require('./fetch-fundamentals.js');
const { withRetry } = require('./dead-ticker-canary.js');
const FILE = path.join(__dirname, 'earnings-dates.json');
const AHEAD = 120;   // วันที่ไกลกว่านี้ไม่ใช้แสดง ไม่เก็บ

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { checked: null, d: {} }; } };
/** ผลจากปฏิทิน → ไฟล์ที่แสดงผล (บริสุทธิ์) */
function pack(cal, today) {
  const end = new Date(Date.parse(today) + AHEAD * 864e5).toISOString().slice(0, 10), d = {};
  for (const s of Object.keys(cal.symbols).sort()) { const n = cal.symbols[s].next; if (n && n >= today && n <= end) d[s] = n; }
  return { checked: today, d };
}
/** ข้อมูลพอเผยแพร่ไหม → ข้อความปัญหา | null */
function problem(cal) {
  const { us, th, failed, total } = cal.stats;
  if (failed > total * 0.1) return `ถามไม่สำเร็จ ${failed}/${total} ตัว`;
  if (us.total && us.dated < us.total * 0.6) return `หุ้นสหรัฐมีวันที่แค่ ${us.dated}/${us.total} ตัว`;
  return th.total || us.total ? null : 'ไม่มีหุ้นให้ถาม';
}
async function main() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }), old = load();
  const sess = await yahooSession();
  const cal = await EC.build({
    symbols: EC.reportSymbols(), today, delayMs: 250,
    prev: { symbols: Object.fromEntries(Object.entries(old.d).map(([s, next]) => [s, { last: null, next }])) },
    fetchNext: (y) => withRetry(() => EC.fetchNextEarnings(y, sess), { delays: EC.RETRY_DELAYS }),
    onProgress: (i, st) => { if (i % 100 === 0) console.log(`  ${i} · มีวันที่ ${st.dated} · ล้ม ${st.failed}`); },
  });
  const bad = problem(cal), out = pack(cal, today), s = cal.stats;
  console.log(`วันประกาศงบ: ${Object.keys(out.d).length} ตัวใน ${AHEAD} วัน · TH ${s.th.dated}/${s.th.total} · US ${s.us.dated}/${s.us.total} · ล้ม ${s.failed}`);
  if (bad) throw new Error(bad + ' — ไม่เขียนไฟล์');
  fs.writeFileSync(FILE, JSON.stringify(out).replace(/("[^"]+":"[\d-]+",)/g, '$1\n').replace('"d":{', '"d":{\n') + '\n');
}
module.exports = { pack, problem, load, FILE, AHEAD };
if (require.main === module) main().catch((e) => { console.error('✗', e.message); process.exit(1); });
