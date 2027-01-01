'use strict';
/**
 * deal-notice.js — หุ้นที่มีดีลซื้อกิจการค้างอยู่ (deals.json): ป้ายแจ้งดีลแทน MOS ตอน build
 *
 * ราคาหุ้นกลุ่มนี้ขึ้นกับเงื่อนไขดีล ไม่ใช่มูลค่าของบริษัทแบบอิสระ ⇒ MOS ที่คำนวณอัตโนมัติชวนเข้าใจผิด
 * แสดงที่มาเป็นชื่อโดเมน ไม่ใช่ลิงก์ (check-site ห้าม URL ภายนอกในหน้า)
 * แตะเฉพาะ dist/ — ไม่เขียน reports/ (freshHash/`updated`/cron ไม่เปลี่ยน)
 * ปิดดีล/ดีลล้ม = ลบ entry ใน deals.json
 * until = วันสุดท้ายของคำเสนอซื้อ: พ้นแล้วป้ายบอกว่าหมดระยะเวลาและกำลังตรวจผล ห้ามบอกผลเอง
 * review = วันที่ต้องกลับมาตรวจดีล (เช่นวันครบกำหนดสัญญาที่ขยายได้) ใช้เตือนใน tools/check-deals.js เท่านั้น ไม่เปลี่ยนหน้า
 * จุดที่ต้องแทนทุกจุดต้องเจอ ไม่เจอ = throw (กัน MOS หลุดกลับมาเงียบ ๆ เมื่อ template เปลี่ยน)
 */
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', 'deals.json');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y + 543}`; };
const thaiToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });

/** ดีลที่พ้นวันสุดท้ายแล้ว: ข้อความบนหน้าต้องไม่พูดเหมือนยังรับซื้ออยู่ และไม่เดาผล (บริสุทธิ์) */
function asOf(d, today) {
  if (!d.until || d.until >= today) return d;
  return { ...d, ended: true, headline: `คำเสนอซื้อจาก ${d.acquirer} สิ้นสุดระยะเวลาแล้วเมื่อ ${thDate(d.until)} กำลังตรวจผล`, chip: 'หมดเวลาเสนอซื้อ รอผล' };
}

function validateDeals(deals) {
  const errs = [];
  for (const [sym, d] of Object.entries(deals)) {
    for (const k of ['acquirer', 'terms', 'status']) if (typeof d[k] !== 'string' || !d[k].trim()) errs.push(`${sym}.${k} ว่าง`);
    for (const k of ['headline', 'chip', 'follow']) if (d[k] !== undefined && (typeof d[k] !== 'string' || !d[k].trim())) errs.push(`${sym}.${k} ว่าง`);
    if (!['cash', 'stock'].includes(d.basis)) errs.push(`${sym}.basis ต้องเป็น cash|stock`);
    if (!/^https:\/\/[^\s"<>]+$/.test(d.source || '')) errs.push(`${sym}.source ต้องเป็น https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checked || '')) errs.push(`${sym}.checked ต้องเป็น YYYY-MM-DD`);
    for (const k of ['until', 'review']) if (d[k] !== undefined && !isDay(d[k])) errs.push(`${sym}.${k} ต้องเป็นวันที่จริงแบบ YYYY-MM-DD`);
  }
  return errs;
}
function loadDeals(file, today = thaiToday()) {
  let raw;
  try { raw = fs.readFileSync(file || FILE, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  const deals = JSON.parse(raw);
  const errs = validateDeals(deals);
  if (errs.length) throw new Error('deals.json: ' + errs.join(' · '));
  return Object.fromEntries(Object.entries(deals).map(([s, d]) => [s, asOf(d, today)]));
}

const HIDDEN = 'ไม่แสดงระหว่างมีดีล';
const why = (d) => d.ended ? 'ยังไม่มีผลอย่างเป็นทางการในหน้านี้ ราคาหุ้นอาจยังขึ้นกับผลของดีล'
  : d.basis === 'cash'
  ? 'ราคาหุ้นตอนนี้ขึ้นกับราคาที่ผู้ซื้อเสนอและโอกาสที่ดีลจะสำเร็จ'
  : `ราคาหุ้นตอนนี้ขึ้นกับราคาหุ้นของ ${d.acquirer} และโอกาสที่ดีลจะสำเร็จ`;

function must(html, re, to, what, sym) {
  const hits = html.match(new RegExp(re.source, 'g')) || [];
  if (hits.length !== 1) throw new Error(`deal-notice ${sym}: หาจุด "${what}" เจอ ${hits.length} แห่ง (ต้อง 1)`);
  return html.replace(re, to);
}

/** ใช้กับ source ก่อน expandReport (ยังเป็น token {{rd:…}}) */
function applyDeal(src, d, sym) {
  let h = src;
  const banner = `
<aside class="deal-notice" role="note" style="max-width:1080px;margin:18px auto 0;padding:16px 20px;border:1px solid #f0b429;border-left-width:6px;border-radius:14px;background:#fff8e1;color:#4a3500;line-height:1.7">
  <b style="font-size:17px">${esc(d.headline || `กำลังถูกซื้อกิจการโดย ${d.acquirer}`)}</b><br>
  ${esc(d.terms)} · ${esc(d.status)}<br>
  ${esc(why(d))} จึงไม่แสดง MOS · มูลค่าเหมาะสม ฉาก 3 ปี และบทสรุปในหน้านี้ประเมินบริษัทแบบไม่มีดีล ·
ที่มา: ${esc(new URL(d.source).hostname)} (ตรวจล่าสุด ${esc(d.checked)})
</aside>`;
  h = must(h, /<\/header>/, () => '</header>' + banner, 'header', sym);
  h = must(h, /<div class="mos-verdict \{\{rd:mosClass\}\}">\s*<div class="big">\{\{rd:mos\}\}<\/div>\s*<div class="txt">[\s\S]*?<\/div>\s*<\/div>\s*<div class="grid g3">[\s\S]*?<\/div>\s*<div class="calc">/,
    () => `<div class="mos-verdict ok">
        <div class="big" style="font-size:26px">มีดีล</div>
        <div class="txt"><b>ไม่แสดง MOS ระหว่างรอดีล</b><br>${esc(d.headline || `${d.acquirer} กำลังซื้อกิจการ`)} ${esc(d.terms)} ${esc(why(d))}</div>
      </div>
      <div class="calc" hidden style="display:none">`, 'กล่อง MOS', sym);
  h = must(h, /<div class="vcell"><div class="k">ส่วนต่างจากราคา<\/div><div class="v \{\{rd:mosClass\}\}">[^<]*<\/div><\/div>/,
    () => `<div class="vcell"><div class="k">ส่วนต่างจากราคา</div><div class="v">${HIDDEN}</div></div>`, 'ช่องสรุปส่วนต่าง', sym);
  h = must(h, /<div class="zone">[\s\S]*?<\/div>/,
    () => `<div class="zone">\n        <b>กลยุทธ์:</b> ไม่ใช้จุดซื้อจาก MOS ระหว่างรอดีล ติดตาม${esc(d.follow || 'มติผู้ถือหุ้น การอนุมัติของหน่วยงานกำกับ และเงื่อนไขปิดดีล').replace(/([0-9A-Za-z)])$/, '$1 ')}แทน\n      </div>`, 'กลยุทธ์', sym);
  h = h.replace(/\{\{rd:mos(20|30)\}\}<br><small>MOS \1%<\/small>/g, '');   // ขีด MOS ใต้แถบราคา
  return h.replace(/\{\{rd:mos(?:20|30)?\}\}/g, HIDDEN);                    // สำเนาใน prose
}

/** ใช้หลัง expandReport: การ์ดหน้าแรกกับ stock-meta ต้องตรงกัน (check-site) */
function clearMeta(html, sym) {
  return must(html, /(<script type="application\/json" id="stock-meta">)([\s\S]*?)(<\/script>)/, (_, a, j, z) => {
    const m = JSON.parse(j);
    m.mos = null; m.upside = null;
    return a + '\n' + JSON.stringify(m, null, 2).replace(/</g, '\\u003c') + '\n' + z;
  }, 'stock-meta', sym);
}
const clearMetrics = (m) => (m ? { ...m, mos: null, upside: null } : m);

module.exports = { HIDDEN, loadDeals, asOf, thaiToday, thDate, validateDeals, applyDeal, clearMeta, clearMetrics };
