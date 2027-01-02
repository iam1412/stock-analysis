'use strict';
// app-test.js — ติดตั้งเป็นแอป + หน้าแรกจากเครื่อง (_template/sw.js, _template/app.js, tools/site-app.js) · docs/app.md
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), APP = require('../tools/site-app.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.error('✗ ' + m); } }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ได้ ${JSON.stringify(a)} ต้องการ ${JSON.stringify(b)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), page = (id) => `<html><head><meta name="gh-build" content="${id}"></head>${id}</html>`;

/** เบราว์เซอร์จำลอง · net(path) → Response หรือ throw · เวลารอย่อเหลือ 30/90 ms */
function world(net) {
  const on = {}, store = new Map(), sent = [], asked = []; let now = 1e12;
  const box = { match: async (k) => { const r = store.get(typeof k === 'string' ? k : k.url); return r && r.clone(); }, put: async (k, r) => void store.set(k, r) };
  const x = { URL, Response, Headers, Promise, setTimeout, clearTimeout, atob, Uint8Array, Date: { now: () => now }, caches: { open: async () => box, keys: async () => ['home-v0', 'home-v1'], delete: async (k) => void sent.push(['drop', k]) },
    fetch: async (q) => { const p = typeof q === 'string' ? q : new URL(q.url).pathname; asked.push(p); return net(p); } };
  x.self = { location: { origin: 'https://gaohoon.com' }, addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, registration: { navigationPreload: { enable: async () => void sent.push(['preload']) } }, clients: { claim: async () => {}, get: async (id) => ({ postMessage: (m) => sent.push([id, m.t]) }) } };
  vm.createContext(x); vm.runInContext(src('_template/sw.js').replace('WAIT = 600, OLD_WAIT = 3000', 'WAIT = 30, OLD_WAIT = 90'), x);
  const go = async (url, o = {}) => {
    const jobs = []; let out; const u = new URL(url, 'https://gaohoon.com');
    on.fetch({ request: { url: u.href, method: o.method || 'GET', mode: o.mode || 'navigate' }, preloadResponse: Promise.resolve(o.pre), resultingClientId: o.id || 'c', clientId: o.id || 'c', respondWith: (p) => { out = p; }, waitUntil: (p) => jobs.push(p) });
    const t = Date.now(), r = out && await out.catch((e) => ({ fail: String(e) })), ms = Date.now() - t; return { r, ms, text: r && r.text ? await r.text() : null, done: async () => { await Promise.all(jobs); await sleep(0); } };
  };
  return { on, store, sent, asked, go, tick: (ms) => { now += ms; } };
}
(async () => {
  const late = (ms, f) => sleep(ms).then(f), html = (t, o = {}) => new Response(t, { headers: { 'content-type': 'text/html' }, ...o });
  let id = 'a1', wait = 0, down = false, partBad = false; const net = async (p) => { if (wait) await sleep(wait); if (down) throw new TypeError('offline'); if (p === '/') return html(page(id)); if (partBad && p === '/data/cards.json') return html('', { status: 500 }); return html(p + ':' + id); };
  const w = world(net), HOME = ['/', '/data/cards.json', '/static/icon.svg', '/static/site/home.js'], keys = () => [...w.store.keys()].sort();
  let g = await w.go('/'); await g.done(); eq([g.text, keys()], [page('a1'), HOME], 'ครั้งแรก: ได้จากเว็บ และเก็บครบชุด');
  w.asked.length = 0; g = await w.go('/'); await g.done(); eq([g.text, w.asked], [page('a1'), ['/']], 'รุ่นเดิม: ไม่โหลดไฟล์คู่ซ้ำ');
  w.tick(6e4); id = 'b2'; g = await w.go('/'); await g.done(); eq([g.text, w.store.get('/static/site/home.js') && await w.store.get('/static/site/home.js').clone().text(), w.sent], [page('b2'), '/static/site/home.js:b2', []], 'เว็บตอบทัน: ได้ของใหม่ทันที เก็บชุดใหม่ ไม่ส่งข้อความ');
  // เน็ตช้า
  w.tick(6e4); id = 'c3'; wait = 120; g = await w.go('/', { id: 's1' }); eq(g.text, page('b2'), 'ช้า: แสดงของในเครื่องก่อน'); ok(g.ms < 100, 'ไม่รอจนเว็บตอบ ' + g.ms);
  const js = await w.go('/static/site/home.js', { id: 's1', mode: 'no-cors' }); eq(js.text, '/static/site/home.js:b2', 'หน้าเก่าได้สคริปต์ชุดเดียวกัน'); await g.done(); eq(w.sent.splice(0), [['s1', 'new']], 'ของใหม่มาทีหลัง = บอกหน้า');
  g = await w.go('/', { id: 's2' }); eq(g.text, page('c3'), 'โหลดซ้ำทันที = ได้ของที่เพิ่งเก็บ ไม่รอเว็บ'); await g.done(); eq(w.sent.splice(0), [['s2', 'same']], 'รุ่นเดียวกัน = ไม่วนโหลด');
  w.tick(4 * 864e5); wait = 60; id = 'd4'; g = await w.go('/'); await g.done(); eq(g.text, page('d4'), 'ของเก่าเกิน 3 วัน: รอเว็บนานขึ้น');
  // ไฟล์คู่โหลดไม่ได้ = เก็บชุดเดิมไว้
  wait = 0; w.tick(6e4); id = 'e5'; partBad = true; g = await w.go('/'); await g.done(); eq([g.text, buildIn(await w.store.get('/').clone().text())], [page('e5'), 'd4'], 'ไฟล์คู่เสีย: ผู้อ่านได้ของใหม่ แต่ไม่เก็บครึ่งชุด'); partBad = false;
  // ออฟไลน์
  w.sent.length = 0; down = true; g = await w.go('/', { id: 'o1' }); await g.done(); eq([g.text, w.sent], [page('d4'), [['o1', 'off']]], 'ออฟไลน์: หน้าแรกยังเปิดได้และบอกว่าออฟไลน์');
  const back = []; w.on.message({ data: { t: 'how' }, source: { id: 'o1', postMessage: (m) => back.push(m.t) }, waitUntil() {} }); w.on.message({ data: { t: 'how' }, source: { id: 'zz', postMessage: (m) => back.push(m.t) }, waitUntil() {} }); eq(back, ['off'], 'หน้าเปิดช้ากว่าผล = ถามกลับได้');
  eq((await w.go('/data/cards.json', { id: 'x', mode: 'cors' })).text, '/data/cards.json:d4', 'ออฟไลน์: รายชื่อการ์ดจากเครื่อง');
  for (const u of ['/NVDA', '/all/my', '/?utm=1']) { g = await w.go(u); ok(g.r.status === 503 && /ไม่มีอินเทอร์เน็ต/.test(g.text), 'ออฟไลน์ ' + u + ': หน้าบอกว่าออฟไลน์'); }
  down = false; for (const u of ['/NVDA', '/all/my', '/tools/dca', '/?utm=1']) { await (await w.go(u)).done(); } eq(keys(), HOME, 'ไม่เก็บหน้าอื่นเด็ดขาด (ราคาเก่า)');
  w.asked.length = 0; g = await w.go('/PTT', { pre: html('pre') }); eq([g.text, w.asked], ['pre', []], 'ใช้คำขอที่ส่งล่วงหน้า ไม่ขอซ้ำ');
  for (const [u, o] of [['/api/views/PTT', { mode: 'cors' }], ['/static/site/head.js', { mode: 'no-cors' }], ['/all/my', { method: 'POST' }], ['https://other.example/', {}]]) ok((await w.go(u, o)).r === undefined, 'ไม่ดัก ' + u);
  // เว็บล่ม 5xx = ใช้ของในเครื่อง · ไม่มีเลขรุ่น = ไม่เก็บ
  const v = world(async (p) => (p === '/' ? v.next : html(p))); v.next = html(page('z1')); await (await v.go('/')).done(); v.tick(6e4); v.next = html('ล่ม', { status: 502 }); g = await v.go('/'); await g.done(); eq(g.text, page('z1'), 'เว็บตอบ 502: ใช้ของในเครื่อง');
  const k = world(async () => html('<html>ไม่มีเลข</html>')); await (await k.go('/')).done(); eq([...k.store.keys()], [], 'ไม่มีเลขรุ่น = ไม่เก็บ');
  { const m = world(net), jobs = []; id = 'm1'; m.on.message({ data: { t: 'keep' }, waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); eq([...m.store.keys()].sort(), HOME, 'เปิดเว็บครั้งแรก: เก็บตามคำขอของหน้า'); const j = []; m.on.activate({ waitUntil: (p) => j.push(p) }); await Promise.all(j); eq(m.sent, [['preload'], ['drop', 'home-v0']], 'เริ่มทำงาน: ลบชุดรุ่นเก่า'); }

  // ── manifest, เลขรุ่น, ตัวเว็บ ──
  const m = JSON.parse(APP.MANIFEST); eq([m.id, m.start_url, m.scope, m.display], ['/all/my', '/', '/', 'standalone'], 'manifest');
  for (const i of m.icons) { const b = fs.readFileSync(path.join(ROOT, i.src.slice(1))); eq(b.readUInt32BE(16) + 'x' + b.readUInt32BE(20), i.sizes, 'ขนาดไอคอน ' + i.src); if (i.purpose === 'maskable') ok(b[25] === 2 || b[25] === 3 && !b.includes('tRNS'), 'ไอคอนเต็มกรอบต้องไม่โปร่งใส ' + i.src); }
  const s1 = APP.stamp('<head></head>x', ['1']); ok(buildIn(s1) && buildIn(s1) === buildIn(APP.stamp('<head></head>x', ['1'])) && buildIn(s1) !== buildIn(APP.stamp('<head></head>x', ['2'])), 'เลขรุ่นเปลี่ยนเมื่อไฟล์คู่เปลี่ยน');
  new vm.Script(APP.APP); ok(!/prerender/.test(APP.APP) && /eagerness: 'moderate'/.test(APP.APP), 'โหลดล่วงหน้าแบบไม่รันสคริปต์'); ok(!/innerHTML/.test(APP.APP), 'ไม่ประกอบ HTML จากข้อความ'); ok(!/=>|`|\bconst\b|\blet\b/.test(APP.APP), 'เบราว์เซอร์เก่าอ่านได้');
  console.log(bad ? `❌ app-test ไม่ผ่าน ${bad}/${n}` : `✅ app-test ผ่าน ${n} ข้อ`); process.exit(bad ? 1 : 0);
})();
function buildIn(t) { return (/gh-build" content="(\w+)"/.exec(t) || [])[1]; }
