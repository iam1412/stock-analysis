'use strict';

/**
 * report-cards.js — §7 ปัจจัยบวก/ความเสี่ยง และ §8 สรุปภาพรวม ให้กวาดตาอ่านได้ ทำตอน build ใน dist/ เท่านั้น (reports/ ไม่เปลี่ยน)
 *
 *   หัวข้อของแต่ละข้อแยกบรรทัด + เลขลำดับ · ตัวเลข % และเงินเป็นตัวหนา · ข้อความยาวย่อไว้ กดอ่านต่อได้
 *   §8: ตัวเลข 3 ช่องขึ้นก่อนข้อความ · กลยุทธ์แยกเป็นการ์ดตามคนอ่าน
 * ★ ห้ามตัดหรือแต่งข้อความ: ข้อความที่เห็น = ข้อความเดิมทุกตัว (test/build-test.js ตรวจ)
 */
const ART = require('./art.js');
const plain = (s) => String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// ตัวเลขที่มีหน่วยเงินหรือ % นอกแท็ก <b> → เน้น
const NUM = /(?:[+\-−~±]\s?)?(?:[$฿€£¥]\s?\d[\d,.]*(?:[–-][$฿€£¥]?\d[\d,.]*)?(?:\s?(?:พันล้าน|ล้านล้าน|ล้าน|แสนล้าน|[TBMK](?![A-Za-z])))?|\d[\d,.]*(?:[–-]\d[\d,.]*)?\s?%)/g;
function strongNums(html) {
  let depth = 0;
  return html.replace(/<[^>]*>|[^<]+/g, (t) => {
    if (t[0] === '<') { if (/^<(b|strong|summary|button|a)\b/i.test(t)) depth++; else if (/^<\/(b|strong|summary|button|a)>/i.test(t)) depth = Math.max(0, depth - 1); return t; }
    return depth ? t : t.replace(NUM, (m) => `<strong>${m}</strong>`);
  });
}
/** <li> → { head, body } · head มีเฉพาะเมื่อผู้เขียนคั่นหัวข้อไว้เอง ("<b>หัวข้อ:</b> …" หรือ "หัวข้อ: …") */
function splitHead(li) {
  li = li.trim();
  let m = /^<b>((?:(?!<\/b>)[\s\S])+?)\s*([:：])?\s*<\/b>\s*([:：—–]\s*)?([\s\S]*)$/.exec(li);
  if (m) return (m[2] || m[3]) && plain(m[4]) && plain(m[1]).length <= 110 ? { head: m[1], body: m[4] } : { head: '', body: li };
  m = /^([^<:：—(]{4,48}?)(?:\s*[:：]\s+|\s+—\s+)([\s\S]+)$/.exec(li);
  return m && plain(m[2]).length >= 12 ? { head: m[1], body: m[2] } : { head: '', body: li };
}
const ICON = { cat: ['tools', 'goal'], risk: ['know', 'safety'] };
function factors(sec) {
  return sec.replace(/<div class="box (cat|risk)">\s*<h3>([\s\S]*?)<\/h3>\s*<ul>([\s\S]*?)<\/ul>/g, (m, k, h, ul) => {
    const lis = [...ul.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => splitHead(x[1]));
    if (!lis.length) return m;
    return `<div class="box ${k} fx"><h3>${ICON_HTML[k] || ''}${h.replace(/<span class="ic">[\s\S]*?<\/span>/, '')}<small>${lis.length} ข้อ</small></h3><ol>` +
      lis.map((x) => `<li>${x.head ? `<b>${x.head}</b>` : ''}<div class="fold">${strongNums(x.body)}</div></li>`).join('') + '</ol>';
  });
}
const ICON_HTML = Object.fromEntries(Object.entries(ICON).map(([k, [g, n]]) => [k, ART.icon(g, n, 40)]));

// ── กลยุทธ์ ──
const WATCH = /^(?:สิ่งที่ต้อง|จุดที่ต้อง|เรื่องที่ต้อง)?(?:ติดตาม|จับตา|เฝ้าดู)/;
function strategy(zone) {
  const t = zone.replace(/<\/?p>/g, (x) => (x === '</p>' ? '\n' : '')).replace(/<b>\s*กลยุทธ์\s*:?\s*<\/b>\s*:?/, '').trim();
  // คั่นด้วยจุดเฉพาะที่อยู่นอกวงเล็บและนอกแท็ก
  const parts = []; let buf = '', p = 0, o = 0;
  for (const x of t.match(/<[^>]*>|[^<]/g) || []) {
    if (x[0] === '<' && x.length > 1) { if (/^<\//.test(x)) o--; else if (!/^<br/i.test(x)) o++; else if (!o) { parts.push(buf); buf = ''; continue; } buf += x; continue; }
    if (x === '(') p++; else if (x === ')') p = Math.max(0, p - 1);
    if (!p && o <= 0 && (x === '•' || x === '\n' || (x === '·' && / $/.test(buf)))) { parts.push(buf); buf = ''; } else buf += x;
  }
  parts.push(buf);
  const items = parts.map((x) => x.trim()).filter(plain).map(splitHead);
  return `<div class="zone zx"><h3>กลยุทธ์</h3><div class="zg">${items.map((x) => `<div${WATCH.test(plain(x.head || x.body)) ? ' class="w"' : ''}>${x.head ? `<b>${x.head}</b>` : ''}<div>${strongNums(x.body)}</div></div>`).join('')}</div></div>`;
}
function verdict(sec) {
  const g = /<div class="vgrid">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/.exec(sec), h = /<div class="verdict">\s*(?:<p class="stale[\s\S]*?<\/p>\s*)?<h2>[\s\S]*?<\/h2>/.exec(sec);
  if (!g || !h || g.index < h.index) return sec;
  const top = h.index + h[0].length, text = sec.slice(top, g.index), rest = sec.slice(g.index + g[0].length);
  return sec.slice(0, top) + g[0] + text.replace(/<p>([\s\S]*?)<\/p>/g, (m, t) => `<p class="fold">${strongNums(t)}</p>`) +
    rest.replace(/<div class="zone">([\s\S]*?)<\/div>/, (m, t) => strategy(t));
}
function cards(html) {
  const sec = (id, f) => { const a = html.indexOf(`<section id="${id}">`); if (a < 0) return; const b = html.indexOf('</section>', a); html = html.slice(0, a) + f(html.slice(a, b)) + html.slice(b); };
  sec('sec7', factors); sec('sec8', verdict);
  return html;
}

const CSS = `
.fx h3{gap:12px;font-size:18px}.fx h3 img{flex:none;mix-blend-mode:multiply}.fx h3 small{margin-left:auto;font-family:var(--body,inherit);font-size:13px;font-weight:500;color:var(--muted)}
.cr .fx ol{list-style:none;counter-reset:f;display:grid;gap:10px}
.cr .fx li{counter-increment:f;padding:12px 14px 12px 50px;border:1px solid var(--line);border-radius:14px;background:var(--card);font-weight:400}
.cr .fx li:last-child{border:1px solid var(--line)}
.cr .fx li::before{content:counter(f);left:14px;top:13px;width:24px;height:24px;display:grid;place-items:center;font-size:13px;font-weight:700;color:#fff}
.cr .fx li>b{display:block;margin-bottom:2px;font-size:15px;line-height:1.5}
.cr .fx .fold{font-size:14px;line-height:1.65;color:var(--ink)}
.fx strong,.zx strong,.verdict .fold strong{font-weight:700}
.fold.cut{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.fbtn2{min-height:40px;padding:4px 0;border:0;background:none;font:inherit;font-size:14px;font-weight:600;color:var(--blue-d);cursor:pointer;position:relative;z-index:2}
.verdict .fold{max-width:none;font-size:15px;font-weight:400;color:#f3f5f8}.verdict .fold.cut{margin-bottom:4px}.verdict .fbtn2{color:#fff;text-decoration:underline;text-underline-offset:3px;margin:0 0 10px}.fx .fbtn2{display:block;margin-bottom:-8px}
.verdict .vgrid{margin:14px 0 18px}.verdict .vcell .v{font-size:20px}
.zx{border-left:0;border-radius:16px;padding:16px 18px;margin-top:6px}.zx h3{margin:0 0 10px;font-family:var(--display);font-size:16px;color:#fff}
.zg{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px}
.zg>div{min-width:0;padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.1);font-weight:400;font-size:14px;color:#f3f5f8;overflow-wrap:anywhere}
.zg>div>b{display:block;margin-bottom:2px;font-size:14.5px}.zg>.w{box-shadow:inset 3px 0 0 #ffd180}
@media print{.fold.cut{display:block;overflow:visible}.fbtn2{display:none}}
`;
// ย่อเฉพาะข้อความที่ยาวเกิน 3 บรรทัดจริงบนจอนั้น · ไม่มี JavaScript = เห็นครบ
const JS = `<script>(function(){[].forEach.call(document.querySelectorAll('.fold'),function(e){var t=e.textContent.length;if(t<150)return;e.classList.add('cut');if(e.scrollHeight<=e.clientHeight+4){e.classList.remove('cut');return}var b=document.createElement('button');b.type='button';b.className='fbtn2';b.textContent='อ่านต่อ';b.setAttribute('aria-expanded','false');b.onclick=function(){var c=e.classList.toggle('cut');b.textContent=c?'อ่านต่อ':'ย่อ';b.setAttribute('aria-expanded',!c)};e.insertAdjacentElement('afterend',b)})})();</script>`;
module.exports = { cards, splitHead, strongNums, strategy, CSS, JS };
