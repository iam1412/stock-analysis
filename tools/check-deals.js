#!/usr/bin/env node
'use strict';
/**
 * check-deals.js — prints the deals in deals.json that somebody must look at again (empty output = nothing to do).
 *   node tools/check-deals.js            used by .github/workflows/deals-check.yml, which keeps one open issue
 * A deal is listed when its offer period has ended (until), its review day has come (review), or nobody checked it for MAX_AGE days.
 * No network. Ages are not printed, so the text changes only when the list changes.
 */
const { loadDeals, thaiToday } = require('./deal-notice.js');
const MAX_AGE = 30;

/** { SYM: deal } + today → [{ sym, why }] (pure). A date that was already looked at on or after that day is not listed again. */
function due(deals, today) {
  const out = [], old = new Date(Date.parse(today) - MAX_AGE * 864e5).toISOString().slice(0, 10);
  for (const [sym, d] of Object.entries(deals)) {
    if (d.until && d.until < today) out.push({ sym, why: `the offer period ended on ${d.until}; find the result, then update or remove the entry` });
    else if (d.review && d.review <= today && d.checked < d.review) out.push({ sym, why: `review day ${d.review} has come` });
    else if (d.checked < old) out.push({ sym, why: `last checked on ${d.checked}, more than ${MAX_AGE} days ago` });
  }
  return out;
}
const text = (xs) => (xs.length ? ['These entries in `deals.json` need a check against an official source:', '', ...xs.map((x) => `- **${x.sym}**: ${x.why}`), '', 'Set `checked` to the day of the check. Remove the entry when the deal closed or failed. This issue closes by itself when nothing is due.'].join('\n') + '\n' : '');

module.exports = { due, text, MAX_AGE };
if (require.main === module) process.stdout.write(text(due(loadDeals(), thaiToday())));
