'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { latestClosed } = require('../../tools/price-sessions.js');
const { acquire } = require('../../tools/price-cron-data.js');
const { stockAnalysisClose } = require('../../tools/fetch-fundamentals.js');
const { official } = require('../../tools/queue/sec.js');

test('exchange calendars handle holidays, early close, DST, and market hours', () => {
  const close = (market, iso) => latestClosed(market, Date.parse(iso));
  assert.equal(close('TH', '2026-12-16T09:00Z'), '2026-12-15');
  assert.equal(close('TH', '2026-12-25T04:00Z'), '2026-12-24');
  assert.equal(close('TH', '2026-12-25T10:16Z'), '2026-12-25');
  assert.equal(close('US', '2026-12-24T18:14Z'), '2026-12-23');
  assert.equal(close('US', '2026-12-24T18:15Z'), '2026-12-24');
  assert.equal(close('US', '2026-12-26T01:00Z'), '2026-12-24');
  assert.equal(close('US', '2027-07-06T20:17Z'), '2027-07-06');
  assert.equal(close('US', '2027-07-05T21:30Z'), '2027-07-02');
});

test('use the previous daily close while the next session trades, and reuse it on replay', async () => {
  const ts = (date) => Date.parse(date) / 1000;
  const monthly = { currency: 'USD', price: 999, gmtoffset: -18000, marketTime: ts('2026-12-28T15:00Z'),
    bars: [{ ts: ts('2026-11-01T14:30Z'), close: 120 }, { ts: ts('2026-12-01T14:30Z'), close: 999 }] };
  const daily = { currency: 'USD', gmtoffset: -18000,
    bars: [{ ts: ts('2026-12-24T14:30Z'), close: 126 }, { ts: ts('2026-12-28T14:30Z'), close: 999 }] };
  const job = { sessions: { US: '2026-12-24' }, rows: {} };
  const calls = [];
  const fetch = async (interval) => { calls.push(interval); return interval === '1d' ? daily : monthly; };
  const opts = { ticker: 'TEST', market: 'US', isIntraday: () => true, fetch };
  const first = await acquire(job, opts);
  assert.deepEqual(first.quote.bars.map((bar) => bar.close), [120, 126]);
  assert.equal(first.quote.price, 126);
  assert.equal(first.quote.historical, true);
  const replay = await acquire(job, opts);
  assert.equal(replay.cached, true);
  assert.deepEqual(calls, ['1mo', '1d']);
  const missing = await acquire({ sessions: { US: '2026-12-25' }, rows: {} }, opts);
  assert.equal(missing.quote, null);
});

test('StockAnalysis uses only a close on the expected session', () => {
  const open = { td: '2026-12-28', p: 999, cl: 126, ms: 'open' };
  assert.equal(stockAnalysisClose(open, 'US', '2026-12-24'), 126);
  assert.equal(stockAnalysisClose(open, 'US', '2026-12-28'), null);
  assert.equal(stockAnalysisClose(open, 'US', '2026-12-23'), null);
  assert.equal(stockAnalysisClose({ ...open, ms: 'closed' }, 'US', '2026-12-28'), 999);
});

test('SEC refreshes metadata daily and fetches full facts only for new or revised filings', async (t) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gaohoon-sec-test-'));
  t.after(() => fs.rmSync(cacheDir, { recursive: true }));
  let amended = false;
  const hits = [];
  const getJson = async (url) => {
    if (url.includes('/companyfacts/')) { hits.push('facts'); return { facts: {} }; }
    hits.push('submissions');
    return { filings: { recent: { form: amended ? ['10-Q/A', '10-Q'] : ['10-Q'],
      filingDate: amended ? ['2026-11-07', '2026-11-01'] : ['2026-11-01'],
      reportDate: amended ? ['2026-09-30', '2026-09-30'] : ['2026-09-30'], items: ['', ''] } } };
  };
  const opts = { getJson, cacheDir, ciks: { TEST: '1' } };
  await official('TEST', '2026-11-02', '2026-11-03', opts);
  assert.deepEqual(hits, ['submissions']);
  await official('TEST', '2026-10-02', '2026-11-03', opts);
  await official('TEST', '2026-10-02', '2026-11-04', opts);
  assert.deepEqual(hits, ['submissions', 'facts', 'submissions']);
  amended = true;
  const result = await official('TEST', '2026-11-02', '2026-11-08', opts);
  assert.equal(result.statement.form, '10-Q/A');
  assert.equal(result.events[0].item, '10-Q/A');
  assert.deepEqual(hits.slice(-2), ['submissions', 'facts']);
});
