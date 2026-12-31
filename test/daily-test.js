#!/usr/bin/env node
'use strict';
// daily-test.js — หุ้นของฉัน (รหัส sync) + วันนี้มีอะไรเปลี่ยน · ไม่แตะเน็ตเวิร์ก
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const DP = require('../tools/daily-pages.js'), PP = require('../tools/price-prev.js'), ED = require('../tools/update-earnings-dates.js');
let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); }, eq = (a, b, m) => { n++; assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m); };
const mem = () => { const m = new Map(); return { m, get: async (k) => structuredClone(m.get(k)), put: async (k, v) => void m.set(k, structuredClone(v)), deleteAll: async () => m.clear(), setAlarm: async (t) => { m.alarm = t; }, deleteAlarm: async () => { m.alarm = null; } }; };

(async () => {
  const L = await import('../src/lists.js');
  // ── รหัส ──
  const c = L.newCode(); ok(/^[0-9A-HJKMNP-TV-Z]{16}$/.test(c) && c !== L.newCode(), 'รหัส 16 ตัว ไม่ซ้ำ');
  ok(L.cleanCode(` ${c.toLowerCase().replace(/(.{4})/g, '$1-')}`) === c && L.cleanCode('OIL0'.repeat(4)) === '0110'.repeat(4) && L.cleanCode('U'.repeat(16)) === null && L.cleanCode(c + '1') === null, 'รหัสที่คนพิมพ์');
  ok((await L.nameOf(c)).length === 64 && !(await L.nameOf(c)).includes(c), 'ชื่อ object ไม่มีรหัส');
  eq(L.cleanSyms(['PTT', 'PTT', 'BRK-B']), ['PTT', 'BRK-B'], 'ตัดตัวซ้ำ');
  ok(L.cleanSyms(['<b>']) === null && L.cleanSyms(['ptt']) === null && L.cleanSyms(Array(201).fill('A')) === null && L.cleanSyms('PTT') === null, 'รายการผิดรูปไม่รับทั้งก้อน');

  // ── ที่เก็บ: อายุ 12 เดือน อ่านต่ออายุไม่เกินสัปดาห์ละครั้ง รหัสที่ไม่มีไม่เขียนอะไร ──
  let t = 1e12; const st = mem(), S = new L.ListStore(st, () => t), day = 864e5;
  ok(await S.read() === null && await S.write(1, []) === null && st.m.size === 0, 'รหัสที่ไม่มี: ไม่เขียนที่เก็บ');
  eq(await S.create(['PTT']), { rev: 1, s: ['PTT'] }, 'สร้าง'); ok(await S.create(['X']) === null, 'สร้างทับไม่ได้');
  ok(Object.keys(st.m.get('list')).sort().join() === 'at,rev,s', 'เก็บแค่ s rev at');
  t += day; await S.read(); ok(st.m.get('list').at === 1e12, 'อ่านในสัปดาห์เดียวไม่เขียน');
  t += 8 * day; await S.read(); ok(st.m.get('list').at === t && st.m.alarm === t + L.KEEP_MS, 'อ่านหลังหนึ่งสัปดาห์ต่ออายุ');
  ok((await S.write(1, ['A'])).rev === 2 && (await S.write(1, ['B'])).conflict && st.m.get('list').s[0] === 'A', 'รุ่นไม่ตรงไม่ทับ');
  t += 100 * day; await S.alarm(); ok(st.m.size === 1, 'ยังไม่ครบกำหนดไม่ลบ'); t += 266 * day; await S.alarm(); ok(st.m.size === 0, 'ครบ 12 เดือนลบ');

  { const z = mem(); let wrote = 0; z.deleteAll = z.deleteAlarm = async () => { wrote++; }; await new L.ListStore(z).wipe(); ok(wrote === 0, 'ลบรหัสที่ไม่มี: ไม่เขียนที่เก็บ'); }
  ok(L.MAX_NEW_DAY * 365 * 20e3 < 5e9, 'เพดานรหัสใหม่ต่อปีไม่เกินพื้นที่แผนฟรี');

  // ── API ──
  const stores = new Map(), deps = { trusted: true, limit: async () => true, limitNew: async () => true, takeNew: async () => 'ok', json: (o, i) => new Response(JSON.stringify(o), i), open: async (k) => { if (!stores.has(k)) stores.set(k, new L.ListStore(mem())); return stores.get(k); } };
  const api = async (m, code, body, d = {}) => { const r = await L.handleList(new Request('https://x/api/list', { method: m, headers: code ? { 'x-list-token': code } : {}, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), { ...deps, ...d }); return { status: r.status, ...(await r.json()) }; };
  const a = await api('POST', null, { s: ['PTT'] }); ok(a.status === 201 && a.rev === 1 && L.cleanCode(a.code) === a.code, 'POST');
  eq(await api('GET', a.code), { status: 200, rev: 1, s: ['PTT'] }, 'GET');
  ok((await api('PUT', a.code, { base: 1, s: ['PTT', 'ANT'] })).rev === 2 && (await api('PUT', a.code, { base: 1, s: [] })).status === 409, 'PUT และ 409');
  ok((await api('GET', '0'.repeat(16))).status === 404 && (await api('GET', 'x')).status === 400 && (await api('GET')).status === 400, 'ไม่พบ / รหัสผิดรูป');
  ok((await api('PUT', a.code, { s: [] })).status === 400 && (await api('POST', null, '{')).status === 400 && (await api('POST', null, 'x'.repeat(5000))).status === 413 && (await api('PATCH', a.code, '{}')).status === 405, 'คำขอผิดรูป');
  ok((await api('GET', a.code, undefined, { trusted: false })).status === 403 && (await api('GET', a.code, undefined, { limit: async () => false })).status === 429 && (await api('POST', null, { s: [] }, { limitNew: async () => false })).status === 429, 'ด่านหน้า');
  const made = stores.size; ok((await api('POST', null, { s: [] }, { takeNew: async () => 'daily_limit' })).status === 429 && stores.size === made, 'เต็มโควตาวัน ไม่สร้างที่เก็บ');
  { let u = 1e12; const Q = new L.ListStore(mem(), () => u); eq([await Q.take('1.1.1.1', 2), await Q.take('1.1.1.1', 2), await Q.take('2.2.2.2', 2), await Q.take('3.3.3.3', 2)], ['ok', 'ip_daily', 'ok', 'daily_limit'], 'หนึ่ง IP ต่อวัน และเพดานรวม'); u += day; ok(await Q.take('1.1.1.1', 2) === 'ok', 'วันใหม่นับใหม่');
    const s = mem(), R = new L.ListStore(s, () => u); s.m.set('quota', { day: Math.floor(u / day), n: 5 }); // แถวรูปแบบเดิมที่ค้างอยู่บนเว็บจริงวันที่เปลี่ยน
    eq((await Promise.all([1, 2, 3].map(() => R.take('9.9.9.9')))).sort(), ['ip_daily', 'ip_daily', 'ok'], 'ยิงพร้อมกันจาก IP เดียวได้รหัสเดียว');
    const q = s.m.get('quota'); ok(q.n === 6 && q.ips.length === 1 && !JSON.stringify(q).includes('9.9.9.9') && s.m.alarm === (q.day + 1) * day, 'ไม่เก็บ IP ตรง ๆ และตั้งเวลาลบ');
    await R.alarm(); ok(s.m.has('quota'), 'ยังไม่จบวันไม่ลบ'); u = (q.day + 1) * day; await R.alarm(); ok(s.m.size === 0, 'จบวันลบร่องรอย IP');
    eq(['1.2.3.4', '::ffff:1.2.3.4', '2001:db8:0:1::5', '2001:0DB8:0:1:9:9:9:9', '2001:db8:0:2::5', '::1'].map(L.ipKey), ['1.2.3.4', '1.2.3.4', '2001:db8:0:1::/64', '2001:db8:0:1::/64', '2001:db8:0:2::/64', '0:0:0:0::/64'], 'IPv6 นับทั้ง /64'); }
  ok((await api('DELETE', a.code)).ok && (await api('GET', a.code)).status === 404, 'ลบแล้วหาย');
  { const s = mem(), G = new L.ListStore(s); await G.create(['A']); await G.wipe(); ok(s.m.size === 0 && s.m.alarm === null, 'ลบแล้วไม่เหลืออะไรในที่เก็บ'); }
  ok((await api('POST', a.code, { s: [] }, { takeNew: async () => 'ip_daily' })).status === 429, 'แนบรหัสเก่ามาไม่ข้ามด่าน IP');
  // ── /api/views: query string ต้องไม่ข้าม edge cache ──
  { const src = fs.readFileSync(path.join(__dirname, '../src/worker.js'), 'utf8')
      .replace(/^import \{ DurableObject \} from 'cloudflare:workers';/m, 'class DurableObject {}')
      .replace(/from '\.\/([\w-]+\.js)'/g, (m, f) => `from '${require('node:url').pathToFileURL(path.join(__dirname, '../src', f))}'`);
    const worker = (await import('data:text/javascript,' + encodeURIComponent(src))).default, store = new Map(), old = globalThis.caches; let reads = 0;
    globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => void store.set(r.url, res) } };
    const env = { COUNTERS: { idFromName: () => 0, get: () => ({ all: async () => { reads++; return {}; } }) } }, ctx = { waitUntil: () => {} };
    try { for (const q of ['', '?x=1', '?x=2']) ok((await worker.fetch(new Request('https://x/api/views' + q), env, ctx)).status === 200, '/api/views' + q); }
    finally { globalThis.caches = old; }
    eq([reads, store.size], [1, 1], '/api/views ใช้ cache key เดียว'); }
  const W = fs.readFileSync(path.join(__dirname, '../src/worker.js'), 'utf8'), T = fs.readFileSync(path.join(__dirname, '../wrangler.toml'), 'utf8');
  ok(/class Lists extends DurableObject/.test(W) && /class_name = "Lists"/.test(T) && /tag = "v2"\nnew_sqlite_classes = \["Lists"\]/.test(T) && !/deleted_classes/.test(T), 'ที่เก็บของผู้ใช้ยังผูกอยู่ (ลบ = ข้อมูลหายถาวร)');

  // ── ฝั่งเบราว์เซอร์: สองเครื่องแก้พร้อมกัน ──
  const device = () => { const ls = new Map(), x = { localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => void ls.set(k, v) }, JSON, Promise, String, Array };
    x.net = true; x.fetch = async (u, o) => { if (!x.net) throw new Error('offline'); return L.handleList(new Request('https://x' + u, { method: o.method, headers: o.headers, body: o.body }), deps); };
    vm.createContext(x); vm.runInContext(DP.LIB + ';this.GM=GM', x); return x; };
  const go = (f, ...v) => new Promise((r) => f(...v, r)), A = device(), B = device();
  eq(A.GM.merge(['P', 'Q'], ['P', 'X'], ['P', 'Q', 'Y']), ['P', 'Y', 'X'], 'รวมสามทาง: ลบ Q เพิ่ม X รับ Y');
  A.GM.set('PTT', true); A.GM.set('ANT', true); B.GM.set('NVDA', true);
  ok(await go(A.GM.sync) === 'off' && await go(A.GM.start) === 'ok', 'เริ่มใช้รหัส'); const code = A.GM.get().code;
  ok(await go(B.GM.join, code) === 'ok', 'เชื่อมเครื่องที่สอง'); eq(B.GM.get().s, ['PTT', 'ANT', 'NVDA'], 'เชื่อม = รวม ไม่ทับ');
  A.GM.set('ANT', false); A.GM.set('AOT', true); B.GM.set('AAPL', true);
  ok(await go(B.GM.sync) === 'ok' && await go(A.GM.sync) === 'ok' && await go(B.GM.sync) === 'ok', 'ซิงก์สวนกัน');
  eq(A.GM.get().s.slice().sort(), ['AAPL', 'AOT', 'NVDA', 'PTT'], 'ไม่มีการแก้ไขหาย'); eq(B.GM.get().s, JSON.parse(JSON.stringify(A.GM.get().s)), 'สองเครื่องตรงกัน');
  A.net = false; A.GM.set('KBANK', true); ok(await go(A.GM.sync) === 'net' && A.GM.has('KBANK'), 'ออฟไลน์ยังเก็บ'); A.net = true;
  ok(await go(A.GM.sync) === 'ok' && await go(B.GM.sync) === 'ok' && B.GM.has('KBANK'), 'กลับมาออนไลน์แล้วส่งต่อ');
  const many = device(); for (let i = 0; i < 198; i++) many.GM.set('S' + i, true); ok(await go(many.GM.join, code) === 'full' && !many.GM.get().code, 'รวมแล้วเกิน 200 ไม่เชื่อม');
  ok(await go(A.GM.wipe) === 'ok' && !A.GM.get().code && A.GM.has('PTT') && await go(B.GM.sync) === 'gone' && B.GM.has('PTT') && !B.GM.get().code, 'ลบบนเซิร์ฟเวอร์ รายการในเครื่องยังอยู่');
  ok(await go(B.GM.join, '12') === 'bad' && await go(B.GM.join, code) === 'none', 'รหัสผิด');

  { const x = device(), y = device(), f = deps.takeNew; x.GM.set('PTT', true); await go(x.GM.start); const k = x.GM.get().code; deps.takeNew = async () => 'ip_daily';
    x.GM.leave(); x.GM.set('ANT', true); ok(!x.GM.get().code && await go(x.GM.start) === 'back' && x.GM.get().code === k && !x.GM.get().old, 'เลิกเชื่อมแล้วกดสร้าง: รหัสเดิม');
    eq((await api('GET', k)).s, ['PTT', 'ANT'], 'รายการเดิมรวมกับที่เพิ่มใหม่');
    await go(x.GM.wipe); ok(!x.GM.get().code && !x.GM.get().old && x.GM.has('PTT') && await go(x.GM.start) === 'ip', 'ลบแล้วเบราว์เซอร์ไม่จำรหัส และติดด่าน IP');
    ok(await go(y.GM.start) === 'ip' && !y.GM.get().code, 'คนอื่น IP เดียวกันไม่ได้รหัสของคนแรก');
    deps.takeNew = f; await go(x.GM.start); deps.takeNew = async () => 'ip_daily'; x.GM.leave(); x.GM.forget(); ok(!x.GM.get().old && await go(x.GM.start) === 'ip', 'ลืมรหัสแล้วไม่กลับไปรหัสเดิม'); deps.takeNew = f; }

  { const x = device(); x.localStorage.setItem = () => { throw new Error('blocked'); }; const n0 = stores.size; ok(await go(x.GM.start) === 'blocked' && stores.size === n0, 'เบราว์เซอร์ห้ามเก็บ: ไม่สร้างรหัสกำพร้า'); }
  { const x = device(), f = deps.takeNew; deps.takeNew = async () => 'daily_limit'; ok(await go(x.GM.start) === 'daily', 'ครบโควตาวันมีข้อความของตัวเอง'); deps.takeNew = async () => 'ip_daily'; ok(await go(x.GM.start) === 'ip' && !x.GM.get().code, 'IP ที่สร้างแล้วมีข้อความของตัวเอง'); deps.takeNew = f; }

  // ── ราคาวันก่อนหน้า ──
  eq(PP.next({ B: ['2026-12-28', 5] }, { A: ['2026-12-29', 10], B: ['2026-12-29', 6] }, { A: ['2026-12-30', 11], B: ['2026-12-29', 6], C: ['2026-12-30', 1] }), { A: ['2026-12-29', 10], B: ['2026-12-28', 5] }, 'จดเฉพาะตัวที่วันขยับ');
  ok(Math.abs(PP.change(['2026-12-29', 10], '2026-12-30', 11) - 10) < 1e-9 && PP.change(['2026-12-30', 10], '2026-12-30', 11) === null && PP.change(['2026-12-01', 10], '2026-12-30', 11) === null && PP.change(['2026-12-29', 10], '2026-12-30', 5) === null && PP.change(undefined, '2026-12-30', 5) === null, 'เทียบไม่ได้ = null');

  // ── วันประกาศงบ ──
  eq(ED.pack({ symbols: { B: { next: '2027-01-20' }, A: { next: '2026-12-01' }, C: { next: '2027-09-01' }, D: { next: null } } }, '2026-12-31'), { checked: '2026-12-31', d: { B: '2027-01-20' }, tv: [] }, 'เก็บเฉพาะวันข้างหน้า');
  { const u = (d) => Date.parse(d + 'T00:00:00Z') / 1000, end = u('2026-12-31'), tv = ED.readTv({ data: [['OK', u('2027-02-25'), end], ['LATE', u('2027-04-06'), end], ['EARLY', u('2026-12-01'), end], ['NONE', null, end], ['NIGHT', u('2027-02-25') + 18 * 3600, end]].map((d) => ({ d })) });
    eq(tv, { OK: '2027-02-25', NIGHT: '2027-02-26' }, 'TradingView: ตัดวันที่เป็นไปไม่ได้ ใช้วันเวลาไทย');
    const sy = [['OK', 'OK.BK'], ['NIGHT', 'NIGHT.BK'], ['US', 'OK']], old = { d: { OK: '2027-02-01', NIGHT: '2027-02-02' }, tv: ['OK'] };
    eq([ED.thaiDates(sy, tv, old), ED.thaiDates(sy, null, old)], [tv, { OK: '2027-02-01' }], 'เติมเฉพาะหุ้นไทย · ถามไม่ได้ใช้วันเดิม');
    eq(ED.pack({ symbols: { OK: { next: null }, NIGHT: { next: '2027-02-20' } } }, '2026-12-31', tv), { checked: '2026-12-31', d: { NIGHT: '2027-02-20', OK: '2027-02-25' }, tv: ['OK'] }, 'Yahoo มาก่อนเสมอ'); }
  const cal = (o) => ({ stats: { us: { dated: 95, total: 100 }, th: { dated: 1, total: 20 }, failed: 0, total: 120, ...o } });
  ok(ED.problem(cal({})) === null && ED.problem(cal({ failed: 13 })) && ED.problem(cal({ us: { dated: 50, total: 100 } })), 'ข้อมูลไม่พอไม่เขียน');

  // ── หน้าวันนี้ ──
  const R = (symbol, price, fairValue, priceDate = '2026-12-30', x = {}) => ({ symbol, name: symbol + ' Co', updated: '2026-12-3' + (x.u || 0), priceDate, quote: { price, fairValue, currency: 'USD' }, metrics: { market: 'US', mos: (1 - price / fairValue) * 100, pe: 10 }, ...x });
  const prev = { DN: ['2026-12-29', 11], UP: ['2026-12-29', 9], DEAL: ['2026-12-29', 11], OLD: ['2026-12-28', 11], LAG: ['2026-12-24', 11], FLAT: ['2026-12-29', 20] };
  const ctx = { prev, today: '2026-12-31', checked: '2026-12-31', earn: { DN: '2027-01-14', UP: '2027-01-15', FLAT: '2026-12-31', DEAL: '2026-12-30' } };
  const reps = [R('DN', 9.5, 10), R('UP', 10.5, 10), R('DEAL', 9, 10, undefined, { deal: { x: 1 } }), R('OLD', 9.5, 10, '2026-12-29'), R('LAG', 9.5, 10), R('FLAT', 21, 10, undefined, { u: 1 })];
  const xs = DP.rows(reps, ctx), g = DP.digest(xs, ctx.today), ids = (a) => a.map((x) => x.s);
  eq([ids(g.below), ids(g.above), ids(g.up), ids(g.down)], [['DN'], ['UP'], ['UP', 'FLAT'], ['DEAL', 'DN']], 'ข้ามมูลค่า: ไม่นับดีล ราคาค้าง และราคาก่อนหน้าคนละวันกับตลาด');
  eq([...g.days].map(([d, y]) => [d, ids(y)]), [['2026-12-31', ['FLAT']], ['2027-01-14', ['DN']]], 'งบใน 14 วัน');
  { const c = { ...ctx, est: ['DN'] }, b = DP.todayPage(reps, c).body, m = DP.myData(DP.rows(reps, c), g.last).s; ok(/>DN \(คาดการณ์\)</.test(b) && />FLAT</.test(b) && m.find((x) => x[0] === 'DN')[10] === 1 && m.find((x) => x[0] === 'FLAT').length === 10, 'วันคาดการณ์มีคำกำกับทั้งสองหน้า'); }
  const p = DP.todayPage(reps, ctx), none = DP.todayPage(reps, { ...ctx, prev: {}, earn: {} });
  ok(/id="below"/.test(p.body) && !/id="below"|id="earn"/.test(none.body) && /ยังไม่มีราคาปิดก่อนหน้า/.test(none.body), 'ไม่มีข้อมูล = ไม่แสดงส่วนนั้น');
  ok(!/NaN|undefined|Infinity/.test(p.body.replace(/<script>[\s\S]*<\/script>/, '')), 'ไม่มีค่าหลุด');
  const d = DP.myData(xs, g.last); ok(d.s.length === 6 && d.s.every((x) => x.length === 10) && d.s.find((x) => x[0] === 'DEAL')[5] === null, 'ข้อมูลหน้าหุ้นของฉัน');
  for (const [k, h] of [['today', p.body], ['my', DP.myPage().body], ['report', DP.saveScript('PTT')]]) for (const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) { n++; new vm.Script(m[1], { filename: k }); }
  ok(DP.LIB.length < 6000, `ตัวเก็บรายการที่ฝังทุกหน้ารายงานต้องเล็ก (${DP.LIB.length})`);
  // ── นโยบายความเป็นส่วนตัวต้องตรงกับโค้ด ──
  const PV = require('../tools/privacy-page.js'), pv = PV.page({ email: 'a@b.c', brand: 'X' }).body, src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const all = ['build.js', '_template/my.js', '_template/tools/ui.js', 'tools/daily-pages.js', 'tools/tool-pages.js', 'tools/site-pages.js', ...fs.readdirSync(path.join(__dirname, '../_template')).filter((f) => /\.(js|html)$/.test(f)).map((f) => '_template/' + f)].map(src).join('\n');
  ok(!/document\.cookie|googletagmanager|google-analytics|cloudflareinsights|sendBeacon|adsbygoogle|fbq\(/.test(all), 'หน้านโยบายบอกว่าไม่มีคุกกี้ ตัววัดผล และโฆษณา: เพิ่มแล้วต้องแก้ tools/privacy-page.js');
  const used = [...all.matchAll(/(?:local|session)Storage\.setItem\(\s*([^,]+),/g)].map((m) => m[1].trim()), names = { K: 'my:v1', lk: 'vote:', vk: 'vc:', "'idxview'": 'idxview' };
  ok(used.length >= 4 && used.every((k) => PV.KEYS[names[k]]) && Object.values(PV.KEYS).every(([t]) => pv.includes(t)), `ที่เก็บในเบราว์เซอร์ที่ยังไม่อยู่ในนโยบาย: ${used.filter((k) => !PV.KEYS[names[k]])}`);
  ok(L.KEEP_MS === 365 * day && /12 เดือน/.test(pv), 'อายุรายการตรงกับนโยบาย'); ok(/หนึ่ง IP สร้างได้วันละหนึ่งรหัส/.test(pv), 'การเก็บร่องรอย IP อยู่ในนโยบาย'); ok(/ไม่เกิน 30 วันตามนโยบายของ Cloudflare/.test(pv), 'ประวัติ 30 วันของ Cloudflare อยู่ในนโยบาย');
  console.log(`✅ daily-test ผ่าน ${n} ข้อ`);
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
