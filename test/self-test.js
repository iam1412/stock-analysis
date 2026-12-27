#!/usr/bin/env node
'use strict';

/**
 * self-test.js — meta-test ของ check-reports.js
 * พิสูจน์ว่า quality gate ทำงานถูก 2 ทาง:
 *   - ไม่ false-positive : รายงานจริงที่ดีต้องผ่าน (0 error)
 *   - ไม่ false-negative : เมื่อจงใจใส่ข้อบกพร่อง check ที่เกี่ยวข้องต้อง "จับได้"
 *
 * ⚠️ กติกา fixture (บทเรียน 2026-07-13: 49e2e08 ทำ BBL เปลี่ยน → literal เก่าหาไม่เจอ
 *    → mutation กลายเป็น no-op เงียบ → fail 17 เคส ต้อง sync มือใน bc9788c):
 *   - mutation ทุกตัว "derive ค่าจากรายงานจริง ณ ตอนรัน" (buildCtx + regex เชิงโครงสร้าง)
 *     ห้าม hardcode literal ราคา/FV/MOS/จุดกราฟ จาก BBL.html — BBL โดน UPDATE ได้เสมอ
 *   - mutation ที่ apply แล้ว "ไม่เปลี่ยนอะไร" = fail ทันที (anchor เพี้ยน) ไม่ปล่อยผ่านเงียบ
 *   - เคสที่ขึ้นกับโซนค่าของฐาน (เช่น W06 โซน MOS) ต้อง "บังคับโซนเอง" ใน mutation
 *     ไม่พึ่งว่าฐานบังเอิญอยู่โซนไหน
 *   - เคส reject ที่ set "ข้อความคงที่" ลงช่องที่ cron เขียนเองได้ (ป้าย .chg / ช่องส่วนต่างจากราคา)
 *     ต้องบังคับฐานให้ต่างจากข้อความนั้นเสมอ (ส่ง `from` ให้ reject) — ไม่งั้นวันที่ราคาพา cron
 *     ไปเขียน "ข้อความเดียวกันเป๊ะ" mutation จะกลายเป็น no-op แล้ว guard ฟ้องปลอม
 *     (เจอจริง 2 ก.ย. 69: E36 + ป้าย "≈ ทรงตัว (รอบปี)" พังที่ ฿150 แต่ผ่านที่ ฿170/185/200/215/240)
 *   - ★ คู่แฝดของข้อ 2: "ไฟล์เปลี่ยนแต่ความหมายไม่เปลี่ยน" — guard ที่เทียบไบต์ (`mutated !== base`)
 *     ผ่านได้ด้วยความต่างเชิงรูปแบบล้วน ๆ (เช่น "+0.0" กับ "0") ทั้งที่ปริมาณที่ checker อ่านเท่าเดิม
 *     ⇒ เคสที่ตั้งฉากด้วย "ค่าตัวเลข" ต้อง assert ปริมาณที่ checker ใช้จริงด้วยเสมอ ไม่ใช่แค่ว่าไฟล์ต่าง
 *     (เจอจริง 2 ก.ย. 69: เคส W17 พลิกสูตร %/ปี พังที่ ฿250 เพราะช่อง Base ได้ผลตอบแทน −0%
 *      ⇒ CAGR = linear ⇒ Math.sign(0)=0 ⇒ เขียนค่าเดิมกลับ แต่ `flipped !== fresh` ยังผ่าน)
 *
 * รัน: node test/self-test.js   (หรือ npm run test:self)
 * exit 0 = checker เชื่อถือได้, 1 = checker มีบั๊ก (หรือฐาน BBL เปลี่ยนโครงสร้างจน derive ไม่ได้)
 */

const fs = require('fs');
const path = require('path');
const { checkHtml, buildCtx, firstNum, FISCAL_REF_SRC, CHECKS } = require('./check-reports');
const { expandReport } = require('../build.js');  // BBL เป็น content-only template → expand เป็น HTML เต็มก่อน (เหมือน gate)

// ฐาน = fixture แช่แข็ง (test/fixtures/BBL.html) — ไม่ใช่ไฟล์จริงที่ cron แก้ทุกวัน (บทเรียน 22–24 ส.ค. 69)
const FX = require('./fixtures');
const RM = require('../tools/report-meta.js');   // เจ้าของเดียวของ regex stock-meta/report-data/.px
const base = expandReport(FX.BBL_V2());
// ★ 23 ก.ย. 69 (v1 codepath gap-close): base ย้ายจาก FX.BBL() (v1) → FX.BBL_V2() หลัง check-reports.js
//   ปฏิเสธไฟล์ที่ไม่ใช่ v2 แล้ว (v2Err/V2SCHEMA) — v1 ทั้งคลังถูก migrate ครบตั้งแต่ 23 ก.ย. 69 (open-items #14/#36)
//   เคสที่ตั้งใจทดสอบพฤติกรรม "ไฟล์ v1 จริง ๆ" (ไม่ใช่แค่ mutate JSON ให้ v2 เสีย) ยังต้องใช้ v1Base นี้ตรง ๆ
//   ไม่ใช่ base — ดู V2SCHEMA/W24/V2TOKENS "ใบ v1" ท้ายไฟล์ที่พลิกจาก "v1 เงียบ" เป็น "v1 ถูกปฏิเสธ" แล้ว
const v1Base = expandReport(FX.BBL());
process.env.STALE_TODAY = FX.TODAY;   // E27/W09 วัดจากวันนี้ที่ตรึงไว้ — ทุกเคสที่เปลี่ยนค่านี้ต้องคืนเป็น FX.TODAY

// ── derive ค่าจริงของฐาน (ตัวเลขทั้งหมดใน mutation คำนวณจากตรงนี้ — ไม่มี literal) ──
const grab = (re, h) => { const m = String(h).match(re); return m ? m[1] : null; };
const C = buildCtx(base, 'BBL.html');
const PX = C.px;                       // ราคา header
const FV = C.fvBox;                    // Fair Value ในกล่อง
const MOS = FV != null && PX != null ? (FV - PX) / FV * 100 : null;
const iPE = C.methods.findIndex((m) => /P\/E/i.test(m.name) && !/P\/BV/i.test(m.name));
const iPBV = C.methods.findIndex((m) => /P\/BV/i.test(m.name));

// precondition ของฐาน — โครงต้องครบพอให้ derive ได้ ไม่งั้นบอกตรง ๆ ว่าอะไรหาย (อย่าปล่อยไป fail รายเคสแบบงง ๆ)
{
  const missing = [];
  const need = (cond, what) => { if (!cond) missing.push(what); };
  need(PX != null, 'ราคา header (.px)');
  need(FV != null, 'Fair Value (.fv-box .r)');
  need(C.mosBig != null, 'MOS (.mos-verdict .big)');
  need(C.baseEPS != null, 'EPS ฐาน (hint section 6)');
  need(C.priceAge != null, 'วันที่ราคา (header)');
  need(!!C.chg, 'ป้าย change (.chg)');
  need(C.rd && C.rd.ok && C.rd.data.chart && Array.isArray(C.rd.data.chart.data) && C.rd.data.chart.data.length >= 2, 'report-data.chart.data');
  need(C.sm && C.sm.ok && typeof C.sm.data.price === 'number', 'stock-meta (JSON)');
  need(C.scenarios.length >= 3 && C.scenarios.every((s) => s.tgt != null && s.eps != null && s.pe != null && s.g != null), 'scenario Bear/Base/Bull ครบ (tgt/eps/pe/g)');
  need(iPE >= 0 && iPBV >= 0, 'วิธีประเมิน P/E + P/BV (.vmethod)');
  if (iPE >= 0) {
    const d = C.methods[iPE].desc;
    need(firstNum(grab(/EPS[^0-9\-]*([0-9]+(?:\.[0-9]+)?)/i, d)) != null && firstNum(grab(/([0-9]+(?:\.[0-9]+)?)\s*x\b/i, d)) != null, 'desc วิธี P/E parse EPS×P/E ได้');
  }
  if (missing.length) {
    console.error('\n❌ ฐาน BBL ขาดโครงที่ fixture ต้องใช้ derive ค่า: ' + missing.join(' · '));
    console.error('   (รายงานเปลี่ยนโครงสร้าง? แก้ anchor ใน test/self-test.js ให้ตรงโครงใหม่)\n');
    process.exit(1);
  }
}

// ── helpers สร้าง mutation ──
const numStr = (v) => String(Math.round(v * 100) / 100);
const fmtPct = (v) => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 10) / 10) + '%';
// แทน "กลุ่มที่ 2" ของ pattern (prefix)(value)(suffix) ด้วยค่าใหม่ — pattern ยึดโครงสร้าง ไม่ยึดค่า
const mut3 = (re, val) => (h) => h.replace(re, (m, a, v, b) => a + val + b);
// แก้บล็อก JSON (stock-meta / report-data) แบบ parse → แก้ → stringify — ไม่ต้อง match ตัวเลขในไฟล์เลย
const mutJson = (id, fn) => (h) => h.replace(
  new RegExp(`(<script[^>]*id="${id}"[^>]*>)([\\s\\S]*?)(</script>)`, 'i'),
  (m, a, json, b) => { const d = JSON.parse(json); fn(d); return a + JSON.stringify(d) + b; });
// replace เฉพาะช่วงหลัง marker (กัน pattern เดียวกันไป match ที่อื่นก่อน เช่น "กรอบ" ของ P/E ในตาราง metric)
const mutSlice = (marker, re, repl) => (h) => { const i = h.indexOf(marker); return i === -1 ? h : h.slice(0, i) + h.slice(i).replace(re, repl); };
// แก้ทั้งช่องค่า (.v) และคำอธิบาย (.d) ของการ์ดที่ป้ายตรงกับ label — ใช้ร่วมหลายบล็อก (E43/W16 conv() · W19/W20)
// (ยกขึ้นมาระดับไฟล์ — เดิมประกาศซ้ำเฉพาะในบล็อก W19/W20 เท่านั้น)
const setKVD = (label, v, d) => (h) => h.replace(
  new RegExp(`(<div class="k">${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</div>\\s*<div class="v[^"]*"[^>]*>)([\\s\\S]*?)(</div>\\s*<div class="d[^"]*"[^>]*>)([\\s\\S]*?)(</div>)`),
  (m, a, ov, b, od, z) => a + v + b + d + z);
// แทรกการ์ด k/v/d ใบใหม่เป็นใบแรกของแถบ metric — ใช้ตั้งฉากที่ฐานไม่มีการ์ดนั้น (E43/W16 · W22/W23)
// (ยกขึ้นมาระดับไฟล์ — เดิมประกาศในบล็อก E43/W16 บล็อกเดียว)
const addCardKV = (label, v, d) => (h) => h.replace('<div class="metric">',
  `<div class="metric"><div class="k">${label}</div><div class="v">${v}</div><div class="d">${d}</div></div><div class="metric">`);
// แทน .mval ตัวที่ idx (ลำดับเดียวกับ C.methods)
const mutMval = (idx, val) => (h) => { let i = -1; return h.replace(/(<div class="mval">\s*[฿$]?)([0-9.,]+)(<\/div>)/g, (m, a, v, b) => (++i === idx ? a + val + b : m)); };
// เปลี่ยนข้อความป้าย change ใน header
const setChg = (txt) => (h) => h.replace(/(<div class="chg"[^>]*>)([\s\S]*?)(<\/div>)/i, (m, a, v, b) => a + txt + b);
// เปลี่ยนข้อความช่อง "ส่วนต่างจากราคา" ใน verdict
const setDiffCell = (txt) => (h) => h.replace(/(ส่วนต่างจากราคา<\/div>\s*<div class="v"[^>]*>)([\s\S]*?)(<\/div>)/, (m, a, v, b) => a + txt + b);
const addDays = (iso, d) => new Date(Date.parse(iso) + d * 86400000).toISOString().slice(0, 10);

let n = 0, fails = 0;
// detail = ค่าที่วัดได้จริง ณ ตอนรัน — พิมพ์เฉพาะตอนตก (ผู้เรียกหลายสิบจุดส่งมาอยู่แล้ว แต่เดิมถูกทิ้งเงียบ)
const ok = (cond, desc, detail) => { n++; if (cond) console.log('  ✓ ' + desc); else { console.log('  ✗ ' + desc + (detail == null ? '' : '  — ' + detail)); fails++; } };
const errIds = (r) => new Set(r.errors.map((x) => x.id));
const allIds = (r) => new Set([...r.errors, ...r.warnings].map((x) => x.id));
// E-policy (ท้ายไฟล์): id ที่มีเคส convergence (mutate → check ยิง → healer → check เงียบ) ที่พิสูจน์แล้วในไฟล์นี้
// ต้องประกาศก่อนทุกบล็อกที่ลงทะเบียน (cycle helper · บล็อก W17 · conv() ของ E41/E42/E43/W16)
const CONVERGED = new Set();

// convergence helper (E-policy): ค้าง → healer → เงียบ + idempotent — ใช้ร่วมกันทุกบล็อก
// (ยกขึ้นมาระดับไฟล์ — เดิมประกาศซ้ำ 2 จุด: บล็อก E41/E42 และบล็อก E43/W16)
const DVc = require('../tools/derived-values.js');
const healed = (h) => DVc.patchDerived(h, PX).html;
const conv = (id, h, desc) => {
  ok(allIds(checkHtml(h, 'BBL.html')).has(id), `${desc} → ${id} ยิง`);
  const once = healed(h);
  ok(!allIds(checkHtml(once, 'BBL.html')).has(id) && healed(once) === once, `${desc} → healer ทำให้ ${id} เงียบ + idempotent`);
  CONVERGED.add(id);
};

// convV2 (E-policy ระยะ 2 ส่วน D Task 13 · แก้ตาม review รอบ 1 Finding 1/R2): เคส convergence ของไฟล์ v2 ที่ "ซ่อมจริง"
// ★ เวอร์ชันเดิม (ก่อน fix round 1) reset ไป expand fixture ที่ "ไม่เคยเสีย" แทนการซ่อม `broken` ตัวเดิม — พิสูจน์แค่
//   "ไฟล์ที่ไม่เคยเสีย ไม่เสีย" (เกือบ tautology) ไม่ใช่ "มีตัวซ่อมอัตโนมัติจริง" ตามที่ review ชี้ — เวอร์ชันนี้แก้แล้ว:
//   healFn ต้องเป็นฟังก์ชันจริงที่ production เรียก (เช่น mirrorStockMetaV2 ที่ patchReport/healDerived ทาง v2 เรียก)
//   รับ/คืน **raw HTML ก่อน expand** แล้วซ่อม `broken` ตัวเดิมจริง ๆ (ไม่ใช่ตัวจำลอง/ไม่ใช่ reset ไปใช้ของสด)
// mutRawFn: mutate JSON บนไฟล์ v2 ดิบ (ก่อน expand) ให้เสีย — ใช้ mutJson(scriptId, fn) จากด้านบน
const convV2 = (id, mutRawFn, healFn, desc) => {
  const raw = FX.BBL_V2();
  const broken = mutRawFn(raw);
  if (broken === raw) { ok(false, `${desc} → mutation ไม่เปลี่ยนอะไร (anchor ไม่ match — โครง BBL-v2 เปลี่ยน?)`); return; }
  const brokenExpanded = expandReport(broken);
  ok(allIds(checkHtml(brokenExpanded, 'BBL.html', { source: broken })).has(id), `${desc} → ${id} ยิง (v2 JSON เสีย)`);
  const healedRaw = healFn(broken);
  ok(healedRaw !== broken, `${desc} → ตัวซ่อมแก้ไฟล์จริง (ไม่ใช่ no-op)`);
  const healedExpanded = expandReport(healedRaw);
  ok(!allIds(checkHtml(healedExpanded, 'BBL.html', { source: healedRaw })).has(id), `${desc} → ตัวซ่อมจริงทำให้ ${id} เงียบ`);
  const healedTwice = expandReport(healFn(healedRaw));
  ok(healedExpanded === healedTwice, `${desc} → ซ่อมซ้ำไม่เปลี่ยน (idempotent)`);
  CONVERGED.add(id);
};

console.log('\n🧪 self-test: ความถูกต้องของ check-reports.js\n');

// ★ 23 ก.ย. 69 (v1 codepath gap-close): checkHtml/V2TOKENS อ่าน ctx.source เพื่อดูว่า 13 ช่องบังคับเป็น
//   token จริงไหม — ไม่ส่ง opts.source ⇒ ctx.source = html (มิวเทตแล้ว หลัง expand) ⇒ ทุกช่องดูเป็น literal
//   ⇒ ยิงทั้งใบ (ตั้งใจ — เอกสารเดิมบอกว่า "ทาง production ทุกเส้นส่ง source ครบแล้ว") แต่ mutation ส่วนใหญ่ใน
//   ไฟล์นี้ไม่ได้ตั้งใจทดสอบ V2TOKENS เลย ⇒ ส่ง source = ต้นฉบับ v2 ดิบที่ยังไม่ mutate (token ครบ) เป็นค่าเริ่มต้น
//   เพื่อไม่ให้ V2TOKENS กลบเสียงเช็คที่ตั้งใจทดสอบจริง (ไม่กระทบเคสที่ from=v1Base — ctx.v2=false บนนั้นอยู่แล้ว
//   จึง V2TOKENS ไม่ทำงานไม่ว่า source จะเป็นอะไร)
const DEFAULT_SOURCE = FX.BBL_V2();

// 1) ของดีต้องผ่าน (ไม่ false-positive)
const pristine = checkHtml(base, 'BBL.html', { source: DEFAULT_SOURCE });
const baseAll = allIds(pristine);
ok(pristine.errors.length === 0, 'รายงานจริง (BBL) ผ่านโดยไม่มี error' + (pristine.errors.length ? ' — got ' + [...errIds(pristine)].join(',') : ''));

// 2) จงใจทำพัง — check ที่เกี่ยวข้องต้องจับได้ (ไม่ false-negative)
//    guard: mutate แล้วไฟล์ต้อง "เปลี่ยนจริง" — ไม่งั้น = anchor หาไม่เจอ (โครง BBL เปลี่ยน) ให้ fail ดัง ๆ
//    (from = ฐานอื่นที่ "บังคับโซนเอง" มาแล้ว — คู่กับพารามิเตอร์ชื่อเดียวกันของ reject() ข้างล่าง · ดูเคส W06)
const expect = (id, level, mutate, desc, from) => {
  const src = from || base;
  const mutated = mutate(src);
  if (mutated === src) { ok(false, `${desc} → mutation ไม่เปลี่ยนอะไร (anchor ไม่ match — โครง BBL เปลี่ยน? แก้ pattern ใน self-test)`); return; }
  const r = checkHtml(mutated, 'BBL.html', { source: DEFAULT_SOURCE });
  const set = level === 'warn' ? allIds(r) : errIds(r);
  ok(set.has(id), `${desc} → ต้องเจอ ${id}` + (set.has(id) ? '' : ' (เจอ: ' + [...set].join(',') + ')'));
};
// ยืนยันว่า check หนึ่ง "ไม่" ฟ้อง (กัน false-positive) — precondition: ฐานเองต้องไม่ติด id นั้นอยู่ก่อน
// (from = ฐานอื่นที่ "บังคับโซนเอง" มาแล้ว — ใช้เมื่อ BBL จริงอาจติด id นั้นตามราคาของวันนั้น ดูเคส W06)
const reject = (id, mutate, desc, from) => {
  const src = from || base;
  const pre = from ? allIds(checkHtml(from, 'BBL.html', { source: DEFAULT_SOURCE })) : baseAll;
  if (pre.has(id)) { ok(false, `${desc} → ฐาน BBL ติด ${id} อยู่แล้ว (reject ทดสอบไม่ได้ — แก้รายงานหรือ fixture)`); return; }
  const mutated = mutate(src);
  if (mutated === src) { ok(false, `${desc} → mutation ไม่เปลี่ยนอะไร (anchor ไม่ match — โครง BBL เปลี่ยน? แก้ pattern ใน self-test)`); return; }
  const r = checkHtml(mutated, 'BBL.html', { source: DEFAULT_SOURCE });
  ok(!allIds(r).has(id), `${desc} → ต้องไม่เจอ ${id}` + (allIds(r).has(id) ? ' (แต่ดันเจอ!)' : ''));
};
// ฐานตามสภาพจริง (ไม่ mutate) ต้องไม่ติด id
const rejectBase = (id, desc) => ok(!baseAll.has(id), `${desc} → ต้องไม่เจอ ${id}` + (baseAll.has(id) ? ' (แต่ดันเจอ!)' : ''));

expect('E01', 'error', (h) => h.replace(/<!DOCTYPE html>/i, ''), 'ลบ DOCTYPE');
expect('E02', 'error', (h) => h.replace('lang="th"', 'lang="en"'), 'เปลี่ยน lang เป็น en');
expect('E04', 'error', (h) => h.replace(/<title>[\s\S]*?<\/title>/i, '<title>วิเคราะห์หุ้น — Dashboard</title>'), 'title ไม่มีชื่อย่อหุ้น');
expect('E06', 'error', (h) => h.replace('<div class="n">8</div>', '<div class="n">9</div>'), 'section 8 หาย');
expect('E10', 'error', (h) => h.replace(/ไม่ใช่คำแนะนำ[\s\S]*?หลักทรัพย์/, 'ข้อมูลทั่วไป'), 'ลบ disclaimer');
expect('E13', 'error', (h) => h.replace('<h1>', '<h1>[SYMBOL] '), 'แทรก placeholder [SYMBOL]');
expect('E13', 'error', (h) => h.replace('<div class="sub">', '<div class="sub">{{COMPANY}} '), 'เหลือ {{token}} จากโครงต้นแบบ (skeleton) ที่ยังไม่เติม');
expect('E14', 'error', (h) => h.replace('<div class="sub">', '<div class="sub">undefined '), 'แทรก "undefined" ในเนื้อหา');
expect('E15', 'error', mut3(/(const\s+FV\s*=\s*)([0-9.]+)()/, numStr(FV * 1.5)), 'FV ใน JS ไม่ตรงกล่อง');
// ★ 23 ก.ย. 69: ctx.mosBig ของ v2 มาจาก JSON derive (dv.mosShown) ไม่ใช่อ่าน .big ที่ render แล้ว ⇒ มิวเทต
//   .big ที่ render แล้วไม่มีผลกับ v2 (checker เห็นค่าเดิมจาก JSON เสมอ) — เคสนี้ทดสอบ "อ่าน .big ไม่ตรง JSON"
//   ซึ่งเป็นเส้นทางของ v1 (อ่าน .big ตรง ๆ) โดยเฉพาะ ⇒ ต้องยืนบน v1Base
expect('E16', 'error', mut3(/(<div class="big">)([\s\S]*?)(<\/div>)/, fmtPct(MOS + 40)), 'MOS โชว์เพี้ยน +40 จุด% จาก (FV−ราคา)/FV', v1Base);
expect('E33', 'error', (h) => h.replace('var(--badge)', 'var(--orange-missing)'), 'อ้าง CSS var ที่ไม่ถูกนิยาม (เคส HMPRO badge → var(--orange) ก่อนเพิ่มในพาเลต)');
reject('E33', (h) => h.replace('var(--badge)', 'var(--ghost, #000)'), 'var(--x, fallback) มี fallback = ตั้งใจ → ต้องไม่ฟ้อง E33');
expect('W01', 'warn', mut3(/(<div class="tgt">\s*[฿$]?)([0-9.,]+)(<\/div>)/, numStr(C.scenarios[0].tgt * 4)), 'scenario target เพี้ยน (EPS×P/E ไม่ตรง)');
// W01 รู้จัก "รวมปันผล" (18 ส.ค. 69): หัวการ์ด scenario เขียนว่ารวมปันผล ⇒ ช่องเป้า = EPS×P/E + ปันผลสะสม 3 ปี
// (วัดจริง 48/57 ฉากใน 22 ใบที่เคยฟ้อง ตรงเป๊ะด้วยสูตรนี้ — เดิม checker บวกขาปันผลไม่เป็นเลยฟ้องยกชุด)
{
  const scn0 = C.scenarios[0];
  if (scn0 && scn0.eps != null && scn0.pe != null && scn0.div) {
    const setTgt = (v) => mut3(/(<div class="tgt">\s*[฿$]?)([0-9.,]+)(<\/div>)/, numStr(v));
    reject('W01', setTgt(scn0.eps * scn0.pe + scn0.div), 'เป้า = EPS×P/E + ปันผลสะสม (นิยาม "รวมปันผล") → ต้องเงียบ');
    reject('W01', setTgt(scn0.eps * scn0.pe), 'เป้า = EPS×P/E เปล่า ๆ (ไม่รวมปันผล) → ยังต้องเงียบ รับได้ทั้งสองนิยาม');
    expect('W01', 'warn', setTgt(scn0.eps * scn0.pe + scn0.div * 6), 'บวกปันผลเกินจริง 6 เท่า → ต้องฟ้อง');
  }
}
expect('W02', 'warn', (h) => h.replace('<div class="sub">', `<div class="sub">ราคา ${C.isTHB ? '$' : '฿'}999 `), 'แทรกสกุลเงินปน (คนละสกุลกับรายงาน)');
expect('E18', 'error', mut3(/(จุดซื้อ[^<]*20\s*%<\/div>\s*<div class="v[^"]*">\s*[฿$]?)([0-9.,]+)()/, numStr(FV)), 'จุดซื้อ MOS20 ≠ FV×0.8');
expect('E19', 'error', mut3(/(getElementById\("mCur"\)\.style\.left\s*=\s*gpos\()([0-9.]+)(\))/, numStr(PX * 1.5)), 'gauge marker ปัจจุบันไม่ตรงราคา');
expect('E20', 'error', mutSlice('class="fv-box"', /(กรอบ\s*[฿$]?\s*)([0-9.,]+)(\s*[–\-]\s*[฿$]?\s*)([0-9.,]+)/, `$1${numStr(FV * 1.5)}$3${numStr(FV * 1.6)}`), 'Fair Value อยู่นอกกรอบ');
// ★ 23 ก.ย. 69: เหตุผลเดียวกับ E16 ข้างบน — mosBig ของ v2 ไม่อ่านจาก .big ที่ render แล้ว → v1Base
expect('W04', 'warn', (h) => mut3(/(class="mos-verdict )(bad|ok|good)(")/, 'bad')(mut3(/(<div class="big">)([\s\S]*?)(<\/div>)/, '+50%')(h)), 'สี verdict (bad) ขัดกับ MOS สูง (+50% = โซน good)', v1Base);
expect('W05', 'warn', mutMval(iPBV, numStr(FV * 1.5)), 'FV ไม่ใกล้ค่าเฉลี่ยวิธี (ขาห่างกัน ≤2× = ทางเฉลี่ยปกติ)');
// ── W05 รู้จักกฎ 0.4c (18 ส.ค. 69) — การ์ด "บริบท" ไม่เข้าเฉลี่ย · dispersion >2×/คนละเครื่องหมาย ⇒ FV ต้อง = ขาเดียว หรือค่าเฉลี่ยกลุ่ม ≤2× ──
{
  const setMname = (idx, txt) => (h) => { let i = -1; return h.replace(/(<div class="mname">)([\s\S]*?)(<\/div>)/g, (m, a, v, b) => (++i === idx ? a + txt + b : m)); };
  const iDDM0 = C.methods.findIndex((m) => /DDM|Gordon/i.test(m.name));
  const nearFV = numStr(FV * 0.985);   // ขา P/E ของฐานอยู่ใน ±3% ของ FV อยู่แล้ว — ใช้ DDM เป็นตัวแปร
  reject('W05', (h) => mutMval(iDDM0, numStr(FV / 3))(h), '0.4c: ขาห่าง >2× แต่ FV = ขาใดขาหนึ่ง (headline ขาเดียว) → ต้องเงียบ');
  reject('W05', (h) => mutMval(iPBV, '−' + numStr(FV))(h), '0.4c: ขาคนละเครื่องหมาย (แบบ CRWV) แต่ FV = ขาบวก → ต้องเงียบ');
  expect('W05', 'warn', (h) => mutMval(iPBV, numStr(FV * 3))(mutMval(iPE, numStr(FV * 3))(h)), '0.4c: ขาห่าง >2× แต่ FV ไม่ตรงขาไหนและไม่ใช่ค่าเฉลี่ยกลุ่ม ≤2× → ต้องยิง');
  reject('W05', (h) => mutMval(iPE, numStr(FV * 1.08))(mutMval(iPBV, numStr(FV * 4))(h)), '0.4c ข้อ 3: FV = ค่าเฉลี่ยเฉพาะกลุ่มขาที่ห่างกัน ≤2× (ตัดขาโดด) → ต้องเงียบ');
  reject('W05', (h) => mutMval(iDDM0, nearFV)(mutMval(iPBV, numStr(FV * 1.5))(setMname(iPBV, '3. Justified P/BV (บริบท — ไม่รวมในค่าเฉลี่ย)')(h))), 'การ์ดชื่อ "บริบท" ไม่เข้าเฉลี่ย: ขาที่เหลือเฉลี่ยตรง FV → ต้องเงียบ (ไม่ตัดออกจะยิงเพราะเฉลี่ยรวม 3 ขาห่าง ~17%)');
  expect('W05', 'warn', (h) => mutMval(iDDM0, numStr(FV * 1.5))(setMname(iPBV, '3. Justified P/BV (บริบท)')(h)), 'การ์ด "บริบท" ไม่ใช่ใบผ่านทั้งใบ: ตัดออกแล้วขาที่เหลือ (≤2×) ยังไม่ตรงค่าเฉลี่ย → ต้องยิง');
  // 0.4c-bis (18 ส.ค. 69 รอบ 2): FV = (mean ตลาด + mean ตระกูล r/g)/2 — ตรงถ่วงตระกูลแต่คลาดเฉลี่ยตรง >7% ต้องเงียบ · คลาดทั้งสองแบบต้องยิง
  reject('W05', (h) => mutMval(iPE, numStr(FV * 1.35))(mutMval(iDDM0, numStr(FV * 0.70))(mutMval(iPBV, numStr(FV * 0.70))(h))), '0.4c-bis: P/E 1.35FV + DDM/JPBV 0.70FV (ratio 1.93) → ถ่วงตระกูล = 1.025FV (ผ่าน) แม้เฉลี่ยตรง 0.917FV (8% คลาด) → ต้องเงียบ');
  expect('W05', 'warn', (h) => mutMval(iPE, numStr(FV * 1.35))(h), '0.4c-bis: P/E 1.35FV ขาเดียวเลื่อน → เฉลี่ยตรง 11% และถ่วงตระกูล 17% ต่างทั้งคู่ → ต้องยิง');
}
// ── Tier 1/2: valuation-math, consistency, freshness, sourcing ──
expect('E21', 'error', mutMval(iPE, numStr(C.methods[iPE].val * 1.5)), 'วิธี P/E: ค่าไม่ตรง EPS×P/E');
expect('E22', 'error', mutMval(iPBV, numStr(C.methods[iPBV].val * 1.4)), 'วิธี P/BV: ค่าไม่ตรง ratio×BVPS');
// ★ 23 ก.ย. 69: ctx.pxInput ของ v2 = dv.px (JSON) เช่นกัน ไม่อ่าน #pxIn ที่ render แล้ว → v1Base
expect('E23', 'error', mut3(/(id="pxIn"[^>]*value=")([0-9.]+)(")/, numStr(PX * 3)), 'ราคา header ≠ ค่าตั้งต้นเครื่องคิดเลข', v1Base);
expect('E24', 'error', mut3(/(EPS ปี 3<\/span>\s*<span>~?\s*[฿$]?)([0-9.,]+)(<\/span>)/, numStr(C.scenarios[0].eps * 2)), 'EPS ปี3 ไม่ตรงการทบต้น (1+g)³');
// display-fix2: E24 ของใบ v3 migrate ที่พกเซลล์หมวด 6 ของผู้เขียน (check-v3 ส่ง opts.scnCarried = v2Display.targets ของคอลัมน์นั้น)
//   คอลัมน์ที่พก = ไม่มีสูตรฐานเดียว → เทียบราคาเป้าที่แสดงกับเป้าที่พก · ทาง v2/HTML (ไม่มี opts) = สูตรเดิมเสมอ (ใบ NEW/v2 เลี่ยง E24 ไม่ได้)
{
  const e24bad = mut3(/(EPS ปี 3<\/span>\s*<span>~?\s*[฿$]?)([0-9.,]+)(<\/span>)/, numStr(C.scenarios[0].eps * 2))(base);
  const T0 = C.scenarios[0].tgt;
  ok(e24bad !== base && T0 != null, 'E24 carried: setup (Bear EPS ปี3 ×2 · เป้า Bear อ่านได้)');
  const plain = errIds(checkHtml(e24bad, 'BBL.html', { source: DEFAULT_SOURCE }));
  ok(plain.has('E24'), 'E24 carried: ไม่มี opts.scnCarried (ใบ NEW/v2) → สูตรฐานเดียวยังจับ EPS ปี3 ผิดการทบต้น');
  const carried = errIds(checkHtml(e24bad, 'BBL.html', { source: DEFAULT_SOURCE, scnCarried: [T0, null, null] }));
  ok(!carried.has('E24'), 'E24 carried: คอลัมน์ Bear พกเซลล์ของผู้เขียน + เป้าที่แสดง = เป้าที่พก → E24 เงียบ (ไม่มีสูตรฐานเดียวของคอลัมน์นั้น)');
  const wrongT = errIds(checkHtml(base, 'BBL.html', { source: DEFAULT_SOURCE, scnCarried: [T0 * 1.2, null, null] }));
  ok(wrongT.has('E24'), 'E24 carried: เป้าที่แสดง ≠ เป้าที่พก (v2Display.targets) → E24 ยิง');
  const other = errIds(checkHtml(mut3(/(EPS ปี 3<\/span>\s*<span>~?\s*[฿$]?)([0-9.,]+)(<\/span>)/, numStr(C.scenarios[0].eps * 2))(base), 'BBL.html', { source: DEFAULT_SOURCE, scnCarried: [null, C.scenarios[1].tgt, null] }));
  ok(other.has('E24'), 'E24 carried: พกเฉพาะคอลัมน์ Base → Bear ที่ผิดการทบต้นยังโดนสูตรเดิม');
  ok(errIds(checkHtml(e24bad, 'BBL.html', { source: DEFAULT_SOURCE, scnCarried: [T0, null] })).has('E24'), 'E24 carried: scnCarried รูปผิด (ไม่ยาว 3) = ไม่นับ → สูตรเดิมยังจับ');
}
expect('E25', 'error', mutSlice('class="vgrid"', /(มูลค่าเหมาะสม<\/div>\s*<div class="v">\s*[฿$]?)([0-9.,]+)/, `$1${numStr(FV * 1.3)}`), 'FV ในสรุป ≠ FV ในกล่อง');
expect('E26', 'error', mut3(/([฿$])([0-9.,]+)(<br>\s*<small>MOS 20%)/, numStr(FV)), 'gauge scale MOS20 ≠ FV×0.8');
// ── W06 (ระยะ 1 ข้อ D): ช่องสรุป "ส่วนต่างจากราคา" = คลังคำคงที่ "MOS ~ ±X%" ที่ cron เขียนทั้งช่อง · X อ่านจาก .big ตรง ๆ ──
// เดิมเป็น prose ของคนที่ cron patch **เฉพาะตัวเลข** แบบมีเงื่อนไข (ทิศกำกวม/ขัดกัน → ไม่แตะ) แล้วผูกเกณฑ์ไว้กับ
// dead-band ของ MOS flip (ค่าคงที่ตัวนั้นถูกลบทิ้งแล้ว) ⇒ ช่องค้างถาวรในใบที่คำกับเครื่องหมายขัดกันเอง
// ตอนนี้ **ตัวตรวจ (W06) กับตัวเขียน (patchDerived#11) ถาม `DV.summaryPlan` ตัวเดียวกัน** — ไม่มีโซนผ่อนผันอีก
// ★ ฐานของเคส W06 ต้อง "บังคับโซนเอง" (กติกาข้อ 3 หัวไฟล์): fixture BBL ยังเขียนช่องนี้เป็นข้อความเก่า
//   "MOS ~ +2.1% (เกือบเต็มมูลค่า)" และ **ห้ามแก้ตัวเลขในไฟล์ fixture ด้วยมือ** (test/fixtures/README.md)
//   ⇒ สร้าง `w06Base` เองจาก want ที่อ่านจาก .big · เมื่อ Task 12 กวาดคลังแล้วแช่แข็ง fixture ใหม่
//   `w06Base` จะเท่ากับ `base` เอง แล้วถอดอาร์กิวเมนต์ `from` ออกได้
// ★ setDiffCell (มิวเทชัน) กับ DV.SUMMARY_RE (ตัวเขียนใช้ at/len ของมัน) ต้องชี้ช่องเดียวกัน — BBL มี "ส่วนต่างจากราคา" ช่องเดียว
{
  const big0 = DVc.readMosBig(base);
  ok(big0 && big0.sign === '+' && big0.num === '0.8' && big0.value === 0.8, 'readMosBig: ฐาน BBL .big = +0.8% (num ตามที่พิมพ์ ไม่ปัดใหม่)', JSON.stringify(big0));
  // ★ 23 ก.ย. 69: ตามที่คอมเมนต์ข้างบนทำนายไว้ — base ย้ายไป BBL_V2 (fixture สะอาดที่ migrate แล้ว) ⇒
  //   ช่องสรุปเริ่มต้น canonical/ok อยู่แล้ว ไม่ใช่ placeholder เก่าเหมือน v1 BBL อีกต่อไป
  const pRaw = DVc.summaryPlan(base);
  ok(pRaw && pRaw.canonical && pRaw.ok && pRaw.want === 'MOS ~ +0.8%',
    'summaryPlan: ช่อง BBL_V2 (สะอาดแล้ว) = canonical + ok ตั้งแต่ต้น · want มาจาก .big', JSON.stringify(pRaw));
  const w06Base = setDiffCell(pRaw.want)(base);
  const p0 = DVc.summaryPlan(w06Base);
  ok(p0 && p0.canonical && p0.ok && p0.want === pRaw.want && p0.mos === big0.value, 'summaryPlan: ช่องที่จัดรูปแล้ว = canonical + ok', JSON.stringify(p0));
  ok(!allIds(checkHtml(w06Base, 'BBL.html')).has('W06'), 'ช่อง = "MOS ~ ±X%" เท่ากับ .big เป๊ะ → W06 เงียบ');
  expect('W06', 'warn', setDiffCell('ถูกกว่ามูลค่า ~8%'), 'ข้อความนอกคลังคำ → W06', w06Base);
  expect('W06', 'warn', setDiffCell(`MOS ~ ${DVc.fmtMos(p0.mos + 6)}`), 'รูปถูกแต่ตัวเลขไม่เท่า .big (ห่าง 6 จุด) → W06', w06Base);
  expect('W06', 'warn', setDiffCell(`MOS ~ ${DVc.fmtMos(-p0.mos)}`), 'เครื่องหมายกลับ → W06 (ไม่มีโซน dead-band ใน checker อีก — cron เขียนเอง)', w06Base);
  expect('W06', 'warn', setDiffCell('MOS ~ +1%'), 'ปัดเป็นจำนวนเต็มเองทั้งที่ .big พิมพ์ทศนิยม → W06 (ต้องเท่ากับ .big ตามที่พิมพ์ ไม่ใช่ "ใกล้เคียง")', w06Base);
  // ★ เว้นวรรคก่อน % = **นอกคลังคำ** ไม่ใช่ "ตรงแบบผ่อนผัน": `norm` แปลงแค่ − → - (ไม่ยุบช่องว่าง) และ SUMMARY_CANON_RE บังคับ \d%$
  //   ⇒ ตัวตรวจกับตัวเขียนใช้ predicate เดียวกัน (p.ok) — ถ้าตัวตรวจยอมแต่ตัวเขียนแก้ จะกลับไปเป็นสองเจ้าของเหมือนเดิม
  expect('W06', 'warn', setDiffCell('MOS ~ +0.8 %'), 'เว้นวรรคก่อน % → นอกคลังคำ → W06 (healer จัดรูปให้เป๊ะรอบถัดไป)', w06Base);
  // .big พิมพ์เครื่องหมาย ASCII/เว้นวรรค (ใบเก่า) → want normalize เครื่องหมายเป็น − แต่ **ไม่ปัดตัวเลขใหม่**
  const bigAscii = base.replace(/<div class="big">[^<]*<\/div>/, '<div class="big"> - 12 %</div>');
  const pA = DVc.summaryPlan(bigAscii);
  ok(pA && pA.want === 'MOS ~ −12%' && pA.mos === -12, '.big แบบ " - 12 %" → want "MOS ~ −12%" (normalize เครื่องหมาย ไม่ปัดตัวเลขใหม่)', JSON.stringify(pA));
  // convergence: ทุกเคสข้างบน healer ต้องเขียนกลับเป็น want แล้วเงียบ + idempotent
  // ★ ระยะ 3 (open-items #43 — แก้เจตนาจากเดิม): healer #11 ตอนนี้ "เขียนสีตาม mosBand ทับเสมอ" ไม่ใช่
  //   "คง attribute เดิมไว้ห้ามแตะ" อีกต่อไป (สมมติฐานเดิมก่อนแก้ #43) — ฐาน BBL ยังมี style="color:#ffd180"
  //   (placeholder เดิมของ skeleton) ติดมากับ <div class="v">: healer ต้องลบทิ้งแล้วแทนด้วย class="v bad"
  //   (p0.band มาจาก mosBand(+0.8%) — ดูบล็อกด้านบน) เพราะ inline style ชนะ class เสมอด้วย specificity
  for (const [h, why] of [[setDiffCell('ถูกกว่ามูลค่า ~8%')(base), 'คำ'], [setDiffCell(`MOS ~ ${DVc.fmtMos(p0.mos + 6)}`)(base), 'ตัวเลข'], [setDiffCell('MOS ~ +0.8 %')(base), 'ช่องว่าง']]) {
    const once = healed(h);
    ok(!allIds(checkHtml(once, 'BBL.html')).has('W06') && healed(once) === once, `W06 convergence (${why}): healer #11 → เงียบ + idempotent`);
    ok(once.includes(p0.wantOpen + pRaw.want + '</div>'), `healer #11 เขียน "${p0.wantOpen}" ทับ style เดิม + เนื้อความเท่ากับ .big (${why})`, JSON.stringify(DVc.readSummaryCell(once)));
  }
  CONVERGED.add('W06');
  // ไม่มี .big → เงียบทั้งคู่ (cron freeze ใบนี้ก่อนถึง patchDerived อยู่แล้วเพราะ need('MOS .big') throw
  //  — แต่ตัวตรวจต้องไม่ยิง W06 ซ้อน E16/E30 ที่ดูแล .big อยู่)
  const noBig = base.replace(/<div class="big">[^<]*<\/div>/, '');
  ok(DVc.summaryPlan(noBig) == null && !DVc.patchDerived(noBig, PX).changes.some((c) => /ช่องสรุป/.test(c)), 'ไม่มี .big → summaryPlan null · healer ไม่แตะ');
  ok(!allIds(checkHtml(noBig, 'BBL.html')).has('W06'), 'ไม่มี .big → W06 เงียบ (ปล่อยให้ E16/E30 ฟ้อง .big ที่หายไป)');
  // C1 (carried fix): ".big" เขียนเลขนำหน้าเป็นจุดล้วน ("+.8%") — เดิม readMosBig ตัดจุดนำหน้าทิ้งแล้วอ่านเป็น 8 (ผิดสิบเท่าจาก 0.8)
  //   ต้อง null เงียบ (ปลอดภัย) ไม่ throw — ปล่อยให้ E16/E30 ฟ้อง .big ผิดรูปแทน
  const dotBig = base.replace(/<div class="big">[^<]*<\/div>/, '<div class="big">+.8%</div>');
  ok(DVc.readMosBig(dotBig) === null, '★ C1: readMosBig(".big"="+.8%" จุดนำหน้า) → null (เดิมอ่านผิดเป็น 8 แทน 0.8 — ผิดสิบเท่า)', JSON.stringify(DVc.readMosBig(dotBig)));
  ok(DVc.summaryPlan(dotBig) === null, '★ C1: summaryPlan(".big" ผิดรูปจุดนำหน้า) → null (healer no-op ไม่ throw)', JSON.stringify(DVc.summaryPlan(dotBig)));
}
// ── W26 (ระยะ 3 · open-items #43): สีของช่อง "ส่วนต่างจากราคา" ต้องตรง mosBand(mos) เสมอ ──
// เดิม worker hardcode style="color:#…" ครั้งเดียวตอนวิเคราะห์ (หรือปล่อยเป็น placeholder #ffd180 ของ skeleton)
// แล้วไม่มีใครซิงก์ต่อเมื่อ MOS ขยับผ่าน cron (เคส DELL/SAP: เขียวค้างทั้งที่ MOS ติดลบ) — ตอนนี้ตัวตรวจ (W26)
// กับตัวเขียน (patchDerived#11) ถาม DV.summaryPlan ตัวเดียวกัน (.band/.colorOk/.tagOpen/.wantOpen)
// รูปที่ถูกต้อง: <div class="v bad|ok|good"> ไม่มี style เลย — เทียบ "ทั้งแท็กเปิด" ไม่ใช่แค่ hex เพราะ
// inline style ชนะ class เสมอด้วย specificity ⇒ ต้องลบ style ทิ้งจริง ไม่ใช่แค่เพิ่ม class
const setVcellTag = (openTag) => (h) => h.replace(/(ส่วนต่างจากราคา<\/div>\s*)<div class="v[^"]*"[^>]*>/, (m, a) => a + openTag);
{
  // ตัดปัจจัยข้อความออกก่อน (canonical แล้ว) — เหมือน w06Base ในบล็อก W06 ด้านบน แต่ derive ใหม่ (scope แยกกัน)
  const big0 = DVc.readMosBig(base);
  const w26Base = setDiffCell('MOS ~ ' + big0.sign + big0.num + '%')(base);
  const pB = DVc.summaryPlan(w26Base);
  ok(pB && pB.band === 'bad', 'ฐาน BBL MOS +0.8% → mosBand("bad")', JSON.stringify(pB));
  ok(pB && !pB.colorOk && /style=/.test(pB.tagOpen || ''), 'ฐานยังมี style="color:#ffd180" (placeholder เดิมของ skeleton) ค้าง → colorOk=false', JSON.stringify(pB));
  ok(allIds(checkHtml(w26Base, 'BBL.html')).has('W26'), 'ยังไม่ migrate (มี style ค้าง) → W26 ยิง (เสียงรบกวนที่ยอมรับได้ระหว่างช่วง sweep — บรรทัดฐานเดียวกับ W06)');

  const goodOpen = pB.wantOpen;   // '<div class="v bad">'
  const migrated = setVcellTag(goodOpen)(w26Base);
  const pM = DVc.summaryPlan(migrated);
  ok(pM && pM.colorOk && pM.tagOpen === goodOpen, 'class="v bad" ไม่มี style เหลือ → colorOk=true', JSON.stringify(pM));
  ok(!allIds(checkHtml(migrated, 'BBL.html')).has('W26'), 'migrate ถูกต้องแล้ว (ตรงโซน ไม่มี style) → W26 เงียบ');

  expect('W26', 'warn', setVcellTag('<div class="v" style="color:#a5d6a7">'), 'hardcode สีเขียวทั้งที่ MOS อยู่โซน "bad" (เคส DELL/SAP) → W26', w26Base);
  expect('W26', 'warn', setVcellTag('<div class="v pos">'), 'คลาสเก่า "pos" (ระบบ 2 สีของ .pos/.neg — เคส MXL) ไม่ใช่ mosBand 3 ระดับ → W26', w26Base);
  expect('W26', 'warn', setVcellTag('<div class="v good">'), 'class ผิดโซน (good ทั้งที่ MOS อยู่โซน bad) → W26', w26Base);
  expect('W26', 'warn', setVcellTag('<div class="v">'), 'ไม่มีทั้ง style และ class สี (skeleton placeholder หลังแก้ #43 — ยังไม่ผ่าน cron รอบแรก) → W26', w26Base);

  // convergence: healer ต้องลบ style/class เดิมทิ้งแล้วแทนด้วย class ที่ถูกต้องเสมอ + idempotent
  for (const [openTag, why] of [
    ['<div class="v" style="color:#a5d6a7">', 'style เขียวผิดโซน'],
    ['<div class="v pos">', 'คลาสเก่า pos'],
    ['<div class="v good">', 'class ผิดโซน'],
    ['<div class="v">', 'ไม่มีคลาส'],
  ]) {
    const h = setVcellTag(openTag)(w26Base);
    const once = healed(h);
    const p1 = DVc.summaryPlan(once);
    ok(p1 && p1.colorOk && p1.tagOpen === goodOpen, `healer #11 เขียน "${goodOpen}" แทนแท็กเดิม (${why})`, JSON.stringify(p1));
    ok(!allIds(checkHtml(once, 'BBL.html')).has('W26') && healed(once) === once, `W26 convergence (${why}): healer #11 → เงียบ + idempotent`);
  }
  CONVERGED.add('W26');

  // ไม่มี .big → เงียบทั้งคู่ (เหตุผลเดียวกับ W06 — .big หายเป็นงานของ E16/E30) — derive noBig ใหม่ในสโคปนี้
  const noBig = base.replace(/<div class="big">[^<]*<\/div>/, '');
  ok(DVc.summaryPlan(noBig) == null, 'ไม่มี .big → summaryPlan null (W26 เงียบตามกัน)');
  ok(!allIds(checkHtml(noBig, 'BBL.html')).has('W26'), 'ไม่มี .big → W26 เงียบ (ปล่อยให้ E16/E30 ฟ้อง .big ที่หายไป)');
}
expect('W07', 'warn', mut3(/(P\/E \(TTM\)<\/div>\s*<div class="v[^"]*">\s*~?)([0-9.,]+)(x)/, '750'), 'P/E ผิดวิสัย (750x)');
reject('W07', mut3(/(P\/E \(TTM\)<\/div>\s*<div class="v[^"]*">\s*~?)([0-9.,]+)(x)/, '480'), 'P/E ~480x (มัลติเพิลสูงจริงในตลาด AI เช่น ARM) → ไม่ใช่ค่าผิดวิสัย');
// P/BV: เพดานขยับ 20 → 200 (18 ส.ค. 69) — ซื้อหุ้นคืนจนส่วนทุนเกือบหมด = P/BV สูงจริง (วัดจริง CL 127x · MA 88x · DELTA 32.8x)
{
  const setPbvCard = (v) => (h) => h.replace(/(<div class="k">[^<]*P\/BV[^<]*<\/div>\s*<div class="v[^"]*">\s*~?)([0-9.,]+)/, (m, a2) => a2 + v);
  reject('W07', setPbvCard('152'), 'P/BV 152x (เคส CL — ส่วนทุนเล็กจากการซื้อหุ้นคืน) ไม่ควรฟ้อง');
  expect('W07', 'warn', setPbvCard('1520'), 'P/BV 1520x = คลาดหลัก (พิมพ์ผิด) → ต้องฟ้อง');
}
// (เคสทิศทาง/โซนกลางของ W06 เดิม — คำว่า "ถูก/แพง/เต็มมูลค่า" ไม่อยู่ในช่องนี้แล้วตั้งแต่ข้อ D
//  ⇒ ย้ายไปรวมเป็นเคส "ข้อความนอกคลังคำ" + "เครื่องหมายกลับ" ในบล็อก W06 ข้างบน)
expect('W08', 'warn', mut3(/(ที่มา\s*:)([^<]*)(<)/, ' SET'), 'แหล่งข้อมูล < 3');
// ── W08 การนับแหล่งข้อมูล: ต้องอ่าน "บรรทัดที่มา" ให้ถูกบรรทัด (17 ส.ค. 69) ──
// เดิมคำคีย์ /source/ ไม่บังคับคำเต็ม/ไม่บังคับ ":" → แมตช์กลางชื่อบริษัทแล้วนับคำโปรยธุรกิจเป็นแหล่ง
const setSrcLine = (txt) => mut3(/(ที่มา\s*:)([^<]*)(<)/, ` ${txt} `);
const setSub = (txt) => (h) => h.replace(/(<div class="sub">)([\s\S]*?)(<\/div>)/, (m, a, v, b) => a + txt + b);
reject('W08', setSrcLine('Yahoo Finance · SET.or.th · Investing.com'), 'ที่มาคั่นด้วย · 3 แหล่ง (เคส CHG/ZEN) → ต้องนับได้ 3 ไม่ใช่ก้อนเดียว');
expect('W08', 'warn', setSrcLine('Yahoo Finance, StockAnalysis.com'), 'ที่มา 2 แหล่ง → ต้องยังเตือน (กันเพิ่มตัวคั่นแล้วนับเฟ้อจนผ่านหมด)');
reject('W08', setSub('Eversource Energy — สาธารณูปโภคไฟฟ้าและก๊าซ'), 'ชื่อบริษัทมีคำว่า source กลางคำ (Ever·source· — เคส ES) → ต้องไม่ไปอ่านคำโปรยแทนบรรทัดที่มา');
reject('W08', setSub('Antero Resources Corporation'), 'ชื่อบริษัทมีคำว่า source กลางคำ (Re·source·s — เคส AR/CNQ/EOG/TRGP) → ต้องไม่ไปอ่านคำโปรย');
reject('W08', setSub('Insurance/dealer sourced • Cybersource'), 'คำที่ขึ้นต้น/ลงท้ายด้วย source (sourced/Cybersource — เคส CPRT/V) → ต้องไม่ใช่คำคีย์');
// คำคีย์ที่ถูกต้องต้องยังทำงาน: "Source:" ภาษาอังกฤษ = คำเต็ม + มี ":" → ต้องอ่านบรรทัดนั้นและนับได้
// (ฐาน BBL มีบรรทัด "ที่มา:" 3 แหล่งอยู่ท้าย header — ถ้าไม่จับ "Source:" ที่แทรกไว้ก่อนหน้า จะไหลไปอ่านบรรทัดนั้นแล้วเงียบ)
expect('W08', 'warn', setSub('Source: Yahoo Finance'), 'คำคีย์ "Source:" (คำเต็ม + มี :) → ต้องอ่านบรรทัดนั้นจริง แล้วฟ้องว่าแหล่งไม่พอ');
// ชื่อแหล่งปฐมภูมิยาวเกิน 40 ตัวอักษรเป็นเรื่องปกติ (57 ตัวอักษรในเคส MNST) — ต้องนับ ไม่ใช่กรองทิ้ง
reject('W08', setSrcLine('Yahoo Finance · StockAnalysis.com · Monster Beverage Q2 FY2026 Earnings Release (6 ส.ค. 2569)'), 'แหล่งที่ 3 เป็นชื่อยาว 57 ตัวอักษร (เคส GGG/MNST/TTW) → ต้องนับเป็นแหล่ง ไม่ใช่กรองทิ้ง');
expect('W08', 'warn', setSrcLine('Yahoo Finance · StockAnalysis.com · ' + 'ก'.repeat(90)), 'ก้อนยาวผิดปกติ >80 ตัวอักษร (คำโปรยหลุดมาทั้งย่อหน้า) → ต้องยังกรองทิ้งแล้วเตือน');
// ── W08 งวดงบ: ต้องรับทุกรูปแบบที่รายงานจริงใช้ (สำรวจคลัง 17 ส.ค. 69 — เดิมรับแต่ FY ค.ศ. 4 หลัก) ──
// วิธี: ลบการอ้างอิงงวดงบ "ทุกแบบที่ check ยอมรับ" ออกจากฐาน แล้วฉีดกลับทีละรูปแบบ
//   - ตัวลบ derive จาก FISCAL_REF_SRC ของ check เอง → ลบได้ครบเสมอแม้เพิ่มรูปแบบใหม่ทีหลัง (ไม่ต้อง sync มือ)
//   - ตัวฉีดเป็น literal → เป็นหลักฐานอิสระว่ารูปแบบนั้น "ผ่านจริง" ไม่ใช่แค่สะท้อน regex กลับมา
const stripFiscal = (h) => h.replace(new RegExp(FISCAL_REF_SRC, 'gi'), '—');
const withFiscal = (tok) => (h) => stripFiscal(h).replace(/<\/body>/i, `<div class="mdesc">อิงงบ ${tok}</div></body>`);
expect('W08', 'warn', stripFiscal, 'ลบการอ้างอิงงวดงบทุกรูปแบบ → ต้องยังฟ้องว่าไม่พบงวดงบ');
reject('W08', withFiscal('FY2568'), 'ปีงบ พ.ศ. 4 หลัก (FY2568 — เคส ADVICE/AAI) → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('Q1/2569'), 'ไตรมาส พ.ศ. (Q1/2569) → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('4Q/2568'), 'ไตรมาสรูปแบบ 4Q/2568 (พ.ศ.) → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('FY25'), 'ปีงบย่อ 2 หลัก (FY25 — เคส AME/ODFL/ROP) → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('FY26E'), 'ปีงบย่อ + suffix ประมาณการ (FY26E) → ต้องนับ (กัน \\b ท้ายรูปแบบที่จะพังกับ E)');
reject('W08', withFiscal("FY'68"), 'ปีงบย่อแบบมี apostrophe (FY\'68) → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('FY พ.ย. 2568'), 'ปีงบไม่ตรงปฏิทิน ระบุเดือนสิ้นงวด (FY พ.ย. 2568 — เคส MKC) → ต้องนับ');
reject('W08', withFiscal('FY สิ้นสุด 30 ก.ย. 2568'), 'ปีงบแบบ "FY สิ้นสุด 30 ก.ย. 2568" → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('FYE 30 เม.ย. 2569'), 'ปีงบแบบ FYE 30 เม.ย. 2569 → ต้องนับว่าอ้างงวดงบแล้ว');
reject('W08', withFiscal('FY2025'), 'ปีงบ ค.ศ. 4 หลัก (FY2025) → ยังต้องผ่านเหมือนเดิม (กัน regression ของเก่า)');
// ไม่ใช่การอ้างงวดงบ: มีคำว่า FY ลอย ๆ หรือปีลอย ๆ แต่ไม่ผูกกับงวด → ต้องยังฟ้อง (กันขยายจนรับทุกอย่าง)
expect('W08', 'warn', (h) => stripFiscal(h).replace(/<\/body>/i, '<div class="mdesc">ปีงบ FY ของบริษัทนี้ไม่ตรงปฏิทิน · ข้อมูล ณ 26 มิ.ย. 2569</div></body>'), 'FY ลอย + ปีลอย (ไม่ผูกงวด) → ต้องยังฟ้องว่าไม่พบงวดงบ');
expect('E28', 'error', (h) => h.replace(/<meta\s+name="ai-model"[^>]*>/i, ''), 'ลบ meta ai-model → ต้องบังคับให้ระบุโมเดล');
expect('E28', 'error', (h) => h.replace(/content="Claude[^"]*"/i, 'content="GPT-unknown"'), 'ai-model GPT ไม่มีเวอร์ชันที่ใช้ได้ → ค่าผิด');
expect('E28', 'error', (h) => h.replace(/content="Claude[^"]*"/i, 'content="{{AI_MODEL}}"'), 'ai-model เหลือ token จาก skeleton → ต้องจับได้ (ไม่ปล่อยรุ่นปลอม)');
expect('E28', 'error', (h) => h.replace(/content="Claude[^"]*"/i, 'content="Claude Sonnet"'), 'ai-model ไม่มีเลขเวอร์ชัน → ระบุรุ่นไม่ครบ');
expect('E28', 'error', (h) => h.replace(/content="Claude[^"]*"/i, 'content="Claude 5"'), 'ai-model ไม่มีชื่อตระกูล (Opus/Sonnet/…) → ระบุรุ่นไม่ครบ');
expect('E28', 'error', (h) => h.replace(/content="Claude[^"]*"/i, 'content="Claude Sonet 5"'), 'ai-model สะกดตระกูลผิด → ต้องจับได้');
reject('E28', (h) => h.replace(/content="Claude[^"]*"/i, 'content="Claude Opus 5"'), 'ai-model = Claude Opus 5 → ต้องไม่ฟ้อง');
reject('E28', (h) => h.replace(/content="Claude[^"]*"/i, 'content="GPT-6"'), 'ai-model = GPT-6 → ต้องไม่ฟ้อง');
reject('E28', (h) => h.replace(/content="Claude[^"]*"/i, 'content="gpt-6.2-sol"'), 'ai-model = gpt-6.2-sol → ต้องไม่ฟ้อง');
reject('E28', (h) => h.replace(/content="Claude[^"]*"/i, 'content="Claude Sonnet 4.6"'), 'ai-model = รุ่นเก่าที่เคยใช้จริง (Sonnet 4.6) → ต้องไม่ฟ้อง');
// ── E32: คำโปรยธุรกิจใต้ <h1> (.sub → desc การ์ด index) ──
expect('E32', 'error', (h) => h.replace(/<div class="sub">[\s\S]*?<\/div>/i, '<div class="sub"></div>'), 'ลบคำโปรยธุรกิจ (.sub) → ต้องบังคับให้มี desc');
reject('E32', (h) => h.replace('<div class="sub">', '<div class="sub">ผู้ผลิตอุปกรณ์กึ่งตัวนำ '), 'คำโปรยธุรกิจปกติ (ยาวพอ) ต้องไม่ฟ้อง E32');
// ── stock-meta (E29–31, W10) — แก้ผ่าน JSON parse→stringify ไม่ยึด literal ตัวเลขในไฟล์ ──
expect('E29', 'error', (h) => RM.stripStockMeta(h), 'ลบบล็อก stock-meta → ต้องบังคับให้มี');
expect('E29', 'error', mutJson('stock-meta', (d) => { delete d.roe; }), 'stock-meta ขาดคีย์ roe');
expect('E29', 'error', mutJson('stock-meta', (d) => { d.price = String(d.price); }), 'stock-meta.price เป็น string ไม่ใช่ตัวเลข');
expect('E30', 'error', mutJson('stock-meta', (d) => { d.price = d.price * 5; }), 'stock-meta.price ≠ ราคาที่โชว์ → ตรวจข้ามแหล่งในไฟล์');
expect('E31', 'error', mutJson('stock-meta', (d) => { d.upside = (d.upside || 0) + 99; }), 'stock-meta.upside ไม่สอดคล้องกับราคา&FV');
expect('W10', 'warn', mutJson('stock-meta', (d) => { d.pe = (d.pe || 10) * 6; }), 'stock-meta.pe ≠ P/E ที่โชว์ (เตือน)');
// freshness — จำลอง "วันนี้" ผ่าน env STALE_TODAY โดยนับจากวันที่ราคาจริงของฐาน (ไม่ hardcode วัน)
{
  const today = addDays(C.priceAge.iso, 200);
  process.env.STALE_TODAY = today;
  const r = checkHtml(base, 'BBL.html');
  ok(errIds(r).has('E27'), `ราคาเก่า > 120 วัน (จำลองวันนี้ ${today} = วันที่ราคา +200 วัน) → ต้องเจอ E27` + (errIds(r).has('E27') ? '' : ' (เจอ: ' + [...errIds(r)].join(',') + ')'));
  process.env.STALE_TODAY = FX.TODAY;
}
{
  const today = addDays(C.priceAge.iso, 60);
  process.env.STALE_TODAY = today;
  const r = checkHtml(base, 'BBL.html');
  ok(allIds(r).has('W09') && !errIds(r).has('E27'), `ราคาเก่า 45–120 วัน (จำลองวันนี้ ${today} = +60 วัน) → ต้องเตือน W09 (ไม่ block)` + (allIds(r).has('W09') ? '' : ' (เจอ: ' + [...allIds(r)].join(',') + ')'));
  process.env.STALE_TODAY = FX.TODAY;
}
// ★ วันที่ราคา ≠ วันที่อื่นในหัวรายงาน (regression 9 ส.ค. 2569)
// parsePriceAge เดิมอ่าน "token สุดท้ายใน 140 ตัวอักษรหลังคำว่า ราคา" ⇒ หัวรายงานที่มีวัน ATH /
// วันประกาศงบต่อท้าย จะอ่านโดนวันที่นั้นแทนวันที่ราคา (INTC/AMKR/ADVICE/RKLB) → staleness เพี้ยน
// เดิมไม่ระเบิดเพราะ cron ก็ประทับวันที่รันทับ token ทุกตัวเหมือนกัน — พอแก้ cron แล้วต้องแก้ที่นี่ด้วย
{
  const M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const thai = (iso) => { const d = new Date(Date.parse(iso)); return `${d.getUTCDate()} ${M[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}`; };
  const athDay = addDays(C.priceAge.iso, -300);   // วัน ATH เก่ากว่าวันที่ราคา 300 วัน (พ้นเกณฑ์ E27 120 วัน)
  const withATH = base.replace(/(<div class="px-meta">)/i,
    `$1\n        ราคาเคยขึ้นสูงสุดตลอดกาล ฿999 (${thai(athDay)}) · ประกาศงบ ${thai(addDays(C.priceAge.iso, -200))}<br>`);
  ok(withATH !== base, 'fixture ATH/วันประกาศงบ apply แล้วเปลี่ยนจริง (anchor px-meta ไม่เพี้ยน)');
  const cA = buildCtx(withATH, 'BBL.html');
  ok(cA.priceAge && cA.priceAge.iso === C.priceAge.iso,
    `หัวรายงานมีวัน ATH/วันประกาศงบต่อท้าย → ยังอ่าน "วันที่ราคา" ตัวเดิม`,
    `อ่านได้ ${cA.priceAge && cA.priceAge.iso} ควรเป็น ${C.priceAge.iso}`);
  process.env.STALE_TODAY = addDays(C.priceAge.iso, 1);
  const rA = checkHtml(withATH, 'BBL.html');
  ok(!errIds(rA).has('E27') && !allIds(rA).has('W09'),
    'ราคาสดแต่มีวันที่เก่าในหัวรายงาน → ต้องไม่ฟ้อง staleness ปลอม (E27/W09)',
    [...allIds(rA)].join(','));
  process.env.STALE_TODAY = FX.TODAY;
}

// ── E34/E35/E36/E37/W12: ป้าย change รอบปี + กราฟ ~1 ปี (กฎ CLAUDE.md ข้อ 2 — มิ.ย. 2026) ──
// ★ 23 ก.ย. 69 (v1 codepath gap-close): ctx.chg ของ v2 = dv.chg.text (คำนวณจาก report-data.chart.data)
//   ไม่ได้อ่าน .chg ที่ render แล้วเลย ⇒ setChg() มิวเทตแค่ตัวอักษรที่คนเห็น ไม่กระทบ ctx.chg ของ v2 เลย
//   ทั้งบล็อก E34/E35/E36 นี้ทดสอบเส้นทาง "อ่าน .chg ไม่ตรง" ซึ่งเป็นของ v1 โดยเฉพาะ ⇒ ยืนบน v1Base ทั้งบล็อก
// E34: บังคับ theme เป็นเขียวใน mutation เอง (ไม่พึ่งว่าฐานปีนี้ขึ้นหรือลง) แล้วใส่ป้ายขาลง → ขัดสี
expect('E34', 'error', (h) => setChg('▼ −31% ในรอบปี')(mutJson('report-data', (d) => { d.theme = d.theme || {}; d.theme.chgBg = 'var(--green-soft)'; d.theme.chgColor = '#1e8e3e'; })(h)), 'ป้าย change ขาลง (▼ −) แต่ theme เขียว (เคส HMPRO/CPF) → ต้องจับ E34', v1Base);
// ★ ฐานบังคับ (คลาสเดียวกับ E36 ข้างล่าง — ดูกฎ fixture หัวไฟล์): literal "≈ ทรงตัว (รอบปี)"
//   คือสิ่งที่ cron เขียนเองเมื่อ |% รอบปี| < FLAT_PP ⇒ ถ้าราคาพาป้ายฐานไปตรงกับ literal นี้พอดี
//   setChg จะเป็น no-op แล้ว guard "mutation ไม่เปลี่ยนอะไร" ฟ้องปลอม
//   E34 ฟ้องแค่ 2 คู่ที่ขัดกัน (ลง+เขียว / ขึ้น+แดง) ⇒ บังคับ "ทิศทางป้าย" กับ "สีธีม" ให้เข้าคู่กันเอง
//   (▲ + เขียว) = E34-clean แน่นอน โดยไม่พึ่งว่าปีนี้ BBL ขึ้นหรือลง และไม่พึ่งสีที่เก็บอยู่ในไฟล์
const e34Base = setChg('▲ +12.3% (รอบปี)')(mutJson('report-data', (d) => {
  d.theme = d.theme || {}; d.theme.chgBg = 'var(--green-soft)'; d.theme.chgColor = '#1e8e3e';
})(v1Base));
reject('E34', setChg('≈ ทรงตัว (รอบปี)'), 'ป้าย change "ทรงตัว" (ไม่มีทิศทาง) → ต้องไม่ฟ้อง E34', e34Base);
// E35: header % ต้องเป็นผลตอบแทน "รอบปี" ไม่ใช่ % รายวัน/ช่วงอื่น (ยกเว้น IPO)
expect('E35', 'error', setChg('▲ +5.8% (22 มิ.ย.)'), 'ป้าย % รายวัน "(22 มิ.ย.)" (ไม่ใช่ "รอบปี") → ต้องจับ E35', v1Base);
expect('E35', 'error', setChg(''), 'header ไม่มีป้าย % (.chg ว่าง) → ต้องจับ E35', v1Base);
reject('E35', setChg('▲ +12.3% (ตั้งแต่ IPO)'), 'หุ้น IPO <1 ปี ใช้ "(ตั้งแต่ IPO)" → ต้องไม่ฟ้อง E35', v1Base);
{
  const c1 = buildCtx(v1Base, 'BBL.html');
  ok(!allIds(checkHtml(v1Base, 'BBL.html', { source: DEFAULT_SOURCE })).has('E35'), `ป้ายฐาน (v1) "${c1.chg}" (รอบปี + ทิศทาง) → ต้องไม่ฟ้อง E35`);
}
// E36: % รอบปี ต้อง = ผลตอบแทนปลายกราฟ — ใส่ % ห่างจากปลายกราฟจริง +50 จุด (เกิน tol 12)
{
  const data = C.rd.data.chart.data;
  const chartPct = (data[data.length - 1][1] - data[0][1]) / data[0][1] * 100;
  const far = chartPct + 50;
  const farChg = (far >= 0 ? '▲ +' + far.toFixed(1) : '▼ −' + Math.abs(far).toFixed(1)) + '% ในรอบปี';
  expect('E36', 'error', setChg(farChg), `headline "${farChg}" ขัดกับปลายกราฟ (~${chartPct.toFixed(1)}%) → ต้องจับ E36`, v1Base);
  // ★ ฐานบังคับ (บทเรียน 2 ก.ย. 69): cron เขียนป้าย `≈ ทรงตัว (รอบปี)` เองเมื่อ |% รอบปี| < FLAT_PP
  //   (update-prices.js: annualChg + suffix ที่ fix เป็น "(รอบปี)") ⇒ พอราคา patch มาใกล้จุดแรกของกราฟ
  //   (เจอจริงที่ ฿150) ป้ายฐานจะ "ตรงกับ literal ที่เคสนี้จะ set พอดี" → setChg เป็น no-op
  //   → guard "mutation ไม่เปลี่ยนอะไร" ฟ้องปลอม ทั้งที่ checker ไม่ได้พัง
  //   ⇒ บังคับฐานเป็นป้าย % ที่ตรงปลายกราฟก่อนเสมอ: E36-clean แน่ (diff ~0 vs tol 12)
  //     และ "ไม่ใช่ทรงตัว" แน่ (มี ▲/▼ + ตัวเลขเสมอ) → เคสนี้ไม่ขึ้นกับราคาของ BBL อีกต่อไป
  const exactChg = (chartPct >= 0 ? '▲ +' : '▼ −') + Math.abs(chartPct).toFixed(1) + '% (รอบปี)';
  reject('E36', setChg('≈ ทรงตัว (รอบปี)'), 'ป้าย "ทรงตัว" (ไม่มี %) → ต้องไม่ฟ้อง E36', setChg(exactChg)(v1Base));
}
// E37: กราฟต้อง ~1 ปี (ไม่เกิน ~13 จุด) — ขยายเป็น 14 จุดต้องโดนจับ
expect('E37', 'error', mutJson('report-data', (d) => {
  while (d.chart.data.length <= 13) { const last = d.chart.data[d.chart.data.length - 1]; d.chart.data.push(['x' + d.chart.data.length, last[1]]); }
}), 'กราฟ 14 จุด (>13 = เกิน ~1 ปีรายเดือน) → ต้องจับ E37');
rejectBase('E37', `กราฟฐาน BBL (${C.rd.data.chart.data.length} จุด ~1 ปี) → ต้องไม่ฟ้อง E37`);
expect('W12', 'warn', mutJson('report-data', (d) => { d.chart.data[0][0] = ''; }), 'จุดกราฟแรก label ว่าง (["",…]) → เตือน W12');
// E39: จุดกราฟต้องเรียงเวลาเดินหน้า — สลับจุดสองจุดแรกของกราฟจริง (derive จากฐาน ไม่ hardcode label/ค่า)
expect('E39', 'error', mutJson('report-data', (d) => { const arr = d.chart.data; const t = arr[0]; arr[0] = arr[1]; arr[1] = t; }), `สลับจุดกราฟสองจุดแรก ("${C.rd.data.chart.data[0][0]}" ↔ "${C.rd.data.chart.data[1][0]}") → ต้องจับ E39`);
rejectBase('E39', `กราฟฐาน BBL (${C.rd.data.chart.data.length} จุด เรียงเวลาถูกต้อง) → ต้องไม่ฟ้อง E39`);
// อนุรักษนิยม: ลำดับย้อนจริง แต่มี label รูปแบบไม่รู้จักปนอยู่ → ต้องข้าม ไม่เดา (กัน false error บล็อก cron)
reject('E39', mutJson('report-data', (d) => {
  const arr = d.chart.data;
  arr[0] = [arr[0][0] + '?', arr[0][1]];   // ทำให้ label จุดแรกเป็นรูปแบบที่ parseChartLabelKey อ่านไม่ออก
  const t = arr[0]; arr[0] = arr[1]; arr[1] = t;   // แล้วสลับให้ลำดับเวลาย้อนกลับจริง (parse ได้จะต้องโดน E39)
}), 'จุดกราฟสลับลำดับจริง แต่มี label รูปแบบไม่รู้จักปนอยู่ → ต้องไม่เดา ไม่ฟ้อง E39');

// ── E38: contrast ธีมอ่านออก — WCAG AA (ก.ค. 2026) ──
// derive สีทดสอบจากธีมจริงของฐาน: verdictText = stop แรก (เข้มสุด) ของ gradient ตัวเอง → contrast ~1 แบบเคส ADP/DIS
expect('E38', 'error', mutJson('report-data', (d) => { d.theme = d.theme || {}; const m = String(d.theme.darkGrad || '').match(/#[0-9a-fA-F]{6}/); d.theme.verdictText = m ? m[0] : '#202938'; }), 'verdictText สีเดียวกับ gradient ของตัวเอง (เคส ADP/DIS ตัวหนังสือล่องหน) → ต้องจับ E38');
expect('E38', 'error', mutJson('report-data', (d) => { d.theme = d.theme || {}; d.theme.badge = '#f9ab00'; }), 'badge เหลืองสดเป็นพื้นตัวหนังสือขาว (เคส CAT) → ต้องจับ E38');
expect('E38', 'error', mutJson('report-data', (d) => { d.theme = d.theme || {}; d.theme.headerMuted = 'rgba(255,255,255,0.12)'; }), 'headerMuted rgba alpha ต่ำ (แทบล่องหนบน gradient — เคส ORLY/MCD) → ต้องจับ E38 หลัง composite');
reject('E38', mutJson('report-data', (d) => { d.theme = d.theme || {}; if (d.theme.subColor) d.theme.subColor = d.theme.subColor.toUpperCase(); }), 'ธีมจริงของฐาน (สีเดิม แค่เปลี่ยน case hex) → ต้องไม่ฟ้อง E38');
// ── E38: คู่สีที่ derive ตอน build (GUI redesign ส.ค. 2026 — spec §3.4) ──
expect('E38', 'error', mutJson('report-data', (d) => { d.theme = d.theme || {}; d.theme.accentDark = '#8aa5c8'; }), 'accentDark อ่อน (ฟ้าหม่น) — ขาวบน accentDark ~2.4:1 → ต้องจับ E38');
reject('E38', mutJson('report-data', (d) => { d.theme = d.theme || {}; d.theme.accent = '#0a7a3d'; d.theme.accentDark = '#0a5c2e'; }), 'ธีมเขียวเข้มมาตรฐาน — ทุกคู่ derive ผ่าน → ต้องไม่ฟ้อง E38');
// fix-contrast ต้อง idempotent (ธีมผ่านแล้วรันซ้ำ = 0 diff) และซ่อมธีมพังจนผ่านจริง
{
  const { fixTheme } = require('../tools/fix-contrast.js');
  const theme0 = (C.rd && C.rd.ok && C.rd.data.theme) || {};
  ok(Object.keys(fixTheme(theme0).changed).length === 0, 'fix-contrast: ธีมฐานที่ผ่าน gate → รันซ้ำไม่แก้อะไร (idempotent)');
  const m0 = String(theme0.darkGrad || '').match(/#[0-9a-fA-F]{6}/);
  const broken = { ...theme0, verdictText: m0 ? m0[0] : '#202938', badge: '#f9ab00' };
  const once = fixTheme(broken);
  ok(Object.keys(once.changed).length > 0, 'fix-contrast: ธีมพัง → มี field ถูกซ่อม');
  ok(Object.keys(fixTheme(once.theme).changed).length === 0, 'fix-contrast: ธีมที่ซ่อมแล้ว รันซ้ำ = 0 diff');
}

// ── กัน false-positive (จากผล adversarial review) ──
reject('E13', (h) => h.replace('<h1>', '<h1>[NASDAQ] '), 'ticker/exchange ในวงเล็บ [NASDAQ] ไม่ใช่ placeholder');
reject('E13', (h) => h.replace('<h1>', '<h1>[ADR] '), 'acronym [ADR] ไม่ใช่ placeholder');
reject('E12', (h) => h.replace(/(ราคา[^<]*?)(20\d\d)/, (m, a, y) => a + (parseInt(y, 10) + 543)), 'ปี พ.ศ. ยังถือว่ามีปีในวันที่ราคา');
reject('E06', (h) => h.replace('<div class="n">1</div>', '<div class="n active">1</div>'), 'section badge มี class เพิ่มก็ยังนับว่าครบ');
reject('E29', mutJson('stock-meta', (d) => { d.dividendYield = null; }), 'stock-meta: dividendYield = null (หุ้นไม่จ่ายปันผล) ยังถือว่าถูกต้อง');
reject('W10', mutJson('stock-meta', (d) => { d.dividendYield = null; }), 'stock-meta: yield = null → ข้ามการเทียบ ไม่เตือน W10');
// ── W10 parser: การ์ดปันผลที่เขียน "จำนวนเงินต่อหุ้น" นำหน้า % — parser ต้องคว้าค่า % ไม่ใช่เลขตัวแรก (เคส O/STZ/TAP 17 ส.ค. 69) ──
const setYieldCard = (txt) => (h) => h.replace(/(<div class="k">[^<]*เงินปันผล[^<]*<\/div>\s*<div class="v[^"]*">)([^<]*)(<)/, (m, a, v, z) => a + txt + z);
const smYield = C.sm.data.dividendYield;
reject('W10', setYieldCard(`~฿1.92 (~${smYield}%)`), 'การ์ดปันผลเขียนจำนวนเงินก่อน % (~฿1.92 (~6.3%)) → parser ต้องอ่านค่า % ไม่ใช่ 1.92 → ไม่เตือน W10');
expect('W10', 'warn', setYieldCard(`~฿1.92 (~${(smYield * 3).toFixed(1)}%)`), 'รูปแบบเดียวกันแต่ค่า % ผิดจริง (×3) → ต้องยังเตือน W10 (parser ไม่ได้ปิดตา แค่อ่านให้ถูกตัว)');
reject('W10', setYieldCard('$3.25'), 'การ์ดปันผลแสดงจำนวนเงินล้วน ไม่มี % (เคส O "เงินปันผล (รายปี) $3.25") → ไม่ใช่ yield ต้องข้าม ไม่เอา 3.25 ไปเทียบกับ %');
// ── W10 รู้จัก "สองฐาน" (18 ส.ค. 69): รายงานหุ้นวัฏจักรโชว์ P/E ทั้ง TTM และ normalized โดยตั้งใจ (CF/TFG/TVO/SAIA/ADM)
//     stock-meta ที่ถือฐาน normalized ก็ยังเป็น "เลขที่โชว์" → ต้องไม่ฟ้อง · แต่ค่าที่ไม่โผล่ที่ไหนเลย (เคส BX) ต้องยังฟ้อง ──
{
  const smPe = C.sm.data.pe;
  // เพิ่มการ์ด P/E ใบที่สองที่ค่าตรง stock-meta แล้วทำให้การ์ด "P/E (TTM)" ค่าต่างออกไป
  const addSecondPeCard = (ttmVal, secondVal) => (h) => h
    .replace(/(<div class="k">[^<]*P\/E \(TTM\)[^<]*<\/div>\s*<div class="v[^"]*">)([^<]*)(<)/, (m, x, v, z) => x + '~' + ttmVal + 'x' + z + '/div><div class="k">P/E บน EPS Normalized</div><div class="v">~' + secondVal + 'x<');
  reject('W10', addSecondPeCard((smPe * 2.4).toFixed(1), smPe), 'โชว์ P/E สองฐาน: การ์ด TTM ต่างจาก stock-meta แต่การ์ด normalized ตรง → ต้องเงียบ');
  expect('W10', 'warn', addSecondPeCard((smPe * 2.4).toFixed(1), (smPe * 3.1).toFixed(1)), 'โชว์ P/E สองฐานแต่ stock-meta ไม่ตรงสักฐาน (เคส BX) → ต้องยังฟ้อง');
  // P/DE (Distributable Earnings) = ฐานที่ alternative asset manager ใช้แทน GAAP EPS (เคส BX จริง)
  reject('W10', (h) => addSecondPeCard((smPe * 2.4).toFixed(1), smPe)(h).replace('P/E บน EPS Normalized', 'P/DE (TTM)'), 'การ์ด P/DE ที่ค่าตรง stock-meta → ต้องเงียบ');
}
// W07 ใช้ yield ตัวเดียวกัน — การ์ดจำนวนเงินล้วนต้องไม่ทำให้ W07 ฟ้อง "yield ผิดวิสัย" ด้วย
reject('W07', setYieldCard('$45.00'), 'การ์ดปันผลจำนวนเงินล้วน $45 → parser คืน null → W07 ไม่ฟ้องว่า yield 45% ผิดวิสัย');

// ── W14: recompute การ์ดวิธีที่ E21/E22 ไม่ครอบ (P/FCF · DDM · EV/EBITDA) จากสูตรใน mdesc (17 ส.ค. 69) ──
// หลักเดียวกับ E21: ยิงเมื่อ mval ≠ สูตร · เงียบเมื่อสูตรตรง · **เงียบเมื่อ parse ไม่ได้** (ไม่ใช่ parser พังเงียบ — พิสูจน์ด้วยเคสคู่)
// ฐาน BBL มีการ์ด DDM อยู่แล้ว (index iDDM) — mutate ค่า/desc ของการ์ดนั้น · ตระกูลอื่นฉีดการ์ดใหม่ต่อท้าย vgrid
const iDDM = C.methods.findIndex((m) => /DDM|Gordon/i.test(m.name));
const setMdesc = (idx, txt) => (h) => { let i = -1; return h.replace(/(<div class="mdesc">)([\s\S]*?)(<\/div>)/g, (m, a, v, b) => (++i === idx ? a + txt + b : m)); };
// ── E21 + ป้ายงวด (Plan 4c-transcribe · 26 ก.ย. 69): "EPS FY2026e (forward) $x" — ป้ายงวดต้องไม่ถูกอ่านเป็น EPS ──
// ใบ v3 render ป้ายฐานของขา pe แบบนี้ (baseLabel) · เดิม E21 ดึง 2026 เป็น EPS ⇒ 39 draft HUMAN + 20 ใบ convert ตกปลอม
{
  const fyLabel = (tok) => (h) => { let i = -1; return h.replace(/(<div class="mdesc">)([\s\S]*?)(<\/div>)/g, (m, a, v, b) => (++i === iPE ? a + v.replace(/EPS/, `EPS ${tok}`) + b : m)); };
  for (const tok of ['FY2026e (forward)', 'FY26E', "FY'25", 'FY2569F', '2026e (forward)']) {
    reject('E21', fyLabel(tok), `E21: ป้ายงวด "${tok}" หลังคำ EPS ไม่ใช่ค่า EPS → ต้องเงียบ (P/E ฐานตรงสูตร)`);
    expect('E21', 'error', (h) => mutMval(iPE, numStr(C.methods[iPE].val * 1.5))(fyLabel(tok)(h)), `E21: ป้ายงวด "${tok}" + ค่าไม่ตรง EPS×P/E → ยังต้องยิง (อ่าน EPS หลังป้าย)`);
  }
}
// ── E21 + ค่าเล็ก (Plan 4c-audit · HENG/MICRO/DCC · 26 ก.ย. 69): mval พิมพ์ 2 ตำแหน่ง ⇒ ครึ่งหน่วยที่พิมพ์ (0.005) ใหญ่กว่า 3% เมื่อค่า < 0.17 ──
//   "EPS ฿0.0158 × 8.5x" = 0.1343 พิมพ์ "฿0.13" (คลาด 3.2% จากการปัดล้วน ๆ) → ต้องเงียบ · ค่าที่ผิดจริง ("฿0.15") → ยังต้องยิง
{
  const small = (mval) => (h) => mutMval(iPE, mval)(setMdesc(iPE, 'EPS ฿0.0158 × P/E เป้าหมาย ~8.5x (มัธยฐาน 5 ปี)')(h));
  reject('E21', small('0.13'), 'E21: EPS ฿0.0158 × 8.5x = 0.1343 พิมพ์ ฿0.13 (ครึ่งหน่วยที่พิมพ์) → ต้องเงียบ');
  expect('E21', 'error', small('0.15'), 'E21: EPS ฿0.0158 × 8.5x = 0.1343 แต่พิมพ์ ฿0.15 (เกินครึ่งหน่วยและ 3%) → ต้องยิง');
  expect('E21', 'error', small('0.12'), 'E21: EPS ฿0.0158 × 8.5x = 0.1343 แต่พิมพ์ ฿0.12 → ต้องยิง');
}
// ── E22 + ตัวคั่นหลักพัน (Plan 4c-audit · FCNCA v3 · 26 ก.ย. 69): "BVPS $1,722.00" เดิมอ่านได้ 1 ⇒ "1.42 × BVPS 1 = 1.42" ยิงปลอม ──
if (iPBV >= 0) {
  const big = (mval) => (h) => mutMval(iPBV, mval)(setMdesc(iPBV, 'P/BV เหมาะสม = (ROE 12.5% − g 4%)/(r 10% − g 4%) ≈ 1.42 × BVPS ฿1,722.00')(h));
  reject('E22', big('2,445.24'), 'E22: 1.42 × BVPS ฿1,722.00 = 2,445.24 → ต้องเงียบ (อ่าน BVPS ที่มีตัวคั่นหลักพัน)');
  expect('E22', 'error', big('3,000.00'), 'E22: 1.42 × BVPS ฿1,722.00 แต่พิมพ์ 3,000 → ต้องยิง');
} else ok(false, 'E22: ฐาน BBL ไม่มีการ์ด P/BV — เคสตัวคั่นหลักพันตั้งไม่ได้');
const addCard = (name, desc, val) => (h) => h.replace(/(<div class="vmethod">[\s\S]*?<\/div>\s*<\/div>)(?![\s\S]*<div class="vmethod">)/, (m) => m + `<div class="vmethod"><div class="mname">${name}</div><div class="mval">$${val}</div><div class="mdesc">${desc}</div></div>`);
if (iDDM >= 0) {
  // DDM — ฐาน BBL: "D₁ = ปันผลยั่งยืน ~฿10.5 × (1+g); g 3%, r 9.5%" → 10.5×1.03/0.065 = 166.4 ≈ mval 162 (2.7% ผ่าน)
  rejectBase('W14', 'ฐาน BBL: การ์ด DDM สูตร D₁×(1+g)/(r−g) ตรง mval ภายใน 5%');
  expect('W14', 'warn', mutMval(iDDM, numStr(C.methods[iDDM].val * 1.3)), 'DDM: mval เพี้ยน +30% จากสูตร D₁/(r−g) ในคำอธิบาย → ต้องยิง W14');
  reject('W14', setMdesc(iDDM, 'อิงปันผลยั่งยืนและอัตราคิดลดที่เหมาะสม (ไม่ระบุ r/g)'), 'DDM: คำอธิบายไม่มีสูตร (ไม่มี r/g) → parse ไม่ได้ → ต้องเงียบ ไม่เดา');
  reject('W14', setMdesc(iDDM, 'D₁ = ปันผล C$3.46 × (1+g) = C$3.58; g 3.5%, r 7.6% → C$87.34 × CADUSD 0.717'), 'DDM: สูตรมีการแปลงสกุลเงินท้ายสุด (เคส TRP/PBA/FTS) → recompute เทียบ mval ไม่ได้ → ต้องเงียบ');
  reject('W14', setMdesc(iDDM, `D₁ = ปันผลเฉลี่ย 5 ปี ฿${numStr(C.methods[iDDM].val * 0.065 / 1.03)} × (1+g); g 3%, r 9.5%`), 'DDM: คำบรรยายมีตัวเลขปน ("เฉลี่ย 5 ปี") แต่ D₁ มีสกุลเงินนำหน้า → ต้องคว้าถูกตัว → สูตรตรง → เงียบ (เคส PB)');
  reject('W14', setMdesc(iDDM, `D₁ = ปันผล ฿${numStr(C.methods[iDDM].val * 0.065 / 1.03)} × (1+g 3%); g 3%, r 9.5%`), 'DDM: รูป "(1+g 3%)" มี g คั่นก่อนตัวเลข → ต้องอ่านเป็น ×1.03 → สูตรตรง → เงียบ (เคส THREL)');
  reject('W14', setMdesc(iDDM, `D₁ = ปันผล TTM ฿${numStr(C.methods[iDDM].val * 0.065 / 1.03)} (ผลรวม 4 ไตรมาส: ฿2.5+฿2.6+฿2.7+฿2.7) × (1+g); g 3%, r 9.5%`), 'DDM: วงเล็บอธิบายมีตัวเลขเงินหลายตัว → ต้องตัดวงเล็บก่อนคว้า D₁ → สูตรตรง → เงียบ (เคส TPG)');
}
// P/FCF — ฉีดการ์ดใหม่: "$4.04/หุ้น × 30x" = 121.2
reject('W14', addCard('4. P/FCF Valuation', 'FCF/share $4.04 × P/FCF เป้าหมาย 30x — สะท้อน recurring', '121.20'), 'P/FCF: mval = FCF/หุ้น × ตัวคูณ ตรงสูตร → เงียบ');
expect('W14', 'warn', addCard('4. P/FCF Valuation', 'FCF/share $4.04 × P/FCF เป้าหมาย 30x — สะท้อน recurring', '150.00'), 'P/FCF: mval 150 แต่ 4.04×30 = 121.2 (คลาด 24%) → ต้องยิง W14');
reject('W14', addCard('4. FCF Yield', 'FCF/share $13.10 ÷ FCF yield เป้า 6.0% = $218', '218.00'), 'FCF Yield: สูตร ÷ yield% เป็นคนละสูตร (ไม่ใช่ × ตัวคูณ) → ไม่ parse → เงียบ (เคส IQV)');
reject('W14', addCard('4. P/FCF Valuation', 'FCF TTM $4,860M ÷ 610M หุ้น = $7.97/หุ้น × P/FCF 22x', '175.34'), 'P/FCF: desc มี FCF รวม $4,860M นำหน้า → ต้องคว้า $7.97/หุ้น ไม่ใช่ 4,860 → สูตรตรง → เงียบ (เคส ABNB)');
// EV/EBITDA — 4 term: EBITDA × mult − net debt ÷ shares
reject('W14', addCard('4. EV/EBITDA', 'EBITDA FY2025 $5.75B × 13.5x EV/EBITDA (peer median) - net debt $16.3B ÷ 224.6M หุ้น', '273.00'), 'EV/EBITDA: (5.75B×13.5 − 16.3B) ÷ 224.6M = 273 ตรง mval → เงียบ (เคส NSC · "/" ใน "EV/EBITDA" ต้องไม่ถูกมองเป็นตัวหาร)');
expect('W14', 'warn', addCard('4. EV/EBITDA', 'EBITDA FY2026E ~$2.3B × 9x = EV ~$20.7B + เงินสดสุทธิ $1.5B ÷ 107.4M หุ้น', '240.00'), 'EV/EBITDA: (2.3B×9 + 1.5B) ÷ 107.4M = 206.7 แต่ mval 240 (คลาด 14%) → ต้องยิง (เคส FSLR ของจริง)');
reject('W14', addCard('4. EV/EBITDA', 'TTM adj. EBITDA ~$4,208M × 13x EV/EBITDA — stable cash generation หักหนี้สุทธิ $13,500M ÷ 478M หุ้น', '86.17'), 'EV/EBITDA: คำว่า "cash generation" ลอยในประโยคต้องไม่ทำให้หนี้สุทธิกลายเป็นบวก → 86.17 ตรง → เงียบ (เคส SYY)');
reject('W14', addCard('4. EV/EBITDA', 'VITAS EBITDA ~$301M × 14x + Roto-Rooter EBITDA ~$151M × 10x = EV $5,724M - net debt ~$255M ÷ 13.27M หุ้น', '412.00'), 'EV/EBITDA: sum-of-parts หลายก้อน → recompute จาก desc ไม่ได้ → ต้องเงียบ (เคส CHE)');
reject('W14', addCard('4. EV/EBITDA', 'EBITDA $4.0B (mid-point FY2026 $3.6B guide และ FY2027 target $5.75B) × 7.5x = EV $30.0B - debt $9.0B ÷ 530M หุ้น', '39.62'), 'EV/EBITDA: วงเล็บหลัง EBITDA มีตัวเลขเงินอื่น → กำกวม → ต้องเงียบ (เคส IP)');

// ── E41 / E42 / W15: ค่าที่ "derive จากราคา" ต้องไม่ค้าง (19 ส.ค. 69) ──
// คลาสบั๊กที่ gate เคยมองไม่เห็นทั้งคลาส: cron ขยับราคาทุกวัน แต่ P/E และ % ของราคาเป้าไม่ขยับตาม
// (วัดจริงก่อนแก้: P/E เพี้ยน 233/908 ใบ · % ในการ์ดเป้าเพี้ยน 81/109 ใบ ทั้งที่ npm test เขียวทุกใบ)
{
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // แก้บรรทัดคำอธิบาย (.d) ของการ์ดที่ป้ายตรงกับ label — anchor เชิงโครงสร้าง ไม่ยึดค่าใน BBL
  const setCardD = (label, txt) => (h) => h.replace(
    new RegExp(`(<div class="k">${esc(label)}</div>\\s*<div class="v[^"]*"[^>]*>[\\s\\S]*?</div>\\s*<div class="d[^"]*"[^>]*>)([\\s\\S]*?)(</div>)`),
    (m, a, v, b) => a + txt + b);
  // แก้ช่องค่า (.v) ของการ์ดที่ป้ายตรงกับ label
  const setCardV = (label, txt) => (h) => h.replace(
    new RegExp(`(<div class="k">${esc(label)}</div>\\s*<div class="v[^"]*"[^>]*>)([\\s\\S]*?)(</div>)`),
    (m, a, v, b) => a + txt + b);
  const addProse = (txt) => (h) => h.replace('<div class="sub">', `<div class="sub">${txt} `);
  const PE_LABEL = (base.match(/<div class="k">(P\/E \([^<]*\))<\/div>/) || [])[1];
  const PE_HIST = (base.match(/<div class="k">(P\/E (?:เฉลี่ย|มัธยฐาน)[^<]*)<\/div>/) || [])[1];
  const TGT_LABEL = (base.match(/<div class="k">([^<]*เป้านักวิเคราะห์[^<]*)<\/div>/) || [])[1];
  const peShown = PE_LABEL ? firstNum(grab(new RegExp(`<div class="k">${esc(PE_LABEL)}</div>\\s*<div class="v[^"]*"[^>]*>([^<]*)<`), base)) : null;
  const cur = C.isTHB ? '฿' : '$';

  if (!PE_LABEL || !PE_HIST || !TGT_LABEL || !(peShown > 0)) {
    ok(false, `E41/E42: ฐาน BBL ขาดการ์ดที่ fixture ต้องใช้ (P/E="${PE_LABEL}" · P/E ประวัติ="${PE_HIST}" · เป้า="${TGT_LABEL}" · P/E ที่โชว์=${peShown})`);
  } else {
    const epsFor = (pe) => numStr(Math.round(PX / pe * 100) / 100);            // EPS ที่ทำให้ ราคา÷EPS = pe พอดี
    const tgt = numStr(Math.round(PX * 1.33 * 100) / 100);                      // ราคาเป้าสมมติ ~+33% จากราคาจริง
    const tgtPct = (PX ? (parseFloat(tgt) - PX) / PX * 100 : 0);

    rejectBase('E41', 'ฐาน BBL: การ์ด P/E ไม่ประกาศ EPS ของตัวเอง → ตรวจไม่ได้ ต้องเงียบ (ไม่เดาฐานจากที่อื่น)');
    reject('E41', setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown)}`), 'E41: การ์ด P/E ประกาศ EPS ที่ทำให้ ราคา÷EPS = ค่าที่โชว์ → เงียบ');
    expect('E41', 'error', setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown * 1.5)}`), 'E41: EPS ในการ์ดทำให้ ราคา÷EPS ต่างจากที่โชว์ 50% (P/E ค้างจากราคาเก่า) → ต้องจับ');
    // เคส PWR/ENTG/FORM: ใบเดียวมี EPS หลายฐานโดยตั้งใจ (GAAP/adjusted) — ตรงฐานใดฐานหนึ่ง = ผ่าน
    reject('E41', setCardD(PE_LABEL, `EPS GAAP ${cur}${epsFor(peShown * 1.6)} • Adj. TTM ~${cur}${epsFor(peShown)}`), 'E41: การ์ดประกาศ 2 ฐาน (GAAP/Adj.) และค่าที่โชว์ตรงฐานหนึ่ง → เงียบ (เคส PWR)');
    // ป้ายเชิงประวัติ ("P/E เฉลี่ย ~5 ปี" 475 การ์ดในคลัง) ไม่ใช่ ราคา÷EPS ปัจจุบัน — ห้ามฟ้อง
    reject('E41', setCardD(PE_HIST, `EPS (TTM) ${cur}${epsFor(peShown * 3)}`), 'E41: การ์ด P/E เชิงประวัติ (เฉลี่ย/มัธยฐาน) → ไม่ใช่ ราคา÷EPS ต้องเงียบ');
    // W1: P/E "วัดได้" ของปีงบ (ราคาเฉลี่ยปีนั้น ÷ EPS ปีนั้น) ไม่ใช่ spot ÷ EPS — ตัวตรวจต้องเงียบ (ตัวซ่อมก็ข้าม · เคส TIDLOR)
    const asMeasured = (h) => setCardD('P/E FY2025 (วัดได้)', `EPS FY2025 ${cur}${epsFor(peShown * 3)}`)(
      h.replace(`<div class="k">${PE_HIST}</div>`, '<div class="k">P/E FY2025 (วัดได้)</div>'));
    reject('E41', asMeasured, 'E41: การ์ด "P/E FY2025 (วัดได้)" = ตัวคูณที่วัดจากราคาเฉลี่ยของปี ไม่ใช่ ราคา÷EPS → ต้องเงียบ');
    reject('E41', (h) => setCardD('Forward P/E (FY2026E)', `EPS FY2026E ${cur}${epsFor(peShown)}`)(
      h.replace(`<div class="k">${PE_HIST}</div>`, '<div class="k">Forward P/E (FY2026E)</div>').replace(/(<div class="k">Forward P\/E \(FY2026E\)<\/div>\s*<div class="v[^"]*"[^>]*>)[^<]*/, `$1~${peShown}x`)),
      'E41: Forward P/E (FY2026E) ที่ตรงกับ ราคา÷EPS ประมาณการ → เงียบ (ไม่ถูกจัดเป็น "วัดได้")');
    expect('E41', 'error', (h) => setCardD('Forward P/E (FY2026E)', `EPS FY2026E ${cur}${epsFor(peShown * 1.5)}`)(
      h.replace(`<div class="k">${PE_HIST}</div>`, '<div class="k">Forward P/E (FY2026E)</div>').replace(/(<div class="k">Forward P\/E \(FY2026E\)<\/div>\s*<div class="v[^"]*"[^>]*>)[^<]*/, `$1~${peShown}x`)),
      'E41: Forward P/E (FY2026E) ค้าง (ราคา÷EPS ประมาณการ ≠ ที่โชว์) → ต้องจับ (ไม่ถูกข้ามเป็น "วัดได้")');
    // stock-meta.pe = กระจกของค่าที่โชว์ → ต้องยืนบนฐาน EPS ที่ไฟล์ประกาศ (เคส ARM/JBL/STX/FORM ที่การ์ดถูกแต่ sm ค้าง)
    expect('E41', 'error', (h) => mutJson('stock-meta', (d) => { d.pe = peShown * 2; })(setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown)}`)(h)),
      'E41: stock-meta.pe ค้างเป็น 2 เท่าของฐานที่ไฟล์ประกาศ → ต้องจับ (เคส ARM/JBL/STX/FORM)');
    reject('E41', (h) => mutJson('stock-meta', (d) => { d.pe = peShown; })(setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown)}`)(h)),
      'E41: stock-meta.pe ตรงฐานที่ประกาศ → เงียบ');
    // Plan 4c-audit (MDLZ v3): การ์ด P/E มีแค่ Forward แต่ stock-meta.pe = ราคา ÷ EPS ที่การ์ด "EPS (TTM)" โชว์ → ฐานที่หน้าประกาศ = เงียบ
    {
      const EPS_CARD = (base.match(/<div class="k">(EPS \([^<]*\))<\/div>/) || [])[1];
      const ttmCard = (e) => (h) => setCardV('EPS (TTM)', `~${cur}${e}`)(h.replace(`<div class="k">${EPS_CARD}</div>`, '<div class="k">EPS (TTM)</div>'));
      const eTtm = epsFor(peShown * 1.3);
      ok(!!EPS_CARD && ttmCard(eTtm)(base) !== base, `E41 (EPS TTM): (guard) ฐานมีการ์ด EPS ให้ตั้งเป็น "EPS (TTM)" (${EPS_CARD})`);
      const withTtm = (pe) => (h) => mutJson('stock-meta', (d) => { d.pe = pe; })(ttmCard(eTtm)(setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown)}`)(h)));
      reject('E41', withTtm(PX / parseFloat(eTtm)), 'E41: stock-meta.pe = ราคา ÷ EPS ของการ์ด "EPS (TTM)" (ฐานที่หน้าประกาศ ไม่ใช่ฐานของการ์ด P/E) → เงียบ (เคส MDLZ v3)');
      expect('E41', 'error', withTtm(peShown * 2), 'E41: มีการ์ด "EPS (TTM)" แต่ stock-meta.pe ไม่ตรงฐานใดเลย → ยังต้องจับ');
    }

    // E42 — % ในการ์ดราคาเป้า (เคส AAOI: ค้างที่ +8.7% ทั้งที่ราคาปัจจุบันให้ +24.3%)
    rejectBase('E42', 'ฐาน BBL: การ์ดเป้าไม่ได้เขียน % ไว้ → ไม่มีอะไรให้เทียบ ต้องเงียบ');
    reject('E42', setCardV(TGT_LABEL, `~${cur}${tgt} (+${tgtPct.toFixed(1)}%)`), 'E42: % ในการ์ดเป้าตรงกับ (เป้า−ราคา)/ราคา → เงียบ');
    expect('E42', 'error', setCardV(TGT_LABEL, `~${cur}${tgt} (+${(tgtPct - 12).toFixed(1)}%)`), 'E42: % ในการ์ดเป้าค้าง 12 จุด% จากราคาปัจจุบัน → ต้องจับ (เคส AAOI)');

    // convergence (E-policy): ค้าง → healer → เงียบ + idempotent — ลงทะเบียนให้ E41/E42 (conv() = ตัวช่วยระดับไฟล์)
    // E41: การ์ด P/E (TTM) ค้างที่ 1.5 เท่าของค่าจริง ขณะ EPS ที่พิมพ์ไว้ (.d) คงที่ทำให้ควรเป็นอีกค่า — healer เขียน .v ใหม่จาก ราคา÷EPS
    conv('E41', setCardV(PE_LABEL, `~${(peShown * 1.5).toFixed(1)}x`)(setCardD(PE_LABEL, `EPS (TTM) ${cur}${epsFor(peShown)}`)(base)),
      'E41 convergence: การ์ด P/E ค้างที่ 1.5 เท่าของค่าจริง (EPS ที่พิมพ์คงที่)');
    // E42: % ในการ์ดเป้าค้าง 12 จุด% จากราคาปัจจุบัน — healer เขียน % ใหม่จาก (เป้า−ราคา)/ราคา (เป้าเป็นสมมติฐาน ไม่ถูกแตะ)
    conv('E42', setCardV(TGT_LABEL, `~${cur}${tgt} (+${(tgtPct - 12).toFixed(1)}%)`)(base),
      'E42 convergence: % ในการ์ดเป้าค้าง 12 จุด% จากราคาปัจจุบัน');

    // W15 — % ของราคาเป้าที่เขียนในเนื้อความ (cron แตะ prose ไม่ได้ → เป็น warning)
    rejectBase('W15', 'ฐาน BBL: ไม่มี % ของราคาเป้าในเนื้อความ → ต้องเงียบ');
    expect('W15', 'warn', addProse(`นักวิเคราะห์ 12 ราย ให้เป้าเฉลี่ย ${cur}${tgt} (+${(tgtPct - 15).toFixed(1)}%)`), 'W15: % ของราคาเป้าในเนื้อความค้าง 15 จุด% → ต้องเตือน');
    reject('W15', addProse(`นักวิเคราะห์ 12 ราย ให้เป้าเฉลี่ย ${cur}${tgt} (+${tgtPct.toFixed(1)}%)`), 'W15: % ในเนื้อความตรงกับราคาปัจจุบัน → เงียบ');
    reject('W15', addProse(`ราคาฟื้นจาก ${cur}${numStr(PX * 0.6)} มาที่ ${cur}${tgt} (+${(tgtPct - 15).toFixed(1)}%)`), 'W15: ประโยคเล่าการวิ่งของราคา (ไม่มีบริบท "เป้า/นักวิเคราะห์") → ต้องเงียบ (เคส AEHR)');
    reject('W15', addProse(`เป้าเฉลี่ย ${cur}${tgt} (+${(tgtPct - 15).toFixed(1)}% ต่อปี)`), 'W15: วงเล็บเป็นผลตอบแทนตามช่วงเวลา ไม่ใช่ส่วนต่างจากราคา → ต้องเงียบ');
    reject('W15', addProse(`StockAnalysis.com — ราคา ${cur}${numStr(PX * 0.85)}, เป้าเฉลี่ย ${cur}${tgt} (+${(tgtPct - 15).toFixed(1)}%)`), 'W15: ตัวเลขยกมาจากแหล่งพร้อมราคาของแหล่งเอง → ต้องเงียบ (เคส LII)');
    reject('W15', addProse(`เงินปันผลต่อหุ้น ${cur}${numStr(PX * 0.05)} (+${(tgtPct - 15).toFixed(1)}%)`), 'W15: เลขเงิน < ¼ ราคา = ปันผล/EPS ไม่ใช่ราคาเป้า → ต้องเงียบ');
  }
}

// ── E43 / W16: Market Cap = ราคา × หุ้น · P/S = Market Cap ÷ รายได้ (19 ส.ค. 69) ──
// คลาสเดียวกับ E41/E42 — วัดก่อนแก้: Market Cap คลาด 544/908 ใบ (ACN 36% · ADSK 31%)
{
  const DVT = require('../tools/derived-values.js');
  const setCard = (label, v, d) => (h) => h.replace(
    new RegExp(`(<div class="k">${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</div>\\s*<div class="v[^"]*"[^>]*>)([\\s\\S]*?)(</div>\\s*<div class="d[^"]*"[^>]*>)([\\s\\S]*?)(</div>)`),
    (m, a, ov, b, od, z) => a + v + b + d + z);
  const mc = DVT.mcapCards(base, PX)[0];
  const cur = C.isTHB ? '฿' : '$';

  if (!mc) {
    ok(false, 'E43: ฐาน BBL อ่านการ์ด Market Cap ไม่ได้ (ต้องมีมูลค่า + จำนวนหุ้นในบรรทัด .d)');
  } else {
    const M = 1e6;
    const shM = mc.shares / M;                                   // จำนวนหุ้นของฐาน (หน่วยล้านหุ้น)
    const capOf = (mult) => numStr(Math.round(PX * mc.shares * mult / M * 10) / 10);   // มูลค่าตลาดในหน่วย "ล้าน"
    rejectBase('E43', 'ฐาน BBL: Market Cap ตรงกับ ราคา × หุ้น ภายในเกณฑ์ → ต้องเงียบ');
    reject('E43', setCard('Market Cap', `~${cur}${capOf(1)} ล้าน`, `~${numStr(shM)} ล้านหุ้น`), 'E43: มูลค่าตลาด = ราคา × หุ้น พอดี → เงียบ');
    expect('E43', 'error', setCard('Market Cap', `~${cur}${capOf(0.7)} ล้าน`, `~${numStr(shM)} ล้านหุ้น`), 'E43: มูลค่าตลาดค้างที่ 70% ของ ราคา × หุ้น (ราคาวิ่งขึ้นแต่ cap ไม่ตาม) → ต้องจับ');
    // ADR/ADS: จำนวน "หน่วย" ไม่ใช่หุ้นที่ใช้คิด cap — เดา = เขียนผิดหลักเลข (เคส BABA/ASML/BIDU)
    reject('E43', setCard('Market Cap', `~${cur}${capOf(0.7)} ล้าน`, `~${numStr(shM)} ล้าน ADR`), 'E43: บรรทัดบอกจำนวน ADR ไม่ใช่หุ้นสามัญ → ต้องเงียบ (เคส BABA/ASML)');
    // หลุดย่าน = คนละฐาน (cap ของทั้งกลุ่ม/หุ้นบางคลาส) ไม่ใช่ "ค้างจากราคา"
    reject('E43', setCard('Market Cap', `~${cur}${capOf(0.1)} ล้าน`, `~${numStr(shM)} ล้านหุ้น`), 'E43: ราคาที่ implied จากการ์ดหลุดย่าน (คนละฐาน) → ต้องเงียบ ไม่เดา');
    reject('E43', setCard('Market Cap', `~${cur}${capOf(0.7)} ล้าน`, 'หุ้นหมุนเวียนกระจายตัวดี'), 'E43: บรรทัด .d ไม่ประกาศจำนวนหุ้น → ตรวจไม่ได้ ต้องเงียบ');
    // เกณฑ์ต้องรองรับค่าหยาบในหน่วยใหญ่ — "N ล้านล้าน" ทศนิยม 2 ตำแหน่ง ครึ่ง ulp = 5e9
    ok(DVT.nearMcap(2.004e12, 2e12, '2.00', 1e12) && !DVT.nearMcap(2.4e12, 2e12, '2.00', 1e12),
      'E43: เกณฑ์ = max(3%, ครึ่งหลักสุดท้ายของหน่วยที่เขียน) — กันเคส error ที่ตัวซ่อมเคลียร์ไม่ได้');

    // W16: P/S ใช้ตัวตั้งจากการ์ด Market Cap (ข้ามการ์ด) จึงเป็น warn (ยกเป็น error ระยะ 1 — ข้อ C(ค) หลัง quarantine + heal = 0)
    const revM = PX * mc.shares / 4 / M;                          // รายได้ที่ทำให้ P/S = 4.0x พอดี
    rejectBase('W16', 'ฐาน BBL: ไม่มีการ์ด P/S → ต้องเงียบ');
    reject('W16', addCardKV('P/S (TTM)', '4.0x', `รายได้ TTM ${cur}${numStr(revM)} ล้าน`), 'W16: P/S = Market Cap ÷ รายได้ พอดี → เงียบ');
    expect('W16', 'error', addCardKV('P/S (TTM)', '2.5x', `รายได้ TTM ${cur}${numStr(revM)} ล้าน`), 'W16: P/S ค้าง (2.5x ทั้งที่ cap÷รายได้ = 4.0x) → ต้องเตือน');
    // การ์ดที่เขียนเป็นจำนวนเต็ม: ต่างได้ถึงครึ่งหลัก (ตัวซ่อมปัดแล้วได้เลขเดิม — ต้องไม่เตือนค้าง)
    reject('W16', addCardKV('P/S (TTM)', '4x', `รายได้ TTM ${cur}${numStr(PX * mc.shares / 4.3 / M)} ล้าน`), 'W16: การ์ดเขียน "4x" (จำนวนเต็ม) ค่าจริง 4.3x → อยู่ในครึ่งหลักสุดท้าย ต้องเงียบ');
    expect('W16', 'error', addCardKV('P/S (TTM)', '4x', `รายได้ TTM ${cur}${numStr(PX * mc.shares / 5.2 / M)} ล้าน`), 'W16: การ์ดเขียน "4x" แต่ค่าจริง 5.2x (เกินครึ่งหลัก) → ต้องเตือน');
    reject('W16', addCardKV('P/S (TTM)', '2.5x', 'พรีเมียมเทียบกลุ่ม SaaS'), 'W16: การ์ดไม่ประกาศรายได้ → ตรวจไม่ได้ ต้องเงียบ');
    reject('W16', addCardKV('P/S มัธยฐานของตัวเอง', '2.5x', `รายได้ TTM ${cur}${numStr(revM)} ล้าน`), 'W16: ป้ายเชิงประวัติ (มัธยฐาน) ไม่ใช่ P/S ปัจจุบัน → ต้องเงียบ (เคส PAAS)');
    reject('W16', addCardKV('EV/Sales (TTM)', '2.5x', `รายได้ TTM ${cur}${numStr(revM)} ล้าน`), 'W16: EV/Sales ต้องใช้หนี้สุทธิ ไม่มีฐานให้อ่าน → ต้องเงียบ');

    // convergence (E-policy): ค้าง → healer → เงียบ + idempotent — ลงทะเบียนให้ E41/E42/E43/W16 (conv() = ตัวช่วยระดับไฟล์)
    conv('W16', addCardKV('P/S (TTM)', '2.5x', `รายได้ TTM ${cur}${numStr(revM)} ล้าน`)(base), 'W16 convergence: P/S ค้าง');
    conv('E43', setKVD('Market Cap', `${cur}${numStr(PX * mc.shares * 0.8 / M)} ล้าน`, `${numStr(mc.shares / M)} ล้านหุ้น`)(base), 'E43 convergence: Market Cap ค้าง');
  }
}

// ── E40 / W13: ความถูกต้องของ tag ต่อหุ้น ──
// E40/W13 อ่าน tag จากไฟล์บนดิสก์ ไม่ใช่จาก HTML ⇒ mutation แบบแก้สตริงฉีดไม่ได้
// จึงต้องฉีดผ่าน opts.tagData (ช่องที่ออกแบบไว้ให้เทสโดยเฉพาะ)
{
  const T = require('../tools/tag-lib.js');
  const list = [
    { slug: 'thai-consumption', label: 'การบริโภคในประเทศไทย', aliases: ['ค้าปลีก'], desc: 'd', kind: 'driver' },
    { slug: 'thai-bank', label: 'ธนาคารไทย', aliases: ['แบงก์ไทย'], desc: 'd', kind: 'business' },
  ];
  const vocab = { version: 1, list, bySlug: new Map(list.map((e) => [e.slug, e])) };
  const mk = (slugs) => ({ vocabVersion: 1, tags: slugs ? { BBL: slugs } : {}, requests: [] });
  const run = (slugs) => checkHtml(base, 'BBL.html', { tagData: mk(slugs), vocab });

  const good = run(['thai-consumption', 'thai-bank']);
  ok(!errIds(good).has('E40'), 'E40: tag ถูกต้อง → ไม่ยิง');
  ok(!allIds(good).has('W13'), 'W13: มี 2 tag → ไม่ยิง');

  ok(errIds(run(null)).has('E40'), 'E40: ไม่มี entry ใน tags.json → ยิง');
  ok(errIds(run(['ไม่มีจริง'])).has('E40'), 'E40: slug นอกคลัง → ยิง');
  ok(errIds(run(['thai-consumption', 'thai-bank', 'thai-consumption', 'thai-bank'])).has('E40'), 'E40: เกิน 3 slug → ยิง');
  ok(errIds(run(['thai-consumption', 'thai-consumption'])).has('E40'), 'E40: slug ซ้ำกันเอง → ยิง');

  // W13 ใหม่: เตือนเมื่อ "ไม่มีธีมธุรกิจเลย" ไม่ใช่ "มี tag เดียว"
  const oneBiz = run(['thai-bank']);                    // ธีม business เดี่ยว = ถูกต้อง ต้องเงียบ
  ok(!allIds(oneBiz).has('W13'), 'W13: ธีมธุรกิจเดี่ยว → ไม่ยิง (ไม่ใช่ข้อบกพร่อง)');
  ok(!errIds(oneBiz).has('E40'), 'W13: ธีมธุรกิจเดี่ยว → E40 ไม่ยิงด้วย');
  const driverOnly = run(['thai-consumption']);         // มีแต่ธีม driver = บอกไม่ได้ว่าทำอะไร
  ok(allIds(driverOnly).has('W13'), 'W13: มีแต่ธีม driver → ยิง');
  ok(!errIds(driverOnly).has('E40'), 'W13: มีแต่ธีม driver → เป็น warning ไม่ใช่ error');
}

// ── W17: ผลตอบแทนฉาก 3 ปี (หมวด 6) ต้องวัดจากราคาปัจจุบัน (20 ส.ค. 69) ──
// คลาสที่ gate มองไม่เห็นมาทั้งคลาส: cron ขยับราคาทุกวัน แต่ % ของฉาก Bear/Base/Bull ไม่ขยับตาม
// (วัดตอนเคลียร์คิว price-flags: ค้างทั้ง 11/11 ใบ ทั้งที่ `npm test` รายงาน error 0 —
//  หนักสุดคือ RGLD ฉาก Bear โชว์ +8.7% ทั้งที่ของจริง −11.3% = "กรณีเลวร้ายสุดยังกำไร" ซึ่งกลับความหมายของฉาก)
// ★ ต่างจาก check อื่นตรงที่ **ฐาน BBL เองก็ค้างอยู่จริง** (จุดเข้าเดิม ฿196.30 · ราคาตอนนี้ ฿189.50)
//   ⇒ ใช้ reject()/rejectBase() ไม่ได้ (precondition คือฐานต้องสะอาด) ต้องสร้าง "ฉบับซ่อมแล้ว" เป็นตัวตั้งเอง
{
  const DV = require('../tools/derived-values.js');
  const res = (h) => checkHtml(h, 'BBL.html');
  const fires = (h) => allIds(res(h)).has('W17');
  const msgOf = (h) => ([...res(h).errors, ...res(h).warnings].find((w) => w.id === 'W17') || {}).msg || '';
  // ทำให้ทั้งหมวด 6 สอดคล้องกับราคา p — จำลอง "ใบที่ค้างจากจุดเข้า p" (ค้างพร้อมกันทั้ง 3 คอลัมน์ เหมือนของจริง)
  // patchDerived ไม่แตะราคาใน header ⇒ at(130) = ไฟล์ที่ header ยัง ฿189.50 แต่ฉากคิดจากจุดเข้า ฿130
  const at = (p) => DV.patchDerived(base, p).html;
  // ── parser หมวด 6 ชุดเดียว (code-audit §2.5): ตัวตรวจกับตัวเขียนต้องเห็นคอลัมน์ชุดเดียวกัน ──
  {
    const cols = DV.scenarioColumns(base);
    ok(cols.length === 3 && cols.map((c) => c.kind).join() === 'bear,base,bull' && cols.every((c) => c.tgt > 0), 'scenarioColumns: BBL 3 คอลัมน์ bear/base/bull มีเป้า');
    ok(JSON.stringify(cols.map(({ tgt, eps, pe, g, ret, div }) => ({ tgt, eps, pe, g, ret, div }))) === JSON.stringify(C.scenarios.map(({ tgt, eps, pe, g, ret, div }) => ({ tgt, eps, pe, g, ret, div }))), 'scenarioColumns = ctx.scenarios (gate ใช้ parser เดียวกัน)');
    // (a) ช่องว่าง 2 ตัวใน class — ทั้งคู่ต้องเห็นเหมือนกัน (เห็นทั้งคู่ หรือไม่เห็นทั้งคู่)
    const dbl = base.replace('<div class="col bear">', '<div class="col  bear">');
    ok((DV.scenarioColumns(dbl).length === 3) === (DV.scenarioBlock(dbl) != null), '(a) class="col  bear": ตัวตรวจ/ตัวเขียนเห็นตรงกัน');
    // (b) attribute หลัง kind
    const attr = base.replace('<div class="col bear">', '<div class="col bear" id="x">');
    ok((DV.scenarioColumns(attr).length === 3) === (DV.scenarioBlock(attr) != null), '(b) <div class="col bear" id=…>: เห็นตรงกัน');
    // (c) col หลงอยู่นอก section scn — ต้องไม่นับ
    const stray = base.replace('<footer>', '<div class="col bear"><div class="tgt">$1</div></div><footer>');
    // ★ กติกา fixture ข้อ 2: มิวเทชันที่ "ไม่เปลี่ยนอะไร" = anchor เพี้ยน ต้อง fail ไม่ใช่ผ่านเงียบ
    //   (ถ้า <footer> หายไปจาก skeleton เมื่อไร เคสนี้จะกลายเป็นการนับคอลัมน์ของ base เฉย ๆ)
    ok(stray !== base && DV.scenarioColumns(stray).length === 3, '(c) col นอก section scn ไม่ถูกนับ');
    // (d) 4 คอลัมน์ — ตัวเขียนต้องเงียบ (null) ตัวตรวจต้องยังอ่านได้ 4 (E24/W01 ตรวจต่อ)
    // ★ ต่อคอลัมน์ bull ที่ 4 หลัง 3 </div> ปิดตัว (body/col/scn wrapper) — ปรับจาก brief เพราะ
    //   fixture จริงมี <p> คั่นก่อน </section> (ไม่ใช่ 3 </div> ตามด้วย </section> ทันที)
    const four = base.replace(/(<div class="col bull">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>)/, (m, a) => a + '<div class="col bull"><div class="tgt">$9</div></div>');
    ok(four !== base && DV.scenarioBlock(four) == null && DV.scenarioColumns(four).length === 4, '(d) 4 คอลัมน์: ตัวเขียนเงียบ · ตัวตรวจอ่านได้ 4');
    // fix round 1 (reviewer finding #1): EPS ติดลบที่มี "$"/"฿" คั่นระหว่างเครื่องหมายกับตัวเลข (เช่น "~−$2.33")
    // ต้อง strip tag + สกุลเงินก่อนจับตัวเลข (เหมือน firstNum เดิมของ gate) ไม่งั้น "-" จะเริ่มจับไม่ได้ → เห็นเป็นบวก
    const epsNeg = base.replace(
      /(<div class="col bear">[\s\S]*?EPS ปี 3<\/span>\s*<span>)([\s\S]*?)(<\/span>)/,
      (m, a, v, b) => a + '~−$2.33' + b,
    );
    ok(epsNeg !== base && DV.scenarioColumns(epsNeg)[0].eps === -2.33,
      'fix#1: EPS ฉาก Bear "~−$2.33" ($ คั่นกลางเครื่องหมาย/ตัวเลข) → scenarioColumns ต้องได้ -2.33 ไม่ใช่ 2.33');
  }
  const fresh = at(PX);
  const retOf = (h, kind) => (h.match(new RegExp(`<div class="col ${kind}">[\\s\\S]*?<div class="ret[^"]*">([^<]*)<`)) || [])[1] || '';
  const setIn = (kind, cls, txt) => (h) => h.replace(
    new RegExp(`(<div class="col ${kind}">[\\s\\S]*?<div class="${cls}[^"]*">)([^<]*)(</div>)`), (m, a, v, b) => a + txt + b);
  const numOf = (s) => parseFloat(String(s).replace(/−/g, '-').replace(/[^0-9.\-]/g, ' ').trim().split(/\s+/)[0]);
  // ★ ห้าม hardcode เป้า/ปันผลของ BBL (กฎ fixture ข้อ 1) — อ่านจากใบจริงทุกครั้ง
  const bearScn = C.scenarios[0];
  const bearTgt = bearScn.tgt;                                   // เป้าฉาก Bear (สมมติฐาน ไม่ขึ้นกับราคา)
  const bearDps = bearScn.div || 0;                              // ปันผลสะสม 3 ปีของใบนั้น
  const bearPlain = (bearTgt - PX) / PX * 100;                   // ถ้าคิดแบบ "ไม่รวมปันผล"
  const bearDiv = (bearTgt + bearDps - PX) / PX * 100;           // ฐานที่ BBL ใช้จริง = รวมปันผล

  // ★ ห้ามยืนบน "สภาพของ BBL บนดิสก์" — พอคลังถูกกวาดด้วย `--heal-derived --write` ฐานจะสะอาด
  //   แล้วเทสที่เขียนว่า "ฐานต้องค้าง" จะ fail ทั้งที่โค้ดไม่ได้ผิดอะไร ⇒ ตั้งฉากค้างขึ้นมาเองเสมอ
  const stale = PX * 1.035;                                      // ★ ดริฟต์เชิงสัดส่วน ไม่ใช่ literal ฿196.30 เดิม
  //   (literal เงียบทันทีที่ cron ขยับราคามาชนค่านั้นพอดี — วัดจริงที่ราคา ฿196 เคสนี้ตกทั้งที่ checker ไม่ผิด)
  ok(fresh !== at(stale), 'W17: (guard) ตัวช่วย at() เปลี่ยนหมวด 6 ได้จริง — ไม่งั้นเทสด้านล่างพิสูจน์อะไรไม่ได้');
  ok(fires(at(stale)), `W17: ใบที่ค้างจากจุดเข้าเก่า ${numStr(stale)} ขณะราคาจริง ${numStr(PX)} → ต้องจับได้`);
  // ★★ คุณสมบัติที่สำคัญที่สุด: ขอบเขตตัวตรวจ = ขอบเขตตัวซ่อม
  //    ฟ้องในที่ที่ heal เอื้อมไม่ถึง = warning ที่เคลียร์ไม่ได้ (และถ้าวันหนึ่งเลื่อนเป็น error = cron ตาย)
  ok(!fires(fresh), 'W17: ซ่อมด้วย patchDerived แล้ว → ต้องเงียบ (ตัวตรวจฟ้องเฉพาะที่ตัวซ่อมเอื้อมถึง)');
  // convergence (E-policy) ผ่าน conv() ระดับไฟล์ — reuse มิวเทชัน at(PX*0.8) ที่พิสูจน์แล้วว่ายิง W17 (บรรทัดล่างนี้)
  conv('W17', at(PX * 0.8), 'W17 convergence: หมวด 6 ค้าง');
  ok(!DV.patchDerived(fresh, PX).changes.some((c) => /หมวด 6/.test(c)),
    'W17: ซ่อมซ้ำรอบสอง → ไม่มีอะไรให้แก้ (idempotent — กัน cron เขียนไฟล์ทุกวันโดยไม่มีของค้างจริง)');

  ok(fires(at(PX * 0.8)), 'W17: ทั้งสามคอลัมน์ค้างพร้อมกันจากจุดเข้าที่ต่ำกว่า 20% → ต้องจับ');
  ok(/ต่อปี/.test(msgOf(at(PX * 0.8))), 'W17: รายงานทั้ง %/ปี ที่ค้าง ไม่ใช่แค่ผลตอบแทนรวม');
  ok(/จุดเข้า/.test(msgOf(at(PX * 0.8))), 'W17: รายงานป้าย "จากจุดเข้า" ที่ไม่ตรงราคาด้วย');

  // เคส RGLD: ราคาวิ่งขึ้นไปมากจนฉาก Bear ที่เคยเป็นบวก ต้องกลับเป็นลบ
  // ★ บังคับโซนเอง — เดิมเขียนตายว่า "จุดเข้า ฿130 → ฉากบวก แล้วซ่อมต้องได้ติดลบ" ซึ่งจริงเฉพาะตอน
  //   ราคา > เป้า Bear + ปันผล (BBL = ฿177) เท่านั้น (วัดจริง: จำลอง cron ที่ ฿165 แล้วเคสนี้ตกทั้งที่โค้ดไม่ผิด)
  //   ⇒ วางจุดเข้าไว้ "คนละฝั่งของเส้นแบ่งเครื่องหมาย" กับราคาปัจจุบันเสมอ แล้วเช็คว่าซ่อมแล้วพลิกกลับมาถูกฝั่ง
  const flipLine = bearTgt + bearDps;                            // ฉาก Bear เปลี่ยนเครื่องหมายที่ราคานี้
  const wantNeg = PX > flipLine;                                 // ราคาปัจจุบันอยู่ฝั่งไหนของเส้น
  const rgld = at(flipLine * (wantNeg ? 0.9 : 1.1));             // จุดเข้าฝั่งตรงข้าม ⇒ ฉากโชว์เครื่องหมายผิด
  const bearOf = (h) => numOf(retOf(h, 'bear'));
  ok(wantNeg ? bearOf(rgld) > 0 : bearOf(rgld) < 0,
    `W17: (ตั้งฉากทดสอบ) จุดเข้าคนละฝั่งของ ${numStr(flipLine)} ทำให้ฉาก Bear โชว์เครื่องหมายตรงข้ามกับความจริง`);
  ok(fires(rgld), 'W17: ฉาก Bear โชว์ผลตอบแทนกลับเครื่องหมายจากที่ราคาปัจจุบันให้ → ต้องจับ (เคส RGLD)');
  ok(wantNeg ? bearOf(DV.patchDerived(rgld, PX).html) < 0 : bearOf(DV.patchDerived(rgld, PX).html) > 0,
    'W17: ตัวซ่อมพลิกฉาก Bear กลับมาตรงเครื่องหมายตามราคาปัจจุบัน');

  // ★ รักษาสมมติฐานปันผลของใบนั้น — BBL ใช้ฐาน "รวมปันผล" ห้ามสลับไปฐานไม่รวมปันผล
  //   (คำว่า "รวมปันผล" ใน hint ตัดสินไม่ได้ เพราะ skeleton พิมพ์ติดมาทุกใบ — ต้องถอดจากตัวเลขที่โชว์เอง)
  ok(Math.abs(numOf(retOf(fresh, 'bear')) - bearDiv) <= 1,
    `W17: ตัวซ่อมคงฐาน "รวมปันผล" ของ BBL (ได้ ${retOf(fresh, 'bear').trim()} ≈ ${bearDiv.toFixed(1)}% ไม่ใช่ ${bearPlain.toFixed(1)}%)`);

  // เกณฑ์ความคลาด — กว้างพอให้ค่าที่ปัดแล้วผ่าน แคบพอจับของค้างจริง
  const setBear = (tot, py) => setIn('bear', 'ret', `รวม ~ ${tot}% (≈ ${py}%/ปี)`);
  const cagr3 = (v) => (Math.pow(1 + v / 100, 1 / 3) - 1) * 100;
  ok(!fires(setBear(bearDiv.toFixed(1), cagr3(bearDiv).toFixed(1))(fresh)), 'W17: ค่าตรงสูตรพอดี → เงียบ');
  // ★ ของค้างจริงขยับ "ทั้งสามคอลัมน์ + ทั้งรวมและ %/ปี" พร้อมกัน (มาจากจุดเข้าเก่าอันเดียวกัน)
  //   จึงจำลองด้วย at() ไม่ใช่แก้ช่องเดียว — แก้ช่องเดียวจะทำให้ใบนั้น "ไม่สอดคล้องในตัวเอง" แล้วหลุดขอบเขตไปเลย
  ok(fires(at(PX * 1.05)), 'W17: ทั้งใบค้างจากจุดเข้าที่สูงกว่าราคาจริง 5% → ต้องจับ');
  // เกณฑ์ตัวตรวจต้องกว้าง ≥ การปัดของตัวเขียนเสมอ (บทเรียนเดียวกับ MCAP_ULP):
  // ฟ้องในที่ที่ heal เขียนแล้วได้เลขเดิม = warning ที่เคลียร์ไม่ได้ (ถ้าเลื่อนเป็น error = cron ตาย)
  // ★ ห้ามเขียนเป็น "ดริฟต์ N% แล้วต้องเงียบ" (เคสเดิม `!fires(at(PX * 1.005))` — พังเองวันที่ cron
  //   ขยับ BBL 190.5 → 190 เมื่อ 22 ส.ค. 69 แล้วบล็อก price-refresh 3 วันติด): เกณฑ์ของตัวซ่อมเป็น
  //   "ครึ่งหลักสุดท้ายที่แสดง" ซึ่งเป็นค่า **สัมบูรณ์** (ป้ายจุดเข้าของ BBL เขียนเป็นจำนวนเต็ม ⇒ ครึ่งหลัก
  //   = 0.5 บาท ≈ 0.26%) ⇒ ดริฟต์ 0.5% ข้ามขอบปัดเศษหรือไม่ ขึ้นกับเศษทศนิยมของราคาวันนั้นล้วน ๆ
  //   (วัดจริง: ราคา 186–196 ทีละ 0.5 บาท เงียบแค่ 4/21 จุด) — สวนกฎ fixture ข้อ 3 ในหัวไฟล์
  // ⇒ ทดสอบ "ขอบเขตตัวตรวจ ⊆ ขอบเขตตัวซ่อม" ตรง ๆ แทน: ไม่ว่าใบจะค้างจากจุดเข้าไหน ถ้าตัวตรวจฟ้อง
  //   ตัวซ่อมต้องมีอะไรให้แก้เสมอ (price-independent — ส่วน "ต้องไม่เงียบยกแผง" มี at(PX*1.05) ด้านบนคุมอยู่)
  {
    const unfixable = [];
    for (let k = -5; k <= 5; k++) {
      const h = at(PX * (1 + k * 0.004));
      if (fires(h) && !DV.patchDerived(h, PX).changes.some((c) => /หมวด 6/.test(c))) unfixable.push((k * 0.4).toFixed(1) + '%');
    }
    ok(unfixable.length === 0, `W17: ฟ้องเฉพาะที่ตัวซ่อมเอื้อมถึง ทุกจุดเข้าในย่าน ±2% (ค้างที่ ${unfixable.join(' ') || '—'})`);
  }
  // %/ปี ที่เพี้ยนเกินเกณฑ์จำแนก (CONV_PP) จะถูกอ่านว่า "รูปไม่ชัด" ทั้งคอลัมน์ (กันเคส AWC ที่สลับที่กัน)
  // ⇒ เคสนี้ต้องเพี้ยนพอให้เกินเกณฑ์ค้าง (TOL_PY_PP) แต่ยังอยู่ในเกณฑ์จำแนก
  // ★ ระยะห่างต้อง derive จาก cagr3(bearDiv) ไม่ใช่ literal — literal '-3.3' เดิมอยู่ในเกณฑ์ (0.6, 1.2)
  //   เฉพาะช่วงราคา BBL ฿189–192 เท่านั้น (วัดจริง) ⇒ ราคาขยับ ~1% ก็หลุดกรอบแล้วเทสพังโดยโค้ดไม่ผิด
  const pyStale = (cagr3(bearDiv) - 0.9).toFixed(1);            // ห่าง 0.9 จุด% เสมอ: > TOL_PY_PP (0.6) แต่ < CONV_PP (1.2)
  ok(fires(setBear(bearDiv.toFixed(1), pyStale)(fresh)), 'W17: %/ปี ค้าง ~1 จุด% ทั้งที่ผลตอบแทนรวมถูก → ต้องจับ');

  // ★ ห้ามใช้ literal ('250' เดิม): ป้ายที่ห่างจากราคามาก ๆ ทำให้ "เสียง hint" ใน scenarioPlan เงียบ
  //   (เงื่อนไข near ≤1%) เหลือแต่เสียง spread ซึ่งจะแยกขาดหรือไม่ขึ้นกับการปัดเศษ % ของใบนั้น = ขึ้นกับราคาวันนั้น
  //   (วัดจริงด้วยการจำลอง cron: ราคา ฿200 เงียบสนิททุก literal ทั้งที่ ฿196/฿205 ฟ้องปกติ)
  // ⇒ ขยับ 1 หลักสุดท้ายที่แสดง = ค่าที่ "น้อยที่สุดที่ยังต้องฟ้อง" และใกล้พอให้ plan ตัดสินได้ทุกราคา
  {
    const h0 = (DV.scenarioPlan(fresh, PX) || { block: {} }).block.hint;
    const ulp = h0 ? Math.pow(10, -((String(h0.num).split('.')[1] || '').length)) : 1;
    const bumped = h0 ? fresh.replace(/(จากจุดเข้า\s*฿\s*)([\d.,]+)/, (m, a) => a + DV.fmtLikeNum(h0.value + ulp, h0.num)) : fresh;
    ok(!!h0 && bumped !== fresh && fires(bumped), 'W17: ป้าย "จากจุดเข้า" ต่างจากราคาปัจจุบัน 1 หลักสุดท้าย → ต้องจับ');
  }

  // ต้องเงียบเมื่อ "ตัดสินไม่ได้" — และตัวซ่อมต้องไม่แตะที่เดียวกันเป๊ะ ๆ
  // ★ 23 ก.ย. 69 (v1 codepath gap-close): "ตัดสินไม่ได้" เป็นคุณสมบัติของ **เส้นทางอนุมานฐาน** (ไม่มี scnBasis
  //   ประกาศไว้ ต้อง vote ข้ามคอลัมน์) — v2 (base) ประกาศ scnBasis ไว้ตรง ๆ แล้ว ⇒ ไม่ต้องเดาอีก จึงฟ้อง
  //   คอลัมน์ที่หลุดตรง ๆ แทนที่จะเงียบ (พฤติกรรมใหม่ถูกต้องกว่าเดิม ไม่ใช่ regression) — เคสนี้ทดสอบเส้นทาง
  //   อนุมานของ v1 โดยเฉพาะ ต้องใช้ v1Base ไม่ใช่ base
  const freshV1 = DV.patchDerived(v1Base, PX).html;
  const broken = setIn('bear', 'tgt', '฿999')(freshV1);          // คอลัมน์เดียวหลุด → ถอดจุดเข้าร่วมของ 3 คอลัมน์ไม่ได้
  ok(!fires(broken), 'W17: (v1) คอลัมน์เดียวไม่สอดคล้องกับอีกสองคอลัมน์ → ตัดสินไม่ได้ ต้องเงียบ (ไม่เดาแทนคน)');
  ok(!DV.patchDerived(broken, PX).changes.some((c) => /หมวด 6/.test(c)),
    'W17: (v1) ใบที่ตัดสินไม่ได้ → ตัวซ่อมต้องไม่แตะด้วย (ขอบเขตเท่ากันสองฝั่ง)');
  // v2: เดียวกันแต่ scnBasis ประกาศแล้ว → ต้องฟ้องตรง ๆ แทนการเงียบ (ไม่มี "ตัดสินไม่ได้" อีกต่อไป)
  const brokenV2 = setIn('bear', 'tgt', '฿999')(fresh);
  ok(fires(brokenV2), 'W17: (v2) คอลัมน์เดียวไม่สอดคล้อง แต่ scnBasis ประกาศแล้ว → ต้องฟ้อง ไม่ใช่เงียบเหมือน v1');

  // ★★ สูตร %/ปี เป็นของ "ผู้เขียนใบนั้น" ไม่ใช่ของราคาวันนั้น (2 ก.ย. 69 — ทำ cron ล้มจริง)
  //   ช่องที่ผลตอบแทนน้อยพอจน CAGR กับ total/N **ปัดแล้วได้เลขเดียวกัน** แยกไม่ออกจากสิ่งที่พิมพ์ไว้
  //   ⇒ ถ้าปล่อยให้แต่ละช่องเลือกสูตร "ที่ใกล้ค่าที่โชว์กว่า" เอง ใบจะพลิก CAGR → linear ตามราคาของวัน
  //   (AAPL @325.13: Bull total +28% → CAGR 8.58 / linear 9.33 ปัดเป็น "9%" ทั้งคู่ ⇒ รอบหน้าเลือก linear
  //    แล้วเขียน 13%/ปี ทับ 11%/ปี — 38% ของช่วงราคา 250–400 พลิกแบบนี้)
  //   ⇒ สูตรต้องตัดสิน "ทั้งใบ" โดยช่องที่แยกขาดที่สุด (ช่องตัวเลขใหญ่ที่การปัดหลอกไม่ได้) —
  //     จำลองด้วยการยัดสูตร linear ให้ช่องเดียว (เลือกช่องจากข้อมูลจริง ดูด้านล่าง): ตัวตรวจต้องฟ้อง และตัวซ่อมต้องดึงกลับเป็น CAGR
  //     (heuristic เดิมเลือกทีละช่องแบบ "ใกล้ค่าที่โชว์กว่า" ⇒ ยอมรับช่องนั้นเป็น linear แล้วปล่อยค้างตลอดไป)
  {
    const pyOf = (s) => {
      const m = String(s).match(/([+\-−–]?\s*[\d.]+)\s*%\s*\/\s*ปี/);
      return m ? parseFloat(m[1].replace(/[−–]/g, '-').replace(/\s/g, '')) : NaN;
    };
    // ★★ ห้ามตรึงช่อง 'base' (บทเรียน 2 ก.ย. 69 — พังจริงที่ ฿250 บน main):
    //   ช่องที่ผลตอบแทนรวมออกมา ~0 มี CAGR = linear **เท่ากันเป๊ะ** ⇒ "พลิกเป็น linear" ไม่มีอยู่จริง
    //   เชิงความหมาย · Math.sign(0) = 0 ทำให้ offset หายไป เขียนค่าเดิมกลับลงไป แล้ว halfQ ใน
    //   derived-values.js ตัดช่องนั้นออกจากการโหวต ⇒ ตัวตรวจเงียบ "อย่างถูกต้อง" แต่เคสคาดว่าต้องจับ
    //   (BBL @฿250: ฉาก Base = −0% ⇒ Δ = 0)
    //   ⇒ เลือกช่องจากข้อมูลจริง: เรียงตามระยะห่างสองสูตร (Δ) แล้วใช้ช่อง **อันดับสอง**
    //     ไม่ใช่อันดับหนึ่ง — เพราะ pyConv จะยังเป็น 'cagr' ก็ต่อเมื่อ sep ของช่องที่พลิก
    //     ≤ PY_VOTE_RATIO × sep ของช่องที่สะอาด ⇒ ต้องเก็บช่อง Δ มากที่สุดไว้เป็น "พยานฝั่ง CAGR"
    //     (ตรงกับที่ derived-values.js ออกแบบไว้เอง: ช่อง Bull/Bear ตัวเลขใหญ่ = พยานที่การปัดหลอกไม่ได้)
    const sepOf = (k) => { const t = numOf(retOf(fresh, k)); return Math.abs(t / 3 - cagr3(t)); };
    const ranked = ['bear', 'base', 'bull'].sort((a, b) => sepOf(b) - sepOf(a));
    const flipKind = ranked[1];
    const flipRet = retOf(fresh, flipKind), flipTot = numOf(flipRet);
    const D = sepOf(flipKind);                                     // ระยะห่างสองสูตรของช่องนั้น
    // ต้องการแค่ Δ > 0 (สองสูตรไม่ทับกันสนิท) — ไม่ต้องการให้ Δ ใหญ่:
    //   เพราะวางค่าไว้ "เลยฝั่ง linear" เสมอ ⇒ dC − dL = Δ **เป๊ะ ๆ ไม่ขึ้นกับการปัด**
    //   (ทั้งคู่วัดจาก pyShown ตัวเดียวกันที่อยู่นอกช่วง [C, L] ⇒ ส่วนต่างคือ L − C ตรง ๆ)
    //   Δ = 0 เกิดเมื่อผลตอบแทนรวมของช่องนั้น ~0 ⇒ ตั้งฉาก "พลิกเป็น linear" ไม่ได้เชิงความหมาย → ต้องดัง
    ok(D > 0, `W17: (precondition) ช่อง ${flipKind} มี CAGR ≠ linear (Δ=${D.toFixed(3)}) จึงตั้งฉากพลิกสูตรได้`);
    // ★ วางค่าที่ "เลยฝั่ง linear ออกไป 1.0 จุด%" แทนการขยับจากฝั่ง CAGR 0.9 จุด% (ของเดิม)
    //   ของเดิมยึด dC = 0.9 ตายตัว ⇒ พอ Δ > 1.8 (เกิดจริงที่ ฿150–170: Δ ถึง 3.6) ค่าที่ได้กลับ
    //   **ใกล้ CAGR มากกว่า linear** → ช่องถูกอ่านเป็น cagr → ไม่มีอะไรให้ฟ้อง
    //   วางแบบนี้แทน: dL = 1.0 คงที่ · dC = Δ + 1.0 ⇒ ได้ทั้งสามเงื่อนไขพร้อมกันทุกค่า Δ
    //     dC > dL เสมอ (อ่านเป็น linear) · dC > TOL_PY_PP เสมอ (ฟ้องแน่) · dL ≤ CONV_PP เสมอ
    //     (ไม่ถูกอ่านว่า "รูปไม่ชัด" ซึ่งจะทำให้ทั้งใบเงียบ) · sep = Δ ซึ่ง ≤ Δ ของช่องอันดับหนึ่ง
    //     ⇒ pyConv ของใบยังเป็น 'cagr' เสมอ (ไม่ต้องลุ้น PY_VOTE_RATIO)
    // ★ เขียนทศนิยม 1 ตำแหน่งเสมอ ไม่ตามช่องเดิม: บางราคาช่องนั้นพิมพ์เป็นจำนวนเต็ม (dec 0)
    //   ⇒ ปัดได้คลาด ±0.5 ซึ่งดันให้ dL ทะลุ CONV_PP แล้วทั้งใบกลายเป็น "รูปไม่ชัด" (เงียบ)
    const DEC = 1, OVER = 1.0;
    const pyCagr = cagr3(flipTot), pyLin = flipTot / 3;
    const pyFlip = pyLin + Math.sign(pyLin - pyCagr) * OVER;
    const flipped = setIn(flipKind, 'ret', flipRet.replace(/([+\-−–]?\s*[\d.]+)(\s*%\s*\/\s*ปี)/,
      (m, v, tail) => (pyFlip < 0 ? '−' : '+') + Math.abs(pyFlip).toFixed(DEC) + tail))(fresh);
    // ★★ guard ต้องวัด "ปริมาณที่ตัวตรวจอ่าน" ไม่ใช่ "ไบต์ที่เปลี่ยน" — คู่แฝดของกฎ fixture ข้อ 2
    //   (ข้อ 2 = apply แล้วไฟล์ไม่เปลี่ยน · ข้อนี้ = ไฟล์เปลี่ยนแต่ความหมายไม่เปลี่ยน)
    //   ของเดิมเช็คแค่ `flipped !== fresh` ซึ่งผ่านได้ด้วยความต่างเชิงรูปแบบล้วน ๆ (เช่น "+0.0")
    //   ⇒ ยืนยันด้วยค่า **ที่ปัดแล้วจริง** (สิ่งที่ถูกพิมพ์ลงไฟล์) ตามเกณฑ์ที่ derived-values.js ใช้จริง
    const pyShown = parseFloat(pyFlip.toFixed(DEC));
    const dC = Math.abs(pyShown - pyCagr), dL = Math.abs(pyShown - pyLin);
    ok(flipped !== fresh && dL < dC && dC > DV.TOL_PY_PP && dL <= DV.CONV_PP,
      `W17: (guard) ช่อง ${flipKind} ที่พลิกถูกอ่านเป็น linear จริง (dC=${dC.toFixed(2)} > dL=${dL.toFixed(2)}, dC > ${DV.TOL_PY_PP}, dL ≤ ${DV.CONV_PP})`);
    ok(fires(flipped), 'W17: ช่องเดียวใช้สูตร linear สวนอีกสองช่อง → ต้องจับ (สูตร %/ปี เป็นของทั้งใบ)');
    const healed = pyOf(retOf(DV.patchDerived(flipped, PX).html, flipKind));
    ok(Math.abs(healed - pyCagr) <= 0.1,
      `W17: ตัวซ่อมดึงช่องที่พลิกกลับเป็นสูตรของใบ (ได้ ${healed}%/ปี ควร ~${pyCagr.toFixed(DEC)} ไม่ใช่ ${pyFlip.toFixed(DEC)})`);
  }

  // ★ ยามกันตำแหน่งเพี้ยน: ซ่อมแล้วโครง HTML ต้องไม่ขยับแม้แต่แท็กเดียว
  //   (บั๊กจริงตอนพัฒนา 20 ส.ค. 69: index ของช่อง ret คิดจากหัวแท็ก <div class="col …"> ผิดไป ~22 ตัวอักษร
  //    ⇒ เขียนทับตัวแท็กเอง ไฟล์พัง แล้ว **ทุก check เงียบหมด** เพราะ parse ไม่ผ่าน = "สะอาดปลอม")
  const cnt = (h, re) => (h.match(re) || []).length;
  ok([/<div\b/g, /<\/div>/g, /<div class="ret/g, /<div class="tgt">/g, /<div class="col /g, /<li>/g]
    .every((re) => cnt(rgld, re) === cnt(DV.patchDerived(rgld, PX).html, re)),
    'W17: ซ่อมแล้วจำนวนแท็ก (div/ret/tgt/col/li) เท่าเดิมทุกตัว → ไม่ได้เขียนทับโครงสร้าง');

  // ── Plan 4c-audit (26 ก.ย. 69): scnBasis ประกาศ "รวมปันผล" แต่ปันผลรวม 0 ในบางฉาก/ทุกฉาก (schema: div ≥ 0) ──
  //   ใบ migrate CHKP (0/0/0) · S (0/0.05/0.08) + perYear null: เดิม impD = null → mean(null) throw ⇒ W17 = "ตรวจไม่สำเร็จ"
  //   (ตัวซ่อม patchDerived#7 เรียก scenarioPlan ตัวเดียวกัน = cron ล้มที่ใบเดียวกัน) · ต้องตัดสินได้: ปันผล 0 = ราคาเป้าล้วน
  for (const [tag, divs] of [['ทุกฉาก 0', [0, 0, 0]], ['Bear 0', [0, 1, 2]]]) {
    let k = 0;
    const zeroDiv = mutJson('report-data', (d) => { d.values.scnBasis = { ...d.values.scnBasis, perYear: null }; })(
      base.replace(/(<li><span>ปันผลรวม[^<]*<\/span><span>~?)([^<]*)(<)/g, (m, a, v, b) => a + '฿' + divs[k++].toFixed(2) + b));
    ok(k === 3 && zeroDiv !== base, `W17 (${tag}): (guard) แก้ปันผลรวมครบ 3 คอลัมน์ (แก้ ${k})`);
    let freshZ = null, err = null;
    const basisZ = { years: 3, divIncluded: true, perYear: null };   // ฐานเดียวกับที่ derivedPassV2 ส่ง (report-data.values.scnBasis)
    try { freshZ = DV.patchDerived(zeroDiv, PX, { scnBasis: basisZ }).html; } catch (e) { err = e.message; }
    ok(err == null, `W17 (${tag}): ตัวซ่อม patchDerived ต้องไม่ throw (ได้ ${err})`);
    ok(!/ตรวจไม่สำเร็จ/.test(msgOf(zeroDiv)), `W17 (${tag}): scnBasis รวมปันผล + ปันผล 0 + perYear null → ตัวตรวจต้องไม่ throw (ได้ "${msgOf(zeroDiv)}")`);
    if (freshZ) {
      ok(!fires(freshZ), `W17 (${tag}): ซ่อมที่ราคาปัจจุบันแล้ว → เงียบ (${msgOf(freshZ)})`);
      ok(freshZ !== zeroDiv, `W17 (${tag}): (guard) ตัวซ่อมเขียนหมวด 6 ใหม่จริง`);
      ok(fires(DV.patchDerived(zeroDiv, PX * 0.8, { scnBasis: basisZ }).html), `W17 (${tag}): ค้างจากจุดเข้าต่ำกว่า 20% → ยังต้องจับ`);
    }
  }
}

// ── W18: สมอตายวนกลับ — ตัวคูณเป้าหมายลอกมาจากตัวคูณปัจจุบัน (9 ก.ย. 69) ──
// ★ ฉีดการ์ดสังเคราะห์ล้วน ๆ ห้ามยืนบน "ใบไหนในคลังค้างอยู่" (กฎ fixture ข้อ 1+2) — วันที่ ODFL/DTM
//   ถูก re-analyze เทสที่ assert `fires(reports/DTM.html)` จะพังทั้งที่ checker ไม่ได้ผิดอะไร
// ★ เกณฑ์เป็น "ตัวคูณ vs ตัวคูณ" ทั้งคู่อยู่ใน mdesc ⇒ ไม่ขึ้นกับราคา ⇒ mutation ไม่ต้อง derive จากฐาน
{
  rejectBase('W18', 'ฐาน BBL: ไม่มีขาที่ตัวคูณเป้าลอกมาจากตัวคูณปัจจุบัน');
  const leg = (desc) => addCard('9. P/E Valuation (ทดสอบ)', desc, '100.00');

  // ยิง — ตัวคูณเป้าถูกนิยามจากตัวคูณปัจจุบัน (เคสจริง ODFL / EBAY / DTM)
  expect('W18', 'warn', leg('EPS (TTM) $4.57 × P/E เป้าหมาย ~28x — ใกล้เคียง P/E ปัจจุบัน ~28.8x สะท้อนคุณภาพกระแสเงินสด'),
    'W18: "เป้าหมาย 28x — ใกล้เคียง P/E ปัจจุบัน 28.8x" (ห่าง 2.8%) → ต้องจับ (เคส ODFL)');
  expect('W18', 'warn', leg('EBITDA TTM ~$1,175M (ย้อนคำนวณจาก EV/EBITDA ปัจจุบัน 18.1x) × EV/EBITDA เป้าหมาย ~17x'),
    'W18: ตัวตั้งเองก็ย้อนคำนวณจากตัวคูณปัจจุบัน (18.1x → เป้า 17x) → ต้องจับ (เคส AKAM)');
  expect('W18', 'warn', leg('รายได้ FY2026E $4,900M × EV/Sales เป้าหมาย ~6.0x (ใกล้เคียง P/S ปัจจุบัน 6.3x)'),
    'W18: ตระกูล EV/Sales ก็เข้าเกณฑ์เดียวกัน → ต้องจับ (เคส ALNY)');
  expect('W18', 'warn', leg('EPS adj. $7.09 × 19.5x เป้าหมาย — ใกล้เคียง forward P/E ปัจจุบัน ~19x'),
    'W18: ตัวคูณเขียนนำหน้าคำว่า "เป้าหมาย" (× 19.5x เป้าหมาย) → ต้องอ่านถูกตัว → จับได้ (เคส DD)');

  // เงียบ — ตัวคูณเป้ามีสมอที่วัดจริง หรือห่างจากค่าปัจจุบันจริง
  reject('W18', leg('EPS (TTM) $17.42 × P/E เป้าหมาย ~19x — ต่ำกว่า P/E ปัจจุบัน 47.6x ค่อนข้างมาก สะท้อนมุมมองระมัดระวัง'),
    'W18: เป้า 19x ห่างปัจจุบัน 47.6x ถึง -60% = ตั้งใจ de-rate ไม่ใช่สมอตาย → ต้องเงียบ (เคส CW)');
  reject('W18', leg('EPS forward $45 × P/E เป้าหมาย ~28x — 37x ปัจจุบันแพงเกินไป; ใช้ 28x สอดคล้องกับ 5-yr median ของ GWW'),
    'W18: อ้างมัธยฐาน 5 ปีที่วัดจริง → มีสมอ → ต้องเงียบ แม้จะพูดถึงค่าปัจจุบัน (เคส GWW)');
  reject('W18', leg('Core FFO 2026E $3.13 × P/FFO เป้าหมาย 20.5x — อ้างอิง peer industrial REIT (PLD 21.9x · EGP 21.1x) เทียบปัจจุบัน 19.6x'),
    'W18: สมอเป็น peer ที่วัดจริง → ต้องเงียบ (เคส FR)');
  reject('W18', leg('EPS ฿0.59 (normalized เฉลี่ย 5 ปี) × P/E เป้าหมาย ~13x — ต่ำกว่า P/E TTM ปัจจุบัน 19.6x'),
    'W18: EPS normalized ย้อนหลัง + เป้าห่างปัจจุบัน 34% → ต้องเงียบ (เคส PTG)');
  reject('W18', leg('อิงมูลค่าทดแทนสินทรัพย์และส่วนลด holding company ที่เหมาะสม'),
    'W18: ไม่มีตัวคูณให้อ่านเลย → parse ไม่ได้ → ต้องเงียบ ไม่เดา');
  reject('W18', leg('EPS (TTM) $4.57 × P/E เป้าหมาย ~28x — สะท้อนคุณภาพกระแสเงินสดแบบ take-or-pay'),
    'W18: มีเป้าแต่ไม่ประกาศตัวคูณปัจจุบัน → เทียบไม่ได้ → ต้องเงียบ (ครึ่งเดียวไม่ฟ้อง)');
}

// ── W25: สมอตายวนกลับ **ฝั่ง forward** — ตัวคูณเป้าลอกมาจากตัวคูณ forward/TTM (21 ก.ย. 69) ──
// เคสต้นเรื่อง: GNRC ก่อนแก้ 20 ก.ย. 69 (commit 8b65787d) — "EPS fwd $9.90 (implied จาก forward
// multiple ~21.8 เท่า) × P/E 21x" ราคา $207.44 ⇒ ขาคืนราคากลับมา แต่ W18 เงียบ (ไม่มีคำว่า
// "เป้าหมาย"/"ปัจจุบัน" ให้จับ และตัวคูณปัจจุบันฐาน GAAP TTM คือ 47.6x คนละโลกกับ 21x)
// ★ ฉีดการ์ดสังเคราะห์ล้วน ๆ (กฎ fixture ข้อ 1+2) · mval = $100.00 เสมอ ⇒ ฐาน × ตัวคูณ ต้อง = 100 เป๊ะ
// ★ ทุกเคสที่ "ยิง W25" ต้องยืนยันด้วยว่า **W18 ยังเงียบ** — ไม่งั้นประชากร/สถิติของ W18 ขยับโดยไม่ตั้งใจ
{
  rejectBase('W25', 'ฐาน BBL: ไม่มีขาที่ตัวคูณเป้าลอกมาจากตัวคูณ forward/TTM');
  const leg = (desc) => addCard('9. P/E Valuation (ทดสอบ forward)', desc, '100.00');
  // ยิง W25 แล้ว W18 ต้องเงียบ (นี่คือจุดบอดที่ W25 มาปิด ไม่ใช่การจับซ้ำ)
  const fires25 = (desc, d) => { expect('W25', 'warn', leg(desc), d); reject('W18', leg(desc), 'W18 ต้องเงียบบนเคสเดียวกัน (จุดบอดของ W18 — ' + d.slice(0, 40) + '…)'); };

  // ── ยิง ──
  fires25('EPS fwd $5.00 (implied จาก StockAnalysis forward multiple ~20.5 เท่า) × P/E 20x (mid-cycle, ลดจากเดิมตามตลาด de-rate)',
    'W25: EPS ถอดจาก forward multiple 20.5x แล้วคูณกลับด้วย 20x (ห่าง −2.4%) → ต้องจับ (เคส GNRC)');
  fires25('Forward EPS (market-implied จาก Forward P/E 19.5x) ≈ $5.00 × P/E เป้าหมาย ~20x (กรอบ utility sector 18–21x)',
    'W25: มีคำว่า sector แต่ EPS ถอดจากราคา ÷ fwd P/E ⇒ คำสมอไถ่ถอนไม่ได้ → ต้องจับ (เคส XEL)');
  fires25('EPS ล่วงหน้า ~$5.00 (FY27 ฉันทามติ) × P/E ~20x (หักลดจาก fwd P/E ปัจจุบันของบริษัท ~21.0x เพราะกำไรอยู่ช่วงพีควัฏจักร)',
    'W25: ตัวคูณเป้านิยามจาก fwd P/E ปัจจุบัน 21.0x (ห่าง −4.8%) โดยไม่มีคำว่า "เป้าหมาย" → ต้องจับ (เคส STX)');
  fires25('EPS เดินหน้า/normalized ~$5.00 × P/E ~20x (อิงกำไรฟื้นตัวเต็มปี แต่ลดจาก P/E TTM ~20.8x หลังราคาปรับฐาน)',
    'W25: ฐาน TTM ก็เป็นตัวคูณที่คิดจากราคาวันนี้เหมือนกัน (ห่าง −3.8%) → ต้องจับ (เคส GFS)');

  // ── เงียบ ──
  reject('W25', leg('EPS fwd $5.00 (implied จาก forward multiple ~17.0 เท่า) × P/E 20x (mid-cycle)'),
    'W25: เป้า 20x ห่าง forward 17.0x ถึง +17.6% = ตั้งใจ re-rate ไม่ใช่ลอกมา → ต้องเงียบ');
  reject('W25', leg('EPS fwd $5.00 × P/E 20x — มัธยฐาน 5 ปีของบริษัทเอง 20.2x เทียบ forward ปัจจุบัน 19.8x'),
    'W25: ตัวคูณมีสมอที่วัดจริง (มัธยฐาน 5 ปี) และ EPS ไม่ได้ถอดจากราคา → ต้องเงียบ');
  reject('W25', leg('EPS adj. $5.00 × P/E 20x — FY2025 ซื้อขายเฉลี่ยที่ 19.6 เท่า'),
    'W25: ตัวคูณของปีงบ (FY2025) = ประวัติที่วัดจริง ไม่ใช่ตัวคูณจากราคาวันนี้ → ต้องเงียบ (เคส ILMN/BALL)');
  reject('W25', leg('EPS adj. $5.00 × P/E ~20x — คุณภาพสูง ROIC ~25–30%; ก่อนปี 2022 forward P/E เคยสูงถึง 19.5x'),
    'W25: ตัวคูณมีคำบอกว่าเป็นของอดีต ("ก่อนปี 2022") → ไม่ใช่ตัวคูณวันนี้ → ต้องเงียบ (เคส MTD)');
  reject('W25', leg('EPS fwd $4.00 × P/E 20x — ใกล้เคียง forward P/E ตลาดปัจจุบัน 19.5x'),
    'W25: ฐาน 4.00 × 20 = 80 ≠ mval 100 ⇒ อ่านสูตรของขานี้ไม่ออก → ต้องเงียบ ไม่เดา (กันจับคู่มั่ว เคส NI/SSNC)');
  reject('W25', leg('EPS fwd $5.00 × P/E 20x (mid-cycle, สะท้อนวัฏจักรปกติ)'),
    'W25: ไม่ประกาศตัวคูณ forward/TTM ไว้เลย → เทียบไม่ได้ → ต้องเงียบ (ครึ่งเดียวไม่ฟ้อง)');
  reject('W25', leg('P/BV เหมาะสม = (ROE 13.5% − g 5.5%)/(r 7.0% − g 5.5%) ≈ 5.0 เท่า × BVPS $20.00 — เทียบ P/BV forward ปัจจุบัน 5.1x'),
    'W25: ตัวคูณมาจากสูตร justified P/BV (ROE,r,g) = มีที่มาจริง ไม่ได้ลอกจากตลาด → ต้องเงียบ (เคส KYCCF)');
  reject('W25', leg('Core FFO 2026E adj. $5.00/share × P/FFO เป้าหมาย 20x — อ้างอิง peer industrial REIT (PLD 21.9x · EGP 21.1x); implied multiple ปัจจุบัน 19.6x'),
    'W25: "implied" พูดถึงตัวคูณ ไม่ใช่ที่มาของ FFO (ไม่มี "จาก") + สมอเป็น peer จริง → ต้องเงียบ (เคส FR)');
}

// ── W19 / W20: ปันผล % = DPS ÷ ราคา · P/BV = ราคา ÷ BVPS (11 ก.ย. 69) ──
// คลาสเดียวกับ E41/E43 — ตัวหาร (DPS/BVPS) เป็นข้อเท็จจริงที่การ์ดพิมพ์เอง ราคาคือตัวที่ cron ขยับทุกวัน
// (เจอตอนเคลียร์คิว FDS/KLAC/LRCX: ปันผล 1.86% จริง 1.76% · P/BV 4.40x จริง 4.63x — W10 เงียบเพราะการ์ดกับ meta ค้างพร้อมกัน)
// ★ ห้ามยืนบนสภาพ BBL บนดิสก์ (กฎ fixture): การ์ดปันผล "฿12/ปี" ลอยตามราคารายวัน · การ์ด P/BV ไม่ประกาศ BVPS
//   ⇒ ตั้ง "ฉบับสด" จากราคาจริงเอง แล้ววัดทุกเคสจากตัวนั้น
// ★ ทุกเคสยืนยันสองฝั่ง: ตัวตรวจฟ้อง ⇔ ตัวซ่อมเอื้อมถึง (ฟ้องแล้วซ่อมหาย + ซ่อมซ้ำไม่เปลี่ยน · เงียบแล้วตัวซ่อมไม่แตะ)
// ★ เคสเงียบตั้งให้ "ถ้ารับตัวหารผิดตัว ค่าจะอยู่ในย่านและฟ้อง" — พิสูจน์กฎคัดตัวหาร ไม่ใช่พิสูจน์ย่าน
{
  const DVY = require('../tools/derived-values.js');
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const addKV = (label, v, d) => (h) => h.replace('<div class="metric">',
    `<div class="metric"><div class="k">${label}</div><div class="v">${v}</div><div class="d">${d}</div></div><div class="metric">`);
  const cur = C.isTHB ? '฿' : '$';
  const r2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
  const dps = (pct) => r2(PX * pct / 100);          // DPS ที่ทำให้ yield = pct พอดีที่ราคาจริง
  const bv = (x) => r2(PX / x);                     // BVPS ที่ทำให้ P/BV = x พอดี
  const Y = 'เงินปันผล', B = 'P/BV', BB = 'P/BV / P/TBV';
  const fresh = mutJson('stock-meta', (d) => { d.dividendYield = 5; })(
    setKVD(B, '~1.50x', `BVPS ${cur}${bv(1.5)}`)(setKVD(Y, '~5.0%', `${cur}${dps(5)}/ปี • Payout ~50%`)(base)));
  const fires = (id, h) => allIds(checkHtml(h, 'BBL.html')).has(id);
  const YC = /^(?:ปันผล|stock-meta\.dividendYield)/, BC = /^P\/BV/;
  const touches = (h, re) => DVY.patchDerived(h, PX).changes.some((c) => re.test(c));
  const cardV = (h, label) => (h.match(new RegExp(`<div class="k">${esc(label)}</div>\\s*<div class="v[^"]*"[^>]*>([\\s\\S]*?)</div>`)) || [])[1];
  const smOf = (h) => RM.readStockMeta(h);
  const cycle = (id, re, h, desc) => {
    ok(h !== fresh && fires(id, h), `${desc} → ต้องเจอ ${id}`);
    const once = DVY.patchDerived(h, PX).html;
    ok(!fires(id, once) && !touches(once, re), `${desc} → ซ่อมแล้ว ${id} หาย + ซ่อมซ้ำไม่เปลี่ยน (idempotent)`);
    CONVERGED.add(id);
    return once;
  };
  const quiet = (id, re, h, desc) => ok(h !== fresh && !fires(id, h) && !touches(h, re), `${desc} → ${id} เงียบ + ตัวซ่อมไม่แตะ`);

  ok(fresh !== base && !fires('W19', fresh) && !fires('W20', fresh) && !touches(fresh, YC) && !touches(fresh, BC),
    'W19/W20: (ฐาน) ฉบับสด ปันผล 5.0% = DPS ÷ ราคา · P/BV 1.50x = ราคา ÷ BVPS → เงียบทั้งคู่ + ตัวซ่อมไม่มีอะไรให้แก้');

  // W19 ฟ้อง + ซ่อมได้
  let h = cycle('W19', YC, setKVD(Y, '~6.0%', `${cur}${dps(5)}/ปี • Payout ~50%`)(fresh), 'W19: การ์ดปันผลค้าง 6.0% ทั้งที่ DPS ÷ ราคา = 5.0% (เคส FDS 1.86→1.76)');
  ok(cardV(h, Y) === '~5.0%', 'W19: ซ่อมแล้วคง "~" + ทศนิยม 1 ตำแหน่งเดิม', cardV(h, Y));
  h = cycle('W19', YC, setKVD(Y, '5.30%', `${cur}${dps(5)}/ปี`)(fresh), 'W19: การ์ดทศนิยม 2 ตำแหน่งค้าง (เคส KLAC 0.49→0.52)');
  ok(cardV(h, Y) === '5.00%', 'W19: ซ่อมแล้วคงทศนิยม 2 ตำแหน่ง ไม่เติม "~" ให้เอง', cardV(h, Y));
  h = cycle('W19', YC, setKVD(Y, `${cur}${dps(5)} (6.0%)`, `${cur}${dps(5)}/ปี`)(fresh), 'W19: .v เขียนจำนวนเงินนำหน้า % (รูปแบบ TAP/O)');
  ok(cardV(h, Y) === `${cur}${dps(5)} (5.0%)`, 'W19: แตะเฉพาะ % ไม่แตะจำนวนเงินใน .v', cardV(h, Y));
  h = cycle('W19', YC, setKVD(Y, '~6.0%', `${cur}${dps(5)}/ปี (${cur}${dps(1.25)}/ไตรมาส)`)(fresh), 'W19: .d มีทั้ง DPS รายปีและรายไตรมาส (เคส AMAT/NXPI)');
  ok(cardV(h, Y) === '~5.0%', 'W19: ใช้ DPS รายปี ไม่ใช่รายไตรมาส', cardV(h, Y));
  h = cycle('W19', YC, setKVD(Y, '~6.0%', `${cur}${dps(5)}/ปี + พิเศษ ${cur}${dps(6)}`)(fresh), 'W19: .d มีปันผลปกติรายปี + ปันผลพิเศษ (เคส CME)');
  ok(cardV(h, Y) === '~5.0%', 'W19: ข้ามปันผลพิเศษ ใช้ปันผลปกติรายปี', cardV(h, Y));
  h = cycle('W19', YC, setKVD(Y, '~5%', `${cur}${dps(6)}/ปี`)(fresh), 'W19: การ์ดจำนวนเต็ม "~5%" แต่ DPS ÷ ราคา = 6% (เกินครึ่งหลักสุดท้าย)');
  ok(cardV(h, Y) === '~6%', 'W19: ซ่อมแล้วคงรูปจำนวนเต็ม', cardV(h, Y));
  // stock-meta ตั้งให้ตรง 5.4 ด้วย — meta เป็นกระจกทศนิยม ≥1 ตำแหน่ง (สูตรเดียวกับ pe) จึง "ละเอียดกว่าการ์ด" โดยตั้งใจ
  quiet('W19', YC, mutJson('stock-meta', (d) => { d.dividendYield = 5.4; })(setKVD(Y, '~5%', `${cur}${dps(5.4)}/ปี`)(fresh)),
    'W19: การ์ด "~5%" ค่าจริง 5.4% อยู่ในครึ่งหลักสุดท้าย (ตัวซ่อมปัดแล้วได้เลขเดิม)');
  // ★ "แผน/เป้า" = ยอดที่ยังไม่มีผล — ห้ามเป็นฐาน แม้ราคาจะวิ่งจนใกล้กว่า (เคส TRGP: เขียนบน Forward $4.25
  //   แต่ราคาขึ้นจนฐานใกล้สุดกลายเป็น "แผนขึ้นเป็น $5.00" ⇒ ตัวซ่อมสลับฐานเงียบ ๆ — จับได้ด้วยประวัติ git 11 ก.ย. 69)
  h = cycle('W19', YC, setKVD(Y, '~5.3%', `${cur}${dps(5)}/ปี · แผนขึ้นเป็น ${cur}${dps(5.6)} ปีหน้า`)(fresh), 'W19: .d มี DPS ปัจจุบัน + ยอดตามแผน (เคส TRGP)');
  ok(cardV(h, Y) === '~5.0%', 'W19: ใช้ DPS ที่มีผลแล้ว ไม่ใช่ยอดตามแผน แม้ยอดแผนจะใกล้ค่าที่โชว์กว่า', cardV(h, Y));
  // ★ ตัวหารที่พิมพ์หยาบเกิน (หลักเดียว) — ความคลาดจากการปัดของตัวมันเองเกินเกณฑ์ตรวจ ⇒ คิดใหม่ = แย่ลง ไม่ใช่สดขึ้น
  //   (เคส INSET "฿0.04": โชว์ 1.04% ที่คิดจาก ~฿0.044 → ถ้าคิดใหม่จาก ฿0.04 จะได้ 0.88% ทั้งที่จริง ~0.97%)
  {
    const raw = PX * 0.05, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const one = (Math.min(9, Math.max(1, Math.round(raw / mag))) * mag).toFixed(Math.max(0, -Math.floor(Math.log10(mag))));
    quiet('W19', YC, setKVD(Y, `~${(parseFloat(one) / PX * 110).toFixed(1)}%`, `${cur}${one}/ปี`)(fresh),
      `W19: DPS พิมพ์หลักเดียว (${cur}${one} ปัดได้ถึง ±${(50 / parseFloat(one) * Math.pow(10, -(one.split('.')[1] || '').length)).toFixed(0)}%) → ตัดสินไม่ได้`);
  }
  h = cycle('W19', YC, mutJson('stock-meta', (d) => { d.dividendYield = 6; })(fresh), 'W19: stock-meta.dividendYield ค้าง ขณะการ์ดสด');
  ok(smOf(h).dividendYield === 5, 'W19: ซ่อม stock-meta.dividendYield เป็นกระจกของ DPS ÷ ราคา', String(smOf(h).dividendYield));

  // W19 เงียบ + ตัวซ่อมไม่แตะ
  quiet('W19', YC, setKVD(Y, '~1.4%', `${cur}${dps(1.25)}/ไตรมาส`)(fresh), 'W19: .d มีแต่ DPS รายไตรมาส (เคส AIG/RL)');
  quiet('W19', YC, setKVD(Y, '~1.4%', `ปันผลปกติรายไตรมาส ${cur}${dps(1.25)}/หุ้น`)(fresh), 'W19: "รายไตรมาส" นำหน้าจำนวนเงิน (เคส DPZ)');
  quiet('W19', YC, setKVD(Y, '~3.3%', `${cur}${dps(2)} + ${cur}${dps(3)} รอบ 12 ด.`)(fresh), 'W19: .d เป็นผลบวกหลายงวดไม่มียอดรวม (เคส TIDLOR)');
  quiet('W19', YC, setKVD(Y, '~6.0%', `${cur}${dps(5)} ล้าน/ปี`)(fresh), 'W19: จำนวนเงินมีหน่วยใหญ่ = ยอดรวมทั้งบริษัท (เคส TAP $358M)');
  quiet('W19', YC, setKVD(Y, '~6.0%', `€${dps(5)}/หุ้น`)(fresh), 'W19: สกุลเงินต่างจากราคา (เคส SAP €)');
  quiet('W19', YC, setKVD(Y, '~15.0%', `${cur}${dps(5)}/ปี`)(fresh), 'W19: ราคาที่ implied หลุดย่าน = คนละฐาน ไม่ใช่ค้างจากราคา');
  quiet('W19', YC, setKVD(Y, '~6.0%', 'Payout ~50% • จ่ายปีละ 2 ครั้ง')(fresh), 'W19: .d ไม่ประกาศ DPS');
  quiet('W19', YC, setKVD(Y, '5.9<small>%</small>', `${cur}${dps(5)}/ปี`)(fresh), 'W19: แท็กคั่นตัวเลขกับ % → ตัวซ่อมเขียนไม่ได้ ตัวตรวจต้องไม่เห็นด้วย');
  quiet('W19', YC, addKV('FCF Yield', '~6.0%', `FCF ${cur}${dps(5)}/หุ้น`)(fresh), 'W19: ป้าย FCF Yield ไม่ใช่ปันผล (เคส JCI)');
  quiet('W19', YC, addKV('เงินปันผลเฉลี่ย 5 ปี', '~6.0%', `${cur}${dps(5)}/ปี`)(fresh), 'W19: ป้ายเชิงประวัติ');

  // W20 ฟ้อง + ซ่อมได้
  h = cycle('W20', BC, setKVD(B, '~1.20x', `BVPS ${cur}${bv(1.5)}`)(fresh), 'W20: P/BV ค้าง 1.20x ทั้งที่ ราคา ÷ BVPS = 1.50x (เคส FDS 4.40→4.63)');
  ok(cardV(h, B) === '~1.50x', 'W20: ซ่อมแล้วคง "~" + ทศนิยมเดิม', cardV(h, B));
  h = cycle('W20', BC, setKVD(B, '~1.20x', `ราคา ${cur}${r2(PX)} ÷ BVPS ${cur}${bv(1.5)}`)(fresh), 'W20: .d เขียน "ราคา ÷ BVPS" (เคส BMO/PLUS)');
  ok(cardV(h, B) === '~1.50x', 'W20: ใช้ BVPS ไม่ใช่ราคาในบรรทัด', cardV(h, B));
  h = cycle('W20', BC, addKV(BB, '1.20x / 1.80x', `BVPS ${cur}${bv(1.5)} · TBVPS ${cur}${bv(2.25)}`)(fresh), 'W20: การ์ดสองตัวคูณ P/BV / P/TBV (เคสธนาคาร BNY/CFG/TFC)');
  ok(cardV(h, BB) === '1.50x / 2.25x', 'W20: แต่ละตัวคูณจับคู่ฐานของตัวเอง', cardV(h, BB));

  // W20 เงียบ + ตัวซ่อมไม่แตะ
  quiet('W20', BC, setKVD(B, '~2.00x', `P/TBV 2.25x (TBVPS ${cur}${bv(2.25)})`)(fresh), 'W20: การ์ด P/BV ธรรมดาแต่ .d มีแค่ TBVPS (เคส MTB)');
  quiet('W20', BC, setKVD(B, '~1.20x', `ส่วนของผู้ถือหุ้น ~${cur}${bv(1.5)} ล้าน`)(fresh), 'W20: .d เป็นส่วนทุนรวม (หน่วยใหญ่) ไม่ใช่ต่อหุ้น (เคส CPW/CACI)');
  quiet('W20', BC, setKVD(B, '~1.20x', `BVPS −${cur}${bv(1.5)}`)(fresh), 'W20: BVPS ติดลบ');
  quiet('W20', BC, setKVD(B, '~0.50x', `BVPS ${cur}${bv(1.5)}`)(fresh), 'W20: ราคาที่ implied หลุดย่าน = คนละฐาน');
  quiet('W20', BC, setKVD(B, '~1.20x', 'ต่ำกว่ามูลค่าทางบัญชีมาก')(fresh), 'W20: .d ไม่ประกาศ BVPS (สภาพ BBL จริง)');
  quiet('W20', BC, addKV('P/BV มัธยฐาน 5 ปี', '~1.20x', `BVPS ${cur}${bv(1.5)}`)(fresh), 'W20: ป้ายเชิงประวัติ');
  quiet('W20', BC, addKV(BB, '1.20x / 1.80x', `BVPS ${cur}${bv(1.5)}`)(fresh), 'W20: สองตัวคูณแต่มีฐานเดียว → จับคู่ไม่ได้ ต้องไม่เดา');
}

// ── runner: ไฟล์ที่ expandReport ระเบิดต้องนับเป็น error ของไฟล์นั้น ไม่ล้มทั้งรอบ (code-audit §6.A ข้อ 2) ──
{
  const { checkFile } = require('./check-reports');
  const os = require('os');
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cr-')), 'BROKEN.html');
  fs.writeFileSync(tmp, '<!DOCTYPE html><html lang="th"><head><!--TEMPLATE:STYLE--></head><body></body></html>');
  let r = null, threw = false;
  try { r = checkFile(tmp); } catch (_) { threw = true; }
  ok(!threw && r && r.errors.length === 1 && r.errors[0].id === 'EXPAND', 'checkFile: expandReport throw → error EXPAND ของไฟล์นั้น ไม่ throw ออกมา' + (r ? ` (ได้ ${r.errors.map((e) => e.id).join(',')})` : ' (throw)'));
  // ★ 23 ก.ย. 69: FX.PATH.BBL ตอนนี้ชี้ไฟล์ v1 (ถูกปฏิเสธแล้วโดยตั้งใจ) — คัดลอก BBL_V2 ไปเป็นไฟล์ชื่อ
  //   BBL.html ก่อน เพื่อให้ checkFile derive symbol ตรงกับ stock-meta.symbol (เลี่ยง E04/E29/E40 ปลอมจากชื่อไฟล์
  //   "BBL-v2.html" ที่ไม่ตรงชื่อหุ้นในเนื้อไฟล์ — ไม่เกี่ยวกับสิ่งที่เคสนี้ตั้งใจพิสูจน์)
  const tmpGood = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cr-good-')), 'BBL.html');
  fs.writeFileSync(tmpGood, FX.BBL_V2());
  ok(checkFile(tmpGood).errors.length === 0, 'checkFile: fixture ดีผ่าน (เส้นทางปกติ = checkHtml)', checkFile(tmpGood).errors.map((e) => e.id).join(','));
}

// ── fixture-lint: เทสใน verify ห้ามอ่าน reports/*.html เป็น fixture (บทเรียน 22–24 ส.ค. · 2 ก.ย. 69) ──
require('./fixture-lint.js')(ok);

// ── parser-lint: regex stock-meta/report-data/.px มีเจ้าของเดียว = tools/report-meta.js (ระยะ 1 WS1 ข้อ 3) ──
require('./parser-lint.js')(ok);

// ── field manifest (ระยะ 1 WS1): ทุกช่องตัวเลข · ห่อ extractor เดิม · บน BBL fixture ต้องพบช่อง cron ครบ ──
// ★ จำนวนช่อง = **71** (70 แถวของ code-audit §1.1 + f69 stock-meta.fairValue ระยะ 2 ส่วน D) ไม่ใช่ 68: §1.1 เดินเลขแถว #1–#68 แล้วแทรก #25b/#63b
//   (นับแถวในตารางจริง 12 ก.ย. 69 = 70) ⇒ "68 ช่อง" ในสเปคคือเลขแถวสูงสุด ห้ามตัดช่องทิ้งให้ครบ 68
{
  // ★ 23 ก.ย. 69 (v1 codepath gap-close): f45/f46/f47/f49 (gauge.fair/chart.fairLine — "สำเนาใน HTML")
  //   เป็นช่อง v2:null โดยตั้งใจ (v2 ไม่มีสำเนา อ่านจาก JSON ตรง ๆ) — บล็อกนี้ทดสอบว่า manifest อ่าน
  //   "สำเนาใน HTML" ของ v1 ได้ครบ ต้องยืนบน v1Base ไม่ใช่ base (v2) ถึงจะมีช่องเหล่านี้ให้ตรวจ
  const base = v1Base, C = buildCtx(base, 'BBL.html');
  const MF = require('../tools/field-manifest.js');
  ok(MF.FIELDS.length === 71 && new Set(MF.FIELDS.map((f) => f.id)).size === 71, `manifest: 71 ช่อง id ไม่ซ้ำ (ได้ ${MF.FIELDS.length})`);
  ok(MF.FIELDS.every((f) => typeof f.extract === 'function' && ['cron', 'gate', 'pair', 'presence', 'tool', 'deferred'].includes(f.binding)), 'manifest: ทุกช่องมี extract + binding ที่รู้จัก');
  ok(MF.FIELDS.filter((f) => f.pair).every((f) => MF.FIELDS.some((g) => g.id === f.pair.with)), 'manifest: pair.with ชี้ไป id ที่มีจริง');
  // NEITHER 18 แถว (code-audit §1.1) ต้องมีทุกแถวใน manifest และต้องได้ binding ที่ผูกกับของจริง (เกณฑ์จบ "NEITHER 18 → 0")
  const NEITHER = ['f13', 'f23', 'f24', 'f25', 'f25b', 'f32', 'f33', 'f41', 'f46', 'f47', 'f48', 'f49', 'f54', 'f55', 'f58', 'f60', 'f61', 'f63b'];
  ok(NEITHER.every((id) => MF.FIELDS.some((f) => f.id === id && ['pair', 'presence'].includes(f.binding))), 'manifest: NEITHER 18 แถวมีครบ + ได้ binding pair/presence');
  { const f08 = MF.FIELDS.find((f) => f.id === 'f08').extract, ctx = (chg, theme) => ({ chg, rd: { ok: true, data: { theme } } });
    ok(f08('', ctx('≈ ทรงตัว รอบปี', {})).found && !f08('', ctx('▲ +12% รอบปี', {})).found && !f08('', ctx('▼ −12% รอบปี', {})).found, 'manifest: ปีที่ราคาทรงตัวไม่มีสีขึ้น/ลง = ครบ ไม่ใช่โครงพัง'); }
  const r = MF.extractAll(base, C);
  for (const id of ['f01', 'f02', 'f03', 'f04', 'f09', 'f10', 'f13', 'f14', 'f15', 'f16', 'f17', 'f19', 'f43', 'f44', 'f45', 'f46', 'f47', 'f49', 'f50', 'f51', 'f52', 'f54', 'f62', 'f66', 'f67'])
    ok(r.found.has(id), `manifest: BBL fixture พบ ${id} (${MF.FIELDS.find((f) => f.id === id).name}) = ${JSON.stringify(r.values[id])}`);
  ok(r.values.f01 === C.px && r.values.f44 === C.constFV, 'manifest: f01 = ctx.px · f44 = const FV');
  // f50 (ป้าย gauge mCur) ไม่เท่าราคาเป๊ะ — cron เขียนด้วย fmtLike จึงคงทศนิยมเดิมของป้าย
  // (BBL: ป้าย ฿194 ขณะที่ .px = 193.5) ⇒ ความสัมพันธ์จริงคือ pair how:'money' (ใกล้เคียง) ไม่ใช่เท่ากัน — Task 9 จะตั้ง checkPairs ตามนี้
  ok(r.values.f50 != null && Math.abs(r.values.f50 - C.px) <= 1, `manifest: f50 (ป้าย mCur ${r.values.f50}) ใกล้ราคา ${C.px} (ปัดตามทศนิยมเดิม)`);
  ok(r.values.f47 === C.constFV && r.values.f49 === C.constFV && r.values.f46 === C.constFV, 'manifest: legend/mFair/fairLine = FV บน fixture สะอาด');
  // extractor ต้องคืน found:false ไม่ throw เมื่อไม่มีช่อง
  const gone = base.replace(/id="mFair"><div class="lab"[^>]*>เหมาะสม/, 'id="mFair"><div class="lab">xx');
  const r2 = MF.extractAll(gone, C);
  ok(!r2.found.has('f49') && r2.values.f49 == null, 'manifest: ลบป้าย mFair → f49 found:false (ไม่ throw)');
  // ไฟล์ที่ไม่มีอะไรเลย: ทุก extractor ต้องไม่ throw (census ต้องได้ error 0 ทุกช่อง)
  const bareCtx = buildCtx('<!DOCTYPE html><html><body></body></html>', 'NONE.html');
  let threw = null;
  for (const f of MF.FIELDS) { try { f.extract('<!DOCTYPE html><html><body></body></html>', bareCtx); } catch (e) { threw = `${f.id}: ${e.message}`; break; } }
  ok(threw === null, 'manifest: ไฟล์เปล่า — ไม่มี extractor ไหน throw' + (threw ? ` (${threw})` : ''));
  const cov = MF.coverage(base, C);
  ok(cov.n === 71 && cov.found === r.found.size, `manifest: coverage() สอดคล้องกับ extractAll() (พบ ${cov.found}/${cov.n})`);
}

// ── W21/W22/W23 + coverage (ระยะ 1 WS1 ข้อ 2): gate ต้องรู้ว่าตัวเองอ่านอะไรไม่ได้ ──
// W21 = ช่อง required (census ≥99%) อ่านไม่ได้ · W22 = คู่ **consistency** ไม่ตรง (ยิงบนใบสุขภาพดี = บั๊กจริง)
// W23 = คู่ **ค้างตามเวลา** (`pair.stale`) — แยกออกมาเพราะ f41 (กรอบ 52 สัปดาห์) ค้างเป็นร้อยใบตามปกติ ถ้าปนกันจะกลบ W22 จนไร้ความหมาย
{
  const MF = require('../tools/field-manifest.js');
  const PDt = require('../tools/price-date.js');
  const cur = C.isTHB ? '฿' : '$';

  // ★ 23 ก.ย. 69 (v1 codepath gap-close): coverage.found ของ v2 ต่ำกว่า v1 โดยโครงสร้าง (f45/f46/f47/f49
  //   เป็น v2:null — omitted ไม่ใช่ missing) ⇒ ยืนบน v1Base เพื่อรักษาความหมายเดิมของเคสนี้ (ทดสอบว่า
  //   coverage() นับเลขครบ ไม่มีช่องตกสำรวจ — ไม่ใช่เคสเฉพาะ v1/v2)
  const r0 = checkHtml(v1Base, 'BBL.html');
  ok(r0.coverage && r0.coverage.n === MF.FIELDS.length && r0.coverage.found >= 50 && r0.coverage.missingRequired.length === 0,
    `coverage: checkHtml คืน coverage — BBL fixture พบ ${r0.coverage && r0.coverage.found}/${MF.FIELDS.length} · required ครบ (หาย: ${r0.coverage ? JSON.stringify(r0.coverage.missingRequired) : '—'})`);
  ok(r0.coverage && r0.coverage.found + r0.coverage.missingRequired.length + r0.coverage.skippedOptional.length === MF.FIELDS.length,
    'coverage: พบ + required ที่หาย + optional ที่ข้าม = จำนวนช่องทั้งหมด (ไม่มีช่องตกสำรวจ)');

  rejectBase('W21', 'ฐาน BBL: ช่อง required ครบ → W21 เงียบ');
  rejectBase('W22', 'ฐาน BBL: ทุกคู่ consistency ตรงกัน → W22 เงียบ');
  rejectBase('W23', 'ฐาน BBL: ไม่มีคู่ค้าง → W23 เงียบ (fixture ไม่มี "กรอบ 52 สัปดาห์ (…)" — f41 optional ไม่พบ = เงียบ ไม่ใช่ผ่าน)');

  // W21 — ลบตัวเลขออกจากป้าย gauge mCur (f50 = required true · census 100%)
  const killMCur = (h) => h.replace(new RegExp('(id="mCur"><div class="lab">ปัจจุบัน\\s*(?:C\\$|[฿$])?\\s*)[\\d.,]+'), '$1');
  expect('W21', 'warn', killMCur, 'ลบตัวเลขป้าย mCur (f50 required) → W21');

  // W22 — คู่ consistency 4 แบบ (money ×2 · date ×1 · money ผ่าน JSON ×1)
  expect('W22', 'warn', (h) => h.replace(new RegExp('(id="mFair"><div class="lab"[^>]*>เหมาะสม\\s*(?:C\\$|[฿$])?\\s*)([\\d.,]+)'),
    (m, a, v) => a + numStr(parseFloat(v.replace(/,/g, '')) * 1.5)), 'ป้าย gauge mFair ≠ FV → W22');
  expect('W22', 'warn', mutJson('report-data', (d) => { d.chart.fairLine = 1; }), 'chart.fairLine ≠ FV → W22');
  expect('W22', 'warn', (h) => h.replace(new RegExp('(id="mCur"><div class="lab">ปัจจุบัน\\s*(?:C\\$|[฿$])?\\s*)([\\d.,]+)'),
    (m, a, v) => a + numStr(parseFloat(v.replace(/,/g, '')) * 2)), 'ป้าย gauge mCur ≠ .px (UNVERIFIED WRITE #50) → W22');
  // วันที่ใน disclaimer ≠ วันที่ราคา — เลื่อนวันจาก "วันที่ที่ fixture เขียนไว้จริง" ไม่ใช่ literal
  const shiftDiscDate = (h) => {
    const m = h.match(/<div class="disc">[\s\S]*?<\/div>/i);
    if (!m) return h;
    const hit = PDt.findDiscPriceDate(m[0]);   // ตัวเดียวกับ f12/cron (เจ้าของเดียวของวันที่ราคาใน .disc)
    if (!hit) return h;
    const moved = m[0].slice(0, hit.index) + hit.text.replace(/^\d{1,2}/, String(hit.day === 1 ? 2 : 1)) + m[0].slice(hit.index + hit.length);
    return h.replace(m[0], moved);
  };
  expect('W22', 'warn', shiftDiscDate, 'วันที่ disclaimer ≠ วันที่ราคา (UNVERIFIED WRITE #12) → W22');

  // ── C1 (code-audit Task 10): disclaimer เดือนล้วน (hasDay:false) ต้องเทียบ PAIR_HOW.date แค่ระดับเดือน ──
  // เดือนล้วนปักวันที่ 01 เสมอใน mk() (price-date.js) ⇒ เทียบ ISO เต็มจะชนกับวันจริงของ f10 ทุกวันยกเว้นวันที่ 1
  // ของเดือน (เคสจริง 9 ใบ disclaimer เดือนล้วน เช่น "ราคา ณ ก.ค. 2569" — วัด 12 ก.ย. 69, manifest-census.md)
  const monthOnlyDisc = (monIdx) => (h) => {
    const m = h.match(/<div class="disc">[\s\S]*?<\/div>/i);
    if (!m) return h;
    const hit = PDt.findDiscPriceDate(m[0]);
    if (!hit) return h;
    const text = PDt.renderThaiDate(hit.day, monIdx, hit.yearCE, hit.isBE, false);   // hasDay:false → "เดือน ปี" ไม่มีวัน
    const moved = m[0].slice(0, hit.index) + text + m[0].slice(hit.index + hit.length);
    return h.replace(m[0], moved);
  };
  const baseDiscHit = PDt.findDiscPriceDate(base.match(/<div class="disc">[\s\S]*?<\/div>/i)[0]);
  reject('W22', monthOnlyDisc(baseDiscHit.monIdx), 'disclaimer เดือนล้วนตรงเดือน/ปีเดียวกับวันที่ราคา (hasDay:false) → W22 ต้องเงียบ (เทียบแค่ระดับเดือน)');
  expect('W22', 'warn', monthOnlyDisc((baseDiscHit.monIdx + 1) % 12), 'disclaimer เดือนล้วนคนละเดือนกับวันที่ราคา (hasDay:false) → ยังต้องเจอ W22');

  // f48 การ์ด "โซนเริ่มทยอยสะสม < $FV" = **เพดาน** ไม่ใช่ค่าเดียวกับ FV (how:'below')
  // คลังจริง 103 ใบตั้งจุดเริ่มสะสมต่ำกว่า FV ตามส่วนเผื่อ MOS 5–20% โดยตั้งใจ ⇒ ต้องไม่ฟ้อง
  const setZone = (v) => (h) => h.replace(
    /(<div class="k">โซนเริ่มทยอยสะสม<\/div>\s*<div class="v[^"]*"[^>]*>)([\s\S]*?)(<\/div>)/,
    (m, a, old, z) => a + old.replace(/[0-9][0-9,.]*/, numStr(v)) + z);
  reject('W22', setZone(FV * 0.9), 'การ์ดโซนสะสม = 0.9×FV (ธรรมเนียมเผื่อ MOS 10%) → W22 ต้องเงียบ');
  expect('W22', 'warn', setZone(FV * 0.5), 'การ์ดโซนสะสม = 0.5×FV (ต่ำกว่าจุดซื้อ MOS 30%) → W22');
  expect('W22', 'warn', setZone(FV * 1.2), 'การ์ดโซนสะสม = 1.2×FV (ชวนสะสมเหนือมูลค่าเหมาะสม) → W22');

  // W23 = คู่ค้างตามเวลา (stale:true) — ต้องไม่ปนใน W22
  const addRange = (lo, hi) => (h) => h.replace('<div class="disc">', `<p>กรอบ 52 สัปดาห์ (${cur}${lo}–${cur}${hi})</p><div class="disc">`);
  const outOfBand = addRange((PX * 0.1).toFixed(2), (PX * 0.2).toFixed(2));
  expect('W23', 'warn', outOfBand, 'ราคา .px หลุดกรอบ 52 สัปดาห์ที่พิมพ์ → W23 (f41 stale)');
  reject('W22', outOfBand, 'กรอบค้างต้องไม่ยิง W22 (แยกชั้น staleness ออกจาก consistency)');
  reject('W23', addRange((PX * 0.5).toFixed(2), (PX * 1.5).toFixed(2)), 'ราคาอยู่ในกรอบ → W23 เงียบ');

  // f55 "P/E เฉลี่ย ~N ปี" — ตัวหารคือปีที่อ่านได้จาก label กราฟ (ปี 4 หลักเท่านั้น)
  // ★ ฐาน BBL (และทั้งคลัง 908 ใบ) ใช้ label "เดือนไทย+ปี 2 หลัก" ⇒ อ่านปีไม่ได้ = เงียบ ⇒ เคสนี้ต้อง**เปลี่ยน label เป็นปี**เองก่อน
  //   ไม่งั้นจะเป็นเคสที่ "ผ่าน" เพราะ check ไม่ได้ทำงาน (ดู census §ผลหลังเปิด — ขานี้ latent ทั้งคลังโดยตั้งใจ)
  const yearLabels = mutJson('report-data', (d) => { d.chart.data.forEach((p, i) => { p[0] = String(2025 + (i < d.chart.data.length / 2 ? 0 : 1)); }); });
  const gable = (h) => addCardKV('P/E เฉลี่ย ~9 ปี', '20x', 'ช่วง 15–25x')(yearLabels(h));
  expect('W23', 'warn', gable, 'ป้าย "P/E เฉลี่ย ~9 ปี" บนกราฟที่มีข้อมูล 2 ปี → W23 (เคส GABLE · f55 stale)');
  reject('W22', gable, 'ป้ายปีเกินกราฟต้องไม่ยิง W22');
  expect('W23', 'warn', yearLabels, 'เปลี่ยนแค่ label กราฟเป็นปี 4 หลัก (ป้าย "P/E เฉลี่ย ~N ปี" เดิมของ fixture ยังอยู่) → W23 (พิสูจน์ว่าตัวหาร = ปีในกราฟจริง)');

  // ★ W21 ต้องดังเมื่อ manifest **ระเบิด** ไม่ใช่แค่ "ช่องหาย" — buildCtx เรียก extractAll/checkPairs อยู่นอก
  //   try ของ checkHtml ⇒ exception เดียว = `node test/check-reports.js` ตาย = verify/cron ล้มทั้งวัน
  //   (คลาสเดียวกับ expandReport ที่ code-audit §6.A ปิดไปแล้ว) · ที่นี่จำลองทั้งสองทาง แล้วคืนของเดิมเสมอ
  {
    const hadMoney = MF.PAIR_HOW.money;
    MF.PAIR_HOW.money = () => { throw new Error('ระเบิดจำลอง-pair'); };
    let rPair;
    try { rPair = checkHtml(base, 'BBL.html'); } finally { MF.PAIR_HOW.money = hadMoney; }
    const w21p = [...rPair.errors, ...rPair.warnings].find((x) => x.id === 'W21');
    ok(!!w21p && /ตรวจไม่สำเร็จ/.test(w21p.msg) && /ระเบิดจำลอง-pair/.test(w21p.msg),
      'W21: checkPairs ระเบิด → ได้ W21 "ตรวจไม่สำเร็จ" (ไม่ใช่ทั้งรอบตาย)', w21p && w21p.msg);
    ok(MF.PAIR_HOW.money === hadMoney && checkHtml(base, 'BBL.html').warnings.every((w) => w.id !== 'W21'),
      'W21: คืน PAIR_HOW เดิมแล้ว ฐาน BBL กลับมาเงียบ');

    const boom = { id: 'fZZ', name: 'ช่องระเบิดจำลอง', cadence: 'daily', owner: 'cron', gate: [], healer: null,
      required: false, binding: 'presence', pair: null, extract: () => { throw new Error('ระเบิดจำลอง-extractor'); } };
    MF.FIELDS.push(boom);
    let rEx;
    try { rEx = checkHtml(base, 'BBL.html'); } finally { MF.FIELDS.pop(); }
    const w21e = [...rEx.errors, ...rEx.warnings].find((x) => x.id === 'W21');
    ok(!!w21e && /extractor ระเบิด/.test(w21e.msg) && /fZZ/.test(w21e.msg),
      'W21: extractor ราย field ระเบิด → W21 บอกชื่อช่อง (เดิม extractAll กลืนเป็น found:false เงียบ)', w21e && w21e.msg);
    ok(MF.FIELDS.length === 71 && MF.FIELDS[MF.FIELDS.length - 1].id !== 'fZZ', 'W21: ถอดช่องจำลองออกครบ (manifest กลับเป็น 71 ช่อง)');
  }

  // W21/W22/W23 ต้องเป็น warn และไม่มี healer (ระยะ 1 — จะยกเป็น E เมื่อมีตัวซ่อมในระยะ 2)
  for (const id of ['W21', 'W22', 'W23']) {
    const c = CHECKS.find((x) => x.id === id);
    ok(c && c.level === 'warn' && c.healer == null, `${id} ต้องเป็น warn + ยังไม่มี healer (ระยะ 1)`);
  }
}

// ── E44 (ระยะ 2 ส่วน F · spec B(ข)): ใบใหม่ห้ามพิมพ์ตัวเลขผูกราคาเป็น literal ใน prose + healer proseTokens ──
// ★ ต้องอยู่ **ก่อน** บล็อก E-policy ข้างล่าง — CONVERGED ถูกอ่านที่นั่น
// ★ เคสนี้พิสูจน์ 4 อย่าง: (1) ใบใหม่ที่มี literal → ยิง (2) healer จริง (RV.proseTokens ที่ cron/heal เรียก) ทำให้เงียบ
//   + idempotent + **ข้อความที่ render ไม่เปลี่ยนแม้แต่ไบต์เดียว** (3) ใบเก่า (footer < SINCE) เงียบทั้งที่เนื้อหาเหมือนกันเป๊ะ
//   (4) ต้องอ่าน ctx.source ไม่ใช่หน้าที่ render แล้ว — ไม่งั้นใบที่เขียนถูก (ใช้ token ครบ) จะตกทุกใบ
{
  const RVp = require('../tools/report-values.js');
  const UPp = require('../tools/update-prices.js');
  const { footerDate } = require('../tools/queue/footer-date.js');
  const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const rawV2 = FX.BBL_V2();
  const rdV2 = RM.readReportData(rawV2).data, smV2 = RM.readStockMeta(rawV2);
  const dV2 = RVp.derive(rdV2, smV2);
  // วันที่ footer = ข้อมูลของไฟล์ (ค.ศ. ตามที่ fixture ใช้) — คำนวณจาก PROSE_TOKEN_SINCE เพื่อไม่ให้เทสเน่าเมื่อเลื่อนวัน
  const setFooter = (h, iso) => {
    const p = RVp.parseIso(iso);
    return h.replace(/(ข้อมูล\s*ณ\s*)\d{1,2}\s*[ก-๙.]+\s*\d{4}/, (m, a) => `${a}${p.day} ${TH_MON[p.monIdx]} ${p.yearCE}`);
  };
  // "ใบที่คนเขียนตัวเลขเป็น literal" — ปรับ literal ที่มีอยู่แล้วใน fixture ให้ตรงรูปที่ token render (ไม่งั้น healer
  // แตะไม่ได้ตามกติกา "ต้องเท่ากันทุก byte" แล้วเคส convergence จะพิสูจน์อะไรไม่ได้)
  const literalise = (h) => {
    let out = h;
    for (const x of [...RVp.proseBoundHits(h, dV2)].reverse()) out = out.slice(0, x.at) + RVp.TOKENS[x.token](dV2) + out.slice(x.at + x.len);
    return out;
  };
  const fires44 = (h) => allIds(checkHtml(expandReport(h), 'BBL.html', { source: h })).has('E44');

  const oldSrc = literalise(rawV2);                                  // footer เดิม (24 ก.ค. 2026 < SINCE)
  const newSrc = setFooter(oldSrc, RVp.PROSE_TOKEN_SINCE);           // ใบใหม่ (footer = SINCE พอดี)
  const hits = RVp.proseBoundHits(newSrc, dV2);
  ok(newSrc !== oldSrc && footerDate(newSrc).iso === RVp.PROSE_TOKEN_SINCE, 'E44: ตั้ง footer เป็นวัน SINCE ได้จริง', footerDate(newSrc) && footerDate(newSrc).iso);
  ok(hits.length >= 4, `E44: fixture (literalise แล้ว) มี prose ผูกราคา ${hits.length} จุด`, hits.map((h) => h.token + ':' + h.text).join(' '));
  ok(!fires44(rawV2) && !fires44(oldSrc), 'E44: ใบเก่า (footer < SINCE) เงียบ แม้ prose จะเป็น literal ทั้งใบ — ของเก่าเป็นงานระยะ 3');
  ok(fires44(newSrc), 'E44: ใบใหม่ที่ prose เป็น literal → ยิง');

  const healed44 = RVp.proseTokens(newSrc, rdV2, smV2);
  ok(healed44.changes.length === hits.length && healed44.html !== newSrc, `E44: healer แทนครบทุกจุด (${healed44.changes.length}/${hits.length})`, healed44.changes.join(' | '));
  ok(!fires44(healed44.html), 'E44: หลัง proseTokens → เงียบ');
  ok(RVp.proseTokens(healed44.html, rdV2, smV2).html === healed44.html, 'E44: healer idempotent');
  ok(RVp.renderValues(healed44.html, rdV2, smV2) === RVp.renderValues(newSrc, rdV2, smV2),
    'E44: healer ไม่เปลี่ยนข้อความที่คนอ่านเห็นแม้แต่ไบต์เดียว (cron จึงรันได้ทั้งที่ §9 ห้ามแตะ prose)');
  CONVERGED.add('E44');

  // ตัวตรวจต้องอ่าน source ก่อน expand — บนหน้าที่ render แล้ว ใบที่ "เขียนถูกทุกจุด" จะกลายเป็น literal ทั้งใบ
  const renderedOk = RVp.renderValues(healed44.html, rdV2, smV2);
  ok(allIds(checkHtml(renderedOk, 'BBL.html')).has('E44'), 'E44: หน้าที่ render แล้ว + ไม่ส่ง opts.source → ยิง (นี่คือเหตุผลที่ gateCheck/migrate ต้องส่ง source)');
  ok(!allIds(checkHtml(renderedOk, 'BBL.html', { source: healed44.html })).has('E44'), 'E44: ส่ง source (ต้นฉบับที่เป็น token) → เงียบ');

  // W24 (fix round 1 · finding 2): อ่าน footer ไม่ได้ = ตัดสินไม่ได้ ⇒ **ห้ามเงียบ** (CLAUDE.md §8 กฎข้อ 1)
  // ★ #38 (ระยะ 3 Task 8): เดือนล้วน "มิถุนายน 2569" + ช่วงข้ามเดือน "31 ก.ค. – 2 ส.ค. 2026" = **อ่านออกแล้ว**
  //   (12 ใบในคลังหลุดจาก W24 หมด) ⇒ เคสของ W24 ต้องเป็นรูปที่ตัวอ่านไม่รับจริง ๆ (ไม่ใช่ชื่อเดือน)
  //   สองเคสเก่าถูกยกไปเป็น **regression lock** ข้างล่างแทน — ต้องพิสูจน์ว่า E44 ตัดสินได้และ W24 เงียบ
  {
    const ids = (h) => allIds(checkHtml(expandReport(h), 'BBL.html', { source: h }));
    const setRaw = (h, txt) => h.replace(/(ข้อมูล\s*ณ\s*)\d{1,2}\s*[ก-๙.]+\s*\d{4}/, (m, a) => a + txt);
    for (const [txt, why] of [['ไตรมาส 2 ปี 2569', 'ไตรมาส ไม่ใช่ชื่อเดือน'], ['FY2568', 'ปีงบ ไม่มีเดือน']]) {
      const bad = setRaw(newSrc, txt);
      ok(bad !== newSrc && footerDate(bad) === null, `W24: footer "${txt}" (${why}) → footerDate อ่านไม่ได้จริง`);
      const set = ids(bad);
      ok(set.has('W24') && !set.has('E44'), `W24: ${why} → W24 ยิงแทน E44 (ไม่เงียบทั้งคู่)`, [...set].join(','));
    }
    ok(!ids(oldSrc).has('W24') && !ids(newSrc).has('W24'), 'W24: footer อ่านได้ → เงียบ (ทั้งใบเก่า/ใบใหม่)');
    // ★ 23 ก.ย. 69: W24 ยิงเฉพาะไฟล์ v2 (`if (!c.v2 || footerDate(...)) return null`) — ทดสอบว่า v1 จริง ๆ
    //   (ctx.v2=false) ข้ามเงื่อนไขนี้เสมอไม่ว่า footer จะอ่านได้ไหม ⇒ ต้องยืนบน v1Base ไม่ใช่ base (v2)
    const v1Bad = setRaw(v1Base, 'ไตรมาส 2 ปี 2569');
    ok(v1Bad !== v1Base && !allIds(checkHtml(v1Bad, 'BBL.html')).has('W24'), 'W24: ใบ v1 จริง (ctx.v2=false) ไม่แตะ (ไม่มี token ให้ใช้ ⇒ E44 ไม่เกี่ยว)');

    // ── #38 regression lock: รูปที่เคยทำให้ประตูวันที่ fail-open ต้อง "ตัดสินได้" แล้ว ──────────────
    // เดือนล้วน → วันที่ 1 ของเดือน (ระมัดระวัง: เก่ากว่าจริง ไม่ใช่ใหม่กว่า) · ช่วงข้ามเดือน → วันแรก
    // ทั้งสองรูปในเคสนี้เป็นวันก่อน SINCE ⇒ E44 ต้องเงียบ **เพราะตัดสินแล้วว่าเป็นใบเก่า** ไม่ใช่เพราะอ่านไม่ออก
    for (const [txt, iso, why] of [['มิถุนายน 2569', '2026-06-01', 'เดือนล้วน → วันที่ 1'], ['31 ก.ค. – 2 ส.ค. 2026', '2026-07-31', 'ช่วงข้ามเดือน → วันแรก']]) {
      const fixed = setRaw(newSrc, txt);
      const fd = footerDate(fixed);
      ok(fd && fd.iso === iso, `#38: footer "${txt}" (${why}) → อ่านออกเป็น ${iso}`, fd && fd.iso);
      const set = ids(fixed);
      ok(!set.has('W24') && !set.has('E44'), `#38: "${txt}" → W24 เงียบ (อ่านออกแล้ว) และ E44 เงียบเพราะ ${iso} < ${RVp.PROSE_TOKEN_SINCE}`, [...set].join(','));
    }
    // และถ้าวันที่ที่อ่านได้จากรูปใหม่ ≥ SINCE จริง E44 ต้องยิง (ประตูวันที่ทำงาน ไม่ใช่แค่เงียบไปหมด)
    {
      const sinceMon = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'][RVp.parseIso(RVp.PROSE_TOKEN_SINCE).monIdx];
      const nextMon = setRaw(newSrc, `${sinceMon} ${RVp.parseIso(RVp.PROSE_TOKEN_SINCE).yearCE + 1}`);   // เดือนล้วนของปีถัดไป = หลัง SINCE แน่นอน
      ok(!ids(nextMon).has('W24') && ids(nextMon).has('E44'), '#38: เดือนล้วนที่ตกหลัง SINCE → E44 ยิงได้จริง (ประตูวันที่ไม่ fail-open อีก)', [...ids(nextMon)].join(','));
    }
    ok(CHECKS.find((c) => c.id === 'W24').level === 'warn' && CHECKS.find((c) => c.id === 'W24').healer == null,
      'W24: เป็น warn + ไม่มี healer (ยก E44 ให้ยิงแทน = บล็อก push ใบเก่า 11 ใบที่ประตูวันที่ตั้งใจยกเว้น)');
  }

  // ทาง cron/heal (tools/update-prices.js) ต้องมีประตูวันที่เดียวกับ E44 เป๊ะ
  ok(UPp.proseTokensIfNew(newSrc, rdV2, smV2).changes.length === hits.length, 'E44: cron/heal (proseTokensIfNew) แปลงให้บนใบใหม่');
  ok(UPp.proseTokensIfNew(oldSrc, rdV2, smV2).changes.length === 0 && UPp.proseTokensIfNew(oldSrc, rdV2, smV2).html === oldSrc,
    'E44: cron/heal ไม่แตะใบเก่าเลย (ขอบเขตตัวซ่อม = ขอบเขตตัวตรวจ · คลัง 908 ใบวันนี้ไม่ถูกเขียนแม้ไฟล์เดียว)');
}

// ── E-policy (spec WS2 ข้อ 3 · แผนระยะ 1 Global Constraints): error ที่ไม่อยู่ในรายการ grandfather ต้อง
//    (ก) ประกาศ healer ที่รู้จัก และ (ข) มีเคส convergence ในไฟล์นี้ (mutate → check ยิง → healer → check เงียบ)
//    ไม่งั้น E ใหม่ = cron ล้มทั้งวันแบบเคลียร์ไม่ได้ (บทเรียน 22–24 ส.ค. 69 / run #54) ──
{
  const E_GRANDFATHERED = new Set(Array.from({ length: 43 }, (_, i) => 'E' + String(i + 1).padStart(2, '0')));   // E01–E43 ที่มีก่อนระยะ 1 — ห้ามเพิ่มชื่อในนี้
  // patchDerived#4 = พาสเขียน prose (opt-in `{prose:true}`) — cron ไม่รันพาสนี้เอง จึงไม่นับเป็น healer มาตรฐานที่ E-policy ยอมรับ
  // ★ 'build' เคยอยู่ในเซ็ตนี้ (Task 13 ก่อน fix round 1) — ถอดออกแล้วตาม review รอบ 1 Finding 1/R2: ไม่มี check
  //   ไหนที่ "เสียเฉพาะเพราะ HTML render ค้างจาก JSON" แล้วซ่อมได้ด้วยการ expand ใหม่เฉย ๆ โดยไม่มีฟังก์ชันซ่อมจริง —
  //   ไฟล์ v2 ที่ commit ไว้ (reports/) เป็น content-only template ที่มี token {{rd:…}} ค้างอยู่เสมอจนกว่าจะ build
  //   (ไม่เคยมี "เลขที่ render ไปแล้วค้าง" ในไฟล์ต้นฉบับเอง) ⇒ คู่ f69/f44 ที่เคยใช้สาธิต 'build' จริง ๆ ไม่ตรงกันได้
  //   เฉพาะตอน JSON สองจุดขัดกัน (JSON-vs-JSON) ซึ่งต้องมีฟังก์ชันซ่อมจริง (mirrorStockMetaV2 ที่ patchReport เรียก)
  //   ไม่ใช่แค่ "expand ใหม่" ⇒ healer ที่ถูกต้องของเคสนั้นคือ 'patchReport' (มีอยู่แล้วในเซ็ตนี้) ไม่ใช่ 'build'
  // 'proseTokens' (ระยะ 2 ส่วน F) = RV.proseTokens ที่ cron (patchReport ทาง v2) และ --heal-derived เรียกผ่าน
  //   proseTokensIfNew — ประตูวันที่เดียวกับ E44 ⇒ ทุก error ที่ E44 ยิงมีตัวซ่อมที่รันอัตโนมัติจริง
  const HEALERS = new Set(['patchReport', 'proseTokens', ...[1, 2, 3, 5, 6, 7, 8, 9, 10, 11].map((n) => 'patchDerived#' + n)]);
  for (const id of ['W16', 'W17', 'W19', 'W20']) ok(CHECKS.find((c) => c.id === id).level === 'error', `ระยะ 1: ${id} ต้องเป็น error (ยกจาก warn 12 ก.ย. 2569 — คงชื่อ)`);
  const errs = CHECKS.filter((c) => c.level === 'error');
  ok(errs.length >= 43, `E-policy: มี error ≥43 ตัว (ได้ ${errs.length})`);
  for (const c of errs.filter((c) => !E_GRANDFATHERED.has(c.id))) {
    ok(HEALERS.has(c.healer), `E-policy: ${c.id} เป็น error นอก grandfather ต้องประกาศ healer ที่รู้จัก (ได้ ${c.healer})`);
    ok(CONVERGED.has(c.id), `E-policy: ${c.id} ต้องมีเคส convergence ในไฟล์นี้ (cycle()/CONVERGED.add)`);
  }
  for (const c of CHECKS.filter((c) => c.healer != null))
    ok(HEALERS.has(c.healer), `healer ของ ${c.id} = ${c.healer} ต้องอยู่ในรายการที่รู้จัก`);
}

// ── ระยะ 2: gate ทาง v2 ──
// buildCtx บนไฟล์ v2 อ่านสำเนา (px/fvBox/mosBig/pxInput/chg/priceAge) จาก report-data.values ผ่าน RV.derive
// ไม่ใช่จาก HTML — mutate JSON แล้ว check ต้องยิง เป็นหลักฐานว่าอ่าน JSON จริง
{
  const RV = require('../tools/report-values.js');
  const MF = require('../tools/field-manifest.js');
  // ★ fix round 2 (m2): ทุก checkHtml ในบล็อกนี้เดินบน **หน้าที่ expand แล้ว** ของ fixture v2 ⇒ ต้องส่ง
  //   opts.source = ต้นฉบับก่อน expand (srcV2) ทุกครั้ง ไม่งั้น E44/W24 จะอ่านหน้าที่ render แล้วเป็น "source"
  //   วันนี้เงียบเพราะ footer ของ fixture < PROSE_TOKEN_SINCE — แต่วันที่ใครต่ออายุ fixture เทสชุดนี้จะ false-fail พร้อมกัน
  const srcV2 = FX.BBL_V2();
  const base2 = expandReport(srcV2);
  const FX_V2_PX = RM.readReportData(srcV2).data.values.px;
  const c = buildCtx(base2, 'BBL.html', { source: srcV2 });
  ok(c.v2 === true && c.dv && c.px === c.dv.px && c.fvBox === c.dv.fv && c.mosBig === c.dv.mosShown && c.pxInput === c.dv.px, 'v2: ctx.px/fvBox/mosBig/pxInput มาจาก values (derive)');
  ok(c.priceAge && c.priceAge.iso === RM.readReportData(srcV2).data.values.priceDate, 'v2: ctx.priceAge จาก values.priceDate');
  ok(c.chg === c.dv.chg.text, 'v2: ctx.chg จาก chart.data');
  const r = checkHtml(base2, 'BBL.html', { source: srcV2 });
  ok(r.errors.length === 0, 'v2 fixture ผ่าน gate', r.errors.map((e) => e.id).join(','));
  ok(r.coverage.n === 71 - MF.FIELDS.filter((f) => f.v2 === null).length, 'v2: coverage denominator ตัดแถวที่ไม่มีใน v2');
  // ★ mutate JSON **หลัง** expand (review Task 10 ข้อ 2) — HTML ที่ render แล้วยังถือค่าเดิม ขณะที่ values เปลี่ยน
  //   ⇒ gate ที่อ่าน JSON ต้องเห็นความต่าง · gate ที่อ่าน HTML (โค้ดก่อนระยะ 2 ส่วน D) จะเงียบ — เทสจึงแยกสองแบบออกจริง
  //   (mutate ก่อน expand = HTML render จากค่าที่ mutate แล้ว สองทางได้ค่าเท่ากัน เทสผ่านทั้งโค้ดเก่าและใหม่ ⇒ พิสูจน์อะไรไม่ได้)
  const m1 = mutJson('report-data', (d) => { d.values.px = d.values.px * 1.5; })(base2);
  const r1 = checkHtml(m1, 'BBL.html', { source: srcV2 });
  ok(r1.ctx.px === FX_V2_PX * 1.5 && errIds(r1).has('E30'), 'v2: values.px ×1.5 หลัง render → ctx.px ตาม JSON + E30 (stock-meta ≠ values.px)', [...errIds(r1)].join(','));
  const m2 = mutJson('report-data', (d) => { d.values.px = d.values.px * 0.5; })(base2);
  const r2 = checkHtml(m2, 'BBL.html', { source: srcV2 });
  ok(['E19', 'E30', 'E43'].every((id) => errIds(r2).has(id)) && !errIds(r2).has('E16') && !errIds(r2).has('E23'),
    'v2: values.px ×0.5 หลัง render → E19/E30/E43 ยิง (อ่าน JSON) · E16/E23 เงียบ (.big/pxIn ใน ctx มาจาก derive ค่าเดียวกัน)', [...errIds(r2)].join(','));
  const m4 = mutJson('report-data', (d) => { d.values.priceDate = '2026-01-01'; })(base2);
  const r4 = checkHtml(m4, 'BBL.html', { source: srcV2 });
  ok(r4.ctx.priceAge.iso === '2026-01-01' && errIds(r4).has('E27'), 'v2: values.priceDate เก่า หลัง render → ctx.priceAge ตาม JSON + E27', [...errIds(r4)].join(','));
  // render invariant (ไม่ใช่หลักฐานอ่าน JSON): ไฟล์ที่ render จาก values เดียวกัน W04/W06 เงียบเสมอ
  const mRsrc = mutJson('report-data', (d) => { d.values.px = d.values.px * 0.5; })(srcV2);
  const mR = expandReport(mRsrc);
  ok(!allIds(checkHtml(mR, 'BBL.html', { source: mRsrc })).has('W04') && !allIds(checkHtml(mR, 'BBL.html', { source: mRsrc })).has('W06'), 'v2 render: W04/W06 เงียบ (class/ช่องสรุป render จาก MOS เดียวกัน)');
  // W21 บนไฟล์ v2: แถว `v2: null` (gauge.fair/chart.fairLine/วันที่ในวงเล็บ) ไม่มีในไฟล์โดยสคีมา → ไม่นับว่า "หาย"
  const nullRows = MF.FIELDS.filter((f) => f.v2 === null).map((f) => f.id);
  ok(nullRows.length > 0 && nullRows.every((id) => !r.ctx.mf.missing.includes(id) && !r.ctx.mf.skipped.includes(id) && !r.ctx.mf.found.has(id)) && !allIds(r).has('W21'),
    `v2: แถว v2:null (${nullRows.join(' ')}) ไม่อยู่ใน found/missing/skipped + W21 เงียบ`, r.warnings.map((w) => w.id + ' ' + w.msg).join(' | '));
  ok(r.ctx.mf.omitted === nullRows.length, `v2: extractAll นับแถวที่ข้ามใน omitted (${r.ctx.mf.omitted})`);
  // v1 ต้องไม่แตะทาง v2 เลย — ★ 23 ก.ย. 69: ต้องเป็น v1Base จริง ๆ (base ย้ายไป v2 แล้ว)
  const c1 = buildCtx(v1Base, 'BBL.html');
  ok(c1.v2 === false && c1.dv === null && c1.mf.omitted === 0, 'v1: ctx.v2=false · dv=null · ไม่ข้ามแถวใด');
  // ★ ไฟล์ประกาศ v:2 แต่สคีมาเสีย → error V2SCHEMA (review Task 10 ข้อ 1) — ห้ามถอยเป็น v1 เงียบ ๆ
  //   ไฟล์ที่ไม่มี template marker: expandReport คืนเดิมโดยไม่ validate ⇒ gate ต้องตรวจเอง
  {
    const os = require('os');
    const bad = mutJson('report-data', (d) => { d.values.bogus = 1; d.gauge = { ...(d.gauge || {}), cur: 1, fair: 1 }; })(base2);
    ok(expandReport(bad) === bad, 'V2SCHEMA: fixture ไม่มี template marker (expandReport = identity ไม่ validate)');
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cr-v2-')), 'BBL.html');
    fs.writeFileSync(tmp, bad);
    const rb = require('./check-reports').checkFile(tmp);
    ok(errIds(rb).has('V2SCHEMA') && /bogus/.test(rb.errors.find((e) => e.id === 'V2SCHEMA').msg), 'V2SCHEMA: v2 ไร้ marker + คีย์นอกสคีมา/gauge.cur → checkFile ได้ error (เดิมผ่าน 0 error)', rb.errors.map((e) => e.id + ' ' + e.msg).join(' | '));
    const m3 = mutJson('report-data', (d) => { delete d.values.scnBasis; })(base2);   // scenarios มีแต่ scnBasis หาย
    let c3 = null, threw3 = null; try { c3 = buildCtx(m3, 'BBL.html'); } catch (e) { threw3 = e.message; }
    ok(threw3 === null && c3 && c3.v2 === false && c3.dv === null && /scnBasis/.test(c3.v2Err || '') && errIds(checkHtml(m3, 'BBL.html', { source: srcV2 })).has('V2SCHEMA'),
      'V2SCHEMA: scnBasis หาย → ไม่ throw · อ่าน HTML ต่อ · แต่ยก error', threw3 || (c3 && `v2=${c3.v2} v2Err=${c3.v2Err}`));
    const realDerive = RV.derive;
    RV.derive = () => { throw new Error('derive ระเบิดจำลอง'); };
    let rd3; try { rd3 = checkHtml(base2, 'BBL.html', { source: srcV2 }); } finally { RV.derive = realDerive; }
    ok(errIds(rd3).has('V2SCHEMA') && rd3.ctx.v2 === false, 'V2SCHEMA: validateValues ผ่านแต่ derive throw → error (ไม่ถอยเป็น v1 เงียบ)', rd3.errors.map((e) => e.id).join(','));
    ok(checkHtml(base2, 'BBL.html', { source: srcV2 }).errors.length === 0 && !buildCtx(base2, 'BBL.html').v2Err, 'V2SCHEMA: คืน derive แล้ว v2 ดีผ่าน · ไม่มี v2Err');
    // ★ 23 ก.ย. 69 (v1 codepath gap-close — เป้าหมายหลักของงานนี้): ไฟล์ v1 จริง (ไม่ประกาศ v:2 เลย)
    //   ต้องถูกปฏิเสธแล้ว ไม่ใช่ "เงียบแล้วถอยไปอ่านแบบ v1" เหมือนเดิม — ปิด gap ที่ SKILL 5B เคยมี
    //   (worker เขียนทับใบเดิมเป็น v1 ระหว่าง UPDATE แล้ว gate ไม่รู้ตัว)
    ok(!!buildCtx(v1Base, 'BBL.html').v2Err, 'V2SCHEMA: ใบ v1 จริง (ไม่ประกาศ v:2) → มี v2Err แล้ว (เดิมเงียบ ไม่มี v2Err)');
    ok(errIds(checkHtml(v1Base, 'BBL.html')).has('V2SCHEMA'), 'V2SCHEMA: ใบ v1 จริง → checkHtml ยก error V2SCHEMA (gate ปฏิเสธ ไม่ผ่านเงียบ ๆ อีกต่อไป)');
  }
  // ★ V2TOKENS (ระยะ 2 ส่วน F · carry จาก final review ส่วน D): site บังคับของใบ v2 กลับเป็น literal = ต้องยิง
  //   เดิม check ทุกตัวอ่านค่าจาก ctx.dv (JSON) ⇒ หัวรายงานที่เป็น literal ผ่านเงียบสนิท แล้วค้างถาวร
  //   (cron ทาง v2 เขียนแต่ values · patchReport return ก่อนตัวเขียนสำเนา HTML ของ v1)
  {
    const idsOf = (src) => errIds(checkHtml(expandReport(src), 'BBL.html', { source: src }));
    ok(!idsOf(srcV2).has('V2TOKENS'), 'V2TOKENS: fixture v2 ที่ token ครบ → เงียบ');
    // ★ 23 ก.ย. 69: base ย้ายไป v2 แล้ว — เคสนี้ทดสอบว่า V2TOKENS ไม่แตะไฟล์ v1 จริง (ctx.v2=false ข้าม
    //   branch `if (ctx.v2)` ทั้งก้อน) ต้องยืนบน v1Base ไม่ใช่ base
    ok(!errIds(checkHtml(v1Base, 'BBL.html')).has('V2TOKENS'), 'V2TOKENS: ใบ v1 ไม่แตะ (ไม่มี token ให้ใช้)');
    // ★ ระยะ 3 Task 12 — ขยายจาก 7 (ผูกราคา) เป็น 13 ช่อง: + 6 ช่องผูก FV ที่ migrator บังคับตอนย้ายอยู่แล้ว
    //   (`REQUIRED_SITES` 14 ช่อง) และ **ไม่มีตัวเขียน HTML ทาง v2** เหมือนกัน ⇒ กลับเป็น literal เมื่อไรค้างถาวร
    //   `summary` เป็นช่องที่ 14 ของ migrator ที่ **ยังไม่เข้า** — มี `summaryPlan` (patchDerived #11) เป็นตัวเขียน
    ok(RV.REQUIRED_TOKEN_SITES.length === 13, `V2TOKENS: site บังคับ 13 ช่อง (มี ${RV.REQUIRED_TOKEN_SITES.length})`,
      RV.REQUIRED_TOKEN_SITES.map((s) => s.id).join(','));
    ok(!RV.REQUIRED_TOKEN_SITES.some((s) => s.id === 'summary'),
      'V2TOKENS: `summary` ยังอยู่นอกรายการโดยตั้งใจ (summaryPlan/patchDerived #11 เขียนช่องนี้ได้ ⇒ ไม่ค้างถาวร)');
    // รายการต้องเป็น **สับเซตของ REQUIRED_SITES ของ migrator** เสมอ — ถ้าเพิ่ม site ที่ migrator ไม่ได้ผูก token ให้
    // ใบ v2 ที่ย้ายมาแล้วจะตก gate ทั้งคลังทันที (เจ้าของรูป = migrator ที่เดียว)
    {
      const MG = require('../tools/migrate-v2.js');
      const extra = RV.REQUIRED_TOKEN_SITES.map((s) => s.id).filter((id) => !MG.REQUIRED_SITES.includes(id));
      ok(extra.length === 0, 'V2TOKENS: ทุก site ⊆ REQUIRED_SITES ของ migrator (ไม่งั้นใบที่ย้ายมาแล้วตกทั้งคลัง)', extra.join(','));
    }
    // mutate ทีละ site: แทน token ด้วย literal รูปที่ token นั้น render ออกมาจริง (ใบยัง render/gate ได้ปกติ
    // ⇒ พิสูจน์ว่าเดิม "ผ่านเงียบ" ไม่ใช่ล้มด้วยเหตุอื่น) — ต้องยิง V2TOKENS และข้อความต้องระบุ site ที่หาย
    const MUT = {
      px: [RM.PX_TOKEN_RE, '<div class="px">฿999.00'],   // regex ของ .px ต้องมาจากเจ้าของเดียว (parser-lint)
      // fix round 1 R1: ป้าย gauge #mCur — คืนเป็น literal รูปที่ token render จริง (cron ทาง v2 ไม่มีตัวเขียนช่องนี้ ⇒ ค้างถาวร)
      mCur: [/(id="mCur"><div class="lab">ปัจจุบัน )\{\{rd:px\}\}/, '$1฿999.00'],
      chg: [/<div class="chg">\{\{rd:chg\}\}<\/div>/, '<div class="chg">▲ +9.9% (รอบปี)</div>'],
      priceDate: [/\{\{rd:priceDate\}\}/, '14 ก.ย. 2569'],
      pxIn: [/value="\{\{rd:pxNum\}\}"/, 'value="999"'],
      big: [/<div class="big">\{\{rd:mos\}\}<\/div>/, '<div class="big">+9.9%</div>'],
      verdict: [/class="mos-verdict \{\{rd:mosClass\}\}"/, 'class="mos-verdict ok"'],
      // ── ระยะ 3 Task 12: 6 ช่องผูก FV (มิวเทชันต้อง **ผูกสมอกับ site ของตัวเอง** ไม่ใช่ /\{\{rd:fv\}\}/ เปล่า ๆ
      //    เพราะ token fv ปรากฏหลายที่ในใบเดียว — replace ตัวแรกจะไปโดน site อื่นแล้ว assert "ขาดเฉพาะ site นั้น" ล้ม)
      fvBox: [/(class="fv-box"[\s\S]*?<div class="r">)\{\{rd:fv\}\}/, '$1฿999.00'],
      legend: [/(<div class="legend">[\s\S]*?มูลค่าเหมาะสม[^<]{0,24}?)\{\{rd:fv\}\}/, '$1฿999.00'],
      mFair: [/(id="mFair"><div class="lab"[^>]*>เหมาะสม[^<]{0,24}?)\{\{rd:fv\}\}/, '$1฿999.00'],
      mos20card: [/(จุดซื้อ MOS 20%<\/div>\s*<div class="v[^"]*">)\{\{rd:mos20\}\}/, '$1฿999.00'],
      mos30card: [/(จุดซื้อ MOS 30%<\/div>\s*<div class="v[^"]*">)\{\{rd:mos30\}\}/, '$1฿999.00'],
      vcellFv: [/(<div class="vcell">\s*<div class="k">มูลค่าเหมาะสม[^<]*<\/div>\s*<div class="v"[^>]*>)\{\{rd:fv\}\}/, '$1฿999.00'],
    };
    for (const site of RV.REQUIRED_TOKEN_SITES) {
      const [re, lit] = MUT[site.id];
      const mut = srcV2.replace(re, lit);
      ok(mut !== srcV2, `V2TOKENS: เตรียม mutant ${site.id} ได้จริง (regex แตะโดน)`);
      const miss = RV.missingTokenSites(mut).map((m) => m.id);
      ok(miss.length === 1 && miss[0] === site.id, `V2TOKENS: mutant ${site.id} → ขาดเฉพาะ site นั้น`, miss.join(','));
      const e = checkHtml(expandReport(mut), 'BBL.html', { source: mut }).errors;
      const hit = e.find((x) => x.id === 'V2TOKENS');
      ok(!!hit && hit.msg.includes(site.where), `V2TOKENS: mutant ${site.id} → ยิง + ข้อความระบุช่อง "${site.where}"`, e.map((x) => x.id).join(','));
    }
    // ไม่ส่ง opts.source บนหน้าที่ render แล้ว = ทุก site เป็น literal (เหตุผลเดียวกับ E44 — production ส่ง source ครบแล้ว)
    ok(errIds(checkHtml(base2, 'BBL.html')).has('V2TOKENS'), 'V2TOKENS: หน้าที่ render แล้ว + ไม่ส่ง opts.source → ยิง');
  }
  // census (review ข้อ 3) + spotcheck (ข้อ 4): แถว v2:null บนใบ v2 ไม่อยู่ในตัวหาร · v2 fn ถูกใช้แทน extract
  {
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'census-v2-'));
    fs.writeFileSync(path.join(dir, 'BBL.html'), FX.BBL());
    fs.writeFileSync(path.join(dir, 'BBLV.html'), FX.BBL_V2());
    const cs = MF.census(dir, buildCtx, expandReport);
    const row = (id) => cs.rows.find((x) => x.id === id);
    ok(row('f45').applicable === 1 && row('f45').rate === 1 && row('f46').applicable === 1 && row('f46').rate === 1,
      `census: f45/f46 บนคลังผสม v1+v2 ตัวหาร 1 อัตรา 100% (ได้ ${JSON.stringify([row('f45'), row('f46')].map((x) => [x.found, x.applicable]))})`);
    ok(row('f03').applicable === 2 && row('f03').found === 2 && row('f10').found === 2, `census: f03 (v2 fn → values.px) พบทั้ง 2 ใบ (ได้ ${row('f03').found}/${row('f03').applicable})`);
    const { spotcheck } = require('../tools/spotcheck.js');
    const line = spotcheck(base2, 'BBL.html', true)[0];
    ok(new RegExp(`/${71 - nullRows.length} `).test(line), `spotcheck: ตัวหารช่อง manifest บน v2 = ${71 - nullRows.length}`, line);
  }
  // ctx.source: checkHtml ส่ง opts.source ต่อ · ไม่ส่ง = html เดียวกัน
  ok(buildCtx(base2, 'BBL.html').source === base2 && c.source === srcV2, 'ctx.source = opts.source หรือ html เดิมเมื่อไม่ส่ง');
}

// ── ระยะ 2 ส่วน D Task 13 (แก้ตาม review รอบ 1 Finding 1/R1/R2): E-policy รู้จัก healer 'patchReport' บนไฟล์ v2
// (mirrorStockMetaV2) + เคส convergence จริงของ W22 — เตรียมให้ Task 16 ตัดสินว่าจะยก W22 เป็น error ได้ไหม —
// ที่นี่ **ไม่ยกระดับ** (level/healer ของ W22 ใน CHECKS ยังเป็น warn/null เหมือนเดิม ตามที่ยืนยันไว้แล้วในบล็อก
// W21/W22/W23 ด้านบน) แค่พิสูจน์ว่ามีฟังก์ชันซ่อมจริงสำหรับคู่ f69 (stock-meta.fairValue) ↔ f44 (report-data.fv)
{
  const UP = require('../tools/update-prices.js');   // อ้างผ่าน object เสมอ (UP.mirrorStockMetaV2) ไม่ destructure —
  // ต้อง monkey-patch ได้จริงตอนพิสูจน์ discriminate ด้านล่าง (destructure จะจับ closure เดิมไว้ตายตัว — บทเรียน
  // เดียวกับที่ review Task 12 finding 1 เจอ: RM/DV ที่ derived-values.js/report-meta.js เรียกผ่าน const ภายในเอง)

  // เลือกคู่ f69 (stock-meta.fairValue) ↔ f44 (report-data.fv) แทน f54 (vcell กรอบ) ↔ f43 (.fv-box) ตามที่ brief
  // เตือนให้ยืนยันก่อน — ทดลองจริงแล้ว: f54 how:'range' เทียบข้อความ "กรอบ" สองจุดที่ render จาก **token เดียวกัน**
  // {{rd:fvLow}}/{{rd:fvHigh}} (fv-box บรรทัด .l + vcell "มูลค่าเหมาะสม") ⇒ mutate values.fvLow ก่อน expand ทำให้
  // ทั้งสองจุดขยับพร้อมกันเสมอ ไม่มีวันไม่ตรงกัน (ผลจริง: ยิง E20 "FV อยู่นอกกรอบ" ไม่ใช่ W22 — render invariant
  // ไม่ใช่ของเสีย 2 จุด) · f69/f44 อยู่คนละ script (id="stock-meta" กับ id="report-data") จึง mutate ตัวเดียวพังได้จริง
  // ★ ตัวซ่อม = mirrorStockMetaV2 (fix round 1 · R1 เพิ่ม sm.fairValue = rd.fv ในฟังก์ชันนี้) — โค้ดเดียวกับที่
  // patchReport (v2 branch, ~line 508) และ healDerived (v2 branch, ~line 835) เรียกจริงตอน cron/heal-derived
  // ไม่ใช่ตัวจำลอง ⇒ ซ่อม `broken` ตัวเดิมจริง ๆ (แก้ Finding 1 — เดิม reset ไปใช้ fixture ที่ไม่เคยเสีย)
  const fvMirrorMut = mutJson('stock-meta', (d) => { d.fairValue *= 1.5; });
  convV2('W22', fvMirrorMut, (h) => UP.mirrorStockMetaV2(h, RM.readStockMeta(h)),
    'v2: stock-meta.fairValue ×1.5 (ไม่ผ่าน report-data.fv) → healer patchReport (mirrorStockMetaV2)');

  // พิสูจน์ discriminate จริง (review รอบ 1 R2 สั่งชัดเจน): mutant ที่ mirror "ไม่เขียน fairValue" (จำลองด้วยการ
  // ห่อ mirrorStockMetaV2 จริงแล้วบังคับ fairValue กลับเป็นค่าที่ยังเสียเสมอ) ต้องทำให้เคสข้างบน fail ที่ขั้นตอน
  // "ซ่อมแล้วเงียบ" — ไม่ใช่ผ่านลอย ๆ ไม่ว่ามีตัวซ่อมจริงหรือไม่
  {
    const real = UP.mirrorStockMetaV2;
    const broken2 = fvMirrorMut(FX.BBL_V2());
    const brokenFV = RM.readStockMeta(broken2).fairValue;
    UP.mirrorStockMetaV2 = (h, smOrig) => mutJson('stock-meta', (d) => { d.fairValue = brokenFV; })(real(h, smOrig));
    let stillFires;
    try {
      const healedMutantRaw = UP.mirrorStockMetaV2(broken2, RM.readStockMeta(broken2));
      stillFires = allIds(checkHtml(expandReport(healedMutantRaw), 'BBL.html', { source: healedMutantRaw })).has('W22');
    } finally { UP.mirrorStockMetaV2 = real; }
    ok(stillFires, 'v2: mutant "mirror ไม่เขียน fairValue" (คืนค่าที่เสียกลับเสมอ) → W22 ยังยิงอยู่หลัง "ซ่อม" — พิสูจน์ว่าเคส convergence ข้างบน discriminate จริง ไม่ใช่ผ่านลอย ๆ');
    ok(UP.mirrorStockMetaV2 === real, 'v2: คืน UP.mirrorStockMetaV2 เดิมแล้วหลังพิสูจน์ mutant');
  }

  // W21 (v2): ลบ <div class="sub"> (f67 .sub คำโปรย — required:true) → extractor อ่านไม่ได้ → W21
  // f67 เป็น cadence write-once/owner worker (cron ไม่แตะ — ไม่มีอะไรเทียบเท่า mirrorStockMetaV2 ให้เรียก) ⇒
  // healer ของมันยังเป็น null ⇒ **ไม่ลงทะเบียน CONVERGED('W21')** — ยังยกเป็น error ไม่ได้ในระยะนี้ (บันทึกไว้ให้
  // Task 16: ตัดสินได้เฉพาะ W22 เพราะมีเคส convergence จริงแล้ว ส่วน W21 ต้องรอตัวซ่อมของ worker)
  // ★ fix round 2 (m2): เรียก checkHtml ตรงแทน expect() — helper รับแต่ html ที่ mutate แล้ว จึงส่ง source ที่ถูกต้องไม่ได้
  //   ที่นี่ mutate "ทั้งสองฝั่ง" (ต้นฉบับ + หน้าที่ expand) ด้วยการแทนเดียวกัน ⇒ source ตรงกับ html จริง
  const noSubSrc = FX.BBL_V2().replace('<div class="sub">', '');
  const noSubExp = expandReport(FX.BBL_V2()).replace('<div class="sub">', '');
  ok(noSubSrc !== FX.BBL_V2() && allIds(checkHtml(noSubExp, 'BBL.html', { source: noSubSrc })).has('W21'),
    'v2: ลบ <div class="sub"> (f67 required) → W21');
}

console.log('\n' + '─'.repeat(50));
console.log(`self-test: ${n - fails}/${n} ผ่าน`);
if (fails) { console.log('\n❌ checker มีบั๊ก — แก้ check-reports.js ก่อนใช้งานเป็น gate\n'); process.exit(1); }
console.log('\n✅ checker เชื่อถือได้ (จับ defect ครบ + ไม่ false-positive)\n'); process.exit(0);
