'use strict';
/**
 * prep <SYM> — ขั้น B1–B8 + A8/A9 ของรอบเคลียร์คิว (docs-audit §5) ในคำสั่งเดียว:
 *   สกุล→--th เอง · prep-stock (exit 2 = หยุด) · มัธยฐานตัวคูณ + sanity (สุดขั้ว/ผสมสกุล — บทเรียน 10 ก.ย. 69)
 *   · EPS screen ใบ vs vendor (>2% ⇒ UPDATE เต็ม — SKILL 5C ข้อ 2 · prep-stock ไม่เทียบกับใบ) · diff snapshot vendor
 *   (เป้า+n / 52wk / ปันผล — คลาสที่ 4 ของ price-derived-staleness เดิมอยู่ใน memory เท่านั้น) · tags ปัจจุบัน
 *   · ประกอบ prompt จาก _template/agent-prompt.md + บล็อกบันทึก → .queue/prep/<SYM>.md
 *   · ใบ NEW: + sidecar .queue/prep/<SYM>.json (spec §6.4 · อินพุตของ report.js init) — ประกอบไม่ได้ = ⚠ บรรทัดเดียว
 *     แล้วเขียน .md ต่อตามเดิม (NEW ของ v2 ไม่ใช้ sidecar — fail-closed อยู่ที่ init ซึ่งปฏิเสธเมื่อไม่มี sidecar)
 *   · ใบ v3 เดิม (Plan 4a): prompt จากหน้าที่ render + doc (reportSource) · worker เขียนผ่าน report.js export/save — ไม่มี sidecar
 * ★ ไม่ทำแทน: spawn worker (controller ทำ) · แนวทางของหุ้นยาก · เลือกสีแบรนด์ NEW (--brand)
 */
const fs = require('fs');
const path = require('path');
const { run, ROOT } = require('./sh.js');
const S = require('./state.js');
const { todayBangkok } = require('./footer-date.js');
const { parseLightRule } = require('./triage.js');
const RM = require('../report-meta.js');   // เจ้าของเดียวของ regex stock-meta/report-data/.px + กรอบ 52 สัปดาห์
const { usSessionOpen, setSessionOpen } = require('./market.js');
const DV = require('../derived-values.js');
const RV = require('../report-values.js');   // ระยะ 2: isV2() + schema values — snapshotDiff อ่านตัวเลขจาก values แทน HTML บนใบ v2
const T = require('../tag-lib.js');
const RS = require('../report-source.js');   // ใบ v2 + v3 (Plan 2b)
const SC = require('./sidecar.js');
const PS = require('../prep-stock.js');   // parseDeltas — Δ ราคา/EPS ของ CROSS-VERIFY (priceNote ของ init)

const REPORTS = path.join(ROOT, 'reports');
const TEMPLATE = path.join(ROOT, '_template', 'agent-prompt.md');
/** บล็อก TAGS ใน prompt — หุ้นใหม่: รายการธีมย่อแยกหมวดให้เลือก · หุ้นเดิม: ธีม + หมวดปัจจุบัน และคำทักถ้าไม่เหมือนหุ้นคล้ายกัน
 *  ตัวช่วยพัง (เช่นรายงานอื่นเสีย) ห้ามทำให้ prep ล้ม — เหลือแค่ slug แบบเดิม */
function tagBlock(sym, mode) {
  const cur = T.tagsOf(sym, T.loadTags());
  try {
    const SG = require('../tag-suggest.js');
    if (mode === 'NEW' || !cur.length) return [cur.join(' '), 'เลือกจากรายการนี้ (slug=ชื่อธีม) ธีมแรก = ธุรกิจหลักและกำหนดหมวด · กลุ่ม "ปัจจัยขับเคลื่อนราคา" ห้ามอยู่ตำแหน่งแรก:', SG.menuText()].filter(Boolean).join('\n');
    return cur.join(' ') + '\n' + SG.checkText(sym, cur);
  } catch (e) { return cur.join(' '); }
}
const TOKENS = ['SYMBOL', 'MARKET', 'MODE', 'WORKTREE', 'CURRENT_TAGS', 'MEDIANS', 'FUNDAMENTALS'];
const VERBATIM = new Set(['AI_MODEL']);   // token ที่ template ตั้งใจส่งต่อให้ worker เติมเอง (ป้าย ai-model) — ห้ามแทน ห้ามฟ้อง
const EPS_SCREEN_PCT = 2;   // SKILL 5C ข้อ 2 — กฎใหม่ (22 ก.ย. 69): เป็นแค่คำเตือน ไม่เปลี่ยนโหมด · `--light-rule legacy` ยังยกเป็น UPDATE เหมือนเดิม

const num = (s) => { if (s == null) return null; const n = parseFloat(String(s).replace(/[,%]/g, '')); return Number.isFinite(n) ? n : null; };
// ★ ไม่มีการแปลงสัดส่วน→% อีกแล้ว: ทั้งสองแหล่งพิมพ์เป็น % อยู่แล้ว (Yahoo ผ่าน pct() = `N%` ·
//   SA พิมพ์ `(0.51%)`) ⇒ ตัวแปลงเดิมคูณ 100 ใส่ yield ที่ต่ำกว่า 0.3% จริง ๆ (20/908 ใบมีการ์ดแบบนั้น)
//   แล้ว snapshotDiff ก็สั่ง worker ว่า "ปันผล % ใบ 0.26 · vendor 26" — ผิดและเป็นคำสั่งให้แก้ตามด้วย
const pctDiff = (a, b) => (a != null && b ? Math.abs(a - b) / Math.abs(b) * 100 : null);

/**
 * ค่าของ `key=` บนบรรทัดเดียว — กินไปจนถึง ` <key ถัดไป>=` หรือท้ายบรรทัด
 * ★ ต้องกินทั้งช่วง (ไม่ใช่ `\S+`) เพราะ `fmt()` ของ fetch-fundamentals ปล่อยค่าที่ไม่ใช่ตัวเลข
 *   ผ่านมาดิบ ๆ (บรรทัด 31) ⇒ ค่าจริงมีช่องว่าง/วงเล็บ: `$0.92 (0.51%)` · `233.77 (+28.52%) (Buy)` ·
 *   `181.9 (ณ Sep 11, 2026, 1:14 PM EDT)` — regex ตำแหน่งตายตัวแบบเดิมไม่แมตช์เลย แล้วถอยไป Yahoo เงียบ ๆ
 * lookahead เป็น `\s+[A-Za-z0-9_]+=` จึงไม่ตัดที่ ` (yield=…)` (ขึ้นต้นด้วยวงเล็บ) — รูปแบบเก่ายังอ่านได้
 */
const field = (line, key) => {
  const m = line && line.match(new RegExp(`(?:^|\\s)${key}=(.*?)(?=\\s+[A-Za-z0-9_]+=|$)`));
  return m ? m[1].trim() : null;
};
/** ตัวเลขตัวแรกในช่วง — `$0.92 (0.51%)` → 0.92 · `233.77 (+28.52%) (Buy)` → 233.77 · `-` → null */
const firstNum = (seg) => {
  if (seg == null) return null;
  const m = String(seg).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
};
/** `93.75–307.37` (en dash) หรือ `95.5-307.37` → [lo, hi] · ไม่มีตัวเลข (`-–-`) → [null, null] */
const range52 = (seg) => {
  const m = seg && String(seg).replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*[–—-]\s*(-?\d+(?:\.\d+)?)/);
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : [null, null];
};

/** #7 (GABLE — data-source-traps 6N) · #2 (ระยะ 1 review): จำนวน FY ที่มี EPS(dil) จริง
 *  ★ ทางหลัก — บรรทัด `FY ที่มี EPS(dil) จริง: N` ที่ fetch-fundamentals.js printFinancialTable พิมพ์เอง
 *  (นับจาก**แถวเต็ม**ของ epsDiluted ไม่ถูกตัดด้วยเพดานพิมพ์ nCol=6 เหมือน parseFyYears ข้างล่าง) — ต้องใช้ก่อนเสมอ
 *  ทางสำรอง (parseFyYears) เหลือไว้เผื่อบล็อกเก่า/ข้อความจำลองในเทสที่ไม่มีบรรทัดนี้ (เช่น output รุ่นก่อน Task 25)
 */
function parseFyYearsLine(text) {
  const m = String(text).match(/FY ที่มี EPS\(dil\) จริง:\s*(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}
/** ทางสำรอง (ใช้เมื่อไม่มีบรรทัด `FY ที่มี EPS(dil) จริง:` — บล็อกเก่า/ทดสอบด้วยข้อความจำลอง):
 *  นับ token ตัวเลขบนบรรทัด `EPS(dil)` — "-" (ไม่มีข้อมูล/ก่อน IPO) ไม่นับ · คอลัมน์ TTM (คอลัมน์แรกเสมอเมื่อมี
 *  — printFinancialTable: "คอลัมน์เรียงใหม่→เก่า") ไม่นับเป็น FY — ★ ตรวจว่าหัวตารางมี TTM ด้วย `/^\s*TTM\b/`
 *  (ไม่ใช่ `TTM(?:\s+FY\d{4})+` แบบเดิม) เพื่อทนป้ายปีงบที่เพี้ยน (เช่น "FYFY2025" จาก payload ผิดปกติ) — เดิม regex
 *  เข้มจนไม่ยอมรับป้ายที่ไม่ตรงแพตเทิร์น FY\d{4} เป๊ะ ๆ ก็จะไม่หักคอลัมน์ TTM ออกทั้งที่หัวตารางมี TTM จริง
 *  ★ ค่านี้ถูกจำกัดที่เพดานพิมพ์ nCol=6 ของ printFinancialTable (TTM+5 ปี) — บริษัทที่มีงบ >5 ปีจริงจะได้ค่าต่ำกว่าจริง
 *  (ทางปิดคือบรรทัด `FY ที่มี EPS(dil) จริง:` ข้างบนซึ่งนับจากแถวเต็ม ไม่ใช่ทางนี้)
 */
function parseFyYears(text) {
  const m = String(text).match(/^[ \t]*EPS\(dil\)[ \t]+(.+)$/m);
  if (!m) return null;
  let tokens = m[1].trim().split(/\s+/);
  const hasTTMHeader = /^[ \t]*TTM\b/m.test(text);
  if (hasTTMHeader) tokens = tokens.slice(1);   // คอลัมน์แรก = TTM เสมอเมื่อหัวตารางมี TTM
  return tokens.filter((t) => /^-?\d+(?:\.\d+)?$/.test(t)).length;
}

/** ถอดค่าจาก stdout ของ prep-stock (บรรทัด [1] Yahoo / [2] StockAnalysis ของ fetch-fundamentals) — SA ก่อน Yahoo */
function parseVendor(text) {
  const y = text.match(/\[1\] Yahoo[^\n]*\n\s*price=(\S+) epsTTM=(\S+) epsFwd=(\S+) PE=(\S+) fwdPE=(\S+) divYield=(\S+) target=(\S+)(?: \(n=(\d+)\))? 52wk=(\S+)–(\S+)/);
  // SA: อ่านทีละ key ตามที่ fetch-fundamentals.js พิมพ์จริง (บรรทัด 443–447) — ทนค่าที่มีสัญลักษณ์สกุล/วงเล็บต่อท้าย
  const sLine = (text.match(/\[2\] StockAnalysis[^\n]*\n\s*(price=[^\n]*)/) || [])[1] || null;
  const sDiv = field(sLine, 'div');
  const sTgt = field(sLine, 'target');
  const [sLo, sHi] = range52(field(sLine, '52wk'));
  // yield: รูปแบบเดิม `div=1.04 (yield=0.35)` · รูปแบบปัจจุบัน `div=$0.92 (0.51%)` (yield ติดมากับสตริง dps)
  const sYield = sDiv ? firstNum((sDiv.match(/\(yield=([^)]*)\)/) || sDiv.match(/\(\s*([\d.]+\s*%)\s*\)/) || [])[1]) : null;
  // จำนวนนักวิเคราะห์ = วงเล็บที่เป็น "จำนวนเต็มล้วน" เท่านั้น — `(+28.52%)` คือส่วนต่างเป้า และ `(Buy)` คือเรตติ้ง
  // (ตอนนี้ SA ส่ง i.analysts เป็นเรตติ้ง ⇒ ค่านี้มัก null แล้วถอยไปใช้ n= ของ Yahoo ซึ่งเป็นจำนวนจริง)
  const sAnalysts = sTgt ? firstNum((sTgt.match(/\((\d+)\)/) || [])[1]) : null;
  const s = sLine ? {
    epsTTM: firstNum(field(sLine, 'epsTTM')), target: firstNum(sTgt), analysts: sAnalysts,
    lo52: sLo, hi52: sHi, divYieldPct: sYield,
  } : null;
  const pick = (a, b) => (a != null ? a : b);
  // 52wk: SA สูงกว่า Yahoo >10% = SA ยังถือราคาก่อนแยกกิจการ/แตกหุ้น (REZI 42.95 vs 29.89) → ใช้ Yahoo (แหล่งเดียวกับ cron)
  const range52w = (sa, yh) => (sa != null && yh > 0 && sa > yh * 1.1 ? yh : pick(sa, yh));
  return {
    epsTTM: pick(s && s.epsTTM, y && num(y[2])),
    target: pick(s && s.target, y && num(y[7])),
    analysts: pick(s && s.analysts, y && num(y[8])),
    lo52: range52w(s && s.lo52, y && num(y[9])),
    hi52: range52w(s && s.hi52, y && num(y[10])),
    divYieldPct: pick(s && s.divYieldPct, y && num(y[6])),
    priceStop: /🛑/.test(text),
    priceWarn: /⚠ ราคา 2 แหล่งต่าง/.test(text),
    fyYears: pick(parseFyYearsLine(text), parseFyYears(text)),
    // ★ ข้อ 1 (plan gap — Task 21 Step 2): กับดักเชิงกลของ fetch-fundamentals (entity mismatch/SA market cap/
    //   [2c] forecast ที่ ⇒ ไม่ตรงงวด) ต้องถูกเก็บมาลง prompt เอง — เดิมพิมพ์อยู่ใน FUNDAMENTALS ก็จริง แต่จมอยู่
    //   กลางบล็อกยาวที่ worker มักข้าม ⇒ ยกขึ้นเป็นหัวข้อแยกใน extraBlock (บันทึกจาก runbook)
    traps: text.split('\n').filter((l) => /^\s*⚠ (entity mismatch|SA market cap)|^\[2c\].*⚠/.test(l)).map((l) => l.trim()),
  };
}

/** snapshot vendor ที่พิมพ์ในใบ vs vendor ตอนนี้ — คืนรายการที่ต่างเกินเกณฑ์ (ให้ worker อัปเดตพร้อมกัน)
 *  ★ ระยะ 2 ส่วน B: บนใบ v2 ตัวเลข (เป้า/ปันผล/P-BV) ไม่ได้อยู่ใน HTML แล้ว (อยู่ใน report-data.values) —
 *  RANGE52_RE (f41) ยังอ่านจาก HTML เหมือนเดิมทั้งสองสคีมา (ยัง literal ในใบ) ส่วนอีกสามจุดแยกเส้นทางด้วย
 *  RV.isV2() แล้วอ่าน values ตรง ๆ แทน DV.targetCells/yieldPlan/pbvPlan — ข้อความฟ้องขึ้นต้นด้วย "values.<key>"
 *  เสมอให้ worker รู้ว่าต้องแก้ด้วย `apply-edits --set` ไม่ใช่แก้ HTML */
function snapshotDiff(html, ctx, v) {
  const out = [];
  // ตัวคั่นในคลังมีหลายแบบ (วัด 908 ใบ 12 ก.ย. 69): en dash 719 · `/` 70 · `&ndash;`/วงเล็บครอบ 7 · ไม่มีป้าย "กรอบ" 112
  // (112 ใบนั้นใช้ถ้อยคำการ์ด "ช่วง 52 สัปดาห์" → ตกไปบรรทัด "อ่านไม่ได้" ให้คนเทียบเอง)
  const m52 = html.match(RM.RANGE52_RE);
  if (!m52) out.push('อ่านกรอบ 52 สัปดาห์ในใบไม่ได้ — เทียบกับ FUNDAMENTALS เอง');
  else if (v.lo52 != null && v.hi52 != null) {
    const lo = num(m52[1]), hi = num(m52[2]);
    if (pctDiff(lo, v.lo52) > 3 || pctDiff(hi, v.hi52) > 3) out.push(`กรอบ 52 สัปดาห์ ใบ ${lo}–${hi} · vendor ${v.lo52}–${v.hi52}`);
  }

  const rdState = RM.readReportData(html);
  const rd = (rdState.present && rdState.ok) ? rdState.data : null;
  if (RV.isV2(rd)) {
    const vals = rd.values || {};
    const px = vals.px;
    if (v.target != null && vals.analystTgt != null && pctDiff(vals.analystTgt, v.target) > 2)
      out.push(`values.analystTgt ${vals.analystTgt} → ${v.target}${v.analysts != null ? ` (n=${v.analysts})` : ''}`);
    // ★ shownYield/P-BV ข้างล่างนี้เป็น**สำเนาโดยตั้งใจ**ของสูตรใน RV.derive() (tools/report-values.js:
    //   `.yield = v.dps/px*100` · `.pbv = px/v.bvps`) — เจ้าของนิยามจริงคือ `RV.derive()` เสมอ ห้ามแก้สูตรที่นี่
    //   แยกกัน (test/queue-test.js pin ทั้งสองตัวไว้ด้วยกันแล้ว: input เดียวกันต้องได้ output เท่ากัน)
    //   เหตุที่ไม่เรียก `RV.derive(rd, sm)` ตรง ๆ แทนการคูณ/หารเอง: `derive()` คำนวณจาก `rd.values` **ทั้งก้อน**
    //   (scenarios/scnBasis/chart.data/stock-meta.currency ฯลฯ) และพึ่งให้ผ่าน `RV.validateValues()` มาก่อนเสมอ
    //   (ดูคอมเมนต์ที่ renderValues()) — แต่ `snapshotDiff` ต้องรายงาน diff ของ "ปันผล/P-BV" ได้แม้ใบมีปัญหา
    //   ที่จุดอื่นที่ไม่เกี่ยวกับสองค่านี้เลย (เช่น scnBasis ผิด/priceDate เพี้ยน) — gate ทั้งใบไปแล้วด้วย validateValues
    //   ในนี้จะทำให้ diagnostic ของปันผล/P-BV ล่มไปด้วยทั้งที่ไม่เกี่ยวกัน ⇒ คงสูตรแคบ ๆ ที่ต้องการแค่ px/dps/bvps ไว้ที่นี่
    if (px > 0 && vals.dps != null && v.divYieldPct != null) {
      const shownYield = vals.dps / px * 100;
      if (Math.abs(shownYield - v.divYieldPct) > 0.3) out.push(`values.dps ${vals.dps} → ปันผล % ใบ ${shownYield.toFixed(2)} · vendor ${v.divYieldPct}`);
    }
    // vendor ไม่ส่ง BVPS/P-BV มาในบล็อกเลย (เหมือน v1) — พิมพ์ให้คนตรวจเองเสมอเมื่อใบมีค่านี้ ไม่ใช่ diff จริง
    if (px > 0 && vals.bvps != null) out.push(`values.bvps ${vals.bvps} → P/BV ${(px / vals.bvps).toFixed(2)}x — ตรวจกับ BVPS/ราคาใน FUNDAMENTALS เอง (vendor ไม่ส่งค่านี้ในบล็อก)`);
  } else {
    for (const t of DV.targetCells(html))
      if (v.target != null && pctDiff(t.target, v.target) > 2) out.push(`เป้านักวิเคราะห์ (${t.label}) ใบ ${t.target} · vendor ${v.target}${v.analysts != null ? ` (n=${v.analysts})` : ''}`);
    const px = ctx && ctx.px;
    const yp = px > 0 ? DV.yieldPlan(html, px) : null;
    if (yp && yp.cards.length && v.divYieldPct != null && Math.abs(yp.cards[0].shown - v.divYieldPct) > 0.3) out.push(`ปันผล % ใบ ${yp.cards[0].shown} · vendor ${v.divYieldPct}`);
    // ★ pbvPlan คืน [{label, items:[{shown,…}]}] — ค่าที่โชว์อยู่ใน items ไม่ใช่บนตัวการ์ด
    //   (yieldPlan().cards[] ต่างหากที่มี .shown ตรง ๆ) ⇒ อ่าน pb[0].shown ได้ `undefined` แล้วพิมพ์ "P/BV ใบ undefinedx" ลง prompt
    const pb = px > 0 ? DV.pbvPlan(html, px) : [];
    const pbShown = pb.length && pb[0].items && pb[0].items.length ? pb[0].items[0].shown : null;
    if (pbShown != null) out.push(`P/BV ใบ ${pbShown}x — ตรวจกับ BVPS/ราคาใน FUNDAMENTALS เอง (vendor ไม่ส่งค่านี้ในบล็อก)`);
  }
  return out;
}

/** ปฏิเสธ prep <SYM> บนแถว PREPATCH (C2 · carried จาก Task 13 review) — flip ในย่าน (ข้อ D) ไม่ส่ง LLM เลย
 *  `ship --prepatch` จบงานให้แล้ว ⇒ เช็คก่อนยิง network ใด ๆ (ส่วนบริสุทธิ์ — รับ rec ที่โหลดมาแล้วตรง ๆ ไม่แตะ state/fs เอง) */
function checkNotPrepatch(sym, rec) {
  if (rec && rec.bucket === 'PREPATCH') throw new Error(`${sym} เป็น PREPATCH — ไม่ต้องส่ง LLM · ใช้ ship --prepatch`);
}

/** หุ้นยากตามเกณฑ์ CLAUDE.md §3.2 ที่ตัดสินจากข้อมูลที่มี — IPO/spinoff/cyclical ยังต้องคนดู */
function hardStock(rec, ctx, v) {
  const why = [];
  if (rec && rec.bucket === 'FULL') why.push(`${rec.reason || 'split/chart'}`);
  if (ctx && ctx.baseEPS != null && ctx.baseEPS <= 0) why.push('pre-profit (EPS ฐาน ≤ 0)');
  if (v && v.epsTTM != null && v.epsTTM <= 0) why.push('pre-profit (vendor EPS TTM ≤ 0)');   // BUG-001: baseEPS ของใบเก่าอาจยังบวกทั้งที่ตอนนี้ขาดทุน
  if (v && v.priceWarn) why.push('ราคา cross-source ต่าง 2–5%');
  return { hard: why.length > 0, why: why.join(' · ') };
}

function assemblePrompt(template, vals, extra) {
  // ส่วนเหนือ --- เป็นคำอธิบายให้ controller (พิมพ์ token ใน backtick) — ไม่ใช่ prompt ของ worker
  // ⇒ ต้องตัดทิ้ง**ก่อน**แทน ไม่งั้น split().join() เอาบล็อก FUNDAMENTALS/MEDIANS ไปแปะในย่อหน้านั้นด้วย
  //   = prompt ทุกใบแบกบล็อกใหญ่ที่สุดสองรอบ + คำสั่งที่พูดกับ controller (ต้นทุน = turn × cache-read)
  const lines = String(template).split('\n');
  const sep = lines.findIndex((l) => l.trim() === '---');
  if (sep < 0) throw new Error('template ไม่มีเส้นคั่น --- แยกส่วน controller/worker');
  const body = lines.slice(sep + 1).join('\n').replace(/^\n+/, '');
  const found = new Set((body.match(/\{\{([A-Z_]+)\}\}/g) || []).map((t) => t.slice(2, -2)));
  for (const k of found) if (!TOKENS.includes(k) && !VERBATIM.has(k)) throw new Error(`template มี token ที่ runbook ไม่รู้จัก: {{${k}}} — เพิ่มใน TOKENS หรือ VERBATIM ของ tools/queue/prep.js`);
  // token ที่หายไปจากส่วน worker = ค่าที่เตรียมไว้ถูกทิ้งเงียบ ๆ (เช่นย้าย {{MEDIANS}} ขึ้นไปอยู่เหนือ ---)
  for (const k of TOKENS) if (!found.has(k)) throw new Error(`template ไม่มี {{${k}}} ในส่วน worker (ใต้ ---)`);
  let out = body;
  for (const k of TOKENS) {
    if (vals[k] == null) throw new Error(`ขาดค่า {{${k}}}`);
    out = out.split(`{{${k}}}`).join(String(vals[k]));
  }
  return `${out}\n\n${extra}\n`;
}

/** แถวที่ ship ไปแล้ว = ผลตัดสินของรอบก่อน ห้ามใช้กับรอบนี้ (FULL ค้าง = เสีย Token ฟรี · LIGHT ค้าง = ข้ามงบใหม่) (บริสุทธิ์) */
const liveRow = (rec) => { if (!rec || !(rec.shippedAt || rec.prepatchShippedAt)) return rec || {}; const { bucket, ...rest } = rec; return rest; };

/** เลือกโหมดตามกฎ LIGHT/FULL (ส่วนบริสุทธิ์) — BUG-026: เดิม UPDATE เสมอถ้าไม่อยู่ในคิว ⇒ LIGHT เลือกนอกคิวไม่ได้
 *  ลำดับ: ไม่มีไฟล์ = NEW · แถวคิวที่ triage ตัดสินแล้ว (bucket LIGHT/FULL) ใช้ตามนั้น · นอกคิว (ไม่มี bucket) = ตัดสินจาก stmt
 *  (`{after}` จาก EC.statementAfter): false = LIGHT · true/null = UPDATE เต็ม (ไม่รู้ = FULL)
 *  legacy = พฤติกรรมเดิมทุกไบต์ (LIGHT เฉพาะ bucket LIGHT) */
function decideMode({ exists, rec, lightRule, stmt }) {
  if (!exists) return { mode: 'NEW', why: 'ไม่มีไฟล์' };
  const b = rec && rec.bucket;
  if (b === 'LIGHT') return { mode: 'UPDATE-LIGHT', why: 'triage: LIGHT' };
  if (lightRule === 'legacy') return { mode: 'UPDATE', why: 'legacy' };
  if (b === 'FULL') return { mode: 'UPDATE', why: 'triage: FULL' };
  if (stmt && stmt.after === false) return { mode: 'UPDATE-LIGHT', why: `ไม่มีงบใหม่หลัง footer — ${stmt.detail || stmt.source}` };
  return { mode: 'UPDATE', why: stmt && stmt.after === true ? `มีงบใหม่หลัง footer — ${stmt.detail}` : `ไม่รู้วันงบล่าสุด ⇒ FULL${stmt && stmt.detail ? ' — ' + stmt.detail : ''}` };
}

function lastSessionISO(th, now = new Date()) {
  return require('../price-sessions.js').latestClosed(th ? 'TH' : 'US', now.getTime());
}

function extraBlock(i) {
  const L = ['=== บันทึกจาก runbook (controller) — อ่านก่อนเริ่ม ==='];
  // BUG-008: ถ้ารู้ priceDate จริง (priceFresh true/false) ใช้ค่านั้นตัดสิน — ไม่เชื่อ state.prePatched อย่างเดียว (cron ประทับราคาสดให้ใบที่ไม่ได้ผ่าน preflight ได้)
  const fresh = i.priceFresh === true || (i.priceFresh == null && !!i.prePatched);
  const stamp = i.priceFresh != null ? `priceDate ${i.priceDate} ${i.priceFresh ? '=' : i.priceDate > i.lastSession ? '>' : '<'} session ล่าสุด ${i.lastSession}` : `patch แล้ว ${i.prePatched}`;
  // ใบ NEW (Plan 2c-i): ไม่มีไฟล์ให้ update-prices แตะ และบนใบ v3 update-prices exit ≠0 ⇒ ไม่พิมพ์ประโยคราคา/hint update-prices เลย
  if (i.mode === 'NEW') L.push(`- โหมด **${i.mode}**${i.modeWhy ? ` (${i.modeWhy})` : ''}`);
  else L.push(`- โหมด **${i.mode}**${i.modeWhy ? ` (${i.modeWhy})` : ''} · ${fresh
    ? `ราคาในไฟล์สดแล้ว (${stamp}; ${i.oldPrice ?? '?'} → ${i.price ?? '?'}) ⇒ **ห้ามรัน update-prices ซ้ำ**${i.v3 ? '' : ' ยกเว้น SKILL 5B ข้อ 3 (แก้ fairValue — ปลอดภัยแล้วเพราะ lock)'}`
    : i.v3
      // Plan 4a fix1: ใบ v3 — update-prices --write บนใบ v3 เขียน reports/<SYM>.json ตรง (นอก report.js) ⇒ เป็นงานของ controller ก่อน spawn ไม่ใช่ของ worker
      // Plan 4b final review M-4: ปกติ preflight pre-patch แถว v3 ให้แล้ว (--strict-gate) ⇒ บรรทัดนี้ = ทางสำรอง · คำสั่งมือมี --strict-gate (gate ตก = ไม่เขียน)
      ? `ราคาในไฟล์ยังไม่สด${i.priceFresh === false ? ` (${stamp})` : ' (ยังไม่ได้ pre-patch)'} — ใบ v3: ปกติ preflight pre-patch ให้แล้ว · ทางสำรอง: controller รัน \`node tools/update-prices.js --write --force --strict-gate --closed ${i.sym}\` ก่อน spawn${i.marketOpen ? ' (ตลาดเปิดอยู่ — ใช้ราคาปิดรอบล่าสุดและวิเคราะห์ได้ทันที)' : ''} · **worker ห้ามรัน** (market.* เป็นของ cron/controller — ทำงานต่อได้ ราคาใน prose เป็น token)`
      : `ราคาในไฟล์ยังไม่สด${i.priceFresh === false ? ` (${stamp})` : ' (ยังไม่ได้ pre-patch)'} — โหมด UPDATE รัน \`node tools/update-prices.js --write --force --closed ${i.sym}\` ตาม SKILL STEP 1 ได้ · ตลาด${i.marketOpen ? 'เปิดอยู่ — ใช้ราคาปิดรอบล่าสุด' : 'ปิดแล้ว รันได้'}`}`);
  if (i.lightRule === 'legacy') {
    if (i.epsScreen != null) L.push(`- EPS ในใบ ${i.baseEPS} vs vendor ${i.epsTTM} = ต่าง ${i.epsScreen.toFixed(1)}% → ${i.epsScreen <= EPS_SCREEN_PCT
      ? 'FV เดิมยืนได้ (UPDATE-LIGHT ตาม 5C ข้อ 2)'
      : i.escalated
        ? '**ยกระดับจาก UPDATE-LIGHT เป็น UPDATE เต็ม** (5C ข้อ 2) — โหมดในหัว prompt เปลี่ยนแล้ว · ตรวจ dil/basic/งวดตาม STEP 2 ก่อน'
        : '**ยกระดับเป็น UPDATE เต็ม** (5C ข้อ 2) — ตรวจ dil/basic/งวดตาม STEP 2 ก่อน'}`);
    else L.push('- EPS screen: เทียบไม่ได้ (อ่าน EPS ฐานในใบหรือ vendor ไม่ได้) — ตรวจเองตาม STEP 2');
  } else {
    // กฎใหม่: EPS screen ลดเป็นคำเตือน — แสดงสองฐานให้เห็นว่าต่างกันเพราะฐานหรือเพราะงวด (ไม่เปลี่ยนโหมด)
    const both = `ใบ "EPS ฐาน" ${i.baseEPS ?? '?'} (ฐานที่ FV ของใบใช้ — อาจ adj./normalized) vs vendor ${i.epsTTM ?? '?'} (GAAP TTM diluted)`;
    L.push(i.epsScreen == null
      ? `- ⚠ EPS (คำเตือน — ไม่เปลี่ยนโหมด): เทียบไม่ได้ — ${both}`
      : `- ${i.epsScreen > EPS_SCREEN_PCT ? '⚠ ' : ''}EPS (คำเตือน — ไม่เปลี่ยนโหมด): ${both} = ต่าง ${i.epsScreen.toFixed(1)}%${i.epsScreen > EPS_SCREEN_PCT ? ' → ตรวจว่าต่างเพราะฐานคนละแบบ (adj vs GAAP) หรือเพราะงบใหม่/split จริง · ถ้าเจองบใหม่/split ที่กฎ prep มองไม่เห็น ยกเป็น UPDATE เต็มตาม STEP 5C ข้อ 2' : ' (ตรงกัน)'}`);
  }
  // final review N-1: ใบ v3 ทำตาม STEP 5U ไม่ใช่ 5C — ต่อท้ายบรรทัด EPS screen ที่อ้าง 5C ข้อ 2 (ใบ v2 ไม่เปลี่ยนแม้แต่ byte)
  if (i.v3 && /5C ข้อ 2/.test(L[L.length - 1])) L[L.length - 1] += ' (ใบ v3: STEP 5U)';
  if (i.fyYears != null) L.push(`- FY ที่มี EPS จริง: ${i.fyYears} ปี — ป้าย "P/E เฉลี่ย ~M ปี" ห้ามเกิน ${i.fyYears}`);
  // ข้อ 1 (plan gap — Task 21 Step 2): กับดักเชิงกลจาก fetch-fundamentals ต้องขึ้นเป็นหัวข้อแยก ไม่จมอยู่กลางบล็อก FUNDAMENTALS
  if (i.traps && i.traps.length) L.push(`- **กับดักที่ prep พบ (ต้องจัดการก่อนเขียนเลข)**:\n${i.traps.map((t) => '    · ' + t).join('\n')}`);
  L.push(i.snap.length
    ? `- snapshot vendor ที่ค้างในใบ (อัปเดตพร้อมกัน — คลาสที่ 4 ของ price-derived-staleness):\n${i.snap.map((s) => '    · ' + s).join('\n')}`
    : '- snapshot vendor (เป้า/52wk/ปันผล) ตรงกับใบแล้ว');
  if (i.medWarn.length) L.push(`- มัธยฐานตัวคูณ: ${i.medWarn.join(' · ')}`);
  if (i.hard) L.push(`- **หุ้นยาก** (${i.hardWhy}) → controller วางแนวทางตรงนี้ก่อน spawn:\n    <ยังไม่ได้วาง — ถ้าเห็นบรรทัดนี้ใน prompt แปลว่า controller ข้ามขั้น>`);
  L.push(i.mode === 'NEW'
    ? '- ห้าม push · ห้ามเขียน tags.json · pick-brand มี lock แล้ว รันตาม SKILL ได้เมื่อจำเป็น · update-prices ไม่ใช้กับใบ v3 ใบใหม่ (ราคาใบ v3 = cron หลัง publish — worker ไม่รัน)'
    : i.v3
      ? '- ห้าม push · ห้ามเขียน tags.json · ไม่รัน update-prices/pick-brand (ราคาและสีเป็นของ cron/seeds.json แล้ว)'
      : '- ห้าม push · ห้ามเขียน tags.json · pick-brand/update-prices มี lock แล้ว รันตาม SKILL ได้เมื่อจำเป็น');
  // sidecar ประกอบได้ (sidecarOk) = ทาง v3 เปิด → ชี้ STEP 5V · ประกอบไม่ได้ = ไม่พิมพ์เพิ่ม (init จะปฏิเสธ · ⚠ บรรทัดเดียวใน stdout ของ prep มีอยู่แล้ว)
  if (i.mode === 'NEW' && i.sidecarOk) L.push(`★ ใบ NEW เขียนเป็น v3 — ทำตาม SKILL STEP 5V: node tools/report.js init ${i.sym} → เติม .work/${i.sym}.json → pick-brand → save (sidecar: .queue/prep/${i.sym}.json) · ห้ามเขียน reports/ ด้วย Write/Edit/Bash · save ✓ = gate ของ worker (ไม่ต้องรัน npm test)`);
  // Plan 4a: ใบ v3 เดิม → worker เขียนผ่าน report.js เท่านั้น (SKILL STEP 5U) · LIGHT = save --light (ราคาเป็นของ cron แล้ว — E27/W09 อยู่บน priceDate)
  if (i.v3 && i.mode !== 'NEW') L.push(i.mode === 'UPDATE-LIGHT'
    ? `★ ใบ v3 UPDATE-LIGHT — ทำตาม SKILL STEP 5U: node tools/report.js export ${i.sym} → แก้ .work/${i.sym}.json เฉพาะ allowlist ของ save --light (meta.analysisDate · meta.aiModel · meta.sources · meta.priceNote · analyst.* · fundamentals.dps · ทุกช่อง prose/text — save ปฏิเสธพร้อม path ถ้าเกิน) → node tools/report.js save ${i.sym} --light · cron เป็นเจ้าของราคา (market.*) — ห้ามแก้ · ห้าม apply-edits/Write ลง reports/`
    : `★ ใบ v3 UPDATE — ทำตาม SKILL STEP 5U: node tools/report.js export ${i.sym} → แก้ .work/${i.sym}.json → node tools/report.js save ${i.sym} (save พิมพ์ทุก error รอบเดียว) · cron เป็นเจ้าของราคา (market.*) — ห้ามแก้ · ห้าม apply-edits/Write ลง reports/`);
  return L.join('\n');
}

async function medianBlock(spec, th) {
  const MM = require('../median-multiples.js');
  const warn = [];
  let text, r = null;
  try {
    r = await MM.oneSymbol(spec, th);
    text = MM.report(r);
    if (r.unknownCur) warn.push(r.curErr); else if (r.curErr) warn.push('ผสมสกุลเงิน — รัน prep ใหม่ด้วย --median-spec SYM:<ticker กระดานท้องถิ่น> (เคส CP/UMC 9 ก.ย. 69)');
    if (r.median != null && (r.median > 60 || r.median < 3)) warn.push(`มัธยฐาน ${r.median.toFixed(1)}x นอกย่าน 3–60x — อ่านรายปีก่อนวาง (เคส 2,074x 10 ก.ย. 69)`);
    if (r.dropped.length) warn.push(`ตัดปีผิดปกติ ${r.dropped.length} จุด: ${r.dropped.map((d) => `${d.key} ${d.outlier}`).join(' · ')}`);
  } catch (e) {
    text = `=== ตัวคูณมัธยฐานย้อนหลัง: ${spec} ===\n  ✗ ดึงไม่สำเร็จ: ${e.message}\n  ⇒ **ห้ามเดาตัวคูณจากค่าปัจจุบัน** — ใช้ peer ที่วัดจริง หรือตระกูลอื่นเป็นขาแทน`;
    warn.push('ดึงมัธยฐานไม่ได้ — worker ต้องใช้ตระกูลอื่น/peer ที่วัดจริง');
  }
  return { text, warn, r };
}

/** แหล่งของใบเดิมสำหรับ prep (อ่านอย่างเดียว · Plan 4a) — รูปเดียวกันทั้ง v2/v3 เพื่อให้ prep() ที่เหลือไม่รู้ชนิดใบ
 *  v2: html ดิบ (`snapshotDiff`/`buildCtx` regex เดิม) · v3: หน้าที่ build render (`RS.renderedHtml` — `buildCtx` อ่านได้เหมือน postcheck)
 *  + doc สำหรับ `snapshotDiffV3` · ราคา/สกุลจาก `RS.metaLite` (v2 = stock-meta · v3 = market.px/currency) · ไม่มีใบ = th จาก --th
 *  .json เสีย/symbol ไม่ตรง = `RS.load` throw พร้อมชื่อไฟล์ — ปล่อยขึ้นไป (prep ล้มพร้อมข้อความ ไม่เดา) */
function reportSource(sym, dir, thFlag) {
  const d = dir || REPORTS;
  const kind = RS.kindOf(sym, d);
  if (!kind) return { kind: null, html: '', price: null, currency: null, th: !!thFlag, lite: null, doc: null };
  const lite = RS.metaLite(sym, d);
  const price = lite && Number.isFinite(lite.px) ? lite.px : null, currency = lite ? lite.currency : null;
  if (kind === 'v2') return { kind, html: fs.readFileSync(path.join(d, sym + '.html'), 'utf8'), price, currency, th: currency === 'THB', lite, doc: null };
  return { kind, html: RS.renderedHtml(sym, d), price, currency, th: currency === 'THB', lite, doc: RS.load(sym, d).doc };
}

/** snapshot vendor ค้างในใบ v3 (ส่วนบริสุทธิ์ · คู่แฝดของ snapshotDiff แต่อ่าน doc ตรง ไม่ regex HTML) — เกณฑ์เดียวกับ v2:
 *  เป้า analyst ต่าง >2% · กรอบ 52 สัปดาห์ต่าง >3% (ขาใดขาหนึ่ง) · ปันผล % (dps/px) ต่าง >0.3pp · ช่องที่ใบไม่มี = ไม่พิมพ์ (Review Focus 2) */
function snapshotDiffV3(doc, v) {
  const out = [];
  const a = doc && doc.analyst, mk = (doc && doc.market) || {}, f = (doc && doc.fundamentals) || {};
  if (a && Number.isFinite(a.target) && v.target != null && pctDiff(a.target, v.target) > 2)
    out.push(`analyst.target ${a.target} → ${v.target}${v.analysts != null ? ` (n=${v.analysts})` : ''}`);
  const r52 = mk.range52w;
  if (r52 && Number.isFinite(r52.lo) && Number.isFinite(r52.hi) && v.lo52 != null && v.hi52 != null && (pctDiff(r52.lo, v.lo52) > 3 || pctDiff(r52.hi, v.hi52) > 3))
    out.push(`กรอบ 52 สัปดาห์ ใบ ${r52.lo}–${r52.hi} · vendor ${v.lo52}–${v.hi52} (market.range52w — cron เขียนทุกคืน ถ้ายังต่างแปลว่า Yahoo ไม่ให้ 52wk)`);
  if (Number.isFinite(mk.px) && mk.px > 0 && Number.isFinite(f.dps) && v.divYieldPct != null) {
    const shownYield = f.dps / mk.px * 100;
    if (Math.abs(shownYield - v.divYieldPct) > 0.3) out.push(`fundamentals.dps ${f.dps} → ปันผล % ใบ ${shownYield.toFixed(2)} · vendor ${v.divYieldPct}`);
  }
  return out;
}

/** node <script> … --json → object (I/O ของ sidecar — ล้ม/JSON เสีย = throw พร้อมท้าย stderr) · runner = ฉีดได้ในเทส */
function runJson(script, args, runner) {
  const r = (runner || run)('node', [script, ...args]);
  if (r.code !== 0) throw new Error(`${script} ${args.join(' ')} ล้ม (exit ${r.code}): ${(r.err || r.out).trim().slice(-400)}`);
  try { return JSON.parse(r.out); } catch (e) { throw new Error(`${script} --json คืน JSON เสีย: ${e.message}`); }
}

async function prep(sym, opts) {
  const o = opts || {};
  const R = o.run || run;   // ฉีดได้ในเทส (offline) — ค่าจริง = sh.run
  const src = reportSource(sym, o.reportsDir || REPORTS, !!o.th);   // Plan 4a: ใบ v2 และ v3 เข้า prep ได้ทั้งคู่ · .json เสีย = throw ตรงนี้ก่อน network
  //   o.reportsDir = เทสเท่านั้น (Review Focus 3) — ส่งเข้า reportSource อย่างเดียว (อ่านอย่างเดียว) ไม่เปลี่ยนที่ใดที่ prep เขียน
  const exists = src.kind !== null;
  const html = src.html;
  const th = src.th;
  const rec = liveRow(S.load().stocks[sym]);
  checkNotPrepatch(sym, rec);   // C2: PREPATCH ไม่ส่ง LLM — ปฏิเสธก่อนยิง network ใด ๆ ข้างล่าง
  const lightRule = parseLightRule(o.lightRule, process.env);
  // BUG-026: นอกคิว (ไม่มี bucket LIGHT/FULL) ตัดสินจากกฎ "มีงบใหม่หลัง footer ไหม" — ทางเดิม UPDATE เสมอ
  let stmt = null;
  if (exists && !o.mode && lightRule === 'new' && rec.bucket !== 'LIGHT' && rec.bucket !== 'FULL') {
    const P = require('./preflight.js');
    const EC = require('../earnings-calendar.js');
    const read = () => (src.kind === 'v3' ? src.lite : html);
    const sec = o.sec !== undefined ? o.sec : (() => { const cache = new Map(); return (x) => EC.secLookup(x, { cache }); })();
    stmt = (o.statementAfterOf || P.statementAfterOfWith(EC.load(), read, { sec, isThai: () => !!th }))(sym);
  }
  const dm = o.mode ? { mode: o.mode, why: '--mode' } : decideMode({ exists, rec, lightRule, stmt });
  let mode = dm.mode;
  let escalated = false;
  // ใบ NEW: ลบ sidecar เก่าก่อนสร้างใหม่ — สำเร็จ/ล้มก็ไม่เหลือไฟล์ค้างให้ init หยิบผิด
  // symbol ผิดรูปสำหรับชื่อไฟล์ sidecar (assertSym) = ข้าม sidecar ทั้งใบ แต่ prep v2 เดินต่อ (re-ruling: ห้ามล้มก่อน .md)
  let sc = null, sidecar = null, scErr = null;
  if (mode === 'NEW') { try { SC.removeSidecar(S.PREP_DIR, sym); } catch (e) { scErr = String(e && e.message || e).split('\n')[0].trim(); } }

  // 1. prep-stock ครั้งเดียว (มัน spawn fetch-fundamentals + fetch-facts ให้แล้ว — ห้ามดึงซ้ำ)
  const ps = R('node', ['tools/prep-stock.js', sym, ...(th ? ['--th'] : []), ...(mode !== 'NEW' ? ['--update'] : []), ...(o.brand ? ['--brand', o.brand] : [])]);
  process.stdout.write(ps.out + '\n');
  if (ps.code === 2) throw new Error(`prep-stock exit 2 — ราคาขัดแหล่ง >5% หรือ bad-chart: **หยุด ห้าม spawn** คงใบเดิมแล้วหาแหล่งที่สามผ่าน Bot Search (CLAUDE.md §2)`);
  if (ps.code !== 0) throw new Error('prep-stock ล้ม: ' + (ps.err || ps.out).slice(-800));
  const vend = parseVendor(ps.out);

  // 2. มัธยฐานตัวคูณ (structured) + sanity
  const med = await (o.medianBlock || medianBlock)(o.medianSpec || sym, th);

  // 2b. ใบใหม่ = sidecar .queue/prep/<SYM>.json (spec §6.4) — อินพุตเดียวของ node tools/report.js init
  //     ยิง fetch-facts/fetch-fundamentals ซ้ำแบบ --json (NEW เท่านั้น — ruling R2) · ใบเดิม (v2/v3) ไม่เขียน sidecar — v3 UPDATE อ่าน market จาก .json เดิม (Plan 4a · #64)
  //     ประกอบตรงนี้ · เขียนไฟล์หลัง .md — assemblePrompt ล้ม = ไม่มี .json กำพร้า
  //     ★ ประกอบไม่ได้ ≠ prep ล้ม (final review re-ruling): NEW ถึง Plan 2c เป็น NEW ของ v2 ที่ไม่รัน init ⇒ เขียน .md ต่อ
  //       + ⚠ บรรทัดเดียว · buildSidecar ยัง throw ตามเดิม — fail-closed อยู่ที่ init (ไม่มี sidecar = ปฏิเสธ)
  if (mode === 'NEW' && !scErr) {
    const thArg = th ? ['--th'] : [];
    try {
      sc = SC.buildSidecar({ symbol: sym, th, today: todayBangkok(), vend, medians: SC.mediansOf(med.r), deltas: PS.parseDeltas(ps.out),
        facts: runJson('tools/fetch-facts.js', [sym, ...thArg, '--json'], R), fund: runJson('tools/fetch-fundamentals.js', [sym, ...thArg, '--json'], R) });
    } catch (e) {
      scErr = String(e && e.message || e).split('\n')[0].trim();
      try { SC.removeSidecar(S.PREP_DIR, sym); } catch (_) { /* best-effort — ห้ามหลุดออกจาก catch */ }
    }
  }

  // 3. EPS screen + 4. snapshot diff (เฉพาะใบเดิม)
  let ctx = null, epsScreen = null, snap = [];
  if (exists) {
    const { buildCtx } = require('../../test/check-reports.js');
    const { expandReport } = require('../../build.js');
    ctx = buildCtx(src.kind === 'v3' ? html : expandReport(html), sym + '.html');   // RS.renderedHtml expand แล้ว — ห้าม expand ซ้ำ
    epsScreen = pctDiff(ctx.baseEPS, vend.epsTTM);
    snap = src.kind === 'v3' ? snapshotDiffV3(src.doc, vend) : snapshotDiff(html, ctx, vend);
    // EPS ห่างเกินเกณฑ์ = FV เดิมยืนไม่ได้ ⇒ **เปลี่ยนโหมดจริง** ไม่ใช่เขียนเตือนอย่างเดียว
    // (ไม่งั้นหัว prompt บอก UPDATE-LIGHT แต่บล็อกท้ายบอกให้ทำ UPDATE เต็ม = สองสัญญาณขัดกัน
    //  และ state ก็บันทึกโหมดที่ยังไม่ยกระดับ) · prep-stock รันไปแล้วด้วย `--update` ซึ่งเหมือนกัน
    // ทั้งสองโหมด (ต่างกันแค่ NEW/ไม่ NEW) ⇒ ไม่ต้องรันซ้ำ
    if (lightRule === 'legacy' && !o.mode && mode === 'UPDATE-LIGHT' && epsScreen != null && epsScreen > EPS_SCREEN_PCT) { mode = 'UPDATE'; escalated = true; }
  }

  // 5. tags · 6. ยาก/effort
  const tags = tagBlock(sym, mode);
  const hs = hardStock(rec, ctx, vend);
  const priceIso = ctx && ctx.priceAge && ctx.priceAge.iso, lastSession = lastSessionISO(th);
  const priceFresh = priceIso ? priceIso === lastSession : null;
  const effort = hs.hard ? 'high' : 'medium';
  const marketOpen = th ? setSessionOpen() : usSessionOpen();   // ใช้ทั้ง extraBlock (worker) และบรรทัด controller ของใบ v3 (re-review R-1)

  // 7. ประกอบ prompt
  const prompt = assemblePrompt(fs.readFileSync(TEMPLATE, 'utf8'),
    { SYMBOL: sym, MARKET: th ? 'TH' : 'US', MODE: mode, WORKTREE: ROOT, CURRENT_TAGS: tags, MEDIANS: med.text, FUNDAMENTALS: ps.out },
    // ยังไม่ pre-patch = worker ต้องรัน update-prices เอง ⇒ ต้องบอกด้วยว่าตลาดเปิดอยู่ไหม (--force ข้าม guard intraday เอง)
    extraBlock({ sym, mode, modeWhy: dm.why, lightRule, priceFresh, priceDate: priceIso, lastSession, escalated, prePatched: rec.prePatched, marketOpen, oldPrice: rec.oldPrice, price: src.price, v3: src.kind === 'v3', baseEPS: ctx && ctx.baseEPS, epsTTM: vend.epsTTM, epsScreen, snap, medWarn: med.warn, hard: hs.hard, hardWhy: hs.why, fyYears: vend.fyYears, traps: vend.traps, sidecarOk: sc !== null }));
  fs.mkdirSync(S.PREP_DIR, { recursive: true });
  const file = path.join(S.PREP_DIR, sym + '.md');
  fs.writeFileSync(file, prompt);
  if (sc) sidecar = SC.writeSidecar(S.PREP_DIR, sc);
  S.update(sym, { mode, modeWhy: dm.why, lightRule, escalated, effort, prepAt: todayBangkok(), epsScreen, snapDeltas: snap.length, currency: th ? 'THB' : 'USD', fyYears: vend.fyYears });

  console.log(`\n=== prep ${sym} เสร็จ → ${path.relative(ROOT, file)} ===`);
  if (sidecar) console.log(`sidecar → ${path.relative(ROOT, sidecar)} (อินพุตของ node tools/report.js init ${sym})`);
  else if (scErr) console.log(`⚠ sidecar ไม่ได้เขียน (${scErr}) — report.js init จะปฏิเสธจนกว่าจะ prep ใหม่`);
  console.log(`โหมด ${mode} (${dm.why})${escalated ? ' (ยกระดับจาก UPDATE-LIGHT เพราะ EPS screen)' : ''} · effort ${effort}${hs.hard ? ` · หุ้นยาก: ${hs.why}` : ''}`);
  if (epsScreen != null) console.log(`EPS screen: ${epsScreen.toFixed(1)}% ${epsScreen > EPS_SCREEN_PCT ? (lightRule === 'legacy' ? '⇒ UPDATE เต็ม' : '⚠ คำเตือน (กฎใหม่ไม่เปลี่ยนโหมด — ดูสองฐานใน prompt)') : '(ผ่าน)'}`);
  if (snap.length) console.log(`snapshot vendor ค้าง ${snap.length} จุด (อยู่ใน prompt แล้ว)`);
  if (med.warn.length) console.log(`⚠ มัธยฐาน: ${med.warn.join(' · ')}`);
  console.log('\n── ขั้นที่ต้องทำเอง ──');
  let n = 0;
  if (src.kind === 'v3' && priceFresh !== true) console.log(`${++n}. ใบ v3 ราคายังไม่สด: node tools/update-prices.js --write --force --strict-gate --closed ${sym} แล้วรัน prep ใหม่ (controller รันได้ทันที ใช้ราคาปิดรอบล่าสุด)`);
  if (hs.hard) console.log(`${++n}. หุ้นยาก: แทนบรรทัด "<ยังไม่ได้วาง …>" ใน prompt ด้วยแนวทาง valuation`);
  if (mode === 'NEW' && !o.brand) console.log(`${++n}. NEW: เลือกสีแบรนด์จาก tools/brand-colors.md แล้วรัน prep ใหม่ด้วย --brand "#hex" (หรือให้ worker รัน pick-brand เอง — มี lock แล้ว)`);
  console.log(`${++n}. spawn worker 1 ตัว: prompt = ไฟล์ข้างบน · effort ${effort} (Agent tool หรือ analyze-wave stocks=[1 ตัว])`);
  console.log(`${++n}. worker คืนงานแล้ว → npm run queue -- postcheck ${sym}`);
  return { file, mode, effort, hard: hs.hard };
}

module.exports = { liveRow, prep, decideMode, lastSessionISO, parseVendor, snapshotDiff, assemblePrompt, extraBlock, hardStock, checkNotPrepatch, reportSource, snapshotDiffV3, medianBlock, tagBlock, TOKENS, EPS_SCREEN_PCT };
