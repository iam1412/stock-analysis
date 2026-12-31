'use strict';

/**
 * make-og-atlas.js — เตรียมฉากหมวดธุรกิจและตัวอักษรของรูปแชร์รายหุ้น ด้วย Chrome แล้วเก็บลง tools/og-atlas.bin
 *
 * รันมือบนเครื่องที่มี Chrome เมื่อเปลี่ยนฉากใน tools/share-art/scene/ เปลี่ยนแบบ หรือเพิ่ม/แก้ชื่อหมวดใน tags-vocab.json:  node tools/make-og-atlas.js
 * แล้วเพิ่ม GEN ใน tools/og-image.js · ตอน build ไม่ใช้ Chrome (หุ้นใหม่ได้รูปเองทันที) · หน้าตาตามแบบของ Images Mother (SCENE_CSS ใน make-share-cards.js)
 */
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), cp = require('child_process');
const J = require('./jpeg-lite.js'), SC = require('./share-cards.js'), { W, H, FILE } = require('./og-image.js');
const ROOT = path.join(__dirname, '..'), Q = 74;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'tags-vocab.json'), 'utf8')).categories.map((c) => [c.slug, c.label]);
const b64 = (p) => fs.readFileSync(p).toString('base64');
const font = (sub) => `new FontFace('S','url(data:font/woff2;base64,${b64(path.join(ROOT, 'fonts', `sarabun-v17-${sub}-800.woff2`))})',{weight:'800',unicodeRange:'${sub === 'thai' ? 'U+0E00-0E7F' : 'U+0000-00FF,U+2000-206F'}'})`;
const sceneKey = (slug) => (slug ? (SC.SCENES['group-' + slug] ? 'group-' + slug : 'group-investment-markets') : 'home');

const page = (scenes, texts) => `<!DOCTYPE html><meta charset="utf-8"><script>
window.done = (async () => {
  for (const f of [${font('thai')},${font('latin')}]) { await f.load(); document.fonts.add(f); }
  const str = (o) => { let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return btoa(s); };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.textBaseline = 'alphabetic'; return g; };
  const img = async (u) => { const i = new Image(); await new Promise((r, no) => { i.onload = r; i.onerror = () => no(new Error('เปิดรูปไม่ได้')); i.src = u; }); return i; }, icon = await img('data:image/svg+xml;base64,${b64(path.join(ROOT, 'static/icon.svg'))}'), out = { scene: {}, text: {} };
  for (const [k, u] of ${JSON.stringify(scenes)}) {
    const g = mk(${W}, ${H}), i = await img('data:image/jpeg;base64,' + u); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, ${W}, ${H});
    const l = g.createLinearGradient(0, ${H}, 0, 0); for (const [p, a] of [[0, 1], [.14, .9], [.3, .72], [.46, .42], [.6, 0]]) l.addColorStop(p, 'rgba(12,15,20,' + a + ')'); g.fillStyle = l; g.fillRect(0, 0, ${W}, ${H});
    g.font = '800 23px S'; const tw = g.measureText('gaohoon.com').width, bw = 9 + 28 + 8 + tw + 14, x = (${W} - bw) / 2; g.fillStyle = '#0f1720e6'; g.beginPath(); g.roundRect(x, 16, bw, 40, 9); g.fill(); g.drawImage(icon, x + 9, 21, 28, 28); g.fillStyle = '#fff'; g.fillText('gaohoon.com', x + 45, 43);
    const d = g.getImageData(0, 0, ${W}, ${H}).data, o = new Uint8Array(${W * H * 3}); for (let i = 0, j = 0; i < d.length; i += 4) { o[j++] = d[i]; o[j++] = d[i + 1]; o[j++] = d[i + 2]; } out.scene[k] = str(o);
  }
  for (const [k, s, px] of ${JSON.stringify(texts)}) {   // เผื่อซ้าย 4 จุด เพราะบางตัวล้ำขอบ
    const m = mk(2, 2); m.font = '800 ' + px + 'px S'; const adv = m.measureText(s).width, w = Math.ceil(adv) + 8, base = Math.ceil(px * 1.15), h = base + Math.ceil(px * .4), g = mk(w, h); g.font = m.font; g.fillStyle = '#fff'; g.fillText(s, 4, base);
    const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3]; out.text[k] = { d: str(o), w, h, adv: Math.round(adv * 10) / 10, base };
  }
  return JSON.stringify(out);
})();
</script>`;
const run = async (html) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-')), file = path.join(dir, 'a.html'), port = 9800 + Math.floor(Math.random() * 500); fs.writeFileSync(file, html);
  const ch = cp.spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(dir, 'p'), '--no-first-run', 'file://' + file], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 75 && !t; i++) { await new Promise((r) => setTimeout(r, 200)); t = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json(), () => []).then((l) => l.find((x) => x.url.startsWith('file:'))); }
    if (!t) throw new Error('เปิด Chrome ไม่ได้');
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
    let id = 0; const ev = (expression, ms) => new Promise((res) => { const k = ++id, end = (v) => { clearTimeout(tm); ws.removeEventListener('message', on); res(v); }, tm = setTimeout(() => end(null), ms), on = (m) => { const d = JSON.parse(m.data); if (d.id === k) end(d); }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    let up; for (let i = 0; i < 50 && !up; i++) { up = (await ev('!!window.done', 1000))?.result?.result?.value; if (!up) await new Promise((r) => setTimeout(r, 100)); }   // หน้ากำลังโหลด: คำสั่งที่ส่งก่อนหน้าเปิดเสร็จจะหาย
    const n = (await ev('window.done.then((x) => (window.out = x).length)', 40000))?.result?.result?.value; if (!n) throw new Error('Chrome ไม่คืนภาพ');
    let out = ''; while (out.length < n) { const p = (await ev(`window.out.slice(${out.length}, ${out.length + 1e6})`, 10000))?.result?.result?.value; if (!p) throw new Error('รับภาพจาก Chrome ไม่ครบ'); out += p; }   // ก้อนใหญ่กว่านี้ WebSocket ของ Node ไม่ส่งต่อ
    ws.close(); return JSON.parse(out);
  } finally { ch.kill(); await new Promise((r) => setTimeout(r, 300)); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
};

(async () => {
  const keys = ['', ...cats.map(([s]) => s)], src = (k) => [k, b64(SC.sceneFile(sceneKey(k)))];
  const texts = [['m TH', 'หุ้นไทย', 27], ['m US', 'หุ้นสหรัฐ', 27], ['m ', 'รายงานหุ้น', 27], ['c ', 'รายงานวิเคราะห์หุ้น', 27], ...cats.map(([s, l]) => ['c ' + s, l, 27]), ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.&'].map((c) => ['g ' + c, c, 108])];
  const parts = []; for (let i = 0; i < keys.length; i += 7) parts.push(await run(page(keys.slice(i, i + 7).map(src), i ? [] : texts)));
  const meta = { q: Q, scene: {}, text: {} }, blobs = []; let at = 0;
  const add = (b) => { const z = zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 22 } }); blobs.push(z); at += z.length; return [at - z.length, z.length]; };
  for (const p of parts) for (const [k, d] of Object.entries(p.scene)) {
    const co = J.analyse(Buffer.from(d, 'base64'), W, H, J.quant(Q)), n = co.length, b = Buffer.alloc(n * 2), blocks = n / 64;
    for (let f = 0, i = 0; f < 64; f++) for (let j = 0; j < blocks; j++, i++) { b[i] = co[j * 64 + f] & 255; b[n + i] = (co[j * 64 + f] >> 8) & 255; }
    meta.scene[k] = [...add(b), SC.SCENES[sceneKey(k)][0]];
  }
  for (const [k, t] of Object.entries(parts[0].text)) meta.text[k] = [...add(Buffer.from(t.d, 'base64')), t.w, t.h, t.adv, t.base];
  const j = Buffer.from(JSON.stringify(meta)), n = Buffer.alloc(4); n.writeUInt32BE(j.length); fs.writeFileSync(FILE, Buffer.concat([n, j, ...blobs]));
  console.log('og-atlas.bin', Object.keys(meta.scene).length, 'ฉาก', Object.keys(meta.text).length, 'ข้อความ', Math.round(fs.statSync(FILE).size / 1024), 'KB');
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
