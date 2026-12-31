#!/usr/bin/env node
'use strict';
// Offline tests of the scheduled-job helpers: missing-price streaks, the commit guard, the flag issue body, rate expiry.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync, execFileSync } = require('child_process');
// A pre-push hook exports GIT_DIR of the real repository: without this, the temporary repository below would commit into it.
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
const ROOT = path.join(__dirname, '..'), C = require('../tools/price-cron-data.js');
let bad = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) bad++; };

// 1) streak
const day = (expected, ...missing) => ({ expected, missing });
let s = C.nextState(undefined, day('2027-01-04', 'AAA', 'BBB'));
s = C.nextState(s, day('2027-01-04', 'AAA'));                       // second pass, same date
ok(s.streak.AAA === 1 && !('BBB' in s.streak), 'streak: a second pass on the same date does not add');
s = C.nextState(C.nextState(s, day('2027-01-05', 'AAA', 'CCC')), day('2027-01-06', 'AAA'));
ok(s.streak.AAA === 3 && Object.keys(s.streak).length === 1, 'streak: counts sessions in a row and drops symbols with a price');
const job = (st, already = false) => ({ markets: ['US'], counts: { US: { already } }, state: { US: st } });
ok(/AAA \(3 sessions/.test(C.stuck(job(s)).join()) && !C.stuck(job(s, true)).length, 'stuck: reported at 3 sessions, not on a repeat run');
s = C.nextState(s, day('2027-01-07', 'AAA'));
ok(!C.stuck(job(s)).length && C.stuck(job({ streak: { AAA: 10 } })).length === 1, 'stuck: quiet at 4, again at 10');
ok(!('streak' in C.nextState(s, day('2027-01-08'))), 'streak: nothing missing leaves the state shape as before');
ok(C.nextState({ date: '2027-01-04', missing: ['AAA'] }, day('2027-01-05', 'AAA')).streak.AAA === 2, 'streak: a state saved before this field still counts');

// 2) the guard that limits what the price job may commit
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cron-guard-')), git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  const put = (f, v) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(v)); };
  const run = () => { git('add', '-A'); const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/check-price-cron-diff.js')], { cwd: dir, encoding: 'utf8' }); return r.status; };
  const doc = { symbol: 'AAA', market: { px: 1 }, _sig: 'a', prose: 'x' }, row = { symbol: 'AAA', updated: '2027-01-01', hash: 'h', price: 1 };
  try {
    git('init', '-q');
    if (fs.realpathSync(String(git('rev-parse', '--show-toplevel')).trim()) !== fs.realpathSync(dir)) throw new Error('the temporary repository is not its own top level');
    put('reports/AAA.json', doc); put('reports.json', [row]); put('tools/x.json', 1); git('add', '-A'); git('-c', 'core.hooksPath=/dev/null', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
    put('reports/AAA.json', { ...doc, market: { px: 2 }, _sig: 'b' }); put('reports.json', [{ ...row, price: 2 }]);
    ok(run() === 0, 'guard: a price-only change passes');
    put('reports/AAA.json', { ...doc, prose: 'y' }); ok(run() !== 0, 'guard: changed analysis text is refused');
    put('reports/AAA.json', doc); put('reports.json', [{ ...row, updated: '2027-01-02' }]); ok(run() !== 0, 'guard: changed analysis date is refused');
    put('reports.json', [row]); put('tools/x.json', 2); ok(run() !== 0, 'guard: any other file is refused');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 3) flag issue body
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cron-flags-')), f = path.join(dir, 'flags.json');
  const body = (flags, PREV_BODY, TODAY) => { fs.writeFileSync(f, JSON.stringify(flags)); return spawnSync(process.execPath, [path.join(ROOT, 'tools/flags-issue-body.js')], { encoding: 'utf8', env: { ...process.env, FLAGS_FILE: f, PREV_BODY, TODAY } }).stdout; };
  const flag = (symbol) => ({ symbol, reason: 'drift', reportPrice: 10, marketPrice: 20, diffPct: 100, flaggedAt: '2027-01-04' });
  try {
    const a = body([flag('AAA'), flag('BBB')], '', '2027-01-04'), b = body([flag('BBB'), flag('CCC')], a, '2027-01-05');
    ok(/\*\*2 ตัว\*\* · เข้าใหม่รอบนี้ \+2/.test(a), 'issue body: first run lists every symbol as new');
    ok(/เข้าใหม่:\*\* CCC/.test(b) && /ออกจากคิว:\*\* AAA/.test(b) && /\| 2027-01-04 \|/.test(b) && /\| 2027-01-05 \|/.test(b), 'issue body: next run shows what came and went and keeps the history');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 4) discount-rate expiry
{
  const { ratesDue } = require('../tools/queue/lean.js'), R = { USD: { riskFree: { date: '2026-12-24' }, erp: { date: '2026-12-01' } } };
  ok(!ratesDue('2027-01-10', R).length && /erp เหลือ 9 วัน/.test(ratesDue('2027-01-23', R).join()) && /riskFree หมดอายุแล้ว/.test(ratesDue('2027-02-20', R).join()), 'rates: warned 10 days ahead and after expiry');
}
process.exit(bad ? 1 : 0);
