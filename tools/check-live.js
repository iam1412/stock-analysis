#!/usr/bin/env node
'use strict';
/**
 * check-live.js — waits until the live site shows the data that a job has just pushed.
 *   EXPECTED='{"prices_th":"2027-01-04",…}' node tools/check-live.js      (from tools/data-status.js on the pushed commit)
 * Asks https://gaohoon.com/data/status.json every 30 seconds for up to 20 minutes. exit 0 = live · 1 = still old or unreachable.
 */
const URL_ = 'https://gaohoon.com/data/status.json', EVERY = 30e3, LIMIT = 20 * 60e3;

/** what the live site still misses (pure). A newer live date is fine: another job may have published after us. */
const behind = (want, live) => Object.keys(want).filter((k) => !(live && live[k] >= want[k])).map((k) => `${k}: live ${(live && live[k]) || 'none'}, expected ${want[k]}`);

async function wait(want, { fetch: f = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, log = console.log } = {}) {
  const end = now() + LIMIT;
  for (let last = '';;) {
    let msg;
    try {
      const r = await f(`${URL_}?t=${now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15e3) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const bad = behind(want, await r.json());
      if (!bad.length) { log('The live site shows the new data.'); return null; }
      msg = bad.join(' · ');
    } catch (e) { msg = `status file not readable (${e.message})`; }
    if (msg !== last) log(msg);
    last = msg;
    if (now() + EVERY > end) return msg;
    await sleep(EVERY);
  }
}
module.exports = { behind, wait };
if (require.main === module) {
  const want = JSON.parse(process.env.EXPECTED || '{}');
  if (!Object.keys(want).length) { console.error('EXPECTED is empty'); process.exit(1); }
  wait(want).then((bad) => { if (bad) { console.error(`::error::The live site did not get the new data within 20 minutes: ${bad}`); process.exit(1); } });
}
