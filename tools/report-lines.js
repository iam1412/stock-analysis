'use strict';

/**
 * report-lines.js — บรรทัดเสริมของหน้ารายงาน คิดจากตัวเลขในรายงานเท่านั้น (r.val จาก method-page.js valuationOf) ทำตอน build ใน dist/
 *   ไม่มีข้อมูลพอ = คืนค่าว่างหรือหน้าเดิม ไม่เดา
 */
const DV = require('./derived-values.js');
const RV = require('./report-values.js');
const AH = require('./analysis-history.js');
const SF = require('./site-footer.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

const near = (a, b) => b > 0 && Math.abs(a / b - 1) < 0.02;
const weigh = (legs) => legs.reduce((a, l) => a + l.weight, 0);
const BOOK_SALES = new Set(['pbv', 'ps', 'evsales', 'ri']);

/** กำไรต่อหุ้นที่ราคานี้ต้องใช้ ตาม P/E ของรายงานเอง → { pe, need, base, fwd, pct } | null
 *  ไม่แสดงเมื่อขาดทุน มีดีลค้าง อิงมูลค่าบัญชีหรือยอดขายเป็นหลัก ใช้ P/E หลายค่า หรือฐานกำไรไม่ตรงกับที่รายงานบอก */
function expects({ deal, val }) {
  if (deal || !val || !(val.eps > 0) || !(val.px > 0) || val.scn.driver !== 'eps' || val.scn.exit !== 'pe') return null;
  const fv = val.legs.filter((l) => l.role === 'fv' && l.weight > 0), xs = fv.filter((l) => l.method === 'pe'), { inputs = {}, override: o, value } = xs[0] || {}, pe = inputs.multiple;
  if (!(pe > 0) || xs.some((l) => l.inputs.multiple !== pe || l.value !== value) || inputs.multipleSource === 'current' || weigh(xs) < weigh(fv.filter((l) => BOOK_SALES.has(l.method)))) return null;
  const base = value / pe, fx = val.fx || 1;
  if (!(base > 0) || (!inputs.base && ![val.eps, val.eps * fx, (o || {}).eps, (o || {}).eps * fx].some((e) => near(base, e)))) return null;
  const need = val.px / pe, pct = (need / base - 1) * 100;
  return pct > 900 ? null : { pe, need, base, fwd: inputs.base === 'epsForward', pct };
}
function implied(r) {
  const x = expects(r); if (!x) return '';
  const M = (v) => RV.CUR_SYMBOL[r.val.currency] + RV.fmtPerShare(v), used = `${x.fwd ? 'กำไรคาดการณ์' : ''}ที่รายงานใช้ (${M(x.base)})`, p = Math.round(Math.abs(x.pct));
  const say = p < 2 ? `ใกล้เคียงกับ${used}` : x.pct > 0 ? `สูงกว่า${used} อยู่ ${p}%` : `ต่ำกว่า${used} อยู่ ${p}%`;
  return `<p class="qx"><b>ราคานี้คาดหวังอะไร</b> ที่ P/E ${x.pe} เท่าตามรายงาน ราคานี้${x.pct > 0 && p >= 2 ? 'ต้องมี' : 'คิดเป็น'}กำไรต่อหุ้น ${M(x.need)} ${say} <a rel="nofollow" href="/tools/expect?s=${encodeURIComponent(r.symbol)}&amp;eps=${+x.base.toPrecision(4)}&amp;pe=${x.pe}">กำไรต้องโตปีละเท่าไร</a></p>`;
}

/** วิธีประเมินให้มูลค่าต่างกัน 10% ขึ้นไปและราคาอยู่ระหว่างนั้น → { lo, hi, n } | null */
function range({ deal, val }) {
  const xs = deal || !val ? [] : val.legs.filter((l) => l.role === 'fv' && l.weight > 0 && l.value > 0).map((l) => l.value), lo = Math.min(...xs), hi = Math.max(...xs);
  return xs.length > 1 && hi / lo >= 1.1 && val.px > lo && val.px < hi ? { lo, hi, n: xs.length } : null;
}
function rangeLine(r) {
  const x = range(r); if (!x) return '';
  const M = (v) => RV.CUR_SYMBOL[r.val.currency] + RV.fmtPrice(v);
  return `<p class="qx">กรอบมูลค่าจาก ${x.n} วิธี <b>${M(x.lo)} ถึง ${M(x.hi)}</b></p>`;
}

/** มูลค่าเหมาะสมครั้งก่อน → ครั้งนี้ · e = รายการใน analysis-history.json · from = [วันวิเคราะห์, ราคาวันนั้น] ไว้ปรับเมื่อแตกหุ้นหลังวิเคราะห์ */
function history(r, e, from, thDate) {
  const q = r.quote || {};
  if (r.deal || !e || e.to !== r.analysisDate || !from || from[0] !== e.to || !(q.fairValue > 0)) return '';
  const b = AH.onBasis(e.fv, from, r.chart, q.price); if (!b) return '';
  const M = (v) => RV.CUR_SYMBOL[q.currency] + RV.fmtPrice(v), p = Math.round(Math.abs(q.fairValue / b.fv - 1) * 100), same = M(b.fv) === M(q.fairValue);
  return `<p class="qx"><b>เปลี่ยนจากครั้งก่อน</b> มูลค่าเหมาะสม ${same ? `เท่าเดิม ${M(q.fairValue)} (${thDate(e.d)} และ ${thDate(e.to)})` : `${M(b.fv)} (${thDate(e.d)}) เป็น ${M(q.fairValue)} (${thDate(e.to)})${p ? ` ${q.fairValue > b.fv ? 'เพิ่มขึ้น' : 'ลดลง'} ${p}%` : ''}`}${e.why ? ` เหตุผล: ${esc(e.why)}` : ''}</p>`;
}

const trust = (sym) => `<p class="trust"><a rel="nofollow" href="/all/compare?s=${encodeURIComponent(sym)}">เทียบกับหุ้นอื่น</a> · <a href="/info/method">วิธีประเมินมูลค่า</a> · <a href="${SF.errorMail(sym)}">รายงานข้อผิดพลาด</a></p>`;

const CSS = '.trust{margin:2px 6px 0;font-size:14px;color:var(--muted)}.trust a{display:inline-block;padding:11px 0;color:#1557b0;font-weight:600}#summary .qx{margin:12px 0 0;padding-top:10px;border-top:1px solid var(--line);font-size:14px;line-height:1.65;overflow-wrap:anywhere}#summary .qx a{display:inline-block;padding:4px 0;color:#1557b0;font-weight:600}.scn .ret small{display:block;margin-top:2px;font-size:13px;font-weight:500;line-height:1.5;color:var(--muted)}';
module.exports = { returns, expects, implied, range, rangeLine, history, trust, CSS };
