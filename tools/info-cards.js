'use strict';

/**
 * info-cards.js — จัดหน้า /info/pe mos dividend-yield roe about method privacy เป็นการ์ดละหัวข้อ
 *
 * เนื้อหาเต็มอยู่ที่ site-pages.js method-page.js และ privacy-page.js เหมือนเดิม ไฟล์นี้เติมไอคอน ข้อสั้น และพับย่อหน้ายาวไว้ใต้ "อ่านคำอธิบายเต็ม"
 * ★ ข้อสั้นห้ามมีเลขที่ไม่มีในหัวข้อนั้น (test/build-test.js ตรวจ) และห้ามใส่เลขที่ขยับตามราคา
 * NOTES[slug][id หรือชื่อหัวข้อ] = { ic, key, kt, fold, t, w, ul }
 *   key  ข้อสั้น ขึ้นต้นด้วย ! = ข้อควรระวัง · kt ชื่อกล่องข้อสั้น
 *   fold 'all' พับทั้งหมดยกเว้นสูตร · 'p' พับเฉพาะย่อหน้า · 'h3' พับตั้งแต่หัวข้อย่อยแรก
 *   cards รายการในหัวข้อนี้เป็นการ์ด [ไอคอน, ชื่อสั้น] ทีละข้อ ข้อความเดิมอยู่ใต้ชื่อครบ
 *   t    สีของกล่องข้อเท็จจริงทีละใบ (y เขียว w เหลือง - ปกติ) · w ย่อหน้าสุดท้ายเป็นกล่องเตือน · ul รายการเป็นข้อควรระวัง
 */
const ART = require('./art.js');

const NOW = { ic: ['site', 'today'] }, SPREAD = { ic: ['tools', 'compare'] }, CALC = { ic: ['site', 'method-data'] }, NEXT = { ic: ['site', 'start-learn'] };
const NOTES = {
  pe: {
    how: { ic: ['know', 'value'], fold: 'p', key: ['P/E 10 เท่า คือจ่ายเท่ากับกำไร 10 ปี ถ้ากำไรคงเดิม', 'กลับเศษเป็นส่วน จะเห็นกำไร 10% ของราคาต่อปี', '!กำไรของบริษัทไม่แน่นอนเหมือนดอกเบี้ย'] },
    'c-pe': CALC, 'ค่ากลางในเว็บตอนนี้': NOW, spread: SPREAD,
    growth: { ic: ['rank', 'revenue-growth'], key: ['หุ้น ข ดูแพงกว่ามากวันนี้ แต่อีก 5 ปีเหลือต่างกันนิดเดียว', '!เป็นแบบนี้ได้เฉพาะเมื่อกำไรโตได้จริง'] },
    'P/E ย้อนหลังกับ P/E คาดการณ์': { ic: ['site', 'method-future'] },
    compare: { ic: ['site', 'step-compare'] },
    trap: { ic: ['know', 'price-risk'], t: 'wwww' },
    use: { ic: ['site', 'step-check'] }, 'อ่านต่อ': NEXT,
  },
  mos: {
    how: { ic: ['site', 'method-mos'], fold: 'p', key: ['มูลค่า 100 บาท ซื้อที่ 75 บาท เท่ากับเผื่อไว้ 25%', 'เหมือนเว้นระยะห่างจากรถคันหน้า ถ้าคาดผิดจะเจ็บน้อยลง', '!มูลค่าเหมาะสมเป็นการประมาณ ไม่ใช่ข้อเท็จจริง'] },
    'c-mos': CALC, read: { ic: ['site', 'step-analyse'], t: 'y-w' }, 'ค่ากลางในเว็บตอนนี้': NOW, spread: SPREAD,
    'MOS กับอัพไซด์ไม่ใช่ตัวเลขเดียวกัน': { ic: ['site', 'step-compare'], key: ['MOS เทียบกับมูลค่า', 'อัพไซด์เทียบกับราคาที่จ่าย'] },
    wrong: { ic: ['know', 'price-risk'], w: 1 },
    'หาราคาที่ให้ส่วนเผื่อที่ต้องการ': { ic: ['tools', 'goal'], fold: 'p', key: ['ราคาที่ยอมจ่าย = มูลค่า × (1 − ส่วนเผื่อ)', 'มูลค่า 100 บาท อยากเผื่อ 30% ให้ซื้อไม่เกิน 70 บาท'] },
    enough: { ic: ['know', 'safety'], t: 'yw' },
    limits: { ic: ['site', 'step-check'], key: ['!สมมติฐานผิด MOS ก็ผิดตาม', '!ค่าบวกสูงไม่ได้แปลว่าราคาจะขึ้น'] }, 'อ่านต่อ': NEXT,
  },
  'dividend-yield': {
    how: { ic: ['tools', 'dividend'], fold: 'p', key: ['ปันผล 2 บาท ราคา 40 บาท เท่ากับ 5%', 'ซื้อที่ 25 บาท ได้ 8% จากปันผลก้อนเดียวกัน', 'ตัวเลขขยับทุกวันตามราคา แม้บริษัทจ่ายเท่าเดิม'] },
    'c-dividend': CALC, 'ค่ากลางในเว็บตอนนี้': NOW, spread: SPREAD,
    high: { ic: ['know', 'price-risk'], w: 1, key: ['!เห็น 8% เพราะราคาตก ไม่ใช่เพราะจ่ายมากขึ้น', '!พอบริษัทลดปันผล จะเหลือจริงแค่ 4%'] },
    afford: { ic: ['tools', 'afford'] },
    grow: { ic: ['fund', 'growdiv'], key: ['เริ่มที่ 4 บาทแต่โตทุกปี แซง 7 บาทที่นิ่งได้ในราว 8 ปี', '!ต้องโตได้จริงทุกปี'] },
    tax: { ic: ['tools', 'tax'] },
    myth: { ic: ['know', 'shareholder'], t: 'ww' }, 'อ่านต่อ': NEXT,
  },
  roe: {
    how: { ic: ['know', 'business'], fold: 'p', key: ['เงินของเจ้าของ 100 ล้านบาท ทำกำไรได้ 15 ล้านบาท เท่ากับ 15%', 'บอกว่าผู้บริหารใช้เงินของเจ้าของได้ผลแค่ไหน'] },
    'c-dupont': CALC, 'ค่ากลางในเว็บตอนนี้': NOW, spread: SPREAD,
    'ROE เท่ากัน แต่คุณภาพต่างกันได้': { ic: ['site', 'step-compare'], key: ['หุ้น ก ได้ 15% จากธุรกิจที่ทำกำไรดี', '!หุ้น ข ได้ 15% เพราะใช้หนี้มากกว่า'] },
    source: { ic: ['site', 'step-analyse'], t: 'yyw' },
    growth: { ic: ['rank', 'revenue-growth'], fold: 'p', key: ['โตได้ราวเท่ากับ ROE × สัดส่วนกำไรที่เก็บไว้', 'ROE 15% เก็บกำไรไว้ 60% โตได้ราวปีละ 9%', '!บอกว่าจะโตเร็วกว่านี้มาก ให้ถามว่าเงินมาจากไหน'] },
    price: { ic: ['know', 'value'], fold: 'p', key: ['P/BV = P/E × ROE', 'P/E 10 เท่า ROE 15% จะได้ P/BV 1.5 เท่า', '!P/BV ต่ำเพราะ ROE ต่ำ อาจไม่ได้ถูกจริง'] },
    trap: { ic: ['know', 'price-risk'], t: 'www' },
    use: { ic: ['site', 'step-check'] }, 'อ่านต่อ': NEXT,
  },
  about: {
    'ทำเว็บนี้ขึ้นมาเพื่ออะไร': { ic: ['tools', 'goal'], kt: 'สั้นๆ', fold: 'all', key: ['ช่วยตอบว่าราคาหุ้นคุ้มกับสิ่งที่ได้หรือไม่', 'ทุกหน้าใช้รูปแบบเดียวกัน จึงเทียบหุ้นไทยกับหุ้นสหรัฐได้', 'อ่านได้ทุกหน้าโดยไม่ต้องสมัครสมาชิก'] },
    'เริ่มจากตรงไหนดี': { ic: ['site', 'start-idea'] },
    'อ่านรายงานหนึ่งหน้าอย่างไร': { ic: ['know', 'statements'] },
    'รายงานหนึ่งฉบับทำขึ้นอย่างไร': { ic: ['site', 'step-gather'] },
    'ใช้ AI ตรงไหน': { ic: ['site', 'step-analyse'], w: 1 },
    'ข้อมูลใหม่แค่ไหน': { ic: ['site', 'today'], w: 1 },
    'สิ่งที่เว็บนี้ทำไม่ได้': { ic: ['know', 'price-risk'], t: 'www' },
    'เราเก็บข้อมูลอะไรของคุณ': { ic: ['know', 'safety'], kt: 'สั้นๆ', key: ['ไม่ต้องสมัครสมาชิก', 'ไม่มีโฆษณา และไม่มีคุกกี้ติดตามพฤติกรรม', 'หุ้นที่เก็บอยู่ในเบราว์เซอร์ของคุณ'], fold: 'p' },
    'พบข้อผิดพลาดหรืออยากติดต่อ': { ic: ['site', 'sync-note'], kt: 'แจ้งตัวเลขผิด ช่วยบอก', key: ['ชื่อหุ้น', 'ตัวเลขที่คิดว่าผิด', 'เอกสารที่ใช้อ้างอิง'] },
  },
  // นโยบาย: จัดเป็นการ์ดเท่านั้น ไม่ย่อและไม่พับข้อความ
  privacy: {
    'สรุปสั้นๆ': { ic: ['know', 'safety'], cards: [[['site', 'my'], 'ไม่ต้องสมัคร'], [['fund', 'pool'], 'ไม่มีโฆษณา ไม่ขายข้อมูล'], [['site', 'sync-local'], 'หุ้นที่เก็บอยู่ในเครื่องคุณ'], [['tools', 'budget'], 'ตัวเลขที่กรอก เก็บเมื่อคุณสั่ง']] },
    'สิ่งที่เก็บในเบราว์เซอร์ของคุณ': { ic: ['site', 'sync-local'] },
    'สิ่งที่เก็บบนเซิร์ฟเวอร์': { ic: ['site', 'sync-cloud'] },
    'รหัส sync และ Passkey': { ic: ['site', 'sync-key'] },
    'แจ้งเตือนราคาปิด': { ic: ['site', 'noti-bell'] },
    'ตัวเลขที่กรอกในเครื่องมือการเงิน': { ic: ['site', 'method-data'], ul: 1 },
    'เลข IP และข้อมูลทางเทคนิค': { ic: ['site', 'sync-devices'] },
    'ผู้ให้บริการที่เกี่ยวข้อง': { ic: ['site', 'method-methods'] },
    'สิทธิของคุณ': { ic: ['site', 'step-check'] },
    'การเปลี่ยนแปลงนโยบาย': { ic: ['site', 'today'] },
    'ติดต่อ': { ic: ['site', 'sync-note'] },
  },
  method: {
    data: { ic: ['site', 'method-data'], fold: 'all', key: ['เทียบราคาและกำไรอย่างน้อย 2 แหล่ง', 'ราคาต่างกันเกิน 5% ต้องหาแหล่งที่สามก่อนทำต่อ', 'ใช้กำไรปกติ แยกกำไรที่เกิดครั้งเดียวออก'] },
    methods: { ic: ['site', 'method-methods'], fold: 'h3', key: ['เลือกวิธีตามธุรกิจ ไม่มีวิธีเดียวที่ใช้ได้กับทุกบริษัท', '!ตัวคูณของราคาวันนี้ไม่นำมาคิดมูลค่า เพราะจะได้ราคาวันนี้กลับมาเสมอ'] },
    combine: { ic: ['site', 'method-combine'], fold: 'all', key: ['แสดงผลอย่างน้อย 2 วิธี เพื่อให้ตรวจกันเอง', '!ผลห่างกันเกิน 2 เท่า ต้องหาสาเหตุก่อน', '!MOS เกิน ±40% ต้องมีหลักฐานจากตลาดยืนยัน'] },
    mos: { ic: ['site', 'method-mos'], w: 1, key: ['ค่าบวก แปลว่าราคาต่ำกว่ามูลค่า', 'ค่าลบ แปลว่าราคาสูงกว่ามูลค่า'] },
    example: { ic: ['site', 'start-stock'] }, calc: CALC,
    future: { ic: ['site', 'method-future'], w: 1, key: ['คิด 3 กรณี คือ แย่ ปกติ และดี', 'ดูกรณีแย่ก่อนเสมอ แล้วถามว่ารับได้ไหม'] },
    updates: { ic: ['site', 'today'], w: 1 },
    limits: { ic: ['know', 'price-risk'], ul: 1 }, 'อ่านต่อ': NEXT,
  },
};
// กล่องบนสุด: คำตอบเป็นภาพสมการ (ตัวเลขสมมติชุดเดียวกับหัวข้อ "วิธีคิด")
const ANSWER = {
  pe: { eq: [['50 บาท', 'ราคาหุ้น'], '÷', ['5 บาท', 'กำไรต่อหุ้น'], '=', ['10 เท่า', 'P/E']], key: ['P/E ต่ำ คือจ่ายน้อยเมื่อเทียบกับกำไรวันนี้', 'P/E สูงไม่ได้แปลว่าแพงเสมอ ถ้ากำไรโตเร็ว', '!ควรเทียบกับอดีตของบริษัทเองและธุรกิจเดียวกัน'] },
  mos: { eq: [['100 บาท', 'มูลค่าเหมาะสม'], 'เทียบ', ['75 บาท', 'ราคาที่ซื้อ'], '=', ['25%', 'MOS']], key: ['ค่าบวก คือราคาต่ำกว่ามูลค่าที่ประเมิน', 'ค่าลบ คือราคาสูงกว่ามูลค่าที่ประเมิน', '!ยิ่งคาดเดายาก ยิ่งควรเผื่อมาก'] },
  'dividend-yield': { eq: [['2 บาท', 'ปันผลต่อหุ้นต่อปี'], '÷', ['40 บาท', 'ราคาหุ้น'], '=', ['5%', 'อัตราปันผล']], key: ['บอกว่าได้เงินปันผลกี่เปอร์เซ็นต์ของราคาที่จ่าย', 'ดูด้วยว่าบริษัทจ่ายต่อไหวไหม', '!สูงผิดปกติ อาจเพราะราคาหุ้นตก'] },
  roe: { eq: [['15 ล้านบาท', 'กำไรสุทธิ'], '÷', ['100 ล้านบาท', 'เงินของเจ้าของ'], '=', ['15%', 'ROE']], key: ['ยิ่งสูง ยิ่งใช้เงินของเจ้าของได้ผลมาก', 'ดูหลายปีว่าสม่ำเสมอไหม', '!หนี้มากก็ทำให้ ROE สูงได้'] },
};

const LINK_ICON = { pe: ['know', 'value'], mos: ['site', 'method-mos'], 'dividend-yield': ['tools', 'dividend'], roe: ['know', 'business'], knowledge: ['site', 'start-learn'] };
// การ์ดลิงก์ท้ายหน้า: [{ href, label, sub, ic }]
const linkCards = (xs) => `<ul class="inx">${xs.map((x) => `<li><a href="${x.href}">${ART.icon(...x.ic, 48)}<span><b>${x.label}</b>${x.sub}</span></a></li>`).join('')}</ul>`;

const keyBox = (n) => (n.key ? `\n<div class="kkey"><b>${n.kt || 'จำแค่นี้'}</b><ul>${n.key.map((k) => (k[0] === '!' ? `<li class="w">${k.slice(1)}</li>` : `<li>${k}</li>`)).join('')}</ul></div>` : '');
const VOID = /^(?:br|img|input|hr|wbr)$/;
// แยก HTML เป็นชิ้นระดับบนสุด (ย่อหน้า ตาราง รายการ) โดยไม่แตะข้างใน
function blocks(html) {
  const out = []; let depth = 0, from = 0;
  for (const m of html.matchAll(/<script[\s\S]*?<\/script>|<(\/?)([a-z][a-z0-9]*)[^>]*>/g)) {
    if (m[2] && VOID.test(m[2])) continue;
    if (!m[2]) { if (!depth) { out.push(html.slice(from, m.index + m[0].length)); from = m.index + m[0].length; } continue; }
    depth += m[1] ? -1 : 1;
    if (!depth) { out.push(html.slice(from, m.index + m[0].length)); from = m.index + m[0].length; }
    if (depth < 0) throw new Error('info-cards: แท็กปิดเกิน');
  }
  if (depth) throw new Error('info-cards: แท็กเปิดค้าง');
  out.push(html.slice(from));
  return out.map((b) => b.trim()).filter(Boolean);
}
const plainP = (b) => /^<p>/.test(b);
const folded = (xs) => (xs.length ? `<details class="kh ifull"><summary>อ่านคำอธิบายเต็ม</summary>\n${xs.join('\n')}\n</details>` : '');
// "หุ้นไทย <b>10.5 เท่า</b> (200 จาก 317 ตัว)" → ตัวเลขใหญ่สองช่อง
function nowTiles(b) {
  const xs = [...b.matchAll(/(หุ้นไทย|หุ้นสหรัฐ) <b>([^<]+)<\/b> \(([^)]+)\)/g)];
  return xs.length ? `<p class="inl">${b.slice(3, b.indexOf(':'))}</p>\n<div class="inow">${xs.map((m) => `<div><span>${m[1]}</span><b>${m[2]}</b><small>${m[3]}</small></div>`).join('')}</div>` : b;
}
const parts = (html) => { const xs = html.split(/(?=<h2[ >])/); return /^<h2/.test(xs[0]) ? ['', ...xs] : xs; };
const headOf = (s) => { const m = s.match(/^<h2(?: id="([^"]+)")?[^>]*>([\s\S]*?)<\/h2>/); return { all: m[0], key: m[1] || m[2].replace(/<[^>]+>/g, '') }; };

function card(slug, s) {
  const h = headOf(s), n = NOTES[slug][h.key];
  if (!n) throw new Error(`info-cards: หน้า ${slug} หัวข้อ "${h.key}" ยังไม่มีไอคอนและข้อสั้น`);
  let bs = blocks(s.slice(h.all.length)), tail = [];
  if (n === NOW) { const i = bs.findIndex(plainP); tail = bs.slice(i + 1); bs = [...bs.slice(0, i), nowTiles(bs[i])]; }
  if (n.fold === 'all') { tail = bs.filter((b) => !/class="kf"/.test(b)); bs = bs.filter((b) => /class="kf"/.test(b)); }
  if (n.fold === 'p') { tail = bs.filter(plainP); bs = bs.filter((b) => !plainP(b)); }
  if (n.fold === 'h3') { const i = bs.findIndex((b) => /^<h3/.test(b)); if (i >= 0) { tail = bs.slice(i); bs = bs.slice(0, i); } }
  if (n.t) bs = bs.map((b) => { let i = 0; return /^<dl class="gf">/.test(b) ? b.replace(/<div>/g, () => { const c = n.t[i++]; return c && c !== '-' ? `<div class="${c}">` : '<div>'; }) : b; });
  if (n.cards) bs = bs.map((b) => { let i = 0; return /^<ul>/.test(b) ? b.replace('<ul>', '<ul class="ians4">').replace(/<li>([\s\S]*?)<\/li>/g, (_, t) => { const c = n.cards[i++]; if (!c) throw new Error(`info-cards: หน้า ${slug} การ์ดสรุปไม่ครบทุกข้อ`); return `<li>${ART.icon(...c[0], 56)}<div><b>${c[1]}</b>${t}</div></li>`; }) : b; });
  if (n.ul) bs = bs.map((b) => b.replace(/^<ul>/, '<ul class="iwl">'));
  if (n.w) { const i = bs.map(plainP).lastIndexOf(true); if (i >= 0) bs[i] = bs[i].replace('<p>', '<p class="gw">'); }
  const kf = bs.filter((b) => /^<p class="kf">/.test(b) && n.fold), rest = bs.filter((b) => !kf.includes(b));
  return `<section class="ks"><div class="ksh">${ART.icon(...n.ic, 64)}${h.all}</div>${kf.length ? '\n' + kf.join('\n') : ''}${keyBox(n)}\n${rest.join('\n')}${tail.length ? '\n' + folded(tail) : ''}\n</section>`;
}
function answer(slug) {
  const a = ANSWER[slug];
  return a ? `<section class="ks ians"><p class="inl">คำตอบสั้นๆ <small>ตัวเลขสมมติ</small></p>\n<div class="ieq">${a.eq.map((x) => (Array.isArray(x) ? `<div><b>${x[0]}</b><span>${x[1]}</span></div>` : `<i>${x}</i>`)).join('')}</div>${keyBox(a)}</section>\n` : '';
}
function render(slug, html) {
  if (!NOTES[slug]) return html;
  const [head, ...secs] = parts(html);
  // ย่อหน้าเปิดเรื่องของหน้าวิธีประเมิน: ขึ้นก่อนแถบขั้นตอน
  const bs = blocks(head), intro = bs.filter(plainP).map((b) => b.replace('<p>', '<p class="ks ilead">')), nav = bs.filter((b) => !plainP(b));
  return answer(slug) + [...intro, ...nav, ''].join('\n') + secs.map((s) => card(slug, s)).join('\n');
}
// ใช้ในชุดทดสอบ: หัวข้อที่เขียนโน้ตไว้แต่ไม่มีในหน้า และเลขในข้อสั้นที่หาไม่เจอในเนื้อหา
function audit(slug, html) {
  const tx = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' '), nums = (s) => s.match(/\d[\d,.]*\d%?|\d%?/g) || [], bad = [];
  const secs = new Map(parts(html).slice(1).map((s) => [headOf(s).key, nums(tx(s))]));
  for (const [k, n] of Object.entries(NOTES[slug])) {
    if (!secs.has(k)) { bad.push(`ไม่มีหัวข้อ ${k}`); continue; }
    for (const v of nums((n.key || []).join(' '))) if (!secs.get(k).includes(v)) bad.push(`${k}: ${v}`);
  }
  const a = ANSWER[slug], all = nums(tx(html));
  if (a) for (const v of nums([...a.eq.flat(), ...a.key].join(' '))) if (!all.includes(v)) bad.push(`คำตอบ: ${v}`);
  return bad;
}

const CSS = `
  .kdoc .kkey li.w{color:#7d4400}.kkey li.w::before{content:"!";background:#a35a00}
  .kdoc .abt table,.kdoc .sprd{width:100%}.kdoc .abt tbody tr:last-child td{border-bottom:0}
  .ifull{margin-top:14px}.ifull>summary{font-size:15.5px;font-weight:600;color:#1557b0}.ifull>p:last-child{margin-bottom:4px}
  .ians{margin:0 0 16px}.kdoc .inl{max-width:none;margin:0 0 10px;font-size:17px;font-weight:700;color:var(--ink)}.inl small{margin-left:6px;font-weight:500}
  .ieq{display:flex;align-items:stretch;gap:12px;margin-bottom:16px;text-align:center}
  .ieq>div{flex:1;min-width:0;padding:16px 10px;border-radius:16px;background:#f1f5fc}.ieq>div:last-child{background:#1557b0}
  .ieq b{display:block;font-size:26px;line-height:1.3;font-variant-numeric:tabular-nums}.ieq span{font-size:14.5px;line-height:1.5}.kdoc .ieq>div:last-child>*{color:#fff}
  .ieq i{flex:none;align-self:center;font-style:normal;font-size:20px;font-weight:700;color:var(--muted)}
  .inow{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:6px}.inow>div{padding:16px 20px;border-radius:16px;background:#f1f5fc}.inow>div+div{background:#fff5e3}
  .inow span,.inow small{display:block;font-size:14.5px;line-height:1.5}.inow b{display:block;font-size:30px;line-height:1.35;font-variant-numeric:tabular-nums}
  .kdoc .ks ol:not(.msteps){list-style:none;max-width:none;padding:0;margin:0 0 14px;display:grid;gap:10px;counter-reset:n}
  .kdoc .ks ol:not(.msteps)>li{position:relative;margin:0;padding:12px 16px 12px 56px;border-radius:14px;background:#f1f5fc;line-height:1.65;counter-increment:n}
  .kdoc .ks ol:not(.msteps)>li::before{content:counter(n);position:absolute;left:14px;top:12px;width:28px;height:28px;border-radius:50%;background:#1557b0;color:#fff;font-size:15px;font-weight:700;line-height:28px;text-align:center}
  .kdoc .iwl{list-style:none;max-width:none;padding:0;display:grid;gap:10px}.kdoc .iwl li{position:relative;margin:0;padding:12px 16px 12px 50px;border-radius:14px;background:#fff5e3;line-height:1.65}
  .iwl li::before{content:"!";position:absolute;left:17px;top:15px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#a35a00;color:#fff;font-size:13px;font-weight:700;line-height:1}
  .kdoc .inx{list-style:none;max-width:none;margin:0 0 14px;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:10px}.kdoc .inx li{margin:0}
  .inx a{display:flex;align-items:center;gap:14px;height:100%;box-sizing:border-box;padding:12px 16px;border-radius:14px;background:#f1f5fc;color:var(--ink-2);font-size:14px;line-height:1.5}.inx img{flex:none;mix-blend-mode:multiply}.inx b{display:block;font-size:15.5px}
  .kdoc .inx a:hover{text-decoration:none;background:#e3edfc}.inx a:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .kdoc .ksh h2{margin:0}.gf:has(>div:nth-child(4):last-child){grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
  .kdoc .ians4{list-style:none;max-width:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:12px}.kdoc .ians4 li{display:flex;gap:14px;margin:0;padding:16px 18px;border-radius:16px;background:#f1f5fc;font-size:15px;line-height:1.65}.ians4 img{flex:none;mix-blend-mode:multiply}.ians4 b{display:block;font-size:17px;line-height:1.45}
  @media(max-width:640px){.kdoc .ians4{grid-template-columns:1fr}}
  .kdoc .ilead{max-width:none;margin:0 0 16px;font-size:17px;line-height:1.75}
  .kdoc .ks .msteps li>div,.kdoc .ks .msteps a{background:#f1f5fc;box-shadow:none}
  .kdoc .abn{margin-top:22px}.kdoc .abn>div{background:var(--card);box-shadow:var(--shadow)}
  @media(max-width:560px){.ieq{gap:6px}.ieq>div{padding:12px 4px}.ieq b{font-size:17px}.ieq span{display:block;font-size:13px}.ieq i{font-size:15px}.inow>div{padding:12px 14px}.inow b{font-size:22px}}
`;

module.exports = { render, audit, linkCards, LINK_ICON, NOTES, CSS };
