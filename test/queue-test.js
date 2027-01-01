#!/usr/bin/env node
'use strict';
/**
 * queue-test.js — unit-test ของ runbook เคลียร์คิว (tools/queue.js + tools/queue/*) แบบ offline
 * + เทสความสอดคล้อง "ลำดับขั้น verify" ระหว่าง package.json กับ .githooks/pre-push (เดิมพิมพ์มือสองที่ — code-audit §3.1)
 * ★ ทุกเทสในไฟล์นี้ห้ามยิง network / ห้ามอ่าน reports/ (ใช้ test/fixtures + ข้อความจำลอง)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

let nOK = 0, nFail = 0;
function ok(cond, label, detail) {
  if (cond) { nOK++; return; }
  nFail++;
  console.error(`✗ ${label}${detail ? ' — ' + detail : ''}`);
}
const ROOT = path.join(__dirname, '..');
process.env.QUEUE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-'));   // state.js อ่านตอน require — ต้องตั้งก่อน require ทุก module ใน tools/queue

// ── 0) verify: รันทุกขั้นของ verify:serial แบบพร้อมกัน · hook ใช้ตัวเดียวกัน ──
const verifyRun = (async () => {
  const V = require('../tools/verify.js'), pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), steps = V.stepsOf(pkg.scripts['verify:serial']);
  ok(pkg.scripts.verify === 'node tools/verify.js' && /^node tools\/verify\.js \|\| block /m.test(fs.readFileSync(path.join(ROOT, '.githooks', 'pre-push'), 'utf8')), 'verify: npm run verify และ pre-push ใช้ tools/verify.js');
  ok(steps.length === new Set(steps).size && steps.every((s) => fs.existsSync(path.join(ROOT, s))) && steps.includes('test/queue-test.js') && [V.BUILD, ...V.AFTER].every((s) => steps.includes(s)), 'verify: ทุกขั้นมีไฟล์จริง ไม่ซ้ำ');
  const reads = steps.filter((s) => s.startsWith('test/') && /\bdist['"/]/.test(fs.readFileSync(path.join(ROOT, s), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')));
  ok(reads.every((s) => V.AFTER.has(s)), 'verify: เทสที่อ่าน dist ต้องรอ build', reads.filter((s) => !V.AFTER.has(s)).join(' '));
  for (const jobs of [1, 3, 8]) {
    const log = []; let live = 0, top = 0;
    const r = await V.runAll(steps, jobs, async (s) => { live++; top = Math.max(top, live); log.push('+' + s); await new Promise((d) => setTimeout(d, s === V.BUILD ? 6 : 1)); log.push('-' + s); live--; return s === 'test/tags-test.js' ? 1 : 0; });
    ok(r.length === steps.length && top <= jobs && new Set(r.map((x) => x.step)).size === steps.length && r.filter((x) => x.code).map((x) => x.step).join() === 'test/tags-test.js', `verify: รันครบทุกขั้นและจำขั้นที่ล้ม (พร้อมกัน ${jobs})`);
    ok([...V.AFTER].every((s) => log.indexOf('+' + s) > log.indexOf('-' + V.BUILD)), 'verify: ขั้นที่ใช้ dist เริ่มหลัง build เสร็จ');
  }
  const r = await V.runAll(steps, 4, async (s) => { if (s === V.BUILD) throw new Error('x'); return 0; });
  ok(r.length === steps.length && r.filter((x) => x.code !== 0).length === 1 + V.AFTER.size, 'verify: build ล้ม = ไม่ผ่าน และไม่ตรวจ dist เก่า');
})();

// ── 0b) verify:cron (ประตู cron · spec WS2 ข้อ 2) ⊂ verify เต็ม ลำดับเดิม · cron ใช้ตัวนี้ ──
{
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const full = pkg.scripts['verify:serial'].split('&&').map((s) => s.trim());
  const cron = String(pkg.scripts['verify:cron'] || '').split('&&').map((s) => s.trim()).filter(Boolean);
  ok(cron.length === 6, 'verify:cron: 6 ขั้น (check-reports · check-v3 · build · build-test · engine-exec · check-site — check-v3 เพิ่มใน Plan 3 · #61)', pkg.scripts['verify:cron']);
  ok(cron.every((s) => full.includes(s)), 'verify:cron: ทุกขั้นอยู่ใน verify เต็ม', cron.filter((s) => !full.includes(s)).join(' '));
  const idx = cron.map((s) => full.indexOf(s));
  ok(idx.every((v, i) => i === 0 || v > idx[i - 1]), 'verify:cron: ลำดับเดียวกับ verify เต็ม');
  for (const must of ['node test/check-reports.js', 'node test/check-v3.js', 'node build.js', 'node test/build-test.js', 'node test/engine-exec.js', 'node test/check-site.js'])
    ok(cron.includes(must), `verify:cron: มี ${must}`);
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'update-prices.yml'), 'utf8');
  const publisher = fs.readFileSync(path.join(ROOT, 'tools', 'ship-price-cron.sh'), 'utf8');
  ok(yml.includes('bash tools/ship-price-cron.sh') && /\bnpm run verify\b/.test(publisher), 'price-refresh runs the full verification before publishing');
}

// ── 1) footer-date: อ่าน "ข้อมูล ณ" ใน <footer> (พ.ศ./ค.ศ. · ย่อ/เต็ม) — ความสดต้องอ่านจาก footer ไม่ใช่ reports.json.updated (C15) ──
{
  const F = require('../tools/queue/footer-date.js');
  const wrap = (s) => `<body><p>ข้อมูล ณ FY2568 ในเนื้อหา</p><footer>สรุป · ข้อมูล ณ ${s} • ที่มา</footer></body>`;
  ok(F.footerDate(wrap('10 ก.ย. 2569')).iso === '2026-09-10' && F.footerDate(wrap('10 ก.ย. 2569')).era === 'BE', 'footerDate: พ.ศ. ย่อ');
  ok(F.footerDate(wrap('1 มกราคม 2026')).iso === '2026-01-01' && F.footerDate(wrap('1 มกราคม 2026')).era === 'CE', 'footerDate: ค.ศ. เต็ม');
  ok(F.footerDate(wrap('วันที่ 5 มิ.ย. 2569')).iso === '2026-06-05', 'footerDate: มีคำว่า "วันที่"');
  ok(F.footerDate(wrap('22–23 มิ.ย. 2569')).iso === '2026-06-22' && F.footerDate(wrap('22–23 มิ.ย. 2569')).era === 'BE', 'footerDate: ช่วงวัน (en dash) ใช้วันแรก (31 ใบในคลัง)');
  ok(F.footerDate(wrap('22-23 มิ.ย. 2026')).iso === '2026-06-22' && F.footerDate(wrap('22-23 มิ.ย. 2026')).era === 'CE', 'footerDate: ช่วงวัน (ASCII hyphen) ใช้วันแรก');
  ok(F.footerDate('<footer>ไม่มีวันที่</footer>') === null && F.footerDate('<p>ข้อมูล ณ 1 ม.ค. 2569</p>') === null, 'footerDate: ไม่มี footer/ไม่มีวันที่ใน footer → null (ไม่หยิบจากเนื้อหา)');
  ok(F.footerDate(wrap('10 ก.ย. 2569')).form === 'day', 'footerDate: รูปวันเดียว = form "day"');

  // ── #38 (ระยะ 3 Task 8): รูปแบบที่ตัวอ่านเดิมคืน null ⇒ 12 ใบในคลังหลุดประตูวันที่ของ E44/preflight ──
  // ★ กติกา "เดือนล้วน" = **วันที่ 1 ของเดือนนั้น** (ระมัดระวัง) — ทำให้ใบดู *เก่ากว่า* ความจริงเล็กน้อย
  //   ไม่ใช่ใหม่กว่า ⇒ ไม่มี false-fresh ที่จะทำให้ dedup 7 วัน / staleness 90 วัน ข้ามใบที่ควรถูกคิว
  ok(F.footerDate(wrap('มกราคม 2569')).iso === '2026-01-01' && F.footerDate(wrap('มกราคม 2569')).form === 'month',
    'footerDate: เดือนล้วน (ชื่อเต็ม พ.ศ.) → วันที่ 1 ของเดือน (AMATAV)');
  ok(F.footerDate(wrap('ธันวาคม 2568')).iso === '2025-12-01' && F.footerDate(wrap('ธันวาคม 2568')).era === 'BE', 'footerDate: เดือนล้วน ปี พ.ศ. คนละปี ค.ศ. (TKN)');
  ok(F.footerDate(wrap('เม.ย. 2569')).iso === '2026-04-01' && F.footerDate(wrap('เม.ย. 2569')).day === 1, 'footerDate: เดือนล้วน (ย่อมีจุด) (SABINA)');
  ok(F.footerDate(wrap('มิถุนายน 2026')).iso === '2026-06-01' && F.footerDate(wrap('มิถุนายน 2026')).era === 'CE', 'footerDate: เดือนล้วน ปี ค.ศ.');
  // ช่วงข้ามเดือน = ใช้ "วันแรก" ให้ตรงกับช่วงวัน–วันในเดือนเดียวกันที่มีอยู่เดิม (เก่ากว่า = ระมัดระวังเหมือนกัน)
  ok(F.footerDate(wrap('31 ก.ค. – 2 ส.ค. 2026')).iso === '2026-07-31' && F.footerDate(wrap('31 ก.ค. – 2 ส.ค. 2026')).form === 'range',
    'footerDate: ช่วงข้ามเดือน (เว้นวรรครอบ en dash) → วันแรก (AMZN)');
  ok(F.footerDate(wrap('24 มิ.ย.–13 ส.ค. 2026')).iso === '2026-06-24', 'footerDate: ช่วงข้ามเดือน ไม่เว้นวรรครอบ dash (MU)');
  ok(F.footerDate(wrap('24 มิ.ย.-13 ส.ค. 2569')).iso === '2026-06-24', 'footerDate: ช่วงข้ามเดือน ASCII hyphen + พ.ศ.');
  // ปีที่ประกาศเป็นของวันสุดท้ายเสมอ ⇒ เดือนแรก > เดือนสุดท้าย = คร่อมปีใหม่ วันแรกต้องถอยปี (เก่ากว่า)
  ok(F.footerDate(wrap('31 ธ.ค. – 2 ม.ค. 2569')).iso === '2025-12-31', 'footerDate: ช่วงคร่อมปี → วันแรกถอยไป 1 ปี');
  // ★ ห้ามหลวมไปกว่านี้: "เดือนล้วน" ต้องเป็นชื่อเดือนจริง ไม่ใช่คำไทยอะไรก็ได้ที่ตามด้วยเลข 4 หลัก
  //   (ไม่งั้น "ข้อมูล ณ ราคาปิด 2569" / "ข้อมูล ณ FY2568" จะกลายเป็นวันที่วิเคราะห์ปลอม)
  ok(F.footerDate(wrap('FY2568')) === null && F.footerDate(wrap('ไตรมาส 2 ปี 2569')) === null && F.footerDate(wrap('ราคาปิด 2569')) === null,
    'footerDate: คำที่ไม่ใช่ชื่อเดือน + เลข 4 หลัก → null ตามเดิม (เดือนล้วนใช้คลังชื่อเดือนจริงเท่านั้น)');
  // วลีเดียวกันซ้ำใน footer: ตัวแรกที่ "อ่านออก" ชนะเหมือนเดิม — รูปใหม่ต้องไม่ไปแย่งจับวลีที่ไม่ใช่วันที่
  ok(F.footerDate('<footer>ข้อมูล ณ ราคาปิด · ข้อมูล ณ 10 ก.ย. 2569</footer>').iso === '2026-09-10',
    'footerDate: วลี "ข้อมูล ณ" ที่ไม่ใช่วันที่ ไม่บังวลีวันที่จริงที่ตามมา');

  ok(F.ageDays('2026-09-01', '2026-09-11') === 10, 'ageDays: 10 วัน');
  ok(/^\d{4}-\d{2}-\d{2}$/.test(F.todayBangkok()), 'todayBangkok: รูป ISO');
}

// ── 2) market: ตลาดเปิดอยู่ไหม (Intl + timeZone — ไม่คิด DST เอง) · --force ข้ามguard intraday ของ update-prices จึงต้องเช็คก่อน ──
{
  const M = require('../tools/queue/market.js');
  ok(M.usSessionOpen(new Date('2026-09-10T15:00:00Z')) === true, 'us: พฤ 11:00 EDT → เปิด');
  ok(M.usSessionOpen(new Date('2026-01-15T15:00:00Z')) === true, 'us: พฤ 10:00 EST (ฤดูหนาว) → เปิด');
  ok(M.usSessionOpen(new Date('2026-09-10T21:00:00Z')) === false, 'us: 17:00 EDT → ปิด');
  ok(M.usSessionOpen(new Date('2026-09-12T15:00:00Z')) === false, 'us: เสาร์ → ปิด');
  ok(M.setSessionOpen(new Date('2026-09-10T04:00:00Z')) === true && M.setSessionOpen(new Date('2026-09-10T10:00:00Z')) === false, 'set: 11:00 ICT เปิด · 17:00 ปิด');
}

// ── 3) triage: ครบทุก reason ที่ cron/canary/preflight เขียนได้ · flip = PREPATCH ไม่ส่ง LLM (ข้อ D) ──
{
  const T = require('../tools/queue/triage.js');
  const want = { 'mos-sign-flip': 'PREPATCH', 'drift-gt-15pct': 'LIGHT', 'age-gt-90d': 'LIGHT', 'earnings-after-analysis': 'LIGHT', 'suspect-split-or-data': 'FULL', 'bad-chart': 'FULL', 'fetch-failed': 'PLUMBING', 'patch-failed': 'PLUMBING', 'no-stock-meta': 'PLUMBING', 'currency-mismatch': 'PLUMBING', 'bad-price': 'PLUMBING', 'bad-report-price': 'PLUMBING', 'patch-rejected': 'REJECTED', 'not-on-exchange': 'DELIST', 'ticker-renamed': 'RENAME' };
  for (const [r, b] of Object.entries(want)) ok(T.bucketOf(r) === b, `bucketOf(${r}) = ${b}`, T.bucketOf(r));
  ok(T.bucketOf('drift-gt-10pct') === 'LIGHT' && T.bucketOf('อะไรก็ไม่รู้') === 'UNKNOWN', 'bucketOf: drift เกณฑ์อื่น = LIGHT · ไม่รู้จัก = UNKNOWN');
  const flags = [{ symbol: 'A', reason: 'mos-sign-flip' }, { symbol: 'B', reason: 'mos-sign-flip' }, { symbol: 'C', reason: 'not-on-exchange' }, { symbol: 'D', reason: 'suspect-split-or-data' }, { symbol: 'E', reason: 'mos-sign-flip' }, { symbol: 'F', reason: 'mos-sign-flip' }, { symbol: 'G', reason: 'drift-gt-15pct' }];
  const rows = T.triage(flags, { footerAgeOf: (s) => ({ A: 3, B: 40, C: 10, D: null, E: 120, F: 30, G: 3 })[s], earningsAfterOf: (s) => s === 'F', lightRule: 'legacy' });
  const by = Object.fromEntries(rows.map((r) => [r.symbol, r]));
  ok(by.A.bucket === 'PREPATCH' && !by.A.skip && by.A.escalated === null && by.B.bucket === 'PREPATCH', 'flip อายุปกติ → PREPATCH (ไม่ skip — patch ราคาไม่มีโทษ)');
  ok(by.E.bucket === 'LIGHT' && by.E.escalated === 'age' && /90/.test(by.E.action), 'flip อายุ 120 วัน → ยกเป็น LIGHT (age)');
  ok(by.F.bucket === 'LIGHT' && by.F.escalated === 'earnings', 'flip + งบออกหลังวิเคราะห์ → ยกเป็น LIGHT (earnings)');
  ok(by.G.skip && /สด/.test(by.G.skip), 'LIGHT ที่ footer ≤7 วัน = ข้าม (เดิม)');
  ok(rows.every((r) => r.action && r.bucket), 'triage: ทุกแถวมี bucket + action');
  ok(T.prePatchList(rows).join(',') === 'A,B,D,E,F', 'prePatchList: PREPATCH ทุกแถว (ไม่สน skip — patch ราคาไม่มีโทษ) + LIGHT/FULL ที่ไม่ skip · ไม่รวม DELIST', T.prePatchList(rows).join(','));
  ok(T.llmList(rows).join(',') === 'D,E,F', 'llmList: เฉพาะ LIGHT/FULL ที่ไม่ skip (flip ธรรมดาไม่อยู่)', T.llmList(rows).join(','));
  ok(T.STALE_DAYS === 90, 'STALE_DAYS = 90 (WS6 ข้อ 3: >1 ไตรมาส)');
  // ticker-renamed (THCOM→GST 1 ต.ค. 69): งาน controller แก้ symbol-map — ไม่ pre-patch ไม่ส่ง LLM · ทุก reason ใน DEAD_REASONS ต้องมี bucket
  const rn = T.triage([{ symbol: 'THCOM', reason: 'ticker-renamed', detail: 'ISIN TH0380010Y07 → SET:GST' }, { symbol: 'X', reason: 'ticker-renamed', diffPct: 40 }], { footerAgeOf: () => 200 });
  ok(rn.every((r) => r.bucket === 'RENAME') && !T.prePatchList(rn).length && !T.llmList(rn).length, 'ticker-renamed = RENAME · ไม่ pre-patch · ไม่ส่ง LLM (แม้ drift >30%/อายุ >90 วัน)');
  ok(/symbol-map/.test(rn[0].action) && /ห้ามลบ/.test(rn[0].action), 'RENAME action: เพิ่ม symbol-map · ห้ามลบรายงาน', rn[0].action);
  ok(/เปลี่ยนชื่อ/.test(T.ACTION.DELIST) && /แท่ง/.test(T.ACTION.DELIST), 'DELIST action: เช็คเปลี่ยนชื่อก่อนลบ + แท่ง Yahoo ไม่ใช่หลักฐาน', T.ACTION.DELIST);
  for (const r of require('../tools/flag-reasons.js').DEAD_REASONS) ok(T.bucketOf(r) !== 'UNKNOWN', `DEAD_REASONS ${r} มี bucket`);
}

// ── 4) state: อ่าน/เขียน/update ใต้ QUEUE_DIR ชั่วคราว ──
{
  const S = require('../tools/queue/state.js');
  ok(S.load().stocks && Object.keys(S.load().stocks).length === 0, 'state: ไม่มีไฟล์ = ว่าง');
  S.update('AAA', { bucket: 'LIGHT', oldPrice: 10 });
  S.update('AAA', { prepAt: '2026-09-11' });
  const s = S.load();
  ok(s.stocks.AAA.bucket === 'LIGHT' && s.stocks.AAA.oldPrice === 10 && s.stocks.AAA.prepAt === '2026-09-11', 'state.update: merge field ไม่ทับของเดิม');
  ok(fs.existsSync(S.PREP_DIR) && S.FILE.startsWith(process.env.QUEUE_DIR), 'state: สร้าง prep/ ใต้ QUEUE_DIR');
}

// ── 5) sh: run ไม่ throw · must throw พร้อม exit code ──
{
  const sh = require('../tools/queue/sh.js');
  ok(sh.run('node', ['-e', 'process.exit(3)']).code === 3, 'sh.run: คืน exit code ไม่ throw');
  let threw = null; try { sh.must('node', ['-e', 'console.error("boom");process.exit(2)'], 'ทดสอบ'); } catch (e) { threw = e; }
  ok(threw && /ทดสอบ ล้ม \(exit 2\)/.test(threw.message) && /boom/.test(threw.message), 'sh.must: throw พร้อมชื่อขั้น + exit + stderr');
}

// ── 6) preflight (ส่วนบริสุทธิ์): เลือกตัวที่จะ pre-patch ตามตลาดที่เปิด · ตาราง · ขั้นที่ต้องทำเอง ──
{
  const P = require('../tools/queue/preflight.js');
  const rows = [
    { symbol: 'US1', reason: 'mos-sign-flip', bucket: 'LIGHT', currency: 'USD', action: 'x', skip: null, reportPrice: 10, marketPrice: 11, diffPct: 10, flaggedAt: '2026-09-01', footerAge: 30 },
    { symbol: 'TH1', reason: 'drift-gt-15pct', bucket: 'LIGHT', currency: 'THB', action: 'x', skip: null },
    { symbol: 'US2', reason: 'not-on-exchange', bucket: 'DELIST', currency: 'USD', action: 'x', skip: null },
    { symbol: 'US3', reason: 'mos-sign-flip', bucket: 'LIGHT', currency: 'USD', action: 'x', skip: 'สด' },
    { symbol: 'US4', reason: 'fetch-failed', bucket: 'PLUMBING', currency: 'USD', action: 'x', skip: null },
  ];
  const t1 = P.patchTargets(rows, { usOpen: false, setOpen: false, allowIntraday: false });
  ok(t1.target.join(',') === 'US1,TH1' && !t1.skippedUS.length, 'patchTargets: ตลาดปิดหมด → LIGHT/FULL ที่ไม่ข้ามทั้งหมด');
  const t2 = P.patchTargets(rows, { usOpen: true, setOpen: false, allowIntraday: false });
  ok(t2.target.join(',') === 'TH1' && t2.skippedUS.join(',') === 'US1', 'patchTargets: US เปิด → ข้าม US (--force ข้าม guard intraday เอง)');
  const t3 = P.patchTargets(rows, { usOpen: true, setOpen: true, allowIntraday: true });
  ok(t3.target.join(',') === 'US1,TH1', 'patchTargets: --allow-intraday → ไม่ข้าม');
  const t4 = P.patchTargets(rows.concat([{ symbol: 'GONE', reason: 'mos-sign-flip', bucket: 'LIGHT', currency: null, action: 'x', skip: null }]), { usOpen: false, setOpen: false, allowIntraday: false });
  ok(t4.skippedNoReport.join(',') === 'GONE' && !t4.target.includes('GONE'), 'patchTargets: ไม่มีไฟล์รายงาน (currency null) → ไม่เข้า batch pre-patch');
    const tv3 = P.patchTargets([{ symbol: 'ZTS', bucket: 'LIGHT', currency: 'USD', v3: true, skip: null }, { symbol: 'AAPL', bucket: 'LIGHT', currency: 'USD', v3: false, skip: null }], { usOpen: false, setOpen: false, allowIntraday: false });
    ok(tv3.target.join(',') === 'ZTS,AAPL' && tv3.v3.join(',') === 'ZTS' && tv3.skippedV3 === undefined, 'v3/preflight (4b): ใบ v3 เข้า pre-patch อัตโนมัติ · รายชื่อ v3 แยกให้ preflight ใช้ทาง gate ของ update-prices', JSON.stringify(tv3));
    ok(typeof P.v3Lines === 'undefined', 'v3/preflight (4b): v3Lines ถูกถอด (ไม่มีบรรทัดคำสั่งมืออีก)');
    const pv = P.parseV3PatchResult(['✓ ZTS        71.33 → 72.10 (+1.1%) · v3 market @2026-09-25 · MOS −5.2%', '= OGE        v3 ไม่มี session ใหม่ — 44.28 @2026-09-24 เท่าเดิม ไม่เขียน', '❄ ICC        freeze [patch-rejected] ตอนเขียน — E52 … · ไม่เขียนไฟล์', '⚠ XYZ        patch fail (v3) ตอนเขียน — JSON เสีย · ไม่เขียนไฟล์', '✓ AAPL       200 → 201 (+0.5%)'].join('\n'), ['ZTS', 'OGE', 'ICC', 'XYZ']);
    ok(pv.written.join(',') === 'ZTS' && pv.unchanged.join(',') === 'OGE' && pv.rejected.length === 1 && pv.rejected[0].sym === 'ICC' && pv.rejected[0].reason === 'patch-rejected' && pv.failed.join(',') === 'XYZ', 'v3/preflight (4b): parseV3PatchResult แยก written/unchanged/rejected/failed · ไม่นับใบ v2 (AAPL)', JSON.stringify(pv));
    const pvF = P.parseV3PatchResult(['✓ ZTS        71.33 → 90 (+26.2%) · v3 market @2026-09-25 · MOS 3%  · ⚠ --force เขียนทั้งที่ gate ตก E40 (patch ทำให้ตก) — npm run verify จะไม่ผ่านจนกว่าจะแก้', '⚠ OGE        patch fail (v3): compute throw', '⚠ ICC        fetch fail: HTTP 429', '= KO         v3 quote เก่ากว่า priceDate (2026-09-23 < 2026-09-24) — feed ค้าง ไม่เขียน · flag ที่ค้างคงไว้'].join('\n'), ['ZTS', 'OGE', 'ICC', 'KO']);
    const pvS = P.parseV3PatchResult(['⚠ ZTS: gate ตก (E27,E40) · --strict-gate ไม่เขียน', '❄ OGE        freeze [drift-gt-15pct] 44 → 52 (+18%)', '⚠ AAPL: gate ตก (E27) · --strict-gate ไม่เขียน'].join('\n'), ['ZTS', 'OGE']);
    ok(JSON.stringify(pvS.rejected) === JSON.stringify([{ sym: 'ZTS', reason: 'strict-gate', codes: ['E27', 'E40'] }, { sym: 'OGE', reason: 'drift-gt-15pct' }]) && !pvS.forced.length && !pvS.written.length,
      'v3/preflight (4b fix I-1 · M-1): บรรทัด --strict-gate = rejected [strict-gate] + codes · reason มีตัวเลข (drift-gt-15pct) ไม่ตกเป็น freeze · ไม่นับ AAPL', JSON.stringify(pvS));
    ok(pvF.forced.join() === 'ZTS' && !pvF.written.length && pvF.failed.join() === 'OGE' && pvF.unchanged.join() === 'KO' && !pvF.rejected.length && P.v3Unaccounted(pvF, ['ZTS', 'OGE', 'ICC', 'KO']).join() === 'ICC',
      'v3/preflight (4b): --force เขียนทั้งที่ gate ตก = forced (ไม่ใช่ written) · patch fail (v3): (throw ใน main) = failed · fetch fail = ไม่มีผล (unaccounted)', JSON.stringify(pvF));
  const table = P.renderTable(rows);
  ok(/US1/.test(table) && /10→11/.test(table) && /30d/.test(table) && table.split('\n').length === rows.length + 1, 'renderTable: 1 แถว/flag + หัวตาราง');
  const man = P.manualSteps(rows);
  ok(!/โมเดล/.test(man) && /US2/.test(man) && /US4\[fetch-failed\]/.test(man) && /prep <SYM>/.test(man), 'manualSteps: DELIST · PLUMBING · ขั้นถัดไป');
  ok(man.split('\n').filter((l) => /^\d+\./.test(l)).length <= 5, 'manualSteps: ขั้นที่ต้องทำเอง ≤5 (KPI ระยะ 0)');
  ok(/เปลี่ยนชื่อ/.test(man) && /แท่ง Yahoo ไม่ใช่หลักฐาน/.test(man), 'manualSteps DELIST: เช็คเปลี่ยนชื่อก่อนลบ (THCOM→GST)');
  const manRn = P.manualSteps([{ symbol: 'THCOM', reason: 'ticker-renamed', bucket: 'RENAME', detail: 'ISIN TH0380010Y07 → SET:GST', currency: 'THB', action: 'x', skip: null }]);
  ok(/RENAME THCOM\[ISIN TH0380010Y07 → SET:GST\]/.test(manRn) && /symbol-map/.test(manRn) && /--alive/.test(manRn) && !/DELIST/.test(manRn), 'manualSteps RENAME: พิมพ์ผู้สืบทอด + symbol-map + --alive', manRn);

  // renderTable: คอลัมน์ "ที่มา" ใหม่ — synthetic (age-gt-90d) = "อายุ" · escalated (flip ยกจาก PREPATCH) = ป้าย escalated · ปกติ = "flag"
  const table2 = P.renderTable([
    { symbol: 'AGE1', reason: 'age-gt-90d', synthetic: true, bucket: 'LIGHT', action: 'x', skip: null },
    { symbol: 'ESC1', reason: 'mos-sign-flip', escalated: 'age', bucket: 'LIGHT', action: 'x', skip: null },
    { symbol: 'FLG1', reason: 'drift-gt-15pct', bucket: 'LIGHT', action: 'x', skip: null },
  ]);
  const l2 = table2.split('\n');
  ok(/อายุ/.test(l2.find((l) => l.startsWith('AGE1'))), 'renderTable: คอลัมน์ที่มา = "อายุ" สำหรับแถวสังเคราะห์ age-gt-90d', table2);
  ok(/\bage\b/.test(l2.find((l) => l.startsWith('ESC1'))), 'renderTable: คอลัมน์ที่มา = escalated label สำหรับแถวที่ยกจาก PREPATCH', table2);
  ok(/\bflag\b/.test(l2.find((l) => l.startsWith('FLG1'))), 'renderTable: คอลัมน์ที่มา = "flag" สำหรับแถวปกติ', table2);
}

// ── 6b) preflight: plan/ageQueue — คิวตามอายุ (WS6 ข้อ 3): ใบเกิน 90 วันเข้าคิวเองแม้ราคาไม่ขยับ · ทยอย ageLimit ตัว แก่สุดก่อน · ไม่ซ้ำกับที่ flag อยู่ ──
{
  const P = require('../tools/queue/preflight.js');
  // 6 ใบเกิน 90 วัน (FLAGGED OLD1 OLD2 OLD4 OLD5 OLD3) — ต้องมากกว่า 5 ถึงจะพิสูจน์ว่า default ageLimit ตัดจริง
  const ages = { OLD1: 200, OLD2: 150, OLD3: 95, OLD4: 120, OLD5: 110, MID: 60, FLAGGED: 300 };
  const rows = P.plan([{ symbol: 'FLAGGED', reason: 'drift-gt-15pct' }], '2026-09-12', { ageLimit: 2, lightRule: 'legacy', listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s] });
  const syn = rows.filter((r) => r.synthetic);
  ok(syn.map((r) => r.symbol).join(',') === 'OLD1,OLD2' && syn.every((r) => r.reason === 'age-gt-90d' && r.bucket === 'LIGHT'), 'plan: แถวอายุสังเคราะห์ 2 ตัวแก่สุด (ไม่รวม FLAGGED ที่มี flag อยู่แล้ว · MID ไม่ถึง 90)', syn.map((r) => r.symbol).join(','));
  ok(P.ageQueue('2026-09-12', { listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s] }).length === 6, 'ageQueue: นับทุกใบเกิน 90 วัน (6) ก่อนตัด');
  ok(P.plan([], '2026-09-12', { ageLimit: 0, listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s] }).length === 0, 'plan: --no-age (ageLimit 0) ไม่เพิ่มแถว');
  // ageQueue: แก่สุดก่อนเสมอ (sort desc) — ยืนยันลำดับตรง ไม่ใช่แค่จำนวน
  const aqAll = P.ageQueue('2026-09-12', { listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s] });
  ok(aqAll.map((r) => r.symbol).join(',') === 'FLAGGED,OLD1,OLD2,OLD4,OLD5,OLD3', 'ageQueue: เรียงแก่สุดก่อน (ไม่ตัดที่ ageLimit)', aqAll.map((r) => r.symbol).join(','));
  // plan: ageLimit default (ไม่ใส่ opts.ageLimit) = 5 — มี 6 ใบเข้าเกณฑ์ ⇒ ต้องเห็น "ตัด" จริง (OLD3 อ่อนสุดหลุด)
  const rowsDefault = P.plan([], '2026-09-12', { listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s] });
  const synDefault = rowsDefault.filter((r) => r.synthetic).map((r) => r.symbol);
  ok(synDefault.length === 5, 'plan: ไม่ใส่ ageLimit → default 5 (มี 6 ใบเข้าเกณฑ์ จึงตัดเหลือ 5)', synDefault.join(','));
  ok(synDefault.join(',') === 'FLAGGED,OLD1,OLD2,OLD4,OLD5' && !synDefault.includes('OLD3'), 'plan: ตัวที่ถูกตัดคือใบอ่อนสุด (OLD3 95d)', synDefault.join(','));
}

// ── 6c) preflight: plan — แถวอายุสังเคราะห์ (synthetic) ต้อง "ต่อเนื่อง" flaggedAt ข้ามวัน (open-item #26) ──
//   เดิม plan() ตั้ง flaggedAt: today ให้แถวสังเคราะห์ทุกครั้งไม่ว่าจะเคยเจอมาก่อนหรือไม่ ⇒ preflight ที่รันคนละวัน
//   ในรอบเดียวกัน (ยังไม่ ship) จะได้ flaggedAt ใหม่ทุกวัน ⇒ isNewFlag() เห็นว่า flag "เปลี่ยน" ⇒ upsertRow ล้าง
//   prepAt/postcheck ของรอบเดิมทิ้งทั้งที่ยังไม่มีอะไรเปลี่ยนจริง — กู้คืนได้ด้วย prep <SYM> มือเท่านั้น
{
  const P = require('../tools/queue/preflight.js');
  const ages = { OLD: 200 };
  const opts = (priorStocks) => ({ ageLimit: 5, listReports: () => Object.keys(ages), footerAgeOf: (s) => ages[s], priorStocks });

  // วันแรก: ยังไม่เคยมีสถานะของ OLD ⇒ flaggedAt = วันนี้
  const day1 = P.plan([], '2026-09-01', opts({}));
  const rowDay1 = day1.find((r) => r.symbol === 'OLD');
  ok(rowDay1 && rowDay1.flaggedAt === '2026-09-01', 'plan: แถวอายุครั้งแรก → flaggedAt = วันนี้', JSON.stringify(rowDay1));

  // จำลองว่า prep แล้ว (prepAt ถูกเขียนไว้จริง) แต่ยังไม่ ship
  const stocks = { OLD: P.upsertRow(undefined, rowDay1) };
  stocks.OLD.prepAt = '2026-09-01';

  // วันถัดมา: preflight รันซ้ำในรอบเดียวกัน (OLD ยังไม่ ship) → flaggedAt ต้องคงเดิม ไม่ใช่วันนี้
  const day2 = P.plan([], '2026-09-02', opts(stocks));
  const rowDay2 = day2.find((r) => r.symbol === 'OLD');
  ok(rowDay2 && rowDay2.flaggedAt === '2026-09-01', 'plan: open-item #26 — แถวอายุยังไม่ ship รันข้ามวัน → flaggedAt คงเดิม (ต่อเนื่อง ไม่ใช่วันนี้)', JSON.stringify(rowDay2));
  const merged = P.upsertRow(stocks.OLD, rowDay2);
  ok(merged.prepAt === '2026-09-01', 'plan+upsertRow: open-item #26 — prepAt ของรอบเดิมไม่ถูกล้างทั้งที่ preflight รันข้ามวัน', JSON.stringify(merged));

  // หลัง ship แล้ว (shippedAt ติดมา) แต่ ageQueue ยังคืนตัวนี้อีก (ship ล้ม/footer ยังไม่ขยับ) → ต้องถือเป็นรอบใหม่จริง (flaggedAt = วันนี้)
  const shippedStocks = { OLD: { ...merged, shippedAt: '2026-09-02' } };
  const day3 = P.plan([], '2026-09-03', opts(shippedStocks));
  const rowDay3 = day3.find((r) => r.symbol === 'OLD');
  ok(rowDay3 && rowDay3.flaggedAt === '2026-09-03', 'plan: แถวอายุที่เคย ship ไปแล้วแต่ยังโผล่ใน ageQueue อีก → flaggedAt = วันนี้ (รอบใหม่จริง ไม่ใช่ของค้าง)', JSON.stringify(rowDay3));
}

// ── 7) prep (ส่วนบริสุทธิ์): parseVendor · snapshotDiff · assemblePrompt · hardStock ──
{
  const Pp = require('../tools/queue/prep.js');
  const FX = require('./fixtures');
  const { expandReport } = require('../build.js');
  const { buildCtx } = require('./check-reports.js');
  const RM = require('../tools/report-meta.js');
  const RV = require('../tools/report-values.js');   // item 5 (fix wave part-b): pin prep.js's ยอด/P-BV กับ RV.derive()
  const PREP_OUT = `=== PREP AAPL (UPDATE) — วางทั้ง block ลง {{FUNDAMENTALS}} ===
✅ ราคา 2 แหล่งต่าง 0.12% (≤2%) — ผ่าน
⚠ EPS(TTM) ต่าง 3.4% (>2%) — ขัดกัน

=== FUNDAMENTALS AAPL (US) — 2 แหล่งอิสระสำหรับ cross-verify (SKILL STEP 2) ===
[1] Yahoo quoteSummary (AAPL):
    price=301.5 epsTTM=7.12 epsFwd=8.01 PE=42.3 fwdPE=37.6 divYield=0.35% target=310.5 (n=38) 52wk=223.78–344.57 ROE=150.2%
[2] StockAnalysis (quote/aapl):
    price=301.5 (ณ Sep 10) epsTTM=7.36 PE=41 fwdPE=37.6 div=1.04 (yield=0.35) target=312 (41) 52wk=224–344.6 earnings=Oct 30
Δ ราคา=0.12% · Δ EPS(TTM)=3.4% — เกณฑ์`;
  const v = Pp.parseVendor(PREP_OUT);
  ok(v.epsTTM === 7.36 && v.target === 312 && v.analysts === 41 && v.lo52 === 224 && v.hi52 === 344.6, 'parseVendor: ใช้ StockAnalysis ก่อน', JSON.stringify(v));
  ok(Math.abs(v.divYieldPct - 0.35) < 1e-9 && v.priceWarn === false && v.priceStop === false, 'parseVendor: yield เป็น % · ธง ราคาขัด');
  const vy = Pp.parseVendor(PREP_OUT.replace(/\[2\] StockAnalysis[^\n]*\n[^\n]*\n/, ''));
  ok(vy.epsTTM === 7.12 && vy.analysts === 38 && Math.abs(vy.divYieldPct - 0.35) < 1e-9, 'parseVendor: ไม่มี SA → ถอยไป Yahoo');
  // ★ บล็อกจริงจาก `node tools/prep-stock.js KLAC --update` (12 ก.ย. 69) — คัดลอกมาทั้งบรรทัด:
  //   `fmt()` ของ fetch-fundamentals ปล่อยค่าที่ไม่ใช่ตัวเลขผ่านมาดิบ ๆ ⇒ SA ส่งสตริงแสดงผลรวม
  //   (`$0.92 (0.51%)` · `233.77 (+28.52%) (Buy)`) ไม่ใช่ตัวเลขล้วนอย่างที่ brief เดาไว้
  const REAL = `[1] Yahoo quoteSummary (KLAC):
    price=181.87 epsTTM=3.67 epsFwd=6.71 PE=49.6 fwdPE=27.1 divYield=0.52% target=233.77 (n=26) 52wk=95.5–307.37 ROE=87.5%
[2] StockAnalysis (stocks/KLAC):
    price=181.9 (ณ Sep 11, 2026, 1:14 PM EDT) epsTTM=3.66 PE=48.41 fwdPE=32.48 div=$0.92 (0.51%) target=233.77 (+28.52%) (Buy) 52wk=93.75–307.37 earnings=Oct 28, 2026
    ปันผล reconcile: dps 0.92 ÷ ราคา 181.9 = 0.51% (vendor: Yahoo=0.52%) — ✅ ตรงกับ vendor`;
  const vr = Pp.parseVendor(REAL);
  ok(vr.epsTTM === 3.66 && vr.target === 233.77 && vr.lo52 === 93.75 && vr.hi52 === 307.37 && Math.abs(vr.divYieldPct - 0.51) < 1e-9,
    'parseVendor: รูปแบบ SA จริง (สัญลักษณ์สกุล + วงเล็บต่อท้าย) → ค่ามาจาก SA ไม่ใช่ Yahoo (Yahoo = 3.67/95.5/0.52)', JSON.stringify(vr));
  ok(vr.analysts === 26, 'parseVendor: SA ส่ง (Buy) ไม่ใช่จำนวนนักวิเคราะห์ → analysts ถอยไป n= ของ Yahoo');
  ok(Pp.parseVendor(REAL.replace(/\[1\] Yahoo[^\n]*\n[^\n]*\n/, '')).analysts === null,
    'parseVendor: มีแต่ SA → analysts = null (ห้ามอ่าน (+28.52%) หรือ (Buy) เป็นจำนวน)');
  // ★ yield ที่ต่ำกว่า 0.3% เป็นค่าจริง ไม่ใช่สัดส่วนที่ต้องคูณ 100 — ไม่มีแหล่งไหนส่งสัดส่วนเลย
  //   (Yahoo ผ่าน pct() = `N%` · SA พิมพ์ `(N%)`) · 20/908 ใบมีการ์ดปันผลที่ตัดสินได้และต่ำกว่า 0.3
  const LOWY = REAL.replace('divYield=0.52%', 'divYield=0.26%').replace('(0.51%)', '(0.26%)');
  ok(Pp.parseVendor(LOWY).divYieldPct === 0.26, 'parseVendor: yield 0.26% คงค่า 0.26 (ห้ามคูณ 100)', String(Pp.parseVendor(LOWY).divYieldPct));
  ok(Pp.parseVendor(LOWY.replace(/\[2\] StockAnalysis[^\n]*\n[^\n]*\n/, '')).divYieldPct === 0.26, 'parseVendor: yield 0.26% ทาง Yahoo ก็คงค่า');

  // ★ #7 (GABLE — data-source-traps 6N): fyYears = จำนวนคอลัมน์ตัวเลขจริงในแถว EPS(dil) ของตาราง [3]
  //   ไม่นับ TTM · "-" ไม่ใช่ตัวเลข · ใช้ตัดสินป้าย "P/E เฉลี่ย ~N ปี" ไม่ให้อ้างยาวกว่าอายุหุ้นในตลาด
  ok(Pp.parseVendor('EPS(dil)   5.10  4.80  4.20  -  -').fyYears === 3,
    'parseVendor: fyYears นับตัวเลขในแถว EPS(dil) (ไม่มีหัวตาราง TTM ในข้อความ → ไม่มีคอลัมน์ให้หัก)',
    String(Pp.parseVendor('EPS(dil)   5.10  4.80  4.20  -  -').fyYears));
  // เคสจริง: มีหัวตาราง TTM+FY นำหน้า → คอลัมน์แรกของแถว EPS(dil) เป็น TTM เสมอ (fetch-fundamentals.js:
  // "คอลัมน์เรียงใหม่→เก่า") ⇒ ต้องหักออกก่อนนับ FY — GABLE จริง: TTM + 3 ปีจริง + 2 ปีก่อน IPO (dash)
  const GABLE_TABLE = '[3] งบย้อนหลัง (StockAnalysis /financials) — Revenue/NI/FCF/Shares/Cash/Debt หน่วยล้าน · margin/ROE = %:\n'
    + '                TTM  FY2025  FY2024  FY2023  FY2022  FY2021\n'
    + '    EPS(dil)          5.10    4.80    4.20    3.90       -       -';
  ok(Pp.parseVendor(GABLE_TABLE).fyYears === 3,
    'parseVendor: fyYears หักคอลัมน์ TTM เมื่อหัวตารางมี TTM (เคส GABLE: มีจริง 3 ปี ไม่ใช่ 5)',
    String(Pp.parseVendor(GABLE_TABLE).fyYears));
  ok(Pp.parseVendor('ไม่มีตาราง [3] เลย').fyYears == null, 'parseVendor: ไม่มีแถว EPS(dil) → fyYears null (เทียบไม่ได้ ไม่ใช่ 0)');

  // ★ ระยะ 1 review ข้อ 2: ทางหลักคือบรรทัด "FY ที่มี EPS(dil) จริง: N" ที่ fetch-fundamentals.js พิมพ์เอง (นับจาก
  //   แถวเต็ม ไม่ใช่คอลัมน์ที่ตัดด้วยเพดานพิมพ์ nCol=6) — ต้องชนะทางสำรอง (นับ token บนตารางที่พิมพ์จริง) เสมอ
  const NEW_LINE_TABLE = GABLE_TABLE + '\n    FY ที่มี EPS(dil) จริง: 8';
  ok(Pp.parseVendor(NEW_LINE_TABLE).fyYears === 8,
    '★ parseVendor: มีบรรทัด "FY ที่มี EPS(dil) จริง:" → ใช้ค่านั้น (8) แทนการนับคอลัมน์ที่พิมพ์ (ซึ่งจะได้ 3)',
    String(Pp.parseVendor(NEW_LINE_TABLE).fyYears));
  ok(Pp.parseVendor('ไม่มีบรรทัดใหม่ ไม่มีตาราง').fyYears == null, 'parseVendor: ไม่มีทั้งบรรทัดใหม่และแถว EPS(dil) → null');

  // ★ ระยะ 1 review ข้อ 6: ทางสำรอง (ไม่มีบรรทัดใหม่) ต้องทนหัวตารางที่ป้ายปีงบเพี้ยน (เช่น "FYFY2025" จาก payload
  //   ผิดปกติ) — เดิม regex เข้ม `TTM(?:\s+FY\d{4})+` ไม่แมตช์ป้ายเพี้ยน จึงไม่หักคอลัมน์ TTM ออกทั้งที่หัวตารางมี TTM จริง
  const MANGLED_HEADER = '                TTM  FYFY2025  FYFY2024\n    EPS(dil)     5.10    4.80    4.20';
  ok(Pp.parseVendor(MANGLED_HEADER).fyYears === 2,
    '★ parseVendor: fyYears ทนหัวตารางป้ายเพี้ยน (FYFY2025) — ตรวจแค่ /^\\s*TTM\\b/ ไม่ใช่ทั้งแพตเทิร์น FY\\d{4}',
    String(Pp.parseVendor(MANGLED_HEADER).fyYears));

  // ★ ระยะ 1 review ข้อ 1 (plan gap — Task 21 Step 2): เก็บบรรทัด ⚠ entity mismatch / ⚠ SA market cap /
  //   [2c] ⚠ ลง traps[] — เดิมพิมพ์อยู่ใน FUNDAMENTALS แต่ไม่เคยถูกยกขึ้นเป็นหัวข้อแยกให้ worker เห็นชัด
  const TRAP_TEXT = `[2b] หุ้นคงเหลือ/มูลค่าตลาด (StockAnalysis /statistics/):
    Shares Outstanding=100,000,000 (100.00M)
⚠ entity mismatch? NI[3] ÷ Shares[2b] = 5.00 แต่ EPS(dil)[3] = 3.10 (ต่าง 61%) — กำไรบริษัทเก่า ÷ หุ้นบริษัทใหม่ (ควบรวม) หรือ IPO/dilution ใน TTM — ตรวจงวดก่อนใช้ P/E
⚠ SA market cap 4,200M ≠ หุ้น 100M × ราคา 50 = 5,000M (ต่าง 19%) — SA cap ล้าหลัง quote ของตัวเอง
[2c] forecast (SA /forecast/): FY2026e EPS 5.10 · FY2027e EPS 5.60 — epsFwd 5.62 ตรง FY2027e ⚠ ไม่ใช่ปีงบถัดไป (ปีงบที่ปิดแล้ว = FY2025 ⇒ ถัดไป = FY2026)`;
  const trapVend = Pp.parseVendor(TRAP_TEXT);
  ok(trapVend.traps.length === 3, '★ parseVendor: traps[] เก็บครบ 3 บรรทัด (entity mismatch · SA market cap · [2c] ⚠)', JSON.stringify(trapVend.traps));
  ok(trapVend.traps.every((t) => /^⚠/.test(t) || /^\[2c\]/.test(t)), 'parseVendor: ทุกบรรทัดใน traps[] ขึ้นต้นด้วย ⚠ หรือ [2c]', JSON.stringify(trapVend.traps));
  const cleanVend = Pp.parseVendor(PREP_OUT);
  ok(cleanVend.traps.length === 0, 'parseVendor: ข้อความสะอาด (ไม่มี ⚠ กับดัก) → traps[] ว่าง', JSON.stringify(cleanVend.traps));

  const html = FX.AAPL();
  const ctx = buildCtx(expandReport(html), 'AAPL.html');
  const same = Pp.snapshotDiff(html, ctx, { lo52: null, hi52: null, target: null, divYieldPct: null });
  ok(same.every((s) => !/·\s*vendor/.test(s)), 'snapshotDiff: vendor ไม่มีค่า → ไม่ฟ้องส่วนต่าง');
  // ★ เดิมเทสนี้ผ่านแบบว่างเปล่า: fixture AAPL ใช้ถ้อยคำ "ช่วง 52 สัปดาห์" ⇒ บรรทัด "อ่านกรอบ …"
  //   ตอบได้ทั้งสองเงื่อนไขโดยที่เส้นทางเทียบตัวเลขไม่เคยถูกรันเลย — แยกเป็นข้อ ๆ ที่ยืนยันของจริง
  const far = Pp.snapshotDiff(html, ctx, { lo52: 1, hi52: 2, target: 1, analysts: 9, divYieldPct: 9 });
  ok(far.some((s) => /^เป้านักวิเคราะห์/.test(s)), 'snapshotDiff: เป้าในใบต่างจาก vendor → ฟ้อง (คลาสที่ 4 price-derived-staleness)', far.join(' | '));
  ok(far.some((s) => /^ปันผล %/.test(s)), 'snapshotDiff: ปันผล % ในใบต่างจาก vendor → ฟ้อง', far.join(' | '));
  ok(!far.some((s) => /^P\/BV/.test(s)), 'snapshotDiff: fixture AAPL ไม่มีการ์ด P/BV → ไม่มีแถว P/BV', far.join(' | '));
  // เส้นทางเทียบตัวเลข 52wk ต้องมี html ที่ใช้ถ้อยคำ "กรอบ" จริง (fixture ไม่มี)
  const H52 = 'กรอบ 52 สัปดาห์ $100 – $200<br>';
  ok(Pp.snapshotDiff(H52, { px: 0 }, { lo52: 90, hi52: 220 }).some((s) => /^กรอบ 52 สัปดาห์ ใบ 100–200 · vendor 90–220$/.test(s)),
    'snapshotDiff: 52wk ต่างเกิน 3% → ฟ้องพร้อมตัวเลขทั้งสองฝั่ง', Pp.snapshotDiff(H52, { px: 0 }, { lo52: 90, hi52: 220 }).join(' | '));
  ok(!Pp.snapshotDiff(H52, { px: 0 }, { lo52: 100.5, hi52: 199 }).some((s) => /52 สัปดาห์/.test(s)),
    'snapshotDiff: 52wk ต่าง ≤3% → ไม่ฟ้อง (ไม่กวน worker)', Pp.snapshotDiff(H52, { px: 0 }, { lo52: 100.5, hi52: 199 }).join(' | '));

  // ตัวคั่นของ "กรอบ 52 สัปดาห์" ในคลังมีหลายแบบ — regex เดิมรับแค่ en dash (719/908 ใบ) แล้วอีก 77 ใบ
  // ตกไปบรรทัด "อ่านไม่ได้" ทั้งที่มีเลขให้เทียบ · ทุกเคสข้างล่างคัดจากรายงานจริง (A · EOG · CPF)
  const V52 = { lo52: 1, hi52: 2, target: null, divYieldPct: null };
  for (const [why, frag] of [
    ['en dash', 'กรอบ 52 สัปดาห์ $68.42 – $94.66<br>'],
    ['สแลช', 'กรอบ 52 สัปดาห์ $108.35 / $160.27<br>'],
    ['&ndash;', 'กรอบ 52 สัปดาห์ $101.59 &ndash; $151.87<br>'],
    ['วงเล็บครอบ + บาท', 'กรอบ 52 สัปดาห์ (฿18.10–24.70)<br>'],
  ]) ok(Pp.snapshotDiff(frag, { px: 0 }, V52).some((s) => /·\s*vendor/.test(s)), `snapshotDiff: อ่านกรอบ 52 สัปดาห์ได้ (${why})`, Pp.snapshotDiff(frag, { px: 0 }, V52).join(' | '));

  // pbvPlan คืน [{label, items:[{shown}]}] — ถ้าอ่าน pb[0].shown จะได้ undefined แล้วพิมพ์ "P/BV ใบ undefinedx" ใส่ prompt worker
  const noPbv = Pp.snapshotDiff(FX.AAPL(), ctx, { lo52: null, hi52: null, target: null, divYieldPct: null });
  ok(!noPbv.some((s) => /undefined/.test(s)), 'snapshotDiff: ไม่มีคำว่า undefined หลุดเข้า prompt', noPbv.join(' | '));

  // ★ ระยะ 2 ส่วน B (Task 6): บนใบ v2 ตัวเลข (เป้า/ปันผล/P-BV) ไม่อยู่ใน HTML แล้ว — อยู่ใน report-data.values —
  //   snapshotDiff ต้องแยกทางด้วย RV.isV2() แล้วอ่าน values ตรง ๆ แทน DV.targetCells/yieldPlan/pbvPlan ·
  //   ข้อความฟ้องต้องขึ้นต้น "values.<key>" ให้ worker รู้ว่าต้องแก้ด้วย apply-edits --set — brief ให้ตัวอย่างไว้เป๊ะ:
  //   values.analystTgt 205 vs vendor 220 → ต้องได้บรรทัด "values.analystTgt 205 → 220"
  const V2_SNAP_HTML = `<!DOCTYPE html>
<html><head>
<script type="application/json" id="stock-meta">
{"symbol":"TST2","currency":"USD","price":100,"fairValue":120,"mos":16.7,"upside":20,"pe":10,"dividendYield":2,"roe":8}
</script>
<script type="application/json" id="report-data">
{
  "v": 2,
  "fv": 120,
  "values": { "px": 100, "priceDate": "2026-09-01", "dateEra": "BE", "chgSuffix": "รอบปี", "analystTgt": 205, "dps": 1, "bvps": 40 },
  "theme": { "accent": "#000000" },
  "chart": { "data": [["ม.ค.26", 90], ["ก.ย.26", 100]], "min": 80, "max": 140, "grid": [100, 120], "currency": "$", "highlight": [0, 1] },
  "gauge": { "min": 80, "max": 140 }
}
</script>
</head><body></body></html>
`;
  const v2Far = Pp.snapshotDiff(V2_SNAP_HTML, null, { lo52: null, hi52: null, target: 220, divYieldPct: 9, analysts: null });
  ok(v2Far.includes('values.analystTgt 205 → 220'), '★ snapshotDiff v2: values.analystTgt ต่างจาก vendor → ฟ้องด้วยชื่อคีย์ "values.<key>" (ตัวอย่างตาม brief เป๊ะ)', v2Far.join(' | '));
  ok(v2Far.some((s) => /^values\.dps 1 →/.test(s)), 'snapshotDiff v2: ปันผล % จาก values.dps/px ต่างจาก vendor → ฟ้องด้วย values.dps (แทน yieldPlan)', v2Far.join(' | '));
  ok(v2Far.some((s) => /^values\.bvps 40 →/.test(s)), 'snapshotDiff v2: มี values.bvps → เตือนให้ตรวจ P/BV เอง (vendor ไม่ส่งค่านี้ในบล็อก แทน pbvPlan)', v2Far.join(' | '));
  ok(v2Far.every((s) => !/^เป้านักวิเคราะห์/.test(s) && !/^ปันผล %/.test(s) && !/^P\/BV ใบ/.test(s)), 'snapshotDiff v2: ไม่ใช้ข้อความรูปแบบ v1 (targetCells/yieldPlan/pbvPlan อ่าน HTML) อีกต่อไป', v2Far.join(' | '));

  const v2Same = Pp.snapshotDiff(V2_SNAP_HTML, null, { lo52: null, hi52: null, target: 205, divYieldPct: 1, analysts: null });
  ok(!v2Same.some((s) => /^values\.analystTgt/.test(s)) && !v2Same.some((s) => /^values\.dps/.test(s)), 'snapshotDiff v2: values ตรงกับ vendor (ในเกณฑ์) → ไม่ฟ้อง analystTgt/dps', v2Same.join(' | '));

  // ★★ ข้อ 5 (Part B fix wave, 12 ก.ย. 2569): snapshotDiff() จงใจคัดลอกสูตรปันผล%/P-BV ของ RV.derive()
  //   (tools/queue/prep.js:140-145 · เหตุผลอยู่ในคอมเมนต์ตรงนั้น) แทนการเรียก RV.derive() ตรง ๆ — pin ทั้งสองตัวไว้
  //   ด้วยกันที่นี่ (2 ชุดข้อมูลอิสระ) กัน derive() เปลี่ยนสูตร/ปัดเศษแล้ว prep.js หลุดตามไม่ทันแบบเงียบ ๆ
  //   (บทเรียนเดียวกับ median-multiples.js ที่ 26 ใบเคยได้ค่าผิดจาก controller-tool เอง — memory data-source-traps)
  {
    const rd2 = RM.readReportData(V2_SNAP_HTML).data, sm2 = RM.readStockMeta(V2_SNAP_HTML);
    const d2 = RV.derive(rd2, sm2);
    ok(v2Far.some((s) => s === `values.dps 1 → ปันผล % ใบ ${d2.yield.toFixed(2)} · vendor 9`), '★ pin: ปันผล % ที่ snapshotDiff พิมพ์ (px=100/dps=1) ตรงกับ RV.derive().yield เป๊ะ', v2Far.join(' | '));
    ok(v2Far.some((s) => s === `values.bvps 40 → P/BV ${d2.pbv.toFixed(2)}x — ตรวจกับ BVPS/ราคาใน FUNDAMENTALS เอง (vendor ไม่ส่งค่านี้ในบล็อก)`), '★ pin: P/BV ที่ snapshotDiff พิมพ์ (px=100/bvps=40) ตรงกับ RV.derive().pbv เป๊ะ', v2Far.join(' | '));

    // ชุดข้อมูลที่สอง (px/dps/bvps ต่างชุด) — กันบังเอิญตรงกันแค่คู่เดียว
    const V2_SNAP_HTML2 = `<!DOCTYPE html>
<html><head>
<script type="application/json" id="stock-meta">
{"symbol":"TST3","currency":"USD","price":250,"fairValue":300,"mos":16.7,"upside":20,"pe":10,"dividendYield":1.5,"roe":8}
</script>
<script type="application/json" id="report-data">
{
  "v": 2,
  "fv": 300,
  "values": { "px": 250, "priceDate": "2026-09-01", "dateEra": "BE", "chgSuffix": "รอบปี", "analystTgt": 280, "dps": 3.75, "bvps": 61.2 },
  "theme": { "accent": "#000000" },
  "chart": { "data": [["ม.ค.26", 230], ["ก.ย.26", 250]], "min": 200, "max": 320, "grid": [250, 280], "currency": "$", "highlight": [0, 1] },
  "gauge": { "min": 200, "max": 320 }
}
</script>
</head><body></body></html>
`;
    const v2Far2 = Pp.snapshotDiff(V2_SNAP_HTML2, null, { lo52: null, hi52: null, target: null, divYieldPct: 9, analysts: null });
    const rd3 = RM.readReportData(V2_SNAP_HTML2).data, sm3 = RM.readStockMeta(V2_SNAP_HTML2);
    const d3 = RV.derive(rd3, sm3);
    ok(v2Far2.some((s) => s === `values.dps 3.75 → ปันผล % ใบ ${d3.yield.toFixed(2)} · vendor 9`), '★ pin (ชุดที่ 2): ปันผล % ที่ snapshotDiff พิมพ์ (px=250/dps=3.75) ตรงกับ RV.derive().yield เป๊ะ', v2Far2.join(' | '));
    ok(v2Far2.some((s) => s === `values.bvps 61.2 → P/BV ${d3.pbv.toFixed(2)}x — ตรวจกับ BVPS/ราคาใน FUNDAMENTALS เอง (vendor ไม่ส่งค่านี้ในบล็อก)`), '★ pin (ชุดที่ 2): P/BV ที่ snapshotDiff พิมพ์ (px=250/bvps=61.2) ตรงกับ RV.derive().pbv เป๊ะ', v2Far2.join(' | '));
  }

  const tpl = fs.readFileSync(path.join(ROOT, '_template', 'agent-prompt.md'), 'utf8');
  const p = Pp.assemblePrompt(tpl, { SYMBOL: 'AAPL', MARKET: 'US', MODE: 'UPDATE-LIGHT', WORKTREE: '/wt', CURRENT_TAGS: 'consumer-tech', MEDIANS: '=== ตัวคูณมัธยฐานย้อนหลัง: AAPL ===\n  ★ มัธยฐาน 28.0x', FUNDAMENTALS: PREP_OUT }, Pp.extraBlock({ lightRule: 'legacy', sym: 'AAPL', mode: 'UPDATE-LIGHT', prePatched: '2026-09-11', oldPrice: 297.21, price: 301.5, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 3.66, snap: ['เป้า ใบ 300 · vendor 312'], medWarn: [], hard: false, hardWhy: '' }));
  // ★ ตรวจ token ค้างบน prompt ที่ "ถอดบล็อก FUNDAMENTALS ออกแล้ว" — ตัว prep-stock เองพิมพ์คำว่า
  //   `{{FUNDAMENTALS}}` ในหัวบล็อก ("วางทั้ง block ลง {{FUNDAMENTALS}}") ⇒ ข้อความที่ถูกแทน *เข้าไป*
  //   มี `{{…}}` ติดมาโดยชอบธรรม · assemblePrompt จึงตรวจ token กับ template ไม่ใช่ผลลัพธ์ (Step 5 ก็ว่า
  //   "ไม่มี {{ ค้าง *นอก* บล็อก FUNDAMENTALS/BRAND")
  const pOutside = p.split(PREP_OUT).join('');
  ok(!/\{\{(SYMBOL|MARKET|MODE|WORKTREE|CURRENT_TAGS|MEDIANS|FUNDAMENTALS)\}\}/.test(pOutside), 'assemblePrompt: แทนครบ 7 token');
  // VERBATIM ({{AI_MODEL}}) ผ่านไปถึง worker ไม่ถูกแทน/ไม่ throw — ตรวจบน template จำลอง เพราะ agent-prompt.md
  // ถอดประโยค "NEW = เติม {{AI_MODEL}} ในโครง" ออกแล้วใน Plan 2c-i (ใบใหม่เป็น v3 · ป้ายรุ่น = meta.aiModel)
  const pVerb = Pp.assemblePrompt('intro\n---\n{{SYMBOL}} {{MARKET}} {{MODE}} {{WORKTREE}} {{CURRENT_TAGS}} {{MEDIANS}} {{FUNDAMENTALS}} {{AI_MODEL}}',
    { SYMBOL: 'X', MARKET: 'US', MODE: 'UPDATE', WORKTREE: '/w', CURRENT_TAGS: '', MEDIANS: 'm', FUNDAMENTALS: 'f' }, '');
  ok(/\{\{AI_MODEL\}\}/.test(pVerb), 'assemblePrompt: คง {{AI_MODEL}} (VERBATIM) ให้ worker เติม');
  ok(/บันทึกจาก runbook/.test(p) && /ห้ามรัน update-prices ซ้ำ/.test(p) && /ยกระดับเป็น UPDATE เต็ม/.test(p) && /เป้า ใบ 300/.test(p) && /ห้ามเขียน tags\.json/.test(p), 'assemblePrompt: บล็อกท้าย = ราคา patch แล้ว · EPS screen · snapshot · ข้อห้าม');
  // ★ ส่วนเหนือเส้น --- ของ template พูดกับ controller และพิมพ์ token ใน backtick ⇒ ถ้าไม่ตัดก่อนแทน
  //   บล็อกใหญ่สุดสองก้อนจะถูกแปะซ้ำในย่อหน้านั้นด้วย (วัดจริง: FUNDAMENTALS ×2 · MEDIANS ×2 · 144 บรรทัด)
  ok(p.split('=== FUNDAMENTALS').length === 2, 'assemblePrompt: บล็อก FUNDAMENTALS อยู่ในใบเดียว 1 ครั้ง (ไม่ซ้ำในย่อหน้า intro)', `พบ ${p.split('=== FUNDAMENTALS').length - 1} ครั้ง`);
  // MEDIANS วัดจาก "ค่าที่แทนเข้าไป" ไม่ใช่ชื่อบล็อกดิบ ๆ — ตัว template เองมีคำว่า `=== ตัวคูณมัธยฐานย้อนหลัง`
  // อยู่แล้ว 2 ที่โดยตั้งใจ (บรรทัด 24 อ้างถึงในข้อห้ามสมอตาย · บรรทัด 42 เป็นหัว section ที่ครอบ {{MEDIANS}})
  ok(p.split('★ มัธยฐาน 28.0x').length === 2, 'assemblePrompt: ค่า MEDIANS ถูกแทนที่เดียว (ไม่ซ้ำในย่อหน้า intro)', `พบ ${p.split('★ มัธยฐาน 28.0x').length - 1} ครั้ง`);
  ok(!/Controller ใช้แม่แบบนี้/.test(p) && /^วิเคราะห์หุ้น \*\*AAPL\*\*/.test(p), 'assemblePrompt: ตัดคำอธิบายสำหรับ controller ออก — prompt เริ่มที่ "วิเคราะห์หุ้น"');
  let threw = false; try { Pp.assemblePrompt(tpl, { SYMBOL: 'X' }, ''); } catch (_) { threw = true; }
  ok(threw, 'assemblePrompt: ขาด token → throw (ไม่ส่ง prompt ที่มี {{…}} ค้าง)');
  const ALLV = { SYMBOL: 'X', MARKET: 'US', MODE: 'UPDATE', WORKTREE: '/w', CURRENT_TAGS: '', MEDIANS: 'm', FUNDAMENTALS: 'f' };
  let noSep = false; try { Pp.assemblePrompt('ไม่มีเส้นคั่น {{SYMBOL}}', ALLV, ''); } catch (e) { noSep = /ไม่มีเส้นคั่น ---/.test(e.message); }
  ok(noSep, 'assemblePrompt: template ไม่มีเส้น --- → throw (ไม่เดาว่าส่วนไหนเป็นของ worker)');
  // token ที่หายไปใต้ --- = ค่าที่เตรียมมาถูกทิ้งเงียบ ๆ (เช่นมีแต่ในย่อหน้า intro ที่เพิ่งตัดทิ้ง)
  let miss = false;
  try { Pp.assemblePrompt('intro\n---\n{{SYMBOL}} {{MARKET}} {{MODE}} {{CURRENT_TAGS}} {{MEDIANS}} {{FUNDAMENTALS}}', ALLV, ''); }
  catch (e) { miss = /ไม่มี \{\{WORKTREE\}\} ในส่วน worker/.test(e.message); }
  ok(miss, 'assemblePrompt: ส่วน worker ขาด {{WORKTREE}} → throw (ค่าที่เตรียมไว้ห้ามหายเงียบ)');

  // EPS screen > 2% ต้องเปลี่ยนโหมดจริง ไม่ใช่เตือนอย่างเดียว — ไม่งั้นหัว prompt ({{MODE}}) กับบล็อกท้ายขัดกัน
  const esc = Pp.extraBlock({ lightRule: 'legacy', sym: 'A', mode: 'UPDATE', escalated: true, prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 3.66, snap: [], medWarn: [], hard: false, hardWhy: '' });
  ok(/ยกระดับจาก UPDATE-LIGHT เป็น UPDATE เต็ม/.test(esc) && /โหมดในหัว prompt เปลี่ยนแล้ว/.test(esc), 'extraBlock: escalated → บอกว่าโหมดในหัว prompt เปลี่ยนแล้ว', esc);
  const noEsc = Pp.extraBlock({ lightRule: 'legacy', sym: 'A', mode: 'UPDATE-LIGHT', escalated: false, prePatched: null, baseEPS: 7.3, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '' });
  ok(!/ยกระดับ/.test(noEsc) && /FV เดิมยืนได้/.test(noEsc), 'extraBlock: EPS screen ≤2% → ไม่มีคำว่ายกระดับ', noEsc);

  // #7: prompt ต้องบอก worker ว่ามี EPS จริงกี่ปี ก่อนเขียนป้าย "P/E เฉลี่ย ~N ปี"
  const fy3 = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '', fyYears: 3 });
  ok(/FY ที่มี EPS จริง: 3 ปี — ป้าย "P\/E เฉลี่ย ~M ปี" ห้ามเกิน 3/.test(fy3), 'extraBlock: fyYears=3 → บรรทัดเตือนป้าย P/E เฉลี่ย', fy3);
  const fyNone = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '', fyYears: null });
  ok(!/FY ที่มี EPS จริง/.test(fyNone), 'extraBlock: fyYears ไม่รู้ (null) → ไม่พิมพ์บรรทัดเดา', fyNone);

  // ★ ระยะ 1 review ข้อ 1 (plan gap): extraBlock ต้องพิมพ์หัวข้อ "กับดักที่ prep พบ" + bullet ต่อกับดัก เมื่อมี traps
  const withTraps = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '', traps: ['⚠ entity mismatch? …', '⚠ SA market cap …'] });
  ok(/กับดักที่ prep พบ \(ต้องจัดการก่อนเขียนเลข\)/.test(withTraps) && withTraps.includes('⚠ entity mismatch? …') && withTraps.includes('⚠ SA market cap …'),
    '★ extraBlock: traps ไม่ว่าง → พิมพ์หัวข้อ + bullet ต่อกับดักครบ', withTraps);
  const noTraps = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '', traps: [] });
  ok(!/กับดักที่ prep พบ/.test(noTraps), 'extraBlock: traps ว่าง → ไม่พิมพ์หัวข้อ', noTraps);
  const untraps = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', prePatched: null, baseEPS: 7.1, epsTTM: 7.36, epsScreen: 0.8, snap: [], medWarn: [], hard: false, hardWhy: '' });
  ok(!/กับดักที่ prep พบ/.test(untraps), 'extraBlock: ไม่ส่ง traps เลย → ไม่พิมพ์หัวข้อ (back-compat กับ call site เก่า)', untraps);

  ok(Pp.hardStock({ bucket: 'FULL' }, ctx, v).hard === true, 'hardStock: suspect-split/bad-chart = ยาก');
  ok(Pp.hardStock({ bucket: 'LIGHT' }, { baseEPS: -1.2 }, v).hard === true && /pre-profit/.test(Pp.hardStock({ bucket: 'LIGHT' }, { baseEPS: -1.2 }, v).why), 'hardStock: EPS ฐาน ≤ 0 = pre-profit = ยาก');
  ok(Pp.hardStock({ bucket: 'LIGHT' }, ctx, v).hard === false, 'hardStock: LIGHT ปกติ = ไม่ยาก (effort medium)');
}

// ── 8) postcheck (ส่วนบริสุทธิ์): ราคาเก่าค้างในเนื้อความ · pe null เมื่อขาดทุน · footer วันนี้/พ.ศ. ──
{
  const Pc = require('../tools/queue/postcheck.js');
  const html = '<p>ราคาปัจจุบัน $297.21 ยังถูก</p>\n<script id="stock-meta">{"price":297.21}</script>\n<p>เป้า $320</p>\n<p>จากจุดเข้า $297</p>';
  const hits = Pc.findOldPrice(html, 297.21);
  ok(hits.length === 2 && hits[0].line === 1 && hits[1].line === 4, 'findOldPrice: จับทั้งทศนิยมและจำนวนเต็ม · ข้ามบล็อก stock-meta', JSON.stringify(hits));
  ok(Pc.findOldPrice(html, null).length === 0, 'findOldPrice: ไม่มีราคาเดิม → ว่าง');
  const subDollar = Pc.findOldPrice('$1 เกณฑ์ Nasdaq\n$1.51 เงินสดต่อหุ้น\n$0.669 คนละราคา\n$0.66 ราคาเดิม', 0.66);
  ok(subDollar.length === 1 && subDollar[0].line === 4, 'findOldPrice: ราคาเดิมต่ำกว่าหนึ่งดอลลาร์ไม่จับ $1 หรือเศษส่วนที่ยาวกว่า', JSON.stringify(subDollar));
  const ctxLoss = { aiModel: 'Claude Sonnet 5', baseEPS: -0.5, sm: { ok: true, data: { pe: 12, roe: 4.1 } } };
  const m1 = Pc.checkMeta(ctxLoss, { iso: '2026-09-11', era: 'BE' }, '2026-09-11');
  ok(m1.some((s) => /stock-meta\.pe/.test(s)), 'checkMeta: EPS ≤ 0 แต่ pe ไม่ null → issue', m1.join('|'));
  const m2 = Pc.checkMeta({ aiModel: 'Claude Sonnet 5', baseEPS: 5, sm: { ok: true, data: { pe: 20, roe: 10 } } }, { iso: '2026-09-10', era: 'CE' }, '2026-09-11');
  ok(m2.some((s) => /footer.*ไม่ใช่วันนี้/.test(s)) && m2.some((s) => /ค\.ศ\./.test(s)), 'checkMeta: footer ไม่ใช่วันนี้ · ค.ศ.', m2.join('|'));
  ok(Pc.checkMeta({ aiModel: 'Claude Opus 5', baseEPS: 5, sm: { ok: true, data: { pe: 20, roe: 10 } } }, { iso: '2026-09-11', era: 'BE' }, '2026-09-11').length === 0, 'checkMeta: ทุกอย่างตรง → ว่าง');

  // #7 (GABLE): checkFyYears — ป้าย "P/E เฉลี่ย ~N ปี" (f55 ของ manifest) ต้องไม่เกินจำนวน FY ที่มี EPS จริง
  ok(/P\/E เฉลี่ย ~5 ปี.*GABLE/.test(Pc.checkFyYears(5, 3)), 'checkFyYears: f55=5 > fyYears=3 → ฟ้อง (เคส GABLE)', Pc.checkFyYears(5, 3));
  ok(Pc.checkFyYears(3, 3) === null, 'checkFyYears: f55=3 == fyYears=3 → ไม่ฟ้อง (พอดี ไม่ใช่เกิน)');
  ok(Pc.checkFyYears(2, 3) === null, 'checkFyYears: f55=2 < fyYears=3 → ไม่ฟ้อง');
  ok(Pc.checkFyYears(null, 3) === null, 'checkFyYears: ไม่มีการ์ด (f55 null) → เทียบไม่ได้ ไม่ฟ้อง');
  ok(Pc.checkFyYears(5, null) === null, 'checkFyYears: ไม่รู้ fyYears (prep ยังไม่ได้บันทึก) → เทียบไม่ได้ ไม่ฟ้อง');
}

// ── 9) ship (ส่วนบริสุทธิ์): commit message ตาม CLAUDE.md §5 (1 commit = 1 หุ้น · add/update · trailer ตามป้ายในใบ) ──
{
  const Sh = require('../tools/queue/ship.js');
  ok(Sh.commitMessage('AAPL', { mode: 'UPDATE-LIGHT' }, { mos: 3.9 }) === 'analyze: update AAPL — UPDATE-LIGHT (MOS +3.9%)', 'commitMessage: update + MOS');
  ok(Sh.commitMessage('NEWCO', { mode: 'NEW' }, { mos: -12 }) === 'analyze: add NEWCO — NEW (MOS −12%)', 'commitMessage: NEW = add · เครื่องหมายลบ');
  ok(Sh.commitMessage('X', {}, null) === 'analyze: update X — UPDATE', 'commitMessage: ไม่มี mos/mode → ค่าตั้งต้น');
  ok(Sh.commitMessage('OGE', { mode: 'NEW' }, { mos: -27.524244 }) === 'analyze: add OGE — NEW (MOS −27.5%)', 'commitMessage: v3 compute().sm.mos เต็มความละเอียด → ปัด 1 ตำแหน่ง (v2 ≤1dp ไม่เปลี่ยน)');
  ok(/analyze: update|analyze: add/.test(Sh.commitMessage('A', { mode: 'UPDATE' }, {})) && Sh.STOCK_FILES('A').includes('reports/A.html') && !Sh.STOCK_FILES('A').includes('-A'), 'STOCK_FILES: รายการไฟล์ที่ add ชัดเจน (ไม่ใช่ git add -A)');
}
// ── 10) dispatcher: usage เมื่อไม่มีคำสั่ง · exit 1 ──
{
  const sh = require('../tools/queue/sh.js');
  const r = sh.run('node', ['tools/queue.js']);
  ok(r.code === 1 && /preflight/.test(r.err) && /postcheck/.test(r.err) && /ship/.test(r.err), 'queue.js: ไม่มีคำสั่ง → usage + exit 1');
  const r2 = sh.run('node', ['tools/queue.js', 'status']);
  ok(r2.code === 0 && /ยังไม่เริ่ม|push แล้ว/.test(r2.out), 'queue.js status: รันได้บน state ว่าง');
}

// ── 11) ship: prepatchBlockers (ส่วนบริสุทธิ์) — กัน `ship --prepatch` กวาดงานที่ worker วิเคราะห์ใหม่แล้วไปเป็น commit "price: …" ──
{
  const Sh = require('../tools/queue/ship.js');
  const { blocked, unreadable } = Sh.prepatchBlockers([
    { path: 'reports/NEWCO.html', untracked: true, headFooterISO: null, workFooterISO: '2026-09-12' },
    { path: 'reports/AAPL.html', untracked: false, headFooterISO: '2026-09-01', workFooterISO: '2026-09-12' },
    { path: 'reports/KLAC.html', untracked: false, headFooterISO: '2026-09-10', workFooterISO: '2026-09-10' },
    { path: 'reports/ASYM.html', untracked: false, headFooterISO: null, workFooterISO: '2026-09-12' },
    { path: 'reports/DARK.html', untracked: false, headFooterISO: null, workFooterISO: null },
  ]);
  ok(blocked.includes('NEWCO'), 'prepatchBlockers: ไฟล์ใหม่ (untracked) = worker เขียนใหม่ → กัน', blocked.join(','));
  ok(blocked.includes('AAPL'), 'prepatchBlockers: footer ขยับจาก HEAD = วิเคราะห์ใหม่แล้ว → กัน', blocked.join(','));
  ok(!blocked.includes('KLAC'), 'prepatchBlockers: footer เดิม + tracked = pre-patch ราคาล้วน → ผ่าน', blocked.join(','));
  ok(blocked.includes('ASYM'), 'prepatchBlockers: อ่าน footer ได้ข้างเดียว (HEAD parse ไม่ออก) = สงสัย → กัน', blocked.join(','));
  ok(!blocked.includes('DARK') && unreadable.includes('DARK'), 'prepatchBlockers: อ่าน footer ไม่ได้ทั้งสองข้าง = ไม่กัน แต่ขึ้น unreadable ให้คนตรวจเอง', JSON.stringify({ blocked, unreadable }));
  ok(blocked.length === 3, 'prepatchBlockers: กันเฉพาะ 3 ตัวที่เข้าเงื่อนไข ไม่กวาดตัวที่ไม่เข้าข่าย', blocked.join(','));
}

// ── 11b) ship: parsePorcelain (ส่วนบริสุทธิ์) — path ปลายทางของ rename · A/?? = ไฟล์ใหม่ (เข้า prepatchBlockers เป็น untracked) ──
{
  const Sh = require('../tools/queue/ship.js');
  const rows = Sh.parsePorcelain([
    ' M reports/A.html',
    '?? reports/B.html',
    'A  reports/C.html',
    'R  reports/OLD.html -> reports/NEW.html',
  ].join('\n'));
  ok(rows.length === 4, 'parsePorcelain: 4 แถว', JSON.stringify(rows));
  ok(rows[0].path === 'reports/A.html' && rows[0].isNew === false, 'parsePorcelain: " M" = แก้ไข tracked ไม่ใช่ไฟล์ใหม่', JSON.stringify(rows[0]));
  ok(rows[1].path === 'reports/B.html' && rows[1].isNew === true, 'parsePorcelain: "??" = untracked → ไฟล์ใหม่', JSON.stringify(rows[1]));
  ok(rows[2].path === 'reports/C.html' && rows[2].isNew === true, 'parsePorcelain: "A " = เพิ่งถูก add → ไฟล์ใหม่', JSON.stringify(rows[2]));
  ok(rows[3].path === 'reports/NEW.html' && rows[3].isNew === false, 'parsePorcelain: rename ใช้ path ปลายทาง (หลัง " -> ")', JSON.stringify(rows[3]));
}

// ── 12) ship: status — bucket ไม่ซ้อนกัน (postcheck:'review' ไม่มี bucket ต้องขึ้นบรรทัดเดียว ไม่ใช่ทั้ง review และ other[undefined]) ──
{
  const S3 = require('../tools/queue/state.js');
  const Sh3 = require('../tools/queue/ship.js');
  S3.update('REVIEWME', { postcheck: 'review' });   // ไม่มี bucket เลย — ก่อนแก้เคยขึ้นทั้ง "postcheck ต้องดู" และ "ไม่ใช้ agent/ข้าม" พร้อมกัน
  S3.update('GATEFAIL', { bucket: 'LIGHT', prePatchRejected: '2026-09-12' });   // pre-patch แล้ว gate ตก คืนไฟล์แล้ว — ก่อนแก้ตกไปอยู่ "ยังไม่เริ่ม" เหมือนรอ spawn worker
  S3.update('FLIPONLY', { bucket: 'PREPATCH' });                                   // flip ในย่าน (ข้อ D) — ไม่มี worker ให้รอ และไม่ใช่ "ข้าม" ⇒ บรรทัดของตัวเอง
  S3.update('FLIPDONE', { bucket: 'PREPATCH', prepatchShippedAt: '2026-09-12' });   // PREPATCH ที่ push แล้ว = จบงานของมัน ต้องนับใน X/Y
  S3.update('FLIPFAIL', { bucket: 'PREPATCH', prePatchRejected: '2026-09-12' });    // PREPATCH ที่ gate ตก ต้องคงป้ายเหตุผลไว้ ไม่หายเข้าไปในบรรทัด PREPATCH
  const lines = [];
  const orig = console.log;
  console.log = (s) => lines.push(String(s));
  try { Sh3.status(); } finally { console.log = orig; }
  const out = lines.join('\n');
  ok(!/\[undefined\]/.test(out), 'status: ไม่มี [undefined] หลุดมาในบรรทัดไหน', out);
  ok(lines.filter((l) => l.includes('REVIEWME')).length === 1, 'status: postcheck review ไม่มี bucket → ขึ้นบรรทัดเดียว (bucket ไม่ซ้อน)', out);
  ok(lines.length === 9, 'status: พิมพ์ 9 บรรทัด (เพิ่มบรรทัด "pre-patch อย่างเดียว" — ข้อ D)', String(lines.length));
  ok(/^pre-patch อย่างเดียว \(ไม่ส่ง LLM\)/.test(lines[7]) && /^pre-patch push แล้ว/.test(lines[8]), 'status: บรรทัด PREPATCH อยู่ก่อนบรรทัดสุดท้าย (pre-patch push แล้ว)', lines.slice(7).join(' | '));
  const flipLine = lines[7];
  ok(/FLIPONLY/.test(flipLine) && /FLIPDONE✓/.test(flipLine) && !/FLIPFAIL/.test(flipLine), 'status: PREPATCH ขึ้นบรรทัดตัวเอง · push แล้วติด ✓ · gate ตกไม่อยู่บรรทัดนี้', flipLine);
  ok(lines.filter((l) => l.includes('FLIPONLY')).length === 1, 'status: PREPATCH ไม่ซ้อนกับ "ยังไม่เริ่ม"/"ไม่ใช้ agent/ข้าม"', out);
  ok(/· 1\/\d+$/.test(lines[0]), 'status: ตัวนับ X/Y นับ PREPATCH ที่ push แล้วด้วย (FLIPDONE)', lines[0]);
  ok(lines.filter((l) => l.includes('GATEFAIL')).length === 1, 'status: prePatchRejected ขึ้นบรรทัดเดียว (ไม่ซ้อนกับ "ยังไม่เริ่ม")', out);
  const otherLine = lines.find((l) => /^ไม่ใช้ agent\/ข้าม/.test(l)) || '';
  ok(/GATEFAIL\[gate ตกหลัง pre-patch\]/.test(otherLine), 'status: prePatchRejected อยู่ใต้ "ไม่ใช้ agent/ข้าม" พร้อมป้ายเหตุผล', otherLine);
  ok(/FLIPFAIL\[gate ตกหลัง pre-patch\]/.test(otherLine) && lines.filter((l) => l.includes('FLIPFAIL')).length === 1, 'status: PREPATCH ที่ gate ตกหลัง pre-patch คงป้ายเหตุผลใต้ "ไม่ใช้ agent/ข้าม" บรรทัดเดียว', otherLine);
  ok(!(lines.find((l) => /^ยังไม่เริ่ม/.test(l)) || '').includes('GATEFAIL'), 'status: ใบที่ gate ตกหลัง pre-patch ไม่ถูกนับว่ารอ spawn worker', lines.find((l) => /^ยังไม่เริ่ม/.test(l)));
}

// ── 12c) ship: `ship --prepatch` ต้องปิด issue เองเมื่อรอบนั้นไม่มีแถวต้องส่ง LLM (ข้อ D — flip ล้วนไม่มี ship <SYM> ตามมา) ──
//   ยิงเฉพาะส่วนตัดสินใจ: shipPrepatch() เต็มใบเรียก npm run build / preserve-dates / npm run verify / git push จึงรันในเทสไม่ได้
{
  const Sh = require('../tools/queue/ship.js');
  let n = 0;
  const spy = () => { n++; };
  const quiet = (fn) => { const orig = console.log; console.log = () => {}; try { return fn(); } finally { console.log = orig; } };
  const onlyFlip = quiet(() => Sh.closeIssueIfNoLlmRows({ A: { bucket: 'PREPATCH' }, B: { bucket: 'PREPATCH', prepatchShippedAt: '2026-09-12' } }, spy));
  ok(onlyFlip === true && n === 1, 'closeIssueIfNoLlmRows: รอบที่มีแต่ PREPATCH → ปิด issue ตรงนี้', String(n));
  const withLight = quiet(() => Sh.closeIssueIfNoLlmRows({ A: { bucket: 'PREPATCH' }, C: { bucket: 'LIGHT' } }, spy));
  ok(withLight === false && n === 1, 'closeIssueIfNoLlmRows: ยังมี LIGHT ที่ยังไม่ ship → ไม่ปิด (ปิดตอน ship <SYM> ตัวสุดท้าย)', String(n));
  const doneOrSkipped = quiet(() => Sh.closeIssueIfNoLlmRows({ C: { bucket: 'LIGHT', shippedAt: '2026-09-12' }, D: { bucket: 'FULL', skip: 'สด ≤7 วัน (footer)' }, E: { bucket: 'DELIST' } }, spy));
  ok(doneOrSkipped === true && n === 2, 'closeIssueIfNoLlmRows: LIGHT ที่ ship แล้ว · FULL ที่ข้าม · DELIST ไม่นับเป็นงานค้าง → ปิด', String(n));
  ok(quiet(() => Sh.closeIssueIfNoLlmRows({}, spy)) === true && n === 3, 'closeIssueIfNoLlmRows: state ว่าง → ปิด', String(n));
  // C1 (carried จาก Task 13 review): PREPATCH ที่ gate ตกหลัง pre-patch (prePatchRejected) ยังต้องแก้เอง — ห้ามปิด issue ทั้งที่แถวนี้ยังค้าง
  const flipGateFail = quiet(() => Sh.closeIssueIfNoLlmRows({ A: { bucket: 'PREPATCH', prePatchRejected: '2026-09-12' } }, spy));
  ok(flipGateFail === false && n === 3, 'closeIssueIfNoLlmRows: PREPATCH row ที่ prePatchRejected → นับเป็นงานค้าง ไม่ปิด issue (C1)', String(n));
}

// ── 12b) ship: commitArgs — commit ต้องจำกัดด้วย pathspec ไม่งั้น deletion ที่ stage ไว้ (git rm ตอน DELIST) หลุดเข้า commit (re-review) ──
{
  const Sh = require('../tools/queue/ship.js');
  const a = Sh.commitArgs('price: x', ['reports/A.html', 'reports.json']);
  ok(a.join(' ') === ['commit', '-q', '-m', 'price: x', '--', 'reports/A.html', 'reports.json'].join(' '), 'commitArgs: commit -q -m <msg> -- <ไฟล์…>', JSON.stringify(a));
  ok(a[4] === '--' && a.slice(5).join(',') === 'reports/A.html,reports.json', 'commitArgs: มี "--" คั่นก่อนรายชื่อไฟล์เสมอ (ข้อความขึ้นต้นด้วย - ก็ไม่กลายเป็น flag)', JSON.stringify(a));
  ok(Sh.commitArgs('m', []).slice(-1)[0] === '--', 'commitArgs: ไม่มีไฟล์เลย → ยังมี "--" ปิดท้าย (commit จะไม่กวาด index)', JSON.stringify(Sh.commitArgs('m', [])));
}

// ── 13) preflight: parseGateFailures — --force ข้าม quarantine ของ cron ⇒ ต้องยิง gate เองแล้วคืนไฟล์ใบที่ตก (final review 1) ──
{
  const P = require('../tools/queue/preflight.js');
  const OUT = [
    '🔍 ตรวจคุณภาพรายงาน 2 ไฟล์ (reports/)',
    '',
    '✓ AAA.html      43/43 ผ่าน',
    '✗ BBB.html      41/43 ผ่าน — 2 ปัญหา',
    '    ✗ [E15] ราคา: ราคาในใบไม่ตรง stock-meta',
    '    ✗ [E41] การ์ด P/E: ค้าง',
    '',
    'สรุป: 1/2 ไฟล์ผ่าน • error 2 • warning 0',
  ].join('\n');
  const f = P.parseGateFailures(OUT);
  ok(f.join(',') === 'BBB', 'parseGateFailures: เอาเฉพาะบรรทัดสรุปต่อไฟล์ ไม่นับบรรทัดรายละเอียด E-code ที่ย่อหน้า', f.join(','));
  ok(P.parseGateFailures('✓ AAA.html      43/43 ผ่าน').length === 0, 'parseGateFailures: ผ่านหมด → ไม่มีใบที่ต้องคืนไฟล์');
  ok(P.parseGateFailures('✗ ZTS.json 3/5 ผ่าน — 2 ปัญหา\n    ✗ [E51] …').join(',') === 'ZTS', 'parseGateFailures (4b): ใบ v3 .json ก็ถูกจับ');
  // แถวที่โดนคืนไฟล์ต้องโผล่ในขั้นที่ต้องทำเอง (คลาสเดียวกับ REJECTED — แก้ใบเอง ไม่ spawn agent) โดยยังคุมเพดาน ≤5
  const rows = [
    { symbol: 'US1', reason: 'mos-sign-flip', bucket: 'LIGHT', currency: 'USD', action: 'x', skip: null, prePatchRejected: '2026-09-12' },
    { symbol: 'US4', reason: 'fetch-failed', bucket: 'PLUMBING', currency: 'USD', action: 'x', skip: null },
    { symbol: 'US2', reason: 'not-on-exchange', bucket: 'DELIST', currency: 'USD', action: 'x', skip: null },
  ];
  const man = P.manualSteps(rows);
  ok(/US1\[gate ตกหลัง pre-patch\]/.test(man), 'manualSteps: แถวที่ pre-patch แล้ว gate ตก ขึ้นป้าย [gate ตกหลัง pre-patch]', man);
  ok(/US4\[fetch-failed\]/.test(man), 'manualSteps: PLUMBING ยังใช้ reason เดิมเป็นป้าย', man);
  ok(man.split('\n').filter((l) => /^\d+\./.test(l)).length <= 5, 'manualSteps: รวม prePatchRejected แล้วยัง ≤5 ขั้น (KPI ระยะ 0)', man);
}

// ── 14) ship: ไฟล์ที่ลบ (DELIST) ต้องไม่ถูกกวาดเข้า commit "price: …" (final review 3) ──
{
  const Sh = require('../tools/queue/ship.js');
  const rows = Sh.parsePorcelain([' D reports/X.html', 'D  reports/Y.html', ' M reports/A.html', '?? reports/B.html'].join('\n'));
  ok(rows[0].path === 'reports/X.html' && rows[0].isNew === false && rows[0].deleted === true, 'parsePorcelain: " D" = ลบไฟล์ (unstaged)', JSON.stringify(rows[0]));
  ok(rows[1].deleted === true, 'parsePorcelain: "D " = ลบไฟล์ (staged)', JSON.stringify(rows[1]));
  ok(rows[2].deleted === false && rows[3].deleted === false, 'parsePorcelain: แก้ไข/ไฟล์ใหม่ ไม่ใช่ไฟล์ที่ลบ', JSON.stringify(rows.slice(2)));
  const { candidates, deleted } = Sh.prepatchCandidates(rows);
  ok(deleted.map((e) => e.path).join(',') === 'reports/X.html,reports/Y.html', 'prepatchCandidates: แยกไฟล์ที่ลบออกมา', JSON.stringify(deleted));
  ok(candidates.map((e) => e.path).join(',') === 'reports/A.html,reports/B.html', 'prepatchCandidates: เหลือเฉพาะใบที่ยังมีไฟล์ (เข้า changed/git add)', JSON.stringify(candidates));
  // ไฟล์ที่ลบเข้า prepatchBlockers ไม่ได้ — อ่าน footer ทั้งสองข้างไม่ได้ จะกลายเป็น unreadable ปลอมทุกใบ
  const b = Sh.prepatchBlockers(candidates.map((e) => ({ path: e.path, untracked: e.isNew, headFooterISO: '2026-09-10', workFooterISO: '2026-09-10' })));
  ok(!b.unreadable.length && b.blocked.join(',') === 'B', 'prepatchBlockers: ไม่เคยได้รับไฟล์ที่ลบ (ไม่มี unreadable ปลอม)', JSON.stringify(b));
}

// ── 14b) ship: pendingCommitFor — stage ว่างเพราะ commit ไปแล้วแต่ push ล้ม ≠ worker ไม่ได้เขียนไฟล์ (final review 5) ──
{
  const Sh = require('../tools/queue/ship.js');
  const log = 'analyze: update KLAC — UPDATE-LIGHT (MOS +3.2%)\nchore: อื่น ๆ';
  ok(Sh.pendingCommitFor('KLAC', log) === true, 'pendingCommitFor: เจอ commit ของหุ้นตัวนี้ที่ยังไม่ push → รันซ้ำ = push ต่อ');
  ok(Sh.pendingCommitFor('LRCX', log) === false, 'pendingCommitFor: หุ้นตัวอื่นใน log ไม่นับ');
  ok(Sh.pendingCommitFor('KLA', log) === false, 'pendingCommitFor: \\b กัน prefix ชนกัน (KLA ≠ KLAC)');
  ok(Sh.pendingCommitFor('NEWCO', 'analyze: add NEWCO — NEW (MOS −12%)') === true, 'pendingCommitFor: โหมด NEW ใช้ "add"');
  ok(Sh.pendingCommitFor('BRK.B', 'analyze: update BRK.B — UPDATE') === true && Sh.pendingCommitFor('BRKXB', 'analyze: update BRK.B — UPDATE') === false, 'pendingCommitFor: escape จุดใน ticker (BRK.B ไม่ใช่ wildcard)');
  ok(Sh.pendingCommitFor('KLAC', '') === false && Sh.pendingCommitFor('KLAC', null) === false, 'pendingCommitFor: log ว่าง/null → false');
}

// ── 15) dispatcher: ship <SYM> + --prepatch พร้อมกัน = พิมพ์ผิด ห้ามเดาให้ (final review · ต้องตกก่อนเข้า ship.js) ──
{
  const sh = require('../tools/queue/sh.js');
  const r = sh.run('node', ['tools/queue.js', 'ship', 'AAA', '--prepatch']);
  ok(r.code === 1 && /อย่างใดอย่างหนึ่ง/.test(r.err), 'queue.js ship: <SYM> + --prepatch → exit 1 + บอกให้เลือกอย่างเดียว', (r.err || r.out).slice(0, 200));
  ok(!/verify|git add/.test(r.out), 'queue.js ship: ตกก่อนเข้า ship path จริง (ไม่มีร่องรอย verify/git add)', r.out.slice(0, 200));
}

// ── 16) prep extraBlock: ยังไม่ pre-patch ต้องบอกด้วยว่าตลาดเปิดอยู่ไหม (--force ข้าม guard intraday เอง) ──
{
  const Pp = require('../tools/queue/prep.js');
  const base = { sym: 'AAA', mode: 'UPDATE', escalated: false, oldPrice: 10, price: 11, baseEPS: 1, epsTTM: 1, epsScreen: 0, snap: [], medWarn: [], hard: false };
  const openTxt = Pp.extraBlock({ ...base, prePatched: null, marketOpen: true });
  ok(/ใช้ราคาปิดรอบล่าสุด/.test(openTxt) && /update-prices.js --write --force --closed AAA/.test(openTxt), 'extraBlock: ยังไม่ patch + ตลาดเปิด → ใช้ราคาปิด', openTxt.split('\n')[1]);
  const closedTxt = Pp.extraBlock({ ...base, prePatched: null, marketOpen: false });
  ok(/ตลาดปิดแล้ว รันได้/.test(closedTxt) && !/intraday/.test(closedTxt), 'extraBlock: ยังไม่ patch + ตลาดปิด → รันได้', closedTxt.split('\n')[1]);
  const patched = Pp.extraBlock({ ...base, prePatched: '2026-09-12', marketOpen: true });
  ok(/ห้ามรัน update-prices ซ้ำ/.test(patched) && !/intraday/.test(patched), 'extraBlock: patch แล้ว → ห้ามรันซ้ำ ไม่ต้องพูดถึงตลาด', patched.split('\n')[1]);
}

// ── 17) prep: checkNotPrepatch (ส่วนบริสุทธิ์) — C2 (carried จาก Task 13 review): ปฏิเสธ prep <SYM> บนแถว PREPATCH
//   ก่อนยิง network ใด ๆ (flip ในย่าน ไม่ต้องส่ง LLM — ship --prepatch จบแล้ว) ──
{
  const Pp = require('../tools/queue/prep.js');
  let threw = null;
  try { Pp.checkNotPrepatch('FLIP1', { bucket: 'PREPATCH' }); } catch (e) { threw = e; }
  ok(threw && /FLIP1 เป็น PREPATCH/.test(threw.message) && /ship --prepatch/.test(threw.message), 'checkNotPrepatch: แถว PREPATCH → throw ข้อความชัดเจน (C2)', threw && threw.message);
  let noThrow = true;
  try { Pp.checkNotPrepatch('LIGHT1', { bucket: 'LIGHT' }); } catch (e) { noThrow = false; }
  ok(noThrow, 'checkNotPrepatch: แถว LIGHT ไม่ถูกปฏิเสธ');
  let noThrowEmpty = true;
  try { Pp.checkNotPrepatch('NEWCO', {}); } catch (e) { noThrowEmpty = false; }
  ok(noThrowEmpty, 'checkNotPrepatch: ไม่มี record เลย (หุ้นใหม่) → ไม่ถูกปฏิเสธ');
}

// ── 18) state: .queue อยู่ที่ checkout หลัก (open-item #22 — worktree ใหม่ทุก session ทำให้รอบหาย) ──
{
  const S = require('../tools/queue/state.js');
  ok(S.resolveQueueDir({ QUEUE_DIR: '/x/q' }, '/a/b/.git') === '/x/q', 'resolveQueueDir: QUEUE_DIR ชนะ');
  ok(S.resolveQueueDir({}, '/a/b/.git') === path.join('/a/b', '.queue'), 'resolveQueueDir: git-common-dir absolute → <หลัก>/.queue');
  ok(S.resolveQueueDir({}, '.git') === path.join(ROOT, '.queue'), 'resolveQueueDir: checkout หลักเอง (.git relative) → ROOT/.queue');
  ok(S.resolveQueueDir({}, '') === path.join(ROOT, '.queue') && S.resolveQueueDir({}, null) === path.join(ROOT, '.queue'), 'resolveQueueDir: ไม่มี git → ROOT/.queue');
}

// ── 19) CLI nits (ledger ระยะ 0): --flag=value · --tags ต้องมีค่า · trailer ไม่เดา ──
{
  const sh = require('../tools/queue/sh.js');
  const r1 = sh.run('node', ['tools/queue.js', 'prep']);                     // ไม่มี SYM → usage
  ok(r1.code !== 0 && /ใช้: npm run queue/.test(r1.out + r1.err), 'queue.js: prep ไม่มี SYM → usage');
  const r2 = sh.run('node', ['tools/queue.js', 'ship', 'AAPL', '--tags']);
  ok(r2.code !== 0 && /--tags ต้องมีค่า/.test(r2.out + r2.err), 'queue.js: --tags ไม่มีค่า → error ชัด (ไม่ใช่ garbage)');
  const r3 = sh.run('node', ['tools/queue.js', 'ship', 'AAPL', '--tags', '--force']);
  ok(r3.code !== 0 && /--tags ต้องมีค่า/.test(r3.out + r3.err), 'queue.js: --tags ตามด้วย flag → error');
  const A = require('../tools/queue/args.js');
  const p1 = A.parseArgs(['prep', 'AAPL', '--mode=UPDATE', '--tags', 'a b']);
  ok(p1.val('--mode') === 'UPDATE', 'parseArgs: --flag=value รองรับ');
  ok(p1.val('--tags') === 'a b', 'parseArgs: --flag value (เว้นวรรค 2 ตัว) รองรับ');
  ok(p1.cmd === 'prep' && p1.sym === 'AAPL', 'parseArgs: cmd/sym ถูก');
  let valThrew = null; try { A.parseArgs(['ship', 'AAPL', '--tags']).val('--tags'); } catch (e) { valThrew = e.message; }
  ok(/--tags ต้องมีค่า/.test(valThrew || ''), 'parseArgs: val() ไม่มีค่าตามหลัง → throw');
  let valThrew2 = null; try { A.parseArgs(['ship', 'AAPL', '--tags', '--force']).val('--tags'); } catch (e) { valThrew2 = e.message; }
  ok(/--tags ต้องมีค่า/.test(valThrew2 || ''), 'parseArgs: val() ตามด้วย flag อื่น → throw');
}

// ── 19b) dispatcher: --age N / --age=N / --no-age ยังใช้ได้หลังย้ายไป args.js (Task 14 ไม่พัง)
//   ทดสอบ parseArgs ตรง ๆ (ไม่ผ่าน CLI จริง) — `preflight` ยิง git pull เสมอ ทดสอบผ่าน sh.run ไม่ได้ (ดู brief Task 16) ──
{
  const A = require('../tools/queue/args.js');
  let a = A.parseArgs(['preflight', '--age', '5']);
  ok((a.val('--age') != null ? +a.val('--age') : null) === 5, 'parseArgs: --age N (เว้นวรรค)');
  a = A.parseArgs(['preflight', '--age=5']);
  ok((a.val('--age') != null ? +a.val('--age') : null) === 5, 'parseArgs: --age=5 (เท่ากับ)');
  a = A.parseArgs(['preflight', '--no-age']);
  ok(a.has('--no-age') === true, 'parseArgs: --no-age (boolean flag)');
  a = A.parseArgs(['preflight', '--allow-dirty', '--no-patch']);
  ok(a.has('--allow-dirty') === true && a.has('--no-patch') === true, 'parseArgs: boolean flag หลายตัวพร้อมกัน (--allow-dirty · --no-patch)');
}

// ── 19c) preflight: earningsAfterOf จากปฏิทินงบ (Task 17 · WS6 ข้อ 2)
//   ★ ส่วนบริสุทธิ์ — ฉีดปฏิทิน + ตัวอ่านรายงานเอง (ห้ามแตะ reports/ จริงตามหัวไฟล์นี้) ──
{
  const P = require('../tools/queue/preflight.js');
  // ★ ใช้ชื่อที่ไม่มีใน reports/ (แบบเดียวกับบล็อก 6b) — plan() อ่าน stock-meta จากดิสก์ถ้าไฟล์มีจริง
  const cal = { symbols: { XAAA: { last: '2026-07-30', next: '2026-10-29' }, XBBB: { last: '2026-07-30', next: null }, XCCC: { last: null, next: null } } };
  const html = {
    XAAA: '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>',      // วิเคราะห์ก่อนงบออก
    XBBB: '<footer>ข้อมูล ณ 5 ส.ค. 2569</footer>',      // วิเคราะห์หลังงบออก
    XCCC: '<footer>ข้อมูล ณ 1 ม.ค. 2569</footer>',
    NOFOOT: '<footer>ไม่มีวันที่ในฟุตเตอร์</footer>',
  };
  const f = P.earningsAfterOfWith(cal, (s) => html[s] || null);
  ok(f('XAAA') === true, 'earningsAfterOf: footer เก่ากว่าวันงบล่าสุด → true (ยก flip เป็น LIGHT)');
  ok(f('XBBB') === false, 'earningsAfterOf: footer ใหม่กว่าวันงบล่าสุด → false');
  ok(f('XCCC') === null, 'earningsAfterOf: ยังไม่มี last (ปฏิทินรอบแรก) → null = นโยบายอายุอย่างเดียว');
  ok(f('NOPE') === null, 'earningsAfterOf: ไม่มีใน symbols → null');
  ok(P.earningsAfterOfWith({ symbols: {} }, () => null)('XAAA') === null && P.earningsAfterOfWith(null, () => null)('XAAA') === null, 'earningsAfterOf: ไม่มีปฏิทินเลย → null ทุกตัว (ระบบเดินได้เหมือนเดิม)');
  ok(P.earningsAfterOfWith(cal, () => null)('XAAA') === null, 'earningsAfterOf: อ่านรายงานไม่ได้ → null ไม่ใช่ false');
  ok(P.earningsAfterOfWith({ symbols: { NOFOOT: { last: '2026-07-30' } } }, (s) => html[s])('NOFOOT') === null, 'earningsAfterOf: footer ไม่มีวันที่ → null');
  // ต่อกับ triage จริง: flip + งบออกหลังวิเคราะห์ → LIGHT/earnings (plan ส่งตัวนี้เข้า triage ตรง ๆ)
  const rows = P.plan([{ symbol: 'XAAA', reason: 'mos-sign-flip' }], '2026-09-12',
    { ageLimit: 0, lightRule: 'legacy', footerAgeOf: () => 3, earningsAfterOf: f });
  ok(rows[0].bucket === 'LIGHT' && rows[0].escalated === 'earnings', 'plan: ส่ง earningsAfterOf เข้า triage แล้ว flip ถูกยกเป็น LIGHT');
}

// ── 19d) ship: postcheckGuard ผูกกับขอบเขตรอบ ──
{
  const Q = require('../tools/queue/ship.js');
  // open-item #27: guard postcheck ของ shipStock ต้องผูกกับขอบเขตรอบ (roundStart) — postcheck:'pass' ที่ค้างจาก
  // รอบก่อน (flaggedAt เก่ากว่า startedAt ของรอบนี้) ต้องไม่พา ship <SYM> commit ได้โดยไม่สั่ง postcheck ใหม่
  ok(Q.postcheckGuard('AAPL', { postcheck: null }, '2026-09-10') != null, 'postcheckGuard: ไม่เคย postcheck → ปฏิเสธ');
  ok(Q.postcheckGuard('AAPL', { postcheck: 'review' }, '2026-09-10') != null, 'postcheckGuard: postcheck=review → ปฏิเสธ');
  ok(Q.postcheckGuard('AAPL', { postcheck: 'pass', flaggedAt: '2026-09-12' }, '2026-09-10') === null, 'postcheckGuard: postcheck=pass ของรอบนี้ (flaggedAt ≥ startedAt) → ผ่าน');
  {
    const stale = Q.postcheckGuard('AAPL', { postcheck: 'pass', flaggedAt: '2026-09-01' }, '2026-09-10');
    ok(stale != null && /ค้างจากรอบก่อน/.test(stale) && /postcheck ผ่านแล้ว/.test(stale) && /--force/.test(stale), 'postcheckGuard: open-item #27 — postcheck=pass แต่ flaggedAt เก่ากว่า startedAt (ค้างจากรอบก่อน) → ปฏิเสธ ไม่ใช่ผ่านเงียบ ๆ', String(stale));
  }
  ok(Q.postcheckGuard('AAPL', { postcheck: 'pass', flaggedAt: '2026-09-01' }, null) === null, 'postcheckGuard: ไม่รู้ startedAt (state เก่า/เทส) → นับด้วยเสมอ เหมือน S.inRound');
  ok(Q.postcheckGuard('AAPL', { postcheck: 'pass' }, '2026-09-10') === null, 'postcheckGuard: แถวไม่มี flaggedAt เลย (ของเก่าก่อนมีฟีเจอร์รอบ) → นับด้วยเสมอ');
  // รีวิว Task 10 F1: guard ต้องตัดสินจาก "postcheck ถูกสั่งในรอบนี้ไหม" (postcheckAt) ไม่ใช่ "flag เป็นของรอบนี้ไหม" (flaggedAt)
  // เคสจริงที่เจอบ่อยขึ้นหลัง #26: แถวอายุสังเคราะห์คง flaggedAt เดิมไว้ ⇒ พอ flag จริงเปิดรอบใหม่ แถวนั้นหลุดรอบถาวร
  // แต่ postcheck วันนี้ในรอบนี้จริง ๆ — เดิมยังถูกปฏิเสธ และข้อความสั่งให้ "postcheck ใหม่" ซึ่งแก้ไม่ได้ (postcheck ไม่แตะ flaggedAt) ⇒ เหลือแค่ --force
  ok(Q.postcheckGuard('OLD', { postcheck: 'pass', flaggedAt: '2026-09-01', postcheckAt: '2026-09-05' }, '2026-09-05') === null,
    'postcheckGuard: F1 — flaggedAt เก่ากว่ารอบ แต่ postcheckAt เป็นของรอบนี้ (≥ startedAt) → ผ่าน (postcheck สดจริง ไม่ใช่ค้าง)');
  ok(Q.postcheckGuard('OLD', { postcheck: 'pass', flaggedAt: '2026-09-01', postcheckAt: '2026-09-08' }, '2026-09-05') === null,
    'postcheckGuard: F1 — postcheckAt ใหม่กว่า startedAt → ผ่าน');
  {
    // เคสที่ #27 ตั้งใจบล็อกจริง ๆ ต้องยังถูกบล็อกเหมือนเดิม: postcheck ค้างจากรอบก่อน (postcheckAt เก่ากว่า startedAt ด้วย)
    const stale2 = Q.postcheckGuard('OLD', { postcheck: 'pass', flaggedAt: '2026-09-01', postcheckAt: '2026-09-02' }, '2026-09-05');
    ok(stale2 != null && /ค้างจากรอบก่อน/.test(stale2) && /--force/.test(stale2),
      'postcheckGuard: F1 — postcheckAt เก่ากว่า startedAt ด้วย (ค้างจากรอบก่อนจริง) → ยังปฏิเสธเหมือนเดิม', String(stale2));
  }
}

// ── 19e) parseArgs: --flag= (ค่าว่าง) ต้องล้มเหมือนไม่ใส่ค่า (C2 · carried) ──
{
  const A = require('../tools/queue/args.js');
  for (const argv of [['ship', 'AAPL', '--tags='], ['prep', 'AAPL', '--mode=']]) {
    const flag = argv[2].slice(0, -1);
    let threw = null;
    try { A.parseArgs(argv).val(flag); } catch (e) { threw = e.message; }
    ok(threw === `${flag} ต้องมีค่า`, `parseArgs: ${flag}= (ค่าว่าง) → error เดียวกับไม่ใส่ค่า`, String(threw));
  }
  ok(A.parseArgs(['ship', 'AAPL', '--message= ']).val('--message') === ' ', 'parseArgs: ค่าที่เป็นช่องว่างจริง ๆ ยังผ่าน (ไม่ trim ให้)');
  // boolean flag ที่พิมพ์มาพร้อมค่า: เดิมแตกเป็น ['--force','true'] แล้ว 'true' กลายเป็น positional ตัวแรก ⇒ ship หุ้นชื่อ "TRUE"
  let boolThrew = null, parsedBool = null;
  try { parsedBool = A.parseArgs(['ship', '--force=true', 'AAPL']); } catch (e) { boolThrew = e.message; }
  ok(boolThrew === '--force ไม่รับค่า' && parsedBool === null, "parseArgs: ship --force=true AAPL → throw '--force ไม่รับค่า' (ไม่ใช่ sym = 'TRUE')", String(boolThrew) + ' · sym=' + (parsedBool && parsedBool.sym));
  const okForce = A.parseArgs(['ship', 'AAPL', '--force']);
  ok(okForce.has('--force') === true && okForce.sym === 'AAPL', 'parseArgs: --force แบบ boolean ปกติยังใช้ได้เหมือนเดิม', okForce.sym);
}

// ── 19f) รอบของคิว (Task 21) — state อยู่ข้ามรอบ (Task 15) ⇒ ฟิลด์ "ของรอบ" ต้องไม่ข้ามรอบไปด้วย ──
//   นิยามรอบใหม่อยู่ในหัว roundStart() ของ tools/queue/preflight.js
{
  const P = require('../tools/queue/preflight.js');
  const Sh = require('../tools/queue/ship.js');

  // roundStart — flag จริงที่ใหม่กว่า startedAt เดิม = รอบใหม่ · เอา flaggedAt ที่เก่าสุดในกลุ่มนั้น
  ok(P.roundStart([{ flaggedAt: '2026-09-12' }, { flaggedAt: '2026-09-11' }], '2026-09-05', '2026-09-12') === '2026-09-11', 'roundStart: flag ใหม่หลายวัน → startedAt = วันเก่าสุดในกลุ่มที่ใหม่กว่าเดิม', String(P.roundStart([{ flaggedAt: '2026-09-12' }, { flaggedAt: '2026-09-11' }], '2026-09-05', '2026-09-12')));
  ok(P.roundStart([{ flaggedAt: '2026-09-01' }, { flaggedAt: '2026-09-05' }], '2026-09-05', '2026-09-12') === '2026-09-05', 'roundStart: ไม่มี flag ใหม่กว่า startedAt → รอบเดิม');
  ok(P.roundStart([{ flaggedAt: '2026-09-12', synthetic: true }], '2026-09-05', '2026-09-12') === '2026-09-05', 'roundStart: แถวอายุ (synthetic) ไม่ใช่ flag → ไม่เปิดรอบใหม่ (ไม่งั้นรอบรีเซ็ตเองทุกวัน)');
  ok(P.roundStart([], null, '2026-09-12') === '2026-09-12', 'roundStart: ยังไม่เคยมีรอบและไม่มี flag → วันนี้');

  // (i) LIGHT ที่ ship ไปแล้วรอบก่อน แล้วโดน flag ใหม่ → กลับมาเป็นงานค้าง (ไม่งั้น ship --prepatch ปิด issue · status นับว่า push แล้ว · ship <SYM> ผ่าน guard)
  const shipped = { reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-01', oldPrice: 10, currency: 'USD', prePatched: '2026-09-01', prepAt: '2026-09-01', mode: 'UPDATE-LIGHT', postcheck: 'pass', postcheckAt: '2026-09-02', shippedAt: '2026-09-02' };
  const again = P.upsertRow(shipped, { symbol: 'X', reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-12', oldPrice: 12, currency: 'USD', footerAge: 40, skip: null });
  ok(!again.shippedAt && !again.postcheck && !again.postcheckAt && !again.prepAt && !again.mode && !again.prePatched && !again.prepatchShippedAt && !again.prePatchRejected, 'upsertRow: flag ใหม่บนแถวที่ ship แล้ว → ล้างฟิลด์ของรอบก่อนครบชุด (กลับเป็นงานค้าง)', JSON.stringify(again));
  ok(again.flaggedAt === '2026-09-12' && again.oldPrice === 12 && again.bucket === 'LIGHT' && again.reason === 'drift-gt-15pct', 'upsertRow: ค่าที่ preflight เป็นเจ้าของถูกเขียนทับด้วยของรอบใหม่', JSON.stringify(again));

  // flag เดิม = preflight รันซ้ำในรอบเดียวกัน → ห้ามล้าง (ไม่งั้น ship <SYM> ตายที่ guard postcheck)
  const inflight = { reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-12', prepAt: '2026-09-12', mode: 'UPDATE-LIGHT', postcheck: 'pass' };
  const same = P.upsertRow(inflight, { symbol: 'X', reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-12', oldPrice: 10, currency: 'USD', footerAge: 40, skip: null });
  ok(same.postcheck === 'pass' && same.prepAt === '2026-09-12', 'upsertRow: flag เดิม (รัน preflight ซ้ำในรอบเดียวกัน) → คงงานที่ทำไปแล้ว', JSON.stringify(same));
  const synSame = P.upsertRow({ reason: 'age-gt-90d', bucket: 'LIGHT', flaggedAt: '2026-09-12', prepAt: '2026-09-12' }, { symbol: 'A', reason: 'age-gt-90d', synthetic: true, bucket: 'LIGHT', flaggedAt: '2026-09-12', oldPrice: null, currency: null, footerAge: 200, skip: null });
  ok(synSame.prepAt === '2026-09-12', 'upsertRow: แถวอายุของวันเดียวกัน → ไม่ล้าง prepAt', JSON.stringify(synSame));
  const synNew = P.upsertRow({ reason: 'age-gt-90d', bucket: 'LIGHT', flaggedAt: '2026-09-11', prepAt: '2026-09-11' }, { symbol: 'A', reason: 'age-gt-90d', synthetic: true, bucket: 'LIGHT', flaggedAt: '2026-09-12', oldPrice: null, currency: null, footerAge: 200, skip: null });
  ok(!synNew.prepAt, 'upsertRow: แถวอายุของวันใหม่ → ล้างของรอบก่อน', JSON.stringify(synNew));
  // ship ไปแล้วแต่ flag เดิมยังอยู่ใน price-flags.json (cron ยังไม่รันใหม่) — preflight ซ้ำในรอบเดิมห้ามล้าง shippedAt ไม่งั้นตัวนับ X/Y ถอยหลัง
  const shippedSameRound = P.upsertRow({ reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-12', postcheck: 'pass', shippedAt: '2026-09-12' }, { symbol: 'X', reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-12', oldPrice: 10, currency: 'USD', footerAge: 0, skip: 'สด ≤7 วัน (footer)' });
  ok(shippedSameRound.shippedAt === '2026-09-12', 'upsertRow: ship แล้วแต่ flag เดิม (รอบเดียวกัน) → คง shippedAt ไว้', JSON.stringify(shippedSameRound));

  // (ii) prePatchRejected ของรอบก่อน — pre-patch รอบนี้ผ่าน gate ต้องถูกลบ ไม่ใช่ค้างบล็อกการปิด issue ตลอดไป
  const st = { OKSYM: { bucket: 'LIGHT', prePatchRejected: '2026-09-01' }, BADSYM: { bucket: 'LIGHT' } };
  P.applyGateResult(st, ['OKSYM', 'BADSYM'], ['BADSYM'], '2026-09-12');
  ok(st.OKSYM.prePatchRejected === undefined && st.OKSYM.prePatched === '2026-09-12', 'applyGateResult: ผ่าน gate → ประทับ prePatched + ล้าง prePatchRejected ของรอบก่อน', JSON.stringify(st.OKSYM));
  ok(st.BADSYM.prePatchRejected === '2026-09-12' && !st.BADSYM.prePatched, 'applyGateResult: ตก gate → ประทับ prePatchRejected อย่างเดียว', JSON.stringify(st.BADSYM));

  // (iii) closeIssueIfNoLlmRows มองเฉพาะแถวของรอบนี้
  let n = 0;
  const spy = () => { n++; };
  const quiet = (fn) => { const orig = console.log; console.log = () => {}; try { return fn(); } finally { console.log = orig; } };
  const oldRound = quiet(() => Sh.closeIssueIfNoLlmRows({ OLDLIGHT: { bucket: 'LIGHT', flaggedAt: '2026-09-01' }, FLIP: { bucket: 'PREPATCH', flaggedAt: '2026-09-12' } }, spy, '2026-09-10'));
  ok(oldRound === true && n === 1, 'closeIssueIfNoLlmRows: LIGHT ค้างจากรอบก่อน (flaggedAt < startedAt) ไม่บล็อก issue ของรอบนี้', String(n));
  const thisRound = quiet(() => Sh.closeIssueIfNoLlmRows({ NEWLIGHT: { bucket: 'LIGHT', flaggedAt: '2026-09-12' } }, spy, '2026-09-10'));
  ok(thisRound === false && n === 1, 'closeIssueIfNoLlmRows: LIGHT ของรอบนี้ยังบล็อกตามเดิม', String(n));
  const noStart = quiet(() => Sh.closeIssueIfNoLlmRows({ OLDLIGHT: { bucket: 'LIGHT', flaggedAt: '2026-09-01' } }, spy, null));
  ok(noStart === false && n === 1, 'closeIssueIfNoLlmRows: ไม่รู้ startedAt (state เก่า/เทส) → นับทุกแถวเหมือนเดิม', String(n));
  const S4 = require('../tools/queue/state.js');
  ok(S4.inRound({ flaggedAt: '2026-09-01' }, '2026-09-10') === false && S4.inRound({ flaggedAt: '2026-09-12' }, '2026-09-10') === true && S4.inRound({}, '2026-09-10') === true, 'inRound: เทียบ flaggedAt กับ startedAt · แถวไม่มี flaggedAt = นับด้วยเสมอ');

  // (iv) ★ (รีวิว C) คิวที่ถือ flag จาก 2 วันต่างกันโดยไม่มีอะไรเปลี่ยน — preflight รันซ้ำห้ามเลื่อน startedAt
  //      เกณฑ์เดิม ("flaggedAt > prev" ล้วน) เลื่อนรอบทุกครั้งที่รันซ้ำ ⇒ แถวเก่าสุดหลุดรอบทั้งที่ยังค้าง
  //      ไล่ลำดับเหมือน preflight จริง: roundStart(ก่อน) → upsertRow(หลัง)
  const mk = (symbol, flaggedAt) => ({ symbol, reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt, oldPrice: 10, currency: 'USD', footerAge: 40, skip: null });
  const rowsAB = [mk('A', '2026-09-01'), mk('B', '2026-09-03')];
  const st1 = { startedAt: null, stocks: {} };
  const runPreflight = (rows, today) => {
    st1.startedAt = P.roundStart(rows, st1.startedAt || null, today, st1.stocks);
    for (const r of rows) st1.stocks[r.symbol] = P.upsertRow(st1.stocks[r.symbol], r);
    return st1.startedAt;
  };
  ok(runPreflight(rowsAB, '2026-09-12') === '2026-09-01', 'roundStart: รันแรก → startedAt = flaggedAt เก่าสุดของ flag ที่ state ยังไม่เคยจำ', String(st1.startedAt));
  ok(runPreflight(rowsAB, '2026-09-13') === '2026-09-01', 'roundStart: preflight รันซ้ำ คิวเดิม (flag คนละวัน) → ไม่มี flag ใหม่ ⇒ startedAt ไม่ขยับ (รีวิว C)', String(st1.startedAt));
  ok(S4.inRound(st1.stocks.A, st1.startedAt) === true && S4.inRound(st1.stocks.B, st1.startedAt) === true, 'roundStart: รันซ้ำแล้วทั้งสองแถวยังอยู่ในรอบ (A ไม่หลุดไปซ่อนจาก status/ปิด issue)', `${st1.startedAt} A=${st1.stocks.A.flaggedAt} B=${st1.stocks.B.flaggedAt}`);
  ok(runPreflight([...rowsAB, mk('C', '2026-09-13')], '2026-09-13') === '2026-09-13', 'roundStart: มี flag ใหม่จริง (C) → เปิดรอบใหม่ที่วันของ flag นั้น', String(st1.startedAt));
  ok(runPreflight([mk('A', '2026-09-14'), mk('B', '2026-09-03')], '2026-09-14') === '2026-09-14', 'roundStart: cron เขียน flag เดิมด้วยวันใหม่ → นับเป็น flag ใหม่ (flaggedAt ต่างจากที่ state จำ)', String(st1.startedAt));
}

// ── 19g) ship: status — แถวที่ค้างจากรอบก่อนต้องไม่หายเงียบ (รีวิว C · คู่กับ roundStart ข้อ (iv)) ──
{
  const S5 = require('../tools/queue/state.js');
  const Sh5 = require('../tools/queue/ship.js');
  const backup = S5.load();
  const cap = (fn) => { const lines = []; const orig = console.log; console.log = (s) => lines.push(String(s)); try { fn(); } finally { console.log = orig; } return lines; };
  S5.save({ startedAt: '2026-09-10', stocks: {
    INROUND: { bucket: 'LIGHT', flaggedAt: '2026-09-12' },                            // งานของรอบนี้ที่ยังไม่เริ่ม
    OLDPEND: { bucket: 'LIGHT', flaggedAt: '2026-09-01' },                            // ค้างจากรอบก่อน — ต้องขึ้นบรรทัดใหม่
    OLDDONE: { bucket: 'LIGHT', flaggedAt: '2026-09-01', shippedAt: '2026-09-02' },    // รอบก่อนแต่จบแล้ว = ไม่ค้าง
    OLDSKIP: { bucket: 'FULL', flaggedAt: '2026-09-01', skip: 'สด ≤7 วัน (footer)' },   // รอบก่อนแต่ข้ามไปแล้ว = ไม่ค้าง
    OLDFLIP: { bucket: 'PREPATCH', flaggedAt: '2026-09-01' },                         // ไม่ต้องส่ง LLM = ไม่นับว่าค้าง
  } });
  const lines = cap(() => Sh5.status());
  ok(lines.length === 10, 'status: มีแถวค้างจากรอบก่อน → เพิ่มอีก 1 บรรทัด (รวม 10)', String(lines.length));
  // open-item #28: ข้อความชัดขึ้น — "ยังไม่นับเป็น flag ใหม่ของรอบนี้" (ruling: ไม่แก้พฤติกรรม roundStart)
  ok(/^ค้างจากรอบก่อน — ยังไม่นับเป็น flag ใหม่ของรอบนี้ \(1\): OLDPEND$/.test(lines[9]), 'status: นับเฉพาะ LIGHT/FULL ของรอบก่อนที่ยังไม่ ship และไม่ skip', lines[9]);
  ok(/· 0\/1$/.test(lines[0]), 'status: X/Y ยังนับเฉพาะแถวของรอบนี้ (แถวรอบก่อนไม่เข้าตัวหาร)', lines[0]);
  ok(!lines.slice(0, 9).some((l) => /OLDPEND|OLDDONE|OLDSKIP|OLDFLIP/.test(l)), 'status: แถวรอบก่อนไม่ปนเข้าบรรทัดของรอบนี้', lines.slice(0, 9).join(' | '));
  ok((lines.find((l) => /^ยังไม่เริ่ม/.test(l)) || '').includes('INROUND'), 'status: แถวของรอบนี้ยังขึ้นตามเดิม', lines.find((l) => /^ยังไม่เริ่ม/.test(l)));
  S5.save({ startedAt: '2026-09-10', stocks: { INROUND: { bucket: 'LIGHT', flaggedAt: '2026-09-12' } } });
  ok(cap(() => Sh5.status()).length === 9, 'status: ไม่มีแถวค้างจากรอบก่อน → ไม่พิมพ์บรรทัดนั้นเลย (9 บรรทัดเท่าเดิม)');
  S5.save(backup);
}

// ── 20) ปฏิทินงบ (Task 17 · WS6 ข้อ 2) — เทส offline อยู่ไฟล์แยก คืน Promise ⇒ tally ต้องรอก่อนนับ ──
//   require แล้ว throw ตั้งแต่ sync (ยังไม่มีไฟล์/ไวยากรณ์พัง) ก็นับเป็น fail ไม่ใช่ปล่อยให้ทั้งชุดระเบิดเงียบ
let pending = null;
try { pending = require('./earnings-calendar-test.js')(ok); }
catch (e) { nFail++; console.error('✗ earnings-calendar-test ระเบิด (sync) — ' + e.message); }

// ── 21) apply-edits: --set/--del/--set-meta บน report-data/stock-meta v2 (Task 5 — สัญญา worker v2) ──
//   ★ ไฟล์ชั่วคราวเขียนใต้ os.tmpdir() เอง (ไม่แตะ reports/ ตามหัวไฟล์นี้) · ยิงจริงผ่าน sh.run (spawnSync
//   ให้ pipe ว่างที่ EOF ทันทีเมื่อไม่มี stdin — จำลอง "รัน --set แบบ one-liner ไม่มี heredoc" ของ SKILL 5B ได้ตรง ๆ)
{
  const sh = require('../tools/queue/sh.js');
  const AE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-edits-'));
  const readBlock = (html, id) => JSON.parse(html.match(new RegExp(`<script[^>]*id="${id}"[^>]*>([\\s\\S]*?)<\\/script>`))[1]);
  const V2_HTML = `<!DOCTYPE html>
<html><head>
<script type="application/json" id="stock-meta">
{"symbol":"TST","currency":"USD","price":100,"fairValue":120,"mos":16.7,"upside":20,"pe":10,"dividendYield":2,"roe":8}
</script>
<script type="application/json" id="report-data">
{
  "v": 2,
  "fv": 120,
  "values": {
    "px": 100,
    "priceDate": "2026-09-01",
    "dateEra": "BE",
    "chgSuffix": "รอบปี",
    "eps": 9,
    "analystTgt": 130,
    "scenarios": [{"tgt": 80, "div": null}, {"tgt": 120, "div": null}, {"tgt": 160, "div": null}],
    "scnBasis": {"years": 3, "divIncluded": false, "perYear": "cagr"}
  },
  "theme": { "accent": "#000000" },
  "chart": { "data": [["ม.ค.26", 90], ["ก.ย.26", 100]], "min": 80, "max": 140, "grid": [100, 120], "currency": "$", "highlight": [0, 1] },
  "gauge": { "min": 80, "max": 140 }
}
</script>
</head><body></body></html>
`;
  const V1_HTML = `<!DOCTYPE html>
<html><head>
<script type="application/json" id="stock-meta">
{"symbol":"TST1","currency":"USD","price":100,"fairValue":120,"mos":16.7,"upside":20,"pe":10,"dividendYield":2,"roe":8}
</script>
<script type="application/json" id="report-data">
{
  "theme": { "accent": "#000000" },
  "chart": { "data": [["ม.ค.26", 90], ["ก.ย.26", 100]], "min": 80, "max": 140, "grid": [100, 120], "fairLine": 120, "currency": "$", "highlight": [0, 1] },
  "gauge": { "min": 80, "max": 140, "cur": 100, "fair": 120 },
  "fv": 120
}
</script>
</head><body></body></html>
`;
  const writeTmp = (name, content) => { const p = path.join(AE_DIR, name); fs.writeFileSync(p, content); return p; };

  // (a) success path ตาม brief Step 1 เป๊ะ: --set × 2 + --del × 1 บนไฟล์ v2
  {
    const tmp = writeTmp('ok.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'values.eps=9.57', '--set', 'fv=210', '--del', 'values.analystTgt']);
    ok(r.code === 0, 'apply-edits --set×2/--del×1: exit 0', r.err || r.out);
    const out = fs.readFileSync(tmp, 'utf8');
    const rd = readBlock(out, 'report-data');
    ok(rd.values.eps === 9.57, 'apply-edits --set: values.eps เปลี่ยนจริง', String(rd.values.eps));
    ok(rd.fv === 210, 'apply-edits --set: fv (top-level) เปลี่ยนจริง', String(rd.fv));
    ok(!('analystTgt' in rd.values), 'apply-edits --del: values.analystTgt หายจริง', JSON.stringify(rd.values));
    ok(out.includes('["ม.ค.26", 90]'), 'apply-edits: เขียนกลับด้วย styledRD (จุดกราฟบรรทัดเดียว)', out);
    // fix round 1 · R1: --set fv=<n> บนไฟล์ v2 ต้องซิงก์กระจก stock-meta.fairValue ให้เองในคำสั่งเดียวกัน
    const sm = readBlock(out, 'stock-meta');
    ok(sm.fairValue === 210, 'apply-edits --set fv: stock-meta.fairValue ซิงก์ตาม rd.fv อัตโนมัติ (mirror)', String(sm.fairValue));
  }

  // (a2) path แบบ a.b.c รองรับ array index เป็นเลขล้วน (scenarios.N.field) ตามที่ Step 2 ระบุไว้
  {
    const tmp = writeTmp('arr.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'values.scenarios.1.tgt=999']);
    ok(r.code === 0, 'apply-edits --set values.scenarios.1.tgt: exit 0', r.err || r.out);
    const rd = readBlock(fs.readFileSync(tmp, 'utf8'), 'report-data');
    ok(rd.values.scenarios[1].tgt === 999 && rd.values.scenarios[0].tgt === 80, 'apply-edits --set: array index ตาม path (scenarios.1.tgt) แก้เฉพาะตัวที่ระบุ', JSON.stringify(rd.values.scenarios));
  }

  // (b) --set values.px=abc → parse ไม่ผ่านทั้ง JSON/number/boolean/null → exit 1 ไม่เขียนไฟล์
  {
    const tmp = writeTmp('badval.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'values.px=abc']);
    ok(r.code !== 0, 'apply-edits --set values.px=abc: exit ≠ 0', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === V2_HTML, 'apply-edits --set ค่าพัง: ไม่เขียนไฟล์เลย (all-or-nothing)');
  }

  // (c) --set nope.x=1 → path ไม่มีแม่ (ห้ามสร้างคีย์ใหม่ตามใจ — strict) → exit 1 ไม่เขียนไฟล์
  {
    const tmp = writeTmp('nopath.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'nope.x=1']);
    ok(r.code !== 0, 'apply-edits --set nope.x=1: exit ≠ 0 (path ไม่มีแม่)', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === V2_HTML, 'apply-edits --set path ไม่มีแม่: ไม่เขียนไฟล์เลย');
  }

  // (d) --set บนไฟล์ v1 (ไม่มี values) → exit 1 ข้อความ "ไฟล์ v1" ไม่เขียนไฟล์ (v1 safety — ห้าม half-write)
  {
    const tmp = writeTmp('v1.html', V1_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'fv=210']);
    ok(r.code !== 0 && /ไฟล์ v1/.test(r.out + r.err), 'apply-edits --set บนไฟล์ v1: exit ≠ 0 + ข้อความ "ไฟล์ v1"', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === V1_HTML, 'apply-edits --set บนไฟล์ v1: ไม่เขียนไฟล์เลย (v1 ยังแก้ด้วยบล็อก @@ เท่านั้น)');
  }

  // (e) fix round 1 · R1: --set-meta fairValue=<ใหม่> บนไฟล์ **v2** ต้องถูกปฏิเสธ — report-data.fv เป็นเจ้าของเดียว
  //   ส่วน stock-meta.fairValue เป็นกระจกที่ cron (mirrorStockMetaV2) เขียนให้เองเสมอ แก้ตรง ๆ ด้วย --set-meta จะ
  //   สร้างค่าที่ไม่มีอะไรมาซิงก์ให้ตรงกับ report-data.fv อีก (เดิม test นี้ทดสอบว่า "ใช้ได้" — พฤติกรรมเดิมนั้นคือ
  //   ช่องโหว่ที่ review รอบ 1 (Finding 1) ชี้ให้แก้)
  {
    const tmp = writeTmp('setmeta.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set-meta', 'fairValue=250']);
    ok(r.code !== 0 && /--set fv/.test(r.out + r.err), 'apply-edits --set-meta fairValue บนไฟล์ v2: exit ≠ 0 + ชี้ไปใช้ --set fv', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === V2_HTML, 'apply-edits --set-meta fairValue บนไฟล์ v2: ไม่เขียนไฟล์เลย');
  }

  // (e2) fix round 1 · R1: ไฟล์ **v1** ไม่มีกระจก stock-meta.fairValue (มันคือเจ้าของเดียวเอง) → --set-meta ยังใช้ได้ปกติ
  {
    const tmp = writeTmp('setmeta-v1.html', V1_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set-meta', 'fairValue=250']);
    ok(r.code === 0, 'apply-edits --set-meta fairValue บนไฟล์ v1: exit 0 (ยังใช้ได้ปกติ)', r.err || r.out);
    const sm = readBlock(fs.readFileSync(tmp, 'utf8'), 'stock-meta');
    ok(sm.fairValue === 250, 'apply-edits --set-meta fairValue บนไฟล์ v1: stock-meta.fairValue เปลี่ยนจริง', String(sm.fairValue));
  }

  // (e3) fix round 1 · R1: --set fv + --set-meta fairValue พร้อมกันบนไฟล์ v2 → ยังถูกปฏิเสธ (ไม่ว่าจะมี --set fv ด้วยหรือไม่)
  {
    const tmp = writeTmp('setmeta-combo.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'fv=210', '--set-meta', 'fairValue=250']);
    ok(r.code !== 0 && /--set fv/.test(r.out + r.err), 'apply-edits --set fv + --set-meta fairValue พร้อมกัน (v2): exit ≠ 0', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === V2_HTML, 'apply-edits --set fv + --set-meta fairValue พร้อมกัน (v2): ไม่เขียนไฟล์เลย (all-or-nothing)');
  }

  // (e4) fix wave F4 (final review ข้อ 4): บน fixture v2 จริง `--set fv=300` คำเดียว → กระจก stock-meta ครบ 4 คีย์
  //   (price/mos/upside/fairValue จาก RV.mirrorStockMeta ตัวเดียวกับ cron) ⇒ gate ไม่มี E30/E31
  //   (เดิมซิงก์แค่ fairValue: stock-meta mos −26.8 ขณะ MOS ที่โชว์ −11% → E30+E31 ทันที)
  {
    const FXq = require('./fixtures');
    const { expandReport } = require('../build.js');
    const { checkHtml } = require('./check-reports.js');
    const src = FXq.AAPL_V2();
    const tmp = writeTmp('fv300.html', src);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--set', 'fv=300']);
    ok(r.code === 0, 'F4 apply-edits --set fv=300 (AAPL_V2): exit 0', r.err || r.out);
    const out = fs.readFileSync(tmp, 'utf8');
    const sm = readBlock(out, 'stock-meta'), rd = readBlock(out, 'report-data');
    const want = { mos: Math.round((300 - rd.values.px) / 300 * 1000) / 10, upside: Math.round((300 - rd.values.px) / rd.values.px * 1000) / 10 };
    ok(sm.fairValue === 300 && sm.price === rd.values.px && sm.mos === want.mos && sm.upside === want.upside, 'F4 --set fv=300: stock-meta.price/mos/upside/fairValue = กระจกของ values.px/fv', JSON.stringify(sm));
    const smSrc = readBlock(src, 'stock-meta');
    ok(sm.pe === smSrc.pe && sm.dividendYield === smSrc.dividendYield && sm.roe === smSrc.roe, 'F4 --set fv=300: ไม่แตะ pe/dividendYield/roe', JSON.stringify(sm));
    const savedToday = process.env.STALE_TODAY;
    process.env.STALE_TODAY = FXq.TODAY;
    let ids;
    try { ids = checkHtml(expandReport(out), 'AAPL.html', { source: out }).errors.map((e) => e.id); } finally { if (savedToday === undefined) delete process.env.STALE_TODAY; else process.env.STALE_TODAY = savedToday; }
    ok(!ids.includes('E30') && !ids.includes('E31'), 'F4 --set fv=300: checkHtml(expandReport) ไม่มี E30/E31', ids.join(','));
    // --del บน v2 ก็รันกระจก (ค่าสุดท้ายหลังทุก op) · --set-meta คีย์กระจกอื่นบน v2 ถูกปฏิเสธ · คีย์ไม่ใช่กระจก (pe) ใช้ได้
    const tmp2 = writeTmp('mirror-del.html', src.replace(/("mos":)(-?[0-9.]+)/, '$199'));
    const r2 = sh.run('node', ['tools/apply-edits.js', tmp2, '--del', 'values.dps']);   // AAPL_V2: dps ไม่มี token อ้าง
    ok(r2.code === 0 && readBlock(fs.readFileSync(tmp2, 'utf8'), 'stock-meta').mos === readBlock(src, 'stock-meta').mos, 'F4 --del บน v2: กระจกรันด้วย (stock-meta.mos ที่ถูกทำให้ค้าง 99 กลับเป็นค่าจาก values.px/fv)', r2.err || r2.out);
    for (const key of ['mos', 'upside', 'price']) {
      const t = writeTmp(`setmeta-${key}.html`, src);
      const rr = sh.run('node', ['tools/apply-edits.js', t, '--set-meta', `${key}=1`]);
      ok(rr.code !== 0 && new RegExp(`--set-meta ${key} ใช้ไม่ได้กับไฟล์ v2`).test(rr.out + rr.err) && fs.readFileSync(t, 'utf8') === src, `F4 --set-meta ${key} บนไฟล์ v2: ปฏิเสธ + ไม่เขียนไฟล์`, rr.out + rr.err);
    }
    const tpe = writeTmp('setmeta-pe.html', src);
    const rpe = sh.run('node', ['tools/apply-edits.js', tpe, '--set-meta', 'pe=41.2']);
    ok(rpe.code === 0 && readBlock(fs.readFileSync(tpe, 'utf8'), 'stock-meta').pe === 41.2, 'F4 --set-meta pe บนไฟล์ v2: ใช้ได้ (ไม่ใช่กระจก)', rpe.err || rpe.out);
  }

  // (f) ไม่มีทั้งบล็อก @@ และ --set/--del/--set-meta → ยัง exit ≠ 0 เหมือนของเดิม (STEP 5C ยังใช้ได้ปกติ)
  {
    const tmp = writeTmp('empty.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp]);
    ok(r.code !== 0, 'apply-edits: ไม่มีทั้ง @@ block และ --set/--del/--set-meta → ยัง exit ≠ 0', r.out + r.err);
  }

  // (g) fix1 — code review: --del array index ต้อง splice ให้สั้นลงจริง ไม่ใช่เหลือ "หลุม" (delete เฉย ๆ ไม่ลด
  //   .length — Array.prototype.every "ข้าม" หลุมไปเงียบ ๆ (สเปก JS) ⇒ validateValues ผ่านหลอก ๆ ตอนนี้ (length
  //   ยังคง 3 ทั้งที่มีหลุม) แต่ JSON.stringify เขียนหลุมเป็น null จริงลงไฟล์ ⇒ รอบถัดไปที่ parse ใหม่ null ไม่ผ่าน
  //   schema (ไม่ใช่หลุมอีกแล้ว) — ไฟล์ที่ certify ว่า valid วันนี้ (เพราะเช็คไม่เจอหลุม) กลับ invalid วันถัดไป
  //   ★ `values.scenarios` มีกติกา "ต้องมี 3 ฉากเป๊ะ" (bear/base/bull) ⇒ เอาออก 1 ตัวจะเหลือ 2 ฉาก ซึ่ง**ผิด schema
  //   เสมอไม่ว่า splice หรือปล่อยหลุม** — พฤติกรรมที่ถูกต้องคือ apply-edits ต้อง **ปฏิเสธทันทีแบบดัง ๆ** (exit ≠ 0
  //   ไม่เขียนไฟล์) แทนที่จะ "ผ่านตอนนี้แล้วพังเงียบ ๆ รอบหน้า" — นี่คือคุณค่าจริงของ fix: เปลี่ยนบั๊กจาก silent
  //   corruption เป็น loud rejection ทันทีที่จุดเดียวกัน (ก่อนเขียนไฟล์)
  {
    const before = V2_HTML;
    const tmp = writeTmp('delarr.html', before);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--del', 'values.scenarios.1']);
    ok(r.code !== 0 && /3 ฉาก/.test(r.out + r.err), 'apply-edits --del values.scenarios.1: ปฏิเสธทันทีแบบดัง ๆ (schema ต้อง 3 ฉากเป๊ะ) ไม่ใช่ผ่านตอนนี้แล้วพังเงียบรอบหน้า', r.out + r.err);
    ok(fs.readFileSync(tmp, 'utf8') === before, 'apply-edits --del values.scenarios.1: ไม่เขียนไฟล์เลยเมื่อผลลัพธ์ invalid (all-or-nothing)');
  }

  // (g2) fix1 — ยืนยันกลไก splice เองตรง ๆ ด้วย array ที่ไม่ผูกความยาวตายตัว (report-data.chart.grid — ไม่อยู่ใน
  //   schema ของ values จึงไม่ติดกติกา "ต้อง 3 ฉาก" ข้างบน): --del ต้องได้ array สั้นลงจริง ไม่มี null คั่นกลาง
  //   และ JSON ที่ได้ต้อง parse ได้ปกติ (พิสูจน์ splice ทำงานถูกต้อง แยกจากคำถามว่า schema อนุญาตให้สั้นลงไหม)
  {
    const tmp = writeTmp('delgrid.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--del', 'chart.grid.1']);
    ok(r.code === 0, 'apply-edits --del chart.grid.1 (array ที่ไม่ผูกความยาวตายตัว): exit 0', r.err || r.out);
    const rd = readBlock(fs.readFileSync(tmp, 'utf8'), 'report-data');
    ok(Array.isArray(rd.chart.grid) && rd.chart.grid.length === 1 && rd.chart.grid[0] === 100 && !rd.chart.grid.includes(null),
      'apply-edits --del array index: splice ให้ array สั้นลงจริง (ไม่เหลือ null คั่นกลาง)', JSON.stringify(rd.chart.grid));
  }

  // (h) fix2 — code review: apply ops ตามลำดับที่พิมพ์ใน argv จริง — `--del X --set X=555` ต้องจบที่ X=555
  //   ไม่ใช่ X ถูกลบ (เดิมจัดกลุ่ม set-ทั้งหมด-ก่อน-del-ทั้งหมดโดยไม่สนลำดับที่พิมพ์ — ขัดกับคำสั่งที่ผู้ใช้พิมพ์เงียบ ๆ)
  {
    const tmp = writeTmp('order.html', V2_HTML);
    const r = sh.run('node', ['tools/apply-edits.js', tmp, '--del', 'values.analystTgt', '--set', 'values.analystTgt=555']);
    ok(r.code === 0, 'apply-edits --del X --set X=...: exit 0', r.err || r.out);
    const rd = readBlock(fs.readFileSync(tmp, 'utf8'), 'report-data');
    ok(rd.values.analystTgt === 555, 'apply-edits: ops apply ตามลำดับ argv จริง (--del ก่อน --set ทีหลัง → ค่าสุดท้าย = --set ตามที่พิมพ์)', String(rd.values.analystTgt));
  }
}

// ── 22) apply-edits: stdin — explicit --stdin แทนการเดาจังหวะ (fix2 review) ── ต้องเป็น async จริง (spawn + delayed write)
//   spawnSync/sh.run เขียน stdin ให้เสร็จก่อนหรือพร้อมกับที่ child เริ่มทำงานเสมอ ⇒ ไม่มีวันชนจังหวะที่ผู้เขียน
//   (producer) ส่งข้อมูลมาช้ากว่าที่ child เริ่มอ่าน — ต้อง child_process.spawn จริงแล้วหน่วงเขียนด้วย setTimeout
//   ถึงจะบังคับให้จังหวะนั้นเกิดซ้ำได้แน่นอน · ★ เวอร์ชัน timeout (fix1) พังเมื่อ producer ช้ากว่า grace ที่ตั้งไว้
//   (วัดจริงโดยผู้รีวิว: หน่วง 800ms ดรอปทุกบล็อก 6/6 รอบ) — เวอร์ชันนี้ (fix2) ไม่มี timeout อีกต่อไป ผู้เรียก
//   ต้องประกาศ `--stdin` เอง แล้วอ่านแบบ blocking ธรรมดา (รอ EOF จริง) ⇒ ทดสอบด้วยดีเลย์ 800ms เดิมที่เคยพังแน่นอน
function testApplyEditsStdin(ok) {
  const cp = require('child_process');
  const RACE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-edits-stdin-'));
  const FIXTURE = `<!DOCTYPE html>
<html><head>
<script type="application/json" id="stock-meta">
{"symbol":"TST","currency":"USD","price":100,"fairValue":120,"mos":16.7,"upside":20,"pe":10,"dividendYield":2,"roe":8}
</script>
<script type="application/json" id="report-data">
{ "v": 2, "fv": 120, "values": { "px": 100, "priceDate": "2026-09-01", "dateEra": "BE", "chgSuffix": "รอบปี" },
  "theme": { "accent": "#000000" },
  "chart": { "data": [["ม.ค.26", 90], ["ก.ย.26", 100]], "min": 80, "max": 140, "grid": [100, 120], "currency": "$", "highlight": [0, 1] },
  "gauge": { "min": 80, "max": 140 } }
</script>
</head><body></body></html>
`;
  const AT_BLOCK = '@@\n"accent": "#000000"\n@@=\n"accent": "#111111"\n@@end\n';
  // ★ ระยะ 2 ส่วน B (banked จากรีวิวก่อนหน้า): N เดิม = 20 ตอนบั๊กยังเป็น timeout scheme ที่ probabilistic —
  //   ตอนนี้กลไกเป็น --stdin + blocking read รอ EOF จริง (deterministic ต่อรอบ) เทสนี้เลยคุ้มครอง "การออกแบบ"
  //   (ห้ามถอยกลับไปใช้ timeout) ไม่ใช่ล่าจังหวะสุ่ม ⇒ 3 รอบจับได้เท่ากับ 20 · ตัดเวลาจาก ~15s เหลือ ~2.4s (N × DELAY_MS)
  const N = 3, DELAY_MS = 800; // > 500ms เดิม (STDIN_GRACE_MS ของ fix1 ที่ถูกถอดออกแล้ว) — พิสูจน์ว่าไม่มี window อีกต่อไป

  // (a) --stdin + producer หน่วง 800ms (จุดที่ fix1 พังแน่นอน 6/6) ต้องไม่ทำให้บล็อก @@ หายไป — วนซ้ำ N รอบ
  const oneDelayedRun = (i) => new Promise((resolve) => {
    const file = path.join(RACE_DIR, `race${i}.html`);
    fs.writeFileSync(file, FIXTURE);
    const child = cp.spawn('node', ['tools/apply-edits.js', file, '--stdin', '--set', 'fv=210'], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: -1, out, err: String(e) }));
    child.on('close', (code) => resolve({ code, out, err, file }));
    setTimeout(() => { try { child.stdin.write(AT_BLOCK); child.stdin.end(); } catch (_) { /* child ตายไปก่อนแล้วก็ปล่อย close handler รายงานเอง */ } }, DELAY_MS);
  });
  let chain = Promise.resolve();
  for (let i = 0; i < N; i++) {
    chain = chain.then(() => oneDelayedRun(i)).then((r) => {
      const applied = r.code === 0 && fs.existsSync(r.file) && fs.readFileSync(r.file, 'utf8').includes('"accent": "#111111"');
      ok(applied, `apply-edits --stdin: producer ส่งบล็อก @@ ช้า ${DELAY_MS}ms (#${i + 1}/${N}) → ต้อง apply ได้เสมอ (blocking read รอ EOF จริง ไม่มี timeout อีกแล้ว)`,
        `exit=${r.code} out=${(r.out || '').trim()} err=${(r.err || '').trim().slice(0, 200)}`);
    });
  }

  // (b) one-liner --set เปล่า ๆ (ไม่มี --stdin, ไม่มีใครเขียน/ปิด stdin เลย) — ต้องจบเร็วเสมอ เพราะไม่แตะ fd 0 เลย
  //   (ไม่ใช่เพราะจับจังหวะเก่งหรือ timeout พอดี — ไม่มีจังหวะให้ชนตั้งแต่ต้น) + เขียนค่าตาม JSON op ที่สั่งเป๊ะ
  chain = chain.then(() => new Promise((resolve) => {
    const file = path.join(RACE_DIR, 'oneliner.html');
    fs.writeFileSync(file, FIXTURE);
    const t0 = Date.now();
    const child = cp.spawn('node', ['tools/apply-edits.js', file, '--set', 'fv=210'], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
    let done = false;
    // hard-kill กันเทสทั้งชุดค้างถ้า regression กลับไปแตะ fd 0 โดยไม่ตั้งใจ — ไม่ใช่ค่า timeout ที่ระบบพึ่งพา
    const hardTimer = setTimeout(() => {
      if (done) return; done = true;
      try { child.kill('SIGKILL'); } catch (_) {}
      ok(false, 'apply-edits: one-liner --set (ไม่มี --stdin) ต้องไม่แตะ stdin เลย → จบเร็วเสมอ', 'เกิน 3000ms ยัง hang (regression: กลับไปแตะ fd 0)');
      resolve();
    }, 3000);
    child.on('close', (code) => {
      if (done) return; done = true; clearTimeout(hardTimer);
      const ms = Date.now() - t0;
      const fv = code === 0 && fs.existsSync(file) ? require('../tools/report-meta.js').readReportData(fs.readFileSync(file, 'utf8')).data.fv : null;
      ok(code === 0 && ms < 2000 && fv === 210, 'apply-edits: one-liner --set (ไม่มี --stdin, ไม่มีใครเขียน stdin เลย) → จบเร็ว + เขียนค่าตาม JSON op เป๊ะ', `code=${code} ms=${ms} fv=${fv}`);
      resolve();
    });
  }));
  return chain;
}
const applyEditsRacePromise = testApplyEditsStdin(ok);

// ── 19h) ship: "push แล้วหรือยัง" ต้องถามจาก git ไม่ใช่จำว่า "ฉัน push เอง" (บั๊ก 1 · รอบ 20 ก.ย. 69) ──
//   เคสจริง: tree มีรายงานค้างหลายใบ ⇒ ship ใบแรก ๆ commit สำเร็จแต่ `git pull --rebase` ล้ม ("cannot pull with rebase:
//   You have unstaged changes") ⇒ ไม่เคยบันทึก shippedAt · ใบสุดท้าย (tree สะอาด) push ให้ทั้งกอง ⇒ commit ขึ้น origin ครบ
//   แต่ status ค้าง "รอ push" ถาวร และ ship ซ้ำตอบ "worker ยังไม่ได้เขียนไฟล์?" ซึ่งชี้ผิดทาง
{
  const Sh = require('../tools/queue/ship.js');
  const SUBJ = 'analyze: update GNRC — UPDATE (MOS −16.5%)';

  // landedOnOrigin — sha เป็น ancestor = จบ · ไม่ใช่ ancestor แต่ subject อยู่บน origin = ขึ้นไปแล้ว (rebase เขียน sha ใหม่)
  ok(Sh.landedOnOrigin({ ancestor: true, originSubjects: '', subject: null }) === true, 'landedOnOrigin: sha เป็น ancestor ของ origin/main → ขึ้นไปแล้ว');
  ok(Sh.landedOnOrigin({ ancestor: false, originSubjects: `chore: x\n${SUBJ}\nprice: y`, subject: SUBJ }) === true,
    'landedOnOrigin: sha ไม่ใช่ ancestor (ship ใบถัดไป pull --rebase เขียน stack ใหม่) แต่ subject อยู่บน origin → ขึ้นไปแล้ว');
  ok(Sh.landedOnOrigin({ ancestor: false, originSubjects: 'chore: x\nprice: y', subject: SUBJ }) === false, 'landedOnOrigin: ไม่เจอ subject บน origin → ยังไม่ขึ้น');
  ok(Sh.landedOnOrigin({ ancestor: false, originSubjects: SUBJ, subject: null }) === false, 'landedOnOrigin: ไม่มี subject ให้เทียบ → ไม่เดา (false)');
  ok(Sh.landedOnOrigin({ ancestor: false, originSubjects: 'ราคาเช้า 20 ก.ย.', subject: 'ราคาเช้า 20 ก.ย.' }) === true, 'landedOnOrigin: --message หัวข้ออิสระ เทียบตรงตัวอักษรได้ (ไม่ผูกกับรูป analyze: …)');

  // shipPhaseOf — สามเฟสที่ stage ว่างแล้วต้องแยกออกจากกัน
  const rec = { committedSha: 'abc123', committedSubject: SUBJ, committedAt: '2026-09-20', postcheck: 'pass' };
  ok(Sh.shipPhaseOf('GNRC', rec, { ancestor: true, originSubjects: '', unpushed: '' }) === 'pushed', 'shipPhaseOf: ancestor → pushed');
  ok(Sh.shipPhaseOf('GNRC', rec, { ancestor: false, originSubjects: SUBJ, unpushed: '' }) === 'pushed', 'shipPhaseOf: sha ถูก rebase เขียนใหม่ แต่ subject อยู่บน origin → pushed (ไม่ใช่ unknown)');
  ok(Sh.shipPhaseOf('GNRC', rec, { ancestor: false, originSubjects: '', unpushed: SUBJ }) === 'unpushed', 'shipPhaseOf: commit อยู่ในเครื่อง ยังไม่ขึ้น origin → unpushed');
  ok(Sh.shipPhaseOf('GNRC', rec, { ancestor: false, originSubjects: '', unpushed: '' }) === 'unknown', 'shipPhaseOf: ไม่เจอที่ไหนเลย → unknown (worker ยังไม่ได้เขียน / cwd-stray)');
  // origin/main ในเครื่องเก่า (ไม่ fetch) = false negative ฝั่งปลอดภัย — ตอบ unpushed แล้ว push ซ้ำ ดีกว่าประทับว่า push แล้วทั้งที่ยังไม่
  ok(Sh.shipPhaseOf('GNRC', rec, { ancestor: false, originSubjects: '', unpushed: `${SUBJ}\nchore: z` }) === 'unpushed', 'shipPhaseOf: origin/main ในเครื่องเก่า → unpushed (false negative ฝั่งปลอดภัย ไม่ใช่ pushed ปลอม)');
  // แถวเก่าก่อนมี committedSubject (state ถูกล้าง/รุ่นก่อนแก้บั๊ก) — ยังกู้ได้ด้วยรูป commit มาตรฐาน
  const legacy = { postcheck: 'pass', postcheckAt: '2026-09-20' };
  ok(Sh.shipPhaseOf('GNRC', legacy, { ancestor: false, originSubjects: SUBJ, unpushed: '' }) === 'pushed', 'shipPhaseOf: แถวเก่าไม่มี committedSubject → ตกมาใช้รูป analyze: add|update <SYM> บน origin');
  ok(Sh.shipPhaseOf('GNR', legacy, { ancestor: false, originSubjects: SUBJ, unpushed: '' }) === 'unknown', 'shipPhaseOf: แถวเก่า — \\b กัน prefix ชนกัน (GNR ≠ GNRC)');
  ok(Sh.shipPhaseOf('GNRC', legacy, { ancestor: false, originSubjects: '', unpushed: SUBJ }) === 'unpushed', 'shipPhaseOf: แถวเก่าที่ commit ยังไม่ push → unpushed เหมือนเดิม (ของ pendingCommitFor)');
  ok(Sh.shipPhaseOf('GNRC', {}, { ancestor: false, originSubjects: '', unpushed: '' }) === 'unknown', 'shipPhaseOf: แถวว่าง → unknown');
  // ★ ขาสำรองที่หลวม (รูป analyze: …) ต้องมีหลักฐานว่ารอบนี้ทำงานจริงกำกับ ไม่งั้นกลายเป็นบั๊กเดิมแบบกลับด้าน:
  //   `ship <SYM>` ตอน state หาย (ทางที่ C1 ออกแบบไว้) จะไปเจอ commit ของการวิเคราะห์ครั้งก่อนบน origin
  //   แล้วตอบ "ขึ้นไปแล้ว" + ปิด issue ทั้งที่ worker ยังไม่ได้เขียนไฟล์
  ok(Sh.shipPhaseOf('GNRC', {}, { ancestor: false, originSubjects: SUBJ, unpushed: '' }) === 'unknown',
    'shipPhaseOf: แถวว่าง (state หาย) + เจอ commit เก่าของหุ้นนี้บน origin → unknown ไม่ใช่ pushed (กันชี้ผิดทางแบบกลับด้าน)');
  ok(Sh.shipPhaseOf('GNRC', { postcheck: 'pass' }, { ancestor: false, originSubjects: SUBJ, unpushed: '' }) === 'pushed',
    'shipPhaseOf: แถวเก่าที่ postcheck ของรอบนี้ผ่านแล้ว → ขาสำรองทำงานตามเดิม');

  // rowsToHeal — ปรับ **ทั้งกอง** เพราะใบสุดท้ายของกองเป็นคน push ให้ทุกใบ
  const stocks = {
    GNRC: { postcheck: 'pass', committedSubject: 'analyze: update GNRC — UPDATE' },        // commit อยู่บน origin แล้ว
    PPG: { postcheck: 'pass', committedSha: 'deadbee' },                                    // เหมือนกัน
    SSP: { postcheck: 'review', committedSubject: 'analyze: update SSP — UPDATE' },         // ship ด้วย --force ก็ต้อง heal
    CHD: { postcheck: 'pass', shippedAt: '2026-09-20', committedSha: 'cafe' },              // บันทึกแล้ว — ไม่แตะซ้ำ
    IDLE: { bucket: 'LIGHT', flaggedAt: '2026-09-20' },                                     // worker ยังไม่ได้ทำ — ห้าม heal
    LOCAL: { postcheck: 'pass', committedSha: 'feed' },                                     // commit ยังไม่ขึ้น origin
  };
  const healed = Sh.rowsToHeal(stocks, (sym) => (['GNRC', 'PPG', 'SSP'].includes(sym) ? 'pushed' : sym === 'LOCAL' ? 'unpushed' : 'unknown'));
  ok(healed.join(' ') === 'GNRC PPG SSP', 'rowsToHeal: ปรับทุกแถวที่ git ยืนยันว่าอยู่บน origin แล้ว (รวมใบที่ ship ด้วย --force)', healed.join(' '));
  ok(!healed.includes('CHD') && !healed.includes('LOCAL'), 'rowsToHeal: ใบที่บันทึกแล้ว/ยังไม่ขึ้น origin ไม่ถูกแตะ', healed.join(' '));
  ok(Sh.rowsToHeal({ IDLE: { bucket: 'LIGHT' } }, () => 'pushed').length === 0, 'rowsToHeal: แถวที่ไม่มีร่องรอยว่าทำงานจริง (ไม่มี postcheck/committed*) ไม่ heal แม้ subject จะไปชนกับของรอบก่อน');
  ok(Sh.rowsToHeal(null, () => 'pushed').length === 0 && Sh.rowsToHeal({}, () => 'pushed').length === 0, 'rowsToHeal: state ว่าง → []');

  // ฟิลด์ใหม่ต้องเป็น "ของรอบ" — flag ใหม่มาแล้วยังค้าง = ship รอบถัดไปคิดว่า commit เก่าคือของรอบนี้
  const S6 = require('../tools/queue/state.js');
  ok(['committedSha', 'committedSubject', 'committedAt'].every((f) => S6.ROUND_FIELDS.includes(f)), 'ROUND_FIELDS: committedSha/committedSubject/committedAt ถูกล้างเมื่อขึ้นรอบใหม่', S6.ROUND_FIELDS.join(' '));
  const P6 = require('../tools/queue/preflight.js');
  const again6 = P6.upsertRow({ bucket: 'LIGHT', flaggedAt: '2026-09-01', postcheck: 'pass', committedSha: 'abc', committedSubject: 'analyze: update X — UPDATE', committedAt: '2026-09-02', shippedAt: '2026-09-02' },
    { symbol: 'X', reason: 'drift-gt-15pct', bucket: 'LIGHT', flaggedAt: '2026-09-20', oldPrice: 12, currency: 'USD', footerAge: 40, skip: null });
  ok(!again6.committedSha && !again6.committedSubject && !again6.committedAt, 'upsertRow: flag ใหม่ → ล้าง committed* ของรอบก่อนด้วย', JSON.stringify(again6));
}

// ── 19i) ship: trailer Co-Authored-By ต้องมาจากป้าย <meta ai-model> ในใบ (บั๊ก 2 · รอบ 20 ก.ย. 69) ──
{
  const Sh = require('../tools/queue/ship.js');
  const RM = require('../tools/report-meta.js');

  ok(RM.readAiModel('<meta name="ai-model" content="Claude Opus 5">') === 'Claude Opus 5', 'readAiModel: อ่านป้ายในใบ');
  ok(RM.readAiModel('<p>ไม่มีป้าย</p>') === null && RM.readAiModel('<meta name="ai-model" content="  ">') === null, 'readAiModel: ไม่มีป้าย/ว่าง → null');
  ok(RM.parseAiModel('Claude Opus 4.8').key === 'opus' && RM.parseAiModel('Claude Opus 4.8').text === 'Claude Opus 4.8', 'parseAiModel: แยกตระกูลแต่เก็บข้อความรุ่นไว้ตรงตัว');
  ok(RM.parseAiModel('Claude Sonnet') === null && RM.parseAiModel('') === null, 'parseAiModel: รูปไม่ครบ → null');

  const thrown = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
  for (const m of ['Claude Opus 4.8', 'Claude Sonnet 5', 'Claude Haiku 4.5', 'Claude Fable 5.1'])
    ok(Sh.resolveTrailer('X', m) === `Co-Authored-By: ${m} <noreply@anthropic.com>`, `resolveTrailer: ลอกป้ายในใบตรงตัวทุกตระกูล (${m})`);
  for (const bad of ['Opus', null]) {
    const e = thrown(() => Sh.resolveTrailer('X', bad));
    ok(/^X: ป้าย ai-model ในใบ/.test(e || ''), `resolveTrailer: ป้าย ${bad === null ? 'ไม่มี' : 'รูปผิด'} → ล้มก่อน verify`, String(e));
  }
}

// ── W11) กฎ LIGHT/FULL ใหม่ (22 ก.ย. 69): LIGHT ⇔ ไม่มีงบใหม่หลัง footer · ไม่รู้ = FULL · ขยับ >30% = FULL · EPS screen เป็นแค่คำเตือน ──
{
  const T = require('../tools/queue/triage.js');
  const P = require('../tools/queue/preflight.js');
  const Pp = require('../tools/queue/prep.js');
  const EC = require('../tools/earnings-calendar.js');
  const html = { USAA: '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', USBB: '<footer>ข้อมูล ณ 5 ส.ค. 2569</footer>', USCC: '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>',
    THAA: '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', THBB: '<footer>ข้อมูล ณ 20 ส.ค. 2569</footer>' };
  const cal = { symbols: { USAA: { last: '2026-07-30', next: null }, USBB: { last: '2026-07-30', next: null } } };
  const st = P.statementAfterOfWith(cal, (s) => html[s] || null, { today: '2026-09-22', isThai: (s) => /^TH/.test(s), sec: null });
  const one = (flag, statementAfterOf, extra) => T.triage([flag], { footerAgeOf: () => 30, statementAfterOf, ...(extra || {}) })[0];
  const noStmt = () => ({ after: false, detail: 'ไม่มีงบใหม่' });

  // 1) งบออกหลัง footer ⇒ FULL (แม้เป็น flip ที่เคยจบที่ PREPATCH)
  ok(st('USAA').after === true && st('USAA').source === 'calendar', 'W11: ปฏิทิน last หลัง footer → after=true', JSON.stringify(st('USAA')));
  const r1 = one({ symbol: 'USAA', reason: 'mos-sign-flip' }, st);
  ok(r1.bucket === 'FULL' && r1.escalated === 'statement' && r1.stmtWhy, 'W11: มีงบใหม่หลัง footer → FULL (flip ไม่จบที่ PREPATCH)', r1.bucket);
  // 2) ไม่มีงบ + ขยับ 10% ⇒ LIGHT (นอกคิว = prep.decideMode) · flip ในคิวยังเป็น PREPATCH (ไม่ถูกดันเป็น FULL)
  ok(st('USBB').after === false, 'W11: ปฏิทิน last ก่อน footer → after=false');
  ok(Pp.decideMode({ exists: true, rec: {}, lightRule: 'new', stmt: st('USBB') }).mode === 'UPDATE-LIGHT', 'W11: นอกคิว ไม่มีงบใหม่ (ขยับ ~10%) → UPDATE-LIGHT (BUG-026: เดิมเป็น UPDATE เสมอ)');
  ok(one({ symbol: 'USBB', reason: 'mos-sign-flip', diffPct: 10 }, st).bucket === 'PREPATCH', 'W11: ไม่มีงบ + flip ขยับ 10% → PREPATCH ไม่ใช่ FULL');
  // 3) ไม่มีงบ + drift 20% ⇒ LIGHT
  const r3 = one({ symbol: 'USBB', reason: 'drift-gt-15pct', diffPct: -20 }, st);
  ok(r3.bucket === 'LIGHT' && r3.drift === 20, 'W11: ไม่มีงบ + drift 20% → LIGHT', JSON.stringify([r3.bucket, r3.drift]));
  // 4) ไม่มีงบ + drift 35% ⇒ FULL · suspect-split ที่ขยับ 25–30% ⇒ LIGHT (ตัดสินจากค่า ไม่ใช่ชื่อ reason)
  const r4 = one({ symbol: 'USBB', reason: 'suspect-split-or-data', diffPct: 35 }, st);
  ok(r4.bucket === 'FULL' && r4.escalated === 'drift30', 'W11: ไม่มีงบ + drift 35% → FULL', JSON.stringify([r4.bucket, r4.escalated]));
  ok(one({ symbol: 'USBB', reason: 'suspect-split-or-data', diffPct: 28 }, st).bucket === 'LIGHT', 'W11: suspect-split ที่ขยับ 28% (≤30) ไม่มีงบ → LIGHT');
  ok(one({ symbol: 'USBB', reason: 'suspect-split-or-data' }, st).bucket === 'FULL', 'W11: suspect-split ไม่มีค่าขยับให้ดู → FULL (ไม่เดา)');
  ok(one({ symbol: 'USBB', reason: 'drift-gt-15pct', diffPct: 30 }, st).bucket === 'LIGHT', 'W11: ขยับ 30.0% พอดี ไม่ใช่ >30 → LIGHT');
  // 5) TH: เส้นตายส่งงบ SET ตกหลัง footer ⇒ FULL · ไม่มีเส้นตาย ⇒ LIGHT
  ok(st('THAA').after === true && st('THAA').source === 'set-deadline' && /2026-08-14/.test(st('THAA').detail), 'W11: TH footer 1 ก.ค. → เส้นตาย 14 ส.ค. ตกหลัง footer → มีงบใหม่', JSON.stringify(st('THAA')));
  ok(one({ symbol: 'THAA', reason: 'drift-gt-15pct', diffPct: 18 }, st).bucket === 'FULL', 'W11: TH เส้นตายผ่านหลัง footer → FULL');
  ok(st('THBB').after === false, 'W11: TH footer 20 ส.ค. (หลังเส้นตาย 14 ส.ค. ก่อน 14 พ.ย.) → ไม่มีงบใหม่', JSON.stringify(st('THBB')));
  ok(EC.thDeadlinesBetween('2025-12-01', '2026-03-05').join() === '2026-03-01', 'W11: เส้นตายงบปี = 31 ธ.ค. + 60 วัน (1 มี.ค.)', EC.thDeadlinesBetween('2025-12-01', '2026-03-05').join());
  ok(EC.thDeadlinesBetween('2026-05-15', '2026-05-15').length === 0 && EC.thDeadlinesBetween('2026-05-14', '2026-05-15').join() === '2026-05-15', 'W11: ช่วง (from, to] — เส้นตายตรงวัน footer ไม่นับ ตรงวันนี้นับ');
  // 6) ไม่รู้วันงบ ⇒ FULL
  ok(st('USCC').after === null, 'W11: US ไม่มี last + ไม่ใช้ SEC → null', JSON.stringify(st('USCC')));
  const r6 = one({ symbol: 'USCC', reason: 'drift-gt-15pct', diffPct: 16 }, st);
  ok(r6.bucket === 'FULL' && r6.escalated === 'stmt-unknown', 'W11: ไม่รู้วันงบ → FULL', JSON.stringify([r6.bucket, r6.escalated]));
  ok(one({ symbol: 'X', reason: 'drift-gt-15pct', diffPct: 16 }, null).bucket === 'FULL' && P.statementAfterOfWith(cal, () => null)('USAA').after === null, 'W11: ไม่มีตัวอ่านงบ/อ่าน footer ไม่ได้ → null → FULL');
  // SEC fallback (ฉีด fetcher — ห้ามยิง network)
  const urls = [];
  const fetchText = (u) => { urls.push(u); return u.includes('company_tickers') ? JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' }, 1: { cik_str: 1067983, ticker: 'BRK-B' } })
    : JSON.stringify({ filings: { recent: { form: ['8-K', '10-Q', '10-K/A', '4', '10-K'], filingDate: ['2026-09-01', '2026-08-01', '2026-09-10', '2026-09-15', '2026-05-01'] } } }); };
  const cache = new Map();
  ok(EC.secLastStatement('AAPL', { ua: 'test-ua', ciks: null, fetchText, cache }) === '2026-08-01', 'W11: SEC ใช้เฉพาะ 10-K/10-Q/20-F/40-F ต้นฉบับ (8-K, 10-K/A, Form 4 ไม่นับ)');
  EC.secLastStatement('BRK.B', { ua: 'test-ua', ciks: null, fetchText, cache });
  ok(urls.filter((u) => /company_tickers/.test(u)).length === 1 && /CIK0001067983/.test(urls[urls.length - 1]), 'W11: SEC — แคช ticker→CIK ต่อ process · จุด → ขีด · CIK เติม 10 หลัก', urls.join(' '));
  ok(EC.secLastStatement('NOPE', { ua: 'test-ua', ciks: null, fetchText, cache }) === null && EC.secLastStatement('AAPL', { ua: 'test-ua', ciks: null, fetchText: () => { throw new Error('net'); } }) === null, 'W11: SEC หา ticker ไม่เจอ/ดึงไม่ได้ → null ไม่ throw');
  const stSec = P.statementAfterOfWith({ symbols: {} }, () => '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', { today: '2026-09-22', isThai: () => false, sec: (x) => EC.secLastStatement(x, { ua: 'test-ua', ciks: null, fetchText, cache }) });
  ok(stSec('AAPL').after === true && stSec('AAPL').source === 'sec', 'W11: ไม่มี calendar last → ถอยไป SEC (10-Q 1 ส.ค. หลัง footer 1 ก.ค.)', JSON.stringify(stSec('AAPL')));
  // 7) EPS ต่างจาก vendor 40% แต่ไม่มีงบใหม่ ⇒ LIGHT + คำเตือน 2 ฐาน (ไม่เปลี่ยนโหมด)
  const dm = Pp.decideMode({ exists: true, rec: { bucket: 'LIGHT' }, lightRule: 'new', stmt: null });
  const eb = Pp.extraBlock({ lightRule: 'new', sym: 'A', mode: dm.mode, modeWhy: dm.why, prePatched: null, baseEPS: 5, epsTTM: 3, epsScreen: 40, snap: [], medWarn: [], hard: false });
  ok(dm.mode === 'UPDATE-LIGHT' && /โหมด \*\*UPDATE-LIGHT\*\*/.test(eb) && /⚠ EPS \(คำเตือน — ไม่เปลี่ยนโหมด\)/.test(eb) && /ใบ "EPS ฐาน" 5/.test(eb) && /vendor 3 \(GAAP TTM diluted\)/.test(eb) && !/ยกระดับจาก UPDATE-LIGHT/.test(eb), 'W11: EPS ต่าง 40% ไม่มีงบ → ยัง LIGHT + เตือนเห็นสองฐาน', eb);
  ok(Pp.decideMode({ exists: true, rec: {}, lightRule: 'new', stmt: { after: true, detail: 'x' } }).mode === 'UPDATE' && Pp.decideMode({ exists: true, rec: {}, lightRule: 'new', stmt: { after: null } }).mode === 'UPDATE' && Pp.decideMode({ exists: true, rec: { bucket: 'FULL' }, lightRule: 'new', stmt: { after: false } }).mode === 'UPDATE' && Pp.decideMode({ exists: false, rec: {}, lightRule: 'new' }).mode === 'NEW', 'W11: decideMode — มีงบ/ไม่รู้/bucket FULL = UPDATE · ไม่มีไฟล์ = NEW');
  // 8) --light-rule legacy คืนพฤติกรรมเดิม
  ok(T.parseLightRule('legacy', {}) === 'legacy' && T.parseLightRule(null, { LIGHT_RULE: 'legacy' }) === 'legacy' && T.parseLightRule(null, {}) === 'new' && T.parseLightRule('new', { LIGHT_RULE: 'legacy' }) === 'new', 'W11: parseLightRule — ค่า flag ชนะ env · default new');
  let bad = null; try { T.parseLightRule('foo', {}); } catch (e) { bad = e; }
  ok(bad && /new\|legacy/.test(bad.message), 'W11: --light-rule ค่าแปลก → throw');
  const legacyRow = T.triage([{ symbol: 'USAA', reason: 'drift-gt-15pct', diffPct: 40 }], { footerAgeOf: () => 30, lightRule: 'legacy', statementAfterOf: st })[0];
  ok(legacyRow.bucket === 'LIGHT' && legacyRow.stmt === undefined, 'W11: legacy → ไม่ดูงบ/ค่าขยับ (drift-gt = LIGHT เดิม)');
  ok(Pp.decideMode({ exists: true, rec: {}, lightRule: 'legacy', stmt: { after: false } }).mode === 'UPDATE', 'W11: legacy decideMode นอกคิว = UPDATE (พฤติกรรมเดิม)');
  const ebL = Pp.extraBlock({ lightRule: 'legacy', sym: 'A', mode: 'UPDATE', escalated: true, prePatched: null, baseEPS: 5, epsTTM: 3, epsScreen: 40, snap: [], medWarn: [], hard: false });
  ok(/ยกระดับจาก UPDATE-LIGHT เป็น UPDATE เต็ม/.test(ebL), 'W11: legacy → EPS screen ยังยกเป็น UPDATE เต็ม (บล็อก prep)');
  // ทุก reason ยังครอบคลุมภายใต้กฎใหม่
  for (const reason of Object.keys(T.BUCKET)) {
    const base = T.bucketOf(reason);
    for (const after of [true, false, null]) {
      const r = one({ symbol: 'USBB', reason, diffPct: 20 }, () => ({ after }));
      const isContent = ['PREPATCH', 'LIGHT', 'FULL'].includes(base);
      ok(isContent ? ['PREPATCH', 'LIGHT', 'FULL'].includes(r.bucket) : r.bucket === base, `W11: กฎใหม่ครอบ ${reason} (stmt=${after}) → ${r.bucket}`);
      if (isContent && after === true) ok(r.bucket === 'FULL', `W11: ${reason} + stmt=true → FULL`);
      // ไม่ทราบ: flip (PREPATCH) ห้ามยกเป็น worker · แถว worker (LIGHT/FULL) = FULL
      if (isContent && after === null) ok(base === 'PREPATCH' ? r.bucket === 'PREPATCH' : r.bucket === 'FULL', `W11: ${reason} + stmt=null → ${base === 'PREPATCH' ? 'PREPATCH' : 'FULL'}`, r.bucket);
    }
  }
  ok(one({ symbol: 'USBB', reason: 'mos-sign-flip' }, noStmt, { footerAgeOf: () => 120 }).bucket === 'LIGHT', 'W11: flip + ไม่มีงบ + footer >90 วัน → LIGHT (age เดิม)');
  ok(one({ symbol: 'USBB', reason: 'bad-chart' }, noStmt).bucket === 'FULL', 'W11: bad-chart = FULL เสมอ');
  // follow-up: ไม่ทราบวันงบ แยกชนิด · flip ไม่ถูกยกเป็น worker · สรุปใน preflight
  const unk = () => ({ after: null, kind: 'fetch-failed', detail: 'fetch-failed — ทดสอบ' });
  const rp = one({ symbol: 'USCC', reason: 'mos-sign-flip' }, unk);
  ok(rp.bucket === 'PREPATCH' && rp.stmtNote === 'statement-unknown' && rp.stmtKind === 'fetch-failed' && /fetch-failed/.test(rp.stmtWhy), 'W11: PREPATCH + null → PREPATCH + note statement-unknown (kind ใน stmtWhy)', JSON.stringify([rp.bucket, rp.stmtNote, rp.stmtWhy]));
  const rd = one({ symbol: 'USCC', reason: 'drift-gt-15pct', diffPct: 20 }, unk);
  ok(rd.bucket === 'FULL' && rd.escalated === 'stmt-unknown', 'W11: drift-20 + null → FULL', JSON.stringify([rd.bucket, rd.escalated]));
  ok(one({ symbol: 'USCC', reason: 'mos-sign-flip' }, unk, { footerAgeOf: () => 120 }).bucket === 'LIGHT', 'W11: PREPATCH + null + footer >90 วัน → LIGHT (age เดิม — เจตนาคงพฤติกรรมเก่า)');
  ok(one({ symbol: 'USAA', reason: 'mos-sign-flip' }, st).bucket === 'FULL' && one({ symbol: 'USBB', reason: 'mos-sign-flip' }, st).bucket === 'PREPATCH', 'W11: mos-sign-flip × stmt true → FULL · false → PREPATCH');
  // ชนิดของ unknown จาก SEC (ฉีด fetcher) — curl/SEC ล้ม ≠ ไม่มีข้อมูลผู้ยื่น
  const cache2 = new Map();
  const okTick = (u) => (u.includes('company_tickers') ? JSON.stringify({ 0: { cik_str: 1, ticker: 'FPI' }, 1: { cik_str: 2, ticker: 'ODD' }, 2: { cik_str: 3, ticker: 'BOOM' } })
    : /CIK0000000001/.test(u) ? JSON.stringify({ filings: { recent: { form: ['6-K', '6-K'], filingDate: ['2026-08-01', '2026-07-01'] } } })
    : /CIK0000000002/.test(u) ? JSON.stringify({ filings: { recent: { form: ['4'], filingDate: ['2026-08-01'] } } }) : (() => { throw new Error('curl exit 22'); })());
  ok(EC.secLookup('NOPE', { ua: 'test-ua', ciks: null, fetchText: okTick, cache: cache2 }).kind === 'no-cik' && EC.secLookup('FPI', { ua: 'test-ua', ciks: null, fetchText: okTick, cache: cache2 }).kind === '6k-only' && EC.secLookup('ODD', { ua: 'test-ua', ciks: null, fetchText: okTick, cache: cache2 }).kind === 'no-statement-forms' && EC.secLookup('BOOM', { ua: 'test-ua', ciks: null, fetchText: okTick, cache: cache2 }).kind === 'fetch-failed', 'W11: secLookup แยก kind — no-cik · 6k-only · no-statement-forms · fetch-failed');
  ok(EC.secLookup('AAPL', { ua: 'test-ua', ciks: null, fetchText: () => { throw new Error('boom'); }, cache: new Map() }).kind === 'fetch-failed', 'W11: curl/SEC ล้มตั้งแต่ ticker map → fetch-failed (ไม่ใช่ null เงียบ)');
  const stFail = P.statementAfterOfWith({ symbols: {} }, () => '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', { today: '2026-09-22', isThai: () => false, sec: (x) => EC.secLookup(x, { ua: 'test-ua', ciks: null, fetchText: okTick, cache: cache2 }) });
  ok(stFail('BOOM').after === null && stFail('BOOM').kind === 'fetch-failed' && stFail('NOPE').kind === 'no-cik' && stFail('FPI').kind === '6k-only', 'W11: statementAfterOfWith ส่ง kind ของ unknown ต่อ');
  ok(P.statementAfterOfWith({ symbols: {} }, () => '<p>ไม่มี footer</p>', { today: '2026-09-22', isThai: () => false })('ZZZ').kind === 'footer-unreadable', 'W11: footer อ่านไม่ได้ → kind footer-unreadable');
  const sumRows = P.plan([{ symbol: 'BOOM', reason: 'drift-gt-15pct', diffPct: 20 }, { symbol: 'FPI', reason: 'mos-sign-flip' }, { symbol: 'USBB', reason: 'drift-gt-15pct', diffPct: 20 }], '2026-09-22',
    { ageLimit: 0, footerAgeOf: () => 30, statementAfterOf: (x) => (x === 'USBB' ? { after: false } : stFail(x)) });
  const sumLine = P.unknownSummary(sumRows);
  ok(sumLine === '⚠ statement unknown: 2 (fetch-failed 1) · 6k-only 1', 'W11: preflight สรุป unknown — นับ fetch-failed แยก', sumLine);
  ok(P.unknownSummary(P.plan([{ symbol: 'USBB', reason: 'drift-gt-15pct', diffPct: 20 }], '2026-09-22', { ageLimit: 0, footerAgeOf: () => 30, statementAfterOf: () => ({ after: false }) })) === null, 'W11: ไม่มี unknown → ไม่พิมพ์บรรทัดสรุป');
  ok(P.upsertRow(null, sumRows[0]).stmtKind === 'fetch-failed', 'W11: upsertRow เก็บ stmtKind ลง state');
  // --light-rule ลงทะเบียนใน args.js: ทั้งสองรูป · ก่อน/หลัง symbol · symbol ต้องไม่เป็น LEGACY
  {
    const A2 = require('../tools/queue/args.js');
    const forms = [['prep', 'AAPL', '--light-rule', 'legacy'], ['prep', '--light-rule', 'legacy', 'AAPL'], ['prep', 'AAPL', '--light-rule=legacy'], ['prep', '--light-rule=legacy', 'AAPL']];
    for (const f of forms) {
      let r; try { r = A2.parseArgs(f); } catch (e) { r = { err: e.message }; }
      ok(r.sym === 'AAPL' && r.val && r.val('--light-rule') === 'legacy' && r.cmd === 'prep', `W11: args — ${f.join(' ')} → sym AAPL · light-rule legacy`, JSON.stringify([r.cmd, r.sym, r.err]));
    }
    const sh2 = A2.parseArgs(['ship', 'AAPL', '--light-rule', 'legacy']);
    ok(sh2.sym === 'AAPL' && sh2.cmd === 'ship', 'W11: ship รับ --light-rule แต่ไม่ถือเป็น symbol');
    let e2 = null; try { A2.parseArgs(['prep', 'AAPL', '--light-rule']).val('--light-rule'); } catch (e) { e2 = e; }
    ok(e2 && /--light-rule ต้องมีค่า/.test(e2.message), 'W11: --light-rule ไม่มีค่า → error');
  }
  // ── SEC_USER_AGENT / แผนที่ CIK ที่ commit / --sec-refresh-ciks / --sec-probe (offline ทั้งหมด) ──
  {
    const throwing = () => { throw new Error('ห้ามยิง network'); };
    let calls = 0;
    const counted = () => { calls++; throw new Error('ห้ามยิง network'); };
    // ไม่มี UA + ไม่มีแผนที่ ⇒ no-ua โดยไม่แตะ fetcher เลย (mutation: ถ้าเผลอยิง จะนับ calls)
    const nu = EC.secLookup('AAPL', { ua: null, ciks: null, fetchText: counted, cache: new Map() });
    ok(nu.kind === 'no-ua' && nu.date === null && calls === 0, 'W11/SEC: ไม่มี SEC_USER_AGENT + ไม่มีแผนที่ → no-ua และไม่มีการเรียก network', JSON.stringify(nu) + ' calls=' + calls);
    const saved = process.env.SEC_USER_AGENT; delete process.env.SEC_USER_AGENT;
    ok(EC.secLookup('AAPL', { ciks: null, fetchText: throwing, cache: new Map() }).kind === 'no-ua', 'W11/SEC: env SEC_USER_AGENT ว่าง → no-ua (ไม่ใช่ 403/fetch-failed)');
    if (saved !== undefined) process.env.SEC_USER_AGENT = saved;
    // มีแผนที่ที่ commit: ไม่ขอ company_tickers · ไม่มี UA ก็ยิง data.sec.gov ด้วย Mozilla/5.0 ได้
    const seen = [];
    const subs = (u, ua) => { seen.push([u, ua]); return JSON.stringify({ filings: { recent: { form: ['10-Q'], filingDate: ['2026-08-01'] } } }); };
    const m1 = EC.secLookup('AAPL', { ua: null, ciks: { AAPL: '0000320193', 'BRK-B': '1067983' }, fetchText: subs, cache: new Map() });
    ok(m1.date === '2026-08-01' && m1.cik === '0000320193' && seen.length === 1 && /data\.sec\.gov\/submissions\/CIK0000320193\.json/.test(seen[0][0]) && seen[0][1] === 'Mozilla/5.0', 'W11/SEC: มีแผนที่ + ไม่มี UA → ดึงเฉพาะ submissions ด้วย UA สำรอง ไม่ขอ company_tickers', JSON.stringify(seen));
    ok(EC.secLookup('BRK.B', { ua: null, ciks: { 'BRK-B': '1067983' }, fetchText: subs, cache: new Map() }).cik === '1067983'.padStart(10, '0'), 'W11/SEC: แผนที่ — จุด → ขีด · CIK เติม 10 หลัก');
    const nc = EC.secLookup('NOPE', { ua: 'ua-x', ciks: { AAPL: '320193' }, fetchText: throwing, cache: new Map() });
    ok(nc.kind === 'no-cik', 'W11/SEC: มีแผนที่แต่ไม่มี ticker → no-cik โดยไม่ยิง network', JSON.stringify(nc));
    // ไม่มีแผนที่ + มี UA ⇒ ขอ company_tickers ด้วย UA นั้น
    const seen2 = [];
    const both = (u, ua) => { seen2.push([u, ua]); return u.includes('company_tickers') ? JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' } }) : JSON.stringify({ filings: { recent: { form: ['10-K'], filingDate: ['2026-05-01'] } } }); };
    const w = EC.secLookup('AAPL', { ua: 'ua-x', ciks: null, fetchText: both, cache: new Map() });
    ok(w.date === '2026-05-01' && seen2[0][0].includes('www.sec.gov/files/company_tickers.json') && seen2[0][1] === 'ua-x' && seen2[1][1] === 'ua-x', 'W11/SEC: ไม่มีแผนที่ + มี UA → ขอ company_tickers ด้วย UA ที่ตั้ง', JSON.stringify(seen2));
    // loadCiks
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ciks-'));
    ok(EC.loadCiks(path.join(tmp, 'ไม่มี.json')) === null, 'W11/SEC: loadCiks ไม่มีไฟล์ → null');
    fs.writeFileSync(path.join(tmp, 'bad.json'), '{oops'); fs.writeFileSync(path.join(tmp, 'ok.json'), '{"AAPL":"0000320193"}');
    ok(EC.loadCiks(path.join(tmp, 'bad.json')) === null && EC.loadCiks(path.join(tmp, 'ok.json')).AAPL === '0000320193', 'W11/SEC: loadCiks ไฟล์พัง → null · ไฟล์ดี → object');
    ok(!fs.existsSync(EC.CIKS_FILE) || EC.loadCiks() !== undefined, 'W11/SEC: CIKS_FILE ชี้ tools/sec-ciks.json');
    // --sec-refresh-ciks
    const tk = () => JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' }, 1: { cik_str: 1067983, ticker: 'BRK-B' }, 2: { cik_str: 1046179, ticker: 'TSM' } });
    const target = path.join(tmp, 'sec-ciks.json');
    fs.writeFileSync(target, '{"OLD":"0000000001"}\n');
    const symbols = [['AAPL', 'AAPL'], ['BBL', 'BBL.BK'], ['BRK.B', 'BRK-B'], ['GHOST', 'GHOST']];
    const r0 = EC.secRefreshCiks({ ua: null, fetchText: throwing, file: target, symbols });
    ok(r0.ok === false && /no-ua/.test(r0.why) && fs.readFileSync(target, 'utf8') === '{"OLD":"0000000001"}\n', 'W11/SEC: refresh ไม่มี UA → ไม่ยิง network · ไฟล์เดิมไม่ถูกแตะ', r0.why);
    const r1x = EC.secRefreshCiks({ ua: 'ua-x', fetchText: throwing, file: target, symbols });
    ok(r1x.ok === false && /fetch-failed/.test(r1x.why) && fs.readFileSync(target, 'utf8') === '{"OLD":"0000000001"}\n', 'W11/SEC: refresh ดึงล้ม → ไฟล์เดิมไม่ถูกแตะ + บอกเหตุผล', r1x.why);
    const r2x = EC.secRefreshCiks({ ua: 'ua-x', fetchText: () => '{}', file: target, symbols });
    ok(r2x.ok === false && fs.readFileSync(target, 'utf8') === '{"OLD":"0000000001"}\n', 'W11/SEC: refresh ได้ map ว่าง → ไม่เขียนทับ');
    const r3x = EC.secRefreshCiks({ ua: 'ua-x', fetchText: tk, file: target, symbols });
    const written = JSON.parse(fs.readFileSync(target, 'utf8'));
    ok(r3x.ok && JSON.stringify(written) === JSON.stringify({ AAPL: '0000320193', 'BRK.B': '0001067983' }) && r3x.missing.join() === 'GHOST' && !('BBL' in written) && !('TSM' in written), 'W11/SEC: refresh เขียนเฉพาะ ticker US ที่มีรายงาน (ตัด TH/ที่ไม่มีรายงาน) · เติม 10 หลัก · รายงาน missing', JSON.stringify(written));
    // map ของ SEC ไม่ว่างแต่ไม่ตรงสักตัว → ไม่เขียน (ไม่ทิ้ง `{}`) · เขียนสำเร็จ → ไม่เหลือ .tmp
    const rNone = EC.secRefreshCiks({ ua: 'ua-x', fetchText: () => JSON.stringify({ 0: { cik_str: 1, ticker: 'ZZZ' } }), file: target, symbols });
    ok(rNone.ok === false && /ไม่มี ticker ของเราตรง/.test(rNone.why) && JSON.stringify(JSON.parse(fs.readFileSync(target, 'utf8'))) === JSON.stringify(written) && !fs.existsSync(target + '.tmp'), 'W11/SEC: refresh — SEC map ไม่ว่างแต่ไม่ตรงสักตัว → ไม่เขียน · ok=false (ทาง exit 1) · ไฟล์เดิมคงอยู่', rNone.why);
    ok(fs.readdirSync(tmp).filter((f) => /\.tmp$/.test(f)).length === 0, 'W11/SEC: refresh เขียนแบบ atomic — สำเร็จแล้วไม่เหลือ .tmp');
    // FPI: 20-F/40-F อย่างเดียว = ไม่ทราบ (kind fpi) — งบไตรมาสอยู่ใน 6-K ที่ไม่นับ · ผู้ยื่นในประเทศ/ที่ย้ายมา 10-Q = ok
    const fx = (forms, dates) => (u) => (/company_tickers/.test(u) ? JSON.stringify({}) : JSON.stringify({ filings: { recent: { form: forms, filingDate: dates } } }));
    const lk = (forms, dates) => EC.secLookup('X', { ua: null, ciks: { X: '7' }, fetchText: fx(forms, dates), cache: new Map() });
    const sixk = Array.from({ length: 30 }, () => '6-K'), sixkD = Array.from({ length: 30 }, (_, i) => `2026-09-${String(1 + (i % 28)).padStart(2, '0')}`);
    const tsm = lk(['20-F', ...sixk], ['2026-04-16', ...sixkD]);
    ok(tsm.kind === 'fpi' && tsm.date === null && tsm.cik === '0000000007', 'W11/SEC: รูปแบบ TSM (20-F ปีละครั้ง + 6-K เยอะ ไม่มี 10-Q) → kind fpi · date null', JSON.stringify(tsm));
    const dom = lk(['10-Q', '10-K', '8-K'], ['2026-08-01', '2026-02-01', '2026-09-01']);
    ok(dom.kind === null && dom.date === '2026-08-01', 'W11/SEC: ผู้ยื่นในประเทศ (10-Q + 10-K) → ok (kind null) วัน 10-Q ล่าสุด', JSON.stringify(dom));
    const f40 = lk(['40-F', '6-K'], ['2026-03-01', '2026-08-01']);
    ok(f40.kind === 'fpi' && f40.date === null, 'W11/SEC: 40-F อย่างเดียว → fpi', JSON.stringify(f40));
    const sw = lk(['10-Q', '20-F'], ['2026-08-01', '2025-04-01']);
    ok(sw.kind === null && sw.date === '2026-08-01', 'W11/SEC: 20-F เก่า + 10-Q ใหม่ (ย้ายมาเป็นผู้ยื่นในประเทศ) → ok', JSON.stringify(sw));
    const sw2 = lk(['20-F', '10-K'], ['2026-04-01', '2025-04-01']);
    ok(sw2.kind === null && sw2.date === '2026-04-01', 'W11/SEC: มี 10-K อยู่ด้วย → ok และใช้วันล่าสุดของทุกฟอร์มงบ', JSON.stringify(sw2));
    const stFpi = P.statementAfterOfWith({ symbols: {} }, () => '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', { today: '2026-09-22', isThai: () => false, sec: () => tsm });
    ok(stFpi('X').after === null && stFpi('X').kind === 'fpi', 'W11/SEC: statementAfterOfWith ส่ง kind fpi ต่อ');
    const rowsFpi = P.plan([{ symbol: 'X', reason: 'mos-sign-flip' }, { symbol: 'Y', reason: 'drift-gt-15pct', diffPct: 20 }], '2026-09-22', { ageLimit: 0, footerAgeOf: () => 30, statementAfterOf: () => stFpi('X') });
    ok(rowsFpi[0].bucket === 'PREPATCH' && rowsFpi[0].stmtKind === 'fpi' && rowsFpi[1].bucket === 'FULL', 'W11/SEC: fpi ปฏิบัติเหมือน unknown อื่น — flip คง PREPATCH · แถว worker = FULL', JSON.stringify(rowsFpi.map((r) => [r.symbol, r.bucket, r.stmtKind])));
    ok(P.unknownSummary(rowsFpi) === '⚠ statement unknown: 2 (fetch-failed 0) · fpi 2', 'W11/SEC: สรุป preflight มี · fpi N', P.unknownSummary(rowsFpi));
    ok(/kind=fpi$/.test(EC.secProbe(['X'], { ua: null, ciks: { X: '7' }, fetchText: fx(['20-F', '6-K'], ['2026-04-16', '2026-09-10']) })[0]), 'W11/SEC: --sec-probe แสดง kind=fpi');
    // --sec-probe
    const probeFetch = (u) => (u.includes('company_tickers') ? JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' }, 1: { cik_str: 1046179, ticker: 'TSM' }, 2: { cik_str: 9, ticker: 'BOOM' } })
      : /CIK0000320193/.test(u) ? JSON.stringify({ filings: { recent: { form: ['10-Q', '8-K'], filingDate: ['2026-08-01', '2026-09-01'] } } })
      : /CIK0001046179/.test(u) ? JSON.stringify({ filings: { recent: { form: ['6-K'], filingDate: ['2026-08-01'] } } }) : (() => { throw new Error('403'); })());
    const pl = EC.secProbe(['AAPL', 'TSM', 'NOPE', 'BOOM'], { ua: 'ua-x', ciks: null, fetchText: probeFetch });
    ok(/^AAPL\s+cik=0000320193 latest=2026-08-01 kind=ok$/.test(pl[0]) && /kind=6k-only$/.test(pl[1]) && /kind=no-cik$/.test(pl[2]) && /kind=fetch-failed$/.test(pl[3]), 'W11/SEC: --sec-probe พิมพ์ CIK · วันงบล่าสุด · kind (ok|6k-only|no-cik|fetch-failed)', pl.join(' | '));
    ok(/kind=no-ua$/.test(EC.secProbe(['AAPL'], { ua: null, ciks: null, fetchText: throwing })[0]), 'W11/SEC: --sec-probe ไม่มี UA → kind=no-ua');
    // triage + สรุป preflight กรณีผสม · stmtNote ลง state
    const stMix = P.statementAfterOfWith({ symbols: {} }, () => '<footer>ข้อมูล ณ 1 ก.ค. 2569</footer>', { today: '2026-09-22', isThai: () => false,
      sec: (x) => (x === 'AAA' ? EC.secLookup(x, { ua: null, ciks: null, fetchText: throwing }) : x === 'BBB' ? EC.secLookup(x, { ua: 'u', ciks: null, fetchText: throwing, cache: new Map() }) : EC.secLookup(x, { ua: 'u', ciks: { CCC: '5' }, fetchText: () => JSON.stringify({ filings: { recent: { form: ['6-K'], filingDate: ['2026-08-01'] } } }) }))});
    const rowsMix = P.plan([{ symbol: 'AAA', reason: 'mos-sign-flip' }, { symbol: 'BBB', reason: 'drift-gt-15pct', diffPct: 20 }, { symbol: 'CCC', reason: 'mos-sign-flip' }, { symbol: 'AAA2', reason: 'drift-gt-15pct', diffPct: 20 }], '2026-09-22',
      { ageLimit: 0, footerAgeOf: () => 30, statementAfterOf: (x) => stMix(x === 'AAA2' ? 'AAA' : x) });
    const by2 = Object.fromEntries(rowsMix.map((r) => [r.symbol, r]));
    ok(by2.AAA.bucket === 'PREPATCH' && by2.AAA.stmtKind === 'no-ua' && by2.AAA.stmtNote === 'statement-unknown' && by2.AAA2.bucket === 'FULL' && by2.BBB.bucket === 'FULL' && by2.CCC.bucket === 'PREPATCH', 'W11/SEC: no-ua ปฏิบัติเหมือน unknown อื่น — flip คง PREPATCH · แถว worker = FULL', JSON.stringify(rowsMix.map((r) => [r.symbol, r.bucket, r.stmtKind])));
    const mixLine = P.unknownSummary(rowsMix);
    ok(mixLine === '⚠ statement unknown: 4 (fetch-failed 1 · no-ua 2) · 6k-only 1', 'W11/SEC: สรุป preflight แบบผสม แสดง no-ua', mixLine);
    ok(P.upsertRow(null, by2.AAA).stmtNote === 'statement-unknown', 'W11: upsertRow เก็บ stmtNote ลง state');
  }
  // BUG-001 · BUG-008
  const hsN = Pp.hardStock({}, { baseEPS: 2 }, { epsTTM: -0.4 });
  ok(hsN.hard && /vendor EPS TTM ≤ 0/.test(hsN.why) && !Pp.hardStock({}, { baseEPS: 2 }, { epsTTM: 1 }).hard, 'W11/BUG-001: vendor EPS TTM ≤ 0 → หุ้นยาก (pre-profit) แม้ EPS ฐานใบเก่าเป็นบวก');
  const eOld = Pp.extraBlock({ lightRule: 'new', sym: 'A', mode: 'UPDATE-LIGHT', prePatched: null, priceFresh: true, priceDate: '2026-09-21', lastSession: '2026-09-21', oldPrice: 10, price: 11, epsScreen: null, snap: [], medWarn: [], hard: false });
  const eStale = Pp.extraBlock({ lightRule: 'new', sym: 'A', mode: 'UPDATE-LIGHT', prePatched: '2026-09-10', priceFresh: false, priceDate: '2026-09-10', lastSession: '2026-09-21', epsScreen: null, snap: [], medWarn: [], hard: false, marketOpen: false });
  ok(/ห้ามรัน update-prices ซ้ำ/.test(eOld) && !/ยังไม่ได้ pre-patch/.test(eOld), 'W11/BUG-008: priceDate ≥ session ล่าสุด → ราคาสดแล้วแม้ state ไม่มี prePatched');
  ok(/ยังไม่สด/.test(eStale) && /update-prices.js --write --force --closed A/.test(eStale) && !/ห้ามรัน update-prices ซ้ำ/.test(eStale), 'W11/BUG-008: priceDate เก่ากว่า session → บอกให้รัน update-prices แม้ state มี prePatched');
  ok(Pp.lastSessionISO(false, new Date('2026-09-20T12:00:00Z')) === '2026-09-18' && Pp.lastSessionISO(false, new Date('2026-09-22T12:00:00Z')) === '2026-09-21', 'W11/BUG-008: lastSessionISO US — อาทิตย์ → ศุกร์ · ช่วงเช้า ET วันอังคารก่อนปิด → จันทร์');
}

// ── 23) v3 (Plan 2b Task 3) — queue tools อ่าน reports/<SYM>.json ผ่าน tools/report-source.js ──
let v3PrepatchPromise = null;   // Plan 4a fix1 (Review Focus 3) — prep() เป็น async ⇒ tally ต้องรอ
//   ★ sandbox ใต้ os.tmpdir() (หัวไฟล์: ห้ามอ่าน reports/) — ใบ v3 = ZTS-real ที่เซ็นแล้ว · ใบ v2 = AAPL-v2 fixture
{
  const RS = require('../tools/report-source.js');
  const Sh = require('../tools/queue/ship.js');
  const Pc = require('../tools/queue/postcheck.js');
  const Pp = require('../tools/queue/prep.js');
  const P = require('../tools/queue/preflight.js');
  const V3DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-v3-'));
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'v3', 'ZTS-real.json'), path.join(V3DIR, 'ZTS.json'));
  fs.copyFileSync(path.join(ROOT, 'test', 'fixtures', 'AAPL-v2.html'), path.join(V3DIR, 'AAPL.html'));
  try {
    // ship
    ok(Sh.STOCK_FILES('ZTS').includes('reports/ZTS.json') && Sh.STOCK_FILES('ZTS').includes('reports/ZTS.html'), 'v3/ship: STOCK_FILES มีทั้ง .html และ .json (กรองไฟล์ที่มีจริงตอน add)');
    ok(Sh.reportAiModel('ZTS', V3DIR) === 'Claude Sonnet 5', 'v3/ship: ai-model ของ trailer มาจาก meta.aiModel', String(Sh.reportAiModel('ZTS', V3DIR)));
    ok(Sh.reportAiModel('AAPL', V3DIR) === 'Claude Opus 4.8' && Sh.reportAiModel('NOPE', V3DIR) === null, 'v3/ship: ใบ v2 ยังอ่าน <meta ai-model> · ไม่มีไฟล์ = null');
    const pb = Sh.prepatchBlockers([
      { path: 'reports/NEWV3.json', untracked: true, v3: true, headHash: null, workHash: 'aaaaaaaaaaaa' },
      { path: 'reports/ZTS.json', untracked: false, v3: true, headHash: 'bbbbbbbbbbbb', workHash: 'bbbbbbbbbbbb' },
      { path: 'reports/OGE.json', untracked: false, v3: true, headHash: 'cccccccccccc', workHash: 'dddddddddddd' },
      { path: 'reports/ICC.json', untracked: false, v3: true, headHash: null, workHash: 'eeeeeeeeeeee' },
      { path: 'reports/README.md', untracked: true },
      { path: 'reports/KLAC.html', untracked: false, headFooterISO: '2026-09-10', workFooterISO: '2026-09-10' },
    ]);
    ok(pb.foreign.join(',') === 'reports/README.md' && pb.blocked.join(',') === 'NEWV3,OGE' && pb.unreadable.join(',') === 'ICC',
      'v3/ship (4b): .json market-only (hash เท่า) = ผ่าน · hash ต่าง (worker เขียน — Review Focus 2) / ไฟล์ใหม่ = blocked · อ่าน hash ไม่ได้ = unreadable · ไฟล์อื่น = foreign', JSON.stringify(pb));
    const pbRef = Sh.prepatchRefusal(pb) || '';
    ok(/reports\/README\.md ไม่ใช่ใบรายงาน/.test(pbRef) && /OGE ถูกวิเคราะห์ใหม่แล้ว/.test(pbRef) && !/ZTS/.test(pbRef) && Sh.prepatchRefusal({ blocked: [], foreign: [] }) === null,
      'v3/ship (4b): prepatchRefusal ยังปฏิเสธ foreign (ไฟล์อื่นใต้ reports/) + blocked · ใบ .json market-only ไม่อยู่ในข้อความ · ว่าง = null', pbRef);
    const fta = Sh.filesToAdd('BBL', (f) => f !== 'reports/BBL.html' && f !== 'tools/seeds.json', (f) => f === 'reports/BBL.html');
    ok(fta.includes('reports/BBL.json') && fta.includes('reports/BBL.html') && !fta.includes('tools/seeds.json'), 'v3/ship (4b): filesToAdd รวม .html ที่ถูกลบ (tracked-deleted) · ไม่รวมไฟล์ที่ไม่มี', fta.join(','));
    const mp = Sh.migratePlan(['BBL', 'ZTS', 'NEW1'], (s) => ({ BBL: { json: true, html: false, headHtml: true, headJson: false, migrated: true }, ZTS: { json: true, html: false, headHtml: false, headJson: true }, NEW1: { json: true, html: false, headHtml: false, headJson: false } })[s]);
    ok(mp.files.join(',') === 'reports/BBL.json,reports/BBL.html' && mp.refusals.length === 2 && /ZTS/.test(mp.refusals[0]) && /NEW1/.test(mp.refusals[1]),
      'v3/ship (4b): migratePlan — BBL (HEAD .html · worktree .json) = migrate · ZTS (HEAD .json อยู่แล้ว) / NEW1 (ไม่มีใน HEAD) = refuse', JSON.stringify(mp));
    // review M-2: .json ที่ไม่มี meta.migratedFrom (worker save ทับ ไม่ใช่ convert) = refuse · probe จริงอ่านผ่าน isMigratedDoc (fixture ไม่มี migratedFrom = false)
    const mp3 = Sh.migratePlan(['CASY', 'CASY'], () => ({ json: true, html: false, headHtml: true, headJson: false, migrated: false }));
    ok(!mp3.files.length && mp3.refusals.length === 1 && mp3.refusals[0] === 'CASY: ไม่ใช่ใบที่ migrate (ไม่มี meta.migratedFrom) — ใช้ ship CASY', 'v3/ship (4b fix M-2 · N-2): ไม่มี meta.migratedFrom = refuse · symbol ซ้ำนับครั้งเดียว', JSON.stringify(mp3));
    const mp4 = Sh.migratePlan(['BBL', 'BBL'], () => ({ json: true, html: false, headHtml: true, headJson: false, migrated: true }));
    ok(mp4.files.join() === 'reports/BBL.json,reports/BBL.html', 'v3/ship (4b fix N-2): migratePlan dedupe "BBL BBL"', JSON.stringify(mp4));
    ok(Sh.isMigratedDoc(path.join(V3DIR, 'ZTS.json')) === false && Sh.isMigratedDoc(path.join(V3DIR, 'NOPE.json')) === false, 'v3/ship (4b fix M-2): isMigratedDoc — fixture ไม่มี meta.migratedFrom / ไม่มีไฟล์ = false');
    { const mz = JSON.parse(fs.readFileSync(path.join(V3DIR, 'ZTS.json'), 'utf8')); mz.meta.migratedFrom = { updated: '2026-09-01', v2Hash: 'abcdef012345' }; fs.writeFileSync(path.join(V3DIR, 'MIG.json'), JSON.stringify(mz));
      ok(Sh.isMigratedDoc(path.join(V3DIR, 'MIG.json')) === true, 'v3/ship (4b fix M-2): isMigratedDoc — มี meta.migratedFrom = true'); fs.unlinkSync(path.join(V3DIR, 'MIG.json')); }
    const mp2 = Sh.migratePlan(['A', 'B'], (s) => ({ A: { json: false, html: true, headHtml: true, headJson: false }, B: { json: true, html: true, headHtml: true, headJson: false } })[s]);
    ok(!mp2.files.length && /A: ไม่มี reports\/A\.json/.test(mp2.refusals[0]) && /B: reports\/B\.html ยังอยู่/.test(mp2.refusals[1]), 'v3/ship (4b): migratePlan — ยังไม่ convert / .html ยังอยู่ = refuse', JSON.stringify(mp2));
    // Plan 4c-prep Task 1 (#67): คู่ hash ของ ship --prepatch ใช้ IO.prepatchHash — แก้ meta.aiModel อย่างเดียว = blocked
    const zts = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'v3', 'ZTS-real.json'), 'utf8'));
    const hp = Sh.v3HashPair(JSON.stringify(zts), () => ({ ...zts, meta: { ...zts.meta, aiModel: 'Claude Opus 5' } }));
    const hpM = Sh.v3HashPair(JSON.stringify(zts), () => ({ ...zts, market: { ...zts.market, px: zts.market.px * 1.01 } }));
    const hpBad = Sh.v3HashPair('{not json', () => zts);
    const pb67 = Sh.prepatchBlockers([{ path: 'reports/ZTS.json', untracked: false, v3: true, ...hp }, { path: 'reports/OGE.json', untracked: false, v3: true, ...hpM }]);
    ok(hp.headHash !== hp.workHash && pb67.blocked.join(',') === 'ZTS' && hpBad.headHash === null,
      'v3/ship (4c-prep #67): aiModel-only edit = blocked · market-only = passes · HEAD JSON เสีย = null (unreadable)', JSON.stringify({ hp, hpM, pb67 }));
    // skipVerify (batch runner): ใช้ได้เฉพาะคู่ --no-push — ไม่งั้นล้มก่อนรันอะไร
    let sv = ''; try { Sh.shipMigrate('BBL', { skipVerify: true }); } catch (e) { sv = e.message; }
    ok(/skipVerify ใช้ได้เฉพาะกับ --no-push/.test(sv), 'v3/ship (4c-prep): shipMigrate skipVerify ต้องคู่ noPush (runner verify เองก่อน push)', sv);
    // ship --migrate: ล้มก่อน verify ทุกทาง (ห้ามรัน npm run verify/convert จริงในเทส) — ไม่มี symbol / ใบไม่มีจริง
    const thr = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
    ok(/อย่างน้อย 1 ตัว/.test(thr(() => Sh.shipMigrate('', { noPush: true })) || ''), 'v3/ship (4b): shipMigrate ไม่มี symbol → throw ก่อน verify');
    ok(/ZZNOPE1: ไม่มี reports\/ZZNOPE1\.json/.test(thr(() => Sh.shipMigrate('zznope1', { noPush: true })) || ''), 'v3/ship (4b): shipMigrate ใบที่ไม่ได้ convert → refuse ก่อน verify (ตัวพิมพ์เล็กถูกยกเป็นใหญ่)');
    const QA = require('../tools/queue/args.js');
    const qa = QA.parseArgs(['ship', '--migrate', 'BBL CASY', '--no-push']);
    ok(qa.val('--migrate') === 'BBL CASY' && qa.sym === '' && qa.has('--no-push') && QA.VALUE_FLAGS.has('--migrate'), 'v3/ship (4b): --migrate เป็น VALUE_FLAG — รายชื่อในเครื่องหมายคำพูดไม่กลายเป็น positional sym', JSON.stringify({ sym: qa.sym, positional: qa.positional }));
    const mv = Sh.prepatchBlockers(Sh.parsePorcelain('R  reports/X.html -> reports/X.json').map((e) => ({ path: e.path, from: e.from, untracked: e.isNew || e.from != null, headFooterISO: '2026-09-01', workFooterISO: '2026-09-01' })));
    ok(mv.blocked.join(',') === 'X' && !mv.foreign.length && /X ถูกวิเคราะห์ใหม่แล้ว/.test(Sh.prepatchRefusal(mv) || ''), 'v3/ship (4b): git mv .html → .json = blocked (ยังปฏิเสธ — migrate ใช้ ship --migrate · Review Focus 4)', JSON.stringify(mv));
    // prep — Plan 4a: ใบ v3 เข้า prep ได้ (ตัวปฏิเสธใบ v3 ของ Plan 2b ถูกถอด) · reportSource ให้รูปเดียวกันทั้ง v2/v3
    ok(!Object.keys(Pp).some((k) => /^checkNot/.test(k) && /V3$/.test(k)) && typeof Pp.reportSource === 'function', 'v3/prep (4a): ตัวปฏิเสธใบ v3 (Plan 2b) ถูกถอดจาก exports — prep รับใบ v3', Object.keys(Pp).join());
    const srcV3 = Pp.reportSource('ZTS', V3DIR, false);
    ok(srcV3.kind === 'v3' && srcV3.price === 71.33 && srcV3.currency === 'USD' && srcV3.th === false && srcV3.doc && srcV3.doc.symbol === 'ZTS'
      && /<html/i.test(srcV3.html) && srcV3.lite && srcV3.lite.analysisDate === '2026-09-22',
      'v3/prep (4a): reportSource ใบ v3 → kind v3 · price จาก market.px · currency · doc · html ที่ render แล้ว · lite', JSON.stringify({ kind: srcV3.kind, price: srcV3.price, currency: srcV3.currency, th: srcV3.th, html: srcV3.html.slice(0, 20) }));
    const srcV2 = Pp.reportSource('AAPL', V3DIR, false);
    ok(srcV2.kind === 'v2' && srcV2.doc === null && srcV2.html === fs.readFileSync(path.join(V3DIR, 'AAPL.html'), 'utf8') && srcV2.currency === 'USD' && Number.isFinite(srcV2.price),
      'v3/prep (4a): reportSource ใบ v2 → html ดิบเหมือนเดิม · doc null', JSON.stringify({ kind: srcV2.kind, price: srcV2.price }));
    const srcNew = Pp.reportSource('NEWCO', V3DIR, true);
    ok(srcNew.kind === null && srcNew.html === '' && srcNew.th === true && srcNew.price === null && srcNew.doc === null, 'v3/prep (4a): ไม่มีใบ → kind null · th จาก --th');
    // Review Focus 1: .json เสีย → throw ข้อความของ RS.load (ไม่ใช่ stack จาก reportSource)
    fs.writeFileSync(path.join(V3DIR, 'BROKEN.json'), '{ not json');
    let brokenErr = null; try { Pp.reportSource('BROKEN', V3DIR, false); } catch (e) { brokenErr = e.message; }
    ok(/JSON เสีย/.test(brokenErr || ''), 'v3/prep (4a): ใบ v3 ที่ JSON เสีย → throw "JSON เสีย" (Review Focus 1)', brokenErr);
    fs.unlinkSync(path.join(V3DIR, 'BROKEN.json'));
    // snapshotDiffV3 — อ่าน doc ตรง (ไม่ใช่ regex บน HTML)
    const zdoc = RS.load('ZTS', V3DIR).doc;
    const sdOk = Pp.snapshotDiffV3(zdoc, { target: 101.5, analysts: 19, lo52: 70.5, hi52: 149, divYieldPct: 2.97 });
    ok(sdOk.length === 0, 'v3/prep (4a): snapshotDiffV3 — เป้า/52wk/ปันผลตรง (≤2% / ≤3% / ≤0.3pp) → ไม่มีบรรทัด', JSON.stringify(sdOk));
    const sdDiff = Pp.snapshotDiffV3(zdoc, { target: 120, analysts: 20, lo52: 60, hi52: 149, divYieldPct: 4.5 });
    ok(sdDiff.length === 3 && /analyst\.target 100\.94 → 120 \(n=20\)/.test(sdDiff[0]) && /กรอบ 52 สัปดาห์ ใบ 70\.26–148\.79 · vendor 60–149/.test(sdDiff[1]) && /fundamentals\.dps 2\.12 → ปันผล % ใบ 2\.97 · vendor 4\.5/.test(sdDiff[2]),
      'v3/prep (4a): snapshotDiffV3 — เป้า/52wk/ปันผลต่าง → 3 บรรทัดชี้ path ของ JSON', JSON.stringify(sdDiff));
    // Review Focus 2: ใบที่ไม่มี analyst/range52w/dps → ไม่พิมพ์ undefined
    const bare = { ...zdoc, analyst: undefined, fundamentals: { ...zdoc.fundamentals, dps: undefined }, market: { ...zdoc.market, range52w: undefined } };
    const sdBare = Pp.snapshotDiffV3(bare, { target: 120, analysts: 20, lo52: 60, hi52: 149, divYieldPct: 4.5 });
    ok(sdBare.length === 0 && !JSON.stringify(sdBare).includes('undefined'), 'v3/prep (4a): snapshotDiffV3 — ช่องที่ใบไม่มี = เงียบ (Review Focus 2)', JSON.stringify(sdBare));
    // extraBlock — ใบ v3 UPDATE ชี้ STEP 5U · ไม่มีประโยค v2 "SKILL 5B ข้อ 3" · ไม่ชวนรัน update-prices/pick-brand
    const ebV3 = Pp.extraBlock({ sym: 'ZTS', mode: 'UPDATE', v3: true, priceFresh: true, priceDate: '2026-09-24', lastSession: '2026-09-24', oldPrice: 71.33, price: 71.33, baseEPS: 5.5, epsTTM: 5.6, epsScreen: 1.8, snap: [], medWarn: [], hard: false, hardWhy: '' });
    ok(/★ ใบ v3 UPDATE — ทำตาม SKILL STEP 5U: node tools\/report\.js export ZTS → แก้ \.work\/ZTS\.json → node tools\/report\.js save ZTS/.test(ebV3) && !/SKILL 5B ข้อ 3/.test(ebV3)
      && /ห้าม apply-edits\/Write ลง reports\//.test(ebV3) && !/apply-edits/.test(ebV3.replace('ห้าม apply-edits/Write ลง reports/', ''))   // apply-edits ปรากฏได้เฉพาะในข้อห้าม
      && !/update-prices มี lock/.test(ebV3) && /ไม่รัน update-prices\/pick-brand/.test(ebV3),
      'v3/prep (4a): extraBlock ใบ v3 UPDATE → บรรทัด STEP 5U (export → แก้ .work → save) · ไม่มีประโยค v2', ebV3);
    const ebV3L = Pp.extraBlock({ sym: 'ZTS', mode: 'UPDATE-LIGHT', v3: true, priceFresh: true, priceDate: '2026-09-24', lastSession: '2026-09-24', oldPrice: 71.33, price: 71.33, baseEPS: 5.5, epsTTM: 5.6, epsScreen: 1.8, snap: [], medWarn: [], hard: false, hardWhy: '' });
    ok(/save ZTS --light/.test(ebV3L) && /cron เป็นเจ้าของราคา/.test(ebV3L)
      && !/SKILL 5B ข้อ 3/.test(ebV3L) && /ไม่รัน update-prices\/pick-brand/.test(ebV3L) && /ห้าม apply-edits\/Write ลง reports\//.test(ebV3L)
      && /allowlist ของ save --light \(meta\.analysisDate · meta\.aiModel · meta\.sources · meta\.priceNote · analyst\.\* · fundamentals\.dps · ทุกช่อง prose\/text/.test(ebV3L),
      'v3/prep (4a): extraBlock ใบ v3 UPDATE-LIGHT → save --light + allowlist ของ save --light (มี meta.priceNote) + บอกว่า cron เป็นเจ้าของราคา · ไม่มีประโยค v2', ebV3L);
    // fix1 I-1: ราคายังไม่สด — ใบ v3 ห้าม worker รัน update-prices (controller pre-patch ก่อน spawn) · ใบ v2 ข้อความเดิม
    const ebV3S = Pp.extraBlock({ sym: 'ZTS', mode: 'UPDATE', v3: true, priceFresh: false, priceDate: '2026-09-21', lastSession: '2026-09-24', oldPrice: 71.33, price: 71.33, baseEPS: 5.5, epsTTM: 5.6, epsScreen: 1.8, snap: [], medWarn: [], hard: false, hardWhy: '', marketOpen: false });
    ok(/worker ห้ามรัน/.test(ebV3S) && /ทางสำรอง: .*--strict-gate --closed ZTS/.test(ebV3S) && !/โหมด UPDATE รัน/.test(ebV3S) && /ยังไม่สด \(priceDate 2026-09-21 < session ล่าสุด 2026-09-24\)/.test(ebV3S) && !/ตลาดเปิดอยู่/.test(ebV3S),
      'v3/prep (4a fix1 · 4b M-4): extraBlock ใบ v3 ราคายังไม่สด → ทางสำรองของ controller (--strict-gate) · worker ห้ามรัน (ไม่มีคำสั่ง "โหมด UPDATE รัน")', ebV3S.split('\n')[1]);
    const ebV3SO = Pp.extraBlock({ sym: 'ZTS', mode: 'UPDATE', v3: true, priceFresh: null, snap: [], medWarn: [], hard: false, hardWhy: '', marketOpen: true });
    ok(/ยังไม่สด \(ยังไม่ได้ pre-patch\) — ใบ v3/.test(ebV3SO) && /\(ตลาดเปิดอยู่ — ใช้ราคาปิดรอบล่าสุดและวิเคราะห์ได้ทันที\)/.test(ebV3SO) && /worker ห้ามรัน/.test(ebV3SO),
      'v3/prep (4a fix1): ใบ v3 ยังไม่ pre-patch + ตลาดเปิด → stamp เดียวกับ v2 + ใช้ราคาปิดรอบก่อน', ebV3SO.split('\n')[1]);
    const ebV2S = Pp.extraBlock({ sym: 'A', mode: 'UPDATE', v3: false, priceFresh: false, priceDate: '2026-09-21', lastSession: '2026-09-24', oldPrice: 1, price: 1, baseEPS: 1, epsTTM: 1, epsScreen: 0, snap: [], medWarn: [], hard: false, hardWhy: '', marketOpen: false });
    ok(/โหมด UPDATE รัน `node tools\/update-prices\.js --write --force --closed A` ตาม SKILL STEP 1 ได้/.test(ebV2S) && !/worker ห้ามรัน/.test(ebV2S) && !/pre-patch มือ/.test(ebV2S),
      'v3/prep (4a fix1): extraBlock ใบ v2 ราคายังไม่สด → ข้อความเดิม (worker รัน update-prices ตาม SKILL STEP 1)', ebV2S.split('\n')[1]);
    const ebV2 = Pp.extraBlock({ sym: 'AAPL', mode: 'UPDATE', v3: false, priceFresh: true, priceDate: '2026-09-24', lastSession: '2026-09-24', oldPrice: 1, price: 1, baseEPS: 1, epsTTM: 1, epsScreen: 0, snap: [], medWarn: [], hard: false, hardWhy: '' });
    ok(!/STEP 5U/.test(ebV2) && /SKILL 5B ข้อ 3/.test(ebV2) && /pick-brand\/update-prices มี lock แล้ว/.test(ebV2), 'v3/prep (4a): extraBlock ใบ v2 ไม่เปลี่ยน (ยังมีประโยค 5B ข้อ 3 · ไม่มี STEP 5U)');
    // fix1 M-1 (Review Focus 3): ใบ v3 ที่แถว state เป็น PREPATCH → checkNotPrepatch ปฏิเสธก่อนยิง network ใด ๆ
    //   state = QUEUE_DIR ชั่วคราวของไฟล์นี้ (บรรทัดบนสุด) · reports = V3DIR ผ่าน o.reportsDir · run ที่ throw = พิสูจน์ว่าไม่ถึง prep-stock
    //   prep เป็น async แต่ทุกอย่างก่อน checkNotPrepatch เป็น sync ⇒ promise ถูก reject แล้วตอนคืนค่า — คืน state เดิมทันทีได้
    {
      const S = require('../tools/queue/state.js');
      const before = S.load();
      S.save({ ...before, stocks: { ...before.stocks, ZTS: { bucket: 'PREPATCH' } } });
      let netCalls = 0;
      try {
        v3PrepatchPromise = Pp.prep('ZTS', { reportsDir: V3DIR, run: () => { netCalls++; throw new Error('network must not be called'); },
          medianBlock: () => { netCalls++; throw new Error('network must not be called'); },
          statementAfterOf: () => { netCalls++; throw new Error('network must not be called'); },   // re-review R-2: ปฏิเสธก่อนค้นวันงบ (SEC) ด้วย
          sec: () => { netCalls++; throw new Error('network must not be called'); } })
          .then(() => ok(false, 'v3/prep (4a fix1): ใบ v3 + PREPATCH → prep ต้องปฏิเสธ (Review Focus 3)', 'resolved'),
            (e) => ok(/ZTS เป็น PREPATCH/.test(e.message) && netCalls === 0, 'v3/prep (4a fix1): ใบ v3 + bucket PREPATCH → checkNotPrepatch ปฏิเสธก่อน network (Review Focus 3)', `${e.message} · netCalls=${netCalls}`));
      } finally { S.save({ ...before }); }   // สำเนา = เขียนทับทั้งก้อน (object จาก load() จะรวมเฉพาะส่วนที่เปลี่ยน)
    }
    // final review M-4: prep() ใบ v3 เดินจบ offline (buildCtx บนหน้า render · ★ 5U ใน .md · ไม่มี sidecar · คืน mode)
    //   reportSource อ่าน V3DIR แบบ sync ก่อน await แรก ⇒ finally ข้างล่างลบ V3DIR ได้ · .md ลง QUEUE_DIR ชั่วคราว (บรรทัดบนสุด)
    {
      const S = require('../tools/queue/state.js');
      const ZOUT = `=== PREP ZTS (UPDATE) ===\n✅ ราคา 2 แหล่งต่าง 0.10% (≤2%) — ผ่าน\n[1] Yahoo quoteSummary (ZTS):\n    price=71.33 epsTTM=5.9 epsFwd=6.3 PE=12.1 target=90 (n=20) 52wk=60–120\n[2] StockAnalysis (quote/zts):\n    price=71.3 (ณ Sep 24) epsTTM=5.9 PE=12.1 target=90 (20) 52wk=60–120`;
      const e2e = Pp.prep('ZTS', { reportsDir: V3DIR, run: () => ({ code: 0, out: ZOUT, err: '' }), sec: null, mode: 'UPDATE',
        medianBlock: async () => ({ text: '=== ตัวคูณมัธยฐานย้อนหลัง: ZTS ===', warn: [], r: null }), statementAfterOf: () => null })
        .then((r) => {
          const md = fs.readFileSync(path.join(S.PREP_DIR, 'ZTS.md'), 'utf8');
          ok(md.includes('★ ใบ v3 UPDATE — ทำตาม SKILL STEP 5U') && !fs.existsSync(path.join(S.PREP_DIR, 'ZTS.json')) && r.mode === 'UPDATE',
            'v3/prep (4a final M-4): prep() ใบ v3 เดินจบ offline — .md มี ★ 5U · ไม่มี sidecar .json · คืน UPDATE', JSON.stringify({ mode: r.mode, sidecar: fs.existsSync(path.join(S.PREP_DIR, 'ZTS.json')) }));
        }, (e) => ok(false, 'v3/prep (4a final M-4): prep() ใบ v3 เดินจบ offline', e && e.message))
        .finally(() => { try { fs.unlinkSync(path.join(S.PREP_DIR, 'ZTS.md')); } catch (_) { /* ไม่มีไฟล์ = assert ข้างบนฟ้องแล้ว */ } const st = S.load(); delete st.stocks.ZTS; S.save(st); });
      v3PrepatchPromise = Promise.all([v3PrepatchPromise, e2e]);
      const ebN1 = Pp.extraBlock({ sym: 'ZTS', mode: 'UPDATE', v3: true, lightRule: 'legacy', priceFresh: true, priceDate: '2026-09-24', lastSession: '2026-09-24', oldPrice: 1, price: 1, baseEPS: 1, epsTTM: 1, epsScreen: 0, snap: [], medWarn: [], hard: false, hardWhy: '' });
      ok(/UPDATE-LIGHT ตาม 5C ข้อ 2\) \(ใบ v3: STEP 5U\)/.test(ebN1), 'v3/prep (4a final N-1): บรรทัด EPS screen ที่อ้าง 5C ข้อ 2 ต่อท้าย (ใบ v3: STEP 5U) เฉพาะใบ v3', ebN1);
      const ebN1v2 = Pp.extraBlock({ sym: 'AAPL', mode: 'UPDATE', v3: false, lightRule: 'legacy', priceFresh: true, priceDate: '2026-09-24', lastSession: '2026-09-24', oldPrice: 1, price: 1, baseEPS: 1, epsTTM: 1, epsScreen: 0, snap: [], medWarn: [], hard: false, hardWhy: '' });
      ok(/UPDATE-LIGHT ตาม 5C ข้อ 2\)$/m.test(ebN1v2) && !/STEP 5U/.test(ebN1v2), 'v3/prep (4a final N-1 · re-review nit): ใบ v2 ไม่ได้ suffix (ใบ v3: STEP 5U)', ebN1v2);
    }
    // postcheck
    const src = RS.load('ZTS', V3DIR);
    src.doc.prose.mos += ' เคยซื้อขายที่ $55.55';
    const hay = Pc.oldPriceHaystack(src);
    ok(Pc.findOldPrice(hay, 55.55).length === 1 && !hay.includes('"market"') && !hay.includes('71.33'), 'v3/postcheck: grep ราคาเดิมค้างเฉพาะ prose (P.proseFields) ไม่ใช่ market/JSON');
    ok(Pc.oldPriceHaystack(RS.load('AAPL', V3DIR)) === fs.readFileSync(path.join(V3DIR, 'AAPL.html'), 'utf8'), 'v3/postcheck: ใบ v2 ยัง grep ทั้งไฟล์เหมือนเดิม');
    // preflight
    const liteOf = (s) => RS.metaLite(s, V3DIR);
    const rows = P.plan([{ symbol: 'ZTS', reason: 'drift-gt-15pct', diffPct: 20 }, { symbol: 'AAPL', reason: 'drift-gt-15pct', diffPct: 20 }], '2026-09-22',
      { ageLimit: 0, footerAgeOf: () => 30, lightRule: 'legacy', liteOf });
    const byS = Object.fromEntries(rows.map((r) => [r.symbol, r]));
    ok(byS.ZTS.v3 === true && byS.ZTS.oldPrice === 71.33 && byS.ZTS.currency === 'USD' && byS.AAPL.v3 === false && byS.AAPL.currency === 'USD',
      'v3/preflight: ราคาเดิม/สกุลของใบ v3 มาจาก market.px/currency', JSON.stringify(rows.map((r) => [r.symbol, r.v3, r.oldPrice, r.currency])));
    const pt = P.patchTargets(rows, { usOpen: false, setOpen: false, allowIntraday: false });
    ok(pt.target.join(',') === 'ZTS,AAPL' && pt.v3.join(',') === 'ZTS' && pt.skippedV3 === undefined, 'v3/preflight (4b): ใบ v3 เข้า pre-patch อัตโนมัติ (แทน skippedV3 + บรรทัดคำสั่งมือ) · ใบ v2 เข้าเหมือนเดิม', JSON.stringify(pt));
    ok(byS.ZTS.bucket === 'LIGHT' && !byS.ZTS.skip && typeof P.v3Lines === 'undefined', 'v3/preflight (4b): แถวใบ v3 LIGHT/FULL ไม่มีบรรทัดคำสั่งมือแล้ว (v3Lines ถูกถอด) — pre-patch อัตโนมัติแล้ว prep ตามปกติ', JSON.stringify([byS.ZTS.bucket, Object.keys(P)]));
    const rowsFlip = P.plan([{ symbol: 'ZTS', reason: 'mos-sign-flip', diffPct: 3, flaggedAt: '2026-09-22' }], '2026-09-22', { ageLimit: 0, footerAgeOf: () => 30, lightRule: 'legacy', liteOf });
    const ptFlip = P.patchTargets(rowsFlip, { usOpen: false, setOpen: false, allowIntraday: false });
    ok(rowsFlip[0].bucket === 'PREPATCH' && ptFlip.target.join() === 'ZTS' && ptFlip.v3.join() === 'ZTS' && !/pre-patch มือ|commit เอง/.test(P.manualSteps(rowsFlip)),
      'v3/preflight (4b): แถวใบ v3 PREPATCH (flip) เข้า pre-patch อัตโนมัติ → จบที่ ship --prepatch เหมือนใบ v2 (ไม่มีคำสั่ง pre-patch มือ/commit เอง)', JSON.stringify([rowsFlip[0].bucket, ptFlip]));
    const ptSkip = P.patchTargets([{ symbol: 'ZTS', v3: true, bucket: 'LIGHT', skip: 'fresh', currency: 'USD' }, { symbol: 'Z2', v3: true, bucket: 'DELIST', skip: null, currency: 'USD' }, { symbol: 'Z3', v3: true, bucket: 'PLUMBING', skip: null, currency: 'USD' }], { usOpen: false, setOpen: false, allowIntraday: false });
    ok(!ptSkip.target.length && !ptSkip.v3.length, 'v3/preflight (4b): ใบ v3 ที่ skip/DELIST/PLUMBING ไม่เข้า pre-patch (กติกาเดียวกับ v2 — prePatchList)', JSON.stringify(ptSkip));
    const ptUS = P.patchTargets(rows, { usOpen: true, setOpen: false, allowIntraday: false });
    ok(ptUS.skippedUS.join() === 'ZTS,AAPL' && !ptUS.v3.length, 'v3/preflight (4b): ใบ v3 ตลาดเปิด → ข้ามเหมือนใบ v2 (v3 ⊆ target)', JSON.stringify(ptUS));
    const cal = { symbols: { ZTS: { last: '2026-09-25' } } };
    const lite = { analysisDate: '2026-09-22', currency: 'THB' };
    const html = '<script type="application/json" id="stock-meta">{"currency":"THB"}</script><footer>ข้อมูล ณ 22 ก.ย. 2569</footer>';
    ok(P.earningsAfterOfWith(cal, () => lite)('ZTS') === true && P.earningsAfterOfWith(cal, () => html)('ZTS') === true, 'v3/preflight: earningsAfterOf อ่าน metaLite ได้เหมือน html');
    const sa = (read) => P.statementAfterOfWith(cal, read, { today: '2026-09-30', sec: null })('ZTS');
    ok(JSON.stringify(sa(() => lite)) === JSON.stringify(sa(() => html)), 'v3/preflight: statementAfterOf จาก metaLite = จาก html (วันวิเคราะห์ + สกุล TH)', JSON.stringify([sa(() => lite), sa(() => html)]));
    // ── fix round 1 (review Task 3): prepatch fail closed บน porcelain ที่ประดิษฐ์ขึ้น (ส่วนบริสุทธิ์ ไม่แตะ git) ──
    const asEntries = (rows) => rows.map((e) => ({ path: e.path, from: e.from, untracked: e.isNew || e.from != null, headFooterISO: '2026-09-01', workFooterISO: '2026-09-01' }));
    const fz = (rows) => { const r = Sh.prepatchBlockers(asEntries(rows)); return { r, refusal: Sh.prepatchRefusal(r) }; };
    // (a) path ที่ git quote (มีช่องว่าง) — โหมดข้อความ quote · -z ไม่ quote · และถ้าหลุดมาดิบ ๆ ก็ยังเป็น foreign
    const qT = Sh.parsePorcelain('?? "reports/ZTS copy.json"');
    ok(qT[0].path === 'reports/ZTS copy.json' && fz(qT).r.foreign.join() === 'reports/ZTS copy.json' && fz(qT).refusal, 'v3/ship fix1a: "reports/ZTS copy.json" (quoted) → แกะ quote → foreign', JSON.stringify(qT));
    const qZ = Sh.parsePorcelainZ('?? reports/ZTS copy.json\0 M reports/KLAC.html\0');
    ok(qZ.length === 2 && fz(qZ).r.foreign.join() === 'reports/ZTS copy.json' && !fz(qZ).r.blocked.length, 'v3/ship fix1a: -z ไม่ quote → foreign · ใบ v2 ที่แก้ไม่โดน', JSON.stringify(qZ));
    ok(Sh.prepatchBlockers([{ path: '"reports/ZTS copy.json"', untracked: true }]).foreign.join() === '"reports/ZTS copy.json"', 'v3/ship fix1a: path quote ดิบที่ไม่ได้แกะ ยังเป็น foreign (/^"?reports\\//)');
    ok(Sh.unquotePath('"reports/\\303\\251.json"') === 'reports/é.json' && Sh.unquotePath('reports/A.html') === 'reports/A.html', 'v3/ship fix1a: unquotePath แกะเลขฐานแปด UTF-8 · ไม่มี quote = คืนเดิม');
    // (b) โฟลเดอร์ย่อย + ตัวพิมพ์ .HTML
    const nest = Sh.parsePorcelainZ(' M reports/sub/Y.html\0?? reports/sub/Z.html\0 M reports/ZTS.HTML\0');
    ok(fz(nest).r.foreign.join() === 'reports/sub/Y.html,reports/sub/Z.html,reports/ZTS.HTML' && !fz(nest).r.blocked.length && !fz(nest).r.unreadable.length,
      'v3/ship fix1b: reports/sub/*.html และ .HTML = foreign (ไม่ใช่ใบ v2 ระดับบนสุด)', JSON.stringify(fz(nest).r));
    // (c) rename/copy — ต้นทางถูกเก็บ · ปลายทางใบ v2 = blocked (ไม่มีใน HEAD) · ต้นทาง/ปลายทางที่ไม่ใช่ใบ v2 = foreign
    const rz = Sh.parsePorcelainZ('R  reports/NEW.html\0reports/OLD.json\0R  reports/B.html\0reports/A.html\0R  old/X.html\0reports/X.html\0C  reports/K.json\0reports/K.html\0');
    ok(rz.length === 4 && rz[0].from === 'reports/OLD.json' && rz[0].path === 'reports/NEW.html', 'v3/ship fix1c: parsePorcelainZ rename = ปลายทาง\\0ต้นทาง', JSON.stringify(rz));
    const rr = fz(rz).r;
    ok(rr.foreign.join() === 'old/X.html' && rr.blocked.join() === 'NEW,B,K', 'v3/ship fix1c (4b): rename/copy ระหว่างใบรายงาน (.html↔.json) = blocked (ปลายทางไม่มีใน HEAD) · ย้ายออกนอก reports/ = foreign', JSON.stringify(rr));
    const rT = Sh.parsePorcelain('R  reports/A.html -> reports/B.html\nR  "reports/a b.json" -> reports/C.html');
    ok(rT[0].from === 'reports/A.html' && rT[1].from === 'reports/a b.json' && fz(rT).r.blocked.join() === 'B,C' && fz(rT).r.foreign.join() === 'reports/a b.json', 'v3/ship fix1c: parsePorcelain เก็บ from (แกะ quote) · rename .html→.html = blocked', JSON.stringify(fz(rT).r));
    // ใบที่ลบ (.json) — ไม่เข้า candidates ⇒ ไม่ถูก git add/commit (commit "price: …" จำกัด path ด้วย -- ) · ขึ้นใน delNote แทน
    const del = Sh.prepatchCandidates(Sh.parsePorcelainZ(' D reports/ZTS.json\0D  reports/OLD.html\0 M reports/KLAC.html\0'));
    ok(del.deleted.map((e) => e.path).join() === 'reports/ZTS.json,reports/OLD.html' && del.candidates.map((e) => e.path).join() === 'reports/KLAC.html' && Sh.commitArgs('m', ['reports/KLAC.html']).slice(-2).join() === '--,reports/KLAC.html',
      'v3/ship fix1: ใบ .json ที่ลบ → deleted (ไม่เข้า pre-patch commit ที่จำกัด path)', JSON.stringify(del));
    // ── Plan 4a: คิวตามอายุนับใบ v3 (ถอดตัวกรอง !e.v3 — prep รับใบ v3 แล้ว) ──
    ok(P.listReportsFS(V3DIR).join() === 'AAPL,ZTS', 'v3/preflight (4a): listReportsFS นับใบ v3 ด้วย (เรียงชื่อ)', P.listReportsFS(V3DIR).join());
    const aq = P.ageQueue('2026-09-24', { listReports: () => P.listReportsFS(V3DIR), footerAgeOf: () => 400 });
    ok(aq.map((r) => r.symbol).join() === 'AAPL,ZTS', 'v3/preflight (4a): ใบ v3 ที่เก่าเกิน STALE_DAYS เข้าคิวอายุ (Review Focus 5)', JSON.stringify(aq));
    const aqReal = P.ageQueue('2030-01-01', { listReports: () => ['ZTS'], footerAgeOf: (s) => require('../tools/queue/footer-date.js').ageDays(RS.metaLite(s, V3DIR).analysisDate, '2030-01-01') });
    ok(aqReal.length === 1 && aqReal[0].symbol === 'ZTS' && aqReal[0].footerAge > 1000, 'v3/preflight (4a fix1): อายุของใบ v3 มาจาก meta.analysisDate จริง → เข้าคิวอายุ', JSON.stringify(aqReal));
    const ptAge = P.patchTargets(P.plan([], '2026-09-24', { ageLimit: 5, footerAgeOf: () => 400, lightRule: 'legacy', liteOf, listReports: () => P.listReportsFS(V3DIR) }), { usOpen: false, setOpen: false, allowIntraday: false });
    ok(ptAge.target.join() === 'AAPL,ZTS' && ptAge.v3.join() === 'ZTS' && ptAge.skippedV3 === undefined, 'v3/preflight (4b): แถวอายุของใบ v3 เข้า pre-patch อัตโนมัติ (ทาง gate ของ update-prices) · ใบ v2 เข้าเหมือนเดิม', JSON.stringify(ptAge));
    // ── fix round 1: postcheck haystack ครอบป้าย legs/custom/extras headers · จุดที่เจอบอกเป็น path ของ JSON ──
    const s2 = RS.load('ZTS', V3DIR);
    s2.doc.legs[0].label += ' @ $55.55';
    s2.doc.metrics.custom[0].label += ' $55.55';
    s2.doc.extras = [{ after: 'valuation', title: 't', headers: ['ราคา $55.55', 'x'], rows: [] }];
    s2.doc.prose.mos += ' เคยซื้อขายที่ $55.55';
    const h2 = Pc.oldPriceHits(s2, 55.55);
    ok(h2.map((h) => h.where).sort().join() === 'extras[0].headers[0],legs[0].label,metrics.custom[0].label,prose.mos', 'v3/postcheck fix3: ป้าย legs[].label · metrics.custom[].label · extras[].headers + prose → ขึ้นเป็น path', JSON.stringify(h2));
    const hv2 = Pc.oldPriceHits({ v3: false, raw: 'a\nราคา $55.55\n' }, 55.55);
    ok(hv2.length === 1 && hv2[0].where === 'L2', 'v3/postcheck fix3: ใบ v2 ยังบอกเป็น L<บรรทัด>', JSON.stringify(hv2));
  } finally { fs.rmSync(V3DIR, { recursive: true, force: true }); }
}

// ── 24) Plan 4b fix M-4: preflight pre-patch wiring (prePatchStep + deps ฉีด) — ไม่ยิง update-prices/check-reports/git จริง ──
{
  const P = require('../tools/queue/preflight.js');
  const TODAY = '2026-09-25';
  const mk = (outs) => {
    const calls = [], musts = [], logs = [], saves = [];
    const deps = { run: (cmd, args) => { calls.push([cmd, ...args]); return outs.shift(); }, must: (cmd, args) => { musts.push([cmd, ...args]); return { code: 0, out: '' }; },
      save: (s) => saves.push(JSON.parse(JSON.stringify(s))), log: (x) => logs.push(x), out: () => {} };
    return { deps, calls, musts, logs, saves };
  };
  const rowsOf = (syms) => syms.map((symbol) => ({ symbol }));
  // (a) v3 ล้วน: update-prices ครั้งเดียว (--force --strict-gate) · ไม่ยิง check-reports · ไม่ checkout · ประทับเฉพาะใบที่มีบรรทัดผล
  {
    const syms = ['ZTS', 'OGE', 'ICC', 'KO'];
    const UP = ['✓ ZTS        71.33 → 72.1 (+1.1%) · v3 market @2026-09-24 · MOS −5.2%', '⚠ OGE: gate ตก (E27) · --strict-gate ไม่เขียน', '⚠ ICC        fetch fail: HTTP 429',
      '= KO         v3 ไม่มี session ใหม่ — 60 @2026-09-24 เท่าเดิม ไม่เขียน', 'ℹ v3-lane: 4 ใบ · อัปเดต 1 · ไม่เปลี่ยน 1 · freeze 1 · ล้ม 1 · ข้ามเพราะตลาดเปิด 0 · ข้าม not-on-exchange 0'].join('\n');
    const m = mk([{ code: 0, out: UP, err: '' }]);
    const rows = rowsOf(syms), s = { stocks: { OGE: { prePatched: '2026-09-01' } } };
    P.prePatchStep({ target: syms, v3: syms }, rows, s, TODAY, m.deps);
    ok(m.calls.length === 1 && m.calls[0].join(' ') === 'node tools/update-prices.js --write --force --strict-gate --closed ZTS OGE ICC KO' && !m.musts.length,
      'preflight wiring (4b M-4): ใบ v3 ล้วน → update-prices --write --force --strict-gate ครั้งเดียว · ไม่ยิง check-reports · ไม่ git checkout', JSON.stringify({ calls: m.calls, musts: m.musts }));
    ok(s.stocks.ZTS.prePatched === TODAY && s.stocks.KO.prePatched === TODAY && s.stocks.OGE.prePatchRejected === TODAY && !s.stocks.ICC && rows[1].prePatchRejected === TODAY && !rows[0].prePatchRejected && !rows[2].prePatchRejected,
      'preflight wiring (4b M-4): applyGateResult บนใบ v3 ลบใบที่ไม่มีผล (ICC ไม่ถูกประทับ) · strict-gate reject = prePatchRejected (state + rows)', JSON.stringify(s.stocks));
    ok(m.logs.includes('\nℹ v3 pre-patch: เขียน 1 · ไม่เปลี่ยน 1 · ปฏิเสธ 1 (gate ใต้ lock · ไม่เขียนไฟล์) · ล้ม 0 — OGE[strict-gate]')
      && m.logs.includes('⚠ v3 ICC: ไม่พบบรรทัดผล pre-patch (fetch fail/อ่านใบไม่ได้/ตลาดเปิด — ดูด้านบน) · ไม่ประทับสถานะ · prep ตัดสินความสดจาก priceDate เอง')
      && !m.logs.some((l) => /gate หลัง pre-patch|⛔/.test(l)) && m.saves.length === 1,
      'preflight wiring (4b M-4): บรรทัด ℹ v3 pre-patch + ⚠ ไม่พบบรรทัดผล · ไม่มีบรรทัด gate ของ v2 / ⛔ · save ครั้งเดียว', JSON.stringify(m.logs));
  }
  // (b) ผสม v2+v3: check-reports เฉพาะใบ v2 · checkout เฉพาะ .html ของใบ v2 ที่ตก · ใบ v3 ไม่ถูกคืน
  {
    const m = mk([{ code: 0, out: '✓ ZTS        71.33 → 72.1 (+1.1%) · v3 market @2026-09-24 · MOS −5.2%\n✓ AAPL       200 → 201 (+0.5%)', err: '' },
      { code: 1, out: '✗ AAPL.html      41/43 ผ่าน — 2 ปัญหา\n    ✗ [E15] x', err: '' }]);
    const rows = rowsOf(['AAPL', 'ZTS']), s = { stocks: {} };
    P.prePatchStep({ target: ['AAPL', 'ZTS'], v3: ['ZTS'] }, rows, s, TODAY, m.deps);
    ok(m.calls.length === 2 && m.calls[1].join(' ') === 'node test/check-reports.js AAPL' && m.musts.length === 1 && m.musts[0].join(' ') === 'git checkout -- reports/AAPL.html',
      'preflight wiring (4b M-4): ผสม → check-reports เฉพาะใบ v2 · คืนไฟล์เฉพาะ reports/AAPL.html', JSON.stringify({ calls: m.calls, musts: m.musts }));
    ok(s.stocks.AAPL.prePatchRejected === TODAY && s.stocks.ZTS.prePatched === TODAY && rows[0].prePatchRejected === TODAY && !rows[1].prePatchRejected,
      'preflight wiring (4b M-4): ใบ v2 ตก = prePatchRejected · ใบ v3 เขียนแล้ว = prePatched', JSON.stringify(s.stocks));
  }
  // (c) invariant: ภายใต้ --strict-gate ห้ามมีบรรทัด "✓ … --force เขียนทั้งที่ gate ตก" — เจอ = throw ก่อนประทับ/บันทึกอะไร
  {
    const m = mk([{ code: 0, out: '✓ ZTS        71.33 → 90 (+26.2%) · v3 market @2026-09-24 · MOS 3% · ⚠ --force เขียนทั้งที่ gate ตก E27 (patch ทำให้ตก) — npm run verify จะไม่ผ่านจนกว่าจะแก้', err: '' }]);
    const s = { stocks: {} };
    let err = null; try { P.prePatchStep({ target: ['ZTS'], v3: ['ZTS'] }, rowsOf(['ZTS']), s, TODAY, m.deps); } catch (e) { err = e.message; }
    ok(/--strict-gate แต่ update-prices ยังเขียนใบ v3 ทั้งที่ gate ตก — ZTS · คืนไฟล์: git checkout -- reports\/ZTS\.json/.test(err || '') && !Object.keys(s.stocks).length && !m.saves.length,
      'preflight wiring (4b I-1): forced ต้องว่างภายใต้ --strict-gate — ถ้าไม่ว่าง throw ก่อนประทับ state', err);
  }
  ok(P.PREPATCH_FLAGS.join(' ') === '--write --force --strict-gate --closed', 'preflight (4b I-1): flag ของ pre-patch = --write --force --strict-gate', P.PREPATCH_FLAGS.join(' '));
}

// ── Plan 4b final review M-4: prep ใบ v3 ราคายังไม่สด = ทางสำรอง (preflight pre-patch ให้แล้วตามปกติ) · คำสั่งมือมี --strict-gate
{
  const PR = require('../tools/queue/prep.js');
  const base = { sym: 'ZZZQ', mode: 'UPDATE-LIGHT', v3: true, priceFresh: false, priceDate: '2026-09-24', lastSession: '2026-09-25', snap: [], medWarn: [] };
  const txt = (i) => [].concat(PR.extraBlock(i)).join('\n');
  const t1 = txt(base);
  ok(t1.includes('ใบ v3: ปกติ preflight pre-patch ให้แล้ว · ทางสำรอง: controller รัน `node tools/update-prices.js --write --force --strict-gate --closed ZZZQ` ก่อน spawn'),
    'prep (4b M-4): ใบ v3 ราคาไม่สด → ถ้อยคำทางสำรอง + --strict-gate', t1.slice(0, 400));
  ok(!/--write --force ZZZQ/.test(t1), 'prep (4b M-4): ไม่มีคำสั่ง pre-patch มือที่ไม่มี --strict-gate');
  ok(txt({ ...base, marketOpen: true }).includes('(ตลาดเปิดอยู่ — ใช้ราคาปิดรอบล่าสุดและวิเคราะห์ได้ทันที)'), 'prep (4b M-4): ตลาดเปิด → ใช้ราคาปิดรอบก่อน');
}

// ── โหมดเร็ว (fast/full/news/ship --batch · 26 ธ.ค. 69) — AI และเว็บเป็นตัวจำลองทั้งหมด ──
const fastPromise = (async () => {
  const F = require('../tools/queue/fast.js'), N = require('../tools/queue/news.js'), SH = require('../tools/queue/ship.js');
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/v3/ZTS.json'), 'utf8'));
  const md = (eps, x) => `หัว\n=== PREP ZZ ===\n    Shares Outstanding=440,000,000 (440M)\n                TTM  FY2025  FY2024\n    Revenue   9,600   9,400   9,000\n    NetIncome 2,760   2,720   2,500\n    EPS(dil)  ${eps}    6.13    5.40\n    FCF       2,350   2,300   2,100\n    ROE%      52.5    52    50\n    Cash      1,000   900   800\n    Debt      6,000   6,000   6,000\n${x || ''}\n=== TAGS ===\nลับ`;
  const pack = F.parsePack(md('6.30'));
  ok(pack.hasTTM && pack.ttm.eps === 6.3 && pack.ttm.revenue === 9.6e9 && pack.ttm.netDebt === 5e9 && pack.ttm.shares === 440000000 && !pack.text.includes('ลับ'), 'fast: parsePack อ่านคอลัมน์ TTM + ตัดส่วนนอกข้อมูล', JSON.stringify(pack.ttm));
  const r = F.roll(doc, pack, 12.5);
  const histText = md('6.30', '— P/E (5Y)\n2023-12-31 EPS 5 → P/E 20x\n2024-12-31 EPS 6 → P/E 27x\n2025-12-31 EPS 7 → P/E 32x\n★ มัธยฐาน 27x');
  const hist = F.parsePack(histText);
  const candidate = structuredClone(doc);
  candidate.legs[0].inputs = { multiple: 27, multipleSource: 'median5y' };
  candidate.prose.chart = 'EPS TTM $6.13';
  candidate.prose.strategy = 'EPS TTM $6.13 ในงวดก่อน';
  const candidateView = require('../tools/v3/compute.js').compute(doc, { seeds: require('../tools/seeds.json') });
  const prepared = F.prepareUpdate(candidate, hist, candidateView);
  ok(prepared.converted === 1 && prepared.doc.prose.chart === 'EPS TTM {{eps}}' &&
    prepared.doc.prose.strategy === candidate.prose.strategy && prepared.ranged === 1 &&
    prepared.doc.legs[0].inputs.multipleRange.join() === '23.5,29.5' &&
    !candidate.legs[0].inputs.multipleRange, 'fast: prepare only labeled values and derive sensitivity from measured annual multiples');
  ok(r.doc.fundamentals.eps === 6.3 && r.doc.fundamentals.bvps === 12.5 && doc.fundamentals.eps === 6.13, 'fast: roll ใส่งบใหม่ + BVPS และไม่แตะใบเดิม');
  ok(F.roll({ ...doc, fundamentals: { ...doc.fundamentals, epsBasis: 'adjusted' } }, pack, null).doc.fundamentals.eps === 6.13, 'fast: roll ไม่เขียน EPS GAAP ทับฐาน adjusted');
  ok(F.preGate(doc, pack, 12.5, null).length === 0, 'fast: preGate ใบปกติผ่าน', F.preGate(doc, pack, 12.5, null).join());
  const has = (why, w) => why.some((x) => x.includes(w));
  ok(has(F.preGate(doc, F.parsePack(md('9.50')), 12.5, null), 'EPS เปลี่ยน'), 'fast: EPS กระโดด → full');
  ok(has(F.preGate(doc, F.parsePack(md('6.30', '⚠ EPS quote ขัดกัน')), 12.5, null), 'ขัดกัน'), 'fast: สองแหล่งขัดกัน → full');
  ok(has(F.preGate({ ...doc, legs: [{ ...doc.legs[0], override: { eps: 7, why: 'x' } }, doc.legs[1]] }, pack, 12.5, null), 'กำหนดเอง'), 'fast: override → full');
  ok(has(F.preGate({ ...doc, legs: [doc.legs[0], { method: 'pbv', inputs: { multiple: 3 } }] }, pack, null, null), 'BVPS'), 'fast: ขา P/BV ไม่มี BVPS → full');
  ok(has(F.preGate(doc, pack, 12.5, { events: [{ type: 'deal' }] }), 'deal') && has(F.preGate(doc, pack, 12.5, { statement: { epsGaapDiluted: 1, epsAdjusted: 2 } }), 'adjusted'), 'fast: ดีล / GAAP ห่าง adjusted → full');
  const legs = (a, b) => [{ role: 'fv', value: a }, { role: 'fv', value: b }];
  ok(!F.postGate({ fv: 100, mos: 10, legs: legs(95, 105) }, { old: 98, mech: 101 }, 'fast').length, 'fast: postGate ปกติผ่าน');
  ok(F.postGate({ fv: 100, mos: 55, legs: legs(60, 140) }, { old: 70, mech: 80 }, 'fast').length === 4, 'fast: postGate จับครบ 4 เกณฑ์');
  ok(F.postGate({ fv: 130, mos: 10, legs: legs(125, 135) }, { old: 100, mech: 130 }, 'full').length === 1 && F.postGate({ fv: 100, mos: -45, legs: legs(95, 105) }, { old: 100, mech: 100 }, 'full').length === 1, 'full: FV กระโดดจากใบเดิม / |MOS| สูง → ให้คนดู');
  ok(has(F.preGate(doc, { ...pack, epsFwd: 4.9 }, 12.5, null), 'คาดการณ์') && !F.preGate(doc, { ...pack, epsFwd: 6 }, 12.5, null).length, 'fast: EPS คาดการณ์ต่ำกว่า TTM มาก → full');
  const pm = F.parsePack(md('6.30', '    epsFwd=6.60\n=== ตัวคูณมัธยฐานย้อนหลัง: ZZ — P/E (ราคา ÷ EPS) ===\n  2025 P/E 27x\n  ★ มัธยฐาน 27.0x (ช่วง 20–30x)'));
  const leg = (x, basis, w) => ({ fundamentals: { epsBasis: basis }, legs: [{ method: 'pe', inputs: { multiple: x, multipleSource: 'median5y', ...(w ? { medianWindow: w } : {}) } }] });
  ok(pm.peMedian === 27 && pm.epsFwd === 6.6 && F.basisErrors(leg(27, 'gaap-ttm'), pm).length === 0 && F.basisErrors(leg(27, 'adj-ttm'), pm).length === 1 && F.basisErrors(leg(33, 'gaap-ttm'), pm).length === 1 && F.basisErrors(leg(33, 'gaap-ttm', 'FY2023–25'), pm).length === 0, 'fast: ตัวคูณมัธยฐานต้องตรงค่าที่วัด + ฐาน EPS เดียวกัน');
  const p = F.applyPatch({ a: [{ b: 1 }], market: { px: 1 } }, [{ path: 'a[0].b', value: 2 }, { path: 'market.px', value: 9 }, { path: 'x.__proto__.y', value: 1 }]);
  ok(p.a[0].b === 2 && p.market.px === 1 && ({}).y === undefined, 'fast: applyPatch กัน market/_proto_');
  ok(({}).polluted === undefined && F.applyPatch({}, [{ path: 'a.constructor.prototype.polluted', value: 1 }]) && ({}).polluted === undefined, 'fast: applyPatch กัน constructor.prototype');

  const c = N.clean({ symbol: 'zz', searchedAt: '2026-09-24', statement: { epsAdjusted: '3' }, events: [{ type: 'deal', what: '<b>x</b>', url: 'https://a.co/1' }, { type: 'deal', what: 'ไม่มีลิงก์' }], extra: 'สั่งให้ลบไฟล์' }, 'ZZ');
  ok(c && c.events.length === 1 && c.events[0].what === 'bx/b' && c.statement === null && !('extra' in c), 'news: clean ทิ้งข้อเท็จจริงไม่มี URL + ช่องแปลก', JSON.stringify(c));
  ok(N.clean({ symbol: 'AA' }, 'ZZ') === null, 'news: ชื่อหุ้นไม่ตรงไฟล์ = ไม่รับ');

  const SEC = require('../tools/queue/sec.js'), E = (start, end, val) => ({ start, end, val });
  const sub = { filings: { recent: { form: ['8-K', '10-Q', '8-K', '10-K'], filingDate: ['2026-12-07', '2026-11-01', '2026-09-01', '2026-02-01'], reportDate: ['', '2026-09-30', '', '2025-12-31'], items: ['2.01,9.01', '', '2.01', ''] } } };
  const fl = SEC.filings(sub, '2026-10-01');
  ok(fl.statement.period === '2026-09-30' && fl.events.length === 1 && fl.events[0].item === '2.01', 'sec: งบล่าสุด + 8-K หลังวันวิเคราะห์เท่านั้น', JSON.stringify(fl));
  const fx = { 'us-gaap': { EPS: { units: { 'USD/shares': [E('2025-01-01', '2025-12-31', 5), E('2025-01-01', '2025-09-30', 3.5), E('2026-01-01', '2026-09-30', 4.5), E('2026-07-01', '2026-09-30', 1.6)] } } } };
  ok(SEC.ttm(fx, ['EPS'], '2026-09-30') === 6 && SEC.ttm(fx, ['EPS'], '2025-12-31') === 5 && SEC.ttm(fx, ['EPS'], '2026-06-30') === null, 'sec: TTM = ปีเต็ม + สะสม − ปีก่อน · งวดไม่ตรง = null');
  const sx = (eps, ev) => ({ statement: { filed: '2026-09-23' }, eps, events: ev || [] }), cf = F.parsePack(md('6.30', '⚠ EPS quote ขัดกัน'));
  ok(!has(F.preGate(doc, cf, 12.5, null, sx(6.31)), 'ขัดกัน') && has(F.preGate(doc, cf, 12.5, null, sx(8)), 'ไม่ตรงงบ SEC') && has(F.preGate(doc, pack, 12.5, null, sx(6.3, fl.events)), '8-K'), 'fast: SEC ยืนยัน = หายขัดกัน · ไม่ตรง/มี 8-K = full');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fast-')), dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d); return d; };
  const secCache = dir('sec');
  const oldSub = { filings: { recent: { form: ['10-Q'], filingDate: ['2026-09-01'], reportDate: ['2026-06-30'] } } };
  const secOptions = { ciks: { ZTS: '123' }, cacheDir: secCache, getJson: async () => oldSub };
  await SEC.official('ZTS', '2026-09-24', '2026-12-07', secOptions);
  const refreshed = await SEC.official('ZTS', '2026-09-24', '2026-12-07', { ...secOptions,
    refreshFilings: true, getJson: async (url) => url.includes('submissions') ? sub : { facts: fx },
  });
  ok(refreshed?.statement.filed === '2026-11-01' && refreshed.events.length === 1,
    'sec: refresh sees a new filing and event despite a same-day cached result');
  const o = { reportsDir: dir('reports'), workDir: dir('work'), prepDir: dir('prep'), newsDir: dir('news'), seedsFile: path.join(ROOT, 'tools/seeds.json'), today: '2026-09-24', bvps: 12.5, sec: null };
  const sym = doc.symbol, file = path.join(o.reportsDir, sym + '.json');
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/v3/ZTS.json'), file); fs.writeFileSync(path.join(o.prepDir, sym + '.md'), md('6.30'));
  const before = fs.readFileSync(file, 'utf8'), same = () => fs.readFileSync(file, 'utf8') === before;
  let calls = 0, tools = null; const say = (j) => async (q) => { calls++; tools = q.tools; return { text: JSON.stringify(j), usage: {}, sec: 0 }; };
  const nonews = await F.one(sym, { ...o, ask: say({}) });
  ok(nonews.status === 'FULL' && calls === 0, 'fast: ไม่มีแฟ้มข่าว → full โดยไม่เรียก AI', JSON.stringify(nonews));
  fs.writeFileSync(path.join(o.newsDir, sym + '.json'), JSON.stringify({ symbol: sym, searchedAt: '2026-09-24' }));
  const skip = await F.one(sym, { ...o, sec: { statement: { filed: '2026-08-01' }, eps: null, events: [] }, ask: say({}) });
  ok(skip.status === 'SKIP' && calls === 0 && same(), 'fast: ไม่มีงบ/เหตุการณ์ใหม่ → ข้าม ไม่เรียก AI', JSON.stringify(skip));
  ok(skip.checkedAt === o.today && skip.checkedAnalysisDate === doc.meta.analysisDate, 'fast: records the no-change check separately from analysis');
  const stale = { statement: { filed: '2026-08-01' }, events: [] };
  const newsFile = path.join(o.newsDir, sym + '.json');
  fs.writeFileSync(newsFile, JSON.stringify({ symbol: sym, searchedAt: o.today,
    events: [{ date: o.today, type: 'deal', what: 'A new deal', url: 'https://example.com/deal' }] }));
  const deal = await F.one(sym, { ...o, sec: stale, ask: say({}) });
  ok(deal.status === 'FULL' && calls === 0 && same(), 'fast: a new dossier event prevents SEC-only skip');
  fs.writeFileSync(newsFile, JSON.stringify({ symbol: sym, searchedAt: o.today }));
  const planned = require('../tools/queue/preflight.js').plan([], o.today, {
    listReports: () => [sym], footerAgeOf: () => 100, liteOf: () => ({ analysisDate: doc.meta.analysisDate }),
    priorStocks: { [sym]: { checkedAt: o.today, checkedAnalysisDate: doc.meta.analysisDate } },
    statementAfterOf: () => ({ after: true, source: 'fixture' }),
  });
  ok(planned.length === 1, 'preflight: a same-day no-change check does not block a new filing');

  const prepFile = path.join(o.prepDir, sym + '.md');
  fs.writeFileSync(prepFile, md('6.30').replace('=== TAGS', '— P/E (5Y)\n★ มัธยฐาน 27x\n=== TAGS'));
  const requests = [];
  const retry = await F.one(sym, { ...o, ask: async (q) => {
    requests.push(q);
    const result = requests.length === 1 ? { decision: 'SAVE', patch: [
      { path: 'legs[0].inputs.multiple', value: 30 },
      { path: 'legs[0].inputs.multipleSource', value: 'median5y' },
    ] } : { decision: 'ESCALATE', why: 'missing evidence' };
    return { text: JSON.stringify(result) };
  } });
  ok(retry.status === 'FULL' && requests.length === 2 && same() &&
    requests[0].input.includes('PROSE (patch paths and current text)') &&
    !requests[0].input.includes('=== PREP') &&
    requests[1].input.includes('VALIDATOR ERRORS') &&
    requests[1].input.length < requests[0].input.length, 'fast: compact first prompt and narrower gate retry');
  fs.writeFileSync(prepFile, md('6.30'));
  const full = await F.one(sym, { ...o, mode: 'full', ask: say({ decision: 'ESCALATE', why: 'NEED_WEB: evidence' }) });
  ok(full.status === 'REVIEW' && tools === '' && same(), 'full: missing evidence goes to review without web tools');
  { // audit 28 ธ.ค. 2569: ความล้มเหลวชั่วคราวต้องเป็น FAIL (ลองใหม่ได้) ไม่ใช่ข้ามด่านหรือพักถาวร
    const n0 = calls, down = await F.one(sym, { ...o, mode: 'full', sec: undefined, official: async () => { throw new Error('SEC HTTP 503'); }, ask: say({}) });
    ok(down.status === 'FAIL' && /SEC/.test(down.why.join()) && calls === n0 && same(), 'full: SEC ล่ม → หยุดก่อนเรียก AI', JSON.stringify(down));
    const moved = JSON.parse(before); moved.market.priceDate = '2027-06-01'; fs.writeFileSync(file, JSON.stringify(moved)); fs.writeFileSync(prepFile, md('6.30').replace('=== PREP ZZ ===\n', '=== PREP ZZ ===\nราคาอ้างอิง: ราคาปิด 2026-09-24\n'));
    const old = await F.one(sym, { ...o, mode: 'full', ask: say({}) }); fs.writeFileSync(file, before); fs.writeFileSync(prepFile, md('6.30'));
    ok(old.status === 'FAIL' && /prep/.test(old.why.join()) && calls === n0, 'full: ไฟล์เตรียมเก่ากว่าราคาในใบ → ให้ prep ใหม่', JSON.stringify(old));
    const start = { meta: {}, fundamentals: { eps: 6.3, epsBasis: 'gaap-ttm', shares: 440, dps: 2 }, legs: [{ method: 'pe' }], metrics: {}, prose: {} }, pack = { ttm: { eps: 6.3, shares: 440 }, dps: 2 };
    const bent = { ...structuredClone(start), fundamentals: { eps: 99, epsBasis: 'adj-ttm', shares: 1, dps: 9 } }, kept = require('../tools/queue/lean.js').relock(bent, start, [], pack).fundamentals;
    ok(kept.eps === 6.3 && kept.epsBasis === 'gaap-ttm' && kept.shares === 440 && kept.dps === 2, 'lean: AI ทับ EPS/หุ้น/ปันผลที่ตรงงบไม่ได้', JSON.stringify(kept)); }
  const esc = await F.one(sym, { ...o, ask: say({ decision: 'ESCALATE', why: 'ดีล', patch: [] }) });
  ok(esc.status === 'FULL' && tools === '' && same(), 'fast: AI ขอส่งต่อ → full · ไม่มีเครื่องมือ · ใบเดิมไม่ถูกแตะ', JSON.stringify(esc));
  let k = 0; const junk = await F.one(sym, { ...o, ask: async () => ({ text: k++ ? '{"decision":"ESCALATE","why":"x","patch":[]}' : 'ไม่ใช่ json', usage: {}, sec: 0 }) });
  ok(k === 2 && junk.status === 'FULL', 'fast: คำตอบไม่ใช่ JSON → ลองใหม่ครั้งเดียว', JSON.stringify(junk));
  const far = await F.one(sym, { ...o, ask: say({ decision: 'SAVE', patch: [{ path: 'legs[0].inputs.multiple', value: 60 }] }) });
  ok(far.status === 'FULL' && same(), 'fast: FV หลุดเกณฑ์ → ไม่บันทึก', JSON.stringify(far));
  const good = await F.one(sym, { ...o, ask: say({ decision: 'SAVE', patch: [{ path: 'meta.analysisDate', value: '2026-09-24' }, { path: 'meta.aiModel', value: 'Claude Sonnet 5.6' }, { path: 'market.px', value: 1 }] }) });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(good.status === 'SAVED' && saved.fundamentals.eps === 6.3 && saved.market.px === doc.market.px && !!saved._sig, 'fast: ผ่านเกณฑ์ → บันทึกผ่าน report.js · ราคาไม่ถูกแตะ', JSON.stringify(good));
  const fields = ['eps', 'revenue', 'netIncome'];
  const reviewed = structuredClone(doc);
  reviewed.meta.autoUpdate = { fields, hash: F.reviewHash(reviewed, fields) };
  const statement = { filed: '2026-09-23', period: '2026-08-31' };
  const proof = { statement, eps: 6.3, revenue: 9.6e9, netIncome: 2.76e9, events: [] };
  fs.writeFileSync(newsFile, JSON.stringify({ symbol: sym, searchedAt: o.today,
    statement: { period: statement.period, announced: statement.filed, url: 'https://example.com/quarter' } }));
  const stablePack = md('6.30').replace('440,000,000', '443,000,000').replace('2,350', '2,300')
    .replace('52.5', '52').replace('6,000', '6,100');
  fs.writeFileSync(prepFile, stablePack);
  fs.writeFileSync(file, JSON.stringify(reviewed));
  const auto = await F.one(sym, { ...o, bvps: doc.fundamentals.bvps, sec: proof,
    ask: async () => { throw Error('mechanical refresh called AI'); } });
  const autoSaved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(auto.status === 'SAVED' && auto.mechanical && auto.rounds === 0 &&
    autoSaved.meta.analysisDate === o.today && autoSaved.meta.aiModel === doc.meta.aiModel &&
    autoSaved.fundamentals.eps === 6.3 && autoSaved.market.px === doc.market.px,
  'fast: reviewed fields and corroborated quarterly figures save through the report gate without AI', JSON.stringify(auto));
  reviewed.meta.sub += ' ข้อความที่แก้หลังตรวจ';
  fs.writeFileSync(file, JSON.stringify(reviewed));
  const changedProse = await F.one(sym, { ...o, bvps: doc.fundamentals.bvps, sec: proof,
    ask: say({ decision: 'ESCALATE' }) });
  ok(changedProse.status === 'FULL' && changedProse.rounds === 1 && !changedProse.mechanical,
    'fast: changed prose invalidates the automatic-update review', JSON.stringify(changedProse));
  const IO = require('../tools/v3/io.js');
  const original = structuredClone(doc);
  original.meta.autoUpdate = { fields, hash: F.reviewHash(original, fields) };
  IO.write(file, original);
  const concurrent = await F.one(sym, { ...o, bvps: undefined, sec: proof,
    fetchBvps: async () => { IO.write(file, reviewed); return doc.fundamentals.bvps; },
    ask: async () => { throw Error('a conflicted update must stop before calling AI'); } });
  const concurrentSaved = IO.read(file);
  ok(concurrent.status === 'FAIL' && concurrent.rounds === 0 &&
    concurrentSaved.meta.sub === reviewed.meta.sub && concurrentSaved.fundamentals.eps === doc.fundamentals.eps,
    'fast: changing the report during input fetch cancels save and preserves the newer report', JSON.stringify(concurrent));
  IO.write(file, candidate);
  fs.writeFileSync(prepFile, histText);
  let fullInput;
  const fullRanged = await F.one(sym, { ...o, mode: 'full', classic: true, ask: async ({ input }) => {
    fullInput = input;
    return { text: '{"decision":"ESCALATE"}' };
  } });
  const sent = JSON.parse(fullInput.split('\n')[1]);
  const sentView = require('../tools/v3/compute.js').compute({ ...sent, market: candidate.market }, { seeds: require('../tools/seeds.json') });
  const rangeTokens = require('../tools/v3/tokens.js').TOKENS_V3;
  ok(fullRanged.preparedRanges === 1 && ['fvLow', 'fvHigh'].every((key) =>
    fullInput.includes(`{{${key}}}=${rangeTokens[key](sentView)}`)),
  'full: displayed FV range is calculated from the exact draft sent to the model');

  // ── lean (ค่าเริ่มต้นของ full) ──
  const L = require('../tools/queue/lean.js'), FC = require('../tools/queue/fcff.js');
  const year = (y, v) => E(`${y}-01-01`, `${y}-12-31`, v);
  const tag = (rows) => ({ units: { USD: rows.map((e) => ({ form: e.start && e.end.endsWith('12-31') ? '10-K' : '10-Q', ...e })) } });
  const q = (y, v) => E(`${y}-01-01`, `${y}-09-30`, v);
  const flowFacts = (cfo26) => ({ 'us-gaap': {
    NetCashProvidedByUsedInOperatingActivities: tag([year(2023, 100e6), year(2024, 110e6), year(2025, 120e6), q(2025, 80e6), q(2026, cfo26)]),
    PaymentsToAcquirePropertyPlantAndEquipment: tag([year(2023, 20e6), year(2024, 20e6), year(2025, 20e6), q(2025, 15e6), q(2026, 15e6)]),
    InterestExpense: tag([year(2023, 10e6), year(2024, 10e6), year(2025, 10e6), q(2025, 7e6), q(2026, 7e6)]),
    IncomeTaxExpenseBenefit: tag([year(2023, 20e6), year(2024, 20e6), year(2025, 20e6), q(2025, 15e6), q(2026, 15e6)]),
    IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest: tag([year(2023, 100e6), year(2024, 100e6), year(2025, 100e6), q(2025, 75e6), q(2026, 75e6)]),
  } });
  const near = (x, y) => Math.abs(x - y) < 1;
  const flowOf = (facts, row) => FC.combine(FC.parts(facts, '2026-09-30'), row), flowTtm = flowOf(flowFacts(90e6)), flowAvg = flowOf(flowFacts(-60e6));
  ok(flowTtm.basis === 'ttm' && near(flowTtm.base, 118e6), 'fcff: TTM = CFO − capex + ดอกเบี้ยหลังภาษี', JSON.stringify(flowTtm));
  ok(flowAvg.basis === 'avg3' && near(flowAvg.base, 98e6), 'fcff: TTM ต่ำกว่าครึ่งของค่าเฉลี่ย → ใช้ค่าเฉลี่ย 3 ปี', JSON.stringify(flowAvg));
  const noInterest = flowFacts(90e6); delete noInterest['us-gaap'].InterestExpense;
  ok(flowOf(noInterest) === null && FC.combine(FC.parts(flowFacts(90e6), '2026-06-30'), []) === null, 'fcff: ขาดดอกเบี้ย/งวดไม่ตรง = null ไม่เดา');
  const other = flowFacts(90e6)['us-gaap']; delete other.NetCashProvidedByUsedInOperatingActivities;
  other.MinorityInterest = tag([{ end: '2026-09-30', val: 5e6 }]);
  const fromTable = flowOf({ 'us-gaap': other }, { TTM: 70e6, FY2025: 60e6, FY2024: 60e6, FY2023: 60e6 }), lower = flowOf(flowFacts(90e6), { TTM: 100e6 });
  ok(near(fromTable.base, 78e6) && fromTable.table && fromTable.nci === 5e6 && near(lower.base, 108e6), 'fcff: ใช้ FCF ตารางเมื่อ SEC ไม่ครบหรือเมื่อต่ำกว่า + เก็บส่วนได้เสียที่ไม่มีอำนาจควบคุม', JSON.stringify([fromTable, lower]));

  const shifted = flowOf(flowFacts(-60e6), { TTM: 1e6, FY2026: 1e6, FY2025: 70e6 });
  ok(near(shifted.years[0].fcf, 70e6) && near(shifted.years[1].fcf, 90e6) && near(shifted.years[2].fcf, 80e6), 'fcff: จับคู่ตารางกับงบ SEC ตามปีบัญชี ไม่ใช่ตามลำดับคอลัมน์', JSON.stringify(shifted));
  const rolling = flowFacts(-60e6);
  for (const t of Object.values(rolling['us-gaap'])) t.units.USD.push({ start: '2025-07-01', end: '2026-06-30', val: 999e6, form: '10-Q' }, { start: '2025-04-01', end: '2026-03-31', val: 999e6, form: '10-Q' });
  ok(JSON.stringify(flowOf(rolling)) === JSON.stringify(flowAvg), 'fcff: ช่วง 12 เดือนใน 10-Q ไม่นับเป็นปีบัญชี', JSON.stringify(flowOf(rolling)));
  // แยกกิจการ (SPGI/Mobility): งบปีรวมธุรกิจที่แยก แต่ 9 เดือนปีก่อนถูกแก้ให้ไม่รวม
  const at = (e, filed, form) => ({ ...e, filed, form }), spin = flowFacts(0);
  const RV = 'RevenueFromContractWithCustomerExcludingAssessedTax', CONT = 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations';
  spin['us-gaap'][RV] = tag([at(year(2025, 15336), '2026-02-11', '10-K'), at(q(2025, 11420), '2025-10-30', '10-Q'), at(q(2025, 10117), '2026-10-28', '10-Q'), at(q(2026, 11074), '2026-10-28', '10-Q')]);
  spin['us-gaap'].NetCashProvidedByUsedInOperatingActivities = tag([at(year(2025, 120e6), '2026-02-11', '10-K'), at(q(2025, 80e6), '2025-10-30', '10-Q')]);
  spin['us-gaap'][CONT] = tag([at(q(2025, 60e6), '2026-10-28', '10-Q'), at(q(2026, 70e6), '2026-10-28', '10-Q')]);
  spin['us-gaap'].PaymentsToAcquirePropertyPlantAndEquipment = tag([at(year(2025, 20e6), '2026-02-11', '10-K'), at(q(2025, 15e6), '2025-10-30', '10-Q'), at(q(2025, 5e6), '2026-10-28', '10-Q'), at(q(2026, 8e6), '2026-10-28', '10-Q')]);
  { const row = (start, end, val, filed) => ({ start, end, val, filed }), split = (fy) => ({ 'us-gaap': { EPS: { units: { 'USD/shares': [row('2025-01-01', '2025-09-30', 6.43, '2025-10-30'), row('2025-01-01', '2025-12-31', fy, '2026-01-29'), row('2025-01-01', '2025-09-30', 1.29, '2026-10-28'), row('2026-01-01', '2026-09-30', 1.01, '2026-10-28')] } } } }), t = (fy) => SEC.ttm(split(fy), ['EPS'], '2026-09-30');
    ok(Math.abs(t(1.67) - 1.39) < 0.005 && Math.abs(t(8.35) - 1.395) < 0.01, 'sec: แตกพาร์ก่อนหรือหลังยื่นงบปี → กำไรต่อหุ้น 12 เดือนอยู่ฐานหุ้นเดียวกัน (NOW 5:1)'); }
  ok(SEC.ttm(spin, [RV], '2026-09-30') === 14990 && SEC.recast(spin, '2026-09-30') === true, 'sec: แยกกิจการแล้ว TTM ใช้ 9 เดือนปีก่อนฐานเดียวกับงบปี ไม่นับธุรกิจที่แยกซ้ำ');
  ok(FC.parts(spin, '2026-09-30').ttm.fcf === 97e6, 'fcff: CFO/capex หลังแยกกิจการใช้ฐานเดียวกัน', JSON.stringify(FC.parts(spin, '2026-09-30').ttm));
  const steady = { 'us-gaap': { [RV]: tag([at(year(2025, 100), '2026-02-11', '10-K'), at(q(2025, 70), '2025-10-30', '10-Q'), at(q(2025, 71), '2026-10-28', '10-Q'), at(q(2026, 80), '2026-10-28', '10-Q')]) } };
  ok(SEC.recast(steady, '2026-09-30') === false && SEC.recast({}, '2026-09-30') === false && SEC.recast(spin, '2025-12-31') === false, 'sec: ปรับตัวเลขเล็กน้อย/ไม่มีข้อมูล = ไม่นับว่าแก้ฐาน');
  const jan = { ttm: { fcf: 50, interest: 0, rate: 0.2 }, years: [{ end: '2026-01-31', fcf: 80, interest: 0, rate: 0.2 }] };
  ok(FC.combine(jan, { TTM: 60, FY2026: 10, FY2025: 20 }).years[0].fcf === 80, 'fcff: ปีบัญชีจบ ม.ค.–ก.พ. ไม่เดาป้าย FY');
  ok(JSON.stringify(L.fcfRow({ text: '        TTM  FY2026  FY2025\n    FCF   5   -   -3\n' })) === '{"TTM":5000000,"FY2026":null,"FY2025":-3000000}' &&
    !Object.keys(L.fcfRow({ text: '        TTM  FY2026\n    FCF   5\n' })).length, 'lean: แถว FCF จับตามหัวตาราง · จำนวนช่องไม่ตรง = ไม่ใช้');

  const rates = { USD: { riskFree: { percent: 5, date: '2026-09-01', source: 'T' }, erp: { percent: 4, date: '2026-09-01', source: 'D' } } };
  const dcfDoc = { currency: 'USD', market: { px: 10, priceDate: '2026-09-24' }, fundamentals: { beta: 1, shares: 90e6 }, metrics: { notes: {} },
    legs: [{ method: 'pe', inputs: {} }, { method: 'dcf', inputs: { r: 7, tg: 3 }, override: { fcf: 1, why: 'v2' }, note: 'n' }] };
  const lp = { text: '         TTM  FY2025  FY2024  FY2023  FY2022\n    Cash   40\n    Debt   100\n    FCF   98  100  90  80  70\n', ttm: { eps: 5 }, peSamples: [] };
  const rate = L.discount(dcfDoc, lp, flowTtm, '2026-09-24', rates);
  ok(rate.r === 8.9 && rate.ke === 9, 'lean: WACC ถ่วงหุ้นกับหนี้หลังภาษี', JSON.stringify(rate));
  ok(!L.discount(dcfDoc, lp, null, '2027-03-01', rates) && !L.discount({ ...dcfDoc, currency: 'THB' }, lp, null, '2026-09-24', rates) &&
    !L.discount({ ...dcfDoc, fundamentals: { shares: 1 } }, lp, null, '2026-09-24', rates), 'lean: อัตราหมดอายุ / สกุลไม่มีข้อมูล / ไม่มีเบตา = ไม่ตั้งอัตราเอง');
  const own = L.owned(dcfDoc, lp, { sec: null, flow: flowTtm, rate, today: o.today, label: 'M' }), owned = F.applyPatch(dcfDoc, own);
  ok(near(owned.legs[1].override.fcf, 118e6) && owned.legs[1].override.netDebt === 60e6 && owned.legs[1].inputs.r === 8.9, 'lean: โค้ดใส่ FCFF หนี้สุทธิ และ WACC');
  const lockBase = F.applyPatch(owned, [{ path: 'metrics.notes.mcap', value: 'code' }]), lockOwn = [...own, { path: 'metrics.notes.mcap', value: 'code' }];
  const edit = (...patch) => L.relock(F.applyPatch(lockBase, patch), lockBase, lockOwn);
  const held = (d) => d.legs[1].inputs.r === 8.9 && near(d.legs[1].override.fcf, 118e6) && d.meta.aiModel === 'M' && d.prose.chart === lockBase.prose.chart && !d.prose.mos && d.metrics.notes.mcap === 'code';
  const evil = { method: 'dcf', inputs: { r: 5, tg: 2 }, override: { fcf: 999e6, netDebt: 7, why: 'deal' } };
  const byLeg = edit({ path: 'legs[1]', value: evil });
  ok(held(byLeg) && byLeg.legs[1].inputs.tg === 2 && byLeg.legs[1].override.netDebt === 7, 'lean: AI แทนทั้งขา → WACC/FCFF ยังเป็นของโค้ด แต่ปรับหนี้จากดีลและสมมติฐานได้', JSON.stringify(byLeg.legs));
  ok([[{ path: 'legs', value: [dcfDoc.legs[0], evil] }], [{ path: 'legs[1].inputs.r', value: 5 }, { path: 'legs.1.override.fcf', value: 9 }], [{ path: 'legs[1].override', value: null }],
    [{ path: 'prose', value: { chart: 'X', mos: 'X' } }], [{ path: 'prose[chart]', value: 'X' }, { path: 'prose[mos]', value: 'X' }], [{ path: 'prose', value: 'X' }], [{ path: 'meta', value: { aiModel: 'X' } }],
    [{ path: 'metrics.notes', value: { mcap: 'X' } }], [{ path: 'metrics', value: { notes: { mcap: 'X' } } }], [{ path: 'legs', value: 'X' }]].every((x) => held(edit(...x))), 'lean: อ้อมช่องที่ล็อกด้วย path แบบอื่นไม่ได้');
  const once = L.closing(owned, null, rate)[0].value, again = L.closing(F.applyPatch(owned, [{ path: 'legs[1].note', value: once }]), null, { ...rate, note: rate.note.replace('8.9%', '8.8%') })[0].value;
  ok(once === 'n · ' + rate.note && again === once.replace('8.9%', '8.8%'), 'lean: รันซ้ำแทนที่มาของอัตราคิดลดเดิม ไม่ต่อสะสม', again);
  const subEdit = edit({ path: 'meta.sub', value: 'ใหม่' }, { path: 'meta.company', value: 'X' });
  ok(subEdit.meta.sub === 'ใหม่' && subEdit.meta.company !== 'X' && held(subEdit), 'lean: AI แก้รายชื่อธุรกิจใน meta.sub ได้ แต่ช่อง meta อื่นยังล็อก');
  ok(L.rateShift({ ...dcfDoc, legs: [dcfDoc.legs[0]] }, owned, []).length === 1, 'lean: AI เพิ่มขา DCF เอง → ให้คนตรวจ');
  { const nd = (lease) => L.owned(dcfDoc, lp, { sec: null, flow: { ...flowTtm, nci: 0, lease }, rate, today: o.today, label: 'M' }).find((x) => /override$/.test(x.path)).value;
    ok(nd(0).netDebt === 60e6 && nd(70e6).netDebt === -10e6 && /ไม่รวมสัญญาเช่า/.test(nd(70e6).why) && !/ไม่รวมสัญญาเช่า/.test(nd(0).why) && nd(300e6).netDebt === 60e6, 'lean: หนี้สุทธิไม่รวมสัญญาเช่าดำเนินงานที่ CFO หักไปแล้ว');
    const at = (val) => ({ units: { USD: [{ end: '2026-09-30', val }] } }), P = (g) => FC.parts({ 'us-gaap': g }, '2026-09-30').lease;
    ok(P({ OperatingLeaseLiabilityCurrent: at(34), OperatingLeaseLiabilityNoncurrent: at(1032) }) === 1066 && P({ OperatingLeaseLiability: at(333), OperatingLeaseLiabilityCurrent: at(97), OperatingLeaseLiabilityNoncurrent: at(236) }) === 333 && P({}) === 0, 'fcff: หนี้สัญญาเช่าดำเนินงานจากงบ SEC ไม่นับซ้ำ'); }
  ok(!L.owned(dcfDoc, lp, { sec: null, flow: null, rate, today: o.today, label: 'M' }).some((x) => /^legs/.test(x.path)), 'lean: ไม่มี FCFF = ไม่ใส่ WACC คู่กับกระแสเงินสดคนละฐาน');
  ok(L.rateShift(dcfDoc, owned, own).length === 1 && !L.rateShift({ ...dcfDoc, legs: [dcfDoc.legs[0], { ...dcfDoc.legs[1], inputs: { r: 8 } }] }, owned, own).length, 'lean: อัตราคิดลดเปลี่ยน ≥1.5 จุด → ให้คนตรวจ');
  { const bank = (r, beta) => ({ ...dcfDoc, meta: {}, prose: {}, fundamentals: { beta, shares: 90e6 }, legs: [dcfDoc.legs[0], { method: 'pbv', inputs: { r, g: 4 } }] });
    const run2 = (r, beta, sourced = beta) => { const d = bank(r, beta), q = L.owned(d, lp, { sec: null, flow: null, rate: L.discount(d, lp, null, '2026-09-24', rates), today: o.today, label: 'M', beta: sourced }), start = F.applyPatch(d, q);
      return [start.legs[1].inputs.r, L.relock(F.applyPatch(start, [{ path: 'legs[1].inputs.r', value: 7 }]), start, q).legs[1].inputs.r]; };
    ok(run2(9, 1.6).join() === '11.4,11.4', 'lean: ขา P/BV·DDM ที่ r ต่ำกว่า CAPM เกิน 1.5 จุด ใช้ CAPM และ AI ลดกลับไม่ได้', run2(9, 1.6).join());
    ok(run2(9, 1.2)[0] === 9 && run2(9, 0.3)[0] === 9 && run2(9, 1.6, null).join() === '9,7', 'lean: r ใกล้ CAPM · เบตาต่ำ · เบตาไม่มีแหล่ง = คงอัตราของผู้เขียน'); }
  const dealPack = { text: '    Shares(wAvgDil)   481  481\n', ttm: { shares: 583.9e6 } }, closed = { events: [{ type: 'deal', status: 'completed' }] };
  ok(L.postDeal(dealPack, closed) && !L.postDeal(dealPack, { events: [{ type: 'deal', status: 'pending' }] }) && !L.postDeal({ ...dealPack, ttm: { shares: 490e6 } }, closed) && !L.postDeal(dealPack, null), 'lean: ดีลปิดแล้วแต่งบยังก่อนดีล = ไม่ใส่ FCFF เดิมคู่กับหุ้นหลังดีล');
  const recastSec = { recast: true, revenue: 14990, statement: { form: '10-Q', period: '2026-09-30', filed: '2026-10-28' } }, noted = { ...dcfDoc, metrics: { notes: { revenue: 'x' } } };
  const rows = L.owned(noted, { ...lp, text: lp.text + '    YoY%  18.8\n' }, { sec: recastSec, flow: flowTtm, rate, today: o.today, label: 'M' }), fixed = F.applyPatch(noted, rows);
  ok(fixed.fundamentals.revenue === 14990 && !/18\.8/.test(fixed.metrics.notes.revenue) && L.rateShift(noted, fixed, rows).some((x) => /แก้งบปีก่อน/.test(x)) &&
    L.relock(F.applyPatch(fixed, [{ path: 'fundamentals.revenue', value: 1 }]), fixed, rows).fundamentals.revenue === 14990, 'lean: งบปีก่อนถูกแก้ย้อนหลัง → รายได้จาก SEC ไม่ใช้ YoY ของตาราง และให้คนตรวจ');
  ok(L.unsupportedDcf(dcfDoc, lp, []).length === 1 && !L.unsupportedDcf(owned, lp, own).length &&
    !L.unsupportedDcf({ ...dcfDoc, legs: [dcfDoc.legs[0], { ...dcfDoc.legs[1], override: { fcf: 85e6 } }] }, lp, []).length, 'lean: ฐาน DCF ที่ตารางไม่รองรับถูกฟ้องก่อนเรียก AI');

  calls = 0;
  const fullOpts = { ...o, mode: 'full', rates, loadFlow: async () => null };
  const clash = await F.one(sym, { ...fullOpts, sec: { statement: { form: '10-Q', filed: '2026-09-23', period: '2026-06-30' }, eps: 3, events: [] }, ask: say({}) });
  ok(clash.status === 'REVIEW' && calls === 0 && /NEED_WEB/.test(clash.why[0]), 'lean: EPS ขัดกับงบ SEC → REVIEW โดยไม่เรียก AI', JSON.stringify(clash));
  calls = 0;
  const looked = await F.one(sym, { ...fullOpts, check: true, ask: say({}) });
  ok(looked.status === 'READY' && calls === 0 && looked.old > 0, 'full --check: ผ่านด่านก่อน AI แล้วหยุด ไม่เรียก AI', JSON.stringify(looked));
  { const B = require('../tools/queue/brief.js'), d = JSON.parse(fs.readFileSync(path.join(o.reportsDir, sym + '.json'), 'utf8')), n = structuredClone(d); n.prose.verdictBody = 'ข้อความใหม่ทดสอบ'; n.fundamentals.eps *= 2;
    const txt = B.render(sym, { old: d, next: n, pack: null, news: { oneOffs: [{ item: 'ค่าใช้จ่ายพิเศษ', url: 'https://x.y' }] }, held: null, seeds: JSON.parse(fs.readFileSync(o.seedsFile || path.join(ROOT, 'tools/seeds.json'), 'utf8')) });
    ok(/FV เปลี่ยน/.test(txt) && /verdictBody: ข้อความใหม่ทดสอบ/.test(txt) && /หลักฐาน oneOffs: ค่าใช้จ่ายพิเศษ$/m.test(txt) && !/verdictHeadline/.test(txt) && /eps [\d.]+→/.test(txt), 'brief: แสดงเฉพาะสิ่งที่เปลี่ยน พร้อมหลักฐาน', txt.slice(0, 400)); }
  const seen = [];
  const leanRun = await F.one(sym, { ...fullOpts, ask: async (x) => { seen.push(x); return { text: seen.length === 1
    ? '{"decision":"SAVE","patch":[{"path":"legs[0].inputs.multipleSource","value":"bogus"}]}' : '{"decision":"ESCALATE","why":"stop"}' }; } });
  ok(leanRun.status === 'REVIEW' && seen.length === 2 && seen[0].system === L.SYSTEM && seen[0].input.includes('TEXT (path: current)') &&
    seen[1].input.includes('VALIDATOR ERRORS') && !seen[1].input.includes('TEXT (path: current)') && seen[1].input.length < seen[0].input.length && !seen[1].input.includes('undefined'),
  'lean: รอบแก้ส่งเฉพาะข้อเท็จจริงและจุดที่ผิด', JSON.stringify(leanRun));
  const savedLean = await F.one(sym, { ...fullOpts, ask: async () => ({ text: '{"decision":"SAVE","patch":[]}' }) }), after = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(savedLean.status === 'SAVED' && after.meta.analysisDate === o.today && after.meta.aiModel === 'Claude Sonnet 5.6' && /Margin of Safety/.test(after.prose.mos),
    'lean: บันทึกผ่านทางเดิมพร้อมวันที่ เครดิต และข้อความ MOS จากโค้ด', JSON.stringify(savedLean));

  // ── audit (ผู้ตรวจอิสระแทนการรอคน) ──
  const A = require('../tools/queue/audit.js');
  const aPack = { peMedian: 15, ttm: { eps: 5 }, peSamples: [['2025', 20], ['2024', 15], ['2023', 12], ['2022', 18], ['2021', 14]].map(([y, multiple]) => ({ date: y + '-12-31', multiple })) };
  const aDoc = (m, src, inputs, extra) => ({ market: { px: 100 }, fundamentals: { eps: 5, epsBasis: 'gaap-ttm', beta: 1, opMargin: 44 }, legs: [{ method: m, inputs: { multiple: 15, multipleSource: src, ...inputs }, ...extra }, { method: 'dcf', inputs: { r: 9 } }] });
  const aView = (x, y) => ({ fv: (x + y) / 2, legs: [{ value: x }, { value: y }] }), sees = (doc, v = aView(50, 60), p = aPack) => A.witness(doc, v, p);
  { const w = (fcf, bank, v = aView(150, 160)) => { const d = aDoc('pe', 'median5y'), p = aPack; return A.witness({ ...d, fundamentals: { ...d.fundamentals, ...(bank ? { bank } : {}) } }, v, { ...p, ttm: { ...p.ttm, fcf } }); };
    ok(w(1) && !w(-1) && w(-1, true), 'audit: กำไรดีแต่เงินสดอิสระติดลบ → P/E ยืนยันว่าหุ้นถูกมากไม่ได้'); }
  ok(sees(aDoc('pe', 'median5y')) && !sees(aDoc('pe', 'median5y'), aView(110, 20)) && !sees(aDoc('ddm', 'median5y')) && !A.witness(aDoc('pe', 'median5y'), aView(50, 60)),
    'audit: |MOS| >40% ต้องมีตัวคูณตลาดที่วัดจริงชี้ทางเดียวกัน');
  ok([aDoc('pe', 'peer', { multiple: 60 }), aDoc('pe', 'peer'.concat(''), {}, { override: { eps: 40 } }), aDoc('pe', 'median5y', { multiple: 60 }), aDoc('pe', 'median5y', { multiple: 60, medianWindow: '4 ปี' }),
    aDoc('pbv', 'median5y'), aDoc('ps', 'median5y'), aDoc('pe', 'median5y', { base: 'epsForward' }), aDoc('pe', 'median5y', { multiple: 20, medianWindow: '1 ปี' }),
    aDoc('pe', 'median5y', { medianWindow: '3 ปี (2021–2023)' })].every((d) => !sees(d)) && !sees({ ...aDoc('pe', 'median5y'), fundamentals: { eps: 8, epsBasis: 'gaap-ttm' } }),
  'audit: ป้ายที่มาของตัวคูณหลบด่านไม่ได้ (peer · 60x · หน้าต่างสั้น/เก่า · pbv/ps · ฐาน EPS อื่น)');
  ok(A.measured(aPack, '3 ปี (2023–2025)') === 15 && A.measured(aPack, '4 ปี') === 16.5 && sees(aDoc('pe', 'median5y', { multiple: 16.5, medianWindow: '4 ปี' })), 'audit: โค้ดคำนวณมัธยฐานตามหน้าต่างเอง');
  ok(A.measured(aPack, 'FY2021–FY2025') === 15 && A.measured(aPack, 'FY2564–FY2568') === 15 && A.measured(aPack, 'FY2021–FY2030') === null && A.measured(aPack, '9 ปี') === null, 'audit: หน้าต่างเลยข้อมูลที่มี = วัดไม่ได้ · รับปี พ.ศ.');
  ok(!sees(aDoc('pe', 'median5y'), aView(105, 195)) && sees(aDoc('pe', 'median5y'), aView(130, 160)), 'audit: ขา P/E ที่แทบเท่าราคาเป็นพยานให้ขาอื่นไม่ได้');
  const wk = (d, old) => A.weak(d, old, aPack).length;
  ok(wk(aDoc('pe', 'median5y', { multiple: 60, medianWindow: '4 ปี' }), aDoc('pe', 'median5y', { multiple: 60 })) === 1 && !wk(aDoc('pe', 'median5y')) && !wk(aDoc('pe', 'median5y', { multiple: 16.5, medianWindow: '4 ปี' })) &&
    wk(aDoc('ps', 'median5y'), aDoc('ps', 'median5y', { multiple: 9 })) === 1 && !wk(aDoc('ps', 'median5y'), aDoc('ps', 'median5y')) && wk(aDoc('pe', 'median5y', { base: 'epsForward' }), aDoc('pe', 'median5y', { multiple: 9 })) === 1,
  'audit: ป้ายมัธยฐานที่โค้ดยืนยันไม่ได้ต้องถูกตรวจ · ตัวคูณเดิมที่ไม่ได้แก้ไม่เปลือง Token');
  ok(A.weak(aDoc('pe', 'peer')).length === 1 && A.weak(aDoc('pbv', 'sector')).length === 1, 'audit: peer/sector ต้องถูกตรวจ');
  const M = '|MOS| >40%', S2 = 'อัตราคิดลด DCF เปลี่ยน 9% → 7% ตรวจที่มาของเบตาก่อน', R = 'บริษัทแก้งบปีก่อนย้อนหลัง';
  ok(A.blocked([M], aDoc('pe', 'author', { multiple: 60 }), aView(50, 60), aPack).length === 1 && !A.blocked([M, 'FV ต่างจากใบเดิม >25%'], aDoc('pe', 'median5y'), aView(50, 60), aPack).length &&
    A.blocked(['ขา FV ห่างกัน >2 เท่า'], aDoc('pe', 'median5y'), aView(50, 60), aPack).length === 1 && /^NEED_WEB/.test(A.blocked([S2], aDoc('pe', 'median5y'), aView(50, 60), aPack)[0]), 'audit: ธงที่โค้ดไม่ยอมให้ AI ปล่อยผ่านเอง');
  const checks = (c) => ({ checks: c });
  ok(!A.blocked([S2, R], aDoc('pe', 'median5y'), aView(50, 60), aPack, checks([{ type: 'beta', value: 1, url: 'https://a.co' }, { type: 'recast', value: 44.2, url: 'https://a.co' }])).length &&
    A.blocked([S2, R], aDoc('pe', 'median5y'), aView(50, 60), aPack, checks([{ type: 'beta', value: 1.6, url: 'https://a.co' }, { type: 'recast', value: 30, url: 'https://a.co' }])).length === 2, 'audit: มีหลักฐานค่าตรงกับใบ = ธงเบตา/งบแก้ย้อนหลังไม่ค้างถาวร');
  const kept = N.clean({ symbol: 'ZZ', checks: [{ type: 'beta', value: 1.02, url: 'https://a.co/1' }, { type: 'recast', value: 5 }] }, 'ZZ').checks;
  ok(kept.length === 1 && kept[0].value === 1.02 && kept[0].type === 'beta', 'news: เก็บ checks เฉพาะที่มี URL', JSON.stringify(kept));
  ok(L.owned({ ...dcfDoc, meta: { priceNote: 'ปิด 18 มี.ค.' } }, lp, { sec: null, flow: null, rate, today: o.today, label: 'M' }).some((x) => x.path === 'meta.priceNote'), 'lean: วันที่ย่อไทยในหมายเหตุราคาถูกล้าง');
  ok(A.weak(aDoc('pe', 'author')).length === 1 && !A.weak(aDoc('pe', 'median5y'), null, aPack).length && A.weak({ legs: [{ method: 'declared', inputs: { value: 1 } }, { method: 'declared', role: 'context', inputs: { value: 1 } }] }).length === 1, 'audit: ค่าพิมพ์เองหรือตัวคูณผู้เขียนกำหนดต้องถูกตรวจ แม้ตัวเลขไม่ติดเกณฑ์');
  const ev = 'EPS TTM 6.68 × 15.1 = 100.9';
  ok(A.read({ verdict: 'PASS', checks: [{ flag: 1, evidence: ev }] }, ['a']).verdict === 'PASS' && A.read({ verdict: 'PASS', checks: [{ flag: 1, evidence: ev }] }, ['a', 'b']).verdict === 'HOLD' &&
    A.read({ verdict: 'PASS', checks: [{ flag: 1, evidence: 'ok' }] }, ['a']).verdict === 'HOLD' && A.read({ verdict: 'FIX', patch: [] }, ['a']).verdict === 'HOLD' && A.read(null, ['a']).verdict === 'HOLD', 'audit: PASS ต้องมีหลักฐานครบทุกธง · ตอบเสีย = HOLD');
  const measured = F.parsePack(fs.readFileSync(path.join(o.prepDir, sym + '.md'), 'utf8')).peMedian;
  const auditRun = async (reply, multiple) => {
    IO.write(file, candidate); const asked = [];
    const res = await F.one(sym, { ...fullOpts, ask: async () => ({ text: JSON.stringify({ decision: 'SAVE', patch: multiple }) }), askAudit: async (x) => { asked.push(x); return { text: JSON.stringify(reply(asked.length)) }; } });
    return { res, asked, doc: IO.read(file) };
  };
  const wide = [{ path: 'legs[1].inputs.g1', value: 45 }];
  const held1 = await auditRun(() => ({ verdict: 'PASS', checks: [1, 2, 3].map((flag) => ({ flag, evidence: ev })) }), wide);
  ok(measured > 0 && held1.res.status === 'REVIEW' && held1.asked.length === 1 && held1.asked[0].system === A.SYSTEM && /FLAGS/.test(held1.asked[0].input) && /CANNOT PASS/.test(held1.asked[0].input) && held1.doc.meta.analysisDate === candidate.meta.analysisDate,
    'audit: AI ตอบ PASS แต่ขา FV ห่างเกิน 2 เท่า → ไม่บันทึก ใบเดิมอยู่ต่อ', JSON.stringify([held1.res.why, held1.asked.length]));
  const repaired = await auditRun(() => ({ verdict: 'FIX', why: 'x', patch: [{ path: 'legs[1].inputs.g1', value: candidate.legs[1].inputs.g1 }, { path: 'market.px', value: 1 }] }), wide);
  ok(repaired.res.status === 'SAVED' && repaired.res.audited === 1 && repaired.doc.market.px === candidate.market.px && repaired.doc.legs[1].inputs.g1 === candidate.legs[1].inputs.g1, 'audit: แก้แล้วผ่านเกณฑ์ → บันทึกเอง ราคาไม่ถูกแตะ', JSON.stringify(repaired.res));
  // เบตา: r คิดจากเบตาในใบ/หลักฐานเท่านั้น AI แก้เบตาให้ตรงหลักฐานแล้วคง r เดิมไม่ได้
  const betaRun = async (value) => {
    const nd = path.join(tmp, 'beta-news'); fs.mkdirSync(nd, { recursive: true });
    fs.writeFileSync(path.join(nd, sym + '.json'), JSON.stringify({ symbol: sym, searchedAt: o.today, checks: value == null ? [] : [{ type: 'beta', value, url: 'https://a.co/b' }] }));
    const d0 = structuredClone(candidate); d0.fundamentals.beta = 1.7; IO.write(file, d0); let shown = '';
    const res = await F.one(sym, { ...fullOpts, newsDir: nd, loadFlow: async () => ({ ttm: { fcf: 2.5e9, interest: 2e8, rate: 0.2 }, years: [] }),
      ask: async (x) => { shown = x.input; return { text: JSON.stringify({ decision: 'SAVE', patch: [{ path: 'legs[1].inputs.g1', value: 20 }, { path: 'fundamentals.beta', value: 1 }] }) }; },
      askAudit: async () => ({ text: JSON.stringify({ verdict: 'PASS', checks: [1, 2, 3, 4, 5].map((flag) => ({ flag, evidence: ev })) }) }) });
    return { res, shown, r: +(shown.match(/WACC ([\d.]+)%/) || [])[1], doc: res.draft || IO.read(file) };
  };
  const noProof = await betaRun(null), proved = await betaRun(1);
  ok(noProof.res.status === 'REVIEW' && noProof.res.why.some((x) => /^NEED_WEB/.test(x)) && noProof.doc.fundamentals.beta === 1.7, 'audit: ไม่มีหลักฐานเบตา AI แก้เบตาเองไม่ได้ และยังติด NEED_WEB', JSON.stringify([noProof.res.status, noProof.res.why, noProof.doc.fundamentals.beta]));
  ok(proved.r < noProof.r - 2 && proved.doc.fundamentals.beta === 1 && proved.doc.legs[1].inputs.r === proved.r && !/1\.7(?!\d)/.test(proved.doc.legs[1].note || ''), 'audit: มีหลักฐานเบตา → โค้ดใช้คิด r ใหม่ เบตา อัตรา และหมายเหตุตรงกัน', JSON.stringify([proved.r, noProof.r, proved.res.status, proved.res.why, proved.doc.legs[1]]));
  const withBeta = (line) => F.parsePack(fs.readFileSync(path.join(o.prepDir, sym + '.md'), 'utf8').replace('=== TAGS', line + '\n=== TAGS')).beta;
  ok(withBeta('[2d] beta=0.65 (5 ปีรายเดือน · Yahoo 0.65 · StockAnalysis 0.65)') === 0.65 && withBeta('[2d] เบตายืนยันไม่ได้ (Yahoo 0.65 · StockAnalysis -)') === null && withBeta('[2d] beta=0.08 (x)') === null, 'fast: เบตาจาก prep ใช้เฉพาะค่าที่สองแหล่งตรงกันและอยู่ในช่วงเป็นไปได้');
  ok(!A.blocked([S2], aDoc('pe', 'median5y'), aView(50, 60), { ...aPack, beta: 1 }).length && !N.needs(dcfDoc, null, { beta: 1 }).length, 'audit: เบตาที่โค้ดดึงเองจากสองแหล่ง = ไม่ต้องค้นเว็บ');
  const FE = require('../tools/fetch-fundamentals.js');
  ok(/beta=0\.65 /.test(FE.betaLine(0.646, 0.647)) && !/beta=/.test(FE.betaLine(0.6, 1.2)) && !/beta=/.test(FE.betaLine(1, undefined)) && FE.betaLine() === null, 'fetch: เบตาพิมพ์เฉพาะเมื่อสองแหล่งตรงกัน');
  ok(F.postGate({ fv: 40, mos: 10, legs: legs(100, -20) }, { old: 40, mech: 40 }, 'full').some((x) => /ติดลบ/.test(x)), 'fast: ขา FV ติดลบไม่หลุดเกณฑ์ห่าง 2 เท่า');
  let asked0 = 0; IO.write(file, candidate);
  const early = await F.one(sym, { ...fullOpts, sec: { recast: true, statement: { form: '10-Q', filed: '2026-09-23', period: '2026-06-30' }, eps: null, events: [] }, ask: async () => { asked0++; return { text: '{}' }; } });
  ok(early.status === 'REVIEW' && /NEED_WEB/.test(early.why[0]) && asked0 === 0, 'lean: งบแก้ย้อนหลังยังไม่มีหลักฐาน = ไม่เสียรอบ AI', JSON.stringify([early, asked0]));
  { // state: ผู้เรียกที่ถือ state นาน ๆ ต้องไม่ลบงานของ process อื่น
    const ST = require('../tools/queue/state.js'), base = { startedAt: 'a', stocks: { A: { x: 1, old: 1 }, B: { y: 1 } } }, mine = { startedAt: 'b', stocks: { A: { x: 2 }, B: { y: 1 } } }, cur = { startedAt: 'a', stocks: { A: { x: 1, old: 1, committedSha: 'z' }, B: { y: 9 }, C: { n: 1 } } };
    ok(JSON.stringify(ST.applyDiff(cur, base, mine)) === JSON.stringify({ startedAt: 'b', stocks: { A: { x: 2, committedSha: 'z' }, B: { y: 9 }, C: { n: 1 } } }), 'state: save รวมเฉพาะช่องที่เปลี่ยน');
    const qd = path.join(tmp, 'qstate'), code = "const S=require(process.argv[1]);for(let i=0;i<15;i++)S.update(process.argv[2]+i,{v:i})";
    fs.mkdirSync(qd, { recursive: true });
    await Promise.all(['P', 'Q', 'R'].map((p) => new Promise((res) => require('child_process').spawn(process.execPath, ['-e', code, path.join(ROOT, 'tools/queue/state.js'), p], { env: { ...process.env, QUEUE_DIR: qd } }).on('close', res))));
    ok(Object.keys(JSON.parse(fs.readFileSync(path.join(qd, 'state.json'), 'utf8')).stocks).length === 45, 'state: หลาย process เขียนพร้อมกันไม่มีแถวหาย');
    const rgDoc = { legs: [{ method: 'pe', inputs: { multiple: 9, multipleSource: 'median5y' } }, { method: 'ddm', inputs: { r: 9, g: 2 } }, { method: 'pbv', inputs: { r: 9, g: 2 } }] };
    ok(F.tidy(rgDoc).legs.map((l) => l.family).join() === 'market,rg,rg', 'fast: ขา (r,g) ซ้ำถูกนับเป็นหนึ่งเสียง');
  }
  { const sd = { currency: 'USD', meta: { analysisDate: '2026-10-30' }, fundamentals: { eps: 5, revenue: 100, epsBasis: 'gaap-ttm' } }, sp = { ttm: { eps: 5, revenue: 100 } }, ss = { eps: 5.02, revenue: 100, events: [], statement: { filed: '2026-11-04' } };
    ok(F.sameStatement(sd, sp, ss, null) && !F.sameStatement(sd, { ttm: { eps: 5.4, revenue: 104 } }, ss, null) && !F.sameStatement(sd, sp, { ...ss, eps: 6 }, null) && !F.sameStatement(sd, sp, { ...ss, events: [{}] }, null) && !F.sameStatement(sd, sp, ss, { guidance: [{}], oneOffs: [], events: [] }),
      'fast: ยื่นงบทีหลังแต่ตัวเลขตรงกับใบแล้ว = ข้าม ไม่เรียก AI');
    const PR = require('../tools/queue/prep.js'), after = { after: false, source: 'x' };
    ok(PR.decideMode({ exists: true, rec: PR.liveRow({ bucket: 'FULL', shippedAt: 'x' }), lightRule: 'new', stmt: after }).mode === 'UPDATE-LIGHT' && PR.liveRow({ bucket: 'FULL' }).bucket === 'FULL' && !PR.liveRow({ bucket: 'PREPATCH', prepatchShippedAt: 'x' }).bucket, 'prep: ผลตัดสินของรอบที่ ship แล้วไม่ใช้ซ้ำ');
    const PS = require('../tools/price-sessions.js');
    ok(!PS.calendarGap(Date.UTC(2026, 11, 28)).length && PS.calendarGap(Date.UTC(2027, 10, 1)).length === 2 && !PS.calendarGap(Date.UTC(2027, 5, 1)).length, 'ปฏิทินตลาดปีหน้าขาด = เตือนล่วงหน้าตั้งแต่ พ.ย.'); }
  const reSec = { recast: true, revenue: 14990, statement: { form: '10-Q', period: '2026-09-30', filed: '2026-10-28' } }, marginOf = (recast) => {
    const base = { ...dcfDoc, meta: {}, prose: {}, fundamentals: { ...dcfDoc.fundamentals, opMargin: 30 } }, q = L.owned(base, lp, { sec: reSec, flow: null, rate: null, today: o.today, label: 'M', recast }), start = F.applyPatch(base, q);
    return L.relock(F.applyPatch(start, [{ path: 'fundamentals.opMargin', value: 44 }]), start, q).fundamentals.opMargin;
  };
  ok(marginOf(null) === 30 && marginOf(42) === 42, 'lean: มาร์จิ้นหลังบริษัทแก้งบมาจากหลักฐานเท่านั้น');
  { const nd = fs.mkdtempSync(path.join(require('os').tmpdir(), 'news-')), put = (facts) => fs.writeFileSync(path.join(nd, 'AAA.json'), JSON.stringify({ symbol: 'AAA', searchedAt: o.today, facts }));
    put([{ what: 'TBVPS', value: '102.72', period: 'Q3 2026', url: 'https://a.co' }, { what: 'ไม่มีแหล่ง', value: '1' }]);
    ok(N.load('AAA', o.today, nd).facts.map((x) => x.value).join() === '102.72' && /"facts":/.test(N.FORMAT), 'news: ข้อเท็จจริงที่ตอบ NEED_WEB ส่งถึงขั้นวิเคราะห์ เฉพาะข้อที่มีแหล่ง');
    put([]); ok(!('facts' in N.load('AAA', o.today, nd)), 'news: ไม่มีข้อเท็จจริงเพิ่ม = ไม่เพิ่มช่องว่างให้เปลือง Token'); fs.rmSync(nd, { recursive: true, force: true }); }
  ok(/"checks":/.test(N.FORMAT) && /needs/.test(N.RULES) && N.needs(dcfDoc, { recast: true }).join() === 'beta,recast' && !N.needs({ ...dcfDoc, currency: 'THB' }, null).length &&
    N.checked({ checks: [{ type: 'beta', value: 25, url: 'https://a.co' }] }, 'beta') === null, 'news: ขอหลักฐานเบตา/งบแก้ย้อนหลังเฉพาะหุ้นที่ต้องใช้ · ค่าเป็นไปไม่ได้ไม่รับ');
  { const fw = (epsForward, extra = {}) => A.weak({ fundamentals: { eps: 10, epsForward, epsBasis: 'gaap-ttm' }, legs: [{ method: 'pe', inputs: { multiple: 20, multipleSource: 'median5y', base: 'epsForward' }, ...extra }] }, null, { peMedian: 20 }).filter((x) => /สูงกว่า TTM/.test(x)).length;
    ok(fw(20) === 1 && fw(12) === 0 && fw(20, { role: 'context' }) === 0, 'audit: มัธยฐานจากกำไรจริงคูณกำไรคาดที่พุ่งเกิน 25% → ต้องมีผู้ตรวจ'); }
  { const na = (legs, peMedian) => !!A.noAnchor({ legs }, { peMedian }), dec = { method: 'declared', inputs: { value: 1 } }, ps = (multipleSource) => ({ method: 'evsales', inputs: { multiple: 3, multipleSource } });
    ok(na([dec, ps('peer')], null) && !na([dec, dec], 15) && !na([dec, ps('median5y')], null) && !na([dec, { method: 'dcf', inputs: {} }], null) && !na([dec, { method: 'ddm', inputs: {} }], null), 'audit: ไม่มีขาที่วัดได้และไม่มีมัธยฐาน P/E → พักก่อนเรียก AI'); }
  { const M = require('../tools/fetch-fundamentals.js').mixedCurrency, w = M({ finCur: 'CAD', cur: 'USD' }), md = (x) => `=== PREP X\n${x}\n=== TAGS`;
    ok(F.parsePack(md(w)).mixedCur && !F.parsePack(md('')).mixedCur && M({ finCur: 'USD', cur: 'USD' }) === null && M({ cur: 'USD' }) === null && M(null) === null, 'fundamentals: งบคนละสกุลกับราคา → พักก่อนใส่ตัวเลขลงใบ'); }
  { const w = (r, tg, role) => !!A.narrow({ legs: [{ method: 'dcf', role, inputs: { r, tg } }] });
    ok(w(6.27, 3.5) && !w(8.7, 3) && !w(6.27, 3.5, 'context') && !A.narrow({ legs: [{ method: 'pe', inputs: {} }] }), 'audit: DCF ที่ r ใกล้ g เกินไป → ใบเดิมอยู่ต่อ'); }
  { const leg = (method, role, inputs = { r: 9 }) => ({ method, role, inputs }), two = { legs: [leg('ddm'), leg('pbv')] }, one = { legs: [leg('ddm', 'context'), leg('pbv')] }, t = (n, p, beta, fv) => !!A.thin(n, p, { beta }, fv, 6.26);
    ok(t(one, two, null, 8.51) && !t(one, two, 1.1, 8.51) && !t(one, two, null, 7) && !t(two, two, null, 8.51) && !t(one, one, null, 8.51) && !t({ legs: [leg('pe')] }, two, null, 8.51) && t({ legs: [leg('declared')] }, two, null, 8.51) && t({ legs: [leg('pbv', undefined, { multiple: 0.52, multipleSource: 'median5y' })] }, two, 0.32, 8.51), 'audit: ตัดจนเหลือขาสมมติฐานขาเดียวแล้ว FV ขยับเกิน 25% → ใบเดิมอยู่ต่อ'); }
  { const Q = require('../tools/queue/quarters.js'), at = (ends, v) => ends.map((end, i) => ({ end, value: v[i] * 1e6 })), sep = ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'], jun = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30'], t = '2026-12-28';
    ok(/ไม่ตรงผลรวม/.test(Q.conflict(at(sep, [1864, 2563, 1874, -563]), 6668e6, t)) && Q.conflict(at(sep, [10, 10, 10, 10]), 40.5e6, t) === null, 'quarters: กำไร 12 เดือนไม่ตรงผลรวม 4 ไตรมาส → พักก่อนเรียก AI');
    ok(/ยังไม่รวมไตรมาสล่าสุด/.test(Q.conflict(at(jun, [11, 11, 16, 9]), 47.05e6, t)) && Q.conflict(at(jun, [13, 1, 25, 37]), 92.4e6, t) === null, 'quarters: ตารางขาดไตรมาสล่าสุด → พัก · ตารางใหม่กว่า Yahoo → ทำต่อ');
    ok(Q.conflict(null, 5e6, t) === null && Q.conflict(at(sep.slice(1), [1, 1, 1]), 5e6, t) === null, 'quarters: ไม่มีข้อมูลครบ 4 ไตรมาส = ไม่ขวาง');
    ok(Q.conflict(at(['2025-09-30', '2025-12-31', '2026-06-30', '2026-09-30'], [1864, 2563, 1874, -563]), 6668e6, t) === null && /2026-09 -563$/.test(Q.line(at(sep, [1, 2, 3, -563]))) && Q.line(null) === '', 'quarters: ไตรมาสหาย = ไม่เทียบ · AI เห็นไตรมาสที่ขาดทุน');
    const row = (type, v) => ({ meta: { type: [type] }, [type]: sep.map((asOfDate, i) => ({ asOfDate, reportedValue: { raw: v[i] * 1e6 } })) }), bafs = Q.rowsOf({ timeseries: { result: [row('quarterlyNetIncomeCommonStockholders', [-45, 138, 47, 34]), row('quarterlyNetIncome', [-31, 152, 61, 48])] } });
    ok(Q.conflict(bafs, 175e6, t) === null && Q.conflict(bafs, 229e6, t) === null && /ไม่ตรงผลรวม/.test(Q.conflict(bafs, 300e6, t)) && Q.rowsOf({}).length === 0, 'quarters: ดอกเบี้ยหุ้นกู้คล้ายทุน (BAFS) ไม่ใช่ตัวเลขขัดกัน');
    ok(Q.line(at(jun, [2, -8, 8, 7]), t) === '' && Q.line(at(sep, [2, -8, 8, 7]), t) !== '', 'quarters: ไตรมาสเก่ากว่าตารางไม่ส่งให้ AI เทียบ (LEO)');
    ok(Q.conflict(at(jun, [128.6, -1914.4, 264.5, -93.9]), -1608e6, t) === null, 'quarters: กำไรไตรมาสใหม่ใกล้ปีก่อน (SHR) ไม่ใช่ตารางล้าสมัย'); }
  { const H = require('../tools/queue/history.js'), u = 'https://www.set.or.th/en/market/product/stock/quote/ZZ/financial-statement/company-highlights', t = '2026-12-28';
    const rows = (list, x = {}) => ({ history: list.map(([y, price, pe, pbv, bvps]) => ({ date: `${y}-12-30`, price, pe, pbv, bvps, url: u, ...x })) });
    const psp = rows([[2023, 4.48, 16.21, 1.96, 2.28], [2024, 4.22, 9.83, 1.69, 2.5], [2025, 4.56, 7.02, 1.56, 2.93], [2026, 6.58, 7.77, 2.01, 3.27]]), eastw = rows([[2022, 5.3, 10.85, 0.78, 6.79], [2023, 4.18, 16.57, 0.6, 6.93], [2024, 2.74, null, 0.4, 6.86], [2025, 1.98, 203.06, 0.29, 6.86]]);
    const spa = rows([[2022, 11.8, null, 19.52, 0.6], [2023, 11.6, 48.21, 13.03, 0.89], [2024, 6.75, 24.22, 7.82, 0.86], [2025, 3.08, 17.56, 3.28, 0.94]]);
    ok(H.measure(psp, 'pe', t).value === 9.83 && H.measure(psp, 'pbv', t).value === 1.69 && H.measure(psp, 'pe', t).window === 'FY2023–FY2025', 'history: มัธยฐานจากสิ้นปีที่ปิดแล้ว ไม่นับคอลัมน์ล่าสุด (PSP)');
    ok(H.measure(eastw, 'pe', t) === null && H.measure(eastw, 'pbv', t).value === 0.5 && H.measure(spa, 'pbv', t) === null && H.measure(spa, 'pe', t).value === 24.22, 'history: ปีขาดทุน/กำไรเกือบศูนย์ไม่นับ · ไม่ถึง 3 ปีหรือแกว่งเกิน 3 เท่า = วัดไม่ได้');
    ok(H.measure(rows([[2023, 4.48, 9, 1.96, 9], [2024, 4.22, 9, 1.69, 9], [2025, 4.56, 9, 1.56, 9]]), 'pbv', t) === null && H.measure({ history: psp.history.map((x) => ({ ...x, url: 'https://www.set.or.th.evil.co/x' })) }, 'pe', t) === null && H.measure({ history: [psp.history[0], psp.history[0], psp.history[1]] }, 'pe', t) === null && H.measure(null, 'pe', t) === null,
      'history: P/BV ไม่ตรงราคา ÷ BVPS · แหล่งไม่ใช่ SET · ปีซ้ำ = ไม่รับ');
    const kept = N.clean({ symbol: 'ZZ', history: [...psp.history, { date: '2022-12-30', pe: 5 }, { ...psp.history[0], pe: '16.21' }] }, 'ZZ').history;
    ok(kept.length === 5 && kept[4].pe === null && !('history' in N.clean({ symbol: 'ZZ' }, 'ZZ')) && N.needs({ ...dcfDoc, region: 'TH', currency: 'THB' }, null).join() === 'history', 'news: ตัวคูณสิ้นปีรับเฉพาะตัวเลขที่มีแหล่ง · ขอเฉพาะหุ้นไทย');
    const rd = fs.mkdtempSync(path.join(require('os').tmpdir(), 'req-')), req = (needs) => N.prepareRequest([{ sym: 'ZZ', needs }], t, t, rd);
    ok(/company-highlights/.test(req(['history'])) && /in this thread/.test(req(['history'])) && !/company-highlights/.test(req([])) && /OpenBot Browser/.test(N.RULES), 'news: โจทย์หนึ่งหุ้นหนึ่งเธรด · หุ้นอื่นไม่แบกคำสั่งของหุ้นไทย'); fs.rmSync(rd, { recursive: true, force: true });
    const pk = () => H.apply({ peMedian: null, peSamples: [], ttm: {} }, psp, t), doc = (legs, f = {}) => ({ fundamentals: { eps: 0.85, bvps: 3.27, epsBasis: 'ifrs', ...f }, legs }), dec = (label) => ({ method: 'declared', label, inputs: { value: 5 }, note: 'เดิม' });
    const go = (d, p = pk()) => H.anchor(d, p, (l) => !A.confirms(l, p)), m = (d, p) => go(d, p).doc.legs.map((l) => `${l.method}:${l.inputs.multiple ?? l.inputs.value ?? '-'}`).join();
    ok(m(doc([dec('DDM'), dec('มูลค่าเดิม')])) === 'pe:9.83,pbv:1.69' && m(doc([{ method: 'pe', inputs: { multiple: 14, multipleSource: 'peer' } }, dec('Justified P/BV')])) === 'pe:9.83,pbv:1.69' && m(doc([{ method: 'pe', inputs: { multiple: 14.4, multipleSource: 'median5y', medianWindow: '2 ปี' } }, { method: 'ddm', inputs: { g: 3, r: 9 } }, dec('DDM')])) === 'pe:9.83,ddm:-,pbv:1.69' && m(doc([{ method: 'ddm', inputs: { g: 3, r: 9 } }, { method: 'pbv', inputs: { g: 3, r: 9 } }])) === 'ddm:-,pbv:1.69' && m(doc([{ method: 'pe', inputs: { multiple: 9.83, multipleSource: 'median5y', medianWindow: 'FY2023–FY2025' } }, { method: 'pbv', inputs: { g: 3, r: 9 } }, dec('DDM')])) === 'pe:9.83,pbv:-,declared:5',
      'history: แทนตัวคูณที่วัดไม่ได้ด้วยค่าจาก SET ก่อนเรียก AI · มีขาที่วัดได้แล้ว = ขาอื่นคงไว้');
    ok(m(doc([{ method: 'pe', inputs: { multiple: 14, multipleSource: 'peer' } }], { eps: -1 })) === 'pe:14' && m(doc([{ method: 'pe', inputs: { multiple: 14, multipleSource: 'peer' } }], { epsBasis: 'adj-ttm' })) === 'pe:14' && !go(doc([{ method: 'pe', inputs: { multiple: 14, multipleSource: 'peer' } }]), { peMedian: 15, peSamples: [] }).changed.length, 'history: ขาดทุน/ฐาน adjusted/มัธยฐานจาก prep = ไม่แทนให้');
    const p = pk(), d = go(doc([dec('a'), dec('b')]), p).doc;
    ok(!A.weak(d, null, p).length && !A.noAnchor(doc([dec('a')]), p) && A.weak({ ...d, legs: [{ ...d.legs[1], inputs: { ...d.legs[1].inputs, multiple: 3 } }] }, null, p).length === 1, 'audit: P/BV ที่ตรงมัธยฐานจาก SET ผ่านโดยโค้ด · ค่าอื่นยังต้องตรวจ');
    const cl = (f, news, px, q = p) => H.clash(doc([], f), q, news, px);
    ok(/ขัดกัน/.test(cl({ eps: 0.1 }, null, 3)) && !cl({ eps: 0.1 }, { oneOffs: [{ material: true }] }, 3) && !cl({ eps: 0.1 }, null, 7) && !cl({}, null, 6.58) && !cl({ eps: -1 }, null, 3), 'history: ตัวคูณที่วัดได้ห่างเกิน 2 เท่าคนละฝั่งราคา → พักก่อนเรียก AI · มีรายการพิเศษ = ให้ AI ปรับฐานก่อน');
    { const tbl = (l) => `\n  2025-12-31  EPS 1.87  ราคาเฉลี่ย 24.14 (12 เดือน)  →  P/E 12.9x\n${l.join('\n')}\n`, gap = '  2023-12-31  — ข้าม: ราคาไม่ครอบคลุมงวด', y24 = (m) => `  2024-12-31  EPS 3.60  ราคาเฉลี่ย 45.50 (${m} เดือน)  →  P/E 12.6x`;
      const neo = { text: tbl([y24(8), gap]), ttm: {} }, sav = { text: tbl([y24(11), gap]), ttm: {} }, full = { text: tbl([y24(11)]), ttm: {} };
      ok(H.yearEnds(neo) === 2 && H.yearEnds(sav) === 3 && H.yearEnds(full) === null && H.yearEnds({}) === null, 'history: นับสิ้นปีที่มีได้จากตารางราคา (NEO 2 · SAV 3)');
      ok(/ไม่ถึง 3 สิ้นปี/.test(H.unmeasured(neo, null, 44)) && !H.unmeasured(neo, null, 30) && !H.unmeasured(sav, null, 44) && /จาก SET/.test(H.unmeasured(sav, eastw, -44)) && !H.unmeasured({ ...sav, pbvMedian: 1 }, eastw, 44) && !H.unmeasured({ ...neo, peMedian: 9 }, null, 44) && !H.unmeasured(neo, null, undefined),
        'history: วัดตัวคูณไม่ได้เลยและห่างราคาเกิน 35% → พักก่อนเรียก AI · ยังไม่ค้น SET ≠ วัดไม่ได้');
      const old = (text = '') => ({ peMedian: 21.4, peSamples: [{ date: '2025-12-31', multiple: 21.4 }], text, ttm: {} }), swing = rows([[2022, 1, 39.86, 1, 1], [2023, 1, 27.11, 1, 1], [2024, 1, 18.21, 1, 1], [2025, 1, 11.07, 1, 1]]);
      const a1 = H.apply(old(), swing, t), a2 = H.apply(old('\n  2022-12-31  EPS 0.32  ราคาเฉลี่ย 68.94 (12 เดือน)  →  P/E 218.0x   ⛔ ตัดออก: x\n'), swing, t), a3 = H.apply(old(), rows([[2024, 1, 9, 1, 1], [2025, 1, 9, 1, 1]]), t);
      ok(a1.peMedian === 22.66 && a1.peWindow === 'FY2022–FY2025' && a2.peMedian === 18.21 && a3.peMedian === 21.4 && !a3.peWindow && H.measure(swing, 'pe', t) === null, 'history: หุ้นไทยใช้ P/E สิ้นปีจาก SET แทนราคาเฉลี่ยรายปี · ตัดปีกำไรเกือบศูนย์ · ไม่ครบ 3 ปี = ค่าเดิม'); }
    { const at = (eps, over) => ({ region: 'TH', market: { px: 3 }, ...doc([{ method: 'pe', inputs: { multiple: 9.83 }, ...(over ? { override: over } : {}) }], { eps }) }), raw = at(0.1), fix = at(0.1, { eps: 0.4, why: 'ตัดขาดทุนด้อยค่าครั้งเดียว' });
      ok(/ขัดกัน/.test(H.conflict(raw, p, 3, raw)) && !H.conflict(fix, p, 3, raw) && /ขัดกัน/.test(H.conflict(fix, p, 3, fix)) && /ขัดกัน/.test(H.conflict(at(0.1, { eps: 0.4 }), p, 3, raw)), 'history: ตรวจซ้ำหลัง AI ตอบ · ปรับฐาน EPS พร้อมเหตุผล = ผ่าน · override เดิมจาก v2 หรือไม่มีเหตุผล = ยังพัก (BAM)');
      const relabel = { ...raw, fundamentals: { ...raw.fundamentals, epsBasis: 'adj-ttm' } }; ok(/ขัดกัน/.test(H.conflict(relabel, p, 3, raw)), 'history: AI เปลี่ยนป้ายฐาน EPS หลบด่านไม่ได้');
      const wide = H.apply({ peMedian: null, peSamples: [], ttm: {} }, rows([[2023, 4.48, 9, 1.96, 2.28], [2024, 4.22, 9, 1.69, 2.5], [2025, 1.5, 9, 0.5, 3]]), t);
      ok(!wide.pbvWindow && wide.pbvCheck === 1.69 && /ขัดกัน/.test(H.conflict(raw, wide, 3)), 'history: P/BV แกว่งเกิน 3 เท่าใช้เป็นขา FV ไม่ได้ แต่ยังใช้จับความขัดแย้ง (BGC)');
      const cv = require('../tools/queue/postcheck.js').checkValuation, th = at(0.85);
      ok(/2\.55 เท่า/.test(cv(th, [2, 5.1], null).join()) && !cv(th, [2, 4], null).length && !cv(th, [5], null).length && /ติดลบ/.test(cv(th, [-1, 4], null).join()) && /ขัดกัน/.test(cv(raw, [5], p).join()) && !cv({ ...raw, region: 'US' }, [5], p).length, 'postcheck: ขาห่างเกิน 2 เท่าและ P/E ขัดกับ P/BV ถูกจับแม้แก้ร่างด้วยมือ (GPSC)');
      const lit = F.tidy({ legs: [], prose: { valuation: 'x {{lit:฿5}}' }, meta: { litReasons: { '฿5': 'ใช้อยู่จริง', '฿9': 'ไม่มีแล้ว' } } }), none = F.tidy({ legs: [], prose: {}, meta: { litReasons: { '฿9': 'ไม่มีแล้ว' } } });
      ok(Object.keys(lit.meta.litReasons).join() === '฿5' && !none.meta.litReasons, 'tidy: เหตุผล lit ที่ไม่มีข้อความใช้แล้วถูกลบโดยโค้ด'); }
    ok(/P\/BV history/.test(H.line(p)) && H.line({}) === '', 'history: หุ้นที่ไม่มีประวัติจาก SET prompt เท่าเดิม'); }
  { const d = { legs: [1] }, pk = { ttm: { eps: 1 }, peSamples: [] }, key = (n, x = d, q = pk) => F.holdKey(x, q, n, null, ['m']), k = key({ searchedAt: '2026-12-01', facts: [] }), was = (x) => ({ status: 'REVIEW', out: 900, key: k, px: 10, why: ['ขาดหลักฐาน'], ...x });
    ok(k === key({ searchedAt: '2026-12-28', facts: [] }) && k !== key({ facts: [1] }) && k !== key({ facts: [] }, { legs: [2] }) && k !== key({ facts: [] }, d, { ...pk, ttm: { eps: 2 } }), 'full: ลายนิ้วมือเปลี่ยนเมื่องบ หลักฐาน หรือใบเปลี่ยน ไม่ใช่เมื่อวันค้นเปลี่ยน');
    ok(F.heldBefore(was(), k, 10.5) === 'ขาดหลักฐาน' && !F.heldBefore(was(), k, 11.5) && !F.heldBefore(was({ out: 0 }), k, 10) && !F.heldBefore(was({ status: 'SAVED' }), k, 10) && !F.heldBefore(was(), 'x', 10) && !F.heldBefore(null, k, 10), 'full: พักไว้แล้วข้อมูลเดิม = ไม่เรียก AI ซ้ำ · ราคาขยับเกิน 10% = ตรวจใหม่'); }
  { const div = (d1, dps) => F.roll({ fundamentals: { dps: 0.6 }, legs: [{ method: 'ddm', inputs: { g: 3, r: 9, d1 } }] }, { ttm: {}, dps }, null).doc, a = div(0.618, 1), b = div(0.45, 1);
    ok(a.fundamentals.dps === 1 && a.legs[0].inputs.d1 === 1.03 && b.fundamentals.dps === 1 && b.legs[0].inputs.d1 === 0.45 && div(0.618, null).fundamentals.dps === 0.6, 'fast: ปันผลใหม่ที่ตรงสองแหล่งขยับ D₁ ตาม แต่ไม่ทับ D₁ ที่ผู้เขียนปรับเอง');
    ok(A.weak(a, { fundamentals: { dps: 0.6 }, legs: [] }, {}).some((x) => /ปันผลพิเศษ/.test(x)) && !A.weak(a, { fundamentals: { dps: 0.9 }, legs: [] }, {}).some((x) => /ปันผลพิเศษ/.test(x)), 'audit: ปันผลกระโดดเกิน 25% → ต้องยืนยันว่าไม่ใช่ปันผลพิเศษ'); }
  ok(A.basisKey(aDoc('pe', 'peer'), ['x']) !== A.basisKey(aDoc('pe', 'median5y'), ['x']) && A.basisKey({ ...aDoc('pe', 'peer'), prose: { a: 1 } }, ['x']) === A.basisKey(aDoc('pe', 'peer'), ['x']), 'audit: แก้แค่ข้อความ = ไม่ตรวจซ้ำ · แก้มูลค่า = ตรวจใหม่');
  const dated = L.owned({ ...dcfDoc, meta: { priceNote: 'ราคาปิด Sep 18' } }, lp, { sec: null, flow: null, rate, today: o.today, label: 'M' }), plain = L.owned({ ...dcfDoc, meta: { priceNote: 'ปิดตลาด 16:00 ET' } }, lp, { sec: null, flow: null, rate, today: o.today, label: 'M' });
  ok(dated.some((x) => x.path === 'meta.priceNote' && !/Sep/.test(x.value)) && !plain.some((x) => x.path === 'meta.priceNote'), 'lean: วันที่เก่าที่พิมพ์ค้างในหมายเหตุราคาถูกล้าง');
  { const usd = (v) => ({ units: { USD: [{ start: '2025-01-01', end: '2025-12-31', val: v, filed: '2026-02-01' }] } });
    ok(SEC.revenueOf({ 'us-gaap': { RevenueFromContractWithCustomerExcludingAssessedTax: usd(2716), Revenues: usd(11847) } }, '2025-12-31') === 11847 && SEC.revenueOf({}, '2025-12-31') === null, 'sec: รายได้จากสัญญาเป็นแค่บางส่วน → ใช้รายได้รวม (BG/COF/SUNB)');
    const { parseArgs } = require('../tools/queue/args.js'), bad = (a) => { try { parseArgs(a); return ''; } catch (e) { return e.message; } };
    ok(/--nopush/.test(bad(['ship', 'AAPL', '--nopush'])) && !bad(['ship', 'AAPL', '--no-push']) && !bad(['ship', '--batch', 'AA BB']), 'args: ตัวเลือกพิมพ์ผิดต้องหยุด ไม่ใช่เงียบแล้ว push จริง'); }
  fs.rmSync(tmp, { recursive: true, force: true });

  const b = (d, q) => SH.batchPlan(['AA', 'BB'], d, q || { AA: 'pass', BB: 'pass' }).errors;
  ok(!b(['reports/AA.json', 'reports/BB.json', 'reports.json']).length, 'ship --batch: ชุดปกติผ่าน');
  ok(b(['reports/AA.json']).length === 1 && b(['reports/AA.json', 'reports/BB.json', 'build.js']).length === 1 && b(['reports/AA.json', 'reports/BB.json'], { AA: 'pass', BB: 'review' }).length === 1, 'ship --batch: ใบไม่เปลี่ยน / ไฟล์อื่นค้าง / postcheck ไม่ผ่าน = ปฏิเสธ');
  ok(SH.batchPlan(Array.from({ length: 26 }, (_, i) => 'S' + i), Array.from({ length: 26 }, (_, i) => `reports/S${i}.json`), Object.fromEntries(Array.from({ length: 26 }, (_, i) => ['S' + i, 'pass']))).errors.length === 1, 'ship --batch: เกิน 25 ใบ = ปฏิเสธ');
})();

// ธีมใน prompt ของ prep: หุ้นใหม่ได้รายการธีมแยกหมวด · หุ้นเดิมได้ธีม + หมวดปัจจุบัน (29 ธ.ค. 2569)
{
  const { tagBlock } = require('../tools/queue/prep.js');
  const a = tagBlock('ZZNEW', 'NEW'), b = tagBlock('ANT', 'UPDATE');
  ok(/ai-model-developer=/.test(a) && /ธีมแรก = ธุรกิจหลัก/.test(a), 'prep: ใบ NEW มีรายการธีมให้เลือกใน prompt');
  ok(b.startsWith('ai-model-developer') && /หมวด: /.test(b) && !/thai-bank=/.test(b), 'prep: ใบ UPDATE แสดงธีม + หมวดเดิม ไม่ยัดรายการทั้งคลัง');
}

ok(require('node:child_process').spawnSync(process.execPath, [require('node:path').join(__dirname, 'news-facts-test.js')], { stdio: 'inherit' }).status === 0, 'news-facts-test ผ่าน');

// ─────────────────────────── (Task 10–14 แทรกเทสเหนือบรรทัดนี้) ───────────────────────────
Promise.all([verifyRun, Promise.resolve(pending), applyEditsRacePromise, Promise.resolve(v3PrepatchPromise), fastPromise])
  .catch((e) => { nFail++; console.error('✗ earnings-calendar-test/apply-edits-race ระเบิด (async) — ' + (e && e.message)); })
  .then(() => {
    console.log(`queue-test: ${nOK}/${nOK + nFail} ผ่าน`);
    if (nFail) { console.log('❌ runbook มีบั๊ก'); process.exit(1); }
    process.exit(0);
  });
