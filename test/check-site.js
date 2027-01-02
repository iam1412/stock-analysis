#!/usr/bin/env node
'use strict';

/**
 * check-site.js — Quality gate ระดับเว็บไซต์ (รันหลัง `node build.js`)
 *
 * ตรวจสิ่งที่ check-reports.js (ตรวจ source ทีละไฟล์) มองไม่เห็น:
 *   1) ความครบ: ทุก reports/*.html ปรากฏใน dist/, reports.json และมีการ์ดใน index.html
 *   2) Render: <script> ใน dashboard parse ได้ (new Function) + id ที่ JS อ้างมีจริงใน DOM
 *   3) ความปลอดภัย: external resource = Google Fonts (https) เท่านั้น, ห้าม <script src> ภายนอก, ห้าม http://
 *   4) โครงสร้าง: container tag สมดุล, มี <title>/<h1> อย่างละ 1
 *   5) กราฟ/gauge สมเหตุสมผล: จุดสุดท้าย≈ราคา, min/max ครอบข้อมูล, marker อยู่ในช่วง gmin–gmax
 *   6) เครดิตโมเดล AI: ไม่เหลือ "stock-analyzer workflow", มีเครดิต 🤖 …·ผู้พัฒนาโมเดล, โมเดลใน footer = meta ai-model
 *
 * ใช้: node test/check-site.js   (npm run verify จะรัน build แล้วตามด้วยตัวนี้)
 * exit 0 = ผ่าน, 1 = มี error → ห้าม publish. ไม่มี dependency ภายนอก
 */

const fs = require('fs');
const path = require('path');
const { firstNum } = require('./check-reports');
const RM = require('../tools/report-meta.js');   // เจ้าของเดียวของ regex stock-meta/report-data/.px
const HC = require('../tools/home-cards');
const SA = require('../tools/site-assets.js');

const ROOT = path.join(__dirname, '..');
const REPORTS_DIR = path.join(ROOT, 'reports');
const DIST = path.join(ROOT, 'dist');
const inlineOk = (() => { const memo = new Map(); let head; return (js) => { if (head === undefined) { const f = path.join(DIST, '_headers'); head = (fs.existsSync(f) && (fs.readFileSync(f, 'utf8').match(/Content-Security-Policy-Report-Only: .*script-src ([^;]*)/) || [])[1]) || ''; } if (!memo.has(js)) memo.set(js, head.includes(`'sha256-${require('crypto').createHash('sha256').update(js).digest('base64')}'`)); return memo.get(js); }; })();
const siteFile = SA.reader(DIST), siteHas = (f) => fs.existsSync(path.join(DIST, f));

const stripTags = (h) => String(h).replace(/<[^>]+>/g, ' ');
const grab = (re, h) => { const m = String(h).match(re); return m ? m[1] : null; };
const sym = (f) => f.replace(/\.html$/i, '');

const FONT_ALLOW = /^https:\/\/fonts\.(googleapis|gstatic)\.com(?:\/|$)/; // อนุญาตทั้ง preconnect (origin เปล่า) และ css (มี path)
// โดเมนของเว็บเอง (mirror ค่า SITE_ORIGIN ใน build.js — อย่า require('../build.js') มาดึงตรง ๆ เพราะไฟล์นั้นรัน build ทั้งก้อนทันทีที่ import)
// หน้า tag ใช้ absolute URL ใน <link rel="canonical"> (ทุกหน้า รวม index/รายงาน) ต้องอนุญาตไว้ ไม่งั้น external-resource check จะฟ้องผิด
const SITE_ALLOW = /^https:\/\/gaohoon\.com(?:\/|$)/;
const CONTAINER_TAGS = ['html', 'head', 'body', 'script', 'style', 'footer', 'svg', 'header', 'section'];

// ---- รายชื่อไฟล์ .html ทั้งหมดใน dist/ ระดับราก + dist/tag/ (ใช้เฉพาะสแกนที่ต้องมองทั้งเว็บ เช่น dead-link/security/structure) ----
// ★ ไม่ใช่ตัวเดียวกับ coverage check (main ข้อ 1) ซึ่งต้องมองเฉพาะไฟล์ระดับรากเป็น "รายงาน" เท่านั้น —
//   ห้ามเอาไปแทนที่ fs.readdirSync(DIST) ตรงนั้น ไม่งั้นหน้า tag จะถูกนับเป็นรายงานค้าง (คนละชั้นกับ scan นี้)
const SUB_DIRS = ['tag', 'group', 'all', 'rank', 'info', 'knowledge', 'tools', 'funds'];   // หน้าที่ไม่ใช่รายงาน (ไม่อยู่รากของ dist)
const NOT_REPORT = new Set(['index.html', 'tools.html', 'funds.html']); // หน้ารากที่ไม่ใช่รายงานหุ้น
function listDistHtmlFiles(distDir) {
  const root = fs.readdirSync(distDir).filter((f) => /\.html$/i.test(f)).map((f) => ({ rel: f, abs: path.join(distDir, f) }));
  const sub = SUB_DIRS.flatMap((d) => {
    const dir = path.join(distDir, d);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.html$/i.test(f)).map((f) => ({ rel: d + '/' + f, abs: path.join(dir, f) })) : [];
  });
  return [...root, ...sub];
}

// ---- token ที่แทนไม่สำเร็จ ({{…}}) ต้องไม่ถึง dist — ทุกไฟล์ข้อความ รวม reports.json / data/*.json ----
const TEXT_FILE = /\.(html|json|js|xml|txt|webmanifest|svg|css)$/i;
function checkNoTokens(distDir) {
  const errors = [];
  for (const d of fs.readdirSync(distDir, { withFileTypes: true })) {
    const p = path.join(distDir, d.name);
    if (d.isDirectory()) errors.push(...checkNoTokens(p));
    else if (TEXT_FILE.test(d.name)) {
      const m = fs.readFileSync(p, 'utf8').match(/\{\{(?:(?:rd|lit):[^{}]*|[A-Za-z0-9.]+)\}\}/);
      if (m) errors.push(`${path.relative(DIST, p)}: มี token ที่แทนไม่สำเร็จ ${m[0]}`);
    }
  }
  return errors;
}

// ---- security + structure (รันกับทุกไฟล์ใน dist รวม index.html) ----
function checkSecurityStructure(html, name, isReport) {
  const errors = [], warnings = [];

  // external resources
  for (const m of html.matchAll(/(?:href|src)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
    const url = m[1];
    if (!FONT_ALLOW.test(url) && !SITE_ALLOW.test(url)) errors.push(`external resource ไม่อนุญาต: ${url} (อนุญาตเฉพาะ Google Fonts https และโดเมนตัวเอง)`);
  }
  // <script src=…> อนุญาตเฉพาะ bundle ของเราเอง: กราฟ TA, เครื่องมือ และแถบบน head-* (same-origin, ชื่อไฟล์มี hash) — อย่างอื่นถือเป็นความเสี่ยง supply-chain
  const TA_SCRIPT_SRC = isReport ? /^\/static\/site\/(report|head)\.js$/ : /^\/(static\/site\/[a-z0-9-]+|assets\/(my-plus|my-port|my-pass|my-kit)-[0-9a-f]{8})\.js$/;
  for (const m of html.matchAll(/(?:href|src)="\/(static\/(?:site|css)\/[^"]+)"/g)) if (!siteHas(m[1])) errors.push(`ไม่มีไฟล์ ${m[1]}`);
  if (isReport && !['css/report.css', 'site/report.js'].every((f) => html.split(`"/static/${f}"`).length === 2)) errors.push('รายงานต้องเรียก report.css และ report.js อย่างละครั้ง');
  for (const m of html.matchAll(/<script[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    if (!TA_SCRIPT_SRC.test(m[1])) errors.push(`พบ <script src="${m[1]}"> ที่ไม่อนุญาต (เสี่ยง supply-chain) — ห้าม`);
  }

  // กติกา CSP ใน _headers: สคริปต์ในหน้าต้องมี sha256 ตรงกัน · ห้าม onclick= และ javascript: (S6)
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (!inlineOk(m[1])) errors.push(`สคริปต์ในหน้าไม่มีใน CSP: ${m[1].slice(0, 60)}`);
  if (/<[a-z][^>]*\s(?:on[a-z]+\s*=\s*["']|href="javascript:)/i.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ''))) errors.push('มี on…= หรือ javascript: ในหน้า (ผิด CSP)');

  // แถบบน (โลโก้ ค้นหา เมนู): ทุกหน้ามีหนึ่งชุดพร้อมสคริปต์ ยกเว้นหน้าแรกที่มีแถบของตัวเอง
  const bars = (html.match(/<div class="gh-bar/g) || []).length, wantBar = name === 'index.html' ? 0 : 1;
  if (bars !== wantBar || (html.match(/src="\/static\/site\/head\.js"/g) || []).length !== wantBar) errors.push(`แถบบนของหน้าไม่ถูกต้อง: พบ ${bars} ชุด ต้องมี ${wantBar}`);

  // ลิงก์ข้ามไปเนื้อหา (U6): จุดแรกของหน้า และปลายทางมีจริงหนึ่งที่ รับโฟกัสได้
  if (!/<body[^>]*>\s*<a class="gh-skip" href="#main">/.test(html) || (html.match(/\sid="main"/g) || []).length !== 1 || !html.includes(' id="main" tabindex="-1">')) errors.push('ลิงก์ข้ามไปเนื้อหาไม่ครบ (.gh-skip → #main)');

  // รายงานทุกฉบับและหน้าวิธีคิด: ลิงก์แจ้งข้อผิดพลาดหนึ่งที่ มีชื่อหุ้นในหัวเรื่อง · รายงานมีลิงก์วิธีคิดในบรรทัดเดียวกัน (G2)
  if (isReport || name.endsWith('info/method.html')) {
    const mail = require('../tools/site-footer.js').errorMail(isReport ? path.basename(name, '.html') : 'วิธีประเมินมูลค่า');
    if (html.split(`href="${mail}">รายงานข้อผิดพลาด</a>`).length !== 2 || (isReport && !/<p class="trust"><a rel="nofollow" href="\/all\/compare\?s=[^"]+">เทียบกับหุ้นอื่น<\/a> · <a href="\/info\/method">/.test(html))) errors.push('ไม่มีลิงก์รายงานข้อผิดพลาด หรือหัวเรื่องไม่ตรงหน้า');
  }

  // script parse + referenced ids
  const full = html.includes('"/static/site/') ? SA.open(html, siteFile) : html, noVote = isReport && !html.includes('id="pv"');   // โค้ดที่ย้ายไปไฟล์ก็ต้องตรวจกับ id ของหน้านี้ · โหวตราคาทำงานเฉพาะหน้าที่มีกล่อง #pv
  for (const m of full.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    // ตรวจเฉพาะสคริปต์ JS จริง — data block (เช่น type="application/json" id="stock-meta") ไม่ใช่โค้ด จึงไม่ต้อง parse/ตรวจ id
    const tt = (m[1].match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (tt && !/^(text\/javascript|application\/javascript|module)$/i.test(tt.trim())) continue;
    const body = m[2];
    try { new Function(body); } catch (e) { errors.push(`<script> มี syntax error: ${e.message}`); continue; }
    const ids = new Set();
    for (const g of body.matchAll(/getElementById\(["']([^"']+)["']\)/g)) ids.add(g[1]);
    for (const g of body.matchAll(/querySelector\(["']#([\w-]+)/g)) ids.add(g[1]);
    for (const id of ids) if (!(noVote && /^pvm?$/.test(id)) && !new RegExp(`id\\s*=\\s*["']${id}["']`).test(html)) errors.push(`JS อ้าง #${id} แต่ไม่มี element id นี้ใน DOM`);
  }

  // container tag balance + single title/h1
  for (const t of CONTAINER_TAGS) {
    const open = (html.match(new RegExp(`<${t}(?:\\s|>)`, 'gi')) || []).length;
    const close = (html.match(new RegExp(`</${t}>`, 'gi')) || []).length;
    if (open !== close) errors.push(`<${t}> เปิด/ปิดไม่สมดุล (${open}/${close})`);
  }
  if (isReport) {
    if ((html.match(/<title>/gi) || []).length !== 1) errors.push('ต้องมี <title> เพียง 1');
    if ((html.match(/<h1[\s>]/gi) || []).length !== 1) errors.push('ต้องมี <h1> เพียง 1');
  }
  return { errors, warnings };
}

// ---- ท้ายเว็บกลาง (tools/site-footer.js): ทุกหน้าใน dist ต้องมีเมนูและข้อความหนึ่งชุดพอดี ----
function checkFooter(distDir) {
  const bad = []; let n = 0;
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name); if (f.isDirectory()) { walk(p); continue; } if (!/\.html$/i.test(p)) continue;
    n++; const h = fs.readFileSync(p, 'utf8'), c = (s) => h.split(s).length - 1;
    if (c('<nav class="fnav"') !== 1 || c('<footer class="sft">') !== 1 || c('<footer') !== 1) bad.push(path.relative(distDir, p));
  } };
  walk(distDir);
  return { n, errors: bad.length ? [`ท้ายเว็บกลางขาดหรือซ้ำ ${bad.length} หน้า: ${bad.slice(0, 5).join(', ')}`] : [] };
}

// ---- เครดิตโมเดล AI ในรายงาน dist (build.js แทน "stock-analyzer workflow" → 🤖 … <model> · ผู้พัฒนาโมเดล) ----
// ตรวจ end-to-end ว่า: (1) ไม่เหลือข้อความ workflow เดิม (2) มีเครดิตโมเดล (3) โมเดลใน footer = meta ai-model ของไฟล์นั้น
function checkModelCredit(html, name) {
  const errors = [];
  if (/สร้างด้วย\s*stock-analyzer\s*workflow/i.test(html))
    errors.push('ยังพบ "สร้างด้วย stock-analyzer workflow" ใน dist (build แทนเครดิตโมเดลไม่สำเร็จ)');
  const m = html.match(/🤖[^<]*<b>([^<]+)<\/b>\s*·\s*(Anthropic|OpenAI)\b/);
  if (!m) { errors.push('footer ไม่มีเครดิตโมเดล AI และผู้พัฒนา'); return { errors, warnings: [] }; }
  const footerModel = m[1].trim();
  const gpt = RM.GPT_MODEL_FMT.test(footerModel);
  if (!gpt && !/^Claude\s/i.test(footerModel)) errors.push(`ไม่รู้จักโมเดลใน footer "${footerModel}"`);
  const maker = gpt ? 'OpenAI' : 'Anthropic';
  if (m[2] !== maker) errors.push(`เครดิตผู้พัฒนา "${m[2]}" ไม่ตรงกับโมเดล "${footerModel}"`);
  const meta = grab(/<meta\s+name=["']ai-model["']\s+content=["']([^"']+)["']/i, html);
  if (meta && footerModel !== meta.trim())
    errors.push(`โมเดลใน footer "${footerModel}" ≠ meta ai-model "${meta.trim()}" (per-report ไม่ตรงกัน)`);
  return { errors, warnings: [] };
}

// ---- chart/gauge plausibility (เฉพาะไฟล์รายงาน) ----
function checkRender(html, name) {
  const errors = [], warnings = [];
  const hp = RM.readHeaderPrice(html);
  const px = hp ? hp.price : null;

  // ตัวเลขที่ report.js ใช้วาด = บล็อก report-data ในหน้า (โค้ดวาดอยู่ใน /static/site/report.js ชุดเดียวทุกหุ้น)
  const dm = html.match(require('../tools/report-meta.js').REPORT_DATA_RE);
  if (!dm) return { errors: ['ไม่มีบล็อก report-data (กราฟและเครื่องคิดเลขจะไม่ทำงาน)'], warnings };
  const D = JSON.parse(dm[1]), C = D.chart, vals = C.data.map((d) => d[1]);
  if (vals.length) {
    const last = vals[vals.length - 1];
    if (px != null && Math.abs(px - last) / px > 0.03) warnings.push(`จุดสุดท้ายของกราฟ ${last} ≠ ราคา header ${px} (>3%)`);
    if (C.min > Math.min(...vals)) warnings.push(`กราฟ min=${C.min} สูงกว่าค่าต่ำสุดของข้อมูล ${Math.min(...vals)} (เส้นจะหลุดกรอบ)`);
    if (C.max < Math.max(...vals)) warnings.push(`กราฟ max=${C.max} ต่ำกว่าค่าสูงสุดของข้อมูล ${Math.max(...vals)} (เส้นจะหลุดกรอบ)`);
  }
  const gmin = D.gauge.min, gmax = D.gauge.max, fv = D.fv, cur = D.values && D.values.px, fair = fv;
  for (const [lab, v] of [['ราคา', cur != null ? cur : px], ['Fair Value', fair != null ? fair : fv]]) {
    if (v != null && gmin != null && gmax != null && (v <= gmin || v >= gmax)) warnings.push(`marker ${lab} ${v} อยู่นอกช่วง gauge ${gmin}–${gmax} (ถูก clamp ติดขอบ)`);
  }
  return { errors, warnings };
}

// ---- metric บนการ์ดหน้า index = stock-meta ของ report (build ส่งตัวเลขขึ้นการ์ดถูกต้อง, end-to-end) ----
const SM_CARD_MAP = [['mos', 'mos'], ['pe', 'pe'], ['yield', 'dividendYield'], ['roe', 'roe']]; // [data-attr บนการ์ด, key ใน stock-meta]
function checkMetricsCards(indexHtml, distDir, distSyms) {
  const errors = [], warnings = [];
  for (const s of distSyms) {
    const sm = RM.readStockMetaState(fs.readFileSync(path.join(distDir, s + '.html'), 'utf8'));
    if (!sm.present) { errors.push(`${s}: dist ไม่มีบล็อก stock-meta`); continue; }
    if (!sm.ok) { errors.push(`${s}: stock-meta ใน dist parse ไม่ได้: ${sm.err}`); continue; }
    const data = sm.data;
    const tagM = indexHtml.match(new RegExp(`<a class="card"[^>]*href="/${s}"[^>]*>`));
    if (!tagM) { errors.push(`${s}: ไม่พบการ์ดในหน้า index`); continue; }
    const tag = tagM[0];
    for (const [attr, jkey] of SM_CARD_MAP) {
      const exp = data[jkey], cardVal = grab(new RegExp(`data-${attr}="([^"]*)"`), tag);
      if (typeof exp === 'number' && isFinite(exp)) {
        if (cardVal == null) errors.push(`${s}: การ์ดขาด data-${attr} (stock-meta มี ${jkey}=${exp})`);
        else if (Math.abs(firstNum(cardVal) - exp) > 1e-9) errors.push(`${s}: การ์ด data-${attr}="${cardVal}" ≠ stock-meta ${jkey}=${exp}`);
      } else if (cardVal != null) {
        errors.push(`${s}: การ์ดมี data-${attr}="${cardVal}" แต่ stock-meta ${jkey} ไม่ใช่ตัวเลข (${JSON.stringify(exp)})`);
      }
    }
    // data-market (TH/US) บนการ์ด = ตลาดที่ derive จาก currency (THB→TH, รหัสอื่น→US) — กรองไทย/สหรัฐหน้า index
    if (typeof data.currency === 'string') {
      const expMkt = data.currency === 'THB' ? 'TH' : (/^[A-Z]{3}$/.test(data.currency) ? 'US' : null);
      const cardMkt = grab(/data-market="([^"]*)"/, tag);
      if (expMkt && cardMkt !== expMkt) errors.push(`${s}: การ์ด data-market="${cardMkt}" ≠ ตลาดจาก currency ${data.currency} (ควรเป็น "${expMkt}")`);
      else if (!expMkt && cardMkt != null) errors.push(`${s}: การ์ดมี data-market="${cardMkt}" แต่ currency ${data.currency} ไม่ map เป็นตลาด`);
    }
  }
  return { errors, warnings };
}

// ---- TA chart bundle + inject (build.js §2.5/§injectTA) ----
//   1) dist/assets/ ต้องมี bundle ta-*.js อยู่ไฟล์เดียว (shared, hashed)
//   2) สุ่มรายงานแบบ template (มีบล็อก report-data) 1 ไฟล์ใน dist → ต้องมี __TA_CFG__ + <script src> ชี้ไฟล์ bundle จริง
//   3) source ใน reports/ ต้องไม่มี __TA_CFG__ เลย (กัน inject รั่วเข้า source — ต้องอยู่แค่ dist)
function checkTaBundle(distDir, reportsDir, srcSyms) {
  const errors = [], warnings = [];

  const assetsDir = path.join(distDir, 'assets');
  let taFiles = [];
  if (!fs.existsSync(assetsDir)) {
    errors.push('dist/assets/ ไม่มี — build wiring ของ TA bundle หาย');
  } else {
    taFiles = fs.readdirSync(assetsDir).filter((f) => /^ta-[0-9a-f]{8}\.js$/.test(f));
    if (taFiles.length !== 1) errors.push(`dist/assets/ ต้องมีไฟล์ ta-*.js เดียว — พบ ${taFiles.length} ไฟล์ (${taFiles.join(', ') || 'ไม่มี'})`);
  }

  if (taFiles.length === 1) {
    const taFile = taFiles[0];
    // สุ่มรายงาน template 1 ไฟล์ (มีบล็อก report-data = ผ่าน expandReport แล้วยังเหลือ marker script เดิม)
    const templateSym = srcSyms.find((s) => {
      const p = path.join(distDir, s + '.html');
      return fs.existsSync(p) && RM.REPORT_DATA_RE.test(fs.readFileSync(p, 'utf8'));
    });
    if (!templateSym) {
      warnings.push('ไม่พบรายงานแบบ template (report-data) ใน dist เพื่อสุ่มตรวจ __TA_CFG__');
    } else {
      const html = fs.readFileSync(path.join(distDir, templateSym + '.html'), 'utf8');
      const js = siteFile('static/site/report.js'), pd = JSON.parse(grab(/<script type="application\/json" id="page-data">([\s\S]*?)<\/script>/, html) || 'null');
      if (!/window\.__TA_CFG__\s*=/.test(js) || !pd || !pd.t || pd.t.sym !== templateSym) errors.push(`${templateSym}: ไม่มีค่าตั้งต้นของกราฟ TA (#page-data หรือ report.js พัง)`);
      const srcM = js.match(/\bs\.src="\/assets\/(ta-[0-9a-f]{8}\.js)"/);
      if (!srcM) errors.push(`${templateSym}: dist ไม่มีตัวโหลด /assets/ta-*.js ที่ถูกรูปแบบ`);
      else if (srcM[1] !== taFile) errors.push(`${templateSym}: script src ชี้ ${srcM[1]} แต่ bundle จริงคือ ${taFile} (hash ไม่ตรง)`);
    }
  }

  // source รั่ว: reports/ (ต้นฉบับ) ต้อง content-only เสมอ — ห้ามมี __TA_CFG__ (inject เฉพาะ dist เท่านั้น)
  for (const s of srcSyms) {
    const src = path.join(reportsDir, s + '.html');
    if (fs.existsSync(src) && /__TA_CFG__/.test(fs.readFileSync(src, 'utf8')))
      errors.push(`${s}: reports/ (source) มี __TA_CFG__ หลุดเข้ามา — inject ต้องอยู่แค่ dist/`);
  }

  return { errors, warnings };
}

// ---- หน้า tag (dist/tag/<slug>.html) ----
// ★ ต้องอยู่ในโฟลเดอร์ย่อยเท่านั้น — coverage check ข้างบนมองไฟล์ .html ในราก dist
//   ว่าเป็น "รายงาน" ⇒ วางที่รากจะถูกฟ้องว่าเป็นรายงานค้าง
// 3 จุดบนหน้า tag ที่เอา `desc` ของธีมออกเผยแพร่ — [ป้ายชื่อจุด, regex ดึงค่า, ฟังก์ชัน escape ที่ build.js ใช้ตรงนั้น]
// ป้ายชื่อมีชุดเดียวใช้ทั้งข้อความ "หาไม่เจอ" และ "เนื้อหาผิด" กันสองที่เรียกจุดเดียวกันคนละชื่อ
// ★ ตรวจเฉพาะ 3 จุดนี้ ห้ามสแกนทั้งไฟล์ — การ์ดในหน้าฝัง desc ของรายงาน 908 ใบ ที่ผู้เขียนใส่ ★ เองได้
// ตามใจ (ใช้เป็นสัญลักษณ์เน้นทั่วไปในรีโปนี้) จะกลายเป็น false positive ทันที
const escH = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (t) => escH(t).replace(/"/g, '&quot;');
const DESC_SPOTS = [
  ['ย่อหน้านำ <p class="lead">', /<p class="lead">([\s\S]*?)<\/p>/, escH],
  ['<meta name="description">', /<meta name="description" content="([^"]*)"/, escA],
  ['<meta property="og:description">', /<meta property="og:description" content="([^"]*)"/, escA],
];
// ★ ดึงค่าแล้วต้องยืนยันว่า "หาเจอจริง" ก่อนเทียบเสมอ — ถ้า markup เปลี่ยนจน regex ไม่แมตช์ แล้วปล่อยเป็น
// สตริงว่าง เช็คจะกลายเป็น no-op เงียบ ๆ (ผ่านตลอดโดยไม่ได้ตรวจอะไร) ซึ่งเป็นโหมดพังเดียวกับที่
// self-test.js เตือนไว้เรื่อง fixture mutation กลายเป็น no-op
function pick(r, slug, html, where, re) {
  const m = html.match(re);
  if (!m) { r.errors.push(`tag/${slug}: หา ${where} ไม่เจอ (markup เปลี่ยน? เช็คคำอธิบายธีมจะกลายเป็น no-op)`); return null; }
  return m[1];
}

function checkTagPages(DIST) {
  const r = { errors: [], warnings: [] };
  const T = require('../tools/tag-lib.js');
  let vocab, data;
  try { vocab = T.loadVocab(); data = T.loadTags(); }
  catch (e) { r.errors.push(`อ่านไฟล์ tag ไม่ได้: ${e.message}`); return r; }

  const members = T.membersOf(data);
  // ชื่อไฟล์จริงที่ราก dist/ — เทียบด้วย Set ตรง ๆ ไม่ใช้ fs.existsSync (macOS ไม่สนตัวพิมพ์เล็ก-ใหญ่
  // ของชื่อไฟล์ ⇒ existsSync('abc.html') จะเจอไฟล์ 'ABC.html' ด้วย ทำให้ symbol พิมพ์ผิดตัวพิมพ์หลุดผ่าน
  // ในเครื่อง mac ทั้งที่ 404 จริงบน prod — hoist ขึ้นมาก่อน liveCount ให้ใช้ Set เดียวกันทั้งฟังก์ชัน)
  const rootFiles = new Set(fs.readdirSync(DIST).filter((f) => /\.html$/i.test(f)));
  // build.js เรนเดอร์การ์ดกรองด้วย bySymbol (เฉพาะ symbol ที่มีรายงานสร้างจริงใน dist/) —
  // เทียบด้วยชุดกรองเดียวกัน กัน false-positive เวลาลบ reports/<SYM>.html (delisting) แล้ว
  // tags.json ยังเหลือ symbol ค้าง (orphan tag data เป็นปัญหาคนละชั้น รอ corpus-level check ในงานถัดไป)
  const liveCount = (s) => members.get(s).filter((sym) => rootFiles.has(sym + '.html')).length;
  const tagDir = path.join(DIST, 'tag');
  // "ควรมีหน้า" = สมาชิกที่มีรายงานจริง ≥1 ตัวเท่านั้น (ตรงกับ tagPageSlugs ใน build.js) —
  // แท็กที่สมาชิกถูกลบรายงานจนเหลือ 0 ไม่ควรมีหน้าเปล่าเข้ามาเลย ไม่ใช่แค่ "การ์ดตรงจำนวน"
  const want = [...members.keys()].filter((s) => vocab.bySlug.has(s) && liveCount(s) > 0).sort();
  const have = fs.existsSync(tagDir)
    ? fs.readdirSync(tagDir).filter((f) => /\.html$/i.test(f)).map((f) => f.replace(/\.html$/i, '')).sort()
    : [];

  for (const s of want) if (!have.includes(s)) r.errors.push(`ไม่มีหน้า dist/tag/${s}.html (มีสมาชิกที่มีรายงานจริง ${liveCount(s)} ตัว)`);
  for (const s of have) {
    if (!members.has(s)) { r.errors.push(`dist/tag/${s}.html ไม่มีสมาชิกเลย (หน้าเปล่าไม่ควรเข้า sitemap)`); continue; }
    const live = liveCount(s);
    // สมาชิกถูกลบรายงานจนเหลือ 0 = ห้ามมีหน้านี้เลย (Finding 1) — ต่างจาก "cards !== live" ข้างล่าง
    // ที่ยังไม่ได้เช็คว่ามีการ์ดเลย ⇒ ต้องกันไว้ก่อนแยกต่างหาก ไม่งั้น 0 การ์ด/0 สมาชิกจะเงียบผ่านเป็น "ตรงกัน"
    if (live === 0) { r.errors.push(`dist/tag/${s}.html มีสมาชิกใน tags.json แต่ไม่มีสักตัวที่มีรายงานจริง (หน้าเปล่าไม่ควรมีอยู่)`); continue; }
    const html = fs.readFileSync(path.join(tagDir, s + '.html'), 'utf8');
    const cards = (html.match(/class="card"/g) || []).length;
    if (cards !== live) r.errors.push(`tag/${s}: การ์ด ${cards} ใบ แต่มีสมาชิกที่มีรายงานจริง ${live} ตัว`);
    if ((html.match(/<h1[^>]*>/gi) || []).length !== 1) r.errors.push(`tag/${s}: ต้องมี <h1> เดียว`);
    if (!/<title>[^<]+<\/title>/i.test(html)) r.errors.push(`tag/${s}: ไม่มี <title>`);
    // คำอธิบายธีมต้องขึ้นครบและสะอาดทั้ง 3 จุดที่เผยแพร่ (ดู DESC_SPOTS)
    const vdesc = String((vocab.bySlug.get(s) || {}).desc || '');
    for (const [where, re, escFn] of DESC_SPOTS) {
      const text = pick(r, s, html, where, re);
      if (text === null) continue;
      // เทียบกับ desc ในคลังตรง ๆ — ครอบทั้ง "ว่าง", "ถูกตัดหาย" และ "มีบันทึกภายในปนมา" ด้วยเงื่อนไขเดียว
      // (เดิมตรวจแค่ว่ามี ★ ไหม ⇒ desc ที่กลายเป็นสตริงว่างจะผ่านฉลุย เพราะไม่มี ★ เหลืออยู่แล้ว)
      if (!vdesc.trim()) r.errors.push(`tag/${s}: desc ในคลังว่าง — validateVocab ควรฟ้องก่อนถึงตรงนี้`);
      else if (!text.includes(escFn(vdesc))) r.errors.push(`tag/${s}: ${where} ไม่ตรงกับ desc ในคลัง (ว่าง/ถูกตัด/ถูกแทน?) — ได้ ${JSON.stringify(text.slice(0, 80))}`);
      if (text.includes('★')) r.errors.push(`tag/${s}: ${where} มีบันทึกภายใน (★) หลุดออกหน้าเว็บ — ต้องอยู่ในฟิลด์ note`);
    }
  }

  // ---- หมวด: ทุกรายงานอยู่ในหน้าหมวดของตัวเองพอดีหน้าเดียว + ชิปหมวดบนรายงานชี้หน้าเดียวกัน ----
  if (T.hasCategories(vocab)) {
    const dir = path.join(DIST, 'group'), pages = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.html$/i.test(f)) : [];
    const inGroup = new Map();
    for (const f of pages) {
      const html = fs.readFileSync(path.join(dir, f), 'utf8');
      const lists = [...html.matchAll(/<div class="rwrap slist">([\s\S]*?)<\/div>/g)].map((m) => m[1]).join('');
      for (const m of lists.matchAll(/href="\/([^"\/?#]+)"/g)) { const s = decodeURIComponent(m[1]); if (!inGroup.has(s)) inGroup.set(s, []); inGroup.get(s).push(sym(f)); }
    }
    for (const f of [...rootFiles].filter((x) => !NOT_REPORT.has(x))) {
      const s = sym(f); if (s.toLowerCase() === 'index') continue;
      const c = T.categoryOf(data.tags[s], vocab), got = inGroup.get(s) || [];
      if (!c) { r.errors.push(`${s}: ไม่มีหมวด (ธีมแรกต้องเป็นธีมธุรกิจ)`); continue; }
      if (got.length !== 1 || got[0] !== c.slug) r.errors.push(`${s}: ต้องอยู่หน้า group/${c.slug} หน้าเดียว (พบ ${got.join(', ') || 'ไม่มี'})`);
      if (!fs.readFileSync(path.join(DIST, f), 'utf8').includes(`<a class="tag" href="/group/${c.slug}">`)) r.errors.push(`${s}: ไม่มีชิปหมวด /group/${c.slug} บนรายงาน`);
    }
  }
  // ---- ธีมที่เลิกใช้: ส่งต่อครบ ปลายทางมีจริง และไม่ทับหน้าที่ยังอยู่ ----
  {
    const rf = path.join(DIST, '_redirects');
    const rules = new Map((fs.existsSync(rf) ? fs.readFileSync(rf, 'utf8') : '').split('\n').map((l) => l.trim().split(/\s+/)).filter((p) => /^\/tag\/./.test(p[0])).map((p) => [p[0].slice(5), p]));
    for (const old of Object.keys(vocab.retired || {})) {
      const p = rules.get(old);
      if (!p || p[1] !== '/tag/' + vocab.retired[old] || p[2] !== '301') r.errors.push(`_redirects: ธีมเก่า ${old} ต้องส่งต่อไป /tag/${vocab.retired[old]} แบบ 301`);
    }
    for (const parent of ['all', 'tag', 'group', 'knowledge', 'info', 'rank']) {
      const to = ((fs.existsSync(rf) ? fs.readFileSync(rf, 'utf8') : '').match(new RegExp(`^/${parent} (/\\S+) 301$`, 'm')) || [])[1];
      if (!to || !fs.existsSync(path.join(DIST, to + '.html'))) r.errors.push(`_redirects: /${parent} ต้องส่งต่อไปหน้าที่มีจริง`);
    }
    for (const [old, p] of rules) {
      if (have.includes(old)) r.errors.push(`_redirects: /tag/${old} ยังมีหน้าจริงอยู่`);
      if (!have.includes(String(p[1]).slice(5))) r.errors.push(`_redirects: /tag/${old} ชี้ ${p[1]} ที่ไม่มีหน้า`);
    }
  }

  // ลิงก์ที่เกี่ยวกับหน้า tag ต้องไม่ตาย — สแกนทุกไฟล์ .html ใน dist **รวม dist/tag/ เอง**
  // (ของเดิมสแกนแค่ dist/*.html ระดับราก = index.html + 908 รายงาน เพราะ Step 5 วางลิงก์ /tag/<slug>
  //  ไว้บนหน้าแรกด้วย — แต่ไม่เคยเปิดไฟล์ dist/tag/*.html มาอ่านเลย ⇒ ลิงก์ที่อยู่ *ภายใน* หน้า tag เอง
  //  (related nav ท้ายหน้า, breadcrumb, การ์ดแต่ละใบที่ชี้กลับไปหารายงาน) ไม่เคยถูกตรวจ)
  // ตรวจ 2 รูปแบบ: (1) href="/tag/<slug>" ต้องมีหน้า dist/tag/<slug>.html จริง
  //                (2) href="/<SYM>" (การ์ด · หุ้นที่เกี่ยวข้อง · หน้ารายชื่อ — URL เดียวกับ canonical/sitemap)
  //                    ต้องมีไฟล์รายงานจริงที่ราก dist/ — เทียบด้วย Set ชื่อไฟล์ตรง ๆ ไม่ใช้ fs.existsSync
  //                    (macOS ไม่สนตัวพิมพ์เล็ก-ใหญ่ของชื่อไฟล์ ⇒ ลิงก์ผิดตัวพิมพ์จะหลุดผ่านในเครื่อง แต่ 404 จริงบน prod)
  //                    — rootFiles ประกาศไว้ต้นฟังก์ชันแล้ว (liveCount ใช้ตัวเดียวกัน) ไม่ต้องสร้างซ้ำ
  for (const file of listDistHtmlFiles(DIST)) {
    const html = fs.readFileSync(file.abs, 'utf8');
    for (const m of html.matchAll(/href="\/tag\/([a-z0-9-]+)"/g)) {
      if (!have.includes(m[1])) r.errors.push(`${file.rel}: ลิงก์ /tag/${m[1]} ไม่มีหน้าปลายทาง`);
    }
    for (const m of html.matchAll(/<a\b[^>]*href="\/([A-Za-z0-9][\w.%-]*)"/g)) {
      if (!rootFiles.has(decodeURIComponent(m[1]) + '.html')) r.errors.push(`${file.rel}: ลิงก์ /${m[1]} ไม่มีรายงานปลายทางที่ราก dist/`);
    }
  }

  // ---- SEO: canonical ชี้ URL ตัวเองถูกต้อง + og:title มี + ทุกหน้าอยู่ใน sitemap.xml (ไม่ซ้ำ) ----
  // (spec §11.5 ข้อ 42–45 — Task 6 ใส่ canonical/og/sitemap ไว้ใน build.js แล้ว เทสนี้แค่ยืนยันไม่ให้หลุดย้อนหลัง)
  const sitemap = fs.existsSync(path.join(DIST, 'sitemap.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8') : '';
  const inMap = new Set([...sitemap.matchAll(/<loc>[^<]*\/tag\/([a-z0-9-]+)<\/loc>/g)].map((m) => m[1]));
  for (const s of have) {
    const html = fs.readFileSync(path.join(tagDir, s + '.html'), 'utf8');
    if (!new RegExp(`<link rel="canonical" href="https://[^"]+/tag/${s}">`).test(html)) r.errors.push(`tag/${s}: canonical ไม่ถูกต้อง`);
    if (!/property="og:title"/.test(html)) r.errors.push(`tag/${s}: ไม่มี og:title`);
  }
  const dupMap = [...sitemap.matchAll(/<loc>[^<]*\/tag\/([a-z0-9-]+)<\/loc>/g)].map((m) => m[1]);
  if (dupMap.length !== new Set(dupMap).size) r.errors.push('sitemap.xml: URL หน้า tag ซ้ำ');

  // ★ ไฟล์ tag ต้องไม่หลุดมาที่รากของ dist — coverage check (main ข้อ 1) มองไฟล์ .html ระดับราก dist ทุกใบ
  // ว่าเป็น "รายงาน" เทียบกับ reports/*.html ⇒ ถ้าวันหนึ่งหน้า tag ถูกเขียนผิดที่ไปอยู่ราก dist/ แทน dist/tag/
  // coverage check จะฟ้อง "อยู่ใน dist/ แต่ไม่มีต้นฉบับใน reports/ (ไฟล์ค้าง)" ซึ่งอ่านไม่ออกว่าต้นเหตุคือหน้า tag
  // หลุด — เทียบจำนวนตรงนี้ให้ชี้ต้นเหตุตรงจุดแทน
  const rootHtml = fs.readdirSync(DIST).filter((f) => /\.html$/i.test(f) && !NOT_REPORT.has(f)).length;
  // v3: reports/<SYM>.json ก็เป็น source เดียวกับ .html (build.js compute แล้ว render ออกมาเป็น dist/<SYM>.html
  // เหมือนกัน) — นับรวม .json ด้วย ไม่งั้นใบ v3 ทำให้ rootHtml > srcCount เพี้ยนไปฟ้องผิดจุด
  const srcCount = fs.readdirSync(path.join(ROOT, 'reports')).filter((f) => /\.(html|json)$/i.test(f)).length;
  if (rootHtml !== srcCount) r.errors.push(`ไฟล์ .html ในราก dist มี ${rootHtml} ไม่เท่ากับรายงาน ${srcCount} — มีไฟล์หลุดมาที่ราก?`);

  return r;
}

// ---- ลิงก์ภายในให้ Google เดินถึงทุกรายงาน (29 ธ.ค. 2569) ----
//   1) ห้ามลิงก์ไป .html — Cloudflare ส่งต่อแบบ 307 ไป URL ไม่มีนามสกุล (คนละตัวกับ canonical/sitemap)
//   2) ทุกรายงานอยู่ในหน้ารายชื่อ /all/<ตลาด> + มีแถบหุ้นที่เกี่ยวข้อง + มีลิงก์เข้าจากรายงานอื่น ≥1
//   3) หน้าแรกต้องไม่ใกล้เพดาน 2 MB ที่ Googlebot อ่านต่อหน้า
const HOME_WARN_BYTES = 1700000, HOME_MAX_BYTES = 2000000;
function checkInternalLinks(DIST, syms) {
  const r = { errors: [], warnings: [] };
  const listed = new Set(), inbound = new Map(syms.map((s) => [s, 0]));
  const sitemap = fs.existsSync(path.join(DIST, 'sitemap.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8') : '';
  for (const file of listDistHtmlFiles(DIST)) {
    // ตัด <template>/<script> ออกก่อน — ลิงก์ในนั้นไม่นับว่ามองเห็นโดยไม่รัน JS
    const raw = fs.readFileSync(file.abs, 'utf8');
    if (/<a\b[^>]*href="(?!https?:)[^"]*\.html(?:[?#][^"]*)?"/i.test(raw)) r.errors.push(`${file.rel}: มีลิงก์ภายในลงท้าย .html (ต้องเป็น /<SYM>)`);
    const html = raw.replace(/<(template|script)\b[\s\S]*?<\/\1>/gi, '');
    const isAll = file.rel.startsWith('all/'), self = sym(file.rel);
    const links = [...html.matchAll(/<a\b[^>]*href="\/([^"\/?#]+)"/g)].map((m) => decodeURIComponent(m[1]));
    if (isAll) {
      links.forEach((s) => listed.add(s));
      if (!sitemap.includes(`<loc>https://gaohoon.com/all/${self.slice(4)}</loc>`)) r.errors.push(`${file.rel}: ไม่อยู่ใน sitemap.xml`);
    } else if (inbound.has(self)) {
      const out = new Set(links.filter((s) => s !== self && inbound.has(s)));
      if (syms.length > 1 && !out.size) r.errors.push(`${self}: ไม่มีลิงก์ไปหุ้นที่เกี่ยวข้อง`);
      out.forEach((s) => inbound.set(s, inbound.get(s) + 1));
    }
  }
  for (const s of syms) {
    if (!listed.has(s)) r.errors.push(`${s}: ไม่อยู่ในหน้ารายชื่อ dist/all/`);
    if (syms.length > 1 && !inbound.get(s)) r.errors.push(`${s}: ไม่มีรายงานอื่นลิงก์มาหา`);
  }
  const size = fs.statSync(path.join(DIST, 'index.html')).size;
  if (size > HOME_MAX_BYTES) r.errors.push(`index.html ${size} bytes เกิน ${HOME_MAX_BYTES} — Googlebot อ่านแค่ 2 MB แรก`);
  else if (size > HOME_WARN_BYTES) r.warnings.push(`index.html ${size} bytes ใกล้เพดาน 2 MB ที่ Googlebot อ่าน — ลดข้อมูลต่อการ์ด`);
  return r;
}

// ---- กันกฎ CSS ของหน้า tag รั่วไปโดนหน้าแรก ----
// หน้าแรกกับหน้า tag ใช้สไตล์ชีตก้อนเดียวกัน (INDEX_STYLE) — คลาสส่วนใหญ่ที่ใช้ร่วมกัน (card/badge/grid/ctop/...)
// ตั้งใจแชร์กฎเดียวกันจริง ๆ เพราะเป็นการ์ด HTML ก้อนเดียวกัน (generate ครั้งเดียวใน build.js แล้วเอาไปแปะซ้ำ
// ทั้งสองหน้า) ไม่ใช่บั๊ก — สิ่งที่เคยพังจริงคือ `lead`: หน้า tag เพิ่ม `<p class="lead">` (ย่อหน้านำใต้ h1)
// ซึ่งเป็น "รูปแบบการใช้งานใหม่" ที่หน้าแรกไม่เคยมี (หน้าแรกมีแค่ `<div class="hl hl-* lead">` = ป้ายจุดเด่น
// ในการ์ด "มงกุฎสูงสุดในกลุ่ม") กฎ `.lead{}` แบบไม่ scope เลยรั่วไปทาสีตัวหนังสือเกือบขาวลงชิปพื้นพาสเทลเล็ก ๆ
// (ผิด WCAG AA) + เปลี่ยนขนาด/น้ำหนักฟอนต์/margin/max-width — เคยเกิดขึ้นจริงและ markup diff จับไม่ได้
// (HTML หน้าแรกไม่เปลี่ยน เปลี่ยนแค่การเรนเดอร์)
//
// เดิมกันด้วยรายชื่อคลาสจดมือ (`['lead']`) แต่ไม่มีอะไรบังคับให้จดเพิ่ม — หน้า tag มีคลาสใหม่อีก 3 ตัว
// (`crumb`/`related`/`js-only`) ที่ประกาศเป็น bare selector ในสไตล์ชีตเดียวกัน ปลอดภัยแค่เพราะหน้าแรก
// บังเอิญไม่ใช้ชื่อชนกัน ⇒ วันที่หน้าแรกมี element ชื่อ crumb/related ขึ้นมา บั๊กแบบ `lead` จะเกิดซ้ำทันที
// โดย regression check ตัวนี้ไม่รู้ตัว ⇒ เปลี่ยนมา **derive อัตโนมัติ** จาก "รูปแบบการใช้งาน" (tag+เซ็ตคลาส)
// ของ element แต่ละตัวที่ถือคลาสนั้นแทน: ถ้าหน้า tag มีรูปแบบการใช้งานที่หน้าแรกไม่เคยมี = คลาสนี้เข้าข่าย
// ชนกันแบบ `lead` จริง (การ์ดที่มาจากฟังก์ชัน generate เดียวกันจะมีรูปแบบตรงกันเป๊ะทั้งสองฝั่งเสมอ ⇒ ไม่ติด)
function elementSignatures(html) {
  const map = new Map(); // ชื่อคลาส → Set ของลายเซ็นการใช้งาน "tagName|class1,class2,..." (เรียงคลาสแล้ว)
  for (const m of html.matchAll(/<(\w+)\b[^>]*\bclass="([^"]*)"[^>]*>/g)) {
    const tagName = m[1].toLowerCase();
    const classes = m[2].trim().split(/\s+/).filter(Boolean);
    if (!classes.length) continue;
    const sig = tagName + '|' + classes.slice().sort().join(',');
    for (const c of classes) {
      if (!map.has(c)) map.set(c, new Set());
      map.get(c).add(sig);
    }
  }
  return map;
}
// คลาสที่เคยพังจริงมาแล้ว (regression pin, ไม่ใช่รายการที่ต้องคอยเพิ่มมือ) — ต้องถูกตรวจต่อไปเสมอไม่มีเงื่อนไข
// ต่อให้วันหนึ่ง derive ด้วยรูปแบบการใช้งานข้างบนหาไม่เจอ (เช่น หน้า tag ปรับ markup จนรูปแบบไปตรงกับหน้าแรก
// พอดี) ก็ยังต้องกัน `.lead` แบบไม่ scope อยู่ดี เพราะแค่หน้าแรกใช้ `.lead` เป็นตัวปรับสีบนชิปอยู่แล้วก็เสี่ยงพอ
// ★ `tchip` เพิ่มเข้ามาเพราะหลังถอดแถวแท็กยอดนิยม หน้าแรกไม่มี class="tchip" ใน markup จริงอีกเลย —
// เหลือแต่สตริงใน <script> ที่ JS เอาไปใส่ innerHTML ตอน runtime (ชิปตัวกรอง/ชิปเสนอแท็ก) ⇒ ทั้ง
// elementSignatures และ countUsage กำลังอ่าน string literal ใน JS ราวกับเป็น HTML · วันที่โค้ดนั้นเปลี่ยน
// ไปสร้าง element ด้วย createElement/textContent แทน homeUsed จะกลายเป็น 0 แล้วเช็คจะ `continue` ข้าม
// `.tchip` เงียบ ๆ ทั้งที่หน้าแรกยังเรนเดอร์มันจริง ⇒ pin ไว้ + ให้คลาสที่ pin ข้ามเงื่อนไข homeUsed
const SHARED_CLASS_PIN = ['lead', 'tchip'];
// การ์ดหน้าแรก = 12 ใบใน index.html + ที่เหลือเป็นข้อมูลใน data/cards.json กับ data/card-text.json ที่เบราว์เซอร์สร้างด้วย homeCard ตัวเดียวกันนี้
function moreCardsOf(DIST) { const f = path.join(DIST, 'data', 'cards.json'); if (!fs.existsSync(f)) return '';
  const text = JSON.parse(fs.readFileSync(path.join(DIST, 'data', 'card-text.json'), 'utf8'));
  return JSON.parse(fs.readFileSync(f, 'utf8')).c.map((a) => { const o = HC.cardOf(a); if (typeof text[o.s] !== 'string') throw new Error('data/card-text.json: ไม่มีคำโปรยของ ' + o.s); o.d = text[o.s]; return HC.homeCard(o); }).join(''); }
function checkSharedCssScope(DIST) {
  const r = { errors: [], warnings: [] };
  const idx = path.join(DIST, 'index.html');
  if (!fs.existsSync(idx)) return r;
  const homeHtml = SA.open(fs.readFileSync(idx, 'utf8'), siteFile) + moreCardsOf(DIST);
  const tagDir = path.join(DIST, 'tag');
  const tagHtmls = fs.existsSync(tagDir)
    ? fs.readdirSync(tagDir).filter((f) => /\.html$/i.test(f)).map((f) => SA.open(fs.readFileSync(path.join(tagDir, f), 'utf8'), siteFile))
    : [];

  const homeSig = elementSignatures(homeHtml);
  const tagSig = new Map();
  for (const html of tagHtmls) {
    for (const [cls, sigs] of elementSignatures(html)) {
      if (!tagSig.has(cls)) tagSig.set(cls, new Set());
      for (const s of sigs) tagSig.get(cls).add(s);
    }
  }

  // คลาสเสี่ยง = คลาสที่ใช้ร่วมกันทั้งสองฝั่ง แล้วหน้า tag มีลายเซ็น (tag+เซ็ตคลาส) ที่หน้าแรกไม่เคยมี
  const risky = new Set(SHARED_CLASS_PIN);
  for (const [cls, sigs] of tagSig) {
    if (!homeSig.has(cls)) continue; // ไม่ได้ใช้ร่วมกัน ไม่เข้าข่ายชนกัน
    const homeSigs = homeSig.get(cls);
    if ([...sigs].some((s) => !homeSigs.has(s))) risky.add(cls);
  }

  const css = [...homeHtml.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const countUsage = (html, cls) => (html.match(new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"`, 'g')) || []).length;
  for (const cls of [...risky].sort()) {
    // selector `.cls` ที่ตัวนำหน้าไม่ใช่ตัวสะกดคลาส/ไอดี/`>`/`+` = ไม่ถูก scope — เดิม regex ดักได้แค่
    // `.cls,`/`.cls{` เท่านั้น พลาด `.cls:hover{}`/`.cls.other{}`/`.cls>x{}`/`.cls x{}` (ก็ยังนับเป็น "ไม่ scope"
    // เหมือนกันเพราะไม่มี ancestor นำหน้า) ⇒ เช็คแค่ว่า .cls เป็นตัวแรกของ selector พอ ไม่สนใจว่าต่อท้ายด้วยอะไร
    // (กัน false-positive กับชื่อคลาสที่ยาวกว่า เช่น .leader ด้วย negative lookahead ท้าย)
    const unscopedRe = new RegExp(`(^|[,{}\\n])\\s*\\.${escRe(cls)}(?![\\w-])`, 'g');
    const unscoped = [...css.matchAll(unscopedRe)].length;
    if (!unscoped) continue;
    const homeUsed = countUsage(homeHtml, cls);
    // คลาสที่ pin ไว้ต้องฟ้องเสมอ ไม่ว่าจะนับเจอในหน้าแรกหรือไม่ — countUsage เห็นแค่ markup ในไฟล์
    // มองไม่เห็น element ที่ JS สร้างตอน runtime ⇒ "นับได้ 0" ไม่ได้แปลว่า "หน้าแรกไม่ได้ใช้"
    if (!homeUsed && !SHARED_CLASS_PIN.includes(cls)) continue; // หน้าแรกไม่ได้ใช้คลาสนี้เลย ไม่มีอะไรให้รั่วไปโดน
    const tagUsed = tagHtmls.reduce((n, h) => n + countUsage(h, cls), 0);
    r.errors.push(`CSS: กฎ .${cls} ไม่ถูก scope (${unscoped} จุด) — หน้าแรกใช้คลาสนี้ ${homeUsed} element, หน้า tag ใช้ ${tagUsed} element (คนละรูปแบบ/บริบทกัน) — กฎจะรั่วข้ามหน้า ให้ scope ใต้ ancestor (เช่น .hd หรือคลาสห่อของฝั่งที่เพิ่มมาใหม่)`);
  }
  return r;
}

// ---- ข้อมูลที่ Google อ่าน (29 ธ.ค. 2569): title/description/canonical ไม่ซ้ำ · JSON-LD ใช้ได้ · sitemap ตรงกับ noindex · ลิงก์ไม่ตาย ----
function checkSeo(DIST) {
  const r = { errors: [], warnings: [] };
  const O = 'https://gaohoon.com', files = listDistHtmlFiles(DIST);
  const urlOf = (rel) => (rel === 'index.html' ? '/' : '/' + sym(rel).split('/').map(encodeURIComponent).join('/'));
  const pages = new Set(files.map((f) => urlOf(f.rel)));
  const sm = path.join(DIST, 'sitemap.xml');
  const locs = fs.existsSync(sm) ? [...fs.readFileSync(sm, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : [];
  const inMap = new Set(locs);
  if (inMap.size !== locs.length) r.errors.push('sitemap.xml: มี URL ซ้ำ');
  for (const u of inMap) if (!u.startsWith(O + '/') || !pages.has(u.slice(O.length))) r.errors.push(`sitemap.xml: ${u} ไม่มีหน้าจริง`);
  for (const f of ['favicon.ico', 'static/icon.svg', 'static/icon-192.png', 'static/icon-512.png', 'static/apple-touch-icon.png']) if (!fs.existsSync(path.join(DIST, f))) r.errors.push(`ไม่มีไอคอน dist/${f}`);
  const seen = { title: new Map(), description: new Map() };
  for (const file of files) {
    const html = fs.readFileSync(file.abs, 'utf8'), url = urlOf(file.rel), err = (m) => r.errors.push(`${file.rel}: ${m}`);
    const got = { title: grab(/<title>([^<]*)<\/title>/i, html), description: grab(/<meta name="description" content="([^"]*)"/, html) };
    for (const k of Object.keys(got)) {
      if (!got[k] || !got[k].trim()) { err(`ไม่มี ${k}`); continue; }
      if (seen[k].has(got[k])) err(`${k} ซ้ำกับ ${seen[k].get(got[k])}`);
      seen[k].set(got[k], file.rel);
    }
    if (/Dashboard/.test(got.title || '')) err('title ยังเป็นแบบเดิม (Dashboard)');
    if (/undefined|NaN|\{\{/.test(`${got.title}${got.description}`)) err('title/description มีค่าที่แทนไม่สำเร็จ');
    const canon = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
    if (canon.length !== 1 || canon[0] !== O + url) err(`canonical ต้องเป็น ${O + url} อันเดียว`);
    if (!html.includes('rel="icon"')) err('ไม่มี <link rel="icon">');
    const noindex = /<meta name="robots" content="noindex/.test(html);
    if (noindex === inMap.has(O + url)) err(noindex ? 'เป็น noindex แต่อยู่ใน sitemap.xml' : 'ไม่อยู่ใน sitemap.xml');
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (ld.length !== 1) err(`ต้องมี JSON-LD 1 ก้อน (พบ ${ld.length})`);
    for (const m of ld) {
      try {
        const g = JSON.parse(m[1])['@graph'];
        const bc = g.find((x) => x['@type'] === 'BreadcrumbList');
        if (url !== '/' && (!bc || bc.itemListElement[bc.itemListElement.length - 1].item !== O + url)) err('BreadcrumbList ไม่จบที่หน้าตัวเอง');
        for (const c of bc ? bc.itemListElement : []) if (!pages.has(c.item.slice(O.length))) err(`BreadcrumbList ชี้หน้าที่ไม่มี: ${c.item}`);
      } catch (e) { err(`JSON-LD ใช้ไม่ได้: ${e.message}`); }
    }
    const og = grab(/<meta property="og:image" content="([^"]*)"/, html);
    if (!og || !og.startsWith(O + '/') || !fs.existsSync(path.join(DIST, decodeURIComponent(og.slice(O.length))))) err('og:image ไม่มีไฟล์จริง');
    const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
    for (const m of body.matchAll(/<a\b[^>]*href="(\/[^"?#]*)["?#]/g)) if (!pages.has(m[1])) err(`ลิงก์ ${m[1]} ไม่มีหน้าปลายทาง`);
  }
  return r;
}

function main() {
  if (!fs.existsSync(DIST)) { console.error('❌ ไม่พบ dist/ — รัน `node build.js` ก่อน'); process.exit(1); }

  const out = [];
  let totErr = 0, totWarn = 0;
  const add = (name, r) => { totErr += r.errors.length; totWarn += r.warnings.length; if (r.errors.length || r.warnings.length) out.push({ name, ...r }); };

  // 1) coverage: source ↔ dist ↔ manifest ↔ index
  // v3: หุ้นหนึ่งตัว = หนึ่ง source ไม่ว่าจะเป็น reports/<SYM>.html (v2) หรือ reports/<SYM>.json (v3, build.js
  // compute แล้ว render เป็น dist/<SYM>.html เหมือนกัน) — นับรวมทั้งคู่ ไม่งั้นใบ v3 จะโดนฟ้องเป็น "ไฟล์ค้าง"
  const cov = { errors: [], warnings: [] };
  const reportFiles = fs.readdirSync(REPORTS_DIR).filter((f) => /\.(html|json)$/i.test(f));
  const srcExt = (f) => f.match(/\.(html|json)$/i)[1];
  const srcSym = (f) => f.replace(/\.(html|json)$/i, '');
  const srcSyms = reportFiles.map(srcSym);
  const srcExtOf = new Map(reportFiles.map((f) => [srcSym(f), srcExt(f)]));
  const distSyms = fs.readdirSync(DIST).filter((f) => /\.html$/i.test(f) && !NOT_REPORT.has(f)).map(sym);

  // ชื่อไฟล์ต้องพิมพ์ใหญ่ + ไม่ซ้ำ (case-insensitive)
  const seen = new Map();
  for (const s of srcSyms) {
    if (s !== s.toUpperCase()) cov.errors.push(`ชื่อไฟล์ต้องพิมพ์ใหญ่: reports/${s}.${srcExtOf.get(s)}`);
    const k = s.toUpperCase();
    if (seen.has(k)) cov.errors.push(`symbol ซ้ำ (ไม่สนตัวพิมพ์): ${seen.get(k)} / ${s}`);
    else seen.set(k, s);
  }

  let manSyms = [];
  try {
    const man = JSON.parse(fs.readFileSync(path.join(DIST, 'reports.json'), 'utf8'));
    manSyms = man.map((r) => r.symbol);
    for (const r of man) if (!r.symbol || !r.file || !r.title || !r.url) cov.errors.push(`reports.json: entry ขาดฟิลด์ (${r.symbol || '?'})`);
  } catch (e) { cov.errors.push(`อ่าน/parse dist/reports.json ไม่ได้: ${e.message}`); }
  // symbols.json = รายชื่อที่ Worker ใช้ตรวจชื่อหุ้น — ขาดตัวไหน API ของตัวนั้นตอบ 404
  try {
    const sy = JSON.parse(fs.readFileSync(path.join(DIST, 'symbols.json'), 'utf8')), keys = new Set(Object.keys(sy));
    for (const s of manSyms) if (!keys.has(s.toUpperCase())) cov.errors.push(`${s}: ไม่อยู่ใน symbols.json`);
    if (Object.values(sy).some((m) => m !== 'TH' && m !== 'US')) cov.errors.push('symbols.json: ตลาดต้องเป็น TH หรือ US');
  } catch (e) { cov.errors.push(`อ่าน/parse dist/symbols.json ไม่ได้: ${e.message}`); }

  const indexHtml = fs.existsSync(path.join(DIST, 'index.html')) ? fs.readFileSync(path.join(DIST, 'index.html'), 'utf8') : '';
  const cardsHtml = indexHtml + moreCardsOf(DIST);
  if (/<script\b|\son\w+\s*=|(?:href|src)\s*=\s*["']https?:/i.test(cardsHtml.slice(indexHtml.length))) cov.errors.push('data/cards.json: มีสคริปต์หรือลิงก์นอกเว็บ');
  const A = new Set(srcSyms), B = new Set(distSyms), C = new Set(manSyms);
  for (const s of srcSyms) {
    if (!B.has(s)) cov.errors.push(`${s}: มีใน reports/ แต่ไม่มีใน dist/ (build ไม่ครบ?)`);
    if (!C.has(s)) cov.errors.push(`${s}: ไม่อยู่ใน reports.json`);
    if (indexHtml && !new RegExp(`<a class="card"[^>]*href="/${s}"`).test(cardsHtml)) cov.errors.push(`${s}: ไม่มีการ์ดใน index.html`);
  }
  for (const s of distSyms) if (!A.has(s)) cov.errors.push(`${s}: อยู่ใน dist/ แต่ไม่มีต้นฉบับใน reports/ (ไฟล์ค้าง)`);
  add('site (coverage)', cov);

  // 1.4) TA chart bundle: dist มี bundle เดียว + inject ถูกไฟล์ + ไม่รั่วเข้า source
  add('site (ta chart)', checkTaBundle(DIST, REPORTS_DIR, srcSyms));

  add('site (tag pages)', checkTagPages(DIST));
  if (indexHtml) add('site (internal links)', checkInternalLinks(DIST, distSyms));
  add('site (shared css scope)', checkSharedCssScope(DIST));
  if (indexHtml) add('site (seo)', checkSeo(DIST));
  add('site (token ค้าง)', { errors: checkNoTokens(DIST), warnings: [] });
  add('site (footer)', { errors: checkFooter(DIST).errors, warnings: [] });

  // 1.5) metric บนการ์ด index = stock-meta ของ report (build wiring ถูกต้อง)
  if (indexHtml) add('site (metric cards)', checkMetricsCards(cardsHtml, DIST, distSyms));

  // 2) ต่อไฟล์ใน dist — รวมหน้า tag/ ด้วย (เดิมสแกนแค่ราก dist/ ⇒ หน้า tag ไม่เคยผ่าน security/structure check เลย)
  // หน้า tag ไม่ใช่รายงาน (ไม่มี stock-meta/เครดิตโมเดล AI/กราฟ-gauge) ⇒ ให้ isReport=false เหมือน index.html —
  // รันแค่ checkSecurityStructure ส่วนที่ universal จริง (external resource/script src ที่อนุญาต/script parse+DOM id/สมดุล tag)
  // ข้าม check เฉพาะรายงาน (title/h1 นับ 1, h1 ไม่ว่าง, checkRender ราคา-กราฟ-gauge, checkModelCredit) —
  // เรื่อง h1/title เดี่ยวของหน้า tag ถูกตรวจแยกอยู่แล้วใน checkTagPages ข้างบน
  for (const file of listDistHtmlFiles(DIST).sort((a, b) => a.rel.localeCompare(b.rel))) {
    const html = fs.readFileSync(file.abs, 'utf8');
    const isIndex = file.rel.toLowerCase() === 'index.html';
    const isReport = !NOT_REPORT.has(file.rel) && !file.rel.includes('/');
    const ss = checkSecurityStructure(html, file.rel, isReport);
    for (const p of new Set(html.match(/\/static\/img\/[\w\/-]+\.webp/g) || [])) if (!fs.existsSync(path.join(DIST, p))) ss.errors.push(`ไม่มีไฟล์รูป ${p}`);
    let rr = { errors: [], warnings: [] };
    if (isReport) {
      rr = checkRender(html, file.rel);
      const h1 = stripTags(grab(/<h1[^>]*>([\s\S]*?)<\/h1>/i, html) || '').trim();
      if (!h1) ss.errors.push('h1 (ชื่อบริษัท) ว่างเปล่า');
      const mc = checkModelCredit(html, file.rel);
      ss.errors.push(...mc.errors);
    }
    add(file.rel, { errors: [...ss.errors, ...rr.errors], warnings: [...ss.warnings, ...rr.warnings] });
  }

  // ---- report ----
  console.log(`\n🌐 ตรวจความสมบูรณ์เว็บไซต์ (dist/) — ${srcSyms.length} รายงาน\n`);
  if (!out.length) console.log('✓ ทุกอย่างผ่าน (coverage + render + security + structure)');
  for (const o of out) {
    console.log(`${o.errors.length ? '✗' : '⚠'} ${o.name}`);
    for (const e of o.errors) console.log(`    ✗ ${e}`);
    for (const w of o.warnings) console.log(`    ⚠ ${w}`);
  }
  console.log('\n' + '─'.repeat(50));
  console.log(`สรุป: error ${totErr} • warning ${totWarn}`);
  if (totErr) { console.log('\n❌ เว็บไซต์มีปัญหา — ห้าม publish\n'); process.exit(1); }
  console.log(`\n✅ เว็บไซต์ผ่าน${totWarn ? ` (มี ${totWarn} warning)` : ''}\n`); process.exit(0);
}

if (require.main === module) main();
module.exports = { checkNoTokens, checkSecurityStructure, checkRender, checkModelCredit, checkMetricsCards, checkTaBundle, checkTagPages, checkInternalLinks, checkSeo };
