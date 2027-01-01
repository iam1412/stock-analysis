'use strict';
// voice-test.js — โหวตราคา ขอหุ้น (src/voice.js) และบทเรียนที่อ่านแล้ว · เรียกจาก test/daily-test.js · ไม่แตะเน็ตเวิร์ก
const vm = require('node:vm'), { DatabaseSync } = require('node:sqlite');
module.exports = async ({ ok, eq }) => {
  const V = await import('../src/voice.js'), day = 864e5, t0 = Date.UTC(2027, 0, 15), m0 = V.monthOf(t0);
  const sql = () => { const db = new DatabaseSync(':memory:'); return { exec: (q, ...p) => { const r = db.prepare(q).all(...p); return { toArray: () => r.map((x) => ({ ...x })) }; } }; };
  // ── โหวตราคา ──
  { const S = new V.VoiceStore(sql()), n = (r) => [r.c, r.f, r.e]; eq(n(S.price('PTT', t0)), [0, 0, 0], 'ยังไม่มีใครโหวต');
    eq(n(S.votePrice('PTT', 'none', 0, 'c', t0)), [1, 0, 0], 'โหวต'); eq(n(S.votePrice('PTT', 'c', m0, 'e', t0)), [0, 0, 1], 'เปลี่ยนใจไม่นับซ้ำ'); eq(n(S.votePrice('PTT', 'e', m0, 'e', t0)), [0, 0, 1], 'ส่งซ้ำไม่เพิ่ม');
    eq(n(S.votePrice('PTT', 'e', m0, 'none', t0)), [0, 0, 0], 'ยกเลิก'); eq(n(S.votePrice('PTT', 'c', m0, 'none', t0)), [0, 0, 0], 'ไม่ติดลบ');
    S.votePrice('PTT', 'none', 0, 'f', t0); const t1 = t0 + 70 * day; eq(n(S.votePrice('PTT', 'f', m0, 'c', t1)), [1, 0, 0], 'โหวตใหม่ข้ามเดือนย้ายเสียงเดิม');
    const t2 = t1 + 120 * day; eq(n(S.price('PTT', t2)), [0, 0, 0], 'เสียงเก่ากว่า 3 เดือนไม่แสดง'); eq(n(S.votePrice('PTT', 'c', V.monthOf(t1), 'e', t2)), [0, 0, 1], 'โหวตที่หมดช่วงแล้วไม่ลบของเดิม'); ok(S.price('NVDA', t2).c === 0, 'หุ้นอื่นไม่ปน'); }
  // ── ขอหุ้น ──
  { const S = new V.VoiceStore(sql()); ok(S.ask('ABC', 'US', null, true, t0) === null, 'ตัวใหม่ต้องตรวจชื่อก่อน'); eq(S.ask('ABC', 'US', 'Abc Inc', true, t0), { n: 1, name: 'Abc Inc' }, 'ขอตัวใหม่'); eq(S.ask('ABC', 'US', null, true, t0 + 1), { n: 2, name: 'Abc Inc' }, 'ขอตาม');
    S.ask('XY', 'TH', 'Xy', true, t0); eq(S.top(), [['ABC', 'US', 'Abc Inc', 2], ['XY', 'TH', 'Xy', 1]], 'เรียงตามจำนวน'); S.ask('XY', 'TH', null, false, t0); ok(S.top().length === 1 && S.ask('XY', 'TH', null, false, t0).n === 0, 'ยกเลิกจนหมด = ลบแถว');
    S.ask('NEW', 'US', 'New', true, t0 + 200 * day); eq(S.top().map((r) => r[0]), ['NEW'], 'ไม่มีใครขอเพิ่มเกิน 180 วันถูกลบ');
    for (let i = 0; i < V.MAX_ASK - 1; i++) S.ask('A' + i, 'TH', 'x', true, t0 + 201 * day + i); ok(S.top().length === V.MAX_ASK, 'เต็ม'); S.ask('LAST', 'US', 'L', true, t0 + 202 * day); ok(S.top().length === V.MAX_ASK && !S.top().some((r) => r[0] === 'NEW'), 'เต็มแล้วทิ้งตัวเก่าที่ขอคนเดียว');
    for (const r of S.top()) S.ask(r[0], r[1], null, true, t0 + 203 * day); eq(S.ask('MORE', 'US', 'M', true, t0 + 203 * day), { full: 1 }, 'ทุกตัวมีคนขอหลายคน = ไม่ทิ้ง'); }
  eq([['cpall', 'TH'], ['PTT.BK', 'TH'], ['S&J', 'TH'], ['brk.b', 'US'], ['123', 'TH'], ['<b>', 'TH'], ['TOOLONG', 'US'], ['A', 'XX'], ['', 'US']].map(([s, m]) => V.askSym(s, m)), ['CPALL', 'PTT', 'S&J', 'BRK-B', null, null, null, null, null], 'รูปแบบชื่อย่อ');
  const Y = (o) => ({ chart: { result: [{ meta: { instrumentType: 'EQUITY', currency: 'USD', exchangeName: 'NMS', regularMarketTime: t0 / 1000, longName: 'Abc <b> Inc', ...o } }] } }), q = (o, s = 'ABC', m = 'US') => V.quoteOf(Y(o), s, m, t0);
  eq([q({}), q({ instrumentType: 'ETF' }).no, q({ exchangeName: 'PNK' }).no, q({ regularMarketTime: 1 }).no, q({ currency: 'EUR' }).no, q({}, 'ABC', 'TH').no, q({ currency: 'THB', exchangeName: 'SET' }, 'NVDA80', 'TH').no, V.quoteOf({ chart: { result: null } }, 'A', 'US').no], [{ name: 'Abc b Inc' }, 'etf', 'otc', 'old', 'none', 'none', 'dr', 'none'], 'ตรวจชื่อหุ้น');
  // ── API ──
  { const gs = require('./guard-test.js'), g = new (await import('../src/guard.js')).GuardStore(gs.sql()), S = new V.VoiceStore(g.sql, g), known = new Map([['PTT', 'TH'], ['BRK.B', 'US']]); let looks = 0, hit = null;
    const d = { json: (o, i) => new Response(JSON.stringify(o), i), store: S, known, sym: async (r) => (r === 'PTT' ? { sym: r } : { err: new Response('{}', { status: 404 }) }), trusted: true, ip: '1', budget: () => true, cache: { match: async () => hit, put: async () => {} }, later: () => {}, lookup: async () => { looks++; return Y({ regularMarketTime: Date.now() / 1000 }); } };
    const api = async (m, u, b, o = {}) => { const r = await V.handleVoice(new Request('https://x' + u, { method: m, headers: o.id === '' ? {} : { 'x-vote-id': gs.ID(o.id || 1) }, body: b === undefined ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }), new URL('https://x' + u), { ...d, ...o }); return { st: r.status, ...(await r.json()) }; };
    const P = '/api/price-vote/PTT'; ok((await api('POST', P + '?to=c')).c === 1 && (await api('GET', P)).c === 1, 'โหวตผ่าน API');
    eq([(await api('POST', P + '?to=x')).st, (await api('POST', P + '?to=c', undefined, { id: '' })).st, (await api('PUT', P)).st, (await api('GET', '/api/price-vote/ZZ')).st, (await api('POST', P + '?to=c', undefined, { trusted: false })).st, (await api('GET', P, undefined, { budget: () => false })).st], [400, 400, 405, 404, 403, 429], 'โหวตผิดรูป');
    let last; for (let i = 0; i < 6; i++) last = await api('POST', P + '?to=c', undefined, { ip: 'spam', id: 20 + i }); ok(last.st === 429, 'โหวตถี่จากที่เดียวถูกหยุด'); ok((await api('POST', P + '?to=c', undefined, { ip: 'other', id: 30 })).st === 200, 'คนอื่นยังโหวตได้');
    const A = '/api/ask'; eq(await api('POST', A, { s: 'abc', mk: 'US', on: 1 }), { st: 200, ok: 1, s: 'ABC', mk: 'US', name: 'Abc b Inc', n: 1 }, 'ขอผ่าน API'); ok((await api('POST', A, { s: 'ABC', mk: 'US', on: 1 }, { ip: '2', id: 2 })).n === 2 && looks === 1, 'ขอตามไม่ต้องตรวจชื่อซ้ำ');
    eq([await api('POST', A, { s: 'brk-b', mk: 'US', on: 1 }), await api('POST', A, { s: '<>', mk: 'US', on: 1 })], [{ st: 200, have: 'BRK.B' }, { st: 200, no: 'shape' }], 'มีรายงานแล้ว และชื่อผิดรูป');
    eq([(await api('POST', A, '{')).st, (await api('POST', A, 'x'.repeat(201))).st, (await api('POST', A, { s: 'A', mk: 'JP' })).st, (await api('DELETE', A)).st, (await api('POST', A, { s: 'A', mk: 'US' }, { trusted: false })).st], [400, 413, 400, 405, 403], 'คำขอผิดรูป');
    eq((await api('GET', A)).top, [['ABC', 'US', 'Abc b Inc', 2]], 'รายการ'); known.set('ABC', 'US'); eq((await api('GET', A)).top, [], 'มีรายงานแล้วหลุดจากรายการ');
    for (let i = 0; i < 11; i++) last = await api('POST', A, { s: 'Q' + String.fromCharCode(65 + i), mk: 'US', on: 1 }, { ip: 'new' }); ok(last.st === 429, 'เสนอตัวใหม่เกินจำนวนต่อวัน'); }
  // ── หน้าเว็บ ──
  const PV = require('../tools/price-vote.js'), AP = require('../tools/ask-page.js'), K = require('../tools/knowledge.js'), path = require('node:path');
  new vm.Script(AP.JS); const page = '<html><head></head><body><div id="summary"></div><section id="sec1"></section></body></html>', h = PV.inject(page, 'PTT', '฿30.00');
  ok(h.indexOf('id="summary"') < h.indexOf('id="pv"') && h.indexOf('id="pv"') < h.indexOf('id="sec1"'), 'โหวตอยู่ใต้กล่องสรุป'); ok(PV.inject(page.replace('id="summary"', ''), 'PTT', '฿30.00').indexOf('id="pv"') < 0 && PV.inject(page, 'PTT', '') === page, 'ไม่มีสรุปหรือราคา = ไม่มีโหวต');
  for (const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
  const kn = K.load(path.join(__dirname, '../knowledge')), ps = K.catPages(kn, {}, null, 'assets/k.js'), hub = K.hubPage(kn).body; ok(kn.guides.every((g) => /^[a-z0-9-]{2,30}$/.test(g.slug)) && ps.every((p) => /id="kfin"/.test(p.body)) && !/id="kfin"/.test(K.catPages(kn)[0].body), 'ปุ่มอ่านจบ');
  for (const b of [ps[0].body, hub]) for (const m of b.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]); ok((hub.match(/data-l="/g) || []).length === kn.guides.length, 'หน้ารวมรู้จักทุกบท');
};
