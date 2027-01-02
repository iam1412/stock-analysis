#!/usr/bin/env node
'use strict';

/**
 * engine-exec.js — รัน "engine ที่ build bake แล้ว" ของทุกรายงานจริง ใน mock DOM (ชั้น execution)
 *
 * ปิดช่องโหว่ที่ gate ชั้นอื่นมองไม่เห็น: **JS ที่ parse ผ่าน (syntax ถูก) แต่ throw ตอน "รันจริง"**
 *   - check-site.js แค่ `new Function(body)` ตรวจ syntax + เช็คว่า id ที่อ้างมีจริง — ไม่เคย "รัน" โค้ด
 *   - ตัวอย่างจริง (บั๊กที่เคยหลุดขึ้นเว็บ): report-data.chart.dataFmt = "v.toFixed(2)" — engine เอาไป bake
 *     ในป้ายจุดกราฟซึ่งอยู่ใน scope `data.forEach((d,i)=>…)` ที่ไม่มีตัวแปร `v` → ReferenceError กลาง forEach
 *     → ทั้ง IIFE ล้มก่อนเซ็ต innerHTML → กราฟว่าง + gauge + เครื่องคิดเลข MOS ดับหมด แต่ check-site เห็นแค่ "syntax ผ่าน"
 *
 * วิธีตรวจ: expand รายงาน → ดึง <script> ตัว engine (ตัวที่อ้าง priceChart) → รันใน mock DOM ที่ mock เฉพาะ
 * surface ที่ engine แตะ (getElementById/querySelector + .innerHTML/.style/.value/.addEventListener) แล้ว assert ว่า
 *   (1) ไม่ throw  (2) กราฟถูกวาดจริง (priceChart.innerHTML มี <path + <circle)  (3) เข็ม gauge ถูกตั้งตำแหน่ง
 *   (4) เครื่องคิดเลข MOS ทำงาน (mosOut มีผลลัพธ์)
 * engine เป็น IIFE ที่อ้าง `document` เป็น global ตัวเดียว → ใส่เป็น parameter ของ new Function ก็รันได้
 * โดยไม่ต้องใช้ vm/ไม่มี dependency (เข้ากับกฎ repo: ตัว gate ไม่มี dependency ภายนอก)
 *
 * รัน: node test/engine-exec.js   (npm run test:engine — อยู่ใน `npm run verify`)
 * exit 0 = ทุกรายงาน render ผ่าน, 1 = มี engine ที่ throw/ไม่วาดผล (หรือ harness เองพัง = ห้ามเชื่อผล)
 */

const fs = require('fs');
const path = require('path');
const { renderEngine, THEME_DEFAULTS } = require('../build.js');
const RS = require('../tools/report-source.js');   // ใบ v2 + v3 (Plan 2b) — ทางเดียวกับ build: loadReportSource → expandReport

const SA = require('../tools/site-assets.js');

// เว็บจริงใช้โค้ดชุดเดียวใน /static/site/report.js ที่อ่านตัวเลขจาก report-data → ต้องวาดได้เหมือนชุดที่พิมพ์ค่าลงไปทุกใบ
const { REPORT_DATA_RE } = require('../tools/report-meta.js');
const shared = (() => { const src = SA.sharedEngine(fs.readFileSync(path.join(__dirname, '../_template/engine.js'), 'utf8'), THEME_DEFAULTS); return (html) => `var _D=${html.match(REPORT_DATA_RE)[1]};\n` + src; })();
const drawn = (d) => JSON.stringify(Object.keys(d.els).sort().map((k) => [k, d.els[k].innerHTML, d.els[k].style, d.els[k].attrs]));

const REPORTS_DIR = path.join(__dirname, '..', 'reports');

// ---------- mock DOM (เฉพาะ surface ที่ _template/engine.js แตะ) ----------
function makeEl() {
  return { innerHTML: '', value: '', style: {}, attrs: {}, addEventListener() {}, setAttribute(k, v) { this.attrs[k] = v; }, getBoundingClientRect: () => ({ width: 320 }) };
}
function makeDoc(seedPx) {
  const els = Object.create(null);
  const get = (id) => els[id] || (els[id] = makeEl());
  if (seedPx != null) get('pxIn').value = String(seedPx);
  return {
    els,
    getElementById: (id) => get(id),
    querySelector: (sel) => get('qs:' + sel), // เช่น "#mFair .lab"
  };
}

// ดึงเนื้อ <script> ตัว engine (ตัวที่อ้าง priceChart) — ข้าม data block (application/json) และ <script src>
function extractEngine(html) {
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    if (/\btype\s*=\s*["']application\/json["']/i.test(attrs)) continue;
    if (/getElementById\(["']priceChart["']\)/.test(m[2])) return m[2];
  }
  return null;
}

// รัน engine ใน mock DOM → { ok, error, doc }
// phone = จอแคบ (matchMedia ตอบว่าใช่) → กราฟวาดตามความกว้างจริง 320 หน่วย
function runEngine(body, seedPx, phone) {
  const doc = makeDoc(seedPx);
  try {
    // engine = IIFE ที่อ้าง document เป็น global เท่านั้น → ส่งเป็น parameter (ปิด scope ภายนอก, ไม่ต้องใช้ vm)
    // eslint-disable-next-line no-new-func
    if (phone) new Function('document', 'matchMedia', 'innerWidth', 'addEventListener', body)(doc, () => ({ matches: true }), 390, () => {});
    else new Function('document', body)(doc);
    return { ok: true, doc };
  } catch (e) {
    return { ok: false, error: e, doc };
  }
}

// ค่า default ของช่องราคา (#pxIn value="…") เพื่อให้ calc() คำนวณ MOS ได้จริง — ไม่เจอ → 100 (ยังคำนวณได้)
function seedFromHtml(html) {
  const m = html.match(/id=["']pxIn["'][^>]*\bvalue=["']([^"']*)["']/i);
  const v = m ? parseFloat(m[1]) : NaN;
  return isFinite(v) && v > 0 ? v : 100;
}

// assert การ render ของ doc หลังรัน engine → array ของข้อความ error (ว่าง = ผ่าน)
function assertRendered(doc) {
  const e = [];
  const chart = doc.els.priceChart;
  if (!chart || !chart.innerHTML) e.push('priceChart.innerHTML ว่าง (กราฟไม่ถูกวาด — engine ดับก่อนถึง innerHTML?)');
  else {
    if (!chart.innerHTML.includes('<path')) e.push('กราฟไม่มี <path> (เส้นราคา/พื้นที่ไม่ถูกวาด)');
    if (!chart.innerHTML.includes('<circle')) e.push('กราฟไม่มี <circle> (จุดข้อมูลไม่ถูกวาด)');
  }
  const cur = doc.els.mCur, fair = doc.els.mFair;
  if (!cur || !/%$/.test(String(cur.style.left || ''))) e.push('เข็ม gauge "ปัจจุบัน" (#mCur) ไม่ถูกตั้งตำแหน่ง (style.left)');
  if (!fair || !/%$/.test(String(fair.style.left || ''))) e.push('เข็ม gauge "เหมาะสม" (#mFair) ไม่ถูกตั้งตำแหน่ง (style.left)');
  const mos = doc.els.mosOut;
  if (!mos || !/MOS/.test(String(mos.innerHTML || ''))) e.push('เครื่องคิดเลข MOS (#mosOut) ไม่ให้ผลลัพธ์ (calc() ไม่ทำงาน)');
  // พิกัด NaN/Infinity = render "สำเร็จแต่ล่องหน" (เช่น min==max → ys หาร 0, fv=0 → MOS Infinity) — substring <path>/<circle> ยังผ่าน จึงต้องเช็คเพิ่ม
  const bad = /NaN|Infinity/;
  if (chart && bad.test(String(chart.innerHTML))) e.push('priceChart มีพิกัด NaN/Infinity (กราฟล่องหน — bounds degenerate/ข้อมูลไม่เป็นตัวเลข)');
  if (cur && bad.test(String(cur.style.left || ''))) e.push('#mCur.left = NaN/Infinity (gauge bounds degenerate)');
  if (fair && bad.test(String(fair.style.left || ''))) e.push('#mFair.left = NaN/Infinity (gauge bounds degenerate)');
  if (mos && bad.test(String(mos.innerHTML || ''))) e.push('#mosOut = NaN/Infinity (fv=0?)');
  return e;
}

// กราฟจอแคบ: viewBox = ความกว้างจริง · ตัวหนังสือ ≥ 11px · วันที่ไม่เกิน 5 ป้าย · ไม่มีป้ายล้นขอบ → array ของข้อความ error
function assertPhone(doc) {
  const e = [], c = doc.els.priceChart, box = String(c.attrs.viewBox || '');
  if (!/^0 0 320 \d+$/.test(box)) e.push('จอแคบ: viewBox ไม่ตรงความกว้างจริง: ' + box);
  const H = +box.split(' ')[3], texts = [...c.innerHTML.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" text-anchor="(\w+)" font-size="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x: +m[1], y: +m[2], a: m[3], f: +m[4], w: [...m[5].replace(/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g, '')].length * 7.3 }));
  if (texts.some((t) => t.f < 11)) e.push('จอแคบ: ตัวหนังสือเล็กกว่า 11px');
  const dates = texts.filter((t) => t.y === H - 12); if (dates.length > 5 || !dates.length) e.push(`จอแคบ: ป้ายวันที่ ${dates.length} ป้าย`);
  for (const t of texts) { const l = t.a === 'end' ? t.x - t.w : t.a === 'start' ? t.x : t.x - t.w / 2; if (l < -2 || l + t.w > 322) e.push(`จอแคบ: ป้ายล้นขอบ x=${t.x}`); }
  const box4 = (t) => { const l = t.a === 'end' ? t.x - t.w : t.a === 'start' ? t.x : t.x - t.w / 2; return [l, l + t.w, t.y - 9, t.y]; };
  texts.forEach((t, i) => texts.slice(i + 1).forEach((u) => { const a = box4(t), b = box4(u); if (a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]) e.push(`จอแคบ: ป้ายทับกัน (${t.x},${t.y}) (${u.x},${u.y})`); }));
  return e;
}

// ---------- meta self-check: พิสูจน์ว่า harness "จับของพังได้จริง" (ไม่ใช่ no-op) ----------
// engine ที่ดี → ok + วาดผลครบ ; engine ที่จงใจทำพังแบบบั๊กจริง (ป้ายจุดอ้าง v นอก scope) → ต้องจับเป็น throw
function selfCheck() {
  const fails = [];
  const good = renderEngine({
    theme: { accent: '#0071e3' },
    chart: { data: [['a', 1], ['b', 2], ['c', 3]], min: 1, max: 3, grid: [1, 2, 3], fairLine: 2, currency: '฿', highlight: [0, 2] },
    gauge: { min: 1, max: 4, cur: 3, fair: 2 }, fv: 2,
  });
  const body = extractEngine(good);
  if (!body) { fails.push('selfCheck: extractEngine คืน null กับ engine ปกติ'); return fails; }
  const rGood = runEngine(body, 100);
  if (!rGood.ok) fails.push('selfCheck: engine ปกติกลับ throw: ' + (rGood.error && rGood.error.message));
  else { const ar = assertRendered(rGood.doc); if (ar.length) fails.push('selfCheck: engine ปกติ render ไม่ครบ: ' + ar.join(' / ')); }
  // จำลองบั๊ก dataFmt: ป้ายจุด (scope data.forEach) ใช้ ${cur}${v} ที่ไม่มี v → ต้อง throw
  const broken = body.replace('${cur}${d[1]}', '${cur}${v}');
  if (broken === body) fails.push('selfCheck: หา token ป้ายจุด ${cur}${d[1]} ไม่เจอ (engine เปลี่ยนรูปแบบ? อัปเดต self-check)');
  else if (runEngine(broken, 100).ok) fails.push('selfCheck: engine ที่อ้าง v นอก scope ไม่ถูกจับเป็น throw (harness เป็น no-op!)');
  // bounds degenerate (min==max → ys หาร 0 → พิกัด NaN, fv=0 → MOS Infinity) — engine ไม่ throw แต่ render ล่องหน → assertRendered ต้องจับ
  const degen = renderEngine({ theme: { accent: '#0071e3' }, chart: { data: [['a', 2], ['b', 2], ['c', 2]], min: 2, max: 2, grid: [2], fairLine: 2, currency: '฿', highlight: [0, 2] }, gauge: { min: 2, max: 2, cur: 2, fair: 2 }, fv: 0 });
  const rDeg = runEngine(extractEngine(degen), 100);
  if (rDeg.ok && assertRendered(rDeg.doc).length === 0) fails.push('selfCheck: bounds degenerate (พิกัด NaN/Infinity) ไม่ถูกจับ — guard NaN ใน assertRendered หาย?');
  // XSS: label ที่มี markup ต้องถูก escape ก่อนเข้า innerHTML (renderEngine ข้าม validate → ทดสอบ escape ที่ sink ของ engine)
  const xss = renderEngine({ theme: { accent: '#0071e3' }, chart: { data: [['<img src=x onerror=alert(1)>', 1], ['b', 2], ['c', 3]], min: 1, max: 3, grid: [1, 2, 3], fairLine: 2, currency: '฿', highlight: [0, 2] }, gauge: { min: 1, max: 4, cur: 3, fair: 2 }, fv: 2 });
  const rXss = runEngine(extractEngine(xss), 100);
  if (!rXss.ok) fails.push('selfCheck: engine กับ label markup กลับ throw: ' + (rXss.error && rXss.error.message));
  else {
    const ih = String(rXss.doc.els.priceChart.innerHTML || '');
    if (/<img src=x onerror/.test(ih)) fails.push('selfCheck: label <img onerror> หลุดเข้า innerHTML แบบไม่ escape (XSS sink ไม่ถูกปิด!)');
    if (!/&lt;img src=x onerror/.test(ih)) fails.push('selfCheck: label ที่มี markup ควรถูก escape เป็น &lt;img ใน innerHTML');
  }
  // calc(): input ที่ parseFloat เป็น Infinity (เช่น "1e400") ต้องขึ้น placeholder ไม่ใช่ "MOS = -Infinity%" (guard !isFinite)
  const rInf = runEngine(body, '1e400');
  if (rInf.ok && /Infinity/.test(String((rInf.doc.els.mosOut || {}).innerHTML || ''))) fails.push('selfCheck: pxIn=1e400 (→Infinity) → MOS โชว์ "Infinity" (guard !isFinite ใน calc หาย?)');
  return fails;
}

function main() {
  const argv = process.argv.slice(2);
  console.log('\n⚙️  engine-exec: รัน engine ในทุกรายงาน (mock DOM)\n');

  // 0) harness ต้องเชื่อถือได้ก่อน
  const sc = selfCheck();
  if (sc.length) {
    console.log('❌ self-check ของ harness ล้มเหลว — ผลตรวจเชื่อไม่ได้:');
    for (const m of sc) console.log('    ✗ ' + m);
    process.exit(1);
  }
  console.log('  ✓ self-check: harness จับ engine ที่ throw ได้ + engine ปกติ render ครบ');

  if (!fs.existsSync(REPORTS_DIR)) { console.error('❌ ไม่พบโฟลเดอร์ reports/'); process.exit(1); }
  let entries = RS.list(REPORTS_DIR);
  if (argv.length) { const want = new Set(argv.map((a) => a.replace(/\.(html|json)$/i, '').toUpperCase())); entries = entries.filter((e) => want.has(e.symbol.toUpperCase())); }
  if (!entries.length) { console.error('❌ ไม่พบไฟล์รายงานให้ตรวจ'); process.exit(1); }

  let fail = 0;
  const bad = [];
  for (const e of entries) {
    const f = e.name;
    let html;
    try { html = RS.renderedHtml(e.symbol, REPORTS_DIR); }
    catch (err) { bad.push({ f, errs: ['render throw: ' + err.message] }); fail++; continue; }
    const body = extractEngine(html);
    if (!body) { bad.push({ f, errs: ['ไม่พบสคริปต์ engine (ที่อ้าง priceChart)'] }); fail++; continue; }
    const r = runEngine(body, seedFromHtml(html));
    if (!r.ok) { bad.push({ f, errs: ['engine throw ตอนรัน: ' + (r.error && r.error.message)] }); fail++; continue; }
    const errs = assertRendered(r.doc), ph = runEngine(body, seedFromHtml(html), true);
    errs.push(...(ph.ok ? [...assertRendered(ph.doc), ...assertPhone(ph.doc)] : ['engine throw บนจอแคบ: ' + ph.error.message]));
    for (const [phone, was] of [[false, r], [true, ph]]) { const now = runEngine(shared(html), seedFromHtml(html), phone); if (!now.ok) errs.push('report.js throw: ' + now.error.message); else if (drawn(now.doc) !== drawn(was.doc)) errs.push(`report.js วาด${phone ? 'บนจอแคบ' : ''}ไม่เหมือน engine ของใบนี้`); }
    if (errs.length) { bad.push({ f, errs }); fail++; }
  }

  for (const b of bad) { console.log(`  ✗ ${b.f}`); for (const e of b.errs) console.log(`      ${e}`); }

  console.log('\n' + '─'.repeat(50));
  console.log(`engine-exec: ${entries.length - fail}/${entries.length} รายงาน render ผ่าน`);
  if (fail) { console.log(`\n❌ มี ${fail} รายงานที่ engine พังตอนรันจริง — ห้าม push\n`); process.exit(1); }
  console.log('\n✅ ทุกรายงาน: กราฟ + gauge + เครื่องคิดเลข MOS รันได้จริง\n'); process.exit(0);
}

if (require.main === module) main();
module.exports = { makeDoc, extractEngine, runEngine, assertRendered, seedFromHtml, selfCheck };
