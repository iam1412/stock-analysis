#!/usr/bin/env node
'use strict';
/**
 * tag-apply.js — ทางเข้าเดียวที่เขียน tags.json
 *
 * ★ ห้ามแก้ tags.json ด้วยมือ และห้าม worker agent เขียนเอง
 *   เหตุผล: tools/pick-brand.js เป็น read-modify-write ไม่มี lock — รันขนาน 2 ตัว
 *   entry ทับหายโดย gate จับไม่ได้ (CLAUDE.md §10) ไฟล์นี้จึงถูกออกแบบให้
 *   controller รันทีละตัวแบบ sequential เท่านั้น
 *
 * ใช้:
 *   node tools/tag-apply.js <SYM> <slug…>          ติด/แทน tag
 *   node tools/tag-apply.js <SYM> --keep           ยืนยันคงเดิม (ไม่เขียนไฟล์)
 *   node tools/tag-apply.js <SYM> --request "ธีม"  เข้าคิวขอคำศัพท์ใหม่
 *   node tools/tag-apply.js --rename <OLD> <NEW>   ย้าย key ตาม symbol-map
 *   node tools/tag-apply.js --resolve <SYM…>       ปิดคำขอคำศัพท์ที่ทำเสร็จแล้ว (ต้องมีธีมธุรกิจแล้ว)
 *   node tools/tag-apply.js --prune                ลบ entry ที่ไม่มีไฟล์รายงานแล้ว
 *   node tools/tag-apply.js --bulk <file.json>     จัดธีมใหม่หลายตัวพร้อมกัน {vocabVersion, tags:{SYM:[slug…]}} — ผิดตัวเดียว = ไม่เขียนเลย
 *   node tools/tag-apply.js --review               ภาพรวมที่ควรทบทวน (อ่านอย่างเดียว)
 * ★ ธีมแรก = ธุรกิจหลัก และเป็นตัวกำหนดหมวดของหุ้น
 * exit 0 = สำเร็จ, 1 = ปฏิเสธ (ไม่เขียนไฟล์เลย)
 */
const fs = require('fs');
const path = require('path');
const T = require('./tag-lib.js');
const RS = require('./report-source.js');   // ใบ v2 (.html) + v3 (.json) นับเป็น "มีรายงาน" (Plan 2b)

const ROOT = path.join(__dirname, '..');
// STOCK_REPORTS_DIR — override สำหรับเทสเท่านั้น (sandbox ใน os.tmpdir()) เหมือน STOCK_TAGS_FILE
// ใน tag-lib.js · production/cron ไม่ตั้ง env นี้เลย จึง fallback ไปที่ reports/ จริงของรีโปเสมอ
const REPORTS_DIR = process.env.STOCK_REPORTS_DIR || path.join(ROOT, 'reports');

/** ติด tag — pure: คืน data ใหม่ ไม่แตะดิสก์ · input เสีย = data เดิมไม่ถูกแตะเลย */
function applyTags({ symbol, slugs, vocab, data, reportsDir }) {
  const errors = T.validateAssignment(symbol, slugs, vocab);
  if (!RS.exists(symbol, reportsDir || REPORTS_DIR)) {
    errors.push(`${symbol}: ไม่มีไฟล์ reports/${symbol}.html หรือ reports/${symbol}.json`);
  }
  if (errors.length) return { ok: false, errors, data };
  const next = { ...data, tags: { ...data.tags, [symbol]: slugs.slice() } };
  return { ok: true, errors: [], data: next };
}

/** ติด tag หลายตัวพร้อมกัน — pure · ผิดตัวเดียว = ไม่เปลี่ยนอะไรเลย
 *  bulk.vocabVersion ต้องเท่ากับคลัง (ถ้าระบุ) และจะประทับลง data ก็ต่อเมื่อไม่เหลือหุ้นที่ tag ไม่ผ่านคลังนี้ */
function applyBulk({ bulk, vocab, data, reportsDir }) {
  const errors = [], tags = { ...data.tags };
  if (!bulk || !bulk.tags || typeof bulk.tags !== 'object' || !Object.keys(bulk.tags).length) return { ok: false, errors: ['ไฟล์ bulk ไม่มี tags'], data, changed: [] };
  if (bulk.vocabVersion != null && bulk.vocabVersion !== vocab.version) errors.push(`vocabVersion ของไฟล์ (${bulk.vocabVersion}) ไม่ตรงกับคลัง (${vocab.version})`);
  const changed = [];
  for (const symbol of Object.keys(bulk.tags)) {
    const slugs = bulk.tags[symbol], r = applyTags({ symbol, slugs, vocab, data, reportsDir });
    if (!r.ok) { errors.push(...r.errors); continue; }
    if (JSON.stringify(tags[symbol]) !== JSON.stringify(slugs)) changed.push(symbol);
    tags[symbol] = slugs.slice();
  }
  if (bulk.vocabVersion != null) for (const s of Object.keys(tags)) if (!Object.hasOwn(bulk.tags, s)) errors.push(...T.validateAssignment(s, tags[s], vocab));
  if (errors.length) return { ok: false, errors, data, changed: [] };
  return { ok: true, errors: [], changed, data: { ...data, tags, vocabVersion: bulk.vocabVersion != null ? bulk.vocabVersion : data.vocabVersion } };
}

/** ย้าย key — pure: คืน {ok,errors,data} เหมือน applyTags · input เสีย = data เดิมไม่ถูกแตะเลย
 *  reject เมื่อ OLD ไม่มี entry / NEW มี entry อยู่แล้ว (กันทับหายเงียบ ๆ) / OLD กับ NEW ซ้ำกัน /
 *  NEW ไม่มีไฟล์ reports/<NEW>.html จริง (กัน --rename พิมพ์ผิดสำเร็จเงียบ ๆ แล้ว --prune รอบถัดไปมาลบทิ้ง
 *  ทีหลัง = ข้อมูลหายแบบสองจังหวะ — การเปลี่ยนชื่อ ticker จริงย่อมมีไฟล์ปลายทางอยู่แล้วเสมอ) */
function renameSymbol(data, oldSym, newSym, reportsDir) {
  const errors = [];
  if (oldSym === newSym) errors.push(`${oldSym}: OLD กับ NEW เป็นสัญลักษณ์เดียวกัน`);
  if (!data.tags[oldSym]) errors.push(`${oldSym}: ไม่มี entry ใน tags.json ให้ย้าย`);
  if (data.tags[newSym]) errors.push(`${newSym}: มี entry อยู่แล้ว — ย้ายทับจะทำ tag เดิมของ ${newSym} หาย`);
  if (!RS.exists(newSym, reportsDir || REPORTS_DIR)) {
    errors.push(`${newSym}: ไม่มีไฟล์ reports/${newSym}.html หรือ .json — เปลี่ยนชื่อ ticker จริงต้องมีไฟล์ปลายทางอยู่แล้วเสมอ`);
  }
  if (errors.length) return { ok: false, errors, data };
  const tags = { ...data.tags, [newSym]: data.tags[oldSym] };
  delete tags[oldSym];
  return { ok: true, errors: [], data: { ...data, tags } };
}

function pruneMissing(data, reportsDir) {
  const dir = reportsDir || REPORTS_DIR;
  const tags = {}, removed = [];
  for (const sym of Object.keys(data.tags)) {
    if (RS.exists(sym, dir)) tags[sym] = data.tags[sym];
    else removed.push(sym);
  }
  return { data: { ...data, tags }, removed };
}

function addRequest(data, symbol, theme, at, mode) {
  return { ...data, requests: data.requests.concat([{ symbol, theme, at, mode: mode || 'NEW' }]) };
}

/** ปิดคำขอคำศัพท์ที่ทำเสร็จแล้ว — pure: คืน {ok,errors,data,closed}
 *  ปิดได้เฉพาะ symbol ที่ "มี tag ธีมธุรกิจแล้วจริง" (ไม่ใช่แค่ธีมตัวขับเคลื่อน) — กันปิดคิวทิ้งโดยที่ยังไม่ได้แก้อะไร
 *  เหตุผลที่ต้องมี: เดิมคิวมีแต่ทางเข้า ไม่มีทางออก ⇒ คำขอที่ทำเสร็จแล้วค้างสะสม (52 รายการ 18 ส.ค. 69) จนแยกไม่ออกว่าอันไหนยังรอ */
function resolveRequests(data, symbols, vocab) {
  const want = new Set(symbols.map((x) => String(x).toUpperCase()));
  const errors = [];
  for (const sym of want) {
    if (!(data.requests || []).some((q) => q.symbol.toUpperCase() === sym)) errors.push(`${sym}: ไม่มีคำขอในคิว`);
    else if (!(data.tags[sym] || []).some((g) => { const e = vocab.bySlug.get(g); return e && (e.kind || 'business') === 'business'; })) errors.push(`${sym}: ยังไม่มีธีมธุรกิจใน tags.json — ปิดคำขอไม่ได้`);
  }
  if (errors.length) return { ok: false, errors, data, closed: [] };
  const keep = [], closed = [];
  for (const q of (data.requests || [])) (want.has(q.symbol.toUpperCase()) ? closed : keep).push(q);
  return { ok: true, errors: [], data: { ...data, requests: keep }, closed };
}

/** เขียนแบบ atomic (temp → rename) + key เรียง — ล้มกลางคันแล้วไฟล์เดิมไม่เสียหาย */
function writeTags(data, file) {
  const target = file || T.TAGS_FILE;
  const tags = {};
  for (const k of Object.keys(data.tags).sort()) tags[k] = data.tags[k];
  const out = JSON.stringify({ vocabVersion: data.vocabVersion, tags, requests: data.requests }, null, 2) + '\n';
  const tmp = target + '.tmp';
  try {
    fs.writeFileSync(tmp, out);
    fs.renameSync(tmp, target);
  } catch (e) {
    // ล้มกลางคัน (เขียน temp หรือ rename พัง) — ล้าง .tmp ทิ้งกันไฟล์ค้าง แล้ว rethrow
    // ไฟล์เป้าหมายเดิมไม่ถูกแตะเลยไม่ว่ากรณีไหน (rename ยังไม่เกิดขึ้น)
    try { fs.unlinkSync(tmp); } catch (_) { /* ไม่มี .tmp ให้ลบก็ไม่เป็นไร */ }
    throw e;
  }
}

module.exports = { applyTags, applyBulk, renameSymbol, pruneMissing, addRequest, resolveRequests, writeTags };

// ---------- CLI ----------
function main() {
  const argv = process.argv.slice(2);
  const die = (msgs) => { for (const m of msgs) console.error('  ✗ ' + m); console.error('\n❌ ไม่เขียนไฟล์\n'); process.exit(1); };
  const vocab = T.loadVocab();
  const data = T.loadTags();
  const today = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10);

  if (argv[0] === '--prune') {
    const r = pruneMissing(data, REPORTS_DIR);
    if (!r.removed.length) { console.log('✅ ไม่มี entry ค้าง (ไม่เขียนไฟล์)'); return; }
    writeTags(r.data, T.TAGS_FILE);
    console.log(`✅ ลบ ${r.removed.length} entry: ${r.removed.join(', ')}`);
    return;
  }
  if (argv[0] === '--bulk') {
    if (argv.length !== 2) die(['ใช้: --bulk <file.json>']);
    let bulk;
    try { bulk = JSON.parse(fs.readFileSync(argv[1], 'utf8')); } catch (e) { die([`อ่าน ${argv[1]} ไม่ได้: ${e.message}`]); }
    const r = applyBulk({ bulk, vocab, data, reportsDir: REPORTS_DIR });
    if (!r.ok) die(r.errors.slice(0, 40));
    writeTags(r.data, T.TAGS_FILE);
    console.log(`✅ ตรวจ ${Object.keys(bulk.tags).length} ตัว เปลี่ยน ${r.changed.length} ตัว · คลังรุ่น ${r.data.vocabVersion}`);
    return;
  }
  if (argv[0] === '--review') { console.log(require('./tag-suggest.js').reviewText()); return; }
  if (argv[0] === '--resolve') {
    if (argv.length < 2) die(['ใช้: --resolve <SYM…>  (ปิดคำขอที่ทำเสร็จแล้ว)']);
    const r = resolveRequests(data, argv.slice(1), vocab);
    if (!r.ok) die(r.errors);
    writeTags(r.data, T.TAGS_FILE);
    console.log(`✅ ปิดคำขอ ${r.closed.length} รายการ: ${[...new Set(r.closed.map((q) => q.symbol))].join(', ')} · เหลือในคิว ${r.data.requests.length}`);
    return;
  }
  if (argv[0] === '--rename') {
    if (argv.length !== 3) die(['ใช้: --rename <OLD> <NEW>']);
    const r = renameSymbol(data, argv[1], argv[2], REPORTS_DIR);
    if (!r.ok) die(r.errors);
    writeTags(r.data, T.TAGS_FILE);
    console.log(`✅ ย้าย ${argv[1]} → ${argv[2]}`);
    return;
  }
  const symbol = (argv[0] || '').toUpperCase();
  if (!symbol) die(['ต้องระบุ <SYM>']);
  if (argv[1] === '--keep') { console.log(`✅ ${symbol}: คงเดิม (${T.tagsOf(symbol, data).join(', ') || 'ยังไม่มี tag'})`); return; }
  if (argv[1] === '--request') {
    if (!argv[2]) die(['--request ต้องตามด้วยข้อความธีม']);
    writeTags(addRequest(data, symbol, argv[2], today, 'UPDATE'), T.TAGS_FILE);
    console.log(`✅ เข้าคิวขอคำศัพท์: ${symbol} — ${argv[2]}`);
    return;
  }
  const r = applyTags({ symbol, slugs: argv.slice(1), vocab, data, reportsDir: REPORTS_DIR });
  if (!r.ok) die(r.errors);
  writeTags(r.data, T.TAGS_FILE);
  console.log(`✅ ${symbol}: ${argv.slice(1).join(' · ')}`);
  // ข้อความช่วยตรวจเท่านั้น — เขียนไฟล์สำเร็จแล้ว ตัวช่วยพังห้ามทำให้คำสั่งล้ม
  try { console.log(require('./tag-suggest.js').checkText(symbol, r.data.tags[symbol])); } catch (e) { console.log(`  · ตัวช่วยตรวจธีมไม่ทำงาน: ${e.message}`); }
}

if (require.main === module) require('./lockfile.js').withLock(T.TAGS_FILE, main);   // WS4: 2 controller ship พร้อมกันได้
