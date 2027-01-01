'use strict';
// push-test.js — แจ้งเตือนราคาปิด (src/push.js) · เรียกจาก test/daily-test.js · ไม่แตะเน็ตเวิร์ก
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
module.exports = async ({ ok, eq, mem, L }) => {
  const W = await import('../src/push.js'), day = 864e5, CU = { name: 'ECDH', namedCurve: 'P-256' };
  // ── เข้ารหัสตามตัวอย่างใน RFC 8291 ภาคผนวก A ──
  { const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', b = W.unb(pub), jwk = { kty: 'EC', crv: 'P-256', x: W.b64u(b.slice(1, 33)), y: W.b64u(b.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
    const pair = { privateKey: await crypto.subtle.importKey('jwk', jwk, CU, true, ['deriveBits']), publicKey: await crypto.subtle.importKey('raw', b, CU, true, []) };
    const r = await W.seal('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { pair, salt: W.unb('DGv6ra1nlYgDCS1FRnbzlw') });
    ok(W.b64u(r) === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'เข้ารหัสตรงกับ RFC 8291'); }
  // ── กุญแจและลายเซ็น ──
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  { const [a, b, c] = (await W.token(jwk, 'https://fcm.googleapis.com', 1e12)).split('.'), o = JSON.parse(Buffer.from(b, 'base64url'));
    ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, W.unb(c), new TextEncoder().encode(a + '.' + b)) && o.aud === 'https://fcm.googleapis.com' && o.exp - 1e9 <= 86400 && o.sub === 'https://gaohoon.com', 'ลายเซ็น VAPID ถูกต้อง อายุไม่เกินวัน ไม่มีอีเมล');
    ok(W.b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) === W.publicKey(jwk), 'กุญแจสาธารณะ'); }
  // ── เทียบราคา ──
  const px = (o) => new Map(Object.entries(o).map(([s, v]) => [s, ['TH', v]])), j = (w, o) => W.judge(w, px(o));
  let w = { PTT: [30, 40, 0, 0] }, r = j(w, { PTT: 31 }); ok(!r.hits.length && r.w.PTT[2] === 0, 'ยังไม่ถึงไม่เตือน');
  r = j(r.w, { PTT: 30 }); ok(r.hits.length === 1 && r.hits[0].k === 'lo' && r.hits[0].t === 30, 'เท่ากับราคาที่ตั้ง = ถึง'); ok(!j(r.w, { PTT: 29 }).hits.length, 'ไม่เตือนซ้ำทุกวัน');
  r = j(j(r.w, { PTT: 32 }).w, { PTT: 29.5 }); ok(r.hits.length === 1, 'ออกไปแล้วกลับมาใหม่เตือนอีก'); ok(j(r.w, { PTT: 41 }).hits[0].k === 'hi', 'ขึ้นถึง');
  ok(!j({ X: [30, 0, 0, 0] }, {}).hits.length && !j({ X: [30, 0, 0, 0] }, { X: null }).hits.length, 'ไม่มีราคา = ไม่เดา'); ok(j({ X: [30, 0, 0, 100] }, { X: 25 }).hits[0].odd === 1, 'ราคาเปลี่ยนเกินครึ่งบอกว่าอาจแตกหุ้น');
  // ราคาในรายงานถูกค้างไว้ (price-flags.json): เทียบกับราคาตลาดที่เห็นจริง ยกเว้นที่สงสัยแตกหุ้นหรือไม่มีราคา
  { const DP = require('../tools/daily-pages.js'), x = (s, mk, v, date) => ({ s, n: s, mk, px: v, date }), last = { US: '2026-12-31', TH: '2026-12-30' }, fl = [{ symbol: 'FCX', reason: 'mos-sign-flip', marketPrice: 56.3 }, { symbol: 'KTOS', reason: 'patch-rejected', marketPrice: 31.8 }, { symbol: 'SPLT', reason: 'suspect-split-or-data', marketPrice: 10 }, { symbol: 'GONE', reason: 'fetch-failed', marketPrice: null }, { symbol: 'OUT', reason: 'mos-sign-flip', marketPrice: 1 }];
    const d = DP.myData([x('FCX', 'US', 50.03, last.US), x('KTOS', 'US', 32.87, '2026-12-29'), x('SPLT', 'US', 100, last.US), x('GONE', 'US', 9, last.US), x('NVDA', 'US', 190, last.US), x('SLOW', 'TH', 5, '2026-12-28')], last, null, fl);
    eq(d.q, { FCX: [56.3, last.US], KTOS: [31.8, last.US], SPLT: 0, GONE: 0, SLOW: [5, '2026-12-28'] }, 'ราคาที่ใช้เทียบ'); ok(!('q' in DP.myData([x('NVDA', 'US', 190, last.US)], last, null, fl)), 'ไม่มีหุ้นที่ค้าง = ไม่มีช่องเพิ่ม');
    const g = W.judge({ FCX: [0, 53.16, 0, 50], KTOS: [32.34, 0, 0, 33], SPLT: [60, 0, 0, 100], GONE: [10, 0, 0, 11], SLOW: [5, 0, 0, 6] }, W.prices(d)); eq(g.hits.map((h) => [h.s, h.px]), [['FCX', 56.3], ['KTOS', 31.8], ['SLOW', 5]], 'หุ้นที่ราคาวิ่งแรงยังเตือน'); eq(g.w.SPLT, [60, 0, 0, 100], 'สงสัยแตกหุ้น = ไม่เตือนและไม่จำ');
    ok(/วันที่ 28 ธ\.ค\./.test(W.message([g.hits[2]], last).notification.body) && /\$56\.30 วันที่ 31 ธ\.ค\./.test(W.message([g.hits[0]], last).notification.body), 'วันที่ในข้อความเป็นของราคาตัวนั้น'); }
  // ── ข้อความ ──
  const H = (s, k, t, p, m = 'TH') => ({ s, k, t, px: p, m }), m1 = W.message([H('PTT', 'lo', 30, 29.75)], { TH: '2026-12-30' }).notification;
  eq([m1.title, m1.body, m1.navigate], ['PTT ลงถึง ฿30.00 แล้ว', 'ราคาปิด ฿29.75 วันที่ 30 ธ.ค.', 'https://gaohoon.com/PTT'], 'ข้อความหุ้นตัวเดียว');
  const m9 = W.message(Array.from({ length: 50 }, (_, i) => H('ABCDEFGH' + i, 'hi', 123456789, 123456789.12, 'US')), {}); ok(/50 ตัว/.test(m9.notification.title) && /และอีก 45 ตัว/.test(m9.notification.body) && Buffer.byteLength(JSON.stringify(m9)) < 3900, 'หลายตัวรวมเป็นข้อความเดียวและไม่เกินขนาดที่ส่งได้');
  ok(m9.web_push === 8030, 'รูปแบบของ Safari');
  // ── ที่เก็บและ API ──
  const ua = await crypto.subtle.generateKey(CU, true, ['deriveBits']), p = W.b64u(await crypto.subtle.exportKey('raw', ua.publicKey)), a = W.b64u(crypto.getRandomValues(new Uint8Array(16))), E = (i) => 'https://fcm.googleapis.com/fcm/send/' + i;
  const store = () => { const s = mem(); s.delete = async (k) => s.m.delete(k); s.list = async ({ prefix, limit, startAfter }) => new Map([...s.m].filter(([k]) => k.startsWith(prefix) && (!startAfter || k > startAfter)).sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])); return s; };
  let t = Date.UTC(2027, 0, 1, 12), st = store(), S = new W.PushStore(st, () => t), sent = [], code = 201; const f = async (u, o) => { sent.push([u, o]); return { status: typeof code === 'function' ? code(u) : code }; }, opt = { fetch: f };
  const D = { store: { put: (d, x) => S.put(d, x), drop: (e) => S.drop(e), test: (e) => S.test(e, jwk, opt) }, jwk, trusted: true, limit: async () => true, limitNew: async () => true, takeNew: async () => 'ok', json: (o, i) => new Response(JSON.stringify(o), i) };
  const api = async (m, b, d = {}) => { const q = await W.handlePush(new Request('https://x/api/push', { method: m, body: b === undefined ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }), { ...D, ...d }); return { status: q.status, ...(await q.json()) }; };
  const good = { e: E(1), p, a, w: [['PTT', 30, 0], ['NVDA', 0, 200]] };
  eq(await api('GET'), { status: 200, k: W.publicKey(jwk) }, 'ให้เฉพาะกุญแจสาธารณะ'); ok((await api('PUT', good)).ok && st.m.size === 2 && st.m.alarm === Date.UTC(2027, 0, 2, 1), 'เปิดแจ้งเตือน: ตั้งรอบ 8 โมงเช้าไทย');
  const row = [...st.m].find(([k]) => k.startsWith('d:'))[1]; eq([Object.keys(row).sort().join(), Object.keys(row.w).join()], ['a,at,e,p,w', 'PTT,NVDA'], 'เก็บแค่ที่อยู่รับข้อความ หุ้น และราคาที่ตั้ง');
  for (const b of ['{', { ...good, e: 'http://fcm.googleapis.com/x' }, { ...good, e: 'https://evil.com/x' }, { ...good, e: 'https://fcm.googleapis.com.evil.com/x' }, { ...good, e: 'https://a@fcm.googleapis.com/x' }, { ...good, e: 'https://fcm.googleapis.com:8443/x' }, { ...good, p: 'x' }, { ...good, a: '' }, { ...good, w: [['ptt', 1, 0]] }, { ...good, w: [['PTT', 0, 0]] }, { ...good, w: [['PTT', -1, 0]] }, { ...good, w: Array(51).fill(['PTT', 1, 0]) }, { ...good, w: 'x' }, {}]) ok((await api('PUT', b)).status === 400, 'คำขอผิดรูป ' + JSON.stringify(b).slice(0, 60));
  ok((await api('PUT', 'x'.repeat(6001))).status === 413 && (await api('PATCH')).status === 405 && (await api('GET', undefined, { trusted: false })).status === 403 && (await api('GET', undefined, { limit: async () => false })).status === 429 && (await api('PUT', good, { jwk: null })).status === 503, 'ด่านหน้า');
  for (const h of ['web.push.apple.com/Q', 'updates.push.services.mozilla.com/wpush/v2/x', 'sg2p.notify.windows.com/w/?token=x']) ok((await api('PUT', { ...good, e: 'https://' + h })).ok, h); for (const h of ['web.push.apple.com/Q', 'updates.push.services.mozilla.com/wpush/v2/x', 'sg2p.notify.windows.com/w/?token=x']) await api('DELETE', { e: 'https://' + h });
  ok(st.m.get('push').n === 1, 'นับเครื่องตรง');
  // รอบเช้า
  const data = (o) => async () => ({ d: { TH: '2027-01-04', US: '2027-01-01' }, s: Object.entries(o).map(([s, v]) => [s, s, s === 'NVDA' ? 'US' : 'TH', v]) });
  ok(await S.alarm(data({ PTT: 31, NVDA: 190 }), jwk, opt) && !sent.length, 'ยังไม่ถึงไม่ส่ง'); t += day;
  code = 500; await S.alarm(data({ PTT: 29, NVDA: 201 }), jwk, opt); ok(sent.length === 1 && st.m.get([...st.m.keys()].find((k) => k.startsWith('d:'))).w.PTT[2] === 0, 'ส่งไม่ผ่าน = ไม่จำว่าเตือนแล้ว');
  code = 201; t += day; await S.alarm(data({ PTT: 29, NVDA: 201 }), jwk, opt); ok(sent.length === 2, 'วันต่อมาลองใหม่'); const o = sent[1][1]; ok(o.headers['content-encoding'] === 'aes128gcm' && /^vapid t=.+, k=B/.test(o.headers.authorization) && !Buffer.from(o.body).toString().includes('PTT'), 'ข้อความเข้ารหัสแล้ว');
  { // เครื่องผู้ใช้เปิดอ่านได้จริง
    const b = o.body, as = b.slice(21, 86), hk = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8)), T = (s) => Buffer.from(s);
    const ikm = await hk(W.unb(a), new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', as, CU, false, []) }, ua.privateKey, 256)), Buffer.concat([T('WebPush: info\0'), W.unb(p), as]), 32);
    const key = await crypto.subtle.importKey('raw', await hk(b.slice(0, 16), ikm, T('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), x = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(b.slice(0, 16), ikm, T('Content-Encoding: nonce\0'), 12) }, key, b.slice(86)));
    const msg = JSON.parse(Buffer.from(x.slice(0, -1)).toString()); ok(/2 ตัว/.test(msg.notification.title) && /PTT ลงถึง ฿30.00/.test(msg.notification.body) && /NVDA ขึ้นถึง \$200.00/.test(msg.notification.body), 'เปิดอ่านข้อความได้'); }
  t += day; await S.alarm(data({ PTT: 28, NVDA: 205 }), jwk, opt); ok(sent.length === 2 && st.m.alarm === W.nextRun(t), 'วันถัดไปไม่ส่งซ้ำ');
  await api('PUT', good); t += day; await S.alarm(data({ PTT: 28, NVDA: 205 }), jwk, opt); ok(sent.length === 2, 'ส่งรายการเดิมซ้ำไม่ทำให้เตือนใหม่'); await api('PUT', { ...good, w: [['PTT', 28.5, 0]] }); await S.alarm(data({ PTT: 28 }), jwk, opt); ok(sent.length === 3, 'เปลี่ยนราคาที่รอแล้วเตือนตามราคาใหม่');
  // ราคาขึ้นเว็บสาย: ตรวจทุกชั่วโมง 08:00-13:00 น. ไทย ราคาเท่าเดิมไม่อ่านทุกเครื่อง ไม่ส่งซ้ำ ส่งไม่ผ่านลองใหม่ชั่วโมงหน้า
  eq([0, 1, 1.5, 5.9, 6, 12].map((h) => new Date(W.nextRun(Date.UTC(2027, 0, 5, 0) + h * 36e5)).toISOString().slice(8, 13)), ['05T01', '05T02', '05T02', '05T06', '06T01', '06T01'], 'รอบตรวจ');
  { let u = Date.UTC(2027, 0, 5, 1), scans = 0, got = [], st2 = 201; const s2 = store(), list = s2.list, Q = new W.PushStore(s2, () => u), o2 = { fetch: async (x) => { got.push(x); return { status: st2 }; } }, run = (o) => Q.alarm(data(o), jwk, o2);
    s2.list = async (x) => { scans++; return list(x); }; await Q.put({ e: E(1), p, a, pass: 1 }, [['PTT', 40, 0]]); await run({ PTT: 45 }); eq([got.length, s2.m.alarm], [0, Date.UTC(2027, 0, 5, 2)], 'ราคาใหม่ยังไม่ขึ้นเว็บ: ตรวจอีกในหนึ่งชั่วโมง');
    u += 36e5; await run({ PTT: 45 }); ok(scans === 1 && s2.m.alarm === u + 36e5, 'ราคาเท่าเดิม = ไม่อ่านทุกเครื่องซ้ำ'); u += 36e5; await run({ PTT: 39 }); ok(got.length === 1 && scans === 2, 'ราคาขึ้นเว็บสาย เตือนในเช้าเดียวกัน');
    u += 36e5; await run({ PTT: 39 }); u += 36e5; await run({ PTT: 38 }); ok(got.length === 1, 'ชั่วโมงต่อมาไม่ส่งซ้ำ');
    await Q.put({ e: E(1), p, a, pass: 1 }, [['PTT', 38.5, 0]]); u += 36e5; st2 = 500; await run({ PTT: 38 }); u += 19 * 36e5; st2 = 201; await run({ PTT: 38 }); eq([got.length, s2.m.alarm], [3, u + 36e5], 'ราคาที่รอเปลี่ยน หรือส่งไม่ผ่าน = ตรวจใหม่แม้ราคาเท่าเดิม');
    u += 36e5; await run({ PTT: 38 }); ok(got.length === 3 && !s2.m.get('push').redo, 'สำเร็จแล้วหยุด');
    // ล้มหลังส่งสำเร็จ แล้วเริ่มรอบใหม่
    const put = s2.put; let sentOnce = 0; s2.put = async (k, v) => { if (sentOnce && k === 'push') { sentOnce = 0; throw new Error('crash'); } return put(k, v); }; await Q.put({ e: E(1), p, a, pass: 1 }, [['PTT', 37, 0]]); const o3 = { fetch: async (x) => { got.push(x); sentOnce = 1; return { status: 201 }; } };
    await Q.alarm(data({ PTT: 36 }), jwk, o3).catch(() => {}); u += 36e5; await Q.alarm(data({ PTT: 36 }), jwk, o2); ok(got.length === 4, 'ล้มหลังส่งแล้ว เริ่มใหม่ไม่ส่งซ้ำ'); }
  // แก้ราคาที่รอฝั่งเดียว: ฝั่งที่เตือนไปแล้วและไม่ได้แก้ต้องไม่เตือนซ้ำ
  { const s3 = store(), Q = new W.PushStore(s3, () => t), got = [], o3 = { fetch: async (x) => { got.push(x); return { status: 201 }; } }, dev = { e: E(1), p, a, pass: 1 }, run = (v) => Q.alarm(data({ PTT: v }), jwk, o3);
    await Q.put(dev, [['PTT', 30, 40]]); await run(29); await Q.put(dev, [['PTT', 30, 45]]); await run(29); ok(got.length === 1, 'แก้ฝั่งขึ้น ฝั่งลงไม่เตือนซ้ำ'); await run(45); await Q.put(dev, [['PTT', 20, 45]]); await run(46); ok(got.length === 2, 'แก้ฝั่งลง ฝั่งขึ้นไม่เตือนซ้ำ');
    await Q.put(dev, [['PTT', 20, 45.5]]); await run(46); ok(got.length === 3, 'แก้ฝั่งที่ถึงแล้ว = เตือนตามราคาใหม่'); }
  // ทดสอบส่ง
  eq([await S.test(E(1), jwk, opt), (await api('POST', { e: E(9) })).status], ['ok', 404], 'ลองส่ง'); for (let i = 0; i < 4; i++) await S.test(E(1), jwk, opt); ok((await api('POST', { e: E(1) })).status === 429, 'ลองส่งจำกัดต่อวัน');
  // หลายเครื่อง: แบ่งรอบ ครบทุกเครื่อง เครื่องที่เลิกรับถูกลบ
  for (let i = 2; i <= 45; i++) ok((await api('PUT', { ...good, e: E(i) })).ok, 'เครื่อง ' + i); sent = []; code = (u) => (u.endsWith('/7') ? 410 : 201); let runs = 0; do { await S.alarm(data({ PTT: 20, NVDA: 1 }), jwk, opt); runs++; } while (st.m.alarm === t + 1000 && runs < 9);
  ok(runs === 3 && new Set(sent.map((x) => x[0])).size === 44 && st.m.get('push').n === 44 && st.m.get('push').cur === '', `แบ่งรอบครบทุกเครื่อง (${runs} ${sent.length})`);
  { const keep = st.m.get('push'); st.m.set('push', { ...keep, n: W.MAX_DEV }); ok((await api('PUT', { ...good, e: E('new') })).error === 'full' && (await api('PUT', good)).ok, 'เต็มแล้วไม่รับเครื่องใหม่ แต่เครื่องเดิมแก้ได้'); st.m.set('push', keep); }
  await S.alarm(async () => { throw new Error('x'); }, jwk, opt).catch(() => {}); ok(st.m.alarm === t + 36e5, 'อ่านราคาไม่ได้ = ลองใหม่ในหนึ่งชั่วโมง');
  t += W.KEEP_MS + day; for (let i = 0; i < 4 && st.m.size; i++) await S.alarm(data({}), jwk, opt); ok(st.m.size === 0 && st.m.alarm === null, 'ไม่ถูกใช้ 12 เดือนลบหมด');
  ok(await S.alarm(data({}), jwk, opt) === false && st.m.size === 0, 'object อื่นของ Lists ไม่ถูกแตะ'); await api('PUT', good); await api('DELETE', { e: E(1) }, { jwk: null }); ok(st.m.size === 0, 'ปิดแล้วลบทันที ถึงระบบส่งปิดอยู่');
  { const s = store(), G = new L.ListStore(s, () => t); await G.create(['A']); ok(await new W.PushStore(s, () => t).alarm(data({}), jwk, opt) === false && s.m.has('list'), 'รายการของรหัส sync ไม่ใช่ที่เก็บแจ้งเตือน'); }
  // เครือข่ายเดียวเปิดเครื่องใหม่ได้วันละจำกัด เครื่องเดิมแก้ได้เสมอ และไม่กินโควตารหัส sync
  { const s4 = store(), Q = new W.PushStore(s4, () => t), Z = new L.ListStore(mem(), () => t), net = (ip) => ({ store: { put: (d, x) => Q.put(d, x) }, takeNew: () => Z.take(ip, undefined, 'push') }), far = (i, ip) => api('PUT', { e: E('z' + i), p, a, w: [['PTT', 1, 0]] }, net(ip));
    let good1 = 0; for (let i = 0; i < 40; i++) good1 += (await far(i, '9.9.9.9')).status === 200; ok(good1 === L.MAX_NEW_PUSH && s4.m.get('push').n === good1, 'เครือข่ายเดียวแย่งที่ทั้งหมดไม่ได้'); eq(await far(99, '9.9.9.9'), { status: 429, error: 'full' }, 'เกินโควตาต่อเครือข่าย');
    ok((await far(0, '9.9.9.9')).ok && (await far('b', '8.8.8.8')).ok, 'เครื่องเดิมแก้ได้ คนอื่นยังเปิดได้'); eq([await Z.take('9.9.9.9'), (await Z.st.get('quota')).n], ['ok', 1], 'ไม่กินโควตารหัส sync'); ok(!JSON.stringify([...Z.st.m]).includes('9.9.9.9'), 'ไม่เก็บ IP ตรง ๆ'); }
  // ── ตัวรับและนโยบาย ──
  const src = (x) => fs.readFileSync(path.join(__dirname, '..', x), 'utf8'), sw = src('_template/sw.js'); new vm.Script(sw); ok(!/addEventListener\(\s*'fetch'|caches\./.test(sw), 'ตัวรับแจ้งเตือนต้องไม่ดักหน้าเว็บ'); ok(!/"d"\s*:|VAPID_KEY\s*=/.test(src('src/push.js') + src('wrangler.toml')), 'ไม่มีกุญแจลับในโค้ด');
  const pv = require('../tools/privacy-page.js').page({ email: 'a@b.c', brand: 'X' }).body; ok(/<h2>แจ้งเตือนราคาปิด<\/h2>/.test(pv) && /เซิร์ฟเวอร์ต้องอ่านได้/.test(pv) && W.KEEP_MS === 365 * day && /12 เดือนจะถูกลบอัตโนมัติ/.test(pv), 'แจ้งเตือนอยู่ในนโยบาย'); ok(new RegExp('เปิดแจ้งเตือนในเครื่องใหม่ได้วันละไม่เกิน ' + L.MAX_NEW_PUSH + ' เครื่อง').test(pv), 'โควตาเปิดแจ้งเตือนต่อเครือข่ายอยู่ในนโยบาย');
};
