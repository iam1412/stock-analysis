'use strict';

/**
 * make-og-atlas.js — วาดชิ้นส่วนของรูปแชร์ (ตัวอักษร ป้ายหมวด พื้นหลัง) ด้วย Chrome แล้วเก็บลง tools/og-atlas.json
 *
 * รันมือบนเครื่องที่มี Chrome เมื่อเปลี่ยนแบบรูป หรือเพิ่ม/แก้ชื่อหมวดใน tags-vocab.json:  node tools/make-og-atlas.js
 * ตอน build ไม่ใช้ Chrome — tools/og-image.js ประกอบ PNG จากไฟล์นี้ด้วย Node ล้วน (หุ้นใหม่ได้รูปเองทันที)
 */
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'tags-vocab.json'), 'utf8')).categories.map((c) => [c.slug, c.label]);
const font = (sub, w) => `new FontFace('S','url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, 'fonts', `sarabun-v17-${sub}-${w}.woff2`)).toString('base64')})',{weight:'${w}',unicodeRange:'${sub === 'thai' ? 'U+0E00-0E7F' : 'U+0000-00FF,U+2000-206F'}'})`;

const page = `<!DOCTYPE html><meta charset="utf-8"><pre id="o"></pre><script>
(async () => {
  const F = [${['600', '800'].flatMap((w) => ['thai', 'latin'].map((s) => font(s, w))).join(',')}];
  for (const f of F) { await f.load(); document.fonts.add(f); }
  // ค่าขาว 0-255 → 16 ระดับ 2 จุดต่อไบต์
  const grab = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, o = new Uint8Array(c.width * c.height / 2); for (let i = 0; i < o.length; i++) o[i] = (Math.round(d[i * 8] / 17) << 4) | Math.round(d[i * 8 + 4] / 17); let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return { w: c.width, h: c.height, d: btoa(s) }; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w + w % 2; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, h); g.textBaseline = 'alphabetic'; return [c, g]; };
  const text = (g, s, x, y, px, wt, a) => { g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.font = wt + ' ' + px + 'px S'; g.fillText(s, x, y); return g.measureText(s).width; };
  const out = { base: {}, cat: {}, glyph: {} };
  for (const [k, head] of [['TH', 'หุ้นไทย'], ['US', 'หุ้นสหรัฐ'], ['', 'รายงานหุ้น']]) {
    const [c, g] = mk(1200, 630);
    g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(1090, 90, 330, 0, 7); g.fill(); g.beginPath(); g.arc(1090, 90, 200, 0, 7); g.fill();
    text(g, head, 80, 142, 52, 600, .88);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(80, 486, 1040, 2);
    text(g, 'กาวหุ้น', 80, 562, 50, 800, 1);
    const s = 'บทวิเคราะห์ งบย้อนหลัง และความเสี่ยง'; g.font = '600 34px S'; text(g, s, 1120 - g.measureText(s).width, 558, 34, 600, .88);
    out.base[k] = grab(c);
  }
  for (const [slug, label] of ${JSON.stringify(cats)}) { const [c0, g0] = mk(2, 2); g0.font = '600 46px S'; const w = Math.min(1040, Math.ceil(g0.measureText(label).width) + 4), [c, g] = mk(w, 76); text(g, label, 0, 54, 46, 600, .95); out.cat[slug] = grab(c); }
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.&') { const [c0, g0] = mk(2, 2); g0.font = '800 230px S'; const w = Math.ceil(g0.measureText(ch).width), [c, g] = mk(w, 220); text(g, ch, 0, 195, 230, 800, 1); out.glyph[ch] = grab(c); }
  document.getElementById('o').textContent = JSON.stringify(out);
})();
</script>`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
fs.writeFileSync(path.join(dir, 'a.html'), page);
// Chrome บน macOS พิมพ์ผลแล้วไม่ยอมจบเอง ⇒ ตัดที่ 20 วินาทีแล้วใช้ผลที่พิมพ์ออกมา (ไม่ครบ = regex ข้างล่างไม่ตรง → throw)
const dom = String(cp.spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + path.join(dir, 'p'), '--timeout=15000', '--dump-dom', 'file://' + path.join(dir, 'a.html')], { maxBuffer: 1 << 28, timeout: 20000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'] }).stdout);
const m = /<pre id="o">(\{[\s\S]*?\})<\/pre>/.exec(dom);
if (!m) throw new Error('Chrome ไม่คืนภาพ');
const j = JSON.parse(m[1]);
for (const g of Object.values(j)) for (const x of Object.values(g)) x.d = zlib.deflateRawSync(Buffer.from(x.d, 'base64'), { level: 9 }).toString('base64');
fs.writeFileSync(path.join(__dirname, 'og-atlas.json'), JSON.stringify(j) + '\n');
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
console.log('og-atlas.json', Object.keys(j.cat).length, 'หมวด', Object.keys(j.glyph).length, 'ตัวอักษร');
