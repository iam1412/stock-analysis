#!/usr/bin/env node
'use strict';
/**
 * update-dividends.js — ประวัติปันผลรายปีของหุ้นทุกตัว สำหรับหน้า /all/dividend
 *   node tools/update-dividends.js   → tools/dividends.json { checked, last, miss?, d: { SYM: { y, run, up, m, cut?, hi?, t } } }
 *     last = ปีเต็มล่าสุด · y = ปันผลต่อหุ้นรายปี YEARS ปีจบที่ last (0 = ไม่จ่าย) · run = จ่ายต่อเนื่องกี่ปี (สูงสุด CAP) · up = เพิ่มขึ้นติดกันกี่ปี
 *     m = เดือนที่ขึ้น XD อย่างน้อย 2 ใน 3 ปีล่าสุด · cut = ปีล่าสุดจ่ายปกติลดลงเกิน 5% · hi = ปีล่าสุดสูงกว่าค่าเฉลี่ย 3 ปีก่อนเกิน 60% · t = ปันผล 12 เดือนล่าสุด
 * ★ ต้องถามแบบรายสัปดาห์ (interval=1wk) · แบบรายไตรมาส Yahoo ทิ้งปันผลของหุ้นที่จ่ายทุกเดือน (พบกับ O และ AGNC 1 ม.ค. 2570)
 * ใช้แสดงผลอย่างเดียว ไม่มีผลต่อบทวิเคราะห์ · หุ้นที่ไม่เคยจ่ายไม่อยู่ในไฟล์
 * ถามไม่สำเร็จ = ถามซ้ำอีกรอบท้ายงาน แล้วใช้แถวเดิม · ขึ้นปีใหม่แถวเดิมเป็นของปีก่อนทั้งแถว จึงไม่ใช้ (หน้าเว็บแสดง "ไม่มีข้อมูล") · miss = ถามไม่สำเร็จติดกันกี่รอบ
 * exit 0 = เขียนแล้ว · 1 = ได้ข้อมูลไม่พอ ไม่เขียน (ของเดิมอยู่ต่อ)
 */
const fs = require('fs');
const path = require('path');
const CR = require('./ci-report.js');
const FILE = path.join(__dirname, 'dividends.json');
const YEARS = 10, CAP = 20, FROM = Date.UTC(2005, 11, 20) / 1000, JOBS = 4;

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { checked: null, last: 0, d: {} }; } };
const sig = (x) => Number(x.toPrecision(5));
const sum = (a) => a.reduce((s, x) => s + x, 0);
const mid = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
/** คำตอบกราฟของ Yahoo → [['YYYY-MM-DD' ตามเวลาตลาด, ต่อหุ้น]] เรียงเก่าไปใหม่ (บริสุทธิ์) */
function readYahoo(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r || !r.meta) throw new Error('yahoo payload ใช้ไม่ได้');
  if (r.meta.dataGranularity !== '1wk') throw new Error('ไม่ใช่ข้อมูลรายสัปดาห์');
  return Object.values((r.events && r.events.dividends) || {}).filter((e) => e.amount > 0)
    .map((e) => [new Date((e.date + (r.meta.gmtoffset || 0)) * 1000).toISOString().slice(0, 10), e.amount]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
/** รายการปันผล → สรุปของหุ้นหนึ่งตัว | null = ไม่เคยจ่ายใน YEARS ปีและปีนี้ (บริสุทธิ์) */
function analyze(ev, today) {
  const last = Number(today.slice(0, 4)) - 1, by = new Map();
  for (const [d, a] of ev) { const y = Number(d.slice(0, 4)); (by.get(y) || by.set(y, []).get(y)).push(a); }
  const total = (y) => sum(by.get(y) || []), ys = Array.from({ length: YEARS }, (_, i) => total(last - YEARS + 1 + i));
  const ago = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, t = sum(ev.filter(([d]) => d > ago && d <= today).map((x) => x[1]));
  if (!sum(ys) && !t) return null;
  // ปันผล "ปกติ" ของปี: หุ้นที่จ่ายตั้งแต่ 4 ครั้งต่อปี ตัดก้อนพิเศษ แล้วเทียบเป็นจำนวนครั้งเท่ากัน (วัน XD เลื่อนข้ามปีได้)
  const counts = [0, 1, 2, 3, 4].map((i) => (by.get(last - i) || []).length).filter(Boolean), freq = counts.length ? mid(counts) : 0;
  const reg = (y) => {
    const xs = by.get(y) || []; if (freq < 4 || xs.length < 3) return sum(xs);
    const m = mid(xs), ok = xs.filter((x) => x <= m * 2.5);
    return Math.abs(ok.length - freq) <= (freq > 6 ? 2 : 1) ? (sum(ok) / ok.length) * freq : sum(xs);
  };
  let run = 0, up = 0;
  while (run < CAP && by.has(last - run)) run++;
  while (up < CAP && by.has(last - up - 1) && reg(last - up) > reg(last - up - 1) * 1.001) up++;
  const months = new Map(); for (const [d] of ev) if (Number(d.slice(0, 4)) > last - 3) { const k = Number(d.slice(5, 7)); (months.get(k) || months.set(k, new Set()).get(k)).add(d.slice(0, 4)); }
  const prev = [1, 2, 3].map((i) => reg(last - i)).filter((v) => v > 0);
  return {
    y: ys.map(sig), run, up, m: [...months].filter(([, s]) => s.size >= 2).map(([k]) => k).sort((a, b) => a - b), t: sig(t),
    ...(run > 1 && reg(last) < reg(last - 1) * 0.95 ? { cut: 1 } : {}), ...(prev.length === 3 && total(last) > (sum(prev) / 3) * 1.6 ? { hi: 1 } : {}),
  };
}
/** ข้อมูลพอเผยแพร่ไหม → ข้อความปัญหา | null */
function problem(out, old, total, failed) {
  const n = Object.keys(out).length, was = Object.keys(old).length;
  if (failed > total * 0.05) return `ถามไม่สำเร็จ ${failed}/${total} ตัว`;
  if (n < was * 0.9) return `หุ้นที่มีปันผลลดจาก ${was} เหลือ ${n} ตัว`;
  return n ? null : 'ไม่มีหุ้นที่มีปันผล';
}
async function main() {
  const { withRetry } = require('./dead-ticker-canary.js');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }), symbols = require('./earnings-calendar.js').reportSymbols(), old = load(), got = {}, bad = new Map(), now = Math.floor(Date.now() / 1000);
  const ask = async (y) => {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?period1=${FROM}&period2=${now}&interval=1wk&events=div%2Csplit`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return readYahoo(await r.json());
  };
  const same = old.last === Number(today.slice(0, 4)) - 1, limit = symbols.length * 0.05;
  const pass = async (list, delays) => {
    let i = 0;
    await Promise.all(Array.from({ length: JOBS }, async () => {
      while (i < list.length && bad.size <= limit) {
        const [s, y] = list[i++];
        try { const a = analyze(await withRetry(() => ask(y), { delays }), today); if (a) got[s] = a; bad.delete(s); }
        catch (e) { bad.set(s, y); console.log(`  ✗ ${s} ${e.message}`); }
        await new Promise((r) => setTimeout(r, 150));
      }
    }));
  };
  await pass(symbols, [2000, 8000]);
  if (bad.size && bad.size <= limit) { await new Promise((r) => setTimeout(r, 30000)); await pass([...bad], [5000]); }
  if (same) for (const s of bad.keys()) if (old.d[s]) got[s] = old.d[s];
  const err = problem(got, old.d, symbols.length, bad.size);
  console.log(`ปันผล: ${Object.keys(got).length}/${symbols.length} ตัว · ล้ม ${bad.size}`);
  if (err) throw new Error(err + ' — ไม่เขียนไฟล์');
  const miss = CR.misses(old.miss, [...bad.keys()]), gone = same ? [] : [...bad.keys()].filter((s) => old.d[s]);
  CR.report('dividends', miss, gone.length ? [`dividends: new year and no answer, so these have no history now: ${gone.join(', ')}`] : []);
  const d = Object.keys(got).sort().map((s) => `${JSON.stringify(s)}:${JSON.stringify(got[s])}`).join(',\n');
  fs.writeFileSync(FILE, `{"checked":"${today}","last":${Number(today.slice(0, 4)) - 1}${Object.keys(miss).length ? `,"miss":${JSON.stringify(miss)}` : ''},"d":{\n${d}\n}}\n`);
}
module.exports = { readYahoo, analyze, problem, load, FILE, YEARS, CAP };
if (require.main === module) main().catch((e) => { console.error('✗', e.message); process.exit(1); });
