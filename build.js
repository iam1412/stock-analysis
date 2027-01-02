#!/usr/bin/env node
/**
 * build.js — สร้างหน้าเว็บ static สำหรับ Cloudflare Workers (Static Assets)
 *
 * โครงสร้างต้นฉบับ:
 *   reports/<SYMBOL>.html   ← วางไฟล์รายงานหุ้นแต่ละตัวไว้ในโฟลเดอร์นี้
 *
 * ทำงาน:
 *   1. สแกนไฟล์รายงานทั้งหมดใน reports/
 *   2. ดึง metadata (title / ชื่อบริษัท) จากแต่ละไฟล์
 *   3. ติดตามวันที่อัปเดตผ่าน reports.json (ถ้าเนื้อหาไฟล์เปลี่ยน → ประทับเวลาใหม่)
 *   4. สร้างหน้า index.html (เรียงหุ้นที่อัปเดตล่าสุดขึ้นก่อน) + reports.json (manifest)
 *   5. คัดลอกรายงานแบบ flatten ลง dist/ → เข้าถึงที่ /<SYMBOL>.html และ /<SYMBOL>
 *
 * รันด้วย:  node build.js   (หรือ npm run build)  — ไม่ต้องติดตั้ง dependency ใด ๆ
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bt = require('./tools/brandtheme.js');
const HC = require('./tools/home-cards');
const tagLib = require('./tools/tag-lib.js');
const SL = require('./tools/site-links.js');
const KP = require('./tools/knowledge-parts.js');
const KN = require('./tools/knowledge.js');     // คลังความรู้การเงิน (knowledge/*.txt)
const OGI = require('./tools/og-image.js');
const TP = require('./tools/tool-pages.js');   // หน้าเครื่องมือทางการเงิน /tools/*
const ART = require('./tools/art.js');
const PV = require('./tools/privacy-page.js'); // /info/privacy
const DP = require('./tools/daily-pages.js'), PORT = require('./tools/port-page.js'), ASK = require('./tools/ask-page.js'), PVOTE = require('./tools/price-vote.js'), VOTE_ID = require('./tools/vote-id.js'), DIV = require('./tools/dividend-page.js'), SCR = require('./tools/screener-page.js'), VS = require('./tools/versus-page.js'), SD = require('./tools/screen-data.js'); // /all/my และ /all/today
const SP = require('./tools/site-pages.js');   // ข้อความ title/description/JSON-LD + หน้ารวม
const IC = require('./tools/info-cards.js');   // การ์ดของหน้า /info/*
const MP = require('./tools/method-page.js');  // หน้า /info/method
const FP = require('./tools/fund-pages.js');   // กองทุนลดหย่อนภาษี /funds
const RVW = require('./tools/report-view.js');   // กล่องสรุป ตารางงบ ข้อความอ่านง่าย
const RM = require('./tools/report-meta.js');   // เจ้าของเดียวของ regex stock-meta/report-data/.px
const RV = require('./tools/report-values.js');  // ระยะ 2: schema/validator/derive/render ของ report-data.values (v2)
const V3C = require('./tools/v3/compute.js');
const V3R = require('./_template/v3/render.js');
const V3IO = require('./tools/v3/io.js');
const DN = require('./tools/deal-notice.js');    // ป้ายดีลซื้อกิจการแทน MOS (deals.json)
const SV = require('./tools/safe-values.js');   // allowlist สี/format — เจ้าของเดียวกับ tools/v3/schema.js (#50)
// โหลดครั้งเดียวต่อ process — ไฟล์หายจริง (ยังไม่ติดตั้งระบบ tag) เท่านั้นที่ fallback เงียบ ๆ
// ได้ · error อื่น (เช่น tags.json เขียนไม่ครบ/JSON พัง) ต้อง throw ต่อ ไม่งั้น build จะเขียน
// reports.json ทับด้วย tags ว่างทั้ง 908 ตัวแบบไม่มี error ให้เห็น (เคยเกิดจริงตอน dev)
const TAG_VOCAB = (() => {
  try { return tagLib.loadVocab(); }
  catch (err) {
    if (err.code === 'ENOENT') return { version: 0, list: [], bySlug: new Map() };
    throw new Error('อ่าน tags-vocab.json ไม่ได้: ' + err.message);
  }
})();
const TAG_DATA = (() => {
  try { return tagLib.loadTags(); }
  catch (err) {
    if (err.code === 'ENOENT') return { vocabVersion: 0, tags: {}, requests: [] };
    throw new Error('อ่าน tags.json ไม่ได้: ' + err.message);
  }
})();

const ROOT = __dirname;
const REPORTS_DIR = path.join(ROOT, 'reports');
const OUT = path.join(ROOT, 'dist');
const MANIFEST = path.join(ROOT, 'reports.json'); // committed — เก็บ hash/วันที่อัปเดตของแต่ละรายงาน

const SF = require('./tools/site-footer.js');
const SH = require('./tools/site-header.js');
const CONTACT_EMAIL = SF.EMAIL;
const { COPYRIGHT } = SF; // ข้อความท้ายเว็บทุกหน้าอยู่ใน tools/site-footer.js ที่เดียว ห้ามพิมพ์ซ้ำ
const SITE_ORIGIN = 'https://gaohoon.com'; // ใช้สร้าง absolute URL ให้ og:url / og:image (social scraper ต้องการ URL เต็ม)
// ที่อยู่เดิมก่อนมีโดเมน ยังเปิดไว้ให้ลิงก์เก่าใช้ได้ — ส่งต่อมาโดเมนหลักด้วยสคริปต์ในหน้า (ไฟล์ static เสิร์ฟก่อนถึง
// Worker จึง 301 ใน Worker ไม่ได้ถ้าไม่เปิด run_worker_first ซึ่งจะกินโควตาทุกคลิก · _redirects แยกตาม host ไม่ได้)
const APP = require('./tools/site-app.js'), SA = require('./tools/site-assets.js'), SITE = SA.create(); // CSS/JS ร่วมอยู่ใน /static/site/ ไม่ฝังในหน้า
const OLD_HOST = 'stock-ai.dotent.workers.dev';
const OLD_HOST_JS = `<script>if(location.hostname==='${OLD_HOST}')location.replace('${SITE_ORIGIN}'+location.pathname+location.search+location.hash)</script>`;
const ogOf = (r) => (r.og ? SITE_ORIGIN + r.og : OG_IMAGE); // รูปแชร์ของหุ้น (tools/og-image.js) · ไม่มี = รูปกลาง
const OG_IMAGE = SITE_ORIGIN + '/static/og.png'; // รูปแชร์สำรอง (ขนาดเดียวกับ static/share) · รูปต่อหน้าอยู่ใน tools/share-cards.js
const SHARE = require('./tools/share-cards.js').picker();
const iconIn = (hd) => (/\/static\/img\/([a-z]+\/[a-z-]+)-v\d/.exec(hd || '') || [])[1];
const shareImg = (p) => SITE_ORIGIN + SHARE.pick({ href: (p.share || p).href, label: (p.share || p).label, icon: iconIn(p.hd), card: (p.share || p).card }); // share = ใช้รูปของหน้ารวมแทน หรือรูปรายกองทุน (card)
// เครดิตโมเดลต่อรายงาน = meta ai-model ของไฟล์นั้นเสมอ (gate E28 บังคับให้มีทุกใบ)
// ค่านี้เป็น fallback เผื่อไฟล์ไม่มี meta เท่านั้น — ห้ามใส่ชื่อรุ่นเจาะจง เพราะจะกลายเป็นเครดิตผิดรุ่นเงียบ ๆ
const AI_MODEL = 'Claude (ไม่ระบุรุ่น)';
const AI_MAKER = 'Anthropic';
const ASSET_DIRS = new Set(['assets', 'public', 'static', 'img', 'images', 'css', 'js', 'fonts']);

const log = (...a) => console.log('[build]', ...a);
const stripTags = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;'); // ปลอดภัยสำหรับใส่ใน attribute
// ถอดรหัส HTML entity พื้นฐาน (named + numeric) — แต่ละ match อิสระต่อกัน ไม่มีปัญหาลำดับ decode ซ้อน
// ต้องถอดก่อนเก็บข้อความ (เช่น "specialty &amp; mature") ไม่งั้น esc() ตอน render จะกลายเป็น &amp;amp; (double-escape)
const decodeEntities = (s) => String(s).replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
  e = e.toLowerCase();
  if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isFinite(n) ? String.fromCodePoint(n) : m; }
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e] || m;
});
const cleanText = (s) => decodeEntities(stripTags(s)); // ตัดแท็ก + ถอด entity → ข้อความดิบพร้อม esc() ตอน render
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
// hash สำหรับ track "อัปเดตล่าสุด": ตัด metadata ที่ไม่ใช่เนื้อหาวิเคราะห์ออกก่อน —
//  • meta ai-model (ประทับโมเดล)  • บล็อก stock-meta (ตัวเลขสรุปสำหรับเรียง index — เป็น "กระจก" ของเลขที่โชว์อยู่แล้ว)
// การเพิ่ม/แก้สองอย่างนี้จึงไม่ควรดันวันที่ให้ดูสดใหม่ (ราคาจริงเปลี่ยน → เนื้อรายงานเปลี่ยน → hash ขยับเองอยู่แล้ว)
const freshHash = (content) => hash(RM.stripStockMeta(content
  .replace(/\n?<meta\s+name=["']ai-model["'][^>]*>/i, '')));

// ── Template system (build-time injection) ───────────────────────────────────
// รายงานแบบใหม่ (content-only) เก็บเฉพาะ "เนื้อหา + ข้อมูลต่อหุ้น" ส่วนโครงที่ซ้ำทุกไฟล์
// (CSS 130 บรรทัด + engine JS วาดกราฟ/gauge/เครื่องคิดเลข) อยู่ใน _template/ แล้ว inject ตอน build/ตรวจ
//   • source ใหม่มี marker <!--TEMPLATE:STYLE--> + <!--TEMPLATE:ENGINE--> + <script id="report-data"> (ตัวเลขต่อหุ้น)
//   • source เก่า (ไม่มี marker) → expandReport คืนค่าเดิมเป๊ะ (identity) → ไม่กระทบไฟล์เดิมเลย
// engine bake ค่าเป็น literal (const FV=, gpos(ราคา), const data=[…]) เพื่อให้ quality gate (E08/E15/E19,
// check-site) ยัง regex เจอเลขจริงเหมือนรายงานที่เขียน HTML เต็ม
const TEMPLATE_DIR = path.join(ROOT, '_template');
// ไอคอนเว็บ — แท็บเบราว์เซอร์ ผลค้นหา Google และหน้าจอมือถือ (favicon.ico คัดลอกไปรากของ dist ด้วย)
const ICON_LINKS = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="icon" href="/static/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/static/apple-touch-icon.png">`;
// ฟอนต์ self-host (PageSpeed: ตัด render-blocking CSS ของ Google Fonts + chain ข้ามโดเมน 3 ชั้น ~2s บนมือถือ)
//   ไฟล์ woff2 อยู่ใน fonts/ (ชื่อมีเวอร์ชัน → _headers ตั้ง immutable ได้) · @font-face + unicode-range คัดจาก css2 ของ Google
//   preload 6 ไฟล์: Sarabun 400 (เนื้อความ) + 800 (h1/LCP) + 600 (ป้ายบนสุด ถ้ามาช้าบรรทัดจะยุบแล้วหน้าขยับ) × thai+latin — ★ preload ฟอนต์ต้องมี crossorigin เสมอ
//   แม้ same-origin ไม่งั้น browser โหลดซ้ำ (credentials mode ไม่ตรง) = preload เสียเปล่า
const FONT_LINKS = ICON_LINKS + '\n' +
  ['400', '800', '600'].flatMap((w) => ['thai', 'latin'].map((s) => `sarabun-v17-${s}-${w}`))
    .map((f) => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n') +
  '\n<style>' + fs.readFileSync(path.join(TEMPLATE_DIR, 'fonts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim() + '</style>';
// ธีมเริ่มต้น (โทนน้ำเงิน เหมือนหน้า index) — ใช้เมื่อ report-data.theme ไม่ระบุคีย์ใด
// ทุกคู่ default ต้องผ่าน WCAG AA (gate E38 ตรวจ) — badge เป็นพื้นตัวหนังสือขาว 13px จึงใช้ --blue-d (accent สว่างเกิน)
const THEME_DEFAULTS = {
  accent: '#1a73e8', accentDark: '#1557b0',
  darkGrad: 'linear-gradient(135deg,#202938 0%,#2c3a52 60%,#1557b0 140%)',
  glow: 'rgba(66,133,244,.35)', subColor: '#c7d2e4', headerMuted: '#aebfd6',
  chgBg: 'var(--red-soft)', chgColor: '#c5221f', badge: 'var(--blue-d)',
  verdictText: '#d4dded', vcellLabel: '#c8d1df',
};
// ── โทนสีต่อหุ้นที่ "คำนวณตอน build" (spec 2026-08-11 §3.2) — คาย hex ตรง ๆ ไม่พึ่ง color-mix() ──
// ทำใน Node เพื่อ (1) ไม่ผูกกับ browser support (2) ใช้ pattern fillTokens เดิม (3) gate ตรวจ contrast ได้ (E38)
// ★ ค่าวัดจริงทั้ง 905 ธีม: soft ต้อง 10% (13% ทำ accentDark/soft ตก AA — GNRC 4.46, HLI 4.47)
function deriveTheme(theme) {
  const t = { ...THEME_DEFAULTS, ...(theme || {}) };
  // รับ rgb()/hsl() ด้วย — validateReportData ปล่อยผ่านรูปพวกนี้ (+ var()/ชื่อสี ที่ effectiveHex parse ไม่ได้
  // → คืน null; ตกกลับไปใช้ accent ของ THEME_DEFAULTS กัน hexToRgb(null) throw ทั้งหน้าเงียบ ๆ)
  const A = bt.effectiveHex(t.accent, '#ffffff') || bt.effectiveHex(THEME_DEFAULTS.accent, '#ffffff');
  const [r, g, b] = bt.hexToRgb(A);
  return {
    tintBg:   bt.mixHex('#f4f5f7', A, 0.07),
    tintCard: bt.mixHex('#ffffff', A, 0.04),
    line:     bt.mixHex('#e6e8ec', A, 0.14),
    line2:    bt.mixHex('#d8dbe1', A, 0.26),
    soft:     bt.mixHex('#ffffff', A, 0.10),
    shadow:   `0 1px 2px rgba(${r},${g},${b},.12),0 10px 30px rgba(${r},${g},${b},.13)`,
    shadowLg: `0 2px 4px rgba(${r},${g},${b},.14),0 18px 46px rgba(${r},${g},${b},.18)`,
  };
}
const _partialCache = {};
const readPartial = (name) => (_partialCache[name] || (_partialCache[name] = fs.readFileSync(path.join(TEMPLATE_DIR, name), 'utf8')));
// แทน token ทุกตัว — ใช้ split/join (ไม่ใช่ .replace) เพื่อ "ไม่" ตีความ $$/$& ในค่าแทนที่ (engine มี $${v})
const fillTokens = (tmpl, map) => { let s = tmpl; for (const k in map) s = s.split(k).join(map[k]); return s; };

function themeTokens(theme) {
  const t = { ...THEME_DEFAULTS, ...(theme || {}) };
  const dv = deriveTheme(t);
  return {
    __RD_ACCENT__: t.accent, __RD_ACCENTD__: t.accentDark, __RD_DARKGRAD__: t.darkGrad,
    __RD_GLOW__: t.glow, __RD_SUBCOL__: t.subColor, __RD_HMUTED__: t.headerMuted,
    __RD_CHGBG__: t.chgBg, __RD_CHGFG__: t.chgColor, __RD_BADGE__: t.badge,
    __RD_VTEXT__: t.verdictText, __RD_VCELLK__: t.vcellLabel,
    __RD_TINTBG__: dv.tintBg, __RD_TINTCARD__: dv.tintCard, __RD_LINE__: dv.line,
    __RD_LINE2__: dv.line2, __RD_SOFT__: dv.soft, __RD_SHADOW__: dv.shadow, __RD_SHADOWLG__: dv.shadowLg,
  };
}
function renderHead(theme) {
  return FONT_LINKS + '\n<style>\n' + fillTokens(readPartial('dashboard.css'), themeTokens(theme)) + '</style>';
}
function renderEngine(data) {
  const c = data.chart, g = data.gauge, t = { ...THEME_DEFAULTS, ...(data.theme || {}) };
  // v2: ราคา/FV มีสำเนาเดียว (values.px / fv) — engine bake จากตรงนั้น · v1: จาก gauge.cur/fair/chart.fairLine เหมือนเดิม
  const V2 = RV.isV2(data);
  const curPx = V2 ? data.values.px : g.cur, fairPx = V2 ? data.fv : g.fair, fairLine = V2 ? data.fv : c.fairLine;
  const js = fillTokens(readPartial('engine.js'), {
    __RD_DATA__: JSON.stringify(c.data), __RD_MIN__: String(c.min), __RD_MAX__: String(c.max),
    __RD_GRID__: c.grid.join(','), __RD_FAIRLINE__: String(fairLine), __RD_ACCENT__: t.accent, __RD_ACCENTD__: t.accentDark,
    __RD_CURSYM__: c.currency || '$', __RD_HL__: JSON.stringify(c.highlight),
    __RD_GRIDVAL__: c.gridFmt || 'v',          // นิพจน์ format ป้ายแกน (v / v.toFixed(2) / Math.round(v))
    __RD_DATAVAL__: c.dataFmt || 'd[1]',       // นิพจน์ format ป้ายจุด (d[1] / d[1].toFixed(2) / Math.round(d[1]))
    __RD_GMIN__: String(g.min), __RD_GMAX__: String(g.max), __RD_CUR__: String(curPx), __RD_FAIR__: String(fairPx),
    // fairLabelTop ต้องเป็นสตริง "px" เท่านั้น — ข้อมูลจริง 317 ใบส่ง true (boolean) มา ⇒ style.top="true"
    // เป็น CSS เสีย ป้าย fair หล่นมาทับป้ายปัจจุบันที่ -34px · ค่าอื่น (เช่น "0") ก็เพี้ยน ⇒ default -58px
    __RD_FAIRTOP__: (typeof g.fairLabelTop === 'string' && /^-?\d+(\.\d+)?px$/.test(g.fairLabelTop)) ? g.fairLabelTop : '-58px',
    __RD_FV__: String(data.fv),
  });
  return '<script>\n' + js + '</script>';
}
// ตรวจ report-data ให้ครบ/เป็นตัวเลข — ขาด/ผิด = throw (build & gate ล้มทันที ดีกว่า render เพี้ยนเงียบ ๆ)
function validateReportData(d) {
  const need = (v, p) => { if (typeof v !== 'number' || !isFinite(v)) throw new Error(`report-data.${p} ต้องเป็นตัวเลข — พบ ${JSON.stringify(v)}`); };
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('report-data ต้องเป็น JSON object');
  // ── ระยะ 2: v2 = strict keys + values (validateValues ตรวจ values/fv/ห้าม gauge.cur ฯลฯ — ตรงนี้ตรวจแค่ "โครง") ──
  // ★ ที่นี่คือด่านตรวจแรกที่ build path เจอ (expandReport → validateReportData) — tools/report-values.js
  //   validateValues() (เรียกจากภายใน RV.renderValues ก่อน derive) เป็นด่านที่สอง ระดับโมดูล ตรวจ values ลึกกว่านี้
  //   (schema รายคีย์/fv>0/ห้าม gauge.cur ฯลฯ)
  const V2 = RV.isV2(d);
  if (V2) {
    if (!d.values || typeof d.values !== 'object') throw new Error('report-data v2 ต้องมี values (object)');
    const TOP = ['v', 'fv', 'values', 'theme', 'chart', 'gauge'];
    for (const k of Object.keys(d)) if (!TOP.includes(k)) throw new Error(`report-data.${k} ไม่อยู่ใน schema v2 (คีย์ระดับบนที่รู้จัก: ${TOP.join(', ')})`);
    const CH = ['data', 'min', 'max', 'grid', 'currency', 'highlight', 'gridFmt', 'dataFmt'], GA = ['min', 'max', 'fairLabelTop'];
    for (const k of Object.keys(d.chart || {})) if (!CH.includes(k)) throw new Error(`report-data.chart.${k} ไม่อยู่ใน schema v2`);
    for (const k of Object.keys(d.gauge || {})) if (!GA.includes(k)) throw new Error(`report-data.gauge.${k} ไม่อยู่ใน schema v2 (cur/fair ย้ายไป values.px/fv)`);
    const TH = Object.keys(THEME_DEFAULTS);
    for (const k of Object.keys(d.theme || {})) if (!TH.includes(k)) throw new Error(`report-data.theme.${k} ไม่อยู่ใน schema v2`);
  }
  const c = d.chart, g = d.gauge;
  if (!c || !Array.isArray(c.data) || c.data.length < 2) throw new Error('report-data.chart.data ต้องเป็น array ≥ 2 จุด');
  if (!Array.isArray(c.grid) || !c.grid.length) throw new Error('report-data.chart.grid ต้องเป็น array ของเส้นกริด');
  if (!Array.isArray(c.highlight) || !c.highlight.length) throw new Error('report-data.chart.highlight ต้องเป็น array ของดัชนีจุดที่ไฮไลต์ (เช่น [6,7])');
  for (const idx of c.highlight) if (!Number.isInteger(idx) || idx < 0 || idx >= c.data.length) throw new Error(`report-data.chart.highlight ดัชนีนอกช่วง: ${JSON.stringify(idx)} (ต้องเป็นจำนวนเต็ม 0..${c.data.length - 1})`);
  if (c.currency != null && (typeof c.currency !== 'string' || !c.currency || c.currency.length > 3 || /[<>]/.test(c.currency))) throw new Error(`report-data.chart.currency ต้องเป็นสัญลักษณ์สั้นไม่มี '<'/'>' (เช่น "$"/"฿") — พบ ${JSON.stringify(c.currency)}`);
  // whitelist นิพจน์ format (กัน inject) — แยกตามตัวแปรใน scope จริงของ engine:
  //   gridFmt อยู่ใน grid.forEach(v=>…) → ต้องใช้ v เท่านั้น  •  dataFmt อยู่ใน data.forEach((d,i)=>…) → ต้องใช้ d[1] เท่านั้น
  //   (รวมเป็น regex เดียวเหมือนเดิมจะรับ v ให้ dataFmt ได้ → runtime ReferenceError: v is not defined → กราฟ/gauge/calc ดับเงียบ ๆ)
  if (c.gridFmt != null && !SV.GRID_FMT_OK.test(c.gridFmt)) throw new Error(`report-data.chart.gridFmt ต้องอ้างตัวแปร v เท่านั้น: v / v.toFixed(n) / Math.round(v) — พบ ${JSON.stringify(c.gridFmt)}`);
  if (c.dataFmt != null && !SV.DATA_FMT_OK.test(c.dataFmt)) throw new Error(`report-data.chart.dataFmt ต้องอ้างตัวแปร d[1] เท่านั้น: d[1] / d[1].toFixed(n) / Math.round(d[1]) — พบ ${JSON.stringify(c.dataFmt)}`);
  need(c.min, 'chart.min'); need(c.max, 'chart.max'); if (!V2) need(c.fairLine, 'chart.fairLine');
  if (!g || typeof g !== 'object') throw new Error('report-data.gauge ต้องเป็น object');
  need(g.min, 'gauge.min'); need(g.max, 'gauge.max'); if (!V2) { need(g.cur, 'gauge.cur'); need(g.fair, 'gauge.fair'); }
  need(d.fv, 'fv');
  // bounds ห้าม degenerate — engine ys()/gpos() หารด้วย (max−min); ถ้า =0/ติดลบ → NaN/Infinity → กราฟล่องหน/เข็มเพี้ยน "เงียบ ๆ"
  if (c.max <= c.min) throw new Error(`report-data.chart.max (${c.max}) ต้อง > chart.min (${c.min}) — ไม่งั้นแกน y หาร 0 → พิกัด NaN`);
  if (g.max <= g.min) throw new Error(`report-data.gauge.max (${g.max}) ต้อง > gauge.min (${g.min}) — gpos() หาร 0`);
  if (!(d.fv > 0)) throw new Error(`report-data.fv ต้อง > 0 (เครื่องคิดเลข MOS = (FV−price)/FV) — พบ ${JSON.stringify(d.fv)}`);
  for (const p of c.data) if (!Array.isArray(p) || typeof p[0] !== 'string' || typeof p[1] !== 'number' || !isFinite(p[1])) throw new Error(`report-data.chart.data ทุกจุดต้องเป็น [label:string, price:number(finite)] — พบ ${JSON.stringify(p)}`);
  // label แกน x ถูกฝังใน innerHTML ของ SVG (engine.js) — ห้ามมี '<'/'>' กัน HTML/JS inject (engine.js escape ซ้ำที่ sink อีกชั้น)
  for (const p of c.data) if (/[<>]/.test(p[0])) throw new Error(`report-data.chart.data label ห้ามมี '<'/'>' (กัน markup หลุดเข้า DOM ของกราฟ) — พบ ${JSON.stringify(p[0])}`);
  for (const v of c.grid) if (typeof v !== 'number' || !isFinite(v)) throw new Error(`report-data.chart.grid ต้องเป็นตัวเลขล้วน — พบ ${JSON.stringify(v)}`);
  // theme: ค่าสีต้องเป็น token สีที่ถูกต้อง — ★ allowlist ตายตัว (ไม่ใช่ denylist) เพราะค่าพวกนี้ถูก splice ดิบ ๆ
  // ลงใน <style>…</style> / <script>…</script> ผ่าน fillTokens (split/join ไม่ escape) — สองแท็กนั้นเป็น raw-text
  // element คือ "จบแท็กที่ '</style' / '</script' ตัวแรก" ⇒ HTML-escape ปลายทางไม่มีความหมาย ต้องกันที่ต้นทาง
  // ⇒ ทุกชุดอักขระที่อนุญาตไม่มี '<' '>' ';' '{' '}' quote เลย ('/' มีได้เฉพาะในวงเล็บ rgb()/hsl() ตาม syntax
  // ใหม่ rgb(0 0 0 / 50%) — ในเมื่อ '<' ไม่มีทางผ่าน จึงต่อเป็น '</style' ไม่ได้อยู่ดี)
  // ยังคงกัน CSS declaration breakout (เช่น "x;}") + สีพังเงียบ (เช่น hex 5 หลัก → เส้นกราฟล่องหน) เหมือนเดิม
  const t = { ...THEME_DEFAULTS, ...(d.theme || {}) };
  const colorOK = SV.colorOK;
  for (const k of ['accent', 'accentDark', 'glow', 'subColor', 'headerMuted', 'chgColor', 'verdictText', 'vcellLabel']) if (t[k] != null && !colorOK(t[k], false)) throw new Error(`report-data.theme.${k} ไม่ใช่ค่าสีที่ถูกต้อง (hex/rgb/hsl/var/named): ${JSON.stringify(t[k])}`);
  for (const k of ['darkGrad', 'chgBg', 'badge']) if (t[k] != null && !colorOK(t[k], true)) throw new Error(`report-data.theme.${k} ต้องเป็นสี/gradient/var(): ${JSON.stringify(t[k])}`);
}
// คืน HTML เต็ม: source เก่า (ไม่มี marker) = identity ; source ใหม่ = แทน marker ด้วย <style>/engine ที่ inject ค่าต่อหุ้น
function expandReport(html) {
  if (typeof html !== 'string' || !html.includes('<!--TEMPLATE:STYLE-->')) return html;
  const m = html.match(RM.REPORT_DATA_RE);
  if (!m) throw new Error('expandReport: มี <!--TEMPLATE:STYLE--> แต่ไม่มีบล็อก <script id="report-data">');
  if (!html.includes('<!--TEMPLATE:ENGINE-->')) throw new Error('expandReport: ขาด marker <!--TEMPLATE:ENGINE--> (ต้องมีคู่กับ STYLE)');
  let data;
  try { data = JSON.parse(m[1]); } catch (e) { throw new Error('expandReport: report-data JSON ไม่ถูกต้อง: ' + e.message); }
  validateReportData(data);
  // ── ระยะ 2: v2 render ตัวเลขทุกสำเนาจาก values ก่อนแทน marker (decorateReport/injectTA ทำงานบนผลลัพธ์นี้) ──
  let doc = html;
  if (RV.isV2(data)) {
    const sm = RM.readStockMeta(html);
    doc = RV.renderValues(html, data, sm);   // renderValues ตรวจ validateValues(data, sm) เองแล้วก่อน derive — ไม่ต้องเรียกซ้ำตรงนี้
  } else if (html.includes('{{rd:')) {
    // ไฟล์ v1 ห้ามมี token {{rd:…}} หลุดเข้า dist/ — gate checkFile จะพันเป็น EXPAND ต่อไฟล์, cron gateAfterPatch พันเป็น patch-rejected กักกันไว้ ไม่ปล่อยเข้าเว็บจริง
    throw new Error('มี token {{rd:…}} ในไฟล์ที่ไม่ใช่ report-data v2 — ต้องใส่ "v": 2 + values ก่อน build');
  }
  // function replacer → ไม่ตีความ $ ในค่าแทนที่ (engine/CSS มี $)
  return doc
    .replace('<!--TEMPLATE:STYLE-->', () => renderHead(data.theme))
    .replace('<!--TEMPLATE:ENGINE-->', () => renderEngine(data));
}

function extractMeta(html, symbol) {
  const titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
  const h1M = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const modelM = html.match(/<meta\s+name=["']ai-model["']\s+content=["']([^"']*)["']/i); // โมเดล AI ที่ report ประกาศของตัวเอง
  // คำโปรย "บริษัททำธุรกิจอะไร" = <div class="sub"> ที่อยู่ใต้ <h1> ในหัวรายงาน — ใช้โชว์บนการ์ดหน้า index แทน title
  const descM = html.match(/<h1[^>]*>[\s\S]*?<\/h1>\s*<div[^>]*\bclass=["'][^"']*\bsub\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const title = cleanText(titleM && titleM[1]) || symbol;
  const name = cleanText(h1M && h1M[1]) || title;
  const desc = cleanText(descM && descM[1]); // คำโปรยธุรกิจ ('' ถ้าไม่มี → การ์ด fallback ไปใช้ title)
  const aiModel = (modelM && modelM[1].trim()) || null; // null → footer ใช้ค่ากลาง AI_MODEL
  return { title, name, desc, aiModel };
}

// อ่านบล็อก <script type="application/json" id="stock-meta"> ที่ report ประกาศ → metric สำหรับเรียง/แสดงบนหน้า index
// คืน null ถ้าไม่มีบล็อก/JSON เสีย · คืนเฉพาะ metric ที่ใช้เรียง (number หรือ null ถ้าไม่มีค่า → เรียงไปท้ายเสมอ)
// ตัวเลขเป็น "กระจก" ของเลขในรายงาน — quality gate (E29–31) บังคับให้ตรงกับที่โชว์จริง กัน sort เพี้ยนจากเนื้อหา
// market = ตลาดของหุ้น (TH/US) derive จาก currency (THB→TH · รหัสสกุลอื่นที่ถูกต้อง→US เพราะรีโปนี้มีแค่ THB/USD) —
//   ใช้กรองหน้า index แยกไทย/สหรัฐ · gate E29 บังคับ currency เป็นรหัส 3 ตัวอยู่แล้ว → ไม่ต้องเขียนเพิ่มในรายงาน
function extractMetrics(html) {
  const o = RM.readStockMeta(html);
  if (!o) return null;
  const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : null;
  const market = o.currency === 'THB' ? 'TH' : (typeof o.currency === 'string' && /^[A-Z]{3}$/.test(o.currency) ? 'US' : null);
  return { mos: num(o.mos), upside: num(o.upside), pe: num(o.pe), dividendYield: num(o.dividendYield), roe: num(o.roe), market };
}

// อ่าน JSON block ตาม id แบบดิบ (ไม่กรอง field) — ใช้เตรียมข้อมูลให้ injectTA (ต้องการ currency ดิบจาก
// stock-meta และทั้งก้อน report-data ที่ extractMetrics/expandReport ไม่ได้ return ออกมา)
// ★ regex ไม่ได้ประกอบเองแล้ว — บล็อกฝังมีแค่สองตัวและเจ้าของคือ tools/report-meta.js (parser-lint บังคับ)
//   เดิมสร้าง `id=["']${id}["']` ตอนรัน ⇒ เป็นสำเนาที่ parser-lint มองไม่เห็น (interpolate)
const JSON_SCRIPT_READERS = { 'stock-meta': RM.readStockMetaState, 'report-data': RM.readReportData };
function parseJsonScript(html, id) {
  const read = JSON_SCRIPT_READERS[id];
  if (!read) throw new Error(`parseJsonScript: บล็อกฝังมีแค่ stock-meta/report-data — พบ ${JSON.stringify(id)}`);
  const s = read(html);
  return s.ok ? s.data : null;
}

// การ์ดมุมขวาบน header รายงาน: อัปเดตแบบ "1 วันก่อน" + ปุ่มเก็บหุ้น · ไม่แสดงยอดดูและ 👍 👎 (2 ม.ค. 70) — injectViewVoteScript ยังนับวิวที่เซิร์ฟเวอร์ตามเดิม
// แทรกเฉพาะรายงานแบบ template (มี report-data) — legacy ใช้ votebar ใน footer แบบเดิม
function injectHeaderStats(html, r) {
  if (!RM.REPORT_DATA_RE.test(html)) return { html, done: false };
  // ★ index ต้องหาจาก html ตัวจริงเสมอ ห้าม toLowerCase() ก่อน — ไม่รักษาความยาว ('İ' U+0130 → 2 code unit)
  //   ⇒ index เลื่อน แล้ว slice ของเดิมตัดผิดที่ · แท็กในรีโปเป็นตัวพิมพ์เล็กทั้ง 910 ไฟล์ (reports/ + skeleton)
  const hi = html.indexOf('</header>');
  if (hi === -1) return { html, done: false };
  // ห้ามใช้ fmtDate/escAttr — นิยามทีหลังจุดเรียก decorateReport (TDZ) · YYYY-MM-DD กรองเองพอ
  const upd = String(r.updated || '').slice(0, 10).replace(/[^0-9-]/g, '');
  const updCell = /^\d{4}-\d{2}-\d{2}$/.test(upd)
    ? `<div class="hstat"><span class="n" id="updRel" data-updated="${upd}" title="อัปเดต ${upd}">${upd}</span><span class="l">อัปเดต</span></div>`
    : '';
  const card =
    `\n<div class="hstats" role="group" aria-label="วันที่อัปเดตและเก็บหุ้น">${updCell}${DP.saveBtn}</div>\n`;
  return { html: html.slice(0, hi) + card + html.slice(hi), done: true };
}

// แทรกแถบติดต่อ + ลิงก์กลับหน้ารวม ในแต่ละหน้ารายงาน — ตัวนับวิว/ปุ่มโหวตใส่เฉพาะเมื่อ
// ไม่มีการ์ดสถิติบน header (statsInHeader=false, เคส legacy) กันแสดงซ้ำสองที่
// ถ้ามี <footer> เดิมอยู่แล้ว → ต่อท้ายเข้าไปข้างใน (ขึ้นบรรทัดใหม่) ไม่สร้าง footer ซ้อน
function injectContactFooter(html, statsInHeader) {
  const views = `<span class="views" id="viewCount" hidden> · 👁 <b id="viewNum">0</b> ครั้ง</span>`;
  const vote =
    `<span class="votebar" id="voteBar" hidden> · ` +
    `<button class="vbtn" id="likeBtn" type="button">👍 <b id="likeNum">0</b></button> ` +
    `<button class="vbtn" id="dislikeBtn" type="button">👎 <b id="dislikeNum">0</b></button></span>`;
  const link =
    `<a href="/" style="color:#1557b0;text-decoration:none">← ดูรายงานทั้งหมด</a> · ` +
    `ติดต่อ <a href="mailto:${CONTACT_EMAIL}" style="color:#1557b0;text-decoration:none">${CONTACT_EMAIL}</a>` +
    (statsInHeader ? '' : `${views}${vote}`);

  const fi = html.lastIndexOf('</footer>');
  if (fi !== -1) {
    return html.slice(0, fi) + `<br>${link}` + html.slice(fi); // ต่อท้ายใน <footer> เดิม
  }
  // ไม่มี footer เดิม → ใส่ footer ใหม่ก่อน </body>
  const bar =
    `\n<footer style="max-width:1080px;margin:0 auto;padding:14px 16px 40px;text-align:center;` +
    `font-family:'Sarabun',system-ui,-apple-system,Segoe UI,sans-serif;font-size:12px;color:#5f6675">${link}</footer>\n`;
  const bi = html.lastIndexOf('</body>');
  return bi === -1 ? html + bar : html.slice(0, bi) + bar + html.slice(bi);
}

// เติม copyright นำหน้าข้อความแถวแรกของ <footer> ในหน้ารายงาน — ทำตอน build เฉพาะใน dist
// (ไฟล์ต้นฉบับใน reports/ ห้ามแตะ: freshHash จะทำให้ updated ของทั้ง 908 ไฟล์เด้งพร้อมกัน)
// ★ ต้องเรียก "หลัง" injectContactFooter เสมอ — รายงาน legacy ที่ไม่มี <footer> จะได้ footer จากตัวนั้น
function injectFooterCopyright(html) {
  if (html.includes(COPYRIGHT)) return html; // idempotent — เรียกซ้ำไม่ต่อข้อความซ้อน
  const fi = html.lastIndexOf('<footer');
  if (fi === -1) return html;
  const gt = html.indexOf('>', fi);
  if (gt === -1) return html;
  return html.slice(0, gt + 1) + `${COPYRIGHT} • ` + html.slice(gt + 1); // • ตามตัวคั่นของแถวนี้ (index ใช้ ·)
}

// กราฟ TA (235 KB) อยู่ใต้จอแรก → โหลดไฟล์เมื่อผู้อ่านเลื่อนใกล้ถึงเท่านั้น (PageSpeed: unused JavaScript)
// ระหว่างนั้น/โหลดไม่สำเร็จ = เห็นกราฟ SVG เดิม · เบราว์เซอร์เก่าที่ไม่มี IntersectionObserver = โหลดทันที
const taLoader = (src) => `<script>(function(){var e=document.getElementById("priceChart");if(!e)return;` +
  `function f(){var s=document.createElement("script");s.src="${src}";document.body.appendChild(s)}` +
  `if(!("IntersectionObserver"in window))return f();` +
  `var o=new IntersectionObserver(function(r){if(r.some(function(x){return x.isIntersecting})){o.disconnect();f()}},{rootMargin:"900px"});` +
  `o.observe(e.closest(".chart-wrap")||e)})()</script>`;

// เนื้อหาหลักของหน้าอยู่ใน <main> (โปรแกรมอ่านหน้าจอข้ามไปเนื้อหาได้) — ครอบตั้งแต่ใน .wrap จนก่อน <footer> ตัวสุดท้าย
// ไม่มี .wrap/<footer> หรือ footer อยู่นอก .wrap (รายงานรูปแบบเก่า) → คืนค่าเดิม ไม่ให้แท็กซ้อนผิด
function wrapMain(html) {
  if (html.includes('<main')) return html;
  const open = '<div class="wrap">', a = html.indexOf(open), z = html.lastIndexOf('<footer');
  if (a === -1 || z < a) return html;
  const s = a + open.length, inner = html.slice(s, z).replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '');
  if ((inner.match(/<div\b/g) || []).length !== (inner.match(/<\/div>/g) || []).length) return html;
  return html.slice(0, s) + '\n<main id="main" tabindex="-1">' + html.slice(s, z) + '</main>\n' + html.slice(z);
}

// inject config + script TA เฉพาะรายงานแบบ template ใน dist (source ยัง content-only)
// currency มาจาก stock-meta (ISO) · dec = ทศนิยมราคา (THB 2 ตำแหน่ง, ราคา<1 = 4)
function injectTA(html, symbol, rd, meta, taAsset, deal) {
  if (!rd) return html;                       // รายงาน legacy (ไม่มี report-data) → ข้าม
  const cur = meta && meta.currency === 'THB' ? 'THB' : 'USD';
  // rd ที่นี่เป็น report-data ดิบจาก parseJsonScript (ไม่ผ่าน validateReportData เสมอ) — v2 ไม่มี gauge.cur
  // (สำเนาราคาเดียวอยู่ที่ values.px) ⇒ ต้องแยกอ่านตาม v2/v1 ไม่งั้นราคา <1 ของ v2 (เช่น HENG/NRF/RS/S/VGI)
  // จะอ่านได้ 0 แล้ว dec ตกเป็น 2 ตำแหน่งผิด (ควรเป็น 4)
  const px = (RV.isV2(rd) ? (rd.values && rd.values.px) : (rd.gauge && rd.gauge.cur)) || 0;
  const dec = px && px < 1 ? 4 : 2;
  const t = { ...THEME_DEFAULTS, ...(rd.theme || {}) };
  const cfg = { sym: symbol, cur, fv: rd.fv, accent: t.accent, accentDark: t.accentDark, dec, ...(deal ? { deal: true } : {}) };
  // escape '<' กัน </script>/<!-- breakout — เป็นชั้นสอง: allowlist ใน validateReportData กัน '<'/'>' ที่ต้นทางแล้ว
  // แต่ injectTA รับ rd ดิบจาก parseJsonScript ซึ่ง "ไม่ผ่าน validate" ถ้าไฟล์ไม่มี marker TEMPLATE (expandReport = identity)
  const cfgJson = JSON.stringify(cfg).replace(/</g, '\\u003c');
  // function replacer → ไม่ตีความ $&/$$/$`/$'/$1 ใน cfgJson (accent ต่อหุ้นเป็นค่าดิบ อาจมี $ ได้)
  return html.replace('</body>', () => `<script>window.__TA_CFG__=${cfgJson}</script>\n${taLoader('/' + taAsset)}\n</body>`);
}

// แทรก <style> ของปุ่มโหวตเข้าไปใน <head>
function injectVoteStyle(html) {
  const style =
    `\n<style>.votebar .vbtn{font:inherit;cursor:pointer;border:1px solid #d7dbe2;background:#fff;` +
    `border-radius:8px;padding:1px 8px;margin-left:4px;color:#5f6675;line-height:1.9}` +
    `.votebar .vbtn:hover{border-color:#1a73e8;color:#1a73e8}` +
    `.votebar .vbtn.on{border-color:#1a73e8;background:#e8f0fe;color:#1557b0;font-weight:600}</style>\n`;
  const hi = html.lastIndexOf('</head>');
  return hi === -1 ? style + html : html.slice(0, hi) + style + html.slice(hi);
}

// แทรกสคริปต์ นับยอดวิว + จัดการ Like/Dislike (inline, same-origin) ก่อน </body> — ฝัง symbol ตอน build
// view: POST ครั้งแรกของ session แล้ว GET ครั้งถัด ๆ (กันนับซ้ำด้วย sessionStorage)
// vote: เก็บสถานะโหวตของผู้ใช้ใน localStorage แล้วส่ง from→to ให้ server คำนวณ delta (∈ -1..1) เอง (กันยิงเลขมั่ว)
function injectViewVoteScript(html, symbol) {
  const S = JSON.stringify(symbol);
  const script =
    `\n<script>(function(){` +
    `function gid(i){return document.getElementById(i)}` +
    `var S=${S},vk="vc:"+S,lk="vote:"+S;` +
    `var num=gid("viewNum"),box=gid("viewCount"),bar=gid("voteBar");` +
    `var lb=gid("likeBtn"),db=gid("dislikeBtn"),ln=gid("likeNum"),dn=gid("dislikeNum");` +
    `function getVote(){try{return localStorage.getItem(lk)}catch(e){return null}}` +
    `function setVote(v){try{v?localStorage.setItem(lk,v):localStorage.removeItem(lk)}catch(e){}}` +
    `var vote=getVote();` +
    `function hi(){if(lb)lb.className="vbtn"+(vote==="like"?" on":"");if(db)db.className="vbtn"+(vote==="dislike"?" on":"")}` +
    `function fill(d){if(!d||d.error)return;` +
    `if(typeof d.count==="number"&&num){num.textContent=d.count.toLocaleString();if(box)box.hidden=false;}` +
    `if(typeof d.likes==="number"&&ln)ln.textContent=d.likes.toLocaleString();` +
    `if(typeof d.dislikes==="number"&&dn)dn.textContent=d.dislikes.toLocaleString();` +
    `if(bar)bar.hidden=false;hi();}` +
    `${VOTE_ID.JS}function api(path,method){return fetch(path,{method:method,headers:path.indexOf("/api/vote/")===0?{"x-vote-id":vid()}:{}}).then(function(r){` +
    `if(method==="POST"&&r.status===429&&path.indexOf("/api/views/")===0)return fetch(path).then(function(r2){return r2.json()});` +
    `if(!r.ok&&path.indexOf("/api/vote/")===0)return null;return r.json();});}` +
    `var seen=null;try{seen=sessionStorage.getItem(vk)}catch(e){}` +
    // ตั้ง flag "นับแล้ว" เฉพาะตอน POST นับเพิ่มสำเร็จจริง (d.count เป็นตัวเลข) — ถ้า request พลาดจะ retry รอบหน้า ไม่ล็อกเป็น GET-only
    `api("/api/views/"+encodeURIComponent(S),seen?"GET":"POST").then(function(d){fill(d);if(!seen&&d&&typeof d.count==="number"){try{sessionStorage.setItem(vk,"1")}catch(e){}}}).catch(function(){});` +
    `var busy=false;function send(to){if(busy)return;busy=true;` +
    `api("/api/vote/"+encodeURIComponent(S)+"?to="+to,"POST").then(function(d){if(!d)return;vote=(to==="none")?null:to;setVote(vote);fill(d);})` +
    `.catch(function(){}).then(function(){busy=false;});}` +
    `if(lb)lb.addEventListener("click",function(){send(vote==="like"?"none":"like")});` +
    `if(db)db.addEventListener("click",function(){send(vote==="dislike"?"none":"dislike")});` +
    // วันที่อัปเดตบนการ์ด header → "1 วันก่อน" (นับวันปฏิทินฝั่งผู้ชม · no-JS เห็นวันจริง · title มีวันเต็ม)
    `var du=gid("updRel");if(du){var p=(du.getAttribute("data-updated")||"").split("-");` +
    `if(p.length===3){var nw=new Date(),t0=new Date(nw.getFullYear(),nw.getMonth(),nw.getDate()).getTime(),` +
    `df=Math.round((t0-new Date(+p[0],+p[1]-1,+p[2]).getTime())/864e5);` +
    `if(isFinite(df)&&df>=0)du.textContent=df===0?"วันนี้":df+" วันก่อน";}}` +
    `})();</script>\n`;
  const bi = html.lastIndexOf('</body>');
  return bi === -1 ? html + script : html.slice(0, bi) + script + html.slice(bi);
}

// ── ถอดอีโมจิประดับ (spec §4.3) — ยิงเฉพาะ 5 ช่องที่รู้จักจาก skeleton ห้ามกวาดทั้งเอกสาร ──
// (build ไม่มี DOM parser — กวาดทั้งไฟล์จะกินอีโมจิที่ analyst ตั้งใจใช้ใน prose catalyst/risk ด้วย)
// รองรับทั้งอักขระ Unicode ตรง และ HTML entity (decimal/hex, VS16 มี/ไม่มี) — รายงานเก่าบางไฟล์เข้ารหัสอีโมจิเป็น entity
// (เช่น &#128059; / &#x1F43B; = 🐻) ซึ่ง browser ยัง render เป็นอีโมจิเหมือนเดิม จึงต้องจับคู่กับ anchor เดิม ไม่ใช่กวาดทั้งเอกสาร
// เพิ่ม flag 'i' เพราะเลขฐาน 16 ใน entity อาจมาทั้งตัวพิมพ์เล็ก/ใหญ่ (&#x1f43b; vs &#x1F43B;) — ไม่กระทบ tag/class ที่เป็นตัวพิมพ์เล็กอยู่แล้ว
const EMOJI_SLOTS = [
  [/(<div class="top"><span>)\s*(?:🐻|&#128059;|&#x1F43B;|⚖️|⚖|&#9878;(?:&#65039;|&#xFE0F;)?|&#x2696;(?:&#65039;|&#xFE0F;)?|🚀|&#128640;|&#x1F680;)\s*/giu, '$1'],   // ป้ายฉาก Bear/Base/Bull
  [/(<label>)\s*(?:🧮|&#129518;|&#x1F9EE;)\s*/giu, '$1'],                                  // calc label
  [/(<div class="zone">)\s*(?:💡|&#128161;|&#x1F4A1;)\s*/giu, '$1'],                       // กลยุทธ์
  [/(<b>)\s*(?:⚠️?|&#9888;(?:&#65039;|&#xFE0F;)?|&#x26A0;(?:&#65039;|&#xFE0F;)?)\s*(คำเตือน)/giu, '$1$2'],                          // disclaimer
  [/(<h3><span class="ic">[▲▼]<\/span>)\s*[\u{1F300}-\u{1FAFF}]\s*/gu, '$1'], // cr h3 (กันเผื่อรายงานเก่าบางใบ)
];
function stripDecorEmoji(html) {
  for (const [re, rep] of EMOJI_SLOTS) html = html.replace(re, rep);
  return html;
}

// ป้ายย่อบน nav — ชื่อเต็มยาวรวม ~1,160px ล้นแม้จอ 1280 (feedback เจ้าของ 12 ส.ค.)
const NAV_SHORT = {
  'ราคาย้อนหลัง ~1 ปี': 'ราคา ~1 ปี',
  'การประเมินมูลค่า': 'มูลค่า',
  'ราคาปัจจุบัน vs โซนต่างๆ': 'โซนราคา',
  'Margin of Safety': 'MOS',
  'คาดการณ์ผลตอบแทน 3 ปี': 'ผลตอบแทน 3 ปี',
  'ปัจจัยบวก & ความเสี่ยง': 'บวก & เสี่ยง',
  'สรุปภาพรวม': 'สรุป',
};
// ── section nav แบบ static (spec §4.3) — สร้างตอน build: ใช้ได้แม้ JS ปิด · scroll-spy เป็น enhancement ──
function injectSectionNav(html) {
  const secs = [];
  let i = 0;
  html = html.replace(/<section>(\s*<div class="s-head">[\s\S]*?<h2>([\s\S]*?)<\/h2>)/g, (m, rest, title) => {
    const id = 'sec' + (++i);
    const stripped = title.replace(/<[^>]*>/g, '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    secs.push({ id, title: NAV_SHORT[stripped] || stripped });
    return `<section id="${id}">` + rest;
  });
  if (secs.length < 3) return html; // รายงาน legacy/โครงไม่ครบ → ไม่แทรก (อย่าเดา)
  const nav = `<nav id="secnav" aria-label="สารบัญรายงาน"><div class="sn-in">` +
    secs.map((s, j) => `<a href="#${s.id}"><b>${j + 1}</b><span>${esc(s.title)}</span></a>`).join('') +
    `</div></nav>`;
  const spy = `<script>(function(){var L=[].slice.call(document.querySelectorAll('#secnav a')),S=L.map(function(a){return document.getElementById(a.getAttribute('href').slice(1))});if(!('IntersectionObserver'in window))return;var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;var i=S.indexOf(e.target);L.forEach(function(a,j){a.classList.toggle('on',i===j);if(i===j)a.scrollIntoView({block:'nearest',inline:'center'})})})},{rootMargin:'-62px 0px -70% 0px'});S.forEach(function(s){if(s)io.observe(s)})})();</script>`;
  const hi = html.indexOf('</header>');
  if (hi === -1) return html;
  html = html.slice(0, hi + 9) + '\n' + nav + html.slice(hi + 9);
  const bi = html.lastIndexOf('</body>');
  return bi === -1 ? html + spy : html.slice(0, bi) + spy + '\n' + html.slice(bi);
}

// แทรก meta สำหรับ Social share card (Open Graph + Twitter) + description + canonical เข้า <head>
// — ฉีดเฉพาะใน dist/ (ต้นฉบับ reports/ ไม่แตะ) · ใช้ content="https://…" (gate สแกนเฉพาะ href/src จึงไม่โดนแฟลก)
//   canonical = URL เต็มของโดเมนหลัก — แบบ relative ทำให้ www/workers.dev อ้างตัวเองเป็นต้นฉบับ (check-site อนุญาตโดเมนนี้แล้ว)
function injectShareMeta(html, r) {
  const cleanUrl = SITE_ORIGIN + '/' + encodeURIComponent(r.symbol); // /<SYM> (clean URL)
  const title = SP.reportTitle(r), desc = SP.reportDesc(r); // ข้อความเปลี่ยนเฉพาะใน dist — แก้ใน reports/ จะทำให้ updated เด้งทั้งเว็บ
  const tags = [
    OLD_HOST_JS,
    `<link rel="canonical" href="${escAttr(cleanUrl)}">`,
    `<meta name="description" content="${escAttr(desc)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${SP.BRAND}">`,
    `<meta property="og:locale" content="th_TH">`,
    `<meta property="og:title" content="${escAttr(title)}">`,
    `<meta property="og:description" content="${escAttr(desc)}">`,
    `<meta property="og:url" content="${escAttr(cleanUrl)}">`,
    `<meta property="og:image" content="${escAttr(ogOf(r))}">`,
    `<meta property="og:image:width" content="${OGI.W}">`,
    `<meta property="og:image:height" content="${OGI.H}">`,
    `<meta property="og:image:alt" content="${escAttr(r.symbol)} — ${SP.BRAND}">`,
    ...(r.published ? [`<meta property="article:published_time" content="${escAttr(r.published)}">`] : []),
    `<meta property="article:modified_time" content="${escAttr(r.updated)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escAttr(title)}">`,
    `<meta name="twitter:description" content="${escAttr(desc)}">`,
    `<meta name="twitter:image" content="${escAttr(ogOf(r))}">`,
    '<meta name="robots" content="max-image-preview:large">',
  ].join('\n');
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${esc(title)}</title>`);
  const at = html.indexOf('</title>');
  if (at !== -1) { const i = at + '</title>'.length; return html.slice(0, i) + '\n' + tags + html.slice(i); }
  const hi = html.lastIndexOf('</head>');
  return hi === -1 ? tags + '\n' + html : html.slice(0, hi) + tags + '\n' + html.slice(hi);
}

// แทนข้อความ "สร้างด้วย stock-analyzer workflow" ใน footer ต้นฉบับ ด้วยเครดิตโมเดล AI ที่ใช้วิเคราะห์
// (ดึงจาก meta ai-model ต่อ report → ระบุรุ่นที่สร้างรายงานนั้นจริง · ทำตอน build เฉพาะใน dist)
function injectModelCredit(html, model) {
  const maker = RM.GPT_MODEL_FMT.test(model) ? 'OpenAI' : AI_MAKER;
  const credit = `🤖 วิเคราะห์และจัดทำด้วย AI · <b>${escAttr(model)}</b> · ${maker}`;
  const re = /สร้างด้วย\s*stock-analyzer\s*workflow/i;
  if (re.test(html)) return html.replace(re, () => credit); // function replacer → ไม่ตีความ $ ใน credit (ชื่อโมเดลมาจาก meta ของไฟล์)
  // ไม่พบข้อความเดิม → ผนวกเครดิตเข้าใน <footer> ท้ายสุด (กันรายงานที่ไม่มีบรรทัดนี้ ให้ยังมี attribution)
  const fi = html.lastIndexOf('</footer>');
  return fi === -1 ? html : html.slice(0, fi) + ` • ${credit}` + html.slice(fi);
}

// ── แถวป้ายบนหัวรายงาน: ป้ายตลาด (คงข้อความเดิม) + ชิป tag จาก tags.json ─────────
// inject เฉพาะใน dist — ไฟล์ต้นฉบับใน reports/ ไม่ถูกแตะ เพราะ freshHash จะทำให้
// updated ของทั้ง 908 ไฟล์เด้งพร้อมกัน (พังการเรียงหน้าแรก + dedup 7 วัน + staleness)
// idempotent ด้วย guard ท้ายนี้เอง (เช็คว่า render ไปแล้วหรือยัง) — ไม่ใช่ผลข้างเคียงจาก TAG_RUN_RE
// ที่แมตช์เฉพาะ <span> ไม่แมตช์ <a> เพราะผลข้างเคียงนั้นจริงแค่ตอน market เป็น TH/US (ป้ายตลาดกลายเป็น
// <a>) — ตอน market เป็น null ป้ายตลาดยังเป็น <span class="tag"> เดิม เรียกซ้ำจะเจอ 1 span แล้วเข้าใจผิด
// ว่าเป็น skeleton ใหม่ ต่อชิปซ้ำ (บั๊กจริง ก่อนมี guard นี้)
const TAG_RUN_RE = /(?:<span class="tag">[^<]*<\/span>\s*)+/;
const MARKET_HREF = { TH: '/?market=TH', US: '/?market=US' };
function renderTagRow(html, { symbol, market, tagData, vocab }) {
  if (html.includes('<a class="tag" href="/tag/')) return html; // render ไปแล้ว → ไม่ทำซ้ำ (ครอบทุกค่า market)
  const m = html.match(TAG_RUN_RE);
  if (!m) return html;
  const spans = [...m[0].matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((x) => x[1]);
  // span แรก = ตลาดเสมอ · ที่เหลือ (sector/niche กี่ป้ายก็ได้) ถูกแทนด้วยชิปที่ลิงก์ไปหน้าธีม
  const slugs = tagData ? tagData.tags[symbol] || [] : [];
  // สร้างชิปก่อนตัดสินใจ — ถ้าไม่มี tag เลย "หรือ" slug ทุกตัวหายจาก vocab (version drift/slug ถูกลบ/เปลี่ยนชื่อ)
  // ก็คืน html เดิมทั้งแถวเหมือนกัน (คงป้าย free-text เดิมไว้ ดีกว่าทำข้อมูลหาย) — gate E40 เป็นตัวฟ้องแทน
  const chips = slugs
    .filter((s) => vocab.bySlug.has(s))
    .map((s) => `<a class="tag" href="/tag/${s}">${esc(vocab.bySlug.get(s).label)}</a>`);
  if (!chips.length) return html;
  // หมวดมาก่อนธีม (กว้าง → แคบ) — คลังที่ไม่มีชั้นหมวดได้แถวเดิมทุก byte
  const cat = tagLib.categoryOf(slugs, vocab);
  if (cat) chips.unshift(`<a class="tag" href="/group/${cat.slug}">${esc(cat.label)}</a>`);
  const href = MARKET_HREF[market];
  // spans[0] เป็น HTML ที่ valid อยู่แล้ว (capture ด้วย [^<]* ตรงจาก source เดิม กัน '<' อยู่แล้ว) —
  // ห้าม esc() ซ้ำ ไม่งั้น entity เดิม (เช่น &amp;) จะกลายเป็น &amp;amp; (double-escape เหมือนที่ decodeEntities
  // กันไว้ตอนอ่าน) · ต่างจาก label ของชิปที่มาจาก tags-vocab.json เป็น plain text ซึ่งยังต้อง esc() ตามเดิม
  const mkt = href
    ? `<a class="tag" href="${href}">${spans[0]}</a>`
    : `<span class="tag">${spans[0]}</span>`;
  const row = [mkt, ...chips].join('\n      ') + '\n    ';
  // function replacer → ไม่ตีความ $&/$$/$`/$'/$1 ใน row (ป้ายตลาดหรือ label ชิปอาจมี $)
  return html.replace(TAG_RUN_RE, () => row);
}

const saveInfo = (r) => ({ name: shortName(r), mk: r.metrics && r.metrics.market === 'TH' ? 'TH' : 'US', px: r.quote && r.quote.price > 0 ? r.quote.price : null, date: r.priceDate || null });
const priceText = (r) => (r.quote && r.quote.price > 0 ? SP.money(r.quote.price, r.quote.currency) : '');
// ตกแต่งไฟล์รายงานก่อนเขียนลง dist: share meta + เครดิตโมเดล + footer ติดต่อ + ตัวนับยอดวิว + ปุ่ม Like/Dislike
function decorateReport(html, r) {
  const model = r.aiModel || AI_MODEL;
  let h = stripDecorEmoji(html);
  h = injectSectionNav(h);
  h = renderTagRow(h, { symbol: r.symbol, market: (r.metrics && r.metrics.market) || null, tagData: TAG_DATA, vocab: TAG_VOCAB });
  h = injectShareMeta(h, r);
  h = h.replace(/<h1>(?!หุ้น)/, '<h1>หุ้น '); // ให้หัวเรื่องตรงกับคำที่คนค้น (เฉพาะ dist — แก้ใน reports/ วันที่อัปเดตจะเด้งทั้งเว็บ)
  h = injectModelCredit(h, model);
  const hs = injectHeaderStats(h, r);           // การ์ดสถิติบน header (template เท่านั้น)
  h = injectContactFooter(hs.html, hs.done);    // done → footer ไม่ใส่ views/vote ซ้ำ
  h = injectFooterCopyright(h);                 // ต้องหลัง injectContactFooter (legacy เพิ่งได้ <footer> จากตัวนั้น)
  if (!hs.done) h = injectVoteStyle(h);         // สไตล์ปุ่มโหวตแบบเก่า ใช้เฉพาะ legacy (กันชนกับ .hstats)
  h = injectViewVoteScript(h, r.symbol);
  if (hs.done) h = h.replace(/<\/body>(?![\s\S]*<\/body>)/, () => DP.saveScript(r.symbol, saveInfo(r)) + '</body>'); // ปุ่มเก็บเข้าหุ้นของฉัน
  h = h.replace(/<input id="pxIn"(?![^>]*aria-label)/, '<input id="pxIn" aria-label="ราคาหุ้นที่ต้องการคำนวณ"'); // ช่องกรอกต้องมีชื่อให้โปรแกรมอ่านหน้าจอ
  return wrapMain(h);
}

// แถบ "หุ้นที่เกี่ยวข้อง" ก่อน footer ของรายงาน — ลิงก์ <a> ธรรมดาไปรายงานอื่น (เลือกโดย tools/site-links.js)
const RELATED_STYLE = `<style>.relstk{margin-top:36px;font-size:14px;line-height:1.7;color:var(--ink)}.relstk h2{font-family:var(--display);font-size:20px;font-weight:700;margin:28px 6px 10px}.relstk h3{font-size:15px;font-weight:700;margin:14px 6px 2px}.relstk p{margin:0 6px 10px;max-width:80ch}.relstk p>a{color:#1557b0}.relstk .lab{font-weight:700;margin-top:18px}.relstk .how{color:var(--muted);font-size:13px;margin-top:6px}.relstk .chips a,.relstk .how a{display:inline-block;margin:0 6px 8px 0;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);text-decoration:none;line-height:1.4;font-size:13px}.relstk a:hover{border-color:var(--muted)}.ptw{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow)}.ptab{width:100%;border-collapse:collapse;font-size:14px}.ptab th,.ptab td{padding:10px 12px;text-align:right;white-space:nowrap;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}.ptab th{font-size:12.5px;color:var(--muted)}.ptab th:first-child,.ptab td:first-child{text-align:left;white-space:normal;min-width:130px}.ptab tr:last-child td{border-bottom:0}.ptab .me td{background:var(--card-2)}.ptab a{color:var(--ink);text-decoration:none}.ptab a b{color:#1557b0}@media(max-width:480px){.ptab th,.ptab td{padding:10px 5px;font-size:13px}.ptab th{font-size:12px}.ptab th:first-child,.ptab td:first-child{min-width:104px;padding-left:12px}.ptab tr>:last-child{padding-right:10px}.ptab td a{display:block;padding:6px 0}}.ptab small{display:block;color:var(--muted);font-size:12.5px;line-height:1.5}.relstk summary{display:flex;align-items:center;min-height:44px;margin:4px 6px;color:#1557b0;font-weight:600;cursor:pointer}.rtool{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.rtool a{display:flex;flex-direction:column;gap:10px;min-width:0;padding:18px 20px;background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);color:var(--ink);text-decoration:none}.rtool img[src*=stockfund]{transform:scale(1.3)}.rtool b{display:block;font-family:var(--display);font-size:16.5px;line-height:1.4;color:var(--blue-d)}.relstk .rtool small{display:block;margin-top:2px;font-size:14px;line-height:1.55;color:var(--muted)}.relstk .rtool a:hover{border-color:var(--blue-d)}.relstk a:focus-visible{outline:3px solid var(--blue-d);outline-offset:2px}@media(max-width:900px){.rtool{grid-template-columns:1fr 1fr}}@media(max-width:600px){.rtool{grid-template-columns:1fr;gap:10px}.rtool a{flex-direction:row;align-items:center;padding:12px 14px}.rtool img{flex:none}}@media print{.relstk{display:none}}</style>`;
const shortName = (r) => r.name.replace(` (${r.symbol})`, '').replace(/^วิเคราะห์หุ้น\s+/, '').trim();
// ราคา MOS 20/30% ที่หน้ารายงานแสดง → ใช้ข้อความเดียวกันในการ์ดสรุป
const zonesOf = (html) => {
  const [m20, m30] = ['20', '30'].map((n) => (html.match(new RegExp(`จุดซื้อ MOS ${n}%</div><div class="v[^"]*">([^<]+)<`)) || [])[1]);
  return m20 && m30 ? { m20: cleanText(m20), m30: cleanText(m30) } : null;
};
// หัวข้อความเสี่ยงตัวหนาในรายงาน (สูงสุด 3) → การ์ดสรุป · ข้ามเรื่องถูก/แพง เพราะราคาอัปเดตทุกวันแต่ข้อความไม่ขยับตาม
const risksOf = (html) => [...((html.match(/<div class="box risk">[\s\S]*?<\/ul>/) || [''])[0]).matchAll(/<li>\s*<b>([\s\S]*?)<\/b>/g)]
  .map((m) => cleanText(m[1]).replace(/[\s:：]+$/, '')).filter((x) => x && x.length <= 90 && !/MOS|Margin of Safety|วาลูเอชัน|valuation|แพง|มูลค่าเหมาะสม|upside|อัพไซด์/i.test(x)).slice(0, 3);
// หัวข้อที่มีกล่องความเสี่ยง → ลิงก์ในการ์ดสรุป
const riskHref = (html) => { const i = html.indexOf('<div class="box risk">'), id = i < 0 ? null : [...html.slice(0, i).matchAll(/<section id="(sec\d+)"/g)].pop(); return id ? '#' + id[1] : ''; };
// ctx = { self, theme, holders } — holders = HTML กล่องกองทุนที่ถือหุ้นนี้ (tools/fund-pages.js) · มี self: หุ้นที่ใช้แท็กร่วมกันขึ้นเป็นตารางเทียบ ปิดท้ายด้วยการ์ดเครื่องมือ · ไม่มี: ปุ่มลิงก์ทั้งหมด
function injectRelatedStocks(html, list, all, ctx = {}) {
  if (!list.length || html.includes('class="relstk"')) return html;
  const { self, theme } = ctx, mine = new Set((self && self.tags) || []);
  const peers = self ? list.filter((r) => (r.tags || []).some((t) => mine.has(t))) : [];
  const line = self && SP.peerLine(self, theme);
  const nav = '<div class="relstk">' + (peers.length ? `<h2>เทียบ ${esc(self.symbol)} กับหุ้นธุรกิจใกล้เคียง</h2>${line ? `<p>${line}</p>` : ''}${SP.peerTable(self, peers)}` : '') +
    // ไม่มีหุ้นธีมเดียวกัน → หุ้นถัดไปในตลาดเดียวกันกับลิงก์รายชื่อ (มีตารางแล้วไม่ต้องมี: ลิงก์ธีมและรายชื่ออยู่ในหน้าแล้ว)
    (peers.length ? '' : `<nav class="chips" aria-label="หุ้นที่เกี่ยวข้อง"><p class="lab">หุ้นที่เกี่ยวข้อง</p>${list.map((r) => `<a href="/${encodeURIComponent(r.symbol)}"><b>${esc(r.symbol)}</b> ${esc(shortName(r))}</a>`).join('')}<a href="${all.href}">${esc(all.label)}</a></nav>`) +
    (ctx.holders || '') + (self ? TP.reportLinks(self.symbol, peers.slice(0, 3).map((r) => r.symbol)) : '') + '</div>\n  ';
  const fi = html.lastIndexOf('<footer'), hi = html.indexOf('</head>');
  if (fi === -1 || hi === -1) return html;
  return html.slice(0, hi) + RELATED_STYLE + '\n' + html.slice(hi, fi) + nav + html.slice(fi);
}

// เส้นทางเหนือหัวรายงาน (หน้าแรก › รายชื่อตลาด › ชื่อย่อ) + JSON-LD — ข้อความเดียวกันทั้งที่คนเห็นและที่ Google อ่าน
const TRAIL_STYLE = `<style>.trail{margin:0 4px 12px;font-size:13px;color:var(--muted)}.trail a{color:var(--muted);display:inline-block;padding:6px 0}.trail a:hover{color:var(--ink)}@media print{.trail{display:none}}</style>`;
function injectTrail(html, r, all) {
  if (html.includes('class="trail"')) return html;
  const trail = [{ label: 'หน้าแรก', href: '/' }, ...(all.href === '/' ? [] : [all]), { label: r.symbol, href: '/' + encodeURIComponent(r.symbol) }];
  const hi = html.indexOf('</head>'), at = html.search(/<header[\s>]/);
  if (hi === -1 || at === -1) return html;
  return html.slice(0, hi) + SP.reportLd(SITE_ORIGIN, r, trail, ogOf(r)) + '\n' + TRAIL_STYLE + '\n' + html.slice(hi, at) +
    `<nav class="trail" aria-label="เส้นทาง">${SP.crumbInner(trail)}</nav>\n  ` + html.slice(at);
}

// ── จุดเด่น (standout metric) สำหรับไฮไลต์บนการ์ดหน้า index ──────────────────────
// เลือก metric ที่ "เด่นที่สุด" ของหุ้นแต่ละตัวจากเกณฑ์เชิงคุณค่า (value investing) แล้วทำเป็นป้ายเด่น ๆ
//   dir:'hi' = ค่ามากยิ่งดี · dir:'lo' = ค่าน้อยยิ่งดี (P/E) · t3/t2/t1 = เกณฑ์ เด่นมาก/เด่น/พอเด่น
//   โชว์ป้ายเฉพาะที่เด่นจริง (tier ≥ 2) · ถ้าเป็นค่าดีสุดในกลุ่มรายงานทั้งหมด → มงกุฎ 👑 "…สุดในกลุ่ม"
const HL_DEFS = [
  { k: 'mos',           lab: 'MOS',    suf: '%', dir: 'hi', t3: 30, t2: 15, t1: 5,  icon: '🛡️', cls: 'val',
    d3: 'ส่วนเผื่อปลอดภัยสูง', d2: 'ส่วนเผื่อปลอดภัยดี', lead: 'ส่วนเผื่อสูงสุดในกลุ่ม' },
  { k: 'roe',           lab: 'ROE',    suf: '%', dir: 'hi', t3: 25, t2: 18, t1: 12, icon: '💎', cls: 'qual',
    d3: 'ทำกำไรสูงมาก', d2: 'ทำกำไรเด่น', lead: 'ROE สูงสุดในกลุ่ม' },
  { k: 'dividendYield', lab: 'Yield',  suf: '%', dir: 'hi', t3: 6,  t2: 4,  t1: 3,  icon: '💰', cls: 'inc',
    d3: 'ปันผลสูง', d2: 'ปันผลดี', lead: 'ปันผลสูงสุดในกลุ่ม' },
  { k: 'pe',            lab: 'P/E',    suf: '',  dir: 'lo', t3: 8,  t2: 11, t1: 14, icon: '🏷️', cls: 'cheap',
    d3: 'ราคาถูกมาก', d2: 'ราคาน่าสนใจ', lead: 'P/E ต่ำสุดในกลุ่ม' },
];
function hlTier(def, v) {
  // P/E (dir 'lo') ติดลบ/ศูนย์ = ขาดทุน ไม่ใช่ "ถูก" → tier 0
  if (def.dir === 'lo') return v <= 0 ? 0 : v <= def.t3 ? 3 : v <= def.t2 ? 2 : v <= def.t1 ? 1 : 0;
  return v >= def.t3 ? 3 : v >= def.t2 ? 2 : v >= def.t1 ? 1 : 0;
}
// เลือกจุดเด่น 1 ค่าของหุ้น — คืน null ถ้าไม่มี metric ที่เด่นพอ (tier<2) หรือไม่มี stock-meta
// leaders: { k: ค่าดีสุดในกลุ่ม } (optional) → ถ้าหุ้นถือค่านั้น ติดมงกุฎ "…สุดในกลุ่ม"
// คะแนนเลือก: tier สำคัญสุด > เป็นผู้นำกลุ่ม > strength (กันเสมอใน tier เดียวกัน) — leader ไม่ข้าม tier
function pickHighlight(metrics, leaders) {
  if (!metrics) return null;
  leaders = leaders || {};
  let best = null;
  for (const d of HL_DEFS) {
    const v = metrics[d.k];
    if (typeof v !== 'number' || !isFinite(v)) continue;
    const tier = hlTier(d, v);
    if (tier < 2) continue;                                     // โชว์เฉพาะที่เด่นจริง
    const isLeader = leaders[d.k] != null && v === leaders[d.k];
    const strength = d.dir === 'lo' ? (d.t1 - v) / d.t1 : v / d.t3;
    const score = tier * 100 + (isLeader ? 50 : 0) + strength;
    if (!best || score > best.score) best = { d, v, tier, isLeader, score };
  }
  if (!best) return null;
  const { d, v, tier, isLeader } = best;
  const val = Math.round(v * 100) / 100;
  return {
    cls: d.cls,
    icon: isLeader ? '👑' : d.icon,
    lead: isLeader,
    value: d.lab + ' ' + val + d.suf,
    desc: isLeader ? d.lead : tier === 3 ? d.d3 : d.d2,
  };
}
// ค่าดีสุดของแต่ละ metric ในกลุ่มรายงาน (max สำหรับ dir 'hi', min สำหรับ P/E) — ใช้ป้าย "…สุดในกลุ่ม"
function computeLeaders(reps) {
  const out = {};
  for (const d of HL_DEFS) {
    let best = null;
    for (const r of reps) {
      const v = r.metrics && r.metrics[d.k];
      if (typeof v !== 'number' || !isFinite(v)) continue;
      if (d.dir === 'lo' && v <= 0) continue;                   // P/E ติดลบไม่นับเป็นผู้นำ
      best = best == null ? v : d.dir === 'lo' ? Math.min(best, v) : Math.max(best, v);
    }
    out[d.k] = best;
  }
  return out;
}

// ── v3 (spec 2026-09-24): reports/<SYM>.json = ต้นฉบับ → compute → toV2Source → ทางเดิมทุกขั้น ──
// หุ้นเดียวห้ามมีทั้ง .html (v2) และ .json (v3) — ไม่งั้นไม่รู้ว่าอันไหนจริง
function reportEntries(dir) {
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && /\.(html|json)$/i.test(e.name)).map((e) => e.name);
  const sym = (n) => n.replace(/\.(html|json)$/i, '');
  const html = new Set(names.filter((n) => /\.html$/i.test(n)).map(sym));
  const both = names.filter((n) => /\.json$/i.test(n)).map(sym).filter((s) => html.has(s));
  if (both.length) throw new Error(`reports/: ${both.join(', ')} มีทั้ง .html และ .json (ลบไฟล์ v2 ออกเมื่อย้ายเป็น v3)`);
  return names;
}
// updated ของแถว manifest (spec §8 · Plan 4b D1): hash ตรง = คงเดิม · ใบ migrate (meta.migratedFrom) ที่แถว committed ยังถือ hash v2 = คง
// updated ที่ migrator ลอกมาจาก HEAD:reports.json · นอกนั้น = ประทับ now (รวมไม่มีแถวเดิม — ไม่มีอะไรให้คง)
// + display-fix: ใบที่ remigrate แทนใบ migrate เดิม (meta.migratedFrom.prevHash = hash ของใบเดิมในแถว committed) = คง updated ของ v2 เหมือนกัน
//   (ถอดใหม่จากหน้า v2 เดิม ไม่ใช่งานวิเคราะห์ใหม่) · แก้ใบหลัง build ครั้งแรก = แถวถือ hash ใหม่แล้ว ⇒ ประทับ now ตามปกติ
// วันที่รายงานขึ้นเว็บครั้งแรก — เก็บใน reports.json แล้วไม่ขยับอีก · หุ้นใหม่ = เวลา build ครั้งแรก
const publishedFor = (old, updated) => (old && old.published && old.published < updated ? old.published : old && old.published ? updated : old ? null : updated);
function updatedFor(old, h, mf, nowISO) {
  if (old && old.hash === h && old.updated) return old.updated;
  if (mf && old && old.hash === mf.v2Hash && mf.updated) return mf.updated;
  if (mf && old && mf.prevHash && old.hash === mf.prevHash && mf.updated) return mf.updated;
  return nowISO;
}
function loadReportSource(dir, name, seeds) {
  const symbol = name.replace(/\.(html|json)$/i, '');
  const raw = fs.readFileSync(path.join(dir, name), 'utf8');
  if (/\.json$/i.test(name)) {
    const doc = JSON.parse(raw);
    if (doc.symbol !== symbol) throw new Error(`${name}: symbol "${doc.symbol}" ไม่ตรงชื่อไฟล์`);
    const view = V3C.compute(doc, { seeds });
    return { symbol, file: symbol + '.html', content: V3R.toV2Source(doc, view), hash: V3IO.freshHash(doc), v3: true, migratedFrom: (doc.meta && doc.meta.migratedFrom) || null, analysisDate: (doc.meta && doc.meta.analysisDate) || null, priceDate: (doc.market && doc.market.priceDate) || null, val: MP.valuationOf(view) };
  }
  return { symbol, file: name, content: raw, hash: freshHash(raw), v3: false, migratedFrom: null };
}
const SEEDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'seeds.json'), 'utf8'));

// export ฟังก์ชันให้ unit-test (test/build-test.js) — ต้องอยู่ก่อนโค้ดที่รัน build จริง
module.exports = { wrapMain, publishedFor, THEME_DEFAULTS, extractMeta, extractMetrics, freshHash, injectModelCredit, injectContactFooter, injectFooterCopyright, COPYRIGHT, injectTA, parseJsonScript, decorateReport, renderTagRow, pickHighlight, computeLeaders, HL_DEFS, AI_MODEL, AI_MAKER, expandReport, renderHead, renderEngine, validateReportData, THEME_DEFAULTS, deriveTheme, stripDecorEmoji, injectSectionNav, reportEntries, loadReportSource, updatedFor, injectRelatedStocks, injectShareMeta, injectTrail };
// ถูก require เข้ามาเพื่อเทส → ส่งออกฟังก์ชันแล้วหยุด ไม่รัน build (top-level return ใช้ได้ใน CommonJS module)
if (require.main !== module) return;

// ---- 1) เตรียมโฟลเดอร์ dist ----
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// ---- 2) โหลด manifest เดิม (เพื่อรักษาวันที่อัปเดตของไฟล์ที่ไม่เปลี่ยน) ----
const prev = {};
if (fs.existsSync(MANIFEST)) {
  try {
    for (const r of JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))) prev[r.symbol] = r;
  } catch {
    log('⚠️  อ่าน reports.json เดิมไม่ได้ — สร้างใหม่');
  }
}
// ประทับเวลา "ตอนนี้" ตามเวลาไทย (CLAUDE.md §7 — ทุกการคิด "วันนี้" ใช้ Asia/Bangkok เหมือน tools/ ตัวอื่น)
//   toISOString() = UTC ⇒ build ตอน 18:00 UTC (= 01:00 น. วันถัดไปที่ไทย) จะโชว์ "อัปเดตล่าสุด" เป็นเมื่อวาน
//   คง offset +07:00 ไว้ให้ยังเป็น ISO 8601 เต็ม (article:modified_time + reports.json ต้องการ instant จริง
//   ไม่ใช่แค่ YYYY-MM-DD) แต่ .slice(0,10) ได้วันปฏิทินไทยตรง ๆ ทุกจุดที่ตัดวันจากค่านี้
//   เรียงแบบ string ยังถูก: wall-clock ไทย = instant+7h จึงมากกว่าสตริง "…Z" ของ record เก่าทุกตัวเสมอ
const nowISO = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T') + '+07:00';

// ---- 2.5) TA chart bundle: vendor + engine + glue → ไฟล์ shared เดียว (immutable cache ข้ามทุกรายงาน) ----
// ทำก่อน loop รายงาน (ข้อ 3) เพราะแต่ละรายงานต้อง inject <script src="/{TA_ASSET}"> ที่รู้ hash แล้ว
const taSrc = ['vendor/lightweight-charts.standalone.production.js', 'ta-engine.js', 'ta-chart.js']
  .map((f) => fs.readFileSync(path.join(ROOT, '_template', f), 'utf8')).join('\n;\n');
const taHash = crypto.createHash('sha256').update(taSrc).digest('hex').slice(0, 8);
const TA_ASSET = `assets/ta-${taHash}.js`;
for (const d of ['assets', `og/${OGI.GEN}`, 'data']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
fs.writeFileSync(path.join(OUT, 'assets', `ta-${taHash}.js`), taSrc);
// หน้าเครื่องมือ /tools/* ใช้ bundle ของตัวเอง ไม่แตะไฟล์กราฟของรายงาน
const toolSrc = `window.__GT_KIT__="/${DP.KIT_FILE}";\n` + ['engine.js', 'ui.js'].map((f) => fs.readFileSync(path.join(ROOT, '_template', 'tools', f), 'utf8')).join('\n;\n');
const TOOL_ASSET = SITE.put('tools.js', toolSrc).slice(1);
log('assets:', TA_ASSET, TOOL_ASSET);

// ---- 3) อ่านรายงานจาก reports/ → flatten ลง dist/ ----
const DEALS = DN.loadDeals();
const FIN_FILE = path.join(ROOT, 'financials.json');   // งบย้อนหลังรายปี — tools/fetch-financials.js เขียน
const FINANCIALS = fs.existsSync(FIN_FILE) ? JSON.parse(fs.readFileSync(FIN_FILE, 'utf8')) : {};
const reports = [];
if (fs.existsSync(REPORTS_DIR)) {
  for (const name of reportEntries(REPORTS_DIR)) {
    const { symbol, file, content, hash: h, migratedFrom, analysisDate, priceDate, val } = loadReportSource(REPORTS_DIR, name, SEEDS);   // v2: hash = freshHash(content) เดิม
    const old = prev[symbol];
    const updated = updatedFor(old, h, migratedFrom, nowISO); // เปลี่ยน → ประทับเวลาใหม่ (ใบ migrate คง updated v2 — D1)

    // คำโปรยของการ์ด/reports.json ต้องอ่านจากหน้าที่แทน token {{rd:…}} แล้ว
    const rec = { symbol, file, ...extractMeta(content.includes('{{rd:') ? expandReport(content) : content, symbol), metrics: extractMetrics(content), updated, hash: h };
    rec.published = publishedFor(old, updated);
    rec.tags = tagLib.tagsOf(symbol, TAG_DATA);
    const deal = DEALS[symbol];
    if (deal) rec.metrics = DN.clearMetrics(rec.metrics);
    rec.analysisDate = analysisDate || null;   // in-memory — กล่องสรุปบนหน้ารายงาน
    const fin = FINANCIALS[symbol];
    rec.priceDate = priceDate || null;   // in-memory — หน้าวันนี้มีอะไรเปลี่ยน
    Object.assign(rec, SP.finMarks(fin, val));   // รายงานไม่ได้ระบุ ROE → ตารางเทียบและอันดับใช้ ROE จากงบ (ไม่แตะ metrics: การ์ดต้องตรง stock-meta)
    rec.mcap = val && val.currency === 'THB' && val.shares > 0 && val.px > 0 ? val.shares * val.px : null; // in-memory — หน้าจัดอันดับมูลค่าตลาดหุ้นไทย
    rec.growth = SP.growthOf(fin); // in-memory — หน้าจัดอันดับรายได้โต
    rec.val = val || null;   // in-memory — หน้าวิธีประเมินมูลค่านับวิธีและหยิบตัวอย่างจากค่าที่รายงานคิดไว้
    rec.deal = !!deal;   // in-memory เท่านั้น (เหมือน accent) — ใช้ทำ title/description และคัดออกจากหน้าจัดอันดับ
    reports.push(rec);
    // report-data/stock-meta ดิบ (จาก source ต้นฉบับ) → ให้ injectTA ประกอบ __TA_CFG__ ; รายงาน legacy (ไม่มี report-data) → rd=null → injectTA ข้าม
    const rd = parseJsonScript(content, 'report-data');
    const meta = parseJsonScript(content, 'stock-meta');
    rec.quote = meta ? { price: meta.price, fairValue: meta.fairValue, currency: meta.currency } : null;
    rec.chart = (rd && rd.chart && rd.chart.data) || null;   // in-memory — เทียบราคาวันวิเคราะห์กับกราฟที่ปรับการแตกหุ้นแล้ว (report-view.js)
    // สีแบรนด์ไปการ์ดหน้าแรก — in-memory เท่านั้น (spec §5.2.1: ห้ามลง reports.json)
    const _th = { ...THEME_DEFAULTS, ...((rd && rd.theme) || {}) };
    rec.accent = bt.effectiveHex(_th.accent, '#ffffff');
    rec.accentDark = bt.effectiveHex(_th.accentDark, '#ffffff');
    const ogCat = tagLib.categoryOf(TAG_DATA.tags[symbol], TAG_VOCAB);
    const img = OGI.ogImage({ symbol, market: rec.metrics && rec.metrics.market, category: ogCat && ogCat.slug });
    if (img) { rec.og = `/og/${OGI.GEN}/${encodeURIComponent(symbol)}.jpg`; fs.writeFileSync(path.join(OUT, 'og', String(OGI.GEN), symbol + '.jpg'), img); }
    // expandReport: source แบบ template (content-only) → inject โครงที่ใช้ร่วม ; source เก่า → identity (ไม่เปลี่ยน)
    // injectTA ครอบผลลัพธ์สุดท้าย เพิ่ม __TA_CFG__ + ตัวโหลด /assets/ta-*.js เฉพาะใน dist (เหมือน decorateReport)
    fs.writeFileSync(path.join(OUT, file), injectTA(decorateReport(deal ? DN.clearMeta(expandReport(DN.applyDeal(content, deal, symbol)), symbol) : expandReport(content), rec), symbol, rd, meta, TA_ASSET, !!deal)); // hash อิงต้นฉบับ, share meta+footer+ตัวนับ+TA ใส่เฉพาะใน dist
    log('report:', file, updated === nowISO ? '(updated)' : '');
  }
} else {
  log('⚠️  ไม่พบโฟลเดอร์ reports/ — สร้างแล้ววางไฟล์ <SYMBOL>.html ไว้ในนั้น');
}

// เรียงตามวันที่อัปเดตล่าสุดก่อน, เสมอกันเรียงตามชื่อย่อ
reports.sort((a, b) =>
  a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.symbol.localeCompare(b.symbol)
);

// ---- 4) เขียน manifest ----
// ตัวที่ root (committed): มี hash ไว้ตรวจการเปลี่ยนแปลงรอบหน้า
// เขียนแล้วค่อยสลับชื่อ: verify รัน build พร้อมเทสอื่น ใครอ่านอยู่ต้องไม่เจอไฟล์ครึ่งเดียว
fs.writeFileSync(
  MANIFEST + '.tmp-' + process.pid,
  JSON.stringify(reports.map(({ symbol, file, name, title, desc, published, updated, hash, metrics, tags }) => ({ symbol, file, name, title, desc, ...(published ? { published } : {}), updated, hash, metrics, tags })), null, 2) + '\n'
);
fs.renameSync(MANIFEST + '.tmp-' + process.pid, MANIFEST);
// ตัว public ใน dist (เสิร์ฟที่ /reports.json) — ไม่ใส่ hash, เพิ่ม url + metrics (สำหรับเรียงฝั่ง client)
fs.writeFileSync(
  path.join(OUT, 'reports.json'),
  JSON.stringify(reports.map(({ symbol, file, name, title, desc, updated, metrics, tags }) => ({ symbol, file, name, title, desc, updated, url: '/' + encodeURIComponent(symbol), metrics, tags })), null, 2) + '\n'
);
for (const [f, body] of [[DP.PLUS_FILE, DP.PLUS], [DP.PORT_FILE, DP.PORT_LIB], [DP.PASS_FILE, DP.PASS_LIB], [DP.KIT_FILE, DP.KIT], ['sw.js', DP.SW], ['manifest.webmanifest', APP.MANIFEST]]) fs.writeFileSync(path.join(OUT, f), body);
// ฉบับย่อให้ Worker ตรวจชื่อหุ้น {SYM: ตลาด} — reports.json 1.2 MB ทำให้ isolate ใหม่ใช้ CPU เกิน 10 ms ของแพ็กเกจฟรี
fs.writeFileSync(path.join(OUT, 'symbols.json'), JSON.stringify(Object.fromEntries(reports.map((r) => [r.symbol.toUpperCase(), (r.metrics && r.metrics.market) || 'US']))) + '\n');

// รายชื่อ tag ที่จะมีหน้าจริง — คำนวณตรงนี้เพราะ sitemap (ข้อ 4.5) ต้องใช้
// ส่วนตัวหน้าถูกสร้างท้ายไฟล์ (ข้อ 7) เพราะต้องรอ cardHtml + INDEX_STYLE
// bySymbol hoisted ขึ้นมาจากท้ายไฟล์ — ต้องใช้ตั้งแต่ตรงนี้เพื่อกรอง "สมาชิกที่มีรายงานจริง"
const bySymbol = new Map(reports.map((r) => [r.symbol, r]));
const tagMembers = tagLib.membersOf(TAG_DATA);
// สมาชิกที่ "มีรายงานจริง" เท่านั้น — tags.json อาจค้าง symbol ที่ถูกลบรายงานแล้ว (delisting ตาม CLAUDE.md §9
// ไม่มีขั้นล้าง tags.json) ⇒ ทุกที่ที่อ้าง "สมาชิกของ tag" (หน้า tag, sitemap, related-nav, แถวแท็กยอดนิยม)
// ต้องผ่านตัวกรองนี้เสมอ กันแท็กที่สมาชิกถูกลบหมดหลุดไปมีหน้า/ลิงก์เปล่า
const liveMembersOf = (slug) => (tagMembers.get(slug) || []).filter((s) => bySymbol.has(s));
const tagPageSlugs = [...tagMembers.keys()].filter((s) => TAG_VOCAB.bySlug.has(s) && liveMembersOf(s).length > 0).sort();

// ---- 4.4) ลิงก์ระหว่างรายงาน + หน้ารายชื่อหุ้นแยกตลาด (/all/th, /all/us) ----
// ทำหลังอ่านครบทุกใบ เพราะต้องรู้ชื่อ/แท็กของหุ้นอื่นก่อน · หน้ารายชื่ออยู่ dist/all/ ไม่ใช่ราก (check-site มองรากเป็น "รายงาน")
const LISTS = [
  { slug: 'th', market: 'TH', label: 'หุ้นไทยทั้งหมด' },
  { slug: 'us', market: 'US', label: 'หุ้นสหรัฐทั้งหมด' },
].map((l) => ({ ...l, href: '/all/' + l.slug, items: reports.filter((r) => r.metrics && r.metrics.market === l.market).sort((a, b) => a.symbol.localeCompare(b.symbol)) }))
  .filter((l) => l.items.length);
const related = SL.relatedStocks(reports.map((r) => ({ symbol: r.symbol, market: (r.metrics && r.metrics.market) || null, tags: r.tags, cap: SL.capOf(r.val) })));
const mainThemeOf = (r) => { const e = TAG_VOCAB.bySlug.get((TAG_DATA.tags[r.symbol] || [])[0]); return e ? { label: e.label, href: '/tag/' + e.slug, members: liveMembersOf(e.slug).map((s) => bySymbol.get(s)) } : null; };
const RANK_PAGES = SP.rankPages(reports);
const ranksOf = (r) => SP.ranksOf(RANK_PAGES, r);
// แท็กที่รายงานน้อย (หน้าบาง) ยังเปิดดูได้ แต่ไม่ชวน Google เก็บ — ครบ TAG_INDEX_MIN เมื่อไรกลับเข้า sitemap เอง
const tagIndexable = (s) => liveMembersOf(s).length >= SP.TAG_INDEX_MIN;
// หมวด = หุ้นที่ธีมแรกอยู่ในหมวดนั้น (หุ้นหนึ่งตัวอยู่หมวดเดียว) · หมวดปัจจัยขับเคลื่อนไม่มีหุ้นตรง ๆ จึงไม่มีหน้าของตัวเอง
const categoryOfSym = (s) => tagLib.categoryOf(TAG_DATA.tags[s], TAG_VOCAB);
const GROUPS = (TAG_VOCAB.categories || []).map((c) => ({
  ...c, href: '/group/' + c.slug,
  syms: reports.map((r) => r.symbol).filter((s) => (categoryOfSym(s) || {}).slug === c.slug).sort(),
  themes: tagPageSlugs.filter((s) => TAG_VOCAB.bySlug.get(s).category === c.slug),
}));
const GROUP_PAGES = GROUPS.filter((g) => g.syms.length);
const groupOfTag = (slug) => GROUP_PAGES.find((g) => g.slug === TAG_VOCAB.bySlug.get(slug).category);
const INFO_PAGES = [...SP.infoPages({ total: reports.length, th: (LISTS.find((l) => l.slug === 'th') || { items: [] }).items.length, us: (LISTS.find((l) => l.slug === 'us') || { items: [] }).items.length, email: CONTACT_EMAIL, cats: GROUP_PAGES.length, themes: tagPageSlugs.length }), MP.methodPage(reports), PV.page({ email: CONTACT_EMAIL, brand: SP.BRAND })];
const LEARN_BASE = SP.learnPages(reports); // ไม่อยู่ใน HUB_LINKS — แถวเมนูรวมยาวพอแล้ว เข้าถึงจากหน้าวิธีประเมิน หน้าอันดับ และท้ายรายงาน
const KNOW = KN.load(path.join(ROOT, 'knowledge'));
// ค่ากลางและตัวอย่างหุ้นจริงในคลังความรู้ — คิดใหม่ทุก build
const KNOW_REAL = KP.facts(reports.map((r) => { const c = categoryOfSym(r.symbol), v = r.val || {}, m = r.metrics || {}; return { symbol: r.symbol, market: m.market, cat: c && c.slug, catLabel: c && c.label, deal: r.deal, pe: m.pe, roe: typeof m.roe === 'number' ? m.roe : r.roeFin, yield: m.dividendYield, px: v.px, eps: v.eps, dps: v.dps, bvps: v.bvps, beta: v.beta, fx: v.fx, fin: FINANCIALS[r.symbol] }; }));
// หน้าบทความรู้ไม่อยู่ใน HUB_LINKS เช่นกัน เข้าถึงจากหน้ารวม /info/knowledge
const LEARN_PAGES = LEARN_BASE.map((p) => ({ ...KP.enrichLearn(p, KNOW_REAL), style: MP.CSS + KN.CSS + p.style }));
const KNOW_PAGES = KN.catPages(KNOW, Object.fromEntries(LEARN_PAGES.map((l) => [l.slug, [{ href: l.href, label: 'อ่านฉบับเต็ม' }, ...RANK_PAGES.filter((r) => r.slug.endsWith('-' + l.rank)).map((r) => ({ href: r.href, label: r.label }))]])), KNOW_REAL, DP.KIT_FILE);
const INFO_LINKS = [KN.HUB, ...INFO_PAGES];
// กองทุน: ไม่มีไฟล์ข้อมูล = ไม่มีหน้าและไม่มีเมนู
const readJson = (f, d) => { const p = path.join(ROOT, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : d; };
const FUND_PAGES = FP.pages(readJson('funds.json', []), readJson('funds-nav.json', {}), new Set(reports.filter((r) => (r.metrics || {}).market === 'TH').map((r) => r.symbol)));
const HOLDERS = FP.holders(readJson('funds.json', []));   // กองไหนถือหุ้นไทยตัวไหน → กล่องในรายงาน
const TAGS_HREF = '/all/tags';
// หน้ารวมทั้งหมด — ที่มาของเมนูท้ายเว็บและ sitemap
const HUB_LINKS = [
  ...(reports.length ? [DP.TODAY, DIV.PAGE, DP.MY, DP.PORT, ASK.ASK] : []),
  ...LISTS.map((l) => ({ href: l.href, label: l.label })), ...(reports.length ? [SCR.PAGE, VS.PAGE] : []), ...(tagPageSlugs.length ? [{ href: TAGS_HREF, label: 'ธีมหุ้นทั้งหมด' }] : []),
  ...RANK_PAGES, ...FUND_PAGES.hubs, TP.HUB, ...INFO_LINKS,
].map(({ href, label }) => ({ href, label }));
// ท้ายเว็บทุกหน้า: เมนูและข้อความอยู่ใน tools/site-footer.js ที่เดียว
const FOOT_LINKS = [...HUB_LINKS, ...TP.NAV];
const footerOf = (self) => SF.html(FOOT_LINKS, self);
// แถบบนของทุกหน้า: สคริปต์ค้นหา + ไฟล์ที่โหลดเมื่อผู้อ่านใช้ช่องค้นหา (ชื่อไฟล์มี hash) · ชื่อเรียกและคำค้นเพิ่มเติมอยู่ใน tools/search-words.json
const WORDS = require('./tools/search-words.json');
const findRow = (group, { href, label }, more = []) => [href, label, group, [...(WORDS.pages[href] || []), ...more].join('|')];
const findGroup = (h) => (/^\/funds/.test(h) ? 'กองทุน' : /^\/tools/.test(h) ? 'เครื่องมือ' : /^\/info/.test(h) ? 'บทความ' : 'รายชื่อหุ้น');
const FIND_PAGES = [...new Map([
  ...HUB_LINKS.map((l) => findRow(findGroup(l.href), l)), ...TP.TOOLS.map((l) => findRow('เครื่องมือ', l)),
  ...[...LEARN_PAGES, ...KNOW.guides].map((l) => findRow('บทความ', l)), ...GROUP_PAGES.map((l) => findRow('หมวดธุรกิจ', l)),
  ...tagPageSlugs.map((s) => TAG_VOCAB.bySlug.get(s)).map((t) => findRow('ธีมหุ้น', { href: '/tag/' + t.slug, label: t.label }, t.aliases)),
].map((x) => [x[0], x])).values()];
// รายการยาวที่โหลดทีหลัง: กองทุนทุกกองและคำศัพท์
const FUND_NAME = new Map(readJson('funds.json', []).map((f) => ['/funds/' + f.s, String(f.n || '').replace(/^กองทุนเปิด\s*/, '')]));
const FIND_MORE = [...FUND_PAGES.funds.map((f) => [f.href, f.label, 'กองทุน', FUND_NAME.get(f.href) || '']), ...KNOW.terms.map((t) => [t.href, t.th, 'คำศัพท์', t.en || ''])];
const HEAD_ASSETS = SH.assets(reports.map((r) => [r.symbol, shortName(r).replace(r.symbol + ' — ', ''), ...(WORDS.stocks[r.symbol] ? [WORDS.stocks[r.symbol].join('|')] : [])]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), FIND_PAGES, FIND_MORE), HEAD_JS = HEAD_ASSETS.script;
for (const [f, body] of HEAD_ASSETS.files) (f.startsWith(SA.DIR) ? SITE.put(f.slice(SA.DIR.length), body) : fs.writeFileSync(path.join(OUT, f), body));
// สคริปต์ของรายงานที่มีค่าของหุ้นอยู่ข้างใน: ในหน้าเหลือแต่ค่า (#page-data) ตัวโค้ดสร้างครั้งเดียวจากตัวสร้างเดิมโดยแทนค่าด้วย _R.*
const ENGINE_HEAD = '<script>\n' + readPartial('engine.js').slice(0, 80), DASH = SA.splitTheme(readPartial('dashboard.css'), /__RD_\w+__/);
const stockJs = (s, info, price) => [injectViewVoteScript('', s), DP.saveScript(s, info), PVOTE.script(s, price)].map((x) => x.trim());
const innerJs = (x) => x.replace(/^<script>|<\/script>$/g, '').replace(/"@@(\w)@@"/g, '_R.$1');
function shareAssets(html, r) {
  const at = html.indexOf(ENGINE_HEAD), info = saveInfo(r), price = priceText(r);
  if (at < 0) throw new Error(r.file + ': ไม่ใช่รายงานแบบ template');
  const engine = html.slice(at, html.indexOf('</script>', at) + 9), ta = /<script>window\.__TA_CFG__=(\{.*\})<\/script>/.exec(html), theme = parseJsonScript(html, 'report-data').theme, tokens = themeTokens(theme);
  return SITE.report(html, { theme: fillTokens(DASH.own, tokens), themed: '\n' + fillTokens(readPartial('dashboard.css'), tokens), rest: DASH.rest, scripts: [engine, ta[0], ...stockJs(r.symbol, info, price).filter((x) => html.includes(x))], data: { s: r.symbol, t: JSON.parse(ta[1]), i: info, p: price } });
}
const EARN = require('./tools/update-earnings-dates.js').load();   // วันประกาศงบในกล่องสรุปของรายงาน
for (const r of reports) {
  const p = path.join(OUT, r.file);
  const all = LISTS.find((l) => r.metrics && l.market === r.metrics.market) || { href: '/', label: 'หุ้นทั้งหมด' };
  const src = fs.readFileSync(p, 'utf8');
  const h0 = injectRelatedStocks(src, related.get(r.symbol).map((s) => bySymbol.get(s)), all, { self: r, theme: mainThemeOf(r), holders: (r.metrics || {}).market === 'TH' ? FP.holdersHtml(r.symbol, HOLDERS) : '' });
  const cat = tagLib.categoryOf(TAG_DATA.tags[r.symbol], TAG_VOCAB);
  // zonesOf อ่านป้ายเดิมของ template ⇒ ใช้ src ก่อน enhance เปลี่ยนป้ายเป็นไทย
  const h = RVW.enhance(h0, { r, zones: zonesOf(src), fin: FINANCIALS[r.symbol], category: cat && cat.slug, money: SP.money, more: { risks: risksOf(src), riskHref: riskHref(src), ranks: ranksOf(r), results: RVW.resultsDate(r.symbol, r.analysisDate, EARN, nowISO.slice(0, 10)) } });
  const hv = PVOTE.inject(h, r.symbol, priceText(r));
  fs.writeFileSync(p, shareAssets(SH.inject(SF.swap(injectTrail(hv, r, all), FOOT_LINKS), { href: '', script: HEAD_JS, report: true }), r));
}

// ---- 4.5) sitemap.xml + robots.txt (ส่ง Google Search Console — auto จากรายการหุ้น) ----
// URL หุ้นใช้ clean URL /<SYM> (เดียวกับ og:url) · lastmod = วันที่อัปเดตของรายงานนั้น
// หน้าอื่น: วันของข้อมูลในหน้านั้น (ราคาล่าสุดของหุ้นในรายชื่อ · ข้อมูลกองทุน) · ไม่รู้วันที่ = ไม่ใส่ ห้ามใช้วันที่ build
const pricedAt = (rs) => rs.map((r) => (r && r.priceDate) || '').filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().pop() || '';
const lastmod = (d) => (d ? `<lastmod>${d}</lastmod>` : '');
const mapUrl = (href, d) => `  <url><loc>${SITE_ORIGIN}${href}</loc>${lastmod(d)}<changefreq>weekly</changefreq><priority>0.6</priority></url>`;
const MAP_DATE = new Map([...[DP.TODAY, DIV.PAGE, { href: TAGS_HREF }].map((p) => [p.href, pricedAt(reports)]), ...[...LISTS, ...RANK_PAGES].map((p) => [p.href, pricedAt(p.items)]), ...[...FUND_PAGES.hubs, ...FUND_PAGES.funds].map((p) => [p.href, p.date])]);
const sitemapEntries = [
  `  <url><loc>${SITE_ORIGIN}/</loc>${lastmod(pricedAt(reports))}<changefreq>daily</changefreq><priority>1.0</priority></url>`,
  ...reports.map((r) =>
    `  <url><loc>${SITE_ORIGIN}/${encodeURIComponent(r.symbol)}</loc>` +
    `<lastmod>${(r.updated || '').slice(0, 10)}</lastmod>` +
    `<changefreq>weekly</changefreq><priority>0.8</priority></url>`
  ),
  ...[...HUB_LINKS, ...TP.TOOLS, ...LEARN_PAGES, ...KNOW_PAGES, ...FUND_PAGES.funds.filter((p) => !p.noindex)].map((l) => mapUrl(l.href, MAP_DATE.get(l.href))),
  ...GROUP_PAGES.map((g) => mapUrl(g.href, pricedAt(g.syms.map((s) => bySymbol.get(s))))),
  ...tagPageSlugs.filter(tagIndexable).map((s) => mapUrl('/tag/' + s, pricedAt(liveMembersOf(s).map((x) => bySymbol.get(x))))),
];
fs.writeFileSync(
  path.join(OUT, 'sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  sitemapEntries.join('\n') + '\n</urlset>\n'
);
fs.writeFileSync(
  path.join(OUT, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
);
log('sitemap:', 'sitemap.xml (' + sitemapEntries.length + ' urls) + robots.txt'); // นับจริงจาก array — รวม url หุ้น + tag pages เสมอ ไม่มีวันหลุดเวลาเพิ่มหมวดใหม่

// ---- 5) คัดลอก assets + ไฟล์พิเศษของ Cloudflare ----
for (const nm of fs.readdirSync(ROOT)) {
  const p = path.join(ROOT, nm);
  if (ASSET_DIRS.has(nm.toLowerCase()) && fs.statSync(p).isDirectory()) {
    fs.cpSync(p, path.join(OUT, nm), { recursive: true });
    log('assets:', nm + '/');
  }
}
if (fs.existsSync(path.join(ROOT, 'static', 'favicon.ico'))) fs.copyFileSync(path.join(ROOT, 'static', 'favicon.ico'), path.join(OUT, 'favicon.ico'));
for (const special of ['_headers', '_redirects']) {
  const src = path.join(ROOT, special);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(OUT, special));
    log('special:', special);
  }
}
// ธีมที่เลิกใช้ → หน้าธีมใหม่ (301) — Google และลิงก์ที่คนแชร์ไว้ยังเข้าถึงได้ · ต่อท้าย _redirects ของรากถ้ามี
{
  const lines = Object.entries(TAG_VOCAB.retired || {}).filter(([, to]) => tagPageSlugs.includes(to)).map(([from, to]) => `/tag/${from} /tag/${to} 301`);
  const f = path.join(OUT, '_redirects');
  lines.push(...KN.redirects(KNOW));   // หมวดความรู้ 20 หน้าเดิม → บทที่รวมหมวดนั้น
  if (lines.length) { fs.writeFileSync(f, (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/\n*$/, '\n') : '') + lines.join('\n') + '\n'); log('redirects:', lines.length + ' ลิงก์เก่า'); }
}

if (reports.length === 0) log('⚠️  ไม่มีรายงานให้ build');

// ---- 6) สร้างการ์ดรายงาน ----
const fmtDate = (iso) => (iso || '').slice(0, 10); // YYYY-MM-DD (ชัดเจน ไม่สับสนปี พ.ศ./ค.ศ.)

// metric บนการ์ด — key ใน object (mos/pe/dividendYield/roe) ↔ data-attr/data-m ที่ JS ใช้เรียง (dk)
const METRIC_DEFS = [
  { k: 'mos',           dk: 'mos',    lab: 'MOS',    suf: '%' },
  { k: 'pe',            dk: 'pe',     lab: 'P/E',    suf: ''  },
  { k: 'dividendYield', dk: 'yield',  lab: 'Yield',  suf: '%' },
  { k: 'roe',           dk: 'roe',    lab: 'ROE',    suf: '%' },
];
// แม่แบบการ์ดอยู่ที่ tools/home-cards.js (ใช้ร่วมกับเบราว์เซอร์) · metric ที่ไม่มีค่า = ไม่ใส่ data-* → เรียงไปท้าย
// ป้ายไฮไลต์ "จุดเด่น" ของหุ้นแต่ละตัว — คำนวณตอน build จาก stock-meta (static, ไม่พึ่ง JS)
const leaders = computeLeaders(reports);
const highlightOf = (m, sym) => {
  if (DEALS[sym]) return ['inc', '', DEALS[sym].chip || 'กำลังถูกซื้อกิจการ'];
  const h = pickHighlight(m, leaders);
  return h ? [h.cls + (h.lead ? ' lead' : ''), h.value, h.desc] : null;
};

const PAGE_SIZE = 12; // จำนวนหุ้นต่อหน้า (โหมดไทล์) — ปรับที่นี่จุดเดียว
const cardData = reports.map((r) => ({
  s: r.symbol, n: r.name, d: r.desc || r.title, c: r.accent || THEME_DEFAULTS.accent, k: r.accentDark || THEME_DEFAULTS.accentDark,
  m: r.metrics ? METRIC_DEFS.map((d) => (r.metrics[d.k] == null ? null : r.metrics[d.k])) : null, mk: r.metrics && r.metrics.market,
  t: (r.tags || []).join(' '), u: fmtDate(r.updated), h: highlightOf(r.metrics, r.symbol),
}));
const cardHtml = cardData.map((o) => '      ' + HC.homeCard(o));
// การ์ดหน้า 2 เป็นต้นไปเป็นข้อมูลล้วนใน /data/cards.json (c = การ์ด, v = คลังแท็กสำหรับช่องค้นหา, r = ธีมที่เลิกใช้)
// เบราว์เซอร์สร้างเฉพาะใบที่กำลังแสดง มือถือจึงไม่ต้องถือการ์ดทั้งเว็บไว้ในหน้า · ชื่อไฟล์คงที่ + revalidate เสมอ
// no-JS หรือโหลดไม่ได้ เห็นเฉพาะหน้าแรก — ลิงก์ <a> ครบทุกตัวอยู่ที่ /all/th และ /all/us (ลิงก์ใต้ pager)
const CARDS_URL = '/data/cards.json', CARD_TEXT_URL = '/data/card-text.json';
const cards = cardHtml.slice(0, PAGE_SIZE).join('\n');
fs.writeFileSync(path.join(OUT, CARDS_URL), JSON.stringify({
  v: TAG_VOCAB.list.map((e) => ({ slug: e.slug, label: e.label, aliases: e.aliases || [] })), r: TAG_VOCAB.retired || {},
  c: cardData.slice(PAGE_SIZE).map(HC.packCard),
}));
fs.writeFileSync(path.join(OUT, CARD_TEXT_URL), JSON.stringify(Object.fromEntries(cardData.slice(PAGE_SIZE).map((o) => [o.s, o.d]))));

// ช่องค้นหา + ข้อความ "ไม่พบ" + สคริปต์กรอง (เฉพาะเมื่อมีรายงาน)
// ช่องค้นหาในส่วนหัว ใช้ข้อมูลเดียวกับตัวกรองในส่วนรายงาน
const searchBox = reports.length ? `
      <div class="search">
        <svg class="sic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input id="q" type="search" placeholder="หุ้น กองทุน ธีม หรือเครื่องมือ" autocomplete="off" spellcheck="false" aria-label="ค้นหาหุ้น ธีม กองทุน เครื่องมือ และบทความ">
      </div>` : '';

const homeFilters = reports.length ? `<div class="filters" id="hdstats" role="group" aria-label="กรองรายงาน">
  <button type="button" data-market="all" aria-pressed="true">ทั้งหมด</button>
  <button type="button" data-market="TH" aria-pressed="false">หุ้นไทย</button>
  <button type="button" data-market="US" aria-pressed="false">หุ้นสหรัฐ</button>
  <select id="kind" autocomplete="off" aria-label="ประเภทหุ้น"><option value="">ทุกประเภท</option><option value="income">หุ้นจ่ายปันผล</option><option value="value">ราคาต่ำกว่ามูลค่า</option><option value="both">ต่ำกว่ามูลค่าและจ่ายปันผล</option></select>
  <button type="button" id="resetHome" hidden>ล้างตัวกรอง</button></div>` : '';

// แถบเรียงลำดับ — ค่าเริ่มต้น "ล่าสุด" (อัปเดตล่าสุดก่อน, เรียงฝั่ง server แล้ว);
// metric (MOS/PE/Yield/ROE) เรียงจากข้อมูลการ์ด เลือกได้ทีละตัว กดซ้ำ = กลับเป็นล่าสุด
// สองปุ่มท้ายเรียงจากสองค่ารวมกัน (ลำดับที่ในกลุ่มของแต่ละค่า) · ลิงก์เก่าที่รวมค่าอื่น เช่น ?sort=mos-pe ยังเรียงได้
// Upside ไม่อยู่บนการ์ดเพราะเป็นข้อมูลเดียวกับ MOS (ยังอยู่ใน stock-meta ให้ตัวตรวจรายงานใช้)
const sortBar = reports.length > 1 ? `
    <div class="sortbar has-blue-sort" id="sortbar" role="group" aria-label="เรียงลำดับหุ้น">
      <label class="blue-sort">เรียงตาม<select autocomplete="off"><option value="updated">ล่าสุด</option><option value="mos">MOS</option><option value="pe">P/E</option><option value="yield">Yield</option><option value="roe">ROE</option><option value="mos-roe">ต่ำกว่ามูลค่าและกำไรดี</option><option value="yield-pe">ปันผลสูงและ P/E ต่ำ</option><option value="multiple" disabled>หลายตัวชี้วัด</option></select></label>
      <button type="button" class="sortbtn on" data-sort="updated">ล่าสุด</button>
      <span class="sortsep" aria-hidden="true"></span>
      <button type="button" class="sortbtn" data-sort="mos">MOS</button>
      <button type="button" class="sortbtn" data-sort="pe">P/E</button>
      <button type="button" class="sortbtn" data-sort="yield">Yield</button>
      <button type="button" class="sortbtn" data-sort="roe">ROE</button>
      <span class="sortsep" aria-hidden="true"></span>
      <button type="button" class="sortbtn" data-sort="mos-roe" title="เรียงจาก MOS และ ROE รวมกัน">ต่ำกว่ามูลค่าและกำไรดี</button>
      <button type="button" class="sortbtn" data-sort="yield-pe" title="เรียงจากอัตราปันผลและ P/E รวมกัน">ปันผลสูงและ P/E ต่ำ</button>
      <span class="sortsep" aria-hidden="true"></span>
      <span id="viewtoggle" role="group" aria-label="รูปแบบการแสดงผล"><button type="button" class="viewbtn on" data-view="tiles">การ์ด</button><button type="button" class="viewbtn" data-view="table">ตาราง</button></span>
    </div>` : '';

const noResult = reports.length ? `
    <div class="noresult" id="noresult" hidden>ไม่พบหุ้นที่ตรงกับ “<span id="qterm"></span>”<br><a id="qask" href="/all/ask">ขอให้เราวิเคราะห์หุ้นตัวนี้</a></div>
    <div class="noresult" id="loadfail" role="status" hidden>โหลดรายชื่อไม่สำเร็จ ตอนนี้เห็นเฉพาะ ${PAGE_SIZE} ตัวแรก ผลค้นหาจึงยังไม่ครบ<br><button type="button">ลองใหม่</button></div>` : '';

const activeTagBar = reports.length ? `
    <div class="tagbar" id="tagbar" hidden></div>
    <nav class="also" id="also" aria-label="หน้าอื่นที่ตรงกับคำค้น" hidden></nav>` : '';

// ฝังฟังก์ชันเดียวกับที่เทสใน Node ลงหน้าเว็บ — ห้ามเขียนตรรกะจับคู่ซ้ำสองที่
const matchTagQuerySrc = String(tagLib.matchTagQuery);

// ★ แถว "แท็กยอดนิยม" (12 tag ที่สมาชิกเยอะสุด) ถูกถอดออกจากหน้าแรกตามคำสั่งเจ้าของ (13 ส.ค. 69)
// — ห้ามใส่กลับโดยไม่ถาม · หน้า /tag/<slug> ยังถูกลิงก์ถึงครบจากป้ายแท็กบนรายงานทั้ง 908 ใบ
// และอยู่ใน sitemap.xml ทุกหน้า ⇒ การค้นพบ (คน + Google) ไม่ได้พึ่งแถวนี้
// filterQueryString — ES5 ล้วน ไม่มี closure (เหมือน matchTagQuery) — ฝังลงสคริปต์หน้า index ด้วย String(fn)
// ให้ recompute() ซิงก์ ?tag=/?market= กลับ URL โดยไม่ทับพารามิเตอร์อื่น/hash ที่มีอยู่แล้ว
const filterQueryStringSrc = String(tagLib.filterQueryString) + '\n      ' + String(tagLib.readFilters);

// ---- เติมข้อมูลสดลงการ์ด (ES5 ล้วน — ฝังทั้งหน้าแรกและหน้า /tag/<slug>) ----
// ★ ต้องเป็นก้อนเดียวใช้ร่วมกัน เหตุผลเดียวกับท้ายเว็บ: การ์ดทั้งสองหน้ามาจาก cardHtml ตัวเดียวกัน
//   ⇒ ถ้าโค้ด hydrate อยู่แค่ในสคริปต์หน้าแรก หน้า tag จะเงียบ ๆ ล้าหลังทุกครั้งที่แก้ (เกิดขึ้นจริง:
//   หน้า tag โชว์วันที่ดิบ "2026-08-12" แทน "1 วันก่อน" ต่างจากหน้าแรก)
// ★ ห้ามมีสตริง class="card" ในก้อนนี้ — checkTagPages นับจำนวนการ์ดจากสตริงนั้นตรง ๆ ในไฟล์ HTML
const CARD_HYDRATE_JS = `
      // วันที่บนการ์ด/ตาราง → แบบสัมพัทธ์ "1 วันก่อน" (นับวันปฏิทินฝั่งผู้ชม · no-JS เห็นวันที่จริง · hover ดูวันเต็มจาก title)
      function hydrateDates(root) {
        var n = new Date(), t0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
        [].slice.call(root.querySelectorAll('.cdate[data-updated]')).forEach(function (s) {
          var p = (s.getAttribute('data-updated') || '').split('-');
          if (p.length !== 3) return;
          var d = Math.round((t0 - new Date(+p[0], +p[1] - 1, +p[2]).getTime()) / 864e5);
          if (!isFinite(d) || d < 0) return;
          s.textContent = d === 0 ? 'วันนี้' : d + ' วันก่อน';
        });
        // คำโปรยเต็มเมื่อชี้เมาส์ (บนการ์ดตัดเหลือ 2 บรรทัด)
        [].slice.call(root.querySelectorAll('.ctitle')).forEach(function (t) { t.title = t.textContent; });
      }`;

// สคริปต์หน้า index: ค้นหา + แบ่งหน้า (PAGE ตัว/หน้า)
const searchScript = reports.length ? `
  <script>
    (function () {
      var q = document.getElementById('q');
      var grid = document.querySelector('.grid');
      // URL fragment stays out of the HTTP request. Only submit on Enter or button click.
      var symbols = null;
      document.querySelectorAll('.mini form').forEach(function (mini) {
        mini.hidden = false;
        mini.addEventListener('input', function (e) { e.target.setCustomValidity(''); });
        mini.addEventListener('submit', function (e) {
          e.preventDefault();
          var params = new URLSearchParams(), inputs = mini.querySelectorAll('[data-field]');
          for (var i = 0; i < inputs.length; i++) {
            var input = inputs[i], key = input.dataset.field, val = input.value.trim();
            if (key === 's') {
              val = val.toUpperCase();
              if (!val || (symbols && !symbols.has(val))) input.setCustomValidity('เลือกชื่อย่อหุ้นที่มีรายงาน');
            } else if (input.dataset.min != null) {
              if (!val && !input.required) val = '0';
              if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:[.][0-9]+)?$/.test(val) ||
                  Number(val.replace(/,/g, '')) < Number(input.dataset.min)) {
                input.setCustomValidity('ตรวจสอบตัวเลขอีกครั้ง');
              }
              val = val.replace(/,/g, '');
            }
            if (!input.reportValidity()) return;
            if (key === 'qty') params.set('s', params.get('s') + ':' + val);
            else params.set(key, val);
          }
          location.assign(mini.action + '#start?' + params.toString());
        });
      });
      var menu = document.querySelector('.mast details');
      menu.addEventListener('click', function (e) { if (e.target.closest('a')) menu.open = false; });
      (${SH.KEYS_JS})(menu);
      var form = document.getElementById('findstock');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        document.getElementById('reports').scrollIntoView({block:'start'});
      });
      // โหมดตารางที่ผู้ชมเคยเลือก ใส่ก่อนโหลดการ์ดที่เหลือ หน้าจะได้ไม่กระโดด
      try { if (localStorage.getItem('idxview') === 'table') grid.classList.add('is-table'); } catch (e) {}
      function load(n, u) {
        return fetch(u || ${JSON.stringify(CARDS_URL)}).then(function (r) { if (!r.ok) throw r.status; return r.json(); })
          .catch(function (e) { if (n) return load(n - 1, u); throw e; });
      }
      // ระหว่างรอข้อมูล: บอกว่ากำลังโหลด และจำปุ่มล่าสุดที่กดไว้ทำให้เมื่อข้อมูลมาครบ
      var zone = document.getElementById('reports'), total = document.getElementById('total'), early = null;
      function keep(e) {
        early = e.target.closest('#kind, [data-market], .sortbtn, .viewbtn') || early;
        if (early) total.textContent = 'กำลังโหลดรายชื่อ แล้วจะกรองให้ทันที';
      }
      zone.addEventListener('click', keep); zone.addEventListener('change', keep);
      zone.setAttribute('aria-busy', 'true'); total.textContent = 'กำลังโหลดรายชื่อหุ้น';
      load(1).catch(function () {
        return { v: [], r: {}, c: [], fail: true };            // เหลือแค่ใบที่มากับหน้า: ห้ามบอกว่า "ไม่พบ" (ดู incomplete)
      }).then(start);
      ${String(HC.homeCard)}
      ${String(HC.cardOf)}
      function start(DATA) {
      var wantKind = document.getElementById('kind').value;   // อ่านก่อน readUrl() ทับ
      zone.removeEventListener('click', keep); zone.removeEventListener('change', keep); zone.removeAttribute('aria-busy');
      // cards = ข้อมูลของทุกหุ้น · el = การ์ดบนหน้า (สร้างเมื่อถึงคราวแสดง) · 12 ใบแรกอ่านจาก HTML ที่มากับหน้า
      var cards = [].slice.call(document.querySelectorAll('.card')).map(function (el) {
        function tx(k) { return el.querySelector(k).textContent; }
        return { s: tx('.badge'), n: tx('.cname'), d: tx('.ctitle'), mk: el.getAttribute('data-market'), t: el.getAttribute('data-tags'), el: el,
          m: ['mos', 'pe', 'yield', 'roe'].map(function (k) { var v = parseFloat(el.getAttribute('data-' + k)); return isNaN(v) ? null : v; }) };
      }).concat(DATA.c.map(cardOf));
      symbols = new Set(cards.map(function (c) { return c.s; }));
      var stockList = document.getElementById('miniStocks');
      document.querySelector('input[list=miniStocks]').addEventListener('focus', function () {
        var batch = document.createDocumentFragment();
        if (!symbols) return;
        symbols.forEach(function (s) { batch.appendChild(new Option(s, s)); });
        stockList.appendChild(batch);
      }, { once: true });
      if (!DATA.c.length) symbols = null; // allow the destination to check when cards failed to load
      var incomplete = !!DATA.fail;
      function elOf(c) {
        if (!c.el) {
          var b = document.createElement('div'); b.innerHTML = homeCard(c); c.el = b.firstChild;
          hydrateDates(b);
        }
        if (c.d == null && !grid.classList.contains('is-table')) loadText();   // ตารางไม่แสดงคำโปรย
        return c.el;
      }
      var nr = document.getElementById('noresult'), loadFail = document.getElementById('loadfail');
      var term = document.getElementById('qterm');
      var pager = document.getElementById('pager');
      var sortbar = document.getElementById('sortbar');
      var hdstats = document.getElementById('hdstats');
      var thead = document.getElementById('thead');
      var tblhint = document.getElementById('tblhint');
      function pageSize() { return grid.classList.contains('is-table') ? 25 : ${PAGE_SIZE}; } // ตาราง 25 แถว/หน้า · ไทล์ ${PAGE_SIZE}/หน้า
      // market = 'all'|'TH'|'US' (ตัวกรองตลาด) · orderMode = updated|composite · selected = metric ที่ใช้เรียง
      var page = 1, market = 'all', orderMode = 'updated', selected = [], tag = '';
      // ตัวกรองเริ่มต้นจาก URL — ลิงก์ ?tag=/?market= จากหน้ารายงานและหน้า tag ต้องมาถึงพร้อมกรองแล้ว
      // (ประเภท การเรียง เลขหน้า และคำค้น อ่านใน readUrl() ด้านล่าง เมื่อปุ่มต่าง ๆ พร้อมแล้ว)

      var TAG_VOCAB = DATA.v;
      ${matchTagQuerySrc}
      // ผลค้นหา = ชื่อ/คำโปรยที่มีคำค้น ∪ สมาชิกของแท็กที่คำค้นแมตช์
      // (แยก data-tags ออกจากข้อความค้นหา c._q โดยตั้งใจ — ถ้ายัด tag ลง c._q
      //  ซึ่งเป็น indexOf substring พิมพ์ "ai" จะแมตช์ Thailand/retail/chain ทั้งหมด)
      var qTags = [];
      function suggestTags() {
        qTags = q.value.trim() ? matchTagQuery(q.value, TAG_VOCAB) : [];
      }
      var tagbar = document.getElementById('tagbar');
      function labelOf(slug) {
        for (var i = 0; i < TAG_VOCAB.length; i++) if (TAG_VOCAB[i].slug === slug) return TAG_VOCAB[i].label;
        return slug;
      }
      // escHtml — labelOf() มาจากคลังคำศัพท์ (tags-vocab.json) เป็น plain text แต่ทุกจุดที่วางลง
      // innerHTML ต้อง escape เหมือนฝั่ง server (esc() ใน build.js) ไม่งั้น label ที่มี & หรือ < จะพังชิป —
      // ES5 ล้วน (ฝังเป็น text ลงหน้า ห้าม const/template literal)
      function escHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }
      // hasTag — idiom ตรวจว่า data-tags (คั่นด้วยช่องว่าง) มี slug นี้อยู่ไหม
      // เดิมมี 3 จุด (tagOK/searchOK/drawTagBar) เขียน indexOf ซ้ำเอง — รวมไว้ที่เดียวกันหลุด
      function hasTag(ct, slug) { return !!ct && (' ' + ct + ' ').indexOf(' ' + slug + ' ') !== -1; }
      function drawTagBar() {
        if (tag) {
          tagbar.hidden = false;
          tagbar.innerHTML = '<span class="tchip on">\\uD83C\\uDFF7 ' + escHtml(labelOf(tag)) +
            ' <b>' + filtered.length + '</b> หุ้น <button type="button" class="tx" data-clear="1" aria-label="ล้างตัวกรองแท็ก">\\u2715</button></span>';
          return;
        }
        if (!qTags.length) { tagbar.hidden = true; tagbar.innerHTML = ''; return; }
        var h = '';
        for (var i = 0; i < qTags.length && i < 4; i++) {
          var cnt = 0;
          // นับเฉพาะการ์ดที่ผ่านตัวกรองตลาดปัจจุบันด้วย — ไม่งั้นเลขบนชิปจะสูงเกินจริงเมื่อกรองตลาดอยู่
          for (var j = 0; j < cards.length; j++) {
            if (marketOK(cards[j]) && hasTag(cards[j].t, qTags[i])) cnt++;
          }
          h += '<button type="button" class="tchip" data-pick="' + qTags[i] + '">\\uD83C\\uDFF7 แท็ก: ' +
               escHtml(labelOf(qTags[i])) + ' <b>' + cnt + '</b> หุ้น</button>';
        }
        tagbar.hidden = !h; tagbar.innerHTML = h;
      }
      tagbar.addEventListener('click', function (e) {
        var pick = e.target.closest('[data-pick]');
        if (pick) { tag = pick.getAttribute('data-pick'); q.value = ''; refreshHome(); return; }
        if (e.target.closest('[data-clear]')) { tag = ''; refreshHome(); }
      });

      // ลำดับเดิมจาก server = อัปเดตล่าสุดก่อน (ดัชนีน้อย = ใหม่กว่า)
      // _q = ข้อความค้นหา (ชื่อย่อ ชื่อบริษัท คำโปรย)
      function prepare() { cards.forEach(function (c, i) { c._ord = i; c._q = (c.s + ' ' + c.n + ' ' + (c.d || '')).toLowerCase(); }); }
      prepare();
      // คำโปรยมาทีหลัง: '' ยังไม่ขอ · wait กำลังโหลด · ok · bad ไม่สำเร็จ (again() = ผู้ใช้กดหรือพิมพ์อีกครั้ง จึงลองใหม่ ไม่วนเอง)
      var text = '', texts = null;
      function addText() {
        cards.forEach(function (c) {
          if (c.d != null || !texts.hasOwnProperty(c.s)) return;
          c.d = texts[c.s]; c._q += ' ' + c.d.toLowerCase();
          if (c.el) { var t = c.el.querySelector('.ctitle'); t.textContent = t.title = c.d; }
        });
      }
      function again() { if (text === 'bad') text = ''; }
      function loadText() {
        if (text) return;
        text = 'wait';
        load(1, ${JSON.stringify(CARD_TEXT_URL)}).then(function (d) { texts = d; text = 'ok'; addText(); }, function () { text = 'bad'; })
          .then(function () { if (q.value.trim()) { recompute(); render(); } });
      }
      q.addEventListener('focus', loadText);                // แตะช่องค้นหา = กำลังจะค้น เตรียมไว้ก่อน
      var filtered = cards.slice();
      loadFail.querySelector('button').addEventListener('click', function (e) {
        var btn = e.target; btn.disabled = true; btn.textContent = 'กำลังโหลด';
        load(1).then(function (d) {
          incomplete = false; TAG_VOCAB = d.v; if (d.r.hasOwnProperty(tag)) tag = d.r[tag];
          cards = cards.concat(d.c.map(cardOf)); symbols = new Set(cards.map(function (c) { return c.s; }));
          prepare(); if (texts) addText(); recompute(); render();
        }).catch(function () {}).then(function () { btn.disabled = false; btn.textContent = 'ลองใหม่'; });
      });

      var METRIC_KEYS = ['mos', 'pe', 'yield', 'roe']; // GOOD_LO = ค่าน้อยยิ่งดี (P/E)
      var GOOD_LO = { pe: true };
      function isMetric(k) { return METRIC_KEYS.indexOf(k) !== -1; }
      function mnum(c, k) { var v = c.m ? c.m[METRIC_KEYS.indexOf(k)] : null; return v == null ? null : v; }

      // คะแนนรวม (composite): ลำดับที่ของหุ้นในแต่ละ metric ที่เลือก (0..1, มาก=ดี) ในชุดที่กรองแล้ว แล้วบวกกัน
      // ไม่มีค่า หรือ P/E ≤ 0 → +0 (ตกท้าย) · P/E ต่ำ=ดี · ค่าสุดโต่งตัวเดียวไม่เปลี่ยนคะแนนของตัวอื่น
      ${String(HC.placeScores)}
      function scoreComposite(pool) {
        pool.forEach(function (c) { c._score = 0; });
        selected.forEach(function (k) {
          placeScores(pool.map(function (c) { return mnum(c, k); }), !!GOOD_LO[k]).forEach(function (v, i) { pool[i]._score += v; });
        });
      }

      var kind = document.getElementById('kind'), resetHome = document.getElementById('resetHome');
      function marketOK(c) {
        if (market !== 'all' && c.mk !== market) return false;
        var income = mnum(c, 'yield') > 0, value = mnum(c, 'mos') > 0;
        return kind.value === 'income' ? income : kind.value === 'value' ? value : kind.value === 'both' ? income && value : true;
      }
      function goReports() {
        var section = document.getElementById('reports');
        section.focus({ preventScroll:true }); section.scrollIntoView({block:'start'});
      }
      function refreshHome() { page = 1; again(); recompute(); render(); saveUrl(); }
      kind.addEventListener('change', refreshHome);
      resetHome.addEventListener('click', function () {
        kind.value = q.value = tag = ''; market = 'all'; syncMarketButtons(); refreshHome();
      });
      form.addEventListener('submit', refreshHome);
      ${SH.FIND_JS}
      // ชื่อเรียกของหุ้นและหน้าอื่นที่ตรงกับคำค้น: ไฟล์ชุดเดียวกับแถบบนของหน้าอื่น โหลดเมื่อเริ่มค้นเท่านั้น
      var nick = {}, findRows = [], findFile = {}, also = document.getElementById('also');
      function getFind(u, f) {                             // ล้มเหลว = ลองใหม่ตอนพิมพ์ครั้งต่อไป
        if (!findFile[u]) findFile[u] = fetch(u).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) { f(d); if (q.value.trim()) { recompute(); render(); } }).catch(function () { findFile[u] = null; });
      }
      function loadFind() {
        if (!q.value.trim()) return;
        getFind('${HEAD_ASSETS.list}', function (d) { d.s.forEach(function (r) { nick[r[0]] = r[2]; }); findRows = d.p.concat(findRows); });
        getFind('${HEAD_ASSETS.more}', function (d) { findRows = findRows.concat(d); });
      }
      function drawAlso(qv) {
        loadFind(); also.textContent = '';
        var p = qv ? findPages(findRows, qv).slice(0, 5) : [];
        p.forEach(function (x) { var a = document.createElement('a'), s = document.createElement('small'); a.href = x[1][0]; a.textContent = x[1][1]; s.textContent = x[1][2]; a.appendChild(s); also.appendChild(a); });
        also.hidden = !p.length;
      }
      function searchOK(c) {
        var v = q.value.toLowerCase().trim();
        if (!v) return true;
        if (c._q.indexOf(v) !== -1 || hit(c.s, c.n, v, nick[c.s]) >= 0) return true;
        if (!qTags.length) return false;
        var ct = c.t;
        for (var i = 0; i < qTags.length; i++) if (hasTag(ct, qTags[i])) return true;
        return false;
      }
      function tagOK(c) {
        if (!tag) return true;
        return hasTag(c.t, tag);
      }
      // filterQueryString — ฝังจาก tools/tag-lib.js แบบเดียวกับ matchTagQuery (ES5 ล้วน ไม่มี closure)
      ${filterQueryStringSrc}
      function recompute() {                                // กรอง (ตลาด+แท็ก+ค้นหา) → จัดอันดับ (composite หรือล่าสุดก่อน)
        suggestTags();
        filtered = cards.filter(function (c) { return marketOK(c) && tagOK(c) && searchOK(c); });
        if (orderMode === 'composite' && selected.length) {
          scoreComposite(filtered);
          filtered.sort(function (a, b) { return (b._score - a._score) || (a._ord - b._ord); });
        } else {
          filtered.sort(function (a, b) { return a._ord - b._ord; });
          // พิมพ์ค้นหาอยู่และยังไม่ได้เลือกการเรียง: ตัวที่ชื่อย่อตรงขึ้นก่อน
          var qt = q.value.trim();
          if (qt && orderMode === 'updated') {
            filtered.forEach(function (c) { var k = hit(c.s, c.n, qt, nick[c.s]); c._k = k < 0 ? 4 : k; });
            filtered.sort(function (a, b) { return (a._k - b._k) || (a._k === 1 ? a.s.length - b.s.length : 0) || (a._ord - b._ord); });
          }
        }
      }
      // ที่อยู่หน้าเว็บ = สิ่งที่เห็นอยู่: กด Back จากรายงานหรือส่งลิงก์ให้คนอื่นแล้วได้รายการเดิม
      // คำค้นอยู่หลัง # จึงไม่ถูกส่งมาที่เซิร์ฟเวอร์ · เขียนเฉพาะเมื่อเปลี่ยนจริง · try/catch เพราะ WebKit จำกัดจำนวนครั้ง
      var urlTimer = 0;
      function saveUrl() {
        clearTimeout(urlTimer); urlTimer = 0;
        if (incomplete) return;                             // รายชื่อไม่ครบ เลขหน้าที่เห็นไม่ใช่ของจริง
        var more = { kind: kind.value, sort: selected.join('-'), page: page > 1 ? String(page) : '',
          view: grid.classList.contains('is-table') ? 'table' : page > 1 ? 'tiles' : '' };   // เลขหน้าขึ้นกับจำนวนต่อหน้า จึงต้องบอกแบบการแสดงผลคู่กัน
        var qv = q.value.trim(), newSearch = filterQueryString(location.search, tag, market, more);
        var newHash = qv ? '#q=' + encodeURIComponent(qv) : /^#q=/.test(location.hash) ? '' : location.hash;
        if (newSearch === location.search && newHash === location.hash) return;
        try { history.replaceState(null, '', location.pathname + newSearch + newHash); } catch (e) {}
      }
      function saveUrlSoon() { clearTimeout(urlTimer); urlTimer = setTimeout(saveUrl, 400); }
      function flushUrl() { if (urlTimer) saveUrl(); }
      document.addEventListener('click', flushUrl, true);   // กดลิงก์ทันทีหลังพิมพ์
      window.addEventListener('pagehide', flushUrl);
      // ที่อยู่ → ตัวกรอง · คืน true เมื่อมีคำค้น (#q= จากช่องค้นหาของหน้าอื่นก็มาทางนี้)
      function readUrl() {
        var f = readFilters(location.search, DATA.r), m = /^#q=(.+)$/.exec(location.hash);
        tag = f.tag; market = f.market; kind.value = f.kind; orderMode = f.order; selected = f.selected; page = f.page;
        if (f.view) showView(f.view);
        if (m) { try { q.value = decodeURIComponent(m[1]).slice(0, 60); } catch (e) { m = null; } }
        else if (!location.hash) q.value = '';
        syncMarketButtons(); syncSortBtns(); syncThead();
        recompute(); render();
        return !!m;
      }

      function pages() { return Math.max(1, Math.ceil(filtered.length / pageSize())); }
      function render() {
        var tp = pages(); if (page > tp && !incomplete) page = tp;
        var ps = pageSize(), at = Math.min(page, tp), show = filtered.slice((at - 1) * ps, at * ps).map(elOf);
        // ในหน้ามีเฉพาะใบที่แสดง · ใบที่อยู่ตรงตำแหน่งแล้วไม่ต้องย้าย
        [].slice.call(grid.querySelectorAll('.card')).forEach(function (el) { if (show.indexOf(el) === -1) grid.removeChild(el); });
        // zebra ตาราง = สลับสีตาม "แถวที่มองเห็น"
        show.forEach(function (el, i) {
          var now = grid.querySelectorAll('.card')[i]; if (now !== el) grid.insertBefore(el, now || null);
          el.classList.toggle('alt', i % 2 === 1);
        });
        highlightMetric();
        // ยังค้นในคำโปรยไม่ครบ = ยังสรุปไม่ได้ว่าไม่พบ
        var qv = q.value.trim();
        if (qv) loadText();
        var half = qv && text !== 'ok' ? (text === 'bad' ? 'ค้นได้เฉพาะชื่อและธีม' : 'กำลังค้นในคำอธิบายหุ้น') : '';
        // "ไม่พบ" โผล่ได้จากตัวกรอง 2 แบบ: คำค้น (โชว์คำค้น) หรือ tag ที่ไม่มีสมาชิกเหลือ (โชว์ชื่อ tag แทน)
        var showNr = filtered.length === 0 && !incomplete && !(qv && text === 'wait');
        loadFail.hidden = !incomplete;
        resetHome.hidden = !(qv || tag || market !== 'all' || kind.value);
        document.getElementById('reportHeading').textContent = orderMode === 'updated' && !qv ? 'รายงานหุ้นอัปเดตล่าสุด' : 'รายงานวิเคราะห์หุ้น';
        total.textContent = (q.value.trim() ? '“' + q.value.trim() + '” ' : '') + filtered.length.toLocaleString('en-US') + ' ตัว' + (incomplete ? ' จากรายชื่อที่โหลดได้' : '') + (tp > 1 ? ' · หน้า ' + page + ' จาก ' + tp : '') + (half ? ' · ' + half : '');
        document.getElementById('matches').textContent = incomplete ? 'โหลดรายชื่อไม่สำเร็จ' : qv ? half && !filtered.length ? half : 'พบ ' + filtered.length + ' ตัว' : '';
        nr.hidden = !showNr;
        var qask = document.getElementById('qask');
        drawAlso(qv); qask.hidden = !qv || !also.hidden; qask.href = '/all/ask#q=' + encodeURIComponent(tidy(qv).slice(0, 12));
        if (showNr) term.textContent = qv || (tag ? labelOf(tag) : 'ตัวกรองที่เลือก');
        drawPager(tp);
        drawTagBar();                                       // ให้ตัวเลขบนชิป tag ตรงกับที่เห็นจริงเสมอ (ค้นหา/ตลาดกรองซ้ำได้)
      }
      function drawPager(tp) {
        if (tp <= 1) { pager.innerHTML = ''; return; }
        var h = '<button class="pg" aria-label="หน้าก่อนหน้า" data-go="prev"' + (page <= 1 ? ' disabled' : '') + '>\\u2039</button>';
        var win = 1, nums = [];                              // แสดงเฉพาะหน้า 1, หน้าสุดท้าย, หน้าปัจจุบัน±win — ที่เหลือย่อเป็น \\u2026
        for (var i = 1; i <= tp; i++) if (i === 1 || i === tp || (page < 3 && i <= 4) || (i >= page - win && i <= page + win)) nums.push(i);
        for (var j = 0, prev = 0; j < nums.length; j++) {
          var n = nums[j];
          if (n - prev > 1) h += '<span class="pg-gap">\\u2026</span>';
          h += '<button class="pg' + (n === page ? ' on' : '') + '" data-go="' + n + '">' + n + '</button>';
          prev = n;
        }
        h += '<button class="pg" aria-label="หน้าถัดไป" data-go="next"' + (page >= tp ? ' disabled' : '') + '>\\u203a</button>';
        pager.innerHTML = h;
        pager.querySelector('.on').setAttribute('aria-current', 'page');
      }
      pager.addEventListener('click', function (e) {
        var b = e.target.closest('[data-go]'); if (!b) return;
        var g = b.getAttribute('data-go'), tp = pages();
        page = g === 'prev' ? Math.max(1, page - 1) : g === 'next' ? Math.min(tp, page + 1) : parseInt(g, 10);
        again(); render(); saveUrl(); goReports();
      });
      q.addEventListener('input', function () { page = 1; again(); recompute(); render(); saveUrlSoon(); });
      window.addEventListener('popstate', function () { readUrl(); syncHint(); });

      function highlightMetric() {                           // ไฮไลต์ค่า metric ทุกตัวที่เลือก (composite) บนการ์ดที่แสดง
        [].slice.call(document.querySelectorAll('.cmetrics .cm')).forEach(function (s) {
          s.classList.toggle('on', selected.indexOf(s.getAttribute('data-m')) !== -1); // toggle ไม่เขียนทับ pos/neg
        });
      }
      var mobileSort;
      if (sortbar) {
        mobileSort = sortbar.querySelector('select');
        mobileSort.addEventListener('change', function () { setSort(mobileSort.value); });
      }
      function setSort(k) {                                  // 'updated' หรือค่าชี้วัดคั่นด้วยขีด
        selected = k.split('-').filter(isMetric);
        orderMode = selected.length ? 'composite' : 'updated';
        syncSortBtns(); syncThead(); refreshHome();
      }
      function syncSortBtns() {                              // ลิงก์เก่าที่รวมค่าอื่นไม่ตรงปุ่มสำเร็จรูป = แสดงทุกค่าที่ใช้
        if (!sortbar) return;
        var now = selected.join('-') || 'updated', preset = !!sortbar.querySelector('.sortbtn[data-sort="' + now + '"]');
        mobileSort.value = preset ? now : 'multiple';
        [].slice.call(sortbar.querySelectorAll('.sortbtn')).forEach(function (x) {
          var k = x.getAttribute('data-sort'), on = preset ? k === now : selected.indexOf(k) !== -1;
          x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on));
        });
      }
      function syncThead() {                                 // ซิงก์หัวตารางให้ตรงกับปุ่มเรียง (คอลัมน์ที่กำลังเรียง = .on)
        if (!thead) return;
        [].slice.call(thead.querySelectorAll('span[data-sort]')).forEach(function (s) {
          var k = s.getAttribute('data-sort');
          var on = isMetric(k) ? (selected.indexOf(k) !== -1) : (orderMode === k);
          s.classList.toggle('on', on);
        });
      }
      // ซิงก์ปุ่มกรองตลาดบน header ให้ตรงกับตัวแปร market — ใช้ทั้งตอนคลิกและตอน init (มาจาก ?market=)
      function syncMarketButtons() {
        if (!hdstats) return;
        [].slice.call(hdstats.querySelectorAll('button[data-market]')).forEach(function (x) {
          var on = x.getAttribute('data-market') === market;
          x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on));
        });
      }
      // กรองตลาดจากการ์ดสถิติบน header (รายงานทั้งหมด/ไทย/สหรัฐ = ปุ่ม)
      if (hdstats) hdstats.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-market]'); if (!b) return;
        market = b.getAttribute('data-market');
        syncMarketButtons(); refreshHome();
      });
      if (sortbar) sortbar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-sort]'); if (!b) return;
        var k = b.getAttribute('data-sort');
        setSort(k === selected.join('-') ? 'updated' : k);   // กดซ้ำ = กลับเป็นล่าสุด
      });
      // หัวตาราง (โหมดตาราง) คลิกได้ = เรียงคอลัมน์นั้น คลิกซ้ำ = กลับเป็นล่าสุด
      if (thead) thead.addEventListener('click', function (e) {
        var s = e.target.closest('span[data-sort]'); if (!s || !sortbar) return;
        var m = s.getAttribute('data-sort');
        setSort(m === selected.join('-') ? 'updated' : m);
      });

${CARD_HYDRATE_JS}
      hydrateDates(document);

      // ป้ายบอก "ตารางเลื่อนข้างได้" — โชว์เฉพาะโหมดตารางที่กว้างเกินจอ ซ่อนถาวรทันทีที่ผู้ใช้เลื่อนเอง
      var hintDone = false;
      function syncHint() {
        if (!tblhint) return;
        tblhint.hidden = hintDone || !(grid.classList.contains('is-table') && grid.scrollWidth > grid.clientWidth + 4);
      }
      grid.addEventListener('scroll', function () { if (!hintDone && grid.scrollLeft > 30) { hintDone = true; syncHint(); } });
      window.addEventListener('resize', syncHint);

      // ── view toggle ไทล์ ⇄ ตาราง (spec §5.2) — ตารางใช้ได้ทุกความกว้าง (เลื่อนแนวนอนบนจอแคบ) ──
      var vt = document.getElementById('viewtoggle');
      function showView(v) {
        grid.classList.toggle('is-table', v === 'table');
        if (vt) [].forEach.call(vt.querySelectorAll('.viewbtn'), function (b) { b.classList.toggle('on', b.getAttribute('data-view') === v); });
      }
      if (vt) vt.addEventListener('click', function (e) {
        var b = e.target.closest('.viewbtn'); if (!b) return;
        var v = b.getAttribute('data-view'), first = (page - 1) * pageSize();
        showView(v);
        try { localStorage.setItem('idxview', v); } catch (x) {}
        page = Math.floor(first / pageSize()) + 1;            // จำนวนต่อหน้าต่างกัน (ตาราง 25 / ไทล์ 12): อยู่ที่หุ้นกลุ่มเดิม
        render(); syncHint(); saveUrl();
      });
      showView(grid.classList.contains('is-table') ? 'table' : 'tiles');

      var typed = q.value;                                  // พิมพ์ค้นหาไว้ก่อนการ์ดมาครบ
      if (typed && !/^#q=/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search + '#q=' + encodeURIComponent(typed)); } catch (e) {} }
      var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
      // มาจากช่องค้นหาของหน้าอื่น = เลื่อนไปที่ผล · กด Back หรือโหลดซ้ำ = ให้เบราว์เซอร์คืนตำแหน่งเดิม
      if (readUrl() && !typed && !(nav && nav.type !== 'navigate')) document.getElementById('reports').scrollIntoView({ block: 'start' });
      syncHint();
      if (early && early.id === 'kind') { kind.value = wantKind; refreshHome(); } else if (early) early.click();
      }
    })();
  </script>` : '';

// แถบเลขหน้า (เฉพาะเมื่อมีรายงาน) — สคริปต์ด้านบนเติมปุ่มให้
const pagerEl = reports.length ? `\n    <nav class="pager" id="pager" aria-label="หน้ารายงานหุ้น"></nav>` : '';

const emptyState = `
      <div class="empty">
        <p>ยังไม่มีรายงานในโฟลเดอร์นี้</p>
        <p class="hint">เพิ่มไฟล์ <code>reports/&lt;SYMBOL&gt;.html</code> แล้ว build ใหม่</p>
      </div>`;

// ---- 7) เขียน index.html ----
// CSS หน้า index — แยกเป็นตัวแปรเพราะหน้า /tag/<slug> ใช้การ์ดชุดเดียวกัน
const HOME_IMG = shareImg({ href: '/' });
const INDEX_STYLE = `<style>
  :root{
    --bg:#f1f5fc; --card:#fff; --ink:#102545; --ink-2:#3c424e; --muted:#5f6675;
    --line:#e5e7eb; --line-2:#d4d8de;
    --shadow:0 1px 2px rgba(16,24,40,.05),0 6px 18px rgba(16,24,40,.07);
    --shadow-lg:0 3px 8px rgba(16,24,40,.09),0 20px 46px rgba(16,24,40,.16);
    --display:'Sarabun','Sarabun P','Sarabun R','Sarabun A','Sarabun T','Noto Sans Thai',system-ui,sans-serif; --monoff:var(--display);
  }
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Sarabun','Sarabun P','Sarabun R','Sarabun A','Sarabun T',system-ui,sans-serif;background:var(--bg);color:var(--ink);line-height:1.68;-webkit-font-smoothing:antialiased}
  .mono{font-family:var(--monoff);font-variant-numeric:tabular-nums}
  .wrap{max-width:1264px;margin:0 auto;padding:14px 32px 72px}
  /* header ไล่โทนน้ำเงินเข้ม + glow มุม (feedback 12 ส.ค.: ดำสนิทจืด/อ่านยาก) + สเปกตรัมสีแบรนด์จริง */
  header{background:linear-gradient(120deg,#0c1c39,#153e7e);border-radius:26px;padding:0;color:#fff;position:relative;overflow:hidden;box-shadow:var(--shadow-lg)}
  header.hd{padding:30px 34px 32px} /* หน้า tag (.crumb/.lead) ไม่มี .hd-in ห่อ ให้ padding เท่ากันตรงนี้แทน */
  h1{font-family:var(--display);font-size:38px;font-weight:800;letter-spacing:-.6px;line-height:1.15}
  /* ★ ต้อง scope ใต้ .hd — คลาส "lead" ถูกใช้บนหน้าแรกด้วย (ป้ายจุดเด่น class="hl hl-* lead"
     = มงกุฎ "สูงสุดในกลุ่ม" 4 ใบ) กฎ .lead เปล่าจะรั่วไปโดนชิปพาสเทลเล็ก ๆ เหล่านั้น
     ทั้งสีตัวหนังสือเกือบขาว (ผิด AA บนพื้นอ่อน) · ขนาด/น้ำหนักฟอนต์ · margin · max-width
     ⇒ ห้ามเพิ่มกฎ .lead แบบไม่ scope เด็ดขาด (check-site มี regression check คุมไว้) */
  /* text-wrap:balance = เกลี่ยความยาวบรรทัด กันบรรทัดสุดท้ายเหลือคำโดด ๆ (ภาษาไทยไม่มีช่องว่างระหว่างคำ
     เบราว์เซอร์จึงตัดบรรทัดตามพจนานุกรม ICU — คุมจุดตัดตรง ๆ ไม่ได้ คุมได้แค่ให้บรรทัดสมดุลขึ้น) */
  .hd .lead{color:rgba(255,255,255,.78);font-size:14.5px;margin-top:8px;font-weight:300;max-width:64ch;text-wrap:balance} /* หน้า tag: ก็อปสไตล์ .sub มาใช้ */
  .crumb{margin:0 0 12px;font-size:13.5px;color:rgba(255,255,255,.72)} /* หน้า tag: breadcrumb เหนือ h1 โทนเดียวกับ .sub */
  .crumb a{color:rgba(255,255,255,.72);text-decoration:none;font-weight:500;transition:color .14s}
  .crumb a:hover{color:#fff;text-decoration:underline}
  .toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-top:18px}
  .search{position:relative;flex:1 1 220px;min-width:190px;max-width:320px;margin-left:auto}
  .search .sic{position:absolute;left:15px;top:50%;transform:translateY(-50%);width:15px;height:15px;color:var(--muted);pointer-events:none}
  .search input{width:100%;font-family:'Sarabun',sans-serif;font-size:14px;color:var(--ink);background:var(--card);border:0;border-radius:99px;padding:9px 18px 10px 40px;box-shadow:var(--shadow);outline:none;-webkit-appearance:none;transition:box-shadow .14s}
  .search input:focus{box-shadow:var(--shadow),0 0 0 3px rgba(19,21,27,.14)}
  .search input::placeholder{color:var(--muted)}
  .noresult{text-align:center;color:var(--muted);padding:40px;font-size:14px}.noresult a{display:inline-block;padding:12px;font-weight:600;color:#1557b0}.noresult a[hidden]{display:none}
  .tt-lab{font-size:12.5px;font-weight:700;color:var(--muted)} /* ป้ายนำหน้าแถวชิป — เหลือที่เดียวคือ .related ท้ายหน้า tag */
  .tagbar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
  .tsum{margin:20px 0;background:var(--card);border-radius:18px;padding:18px 24px;box-shadow:var(--shadow);font-size:14.5px;line-height:1.7;color:var(--ink-2)}
  .tsum h2{font-size:16px;color:var(--ink)}
  .tsum a{color:#1557b0;text-decoration:none}
  .tsum p a,.tsum a:hover{text-decoration:underline;text-underline-offset:3px}
  .tsum dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px 24px;margin:10px 0 0}
  .tsum dt{font-size:14px;line-height:1.5}
  .tsum dd{margin:0;font-size:22px;line-height:1.4;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
  .tsum dd small{display:block;font-size:13px;font-weight:500;color:var(--muted)}
  .tsum .tsh{margin:16px 0 6px;font-weight:600;color:var(--ink)}
  .tsum .tsb{display:flex;gap:3px;height:16px;border-radius:8px;overflow:hidden}
  .tsum .tsb i{min-width:4px}
  .tsum .tsl{list-style:none;padding:0;margin:8px 0;display:flex;flex-wrap:wrap;gap:2px 20px;font-size:14px}
  .tsum .tsl i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:4px}
  .tsum .g2{background:#137333}.tsum .g1{background:#7fbf94}.tsum .o1{background:#e8b06a}.tsum .o2{background:#b85c00}
  @media(max-width:480px){.tsum{padding:16px 18px}.tsum dl{grid-template-columns:1fr 1fr;gap:12px 16px}}
  .related{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:14px} /* แท็กที่เกี่ยวข้องท้ายหน้า tag — เลย์เอาต์+ระยะห่างแบบเดียวกับ .tagbar (14px) */
  /* ★ ชิปแท็ก — scope ใต้ที่ห่อทั้ง 2 ที่ที่ใช้จริง: .tagbar (ชิปตัวกรองบนหน้าแรก สร้างด้วย JS) และ
     .related (แท็กที่เกี่ยวข้องท้ายหน้า tag) · เดิมเป็นกฎเปล่าไม่ scope ซึ่งปลอดภัยแค่เพราะทั้งสองหน้า
     มี a.tchip รูปแบบเดียวกันจากแถวแท็กยอดนิยม — พอถอดแถวนั้นออก รูปแบบสองฝั่งก็ต่างกันทันที
     (หน้าแรกเหลือ span/button, หน้า tag เป็น a) และ check-site ฟ้องว่ากฎรั่วข้ามหน้าได้ · scope ทุกกฎ
     ใต้ ancestor เดียวกันหมด รวมถึง a./button. ด้วย เพื่อคง "ลำดับ specificity" เดิมไว้เป๊ะ
     (ถ้า scope แค่กฎฐาน กฎฐานจะกลายเป็น 0,2,0 ชนะ button.tchip 0,1,1 ⇒ พลิกลำดับที่เคยถูกต้อง) */
  :is(.tagbar,.related) .tchip{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;padding:6px 12px;border-radius:99px;background:var(--card);box-shadow:var(--shadow);color:var(--ink)}
  :is(.tagbar,.related) .tchip b{font-weight:700}
  :is(.tagbar,.related) .tchip .tx{border:0;background:transparent;cursor:pointer;font-size:14px;line-height:1;color:var(--muted);padding:0 2px}
  :is(.tagbar,.related) .tchip .tx:hover{color:var(--ink)}
  :is(.tagbar,.related) a.tchip{text-decoration:none}
  :is(.tagbar,.related) button.tchip{border:0;cursor:pointer;font-family:'Sarabun',sans-serif}
  :is(.tagbar,.related) button.tchip:hover{box-shadow:var(--shadow),0 0 0 2px rgba(19,21,27,.1)}
  .sortbar{display:flex;flex-wrap:wrap;align-items:center;gap:7px;flex:0 1 auto;min-width:0}
  .sortsep{width:1px;align-self:stretch;background:var(--line-2);margin:3px 4px}
  .sortbtn,.viewbtn{font-family:'Sarabun',sans-serif;font-size:13px;color:var(--ink-2);background:var(--card);border:0;border-radius:99px;padding:7px 15px;cursor:pointer;box-shadow:var(--shadow);transition:all .14s}
  .sortbtn:hover:not(.on),.viewbtn:hover:not(.on){color:var(--ink);transform:translateY(-1px)}
  .sortbtn.on,.viewbtn.on{background:#1557b0;color:#fff;font-weight:500}
  #viewtoggle{display:inline-flex;gap:6px;flex:none}
  .tblhint{margin:16px 0 -12px;text-align:center;font-size:12px;color:var(--muted)}
  /* ── ไทล์ (default) ── */
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(276px,1fr));gap:18px;margin-top:26px}
  #thead{display:none}
  .card{--c:#6b7280;--cd:#4b5563;display:flex;flex-direction:column;background:var(--card);border:0;border-radius:20px;padding:0;text-decoration:none;color:inherit;box-shadow:var(--shadow);position:relative;overflow:hidden;transition:transform .18s ease,box-shadow .18s ease}
  .card:hover{transform:translateY(-4px);box-shadow:var(--shadow-lg)}
  .ctop{display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:8px;background:var(--cd);padding:17px 20px 15px;position:relative;overflow:hidden}
  .ctop::after{content:"";position:absolute;right:-38px;top:-58px;width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,var(--c),transparent 68%);opacity:.75}
  .badge{font-family:var(--display);font-weight:700;font-size:23px;letter-spacing:-.3px;color:#fff;position:relative;z-index:2;line-height:1.15;flex:none}
  ${require('./tools/flag.js').CSS}
  .cflag{flex:none;position:relative;z-index:2;margin-left:auto}
  .cbody{display:flex;flex-direction:column;padding:15px 20px 16px;flex:1}
  .cname{font-family:var(--display);font-size:16px;font-weight:600;line-height:1.35;letter-spacing:-.25px}
  .ctitle{font-size:12.5px;color:var(--muted);line-height:1.45;font-weight:300;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;min-height:calc(1.45em * 2);margin-top:7px}
  .hl{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;max-width:100%;padding:5px 12px;border-radius:99px;font-size:12px;font-weight:500;line-height:1.3;border:1px solid transparent}
  .ctop .hl{flex:0 1 auto;min-width:0;margin:0 0 0 10px;position:relative;z-index:2;align-self:center}
  .hl .hl-v{font-family:var(--monoff);font-weight:600;white-space:nowrap}
  .hl .hl-d{font-weight:300;opacity:.92;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ctop .hl .hl-v{flex:none}
  .ctop .hl .hl-d{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .hl-val{background:#e7f6ee;color:#066a41;border-color:#bde3ce}
  .hl-qual{background:#f2ecfb;color:#61369a;border-color:#ddd0f2}
  .hl-inc{background:#fdf3e2;color:#9a5500;border-color:#f6dfb4}
  .hl-cheap{background:#e4f3f7;color:#0a6579;border-color:#bfe3ec}
  .hl.lead{box-shadow:0 0 0 2px rgba(230,179,21,.24)}
  .cmetrics{display:flex;flex-wrap:wrap;gap:3px 12px;margin-top:11px;font-family:var(--monoff);font-size:12px;color:var(--muted);line-height:1.6}
  .cmetrics .cm b{font-weight:600;color:var(--ink-2)}
  .cmetrics .cm.on{color:var(--cd)} .cmetrics .cm.on b{color:var(--cd)}
  .cmeta{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:12px;border-top:1px solid var(--line);white-space:nowrap}
  .go{font-family:var(--display);font-size:13px;font-weight:600;color:var(--cd);flex:none}
  .cdate{font-family:var(--monoff);font-size:12px;color:var(--muted)}
  .cdate{flex:none}
  /* ── โหมดตาราง (toggle · ทำงานทุกความกว้าง — จอแคบเลื่อนแนวนอน, spec §5.2) ──
     หัวตารางเข้ม · แถวสลับสี (zebra จาก JS ตามแถวที่มองเห็น) · MOS เขียว/แดงตามเครื่องหมาย */
  .grid.is-table{--cols:118px minmax(190px,2.2fr) repeat(4,68px) 78px;display:block;background:var(--card);border:1px solid var(--line-2);border-radius:16px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;box-shadow:var(--shadow)}
  .grid.is-table::-webkit-scrollbar{height:9px}
  .grid.is-table::-webkit-scrollbar-track{background:transparent}
  .grid.is-table::-webkit-scrollbar-thumb{background:var(--line-2);border-radius:99px}
  .grid.is-table #thead{display:grid;grid-template-columns:var(--cols);gap:0 14px;align-items:center;padding:13px 18px;background:linear-gradient(180deg,#153e7e,#0c1c39);min-width:774px;font-family:var(--monoff);font-size:12px;letter-spacing:.11em;text-transform:uppercase;color:rgba(255,255,255,.68)}
  .grid.is-table #thead .num{text-align:right}
  #thead span[data-sort]{cursor:pointer;transition:color .14s}
  #thead span[data-sort]:hover{color:#fff}
  #thead span.on{color:#fff;font-weight:600}
  #thead span.on::after{content:"▾";margin-left:3px}
  .grid.is-table .card{display:grid;grid-template-columns:var(--cols);gap:0 14px;align-items:center;border:0;border-left:3px solid var(--c);border-radius:0;padding:11px 18px 11px 15px;box-shadow:none;overflow:visible;min-width:774px}
  .grid.is-table .card.alt{background:#f4f6f9}
  .grid.is-table .card:hover{transform:none;box-shadow:none;background:#e9eef5}
  .grid.is-table .ctop{display:flex;background:none;padding:0;overflow:visible}
  .grid.is-table .ctop::after{display:none}
  .grid.is-table .badge{font-family:var(--monoff);font-size:12px;font-weight:600;color:var(--cd);letter-spacing:.02em;display:flex;align-items:center;gap:7px}
  .grid.is-table .badge::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
  .grid.is-table .cbody{display:contents}
  .grid.is-table .cname{font-size:13.5px;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .grid.is-table .ctitle,.grid.is-table .hl,.grid.is-table .go{display:none}
  .grid.is-table .cmetrics{display:contents}
  .grid.is-table .cmetrics .cm{font-size:0;text-align:right;white-space:nowrap;overflow:hidden}
  .grid.is-table .cmetrics .cm b{font-size:12px;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
  .grid.is-table .cm.pos b{color:#067647}
  .grid.is-table .cm.neg b{color:#b42318}
  .grid.is-table .cmeta{display:flex;justify-content:flex-end;margin:0;padding:0;border:0;white-space:nowrap}
  .grid.is-table .cdate{font-size:12px}
  .empty{grid-column:1/-1;text-align:center;padding:56px;background:var(--card);border-radius:20px;color:var(--muted);box-shadow:var(--shadow)}
  .empty .hint{font-size:13px;margin-top:6px}
  .empty code{font-family:var(--monoff);background:var(--bg);padding:2px 7px;border-radius:6px}
  .pager{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:34px}
  .pg{font-family:var(--monoff);font-size:12.5px;min-width:38px;height:38px;padding:0 11px;border:0;background:var(--card);color:var(--ink-2);border-radius:11px;cursor:pointer;box-shadow:var(--shadow);transition:all .14s}
  .pg.on{background:#1557b0;color:#fff;font-weight:600}
  .pg:disabled{opacity:.35;cursor:default}
  .pg:hover:not(:disabled):not(.on){color:var(--ink);transform:translateY(-1px)}
  .pg-gap{display:flex;align-items:flex-end;min-width:20px;height:38px;color:var(--muted);font-size:13px;justify-content:center}
${SF.CSS}
  /* ── มือถือ (spec §5.5: tap ≥44px · แถบกรองเลื่อนแถวเดียว) ── */
  @media(max-width:820px){
    .wrap{padding:16px 15px 60px}
    h1{font-size:29px} header{border-radius:20px}
    header.hd{padding:24px 22px 26px} /* หน้า tag (.crumb/.lead) มือถือ: padding เท่า .hd-in */
    .grid{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
    .badge{font-size:20px} .ctop{padding:15px 17px 13px} .cbody{padding:13px 17px 14px}
  }
  @media(max-width:760px){
    .sortbar{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;margin-left:-15px;margin-right:-15px;padding-left:15px;padding-right:15px}
    .sortbar::-webkit-scrollbar{display:none}
    .sortbtn,.viewbtn{min-height:44px;flex:none}
    .pg{min-height:44px;min-width:44px}
    /* mobile: search เด้งขึ้นเป็นแถวเต็มความกว้างเหนือ sortbar (แตะง่าย ≥48px) */
    .toolbar{gap:11px}
    .search{order:-1;flex:1 1 100%;max-width:none;margin-left:0}
    .search .sic{left:17px;width:16px;height:16px}
    .search input{min-height:48px;font-size:15.5px;padding-left:44px}
    .crumb a,.tsum dt a{display:inline-block;padding:7px 0}
    .tsum dt{display:flex;align-items:center;min-height:38px}
    /* ตาราง: ชื่อย่อค้างซ้ายเวลาเลื่อนดูคอลัมน์อื่น */
    .grid.is-table{--cols:88px minmax(112px,2.2fr) repeat(4,58px) 74px}
    .grid.is-table #thead,.grid.is-table .card{min-width:614px;gap:0 8px}
    .grid.is-table .ctop{position:sticky;left:0;z-index:3;align-self:stretch;background:var(--card);margin:-11px 0;padding:11px 0}
    .grid.is-table .card.alt .ctop{background:#f4f6f9}
    .grid.is-table .cflag{display:none}
  }
  @media(max-width:480px){ .grid{grid-template-columns:1fr} h1{font-size:25px} }
</style>`;
const E = require('./tools/update-earnings-dates.js').load();
const ctx = { prev: require('./tools/price-prev.js').load(), earn: E.d, est: E.tv, checked: E.checked, today: nowISO.slice(0, 10) };
const dailyPage = reports.length ? DP.todayPage(reports, ctx) : null;
const Focus = require('./tools/theme-picks');
const focusThemes = Focus.collections(TAG_VOCAB.bySlug, liveMembersOf, s => bySymbol.get(s));
const home = require('./tools/home-sections')({
  esc, reports, focusThemes, today: ctx.today, digest: dailyPage && dailyPage.digest, guides: KNOW.guides,
  search: searchBox, brand: SP.BRAND, tags: TAGS_HREF, ranks: RANK_PAGES,
});
const HOME_TITLE = `วิเคราะห์หุ้นไทยและหุ้นสหรัฐ มูลค่าเหมาะสมและปันผล | ${SP.BRAND}`;
const HOME_DESC = `ค้นหารายงานวิเคราะห์หุ้นไทยและหุ้นสหรัฐ ${reports.length.toLocaleString('en-US')} ตัว เปรียบเทียบราคา มูลค่าเหมาะสม MOS และอัตราปันผล พร้อมเครื่องมือการเงินและบทความการลงทุน`;
const HOME_LD = SP.ldScript([SP.orgLd(SITE_ORIGIN),
  { '@type': 'WebSite', '@id': SITE_ORIGIN + '/#site', name: SP.BRAND, alternateName: 'gaohoon.com', url: SITE_ORIGIN + '/', description: HOME_DESC, inLanguage: 'th', publisher: { '@id': SITE_ORIGIN + '/#org' } },
  { '@type': 'CollectionPage', url: SITE_ORIGIN + '/', name: HOME_TITLE, description: HOME_DESC, inLanguage: 'th', isPartOf: { '@id': SITE_ORIGIN + '/#site' },
    mainEntity: { '@type': 'ItemList', name: 'รายงานหุ้นอัปเดตล่าสุด', itemListElement: reports.slice(0, PAGE_SIZE).map((r, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE_ORIGIN + '/' + r.symbol, name: r.name })) } },
]);
const indexHtml = `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(HOME_TITLE)}</title>
<meta name="description" content="${escAttr(HOME_DESC)}">
${OLD_HOST_JS}
<link rel="canonical" href="${SITE_ORIGIN}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SP.BRAND}">
<meta property="og:locale" content="th_TH">
<meta property="og:title" content="${escAttr(HOME_TITLE)}">
<meta property="og:description" content="${escAttr(HOME_DESC)}">
<meta property="og:url" content="${SITE_ORIGIN}/">
<meta property="og:image" content="${HOME_IMG}">
<meta property="og:image:width" content="800">
<meta property="og:image:height" content="420">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escAttr(HOME_TITLE)}">
<meta name="twitter:description" content="${escAttr(HOME_DESC)}">
<meta name="twitter:image" content="${HOME_IMG}">
${HOME_LD}
${FONT_LINKS}
${INDEX_STYLE}
<style>${SH.SKIP_CSS}${fs.readFileSync(path.join(ROOT, '_template/home.css'), 'utf8')}</style>
</head>
<body class="blue-lens">
  ${SH.SKIP}
  <div class="wrap"><main>
    ${home.hero}
    <noscript><style>#findstock,.filters,.toolbar{display:none}</style><p>เปิด JavaScript เพื่อค้นหาและเปลี่ยนหน้า หรือดูรายชื่อหุ้นทั้งหมดตามตลาดใต้รายงาน</p></noscript>
    <section id="reports" tabindex="-1" aria-labelledby="reportHeading">
    <div class="section-title"><h2 id="reportHeading">รายงานหุ้นอัปเดตล่าสุด</h2><span id="total" role="status">${reports.length.toLocaleString('en-US')} ตัว${reports.length > PAGE_SIZE ? ' · หน้า 1 จาก ' + Math.ceil(reports.length / PAGE_SIZE) : ''}</span></div>
    ${homeFilters}${sortBar ? `<div class="toolbar">${sortBar}</div>` : ''}${activeTagBar}
    <div class="tblhint" id="tblhint" hidden>← เลื่อนตารางไปด้านข้าง เพื่อดูครบทุกคอลัมน์ →</div>
    <div class="grid">
      <div id="thead" aria-hidden="true"><span></span><span>บริษัท</span><span class="num" data-sort="mos">MOS</span><span class="num" data-sort="pe">P/E</span><span class="num" data-sort="yield">Yield</span><span class="num" data-sort="roe">ROE</span><span class="num" data-sort="updated">อัปเดต</span></div>
${reports.length ? cards : emptyState}
    </div>${noResult}${pagerEl}
    </section>${home.more}
    </main>
    ${footerOf('/')}
  </div>${searchScript}
</body>
</html>
`;

// คอมเมนต์มีไว้ให้คนแก้โค้ด ไม่ต้องส่งให้ผู้อ่าน (ตัดเฉพาะบรรทัดคอมเมนต์ล้วนของ JS และ /* */ ของ CSS)
fs.writeFileSync(path.join(OUT, 'index.html'), SITE.page(indexHtml.replace(/<script>[\s\S]*?<\/script>/g, (m) => m.replace(/^[ \t]*\/\/.*\n/gm, '')).replace(/<style>[\s\S]*?<\/style>/g, (m) => m.replace(/\/\*[\s\S]*?\*\//g, '')), 'index.html'), 'utf8');

// ---- 7) หน้า /tag/<slug> — ทางเข้าจาก Google + หน้ารวมหุ้นในธีมเดียวกัน ----
// ★ ต้องอยู่ dist/tag/ ไม่ใช่รากของ dist — check-site มองไฟล์ .html ในรากว่าเป็น "รายงาน"
// ★ ลิงก์ทุกที่ใช้ /<SYM> (absolute, ไม่มี .html) ให้ตรงกับ canonical + sitemap — /<SYM>.html ถูก Cloudflare
//   ส่งต่อแบบ 307 (ชั่วคราว) ทำให้ Google ต้องเปิดสองครั้งและได้สัญญาณไม่ตรงกัน
// bySymbol ย้ายขึ้นไปประกาศพร้อม tagPageSlugs แล้ว (ข้อ 4) — ใช้ตัวเดียวกันทั้งไฟล์
const idxOf = new Map(reports.map((r, i) => [r.symbol, i])); // hoisted ออกจาก loop ข้างล่าง — ค่าเดิมทุก slug ไม่ต้องสร้างใหม่ทุกรอบ
// ★ `ent.desc` = ประโยคอธิบายธีมสำหรับผู้อ่านเท่านั้น — กติกาการติดแท็ก (ถึงคนทำงาน) อยู่ในฟิลด์ `note`
// แยกต่างหากใน tags-vocab.json และ `validateVocab` บังคับว่า desc ต้องไม่ว่างและห้ามมี ★ (เดิมยัดสองอย่าง
// ไว้ในสตริงเดียวคั่นด้วย " — ★ …" แล้วบันทึกภายในหลุดขึ้นทั้งย่อหน้านำและ meta description ที่ Google แสดง)
// ⇒ ที่นี่ใช้ ent.desc ตรง ๆ ได้ ไม่ต้องตัดอะไร · check-site ยังตรวจซ้ำที่ output กันหลุดย้อนหลัง
if (tagPageSlugs.length) {
  fs.mkdirSync(path.join(OUT, 'tag'), { recursive: true });
  // แท็กที่เกี่ยวข้อง = slug ที่มีสมาชิก "ที่มีรายงานจริง" ทับซ้อนมากที่สุด (ลิงก์ภายในให้กราฟเชื่อมถึงกัน
  // ต้องอิง live เท่านั้น ไม่งั้นสมาชิกที่ถูกลบรายงานไปแล้วจะยังไปดันคะแนน overlap ให้แท็กที่ไม่มีจริง)
  const relatedOf = (slug) => {
    const mine = new Set(liveMembersOf(slug));
    return tagPageSlugs
      .filter((s) => s !== slug)
      .map((s) => ({ s, n: liveMembersOf(s).filter((x) => mine.has(x)).length }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n).slice(0, 5).map((x) => x.s);
  };
  for (const slug of tagPageSlugs) {
    const ent = TAG_VOCAB.bySlug.get(slug);
    const syms = liveMembersOf(slug);
    const cardsHtml = syms.slice().sort((a, b) => idxOf.get(a) - idxOf.get(b))
      .map((s) => cardHtml[idxOf.get(s)]).join('\n');
    const url = `${SITE_ORIGIN}/tag/${slug}`;
    const desc = ent.desc;
    const members = syms.map((x) => bySymbol.get(x)), pageTitle = SP.tagTitle(ent.label, syms.length), metaDesc = SP.tagDesc(desc, members);
    const trail = [{ label: 'หน้าแรก', href: '/' }, { label: 'ธีมหุ้นทั้งหมด', href: TAGS_HREF }, ...(groupOfTag(slug) ? [groupOfTag(slug)].map(({ label, href }) => ({ label, href })) : []), { label: ent.label, href: '/tag/' + slug }];
    const related = relatedOf(slug);
    fs.writeFileSync(path.join(OUT, 'tag', slug + '.html'), SITE.page(`<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${escAttr(metaDesc)}">
${OLD_HOST_JS}${tagIndexable(slug) ? '' : '\n<meta name="robots" content="noindex,follow">'}
<link rel="canonical" href="${url}">
${SP.shareTags({ url, title: pageTitle, desc: metaDesc, image: shareImg({ href: '/tag/' + slug, label: ent.label, hd: groupOfTag(slug) && ART.headIcon('cat', groupOfTag(slug).slug).hd }) })}
${SP.ldScript([SP.orgLd(SITE_ORIGIN), SP.crumbLd(SITE_ORIGIN, trail), { '@type': 'CollectionPage', '@id': url, url, name: `หุ้นกลุ่ม ${ent.label}`, description: metaDesc, inLanguage: 'th', publisher: { '@id': SITE_ORIGIN + '/#org' }, mainEntity: SP.listLd(SITE_ORIGIN, syms.slice().sort((a, b) => idxOf.get(a) - idxOf.get(b)).map((x) => bySymbol.get(x))) }])}
${FONT_LINKS}
${INDEX_STYLE}
<style>${ART.HEAD_CSS}${Focus.css}</style>
${SH.CSS}
${HEAD_JS}
</head>
<body>
  ${SH.bar('/tag/' + slug)}
  <div class="wrap"><main id="main" tabindex="-1">
    <header class="hd${groupOfTag(slug) ? ' hdt' : ''}">
      <nav class="crumb" aria-label="เส้นทาง">${SP.crumbInner(trail)}</nav>${groupOfTag(slug) ? '\n      ' + ART.headIcon('cat', groupOfTag(slug).slug).hd : ''}
      <h1>หุ้นกลุ่ม ${esc(ent.label)}</h1>
      <p class="lead">${esc(desc)} · <b>${syms.length}</b>&nbsp;รายงาน</p>
    </header>
    ${SP.tagSummaryHtml(members)}
    ${Focus.section(members, pricedAt(members), esc)}
    <div class="grid">
${cardsHtml}
    </div>
    ${related.length ? `<nav class="related"><span class="tt-lab">แท็กที่เกี่ยวข้อง:</span> ${related.map((s) => `<a class="tchip" href="/tag/${s}">${esc(TAG_VOCAB.bySlug.get(s).label)}</a>`).join(' ')}</nav>` : ''}
    </main>
    ${footerOf()}
  </div>
  <script>
    (function () {${CARD_HYDRATE_JS}
      // หน้า tag ไม่แบ่งหน้า การ์ดอยู่ใน DOM ครบตลอด
      hydrateDates(document);
    })();
  </script>
</body>
</html>
`, `tag/${slug}.html`, true));
  }
  log('tag pages:', tagPageSlugs.length + ' หน้า → dist/tag/');
}

// ---- 8) หน้ารวม: /all/<ตลาด> · /all/tags · /rank/* · /info/* — ไม่มีการ์ด อ่านได้ครบโดยไม่ใช้ JS (JS มีไว้ค้นและเรียงเท่านั้น) ----
// ข้อความและโครงอยู่ใน tools/site-pages.js
const SHELL = { origin: SITE_ORIGIN, head: [OLD_HOST_JS, FONT_LINKS, INDEX_STYLE, SH.CSS, HEAD_JS].join('\n'), bar: SH.bar, footer: footerOf, ogImage: shareImg };
const cssOf = (s) => [...s.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]), SHARED_CSS = [...cssOf(SHELL.head), SP.PAGE_CSS];
const writePage = (p) => {
  const abs = path.join(OUT, ...p.href.slice(1).split('/')) + '.html';
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, SITE.page(SP.pageHtml({ ...p, trail: [{ label: 'หน้าแรก', href: '/' }, ...(p.parents || []), { label: p.label, href: p.href }], body: p.body }, SHELL), p.href.slice(1) + '.html', SHARED_CSS));
};
// หมวดใหญ่ก่อน · ในหมวดเรียงตามชื่อย่อ
const byCategory = (rs) => { const m = new Map(); for (const r of rs) { const c = categoryOfSym(r.symbol), k = c ? c.label : 'ธุรกิจอื่น'; m.set(k, [...(m.get(k) || []), r]); } return [...m].sort((a, b) => b[1].length - a[1].length); };
for (const l of LISTS) writePage({
  href: l.href, label: l.label, ...ART.headIcon('site', 'list'), title: `รายชื่อ${l.label} ${l.items.length.toLocaleString('en-US')} ตัว พร้อมมูลค่าเหมาะสม`, h1: `รายชื่อ${l.label}`,
  desc: `รายชื่อ${l.label} ${l.items.length.toLocaleString('en-US')} ตัว เทียบราคา มูลค่าเหมาะสม (Fair Value) ส่วนเผื่อ (MOS) P/E และปันผลแยกตามธุรกิจ`,
  lead: `แยกตามธุรกิจ เรียงตามชื่อย่อ · <b>${l.items.length.toLocaleString('en-US')}</b>&nbsp;รายงาน`,
  body: SP.findBox('ค้นหาหุ้น', 'ชื่อย่อหรือชื่อบริษัท') + `    <p class="rnote">กดชื่อธุรกิจเพื่อเปิดรายชื่อ อยากเรียงลำดับทั้งตลาด ใช้<a href="${SCR.PAGE.href}?market=${l.href.slice(5).toUpperCase()}">หน้าคัดกรองหุ้น</a> อ่านความหมายได้ที่ <a href="/info/mos">MOS</a> <a href="/info/pe">P/E</a> และ<a href="/info/dividend-yield">อัตราปันผล</a></p>\n    ` + SP.listGroups(byCategory(l.items)) + SP.LIST_JS,
});
for (const p of [...FUND_PAGES.hubs, ...FUND_PAGES.funds]) writePage(p);
for (const [name, rows] of FUND_PAGES.data) fs.writeFileSync(path.join(OUT, 'data', name + '.json'), JSON.stringify(rows)); // รายชื่อเต็มของหน้าหมวด โหลดเมื่อค้นหา กรอง หรือกดดูเพิ่ม
// วันนี้มีอะไรเปลี่ยน + หุ้นของฉัน
if (reports.length) {
  const p = dailyPage;
  writePage(p); writePage(DP.myPage({ lessons: KNOW.guides.length })); writePage(PORT.page()); writePage(ASK.page());
  const dh = require('./tools/update-dividends.js').load(), dr = DIV.rows(reports, dh, { name: SP.plainName, noPayout: (r) => (r.tags || []).some((t) => /^reit-/.test(t)) });
  writePage(DIV.page(dr, dh, dh.checked && DP.thDate ? DP.thDate(dh.checked) : '')); fs.writeFileSync(path.join(OUT, 'data', 'dividend.json'), JSON.stringify(dr));
  fs.writeFileSync(path.join(OUT, 'data', 'my.json'), JSON.stringify(DP.myData(DP.rows(reports, ctx), p.digest.last, (s) => (categoryOfSym(s) || {}).label, DP.flags(), ctx.today)));
}
// คัดกรองหุ้นและเทียบหุ้น: ตัวเลือกอยู่ใน HTML ตัวเลขทุกหุ้นอยู่ใน /data/screen.json และ /data/compare.json
if (reports.length) {
  const themes = tagPageSlugs.map((s) => ({ slug: s, label: TAG_VOCAB.bySlug.get(s).label, category: TAG_VOCAB.bySlug.get(s).category, n: liveMembersOf(s).length })).sort((a, b) => b.n - a.n || (a.slug < b.slug ? -1 : 1));
  const cats = GROUP_PAGES.map((g) => ({ slug: g.slug, label: g.label, n: g.syms.length }));
  writePage(SCR.page({ total: reports.length, cats, themes }));
  fs.writeFileSync(path.join(OUT, 'data', 'screen.json'), JSON.stringify(SD.screenData(reports, { cats, themes, retired: TAG_VOCAB.retired, catOf: (s) => (categoryOfSym(s) || {}).slug })));
  writePage(VS.page({ has: (s) => bySymbol.has(s), cats: Object.fromEntries(cats.map((c) => [c.slug, c.label])), list: HEAD_ASSETS.list }));
  fs.writeFileSync(path.join(OUT, 'data', 'compare.json'), JSON.stringify(SD.compareData(reports, FINANCIALS)));
}
// รายการธีม — ในหน้าหมวดและหน้าธีมทั้งหมด · เรียงจากกลุ่มใหญ่ไปเล็ก
const themeList = (slugs) => `    <ul class="tlist">\n${slugs.slice().sort((a, b) => (liveMembersOf(b).length - liveMembersOf(a).length) || (a < b ? -1 : 1))
  .map((s) => { const e = TAG_VOCAB.bySlug.get(s); return `<li data-s="${liveMembersOf(s).join(' ')}"><a href="/tag/${s}"><b>${esc(e.label)} (${liveMembersOf(s).length})</b>${esc(e.desc)}</a></li>`; }).join('\n')}\n    </ul>`;
const TAGS_CRUMB = { label: 'ธีมหุ้นทั้งหมด', href: TAGS_HREF };
if (tagPageSlugs.length) writePage({
  href: TAGS_HREF, label: TAGS_CRUMB.label, ...ART.headIcon('site', 'start-group'), title: GROUP_PAGES.length ? `ธีมหุ้นทั้งหมด ${tagPageSlugs.length} กลุ่ม ใน ${GROUP_PAGES.length} หมวดธุรกิจ` : `ธีมหุ้นทั้งหมด ${tagPageSlugs.length} กลุ่ม แยกตามธุรกิจ`, h1: 'ธีมหุ้นทั้งหมด',
  desc: `สำรวจ ${focusThemes.length} ธีมลงทุนและ ${tagPageSlugs.length} กลุ่มธุรกิจในไทยและสหรัฐ พร้อมหุ้นคัดกรองตาม MOS, ROE และ P/E ตั้งแต่ AI ถึงสุขภาพและยา`,
  lead: `<b>${tagPageSlugs.length}</b>&nbsp;กลุ่ม` + (GROUP_PAGES.length ? ` ใน <b>${GROUP_PAGES.length}</b>&nbsp;หมวดธุรกิจ` : ' เรียงตามจำนวนรายงาน'),
  style: Focus.css + Focus.hubCss,
  body: SP.findBox('ค้นหาธีม', 'ธีม ธุรกิจ หรือหุ้น เช่น AI, PTT') +
    Focus.hub(focusThemes, TAG_VOCAB.bySlug, ctx.today, esc) + (GROUPS.length ? '    <section id="business"><h2>รายชื่อหุ้นทั้งหมดตามธุรกิจ</h2><p>ครบทุกตัวที่เรามีรายงาน แยกตามประเภทธุรกิจ</p><div class="biz-grid">\n' + GROUPS.filter((g) => g.themes.length).map((g) => `    <details class="gsec" id="${g.slug}"><summary><h2 class="hi"><span class="aic">${ART.icon('cat', g.slug, 36)}</span><span>${esc(g.label)}${g.syms.length ? ` <small>${g.syms.length} ตัว</small>` : ''}</span></h2></summary><p>${esc(g.desc)}${g.syms.length ? ` · <a href="${g.href}">ดูหุ้นทั้งหมวด ›</a>` : ''}</p>\n${themeList(g.themes)}</details>`).join('\n') + '\n    </div></section>' : themeList(tagPageSlugs)) + (GROUPS.length ? SP.THEME_JS : ''),
});
// หน้าหมวด: ภาพรวม → ธีมในหมวด → หุ้นทุกตัวแยกตามธีมหลัก
for (const g of GROUP_PAGES) {
  const byTheme = g.themes.map((s) => ({ s, items: g.syms.filter((x) => TAG_DATA.tags[x][0] === s) })).filter((x) => x.items.length).sort((a, b) => b.items.length - a.items.length || (a.s < b.s ? -1 : 1));
  writePage({
    href: g.href, label: g.label, parents: [TAGS_CRUMB], ...ART.headIcon('cat', g.slug), h1: `หุ้นหมวด ${g.label}`,
    title: `หุ้นหมวด ${g.label} ${g.syms.length} ตัว แยกตามธีม`,
    desc: `${g.desc} รวม ${g.syms.length} รายงาน เทียบ P/E ปันผล และ MOS แยกตามธีมธุรกิจ`,
    lead: `${esc(g.desc)} · <b>${g.syms.length}</b>&nbsp;รายงาน`,
    body: `    ${SP.tagSummaryHtml(g.syms.map((s) => bySymbol.get(s)))}
    <section class="gsec"><h2>ธีมในหมวดนี้</h2>\n    ${SP.themeCards(g.themes.map((s) => ({ href: `/tag/${s}`, label: TAG_VOCAB.bySlug.get(s).label, desc: TAG_VOCAB.bySlug.get(s).desc, items: liveMembersOf(s).map((x) => bySymbol.get(x)) })).sort((a, b) => b.items.length - a.items.length || (a.href < b.href ? -1 : 1)))}</section>
    <section class="gsec"><h2>หุ้นทุกตัวในหมวดนี้</h2><p>แยกตามธีมหลัก กดชื่อธีมเพื่อเปิดหรือปิดตาราง</p></section>
${byTheme.map(({ s, items }, i) => `    <details class="gsec gfold"${i ? '' : ' open'}><summary><h2>${esc(TAG_VOCAB.bySlug.get(s).label)} <small>${items.length} ตัว</small></h2></summary>
    <p><a href="/tag/${s}">ดูภาพรวมธีมนี้</a></p>${SP.listTable(items.map((x) => bySymbol.get(x)))}</details>`).join('\n')}${SP.SORT_JS}`,
  });
}
const learnOf = (p) => LEARN_PAGES.find((l) => p.slug.endsWith('-' + l.rank));
const learnNav = (self) => `<h2>อ่านต่อ</h2>\n${IC.linkCards([
  ...LEARN_PAGES.filter((l) => l !== self).map((l) => ({ href: l.href, label: esc(l.label), sub: 'อ่านสั้นๆ พร้อมตัวอย่าง', ic: IC.LINK_ICON[l.slug] })),
  ...(self ? RANK_PAGES.filter((r) => learnOf(r) === self).map((r) => ({ href: r.href, label: esc(r.label), sub: 'ดูรายชื่อ', ic: ['rank', r.slug.replace(/^(?:th|us)-/, '')] })) : []),
  { href: KN.HUB.href, label: KN.HUB.label, sub: 'เรียนทีละบท', ic: IC.LINK_ICON.knowledge },
])}`;
for (const p of RANK_PAGES) { const read = learnOf(p) || p.read; writePage({
  ...p, h1: p.title, desc: `${p.title} ${p.lead} พร้อม P/E และมูลค่าเหมาะสม อัปเดตตามราคาปิดล่าสุดในรายงาน`,
  lead: `${esc(p.lead)}${read ? ` <a href="${read.href}">${esc(read.label)}</a>` : ''}`,
  body: `    ${SP.rankNav(p, RANK_PAGES)}\n${/dividend$/.test(p.key) ? `    <a class="rkgo" href="${DIV.PAGE.href}#${p.mk}-run">${ART.icon('rank', 'dividend', 44, true)}<span><b>ดูว่าตัวไหนจ่ายปันผลสม่ำเสมอ</b>ประวัติ 10 ปี เดือน XD และเงินที่ได้หลังภาษี</span></a>\n` : ''}    ${SP.rankTop(p)}\n    ${SP.rankTable(p)}\n    ${SP.tagSummaryHtml(p.items, 'ภาพรวมรายชื่อนี้')}${SP.SORT_JS}`,
}); }
for (const p of LEARN_PAGES) writePage({ ...p, h1: p.title, lead: esc(p.lead), type: 'WebPage', parents: [{ label: 'วิธีประเมินมูลค่า', href: '/info/method' }], style: p.style + IC.CSS, body: `    <article class="doc kdoc">\n${IC.render(p.slug, `${p.body}\n${learnNav(p)}\n<p>ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p>`)}\n    </article>` });
for (const p of INFO_PAGES) writePage({ ...p, ...(p.slug === 'method' ? ART.hero('method') : {}), style: MP.CSS + KN.CSS + p.style + IC.CSS, h1: p.title, lead: esc(p.lead), type: p.slug === 'about' ? 'AboutPage' : 'WebPage', body: `    <article class="doc kdoc">\n${IC.render(p.slug, p.body + (p.slug === 'method' ? '\n' + learnNav() : ''))}\n    </article>` });
for (const p of [KN.hubPage(KNOW, KNOW_REAL), ...KNOW_PAGES]) writePage(p);
const HIST_ASSETS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'hist-assets.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'data', 'tools.json'), JSON.stringify(TP.stockData(reports, shortName, (sym) => { try { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'reports', sym + '.json'), 'utf8')); const f = j.fundamentals; return f && f.currency && f.currency !== j.currency ? null : f; } catch { return null; } })));
fs.writeFileSync(path.join(OUT, 'data', 'funds.json'), JSON.stringify(FP.toolData(readJson('funds.json', []), readJson('funds-nav.json', {})))); // ช่องค้นหากองทุนของ /tools/stockfund และ /tools/fundcompare
fs.writeFileSync(path.join(OUT, 'data', 'loan-rates.json'), JSON.stringify(TP.RATES)); // หน้าเงินกู้โหลดไฟล์นี้ทุกครั้งที่เปิด
fs.writeFileSync(path.join(OUT, 'data', 'status.json'), JSON.stringify(require('./tools/data-status.js').status()) + '\n'); // วันที่ล่าสุดของข้อมูลแต่ละชุด ให้ tools/check-live.js ตรวจหลัง push
for (const p of [TP.hubPage(), ...TP.TOOLS.map((t) => TP.toolPage(t, TOOL_ASSET, HIST_ASSETS))]) writePage(p);
log('hub pages:', HUB_LINKS.map((l) => l.href).join(' ') + ` · หมวด ${GROUP_PAGES.length} หน้า`);

{
  const [views, save, pv] = stockJs('@@s@@', '@@i@@', '@@p@@').map(innerJs);
  const files = SITE.finish([SA.sharedEngine(readPartial('engine.js'), THEME_DEFAULTS), 'window.__TA_CFG__=_R.t;', views, save, `if(document.getElementById("pv"))${pv}`]);
  for (const d of [SA.DIR, SA.CSS_DIR]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  const homeJs = SA.DIR + 'home.js', bodyOf = (f, b) => (f === homeJs ? b + APP.APP : b);
  for (const [f, body] of files) fs.writeFileSync(path.join(OUT, f), bodyOf(f, body));
  // ท้ายสุด: เลขรุ่นของหน้าแรกนับรวมไฟล์ที่ /sw.js เก็บคู่กัน
  const home = path.join(OUT, 'index.html');
  fs.writeFileSync(home, APP.stamp(fs.readFileSync(home, 'utf8'), [homeJs, CARDS_URL].map((f) => fs.readFileSync(path.join(OUT, f), 'utf8'))));
  const hf = path.join(OUT, '_headers'), ht = fs.readFileSync(hf, 'utf8');
  if (!ht.includes('{{inline-script-hashes}}')) throw new Error('_headers: ไม่มีที่ใส่ sha256 ของสคริปต์ในหน้า');
  fs.writeFileSync(hf, ht.replace('{{inline-script-hashes}}', () => SITE.hashes().join(' ')));
  log('CSS/JS ร่วม:', files.length + ' ไฟล์');
}
if (process.env.SHARE_SPECS) fs.writeFileSync(process.env.SHARE_SPECS, JSON.stringify(SHARE.used));
if (SHARE.missing.length) log(`⚠ ${SHARE.missing.length} หน้ายังไม่มีรูปแชร์ของตัวเอง (${SHARE.missing.slice(0, 5).join(' ')}) — รัน npm run share-cards แล้ว commit static/share/`);
log(`✅ สร้าง dist/ เสร็จ — ${reports.length} รายงาน + index.html + reports.json`);
