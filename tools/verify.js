#!/usr/bin/env node
'use strict';
/**
 * verify.js — `npm run verify`: รันทุกขั้นของ `verify:serial` ใน package.json โดยไม่ต่อคิวกัน
 *   ขั้นที่อ่าน dist/ (AFTER) รอ build.js เสร็จก่อน · ขั้นอื่นไม่แตะไฟล์ร่วมกัน จึงรันพร้อมกันได้ตามจำนวนแกน (ไม่เกิน MAX)
 *   ขั้นไหนล้ม = exit 1 และพิมพ์ชื่อขั้นท้าย log · ขั้นอื่นรันต่อให้จบ จะได้เห็นปัญหาครบในรอบเดียว
 *   ไล่ปัญหาทีละขั้นแบบเดิม: npm run verify:serial · กำหนดจำนวนเอง: VERIFY_JOBS=1 npm run verify
 */
const path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), MAX = 8;
const BUILD = 'build.js', AFTER = new Set(['test/build-test.js', 'test/engine-exec.js', 'test/skeleton-test.js', 'test/check-site.js']);
const SLOW = ['test/v3-test.js', BUILD, 'test/queue-test.js', 'test/check-v3.js', 'test/v2-path-test.js']; // เริ่มก่อน จะได้ไม่เหลือขั้นยาวไว้ท้ายสุด

const stepsOf = (chain) => String(chain || '').split('&&').map((s) => s.trim().replace(/^node /, '')).filter(Boolean);
const rank = (s) => { const i = SLOW.indexOf(s); return i < 0 ? SLOW.length : i; };
/** run(ขั้น) → Promise<รหัสออก> · คืน [{ step, code }] ครบทุกขั้น · build ล้ม = ขั้นที่ต้องใช้ dist ไม่ได้รัน (code null) */
async function runAll(steps, jobs, run) {
  const wait = [...steps].sort((a, b) => rank(a) - rank(b)), out = [], needBuild = steps.includes(BUILD); let built = needBuild ? 0 : 1;
  const next = () => { const i = wait.findIndex((s) => built || !AFTER.has(s)); return i < 0 ? null : wait.splice(i, 1)[0]; };
  await new Promise((done) => {
    let live = 0;
    const fill = () => {
      while (live < jobs) {
        const step = next(); if (!step) break; live++;
        Promise.resolve().then(() => run(step)).catch(() => 1).then((code) => { live--; out.push({ step, code }); if (step === BUILD) { if (code === 0) built = 1; else for (let i = wait.length - 1; i >= 0; i--) if (AFTER.has(wait[i])) out.push({ step: wait.splice(i, 1)[0], code: null }); } fill(); });
      }
      if (!live) done();
    };
    fill();
  });
  return out;
}

function exec(step) {
  return new Promise((done) => {
    const t = Date.now(), buf = [], p = spawn(process.execPath, [step], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (b) => buf.push(b)); p.stderr.on('data', (b) => buf.push(b));
    const end = (code) => { process.stdout.write(`\n── ${code === 0 ? '✓' : '✗'} ${step} (${((Date.now() - t) / 1000).toFixed(1)} วิ)\n${Buffer.concat(buf)}`); done(code); };
    p.on('error', (e) => { buf.push(Buffer.from(e.message + '\n')); end(1); }); p.on('close', (code) => end(code === null ? 1 : code));
  });
}

module.exports = { stepsOf, runAll, AFTER, BUILD };
if (require.main === module) (async () => {
  const steps = stepsOf(require('../package.json').scripts['verify:serial']), t = Date.now();
  const jobs = Math.max(1, Number(process.env.VERIFY_JOBS) || Math.min(MAX, os.availableParallelism()));
  const res = await runAll(steps, jobs, exec), bad = res.filter((r) => r.code !== 0), sec = ((Date.now() - t) / 1000).toFixed(0);
  if (bad.length || res.length !== steps.length) { console.error(`\n❌ verify ไม่ผ่าน ${bad.length}/${steps.length} ขั้น (${sec} วิ): ${bad.map((r) => r.step + (r.code === null ? ' (ไม่ได้รัน เพราะ build ล้ม)' : '')).join(' · ')}`); process.exit(1); }
  console.log(`\n✅ verify ผ่านครบ ${steps.length} ขั้น (${sec} วิ · พร้อมกัน ${jobs})`);
})();
