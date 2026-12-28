'use strict';
/** ตัวคูณสิ้นปีจากหน้า company-highlights ของ SET (แฟ้มข่าว `history[]`) → มัธยฐาน P/E · P/BV ที่โค้ดคำนวณเอง ก่อนเรียก AI
 *  ผู้ค้นคัดแค่ตัวเลขรายปี ไม่คิดมัธยฐาน · ค่าที่ prep วัดได้แล้วไม่ถูกแทน (บริสุทธิ์ทั้งไฟล์) */
const MIN = 3, PE_CAP = 100, STABLE = 3, GAP = 2;   // PE_CAP = เกณฑ์ปีกำไรเกือบศูนย์ของ median-multiples.js
const TYPED = /^(author|peer|sector)$/;
const isFv = (l) => l.role !== 'context';
const near = (a, b, d) => Number.isFinite(a) && Number.isFinite(b) && b !== 0 && Math.abs(a / b - 1) <= d;
const round = (x) => Math.round(x * 100) / 100;
const median = (v) => { const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const official = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /^(www\.)?set\.or\.th$/.test(x.hostname); } catch (_) { return false; } };

/** สิ้นปีที่ปิดแล้วเท่านั้น (คอลัมน์ล่าสุดของ SET คือราคาวันนี้ ไม่ใช่ประวัติ) · P/BV ต้องตรงกับราคา ÷ BVPS ของแถวเดียวกัน (กันคัดผิดคอลัมน์) */
function samples(news, kind, today) {
  const seen = new Set();
  return (news?.history || []).filter((x) => official(x.url) && /^\d{4}-12-(2[4-9]|3[01])$/.test(x.date || '') && x.date.slice(0, 4) < today.slice(0, 4))
    .filter((x) => (kind === 'pe' ? x.pe > 0 && x.pe <= PE_CAP : x.pbv > 0 && near(x.price / x.bvps, x.pbv, 0.05)))
    .filter((x) => !seen.has(x.date.slice(0, 4)) && seen.add(x.date.slice(0, 4)))
    .map((x) => ({ date: x.date, multiple: x[kind] })).sort((a, b) => (a.date < b.date ? 1 : -1));
}
/** { value, window, samples } | null · ไม่ถึง 3 ปี หรือค่าสูงสุดเกิน 3 เท่าของต่ำสุด = ไม่มีระดับปกติให้ใช้ */
function measure(news, kind, today) {
  const s = samples(news, kind, today), v = s.map((x) => x.multiple);
  if (v.length < MIN || Math.max(...v) / Math.min(...v) > STABLE) return null;
  return { value: round(median(v)), window: `FY${s[s.length - 1].date.slice(0, 4)}–FY${s[0].date.slice(0, 4)}`, samples: s };
}
/** ใส่ค่าที่วัดได้ลง pack ให้ด่านและ prompt ใช้ชุดเดียวกัน */
function apply(pack, news, today) {
  const pe = pack.peMedian ? null : measure(news, 'pe', today), pbv = measure(news, 'pbv', today);
  if (pe) { pack.peMedian = pe.value; pack.peSamples = pe.samples; pack.peWindow = pe.window; }
  if (pbv) { pack.pbvMedian = pbv.value; pack.pbvSamples = pbv.samples; pack.pbvWindow = pbv.window; }
  return pack;
}
const NAME = { pe: 'P/E', pbv: 'P/BV' }, BASE = { pe: 'EPS TTM', pbv: 'BVPS ล่าสุด' };
const thaiYear = (d) => +d.slice(0, 4) + 543;
/** แทนตัวคูณที่ผู้เขียน/กลุ่มตั้ง หรือมัธยฐานที่โค้ดยืนยันไม่ได้ ด้วยค่าที่วัดจาก SET → { doc, changed } · ตำแหน่งขาเดิม token {{legN}} จึงไม่เลื่อน
 *  ทั้งใบไม่มีขาที่วัดได้เลย → ขา declared ใช้วิธีที่ยังว่าง และ P/BV จาก g,r ใช้มัธยฐานแทน · มีขาที่วัดได้แล้ว → declared เปลี่ยนเฉพาะเมื่อป้ายบอกวิธีนั้นเอง */
function anchor(draft, pack, unproved) {
  const doc = structuredClone(draft), f = doc.fundamentals, changed = [], fv = doc.legs.filter(isFv);
  const can = { pe: !!pack.peWindow && f.eps > 0 && ['gaap-ttm', 'ifrs'].includes(f.epsBasis), pbv: !!pack.pbvWindow && f.bvps > 0 };
  const typed = (l) => l.method === 'declared' || TYPED.test(l.inputs?.multipleSource || '');
  const none = !fv.some((l) => l.inputs?.multipleSource === 'median5y' && !unproved(l)), free = (k) => can[k] && !doc.legs.some((l) => isFv(l) && l.method === k);
  doc.legs.forEach((l, i) => {
    if (!isFv(l)) return;
    let kind = null;
    if (NAME[l.method]) { if (can[l.method] && (l.inputs?.multiple == null ? none : typed(l) || (l.inputs.multipleSource === 'median5y' && unproved(l)))) kind = l.method; }
    else if (l.method === 'declared') kind = /P\/BV?\b/i.test(l.label || '') ? (free('pbv') ? 'pbv' : null) : /P\/E\b/i.test(l.label || '') ? (free('pe') ? 'pe' : null) : none ? ['pe', 'pbv'].find(free) || null : null;
    if (!kind) return;
    const s = pack[`${kind}Samples`], value = pack[`${kind}Median`], was = l.method === 'declared' ? `declared ${l.inputs?.value}` : l.inputs?.multiple == null ? 'P/BV from g,r' : `${l.inputs.multiple}x (${l.inputs.multipleSource})`;
    const { override, ...rest } = l;
    doc.legs[i] = { ...rest, ...(override && override[kind === 'pe' ? 'eps' : 'bvps'] != null ? { override } : {}), method: kind, label: `${NAME[kind]} มัธยฐานสิ้นปี`, inputs: { multiple: value, multipleSource: 'median5y', medianWindow: pack[`${kind}Window`] }, ...(l.family ? { family: 'market' } : {}),
      note: `มัธยฐาน ${NAME[kind]} สิ้นปี ${thaiYear(s[s.length - 1].date)}–${thaiYear(s[0].date)} จาก SET (${[...s].reverse().map((x) => `${x.multiple}x`).join(', ')}) × ${BASE[kind]} · ใช้ได้ ${s.length} ปี` };
    if (kind === 'pe' && f.peAvg5y != null) f.peAvg5y = value;
    changed.push(`legs[${i}]: ${was} → ${NAME[kind]} ${value}x, year-end median measured by code (${pack[`${kind}Window`]})`);
  });
  return { doc, changed };
}
/** P/E กับ P/BV ที่วัดได้ชี้คนละฝั่งของราคาและห่างกันเกิน 2 เท่า = ใบใหม่จะเป็นผลของการเลือกวิธี → พักก่อนเรียก AI | null
 *  มีรายการพิเศษในกำไร = P/E อาจเพี้ยนเพราะฐานกำไร ให้ AI ปรับฐานก่อน */
function clash(doc, pack, news, px) {
  const f = doc.fundamentals, cur = /^(gaap-ttm|ifrs)$/.test(f.epsBasis || '');
  if (!pack.pbvWindow || !pack.peMedian || !cur || !(f.eps > 0) || !(f.bvps > 0) || (news?.oneOffs || []).some((x) => x.material !== false)) return null;
  const pe = pack.peMedian * f.eps, pbv = pack.pbvMedian * f.bvps;
  if (Math.max(pe, pbv) / Math.min(pe, pbv) <= GAP || (pe - px) * (pbv - px) >= 0) return null;
  return `ตัวคูณที่วัดได้ขัดกัน: P/E ${pack.peMedian}x ให้ ${pe.toFixed(2)} แต่ P/BV ${pack.pbvMedian}x ให้ ${pbv.toFixed(2)} อยู่คนละฝั่งของราคา ${px} ใบเดิมอยู่ต่อ (ไม่เรียก AI)`;
}
/** บรรทัดใน DATA ของ prompt */
const line = (pack) => [pack.peWindow && `P/E above = SET year-end; medianWindow "${pack.peWindow}"`,
  pack.pbvWindow && `P/BV history (SET year-end) ${pack.pbvSamples.map((x) => `${x.date.slice(0, 4)} ${x.multiple}x`).join(' · ')} · median ${pack.pbvMedian}x · medianWindow "${pack.pbvWindow}"`].filter(Boolean).join('\n');
module.exports = { measure, apply, anchor, clash, line };
