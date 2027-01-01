#!/usr/bin/env node
'use strict';
/**
 * data-status.js — the newest date in every data file: { prices_th, prices_us, funds, dividends, earnings, loans, financials }.
 *   build.js writes it to /data/status.json. A data job prints it after a push, and tools/check-live.js compares the two.
 * Every value is the date of the data itself ('YYYY-MM-DD'), never the build time.
 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

function status(root = ROOT) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const out = {}, put = (k, d) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d || '') && !(out[k] >= d)) out[k] = d; };
  const dir = path.join(root, 'reports');
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    put(r.currency === 'THB' ? 'prices_th' : 'prices_us', r.market && r.market.priceDate);
  }
  for (const f of Object.values(read('funds-nav.json') || {})) for (const c of Object.values(f)) put('funds', c[0]);
  for (const r of Object.values(read('financials.json') || {})) put('financials', r.at);
  for (const [k, f] of [['dividends', 'dividends'], ['earnings', 'earnings-dates'], ['loans', 'loan-rates']]) put(k, (read(`tools/${f}.json`) || {}).checked);
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}
module.exports = { status };
if (require.main === module) console.log(JSON.stringify(status()));
