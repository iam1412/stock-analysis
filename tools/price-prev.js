#!/usr/bin/env node
'use strict';
/**
 * price-prev.js — ราคาปิดของวันก่อนหน้าต่อหุ้น → price-prev.json { SYM: ['YYYY-MM-DD', ราคา] }
 *   node tools/price-prev.js [--base <commit>]   (cron ราคาเรียกหลัง update-prices ก่อน commit)
 *
 * รายงานเก็บราคาไว้ค่าเดียว หน้า /all/today จึงไม่รู้ว่าเมื่อวานเท่าไร · ไฟล์นี้เทียบรายงานในโฟลเดอร์กับ <base> (ปกติ HEAD)
 * หุ้นที่ "วันที่ราคา" ขยับไปข้างหน้า = จดราคาเดิมไว้ · ตัวที่ไม่ขยับ = คงค่าเดิม (รันซ้ำแล้วนิ่ง)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'price-prev.json');
const MAX_GAP = 12, MAX_MOVE = 0.25;   // ห่างเกินนี้ = ไม่ใช่ "วันก่อนหน้า" (วันหยุดยาวไทยรวมเสาร์อาทิตย์ไม่เกิน 12 วัน) · ต่างเกิน 25% = สงสัยแตกพาร์

/** old/now = { SYM: [วันที่, ราคา] } → ตารางใหม่ (บริสุทธิ์) */
function next(prev, old, now) {
  const out = {};
  for (const s of Object.keys(now).sort()) {
    const o = old[s], n = now[s];
    if (o && n && o[0] < n[0] && o[1] > 0) out[s] = o;
    else if (prev[s]) out[s] = prev[s];
  }
  return out;
}
/** % เปลี่ยนจากราคาปิดก่อนหน้า | null เมื่อเทียบไม่ได้ */
function change(prev, date, px) {
  if (!prev || !date || !(px > 0) || !(prev[1] > 0) || !(prev[0] < date)) return null;
  if ((Date.parse(date) - Date.parse(prev[0])) / 864e5 > MAX_GAP) return null;
  const c = px / prev[1] - 1;
  return Math.abs(c) > MAX_MOVE ? null : c * 100;
}
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
const text = (o) => '{\n' + Object.keys(o).map((s) => `${JSON.stringify(s)}:${JSON.stringify(o[s])}`).join(',\n') + '\n}\n';
const market = (t) => { const m = JSON.parse(t).market; return m && m.priceDate && m.px > 0 ? [m.priceDate, m.px] : null; };

function main() {
  const i = process.argv.indexOf('--base'), base = i > 0 ? process.argv[i + 1] : 'HEAD';
  if (!/^[\w./~^-]+$/.test(base || '') || base[0] === '-') throw new Error('--base ต้องเป็น commit');
  const git = (args, input) => execFileSync('git', args, { cwd: ROOT, input, maxBuffer: 256 * 1024 * 1024 });
  const files = fs.readdirSync(path.join(ROOT, 'reports')).filter((f) => /\.json$/.test(f)), now = {}, old = {};
  for (const f of files) now[f.slice(0, -5)] = market(fs.readFileSync(path.join(ROOT, 'reports', f), 'utf8'));
  // อ่านเฉพาะไฟล์ที่ต่างจาก base ในคำสั่งเดียว
  const diff = git(['diff', '--name-only', '-z', base, '--', 'reports']).toString().split('\0').filter((f) => /^reports\/[^/]+\.json$/.test(f) && now[f.slice(8, -5)]);
  if (diff.length) {
    const buf = git(['cat-file', '--batch'], diff.map((f) => `${base}:${f}`).join('\n') + '\n');
    for (let at = 0, k = 0; k < diff.length; k++) {
      const nl = buf.indexOf(10, at), head = buf.toString('utf8', at, nl); at = nl + 1;
      if (/ missing$/.test(head)) continue;   // รายงานใหม่ ยังไม่มีราคาก่อนหน้า
      const n = +head.split(' ')[2]; old[diff[k].slice(8, -5)] = market(buf.toString('utf8', at, at + n)); at += n + 1;
    }
  }
  const out = next(load(), old, now);
  fs.writeFileSync(FILE, text(out));
  console.log(`price-prev: ${Object.keys(out).length} ตัว · รอบนี้ราคาขยับวัน ${Object.keys(old).filter((s) => old[s] && old[s][0] < now[s][0]).length} ตัว`);
}
module.exports = { next, change, load, FILE };
if (require.main === module) main();
