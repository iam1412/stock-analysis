'use strict';
// Top bar of every page except the home page: logo, stock search, main menu (same eight links as the home page).
// Colours and class names are fixed and start with "gh-" because report pages bring their own theme CSS.
const crypto = require('crypto');
const BRAND = 'กาวหุ้น';
const LINKS = [['/#reports', 'รายงานหุ้น', /^\/(all\/(th|us|today|screen|compare)$|rank\/)/], ['/all/tags', 'ธีมหุ้น', /^\/(all\/tags$|tag\/|group\/)/], ['/all/dividend', 'หุ้นปันผล', /^\/all\/dividend$/], ['/funds', 'กองทุน', /^\/funds(\/|$)/], ['/tools', 'เครื่องมือการเงิน', /^\/tools(\/|$)/], ['/info/knowledge', 'บทความ', /^\/(knowledge\/|info\/knowledge$)/], ['/all/ask', 'ขอหุ้น', /^\/all\/ask$/], ['/all/my', 'หุ้นของฉัน', /^\/all\/(my|port)$/]];
// Only in the folded menu of narrow screens: the wide bar has no room for more.
const MORE = [['/all/screen', 'คัดกรองหุ้น', /^\/all\/screen$/], ['/all/compare', 'เทียบหุ้น', /^\/all\/compare$/]];

// First stop of the Tab key on every page: jumps over the menu. Out of sight until it has focus.
const SKIP = '<a class="gh-skip" href="#main">ข้ามไปเนื้อหา</a>';
const SKIP_CSS = `.gh-skip{position:absolute;left:-9999px;top:8px;z-index:200;padding:10px 18px;border-radius:12px;background:#102545;color:#fff;font:600 16px/1.5 'Sarabun','Sarabun P','Sarabun R','Sarabun A','Sarabun T',system-ui,sans-serif;text-decoration:none}.gh-skip:focus{left:16px}#main:focus{outline:0}`;
// The address stays as it is (tools keep their numbers after the #) · Escape closes the menu unless another box already used the key.
const KEYS_JS = `function (menu) {
    var skip = document.querySelector('.gh-skip'), main = document.getElementById('main');
    if (skip && main) skip.addEventListener('click', function (e) { e.preventDefault(); main.focus({ preventScroll: true }); main.scrollIntoView(); });
    if (menu) document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open && !e.defaultPrevented) { menu.open = false; menu.querySelector('summary').focus(); } });
  }`;
const CSS = `<style>${SKIP_CSS}
.gh-bar{max-width:1264px;margin:0 auto;padding:8px 32px 0;position:relative;z-index:90;font:400 16px/1.5 'Sarabun','Sarabun P','Sarabun R','Sarabun A','Sarabun T',system-ui,sans-serif;color:#102545}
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
  const row = (list) => list.map(([to, label, on]) => `<a href="${to}"${on.test(href) ? ' aria-current="true"' : ''}>${label}</a>`).join(''), links = row(LINKS);
  return SKIP + `\n<div class="gh-bar${report ? ' gh-rep' : ''}"><div class="gh-in"><a class="gh-logo" href="/" aria-label="${BRAND} หน้าแรก"><img src="/static/icon.svg" alt="" width="34" height="34"><span>${BRAND}</span></a>` +
    '<form class="gh-find" role="search" action="/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>' +
    '<input type="search" placeholder="ค้นหาทั้งเว็บ" aria-label="ค้นหาหุ้น ธีม กองทุน เครื่องมือ และบทความ" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60"><div class="gh-hits" aria-live="polite" hidden></div></form>' +
    `<nav class="gh-nav" aria-label="เมนูหลัก">${links}</nav><details class="gh-more"><summary>เมนู</summary><nav aria-label="เมนูมือถือ">${row([LINKS[0], ...MORE, ...LINKS.slice(1)])}</nav></details></div></div>`;
}

// ── Search. These functions also run in the browser (ES5, no closures): embed FIND_JS, never one function alone. ──
// What people paste or type around a symbol: "$AAPL", "SET:PTT", "หุ้น ptt", "PTT.BK". Nothing left = keep the text as typed.
function tidy(text) {
  var t = text.trim(), x = t;
  for (var i = 0; i < 2; i++) x = x.replace(/^[$#@\s]+/, '').replace(/^(SET|MAI|BKK|NASDAQ|NYSE|NYSEARCA|AMEX)\s*:\s*/i, '').replace(/^หุ้น\s*/, '');
  return x.replace(/[.:](BK|BKK|US|TH)$/i, '').trim() || t;
}
// How well a stock matches the text: 0 exact symbol or nickname, 1 symbol starts with, 2 name or nickname starts with, 3 contains, -1 no match.
// "brk.b", "BRK-B" and "brk b" are the same symbol; spaces inside a name still count ("asia i…" is not "ai"). Thai tone marks are ignored.
// nick = other names people use, joined with "|" (tools/search-words.json), may be missing.
function hit(sym, name, text, nick) {
  var bare = function (x) { return x.toUpperCase().replace(/[.,'’()\/–-]/g, '').replace(/[\u0E47-\u0E4C]/g, '').trim(); }, w = bare(tidy(text)), t = w.replace(/\s/g, ''), s = bare(sym).replace(/\s/g, ''), n = bare(name);
  if (!w) return -1;
  var also = nick ? bare(nick).replace(/\s/g, '').split('|') : [];
  if (s === t || also.indexOf(t) >= 0) return 0;
  if (s.indexOf(t) === 0) return 1;
  if (n.indexOf(w) === 0 || also.some(function (x) { return x.indexOf(t) === 0; })) return 2;
  return s.indexOf(t) > 0 || n.indexOf(w) > 0 || (t.length > 2 && also.some(function (x) { return x.indexOf(t) > 0; })) ? 3 : -1;
}
// rows = [[symbol, name, nicknames]] → [[score, row]], best first
function scored(rows, text) {
  var out = [];
  rows.forEach(function (r) { var k = hit(r[0], r[1], text, r[2]); if (k >= 0) out.push([k, r]); });
  return out.sort(function (a, b) { return a[0] - b[0] || a[1][0].length - b[1][0].length || (a[1][0] < b[1][0] ? -1 : 1); });
}
function rank(rows, text, max) { return scored(rows, text).slice(0, max).map(function (x) { return x[1]; }); }
// Everything that is not a stock. rows = [[href, label, group, "word|word"]] → [[score, row]]: 0 same as the label or a word, 1 label starts with, 2 a word starts with, 3 contains.
// Latin text must start a word ("ev" is not in "revenue").
function findPages(rows, text) {
  var bare = function (x) { return x.toUpperCase().replace(/[\u0E47-\u0E4C]/g, '').replace(/[.,'’()\/&–-]+/g, ' ').replace(/\s+/g, ' ').trim(); }, one = function (x) { return x.replace(/\s/g, ''); };
  var ws = [bare(text), bare(tidy(text))].filter(function (w, i, a) { return w && a.indexOf(w) === i; }), out = [];
  rows.forEach(function (r, at) {
    var c = r.c || (r.c = [r[1]].concat(r[3] ? r[3].split('|') : []).map(bare)), best = 9;
    ws.forEach(function (w) {
      var t = one(w), latin = /^[\x20-\x7e]+$/.test(w);
      c.forEach(function (x, i) {
        var k = one(x) === t ? 0 : one(x).indexOf(t) === 0 ? (i ? 2 : 1) : w.length > 1 && (latin ? (' ' + x).indexOf(' ' + w) : x.indexOf(w)) >= 0 ? 3 : 9;
        if (k < best) best = k;
      });
    });
    if (best < 9) out.push([best, at, r]);
  });
  return out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return [x[0], x[2]]; });
}
// One short list for the search box: stocks first when equally good, at least three places for other pages. → [[score, href, bold, text]]
function findAll(stocks, pages, text, max) {
  var s = scored(stocks, text), p = findPages(pages, text);
  s = s.slice(0, Math.max(max - 3, max - p.length)); p = p.slice(0, max - s.length);
  return s.map(function (x) { return [x[0], '/' + encodeURIComponent(x[1][0]), x[1][0], x[1][1], 0]; }).concat(p.map(function (x) { return [x[0], x[1][0], x[1][1], x[1][2], 1]; }))
    .sort(function (a, b) { return a[0] - b[0] || a[4] - b[4]; });
}
const FIND_JS = [tidy, hit, scored, findPages, findAll].map(String).join('\n  ');

// Nothing loads until the reader touches the search box: names, themes and tools on focus, funds and glossary words when typing starts.
const js = (listUrl, moreUrl) => `(function () {
  var form = document.querySelector('.gh-find'); if (!form) return;
  var q = form.querySelector('input'), box = form.querySelector('.gh-hits'), menu = document.querySelector('.gh-more'), list = null, more = [], wait = {}, old = false;
  ${FIND_JS}
  (${KEYS_JS})(menu);
  function get(url, done) {
    return wait[url] || (wait[url] = fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) { done(d); show(); }).catch(function (e) { wait[url] = null; if (e === 404) { old = true; show(); } }));
  }
  function load() {
    var a = get(${JSON.stringify(listUrl)}, function (d) { list = d; });
    return q.value.trim() ? Promise.all([a, get(${JSON.stringify(moreUrl)}, function (d) { more = d; })]) : a;
  }
  function find(max) { return list ? findAll(list.s, list.p.concat(more), q.value, max) : []; }
  function all() { return '/#q=' + encodeURIComponent(q.value.trim()); }
  function link(href, text, bold) {
    var a = document.createElement('a'), b; a.href = href;
    if (bold) { b = document.createElement('b'); b.textContent = bold; a.appendChild(b); }
    a.appendChild(document.createTextNode(text)); box.appendChild(a);
  }
  function show() {
    var w = q.value.trim(); if (w && box.contains(document.activeElement)) return; box.textContent = '';
    // หน้าเปิดค้างข้ามการอัปเดตเว็บ ไฟล์รายชื่อเก่าไม่มีแล้ว
    if (w && !list && old) { link(location.href, 'หน้านี้เก่าแล้ว โหลดหน้าใหม่ ›'); box.lastChild.addEventListener('click', function (e) { e.preventDefault(); location.reload(); }); box.hidden = false; return; }
    if (!w || !list) { box.hidden = true; return; }
    var hits = find(8);
    hits.forEach(function (r) { link(r[1], r[3], r[2]); });
    link(all(), hits.length ? 'ดูผลค้นหาทั้งหมด ›' : 'ไม่พบชื่อนี้ ลองค้นตามธีมในหน้าแรก ›');
    if (!hits.length) link('/all/ask#q=' + encodeURIComponent(tidy(w).slice(0, 12)), 'หรือขอให้เราวิเคราะห์หุ้นตัวนี้ ›');
    box.hidden = false;
  }
  q.addEventListener('focus', function () { load(); show(); });
  q.addEventListener('input', function () { load(); show(); });
  form.addEventListener('submit', function (e) {
    e.preventDefault(); if (!q.value.trim()) return;
    load().then(function () { var h = find(2); location.assign(h[0] && (h[0][0] === 0 || h.length === 1) ? h[0][1] : all()); });
  });
  form.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); box.hidden = true; q.focus(); return; }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || box.hidden) return;
    var a = [].slice.call(box.querySelectorAll('a')), i = a.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault(); (i < 0 ? q : a[Math.min(i, a.length - 1)]).focus();
  });
  document.addEventListener('click', function (e) { if (!form.contains(e.target)) box.hidden = true; if (menu && !menu.contains(e.target)) menu.open = false; });
  form.addEventListener('focusout', function (e) { if (e.relatedTarget && !form.contains(e.relatedTarget)) box.hidden = true; });
})();
`;
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 8);
/** rows = [[symbol, name, nicknames]] · pages and more = [[href, label, group, words]] (more = the long tail, loaded later) → files for dist and the script tag for every page */
function assets(rows, pages = [], more = []) {
  const put = (name, x) => { const s = JSON.stringify(x); return [`assets/${name}-${hash(s)}.json`, s]; };
  const list = put('find', { s: rows, p: pages }), rest = put('findmore', more), code = js('/' + list[0], '/' + rest[0]), file = 'static/site/head.js', app = require('./site-app.js').APP;   // ชื่อคงที่: หุ้นใหม่เปลี่ยนไฟล์นี้ ไม่เปลี่ยนทุกหน้า
  return { list: '/' + list[0], more: '/' + rest[0], files: [list, rest, [file, code + app]], script: `<script src="/${file}" defer></script>` };
}
/** Put the bar into a finished page (report pages). Calling it twice changes nothing. */
function inject(html, { href, script, report }) {
  const hi = html.indexOf('</head>'), m = /<body[^>]*>/.exec(html);
  if (hi < 0 || !m || html.includes('class="gh-bar')) return html;
  const at = m.index + m[0].length;
  return html.slice(0, hi) + CSS + '\n' + script + '\n' + html.slice(hi, at) + '\n' + bar(href, report) + html.slice(at);
}
module.exports = { CSS, SKIP, SKIP_CSS, KEYS_JS, bar, tidy, hit, rank, findPages, findAll, FIND_JS, assets, inject, LINKS, MORE };
