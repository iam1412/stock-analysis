'use strict';
/**
 * make-share-cards.js — วาดรูปแชร์ของหน้าที่ไม่ใช่รายงานหุ้น ลง static/share/ (รันมือ: npm run share-cards)
 * แบบและพื้นหลังออกแบบโดย Images Mother (31 ธ.ค. 2569) · อ่านรายการจาก build (SHARE_SPECS) · วาดเฉพาะรูปที่ยังไม่มี ลบรูปที่ไม่มีหน้าใช้แล้ว · --all = วาดใหม่ทุกรูป
 */
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const SC = require('./share-cards.js');
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const b64 = (p) => fs.readFileSync(path.join(ROOT, p)).toString('base64');
const face = (sub) => `@font-face{font-family:S;font-weight:800;src:url(data:font/woff2;base64,${b64(`fonts/sarabun-v17-${sub}-800.woff2`)})${sub === 'thai' ? ';unicode-range:U+0E00-0E7F' : ''}}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// ★ ห้ามใส่ overflow:hidden ที่ .g หรือ h1: วรรณยุกต์และสระล่างอยู่นอกกรอบบรรทัด จะโดนตัด
const CSS = `${face('latin')}${face('thai')}
*{box-sizing:border-box}body{margin:0;width:${SC.W}px;height:${SC.H}px;overflow:hidden;background:url(data:image/jpeg;base64,${b64('tools/share-card-bg.jpg')}) center/cover;color:#13243a;font:800 24px S,sans-serif}
header{position:absolute;top:36px;left:44px;display:flex;align-items:center;gap:13px;font-size:28px}header img{width:42px;height:42px}
main{position:absolute;left:44px;top:102px;width:460px;height:254px;display:flex;flex-direction:column;justify-content:center}
.g{color:#425b73;font-size:24px;margin:0 0 16px;line-height:1.5}h1{margin:0;line-height:1.42;white-space:pre}
.a{position:absolute;right:29px;top:96px;width:224px;height:224px;object-fit:contain;mix-blend-mode:multiply}
footer{position:absolute;left:44px;right:44px;bottom:37px;border-top:2px solid #d1b473}`;
const card = (s) => `<main class="${s.card.jepq ? 'jepq' : ''}"><header><img src="data:image/svg+xml;base64,${b64('static/icon.svg')}">gaohoon.com</header><section>${s.card.category ? `<div class="tag">${esc(s.card.category)}</div>` : ''}<h1>${esc(s.title)}</h1>${[s.card.manager, s.card.note].filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('')}</section><footer></footer></main>`;
const sceneBody = (s) => `<div class="scene" style="--t:${s.tint}"><img class="bg" src="data:image/jpeg;base64,${fs.readFileSync(SC.sceneFile(s.scene)).toString('base64')}"><header><img src="data:image/svg+xml;base64,${b64('static/icon.svg')}">gaohoon.com</header><section><p class="k">${esc(s.kicker)}</p><h1>${esc(s.title)}</h1>${s.sub ? `<p>${esc(s.sub)}</p>` : ''}</section></div>`;
const body = (s) => s.scene ? sceneBody(s) : s.card ? card(s) : `<header><img src="data:image/svg+xml;base64,${b64('static/icon.svg')}">gaohoon.com</header><main><p class="g">${esc(s.kicker)}</p><h1>${esc(s.title)}</h1></main><img class="a" src="data:image/webp;base64,${b64(`static/img/${s.icon}-v1.webp`)}"><footer></footer>`;
// รูปรายกองทุน (แบบจาก Images Mother 1 ม.ค. 2570)
const CARD_CSS = `${face('latin')}${face('thai')}
*{box-sizing:border-box}body{margin:0;color:#12243a;font:800 24px/1.5 S,sans-serif}
main{width:${SC.W}px;height:${SC.H}px;padding:34px 46px 36px;display:flex;flex-direction:column;background:#f9f5eb url(data:image/jpeg;base64,${b64('tools/share-art/fund-bg.jpg')}) center/cover;--a:#425b73;--b:#e5ebef}
header{display:flex;align-items:center;gap:12px;font-size:26px}header img{width:38px;height:38px}
section{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start}section>*{flex-shrink:0}
.tag{padding:3px 15px 6px;border-radius:8px;background:var(--b);color:var(--a)}h1{margin:4px 0 2px;width:100%;line-height:1.34;white-space:nowrap}p{margin:0;color:var(--a)}footer{height:2px;background:#c2a565}`;
const CARD_FIT = `(async()=>{const h=document.querySelector('h1'),d=h.parentNode;d.offsetHeight;await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));for(let z=d.parentNode.className==='jepq'?80:70;z>=26;z--){h.style.fontSize=z+'px';if(h.scrollWidth<=h.clientWidth&&d.scrollHeight<=d.clientHeight){await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return z}}return 0})()`;
// กองที่ลงทุนใน JEPQ: พื้นเข้ม ตัวอักษรทอง ชุดเดียวกับรูป /tools/jepq (แบบจาก Images Mother)
const JEPQ_CSS = `${face('latin')}${face('thai')}
*{box-sizing:border-box}body{margin:0;font:800 24px/1.5 S,sans-serif;color:#fff}
main{width:${SC.W}px;height:${SC.H}px;padding:22px 52px 84px;display:flex;flex-direction:column;background:radial-gradient(ellipse 44% 46% at 50% 48%,#050a16d9 30%,#050a1677 66%,transparent),url(data:image/jpeg;base64,${b64('tools/share-art/jepq-bg.jpg')}) center/cover}
header{display:flex;gap:9px;align-items:center;justify-content:center;font-size:23px;text-shadow:0 2px 7px #001}header img{width:32px;height:32px}
section{margin-inline:104px;flex:1;min-height:0;display:flex;flex-direction:column;justify-content:safe center;text-align:center}section>*{flex-shrink:0}
.tag{align-self:center;padding:5px 17px;border:1px solid #e2bc7e;border-radius:30px;color:#fff0cc;background:#071629;font-size:23px}
h1{margin:4px 0;white-space:nowrap;line-height:1.3;color:transparent;background:linear-gradient(#fff5d8 30%,#f8d592 47%,#fff8e5 49%,#deb474 72%);background-clip:text;filter:drop-shadow(0 2px 0 #775332) drop-shadow(0 3px 0 #2b1a0b) drop-shadow(0 4px 8px #020815)}
p{margin:0;text-shadow:0 2px 8px #020815}p:last-child{color:#fff0cc}footer{display:none}`;
// หน้าที่มีฉากหลังเต็มภาพ: ข้อความกลางล่าง (แบบจาก Images Mother 1 ม.ค. 2570)
const SCENE_CSS = `${face('latin')}${face('thai')}
*{box-sizing:border-box}body{margin:0;color:#fff;font:800 25px/1.4 S,sans-serif}
.scene{position:relative;width:${SC.W}px;height:${SC.H}px;isolation:isolate}.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.scene:before{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(0deg,#0c0f14 0,#0c0f14e0 14%,#0c0f14a6 30%,#0c0f1455 43%,transparent 56%)}
header{position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:4px 14px 6px 9px;border-radius:9px;background:#0f1720e6;font-size:23px;line-height:1.3}header img{width:28px;height:28px}
section{position:absolute;left:0;right:0;bottom:10px;text-align:center;text-shadow:0 2px 5px #000,0 0 18px #000a}p{margin:0}.k{color:var(--t);margin-bottom:7px}h1{margin:0;line-height:1.3;white-space:pre}`;
const SCENE_FIT = `(async()=>{const h=document.querySelector('h1');h.style.width='fit-content';h.style.margin='0 auto';await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));const two=h.textContent.includes('\\n');for(let z=two?54:72;z>=34;z--){h.style.fontSize=z+'px';if(h.offsetWidth<=600){await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return z}}return 0})()`;
// ชื่อใหญ่ที่สุดเท่าที่ไม่ล้นช่อง 460×195 แล้วรอให้วาดเสร็จสองเฟรมก่อนถ่าย
const FIT = `(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));const h=document.querySelector('h1');for(let z=60;z>=35;z--){h.style.fontSize=z+'px';if(h.scrollWidth<=460&&h.offsetHeight<=195){await document.fonts.ready;await new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d)));return z}}return 0})()`;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-')), list = path.join(tmp, 'specs.json');
  const b = cp.spawnSync(process.execPath, ['build.js'], { cwd: ROOT, env: { ...process.env, SHARE_SPECS: list }, stdio: ['ignore', 'ignore', 'inherit'] });
  if (b.status) throw new Error('build ไม่ผ่าน');
  const specs = JSON.parse(fs.readFileSync(list, 'utf8')); fs.mkdirSync(SC.DIR, { recursive: true });
  const keep = new Set(specs.map((s) => s.file)), todo = [...new Map(specs.map((s) => [s.file, s])).values()].filter((s) => process.argv.includes('--all') || !fs.existsSync(path.join(SC.DIR, s.file))).sort((a, b) => (a.card ? 1 + a.card.jepq : 0) - (b.card ? 1 + b.card.jepq : 0));
  const port = 9300 + Math.floor(Math.random() * 500), ch = cp.spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${tmp}/p`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  try {
    let up; for (let i = 0; i < 75 && !up; i++) { await new Promise((r) => setTimeout(r, 200)); up = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => 0); }
    if (!up) throw new Error('เปิด Chrome ไม่ได้');
    const work = async () => {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
      let id = 0; const cb = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { cb.get(d.id)(d.result || d); cb.delete(d.id); } };
      const s = (method, params = {}) => new Promise((r, no) => { const k = ++id, tm = setTimeout(() => no(new Error(method + ' ไม่ตอบใน 15 วินาที')), 15000); cb.set(k, (v) => { clearTimeout(tm); r(v); }); ws.send(JSON.stringify({ id: k, method, params })); }), ev = async (e) => (await s('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
      await s('Emulation.setDeviceMetricsOverride', { width: SC.W, height: SC.H, deviceScaleFactor: 1, mobile: false });
      let css; const style = async (c) => { if (c !== css) await ev(`document.head.innerHTML=${JSON.stringify(`<style>${css = c}</style>`)};document.documentElement.lang='th'`); };
      for (let x; (x = todo.shift());) {
        if (x.whole) { fs.copyFileSync(path.join(SC.ART, x.whole), path.join(SC.DIR, x.file)); continue; }
        await style(x.scene ? SCENE_CSS : x.card ? (x.card.jepq ? JEPQ_CSS : CARD_CSS) : CSS); await ev(`document.body.innerHTML=${JSON.stringify(body(x))}`);
        const z = await ev(x.scene ? SCENE_FIT : x.card ? CARD_FIT : FIT); if (!z) throw new Error(`ข้อความล้นรูป: ${x.href}`);
        let img; for (let quality = 90; quality >= 50; quality -= 5) { img = Buffer.from((await s('Page.captureScreenshot', { format: 'jpeg', quality })).data, 'base64'); if (img.length <= (x.card && !x.card.jepq ? 60e3 : x.scene || x.card ? 79e3 : 50e3)) break; }
        fs.writeFileSync(path.join(SC.DIR, x.file), img);
      }
      ws.close();
    };
    const n = todo.length; await work();   // แท็บเดียว: หลายแท็บพร้อมกัน Chrome หยุดวาดแท็บที่ไม่ได้อยู่หน้าแล้วค้าง
    let gone = 0; for (const f of fs.readdirSync(SC.DIR)) if (/\.[0-9a-f]{8}\.jpg$/.test(f) && !keep.has(f)) { fs.unlinkSync(path.join(SC.DIR, f)); gone++; }
    console.log(`รูปแชร์: วาด ${n} · ลบ ${gone} · รวม ${keep.size}`);
  } finally { ch.kill(); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
