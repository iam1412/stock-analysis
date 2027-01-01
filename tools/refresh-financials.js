#!/usr/bin/env node
'use strict';
/**
 * refresh-financials.js — weekly refresh of financials.json for companies that have just reported.
 *   node tools/refresh-financials.js --out changes.json    fetch and check, then write the good rows to a separate file
 *   node tools/refresh-financials.js --apply changes.json  put those rows into financials.json (again after main moved, without a second fetch)
 * Who: tools/earnings-dates.json says the report day passed at least WAIT days ago and the row is from before it. Oldest first, at most MAX per run.
 * ★ A new row replaces the old one only when worse() finds nothing wrong. A refused row keeps the old data and goes on the list for a person (FIN_ISSUE).
 * The source sometimes needs days: same numbers as before = ask again next week, until GIVE_UP days after the report.
 * exit 0 = done · 1 = too many bad answers, nothing written. HTTP 403/429 stops the run at once; the rows already checked are still used.
 */
const fs = require('fs'), path = require('path');
const FF = require('./fetch-financials.js'), CR = require('./ci-report.js');
const ROOT = path.join(__dirname, '..');
const MAX = 250, WAIT = 2, GIVE_UP = 21, YEARS = 5;
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

/** symbols to ask → [[SYM, report date | null]] (pure) · dates = earnings-dates.json */
function due(symbols, rows, dates, today) {
  const out = [];
  for (const s of symbols) {
    const next = (dates.d || {})[s], rep = next && next < today ? next : (dates.past || {})[s];
    if (!rows[s]) out.push([s, null]);
    else if (rep && days(rep, today) >= WAIT && rows[s].at <= rep) out.push([s, rep]);
  }
  return out.sort((a, b) => ((a[1] || '') < (b[1] || '') ? -1 : (a[1] || '') > (b[1] || '') ? 1 : a[0] < b[0] ? -1 : 1)).slice(0, MAX);
}

/** why the new row must not replace the old one | null (pure) */
function worse(old, next) {
  if (!next || !next.fy || !next.fy.length) return 'no annual rows';
  if (!next.cur) return 'no currency';
  const keys = ['rev', 'ni', 'fcf'], a = next.fy[0];
  if (next.fy.some((y, i) => i && !(y.end < next.fy[i - 1].end))) return 'years out of order';
  if (next.fy.some((y) => y.rev < 0) && !(old && old.fy.some((y) => y.rev < 0))) return 'negative revenue';
  // a wrong unit in the newest year only: compare with the year before, in the same answer
  const jump = (x, y) => x && y && x.rev > 0 && y.rev > 1e7 && (x.rev / y.rev > 20 || x.rev / y.rev < 0.05);
  if (jump(a, next.fy[1]) || jump(next.ttm, a)) return 'revenue jumps more than 20 times';
  if (!old) return null;
  if (old.cur && next.cur !== old.cur) return `currency ${old.cur} -> ${next.cur}`;
  if (a.end < old.fy[0].end) return `newest year ${old.fy[0].end} -> ${a.end}`;
  if (next.fy.length < Math.min(old.fy.length, YEARS)) return `years ${old.fy.length} -> ${next.fy.length}`;
  if (old.ttm && !next.ttm) return 'latest 12 months missing';
  const pairs = old.fy.map((o) => [o, next.fy.find((y) => y.end === o.end)]).filter((p) => p[1]);
  if (!pairs.length) return 'no year in common';
  for (const [o, y] of [...pairs, ...(old.ttm ? [[{ ...old.ttm, end: 'ttm' }, { ...next.ttm }]] : [])]) for (const k of keys) if (o[k] != null && y[k] == null) return `${k} ${o.end} missing`;
  const ratio = [];
  for (const [o, y] of pairs) {
    if (o.rev > 0 && y.rev != null) { const q = y.rev / o.rev; if (!(q >= 0.5 && q <= 2)) return `revenue ${o.end} changed from ${o.rev} to ${y.rev}`; ratio.push(q); }
    if (o.ni && y.ni && o.ni * y.ni < 0 && Math.abs(o.ni) > 0.02 * (o.rev || 0) && Math.abs(y.ni) > 0.02 * (y.rev || 0)) return `net income ${o.end} changed sign`;
    if (o.ni && y.ni && o.ni * y.ni > 0 && (y.ni / o.ni > 20 || y.ni / o.ni < 0.05)) return `net income ${o.end} changed from ${o.ni} to ${y.ni}`;
  }
  if (ratio.length > 1 && ratio.every((q) => q > 1.1 || q < 0.9)) return 'every past year changed: another unit or currency';
  return null;
}
const same = (a, b) => JSON.stringify([a.cur, a.ttm, a.fy]) === JSON.stringify([b.cur, b.ttm, b.fy]);

/** one answer → { row } to save · { wait } same numbers as before · { bad: reason } (pure) */
function judge(old, next, report, today) {
  const bad = worse(old, next); if (bad) return { bad };
  if (old && same(old, next)) return report && days(report, today) < GIVE_UP ? { wait: true } : { row: { ...old, at: today } };
  return { row: next };
}
/** rows checked elsewhere → the current table. A row that somebody refreshed in the meantime stays (pure). */
function merge(cur, rows) {
  const out = { ...cur }; let n = 0;
  for (const s of Object.keys(rows)) if (!(cur[s] && (cur[s].at > rows[s].at || worse(cur[s], rows[s])))) { out[s] = rows[s]; n++; }
  return { out, n };
}

async function run(list, rows, { today, fetchOne, isThai }) {
  const good = {}, bad = [], fail = []; let i = 0, done = 0, wait = 0, stop = null;
  const worker = async () => {
    while (i < list.length && !stop) {
      const [s, rep] = list[i++];
      try {
        const j = judge(rows[s], await fetchOne(s, isThai(s), today), rep, today); done++;
        if (j.bad) bad.push([s, j.bad]); else if (j.wait) wait++; else good[s] = j.row;
      } catch (e) { if (FF.refused(e)) { stop = `${s}: ${e.message}`; break; } fail.push([s, e.message]); }
      if (fail.length > 20 && fail.length > done) { stop = 'most requests fail'; break; }
    }
  };
  await Promise.all([worker(), worker()]);
  const total = done + fail.length;
  const abort = bad.length > Math.max(10, done * 0.2) ? `${bad.length} of ${done} answers look wrong; the source may have changed` : fail.length > Math.max(20, total * 0.3) ? `${fail.length} of ${total} requests failed` : null;
  return { good, bad, fail, wait, stop, abort };
}

async function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; }, apply = arg('--apply'), out = arg('--out');
  const rows = FF.load();
  if (apply) { const m = merge(rows, JSON.parse(fs.readFileSync(apply, 'utf8'))); if (m.n) FF.save(m.out); console.log(`financials: ${m.n} rows written`); return 0; }
  if (!out) throw new Error('use --out <file> or --apply <file>');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }), dir = path.join(ROOT, 'reports');
  const symbols = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  const list = due(symbols, rows, require('./update-earnings-dates.js').load(), today);
  const r = await run(list, rows, { today, fetchOne: FF.fetchOne, isThai: (s) => JSON.parse(fs.readFileSync(path.join(dir, s + '.json'), 'utf8')).currency === 'THB' });
  console.log(`financials: asked ${list.length} · new ${Object.keys(r.good).length} · not out yet ${r.wait} · refused ${r.bad.length} · failed ${r.fail.length}`);
  for (const [s, why] of [...r.bad, ...r.fail]) console.log(`  ✗ ${s}: ${why}`);
  if (process.env.FIN_ISSUE) fs.writeFileSync(process.env.FIN_ISSUE, r.bad.length ? ['The weekly refresh kept the old statement data of these stocks because the new answer looked wrong. Compare with the company filing. If the new numbers are right, run `node tools/fetch-financials.js SYM`.', '', ...r.bad.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([s, why]) => `- **${s}**: ${why}`)].join('\n') + '\n' : '');
  CR.report('financials', Object.fromEntries(r.fail.map(([s]) => [s, 1])), r.stop ? [`financials: stopped early (${r.stop})`] : []);
  if (r.abort) { console.error(`✗ ${r.abort}; nothing written`); return 1; }
  fs.writeFileSync(out, JSON.stringify(r.good));
  return 0;
}
module.exports = { due, worse, judge, merge, run, MAX };
if (require.main === module) main(process.argv.slice(2)).then((c) => process.exit(c)).catch((e) => { console.error('✗', e.message); process.exit(1); });
