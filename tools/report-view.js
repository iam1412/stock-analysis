'use strict';

/**
 * report-view.js — ชั้น "อ่านง่าย" ของหน้ารายงาน ทำตอน build ใน dist/ เท่านั้น (reports/ ไม่เปลี่ยน วันที่อัปเดตจึงไม่เด้ง)
 *
 *   1) กล่องสรุปบนสุด        2) ตารางงบย้อนหลังจาก financials.json     3) ย่อหน้ายาว → ข้อ ๆ + พับรายละเอียด
 *      หมวดที่ซ้ำกับสรุปและรายการยาว → report-fold.js · บรรทัดเสริมที่คิดจากตัวเลขในรายงาน → report-lines.js
 *   4) คำไทยนำศัพท์ + แตะดูความหมาย     5) เตือนเมื่อราคาเปลี่ยนไปมากหลังวันวิเคราะห์ (analysis-price.js)
 *
 * pure function ทั้งไฟล์ · ทุกเลขมาจาก metrics/quote/financials — ไม่มีเลขพิมพ์เอง
 */
const QA = require('./report-qa.js');
const RC = require('./report-cards.js');
const RF = require('./report-fold.js');
const RL = require('./report-lines.js');
const AP = require('./analysis-price.js');
const DV = require('./derived-values.js');
const DN = require('./deal-notice.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const plain = (s) => String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]} ${TH_M[+m[2] - 1]} ${+m[1] + 543}` : ''; };
const thMonth = (iso) => { const m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? `${TH_M[+m[2] - 1]} ${m[1]}` : ''; };
const minus = (s) => String(s).replace(/^-(?=0(\.0+)?$)/, '').replace('-', '−'); // ปัดแล้วเป็นศูนย์ = ไม่มีเครื่องหมาย

// ── ตัดข้อความเป็นข้อ ───────────────────────────────────────────────
// ตัดเฉพาะจุดที่อยู่นอกวงเล็บและนอกแท็ก — ตัดกลาง <b>…</b> หรือกลางวงเล็บแล้วความหมายพัง
function cutPoints(html, re) {
  const out = []; let paren = 0, open = 0;
  for (let i = 0; i < html.length; i++) {
    const c = html[i];
    if (c === '<') {
      const e = html.indexOf('>', i); if (e < 0) break;
      const t = html.slice(i, e + 1);
      if (/^<\//.test(t)) open = Math.max(0, open - 1); else if (!/^<(br|img|input)\b/i.test(t) && !/\/>$/.test(t)) open++;
      i = e; continue;
    }
    if (c === '(' || c === '[') paren++; else if (c === ')' || c === ']') paren = Math.max(0, paren - 1);
    if (paren || open) continue;
    re.lastIndex = i; const m = re.exec(html);
    if (m && m.index === i) { out.push([i, m[0].length]); i += m[0].length - 1; }
  }
  return out;
}
function cutAt(html, pts) { const out = []; let p = 0; for (const [i, n] of pts) { out.push(html.slice(p, i)); p = i + n; } out.push(html.slice(p)); return out.map((s) => s.trim()).filter((s) => plain(s)); }
const SEP = [/ • /y, / · /y];
// คำเชื่อมที่ขึ้นใจความใหม่ — ใช้เมื่อผู้เขียนไม่ได้คั่นไว้เอง
const CONJ = / (?=(?:อย่างไรก็ตาม|อย่างไรก็ดี|นอกจากนี้|ทั้งนี้|ขณะที่|ขณะเดียวกัน|ในทางกลับกัน|ความเสี่ยงหลัก|จุดบวก|จุดแข็ง|ส่วนสาย|ส่วนความเสี่ยง)[^ ]*)/y;
const LONG = 320, MIN = 150;
/** → [ข้อความ HTML] · ยาวเกินหนึ่งเมื่อควรแยก */
function splitPoints(html) {
  html = html.trim();
  if (plain(html).length <= LONG) return [html];
  for (const re of SEP) { const a = cutAt(html, cutPoints(html, re)); if (a.length > 1) return a; }
  const br = html.split(/<br\s*\/?>/i).map((s) => s.trim()).filter((s) => plain(s));
  const out = [];
  for (const part of br) {
    let buf = '';
    for (const c of cutAt(part, cutPoints(part, CONJ))) { if (buf && plain(buf).length >= MIN && plain(c).length >= 40) { out.push(buf); buf = c; } else buf = buf ? buf + ' ' + c : c; }
    if (buf) out.push(buf);
  }
  return out.length ? out : [html];
}
const ul = (a) => `<ul class="pts">${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const more = (label, inner) => `<details class="more"><summary>${label}</summary>${inner}</details>`;
/** ย่อหน้าหมายเหตุ: ข้อแรก ๆ เห็นเลย ที่เหลือพับ */
function noteHtml(html, { show, label }) {
  const a = splitPoints(html);
  if (a.length === 1) return `<p class="note">${a[0]}</p>`;
  const head = [], rest = a.slice(); let n = 0;
  while (rest.length && (!head.length || (head.length < show && n + plain(rest[0]).length <= 420))) { n += plain(rest[0]).length; head.push(rest.shift()); }
  if (rest.length === 1 && plain(rest[0]).length < 160) head.push(rest.pop());
  return ul(head) + (rest.length ? more(label, ul(rest)) : '');
}

const NOTE_RE = /<p style="font-size:1[\d.]+px;color:var\(--muted\);[^"]*">([\s\S]*?)<\/p>/g;
function readable(html) {
  const sec = (id, f) => { const a = html.indexOf(`<section id="${id}">`); if (a < 0) return; const b = html.indexOf('</section>', a); html = html.slice(0, a) + f(html.slice(a, b)) + html.slice(b); };
  sec('sec3', (s) => s
    .replace(/<div class="mdesc">([\s\S]*?)<\/div>/g, (m, t) => {
      if (plain(t).length <= 240) return m;
      const c = cutPoints(t, / — /y).find(([i]) => plain(t.slice(0, i)).length >= 12 && plain(t.slice(0, i)).length <= 240);
      const a = c ? [t.slice(0, c[0]), t.slice(c[0] + c[1])] : null;
      if (!a) return m;
      const r = splitPoints(a[1]);
      return `<div class="mdesc">${a[0].trim()}${more('ที่มาและวิธีคิด', r.length > 1 ? ul(r) : `<p>${r[0]}</p>`)}</div>`;
    })
    .replace(NOTE_RE, (m, t) => noteHtml(t, { show: 1, label: 'รายละเอียดการคำนวณและข้อจำกัด' })));
  for (const id of ['sec2', 'sec4', 'sec6']) sec(id, (s) => s.replace(NOTE_RE, (m, t) => noteHtml(t, { show: 3, label: 'อ่านเพิ่มเติม' })));
  sec('sec5', (s) => s.replace(/<div class="txt">([\s\S]*?)<\/div>/, (m, t) => { const a = splitPoints(t); return a.length > 1 ? `<div class="txt">${ul(a)}</div>` : m; }));
  sec('sec8', (s) => s.replace(/(<div class="verdict">\s*<h2>[\s\S]*?<\/h2>\s*)<p>([\s\S]*?)<\/p>/, (m, h, t) => { const a = splitPoints(t); return h + a.map((x) => `<p>${x}</p>`).join(''); })
    .replace(/<div class="zone">([\s\S]*?)<\/div>/, (m, t) => { const a = splitPoints(t); return a.length > 1 ? `<div class="zone">${a.map((x) => `<p>${x}</p>`).join('')}</div>` : m; }));
  return html;
}

// ── กล่องสรุปบนสุด ─────────────────────────────────────────────────
// สีใช้กติกาเดียวกับกล่อง MOS และช่องสรุปด้านล่าง (DV.mosBand)
const verdictOf = (mos) => { const c = DV.mosBand(mos); return [c, c === 'good' ? 'ราคาต่ำกว่ามูลค่าเหมาะสมชัดเจน' : c === 'bad' ? 'ราคาสูงกว่ามูลค่าเหมาะสม' : mos >= 10 ? 'ราคาต่ำกว่ามูลค่าเหมาะสม แต่ส่วนเผื่อยังบาง' : 'ราคาใกล้เคียงมูลค่าเหมาะสม']; };
// บทสรุปของรายงานบอกเองว่ายังสรุปมูลค่าไม่ได้ → กล่องบนสุดต้องไม่ตัดสินสวนทาง
const OPEN = /มูลค่ายังสรุปไม่ได้/;
const firstLi = (html, cls) => { const m = new RegExp(`<div class="box ${cls}">[\\s\\S]*?<ul>\\s*<li>([\\s\\S]*?)</li>`).exec(html); return m ? m[1].trim() : ''; };
function brief(li) {
  const t = plain(li); if (!t) return '';
  if (t.length <= 170) return t;
  const cut = t.slice(0, 160), at = Math.max(cut.lastIndexOf(' · '), cut.lastIndexOf(' — '), cut.lastIndexOf(' ('));
  return (at > 60 ? cut.slice(0, at) : cut.slice(0, Math.max(60, cut.lastIndexOf(' ')))).replace(/[\s,·—(:-]+$/, '') + ' …';
}
/** วันประกาศงบ (earnings-dates.json) เทียบวันวิเคราะห์ → ข้อความหน้าวันที่วิเคราะห์ · ไม่รู้วัน = ไม่แสดง
 *  ผ่านไปแล้วหลังวันวิเคราะห์ = รายงานยังไม่รวมงบใหม่ · วันที่มาจากปฏิทินภายนอก จึงบอกเสมอว่าอาจเลื่อน */
function resultsDate(symbol, analysisDate, earn, today) {
  const d = ((earn || {}).d || {})[symbol], past = ((earn || {}).past || {})[symbol];
  const last = d && d < today ? d : past, out = [];
  if (last && last < today && analysisDate && analysisDate < last) out.push(`<b>งบใหม่ออกแล้ว รอปรับรายงาน</b> (กำหนดประกาศ ${thDate(last)})`);
  if (d && d >= today) out.push(`งบครั้งถัดไป ${thDate(d)} (${((earn || {}).tv || []).includes(symbol) ? 'วันคาดการณ์ ' : ''}อาจเลื่อน)`);
  return out.map((x) => x + ' · ').join('');
}
// ctx = { r: { quote, metrics, deal, analysisDate }, zones: {m20, m30}, fin, more: { risks, riskHref, ranks } } → หน้าตาการ์ดอยู่ใน report-qa.js
function summaryBox(html, { r, zones, fin, more, money }) {
  const q = r.quote || {}, p = num(q.price), fv = num(q.fairValue), mos = (fv - p) / fv * 100; // ค่าไม่ปัด — metrics.mos ปัด 1 ตำแหน่ง ทำให้ 19.987 กลายเป็น 20
  if (r.deal || p == null || !(fv > 0) || num((r.metrics || {}).mos) == null) return '';
  const open = OPEN.test(plain((/<div class="verdict">\s*<h2>([\s\S]*?)<\/h2>/.exec(html) || [])[1] || ''));
  const [cls, say] = open ? ['ok', 'มูลค่ายังสรุปไม่ได้ อ่านเหตุผลก่อนใช้ตัวเลขนี้'] : verdictOf(mos), inside = !open && RL.range(r);
  const shown = (/<div class="mos-verdict[^"]*">\s*<div class="big">([^<]+)</.exec(html) || [])[1] || DV.mosText(mos);
  return QA.summary(r, zones, {
    ...more, cls, say: inside ? 'ราคาอยู่ในกรอบมูลค่า' : say, open, lines: open ? '' : RL.rangeLine(r) + RL.implied(r) + RL.history(r, r.analysisBefore || BEFORE[r.symbol], r.analysisPrice || PRICES[r.symbol], thDate), mos: shown.trim(), fin: finFacts(fin), stale: staleTop(r, money),
    good: brief(firstLi(html, 'cat')), risk: brief(firstLi(html, 'risk')), // ข้อความที่ entity ยัง escape อยู่ ห้าม esc ซ้ำ
    dates: ((more || {}).results || '') + (r.published ? `เผยแพร่ครั้งแรก ${thDate(r.published)} · ` : '') + (r.analysisDate ? `วิเคราะห์เมื่อ ${thDate(r.analysisDate)} · ` : ''),
  });
}

// ── เตือนข้อความที่ราคาแซงไปแล้ว ─────────────────────────────────────
const RICH = /(?:(?:ราคา|หุ้น)(?:[^.·•—]|\.\d){0,60}?(?:แพงกว่า|สูงกว่า|เหนือ)\s*(?:Fair Value|FV|fair value|มูลค่า(?!ทางบัญชี|บัญชี|ตามบัญชี|ตลาด|หุ้นทางบัญชี))|ไม่มี\s*(?:Margin of Safety|MOS|ส่วนเผื่อ)|ยังไม่มีส่วนเผื่อ)/;
const CHEAP = /(?:(?:ราคา|หุ้น)(?:[^.·•—]|\.\d){0,60}?(?:ถูกกว่า|ต่ำกว่า)\s*(?:Fair Value|FV|fair value|มูลค่า(?!ทางบัญชี|บัญชี|ตามบัญชี|ตลาด|หุ้นทางบัญชี))|(?<!ไม่)(?<!ไม่ได้)มี\s*(?:Margin of Safety|MOS|ส่วนเผื่อ)(?:[^.·•—]{0,12}(?:ดี|สูง|กว้าง|พอ|ระดับ)))/;
const COND = /(?:ถ้า|หาก|เมื่อ|รอ|จนกว่า|กรณี)(?:[^.·•—]|\.\d){0,45}$/;
const says = (re, t) => { const m = re.exec(t); return !!m && !COND.test(t.slice(0, m.index)); };
/** 'rich' | 'cheap' | null — ข้อความบอกฝั่งตรงข้ามกับ MOS ตอนนี้ (เผื่อช่วง ±10 ที่คำว่า "เล็กน้อย" ยังพอใช้ได้)
 *  ใช้เลือกว่าจะแทนย่อหน้าไหนเท่านั้น จะเตือนหรือไม่ตัดสินจากราคาจริง (movedOf) */
function contradicts(text, mos) {
  const t = plain(text); if (mos == null) return null;
  if (mos >= 10 && says(RICH, t) && !says(CHEAP, t)) return 'rich';
  if (mos <= -10 && says(CHEAP, t) && !says(RICH, t)) return 'cheap';
  return null;
}
const PRICES = AP.load(), BEFORE = require('./analysis-history.js').load();   // ราคาวันวิเคราะห์ · มูลค่าของการวิเคราะห์ครั้งก่อน
const movedOf = (r) => (r.deal || !r.quote ? null : AP.moved(r.analysisPrice || PRICES[r.symbol], { price: r.quote.price, fairValue: r.quote.fairValue, analysisDate: r.analysisDate, chart: r.chart }));
/** คำเตือนในกล่องบนสุด พร้อมราคาวันนั้นกับวันนี้ */
function staleTop(r, money) {
  const m = movedOf(r); if (!m) return '';
  const q = r.quote, M = (v) => money(v, q.currency), now = q.price < q.fairValue ? 'ต่ำกว่า' : 'สูงกว่า';
  return `<p class="stale"><b>ราคาเปลี่ยนไปมากหลังวันวิเคราะห์</b> วันที่ ${thDate(m.date)} ราคา ${M(m.from)} ตอนนี้ ${M(q.price)} (${m.pct < 0 ? 'ลดลง' : 'เพิ่มขึ้น'} ${Math.abs(m.pct).toFixed(0)}%)${m.crossed ? ` และเปลี่ยนมาอยู่${now}มูลค่าเหมาะสม` : ''} ข้อความด้านล่างเขียนตามราคาวันนั้น ให้ยึดตัวเลขในสรุปนี้</p>`;
}
function staleNote(r, money) {
  const q = r.quote, mos = r.metrics.mos;
  return `<p class="stale"><b>ราคาเปลี่ยนไปมากหลังเขียนบทวิเคราะห์นี้${r.analysisDate ? ` (${thDate(r.analysisDate)})` : ''}</b> ตอนนี้ราคา ${money(q.price, q.currency)} ${mos > 0 ? 'ต่ำกว่า' : 'สูงกว่า'}มูลค่าเหมาะสม ${money(q.fairValue, q.currency)} ให้ยึดตัวเลขปัจจุบัน ส่วนใดของบทวิเคราะห์ที่บอกว่าราคา${mos > 0 ? 'แพงกว่ามูลค่าหรือไม่มีส่วนเผื่อ' : 'ต่ำกว่ามูลค่า'} คือสภาพ ณ วันที่เขียน</p>`;
}
function markStale(html, { r, money }) {
  const mos = num((r.metrics || {}).mos);
  if (mos == null || !movedOf(r)) return html;
  const note = staleNote(r, money);
  // §4 §5: ข้อความสั้นที่พูดเรื่องถูก/แพงล้วน → แทนด้วยตัวเลขปัจจุบัน · §8: บทสรุปยังมีเนื้อหาธุรกิจ → เตือนไว้ข้างบน ไม่ตัด
  const at = (id, re, f) => {
    const a = html.indexOf(`<section id="${id}">`); if (a < 0) return;
    const b = html.indexOf('</section>', a);
    html = html.slice(0, a) + html.slice(a, b).replace(re, (m, h, t, z) => (contradicts(t, mos) ? f(h, t, z) : m)) + html.slice(b);
  };
  at('sec4', /(<\/div>\s*)<p style[^>]*>([\s\S]*?)<\/p>/, (h) => h + note.replace('class="stale"', 'class="stale low"'));
  at('sec5', /(<div class="txt">)([\s\S]*?)(<\/div>)/, (h, t, z) => h + note.replace(/<\/?p[^>]*>/g, '') + z);
  at('sec8', /(<div class="verdict">)([\s\S]*?)(<div class="vgrid">)/, (h, t, z) => note + h + t + z);
  return html;
}

// ── งบย้อนหลัง ────────────────────────────────────────────────────
const CUR_TH = { THB: 'บาท', USD: 'ดอลลาร์สหรัฐ', EUR: 'ยูโร', GBP: 'ปอนด์', JPY: 'เยน', CNY: 'หยวน', TWD: 'ดอลลาร์ไต้หวัน', CAD: 'ดอลลาร์แคนาดา', KRW: 'วอน', CHF: 'ฟรังก์สวิส', DKK: 'โครนเดนมาร์ก', SEK: 'โครนาสวีเดน', AUD: 'ดอลลาร์ออสเตรเลีย', BRL: 'เรียลบราซิล', INR: 'รูปี', HKD: 'ดอลลาร์ฮ่องกง', SGD: 'ดอลลาร์สิงคโปร์', ILS: 'เชเกล', MXN: 'เปโซเม็กซิโก' };
const NO_FCF = new Set(['banking-payments', 'insurance', 'investment-markets']);
/** fin = แถวของ financials.json · category = slug หมวด · น้อยกว่า 3 ปี = ไม่แสดง */
function finTable(fin, { symbol, category } = {}) {
  if (!fin || !Array.isArray(fin.fy) || fin.fy.length < 3 || !fin.cur) return '';
  const fy = fin.fy, last = fy[0], ttm = fin.ttm && (fin.ttm.rev !== last.rev || fin.ttm.ni !== last.ni) ? fin.ttm : null;
  const max = Math.max(...fy.map((x) => Math.max(Math.abs(x.rev || 0), Math.abs(x.ni || 0))));
  const [div, unit] = max >= 1e11 ? [1e9, 'พันล้าน'] : [1e6, 'ล้าน'];
  const dec = max / div >= 1000 ? 0 : 1;
  const f = (v) => (v == null ? '—' : minus((v / div).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })));
  const all = [ttm, ...fy].filter(Boolean), showF = !NO_FCF.has(category) && all.some((x) => x.fcf != null), showR = all.some((x) => x.roe != null);
  // บริษัทที่เปลี่ยนรอบบัญชีมีปีสั้น (FERG RCAT) — เทียบปีต่อปีไม่ได้
  const full = (i) => { const d = (Date.parse(fy[i].end) - Date.parse(fy[i + 1].end)) / 864e5; return d > 330 && d < 400; };
  const even = fy.slice(1).every((x, i) => full(i));
  const sg = (v) => (v != null && v < 0 ? ' class="neg"' : '');
  const row = (x, i, isT) => {
    const prev = isT ? null : fy[i + 1], g = prev && full(i) && (i + 2 >= fy.length || full(i + 1)) && prev.rev > 0 && x.rev != null ? (x.rev / prev.rev - 1) * 100 : null;
    return `<tr><th scope="row">${isT ? '12 เดือนล่าสุด' : thMonth(x.end)}</th><td>${f(x.rev)}${g == null ? '' : (Math.abs(g) < 0.05 ? '<small>0%</small>' : `<small class="${g < 0 ? 'neg' : 'pos'}">${DV.signedPct(g, 1)}</small>`)}</td>` +
      `<td${sg(x.ni)}>${f(x.ni)}</td>${showF ? `<td${sg(x.fcf)}>${f(x.fcf)}</td>` : ''}${showR ? `<td${sg(x.roe)}>${x.roe == null ? '—' : minus(x.roe.toFixed(1)) + '%'}</td>` : ''}</tr>`;
  };
  const old = fy[fy.length - 1], n = fy.length - 1, bits = [];
  if (even && old.rev > 0 && last.rev > 0) { const c = (Math.pow(last.rev / old.rev, 1 / n) - 1) * 100; bits.push(Math.abs(c) < 0.5 ? `รายได้ทรงตัวใน ${n} ปี` : `รายได้${c > 0 ? 'เพิ่ม' : 'ลด'}เฉลี่ยปีละ ${Math.abs(c).toFixed(1)}% ใน ${n} ปี`); }
  const nis = fy.map((x) => x.ni).filter((v) => v != null), loss = nis.filter((v) => v < 0).length;
  if (nis.length) bits.push(loss ? `ขาดทุน ${loss} จาก ${nis.length} ปี` : `มีกำไรครบทั้ง ${nis.length} ปี`);
  if (showF) { const a = fy.map((x) => x.fcf).filter((v) => v != null), neg = a.filter((v) => v < 0).length; if (a.length) bits.push(neg ? `กระแสเงินสดอิสระติดลบ ${neg} จาก ${a.length} ปี` : `กระแสเงินสดอิสระเป็นบวกทั้ง ${a.length} ปี`); }
  return `<div class="card fin"><h3>งบย้อนหลัง ${fy.length} ปี${symbol ? ' ของ ' + esc(symbol) : ''}</h3><p class="note">${bits.join(' · ')}</p>` +
    `<div class="fin-w"><table><thead><tr><th scope="col">รอบปีถึง</th><th scope="col">รายได้</th><th scope="col">กำไรสุทธิ</th>${showF ? '<th scope="col">เงินสดอิสระ</th>' : ''}${showR ? '<th scope="col">ROE</th>' : ''}</tr></thead>` +
    `<tbody>${ttm ? row(ttm, -1, true) : ''}${fy.map((x, i) => row(x, i)).join('')}</tbody></table></div>` +
    `<p class="src">หน่วย: ${unit}${CUR_TH[fin.cur] || ' ' + esc(fin.cur)} · ตัวเลขเล็กคือการเติบโตจากปีก่อน · ตามงบที่รายงานจาก StockAnalysis (ดึง ${thDate(fin.at)}) อาจต่างจากตัวเลขปรับปรุงที่ใช้ในบทวิเคราะห์</p></div>`;
}

/** งบปีล่าสุดสำหรับการ์ดสรุป (report-qa.js) — ชุดตัวเลขและเงื่อนไขเทียบปีเดียวกับ finTable
 *  คืน { end, rows: [{ label, value, note, dir, bars: เก่า→ใหม่ }] } หรือ null */
function finFacts(fin) {
  if (!fin || !Array.isArray(fin.fy) || fin.fy.length < 3 || !fin.cur) return null;
  const fy = fin.fy, [x, p, q] = fy, gap = (a, b) => { const d = (Date.parse(a.end) - Date.parse(b.end)) / 864e5; return d > 330 && d < 400; };
  if (x.ni == null) return null; // รายได้ว่างได้ (ประกัน REIT) ⇒ พูดเฉพาะกำไร
  const same = gap(x, p) && gap(p, q), cur = fin.cur === 'USD' ? 'ดอลลาร์' : CUR_TH[fin.cur] || ' ' + fin.cur;
  const max = Math.max(...fy.map((y) => Math.max(Math.abs(y.rev || 0), Math.abs(y.ni || 0)))), [div, unit] = max >= 1e11 ? [1e9, 'พันล้าน'] : [1e6, 'ล้าน'], dec = max / div >= 1000 ? 0 : 1; // หน่วยเดียวกับตาราง
  const f = (v) => (Math.abs(v) / div).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' ' + unit + cur;
  const g = (a, b) => { if (!same || !(a > 0) || !(b > 0)) return ['', 0]; const c = (a / b - 1) * 100; return c > 300 ? ['เพิ่มหลายเท่าจากปีก่อน', 1] : Math.abs(c) < 0.05 ? ['เท่ากับปีก่อน', 0] : [`${c > 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(c).toFixed(1)}% จากปีก่อน`, Math.sign(c)]; };
  const turn = !same || p.ni == null ? null : x.ni > 0 && p.ni < 0 ? ['พลิกมีกำไรจากปีก่อน', 1] : x.ni < 0 && p.ni > 0 ? ['ปีก่อนมีกำไร', -1] : null;
  const even = fy.slice(1).every((y, i) => gap(fy[i], y)), bars = (k) => (even && fy.every((y) => y[k] != null) ? fy.map((y) => y[k]).reverse() : []); // ปีไม่ครบหรือรอบบัญชีเปลี่ยน = ไม่วาดแท่ง
  const row = (label, k, [note, dir]) => ({ label, value: f(x[k]), note, dir, bars: bars(k) });
  return { end: thMonth(x.end), rows: [...(x.rev > 0 ? [row('รายได้', 'rev', g(x.rev, p.rev))] : []), row(x.ni < 0 ? 'ขาดทุนสุทธิ' : 'กำไรสุทธิ', 'ni', turn || g(x.ni, p.ni))] };
}

// ── คำไทยนำศัพท์ ───────────────────────────────────────────────────
const LABELS = {
  'Market Cap': 'มูลค่าบริษัท (Market Cap)', 'P/E (TTM)': 'ราคาต่อกำไร (P/E)', 'P/E (ปีบัญชีล่าสุด)': 'ราคาต่อกำไรปีบัญชีล่าสุด (P/E)', 'P/E (กำไรปรับปรุง)': 'ราคาต่อกำไรปรับปรุง (P/E)', 'EPS (ปีบัญชีล่าสุด)': 'กำไรต่อหุ้นปีบัญชีล่าสุด (EPS)', 'EPS (TTM)': 'กำไรต่อหุ้น 12 เดือน (EPS)', 'รายได้ TTM': 'รายได้ 12 เดือนล่าสุด', 'กำไรสุทธิ TTM': 'กำไรสุทธิ 12 เดือนล่าสุด',
  'FCF TTM': 'กระแสเงินสดอิสระ 12 เดือน (FCF)', 'P/BV': 'ราคาต่อมูลค่าบัญชี (P/BV)', BVPS: 'มูลค่าบัญชีต่อหุ้น (BVPS)', Beta: 'ความผันผวนเทียบตลาด (Beta)', 'Forward P/E': 'P/E คาดการณ์ (Forward P/E)',
  'D/E': 'หนี้ต่อทุน (D/E)', 'P/S': 'ราคาต่อยอดขาย (P/S)', Backlog: 'งานในมือ (Backlog)', 'Payout Ratio': 'สัดส่วนจ่ายปันผล (Payout)', 'EBITDA Margin': 'อัตรากำไร EBITDA', Occupancy: 'อัตราการใช้พื้นที่ (Occupancy)', 'ROE / ROA': 'ผลตอบแทนต่อทุน (ROE) / สินทรัพย์ (ROA)', ROE: 'ผลตอบแทนต่อทุน (ROE)', NIM: 'ส่วนต่างดอกเบี้ยสุทธิ (NIM)',
};
const HEADS = [
  ['<h2>Margin of Safety (ส่วนเผื่อความปลอดภัย)</h2>', '<h2>ส่วนเผื่อความปลอดภัย (Margin of Safety)</h2>'], ['<h2>ราคาปัจจุบัน vs โซนต่างๆ</h2>', '<h2>ราคาตอนนี้อยู่ตรงไหน</h2>'],
  ['Catalysts — ปัจจัยหนุน', 'ปัจจัยหนุน'], ['Risks — ความเสี่ยง', 'ความเสี่ยง'],
  ['<span>Bear</span>', '<span>กรณีแย่ (Bear)</span>'], ['<span>Base</span>', '<span>กรณีฐาน (Base)</span>'], ['<span>Bull</span>', '<span>กรณีดี (Bull)</span>'],
];
function thaiLabels(html) {
  html = html.replace(/(<div class="k">)([^<]+)(<\/div>)/g, (m, a, t, c) => (Object.prototype.hasOwnProperty.call(LABELS, t.trim()) ? a + LABELS[t.trim()] + c : m));
  for (const [a, b] of HEADS) html = html.split(a).join(b);
  html = html.replace(/\(บริบท\) \(บริบท —/g, '(บริบท —');   // ผู้เขียนใส่คำซ้ำกับป้ายที่ engine เติม
  return html;
}

// ลำดับมีผล: คำยาวก่อนคำสั้น (EV/EBITDA ก่อน EBITDA)
const TERMS = [
  ['Margin of Safety', 'ส่วนเผื่อความปลอดภัย: ราคาต่ำกว่ามูลค่าที่ประเมินไว้กี่เปอร์เซ็นต์ ยิ่งมากยิ่งเผื่อพลาดได้มาก'], ['MOS', 'ส่วนเผื่อความปลอดภัย: ราคาต่ำกว่ามูลค่าที่ประเมินไว้กี่เปอร์เซ็นต์ ค่าติดลบคือราคาสูงกว่ามูลค่า'],
  ['Fair Value', 'มูลค่าเหมาะสมต่อหุ้นที่รายงานนี้ประเมิน'], ['FV', 'มูลค่าเหมาะสมต่อหุ้นที่รายงานนี้ประเมิน (Fair Value)'],
  ['TTM', 'รวม 12 เดือนล่าสุด หรือ 4 ไตรมาสหลังสุด'], ['EV/EBITDA', 'มูลค่ากิจการรวมหนี้ เทียบกำไรก่อนดอกเบี้ย ภาษี และค่าเสื่อม ยิ่งต่ำยิ่งถูก'], ['EV/Sales', 'มูลค่ากิจการรวมหนี้ เทียบยอดขาย มักใช้กับบริษัทที่ยังไม่มีกำไร'], ['EBITDA', 'กำไรก่อนหักดอกเบี้ย ภาษี และค่าเสื่อม'],
  ['P/E', 'ราคาหุ้นหารกำไรต่อหุ้น: จ่ายกี่บาทเพื่อกำไร 1 บาทต่อปี'], ['P/BV', 'ราคาหุ้นเทียบมูลค่าทางบัญชีต่อหุ้น'], ['P/S', 'ราคาหุ้นเทียบยอดขายต่อหุ้น'], ['EPS', 'กำไรสุทธิต่อหุ้น 1 หุ้น'], ['BVPS', 'มูลค่าทางบัญชีต่อหุ้น คือสินทรัพย์หักหนี้สิน หารจำนวนหุ้น'],
  ['ROE', 'กำไรเทียบเงินของผู้ถือหุ้น บอกว่าใช้ทุนเก่งแค่ไหน'], ['ROA', 'กำไรเทียบสินทรัพย์ทั้งหมด'], ['FCF', 'กระแสเงินสดอิสระ: เงินสดที่เหลือหลังจ่ายค่าดำเนินงานและลงทุน'], ['AFFO', 'เงินสดจากการดำเนินงานของ REIT หลังหักค่าบำรุงรักษา ใช้แทนกำไร'], ['FFO', 'เงินสดจากการดำเนินงานของ REIT ใช้แทนกำไร'],
  ['DDM', 'วิธีประเมินมูลค่าจากเงินปันผลที่คาดว่าจะได้ในอนาคต'], ['DCF', 'วิธีประเมินมูลค่าจากเงินสดในอนาคต คิดกลับมาเป็นค่าเงินวันนี้'], ['WACC', 'ต้นทุนเงินทุนเฉลี่ยของบริษัท ใช้เป็นอัตราคิดลด'], ['SOTP', 'ประเมินทีละธุรกิจแล้วรวมกัน'], ['Gordon Growth', 'สูตรคิดมูลค่าจากปันผลที่โตคงที่ทุกปี'],
  ['re-rating', 'ตลาดให้ตัวคูณสูงขึ้นหรือต่ำลงกว่าเดิม ราคาจึงเปลี่ยนแม้กำไรเท่าเดิม'], ['guidance', 'ตัวเลขที่บริษัทคาดการณ์และประกาศเอง'], ['consensus', 'ค่าเฉลี่ยที่นักวิเคราะห์หลายสำนักคาดไว้'], ['Consensus', 'ค่าเฉลี่ยที่นักวิเคราะห์หลายสำนักคาดไว้'], ['backlog', 'งานที่เซ็นสัญญาแล้วแต่ยังไม่ได้รับรู้เป็นรายได้'], ['Backlog', 'งานที่เซ็นสัญญาแล้วแต่ยังไม่ได้รับรู้เป็นรายได้'],
  ['capex', 'เงินลงทุนในโรงงาน อุปกรณ์ หรือระบบ'], ['YoY', 'เทียบกับช่วงเดียวกันของปีก่อน'], ['QoQ', 'เทียบกับไตรมาสก่อนหน้า'], ['Beta', 'ความผันผวนเทียบตลาด มากกว่า 1 คือแกว่งแรงกว่าตลาด'], ['NIM', 'ส่วนต่างระหว่างดอกเบี้ยรับกับดอกเบี้ยจ่ายของธนาคาร'], ['NPL', 'หนี้เสีย คือลูกหนี้ค้างชำระเกิน 90 วัน'], ['ARR', 'รายได้ประจำต่อปีจากลูกค้าที่สมัครใช้งาน'],
  ['non-GAAP', 'ตัวเลขที่บริษัทปรับเองโดยตัดรายการพิเศษออก'], ['GAAP', 'ตัวเลขตามมาตรฐานบัญชีสหรัฐ รวมรายการพิเศษ'], ['upside', 'โอกาสที่ราคาจะขึ้นจากตอนนี้'], ['downside', 'โอกาสที่ราคาจะลงจากตอนนี้'], ['moat', 'ความได้เปรียบที่คู่แข่งแย่งได้ยาก'],
];
const TERM_RE = new RegExp('(?<![A-Za-z0-9/.-])(' + TERMS.map(([t]) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|') + ')(?![A-Za-z0-9/-])', 'g');
const TIP = new Map(TERMS);
const SKIP = new Set(['a', 'button', 'script', 'style', 'svg', 'label', 'h1', 'h2', 'h3', 'summary', 'details', 'table']);
/** ทำให้คำแรกของแต่ละศัพท์ในเนื้อรายงานแตะดูความหมายได้ (หนึ่งครั้งต่อหน้า) */
function glossary(html) {
  const a = html.indexOf('<section id="sec1">'), b = html.lastIndexOf('</section>');
  if (a < 0 || b < a) return html;
  const seen = new Set(), stack = []; let out = '';
  for (const tk of html.slice(a, b).split(/(<!--[\s\S]*?-->|<[^>]+>)/)) {
    if (!tk) continue;
    if (tk[0] === '<') {
      const m = /^<(\/?)([a-z0-9]+)/i.exec(tk);
      if (m && !/\/>$/.test(tk)) { const n = m[2].toLowerCase(), bad = SKIP.has(n) || /class="(?:lab|scale|legend|fin|ta-)/.test(tk);
        if (m[1]) { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].n === n) { stack.length = i; break; } } else if (!/^(br|img|input|hr|meta|link)$/.test(n)) stack.push({ n, bad }); }
      out += tk; continue;
    }
    out += stack.some((s) => s.bad) ? tk : tk.replace(TERM_RE, (t) => (seen.has(t) ? t : (seen.add(t), `<span class="gl" tabindex="0" role="button" title="${escAttr(TIP.get(t))}">${t}</span>`)));
  }
  return seen.size ? html.slice(0, a) + out + html.slice(b) : html;
}
// แตะ → แถบความหมายล่างจอ (title ใช้ไม่ได้บนมือถือ) · การ์ดหลายใบ overflow:hidden จึงลอยติดคำไม่ได้
const TIP_JS = `<script>(function(){var b;function hide(){if(b)b.hidden=true}function show(e){if(!b){b=document.createElement('div');b.id='glb';b.setAttribute('role','status');document.body.appendChild(b)}b.textContent='';var s=document.createElement('b');s.textContent=e.textContent;b.appendChild(s);b.appendChild(document.createTextNode(' '+(e.getAttribute('data-t')||e.title)));b.hidden=false}document.addEventListener('click',function(ev){var g=ev.target.closest&&ev.target.closest('.gl');g?show(g):hide()});document.addEventListener('keydown',function(ev){var g=document.activeElement;if(ev.key==='Escape')hide();else if((ev.key==='Enter'||ev.key===' ')&&g&&g.classList.contains('gl')){ev.preventDefault();show(g)}})})();</script>`;

const STYLE = `<style>${QA.CSS}${RC.CSS}${RF.CSS}${RL.CSS}.note{font-size:14px;color:var(--muted);margin-top:12px;line-height:1.7}.pts{margin:12px 0 0 20px;font-size:14px;color:var(--muted);line-height:1.7}.pts li{margin-bottom:6px}.pts b,.note b{color:var(--ink)}.txt .pts{margin-top:0;color:inherit}.more{margin-top:8px;font-size:14px;color:var(--muted)}.more summary{cursor:pointer;color:var(--blue-d);font-weight:600;padding:8px 0;min-height:40px}.more p{margin-top:4px;line-height:1.7}.zone p{margin-bottom:8px;color:inherit;font-size:inherit}.zone p:last-child{margin-bottom:0}
.stale{font-size:14px;line-height:1.65;background:var(--amber-soft);border-radius:12px;padding:11px 15px;margin-bottom:16px;color:var(--ink)}.stale.low{margin:18px 0 0}.metric .k{display:block}
.fin{margin-top:14px}.fin h3{font-family:var(--display);font-size:16.5px;font-weight:700}.fin .note{margin-top:4px}.fin-w{overflow-x:auto;margin-top:10px}.fin table{width:100%;border-collapse:collapse;font-size:14.5px;font-variant-numeric:tabular-nums}.fin th,.fin td{padding:9px 10px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap}.fin th:first-child{text-align:left;font-weight:600}.fin thead th{font-size:13px;color:var(--muted);font-weight:600}.fin td small{display:block;font-size:12px;line-height:1.3}.fin .src{font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.6}
.gl{text-decoration:underline dotted;text-underline-offset:3px;cursor:help}#glb{position:fixed;left:12px;right:12px;bottom:14px;z-index:200;max-width:620px;margin:0 auto;background:#14161c;color:#fff;border-radius:14px;padding:14px 18px;font-size:15px;line-height:1.6;box-shadow:0 10px 34px rgba(0,0,0,.35)}#glb[hidden]{display:none}
.card .xtab{margin:12px 0;border-collapse:collapse;font-size:14.5px;line-height:1.5;font-variant-numeric:tabular-nums}.xtab th,.xtab td{padding:9px 12px;text-align:right;border-bottom:1px solid var(--line)}.xtab th{font-size:13px;font-weight:600;color:var(--muted);vertical-align:bottom}.xtab th:first-child,.xtab td:first-child{text-align:left;padding-left:0}.xnote{font-size:14px;line-height:1.7;color:var(--muted)}.scn li span:first-child{flex:none}
@media(max-width:760px){.xtab th,.xtab td{padding:8px 6px}.xtab{font-size:14px}.xtab td:first-child{min-width:62px}.trail a{padding:10px 0}.tag{padding-top:8px;padding-bottom:8px}.fin{padding:16px 13px}.fin th,.fin td{padding:8px 5px;font-size:13.5px}.fin thead th{font-size:12px}}@media(max-width:480px){.fin th,.fin td{padding:8px 3px;font-size:13px}.fin thead th{font-size:12px;white-space:normal;vertical-align:bottom}}/* มือถือ: การ์ดข้อมูลสำคัญ 2 ใบต่อแถว หน้าสั้นลงเกือบหน้าจอละครึ่ง */@media(min-width:340px) and (max-width:480px){.g4{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.g4 .metric{padding:13px 13px}.g4 .metric .v{font-size:20px;letter-spacing:-.5px;overflow-wrap:anywhere}.g4 .metric .d{font-size:12.5px}}@media print{.more>*{display:block}#glb{display:none}}</style>`;

// ── หน้าที่มีดีลค้าง: ตัดวลีที่เคยบอกตัวเลข MOS ออกทั้งวลี (deal-notice.js แทน token ด้วยคำว่า HIDDEN กลางประโยค) ──
// เหลือไว้เฉพาะช่องสรุปที่ทั้งช่องคือคำนี้
const H = DN.HIDDEN, MOS_WORD = '(?:ส่วนเผื่อความปลอดภัย|ส่วนเผื่อ|Margin of Safety|margin of safety|MOS)(?:\\s*\\d+%)?(?:ติดลบ)?';
const DEAL_CUTS = [
  [new RegExp(`\\s*\\([^()<>]*${H}[^()<>]*\\)`, 'g'), ''],                                            // (MOS …)
  [new RegExp(`${MOS_WORD}\\s*${H}\\s*(?=เทียบ)`, 'g'), 'ราคา'],                                       // MOS … เทียบ FV
  [new RegExp(`\\s*(?:⇒\\s*|(?:หรือ|และ)\\s*)?(?:โซน\\s*)?(?:คิดเป็น|ทำให้|ให้)?\\s*${MOS_WORD}\\s*(?:อยู่)?(?:ที่)?\\s*${H}(\\s*(?=[•·—⇒<])|)`, 'g'), (m, end) => (end === '' ? ' ·' : end)],
  [new RegExp(`(?<=[>•·—⇒\\s])[^\\s<>•·—⇒=]+\\s*=\\s*${H}[^<•·—⇒]*`, 'g'), ''],                       // โซนน่าสนใจ = …
  [new RegExp(`[^<>•·—⇒]*${H}[^<>•·—⇒]*[•·—⇒]?`, 'g'), ''],                                            // รูปอื่น: ทั้งประโยค
];
function dropHidden(html) {
  const cell = `<div class="v">${H}</div>`;
  return html.split(cell).map((s) => DEAL_CUTS.reduce((h, [re, to]) => (h.includes(H) ? h.replace(re, to) : h), s)).join(cell);
}

/** ctx = { r, zones, fin, category, money, more } — เรียกครั้งเดียวต่อหน้า (มี STYLE แล้ว = คืนเดิม) */
function enhance(html, ctx) {
  const nav = html.indexOf('</nav>', html.indexOf('<nav id="secnav"')), hd = html.indexOf('</head>');
  if (html.includes('class="sumbox') || html.indexOf('<nav id="secnav"') < 0 || hd < 0 || !html.includes('<section id="sec1">')) return html;
  if (ctx.r.deal) html = dropHidden(html);
  const box = summaryBox(html, ctx), fin = finTable(ctx.fin, { symbol: ctx.r.symbol, category: ctx.category });
  // ใต้สรุป (หุ้นมีดีลไม่มีสรุป = ก่อนส่วนแรก): ตัวเลขคิดอย่างไร และแจ้งที่ผิดที่ไหน
  const trust = RL.trust(ctx.r.symbol);
  html = html.slice(0, nav + 6) + (box ? '\n' + box + '\n' + trust : '') + html.slice(nav + 6);
  if (!box) html = html.replace('<section id="sec1">', (m) => trust + '\n  ' + m);
  if (fin) { const e = html.indexOf('</section>', html.indexOf('<section id="sec1">')); html = html.slice(0, e) + fin + '\n  ' + html.slice(e); }
  html = RF.shorten(RC.cards(glossary(thaiLabels(readable(markStale(RL.returns(html, ctx.r), ctx))))));
  html = html.replace('</head>', () => STYLE + '\n</head>');
  const bi = html.lastIndexOf('</body>');
  return bi < 0 ? html : html.slice(0, bi) + TIP_JS + RC.JS + '\n' + html.slice(bi);
}

module.exports = { finFacts, enhance, splitPoints, noteHtml, finTable, verdictOf, dropHidden, summaryBox, resultsDate, contradicts, glossary, thaiLabels, brief, LABELS, TERMS, thDate };
