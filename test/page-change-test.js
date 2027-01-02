#!/usr/bin/env node
'use strict';
/**
 * page-change-test.js — แก้เรื่องเล็กหนึ่งเรื่อง ต้องเปลี่ยนเฉพาะหน้าที่เนื้อหาเปลี่ยนจริง (T5)
 *   หน้าไหนเปลี่ยน Cloudflare ทิ้งสำเนาของหน้านั้นทั้งโลก คนแรกที่เปิดจึงรอนาน
 *   สร้างเว็บหลายรอบจากข้อมูลจริงส่วนหนึ่ง โดยแก้ "ในหน่วยความจำ" ไม่เขียนไฟล์ในรีโปหรือ dist/ แล้วเทียบทีละหน้า
 *   node test/page-change-test.js          เร็ว ใช้ใน verify
 *   node test/page-change-test.js --full   ครบทุกหุ้น พิมพ์ตารางจำนวนหน้าที่เปลี่ยน (ใช้วัดก่อนและหลังแก้ระบบ)
 */
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');

// ── โหมดลูก: ถูกโหลดด้วย node -r ก่อน build.js ──
if (process.env.PAGE_CHANGE) {
  const { edit, full, out } = JSON.parse(process.env.PAGE_CHANGE), crypto = require('crypto');
  const DIST = path.join(ROOT, 'dist'), REP = path.join(ROOT, 'reports'), NEW = 'ZZNEW', mem = new Map(), real = { ...fs };
  const inDist = (p) => typeof p === 'string' && (p === DIST || p.startsWith(DIST + path.sep));
  const keep = (n) => full || ['NVDA', 'PTT', 'KBANK', 'AAPL', 'O'].some((s) => n === s + '.json') || crypto.createHash('md5').update(n).digest()[0] < 12;   // ตัวอย่างราว 5% ชุดเดิมทุกครั้ง
  const names = real.readdirSync(REP).filter((n) => n.endsWith('.json') && keep(n)), at = Date.parse('2027-01-02T05:00:00Z') + (edit === 'nextday' ? 864e5 : 0);
  const Real = Date; global.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  const sub = (p) => path.relative(ROOT, p).split(path.sep).join('/');
  const PRICED = new Set(names.slice(0, full ? 20 : 3)), EDITED = 'NVDA.json';
  const EDITS = {
    css: [/^_template\/dashboard\.css$/, (s) => s + '\n.zz-probe{color:red}'],
    headcss: [/^tools\/site-header\.js$/, (s) => s.replace('const CSS = `<style>', (m) => m + '.zz-probe{color:red}')],
    footcss: [/^tools\/site-footer\.js$/, (s) => s.replace('const CSS = `', 'const CSS = `.zz-probe{color:red}')],
    lib: [/^_template\/(my-plus\.js|my\.js|ta-chart\.js|tools\/ui\.js|engine\.js)$/, (s) => s + '\n;void "zz";'],
    price: [/^reports\//, (s, n) => { if (!PRICED.has(n)) return s; const d = JSON.parse(s), m = d.market; m.px = +(m.px * 1.01).toFixed(2); m.priceDate = '2027-01-02'; if (m.chart && m.chart.data.length) m.chart.data[m.chart.data.length - 1][1] = m.px; return JSON.stringify(d); }],
    report: [/^reports\//, (s, n) => { if (n !== EDITED) return s; const d = JSON.parse(s); let done = 0; (function walk(o) { for (const k in o) { if (done) return; if (typeof o[k] === 'string') { if (/[ก-๙]/.test(o[k]) && o[k].length > 60) { o[k] += ' แก้คำหนึ่งคำ'; done = 1; } } else if (o[k] && typeof o[k] === 'object') walk(o[k]); } })(d.content || d); return JSON.stringify(d); }],
    stock: [/^tags\.json$/, (s) => { const d = JSON.parse(s); d.tags[NEW] = d.tags.NVDA; return JSON.stringify(d); }],
  };
  const E = EDITS[edit];
  const patch = (p, s) => (E && E[0].test(sub(p)) ? E[1](s, path.basename(p)) : s);
  fs.readFileSync = (p, o) => {
    if (inDist(p)) { const b = mem.get(p); if (b === undefined) throw Object.assign(new Error('ENOENT ' + p), { code: 'ENOENT' }); return o ? b.toString() : Buffer.from(b); }
    if (typeof p !== 'string' || !p.startsWith(ROOT)) return real.readFileSync(p, o);
    if (p === path.join(REP, NEW + '.json')) { const d = JSON.parse(real.readFileSync(path.join(REP, 'NVDA.json'), 'utf8')); d.symbol = NEW; d.meta.company = 'Zz New Corporation'; d.meta.migratedFrom = undefined; return JSON.stringify(d); }
    const b = real.readFileSync(p, o); return E && E[0].test(sub(p)) ? patch(p, b.toString()) : b;
  };
  fs.readdirSync = (p, o) => {
    if (p !== REP) return real.readdirSync(p, o);
    const ns = edit === 'stock' ? [...names, NEW + '.json'] : names;
    return o && o.withFileTypes ? ns.map((name) => ({ name, isFile: () => true, isDirectory: () => false })) : ns;
  };
  fs.writeFileSync = (p, b) => { if (inDist(p)) mem.set(p, b); else if (!/reports\.json\.tmp-/.test(p)) throw new Error('ห้ามเขียน ' + p); };
  fs.renameSync = () => {}; fs.cpSync = () => {}; fs.copyFileSync = (a, b) => mem.set(b, real.readFileSync(a));
  for (const k of ['rmSync', 'mkdirSync']) fs[k] = (p, o) => { if (!inDist(p)) throw new Error('ห้ามแตะ ' + p); };
  fs.existsSync = (p) => (inDist(p) ? mem.has(p) : real.existsSync(p));
  process.on('exit', (code) => { if (!code) real.writeFileSync(out, JSON.stringify(Object.fromEntries([...mem].map(([p, b]) => [path.relative(DIST, p).split(path.sep).join('/'), p.endsWith('.html') ? b.toString() : crypto.createHash('md5').update(b).digest('hex')])))); });
  console.log = () => {};
  return;
}

// ── โหมดแม่ ──
const os = require('os'), { spawn } = require('child_process');
const full = process.argv.includes('--full'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'page-change-'));
const NAMES = { none: 'สร้างซ้ำ ไม่แก้อะไร', nextday: 'ขึ้นวันใหม่ ข้อมูลเดิม', css: 'CSS ของรายงานหนึ่งบรรทัด', headcss: 'CSS แถบบนหนึ่งบรรทัด', footcss: 'CSS ท้ายเว็บหนึ่งบรรทัด', lib: 'โค้ดส่วนกลาง 5 ไฟล์', price: `ราคาใหม่ ${full ? 20 : 3} ตัว`, report: 'แก้ข้อความรายงานหนึ่งตัว', stock: 'เพิ่มหุ้นหนึ่งตัว' };
const build = (edit) => new Promise((ok, no) => {
  const out = path.join(TMP, edit + '.json'), p = spawn(process.execPath, ['-r', __filename, 'build.js'], { cwd: ROOT, env: { ...process.env, PAGE_CHANGE: JSON.stringify({ edit, full, out }) }, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', (b) => { err += b; }); p.on('close', (code) => { if (code) return no(new Error(edit + ': ' + err.slice(-800))); ok(JSON.parse(fs.readFileSync(out, 'utf8'))); });
});
const kind = (f) => (f === 'index.html' ? 'หน้าแรก' : !f.includes('/') && !/^(tools|funds)\.html$/.test(f) ? 'รายงาน' : f.split('/')[0].replace('.html', ''));
/** บรรทัดแรกที่ต่าง — บอกสาเหตุเวลาเทสล้ม */
const why = (a, b) => { const x = a.split('\n'), y = b.split('\n'), i = x.findIndex((l, n) => l !== y[n]); if (i < 0) return 'ต่อท้าย'; const s = x[i], t = y[i] || ''; let k = 0; while (k < s.length && s[k] === t[k]) k++; return JSON.stringify(s.slice(Math.max(0, k - 50), k + 60)) + ' → ' + JSON.stringify(t.slice(Math.max(0, k - 10), k + 60)); };
(async () => {
  try {
    const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean), edits = Object.keys(NAMES).filter((k) => !only.length || only.includes(k));
    const base = await build('base'), pages = Object.keys(base).filter((f) => f.endsWith('.html')), got = {}, bad = [], wait = [...edits], files = (o) => Object.fromEntries(Object.entries(o).filter(([f]) => !f.endsWith('.html')));
    console.log(`${pages.length} หน้า`);
    // เก็บเฉพาะรายชื่อหน้าที่ต่าง (เว็บเต็มหนึ่งชุดราว 250 MB)
    await Promise.all([...Array(full ? 3 : Math.min(wait.length, os.availableParallelism()))].map(async () => {
      for (let e; (e = wait.shift());) {
        const now = await build(e), ch = pages.filter((f) => base[f] !== now[f]), by = {}; for (const f of ch) (by[kind(f)] = by[kind(f)] || []).push(f);
        got[e] = { ch, by, files: files(now), why: Object.values(by).map(([f]) => f + ' ' + why(base[f], now[f] || '')) };
      }
    }));
    for (const e of edits) {
      const { ch, by } = got[e]; console.log(`${NAMES[e]}: ${ch.length} หน้า ${JSON.stringify(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])))}`);
      if (process.argv.includes('--why')) for (const w of got[e].why) console.log('    ' + w);
    }
    // ── เกณฑ์: แก้ของกลาง = ไฟล์ใน /static/site/ หรือ /static/css/ เปลี่ยน หน้าไม่ขยับ · แก้ข้อมูล = เฉพาะหน้าที่แสดงข้อมูลนั้น ──
    const ok = (e, c, m) => { if (got[e] && !c(got[e])) bad.push(`${NAMES[e]}: ${m} — เปลี่ยน ${got[e].ch.length} หน้า เช่น ${got[e].why.slice(0, 3).join(' | ').slice(0, 600)}`); };
    const only1 = (re) => (g) => g.ch.every((f) => re.test(f)), none = (...ks) => (g) => ks.every((k) => !g.by[k]), moved = (f) => (g) => base[f] !== undefined && g.files[f] !== base[f];
    ok('none', (g) => !g.ch.length, 'สร้างซ้ำต้องได้หน้าเดิมทุกตัวอักษร');
    ok('nextday', only1(/^all\//), 'วันที่สร้างเว็บห้ามอยู่ในหน้าที่ข้อมูลไม่เปลี่ยน');
    ok('css', (g) => !g.ch.length, 'CSS ของรายงานต้องอยู่ใน report.css'); ok('css', moved('static/css/report.css'), 'report.css ต้องได้โค้ดใหม่');
    ok('headcss', (g) => !g.ch.length, 'CSS แถบบนต้องอยู่ในไฟล์'); ok('headcss', (g) => ['report.css', 'site.css', 'tag.css'].every((f) => moved('static/css/' + f)(g)), 'ไฟล์ CSS ทุกชุดต้องได้โค้ดใหม่');
    ok('footcss', only1(/^index\.html$/), 'CSS ท้ายเว็บต้องอยู่ในไฟล์ (หน้าแรกเก็บไว้ในหน้า)');
    ok('lib', only1(/^all\/(my|port|today)\.html$/), 'ชื่อไฟล์ที่มี hash ห้ามอยู่ในหน้า'); ok('lib', (g) => ['report.js', 'tools.js'].every((f) => moved('static/site/' + f)(g)), 'ไฟล์ JS ต้องได้โค้ดใหม่');
    ok('price', none('funds', 'tools', 'knowledge'), 'หน้าที่ไม่มีราคาหุ้นห้ามเปลี่ยน');
    ok('report', (g) => (g.by['รายงาน'] || []).join() === 'NVDA.html' && none('funds', 'tools', 'rank', 'info')(g), 'รายงานอื่นและหน้าที่ไม่ได้แสดงข้อความนี้ห้ามเปลี่ยน');
    ok('stock', (g) => none('funds', 'tools')(g) && g.ch.length < pages.length / (full ? 40 : 15), 'หุ้นใหม่เปลี่ยนเฉพาะหน้าที่มีหุ้นนั้นหรือนับจำนวนหุ้น'); ok('stock', moved('static/site/head.js'), 'ช่องค้นหาต้องรู้จักหุ้นใหม่');
    if (!/\/static\/site\/\*\n\s+Cache-Control: public, max-age=0, must-revalidate/.test(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8'))) bad.push('_headers: /static/site/* ใช้ชื่อคงที่ ต้องถามเซิร์ฟเวอร์ทุกครั้ง');
    if (!/\/static\/css\/\*\n\s+Cache-Control: public, max-age=300, must-revalidate/.test(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8'))) bad.push('_headers: /static/css/* ใช้ชื่อคงที่ ห้ามเก็บนานกว่า 5 นาที');
    if (bad.length) { console.error('❌ ' + bad.join('\n❌ ')); process.exitCode = 1; } else console.log('✅ แก้เรื่องเดียว เปลี่ยนเฉพาะหน้าที่เนื้อหาเปลี่ยน');
  } finally { fs.rmSync(TMP, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
