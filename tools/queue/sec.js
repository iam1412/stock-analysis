'use strict';
/** ข้อเท็จจริงทางการจาก SEC (data.sec.gov · ฟรี · ไม่ใช้ AI) ของหุ้น US ที่ยื่น 10-Q/10-K:
 *  งบล่าสุดยื่นเมื่อไร · เหตุการณ์ใหญ่จากรหัส 8-K หลังวันวิเคราะห์ · EPS/กำไร/รายได้ TTM = ปีเต็ม + สะสมปีนี้ − สะสมช่วงเดียวกันปีก่อน
 *  ★ ไม่แน่ใจ = null (งวดใน XBRL ไม่ตรงงบล่าสุด · หาช่วงเทียบไม่เจอ) — ไม่เดา · EPS ก่อนแตกหุ้นไม่ได้ปรับย้อนหลัง ⇒ ใช้ตรวจทาน ไม่เขียนทับ */
const fs = require('fs'), path = require('path');
const S = require('./state.js');
const EC = require('../earnings-calendar.js');
const UA = () => (process.env.SEC_USER_AGENT || '').trim() || 'Gaohoon Research https://gaohoon.com';
const GAP_MS = 145, DAY = 86400000;   // ≤7 คำขอ/วินาที (SEC จำกัด 10)
// รหัส 8-K ที่ทำให้ตัวเลขต่อหุ้น/ตัวบริษัทเปลี่ยน — 1.01 (สัญญา) กว้างเกินไป ไม่นับ
const ITEMS = { '1.03': 'ล้มละลาย', '2.01': 'ซื้อ/ขาย/แยกกิจการเสร็จ', '3.01': 'แจ้งเพิกถอน', '4.02': 'งบเดิมเชื่อถือไม่ได้', '5.01': 'เปลี่ยนผู้มีอำนาจควบคุม' };
let next = 0;
async function getJson(url) {
  const t = Math.max(Date.now(), next); next = t + GAP_MS; await new Promise((r) => setTimeout(r, t - Date.now()));
  const r = await fetch(url, { headers: { 'user-agent': UA() }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('SEC HTTP ' + r.status);
  return r.json();
}
/** submissions → { statement:{filed,period,form}|null, events[] } (บริสุทธิ์) · ไม่มี 10-Q/10-K = null */
function filings(sub, since) {
  const r = sub.filings.recent; let st = null; const events = [];
  r.form.forEach((f, i) => {
    if (/^10-(K|Q|KT)(\/A)?$/.test(f) && r.reportDate[i] &&
        (!st || r.reportDate[i] > st.period || (r.reportDate[i] === st.period && r.filingDate[i] > st.filed))) {
      st = { form: f, filed: r.filingDate[i], period: r.reportDate[i] };
    }
    if (/^10-(K|Q|KT)\/A$/.test(f) && r.filingDate[i] >= since)
      events.push({ date: r.filingDate[i], item: f, what: 'แก้ไขงบที่ยื่นแล้ว' });
    if (/^8-K(\/A)?$/.test(f) && r.filingDate[i] >= since)
      for (const k of String(r.items?.[i] || '').split(',').map((x) => x.trim()))
        if (ITEMS[k]) events.push({ date: r.filingDate[i], item: k, what: ITEMS[k] });
  });
  return st ? { statement: st, events } : null;
}
/** งวดที่มีงบ 10-K/10-Q แล้ว ใช้ค่าจากงบเท่านั้น — 8-K อาจแนบงบของบริษัทอื่นที่กำลังควบรวม (WTRG: EPS 5.69 แทน 2.20) และหนังสือเชิญประชุมใส่กำไรคนละนิยาม/ผิดหน่วย (AIT)
 *  งวดที่ไม่มีในงบเลย = เก็บค่าจากเอกสารอื่นไว้ (FCX/CLX) (บริสุทธิ์) */
const PERIODIC = /^10-(K|Q|KT)(\/A)?$/, spanOf = (e) => `${e.start || ''}|${e.end}`;
function reported(rows) {
  const covered = new Set((rows || []).filter((e) => PERIODIC.test(e.form || '')).map(spanOf));
  return (rows || []).filter((e) => PERIODIC.test(e.form || '') || !covered.has(spanOf(e)));
}
/** ช่วงเดียวกันของปีก่อนบน "ฐานเดียวกับงบปี" — แยกกิจการแล้วบริษัทแก้ตัวเลขปีก่อนย้อนหลัง (SPGI/Mobility) ถ้าใช้ค่าที่แก้แล้วลบจากงบปีเดิม ธุรกิจที่แยกจะถูกนับซ้ำ
 *  = ค่าล่าสุดที่ยื่นไม่เกินวันยื่นงบปี · ไม่มีวันยื่น/ไม่มีค่าเก่า = ค่าล่าสุด (บริสุทธิ์) */
function onBasis(rows, prior, fy) {
  const same = rows.filter((e) => e.start === prior.start && e.end === prior.end);
  return (fy.filed && same.filter((e) => e.filed && e.filed <= fy.filed).sort((a, b) => (a.filed < b.filed ? -1 : a.filed > b.filed ? 1 : 0)).at(-1)) || prior;
}
/** ค่าเดิม ÷ ค่าที่แก้แล้วของงวดเดียวกัน เป็นอัตราแตกพาร์/รวมพาร์ (2, 3, 5, 1.5 หรือส่วนกลับ ±3%) → ตัวหาร | 1 (บริสุทธิ์) */
function splitRatio(before, after) {
  if (!(Math.abs(after) >= 0.05) || !(Math.abs(before) >= 0.05) || before * after < 0) return 1;
  const k = before / after, up = k > 1 ? k : 1 / k, whole = Math.abs(up - 1.5) < 0.045 ? 1.5 : Math.round(up);
  return whole >= 1.5 && whole <= 50 && Math.abs(up / whole - 1) <= 0.03 ? k : 1;
}
/** กำไรต่อหุ้น 12 เดือน = งบปี + ปีนี้ − ช่วงเดียวกันปีก่อน บนฐานจำนวนหุ้นเดียวกัน
 *  แตกพาร์ก่อนยื่นงบปี (NOW: 6.43 → 1.29) = งบปีเป็นฐานใหม่แล้ว ใช้ค่าปีก่อนที่แก้แล้ว · แตกหลังยื่นงบปี = หารงบปีและค่าเดิมด้วยอัตราแตก (บริสุทธิ์) */
function perShare(fy, y, p, old) {
  const k = splitRatio(old, p.val);
  if (k === 1) return fy.val + y.val - old;
  const pace = (x) => Math.abs(Math.log(Math.abs(fy.val * p.n / (x * fy.n)) || 1e-9));
  return pace(p.val) <= pace(old) ? fy.val + y.val - p.val : (fy.val - old) / k + y.val;
}
/** TTM ของ tag แรกที่งวดล่าสุดตรงกับ period ของงบ (บริสุทธิ์) */
function ttm(facts, tags, period) {
  for (const tag of tags) {
    const u = ((facts['us-gaap'] || {})[tag] || {}).units; if (!u) continue;
    const all = reported(u['USD/shares'] || u.USD), m = new Map(); for (const e of all) if (e.start) m.set(e.start + e.end, { ...e, n: Math.round((Date.parse(e.end) - Date.parse(e.start)) / DAY) });
    const v = [...m.values()], fy = v.filter((e) => e.n > 349 && e.n < 380 && e.end <= period).sort((a, b) => (a.end < b.end ? 1 : -1))[0];
    if (!fy) continue;
    if (fy.end === period) return fy.val;
    const y = v.find((e) => e.end === period && Math.abs(Date.parse(e.start) - Date.parse(fy.end)) < 8 * DAY);
    const p = y && v.find((e) => Math.abs(Date.parse(y.end) - Date.parse(e.end) - 365 * DAY) < 8 * DAY && Math.abs(e.n - y.n) < 8);
    if (p) { const old = onBasis(all, p, fy).val; return u['USD/shares'] ? perShare(fy, y, p, old) : fy.val + y.val - old; }
  }
  return null;
}
/** แท็กรายได้จากสัญญาอาจเป็นแค่ส่วนหนึ่งของรายได้รวม (ธนาคาร ผู้ให้เช่า ผู้ค้าโภคภัณฑ์) → ใช้ค่าสูงสุดของงวดเดียวกัน (บริสุทธิ์)
 *  แท็กที่มีเฉพาะใน 8-K (WTRG: รายได้ของคู่ควบรวม) ห้ามชนะแท็กที่อยู่ในงบ → ใช้แท็กจากงบก่อน ไม่มีเลยค่อยใช้ที่เหลือ */
const revenueOf = (facts, period) => {
  const filed = (t) => (facts['us-gaap']?.[t]?.units?.USD || []).some((e) => e.start && e.end === period && PERIODIC.test(e.form || ''));
  const max = (tags) => { const x = tags.map((t) => ttm(facts, [t], period)).filter((v) => v != null); return x.length ? Math.max(...x) : null; };
  return max(REVENUE.filter(filed)) ?? max(REVENUE);
};
const REVENUE = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet'];
/** บริษัทแก้รายได้ช่วงเดียวกันของปีก่อนเกิน 2% หลังยื่นงบปี = TTM ของตารางภายนอกอาจผสมคนละฐาน (บริสุทธิ์) */
function recast(facts, period) {
  for (const tag of REVENUE) {
    const rows = reported(facts['us-gaap']?.[tag]?.units?.USD).filter((e) => e.start), days = (e) => (Date.parse(e.end) - Date.parse(e.start)) / DAY;
    const fy = rows.filter((e) => days(e) > 349 && days(e) < 380 && e.end < period).sort((a, b) => (a.end < b.end ? -1 : 1)).at(-1);
    const y = fy && rows.find((e) => e.end === period && Math.abs(Date.parse(e.start) - Date.parse(fy.end)) < 8 * DAY);
    const p = y && rows.filter((e) => Math.abs(Date.parse(y.end) - Date.parse(e.end) - 365 * DAY) < 8 * DAY && Math.abs(days(e) - days(y)) < 8).at(-1);
    if (p) return Math.abs(p.val - onBasis(rows, p, fy).val) > 0.02 * Math.abs(p.val);
  }
  return false;
}
const round = (x, n) => (x == null ? null : Math.round(x * 10 ** n) / 10 ** n);
/** → { statement, events, eps, netIncome, revenue } | null (ไม่ใช่ผู้ยื่นในสหรัฐฯ/ดึงไม่ได้) · cache รายวัน */
async function official(sym, since, today, o = {}) {
  const ck = (o.ciks || EC.loadCiks() || {}), cik = ck[sym] || ck[sym.replace(/\./g, '-')]; if (!cik) return null;
  const dir = o.cacheDir || path.join(S.DIR, 'sec'), file = path.join(dir, `${sym}.json`), get = o.getJson || getJson;
  const useCache = !o.getJson || !!o.cacheDir;
  let c = null; if (useCache) { try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* ยังไม่มี cache */ } }
  if (c?.version !== 6 || c.cik !== String(cik)) c = null;
  if (o.refreshFilings || !c || c.day !== today || (!c.factsKey && (o.requireFacts ||
      c.statement.filed >= since || c.events.some((e) => e.date >= since)))) {
    const id = String(cik).padStart(10, '0');
    try {
      const f = !o.refreshFilings && c?.day === today ? c : filings(await get(`https://data.sec.gov/submissions/CIK${id}.json`), '');
      if (!f) return null;
      const { statement, events } = f;
      const revisions = events.filter((e) => e.item === '4.02' || e.item.endsWith('/A'));
      const key = JSON.stringify([statement, revisions]);
      const needFacts = o.requireFacts || statement.filed >= since || events.some((e) => e.date >= since);
      const next = { version: 6, cik: String(cik), day: today, statement, events,
        factsKey: null, eps: null, netIncome: null, revenue: null, recast: false };
      if (c?.factsKey === key) {
        Object.assign(next, { factsKey: key, eps: c.eps, netIncome: c.netIncome, revenue: c.revenue, recast: c.recast });
      } else if (needFacts) try {
        const facts = (await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${id}.json`)).facts || {};
        const p = statement.period;
        Object.assign(next, { factsKey: key, eps: round(ttm(facts, ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted'], p), 2),
          netIncome: ttm(facts, ['NetIncomeLoss', 'ProfitLoss'], p),
          revenue: revenueOf(facts, p), recast: recast(facts, p) });
      } catch (e) { if (o.strict && e.message !== 'SEC HTTP 404') throw e; /* metadata is still useful; leave facts eligible for retry */ }
      c = next;
    } catch (e) { if (o.strict) throw e; return null; }
    if (useCache) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.${require('node:crypto').randomUUID()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(c) + '\n');
      fs.renameSync(tmp, file);
    }
  }
  return { ...c, events: c.events.filter((e) => e.date >= since) };
}
const line = (x) => (!x ? '' : `\n[SEC official] ${x.statement.form} period ${x.statement.period} filed ${x.statement.filed} · TTM computed from XBRL: GAAP diluted EPS ${x.eps ?? 'n/a'}, net income ${x.netIncome ?? 'n/a'}, revenue ${x.revenue ?? 'n/a'} (EPS on the current share basis when the filing restated the prior year)${x.events.length ? ` · 8-K events after the last analysis: ${x.events.map((e) => `${e.date} item ${e.item}`).join(', ')}` : ''}`);
module.exports = { getJson, official, revenueOf, filings, ttm, reported, onBasis, recast, line, ITEMS };
