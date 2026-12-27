'use strict';
/**
 * state ของรอบเคลียร์คิว — `.queue/state.json` (gitignore · อยู่ข้ามหลาย session ไม่หายเหมือน scratchpad)
 * ★ โฟลเดอร์อยู่ที่ **checkout หลัก** (`resolveQueueDir` ใช้ `git rev-parse --git-common-dir`) ⇒ **ใช้ร่วมกันทุก worktree
 *   บนเครื่องเดียวกัน** — คนละเครื่องยังแยกกันอยู่ (open-item #22)
 * stocks[SYM] = { reason, bucket, oldPrice, currency, footerAge, skip, flaggedAt   ← preflight (ทุกรอบ)
 *                 · prePatched | prePatchRejected                                  ← preflight หลังยิง gate ตามผล pre-patch
 *                 · mode, effort, prepAt, escalated, epsScreen, snapDeltas  ← prep (`escalated` ที่นี่ = **boolean** ของ EPS screen)
 *                 · fyYears                                                        ← prep (Task 24 · #7 GABLE — จำนวน FY ที่มี EPS(dil) จริงในตาราง [3] · postcheck เทียบกับ f55)
 *                 · checkedAt, checkedAnalysisDate ← fast: SEC ไม่มีงบ/เหตุการณ์ใหม่ (แยกจากวันที่วิเคราะห์)
 *                 · postcheck: 'pass'|'review', postcheckAt                        ← postcheck
 *                 · committedSha, committedSubject, committedAt                    ← ship <SYM> ทันทีหลัง `git commit` (ก่อน push — push ล้มก็ยังมีหลักฐาน)
 *                 · shippedAt | prepatchShippedAt }                                ← ship <SYM> / ship --prepatch
 * ★ `shippedAt` ไม่ได้แปลว่า "ship ตัวนี้ push เอง" อีกต่อไป — มันคือ "commit ของหุ้นนี้อยู่บน origin/main แล้ว" ที่
 *   `reconcile()` ใน ship.js ยืนยันกับ git จริง ๆ (ตัวสุดท้ายของกองมักเป็นคน push ให้ทั้งกอง)
 * ★ `escalated` ของ triage (สตริง `'age'`|`'earnings'` = ยก PREPATCH→LIGHT) และ `synthetic` (แถวคิวอายุ) เป็นของ **แถวในรอบนั้น
 *   ไม่ถูกบันทึกลงไฟล์นี้** — ชื่อชนกับ `escalated` ของ prep แต่คนละความหมาย
 * env QUEUE_DIR = override โฟลเดอร์ (เทสใช้)
 */
const fs = require('fs');
const path = require('path');
const { run, ROOT } = require('./sh.js');
const LK = require('../lockfile.js');

/** โฟลเดอร์ state: env QUEUE_DIR (เทส) > <git-common-dir>/../.queue (checkout หลัก — ใช้ร่วมทุก worktree บนเครื่อง · open-item #22) > ROOT/.queue */
function resolveQueueDir(env, gitCommonDir) {
  if (env && env.QUEUE_DIR) return env.QUEUE_DIR;
  const common = gitCommonDir && String(gitCommonDir).trim();
  if (common) return path.join(path.resolve(ROOT, common), '..', '.queue');
  return path.join(ROOT, '.queue');
}
const DIR = resolveQueueDir(process.env, (() => { try { return run('git', ['rev-parse', '--git-common-dir']).out; } catch (_) { return ''; } })());
const FILE = path.join(DIR, 'state.json');
const PREP_DIR = path.join(DIR, 'prep');

const clone = (x) => JSON.parse(JSON.stringify(x));
const BASE = new WeakMap();   // สำเนาตอน load — save เขียนเฉพาะช่องที่ผู้เรียกเปลี่ยน ไม่ทับของ process อื่น
function load() { const s = read(); BASE.set(s, clone(s)); return s; }
function read() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return { startedAt: null, stocks: {} };
    throw new Error(`อ่าน ${FILE} ไม่ได้ (${e.message}) — ลบไฟล์แล้วรัน preflight ใหม่`);
  }
}
/** ใส่เฉพาะส่วนที่ต่างระหว่าง base → next ลงบน cur (บริสุทธิ์) */
function applyDiff(cur, base, next) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), out = clone(cur);
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (k === 'stocks' || same(base[k], next[k])) continue;
    if (next[k] === undefined) delete out[k]; else out[k] = next[k];
  }
  const a = base.stocks || {}, b = next.stocks || {}; out.stocks = out.stocks || {};
  for (const sym of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (same(a[sym], b[sym])) continue;
    if (b[sym] === undefined) { delete out.stocks[sym]; continue; }
    const row = { ...(out.stocks[sym] || {}) }, was = a[sym] || {};
    for (const k of new Set([...Object.keys(was), ...Object.keys(b[sym])])) if (!same(was[k], b[sym][k])) { if (b[sym][k] === undefined) delete row[k]; else row[k] = b[sym][k]; }
    out.stocks[sym] = row;
  }
  return out;
}
/** เขียนใต้ lock · object ที่มาจาก load() = รวมเฉพาะส่วนที่เปลี่ยน (preflight/ship ถือ state ข้ามงานยาว) · อื่น ๆ = เขียนทั้งก้อน */
function save(s) {
  fs.mkdirSync(PREP_DIR, { recursive: true });
  LK.withLock(FILE, () => LK.writeJsonAtomic(FILE, JSON.stringify(BASE.has(s) ? applyDiff(read(), BASE.get(s), s) : s, null, 2) + '\n'));
  BASE.set(s, clone(s));
  return s;
}
/** ฟิลด์ที่เป็นของ "รอบ" ไม่ใช่ของ symbol — flag ใหม่มา = ล้างทิ้ง ไม่งั้นคำสั่งของรอบก่อนสั่งงานรอบนี้ (Task 21)
 *  รายการบังคับจากรีวิว: shippedAt/postcheck/postcheckAt/prepAt/prePatchRejected/prepatchShippedAt/mode
 *  + `prePatched` ที่เพิ่มเอง — `prep.js` อ่านค่านี้ไปบอก worker ว่า "ราคา patch มาแล้ว" ค้าง = สั่งงาน worker ผิด
 *  (`escalated`/`effort`/`epsScreen`/`snapDeltas` ไม่ล้าง — เป็นข้อมูลประกอบ ไม่มีใครอ่านไปตัดสินใจ และ prep เขียนทับทุกครั้ง) */
const ROUND_FIELDS = ['shippedAt', 'postcheck', 'postcheckAt', 'prepAt', 'prePatchRejected', 'prepatchShippedAt', 'mode', 'prePatched',
  'committedSha', 'committedSubject', 'committedAt'];
/** แถวนี้เป็นของรอบปัจจุบันไหม — ใช้กรองก่อนนับ/ก่อนปิด issue (แถวรอบเก่าไม่ใช่งานของรอบนี้)
 *  ★ ไม่มี `startedAt` (state เก่า/เทส) หรือแถวไม่มี `flaggedAt` = นับด้วยเสมอ — กันของเดิมหายเงียบ */
const inRound = (rec, startedAt) => !startedAt || !rec || !rec.flaggedAt || rec.flaggedAt >= startedAt;

function update(sym, patch) {
  const s = load();
  s.stocks[sym] = { ...(s.stocks[sym] || {}), ...patch };
  save(s);
  return s.stocks[sym];
}
module.exports = { DIR, FILE, PREP_DIR, load, save, update, resolveQueueDir, applyDiff, ROUND_FIELDS, inRound };
