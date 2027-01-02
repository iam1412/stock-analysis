'use strict';
// guard-test.js — กันปั่นยอดวิว ไลก์ โหวตราคา คำขอหุ้น (src/guard.js + เส้นทางใน src/worker.js) · เรียกจาก test/daily-test.js · ไม่แตะเน็ตเวิร์ก
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), { pathToFileURL } = require('node:url'), { DatabaseSync } = require('node:sqlite');
const sql = () => { const db = new DatabaseSync(':memory:'); let wrote = 0; return { exec: (q, ...p) => { const r = db.prepare(q).all(...p); if (/^\s*(INSERT|UPDATE|DELETE)/i.test(q)) wrote++; return { toArray: () => r.map((x) => ({ ...x })) }; }, get wrote() { return wrote; }, rows: (t) => db.prepare('SELECT * FROM ' + t).all().map((x) => ({ ...x })) }; };
const ID = (c) => String(c).padStart(32, '0');
const load = (n) => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '../src/worker.js'), 'utf8').replace(/^import \{ DurableObject \} from 'cloudflare:workers';/m, 'class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }').replace(/from '\.\/([\w-]+\.js)'/g, (m, f) => `from '${pathToFileURL(path.join(__dirname, '../src', f))}'`) + '\n//' + n));
// Worker จริงทั้งไฟล์ กับที่เก็บ ไฟล์ และ Yahoo ปลอม
async function routes({ ok, eq }) {
  const W = await load('routes'), objs = new Map(), cache = new Map(), lim = new Map(), oldC = globalThis.caches, oldF = globalThis.fetch, yahoo = [];
  const mem = () => { const m = new Map(); return { m, get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)), delete: async (k) => m.delete(k), deleteAll: async () => m.clear(), setAlarm: async () => {}, deleteAlarm: async () => {} }; };
  const limiter = (max) => ({ limit: async ({ key }) => { const n = (lim.get(key) || 0) + 1; lim.set(key, n); return { success: n <= max }; } }), files = { '/symbols.json': '{"PTT":"TH","AAPL":"US"}' }, always = { limit: async () => ({ success: true }) };
  const env = { VAPID_KEY: '', ASSETS: { fetch: async (u) => { const f = files[new URL(u.url || u).pathname]; return f == null ? new Response('', { status: 404 }) : new Response(f); } }, COUNTERS: { idFromName: () => 0, get: () => ({ all: async () => ({}), getOne: async (s) => ({ symbol: s, count: 0, likes: 0, dislikes: 0 }) }) }, LISTS: { idFromName: (n) => n, get: (n) => { if (!objs.has(n)) objs.set(n, new W.Lists({ storage: mem() }, env)); return objs.get(n); } }, LIST_LIMITER: limiter(40), LIST_NEW_LIMITER: always, OHLC_LIMITER: limiter(20), HIST_LIMITER: limiter(20) };
  const call = async (m, u, h = {}, body) => { const url = u[0] === '/' ? 'https://gaohoon.com' + u : u, r = await W.default.fetch(new Request(url, { method: m, headers: h, body }), env, { waitUntil: () => {} }), t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* หน้าเว็บ */ } return { ...j, st: r.status, cc: r.headers.get('cache-control') }; };
  globalThis.caches = { default: { match: async (r) => cache.get(r.url)?.clone(), put: async (r, x) => void cache.set(r.url, x) } }; globalThis.fetch = async (u) => { yahoo.push(String(u)); return new Response('{}', { status: 502 }); };
  try {
    const own = { Origin: 'https://gaohoon.com', 'User-Agent': 'Mozilla/5.0' };
    // IPv6 หนึ่งบ้านนับเป็นหนึ่ง
    let n = 0; for (let i = 0; i < 90; i++) { n += (await call('GET', '/api/views/PTT', { 'CF-Connecting-IP': '2001:db8:1:2::' + i.toString(16) })).st === 200; } ok(n === 60, `IPv6 ช่วงเดียวกันใช้เพดานร่วมกัน (${n})`);
    lim.clear(); n = 0; for (let i = 0; i < 60; i++) n += (await call('GET', '/api/list', { ...own, 'x-list-token': '0'.repeat(16), 'CF-Connecting-IP': '2001:db8:1:3::' + i.toString(16) })).st === 404; ok(n === 40 && lim.size === 1, `รายการของฉันก็เช่นกัน (${n})`); lim.clear();
    // เบราว์เซอร์จริงที่ไม่ส่ง Origin/Sec-Fetch หรือชื่อเครื่องมีคำว่า bot ต้องซิงก์ได้ · เว็บอื่นยังสั่งแทนไม่ได้
    const made = await call('POST', '/api/list', { ...own, 'User-Agent': 'Mozilla/5.0 (Linux; Android 13; CUBOT X70)' }, '{"s":["PTT"]}'); ok(made.st === 201, 'มือถือ CUBOT สร้างรหัสได้');
    eq((await call('GET', '/api/list', { 'x-list-token': made.code, 'User-Agent': 'Mozilla/5.0 (iPhone) Version/15.0 Safari' })).s, ['PTT'], 'Safari รุ่นเก่าอ่านรายการได้'); ok((await call('GET', '/api/pass', { 'x-pass-token': 'a'.repeat(64) })).st === 404, 'เข้าด้วย Passkey ผ่านด่าน');
    eq([(await call('GET', '/api/push', { 'x-gh': '1' })).st, (await call('GET', '/api/push')).st], [503, 403], 'แจ้งเตือนใช้ header ของหน้าเว็บ'); const x = { Origin: 'https://evil.com', 'Sec-Fetch-Site': 'cross-site' };
    eq([(await call('POST', '/api/list', x, '{"s":[]}')).st, (await call('PUT', '/api/push', x, '{}')).st, (await call('OPTIONS', '/api/list', x)).st], [403, 403, 405], 'เว็บอื่นส่งแบบไม่มี header พิเศษไม่ได้ และไม่ตอบ preflight');
    ok(/'x-gh': '1'/.test(require('../tools/daily-pages.js').PLUS), 'หน้าเว็บส่ง header นี้');
    // เครื่องคำนวณที่รวมแล้ว: 301 ไปที่ใหม่พร้อมชื่อเดิมและค่าเดิม
    { const go = async (u) => { const r = await W.default.fetch(new Request('https://gaohoon.com' + u), env, { waitUntil: () => {} }); return [r.status, r.headers.get('location')]; };
      eq(await go('/tools/fee'), [301, 'https://gaohoon.com/tools/fundcompare?from=fee'], 'ค่าธรรมเนียม → เทียบกองทุน'); eq(await go('/tools/trade?q=100&mn=50'), [301, 'https://gaohoon.com/tools/position?from=trade&q=100&mn=50'], 'ค่าในลิงก์เก่าต้องไปด้วย'); eq(await go('/tools/inflation/'), [301, 'https://gaohoon.com/tools/goal?from=inflation'], 'เงินเฟ้อ → เป้าหมาย');
      eq([(await go('/tools/nope'))[0], (await go('/tools/constructor'))[0]], [404, 404], 'ชื่ออื่นยังไม่พบ'); }
    // ที่อยู่เดิมไม่มี API (ที่นั่นแคชไม่ทำงาน) · พรีวิวและเครื่องพัฒนายังใช้ได้
    eq([(await call('GET', 'https://stock-ai.dotent.workers.dev/api/views')).st, (await call('GET', 'https://abc123-stock-ai.dotent.workers.dev/api/views')).st, (await call('GET', 'http://127.0.0.1:8787/api/views')).st], [404, 200, 200], 'API บนที่อยู่เดิมปิด');
    ok(/s-maxage=600/.test((await call('GET', '/api/views')).cc), 'ยอดรวมทุกหุ้นแคชที่ edge 10 นาที');
    { let reads = 0; const get = env.COUNTERS.get, m = globalThis.caches.default.match; env.COUNTERS.get = () => ({ all: async () => { reads++; return {}; } }); globalThis.caches.default.match = async () => undefined; for (let i = 0; i < 30; i++) await call('GET', '/api/views', { 'CF-Connecting-IP': '7.7.7.7' }); ok(reads === 0, 'ไม่มี edge cache ก็ไม่อ่านทั้งตารางซ้ำ'); env.COUNTERS.get = get; globalThis.caches.default.match = m; }
    // กราฟ: ตลาดมาจากรายชื่อของเรา ไม่เชื่อ cur ของผู้ขอ · Yahoo ล่มจำไว้หนึ่งนาที
    for (const q of ['THB', 'THB', 'USD']) ok((await call('GET', '/api/ohlc/AAPL?cur=' + q, { 'CF-Connecting-IP': '5.5.5.5' })).st === 503, 'กราฟล่ม ' + q); for (let i = 0; i < 3; i++) await call('GET', '/api/hist/PTT', { 'CF-Connecting-IP': '5.5.5.5' }); await call('GET', '/api/ohlc/PTT', { 'CF-Connecting-IP': '5.5.5.5' });
    eq(yahoo.map((u) => /chart\/([^?]+)/.exec(u)[1]), ['AAPL', 'PTT.BK', 'PTT.BK'], 'ถามชื่อถูกตลาดและไม่ถามซ้ำตอนล่ม'); ok([...cache.keys()].filter((k) => /ohlc|hist/.test(k)).every((k) => /s-maxage=60\b/.test(cache.get(k).headers.get('cache-control'))), 'จำความล้มเหลวแค่ 60 วินาที');
    // คำขอใหญ่เกิน: ปฏิเสธจาก content-length โดยไม่อ่านเนื้อหา
    for (const [m, u, lim2] of [['POST', '/api/list', 4096], ['PUT', '/api/list', 100096], ['PUT', '/api/pass', 400], ['PUT', '/api/push', 6000], ['POST', '/api/ask', 200]]) {
      let read = 0; const r = new Request('https://gaohoon.com' + u, { method: m, headers: { ...own, 'CF-Connecting-IP': '6.6.6.' + lim2 % 200, 'x-list-token': '0'.repeat(16), 'x-pass-token': 'a'.repeat(64), 'content-length': String(5e6) }, body: 'x' }); r.text = async () => { read++; return 'x'.repeat(5e6); };
      env.VAPID_KEY = JSON.stringify({ x: 'AA', y: 'AA' }); eq([(await W.default.fetch(r, env, { waitUntil: () => {} })).status, read], [413, 0], m + ' ' + u); env.VAPID_KEY = ''; }
    // เฝ้าราคาเก่า
    const HC = await import('../src/health.js'), at = (s) => Date.parse(s + ':00Z'), DP = require('../tools/daily-pages.js');
    eq([['2027-01-02T07:30'], ['2027-01-04T07:30'], ['2027-01-05T07:00'], ['2027-01-05T07:30'], ['2026-07-04T07:30'], ['2026-11-28T07:30']].map(([d]) => Object.values(HC.expected(at(d))).join()), ['2026-12-30,2026-12-31', '2026-12-30,2026-12-31', '2026-12-30,2026-12-31', '2027-01-04,2027-01-04', '2026-07-03,2026-07-02', '2026-11-27,2026-11-27'], 'วันที่ที่ควรเห็น: เสาร์อาทิตย์ วันหยุด และก่อนถึงกำหนดไม่เตือน');
    const file = (d) => { files['/data/my.json'] = JSON.stringify(DP.myData([{ s: 'PTT', n: 'PTT', mk: 'TH', px: 1 }], d)); }, logs = [], oldE = console.error, run = async (t) => { logs.length = 0; console.error = (x) => logs.push(x); try { await W.default.scheduled({ scheduledTime: at(t) }, env, {}); } finally { console.error = oldE; } return logs.map((x) => JSON.parse(x)); };
    file({ TH: '2026-12-30', US: '2026-12-31' }); eq(await run('2027-01-04T07:30'), [], 'ราคาตรงกำหนด = เงียบ'); eq(await run('2027-01-05T07:30'), [{ event: 'price-data-late', ok: false, data: { TH: '2026-12-30', US: '2026-12-31' }, expected: { TH: '2027-01-04', US: '2027-01-04' }, late: ['TH', 'US'] }], 'งานราคาไม่มา = เขียน log'); file({ TH: '2027-01-04', US: '2026-12-31' }); eq((await run('2027-01-05T07:30'))[0].late, ['US'], 'บอกตลาดที่ช้า');
    ok(/calendar/.test((await run('2031-01-07T07:30'))[0].error), 'ไม่มีปฏิทินของปีนั้น = บอก ไม่เงียบ'); const hc = await call('GET', '/api/health'); ok(hc.st === 200 && hc.data.TH === '2027-01-04' && typeof hc.ok === 'boolean' && Object.keys(hc).every((k) => ['st', 'cc', 'ok', 'data', 'expected', 'late'].includes(k)), 'หน้าสถานะมีแค่วันที่'); ok((await call('POST', '/api/health')).st === 405, 'อ่านอย่างเดียว');
    delete files['/data/my.json']; ok((await run('2027-01-05T07:30'))[0].error === 'my.json 404', 'ไฟล์หาย = บอก'); ok(/crons = \["30 7 \* \* \*"\]/.test(fs.readFileSync(path.join(__dirname, '../wrangler.toml'), 'utf8')) && /cron: '17 21 \* \* \*'/.test(fs.readFileSync(path.join(__dirname, '../.github/workflows/update-prices.yml'), 'utf8')), 'เวลาเฝ้าตรงกับเวลางานราคา');
  } finally { globalThis.caches = oldC; globalThis.fetch = oldF; }
}
module.exports = { sql, ID, run: async ({ ok, eq }) => {
  const G = await import('../src/guard.js'), V = await import('../src/voice.js'), DAY = 864e5; let t = Date.UTC(2027, 0, 15, 3); const now = () => t;
  // ── วิว ──
  { const s = sql(), wakes = [], g = new G.GuardStore(s, now, (x) => wakes.push(x)), hit = async (sym, ip) => g.view(sym, ip);
    const r = []; for (let i = 0; i < G.VIEW_SYM + 2; i++) r.push(await hit('PTT', '1.1.1.1')); eq(r, [...Array(G.VIEW_SYM).fill(true), false, false], 'วิวซ้ำจากที่เดียวหยุดนับ');
    const w = s.wrote; await hit('PTT', '1.1.1.1'); ok(s.wrote === w, 'ครบแล้วไม่เขียนที่เก็บ'); ok(await hit('NVDA', '1.1.1.1') && await hit('PTT', '2.2.2.2'), 'หุ้นอื่นและคนอื่นยังนับ');
    eq(wakes, [(Math.floor(t / DAY) + 1) * DAY], 'ตั้งเวลาลบครั้งเดียวต่อวัน'); ok(!JSON.stringify([s.rows('guard_ip'), s.rows('guard_day')]).includes('1.1.1.1'), 'ไม่เก็บ IP ตรง ๆ');
    const old = s.rows('guard_ip').map((x) => x.k); g.purge(); ok(s.rows('guard_ip').length === 2, 'ยังไม่จบวันไม่ลบ'); t += DAY; g.purge(); ok(!s.rows('guard_ip').length && !s.rows('guard_day').length, 'จบวันลบหมด');
    ok(await hit('PTT', '1.1.1.1') && !old.includes(s.rows('guard_ip')[0].k), 'วันใหม่นับใหม่และโยงกับเมื่อวานไม่ได้');
    t += DAY; ok(await hit('PTT', '3.3.3.3') && s.rows('guard_ip').length === 1, 'ปลุกช้า: คำขอแรกของวันลบของเก่าเอง');
    let n = 0; for (let i = 0; i < G.VIEW_IP + 5; i++) n += await hit('S' + i, '5.5.5.5'); ok(n === G.VIEW_IP, 'เพดานรวมต่อ IP');
    eq((await Promise.all(Array.from({ length: 20 }, () => hit('AOT', '6.6.6.6')))).filter(Boolean).length, G.VIEW_SYM, 'ยิงพร้อมกันไม่ทะลุเพดาน');
    g.seen.n = G.VIEW_DAY; ok(!(await hit('PTT', '7.7.7.7')), 'เพดานรวมทั้งเว็บ'); }
  // ── ใบโหวต ──
  { const s = sql(), g = new G.GuardStore(s, now), c = (id, to, ip = '1.1.1.1', sym = 'PTT') => g.cast('l', sym, ID(id), ip, to);
    eq(await c(1, 'none'), { same: 1 }, 'ไม่เคยโหวต ยกเลิกไม่ได้'); eq(await c(1, 'like'), { prev: 'none', m: 0 }, 'โหวต'); eq(await c(1, 'like'), { same: 1 }, 'โหวตซ้ำไม่เพิ่ม'); eq(await c(1, 'dislike'), { prev: 'like', m: 0 }, 'เปลี่ยนใจ');
    ok(!JSON.stringify(s.rows('ballots')).includes(ID(1)) && !/1\.1\.1\.1/.test(JSON.stringify(s.rows('ballots'))), 'ไม่เก็บเลขสุ่มและ IP กับใบโหวต'); await c(1, 'like', '1.1.1.1', 'AOT'); ok(new Set(s.rows('ballots').map((x) => x.k)).size === 2, 'เลขสุ่มเดียวกันคนละหุ้นโยงกันไม่ได้');
    eq(await c(2, 'none', '9.9.9.9'), { same: 1 }, 'ลบโหวตของคนอื่นไม่ได้'); for (let i = 2; i <= G.BALLOT_SYM; i++) ok((await c(i, 'like')).prev === 'none', 'หลายคนใช้ IP เดียวกันได้');
    eq(await c(99, 'like'), { limit: 1 }, 'สร้างเลขใหม่เรื่อย ๆ จากที่เดียวไม่ได้'); ok((await c(99, 'like', '2.2.2.2')).prev === 'none', 'ที่อื่นยังโหวตได้'); eq(await c(1, 'none'), { prev: 'dislike', m: 0 }, 'ครบโควตาแล้วยังยกเลิกของตัวเองได้');
    let n = 0; for (let i = 0; i < 60; i++) n += !(await c(1, 'like', '8.8.8.8', 'S' + i)).limit; ok(n === G.BALLOT_IP, 'เพดานรวมโหวตต่อ IP'); }
  // ── โหวตราคาและคำขอหุ้นด้วยใบ ──
  { const g = new G.GuardStore(sql(), now), S = new V.VoiceStore(g.sql, g), P = async (id, to, ip = '1') => { const r = await S.castPrice('PTT', to, ID(id), ip, t); return r.limit ? 'limit' : [r.c, r.f, r.e]; };
    eq([await P(1, 'c'), await P(1, 'c'), await P(2, 'none'), await P(2, 'e'), await P(1, 'f'), await P(1, 'none')], [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 1], [0, 1, 1], [0, 0, 1]], 'โหวตราคา: แก้ได้เฉพาะของตัวเอง');
    t += 100 * DAY; eq(await P(2, 'e'), [0, 0, 1], 'พ้นช่วงแล้วโหวตค่าเดิมนับใหม่'); t += 100 * DAY; S.tidy(t); ok(!g.sql.rows('ballots').length, 'ใบที่พ้นช่วงถูกลบ');
    const A = (id, on, name = null, ip = '1') => S.castAsk('ABC', 'US', name, on, ID(id), ip, t); ok(await A(1, true) === null && !g.sql.rows('ballots').length, 'ตัวใหม่ต้องตรวจชื่อก่อน และยังไม่เสียใบ');
    eq([await A(1, true, 'Abc'), await A(1, true), await A(2, false), await A(2, true), await A(2, false), await A(1, false)].map((r) => r.n), [1, 1, 1, 2, 1, 0], 'คำขอ: ขอซ้ำไม่เพิ่ม ยกเลิกของคนอื่นไม่ได้'); ok(!S.top().length && !g.sql.rows('ballots').length, 'ยกเลิกหมด ไม่เหลืออะไร');
    S.ask('OLD', 'TH', 'Old', true, t); eq([(await S.castAsk('OLD', 'TH', null, false, ID(5), '1', t)).n, S.top().length], [1, 1], 'คำขอก่อนมีระบบใบ ลบด้วยการยิงยกเลิกไม่ได้'); }
  // ── ผ่าน Worker จริง ──
  { const src = fs.readFileSync(path.join(__dirname, '../src/worker.js'), 'utf8').replace(/^import \{ DurableObject \} from 'cloudflare:workers';/m, 'class DurableObject { constructor(c, e) { this.ctx = c; this.env = e; } }').replace(/from '\.\/([\w-]+\.js)'/g, (m, f) => `from '${pathToFileURL(path.join(__dirname, '../src', f))}'`) + '\n//guard';
    const W = await import('data:text/javascript,' + encodeURIComponent(src)), s = sql(), obj = new W.Counters({ storage: { sql: s, setAlarm: async () => {} }, waitUntil: () => {} }, {}); let d1 = 0;
    const env = { ASSETS: { fetch: async () => new Response('{"PTT":"TH"}') }, COUNTERS: { idFromName: () => 0, get: () => obj }, VOTE_LIMITER: { limit: async () => ({ success: true }) }, VIEW_LIMITER: { limit: async () => ({ success: true }) }, DB: { prepare: () => ({ bind: () => ({ run: async () => { d1++; } }) }) } };
    const call = async (m, u, { ip = '1.1.1.1', id, ua = 'Mozilla/5.0', from = 'https://x' } = {}) => { const r = await W.default.fetch(new Request('https://x' + u, { method: m, headers: { 'CF-Connecting-IP': ip, 'User-Agent': ua, ...(from ? { Origin: from } : {}), ...(id ? { 'x-vote-id': ID(id) } : {}) } }), env, { waitUntil: () => {} }); return { st: r.status, ...(await r.json()) }; };
    let r; for (let i = 0; i < 9; i++) r = await call('POST', '/api/views/PTT'); ok(r.st === 200 && r.count === G.VIEW_SYM && d1 === G.VIEW_SYM, 'วิวผ่าน API หยุดที่เพดานแต่ยังตอบยอด'); ok((await call('POST', '/api/views/PTT', { ip: '2.2.2.2', from: '' })).count === G.VIEW_SYM, 'ยิงตรงไม่นับ');
    ok((await call('POST', '/api/vote/PTT?to=like', { id: 1 })).likes === 1 && (await call('POST', '/api/vote/PTT?to=like', { id: 1 })).likes === 1, 'ไลก์ซ้ำไม่เพิ่ม');
    r = await call('POST', '/api/vote/PTT?from=like&to=dislike', { id: 2, ip: '3.3.3.3' }); eq([r.likes, r.dislikes], [1, 1], 'อ้างว่าเคยไลก์เพื่อลบยอดคนอื่นไม่ได้');
    eq([(await call('POST', '/api/vote/PTT?to=like')).st, (await call('POST', '/api/vote/PTT?to=x', { id: 1 })).st], [400, 400], 'ไม่มีเลขสุ่มหรือค่าผิด'); r = await call('POST', '/api/vote/PTT?to=none', { id: 1 }); eq([r.likes, r.dislikes], [0, 1], 'ยกเลิกของตัวเอง');
    for (const i of [11, 12, 13, 14]) r = await call('POST', '/api/vote/PTT?to=like', { id: i, ip: '4.4.4.4' }); ok(r.st === 429 && (await call('GET', '/api/views/PTT')).likes === G.BALLOT_SYM, 'ปั่นไลก์จาก IP เดียวไม่ได้'); obj.alarm(); }
  await routes({ ok, eq });
  // ── เบราว์เซอร์ ──
  { const mk = (ls) => { const x = { localStorage: ls, crypto: globalThis.crypto, Uint8Array }; vm.createContext(x); vm.runInContext(require('../tools/vote-id.js').JS, x); return x; }, m = new Map(), ls = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }, a = mk(ls).vid();
    ok(/^[0-9a-f]{32}$/.test(a) && mk(ls).vid() === a, 'เลขสุ่มอยู่ต่อเมื่อเปิดหน้าใหม่'); const no = mk({ getItem: () => { throw 1; }, setItem: () => { throw 1; } }), b = no.vid(); ok(b === no.vid() && b !== a, 'เก็บไม่ได้ก็ยังใช้ได้ในหน้าเดียว');
    const pv = require('../tools/privacy-page.js').page({ email: 'a', brand: 'b' }).body; ok(/ตัวกันการปั่นยอด/.test(pv) && /เลขสุ่มสำหรับโหวต/.test(pv) && /ใบโหวต/.test(pv) && /ใบถูกใจและไม่ถูกใจเก็บไว้จนกว่าคุณจะยกเลิก/.test(pv), 'อยู่ในนโยบาย'); }
} };
