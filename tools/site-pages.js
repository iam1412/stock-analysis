'use strict';

/**
 * site-pages.js — ข้อความและโครงของหน้าที่ไม่ใช่รายงาน + ข้อมูลที่ Google อ่าน (title/description/JSON-LD)
 *
 * pure function ทั้งไฟล์ (ไม่อ่าน/เขียนไฟล์) — build.js เป็นคนส่งข้อมูลเข้าและเขียนลง dist/
 * หน้าทั้งหมดอยู่ในโฟลเดอร์ย่อย (all/ group/ rank/ info/ tag/) ห้ามวางราก dist เพราะ check-site มองรากเป็น "รายงาน"
 */

const ART = require('./art.js');
const BRAND = 'กาวหุ้น';
const TAG_INDEX_MIN = 4;   // แท็กที่มีรายงานน้อยกว่านี้ = หน้าบาง ⇒ noindex + ไม่เข้า sitemap (ครบเมื่อไรกลับเข้าเอง)
const RANK_SIZE = 30;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const symHref = (s) => '/' + encodeURIComponent(s);
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const r2 = (v) => String(Math.round(v * 100) / 100);
const pct = (v) => r2(v).replace('-', '−') + '%';
const CUR = { THB: '฿', USD: '$' };
const money = (v, cur) => (CUR[cur] || (cur ? cur + ' ' : '')) + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ── ชื่อบริษัทแบบสั้น ──────────────────────────────────────────────
// "ปตท. — PTT Public Company Limited (PTT)" → "ปตท." · "OR — PTT Oil and Retail (OR)" → "PTT Oil and Retail"
function shortName(name, symbol) {
  let n = String(name).replace(` (${symbol})`, '').replace(/^วิเคราะห์หุ้น\s+/, '').trim();
  const parts = n.split(/\s+—\s+/);
  if (parts.length > 1) n = parts[0].toUpperCase() === symbol.toUpperCase() ? parts[1] : parts[0];
  return n.trim() || symbol;
}
// "หุ้น PTT ปตท." — ชื่อที่ขึ้นต้นด้วยชื่อย่ออยู่แล้ว ("MFEC PCL", "Meta Platforms") ไม่ใส่ซ้ำ แต่เขียนชื่อย่อเป็นตัวใหญ่เสมอ
function stockLabel(r) {
  const n = shortName(r.name, r.symbol), up = n.toUpperCase();
  return up === r.symbol || up.startsWith(r.symbol + ' ') ? r.symbol + n.slice(r.symbol.length) : `${r.symbol} ${n}`;
}

// ความกว้างที่ตาเห็น: สระบน/ล่างและวรรณยุกต์ไทยไม่กินที่ — ใช้ .length จะตัดข้อความไทยสั้นเกินจริง
const width = (t) => String(t).replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
const TITLE_MAX = 60, DESC_MAX = 155;
const LEGAL_PRE = /^(\S+ )(?:บมจ\.\s*|บริษัท\s+)/;
const LEGAL_SUF = /(?:\s+จำกัด(?:\s*\(มหาชน\))?|,?\s+(?:Public Company Limited|PCL|Co\.,? Ltd\.?|Incorporated|Inc\.?|Corporation|Corp\.?|Limited|Ltd\.?|plc|p\.l\.c\.|N\.V\.|S\.A\.|SE|AG))$/i;
// ชื่อในตาราง: ไม่มีคำนิติบุคคล (Public Company Limited, Inc., จำกัด) ให้อ่านง่ายและไม่ยาวเกินช่อง
const plainName = (r) => shortName(r.name, r.symbol).replace(/^(?:บมจ\.\s*|บริษัท\s+)/, '').replace(LEGAL_SUF, '').replace(LEGAL_SUF, '').trim() || r.symbol;
const EXTRA_SUF = /,?\s+(?:Holdings?|Group|Company)$/i;

// ── title / description ของรายงาน ─────────────────────────────────
// หุ้นที่มีดีลค้าง หน้ารายงานไม่แสดง MOS/จุดซื้อ ⇒ title ห้ามสัญญาไว้
// คำนิติบุคคล (Inc. จำกัด) ไม่มีใครค้น ⇒ ตัดเสมอ · มีที่เหลือ → ขึ้นต้น "วิเคราะห์หุ้น" · ยาวไป → ตัดวงเล็บ คำต่อท้ายชื่อ "จุดเข้าซื้อ" แล้วจึงตัดคำท้ายชื่อ
const again = (s, re) => { for (let p; p !== s;) { p = s; s = s.replace(re, '').trim(); } return s; };
function reportTitle(r) {
  const tails = r.deal ? ['ดีลซื้อกิจการและข้อมูลล่าสุด', 'ดีลซื้อกิจการ'] : ['มูลค่าเหมาะสม จุดเข้าซื้อ', 'มูลค่าเหมาะสม'];
  const make = (l, i, pre = 'หุ้น ') => `${pre}${l}: ${tails[i]} | ${BRAND}`, fits = (x) => width(x) <= TITLE_MAX;
  // เหลือแต่ชื่อย่อเพราะตัดจนหมด = ชื่อนั้นคือชื่อย่อเอง (EBAY) ใช้ได้
  const full = again(stockLabel(r).replace(LEGAL_PRE, '$1'), LEGAL_SUF), noParen = again(full.replace(/\s*\([^()]*\)\s*$/, ''), LEGAL_SUF), core = again(noParen, EXTRA_SUF);
  const long = [full, noParen].map((l) => make(l, 0, 'วิเคราะห์หุ้น ')).find(fits);
  if (long) return long;
  for (const [l, i] of [[full, 0], [noParen, 0], [noParen, 1], [core, 1]]) if (fits(make(l, i))) return make(l, i);
  const w = core.split(' ');
  while (w.length > 2 && !fits(make(w.join(' '), 1))) w.pop();
  return make(w.join(' ').replace(/(?:[\s,&·-]+|\s(?:of|and|the))+$/i, ''), 1);
}

// ตัดคำโปรยที่ตัวคั่น • หรือช่องว่าง ไม่ตัดกลางคำ
function clip(s, max) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1), bullet = cut.lastIndexOf(' • ');
  if (bullet > max * 0.4) return cut.slice(0, bullet);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.4 ? cut.slice(0, sp) : s.slice(0, max)).replace(/[\s,•·—-]+$/, '') + '…';
}
// q = { price, fairValue, currency } จาก stock-meta · deal = มีดีลซื้อกิจการค้างอยู่ (รายงานไม่แสดง MOS)
// ตัวเลขมาก่อนคำโปรยธุรกิจ — Google ตัดท้ายที่ราว 155 ตัวอักษร ของเดิมมูลค่าไปอยู่ตรงที่ถูกตัด
function reportDesc(r) {
  const q = r.quote || {}, mos = r.metrics ? num(r.metrics.mos) : null;
  const say = r.deal ? 'หุ้นมีดีลซื้อกิจการค้างอยู่ อ่านเงื่อนไขดีล ความเสี่ยง และข้อมูลงบล่าสุด'
    : num(q.price) == null || num(q.fairValue) == null || mos == null ? 'มูลค่าเหมาะสม จุดเข้าซื้อ ความเสี่ยง และผลตอบแทนคาดการณ์ 3 ปี'
    : `มูลค่าเหมาะสม ${money(q.fairValue, q.currency)} เทียบราคา ${money(q.price, q.currency)} (MOS ${pct(mos)}) พร้อมจุดเข้าซื้อและความเสี่ยง`;
  const head = `หุ้น ${stockLabel(r)} ${say}`, room = DESC_MAX - width(head) - 3;
  const blurb = room >= 25 ? clip(r.desc, room) : '';
  return head + (blurb ? ' · ' + blurb : '');
}

// ── JSON-LD ───────────────────────────────────────────────────────
// < → \u003c กันข้อความปิด </script> ก่อนเวลา
const ldScript = (graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
const orgLd = (origin) => ({ '@type': 'Organization', '@id': origin + '/#org', name: BRAND, url: origin + '/', logo: origin + '/static/icon-512.png' });
// รายการหุ้นในหน้า ตามลำดับที่คนเห็น
const listLd = (origin, rs) => ({ '@type': 'ItemList', numberOfItems: rs.length, itemListElement: rs.map((r, i) => ({ '@type': 'ListItem', position: i + 1, url: origin + symHref(r.symbol), name: stockLabel(r) })) });
const { sizeOf } = require('./share-cards.js');
// การ์ดแชร์ของหน้ารวมทุกแบบ (หน้ารายงานมีชุดของตัวเองใน build.js)
const shareTags = ({ url, title, desc, image }) => [
  '<meta property="og:type" content="website">', `<meta property="og:site_name" content="${BRAND}">`, '<meta property="og:locale" content="th_TH">',
  `<meta property="og:url" content="${escAttr(url)}">`, `<meta property="og:title" content="${escAttr(title)}">`, `<meta property="og:description" content="${escAttr(desc)}">`,
  `<meta property="og:image" content="${escAttr(image)}">`, ...sizeOf(image).map((n, i) => `<meta property="og:image:${i ? 'height' : 'width'}" content="${n}">`),
  '<meta name="twitter:card" content="summary_large_image">',
].join('\n');
// trail: [{ label, href }] ตัวสุดท้าย = หน้านี้ (href ของตัวเองด้วย)
const crumbLd = (origin, trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: origin + c.href })),
});
function reportLd(origin, r, trail, image) {
  const url = origin + symHref(r.symbol);
  return ldScript([
    orgLd(origin), crumbLd(origin, trail),
    {
      '@type': 'Article', '@id': url + '#article', headline: reportTitle(r).replace(` | ${BRAND}`, ''), description: reportDesc(r), inLanguage: 'th',
      mainEntityOfPage: url, image, ...(r.published ? { datePublished: r.published } : {}), dateModified: r.updated, author: { '@id': origin + '/#org' }, publisher: { '@id': origin + '/#org' },
      about: { '@type': 'Corporation', name: shortName(r.name, r.symbol), tickerSymbol: r.symbol },
    },
  ]);
}

// ── เส้นทาง (breadcrumb) ──────────────────────────────────────────
const crumbInner = (trail) => trail.map((c, i) => (i === trail.length - 1 ? `<span aria-current="page">${esc(c.label)}</span>` : `<a href="${escAttr(c.href)}">${esc(c.label)}</a>`)).join(' › ');

// ── สรุปกลุ่มบนหน้าแท็ก ───────────────────────────────────────────
function tagSummary(rs) {
  const m = rs.map((r) => ({ r, ...(r.metrics || {}) }));
  const mk = (k) => m.filter((x) => x.market === k).length;
  const pes = rs.map((r) => peerVal(r, 'pe')).filter((v) => v != null);
  const ys = m.map((x) => num(x.dividendYield)).filter((v) => v != null && v > 0);
  const withMos = m.filter((x) => num(x.mos) != null), under = withMos.filter((x) => x.mos > 0).sort((a, b) => b.mos - a.mos);
  return {
    n: rs.length, th: mk('TH'), us: mk('US'),
    pe: pes.length >= 3 ? median(pes) : null, peN: pes.length,
    yield: ys.length >= 3 ? median(ys) : null, yieldN: ys.length,
    mosN: withMos.length, under: under.length, top: under.slice(0, 3).map((x) => ({ symbol: x.r.symbol, mos: x.mos })),
  };
}
function tagTitle(label, n) {
  const t = [`หุ้นกลุ่ม ${label} ${n} ตัว เทียบมูลค่าเหมาะสมและปันผล`, `หุ้นกลุ่ม ${label} ${n} ตัว เทียบมูลค่า`, `หุ้นกลุ่ม ${label} ${n} ตัว`].map((x) => `${x} | ${BRAND}`);
  return t.find((x) => width(x) <= TITLE_MAX) || t[2];
}
function tagDesc(desc, rs) {
  const s = tagSummary(rs), bits = [`รวมรายงานวิเคราะห์ ${s.n} ตัว`];
  if (s.pe != null) bits.push(`P/E ค่ากลาง ${r2(s.pe)} เท่า`);
  if (s.yield != null) bits.push(`ปันผลค่ากลาง ${pct(s.yield)}`);
  if (s.mosN) bits.push(`ราคาต่ำกว่ามูลค่า ${s.under} จาก ${s.mosN} ตัว`);
  let out = width(desc) + 3 + width(bits[0]) > DESC_MAX ? clip(desc, DESC_MAX - width(bits[0]) - 4) : desc;
  bits.forEach((b, i) => { const n = out + (i ? ' ' : ' — ') + b; if (!i || width(n) <= DESC_MAX) out = n; });
  return out;
}
// ช่วง MOS 4 ระดับ: [ชื่อ, class สี, เข้าเงื่อนไข] · เส้นแบ่ง 20% ตรงกับจุดเข้าซื้อ "น่าสนใจ" ในรายงาน
const MOS_BANDS = [['ต่ำกว่ามูลค่า 20% ขึ้นไป', 'g2', (v) => v >= 20], ['ต่ำกว่าไม่ถึง 20%', 'g1', (v) => v > 0 && v < 20], ['สูงกว่าไม่ถึง 20%', 'o1', (v) => v <= 0 && v > -20], ['สูงกว่า 20% ขึ้นไป', 'o2', (v) => v <= -20]];
function tagSummaryHtml(rs, head = 'ภาพรวมกลุ่ม') {
  const s = tagSummary(rs), tile = (l, v, sub, href) => `<div><dt>${href ? `<a href="${href}">${l}</a>` : l}</dt><dd>${v}<small>${sub}</small></dd></div>`;
  const tiles = [tile('รายงาน', `${s.n} ตัว`, s.th && s.us ? `ไทย ${s.th} · สหรัฐ ${s.us}` : s.th ? 'หุ้นไทยทั้งหมด' : s.us ? 'หุ้นสหรัฐทั้งหมด' : '')];
  if (s.pe != null) tiles.push(tile('P/E ค่ากลาง', `${r2(s.pe)} เท่า`, `จาก ${s.peN} ตัวที่มีกำไร`, '/info/pe'));
  if (s.yield != null) tiles.push(tile('ปันผลค่ากลาง', pct(s.yield), `จาก ${s.yieldN} ตัวที่จ่ายปันผล`, '/info/dividend-yield'));
  if (s.mosN) tiles.push(tile('ราคาต่ำกว่ามูลค่า', `${s.under} ตัว`, `จาก ${s.mosN} ตัวที่ประเมินมูลค่า`, '/info/mos'));
  const mos = rs.map((r) => num((r.metrics || {}).mos)).filter((v) => v != null), bands = MOS_BANDS.map(([l, c, ok]) => ({ l, c, n: mos.filter(ok).length })).filter((b) => b.n);
  const bar = mos.length >= 3 && bands.length > 1 ? `<p class="tsh">ราคาเทียบมูลค่าเหมาะสม</p><div class="tsb" aria-hidden="true">${bands.map((b) => `<i class="${b.c}" style="flex:${b.n}"></i>`).join('')}</div><ul class="tsl">${bands.map((b) => `<li><i class="${b.c}"></i>${b.l} <b>${b.n} ตัว</b></li>`).join('')}</ul>` : '';
  const top = s.top.length ? `<p>ส่วนเผื่อ (MOS) สูงสุด: ${s.top.map((t) => `<a href="${symHref(t.symbol)}">${esc(t.symbol)}</a> ${pct(t.mos)}`).join(', ')}</p>` : '';
  return `<section class="tsum" aria-label="${head}"><h2>${head}</h2><dl>${tiles.join('')}</dl>${bar}${top}</section>`;
}

// การ์ดธีมในหน้าหมวด: จำนวนหุ้น คำอธิบาย และแถบราคาเทียบมูลค่า · xs = [{ href, label, desc, items }]
function themeCards(xs) {
  return `<ul class="tcards">${xs.map((t) => {
    const mos = t.items.filter((r) => !r.deal).map((r) => num((r.metrics || {}).mos)).filter((v) => v != null), bands = MOS_BANDS.map(([, c, ok]) => [c, mos.filter(ok).length]).filter((b) => b[1]), under = mos.filter((v) => v > 0).length;
    return `<li><a href="${t.href}"><span class="tch"><b>${esc(t.label)}</b><i>${t.items.length} ตัว</i></span><span class="tcd">${esc(t.desc)}</span>${mos.length >= 3 ? `<span class="tcm"><span class="tsb" aria-hidden="true">${bands.map(([c, n]) => `<i class="${c}" style="flex:${n}"></i>`).join('')}</span>ต่ำกว่ามูลค่า ${under} จาก ${mos.length} ตัว</span>` : ''}</a></li>`;
  }).join('')}</ul>`;
}

// ── ท้ายรายงาน: เทียบกับหุ้นธีมเดียวกัน (การ์ดสรุปบนสุดอยู่ใน report-qa.js) ─────────────────────
// ตัวเลขทุกตัวมาจากข้อมูลชุดเดียวกับรายงานและการ์ด (metrics/quote) ไม่มีเลขที่พิมพ์เอง ⇒ ราคาอัปเดตเมื่อไรก็ขยับตาม
const peerVal = (x, k) => { const v = num((x.metrics || {})[k]); return v == null && k === 'roe' ? num(x.roeFin) : k === 'pe' && (v <= 0 || x.peOff) ? null : v; };
const THIN = 'ทุนต่ำมาก', ODD = 'กำไรสูงผิดปกติ';
/** ข้อสังเกตจากงบ (แถวของ financials.json) ที่ใช้กับตารางเทียบ อันดับ และธีม — in-memory ไม่ลง metrics เพราะการ์ดต้องตรง stock-meta
 *  roeFin = ROE 12 เดือนจากงบ · roeThin = ทุนต่ำกว่า 5% ของรายได้ จน ROE สูงเกินจริง (HPQ 2,680%) — ตัดสินจากขนาดทุน ใช้กับ ROE ทุกแหล่ง *  profitOdd = กำไร 12 เดือนเกิน 2 เท่าของค่าเฉลี่ยงบปี (สูงสุด 5 ปี) หรือค่าเฉลี่ยติดลบ — P/E ต่ำ ROE สูง และ MOS อาจมาจากกำไรครั้งเดียวหรือช่วงขาขึ้นของรอบธุรกิจ
 *  peOff = P/E ของรายงานขัดกับงบล่าสุด (รายงานเก่า) → ไม่ใช้เทียบ จัดอันดับ หรือคิดค่ากลาง · val = MP.valuationOf */
// กำไรปรับปรุง/กำไรปีบัญชีต่างจากงบ 12 เดือนโดยตั้งใจ ⇒ เทียบขนาดเฉพาะฐานเดียวกัน แต่ขาดทุนตามงบ = ไม่ใช้ทุกฐาน
// กำไรสุทธิในรายงานตรงกับงบแล้ว = ต่างแค่จำนวนหุ้นหลายชั้น (HGTY RRR) ไม่ใช่รายงานเก่า
function peOffOf(t, fin, val) {
  const eps = val && num(val.eps), ni = num(t.ni), far = (a, b) => Math.abs(a - b) / ((a + b) / 2) > 0.5;
  if (!(eps > 0) || ni == null) return false;
  if (ni < 0) return true;
  if (/^(?:adj-ttm|fy)$/.test(val.epsBasis || '')) return false;
  if (val.ni > 0 && fin.cur === (val.reportCurrency || val.currency) && !far(ni, val.ni)) return false;
  const fx = fin.cur === val.currency ? 1 : num(val.fx);
  return val.shares > 0 && fx > 0 ? far(eps, (ni * fx) / val.shares) : false;
}
function finMarks(fin, val) {
  const t = fin && (fin.ttm || (fin.fy || [])[0]);
  if (!t) return { roeFin: null, roeThin: false, profitOdd: false, peOff: false };
  const past = (fin.fy || []).slice(0, 5).map((y) => num(y.ni)).filter((v) => v != null), avg = past.reduce((a, b) => a + b, 0) / past.length;
  const roe = num(t.roe), equity = roe && num(t.ni) != null ? t.ni / (roe / 100) : null;
  return { roeFin: roe, roeThin: equity != null && Math.abs(roe) >= 50 && (t.rev > 0 ? equity / t.rev < 0.05 : Math.abs(roe) > 100), profitOdd: past.length >= 3 && t.ni > 0 && (avg <= 0 || t.ni / avg > 2), peOff: peOffOf(t, fin, val) };
}
const PEER_COLS = [['pe', 'P/E', r2], ['dividendYield', 'ปันผล', pct], ['roe', 'ROE', (v) => pct(Math.round(v * 10) / 10)], ['mos', 'MOS', pct]];
function peerTable(r, peers) {
  // ช่องที่ว่างเกินครึ่งตารางไม่ช่วยเทียบ — ซ่อนทั้งคอลัมน์
  const all = [r, ...peers], cols = PEER_COLS.filter(([k]) => all.filter((x) => peerVal(x, k) != null).length * 2 >= all.length);
  const row = (x, self) => `<tr${self ? ' class="me"' : ''}><td>${self ? `<b>${esc(x.symbol)}</b> ${esc(shortName(x.name, x.symbol))}` : `<a href="${symHref(x.symbol)}"><b>${esc(x.symbol)}</b> ${esc(shortName(x.name, x.symbol))}</a>`}</td>` +
    cols.map(([k, , f]) => { const v = peerVal(x, k); return `<td>${v == null ? '—' : f(v)}${k === 'roe' && v != null && x.roeThin ? `<small>${THIN}</small>` : ''}</td>`; }).join('') + '</tr>';
  return `<div class="ptw"><table class="ptab"><thead><tr><th>หุ้น</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${row(r, true)}${peers.map((p) => row(p)).join('')}</tbody></table></div>${cols.some(([k]) => k === 'pe') ? '<p class="how">P/E แต่ละบริษัทอาจใช้กำไรคนละแบบ เช่น กำไรตามงบ กำไรปรับปรุง หรือกำไรปีบัญชีล่าสุด ดูแบบที่ใช้ได้ในรายงานของแต่ละหุ้น</p>' : ''}`;
}
// theme = { label, href, members:[r] } ธีมหลักของหุ้น · ต้องมีหุ้นอื่นที่มีกำไรอย่างน้อย 5 ตัว ค่ากลางจึงมีความหมาย (ไม่นับตัวเอง)
function peerLine(r, theme) {
  const pe = peerVal(r, 'pe'), pes = theme ? theme.members.filter((x) => x.symbol !== r.symbol).map((x) => peerVal(x, 'pe')).filter((v) => v != null) : [];
  if (pes.length < 5) return '';
  const mid = median(pes), of = `ค่ากลางของหุ้นอื่นในธีม<a href="${escAttr(theme.href)}">${esc(theme.label)}</a> ที่ ${r2(mid)} เท่า (${pes.length} ตัวที่มีกำไร)`;
  if (pe == null) return `${esc(r.symbol)} ไม่มีค่า P/E ที่ใช้เทียบได้ ส่วน${of}`;
  const d = pe / mid - 1;
  return `P/E ของ ${esc(r.symbol)} อยู่ที่ ${r2(pe)} เท่า ${Math.abs(d) < 0.05 ? 'ใกล้เคียง' : d < 0 ? 'ต่ำกว่า' : 'สูงกว่า'}${of}`;
}
// ── หน้าจัดอันดับ ─────────────────────────────────────────────────
const MK = { TH: { slug: 'th', name: 'หุ้นไทย' }, US: { slug: 'us', name: 'หุ้นสหรัฐ' } };
const RANKS = [
  {
    key: 'dividend', metric: 'dividendYield', min: 0,
    title: (mk, n) => `${mk}ปันผลสูง ${n} ตัว`, short: (mk) => `${mk}ปันผลสูง`,
    lead: 'เรียงตามอัตราปันผลย้อนหลังเทียบราคาล่าสุดในรายงาน',
  },
  {
    key: 'undervalued', metric: 'mos', min: 0,
    title: (mk, n) => `${mk}ราคาต่ำกว่ามูลค่าเหมาะสม ${n} ตัว (MOS สูงสุด)`, short: (mk) => `${mk}ต่ำกว่ามูลค่า`,
    lead: 'เรียงตามส่วนเผื่อความปลอดภัย (MOS) ที่คำนวณจากมูลค่าเหมาะสมในรายงาน',
  },
  {
    key: 'low-pe', metric: 'pe', min: 0, asc: true,
    title: (mk, n) => `${mk} P/E ต่ำ ${n} ตัว`, short: (mk) => `${mk} P/E ต่ำ`,
    lead: 'เรียงจากราคาต่อกำไร (P/E) น้อยไปมาก เฉพาะบริษัทที่มีกำไร',
  },
  {
    key: 'high-roe', metric: 'roe', min: 0,
    title: (mk, n) => `${mk} ROE สูง ${n} ตัว`, short: (mk) => `${mk} ROE สูง`,
    pass: (r) => !r.roeThin,
    lead: 'เรียงตามผลตอบแทนต่อส่วนผู้ถือหุ้น (ROE) จากมากไปน้อย ไม่รวมบริษัทที่ทุนเหลือต่ำมากจน ROE สูงเกินจริง',
  },
  {
    key: 'value-dividend', metric: 'dividendYield', min: 0, floor: { TH: 4, US: 3 }, pass: (r, mk, d) => r.metrics.dividendYield >= d.floor[mk] && num(r.metrics.mos) >= 10,
    title: (mk, n) => `${mk}ปันผลสูง ราคาต่ำกว่ามูลค่า ${n} ตัว`, short: (mk) => `${mk}ปันผลสูงและต่ำกว่ามูลค่า`,
    lead: (mk, d) => `อัตราปันผลย้อนหลังตั้งแต่ ${d.floor[mk]}% และ MOS ตั้งแต่ 10% เรียงตามอัตราปันผล`,
  },
  {
    key: 'value-high-roe', metric: 'mos', min: 0, pass: (r) => peerVal(r, 'roe') >= 15 && num(r.metrics.mos) >= 10,
    title: (mk, n) => `${mk} ROE สูง ราคาต่ำกว่ามูลค่า ${n} ตัว`, short: (mk) => `${mk} ROE สูงและต่ำกว่ามูลค่า`,
    lead: () => 'ROE ตั้งแต่ 15% และ MOS ตั้งแต่ 10% เรียงตามส่วนเผื่อความปลอดภัย',
  },
  {
    key: 'revenue-growth', metric: 'growth', min: 0, pass: (r) => num(r.growth) != null, read: { href: '/knowledge/business', label: 'ดูว่าธุรกิจดีไหม' },
    title: (mk, n) => `${mk}รายได้โตเร็ว ${n} ตัว`, short: (mk) => `${mk}รายได้โตเร็ว`,
    lead: () => 'เรียงตามการเติบโตของรายได้เฉลี่ยต่อปีจากงบ 4 ถึง 5 ปีล่าสุด เฉพาะบริษัทที่มีกำไรในปีล่าสุด',
  },
  { // ทางเข้าจากหน้าแรก (หุ้นไทยที่คนรู้จัก): ใช้ขนาดบริษัทเป็นเกณฑ์ ไม่ใช่ความนิยมหรือคำแนะนำ
    key: 'largest', metric: 'mcap', min: 0, only: 'TH', icon: ['site', 'start-stock'],
    title: (mk, n) => `${mk}มูลค่าตลาดสูงสุด ${n} ตัว`, short: (mk) => `${mk}มูลค่าตลาดสูงสุด`,
    lead: 'เรียงตามขนาดบริษัท คือราคาล่าสุดคูณจำนวนหุ้นทั้งหมด จากหุ้นที่มีรายงานในเว็บ ขนาดใหญ่ไม่ได้แปลว่าราคาถูกหรือน่าซื้อ',
  },
];
// รายได้โตเฉลี่ยต่อปี (%) จากงบปีเต็มติดกันอย่างน้อย 4 งวด · ปีล่าสุดขาดทุน หรือรอบบัญชีไม่ครบปี = null
function growthOf(fin) {
  const fy = (fin && fin.fy) || [], n = fy.length - 1, last = fy[0], old = fy[n];
  if (n < 3 || !(last.ni > 0) || !(last.rev > 0) || !(old.rev > 0)) return null;
  for (let i = 0; i < n; i++) { const d = (Date.parse(fy[i].end) - Date.parse(fy[i + 1].end)) / 864e5; if (!(d > 330 && d < 400)) return null; }
  return Math.round((Math.pow(last.rev / old.rev, 1 / n) - 1) * 1000) / 10;
}
// อันดับที่กำไรปีเดียวพาขึ้นมาได้ → ติดป้ายในแถวและไม่ให้ป้าย "ติดอันดับ" ในหน้ารายงาน แต่ยังอยู่ในรายชื่อ
const ODD_RANKS = new Set(['low-pe', 'undervalued', 'high-roe', 'value-high-roe']);
const isOdd = (p, r) => !!r.profitOdd && ODD_RANKS.has(p.key);
const ranksOf = (pages, r) => pages.map((p) => ({ href: p.href, label: p.label, at: p.items.indexOf(r) + 1, p })).filter((x) => x.at && x.p.key !== 'largest' && !isOdd(x.p, r)).map(({ p, ...x }) => x);
const rankVal = (r, k) => (k === 'growth' || k === 'mcap' ? num(r[k]) : k === 'roe' || k === 'pe' ? peerVal(r, k) : num((r.metrics || {})[k]));
function rankPages(reports) {
  const out = [];
  for (const d of RANKS) for (const mk of Object.keys(MK)) {
    if (d.only && d.only !== mk) continue;
    const items = reports.filter((r) => !r.deal && r.metrics && r.metrics.market === mk && rankVal(r, d.metric) != null && rankVal(r, d.metric) > d.min && (!d.pass || d.pass(r, mk, d)))
      .sort((a, b) => ((d.asc ? -1 : 1) * (rankVal(b, d.metric) - rankVal(a, d.metric))) || (a.symbol < b.symbol ? -1 : 1)).slice(0, RANK_SIZE);
    if (items.length < 5) continue;
    out.push({ dir: 'rank', slug: `${MK[mk].slug}-${d.key}`, href: `/rank/${MK[mk].slug}-${d.key}`, ...ART.headIcon(...(d.icon || ['rank', d.key])), label: d.short(MK[mk].name), title: d.title(MK[mk].name, items.length), lead: typeof d.lead === 'function' ? d.lead(mk, d) : d.lead, key: d.key, mk, metric: d.metric, read: d.read, items });
  }
  return out;
}
// ตารางอันดับ: ค่าที่ใช้จัดอันดับเป็นช่องเด่นพร้อมแถบเทียบกับตัวแรก · กดหัวตารางเพื่อเรียง (มือถือเป็นปุ่ม "เรียงตาม")
function rankTable(p) {
  const cols = ['dividendYield', 'mos', 'pe', 'roe'].filter((k) => k !== p.metric), NAME = { dividendYield: 'ปันผล', mos: 'MOS', pe: 'P/E', roe: 'ROE', growth: 'รายได้โต/ปี', mcap: 'มูลค่าตลาด (พันล้านบาท)' }, F = { pe: r2, mcap: (v) => (v / 1e9).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) };
  const vals = p.items.map((r) => rankVal(r, p.metric)), top = Math.max(...vals), dir = p.metric === 'pe' ? 'ascending' : 'descending';
  const tone = (k, v) => (k === 'mos' && v != null ? (v >= 0 ? ' up' : ' dn') : ''), th = (t, c = 'num') => `<th class="${c}">${t}</th>`;
  const td = (k, v, f) => `<td class="num${tone(k, v)}" data-l="${NAME[k] || k}">${v == null || (k === 'pe' && v <= 0) ? '—' : f(v)}</td>`;
  return `<div class="rwrap rk"><table class="rtab"><thead><tr>${th('หุ้น', '')}<th class="num" aria-sort="${dir}">${NAME[p.metric]}</th>${cols.map((k) => th(NAME[k])).join('')}${th('ราคา')}${th('มูลค่าเหมาะสม')}</tr></thead><tbody>\n` +
    p.items.map((r, i) => {
      const m = r.metrics, q = r.quote || {}, v = vals[i], M = (x) => esc(money(x, q.currency));
      return `<tr><td><a href="${symHref(r.symbol)}"><b>${esc(r.symbol)}</b><span>${esc(plainName(r))}</span>${isOdd(p, r) ? `<em class="odd">${ODD}</em>` : ''}</a></td><td class="num key" data-l="${NAME[p.metric]}"><b>${(F[p.metric] || pct)(v)}</b><i style="width:${Math.max(4, Math.round((v / top) * 100))}%"></i></td>` +
        cols.map((k) => td(k, rankVal(r, k), k === 'roe' && r.roeThin ? (x) => `${pct(x)} <small>${THIN}</small>` : F[k] || pct)).join('') + td('ราคา', num(q.price), M) + td('มูลค่า', num(q.fairValue), M) + '</tr>';
    }).join('\n') + '\n</tbody></table></div>' + (p.items.some((r) => isOdd(p, r)) ? `\n    <p class="oddn"><b>${ODD}</b> หมายถึงกำไร 12 เดือนล่าสุดเกิน 2 เท่าของค่าเฉลี่ยงบปีย้อนหลัง หรือค่าเฉลี่ยนั้นติดลบ อาจมาจากรายการครั้งเดียวหรือกำไรช่วงขาขึ้น ควรดูกำไรหลายปีก่อนใช้ตัวเลขนี้</p>` : '');
}
// แถบเลือกตลาดและแบบของอันดับ อยู่เหนือรายชื่อ
function rankNav(p, pages) {
  const other = pages.filter((x) => x.key === p.key), same = pages.filter((x) => x.mk === p.mk), short = { dividend: 'ปันผลสูง', undervalued: 'ต่ำกว่ามูลค่า', 'low-pe': 'P/E ต่ำ', 'high-roe': 'ROE สูง', 'value-dividend': 'ปันผลสูง ราคาต่ำกว่ามูลค่า', 'value-high-roe': 'ROE สูง ราคาต่ำกว่ามูลค่า', 'revenue-growth': 'รายได้โตเร็ว', largest: 'มูลค่าตลาดสูงสุด' };
  const link = (x, t) => `<a href="${x.href}"${x === p ? ' aria-current="page"' : ''}>${t}</a>`;
  return `<nav class="rknav" aria-label="เลือกอันดับ">${p.metric !== 'mcap' ? `<div class="rkmk">${other.map((x) => link(x, MK[x.mk].name)).join('')}</div>` : ''}<div class="rkch">${same.map((x) => link(x, short[x.key])).join('')}</div></nav>`;
}

// 3 ตัวแรกของรายชื่อเป็นการ์ดตัวเลขใหญ่ · ค่าชุดเดียวกับตารางด้านล่าง
const RANK_LABEL = { dividendYield: ['อัตราปันผล', pct], mos: ['ส่วนเผื่อ (MOS)', pct], pe: ['P/E', (v) => r2(v) + ' เท่า'], roe: ['ROE', pct], growth: ['รายได้โตต่อปี', pct], mcap: ['มูลค่าตลาด', (v) => (v >= 1e12 ? r2(v / 1e12) + ' ล้านล้านบาท' : cnt(Math.round(v / 1e9)) + ' พันล้านบาท')] };
function rankTop(p) {
  const [label, f] = RANK_LABEL[p.metric], rest = ['mos', 'pe', 'dividendYield'].filter((k) => k !== p.metric).slice(0, 2), SUB = { mos: 'MOS', pe: 'P/E', dividendYield: 'ปันผล' };
  return `<ol class="rtop" aria-label="3 ตัวแรกของรายชื่อ">${p.items.slice(0, 3).map((r, i) => {
    const q = r.quote || {}, sub = [['ราคา', num(q.price) == null ? '—' : esc(money(q.price, q.currency))], ...rest.map((k) => { const v = rankVal(r, k); return [SUB[k], v == null ? '—' : k === 'pe' ? r2(v) : pct(v)]; })];
    return `<li><a href="${symHref(r.symbol)}"><span class="rth"><i>${i + 1}</i><span><b>${esc(r.symbol)}</b>${esc(plainName(r))}${isOdd(p, r) ? `<em class="odd">${ODD}</em>` : ''}</span></span><span class="rtv"><b>${f(rankVal(r, p.metric))}</b>${label}</span><span class="rts">${sub.map(([l, v]) => `<span>${l}<b>${v}</b></span>`).join('')}</span></a></li>`;
  }).join('')}</ol>`;
}

// ตารางรายชื่อหุ้น (หน้า /all/<ตลาด> และหน้าหมวด) · หุ้นมีดีลค้างไม่แสดงมูลค่า/MOS เหมือนในรายงาน
function listTable(rs) {
  const td = (v, f) => `<td class="num">${v == null ? '—' : f(v)}</td>`;
  return `<div class="rwrap slist"><table class="rtab"><thead><tr><th>หุ้น</th><th class="num">ราคา</th><th class="num">มูลค่าเหมาะสม</th><th class="num">MOS</th><th class="num">P/E</th><th class="num">ปันผล</th></tr></thead><tbody>\n` +
    rs.map((r) => {
      const m = r.metrics || {}, q = r.quote || {}, pe = num(m.pe), M = (v) => esc(money(v, q.currency));
      return `<tr><td><a href="${symHref(r.symbol)}"><b>${esc(r.symbol)}</b> ${esc(plainName(r))}</a></td>` +
        td(num(q.price), M) + td(r.deal ? null : num(q.fairValue), M) + td(r.deal ? null : num(m.mos), pct) + td(pe > 0 ? pe : null, r2) + td(num(m.dividendYield), pct) + '</tr>';
    }).join('\n') + '\n</tbody></table></div>';
}

// หน้า /all/<ตลาด>: พับตามหมวดธุรกิจ (หุ้นเป็นร้อยตัวเรียงยาวบนมือถือต้องเลื่อนหลายสิบจอ) · ลิงก์ทุกหุ้นยังอยู่ใน HTML · groups = [[ชื่อหมวด, หุ้น]] กลุ่มเดียว = ไม่พับ
const listGroups = (groups) => (groups.length < 2 ? groups.map(([, rs]) => listTable(rs)).join('') : groups.map(([label, rs]) => `<details class="gsec gfold"><summary><h2>${esc(label)} <small>${rs.length.toLocaleString('en-US')} ตัว</small></h2></summary>${listTable(rs)}</details>`).join('\n'));

// ช่องค้นและปุ่มเรียงของหน้ารายชื่อ — ไม่มี JS ก็ยังกดเปิดหมวดและเห็นหุ้นครบตามชื่อย่อ
const findBox = (label, ph) => `    <div class="lfind"><label for="lq">${label}</label><input id="lq" type="search" autocomplete="off" placeholder="${ph}"><p id="ln" role="status"></p></div>\n`;
const NORM_JS = `function norm(s){return s.toLowerCase().replace(/[\\s\\/.,()&'+–-]/g,'')}`;
const SORT_JS = `<script>(function(){
[].forEach.call(document.querySelectorAll('.slist table,.rk table'),function(t){var b=t.tBodies[0],hs=[].slice.call(t.tHead.rows[0].cells);
hs.forEach(function(h,i){var x=document.createElement('button');x.type='button';x.textContent=h.textContent;h.textContent='';h.appendChild(x);
x.addEventListener('click',function(){var d=h.getAttribute('aria-sort'),up=i?d==='descending':d!=='ascending',v=function(r){var c=r.cells[i],s=(c.querySelector('b')||c).textContent;if(!i)return s;s=parseFloat(s.replace(/[−–]/g,'-').replace(/[^0-9.-]/g,''));return isNaN(s)?null:s};
hs.forEach(function(o){o.removeAttribute('aria-sort')});h.setAttribute('aria-sort',up?'ascending':'descending');
[].slice.call(b.rows).map(function(r){return[v(r),r]}).sort(function(p,q){var a=p[0],c=q[0];if(a===c)return 0;if(a===null)return 1;if(c===null)return -1;return(a<c?-1:1)*(up?1:-1)}).forEach(function(p){b.appendChild(p[1])})})})})
})();</script>`;
const LIST_JS = `<script>(function(){${NORM_JS}
var q=document.getElementById('lq'),n=document.getElementById('ln'),rs=[].slice.call(document.querySelectorAll('.slist tbody tr')).map(function(r){return[r,norm(r.cells[0].textContent)]}),gs=[].slice.call(document.querySelectorAll('.gfold')),was=null;
function find(){var w=norm(q.value),c=0;rs.forEach(function(r){var ok=r[1].indexOf(w)>=0;r[0].hidden=!ok;if(ok)c++});if(w&&!was)was=gs.map(function(g){return g.open});gs.forEach(function(g,i){var k=g.querySelector('tbody tr:not([hidden])');g.hidden=!k;if(w)g.open=!!k;else if(was)g.open=was[i]});if(!w)was=null;n.textContent=!w?'':c?'พบ '+c+' ตัว':'ไม่พบหุ้นนี้ในตาราง ลองพิมพ์ชื่อย่อ'}
q.addEventListener('input',find);function back(e){if(q.value&&!(e&&e.persisted))find()}back();window.addEventListener('pageshow',back)
})();</script>${SORT_JS}`;
const THEME_JS = `<script>(function(){${NORM_JS}
var q=document.getElementById('lq'),n=document.getElementById('ln'),gs=[].slice.call(document.querySelectorAll('.gsec'));
var it=gs.map(function(g){return[g,norm(g.querySelector('h2').textContent),[].slice.call(g.querySelectorAll('li')).map(function(l){return[l,norm(l.textContent),' '+(l.getAttribute('data-s')||'').toLowerCase()+' ']})]});
function find(){var w=norm(q.value),t=q.value.trim().toLowerCase(),c=0;
it.forEach(function(g){var k=0,all=!w||g[1].indexOf(w)>=0;g[2].forEach(function(l){var ok=all||l[1].indexOf(w)>=0||l[2].indexOf(' '+t+' ')>=0;l[0].hidden=!ok;if(ok)k++});g[0].hidden=!k;g[0].open=!!w&&k>0;c+=k});
var focus=document.getElementById('focus'),hits=0;
if(focus){focus.querySelectorAll('.focus-box').forEach(function(b){
var ok=!w||norm(b.dataset.find).indexOf(w)>=0||(' '+b.dataset.symbols.toLowerCase()+' ').indexOf(' '+t+' ')>=0;
b.hidden=!ok;if(ok)hits++;
});focus.hidden=!hits}
var biz=document.getElementById('business');if(biz)biz.hidden=!c;
n.textContent=!w?'':hits||c?'พบ '+hits+' ธีมลงทุน และ '+c+' กลุ่มธุรกิจ':'ไม่พบธีมนี้ ลองพิมพ์คำที่สั้นลง หรือชื่อย่อหุ้นให้ครบทุกตัวอักษร'}
q.addEventListener('input',find);function back(e){if(q.value&&!(e&&e.persisted))find()}back();window.addEventListener('pageshow',back)
})();</script>`;

// ── หน้าอธิบายพื้นฐาน 4 เรื่อง ───────────────────────────────────────
// ความรู้ทั่วไป + ค่ากลางจริงจากรายงานในเว็บ (คำนวณตอน build) — ตัวอย่างสมมติเขียนกำกับว่า "สมมติ" ทุกที่
// ชิ้นส่วนที่ใช้ร่วมกับหน้าวิธีประเมินและคลังความรู้ (สไตล์อยู่ที่ method-page.js และ knowledge.js)
const stepStrip = (xs, label) => `<nav aria-label="${label}"><ol class="msteps">${xs.map(([id, t, d], i) => `<li><a href="#${id}"><i>${i + 1}</i><b>${t}</b><span>${d}</span></a></li>`).join('')}</ol></nav>`;
const factList = (xs) => `<dl class="gf">${xs.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
const cnt = (n) => n.toLocaleString('en-US');
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// หุ้นในเว็บกระจายอยู่ช่วงไหน เทียบไทยกับสหรัฐเป็นสัดส่วน · ตลาดใดมีข้อมูลไม่ถึง 30 ตัว = ไม่แสดง
function spreadHtml(reports, title, val, bands, say) {
  const of = (mk) => reports.filter((r) => !r.deal && r.metrics && r.metrics.market === mk).map(val).filter((v) => v != null);
  const xs = [of('TH'), of('US')];
  if (xs.some((a) => a.length < 30)) return '';
  const rows = bands.map(([l, lo, hi]) => [l, ...xs.map((a) => a.filter((v) => v >= lo && v < hi).length / a.length * 100)]), top = Math.max(...rows.flatMap((r) => [r[1], r[2]]));
  const b = (v, c) => `<i><u class="${c}" style="width:${Math.round(v / top * 1000) / 10}%"></u></i><b>${Math.round(v)}%</b>`;
  return `<h2 id="spread">${title}</h2>
<p>${say(xs, rows)}</p>
<table class="sprd"><thead><tr><th scope="col">ช่วง</th><th scope="col">หุ้นไทย ${cnt(xs[0].length)} ตัว</th><th scope="col">หุ้นสหรัฐ ${cnt(xs[1].length)} ตัว</th></tr></thead><tbody>
${rows.map((r) => `<tr><th scope="row">${r[0]}</th><td><span>${b(r[1], 't')}</span></td><td><span>${b(r[2], 'u')}</span></td></tr>`).join('\n')}
</tbody></table>
<p><small>นับเฉพาะหุ้นที่มีรายงานในเว็บ และคิดใหม่เองทุกครั้งที่ราคาหรือรายงานอัปเดต</small></p>`;
}
function learnPages(reports) {
  const share = (a, f) => Math.round(a.filter(f).length / a.length * 100);
  const mid = (k, mk, all) => { const a = reports.filter((r) => !r.deal && r.metrics && r.metrics.market === mk).map((r) => num(r.metrics[k]) ?? (k === 'roe' ? num(r.roeFin) : null)).filter((v) => v != null && (all || v > 0)); return a.length >= 5 ? { v: median(a), n: a.length } : null; };
  // ยอดทั้งเว็บและวันที่ราคาต้องอยู่คู่กับยอดที่นับได้ ไม่อย่างนั้นยอดที่ตัดหุ้นบางตัวออกดูเหมือนข้อมูลค้าง
  const total = (mk) => reports.filter((r) => r.metrics && r.metrics.market === mk).length;
  const priced = reports.map((r) => r.priceDate).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d || '')).sort().pop();
  const asOf = priced ? priced.split('-').map(Number) : null;
  const now = (k, f, what, rest, all) => {
    const t = mid(k, 'TH', all), u = mid(k, 'US', all), bits = [t && `หุ้นไทย <b>${f(t.v)}</b> (${cnt(t.n)} จาก ${cnt(total('TH'))} ตัว)`, u && `หุ้นสหรัฐ <b>${f(u.v)}</b> (${cnt(u.n)} จาก ${cnt(total('US'))} ตัว)`].filter(Boolean);
    return bits.length ? `<h2>ค่ากลางในเว็บตอนนี้</h2>\n<p>${what}: ${bits.join(' และ')}</p>\n<p>ตอนนี้เว็บมีรายงานหุ้น ${cnt(reports.length)} ตัว ตัวที่ไม่ได้นับคือหุ้นที่${rest} หรือกำลังถูกซื้อกิจการ${asOf ? ` ราคาล่าสุดที่ใช้คือวันที่ ${asOf[2]} ${MONTHS[asOf[1] - 1]} ${asOf[0] + 543}` : ''} ตัวเลขส่วนนี้คิดใหม่เองทุกครั้งที่ราคาหรือรายงานอัปเดต และไม่ใช่ค่ากลางของทั้งตลาด</p>` : '';
  };
  const x = (v) => r2(v) + ' เท่า';
  const pages = [
    {
      slug: 'pe', rank: 'low-pe', label: 'P/E คืออะไร', title: 'P/E คืออะไร ดูอย่างไรว่าหุ้นถูกหรือแพง',
      desc: 'P/E คือราคาหุ้นเทียบกำไรต่อหุ้น อธิบายวิธีคิด วิธีเทียบ และกรณีที่ P/E ต่ำหลอกตา พร้อมค่ากลางของหุ้นไทยและหุ้นสหรัฐในเว็บ',
      lead: 'P/E บอกว่าเราจ่ายกี่บาทเพื่อกำไร 1 บาทต่อปีของบริษัท',
      body: `${stepStrip([['how', 'วิธีคิด', 'ราคาหารกำไรต่อหุ้น'], ['growth', 'ดูการเติบโต', 'ทำไม P/E สูงอาจไม่แพง'], ['compare', 'เทียบให้ถูก', 'กับอดีตและธุรกิจเดียวกัน'], ['trap', 'ระวังหลอกตา', 'กำไรพิเศษและหนี้'], ['use', 'ลงมือใช้', '4 ขั้นสั้นๆ']], 'หัวข้อในหน้านี้')}
<h2 id="how">วิธีคิด</h2>
<p class="kf">P/E = ราคาหุ้น ÷ กำไรต่อหุ้น (EPS)</p>
<p>สมมติราคา 50 บาท กำไรต่อหุ้น 5 บาท จะได้ P/E 10 เท่า แปลว่าถ้ากำไรคงเดิมทุกปี ต้องใช้กำไร 10 ปีจึงเท่ากับราคาที่จ่าย</p>
<p>กลับเศษเป็นส่วนได้อีกมุม คือกำไร 5 บาทต่อราคา 50 บาท เท่ากับ 10% ต่อปี ตัวเลขนี้ช่วยเทียบคร่าวๆ กับดอกเบี้ยหรือผลตอบแทนทางเลือกอื่น แต่กำไรของบริษัทไม่แน่นอนเหมือนดอกเบี้ย และไม่ได้จ่ายออกมาเป็นเงินสดทั้งหมด</p>
${now('pe', x, 'ค่ากลาง P/E ของบริษัทที่มีกำไร', 'ขาดทุนหรือไม่มีค่า P/E')}
${spreadHtml(reports, 'หุ้นส่วนใหญ่อยู่ที่ P/E เท่าไร', (r) => { const v = num(r.metrics.pe); return v > 0 ? v : null; }, [['ต่ำกว่า 10 เท่า', 0, 10], ['10 ถึง 15', 10, 15], ['15 ถึง 20', 15, 20], ['20 ถึง 30', 20, 30], ['30 ถึง 50', 30, 50], ['50 เท่าขึ้นไป', 50, 1e9]], ([t, u]) => `หุ้นไทยในเว็บ ${share(t, (v) => v < 15)}% มี P/E ต่ำกว่า 15 เท่า ส่วนหุ้นสหรัฐมี ${share(u, (v) => v < 15)}% การเทียบ P/E ข้ามตลาดจึงต้องเผื่อความต่างนี้ไว้ด้วย`)}
<h2 id="growth">P/E สูงไม่ได้แปลว่าแพงเสมอ</h2>
<p>สมมติมีหุ้นสองตัว ตัวแรกแทบไม่โต ตัวที่สองกำไรโตเร็ว เมื่อมองไปอีก 5 ปีโดยใช้ราคาวันนี้เท่าเดิม ผลเปลี่ยนไปมาก</p>
<div class="abt"><table>
<thead><tr><th scope="col">ตัวอย่างสมมติ</th><th scope="col">หุ้น ก</th><th scope="col">หุ้น ข</th></tr></thead>
<tbody>
<tr><td>ราคา</td><td>50 บาท</td><td>100 บาท</td></tr>
<tr><td>กำไรต่อหุ้นปีนี้</td><td>5 บาท</td><td>4 บาท</td></tr>
<tr><td>P/E วันนี้</td><td>10 เท่า</td><td>25 เท่า</td></tr>
<tr><td>กำไรโตต่อปี</td><td>2%</td><td>20%</td></tr>
<tr><td>กำไรต่อหุ้นในอีก 5 ปี</td><td>5.52 บาท</td><td>9.95 บาท</td></tr>
<tr><td>ราคาวันนี้ ÷ กำไรปีที่ 5</td><td>9.1 เท่า</td><td>10 เท่า</td></tr>
</tbody></table></div>
<p>ถ้าโตได้จริง หุ้น ข ไม่ได้แพงกว่าหุ้น ก มากอย่างที่เห็นตอนแรก แต่ถ้ากำไรโตแค่ปีละ 5% คนที่ซื้อที่ 25 เท่าจะจ่ายแพงไปมาก P/E สูงจึงเป็นการเดิมพันกับการเติบโต</p>
<h2>P/E ย้อนหลังกับ P/E คาดการณ์</h2>
<dl class="gf">
<div><dt>ย้อนหลัง (TTM)</dt><dd>ใช้กำไร 4 ไตรมาสล่าสุดที่ประกาศแล้ว เป็นตัวเลขจริง แต่อาจไม่บอกอนาคต</dd></div>
<div><dt>คาดการณ์ (Forward)</dt><dd>ใช้กำไรที่นักวิเคราะห์คาดไว้ มองไปข้างหน้า แต่ผิดได้ถ้าการคาดการณ์ผิด</dd></div>
</dl>
<p>เมื่ออ่านจากหลายเว็บแล้วได้ P/E ไม่เท่ากัน สาเหตุที่พบบ่อยคือใช้กำไรคนละช่วง หรือฝั่งหนึ่งตัดรายการพิเศษออกแล้ว</p>
<h2 id="compare">เทียบกับอะไรดี</h2>
<dl class="gf">
<div><dt>อดีตของบริษัทเอง</dt><dd>เทียบกับค่ากลางหลายปี ช่วยบอกว่าตลาดให้ราคาสูงกว่าปกติหรือไม่</dd></div>
<div><dt>บริษัทในธุรกิจเดียวกัน</dt><dd>ธุรกิจที่โตเร็วมักมี P/E สูงกว่าธุรกิจที่โตช้า จึงไม่ควรเทียบข้ามธุรกิจ ท้ายรายงานหุ้นแต่ละตัวมีตารางเทียบหุ้นในธีมเดียวกันให้</dd></div>
</dl>
<h2 id="trap">เมื่อไรที่ P/E หลอกตา</h2>
<dl class="gf">
<div><dt>มีกำไรพิเศษ</dt><dd>สมมติกำไร 5 บาทมาจากการขายที่ดิน 2 บาท กำไรปกติเหลือ 3 บาท หุ้นราคา 50 บาทจึงมี P/E จริงราว 16.7 เท่า ไม่ใช่ 10 เท่า</dd></div>
<div><dt>ธุรกิจขึ้นลงตามรอบ</dt><dd>P/E มักต่ำตอนกำไรสูงสุด ซึ่งอาจเป็นช่วงที่กำไรกำลังจะลดลง</dd></div>
<div><dt>บริษัทขาดทุน</dt><dd>ไม่มี P/E ให้ใช้ ต้องดูตัวเลขอื่น เช่น ยอดขายหรือมูลค่าทางบัญชี</dd></div>
<div><dt>หนี้มาก</dt><dd>P/E มองไม่เห็นหนี้ บริษัทสองแห่งที่ P/E เท่ากันอาจเสี่ยงต่างกันมาก</dd></div>
</dl>
<h2 id="use">ใช้ P/E ทีละขั้น</h2>
<ol>
<li>ดูว่ากำไรล่าสุดเป็นกำไรปกติหรือมีรายการพิเศษ</li>
<li>เทียบกับค่ากลางหลายปีของบริษัทเอง</li>
<li>เทียบกับหุ้นธุรกิจเดียวกัน แล้วหาเหตุผลของส่วนต่าง</li>
<li>ดูการเติบโตและหนี้ก่อนสรุปว่าถูกหรือแพง</li>
</ol>
<p>อ่านต่อเรื่องตัวคูณแบบอื่นได้ที่บท <a href="/knowledge/value#g-pe">ประเมินมูลค่าหุ้น</a></p>`,
    },
    {
      slug: 'mos', rank: 'undervalued', label: 'MOS คืออะไร', title: 'MOS (Margin of Safety) คืออะไร คิดอย่างไร',
      desc: 'MOS หรือส่วนเผื่อความปลอดภัย คือส่วนที่ราคาต่ำกว่ามูลค่าเหมาะสม อธิบายวิธีคิด วิธีอ่านค่าบวกและลบ และข้อจำกัด',
      lead: 'MOS บอกว่าราคาต่ำกว่ามูลค่าที่ประเมินไว้กี่เปอร์เซ็นต์ เผื่อไว้ในกรณีที่เราประเมินผิด',
      body: `${stepStrip([['how', 'วิธีคิด', 'ราคาเทียบมูลค่าเหมาะสม'], ['read', 'อ่านค่า', 'บวก ศูนย์ และลบ'], ['wrong', 'ถ้าประเมินผิด', 'ส่วนเผื่อเหลือเท่าไร'], ['enough', 'เผื่อเท่าไรดี', 'ขึ้นกับความแน่นอน'], ['limits', 'ข้อจำกัด', 'สิ่งที่ MOS ไม่บอก']], 'หัวข้อในหน้านี้')}
<h2 id="how">วิธีคิด</h2>
<p class="kf">MOS = 1 − (ราคา ÷ มูลค่าเหมาะสม)</p>
<p>สมมติมูลค่าเหมาะสม 100 บาท ราคา 75 บาท จะได้ MOS 25%</p>
<p>เหตุผลที่ต้องเผื่อคือมูลค่าเหมาะสมเป็นการประมาณ ไม่ใช่ข้อเท็จจริง การซื้อต่ำกว่ามูลค่าที่คิดไว้จึงเหมือนเว้นระยะห่างจากรถคันหน้า ถ้าทุกอย่างเป็นไปตามคาดก็ไม่ได้ใช้ แต่ถ้าคาดผิดจะเจ็บน้อยลง</p>
<h2 id="read">อ่านค่าอย่างไร</h2>
<div class="gsc" aria-hidden="true"><div class="gz"><i class="r" style="width:34%"><b>แพงกว่ามูลค่า</b><span>MOS ติดลบ</span></i><i class="m" style="width:33%"><b>ใกล้มูลค่า</b><span>0 ถึง 20%</span></i><i class="e" style="width:33%"><b>มีส่วนเผื่อ</b><span>20% ขึ้นไป</span></i></div></div>
<dl class="gf">
<div><dt>ค่าบวก</dt><dd>ราคาต่ำกว่ามูลค่าที่ประเมิน ยิ่งมากยิ่งเผื่อความผิดพลาดได้มาก</dd></div>
<div><dt>ใกล้ 0%</dt><dd>ราคาใกล้เคียงมูลค่า แทบไม่มีส่วนเผื่อ</dd></div>
<div><dt>ค่าลบ</dt><dd>ราคาสูงกว่ามูลค่าที่ประเมิน</dd></div>
</dl>
${now('mos', pct, 'ค่ากลาง MOS ของหุ้นที่มีมูลค่าเหมาะสม', 'ยังไม่มีมูลค่าเหมาะสม', true)}
${spreadHtml(reports, 'ตอนนี้หุ้นในเว็บถูกหรือแพง', (r) => num(r.metrics.mos), [['ต่ำกว่ามูลค่า 40% ขึ้นไป', 40, 1e9], ['ต่ำกว่า 20 ถึง 40%', 20, 40], ['ต่ำกว่าไม่ถึง 20%', 0, 20], ['สูงกว่าไม่ถึง 20%', -20, 0], ['สูงกว่า 20 ถึง 40%', -40, -20], ['สูงกว่ามูลค่าเกิน 40%', -1e9, -40]], ([t, u]) => `หุ้นไทย ${share(t, (v) => v >= 20)}% และหุ้นสหรัฐ ${share(u, (v) => v >= 20)}% มี MOS ตั้งแต่ 20% ซึ่งเป็นระดับที่รายงานเรียกว่าน่าสนใจ สัดส่วนนี้ขยับทุกครั้งที่ราคาอัปเดต`)}
<h2>MOS กับอัพไซด์ไม่ใช่ตัวเลขเดียวกัน</h2>
<p>MOS เทียบกับมูลค่า ส่วนอัพไซด์เทียบกับราคาที่จ่าย ส่วนต่างเดียวกันจึงได้เปอร์เซ็นต์ต่างกัน และยิ่งห่างเมื่อ MOS สูงขึ้น</p>
<div class="abt"><table>
<thead><tr><th scope="col">ราคา (สมมติมูลค่า 100 บาท)</th><th scope="col">MOS</th><th scope="col">อัพไซด์ถ้าราคาไปถึงมูลค่า</th></tr></thead>
<tbody>
<tr><td>90 บาท</td><td>10%</td><td>11.1%</td></tr>
<tr><td>80 บาท</td><td>20%</td><td>25%</td></tr>
<tr><td>70 บาท</td><td>30%</td><td>42.9%</td></tr>
<tr><td>50 บาท</td><td>50%</td><td>100%</td></tr>
</tbody></table></div>
<h2 id="wrong">ถ้าประเมินมูลค่าผิด จะเหลือเท่าไร</h2>
<p>สมมติประเมินมูลค่าไว้ 100 บาทและซื้อที่ 70 บาท ได้ MOS 30% สามแถวล่างคือ MOS ที่เหลือจริงถ้ามูลค่าไม่ใช่ 100 บาท</p>
<div class="mbar"><div><span>ราคาที่ซื้อ</span><i><u class="p" style="width:70%"></u></i><b>70 บาท</b></div>
<div><span>ที่ประเมินไว้</span><i><u class="f" style="width:100%"></u></i><b>100 บาท</b></div>
<div><span>ถ้าจริงคือ 80</span><i><u class="e" style="width:80%"></u></i><b>12.5%</b></div>
<div><span>ถ้าจริงคือ 70</span><i><u style="width:70%"></u></i><b>0%</b></div>
<div><span>ถ้าจริงคือ 60</span><i><u class="r" style="width:60%"></u></i><b>−16.7%</b></div></div>
<p>กรณีสุดท้ายคือซื้อแพงกว่ามูลค่าทั้งที่ตอนซื้อดูเหมือนถูก ส่วนเผื่อจึงช่วยได้เท่าที่การประเมินไม่พลาดไปไกลกว่านั้น</p>
<h2>หาราคาที่ให้ส่วนเผื่อที่ต้องการ</h2>
<p>คูณมูลค่าเหมาะสมด้วย (1 − ส่วนเผื่อ) สมมติมูลค่า 100 บาท ต้องการส่วนเผื่อ 30% คือราคาไม่เกิน 70 บาท ในรายงานแต่ละหน้ามีเครื่องคิดเลขให้ลองใส่ราคาเอง</p>
<h2 id="enough">ควรเผื่อเท่าไร</h2>
<p>ไม่มีตัวเลขเดียวที่ใช้ได้กับทุกหุ้น หลักคิดคือยิ่งคาดเดายาก ยิ่งควรเผื่อมาก</p>
<dl class="gf">
<div><dt>เผื่อน้อยลงได้</dt><dd>เมื่อกำไรสม่ำเสมอ หนี้ต่ำ และวิธีประเมินหลายวิธีให้ผลใกล้กัน</dd></div>
<div><dt>ควรเผื่อมากขึ้น</dt><dd>เมื่อกำไรขึ้นลงตามรอบ หนี้สูง ธุรกิจเพิ่งเริ่มทำกำไร หรือแต่ละวิธีให้ผลห่างกันมาก</dd></div>
</dl>
<h2 id="limits">ข้อจำกัด</h2>
<p>MOS แม่นเท่ากับมูลค่าเหมาะสมที่ใช้คำนวณ ถ้าสมมติฐานเรื่องกำไรหรือการเติบโตผิด MOS ก็ผิดตาม ค่าบวกสูงจึงไม่ได้แปลว่าราคาจะขึ้น บางครั้งตลาดรู้ความเสี่ยงที่เรายังไม่ได้นับ</p>
<p>อ่านที่มาของมูลค่าได้ที่ <a href="/info/method">วิธีประเมินมูลค่า</a> และเรื่องหุ้นที่ดูถูกแต่ไม่ฟื้นที่ <a href="/knowledge/value#g-value-trap">กับดักหุ้นถูก</a></p>`,
    },
    {
      slug: 'dividend-yield', rank: 'dividend', label: 'อัตราปันผลคืออะไร', title: 'อัตราปันผล (Dividend Yield) คืออะไร สูงแค่ไหนจึงน่าระวัง',
      desc: 'อัตราปันผลคือเงินปันผลต่อหุ้นเทียบราคา อธิบายวิธีคิด วิธีดูว่าปันผลจ่ายต่อได้ไหม และเหตุที่ปันผลสูงอาจเป็นสัญญาณเตือน',
      lead: 'อัตราปันผลบอกว่าเงินปันผลใน 1 ปีคิดเป็นกี่เปอร์เซ็นต์ของราคาหุ้น',
      body: `${stepStrip([['how', 'วิธีคิด', 'ปันผลเทียบราคา'], ['high', 'ปันผลสูง', 'เมื่อไรต้องระวัง'], ['afford', 'จ่ายไหวไหม', 'ดูกำไร เงินสด และหนี้'], ['grow', 'ปันผลที่โต', 'อาจแซงตัวที่นิ่ง'], ['tax', 'ภาษี', 'เงินที่เข้ากระเป๋าจริง']], 'หัวข้อในหน้านี้')}
<h2 id="how">วิธีคิด</h2>
<p class="kf">อัตราปันผล = เงินปันผลต่อหุ้นใน 1 ปี ÷ ราคาหุ้น × 100</p>
<p>สมมติปันผล 2 บาท ราคา 40 บาท จะได้ 5%</p>
<p>ตัวเลขนี้ขยับทุกวันตามราคา แม้บริษัทจ่ายเงินเท่าเดิม และเปลี่ยนตามราคาที่คุณซื้อด้วย คนที่ซื้อที่ 25 บาทได้ 8% จากเงินปันผลก้อนเดียวกัน</p>
${now('dividendYield', pct, 'ค่ากลางของหุ้นที่จ่ายปันผล', 'ไม่จ่ายปันผล')}
${spreadHtml(reports, 'ปันผลเท่าไรถึงเรียกว่าสูง', (r) => { const v = num(r.metrics.dividendYield); return v > 0 ? v : null; }, [['ต่ำกว่า 1%', 0, 1], ['1 ถึง 2%', 1, 2], ['2 ถึง 4%', 2, 4], ['4 ถึง 6%', 4, 6], ['6 ถึง 8%', 6, 8], ['8% ขึ้นไป', 8, 1e9]], ([t, u]) => `คำว่าสูงขึ้นกับตลาด หุ้นไทยที่จ่ายปันผล ${share(t, (v) => v >= 4)}% ให้ตั้งแต่ 4% ขึ้นไป ส่วนหุ้นสหรัฐมีเพียง ${share(u, (v) => v >= 4)}% เพราะบริษัทสหรัฐจำนวนมากเลือกซื้อหุ้นคืนแทน`)}
<h2 id="high">ทำไมปันผลสูงต้องระวัง</h2>
<p>อัตราปันผลสูงเกิดได้สองทาง คือบริษัทจ่ายมากขึ้น หรือราคาหุ้นลดลง ทางที่สองมักเป็นสัญญาณว่าตลาดคาดว่าปันผลจะลด</p>
<div class="abt"><table>
<thead><tr><th scope="col">ตัวอย่างสมมติ</th><th scope="col">ราคา</th><th scope="col">ปันผลต่อหุ้น</th><th scope="col">อัตราปันผล</th></tr></thead>
<tbody>
<tr><td>ช่วงปกติ</td><td>40 บาท</td><td>2 บาท</td><td>5%</td></tr>
<tr><td>กำไรแย่ลง ราคาตกก่อน</td><td>25 บาท</td><td>2 บาท (ของปีที่แล้ว)</td><td>8%</td></tr>
<tr><td>บริษัทประกาศลดปันผล</td><td>25 บาท</td><td>1 บาท</td><td>4%</td></tr>
</tbody></table></div>
<p>คนที่ซื้อเพราะเห็น 8% จึงได้จริงแค่ 4% นอกจากนี้ปันผลพิเศษครั้งเดียวก็ทำให้ตัวเลขสูงชั่วคราวได้ และปันผลที่จ่ายไปแล้วไม่ใช่คำสัญญาของปีหน้า</p>
<h2 id="afford">ดูว่าจ่ายต่อไหวไหม</h2>
<dl class="gf">
<div><dt>ปันผลเทียบกำไร (Payout)</dt><dd>สมมติกำไรต่อหุ้น 5 บาท จ่าย 2 บาท เท่ากับ 40% ถ้าจ่ายมากกว่ากำไรต่อเนื่อง มักจ่ายระดับเดิมต่อได้ยาก</dd></div>
<div><dt>กระแสเงินสด</dt><dd>ปันผลจ่ายด้วยเงินสด ไม่ใช่กำไรทางบัญชี เงินสดที่เหลือหลังลงทุนควรมากพอจ่าย</dd></div>
<div><dt>หนี้</dt><dd>บริษัทที่หนี้ใกล้ครบกำหนดอาจต้องเก็บเงินไว้ใช้หนี้ก่อน</dd></div>
<div><dt>ประวัติการจ่าย</dt><dd>จ่ายสม่ำเสมอผ่านปีที่ธุรกิจไม่ดีหรือไม่</dd></div>
</dl>
<h2 id="grow">ปันผลต่ำแต่โต อาจแซงปันผลสูงที่นิ่ง</h2>
<p>สมมติลงทุน 100 บาทในหุ้นสองตัว ตัวแรกจ่าย 7 บาททุกปี ตัวที่สองเริ่มที่ 4 บาทและเพิ่มปีละ 8% ดูว่าเงินปันผลต่อปีเปลี่ยนไปอย่างไร</p>
<div class="mbar"><div><span>ตัวที่นิ่ง ทุกปี</span><i><u style="width:81%"></u></i><b>7 บาท</b></div>
<div><span>ตัวที่โต วันนี้</span><i><u class="e" style="width:46.3%"></u></i><b>4 บาท</b></div>
<div><span>อีก 5 ปี</span><i><u class="e" style="width:68%"></u></i><b>5.88 บาท</b></div>
<div><span>อีก 10 ปี</span><i><u class="e" style="width:100%"></u></i><b>8.64 บาท</b></div></div>
<p>ตัวที่โตแซงได้เมื่อผ่านไปราว 8 ปี การเติบโตจึงสำคัญพอๆ กับตัวเลขเริ่มต้น แต่ต้องโตได้จริงทุกปี</p>
<h2 id="tax">ภาษีทำให้ได้จริงเท่าไร</h2>
<p>อัตราปันผลในเว็บเป็นตัวเลขก่อนภาษี ถ้าปันผล 100 บาท บุคคลธรรมดาที่อยู่ในไทยจะเหลือหลังหักภาษีตอนจ่ายดังนี้</p>
<div class="mbar wide"><div><span>หุ้นไทย หัก 10%</span><i><u class="e" style="width:90%"></u></i><b>90 บาท</b></div>
<div><span>หุ้นสหรัฐ ยื่น W-8BEN หัก 15%</span><i><u class="p" style="width:85%"></u></i><b>85 บาท</b></div>
<div><span>หุ้นสหรัฐ ไม่ได้ยื่น หัก 30%</span><i><u class="r" style="width:70%"></u></i><b>70 บาท</b></div></div>
<p>W-8BEN คือแบบฟอร์มที่โบรกเกอร์ให้กรอกเพื่อยืนยันว่าเราไม่ใช่ผู้เสียภาษีสหรัฐ เงินจากต่างประเทศอาจต้องเสียภาษีไทยอีกเมื่อนำกลับเข้ามา อ่านต่อที่ <a href="/knowledge/shareholder#g-dividend-dates">วัน XD และภาษี</a> ข้อมูลตรวจเมื่อ 29 ธ.ค. 2569</p>
<h2 id="myth">เรื่องที่มักเข้าใจผิด</h2>
<dl class="gf">
<div><dt>ซื้อก่อนวัน XD แล้วได้ปันผลฟรี</dt><dd>ปกติราคาหุ้นจะปรับลงใกล้เคียงกับเงินปันผลในวันขึ้นเครื่องหมาย เงินที่ได้จึงไม่ใช่กำไรเพิ่ม</dd></div>
<div><dt>ไม่จ่ายปันผลแปลว่าไม่ดี</dt><dd>บางบริษัทเก็บเงินไว้ขยายธุรกิจหรือซื้อหุ้นคืนแทน</dd></div>
</dl>
<p>อ่านต่อเรื่องวันสำคัญของปันผล การซื้อหุ้นคืน และการเพิ่มทุนที่บท <a href="/knowledge/shareholder#g-dps">ปันผลและสิทธิผู้ถือหุ้น</a></p>`,
    },
    {
      slug: 'roe', rank: 'high-roe', label: 'ROE คืออะไร', title: 'ROE คืออะไร สูงแล้วดีเสมอไหม',
      desc: 'ROE คือกำไรสุทธิเทียบส่วนของผู้ถือหุ้น อธิบายวิธีคิด ที่มาของ ROE สูง และกรณีที่หนี้หรือการซื้อหุ้นคืนทำให้ตัวเลขดูดีเกินจริง',
      lead: 'ROE บอกว่าบริษัทสร้างกำไรได้กี่บาทต่อปีจากเงินทุนของผู้ถือหุ้น 100 บาท',
      body: `${stepStrip([['how', 'วิธีคิด', 'กำไรเทียบเงินของเจ้าของ'], ['source', 'มาจากไหน', 'ธุรกิจดีหรือใช้หนี้'], ['growth', 'บอกการเติบโต', 'กำไรที่เก็บไว้ทำงานต่อ'], ['price', 'เทียบกับราคา', 'ROE คู่กับ P/BV'], ['trap', 'ระวังหลอกตา', 'ทุนน้อยและกำไรพิเศษ']], 'หัวข้อในหน้านี้')}
<h2 id="how">วิธีคิด</h2>
<p class="kf">ROE = กำไรสุทธิ ÷ ส่วนของผู้ถือหุ้น × 100</p>
<p>สมมติกำไร 15 ล้านบาท ส่วนของผู้ถือหุ้น 100 ล้านบาท จะได้ 15%</p>
<p>ส่วนของผู้ถือหุ้นคือสินทรัพย์ลบด้วยหนี้สิน เป็นเงินที่เจ้าของลงไปรวมกับกำไรที่เก็บสะสมไว้ในบริษัท ROE จึงตอบว่าผู้บริหารใช้เงินก้อนนี้ได้ผลแค่ไหน</p>
${now('roe', pct, 'ค่ากลาง ROE ของหุ้นที่มีค่าเป็นบวก', 'มี ROE ติดลบหรือไม่มีค่า ROE')}
${spreadHtml(reports, 'ROE เท่าไรถึงเรียกว่าสูง', (r) => { const v = num(r.metrics.roe) ?? num(r.roeFin); return v > 0 ? v : null; }, [['ต่ำกว่า 5%', 0, 5], ['5 ถึง 10%', 5, 10], ['10 ถึง 15%', 10, 15], ['15 ถึง 20%', 15, 20], ['20 ถึง 30%', 20, 30], ['30% ขึ้นไป', 30, 1e9]], ([t, u]) => `หุ้นไทย ${share(t, (v) => v >= 15)}% และหุ้นสหรัฐ ${share(u, (v) => v >= 15)}% ทำ ROE ได้ตั้งแต่ 15% ขึ้นไป นับเฉพาะหุ้นที่ ROE เป็นบวก`)}
<h2>ROE เท่ากัน แต่คุณภาพต่างกันได้</h2>
<p>ROE แยกได้เป็นสามส่วนคูณกัน คือกำไรต่อยอดขาย ความเร็วในการหมุนสินทรัพย์ และการใช้หนี้</p>
<div class="abt"><table>
<thead><tr><th scope="col">ตัวอย่างสมมติ</th><th scope="col">หุ้น ก</th><th scope="col">หุ้น ข</th></tr></thead>
<tbody>
<tr><td>กำไรสุทธิต่อยอดขาย</td><td>10%</td><td>5%</td></tr>
<tr><td>ยอดขายต่อสินทรัพย์</td><td>1 เท่า</td><td>1 เท่า</td></tr>
<tr><td>สินทรัพย์ต่อส่วนทุน</td><td>1.5 เท่า</td><td>3 เท่า</td></tr>
<tr><td>ROE</td><td>15%</td><td>15%</td></tr>
</tbody></table></div>
<p>หุ้น ก ได้ 15% จากธุรกิจที่ทำกำไรดี ส่วนหุ้น ข ได้จากการใช้หนี้มากกว่า ถ้ายอดขายตกหรือดอกเบี้ยขึ้น หุ้น ข จะเจ็บกว่ามาก</p>
<h2 id="source">ROE สูงมาจากไหนได้บ้าง</h2>
<dl class="gf">
<div><dt>กำไรต่อยอดขายสูง</dt><dd>เช่น มีแบรนด์หรือต้นทุนที่ได้เปรียบ</dd></div>
<div><dt>ใช้สินทรัพย์คุ้ม</dt><dd>ขายได้มากโดยไม่ต้องลงทุนเพิ่มมาก</dd></div>
<div><dt>ใช้หนี้มาก</dt><dd>ส่วนทุนเล็กลงเมื่อเทียบกับธุรกิจ ROE จึงสูงขึ้นพร้อมกับความเสี่ยง</dd></div>
</dl>
<h2 id="growth">ROE บอกอะไรเรื่องการเติบโต</h2>
<p>บริษัทที่ไม่เพิ่มทุนและรักษาสัดส่วนหนี้เดิม โตได้ราวเท่ากับ ROE คูณสัดส่วนกำไรที่เก็บไว้ สมมติ ROE 15% จ่ายปันผล 40% เก็บไว้ 60% จะโตได้ราวปีละ 9% ถ้าบริษัทบอกว่าจะโตเร็วกว่านี้มาก ควรถามว่าเงินส่วนที่ขาดมาจากไหน</p>
<h2 id="price">ROE กับราคาหุ้น</h2>
<p>ธุรกิจที่ ROE สูงมักซื้อขายที่ราคาต่อมูลค่าทางบัญชี (P/BV) สูงด้วย เพราะ P/BV เท่ากับ P/E คูณ ROE สมมติ P/E 10 เท่า ROE 15% จะได้ P/BV 1.5 เท่า การเห็น P/BV ต่ำจึงต้องดู ROE คู่กันเสมอ หุ้นที่ P/BV ต่ำเพราะ ROE ต่ำอาจไม่ได้ถูกจริง</p>
<h2 id="trap">เมื่อไรที่ ROE หลอกตา</h2>
<dl class="gf">
<div><dt>ส่วนทุนเหลือน้อย</dt><dd>บริษัทที่ซื้อหุ้นคืนต่อเนื่องหรือเคยขาดทุนสะสมอาจมี ROE เกิน 100% ได้ โดยไม่ได้แปลว่าธุรกิจดีกว่าคนอื่นหลายเท่า</dd></div>
<div><dt>กำไรพิเศษ</dt><dd>การขายสินทรัพย์ครั้งเดียวทำให้ ROE ปีนั้นสูงผิดปกติ</dd></div>
<div><dt>ดูปีเดียว</dt><dd>ธุรกิจที่ขึ้นลงตามรอบควรดูเฉลี่ยอย่างน้อย 5 ปี ในรายงานหุ้นมีตารางงบย้อนหลังให้ดู</dd></div>
</dl>
<h2 id="use">ใช้ ROE ทีละขั้น</h2>
<ol>
<li>ดูย้อนหลังหลายปีว่าสม่ำเสมอหรือแกว่ง</li>
<li>เทียบกับบริษัทในธุรกิจเดียวกัน</li>
<li>ตรวจหนี้ว่า ROE สูงเพราะธุรกิจหรือเพราะกู้</li>
<li>เทียบกับราคา ธุรกิจดีที่ซื้อแพงเกินไปก็ให้ผลตอบแทนต่ำได้</li>
</ol>
<p>อ่านต่อเรื่องอัตรากำไรและ ROIC ที่บท <a href="/knowledge/business#g-roe">ดูว่าธุรกิจดีไหม</a></p>`,
    },
  ];
  return pages.map((p) => ({ ...p, style: ABOUT_CSS, dir: 'info', href: '/info/' + p.slug }));
}

// ── หน้าเกี่ยวกับเรา (หน้าวิธีประเมินอยู่ใน tools/method-page.js) ────────────────────────────────
// ★ เขียนเฉพาะสิ่งที่ระบบทำจริง (README · CLAUDE.md §2 §8 §9) — เปลี่ยนกติกาเมื่อไรต้องแก้ที่นี่ด้วย
const ABOUT_CSS = `
  .doc ol{padding-left:22px;max-width:72ch;margin:0 0 8px}
  .doc li{margin-bottom:6px}
  .abt{overflow-x:auto;margin:6px 0 14px}
  .abt table{border-collapse:collapse;font-size:15.5px;line-height:1.6}
  .abt th,.abt td{text-align:left;vertical-align:top;padding:9px 24px 9px 0;border-bottom:1px solid var(--line-2)}
  .abt th{font-size:14px;font-weight:600;color:var(--muted)}
  .abn{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:14px 0 8px}
  .abn>div{padding:12px 16px;border-radius:14px;background:rgba(21,87,176,.07)}
  .abn dt{font-size:14px;line-height:1.5}
  .abn dd{margin:0;font-size:26px;line-height:1.35;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
  .ab2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0 16px}
  .ab2>div{padding:14px 18px;border-radius:14px;background:rgba(21,87,176,.07)}
  .doc .ab2 ul{margin:6px 0 0;padding-left:20px;font-size:15.5px;line-height:1.7}
  .msteps li>div{height:100%;box-sizing:border-box;padding:14px;border-radius:14px;background:rgba(21,87,176,.07);font-size:14px;line-height:1.5}
  .doc .gcl{padding:0;max-width:none}
  .doc .gcl li{margin:0}
  .doc .gcl a{background:rgba(21,87,176,.07);box-shadow:none}
  .doc .gcl img{display:block;margin-bottom:8px;mix-blend-mode:multiply}
  @media(min-width:561px){.doc .gcl{grid-template-columns:1fr 1fr}.doc .gcl a{position:relative;padding-left:88px}.doc .gcl img{position:absolute;left:18px;top:15px;margin:0}}
  .sprd{width:100%;border-collapse:collapse;margin:8px 0 10px;font-size:15px;line-height:1.4}
  .sprd th{text-align:left;font-weight:500;color:var(--ink-2);padding:6px 16px 6px 0}
  .sprd thead th{font-size:14px;font-weight:600;color:var(--muted)}
  .sprd td{width:36%;padding:6px 16px 6px 0}
  .sprd td span{display:grid;grid-template-columns:1fr 40px;gap:10px;align-items:center}
  .sprd i{display:block;height:16px;border-radius:8px;background:var(--line-2)}
  .sprd u{display:block;height:100%;border-radius:8px}
  .sprd .t{background:#1557b0}.sprd .u{background:#c26a00}
  .sprd b{text-align:right;font-variant-numeric:tabular-nums}
  @media(max-width:720px){.msteps li>div{display:grid;grid-template-columns:28px 1fr;column-gap:12px;padding:10px 14px}}
  @media(max-width:560px){.abn{grid-template-columns:1fr 1fr}.abn>div:first-child{grid-column:1/-1}.ab2{grid-template-columns:1fr}.sprd{font-size:14px}.sprd th,.sprd td{padding-right:8px}.sprd td{width:33%}.sprd td span{grid-template-columns:1fr 34px;gap:6px}.sprd tr>:last-child{padding-right:0}}
`;
function infoPages({ total, th, us, email, cats, themes }) {
  return [
    {
      dir: 'info', slug: 'about', href: '/info/about', label: `เกี่ยวกับ${BRAND}`, title: `เกี่ยวกับ${BRAND}`,
      desc: `${BRAND}รวมรายงานประเมินมูลค่าหุ้นไทยและสหรัฐ ${total} ตัว อ่านที่มาของข้อมูล วิธีทำรายงาน ส่วนที่ใช้ AI และข้อจำกัดที่ควรรู้`,
      lead: 'เว็บรวมรายงานที่ตอบคำถามเดียวกันทุกหน้า: หุ้นตัวนี้ควรมีมูลค่าเท่าไร และราคาตอนนี้ถูกหรือแพง',
      style: ABOUT_CSS, ...ART.hero('about'),
      body: `<dl class="abn"><div><dt>รายงานหุ้น</dt><dd>${total.toLocaleString('en-US')}</dd></div><div><dt><a href="/all/th">หุ้นไทย</a></dt><dd>${th.toLocaleString('en-US')}</dd></div><div><dt><a href="/all/us">หุ้นสหรัฐ</a></dt><dd>${us.toLocaleString('en-US')}</dd></div><div><dt><a href="/all/tags">หมวดธุรกิจ</a></dt><dd>${cats}</dd></div><div><dt><a href="/all/tags">ธีมหุ้น</a></dt><dd>${themes}</dd></div></dl>
<h2>ทำเว็บนี้ขึ้นมาเพื่ออะไร</h2>
<p>ราคาหุ้นหาดูได้ทุกที่ แต่คำถามที่ตอบยากกว่าคือราคานั้นคุ้มกับสิ่งที่ได้หรือไม่ คำตอบต้องอ่านงบหลายปี เลือกวิธีประเมินให้เหมาะกับธุรกิจ แล้วคิดเลขเอง ซึ่งใช้เวลามากถ้าต้องทำทีละตัว</p>
<p>${BRAND}ทำขั้นตอนนั้นไว้ให้ก่อน แล้ววางผลในรูปแบบเดียวกันทุกหน้า คุณจึงเทียบหุ้นไทยกับหุ้นสหรัฐ หรือหุ้นธนาคารกับหุ้นค้าปลีกได้ และเห็นว่าตัวเลขแต่ละตัวมาจากสมมติฐานอะไร อ่านได้ทุกหน้าโดยไม่ต้องสมัครสมาชิก</p>
<h2>เริ่มจากตรงไหนดี</h2>
<ul class="gcl">
<li><a href="/PTT">${ART.icon('site', 'start-stock', 56)}<b>มีหุ้นในใจแล้ว</b>เปิดรายงานของตัวนั้นได้เลย ดูตัวอย่างที่ PTT</a></li>
<li><a href="/rank/th-undervalued">${ART.icon('site', 'start-idea', 56)}<b>อยากได้ไอเดีย</b>ดูหน้าจัดอันดับ เช่น หุ้นไทยที่ราคาต่ำกว่ามูลค่า</a></li>
<li><a href="/all/tags">${ART.icon('site', 'start-group', 56)}<b>สนใจเป็นกลุ่ม</b>เลือกหมวดธุรกิจ แล้วเทียบหุ้นที่ทำธุรกิจคล้ายกัน</a></li>
<li><a href="/info/knowledge">${ART.icon('site', 'start-learn', 56)}<b>ยังอ่านตัวเลขไม่คล่อง</b>คลังความรู้สอนอ่านงบและประเมินหุ้นทีละขั้น</a></li>
</ul>
<h2>อ่านรายงานหนึ่งหน้าอย่างไร</h2>
<ol>
<li><b>ดูสรุปหุ้นด้านบน</b> มีราคาล่าสุด มูลค่าเหมาะสม ส่วนเผื่อความปลอดภัย (MOS) ธุรกิจ ปันผล รายได้และกำไร จุดแข็ง และความเสี่ยงหลัก</li>
<li><b>ดูงบย้อนหลัง</b> ว่ารายได้ กำไร และเงินสดไปทางเดียวกันหรือไม่</li>
<li><b>ดูว่ามูลค่ามาจากวิธีไหน</b> และแต่ละวิธีให้ผลห่างกันแค่ไหน ยิ่งห่างยิ่งแปลว่าไม่แน่นอน</li>
<li><b>อ่านความเสี่ยงและกรณีแย่</b> ก่อนดูกรณีดี แล้วถามตัวเองว่ารับได้ไหมถ้าเกิดขึ้นจริง</li>
<li><b>ลองใส่ราคาของคุณเอง</b> ในเครื่องคิดเลขส่วนเผื่อ ถ้าคุณมองมูลค่าต่างจากเรา ให้เชื่อเหตุผลมากกว่าตัวเลข</li>
</ol>
<h2>รายงานหนึ่งฉบับทำขึ้นอย่างไร</h2>
<ol class="msteps four"><li><div>${ART.icon('site', 'step-gather', 48)}<i>1</i><b>รวบรวมข้อมูล</b><span>งบ คำอธิบายของผู้บริหาร และราคา</span></div></li><li><div>${ART.icon('site', 'step-compare', 48)}<i>2</i><b>เทียบแหล่ง</b><span>ราคาและกำไรอย่างน้อย 2 แหล่ง</span></div></li><li><div>${ART.icon('site', 'step-analyse', 48)}<i>3</i><b>วิเคราะห์</b><span>อย่างน้อย 2 วิธีที่เหมาะกับธุรกิจ</span></div></li><li><div>${ART.icon('site', 'step-check', 48)}<i>4</i><b>ตรวจ</b><span>ตัวเลขขัดกันเองจะไม่ขึ้นเว็บ</span></div></li></ol>
${factList([
  ['แหล่งข้อมูล', 'งบการเงิน ตลาดหลักทรัพย์ และผู้ให้บริการข้อมูล เช่น StockAnalysis.com และ Yahoo Finance แหล่งที่ใช้จริงเขียนไว้ในรายงานแต่ละหน้า'],
  ['ถ้าแหล่งไม่ตรงกัน', 'ราคาที่ต่างกันเกิน 5% ต้องหาแหล่งที่สามก่อนทำต่อ'],
  ['กำไรที่ใช้', 'แยกกำไรปกติออกจากรายการที่เกิดครั้งเดียวก่อนคิดมูลค่า'],
  ['ถ้าผลผิดปกติ', 'เมื่อไม่มีหลักฐานรองรับ รายงานใหม่จะไม่ขึ้นเว็บและหน้าเดิมจะอยู่ต่อ'],
])}
<p>สูตรและเกณฑ์ทั้งหมดอยู่ที่ <a href="/info/method">วิธีประเมินมูลค่า</a></p>
<h2>ใช้ AI ตรงไหน</h2>
<p>เราใช้ AI เขียนบทวิเคราะห์ และบอกไว้ตรงๆ เพื่อให้คุณชั่งน้ำหนักได้ถูก</p>
<div class="ab2"><div><b>AI ทำ</b><ul><li>บทวิเคราะห์ จุดแข็ง และความเสี่ยง</li><li>สมมติฐาน เช่น อัตราเติบโต</li><li>ชื่อรุ่นของ AI อยู่ท้ายรายงานทุกหน้า</li></ul></div><div><b>โปรแกรมทำ ไม่ใช้ AI</b><ul><li>คำนวณมูลค่าเหมาะสมและ MOS จากสูตร</li><li>ดึงราคาปิดรายวัน</li><li>ตรวจว่าตัวเลขในหน้าไม่ขัดกันเอง</li></ul></div></div>
<p>ไม่มีนักวิเคราะห์ที่เป็นคนตรวจทานทีละฉบับ ชุดตรวจจับตัวเลขที่ขัดกันเองได้ แต่ยืนยันแทนงบการเงินของบริษัทไม่ได้</p>
<h2>ข้อมูลใหม่แค่ไหน</h2>
${factList([
  ['ราคา', 'อัปเดตอัตโนมัติทุกวันด้วยราคาปิด ไม่ใช่ราคาระหว่างวัน และอาจช้ากว่าตลาดหลายชั่วโมง'],
  ['MOS', 'เปลี่ยนตามราคาทันที ส่วนมูลค่าเหมาะสมยังคงเดิม'],
  ['บทวิเคราะห์', 'ทำใหม่เมื่อมีงบหรือเหตุการณ์สำคัญ ไม่ได้ทำใหม่ทุกวัน บางหน้าจึงอาจเก่ากว่าข่าวล่าสุด'],
  ['ราคาที่ขยับผิดปกติ', 'ระบบเก็บค่าเดิมไว้ก่อนแล้วส่งเข้าคิวตรวจ เพราะอาจเกิดจากแตกพาร์หรือข้อมูลผิด'],
])}
<p>ให้ดูวันที่วิเคราะห์และวันที่ของราคาในแต่ละหน้าก่อนใช้ ถ้าบริษัทประกาศงบหลังวันที่วิเคราะห์ ให้ถือว่ารายงานนั้นยังไม่ได้นับงบใหม่</p>
<h2>สิ่งที่เว็บนี้ทำไม่ได้</h2>
${factList([
  ['ไม่ทำนายราคา', 'หุ้นที่ราคาต่ำกว่ามูลค่าอาจถูกต่อไปอีกนานหรือลงต่อได้'],
  ['ไม่รู้จักคุณ', 'รายงานไม่ได้คิดถึงเงินที่มี หนี้ ระยะเวลา หรือความเสี่ยงที่คุณรับได้ จึงใช้แทนคำแนะนำส่วนตัวไม่ได้'],
  ['ผิดได้', 'ข้อมูลต้นทางอาจคลาดเคลื่อน AI อาจตีความผิด และมูลค่าเปลี่ยนมากเมื่อสมมติฐานเปลี่ยนเพียงเล็กน้อย'],
])}
<p>ข้อมูลทั้งหมดมีไว้เพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ควรตรวจกับงบการเงินและประกาศของบริษัทก่อนตัดสินใจ</p>
<h2>เราเก็บข้อมูลอะไรของคุณ</h2>
<p>อ่านได้โดยไม่ต้องสมัครสมาชิก ไม่มีโฆษณา และไม่มีคุกกี้ติดตามพฤติกรรม หุ้นที่คุณเก็บอยู่ในเบราว์เซอร์ของคุณ และจะส่งมาที่เราเฉพาะเมื่อซิงก์ด้วย Passkey หรือรหัส sync รายละเอียดอยู่ที่ <a href="/info/privacy">นโยบายความเป็นส่วนตัว</a></p>
<h2>พบข้อผิดพลาดหรืออยากติดต่อ</h2>
<p>ส่งอีเมลมาที่ <a href="mailto:${escAttr(email)}">${esc(email)}</a> ถ้าแจ้งตัวเลขผิด ช่วยบอกชื่อหุ้น ตัวเลขที่คิดว่าผิด และเอกสารที่ใช้อ้างอิง จะช่วยให้ตรวจได้เร็วขึ้น</p>`,
    },
  ];
}

// ── โครงหน้ารวม (all/ rank/ info/) ───────────────────────────────
// p = { href, title, desc, trail, h1, lead(html), body(html), style, type } · shell = { origin, head, footer, ogImage }
function pageHtml(p, sh) {
  const url = sh.origin + p.href, title = p.title.includes(BRAND) ? p.title : `${p.title} | ${BRAND}`;
  const type = p.type || 'CollectionPage';
  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${escAttr(p.desc)}">
<link rel="canonical" href="${url}">
${shareTags({ url, title, desc: p.desc, image: sh.ogImage(p) })}
${ldScript([orgLd(sh.origin), crumbLd(sh.origin, p.trail), { '@type': type, '@id': url, url, name: p.title, description: p.desc, inLanguage: 'th', publisher: { '@id': sh.origin + '/#org' }, ...(p.items && p.dir === 'rank' ? { mainEntity: listLd(sh.origin, p.items) } : {}), ...(p.ld ? p.ld(sh.origin) : {}) }])}
${sh.head}
<style>${PAGE_CSS}${p.style || ''}</style>${p.head || ''}
</head>
<body>
  ${sh.bar ? sh.bar(p.href) : ''}
  <div class="wrap"><main id="main" tabindex="-1">
    <header class="hd${p.hdClass ? ' ' + p.hdClass : ''}">
      <nav class="crumb" aria-label="เส้นทาง">${crumbInner(p.trail)}</nav>${p.hd ? '\n      ' + p.hd : ''}
      <h1>${esc(p.h1)}</h1>
      <p class="lead">${p.lead}</p>
    </header>
${p.body}
    </main>
    ${sh.footer(p.href)}
  </div>
</body>
</html>
`;
}
const PAGE_CSS = `${ART.HEAD_CSS}${ART.BODY_CSS}  .tlist a:hover,.rtab a:hover{color:#1557b0}
  .tlist{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;margin-top:22px}
  .tlist a{display:block;height:100%;background:var(--card);border-radius:16px;padding:14px 18px;box-shadow:var(--shadow);color:var(--ink-2);text-decoration:none;font-size:13.5px;line-height:1.55}
  .tlist b{display:block;color:var(--ink);font-size:15px}
  .tcards,.rtop{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:12px;margin:12px 0 0;padding:0}
  .tcards a{display:flex;flex-direction:column;gap:6px;height:100%;box-sizing:border-box;padding:16px 18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font-size:14px;line-height:1.55;text-decoration:none}
  .tch{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.tch b{color:var(--ink);font-size:16px;line-height:1.45}.tch>i{flex:none;padding:2px 11px;border-radius:99px;background:#e6effc;color:#1557b0;font-style:normal;font-size:14px;font-weight:700}
  .tcards a:hover b,.rtop a:hover .rth b{color:#1557b0}.tcards a:focus-visible,.rtop a:focus-visible,.gfold>summary:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .tcm{margin-top:auto;padding-top:6px;font-size:13.5px}.tcm .tsb{display:flex;gap:2px;height:8px;margin:0 0 6px;border-radius:4px;overflow:hidden}.tcm .tsb i{min-width:3px}.tcm .g2{background:#137333}.tcm .g1{background:#7fbf94}.tcm .o1{background:#e8b06a}.tcm .o2{background:#b85c00}
  .rtop{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:14px}
  .rtop a{display:block;height:100%;box-sizing:border-box;padding:18px 20px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font-size:14px;line-height:1.5;text-decoration:none}
  .rth{display:flex;align-items:center;gap:12px}.rth>i{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#1557b0;color:#fff;font-style:normal;font-size:16px;font-weight:700}.rth>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rth b{display:block;font-size:18px;line-height:1.3;color:var(--ink)}
  .rtv{display:block;margin:12px 0;padding:12px 16px;border-radius:14px;background:#eaf2fd}.rtv b{display:block;font-size:30px;line-height:1.2;color:#1557b0;font-variant-numeric:tabular-nums}
  .rts{display:flex;justify-content:space-between;gap:10px;font-size:13.5px}.rts b{display:block;font-size:15px;color:var(--ink);font-variant-numeric:tabular-nums}
  .rknav{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-top:16px}.rknav a{display:inline-flex;align-items:center;min-height:44px;box-sizing:border-box;padding:6px 15px;border-radius:12px;font-size:15px;font-weight:600;color:#29446a;text-decoration:none;white-space:nowrap}.rkmk{display:flex;padding:3px;border-radius:15px;background:#e0e9f7}.rkch{display:flex;flex-wrap:wrap;gap:8px}.rkch a{background:var(--card);box-shadow:inset 0 0 0 1px #c9d6ea}.rknav a[aria-current]{background:#1557b0;box-shadow:none;color:#fff}.rknav a:focus-visible,.rkgo:focus-visible{outline:3px solid #1557b0;outline-offset:2px}
  .rkgo{display:flex;align-items:center;gap:14px;margin-top:14px;padding:12px 20px;border-radius:18px;background:#e3eefd;color:var(--ink-2);font-size:14.5px;line-height:1.5;text-decoration:none}.rkgo img{mix-blend-mode:multiply}.rkgo b{display:block;font-size:17px;color:#1557b0}.rkgo::after{content:"›";margin-left:auto;font-size:26px;color:#1557b0}
  .hdt .lead a{color:#cfe2ff;text-underline-offset:3px}.hdt .lead a:hover{color:#fff}
  .rk td{padding:7px 14px;font-size:15px;line-height:1.4}.rk th{padding:10px 14px;font-size:13.5px;background:#e7effb;color:#29446a}.rk .rtab button::after{content:" ↕";color:#566580;font-weight:400}.rk .rtab th[aria-sort] button{color:#1557b0}.rk .rtab th[aria-sort=descending] button::after{content:" ▼";color:inherit}.rk .rtab th[aria-sort=ascending] button::after{content:" ▲";color:inherit}
  .rk td a{display:block;max-width:300px;padding:0;line-height:1.4}.rk td a b{display:block;font-size:16.5px}.rk td a span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px}.rk tbody tr:hover{background:#f3f7fe}.rk .up{color:#137333}.rk .dn{color:#b3261e}
  .rk .key{width:120px}.rk .key b{font-size:18px;color:#1557b0}.rk .key i{display:block;height:4px;margin:3px 0 0 auto;border-radius:4px;background:#9dbce8}
  .gfold{margin-top:14px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}.gfold>summary{display:flex;align-items:center;min-height:60px;box-sizing:border-box;padding:12px 20px;cursor:pointer;list-style:none}.gfold>summary::-webkit-details-marker{display:none}
  .gfold>summary::after{content:"";flex:none;width:8px;height:8px;margin:-5px 4px 0 auto;border:solid #1557b0;border-width:0 2px 2px 0;transform:rotate(45deg)}.gfold[open]>summary::after{transform:rotate(-135deg);margin-top:5px}.gfold h2{margin:0}.gfold>summary:hover h2{color:#1557b0}
  .gfold .rwrap{margin-top:4px;box-shadow:none}.gsec.gfold>p{margin:0 20px 6px}.gfold>p a{color:#1557b0}
  @media(max-width:760px){.rtop{grid-template-columns:1fr}.rtop a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 14px;align-items:center;padding:14px 16px}.rtv{margin:0;padding:8px 14px;text-align:right;font-size:13px}.rtv b{font-size:21px}.rts{grid-column:1/-1}}
  .gsec{margin-top:30px}
  .gsec h2{font-size:19px;line-height:1.4;color:var(--ink);margin:0 4px}
  .gsec h2 a{color:inherit;text-decoration:none}
  .gsec h2 a:hover{color:#1557b0}
  .gsec h2 small{font-size:13px;font-weight:500;color:var(--muted);margin-left:6px}
  .gsec>p{margin:4px 4px 0;font-size:14px;line-height:1.6;color:var(--ink-2);max-width:80ch}
  .gsec .tlist{margin-top:12px}
  .rnote a{color:#1557b0}
  .rnote{margin:18px 4px 0;font-size:14px;line-height:1.7;color:var(--ink-2);max-width:80ch}
  .lfind{margin-top:20px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:16px 22px}
  .lfind label{display:block;font-size:14px;font-weight:600;color:var(--ink)}
  .lfind input{width:100%;box-sizing:border-box;margin-top:6px;padding:11px 16px;font:inherit;font-size:16px;color:var(--ink);background:transparent;border:1px solid #8a94a3;border-radius:12px}
  .lfind input:focus-visible,.rtab button:focus-visible{outline:2px solid #1557b0;outline-offset:1px}
  .lfind p{margin:6px 0 0;font-size:14px;color:var(--ink-2)}
  .lfind p:empty{display:none}
  .jump{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:12px;font-size:14px;line-height:1.5}
  .jump img{vertical-align:-6px;margin-right:5px;mix-blend-mode:multiply}
  .jump a{color:#1557b0;text-decoration:none;padding:4px 0}
  .jump a:hover{text-decoration:underline}
  .gsec{scroll-margin-top:14px}
  .gsec[hidden],.tlist li[hidden],.rtab tr[hidden]{display:none}
  .rtab button{all:unset;cursor:pointer;color:inherit;white-space:nowrap}
  .rtab button:hover{color:#1557b0}
  .rtab th[aria-sort] button{color:var(--ink)}
  .rtab th[aria-sort=descending] button::after{content:" ▼";font-size:10px}
  .rtab th[aria-sort=ascending] button::after{content:" ▲";font-size:10px}
  .jump[hidden]{display:none}
  .rwrap{margin-top:14px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);overflow-x:auto}
  .odd{display:block;width:max-content;margin-top:3px;padding:1px 8px;border-radius:99px;background:#fff1d6;color:#8a3d05;font-style:normal;font-size:12.5px;font-weight:600;line-height:1.5}.oddn{margin:10px 6px 0;font-size:14px;line-height:1.7;color:var(--muted)}
  .rtab{width:100%;border-collapse:collapse;font-size:14px}
  .rtab th,.rtab td{padding:11px 12px;text-align:left;border-bottom:1px solid var(--line)}
  .rtab th{font-size:12.5px;color:var(--muted);white-space:nowrap}
  .rtab .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .rtab th.on{color:var(--ink)}
  .slist td:first-child{min-width:170px}
  .gsec .slist{margin-top:12px}
  /* จอมือถือ: หนึ่งหุ้นต่อหนึ่งบล็อก ชื่อเต็มแถว ตัวเลขพร้อมป้ายอยู่ข้างล่าง ไม่ต้องเลื่อนข้าง */
  @media(max-width:640px){
    .rtab,.rtab tbody{display:block}
    .rtab tr{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 8px;padding:11px 16px;border-bottom:1px solid var(--line)}
    .rtab td{display:block;padding:0;border:0;min-width:0!important}
    .rtab .num{text-align:left;font-size:14px;line-height:1.4}
    .rtab td.num::before{display:block;font-size:12px;color:var(--muted)}
    .rtab td a{display:block;font-size:15px;line-height:1.5;padding:2px 0}
    .slist tbody tr{grid-template-columns:1.25fr 1.25fr 1.1fr .9fr .9fr;gap:4px 6px}
    .slist td:first-child{grid-column:1/-1}
    .slist td:nth-child(2)::before{content:"ราคา"}.slist td:nth-child(3)::before{content:"มูลค่า"}.slist td:nth-child(4)::before{content:"MOS"}.slist td:nth-child(5)::before{content:"P/E"}.slist td:nth-child(6)::before{content:"ปันผล"}
    :is(.slist,.rk) thead{display:block}
    :is(.slist,.rk) thead tr{display:flex;flex-wrap:wrap;gap:8px;padding:14px 16px}
    :is(.slist,.rk) thead tr::before{content:"เรียงตาม";width:100%;font-size:13px;color:var(--muted)}
    :is(.slist,.rk) th{display:block;padding:0;border:0}
    :is(.slist,.rk) th button{display:block;padding:9px 13px;border:1px solid var(--line-2);border-radius:99px;font-size:14px;line-height:1.4;color:var(--ink-2)}
    :is(.slist,.rk) th[aria-sort] button{background:#1557b0!important;color:#fff!important;border-color:#1557b0}
    .rk th{background:none}.rk th button{background:#fff}.rk tbody tr{grid-template-columns:repeat(3,minmax(0,1fr)) repeat(2,minmax(0,1.2fr));gap:6px;padding:12px 16px}.rk td:first-child{grid-column:1/5}.rk td.key{grid-column:5;grid-row:1;text-align:right;width:auto}.rk td.key b{font-size:20px}.rk td.num:not(.key)::before{content:attr(data-l)}.rk td.num:not(.key){font-size:13.5px;white-space:nowrap}.rtop{display:none}.rkgo{padding:12px 14px}.rkmk{width:100%}.rkmk a{flex:1;justify-content:center}.rknav a{font-size:14.5px;padding:6px 12px}
  }
  @media(max-width:360px){.rtab tr{padding:11px 12px}.rtab .num{font-size:13px}}
  @media(max-width:760px){.jump{gap:0 18px}.jump a{padding:10px 0}.gsec h2 a{display:inline-block;padding:6px 0}:where(.doc li)>a:only-child{display:inline-block;padding:6px 0}}
  .rtab a{color:var(--ink-2);text-decoration:none}
  .rtab a b{color:var(--ink)}
  .doc{margin-top:22px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:10px max(30px,calc(50% - 350px)) 26px;font-size:16px;line-height:1.8;color:var(--ink-2)}
  .doc h2{font-size:19px;color:var(--ink);margin:22px 0 6px}
  .doc p,.doc ul{max-width:72ch;margin:0 0 8px}
  .doc ul{padding-left:22px}
  .doc a{color:#1557b0}
  @media(max-width:480px){.doc{padding:6px 20px 20px}}
`;

module.exports = { PAGE_CSS, listGroups, ranksOf, peerVal, finMarks, THIN, rankNav, plainName, pageHtml, money, BRAND, TAG_INDEX_MIN, RANK_SIZE, shortName, stockLabel, reportTitle, reportDesc, clip, ldScript, orgLd, crumbLd, reportLd, crumbInner, tagSummary, tagSummaryHtml, tagTitle, tagDesc, width, TITLE_MAX, DESC_MAX, shareTags, listLd, peerTable, peerLine, rankPages, rankTable, rankTop, themeCards, growthOf, infoPages, ABOUT_CSS, listTable, learnPages, findBox, LIST_JS, SORT_JS, THEME_JS };
