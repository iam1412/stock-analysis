'use strict';
/**
 * tag-lib.js — ที่เดียวที่รู้ว่า tag ถูกเก็บยังไง
 *
 * เหตุผลที่แยกเป็นโมดูล: build.js (inject+หน้า tag) · check-reports.js (E40/W13) ·
 * tag-apply.js (CLI) · tags-test.js ต้องอ่าน schema เดียวกัน — เขียนซ้ำ 4 ที่แล้ววันหนึ่ง
 * schema เปลี่ยน ตัวที่หลุดจะ "ไม่เจอ" แบบเงียบ ๆ ไม่ throw (บทเรียนเดียวกับ report-meta.js)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// STOCK_VOCAB_FILE / STOCK_TAGS_FILE — override สำหรับเทสเท่านั้น (sandbox ใน os.tmpdir())
// production/cron ไม่ตั้ง env สองตัวนี้เลย จึง fallback ไปที่พาธจริงของรีโปเสมอ
const VOCAB_FILE = process.env.STOCK_VOCAB_FILE || path.join(ROOT, 'tags-vocab.json');
const TAGS_FILE = process.env.STOCK_TAGS_FILE || path.join(ROOT, 'tags.json');

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_TAGS = 3;      // เพดาน tag ต่อหุ้น
const MIN_MEMBERS = 3;   // ขั้นต่ำสมาชิกต่อ tag (ต่ำกว่านี้ = warning — กัน singleton กลับมา)

function loadVocab(file) {
  const raw = JSON.parse(fs.readFileSync(file || VOCAB_FILE, 'utf8'));
  const list = Array.isArray(raw.tags) ? raw.tags : [];
  const categories = Array.isArray(raw.categories) ? raw.categories : [];
  const retired = raw.retired && typeof raw.retired === 'object' ? raw.retired : {};
  return { version: Number(raw.version) || 0, list, bySlug: new Map(list.map((e) => [e.slug, e])),
    categories, byCategory: new Map(categories.map((c) => [c.slug, c])), retired };
}

function loadTags(file) {
  const raw = JSON.parse(fs.readFileSync(file || TAGS_FILE, 'utf8'));
  return {
    vocabVersion: Number(raw.vocabVersion) || 0,
    tags: raw.tags && typeof raw.tags === 'object' ? raw.tags : {},
    requests: Array.isArray(raw.requests) ? raw.requests : [],
  };
}

/** ตรวจคลัง — คืนรายการข้อความ error (ว่าง = ผ่าน) */
function validateVocab(vocab) {
  const errs = [], seenSlug = new Set(), seenAlias = new Map();
  for (const e of vocab.list) {
    if (!e || typeof e.slug !== 'string' || !SLUG_RE.test(e.slug)) { errs.push(`slug รูปแบบผิด: ${JSON.stringify(e && e.slug)}`); continue; }
    if (seenSlug.has(e.slug)) errs.push(`slug ซ้ำในคลัง: ${e.slug}`);
    seenSlug.add(e.slug);
    if (typeof e.label !== 'string' || !e.label.trim()) errs.push(`${e.slug}: label ว่าง`);
    // ★ desc = ประโยคอธิบายธีม "ถึงผู้อ่านเว็บ" — ขึ้นหน้า /tag/<slug> และ meta description ที่ Google แสดง
    //   note = กติกาการติดแท็ก "ถึงคนทำงาน" (ไม่เผยแพร่) · เดิมยัดสองอย่างไว้ใน desc เดียวคั่นด้วย " — ★ …"
    //   แล้วบันทึกภายในหลุดขึ้นหน้าเว็บจริง ⇒ แยกฟิลด์แล้วบังคับตรงนี้ ไม่ใช่ไปตัดทิ้งตอนเรนเดอร์
    //   (ตัดตอนเรนเดอร์ = ผู้บริโภค desc รายต่อไปต้องจำเองว่าต้องตัด ไม่มีอะไรบังคับ)
    if (typeof e.desc !== 'string' || !e.desc.trim()) errs.push(`${e.slug}: desc ว่าง (ต้องมีประโยคอธิบายธีมสำหรับผู้อ่าน)`);
    else if (e.desc.includes('★')) errs.push(`${e.slug}: desc มี ★ — บันทึกถึงคนติดแท็กต้องอยู่ในฟิลด์ note ไม่ใช่ desc`);
    if ('note' in e && (typeof e.note !== 'string' || !e.note.trim())) errs.push(`${e.slug}: note ว่าง (มีฟิลด์แต่ไม่มีข้อความ — ลบฟิลด์ทิ้งไปเลยถ้าไม่มีกติกาพิเศษ)`);
    for (const a of (e.aliases || [])) {
      const k = String(a).toLowerCase().trim();
      if (!k) continue;
      if (seenAlias.has(k) && seenAlias.get(k) !== e.slug) errs.push(`alias "${k}" ชนกัน: ${seenAlias.get(k)} กับ ${e.slug}`);
      seenAlias.set(k, e.slug);
    }
  }
  // ชั้นหมวด — คลังที่ไม่มี categories (fixture ของเทส/คลังรุ่น 1) ข้ามทั้งก้อน
  if (hasCategories(vocab)) {
    const cats = new Set(), labels = new Map();
    for (const c of vocab.categories) {
      if (!c || typeof c.slug !== 'string' || !SLUG_RE.test(c.slug)) { errs.push(`หมวด: slug รูปแบบผิด: ${JSON.stringify(c && c.slug)}`); continue; }
      if (cats.has(c.slug)) errs.push(`หมวดซ้ำ: ${c.slug}`);
      cats.add(c.slug);
      if (typeof c.label !== 'string' || !c.label.trim()) errs.push(`หมวด ${c.slug}: label ว่าง`);
      if (typeof c.desc !== 'string' || !c.desc.trim()) errs.push(`หมวด ${c.slug}: desc ว่าง`);
    }
    for (const e of vocab.list) {
      if (!e || !e.slug) continue;
      if (!cats.has(e.category)) errs.push(`${e.slug}: หมวด "${e.category}" ไม่อยู่ใน categories`);
      if (e.kind !== 'business' && e.kind !== 'driver') errs.push(`${e.slug}: kind ต้องเป็น business หรือ driver`);
      const l = String(e.label).trim();
      if (labels.has(l)) errs.push(`label "${l}" ซ้ำกัน: ${labels.get(l)} กับ ${e.slug}`);
      labels.set(l, e.slug);
    }
  }
  const retired = vocab.retired || {};
  for (const old of Object.keys(retired)) {
    if (!SLUG_RE.test(old)) errs.push(`retired: slug รูปแบบผิด: ${old}`);
    if (seenSlug.has(old)) errs.push(`retired: ${old} ยังอยู่ในคลัง — หน้าเก่าจะถูกส่งต่อทับหน้าจริง`);
    if (!seenSlug.has(retired[old])) errs.push(`retired: ${old} → "${retired[old]}" ไม่อยู่ในคลัง (ต้องชี้ธีมที่ใช้อยู่ ไม่ต่อทอด)`);
  }
  return errs;
}

const hasCategories = (vocab) => Array.isArray(vocab.categories) && vocab.categories.length > 0;
const isDriver = (slug, vocab) => { const e = vocab.bySlug.get(slug); return !!e && e.kind === 'driver'; };

/** หมวดของหุ้น = หมวดของธีมแรก (ธีมธุรกิจหลัก) — null เมื่อยังไม่มี tag หรือคลังไม่มีชั้นหมวด */
function categoryOf(slugs, vocab) {
  if (!hasCategories(vocab) || !Array.isArray(slugs) || !slugs.length) return null;
  const e = vocab.bySlug.get(slugs[0]);
  return (e && e.kind !== 'driver' && vocab.byCategory.get(e.category)) || null;
}

/** ตรวจการติด tag ของหุ้นตัวหนึ่ง — คืนรายการข้อความ error (ว่าง = ผ่าน) */
function validateAssignment(symbol, slugs, vocab) {
  const errs = [];
  if (!Array.isArray(slugs) || slugs.length < 1) { errs.push(`${symbol}: ต้องมี tag อย่างน้อย 1 ตัว`); return errs; }
  if (slugs.length > MAX_TAGS) errs.push(`${symbol}: มี ${slugs.length} tag เกิน ${MAX_TAGS}`);
  if (new Set(slugs).size !== slugs.length) errs.push(`${symbol}: มี slug ซ้ำกันเอง`);
  const retired = vocab.retired || {};
  for (const s of slugs) if (!vocab.bySlug.has(s)) errs.push(`${symbol}: slug "${s}" ไม่อยู่ในคลัง${Object.hasOwn(retired, s) ? ` (เลิกใช้แล้ว ใช้ ${retired[s]} แทน)` : ''}`);
  // ธีมแรกกำหนดหมวดของหุ้น ⇒ ต้องเป็น "ทำอะไร" ไม่ใช่ "อะไรทำให้ราคาขยับ"
  if (hasCategories(vocab) && isDriver(slugs[0], vocab)) errs.push(`${symbol}: ธีมแรกต้องเป็นธุรกิจหลัก แต่ "${slugs[0]}" เป็นธีมตัวขับเคลื่อน — สลับลำดับ`);
  return errs;
}

const tagsOf = (symbol, tagData) => (tagData && tagData.tags && tagData.tags[symbol]) || [];

/** slug → รายชื่อหุ้น (เรียงชื่อ) */
function membersOf(tagData) {
  const m = new Map();
  for (const sym of Object.keys(tagData.tags).sort()) {
    for (const s of tagData.tags[sym]) { if (!m.has(s)) m.set(s, []); m.get(s).push(sym); }
  }
  return m;
}

/**
 * matchTagQuery — จับคู่คำค้นกับ tag
 * ★ ES5 ล้วน ไม่มี closure — build.js เอา String(matchTagQuery) ไปฝังในสคริปต์หน้า index
 *   ที่รันในเบราว์เซอร์ ⇒ ห้ามใช้ const/let/arrow/spread และห้ามอ้างตัวแปรนอกฟังก์ชัน
 * two-tier:
 *   tier 1 (คำเต็ม)  — ละติน: needle ต้องเป็นคำเต็ม (ขอบซ้าย+ขวาไม่ใช่ [a-z0-9]) กัน "ai" ไปโดน
 *                       "airline" (thai-tourism) แบบที่เคย false-positive · ไทย: substring
 *   tier 2 (ขึ้นต้นคำ) — ของเดิม ไม่แตะ (ขอบซ้ายอย่างเดียว เช่น "defen" → "defense")
 *   คืน tier 1 ถ้าไม่ว่าง ไม่งั้นคืน tier 2 — multi-word ต้อง AND ภายใน entry เดียวกัน (คนละ tier กันได้)
 */
function matchTagQuery(q, vocabList) {
  var s = String(q == null ? '' : q).toLowerCase().replace(/\s+/g, ' ').trim();
  if (s.length < 2) return [];
  var words = s.split(' '), tier1 = [], tier2 = [];
  for (var i = 0; i < vocabList.length; i++) {
    var e = vocabList[i];
    var hay = [String(e.label)].concat(e.aliases || []);
    var allOk1 = true, allOk2 = true;
    for (var w = 0; w < words.length; w++) {
      var needle = words[w], hit1 = false, hit2 = false;
      var isThai = /[฀-๿]/.test(needle);
      for (var h = 0; h < hay.length && (!hit1 || !hit2); h++) {
        var t = String(hay[h]).toLowerCase();
        if (isThai) {
          if (t.indexOf(needle) !== -1) { hit1 = true; hit2 = true; }
        } else {
          var at = t.indexOf(needle);
          while (at !== -1) {
            if (at === 0 || /[^a-z0-9]/.test(t.charAt(at - 1))) {
              hit2 = true;
              var end = at + needle.length;
              if (end === t.length || /[^a-z0-9]/.test(t.charAt(end))) hit1 = true;
            }
            if (hit1 && hit2) break;
            at = t.indexOf(needle, at + 1);
          }
        }
      }
      if (!hit1) allOk1 = false;
      if (!hit2) allOk2 = false;
      if (!allOk1 && !allOk2) break;
    }
    if (allOk1) tier1.push(e.slug);
    if (allOk2) tier2.push(e.slug);
  }
  return tier1.length > 0 ? tier1 : tier2;
}

/** slug ของธีมที่ label/alias ปรากฏใน "ข้อความยาว" (กลับทิศกับ matchTagQuery ที่หาคำค้นใน label) — ละตินต้องเป็นคำเต็ม · ไทยต้องยาว ≥5 ตัวอักษร กันคำสั้นอย่าง "ยา" โดนทุกอย่าง */
function matchAliases(text, vocabList) {
  const t = String(text || '').toLowerCase(), out = [];
  for (const e of vocabList) {
    const hit = [e.label, ...(e.aliases || [])].some((a) => {
      const k = String(a).toLowerCase().trim();
      if (/[฀-๿]/.test(k)) return k.length >= 5 && t.includes(k);
      return k.length >= 2 && new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t);
    });
    if (hit) out.push(e.slug);
  }
  return out;
}

/**
 * filterQueryString — คำนวณ location.search ใหม่จากตัวกรองของหน้าแรก
 * ★ ES5 ล้วน ไม่มี closure — build.js เอา String(filterQueryString) ไปฝังในสคริปต์หน้า index
 *   ที่รันในเบราว์เซอร์ ⇒ ห้ามใช้ const/let/arrow/spread และห้ามอ้างตัวแปรนอกฟังก์ชัน (เหมือน matchTagQuery)
 * ตั้งใจรับ/คืนเป็น string ล้วน ไม่แตะ location/history จริง — ทำให้เทสตรงในเทสได้โดยไม่ต้อง mock DOM
 *   currentSearch = location.search เดิม (เช่น '', '?a=1') · คืน location.search ใหม่
 *   (มี '?' นำหน้า หรือ '' ถ้าไม่เหลือพารามิเตอร์เลย)
 *   tag: มีค่า → set, falsy → delete · market: มีค่าและ !== 'all' → set, ไม่งั้น → delete
 *   more = { kind, sort, page, view } (ไม่ส่ง = ไม่แตะ): มีค่า → set, falsy → delete
 *   พารามิเตอร์อื่นคงเดิมทั้งค่าและลำดับสัมพัทธ์ · คำค้นไม่อยู่ที่นี่ อยู่ใน #q= ซึ่งเบราว์เซอร์ไม่ส่งมาที่เซิร์ฟเวอร์
 */
function filterQueryString(currentSearch, tag, market, more) {
  var p = new URLSearchParams(currentSearch || '');
  if (tag) { p.set('tag', tag); } else { p.delete('tag'); }
  if (market && market !== 'all') { p.set('market', market); } else { p.delete('market'); }
  for (var k in more || {}) { if (more[k]) { p.set(k, more[k]); } else { p.delete(k); } }
  var s = p.toString();
  return s ? '?' + s : '';
}
/**
 * readFilters — ค่าจากที่อยู่ของหน้าแรก → ตัวกรองที่ใช้ได้จริง (ค่าแปลกปลอมถูกทิ้ง) · ES5 ไม่มี closure เหมือนตัวบน
 *   คืน { tag, market, kind, order, selected, page, view } · sort = updated|likes|views หรือค่าชี้วัดคั่นด้วยขีด เช่น mos-pe
 */
function readFilters(search, retired) {
  var p = new URLSearchParams(search || ''), t = p.get('tag') || '', mk = p.get('market'), kind = p.get('kind'), sort = p.get('sort') || '', pg = p.get('page') || '', view = p.get('view');
  var out = { tag: '', market: mk === 'TH' || mk === 'US' ? mk : 'all', kind: kind === 'income' || kind === 'value' || kind === 'both' ? kind : '', order: 'updated', selected: [], page: /^[1-9][0-9]{0,3}$/.test(pg) ? +pg : 1, view: view === 'table' || view === 'tiles' ? view : '' };
  if (/^[a-z0-9-]+$/.test(t)) out.tag = retired && Object.prototype.hasOwnProperty.call(retired, t) ? retired[t] : t;
  if (sort === 'likes' || sort === 'views') out.order = sort;
  else sort.split('-').forEach(function (k) { if (['mos', 'upside', 'pe', 'yield', 'roe'].indexOf(k) >= 0 && out.selected.indexOf(k) < 0) out.selected.push(k); });
  if (out.selected.length) out.order = 'composite';
  return out;
}

module.exports = {
  hasCategories, isDriver, categoryOf, matchAliases,
  loadVocab, loadTags, validateVocab, validateAssignment, tagsOf, membersOf, matchTagQuery, filterQueryString, readFilters,
  VOCAB_FILE, TAGS_FILE, SLUG_RE, MAX_TAGS, MIN_MEMBERS,
};
