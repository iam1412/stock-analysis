'use strict';

/**
 * site-pages.js — ข้อความและโครงของหน้าที่ไม่ใช่รายงาน + ข้อมูลที่ Google อ่าน (title/description/JSON-LD)
 *
 * pure function ทั้งไฟล์ (ไม่อ่าน/เขียนไฟล์) — build.js เป็นคนส่งข้อมูลเข้าและเขียนลง dist/
 * หน้าทั้งหมดอยู่ในโฟลเดอร์ย่อย (all/ group/ rank/ info/ tag/) ห้ามวางราก dist เพราะ check-site มองรากเป็น "รายงาน"
 */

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
// "หุ้น PTT ปตท." — ชื่อที่ขึ้นต้นด้วยชื่อย่ออยู่แล้ว ("MFEC PCL") ไม่ใส่ซ้ำ
function stockLabel(r) {
  const n = shortName(r.name, r.symbol);
  return n.toUpperCase() === r.symbol || n.toUpperCase().startsWith(r.symbol + ' ') ? n : `${r.symbol} ${n}`;
}

// ความกว้างที่ตาเห็น: สระบน/ล่างและวรรณยุกต์ไทยไม่กินที่ — ใช้ .length จะตัดข้อความไทยสั้นเกินจริง
const width = (t) => String(t).replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
const TITLE_MAX = 60, DESC_MAX = 155;
const LEGAL_PRE = /^(\S+ )(?:บมจ\.\s*|บริษัท\s+)/;
const LEGAL_SUF = /(?:\s+จำกัด(?:\s*\(มหาชน\))?|,?\s+(?:Public Company Limited|PCL|Incorporated|Inc\.?|Corporation|Corp\.?|Limited|Ltd\.?|plc|N\.V\.|S\.A\.))$/i;

// ── title / description ของรายงาน ─────────────────────────────────
// หุ้นที่มีดีลค้าง หน้ารายงานไม่แสดง MOS/จุดซื้อ ⇒ title ห้ามสัญญาไว้
// ชื่อยาวเกินที่ Google แสดง → ลองตัดวงเล็บ แล้วตัดคำนิติบุคคล ก่อนที่ "มูลค่าเหมาะสม" จะโดนตัดทิ้งแทน
function reportTitle(r) {
  const tail = `: ${r.deal ? 'ดีลซื้อกิจการและข้อมูลล่าสุด' : 'มูลค่าเหมาะสม จุดเข้าซื้อ'} | ${BRAND}`;
  const full = stockLabel(r), noParen = full.replace(/\s*\([^()]*\)\s*$/, '');
  const noLegal = noParen.replace(LEGAL_PRE, '$1').replace(LEGAL_SUF, '').trim();
  const pick = [full, noParen, noLegal].find((l) => width(l) <= TITLE_MAX - width('หุ้น ' + tail));
  return `หุ้น ${pick || (noLegal.length > r.symbol.length ? noLegal : full)}${tail}`;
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
// การ์ดแชร์ของหน้ารวมทุกแบบ (หน้ารายงานมีชุดของตัวเองใน build.js)
const shareTags = ({ url, title, desc, image }) => [
  '<meta property="og:type" content="website">', `<meta property="og:site_name" content="${BRAND}">`, '<meta property="og:locale" content="th_TH">',
  `<meta property="og:url" content="${escAttr(url)}">`, `<meta property="og:title" content="${escAttr(title)}">`, `<meta property="og:description" content="${escAttr(desc)}">`,
  `<meta property="og:image" content="${escAttr(image)}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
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
      mainEntityOfPage: url, image, dateModified: r.updated, author: { '@id': origin + '/#org' }, publisher: { '@id': origin + '/#org' },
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
  const pes = m.map((x) => num(x.pe)).filter((v) => v != null && v > 0);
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
  let out = desc;
  bits.forEach((b, i) => { const n = out + (i ? ' ' : ' — ') + b; if (!i || width(n) <= DESC_MAX) out = n; });
  return out;
}
function tagSummaryHtml(rs) {
  const s = tagSummary(rs), li = [];
  li.push(`รายงาน ${s.n} ตัว` + (s.th && s.us ? ` เป็นหุ้นไทย ${s.th} ตัว หุ้นสหรัฐ ${s.us} ตัว` : s.th ? ' เป็นหุ้นไทยทั้งหมด' : s.us ? ' เป็นหุ้นสหรัฐทั้งหมด' : ''));
  if (s.pe != null) li.push(`P/E ค่ากลาง <b>${r2(s.pe)} เท่า</b> จาก ${s.peN} ตัวที่มีกำไร`);
  if (s.yield != null) li.push(`อัตราปันผลค่ากลาง <b>${pct(s.yield)}</b> จาก ${s.yieldN} ตัวที่จ่ายปันผล`);
  if (s.mosN) li.push(`ราคาต่ำกว่ามูลค่าเหมาะสม <b>${s.under} จาก ${s.mosN} ตัว</b>` +
    (s.top.length ? ` ส่วนเผื่อ (MOS) สูงสุด: ${s.top.map((t) => `<a href="${symHref(t.symbol)}">${esc(t.symbol)}</a> ${pct(t.mos)}`).join(', ')}` : ''));
  return `<section class="tsum" aria-label="ภาพรวมกลุ่ม"><h2>ภาพรวมกลุ่ม</h2><ul>${li.map((x) => `<li>${x}</li>`).join('')}</ul></section>`;
}

// ── ท้ายรายงาน: เทียบกับหุ้นธีมเดียวกัน + ตอบสั้น ─────────────────────
// ตัวเลขทุกตัวมาจากข้อมูลชุดเดียวกับรายงานและการ์ด (metrics/quote) ไม่มีเลขที่พิมพ์เอง ⇒ ราคาอัปเดตเมื่อไรก็ขยับตาม
const peerVal = (x, k) => { const v = num((x.metrics || {})[k]); return v == null && k === 'roe' ? num(x.roeFin) : k === 'pe' && v <= 0 ? null : v; };
const PEER_COLS = [['pe', 'P/E', r2], ['dividendYield', 'ปันผล', pct], ['roe', 'ROE', (v) => pct(Math.round(v * 10) / 10)], ['mos', 'MOS', pct]];
function peerTable(r, peers) {
  // ช่องที่ว่างเกินครึ่งตารางไม่ช่วยเทียบ — ซ่อนทั้งคอลัมน์
  const all = [r, ...peers], cols = PEER_COLS.filter(([k]) => all.filter((x) => peerVal(x, k) != null).length * 2 >= all.length);
  const row = (x, self) => `<tr${self ? ' class="me"' : ''}><td>${self ? `<b>${esc(x.symbol)}</b> ${esc(shortName(x.name, x.symbol))}` : `<a href="${symHref(x.symbol)}"><b>${esc(x.symbol)}</b> ${esc(shortName(x.name, x.symbol))}</a>`}</td>` +
    cols.map(([k, , f]) => { const v = peerVal(x, k); return `<td>${v == null ? '—' : f(v)}</td>`; }).join('') + '</tr>';
  return `<div class="ptw"><table class="ptab"><thead><tr><th>หุ้น</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${row(r, true)}${peers.map((p) => row(p)).join('')}</tbody></table></div>`;
}
// theme = { label, href, members:[r] } ธีมหลักของหุ้น · ต้องมีหุ้นอื่นที่มีกำไรอย่างน้อย 3 ตัว ค่ากลางจึงมีความหมาย (ไม่นับตัวเอง)
function peerLine(r, theme) {
  const pe = num((r.metrics || {}).pe), pes = theme ? theme.members.filter((x) => x.symbol !== r.symbol).map((x) => num((x.metrics || {}).pe)).filter((v) => v != null && v > 0) : [];
  if (pes.length < 3) return '';
  const mid = median(pes), of = `ค่ากลางของหุ้นอื่นในธีม<a href="${escAttr(theme.href)}">${esc(theme.label)}</a> ที่ ${r2(mid)} เท่า (${pes.length} ตัวที่มีกำไร)`;
  if (pe == null || pe <= 0) return `${esc(r.symbol)} ไม่มีค่า P/E ที่ใช้เทียบได้ ส่วน${of}`;
  const d = pe / mid - 1;
  return `P/E ของ ${esc(r.symbol)} อยู่ที่ ${r2(pe)} เท่า ${Math.abs(d) < 0.05 ? 'ใกล้เคียง' : d < 0 ? 'ต่ำกว่า' : 'สูงกว่า'}${of}`;
}
// zones = { m20, m30 } ข้อความราคาจากหน้ารายงานเอง (มูลค่าก่อนปัดเศษ) — คูณจากค่าที่ปัดแล้วต่างกันได้ 0.01
function quickAnswers(r, zones) {
  const q = r.quote || {}, m = r.metrics || {}, p = num(q.price), fv = num(q.fairValue), mos = num(m.mos), y = num(m.dividendYield), out = [], S = r.symbol;
  if (r.deal) return out; // มีดีลค้าง: ราคาขึ้นกับเงื่อนไขดีล รายงานซ่อนมูลค่าไว้ ห้ามพูดแทน
  const M = (v) => money(v, q.currency);
  if (p != null && fv > 0 && mos != null) {
    out.push([`หุ้น ${S} มูลค่าเหมาะสมเท่าไร`, `รายงานนี้ประเมินไว้ที่ ${M(fv)} ต่อหุ้น เทียบกับราคาล่าสุดในรายงาน ${M(p)} ราคาจึง${mos === 0 ? 'ใกล้เคียงมูลค่า' : `${mos > 0 ? 'ต่ำกว่า' : 'สูงกว่า'}มูลค่า ${r2(Math.abs(mos))}%`}`]);
    const a = fv * 0.8, b = fv * 0.7, z = zones || { m20: M(a), m30: M(b) };
    out.push([`หุ้น ${S} ราคาเท่าไรจึงมีส่วนเผื่อความปลอดภัย`, `ส่วนเผื่อ (MOS) 20% คือราคาไม่เกิน ${z.m20} และ 30% คือไม่เกิน ${z.m30} ราคาตอนนี้${p <= b ? 'อยู่ในระดับ 30% แล้ว' : p <= a ? 'อยู่ในระดับ 20% แล้ว' : 'ยังสูงกว่าทั้งสองระดับ'} ตัวเลขนี้เป็นระดับอ้างอิงจากสูตร ไม่ใช่คำแนะนำให้ซื้อ`]);
  }
  // 0% แยกไม่ออกว่า "ไม่จ่าย" หรือ "รายงานไม่ได้ระบุ" ⇒ ไม่ตอบ
  if (y > 0) out.push([`หุ้น ${S} ปันผลเท่าไร`, `อัตราปันผลย้อนหลัง ${pct(y)} เทียบราคาล่าสุดในรายงาน ปันผลในอนาคตอาจเปลี่ยนตามกำไรและมติบริษัท`]);
  return out;
}
const qaHtml = (r, zones) => { const l = quickAnswers(r, zones); return l.length ? `<h2>ตอบสั้น ๆ เรื่องหุ้น ${esc(r.symbol)}</h2>${l.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}` : ''; };

// ── หน้าจัดอันดับ ─────────────────────────────────────────────────
const MK = { TH: { slug: 'th', name: 'หุ้นไทย' }, US: { slug: 'us', name: 'หุ้นสหรัฐ' } };
const RANKS = [
  {
    key: 'dividend', metric: 'dividendYield', min: 0,
    title: (mk, n) => `${mk}ปันผลสูง ${n} ตัว`, short: (mk) => `${mk}ปันผลสูง`,
    lead: 'เรียงตามอัตราปันผลย้อนหลังเทียบราคาล่าสุดในรายงาน',
    note: 'อัตราปันผลสูงอาจเกิดจากราคาที่ลดลงแรงหรือปันผลที่ไม่จ่ายซ้ำ ควรดูกำไรและความสม่ำเสมอของปันผลในรายงานก่อนเสมอ',
  },
  {
    key: 'undervalued', metric: 'mos', min: 0,
    title: (mk, n) => `${mk}ราคาต่ำกว่ามูลค่าเหมาะสม ${n} ตัว (MOS สูงสุด)`, short: (mk) => `${mk}ต่ำกว่ามูลค่า`,
    lead: 'เรียงตามส่วนเผื่อความปลอดภัย (MOS) ที่คำนวณจากมูลค่าเหมาะสมในรายงาน',
    note: 'MOS สูงแปลว่าราคาต่ำกว่ามูลค่าที่เราประเมินมาก ไม่ได้แปลว่าราคาจะขึ้น ตัวเลขขึ้นกับสมมติฐาน และหุ้นที่ถูกมากมักมีความเสี่ยงเฉพาะตัว',
  },
  {
    key: 'low-pe', metric: 'pe', min: 0, asc: true,
    title: (mk, n) => `${mk} P/E ต่ำ ${n} ตัว`, short: (mk) => `${mk} P/E ต่ำ`,
    lead: 'เรียงจากราคาต่อกำไร (P/E) น้อยไปมาก เฉพาะบริษัทที่มีกำไร',
    note: 'P/E ต่ำอาจมาจากกำไรพิเศษครั้งเดียวหรือกำไรช่วงบนของรอบธุรกิจ ซึ่งอาจลดลงในปีถัดไป ควรดูที่มาของกำไรและ MOS ในรายงานควบคู่กัน',
  },
  {
    key: 'high-roe', metric: 'roe', min: 0,
    title: (mk, n) => `${mk} ROE สูง ${n} ตัว`, short: (mk) => `${mk} ROE สูง`,
    lead: 'เรียงตามผลตอบแทนต่อส่วนผู้ถือหุ้น (ROE) จากมากไปน้อย',
    note: 'ROE สูงมากอาจเกิดจากส่วนทุนที่เหลือน้อย เพราะซื้อหุ้นคืนหรือมีหนี้มาก ไม่ได้มาจากธุรกิจที่ดีเสมอไป ควรดูระดับหนี้ในรายงานด้วย',
  },
];
function rankPages(reports) {
  const out = [];
  for (const d of RANKS) for (const mk of Object.keys(MK)) {
    const items = reports.filter((r) => !r.deal && r.metrics && r.metrics.market === mk && num(r.metrics[d.metric]) != null && r.metrics[d.metric] > d.min)
      .sort((a, b) => ((d.asc ? -1 : 1) * (b.metrics[d.metric] - a.metrics[d.metric])) || (a.symbol < b.symbol ? -1 : 1)).slice(0, RANK_SIZE);
    if (items.length < 5) continue;
    out.push({ dir: 'rank', slug: `${MK[mk].slug}-${d.key}`, href: `/rank/${MK[mk].slug}-${d.key}`, label: d.short(MK[mk].name), title: d.title(MK[mk].name, items.length), lead: d.lead, note: d.note, metric: d.metric, items });
  }
  return out;
}
function rankTable(p) {
  const cell = (v, f) => `<td class="num">${v == null ? '—' : f(v)}</td>`;
  const on = (k) => (p.metric === k ? ' class="num on"' : ' class="num"');
  return `<div class="rwrap"><table class="rtab"><thead><tr><th>#</th><th>หุ้น</th><th${on('dividendYield')}>ปันผล</th><th${on('mos')}>MOS</th><th${on('pe')}>P/E</th><th${on('roe')}>ROE</th><th class="num">ราคา</th><th class="num">มูลค่าเหมาะสม</th></tr></thead><tbody>\n` +
    p.items.map((r, i) => {
      const m = r.metrics, q = r.quote || {};
      return `<tr><td>${i + 1}</td><td><a href="${symHref(r.symbol)}"><b>${esc(r.symbol)}</b> ${esc(shortName(r.name, r.symbol))}</a></td>` +
        cell(num(m.dividendYield), pct) + cell(num(m.mos), pct) + cell(num(m.pe), r2) + cell(num(m.roe), pct) +
        cell(num(q.price), (v) => esc(money(v, q.currency))) + cell(num(q.fairValue), (v) => esc(money(v, q.currency))) + '</tr>';
    }).join('\n') + '\n</tbody></table></div>';
}

// ตารางรายชื่อหุ้น (หน้า /all/<ตลาด> และหน้าหมวด) · หุ้นมีดีลค้างไม่แสดงมูลค่า/MOS เหมือนในรายงาน
function listTable(rs) {
  const td = (v, f) => `<td class="num">${v == null ? '—' : f(v)}</td>`;
  return `<div class="rwrap slist"><table class="rtab"><thead><tr><th>หุ้น</th><th class="num">ราคา</th><th class="num">มูลค่าเหมาะสม</th><th class="num">MOS</th><th class="num">P/E</th><th class="num">ปันผล</th></tr></thead><tbody>\n` +
    rs.map((r) => {
      const m = r.metrics || {}, q = r.quote || {}, pe = num(m.pe), M = (v) => esc(money(v, q.currency));
      return `<tr><td><a href="${symHref(r.symbol)}"><b>${esc(r.symbol)}</b> ${esc(shortName(r.name, r.symbol))}</a></td>` +
        td(num(q.price), M) + td(r.deal ? null : num(q.fairValue), M) + td(r.deal ? null : num(m.mos), pct) + td(pe > 0 ? pe : null, r2) + td(num(m.dividendYield), pct) + '</tr>';
    }).join('\n') + '\n</tbody></table></div>';
}

// ── หน้าอธิบายพื้นฐาน 4 เรื่อง ───────────────────────────────────────
// ความรู้ทั่วไป + ค่ากลางจริงจากรายงานในเว็บ (คำนวณตอน build) — ตัวอย่างสมมติเขียนกำกับว่า "สมมติ" ทุกที่
function learnPages(reports) {
  const mid = (k, mk, all) => { const a = reports.filter((r) => !r.deal && r.metrics && r.metrics.market === mk).map((r) => num(r.metrics[k])).filter((v) => v != null && (all || v > 0)); return a.length >= 5 ? { v: median(a), n: a.length } : null; };
  const now = (k, f, what, all) => {
    const t = mid(k, 'TH', all), u = mid(k, 'US', all), bits = [t && `หุ้นไทย <b>${f(t.v)}</b> (${t.n} ตัว)`, u && `หุ้นสหรัฐ <b>${f(u.v)}</b> (${u.n} ตัว)`].filter(Boolean);
    return bits.length ? `<h2>ค่ากลางในเว็บตอนนี้</h2>\n<p>${what}: ${bits.join(' และ')} นับเฉพาะหุ้นที่มีรายงานในเว็บ จึงไม่ใช่ค่ากลางของทั้งตลาด</p>` : '';
  };
  const x = (v) => r2(v) + ' เท่า';
  const pages = [
    {
      slug: 'pe', rank: 'low-pe', label: 'P/E คืออะไร', title: 'P/E คืออะไร ดูอย่างไรว่าหุ้นถูกหรือแพง',
      desc: 'P/E คือราคาหุ้นเทียบกำไรต่อหุ้น อธิบายวิธีคิด วิธีเทียบ และกรณีที่ P/E ต่ำหลอกตา พร้อมค่ากลางของหุ้นไทยและหุ้นสหรัฐในเว็บ',
      lead: 'P/E บอกว่าเราจ่ายกี่บาทเพื่อกำไร 1 บาทต่อปีของบริษัท',
      body: `<h2>วิธีคิด</h2>
<p><b>P/E = ราคาหุ้น ÷ กำไรต่อหุ้น (EPS)</b> สมมติราคา 50 บาท กำไรต่อหุ้น 5 บาท จะได้ P/E 10 เท่า</p>
${now('pe', x, 'ค่ากลาง P/E ของบริษัทที่มีกำไร')}
<h2>เทียบกับอะไรดี</h2>
<ul>
<li><b>อดีตของบริษัทเอง</b> เทียบกับค่ากลางหลายปี ช่วยบอกว่าตลาดให้ราคาสูงกว่าปกติหรือไม่</li>
<li><b>บริษัทในธุรกิจเดียวกัน</b> ธุรกิจที่โตเร็วมักมี P/E สูงกว่าธุรกิจที่โตช้า จึงไม่ควรเทียบข้ามธุรกิจ</li>
</ul>
<h2>เมื่อไรที่ P/E หลอกตา</h2>
<ul>
<li>กำไรปีนั้นมีรายการพิเศษ เช่น ขายสินทรัพย์ ทำให้ P/E ต่ำชั่วคราว</li>
<li>ธุรกิจขึ้นลงตามรอบ P/E มักต่ำตอนกำไรสูงสุด ซึ่งอาจเป็นช่วงที่กำไรกำลังจะลดลง</li>
<li>บริษัทขาดทุนไม่มี P/E ให้ใช้ ต้องดูตัวเลขอื่น เช่น ยอดขายหรือมูลค่าทางบัญชี</li>
</ul>`,
    },
    {
      slug: 'mos', rank: 'undervalued', label: 'MOS คืออะไร', title: 'MOS (Margin of Safety) คืออะไร คิดอย่างไร',
      desc: 'MOS หรือส่วนเผื่อความปลอดภัย คือส่วนที่ราคาต่ำกว่ามูลค่าเหมาะสม อธิบายวิธีคิด วิธีอ่านค่าบวกและลบ และข้อจำกัด',
      lead: 'MOS บอกว่าราคาต่ำกว่ามูลค่าที่ประเมินไว้กี่เปอร์เซ็นต์ เผื่อไว้ในกรณีที่เราประเมินผิด',
      body: `<h2>วิธีคิด</h2>
<p><b>MOS = 1 − (ราคา ÷ มูลค่าเหมาะสม)</b> สมมติมูลค่าเหมาะสม 100 บาท ราคา 75 บาท จะได้ MOS 25%</p>
<h2>อ่านค่าอย่างไร</h2>
<ul>
<li><b>ค่าบวก</b> ราคาต่ำกว่ามูลค่าที่ประเมิน ยิ่งมากยิ่งเผื่อความผิดพลาดได้มาก</li>
<li><b>ใกล้ 0%</b> ราคาใกล้เคียงมูลค่า แทบไม่มีส่วนเผื่อ</li>
<li><b>ค่าลบ</b> ราคาสูงกว่ามูลค่าที่ประเมิน</li>
</ul>
${now('mos', pct, 'ค่ากลาง MOS ของหุ้นที่มีมูลค่าเหมาะสม', true)}
<h2>หาราคาที่ให้ส่วนเผื่อที่ต้องการ</h2>
<p>คูณมูลค่าเหมาะสมด้วย (1 − ส่วนเผื่อ) สมมติมูลค่า 100 บาท ต้องการส่วนเผื่อ 30% คือราคาไม่เกิน 70 บาท ในรายงานแต่ละหน้ามีเครื่องคิดเลขให้ลองใส่ราคาเอง</p>
<h2>ข้อจำกัด</h2>
<p>MOS แม่นเท่ากับมูลค่าเหมาะสมที่ใช้คำนวณ ถ้าสมมติฐานเรื่องกำไรหรือการเติบโตผิด MOS ก็ผิดตาม ค่าบวกสูงจึงไม่ได้แปลว่าราคาจะขึ้น อ่านที่มาของมูลค่าได้ที่ <a href="/info/method">วิธีประเมินมูลค่า</a></p>`,
    },
    {
      slug: 'dividend-yield', rank: 'dividend', label: 'อัตราปันผลคืออะไร', title: 'อัตราปันผล (Dividend Yield) คืออะไร สูงแค่ไหนจึงน่าระวัง',
      desc: 'อัตราปันผลคือเงินปันผลต่อหุ้นเทียบราคา อธิบายวิธีคิด วิธีดูว่าปันผลจ่ายต่อได้ไหม และเหตุที่ปันผลสูงอาจเป็นสัญญาณเตือน',
      lead: 'อัตราปันผลบอกว่าเงินปันผลใน 1 ปีคิดเป็นกี่เปอร์เซ็นต์ของราคาหุ้น',
      body: `<h2>วิธีคิด</h2>
<p><b>อัตราปันผล = เงินปันผลต่อหุ้นใน 1 ปี ÷ ราคาหุ้น × 100</b> สมมติปันผล 2 บาท ราคา 40 บาท จะได้ 5%</p>
${now('dividendYield', pct, 'ค่ากลางของหุ้นที่จ่ายปันผล')}
<h2>ทำไมปันผลสูงต้องระวัง</h2>
<ul>
<li>ราคาที่ลดลงแรงทำให้อัตราปันผลดูสูงขึ้นเอง ทั้งที่ธุรกิจอาจแย่ลง</li>
<li>ปันผลพิเศษครั้งเดียวไม่ได้เกิดซ้ำทุกปี</li>
<li>อัตราที่เห็นมาจากปันผลที่จ่ายไปแล้ว ไม่ใช่คำสัญญาของปีหน้า</li>
</ul>
<h2>ดูอะไรประกอบ</h2>
<ul>
<li><b>ปันผลเทียบกำไร</b> ถ้าจ่ายมากกว่ากำไรต่อเนื่อง มักจ่ายระดับเดิมต่อได้ยาก</li>
<li><b>กระแสเงินสด</b> ปันผลจ่ายด้วยเงินสด ไม่ใช่กำไรทางบัญชี</li>
<li><b>ประวัติการจ่าย</b> จ่ายสม่ำเสมอผ่านปีที่ธุรกิจไม่ดีหรือไม่</li>
</ul>`,
    },
    {
      slug: 'roe', rank: 'high-roe', label: 'ROE คืออะไร', title: 'ROE คืออะไร สูงแล้วดีเสมอไหม',
      desc: 'ROE คือกำไรสุทธิเทียบส่วนของผู้ถือหุ้น อธิบายวิธีคิด ที่มาของ ROE สูง และกรณีที่หนี้หรือการซื้อหุ้นคืนทำให้ตัวเลขดูดีเกินจริง',
      lead: 'ROE บอกว่าบริษัทสร้างกำไรได้กี่บาทต่อปีจากเงินทุนของผู้ถือหุ้น 100 บาท',
      body: `<h2>วิธีคิด</h2>
<p><b>ROE = กำไรสุทธิ ÷ ส่วนของผู้ถือหุ้น × 100</b> สมมติกำไร 15 ล้านบาท ส่วนของผู้ถือหุ้น 100 ล้านบาท จะได้ 15%</p>
${now('roe', pct, 'ค่ากลาง ROE ของหุ้นที่มีค่าเป็นบวก')}
<h2>ROE สูงมาจากไหนได้บ้าง</h2>
<ul>
<li><b>กำไรต่อยอดขายสูง</b> เช่น มีแบรนด์หรือต้นทุนที่ได้เปรียบ</li>
<li><b>ใช้สินทรัพย์คุ้ม</b> ขายได้มากโดยไม่ต้องลงทุนเพิ่มมาก</li>
<li><b>ใช้หนี้มาก</b> ส่วนทุนเล็กลงเมื่อเทียบกับธุรกิจ ROE จึงสูงขึ้นพร้อมกับความเสี่ยง</li>
</ul>
<h2>เมื่อไรที่ ROE หลอกตา</h2>
<p>บริษัทที่ซื้อหุ้นคืนต่อเนื่องหรือเคยขาดทุนสะสมอาจเหลือส่วนทุนน้อยมาก ROE จึงสูงเกิน 100% ได้ ควรดูหนี้และเทียบกับบริษัทในธุรกิจเดียวกัน</p>`,
    },
  ];
  return pages.map((p) => ({ ...p, dir: 'info', href: '/info/' + p.slug }));
}

// ── หน้าเกี่ยวกับเรา / วิธีประเมิน ────────────────────────────────
// ★ เขียนเฉพาะสิ่งที่ระบบทำจริง (README · CLAUDE.md §2 §8 §9) — เปลี่ยนกติกาเมื่อไรต้องแก้ที่นี่ด้วย
const ABOUT_CSS = `
  .doc ol{padding-left:22px;max-width:72ch;margin:0 0 8px}
  .doc li{margin-bottom:6px}
  .abt{overflow-x:auto;margin:6px 0 14px}
  .abt table{border-collapse:collapse;font-size:15.5px;line-height:1.6}
  .abt th,.abt td{text-align:left;vertical-align:top;padding:9px 24px 9px 0;border-bottom:1px solid var(--line-2)}
  .abt th{font-size:14px;font-weight:600;color:var(--muted)}
`;
function infoPages({ total, th, us, email, cats, themes }) {
  return [
    {
      dir: 'info', slug: 'about', href: '/info/about', label: `เกี่ยวกับ${BRAND}`, title: `เกี่ยวกับ${BRAND}`,
      desc: `${BRAND}รวมรายงานประเมินมูลค่าหุ้นไทยและสหรัฐ ${total} ตัว อ่านที่มาของข้อมูล วิธีทำรายงาน ส่วนที่ใช้ AI และข้อจำกัดที่ควรรู้`,
      lead: 'เว็บรวมรายงานที่ตอบคำถามเดียวกันทุกหน้า: หุ้นตัวนี้ควรมีมูลค่าเท่าไร และราคาตอนนี้ถูกหรือแพง',
      style: ABOUT_CSS,
      body: `<h2>ทำเว็บนี้ขึ้นมาเพื่ออะไร</h2>
<p>ราคาหุ้นหาดูได้ทุกที่ แต่คำถามที่ตอบยากกว่าคือราคานั้นคุ้มกับสิ่งที่ได้หรือไม่ คำตอบต้องอ่านงบหลายปี เลือกวิธีประเมินให้เหมาะกับธุรกิจ แล้วคิดเลขเอง ซึ่งใช้เวลามากถ้าต้องทำทีละตัว</p>
<p>${BRAND}ทำขั้นตอนนั้นไว้ให้ก่อน แล้ววางผลในรูปแบบเดียวกันทุกหน้า คุณจึงเทียบหุ้นไทยกับหุ้นสหรัฐ หรือหุ้นธนาคารกับหุ้นค้าปลีกได้ และเห็นว่าตัวเลขแต่ละตัวมาจากสมมติฐานอะไร อ่านได้ทุกหน้าโดยไม่ต้องสมัครสมาชิก</p>
<h2>ในเว็บมีอะไรบ้าง</h2>
<ul>
<li><b>รายงานหุ้น ${total} ตัว</b> เป็น<a href="/all/th">หุ้นไทย ${th} ตัว</a>และ<a href="/all/us">หุ้นสหรัฐ ${us} ตัว</a> ดูตัวอย่างได้ที่ <a href="/PTT">PTT</a> หรือ <a href="/GOOGL">GOOGL</a></li>
<li><b>หมวดและธีม</b> จัดหุ้นเป็น ${cats} หมวดธุรกิจและ ${themes} ธีม เพื่อหาหุ้นที่ทำธุรกิจคล้ายกัน ดูที่ <a href="/all/tags">ธีมหุ้นทั้งหมด</a></li>
<li><b>หน้าจัดอันดับ</b> เช่น <a href="/rank/th-undervalued">หุ้นไทยที่ราคาต่ำกว่ามูลค่า</a> หรือ <a href="/rank/us-dividend">หุ้นสหรัฐปันผลสูง</a></li>
<li><b><a href="/info/knowledge">คลังความรู้การเงิน</a></b> สอนอ่านงบและประเมินหุ้นทีละขั้น สำหรับคนที่ยังไม่คุ้นกับตัวเลขในรายงาน</li>
</ul>
<h2>อ่านรายงานหนึ่งหน้าอย่างไร</h2>
<ol>
<li><b>ดูกล่องสรุปด้านบน</b> มีราคาล่าสุด มูลค่าเหมาะสม ส่วนเผื่อความปลอดภัย (MOS) จุดแข็ง และความเสี่ยงหลัก</li>
<li><b>ดูงบย้อนหลัง</b> ว่ารายได้ กำไร และเงินสดไปทางเดียวกันหรือไม่</li>
<li><b>ดูว่ามูลค่ามาจากวิธีไหน</b> และแต่ละวิธีให้ผลห่างกันแค่ไหน ยิ่งห่างยิ่งแปลว่าไม่แน่นอน</li>
<li><b>อ่านความเสี่ยงและกรณีแย่</b> ก่อนดูกรณีดี แล้วถามตัวเองว่ารับได้ไหมถ้าเกิดขึ้นจริง</li>
<li><b>ลองใส่ราคาของคุณเอง</b> ในเครื่องคิดเลขส่วนเผื่อ ถ้าคุณมองมูลค่าต่างจากเรา ให้เชื่อเหตุผลมากกว่าตัวเลข</li>
</ol>
<h2>รายงานหนึ่งฉบับทำขึ้นอย่างไร</h2>
<ol>
<li><b>รวบรวมข้อมูล</b> จากงบการเงิน คำอธิบายของผู้บริหาร ตลาดหลักทรัพย์ และผู้ให้บริการข้อมูล เช่น StockAnalysis.com และ Yahoo Finance แหล่งที่ใช้จริงเขียนไว้ในรายงานแต่ละหน้า</li>
<li><b>เทียบข้อมูล</b> ราคาและกำไรต่อหุ้นต้องเทียบอย่างน้อย 2 แหล่ง ถ้าราคาต่างกันเกิน 5% ต้องหาแหล่งที่สามก่อนทำต่อ</li>
<li><b>วิเคราะห์</b> แยกกำไรปกติออกจากรายการที่เกิดครั้งเดียว แล้วใช้วิธีประเมินที่เหมาะกับธุรกิจอย่างน้อย 2 วิธี</li>
<li><b>ตรวจ</b> โปรแกรมตรวจว่าตัวเลขในหน้าไม่ขัดกันเอง ถ้าผลผิดปกติโดยไม่มีหลักฐานรองรับ รายงานใหม่จะไม่ขึ้นเว็บและหน้าเดิมจะอยู่ต่อ</li>
</ol>
<p>สูตรและเกณฑ์ทั้งหมดอยู่ที่ <a href="/info/method">วิธีประเมินมูลค่า</a></p>
<h2>ใช้ AI ตรงไหน</h2>
<p>เราใช้ AI เขียนบทวิเคราะห์ และบอกไว้ตรงๆ เพื่อให้คุณชั่งน้ำหนักได้ถูก</p>
<div class="abt"><table>
<thead><tr><th scope="col">ส่วนของรายงาน</th><th scope="col">ใครทำ</th></tr></thead>
<tbody>
<tr><td>บทวิเคราะห์ จุดแข็ง ความเสี่ยง และสมมติฐาน เช่น อัตราเติบโต</td><td>AI ชื่อรุ่นอยู่ท้ายรายงานทุกหน้า</td></tr>
<tr><td>มูลค่าเหมาะสม MOS และตัวเลขที่ขึ้นกับราคา</td><td>โปรแกรมคำนวณจากสูตร</td></tr>
<tr><td>ราคาปิดรายวัน</td><td>โปรแกรมดึงอัตโนมัติ ไม่ใช้ AI</td></tr>
<tr><td>ตรวจความสอดคล้องของตัวเลข</td><td>ชุดตรวจอัตโนมัติ</td></tr>
</tbody></table></div>
<p>ไม่มีนักวิเคราะห์ที่เป็นคนตรวจทานทีละฉบับ ชุดตรวจจับตัวเลขที่ขัดกันเองได้ แต่ยืนยันแทนงบการเงินของบริษัทไม่ได้</p>
<h2>ข้อมูลใหม่แค่ไหน</h2>
<ul>
<li><b>ราคา</b> อัปเดตอัตโนมัติทุกวันด้วยราคาปิด ไม่ใช่ราคาระหว่างวัน และอาจช้ากว่าตลาดหลายชั่วโมง เมื่อราคาเปลี่ยน MOS จะเปลี่ยนตาม แต่มูลค่าเหมาะสมยังคงเดิม</li>
<li><b>บทวิเคราะห์</b> ทำใหม่เมื่อมีงบหรือเหตุการณ์สำคัญ ไม่ได้ทำใหม่ทุกวัน บางหน้าจึงอาจเก่ากว่าข่าวล่าสุด</li>
<li><b>หุ้นที่ราคาขยับผิดปกติ</b> ระบบจะเก็บค่าเดิมไว้ก่อนแล้วส่งเข้าคิวตรวจ เพราะอาจเกิดจากแตกพาร์หรือข้อมูลผิด</li>
</ul>
<p>ให้ดูวันที่วิเคราะห์และวันที่ของราคาในแต่ละหน้าก่อนใช้ ถ้าบริษัทประกาศงบหลังวันที่วิเคราะห์ ให้ถือว่ารายงานนั้นยังไม่ได้นับงบใหม่</p>
<h2>สิ่งที่เว็บนี้ทำไม่ได้</h2>
<ul>
<li><b>ไม่ทำนายว่าราคาจะขึ้นหรือลงเมื่อไร</b> หุ้นที่ราคาต่ำกว่ามูลค่าอาจถูกต่อไปอีกนานหรือลงต่อได้</li>
<li><b>ไม่รู้จักคุณ</b> รายงานไม่ได้คิดถึงเงินที่มี หนี้ ระยะเวลา หรือความเสี่ยงที่คุณรับได้ จึงใช้แทนคำแนะนำส่วนตัวไม่ได้</li>
<li><b>ผิดได้</b> ข้อมูลต้นทางอาจคลาดเคลื่อน AI อาจตีความผิด และมูลค่าเปลี่ยนมากเมื่อสมมติฐานเปลี่ยนเพียงเล็กน้อย</li>
</ul>
<p>ข้อมูลทั้งหมดมีไว้เพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ควรตรวจกับงบการเงินและประกาศของบริษัทก่อนตัดสินใจ</p>
<h2>พบข้อผิดพลาดหรืออยากติดต่อ</h2>
<p>ส่งอีเมลมาที่ <a href="mailto:${escAttr(email)}">${esc(email)}</a> ถ้าแจ้งตัวเลขผิด ช่วยบอกชื่อหุ้น ตัวเลขที่คิดว่าผิด และเอกสารที่ใช้อ้างอิง จะช่วยให้ตรวจได้เร็วขึ้น</p>`,
    },
    {
      dir: 'info', slug: 'method', href: '/info/method', label: 'วิธีประเมินมูลค่า', title: 'วิธีประเมินมูลค่าหุ้น: Fair Value, MOS และจุดเข้าซื้อ',
      desc: `วิธีที่${BRAND}ประเมินมูลค่าเหมาะสม (Fair Value) ส่วนเผื่อความปลอดภัย (MOS) จุดเข้าซื้อ และผลตอบแทนคาดการณ์ 3 ปี พร้อมข้อจำกัด`,
      lead: 'แต่ละรายงานใช้วิธีประเมินอย่างน้อย 2 วิธีที่เหมาะกับธุรกิจ แล้วรวมเป็นมูลค่าเหมาะสมค่าเดียว',
      body: `<h2>1. เทียบข้อมูลก่อน</h2>
<p>ราคาและกำไรต่อหุ้นต้องเทียบอย่างน้อย 2 แหล่ง ถ้าราคาต่างกันเกิน 5% จะหยุดและหาแหล่งที่สาม แหล่งที่มาของแต่ละรายงานระบุไว้ในหน้านั้น</p>
<h2>2. เลือกวิธีให้เหมาะกับธุรกิจ</h2>
<ul>
<li><b>P/E</b> กำไรต่อหุ้น × ตัวคูณเป้าหมาย ใช้กับบริษัทที่มีกำไร</li>
<li><b>DDM</b> มูลค่าจากเงินปันผลในอนาคต ใช้กับหุ้นที่จ่ายปันผลสม่ำเสมอ</li>
<li><b>P/BV</b> ราคาเทียบมูลค่าทางบัญชี เช่น ธนาคารและธุรกิจที่เน้นสินทรัพย์</li>
<li><b>EV/EBITDA</b> มูลค่ากิจการรวมหนี้ เทียบกำไรก่อนดอกเบี้ย ภาษี และค่าเสื่อม</li>
<li><b>DCF และ P/FCF</b> มูลค่าจากกระแสเงินสด</li>
<li><b>P/FFO</b> ใช้กับกองทรัสต์อสังหาริมทรัพย์</li>
<li><b>P/S และ EV/Sales</b> ใช้เมื่อกำไรยังไม่สะท้อนธุรกิจ</li>
</ul>
<p>ความหมาย สูตร และวิธีอ่านของทุกค่า ทั้งที่ใช้และไม่ได้ใช้ในรายงาน อยู่ใน <a href="/info/knowledge">คลังความรู้การเงิน</a></p>
<h2>3. รวมเป็นมูลค่าเหมาะสม</h2>
<p>รายงานแสดงผลของทุกวิธี ช่วงต่ำถึงสูง และค่าที่รวมแล้ว ถ้าแต่ละวิธีให้ผลห่างกันเกิน 2 เท่า หรือ MOS เกิน ±40% โดยไม่มีหลักฐานรองรับ จะไม่เผยแพร่ผลใหม่นั้น</p>
<h2>4. MOS และจุดเข้าซื้อ</h2>
<p><b>MOS = 1 − (ราคา ÷ มูลค่าเหมาะสม)</b> ค่าบวกแปลว่าราคาต่ำกว่ามูลค่า เช่น มูลค่า 100 บาท ราคา 80 บาท ได้ MOS 20%</p>
<p>จุดเข้าซื้อในรายงานคือราคาที่ให้ส่วนเผื่อระดับหนึ่ง เช่น 20% หรือ 30% ไม่ใช่การทำนายว่าราคาจะลงไปถึง</p>
<h2>5. ผลตอบแทนคาดการณ์ 3 ปี</h2>
<p>แสดง 3 กรณีคือ แย่ ปกติ และดี แต่ละกรณีกำหนดการเติบโตและราคาเป้าหมายต่างกัน ทั้งหมดเป็นสมมติฐาน ไม่ใช่การรับประกัน</p>
<h2>ข้อจำกัดที่ควรรู้</h2>
<ul>
<li>มูลค่าเปลี่ยนได้มากเมื่ออัตราเติบโตหรืออัตราคิดลดเปลี่ยนเพียงเล็กน้อย</li>
<li>หุ้นที่กำไรขึ้นลงตามรอบเศรษฐกิจประเมินยากกว่าหุ้นที่กำไรสม่ำเสมอ</li>
<li>หุ้นที่มีดีลซื้อกิจการค้างอยู่จะไม่แสดง MOS เพราะราคาขึ้นกับเงื่อนไขของดีล</li>
</ul>`,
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
${shareTags({ url, title, desc: p.desc, image: sh.ogImage })}
${ldScript([orgLd(sh.origin), crumbLd(sh.origin, p.trail), { '@type': type, '@id': url, url, name: p.title, description: p.desc, inLanguage: 'th', publisher: { '@id': sh.origin + '/#org' }, ...(p.items && p.dir === 'rank' ? { mainEntity: listLd(sh.origin, p.items) } : {}), ...(p.ld ? p.ld(sh.origin) : {}) }])}
${sh.head}
<style>${PAGE_CSS}${p.style || ''}</style>
</head>
<body>
  <div class="wrap">
    <header class="hd">
      <nav class="crumb" aria-label="เส้นทาง">${crumbInner(p.trail)}</nav>
      <h1>${esc(p.h1)}</h1>
      <p class="lead">${p.lead}</p>
    </header>
${p.body}
    ${sh.footer}
  </div>
</body>
</html>
`;
}
const PAGE_CSS = `
  .tlist a:hover,.rtab a:hover{color:#1557b0}
  .tlist{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;margin-top:22px}
  .tlist a{display:block;height:100%;background:var(--card);border-radius:16px;padding:14px 18px;box-shadow:var(--shadow);color:var(--ink-2);text-decoration:none;font-size:13.5px;line-height:1.55}
  .tlist b{display:block;color:var(--ink);font-size:15px}
  .gsec{margin-top:30px}
  .gsec h2{font-size:19px;line-height:1.4;color:var(--ink);margin:0 4px}
  .gsec h2 a{color:inherit;text-decoration:none}
  .gsec h2 a:hover{color:#1557b0}
  .gsec h2 small{font-size:13px;font-weight:500;color:var(--muted);margin-left:6px}
  .gsec>p{margin:4px 4px 0;font-size:14px;line-height:1.6;color:var(--ink-2);max-width:80ch}
  .gsec .tlist{margin-top:12px}
  .rnote{margin:18px 4px 0;font-size:14px;line-height:1.7;color:var(--ink-2);max-width:80ch}
  .rwrap{margin-top:14px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);overflow-x:auto}
  .rtab{width:100%;border-collapse:collapse;font-size:14px}
  .rtab th,.rtab td{padding:11px 12px;text-align:left;border-bottom:1px solid var(--line)}
  .rtab th{font-size:12.5px;color:var(--muted);white-space:nowrap}
  .rtab .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .rtab th.on{color:var(--ink)}
  .rtab td:nth-child(2){min-width:170px}
  .slist td:nth-child(2){min-width:0}
  .slist td:first-child{min-width:170px}
  .gsec .slist{margin-top:12px}
  .rtab a{color:var(--ink-2);text-decoration:none}
  .rtab a b{color:var(--ink)}
  .doc{margin-top:22px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:10px max(30px,calc(50% - 350px)) 26px;font-size:16px;line-height:1.8;color:var(--ink-2)}
  .doc h2{font-size:19px;color:var(--ink);margin:22px 0 6px}
  .doc p,.doc ul{max-width:72ch;margin:0 0 8px}
  .doc ul{padding-left:22px}
  .doc a{color:#1557b0}
  @media(max-width:480px){.doc{padding:6px 20px 20px}}
`;

module.exports = { pageHtml, money, BRAND, TAG_INDEX_MIN, RANK_SIZE, shortName, stockLabel, reportTitle, reportDesc, clip, ldScript, orgLd, crumbLd, reportLd, crumbInner, tagSummary, tagSummaryHtml, tagTitle, tagDesc, width, TITLE_MAX, DESC_MAX, shareTags, listLd, peerTable, peerLine, quickAnswers, qaHtml, rankPages, rankTable, infoPages, listTable, learnPages };
