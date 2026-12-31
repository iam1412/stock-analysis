'use strict';
/**
 * fund-pages.js — กองทุนรวม: หน้ารวม /funds /funds/rmf /funds/thai-esg /funds/foreign-dividend และหน้ารายกอง /funds/<ชื่อย่อ>
 *   ข้อมูล: funds.json (หนังสือชี้ชวนรายเดือน) + funds-nav.json (ราคาต่อหน่วยรายวัน) จาก tools/fetch-funds.js · pure: รับข้อมูล คืนหน้า
 *
 * ★ แสดงข้อเท็จจริงเท่านั้น ไม่มีคะแนน ดาว "กองแนะนำ" หรือลิงก์ซื้อ (docs/funds.md)
 * ★ null = "ไม่มีข้อมูล" ห้ามเดา · 0 คือศูนย์จริง ห้ามรวมกับช่องว่าง
 * ★ ห้ามใส่ชื่อหรือโลโก้ของหน่วยงานกำกับในหน้า จนกว่าจะได้รับความยินยอมเป็นหนังสือ
 */
const ART = require('./art.js');
const RULES = require('./tax-rules.json');
const HUB = { href: '/funds', label: 'กองทุนรวม' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MON[m - 1]} ${y + 543}`; };
const NONE = '<span class="fno">ไม่มีข้อมูล</span>';
const slugOf = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
const has = (v) => typeof v === 'number' && Number.isFinite(v);
const pct = (v, plus) => (has(v) ? (v < 0 ? '−' : plus && v > 0 ? '+' : '') + Math.abs(v).toFixed(2) + '%' : NONE);
const ret = (v) => (has(v) ? `<span class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${pct(v, true)}</span>` : NONE);
const big = (v) => (!has(v) ? NONE : v >= 1e9 ? (v / 1e9).toFixed(2) + ' พันล้านบาท' : v >= 1e5 ? (v / 1e6).toFixed(1) + ' ล้านบาท' : v.toLocaleString('en-US') + ' บาท');
const T = { RMF: 'RMF', TESG: 'Thai ESG', TESGX: 'Thai ESGX', DIV: 'จ่ายปันผล', RED: 'ขายคืนอัตโนมัติ', HD: 'เน้นหุ้นปันผล' };
const PAYOUT = ['DIV', 'RED', 'HD'], abroad = (f) => PAYOUT.includes(f.t[0]);
const POL = { 'ตราสารทุน': 'หุ้น', 'ผสม': 'ผสม', 'ตราสารหนี้': 'ตราสารหนี้', 'ทรัพย์สินทางเลือก': 'ทางเลือก' };
const AT = { th: 'ไทย', out: 'ต่างประเทศ', mix: 'ไทยและต่างประเทศ' };
const clsName = (c) => (c.c === 'main' ? 'หน่วยหลัก' : c.c);
const median = (xs) => { const s = xs.filter(has).sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
// ★ ค่าใช้จ่ายรวมที่เก็บจริง = 0 คือยังไม่สรุป (กองเพิ่งตั้ง หรือค่าจัดการไม่เป็นศูนย์แต่ยอดรวมเป็นศูนย์) → "ไม่มีข้อมูล" ไม่ใช่กองที่ถูกที่สุด
const total = (c) => { const v = (c.fee.total || [])[0]; return has(v) && v > 0 ? v : null; };

// ปันผลที่จ่ายจริงใน 12 เดือน เทียบกับราคาล่าสุดของหน่วยนั้น · ไม่มีรายการ = null (ต้นทางไม่ยืนยันว่าไม่จ่าย)
const twin = (a, b) => !!a.master && (a.master === b.master || (JEPQ.test(a.master) && JEPQ.test(b.master || ''))); // กองหลักเดียวกัน
const paidPct = (c) => { const s = (c.paid || []).reduce((a, [, v]) => a + v, 0); return s > 0 && c.nav && c.nav[1] > 0 ? s / c.nav[1] * 100 : null; };

/** รวม NAV เข้ากับกอง · หน่วยที่ใช้แสดงบนหัวหน้า = หน่วยที่มีเงินมากที่สุด (เขียนชื่อหน่วยกำกับเสมอเมื่อมีหลายหน่วย) */
function join(funds, navs) {
  return funds.map((f) => {
    const n = navs[f.id] || {}, cls = f.cls.map((c) => ({ ...c, nav: n[c.c] || null }));
    const main = cls.slice().sort((a, b) => ((b.nav && b.nav[2]) || 0) - ((a.nav && a.nav[2]) || 0))[0];
    const size = cls.some((c) => c.nav && has(c.nav[2])) ? cls.reduce((a, c) => a + ((c.nav && c.nav[2]) || 0), 0) : null;
    return { ...f, cls, main, size, href: '/funds/' + f.s, pol: POL[f.pol] || f.pol };
  });
}
const tag = (f) => [...f.t.map((x) => T[x]), f.pol, f.at && 'ลงทุนใน' + AT[f.at], f.idx && 'กองดัชนี'].filter(Boolean);
// ไอคอนประเภทกอง และไอคอนหน้าหัวข้อ (ตาม id ของการ์ด)
const KIND = { RMF: 'rmf', TESG: 'thaiesg', TESGX: 'thaiesg', DIV: 'paydiv', RED: 'redeem', HD: 'growdiv' };
const ICON = { return: ['fund', 'returns'], risk: ['fund', 'risk'], fee: ['tools', 'fee'], mid: ['tools', 'fee'], hold: ['fund', 'holdings'], about: ['fund', 'info'], near: ['tools', 'fundcompare'] };
const card = (id, h, body, sub, ic = ICON[id]) => `<section class="fcard" id="${id}"><h2>${ic ? ART.icon(...ic, 34) : ''}${h}</h2>${sub ? `<p class="fsub">${sub}</p>` : ''}${body}</section>`;
const table = (heads, rows, cls = '') => `<table class="ftab${cls ? ' ' + cls : ''}"><thead><tr>${heads.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td class="num">${v}</td>` : `<th scope="row">${v}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;

const SPAN = [['3m', '3 เดือน'], ['6m', '6 เดือน'], ['1y', '1 ปี'], ['3y', '3 ปี ต่อปี'], ['5y', '5 ปี ต่อปี'], ['10y', '10 ปี ต่อปี'], ['inc', 'ตั้งแต่ตั้งกอง']];
function returns(c) {
  const p = c.perf, row = (k, l) => [l, ret(p.f[k]), ret(p.b[k]), ret(p.g[k])], any = (k) => has(p.f[k]) || has(p.b[k]) || has(p.g[k]);
  const a = SPAN.filter(([k]) => any(k)), ys = [...new Set([p.f, p.b, p.g].flatMap(Object.keys))].filter((k) => /^20/.test(k) && any(k)).sort().reverse();
  if (!a.length && !ys.length) return `<p>${NONE} กองที่เพิ่งตั้งอาจยังไม่ครบช่วงเวลาที่ต้องรายงาน</p>`;
  const heads = (h) => [h, 'กองนี้', 'ตัวชี้วัด', 'กลุ่มเดียวกัน'];
  return (a.length ? table(heads('ช่วงเวลา'), a.map(([k, l]) => row(k, l)), 'f4') : '') + (ys.length ? `<details class="fdet"><summary>ดูรายปี</summary>${table(heads('ปี'), ys.map((y) => row(y, String(+y + 543))), 'f4')}</details>` : '');
}
function risk(c) {
  const sd = ['1y', '3y', 'inc'].map((k) => [k, c.perf.sf[k]]).find(([, v]) => has(v));
  const rows = [['เคยลดลงลึกสุด', pct(c.mdd)], ['เวลาที่ใช้ฟื้นกลับ', c.rec ? esc(c.rec) : NONE], ['ความผันผวน' + (sd ? { '1y': ' 1 ปี', '3y': ' 3 ปี', inc: ' ตั้งแต่ตั้งกอง' }[sd[0]] : ''), sd ? pct(sd[1]) : NONE], ['Sharpe Ratio', has(c.sharpe) ? c.sharpe.toFixed(2).replace('-', '−') : NONE]];
  if (has(c.te)) rows.push(['ห่างจากดัชนี (Tracking Error)', pct(c.te)]);
  if (has(c.fx)) rows.push(['ป้องกันค่าเงิน', pct(c.fx)]);
  if (has(c.ytm) && c.ytm > 0) rows.push(['ผลตอบแทนตราสารในพอร์ต (YTM)', pct(c.ytm)]);
  if (c.dur) rows.push(['อายุเฉลี่ยของตราสาร', esc(c.dur)]);
  return table(['ค่า', 'กองนี้'], rows);
}
const FEE = [['mgmt', 'ค่าจัดการ ต่อปี'], ['total', 'รวมทุกอย่าง ต่อปี'], ['front', 'ตอนซื้อ'], ['back', 'ตอนขาย'], ['swin', 'สับเปลี่ยนเข้า'], ['swout', 'สับเปลี่ยนออก']];
// ★ ต้นทางส่งค่าธรรมเนียมรายครั้งแบบ "200 บาทต่อรายการ" มาเป็นเลข 200 เฉย ๆ ไม่มีหน่วย (ตรวจกับหมายเหตุในหนังสือชี้ชวน 1 ม.ค. 70)
//   ค่าที่เป็นร้อยละจริงสูงสุด 5 · ค่าที่เหลือคือ 200 กับ 300 → ตั้งแต่ 20 ขึ้นไปอ่านเป็นบาท
const feeVal = (k, v) => (has(v) && v >= 20 && !/^(mgmt|total)$/.test(k) ? v.toLocaleString('en-US') + ' บาท' : pct(v));
function fees(c) {
  const rows = FEE.filter(([k]) => c.fee[k] || !/^sw/.test(k)).map(([k, l]) => [l, feeVal(k, k === 'total' ? total(c) : (c.fee[k] || [])[0]), feeVal(k, (c.fee[k] || [])[1])]);
  const baht = rows.some((x) => /บาท/.test(x[1] + x[2])), over = Object.values(c.fee).some(([a, b]) => has(a) && has(b) && a > b);
  return table(['รายการ', 'เก็บจริง', 'เพดาน'], rows) + (baht ? '<p class="fsub">ช่องที่เป็นบาทคิดต่อหนึ่งรายการ บางกองเก็บเฉพาะเมื่อย้ายไปบริษัทจัดการอื่น อ่านเงื่อนไขในหนังสือชี้ชวน</p>' : '') + (over ? '<p class="fsub">มีช่องที่เก็บจริงสูงกว่าเพดานตามข้อมูลที่บริษัทจัดการยื่นไว้ ตรวจกับหนังสือชี้ชวนอีกครั้ง</p>' : '');
}
function holds(f, live) {
  const up = f.alloc.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), sum = up.reduce((a, [, v]) => a + v, 0);
  const bar = up.length ? `<div class="fbar" aria-hidden="true">${up.map(([, v], i) => `<i class="c${Math.min(i, 4)}" style="width:${(v / sum * 100).toFixed(2)}%"></i>`).join('')}</div><ul class="fmix">${f.alloc.slice().sort((a, b) => b[1] - a[1]).map(([n, v], i) => `<li><i class="c${Math.min(i, 4)}"></i>${esc(n)} <b>${pct(v)}</b></li>`).join('')}</ul>` : '';
  const top = f.top.length ? table([`${f.top.length} อันดับแรก`, 'สัดส่วน'], f.top.map(([n, v]) => [esc(n), pct(v)])) : '';
  const th = f.port ? f.port.th.filter(([s, v]) => live.has(s) && v >= 0.5).slice(0, 12) : [];
  return (bar + top || `<p>${NONE}</p>`) + (th.length ? `<h3>หุ้นไทยในกองนี้ที่เรามีรายงาน</h3><p class="fsub">สัดส่วน ณ ${thDate(f.port.at)} กดเพื่อดูมูลค่าเหมาะสม</p><div class="fchips">${th.map(([s, v]) => `<a href="/${encodeURIComponent(s)}">${esc(s)} <span>${v.toFixed(1)}%</span></a>`).join('')}</div>` : '');
}
function taxBox(f) {
  const C = RULES.tax.caps, E = C.esg['2570'], n = (v) => v.toLocaleString('en-US');
  const li = {
    RMF: [`หักได้ ${C.rmfPct}% ของรายได้ รวมกองทุนเกษียณอื่นไม่เกิน ${n(C.retire)} บาทต่อปี`, `ขายได้เมื่อครบ ${C.rmfHold} ปีนับจากวันซื้อครั้งแรก และอายุครบ ${C.rmfAge} ปี`, 'ซื้ออย่างน้อยปีละครั้ง เว้นติดกันเกิน 1 ปีไม่ได้'],
    TESG: [`หักได้ ${C.esgPct}% ของรายได้ ไม่เกิน ${n(E.max)} บาทต่อปี แยกจาก RMF`, `ถือ ${E.hold} ปีนับจากวันที่ซื้อแต่ละก้อน`, `เงินที่ซื้อปี 2567 ถึง 2569 ถือ ${C.esg['2569'].hold} ปี`],
    TESGX: ['ช่วงซื้อเพื่อใช้สิทธิลดหย่อนปิดไปแล้วตั้งแต่ 30 มิ.ย. 2568', 'ผู้ที่ถืออยู่ย้ายได้เฉพาะไปกอง Thai ESGX ด้วยกัน', 'ถามวันครบกำหนดของแต่ละก้อนจากบริษัทจัดการ'],
  };
  const red = '<li>เงินที่ได้คือการขายหน่วยของคุณเอง จำนวนหน่วยจึงลดลงทุกครั้ง</li><li>กฎกระทรวง ฉบับที่ 126 ข้อ 2 (32) ยกเว้นภาษีกำไรจากการขายหน่วยลงทุนให้บุคคลธรรมดา</li><li>เรายังไม่พบหนังสือตอบของกรมสรรพากรที่พูดถึงการขายคืนอัตโนมัติโดยตรง ถ้าเงินก้อนใหญ่ให้ถามก่อน</li><li>จำนวนครั้งและจำนวนเงินขึ้นอยู่กับบริษัทจัดการ ไม่ได้รับประกัน</li>';
  const way = { DIV: ['เงินปันผลและภาษี', `<li>ปันผลถูกหักภาษี ${RULES.tax.abroad.fundDiv}% ตอนจ่าย</li><li>ราคาต่อหน่วยลดลงเท่ากับปันผลที่จ่ายออกมา</li><li>กำไรจากการขายหน่วยลงทุนได้รับยกเว้นภาษีสำหรับบุคคลธรรมดา</li>`], RED: ['ขายคืนอัตโนมัติและภาษี', red], HD: ['เงินระหว่างทางและภาษี', '<li>หน่วยนี้ไม่จ่ายปันผล กองเก็บเงินที่ได้ไว้ลงทุนต่อในกอง</li><li>ถ้าต้องการใช้เงิน ให้สั่งขายหน่วยเอง</li><li>กำไรจากการขายหน่วยลงทุนได้รับยกเว้นภาษีสำหรับบุคคลธรรมดา</li>'] };
  const flow = ART.fig('fund', 'redeem-flow', 'กองขายหน่วยบางส่วนแล้วโอนเงินให้ หน่วยที่เหลือจึงน้อยลง', 'ตัวอย่าง มี 4 หน่วย กองขายคืน 1 หน่วย คุณได้เงินเข้าบัญชีและเหลือ 3 หน่วย');
  if (abroad(f)) return f.t.map((x, i) => card('tax' + (i ? '-' + x.toLowerCase() : ''), way[x][0], `${x === 'RED' ? flow : ''}<ul class="fli">${way[x][1]}<li>กองนี้ใช้ลดหย่อนภาษีไม่ได้</li></ul>${i ? '' : `<p><a class="fbtn main" href="${JEPQ.test(f.master || '') ? '/tools/jepq' : '/tools/stockfund?f=' + codeOf(f)}">${JEPQ.test(f.master || '') ? 'เทียบกับซื้อ JEPQ เอง' : 'เทียบกับหุ้นที่คุณสนใจ'}</a></p>`}`, '', ['fund', KIND[x]])).join('\n');
  return f.t.map((x) => card('tax' + (x === f.t[0] ? '' : '-' + x.toLowerCase()), `เงื่อนไขลดหย่อน ${T[x]}`, `<ul class="fli">${li[x].map((s) => `<li>${s}</li>`).join('')}</ul>${x === 'TESGX' ? '' : '<p><a class="fbtn main" href="/tools/taxfund">คำนวณสิทธิและวันที่ขายได้</a></p>'}`, '', ['fund', KIND[x]])).join('\n');
}
const JEPQ = /nasdaq equity premium income/i, codeOf = (f) => slugOf(f.main.c === 'main' ? f.a : f.main.c);
function paidCard(c) {
  if (c.t !== 'DIV') return '';
  const xs = c.paid || [], sum = xs.reduce((a, [, v]) => a + v, 0), p = paidPct(c);
  return card('paid', 'ปันผลที่จ่ายใน 12 เดือน', xs.length ? table(['วันที่จ่าย', 'บาทต่อหน่วย'], [...xs.map(([d, v]) => [thDate(d), v.toFixed(4)]), [`<b>รวม ${xs.length} ครั้ง</b>`, `<b>${sum.toFixed(4)}</b>`]]) + (has(p) ? `<p class="fsub">รวมเป็น ${pct(p)} ของราคาล่าสุด ก่อนหักภาษี ยอดนี้อาจรวมกำไรจากราคาที่กองแจกออกมา ปีต่อไปอาจจ่ายมากหรือน้อยกว่านี้ หรือไม่จ่าย</p>` : '') : '<p>ไม่พบรายการจ่ายใน 12 เดือนที่ผ่านมา กองนี้มีนโยบายจ่ายปันผล แต่จะจ่ายเมื่อไรขึ้นอยู่กับบริษัทจัดการ</p>');
}
// ปุ่มเอกสารเป็นลิงก์นอกเว็บ: สร้างด้วย JS ตามกติกาของเว็บ (check-site) · เปิดเฉพาะ https
const PDF_JS = `<script>(function(){[].forEach.call(document.querySelectorAll('[data-pdf]'),function(e){var u=e.getAttribute('data-pdf');if(!/^https:\\/\\//.test(u))return;var a=document.createElement('a');a.className='fbtn';a.href=u;a.target='_blank';a.rel='noopener nofollow';a.textContent=e.getAttribute('data-t');e.replaceWith(a)})})();</script>`;

function fundPage(f, ctx) {
  const c = f.main, many = f.cls.length > 1, one = c.perf.f['1y'], kind = (abroad(f) ? 'หุ้นต่างประเทศ ' : '') + f.t.map((x) => T[x]).join(' / '), fact = c.at || f.fact;
  const said = [has(one) && `ผลตอบแทน 1 ปี ${pct(one, true)}`, has(total(c)) && `ค่าใช้จ่ายรวม ${pct(total(c))} ต่อปี`, f.risk && `ความเสี่ยงระดับ ${f.risk} จาก 8`].filter(Boolean);
  const boxes = [
    ['ราคาต่อหน่วยล่าสุด', c.nav ? c.nav[1].toFixed(4) : NONE, c.nav ? `บาท · ${thDate(c.nav[0])}` : ''],
    ['ค่าใช้จ่ายรวมที่เก็บจริง', pct(total(c)), 'ต่อปี หักจากราคาต่อหน่วยแล้ว'],
    ['ระดับความเสี่ยง', f.risk ? `${f.risk} <small>จาก 8</small>` : NONE, f.risk ? `<span class="frisk" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<i${i === f.risk ? ' class="on"' : ''}>${i}</i>`).join('')}</span>` : ''],
    ['ผลตอบแทน 1 ปี', ret(one), has(c.perf.b['1y']) ? `ตัวชี้วัด ${pct(c.perf.b['1y'], true)}` : fact ? `ณ ${thDate(fact)}` : ''],
  ];
  const near = ctx.near(f);
  const info = [['บริษัทจัดการ', f.amc && 'บลจ. ' + esc(f.amc)], ['ขนาดกองทุน', has(f.size) && big(f.size)], ['ตั้งกองเมื่อ', f.since && thDate(f.since)], ['กองทุนหลัก', f.master && esc(f.master) + (f.mc ? ` (${esc(f.mc)})` : '')], ['ซื้อขั้นต่ำ', c.min && has(c.min[0]) && `${c.min[0].toLocaleString('en-US')} ${c.min[1] === 'THB' || !c.min[1] ? 'บาท' : esc(c.min[1])}`], ['จ่ายปันผล', c.div == null ? null : c.div ? 'จ่าย' : 'ไม่จ่าย']].filter(([, v]) => v);
  return {
    href: f.href, label: f.a, h1: f.a, title: `${f.a} ผลตอบแทน ค่าธรรมเนียม ความเสี่ยง`, type: 'WebPage', style: CSS, share: shareOf(f), ...ART.headIcon('fund', KIND[f.t[0]]), parents: [HUB],
    desc: clip(`${f.a} กองทุน ${kind}${f.amc ? ' ของ บลจ. ' + f.amc : ''} ${said.join(' ').replace(/<[^>]+>/g, '') || 'ดูนโยบาย ค่าธรรมเนียม และสิ่งที่กองทุนถือ'}`),
    lead: `${esc(f.n || f.e || '')}<span class="ftags">${tag(f).map((x) => `<span>${esc(x)}</span>`).join('')}</span>`,
    body: `    <div class="fkey">${boxes.map(([l, v, s]) => `<div><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>
    ${many ? `<p class="fnote">ตัวเลขด้านบนและผลตอบแทนเป็นของหน่วย <b>${esc(clsName(c))}</b> ซึ่งมีเงินมากที่สุด <a href="#class">ดูทุกหน่วย</a></p>` : ''}
    ${card('return', 'ผลตอบแทน', returns(c), `${fact ? `ณ ${thDate(fact)} ` : ''}หักค่าใช้จ่ายรายปีของกองทุนแล้ว${c.perf.g && Object.keys(c.perf.g).length ? ` กลุ่มเดียวกันคือค่าเฉลี่ยของกองที่ลงทุนคล้ายกัน` : ''}`)}
    <div class="ftwo">${card('risk', 'ความเสี่ยงที่ผ่านมา', risk(c))}${card('fee', 'ค่าธรรมเนียม', fees(c))}</div>
    ${card('hold', 'ลงทุนในอะไร', holds(f, ctx.live), f.fact ? `ณ ${thDate(f.fact)}` : '')}
    ${paidCard(c)}
    ${taxBox(f)}
    ${many ? card('class', 'ชนิดหน่วยลงทุน', table(['หน่วย', 'ราคา', 'ค่าใช้จ่าย', '1 ปี'], f.cls.map((x) => [`${esc(clsName(x))}<small>${T[x.t]}</small>`, x.nav ? x.nav[1].toFixed(4) : NONE, pct(total(x)), ret(x.perf.f['1y'])]), 'f4')) : ''}
    ${card('about', 'ข้อมูลกองทุน', `<dl class="fdl">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${f.bench.length ? `<details class="fdet"><summary>ตัวชี้วัดที่กองทุนใช้</summary><ul class="fli">${f.bench.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></details>` : ''}${c.pdf ? `<p><span data-pdf="${esc(c.pdf)}" data-t="เปิดหนังสือชี้ชวนฉบับเต็ม (PDF)"></span></p>` : ''}`)}
    ${near.length ? card('near', `กองอื่นแบบเดียวกัน (${esc([f.pol, AT[f.at]].filter(Boolean).join(' '))})`, `<div class="fchips">${near.map((x) => `<a href="${x.href}">${esc(x.a)}</a>`).join('')}</div><p><a class="fbtn" href="/tools/fundcompare?f=${[f, ...near.slice(0, 3)].map(codeOf).join(',')}">เทียบกองนี้กับ ${Math.min(3, near.length)} กองข้างบน</a> <a class="fbtn" href="${x0(f)}">ดูทั้งหมด</a></p>`, abroad(f) ? 'กองหลักเดียวกันมาก่อน แล้วตามด้วยขนาดใกล้เคียงกัน ไม่ใช่กองแนะนำ' : 'กองขนาดใหญ่ใกล้เคียงกัน ไม่ใช่กองแนะนำ') : ''}
    ${NOTE}
    ${PDF_JS}`,
  };
}
const x0 = (f) => (abroad(f) ? '/funds/foreign-dividend' : f.t[0] === 'RMF' ? '/funds/rmf' : '/funds/thai-esg');
// รูปแชร์: กองหุ้นนอกมีรูปของตัวเอง · RMF และ Thai ESG ใช้รูปของหน้ารวมประเภทนั้น
const shareOf = (f) => { if (!abroad(f)) { const l = LISTS.find((x) => x.href === x0(f)); return { href: l.href, label: l.label }; } const j = JEPQ.test(f.master || ''); return { href: f.href, label: f.a, card: { category: f.t.map((x) => T[x]).join(' / '), manager: f.amc ? 'บลจ. ' + f.amc : '', note: j ? 'ลงทุนใน JEPQ' : '', jepq: j } }; };
const clip = (s) => (s.length <= 155 ? s : s.slice(0, 154).replace(/\s+\S*$/, '') + '…');
const NOTE = '<p class="rnote">ข้อมูลมาจากหนังสือชี้ชวนส่วนสรุปรายเดือนและราคาต่อหน่วยที่บริษัทจัดการยื่นไว้ในชุดข้อมูลเปิดของภาครัฐ ตัวเลขหน้านี้อาจช้ากว่าหน้าเว็บของบริษัทจัดการ อ่านวิธีดูแต่ละค่าได้ที่<a href="/knowledge/funds">กองทุนรวมเบื้องต้น</a> ผลตอบแทนในอดีตไม่ได้รับประกันอนาคต ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p>';

// ── หน้ารวม ──
const LISTS = [
  { ...HUB, slug: '', of: () => true, h1: 'กองทุนรวม', title: 'กองทุน RMF Thai ESG และกองหุ้นนอกปันผล เทียบค่าธรรมเนียม' },
  { href: '/funds/rmf', slug: 'rmf', ic: 'rmf', hint: 'เก็บเงินเกษียณ', label: 'กองทุน RMF', of: (f) => f.t.includes('RMF'), h1: 'กองทุน RMF', title: 'กองทุน RMF ทั้งหมด เทียบค่าธรรมเนียมและผลตอบแทน' },
  { href: '/funds/thai-esg', slug: 'thai-esg', ic: 'thaiesg', hint: 'ลงทุนในไทย ลดหย่อนได้', label: 'กองทุน Thai ESG', of: (f) => f.t.some((x) => /^TESG/.test(x)), h1: 'กองทุน Thai ESG', title: 'กองทุน Thai ESG และ Thai ESGX เทียบค่าธรรมเนียมและผลตอบแทน' },
  { href: '/funds/foreign-dividend', slug: 'foreign-dividend', ic: 'paydiv', hint: 'รับเงินระหว่างทาง', label: 'กองหุ้นนอกปันผล', of: abroad, h1: 'กองหุ้นต่างประเทศสายปันผล', title: 'กองทุนหุ้นต่างประเทศจ่ายปันผลและขายคืนอัตโนมัติ ทั้งหมด', pay: 1 },
];
// เมนูบนสุดของหน้ารวม: เลือกประเภทกอง แล้วตามด้วยเครื่องมือ
const GO = [['/tools/taxfund', 'ซื้อลดหย่อนได้อีกเท่าไร', 'taxfund'], ['/tools/fundcompare', 'เทียบกองทุน 2 ถึง 4 กอง', 'fundcompare'], ['/tools/stockfund', 'หุ้น vs กองทุน เลือกอะไรดี', 'stockfund'], ['/tools/jepq', 'JEPQ ซื้อเองหรือผ่านกองไทย', 'jepq']];
const NAV = (l) => `    <nav class="fgo" aria-label="ประเภทกองทุน"><p>เลือกประเภทกอง</p><div class="fg3">${LISTS.filter((x) => x.href !== l.href).map((x) => `<a href="${x.href}">${x.slug ? ART.icon('fund', x.ic, 52, true) : ART.icon('site', 'funds', 52, true)}<span><b>${x.slug ? x.label : 'ทุกประเภท'}</b><small>${x.hint || 'ดูกองทั้งหมด'}</small></span></a>`).join('')}</div></nav>
    <nav class="fgo" aria-label="เครื่องมือกองทุน"><p>เครื่องมือช่วยคิด</p><div class="fg4">${GO.map(([h, t, i]) => `<a href="${h}">${ART.icon('tools', i, 40, true)}<span><b>${t}</b></span></a>`).join('')}</div></nav>`;
const WAYS = (fs) => { const n = (t) => fs.filter((f) => f.t.includes(t)).length; return card('ways', 'รับเงินจากกองได้ 3 แบบ', `<div class="fway">${[['DIV', 'กองจ่ายปันผลเข้าบัญชี', `ถูกหักภาษี ${RULES.tax.abroad.fundDiv}% ตอนจ่าย`], ['RED', 'กองขายหน่วยของคุณบางส่วนแล้วโอนเงินให้', 'กฎหมายยกเว้นภาษีกำไรจากการขายหน่วยลงทุนให้บุคคลธรรมดา แต่หน่วยลดลงทุกครั้ง'], ['HD', 'กองลงทุนในหุ้นปันผล แต่ไม่จ่ายออกมา', 'เงินอยู่ในกองต่อ อยากใช้เงินต้องสั่งขายเอง']].map(([t, a, b]) => `<div>${ART.icon('fund', KIND[t], 72)}<b>${T[t]}</b><span>${a}</span><small>${b}</small><small>${n(t)} กอง</small></div>`).join('')}</div><p class="fsub">ทั้งสามแบบใช้ลดหย่อนภาษีไม่ได้ อยากรู้ว่าต่างจากซื้อหุ้นนอกเองแค่ไหน ดูตัวอย่างที่<a href="/tools/jepq">JEPQ ซื้อเองหรือผ่านกองไทย</a></p>`); };
const seg = (k, l, os) => `<div class="fseg" role="group" aria-label="${l}"><span>${l}</span>${[['', 'ทั้งหมด'], ...os].map(([v, t], i) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`;
function hubPage(l, all) {
  const fs = all.filter(l.of).sort((a, b) => (b.size || 0) - (a.size || 0) || (a.s < b.s ? -1 : 1)), types = Object.keys(T).filter((t) => fs.some((f) => f.t.includes(t)));
  const amcs = [...new Set(fs.map((f) => f.amc).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), day = fs.map((f) => (f.main.nav ? f.main.nav[0] : '')).sort().pop();
  const med = (l.pay ? PAYOUT.map((t) => [T[t], (f) => f.main.t === t]) : [['กองดัชนี', (f) => f.idx], ['หุ้นไทย ผู้จัดการเลือกหุ้น', (f) => !f.idx && f.pol === 'หุ้น' && f.at === 'th'], ['หุ้นต่างประเทศ ผู้จัดการเลือกหุ้น', (f) => !f.idx && f.pol === 'หุ้น' && f.at === 'out' && !abroad(f)], ['ตราสารหนี้', (f) => f.pol === 'ตราสารหนี้']]).map(([n, of]) => { const xs = fs.filter(of); return [n, median(xs.map((f) => total(f.main))), xs.length]; }).filter(([, v, n]) => has(v) && n >= 5);
  const n = fs.length.toLocaleString('en-US');
  return {
    href: l.href, label: l.label, h1: l.h1, title: l.title, style: CSS, ...(l.ic ? ART.headIcon('fund', l.ic) : ART.headIcon('site', 'funds')), ...(l.slug ? { parents: [HUB] } : {}),
    desc: clip(`${l.pay ? 'กองทุนหุ้นต่างประเทศที่จ่ายปันผล ขายคืนอัตโนมัติ หรือเน้นหุ้นปันผล' : l.label} ${n} กอง ค้นหาและเทียบค่าใช้จ่ายที่เก็บจริง ผลตอบแทน 1 3 และ 5 ปี ระดับความเสี่ยง และสิ่งที่กองทุนถือ`),
    lead: `<b>${n}</b>&nbsp;กอง เทียบด้วยข้อเท็จจริง ไม่มีกองแนะนำ`,
    body: `${NAV(l)}
    ${l.pay ? WAYS(fs) : ''}
    ${med.length ? card('mid', 'ค่าใช้จ่ายรวมต่อปี ค่ากลางของแต่ละแบบ', `<div class="fkey fmed">${med.map(([l2, v, k]) => `<div><span>${l2}</span><b>${pct(v)}</b><small>จาก ${k} กอง</small></div>`).join('')}</div>`, 'ใช้เป็นจุดเทียบว่ากองที่สนใจเก็บแพงหรือถูกกว่ากองแบบเดียวกัน <a href="/knowledge/funds">วิธีอ่านข้อมูลกองทุน</a>') : ''}
    <section class="fcard" id="find"><h2>ค้นหาและกรอง</h2>
    <label class="sro" for="fq">ชื่อย่อ ชื่อกองทุน หรือบริษัทจัดการ</label><input id="fq" class="fin" type="search" autocomplete="off" placeholder="${l.pay ? 'ชื่อกอง บริษัทจัดการ หรือกองหลัก เช่น JEPQ' : 'ชื่อย่อ ชื่อกองทุน หรือบริษัทจัดการ'}">
    ${types.length > 1 ? seg('t', l.pay ? 'วิธีจ่าย' : 'ประเภท', types.map((t) => [t, T[t]])) : ''}${l.pay ? '' : seg('p', 'ลงทุนใน', Object.values(POL).filter((p) => fs.some((f) => f.pol === p)).map((p) => [p, p]))}${l.pay ? '' : seg('a', 'ที่ไหน', Object.keys(AT).filter((a) => fs.some((f) => f.at === a)).map((a) => [a, { th: 'ไทย', out: 'ต่างประเทศ', mix: 'ทั้งสองแบบ' }[a]]))}
    <div class="fsel"><label>บริษัทจัดการ<select class="fin" data-k="m"><option value="">ทั้งหมด</option>${amcs.map((a) => `<option>${esc(a)}</option>`).join('')}</select></label><label>ความเสี่ยง<select class="fin" data-k="r"><option value="">ทุกระดับ</option>${[1, 2, 3, 4, 5, 6, 7, 8].filter((r) => fs.some((f) => f.risk === r)).map((r) => `<option value="${r}">ระดับ ${r}</option>`).join('')}</select></label><label>เรียงตาม<select class="fin" id="fsort"><option value="z-">ขนาดใหญ่ก่อน</option><option value="n+">ชื่อ ก่อนไปหลัง</option><option value="e+">ค่าใช้จ่ายน้อยก่อน</option><option value="1-">ผลตอบแทน 1 ปี มากก่อน</option><option value="3-">ผลตอบแทน 3 ปี มากก่อน</option>${l.pay ? '<option value="5-">ปันผล 12 เดือน มากก่อน</option>' : '<option value="5-">ผลตอบแทน 5 ปี มากก่อน</option>'}<option value="k+">ความเสี่ยงน้อยก่อน</option></select></label></div></section>
    <section class="fcard" id="list"><h2>รายชื่อกองทุน</h2><p id="fn" class="fsub" role="status">${n} กอง เรียงตามขนาด</p>
    <div class="flist"><div class="fr fh" aria-hidden="true"><span>กองทุน</span><span>เสี่ยง</span><span>ค่าใช้จ่าย</span><span>1 ปี</span><span>3 ปี ต่อปี</span><span>${l.pay ? 'ปันผล 12 เดือน' : '5 ปี ต่อปี'}</span><span>ขนาด</span></div>
${fs.map((f) => { const c = f.main, p = c.perf.f, d = (v) => (has(v) ? v : ''); return `<a class="fr" href="${f.href}" data-t="${f.t.join(' ')}" data-p="${esc(f.pol || '')}" data-a="${f.at || ''}" data-m="${esc(f.amc || '')}" data-r="${f.risk || ''}" data-s="${esc([f.n, f.e, ...f.cls.map((x) => (x.c === 'main' ? '' : x.c)), f.master && abroad(f) ? f.master + (JEPQ.test(f.master) ? ' JEPQ' : '') : ''].filter(Boolean).join(' '))}" data-v="${[d(f.size), d(total(c)), d(p['1y']), d(p['3y']), d(l.pay ? paidPct(c) : p['5y'])].join('|')}"><span><b>${esc(f.a)}</b><small>${f.t.map((x) => T[x]).join(' / ')}${f.amc ? ' · ' + esc(f.amc) : ''}</small></span><span data-l="เสี่ยง">${f.risk ? f.risk + ' / 8' : NONE}</span><span data-l="ค่าใช้จ่าย">${pct(total(c))}</span><span data-l="1 ปี">${ret(p['1y'])}</span><span data-l="3 ปี ต่อปี">${ret(p['3y'])}</span>${l.pay ? `<span data-l="ปันผล 12 เดือน">${c.t === 'DIV' ? (has(paidPct(c)) ? pct(paidPct(c)) : 'ไม่พบ') : c.t === 'RED' ? NONE : 'ไม่จ่าย'}</span>` : `<span data-l="5 ปี ต่อปี">${ret(p['5y'])}</span>`}<span data-l="ขนาด">${has(f.size) ? (f.size / 1e6).toLocaleString('en-US', { maximumFractionDigits: f.size < 1e7 ? 1 : 0 }) + ' ลบ.' : NONE}</span></a>`; }).join('\n')}
    </div><p><button type="button" class="fbtn" id="fmore" hidden>ดูเพิ่ม</button></p></section>
    <p class="fnote">ผลตอบแทนและค่าใช้จ่ายมาจากหนังสือชี้ชวนสิ้นเดือนล่าสุดของแต่ละกอง${day ? ` ขนาดกองทุนคิดจากราคาต่อหน่วยล่าสุดถึง ${thDate(day)}` : ''} กองที่มีหลายหน่วยแสดงหน่วยที่มีเงินมากที่สุด${l.pay ? ' ปันผล 12 เดือนคือเงินที่จ่ายจริงต่อหน่วยเทียบกับราคาล่าสุดก่อนหักภาษี ไม่ใช่ผลตอบแทน ยอดที่สูงอาจรวมกำไรจากราคาที่กองแจกออกมา และปีหน้าอาจไม่จ่ายเท่าเดิม แสดงเฉพาะหน่วยที่เปิดขายแล้วและคนทั่วไปซื้อได้' : ''}</p>
    ${NOTE}
    <script>${LIST_JS}</script>`,
  };
}
/** รายชื่อกองแบบย่อให้เครื่องมือค้นหา (dist/data/funds.json) · [id, ชื่อย่อ, ชื่อไทย, บลจ., ประเภท, วันที่ผลตอบแทน, {ปี: % ต่อปี}, {ปี: ความผันผวน}, ขาดทุนสูงสุด, ค่าใช้จ่ายรวม, ค่าซื้อ, ค่าขาย, จ่ายปันผล, ที่อยู่หน้า, นโยบาย, th|out|mix, สัดส่วน 5 อันดับแรก, ความเสี่ยง, ขนาดหน่วย (ล้านบาท), ป้องกันค่าเงิน %, [5 อันดับแรก], กองดัชนี, ปันผล 12 เดือน % ของราคา] · ประเภท: RMF TESG TESGX DIV RED HD */
function toolData(funds, navs = {}) {
  const yrs = (o) => Object.fromEntries([1, 3, 5, 10].filter((y) => has(o[y + 'y'])).map((y) => [y, o[y + 'y']])), pctFee = (x) => (x && has(x[0]) && x[0] < 20 ? x[0] : null);
  const sizeOf = (f, c) => { const n = (navs[f.id] || {})[c.c]; return n && has(n[2]) ? Math.round(n[2] / 1e5) / 10 : null; };
  return funds.flatMap((f) => f.cls.map((c) => { const a = c.c === 'main' ? f.a : c.c; return [slugOf(a), a, f.n, f.amc, c.t, c.at, yrs(c.perf.f), yrs(c.perf.sf), c.mdd, (c.fee.total || [])[0] || null, pctFee(c.fee.front), pctFee(c.fee.back), c.div, '/funds/' + f.s, f.pol, f.at, f.top.length >= 5 ? Math.round(f.top.slice(0, 5).reduce((s, x) => s + x[1], 0) * 10) / 10 : null, f.risk, sizeOf(f, c), c.fx, f.top.slice(0, 5).map((x) => x[0]), f.idx ? 1 : 0, ...(c.t === 'DIV' ? [Math.round((paidPct({ ...c, nav: (navs[f.id] || {})[c.c] }) || 0) * 100) / 100 || null] : [])]; }));
}
const LIST_JS = `(function(){var N=30,q=document.getElementById('fq'),so=document.getElementById('fsort'),mo=document.getElementById('fmore'),nm=document.getElementById('fn'),box=document.querySelector('.flist'),st={},lim=N;
var norm=function(s){return s.toLowerCase().replace(/[\\s\\/.,()&'+–-]/g,'')};
var rs=[].slice.call(box.querySelectorAll('a.fr')).map(function(e){var g=function(k){return e.getAttribute('data-'+k)},v=g('v').split('|').map(function(x){return x===''?null:+x});return{e:e,n:e.querySelector('b').textContent,w:norm(e.querySelector('b').textContent+g('m')+g('s')),t:' '+g('t')+' ',p:g('p'),a:g('a'),m:g('m'),r:g('r'),k:+g('r')||null,z:v[0],e_:v[1],1:v[2],3:v[3],5:v[4]}});
function draw(){var w=norm(q.value),k=so.value.charAt(0),up=so.value.charAt(1)==='+';if(k==='e')k='e_';
var on=rs.filter(function(x){return(!w||x.w.indexOf(w)>=0)&&(!st.t||x.t.indexOf(' '+st.t+' ')>=0)&&(!st.p||x.p===st.p)&&(!st.a||x.a===st.a)&&(!st.m||x.m===st.m)&&(!st.r||x.r===st.r)});
on.sort(function(a,b){var p=a[k],c=b[k];if(p===c)return a.n<b.n?-1:1;if(p==null)return 1;if(c==null)return -1;return(p<c?-1:1)*(up?1:-1)});
rs.forEach(function(x){x.e.hidden=true});on.forEach(function(x,i){x.e.hidden=i>=lim;box.appendChild(x.e)});
mo.hidden=on.length<=lim;mo.textContent='ดูเพิ่มอีก '+Math.min(N,on.length-lim)+' กอง';nm.textContent=on.length?'พบ '+on.length.toLocaleString('en-US')+' กอง แสดง '+Math.min(lim,on.length):'ไม่พบกองทุนที่ตรงกับตัวกรอง ลองเอาตัวกรองออกบางข้อ'}
function reset(){lim=N;draw()}
q.addEventListener('input',reset);so.addEventListener('change',reset);mo.addEventListener('click',function(){lim+=N;draw()});
[].forEach.call(document.querySelectorAll('.fseg button'),function(b){b.addEventListener('click',function(){var k=b.getAttribute('data-k');st[k]=b.getAttribute('data-v');[].forEach.call(b.parentNode.querySelectorAll('button'),function(x){x.setAttribute('aria-pressed',x===b)});reset()})});
[].forEach.call(document.querySelectorAll('select[data-k]'),function(s){s.addEventListener('change',function(){st[s.getAttribute('data-k')]=s.value;reset()})});
draw()})();`;

const CSS = ART.FIG_CSS + `
  .fgo{margin-top:16px}.fgo>p{margin:0 0 8px;font-size:15.5px;font-weight:700;color:var(--ink)}.fg3,.fg4{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.fg4{grid-template-columns:repeat(4,1fr)}.fgo a{display:flex;align-items:center;gap:12px;min-width:0;min-height:64px;padding:12px 14px;border:1px solid #d7e2f4;border-radius:16px;background:#fff;color:var(--ink);text-decoration:none}.fgo a:hover{border-color:#1557b0;background:#f3f7fe}.fgo a:focus-visible{outline:3px solid #1557b0;outline-offset:2px}.fgo img{flex:none}.fgo span{min-width:0}.fgo b{display:block;font-size:17px;line-height:1.4}.fg4 b{font-size:15.5px}.fgo small{display:block;font-size:14px;line-height:1.45;color:var(--ink-2)}
  .fcard h2:has(>img){display:flex;align-items:center;gap:10px}.fcard h2 img{flex:none}.fway img{margin:0 0 4px}
  .up{color:#137333}.dn{color:#b3261e}.fno{color:var(--muted);font-size:13px;font-weight:400}.sro{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .ftags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.ftags span{padding:3px 12px;border-radius:99px;background:rgba(255,255,255,.16);color:#fff;font-size:14px;font-weight:600}
  .fkey{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:20px}
  .fkey>div{display:flex;flex-direction:column;gap:4px;padding:16px 18px;border:1px solid #d7e2f4;border-radius:16px;background:#fff;min-width:0}
  .fkey span{font-size:14.5px;font-weight:600;color:var(--ink)}.fkey b{font-size:29px;line-height:1.25;font-weight:700;color:#1557b0;font-variant-numeric:tabular-nums}.fkey b small{font-size:16px;color:var(--ink-2)}.fkey small{font-size:13.5px;line-height:1.5;color:var(--ink-2)}
  .fkey b .up{color:#137333}.fkey b .dn{color:#b3261e}.fkey b span{font-size:inherit;font-weight:inherit}.fkey b .fno{font-size:18px;color:var(--muted)}
  .frisk{display:grid;grid-template-columns:repeat(8,1fr);gap:3px}.frisk i{font-style:normal;font-size:12.5px;line-height:20px;text-align:center;border-radius:5px;background:#e7effb;color:#102545}.frisk .on{background:#1557b0;color:#fff;font-weight:700}
  .fcard{margin-top:12px;padding:18px 20px 20px;border:1px solid #d7e2f4;border-radius:16px;background:#fff;color:var(--ink-2);font-size:15.5px;line-height:1.7;scroll-margin-top:14px;min-width:0}
  .fcard h2{font-size:21px;line-height:1.4;color:var(--ink);margin:0}.fcard h3{font-size:16px;color:var(--ink);margin:18px 0 0}.fsub{margin:2px 0 0;font-size:14px;line-height:1.6}.fcard .fkey{margin-top:12px}.fmed>div{background:#f6f9fe}.fmed b{font-size:25px}
  .ftwo{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .ftab{width:100%;border-collapse:collapse;margin-top:12px;font-size:15px;line-height:1.5}.ftab th,.ftab td{padding:9px 8px;text-align:left;border-bottom:1px solid #d7e2f4;font-weight:400;overflow-wrap:anywhere}.ftab thead th{background:#e7effb;color:var(--ink);font-weight:600;font-size:14px}.ftab .num{text-align:right;font-variant-numeric:tabular-nums}.ftab td.num{white-space:nowrap}.ftab.f4 td:nth-child(2){font-weight:700}.ftab th small{display:block;font-size:13px}
  .fsub a{color:#1557b0}.fway+.fsub{margin-top:12px}
  .fway{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px}.fway>div{display:flex;flex-direction:column;gap:4px;padding:14px 16px;border-radius:14px;background:#f6f9fe}.fway b{font-size:17px;color:#1557b0}.fway span{color:var(--ink);line-height:1.5}.fway small{font-size:14px;line-height:1.55}.fway small:last-child{margin-top:auto;font-weight:600;color:var(--ink)}
  .fdet{margin-top:10px}.fdet summary{min-height:44px;padding:10px 0;cursor:pointer;color:#1557b0;font-weight:600}
  .fbar{display:flex;height:16px;margin-top:12px;border-radius:99px;overflow:hidden;background:#e7effb}.fbar i{display:block;height:100%}.c0{background:#1557b0}.c1{background:#e09b1b}.c2{background:#2b8a6b}.c3{background:#8a5bb5}.c4{background:#8496b3}
  .fmix{list-style:none;display:flex;flex-wrap:wrap;gap:4px 18px;margin:8px 0 0;padding:0;font-size:14.5px}.fmix i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}.fmix b{color:var(--ink)}
  .fchips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.fchips a,.fbtn{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:8px 14px;border:1px solid #c3d4ee;border-radius:12px;background:#eef4fd;color:#1557b0;font:inherit;font-size:15px;font-weight:600;text-decoration:none;cursor:pointer}.fchips span{font-weight:400;color:var(--ink-2)}
  .fchips a:hover,.fbtn:hover{background:#dce8fb}.fbtn.main{background:#1557b0;border-color:#1557b0;color:#fff}.fbtn.main:hover{background:#0f4691}.fbtn[hidden]{display:none}.fcard p:has(>.fbtn){margin:14px 0 0}
  .fli{margin:8px 0 0;padding-left:20px}.fnote{margin:12px 4px 0;font-size:14px;line-height:1.7;color:var(--ink-2)}.fnote a{color:#1557b0}
  .fdl{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 20px;margin:12px 0 0}.fdl dt{font-size:13.5px}.fdl dd{margin:0;color:var(--ink);font-weight:600;overflow-wrap:anywhere}
  .fin{width:100%;box-sizing:border-box;min-height:46px;margin-top:6px;padding:9px 14px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #8496b3;border-radius:12px}
  .fin:focus-visible,.fseg button:focus-visible,.fbtn:focus-visible,.fr:focus-visible{outline:3px solid #1557b0;outline-offset:2px}
  .fseg{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px}.fseg span{width:76px;font-size:14.5px;font-weight:600;color:var(--ink)}.fseg button{min-height:44px;padding:6px 14px;border:1px solid #c3d4ee;border-radius:12px;background:#eef4fd;color:#1557b0;font:inherit;font-size:15px;cursor:pointer}.fseg button[aria-pressed=true]{background:#1557b0;border-color:#1557b0;color:#fff;font-weight:600}
  .fsel{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px}.fsel label{font-size:14.5px;font-weight:600;color:var(--ink)}
  .flist{margin-top:10px}.fr{display:grid;grid-template-columns:minmax(0,1fr) 74px 92px 92px 92px 92px 104px;gap:8px;align-items:center;padding:10px 8px;border-bottom:1px solid #d7e2f4;color:var(--ink-2);text-decoration:none;font-size:15px;line-height:1.45}.fr[hidden]{display:none}.fr>span{text-align:right;font-variant-numeric:tabular-nums}.fr>span:first-child{text-align:left;min-width:0;overflow-wrap:anywhere}.fr b{display:block;color:#1557b0}.fr small{display:block;font-size:13px;color:var(--muted)}.fh{background:#e7effb;color:var(--ink);font-weight:600;font-size:14px;border-radius:8px}a.fr:hover{background:#f3f7fe}
  @media(max-width:900px){.fkey{grid-template-columns:1fr 1fr}.ftwo{grid-template-columns:1fr}.fdl{grid-template-columns:1fr 1fr}.fway{grid-template-columns:1fr}}
  @media(max-width:760px){.fh{display:none}.fr{grid-template-columns:repeat(3,1fr);gap:8px 10px;padding:14px 12px;margin-top:8px;border:1px solid #d7e2f4;border-radius:14px;background:#f6f9fe}.fr>span{text-align:left}.fr>span:first-child{grid-column:1/-1}.fr>span[data-l]::before{content:attr(data-l);display:block;font-size:12.5px;color:var(--muted)}.fsel{grid-template-columns:1fr}.fseg span{width:100%}
    .fg3 a{flex-direction:column;gap:6px;padding:12px 6px;text-align:center}.fg3 small{display:none}.fg3 b{font-size:14.5px}.fg4{grid-template-columns:1fr 1fr}.fg3,.fg4{gap:8px}.fg4 a{gap:9px;padding:10px}.fg4 b{font-size:14.5px}.fg4 img{width:34px;height:34px}.fway>div{display:grid;grid-template-columns:64px minmax(0,1fr);column-gap:14px}.fway>div>*{grid-column:2}.fway img{grid-column:1;grid-row:1/5;width:64px;height:64px;align-self:center}
    .fkey{gap:8px}.fkey>div{padding:13px 13px}.fkey b{font-size:24px}.fkey span{font-size:14px}.fmed b{font-size:22px}.fcard{padding:16px 14px 18px}.fcard h2{font-size:19px}.ftab{font-size:14px}.ftab th,.ftab td{padding:9px 5px}.ftab thead th{font-size:13px}.frisk{gap:2px}.frisk i{font-size:11.5px}.fno{font-size:12.5px}}
`;

function pages(funds, navs, live) {
  const all = join(funds, navs), near = (f) => all.filter((x) => x !== f && x.pol === f.pol && x.at === f.at && (x.t[0] === f.t[0] || (abroad(f) && abroad(x) && twin(f, x)))).map((x) => [(abroad(f) && twin(f, x) ? -99 : 0) + Math.abs(Math.log((x.size || 1) / (f.size || 1))), x]).sort((a, b) => a[0] - b[0] || (a[1].s < b[1].s ? -1 : 1)).slice(0, 6).map(([, x]) => x);
  return all.length ? { hubs: LISTS.map((l) => hubPage(l, all)), funds: all.map((f) => fundPage(f, { live, near })) } : { hubs: [], funds: [] };
}
module.exports = { toolData, HUB, LISTS: LISTS.map(({ href, label }) => ({ href, label })), pages, join, median, CSS, LIST_JS };
