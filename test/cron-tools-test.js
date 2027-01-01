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
// 5) the reusable to-do issue (fake gh: no network)
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cron-note-')), log = path.join(dir, 'log'), body = path.join(dir, 'body.md');
  fs.writeFileSync(path.join(dir, 'gh'), '#!/usr/bin/env bash\necho "$1 $2" >> "$GH_LOG"\nif [[ "$2" == list ]]; then echo "$GH_NUM"; fi\nif [[ "$2" == view ]]; then printf "%s\\n" "$GH_BODY"; fi\n', { mode: 0o755 });
  const run = (text, num, old) => { fs.writeFileSync(body, text); fs.writeFileSync(log, ''); const r = spawnSync('bash', [path.join(ROOT, 'tools/ci-note.sh'), 'Title', body], { encoding: 'utf8', env: { ...process.env, PATH: dir + ':' + process.env.PATH, GH_LOG: log, GH_NUM: num, GH_BODY: old } }); return r.status + ':' + fs.readFileSync(log, 'utf8').trim().split('\n').map((x) => x.replace('issue ', '')).join(); };
  try {
    ok(run('a\n', '', '') === '0:list,create' && run('a\n', '7', 'a') === '0:list,view' && run('b\n', '7', 'a') === '0:list,view,edit,comment' && run('', '7', 'a') === '0:list,close' && run('', '', '') === '0:list', 'to-do issue: opened once, edited only when the list changes, closed when empty');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// 6) deals.json: end date, review day, age
{
  const DN = require('../tools/deal-notice.js'), D = { acquirer: 'Acme', terms: 'เงินสด $10', status: 'ประกาศแล้ว', basis: 'cash', source: 'https://example.com/a', checked: '2026-12-24' };
  const src = '<header>h</header><div class="mos-verdict {{rd:mosClass}}">\n<div class="big">{{rd:mos}}</div>\n<div class="txt">x</div>\n</div>\n<div class="grid g3">\n<div class="metric"><div class="k">x</div></div>\n</div>\n<div class="calc"></div><div class="vcell"><div class="k">ส่วนต่างจากราคา</div><div class="v {{rd:mosClass}}">{{rd:mos}}</div></div><div class="zone">x</div>';
  // P3: วันสิ้นสุดของคำเสนอซื้อ
  const E = { ...D, until: '2027-01-06', headline: 'มีคำเสนอซื้อหุ้น', follow: 'ผลคำเสนอซื้อ' }, late = DN.applyDeal(src, DN.asOf(E, '2027-01-07'), 'X');
  ok(DN.asOf(E, '2027-01-06') === E && /สิ้นสุดระยะเวลาแล้วเมื่อ 6 ม\.ค\. 2570 กำลังตรวจผล/.test(late) && !/มีคำเสนอซื้อหุ้น/.test(late) && !/ราคาที่ผู้ซื้อเสนอ|สำเร็จ|ปิดดีลแล้ว/.test(late), 'deals: พ้นวันสุดท้าย → บอกว่าหมดเวลา กำลังตรวจผล ไม่อ้างผล');
  ok(DN.validateDeals({ X: { ...D, until: '2027-02-30' } }).length === 1 && DN.validateDeals({ X: { ...D, review: 'ต้นปี' } }).length === 1 && !DN.validateDeals({ X: E }).length, 'validateDeals: until/review ต้องเป็นวันที่จริง');
  const CD = require('../tools/check-deals.js'), sy = (x, t) => CD.due(x, t).map((y) => y.sym).join();
  ok(sy({ A: E }, '2027-01-06') === '' && sy({ A: E }, '2027-01-07') === 'A', 'check-deals: เตือนเมื่อพ้นวันสิ้นสุด');
  ok(sy({ A: { ...D, review: '2027-01-14' } }, '2027-01-13') === '' && sy({ A: { ...D, review: '2027-01-14' } }, '2027-01-14') === 'A' && sy({ A: { ...D, review: '2027-01-14', checked: '2027-01-14' } }, '2027-01-20') === '', 'check-deals: เตือนในวันทบทวนจนกว่าจะตรวจ');
  ok(sy({ A: D }, '2027-01-23') === '' && sy({ A: D }, '2027-01-24') === 'A' && CD.text([]) === '', 'check-deals: เตือนเมื่อไม่ได้ตรวจเกิน 30 วัน · ไม่มีอะไรต้องทำ = ว่าง');
}
// 7) rules every workflow must keep
{
  const dir = path.join(ROOT, '.github/workflows'), all = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
  const code = (t) => t.replace(/^\s*#.*$/gm, ''), push = all.filter(([, t]) => /git push|ship-price-cron/.test(code(t)));
  ok(push.length >= 6 && push.every(([, t]) => /^    if: github\.ref == 'refs\/heads\/main'/m.test(t)), 'workflows: every job that pushes runs on main only');
  // loan-rates keeps its own issue, because it also lists banks that need a check by hand
  const wf = all.filter(([f, t]) => /^  schedule:/m.test(code(t)) && f !== 'update-loan-rates.yml');
  ok(wf.length >= 7 && wf.every(([, t]) => /^concurrency:/m.test(t) && /^permissions:/m.test(t) && /ci-issue\.sh/.test(t) && /&& 'ok' \|\| 'fail'/.test(t)), `workflows: every scheduled job limits permissions, never overlaps itself, and opens and closes its failure issue ${wf.filter(([, t]) => !/&& 'ok' \|\| 'fail'/.test(t)).map((x) => x[0])}`);
}
// 8) repeated failures in the weekly data jobs
{
  const R = require('../tools/ci-report.js'), m = R.misses({ AAA: 2, BBB: 5 }, ['CCC', 'AAA']);
  ok(m.AAA === 3 && m.CCC === 1 && !('BBB' in m) && /for AAA$/.test(R.alarms('x', m).join()) && !R.alarms('x', { AAA: 2 }).length, 'weekly jobs: alarm after 3 runs in a row, forgotten after one good answer');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cron-alarm-')), f = path.join(dir, 'a');
  try { process.env.DATA_ALARM = f; R.report('x', { AAA: 1 }); const quiet = fs.readFileSync(f, 'utf8'); R.report('x', { AAA: 3 }, ['low']); ok(quiet === '' && /^low\nx: no answer/.test(fs.readFileSync(f, 'utf8')), 'weekly jobs: the alarm file is empty unless something needs a person'); } finally { delete process.env.DATA_ALARM; fs.rmSync(dir, { recursive: true, force: true }); }
  for (const w of ['update-dividends.yml', 'update-earnings-dates.yml']) ok(/DATA_ALARM: /.test(fs.readFileSync(path.join(ROOT, '.github/workflows', w), 'utf8')), w + ' reads the alarm file');
}
// 9) weekly statement refresh: who is asked, and which answers are refused
{
  const R = require('../tools/refresh-financials.js'), y = (end, rev, ni, fcf = 1e8) => ({ end, rev, ni, fcf, roe: 10 });
  const old = { cur: 'USD', at: '2026-12-29', ttm: { rev: 1.2e9, ni: 1e8, fcf: 1e8, roe: 10 }, fy: [y('2025-12-31', 1e9, 1e8), y('2024-12-31', 9e8, 9e7)] };
  const next = (f) => { const n = JSON.parse(JSON.stringify(old)); n.at = '2027-02-07'; n.fy.unshift(y('2026-12-31', 1.3e9, 1.2e8)); n.ttm.rev = 1.3e9; if (f) f(n); return n; };
  const who = (rows, d, past) => R.due(Object.keys(rows).concat('NEW'), rows, { d, past }, '2027-02-07').map((x) => x[0]).join();
  ok(who({ AAA: old, BBB: old, CCC: old, DDD: { ...old, at: '2027-02-05' }, EEE: old }, { AAA: '2027-02-03', BBB: '2027-02-06', CCC: '2027-02-20', DDD: '2027-02-03' }, { EEE: '2027-01-28' }) === 'NEW,EEE,AAA', 'statements: only companies that reported at least 2 days ago and have an older row, oldest first');
  const big = Object.fromEntries(Array.from({ length: 400 }, (_, i) => ['S' + i, old])); ok(R.due(Object.keys(big), big, { d: {}, past: Object.fromEntries(Object.keys(big).map((s) => [s, '2027-01-28'])) }, '2027-02-07').length === R.MAX, 'statements: limited number per run');
  ok(R.worse(old, next()) === null && R.worse(undefined, next()) === null, 'statements: a normal new year is accepted');
  const no = { currency: (n) => { n.cur = 'CNY'; }, unit: (n) => { n.fy.forEach((x) => { x.rev /= 1000; }); n.ttm.rev /= 1000; }, newest: (n) => { n.fy[0].rev *= 1000; n.ttm.rev *= 1000; }, fx: (n) => { n.fy.forEach((x) => { x.rev *= 1.3; }); }, sign: (n) => { n.fy[1].ni *= -1; }, negative: (n) => { n.fy[0].rev *= -1; }, lost: (n) => { n.fy[2].fcf = null; }, older: (n) => { n.fy.shift(); n.fy.shift(); }, fewer: (n) => { n.fy.length = 1; }, ttm: (n) => { n.ttm = null; }, empty: (n) => { n.fy = []; } };
  const passed = Object.keys(no).filter((k) => !R.worse(old, next(no[k]))); ok(!passed.length, `statements: wrong unit, currency, sign or missing numbers are refused ${passed}`);
  const t = '2027-02-07', again = { ...JSON.parse(JSON.stringify(old)), at: t };
  ok(R.judge(old, again, '2027-02-03', t).wait && R.judge(old, again, '2027-01-10', t).row.at === t && R.judge(old, next(), '2027-02-03', t).row.fy.length === 3, 'statements: same numbers are asked again next week, for up to 3 weeks');
  ok(R.merge({ A: old, B: { ...old, at: '2027-02-08' } }, { A: next(), B: next() }).n === 1, 'statements: a row refreshed by hand in the meantime stays');
  // 10) live check
  const L = require('../tools/check-live.js'), S = require('../tools/data-status.js').status(), dates = Object.values(S);
  ok(dates.length === 7 && dates.every((d) => /^\d{4}-\d\d-\d\d$/.test(d)), 'data status: a real date for each of the 7 data sets');
  ok(L.behind({ a: '2027-01-04' }, { a: '2027-01-05' }).length === 0 && L.behind({ a: '2027-01-04' }, { a: '2027-01-03' }).length === 1 && L.behind({ a: '2027-01-04' }, null).length === 1, 'live check: the same or a newer date passes');
  const go = (answers) => { let t0 = 0, k = 0; return L.wait({ a: '2027-01-04' }, { now: () => t0, sleep: async (ms) => { t0 += ms; }, log() {}, fetch: async () => { const a = answers[Math.min(k++, answers.length - 1)]; if (a === 0) throw new Error('down'); return { ok: a !== 404, status: a, json: async () => ({ a }) }; } }).then((bad) => [bad, t0 / 60e3]); };
  const all = (async () => {
    const [x, tx] = await go([404, 0, '2027-01-03', '2027-01-04']), [z, tz] = await go(['2027-01-03']);
    ok(x === null && tx === 1.5 && /expected 2027-01-04/.test(z) && tz === 20, 'live check: waits for the build, gives up after 20 minutes');
    const r = await R.run('ABCDEF'.split('').map((x) => [x, '2027-02-03']), Object.fromEntries('ABCDEF'.split('').map((x) => [x, old])), { today: t, isThai: () => false, fetchOne: async (s) => { if (s === 'C') throw new Error('HTTP 429'); if (s > 'D') throw new Error('must not be asked'); return s === 'B' ? next(no.unit) : next(); } });
    ok(Object.keys(r.good).join() === 'A,D' && r.bad.length === 1 && /429/.test(r.stop) && !r.fail.length, 'statements: HTTP 429 stops the run, good rows are kept, refused rows are listed');
    const w = await R.run(Array.from({ length: 30 }, (_, i) => ['S' + i, '2027-02-03']), Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['S' + i, old])), { today: t, isThai: () => false, fetchOne: async () => next(no.currency) }); ok(/look wrong/.test(w.abort), 'statements: many refused answers stop the whole run');
  })();
  const dir = path.join(ROOT, '.github/workflows'), jobs = fs.readdirSync(dir).filter((f) => /^update-/.test(f));
  ok(jobs.length === 6 && jobs.every((f) => { const t = fs.readFileSync(path.join(dir, f), 'utf8'), id = (t.match(/steps\.(\w+)\.outputs\.live/) || [])[1]; return t.includes('id: ' + id + '\n') && /uses: \.\/\.github\/workflows\/live-check\.yml/.test(t) && /(data-status\.js|ship-price-cron\.sh)/.test(t) && /^  live:[\s\S]*contents: read/m.test(t); }), 'workflows: every data job checks the live site after its push');
  all.catch((e) => ok(false, e.stack)).then(() => process.exit(bad ? 1 : 0));
}
