'use strict';
/** ตัวคูณสิ้นปีจากหน้า company-highlights ของ SET (แฟ้มข่าว `history[]`) → มัธยฐาน P/E · P/BV ที่โค้ดคำนวณเอง ก่อนเรียก AI
 *  ผู้ค้นคัดแค่ตัวเลขรายปี ไม่คิดมัธยฐาน · P/E ของหุ้นไทยใช้ราคาสิ้นปีจาก SET ทุกตัวเมื่อมีครบ แทนมัธยฐานจากราคาเฉลี่ยรายปีของ prep (บริสุทธิ์ทั้งไฟล์) */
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
function measure(news, kind, today, spread = STABLE) {
  const s = samples(news, kind, today), v = s.map((x) => x.multiple);
  if (v.length < MIN || Math.max(...v) / Math.min(...v) > spread) return null;
  return { value: round(median(v)), window: `FY${s[s.length - 1].date.slice(0, 4)}–FY${s[0].date.slice(0, 4)}`, samples: s };
}
/** ปีที่ prep ตัดออกเพราะขาดทุนหรือกำไรเกือบศูนย์ · P/E สิ้นปีของ SET ใช้กำไร 12 เดือนก่อนหน้า จึงยังโชว์ค่าที่พองได้ (GPSC 2565: prep 218x ตัดออก · SET 82.5x) */
const badYears = (pack) => new Set([...(pack?.text || '').matchAll(/^\s+(\d{4})-\d{2}-\d{2}\s+(?:EPS [^\n]*⛔ ตัดออก|— ข้าม: EPS ≤ 0)/gm)].map((x) => x[1]));
/** ใส่ค่าที่วัดได้ลง pack ให้ด่านและ prompt ใช้ชุดเดียวกัน
 *  prep มีมัธยฐาน P/E อยู่แล้ว = แทนด้วยสิ้นปีของ SET ได้แม้แกว่งเกิน 3 เท่า (ชุดของ prep ก็แกว่งแบบเดียวกัน เปลี่ยนแค่ฐานราคา) · BAM เฉลี่ยรายปี 21.4x สิ้นปี 13.2x */
function apply(pack, news, today) {
  const bad = badYears(pack), clean = news?.history ? { ...news, history: news.history.filter((x) => !bad.has(String(x.date).slice(0, 4))) } : news;
  const pe = measure(clean, 'pe', today, pack.peMedian ? Infinity : STABLE), pbv = measure(news, 'pbv', today);
  if (pe) { pack.peMedian = pe.value; pack.peSamples = pe.samples; pack.peWindow = pe.window; }
  pack.pbvCheck = measure(news, 'pbv', today, Infinity)?.value ?? null;   // ใช้เทียบกับ P/E เท่านั้น ห้ามใช้เป็นขา FV (BGC แกว่ง 3.1 เท่าแล้วหลุดด่าน)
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
/** EPS ที่ขา P/E ปรับฐานแล้วพร้อมเหตุผล (รวมขาบริบท) | null */
const normalEps = (doc) => { const l = (doc.legs || []).find((x) => x?.method === 'pe' && x.override?.eps > 0 && String(x.override.why || '').trim().length >= 10); return l ? l.override.eps : null; };
/** P/E กับ P/BV ที่วัดได้ชี้คนละฝั่งของราคาและห่างกันเกิน 2 เท่า = มูลค่าจะเป็นผลของการเลือกวิธี → ข้อความ | null (บริสุทธิ์)
 *  before = ร่างก่อนเข้า AI: ใช้ป้ายฐาน EPS ของร่างนั้น (เปลี่ยนป้ายเพื่อหลบด่านไม่ได้) และ override.eps ที่ค้างมาจากใบเดิมไม่นับว่าปรับฐานแล้ว */
function conflict(doc, pack, px, before) {
  const f = doc.fundamentals, basis = (before || doc).fundamentals.epsBasis, fixed = normalEps(doc), eps = fixed != null && !(before && normalEps(before) === fixed) ? fixed : f.eps;
  if (!pack?.pbvCheck || !pack.peMedian || !/^(gaap-ttm|ifrs)$/.test(basis || '') || !(eps > 0) || !(f.bvps > 0)) return null;
  const pe = pack.peMedian * eps, pbv = pack.pbvCheck * f.bvps;
  if (Math.max(pe, pbv) / Math.min(pe, pbv) <= GAP || (pe - px) * (pbv - px) >= 0) return null;
  return `ตัวคูณที่วัดได้ขัดกัน: P/E ${pack.peMedian}x ให้ ${pe.toFixed(2)} แต่ P/BV ${pack.pbvCheck}x ให้ ${pbv.toFixed(2)} อยู่คนละฝั่งของราคา ${px} ใบเดิมอยู่ต่อ`;
}
/** ด่านก่อนเรียก AI · มีรายการพิเศษในกำไร = ให้ AI ปรับฐาน EPS ก่อน แล้ว conflict() ตรวจซ้ำหลัง AI ตอบ (BAM · BGC เคยหลุดเพราะไม่มีรอบหลัง) */
function clash(doc, pack, news, px) {
  if ((news?.oneOffs || []).some((x) => x.material !== false)) return null;
  const why = conflict(doc, pack, px, doc);
  return why && `${why} (ไม่เรียก AI)`;
}
/** จำนวนสิ้นปีที่หุ้นมีได้มากที่สุดตามตารางราคาของ prep · ปีที่ราคาไม่ครบ = ยังไม่เข้าตลาดหรือเพิ่งเข้า (SAV เข้า ก.ย. 2566 มีสิ้นปี 2566 · NEO ปี 2567 มีราคา 8 เดือน จึงไม่มีสิ้นปี 2566) | null = ไม่รู้ */
function yearEnds(pack) {
  const all = [...(pack?.text || '').matchAll(/^\s+(\d{4})-\d{2}-\d{2}\s+(EPS [^\n]*|— ข้าม[^\n]*)$/gm)], cut = all.findIndex((x) => /ราคาไม่ครอบคลุมงวด/.test(x[2]));
  if (cut < 0) return null;
  const months = cut ? +(all[cut - 1][2].match(/\((\d+) เดือน\)/) || [])[1] : NaN;
  return cut + (months <= 9 ? 0 : 1);
}
const FAR = 35;
/** วัดตัวคูณของตัวเองไม่ได้เลยทั้ง P/E และ P/BV และร่างห่างราคาเกิน 35% แล้ว = ส่วนเผื่อเกิน 40% ไม่มีทางมีพยาน → พักก่อนเรียก AI (NEO +44% · WORK +38%) | null
 *  รู้ว่าวัดไม่ได้เมื่อค้นประวัติจาก SET แล้ว หรือหุ้นเข้าตลาดไม่ถึง 3 สิ้นปี (ตัดได้ก่อนส่งค้น) */
function unmeasured(pack, news, mos) {
  const years = yearEnds(pack), young = years != null && years < MIN;
  if (pack.peMedian || pack.pbvMedian || !(news?.history?.length || young) || !(Math.abs(mos) > FAR)) return null;
  return `${young ? `เข้าตลาดมาไม่ถึง ${MIN} สิ้นปี` : 'ประวัติ P/E และ P/BV จาก SET วัดมัธยฐานไม่ได้'} และร่างจากงบใหม่ห่างราคา ${Math.round(mos)}% ไม่มีตัวคูณที่วัดได้มายืนยัน ใบเดิมอยู่ต่อ (ไม่เรียก AI)`;
}
/** บรรทัดใน DATA ของ prompt */
const line = (pack) => [pack.peWindow && `P/E above = SET year-end; medianWindow "${pack.peWindow}"`,
  pack.pbvWindow && `P/BV history (SET year-end) ${pack.pbvSamples.map((x) => `${x.date.slice(0, 4)} ${x.multiple}x`).join(' · ')} · median ${pack.pbvMedian}x · medianWindow "${pack.pbvWindow}"`].filter(Boolean).join('\n');
module.exports = { measure, apply, anchor, conflict, clash, unmeasured, yearEnds, line };
