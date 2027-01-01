'use strict';

/**
 * report-lines.js — บรรทัดเสริมของหน้ารายงาน คิดจากตัวเลขในรายงานเท่านั้น (r.val จาก method-page.js valuationOf) ทำตอน build ใน dist/
 *   ไม่มีข้อมูลพอ = คืนค่าว่างหรือหน้าเดิม ไม่เดา
 */
const DV = require('./derived-values.js');
const shown = (s) => parseFloat(s.replace('−', '-'));

// ใบที่ผู้เขียนบวกปันผลไว้ในราคาเป้าแล้ว (ข้อมูลเก็บ divIncluded = false เพราะ build ไม่ต้องบวกซ้ำ)
const DIV_IN_TARGET = new Set(['PRINC', 'VGI']);

/** ผลตอบแทนทุกฉากเป็นรูปเดียว: รวมทั้งช่วง · เฉลี่ยต่อปีแบบทบต้น · รวมปันผลหรือไม่ */
function returns(html, { symbol, val }) {
  const a = html.indexOf('<section id="sec6">'), b = a < 0 ? -1 : html.indexOf('</section>', a), s = val && val.scn;
  if (b < 0 || !s || !(s.years > 0)) return html;
  let sec = html.slice(a, b), i = 0;
  const re = /<div class="ret[^"]*">[\s\S]*?<\/div>/g;
  if ((sec.match(re) || []).length !== s.cases.length || !s.cases.every((c) => Number.isFinite(c.total) && c.total > -100)) return html;
  const hint = (/<div class="hint">[\s\S]*?<\/div>/.exec(sec) || [''])[0];
  const div = s.div || (DIV_IN_TARGET.has(symbol) && /[•·] รวมปันผล/.test(hint)) ? 'รวมปันผลแล้ว' : val.dps === 0 ? 'บริษัทไม่จ่ายปันผล' : 'ไม่รวมปันผล';
  sec = sec.replace(re, () => {
    const total = DV.fmtMos(s.cases[i++].total), t = shown(total);   // ต่อปีคิดจากเลขที่แสดง แบบเดียวกับ report-values.js
    const year = s.years > 1 ? `เฉลี่ยปีละ ${DV.fmtMos((Math.pow(1 + t / 100, 1 / s.years) - 1) * 100)} · ` : '';
    return `<div class="ret ${t < 0 ? 'neg' : 'pos'}">${total} ใน ${s.years} ปี<small>${year}${div}</small></div>`;
  }).replace(hint || '\0', () => hint.replace(/\s*[•·]\s*(?:ไม่)?รวมปันผล(?=\s*(?:[•·<]|$))/g, ''));
  return html.slice(0, a) + sec + html.slice(b);
}

const CSS = '.scn .ret small{display:block;margin-top:2px;font-size:13px;font-weight:500;line-height:1.5;color:var(--muted)}';
module.exports = { returns, CSS };
