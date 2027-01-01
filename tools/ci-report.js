'use strict';
/**
 * ci-report.js — what a data job tells its workflow when it published something but not everything.
 *   DATA_ALARM (a file path): one line per problem. The workflow publishes first and then fails on a non-empty file, so the issue from tools/ci-issue.sh opens.
 *   GITHUB_STEP_SUMMARY: the symbols that failed this run.
 */
const fs = require('fs');
const LIMIT = 3;   // runs in a row

/** runs in a row without an answer: { SYM: n } (pure). A symbol that answered, or has no report any more, leaves the table. */
const misses = (old, failed) => Object.fromEntries([...new Set(failed)].sort().map((s) => [s, ((old || {})[s] || 0) + 1]));
const stuck = (miss) => Object.keys(miss).filter((s) => miss[s] >= LIMIT);
/** the problems to report (pure) */
function alarms(name, miss, extra = []) {
  const xs = stuck(miss);
  return [...extra, ...(xs.length ? [`${name}: no answer ${LIMIT} runs in a row for ${xs.slice(0, 40).join(', ')}${xs.length > 40 ? ` and ${xs.length - 40} more` : ''}`] : [])];
}
function report(name, miss, extra) {
  const xs = alarms(name, miss, extra), bad = Object.keys(miss);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${name}\n\nFailed symbols: ${bad.length ? `${bad.length}: ${bad.map((s) => (miss[s] > 1 ? `${s} (${miss[s]} runs)` : s)).join(', ')}` : 'none'}\n${xs.map((x) => `\n- ${x}`).join('')}\n`);
  for (const x of xs) console.log(`::warning::${x}`);
  if (process.env.DATA_ALARM) fs.writeFileSync(process.env.DATA_ALARM, xs.map((x) => x + '\n').join(''));
  return xs;
}
module.exports = { misses, stuck, alarms, report, LIMIT };
