'use strict';
/**
 * assemble.js — parsed v2 (tools/migrate-v3/parse-v2.js) → v3 doc (ไม่เซ็น) + บันทึกการตัดสิน H/D/F (Plan 4b Task 5 · spec §10.1)
 *  H = ต้องให้คนตัดสิน (ห้าม migrate อัตโนมัติ) · D = ตัวเลขที่หน้าเว็บจะเปลี่ยน (ต้องมีคนเห็น) · F = ข้อเท็จจริงของการแปลง (ไม่เปลี่ยนความหมาย)
 *  ★ inputs = ค่าที่ผู้เขียนพิมพ์ · ห้าม back-solve · fundamentals ตั้งให้เสร็จ "ก่อน" แกะขา แล้ว LG.extract บน object เดียวกับที่เขียนลง doc
 *    (override ของ extract เทียบกับ f ที่ส่งเข้าไป) · guardLegs คิดซ้ำทุกขาบน doc.fundamentals สุดท้าย — ไม่ตรง = declared + F
 *  อ่านอย่างเดียว — ไม่เขียนไฟล์ (Task 7 เป็นคนเขียน)
 */
const S = require('../v3/schema.js');
const C = require('../v3/compute.js');
const K = require('../v3/cards.js');
const P3 = require('../v3/prose.js');
const RV = require('../report-values.js');
const { parseAiModel } = require('../report-meta.js');
const PV = require('./parse-v2.js');
const LG = require('./legs.js');
const MC = require('./cards.js');
const MP = require('./prose.js');
const MS = require('./scenarios.js');
const MT = require('./theme.js');
const FM = require('./formula.js');
const SY = require('./synonyms.js');
const NB = require('./numbers.js');
const DS = require('./display.js');
const R3 = require('../../_template/v3/render.js');
const RSD = require('./residual.js');

const OVERRIDE_WHY = 'ค่าที่ผู้เขียนใช้ในใบ v2';
const TEMPLATE_ASSUMP = 'P/E เป้าหมาย, อัตราเติบโต (g), ผลตอบแทนที่ต้องการ (r) และ ROE ในอนาคต';
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── meta ──
/** ที่มา (px-meta "ที่มา: …") → รายการแหล่ง — ตัดที่ , · • ; และ "/" ที่ความลึกวงเล็บ 0 เท่านั้น (27 ก.ย. 69: URL "https://…/pg/" · "Q3/25" ในวงเล็บไม่ถูกหั่น)
 *  "/" ติดตัวเลขทั้งสองข้าง (Q3/25) หรืออยู่ในท่อนที่เป็น URL = ไม่ตัด · "และ" ไม่ตัด (คำของผู้เขียน) · เกิน 8 แหล่ง (schema) = ท่อนที่เกินต่อท้ายแหล่งที่ 8 (คำไม่หาย) */
function splitSources(t) {
  const s = String(t || ''), out = []; let cur = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    const url = /:\/\/\S*$/.test(cur) || (ch === '/' && (s[i - 1] === '/' || s[i + 1] === '/' || s[i - 1] === ':'));
    const cut = depth === 0 && (/[,·•;]/.test(ch) || (ch === '/' && !url && !(/[0-9]/.test(s[i - 1] || '') && /[0-9]/.test(s[i + 1] || ''))));
    if (cut) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  const xs = out.map((x) => x.trim()).filter(Boolean);
  return xs.length > 8 ? xs.slice(0, 7).concat(xs.slice(7).join(', ')) : xs;
}
function pxMetaOf(pxMeta, cur, F) {
  const lines = String(pxMeta || '').split(/<br\s*\/?>/i).map((l) => txt(l)).filter(Boolean);
  const out = { sources: [], priceNote: null, range52w: null };
  const notes = [];
  let pdSeen = false;
  for (const line of lines) {
    const src = /ที่มา\s*:?\s*([\s\S]*)$/.exec(line);
    // บรรทัดที่มา (token วันที่ราคาอยู่หลัง "ที่มา:" ได้ — LRCX "StockAnalysis Forecast (ราคา ณ {{rd:priceDate}})") · token ในแหล่ง = ค่าที่หัวหน้าพิมพ์สดอยู่แล้ว
    //   (EQT "StockAnalysis.com ({{rd:px}})") → ตัดวงเล็บที่มี token ออก (meta.sources เป็นข้อความล้วน · 27 ก.ย. 69)
    const pdBefore = src ? /\{\{rd:priceDate\}\}/.test(line.slice(0, src.index)) : true;
    if (src && !pdBefore) {
      //   วงเล็บที่มีคำนอกจาก token ("ราคา ณ {{rd:priceDate}}") → meta.priceNote (คำ/วันที่ไม่หาย)
      out.sources = splitSources(src[1].replace(/\s*\(([^()]*\{\{rd:[A-Za-z0-9]+\}\}[^()]*)\)/g, (all, inner) => { if (/[\p{L}]{2,}/u.test(inner.replace(/\{\{[^}]*\}\}/g, ' '))) notes.push(inner.trim()); return ' '; }).replace(/\{\{rd:[A-Za-z0-9]+\}\}/g, ' '));
      const pre = line.slice(0, src.index).trim(); if (pre) notes.push(pre);
      continue;
    }
    const rg = /52/.test(line) && new RegExp('(?:US\\$|\\$|฿)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(?:[–—/-]|ถึง)\\s*(?:US\\$|\\$|฿)?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)').exec(line);
    if (rg) {
      const lo = parseFloat(rg[1].replace(/,/g, '')), hi = parseFloat(rg[2].replace(/,/g, ''));
      if (lo > 0 && hi >= lo) {
        out.range52w = { lo, hi };
        // คำอื่นในบรรทัดกรอบ 52 สัปดาห์ (split/ADR/เป้า…) → priceNote (ไม่ทิ้ง) · คำที่ template พิมพ์เองอยู่แล้วตัดออก
        // ป้ายของ template ("กรอบ/ช่วง 52 สัปดาห์") ตัดเฉพาะเมื่อติด "52" — "ช่วง" ในคำของผู้เขียน ("อยู่ช่วงกลาง–บน" CPF · "ครอบคลุมช่วงก่อน-หลัง" HON) คงไว้ (27 ก.ย. 69)
        const rest = line.replace(rg[0], ' ').replace(/(?:กรอบ|ช่วง)?\s*52\s*(?:สัปดาห์|weeks?|wk)|52-?week|^\s*(?:กรอบ|ช่วง)(?=\s|:)|(?:จุด)?(?:ต่ำสุด|สูงสุด)\s*[–-]\s*(?:ต่ำสุด|สูงสุด)/gi, ' ')
          .replace(/^[\s():,~•·—–-]+|[\s():,~•·—–-]+$/g, '').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
        if (/[A-Za-z\u0E00-\u0E7F]{2,}|\{\{rd:/.test(rest)) { notes.push(rest.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()); F.push(`px-meta range line words → meta.priceNote: "${rest}"`); }
        continue;
      }
    }
    const pd = /\{\{rd:priceDate\}\}/.exec(line);
    // บรรทัดวันที่ราคาบรรทัดที่สอง (SNPS "ราคาปิด ณ {{rd:priceDate}} • เทียบจุดต่ำ …") = คำของผู้เขียนทั้งบรรทัด (token วันที่คงเป็น token สด) — template พิมพ์ "ราคา ณ <วันที่>" ครั้งเดียว
    if (pd && pdSeen) { notes.push(line.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()); F.push(`px-meta second price-date line "${line}" → meta.priceNote`); continue; }
    if (pd) pdSeen = true;
    if (pd) {
      const tail = line.slice(pd.index + pd[0].length).replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
      const head = line.slice(0, pd.index).replace(/^\s*ราคา\s*(?:≈|ณ|~)?\s*/, '').replace(/[\s≈~]*ณ?\s*$/, '').trim();
      if (head) { notes.push(head.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()); F.push(`px-meta words before the price date → meta.priceNote: "${head}"`); }
      if (tail) notes.push(tail);
      continue;
    }
    notes.push(line.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim());
    F.push(`px-meta line "${line}" → meta.priceNote`);
  }
  if (notes.length) out.priceNote = notes.join(' · ');
  return out;
}

/** แท็กแรก "<EXCH>: <SYM> …" (Plan 4c-prep D3 · 14 ใบ) → { exchange, extra } · ส่วนท้าย (ADR) / "/ TSX: CCO" / "• TSXV: PTK" / "→ MZTI" / "/ GOOG" = แท็กถัดไป
 *  ticker ที่พิมพ์ ≠ symbol ของไฟล์ (STEC ↔ STECON) = คง ticker ที่พิมพ์เป็นแท็ก (คำไม่หาย) · ไม่ใช่รูป "<EXCH>: …" = null (H คงเดิม) */
function firstTagOf(tag0, sym) {
  const m = /^([A-Za-z][A-Za-z ]*?):\s*([A-Z0-9.\-]+)\s*(.*)$/.exec(String(tag0 || '').trim());
  if (!m) return null;
  const extra = [];
  if (m[2] !== sym) extra.push(m[2]);
  const rest = m[3].trim();
  if (rest) {
    const adr = /^\((ADR|ADS|GDR)\)$/.exec(rest);
    extra.push(adr ? adr[1] : rest.replace(/^[/•·]\s*/, '').trim());
  }
  return { exchange: m[1].trim(), extra };
}
/** ข้อความใน gdots = ข้อความที่ v2 แสดง → meta.sectorLine (≤100 ไม่งั้น H) · glyph/สีล้วน (●●● ◆ ◆ ◆ ◉ ⬤ ★ …) = ของตกแต่ง → null
 *  เกณฑ์ = มีตัวอักษร/ตัวเลขหลังตัดรหัสสี (กติกาเดียวกับ equiv header ที่ตัดสัญลักษณ์ทิ้ง) — brief ใช้รายการ glyph ปิด (●•·○◦⬤) ซึ่งจะพก "◆ ◆ ◆" (46 ใบ) เป็นข้อความ */
function sectorLineOf(parsed) {
  const t = txt(parsed.gdots || '');
  return t && /[\p{L}\p{N}]/u.test(t.replace(/#[0-9a-f]{3,8}\b/gi, ' ')) ? t : null;
}

function metaOf(parsed, ctx, H, F) {
  const sym = parsed.sym;
  const m = {};
  const company = txt(parsed.h1).replace(new RegExp(`\\s*\\(${esc(sym)}\\)\\s*$`), '').trim();
  m.company = company;
  const tag0 = parsed.tags[0] || '';
  const ft = firstTagOf(tag0, sym);
  if (!ft) H.push(`first header tag not "<EXCH>: ${sym}" ("${tag0}")`);
  m.exchange = ft ? ft.exchange : (tag0.split(':')[0] || '').trim() || '?';
  if (ft && ft.extra.length) F.push(`first tag "${tag0}" → exchange ${ft.exchange} + tags ${JSON.stringify(ft.extra)}`);
  m.sub = MP.htmlToProse(parsed.sub || '');
  const sl = sectorLineOf(parsed);
  if (sl && sl.length <= 100) { m.sectorLine = MP.htmlToProse(sl); F.push(`gdots text → meta.sectorLine "${sl}"`); } else if (sl) H.push(`gdots text ${sl.length} > 100 chars — not carried`);
  const tags = (ft ? ft.extra : []).concat(parsed.tags.slice(1)).map((x) => x.replace(/[{}<>]/g, '').trim()).filter(Boolean);
  if (tags.length > 3) H.push(`header tags ${tags.length} > 3`);
  m.headerTags = tags.slice(0, 3);
  if (parsed.fd && parsed.fd.iso) m.analysisDate = parsed.fd.iso; else H.push('footer unreadable (no "ข้อมูล ณ" date)');
  if (!parseAiModel(parsed.aiModel)) H.push(`ai-model ${JSON.stringify(parsed.aiModel)} missing or not a versioned Claude or GPT label`);
  m.aiModel = parsed.aiModel || '';
  const px = pxMetaOf(parsed.pxMeta, null, F);
  if (px.sources.length < 3) H.push(`sources < 3 (${px.sources.length})`);
  if (px.sources.length > 8) F.push(`sources ${px.sources.length} > 8 — kept the first 8`);
  m.sources = px.sources.slice(0, 8);
  if (px.priceNote) m.priceNote = MP.htmlToProse(px.priceNote);
  const th = MT.theme(sym, parsed.rd && parsed.rd.theme, ctx.seeds);
  H.push(...th.H); F.push(...th.F);
  if (th.themeLegacy) m.themeLegacy = th.themeLegacy;
  if (ctx.headUpdated) m.migratedFrom = { updated: ctx.headUpdated, v2Hash: ctx.v2Hash };
  else F.push('no committed manifest row — meta.migratedFrom omitted (build stamps a new updated)');
  return { meta: m, range52w: px.range52w };
}

function marketOf(parsed, range52w) {
  const v = parsed.rd.values, ch = parsed.rd.chart || {};
  const chart = { data: ch.data };
  if (ch.gridFmt != null) chart.gridFmt = ch.gridFmt;
  if (ch.dataFmt != null) chart.dataFmt = ch.dataFmt;
  const mk = { px: v.px, priceDate: v.priceDate, chgSuffix: v.chgSuffix, chart };
  if (range52w) mk.range52w = range52w;
  return mk;
}

// ── fundamentals ──
const VALUE_FUND = ['eps', 'dps', 'bvps', 'shares', 'revenue'];
function fundOf(parsed, cf) {
  const v = parsed.rd.values, f = {}, src = {};
  for (const k of VALUE_FUND) if (isNum(v[k])) { f[k] = v[k]; src[k] = `values.${k}`; }
  for (const [k, x] of Object.entries(cf.fund)) if (f[k] == null && isNum(x)) { f[k] = x; src[k] = cf.src[k]; }
  if (cf.fy) f.fy = cf.fy;
  if (cf.bank) f.bank = cf.bank;
  return { f, src };
}
// fix round 5 (controller ruling): คำ adj/normalized/ปรับ ที่อยู่หลังคำปฏิเสธในอนุประโยคเดียวกัน ("ไม่ใช้ EPS adj." · "not adjusted" · "excl. adj.") ไม่ตั้งฐาน
//  (ZBH "(TTM diluted) … ไม่ใช้ EPS adj." เคยได้ adj-ttm → v3 พิมพ์ "EPS adj. (TTM)" ผิด) · อนุประโยค = ตั้งแต่ขอบ · ; — – ( ) ขึ้นบรรทัด ตัวสุดท้ายก่อนคำ (ไม่ตัดที่ "." — "adj." มีจุด)
const ADJ_WORD = /adj|normali[sz]ed|ปรับ/gi;
const NEGATION = /ไม่ใช้|ไม่รวม|ไม่ใช่|\bnot\b|\bex-|\bexcl\b|\bexcluding\b/i;
const CLAUSE_EDGE = /[·;—–()\n]/g;
function adjAsserted(text) {
  const t = String(text || '');
  for (const m of t.matchAll(ADJ_WORD)) {
    const pre = t.slice(0, m.index); let from = 0;
    for (const e of pre.matchAll(CLAUSE_EDGE)) from = e.index + 1;
    if (!NEGATION.test(pre.slice(from))) return true;
  }
  return false;
}
const epsBasisOf = (label, region) => (adjAsserted(label) ? 'adj-ttm' : region === 'TH' ? 'ifrs' : 'gaap-ttm');

// ── legs ──
const CONTEXT_RE = LG.CONTEXT_RE;
const MULT_METHODS = ['pe', 'ps', 'evsales', 'evebitda', 'pfcf', 'pffo', 'pbv'];
/** ที่มาของตัวคูณ (Plan 4b Task 6b — ไม่อ้างว่าเป็นมัธยฐานถ้า mdesc ไม่ได้เรียกตัวคูณนั้นว่ามัธยฐาน)
 *  (a) หา token ตัวคูณ ("38x" · "15 เท่า") — ตัวที่เท่า multiple ก่อน ไม่มีก็ตัวแรก
 *  (b) median5y/10y เฉพาะเมื่อ มัธยฐาน|median อยู่ห่าง token ≤40 ตัวอักษร และระหว่างกลางไม่มีคำ premium/discount/สูงกว่า/ต่ำกว่า… หรือตัวคูณอีกตัว
 *      และคำมัธยฐานไม่ได้ตามด้วยตัวคูณตัวอื่น (≤30 ตัวอักษร ก่อนตัวคั่น · — ; , วงเล็บ)
 *      (10y เฉพาะเมื่อช่วงที่ติดคำมัธยฐานเรียก 10 ปี) · "เฉลี่ย"/average ไม่ใช่มัธยฐาน
 *  (c) peer / sector ตามถ้อยคำเดิม · (d) ไม่งั้น 'author' (+F) — ไม่เดาเป็น peer อีกต่อไป */
const MULT_TOKEN = /([0-9]+(?:\.[0-9]+)?)\s*(?:x(?![a-z])|เท่า)/gi;
const MEDIAN_WORD = /มัธยฐาน|median/gi;
const REL_WORD = /premium|discount|พรีเมียม|ส่วนลด|สูงกว่า|ต่ำกว่า|เหนือ|under|above|below/i;
// fix round 1 (review I-2): มัธยฐานที่ถูกปฏิเสธ ("ไม่ใช้มัธยฐาน" · "ยังไม่มีมัธยฐาน") หรือตัวคูณที่ประกาศว่าตั้งเอง/สมมติ ≠ มัธยฐาน
const NEG_BEFORE = /(?:ไม่มี|ไม่ใช้|ยังไม่มี|ไม่ได้ใช้|ไม่ใช่|\bno\b|\bnot\b|without)\s*$/i;
const OWN_WORD = /สมมติ|ตั้งเอง|assum/i;
const PEER_SET = /peer|กลุ่ม|คู่เทียบ|คู่แข่ง|เพื่อน|ธนาคารไทย|(?<![0-9])[2-9]\s*(?:ตัว(?!คูณ|แปร|เลข|ตั้ง)|ราย|แห่ง|บริษัท)/i;
// ticker-slash ("ของ MCK 23.34x / CAH") — ตัวพิมพ์ใหญ่เท่านั้น (ไม่มี /i) และไม่ใช่ชื่อตัวคูณ (fix round 3 · re-review I-7: "ของ EV/Sales" ของ AXON/NTRA คือชื่อตัวคูณ)
const PEER_TICKERS = /ของ\s*(?!(?:EV|FFO|AFFO|FCF|EBITDA|EBIT|BV)\b)[A-Z]{2,5}\b(?:\s*[0-9.]+\s*x)?\s*\/\s*(?!(?:BV|FCF|FFO|AFFO|EBIT|EBITDA)\b)[A-Z]{2,5}\b/;
const isPeerSet = (w) => PEER_SET.test(w) || PEER_TICKERS.test(w);
const PEER_NEG = /ไม่ใช่(?:ของ)?\s*(?:กลุ่ม|peer|คู่แข่ง|คู่เทียบ|เพื่อน)[^\s()·•—]*/gi;
const OWN_MEDIAN = /ของ\s*[A-Z0-9.&-]{1,8}\s*เอง/;
const sameV = (a, b) => b != null && Math.abs(a - b) < 1e-9;
function multipleSourceOf(mdesc, F, i, multiple, out) {
  const t = String(mdesc == null ? '' : mdesc);
  const multRe = () => new RegExp(MULT_TOKEN.source, 'gi');
  // #68 (Plan 4c-prep · BDMS): ตัวคูณในลำดับลูกศร (44.4→33.8→…→21.4x) = ประวัติ ไม่ใช่ตัวคูณของขา — ไม่ใช้เป็นหลักยึดของคำมัธยฐาน
  const inSeries = (x) => /→\s*$/.test(t.slice(Math.max(0, x.at - 3), x.at)) || /^\s*→/.test(t.slice(x.end, x.end + 3));
  const toks = [...t.matchAll(MULT_TOKEN)].map((m) => ({ at: m.index, end: m.index + m[0].length, v: parseFloat(m[1]) })).filter((x) => !inSeries(x));
  // fix round 1 (review I-1): ลองทุก token ที่มีค่าเท่า multiple ("× P/E 32.2x = $187 — 32.2x = มัธยฐาน 5 ปี") · ไม่มีค่าเท่า = token แรก
  const eqToks = toks.filter((x) => sameV(x.v, multiple));
  const cands = eqToks.length ? eqToks : toks.length ? [toks[0]] : [null];
  const meds = [...t.matchAll(MEDIAN_WORD)].map((m) => ({ at: m.index, end: m.index + m[0].length }));
  let why = null;   // เหตุที่คำมัธยฐานถูกปัด (F)
  // ตัวคูณ "อื่น" = ค่าไม่เท่า multiple (ตัวซ้ำของค่าเดียวกันไม่นับ)
  const otherIn = (x) => [...String(x).matchAll(multRe())].some((m) => !sameV(parseFloat(m[1]), multiple) || multiple == null);
  for (const tok of cands) {
    for (const md of meds) {
      const neg = NEG_BEFORE.test(t.slice(Math.max(0, md.at - 12), md.at));
      if (tok) {
        const gap = md.at >= tok.end ? md.at - tok.end : tok.at >= md.end ? tok.at - md.end : 0;
        if (gap > 40) { if (neg) why = why || 'negated median'; continue; }
        const between = md.at >= tok.end ? t.slice(tok.end, md.at) : tok.at >= md.end ? t.slice(md.end, tok.at) : '';
        if (OWN_WORD.test(between)) { why = 'author-set multiple'; continue; }   // ชนะเหตุอื่น (ไม่ไหลไป peer)
        if (neg) { why = why || 'negated median'; continue; }
        if (REL_WORD.test(between) || otherIn(between)) { why = why || 'premium/discount vs median'; continue; }
        // คำมัธยฐานที่ตามด้วยตัวคูณอีกตัว ("29x — มัธยฐาน 5 ปี คือ 31.2x") = มัธยฐานเป็นของตัวเลขนั้น ไม่ใช่ตัวคูณที่ใช้
        const nx = new RegExp(MULT_TOKEN.source, 'i').exec(t.slice(md.end, md.end + 30).split(/[·•—–;,()]/)[0]);
        if (nx && md.end + nx.index !== tok.at && !sameV(parseFloat(nx[1]), multiple)) { why = why || 'premium/discount vs median'; continue; }
      } else if (neg || REL_WORD.test(t) || OWN_WORD.test(t)) { why = why || (neg ? 'negated median' : 'premium/discount vs median'); continue; }
      // Task 6b fix round 2 (re-review I-6): มัธยฐานของกลุ่มเทียบ (peer set ใน ±40 ตัวอักษร) = peer ไม่ใช่มัธยฐานย้อนหลังของตัวเอง
      //  (±40 ก่อน / +50 หลัง) ยกเว้น "ไม่ใช่ของกลุ่ม…" และ "ของ <SYM> เอง" ติดคำมัธยฐาน (FNV — มัธยฐานของตัวเอง)
      const win = t.slice(Math.max(0, md.at - 40), md.end + 50).replace(PEER_NEG, ' ');   // +50: APG "มัธยฐาน P/E ย้อนหลัง 5 ปี (GAAP diluted) ของ peer"
      if (isPeerSet(win) && !OWN_MEDIAN.test(t.slice(md.end, md.end + 25))) return 'peer';
      // fix round 3 (TLN): "EV/EBITDA มัธยฐานกลุ่ม IPP …: Vistra 10.12x / NRG 13.83x / … → มัธยฐาน 13.83x (NRG)" — คำมัธยฐานก่อนหน้าในวรรคเดียวกัน
      //  (≤120 ตัวอักษร ไม่มีตัวคั่นวรรค — · • ;) ที่ประกาศกลุ่มเทียบ = มัธยฐานนี้เป็นของกลุ่มนั้น
      if (meds.some((m0) => m0.at < md.at && md.at - m0.end <= 120 && !/[—·•;]/.test(t.slice(m0.end, md.at))
        && isPeerSet(t.slice(Math.max(0, m0.at - 40), m0.end + 50).replace(PEER_NEG, ' ')))) return 'peer';
      // ช่วงปีที่ติดคำมัธยฐาน (ก่อน/หลัง ≤15 ตัวอักษร) — 10 ปี เฉพาะเมื่อไม่มี 5 ปี ในช่วงเดียวกัน
      const near = t.slice(Math.max(0, md.at - 15), md.end + 15);
      const is10 = /(?<![0-9])10\s*ปี|10[-\s]*(?:year|yr)/i.test(near), is5 = /(?<![0-9])5\s*ปี|5[-\s]*(?:year|yr)/i.test(near);
      // fix round 1 (review M-5): หน้าต่างมัธยฐาน 2–4 ปีที่ผู้เขียนระบุ → medianWindow (ไม่งั้น v3 พิมพ์ "5 ปี")
      if (out && !is10 && !is5) { const w = medianWindowOf(t.slice(md.at, md.end + 60)); if (w) out.medianWindow = w; }
      return is10 && !is5 ? 'median10y' : 'median5y';
    }
  }
  // ผู้เขียนนิยามตัวคูณเป็นมัธยฐานของตัวเองท้ายบรรทัด ("P/E = มัธยฐานย้อนหลังของ AAI เอง 3 ปีที่วัดได้ (11.8–25.9x)" — AAI · 27 ก.ย. 69)
  const defMed = why !== 'author-set multiple' && /(?:P\s*\/\s*[A-Z]+|ตัวคูณ)\s*=\s*มัธยฐาน/i.exec(t);
  if (defMed && !isPeerSet(t.slice(defMed.index, defMed.index + 60).replace(PEER_NEG, ' ').replace(OWN_MEDIAN, ' '))) {
    const seg = t.slice(defMed.index, defMed.index + 80);
    const is10 = /(?<![0-9])10\s*ปี|10[-\s]*(?:year|yr)/i.test(seg), is5 = /(?<![0-9])5\s*ปี|5[-\s]*(?:year|yr)/i.test(seg);
    if (out && !is10 && !is5) { const w = medianWindowOf(seg); if (w) out.medianWindow = w; }
    return is10 && !is5 ? 'median10y' : 'median5y';
  }
  // ผู้เขียนประกาศเองว่าตัวคูณ "ตั้งเอง/สมมติ" (CG) = author — ไม่ไหลไปจับคำ peer/กลุ่ม/เทียบ ที่อยู่ที่อื่นใน mdesc
  if (why !== 'author-set multiple') {
    if (/peer|กลุ่ม|เทียบ/i.test(t)) return 'peer';
    if (/เซกเตอร์|sector|อุตสาหกรรม/i.test(t)) return 'sector';
  }
  F.push(`leg ${i + 1}: multipleSource author (${why || 'no median/peer/sector wording'})`);
  return 'author';
}
/** หน้าต่างมัธยฐานจากถ้อยคำหลังคำมัธยฐาน: "FY2023–FY2025" / "FY2021–25" → FYa–FYb (ถ้าช่วง 2–4 ปี) · ไม่งั้น "N ปี(งบ)" N = 2–4 → "N ปี" */
function medianWindowOf(seg) {
  const fy = /FY\s*(\d{4})\s*[–—-]\s*(?:FY\s*)?(\d{2,4})(?![0-9])/.exec(seg);
  if (fy) {
    const a = +fy[1], b = fy[2].length === 4 ? +fy[2] : Math.floor(a / 100) * 100 + +fy[2];
    const n = b - a + 1;
    // #68 (Plan 4c-prep · TRMB): "FY2021–23 และ FY2025" = หน้าต่างที่ข้ามปี — คงปีที่ต่อท้าย (≤40 ตัวอักษร · schema)
    const lead = fy[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const more = new RegExp('^' + lead + '\\s*(?:และ|,|\\+|/)\\s*FY\\s*(\\d{4})').exec(seg.slice(fy.index));
    if (n >= 2 && n <= 4) return more ? `FY${a}–FY${b}, FY${more[1]}` : `FY${a}–FY${b}`;
    if (n >= 5) return null;
  }
  const y = /(?<![0-9])([2-4])\s*ปี/.exec(seg);
  return y ? `${y[1]} ปี` : null;
}
/** ตำแหน่ง → ความลึกวงเล็บ (วงเล็บเปิดนับที่ความลึกก่อนเปิด · ปิดนับที่ความลึกหลังปิด) — ปิดเกิน = 0 */
function depths(t) {
  const d = new Array(t.length); let k = 0;
  for (let i = 0; i < t.length; i++) { if (t[i] === '(') { d[i] = k; k++; } else if (t[i] === ')') { k = Math.max(0, k - 1); d[i] = k; } else d[i] = k; }
  return d;
}
/** แยกข้อความที่ตัวคั่น (regex /g) เฉพาะที่ความลึก 0 */
function splitTop(t, re) {
  const d = depths(t), out = []; let at = 0;
  for (const m of t.matchAll(re)) if (d[m.index] === 0 && d[m.index + m[0].length - 1] === 0) { out.push(t.slice(at, m.index)); at = m.index + m[0].length; }
  out.push(t.slice(at));
  return out;
}
/** วงเล็บชั้นนอกสุด (สมดุล — ซ้อนได้) → [{ inner, start, end }] · วงเล็บเปิดที่ไม่ปิด = ไม่นับ */
function topParens(t) {
  const out = []; let k = 0, st = -1;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') { if (k === 0) st = i; k++; }
    else if (t[i] === ')' && k > 0) { k--; if (k === 0) out.push({ inner: t.slice(st + 1, i).trim(), start: st, end: i + 1 }); }
  }
  return out;
}
const outsideParens = (t) => { let s = '', at = 0; for (const p of topParens(t)) { s += t.slice(at, p.start) + ' '; at = p.end; } return s + t.slice(at); };
// token ที่มีตัวเลข + ตัวอักษรที่เป็นแค่หน่วย/ปีงบ ("10.5x" "$958M" "FY2021–25" "5 ปี" "6.8pp") = ไม่ใช่ prose · ตัวดำเนินการ = × ÷ + − ≈ แยกคำ ("ปลายทาง=4%")
const UNITISH = /^(?:x|X|M|B|K|T|bn|mn|pp|bp|bps|FY|Q|H|ล้าน|พันล้าน|ล้านล้าน|ล้านบาท|ลบ|ปี|years?|yrs?|เท่า|เดือน|months?)$/u;
/** token เดียวเป็นคำของผู้เขียน = ≥2 ตัวอักษร · ไม่ใช่ตัวเลข+หน่วย · ไม่ใช่คำสูตร (FM.FORMULA_VOCAB) · withGen: ไม่ใช่คำที่ mdesc generate พิมพ์ได้ (FM.GEN_VOCAB)
 *  gate (equiv.js) เรียกด้วย withGen=false แล้วทิ้งคำของ mdesc ที่ generate จริงของขานั้นเอง */
function isProseToken(tk, withGen) {
  const w = String(tk).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  if ((w.match(/\p{L}/gu) || []).length < 2) return false;
  if (/\p{N}/u.test(w) && UNITISH.test(w.replace(/\p{N}+/gu, ''))) return false;
  const k = FM.keyOf(w);
  return !FM.FORMULA_KEYS.has(k) && !(withGen && FM.GEN_KEYS.has(k));
}
/** มีคำของผู้เขียน (ดู isProseToken) — token {{…}} = ตัวเลขที่ render ไม่ใช่คำ */
const hasProse = (s) => String(s).replace(/\{\{[^{}]*\}\}/g, ' ').split(/[\s/=×÷+−≈]+/).some((tk) => isProseToken(tk, true));
/** mdesc ส่วนที่ extractor ไม่ได้ใช้ (qualifier · Task 0 G · final-review I-1): พกไปเป็น leg.note
 *  ป้ายนำก่อน ":" · หางหลัง " — " ที่ความลึก 0 (ทั้งท่อน) · ท่อนที่คั่นด้วย " · " / → / ⇒ / ; / = ที่ความลึก 0 (ยกเว้นท่อนแรก = สูตร)
 *  ที่มีคำของผู้เขียนนอกวงเล็บ = ทั้งท่อน
 *  · วงเล็บชั้นนอก (ซ้อนได้) ที่มีคำของผู้เขียน แม้จะอ้าง r/g/%/× = ทั้งวงเล็บ (ไม่มีวงเล็บปิดกำพร้า)
 *  คำที่เหลือในท่อนสูตรนอกวงเล็บ = ไม่พก → gate (equiv.js) นับ TEXT LOST ถ้าไม่ใช่คำสูตร/คำที่ generate */
/** round 3 (Plan 4c-prep Task 5): คำของผู้เขียนที่ค้างในท่อนสูตรนอกวงเล็บ ("P/E midcycle 22x") = พกเป็นช่วงคำต่อเนื่อง
 *  ยกเว้นคีย์ใน consumed (ป้ายฐานที่ v3 พิมพ์เอง — baseLabel/forward · เทียบไม่สนตัวพิมพ์) และคำพ้องของขานี้ (SY 's3.mdesc' · g.leg = leg)
 *  · token ที่มี "/" = ชื่ออัตราส่วน/สูตร (P/E · P/BV · EV/EBITDA) ไม่ใช่คำ — ไม่แยกที่ "/" (ไม่งั้น "BV" หลุดเป็นคำผู้เขียน)
 *  · หลังวงเล็บเปิดที่ไม่ปิด = ในวงเล็บ (ไม่พก — กติกาเดียวกับ topParens: ไม่มีเศษวงเล็บกำพร้า)
 *  · คำข้อเท็จจริง (SY.FACT_WORDS: AFFO Core forward FY#E Tangible adj. GAAP) ไม่พก — ต้องมีช่อง/enum (Kind 1) ไม่งั้นป้ายฐานของ v3 ผิดแต่คำไม่หาย (4b I-3) ⇒ คง TEXT LOST
 *  · หน่วยเดี่ยว (ล้าน · พันล้าน · M · B …) ไม่ใช่คำ (gate นับเป็นส่วนของตัวเลข) · แท็ก HTML ตัดออก (ไม่พกแท็กเปิดกำพร้า)
 *  fix round 1 (ruling I-1 · fail closed): ท่อนสูตรที่มีคำฐาน/งวด (FACT_WORDS หรือ SY.QUALIFIER_BLOCK) ที่ baseOf ไม่ได้กิน = ไม่พกอะไรเลยจากท่อนนั้น
 *   (คำฐานคง TEXT LOST → HUMAN · ไม่พกเศษคำรอบ ๆ "guidance · กึ่งกลาง") · ช่วงคำเดี่ยวที่เป็นเศษ (ROUND3_RESIDUE) ไม่พก */
const ROUND3_SPLIT = /[\s=×÷+−≈]+/;
// ★ ปิด — คำเดี่ยวที่อ่านไม่ออกเมื่อหลุดจากวลี (ruling I-1: CB "เป็น" · AAOI "ออก" · FCX "ฉาก" · PAAS "Base") — ใช้กับช่วงคำ 1 โทเค็นเท่านั้น
const ROUND3_RESIDUE = new Set(['เป็น', 'ออก', 'ฉาก', 'Base', 'Bear', 'Bull']);
function headTokens(seg) {
  let out = outsideParens(seg);
  const open = out.indexOf('('); if (open >= 0) out = out.slice(0, open);
  return out.replace(/\{\{[^{}]*\}\}/g, ' ').replace(/<[^>]*>/g, ' ').split(ROUND3_SPLIT).filter(Boolean);
}
function headRuns(seg, consumed, leg, label) {
  const runs = []; let cur = [];
  const flush = () => { if (cur.length && !(cur.length === 1 && ROUND3_RESIDUE.has(cur[0].replace(/[^\p{L}\p{M}\p{N}]/gu, '')))) runs.push(cur.join(' ')); cur = []; };
  const isConsumed = (k) => consumed.has(k) || consumed.has(k.toLowerCase());
  const toks = headTokens(seg);
  // คำฐาน/งวดที่ไม่ได้ถูกกิน → ท่อนนี้ไม่พกอะไร (fail closed)
  if (toks.some((tk) => !isConsumed(FM.keyOf(tk)) && basisWordBlocks(tk, label))) return [];
  for (const tk of toks) {
    const k = FM.keyOf(tk);
    const syn = SY.apply('s3.mdesc', [tk], { leg }).used.length > 0;
    const unit = NB.UNIT_WORD.has(k) || UNITISH.test(k);
    if (!/\//.test(tk) && isProseToken(tk, true) && !unit && !isConsumed(k) && !syn) cur.push(tk); else flush();
  }
  flush();
  return runs;
}
/** fix round 4 (controller ruling · 26 ก.ย. 69): คำยืนยันฐาน GAAP · adj. · adjusted · non-GAAP บนขา BASIS_METHODS
 *  พกได้เฉพาะเมื่อ "เท่ากับ" ป้ายฐานที่ v3 render พิมพ์ให้ขานั้น — ตัวเทียบ = R3.epsLabel (pe · จาก fundamentals.epsBasis / inputs.base / override.eps)
 *  หรือ "P/" + R3.ffoLabel (pffo · S.FFO_LABEL[ffoBasis]) — โค้ดป้ายตัวเดียวกับ mdesc ของ render (ไม่ทำสำเนา)
 *  ★ ห้ามเทียบกับ legs[i].label / mname / คำใด ๆ ของผู้เขียน (วนกลับ: ZS เขียน "non-GAAP" ทั้งสองที่ แต่ v3 พิมพ์ "(TTM)")
 *  (round 4 เทียบสตริงตรงตัว → round 5 เทียบฐาน: ดู agreeKey/labelBasis)
 *  คำล่วงหน้า/งวด (forward · FY#E · guidance · consensus · est. · fwd · คาดการณ์ · ประมาณการ · ปีหน้า · ปีงบนี้ · ปีงบปัจจุบัน)
 *  และคำฐานปรับ (ปกติ · core · หลัก · normalized · underlying · FFOA) = บล็อกเสมอ (ยกเว้น baseOf กิน — ผู้เรียกตรวจ consumed ก่อน) */
const bareOf = (tk) => String(tk).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '');
// fix round 5 (controller ruling): เทียบ "ฐาน" ที่ render พิมพ์ ไม่ใช่สตริงตรงตัว — ฐาน GAAP ("EPS (TTM)") ≡ GAAP (· GAAP diluted) · ฐาน adj ("EPS adj. (TTM)") ≡ adj. · adjusted · non-GAAP
//  คำที่ตรงกับอีกฐาน = บล็อก · ฐานอื่น (IFRS · FY · forward · "EPS ปรับ" · P/FFO) = ไม่มีฐานให้ยืนยัน → บล็อก
const agreeKey = (tk) => { const b = bareOf(tk); return /^(?:adj(?:usted|\.)?|non-?GAAP)$/i.test(b) ? 'adj' : /^GAAP$/.test(b) ? 'gaap' : null; };
/** ฐานของป้ายที่ render พิมพ์ — อ่านจากสตริงของ R3.epsLabel เอง (ไม่ทำตาราง epsBasis ซ้ำ ⇒ ไม่ drift จาก render) */
const labelBasis = (label) => (label === R3.epsLabel({ inputs: {} }, { doc: { fundamentals: { epsBasis: 'gaap-ttm' } } }) ? 'gaap'
  : label === R3.epsLabel({ inputs: {} }, { doc: { fundamentals: { epsBasis: 'adj-ttm' } } }) ? 'adj' : null);
/** ป้ายฐานที่ render พิมพ์ให้ขานี้ ('' = ขาไม่มีป้ายฐานให้เทียบ → คำยืนยันฐานบล็อก) */
function renderedBasisLabel(leg, fund) {
  if (!leg || !fund) return '';
  try {
    if (leg.method === 'pe') return R3.epsLabel(leg, { doc: { fundamentals: fund } });
    if (leg.method === 'pffo') return `P/${R3.ffoLabel({ fundamentals: fund })}`;
  } catch (_) { return ''; }   // epsBasis ยังไม่รู้ (pass 1) = ไม่มีป้ายให้เทียบ → บล็อก (fail closed)
  return '';
}
const agreesWithRender = (tk, label) => { const k = agreeKey(tk); return !!k && !!label && labelBasis(label) === k; };
/** โทเค็นนี้ทำให้ข้อความพกไม่ได้ไหม (ยังไม่ได้ตรวจ consumed) · label = null/undefined = ไม่มีกฎยืนยันฐาน (บล็อกทั้งรายการเหมือนเดิม) */
function basisWordBlocks(tk, label) {
  if (label != null && agreeKey(tk)) return !agreesWithRender(tk, label);
  return SY.FACT_WORDS.some((re) => re.test(bareOf(tk))) || SY.qualifierBlocked(tk);
}
/** ข้อความมีคำฐาน/งวด (FACT_WORDS · SY.QUALIFIER_BLOCK) ที่ baseOf ไม่ได้กิน (fix round 2 · ruling: ทุกทางที่พก qualifier) · label = fix round 4
 *  fix round 4 ข้อ 3: บนขา BASIS_METHODS (label != null) "normalized" ในข้อความที่จะพกไป note = บล็อกด้วย (ไม่มีป้าย v3 ให้ยืนยัน)
 *  — เฉพาะทางพก ไม่ใช่ท่อนสูตร (headRuns): "Normalized EPS ~฿22 ×" ในสูตร = FORMULA_VOCAB ที่ v3 พิมพ์เป็น epsBasis adj-ttm (epsBasisOf · 4b BBL acceptance) */
function basisTainted(text, consumed, label) {
  const c = consumed || new Set();
  return String(text).replace(/\{\{[^{}]*\}\}/g, ' ').replace(/<[^>]*>/g, ' ').split(/[\s=×÷+−≈(),;:·/"“”]+/).filter(Boolean).some((tk) => {
    const k = FM.keyOf(tk); if (c.has(k) || c.has(k.toLowerCase())) return false;
    return basisWordBlocks(tk, label) || (label != null && /^normali[sz]ed$/i.test(bareOf(tk)));
  });
}
// ขาที่ mdesc ของ v3 พิมพ์ป้ายฐานของตัวตั้งจากงบ ("(TTM)" · "adj." · forward) — note ที่มีคำฐาน/งวดขัดป้ายนั้นได้ (fix round 3 · ruling A = option ii)
const BASIS_METHODS = new Set(['pe', 'pfcf', 'pffo', 'ps', 'pbv']);
function qualifierOf(prose, consumed, leg, fund) {
  consumed = consumed || new Set();
  const t = String(prose || '');
  const d = depths(t);
  let head = t, tail = '';
  for (const m of t.matchAll(/\s[—–]\s/g)) if (d[m.index + 1] === 0) { head = t.slice(0, m.index); tail = t.slice(m.index + m[0].length).trim(); break; }
  // fix round 3 (ruling A · option ii): ขาที่ v3 พิมพ์ป้ายฐาน (BASIS_METHODS) — ทุกทางที่พก (ป้าย ":" · ท่อนหลัง · วงเล็บ · หาง · round 3 · ข้อความนำ)
  //  ข้อความที่มีคำฐาน/งวดที่ baseOf ไม่ได้กิน = ไม่พก (คำคง TEXT LOST → HUMAN · HON "adjusted FY2026E, กลาง guidance …") · ddm/dcf/declared = ไม่แตะ (SRE "guidance EPS growth")
  const gate = !!(leg && BASIS_METHODS.has(leg.method));
  // fix round 4: บนขา BASIS_METHODS คำยืนยันฐานเทียบกับป้ายที่ render พิมพ์ (renderedBasisLabel) · ขาอื่น = null (กติกาเดิม)
  const lab = gate ? renderedBasisLabel(leg, fund) : null;
  const out0 = [];
  const out = { push: (...xs) => { for (const x of xs) if (!(gate && basisTainted(x, consumed, lab))) out0.push(x); } };
  // ป้ายนำ "สมมติฐานของผู้วิเคราะห์เอง: FCF …" (HD ONTO) = คำผู้เขียนหน้าสูตร — ":" แรกที่ความลึก 0
  const lead = /^([^:()]{1,80}):\s/.exec(head);
  if (lead && hasProse(lead[1])) { out.push(lead[1].trim()); head = head.slice(lead[0].length); }
  const segs = splitTop(head, /\s·\s|\s*[→⇒;=]\s*/g);
  // ท่อนสูตร = ท่อนแรกที่มี "×" · ท่อนก่อนหน้า = ข้อความนำของผู้เขียน ("ปรับ combined ratio เป็น 88% (…) → EPS × P/E" · CB) — พกทั้งท่อนหรือไม่พกเลย (ห้ามแตกเป็นคำ · ruling I-1)
  const fi = Math.max(0, segs.findIndex((x) => /×|&times;/.test(x)));
  segs.forEach((seg, i) => {
    // ข้อความนำ (ทุกขา · fix round 2): มีคำฐาน/งวดที่ไม่ได้ถูกกิน = ไม่พกเลย · ตัวเลข/เงินของผู้เขียนพกได้ตามที่ v2 พิมพ์ (fix round 3 · ruling B ถอนกฎตัวเลขเงิน)
    //  (ตรวจคำฐานนอกวงเล็บของข้อความนำ — CB "(ระดับ "ปกติ" ในระยะยาว)" คือคำอธิบาย combined ratio ไม่ใช่ฐาน EPS · ruling: CB ยังพกทั้งท่อน)
    //  ข้อความนำพกตรง (out0 — ไม่ผ่านประตู ruling A ที่ตรวจทั้งวงเล็บ · ruling B: ตรวจนอกวงเล็บเท่านั้น)
    if (i < fi) { if (basisTainted(outsideParens(seg), consumed, lab)) return; if (headTokens(seg).some((tk) => !/\//.test(tk) && isProseToken(tk, true)) && seg.trim()) out0.push(seg.trim()); else for (const p of topParens(seg)) if (p.inner && hasProse(p.inner)) out.push(p.inner); return; }
    if (i > fi && hasProse(outsideParens(seg))) { if (seg.trim()) out.push(seg.trim()); return; }
    if (i === fi) out.push(...headRuns(seg, consumed, leg, lab));
    for (const p of topParens(seg)) if (p.inner && hasProse(p.inner)) out.push(p.inner);
  });
  if (tail) out.push(tail);
  return out0.join(' · ');
}
/** ชื่อขาของผู้เขียน (Plan 4c-prep D4): ตัดเลขนำ + ป้ายบริบทท้ายชื่อ · reason = คำอื่นในป้ายบริบท (→ legs[i].note ใน Task 5) · gate ใช้ฟังก์ชันเดียวกันทั้งสองฝั่ง */
const CTX_MARK = /(?:^|[\s(—–-])(?:บริบท|ไม่รวมในกรอบ(?:\s*FV)?|ไม่รวมใน\s*(?:FV|ค่าเฉลี่ย|การเฉลี่ย)|ไม่นับใน\s*(?:FV|ค่าเฉลี่ย|กรอบ)?|ไม่เข้าค่าเฉลี่ย)(?=[\s)/—–-]|$|เท่านั้น)/g;   // "บริบทเท่านั้น" (ไทยไม่เว้นวรรค) = ป้าย + reason "เท่านั้น"
function labelParts(mname) {
  // [{}<>] ตัดเฉพาะจากชื่อขา (เหมือน labelOf เดิม) — reason คงคำ/เครื่องหมายของผู้เขียน (">2×")
  const t = String(mname).replace(/^\s*\d+\s*[.)]\s*/, '').trim(), clean = (s) => s.replace(/[{}<>]/g, '').trim();
  // "บริบท" ต้องขึ้นต้นคำ (ก่อนหน้าไม่ใช่ตัวอักษร/สระ/ตัวเลข) — "ตรวจเป็นบริบท" ไม่ใช่ป้าย (ห้ามตัดกลางคำ · fix round 1)
  const at = t.search(/(?<![\p{L}\p{M}\p{N}])\s*(?:\(\s*|[—–-]\s*)?บริบท/u);
  if (at < 0) return { label: clean(t), ctx: false, reason: '' };
  const tidy = (s) => s.replace(CTX_MARK, ' ').replace(/[()]/g, ' ').replace(/^[\s—–/·-]+|[\s—–/·-]+$/g, '').replace(/\s+/g, ' ').trim();
  let label = t.slice(0, at).replace(/[\s—–-]+$/, '').trim(), pre = '', preRaw = '';
  // raw (ใบ migrate · 27 ก.ย. 69): ป้ายบริบทของผู้เขียนตามตัว ("บริบทเท่านั้น" · "ไม่นับในค่าเฉลี่ย") — template พิมพ์ "(บริบท — ไม่นับใน FV)" ของมันเอง แต่คำของผู้เขียนต้องไม่หาย
  const rawTidy = (x) => x.replace(/^[\s(—–-]+|[\s)—–-]+$/g, '').replace(/\s+/g, ' ').trim();
  // ป้ายบริบทอยู่ในวงเล็บที่เปิดก่อนหน้า ("Market Anchor (เป้านักวิเคราะห์ — บริบท …)") — ตัดวงเล็บกำพร้าออกจากชื่อ คำในวงเล็บไป reason
  if ((label.match(/\(/g) || []).length > (label.match(/\)/g) || []).length) { const k = label.lastIndexOf('('); pre = tidy(label.slice(k + 1)); preRaw = rawTidy(label.slice(k + 1)); label = label.slice(0, k).trim(); }
  const reason = [pre, tidy(t.slice(at))].filter(Boolean).join(' — ');
  const raw = [preRaw, rawTidy(t.slice(at))].filter(Boolean).join(' — ');
  return { label: clean(label), ctx: true, reason, raw };
}
const labelOf = (mname) => labelParts(mname).label;

// ฐาน forward/FY ของขา pe (Plan 4c-prep D2 · measure §6.3: 112 ขา · 17 พิมพ์ TTM ผิด) — ท่อนตัวตั้ง = ก่อน "×" ตัวแรก
const FWD_WORD = /forward|ล่วงหน้า|ประมาณการ|คาดการณ์|consensus|guidance|\bFY\s*'?\d{2,4}\s*[eEF]\b|\b20\d\d[eE]\b/i;
const FY_ACT = /\bFY\s*'?(\d{4}|\d{2})(?![0-9eEF])/;
/** mdesc ของขา pe → { base, label, v } | null (TTM / ไม่มีคำ EPS / ไม่มีตัวเลขเงิน = null · FY จริงเฉพาะเมื่อเท่า fundamentals.fy.eps) */
function baseOf(mdesc, fund) {
  const head = String(mdesc || '').split(/×|&times;/)[0];
  if (!/EPS|กำไรต่อหุ้น/i.test(head) || /\bTTM\b/i.test(head)) return null;
  const mv = LG.moneyAll(head); const v = mv.length ? mv[mv.length - 1].v : null;
  if (!(v > 0)) return null;
  const lab = (re) => { const m = re.exec(head.replace(/[()]/g, ' ').replace(/,/g, ' ').replace(/\s+/g, ' ')); return m ? m[0].trim().slice(0, 24) : null; };
  // ป้าย "forward" เปล่า = คำที่ render พิมพ์เองอยู่แล้ว ("EPS (forward)") → ไม่ตั้ง baseLabel (กัน "EPS forward (forward)")
  // ผู้เขียนนิยามตัวตั้งไว้ท้ายบรรทัด ("EPS adj. ฿0.32 × P/E … — EPS = ประมาณการ FY2026e (StockAnalysis)" — AAI · 27 ก.ย. 69) = ฐาน forward ของงวดนั้น
  const def = /EPS\s*=\s*(?:ประมาณการ|คาดการณ์|forward|consensus)[^;·—]{0,40}?(\bFY\s*'?\d{2,4}\s*[eEF]\b|\b20\d\d[eE]\b)/i.exec(String(mdesc || '').slice(head.length));
  if (!FWD_WORD.test(head) && def) return { base: 'epsForward', label: def[1].replace(/\s+/g, ''), v };
  if (FWD_WORD.test(head)) { const l = lab(/(?:\bFY\s*'?\d{2,4}\s*[eEF]|\b20\d\d[eE])(?:\s+(?:consensus|guidance))?|forward|ล่วงหน้า/i); return { base: 'epsForward', label: l && !/^forward$/i.test(l) ? l : null, v }; }
  const fy = FY_ACT.exec(head);
  if (fy && fund && fund.fy && typeof fund.fy.eps === 'number' && Math.abs(fund.fy.eps - v) <= 0.005 + 1e-9) return { base: 'epsFy', label: null, v };
  return null;
}
/** ชื่อขายาวเกิน 80 (schema ใบ migrate) → ตัดที่ "(" ชั้นนอกตัวสุดท้ายก่อนตำแหน่ง 80 · หาง (วงเล็บ) ไปต้น note — ไม่มี "(" = คงเดิม (schema H) */
function splitLongLabel(label) {
  if (label.length <= 80) return null;
  const d = depths(label);
  let k = -1;
  for (let i = 0; i < Math.min(80, label.length); i++) if (label[i] === '(' && d[i] === 0) k = i;
  const head = k > 0 ? label.slice(0, k).trim() : '';
  return head && head.length <= 80 ? { label: head, tail: label.slice(k).trim() } : null;
}

/** ขาทั้งหมดบน f (object เดียวกับ doc.fundamentals + currency/rps ที่ legValue ไม่อ่าน) → { legs, meta, epsBase, H, F } */
function legsOf(parsed, fund, currency, opts) {
  // opts.verbatim (ใบ migrate · เจ้าของ 27 ก.ย. 69): คำอธิบายขาของผู้เขียนพกทั้งบรรทัด (v2Display.legDescs) ⇒ note = เฉพาะส่วนที่มาจากชื่อขา (ป้ายบริบท · หางชื่อยาว)
  const verbatim = !!(opts && opts.verbatim);
  const H = [], F = [], legs = [], meta = [], textLegs = [];
  const f = { ...fund, currency };
  if (isNum(fund.revenue) && isNum(fund.shares) && fund.shares > 0) f.rps = fund.revenue / fund.shares;
  let epsBase = null, fwdBase = null;
  parsed.legs.forEach((pl, i) => {
    const n = i + 1;
    if (pl.empty) {
      // ใบ migrate (27 ก.ย. 69): ขาที่หน้า v2 พิมพ์ค่าเป็นขีด/ว่าง (ไม่นับใน FV — FDS/HSY/AVGO "—") = แถวข้อความตามตัว (v2Display.textLegs) ไม่ใช่ขาที่คิดค่า
      if (verbatim) { textLegs.push({ at: legs.length, name: MP.htmlToProse(pl.mnameHtml).replace(/<[^>]*>/g, '').replace(/[{}<>]/g, '').trim(), desc: MP.htmlToProse(pl.mdescHtml || ''), val: String(pl.mvalHtml ? MP.htmlToProse(pl.mvalHtml).replace(/<[^>]*>/g, '') : '').replace(/[{}<>]/g, '').trim() }); F.push(`leg ${n} "${pl.mname}" has no value — carried verbatim as a text row (v2Display.textLegs)`); return; }
      H.push(`leg ${n} unparsed ("${pl.mname}" has no value)`); return;
    }
    const cls = LG.classifyName(pl.mname, pl.mdesc);
    const ctxLeg = CONTEXT_RE.test(pl.mname);
    const lp = labelParts(pl.mname);
    let label = lp.label || `วิธีที่ ${n}`, labelTail = '';
    const ll = splitLongLabel(label);
    if (ll) { label = ll.label; labelTail = ll.tail; F.push(`leg ${n}: label ${lp.label.length} > 80 chars — "${ll.tail}" moved to the note`); }
    const mdescProse = MP.htmlToProse(pl.mdescHtml);
    const value = LG.mvalNum(pl.mval);
    const lm = { n, cls, mval: pl.mval, mdescHtml: pl.mdescHtml, mnameText: pl.mname, computed: false, why: '' };
    const declared = (basis, why) => {
      if (!(value > 0)) {
      if (verbatim) { textLegs.push({ at: legs.length, name: MP.htmlToProse(pl.mnameHtml).replace(/<[^>]*>/g, '').replace(/[{}<>]/g, '').trim(), desc: MP.htmlToProse(pl.mdescHtml || ''), val: MP.htmlToProse(pl.mvalHtml || '').replace(/<[^>]*>/g, '').replace(/[{}<>]/g, '').trim() }); F.push(`leg ${n}: .mval "${pl.mval}" unreadable — carried verbatim as a text row (v2Display.textLegs)`); return null; }
      H.push(`leg ${n}: .mval "${pl.mval}" unreadable — cannot declare`); return null;
    }
      const leg = { method: 'declared', label, inputs: { value, basis } };
      if (mdescProse && !verbatim) leg.note = mdescProse;
      if (ctxLeg) leg.role = 'context';
      lm.why = why || ''; return leg;
    };
    let leg = null;
    const base = cls.replace(/\?$/, '');
    if (base === 'analyst') {
      if (!ctxLeg) H.push(`leg ${n} analyst target as fv ("${pl.mname}")`);
      leg = declared('other', 'analyst target');
    } else if (base === 'unclassified') {
      leg = declared('other', 'unclassified'); if (leg) F.push(`leg ${n} unclassified → declared`);
    } else if (base.startsWith('declared:')) {
      leg = declared(base.split(':')[1], 'declared basis');
    } else {
      const x = LG.extract(cls, pl.mdesc, pl.mname, pl.mval, f);
      if (x.ok) {
        const method = base === 'pbv:justified' ? 'pbv' : base;
        const inputs = { ...x.inputs };
        if (MULT_METHODS.includes(method) && inputs.multiple != null) { const o = {}; inputs.multipleSource = multipleSourceOf(pl.mdesc, F, i, inputs.multiple, o); if (o.medianWindow && inputs.medianWindow == null) inputs.medianWindow = o.medianWindow; }
        leg = { method, label, inputs };
        if (x.override) leg.override = { ...x.override, why: OVERRIDE_WHY };
        if (ctxLeg) leg.role = 'context';
        // ฐาน forward/FY (Plan 4c-prep D2): เฉพาะเมื่อตัวตั้งที่ extractor ใช้ = ตัวเลขในท่อนตัวตั้งที่ baseOf อ่าน (ค่าขาไม่เปลี่ยน — ไปทาง C.withBase แทน override.eps)
        const bs = method === 'pe' ? baseOf(pl.mdesc, f) : null;
        let consumed = new Set();
        if (bs && x.baseKey === 'eps' && sameV(x.base, bs.v)) {
          inputs.base = bs.base;
          if (bs.label) leg.baseLabel = bs.label;
          const ov = { ...(leg.override || {}) }; delete ov.eps;
          if (bs.base === 'epsForward') {
            if (f.epsForward == null) { if (!fwdBase) fwdBase = { v: bs.v, n }; }
            else if (!sameV(f.epsForward, bs.v)) { ov.epsForward = bs.v; ov.why = OVERRIDE_WHY; }
          }
          if (Object.keys(ov).some((k) => k !== 'why')) leg.override = ov; else delete leg.override;
          consumed = new Set([bs.label, 'forward', 'consensus', 'guidance'].filter(Boolean).flatMap((w) => w.split(/\s+/)).map((w) => FM.keyOf(w).toLowerCase()));
          F.push(`leg ${n}: pe base ${bs.base}${bs.label ? ` "${bs.label}"` : ''} from the author's wording`);
        }
        const q = verbatim ? '' : qualifierOf(mdescProse, consumed, leg, fund); if (q) leg.note = q;
        lm.computed = true; lm.why = x.why || '';
        // ฐาน forward/FY ห้ามกลายเป็น fundamentals.eps (TTM) — ขา pe ธรรมดาตัวถัดไปเป็นคนให้ หรือ eps คงว่างเหมือนเดิม
        if (method === 'pe' && x.baseKey === 'eps' && epsBase == null && !bs) epsBase = { v: x.base, label: pl.mdesc };
      } else {
        leg = declared('other', x.why);
        if (leg) F.push(`leg ${n} ${base} → declared (${[...new Set(String(x.why).split(' · '))].join(' · ')})`);
      }
    }
    if (!leg) return;
    // Plan 4c-prep D4: เหตุผลในป้ายบริบทของชื่อขา (labelParts.reason) + หางชื่อที่ยาวเกิน → ต้น note (คำไม่หาย)
    const pre = [lp.ctx ? (verbatim ? lp.raw : lp.reason) : '', labelTail].filter(Boolean).join(' · ');
    if (pre) leg.note = leg.note ? `${pre} · ${leg.note}` : pre;
    lm.pre = pre;
    // family (1 ตระกูล 1 เสียง · §3.6 C) — บังคับโดยโครงสร้างก่อน · โซนเทา: declared other/rnpv → rg (F) · fcfyield → market
    const need = S.requiredFamily(leg);
    if (need) leg.family = need;
    else if (leg.role !== 'context') {
      if (leg.method === 'fcfyield') leg.family = 'market';
      else { leg.family = 'rg'; F.push(`leg ${n} declared ${leg.inputs.basis} → family rg (assumed)`); }
    }
    legs.push(leg); meta.push(lm);
  });
  return { legs, meta, epsBase, fwdBase, H, F, textLegs };
}

/** ชั้นกัน (ruling Task 4 R1-I1): ทุกขาที่คิดได้ต้องคิดซ้ำได้ .mval บน doc.fundamentals สุดท้าย — ไม่ได้ = declared other + F
 *  แก้ doc.legs ในที่ · คืนรายการ F */
function guardLegs(doc, legMeta, opts) {
  const verbatim = !!(opts && opts.verbatim);
  const F = [];
  doc.legs.forEach((leg, i) => {
    if (leg.method === 'declared') return;
    const lm = legMeta[i] || {};
    let v = null;
    try { v = C.legValueOf(leg, doc.fundamentals); } catch (_) { v = null; }
    if (LG.reproduces(v, lm.mval)) return;
    const value = LG.mvalNum(lm.mval);
    const d = { method: 'declared', label: leg.label, inputs: { value, basis: 'other' } };
    const note = verbatim ? lm.pre || '' : MP.htmlToProse(lm.mdescHtml || ''); if (note) d.note = note;
    if (leg.role) d.role = leg.role;
    if (leg.family) d.family = leg.family;
    doc.legs[i] = d; lm.computed = false;
    F.push(`leg ${lm.n || i + 1} ${leg.method}: demoted — no longer reproduces on final fundamentals`);
  });
  return F;
}

// ── น้ำหนัก FV (prototype weightsFit · ผลได้แค่ equal / family / ไม่ตรง) ──
function weightsOf(doc, shownFv, H, D, F) {
  const fvIdx = doc.legs.map((l, i) => (l.role === 'context' ? -1 : i)).filter((i) => i >= 0);
  const vals = fvIdx.map((i) => { try { return C.legValueOf(doc.legs[i], doc.fundamentals); } catch (_) { return null; } });
  if (!fvIdx.length || vals.some((x) => x == null) || !isNum(shownFv)) return { kind: 'unknown' };
  const tol = Math.max(0.005 * shownFv, 0.01);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const eq = mean(vals);
  const by = {}; fvIdx.forEach((i, k) => { (by[doc.legs[i].family] = by[doc.legs[i].family] || []).push(vals[k]); });
  const fam = mean(Object.values(by).map(mean));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  if (shownFv < lo - tol || shownFv > hi + tol) H.push(`FV ${shownFv} outside the fv legs [${round2(lo)}, ${round2(hi)}]`);
  if (Math.abs(fam - shownFv) <= tol) return { kind: 'family', fv: fam };
  if (Math.abs(eq - shownFv) <= tol) {
    for (const i of fvIdx) delete doc.legs[i].family;
    F.push('families dropped — equal weights reproduce the shown FV (family weights do not)');
    return { kind: 'equal', fv: eq };
  }
  // ไม่ตรงทั้งสองแบบ — ไม่แก้น้ำหนัก (never solve) · เลือกแบบที่ใกล้ค่าที่พิมพ์กว่า แล้วจด D
  if (Math.abs(eq - shownFv) < Math.abs(fam - shownFv)) { for (const i of fvIdx) delete doc.legs[i].family; D.push(`FV ${shownFv} → ${round2(eq)} (equal weights)`); return { kind: 'unsolvable', fv: eq }; }
  D.push(`FV ${shownFv} → ${round2(fam)} (family weights)`);
  return { kind: 'unsolvable', fv: fam };
}
const round2 = (x) => Math.round(x * 100) / 100;

/** hint หัว §3 ที่ template สร้างเอง (= _template/v3/render.js valHintParts เมื่อไม่มี text.valHint) */
function generatedValHint(doc) {
  const fv = doc.legs.filter((l) => l.role !== 'context'), nCtx = doc.legs.length - fv.length;
  const fams = new Set(fv.map((l) => l.family).filter(Boolean));
  const byFamily = !doc.fvWeights && fams.size > 0;
  const word = byFamily ? 'เฉลี่ยตามตระกูล' : doc.fvWeights ? 'ถ่วงน้ำหนัก' : 'เฉลี่ย';
  return (byFamily ? `เฉลี่ย ${fams.size} ตระกูล (${fv.length} วิธี)` : `${word} ${fv.length} วิธี`) + (nCtx ? ` · +${nCtx} บริบท` : '');
}

// ── section prose ──
const parasOf = (body) => [...String(body || '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => ({ html: m[1], at: m.index }));
const joinProse = (xs) => xs.map((x) => MP.htmlToProse(x)).filter(Boolean).join('<br>');
/** เป้านักวิเคราะห์ (fix round 3 · B-3): values.analystTgt → ป้ายเกจหมวด 4 ("฿201 เป้า… Analyst") → vcell "เป้า…" หมวด 8 → การ์ด analystTarget
 *  ตัวเลขที่ผู้เขียนพิมพ์เท่านั้น · rating จาก vcell เมื่อเป้าใน vcell ตรงกับเป้าที่ใช้ (±0.5%) ไม่งั้น null (schema: rating nullable) */
// fix round 4 (R-1 · I-4): เป้าที่ใช้ได้ต้องเป็น "ค่าเดียว" สกุลเดียวกับใบ — ช่วง (a–b) · สกุลอื่น (C$ HK$ € …) · ป้ายสูงสุด/ต่ำสุด = ไม่ใช่ consensus → null + H
const FIG = /(C\$|HK\$|A\$|NT\$|S\$|NZ\$|US\$|RMB|CHF|€|£|¥|\$|฿)\s*~?\s*([0-9][0-9,]*(?:\.[0-9]+)?)(?![0-9.,]*\s*(?:[MBK](?![A-Za-z])|bn|ล้าน|พันล้าน))/g;
const RANGE_AFTER = /^\s*(?:–|—|-|ถึง|to)\s*~?\s*(?:C\$|HK\$|A\$|NT\$|S\$|NZ\$|US\$|RMB|CHF|€|£|¥|\$|฿)?\s*[0-9]/i;
const MAXMIN = /สูงสุด|ต่ำสุด|บนสุด|ล่างสุด|\bmax|\bmin\b|\bmin(?:imum)?\b|\bhigh\b|\blow\b/i;
/** ตัวเลขเป้าเดียวในข้อความ → { v } | { reject } | null (ไม่มีตัวเลข) */
function singleTarget(s, currency) {
  const t = String(s || '');
  const m = FIG.exec(t); FIG.lastIndex = 0;
  if (!m) return null;
  const own = currency === 'THB' ? ['฿'] : ['$', 'US$'];
  if (!own.includes(m[1])) return { reject: `currency ${m[1]}` };
  if (RANGE_AFTER.test(t.slice(m.index + m[0].length))) return { reject: 'range' };
  return { v: parseFloat(m[2].replace(/,/g, '')) };
}
function analystOf(parsed, F, H) {
  const v = parsed.rd.values, cur = parsed.sm && parsed.sm.currency;
  const cell = parsed.s8 && parsed.s8.vcells.find(([k]) => /เป้า/.test(k));
  const cellT = cell ? txt(cell[1]) : '';
  const bad = (why) => { if (H) H.push(why); return null; };
  let target = isNum(v.analystTgt) ? v.analystTgt : null, src = 'values.analystTgt', label = '';
  if (target == null) {
    const s4 = parsed.byN && parsed.byN[4];
    for (const m of String(s4 ? s4.body : '').matchAll(/<span[^>]*>([^<]*?)<br>\s*<small>([^<]*)<\/small>/g)) {
      const lab = txt(m[2]);
      if (!/Analyst|นักวิเคราะห์|consensus/i.test(lab) || /\{\{rd:/.test(m[1])) continue;
      const x = singleTarget(txt(m[1]), cur);
      if (!x) continue;
      if (MAXMIN.test(lab)) return bad('analyst target on the gauge is a max/min, not a consensus');
      if (x.reject) return bad(`analyst target not a single consensus in the doc currency (gauge: ${x.reject})`);
      target = x.v; src = `gauge "${lab}"`; label = lab; break;
    }
  }
  if (target == null && cell && !/\{\{rd:/.test(cell[1])) {
    const x = singleTarget(cellT, cur);
    if (x && (x.reject || MAXMIN.test(cell[0]))) return bad(x.reject ? `analyst target not a single consensus in the doc currency (s8 vcell: ${x.reject})` : 'analyst target on the gauge is a max/min, not a consensus');
    if (x) { target = x.v; src = 's8 vcell'; }
  }
  if (target == null) {
    const c = (parsed.s1cards || []).find((x) => MC.keyOf(x.k, x.v) === 'analystTarget' && !/\{\{rd:/.test(x.vHtml));
    const x = c ? singleTarget(c.v, cur) : null;
    if (x && x.reject) return bad(`analyst target not a single consensus in the doc currency (card: ${x.reject})`);
    if (x) { target = x.v; src = `card "${c.k}"`; label = c.k + ' ' + c.d; }
  }
  if (target == null || !(target > 0)) return null;
  const cx = singleTarget(cellT, cur), cellX = cx && cx.v != null ? cx.v : null;
  const sameCell = src === 'values.analystTgt' || /\{\{rd:analystTgt\}\}/.test(cell ? cell[1] : '') || (cellX != null && Math.abs(cellX - target) <= 0.005 * target);
  const nm = /(\d+)\s*(?:ราย|analysts?|สำนัก|brokers?)|n\s*=\s*(\d+)/i.exec(sameCell ? cellT : '') || /(\d+)\s*(?:ราย|analysts?|สำนัก|brokers?)|n\s*=\s*(\d+)/i.exec(label);
  const r = sameCell ? /(strong\s+)?(buy|sell|hold|outperform|overweight|neutral|underweight|ซื้อ|ขาย|ถือ)/i.exec(cellT) : null;
  if (src !== 'values.analystTgt' && F) F.push(`analyst.target ${target} from ${src} (no values.analystTgt)`);
  return { target, n: nm ? +(nm[1] || nm[2]) : null, rating: r ? r[0] : null, asOf: null };
}
function extrasOf(parsed, H) {
  const out = [];
  for (const s of parsed.extraSecs) {
    const title = txt((/<h[23][^>]*>([\s\S]*?)<\/h[23]>/.exec(s.body) || [])[1] || '').replace(/[{}<>]/g, '');
    const tables = s.body.match(/<table\b[\s\S]*?<\/table>/g) || [];
    const rest = PV.text(s.body.replace(/<div class="s-head">[\s\S]*?<\/div>\s*<\/div>|<div class="s-head">[\s\S]*?<\/h2>\s*<\/div>/, '').replace(/<h[23][^>]*>[\s\S]*?<\/h[23]>/g, '').replace(/<table\b[\s\S]*?<\/table>/g, ''));
    if (tables.length !== 1 || rest) { H.push(`extra section not a table ("${title}")`); continue; }
    const tb = tables[0];
    const headers = [...tb.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => txt(m[1]).replace(/[{}<>]/g, ''));
    const rows = [...tb.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => {
      const t = PV.text(c[1]);
      return /^[+\-−]?[0-9][0-9,]*(?:\.[0-9]+)?$/.test(t) ? parseFloat(t.replace(/,/g, '').replace('−', '-')) : MP.htmlToProse(c[1]);
    })).filter((r) => r.length);
    out.push({ after: 'valuation', title: title || 'ตารางประกอบ', headers, rows, columns: null });
  }
  if (out.length > 2) { H.push(`extras ${out.length} > 2`); out.length = 2; }
  return out;
}

/** ffoBasis จากถ้อยคำผู้เขียน (spec §3.7 ก · measure §6.2: 8 ใบ AFFO · 2 Core FFO) — การ์ด · ขา pffo · หัวคอลัมน์ฉาก/แถวออก
 *  ทุกจุดที่พูดถึงปริมาณ FFO ต้องตรงกัน · ปนกัน = null (ไม่เดา — gate ตัดสิน) */
function ffoBasisOf(parsed) {
  const texts = [].concat((parsed.s1cards || []).map((c) => c.k), (parsed.legs || []).flatMap((l) => [l.mname, l.mdesc]),
    (parsed.s6cols || []).flatMap((c) => [c.top ? c.top[1] : '', ...(c.lis || []).map((x) => x[0])]));
  const kinds = new Set();
  // + FFOA (display-fix2 · UDR "FFOA/share" = FFO as adjusted ของบริษัท — ป้ายของผู้เขียน ไม่ใช่ FFO/AFFO)
  for (const s of texts) for (const m of String(s || '').matchAll(/\b(Core\s*FFO|AFFO|FFOA|FFO)\b/gi)) kinds.add(/core/i.test(m[1]) ? 'coreFfo' : m[1].toUpperCase() === 'AFFO' ? 'affo' : m[1].toUpperCase() === 'FFOA' ? 'ffoa' : 'ffo');
  return kinds.size === 1 ? [...kinds][0] : null;
}
/** legend หมวด 2 — ตัดป้าย skeleton 3 ชิ้น (กติกาเดียวกับ equiv s2) · เศษ → text.legendNote (≤80 ไม่งั้น H) */
function legendNoteOf(parsed, sym) {
  let t = txt(parsed.legend || '');
  if (!t) return null;
  t = t.replace(new RegExp(`(^|\\s)ราคา ${esc(sym)}(?=\\s|$)`), '$1').replace(/(^|\s)มูลค่าเหมาะสม(?:\s*\{\{rd:fv\}\}|\s*(?:US\$|\$|฿)\s*[0-9][0-9,.]*)?(?=\s|$)/, '$1').replace(/(^|\s)จุดสำคัญ(?=\s|$)/, '$1');
  t = t.replace(/\s+/g, ' ').trim();
  return t || null;
}
/** ใบ migrate (27 ก.ย. 69): legend หมวด 2 ของผู้เขียนทุกช่องตามตัว → [{text, swatch?}] · swatch จาก style ของ <i> (จุดกลม = point · เขียว #1e8e3e = fv · ช่องแรกที่เหลือ = price) */
function legendOf(parsed) {
  const out = []; let price = false;
  for (const m of String(parsed.legend || '').matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/g)) {
    const st = (/<i\b[^>]*style="([^"]*)"/.exec(m[1]) || [])[1];
    const it = { text: MP.htmlToProse(m[1].replace(/<i\b[^>]*>[\s\S]*?<\/i>/g, ' ')) };
    if (st != null) {
      if (/border-radius/.test(st)) it.swatch = 'point';
      else if (/#1e8e3e/i.test(st)) it.swatch = 'fv';
      else if (!price) { it.swatch = 'price'; price = true; }
    }
    if (it.text || it.swatch) out.push(it);
  }
  return out;
}
/** หัวหมวด (<h2>) ที่ผู้เขียนเขียนต่างจาก template → { "<n>": ข้อความ } (ใบ migrate · 27 ก.ย. 69) */
const TEMPLATE_H2 = { 1: 'ข้อมูลสำคัญ (Key Metrics)', 2: 'ราคาย้อนหลัง ~1 ปี', 3: 'การประเมินมูลค่า (Valuation)', 4: 'ราคาปัจจุบัน vs โซนต่างๆ', 5: 'Margin of Safety (ส่วนเผื่อความปลอดภัย)', 7: 'ปัจจัยบวก & ความเสี่ยง', 8: 'สรุปภาพรวม' };
function titlesOf(parsed, years) {
  const out = {};
  for (let n = 1; n <= 8; n++) {
    const sec = parsed.byN && parsed.byN[n];
    const h = sec ? txt((/<h2>([\s\S]*?)<\/h2>/.exec(sec.body) || [])[1] || '').replace(/[{}<>]/g, '').trim() : '';
    const def = n === 6 ? `คาดการณ์ผลตอบแทน ${years} ปี` : TEMPLATE_H2[n];
    if (h && h !== def) out[String(n)] = h;
  }
  return out;
}
/** fix round 1 (ruling I-3): เศษ legend ต้องเป็นคำผู้เขียนล้วน — ยังมีตัวเลขเงิน/% · token · "ราคา <…>" · คีย์ มูลค่าเหมาะสม/เป้า… = ซ้ำ/ขัดกับป้ายที่ template พิมพ์ → เหตุ (H) */
function legendResidueBad(t) {
  if (/\{\{/.test(t)) return 'token';
  if (/(?:US\$|\$|฿)\s*[0-9]|[0-9]\s*%/.test(t)) return 'money/percent value';
  if (/(?:^|\s)ราคา(?:\s|$)|ราคา\s*\S/.test(t)) return '"ราคา <…>" phrase';
  if (/มูลค่าเหมาะสม|เป้า/.test(t)) return 'fair-value/target key';
  return null;
}
// คีย์ของช่องที่ v3 หมวด 8 พิมพ์เอง (_template/v3/render.js: มูลค่าเหมาะสม · ส่วนต่างจากราคา · เป้านักวิเคราะห์ 12 ด.) + รูปเป้านักวิเคราะห์ของผู้เขียน (เป้าเฉลี่ย …)
const V3_S8_KEY = /^(?:มูลค่าเหมาะสม|ส่วนต่างจากราคา|เป้านักวิเคราะห์|เป้าเฉลี่ย)/;
const ANALYST_SIBLING = /นักวิเคราะห์|consensus|12\s*ด\.|เป้าประเมิน/i;
const TEMPLATE_CELL_TOK = /\{\{(?:fv|px|fvLow|fvHigh|mos|upside)\}\}/;
/** vcell ที่ไม่ใช่ template (มูลค่าเหมาะสม · ส่วนต่างจากราคา · เป้านักวิเคราะห์ ตัวแรก) → verdict.extraCells (≤2 ไม่งั้น H) */
/** ใบ migrate (เจ้าของ 27 ก.ย. 69 "ข้อความของผู้เขียนตามตัว"): ช่อง vgrid หมวด 8 ของผู้เขียนทุกช่องตามตัว → v2Display.vcells [{k, v, tone?}]
 *  ป้าย .k ของผู้เขียน ("มูลค่าเหมาะสม (normalized)" · "เป้าประเมิน 12 ด.") · ค่า = prose (token {{rd:…}} → token v3 · ค่าผูกราคาผ่าน tokenise กติกา B)
 *  tone: class สีของ .v ("{{rd:mosClass}}" · bad/good/ok บนช่อง {{rd:mos}} → 'mos' · pos/neg/neu) — ไม่มี = ไม่พก */
function vcellsOf(parsed) {
  const out = [];
  for (const [k, vHtml, cls] of (parsed.s8 && parsed.s8.vcells) || []) {
    const c = { k: txt(k).replace(/[{}<>]/g, '').trim(), v: MP.htmlToProse(vHtml) };
    const t = String(cls || '').trim();
    // ช่อง MOS ของหน้า v2 พิมพ์คลาส literal bad/good/ok (cron v2 summaryPlan เขียนใหม่ทุกรอบ = ผูกราคา · review I-1) → 'mos' = คลาสคิดสดตอน render
    //   ({{rd:mosClass}} — กติกาเดียวกับกล่อง verdict) · ไม่แช่คลาสที่หน้า v2 พิมพ์ ณ วันนั้น
    if (/\{\{rd:mosClass\}\}/.test(t) || (/^(?:bad|good|ok)$/.test(t) && /\{\{rd:mos\}\}/.test(vHtml))) c.tone = 'mos'; else if (/^(?:pos|neg|neu)$/.test(t)) c.tone = t;
    out.push(c);
  }
  return out;
}
function extraCellsOf(parsed) {
  const H = [], cells = [];
  let analystSeen = false;
  let dup = false;
  for (const [k, vHtml] of (parsed.s8 && parsed.s8.vcells) || []) {
    const kk = txt(k);
    if (kk === 'มูลค่าเหมาะสม' || kk === 'ส่วนต่างจากราคา') continue;
    if (!analystSeen && /เป้านักวิเคราะห์/.test(kk)) { analystSeen = true; continue; }
    // fix round 1 (ruling I-2): คีย์ที่ v3 หมวด 8 พิมพ์อยู่แล้ว + คำขยายของผู้เขียน ("มูลค่าเหมาะสม (normalized)" MPC · "เป้าเฉลี่ย 12 ด." WORK)
    //  = ช่อง template ซ้ำ ไม่ใช่ช่องใหม่ — ไม่มีบ้านให้คำขยาย ⇒ H (fail closed)
    if (V3_S8_KEY.test(kk.replace(/\s*\([^)]*\)/g, ' ').trim())) { H.push(`s8 vcell "${kk}" repeats a template cell with an author qualifier — no home (not carried)`); dup = true; continue; }
    // fix round 2 (ruling): คีย์ตระกูลช่องนักวิเคราะห์ (OHTL "เป้าหมายนักวิเคราะห์" · SNC/SONIC "เป้าประเมิน 12 ด." · TGH · PRINC "Consensus / Book") = ช่อง template ซ้ำ → H
    if (ANALYST_SIBLING.test(kk)) { H.push(`s8 vcell "${kk}" is an analyst-slot sibling of the template cell — no home (not carried)`); dup = true; continue; }
    const v = MP.htmlToProse(vHtml);
    // ค่าที่เป็น token ของช่อง template (APURE "~{{fv}} …") = พิมพ์ซ้ำช่องมูลค่าเหมาะสม/ราคา → H
    if (TEMPLATE_CELL_TOK.test(v)) { H.push(`s8 vcell "${kk}" value repeats a template cell token ("${v}") — not carried`); dup = true; continue; }
    cells.push({ k: kk.replace(/[{}<>]/g, '').trim(), v });
  }
  if (cells.length > 2) H.push(`s8 vcells ${cells.length + 3} > 5 — extra cells not carried`);
  return { cells: !dup && cells.length && cells.length <= 2 ? cells : null, H };
}

const pruneUndefined = (x) => {
  if (Array.isArray(x)) return x.map(pruneUndefined);
  if (x && typeof x === 'object') { const o = {}; for (const [k, v] of Object.entries(x)) if (v !== undefined) o[k] = pruneUndefined(v); return o; }
  return x;
};

// token ผูกราคา (ราคา · MOS/upside · % เป้านักวิเคราะห์ · ตัวคูณ/ปันผล % ปัจจุบัน · ผลตอบแทนฉาก · Market Cap) — ชุดที่ข้อความตามตัวของ v2Display แทนได้
const PRICE_BOUND_TOKENS = new Set(['px', 'priceDate', 'chg', 'mcap', 'mos', 'upside', 'analyst.pct', 'yield', 'pe', 'pbv', 'ps', 'peForward', 'evEbitda', 'pffo', 'pffoForward', 'ptbv', 'scn.bear.ret', 'scn.base.ret', 'scn.bull.ret']);
// token ที่ prose.disclaimerSources แทนได้ (display-fix2): ตัวเลขของผู้เขียน/analyst ที่ไม่ขยับตามราคา
const DISC_TOKENS = new Set(['analyst.target', 'fv', 'fvLow', 'fvHigh']);
/** ช่อง prose ทั้งหมดของ doc + HTML ต้นทาง (ใช้หา E44 hits) — get/set ตรงที่ */
function proseZones(doc, src) {
  const z = [];
  // ข้อความตามตัวของ v2Display (27 ก.ย. 69 · กติกาเจ้าของข้อ 3): เฉพาะค่าผูกราคาเป็น token สด — ตัวเลขการเงินของผู้เขียน (EPS · FV · เป้า …) คงตามที่เขียน
  //   บรรทัดขา (legDescs · textLegs) = คำอธิบายวิธีประเมินของผู้เขียน — ไม่แทนแบบ "ตัวเลขเท่ากัน" (ตัวคูณเป้าหมาย/ตัวตั้งบังเอิญเท่าค่าสด) · แทนเฉพาะป้ายเจ้าของเลข (E44) + ราคาหลังคำว่าราคา
  //   ช่องอื่นของ v2Display = ไม่แทนตัวคูณแบบตัวเลขเท่ากัน (noMult)
  //   ยกเว้นตัวคูณที่ผู้เขียนกำกับว่า "ปัจจุบัน" (multPhrase — review I-2 · PG "P/E ปัจจุบัน 22.1x") = ผูกราคา → token สดเมื่อเท่าค่าที่ render ทุก byte
  const add = (field, obj, key, html) => { if (obj && typeof obj[key] === 'string') z.push({ field, obj, key, html: html == null ? obj[key] : html, ...(/^v2Display\./.test(field) ? { exactOnly: PRICE_BOUND_TOKENS, pxPhrase: true, exact: /^v2Display\.(?:legDescs|textLegs)/.test(field) ? false : undefined, noMult: true, multPhrase: true } : {}) }); };
  add('meta.sub', doc.meta, 'sub', src.sub); add('meta.priceNote', doc.meta, 'priceNote', null);
  add('metrics.hint', doc.metrics, 'hint', src.s1hint);
  for (const k of Object.keys(doc.metrics.notes || {})) add(`metrics.notes.${k}`, doc.metrics.notes, k, src.cardD[k]);
  (doc.metrics.custom || []).forEach((c, i) => add(`metrics.custom[${i}].note`, c, 'note', null));
  // ค่าการ์ด custom (Plan 4c-prep D3): tokenise เฉพาะ literal ที่เท่าค่าที่ render ทุก byte (ไม่มี hit ป้าย E44 — html '')
  // การ์ดที่คิดสดจากฐานของผู้เขียน (v2Display.custom — ค่าต้องเป็นตัวเลขล้วนให้เขียนใหม่) ไม่ tokenise (CTVA/EPD/SBUX … · 27 ก.ย. 69)
  (doc.metrics.custom || []).forEach((c, i) => { if (!(doc.v2Display && doc.v2Display.custom && doc.v2Display.custom[String(i)])) add(`metrics.custom[${i}].value`, c, 'value', ''); });
  ((doc.verdict && doc.verdict.extraCells) || []).forEach((c, i) => add(`verdict.extraCells[${i}].v`, c, 'v', null));
  ((doc.v2Display && doc.v2Display.vcells) || []).forEach((c, i) => add(`v2Display.vcells[${i}].v`, c, 'v', (src.vcells || [])[i]));
  ((doc.v2Display && doc.v2Display.legend) || []).forEach((c, i) => add(`v2Display.legend[${i}].text`, c, 'text', null));
  if (doc.v2Display && doc.v2Display.markers) for (const k of ['cur', 'fair']) add(`v2Display.markers.${k}`, doc.v2Display.markers, k, null);
  if (doc.v2Display && doc.v2Display.hints) for (const k of Object.keys(doc.v2Display.hints)) add(`v2Display.hints.${k}`, doc.v2Display.hints, k, null);
  ((doc.v2Display && doc.v2Display.textLegs) || []).forEach((t, i) => add(`v2Display.textLegs[${i}].desc`, t, 'desc', null));
  ((doc.v2Display && doc.v2Display.blocks) || []).forEach((b, i) => b.parts.forEach((pt, j) => {
    if (pt.text != null) add(`v2Display.blocks[${i}].parts[${j}].text`, pt, 'text', null);
    else pt.table.rows.forEach((r, k) => r.forEach((c, l) => add(`v2Display.blocks[${i}].parts[${j}].table.rows[${k}][${l}]`, r, l, null)));
  }));
  for (const k of Object.keys(doc.text || {})) add(`text.${k}`, doc.text, k, src.text[k]);
  // prose.disclaimerSources = อ้างอิงแหล่ง/วันที่ในอดีต — ราคา/วันที่คงเป็น literal (fix round 1 · M-2) · display-fix2: เป้า analyst / FV ของผู้เขียนเท่านั้นที่แทนเป็น token
  //   (AVAV "เป้านักวิเคราะห์เฉลี่ย $221.50" = doc.analyst.target — ค่าเดียวกันสองที่ต้องไม่แยกกันตอน UPDATE) — ช่องนี้ tokenise ด้วยชุดจำกัด (zone.only)
  for (const k of Object.keys(doc.prose || {})) if (k !== 'disclaimerSources') add(`prose.${k}`, doc.prose, k, src.prose[k]);
  if (doc.prose && typeof doc.prose.disclaimerSources === 'string') z.push({ field: 'prose.disclaimerSources', obj: doc.prose, key: 'disclaimerSources', html: src.prose.disclaimerSources == null ? doc.prose.disclaimerSources : src.prose.disclaimerSources, only: DISC_TOKENS });
  doc.legs.forEach((l, i) => add(`legs[${i}].note`, l, 'note', src.legs[i]));
  if (doc.v2Display && Array.isArray(doc.v2Display.legDescs)) doc.v2Display.legDescs.forEach((x, i) => add(`v2Display.legDescs[${i}]`, doc.v2Display.legDescs, i, src.legs[i]));
  if (doc.scenarios) {
    (doc.scenarios.cases || []).forEach((c, i) => { add(`scenarios.cases[${i}].desc`, c, 'desc', src.scnDesc[i]); add(`scenarios.cases[${i}].retNote`, c, 'retNote', (src.scnRet || [])[i]); });
    add('scenarios.note', doc.scenarios, 'note', src.scnNote); add('scenarios.hintNote', doc.scenarios, 'hintNote', src.scnHint);
    if (doc.v2Display && typeof doc.v2Display.s6Hint === 'string') add('v2Display.s6Hint', doc.v2Display, 's6Hint', src.scnHint);
  }
  doc.catalysts.forEach((x, i) => add(`catalysts[${i}]`, doc.catalysts, i, src.cat[i]));
  doc.risks.forEach((x, i) => add(`risks[${i}]`, doc.risks, i, src.risk[i]));
  return z;
}

/** ป้ายหัว §6 ของ v2 → เศษที่เป็นคำของผู้เขียน (Plan 4b Task 6b) — ตัดเฉพาะที่ template v3 พิมพ์เอง:
 *  "จากจุดเข้า <px>" · ในท่อนแรกที่มี "ฐาน" + ค่าฐาน: ป้าย driver ของ v3 + "ฐาน" + ค่าฐานตัวแรก (~token/ตัวเลข — v3 พิมพ์ค่าของมันเอง)
 *  · ท่อนท้าย "รวมปันผล" เมื่อ divIncluded (= {{rd:scnNote}}) — คำอื่นทุกคำคงไว้ตามลำดับ (ตัวคั่น • / · → •)
 *  (brief ปักไว้ ^จากจุดเข้า\s+\S+\s+•\s+.+?ฐาน\s+~\S+ — ขยายให้ครอบ "EPS ฐาน (normalized) ~$N" / "EPS ฐาน TTM $N" ที่คำผู้เขียนอยู่กลางท่อน · ไม่ขึ้นต้น "จากจุดเข้า" = คงทั้งป้าย) */
const S6_DRV = { eps: 'EPS', ffo: 'A?FFO', revenuePerShare: 'รายได้/หุ้น', bvps: 'BVPS', fcfPerShare: 'FCF/หุ้น', de: 'DE/หุ้น', fre: 'FRE/หุ้น' };
// fix round 1 (review M-1): ค่าฐานติดลบ ("~−$1.37" · "~ −$0.70" · "$−0.5") และตัวเลขเปล่าหลัง ~ — ไม่งั้นเหลือเศษ "~−" ใน hintNote
// ค่าฐานของ template = ต่อหุ้น ⇒ ตัวเลขที่ตามด้วยหน่วยยอดรวม (B/M/K · ล้าน · พันล้าน — NET "ฐาน ~$2.51B" คือรายได้รวม) ไม่ใช่ค่าฐาน
const S6_NUM = '[0-9][0-9,]*(?:\\.[0-9]+)?(?![0-9.,]|\\s*(?:[BMK](?![A-Za-z])|พันล้าน|ล้าน|bn|mn))';
const S6_BASE = new RegExp(`~?\\s*\\{\\{baseEps\\}\\}|~\\s*[−-]?\\s*(?:US\\$|\\$|฿)?\\s*[−-]?\\s*${S6_NUM}|[−-]?\\s*(?:US\\$|\\$|฿)\\s*[−-]?\\s*${S6_NUM}`);
function s6HintNote(t6, scen) {
  const t = String(t6 || '').trim();
  // หัว template = "จากจุดเข้า <px>" · ยอมรูปเทียบเท่า "จากราคาปัจจุบัน <px>" (WDAY — review M-2) ไม่งั้นทั้งประโยค template ซ้ำบนหน้า
  const m = /^จาก(?:จุดเข้า|ราคาปัจจุบัน|ราคา)\s+(?:\{\{px\}\}|[^\s•·(]+)/.exec(t);
  if (!m) return t;
  const segs = t.slice(m[0].length).split(/\s*[•·]\s*/).map((x) => x.trim());   // segs[0] = ก่อนตัวคั่นแรก (ปกติว่าง)
  // ท่อนฐาน = ท่อนแรกที่มี "ฐาน" · ตัดป้าย "<driver> ฐาน" (template) · ตัดค่าฐานเฉพาะตัวที่ตามหลัง "ฐาน ~" / "ฐาน <driver> ~" ทันที
  //  (Task 6 re-review addendum: ตัวเลขเงินอื่นในป้าย — INTC "รายได้ TTM $57.0B" · CPNG · KTOS · NET · APURE — ไม่ใช่ค่าฐานของ template ต้องคงไว้ให้เทียบได้)
  //  "ฐาน" ของ template = คำเดี่ยว หรือติดท้ายป้าย driver ("รายได้/หุ้นฐาน") — ไม่ใช่ส่วนของคำ (มัธยฐาน · สมมติฐาน · ส่วนลดฐาน)
  const lab = S6_DRV[scen.driver] || 'EPS';
  const BASE_W = `(?:${lab}\\s*ฐาน|(?<![\\u0E00-\\u0E7F])ฐาน)`;
  // ค่าฐาน = ตัวเลขต่อหุ้นที่ตามหลัง "ฐาน" (+ป้าย driver) ทันที — มี "~" หรือไม่ก็ได้ ("EPS ฐาน $2.03") · มีคำผู้เขียนคั่น = คงตัวเลขไว้
  //  "ฐาน" ที่ติดท้ายคำผู้เขียน ("EPS ปกติฐาน ~$14.84") นับเป็น template เฉพาะเมื่อตามด้วยค่าฐานทันที
  const VAL = `(?:${S6_BASE.source}|[−-]?\\s*(?:US\\$|\\$|฿)\\s*[−-]?\\s*${S6_NUM}|\\{\\{(?:baseEps|eps)\\}\\})`;
  const imm = new RegExp(`(?:${lab}\\s*)?ฐาน\\s*(?:${lab}\\s*)?${VAL}`);
  let k = segs.findIndex((x, i) => i > 0 && imm.test(x));
  if (k > 0) segs[k] = segs[k].replace(imm, ' ');
  else {
    k = segs.findIndex((x, i) => i > 0 && new RegExp(BASE_W).test(x));
    if (k > 0) segs[k] = segs[k].replace(new RegExp(BASE_W), ' ');
  }
  if (k > 0) segs[k] = segs[k].replace(/\s+/g, ' ').trim().replace(/^[:：]\s*/, '');
  if (scen.divIncluded && segs.length > 1 && segs[segs.length - 1] === 'รวมปันผล') segs.pop();
  let out = segs[0];
  segs.slice(1).forEach((x, i) => { if (!x) return; out += (i + 1 === k && !out ? '' : ' • ') + x; });
  return out.trim();
}

/** ป้ายหัว §6 ของ v2 ทั้งท่อนหลัง "จากจุดเข้า <px>" (display-fix2 — ใบที่ไม่มีฐานเดียว: template ไม่พิมพ์ส่วนฐาน) · ตัด "• รวมปันผล" ท้ายเมื่อ divIncluded (= {{rd:scnNote}}) */
function s6HintVerbatim(t6, scen) {
  const t = String(t6 || '').trim();
  const m = /^จาก(?:จุดเข้า|ราคาปัจจุบัน|ราคา)\s+(?:\{\{px\}\}|[^\s•·(]+)/.exec(t);
  let rest = (m ? t.slice(m[0].length) : t).trim();
  if (scen.divIncluded) rest = rest.replace(/\s*[•·]\s*รวมปันผล\s*$/, '');
  return rest.replace(/^·/, '•').replace(/\s+/g, ' ').trim();
}

/** ช่องข้อความตามตัวของ v2Display (prose) → [obj, key, path] */
function verbatimFields(vd) {
  const out = [];
  (vd.legDescs || []).forEach((x, i) => { if (typeof x === 'string') out.push([vd.legDescs, i, `v2Display.legDescs[${i}]`]); });
  if (typeof vd.s6Hint === 'string') out.push([vd, 's6Hint', 'v2Display.s6Hint']);
  (vd.vcells || []).forEach((c, i) => out.push([c, 'v', `v2Display.vcells[${i}].v`]));
  (vd.legend || []).forEach((c, i) => out.push([c, 'text', `v2Display.legend[${i}].text`]));
  if (vd.markers) for (const k of ['cur', 'fair']) if (typeof vd.markers[k] === 'string') out.push([vd.markers, k, `v2Display.markers.${k}`]);
  if (vd.hints) for (const k of Object.keys(vd.hints)) out.push([vd.hints, k, `v2Display.hints.${k}`]);
  (vd.textLegs || []).forEach((t, i) => out.push([t, 'desc', `v2Display.textLegs[${i}].desc`]));
  (vd.blocks || []).forEach((b, i) => b.parts.forEach((pt, j) => {
    if (pt.text != null) out.push([pt, 'text', `v2Display.blocks[${i}].parts[${j}].text`]);
    else pt.table.rows.forEach((r, k) => r.forEach((c, l) => out.push([r, l, `v2Display.blocks[${i}].parts[${j}].table.rows[${k}][${l}]`])));
  }));
  return out;
}
/** ช่องโน้ตที่ migrator carry จากโซน template (Plan 4b Task 6b) → [obj, key, path] */
function carriedNotes(doc) {
  const out = [];
  if (doc.text && typeof doc.text.chartHint === 'string') out.push([doc.text, 'chartHint', 'text.chartHint']);
  const sc = doc.scenarios;
  if (sc && typeof sc.hintNote === 'string') out.push([sc, 'hintNote', 'scenarios.hintNote']);
  if (sc) (sc.cases || []).forEach((c, i) => { if (c && typeof c.retNote === 'string') out.push([c, 'retNote', `scenarios.cases[${i}].retNote`]); });
  return out;
}

// ── หลัก ──
/** ช่องข้อความที่ parser ถอดแท็กแล้ว (PV.text) ยังค้าง entity ชื่อ (&mdash; &divide; &bull;…) — ถอดให้ครบก่อนเก็บ ไม่งั้น render escape ซ้ำเป็น "&amp;mdash;" (fix round 3 · B-1)
 *  คืนสำเนา (ไม่แก้ parsed ของผู้เรียก) · ช่อง *Html ผ่าน MP.htmlToProse ที่ถอดครบอยู่แล้ว */
function decodeParsed(parsed) {
  const d = (x) => (typeof x === 'string' ? MP.decode(x) : x);
  return {
    ...parsed,
    tags: (parsed.tags || []).map(d),
    s1cards: (parsed.s1cards || []).map((c) => ({ ...c, k: d(c.k), v: d(c.v), d: d(c.d) })),
    legs: (parsed.legs || []).map((l) => ({ ...l, mname: d(l.mname), mdesc: d(l.mdesc), mval: d(l.mval) })),
    s6cols: (parsed.s6cols || []).map((c) => ({ ...c, top: c.top && c.top.map(d), lis: c.lis.map((x) => [d(x[0]), d(x[1]), x[2]]) })),
  };
}
const txt = (h) => MP.decode(PV.text(h || ''));

function assemble(parsed0, ctx) {
  const H = [], D = [], F = [];
  ctx = ctx || {};
  // ใบ migrate (27 ก.ย. 69): บล็อกที่ผู้เขียนแทรกนอกโครง template (กล่องหมายเหตุ · ตารางงบ · การ์ดวินิจฉัย · หมวดเสริมที่ไม่ใช่ตารางเดียว) → v2Display.blocks
  //   parser อ่านหน้าที่ตัดบล็อกออกแล้ว (ย่อหน้าในบล็อกไม่ไปปนกับ prose ของหมวด)
  let blocks = [];
  if (ctx.headUpdated && parsed0 && parsed0.html && parsed0.rd) {
    const rs = RSD.residualOf(parsed0.sym, parsed0.html);
    if (rs.blocks.length) { blocks = rs.blocks; parsed0 = { ...PV.parseV2(parsed0.sym, rs.html), html: parsed0.html }; F.push(`author blocks outside the template carried verbatim → v2Display.blocks ×${blocks.length} (after ${blocks.map((b) => 's' + b.after).join(',')})`); }
  }
  const parsed = parsed0 && parsed0.rd ? decodeParsed(parsed0) : parsed0;
  if (!parsed.rd || !parsed.rd.values) return { doc: null, notes: { H: ['report-data unreadable'], D, F }, meta: {} };
  const v = parsed.rd.values, sm = parsed.sm || {};
  const currency = sm.currency, region = currency === 'THB' ? 'TH' : 'US';
  const doc = { v: 3, symbol: parsed.sym, currency, region, dateEra: v.dateEra };
  if (parsed.fd && parsed.fd.era && parsed.fd.era !== v.dateEra) H.push(`era mismatch footer ${parsed.fd.era} ≠ values.dateEra ${v.dateEra}`);
  const mo = metaOf(parsed, ctx, H, F);
  doc.meta = mo.meta;

  // fundamentals ก่อนขา (ruling 1) — values ชนะ · การ์ด · แล้ว eps จากฐานขา pe แรกเมื่อยังไม่มี (two-pass)
  const cf = MC.cardFund(parsed, {});
  F.push(...cf.F);   // Plan 4c-prep: FY หลายงวด = เก็บงวดล่าสุด + F (cards.js) — ไม่ใช่ H อีกต่อไป
  // range 52 สัปดาห์: px-meta ก่อน · ไม่มีแล้วการ์ด "52 สัปดาห์" ที่พิมพ์ครบคู่ (ตัวเลขของผู้เขียน · cron เขียนทับตามรอบ)
  let range52w = mo.range52w;
  if (!range52w) {
    const rc = parsed.s1cards.find((c) => MC.keyOf(c.k) === 'range52w');
    const m = rc && /(?:US\$|\$|฿)\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*[–—-]\s*(?:US\$|\$|฿)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/.exec(rc.v);
    if (m) { const lo = parseFloat(m[1].replace(/,/g, '')), hi = parseFloat(m[2].replace(/,/g, '')); if (lo > 0 && hi >= lo) { range52w = { lo, hi }; F.push('market.range52w from the 52-week card (px-meta has none)'); } }
  }
  doc.market = marketOf(parsed, range52w);
  const fo = fundOf(parsed, cf);
  let fund = fo.f;
  const srcs = fo.src;
  // Plan 4c-prep (spec §3.7 ก): AFFO / Core FFO ที่ผู้เขียนใช้ทุกจุดตรงกัน → ffoBasis (ป้ายการ์ด/ขา/ฉากของ v3 พิมพ์คำเดียวกัน)
  const fb = ffoBasisOf(parsed);
  if (fb && fb !== 'ffo') { fund = { ...fund, ffoBasis: fb }; F.push(`fundamentals.ffoBasis ${fb} from the author's wording`); }
  // B-2 (fix round 3): ใบ v2 แสดง dividend yield (stock-meta) แต่ไม่มี dps ที่พิมพ์ — dps = yield × ราคาใน stock-meta (ค่าที่ v2 render ออกมาเอง) ⇒ การ์ด/sm.dividendYield ของ v3 เท่าเดิม
  if (fund.dps == null && isNum(sm.dividendYield) && sm.dividendYield >= 0) {
    const pxY = isNum(sm.price) && sm.price > 0 ? sm.price : v.px;
    fund = { ...fund, dps: +(sm.dividendYield * pxY / 100).toPrecision(6) }; srcs.dps = 'stock-meta dividendYield × price';
    F.push(`fundamentals.dps ${fund.dps} derived from stock-meta dividendYield ${sm.dividendYield}% × ${pxY} (no printed dps)`);
  }
  // ใบ migrate (meta.migratedFrom): คำอธิบายขาของผู้เขียนตามตัว (v2Display.legDescs) แทนสูตร+ป้ายของ template
  const verbatim = !!(doc.meta && doc.meta.migratedFrom);
  let pass = legsOf(parsed, fund, currency, { verbatim });
  if (fund.eps == null && pass.epsBase) { fund = { ...fund, eps: pass.epsBase.v }; srcs.eps = 'first pe leg base'; srcs.epsLabel = pass.epsBase.label; }
  if (fund.epsForward == null && pass.fwdBase) { fund = { ...fund, epsForward: pass.fwdBase.v }; srcs.epsForward = `leg ${pass.fwdBase.n} base`; F.push(`fundamentals.epsForward ${pass.fwdBase.v} from leg ${pass.fwdBase.n} base`); }
  if (fund.eps != null) fund.epsBasis = epsBasisOf(srcs.eps === 'first pe leg base' ? srcs.epsLabel : (cf.src.epsLabel || (parsed.legs.find((l) => /P\s*\/\s*E/i.test(l.mname)) || {}).mdesc), region);
  doc.fundamentals = fund;
  pass = legsOf(parsed, doc.fundamentals, currency, { verbatim });   // pass 2 บน object เดียวกับ doc.fundamentals
  H.push(...pass.H); F.push(...pass.F);
  if (parsed.legBlocks > parsed.legs.length) F.push(`${parsed.legBlocks - parsed.legs.length} empty leg shell(s) dropped`);
  doc.legs = pass.legs;
  F.push(...guardLegs(doc, pass.meta, { verbatim }));
  if (verbatim && pass.textLegs.length) doc.v2Display = { ...(doc.v2Display || {}), textLegs: pass.textLegs };
  if (verbatim && doc.legs.length) {
    doc.v2Display = { ...(doc.v2Display || {}), legDescs: pass.meta.map((m) => MP.htmlToProse(m.mdescHtml || '')) };
    F.push(`legs: the author's .mdesc lines carried verbatim → v2Display.legDescs ×${doc.legs.length}`);
  }
  doc.fvWeights = null;
  const wk = weightsOf(doc, parsed.rd.fv, H, D, F);
  // gate v3 ที่ assemble เห็นล่วงหน้าได้ (test/check-v3.js): E17 ≥2 ขา fv · E52 ขา declared sotp/nav ต้องมีตาราง extras (v2 ไม่มีตาราง)
  const nFv = doc.legs.filter((l) => l.role !== 'context').length;
  if (nFv < 2) H.push(`fv legs ${nFv} < 2 (E17)`);
  doc.legs.forEach((l, i) => { if (l.method === 'declared' && ['sotp', 'nav'].includes(l.inputs.basis)) H.push(`leg ${i + 1} declared ${l.inputs.basis} has no extras table (E52)`); });

  // metrics (รอบแรกด้วย view เทียม — render check/notes จริงหลัง compute)
  doc.analyst = analystOf(parsed, F, H);
  // Plan 4c-prep D4: vcell ของผู้เขียนนอก template หมวด 8 → verdict.extraCells
  const vcs = verbatim ? vcellsOf(parsed) : [];
  if (vcs.length) { doc.v2Display = { ...(doc.v2Display || {}), vcells: vcs }; F.push(`s8 vcells carried verbatim → v2Display.vcells ×${vcs.length}`); }
  else {
    const xc = extraCellsOf(parsed);
    H.push(...xc.H);
    if (xc.cells) { doc.verdict = { extraCells: xc.cells }; F.push(`s8 extra vcells → verdict.extraCells ×${xc.cells.length}`); }
  }
  const cardOpts = { currency, market: doc.market, analyst: doc.analyst, legs: doc.legs, force: new Map() };
  const setMetrics = (mc) => {
    let custom = mc.custom, cards = mc.cards;
    const cap = S.customCap(doc);   // Plan 4c-prep D5 (spec §3.7 ง): 8 เมื่อมี meta.migratedFrom (metaOf ตั้งไว้ก่อนแล้ว) · ไม่งั้น 4
    mc.overflow = custom.length > cap ? `custom cards ${custom.length} > ${cap} — dropped ${custom.slice(cap).map((c) => `"${c.label}"`).join(', ')}` : null;
    if (custom.length > cap) {
      const keep = new Set(custom.slice(0, cap).map((_, i) => `custom:${i}`));
      cards = cards.filter((c) => typeof c !== 'string' || !/^custom:/.test(c) || keep.has(c)); custom = custom.slice(0, cap);
    }
    doc.metrics = { cards, custom: custom.length ? custom : undefined, notes: Object.keys(mc.notes).length ? mc.notes : undefined };
    if (parsed.s1hint) doc.metrics.hint = MP.htmlToProse(parsed.s1hint) || undefined;
    return mc;
  };
  let mc = setMetrics(MC.mapCards(parsed, doc.fundamentals, cardOpts));

  const scn = MS.scenarios(parsed, doc.fundamentals, doc.legs, { verbatim });
  H.push(...scn.H); D.push(...scn.D); F.push(...scn.F);
  doc.scenarios = scn.scenarios || undefined;
  // display-fix2: เซลล์หมวด 6 ของผู้เขียน (v2Display.s6 + targets) — ต้องอยู่ก่อน compute (ฉากที่ไม่มี growth/ตัวคูณ คิดเป้าจากสูตรไม่ได้) · ใบ migrate เท่านั้น
  if (scn.meta.display) {
    if (doc.meta && doc.meta.migratedFrom) doc.v2Display = { ...(doc.v2Display || {}), ...scn.meta.display };
    else H.push(`scenarios: the author's cells need meta.migratedFrom (v2Display is migrated-only)`);
  }
  // §6 hint (Plan 4b Task 6b) → scenarios.hintNote = คำของผู้เขียนที่เหลือหลังตัดส่วนที่ template v3 พิมพ์เอง (s6HintNote)
  let s6hintSrc = '';
  if (verbatim && doc.scenarios && parsed.s6hint && MP.htmlToProse(String(parsed.s6hint).replace(/\{\{rd:scnNote\}\}/g, ' ')).trim()) {
    // ใบ migrate (27 ก.ย. 69): ป้ายหัว §6 ของผู้เขียนทั้งป้ายตามตัว (v2Display.s6Hint) — ราคาจุดเข้าเป็น token สด {{px}} · "รวมปันผล" ของ {{rd:scnNote}} = ข้อความที่หน้า v2 แสดง
    const sc = doc.scenarios;
    let h = MP.htmlToProse(String(parsed.s6hint).replace(/\{\{rd:scnNote\}\}/g, sc.divIncluded ? ' • รวมปันผล' : ' '));
    h = h.replace(/^(จาก(?:จุดเข้า|ราคาปัจจุบัน|ราคา)\s+)(?:\{\{px\}\}|[^\s•·(]+)/, '$1{{px}}').replace(/\s+/g, ' ').trim();
    doc.v2Display = { ...(doc.v2Display || {}), s6Hint: h };
    s6hintSrc = parsed.s6hint;
    F.push(`scenarios hint carried verbatim → v2Display.s6Hint "${h}"`);
  } else if (doc.scenarios && parsed.s6hint) {
    const raw6 = String(parsed.s6hint).replace(/\{\{rd:scnNote\}\}/g, ' ');
    // เซลล์ของผู้เขียนทุกคอลัมน์ + ไม่มี baseOverride = template ไม่พิมพ์ "<driver> ฐาน ~ค่า" (ไม่มีฐานเดียว — compute start = null) ⇒ คำผู้เขียนทั้งท่อน (display-fix2 · AMZN "• EPS ฐาน (normalized) ~$7.4")
    const rest = doc.v2Display && doc.v2Display.noBase ? s6HintVerbatim(MP.htmlToProse(raw6), doc.scenarios) : s6HintNote(MP.htmlToProse(raw6), doc.scenarios);
    const clash = rest ? MS.divClash(rest, doc.scenarios.divIncluded) : null;
    if (clash) H.push(`scenarios hint "${rest}" not carried — dividend claim in the note contradicts divIncluded (${clash})`);
    else if (rest) { doc.scenarios.hintNote = rest; s6hintSrc = raw6; F.push(`scenarios hint kept → scenarios.hintNote "${rest}"`); }
  }
  // prose / text
  const s2 = parsed.byN[2], s3 = parsed.byN[3], s4 = parsed.byN[4], s5 = parsed.byN[5];
  const firstLeg = s3 ? s3.body.search(/class="vmethod"/) : -1;
  const s3p = s3 ? parasOf(s3.body) : [];
  const before = s3p.filter((p) => firstLeg >= 0 && p.at < firstLeg).map((p) => p.html), after = s3p.filter((p) => firstLeg < 0 || p.at > firstLeg).map((p) => p.html);
  const unknownTok = [];
  const pr = (h) => MP.htmlToProse(h, unknownTok);
  const zone = parsed.s8 && parsed.s8.zone;
  const strategy = zone ? pr(zone).replace(/^\s*(?:[\p{Extended_Pictographic}️‍]\s*)*(?:<b>\s*กลยุทธ์\s*:?\s*<\/b>\s*:?|กลยุทธ์\s*:)\s*/u, '') : '';
  const discP = pr(parsed.disc);
  // คำเตือน (fix round 3 · B-4): template = "<b>คำเตือน:</b> … <b>ไม่ใช่คำแนะนำให้ซื้อหรือขายหลักทรัพย์</b> ตัวเลข valuation … โดยเฉพาะ{assump} ราคาหุ้นมีความผันผวนสูง … ก่อนตัดสินใจ • {sources}"
  //  แยกตามโครง: ส่วนกลาง = หลังประโยคนำ (ไม่ใช่คำแนะนำ…) ถึง "ก่อนตัดสินใจ" · ตัดหัว/ท้ายเฉพาะเมื่อตรง template เป๊ะ — ผู้เขียนเขียนใหม่ = เก็บทั้งประโยคใน disclaimerAssump (คำไม่หาย)
  const LEAD = 'ไม่ใช่คำแนะนำให้ซื้อหรือขายหลักทรัพย์', DHEAD = 'ตัวเลข valuation อิงสมมติฐานที่อาจคลาดเคลื่อน โดยเฉพาะ', DTAIL = 'ราคาหุ้นมีความผันผวนสูง ผู้ลงทุนควรศึกษาข้อมูลเพิ่มเติมและพิจารณาความเสี่ยงของตนเองก่อนตัดสินใจ';
  const leadAt = discP.indexOf(LEAD);
  let midStart = leadAt >= 0 ? leadAt + LEAD.length : 0;
  { const m = /^\s*<\/b>\s*/.exec(discP.slice(midStart)); if (m) midStart += m[0].length; }
  const decideAt = discP.indexOf('ก่อนตัดสินใจ', midStart);
  const midEnd = decideAt >= 0 ? decideAt + 'ก่อนตัดสินใจ'.length : -1;
  let disclaimerSources, assumpBody;
  if (midEnd >= 0) {
    // แหล่งที่มา = ทุกอย่างหลัง "ก่อนตัดสินใจ" (ตัดตัวคั่นนำหน้า) · ไม่มีเลย = ท่อนสุดท้ายหลังตัวคั่นในส่วนกลาง (ย้ายตำแหน่ง ไม่ทิ้งคำ)
    disclaimerSources = discP.slice(midEnd).replace(/^[\s•·]+/, '').trim();
    assumpBody = discP.slice(midStart, midEnd).trim();
    if (!disclaimerSources) {
      const all = [...assumpBody.matchAll(/[•·]/g)], last = all[all.length - 1];
      if (last) { disclaimerSources = assumpBody.slice(last.index + 1).trim(); assumpBody = assumpBody.slice(0, last.index).trim(); F.push('disclaimer has no sources after "ก่อนตัดสินใจ" — its last bullet moved to prose.disclaimerSources'); }
    }
  } else {
    const all = [...discP.matchAll(/[•·]/g)], sep = all.find((m) => m.index >= midStart) ? all[all.length - 1] : null;
    disclaimerSources = sep ? discP.slice(sep.index + 1).trim() : '';
    assumpBody = discP.slice(midStart, sep ? sep.index : discP.length).trim();
  }
  let reworded = false;
  if (assumpBody.startsWith(DHEAD)) assumpBody = assumpBody.slice(DHEAD.length).trim(); else if (assumpBody) reworded = true;
  if (assumpBody.endsWith(DTAIL)) assumpBody = assumpBody.slice(0, -DTAIL.length).trim(); else if (assumpBody) reworded = true;
  if (reworded) F.push('disclaimer reworded by the author — the whole sentence kept in text.disclaimerAssump (template wording around it is added, not lost)');
  const txtOf = (b) => { const m = /<div class="txt">([\s\S]*?)<\/div>/.exec(b || ''); return m ? m[1] : ''; };
  const proseSrc = {
    chart: s2 ? parasOf(s2.body).map((p) => p.html).join('<br>') : '',
    valuation: after.join('<br>'),
    gauge: s4 ? parasOf(s4.body).map((p) => p.html).join('<br>') : '',
    mos: s5 ? txtOf(s5.body) : '',
    // ทุกย่อหน้าของ verdict (เดิม .p = ย่อหน้าแรกเท่านั้น — AEM ย่อหน้าที่สองหาย · 27 ก.ย. 69)
    verdictHeadline: parsed.s8 ? parsed.s8.h2 || '' : '', verdictBody: parsed.s8 ? (parsed.s8.ps && parsed.s8.ps.length ? parsed.s8.ps.join(' ') : parsed.s8.p || '') : '',
    strategy: zone || '', disclaimerSources: parsed.disc || '',
  };
  doc.prose = {
    chart: s2 ? joinProse(parasOf(s2.body).map((p) => p.html)) : '',
    valuation: joinProse(after), gauge: s4 ? joinProse(parasOf(s4.body).map((p) => p.html)) : '',
    mos: pr(proseSrc.mos), verdictHeadline: pr(proseSrc.verdictHeadline),
    verdictBody: parsed.s8 && parsed.s8.ps && parsed.s8.ps.length ? parsed.s8.ps.map((x) => pr(x)).filter(Boolean).join('<br>') : pr(proseSrc.verdictBody),
    strategy, disclaimerSources,
  };
  for (const [k, x] of Object.entries(doc.prose)) if (!x) H.push(`prose.${k} empty in v2`);
  const text = {};
  const s3hint = parsed.s3hint ? pr(parsed.s3hint) : '';
  let longHint = '';
  if (s3hint && s3hint !== generatedValHint(doc)) {
    // ป้ายหัว §3 ยาวเกิน 80 (schema) — ย้ายทั้งข้อความไปต้น valIntro (คำไม่หาย) แล้วให้ template สร้างป้ายเอง
    if (s3hint.length > 80) { longHint = s3hint; F.push(`valHint ${s3hint.length} chars > 80 — moved to text.valIntro`); } else text.valHint = s3hint;
  }
  if (before.length || longHint) text.valIntro = [longHint, joinProse(before)].filter(Boolean).join('<br>');
  if (parsed.s1paras.length) text.metricsNote = joinProse(parsed.s1paras);
  // §2 hint (Plan 4b Task 6b): template พิมพ์ "โดยประมาณ" เอง — เศษหลังคำนั้น (หรือทั้งป้ายถ้าผู้เขียนเขียนใหม่) → text.chartHint
  const s2t = parsed.s2hint ? pr(parsed.s2hint).replace(/^โดยประมาณ\s*/, '').trim() : '';
  if (s2t) { text.chartHint = s2t; F.push(`chart hint kept → text.chartHint "${s2t}"`); }
  // Plan 4c-prep D4: เศษ legend หมวด 2 (นอกป้าย skeleton) → text.legendNote
  const lg = verbatim ? legendOf(parsed) : [];
  if (lg.length) { doc.v2Display = { ...(doc.v2Display || {}), legend: lg }; F.push(`legend carried verbatim → v2Display.legend ×${lg.length}`); }
  const ln = lg.length ? null : legendNoteOf(parsed, parsed.sym);
  const lnBad = ln ? legendResidueBad(ln) : null;
  if (lnBad) H.push(`legend annotation "${ln}" not carried — ${lnBad} repeats/contradicts the template legend`);
  else if (ln && ln.length <= 80) { text.legendNote = MP.htmlToProse(ln); F.push(`legend annotation → text.legendNote "${ln}"`); } else if (ln) H.push(`legend annotation ${ln.length} > 80 chars — not carried`);
  if (assumpBody && assumpBody !== TEMPLATE_ASSUMP) text.disclaimerAssump = ' ' + assumpBody;
  if (verbatim && blocks.length) doc.v2Display = { ...(doc.v2Display || {}), blocks };
  if (verbatim && s4) {
    // ป้ายหมุดเกจหมวด 4 ที่ผู้เขียนเขียนต่างจาก template ("ปัจจุบัน {{rd:px}}" · "เหมาะสม {{rd:fv}}") → v2Display.markers (27 ก.ย. 69 · FANG/MPC)
    const lab = (id) => { const m = new RegExp(`id="${id}"><div class="lab"[^>]*>([\\s\\S]*?)</div>`).exec(s4.body); return m ? MP.htmlToProse(m[1]) : null; };
    const mk = {}; const c = lab('mCur'), f = lab('mFair');
    if (c != null && c !== 'ปัจจุบัน {{px}}') mk.cur = c;
    if (f != null && f !== 'เหมาะสม {{fv}}') mk.fair = f;
    if (Object.keys(mk).length) { doc.v2Display = { ...(doc.v2Display || {}), markers: mk }; F.push(`gauge marker labels carried verbatim → v2Display.markers ${JSON.stringify(mk)}`); }
  }
  if (verbatim) {
    const hs = {};
    for (const n of [4, 5, 7, 8]) { const h = parsed.byN && parsed.byN[n] && parsed.byN[n].hint; const t = h ? MP.htmlToProse(h) : ''; if (t) hs[String(n)] = t; }
    if (Object.keys(hs).length) { doc.v2Display = { ...(doc.v2Display || {}), hints: hs }; F.push(`section hints carried verbatim → v2Display.hints ${JSON.stringify(hs)}`); }
  }
  if (verbatim) { const tt = titlesOf(parsed, doc.scenarios ? doc.scenarios.years : 3); if (Object.keys(tt).length) { doc.v2Display = { ...(doc.v2Display || {}), titles: tt }; F.push(`section titles carried verbatim → v2Display.titles ${JSON.stringify(tt)}`); } }
  for (const k of Object.keys(text)) if (!text[k]) delete text[k];
  doc.text = Object.keys(text).length ? text : undefined;
  doc.catalysts = parsed.catalysts.map((x) => pr(x)).filter(Boolean);
  doc.risks = parsed.risks.map((x) => pr(x)).filter(Boolean);
  if (doc.catalysts.length < 3 || doc.catalysts.length > 8) H.push(`catalysts ${doc.catalysts.length} outside 3–8`);
  if (doc.risks.length < 3 || doc.risks.length > 8) H.push(`risks ${doc.risks.length} outside 3–8`);
  doc.extras = extrasOf(parsed, H);

  // ── compute (view) → render check การ์ด · notes จริง · custom ผูกราคา · ราคาเป้าฉาก · tokenise ──
  const order = ['v', 'symbol', 'currency', 'region', 'dateEra', 'meta', 'market', 'fundamentals', 'legs', 'fvWeights', 'metrics', 'scenarios', 'analyst', 'verdict', 'prose', 'text', 'catalysts', 'risks', 'extras', 'v2Display'];
  const tidy = () => { const o = {}; for (const k of order) if (doc[k] !== undefined) o[k] = doc[k]; return pruneUndefined(o); };
  let out = tidy();
  let view = null;
  const tryCompute = () => { const errs = S.validate(out); if (errs.length) return { errs }; try { return { view: C.compute(out, { seeds: ctx.seeds }) }; } catch (e) { return { err: e }; } };
  for (let round = 0; round < 4; round++) {
    const r = tryCompute();
    if (!r.view) {
      if (r.errs) for (const e of r.errs.slice(0, 8)) H.push(`schema ${e.path}: ${e.msg}`);
      else H.push(`compute: ${String(r.err && r.err.message).split('\n')[0]}`);
      break;
    }
    // render ทุกการ์ดแคตตาล็อกบน view จริง — ตัวที่ render ไม่ได้ → custom (ข้อความเดิม) แล้วคิดใหม่ · notes ใช้ .d ของ template บน view จริง
    let changed = false;
    for (const m of mc.meta) {
      if (!m.key) continue;
      try { K.renderCard(m.key, r.view); } catch (e) { cardOpts.force.set(m.i, `render: ${String(e.message).split('\n')[0].slice(0, 80)}`); changed = true; }
    }
    cardOpts.view = r.view;
    mc = setMetrics(MC.mapCards(parsed, doc.fundamentals, cardOpts));
    out = tidy();
    if (!changed) { const r2 = tryCompute(); view = r2.view || null; if (!view) H.push(r2.errs ? `schema ${r2.errs[0].path}: ${r2.errs[0].msg}` : `compute: ${String(r2.err.message).split('\n')[0]}`); break; }
  }
  H.push(...mc.H); D.push(...mc.D); F.push(...mc.F);
  if (mc.overflow) H.push(mc.overflow);
  // {{rd:X}} ที่ไม่มีคู่ v3 (htmlToProse ปล่อยค้างไว้) — ทุกช่องข้อความ ไม่ใช่แค่ช่องที่ผ่าน pr()
  const rdLeft = new Set(unknownTok);
  for (const { text: t } of S.stringLeaves(out, '', [])) for (const m of t.matchAll(/\{\{rd:([A-Za-z0-9]+)\}\}/g)) rdLeft.add(m[1]);
  for (const k of rdLeft) H.push(`unknown rd token {{rd:${k}}}`);

  const src = {
    sub: parsed.sub, s1hint: parsed.s1hint,
    cardD: Object.fromEntries(mc.meta.filter((m) => m.key).map((m) => [m.key, parsed.s1cards[m.i].dHtml])),
    // hit ของ E44 ต้องมาจากช่วงต้นทางของช่องนั้นเอง (M-2) — disclaimerAssump = ช่วง "โดยเฉพาะ … ราคาหุ้นมีความผันผวน" ของ disc ดิบ
    text: { chartHint: parsed.s2hint, valHint: parsed.s3hint, valIntro: [longHint ? parsed.s3hint : '', before.join(' ')].join(' '), metricsNote: parsed.s1paras.join(' '),
      disclaimerAssump: (() => { const d = String(parsed.disc || ''), a = d.indexOf(LEAD), b = d.indexOf('ก่อนตัดสินใจ', Math.max(0, a)); return a >= 0 && b > a ? d.slice(a + LEAD.length, b) : ''; })() },
    prose: proseSrc, legs: pass.meta.map((m) => m.mdescHtml),
    scnDesc: parsed.s6cols.map((c) => { const li = c.lis.find((x) => /สถานการณ์/.test(x[0])); return li ? li[2] : ''; }),
    vcells: ((parsed.s8 && parsed.s8.vcells) || []).map((x) => `${x[0]} ${x[1]}`),   // ป้าย .k นำหน้า = ป้ายเจ้าของตัวเลขของ E44 ("เป้า… $1,513 (+40%)")
    scnNote: parsed.s6paras.join(' '), scnHint: s6hintSrc, scnRet: parsed.s6cols.map((c) => c.retHtml || ''), cat: parsed.catalysts, risk: parsed.risks,
  };
  let tokens = 0;
  // display-fix (เจ้าของ 26 ก.ย. 69): ตัวเลขของผู้เขียนที่ v3 คิดได้ไม่เท่า → v2Display (ใบ migrate เท่านั้น — ต้องมี meta.migratedFrom)
  //   ก่อน tokenise: token ของ prose ต้องเทียบกับตัวเลขที่หน้า v3 จะแสดงจริง (FV/เป้าของผู้เขียน)
  let display = null;
  if (view) {
    const dx = DS.v2DisplayOf({ parsed, raw: parsed.html, doc: out, view, legMeta: pass.meta, cardMeta: mc.meta, scnMeta: scn.meta });
    if (dx.v2Display && !(out.meta && out.meta.migratedFrom)) F.push(`v2Display not carried (no meta.migratedFrom): ${dx.notes.join(' · ')}`);
    else if (dx.v2Display) {
      const prev = out;
      // เซลล์หมวด 6 ของผู้เขียน (ตั้งก่อน compute — display-fix2) คงอยู่ · targets: ค่าที่ display พบต่าง > ค่าที่พกไว้ (รายช่อง)
      const base = out.v2Display || {};
      const merged = { ...base, ...dx.v2Display };
      if (base.targets && dx.v2Display.targets) merged.targets = base.targets.map((t, i) => (dx.v2Display.targets[i] != null ? dx.v2Display.targets[i] : t));
      else if (base.targets) merged.targets = base.targets;
      out = { ...out, v2Display: merged };
      if (dx.v2Display.cards && out.metrics.notes) {
        const notes = { ...out.metrics.notes };
        for (const k of Object.keys(dx.v2Display.cards)) delete notes[k];
        out.metrics = { ...out.metrics, notes: Object.keys(notes).length ? notes : undefined };
        out = pruneUndefined(out);
      }
      // ช่อง .ret ทั้งช่องเป็นข้อความของหน้า v2 — โน้ต retNote ที่แยกไว้อยู่ในข้อความนั้นแล้ว
      if (dx.v2Display.rets && out.scenarios) out = { ...out, scenarios: { ...out.scenarios, cases: out.scenarios.cases.map(({ retNote, ...c }) => c) } };
      // ฐานปันผลของผลตอบแทนฉาก = ฐานที่ cron v2 ใช้พิมพ์ข้อความนั้น (หน้า v2 ไม่มี scnBasis — migrator เดาจากป้าย "รวมปันผล" ได้คนละฐาน · UNP)
      const rt = dx.v2Display.rets;
      if (rt && out.scenarios && out.scenarios.divIncluded !== rt.div && (!rt.div || out.scenarios.cases.every((c) => c.divCum != null))) {
        F.push(`scenarios.divIncluded ${out.scenarios.divIncluded} → ${rt.div} (the basis the v2 cron printed the returns on)`);
        out = { ...out, scenarios: { ...out.scenarios, divIncluded: rt.div } };
      }
      const r = tryCompute();
      if (r.view) { view = r.view; display = dx; F.push(...dx.notes.map((x) => `v2Display: ${x}`)); }
      else { out = prev; H.push(`v2Display rejected — ${r.errs ? `${r.errs[0].path}: ${r.errs[0].msg}` : String(r.err && r.err.message).split('\n')[0]}`); }
    } else F.push(...dx.notes.map((x) => `v2Display: ${x}`));
  }
  if (view) {
    D.push(...MS.tgtCheck(parsed, view));
    // Plan 4c-prep D3: โน้ต .ret ที่มีตัวเลข % (pending จาก scenarios) — เท่าผลตอบแทนรวม v3 ภายในการปัด = พาคำ (ไม่พาตัวเลข) · ไม่งั้น H เดิม
    //  (ก่อน tokenise → retNote ที่เพิ่มผ่าน tokenise + C.compute ข้างล่างเหมือนช่องอื่น)
    const rr = MS.retResolve(scn.meta.retPending, view);
    H.push(...rr.H);
    if (!(out.v2Display && out.v2Display.rets)) for (const { i, note } of rr.set) { if (note && out.scenarios) out.scenarios.cases[i].retNote = note; F.push(`scenarios.cases[${i}] numeric .ret = v3 total → carried without the number`); }
    const apxStale = [];
    const fd = require('../queue/footer-date.js').footerDate(parsed.html || '');
    // ขอบเขตเดียวกับ E44 (check-reports): ใบวิเคราะห์ ≥ SINCE · เฉพาะ literal ที่ผู้เขียนพิมพ์ในต้นฉบับ v2 (ไม่ใช่ค่าที่ token {{rd:…}} render ออกมา —
    //   TMUS "ราคาปัจจุบัน–{{rd:mos20}}" ห้ามกลายเป็น {{px}}) → ชุด "token|ข้อความ"
    const e44 = fd && fd.iso >= RV.PROSE_TOKEN_SINCE ? new Set(RV.proseBoundHits(parsed.html || '', view.d).map((h) => `${h.token}|${h.text}`)) : null;
    for (const z of proseZones(out, src)) {
      const hits = z.html ? RV.proseBoundHits(`<p>${z.html}</p>`, view.d) : [];
      const r = MP.tokenise(z.obj[z.key], view, hits, z.field, { e44, only: z.only, pxPhrase: z.pxPhrase != null ? z.pxPhrase : !z.only && /^prose\./.test(z.field), exact: z.exact, exactOnly: z.exactOnly, noMult: z.noMult, multPhrase: z.multPhrase });
      z.obj[z.key] = r.text; D.push(...r.D); F.push(...(r.F || [])); tokens += r.n;
      apxStale.push(...MP.staleCopies(r.text, ctx.analysisPx, view.d));
    }
    if (tokens) F.push(`prose literals → tokens ×${tokens}`);
    // fix round 1 (ruling · minor): ช่อง verdict.extraCells ที่ยังมี literal ผูกราคาหลัง tokenise (เงิน · % · กรอบ 52 สัปดาห์ — SMPC yield · KYCCF/TKC)
    //  = ค่าที่ cron แก้บนใบ v3 ไม่ได้ (ค้างเงียบ) ⇒ ไม่พก + H (fail closed) · token {{…}} = render ค่าสด (ผ่าน)
    if (out.verdict && out.verdict.extraCells) {
      const keep = out.verdict.extraCells.filter((c) => {
        const lit = String(c.v).replace(/\{\{[^{}]*\}\}/g, ' ');
        // + ตัวคูณ "N x" / "N เท่า" (VRANDA "9.5 เท่า" = ตัวคูณปัจจุบัน ผูกราคา · fix round 2)
        if (/(?:US\$|\$|฿)\s*[0-9]|[0-9]\s*%|[0-9]\s*(?:x(?![A-Za-z])|เท่า)|52\s*(?:สัปดาห์|week|wk)/i.test(lit + ' ' + c.k)) { H.push(`verdict.extraCells "${c.k}" holds a price-bound literal ("${c.v}") that cannot be tokenised — not carried`); return false; }
        return true;
      });
      if (keep.length) out.verdict.extraCells = keep; else delete out.verdict;
    }
    // custom ที่ยังมี literal ผูกราคาหลัง tokenise (ไม่เท่าค่าที่ render ทุก byte) = ต้องให้คนตัดสิน · token {{pe}} ฯลฯ = รูปที่อนุมัติ (render ค่าสด) — Plan 4c-prep D3
    { const pb = P3.priceBound(view);
      (out.metrics.custom || []).forEach((c, i) => {
        if (out.v2Display && out.v2Display.custom && out.v2Display.custom[String(i)]) return;   // คิดสดจากฐานของผู้เขียน (render liveCardValue)
        const lit = MP.CAND.some(({ kind, re }) => { const R = re(); let m; while ((m = R.exec(c.value))) { const l = m[0].trim(); if (pb.some((b) => b.kind === kind && MP.bare(l) === MP.bare(b.shown))) return true; } return false; });
        if (lit) H.push(`price-bound custom card "${c.label}"`);
      }); }
    if (apxStale.length) D.push(`prose stale copies ×${apxStale.length} (${[...new Set(apxStale.map((x) => x.why))].join(',')})`);
    const errs = S.validate(out);
    if (errs.length) for (const e of errs.slice(0, 8)) H.push(`schema(after tokenise) ${e.path}: ${e.msg}`);
    else { try { view = C.compute(out, { seeds: ctx.seeds }); } catch (e) { H.push(`compute(after tokenise): ${String(e.message).split('\n')[0]}`); view = null; } }
    // fix round 1 (review I-3): โน้ตที่ carry มา (chartHint · hintNote · retNote) ต้อง render ได้บน view จริง — token ที่ view ไม่มีค่า
    //  (IFF: driver revenuePerShare แต่ hint อ้าง {{baseEps}}) = ไม่ carry + H (ไม่งั้น build ล้ม)
    // ช่อง vgrid เป้านักวิเคราะห์ของผู้เขียน "$<เป้า> (+X%)" (v2Display.vcells): % เทียบราคา = ผูกราคา (E42 · cron v2 patchDerived#3 เขียนใหม่ทุกวัน)
    //   → {{analyst.pct}} สดเสมอ เมื่อเงินในช่องคือเป้าของใบ (analyst.target ±0.5%) · 27 ก.ย. 69
    if (view && out.v2Display && out.v2Display.vcells && out.analyst && out.analyst.target > 0) {
      const DVX = require('../derived-values.js');
      for (const c of out.v2Display.vcells) {
        if (!DVX.TGT_LABEL_STRICT.test(c.k)) continue;
        c.v = String(c.v).replace(new RegExp(DVX.MONEY_PCT_SRC, 'g'), (all, cur, num, open, sg, pct, unit) => {
          const tg = parseFloat(num.replace(/,/g, ''));
          if (!(Math.abs(tg - out.analyst.target) <= 0.005 * out.analyst.target)) return all;
          F.push(`v2Display.vcells "${c.k}": "${sg}${pct}${unit}" → {{analyst.pct}} (live % vs the price)`);
          return `${cur}${num}${open}{{analyst.pct}}`;
        });
        c.v = c.v.replace(/(\{\{analyst\.target\}\}\s*\(\s*)([+\-−]\s*[0-9][0-9.]*\s*%)/g, (all, pre, pct) => { F.push(`v2Display.vcells "${c.k}": "${pct}" → {{analyst.pct}} (live % vs the price)`); return `${pre}{{analyst.pct}}`; });
      }
    }
    // ข้อความของผู้เขียนตามตัว (v2Display — 27 ก.ย. 69): token ที่ view ของ v3 ไม่มีค่า (OKJ {{baseEps}} ของใบที่ไม่มีฐานเดียว) = ค่าที่หน้า v2 พิมพ์ ณ token นั้น (ตัวเลขของผู้เขียน · ไม่ผูกราคา)
    if (view && out.v2Display) {
      let dv2 = null;
      try { dv2 = RV.derive(parsed.rd, parsed.sm); } catch (_) { dv2 = null; }
      for (const [obj, key, path] of verbatimFields(out.v2Display)) {
        const fixed = String(obj[key]).replace(/\{\{([A-Za-z0-9.]+)\}\}/g, (all, name) => {
          try { P3.renderProse(all, view); return all; } catch (_) { /* ไม่มีค่าบน view */ }
          const v2k = require('../v3/tokens.js').V2_TWIN[name];
          const PB = ['px', 'mos', 'mos20', 'mos30', 'upside', 'pe', 'pbv', 'yield', 'mcap', 'ps', 'chg', 'priceDate', 'analystPct', 'sc1ret', 'sc2ret', 'sc3ret'];
          if (!v2k || PB.includes(v2k) || !dv2 || !RV.TOKENS[v2k]) return all;
          try { const lit = String(RV.TOKENS[v2k](dv2)); F.push(`${path}: {{${name}}} has no value on the v3 view — the v2 page's figure "${lit}" kept`); return lit; } catch (_) { return all; }
        });
        obj[key] = fixed;
        try { P3.renderProse(fixed, view); } catch (e) { H.push(`${path} carries an unresolvable token (${String(e.message).split('\n')[0]})`); }
      }
    }
    if (view) for (const [obj, key, path] of carriedNotes(out)) {
      try { P3.renderProse(obj[key], view); } catch (e) { H.push(`hint note carries an unresolvable token — ${path} "${obj[key]}" not carried (${String(e.message).split('\n')[0]})`); delete obj[key]; }
    }
    if (out.text && !Object.keys(out.text).length) delete out.text;
  } else H.push(...(scn.meta.retPending || []).filter(Boolean).map((p) => p.H));   // ไม่มี view = ตัดสินตัวเลขใน .ret ไม่ได้ → H เดิม
  return {
    doc: out, notes: { H, D, F },
    meta: { legs: pass.meta, weights: wk, scn: scn.meta, cards: mc.meta, prose: { tokens }, fundSrc: srcs, computed: !!view, fv: view ? view.fv : null, display },
  };
}

module.exports = { assemble, s6HintNote, s6HintVerbatim, guardLegs, extrasOf, analystOf, singleTarget, legsOf, weightsOf, generatedValHint, pxMetaOf, qualifierOf, hasProse, isProseToken, labelOf, labelParts, multipleSourceOf, medianWindowOf,
  firstTagOf, sectorLineOf, ffoBasisOf, baseOf, extraCellsOf, legendNoteOf, renderedBasisLabel, epsBasisOf };
