'use strict';

const fs = require('node:fs');
const { marketOf, dateAt, latestClosed, historicalQuote } = require('./price-sessions.js');
const { isDeepStrictEqual } = require('node:util');
const STATE = 'price-refresh-state.json';
const MARKETS = ['TH', 'US'];

function read(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

function save(file, value) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n');
  fs.renameSync(`${file}.tmp`, file);
}

function start(file, now, selection = 'all', includeState = true) {
  if (!Number.isFinite(now)) throw new Error('Invalid price job time');
  if (!['all', ...MARKETS].includes(selection)) throw new Error('Invalid price market');
  const markets = selection === 'all' ? MARKETS : [selection];
  const sessions = Object.fromEntries(markets.map((m) => [m, latestClosed(m, now)]));
  const state = includeState ? read(STATE, {}) : {};
  const rows = file ? read(file, {}) : {};
  const counts = Object.fromEntries(markets.map((m) => {
    const previous = state[m];
    const pending = previous?.date === sessions[m] ? new Set(previous.missing) : null;
    return [m, { expected: sessions[m], received: 0, updated: 0, frozen: 0, missing: [], excluded: 0, pending,
      already: previous?.date > sessions[m] || pending?.size === 0 }];
  }));
  return { file, markets, sessions, state, rows, counts, includeState };
}

async function acquire(job, { ticker, market, fetch, isIntraday }) {
  const date = job.sessions[market], key = `${ticker}:${date}`;
  if (job.rows[key]) return { quote: job.rows[key], cached: true };
  const monthly = await fetch('1mo');
  const time = monthly.marketTime;
  const usable = Number.isFinite(time) && monthly.price > 0 && marketOf(monthly.currency) === market;
  let quote = null;
  if (usable && dateAt(market, time) === date && !isIntraday(monthly)) {
    quote = monthly;
  } else if (usable) {
    // A run can begin during the next session. Ask for the finished daily bar explicitly.
    try { quote = historicalQuote(market, date, monthly, await fetch('1d')); }
    catch (e) { console.warn(`⚠ ${ticker} daily close ${date}: ${e.message}`); }
  }
  if (quote) job.rows[key] = quote;
  return { quote, cached: false, observed: monthly };
}

async function closingQuote(market, ticker, fetch, isIntraday, now = Date.now()) {
  const job = { sessions: { [market]: latestClosed(market, now) }, rows: {} };
  return (await acquire(job, { ticker, market, fetch, isIntraday })).quote;
}

function finish(job, write, summary) {
  if (job.file) save(job.file, job.rows);
  for (const [market, c] of Object.entries(job.counts)) {
    if (!c.already && (c.received || c.missing.length || c.pending)) {
      job.state[market] = nextState(job.state[market], c);
    }
  }
  if (write && job.includeState && !isDeepStrictEqual(read(STATE, {}), job.state)) save(STATE, job.state);
  const lines = ['| Market | Expected close | Quotes received | Updated | Held | Missing | Excluded |',
    '|---|---|---:|---:|---:|---:|---|'];
  for (const [market, c] of Object.entries(job.counts)) {
    lines.push(`| ${market} | ${c.expected} | ${c.received} | ${c.updated} | ${c.frozen} | ${c.missing.length} | ${c.already ? 'already checked' : c.excluded} |`);
    if (c.missing.length) console.warn(`⚠ ${market} ${c.expected}: missing ${c.missing.join(' ')}`);
  }
  console.log(lines.join('\n'));
  if (summary) fs.appendFileSync(summary, `\n### Closing price coverage\n${lines.join('\n')}\n`);
  if (process.env.PRICE_ALARM) fs.writeFileSync(process.env.PRICE_ALARM, [...outages(job.counts), ...stuck(job)].join(', '));
  if (process.env.PRICE_MISSING_MARKETS) {
    const missing = job.markets.filter((m) => job.counts[m].missing.length > 0);
    fs.writeFileSync(process.env.PRICE_MISSING_MARKETS, missing.join(' '));
  }
}

/** quote ที่ใช้ไม่ได้เพราะตัวข้อมูลเอง (ไม่ใช่แค่ยังไม่ปิดตลาด) → เหตุผลของ flag | null (บริสุทธิ์) */
function badQuote(observed, currency) {
  if (observed?.currency && marketOf(observed.currency) !== marketOf(currency)) return 'currency-mismatch';
  return Number.isFinite(observed?.price) && observed.price <= 0 ? 'bad-price' : null;
}

/** ตลาดที่ขาดราคาเกิน 5% ของหุ้นทั้งหมด = แหล่งล่ม ไม่ใช่หุ้นรายตัว (บริสุทธิ์) */
const outages = (counts) => Object.entries(counts).filter(([, c]) => c.missing.length > 0.05 * (c.received + c.missing.length + c.excluded)).map(([m, c]) => `${m} ${c.missing.length}`);

/** Next saved state of one market. `streak` counts sessions in a row without a closing price; a second pass on the same date does not add. */
function nextState(prev, c) {
  const missing = [...c.missing].sort(), same = prev?.date === c.expected, old = prev?.streak || {};
  const streak = Object.fromEntries(missing.map((s) => [s, same ? old[s] || 1 : (old[s] || (prev?.missing || []).includes(s) ? (old[s] || 1) + 1 : 1)]));
  return { date: c.expected, missing, ...(missing.length ? { streak } : {}) };
}
/** Symbols without a price for exactly 3 sessions, then again every 10: enough to be noticed without a daily alarm. */
const stuck = (job) => job.markets.filter((m) => !job.counts[m].already).flatMap((m) => Object.entries(job.state[m]?.streak || {}).filter(([, n]) => n === 3 || n % 10 === 0).map(([s, n]) => `${s} (${n} sessions without a price)`));

module.exports = { nextState, stuck, badQuote, outages, STATE, start, acquire, closingQuote, finish };
