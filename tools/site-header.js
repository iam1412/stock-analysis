'use strict';
// Top bar of every page except the home page: logo, stock search, main menu (same eight links as the home page).
// Colours and class names are fixed and start with "gh-" because report pages bring their own theme CSS.
const crypto = require('crypto');
const BRAND = 'กาวหุ้น';
const LINKS = [['/#reports', 'รายงานหุ้น', /^\/(all\/(th|us|today)$|rank\/)/], ['/all/tags', 'ธีมหุ้น', /^\/(all\/tags$|tag\/|group\/)/], ['/all/dividend', 'หุ้นปันผล', /^\/all\/dividend$/], ['/funds', 'กองทุน', /^\/funds(\/|$)/], ['/tools', 'เครื่องมือการเงิน', /^\/tools(\/|$)/], ['/info/knowledge', 'บทความ', /^\/(knowledge\/|info\/knowledge$)/], ['/all/ask', 'ขอหุ้น', /^\/all\/ask$/], ['/all/my', 'หุ้นของฉัน', /^\/all\/(my|port)$/]];

const CSS = `<style>.gh-bar{max-width:1264px;margin:0 auto;padding:8px 32px 0;position:relative;z-index:90;font:400 16px/1.5 'Sarabun','Sarabun P','Sarabun R','Sarabun A','Sarabun T',system-ui,sans-serif;color:#102545}
.gh-in{display:flex;align-items:center;gap:20px;min-height:54px}
.gh-bar a,.gh-bar summary{display:inline-flex;align-items:center;min-height:44px;color:#29446a;text-decoration:none;font-weight:600}
.gh-bar .gh-logo,.gh-bar summary{white-space:nowrap;flex:none}
.gh-bar .gh-logo{gap:9px;font-size:24px;font-weight:800;color:#102545}
.gh-nav{display:flex;flex:none;gap:26px;white-space:nowrap}.gh-nav a:hover{color:#1557b0;text-decoration:underline}.gh-nav a[aria-current]{color:#1557b0;box-shadow:inset 0 -3px #1557b0}
.gh-find{position:relative;flex:1 1 200px;max-width:380px;min-width:0;margin:0 auto 0 8px}
.gh-find input{box-sizing:border-box;width:100%;min-height:44px;padding:6px 14px 6px 40px;font:inherit;color:#102545;background:#fff;border:1px solid #8496b3;border-radius:12px;-webkit-appearance:none;appearance:none}
.gh-find input::placeholder{color:#566580}.gh-find svg{position:absolute;left:13px;top:14px;width:16px;height:16px;color:#566580;pointer-events:none}
.gh-bar :focus-visible{outline:3px solid #1557b0;outline-offset:2px}
.gh-hits{position:absolute;left:0;top:50px;width:max(100%,300px);max-width:calc(100vw - 32px);background:#fff;border:1px solid #d2dff4;border-radius:14px;box-shadow:0 14px 40px #10254533;padding:6px;overflow:hidden}
.gh-hits[hidden]{display:none}.gh-hits a{display:block;min-height:0;padding:10px 12px;border-radius:9px;font-weight:400;line-height:1.45;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gh-hits a:hover,.gh-hits a:focus{background:#eaf1fd}.gh-hits b{color:#102545;margin-right:8px}.gh-hits p{margin:0;padding:10px 12px;font-size:15px}
.gh-more{display:none;position:relative}.gh-more summary{cursor:pointer;list-style:none;color:#102545}.gh-more summary::-webkit-details-marker{display:none}.gh-more summary:after{content:"▾";margin-left:5px}
.gh-more nav{position:absolute;right:0;top:100%;display:grid;gap:2px;padding:10px 22px;background:#fff;border:1px solid #d2dff4;border-radius:14px;box-shadow:0 14px 40px #10254533;white-space:nowrap}
.gh-rep{max-width:1152px}@media(max-width:1024px){.gh-rep{max-width:952px}}
@media(max-width:1180px){.gh-nav{gap:16px}.gh-in{gap:14px}}
@media(max-width:1060px){.gh-nav{display:none}.gh-more{display:block}.gh-find{max-width:none;margin:0}}
@media(max-width:820px){.gh-bar{padding:4px 15px 0}.gh-in{gap:12px}.gh-bar .gh-logo{font-size:21px;gap:7px}.gh-hits{position:fixed;left:15px;right:15px;top:auto;width:auto;margin-top:6px}}
@media(max-width:350px){.gh-logo span{display:none}}
@media print{.gh-bar{display:none}}</style>`;

function bar(href = '', report = false) {
  const links = LINKS.map(([to, label, on]) => `<a href="${to}"${on.test(href) ? ' aria-current="true"' : ''}>${label}</a>`).join('');
  return `<div class="gh-bar${report ? ' gh-rep' : ''}"><div class="gh-in"><a class="gh-logo" href="/" aria-label="${BRAND} หน้าแรก"><img src="/static/icon.svg" alt="" width="34" height="34"><span>${BRAND}</span></a>` +
    '<form class="gh-find" role="search" action="/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>' +
    '<input type="search" placeholder="ค้นหาหุ้น" aria-label="ค้นหาหุ้นด้วยชื่อย่อหรือชื่อบริษัท" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60"><div class="gh-hits" aria-live="polite" hidden></div></form>' +
    `<nav class="gh-nav" aria-label="เมนูหลัก">${links}</nav><details class="gh-more"><summary>เมนู</summary><nav aria-label="เมนูมือถือ">${links}</nav></details></div></div>`;
}

// How well a stock matches the text: 0 exact symbol, 1 symbol starts with, 2 name starts with, 3 symbol or name contains, -1 no match.
// "brk.b", "BRK-B" and "brk b" are the same symbol; spaces inside a name still count ("asia i…" is not "ai"). Self-contained: it is also sent to the browser.
function hit(sym, name, text) {
  var bare = function (x) { return x.toUpperCase().replace(/[.,'’()\/–-]/g, '').trim(); }, w = bare(text), t = w.replace(/\s/g, ''), s = bare(sym).replace(/\s/g, ''), n = bare(name);
  return !w ? -1 : s === t ? 0 : s.indexOf(t) === 0 ? 1 : n.indexOf(w) === 0 ? 2 : s.indexOf(t) > 0 || n.indexOf(w) > 0 ? 3 : -1;
}
function rank(rows, text, max) {
  var out = [];
  rows.forEach(function (r) {
    var s = r[0], k = hit(s, r[1], text);
    if (k >= 0) out.push([k, s.length, r]);
  });
  return out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || (a[2][0] < b[2][0] ? -1 : 1); }).slice(0, max).map(function (x) { return x[2]; });
}

// The list of names loads only when the reader touches the search box.
const js = (listUrl) => `(function () {
  var form = document.querySelector('.gh-find'); if (!form) return;
  var q = form.querySelector('input'), box = form.querySelector('.gh-hits'), menu = document.querySelector('.gh-more'), rows = null, wait = null, old = false;
  ${String(hit)}
  ${String(rank)}
  function load() {
    if (!wait) wait = fetch(${JSON.stringify(listUrl)}).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) { rows = d; show(); }).catch(function (e) { wait = null; if (e === 404) { old = true; show(); } }); // หน้าเปิดค้างข้ามการอัปเดตเว็บ ไฟล์รายชื่อเก่าไม่มีแล้ว
    return wait;
  }
  function all() { return '/#q=' + encodeURIComponent(q.value.trim()); }
  function show() {
    var w = q.value.trim(); box.textContent = '';
    if (w && !rows && old) { var o = document.createElement('a'); o.href = location.href; o.textContent = 'หน้านี้เก่าแล้ว โหลดหน้าใหม่ ›'; o.addEventListener('click', function (e) { e.preventDefault(); location.reload(); }); box.appendChild(o); box.hidden = false; return; }
    if (!w || !rows) { box.hidden = true; return; }
    var hits = rank(rows, w, 7);
    hits.forEach(function (r) { var a = document.createElement('a'), b = document.createElement('b'); a.href = '/' + encodeURIComponent(r[0]); b.textContent = r[0]; a.appendChild(b); a.appendChild(document.createTextNode(r[1])); box.appendChild(a); });
    var m = document.createElement('a'); m.href = all(); m.textContent = hits.length ? 'ดูผลค้นหาทั้งหมด ›' : 'ไม่พบชื่อนี้ ลองค้นตามธีมในหน้าแรก ›'; box.appendChild(m);
    if (!hits.length) { var k = document.createElement('a'); k.href = '/all/ask#q=' + encodeURIComponent(w.slice(0, 12)); k.textContent = 'หรือขอให้เราวิเคราะห์หุ้นตัวนี้ ›'; box.appendChild(k); }
    box.hidden = false;
  }
  q.addEventListener('focus', function () { load(); show(); });
  q.addEventListener('input', function () { load(); show(); });
  form.addEventListener('submit', function (e) {
    e.preventDefault(); if (!q.value.trim()) return;
    Promise.resolve(load()).then(function () { var h = rows ? rank(rows, q.value, 2) : []; var one = h[0] && (hit(h[0][0], '', q.value) === 0 || h.length === 1); location.assign(one ? '/' + encodeURIComponent(h[0][0]) : all()); });
  });
  form.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { box.hidden = true; q.focus(); return; }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || box.hidden) return;
    var a = [].slice.call(box.querySelectorAll('a')), i = a.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault(); (i < 0 ? q : a[Math.min(i, a.length - 1)]).focus();
  });
  document.addEventListener('click', function (e) { if (!form.contains(e.target)) box.hidden = true; if (menu && !menu.contains(e.target)) menu.open = false; });
  form.addEventListener('focusout', function (e) { if (e.relatedTarget && !form.contains(e.relatedTarget)) box.hidden = true; });
})();
`;
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 8);
/** rows = [[symbol, name]] → files to write in dist/assets and the script tag for every page */
function assets(rows) {
  const list = JSON.stringify(rows), listFile = `assets/find-${hash(list)}.json`, code = js('/' + listFile), file = `assets/head-${hash(code)}.js`;
  return { files: [[listFile, list], [file, code]], script: `<script src="/${file}" defer></script>` };
}
/** Put the bar into a finished page (report pages). Calling it twice changes nothing. */
function inject(html, { href, script, report }) {
  const hi = html.indexOf('</head>'), m = /<body[^>]*>/.exec(html);
  if (hi < 0 || !m || html.includes('class="gh-bar')) return html;
  const at = m.index + m[0].length;
  return html.slice(0, hi) + CSS + '\n' + script + '\n' + html.slice(hi, at) + '\n' + bar(href, report) + html.slice(at);
}
module.exports = { CSS, bar, hit, rank, assets, inject, LINKS };
