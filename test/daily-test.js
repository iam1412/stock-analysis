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
  ok(L.MAX_NEW_DAY * 365 * (20e3 + L.MAX_X + 1e3) < 5e9, 'เพดานรหัสใหม่ต่อปีไม่เกินพื้นที่แผนฟรี');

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
    eq([await Q.take('1.1.1.1', 99), ...(await Promise.all([1, 2, 3, 4, 5, 6].map(() => Q.take('1.1.1.1', 99, true)))), await Q.take('2.2.2.2', 99), await Q.take('4.4.4.4', 7, true)], ['ip_daily', 'ok', 'ok', 'ok', 'ok', 'ok', 'ip_daily', 'ok', 'daily_limit'], 'สร้างด้วย Passkey นับแยกจากรหัส sync แต่อยู่ในเพดานรวม');
    const s = mem(), R = new L.ListStore(s, () => u); s.m.set('quota', { day: Math.floor(u / day), n: 5 }); // แถวรูปแบบเดิมที่ค้างอยู่บนเว็บจริงวันที่เปลี่ยน
    eq((await Promise.all([1, 2, 3].map(() => R.take('9.9.9.9')))).sort(), ['ip_daily', 'ip_daily', 'ok'], 'ยิงพร้อมกันจาก IP เดียวได้รหัสเดียว');
    const q = s.m.get('quota'); ok(q.n === 6 && q.ips.length === 1 && !JSON.stringify(q).includes('9.9.9.9') && s.m.alarm === (q.day + 1) * day, 'ไม่เก็บ IP ตรง ๆ และตั้งเวลาลบ');
    await R.alarm(); ok(s.m.has('quota'), 'ยังไม่จบวันไม่ลบ'); u = (q.day + 1) * day; await R.alarm(); ok(s.m.size === 0, 'จบวันลบร่องรอย IP');
    eq(['1.2.3.4', '::ffff:1.2.3.4', '2001:db8:0:1::5', '2001:0DB8:0:1:9:9:9:9', '2001:db8:0:2::5', '::1'].map(L.ipKey), ['1.2.3.4', '1.2.3.4', '2001:db8:0:1::/64', '2001:db8:0:1::/64', '2001:db8:0:2::/64', '0:0:0:0::/64'], 'IPv6 นับทั้ง /64'); }
  ok((await api('DELETE', a.code)).ok && (await api('GET', a.code)).status === 404, 'ลบแล้วหาย');
  { const s = mem(), G = new L.ListStore(s); await G.create(['A']); await G.wipe(); ok(s.m.size === 0 && s.m.alarm === null, 'ลบแล้วไม่เหลืออะไรในที่เก็บ'); }
  ok((await api('POST', a.code, { s: [] }, { takeNew: async () => 'ip_daily' })).status === 429, 'แนบรหัสเก่ามาไม่ข้ามด่าน IP');
  { const seen = [], tk = { takeNew: async (p) => { seen.push(p); return 'ok'; } }; await api('POST', null, { s: [], p: 1 }, tk); await api('POST', null, { s: [] }, tk); await api('POST', null, { s: [], p: 'x' }, tk); eq(seen, [true, false, false], 'บอกเซิร์ฟเวอร์ว่าสร้างด้วย Passkey'); }
  ok(/Passkey ได้วันละไม่เกิน 5 ครั้ง/.test(require('../tools/privacy-page.js').page({ email: 'a', brand: 'b' }).body) && L.MAX_NEW_PASS === 5, 'โควตา Passkey ตรงกับนโยบาย');
  // ── Passkey: เก็บแค่ก้อนที่ล็อกแล้ว ผูกกับรายการที่มีจริง ถอดหรือลบรายการแล้วใช้ไม่ได้ ──
  { let u = 1e12; const objs = new Map(), at = (k) => { if (!objs.has(k)) { const s = mem(), o = new L.ListStore(s, () => u); o.raw = s; objs.set(k, o); } return objs.get(k); }, D = { ...deps, at, open: async (k) => at(await L.nameOf(k)) };
    const ps = async (m, h, body, d = {}) => { const r = await L.handlePass(new Request('https://x/api/pass', { method: m, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), { ...D, ...d }); return { status: r.status, ...(await r.json()) }; };
    const li = (m, k, b) => api(m, k, b, D), k = (await li('POST', null, { s: ['PTT'] })).code, T = (c) => c.repeat(64), w = 'A'.repeat(59) + '=', own = { 'x-list-token': k };
    ok((await ps('PUT', { ...own, 'x-pass-token': T('a') }, { w, k: 'iphone' })).ok && (await ps('GET', { 'x-pass-token': T('a') })).w === w, 'ผูกแล้วเปิดได้');
    const p = (await ps('GET', own)).p; ok(p.length === 1 && p[0].k === 'iphone' && /^\d{4}-\d\d-\d\d$/.test(p[0].d) && p[0].id === await L.passName(T('a')) && p[0].id !== T('a'), 'รายชื่อ Passkey ไม่มีค่าที่ใช้เปิด');
    ok(!JSON.stringify([...objs].map(([n, o]) => [n, [...o.raw.m]])).match(new RegExp(k + '|' + T('a'))), 'ที่เก็บไม่มีรหัสและค่าจาก Passkey ตรง ๆ');
    ok((await ps('PUT', { 'x-list-token': '0'.repeat(16), 'x-pass-token': T('b') }, { w, k: 'mac' })).status === 404 && (await ps('GET', { 'x-pass-token': T('b') })).status === 404 && at(await L.passName(T('b'))).raw.m.size === 0, 'รหัสที่ไม่มีผูกไม่ได้และไม่เขียนอะไร');
    for (const [h, b] of [[own, { w, k: 'mac' }], [{ ...own, 'x-pass-token': 'zz' }, { w, k: 'mac' }], [{ ...own, 'x-pass-token': T('c') }, { w: '<b>', k: 'mac' }], [{ ...own, 'x-pass-token': T('c') }, { w, k: 'x' }], [{ ...own, 'x-pass-token': T('c') }, '{'], [{ ...own, 'x-pass-token': T('c') }, 'null']]) ok((await ps('PUT', h, b)).status === 400, 'คำขอ Passkey ผิดรูป');
    ok((await ps('PUT', { ...own, 'x-pass-token': T('c') }, 'x'.repeat(500))).status === 413 && (await ps('POST', own, '{}')).status === 405 && (await ps('GET', own, undefined, { trusted: false })).status === 403 && (await ps('GET', own, undefined, { limit: async () => false })).status === 429 && (await ps('GET', {})).status === 400, 'ด่านหน้าของ Passkey');
    for (let i = 1; i < L.MAX_PASS; i++) ok((await ps('PUT', { ...own, 'x-pass-token': T('a').slice(1) + i }, { w, k: 'mac' })).ok, 'เพิ่มได้ถึงเพดาน');
    ok((await ps('PUT', { ...own, 'x-pass-token': T('d') }, { w, k: 'mac' })).status === 409, 'เกินเพดาน');
    ok((await li('PUT', k, { base: 1, s: ['PTT', 'ANT'] })).rev === 2 && (await ps('GET', own)).p.length === L.MAX_PASS, 'แก้รายการแล้ว Passkey ยังอยู่');
    ok((await ps('DELETE', own, { id: p[0].id })).ok && (await ps('GET', { 'x-pass-token': T('a') })).status === 404 && (await ps('GET', own)).p.length === L.MAX_PASS - 1 && (await ps('DELETE', own, { id: p[0].id })).status === 404, 'ถอดแล้วใช้ไม่ได้');
    const other = (await li('POST', null, { s: [] })).code, t1 = T('a').slice(1) + 1; ok((await ps('DELETE', { 'x-list-token': other }, { id: await L.passName(t1) })).status === 404 && (await ps('GET', { 'x-pass-token': t1 })).w === w, 'ถอดของรายการอื่นไม่ได้');
    const o1 = at(await L.passName(t1)), alive = (l) => at(l).alive(); u += L.PASS_MS; await o1.alarm(alive); ok(o1.raw.m.size === 1 && o1.raw.m.alarm === u + L.PASS_MS, 'รายการยังอยู่ ก้อนอยู่ต่อ');
    await li('DELETE', k); ok([...objs.values()].reduce((a, o) => a + o.raw.m.size, 0) === 1, 'ลบรายการแล้วก้อนของ Passkey หายหมด');
    ok((await ps('PUT', { 'x-list-token': other, 'x-pass-token': T('e') }, { w, k: 'other' })).ok, 'ผูกรายการที่สอง'); const o2 = at(await L.passName(T('e'))); await at(await L.nameOf(other)).raw.deleteAll(); await o2.alarm(alive); ok(o2.raw.m.size === 0, 'รายการหมดอายุ ก้อนถูกลบตาม'); }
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
  const device = (plus) => { const ls = new Map(), x = { localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => void ls.set(k, v) }, JSON, Promise, String, Array, crypto: globalThis.crypto, TextEncoder, TextDecoder, Uint8Array, btoa, atob }; x.window = x;
    x.net = true; x.fetch = async (u, o) => { if (!x.net) throw new Error('offline'); return L.handleList(new Request('https://x' + u, { method: o.method, headers: o.headers, body: o.body }), deps); };
    vm.createContext(x); vm.runInContext(DP.LIB + ';this.GM=GM;' + (plus ? DP.PLUS + ';this.P=GMPlus(GM)' : ''), x); return x; };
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
  // เซิร์ฟเวอร์บันทึกแล้วแต่คำตอบหายกลางทาง: ที่ลบหรือเก็บกลับหลังจากนั้นต้องเป็นไปตามที่ผู้ใช้ทำ
  { const D1 = device(), real = D1.fetch, lose = async () => { D1.fetch = async (u, o) => { await real(u, o); throw new Error('lost'); }; const s = await go(D1.GM.sync); D1.fetch = real; return s; }; D1.GM.set('PTT', true); D1.GM.set('AOT', true); await go(D1.GM.start);
    D1.GM.set('NVDA', true); ok(await lose() === 'net', 'คำตอบหาย'); D1.GM.set('NVDA', false); await go(D1.GM.sync); eq(D1.GM.get().s, ['PTT', 'AOT'], 'หุ้นที่ลบแล้วไม่กลับมา');
    D1.GM.set('NVDA', true); await lose(); D1.GM.set('NVDA', false); D1.net = false; await go(D1.GM.sync); D1.net = true; D1.GM.set('CPN', true); await go(D1.GM.sync); eq(D1.GM.get().s, ['PTT', 'AOT', 'CPN'], 'ซิงก์ไม่ได้อีกรอบก็ยังจำว่าลบ');
    D1.GM.set('AOT', false); await lose(); D1.GM.set('AOT', true); await go(D1.GM.sync); eq(D1.GM.get().s.slice().sort(), ['AOT', 'CPN', 'PTT'], 'หุ้นที่เก็บกลับไม่หาย');
    D1.net = false; D1.GM.set('KBANK', true); await go(D1.GM.sync); D1.net = true; await go(D1.GM.sync); const D2 = device(); await go(D2.GM.join, D1.GM.get().code); eq(D2.GM.get().s.slice().sort(), ['AOT', 'CPN', 'KBANK', 'PTT'], 'ส่งไม่ถึงเลยก็ส่งใหม่ครบ'); ok(!('t' in D1.GM.get()), 'ซิงก์เสร็จไม่เหลือรายการค้าง'); await go(D1.GM.wipe); }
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

  // ── ส่วนเสริม: ราคาที่รอ โน้ต ชุด ──
  { const x = device(1), y = device(1), old = device(), f = deps.takeNew; deps.takeNew = async () => 'ok'; x.GM.set('PTT', true); x.P.set('PTT', { lo: 30, n: 'รอ <b>ปันผล</b>', np: 38.7, nd: '2026-12-30', l: ['รอซื้อ'] });
    await go(x.GM.start); ok(await go(x.GM.sync) === 'ok' && !x.GM.x.dirty(), 'ส่งส่วนเสริมขึ้น'); const k = x.GM.get().code, raw = await api('GET', k);
    ok(raw.x && !atob(raw.x).includes('PTT') && !JSON.stringify(raw).includes(Buffer.from('รอ').toString('base64').slice(0, 4) + 'ปันผล') && !/"(n|lo|l)"/.test(atob(raw.x)), 'เซิร์ฟเวอร์เห็นแค่ก้อนที่เข้ารหัส');
    ok(await go(y.GM.join, k) === 'ok' && y.P.get('PTT').lo === 30 && y.P.get('PTT').n === 'รอ <b>ปันผล</b>' && y.P.lists().length === 3, 'เครื่องที่สองได้โน้ต');
    // หน้ารายงานที่ไม่ได้โหลดส่วนเสริมเพิ่มหุ้น ต้องไม่ทำโน้ตหาย
    await go(old.GM.join, k); old.GM.set('ANT', true); ok(await go(old.GM.sync) === 'ok' && (await api('GET', k)).x === (await api('GET', k)).x && (await api('GET', k)).x, 'หน้าที่ไม่รู้จักส่วนเสริมไม่ลบของเดิม');
    // สองเครื่องแก้คนละตัวพร้อมกัน + ตัวเดียวกัน
    x.P.set('ANT', { hi: 200 }); y.P.set('PTT', { lo: 28 }); y.GM.set('NVDA', true); ok(await go(x.GM.sync) === 'ok' && await go(y.GM.sync) === 'ok' && await go(x.GM.sync) === 'ok', 'ซิงก์สวนกัน (ส่วนเสริม)');
    eq([x.P.get('PTT').lo, y.P.get('ANT').hi, x.GM.has('NVDA')], [28, 200, true], 'ไม่มีการแก้ไขหาย และอันที่แก้ล่าสุดชนะ'); eq(x.P.load().i, JSON.parse(JSON.stringify(y.P.load().i)), 'ส่วนเสริมตรงกันทั้งสองเครื่อง');
    x.P.set('PTT', null); await go(x.GM.sync); await go(y.GM.sync); ok(!y.P.get('PTT') && y.P.get('ANT') && y.GM.has('PTT'), 'ล้างแล้วหายทุกเครื่อง หุ้นยังอยู่');
    // บทเรียนที่อ่านจบ
    x.P.put([['l', 'statements', { d: '2027-01-01' }], ['l', '<b>', { d: '2027-01-01' }]]); await go(x.GM.sync); await go(y.GM.sync); eq([Object.keys(y.P.load().l), y.P.load().l.statements.d], [['statements'], '2027-01-01'], 'บทเรียนตามไปอีกเครื่อง'); y.P.put([['l', 'statements', null]]); await go(y.GM.sync); await go(x.GM.sync); ok(x.P.load().l.statements.del === 1 && !JSON.parse(x.P.backup()).l.statements, 'เอาออกแล้วหายทุกเครื่อง');
    // ก้อนบนเซิร์ฟเวอร์เปิดไม่ได้ = ไม่เขียนทับ และรายชื่อยังซิงก์ได้
    { const r = await api('GET', k); await api('PUT', k, { base: r.rev, s: r.s, x: 'AAAA' }); x.P.set('ANT', { hi: 250 }); x.GM.set('AOT', true); ok(await go(x.GM.sync) === 'ok' && (await api('GET', k)).x === 'AAAA' && (await api('GET', k)).s.includes('AOT'), 'ก้อนที่เปิดไม่ได้ไม่ถูกทับ'); }
    ok((await api('PUT', k, { base: 1, s: [], x: '<b>' })).status === 400 && (await api('PUT', k, { base: 1, s: [], x: 5 })).status === 400 && (await api('PUT', k, { base: 1, s: [], x: 'A'.repeat(L.MAX_X + 1) })).status === 400 && (await api('PUT', k, { base: 1, s: [], x: 'A'.repeat(L.MAX_X + 5000) })).status === 413, 'ก้อนผิดรูปหรือใหญ่เกิน');
    x.GM.leave(); x.GM.forget(); ok(x.P.get('ANT').hi === 250, 'เลิกใช้รหัสแล้วโน้ตในเครื่องยังอยู่'); deps.takeNew = f; }
  { const x = device(1), z = device(1); let r = ''; for (let i = 0; i < 200 && r !== 'xfull'; i++) r = x.P.set('S' + i, { n: 'ก'.repeat(300) }); ok(r === 'xfull', 'เต็มแล้วบอก'); await go(x.GM.start); ok(await go(x.GM.sync) === 'ok', 'เก็บเต็มยังส่งขึ้นได้');
    // สองเครื่องเต็มคนละชุดมารวมกันเกินที่เซิร์ฟเวอร์รับ: รายชื่อหุ้นต้องซิงก์ต่อ โน้ตไม่หาย และลดโน้ตแล้วกลับมาส่งได้
    { const k = x.GM.get().code, y = device(1), had = (await api('GET', k)).x; for (let i = 0, q = ''; i < 200 && q !== 'xfull'; i++) q = y.P.set('T' + i, { n: 'ข'.repeat(300) }); y.GM.set('NVDA', true);
      ok(await go(y.GM.join, k) === 'xfull' && (await api('GET', k)).s.includes('NVDA') && (await api('GET', k)).x === had && y.P.get('S0') && y.P.get('T0'), 'โน้ตรวมกันเกิน: รายชื่อยังซิงก์ ของเดิมไม่ถูกทับ');
      y.GM.set('AOT', true); ok(await go(y.GM.sync) === 'xfull' && (await api('GET', k)).s.includes('AOT'), 'เพิ่มหุ้นต่อได้'); ok(y.P.set('T0', { n: 'สั้น' }) === 'ok' && y.P.set('T1', { n: 'ค'.repeat(300), lo: 5 }) === 'xfull', 'ย่อโน้ตได้ เพิ่มไม่ได้');
      for (const s of Object.keys(y.P.load().i)) if (s[0] === 'T') y.P.set(s, null); ok(await go(y.GM.sync) === 'ok' && !y.GM.x.dirty() && (await api('GET', k)).x !== had, 'ลบโน้ตแล้วส่งได้อีก'); }
    const a = device(1); a.GM.set('PTT', true); a.P.set('PTT', { lo: 30, hi: 50, m: 20, n: 'a\u0007b', l: ['ถืออยู่', 'ถืออยู่', 'x'.repeat(50)] }); const e = a.P.get('PTT'); eq([e.n, e.l], ['ab', ['ถืออยู่', 'x'.repeat(20)]], 'ล้างข้อความที่กรอก');
    eq([a.P.hits(e, 30, 1), a.P.hits(e, 31, 20), a.P.hits(e, 50, null), a.P.hits(e, null, 99), a.P.hits(null, 1, 1)], [['lo'], ['m'], ['hi'], [], []], 'ถึงจุดที่รอ');
    a.P.set('ANT', { lo: -1, hi: 'x', m: 100, n: ' ' }); ok(!a.P.get('ANT'), 'ค่าผิดไม่เก็บ');
    // ไฟล์สำรอง: กู้ได้ ไม่ทับของใหม่ ตัวที่ล้างไปแล้วกลับมา
    const bk = a.P.backup(); ok(!/code/.test(bk), 'ไฟล์สำรองไม่มีรหัส'); eq(z.P.restore(bk), { st: 'ok', n: 1, x: 1 }, 'กู้เครื่องใหม่'); a.P.set('PTT', null); ok(a.P.restore(bk).x === 1 && a.P.get('PTT').lo === 30, 'ล้างแล้วกู้กลับ'); z.P.set('PTT', { lo: 11 }); ok(z.P.restore(bk).x === 0 && z.P.get('PTT').lo === 11, 'ของใหม่กว่าไม่ถูกทับ');
    eq([z.P.restore('{').st, z.P.restore('{"s":["A"]}').st, z.P.restore(JSON.stringify({ app: 'gaohoon', s: ['<b>', '__proto__'], i: { '<b>': { n: 'x' }, A: 5 } }))], ['badfile', 'badfile', { st: 'ok', n: 0, x: 0 }], 'ไฟล์ผิดรูป');
    // พอร์ต
    { const near = (p, q) => Math.abs(p - q) < 1e-6, pd = () => { const w = device(1); vm.runInContext(DP.PORT_LIB + ';this.Q=GMPort(P)', w); w.add = (h, d, k, q, p, f) => w.P.put([['t', 't' + (w.tn = (w.tn || 0) + 1), { h, d, k, q, p, f }]]); return w; };
      const g = { c: ['พลังงาน', 'ชิป'], g: { PTT: 0, NVDA: 1 } }, by = { PTT: ['PTT', '', 'TH', 40, 0, 1, 1, 1, 5], NVDA: ['NVDA', '', 'US', 100, 0, 1, 1, 1, null], ANT: ['ANT', '', 'US', null] }, w = pd(), H = (pid) => w.Q.holds(w.P.load(), by, pid), one = (k) => H().find((x) => x.key === k);
      ok(!H().length && w.Q.sum(H(), g, 35).ps.length === 0, 'พอร์ตว่าง');
      w.P.put([['h', 'main/PTT', { q: 1000, ac: 32 }]]); let p = w.Q.sum(H(), g, null); ok(!p.mixed && p.ps[0].cur === 'TH' && p.ps[0].v === 40000 && p.ps[0].pl === 8000 && near(p.ps[0].plp, 25) && near(p.ps[0].div, 2000), 'ตลาดเดียวไม่ต้องใช้ค่าเงิน');
      // ซื้อเพิ่ม ขายบางส่วน แตกพาร์ ต้นทุนเฉลี่ย: 1000@32 + 1000@40+ค่า 80 = 72,080 → เฉลี่ย 36.04
      w.add('main/PTT', '2026-02-01', 'b', 1000, 40, 80); w.add('main/PTT', '2026-03-01', 's', 500, 50, 20); let r = one('main/PTT'); ok(r.q === 1500 && near(r.ac, 36.04) && near(r.real, 500 * 50 - 20 - 500 * 36.04), 'ต้นทุนเฉลี่ยและกำไรที่ขายแล้ว');
      w.add('main/PTT', '2026-04-01', 'x', 10); r = one('main/PTT'); ok(r.q === 15000 && near(r.ac, 3.604) && near(r.cost, 1500 * 36.04), 'แตกพาร์: ต้นทุนรวมเท่าเดิม');
      w.add('main/PTT', '2026-05-01', 's', 15000, 4); r = one('main/PTT'); ok(r.q === 0 && r.cost === 0 && r.n === 4 && !r.over, 'ขายหมด ยังเห็นกำไร'); w.add('main/PTT', '2026-06-01', 's', 1, 4); ok(one('main/PTT').over.d === '2026-06-01', 'ขายเกินถูกจับได้');
      // ไม่รู้ต้นทุน = ไม่คิดกำไร
      w.P.put([['h', 'main/NVDA', { q: 3 }]]); w.add('main/NVDA', '2026-01-02', 's', 1, 90); r = one('main/NVDA'); ok(r.q === 2 && r.cost === null && r.real === null && r.unk, 'ไม่รู้ต้นทุนไม่เดา');
      // หลายพอร์ต + สินทรัพย์ที่ใส่เอง
      w.P.put([['p', 'div', { n: 'พอร์ตปันผล' }], ['h', 'div/PTT', { q: 100, ac: 50 }], ['h', 'div/~a1', { n: 'เงินฝาก', k: 'cash', c: 'TH', q: 6000 }], ['h', 'div/~a2', { n: 'ทองคำ', k: 'gold', c: 'TH', q: 2, ac: 1000, px: 1500, pd: '2026-12-01' }], ['h', 'main/ANT', { q: 1, ac: 1 }], ['h', 'zz/PTT', { q: 9 }]]);
      eq(w.Q.ports().map((x) => x.n), ['พอร์ตหลัก', 'พอร์ตปันผล'], 'รายชื่อพอร์ต'); ok(!one('zz/PTT'), 'พอร์ตที่ไม่มีจริงไม่เก็บ');
      p = w.Q.sum(H('div'), g, null).ps[0]; ok(p.v === 13000 && p.cost === 7000 && p.pl === 0 && p.cats.map((c) => c.s).join() === 'เงินสด,พลังงาน,ทองคำ', 'เงินสดนับมูลค่า ไม่นับกำไร');
      p = w.Q.sum(H(), g, 40); ok(p.mixed && p.ps.length === 1 && p.ps[0].v === 21000 && p.miss.length === 1 && p.miss[0].s === 'ANT' && p.ps[0].nocost.join() === 'NVDA' && p.ps[0].nodiv.join() === 'NVDA', 'รวมเป็นบาท บอกตัวที่ไม่รวม'); eq(w.Q.sum(H(), g, 0).ps.map((x) => x.cur), ['TH', 'US'], 'ไม่รู้ค่าเงินไม่รวม');
      // ซิงก์สองเครื่อง: รายการซื้อขายคนละรายการไม่ทับกัน
      const v = pd(), f = deps.takeNew; deps.takeNew = async () => 'ok'; await go(w.GM.start); ok(await go(w.GM.sync) === 'ok', 'ส่งพอร์ต'); const k = w.GM.get().code; await go(v.GM.join, k); eq(v.P.load().t, JSON.parse(JSON.stringify(w.P.load().t)), 'เครื่องที่สองได้ประวัติครบ');
      w.P.put([['t', 'aa', { h: 'div/PTT', d: '2026-07-01', k: 'b', q: 1, p: 1 }]]); v.P.put([['t', 'bb', { h: 'div/PTT', d: '2026-07-02', k: 'b', q: 2, p: 1 }]]); await go(w.GM.sync); await go(v.GM.sync); await go(w.GM.sync); ok(one('div/PTT').q === 103 && w.P.load().t.bb, 'จดพร้อมกันสองเครื่องไม่หาย');
      const bk = w.P.backup(); w.P.put([['p', 'div', null]]); await go(w.GM.sync); await go(v.GM.sync); ok(H('div').length === 0 && !Object.keys(v.P.load().h).some((x) => x.startsWith('div/')) && !v.P.load().t.bb && one('main/NVDA'), 'ลบพอร์ตแล้วหายทุกเครื่อง'); w.P.restore(bk); ok(H('div').length === 3 && one('div/PTT').q === 103, 'กู้พอร์ตจากไฟล์');
      w.Q.remove('div/PTT'); ok(!one('div/PTT') && !w.P.load().t.bb.h, 'ลบหุ้นลบประวัติด้วย'); w.add('div/PTT', '2026-08-01', 'b', 5, 10); ok(one('div/PTT').q === 5, 'ใส่ใหม่หลังลบได้'); w.P.restore(bk); ok(one('div/PTT').q === 108, 'กู้หุ้นที่ลบ'); deps.takeNew = f;
      { // หุ้นที่ได้มาฟรี ต้นทุน 0 = กำไรทั้งก้อน ไม่มี %
        const a = pd(); a.add('main/PTT', '2026-01-01', 'b', 10, 0); const p = a.Q.sum(a.Q.holds(a.P.load(), by), g, null).ps[0], t = a.Q.tiles(p); ok(p.pl === 400 && p.plp === null && t.includes('+฿400') && t.includes('จากทุน ฿0') && !/NaN|Infinity|ยังไม่ได้ใส่ต้นทุน/.test(t), 'ต้นทุน 0 นับเป็นรู้ต้นทุน');
        const b = pd(); b.P.put([['h', 'main/PTT', { q: 5 }]]); ok(b.Q.sum(b.Q.holds(b.P.load(), by), g, null).ps[0].pl === null, 'ไม่ใส่ต้นทุน ยังไม่คิดกำไร'); }
      { // หุ้นที่ไม่มีในเว็บแล้ว ยังรู้สกุลเงินที่จดไว้ และกำไรที่ขายแล้วยังนับ
        const a = pd(), gone = {}, K = 'main/NVDA', hs = (w, b) => w.Q.holds(w.P.load(), b); a.add(K, '2026-01-01', 'b', 1, 100); a.P.put([['h', 'main/PTT', { q: 2, ac: 30 }]]);
        ok(hs(a, gone).every((r) => r.cur === '') && !/[฿$]/.test(a.Q.money(100, '', 1)) && a.Q.sum(hs(a, gone), g, 35).miss.length === 2, 'ข้อมูลเก่าที่ไม่รู้สกุลเงิน ไม่เดาเป็นบาท');
        const u0 = a.P.load().h['main/PTT'].u, c0 = a.P.load().c; a.P.coin(by); eq([a.P.load().h[K], a.P.load().h['main/PTT'], a.P.load().c], [{ u: 1, c: 'US' }, { u: u0, c: 'TH', q: 2, ac: 30 }, c0], 'เติมสกุลเงินโดยไม่เปลี่ยนเวลาแก้');
        eq(hs(a, gone).map((r) => r.cur).sort(), ['TH', 'US'], 'จำสกุลเงินได้'); a.add(K, '2026-02-01', 's', 1, 250); const q = a.Q.sum(hs(a, gone), g, 0); ok(q.ps.find((x) => x.cur === 'US').real === 150 && q.miss.map((x) => x.s).join() === 'PTT', 'ขายหมดแล้วไม่ต้องมีราคา');
        eq(a.P.merge({ x: { u: u0 + 1, q: 9 } }, { x: { u: u0, q: 2, c: 'TH' } }).x.q, 9, 'ยอดที่แก้ใหม่กว่าชนะ'); }
      { // ลบสินทรัพย์ในเครื่องหนึ่ง อีกเครื่องจดซื้อขายเพิ่มก่อนซิงก์ = ไม่เหลือแถวไร้ชื่อ
        const a = pd(), b = pd(), K = 'main/~g1', f1 = deps.takeNew; deps.takeNew = async () => 'ok'; a.P.put([['h', K, { n: 'ทองคำ', k: 'gold', c: 'TH', q: 1, px: 5 }]]); await go(a.GM.start); await go(a.GM.sync); await go(b.GM.join, a.GM.get().code); eq(b.Q.holds(b.P.load(), by).length, 1, 'เครื่องที่สองเห็นทองคำ');
        a.Q.remove(K); await go(a.GM.sync); await new Promise((r) => setTimeout(r, 5)); b.add(K, '2026-02-02', 'b', 1, 9); await go(b.GM.sync); await go(a.GM.sync); for (const w of [a, b]) ok(!w.Q.holds(w.P.load(), by).length && !w.Q.trades(w.P.load()).length, 'สินทรัพย์ที่ลบแล้วไม่กลับมาเป็นแถวไร้ชื่อ'); deps.takeNew = f1; }
      { // กำไรจากค่าเงิน: ตัวเลขทุกชุดคิดมือ · px NVDA = 100
        const K = 'main/NVDA', rt = (w, id, r, d) => w.P.put([['r', id, { r, w: d }]]), hs = (w) => w.Q.holds(w.P.load(), by), bt = (w, fx) => w.Q.baht(hs(w), fx), is = (a, b, t) => a.forEach((x, i) => ok(Math.abs(x - b[i]) < 1e-6, t + ' ' + i + ' ได้ ' + x + ' ต้องเป็น ' + b[i]));
        // ซื้อ 10 ที่ $50 ตอน 30 บาท (15,000) + 10 ที่ $70 ค่าธรรมเนียม $5 ตอน 36 บาท (25,380) = $1,205 หรือ 40,380 บาท · วันนี้ 20 × $100 × 35 = 70,000
        const a = pd(); a.add(K, '2026-01-05', 'b', 10, 50); ok(bt(a, 35).miss.join() === 'NVDA' && bt(a, 35).nr.join() === 't1' && !bt(a, 35).rows.length, 'ไม่มีค่าเงินไม่เดา'); a.add(K, '2026-02-05', 'b', 10, 70, 5); rt(a, 't1', 30);
        let b = bt(a, 35); ok(b.miss.length === 1 && b.nr.join() === 't2' && !b.rows.length && /ยังคิดไม่ได้สำหรับ NVDA/.test(a.Q.fxBox(b)) && /เติมค่าเงินตลาดของวันซื้อขาย 1 ครั้ง/.test(a.Q.fxBox(b)), 'รู้ค่าเงินบางครั้งยังไม่คิด'); rt(a, 't2', 36);
        b = bt(a, 35); is([b.a, b.s, b.f, b.rows[0].ar], [29620, 27825, 1795, 40380 / 1205], 'ซื้อสองค่าเงิน'); ok(!b.miss.length && !b.nr.length, 'ครบแล้ว');
        // ขาย 5 ที่ $90 ค่าธรรมเนียม $2 ตอน 34 บาท: ได้ $448 = 15,232 บาท ต้นทุนหนึ่งในสี่ = $301.25 หรือ 10,095 บาท → กำไร 5,137 = หุ้น 146.75 × 34 = 4,989.5 + ค่าเงิน 147.5
        a.add(K, '2026-03-05', 's', 5, 90, 2); ok(bt(a, 35).miss.length === 1 && bt(a, 35).nr.join() === 't3', 'วันขายก็ต้องรู้ค่าเงิน'); rt(a, 't3', 34);
        b = bt(a, 35); is([b.sold, b.held, b.a, b.s, b.f], [5137, 52500 - 30285, 27352, 4989.5 + (1500 - 903.75) * 35, 147.5 + 903.75 * 35 - 30285], 'ขายบางส่วน'); ok(near(b.s + b.f, b.a), 'สองส่วนรวมกันเท่ากำไรจริง');
        // ค่าเงินต้องไม่เปลี่ยนต้นทุนดอลลาร์ · แตกพาร์ไม่เปลี่ยนต้นทุนบาท (ราคา $10 หลังแตก 10)
        is([hs(a)[0].cost, hs(a)[0].real], [903.75, 146.75], 'ฝั่งดอลลาร์คงเดิม'); a.add(K, '2026-04-01', 'x', 10); is([hs(a)[0].q, hs(a)[0].cb], [150, 30285], 'แตกพาร์คงต้นทุนบาท');
        // ขายหมด = ที่ยังถือเป็น 0 ซื้อใหม่เริ่มต้นทุนบาทใหม่
        a.add(K, '2026-05-01', 's', 150, 10); rt(a, 't5', 32); b = bt(a, 35); is([b.held, b.sold], [0, 5137 + 48000 - 30285], 'ขายหมด'); a.add(K, '2026-06-01', 'b', 1, 100); rt(a, 't6', 31); is([bt(a, 35).held], [400], 'ซื้อใหม่หลังขายหมด');
        // หุ้นฟรีไม่ต้องรู้ค่าเงิน: ต้นทุน 0 กำไรทั้งก้อนมาจากหุ้น · ขายต้องใช้ค่าเงินวันขาย
        const f = pd(); f.add(K, '2026-01-05', 'b', 4, 0); b = bt(f, 35); is([b.a, b.s, b.f], [14000, 14000, 0], 'หุ้นฟรี'); f.add(K, '2026-02-05', 's', 1, 80); ok(bt(f, 35).nr.join() === 't2', 'ขายหุ้นฟรี'); rt(f, 't2', 33); is([bt(f, 35).sold, bt(f, 35).f], [2640, 0], 'ขายหุ้นฟรี');
        // ยอดตั้งต้นไม่มีวันที่ ต้องใส่เอง เติมให้ไม่ได้ · หุ้นไทยไม่มีส่วนค่าเงิน · ไม่รู้ต้นทุนไม่เข้า
        const o = pd(); o.P.put([['h', K, { q: 2, ac: 80, c: 'US' }], ['h', 'main/PTT', { q: 100, ac: 30, c: 'TH' }]]); b = bt(o, 35); ok(b.h0.join() === 'NVDA' && !b.nr.length && /ยอดตั้งต้นของ NVDA ไม่มีวันที่ซื้อ/.test(o.Q.fxBox(b)) && !/data-p="fill"/.test(o.Q.fxBox(b)), 'ยอดตั้งต้น');
        let s = o.Q.sum(hs(o), g, 35).ps[0]; is([s.cost, s.pl], [5600 + 3000, 1400 + 1000], 'ไม่รู้ค่าเงิน: ต้นทุนใช้ค่าเงินวันนี้'); ok(s.fh === 2 && /ยังไม่รวมผลของค่าเงิน/.test(o.Q.tiles(s)), 'และบอกไว้'); rt(o, K, 32); s = o.Q.sum(hs(o), g, 35).ps[0]; is([s.cost, s.pl, s.plp], [5120 + 3000, 1880 + 1000, 2880 / 8120 * 100], 'รู้ครบ: กำไรบาทจริง'); ok(s.fh === 1 && /รวมผลของค่าเงินแล้ว/.test(o.Q.tiles(s)), 'บอกว่ารวมแล้ว'); eq([bt(o, 35).rows.map((x) => x.label), bt(o, 0)], [['NVDA'], null], 'หุ้นไทยไม่มีส่วนค่าเงิน');
        const t = pd(); t.P.put([['h', 'main/PTT', { q: 1, ac: 1, c: 'TH' }]]); ok(bt(t, 35) === null, 'มีแต่หุ้นไทย ไม่มีกล่องค่าเงิน'); t.P.put([['h', K, { q: 1, c: 'US' }]]); ok(bt(t, 35) === null, 'ไม่รู้ต้นทุน');
        // ปันผลโดยประมาณไม่อยู่ในกำไร และไม่เปลี่ยนตามค่าเงินวันที่ซื้อ: 7,000 บาท × 2%
        { const by2 = { NVDA: ['NVDA', '', 'US', 100, 0, 1, 1, 1, 2], PTT: by.PTT }, q = o.Q.holds(o.P.load(), by2), d1 = o.Q.sum(q, g, 35).ps[0]; is([d1.div, d1.pl, o.Q.baht(q, 35).a], [140 + 200, 2880, 1880], 'ปันผลแยกจากกำไร'); ok(/ไม่รวมปันผล/.test(o.Q.fxBox(o.Q.baht(q, 35))), 'บอกว่าไม่รวมปันผล'); }
        // เติมค่าเงินตลาด: ปิดสัปดาห์ของวันนั้น · ไม่ทับที่ใส่เอง · ก่อนมีข้อมูล = ไม่เติม
        const m = pd(), wk = (d) => Math.floor((Date.parse(d) / 864e5 + 3) / 7); m.fetch = async () => Response.json({ w0: wk('2026-01-05'), c: [30.123456, 31, 32, 33] }); m.add(K, '2026-01-09', 'b', 1, 50); m.add(K, '2026-01-12', 'b', 1, 50); m.add(K, '2025-12-31', 'b', 1, 50); rt(m, 't2', 29);
        eq(await new Promise((r) => m.Q.fill(['t1', 't2', 't3'], (...v) => r(v))), ['ok', 1, 1], 'เติมตามปุ่ม'); eq([m.P.load().r.t1.r, m.P.load().r.t1.w, m.P.load().r.t2.r, m.P.load().r.t3 || 0], [30.1235, '2026-01-09', 29, 0], 'ค่าที่เติม'); eq([m.Q.rateOn('2026-02-02'), m.Q.rateOn('2026-02-09')], [33, null], 'สัปดาห์ล่าสุดใช้ค่าล่าสุด ไกลกว่านั้นไม่เดา');
        m.P.put([['t', 't1', { h: K, d: '2026-01-20', k: 'b', q: 1, p: 50 }]]); ok(m.Q.trades(m.P.load()).find((x) => x.id === 't1').r === null, 'แก้วันที่จากแท็บเก่า ค่าเงินตลาดของวันเดิมใช้ไม่ได้');
        for (const bad of [{ r: -1 }, { r: 'x' }, { r: 1e9 }]) { m.P.put([['r', 't3', bad]]); ok(!m.P.load().r.t3, 'ค่าเงินผิดไม่เก็บ'); } m.P.put([['r', 'main/<b>', { r: 30 }], ['r', 'nope', { r: 30 }]]); ok(Object.keys(m.P.load().r).sort().join() === 't1,t2', 'ค่าเงินที่ไม่มีเจ้าของไม่เก็บ');
        m.P.put([['t', 't2', null]]); ok(!m.P.load().r.t2, 'ลบรายการแล้วค่าเงินหายด้วย'); }
      { // แท็บรุ่นเก่า (ไม่รู้จัก my:x2) แก้และซิงก์ในเบราว์เซอร์เดียวกัน ค่าเงินต้องไม่หาย ทั้งในเครื่องและบนเซิร์ฟเวอร์
        let src = DP.PLUS; for (const [x, y] of [[/'l'(?:, '[a-z]')+\], NEW = \[[^\]]*\]/, "'l'], NEW = []"], ["XK2 = 'my:x2'", "XK2 = 'my:none'"], ['function slim2(d, o) {', 'function slim2(d, o) { return o;'], ['function tidy(d) {', 'function tidy(d) { d.r = {}; d.z = {}; try { return tidy0(d); } finally { delete d.r; delete d.z; } } function tidy0(d) {']]) { const was = src; src = src.replace(x, y); ok(src !== was, 'จำลองรุ่นเก่า'); }
        const K = 'main/NVDA', f1 = deps.takeNew; deps.takeNew = async () => 'ok'; const n = pd(), o = pd(), v = pd(); o.localStorage = n.localStorage; vm.runInContext(src + ';this.P=GMPlus(GM)', o);
        n.add(K, '2026-01-05', 'b', 1, 50); n.P.put([['r', 't1', { r: 30 }]]); await go(n.GM.start); ok(await go(n.GM.sync) === 'ok', 'ส่งค่าเงิน'); const k = n.GM.get().code; await go(v.GM.join, k); ok(v.P.load().r.t1.r === 30, 'อีกเครื่องได้ค่าเงิน');
        o.P.put([['t', 'o1', { h: K, d: '2026-01-06', k: 'b', q: 1, p: 60 }]]); ok(!('r' in JSON.parse(n.localStorage.getItem('my:x1'))) && n.P.load().r.t1.r === 30 && n.P.load().t.o1, 'แท็บเก่าบันทึก ค่าเงินยังอยู่');
        ok(await go(o.GM.sync) === 'ok' && !o.GM.x.dirty(), 'แท็บเก่าซิงก์'); ok(n.GM.x.stale(k, n.GM.get().rev), 'หน้าใหม่รู้ว่าต้องรวมใหม่'); ok(await go(n.GM.sync) === 'ok' && n.P.load().r.t1.r === 30, 'หน้าใหม่ซิงก์ต่อ');
        const fresh = pd(); await go(fresh.GM.join, k); ok(fresh.P.load().r.t1.r === 30 && fresh.P.load().t.o1, 'บนเซิร์ฟเวอร์ค่าเงินกลับมาครบ');
        const bk3 = n.P.backup(), z3 = pd(); ok(JSON.parse(bk3).r.t1.r === 30 && z3.P.restore(bk3).st === 'ok' && z3.P.load().r.t1.r === 30, 'ไฟล์สำรองมีค่าเงิน'); n.P.put([['r', 't1', null]]); await go(n.GM.sync); await go(v.GM.sync); ok(!v.P.load().r.t1 || v.P.load().r.t1.del, 'ล้างค่าเงินแล้วหายทุกเครื่อง'); ok(n.P.restore(bk3).st === 'ok' && n.P.load().r.t1.r === 30, 'กู้ค่าเงินที่ล้าง');
        n.Q.remove(K); ok(!Object.keys(n.P.load().r).some((x) => !n.P.load().r[x].del), 'ลบหุ้นลบค่าเงิน'); deps.takeNew = f1;
        // จำกัดขนาดนับค่าเงินด้วย และก้อนเต็มยังไม่เกินที่เซิร์ฟเวอร์รับ
        const c = pd(); let r = 'ok', m = 0; for (let i = 0; i < 1500 && r === 'ok'; i += 50) { const xs = []; for (let j = 0; j < 50; j++) { const id = 'abcde' + (100 + i + j); xs.push(['t', id, { h: K, d: '2026-01-05', k: 'b', q: 12.5, p: 138.75, f: 1.5 }], ['r', id, { r: 32.1234, w: '2026-01-05' }]); } r = c.P.put(xs); if (r === 'ok') m += 50; } ok(r === 'xfull' && m >= 500 && !c.GM.x.big(), 'จดพร้อมค่าเงินได้อย่างน้อย 500 ครั้ง ' + m); }
      { // แตกพาร์ที่ยังไม่ได้จด · ราคารายสัปดาห์ปรับแล้ว $100 ตลอด: ก่อน 10:1 ราคาจริงคือ $1,000
        const K = 'main/NVDA', SD = '2026-06-10', wk = (d) => Math.floor((Date.parse(d) / 864e5 + 3) / 7), BY = (px) => ({ NVDA: ['NVDA', 'N', 'US', px, 0, 1, 1, 1, 0] }), DAY = 864e5;
        const sd = async (s, o = {}) => { const w = pd(), f0 = w.fetch; w.fetch = async (u, x) => (String(u).startsWith('/api/hist/') ? Response.json({ w0: wk('2026-01-05'), c: o.c || Array(53).fill(100), ...(s ? { s } : {}) }) : f0(u, x)); w.by = BY(o.px || 100); w.clock = (d) => vm.runInContext('Date.now=function(){return ' + Date.parse(d) + '}', w); w.at = (d, f) => { w.clock(d); try { return f(); } finally { w.clock('2026-12-15T00:00:00Z'); } }; w.clock('2026-12-15T00:00:00Z');
          w.hs = () => w.Q.holds(w.P.load(), w.by); w.one = () => w.hs().find((r) => r.key === K); w.load = () => new Promise((r) => w.Q.watch(w.hs(), r)); w.sp = () => w.Q.split(w.P.load(), w.one()); return w; }, S10 = [[SD, 10, 1]];
        // 10 หุ้นที่ $750 จดก่อนแตก 10:1 ราคาวันนี้ $100: ไม่ปรับ = −86.7% ปรับแล้ว 100 หุ้นที่ $75 = +33.3%
        let w = await sd(S10); w.at('2026-02-02T00:00:00Z', () => { w.add(K, '2026-02-02', 'b', 10, 750); w.P.put([['r', 't1', { r: 30 }], ['i', 'NVDA', { lo: 600, hi: 1500, n: 'โน้ต', np: 750, nd: '2026-02-02' }]]); }); await w.load();
        const pc = () => { const r = w.one(); return (r.v / r.cost - 1) * 100; }; ok(near(pc(), -86.66666666666667), 'ก่อนปรับขาดทุนปลอม'); let f = w.sp(); eq([f.st, f.k, f.d, f.to.q, f.to.ac, f.tg.lo, f.tg.hi], ['ask', 10, SD, 100, 75, 60, 150], 'เสนอให้ปรับ'); ok(w.one().q === 10 && !w.P.load().z[K + '|' + SD], 'ไม่ปรับเอง');
        ok(/แตกพาร์ 1 หุ้นเป็น 10 หุ้น/.test(w.Q.note(f)) && /จาก 10 เป็น 100 หุ้น/.test(w.Q.note(f)) && /\$600.00 เป็น \$60.00/.test(w.Q.note(f)), 'ข้อความ');
        const key0 = JSON.stringify(w.P.load().t); ok(w.Q.adjust(f) === 'ok' && near(pc(), 100 / 3) && w.one().cb === 225000 && w.one().cost === 7500, 'ปรับแล้วต้นทุนรวมและต้นทุนบาทเท่าเดิม'); eq([w.P.get('NVDA').lo, w.P.get('NVDA').hi, w.P.get('NVDA').n, w.P.get('NVDA').np, w.sp()], [60, 150, 'โน้ต', 750, null], 'ราคาที่รอปรับด้วย ไม่ถามซ้ำ'); ok(w.Q.byApp(w.P.load(), w.Q.trades(w.P.load(), K).find((t) => t.k === 'x')), 'เลิกทำได้ในประวัติ');
        ok(w.Q.undo(K, SD) === 'ok' && near(pc(), -86.66666666666667), 'เลิกทำ'); eq([w.P.get('NVDA').lo, w.P.get('NVDA').hi, w.sp().st, w.sp().tg.lo, Object.values(JSON.parse(key0)).length], [600, 1500, 'ask', 60, 1], 'กลับเหมือนเดิมและปรับใหม่ได้'); w.Q.adjust(w.sp()); w.P.set('NVDA', { lo: 55 }); w.Q.undo(K, SD); ok(w.P.get('NVDA').lo === 55, 'ราคาที่รอที่แก้เองหลังปรับไม่ถูกทับ');
        ok(w.Q.ignore(w.sp()) === 'ok' && w.sp() === null && w.one().q === 10, 'ข้าม'); { const b = pd(); b.P.restore(w.P.backup()); ok(b.P.load().z[K + '|' + SD].k === 'n', 'ไฟล์สำรองจำที่ข้าม'); } ok(w.Q.undo(K, SD) === 'ok' && w.sp().st === 'ask', 'เลิกข้าม');
        // ลบรายการแตกพาร์ในประวัติเอง = ถามใหม่ · ลบหุ้น = ลืมคำตอบ
        w.Q.adjust(w.sp()); w.P.put([['t', w.Q.trades(w.P.load(), K).find((t) => t.k === 'x').id, null]]); ok(w.sp().st === 'ask', 'ลบรายการแตกพาร์แล้วถามใหม่'); w.Q.ignore(w.sp()); w.Q.remove(K); ok(w.P.load().z[K + '|' + SD].del === 1, 'ลบหุ้นลืมคำตอบ');
        // รวมหุ้น 10:1 · 100 หุ้นที่ $12 (ราคาปรับแล้ว $100 = $10 ตอนนั้น) → 10 หุ้นที่ $120
        w = await sd([[SD, 1, 10]]); w.at('2026-02-02T00:00:00Z', () => w.add(K, '2026-02-02', 'b', 105, 12)); await w.load(); f = w.sp(); eq([f.st, f.k, f.to.q], ['ask', .1, 10.5], 'รวมหุ้น'); ok(near(f.to.ac, 120) && /รวมหุ้น 10 หุ้นเป็น 1 หุ้น/.test(w.Q.note(f)) && /เศษหุ้น/.test(w.Q.note(f)), 'ข้อความรวมหุ้น'); w.Q.adjust(f); ok(near(w.one().cost, 1260) && w.one().q === 10.5, 'ต้นทุนรวมเท่าเดิม');
        // ซื้อในวันแตกพาร์และหลังจากนั้นไม่ถูกปรับ: 10 → 100 + 5 + 5 · ขายก่อนวันแตกพาร์คิดก่อนคูณ
        w = await sd(S10); w.at('2026-02-02T00:00:00Z', () => { w.add(K, '2026-02-02', 'b', 12, 900); w.add(K, '2026-03-02', 's', 2, 950); }); w.at('2026-07-01T00:00:00Z', () => { w.add(K, SD, 'b', 5, 101); w.add(K, '2026-07-01', 'b', 5, 99); }); await w.load(); f = w.sp(); ok(f.st === 'ask' && f.to.q === 110 && near(f.to.cost, 9000 + 505 + 495), 'วันแตกพาร์นับเป็นหลัง'); w.Q.adjust(f); ok(w.one().q === 110 && near(w.one().real, 100), 'กำไรที่ขายแล้วเท่าเดิม'); ok(w.Q.undo(K, SD) === 'ok', 'ย้อนได้'); w.Q.adjust(w.sp()); w.add(K, '2026-08-03', 's', 105, 100); ok(w.Q.undo(K, SD) === 'over' && w.one().q === 5, 'ย้อนไม่ได้เมื่อขายหุ้นที่แตกไปแล้ว');
        w = await sd(S10); w.add(K, SD, 'b', 5, 100); await w.load(); ok(w.sp() === null, 'ซื้อวันแตกพาร์อย่างเดียวไม่ถาม');
        // จดย้อนหลังหลังแตกพาร์แล้ว: ราคา $950 = ก่อนปรับ ต้องถาม · $95 = ปรับแล้ว ไม่ถาม · ปนกัน = บอกอย่างเดียว · หุ้นฟรีอย่างเดียวแยกไม่ได้ ไม่ถาม
        for (const [ps, st] of [[[950], 'ask'], [[95], null], [[950, 95], 'mix'], [[0], null], [[950, 0], 'ask']]) { w = await sd(S10); w.at('2026-08-01T00:00:00Z', () => ps.forEach((p, i) => w.add(K, '2026-02-0' + (i + 2), 'b', 1, p))); await w.load(); f = w.sp(); eq(f && f.st, st, 'จดย้อนหลัง ' + ps); if (st === 'mix') { ok(w.Q.adjust(f) === 'ok' && w.one().q === 2 && !/data-p="sp"/.test(w.Q.note(f)), 'ปนกันปรับไม่ได้'); } }
        // ยอดตั้งต้น: ใส่ก่อนแตกพาร์ถาม ใส่หลังไม่ถาม แม้เติมค่าเงินทีหลัง
        w = await sd(S10); w.at('2026-03-01T00:00:00Z', () => w.P.put([['h', K, { q: 3, ac: 800, c: 'US' }]])); w.at('2026-09-01T00:00:00Z', () => w.P.put([['r', K, { r: 33 }]])); await w.load(); eq([w.sp().st, w.sp().to.q], ['ask', 30], 'ยอดตั้งต้นก่อนแตกพาร์'); w.at('2026-09-02T00:00:00Z', () => w.P.put([['h', K, { q: 30, ac: 80, c: 'US' }]])); ok(w.sp() === null, 'ยอดที่ใส่ใหม่หลังแตกพาร์');
        // จดเองไว้แล้ว (วันคลาดได้) ไม่ถามหุ้น แต่ราคาที่รอเดิมยังถาม · ราคาในเว็บยังเป็นก่อนแตกพาร์ = รอ · ขายหมดก่อนแตกพาร์ = ไม่เกี่ยว
        w = await sd(S10); w.at('2026-02-02T00:00:00Z', () => { w.add(K, '2026-02-02', 'b', 1, 1000); w.P.put([['i', 'NVDA', { lo: 600 }]]); }); w.add(K, '2026-06-12', 'x', 10); await w.load(); f = w.sp(); ok(f.st === 'tg' && f.tg.lo === 60, 'เหลือแต่ราคาที่รอ'); w.Q.adjust(f); ok(w.P.get('NVDA').lo === 60 && w.one().q === 10 && w.sp() === null, 'ปรับเฉพาะราคาที่รอ'); w.Q.undo(K, SD); ok(w.P.get('NVDA').lo === 600 && w.one().q === 10, 'ย้อนเฉพาะราคาที่รอ');
        w = await sd(S10, { px: 1010 }); w.at('2026-02-02T00:00:00Z', () => w.add(K, '2026-02-02', 'b', 1, 1000)); await w.load(); f = w.sp(); ok(f.st === 'wait' && !/data-p=/.test(w.Q.note(f)), 'ราคาเว็บยังไม่เปลี่ยน ยังไม่ให้ปรับ');
        w = await sd(S10); w.at('2026-02-02T00:00:00Z', () => { w.add(K, '2026-02-02', 'b', 1, 1000); w.add(K, '2026-03-02', 's', 1, 1000); }); w.add(K, '2026-07-02', 'b', 1, 100); await w.load(); ok(w.sp() === null, 'ขายหมดก่อนแตกพาร์');
        // สองครั้ง: 2:1 แล้ว 10:1 ถามทีละครั้ง เก่าสุดก่อน 1 → 2 → 20
        w = await sd([['2026-04-06', 2, 1], ...S10]); w.at('2026-02-02T00:00:00Z', () => w.add(K, '2026-02-02', 'b', 1, 2000)); await w.load(); eq([w.sp().k, w.sp().d], [2, '2026-04-06'], 'ครั้งแรก'); w.Q.adjust(w.sp()); eq([w.sp().k, w.sp().to.q], [10, 20], 'ครั้งที่สอง'); w.Q.adjust(w.sp()); ok(w.one().q === 20 && w.sp() === null, 'ครบ');
        w = await sd([['2026-04-06', 2, 1], ...S10]); w.at('2026-08-01T00:00:00Z', () => w.add(K, '2026-02-02', 'b', 1, 1000)); await w.load(); eq([w.sp().k, w.sp().st], [10, 'ask'], 'จดราคาที่ปรับครั้งแรกแล้ว ถามเฉพาะครั้งหลัง');
        // ไม่มีประกาศ: ราคาต่างลงตัว 10 เท่า หรือกราฟกระโดด = แค่เตือนว่าอาจ ปรับด้วยปุ่มไม่ได้ · ต่างไม่ลงตัวหรือไม่ต่าง = เงียบ
        w = await sd(null); w.add(K, '2026-02-02', 'b', 1, 1010); await w.load(); f = w.sp(); eq([f.st, f.k], ['guess', 10], 'ไม่มีประกาศ'); ok(/อาจแตกพาร์/.test(w.Q.note(f)) && !/data-p="sp"/.test(w.Q.note(f)) && w.Q.adjust(f) === 'ok' && w.one().q === 1, 'เดาแล้วไม่ปรับ'); w.Q.ignore(f); ok(w.sp() === null, 'ข้ามที่เดา');
        for (const [p, st] of [[145, null], [100, null], [205, 'guess'], [10, 'guess']]) { w = await sd(null); w.add(K, '2026-02-02', 'b', 1, p); await w.load(); f = w.sp(); eq(f && f.st, st, 'ราคาต่าง ' + p); }
        w = await sd(null); w.add(K, '2026-02-02', 'b', 1, 1010); w.add(K, '2026-06-10', 'x', 10); await w.load(); ok(w.sp() === null, 'จดเองแล้วไม่เตือน');
        w = await sd(null, { c: [...Array(20).fill(1000), ...Array(33).fill(100)] }); w.add(K, '2026-02-02', 'b', 1, 1000); await w.load(); f = w.sp(); eq([f.st, f.k, f.d], ['guess', 10, '2026-05-25'], 'กราฟกระโดด'); w = await sd(null, { c: [...Array(20).fill(100), ...Array(33).fill(48)], px: 48 }); w.add(K, '2026-02-02', 'b', 1, 100); await w.load(); ok(w.sp() === null, 'ราคาลงครึ่งหนึ่งไม่ใช่แตกพาร์');
        // หุ้นเดียวกันสองพอร์ต: ราคาที่รอปรับครั้งเดียว และย้อนเมื่อไม่มีพอร์ตไหนปรับอยู่ · ซิงก์ไปอีกเครื่อง
        w = await sd(S10); w.at('2026-02-02T00:00:00Z', () => { w.P.put([['p', 'two', { n: 'สอง' }], ['i', 'NVDA', { lo: 600 }]]); w.add(K, '2026-02-02', 'b', 1, 1000); w.add('two/NVDA', '2026-02-02', 'b', 2, 1000); }); await w.load(); const K2 = 'two/NVDA', o2 = () => w.Q.split(w.P.load(), w.hs().find((r) => r.key === K2)); w.Q.adjust(w.sp()); ok(o2().st === 'ask' && !o2().tg, 'พอร์ตที่สองไม่ปรับราคาที่รอซ้ำ'); w.Q.adjust(o2()); ok(w.P.get('NVDA').lo === 60, 'ราคาที่รอครั้งเดียว'); w.Q.undo(K, SD); ok(w.P.get('NVDA').lo === 60, 'อีกพอร์ตยังปรับอยู่'); w.Q.undo(K2, SD); ok(w.P.get('NVDA').lo === 600, 'ย้อนครบ');
        { const f1 = deps.takeNew; deps.takeNew = async () => 'ok'; w.Q.adjust(w.sp()); await go(w.GM.start); ok(await go(w.GM.sync) === 'ok', 'ส่งการปรับ'); const v = pd(); await go(v.GM.join, w.GM.get().code); ok(v.Q.holds(v.P.load(), w.by).find((r) => r.key === K).q === 10 && v.P.load().z[K + '|' + SD].k === 'a' && v.Q.undo(K, SD) === 'ok' && v.P.get('NVDA').lo === 600, 'อีกเครื่องเห็นและเลิกทำได้'); deps.takeNew = f1; }
        for (const [k, b] of [['main/NVDA|x', { k: 'n' }], ['main/NVDA|2026-01-01', { k: 'q' }], ['<b>/A|2026-01-01', { k: 'n' }]]) { w.P.put([['z', k, b]]); ok(!w.P.load().z[k], 'คำตอบผิดรูปไม่เก็บ'); } }
      // ข้อมูลรุ่นแรก (จำนวนหุ้นอยู่ในรายการของหุ้น) และของผิดรูป
      const o = pd(); o.localStorage.setItem('my:x1', JSON.stringify({ v: 1, c: 1, sc: 1, i: { PTT: { u: 5e12, q: 10, ac: 3, lo: 2 }, KO: { u: 5e12, q: 4 } }, h: { 'main/<b>': { q: 1 }, 'main/~x': { q: 1 } }, t: { a: { h: 'main/PTT', d: 'x', k: 'b', q: 1, p: 1 }, b: 5, c: [1, 'main/PTT', '2026-01-01', 'b', 1, -1] } })); const L0 = o.P.load();
      eq([L0.h, Object.keys(L0.t), L0.i.PTT.lo], [{ 'main/PTT': { u: 5e12, q: 10, ac: 3 }, 'main/KO': { u: 5e12, q: 4 } }, [], 2], 'ย้ายข้อมูลรุ่นแรก ทิ้งของผิดรูป'); o.P.put([['h', 'main/PTT', null]]); ok(!o.Q.holds(o.P.load(), by).some((x) => x.s === 'PTT') && o.P.get('PTT').lo === 2, 'ลบแล้วไม่ย้ายกลับมา');
      { const z = pd(), xs = []; for (let j = 0; j < 700; j++) xs.push(['h', 'main/Z' + j, { q: 1 }]); ok(z.P.put(xs) === 'ok' && Object.keys(z.P.load().h).length === 700, 'เกิน 600 รายการไม่หายเงียบ'); }
      { // แผนจากเครื่องมือการเงิน
        const a = pd(), b = pd(), f0 = deps.takeNew; deps.takeNew = async () => 'ok'; const pl = (w, id, o) => w.P.put([['w', id, o]]), H1 = { t: 'home', n: 'บ้าน <b>', q: '?pr=3000000&a=1,2:3%20x', r: 'กู้ 1', d: '2027-01-01' };
        ok(pl(a, 'x1', H1) === 'ok' && a.P.plans()[0].q === H1.q && a.P.plans()[0].n === 'บ้าน <b>', 'เก็บแผน');
        for (const bad of [{ ...H1, t: '../x' }, { ...H1, q: 'javascript:1' }, { ...H1, q: '?a="><b>' }, { ...H1, q: '?' + 'a'.repeat(600) }, { ...H1, n: ' ' }]) { pl(a, 'bad', bad); ok(a.P.plans().length === 1, 'แผนผิดรูปไม่เก็บ'); }
        await go(a.GM.start); await go(a.GM.sync); await go(b.GM.join, a.GM.get().code); ok(JSON.stringify(b.P.plans()) === JSON.stringify(a.P.plans()), 'แผนซิงก์'); pl(b, 'x2', { ...H1, n: 'สอง' }); pl(a, 'x3', { ...H1, n: 'สาม' }); await go(a.GM.sync); await go(b.GM.sync); await go(a.GM.sync); ok(a.P.plans().length === 3 && b.P.plans().length === 3, 'เก็บพร้อมกันสองเครื่อง');
        const bk2 = a.P.backup(); pl(a, 'x1', null); await go(a.GM.sync); await go(b.GM.sync); ok(b.P.plans().length === 2, 'ลบแผนแล้วหายทุกเครื่อง'); ok(a.P.restore(bk2).st === 'ok' && a.P.plans().length === 3, 'กู้แผนจากไฟล์'); deps.takeNew = f0;
        ok(/^var GM = /.test(DP.KIT) && DP.KIT.includes('var GMPlus = '), 'ตัวเก็บแผนมีครบทั้งสองส่วน'); vm.runInContext(DP.KIT, device(3)); }
      let m = 0; for (let i = 0; i < 900; i += 50) { const xs = []; for (let j = 0; j < 50; j++) xs.push(['t', 'n' + (i + j), { h: 'main/PTT', d: '2026-01-01', k: 'b', q: 123.45, p: 38.75, f: 12.5 }]); if (o.P.put(xs) !== 'ok') break; m += 50; } ok(m >= 800, 'จดได้อย่างน้อย 800 ครั้ง ' + m);
      eq(o.P.merge({ A: { u: 5, lo: 9 } }, { A: { u: 5, lo: 9, q: 1 } }).A.q, 1, 'เวลาเท่ากันเก็บอันที่ข้อมูลครบกว่า'); eq(o.P.merge({ A: { u: 5, lo: 9, q: 1 } }, { A: { u: 5, lo: 9 } }).A.q, 1, 'สลับข้างได้ผลเดิม');
      const md = DP.myData([{ s: 'B', n: '', mk: 'US' }, { s: 'A', n: '', mk: 'US' }], {}, (s) => (s === 'A' ? 'ชิป' : null)); eq([md.c, md.g], [['ชิป'], { A: 0 }], 'กลุ่มธุรกิจของหุ้น');
      for (const x of require('../tools/port-page.js').page().body.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(x[1]); }
    { // หน้าต่างกรอก: ลากจากในช่องไปปล่อยข้างนอกไม่ปิด · กรอกค้างอยู่ถามก่อนปิด
      const w = device(1), on = {}, f = { elements: [{ type: 'text', defaultValue: '5', value: '5' }, { type: 'button' }, { type: 'radio', checked: true, defaultChecked: true }, { type: 'select-one', options: [{ selected: true }, { selected: false }] }], addEventListener() {} }; let open = true, asks = 0, say = false;
      const g = { setAttribute() {}, querySelector: () => f, addEventListener: (k, fn) => { on[k] = fn; }, showModal() {}, remove: () => { open = false; } }, el = { getAttribute: () => null };
      w.document = { getElementById: () => 1, createElement: () => g, body: { appendChild() {} } }; w.confirm = () => { asks++; return say; }; w.window.confirm = w.confirm; w.P.box('x', '');
      on.pointerdown({ target: el }); on.click({ target: g }); ok(open, 'ลากออกนอกกล่องไม่ปิด');
      f.elements[0].value = '50'; on.pointerdown({ target: g }); on.click({ target: g }); ok(open && asks === 1, 'กรอกค้างอยู่ถามก่อนปิด'); let stop = 0; on.cancel({ target: g, preventDefault() { stop = 1; } }); ok(stop && asks === 2, 'Esc ก็ถามก่อน');
      f.elements[0].value = '5'; on.pointerdown({ target: g }); on.click({ target: g }); ok(!open && asks === 2, 'ไม่ได้แก้อะไร กดข้างนอกปิดเลย'); }
    // ตั้งแต่ครั้งก่อน
    const H = 36e5, T = Date.now(), row = (px, fv, mos) => ({ PTT: ['PTT', 'ปตท', 'TH', px, 0, fv, mos] }); a.P.set('PTT', { lo: 30 });
    ok(a.P.since(row(40, 35, -14), T) === null && a.P.since(row(40, 35, -14), T + H) === null, 'ครั้งแรกไม่มีอะไรเทียบ');
    const q = a.P.since(row(30, 36, 16), T + 9 * H); ok(q.at === T + H && q.rows[0].pct === -25 && q.rows[0].fv.join() === '35,36' && q.rows[0].hit.join() === 'lo', 'บอกสิ่งที่เปลี่ยน'); ok(a.P.since(row(30, 36, 16), T + 10 * H).rows[0].pct === -25, 'โหลดหน้าใหม่สรุปยังอยู่');
    ok(a.P.since(row(5, 36, 16), T + 40 * H).rows[0].odd && a.P.since({}, T + 60 * H).rows.length === 0, 'แตกหุ้นไม่รายงานเป็นขาดทุน'); }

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

  { // P5: หุ้นไทยมีวันที่น้อย · วันที่ผ่านไปแล้ว
    const sy = [['A', 'A.BK'], ['B', 'B.BK'], ['C', 'C.BK'], ['X', 'X']], old = { d: { A: '2027-02-20', B: '2027-02-21', C: '2026-12-01', X: '2027-01-28' }, tv: ['B'] };
    const o = { d: { X: '2027-01-28' }, tv: [] }, m = ED.thaiFloor(o, old, sy, '2027-01-02');
    ok(/only 0 of 3 Thai/.test(m), 'หุ้นไทยไม่มีวันที่เลย = แจ้งเตือน'); eq([o.d, o.tv], [{ A: '2027-02-20', B: '2027-02-21', X: '2027-01-28' }, ['B']], 'เก็บวันเดิมที่ยังไม่ถึง ไม่เก็บวันที่ผ่านแล้ว');
    ok(ED.thaiFloor({ d: { A: '2027-02-20', B: '2027-02-21' }, tv: [] }, old, sy, '2027-01-02') === null, 'พอแล้วไม่เตือน');
    eq(ED.pastDates({ d: { DONE: '2027-01-28', MOVED: '2027-01-29', WAIT: '2027-02-10' }, past: { KEEP: '2026-11-10', OLD: '2026-08-01', DONE: '2026-10-28' } }, { DONE: '2027-04-28', MOVED: '2027-02-03', WAIT: '2027-02-10' }, '2027-01-31'), { DONE: '2027-01-28', KEEP: '2026-11-10' }, 'จำวันประกาศงบที่ผ่านแล้ว · เลื่อนวันไม่นับว่าประกาศแล้ว'); }

  // ── หน้าวันนี้ ──
  const R = (symbol, price, fairValue, priceDate = '2026-12-30', x = {}) => ({ symbol, name: symbol + ' Co', updated: '2026-12-3' + (x.u || 0), priceDate, quote: { price, fairValue, currency: 'USD' }, metrics: { market: 'US', mos: (1 - price / fairValue) * 100, pe: 10 }, ...x });
  const prev = { DN: ['2026-12-29', 11], UP: ['2026-12-29', 9], DEAL: ['2026-12-29', 11], OLD: ['2026-12-28', 11], LAG: ['2026-12-24', 11], FLAT: ['2026-12-29', 20] };
  const ctx = { prev, today: '2026-12-31', checked: '2026-12-31', earn: { DN: '2027-01-14', UP: '2027-01-15', FLAT: '2026-12-31', DEAL: '2026-12-30' } };
  const reps = [R('DN', 9.5, 10), R('UP', 10.5, 10), R('DEAL', 9, 10, undefined, { deal: { x: 1 } }), R('OLD', 9.5, 10, '2026-12-29'), R('LAG', 9.5, 10), R('FLAT', 21, 10, undefined, { u: 1 })];
  const xs = DP.rows(reps, ctx), g = DP.digest(xs, ctx.today), ids = (a) => a.map((x) => x.s);
  eq([ids(g.below), ids(g.above), ids(g.up), ids(g.down)], [['DN'], ['UP'], ['UP', 'FLAT'], ['DEAL', 'DN']], 'ข้ามมูลค่า: ไม่นับดีล ราคาค้าง และราคาก่อนหน้าคนละวันกับตลาด');
  { const PS = require('../tools/price-sessions.js'), two = (p, d, mk) => DP.rows([R('A', 10, 20, d, { metrics: { market: mk } })], { ...ctx, prev: { A: [p, 9.5] } })[0].chg;
    eq([PS.previousSession('TH', '2026-12-30'), PS.previousSession('TH', '2027-01-04'), PS.previousSession('US', '2026-12-28'), PS.previousSession('US', '2026-01-02')], ['2026-12-29', '2026-12-30', '2026-12-24', null], 'วันทำการก่อนหน้าตามปฏิทิน');
    ok(two('2026-12-30', '2027-01-04', 'TH') > 0 && two('2026-12-30', '2027-01-05', 'TH') === null && two('2026-12-24', '2026-12-28', 'US') > 0 && two('2026-12-28', '2026-12-30', 'US') === null, 'ขาดรอบดึงหนึ่งวัน = ไม่แสดง % ของสองวันเป็นของวันเดียว (ทุกตัวใช้วันเดียวกันก็ตาม)'); }
  eq([...g.days].map(([d, y]) => [d, ids(y)]), [['2026-12-31', ['FLAT']], ['2027-01-14', ['DN']]], 'งบใน 14 วัน');
  { const c = { ...ctx, est: ['DN'] }, b = DP.todayPage(reps, c).body, m = DP.myData(DP.rows(reps, c), g.last).s; ok(/>DN \(คาดการณ์\)</.test(b) && />FLAT</.test(b) && m.find((x) => x[0] === 'DN')[10] === 1 && m.find((x) => x[0] === 'FLAT').length === 10, 'วันคาดการณ์มีคำกำกับทั้งสองหน้า'); }
  const p = DP.todayPage(reps, ctx), none = DP.todayPage(reps, { ...ctx, prev: {}, earn: {} });
  ok(/id="below"/.test(p.body) && !/id="below"|id="earn"/.test(none.body) && /ยังไม่มีราคาปิดก่อนหน้า/.test(none.body), 'ไม่มีข้อมูล = ไม่แสดงส่วนนั้น');
  ok(!/NaN|undefined|Infinity/.test(p.body.replace(/<script>[\s\S]*<\/script>/, '')), 'ไม่มีค่าหลุด');
  const d = DP.myData(xs, g.last); ok(d.s.length === 6 && d.s.every((x) => x.length === 10) && d.s.find((x) => x[0] === 'DEAL')[5] === null, 'ข้อมูลหน้าหุ้นของฉัน');
  for (const [k, h] of [['today', p.body], ['my', DP.myPage().body], ['report', DP.saveScript('PTT', { name: '</script>', mk: 'TH', px: 1, date: null })]]) for (const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) { n++; new vm.Script(m[1], { filename: k }); }
  ok(DP.LIB.length < 6000, `ตัวเก็บรายการที่ฝังทุกหน้ารายงานต้องเล็ก (${DP.LIB.length})`);
  // ── นโยบายความเป็นส่วนตัวต้องตรงกับโค้ด ──
  const PV = require('../tools/privacy-page.js'), pv = PV.page({ email: 'a@b.c', brand: 'X' }).body, src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const all = ['build.js', '_template/my.js', '_template/tools/ui.js', 'tools/daily-pages.js', 'tools/tool-pages.js', 'tools/site-pages.js', 'tools/port-page.js', 'tools/ask-page.js', 'tools/price-vote.js', 'tools/vote-id.js', 'tools/knowledge.js', ...fs.readdirSync(path.join(__dirname, '../_template')).filter((f) => /\.(js|html)$/.test(f)).map((f) => '_template/' + f)].map(src).join('\n');
  ok(!/document\.cookie|googletagmanager|google-analytics|cloudflareinsights|sendBeacon|adsbygoogle|fbq\(/.test(all), 'หน้านโยบายบอกว่าไม่มีคุกกี้ ตัววัดผล และโฆษณา: เพิ่มแล้วต้องแก้ tools/privacy-page.js');
  const used = [...all.matchAll(/(?:local|session)Storage\.setItem\(\s*([^,]+),/g)].map((m) => m[1].trim()), names = { K: 'my:v1', XK: 'my:x1', XK2: 'my:x2', SK: 'my:seen1', NK: 'my:n1', 'GM.KEY': 'my:v1', lk: 'vote:', vk: 'vc:', pvk: 'pv:', akk: 'my:ask1', vik: 'my:vid', "'idxview'": 'idxview' };
  ok(used.length >= 4 && used.every((k) => PV.KEYS[names[k]]) && Object.values(PV.KEYS).every(([t]) => pv.includes(t)), `ที่เก็บในเบราว์เซอร์ที่ยังไม่อยู่ในนโยบาย: ${used.filter((k) => !PV.KEYS[names[k]])}`);
  ok(L.KEEP_MS === 365 * day && /12 เดือน/.test(pv), 'อายุรายการตรงกับนโยบาย'); ok(/หนึ่ง IP สร้างได้วันละหนึ่งรหัส/.test(pv), 'การเก็บร่องรอย IP อยู่ในนโยบาย'); ok(/ไม่เกิน 30 วันตามนโยบายของ Cloudflare/.test(pv), 'ประวัติ 30 วันของ Cloudflare อยู่ในนโยบาย');
  { n++; new vm.Script(DP.PASS_LIB); ok(/รหัส sync และ Passkey/.test(pv) && /ล็อกไว้ในเบราว์เซอร์ก่อนส่ง/.test(pv) && /ส่งรหัส sync มาที่เซิร์ฟเวอร์/.test(pv), 'Passkey อยู่ในนโยบาย'); }
  { n++; new vm.Script(DP.PLUS); ok(DP.saveScript('A', { name: '</script><b>' }).split('</script>').length === 2, 'ชื่อบริษัทปิดสคริปต์ไม่ได้'); ok(/เข้ารหัสส่วนนี้ด้วยรหัส sync ก่อนส่ง/.test(pv), 'การเข้ารหัสอยู่ในนโยบาย'); }
  ok(/เว้นแต่คุณกด "เก็บแผนนี้" และซิงก์ด้วย Passkey หรือรหัส sync/.test(pv) && /ชื่อชุด แผนจากเครื่องมือการเงิน และบทเรียนที่อ่านแล้ว ถูกเข้ารหัส/.test(DP.myPage().body), 'แผนที่ซิงก์ขึ้นเซิร์ฟเวอร์ต้องบอกทั้งในนโยบายและหน้าหุ้นของฉัน');
  { // ที่ว่างระหว่างโหลดสูงตามจำนวนที่เก็บไว้ ส่วนล่างไม่กระโดด · ของเสียในเครื่องไม่ทำหน้าพัง
    const PB = require('../tools/port-page.js').page().body, run = (body, id, ls, w) => { const st = {}, kid = { setAttribute() {}, cloneNode: () => ({ setAttribute() {} }) }, kids = [kid, kid, kid], x = { localStorage: { getItem: (k) => ls[k] ?? null }, innerWidth: w, document: { getElementById: (i) => (i === id ? { style: st } : { children: kids, removeChild() {}, insertBefore() {} }) } }; x.window = x; vm.runInNewContext(body.split(`id="${id}"`)[1].split('<script>')[1].split('</script>')[0], x); return parseInt(st.minHeight, 10); };
    const S8 = { 'my:v1': JSON.stringify({ s: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] }), 'my:x1': JSON.stringify({ h: { 'main/A': { u: 1, q: 1 }, 'main/B': { u: 1, del: 1 } }, t: { a: [1, 'main/A', '2026-01-01', 'b', 1, 1], b: [1] } }) };
    for (const [b, id] of [[DP.myPage().body, 'mload'], [PB, 'pload']]) for (const w of [390, 1366]) { const e = run(b, id, {}, w), f = run(b, id, S8, w); ok(e > 100 && e < 320 && f > e + 300 && run(b, id, { 'my:v1': '{"s":5}', 'my:x1': 'x' }, w) === e, 'ที่ว่างระหว่างโหลด ' + id + ' ' + w + ' ' + e + ' ' + f); }
    ok(DP.myPage().body.includes('<div id="mlist" hidden>') && PB.includes('id="padd" hidden'), 'ของจริงซ่อนไว้จนพร้อม'); }
  { // หน้าเปิดค้างข้ามการอัปเดตเว็บ: โหลดพลาดครั้งที่สอง = ปุ่มโหลดหน้าใหม่
    const els = {}, mk = () => ({ on: {}, firstChild: {}, setAttribute() {}, addEventListener(k, f) { this.on[k] = f; }, remove() {} }), x = { localStorage: { getItem: () => null, setItem() {} }, n: 0, location: { reload() { x.n++; } }, addEventListener() {}, document: { getElementById: (i) => (els[i] = els[i] || mk()), createElement: () => (x.s = mk()), head: { appendChild() {} } } }; x.window = x;
    vm.runInNewContext(DP.saveScript('PTT').replace(/<\/?script>/g, ''), x); const b = els.myNote, D = x.document; D.activeElement = D.body = {}; b.focus = () => { D.activeElement = b; }; b.on.click(); x.s.onerror(); ok(D.activeElement === b && !b.disabled, 'โหลดเสร็จแล้วโฟกัสกลับมาที่ปุ่ม'); ok(b.textContent === 'โหลดไม่ได้ ลองกดอีกครั้ง', 'พลาดครั้งแรกให้ลองใหม่'); b.on.click(); x.s.onerror(); ok(b.textContent === 'หน้านี้เก่าแล้ว โหลดหน้าใหม่' && !x.n, 'ครั้งที่สองบอกว่าหน้าเก่า'); b.on.click(); ok(x.n === 1, 'กดแล้วโหลดหน้าใหม่');
    const hd = require('../tools/site-header.js').assets([['A', 'a']]).files.filter((f) => /\.js$/.test(f[0]))[0][1]; new vm.Script(hd); ok(hd.includes('e === 404') && hd.includes('หน้านี้เก่าแล้ว โหลดหน้าใหม่'), 'แถบบนบอกด้วย'); }
  { // ช่องเพิ่มหุ้นเรียงผลแบบเดียวกับแถบบน และบอกเมื่อมีมากกว่าที่แสดง
    const R = [['AMD', 'Advanced Micro Devices'], ['INGM', 'Ingram Micro'], ['MCHP', 'Microchip Technology'], ['MICRO', 'ไมโครลิสซิ่ง'], ['MSFT', 'Microsoft'], ['MU', 'Micron Technology']], x = vm.runInNewContext(DP.FIND_JS + ';({r:findIn,m:more8})');
    eq(x.r({ s: R }, 'micro').map((r) => r[0]).join(), 'MICRO,MU,MCHP,MSFT,AMD,INGM', 'ลำดับเหมือนแถบบน'); eq(x.r({ s: [['BUSI', 'x', 'US'], ['AMD', 'y', 'US']] }, 'us').map((r) => r[0]).join(), 'BUSI', 'ช่องตลาดไม่ถูกค้นเป็นชื่อเรียก');
    const nd = DP.myData([{ s: 'AOT', n: 'ท่าอากาศยานไทย', full: 'ท่าอากาศยานไทย — Airports of Thailand PCL', mk: 'TH' }, { s: 'PTT', n: 'ปตท.', mk: 'TH' }], {}); for (const [t, s] of [['สนามบิน', 'AOT'], ['airports', 'AOT'], ['ptt.bk', 'PTT'], ['หุ้น ptt', 'PTT'], ['SET:AOT', 'AOT']]) eq(x.r(nd, t).map((r) => r[0]).join(), s, 'ค้นด้วย ' + t); ok(x.m(8) === '' && x.m(11).includes('มีอีก 3 ตัว'), 'บอกว่ายังมีอีก');
    for (const b of [DP.myPage().body, require('../tools/port-page.js').page().body]) ok(b.includes(DP.FIND_JS) && b.includes("findIn(D,w)") && b.includes('more8(o.length)') && !b.includes('norm('), 'ใช้ตัวค้นเดียวกัน'); }
  { const at = (id) => DP.myPage().body.indexOf(`id="${id}"`); ok(at('mhot') < at('mlist') && at('mlist') < at('mport') && at('mport') < at('msince') && at('msince') < at('mnext'), 'รายการหุ้นมาก่อนพอร์ตและสรุป'); }
  await require('./push-test.js')({ ok, eq, mem, L });
  await require('./voice-test.js')({ ok, eq });
  await require('./guard-test.js').run({ ok, eq });
  console.log(`✅ daily-test ผ่าน ${n} ข้อ`);
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
