'use strict';
/** หุ้นไทยไม่มี SEC ให้ตรวจทาน — ใช้กำไรรายไตรมาส 4 งวดล่าสุดจาก Yahoo เทียบกำไร 12 เดือนของตาราง ก่อนเรียก AI
 *  จับ 2 เรื่อง: ตารางยังไม่รวมงบไตรมาสล่าสุด (ZEN) · ยอด 12 เดือนไม่ตรงผลรวมไตรมาส · ไตรมาสที่ Yahoo ขาดไป = เทียบไม่ได้ ไม่ขวาง */
const MAX_AGE = 150, GAP = 0.05;   // งบไตรมาสไทยส่งใน 45 วัน งบปี 60 วัน ⇒ งวดล่าสุดที่เก่ากว่า 150 วัน = ขาดหนึ่งไตรมาส
async function load(sym) {
  const now = Math.floor(Date.now() / 1000);
  const r = await fetch(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}.BK?type=quarterlyNetIncome&period1=${now - 700 * 86400}&period2=${now}`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return null;
  const rows = ((await r.json())?.timeseries?.result?.[0]?.quarterlyNetIncome || []).filter(Boolean);
  return rows.map((x) => ({ end: x.asOfDate, value: x.reportedValue?.raw })).filter((x) => x.end && Number.isFinite(x.value));
}
/** → เหตุผลที่ต้องพัก | null · ข้อมูลไม่ครบ 4 ไตรมาสติดกัน = ตรวจไม่ได้ ไม่ขวาง (บริสุทธิ์) */
function conflict(rows, netIncome, today) {
  const q = [...(rows || [])].sort((a, b) => (a.end < b.end ? -1 : 1)).slice(-4);
  if (q.length < 4 || !Number.isFinite(netIncome) || !netIncome) return null;
  const day = (s) => Date.parse(s) / 86400000, last = q[3].end;
  if (day(last) - day(q[0].end) > 290) return null;
  const sum = q.reduce((a, x) => a + x.value, 0), gap = Math.abs(sum - netIncome) / Math.abs(netIncome), old = day(today) - day(last) > MAX_AGE;
  const mil = (x) => Math.round(x / 1e6).toLocaleString('en-US');
  if (old) return gap <= 0.02 ? `งบในตารางยังไม่รวมไตรมาสล่าสุด (งวดท้ายสุด ${last}) รอข้อมูลอัปเดตก่อน` : null;   // Yahoo เก่ากว่าตาราง
  return gap > GAP ? `กำไร 12 เดือนของตาราง ${mil(netIncome)} ล้าน ไม่ตรงผลรวม 4 ไตรมาสถึง ${last} (${mil(sum)} ล้าน) ต้องกระทบยอดก่อน` : null;
}
/** บรรทัดเดียวให้ AI เห็นไตรมาสที่ขาดทุนหรือกำไรกระโดด ซึ่งยอด 12 เดือนกลบไว้ (บริสุทธิ์) */
const line = (rows) => (rows?.length ? `Quarterly net income: ${rows.slice(-5).map((x) => `${x.end.slice(0, 7)} ${Math.round(x.value / 1e6)}`).join(' · ')}` : '');
module.exports = { load, conflict, line };
