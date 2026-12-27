'use strict';
/** หุ้นไทยไม่มี SEC ให้ตรวจทาน — ใช้กำไรรายไตรมาส 4 งวดล่าสุดจาก Yahoo เทียบกำไร 12 เดือนของตาราง ก่อนเรียก AI
 *  จับ 2 เรื่อง: ตารางยังไม่รวมงบไตรมาสล่าสุด (ZEN) · ยอด 12 เดือนไม่ตรงผลรวมไตรมาส · ไตรมาสที่ Yahoo ขาดไป = เทียบไม่ได้ ไม่ขวาง
 *  หุ้นที่มีหุ้นกู้ด้อยสิทธิคล้ายทุน (BAFS) ตารางใช้กำไรหลังหักดอกเบี้ยส่วนนี้ → เทียบได้ทั้งกำไรสุทธิและกำไรส่วนผู้ถือหุ้นสามัญ */
const MAX_AGE = 150, GAP = 0.05, SAME = 0.002;   // SAME = ปัดเศษของตาราง · ต่างกว่านี้คือตารางมีไตรมาสใหม่แล้ว (SHR ต่าง 0.45% เพราะกำไร Q3 ใกล้ปีก่อน)
// MAX_AGE: งบไตรมาสไทยส่งใน 45 วัน งบปี 60 วัน ⇒ งวดล่าสุดที่เก่ากว่า 150 วัน = ขาดหนึ่งไตรมาส
async function load(sym) {
  const now = Math.floor(Date.now() / 1000);
  const r = await fetch(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}.BK?type=quarterlyNetIncome,quarterlyNetIncomeCommonStockholders&period1=${now - 700 * 86400}&period2=${now}`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  return r.ok ? rowsOf(await r.json()) : null;
}
/** คำตอบ Yahoo → [{ end, value, common }] เก่า→ใหม่ (บริสุทธิ์) */
function rowsOf(j) {
  const list = (type) => (j?.timeseries?.result || []).flatMap((x) => x[type] || []).filter((x) => x?.asOfDate && Number.isFinite(x.reportedValue?.raw));
  const common = new Map(list('quarterlyNetIncomeCommonStockholders').map((x) => [x.asOfDate, x.reportedValue.raw]));
  return list('quarterlyNetIncome').map((x) => ({ end: x.asOfDate, value: x.reportedValue.raw, common: common.get(x.asOfDate) })).sort((a, b) => (a.end < b.end ? -1 : 1));
}
/** → เหตุผลที่ต้องพัก | null · ข้อมูลไม่ครบ 4 ไตรมาสติดกัน = ตรวจไม่ได้ ไม่ขวาง (บริสุทธิ์) */
function conflict(rows, netIncome, today) {
  const q = [...(rows || [])].sort((a, b) => (a.end < b.end ? -1 : 1)).slice(-4);
  if (q.length < 4 || !Number.isFinite(netIncome) || !netIncome) return null;
  const day = (s) => Date.parse(s) / 86400000, last = q[3].end;
  if (day(last) - day(q[0].end) > 290) return null;
  const add = (k) => q.reduce((a, x) => a + x[k], 0), off = (x) => Math.abs(x - netIncome) / Math.abs(netIncome);
  const total = add('value'), common = add('common'), sum = off(common) < off(total) ? common : total, gap = off(sum), old = day(today) - day(last) > MAX_AGE;
  const mil = (x) => Math.round(x / 1e6).toLocaleString('en-US');
  if (old) return gap <= SAME ? `งบในตารางยังไม่รวมไตรมาสล่าสุด (งวดท้ายสุด ${last}) รอข้อมูลอัปเดตก่อน` : null;   // Yahoo เก่ากว่าตาราง
  return gap > GAP ? `กำไร 12 เดือนของตาราง ${mil(netIncome)} ล้าน ไม่ตรงผลรวม 4 ไตรมาสถึง ${last} (${mil(sum)} ล้าน) ต้องกระทบยอดก่อน` : null;
}
/** บรรทัดเดียวให้ AI เห็นไตรมาสที่ขาดทุนหรือกำไรกระโดด ซึ่งยอด 12 เดือนกลบไว้
 *  Yahoo ช้ากว่าตารางหนึ่งไตรมาส = ไม่ส่ง เพราะ AI เอาผลรวมคนละช่วงไปเทียบแล้วสรุปว่ากำไรขัดกัน (LEO) (บริสุทธิ์) */
const line = (rows, today) => (rows?.length && !(today && Date.parse(today) - Date.parse(rows.at(-1).end) > MAX_AGE * 86400000) ? `Quarterly net income: ${rows.slice(-5).map((x) => `${x.end.slice(0, 7)} ${Math.round(x.value / 1e6)}`).join(' · ')}` : '');
module.exports = { load, rowsOf, conflict, line };
