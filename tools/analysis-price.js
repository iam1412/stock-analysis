#!/usr/bin/env node
'use strict';
/**
 * analysis-price.js — ราคาหุ้น ณ วันวิเคราะห์ของทุกใบ (tools/analysis-prices.json = { SYM: ["YYYY-MM-DD", ราคา, 1?] } · 1 = บันทึกด้วย --light มูลค่าไม่ได้คิดใหม่ จึงไม่ใช่บทวิเคราะห์ใหม่ใน tools/daily-pages.js)
 *   ใช้บอกผู้อ่านว่าราคาเปลี่ยนไปมากหลังวันวิเคราะห์ (report-view.js) — ตัดสินจากราคาจริง ไม่ใช่จากถ้อยคำในรายงาน
 *   เขียนโดย tools/report.js save ทุกครั้ง · ไม่อยู่ในใบ เพราะ _sig/hash ของใบต้องไม่ขยับ
 *   node tools/analysis-price.js backfill   → เติมเฉพาะใบที่ไม่มีราคาของวันวิเคราะห์ปัจจุบัน จากประวัติ git ในเครื่อง
 */
const fs = require('fs');
const path = require('path');
const LK = require('./lockfile.js');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(__dirname, 'analysis-prices.json');
const MOVE = 20;        // % ที่ถือว่าราคาเปลี่ยนไปมาก
const CROSS_MIN = 10;   // ข้ามมูลค่าแต่ขยับน้อยกว่านี้ = แกว่งรอบมูลค่าตามปกติ (ใบใหม่ 50 กว่าใบข้ามด้วยการขยับ 0-8%)
const RATIOS = [1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const load = (file) => { try { return JSON.parse(fs.readFileSync(file || FILE, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } };
const text = (o) => '{\n' + Object.keys(o).sort().map((s) => `${JSON.stringify(s)}:${JSON.stringify(o[s])}`).join(',\n') + '\n}\n';   // หุ้นละบรรทัด — หลายสาขารวมกันได้

/** จำราคาของวันวิเคราะห์ · วันเดิม = คงราคาแรก (บันทึกซ้ำหลายวันต่อมาโดยไม่วิเคราะห์ใหม่ ต้องไม่เลื่อนจุดเทียบ) */
function record(sym, date, px, file, light) {
  const f = file || FILE;
  return LK.withLock(f, () => {
    const all = load(f);
    const old = all[sym], same = old && old[0] === date;
    if (same && (light || !old[2])) return false;
    all[sym] = [date, same ? old[1] : px, ...(light ? [1] : [])];
    LK.writeJsonAtomic(f, text(all));
    return true;
  });
}

/** ราคาวันวิเคราะห์บนฐานหุ้นปัจจุบัน · chart = [["ก.ย.26", ราคา], …] ซึ่งปรับการแตกหุ้นย้อนหลังแล้ว
 *  ราคาที่จำไว้หลุดจากช่วงราคาของเดือนนั้นไกลและตรงอัตราแตก/รวมหุ้น → หารให้ · หลุดแต่ไม่ตรงอัตราใด → null (คนละฐาน ไม่เดา) */
function onTodayBasis(entry, chart) {
  const [d, px] = entry, c = Array.isArray(chart) ? chart : [];
  const i = c.findIndex((x) => x[0] === TH_M[+d.slice(5, 7) - 1] + d.slice(2, 4));
  const near = i < 0 ? [] : c.slice(Math.max(0, i - 1), i + 1).map((x) => x[1]).filter((v) => v > 0);
  if (!near.length) return px;
  const off = px > Math.max(...near) ? px / Math.max(...near) : px < Math.min(...near) ? px / Math.min(...near) : 1;
  const k = Math.max(off, 1 / off);
  if (k < 1.3) return px;
  const mid = near.reduce((a, b) => a + b, 0) / near.length, m = off > 1 ? px / mid : mid / px;
  const r = RATIOS.reduce((a, b) => (Math.abs(Math.log(m / b)) < Math.abs(Math.log(m / a)) ? b : a));
  return Math.abs(Math.log(m / r)) < 0.18 ? (off > 1 ? px / r : px * r) : null;
}

/** ราคาเปลี่ยนไปมากหลังวันวิเคราะห์ไหม → { date, from, pct, crossed } | null (ไม่รู้ราคาวันนั้น = ไม่เตือน) */
function moved(entry, { price, fairValue, analysisDate, chart }) {
  if (!entry || entry[0] !== analysisDate || !(price > 0)) return null;
  const from = onTodayBasis(entry, chart);
  if (!(from > 0)) return null;
  const pct = Math.round((price / from - 1) * 1e8) / 1e6, crossed = fairValue > 0 && (from < fairValue) !== (price < fairValue) && Math.abs(pct) >= CROSS_MIN;
  return Math.abs(pct) >= MOVE || crossed ? { date: entry[0], from, pct, crossed } : null;
}

/** ราคาในใบ ณ สิ้นวันวิเคราะห์ (เวลาไทย) จาก commit ในเครื่อง · commit หลังวันวิเคราะห์ → ใช้ commit แรกที่มีวันวิเคราะห์นั้น */
function fromGit(docs) {
  const { spawnSync } = require('child_process');
  const git = (a, input) => { const r = spawnSync('git', a, { cwd: ROOT, maxBuffer: 2e9, input }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${String(r.stderr).trim()}`); return r.stdout; };
  const by = new Map(); let cur;
  for (const l of git(['log', '--format=@%H %cI', '--name-only', '--no-merges', '--', 'reports']).toString().split('\n')) {
    if (l[0] === '@') { const [h, t] = l.slice(1).split(' '); cur = { h, d: new Date(Date.parse(t) + 7 * 36e5).toISOString().slice(0, 10) }; } else if (l) { if (!by.has(l)) by.set(l, []); by.get(l).push({ ...cur, p: l }); }
  }
  const want = docs.map((d) => {
    const v = ['json', 'html'].flatMap((x) => by.get(`reports/${d.symbol}.${x}`) || []).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)), a = d.meta.analysisDate;
    return { sym: d.symbol, a, c: [...v.filter((x) => x.d <= a).slice(0, 1), ...v.filter((x) => x.d > a).reverse().slice(0, 8)] };
  });
  const keys = [...new Set(want.flatMap((w) => w.c.map((x) => `${x.h}:${x.p}`)))], buf = keys.length ? git(['cat-file', '--batch'], keys.join('\n') + '\n') : Buffer.alloc(0), val = {}; let o = 0;
  for (const k of keys) {
    const nl = buf.indexOf(10, o), head = buf.toString('utf8', o, nl).split(' ');
    if (head[1] !== 'blob') { o = nl + 1; continue; }   // commit ที่ลบไฟล์
    const body = buf.toString('utf8', nl + 1, nl + 1 + +head[2]); o = nl + 2 + +head[2];
    if (k.endsWith('.json')) { const d = JSON.parse(body); val[k] = { a: d.meta.analysisDate, px: d.market.px }; }
    else { const m = /id="stock-meta">([\s\S]*?)<\/script>/.exec(body); val[k] = { a: null, px: m ? JSON.parse(m[1]).price : null }; }
  }
  const out = {};
  for (const w of want) {
    const c = w.c.map((x) => ({ ...x, ...val[`${x.h}:${x.p}`] })).filter((x) => x.px > 0);
    const pick = c.find((x) => x.d <= w.a && (x.a === w.a || x.a === null)) || c.find((x) => x.d > w.a && x.a === w.a);
    if (pick) out[w.sym] = [w.a, pick.px];
  }
  return out;
}
function backfill() {
  const dir = path.join(ROOT, 'reports'), all = load();
  const docs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((d) => (all[d.symbol] || [])[0] !== d.meta.analysisDate);
  const got = fromGit(docs);
  for (const [s, [d, px]] of Object.entries(got)) record(s, d, px);
  const none = docs.filter((d) => !got[d.symbol]).map((d) => d.symbol);
  console.log(`ราคาวันวิเคราะห์: เติม ${Object.keys(got).length} ใบ${none.length ? ` · ไม่พบในประวัติ ${none.length}: ${none.join(' ')}` : ''}`);
}

module.exports = { FILE, load, record, onTodayBasis, moved, fromGit };
if (require.main === module) {
  if (process.argv[2] === 'backfill') backfill(); else { console.error('ใช้: node tools/analysis-price.js backfill'); process.exitCode = 2; }
}
