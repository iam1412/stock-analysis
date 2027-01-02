#!/usr/bin/env node
'use strict';

/**
 * build-test.js — unit test ของพฤติกรรม build.js เรื่อง "เครดิตโมเดล AI" + freshHash
 * (สิ่งที่ check-reports ตรวจ source / check-site ตรวจ dist มองไม่เห็นระดับฟังก์ชัน)
 *
 * ครอบ:
 *   - freshHash         : meta ai-model ถูกตัดออกจาก hash → เปลี่ยน/เพิ่มโมเดลแล้ว "อัปเดตล่าสุด" ไม่ขยับ
 *                         แต่เนื้อหาวิเคราะห์จริงเปลี่ยน → hash ต้องเปลี่ยน
 *   - extractMeta       : อ่าน aiModel จาก <meta name="ai-model"> (null เมื่อไม่มี)
 *   - injectModelCredit : แทน "สร้างด้วย stock-analyzer workflow" → เครดิตโมเดล + fallback ผนวกท้าย <footer>
 *   - decorateReport    : per-report model ไหลจาก meta → footer ถูกตัว, ไม่เหลือ workflow text, ตกลงค่ากลางได้
 *
 * รัน: node test/build-test.js   (npm run test:build) — require build.js แบบไม่รัน build จริง (guard ใน build.js)
 * exit 0 = ผ่าน, 1 = build.js มีพฤติกรรมผิด
 */

const b = require('../build.js');

let n = 0, fails = 0;
const ok = (cond, desc) => { n++; if (cond) console.log('  ✓ ' + desc); else { console.log('  ✗ ' + desc); fails++; } };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

console.log('\n🧪 build-test: เครดิตโมเดล AI + freshHash\n');

// fixture HTML ขั้นต่ำ (มี/ไม่มี meta ai-model, บล็อก stock-meta, footer แบบ workflow text)
const WF = 'Stock Analysis Dashboard • ข้อมูล ณ 1 ม.ค. 2026 • สร้างด้วย stock-analyzer workflow';
const smBlock = (o) => o == null ? '' : `\n<script type="application/json" id="stock-meta">\n${typeof o === 'string' ? o : JSON.stringify(o)}\n</script>`;
const doc = (model, footer, sm) =>
  `<!DOCTYPE html><html lang="th"><head><title>X (X)</title>` +
  (model ? `\n<meta name="ai-model" content="${model}">` : '') +
  smBlock(sm) +
  `</head><body><h1>X</h1><footer>${footer}</footer></body></html>`;

const withOpus = doc('Claude Opus 4.8', WF);
const withSonnet = doc('Claude Sonnet 4.6', WF);
const noTag = doc(null, WF);

// ── freshHash: ประทับ/เปลี่ยนโมเดล = metadata ไม่นับเป็นอัปเดต ──
ok(b.freshHash(withOpus) === b.freshHash(withSonnet), 'freshHash: เปลี่ยนรุ่นโมเดล (Opus↔Sonnet) → hash เท่าเดิม (วันที่ไม่ขยับ)');
ok(b.freshHash(withOpus) === b.freshHash(noTag), 'freshHash: มี/ไม่มี meta ai-model → hash เท่าเดิม');
ok(b.freshHash(withOpus) !== b.freshHash(doc('Claude Opus 4.8', WF + ' EXTRA')), 'freshHash: เนื้อหาวิเคราะห์จริงเปลี่ยน → hash เปลี่ยน (ยังจับการอัปเดตได้)');

// ── extractMeta: อ่านโมเดลจาก tag ──
ok(b.extractMeta(withOpus, 'X').aiModel === 'Claude Opus 4.8', 'extractMeta: อ่าน aiModel จาก meta tag');
ok(b.extractMeta(noTag, 'X').aiModel === null, 'extractMeta: ไม่มี tag → aiModel = null');

// ── extractMeta: ดึง desc (คำโปรยธุรกิจ) จาก <div class="sub"> ใต้ <h1> + ถอด entity ──
const withSub = `<!DOCTYPE html><html lang="th"><head><title>X (X)</title></head><body><h1>Acme</h1><div class="sub">ผลิตชิป A &amp; B • cloud</div><footer>f</footer></body></html>`;
ok(b.extractMeta(withSub, 'X').desc === 'ผลิตชิป A & B • cloud', 'extractMeta: ดึง desc จาก .sub + ถอด &amp; → & (กัน double-escape)');
ok(b.extractMeta(noTag, 'X').desc === '', 'extractMeta: ไม่มี .sub → desc = "" (การ์ด fallback ไป title)');

// ── injectModelCredit: replace + fallback ──
const repl = b.injectModelCredit(withOpus, 'Claude Opus 4.8');
ok(!/สร้างด้วย\s*stock-analyzer\s*workflow/.test(repl), 'injectModelCredit: ลบข้อความ "stock-analyzer workflow" เดิม');
ok(/Claude Opus 4\.8/.test(repl) && /Anthropic/.test(repl), 'injectModelCredit: ใส่เครดิตโมเดล + Anthropic แทนที่');
const gpt = b.injectModelCredit(withOpus, 'gpt-6.2-sol');
ok(/<b>gpt-6\.2-sol<\/b> · OpenAI/.test(gpt), 'injectModelCredit: GPT ได้เครดิต OpenAI');
const fb = b.injectModelCredit(doc('Claude Opus 4.8', 'footer ธรรมดาไม่มี workflow text'), 'Claude Sonnet 4.6');
ok(/Claude Sonnet 4\.6/.test(fb) && /<\/footer>/.test(fb), 'injectModelCredit: fallback ผนวกเครดิตเข้า <footer> เมื่อไม่มีข้อความเดิม');

// ── injectFooterCopyright: นำหน้าแถวแรกของ footer, idempotent, ไม่มี footer = ไม่พัง ──
const cpDoc = b.injectFooterCopyright(doc('Claude Opus 4.8', WF));
ok(cpDoc.includes(`<footer>${b.COPYRIGHT} • Stock Analysis Dashboard`), 'injectFooterCopyright: แทรกนำหน้าข้อความแถวแรกใน <footer>');
ok(b.injectFooterCopyright(cpDoc) === cpDoc, 'injectFooterCopyright: idempotent — เรียกซ้ำไม่ต่อข้อความซ้อน');
const cpStyled = b.injectFooterCopyright(`<body><footer style="color:#5f6675">ติดต่อ</footer></body>`);
ok(cpStyled.includes(`<footer style="color:#5f6675">${b.COPYRIGHT} • ติดต่อ`), 'injectFooterCopyright: <footer> ที่มี attribute → แทรกหลังปิดแท็กเปิด ไม่ทับ attribute');
const cpNone = '<body><h1>X</h1></body>';
ok(b.injectFooterCopyright(cpNone) === cpNone, 'injectFooterCopyright: ไม่มี <footer> → คืนค่าเดิม (ไม่พัง)');

// ── ท้ายเว็บกลาง: เมนูเลือกคอลัมน์เอง ไม่ลิงก์หาตัวเอง · รายงานยกวันที่กับโมเดลของใบมา ──
{
  const SF = require('../tools/site-footer.js'), ls = [{ href: '/all/th', label: 'ไทย' }, { href: '/info/a', label: 'A & B' }];
  const m = SF.menu(ls, '/all/th'); ok(!m.includes('รายชื่อหุ้น') && m.includes('<a href="/info/a">A &amp; B</a>'), 'menu: ตัดหน้าตัวเองและคอลัมน์ว่าง');
  const pg = '<html><head></head><body><footer>x • ข้อมูล ณ 27 ธ.ค. 2569 • 🤖 วิเคราะห์และจัดทำด้วย AI · <b>GPT-6.2-SOL</b> · OpenAI<br>y</footer></body></html>', w = SF.swap(pg, ls);
  ok(/<nav class="fnav"[\s\S]*<footer class="sft">[\s\S]*ข้อมูล ณ 27 ธ\.ค\. 2569 · 🤖 วิเคราะห์และจัดทำด้วย AI · <b>GPT-6\.2-SOL<\/b> · OpenAI · ติดต่อ/.test(w) && w.split('<footer').length === 2 && SF.swap(w, ls) === w, 'swap: วันที่และโมเดลของใบอยู่ครบ เรียกซ้ำไม่เพิ่ม');
  ok(SF.swap('<html><head></head><body><footer>เก่า</footer></body></html>', ls).includes('<footer>เก่า</footer>'), 'swap: อ่านข้อมูลใบไม่ได้ → คงข้อความเดิม');
}

// ── decorateReport: per-report model end-to-end ──
const rec = (html, s) => ({ symbol: s, file: s + '.html', ...b.extractMeta(html, s), updated: '2026-01-01T00:00:00Z', hash: 'x' });
const decOpus = b.decorateReport(withOpus, rec(withOpus, 'X'));
ok(/🤖[^<]*<b>Claude Opus 4\.8<\/b>\s*·\s*Anthropic/.test(decOpus), 'decorateReport: footer โชว์โมเดลของ report (Opus)');
ok(decOpus.includes(`<footer>${b.COPYRIGHT} • `), 'decorateReport: footer หน้ารายงานขึ้นต้นด้วย copyright');
ok(!/สร้างด้วย\s*stock-analyzer\s*workflow/.test(decOpus), 'decorateReport: ไม่เหลือ workflow text ใน output');
{ const h = b.decorateReport('<html><head></head><body><header><h1>X</h1></header><script type="application/json" id="report-data">{}</script></body></html>', { symbol: 'X', name: 'X', updated: '2026-12-01' });
  ok(/id="updRel"/.test(h) && !/id="(?:viewCount|voteBar|likeBtn|dislikeBtn)"|👁|👍|👎/u.test(h) && /\/api\/views\//.test(h), 'decorateReport: ไม่แสดงยอดดูและ 👍 👎 แต่ยังนับวิว'); }
ok(/<b>Claude Sonnet 4\.6<\/b>/.test(b.decorateReport(withSonnet, rec(withSonnet, 'Y'))), 'decorateReport: per-report — report tag=Sonnet → footer=Sonnet (ไม่ใช่ค่ากลาง)');
ok(new RegExp('<b>' + reEsc(b.AI_MODEL) + '</b>').test(b.decorateReport(noTag, rec(noTag, 'Z'))), `decorateReport: ไม่มี tag → ใช้ค่ากลาง AI_MODEL (${b.AI_MODEL})`);

// ── extractMetrics: อ่านบล็อก stock-meta → metric สำหรับเรียง index ──
const SM = { symbol: 'X', currency: 'USD', price: 100, fairValue: 120, mos: 16.7, upside: 20, pe: 15, dividendYield: 2.5, roe: 18 };
const withSM = doc('Claude Opus 4.8', WF, SM);
const em = b.extractMetrics(withSM);
ok(em && em.mos === 16.7 && em.upside === 20 && em.pe === 15 && em.dividendYield === 2.5 && em.roe === 18, 'extractMetrics: อ่าน metric ครบ (mos/upside/pe/dividendYield/roe)');
ok(b.extractMetrics(doc('Claude Opus 4.8', WF)) === null, 'extractMetrics: ไม่มีบล็อก → null');
ok(b.extractMetrics(doc('Claude Opus 4.8', WF, '{bad json')) === null, 'extractMetrics: JSON เสีย → null (ไม่ throw)');
ok((() => { const r = b.extractMetrics(doc('Claude Opus 4.8', WF, { mos: 5 })); return r && r.mos === 5 && r.pe === null; })(), 'extractMetrics: key ที่ไม่มี → null (ไม่ใช่ undefined)');
// ── extractMetrics: market (TH/US) derive จาก currency — ใช้กรองตลาดหน้า index ──
ok(em && em.market === 'US', "extractMetrics: currency USD → market 'US'");
ok(b.extractMetrics(doc('Claude Opus 4.8', WF, { ...SM, currency: 'THB' })).market === 'TH', "extractMetrics: currency THB → market 'TH'");
ok(b.extractMetrics(doc('Claude Opus 4.8', WF, { mos: 5 })).market === null, 'extractMetrics: ไม่มี currency → market = null (ไม่ใส่ data-market บนการ์ด)');

// ── pickHighlight / computeLeaders: เลือก "จุดเด่น" ของหุ้นสำหรับการ์ดหน้า index ──
const HLM = (o) => ({ mos: null, upside: null, pe: null, dividendYield: null, roe: null, ...o });
ok(b.pickHighlight(null) === null, 'pickHighlight: ไม่มี metrics → null');
ok(b.pickHighlight(HLM({ roe: 5, pe: 30, dividendYield: 1 })) === null, 'pickHighlight: ไม่มีค่าเด่นพอ (ทุก metric tier<2) → null');
{
  const h = b.pickHighlight(HLM({ roe: 141, pe: 36 }), { roe: 141 });
  ok(h && h.cls === 'qual' && /^ROE 141%$/.test(h.value) && h.lead && h.icon === '👑' && /สูงสุดในกลุ่ม/.test(h.desc),
    'pickHighlight: ROE 141 + เป็นผู้นำกลุ่ม → ป้าย ROE มงกุฎ "สูงสุดในกลุ่ม"');
}
{
  const h = b.pickHighlight(HLM({ roe: 30, pe: 26 }), { roe: 141 }); // ROE ดีแต่ไม่ใช่ผู้นำ (AAPL 141)
  ok(h && h.cls === 'qual' && /^ROE 30%$/.test(h.value) && !h.lead && h.icon === '💎',
    'pickHighlight: ROE 30 ไม่ใช่ผู้นำ → ป้าย ROE ไม่มีมงกุฎ (ใช้คำบรรยาย tier)');
}
{
  const h = b.pickHighlight(HLM({ pe: 7.5, dividendYield: 6.7, mos: 9, upside: 9.6 }), { pe: 7.5, dividendYield: 7.9 });
  ok(h && h.cls === 'cheap' && /^P\/E 7\.5$/.test(h.value) && h.lead && /ต่ำสุดในกลุ่ม/.test(h.desc),
    'pickHighlight: P/E ต่ำสุดในกลุ่ม ชนะ Yield ที่ไม่ใช่ผู้นำ (leader bonus ใน tier เดียวกัน) + ข้าม mos tier1');
  ok(b.pickHighlight(HLM({ upside: 90 })) === null, 'pickHighlight: Upside ไม่เป็นป้าย (ข้อมูลเดียวกับ MOS)');
}
{
  const h = b.pickHighlight(HLM({ dividendYield: 7.9, pe: 10.7 }), { dividendYield: 7.9, pe: 7.5 });
  ok(h && h.cls === 'inc' && /^Yield 7\.9%$/.test(h.value) && h.lead,
    'pickHighlight: Yield tier3 (ผู้นำ) ชนะ P/E tier2 (tier สำคัญกว่า leader)');
}
ok((() => { const L = b.computeLeaders([{ metrics: HLM({ roe: 30 }) }, { metrics: HLM({ roe: 141 }) }, { metrics: HLM({ pe: 8 }) }]); return L.roe === 141 && L.pe === 8; })(),
  'computeLeaders: หาค่าดีสุดต่อ metric (roe = max, pe = min)');
ok((() => { const L = b.computeLeaders([{ metrics: HLM({ pe: -5 }) }, { metrics: HLM({ pe: 9 }) }]); return L.pe === 9; })(),
  'computeLeaders: P/E ติดลบ (ขาดทุน) ไม่นับเป็นผู้นำ');

// ── freshHash: ตัดบล็อก stock-meta ออก (เปลี่ยนตัวเลข metric ไม่ดันวันที่) ──
const smA = doc('Claude Opus 4.8', WF, { symbol: 'X', mos: 10, pe: 15 });
const smB = doc('Claude Opus 4.8', WF, { symbol: 'X', mos: 99, pe: 99 });
ok(b.freshHash(smA) === b.freshHash(smB), 'freshHash: เปลี่ยนตัวเลขในบล็อก stock-meta → hash เท่าเดิม (วันที่ไม่ขยับ)');
ok(b.freshHash(withOpus) === b.freshHash(smA), 'freshHash: มี/ไม่มีบล็อก stock-meta → hash เท่าเดิม');
ok(b.freshHash(smA) !== b.freshHash(doc('Claude Opus 4.8', WF + ' XTRA', { symbol: 'X', mos: 10 })), 'freshHash: เนื้อหาจริง (นอกบล็อก) เปลี่ยน → hash เปลี่ยน');

// ── expandReport: template system (content-only source → HTML เต็มตอน build/ตรวจ) ──
const threw = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const NEWDOC = `<!DOCTYPE html><html lang="th"><head><title>X (X)</title>
<meta name="ai-model" content="Claude Opus 4.8">
<script type="application/json" id="report-data">
{"theme":{"accent":"#0071e3","accentDark":"#0058b9"},"chart":{"data":[["a",1],["b",2],["c",3]],"min":1,"max":3,"grid":[1,2,3],"fairLine":2,"currency":"฿","highlight":[0,2]},"gauge":{"min":1,"max":4,"cur":3,"fair":2},"fv":2}
</script>
<!--TEMPLATE:STYLE--></head><body><div class="wrap"><h1>X</h1></div><!--TEMPLATE:ENGINE--></body></html>`;

ok(b.expandReport('<html>ไม่มี marker</html>') === '<html>ไม่มี marker</html>', 'expandReport: source เก่า (ไม่มี marker) → คืนค่าเดิมเป๊ะ (identity, ไม่กระทบ 117 ไฟล์เดิม)');
{
  const ex = b.expandReport(NEWDOC);
  ok(!ex.includes('<!--TEMPLATE:STYLE-->') && !ex.includes('<!--TEMPLATE:ENGINE-->'), 'expandReport: แทน marker STYLE+ENGINE หมด (ไม่เหลือ marker ใน output)');
  ok(/<style>[\s\S]*--blue:#0071e3[\s\S]*<\/style>/.test(ex), 'expandReport: inject <style> + ใส่ธีม accent (--blue:#0071e3)');
  ok(/const FV=2\b/.test(ex), 'expandReport: engine bake const FV เป็น literal (gate E08/E15 regex เจอ)');
  ok(/getElementById\("mCur"\)\.style\.left=gpos\(3\)/.test(ex) && /mFair"\)\.style\.left=gpos\(2\)/.test(ex), 'expandReport: gpos(cur)/gpos(fair) เป็น literal ตรงกับ gauge (E19)');
  ok(/const data=\[\["a",1\],\["b",2\],\["c",3\]\]/.test(ex), 'expandReport: bake chart data เป็น literal array');
  ok(/const cur="฿",HL=\[0,2\]/.test(ex), 'expandReport: bake สกุลเงิน (฿) + ดัชนีไฮไลต์ (HL=[0,2]) เป็น literal');
  ok(/>\$\{cur\}\$\{v\}</.test(ex), 'expandReport: gridline label ใช้ ${cur} (สกุลเงินจาก report-data) ไม่ใช่ $ ตายตัว');
  ok(!/__RD_/.test(ex), 'expandReport: ไม่เหลือ token __RD_*__ ค้างใน output');
}
ok(threw(() => b.expandReport(NEWDOC.replace(',"currency":"฿","highlight":[0,2]', ''))), 'expandReport: chart.highlight ขาด → throw (กันไฮไลต์ผิดจุดเงียบ ๆ)');
ok(threw(() => b.expandReport(NEWDOC.replace('"highlight":[0,2]', '"highlight":[0,9]'))), 'expandReport: chart.highlight ดัชนีเกินจำนวนจุด → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('"fv":2', '"fv":null'))), 'expandReport: fv ขาด/ไม่ใช่ตัวเลข → throw (ไม่ปล่อยให้ render เพี้ยนเงียบ)');
ok(threw(() => b.expandReport(NEWDOC.replace('[["a",1],["b",2],["c",3]]', '[["a",1]]'))), 'expandReport: chart.data < 2 จุด → throw');
ok(threw(() => b.expandReport('<!--TEMPLATE:STYLE--><html></html>')), 'expandReport: มี STYLE marker แต่ไม่มีบล็อก report-data → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('<!--TEMPLATE:ENGINE-->', ''))), 'expandReport: ขาด ENGINE marker (มีแต่ STYLE) → throw');

// ── gridFmt/dataFmt: ต้องอ้างตัวแปรให้ตรง scope ของ engine (regression: bug CPN/CPF/HMPRO) ──
//   engine: gridFmt อยู่ใน grid.forEach(v=>…) ใช้ v  •  dataFmt อยู่ใน data.forEach((d,i)=>…) ใช้ d[1]
//   ก่อนแก้: regex รวมรับ "v.toFixed(2)" ให้ dataFmt ได้ → ตอน render โยน ReferenceError: v is not defined → กราฟ/gauge/calc ดับทั้ง IIFE
const withFmt = (g, dd) => NEWDOC.replace('"highlight":[0,2]', `"highlight":[0,2],"gridFmt":"${g}","dataFmt":"${dd}"`);
ok(threw(() => b.expandReport(withFmt('v.toFixed(0)', 'v.toFixed(2)'))), 'validateReportData: dataFmt อ้าง v (ไม่มีใน scope data.forEach) → throw (กันกราฟดับเงียบ — bug CPN/CPF/HMPRO)');
ok(threw(() => b.expandReport(withFmt('d[1].toFixed(0)', 'd[1].toFixed(2)'))), 'validateReportData: gridFmt อ้าง d[1] (ไม่มีใน scope grid.forEach) → throw (reverse)');
ok(threw(() => b.expandReport(withFmt('v', 'Math.round(v)'))), 'validateReportData: dataFmt = Math.round(v) → throw (ต้องเป็น d[1])');
{
  const exFmt = b.expandReport(withFmt('v.toFixed(0)', 'd[1].toFixed(1)'));
  ok(/>\$\{cur\}\$\{d\[1\]\.toFixed\(1\)\}</.test(exFmt), 'validateReportData: dataFmt = d[1].toFixed(1) ถูก scope → bake เป็น ${cur}${d[1].toFixed(1)} (รันได้จริง ไม่ throw runtime)');
  ok(/>\$\{cur\}\$\{v\.toFixed\(0\)\}</.test(exFmt), 'validateReportData: gridFmt = v.toFixed(0) ถูก scope → bake เป็น ${cur}${v.toFixed(0)}');
}

// ── bounds/finite guards: ค่าที่ "ผ่าน JSON แต่ทำให้ render เป็น NaN/Infinity เงียบ ๆ" (degenerate) ต้อง throw ที่ validate ──
ok(threw(() => b.expandReport(NEWDOC.replace('"min":1,"max":3', '"min":3,"max":3'))), 'validateReportData: chart.max==min → throw (กัน ys หาร 0 → พิกัด NaN)');
ok(threw(() => b.expandReport(NEWDOC.replace('"min":1,"max":4', '"min":4,"max":4'))), 'validateReportData: gauge.max==min → throw (กัน gpos หาร 0)');
ok(threw(() => b.expandReport(NEWDOC.replace('"fv":2', '"fv":0'))), 'validateReportData: fv=0 → throw (MOS=(FV−p)/FV หาร 0 → Infinity)');
ok(threw(() => b.expandReport(NEWDOC.replace('[["a",1],["b",2],["c",3]]', '[["a",1],["b",null],["c",3]]'))), 'validateReportData: chart.data จุด price=null → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('[["a",1],["b",2],["c",3]]', '[["a",1],["b","2"],["c",3]]'))), 'validateReportData: chart.data price เป็น string → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('"grid":[1,2,3]', '"grid":[1,"x",3]'))), 'validateReportData: chart.grid มีค่าไม่ใช่ตัวเลข → throw');

// ── XSS guard: label แกน x + สกุลเงิน ถูกฝังใน innerHTML ของ SVG (engine.js) → ห้ามมี '<'/'>' (กัน markup inject) ──
ok(threw(() => b.expandReport(NEWDOC.replace('["c",3]', '["<img src=x onerror=alert(1)>",3]'))), "validateReportData: chart.data label มี <img onerror> → throw (กัน stored XSS เข้า innerHTML กราฟ)");
ok(threw(() => b.expandReport(NEWDOC.replace('"currency":"฿"', '"currency":"<b"'))), "validateReportData: chart.currency มี '<' → throw");
ok(!threw(() => b.expandReport(NEWDOC.replace('["c",3]', '["Q1 68",3]'))), 'validateReportData: label ปกติ (ไม่มี <>) → ไม่ throw');

// ── theme color tokens: กัน CSS declaration breakout + ค่าสีพังเงียบ (เช่น hex 5 หลัก → เส้นกราฟล่องหน) ──
ok(threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"red;}body{display:none"'))), 'validateReportData: theme.accent มี ;{} (CSS breakout/injection) → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"#1a73e"'))), 'validateReportData: theme.accent hex 5 หลัก (ไม่ใช่สี) → throw');
ok(threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"#0071e3","darkGrad":"red;}"'))), 'validateReportData: theme.darkGrad มี ;} → throw');
ok(!threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"#f57c00"'))), 'validateReportData: theme.accent = hex6 ถูกต้อง → ไม่ throw');
ok(!threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"var(--blue)"'))), 'validateReportData: theme.accent = var(--blue) → ไม่ throw');
ok(!threw(() => b.expandReport(NEWDOC.replace('"accent":"#0071e3"', '"accent":"rgba(20,30,40,.5)"'))), 'validateReportData: theme.accent = rgba() → ไม่ throw');

// ── deriveTheme: token สีที่ derive ตอน build (GUI redesign ส.ค. 2026 — spec §3.2) ──
{
  const bt = require('../tools/brandtheme.js');
  const t = { accent: '#31a60d', accentDark: '#23760a' };
  const dv = b.deriveTheme(t);
  ok(dv.tintBg === bt.mixHex('#f4f5f7', '#31a60d', 0.07), 'deriveTheme: tintBg = mix(accent 7%, #f4f5f7)');
  ok(dv.tintBg === '#e6efe7', 'deriveTheme: tintBg ค่าจริงของ #31a60d = #e6efe7');
  ok(dv.tintCard === bt.mixHex('#ffffff', '#31a60d', 0.04), 'deriveTheme: tintCard = mix(accent 4%, #fff)');
  ok(dv.line === bt.mixHex('#e6e8ec', '#31a60d', 0.14), 'deriveTheme: line = mix(accent 14%, #e6e8ec)');
  ok(dv.line2 === bt.mixHex('#d8dbe1', '#31a60d', 0.26), 'deriveTheme: line2 = mix(accent 26%, #d8dbe1)');
  ok(dv.soft === bt.mixHex('#ffffff', '#31a60d', 0.10), 'deriveTheme: soft = mix(accent 10%, #fff) — 13% ตก AA (GNRC/HLI)');
  ok(dv.shadow === '0 1px 2px rgba(49,166,13,.12),0 10px 30px rgba(49,166,13,.13)', 'deriveTheme: shadow = เงาย้อม rgb ของ accent');
  ok(dv.shadowLg === '0 2px 4px rgba(49,166,13,.14),0 18px 46px rgba(49,166,13,.18)', 'deriveTheme: shadowLg');
  ok(b.deriveTheme({ accent: 'rgb(49,166,13)' }).tintBg === dv.tintBg, 'deriveTheme: accent รูป rgb() เท่า hex (ผ่าน effectiveHex)');
  ok(/^#[0-9a-f]{6}$/i.test(b.deriveTheme(undefined).tintBg), 'deriveTheme: ไม่มี theme → THEME_DEFAULTS ไม่ throw');
  const head = b.renderHead(t);
  ok(!head.includes('__RD_TINTBG__') && !head.includes('__RD_SOFT__'), 'renderHead: token ใหม่ถูกเติมหมด ไม่เหลือ __RD_*__ ค้าง');
  ok(head.includes('Sarabun') && !head.includes('Kanit'), 'FONT_LINKS ใช้ font เดิม (Sarabun) ไม่มี Kanit — เจ้าของสั่งกลับ 12 ส.ค. 69');
  const faces = [...new Set([...head.matchAll(/font-family:'Sarabun';font-style:normal;font-weight:([\d ]+)/g)].map((m) => m[1]))].join();
  ok(faces === '400,500 700,800' && !/IBM Plex/.test(head + ['engine.js', 'ta-chart.js'].map((f) => require('fs').readFileSync(require('path').join(__dirname, '../_template', f), 'utf8')).join('')), 'ฟอนต์มีสามน้ำหนัก ไม่มีฟอนต์ตัวเลขแยก (P3)', faces);
}

// ── injectTA: config + <script> ก่อน </body> เฉพาะ dist (rd=null = รายงาน legacy → ข้าม) ──
const taBody = '<body><h1>X</h1></body>';
const rdBase = { fv: 120, gauge: { cur: 100 }, theme: { accent: '#0071e3', accentDark: '#0058b9' } };
{
  const out = b.injectTA(taBody, 'AAPL', rdBase, { currency: 'USD' }, 'assets/ta-abc123.js');
  ok(/window\.__TA_CFG__=\{/.test(out), 'injectTA: แทรก window.__TA_CFG__= ก่อน </body>');
  ok(out.includes('s.src="/assets/ta-abc123.js"') && /IntersectionObserver/.test(out) && !/<script[^>]+src=/.test(out), 'injectTA: ตัวโหลดกราฟรอจนเลื่อนใกล้ถึง ไม่โหลดทันที');
}
{
  const m = b.wrapMain('<body><div class="wrap"><header>H</header><p>x</p><footer>F</footer></div></body>');
  ok(m === '<body><div class="wrap">\n<main id="main" tabindex="-1"><header>H</header><p>x</p></main>\n<footer>F</footer></div></body>', 'wrapMain: ครอบเนื้อหาด้วย <main> ก่อน footer');
  ok(b.wrapMain(m) === m, 'wrapMain: เรียกซ้ำไม่ซ้อน');
  const old = '<body><div class="wrap"><p>x</p></div><footer>F</footer></body>';
  ok(b.wrapMain(old) === old, 'wrapMain: footer อยู่นอก .wrap → คงเดิม');
}
ok(b.injectTA(taBody, 'AAPL', null, { currency: 'USD' }, 'assets/ta-abc123.js') === taBody, 'injectTA: rd=null (รายงาน legacy) → คืน html เดิมเป๊ะ (identity)');
{
  const evilRd = { ...rdBase, theme: { ...rdBase.theme, accent: 'rgb(0,0,0)</script><script>alert(1)//)' } };
  const out = b.injectTA(taBody, 'AAPL', evilRd, { currency: 'USD' }, 'assets/ta-abc123.js');
  ok(!out.includes('</script><script>alert'), 'injectTA: theme.accent มี </script><script> → ไม่หลุดออกจาก inline script เดิม (escape < กัน breakout)');
  ok(out.includes('\\u003cscript>alert'), 'injectTA: "<" ใน theme.accent ถูก escape เป็น \\u003c ใน __TA_CFG__ (">" ไม่ต้อง escape)');
}
// ── แถบบนของทุกหน้า (tools/site-header.js) ──
{
  const SH = require('../tools/site-header.js'), rows = [['AAPL', 'Apple Inc.'], ['AAP', 'Advance Auto Parts'], ['A', 'Agilent'], ['PTT', 'ปตท.'], ['PTTEP', 'ปตท.สผ.'], ['MU', 'Micron'], ['X-1', '<b>PTT</b>']];
  const first = (q, n = 7) => SH.rank(rows, q, n).map((r) => r[0]).join();
  ok(first('a').startsWith('A,AAP,AAPL') && first('ptt', 2) === 'PTT,PTTEP' && first(' ปตท') === 'PTT,PTTEP' && first('micr') === 'MU' && first('') === '' && first('zzz') === '', 'site-header: ค้นด้วยชื่อย่อก่อน แล้วชื่อบริษัท');
  const dot = (q) => SH.rank([['BRK-B', 'Berkshire Hathaway Inc. (Class B)'], ['SPGI', 'S&P Global Inc.'], ['AIA', 'Asia Impact']], q, 3).map((r) => r[0]).join();
  ok(['brk.b', 'BRK-B', 'brk b', 'brkb', ' brk/b '].every((q) => dot(q) === 'BRK-B') && dot('s&p global') === 'SPGI' && dot('.') === '' && SH.tidy('$') === '$' && SH.hit('CPALL', 'CP All', 'เซเวน', 'เซเว่น|7-11') === 0 && SH.hit('CPALL', 'CP All', 'เซเว่น') === -1 && SH.hit('X', 'Asia Impact', 'ai') === -1 && SH.hit('AI', 'x', 'ai') === 0, 'site-header: จุด ขีด และช่องว่างในชื่อย่อไม่มีผลต่อการค้น');
  ok(SH.assets(rows).files[2][1].includes(SH.FIND_JS) && ((b) => b.includes('${SH.FIND_JS}') && b.includes("qt && orderMode === 'updated'"))(require('fs').readFileSync(require('path').join(__dirname, '..', 'build.js'), 'utf8')), 'ค้นหุ้น: หน้าแรกและแถบบนใช้กติกาเดียวกัน ตัวที่ชื่อย่อตรงขึ้นก่อน');
  const A = SH.assets(rows), page = '<html><head><title>$&</title></head><body class="x"><p>1</p></body></html>', out = SH.inject(page, { href: '/tools/home', script: A.script, report: true });
  ok(/<body class="x">\n<a class="gh-skip" href="#main">ข้ามไปเนื้อหา<\/a>\n<div class="gh-bar gh-rep">/.test(out) && out.includes('<title>$&</title>') && SH.inject(out, { href: '', script: A.script }) === out, 'site-header: แทรกหลัง <body> ครั้งเดียว');
  ok(SH.assets(rows).files[2][1].includes(SH.KEYS_JS) && ((b) => b.includes('(${SH.KEYS_JS})(menu)') && b.includes('${SH.SKIP}'))(require('fs').readFileSync(require('path').join(__dirname, '..', 'build.js'), 'utf8')), 'ลิงก์ข้ามไปเนื้อหาและปุ่ม Esc ปิดเมนู: หน้าแรกและแถบบนใช้โค้ดเดียวกัน');
  { // Esc: ปิดเมนูและคืนโฟกัส แต่ไม่ยุ่งเมื่อกล่องอื่นใช้ปุ่มไปแล้ว
    const on = {}, log = [], menu = { open: true, querySelector: () => ({ focus: () => log.push('focus') }) };
    new Function('document', 'menu', `(${SH.KEYS_JS})(menu)`)({ querySelector: () => null, getElementById: () => null, addEventListener: (k, f) => { on[k] = f; } }, menu);
    on.keydown({ key: 'Escape', defaultPrevented: true }); on.keydown({ key: 'a' }); const kept = menu.open && !log.length;
    on.keydown({ key: 'Escape' }); on.keydown({ key: 'Escape' });
    ok(kept && !menu.open && log.length === 1, 'Esc ปิดเมนูแล้วโฟกัสกลับไปที่ปุ่มเมนู');
  }
  ok((SH.bar('/tools/home').match(/href="\/tools" aria-current/g) || []).length === 2 && !SH.bar('/info/about').includes('aria-current') && ['/all/tags', '/tag/reit', '/group/ai-chips'].every((h) => SH.bar(h).includes('href="/all/tags" aria-current') && !SH.bar(h).includes('href="/#reports" aria-current')), 'site-header: เมนูบอกหมวดของหน้าที่เปิด');
  ok(SH.bar('/all/ask').split('href="/all/ask" aria-current="true">ขอหุ้น<').length === 3 && !SH.bar('/all/ask').includes('href="/all/my" aria-current') && SH.bar('/all/port').includes('href="/all/my" aria-current'), 'site-header: เมนูขอหุ้นแยกจากหุ้นของฉัน');
  ok(SH.bar('/all/dividend').split('href="/all/dividend" aria-current="true">หุ้นปันผล<').length === 3, 'site-header: เมนูหุ้นปันผล');
  ok(A.files.length === 3 && A.files[2][1].includes(A.files[0][0]) && A.files[2][1].includes(A.files[1][0]) && !A.files[2][1].includes('innerHTML') && !!new Function(A.files[2][1]), 'site-header: สคริปต์อ่านได้ และชี้รายชื่อที่มี hash');
  // คำที่ผู้ตรวจลองแล้วไม่เจอ (F5, U4): ใช้ไฟล์จริงที่ build สร้าง ทั้งในโมดูลและในรูปที่ฝังลงเบราว์เซอร์
  const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../dist/assets'), W = require('../tools/search-words.json');
  const newest = (re) => fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f)), [lf] = newest(/^find-[0-9a-f]{8}\.json$/), [mf] = newest(/^findmore-[0-9a-f]{8}\.json$/);
  const L = JSON.parse(fs.readFileSync(lf, 'utf8')), M = JSON.parse(fs.readFileSync(mf, 'utf8')), run = new Function(SH.FIND_JS + ';return findAll')(), top = (q, n = 8) => run(L.s, L.p.concat(M), q, n).map((x) => x[1]);
  const WANT = { 'แอปเปิล': '/AAPL', 'แอปเปิ้ล': '/AAPL', 'เทสลา': '/TSLA', 'เทสล่า': '/TSLA', 'ไมโครซอฟท์': '/MSFT', 'เซเว่น': '/CPALL', 'ไทยพาณิชย์': '/SCB', 'ทองคำ': '/tag/gold-precious-metals', 'ภาษี': '/tools/tax', 'ผ่อนบ้าน': '/tools/home', 'กองทุน': '/funds', 'ปันผล': '/all/dividend', 'PTT.BK': '/PTT', 'ptt.bk': '/PTT', '$aapl': '/AAPL', 'set:ptt': '/PTT', 'หุ้น ptt': '/PTT', 'หุ้นปตท': '/PTT', 'NASDAQ:AAPL': '/AAPL', 'brk.b': '/BRK-B', 'ptt': '/PTT', 'rmf': '/funds/rmf', 'หุ้นกู้': '/tools/bond' };
  const miss = Object.entries(WANT).filter(([q, h]) => top(q)[0] !== h); ok(!miss.length, 'ค้นหา: คำที่เคยไม่เจอต้องขึ้นเป็นตัวแรก', miss.map(([q]) => q + ' → ' + top(q, 4).join(' ')).join(' | '));
  ok(top('es-goldrmf')[0].startsWith('/funds/ES-GOLDRMF') && top('ทองคำ').some((h) => h.startsWith('/funds/')) && top('ebitda').some((h) => h.startsWith('/knowledge/')) && !top('zzzzq').length && !top('  ').length, 'ค้นหา: กองทุนรายกองและคำศัพท์');
  const syms = new Set(L.s.map((r) => r[0])), bare = (x) => x.toUpperCase().replace(/[^A-Z0-9]/g, ''), real = new Map([...syms].map((s) => [bare(s), s]));
  ok(Object.keys(W.stocks).length >= 200 && Object.keys(W.stocks).every((s) => syms.has(s)) && Object.keys(W.pages).every((h) => L.p.some((r) => r[0] === h)), 'คำค้น: ทุกชื่อชี้หุ้นและหน้าที่มีจริง', [...Object.keys(W.stocks).filter((s) => !syms.has(s)), ...Object.keys(W.pages).filter((h) => !L.p.some((r) => r[0] === h))].join());
  const clash = Object.entries(W.stocks).flatMap(([s, ws]) => ws.filter((w) => /^[\x20-\x7e]+$/.test(w) && real.has(bare(w)) && real.get(bare(w)) !== s)); ok(!clash.length, 'คำค้น: ชื่อเรียกไม่ชนชื่อย่อของหุ้นอื่น', clash.join());
}
// ── injectTA: $ ในค่าแทนที่ห้ามถูกตีความ (GetSubstitution) — เหตุผลเดียวกับที่ fillTokens ใช้ split/join ──
//   ก่อนแก้: replace('</body>', `…${cfgJson}…`) ทำให้ $& กลายเป็น "</body>" และ $$ ยุบเป็น "$" → cfg เพี้ยนเงียบ ๆ
{
  const dollarRd = { ...rdBase, theme: { accent: '$&$$', accentDark: "$`$'$1" } };
  const out = b.injectTA(taBody, 'AA$&P', dollarRd, { currency: 'USD' }, 'assets/ta-abc123.js');
  ok(out.includes('"accent":"$&$$"'), 'injectTA: $&/$$ ใน theme.accent ออกมาตรงตัว (ไม่ถูกขยายเป็น "</body>"/"$")');
  ok(out.includes(`"accentDark":"$\`$'$1"`), "injectTA: $`/$'/$1 ใน theme.accentDark ออกมาตรงตัว");
  ok(out.includes('"sym":"AA$&P"'), 'injectTA: $& ใน symbol ออกมาตรงตัว');
  ok(out.split('</body>').length === 2, 'injectTA: มี </body> เดียวใน output (ไม่มี $& ขยายเป็นแท็กปลอม)');
}
// ── injectTA v2: อ่านราคาจาก values.px (ไม่ใช่ gauge.cur ที่ v2 ไม่มี) — rd ดิบจาก parseJsonScript ไม่ผ่าน validate ──
{
  const rdV2Sub1 = { v: 2, fv: 0.6, values: { px: 0.5 }, theme: { accent: '#0071e3', accentDark: '#0058b9' } };
  const out = b.injectTA(taBody, 'NRF', rdV2Sub1, { currency: 'THB' }, 'assets/ta-abc123.js');
  ok(/"dec":4/.test(out), 'injectTA v2: values.px=0.5 (<1) → dec:4 อ่านจาก values.px ไม่ใช่ gauge.cur ที่ไม่มีใน v2: ' + out.match(/__TA_CFG__=(\{[^}]*\})/)[1]);
}

// ── stripDecorEmoji + injectSectionNav (GUI redesign — spec §4.3) ──
{
  const src = '<div class="top"><span>🐻 Bear</span></div><label>🧮 ลองคำนวณ MOS</label>' +
    '<div class="zone">💡 <b>กลยุทธ์:</b> x</div><div class="disc"><b>⚠️ คำเตือน:</b> y</div>' +
    '<p>ปกติ 🚀 ในเนื้อความต้องอยู่</p>';
  const out = b.stripDecorEmoji(src);
  ok(out.includes('<span>Bear</span>'), 'stripDecorEmoji: 🐻 ออกจากป้ายฉาก');
  ok(out.includes('<label>ลองคำนวณ MOS</label>'), 'stripDecorEmoji: 🧮 ออกจาก calc label');
  ok(out.includes('<div class="zone"><b>กลยุทธ์:</b>'), 'stripDecorEmoji: 💡 ออกจาก zone');
  ok(out.includes('<b>คำเตือน:</b>'), 'stripDecorEmoji: ⚠️ ออกจาก disc');
  ok(out.includes('ปกติ 🚀 ในเนื้อความต้องอยู่'), 'stripDecorEmoji: อีโมจิใน prose ห้ามหาย (ยิงเฉพาะ 5 ช่อง)');

  const doc = '<div class="wrap"><header>H</header>' +
    '<section><div class="s-head"><div class="n">1</div><h2>ข้อมูลสำคัญ (Key Metrics)</h2></div></section>' +
    '<section><div class="s-head"><div class="n">2</div><h2>ราคา</h2></div></section>' +
    '<section><div class="s-head"><div class="n">3</div><h2>มูลค่า</h2></div></section>' +
    '<section><div class="s-head"><div class="n">4</div><h2>คาดการณ์ผลตอบแทน 3 ปี</h2></div></section>' +
    '</div></body>';
  const nav = b.injectSectionNav(doc);
  ok(nav.includes('id="secnav"'), 'injectSectionNav: มี nav');
  ok(nav.indexOf('id="secnav"') > nav.indexOf('</header>'), 'injectSectionNav: nav อยู่หลัง header');
  ok(nav.includes('<section id="sec1">'), 'injectSectionNav: section ได้ id');
  ok(nav.includes('<span>ข้อมูลสำคัญ</span>'), 'injectSectionNav: ตัดวงเล็บอังกฤษออกจากชื่อ');
  ok(nav.includes('<span>ข้อมูลสำคัญ</span>'), 'nav: ป้ายห่อ span (ellipsis ได้)');
  // ป้ายย่อ: หัวข้อยาวถูก map เป็นชื่อสั้น
  ok(nav.includes('<span>ผลตอบแทน 3 ปี</span>'), 'injectSectionNav: NAV_SHORT map "คาดการณ์ผลตอบแทน 3 ปี" → "ผลตอบแทน 3 ปี"');
  ok(b.injectSectionNav('<header>H</header><section><h2>เดียว</h2></section>') .includes('secnav') === false, 'injectSectionNav: <3 section (legacy) → ไม่แทรก');
}

// ── stripDecorEmoji: HTML entity form (บางรายงานเก่าเข้ารหัสอีโมจิเป็น &#dec;/&#xHEX; — browser ยัง render เป็นอีโมจิเหมือนเดิม) ──
{
  const entitySrc = '<div class="top"><span>&#128059; Bear</span></div><p>&#128640; ในเนื้อความ</p>';
  const out = b.stripDecorEmoji(entitySrc);
  ok(out.includes('<span>Bear</span>'), 'stripDecorEmoji: &#128059; (entity ของ 🐻) ออกจากป้ายฉาก');
  ok(out.includes('&#128640; ในเนื้อความ'), 'stripDecorEmoji: &#128640; (entity ของ 🚀) ใน prose ห้ามหาย (ยิงเฉพาะ 5 ช่อง)');
}

// ── renderEngine: fairLabelTop ต้องกันค่าที่ไม่ใช่ px string (บั๊กจริง 317 ใบส่ง boolean — ป้าย gauge ทับกัน) ──
{
  const mk = (v) => b.renderEngine({ fv: 10, chart: { data: [['a',1],['b',2],['c',3]], min: 1, max: 3, grid: [1,2,3], fairLine: 2 }, gauge: { min: 1, max: 3, cur: 2, fair: 2, fairLabelTop: v } });
  ok(mk(true).includes('style.top="-58px"') || mk(true).includes('.style.top="-58px"'), 'fairLabelTop=true (boolean) → default -58px ไม่ใช่ "true"');
  ok(!mk(true).includes('"true"'), 'fairLabelTop=true → ไม่มีสตริง "true" หลุดลง engine');
  ok(mk('0').includes('-58px'), 'fairLabelTop="0" (ไม่มีหน่วย) → default -58px');
  ok(mk('-46px').includes('-46px'), 'fairLabelTop="-46px" (ถูกรูป) → ใช้ค่าที่ให้');
}

// ── renderTagRow: แทนป้าย 2-3 ด้วยชิปจาก tags.json (dist เท่านั้น) ──
{
  const list = [
    { slug: 'ai-datacenter', label: 'AI Data Center', aliases: ['ai', 'เอไอ'], desc: 'd' },
    { slug: 'optical-photonics', label: 'Optical & Photonics', aliases: ['optical'], desc: 'd' },
    { slug: 'thai-consumption', label: 'การบริโภคในประเทศไทย', aliases: ['ค้าปลีก'], desc: 'd' },
    { slug: 'cash-flow', label: 'Cash $$ Flow', aliases: ['cash'], desc: 'd' }, // label มี $ — เคส regression ของ String.replace
  ];
  const vocab = { version: 1, list, bySlug: new Map(list.map((e) => [e.slug, e])) };
  const tagData = {
    vocabVersion: 1,
    tags: {
      LITE: ['ai-datacenter', 'optical-photonics'], CPN: ['thai-consumption'],
      DLR: ['cash-flow'],                          // symbol ทดสอบ label ที่มี $
      GONE: ['renamed-slug-1', 'removed-slug-2'],  // slug ทั้งหมดหายจาก vocab (version drift)
    },
    requests: [],
  };
  const row = (spans) => `<header><div class="gdots"></div>\n    <div>\n      ${spans.map((s) => `<span class="tag">${s}</span>`).join('\n      ')}\n    </div>\n    <h1>X</h1></header>`;

  const out = b.renderTagRow(row(['NASDAQ: LITE', 'Technology • Optical', 'AI DC • CPO']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(out.includes('<a class="tag" href="/tag/ai-datacenter">AI Data Center</a>'), 'renderTagRow: ชิป tag เป็นลิงก์ /tag/<slug>');
  ok(out.includes('Optical &amp; Photonics'), 'renderTagRow: label ที่มี & ถูก escape');
  ok(out.includes('href="/?market=US"') && out.includes('NASDAQ: LITE'), 'renderTagRow: ป้ายตลาดเป็นลิงก์ ข้อความเดิม');
  ok(!out.includes('Technology • Optical') && !out.includes('AI DC • CPO'), 'renderTagRow: ป้าย free-text เดิมถูกแทนหมด');
  ok((out.match(/class="tag"/g) || []).length === 3, 'renderTagRow: ได้ 3 ป้าย (ตลาด + 2 tag)');

  // 17 เคส exchange พิเศษ — ข้อความต้องคงเป๊ะ ห้าม parse
  ['NASDAQ: ASML (ADR)', 'NYSE: CCJ / TSX: CCO', 'OTC Markets: FANUY (ADR)', 'NASDAQ: LANC → MZTI'].forEach((ex) => {
    const o = b.renderTagRow(row([ex, 'a', 'b']), { symbol: 'LITE', market: 'US', tagData, vocab });
    ok(o.includes('>' + ex + '<'), `renderTagRow: exchange พิเศษคงข้อความเป๊ะ — ${ex}`);
  });

  // market mapping มาจาก metrics.market ไม่ใช่ข้อความ (CCJ มี "TSX" ในข้อความแต่เป็นหุ้น US)
  const oCcj = b.renderTagRow(row(['NYSE: CCJ / TSX: CCO', 'a', 'b']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(oCcj.includes('href="/?market=US"'), 'renderTagRow: market มาจาก metrics.market ไม่ใช่ข้อความ exchange');
  const oTh = b.renderTagRow(row(['SET: CPN', 'a', 'b']), { symbol: 'CPN', market: 'TH', tagData, vocab });
  ok(oTh.includes('href="/?market=TH"') && oTh.includes('การบริโภคในประเทศไทย'), 'renderTagRow: หุ้นไทย → /?market=TH + label ไทย');

  // skeleton ใหม่ (1 span) → ต่อชิปท้าย
  const o1 = b.renderTagRow(row(['NASDAQ: LITE']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok((o1.match(/class="tag"/g) || []).length === 3, 'renderTagRow: 1 span (skeleton ใหม่) → ต่อชิปเป็น 3 ป้าย');

  // ไม่มี entry → คงป้ายเดิมครบ ไม่ throw (build ผ่อนปรน · gate บังคับ)
  const oNone = b.renderTagRow(row(['NYSE: ZZZ', 'Sector เดิม', 'Niche เดิม']), { symbol: 'ZZZ', market: 'US', tagData, vocab });
  ok(oNone.includes('Sector เดิม') && oNone.includes('Niche เดิม'), 'renderTagRow: ไม่มี entry → คงป้ายเดิม ไม่ throw');

  // จำนวนป้ายเดิมกี่ป้ายก็ได้ → ป้ายแรกเป็นตลาด ที่เหลือแทนด้วยชิปธีม (เดิม 14 ใบไม่มีลิงก์ธีม)
  const o2 = b.renderTagRow(row(['NASDAQ: LITE', 'a']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(!o2.includes('>a<') && o2.includes('href="/tag/') && o2.includes('NASDAQ: LITE'), 'renderTagRow: 2 span → ตลาด + ชิปธีม');
  ok(b.injectTA("<body></body>", 'NSC', { fv: 1, theme: {}, gauge: { cur: 1 } }, { currency: 'USD' }, 'assets/ta-abc123.js', true).includes('"deal":true'), 'injectTA: หุ้นมีดีล → บอกกราฟไม่ให้วาดเส้น MOS');

  // idempotent
  const twice = b.renderTagRow(out, { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(twice === out, 'renderTagRow: รันซ้ำได้ผลเท่าเดิม (idempotent)');

  // idempotent ตอน market เป็น null — เดิมพังเพราะพึ่งผลข้างเคียงที่ป้ายตลาดกลายเป็น <a> (จริงแค่ตอน
  // market เป็น TH/US) ตอน market เป็น null ป้ายตลาดยังเป็น <span> เดิม เรียกซ้ำเลยเข้าใจผิดว่าเป็น
  // skeleton ใหม่ (1 span) แล้วต่อชิปซ้ำ
  const onceNull = b.renderTagRow(row(['NASDAQ: LITE', 'Technology • Optical', 'AI DC • CPO']), { symbol: 'LITE', market: null, tagData, vocab });
  const twiceNull = b.renderTagRow(onceNull, { symbol: 'LITE', market: null, tagData, vocab });
  ok(twiceNull === onceNull, 'renderTagRow: market=null ก็ idempotent (branch ที่เคยพัง)');

  // exchange text ที่มี entity ที่ escape ไว้แล้วในไฟล์ต้นฉบับ ต้องคงเดิม byte-for-byte — ห้าม esc(spans[0])
  // ซ้ำ ไม่งั้น &amp; เดิมจะกลายเป็น &amp;amp; (double-escape)
  const oAmpEx = b.renderTagRow(row(['NYSE: A&amp;B', 'a', 'b']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(oAmpEx.includes('NYSE: A&amp;B'), 'renderTagRow: exchange ที่มี entity อยู่แล้วคงเดิม byte-for-byte');
  ok(!oAmpEx.includes('&amp;amp;'), 'renderTagRow: ไม่ double-escape entity เดิมของ exchange');

  // chip label มี $ (label จาก tags-vocab.json เป็น plain text, esc() ไม่แตะ $) — ต้องไม่ผ่าน replace(re, string)
  // ที่ตีความ $$/$&/$`/$' ให้เพี้ยน (ต้องใช้ function replacer)
  const oDollarChip = b.renderTagRow(row(['NASDAQ: DLR', 'a', 'b']), { symbol: 'DLR', market: 'US', tagData, vocab });
  ok(oDollarChip.includes('>Cash $$ Flow</a>'), 'renderTagRow: chip label มี $ ไม่ถูกตีความเป็น replacement pattern');

  // exchange text มี $ ต้องคงเดิมเช่นกัน (คนละจุดจาก spans[0] แต่ผ่าน replacer เดียวกัน)
  const oDollarEx = b.renderTagRow(row(['NASDAQ: FUND $$ ETF', 'a', 'b']), { symbol: 'LITE', market: 'US', tagData, vocab });
  ok(oDollarEx.includes('>NASDAQ: FUND $$ ETF<'), 'renderTagRow: exchange text มี $ คงเดิม ไม่ถูกตีความเป็น replacement pattern');

  // slug ทั้งหมดของ symbol หายจาก vocab (version drift/slug ถูกลบ-เปลี่ยนชื่อ) → ต่างจาก "ไม่มี entry"
  // (ซึ่งไม่มี slugs เลย) ตรงที่นี่ "มี" slugs แต่ทุกตัว bySlug.has() เป็น false → ต้องคืน html เดิมทั้งก้อน
  // ไม่ใช่แค่คงป้ายเดิมบางส่วน (build ผ่อนปรน ไม่ทำข้อมูลหาย ปล่อยให้ gate ฟ้อง)
  const rowGone = row(['NYSE: GONE', 'Sector เดิม', 'Niche เดิม']);
  const oGone = b.renderTagRow(rowGone, { symbol: 'GONE', market: 'US', tagData, vocab });
  ok(oGone === rowGone, 'renderTagRow: slug ทั้งหมดหายจาก vocab → คืน html เดิมทั้งหมด');
  ok(oGone.includes('Sector เดิม') && oGone.includes('Niche เดิม'), 'renderTagRow: slug หายจาก vocab → ป้าย free-text เดิมยังอยู่ครบ');
}

// ── freshHash ต้องไม่ขึ้นกับ tag — พิสูจน์ว่าไม่มี hash churn (spec §2.1) ──
{
  const src = doc('Claude Sonnet 5', WF);
  const h1 = b.freshHash(src);
  const h2 = b.freshHash(src); // tags.json เปลี่ยนไม่มีผล — freshHash รับแค่เนื้อไฟล์ต้นฉบับ
  ok(h1 === h2, 'freshHash: ขึ้นกับเนื้อไฟล์ต้นฉบับเท่านั้น');
  ok(b.freshHash(src.replace('<h1>X</h1>', '<h1>Y</h1>')) !== h1, 'freshHash: เนื้อหาเปลี่ยนจริง → hash เปลี่ยน');
}

// ── manifest + การ์ด index ต้องพก tag ──
{
  const man = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'reports.json'), 'utf8'));
  ok(man.every((r) => Array.isArray(r.tags)), 'reports.json: ทุก record มีฟิลด์ tags เป็น array');
  const lite = man.find((r) => r.symbol === 'LITE');
  ok(!lite || lite.tags.length >= 1, 'reports.json: LITE มี tag อย่างน้อย 1 ตัว');
}

// ── ลิงก์ภายใน (29 ธ.ค. 2569): หุ้นที่เกี่ยวข้อง + description + gate checkInternalLinks ──
{
  const SL = require('../tools/site-links.js');
  const L = [
    { symbol: 'AAA', market: 'US', tags: ['small', 'big'] }, { symbol: 'BBB', market: 'US', tags: ['small'] },
    { symbol: 'CCC', market: 'TH', tags: ['big'] }, { symbol: 'DDD', market: 'US', tags: ['big'] }, { symbol: 'EEE', market: 'US', tags: ['big'] },
    { symbol: 'FFF', market: 'TH', tags: [] },
  ];
  const m = SL.relatedStocks(L);
  ok(m.get('AAA')[0] === 'BBB', 'relatedStocks: แท็กกลุ่มเล็กมาก่อนแท็กกลุ่มใหญ่');
  ok(m.get('AAA').indexOf('DDD') < m.get('AAA').indexOf('CCC'), 'relatedStocks: คะแนนเท่ากัน ตลาดเดียวกันมาก่อน');
  ok(m.get('FFF').join() === 'CCC', 'relatedStocks: ไม่มีแท็กก็ยังได้ตัวถัดไปในตลาดเดียวกัน (วนรอบ)');
  ok(L.every((r) => !m.get(r.symbol).includes(r.symbol) && new Set(m.get(r.symbol)).size === m.get(r.symbol).length), 'relatedStocks: ไม่ลิงก์หาตัวเอง ไม่ซ้ำ');
  ok(L.every((r) => L.some((o) => m.get(o.symbol).includes(r.symbol))), 'relatedStocks: ทุกตัวมีลิงก์เข้าอย่างน้อย 1');
  const many = [...Array(30)].map((_, i) => ({ symbol: 'S' + String(i).padStart(2, '0'), market: 'US', tags: ['t', ...(i % 7 ? [] : ['u'])] })), mm = SL.relatedStocks(many);
  ok(many.every((r) => many.some((o) => mm.get(o.symbol).includes(r.symbol))) && [...mm.values()].every((v) => v.length === SL.RELATED_BY_TAG), 'relatedStocks: ธีมใหญ่ก็ไม่มีตัวที่ไม่มีใครลิงก์หา จำนวนต่อใบคงที่');
  { const cap = (symbol, c, tags = ['t'], market = 'US') => ({ symbol, market, tags, cap: c }), near = SL.relatedStocks([cap('ME', 100), ...[1, 2, 4, 8, 90, 110, 120, 130, 140, 900].map((c, i) => cap('ABCDEFGHIJ'[i], c))]).get('ME');
    ok(near.slice().sort().join() === 'E,F,G,H,I,J' && near[0] === 'F', 'relatedStocks: คะแนนเท่ากันเลือกบริษัทขนาดใกล้กัน ไม่ใช่ตามตัวอักษร');
    const big = [...Array(SL.BIG_TAG)].map((_, i) => cap('Z' + i, 50 + i, ['wide'])), w = SL.relatedStocks([...big, cap('ME', 70, ['chip', 'wide']), cap('PAL', 9, ['chip'])]);
    ok(w.get('ME').join() === 'PAL' && w.get('Z5').length === SL.RELATED_BY_TAG, 'relatedStocks: ไม่เติมที่ว่างจากธีมกว้างที่ไม่ใช่ธีมแรก');
    ok(big.every((r) => [...w.values()].some((v) => v.includes(r.symbol))), 'relatedStocks: ธีมกว้างก็ยังมีลิงก์เข้าครบทุกตัว'); }
  ok(SL.relatedStocks([L[0]]).get('AAA').length === 0, 'relatedStocks: มีหุ้นเดียว → ว่าง ไม่พัง');

  const page = '<html><head><title>t</title></head><body><footer>x</footer></body></html>';
  const all = { href: '/all/us', label: 'หุ้นสหรัฐทั้งหมด' };
  const h = b.injectRelatedStocks(page, [{ symbol: 'BBB', name: 'B & Co (BBB)' }], all);
  ok(h.includes('<a href="/BBB"><b>BBB</b> B &amp; Co</a>') && h.includes('href="/all/us"') && h.indexOf('relstk"') < h.indexOf('<footer>'), 'injectRelatedStocks: ลิงก์ /<SYM> escape ชื่อ วางก่อน footer');
  ok(b.injectRelatedStocks(h, [{ symbol: 'BBB', name: 'B' }], all) === h, 'injectRelatedStocks: เรียกซ้ำไม่เพิ่ม');
  const sm = b.injectShareMeta(page, { symbol: 'BBB', name: 'B Co (BBB)', title: 't', updated: '2026-01-01' });
  ok(sm.includes('<title>วิเคราะห์หุ้น BBB B Co: มูลค่าเหมาะสม จุดเข้าซื้อ | กาวหุ้น</title>') && (sm.match(/<title>/g) || []).length === 1, 'injectShareMeta: แทน title เดิม ชื่อย่อไม่ซ้ำ');

  const CS = require('./check-site.js'), F = require('fs'), P = require('path');
  {
    const d = F.mkdtempSync(P.join(require('os').tmpdir(), 'tokens-'));
    F.mkdirSync(P.join(d, 'data'));
    F.writeFileSync(P.join(d, 'data', 'cards.json'), '{"desc":"ปันผล {{rd:yield}}"}');
    F.writeFileSync(P.join(d, 'a.html'), '<script>a={{b:1}}</script>');
    const e = CS.checkNoTokens(d);
    ok(e.length === 1 && e[0].includes('{{rd:yield}}'), 'checkNoTokens: token ค้างใน dist ต้องฟ้อง · วงเล็บปีกกาของ JS ไม่ใช่ token');
    F.rmSync(d, { recursive: true, force: true });
  }
  const tmp = F.mkdtempSync(P.join(require('os').tmpdir(), 'links-'));
  const put = (f, s) => { F.mkdirSync(P.dirname(P.join(tmp, f)), { recursive: true }); F.writeFileSync(P.join(tmp, f), s); };
  const good = () => {
    put('index.html', '<a href="/AAA">a</a>'); put('sitemap.xml', '<loc>https://gaohoon.com/all/us</loc>');
    put('all/us.html', '<a href="/AAA">a</a><a href="/BBB">b</a>'); put('AAA.html', '<a href="/BBB">b</a>'); put('BBB.html', '<a href="/AAA">a</a>');
  };
  const errs = () => CS.checkInternalLinks(tmp, ['AAA', 'BBB']).errors.join('\n');
  good(); ok(errs() === '', 'checkInternalLinks: โครงถูก → ผ่าน');
  put('index.html', '<a class="card" href="./AAA.html">a</a>'); ok(/ลงท้าย \.html/.test(errs()), 'checkInternalLinks: จับลิงก์ .html');
  good(); put('all/us.html', '<a href="/AAA">a</a><template><a href="/BBB">b</a></template>'); ok(/BBB: ไม่อยู่ในหน้ารายชื่อ/.test(errs()), 'checkInternalLinks: ลิงก์ใน <template> ไม่นับ');
  good(); put('AAA.html', '<p>x</p>'); ok(/AAA: ไม่มีลิงก์ไป/.test(errs()) && /BBB: ไม่มีรายงานอื่นลิงก์มา/.test(errs()), 'checkInternalLinks: จับรายงานที่ขาดลิงก์');
  good(); put('sitemap.xml', ''); ok(/ไม่อยู่ใน sitemap/.test(errs()), 'checkInternalLinks: หน้ารายชื่อต้องอยู่ใน sitemap');
  good(); put('index.html', 'x'.repeat(2000001)); ok(/Googlebot/.test(errs()), 'checkInternalLinks: หน้าแรกเกิน 2 MB → error');
  F.rmSync(tmp, { recursive: true, force: true });
}

// ── F1: เรียงหลายตัวชี้วัดตามลำดับที่ ค่าสุดโต่งตัวเดียวต้องไม่พาขึ้นอันดับหนึ่ง ──
{
  const PS = require('../tools/home-cards.js').placeScores, mos = [-10.6, 40, 35, 5, null], roe = [2679.6, 25, 22, 14, 30];
  const sum = PS(mos, false).map((v, i) => v + PS(roe, false)[i]);
  ok(sum.indexOf(Math.max(...sum)) === 1, 'placeScores: ROE 2,679% กับ MOS ติดลบ ไม่ชนะหุ้นที่ดีทั้งสองด้าน');
  ok(PS([10, 5, 0, -3, null], true).join() === '0.5,1,0,0,0' && PS([3, 3, 3], false).join() === [1 / 3, 1 / 3, 1 / 3].join() && PS([], false).length === 0, 'placeScores: P/E ต่ำดีกว่า · ไม่มีกำไรหรือไม่มีค่า = 0 · เท่ากันได้เท่ากัน');
  const far = PS([1, 2, 3, 1e9], false), near = PS([1, 2, 3, 4], false); ok(far.join() === near.join(), 'placeScores: ขนาดของค่าสุดโต่งไม่มีผล');
}

// ── filterQueryString ต้องถูกฝัง (String(fn)) ลง dist/index.html จริง ไม่ใช่แค่มีอยู่ใน tag-lib.js ──
{
  const fs = require('fs'), path = require('path');
  const idxPath = path.join(__dirname, '..', 'dist', 'index.html');
  const SA = require('../tools/site-assets.js'), indexHtml = fs.existsSync(idxPath) ? SA.open(fs.readFileSync(idxPath, 'utf8'), SA.reader(path.dirname(idxPath))) : '';
  const html = indexHtml.split(/<body\b[^>]*>/)[1].split('</main>')[0];
  ok(!html.includes('class="snapshot"') && html.includes('href="/all/today"'), 'หน้าแรกย้ายภาพรวมออกและยังมีทางไปหน้าวันนี้');
  ok(['dca','dividend','retire','tax'].every(slug => html.includes('action="/tools/' + slug + '"')) &&
    (html.match(/class="mini"/g) || []).length === 4 && !indexHtml.includes('role="tab"') && !indexHtml.includes('selectTool('), 'หน้าแรกมีเครื่องมือสี่กล่องพร้อมฟอร์ม ไม่ซ่อนในแท็บ');
  const readPart = html.split('id="read"')[1];
  ok(new Set(readPart.match(/href="\/knowledge\/[\w-]+"/g)).size === fs.readdirSync(path.join(__dirname, '../knowledge/guide')).filter(f => f.endsWith('.txt')).length, 'หน้าแรกลิงก์บทความครบทุกบท');
  ok([...html.matchAll(/href="(\/rank\/[^"]+)"/g)].map((m) => m[1]).join() === '/rank/th-largest,/rank/th-undervalued' && ['th-dividend','us-dividend','th-undervalued','us-undervalued'].every(r => indexHtml.split('</main>')[1].includes('href="/rank/' + r + '"')), 'หน้าแรกมีลิงก์อันดับหุ้นแค่ในปุ่มทางเข้า ที่เหลืออยู่ส่วนท้าย');
  { const st = (html.match(/<nav class="starts"[\s\S]*?<\/nav>/) || [''])[0]; ok([...st.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).join() === '/rank/th-largest,/rank/th-undervalued,/all/dividend,/info/knowledge' && /ตามมูลค่าตลาด/.test(st) && !/แนะนำ|น่าซื้อ|ยอดนิยม/.test(st), 'หน้าแรก: ปุ่มทางเข้าสี่ปุ่ม บอกเกณฑ์ ไม่มีคำแนะนำ (U3)'); }
  ok((html.match(/<h1>/g) || []).length === 1 && ['reports','finance','read'].every(id => html.includes('id="' + id + '"')), 'หน้าแรกมี H1 เดียวและส่วนรายงาน เครื่องมือ บทความใน HTML');
  ok(['/tools/dca', '/knowledge/statements', '/all/tags'].every(h => html.includes('href="' + h + '"')), 'ลิงก์เนื้อหาหลักอ่านได้โดยไม่ต้องรัน JS');
  ok(['/all/th', '/all/us'].every(h => !html.includes('href="' + h + '"') && indexHtml.split('</main>')[1].includes('href="' + h + '"')), 'หน้าแรกมีลิงก์รายชื่อหุ้นทั้งหมดที่ส่วนท้ายที่เดียว');
  const graph = JSON.parse(indexHtml.match(/<script type="application\/ld\+json">([^<]+)</)[1])['@graph'];
  const firstPage = Array.from(html.matchAll(/<a class="card"[^>]+href="([^"]+)"/g), m => m[1]);
  const items = graph.find(x => x['@type'] === 'CollectionPage').mainEntity.itemListElement;
  ok(firstPage.length && firstPage.join() === items.map(x => new URL(x.url).pathname).join(), 'ItemList ตรงกับรายงานที่แสดงจริงและลำดับหน้าแรก');
  ok(indexHtml.includes('function filterQueryString(currentSearch, tag, market, more)'),
     'dist/index.html: มีฟังก์ชัน filterQueryString ฝังอยู่ในสคริปต์หน้า index (ต้องรัน `node build.js` ก่อน)');
  ok(indexHtml.includes('filterQueryString(location.search, tag, market, more)'),
     'dist/index.html: saveUrl() เรียก filterQueryString ด้วย location.search/tag/market จริง');
  ok(/id="loadfail"[^>]*hidden>โหลดรายชื่อไม่สำเร็จ/.test(indexHtml) && /showNr = filtered\.length === 0 && !incomplete && !\(qv && text === 'wait'\)/.test(indexHtml), 'หน้าแรก: โหลดรายชื่อไม่ได้ต้องบอกตรง ๆ และไม่บอกว่าไม่พบ');
  { const dir = path.join(__dirname, '../dist/data/'), C = JSON.parse(fs.readFileSync(dir + 'cards.json', 'utf8')).c, T = JSON.parse(fs.readFileSync(dir + 'card-text.json', 'utf8'));
    ok(fs.statSync(dir + 'cards.json').size < 340e3 && C.length === Object.keys(T).length && C.every((a) => a.length === 9 && typeof T[a[0]] === 'string'), 'หน้าแรก: ตัวเลขแยกจากคำโปรย และคำโปรยมีครบทุกใบ (P2)', fs.statSync(dir + 'cards.json').size); }
  { const sorts = [...html.matchAll(/class="sortbtn[^"]*" data-sort="([^"]+)"/g)].map((m) => m[1]).join(), tg = fs.readFileSync(path.join(__dirname, '../dist/tag/ai-datacenter.html'), 'utf8');
    ok(sorts === 'updated,mos,pe,yield,roe,mos-roe,yield-pe' && [indexHtml, tg].every((x) => !/api\/views|data-upside|cviews/.test(x)), 'การ์ดหน้าแรกและหน้าธีม: ไม่มี Upside ยอดวิว ไลก์ · มีปุ่มเรียงสองค่ารวมกันสองแบบ', sorts);
    ok(/id="total"[^>]*>[\d,]+ ตัว · หน้า 1 จาก \d+</.test(indexHtml) && [...indexHtml.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]).join().includes(sorts) && /preload" href="\/fonts\/sarabun-v17-thai-600/.test(indexHtml), 'หน้าแรก: ยอดหน้า ช่องเรียง และฟอนต์ 600 มาพร้อมหน้า ไม่ให้เนื้อหาขยับตอนโหลด'); }
}

// ── การ embed matchTagQuery ลงสคริปต์หน้า index ──
// ตรรกะการจับคู่มีเทสครบใน test/tags-test.js แล้ว — ที่นี่ตรวจว่า "ข้อความฟังก์ชัน"
// ที่ถูก String() ไปฝังในหน้าเว็บ ยังกินได้และให้ผลเท่ากับตัวจริงใน Node
{
  const T = require('../tools/tag-lib.js');
  const src = String(T.matchTagQuery);
  ok(/^function matchTagQuery\s*\(/.test(src.trim()), 'embed: serialize แล้วยังเป็น function declaration (ฝังใน <script> ได้ตรง ๆ)');

  // ประกอบใหม่จากข้อความ เหมือนที่เบราว์เซอร์ทำ แล้วต้องได้ผลเท่ากับตัวจริง
  const revived = new Function(src + '; return matchTagQuery;')();
  const list = [
    { slug: 'ai-datacenter', label: 'AI Data Center', aliases: ['ai', 'เอไอ', 'data center'] },
    { slug: 'thai-tourism', label: 'ท่องเที่ยวไทย', aliases: ['airline', 'ท่องเที่ยว'] },
  ];
  ['ai', 'air', 'data cen', 'เอไอ', 'xyz', 'a'].forEach((q) => {
    ok(JSON.stringify(revived(q, list)) === JSON.stringify(T.matchTagQuery(q, list)),
       `embed: ผลจากข้อความที่ฝัง = ผลจากตัวจริง (q="${q}")`);
  });
}

// ── ระยะ 2: expandReport v2 render token จาก values ──
{
  const { expandReport } = require('../build.js');
  const rdV2 = JSON.stringify({ v: 2, fv: 195, values: { px: 188, priceDate: '2026-09-11', dateEra: 'BE', chgSuffix: 'รอบปี' },
    theme: { accent: '#1a73e8', chgBg: 'var(--green-soft)', chgColor: '#137333' },
    chart: { data: [['ก.ย.25', 150], ['ก.ย.26', 188]], min: 120, max: 240, grid: [150, 200], currency: '฿', highlight: [0, 1] }, gauge: { min: 120, max: 240 } });
  const src = (rd, body) => `<html><head><script type="application/json" id="stock-meta">{"symbol":"X","currency":"THB","price":188,"fairValue":195,"mos":3.6,"upside":3.7,"pe":null,"dividendYield":null,"roe":null}</script>\n<script type="application/json" id="report-data">${rd}</script><!--TEMPLATE:STYLE--></head><body>${body}<!--TEMPLATE:ENGINE--></body></html>`;
  const out = expandReport(src(rdV2, '<div class="px">{{rd:px}}</div><div class="big">{{rd:mos}}</div>'));
  ok(out.includes('<div class="px">฿188.00</div>') && out.includes('<div class="big">+4%</div>'), 'v2: token ใน body ถูก render จาก values');
  ok(/gpos\(188\)/.test(out) && /gpos\(195\)/.test(out) && /const FV=195\b/.test(out), 'v2: engine bake gauge cur/fair/FV จาก values.px/fv (ไม่มี gauge.cur ใน JSON)');
  ok(/const fy=ys\(195\)/.test(out), 'v2: fairLine ของกราฟ = fv');
  let t = ''; try { expandReport(src(rdV2, '<p>{{rd:nope}}</p>')); } catch (e) { t = e.message; }
  ok(/ไม่รู้จัก/.test(t), 'v2: token ไม่รู้จัก → throw: ' + t);
  t = ''; try { expandReport(src(rdV2.replace('"v":2', '"v":2,"bogus":1'), '')); } catch (e) { t = e.message; }
  ok(/bogus/.test(t), 'v2: คีย์แปลกระดับบนของ report-data → throw');
  t = ''; try { expandReport(src(rdV2.replace('"gauge":{"min":120,"max":240}', '"gauge":{"min":120,"max":240,"cur":188}'), '')); } catch (e) { t = e.message; }
  ok(/gauge\.cur/.test(t), 'v2: gauge.cur มี → throw');
  // ── ระยะ 2 (fix round 1): branch strict-key ที่ยังไม่มีเทสครอบ ──
  const rdV2Obj = JSON.parse(rdV2);
  const mkV2 = (mut) => { const o = JSON.parse(JSON.stringify(rdV2Obj)); mut(o); return JSON.stringify(o); };
  t = ''; try { expandReport(src(mkV2((o) => { o.chart.bogus = 1; }), '')); } catch (e) { t = e.message; }
  ok(/chart\.bogus/.test(t), 'v2: chart.bogus (คีย์แปลกใน chart) → throw: ' + t);
  t = ''; try { expandReport(src(mkV2((o) => { o.theme.accentLight = '#fff'; }), '')); } catch (e) { t = e.message; }
  ok(/theme\.accentLight/.test(t), 'v2: theme.accentLight (คีย์แปลกใน theme) → throw: ' + t);
  t = ''; try { expandReport(src(mkV2((o) => { o.chart.fairLine = 195; }), '')); } catch (e) { t = e.message; }
  ok(/fairLine/.test(t), 'v2: chart.fairLine มี → throw: ' + t);
  t = ''; try { expandReport(src(mkV2((o) => { delete o.values; }), '')); } catch (e) { t = e.message; }
  ok(/values/.test(t), 'v2: values หาย → throw: ' + t);
  const srcNoSM = (rd, body) => `<html><head><script type="application/json" id="report-data">${rd}</script><!--TEMPLATE:STYLE--></head><body>${body}<!--TEMPLATE:ENGINE--></body></html>`;
  t = ''; try { expandReport(srcNoSM(rdV2, '')); } catch (e) { t = e.message; }
  ok(/stock-meta/.test(t), 'v2: ไม่มีบล็อก stock-meta → throw: ' + t);
  // v1: มี token {{rd:…}} หลุดในไฟล์ที่ไม่ใช่ v2 (ไม่มี values ให้ render) → ต้อง throw กัน token รั่วเข้า dist/
  const rdV1 = JSON.stringify({ fv: 195, theme: { accent: '#1a73e8', chgBg: 'var(--green-soft)', chgColor: '#137333' },
    chart: { data: [['ก.ย.25', 150], ['ก.ย.26', 188]], min: 120, max: 240, grid: [150, 200], fairLine: 195, currency: '฿', highlight: [0, 1] }, gauge: { min: 120, max: 240, cur: 188, fair: 195 } });
  t = ''; try { expandReport(src(rdV1, '<div class="px">฿188.00</div>{{rd:px}}')); } catch (e) { t = e.message; }
  ok(/rd:/.test(t), 'v1: มี {{rd:…}} หลุดในไฟล์ที่ไม่ใช่ v2 → throw กันไม่ให้เข้า dist/: ' + t);
  // v1 ไม่มี token เลย → identity ของ body เหมือนเดิม (ไม่กระทบไฟล์ v1 อีก 908 ใบ) + engine bake เดิม
  const o1 = expandReport(src(rdV1, '<div class="px">฿188.00</div>'));
  ok(o1.includes('<div class="px">฿188.00</div>') && /gpos\(188\)/.test(o1), 'v1: identity ของ body (ไม่มี token) + engine เดิม');
}

// ── Plan 4b Task 3 (spec §8 · D1): updatedFor — ใบ migrate คง updated เดิมเมื่อแถว manifest ยังถือ hash v2 ──
{
  const OLD = '2026-09-22T07:22:55+07:00', NOW = '2026-09-25T12:00:00+07:00';
  const mf = { updated: OLD, v2Hash: 'abcdef012345' };
  ok(b.updatedFor({ hash: 'abcdef012345', updated: OLD }, 'v3hash000001', mf, NOW) === OLD, 'migratedFrom: manifest row still has the v2 hash → keep updated');
  ok(b.updatedFor({ hash: 'v3hash000001', updated: OLD }, 'v3hash000001', mf, NOW) === OLD, 'after the first build: v3 hash matches → keep (normal path)');
  ok(b.updatedFor({ hash: 'v3hash000001', updated: OLD }, 'v3hash000002', mf, NOW) === NOW, 'Review Focus 4: later real UPDATE (hash moved, row no longer v2) → stamp now');
  ok(b.updatedFor(undefined, 'v3hash000001', mf, NOW) === NOW, 'no committed row → now (nothing to preserve — tighter rule)');
  ok(b.updatedFor({ hash: 'other0000000', updated: OLD }, 'v3hash000001', mf, NOW) === NOW, 'row hash ≠ v2Hash (cron moved the v2 hash after the migrator ran) → now (two-build gate catches it)');
  ok(b.updatedFor({ hash: 'x', updated: OLD }, 'y', null, NOW) === NOW, 'no migratedFrom → today\'s rule');
  ok(b.updatedFor({ hash: 'y', updated: OLD }, 'y', null, NOW) === OLD, 'no migratedFrom, hash equal → keep (today\'s rule)');
  // display-fix (remigrate): ใบใหม่แทนใบ migrate เดิม — prevHash = hash ของใบเดิมที่แถว committed ถือ → คง updated ของ v2
  const mfR = { ...mf, prevHash: 'v3hash000001' };
  ok(b.updatedFor({ hash: 'v3hash000001', updated: OLD }, 'v3hash000009', mfR, NOW) === OLD, 'remigrate: row holds prevHash (the replaced migrated doc) → keep updated');
  ok(b.updatedFor({ hash: 'v3hash000009', updated: OLD }, 'v3hash000010', mfR, NOW) === NOW, 'remigrate then a real UPDATE (row now holds the remigrated hash) → stamp now');
  ok(b.updatedFor({ hash: 'v3hash000001', updated: OLD }, 'v3hash000009', mf, NOW) === NOW, 'no prevHash → the rule before display-fix (now)');
}

// ── Plan 4b Task 3 fix round 1 (review M1): pin the WIRING — loadReportSource ส่ง migratedFrom ต่อ + ลูป build เรียก updatedFor ──
{
  const fsx = require('fs'), osx = require('os'), px = require('path');
  const tmp = fsx.mkdtempSync(px.join(osx.tmpdir(), 'build-test-migrated-'));
  const seeds = JSON.parse(fsx.readFileSync(px.join(__dirname, '..', 'tools', 'seeds.json'), 'utf8'));
  try {
    const zts = JSON.parse(fsx.readFileSync(px.join(__dirname, 'fixtures', 'v3', 'ZTS.json'), 'utf8'));
    const mf = { updated: '2026-09-22T07:22:55+07:00', v2Hash: 'abcdef012345' };
    fsx.writeFileSync(px.join(tmp, 'ZTS.json'), JSON.stringify({ ...zts, meta: { ...zts.meta, migratedFrom: mf } }, null, 2) + '\n');
    const withMf = b.loadReportSource(tmp, 'ZTS.json', seeds);
    ok(withMf.v3 === true && JSON.stringify(withMf.migratedFrom) === JSON.stringify(mf), 'loadReportSource (v3 + meta.migratedFrom) → returns that object');
    fsx.writeFileSync(px.join(tmp, 'ZTS.json'), JSON.stringify(zts, null, 2) + '\n');
    const noMf = b.loadReportSource(tmp, 'ZTS.json', seeds);
    ok(noMf.v3 === true && noMf.migratedFrom === null, 'loadReportSource (v3 without migratedFrom) → migratedFrom: null');
    fsx.copyFileSync(px.join(__dirname, 'fixtures', 'AAPL-v2.html'), px.join(tmp, 'AAPL.html'));
    const v2 = b.loadReportSource(tmp, 'AAPL.html', seeds);
    ok(v2.v3 === false && v2.migratedFrom === null, 'loadReportSource (v2 .html) → migratedFrom: null');
  } finally { fsx.rmSync(tmp, { recursive: true, force: true }); }
  // ลูป build รันกับ temp dir ไม่ได้ (ROOT ตายตัว) → pin รูปโค้ด: ต้อง destructure migratedFrom และเรียก updatedFor
  const src = fsx.readFileSync(px.join(__dirname, '..', 'build.js'), 'utf8');
  ok(/const\s*\{[^}]*\bmigratedFrom\b[^}]*\}\s*=\s*loadReportSource\(REPORTS_DIR/.test(src), 'build loop destructures migratedFrom from loadReportSource');
  ok(/const updated = updatedFor\(old,\s*h,\s*migratedFrom,\s*nowISO\)/.test(src), 'build loop computes updated via updatedFor(old, h, migratedFrom, nowISO)');
}

// ── site-pages: title/description/JSON-LD/หน้ารวม (29 ธ.ค. 2569) ──
{
  const S = require('../tools/site-pages.js');
  const mk = (symbol, name, metrics, extra) => ({ symbol, name, desc: 'ธุรกิจตัวอย่าง', updated: '2026-01-01', metrics, quote: { price: 80, fairValue: 100, currency: 'THB' }, ...extra });
  ok(S.shortName('ปตท. — PTT Public Company Limited (PTT)', 'PTT') === 'ปตท.', 'shortName: เอาส่วนหน้า —');
  ok(S.shortName('วิเคราะห์หุ้น MTC — เมืองไทย แคปปิตอล (MTC)', 'MTC') === 'เมืองไทย แคปปิตอล', 'shortName: ส่วนหน้าเป็นชื่อย่อ → เอาส่วนหลัง');
  ok(S.stockLabel({ symbol: 'MFEC', name: 'MFEC PCL (MFEC)' }) === 'MFEC PCL', 'stockLabel: ชื่อย่อไม่ซ้ำ');
  const a = mk('AAA', 'A Co (AAA)', { market: 'TH', mos: 20, pe: 10, dividendYield: 5 });
  ok(/฿100\.00 เทียบราคา ฿80\.00 \(MOS 20%\)/.test(S.reportDesc(a)), 'reportDesc: มูลค่า ราคา MOS');
  const d = mk('DDD', 'D Co (DDD)', { market: 'TH', mos: null, dividendYield: 50 }, { deal: true });
  ok(!/MOS|จุดเข้าซื้อ/.test(S.reportTitle(d) + S.reportDesc(d)), 'หุ้นมีดีล: title/description ไม่พูดถึง MOS/จุดเข้าซื้อ');
  ok(!/undefined|NaN/.test(S.reportDesc({ symbol: 'X', name: 'X' })), 'reportDesc: ข้อมูลไม่ครบไม่หลุด undefined');
  ok(S.clip('ก ข • ค ง • จ', 8) === 'ก ข' || S.clip('abc def • ghi jkl', 12) === 'abc def', 'clip: ตัดที่ •');
  ok(!S.ldScript([{ name: '</script><b>' }]).slice(0, -9).includes('</script>'), 'ldScript: ปิด </script> ก่อนเวลาไม่ได้');
  const rs = [1, 2, 3, 4, 5, 6].map((i) => mk('T' + i, 'T' + i + ' Co', { market: 'TH', mos: i * 5, dividendYield: i, pe: i === 1 ? -3 : i }));
  const rp = S.rankPages([...rs, d]);
  ok(rp.length === 3 && rp[2].slug === 'th-low-pe' && rp[2].items[0].symbol === 'T2' && rp[0].items[0].symbol === 'T6' && !rp.some((p) => p.items.includes(d)), 'rankPages: เรียงมากไปน้อย ไม่รวมหุ้นมีดีล ข้ามตลาดที่มีไม่ถึง 5 ตัว · P/E ต่ำเรียงน้อยไปมาก ไม่รวมขาดทุน');
  const ts = S.tagSummary([...rs, d]);
  ok(ts.n === 7 && ts.mosN === 6 && ts.under === 6 && ts.peN === 5 && ts.pe === 4 && ts.top[0].symbol === 'T6', 'tagSummary: ค่ากลาง P/E นับเฉพาะตัวที่มีกำไร');
  const long = mk('LONG', 'บริษัท ตัวอย่างชื่อยาวมากสำหรับทดสอบหัวเรื่อง จำกัด (มหาชน) (Very Long Example Name) (LONG)', { market: 'TH', mos: 20 });
  ok(S.width('ที่นี่') === 2 && S.width(S.reportTitle(long)) < S.width(`หุ้น ${S.stockLabel(long)}: มูลค่าเหมาะสม จุดเข้าซื้อ | กาวหุ้น`) && S.reportTitle(long).startsWith('หุ้น LONG '), 'reportTitle: ชื่อยาวตัดวงเล็บ/คำนิติบุคคล');
  ok(S.reportDesc(a).indexOf('฿100.00') < S.reportDesc(a).indexOf('ธุรกิจตัวอย่าง'), 'reportDesc: ตัวเลขมาก่อนคำโปรย');
  const QA = require('../tools/report-qa.js'), bare = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), qa = bare(QA.summary(a, null));
  ok(/ส่วนเผื่อ \(MOS\) 20%/.test(qa) && /เผื่อ 30% ฿70\.00 เผื่อ 20% ฿80\.00 มูลค่า ฿100\.00/.test(qa) && /ความปลอดภัย 20% ขึ้นไป/.test(qa) && /10,000 บาท จะได้ปันผลราว 500 บาท/.test(qa) && QA.summary(d, null) === '', 'สรุปหุ้น: เลขตรงสูตร MOS · หุ้นมีดีลไม่ตอบแทน');
  ok(S.reportTitle({ symbol: 'META', name: 'Meta Platforms, Inc. (META)' }) === 'วิเคราะห์หุ้น META Platforms: มูลค่าเหมาะสม จุดเข้าซื้อ | กาวหุ้น' && S.reportTitle({ symbol: 'EBAY', name: 'eBay Inc. (EBAY)' }).startsWith('วิเคราะห์หุ้น EBAY:'), 'reportTitle: ชื่อย่อตัวใหญ่เสมอ ตัดคำนิติบุคคล');
  ok(S.width(S.reportTitle({ symbol: 'EXPD', name: 'Expeditors International of Washington, Inc. (EXPD)' })) <= S.TITLE_MAX && !/ of:/.test(S.reportTitle({ symbol: 'EXPD', name: 'Expeditors International of Washington, Inc. (EXPD)' })), 'reportTitle: ชื่อยาวไม่เกินที่ Google แสดง ไม่ค้างคำเชื่อม');
  const more = { fin: { end: 'ธ.ค. 2025', rows: [{ label: 'รายได้', value: '1 ล้านบาท', note: '', dir: 0, bars: [1, -2, 4] }] }, risks: ['ก', 'ข<'], riskHref: '#sec7', ranks: [{ href: '/rank/x', label: 'อันดับ X', at: 2 }] }, qh = QA.summary(a, null, more);
  ok(/ทำธุรกิจอะไร/.test(qh) && /รายได้<\/span><b>1 ล้านบาท/.test(qh) && /class="neg" style="height:50%"/.test(qh) && /<li>ก<\/li><li>ข&lt;<\/li>/.test(qh) && /href="#sec7"/.test(qh) && /<a href="\/rank\/x"><b>ที่ 2<\/b> อันดับ X<\/a>/.test(qh) && QA.summary(d, null, more) === '' && !/class="qw"/.test(qh) && /<p class="qw">หนี้/.test(QA.summary(a, null, { risks: ['ก'], risk: 'หนี้' })), 'สรุปหุ้น: ธุรกิจ งบ ความเสี่ยง อันดับ · หุ้นมีดีลไม่มีคำตอบ');
  const fy = (revs, ni = 1) => ({ cur: 'THB', at: '2026-01-01', fy: revs.map((rev, i) => ({ end: `${2025 - i}-12-31`, rev: rev * 1e6, ni: ni * 1e6 })) });
  ok(S.growthOf(fy([800, 400, 200, 100])) === 100 && S.growthOf(fy([800, 400, 200])) === null && S.growthOf(fy([800, 400, 200, 100], -1)) === null, 'growthOf: ค่าเฉลี่ยทบต้น ต้องมี 4 งวดและมีกำไรปีล่าสุด');
  ok(JSON.stringify([10, 70, 75, 80, 100, 101, 900].map((p) => QA.spot(p, 100).zone)) === '[0,0,1,1,2,3,3]' && [0.01, 35, 70, 99, 1e6].every((p) => { const x = QA.spot(p, 100).at; return x > 0 && x < 100; }) && QA.spot(60, 100).at < QA.spot(75, 100).at, 'spot: ช่วงราคาตรงเส้นแบ่ง หมุดไม่หลุดแถบ');
  ok(QA.bizOf('ก • ข · ค').length === 2 && QA.bizOf('ก · ข').length === 2 && QA.bizOf('ก (ข · ค)').length === 1 && QA.bizOf('').length === 0, 'bizOf: แยกเป็นข้อ ไม่ตัดในวงเล็บ');
  const fl = (x) => { const f = require('../tools/report-view.js').finFacts(x); return f ? [f.end, ...f.rows.flatMap((y) => [y.label, y.value, y.note, y.bars.length])].join(' ') : ''; };
  ok(/ธ\.ค\. 2025 รายได้ 800\.0 ล้านบาท เพิ่ม 100\.0% จากปีก่อน 3/.test(fl(fy([800, 400, 200]))) && /ขาดทุนสุทธิ 1\.0 ล้านบาท/.test(fl(fy([800, 400, 200], -1))) && fl(null) === '', 'finFacts: เลขเทียบปีก่อน ขาดทุน ไม่มีงบ');
  { const cap = ['TH', 'US'].flatMap((m) => [1, 2, 3, 4, 5, 6].map((i) => ({ ...mk(m + 'C' + i, m + 'C' + i, { market: m }), mcap: i === 6 ? null : i * 4e11 }))), ps = S.rankPages(cap), p = ps.find((x) => x.key === 'largest'), all = S.rankTable(p) + S.rankTop(p);
    ok(ps.filter((x) => x.key === 'largest').length === 1 && p.slug === 'th-largest' && p.items.map((r) => r.symbol).join() === 'THC5,THC4,THC3,THC2,THC1' && /<b>2,000.0<\/b>/.test(all) && /2 ล้านล้านบาท|2\.00 ล้านล้านบาท/.test(all) && /800 พันล้านบาท/.test(S.rankTop({ ...p, items: p.items.slice(2) })) && !/undefined|NaN/.test(all) && !/rkmk/.test(S.rankNav(p, ps)) && !S.ranksOf(ps, cap[4]).length, 'rankPages: มูลค่าตลาดมีเฉพาะหุ้นไทย เรียงจากใหญ่ไปเล็ก ไม่ขึ้นเป็นป้ายในรายงาน', all.slice(0, 400)); }
  const combo = [1, 2, 3, 4, 5, 6].map((i) => mk('V' + i, 'V' + i + ' Co', { market: 'TH', mos: i === 1 ? 5 : 20 + i, dividendYield: 3 + i, roe: 20 })), cp = S.rankPages(combo);
  ok(cp.find((p) => p.slug === 'th-value-dividend').items.length === 5 && cp.find((p) => p.slug === 'th-value-high-roe').items[0].symbol === 'V6' && !cp.some((p) => p.slug.endsWith('growth')), 'rankPages: รายชื่อสองเงื่อนไขต้องผ่านทั้งคู่');
  // R10: หน้าที่มีดีลค้างไม่เหลือเศษประโยคที่เคยบอกตัวเลข MOS
  { const V0 = require('../tools/report-view.js'), H0 = require('../tools/deal-notice.js').HIDDEN, cut = (t) => V0.dropHidden(`<p>${t}</p>`).replace(/<\/?p>/g, ''), cell = `<div class="v">${H0}</div>`;
    const T = [['เทียบ FV 30 (MOS ' + H0 + ') คือสูง', 'เทียบ FV 30 คือสูง'], ['FV 30 คิดเป็นส่วนเผื่อความปลอดภัย ' + H0 + ' — แต่', 'FV 30 — แต่'], ['ต่ำกว่า FV 3 หรือโซน MOS 20% ที่ ' + H0 + ' · ไว', 'ต่ำกว่า FV 3 · ไว'], ['FV 3 ให้ MOS ' + H0 + ' นักวิเคราะห์', 'FV 3 · นักวิเคราะห์'],
      ['ดีล</b> MOS ' + H0 + ' เทียบ FV 3 จึงไม่ใช่', 'ดีล</b> ราคาเทียบ FV 3 จึงไม่ใช่'], ['ฐาน EPS โซนน่าสนใจ = ' + H0 + ' ต่ำกว่า ($55)', 'ฐาน EPS '], ['ก่อน • รูปใหม่ ' + H0 + ' ต่อ • หลัง', 'ก่อน • หลัง']];
    ok(T.every(([a, b]) => cut(a) === b) && V0.dropHidden(cell) === cell, 'dropHidden: ตัดทั้งวลี คงช่องสรุป', JSON.stringify(T.map(([a]) => cut(a)))); }
  // R6: MOS เดียวกันได้สีเดียวกันทั้งกล่องบนสุด กล่อง MOS และเครื่องคิดเลข
  { const DVm = require('../tools/derived-values.js'), RVw = require('../tools/report-view.js'), calc = require('fs').readFileSync(require('path').join(__dirname, '../_template/engine.js'), 'utf8');
    ok([-40, -10, -9.9, -0.1, 0, 9.9, 10, 19.99, 20, 45].every((m) => RVw.verdictOf(m)[0] === DVm.mosBand(m)) && RVw.verdictOf(-5)[0] === 'ok' && RVw.verdictOf(-10)[0] === 'bad', 'verdictOf: สีเดียวกับ mosBand ทุกระดับ');
    ok(/if\(mos<=-10\)\{c="#c5221f"/.test(calc) && /else if\(mos<10\)\{c="#a55a00"/.test(calc), 'เครื่องคิดเลข MOS: แดงตั้งแต่ −10% ลงไป'); }
  // ROE: ค่าจริงทุกแหล่ง ตัดสินทุนต่ำจากขนาดทุน (HPQ) ไม่ใช่เพดาน ±100% (NVDA)
  const nv = S.finMarks({ ttm: { rev: 300e9, ni: 187e9, roe: 117.4 } }), hp = S.finMarks({ ttm: { rev: 57e9, ni: 2.5e9, roe: 2679.6 } });
  ok(nv.roeFin === 117.4 && !nv.roeThin && hp.roeFin === 2679.6 && hp.roeThin && S.finMarks({ fy: [{ rev: 0, ni: 2, roe: 120 }] }).roeThin && S.finMarks(undefined).roeFin === null && !S.finMarks({ ttm: { rev: 1000, ni: 4, roe: 20 } }).roeThin, 'finMarks: ROE จริงทุกค่า กำกับเฉพาะทุนต่ำมาก');
  const pt = S.peerTable({ ...rs[1], ...nv }, [{ ...rs[2], metrics: { ...rs[2].metrics, roe: 2679.6 }, ...hp }, { ...rs[3], roeFin: 12 }]);
  ok(/117\.4%<\/td>/.test(pt) && /2679\.6%<small>ทุนต่ำมาก<\/small>/.test(pt), 'peerTable: ใช้กติกาเดียวกันทั้ง ROE ของรายงานและ ROE จากงบ');
  ok(/<th>P\/E<\/th>/.test(pt) === /<\/div><p class="how">P\/E แต่ละบริษัทอาจใช้กำไรคนละแบบ/.test(pt), 'peerTable: บอกว่าฐาน P/E อาจต่างกันเมื่อมีคอลัมน์ P/E');
  { const many = [1, 2, 3, 4, 5, 6, 7].map((i) => mk('R' + i, 'R' + i, { market: 'US', roe: i === 7 ? 2679 : i * 10 })); many[6].roeThin = true;
    ok(S.rankPages(many).find((p) => p.key === 'high-roe').items.map((r) => r.symbol).join() === 'R6,R5,R4,R3,R2,R1', 'rankPages: ROE สูงไม่นำด้วยบริษัทที่ทุนเกือบหมด'); }
  // กำไรผิดปกติ: อยู่ในรายชื่อ มีป้าย แต่ไม่ได้ป้าย "ติดอันดับ"
  { const fin = (ttm, ...ys) => S.finMarks({ ttm: { rev: 100, ni: ttm, roe: 10 }, fy: ys.map((ni) => ({ ni })) }).profitOdd;
    ok(fin(21, 10, 10, 10, 10, 10) && !fin(20, 10, 10, 10, 10, 10) && fin(5, 5, -9, -9) && !fin(-5, -9, -9, -9) && !fin(50, 10, 10), 'finMarks: กำไรเกิน 2 เท่าของค่าเฉลี่ย หรือค่าเฉลี่ยติดลบ');
    const xs = rs.map((r) => ({ ...r, profitOdd: r.symbol === 'T2' })), ps = S.rankPages(xs), low = ps.find((p) => p.key === 'low-pe'), dv = ps.find((p) => p.key === 'dividend'), t2 = xs[1];
    ok(low.items[0] === t2 && /T2 Co<\/span><em class="odd">กำไรสูงผิดปกติ<\/em>/.test(S.rankTable(low)) && (S.rankTable(low).match(/class="odd"/g) || []).length === 1 && /class="odd"/.test(S.rankTop(low)) && !/odd/.test(S.rankTable(dv)), 'rankTable: ป้ายกำไรสูงผิดปกติเฉพาะแถวและอันดับที่เกี่ยว');
    ok(S.ranksOf(ps, t2).map((x) => x.label).join() === 'หุ้นไทยปันผลสูง' && S.ranksOf(ps, xs[2]).length === 3, 'ranksOf: กำไรผิดปกติไม่ได้ป้ายติดอันดับจาก P/E และ MOS'); }
  // P/E ที่ขัดกับงบล่าสุด (DUSIT SHR BN) ไม่เข้าตารางเทียบ ค่ากลาง และอันดับ
  { const off = (ni, v) => S.finMarks({ cur: 'THB', ttm: { rev: 100, ni, roe: 10 } }, { currency: 'THB', shares: 100, epsBasis: 'ifrs', ...v }).peOff;
    ok(off(113, { eps: 0.02 }) && off(-45, { eps: 0.2 }) && off(-45, { eps: 2, epsBasis: 'adj-ttm' }) && off(105, { eps: 0.54 }), 'peOff: กำไรต่างจากงบเกินครึ่ง หรืองบขาดทุน');
    ok(!off(100, { eps: 0.8 }) && !off(100, { eps: 3, epsBasis: 'adj-ttm' }) && !off(100, { eps: 4, ni: 101 }) && !off(100, { eps: 4, currency: 'USD' }) && !S.finMarks(undefined, { eps: 1 }).peOff, 'peOff: ฐานปรับปรุง หุ้นหลายชั้น หรือข้อมูลไม่พอ ไม่ตัดทิ้ง');
    const bad = { ...rs[2], peOff: true }, xs = rs.map((r) => (r === rs[2] ? bad : r));
    ok(S.peerVal(bad, 'pe') === null && S.tagSummary(xs).peN === 4 && !S.rankPages([...xs, mk('T7', 'T7', { market: 'TH', pe: 7 })]).find((p) => p.key === 'low-pe').items.includes(bad), 'peOff: ไม่เข้าค่ากลางธีมและอันดับ P/E ต่ำ'); }
  const th = { label: 'ธีม', href: '/tag/x', members: rs };
  ok(/สูงกว่าค่ากลาง.*ที่ 4 เท่า \(5 ตัว/.test(S.peerLine(a, th)) && S.peerLine(rs[1], { ...th, members: rs.slice(0, 5) }) === '' && S.peerLine(a, { ...th, members: rs.slice(0, 5) }) === '', 'peerLine: ไม่นับตัวเอง/ตัวขาดทุน น้อยกว่า 5 ตัวไม่สรุป');
  const rel = b.injectRelatedStocks('<html><head></head><body><footer>x</footer></body></html>', [{ ...rs[1], tags: ['x'] }, { ...rs[2], tags: [] }], { href: '/all/th', label: 'ไทย' }, { self: { ...a, tags: ['x'] }, theme: th });
  ok(/<table class="ptab">[\s\S]*href="\/T2"[\s\S]*<\/table>/.test(rel) && !rel.includes('href="/T3"') && !/class="chips"|\/info\//.test(rel) && (rel.match(/\/tools\/(dca|compare|expect|stockfund)\?s=/g) || []).length === 4, 'injectRelatedStocks: ธีมเดียวกันเข้าตาราง ปิดท้ายด้วยการ์ดเครื่องมือครบ 4 ไม่มีปุ่มอื่น');
  const lt = S.listTable([a, { ...d, quote: { price: 80, fairValue: 99, currency: 'THB' } }]);
  ok(/฿100\.00<\/td><td class="num">20%/.test(lt) && !lt.includes('฿99.00'), 'listTable: มีมูลค่าและ MOS · หุ้นมีดีลไม่แสดงมูลค่า');
  {
    const rt = S.rankTable(rp[0]), nav = S.rankNav(rp[0], rp);
    ok(/class="rwrap rk"/.test(rt) && /class="num key/.test(rt) && /aria-sort=/.test(rt) && !/undefined|NaN/.test(rt + nav) && (nav.match(/aria-current/g) || []).length === 2, 'rankTable: เรียงได้ ค่าหลักเด่น · rankNav บอกหน้าที่เปิด', rt.slice(0, 300) + nav);
    const top = S.rankTop({ metric: 'dividendYield', items: rs.slice(0, 4).map((r) => ({ ...r, metrics: { ...r.metrics, dividendYield: 5.5 } })) }), lis = top.match(/<li>/g) || [];
    ok(lis.length === Math.min(3, rs.length) && !/undefined|NaN|null/.test(top) && /5\.5%/.test(top), 'rankTop: 3 ตัวแรก ค่าตรงกับรายชื่อ ไม่มีค่าว่าง', top.slice(0, 300));
    const tc = S.themeCards([{ href: '/tag/x', label: 'A&B', desc: 'd', items: [mk('T1', 'T1', { market: 'TH', mos: 25 }), mk('T2', 'T2', { market: 'TH', mos: 5 }), mk('T3', 'T3', { market: 'TH', mos: -5 })] }]);
    ok(/A&amp;B/.test(tc) && /3 ตัว/.test(tc) && /ต่ำกว่ามูลค่า 2 จาก 3 ตัว/.test(tc), 'themeCards: จำนวนหุ้นและยอดต่ำกว่ามูลค่าถูก', tc);
  }
  const big = [...Array(40)].flatMap((_, i) => ['TH', 'US'].map((m) => mk(m + i, m + i, { market: m, mos: i - 20, dividendYield: i / 4, pe: i + 1, roe: i + 1 })));
  const sm = S.tagSummaryHtml(big);
  ok([[/ต่ำกว่าไม่ถึง 20% <b>38 ตัว/], [/สูงกว่าไม่ถึง 20% <b>40 ตัว/], [/สูงกว่า 20% ขึ้นไป <b>2 ตัว/]].every(([re]) => re.test(sm)) && !/20% ขึ้นไป <b>0/.test(sm) && !/tsb/.test(S.tagSummaryHtml(rs.slice(0, 2))), 'tagSummaryHtml: ช่วง MOS ครบทุกตัว ช่วงว่างไม่แสดง');
  const bl = S.learnPages(big), tx = (h) => h.replace(/<[^>]+>/g, '');
  ok(bl.every((p) => /id="spread"/.test(p.body) && !/undefined|NaN/.test(p.body) && [...p.body.matchAll(/href="#([^"]+)"/g)].every(([, id]) => p.body.includes(`id="${id}"`))), 'learnPages: กราฟกระจายครบ 4 หน้า ลิงก์ขั้นตอนมีปลายทางจริง');
  ok(/หุ้นไทย 35% มี P\/E|หุ้นไทยในเว็บ 35%/.test(tx(bl[0].body)) && !/id="spread"/.test(S.learnPages([...rs, d])[0].body), 'learnPages: สัดส่วนคิดจากข้อมูล ข้อมูลน้อยไม่แสดงกราฟ');
  ok([S.LIST_JS, S.SORT_JS, S.THEME_JS].every((h) => [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].every(([, c]) => { new Function(c); return true; })), 'สคริปต์ค้นและเรียง: ไวยากรณ์ถูก');
  for (const [js, sel] of [[S.LIST_JS, '.slist tbody tr'], [S.THEME_JS, '.gsec']]) { // คำค้นที่เบราว์เซอร์คืนให้หลังโหลดซ้ำต้องกรองทันที (F7)
    const row = (t) => ({ cells: [{ textContent: t }], textContent: t, hidden: false, getAttribute: () => '', querySelector: () => ({ textContent: 'กลุ่ม' }), querySelectorAll: () => [] }), a = row('PTT'), z = row('SCB'), g = { ...row('x'), querySelectorAll: () => [a, z] };
    const ids = { lq: { value: 'ptt', addEventListener() {} }, ln: {} };
    new Function('document', 'window', js.match(/<script>([\s\S]*?)<\/script>/)[1])({ getElementById: (i) => ids[i] || null, querySelectorAll: (s) => (s !== sel ? [] : sel === '.gsec' ? [g] : [a, z]) }, { addEventListener() {} });
    ok(!a.hidden && z.hidden, 'คำค้นที่ค้างอยู่กรองรายชื่อตั้งแต่เปิดหน้า ' + sel);
  }
  const lp = S.learnPages([...rs, d]);
  ok(lp.length === 4 && lp.every((p) => !/undefined|NaN/.test(p.body)) && /หุ้นไทย <b>4 เท่า<\/b> \(5 จาก \d+ ตัว\)/.test(lp[0].body), 'learnPages: ค่ากลางมาจากรายงาน ไม่นับตัวขาดทุนและหุ้นมีดีล');
  // เพิ่มหุ้น เปลี่ยนค่า หรือราคาวันใหม่ → หน้าต้องขยับเอง
  const dyOf = (l) => tx(S.learnPages(l).find((p) => p.slug === 'dividend-yield').body), grown = [...big, ...[1, 2, 3].map((i) => mk('N' + i, 'N' + i, { market: 'TH', dividendYield: 9 }))].map((r, i) => ({ ...r, priceDate: i ? '2026-12-29' : '2027-01-04' }));
  ok(/หุ้นไทย 5% \(39 จาก 40 ตัว\)/.test(dyOf(big)) && /เว็บมีรายงานหุ้น 80 ตัว/.test(dyOf(big)) && !/ราคาล่าสุดที่ใช้/.test(dyOf(big)) && /\(42 จาก 43 ตัว\)/.test(dyOf(grown)) && /เว็บมีรายงานหุ้น 83 ตัว/.test(dyOf(grown)) && /วันที่ 4 ม\.ค\. 2570/.test(dyOf(grown)), 'learnPages: ยอดหุ้น ค่ากลาง และวันที่ราคาขยับตามรายงาน', dyOf(grown).slice(0, 900));
  // การ์ดของหน้า /info/*: หัวข้อครบ เลขในข้อสั้นมีในเนื้อหา ข้อความเต็มไม่หาย
  {
    const IC = require('../tools/info-cards.js'), KP = require('../tools/knowledge-parts.js'), MPG = require('../tools/method-page.js');
    const nx = '\n<h2>อ่านต่อ</h2>\n<p>x</p>', pages = [...bl.map((p) => [p.slug, KP.enrichLearn(p, null).body + nx]), ['about', S.infoPages({ total: 9, th: 4, us: 5, email: 'a@b.c', cats: 2, themes: 3 })[0].body], ['privacy', require('../tools/privacy-page.js').page({ email: 'a@b.c', brand: 'x' }).body]];
    const miss = pages.flatMap(([k, h]) => IC.audit(k, h).map((m) => k + ' ' + m));
    ok(!miss.length, 'info-cards: ทุกหัวข้อมีการ์ด และเลขในข้อสั้นมีในเนื้อหา', miss.join(' | '));
    const flat = (h) => tx(h.replace(/<script[\s\S]*?<\/script>/g, '')).replace(/\s+/g, '');
    const lost = [...pages, ['method', MPG.methodPage([]).body + nx]].flatMap(([k, h]) => { const out = flat(IC.render(k, h)); return h.split(/<\/(?:p|li|dd|dt|td|th|h2|h3)>/).map(flat).filter((t) => t && !/:หุ้นไทย[−\d.]+/.test(t) && !out.includes(t)).map((t) => k + ' ' + t.slice(0, 60)); });
    ok(!lost.length, 'info-cards: จัดเป็นการ์ดแล้วข้อความเดิมอยู่ครบ', lost.slice(0, 3).join(' | '));
    ok(bl.every((p) => (IC.render(p.slug, KP.enrichLearn(p, null).body + nx).match(/<div class="inow">[\s\S]*?<\/div><\/div>/) || [''])[0].split(/<b>[^<]+<\/b><small>[\d,]+ จาก [\d,]+ ตัว/).length === 3), 'info-cards: ค่ากลางไทยและสหรัฐขึ้นเป็นตัวเลขใหญ่ครบทั้งคู่');
  }
  const pg = '<html><head><title>t</title></head><body><header>x</header></body></html>';
  const tr = b.injectTrail(pg, a, { href: '/all/th', label: 'หุ้นไทยทั้งหมด' });
  ok(tr.indexOf('class="trail"') < tr.indexOf('<header>') && /application\/ld\+json/.test(tr) && b.injectTrail(tr, a, { href: '/', label: '' }) === tr, 'injectTrail: อยู่เหนือ header มี JSON-LD เรียกซ้ำไม่เพิ่ม');
}

// ── หน้าวิธีประเมินมูลค่า: เลขนับจากรายงาน · เครื่องคิดเลขต้องตรงสูตรจริง ──
{
  const MP = require('../tools/method-page.js'), { legValue } = require('../tools/v3/legs.js');
  const leg = (method, value, inputs, o = {}) => ({ method, label: method, value, role: 'fv', weight: 0.5, inputs, override: null, ...o });
  const val = (mos, legs) => ({ legs, fv: 50, px: 50 * (1 - mos / 100), mos, upside: 0, currency: 'THB', priceDate: '2026-12-28', eps: 5, dps: 2, authored: false,
    scn: { driver: 'eps', exit: 'pe', years: 3, div: true, cases: [-3, 4, 8].map((growth) => ({ growth, multiple: 10, start: 5, tgt: 50, total: 12.34 })) } });
  const two = () => [leg('pe', 60, { multiple: 12, multipleSource: 'median5y' }), leg('ddm', 40, { r: 9, g: 4 })];
  const A = { symbol: 'AAA', name: 'Alpha', val: val(25, two()) }, B = { symbol: 'BBB', name: 'Beta', val: val(-10, [leg('declared', 9, { value: 9 }, { label: 'DCF (2-stage)' }), leg('pbv', 9, { multiple: 1, multipleSource: 'current' }, { role: 'context' })]) };
  const D = { symbol: 'DDD', name: 'Deal', deal: true, val: val(35, two()) }, f = MP.methodFacts([A, B, D]);
  ok(f.n === 2 && f.single === 1 && f.used.pe === 1 && f.used.dcf === 1 && !f.used.pbv && f.over0 === 1 && f.over20 === 1 && f.over30 === 0 && f.src.all === 1 && f.src.own === 1, 'methodFacts: ไม่นับหุ้นมีดีลและวิธีประกอบ');
  ok(MP.pickSample([B, D, A]) === A && MP.pickSample([B, D]) === null, 'pickSample: ต้องเป็น P/E + DDM ที่ไม่มีดีล');
  const h = MP.methodPage([A, B, D]).body, h0 = MP.methodPage([B]).body, nums = (x) => [...x.matchAll(/<h2 id="[a-z]+">(\d+)\. /g)].map((m) => +m[1]);
  ok([h, h0].every((x) => !/undefined|NaN|@@|null/.test(x.replace(/<script>[\s\S]*/, ''))) && nums(h).join() === '1,2,3,4,5' && nums(h0).join() === '1,2,3,4,5' && /href="\/AAA"/.test(h), 'methodPage: ไม่มีค่าว่าง เลขหัวข้อตรงกับแถบ 5 ขั้น แม้ไม่มีตัวอย่าง');
  ok([...h.matchAll(/href="#([a-z]+)"/g)].every((m) => h.includes(`id="${m[1]}"`)), 'methodPage: ลิงก์ในหน้าไปถึงหัวข้อจริง');
  const run = (set) => {
    const el = {}, get = (id) => (el[id] = el[id] || { value: '', textContent: '', addEventListener() {} });
    for (const m of h.matchAll(/id="(m-[a-z]+)"[^>]*value="([^"]*)"/g)) get(m[1]).value = m[2];
    for (const k of Object.keys(set)) get('m-' + k).value = set[k];
    new Function('document', MP.CALC_JS)({ getElementById: get });
    return (k) => get('o-' + k).textContent;
  };
  const c0 = run({}), c1 = run({ g: '3' }), pre = (k) => new RegExp(`id="o-${k}">([^<]*)<`).exec(h)[1];
  ok(['a', 'b', 'm', 's', 'e2', 'e3', 'n'].every((k) => c0(k) === pre(k)), 'เครื่องคิดเลข: ค่าที่พิมพ์ไว้ในหน้า = ค่าที่สคริปต์คิด');
  ok(+c1('b') === Math.round(legValue({ method: 'ddm', inputs: { d1: 2.5, r: 9, g: 3 } }, {}) * 100) / 100 && +c1('a') === legValue({ method: 'pe', inputs: { multiple: 12 } }, { eps: 5 }), 'เครื่องคิดเลข: สูตรตรงกับ legs.js');
  ok(run({ g: '9' })('m') === '–' && /มากกว่าอัตราโต/.test(run({ g: '9' })('n')) && run({ eps: '' })('m') === '–' && /เกิน 2 เท่า/.test(run({ eps: '20' })('n')) && run({ px: '66' })('s') === '−20%', 'เครื่องคิดเลข: ค่าใช้ไม่ได้ สองวิธีห่างกัน และ MOS ติดลบ');
}

// ── รูปแชร์ต่อหุ้น + วันที่เผยแพร่ครั้งแรก ──
{
  const { ogImage, hasCategory } = require('../tools/og-image.js'), J = require('../tools/jpeg-lite.js');
  const p = ogImage({ symbol: 'Q-CON', market: 'TH', category: 'ai-chips' }), sof = p.indexOf(Buffer.from([0xff, 0xc0])), body = p.subarray(p.indexOf(Buffer.from([0xff, 0xda])) + 14, -2);
  let rst = 0, bad = 0; for (let i = 0; i < body.length - 1; i++) if (body[i] === 255 && body[i + 1]) { if (body[i + 1] !== 0xd0 + (rst & 7)) bad++; rst++; }
  ok(p.readUInt16BE(0) === 0xffd8 && p.readUInt16BE(p.length - 2) === 0xffd9 && p.readUInt16BE(sof + 5) === 420 && p.readUInt16BE(sof + 7) === 800 && rst === 26 && !bad && p.length < 90e3, 'ogImage: JPEG 800×420 ครบ 27 แถว ไม่เกิน 90 KB');
  ok(!p.equals(ogImage({ symbol: 'Q-CON', market: 'TH', category: 'oil-gas' })) && !p.equals(ogImage({ symbol: 'Q-CON', market: 'US', category: 'ai-chips' })) && p.equals(ogImage({ symbol: 'Q-CON', market: 'TH', category: 'ai-chips' })) && ogImage({ symbol: 'F', market: 'US', category: 'ไม่มี' }) !== null, 'ogImage: ฉากตามหมวด ข้อความตามตลาด ผลเหมือนเดิมทุกครั้ง ไม่มีหมวด = ฉากกลาง');
  const q = J.quant(74), px = Float64Array.from({ length: 64 }, (_, i) => ((i & 7) * 9 + (i >> 3) * 5) - 60), co = new Int16Array(64), back = new Float64Array(64); J.fdct(px, q[0], co, 0); J.idct(co, 0, q[0], back);
  ok(Math.max(...px.map((v, i) => Math.abs(v - back[i]))) < 8, 'jpeg-lite: แปลงไปกลับแล้วใกล้ค่าเดิม');
  ok(ogImage({ symbol: 'ก', market: 'TH' }) === null && ogImage({ symbol: 'ABCDEFGHIJ', market: null }) !== null, 'ogImage: อักษรที่ไม่มีแบบ = null · ชื่อยาวย่อให้พอดี');
  const miss = require('../tags-vocab.json').categories.filter((c) => !hasCategory(c.slug)).map((c) => c.slug);
  ok(!miss.length, `ogImage: มีป้ายครบทุกหมวด${miss.length ? ' — ขาด ' + miss.join(', ') + ' รัน node tools/make-og-atlas.js' : ''}`);
  ok(b.publishedFor(undefined, '2026-02-01') === '2026-02-01' && b.publishedFor({ published: '2026-01-01' }, '2026-02-01') === '2026-01-01' && b.publishedFor({ published: '2026-03-01' }, '2026-02-01') === '2026-02-01' && b.publishedFor({}, '2026-02-01') === null, 'publishedFor: ไม่ขยับ ไม่เกินวันอัปเดต ไม่เดาเมื่อไม่มีข้อมูล');
}

// ── knowledge: คลังความรู้การเงิน (29 ธ.ค. 2569) ──
{
  const K = require('../tools/knowledge.js'), kn = K.load(require('path').join(__dirname, '..', 'knowledge'));
  const bad = K.validate(kn);
  ok(!bad.length, `knowledge: ครบช่อง id ไม่ซ้ำ ลิงก์มีจริง ตัวอย่างคิดเลขถูก${bad.length ? ' — ' + bad.slice(0, 8).join(' | ') : ''}`);
  const pages = K.catPages(kn), hub = K.hubPage(kn), all = [...pages, hub].map((p) => p.body).join('');
  ok(kn.terms.every((t) => all.includes(`id="${t.id}"`) && hub.body.includes(`href="${t.best}"`)), 'knowledge: ทุกคำอยู่ท้ายบทและอยู่ในดัชนี');
  ok(pages.every((p) => { const ids = [...p.body.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]); return new Set(ids).size === ids.length; }) && [...all.matchAll(/href="(\/knowledge\/[a-z-]+)#([^"]+)"/g)].every(([, h, id]) => pages.find((p) => p.href === h).body.includes(` id="${id}"`)), 'knowledge: id ในหน้าไม่ซ้ำ และลิงก์ข้ามบทมีปลายทาง');
  ok(K.redirects(kn).length === kn.cats.length && K.redirects(kn).every((l) => { const [from, to] = l.split(' '); return pages.some((p) => p.href === to) && !pages.some((p) => p.href === from); }), 'knowledge: หมวดเดิมทุกหน้าส่งต่อไปบทที่มีจริง');
  const text = all.replace(/<script[\s\S]*?<\/script>/g, '');
  ok(!text.includes(' || ') && !/<p>~|\[\[|\*\*/.test(text), 'knowledge: นิพจน์ตรวจเลขไม่ขึ้นหน้าเว็บ');
  const x = K.parse('slug: x\nlabel: x\ntitle: x\ndesc: x\nlead: x\n## ก\n@ a | ก | A *\n: ม\n~ ได้ 3 || 1+1=3\n> a');
  const v = K.validate({ cats: [x], terms: x.terms, byId: new Map([['a', x.terms[0]]]) });
  ok(v.some((m) => /ได้ 2 ไม่ใช่ 3/.test(m)) && v.some((m) => /ลิงก์ไป a/.test(m)), 'knowledge: เลขผิดและลิงก์หาตัวเองต้องถูกจับ');
  ok(K.norm('P/E') === 'pe' && /data-k="[^"|]*\bpe\b[^"]*"[^>]*><a href="\/knowledge\/value#g-pe"/.test(hub.body), 'knowledge: ค้น "pe" เจอ P/E');

  // เครื่องคิดเลขและตัวเลขจากหุ้นจริง
  const P = require('../tools/knowledge-parts.js'), run = (n, o) => P.CALCS[n].fn({ ...P.calcDefaults(n), ...o }), near = (a, b, d = 0.05) => Math.abs(a - b) <= d;
  ok(Object.entries(P.CALCS).every(([n, c]) => { const r = c.fn(P.calcDefaults(n)); return r.o && r.n && r.o.length === c.out.length && r.o.every(Number.isFinite); }), 'calc: ค่าเริ่มต้นทุกชุดให้ผลครบทุกช่อง');
  const D = Object.fromEntries(Object.keys(P.CALCS).map((n) => [n, run(n).o]));
  ok(near(D.profit[1], 1.2) && near(D.dupont[0], 25.26) && near(D.debt[0], 1.95) && near(D.debt[1], 3.13) && near(D.dcf[0], 17.61) && near(D.pe[0], 15) && near(D.pe[1], 4.95) && near(D.mos[0], 25) && near(D.mos[1], 80) && near(D.dividend[1], 58.33) && near(D.lease[1], 6.4) && D.size[0] === 3333 && near(D.compound[0], 352365, 1) && near(D.bond[0], 95.55) && near(D.bond[3], 4.53), 'calc: ผลตรงกับที่คิดมือ');
  ok([['profit', { r: 0 }], ['dupont', { e: -1 }], ['debt', { x: 100 }], ['dcf', { g: 9 }], ['pe', { e: -1 }], ['mos', { f: 0 }], ['dividend', { e: 0 }], ['lease', { n: 0 }], ['size', { s: 18 }], ['compound', { y: 0 }], ['bond', { n: 0 }]].every(([n, o]) => { const r = run(n, o); return r.e && !r.o; }), 'calc: ตัวเลขที่คิดไม่ได้ต้องบอกสาเหตุ');
  ok(Object.keys(P.CALCS).every((n) => new Function(`return (${P.CALCS[n].fn.toString()})`)()(P.calcDefaults(n)).o[0] === D[n][0]) && Object.keys(P.CALCS).every((n) => all.split(`data-c="${n}"`).length === 2 && hub.body.includes(`#c-${n}"`)), 'calc: ฟังก์ชันรันนอกไฟล์ได้ (ไม่อ้างตัวแปรนอก) และทุกชุดอยู่ในบทเดียว มีลิงก์จากหน้ารวม');
  ok(P.fmtCalc(-0.001, 'n') === '0.00' && P.fmtCalc(-4.45, 'p').startsWith('−4.') && P.fmtCalc(1234.5, 'i') === '1,235', 'calc: รูปแบบตัวเลข');
  const mk = (c, i, o) => ({ symbol: `${c}${i}`, market: i % 2 ? 'TH' : 'US', cat: c, catLabel: `กลุ่ม ${c}`, pe: 10 + i, roe: 12, yield: 3, px: 20, eps: 2, dps: 1, bvps: 10, beta: 1, ...o });
  const xs = 'abcdefg'.split('').flatMap((c) => Array.from({ length: 24 }, (_, i) => mk(c, i))), F = P.facts([...xs, mk('a', 99, { pe: 9999, deal: {} })]);
  ok(F.mid(F.xs, 'pe').v === 21.5 && F.mid(F.xs, 'pe').n === 168 && F.mid(xs.slice(0, 11), 'pe') === null && F.mid(xs.map((x) => ({ ...x, roe: -5 })), 'roe') === null, 'real: ค่ากลางไม่นับหุ้นมีดีล กลุ่มเล็กไม่แสดง');
  ok(/21\.5 เท่า/.test(P.realHtml('pe', F)) && P.realHtml('statement', F) === '' && P.realHtml('pe', P.facts([])) === '' && P.pair(P.facts([]), 'pe') === '' && !/undefined|NaN/.test(Object.keys(P.REAL).map((k) => P.realHtml(k, F)).join('')), 'real: ข้อมูลไม่พอ = ไม่แสดง ไม่มี NaN');
}

console.log('\n' + '─'.repeat(50));

// ── deal-notice: หุ้นที่กำลังถูกซื้อกิจการ — ป้ายดีลแทน MOS ──
{
  const DN = require('../tools/deal-notice.js');
  const D = { acquirer: 'Acme <Co>', terms: 'เงินสด $10', status: 'ประกาศแล้ว', basis: 'cash', source: 'https://example.com/a', checked: '2026-12-24' };
  ok(DN.validateDeals(DN.loadDeals()).length === 0, 'deals.json: ทุก entry ครบช่อง');
  ok(DN.validateDeals({ X: { ...D, source: 'javascript:alert(1)' } }).length === 1, 'validateDeals: source ที่ไม่ใช่ https = error');
  ok(Object.keys(DN.loadDeals('/nonexistent/deals.json')).length === 0, 'loadDeals: ไม่มีไฟล์ = ไม่มีดีล');
  const src = '<header>h</header><p>คิดเป็น {{rd:mos}}</p><span>{{rd:mos30}}<br><small>MOS 30%</small></span>' +
    '<div class="mos-verdict {{rd:mosClass}}">\n<div class="big">{{rd:mos}}</div>\n<div class="txt">แพงมาก</div>\n</div>\n<div class="grid g3">\n<div class="metric"><div class="k">จุดซื้อ</div></div>\n</div>\n<div class="calc"><input id="pxIn"><div id="mosOut"></div></div>' +
    '<div class="vcell"><div class="k">ส่วนต่างจากราคา</div><div class="v {{rd:mosClass}}">MOS ~ {{rd:mos}}</div></div><div class="zone"><b>กลยุทธ์:</b> รอ {{rd:mos20}}</div>';
  const out = DN.applyDeal(src, D, 'X');
  ok(!/\{\{rd:mos/.test(out) && !/แพงมาก|จุดซื้อ<|MOS 30%/.test(out), 'applyDeal: ไม่เหลือค่า MOS/จุดซื้อ/ข้อความตัดสินเดิม');
  ok(/class="deal-notice"/.test(out) && /Acme &lt;Co&gt;/.test(out) && !/<Co>/.test(out), 'applyDeal: มีป้ายดีล + escape ข้อความ');
  ok(/id="pxIn"/.test(out) && /id="mosOut"/.test(out), 'applyDeal: คง element ที่ engine ต้องใช้ (ซ่อนไว้)');
  const alt = DN.applyDeal(src, { ...D, headline: 'มีคำเสนอซื้อ', follow: 'ผลคำเสนอซื้อ' }, 'X');
  ok(/มีคำเสนอซื้อ/.test(alt) && /ติดตามผลคำเสนอซื้อแทน/.test(alt) && /2570 แทน/.test(DN.applyDeal(src, { ...D, follow: 'ผลหลัง 6 ม.ค. 2570' }, 'X')) && !/กำลังถูกซื้อกิจการ|กำลังซื้อกิจการ|มติผู้ถือหุ้น/.test(alt), 'applyDeal: headline/follow แทนข้อความมาตรฐานครบทุกจุด');
  ok(DN.validateDeals({ X: { ...D, chip: ' ' } }).length === 1, 'validateDeals: ช่องเสริมที่ว่าง = error');
  let threw = false; try { DN.applyDeal(src.replace('mos-verdict', 'renamed'), D, 'X'); } catch { threw = true; }
  ok(threw, 'applyDeal: template เปลี่ยนจนหาจุดไม่เจอ = throw ไม่ปล่อย MOS หลุด');
  const cm = b.extractMetrics(DN.clearMeta(doc('Claude Opus 4.8', WF, SM), 'X'));
  ok(cm && cm.mos === null && cm.upside === null && cm.pe === 15, 'clearMeta: mos/upside = null · metric อื่นคงเดิม');
}

// ── report-cards.js: ปัจจัยบวก/ความเสี่ยง และสรุปภาพรวมเป็นการ์ด ข้อความต้องอยู่ครบ ──
{
  const C = require('../tools/report-cards.js'), tx = (h) => h.replace(/<small>\d+ ข้อ<\/small>|<span class="ic">.*?<\/span>/g, '').replace(/<[^>]+>/g, '').replace(/[\s•·:—]/g, '');
  const src = '<section id="sec7"><div class="cr"><div class="box risk"><h3><span class="ic">▼</span>ความเสี่ยง</h3><ul><li><b>หนี้สูง:</b> หนี้ 37% และ ฿455 พันล้าน</li><li><b>รายได้โต 20%</b> จากปีก่อน</li><li>ดีมานด์ — อาจชะลอตัวลงในปีหน้า</li></ul></div></div></section>' +
    '<section id="sec8"><div class="verdict"><h2>หัว</h2><p>โต 5%</p><div class="vgrid"><div class="vcell"><div class="k">มูลค่า</div><div class="v">$1</div></div></div><div class="zone"><b>กลยุทธ์:</b> สาย value: รอราคาย่อ (A • B) • ติดตามงบ</div></div></section>';
  const o = C.cards(src);
  ok(/<li><b>หนี้สูง<\/b><div class="fold">หนี้ <strong>37%<\/strong> และ <strong>฿455 พันล้าน<\/strong>/.test(o) && /<li><div class="fold"><b>รายได้โต 20%<\/b> จากปีก่อน/.test(o) && /<b>ดีมานด์<\/b>/.test(o) && /3 ข้อ/.test(o), 'report-cards: แยกหัวข้อเฉพาะที่ผู้เขียนคั่นไว้ และเน้นตัวเลข');
  ok(o.indexOf('vgrid') < o.indexOf('class="fold">โต') && /<div><b>สาย value<\/b><div>รอราคาย่อ \(A • B\)<\/div><\/div><div class="w"><div>ติดตามงบ/.test(o), 'report-cards: ตัวเลขมาก่อนข้อความ กลยุทธ์แยกการ์ด ไม่ตัดในวงเล็บ');
  ok([...tx(o)].sort().join('') === [...tx(src)].sort().join('') && C.cards('<p>x</p>') === '<p>x</p>', 'report-cards: ข้อความครบทุกตัว');
}

// ── report-view.js: กล่องสรุป ตารางงบ ข้อความอ่านง่าย ──
{
  const V = require('../tools/report-view.js'), FF = require('../tools/fetch-financials.js'), SPg = require('../tools/site-pages.js');
  const money = SPg.money, long = 'ก'.repeat(200);
  const page = (o = {}) => '<html><head></head><body><nav id="secnav"></nav><section id="sec1"><div class="k">P/BV</div><p>ค่า EPS และ EPS อีกครั้ง</p></section>' +
    `<section id="sec5"><div class="txt">${o.tech || 'แนวโน้มขึ้น'}</div></section>` +
    '<section id="sec7"><div class="box cat"><h3>Catalysts — ปัจจัยหนุน</h3><ul><li><b>คลาวด์</b> A &amp; B โต</li></ul></div><div class="box risk"><ul><li>หนี้สูง</li></ul></div></section>' +
    `<section id="sec8"><div class="verdict"><h2>สรุป</h2><p>${o.verdict || 'ธุรกิจแข็งแรง'}</p><div class="vgrid"></div></div></section></body></html>`;
  const R = (price, mos, x) => ({ symbol: 'X', quote: { price, fairValue: 100, currency: 'USD' }, metrics: { mos }, analysisDate: '2026-12-01', ...x });
  const go = (o, r, fin) => V.enhance(page(o), { r, zones: { m20: '$80' }, fin, category: 'software', money });

  const a = go({}, R(70, 30));
  ok(/class="sumbox good" id="summary"/.test(a) && /\$70/.test(a) && /\$100/.test(a) && /เผื่อ 20%<b>\$80/.test(a) && /เผื่อ 30%<b>\$70/.test(a) && a.indexOf('id="summary"') < a.indexOf('id="sec1"') && /1 ธ\.ค\. 2569/.test(a), 'report-view: กล่องสรุปมีราคา มูลค่า จุดที่มีส่วนเผื่อ และวันที่วิเคราะห์');
  ok(/คลาวด์ A &amp; B โต/.test(a) && !/&amp;amp;/.test(a), 'report-view: ข้อความในกล่องไม่ escape ซ้ำ');
  ok(/sumbox bad/.test(go({}, R(130, -30))) && /sumbox ok/.test(go({}, R(98, 2))), 'report-view: สีและคำตัดสินตาม MOS');
  { const u = V.enhance(page({}).replace('<h2>สรุป</h2>', '<h2>กำไรกลับมา แต่มูลค่ายังสรุปไม่ได้</h2>'), { r: R(130, -30), zones: { m20: '$80' }, category: 'software', money });
    ok(/sumbox ok/.test(u) && /มูลค่ายังสรุปไม่ได้ อ่านเหตุผล/.test(u) && !/ยังไม่มีส่วนเผื่อความปลอดภัย/.test(u) && !/ราคาสูงกว่ามูลค่าเหมาะสม</.test(u), 'report-view: รายงานที่ยังสรุปมูลค่าไม่ได้ กล่องบนสุดไม่ตัดสินสวนทาง'); }
  { const E = { d: { A: '2027-02-10', B: '2027-02-11', C: '2027-01-01' }, tv: ['B'], past: { A: '2026-11-05' } }, D = (s, a, e = E) => V.resultsDate(s, a, e, '2027-01-02');
    ok(D('A', '2026-12-01') === 'งบครั้งถัดไป 10 ก.พ. 2570 (อาจเลื่อน) · ' && /วันคาดการณ์ อาจเลื่อน/.test(D('B', '2026-12-01')), 'report-view: วันประกาศงบครั้งถัดไป');
    ok(/งบใหม่ออกแล้ว รอปรับรายงาน<\/b> \(กำหนดประกาศ 5 พ.ย. 2569\).*งบครั้งถัดไป/.test(D('A', '2026-10-01')) && /รอปรับรายงาน/.test(D('C', '2026-12-31')), 'report-view: งบออกหลังวันวิเคราะห์');
    ok(D('C', '2027-01-01') === '' && D('C', null) === '' && D('ZZ', '2026-01-01') === '' && D('A', '2026-01-01', { checked: null, d: {} }) === '', 'report-view: ไม่รู้วันหรือวิเคราะห์หลังงบ = ไม่แสดง');
    ok(/<p class="sb-d">งบครั้งถัดไป/.test(V.enhance(page(), { r: R(70, 30), zones: { m20: '$80' }, category: 'software', money, more: { results: D('A', '2026-12-01') } })), 'report-view: วันประกาศงบอยู่หน้าวันที่วิเคราะห์'); }
  ok(!/id="summary"/.test(go({}, R(70, 30, { deal: true }))), 'report-view: หุ้นมีดีลค้างไม่มีกล่องสรุป');
  ok(V.enhance(a, { r: R(70, 30), money }) === a, 'report-view: เรียกซ้ำไม่แทรกซ้ำ');
  ok(/ราคาต่อมูลค่าบัญชี \((?:<[^>]+>)?P\/BV/.test(a) && (a.match(/class="gl"[^>]*>EPS</g) || []).length === 1, 'report-view: ป้ายไทยนำ + อธิบายศัพท์ครั้งเดียวต่อหน้า');

  ok(V.contradicts('ราคาแพงกว่า Fair Value อยู่', 25) === 'rich' && V.contradicts('ราคาต่ำกว่ามูลค่าอยู่มาก', -25) === 'cheap', 'contradicts: ข้อความอยู่คนละฝั่งกับ MOS');
  ok(V.contradicts('ราคาแพงกว่า Fair Value อยู่', -25) === null && V.contradicts('รอจนกว่าราคาต่ำกว่ามูลค่า', -25) === null && V.contradicts('ราคาแพงกว่า Fair Value', 5) === null, 'contradicts: ฝั่งเดียวกัน/มีเงื่อนไข/ใกล้มูลค่า = ไม่เตือน');
  ok(V.contradicts('ราคา $228.99 อยู่ <b>สูงกว่ามูลค่าเหมาะสม $300.00</b>', 24) === 'rich' && V.contradicts('ราคาต่ำกว่ามูลค่าทางบัญชี', -30) === null, 'contradicts: จุดทศนิยมไม่ตัดประโยค · มูลค่าบัญชีไม่ใช่มูลค่าเหมาะสม');
  // เตือนจากราคาจริง (ราคาวันวิเคราะห์ → วันนี้) ไม่ใช่จากถ้อยคำ
  const from = (px) => ({ analysisPrice: ['2026-12-01', px] }), odd = { verdict: 'ราคา $70.50 สูงกว่ามูลค่าเหมาะสม หุ้นยังไม่มีส่วนเผื่อ' };
  const big = go(odd, R(70, 30, from(110))), calm = go(odd, R(70, 30, from(72)));
  ok((big.match(/<p class="stale">/g) || []).length === 2 && /1 ธ\.ค\. 2569 ราคา \$110\.00 ตอนนี้ \$70\.00 \(ลดลง 36%\) และเปลี่ยนมาอยู่ต่ำกว่ามูลค่าเหมาะสม/.test(big), 'ราคาเปลี่ยนมาก: กล่องบนสุดบอกราคาวันนั้นกับวันนี้ และเตือนบทสรุปที่ขัดราคาปัจจุบัน');
  ok(!/class="stale/.test(calm), 'ราคาไม่ได้เปลี่ยน: ถ้อยคำขัดมูลค่าอย่างเดียวต้องไม่บอกว่าราคาเปลี่ยนไปมาก');
  ok(!/class="stale/.test(go(odd, R(70, 30))) && !/class="stale/.test(go(odd, R(70, 30, { ...from(110), analysisDate: '2026-12-15' }))), 'ไม่รู้ราคาวันวิเคราะห์: ไม่เตือน');
  ok((go({}, R(70, 30, from(50))).match(/class="stale/g) || []).length === 1, 'ราคาเปลี่ยนมากแต่ไม่มีย่อหน้าที่ขัด: เตือนเฉพาะกล่องบนสุด');
  { const AP = require('../tools/analysis-price.js'), fx = require('fs'), pp = require('path'), mv = (px, price, fairValue, chart) => AP.moved(['2026-12-01', px], { price, fairValue, analysisDate: '2026-12-01', chart });
    ok(mv(100, 120, 200).pct > 19.9 && mv(100, 119, 200) === null && mv(100, 80, 50) && mv(100, 81, 50) === null, 'analysis-price: เตือนตั้งแต่ 20% ทั้งขึ้นและลง');
    ok(mv(105, 90, 100).crossed && mv(101, 99, 100) === null, 'analysis-price: ข้ามมูลค่าต้องขยับอย่างน้อย 10%');
    const c = (a, b) => [['พ.ย.26', a], ['ธ.ค.26', b]];
    ok(mv(400, 102, 200, c(98, 101)) === null && Math.round(mv(400, 70, 200, c(98, 101)).from) === 100 && mv(10, 101, 200, c(98, 102)) === null, 'analysis-price: หุ้นแตกหรือรวมพาร์หลังวิเคราะห์ไม่ใช่ราคาเปลี่ยน');
    ok(mv(25.43, 12.31, 12.23, c(24.49, 16.68)).pct < -50 && mv(170, 101, 90, c(98, 102)) === null, 'analysis-price: ราคาลงจริงยังเตือน คนละฐานที่ไม่ตรงอัตราแตกหุ้นไม่เดา');
    const docs = fx.readdirSync(pp.join(__dirname, '..', 'reports')).filter((f) => f.endsWith('.json')).length, all = AP.load();
    ok(Object.keys(all).length >= docs * 0.95 && Object.values(all).every(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && v > 0), 'analysis-prices.json: ครอบคลุมรายงานเกือบทั้งหมดและรูปแบบถูกต้อง'); }

  const pts = V.splitPoints(`${long} (ก · ข) · <b>x · y</b> ${long}`);
  ok(pts.length === 2 && /\(ก · ข\)/.test(pts[0]) && /<b>x · y<\/b>/.test(pts[1]), 'splitPoints: ไม่ตัดกลางวงเล็บหรือกลางแท็ก');
  const nt = V.noteHtml([long, long, long].join(' · '), { show: 1, label: 'เพิ่ม' });
  ok(/<details class="more"><summary>เพิ่ม</.test(nt) && (nt.match(/ก{200}/g) || []).length === 3, 'noteHtml: พับรายละเอียดแต่ข้อความครบ');

  const fy = (...a) => a.map(([y, rev, ni, fcf]) => ({ end: y + '-12-31', rev, ni, fcf, roe: 10 }));
  const fin = { cur: 'USD', at: '2026-12-29', ttm: { rev: 130e6, ni: 5e6, fcf: 1e6, roe: 9 }, fy: fy(['2025', 121e6, -4e6, 2e6], ['2024', 110e6, 3e6, 2e6], ['2023', 100e6, 3e6, 2e6]) };
  const ft = V.finTable(fin, { symbol: 'X', category: 'software' });
  ok(/รายได้เพิ่มเฉลี่ยปีละ 10\.0% ใน 2 ปี/.test(ft) && /ขาดทุน 1 จาก 3 ปี/.test(ft) && /\+10\.0%/.test(ft) && /12 เดือนล่าสุด/.test(ft) && /class="neg">−4\.0/.test(ft), 'finTable: อัตราเติบโต ปีขาดทุน และแถว 12 เดือน');
  const short = V.finTable({ ...fin, ttm: null, fy: [fin.fy[0], { ...fin.fy[1], end: '2025-07-31' }, fin.fy[2]] }, {});
  ok(!/%<\/small>/.test(short) && !/เฉลี่ยปีละ/.test(short), 'finTable: รอบบัญชีไม่ครบปี = ไม่คิดอัตราเติบโต');
  { const z = (rev) => V.finTable({ ...fin, fy: [{ ...fin.fy[0], rev, roe: -0.03 }, ...fin.fy.slice(1)] }, {}), p = fin.fy[1].rev;
    ok(/<small>0%<\/small>/.test(z(p * 0.9997)) && /<small>0%<\/small>/.test(z(p * 1.0003)) && /class="neg">−0\.1%/.test(z(p * 0.9993)) && !/−0\.0/.test(z(p)), 'finTable: ปัดแล้วเป็นศูนย์ไม่มีเครื่องหมายลบ'); }
  ok(!/เงินสดอิสระ/.test(V.finTable(fin, { category: 'insurance' })), 'finTable: กลุ่มการเงินไม่มีช่องกระแสเงินสดอิสระ');
  ok(V.finTable({ ...fin, fy: fin.fy.slice(0, 2) }) === '' && V.finTable(undefined) === '', 'finTable: น้อยกว่า 3 ปีหรือไม่มีข้อมูล = ไม่แสดง');

  // รูปหน้าเดียวกับที่ fetchFinPage คืน: fd ชี้ index เข้า arr
  const pg = (currency, rows) => { const arr = [], fd = {}; for (const [k, v] of Object.entries(rows)) { const ix = v.map((x) => arr.push(x) - 1); fd[k] = arr.push(ix) - 1; } return { currency, fd, arr }; };
  const inc = pg('USD', { datekey: ['TTM', '2025-12-31', '2024-12-31'], revenue: [3, 2, 1], netIncome: [0.3, 0.2, 0.1] });
  const cash = pg('USD', { datekey: ['2025-12-31', '2024-12-31'], fcf: [20, 10] });
  const rec = FF.toRecord(inc, cash, null, '2026-12-29');
  ok(rec.ttm.rev === 3 && rec.fy[0].fcf === 20 && rec.fy[1].fcf === 10, 'fetch-financials: จับคู่ตามวันปิดงบ ไม่ใช่ตำแหน่งคอลัมน์');
  ok(FF.toRecord(inc, { ...cash, currency: 'CNY' }, null, 'x').fy[0].fcf === null, 'fetch-financials: คนละสกุลเงิน = ไม่ใช้หน้านั้น');
}

// การ์ดหน้าแรก: เบราว์เซอร์สร้างจากข้อมูลย่อด้วยแม่แบบเดียวกับตอน build
{
  const HC = require('../tools/home-cards');
  const o = { s: 'BF-B', n: 'A & "B" <c>', d: 'คำโปรย', c: '#111', k: '#222', m: [12.345, null, 0, 8], mk: 'US', t: 'x-y z', u: '2026-12-29', h: ['val lead', 'MOS 12%', 'ถูก'] };
  // ฝังลงหน้าเว็บด้วย String(fn) → ต้องทำงานได้โดยไม่มีตัวแปรนอกฟังก์ชัน
  const inPage = new Function('a', `${HC.homeCard}\n${HC.cardOf}\nvar o = cardOf(a[0]); o.d = a[1]; return homeCard(o)`);
  const h = HC.homeCard(o);
  ok(inPage(JSON.parse(JSON.stringify([HC.packCard(o), o.d]))) === h, 'homeCard: ข้อมูลย่อ → การ์ดเหมือนที่ build สร้างทุกตัวอักษร');
  ok(h.includes('A &amp; &quot;B&quot; &lt;c&gt;') && h.includes('data-mos="12.345"') && h.includes('MOS <b>12.35%</b>') && !h.includes('data-pe=') && h.includes('P/E <b>—</b>'), 'homeCard: escape ครบ ค่าว่างไม่มี data-*');
  ok((h.match(/class="cm[ "]/g) || []).length === 4 && !/upside|cviews|👁|👍/i.test(h), 'homeCard: สี่ค่า ไม่มี Upside ยอดวิว หรือไลก์');
  const bare = { ...o, m: null, mk: undefined, h: null, t: '' };
  ok(inPage(JSON.parse(JSON.stringify([HC.packCard(bare), bare.d]))) === HC.homeCard(bare) && !/cmetrics|cflag|class="hl/.test(HC.homeCard(bare)), 'homeCard: ไม่มีตัวเลข ตลาด หรือป้าย = ไม่แสดงช่องนั้น');
  ok(['TH', 'US'].every((mk) => HC.homeCard({ ...bare, mk }).includes('class="cflag gflag ' + mk.toLowerCase() + '"')) && !/[\u{1F1E6}-\u{1F1FF}]/u.test(HC.homeCard({ ...bare, mk: 'TH' })), 'homeCard: ธงวาดด้วย CSS ตรงกับตลาด ไม่ใช้อีโมจิ');
}

// คัดกรองหุ้น: ที่อยู่หน้าอ่านกลับได้ค่าเดิม ไม่มีข้อมูลไม่ใช่ศูนย์ หุ้นมีดีลเว้นไว้
{
  const SD = require('../tools/screen-data.js'), SCR = require('../tools/screener-page.js');
  const mk = (symbol, metrics, more = {}) => ({ symbol, name: symbol + ' Co', metrics: { market: 'TH', mos: null, pe: null, dividendYield: null, roe: null, ...metrics }, quote: { price: 10, fairValue: 12 }, val: { px: 10, shares: 5e8, eps: 1 }, tags: ['bank'], priceDate: '2026-12-30', ...more });
  const rs = [mk('A', { mos: 20, pe: 9.996, dividendYield: 0, roe: 12 }), mk('B', { mos: -5, pe: 30 }), mk('C', { mos: 50, pe: 5 }, { deal: true }), mk('D', { mos: 30 }, { val: { px: 10, shares: 0, eps: -2 } }), mk('E', { mos: 40, pe: 8, dividendYield: 6, market: 'US' }, { tags: ['chip'], priceDate: '2026-12-31', peOff: true, roeFin: 9 }), mk('F', { mos: 19.96, dividendYield: 3 }, { priceDate: '2026-12-29' })];
  const D = JSON.parse(JSON.stringify(SD.screenData(rs, { cats: [{ slug: 'fin' }, { slug: 'tech' }], themes: [{ slug: 'bank' }, { slug: 'chip' }], retired: { 'old-bank': 'bank' }, catOf: (s) => (s === 'E' ? 'tech' : 'fin') })));
  const { read, query, run } = new Function(`${SD.readScreen}\n${SD.screenQuery}\n${SD.runScreen}\nreturn { read: readScreen, query: screenQuery, run: runScreen }`)();   // ฝังด้วย String(fn) ต้องทำงานได้เอง
  const hit = (q) => run(D.rows, read(q, D)), syms = (q) => hit(q).hit.map((r) => r[0]).join();
  ok(syms('') === 'A,B,D,E,F' && hit('').deals === 1 && syms('?deal=1') === 'A,B,C,D,E,F', 'screen: หุ้นมีดีลเว้นไว้และบอกจำนวน');
  ok(D.rows[2][5] === null && D.rows[2][4] === null && hit('?deal=1&mos=..100').miss.mos === 1, 'screen: หุ้นมีดีลไม่มี MOS และมูลค่า');
  ok(syms('?yield=..1') === 'A' && hit('?yield=..1').miss.yield === 2 && syms('?pe=..10') === 'A' && hit('?pe=..10').miss.pe === 3, 'screen: ไม่มีข้อมูลไม่ใช่ศูนย์ · ไม่จ่ายปันผลคือศูนย์ · ขาดทุนและ P/E ที่ใช้ไม่ได้ไม่ผ่าน', syms('?pe=..10'));
  ok(syms('?mos=20..&sort=-mos') === 'E,D,A,F' && D.rows[3][12] === 'L' && D.rows[4][12] === 'O' && D.rows[4][8] === 9, 'screen: กรองจากเลขที่แสดง (19.96 แสดงเป็น 20.0) เรียงแล้ว และบอกเหตุผลที่ไม่มีค่า');
  ok(syms('?tag=old-bank&market=TH') === 'A,B,D,F' && syms('?group=tech') === 'E' && syms('?sort=-yield') === 'E,F,A,B,D' && syms('?market=TH&cap=5000..') === 'A,B,F', 'screen: ธีมเก่า หมวด มูลค่าตลาด · ไม่มีค่าไปท้ายเสมอ');
  const q = '?utm=x&market=TH&tag=bank&mos=-5..&pe=..15.5&cap=1000..90000&deal=1&sort=-cap&n=100', f = read(q, D);
  ok(!f.bad && JSON.stringify(read(query(q, f, D), D)) === JSON.stringify(f) && query(q, read('', D), D) === '?utm=x', 'screen: ที่อยู่หน้าอ่านกลับได้ค่าเดิม', query(q, f, D));
  ok(['?pe=abc', '?pe=..', '?mos=1;2', '?cap=5..', '?tag=<x>', '?group=zz', '?market=JP', '?sort=evil', '?tag=constructor'].every((x) => { const o = read(x, D); return o.bad && !Object.keys(o.r).length && run(D.rows, o).hit.length === 5; }), 'screen: ค่าแปลกปลอมถูกข้ามและบอกผู้อ่าน');
  ok(JSON.stringify(D.d) === '{"TH":"2026-12-30","US":"2026-12-31"}' && D.rows[5][13] === '2026-12-29' && D.rows[0][13] === 0, 'screen: วันที่ราคาต่อตลาด ตัวที่เก่ากว่ามีวันที่ของตัวเอง');
  const real = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../dist/data/screen.json'), 'utf8')), pg = SCR.page({ total: 9, cats: [{ slug: 'fin', label: 'เงิน', n: 2 }], themes: [{ slug: 'bank', label: 'ธนาคาร', category: 'fin', n: 2 }, { slug: 'x', label: 'อื่น', category: 'no', n: 1 }] });
  ok(SCR.PRESETS.every(([, p]) => { const o = read('?' + p, real); return !o.bad && run(real.rows, o).hit.length > 0; }) && !/แนะนำ(?!ให้ซื้อหรือขาย)|น่าซื้อ|คุ้มค่า/.test(pg.body) && /value="t:x"/.test(pg.body), 'screen: ตัวกรองสำเร็จรูปใช้ได้และมีผลจริง ไม่มีคำแนะนำ');
  ok((new Function(SCR.JS), !/const |let |=>|`/.test(SCR.JS)), 'screen: สคริปต์ไวยากรณ์ถูกและเป็น ES5');
}

// เทียบหุ้นตัวต่อตัว: อ่านที่อยู่หน้า คิดการเติบโต และไม่เอาค่าที่คำนวณไม่ได้มาแสดงเป็นตัวเลข
{
  const SD = require('../tools/screen-data.js'), VS = require('../tools/versus-page.js'), FIN = (ni, rev = [200, 180, 150, 120, 100]) => ({ fy: rev.map((v, i) => ({ end: `${2025 - i}-12-31`, rev: v, ni: ni[i] })) });
  const read = new Function(`${SD.readCompare}\nreturn readCompare`)(), has = (s) => ['PTT', 'AOT', 'BRK-B', 'KO', 'V'].includes(s);
  ok(JSON.stringify(read('?s=ptt.bk, brk.b,ZZ,PTT,AOT,KO,V', has)) === '{"ok":["PTT","BRK-B","AOT","KO"],"no":["ZZ"],"more":1}' && !read('?s=', has).ok.length && !read('', has).no.length, 'compare: อ่านชื่อจากที่อยู่หน้า ตัดซ้ำ ไม่เกิน 4 บอกชื่อที่ไม่พบ', JSON.stringify(read('?s=ptt.bk, brk.b,ZZ,PTT,AOT,KO,V', has)));
  const g = (ni, rev) => SD.growth(FIN(ni, rev));
  ok(g([20, 1, 1, 1, 10]).rev === 18.9 && g([20, 1, 1, 1, 10]).ni === 18.9 && g([-1, 1, 1, 1, 10]).ni === 'a' && g([5, 1, 1, 1, -10]).ni === 'b' && g([-5, 1, 1, 1, -10]).ni === 'c' && g([null, 1, 1, 1, 10]).ni === null, 'compare: เติบโตเฉลี่ยต่อปี ขาดทุนต้นหรือปลายไม่คิดเป็น %');
  const gap = FIN([1, 1, 1, 1, 1]); gap.fy.splice(2, 1);
  ok(SD.growth(gap).rev === null && SD.growth({ fy: FIN([1, 1, 1, 1, 1]).fy.slice(0, 3) }).rev === null && SD.growth(undefined).rev === null, 'compare: งบไม่ติดกันหรือน้อยกว่า 4 ปี = ไม่มีข้อมูล');
  const row = (val) => SD.compareData([{ symbol: 'A', quote: { price: 10 }, val }], {}).A;
  ok(row({ bvps: -1, de: -3, eps: 1, epsBasis: 'ifrs' }).slice(0, 2).join() === 'ifrs,neg' && row({ de: -3 })[6] === 'neg' && row({ bvps: 4 })[1] === 2.5 && row({ netDebt: 2e6, reportCurrency: 'EUR', currency: 'USD', fx: 1.5 })[7] === 3 && row({ netDebt: 2e6, reportCurrency: 'EUR', currency: 'USD' })[7] === null && row({}).slice(0, 9).every((x) => x == null || x === ''), 'compare: ทุนติดลบ แปลงสกุลเงินของหนี้ และไม่มีข้อมูล');
  const pg = VS.page({ has: () => true, cats: { fin: 'เงิน' }, list: '/assets/x.json' }), code = VS.js({ cats: {}, list: '/x' });
  ok((new Function(code), !/const |let |=>|`/.test(code)) && !/แนะนำ|น่าซื้อ|คะแนน|ผู้ชนะ/.test(pg.body) && VS.SETS.every(([, s]) => s.length > 1 && s.length < 5), 'compare: สคริปต์เป็น ES5 และไม่มีคำตัดสิน');
  const fs = require('fs'), D = (f) => JSON.parse(fs.readFileSync(require('path').join(__dirname, '../dist/data', f), 'utf8')), C = D('compare.json');
  ok(D('screen.json').rows.every((r) => (C[r[0]] || []).length === SD.CMP_COL.length), 'compare: ทุกหุ้นในตารางคัดกรองมีแถวเทียบ');
}

// /all/<ตลาด>: พับตามธุรกิจ แต่ลิงก์หุ้นทุกตัวต้องอยู่ใน HTML ครั้งเดียว
{
  const SP = require('../tools/site-pages.js'), fs = require('fs'), path = require('path'), at = (f) => fs.readFileSync(path.join(__dirname, '../dist', f), 'utf8'), rows = JSON.parse(at('data/screen.json')).rows;
  ok(['th', 'us'].every((m, i) => { const h = at(`all/${m}.html`), got = [...h.matchAll(/<tr><td><a href="\/([^"]+)"/g)].map((x) => decodeURIComponent(x[1])).sort(); return got.join() === rows.filter((r) => r[2] === i).map((r) => r[0]).sort().join() && (h.match(/<details class="gsec gfold">/g) || []).length > 5 && h.includes(`/all/screen?market=${m.toUpperCase()}`); }), 'all: พับตามธุรกิจ ครบทุกหุ้นไม่ซ้ำ');
  ok(!/<details/.test(SP.listGroups([['ก', [{ symbol: 'A', metrics: {} }]]])), 'all: กลุ่มเดียวไม่พับ');
}

// รูปแชร์: ชื่อไฟล์ตามเนื้อหา และหน้าใหม่ที่ยังไม่มีรูปไม่ทำให้ build พัง
{
  const SC = require('../tools/share-cards.js'), fs = require('fs'), path = require('path');
  const p = { href: '/tag/x-y', label: 'ธีม X', icon: 'cat/energy' }, f = SC.fileOf(p.href, SC.spec(p)), at = (files, q = p) => { const k = SC.picker(files); return [k.pick(q), k.missing.length]; };
  ok(/^tag-x-y\.[0-9a-f]{8}\.jpg$/.test(f) && f === SC.fileOf(p.href, SC.spec({ ...p })) && f !== SC.fileOf(p.href, SC.spec({ ...p, label: 'ธีม Z' })), 'share-cards: เนื้อหาเดิม = ชื่อเดิม แก้คำ = ชื่อใหม่');
  ok(at([f]).join() === `/static/share/${f},0`, 'share-cards: มีรูปของหน้า = ใช้รูปนั้น');
  ok(at(['home.1.jpg', 'tag-x-y.0.jpg']).join() === '/static/share/tag-x-y.0.jpg,1' && at(['tag-x-y-z.0.jpg', 'home.1.jpg']).join() === '/static/share/home.1.jpg,1' && at([]).join() === '/static/og.png,1', 'share-cards: ไม่มีรูปตรง = รูปรุ่นก่อน → หน้าแรก → รูปสำรอง');
  const big = fs.readdirSync(SC.DIR).filter((x) => fs.statSync(path.join(SC.DIR, x)).size > (SC.sizeOf('/share/' + x)[0] > SC.W ? 250e3 : 80e3));
  ok(!big.length && fs.statSync(path.join(__dirname, '../static/og.png')).size < 200e3, 'share-cards: รูปแชร์ไม่เกิน 80 KB (รูปใหญ่ 250) และรูปสำรองไม่เกิน 200 KB', big.join(' '));
  const fund = { href: '/funds/ZZ', label: 'ZZ', card: { category: 'จ่ายปันผล', manager: 'บลจ. ก', note: '', jepq: false } };
  ok(at(['home.1.jpg', 'funds-foreign-dividend.1.jpg'], fund).join() === '/static/share/funds-foreign-dividend.1.jpg,1', 'share-cards: กองใหม่ที่ยังไม่มีรูป = ใช้รูปหน้ารวมกองหุ้นนอก');
  ok(SC.sizeOf(at(fs.readdirSync(SC.DIR), { href: '/tools/jepq' })[0]).join() === '1200,630' && SC.sizeOf('/static/share/funds-M-JEPQ.1.jpg').join() === '800,420', 'share-cards: ขนาดรูปในป้ายตรงกับไฟล์');
}

{
  const F = require('../tools/theme-picks');
  const base = { symbol:'T', priceDate:'2026-12-24', analysisDate:'2026-10-02',
    metrics:{market:'TH',mos:10,roe:10,pe:8}, quote:{price:90,fairValue:100,currency:'THB'} };
  const run = rows => F.screen(rows,'2026-12-31');
  ok(run([base]).length === 1, 'theme picks: inclusive boundaries');
  const invalid = [{deal:true},{priceDate:'2026-12-23'},{priceDate:'2027-01-01'},
    {analysisDate:'2026-10-01'},{analysisDate:'2026-11-31'},{analysisDate:null},
    {quote:{...base.quote,currency:'USD'}},{quote:{...base.quote,price:120}},
    ...[{mos:9.99},{roe:9.99},{pe:0},{pe:-2},{roe:null},{mos:NaN}].map(m=>({metrics:{...base.metrics,...m}}))];
  ok(!run(invalid.map(x=>({...base,...x}))).length,'theme picks: exclude stale, missing, inconsistent or ineligible data');
  const fromFin = {...base,symbol:'N',roeFin:117.4,metrics:{...base.metrics,roe:null}};
  ok(run([fromFin]).length === 1 && /ROE 117\.4% · P\/E/.test(F.section([fromFin],'2026-12-31',String)) && !run([{...fromFin,roeFin:5}]).length, 'theme picks: รายงานไม่ระบุ ROE ใช้ค่าจากงบเหมือนตารางเทียบ');
  const better = {...base,symbol:'X',metrics:{...base.metrics,mos:15},quote:{...base.quote,price:85}};
  ok(run([base,better])[0] === better, 'theme picks: high MOS first');
  const groups = F.collections(new Set(F.groups.flatMap(g=>g.keys)),()=>['T'],()=>base);
  ok(groups.length>=7 && groups.every(g=>g.rows.length===1) && new Set(groups.map(g=>g.id)).size===groups.length,'theme picks: unique anchors and unique members');
}
{ // ป้าย "ปัจจุบัน/เหมาะสม" อยู่เหนือแถบราคา: แถบห้ามตัดป้าย และป้ายเลื่อนตามตำแหน่งให้ไม่ล้นการ์ด
  const fs = require('fs'), path = require('path');
  const css = fs.readFileSync(path.join(__dirname, '../_template/dashboard.css'), 'utf8'), eng = fs.readFileSync(path.join(__dirname, '../_template/engine.js'), 'utf8');
  const bar = (css.match(/\n\.gbar\{[^}]*\}/) || [''])[0], pad = +(css.match(/\n\.gauge\{[^}]*padding-top:(\d+)px/) || [])[1];
  ok(bar && !/overflow/.test(bar) && pad >= 56, 'แถบราคา: ไม่ตัดป้ายและเว้นที่เหนือแถบไว้สองแถว');
  ok(/\["mCur","mFair"\][^\n]*translateX\(-/.test(eng), 'แถบราคา: ป้ายเลื่อนตามตำแหน่งบนแถบ');
}
{ // ป้ายสถานะบนพื้นสีอ่อนต้องอ่านออก: คอนทราสต์ 4.5 ขึ้นไป (U6)
  const css = require('fs').readFileSync(require('path').join(__dirname, '../_template/dashboard.css'), 'utf8');
  const hex = (v) => { const m = /var\((--[\w-]+)\)/.exec(v); return m ? new RegExp(m[1] + ':(#[0-9a-f]{6})').exec(css)[1] : v; };
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((t, c, i) => t + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const sel of ['.ta-chip.neg', '.ta-chip.pos']) {
    const rule = css.slice(css.indexOf(sel + '{')).split('}')[0], [x, y] = [/[{;]color:([^;]+)/, /background:([^;]+)/].map((re) => lum(hex(re.exec(rule)[1]))), c = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    ok(c >= 4.5, `คอนทราสต์ ${sel} ${c.toFixed(2)} ≥ 4.5`);
  }
}
// ★ สรุปผลต้องอยู่ท้ายสุดของไฟล์: ข้อทดสอบที่อยู่หลังบรรทัดนี้จะไม่มีผลกับผลรวม
console.log(`build-test: ${n - fails}/${n} ผ่าน`);
if (fails) { console.log('\n❌ build.js มีพฤติกรรมผิด — แก้ build.js ก่อน push\n'); process.exit(1); }
console.log('\n✅ build.js เครดิตโมเดล + freshHash ถูกต้อง\n'); process.exit(0);
