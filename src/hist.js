// src/hist.js — Yahoo chart (รายสัปดาห์ ตั้งแต่เข้าตลาด) → payload กะทัดรัดของหน้า /tools/*
// pure ESM ไม่ import cloudflare:* → unit test ใน node ได้ (test/tools-test.js)
import ASSETS from '../tools/hist-assets.json' with { type: 'json' };
import { toYahoo } from './ohlc.js';

export const HIST_CACHE_TTL = 21600; // edge 6 ชม. — ข้อมูลรายสัปดาห์ ไม่ต้องสดกว่านี้
const DAY = 86400, WEEK = 7 * DAY;
// สัปดาห์ที่ 0 = จันทร์ 29 ธ.ค. 1969 (1 ม.ค. 1970 เป็นวันพฤหัส ⇒ +3 วัน)
export const weekOf = (sec) => Math.floor((sec + 3 * DAY) / WEEK);
const sig = (x) => Number(x.toPrecision(6));

// '~BTC' = สินทรัพย์ในทะเบียน (ตัวหนอนชนกับชื่อย่อหุ้นไม่ได้) · นอกนั้นเป็นหุ้นในเว็บ (market จาก reports.json)
export function histTicker(id, market) {
  if (id[0] === '~') return Object.hasOwn(ASSETS, id) ? ASSETS[id].yahoo : null;
  return toYahoo(id, market === 'TH' ? 'THB' : 'USD');
}
export const histUrl = (ticker, nowSec) =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=0&period2=${nowSec}&interval=1wk&events=div%2Csplit`;

// แตกพาร์/รวมหุ้นที่ยืนยันแล้ว → [[วันที่ในตลาดนั้น, หุ้นใหม่, หุ้นเดิม]] เรียงเก่าไปใหม่
// Yahoo ใส่ตัวปรับราคาของการแยกบริษัท (spin-off) มาในช่องเดียวกัน เช่น GE 1281:1000 ซึ่งจำนวนหุ้นไม่เปลี่ยน ⇒ อัตราที่เป็นเลขหลักร้อยทั้งสองข้างหรือลดทอนแล้วยังใหญ่ ไม่เอา
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export function splitsOf(ev, off) {
  return Object.values(ev || {}).filter((x) => {
    const a = x.numerator, b = x.denominator; if (!(a > 0 && b > 0 && x.date > 0) || a === b || !Number.isInteger(a) || !Number.isInteger(b)) return false;
    return Math.min(a, b) < 100 && Math.min(a, b) / gcd(a, b) <= 20;
  }).sort((a, b) => a.date - b.date).map((x) => [new Date((x.date + off) * 1000).toISOString().slice(0, 10), x.numerator, x.denominator]);
}
// คืน { cur, w0, c:[ราคาปิดรายสัปดาห์ติดกันไม่มีช่องว่าง], d:[[สัปดาห์, ปันผลต่อหุ้น]], s?:[[วันแตกพาร์, หุ้นใหม่, หุ้นเดิม]] } — ราคาและปันผลปรับแตกพาร์แล้วทั้งคู่
export function transformHist(j) {
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res || !Array.isArray(res.timestamp)) throw new Error('yahoo payload ใช้ไม่ได้');
  if (res.meta.dataGranularity !== '1wk') throw new Error('ไม่ใช่ข้อมูลรายสัปดาห์');
  const q = res.indicators && res.indicators.quote && res.indicators.quote[0];
  if (!q || !Array.isArray(q.close)) throw new Error('yahoo payload ไม่มี quote');
  const off = res.meta.gmtoffset || 0, n = res.timestamp.length, by = new Map();
  for (let i = 0; i < n; i++) {
    const v = q.close[i];
    if (!(v > 0)) continue;
    // แท่งต้นสัปดาห์ = จันทร์ 00:00 เวลาตลาด อาจเหลื่อม 1 ชม. ช่วงเวลาออมแสง ⇒ เผื่อ 2 ชม. · แท่งสุดท้ายเป็นเวลาซื้อขายจริง ไม่เผื่อ
    by.set(weekOf(res.timestamp[i] + off + (i === n - 1 ? 0 : 7200)), v); // สัปดาห์ซ้ำ = เก็บค่าหลังสุด
  }
  if (by.size < 5) throw new Error('ข้อมูลสั้นเกินไป');
  const ws = [...by.keys()].sort((a, b) => a - b), w0 = ws[0], c = [];
  for (let w = w0, last = 0; w <= ws[ws.length - 1]; w++) { last = by.get(w) || last; c.push(last); }
  // ราคาเพี้ยนแท่งเดียว (โดดเกิน 4 เท่าแล้วกลับที่เดิม) = ข้อมูลเสีย ไม่ใช่ราคาจริง
  for (let i = 1; i < c.length - 1; i++) {
    const a = c[i] / c[i - 1], b = c[i + 1] / c[i - 1];
    if ((a > 4 || a < 0.25) && b > 0.6 && b < 1.6) c[i] = c[i - 1];
  }
  const d = Object.values((res.events && res.events.dividends) || {}).filter((x) => x.amount > 0)
    .map((x) => [weekOf(x.date + off), sig(x.amount)]).sort((a, b) => a[0] - b[0]);
  const s = splitsOf(res.events && res.events.splits, off);
  return { cur: res.meta.currency, w0, c: c.map(sig), d, ...(s.length ? { s } : {}) };
}
