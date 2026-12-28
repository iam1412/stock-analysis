#!/usr/bin/env node
'use strict';
/**
 * tag-suggest.js — เสนอธีมและหมวดให้หุ้นใหม่ + ทักเมื่อธีมที่ติดไม่เหมือนหุ้นที่ธุรกิจคล้ายกัน
 *
 * ใช้:  node tools/tag-suggest.js <SYM>          เสนอธีมจากรายงานที่มีอยู่
 *       node tools/tag-suggest.js --eval         วัดความแม่น (ซ่อนหุ้นทีละตัวแล้วทาย) — รันหลังแก้คลังครั้งใหญ่
 *
 * วิธี: เทียบข้อความธุรกิจในรายงาน (ชื่อ · คำโปรย · ป้ายหัวรายงาน) กับหุ้นที่ติดธีมแล้ว (TF-IDF: คำละติน + ตัวอักษรไทย 3 ตัวติด)
 *       บวกคำพ้องในคลังที่ตรงกับข้อความ
 * ★ เป็นตัวช่วย ไม่ใช่ตัวตัดสิน: ไม่เขียนไฟล์ ไม่ทำให้ gate ตก — คนติดอ่านธุรกิจแล้วเลือกเอง
 */
const T = require('./tag-lib.js');
const RS = require('./report-source.js');

const NEAR = 8;          // หุ้นใกล้เคียงที่ใช้โหวต
const LOW_SIM = 0.16;    // หุ้นที่คล้ายที่สุดยังต่ำกว่านี้ = อาจไม่มีธีมที่ตรงในคลัง

function featuresOf(text) {
  const s = String(text || '').toLowerCase(), out = [];
  for (const m of s.matchAll(/[a-z][a-z0-9&+-]{2,}/g)) out.push(m[0]);
  for (const m of s.matchAll(/[฀-๿]+/g)) for (let i = 0; i + 3 <= m[0].length; i++) out.push(m[0].slice(i, i + 3));
  return out;
}
const STOP = /\b(inc|corp|corporation|company|companies|limited|public|plc|pcl|ltd|holdings?|group|the|and|co)\b\.?/gi;
/** ข้อความธุรกิจของใบ v3 — ใบ v2 คืน '' (ไม่เดา) */
function textOf(doc) {
  const m = (doc && doc.meta) || {};
  return [String(m.company || '').replace(STOP, ' '), m.sub, m.sub, (m.headerTags || []).join(' ')].filter(Boolean).join(' · ');
}
const marketOf = (doc) => (doc && doc.currency === 'THB' ? 'TH' : 'US');

function buildIndex(items) {
  const df = new Map();
  const docs = items.map((it) => {
    const tf = new Map();
    for (const f of featuresOf(it.text)) tf.set(f, (tf.get(f) || 0) + 1);
    for (const f of tf.keys()) df.set(f, (df.get(f) || 0) + 1);
    return { ...it, tf };
  });
  const N = docs.length || 1;
  const vec = (tf) => {
    const v = new Map(); let n = 0;
    for (const [f, c] of tf) { const w = (1 + Math.log(c)) * Math.log(1 + N / (df.get(f) || 1)); v.set(f, w); n += w * w; }
    n = Math.sqrt(n) || 1;
    for (const [f, w] of v) v.set(f, w / n);
    return v;
  };
  for (const d of docs) d.vec = vec(d.tf);
  return { docs, vec };
}
const dot = (a, b) => { let s = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const [f, w] of x) { const v = y.get(f); if (v) s += w * v; } return s; };

/** pure — { near:[{symbol,sim}], themes:[{slug,score}], drivers:[…], category, low } */
function suggest(target, index, vocab) {
  const tf = new Map();
  for (const f of featuresOf(target.text)) tf.set(f, (tf.get(f) || 0) + 1);
  const v = index.vec(tf);
  const near = index.docs.filter((d) => d.symbol !== target.symbol && d.tags && d.tags.length)
    .map((d) => ({ symbol: d.symbol, tags: d.tags, sim: dot(v, d.vec) * (d.market === target.market ? 1.15 : 1) }))
    .sort((a, b) => b.sim - a.sim || (a.symbol < b.symbol ? -1 : 1)).slice(0, NEAR);
  const theme = new Map(), driver = new Map(), cat = new Map();
  const add = (m, k, x) => m.set(k, (m.get(k) || 0) + x);
  for (const d of near) d.tags.forEach((s, i) => {
    if (T.isDriver(s, vocab)) add(driver, s, d.sim);
    else add(theme, s, i === 0 ? d.sim : d.sim * 0.4);
  });
  for (const s of T.matchAliases(target.text, vocab.list)) if (!T.isDriver(s, vocab)) add(theme, s, 0.25);
  // ธีมเฉพาะไทยห้ามเสนอให้หุ้นสหรัฐ
  if (target.market !== 'TH') for (const m of [theme, driver]) for (const s of [...m.keys()]) if (/^thai-/.test(s)) m.delete(s);
  for (const [s, x] of theme) { const e = vocab.bySlug.get(s); if (e && e.category) add(cat, e.category, x); }
  const rank = (m) => [...m].map(([slug, score]) => ({ slug, score })).sort((a, b) => b.score - a.score || (a.slug < b.slug ? -1 : 1));
  const total = near.reduce((n, d) => n + d.sim, 0) || 1;
  return { near: near.map(({ symbol, sim }) => ({ symbol, sim })), themes: rank(theme), drivers: rank(driver).filter((d) => d.score >= total * 0.4), category: (rank(cat)[0] || {}).slug || null,
    low: !near.length || near[0].sim < LOW_SIM };
}

function corpus(tagData, dir) {
  return RS.list(dir).filter((e) => e.v3).map((e) => { const d = RS.load(e.symbol, dir).doc; return { symbol: e.symbol, text: textOf(d), market: marketOf(d), tags: tagData.tags[e.symbol] || null }; });
}
/** ธีมที่ติดอยู่ไม่ใกล้เคียงข้อเสนอเลย = คนละหมวดทุกธีม และธีมหลักไม่ติด 5 อันดับแรก */
function mismatch(slugs, s, vocab) {
  if (s.low || !s.category) return false;
  const top = new Set(s.themes.slice(0, 5).map((x) => x.slug));
  return !slugs.some((x) => top.has(x) || (vocab.bySlug.get(x) || {}).category === s.category);
}

let cache = null;
function load() {
  if (!cache) { const vocab = T.loadVocab(), data = T.loadTags(), items = corpus(data, process.env.STOCK_REPORTS_DIR || undefined); cache = { vocab, data, items, index: buildIndex(items) }; }
  return cache;
}
const name = (slug, vocab) => { const e = vocab.bySlug.get(slug); return e ? `${slug} (${e.label})` : slug; };
function suggestText(sym) {
  const c = load(), t = c.items.find((x) => x.symbol === sym);
  if (!t || !t.text) return `  · ${sym}: ยังไม่มีรายงานให้อ่าน จึงเสนอธีมไม่ได้`;
  const s = suggest(t, c.index, c.vocab), cat = c.vocab.byCategory.get(s.category);
  const L = [`  · ธีมที่น่าจะตรง: ${s.themes.slice(0, 5).map((x) => name(x.slug, c.vocab)).join(' · ')}`];
  if (s.drivers.length) L.push(`  · ปัจจัยที่หุ้นคล้ายกันติด: ${s.drivers.map((x) => name(x.slug, c.vocab)).join(' · ')}`);
  if (cat) L.push(`  · หมวดที่น่าจะตรง: ${cat.label}`);
  L.push(`  · หุ้นที่ธุรกิจคล้ายที่สุด: ${s.near.slice(0, 5).map((x) => x.symbol).join(' ')}`);
  if (s.low) L.push(`  ⚠ ไม่มีหุ้นที่คล้ายชัดเจน คลังอาจยังไม่มีธีมที่ตรง — ใช้ธีมใกล้ที่สุดแล้วเข้าคิว: node tools/tag-apply.js ${sym} --request "ชื่อธีม"`);
  return L.join('\n');
}
/** สรุปธีมที่ติดอยู่ + คำทักถ้าไม่เหมือนหุ้นใกล้เคียง */
function checkText(sym, slugs) {
  const c = load(), cat = T.categoryOf(slugs, c.vocab), t = c.items.find((x) => x.symbol === sym), L = [];
  if (cat) {
    const peers = Object.keys(c.data.tags).filter((s) => s !== sym && c.data.tags[s].includes(slugs[0]))
      .sort((a, b) => c.data.tags[a].indexOf(slugs[0]) - c.data.tags[b].indexOf(slugs[0]) || (a < b ? -1 : 1));
    L.push(`  หมวด: ${cat.label} · ธีมหลัก: ${c.vocab.bySlug.get(slugs[0]).label} · อยู่กลุ่มเดียวกับ ${peers.slice(0, 6).join(' ') || '(ยังไม่มีหุ้นอื่น)'}`);
  }
  if (t && t.text) { const s = suggest(t, c.index, c.vocab); if (mismatch(slugs, s, c.vocab)) L.push('  ⚠ ธีมที่ติดไม่เหมือนหุ้นที่ธุรกิจคล้ายกัน ตรวจอีกครั้ง:', suggestText(sym)); }
  return L.join('\n');
}
/** รายการ slug ย่อแยกหมวด — ให้ worker เลือกโดยไม่ต้องอ่านคลังทั้งไฟล์ */
function menuText(vocab) {
  const v = vocab || T.loadVocab();
  return v.categories.map((c) => `[${c.label}] ` + v.list.filter((e) => e.category === c.slug).map((e) => `${e.slug}=${e.label}`).join(' · ')).join('\n');
}
function reviewText() {
  const c = load(), mem = T.membersOf(c.data), L = [];
  const size = (s) => (mem.get(s) || []).length;
  const max = Math.round(c.items.length * 0.05);
  L.push(`หุ้น ${c.items.length} ตัว · ธีม ${c.vocab.list.length} · หมวด ${c.vocab.categories.length}`);
  L.push(`ธีมที่มีหุ้นน้อย (<${T.MIN_MEMBERS}): ${c.vocab.list.filter((e) => size(e.slug) < T.MIN_MEMBERS).map((e) => `${e.slug} ${size(e.slug)}`).join(' · ') || 'ไม่มี'}`);
  L.push(`ธีมธุรกิจที่ใหญ่เกินไป (>${max} ตัว ควรคิดแยก): ${c.vocab.list.filter((e) => e.kind !== 'driver' && size(e.slug) > max).map((e) => `${e.slug} ${size(e.slug)}`).join(' · ') || 'ไม่มี'}`);
  L.push(`คำขอธีมใหม่ที่รออยู่: ${c.data.requests.map((q) => `${q.symbol} "${q.theme}"`).join(' · ') || 'ไม่มี'}`);
  const odd = c.items.filter((t) => t.tags && t.text && mismatch(t.tags, suggest(t, c.index, c.vocab), c.vocab));
  L.push(`หุ้นที่ธีมไม่เหมือนหุ้นคล้ายกัน (${odd.length} ตัว ควรอ่านซ้ำ): ${odd.map((t) => t.symbol).join(' ') || 'ไม่มี'}`);
  return L.join('\n');
}
function evaluate() {
  const c = load(); let n = 0, t1 = 0, t3 = 0, t5 = 0, cat = 0, low = 0;
  for (const t of c.items) {
    if (!t.tags || !t.text) continue;
    const s = suggest(t, c.index, c.vocab), top = s.themes.map((x) => x.slug), k = top.indexOf(t.tags[0]);
    n++; if (k === 0) t1++; if (k >= 0 && k < 3) t3++; if (k >= 0 && k < 5) t5++;
    if (s.category === (c.vocab.bySlug.get(t.tags[0]) || {}).category) cat++;
    if (s.low) low++;
  }
  const p = (x) => (100 * x / (n || 1)).toFixed(1) + '%';
  return { n, text: `ทาย ${n} ตัว: ธีมหลักถูกอันดับแรก ${p(t1)} · อยู่ใน 3 อันดับ ${p(t3)} · อยู่ใน 5 อันดับ ${p(t5)} · หมวดถูก ${p(cat)} · ไม่มีหุ้นคล้ายชัด ${low}` };
}

module.exports = { featuresOf, textOf, marketOf, buildIndex, suggest, mismatch, suggestText, checkText, menuText, reviewText, evaluate };

if (require.main === module) {
  const a = process.argv[2];
  if (!a) { console.error('ใช้: node tools/tag-suggest.js <SYM> | --eval'); process.exit(1); }
  if (a === '--eval') console.log(evaluate().text);
  else {
    const sym = a.toUpperCase(), cur = T.tagsOf(sym, load().data);
    console.log(`${sym} ปัจจุบัน: ${cur.join(' · ') || 'ยังไม่มีธีม'}`);
    if (cur.length) console.log(checkText(sym, cur));
    console.log(suggestText(sym));
  }
}
