'use strict';
/**
 * prose.js — ข้อความของรายงาน v3: แทน token · escape (อนุญาตแค่ <b> <i> <br> + **bold**) · กติกา B
 * กติกา B (spec §4): ตัวเลขผูกราคาห้ามพิมพ์เอง — error เมื่อ "ตรงรูปที่ render เป๊ะ" · warn เมื่อใกล้ (tolerance)
 * countMoneyLiterals = W31: นับ literal รูปเงินที่ค้าง (ไม่เทียบราคาวันนี้ — กัน false positive เมื่อราคาขยับ)
 */
const TK = require('./tokens.js');
const K = require('./cards.js');

const TOKEN_RE = /\{\{([A-Za-z0-9.]+)\}\}/g;
// {{lit:…}} (spec §4 ข้อ 4 · open-item #51) — ตัวเลขที่ต้องพิมพ์ตรง (ราคา IPO ในอดีต · ตัวคูณในอดีตที่บังเอิญเท่าปัจจุบัน)
// ห้ามมีวงเล็บปีกกาข้างใน (กันซ้อน token) · ทุกข้อความใน lit ต้องมีเหตุผลใน meta.litReasons (schema) · นับด้วย W30
const LIT_RE = /\{\{lit:([^{}]+)\}\}/g;
const stripSpans = (text) => String(text).replace(LIT_RE, ' ').replace(TOKEN_RE, ' ');
const ALLOWED = /<\/?b>|<\/?i>|<br\s*\/?>/gi;
// entity ที่พิมพ์มาในใบแล้ว (&amp;) ไม่ escape ซ้ำ — ไม่งั้นผู้อ่านเห็น "&amp;" บนหน้า
const esc = (s) => s.replace(/&(?!(?:amp|lt|gt|quot|#\d{1,6});)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function escapeKeepAllowed(s) {
  let out = '', last = 0, m;
  ALLOWED.lastIndex = 0;
  while ((m = ALLOWED.exec(s))) { out += esc(s.slice(last, m.index)) + m[0].toLowerCase().replace(/<br\s*\/?>/, '<br>'); last = m.index + m[0].length; }
  return out + esc(s.slice(last));
}

function renderProse(str, view, opts) {
  const mode = (opts && opts.mode) || 'text';
  const withBold = String(str).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  // escape ก่อน แล้วค่อยแทน token (ค่า token เป็นตัวเลข/ข้อความที่เรา format เอง ไม่มี markup)
  return escapeKeepAllowed(withBold)
    .replace(LIT_RE, (all, inner) => inner)   // inner ถูก escape แล้วในขั้นก่อน · ไม่มี { } จึงไม่ชน TOKEN_RE
    .replace(TOKEN_RE, (all, name) => {
      const f = TK.TOKENS_V3[name];
      if (!f) throw new Error(`token {{${name}}} ไม่รู้จัก (มี: ${Object.keys(TK.TOKENS_V3).join(', ')})`);
      if (mode === 'v2src' && TK.V2_TWIN[name]) { f(view); return `{{rd:${TK.V2_TWIN[name]}}}`; }   // เรียก f ก่อน = token ชี้ค่า null ยัง throw
      return f(view);
    }).replace(/(^|[\s(])[–−-](?=−[$฿])/g, '$1');   // ผู้เขียนพิมพ์ขีดลบไว้หน้า token ที่มีเครื่องหมายลบอยู่แล้ว
}

function sanitizeErrors(str) {
  const stripped = String(str).replace(ALLOWED, '');
  const bad = stripped.match(/<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g) || [];
  const seen = new Set(), out = [];
  for (const tag of bad) {
    const name = (tag.match(/<\/?([a-zA-Z][a-zA-Z0-9]*)/) || [])[1];
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(`แท็กไม่อนุญาต <${name}> — ใช้ได้แค่ <b> <i> <br> หรือ **ตัวหนา**`);
  }
  // review M-2: <b>/<i> ต้องเปิด-ปิดครบและซ้อนถูก — ไม่ปิด = ตัวหนา/เอียงล้นไปทั้งหมวดถัดไป (เบราว์เซอร์สร้าง formatting element ต่อ)
  const stack = [];
  let bad2 = null;
  for (const m of String(str).matchAll(/<(\/?)(b|i)\s*>/gi)) {
    const nm = m[2].toLowerCase();
    if (!m[1]) stack.push(nm);
    else if (stack[stack.length - 1] === nm) stack.pop();
    else { bad2 = `</${nm}>`; break; }
  }
  if (bad2 || stack.length) out.push(`แท็ก <b>/<i> ไม่สมดุล (${bad2 ? `ปิด ${bad2} โดยไม่ได้เปิด/ซ้อนผิด` : `ไม่ได้ปิด <${stack[stack.length - 1]}>`}) — ต้องเปิด-ปิดครบในช่องเดียวกัน`);
  return out;
}

function proseFields(doc) {
  const out = [];
  const add = (path, text) => { if (typeof text === 'string') out.push({ path, text }); };
  const arr = (x) => (Array.isArray(x) ? x : []);
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  for (const [k, v] of Object.entries(obj(doc.prose))) add(`prose.${k}`, v);
  for (const [k, v] of Object.entries(obj(doc.text))) add(`text.${k}`, v);
  add('meta.sub', obj(doc.meta).sub); add('meta.priceNote', obj(doc.meta).priceNote);
  add('meta.sectorLine', obj(doc.meta).sectorLine);   // + Plan 4c-prep Task 3
  add('metrics.hint', obj(doc.metrics).hint);
  for (const [k, v] of Object.entries(obj(obj(doc.metrics).notes))) add(`metrics.notes.${k}`, v);
  arr(obj(doc.metrics).custom).forEach((c, i) => { add(`metrics.custom[${i}].value`, obj(c).value); add(`metrics.custom[${i}].note`, obj(c).note); });
  arr(doc.legs).forEach((l, i) => add(`legs[${i}].note`, obj(l).note));
  arr(obj(doc.v2Display).legDescs).forEach((x, i) => add(`v2Display.legDescs[${i}]`, x));
  add('v2Display.s6Hint', obj(doc.v2Display).s6Hint);
  for (const [k, v] of Object.entries(obj(obj(doc.v2Display).hints))) add(`v2Display.hints.${k}`, v);
  arr(obj(doc.v2Display).textLegs).forEach((t, i) => add(`v2Display.textLegs[${i}].desc`, obj(t).desc));
  arr(obj(doc.v2Display).vcells).forEach((c, i) => add(`v2Display.vcells[${i}].v`, obj(c).v));
  arr(obj(doc.v2Display).legend).forEach((c, i) => add(`v2Display.legend[${i}].text`, obj(c).text));
  // เซลล์ §6 ของผู้เขียน (review I-3): หัวคอลัมน์ + แถว [ป้าย, ค่า] — ให้กติกา B / W31 เห็นตัวเลขที่พกตามตัว (ค่าของแถวคิดสด [.., 'tot'|'py'|'div'] render สด — ไม่นับ)
  arr(obj(doc.v2Display).s6).forEach((c, i) => { add(`v2Display.s6[${i}].head`, obj(c).head);
    arr(obj(c).rows).forEach((r, j) => { if (Array.isArray(r)) { add(`v2Display.s6[${i}].rows[${j}][0]`, r[0]); if (r.length === 2) add(`v2Display.s6[${i}].rows[${j}][1]`, r[1]); } }); });
  add('v2Display.markers.cur', obj(obj(doc.v2Display).markers).cur); add('v2Display.markers.fair', obj(obj(doc.v2Display).markers).fair);
  arr(obj(doc.v2Display).blocks).forEach((b, i) => arr(obj(b).parts).forEach((pt, j) => {
    add(`v2Display.blocks[${i}].parts[${j}].text`, obj(pt).text);
    arr(obj(obj(pt).table).rows).forEach((r, k) => arr(r).forEach((c, l) => add(`v2Display.blocks[${i}].parts[${j}].table.rows[${k}][${l}]`, c)));
  }));   // ใบ migrate — ข้อความ .mdesc ของหน้า v2 ตามตัว (27 ก.ย. 69)
  arr(obj(doc.scenarios).cases).forEach((c, i) => { add(`scenarios.cases[${i}].desc`, obj(c).desc); add(`scenarios.cases[${i}].retNote`, obj(c).retNote); });
  add('scenarios.note', obj(doc.scenarios).note); add('scenarios.hintNote', obj(doc.scenarios).hintNote);   // + Plan 4b Task 6b
  arr(obj(doc.verdict).extraCells).forEach((c, i) => { add(`verdict.extraCells[${i}].k`, obj(c).k); add(`verdict.extraCells[${i}].v`, obj(c).v); });   // + Plan 4c-prep Task 3
  arr(doc.catalysts).forEach((x, i) => add(`catalysts[${i}]`, x));
  arr(doc.risks).forEach((x, i) => add(`risks[${i}]`, x));
  arr(doc.extras).forEach((x, i) => { add(`extras[${i}].title`, obj(x).title); add(`extras[${i}].note`, obj(x).note);
    arr(obj(x).rows).forEach((r, j) => {
      if (Array.isArray(r)) r.forEach((c, k) => add(`extras[${i}].rows[${j}][${k}]`, c));
      else if (obj(r).kind === 'total') arr(obj(r).cells).forEach((c, k) => add(`extras[${i}].rows[${j}].cells[${k}]`, c));
      else if (obj(r).kind === 'note') add(`extras[${i}].rows[${j}].text`, obj(r).text);
    }); });
  return out;
}

function litsOf(doc) {
  const out = [];
  for (const { path, text } of proseFields(doc)) for (const m of text.matchAll(LIT_RE)) out.push({ path, text: m[1] });
  return out;
}
const countLits = (doc) => litsOf(doc).length;
// '{{lit:' ที่ไม่ครบรูป (ซ้อน token / ไม่ปิด) → path — schema ฟ้อง (ไม่งั้นวงเล็บดิบหลุดถึงหน้าเว็บ = E13)
function malformedLitPaths(doc) {
  const out = [];
  for (const { path, text } of proseFields(doc)) {
    const lits = [...text.matchAll(LIT_RE)], opens = text.split('{{lit:').length - 1;
    // lit ติดวงเล็บปีกกา = ประกอบเป็น token สด ("{{{{lit:px}}}}" → "{{px}}") หรือรั่ววงเล็บดิบ ("{{lit:a}}}")
    const glued = lits.some((m) => text[m.index - 1] === '{' || text[m.index + m[0].length] === '}');
    if (opens !== lits.length || glued) out.push(path);
  }
  return out;
}

// ค่าผูกราคาที่ห้ามพิมพ์เอง: [token, kind, ค่าดิบ] — kind: money | pct | mult
function priceBound(view) {
  const d = view.d, out = [];
  const add = (token, kind, raw, shownOverride) => { if (raw != null && Number.isFinite(raw)) out.push({ token, kind, raw, shown: shownOverride != null ? shownOverride : TK.TOKENS_V3[token](view) }); };
  add('px', 'money', d.px); add('fv', 'money', d.fv); add('mos20', 'money', d.mos20); add('mos30', 'money', d.mos30);
  add('fvLow', 'money', d.values.fvLow); add('fvHigh', 'money', d.values.fvHigh);
  if (d.values.analystTgt != null) { add('analyst.target', 'money', d.values.analystTgt); add('analyst.pct', 'pct', d.analystPct); }
  add('mos', 'pct', d.mos); add('upside', 'pct', d.upside);
  if (d.yield != null) add('yield', 'pct', d.yield);
  // กรอบ 52 สัปดาห์เลื่อนทุกวัน — พิมพ์เองแล้วค้าง (29 ธ.ค. 69: 13 ใบบอกกรอบเก่า) · near = ต้องมี "52" นำหน้า กันราคาในอดีตที่บังเอิญเท่ากัน
  const r52 = view.doc && view.doc.market && view.doc.market.range52w;
  if (r52) for (const k of ['lo', 'hi']) { add(`range52w.${k}`, 'money', r52[k]); out[out.length - 1].near = /52\s*(?:สัปดาห์|wk|week|-week|w\b)(?:[^.·;]|\.\d){0,45}$/i; }
  if (d.pe != null && d.pe > 0) add('pe', 'mult', d.pe);
  if (d.pbv != null) add('pbv', 'mult', d.pbv);
  if (d.ps != null) add('ps', 'mult', d.ps);
  // peForward/evEbitda — ไม่มี token ในตาราง v2 (twin) แต่การ์ด section 1 พิมพ์ค่านี้แล้ว ⇒ กติกา B ต้องจับ
  // literal ที่ก๊อปมาด้วยเหมือนกัน — ใช้ K.peForwardCalc/K.evEbitdaCalc ตัวเดียวกับการ์ด (ไม่คิด/ฟอร์แมตซ้ำ)
  // ไม่มีการ์ด/ข้อมูลไม่พอ → calc throw → ข้ามเงียบ (ไม่มีขอบเขตให้ตรวจ เหมือนการ์ดที่ถอดออกจริง)
  try { const c = K.peForwardCalc(view); add('peForward', 'mult', c.raw, c.text); } catch (e) { /* no epsForward → no bound */ }
  try { const c = K.evEbitdaCalc(view); add('evEbitda', 'mult', c.raw, c.text); } catch (e) { /* no ebitda/netDebt → no bound */ }
  try { const c = K.pffoCalc(view); add('pffo', 'mult', c.raw, c.text); } catch (e) { /* no ffoPerShare → no bound */ }
  try { const c = K.pffoForwardCalc(view); add('pffoForward', 'mult', c.raw, c.text); } catch (e) { /* no ffoForward → no bound */ }
  try { const c = K.ptbvCalc(view); add('ptbv', 'mult', c.raw, c.text); } catch (e) { /* no tbvps → no bound */ }   // Plan 4b Task 1
  ['bear', 'base', 'bull'].forEach((n, i) => { const s = d.scenarios[i]; if (s) { add(`scn.${n}.tgt`, 'money', s.tgt); add(`scn.${n}.ret`, 'pct', s.total); } });
  return out;
}

const NUM = '([0-9][0-9,]*(?:\\.[0-9]+)?)';
// spec §4 ข้อ 3 — เงินที่มีหน่วยต่อท้าย (M B K bn mn ล้าน พันล้าน…) = ยอดงบ ไม่ใช่ราคาต่อหุ้น → ข้าม
// [0-9.,]* ในตัว lookahead กัน regex ถอยไปจับ "$8" จาก "$80M"
const MONEY_UNIT = '(?![0-9.,]*\\s*(?:[MBK](?![A-Za-z])|bn(?![A-Za-z])|mn(?![A-Za-z])|(?:พัน|หมื่น|แสน)?ล้าน))';
const CAND = [
  { kind: 'money', re: new RegExp(`(?:US\\$|\\$|฿)\\s*${NUM}${MONEY_UNIT}`, 'g') },
  { kind: 'money', re: new RegExp(`${NUM}\\s*บาท`, 'g') },
  { kind: 'pct', re: new RegExp(`([+\\-−]?)${NUM}\\s*%`, 'g') },
  { kind: 'mult', re: new RegExp(`${NUM}\\s*(?:x|เท่า)(?![A-Za-z])`, 'g') },
];
const normShown = (s) => String(s).replace(/[\s,]/g, '').replace(/−/g, '-').replace(/^\+/, '');
// รูปเปล่าไว้เทียบ "เป๊ะ": ตัดสัญลักษณ์เงินหน้า / บาท / x / เท่า ท้าย (token pe/pbv render ไม่มี x แต่ prose มักพิมพ์ "24.5x")
const bare = (s) => normShown(s).replace(/^(US\$|\$|฿)/, '').replace(/(บาท|x|เท่า)$/, '');
const numOf = (s) => parseFloat(String(s).replace(/,/g, ''));
const TOL = { money: (a, b) => Math.abs(a - b) <= 0.015 * Math.abs(b), pct: (a, b) => Math.abs(a - b) <= 0.6, mult: (a, b) => Math.abs(a - b) <= 0.03 * Math.abs(b) };

// ตัวเลขของปีอื่น บริษัทอื่น หรืออัตราดอกเบี้ย ที่บังเอิญเท่าค่าวันนี้ — ไม่ใช่สำเนาค่าผูกราคา ห้ามแทนด้วย token (จะขยับตามราคาทุกวัน)
const NOT_TICKER = /^(?:PE|PB|PS|PBV|PTBV|EV|EPS|FFO|AFFO|FCF|DCF|DDM|TTM|NTM|MOS|FV|ROE|ROA|YTD|EBIT|EBITDA|GAAP|IFRS|USD|THB|US|TH|BASE|BEAR|BULL)$/;
function otherSubject(kind, before, symbol, after) {
  if (kind === 'money') return false;
  const s = before.replace(/<[^>]*>/g, '');
  if (/(?:FY\s?\d{2,4}[EeAa]?|(?:^|[^\d.,])(?:20|25)\d\d|Q[1-4](?:\/\d{2,4})?)\s*[:=(~≈]?\s*$/.test(s)) return true;
  if (kind === 'pct') return /(?:ดอกเบี้ย|หุ้นกู้|คูปอง|พันธบัตร)[^.·;]{0,20}$/.test(s);
  // ค่าที่วัดย้อนหลัง/สมมติฐาน และรายการหรือช่วงของตัวคูณหลายค่า
  if (/(?:มัธยฐาน|median|ช่วง|กรอบ|เป้าหมาย|ต่ำสุด|สูงสุด|D\/E|Bear|Base|Bull)[^.·;|]{0,12}$/i.test(s)) return true;
  if (/\d\s*(?:x|เท่า)?\s*[–\-/,→]\s*$/.test(s) || /^\s*[–\-/,→]\s*(?:[A-Z]{1,5}\s*)?\d/.test(after || '')) return true;
  const t = s.match(/(?:^|[^A-Za-z/])([A-Z]{1,5})\s*[:=(~≈]?\s*$/);
  return !!t && !NOT_TICKER.test(t[1]) && t[1] !== symbol;
}

function checkRuleB(doc, view) {
  const pb = priceBound(view), errors = [], warnings = [];
  for (const { path, text } of proseFields(doc)) {
    const plain = stripSpans(text);
    for (const { kind, re } of CAND) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(plain))) {
        const literal = m[0].trim();
        const n = kind === 'pct' ? numOf(m[2]) * (m[1] === '-' || m[1] === '−' ? -1 : 1) : numOf(m[1]);
        for (const b of pb.filter((x) => x.kind === kind)) {
          if (b.near && !b.near.test(plain.slice(Math.max(0, m.index - 70), m.index))) continue;
          const exact = bare(literal) === bare(b.shown);
          const cmp = kind === 'pct' ? n : Math.abs(n);
          // spec §4 ข้อ 1–2: error = เป๊ะ "รวมทศนิยม" เท่านั้น · จำนวนเต็มล้วนเป็นอย่างมาก warn
          if (exact && /\d\.\d/.test(literal) && !otherSubject(kind, plain.slice(Math.max(0, m.index - 40), m.index), doc.symbol, plain.slice(m.index + m[0].length, m.index + m[0].length + 12))) { errors.push({ path, literal, token: b.token }); break; }
          if (exact || TOL[kind](cmp, kind === 'pct' ? b.raw : Math.abs(b.raw))) { warnings.push({ path, literal, token: b.token }); break; }
        }
      }
    }
  }
  return { errors, warnings };
}

// ── ตัวเลขที่พิมพ์เองแล้วขัดกับค่าที่หน้าเดียวกันคิดสด (W34) · วันประกาศงบที่ผ่านไปแล้วแต่ยังเขียนว่ารอ (W35) ──
// กติกา B จับ "เลขที่ก๊อปค่าวันนี้" · ตัวนี้จับด้านตรงข้าม: เลขเดียวกันที่ค้างจนห่างค่าสดเกิน 10%
const GAP_W = '(?:\\s|ตอนนี้|ปัจจุบัน|อยู่ที่|อยู่|ที่|สูง|ระดับ|ราว|ประมาณ|กว่า|[~≈=:(])*';
const PAST_REF = /(?:เดิม|เคย|ตอนนั้น|ปีก่อน|เฉลี่ย|มัธยฐาน|ย้อนหลัง|คู่แข่ง|กลุ่ม|ถ้า|หาก|สมมติ|กรณี|ต้อง|รอ|เป้า|FCF|earnings|forward|fwd|ล่วงหน้า|(?:net|cash|÷)\s*$)[^.·•—;]{0,24}$/i;
const CLAIMS = [
  { name: 'P/E', re: new RegExp(`P\\/E\\s*(?:\\(?(?:GAAP\\s*)?TTM(?:\\s*GAAP)?\\)?|(?=ปัจจุบัน|ตอนนี้))${GAP_W}${NUM}\\s*(?:กว่า\\s*)?(?:x|เท่า)(?![A-Za-z])`, 'gi'),
    live: (v) => [v.d.pe, v.d.px / ((v.doc.fundamentals.fy || {}).eps || NaN)].filter((x) => x > 0), fmt: (x) => x.toFixed(1) + 'x' },
  { name: 'ปันผล', re: new RegExp(`(?:dividend yield|div\\.? yield|yield|อัตราปันผล|ปันผลตอบแทน)${GAP_W}${NUM}\\s*%`, 'gi'), live: (v) => (v.d.yield > 0 ? [v.d.yield] : []), fmt: (x) => x.toFixed(2) + '%' },
  { name: 'MOS', signed: true, abs: 2, re: new RegExp(`(?:MOS|margin of safety)(?:\\s*เลย)?[\\s(]*(ติดลบ)?${GAP_W}([+\\-−]?)${NUM}\\s*%`, 'gi'), skip: (n) => n >= 0 && n % 5 === 0, live: (v) => [v.d.mos], fmt: (x) => x.toFixed(1) + '%' },
];
function staleClaims(doc, view) {
  const out = [], px = view.d.px, tgt = doc.analyst && doc.analyst.target;
  for (const { path, text } of proseFields(doc)) {
    const plain = stripSpans(text).replace(/<[^>]*>/g, '');
    for (const c of CLAIMS) {
      for (const m of plain.matchAll(c.re)) {
        const before = plain.slice(Math.max(0, m.index - 40), m.index), after = plain.slice(m.index + m[0].length, m.index + m[0].length + 12);
        // ช่วงหลายค่า ("20–30%") และค่าที่อ้างอดีต/คนอื่น/สมมติฐาน ไม่ใช่ค่าวันนี้
        if (PAST_REF.test(before) || /^\s*(?:→|[–\-/]\s*[~≈]?\d)/.test(after) || otherSubject('mult', before, doc.symbol, after)) continue;
        const n = numOf(c.signed ? m[3] : m[1]) * (c.signed && (m[1] || /[-−]/.test(m[2])) ? -1 : 1), live = c.live(view).filter(isFinite);
        if (!live.length || (c.skip && c.skip(n))) continue;
        if (live.every((x) => Math.abs(n - x) > Math.max(c.abs || 0, 0.1 * Math.abs(x)))) out.push({ path, msg: `"${m[0].trim()}" แต่ค่าสดคือ ${c.name} ${c.fmt(live[0])}` });
      }
    }
    // "MOS บาง ต่ำกว่า 10%" — ขอบที่พิมพ์ไว้ขัดกับ MOS วันนี้เกิน 1 จุด
    for (const m of plain.matchAll(/(?:MOS|ส่วนเผื่อ(?:ความปลอดภัย)?)(?:\s|บาง|ยัง|เพียง|—)*(ต่ำกว่า|ไม่ถึง|มากกว่า|เกิน)\s*([0-9]+)\s*%/g)) {
      if (PAST_REF.test(plain.slice(Math.max(0, m.index - 40), m.index)) || /^(?:โซน|จุด)/.test(plain.slice(0, m.index).slice(-4))) continue;
      const below = m[1] === 'ต่ำกว่า' || m[1] === 'ไม่ถึง', n = +m[2];
      if (below ? view.d.mos > n + 1 : view.d.mos < n - 1) out.push({ path, msg: `"${m[0].trim()}" แต่ค่าสดคือ MOS ${view.d.mos.toFixed(1)}%` });
    }
    if (!(tgt > 0)) continue;
    // ทิศของราคาเทียบเป้านักวิเคราะห์ — ผิดฝั่งเมื่อห่างเกิน 1%
    for (const m of plain.matchAll(/(เป้า|ราคา(?:ปัจจุบัน)?)((?:(?!เป้า)[^.·•—;]|\.\d){0,110}?)(สูงกว่า|ต่ำกว่า|เหนือ|ใต้)\s*(ราคา(?!เป้า)(?:ปัจจุบัน|ตลาด|ตอนนี้|หุ้น)?|เป้า(?:หมาย|เฉลี่ย|ราคา)?(?:ของ)?\s*นักวิเคราะห์)/g)) {
      const byTgt = m[1] === 'เป้า', other = /^เป้า/.test(m[4]); if (byTgt === other || (byTgt && !/นักวิเคราะห์|เฉลี่ย|ฉันทามติ/.test(m[2]))) continue;   // เป้ารายได้/เป้ากำไรของบริษัทไม่เกี่ยว
      if ((/มูลค่า|FV|Fair Value/i.test(m[2]) && !/(?:แต่|และ)(?:ยัง)?\s*$/.test(m[2])) || /MOS|จุดซื้อ|ถ้า|หาก|เมื่อ|ต่ำสุด|สูงสุด/i.test(m[2]) || PAST_REF.test(plain.slice(Math.max(0, m.index - 30), m.index))) continue;
      if (!byTgt && /^เป้า/.test(m[2])) continue;   // "ราคาเป้า …" = เป้า ไม่ใช่ราคาหุ้น
      const up = m[3] === 'สูงกว่า' || m[3] === 'เหนือ', tgtAbove = byTgt ? up : !up;
      if (tgtAbove ? tgt < px * 0.99 : tgt > px * 1.01) out.push({ path, msg: `"${m[0].trim()}" แต่เป้าเฉลี่ย ${tgt} ${tgt > px ? 'สูงกว่า' : 'ต่ำกว่า'}ราคา ${px}` });
    }
  }
  return out;
}
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DUE_RE = new RegExp(`(?:งบ|earnings|ประกาศผล|รายงานผล)((?:[^<·•—;]){0,70}?)(?:(\\d{1,2})\\s*)?(${MONTHS.map((x) => x.replace(/\./g, '\\.')).join('|')})\\s*((?:20|25)\\d\\d)?`, 'gi');
/** วันประกาศงบที่ตอนเขียนยังไม่ถึง (หลัง analysisDate) แต่วันนี้ผ่านแล้ว — ไม่มีปี = ครั้งถัดไปหลังวันเขียน · มีแต่เดือน = สิ้นเดือน */
function passedDates(doc, today) {
  const from = doc.meta && doc.meta.analysisDate, out = []; if (!from) return out;
  const iso = (y, mo, d) => new Date(Date.UTC(y, mo, d)).toISOString().slice(0, 10);
  for (const { path, text } of proseFields(doc)) {
    for (const m of stripSpans(text).matchAll(DUE_RE)) {
      // มีแต่เดือนและไม่มีคำว่ารอ/คาด = พูดถึงงวดหรือข่าวที่ออกแล้ว · "ราคา/ratios ณ วันที่" = วันของข้อมูล
      if ((!m[2] && !/ถัดไป|คาด|กำหนด/.test(m[1])) || /ราคา|ratios|ปิด|สิ้นสุด|call|คำสั่ง|\sณ\s*$/i.test(m[1])) continue;
      const mo = MONTHS.indexOf(m[3]), at = (y) => (m[2] ? iso(y, mo, +m[2]) : iso(y, mo + 1, 0));
      let y = m[4] ? +m[4] - (+m[4] >= 2500 ? 543 : 0) : +from.slice(0, 4); if (!m[4] && at(y) < from) y++;
      const due = at(y); if (due > from && due < today) out.push({ path, msg: `"${m[0].trim().slice(-60)}" ผ่านไปแล้ว (${due})` });
    }
  }
  return out;
}

function countMoneyLiterals(doc) {
  let n = 0;
  for (const { text } of proseFields(doc)) {
    const plain = stripSpans(text);
    for (const { kind, re } of CAND) { if (kind !== 'money') continue; re.lastIndex = 0; n += (plain.match(re) || []).length; }
  }
  return n;
}

module.exports = { renderProse, sanitizeErrors, proseFields, checkRuleB, staleClaims, passedDates, countMoneyLiterals, escapeKeepAllowed, TOKEN_RE, LIT_RE, stripSpans, litsOf, countLits, malformedLitPaths, priceBound, CAND, MONEY_UNIT };   // priceBound + CAND/MONEY_UNIT (Plan 4b Task 5 fix round 1 · N-3 — same regexes, no copy) exported (Plan 4b Task 1 fix round 1) — tokens.test pins every emitted name resolves; migrator tokenise (Task 5) consumes it
