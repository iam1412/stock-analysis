'use strict';
/** กระแสเงินสดของกิจการ (FCFF) จาก XBRL ของ SEC = CFO − capex + (ดอกเบี้ยจ่าย − ดอกเบี้ยรับ) × (1 − ภาษี) · ไม่ใช้ AI
 *  หนี้ในตาราง StockAnalysis รวมสัญญาเช่าดำเนินงาน แต่ CFO หักค่าเช่าไปแล้ว ⇒ `lease` ให้ผู้เรียกตัดออกจากหนี้ ไม่งั้นหักซ้ำ (TXRH หนี้ 1,116 ล้าน = เช่า 1,066 + กู้ 50)
 *  ★ ขาดชิ้นที่ต้องใช้ = null ไม่เดา · ฐาน = TTM ยกเว้น TTM ต่ำกว่าครึ่งของค่าเฉลี่ย 3 ปี → ใช้ค่าเฉลี่ย */
const fs = require('fs'), path = require('path');
const S = require('./state.js');
const { onBasis, reported } = require('./sec.js');
const DAY = 86400000;
const TAGS = {
  cfo: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'],
  interest: ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt', 'InterestIncomeExpenseNonoperatingNet', 'InterestPaidNet', 'InterestPaid'],
  income: ['InvestmentIncomeInterest', 'InvestmentIncomeInterestAndDividend', 'InvestmentIncomeNonoperating', 'InvestmentIncomeNet'],
  tax: ['IncomeTaxExpenseBenefit'],
  pretax: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments'],
};
const NET = 'InterestIncomeExpenseNonoperatingNet';   // รายงานเป็น "รับ − จ่าย" และเป็นยอดสุทธิแล้ว
const sign = (tag) => (tag === NET ? -1 : 1);
const annual = (e) => e.n > 349 && e.n < 380;
const fiscal = (e) => annual(e) && e.k;   // ปีบัญชีจริง — 10-Q บางบริษัท (AMZN) รายงานช่วง 12 เดือนย้อนหลังด้วย

function series(facts, tag) {
  const m = new Map();
  for (const e of reported(facts['us-gaap']?.[tag]?.units?.USD)) {
    if (e.start) m.set(e.start + e.end, { ...e, k: /^10-K/.test(e.form || '') || !!m.get(e.start + e.end)?.k, n: Math.round((Date.parse(e.end) - Date.parse(e.start)) / DAY) });
  }
  return [...m.values()];
}
function yearly(facts, key, end) {
  for (const tag of TAGS[key]) {
    const e = series(facts, tag).find((x) => fiscal(x) && x.end === end);
    if (e) return { value: sign(tag) * e.val, tag };
  }
  return null;
}
function trailing(facts, key, period) {
  for (const tag of TAGS[key]) {
    const v = series(facts, tag), direct = v.find((e) => annual(e) && e.end === period);
    if (direct) return { value: sign(tag) * direct.val, tag };
    const fy = v.filter((e) => fiscal(e) && e.end <= period).sort((a, b) => (a.end < b.end ? 1 : -1))[0];
    if (!fy) continue;
    const ytd = (list) => list.find((e) => e.end === period && Math.abs(Date.parse(e.start) - Date.parse(fy.end)) < 8 * DAY);
    // แยกกิจการแล้ว CFO งวดใหม่ย้ายไป tag "ธุรกิจที่ยังทำอยู่" — ต่อกับงบปีเดิมได้ เพราะไม่มีเงินสดของธุรกิจที่แยกไปแล้ว
    const y = ytd(v) || (key === 'cfo' ? TAGS.cfo.filter((t) => t !== tag).map((t) => ytd(series(facts, t))).find(Boolean) : undefined);
    const p = y && v.find((e) => Math.abs(Date.parse(y.end) - Date.parse(e.end) - 365 * DAY) < 8 * DAY && Math.abs(e.n - y.n) < 8);
    if (p) return { value: sign(tag) * (fy.val + y.val - onBasis(reported(facts['us-gaap'][tag].units.USD), p, fy).val), tag };
  }
  return null;
}
const pick = (get) => {
  const cfo = get('cfo'), capex = get('capex'), interest = get('interest'), tax = get('tax'), pretax = get('pretax');
  const income = interest?.tag === NET ? null : get('income');
  return { fcf: cfo && capex ? cfo.value - capex.value : null, interest: interest ? interest.value : null, income: income ? income.value : null,
    rate: tax && pretax && pretax.value > 0 ? Math.min(0.35, Math.max(0, tax.value / pretax.value)) : null };
};
const instant = (facts, tag, end) => reported(facts['us-gaap']?.[tag]?.units?.USD).filter((e) => !e.start && e.end === end).at(-1)?.val || 0;
/** (บริสุทธิ์) companyfacts.facts → ชิ้นส่วนที่ SEC รายงานจริง { ttm, years (ใหม่→เก่า), nci } · ช่องที่ไม่มี = null */
function parts(facts, period) {
  const ends = [...new Set([...TAGS.cfo, ...TAGS.interest].flatMap((t) => series(facts, t)).filter((e) => fiscal(e) && e.end <= period).map((e) => e.end))].sort().reverse().slice(0, 3);
  const nci = instant(facts, 'MinorityInterest', period) + (instant(facts, 'RedeemableNoncontrollingInterestEquityCarryingAmount', period) || instant(facts, 'RedeemableNoncontrollingInterestEquityFairValue', period));
  const lease = instant(facts, 'OperatingLeaseLiability', period) || instant(facts, 'OperatingLeaseLiabilityCurrent', period) + instant(facts, 'OperatingLeaseLiabilityNoncurrent', period);
  return { ttm: pick((k) => trailing(facts, k, period)), years: ends.map((end) => ({ end, ...pick((k) => yearly(facts, k, end)) })), nci, lease };
}
/** (บริสุทธิ์) ชิ้นส่วน SEC + FCF ในตาราง { TTM, FY2025, … } (ดอลลาร์) → { base, basis, years, ttm, avg, nci, table } | null
 *  FCF ใช้ค่าต่ำกว่าเมื่อสองแหล่งต่างกัน (ตารางมักหักเงินลงทุนที่ไม่อยู่ใน capex) · ดอกเบี้ย TTM หาไม่ได้ = ปีบัญชีล่าสุด */
function combine(p, row = {}) {
  if (!p) return null;
  const known = p.years.find((y) => y.interest != null || y.income != null);
  let table = false;
  const one = (x, t) => {
    const src = { interest: x.interest ?? known?.interest, income: x.income ?? known?.income }, all = [x.fcf, t].filter(Number.isFinite);
    if ((src.interest == null && src.income == null) || !all.length) return null;
    const fcf = Math.min(...all), rate = x.rate ?? known?.rate ?? 0.21;
    if (fcf !== x.fcf) table = true;
    return { end: x.end, fcf, interest: src.interest || 0, rate, fcff: fcf + ((src.interest || 0) - (src.income || 0)) * (1 - rate) };
  };
  // ปีที่จบ ม.ค.–ก.พ. ป้าย FY ของแต่ละบริษัทไม่ตรงกัน → ไม่จับคู่กับตาราง
  const label = (end) => (+end.slice(5, 7) <= 2 ? null : 'FY' + end.slice(0, 4));
  const ttm = one(p.ttm, row.TTM), years = p.years.map((y) => one(y, row[label(y.end)])).filter(Boolean);
  if (!ttm) return null;
  const avg = years.length === 3 ? years.reduce((s, y) => s + y.fcff, 0) / 3 : null;
  const useAvg = avg != null && ttm.fcff < avg * 0.5, base = useAvg ? avg : ttm.fcff;
  return base > 0 ? { base, basis: useAvg ? 'avg3' : 'ttm', years, ttm, avg, nci: p.nci || 0, lease: p.lease || 0, table } : null;
}
/** ดึง + cache ตามงวดงบใน .queue/fcff · ดึงไม่ได้ = null */
async function load(sym, sec, o = {}) {
  if (!sec?.cik || !sec.statement) return null;
  const file = path.join(o.cacheDir || path.join(S.DIR, 'fcff'), sym + '.json'), key = `v6|${sec.statement.period}|${sec.statement.filed}`;
  try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.key === key) return c.parts; } catch (_) { /* ยังไม่มี cache */ }
  try {
    const get = o.getJson || require('./sec.js').getJson;
    const j = await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(sec.cik).padStart(10, '0')}.json`);
    const found = parts(j.facts || {}, sec.statement.period);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ key, parts: found }) + '\n');
    return found;
  } catch (_) { return null; }
}
module.exports = { parts, combine, load };
