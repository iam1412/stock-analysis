'use strict';

/**
 * report-fold.js — ทำหน้ารายงานให้สั้นลง ทำตอน build ใน dist/ เท่านั้น (reports/ ไม่เปลี่ยน)
 *
 *   1) หมวด 4 (โซนราคา) + 5 (MOS) ซ้ำกับสรุปบนสุด → หมวดเดียว: ราคาที่เผื่อ 20%/30% กับเหตุผลของรายงาน · แถบราคาและช่องคำนวณพับไว้
 *   2) ตัวเลขสำคัญ 6 ใบแรกเห็นเลย ที่เหลืออยู่หลัง "ดูตัวเลขทั้งหมด"     3) ปัจจัยหนุน/ความเสี่ยงเห็น 3 ข้อแรก
 *
 * ★ พับด้วย <details>: ข้อความยังอยู่ในหน้าครบ ใช้ได้โดยไม่มี JavaScript และแป้นพิมพ์กับโปรแกรมอ่านจอรู้จักเอง
 * ★ id เดิม (sec1–sec8) ต้องยังพาไปถูกที่: #sec5 อยู่ในหมวดที่รวมแล้ว หมวดหลังจากนั้นคง id เดิม เปลี่ยนแค่เลขที่เห็น
 */
const plain = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const SHOW = 6, MIN_HIDE = 2, LIST = 3;
const fold = (label, inner, cls = '') => `<details class="more${cls}"><summary>${label}</summary>${inner}</details>`;

/** <div …> ที่เริ่มตำแหน่ง i จนถึง </div> คู่ของมัน · ไม่ครบคู่ = '' */
function divAt(html, i) {
  if (i < 0) return '';
  const re = /<(\/?)div\b[^>]*>/g; re.lastIndex = i; let n = 0, m;
  while ((m = re.exec(html))) { n += m[1] ? -1 : 1; if (!n) return html.slice(i, re.lastIndex); }
  return '';
}
const secAt = (html, a) => { const b = a < 0 ? -1 : html.indexOf('</section>', a); return b < 0 ? null : { a, b: b + 10, t: html.slice(a, b + 10) }; };
const secOf = (html, id) => secAt(html, html.indexOf(`<section id="${id}">`));

// ตัวเลขและคำที่สรุปบนสุดบอกแล้ว — ตัดออกแล้วแทบไม่เหลืออะไร = ประโยคนั้นไม่มีเหตุผลเพิ่ม
const KNOWN = /(?:Margin of Safety|Fair Value|Deep value|MOS|FV|ส่วนเผื่อ|ความปลอดภัย|ส่วนลด|มูลค่า|ที่เหมาะสม|เหมาะสม|ประเมิน|ปัจจุบัน|ตอนนี้|ราคา|จุดซื้อ|จุด|โซน|กรอบ|เทียบ|กับ|อยู่|ระดับ|คือ|ที่|และ|จาก|ของ|มี|ยัง|ไม่|สูงกว่า|ต่ำกว่า|ติดลบ|เป้า|เฉลี่ย|นักวิเคราะห์|ราย|ซื้อ|น่าสนใจ|สะสม|ถึง|ดอลลาร์|บาท|เผื่อ|ใน|ใกล้|เคียง|ช่วง|กลาง|โดย|หมายความว่า|หมายถึง|แปลว่า|ค่า|ชัดเจน|วันนี้|เกณฑ์)/g;
const reasons = (html, min = 30) => plain(html).replace(/&[a-z]+;/g, ' ').replace(KNOWN, '').replace(/[^ก-๙A-Za-z]/g, '').length >= min;

/** หมวด 4 + 5 → หมวดเดียว · โครงไม่ตรงที่รู้จัก = คืนหน้าเดิม */
function mergeZones(html) {
  const s4 = secOf(html, 'sec4'), s5 = secOf(html, 'sec5');
  if (!s4 || !s5 || s5.a < s4.b || html.slice(s4.b, s5.a).trim()) return html;
  const gauge = divAt(s4.t, s4.t.indexOf('<div class="gauge">')), box = divAt(s5.t, s5.t.search(/<div class="mos-verdict/)), calc = divAt(s5.t, s5.t.indexOf('<div class="calc"'));
  const body = (t) => divAt(t, t.indexOf('<div class="card">')), c4 = body(s4.t), c5 = body(s5.t);
  if (!gauge || !box || !calc || !c4.includes(gauge) || !c5.includes(box) || !c5.includes(calc)) return html;
  const deal = /<div class="big"[^>]*>มีดีล</.test(box), grid = divAt(s5.t, s5.t.indexOf('<div class="grid g3">'));
  const cells = []; for (let i = grid.indexOf('<div class="metric">'); i >= 0;) { const d = divAt(grid, i); cells.push(d); i = grid.indexOf('<div class="metric">', i + d.length); }
  const lv = cells.filter((x) => /จุดซื้อ MOS [23]0%/.test(plain(x).replace(/ +/g, ' ')));
  if (!deal && lv.length !== 2) return html;
  const inner = (d) => d.slice(d.indexOf('>') + 1, d.lastIndexOf('</div>')).trim();
  const g = inner(c4).replace(gauge, '').trim(), txt = inner(divAt(box, box.indexOf('<div class="txt"')));
  const STALE = 'ราคาเปลี่ยนไปมากหลังเขียนบทวิเคราะห์นี้', st = txt.includes(STALE), dup = st && g.includes(STALE);
  const seen = [], rest = [];
  if (!deal) (reasons(txt, 20) ? seen : rest).push(`<div class="${st ? 'stale' : 'txt'}">${txt}</div>`);
  if (g && !dup) (reasons(g) ? seen : rest).push(g);
  const extra = (t, c) => t.slice(t.indexOf(c) + c.length).replace(/<\/section>$/, '').trim();   // กล่องที่ผู้เขียนแทรกท้ายหมวด
  const pre = (t, c) => { const h = divAt(t, t.indexOf('<div class="s-head">')), i = t.indexOf(h) + h.length; return t.slice(i, t.indexOf(c)).trim(); };
  const hints = [...(s4.t + s5.t).matchAll(/<div class="hint">[\s\S]*?<\/div>/g)].map((m) => m[0]).join('');
  const merged = `<section id="sec4"><span class="sec-a" id="sec5"></span>
    <div class="s-head"><div class="n">4</div><h2>ส่วนเผื่อความปลอดภัย (Margin of Safety)</h2>${hints}</div>${pre(s4.t, c4)}${pre(s5.t, c5)}
    <div class="card zn">${deal ? box : `<div class="grid g2">${lv.join('')}</div>`}${seen.join('')}
      ${fold(deal ? 'ดูแถบราคา' : 'ดูแถบราคาและลองคำนวณเอง', gauge + rest.join('') + cells.filter((x) => !lv.includes(x)).join('') + calc)}
    </div>${extra(s4.t, c4)}${extra(s5.t, c5)}
  </section>`;
  html = html.slice(0, s4.a) + merged + html.slice(s5.b);
  // เลขหมวดที่เห็นเลื่อนขึ้นหนึ่ง (id คงเดิม) · ข้อความในรายงานที่อ้างเลขหมวดเปลี่ยนตาม
  const a = html.indexOf('<section id="sec1">'), b = html.lastIndexOf('</section>');
  const up = (n) => (+n > 4 ? n - 1 : n);
  html = html.slice(0, a) + html.slice(a, b).replace(/(<div class="n">)(\d+)(<\/div>)/g, (m, x, n, y) => x + up(n) + y).replace(/(หมวด(?:ที่)?\s?)([5-8])(?!\d)/g, (m, x, n) => x + up(n)) + html.slice(b);
  return html.replace(/(<nav id="secnav"[\s\S]*?)(<\/nav>)/, (m, nav, end) => nav.replace(/<a href="#sec5">[\s\S]*?<\/a>/, '')
    .replace(/(<a href="#sec4"><b>\d+<\/b><span>)[^<]*/, (x, p) => p + 'ส่วนเผื่อ').replace(/(<a href="#sec\d+"><b>)(\d+)/g, (x, p, n) => p + up(n)) + end);
}

/** การ์ดข้อมูลสำคัญ: 6 ใบแรกตามลำดับของรายงาน ที่เหลือพับ */
function foldMetrics(html) {
  const s = secOf(html, 'sec1'); if (!s) return html;
  const grid = divAt(s.t, s.t.indexOf('<div class="grid g4">')); if (!grid) return html;
  const xs = []; for (let i = grid.indexOf('<div class="metric">'); i >= 0;) { const d = divAt(grid, i); if (!d) return html; xs.push(d); i = grid.indexOf('<div class="metric">', i + d.length); }
  if (xs.length < SHOW + MIN_HIDE) return html;
  const g = (a) => `<div class="grid g4">${a.join('')}</div>`, out = g(xs.slice(0, SHOW)).replace('g4', 'g4 kf') + fold(`ดูตัวเลขทั้งหมด (อีก ${xs.length - SHOW} รายการ)`, g(xs.slice(SHOW)), ' btn');
  return html.slice(0, s.a) + s.t.replace(grid, () => out) + html.slice(s.b);
}

/** รายการปัจจัยหนุน/ความเสี่ยง (หลัง report-cards.js จัดเป็น <ol>) */
function foldLists(html) {
  const s = secOf(html, 'sec7'); if (!s) return html;
  const t = s.t.replace(/(<div class="box (cat|risk) fx">[\s\S]*?<ol>)([\s\S]*?)<\/ol>/g, (m, head, k, lis) => {
    const a = lis.split(/(?=<li>)/).filter((x) => x.trim());
    return a.length <= LIST ? m : `${head}${a.slice(0, LIST).join('')}</ol>` + fold(`ดู${k === 'cat' ? 'ปัจจัยหนุน' : 'ความเสี่ยง'}อีก ${a.length - LIST} ข้อ`, `<ol start="${LIST + 1}" style="counter-reset:f ${LIST}">${a.slice(LIST).join('')}</ol>`, ' btn');
  });
  return html.slice(0, s.a) + t + html.slice(s.b);
}

const CSS = `
.sec-a{display:block;scroll-margin-top:62px}.zn .grid{margin-bottom:14px}.zn .txt{font-size:14px;line-height:1.7;color:var(--ink);margin-top:10px}.zn>.stale,.zn>.stale.low{margin:10px 0 0}.zn .gauge{margin-top:16px}.zn .more .metric{margin-top:14px}
.more.btn{margin-top:10px}.more.btn>summary{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:8px 16px;border:1px solid var(--line-2);border-radius:14px;background:var(--card);color:var(--blue-d);font-size:14.5px;list-style:none}.more.btn>summary::-webkit-details-marker{display:none}.more.btn>summary::after{content:"";width:8px;height:8px;margin-top:-4px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}.more.btn[open]>summary::after{margin-top:4px;transform:rotate(225deg)}.more.btn[open]>summary{margin-bottom:10px}.more>summary:focus-visible{outline:3px solid var(--blue-d);outline-offset:2px}
@media(min-width:761px){.g4.kf{grid-template-columns:repeat(3,1fr)}}@media(max-width:480px){.zn .g2{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.zn .g2 .metric{padding:13px}.zn .g2 .v{font-size:20px;overflow-wrap:anywhere}}@media print{details.more::details-content{display:block;content-visibility:visible}}
`;
const shorten = (html) => foldLists(foldMetrics(mergeZones(html)));
module.exports = { shorten, mergeZones, foldMetrics, foldLists, divAt, reasons, CSS };
