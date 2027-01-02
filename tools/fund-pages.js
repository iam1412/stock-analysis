'use strict';
/**
 * fund-pages.js — กองทุนรวม: หน้าค้นหา /funds หน้าหมวด (LISTS) รายชื่อทั้งหมด /funds/all และหน้ารายกอง /funds/<ชื่อย่อ>
 *   ข้อมูล: funds.json (หนังสือชี้ชวนรายเดือน) + funds-nav.json (ราคาต่อหน่วยรายวัน) จาก tools/fetch-funds.js · pure: รับข้อมูล คืนหน้า
 *
 * ★ หน้าหมวดวาง 30 กองแรกใน HTML ที่เหลือโหลดจาก dist/data/fundlist-<หมวด>.json เมื่อผู้อ่านกรองหรือกดดูเพิ่ม (listData)
 * ★ แสดงข้อเท็จจริงเท่านั้น ไม่มีคะแนน ดาว "กองแนะนำ" หรือลิงก์ซื้อ (docs/funds.md)
 * ★ null = "ไม่มีข้อมูล" ห้ามเดา · 0 คือศูนย์จริง ห้ามรวมกับช่องว่าง
 * ★ ห้ามใส่ชื่อหรือโลโก้ของหน่วยงานกำกับในหน้า จนกว่าจะได้รับความยินยอมเป็นหนังสือ
 */
const ART = require('./art.js');
const RULES = require('./tax-rules.json');
const { groupsOf } = require('./fund-groups.js');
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
const T = { RMF: 'RMF', TESG: 'Thai ESG', TESGX: 'Thai ESGX', DIV: 'จ่ายปันผล', RED: 'ขายคืนอัตโนมัติ', HD: 'เน้นหุ้นปันผล', EQ: 'ทั่วไป' };
const PAYOUT = ['DIV', 'RED', 'HD'], abroad = (f) => f.at === 'out' && f.t.some((t) => PAYOUT.includes(t)), taxed = (f) => !!f.t[0] && !PAYOUT.includes(f.t[0]) && f.t[0] !== 'EQ';
// ชื่อประเภทที่คนอ่านเห็น: กองทั่วไปบอกว่าเป็นหุ้นที่ไหน แทนคำว่า "ทั่วไป"
const kinds = (f) => { const k = f.t.filter((x) => x !== 'EQ').map((x) => T[x]); return k.length ? k : [f.pol + (AT[f.at] || '')]; };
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
    const pay = cls.filter((c) => PAYOUT.includes(c.t)).sort((a, b) => ((b.nav && b.nav[2]) || 0) - ((a.nav && a.nav[2]) || 0))[0] || null;   // หน่วยที่แสดงในหน้ากองหุ้นนอกปันผล
    return { ...f, cls, main, pay, size, href: '/funds/' + f.s, pol: POL[f.pol] || f.pol, g: groupsOf(f) };
  });
}
const tag = (f) => [...f.t.filter((x) => x !== 'EQ').map((x) => T[x]), f.pol, f.at && 'ลงทุนใน' + AT[f.at], f.idx && 'กองดัชนี'].filter(Boolean);
// ไอคอนประเภทกอง และไอคอนหน้าหัวข้อ (ตาม id ของการ์ด)
const KIND = { RMF: 'rmf', TESG: 'thaiesg', TESGX: 'thaiesg', DIV: 'paydiv', RED: 'redeem', HD: 'growdiv', EQ: 'returns' };
const ICON = { return: ['fund', 'returns'], risk: ['fund', 'risk'], fee: ['tools', 'fee'], mid: ['tools', 'fee'], hold: ['fund', 'holdings'], about: ['fund', 'info'], near: ['tools', 'fundcompare'] };
const card = (id, h, body, sub, ic = ICON[id]) => `<section class="fcard" id="${id}"><h2>${ic ? ART.icon(...ic, 34) : ''}${h}</h2>${sub ? `<p class="fsub">${sub}</p>` : ''}${body}</section>`;
const table = (heads, rows, cls = '') => `<table class="ftab${cls ? ' ' + cls : ''}"><thead><tr>${heads.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td class="num">${v}</td>` : `<th scope="row">${v}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;

// แถวที่ไม่มีค่าเลยตั้งแต่ 2 แถวขึ้นไปยุบเป็นบรรทัดเดียว · แถวที่มีค่าบางช่องยังอยู่ในตาราง
const gapLine = (names) => `<p class="fsub fgap">ไม่มีข้อมูล: ${names.join(', ')}</p>`;
function gapTable(heads, rows) {
  const gone = rows.filter((r) => r.slice(1).every((v) => v === NONE)), rest = rows.filter((r) => !gone.includes(r));
  return gone.length < 2 ? table(heads, rows) : (rest.length ? table(heads, rest) : '') + gapLine(gone.map((r) => r[0]));
}
/** กองที่ไม่มีผลตอบแทนของกองเองเลยสักช่วงในทุกหน่วย = หน้าบาง ⇒ noindex + ไม่เข้า sitemap (กลับมาเองเมื่อมีข้อมูล) */
const noReturn = (f) => f.cls.every((c) => !Object.values(c.perf.f).some(has));

const SPAN = [['3m', '3 เดือน'], ['6m', '6 เดือน'], ['1y', '1 ปี'], ['3y', '3 ปี ต่อปี'], ['5y', '5 ปี ต่อปี'], ['10y', '10 ปี ต่อปี'], ['inc', 'ตั้งแต่ตั้งกอง']];
function returns(c, f) {
  const p = c.perf, cols = [['f', 'กองนี้'], ['b', 'ตัวชี้วัด'], ['g', 'กลุ่มเดียวกัน']].filter(([x]) => x === 'f' || Object.values(p[x]).some(has)), row = (k, l) => [l, ...cols.map(([x]) => ret(p[x][k]))], any = (k) => has(p.f[k]) || has(p.b[k]) || has(p.g[k]);
  const a = SPAN.filter(([k]) => any(k)), ys = [...new Set([p.f, p.b, p.g].flatMap(Object.keys))].filter((k) => /^20/.test(k) && any(k)).sort().reverse();
  const other = f.cls.find((x) => x !== c && Object.values(x.perf.f).some(has));
  if (!a.length && !ys.length) return other ? `<p>${NONE} ของหน่วย ${esc(clsName(c))} แต่หน่วย ${esc(clsName(other))} มีแล้ว <a href="#class">ดูทุกหน่วย</a></p>` : `<p>${NONE} กองที่เพิ่งตั้งอาจยังไม่ครบช่วงเวลาที่ต้องรายงาน</p>`;
  const heads = (h) => [h, ...cols.map(([, t]) => t)], no = [['b', 'ตัวชี้วัด'], ['g', 'กองกลุ่มเดียวกัน']].filter(([x]) => !cols.some((c) => c[0] === x)).map(([, t]) => t);   // ช่องที่ว่างทั้งคอลัมน์บอกครั้งเดียวใต้ตาราง
  return (a.length ? table(heads('ช่วงเวลา'), a.map(([k, l]) => row(k, l)), 'f4') : '') + (ys.length ? `<details class="fdet"><summary>ดูรายปี</summary>${table(heads('ปี'), ys.map((y) => row(y, String(+y + 543))), 'f4')}</details>` : '') + (no.length ? gapLine(no) : '');
}
function risk(c) {
  const sd = ['1y', '3y', 'inc'].map((k) => [k, c.perf.sf[k]]).find(([, v]) => has(v));
  const rows = [['เคยลดลงลึกสุด', pct(c.mdd)], ['เวลาที่ใช้ฟื้นกลับ', c.rec ? esc(c.rec) : NONE], ['ความผันผวน' + (sd ? { '1y': ' 1 ปี', '3y': ' 3 ปี', inc: ' ตั้งแต่ตั้งกอง' }[sd[0]] : ''), sd ? pct(sd[1]) : NONE], ['Sharpe Ratio', has(c.sharpe) ? c.sharpe.toFixed(2).replace('-', '−') : NONE]];
  if (has(c.te)) rows.push(['ห่างจากดัชนี (Tracking Error)', pct(c.te)]);
  if (has(c.fx)) rows.push(['ป้องกันค่าเงิน', pct(c.fx)]);
  if (has(c.ytm) && c.ytm > 0) rows.push(['ผลตอบแทนตราสารในพอร์ต (YTM)', pct(c.ytm)]);
  if (c.dur) rows.push(['อายุเฉลี่ยของตราสาร', esc(c.dur)]);
  return gapTable(['ค่า', 'กองนี้'], rows);
}
const FEE = [['mgmt', 'ค่าจัดการ ต่อปี'], ['total', 'รวมทุกอย่าง ต่อปี'], ['front', 'ตอนซื้อ'], ['back', 'ตอนขาย'], ['swin', 'สับเปลี่ยนเข้า'], ['swout', 'สับเปลี่ยนออก']];
// ★ ต้นทางส่งค่าธรรมเนียมรายครั้งแบบ "200 บาทต่อรายการ" มาเป็นเลข 200 เฉย ๆ ไม่มีหน่วย (ตรวจกับหมายเหตุในหนังสือชี้ชวน 1 ม.ค. 70)
//   ค่าที่เป็นร้อยละจริงสูงสุด 5 · ค่าที่เหลือคือ 200 กับ 300 → ตั้งแต่ 20 ขึ้นไปอ่านเป็นบาท
const feeVal = (k, v) => (has(v) && v >= 20 && !/^(mgmt|total)$/.test(k) ? v.toLocaleString('en-US') + ' บาท' : pct(v));
function fees(c) {
  const rows = FEE.filter(([k]) => c.fee[k] || !/^sw/.test(k)).map(([k, l]) => [l, feeVal(k, k === 'total' ? total(c) : (c.fee[k] || [])[0]), feeVal(k, (c.fee[k] || [])[1])]);
  const baht = rows.some((x) => /บาท/.test(x[1] + x[2])), over = Object.values(c.fee).some(([a, b]) => has(a) && has(b) && a > b);
  return gapTable(['รายการ', 'เก็บจริง', 'เพดาน'], rows) + (baht ? '<p class="fsub">ช่องที่เป็นบาทคิดต่อหนึ่งรายการ บางกองเก็บเฉพาะเมื่อย้ายไปบริษัทจัดการอื่น อ่านเงื่อนไขในหนังสือชี้ชวน</p>' : '') + (over ? '<p class="fsub">มีช่องที่เก็บจริงสูงกว่าเพดานตามข้อมูลที่บริษัทจัดการยื่นไว้ ตรวจกับหนังสือชี้ชวนอีกครั้ง</p>' : '');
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
  const way = { DIV: ['เงินปันผลและภาษี', `<li>ปันผลถูกหักภาษี ${RULES.tax.abroad.fundDiv}% ตอนจ่าย</li><li>ราคาต่อหน่วยลดลงเท่ากับปันผลที่จ่ายออกมา</li><li>กำไรจากการขายหน่วยลงทุนได้รับยกเว้นภาษีสำหรับบุคคลธรรมดา</li>`], RED: ['ขายคืนอัตโนมัติและภาษี', red], HD: ['เงินระหว่างทางและภาษี', '<li>หน่วยนี้ไม่จ่ายปันผล กองเก็บเงินที่ได้ไว้ลงทุนต่อในกอง</li><li>ถ้าต้องการใช้เงิน ให้สั่งขายหน่วยเอง</li><li>กำไรจากการขายหน่วยลงทุนได้รับยกเว้นภาษีสำหรับบุคคลธรรมดา</li>'], EQ: ['ภาษีของกองนี้', '<li>กำไรจากการขายหน่วยลงทุนได้รับยกเว้นภาษีสำหรับบุคคลธรรมดา</li><li>หน่วยที่ไม่จ่ายปันผลเก็บเงินที่ได้ไว้ลงทุนต่อในกอง ถ้าต้องการใช้เงินให้สั่งขายหน่วยเอง</li>'] };
  const flow = ART.fig('fund', 'redeem-flow', 'กองขายหน่วยบางส่วนแล้วโอนเงินให้ หน่วยที่เหลือจึงน้อยลง', 'ตัวอย่าง มี 4 หน่วย กองขายคืน 1 หน่วย คุณได้เงินเข้าบัญชีและเหลือ 3 หน่วย');
  if (!taxed(f)) return f.t.map((x, i) => card('tax' + (i ? '-' + x.toLowerCase() : ''), way[x][0], `${x === 'RED' ? flow : ''}<ul class="fli">${way[x][1]}${i ? '' : '<li>หน่วยในหน้านี้ใช้ลดหย่อนภาษีไม่ได้</li>'}</ul>${i ? '' : `<p><a class="fbtn main" href="${JEPQ.test(f.master || '') ? '/tools/jepq' : '/tools/stockfund?f=' + codeOf(f)}">${JEPQ.test(f.master || '') ? 'เทียบกับซื้อ JEPQ เอง' : 'เทียบกับหุ้นที่คุณสนใจ'}</a></p>`}`, '', ['fund', KIND[x]])).join('\n');
  return f.t.map((x) => card('tax' + (x === f.t[0] ? '' : '-' + x.toLowerCase()), `เงื่อนไขลดหย่อน ${T[x]}`, `<ul class="fli">${li[x].map((s) => `<li>${s}</li>`).join('')}</ul>${x === 'TESGX' ? '' : '<p><a class="fbtn main" href="/tools/taxfund">คำนวณสิทธิและวันที่ขายได้</a></p>'}`, '', ['fund', KIND[x]])).join('\n');
}
const JEPQ = /nasdaq equity premium income/i, codeOf = (f) => slugOf(f.main.c === 'main' ? f.a : f.main.c);
function paidCard(f) {
  const c = [f.main, f.pay].find((x) => x && x.t === 'DIV'); if (!c) return '';
  const xs = c.paid || [], sum = xs.reduce((a, [, v]) => a + v, 0), p = paidPct(c);
  return card('paid', 'ปันผลที่จ่ายใน 12 เดือน' + (c === f.main ? '' : ` หน่วย ${esc(clsName(c))}`), xs.length ? table(['วันที่จ่าย', 'บาทต่อหน่วย'], [...xs.map(([d, v]) => [thDate(d), v.toFixed(4)]), [`<b>รวม ${xs.length} ครั้ง</b>`, `<b>${sum.toFixed(4)}</b>`]]) + (has(p) ? `<p class="fsub">รวมเป็น ${pct(p)} ของราคาล่าสุด ก่อนหักภาษี ยอดนี้อาจรวมกำไรจากราคาที่กองแจกออกมา ปีต่อไปอาจจ่ายมากหรือน้อยกว่านี้ หรือไม่จ่าย</p>` : '') : '<p>ไม่พบรายการจ่ายใน 12 เดือนที่ผ่านมา กองนี้มีนโยบายจ่ายปันผล แต่จะจ่ายเมื่อไรขึ้นอยู่กับบริษัทจัดการ</p>');
}
// ปุ่มเอกสารเป็นลิงก์นอกเว็บ: สร้างด้วย JS ตามกติกาของเว็บ (check-site) · เปิดเฉพาะ https
const PDF_JS = `<script>(function(){[].forEach.call(document.querySelectorAll('[data-pdf]'),function(e){var u=e.getAttribute('data-pdf');if(!/^https:\\/\\//.test(u))return;var a=document.createElement('a');a.className='fbtn';a.href=u;a.target='_blank';a.rel='noopener nofollow';a.textContent=e.getAttribute('data-t');e.replaceWith(a)})})();</script>`;

// วันของข้อมูลล่าสุดที่หน้านั้นแสดง (ราคาต่อหน่วย หนังสือชี้ชวน พอร์ต) → lastmod ใน sitemap · ไม่มีวันที่ = '' ไม่ใช้วันที่ build
const dataDate = (fs) => fs.flatMap((f) => [f.fact, (f.port || {}).at, ...f.cls.flatMap((c) => [c.at, (c.nav || [])[0]])]).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d || '')).sort().pop() || '';
function fundPage(f, ctx) {
  const c = f.main, many = f.cls.length > 1, one = c.perf.f['1y'], kind = (abroad(f) ? 'หุ้นต่างประเทศ ' : '') + kinds(f).join(' / '), fact = c.at || f.fact;
  const said = [has(one) && `ผลตอบแทน 1 ปี ${pct(one, true)}`, has(total(c)) && `ค่าใช้จ่ายรวม ${pct(total(c))} ต่อปี`, f.risk && `ความเสี่ยงระดับ ${f.risk} จาก 8`].filter(Boolean);
  const boxes = [
    ['ราคาต่อหน่วยล่าสุด', c.nav ? c.nav[1].toFixed(4) : NONE, c.nav ? `บาท · ${thDate(c.nav[0])}` : ''],
    ['ค่าใช้จ่ายรวมที่เก็บจริง', pct(total(c)), has(total(c)) ? 'ต่อปี หักจากราคาต่อหน่วยแล้ว' : ''],
    ['ระดับความเสี่ยง', f.risk ? `${f.risk} <small>จาก 8</small>` : NONE, f.risk ? `<span class="frisk" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<i${i === f.risk ? ' class="on"' : ''}>${i}</i>`).join('')}</span>` : ''],
    ['ผลตอบแทน 1 ปี', ret(one), has(c.perf.b['1y']) ? `ตัวชี้วัด ${pct(c.perf.b['1y'], true)}` : fact ? `ณ ${thDate(fact)}` : ''],
  ];
  const gone = boxes.filter(([, v]) => v === NONE), key = gone.length > 1 ? boxes.filter((b) => !gone.includes(b)) : boxes;
  const near = ctx.near(f);
  const info = [['บริษัทจัดการ', f.amc && 'บลจ. ' + esc(f.amc)], ['ขนาดกองทุน', has(f.size) && big(f.size)], ['ตั้งกองเมื่อ', f.since && thDate(f.since)], ['กองทุนหลัก', f.master && esc(f.master) + (f.mc ? ` (${esc(f.mc)})` : '')], ['ซื้อขั้นต่ำ', c.min && has(c.min[0]) && `${c.min[0].toLocaleString('en-US')} ${c.min[1] === 'THB' || !c.min[1] ? 'บาท' : esc(c.min[1])}`], ['จ่ายปันผล', c.div == null ? null : c.div ? 'จ่าย' : 'ไม่จ่าย']].filter(([, v]) => v);
  return {
    href: f.href, ...(noReturn(f) ? { noindex: true, head: '\n<meta name="robots" content="noindex,follow">' } : {}), date: dataDate([f]), label: f.a, h1: f.a, title: `${f.a} ผลตอบแทน ค่าธรรมเนียม ความเสี่ยง`, type: 'WebPage', style: CSS, share: shareOf(f), ...(taxed(f) || abroad(f) ? ART.headIcon('fund', KIND[f.t[0]]) : iconOf(listOf(f))), parents: listOf(f).slug ? [HUB, { href: listOf(f).href, label: listOf(f).label }] : [HUB],
    desc: clip(`${f.a} กองทุน ${kind}${f.amc ? ' ของ บลจ. ' + f.amc : ''} ${said.join(' ').replace(/<[^>]+>/g, '') || 'ดูนโยบาย ค่าธรรมเนียม และสิ่งที่กองทุนถือ'}`),
    lead: `${esc(f.n || f.e || '')}<span class="ftags">${tag(f).map((x) => `<span>${esc(x)}</span>`).join('')}</span>`,
    body: `    ${key.length ? `<div class="fkey"${key === boxes ? '' : ` style="grid-template-columns:repeat(${key.length},1fr)"`}>${key.map(([l, v, s]) => `<div><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>` : ''}${key === boxes ? '' : gapLine(gone.map(([l]) => l))}
    ${many ? `<p class="fnote">ตัวเลขด้านบนและผลตอบแทนเป็นของหน่วย <b>${esc(clsName(c))}</b> ซึ่งมีเงินมากที่สุด <a href="#class">ดูทุกหน่วย</a></p>` : ''}
    ${card('return', 'ผลตอบแทน', returns(c, f), `${fact ? `ณ ${thDate(fact)} ` : ''}หักค่าใช้จ่ายรายปีของกองทุนแล้ว${c.perf.g && Object.keys(c.perf.g).length ? ` กลุ่มเดียวกันคือค่าเฉลี่ยของกองที่ลงทุนคล้ายกัน` : ''}`)}
    <div class="ftwo">${card('risk', 'ความเสี่ยงที่ผ่านมา', risk(c))}${card('fee', 'ค่าธรรมเนียม', fees(c))}</div>
    ${card('hold', 'ลงทุนในอะไร', holds(f, ctx.live), f.fact ? `ณ ${thDate(f.fact)}` : '')}
    ${paidCard(f)}
    ${taxBox(f)}
    ${many ? card('class', 'ชนิดหน่วยลงทุน', table(['หน่วย', 'ราคา', 'ค่าใช้จ่าย', '1 ปี'], f.cls.map((x) => [`${esc(clsName(x))}<small>${x.t === 'EQ' ? (x.div === false ? 'ไม่จ่ายปันผล' : 'หน่วยทั่วไป') : T[x.t]}</small>`, x.nav ? x.nav[1].toFixed(4) : NONE, pct(total(x)), ret(x.perf.f['1y'])]), 'f4')) : ''}
    ${card('about', 'ข้อมูลกองทุน', `<dl class="fdl">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${f.bench.length ? `<details class="fdet"><summary>ตัวชี้วัดที่กองทุนใช้</summary><ul class="fli">${f.bench.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></details>` : ''}${c.pdf ? `<p><span data-pdf="${esc(c.pdf)}" data-t="เปิดหนังสือชี้ชวนฉบับเต็ม (PDF)"></span></p>` : ''}`)}
    ${near.length ? card('near', `กองอื่นแบบเดียวกัน (${esc(taxed(f) || abroad(f) || !f.g.length ? [f.pol, AT[f.at]].filter(Boolean).join(' ') : listOf(f).label)})`, `<div class="fchips">${near.map((x) => `<a href="${x.href}">${esc(x.a)}</a>`).join('')}</div><p><a class="fbtn" href="/tools/fundcompare?f=${[f, ...near.slice(0, 3)].map(codeOf).join(',')}">เทียบกองนี้กับ ${Math.min(3, near.length)} กองข้างบน</a> <a class="fbtn" href="${listOf(f).href}">ดูทั้งหมด</a></p>`, !taxed(f) ? 'กองหลักเดียวกันมาก่อน แล้วตามด้วยขนาดใกล้เคียงกัน ไม่ใช่กองแนะนำ' : 'กองขนาดใหญ่ใกล้เคียงกัน ไม่ใช่กองแนะนำ') : ''}
    ${NOTE}
    ${PDF_JS}`,
  };
}
// หน้าหมวดหลักของกอง: ประเภทภาษีหรือวิธีจ่ายก่อน แล้วประเทศ แล้วธีม · ไม่เข้าหมวดใด = หน้าค้นหา
const listOf = (f) => LISTS.find((l) => l.href === (abroad(f) ? '/funds/foreign-dividend' : f.t[0] === 'RMF' ? '/funds/rmf' : taxed(f) ? '/funds/thai-esg' : '/funds/' + (GROUP_OF[f.g[0]] || ''))) || LISTS[0];
const iconOf = (l) => (l.ic ? ART.headIcon(...l.ic) : ART.headIcon('site', 'funds'));
// รูปแชร์: กองหุ้นนอกสายปันผลมีรูปของตัวเอง · กองอื่นใช้รูปของหน้าหมวด
const shareOf = (f) => { if (!abroad(f)) { const l = listOf(f); return { href: l.href, label: l.label }; } const j = JEPQ.test(f.master || ''); return { href: f.href, label: f.a, card: { category: f.t.filter((x) => x !== 'EQ').map((x) => T[x]).join(' / '), manager: f.amc ? 'บลจ. ' + f.amc : '', note: j ? 'ลงทุนใน JEPQ' : '', jepq: j } }; };
const clip = (s) => (s.length <= 155 ? s : s.slice(0, 154).replace(/\s+\S*$/, '') + '…');
const NOTE = '<p class="rnote">ข้อมูลมาจากหนังสือชี้ชวนส่วนสรุปรายเดือนและราคาต่อหน่วยที่บริษัทจัดการยื่นไว้ในชุดข้อมูลเปิดของภาครัฐ ตัวเลขหน้านี้อาจช้ากว่าหน้าเว็บของบริษัทจัดการ อ่านวิธีดูแต่ละค่าได้ที่<a href="/knowledge/funds">กองทุนรวมเบื้องต้น</a> ผลตอบแทนในอดีตไม่ได้รับประกันอนาคต ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p>';

// ── หน้ารวม ──
const GROUP_OF = Object.fromEntries(['th', 'us', 'china', 'japan', 'india', 'vietnam', 'asia', 'europe', 'world', 'tech', 'health'].map((g) => [g, (g === 'th' ? 'thai' : g) + '-stocks']));   // ลงท้าย -stocks: มีกองที่ชื่อย่อ CHINA อยู่จริง
const byGroup = (g, name, hint, ic) => ({ href: '/funds/' + GROUP_OF[g], slug: GROUP_OF[g], set: /^(tech|health)$/.test(g) ? 'theme' : 'place', ic: ic || ['fund', g], hint, short: 'หุ้น' + name, label: 'กองทุนหุ้น' + name, of: (f) => f.g.includes(g), h1: 'กองทุนหุ้น' + name, title: `กองทุนหุ้น${name} ทั้งหมด เทียบค่าธรรมเนียมและผลตอบแทน` });
const LISTS = [
  { ...HUB, slug: '', of: () => true, h1: 'กองทุนรวม', title: 'กองทุนรวมไทย แยกตามประเทศและเป้าหมาย เทียบค่าธรรมเนียม' },
  { href: '/funds/rmf', slug: 'rmf', set: 'goal', ic: ['fund', 'rmf'], hint: 'เก็บเงินเกษียณ ลดหย่อนได้', label: 'กองทุน RMF', of: (f) => f.t.includes('RMF'), h1: 'กองทุน RMF', title: 'กองทุน RMF ทั้งหมด เทียบค่าธรรมเนียมและผลตอบแทน' },
  { href: '/funds/thai-esg', slug: 'thai-esg', set: 'goal', ic: ['fund', 'thaiesg'], hint: 'ลงทุนในไทย ลดหย่อนได้', label: 'กองทุน Thai ESG', of: (f) => f.t.some((x) => /^TESG/.test(x)), h1: 'กองทุน Thai ESG', title: 'กองทุน Thai ESG และ Thai ESGX เทียบค่าธรรมเนียมและผลตอบแทน' },
  { href: '/funds/foreign-dividend', slug: 'foreign-dividend', set: 'goal', ic: ['fund', 'paydiv'], hint: 'รับเงินระหว่างทาง', label: 'กองหุ้นนอกปันผล', of: abroad, h1: 'กองหุ้นต่างประเทศสายปันผล', title: 'กองทุนหุ้นต่างประเทศจ่ายปันผลและขายคืนอัตโนมัติ ทั้งหมด', pay: 1 },
  byGroup('th', 'ไทย', 'บริษัทในตลาดหุ้นไทย'), byGroup('us', 'สหรัฐ', 'S&P 500 Nasdaq และอื่นๆ'), byGroup('world', 'ทั่วโลก', 'กระจายหลายประเทศ'), byGroup('china', 'จีน', 'จีนและฮ่องกง'), byGroup('japan', 'ญี่ปุ่น', 'นิกเคอิ 225 และอื่นๆ'), byGroup('vietnam', 'เวียดนาม', 'VN30 และอื่นๆ'), byGroup('india', 'อินเดีย', 'บริษัทในอินเดีย'), byGroup('asia', 'เอเชียและตลาดเกิดใหม่', 'หลายประเทศในภูมิภาค'), byGroup('europe', 'ยุโรป', 'บริษัทในยุโรป'),
  byGroup('tech', 'เทคโนโลยี', 'AI ชิป ซอฟต์แวร์', ['cat', 'ai-chips']), byGroup('health', 'สุขภาพ', 'ยา โรงพยาบาล เครื่องมือแพทย์', ['cat', 'healthcare']),
];
const ALL = { href: '/funds/all', label: 'รายชื่อกองทุนทั้งหมด' };
// เครื่องมือกองทุน · อยู่ทุกหน้าหมวด
const GO = [['/tools/taxfund', 'ซื้อลดหย่อนได้อีกเท่าไร', 'taxfund'], ['/tools/fundcompare', 'เทียบกองทุน 2 ถึง 4 กอง', 'fundcompare'], ['/tools/stockfund', 'หุ้น vs กองทุน เลือกอะไรดี', 'stockfund'], ['/tools/jepq', 'JEPQ ซื้อเองหรือผ่านกองไทย', 'jepq']];
const TOOLNAV = `    <nav class="fgo" aria-label="เครื่องมือกองทุน"><p>เครื่องมือช่วยคิด</p><div class="fg4">${GO.map(([h, t, i]) => `<a href="${h}">${ART.icon('tools', i, 40, true)}<span><b>${t}</b></span></a>`).join('')}</div></nav>`;
const SETS = [['goal', 'ตามเป้าหมาย'], ['place', 'ตามประเทศ'], ['theme', 'ตามธุรกิจ']];
// กล่องหมวดในหน้าค้นหา · หมวดที่ยังไม่มีกองไม่แสดง
const BOXES = (ls, count) => SETS.map(([k, t]) => [t, ls.filter((l) => l.set === k)]).filter(([, xs]) => xs.length).map(([t, xs]) => `    <nav class="fgo" aria-label="หมวดกองทุน${t}"><p>${t}</p><div class="fg3">${xs.map((l) => `<a href="${l.href}">${ART.icon(...l.ic, 52, true)}<span><b>${l.short || l.label}</b><small>${esc(l.hint)}</small><small class="fct">${count(l)} กอง</small></span></a>`).join('')}</div></nav>`).join('\n');
const CHIPS = (ls, self) => `    <nav class="fgo fother" aria-label="หมวดกองทุนอื่น"><h2>หมวดกองทุนอื่น</h2><div class="fg3"><a href="${HUB.href}">${ART.icon('fund', 'info', 52)}<span><b>ค้นหาทุกกอง</b><small>ค้นหาและกรองจากทุกหมวด</small></span></a>${ls.filter((l) => l.slug && l !== self).map((l) => `<a href="${l.href}">${ART.icon(...l.ic, 52)}<span><b>${l.short || l.label}</b><small>${esc(l.hint)}</small></span></a>`).join('')}</div></nav>`;
const WAYS = (fs) => { const n = (t) => fs.filter((f) => f.t.includes(t)).length; return card('ways', 'รับเงินจากกองได้ 3 แบบ', `<div class="fway">${[['DIV', 'กองจ่ายปันผลเข้าบัญชี', `ถูกหักภาษี ${RULES.tax.abroad.fundDiv}% ตอนจ่าย`], ['RED', 'กองขายหน่วยของคุณบางส่วนแล้วโอนเงินให้', 'กฎหมายยกเว้นภาษีกำไรจากการขายหน่วยลงทุนให้บุคคลธรรมดา แต่หน่วยลดลงทุกครั้ง'], ['HD', 'กองลงทุนในหุ้นปันผล แต่ไม่จ่ายออกมา', 'เงินอยู่ในกองต่อ อยากใช้เงินต้องสั่งขายเอง']].map(([t, a, b]) => `<div>${ART.icon('fund', KIND[t], 72)}<b>${T[t]}</b><span>${a}</span><small>${b}</small><small>${n(t)} กอง</small></div>`).join('')}</div><p class="fsub">ทั้งสามแบบใช้ลดหย่อนภาษีไม่ได้ อยากรู้ว่าต่างจากซื้อหุ้นนอกเองแค่ไหน ดูตัวอย่างที่<a href="/tools/jepq">JEPQ ซื้อเองหรือผ่านกองไทย</a></p>`); };
const seg = (k, l, os) => `<div class="fseg" role="group" aria-label="${l}"><span>${l}</span>${[['', 'ทั้งหมด'], ...os].map(([v, t], i) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${!i}">${t}</button>`).join('')}</div>`;
const PER = 30, FIELDS = (l) => [['ค่าใช้จ่าย', 'e'], ['1 ปี', '1'], ['3 ปี ต่อปี', '3'], [l.pay ? 'ปันผล 12 เดือน' : '5 ปี ต่อปี', '5']];
/** แถวของกองในหน้าหมวด · รูปแบบเดียวกับที่ LIST_JS สร้างในเบราว์เซอร์
 *  [ชื่อย่อ, ที่อยู่, คำใต้ชื่อ, บลจ., เสี่ยง, [ขนาดล้านบาท, ค่าใช้จ่าย, 1 ปี, 3 ปี, 5 ปี|ปันผล], ประเภท, สินทรัพย์, ที่ไหน, คำค้นเพิ่ม, คำแทนช่องปันผลที่ว่าง] */
function rowOf(f, l) {
  const c = (l.pay && f.pay) || f.main, p = c.perf.f, d = (v) => (has(v) ? Math.round(v * 100) / 100 : null);
  return [f.a, f.s, kinds(f).join(' / '), f.amc || '', f.risk || 0, [has(f.size) ? Math.round(f.size / 1e5) / 10 : null, d(total(c)), d(p['1y']), d(p['3y']), d(l.pay ? paidPct(c) : p['5y'])], f.t.join(' '), f.pol || '', f.at || '',
    [f.n, f.e, ...f.cls.map((x) => (x.c === 'main' ? '' : x.c)), f.master && !taxed(f) ? f.master + (JEPQ.test(f.master) ? ' JEPQ' : '') : ''].filter(Boolean).join(' '), l.pay ? (c.t === 'DIV' ? 'ไม่พบ' : c.t === 'RED' ? '' : 'ไม่จ่าย') : ''];
}
const rowHtml = (x, l) => `<a class="fr" href="/funds/${x[1]}"><span><b>${esc(x[0])}</b><small>${esc(x[2])}${x[3] ? ' · ' + esc(x[3]) : ''}</small></span><span data-l="เสี่ยง">${x[4] ? x[4] + ' / 8' : NONE}</span>${FIELDS(l).map(([n, k], i) => `<span data-l="${n}">${k === 'e' || (l.pay && k === '5') ? (has(x[5][i + 1]) ? pct(x[5][i + 1]) : (k === '5' && x[10]) || NONE) : ret(x[5][i + 1])}</span>`).join('')}<span data-l="ขนาด">${has(x[5][0]) ? x[5][0].toLocaleString('en-US', { maximumFractionDigits: x[5][0] < 10 ? 1 : 0 }) + ' ลบ.' : NONE}</span></a>`;
const sorted = (l, all) => all.filter(l.of).sort((a, b) => (b.size || 0) - (a.size || 0) || (a.s < b.s ? -1 : 1));
function hubPage(l, all, ls) {
  const fs = sorted(l, all), rows = fs.map((f) => rowOf(f, l)), home = !l.slug, types = Object.keys(T).filter((t) => fs.some((f) => f.t.includes(t))), of = (f) => (l.pay && f.pay) || f.main;
  const amcs = [...new Set(fs.map((f) => f.amc).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), day = fs.map((f) => (f.main.nav ? f.main.nav[0] : '')).sort().pop();
  const pols = Object.values(POL).filter((p) => fs.some((f) => f.pol === p)), ats = Object.keys(AT).filter((a) => fs.some((f) => f.at === a));
  const med = (l.pay ? PAYOUT.map((t) => [T[t], (f) => f.pay.t === t]) : l.set === 'place' || l.set === 'theme' ? [['กองลดหย่อนภาษี', taxed], ['กองที่ลดหย่อนไม่ได้', (f) => !taxed(f)]] : [['กองดัชนี', (f) => f.idx], ['กองหุ้นไทย', (f) => f.pol === 'หุ้น' && f.at === 'th'], ['กองหุ้นต่างประเทศ', (f) => f.pol === 'หุ้น' && f.at === 'out'], ['ตราสารหนี้', (f) => f.pol === 'ตราสารหนี้']]).map(([n, q]) => { const xs = fs.filter(q); return [n, median(xs.map((f) => total(of(f)))), xs.length]; }).filter(([, v, n]) => has(v) && n >= 5);
  const n = fs.length.toLocaleString('en-US'), ph = home ? 'ชื่อกอง บริษัท หรือกองหลัก เช่น JEPQ' : l.pay ? 'ชื่อกอง บริษัทจัดการ หรือกองหลัก เช่น JEPQ' : 'ชื่อย่อ ชื่อกองทุน หรือบริษัทจัดการ';
  const byType = types.length > 1 ? seg('t', l.pay ? 'วิธีจ่าย' : 'ประเภท', types.map((t) => [t, T[t]])) : '', filters = `${home ? byType : ''}${pols.length > 1 ? seg('p', 'ลงทุนใน', pols.map((p) => [p, p])) : ''}${ats.length > 1 ? seg('a', 'ที่ไหน', ats.map((a) => [a, { th: 'ไทย', out: 'ต่างประเทศ', mix: 'ทั้งสองแบบ' }[a]])) : ''}
    <div class="fsel"><label>บริษัทจัดการ<select class="fin" data-k="m"><option value="">ทั้งหมด</option>${amcs.map((a) => `<option>${esc(a)}</option>`).join('')}</select></label><label>ความเสี่ยง<select class="fin" data-k="r"><option value="">ทุกระดับ</option>${[1, 2, 3, 4, 5, 6, 7, 8].filter((r) => fs.some((f) => f.risk === r)).map((r) => `<option value="${r}">ระดับ ${r}</option>`).join('')}</select></label><label>เรียงตาม<select class="fin" id="fsort"><option value="z-">ขนาดใหญ่ก่อน</option><option value="n+">ชื่อ ก่อนไปหลัง</option><option value="e+">ค่าใช้จ่ายน้อยก่อน</option><option value="1-">ผลตอบแทน 1 ปี มากก่อน</option><option value="3-">ผลตอบแทน 3 ปี มากก่อน</option>${l.pay ? '<option value="5-">ปันผล 12 เดือน มากก่อน</option>' : '<option value="5-">ผลตอบแทน 5 ปี มากก่อน</option>'}<option value="k+">ความเสี่ยงน้อยก่อน</option></select></label></div>`;
  const find = `    <section class="fcard" id="find"><h2>${home ? 'ค้นหากองทุน' : 'ค้นหาและกรอง'}</h2>
    <label class="sro" for="fq">ชื่อย่อ ชื่อกองทุน หรือบริษัทจัดการ</label><input id="fq" class="fin" type="search" autocomplete="off" placeholder="${esc(ph)}">${home ? '' : byType}
    <details class="fdet"><summary>ตัวกรองและการเรียง</summary>${filters}</details></section>`;
  const list = `    <section class="fcard" id="list"${home ? ' hidden' : ''}><h2>${home ? 'ผลการค้นหา' : 'รายชื่อกองทุน'}</h2><p id="fn" class="fsub" role="status">${home ? '' : `${n} กอง เรียงตามขนาด${rows.length > PER ? ` แสดง ${PER} กองแรก` : ''}`}</p>
    <div class="flist" data-src="/data/fundlist-${l.slug || 'index'}.json" data-pay="${l.pay ? 1 : ''}" data-n="${fs.length}"><div class="fr fh" aria-hidden="true"><span>กองทุน</span><span>เสี่ยง</span>${FIELDS(l).map(([t]) => `<span>${t}</span>`).join('')}<span>ขนาด</span></div>
${home ? '' : rows.slice(0, PER).map((x) => rowHtml(x, l)).join('\n')}
    </div><p><button type="button" class="fbtn" id="fmore"${home || rows.length <= PER ? ' hidden' : ''}>ดูเพิ่มอีก ${Math.min(PER, Math.max(0, rows.length - PER))} กอง</button></p></section>`;
  const mid = med.length ? card('mid', 'ค่าใช้จ่ายรวมต่อปี ค่ากลางของแต่ละแบบ', `<div class="fkey fmed">${med.map(([l2, v, k]) => `<div><span>${l2}</span><b>${pct(v)}</b><small>จาก ${k} กอง</small></div>`).join('')}</div>`, 'ใช้เป็นจุดเทียบว่ากองที่สนใจเก็บแพงหรือถูกกว่ากองแบบเดียวกัน <a href="/knowledge/funds">วิธีอ่านข้อมูลกองทุน</a>') : '<p class="fnote"><a href="/knowledge/funds">วิธีอ่านข้อมูลกองทุน</a></p>';
  const note = `    <p class="fnote">ผลตอบแทนและค่าใช้จ่ายมาจากหนังสือชี้ชวนสิ้นเดือนล่าสุดของแต่ละกอง${day ? ` ขนาดกองทุนคิดจากราคาต่อหน่วยล่าสุดถึง ${thDate(day)}` : ''} กองที่มีหลายหน่วยแสดงหน่วยที่มีเงินมากที่สุด${l.pay ? ' ปันผล 12 เดือนคือเงินที่จ่ายจริงต่อหน่วยเทียบกับราคาล่าสุดก่อนหักภาษี ไม่ใช่ผลตอบแทน ยอดที่สูงอาจรวมกำไรจากราคาที่กองแจกออกมา และปีหน้าอาจไม่จ่ายเท่าเดิม แสดงเฉพาะหน่วยที่เปิดขายแล้วและคนทั่วไปซื้อได้' : ''}${home || l.set === 'place' || l.set === 'theme' ? ' กองหุ้นทั่วไปแสดงเฉพาะกองที่มีขนาดตั้งแต่ 100 ล้านบาทและมีผลตอบแทนอย่างน้อย 1 ปี' : ''}${l.set === 'place' || l.set === 'theme' ? ' เราจัดหมวดจากชื่อกองและกองหลัก' : ''}</p>`;
  return {
    href: l.href, date: dataDate(fs), label: l.label, h1: l.h1, title: l.title, style: CSS, ...iconOf(l), ...(l.slug ? { parents: [HUB] } : {}), data: ['fundlist-' + (l.slug || 'index'), rows],
    desc: clip(home ? `ค้นหากองทุนรวมไทย ${n} กอง แยกตามประเทศ เป้าหมาย และธุรกิจ เทียบค่าใช้จ่ายที่เก็บจริง ผลตอบแทน และความเสี่ยง` : `${l.pay ? 'กองทุนหุ้นต่างประเทศที่จ่ายปันผล ขายคืนอัตโนมัติ หรือเน้นหุ้นปันผล' : l.label} ${n} กอง ค้นหาและเทียบค่าใช้จ่ายที่เก็บจริง ผลตอบแทน 1 3 และ 5 ปี ระดับความเสี่ยง และสิ่งที่กองทุนถือ`),
    lead: `<b>${n}</b>&nbsp;กอง เทียบด้วยข้อเท็จจริง ไม่มีกองแนะนำ`,
    body: [...(home ? [find, list, BOXES(ls, (x) => all.filter(x.of).length), TOOLNAV, mid, `    <p class="fall1"><a class="fbtn" href="${ALL.href}">${ALL.label}</a></p>`] : [l.pay ? WAYS(fs) : '', find, list, mid, TOOLNAV, CHIPS(ls, l)]), note, '    ' + NOTE, `    <script>${LIST_JS}</script>`].filter(Boolean).join('\n'),
  };
}
/** รายชื่อทุกกองแยกตามบริษัทจัดการ: ทางเข้าหน้ารายกองที่ไม่ต้องใช้ JavaScript */
function allPage(all) {
  const by = new Map(); for (const f of all) { const k = f.amc || 'ไม่ระบุ'; (by.get(k) || by.set(k, []).get(k)).push(f); }
  const n = all.length.toLocaleString('en-US'), xs = [...by].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'th'));
  return { ...ALL, date: dataDate(all), h1: ALL.label, title: 'รายชื่อกองทุนทั้งหมด แยกตามบริษัทจัดการ', style: CSS, ...ART.headIcon('site', 'funds'), parents: [HUB], desc: clip(`รายชื่อกองทุนรวม ${n} กอง จาก ${xs.length} บริษัทจัดการ กดชื่อกองเพื่อดูค่าใช้จ่าย ผลตอบแทน ความเสี่ยง และสิ่งที่กองทุนถือ`), lead: `<b>${n}</b>&nbsp;กอง จาก ${xs.length} บริษัทจัดการ กดชื่อบริษัทเพื่อดูรายชื่อ`,
    body: xs.map(([k, fs]) => `    <details class="fcard fall"><summary><b>${esc(k)}</b> ${fs.length} กอง</summary><div class="fchips">${fs.sort((a, b) => (a.s < b.s ? -1 : 1)).map((f) => `<a href="${f.href}">${esc(f.a)}</a>`).join('')}</div></details>`).join('\n') + `\n${TOOLNAV}\n    ${NOTE}` };
}
/** รายชื่อกองแบบย่อให้เครื่องมือค้นหา (dist/data/funds.json) · [id, ชื่อย่อ, ชื่อไทย, บลจ., ประเภท, วันที่ผลตอบแทน, {ปี: % ต่อปี}, {ปี: ความผันผวน}, ขาดทุนสูงสุด, ค่าใช้จ่ายรวม, ค่าซื้อ, ค่าขาย, จ่ายปันผล, ที่อยู่หน้า, นโยบาย, th|out|mix, สัดส่วน 5 อันดับแรก, ความเสี่ยง, ขนาดหน่วย (ล้านบาท), ป้องกันค่าเงิน %, [5 อันดับแรก], กองดัชนี, ปันผล 12 เดือน % ของราคา] · ประเภท: RMF TESG TESGX DIV RED HD */
function toolData(funds, navs = {}) {
  const yrs = (o) => Object.fromEntries([1, 3, 5, 10].filter((y) => has(o[y + 'y'])).map((y) => [y, o[y + 'y']])), pctFee = (x) => (x && has(x[0]) && x[0] < 20 ? x[0] : null);
  const sizeOf = (f, c) => { const n = (navs[f.id] || {})[c.c]; return n && has(n[2]) ? Math.round(n[2] / 1e5) / 10 : null; };
  return funds.flatMap((f) => f.cls.map((c) => { const a = c.c === 'main' ? f.a : c.c; return [slugOf(a), a, f.n, f.amc, c.t, c.at, yrs(c.perf.f), yrs(c.perf.sf), c.mdd, (c.fee.total || [])[0] || null, pctFee(c.fee.front), pctFee(c.fee.back), c.div, '/funds/' + f.s, f.pol, f.at, f.top.length >= 5 ? Math.round(f.top.slice(0, 5).reduce((s, x) => s + x[1], 0) * 10) / 10 : null, f.risk, sizeOf(f, c), c.fx, f.top.slice(0, 5).map((x) => x[0]), f.idx ? 1 : 0, ...(c.t === 'DIV' ? [Math.round((paidPct({ ...c, nav: (navs[f.id] || {})[c.c] }) || 0) * 100) / 100 || null] : [])]; }));
}
// sync(): เบราว์เซอร์คืนค่าช่องค้นและเมนูเดิมเมื่อโหลดซ้ำหรือกดกลับ · รายชื่อต้องกรองตามค่าที่เห็น (บางตัวคืนค่าหลังสคริปต์ทำงาน จึงอ่านซ้ำตอน pageshow)
const LIST_JS = `(function(){var N=${PER},$=function(i){return document.getElementById(i)},q=$('fq'),so=$('fsort'),mo=$('fmore'),nm=$('fn'),sec=$('list'),box=document.querySelector('.flist'),pay=box.getAttribute('data-pay'),home=sec.hidden,st={},lim=N,D=null,req=null;
var norm=function(s){return s.toLowerCase().replace(/[\\s\\/.,()&'+–-]/g,'')},esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})},NO='<span class="fno">ไม่มีข้อมูล</span>';
var pc=function(v,c){return v==null?NO:c?'<span class="'+(v>0?'up':v<0?'dn':'')+'">'+(v<0?'−':v>0?'+':'')+Math.abs(v).toFixed(2)+'%</span>':(v<0?'−':'')+Math.abs(v).toFixed(2)+'%'},cell=function(l,h){return'<span data-l="'+l+'">'+h+'</span>'};
function row(x){var v=x[5];return'<a class="fr" href="/funds/'+x[1]+'"><span><b>'+esc(x[0])+'</b><small>'+esc(x[2])+(x[3]?' · '+esc(x[3]):'')+'</small></span>'+cell('เสี่ยง',x[4]?x[4]+' / 8':NO)+cell('ค่าใช้จ่าย',pc(v[1]))+cell('1 ปี',pc(v[2],1))+cell('3 ปี ต่อปี',pc(v[3],1))+(pay?cell('ปันผล 12 เดือน',v[4]==null&&x[10]?x[10]:pc(v[4])):cell('5 ปี ต่อปี',pc(v[4],1)))+cell('ขนาด',v[0]==null?NO:v[0].toLocaleString('en-US',{maximumFractionDigits:v[0]<10?1:0})+' ลบ.')+'</a>'}
function load(){return req||(req=fetch(box.getAttribute('data-src')).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){D=d.map(function(x){return{x:x,n:x[0],w:norm(x[0]+x[3]+x[9]),t:' '+x[6]+' ',p:x[7],a:x[8],m:x[3],r:String(x[4]||''),k:x[4]||null,z:x[5][0],e:x[5][1],1:x[5][2],3:x[5][3],5:x[5][4]}})}).catch(function(e){req=null;throw e}))}
function draw(){var w=norm(q.value),k=so.value.charAt(0),up=so.value.charAt(1)==='+',on=D.filter(function(x){return(!w||x.w.indexOf(w)>=0)&&(!st.t||x.t.indexOf(' '+st.t+' ')>=0)&&(!st.p||x.p===st.p)&&(!st.a||x.a===st.a)&&(!st.m||x.m===st.m)&&(!st.r||x.r===st.r)});
on.sort(function(a,b){if(w){var i=norm(a.n).indexOf(w)===0,j=norm(b.n).indexOf(w)===0;if(i!==j)return i?-1:1}var p=a[k],c=b[k];if(p===c)return a.n<b.n?-1:1;if(p==null)return 1;if(c==null)return -1;return(p<c?-1:1)*(up?1:-1)});
var h=box.firstElementChild;box.innerHTML=on.slice(0,lim).map(function(x){return row(x.x)}).join('');box.insertBefore(h,box.firstChild);
mo.hidden=on.length<=lim;mo.textContent='ดูเพิ่มอีก '+Math.min(N,on.length-lim)+' กอง';nm.textContent=on.length?'พบ '+on.length.toLocaleString('en-US')+' กอง แสดง '+Math.min(lim,on.length):'ไม่พบกองทุนที่ตรงกับตัวกรอง ลองเอาตัวกรองออกบางข้อ';
if(home)sec.hidden=!w&&!Object.keys(st).some(function(i){return st[i]})&&so.selectedIndex===0}
function go(){if(D)return draw();if(home)sec.hidden=false;nm.textContent='กำลังโหลดรายชื่อ';load().then(draw,function(){nm.textContent='โหลดรายชื่อไม่สำเร็จ ลองอีกครั้ง'})}
function reset(){lim=N;go()}
q.addEventListener('focus',function(){load().catch(function(){})});q.addEventListener('input',reset);so.addEventListener('change',reset);mo.addEventListener('click',function(){lim+=N;go()});
[].forEach.call(document.querySelectorAll('.fseg button'),function(b){b.addEventListener('click',function(){st[b.getAttribute('data-k')]=b.getAttribute('data-v');[].forEach.call(b.parentNode.querySelectorAll('button'),function(x){x.setAttribute('aria-pressed',x===b)});reset()})});
[].forEach.call(document.querySelectorAll('select[data-k]'),function(s){s.addEventListener('change',function(){st[s.getAttribute('data-k')]=s.value;reset()})});
function sync(){var on=q.value||so.selectedIndex>0;[].forEach.call(document.querySelectorAll('select[data-k]'),function(s){st[s.getAttribute('data-k')]=s.value;if(s.value)on=1});if(on)reset()}
sync();window.addEventListener('pageshow',function(e){if(!e.persisted)sync()})})();`;

const CSS = ART.FIG_CSS + `
  .fgo{margin-top:16px}.fother h2{margin:0 0 8px;font-size:19px;line-height:1.4;color:var(--ink)}.fgo>p{margin:0 0 8px;font-size:15.5px;font-weight:700;color:var(--ink)}.fg3,.fg4{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.fg4{grid-template-columns:repeat(4,1fr)}.fgo a{display:flex;align-items:center;gap:12px;min-width:0;min-height:64px;padding:12px 14px;border:1px solid #d7e2f4;border-radius:16px;background:#fff;color:var(--ink);text-decoration:none}.fgo a:hover{border-color:#1557b0;background:#f3f7fe}.fgo a:focus-visible{outline:3px solid #1557b0;outline-offset:2px}.fgo img{flex:none}.fgo span{min-width:0}.fgo b{display:block;font-size:17px;line-height:1.4}.fg4 b{font-size:15.5px}.fgo small{display:block;font-size:14px;line-height:1.45;color:var(--ink-2)}.fgo .fct{font-weight:600;color:#1557b0}
  .fall{padding:4px 20px}.fall summary{min-height:44px;display:flex;align-items:center;gap:8px;cursor:pointer}.fall summary b{color:#1557b0;font-size:17px}.fall[open]{padding-bottom:18px}#find .fdet{margin-top:6px}#find .fdet:not([open]){margin-bottom:-12px}#list[hidden]{display:none}.fall1{margin:14px 0 0}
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
  .fkey+.fgap,.hdt+.fgap{margin:10px 4px 0}
  .fli{margin:8px 0 0;padding-left:20px}.fnote{margin:12px 4px 0;font-size:14px;line-height:1.7;color:var(--ink-2)}.fnote a{color:#1557b0}
  .fdl{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 20px;margin:12px 0 0}.fdl dt{font-size:13.5px}.fdl dd{margin:0;color:var(--ink);font-weight:600;overflow-wrap:anywhere}
  .fin{width:100%;box-sizing:border-box;min-height:46px;margin-top:6px;padding:9px 14px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #8496b3;border-radius:12px}
  .fin:focus-visible,.fseg button:focus-visible,.fbtn:focus-visible,.fr:focus-visible{outline:3px solid #1557b0;outline-offset:2px}
  .fseg{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px}.fseg span{width:76px;font-size:14.5px;font-weight:600;color:var(--ink)}.fseg button{min-height:44px;padding:6px 14px;border:1px solid #c3d4ee;border-radius:12px;background:#eef4fd;color:#1557b0;font:inherit;font-size:15px;cursor:pointer}.fseg button[aria-pressed=true]{background:#1557b0;border-color:#1557b0;color:#fff;font-weight:600}
  .fsel{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:14px}.fsel label{font-size:14.5px;font-weight:600;color:var(--ink)}
  .flist{margin-top:10px}.fr{display:grid;grid-template-columns:minmax(0,1fr) 74px 92px 92px 92px 92px 104px;gap:8px;align-items:center;padding:10px 8px;border-bottom:1px solid #d7e2f4;color:var(--ink-2);text-decoration:none;font-size:15px;line-height:1.45}.fr[hidden]{display:none}.fr>span{text-align:right;font-variant-numeric:tabular-nums}.fr>span:first-child{text-align:left;min-width:0;overflow-wrap:anywhere}.fr b{display:block;color:#1557b0}.fr small{display:block;font-size:13px;color:var(--muted)}.fh{background:#e7effb;color:var(--ink);font-weight:600;font-size:14px;border-radius:8px}a.fr:hover{background:#f3f7fe}
  @media(max-width:900px){.fkey{grid-template-columns:1fr 1fr}.ftwo{grid-template-columns:1fr}.fdl{grid-template-columns:1fr 1fr}.fway{grid-template-columns:1fr}}
  @media(max-width:760px){.fh{display:none}.fr{grid-template-columns:repeat(3,1fr);gap:8px 10px;padding:14px 12px;margin-top:8px;border:1px solid #d7e2f4;border-radius:14px;background:#f6f9fe}.fr>span{text-align:left}.fr>span:first-child{grid-column:1/-1}.fr>span[data-l]::before{content:attr(data-l);display:block;font-size:12.5px;color:var(--muted)}.fsel{grid-template-columns:1fr}.fseg span{width:100%}
    .fg3 a{flex-direction:column;gap:6px;padding:12px 6px;text-align:center}.fg3 small:not(.fct){display:none}.fg3 b{font-size:14.5px}.fg4{grid-template-columns:1fr 1fr}.fg3,.fg4{gap:8px}.fg4 a{gap:9px;padding:10px}.fg4 b{font-size:14.5px}.fg4 img{width:34px;height:34px}.fway>div{display:grid;grid-template-columns:64px minmax(0,1fr);column-gap:14px}.fway>div>*{grid-column:2}.fway img{grid-column:1;grid-row:1/5;width:64px;height:64px;align-self:center}
    .fkey{gap:8px}.fkey>div{padding:13px 13px}.fkey b{font-size:24px}.fkey span{font-size:14px}.fmed b{font-size:22px}.fcard{padding:16px 14px 18px}.fcard h2{font-size:19px}.ftab{font-size:14px}.ftab th,.ftab td{padding:9px 5px}.ftab thead th{font-size:13px}.frisk{gap:2px}.frisk i{font-size:11.5px}.fno{font-size:12.5px}}
`;

function pages(funds, navs, live) {
  const all = join(funds, navs), key = (f) => (taxed(f) || abroad(f) ? f.t[0] : 'EQ' + f.g.join());
  const near = (f) => all.filter((x) => x !== f && x.pol === f.pol && x.at === f.at && (key(x) === key(f) || (abroad(f) && abroad(x) && twin(f, x)))).map((x) => [(!taxed(f) && twin(f, x) ? -99 : 0) + Math.abs(Math.log((x.size || 1) / (f.size || 1))), x]).sort((a, b) => a[0] - b[0] || (a[1].s < b[1].s ? -1 : 1)).slice(0, 6).map(([, x]) => x);
  if (!all.length) return { hubs: [], funds: [], data: [] };
  const ls = LISTS.filter((l) => all.some(l.of)), hubs = [...ls.map((l) => hubPage(l, all, ls)), allPage(all)];
  return { hubs, funds: all.map((f) => fundPage(f, { live, near })), data: hubs.filter((h) => h.data).map((h) => h.data) };
}
// ── "กองไหนถือหุ้นตัวนี้" ในรายงานหุ้นไทย ──
const HOLD = { top: 5, max: 20 };
/** { at, of, by } · at = วันสิ้นไตรมาสล่าสุด of = จำนวนกองที่ถือหุ้นไทย by = Map(ชื่อย่อหุ้น → [[กอง, % ของกอง]] มากไปน้อย) 
 * ★ กองส่งพอร์ตไตรมาสใหม่ไม่พร้อมกัน → นับไตรมาสก่อนหน้าด้วย (ไม่เกิน 100 วัน) แล้วเขียนวันที่ในแถว ไม่งั้นกล่องเกือบว่างช่วงเปลี่ยนไตรมาส · เก่ากว่านั้นไม่นับ */
function holders(funds) {
  const own = funds.filter((f) => f.port && f.port.th.length), at = own.reduce((a, f) => (f.port.at > a ? f.port.at : a), ''), now = own.filter((f) => Date.parse(at) - Date.parse(f.port.at) <= 100 * 864e5), by = new Map();
  for (const f of now) for (const [s, v] of f.port.th) by.set(s, [...(by.get(s) || []), [f, v]]);
  for (const l of by.values()) l.sort((a, b) => b[1] - a[1] || (a[0].s < b[0].s ? -1 : 1));
  return { at, of: now.length, by };
}
/** กล่องในรายงานหุ้น (สไตล์ .relstk อยู่ใน build.js) · ไม่มีกองถือ = ไม่มีกล่อง */
function holdersHtml(sym, h) {
  const l = h.by.get(sym);
  if (!l) return '';
  const s = esc(sym), w = (v) => (v > 0 ? v.toFixed(2) + '%' : 'ไม่ถึง 0.01%');
  const row = ([f, v]) => `<tr><td><a href="/funds/${encodeURIComponent(f.s)}"><b>${esc(f.a)}</b><small>${esc([...kinds({ ...f, pol: POL[f.pol] || f.pol }), 'บลจ. ' + f.amc, ...(f.port.at === h.at ? [] : ['ข้อมูล ' + thDate(f.port.at)])].join(' · '))}</small></a></td><td>${w(v)}</td></tr>`;
  const tab = (x) => `<div class="ptw"><table class="ptab"><thead><tr><th>กองทุน</th><th>${s} ในกอง</th></tr></thead><tbody>${x.map(row).join('')}</tbody></table></div>`, rest = l.slice(HOLD.top, HOLD.max);
  return `<div id="funds"><h2>กองทุนที่ถือหุ้น ${s}</h2><p>มี ${l.length} กองถือ ${s} ${l.every(([f]) => f.port.at === h.at) ? 'ณ ' + thDate(h.at) : 'ตามข้อมูลล่าสุดของแต่ละกอง'} จาก ${h.of} กองในเว็บนี้ที่ถือหุ้นไทยโดยตรง${l.length > 1 ? ' เรียงจากกองที่ให้น้ำหนักหุ้นนี้มากสุด' : ''}</p>${tab(l.slice(0, HOLD.top))}` +
    (rest.length ? `<details><summary>ดูอีก ${rest.length} กอง</summary>${tab(rest)}${l.length > HOLD.max ? `<p class="how">แสดง ${HOLD.max} กองแรกจาก ${l.length} กอง</p>` : ''}</details>` : '') +
    `<p class="how">ข้อมูลพอร์ตออกทุกไตรมาส กองอาจซื้อหรือขายไปแล้วหลังวันนั้น การที่กองถือไม่ได้แปลว่าหุ้นนี้น่าซื้อ</p><p class="how"><a href="/funds/thai-stocks">ดูกองทุนหุ้นไทยทั้งหมด</a></p></div>`;
}
module.exports = { holders, holdersHtml, toolData, HUB, LISTS: [...LISTS, ALL].map(({ href, label }) => ({ href, label })), pages, rowHtml, rowOf, join, median, CSS, LIST_JS };
