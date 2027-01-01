'use strict';

/**
 * report-qa.js — "ตอบสั้น ๆ เรื่องหุ้น X" ท้ายรายงาน: การ์ดธุรกิจ มูลค่าเทียบราคา ปันผล งบ ความเสี่ยง และอันดับ (pure)
 *
 * ★ ทุกเลขมาจากข้อมูลชุดเดียวกับรายงานและการ์ด (metrics/quote/financials) ไม่มีเลขที่พิมพ์เอง ⇒ ราคาอัปเดตเมื่อไรก็ขยับตาม
 * ★ สีใช้โทเคนของรายงาน (_template/dashboard.css) · ตัวเลขใหญ่ใช้ --blue-d เท่านั้น (accent ดิบอ่านไม่ออกในบางธีม)
 */
const ART = require('./art.js');
const SP = require('./site-pages.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r2 = (v) => String(Math.round(v * 100) / 100);
const ICON = { biz: ['know', 'business'], value: ['know', 'value'], yield: ['rank', 'dividend'], fin: ['rank', 'revenue-growth'], risk: ['know', 'price-risk'] };

/** แยกคำโปรยธุรกิจเป็นข้อ (สูงสุด 4) · จุดคั่นในวงเล็บไม่แยก */
function bizOf(desc) {
  const cut = (re) => String(desc || '').split(re).map((x) => x.trim()).filter(Boolean);
  const whole = (x) => (x.match(/\(/g) || []).length === (x.match(/\)/g) || []).length;
  const a = cut(/\s+•\s+/), b = a.length > 1 ? a : cut(/\s+·\s+/);
  return (b.every(whole) ? b : a).slice(0, 4);
}
/** ตำแหน่งราคาบนแถบ 4 ช่องเท่ากัน (ส่วนเผื่อ 30% ขึ้นไป | 20–30% | 0–20% | สูงกว่ามูลค่า) เป็น % จากซ้าย */
function spot(p, fv) {
  const a = fv * 0.8, b = fv * 0.7, t = (lo, hi) => Math.min(0.94, Math.max(0.06, (p - lo) / (hi - lo)));
  const [i, x] = p <= b ? [0, t(b * 0.5, b)] : p <= a ? [1, t(b, a)] : p <= fv ? [2, t(a, fv)] : [3, t(fv, fv * 1.6)];
  return { zone: i, at: Math.round((i + x) * 250) / 10 };
}
const ZONE = ['มีส่วนเผื่อความปลอดภัย 30% ขึ้นไป', 'มีส่วนเผื่อความปลอดภัย 20% ขึ้นไป', 'ต่ำกว่ามูลค่า แต่ส่วนเผื่อยังไม่ถึง 20%', 'ยังไม่มีส่วนเผื่อความปลอดภัย'];

// zones = { m20, m30 } ข้อความราคาจากหน้ารายงานเอง (มูลค่าก่อนปัดเศษ) — คูณจากค่าที่ปัดแล้วต่างกันได้ 0.01
function value(r, zones) {
  const q = r.quote || {}, p = num(q.price), fv = num(q.fairValue), mos = num((r.metrics || {}).mos);
  if (p == null || !(fv > 0) || mos == null) return '';
  const M = (v) => SP.money(v, q.currency), z = zones || { m20: M(fv * 0.8), m30: M(fv * 0.7) }, s = spot(p, fv);
  const chip = mos === 0 ? '<span class="qt">ราคาใกล้เคียงมูลค่า</span>' : `<span class="qt ${mos > 0 ? 'pos' : 'neg'}">ราคา${mos > 0 ? 'ต่ำกว่า' : 'สูงกว่า'}มูลค่า ${r2(Math.abs(mos))}%</span>`;
  return `<p class="qn"><b>${M(fv)}</b> ต่อหุ้น ${chip}</p>` +
    `<div class="qbar"><span class="qnow" style="left:${s.at}%;transform:translateX(-${s.at}%)">ราคาตอนนี้ <b>${M(p)}</b></span><i class="qpin" style="left:${s.at}%"></i>` +
    `<div class="qz" aria-hidden="true">${ZONE.map((_, i) => `<i class="z${i}${i === s.zone ? ' on' : ''}"></i>`).join('')}</div>` +
    `<ul><li>เผื่อ 30%<b>${z.m30}</b></li><li>เผื่อ 20%<b>${z.m20}</b></li><li>มูลค่า<b>${M(fv)}</b></li></ul></div>` +
    `<p class="qs"><b>${ZONE[s.zone]}</b> ระดับราคานี้มาจากสูตร ไม่ใช่คำแนะนำให้ซื้อ</p>`;
}
/** f = finFacts ของ report-view.js */
function fin(f) {
  const bars = (b) => { const m = Math.max(...b.map(Math.abs)); return b.length > 2 && m > 0 ? `<span class="qb" aria-hidden="true">${b.map((v) => `<i${v < 0 ? ' class="neg"' : ''} style="height:${Math.max(6, Math.round(Math.abs(v) / m * 100))}%"></i>`).join('')}</span>` : ''; };
  const n = Math.max(...f.rows.map((x) => x.bars.length));
  return f.rows.map((x) => `<div class="qf"><div><span>${x.label}</span><b>${x.value}</b>${x.note ? `<span class="qt ${x.dir > 0 ? 'pos' : x.dir < 0 ? 'neg' : ''}">${x.note}</span>` : ''}</div>${bars(x.bars)}</div>`).join('') +
    `<p class="qs">รอบปีที่สิ้นสุด ${f.end}${n > 2 ? ` กราฟแท่งคือ ${n} ปีล่าสุด` : ''}</p>`;
}

/** คืน [{ k, q, html }] · more = { fin, risks: [หัวข้อความเสี่ยงในรายงาน], riskHref } */
function quickAnswers(r, zones, more = {}) {
  if (r.deal) return []; // มีดีลค้าง: ราคาขึ้นกับเงื่อนไขดีล รายงานซ่อนมูลค่าไว้ ห้ามพูดแทน
  const S = esc(r.symbol), y = num((r.metrics || {}).dividendYield), biz = bizOf(r.desc), v = value(r, zones), risks = more.risks || [], out = [];
  if (biz.length) out.push({ k: 'biz', q: `${S} ทำธุรกิจอะไร`, html: `<p class="qh">${esc(SP.shortName(r.name, r.symbol))}</p>` + (biz.length > 1 ? `<ul class="ql">${biz.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(biz[0])}</p>`) });
  if (v) out.push({ k: 'value', q: `${S} มูลค่าเหมาะสมเท่าไร`, html: v });
  // 0% แยกไม่ออกว่า "ไม่จ่าย" หรือ "รายงานไม่ได้ระบุ" ⇒ ไม่ตอบ
  if (y > 0) out.push({ k: 'yield', q: `${S} ปันผลเท่าไร`, html: `<p class="qn"><b>${r2(y)}%</b> ต่อปี</p><p>เงินลงทุน 10,000 บาท จะได้ปันผลราว <b>${Math.round(y * 100).toLocaleString('en-US')} บาท</b> ก่อนหักภาษี</p><p class="qs">คิดจากปันผลย้อนหลังเทียบราคาล่าสุด ปีต่อไปอาจจ่ายไม่เท่าเดิม</p>` });
  if (more.fin) out.push({ k: 'fin', q: `${more.fin.rows.length > 1 ? 'รายได้และกำไร' : 'กำไร'}ของ ${S}`, html: fin(more.fin) });
  if (risks.length > 1) out.push({ k: 'risk', q: `${S} มีความเสี่ยงอะไร`, html: `<ol class="ql">${risks.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${more.riskHref ? `<p class="qs"><a href="${more.riskHref}">อ่านเหตุผลในรายงาน</a></p>` : ''}` });
  return out;
}
function qaHtml(r, zones, more = {}) {
  const l = quickAnswers(r, zones, more), ranks = more.ranks || [], S = esc(r.symbol);
  const row = (ks) => { const c = l.filter((x) => ks.includes(x.k)); return c.length ? `<div class="qr">${c.map((x) => `<div class="qc q-${x.k}"><h3>${ART.icon(...ICON[x.k], 40)}${x.q}</h3>${x.html}</div>`).join('')}</div>` : ''; };
  return (l.length ? `<h2>ตอบสั้น ๆ เรื่องหุ้น ${S}</h2>${row(['biz', 'value'])}${row(['yield', 'fin', 'risk'])}` : '') +
    (ranks.length ? `<p class="qk"><span>${S} ติดอันดับ</span>${ranks.map((x) => `<a href="${x.href}"><b>ที่ ${x.at}</b> ${esc(x.label)}</a>`).join('')}</p>` : '');
}

// ใช้ใน .relstk ของ build.js (ตัวเลือกนำหน้าด้วย .relstk เพื่อชนะกติกา p/h3 ของกล่องนั้น)
const CSS = `.qr{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:14px}.qc{flex:1 1 290px;min-width:0;padding:18px 20px;background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);font-size:15px;line-height:1.65}.q-value{flex:1.5 1 440px}` +
  `.relstk .qc h3{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:16.5px;line-height:1.4}.qc h3 img{flex:none}.relstk .qc p{margin:0 0 8px;max-width:none}.relstk .qc>:last-child{margin-bottom:0}.relstk .qh{font-weight:700;font-size:16px}` +
  `.relstk .qs{color:var(--muted);font-size:13.5px}.qs b{color:var(--ink)}.relstk .qs>a{display:inline-flex;align-items:center;min-height:44px;font-size:14.5px;font-weight:600}` +
  `.qn{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}.qn>b{font-family:var(--display);font-size:34px;line-height:1.2;color:var(--blue-d);font-variant-numeric:tabular-nums}` +
  `.qt{display:inline-block;padding:2px 10px;border-radius:99px;background:var(--card-2);color:var(--ink);font-size:13.5px;font-weight:600;line-height:1.6}.qt.pos{background:var(--green-soft);color:var(--green)}.qt.neg{background:var(--red-soft);color:#b42318}` +
  `.ql{margin:0 0 8px;padding:0;list-style:none;display:grid;gap:8px}.ql li{position:relative;padding-left:18px;overflow-wrap:anywhere}ul.ql li::before{content:"";position:absolute;left:2px;top:.6em;width:8px;height:8px;border-radius:50%;background:var(--blue)}` +
  `ol.ql{counter-reset:q}ol.ql li{counter-increment:q;padding:8px 12px 8px 44px;border-radius:12px;background:var(--amber-soft)}ol.ql li::before{content:counter(q);position:absolute;left:12px;top:9px;width:22px;height:22px;border-radius:50%;background:#8a3d05;color:#fff;font-size:13px;font-weight:700;line-height:22px;text-align:center}` +
  `.qbar{position:relative;margin:14px 0 12px;padding-top:42px}.qnow{position:absolute;top:0;padding:3px 12px;border-radius:99px;background:var(--ink);color:#fff;font-size:13.5px;white-space:nowrap}.qpin{position:absolute;top:28px;width:4px;height:36px;margin-left:-2px;border-radius:4px;background:var(--ink);box-shadow:0 0 0 2px var(--card);z-index:1}` +
  `.qz{display:grid;grid-template-columns:repeat(4,1fr);gap:3px}.qz i{height:16px;opacity:.45}.qz .on{opacity:1}.qz i:first-child{border-radius:99px 0 0 99px}.qz i:last-child{border-radius:0 99px 99px 0}.z0{background:#067647}.z1{background:#3fa873}.z2{background:#e0a82e}.z3{background:#d9622b}` +
  `.qbar ul{display:flex;justify-content:space-around;margin:6px 12.5% 0;padding:0;list-style:none}.qbar li{flex:1;text-align:center;font-size:12.5px;line-height:1.45;color:var(--muted)}.qbar li b{display:block;font-size:14px;color:var(--ink);font-variant-numeric:tabular-nums}` +
  `.qf{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--line)}.qf>div{min-width:0}.qf div>span:first-child{display:block;font-size:13.5px;color:var(--muted)}.qf b{display:block;font-size:19px;line-height:1.35;font-variant-numeric:tabular-nums}.qf .qt{margin-top:4px}` +
  `.qb{flex:none;display:flex;align-items:flex-end;gap:4px;width:84px;height:56px}.qb i{flex:1;border-radius:4px 4px 0 0;background:var(--line-2)}.qb i:last-child{background:var(--blue-d)}.qb .neg,.qb .neg:last-child{background:#d92d20}` +
  `.relstk .qk{display:flex;flex-wrap:wrap;align-items:center;gap:8px;max-width:none}.qk span{font-weight:700}.relstk .qk a{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:6px 16px;border:1px solid var(--line);border-radius:99px;background:var(--card);color:var(--ink);text-decoration:none}.qk a b{color:var(--blue-d)}` +
  `@media(max-width:600px){.qr{gap:10px;margin-bottom:10px}.qc,.q-value{flex-basis:100%;padding:16px 14px}.qn>b{font-size:30px}}@media(max-width:360px){.qc,.q-value{padding:14px 10px}.qbar li b{font-size:12px}}`;

module.exports = { quickAnswers, qaHtml, bizOf, spot, CSS };
