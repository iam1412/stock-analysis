// src/health.js — เฝ้าว่าราคาบนเว็บไม่เก่ากว่าวันทำการล่าสุดของตลาด (cron วันละครั้ง + GET /api/health)
// งานราคาอยู่บน GitHub (17 21 * * * UTC) ถ้า GitHub ข้ามรอบจะไม่มีอะไรแจ้งเลย จึงต้องดูจากฝั่งเว็บจริง · ไม่ส่งข้อความหาใคร แค่ console.error ให้เห็นใน Cloudflare Logs
import PS from '../tools/price-sessions.js';
const DAY = 86400000, HOUR = 3600000;
const JOB = 21 * HOUR + 17 * 60000;           // เวลาเริ่มงานราคา (UTC) ตรงกับ .github/workflows/update-prices.yml
export const DUE = 7.25 * HOUR;               // ราคาของรอบเมื่อคืนต้องขึ้นเว็บภายใน 07:15 UTC = 14:15 น. ไทย (ช้าสุดที่เคยเห็น 03:55 UTC)
export const CACHE = 300;                     // วินาที

/** วันที่ที่ควรเห็นบนเว็บตอนนี้ { TH, US } — ของรอบล่าสุดที่เลยกำหนดขึ้นเว็บแล้ว */
export function expected(now) {
  const day = Math.floor((now - DUE) / DAY) * DAY, job = day - DAY + JOB;
  return { TH: PS.latestClosed('TH', job), US: PS.latestClosed('US', job) };
}
/** ราคาของรอบเมื่อคืนขึ้นเว็บแล้วหรือยัง (ไม่รอจนเลยกำหนดแบบ expected) · ไม่รู้ = ยัง · src/push.js ใช้ก่อนส่งข่าวรวมกับราคา */
export function fresh(data, now) {
  try { const job = Math.floor(now / DAY) * DAY - DAY + JOB; return ['TH', 'US'].every((m) => data && data[m] >= PS.latestClosed(m, job)); } catch { return false; }
}
/** data = { TH, US } จาก /data/my.json → { ok, data, expected, late: [ตลาดที่เก่ากว่ากำหนด] } (บริสุทธิ์) */
export function judge(data, now) {
  const want = expected(now), late = Object.keys(want).filter((m) => !(data && data[m] >= want[m]));
  return { ok: !late.length, data: data || null, expected: want, late };
}
/** read() → Response ของ /data/my.json · อ่านเฉพาะวันที่ต้นไฟล์ ไม่แปลงทั้งไฟล์ (150 KB) */
export async function check(read, now = Date.now()) {
  try {
    const r = await read(); if (!r.ok) throw new Error('my.json ' + r.status);
    const m = /^\{"d":(\{[^{}]*\})/.exec((await r.text()).slice(0, 200)); if (!m) throw new Error('my.json has no date');
    return judge(JSON.parse(m[1]), now);
  } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 120) }; }   // อ่านไม่ได้หรือไม่มีปฏิทินของปีนี้
}
