'use strict';
/**
 * make-share-cards.js — วาดรูปแชร์ของหน้าที่ไม่ใช่รายงานหุ้น ลง static/share/ (รันมือ: npm run share-cards)
 * อ่านรายการจาก build (SHARE_SPECS) · วาดเฉพาะรูปที่ยังไม่มี ลบรูปที่ไม่มีหน้าใช้แล้ว · --all = วาดใหม่ทุกรูป
 */
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const SC = require('./share-cards.js');
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString('base64');
const face = (sub, w) => `@font-face{font-family:S;font-weight:${w};src:url(data:font/woff2;base64,${b64(`fonts/sarabun-v17-${sub}-${w}.woff2`)});unicode-range:${sub === 'thai' ? 'U+0E00-0E7F' : 'U+0000-00FF,U+2000-206F'}}`;
// คำอธิบาย: ตัดบรรทัดที่ช่องว่างเท่านั้น ไม่ผ่ากลางคำไทย
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const CSS = `${['500', '600', '800'].flatMap((w) => ['thai', 'latin'].map((s) => face(s, w))).join('')}
*{box-sizing:border-box;margin:0}body{width:${SC.W}px;height:${SC.H}px;overflow:hidden;font-family:S;color:#fff;background:linear-gradient(125deg,#12141a,#1a2233 52%,#27354f)}
.c{position:absolute;right:-120px;top:-150px;width:620px;height:620px;border-radius:50%;background:rgba(255,255,255,.045)}
.l{position:absolute;left:48px;top:44px;width:452px;height:266px;display:flex;flex-direction:column;justify-content:center}
.k{font-weight:600;font-size:25px;line-height:1.4;color:var(--a)}
h1{font-weight:800;line-height:1.28;text-wrap:balance;margin:12px 0 8px;white-space:pre-line}
.s{font-weight:500;font-size:25px;line-height:1.5;color:#d5dbe7}.s i{font-style:normal;display:inline-block}
.i{position:absolute;right:48px;top:66px;width:232px;height:232px;border-radius:54px;background:#fff;display:grid;place-items:center}.i img{width:192px;height:192px}
.b{position:absolute;left:48px;right:48px;bottom:32px;padding-top:18px;border-top:2px solid rgba(255,255,255,.16);display:flex;align-items:center;gap:12px;font-weight:800;font-size:29px;line-height:1.3}
.b img{width:40px;height:40px}.b span{margin-left:auto;font-weight:600;font-size:25px;color:#d5dbe7}`;
const body = (s) => `<div class="c"></div><div class="l" style="--a:${s.color}"><div class="k">${esc(s.kicker)}</div><h1>${esc(s.title)}</h1><div class="s">${s.sub.split(' ').map((w) => `<i>${esc(w)}</i>`).join(' ')}</div></div><div class="i"><img src="data:image/webp;base64,${b64(`static/img/${s.icon}-v1.webp`)}"></div><div class="b"><img src="data:image/svg+xml;base64,${b64('static/icon.svg')}">กาวหุ้น<span>gaohoon.com</span></div>`;
// ชื่อใหญ่ที่สุดเท่าที่ไม่ล้นช่อง (สูงสุด 3 บรรทัด)
const FIT = `(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));const h=document.querySelector('h1'),l=document.querySelector('.l'),r=document.createRange();r.selectNodeContents(h);let z=62;for(;z>30;z-=2){h.style.fontSize=z+'px';if(l.scrollHeight<=l.clientHeight&&h.scrollWidth<=h.clientWidth&&h.offsetHeight<=z*1.28*(z>50?2:3)+2)break}await document.fonts.ready;return z})()`;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-')), list = path.join(tmp, 'specs.json');
  const b = cp.spawnSync(process.execPath, ['build.js'], { cwd: ROOT, env: { ...process.env, SHARE_SPECS: list }, stdio: ['ignore', 'ignore', 'inherit'] });
  if (b.status) throw new Error('build ไม่ผ่าน');
  const specs = JSON.parse(fs.readFileSync(list, 'utf8')); fs.mkdirSync(SC.DIR, { recursive: true });
  const keep = new Set(specs.map((s) => s.file)), todo = specs.filter((s) => process.argv.includes('--all') || !fs.existsSync(path.join(SC.DIR, s.file)));
  const port = 9300 + Math.floor(Math.random() * 500), ch = cp.spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${tmp}/p`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  try {
    let up; for (let i = 0; i < 75 && !up; i++) { await new Promise((r) => setTimeout(r, 200)); up = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => 0); }
    if (!up) throw new Error('เปิด Chrome ไม่ได้');
    const work = async () => {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
      let id = 0; const cb = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { cb.get(d.id)(d.result || d); cb.delete(d.id); } };
      const s = (method, params = {}) => new Promise((r, no) => { const k = ++id, tm = setTimeout(() => no(new Error(method + ' ไม่ตอบใน 15 วินาที')), 15000); cb.set(k, (v) => { clearTimeout(tm); r(v); }); ws.send(JSON.stringify({ id: k, method, params })); }), ev = async (e) => (await s('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
      await s('Emulation.setDeviceMetricsOverride', { width: SC.W, height: SC.H, deviceScaleFactor: 1, mobile: false });
      await ev(`document.head.innerHTML=${JSON.stringify(`<style>${CSS}</style>`)};document.documentElement.lang='th'`);
      for (let x; (x = todo.shift());) {
        await ev(`document.body.innerHTML=${JSON.stringify(body(x))}`);
        const z = await ev(FIT); if (!(z > 30)) throw new Error(`ข้อความล้นรูป: ${x.href}`);
        const shot = await s('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
        fs.writeFileSync(path.join(SC.DIR, x.file), Buffer.from(shot.data, 'base64'));
        if (x.href === '/') fs.writeFileSync(path.join(ROOT, 'static/og.png'), Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'));   // รูปสำรอง = หน้าแรก
      }
      ws.close();
    };
    const n = todo.length; await work();   // แท็บเดียว: หลายแท็บพร้อมกัน Chrome หยุดวาดแท็บที่ไม่ได้อยู่หน้าแล้วค้าง
    let gone = 0; for (const f of fs.readdirSync(SC.DIR)) if (/\.[0-9a-f]{8}\.jpg$/.test(f) && !keep.has(f)) { fs.unlinkSync(path.join(SC.DIR, f)); gone++; }
    console.log(`รูปแชร์: วาด ${n} · ลบ ${gone} · รวม ${keep.size}`);
  } finally { ch.kill(); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
