#!/usr/bin/env node
'use strict';
/**
 * analysis-history.js — มูลค่าเหมาะสมของการวิเคราะห์ครั้งก่อน (tools/analysis-history.json = { SYM: { to, d, fv, px, why? } })
 *   to = วันวิเคราะห์ของครั้งปัจจุบัน · d, fv, px = วัน มูลค่าเหมาะสม และราคาของครั้งก่อนหน้า บนฐานหุ้นเดียวกับครั้งปัจจุบัน (ปรับการแตกหุ้นแล้ว)
 *   ใช้บอกผู้อ่านว่ามูลค่าเปลี่ยนจากครั้งก่อนเท่าไร (report-lines.js) · เขียนโดย tools/report.js save เฉพาะเมื่อวันวิเคราะห์เปลี่ยน
 *   วันห่างกันไม่เกิน 7 วันคือการแก้ของรอบเดิม ไม่ใช่การวิเคราะห์ใหม่ ยังเทียบกับรอบก่อนหน้า
 *   แก้ข้อความ ย้ายรูปแบบไฟล์ หรืออัปเดตราคา ไม่เปลี่ยนวันวิเคราะห์ จึงไม่ถูกนับ · ไม่อยู่ในใบ เพราะ _sig/hash ของใบต้องไม่ขยับ
 *   node tools/analysis-history.js backfill   → เติมเฉพาะใบที่ยังไม่มี จากประวัติ git ในเครื่อง (ไม่ใส่เหตุผล เพราะไม่มีบันทึกไว้)
 */
const fs = require('fs');
const path = require('path');
const AP = require('./analysis-price.js');
const LK = require('./lockfile.js');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(__dirname, 'analysis-history.json');
const SAME_DAYS = 7;
const shift = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const isNew = (d, to) => d < shift(to, -SAME_DAYS);
const r4 = (v) => Number(v.toPrecision(8));
const text = (o) => '{\n' + Object.keys(o).sort().map((s) => `${JSON.stringify(s)}:${JSON.stringify(o[s])}`).join(',\n') + '\n}\n';   // หุ้นละบรรทัด — หลายสาขารวมกันได้
const load = (file) => AP.load(file || FILE);

/** มูลค่าเดิมบนฐานหุ้นปัจจุบัน · from = [วัน, ราคาวันนั้น] · now = ราคาล่าสุดบนฐานปัจจุบัน → { fv, k } | null (ไม่รู้ฐาน = ไม่เดา)
 *  ใบที่แตกหุ้นแล้วอาจถูกแก้มูลค่าให้เองก่อนวิเคราะห์ใหม่ ⇒ เลือกฐานที่ใกล้ราคาปัจจุบันกว่าชัดเจน */
function onBasis(fv, from, chart, now) {
  const px = from && from[1] > 0 ? AP.onTodayBasis(from, chart) : null;
  if (!(px > 0) || !(fv > 0)) return null;
  const k = px / from[1];
  if (Math.abs(k - 1) < 0.01) return { fv, k: 1 };
  const off = (v) => Math.abs(Math.log(v / now)), a = off(fv), b = off(fv * k), L = Math.abs(Math.log(k));
  return now > 0 && Math.abs(a - b) > L * 0.3 ? { fv: a < b ? fv : fv * k, k } : null;
}

/** ครั้งก่อน { d, fv, px, currency } + ใบใหม่ { to, now, chart, currency } → รายการที่เก็บ | null */
function entry(prev, next, why) {
  if (!prev || !isNew(prev.d, next.to) || prev.currency !== next.currency) return null;
  const b = onBasis(prev.fv, [prev.d, prev.px], next.chart, next.now);
  return b && { to: next.to, d: prev.d, fv: r4(b.fv), ...(b.k === 1 || b.fv !== prev.fv ? { px: r4(prev.px * b.k) } : {}), ...(why ? { why } : {}) };
}

/** เขียนรายการใหม่ · วันวิเคราะห์เดิม = ไม่แตะ · แก้รอบเดิมภายใน 7 วัน = เลื่อนวันของรายการเดิม · ไม่รู้ค่าของครั้งก่อน = ลบของเก่าทิ้ง (ไม่ให้ชี้ผิดครั้ง) */
function record(sym, prev, next, why, file) {
  if (!prev || !(prev.d < next.to)) return false;
  const f = file || FILE, again = !isNew(prev.d, next.to);
  return LK.withLock(f, () => {
    const all = load(f), old = all[sym], e = !again ? entry(prev, next, why) : old && old.to === prev.d ? { ...old, to: next.to, ...(why ? { why } : {}) } : null;
    if (e) all[sym] = e; else if (all[sym]) delete all[sym]; else return false;
    LK.writeJsonAtomic(f, text(all));
    return true;
  });
}

/** ใบ v3 หรือ HTML รุ่นเก่า → { d, fv, px, currency } | null */
function valuesOf(body, json, seeds) {
  try {
    if (json) { const doc = JSON.parse(body), v = require('./v3/compute.js').compute(doc, { seeds }); return { d: doc.meta.analysisDate, fv: v.sm.fairValue, px: doc.market.px, currency: doc.currency }; }
    const m = JSON.parse((/id="stock-meta">([\s\S]*?)<\/script>/.exec(body) || [])[1]), d = require('./queue/footer-date.js').footerDate(body);
    return d && { d: d.iso, fv: m.fairValue, px: m.price, currency: m.currency };
  } catch (_) { return null; }
}

/** ใบปัจจุบัน → { SYM: รายการ } จาก commit ในเครื่อง · ค้นแบบแบ่งครึ่งหา commit ที่วันวิเคราะห์เปลี่ยน */
function fromGit(docs, seeds, log) {
  const { spawnSync } = require('child_process');
  const git = (a, input) => { const r = spawnSync('git', a, { cwd: ROOT, maxBuffer: 4e9, input }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${String(r.stderr).trim()}`); return r.stdout; };
  const by = new Map();   // SYM → [{ id, json }] เก่า → ใหม่ ตามสายหลัก
  let list = [];
  const flush = () => { const seen = new Set(); for (const x of list.filter((y) => y.json).concat(list.filter((y) => !y.json))) if (!seen.has(x.sym)) { seen.add(x.sym); if (!by.has(x.sym)) by.set(x.sym, []); by.get(x.sym).push(x); } list = []; };
  for (const l of git(['log', '--first-parent', '-m', '--raw', '--no-abbrev', '--no-renames', '--format=@%H', '--', 'reports']).toString().split('\n')) {
    if (l[0] === '@') flush();
    const m = /^:\d+ \d+ \w+ (\w+) [AM]\treports\/(.+)\.(json|html)$/.exec(l);
    if (m) list.push({ sym: m[2], id: m[1], json: m[3] === 'json' });
  }
  flush();
  for (const v of by.values()) v.reverse();
  const val = new Map();
  const need = (xs) => {
    const want = [...new Map(xs.filter((x) => !val.has(x.id)).map((x) => [x.id, x])).values()];
    for (let i = 0; i < want.length; i += 500) {
      const part = want.slice(i, i + 500), buf = git(['cat-file', '--batch'], part.map((x) => x.id).join('\n') + '\n'); let o = 0;
      for (const x of part) { const nl = buf.indexOf(10, o), n = +buf.toString('utf8', o, nl).split(' ')[2]; val.set(x.id, valuesOf(buf.toString('utf8', nl + 1, nl + 1 + n), x.json, seeds)); o = nl + 2 + n; }
    }
  };
  const at = (x) => val.get(x.id);
  // ดัชนีของ commit แรกที่มีวันวิเคราะห์ day โดย hi มีวันนั้นแล้ว
  const firstOf = (jobs) => {
    for (;;) {
      const open = jobs.filter((j) => j.lo < j.hi); if (!open.length) return;
      need(open.map((j) => j.v[(j.lo + j.hi) >> 1]));
      for (const j of open) { const m = (j.lo + j.hi) >> 1, x = at(j.v[m]); if (x && x.d >= j.day) j.hi = m; else j.lo = m + 1; }
    }
  };
  const out = {};
  let jobs = docs.map((d) => ({ doc: d, day: shift(d.meta.analysisDate, -SAME_DAYS), to: d.meta.analysisDate, v: by.get(d.symbol) || [] })).filter((j) => j.v.length).map((j) => ({ ...j, lo: 0, hi: j.v.length - 1 }));
  firstOf(jobs);
  jobs = jobs.filter((j) => j.hi > 0).map((j) => ({ ...j, cut: j.hi, last: j.v[j.hi - 1] }));
  need(jobs.flatMap((j) => [j.last, j.v[j.cut]]));
  jobs = jobs.filter((j) => at(j.last) && at(j.last).d < j.day).map((j) => ({ ...j, prev: at(j.last), day: at(j.last).d, lo: 0, hi: j.cut - 1 }));
  firstOf(jobs);
  need(jobs.map((j) => j.v[j.hi]));
  for (const j of jobs) {
    const first = at(j.v[j.hi]);
    if (log) log({ sym: j.doc.symbol, prev: j.prev, first, cut: at(j.v[j.cut]), to: j.to });
    const e = entry({ ...j.prev, px: first.px }, { to: j.to, now: j.doc.market.px, chart: (j.doc.market.chart || {}).data, currency: j.doc.currency });
    if (e) out[j.doc.symbol] = e;
  }
  return out;
}
function backfill() {
  const dir = path.join(ROOT, 'reports'), all = load(), seeds = JSON.parse(fs.readFileSync(path.join(__dirname, 'seeds.json'), 'utf8'));
  const docs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((d) => (all[d.symbol] || {}).to !== d.meta.analysisDate);
  const got = fromGit(docs, seeds);
  LK.withLock(FILE, () => LK.writeJsonAtomic(FILE, text({ ...load(), ...got })));
  console.log(`การวิเคราะห์ครั้งก่อน: เติม ${Object.keys(got).length} ใบ · ไม่มีครั้งก่อนในประวัติ ${docs.length - Object.keys(got).length} ใบ`);
}

module.exports = { FILE, load, record, entry, onBasis, valuesOf, fromGit };
if (require.main === module) {
  if (process.argv[2] === 'backfill') backfill(); else { console.error('ใช้: node tools/analysis-history.js backfill'); process.exitCode = 2; }
}
