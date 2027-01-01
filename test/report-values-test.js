'use strict';
const assert = (c, m) => { n++; if (c) return; fails++; console.error('✗ ' + m); };
let n = 0, fails = 0;
const RV = require('../tools/report-values.js');
const DV = require('../tools/derived-values.js');

const sm = { symbol: 'BBL', currency: 'THB', price: 188, fairValue: 195, mos: 3.6, upside: 3.7, pe: 8.67, dividendYield: 6.4, roe: 7.3 };
const rd = () => ({
  v: 2, fv: 195,
  values: { px: 188, priceDate: '2026-09-11', dateEra: 'BE', chgSuffix: 'รอบปี', fvLow: 180, fvHigh: 210, analystTgt: 205, eps: 21.7,
    shares: 1909000000, revenue: 140e9, dps: 12, bvps: 260, baseEps: 21.7,
    scenarios: [{ tgt: 160, div: 36 }, { tgt: 230, div: 36 }, { tgt: 300, div: 36 }], scnBasis: { years: 3, divIncluded: true, perYear: 'cagr' } },
  theme: { accent: '#1a73e8', chgBg: 'var(--green-soft)', chgColor: '#137333' },
  chart: { data: [['ก.ย.25', 150], ['ต.ค.25', 160], ['ก.ย.26', 188]], min: 120, max: 240, grid: [150, 200], currency: '฿', highlight: [0, 2] },
  gauge: { min: 120, max: 240 },
});

// ── derive ──
// หมายเหตุ: mosText/upside ใช้ DV.fmtMos ของจริง (abs>=2% → ปัดเป็นจำนวนเต็ม) ⇒ 3.59%/3.72% ปัดเป็น "+4%" ทั้งคู่
// (ไม่ใช่ "+3.6%"/"+3.7%" ตามค่า sm.mos/sm.upside ที่เป็นแค่ fixture คนละที่มา) — แก้ค่าคาดหวังให้ตรงกติกาจริงของ DV.fmtMos
// chg.text: derive() ห่อ v.chgSuffix ด้วยวงเล็บก่อนส่งเข้า annualChg (cron ส่ง '(รอบปี)'/'(ตั้งแต่ IPO)' เสมอ — E35 ตรวจรูปนี้)
// ⇒ "▲ +25.3% (รอบปี)" มีวงเล็บ · ส่วน RV.annualChg ที่เรียกตรง (ท้ายไฟล์นี้) รับ suffix ดิบตามที่ผู้เรียกส่งมา ไม่ได้ห่อเอง
{
  const d = RV.derive(rd(), sm);
  assert(d.cur === '฿', 'cur จาก stock-meta.currency');
  assert(Math.abs(d.mos - 3.59) < 0.01 && d.mosText === '+4%' && d.mosShown === 4, 'mos/mosText/mosShown ' + d.mosText);
  assert(d.mosClass === 'ok', 'mosClass ok (−10 ถึง 20)');
  assert(d.mos20 === 156 && d.mos30 === 136.5, 'mos20/30');
  assert(Math.abs(d.upside - 3.7234) < 0.01, 'upside numeric: ' + d.upside);
  assert(d.chg.text === '▲ +25.3% (รอบปี)' && d.chg.dir === 'up', 'chg จาก chart.data: ' + d.chg.text);
  assert(d.priceDate.text === '11 ก.ย. 2569', 'priceDate พ.ศ.: ' + d.priceDate.text);
  assert(Math.abs(d.pe - 188 / 21.7) < 1e-9 && Math.abs(d.mcap - 188 * 1909e6) < 1 && Math.abs(d.yield - 12 / 188 * 100) < 1e-9 && Math.abs(d.pbv - 188 / 260) < 1e-9, 'pe/mcap/yield/pbv');
  assert(Math.abs(d.ps - 188 * 1909e6 / 140e9) < 1e-9, 'ps');
  assert(Math.abs(d.analystPct - (205 - 188) / 188 * 100) < 1e-9, 'analystPct');
  const s = d.scenarios;
  assert(s.length === 3 && Math.abs(s[0].total - ((160 + 36 - 188) / 188 * 100)) < 1e-9 && s[0].cls === 'pos', 'scenario total รวมปันผล: ' + s[0].total);
  // ★ Task 9 fix1: perYear คิดจาก total ที่ "ปัดตามที่จะโชว์จริง" (round-trip ผ่าน DV.fmtMos) ไม่ใช่ total ดิบ —
  //   ให้ฐานเดียวกับ derived-values.js:scenarioPlan() (เดิมทั้งสองไฟล์ไม่ตรงกัน — ดู pin block ท้ายไฟล์นี้)
  const total0Shown = parseFloat(DV.fmtMos(s[0].total).replace('−', '-').replace('%', ''));
  assert(Math.abs(s[0].perYear - ((Math.pow(1 + total0Shown / 100, 1 / 3) - 1) * 100)) < 1e-9, 'perYear cagr (ฐาน total ที่ปัดผ่าน fmtMos): ' + s[0].perYear);
}
// ── ศักราชวันที่ราคา (dateEra) — ต้อง render ตาม "ของเดิมในไฟล์" ไม่ใช่บังคับ พ.ศ. เสมอ ──
// คลัง 12 ก.ย. 69 ปนกันจริง (หัวรายงาน BE 737 / CE 171) ⇒ ถ้า hard-code พ.ศ. migration จะเขียนวันที่ที่คนเห็นใหม่ 171 ใบ
{
  const be = rd(), ce = rd(); ce.values.dateEra = 'CE';
  assert(RV.derive(be, sm).priceDate.text === '11 ก.ย. 2569', 'dateEra BE → พ.ศ.: ' + RV.derive(be, sm).priceDate.text);
  assert(RV.derive(ce, sm).priceDate.text === '11 ก.ย. 2026', 'dateEra CE → ค.ศ.: ' + RV.derive(ce, sm).priceDate.text);
  assert(RV.derive(ce, sm).priceDate.era === 'CE' && RV.derive(be, sm).priceDate.iso === '2026-09-11', 'derive คืน era + iso (ตัวเก็บเป็น ค.ศ. เสมอ)');
  assert(RV.renderValues('ราคา ณ {{rd:priceDate}}', ce, sm) === 'ราคา ณ 11 ก.ย. 2026', 'renderValues ตาม dateEra CE');
}
// ── perYear linear / ไม่รวมปันผล / ไม่มี %/ปี ──
{
  const r = rd(); r.values.scnBasis = { years: 3, divIncluded: false, perYear: 'linear' };
  const s = RV.derive(r, sm).scenarios[0];
  // ★ Task 9 fix1: perYear (linear) คิดจาก total ที่ปัดผ่าน fmtMos ไม่ใช่ total ดิบ (ดู pin block ท้ายไฟล์นี้)
  const totalShownLin = parseFloat(DV.fmtMos(s.total).replace('−', '-').replace('%', ''));
  assert(Math.abs(s.total - (160 - 188) / 188 * 100) < 1e-9 && s.cls === 'neg' && Math.abs(s.perYear - totalShownLin / 3) < 1e-9, 'ไม่รวมปันผล + linear (ฐาน total ที่ปัดผ่าน fmtMos): ' + s.perYear);
  r.values.scnBasis.perYear = null;
  assert(RV.derive(r, sm).scenarios[0].perYear === null, 'perYear null');
}
// ── Task 9 fix1 pin: perYear (cagr/linear) ต้องคิดจาก total ที่ปัดผ่าน DV.fmtMos ไม่ใช่ total ดิบ ──────────────
// บั๊กเดิม (report-values.js:122): derive() คิด %/ปี จาก total ดิบ ขณะ derived-values.js:scenarioPlan() (ที่ cron
// healer/W17 ใช้) คิดจาก total ที่ปัดตามความละเอียดที่จะโชว์จริง — ต่างกันได้ถึง 0.17pp พอพลิกเลขที่คนเห็น
// (พบจริงตอน freeze fixture AAPL-v2: Bull +9%→+8% ก่อนแก้) เทสนี้ต้อง "ล้ม" ถ้า derive() ถูก revert กลับไปใช้ total ดิบ
{
  // tgt เลือกให้ total ดิบมีเศษทศนิยมชัด (188 → 196.4 ไม่มีปันผล: total ดิบ ≈ 4.468% ปัด fmtMos ได้ 4% พอดี)
  const rC = rd(); rC.values.scenarios[0] = { tgt: 196.4, div: null }; rC.values.scnBasis = { years: 3, divIncluded: false, perYear: 'cagr' };
  const s0 = RV.derive(rC, sm).scenarios[0];
  const totalRaw = s0.total;
  const totalRounded = parseFloat(DV.fmtMos(totalRaw).replace('−', '-').replace('%', ''));
  assert(Math.abs(totalRaw - totalRounded) > 0.1, 'pin: mutation ให้ total ดิบต่างจาก total ที่ปัดแล้วชัดเจน (ไม่งั้นเทสนี้ผ่านลอย ๆ ไม่ว่า derive() ใช้ฐานไหน): ' + totalRaw + ' vs ' + totalRounded);
  const pyFromRounded = (Math.pow(1 + totalRounded / 100, 1 / 3) - 1) * 100;
  const pyFromRaw = (Math.pow(1 + totalRaw / 100, 1 / 3) - 1) * 100;
  assert(Math.abs(pyFromRounded - pyFromRaw) > 0.01, 'pin: สองฐาน (ดิบ/ปัดแล้ว) ต้องให้ CAGR ต่างกันเกินพอจะจับได้: ' + Math.abs(pyFromRounded - pyFromRaw));
  assert(Math.abs(s0.perYear - pyFromRounded) < 1e-9, 'pin(cagr): derive().perYear = CAGR(total ที่ปัดผ่าน fmtMos) — ฐานเดียวกับ scenarioPlan(): ' + s0.perYear);
  assert(Math.abs(s0.perYear - pyFromRaw) > 0.01, 'pin(cagr): derive().perYear ต้อง "ไม่" เท่ากับ CAGR(total ดิบ) — เท่ากัน = โค้ดถูก revert กลับไปใช้ฐานดิบ (บั๊กเดิม)');

  // linear ต้องได้รับการปัดฐานเดียวกัน ไม่ใช่แค่ cagr
  const rL = rd(); rL.values.scenarios[0] = { tgt: 196.4, div: null }; rL.values.scnBasis = { years: 3, divIncluded: false, perYear: 'linear' };
  const s0L = RV.derive(rL, sm).scenarios[0];
  const totalRoundedL = parseFloat(DV.fmtMos(s0L.total).replace('−', '-').replace('%', ''));
  assert(Math.abs(s0L.perYear - totalRoundedL / 3) < 1e-9, 'pin(linear): perYear = total ที่ปัดผ่าน fmtMos / years: ' + s0L.perYear);
  assert(Math.abs(s0L.perYear - s0L.total / 3) > 0.01, 'pin(linear): perYear ต้อง "ไม่" เท่ากับ total ดิบ / years — เท่ากัน = โค้ดถูก revert กลับไปใช้ฐานดิบ');
}
// ── TOKENS / renderValues ──
{
  const html = '<div class="px">{{rd:px}}</div> <div class="big">{{rd:mos}}</div> class="mos-verdict {{rd:mosClass}}" '
    + 'value="{{rd:pxNum}}" ราคา ณ {{rd:priceDate}} <div class="chg">{{rd:chg}}</div> {{rd:fv}} {{rd:fvLow}}–{{rd:fvHigh}} '
    + '{{rd:mos20}} {{rd:mos30}} {{rd:analystTgt}} ({{rd:analystPct}}) {{rd:pe}}x {{rd:mcap}} {{rd:ps}}x {{rd:yield}} {{rd:pbv}}x '
    + '~{{rd:baseEps}}{{rd:scnNote}} {{rd:sc1tgt}} <div class="ret {{rd:sc1retClass}}">{{rd:sc1ret}}</div> ~{{rd:sc1div}} {{rd:upside}}';
  const out = RV.renderValues(html, rd(), sm);
  assert(out.includes('<div class="px">฿188.00</div>'), 'px render: ' + out.slice(0, 40));
  assert(out.includes('<div class="big">+4%</div>') && out.includes('mos-verdict ok"'), 'mos/mosClass');
  assert(out.includes('value="188"') && out.includes('ราคา ณ 11 ก.ย. 2569'), 'pxNum/priceDate');
  assert(out.includes('▲ +25.3% (รอบปี)'), 'chg');
  assert(out.includes('฿195.00 ฿180.00–฿210.00 ฿156.00 ฿136.50 ฿205.00 (+9%)'), 'fv/กรอบ/mos20/30/analyst: ' + out);
  // yield = 12/188*100 = 6.38297...% → 2dp site-wide (owner decision 24 ก.ย. 69) — was toFixed(1) "6.4%"
  assert(out.includes(' 8.7x ') && out.includes('฿3.59 แสนล้าน') && out.includes(' 2.6x ') && out.includes(' 6.38% ') && out.includes(' 0.72x '), 'การ์ด derive: ' + out);
  assert(out.includes('~฿21.70 • รวมปันผล ฿160.00'), 'baseEps + scnNote + sc1tgt');
  // ★ Task 9 fix1: +1.3%/ปี = CAGR(total ที่ปัดผ่าน fmtMos = +4%) — เดิม (บั๊ก) ได้ +1.4%/ปี จาก CAGR(total ดิบ 4.2553%)
  assert(/class="ret pos">\+4% \(\+1\.3%\/ปี\)<\/div> ~฿36\.00/.test(out), 'sc1ret/class/div: ' + out);
  assert(out.trimEnd().endsWith('+4%'), 'upside (token ท้ายสุด): ' + out.slice(-20));
  assert(!/\{\{rd:/.test(out), 'ไม่เหลือ token');
}
// ── ยาม ──
{
  let threw = '';
  try { RV.renderValues('{{rd:nope}}', rd(), sm); } catch (e) { threw = e.message; }
  assert(/ไม่รู้จัก/.test(threw), 'key ไม่รู้จัก throw: ' + threw);
  threw = '';
  const r = rd(); r.values.analystTgt = null;
  try { RV.renderValues('{{rd:analystTgt}}', r, sm); } catch (e) { threw = e.message; }
  assert(/analystTgt/.test(threw), 'token ที่ค่าเป็น null throw: ' + threw);
  threw = '';
  try { RV.renderValues('{{rd:sc1 tgt}}', rd(), sm); } catch (e) { threw = e.message; }
  assert(/เหลือ/.test(threw), 'token รูปผิด (เหลือ {{rd:) throw: ' + threw);
}
// ── renderValues ต้อง validateValues ก่อน derive (fix จาก review Task 1) ──
// fv:0/priceDate เพี้ยน ต้อง throw ข้อความเจาะจง แทนที่จะปล่อยให้ derive() คำนวณ −Infinity%/NaN เงียบ ๆ
{
  let threw = '';
  const r1 = rd(); r1.fv = 0;
  try { RV.renderValues('{{rd:px}}', r1, sm); } catch (e) { threw = e.message; }
  assert(/fv/.test(threw), 'fv:0 → renderValues throw: ' + threw);
  threw = '';
  const r2 = rd(); r2.values.priceDate = 'bad';
  try { RV.renderValues('{{rd:px}}', r2, sm); } catch (e) { threw = e.message; }
  assert(/priceDate/.test(threw), 'priceDate ผิดรูป → renderValues throw: ' + threw);
}
// ── R9: ใกล้ขอบ 10/20/30 พิมพ์ทศนิยมและไม่ปัดข้ามขอบ ──
{
  const T = [[19.987, '+19.9%'], [19.6, '+19.6%'], [20, '+20%'], [20.02, '+20%'], [20.3, '+20.3%'], [9.7, '+9.7%'], [29.96, '+29.9%'], [-9.98, '−9.9%'], [-10.2, '−10.2%'], [-20.3, '−20%'], [15.4, '+15%'], [20.6, '+21%'], [-0.04, '0%']];
  for (const [v, want] of T) assert(DV.mosText(v) === want && RV.mosBand(parseFloat(want.replace('−', '-'))) === RV.mosBand(v), `mosText(${v}) = ${want}: ${DV.mosText(v)}`);
}
// ── R12: ปัดก่อนแล้วค่อยใส่เครื่องหมาย — ไม่มี "−0.0%" (PHM ZM) ──
{
  assert([-0.04, 0, 0.04].every((v) => DV.fmtMos(v) === '0%') && DV.fmtMos(-0.06) === '−0.1%' && DV.fmtMos(0.06) === '+0.1%' && DV.fmtMos(-12.4) === '−12%', 'fmtMos: ปัดแล้วเป็นศูนย์ = 0%');
  const page = (x) => `<div class="big">0%</div><div class="k">ส่วนต่างจากราคา</div><div class="v bad">MOS ~ ${x}</div>`;
  const p = DV.summaryPlan(page('0%'));
  assert(p.ok && p.want === 'MOS ~ 0%' && p.mos === 0 && !DV.summaryPlan(page('−0.0%')).ok, 'summaryPlan: อ่านและเขียน 0% ได้: ' + JSON.stringify(p));
}
// ── ฉาก MOS ติดลบ/กราฟขาลง (fv < px) + กราฟทรงตัว ──
{
  const r = rd();
  r.fv = 150; r.values.px = 188;
  r.chart.data = [['ก.ย.25', 200], ['ต.ค.25', 195], ['ก.ย.26', 188]];   // ขาลง: จุดแรก 200 → จุดท้าย 188
  const d = RV.derive(r, sm);
  assert(d.mosText.startsWith('−'), 'mosText ติดลบขึ้นต้นด้วย U+2212: ' + d.mosText);
  assert(d.mosShown < 0 && !isNaN(d.mosShown), 'mosShown เป็นจำนวนลบแบบ ASCII: ' + d.mosShown);
  assert(d.mosClass === 'bad', 'mosClass bad เมื่อ fv < px');
  assert(/^▼ −\d+\.\d% \(รอบปี\)$/.test(d.chg.text), 'chg.text ขาลง: ' + d.chg.text);
  const upsideToken = RV.TOKENS.upside(d);
  assert(upsideToken.startsWith('−'), 'upside token render ด้วย −: ' + upsideToken);

  const flat = rd();
  flat.chart.data = [['ก.ย.25', 100], ['ก.ย.26', 100.5]];
  assert(RV.derive(flat, sm).chg.text === '≈ ทรงตัว (รอบปี)', 'chg.text ทรงตัวผ่าน derive: ' + RV.derive(flat, sm).chg.text);
}
// ── eps ≤ 0: {{rd:pe}} ต้อง throw ข้อความเจาะจง แยกจากเคส "ไม่มี eps" ──
{
  const r = rd(); r.values.eps = -1.5;
  let threw = '';
  try { RV.renderValues('{{rd:pe}}', r, sm); } catch (e) { threw = e.message; }
  assert(/eps ≤ 0/.test(threw) && /pe/.test(threw), 'eps ≤ 0 → {{rd:pe}} throw ข้อความเจาะจง: ' + threw);
}
// ── validateValues: ไม่มี sm (ไม่มีบล็อก stock-meta / JSON เสีย) ต้อง throw ข้อความเจาะจง แยกจาก currency นอก USD/THB ──
{
  let threw = '';
  try { RV.validateValues(rd(), null); } catch (e) { threw = e.message; }
  assert(/stock-meta/.test(threw), 'sm ไม่มี (null) → throw กล่าวถึง stock-meta: ' + threw);
}
// ── validateValues ──
{
  const bad = (mut, re, label) => { const r = rd(); mut(r); let t = ''; try { RV.validateValues(r, sm); } catch (e) { t = e.message; } assert(re.test(t), label + ': ' + t); };
  RV.validateValues(rd(), sm);
  bad((r) => { r.values.bogus = 1; }, /bogus/, 'คีย์แปลกใน values');
  bad((r) => { r.values.px = '188'; }, /px/, 'px ไม่ใช่ number');
  bad((r) => { r.values.priceDate = '11 ก.ย. 2569'; }, /priceDate/, 'priceDate ไม่ใช่ ISO');
  bad((r) => { r.values.chgSuffix = 'YTD'; }, /chgSuffix/, 'chgSuffix นอกรายการ');
  bad((r) => { delete r.values.dateEra; }, /dateEra/, 'dateEra หาย (req — ห้ามเดาศักราชแทนไฟล์)');
  bad((r) => { r.values.dateEra = 'AD'; }, /dateEra/, 'dateEra นอกรายการ (BE/CE)');
  bad((r) => { r.gauge.cur = 188; }, /gauge\.cur/, 'v2 ห้ามมี gauge.cur');
  bad((r) => { r.gauge.fair = 195; }, /gauge\.fair/, 'v2 ห้ามมี gauge.fair');
  bad((r) => { r.chart.fairLine = 195; }, /fairLine/, 'v2 ห้ามมี chart.fairLine');
  bad((r) => { r.values.scenarios = [{ tgt: 1 }]; }, /scenarios/, 'scenarios ต้อง 3 ฉาก');
  bad((r) => { r.values.scnBasis.perYear = 'x'; }, /perYear/, 'perYear นอกรายการ');
  bad((r) => { r.values.shares = 12; }, /shares/, 'shares ต้อง ≥ 1e5 (หุ้นทั้งบริษัท ไม่ใช่ล้านหุ้น)');
  bad((r) => { delete r.values.scnBasis; }, /scnBasis/, 'scenarios มีแต่ scnBasis หาย → ต้องมาคู่กัน');
  bad((r) => { delete r.values.scenarios; }, /scnBasis/, 'scnBasis มีแต่ scenarios หาย → ต้องมาคู่กัน');
  bad((r) => { r.values.scnBasis.divIncluded = true; r.values.scenarios[1].div = null; }, /divIncluded/, 'divIncluded=true แต่ scenarios[i].div เป็น null');
  let t = ''; try { RV.validateValues(rd(), { ...sm, currency: 'CAD' }); } catch (e) { t = e.message; }
  assert(/currency/.test(t), 'currency นอก USD/THB: ' + t);
  assert(RV.isV2(rd()) && !RV.isV2({ fv: 1 }) && !RV.isV2(null), 'isV2');
}
// ── format helpers ──
{
  assert(RV.fmtPrice(1234.5) === '1,234.50' && RV.fmtPrice(0.85) === '0.85', 'fmtPrice');
  assert(RV.fmtBig(3.21e12, '$') === '$3.21T' && RV.fmtBig(4.52e10, '$') === '$45.2B' && RV.fmtBig(8.5e8, '$') === '$850M', 'fmtBig USD: ' + RV.fmtBig(4.52e10, '$'));
  assert(RV.fmtBig(3.59e11, '฿') === '฿3.59 แสนล้าน' && RV.fmtBig(8.288e9, '฿') === '฿8.29 พันล้าน' && RV.fmtBig(1.2e12, '฿') === '฿1.20 ล้านล้าน', 'fmtBig THB: ' + RV.fmtBig(8.288e9, '฿'));
  // เลือกหน่วยใหม่ "หลัง" ปัดเศษ — 9.996e11 ปัดแตะ 1000/10 ของหน่วยเดิมพอดี ต้องขยับขึ้นหน่วยใหญ่กว่า ไม่ใช่โชว์ "1000B"/"10.00 แสนล้าน"
  assert(RV.fmtBig(9.996e11, '$') === '$1.00T', 'fmtBig USD boundary (999.6B ปัดขึ้น T): ' + RV.fmtBig(9.996e11, '$'));
  assert(RV.fmtBig(9.996e11, '฿') === '฿1.00 ล้านล้าน', 'fmtBig THB boundary (9.996 แสนล้าน ปัดขึ้นล้านล้าน): ' + RV.fmtBig(9.996e11, '฿'));
  assert(RV.isoOf({ day: 3, monIdx: 0, yearCE: 2026 }) === '2026-01-03', 'isoOf');
  const p = RV.parseIso('2026-09-11'); assert(p.day === 11 && p.monIdx === 8 && p.yearCE === 2026, 'parseIso');
  assert(RV.parseIso('2026-02-29') === null, 'parseIso: 2569 ไม่ใช่ปีอธิกสุรทิน → 29 ก.พ. ไม่มีจริง → null');
  assert(RV.parseIso('2026-13-01') === null, 'parseIso: เดือน 13 ไม่มีจริง → null');
  { let t = ''; const r = rd(); r.values.priceDate = '2026-02-29'; try { RV.validateValues(r, sm); } catch (e) { t = e.message; } assert(/priceDate/.test(t), 'validateValues: priceDate = 2026-02-29 (วันที่ไม่มีจริง) → throw: ' + t); }
  assert(RV.annualChg([['a', 100], ['b', 100.5]], 'รอบปี').text === '≈ ทรงตัว รอบปี', 'annualChg flat (FLAT_PP 0.75)');
  assert(RV.mosBand(-10) === 'bad' && RV.mosBand(-9.9) === 'ok' && RV.mosBand(9.9) === 'ok' && RV.mosBand(19.99) === 'ok' && RV.mosBand(20) === 'good', 'mosBand: สามระดับ −10/20');
}
// ── E44 (ระยะ 2 ส่วน F · spec B(ข)): prose ผูกราคา + healer proseTokens ─────────────────────
// ค่าจาก fixture: px 188 · fv 195 · mos20 156 · mos30 136.5 · mos "+4%" · analystTgt 205 (+9%)
{
  const d = RV.derive(rd(), sm);
  const hits = (html) => RV.proseBoundHits(html, d);
  const ids = (html) => hits(html).map((h) => h.token).join(',');
  assert(RV.TOKENS.px(d) === '฿188.00' && RV.TOKENS.fv(d) === '฿195.00' && RV.TOKENS.mos20(d) === '฿156.00' && RV.TOKENS.mos(d) === '+4%',
    'E44 fixture: ค่าที่ token render ตามที่เทสข้างล่างอ้าง');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(RV.PROSE_TOKEN_SINCE), 'PROSE_TOKEN_SINCE เป็น ISO: ' + RV.PROSE_TOKEN_SINCE);

  // (1) จับของจริง
  assert(ids('<p>ราคาปัจจุบัน ฿188.00 สูงกว่ามูลค่าเหมาะสม ฿195.00 เล็กน้อย</p>') === 'px,fv', 'hits: ราคาปัจจุบัน + มูลค่าเหมาะสม → px,fv (' + ids('<p>ราคาปัจจุบัน ฿188.00 สูงกว่ามูลค่าเหมาะสม ฿195.00</p>') + ')');
  assert(ids('<div class="txt">รอโซน MOS 20% ที่ ฿156.00 ก่อนเพิ่ม</div>') === 'mos20', 'hits: โซน MOS 20% → mos20');
  assert(ids('<li>จุดเข้าซื้อใกล้ ฿136.50 (MOS 30%)</li>') === 'mos30', 'hits: ทางกลับ "ราคา (MOS 30%)" → mos30');
  assert(ids('<div class="hint">ส่วนเผื่อความปลอดภัยเหลือ ~4% เท่านั้น</div>') === 'mos', 'hits: ส่วนเผื่อ ~4% → mos');
  assert(ids('<p>นักวิเคราะห์ 20 ราย เป้าเฉลี่ย ฿205.00 (+9%)</p>') === 'analystTgt,analystPct', 'hits: เป้าเฉลี่ย ฿205.00 (+9%) → analystTgt,analystPct');

  // (2) ไม่จับของที่ไม่ใช่ (false positive ที่วัดจากคลังจริง 908 ใบ)
  const quiet = (html, why) => assert(hits(html).length === 0, 'ต้องเงียบ — ' + why + ' (ได้ ' + ids(html) + ')');
  quiet('<p>โซนน่าสะสมคือ MOS 20% ขึ้นไป</p>', 'MOS 20% เปล่า ๆ = เกณฑ์คงที่ ไม่ใช่ค่าที่ derive จากราคา');
  quiet('<p>MOS พอประมาณ (10–20%) ยังไม่ถึงโซน deep value</p>', 'ช่วง MOS แบบไม่มีเครื่องหมาย/คำประมาณ');
  quiet('<p>การขยายกำลังผลิตที่ราคา ~฿220,000 ต่อคอร์ส</p>', '"ที่ราคา" ถูกตัดทิ้งทั้งคำ (MRNA: ราคายา ไม่ใช่ราคาหุ้น)');
  quiet('<p>ราคาปัจจุบัน · EPS ฐาน ฿21.70 ต่อหุ้น</p>', 'ช่องว่างข้ามคำ "EPS" ไม่ได้ (คลังจริง: PB)');
  quiet('<p>WTI $77 → Fair Value ฿120.00 ในฉากอนุรักษ์นิยม</p>', 'FV ของฉาก sensitivity ไม่เท่ากับ fv ที่ไฟล์ประกาศ ⇒ ไม่มี token ไหน render ได้');
  quiet('<p>นักวิเคราะห์ให้เป้าสูงสุด ฿260.00 (+38%)</p>', 'เป้าสูงสุด ≠ values.analystTgt ⇒ ยังเป็นเขตของ W15 เหมือนเดิม');
  quiet('<p>รายได้รวม ฿140,000 ล้านบาท เติบโต 8%</p>', 'ตัวเลขเงินที่ไม่มีป้ายผูกราคา');
  quiet('<div class="v">฿188.00</div><div class="d">ราคาปัจจุบัน ฿188.00</div>', 'การ์ด (.v/.d) อยู่นอกขอบเขต prose — E41/E42/E43 คุมอยู่แล้ว');
  quiet('<p>ราคาปัจจุบัน {{rd:px}} ต่ำกว่ามูลค่าเหมาะสม {{rd:fv}}</p>', 'เขียนเป็น token แล้ว = สิ่งที่ E44 ต้องการ');

  // (3) ไม่มี d (ไม่รู้ค่าที่ไฟล์ประกาศ) → กลุ่มที่ต้องยืนยันค่าเงียบ · กลุ่มที่ป้ายปักความหมายไว้แล้วยังยิง
  assert(RV.proseBoundHits('<p>มูลค่าเหมาะสม ฿195.00 ขณะราคาปัจจุบัน ฿188.00</p>').map((h) => h.token).join(',') === 'px',
    'ไม่ส่ง d: fv เงียบ (ยืนยันไม่ได้) · px ยังยิง (ป้ายปักความหมายแล้ว)');

  // (4) healer: แทนเฉพาะที่ตรงกันทุก byte · ของที่ไม่ตรงไม่แตะ · idempotent · เนื้อหาที่ render เท่าเดิม
  const src = '<p>ราคาปัจจุบัน ฿188.00 ต่ำกว่ามูลค่าเหมาะสม ฿195.00 (MOS +4%) · เป้า ฿999 (+400%) · โซน MOS 20% ที่ ฿156.00</p>';
  const r1 = RV.proseTokens(src, rd(), sm);
  assert(r1.changes.length === 4 && /\{\{rd:px\}\}/.test(r1.html) && /\{\{rd:fv\}\}/.test(r1.html) && /\{\{rd:mos\}\}/.test(r1.html) && /\{\{rd:mos20\}\}/.test(r1.html),
    'proseTokens: แทน px/fv/mos/mos20 ครบ 4 จุด (' + r1.changes.length + ': ' + r1.changes.join(' | ') + ')');
  assert(/เป้า ฿999 \(\+400%\)/.test(r1.html), 'proseTokens: เป้า ฿999 (+400%) ไม่ตรงค่าที่ประกาศ → ไม่แตะ');
  assert(RV.renderValues(r1.html, rd(), sm) === RV.renderValues(src, rd(), sm), 'proseTokens: ข้อความที่ render เท่าเดิมทุก byte (cron แตะ prose ไม่ได้ — §9)');
  const r2 = RV.proseTokens(r1.html, rd(), sm);
  assert(r2.html === r1.html && r2.changes.length === 0, 'proseTokens: idempotent');

  // (5) เลขถูกแต่รูปแบบไม่ตรง (คลังเขียน "฿188" ขณะ token render "฿188.00") = ฟ้อง แต่ **ห้ามเขียน**
  //     (ถ้ายอมแทน cron จะไปเขียนตัวเลขในย่อหน้าใหม่ — "฿188" กับราคา 188.40 ต่างกันจริงแต่อยู่ในเกณฑ์ปัด)
  const loose = '<p>ราคาปัจจุบัน ฿188 ต่ำกว่ามูลค่าเหมาะสม ฿195</p>';
  assert(ids(loose) === 'px,fv', 'ตรวจ: ยอมรับการปัด ("฿188" = ราคา 188) → ยังฟ้อง');
  const rl = RV.proseTokens(loose, rd(), sm);
  assert(rl.html === loose && rl.changes.length === 0, 'เขียน: รูปแบบไม่ตรงทุก byte → ไม่แตะ (ให้คนแก้เป็น token เอง)');

  // (6) ★ invariant ของ PROSE_BOUND: **ผลของทุกแพทเทิร์นต้องไม่ขยับตามราคา** (ระยะ 3 Task 9 · open item #1)
  //     ชั้น (ก) ยิงเพราะป้าย ไม่ดูค่า · ชั้น (ข) ยิงเมื่อค่าตรงกับ fv/mos20/mos30/analystTgt ซึ่ง **ไม่มีตัวไหนเป็น
  //     ฟังก์ชันของ px** ⇒ ชุดจุดที่ยิงต้องเท่ากันทุก byte เมื่อราคาขยับ (บทเรียน W18: error ที่กระพริบตามราคา =
  //     ใบที่ผ่านเมื่อวานตกวันนี้โดยไม่มีใครแก้อะไร) · เดิมกติกานี้เป็นแค่คอมเมนต์ใน tools/report-values.js
  //     ⇒ แพทเทิร์นใหม่ที่ผูกกับค่าที่ derive จากราคา (ผลตอบแทนฉาก · MOS · upside) จะทำให้เทสนี้แดงทันที
  //     ★ ประโยคสุดท้ายของ sample คือ **ผลตอบแทนฉาก Base (`%/ปี`) ที่ตรงกับค่าที่ไฟล์ประกาศเป๊ะ** — `%/ปี`
  //     **ยังไม่อยู่ใน PROSE_BOUND โดยตั้งใจ** (ruling ระยะ 3 Task 9 · open item #1 ยังเปิด): ค่านั้นเป็นฟังก์ชัน
  //     ของราคา ⇒ เกณฑ์กระพริบทุกรอบ cron (วัดคลังจริง: ขยับราคา ±2% จุดที่ยิงเปลี่ยน 3/3) และรูปที่คลังเขียน
  //     ("~9%/ปี") ชนกับอัตราเติบโต EPS/ปันผล/บายแบ็กที่ไม่ผูกราคา (9/12 จุดในคลังเป็น false positive)
  //     ⇒ ใครเพิ่มแพทเทิร์นนั้นจะเห็นเทสนี้แดง 2 ทาง (จำนวนจุด ≠ 7 และ sig ไม่เท่ากันเมื่อราคาขยับ)
  //     หลักฐาน/วิธีวัดซ้ำ: docs/superpowers/audit/2026-09-11-stock-analyzer/probe-peryear.js
  const rdUp = rd(); rdUp.values.px = 191.76;   // +2%
  const dUp = RV.derive(rdUp, sm);
  const perY = d.scenarios[1].perYear.toFixed(1);   // ผลตอบแทน/ปี ของฉาก Base ที่ derive จากราคา 188
  const sample = '<p>ราคาปัจจุบัน ฿188.00 · มูลค่าเหมาะสม ฿195.00 · MOS +4% · โซน MOS 20% ที่ ฿156.00 · จุดเข้าซื้อใกล้ ฿136.50 (MOS 30%)'
    + ` · เป้าเฉลี่ย ฿205.00 (+9%) · กรณีฐานให้ผลตอบแทนเฉลี่ยราว ${perY}%/ปี</p>`;
  const sig = (dd) => RV.proseBoundHits(sample, dd).map((h) => `${h.at}:${h.token}:${h.text}`).join('|');
  assert(sig(d) === sig(dUp), 'PROSE_BOUND: ชุดจุดที่ยิงไม่ขยับตามราคา (px 188 vs 191.76) — ' + sig(d) + ' vs ' + sig(dUp));
  assert(RV.proseBoundHits(sample, d).length === 7,
    `PROSE_BOUND: sample ยิง 7 จุด (px·fv·mos·mos20·mos30·analystTgt·analystPct) — "%/ปี" ต้องเงียบ (open item #1) · ได้ ` + sig(d));
}
console.log(`report-values-test: ${n - fails}/${n} ผ่าน`);
process.exit(fails ? 1 : 0);
