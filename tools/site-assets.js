'use strict';
/**
 * site-assets.js — ย้าย CSS/JS ที่ใช้ร่วมกันออกจากหน้าเว็บไปเป็นไฟล์ (T5)
 *
 * หน้าเว็บที่เปลี่ยนแม้ตัวอักษรเดียว = Cloudflare ทิ้งสำเนาของหน้านั้น คนแรกที่เปิดต้องรอนาน
 * ⇒ หน้าอ้างแต่ "ชื่อไฟล์คงที่": JS ใน /static/site/ ถามเซิร์ฟเวอร์ทุกครั้ง (ไม่เปลี่ยน = ตอบ 304 สั้นๆ ไม่ขวางการวาดหน้า)
 *   CSS ใน /static/css/ ขวางการวาดหน้า จึงใช้ซ้ำได้ 5 นาทีโดยไม่ถาม แล้วค่อยถามใหม่ (ดู _headers)
 *   แก้โค้ดส่วนกลาง = เปลี่ยนไฟล์เดียว หน้าไม่ขยับ และผู้อ่านได้โค้ดใหม่ทันทีที่เปิดหน้าถัดไป
 *   ไฟล์ใหญ่หรือไฟล์ที่โหลดทีหลัง (กราฟ ตัวเก็บรายการ รายชื่อค้นหา) ยังใช้ชื่อที่มี hash แต่ชื่อนั้นอยู่ "ในไฟล์ JS" ไม่อยู่ในหน้า
 *   ⇒ หน้าที่เปิดค้างข้ามการอัปเดตยังขอชื่อเก่า ได้ 404 แล้วขึ้นปุ่ม "โหลดหน้าใหม่" เหมือนเดิม ไม่เอาโค้ดใหม่มาปนกับหน้าเก่า
 *
 * รายงานหุ้น : /static/css/report.css + /static/site/report.js · ในหน้าเหลือสีของหุ้นและข้อมูล JSON (#report-data, #page-data)
 * หน้าอื่น   : /static/css/site.css (หน้ารวม) tag.css (ธีม) + CSS เฉพาะหมวด · สคริปต์ของหน้าเป็นไฟล์ชื่อตามหน้า
 * หน้าแรก    : CSS ยังอยู่ในหน้า (เปลี่ยนทุกวันอยู่แล้ว และเป็นหน้าแรกที่คนเห็น)
 * test/page-change-test.js สร้างเว็บซ้ำแล้วนับหน้าที่เปลี่ยน กันของพวกนี้กลับเข้ามาอยู่ในหน้า
 */
const crypto = require('crypto');
const DIR = 'static/site/', CSS_DIR = 'static/css/', fileOf = (name) => (name.endsWith('.css') ? CSS_DIR : DIR) + name;
const noComment = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n+/g, '\n').trim();
const INLINE = /<script>([\s\S]*?)<\/script>\n?/g, STYLES = /<style>([\s\S]*?)<\/style>\n?/g;

// สคริปต์ของหน้าอื่นที่ใช้ร่วมกันหลายหน้า: [คำที่ไม่มีในสคริปต์อื่น, ชื่อไฟล์] · ไม่อยู่ในนี้ = ตั้งชื่อตามหน้า
const SHARED_JS = [[/\[data-pdf\]/, 'fund-pdf'], [/\.slist table/, 'sort'], [/\$\('fsort'\)/, 'fund-list'], [/^\(function\(\)\{function go\(\)\{var e=location\.hash\.length>1/, 'lesson-open'], [/^window\.__GT_ASSETS__=(?![\s\S]*__GT_RATES__)/, 'tools-data'], [/หน้า tag ไม่แบ่งหน้า/, 'tag']];
// ต้องรันก่อนวาดส่วนถัดไปของหน้า (จองความสูง พับตัวกรอง) หรือก่อนทุกอย่าง (ย้ายจากโดเมนเก่า) → อยู่ในหน้าต่อ _headers อนุญาตด้วย sha256
const KEEP_JS = [/^if\(location\.hostname==='stock-ai/, /^if\(matchMedia\('\(max-width:759px\)'\)\.matches\)document\.getElementById\('scf'\)/, /^\(function\(\)\{var j=function\(k\)\{try\{return JSON\.parse\(localStorage\.getItem\(k\)\)/];
// CSS ต่อท้ายชุดกลาง ที่ทุกหน้าในหมวดใช้เหมือนกัน · หน้าที่มี CSS ของตัวเองเก็บไว้ในหน้า
const FAMILY_CSS = new Set(['funds', 'tools', 'knowledge']);

/** engine ของรายงาน: เดิมค่าของหุ้นถูกพิมพ์ลงในโค้ด → โค้ดชุดเดียวอ่านค่าจาก _D (#report-data) · เทียบผลกับชุดเดิมทุกใบใน test/engine-exec.js */
function sharedEngine(tmpl, theme) {
  const put = (s, k, v) => { if (!s.includes(k)) throw new Error(`engine.js: หา ${k} ไม่เจอ (แก้ sharedEngine ใน tools/site-assets.js ตาม)`); return s.split(k).join(v); };
  let s = tmpl;
  for (const [k, v] of [
    ['__RD_DATA__', 'C.data'], ['"__RD_CURSYM__"', 'C.currency||"$"'], ['__RD_HL__', 'C.highlight'], ['[__RD_GRID__]', 'C.grid'],
    ['${__RD_GRIDVAL__}', '${fmt(v,C.gridFmt)}'], ['${__RD_DATAVAL__}', '${fmt(d[1],C.dataFmt)}'], ['__RD_MIN__', 'C.min'], ['__RD_MAX__', 'C.max'],
    ["'__RD_ACCENTD__'", 'A2'], ["'__RD_ACCENT__'", 'A1'], ['__RD_ACCENT__', '${A1}'], ['__RD_FAIRLINE__', '_D.fv'],
    ['__RD_GMIN__', 'G.min'], ['__RD_GMAX__', 'G.max'], ['__RD_CUR__', '_D.values.px'], ['__RD_FAIR__', '_D.fv'],
    ['"__RD_FAIRTOP__"', '/^-?\\d+(\\.\\d+)?px$/.test(G.fairLabelTop)?G.fairLabelTop:"-58px"'], ['__RD_FV__', '_D.fv'],
  ]) s = put(s, k, v);
  const left = s.match(/__RD_\w+__/); if (left) throw new Error('engine.js: ค่าใหม่ ' + left[0] + ' ยังไม่มีใน sharedEngine');
  return `var C=_D.chart,G=_D.gauge,T=_D.theme||{},A1=T.accent||${JSON.stringify(theme.accent)},A2=T.accentDark||${JSON.stringify(theme.accentDark)};\n` +
    'function fmt(x,f){var m=/toFixed\\((\\d)\\)/.exec(f||"");return m?x.toFixed(+m[1]):/round/.test(f||"")?Math.round(x):x}\n' + s;
}

/** แยก dashboard.css: สีที่ต่างกันต่อหุ้น (บรรทัด :root ที่มีค่าแทน) กับส่วนที่ทุกหุ้นใช้เหมือนกัน */
function splitTheme(css, tokens) {
  const m = /:root\{([\s\S]*?)\}/.exec(css), decl = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(';').map((x) => x.trim()).filter(Boolean), own = (d) => tokens.test(d);
  const rest = css.slice(0, m.index) + ':root{' + decl.filter((d) => !own(d)).join(';') + '}' + css.slice(m.index + m[0].length);
  if (tokens.test(noComment(rest))) throw new Error('dashboard.css: ค่าต่อหุ้นต้องอยู่ใน :root เท่านั้น แล้วใช้ผ่าน var()');
  return { own: ':root{' + decl.filter(own).join(';') + '}', rest };
}

function create() {
  const files = new Map(), keep = new Map(), css = { seen: new Set(), best: [] }, js = { seen: new Set(), best: [] };
  // ลำดับ = ตามหน้าที่มีครบที่สุด ไม่ขึ้นกับว่าหุ้นตัวไหนถูกอ่านก่อน
  const note = (o, xs) => { xs.forEach((x) => o.seen.add(x)); if (xs.length > o.best.length) o.best = xs; }, all = (o) => [...new Set([...o.best, ...o.seen])];
  const put = (name, body) => { const old = files.get(name); if (old !== undefined && old !== body) throw new Error(`/${fileOf(name)}: สองหน้าใช้ชื่อเดียวกันแต่เนื้อหาต่างกัน (tools/site-assets.js)`); files.set(name, body); return '/' + fileOf(name); };
  const link = (name, body) => `<link rel="stylesheet" href="${put(name, noComment(body))}">\n`;
  const sha = (s) => keep.set(s, `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`);
  const kept = (s) => { if (!KEEP_JS.some((re) => re.test(s))) return false; sha(s); return true; };

  // ไฟล์ CSS ต้องมาก่อนฟอนต์ที่ preload: หน้าแรกวาดได้เมื่อ CSS มาถึง
  const first = (head, tag) => { const i = head.indexOf('<link rel="preload"'); return i < 0 ? tag + head : head.slice(0, i) + tag + head.slice(i); };

  /** หน้าที่ไม่ใช่รายงาน · rel = 'all/th.html' · base = CSS กลางของหน้ารวม (ไม่มี = CSS อยู่ในหน้าต่อไป) */
  function page(html, rel, base) {
    const slug = rel.replace(/\.html$/, '').replace(/\//g, '-'), family = rel.split(/[/.]/)[0]; let n = 0;
    html = html.replace(INLINE, (m, s) => {
      if (kept(s)) return m;
      const hit = SHARED_JS.find(([re]) => re.test(s));
      return `<script src="${put(hit ? hit[1] + '.js' : `${slug === 'index' ? 'home' : slug}${n++ ? '-' + n : ''}.js`, s.trim() + '\n')}"></script>` + (m.endsWith('\n') ? '\n' : '');
    }).replace(/ data-src="\/assets\/my-kit-[0-9a-f]{8}\.js"/g, '');
    if (!base) return html;
    const hi = html.indexOf('</head>'), all = [...html.slice(0, hi).matchAll(STYLES)].map((m) => m[1]).join('\n'), at = html.search(STYLES);
    const head = html.slice(0, hi).replace(STYLES, '');
    if (family === 'tag') return first(head, link('tag.css', all)) + html.slice(hi);
    if (!base.every((b) => all.includes(b))) throw new Error(rel + ': ไม่มี CSS กลางครบ');
    const rest = base.reduce((s, b) => s.replace(b, () => ''), all).trim();
    const group = rest && FAMILY_CSS.has(family) ? link(family + '.css', rest) : '', own = rest && !group ? `<style>${rest}</style>\n` : '';
    return first(head.slice(0, at) + own + head.slice(at), link('site.css', base.join('\n')) + group) + html.slice(hi);
  }

  /**
   * รายงานหุ้น · o = { theme: สีของหุ้น (CSS), themed: dashboard.css ที่ใส่สีแล้ว, rest: ส่วนที่เหมือนกัน, data: ข้อมูลของหุ้นให้ report.js, scripts: สคริปต์ที่มีค่าของหุ้นอยู่ข้างใน [ตรงตามในหน้า] }
   * สคริปต์อื่นที่ยังอยู่ในหน้าถือว่าเหมือนกันทุกใบ และย้ายเข้า report.js เอง
   */
  function report(html, o) {
    const styles = [], scripts = [];
    for (const s of o.scripts) { if (!html.includes(s)) throw new Error('รายงาน: หาสคริปต์ที่ต้องย้ายออกไม่เจอ ' + s.slice(0, 80)); html = html.replace(s, () => ''); }
    const hi = html.indexOf('</head>'), at = html.search(STYLES);
    let head = html.slice(0, hi).replace(STYLES, (m, s) => { styles.push(s === o.themed ? o.rest : s); return ''; }); note(css, styles);
    if (css.seen.size > 20) throw new Error('รายงาน: มี CSS ต่างกันต่อหุ้นอยู่นอก :root');
    head = first(head.slice(0, at) + `<style>${o.theme}</style>\n` + head.slice(at), `<link rel="stylesheet" href="/${CSS_DIR}report.css">\n`) + `<script src="/${DIR}report.js" defer></script>\n`;
    const body = html.slice(hi).replace(INLINE, (m, s) => { scripts.push(s); return ''; }); note(js, scripts);
    if (js.seen.size > 12) throw new Error('รายงาน: มีสคริปต์ที่ต่างกันต่อหุ้นอยู่ในหน้า ส่งค่าผ่าน #page-data แทน (tools/site-assets.js)');
    return head.replace(INLINE, (m, s) => (kept(s) ? m : '')) + body.replace(/<\/body>(?![\s\S]*<\/body>)/, () => `<script type="application/json" id="page-data">${JSON.stringify(o.data).replace(/</g, '\\u003c')}</script>\n</body>`);
  }

  /** ไฟล์ทั้งหมดของ /static/site/ · parts = [โค้ดที่อ่านค่าจาก _R (#page-data) และ _D (#report-data)] */
  function finish(parts) {
    if (css.seen.size) { put('report.css', noComment(all(css).join('\n'))); put('report.js', reportJs([...parts, ...all(js)])); }
    return [...files].map(([n, b]) => [fileOf(n), b]);
  }
  return { page, report, finish, put, hashes: () => [...keep.values()] };
}
// สคริปต์เดิมแต่ละก้อนแยกแท็กกัน ก้อนหนึ่งพังก้อนอื่นยังทำงาน → go() คงพฤติกรรมนั้น
const reportJs = (parts) => `(function(){var j=function(i){var e=document.getElementById(i);return e?JSON.parse(e.textContent):null},_R=j("page-data"),_D=j("report-data");if(!_R||!_D)return;
function go(f){try{f()}catch(e){setTimeout(function(){throw e})}}
${parts.map((p) => `go(function(){${p.trim()}\n});`).join('\n')}
})();
`;
/** ใส่ CSS/JS จากไฟล์กลับเข้าหน้า — ให้ตัวตรวจเห็นหน้าเหมือนที่เบราว์เซอร์เห็น · read(ชื่อไฟล์) → เนื้อหา */
const open = (html, read, js = true) => html.replace(/<link rel="stylesheet" href="\/(static\/css\/[\w.-]+)">/g, (m, f) => `<style>${read(f)}</style>`)
  .replace(/<script src="\/(static\/site\/(?!head\.js|tools\.js)[\w.-]+)"(?: defer)?><\/script>/g, (m, f) => (js ? `<script>${read(f)}</script>` : m));
/** อ่านไฟล์จาก dist พร้อมจำไว้ */
const reader = (dist) => { const memo = new Map(), fs = require('fs'), path = require('path'); return (f) => { if (!memo.has(f)) memo.set(f, fs.readFileSync(path.join(dist, f), 'utf8')); return memo.get(f); }; };

module.exports = { create, sharedEngine, splitTheme, open, reader, noComment, DIR, CSS_DIR };
