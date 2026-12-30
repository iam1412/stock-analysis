#!/usr/bin/env node
'use strict';
/**
 * update-loan-rates.js — อ่านดอกเบี้ยอ้างอิงจากหน้าของธนาคารเอง แล้วอัปเดต tools/loan-rates.json
 * รันโดย .github/workflows/update-loan-rates.yml ทุกวัน · รันมือ: node tools/update-loan-rates.js [--dry]
 *
 * exit 0 = เรียบร้อย · 2 = ไฟล์เผยแพร่ได้ แต่มีเรื่องให้คนดู (เขียน RATES_ISSUE_FILE) · 1 = ใช้ไม่ได้ ห้ามเผยแพร่
 * ★ ข้อความจากหน้าเว็บภายนอกไม่เข้าไฟล์หรือ issue เลย มีแค่ตัวเลขกับวันที่ที่ผ่านการตรวจ
 * ★ auto:false = GitHub เปิดหน้าไม่ได้ ใช้ค่าที่ตรวจจากเครื่องของทีม ไม่หาทางเลี่ยง · เตือนเมื่อไม่ได้ตรวจเกิน 30 วัน
 *   SCB และ TTB เปิดจากเครื่องทั่วไปได้: รันไฟล์นี้บนเครื่องตัวเองแล้วจะตรวจให้ด้วย (ใน GitHub ข้ามสองธนาคารนี้)
 * ★ แพ็กเกจ: float = ส่วนต่างจาก MRR รายปี (null = ดอกเบี้ยคงที่) → MRR เปลี่ยน y คิดใหม่เอง
 *   ตัวโปรโมชันไม่แก้อัตโนมัติ แค่ตรวจว่าหน้าธนาคารยังตรงกับที่เก็บไว้
 */
const fs = require('node:fs'), path = require('node:path');
const FILE = path.join(__dirname, 'loan-rates.json');
const MAX_STEP = 1, TOUCH_DAYS = 7, STALE_AUTO = 14, STALE_HAND = 30;
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

const textOf = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&ndash;|&#8211;|&minus;|&#8722;|[–−]/g, '-').replace(/\s+/g, ' ');
const iso = (y, m, d) => { const t = new Date(Date.UTC(y - 543, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null; };
const TH = `(\\d{1,2}) (${MONTHS.join('|')}) (25\\d\\d)`;
const thaiDate = (m, i) => m && iso(+m[i + 2], MONTHS.indexOf(m[i + 1]) + 1, +m[i]);
const N = '(\\d{1,2}\\.\\d{1,4})';
const one = (t, re) => { const m = new RegExp(re).exec(t); return m ? +m[1] : null; };

// หน้าอ้างอิงของแต่ละธนาคาร: read(text) → { mrr, mlr, mor, from } · อ่านไม่เจอ = null
const BANKS = {
  GSB: { url: 'https://www.gsb.or.th/service/loan-itr-1/', read: (t) => ({ mrr: one(t, `MINIMUM RETAIL RATE ${N}`), mlr: one(t, `MINIMUM LENDING RATE ${N}`), mor: one(t, `MINIMUM OVERDRAFT RATE ${N}`), from: thaiDate(new RegExp(`MINIMUM RETAIL RATE ${N}.{0,40}?วันที่ ${TH}`).exec(t), 2) }) },
  TTB: { url: 'https://www.ttbbank.com/th/rates/loan-interest-rates', read: (t) => { const m = new RegExp(`MLR ${N} ?% MOR ${N} ?% MRR ${N} ?%(?:.{0,80}?วันที่ ${TH})?`).exec(t); return m ? { mlr: +m[1], mor: +m[2], mrr: +m[3], from: m[4] ? thaiDate(m, 4) : null } : {}; } },
  LHB: { url: 'https://www.lhbank.co.th/th/personal/loans/credits-interest-rates/', read: (t) => { const m = new RegExp(`MLR ${N} MOR ${N} MRR ${N}(?:.{0,160}?วันที่มีผล ?: ?(\\d\\d)/(\\d\\d)/(25\\d\\d))?`).exec(t); return m ? { mlr: +m[1], mor: +m[2], mrr: +m[3], from: m[4] ? iso(+m[6], +m[5], +m[4]) : null } : {}; } },
  SCB: { url: 'https://www.scb.co.th/th/personal-banking/loans/ssme-loans/up-ngern-tun-jai/interest-rate', read: (t) => { const m = new RegExp(`MRR ตามประกาศ ณ วันที่ ${TH} = ${N} ?%`).exec(t); return m ? { mrr: +m[4], from: thaiDate(m, 1) } : {}; } },
};
// หน้าแพ็กเกจ: read(text) → { id: [ปี1, ปี2, ปี3, หลังจากนั้น] } ตัวเลขติดลบ = ส่วนต่างจาก MRR
const PACKS = {
  GSB: { url: 'https://www.gsb.or.th/personals/homeloan-re-finance-plus/', read: (t) => { const m = new RegExp(`ปีที่ 1 - 3 MRR - ${N}% MRR - ${N}% ปีที่ 4 เป็นต้นไป MRR - ${N}% MRR - ${N}%`).exec(t); return m ? { 'GSB-RF': [-m[1], -m[1], -m[1], -m[3]], 'GSB-RF0': [-m[2], -m[2], -m[2], -m[4]] } : {}; } },
  LHB: { url: 'https://www.lhbank.co.th/th/personal/loans/refinance/', read: (t) => {
    const out = {}; for (const m of t.matchAll(new RegExp(`(ไม่ )?ทำประกัน MRTA/MLTA (ไม่ )?ฟรีค่าจดจำนอง ${N}% ${N}% ${N}% MRR ?- ?${N}%`, 'g'))) { const id = m[1] ? (m[2] ? 'LH-RF3' : 'LH-RF4') : m[2] ? null : 'LH-RF2'; if (id) out[id] = [+m[3], +m[4], +m[5], -m[6]]; } return out; } },
};

const r3 = (v) => Math.round(v * 1000) / 1000, inRange = (v) => typeof v === 'number' && v > 3 && v < 12;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
const recalc = (x, refs) => { if (!x.float) return; const m = refs.find((r) => r.id === x.ref); x.y = x.y.map((v, i) => (x.float[i] == null ? v : r3(m.mrr + x.float[i]))); };

// pages = { banks: { id: text | null }, packs: { id: text | null } } (null = เปิดหน้าไม่ได้) → { data, notes, issues, changed, alive }
function plan(old, pages, today) {
  const data = JSON.parse(JSON.stringify(old)), notes = [], issues = [], seen = []; let changed = false, alive = 0;
  for (const r of data.refs) {
    if (!BANKS[r.id] || (r.auto === false && pages.banks[r.id] == null)) { const age = days(r.checked, today); if (age > STALE_HAND) issues.push(`${r.id}: ตรวจด้วยมือครั้งล่าสุด ${r.checked} (${age} วันก่อน)`); continue; }
    const t = pages.banks[r.id];
    if (t == null) { const age = days(r.checked, today); notes.push(`${r.id}: เปิดหน้าไม่ได้ ใช้ค่าเดิม ${r.mrr}`); if (age > STALE_AUTO) issues.push(`${r.id}: เปิดหน้าไม่ได้มา ${age} วัน`); continue; }
    const g = BANKS[r.id].read(t), ks = ['mrr', 'mlr', 'mor'].filter((k) => r[k] != null);
    if (!ks.every((k) => inRange(g[k]))) { issues.push(`${r.id}: เปิดหน้าได้ แต่หา ${ks.filter((k) => !inRange(g[k])).join(' ').toUpperCase()} ไม่พบ หน้าอาจเปลี่ยนรูปแบบ`); continue; }
    alive++;
    const diff = ks.filter((k) => Math.abs(r3(g[k]) - r[k]) > 1e-9);
    if (!diff.length) { seen.push(r); notes.push(`${r.id}: MRR ${r.mrr} ตรงเดิม`); continue; }
    const say = diff.map((k) => `${k.toUpperCase()} ${r[k]} เป็น ${r3(g[k])}`).join(', ');
    if (g.from && g.from > today) { notes.push(`${r.id}: ${say} มีผล ${g.from} รอถึงวันนั้น`); continue; }
    if (diff.some((k) => Math.abs(g[k] - r[k]) > MAX_STEP)) { issues.push(`${r.id}: ${say} เปลี่ยนเกิน ${MAX_STEP} จุด ยังไม่ใช้`); continue; }
    if (!g.from || g.from < r.from) { issues.push(`${r.id}: ${say} แต่วันที่มีผลไม่ชัด (${g.from || 'ไม่พบ'}) ยังไม่ใช้`); continue; }
    diff.forEach((k) => { r[k] = r3(g[k]); }); r.from = g.from; r.checked = today; changed = true; notes.push(`${r.id}: ${say} มีผล ${g.from}`);
  }
  for (const x of data.home) {
    recalc(x, data.refs);
    const t = pages.packs[x.ref];
    if (!PACKS[x.ref] || t == null) { const age = days(x.checked, today); if (age > STALE_AUTO) issues.push(`${x.id}: ตรวจแพ็กเกจไม่ได้มา ${age} วัน`); continue; }
    const want = x.y.map((v, i) => (x.float[i] == null ? v : x.float[i])), got = PACKS[x.ref].read(t)[x.id];
    if (got && same(got, want)) seen.push(x); else issues.push(`${x.id}: ตัวเลขแพ็กเกจบนหน้าธนาคารไม่ตรงกับที่เก็บไว้ (${got ? got.join(' / ') : 'ไม่พบ'} เทียบกับ ${want.join(' / ')})`);
  }
  // วันที่ตรวจขยับพร้อมกันเมื่อมีค่าเปลี่ยน หรือมีตัวที่เก่าเกิน 7 วัน — ไม่อย่างนั้นจะ commit และ deploy ทุกวัน
  if (changed || seen.some((x) => days(x.checked, today) > TOUCH_DAYS)) for (const x of seen) if (x.checked !== today) { x.checked = today; changed = true; }
  if (changed) data.checked = today;
  return { data, notes, issues, changed, alive };
}
function validate(d) {
  const bad = [], isIso = (s) => /^20\d\d-\d\d-\d\d$/.test(s);
  for (const r of d.refs) if (!inRange(r.mrr) || [r.mlr, r.mor].some((v) => v != null && !inRange(v)) || !isIso(r.from) || !isIso(r.checked)) bad.push(r.id);
  for (const x of d.home) if (x.y.length !== 4 || !x.y.every((v) => v > 0 && v < 15) || !isIso(x.checked) || !d.refs.some((r) => r.id === x.ref)) bad.push(x.id);
  return bad;
}
// หนึ่งรายการต่อบรรทัด ให้ diff อ่านง่าย
const dump = (d) => `{\n  "checked": ${JSON.stringify(d.checked)},\n${['refs', 'home', 'car'].map((k) => `  "${k}": [${d[k].length ? '\n' + d[k].map((x) => '    ' + JSON.stringify(x)).join(',\n') + '\n  ' : ''}]`).join(',\n')},\n  "tax": ${JSON.stringify(d.tax)}\n}\n`;

async function page(url) {
  const host = new URL(url).host;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; loan-rate-check)', 'accept-language': 'th,en;q=0.8' }, signal: AbortSignal.timeout(30000) });
      if (new URL(r.url).host !== host || new URL(r.url).protocol !== 'https:') return null;
      if (r.ok) { const s = await r.text(); return s.length < 5e6 ? textOf(s) : null; }
      if (r.status < 500) return null;
    } catch { /* ลองอีกครั้ง */ }
    if (!i) await new Promise((ok) => setTimeout(ok, 3000));
  }
  return null;
}
async function main() {
  const old = JSON.parse(fs.readFileSync(FILE, 'utf8')), today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const skip = (id) => process.env.GITHUB_ACTIONS && old.refs.some((r) => r.id === id && r.auto === false);
  const get = async (o) => Object.fromEntries(await Promise.all(Object.entries(o).filter(([k]) => !skip(k)).map(async ([k, v]) => [k, await page(v.url)])));
  const [banks, packs] = await Promise.all([get(BANKS), get(PACKS)]);
  const p = plan(old, { banks, packs }, today), bad = validate(p.data);
  const list = (xs) => xs.map((x) => `- ${x}`).join('\n');
  const sum = `### ดอกเบี้ยธนาคาร ${today}\n\n${list(p.notes)}\n${p.issues.length ? `\n**ต้องดู**\n${list(p.issues)}\n` : ''}`;
  console.log(sum); if (process.env.RATES_SUMMARY_FILE) fs.writeFileSync(process.env.RATES_SUMMARY_FILE, sum);
  if (!p.alive) { console.error('อ่านไม่ได้ทุกธนาคาร'); return 1; }
  if (bad.length) { console.error('ผลไม่ผ่านการตรวจ: ' + bad.join(' ')); return 1; }
  if (p.changed && !process.argv.includes('--dry')) fs.writeFileSync(FILE, dump(p.data));
  if (!p.issues.length) return 0;
  if (process.env.RATES_ISSUE_FILE) fs.writeFileSync(process.env.RATES_ISSUE_FILE, `ตรวจเมื่อ ${today}\n\n${list(p.issues)}\n\nแก้ที่ \`tools/loan-rates.json\` แล้วอัปเดต \`checked\` ของรายการนั้น (วิธี: docs/tools.md)\n`);
  return 2;
}
if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 1; });
module.exports = { BANKS, PACKS, textOf, plan, validate, dump };
