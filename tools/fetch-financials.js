#!/usr/bin/env node
'use strict';
/**
 * fetch-financials.js — งบย้อนหลังรายปี (รายได้ กำไรสุทธิ กระแสเงินสดอิสระ ROE) → financials.json ที่ราก repo
 *
 * ใช้:  node tools/fetch-financials.js SYM [SYM…]      ดึง/อัปเดตเฉพาะตัว
 *       node tools/fetch-financials.js --missing       ดึงเฉพาะรายงานที่ยังไม่มีในไฟล์
 *       node tools/fetch-financials.js --older 90      ดึงใหม่เฉพาะแถวที่เก่ากว่า 90 วัน
 *
 * งบใหม่หลังประกาศผลประกอบการ: tools/refresh-financials.js ทำให้ทุกสัปดาห์ (.github/workflows/update-financials.yml) พร้อมด่านตรวจหน่วย สกุลเงิน และเครื่องหมาย
 * build.js อ่านไฟล์นี้ไปทำตาราง "งบย้อนหลัง" และเติม ROE ในตารางเทียบ — ไม่แตะ reports/ และไม่ใช้คิดมูลค่าเหมาะสม
 * แหล่ง: StockAnalysis ผ่านตัวดึงเดียวกับ fetch-fundamentals.js · จังหวะช้า (2 ตัวพร้อมกัน) · เจอ 403/429 หยุดทั้งรอบทันที ไม่ลองซ้ำ
 */
const fs = require('fs');
const path = require('path');
const F = require('./fetch-fundamentals.js');
const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'financials.json');
const YEARS = 5;

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const sig = (v, d = 5) => (v == null ? null : Number(v.toPrecision(d)));
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** (บริสุทธิ์) หน้า income/cash/ratios → { cur, ttm, fy:[ใหม่ → เก่า] } · เรียงตามวันปิดงบ ไม่ใช่ตำแหน่งคอลัมน์ (แต่ละหน้ามีจำนวนปีไม่เท่ากันได้) */
function toRecord(inc, cash, ratios, date) {
  const dk = F.finRow(inc, ['datekey']) || [];
  const col = (page, aliases) => {
    const keys = page ? F.finRow(page, ['datekey']) || [] : [], row = page ? F.finRow(page, aliases) || [] : [];
    return new Map(keys.map((k, i) => [k, n(row[i])]));
  };
  // สกุลของงบต้องตรงกันทุกหน้า — ไม่ตรง = ไม่ใช้หน้านั้น
  const same = (p) => (p && inc && p.currency === inc.currency ? p : null);
  const rev = col(inc, ['revenue']), ni = col(inc, ['netIncome', 'netinccmn', 'netinc']), fcf = col(same(cash), ['fcf']), roe = col(ratios, ['roe']);
  const cell = (k) => ({ rev: sig(rev.get(k) ?? null), ni: sig(ni.get(k) ?? null), fcf: sig(fcf.get(k) ?? null), roe: roe.get(k) == null ? null : Math.round(roe.get(k) * 1000) / 10 });
  const has = (c) => c.rev != null || c.ni != null;
  const fy = dk.filter((k) => ISO.test(k)).slice(0, YEARS).map((k) => ({ end: k, ...cell(k) })).filter(has);
  const ttm = dk.includes('TTM') ? cell('TTM') : null;
  return { cur: inc.currency || null, at: date, ttm: ttm && has(ttm) ? ttm : null, fy };
}

const load = () => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {});
// หนึ่งหุ้นต่อบรรทัด → diff อ่านง่ายและ merge ไม่ชน
const dump = (o) => '{\n' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + JSON.stringify(o[k])).join(',\n') + '\n}\n';
// เขียนไฟล์ชั่วคราวแล้วเปลี่ยนชื่อ: หยุดกลางคันต้องไม่ทิ้งไฟล์ครึ่งเดียว
const save = (o) => { fs.writeFileSync(FILE + '.tmp', dump(o)); fs.renameSync(FILE + '.tmp', FILE); };
const refused = (e) => /HTTP (403|429)/.test(String(e && e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchOne(sym, th, date) {
  const src = th ? sym : sym.replace(/-([A-Z])$/, '.$1');   // หุ้นหลายคลาส: เราใช้ BRK-B แหล่งใช้ BRK.B
  const get = async (subs) => { const p = await F.fetchFinPage(src, th, subs); await sleep(150); return p; };
  const opt = async (subs) => { try { return await get(subs); } catch (e) { if (refused(e)) throw e; return null; } };
  const inc = await get(['income-statement/']);
  return toRecord(inc, await opt(['cash-flow-statement/']), await opt(['ratios/']), date);
}

async function main(argv) {
  const all = fs.readdirSync(path.join(ROOT, 'reports')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  const cur = load(), today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
  const oi = argv.indexOf('--older'), days = oi >= 0 ? Number(argv[oi + 1]) : null;
  let todo = argv.includes('--missing') ? all.filter((s) => !cur[s])
    : days != null ? all.filter((s) => cur[s] && (Date.parse(today) - Date.parse(cur[s].at)) / 864e5 > days)
      : argv.filter((a) => !a.startsWith('--')).map((s) => s.toUpperCase());
  const bad = todo.filter((s) => !all.includes(s));
  if (!todo.length || bad.length) { console.error(bad.length ? 'ไม่มีรายงาน: ' + bad.join(' ') : 'ไม่มีอะไรต้องดึง'); return bad.length ? 1 : 0; }
  let i = 0, ok = 0, stop = null; const fail = [];
  const worker = async () => {
    while (i < todo.length && !stop) {
      const s = todo[i++];
      const th = JSON.parse(fs.readFileSync(path.join(ROOT, 'reports', s + '.json'), 'utf8')).currency === 'THB';
      try { const r = await fetchOne(s, th, today); if (r.fy.length) { cur[s] = r; ok++; } else fail.push(s + ': ไม่มีงบรายปี'); } catch (e) {
        if (refused(e)) { stop = `${s}: ${e.message}`; break; }
        fail.push(`${s}: ${e.message}`);
      }
      if (ok && ok % 25 === 0) { save(cur); console.log(`${i}/${todo.length}`); }
    }
  };
  await Promise.all([worker(), worker()]);
  save(cur);
  console.log(`✓ ${ok} ตัว · ไม่ได้ ${fail.length}`); fail.forEach((x) => console.log('  - ' + x));
  if (stop) { console.error('🛑 แหล่งปฏิเสธ หยุดแล้ว — ' + stop); return 2; }
  return 0;
}
module.exports = { toRecord, dump, load, save, refused, fetchOne };
if (require.main === module) main(process.argv.slice(2)).then((c) => process.exit(c)).catch((e) => { console.error(e); process.exit(1); });
