'use strict';
const t = require('./_t.js')('compute');
const C = require('../../tools/v3/compute.js');
const RV = require('../../tools/report-values.js');
const load = (s) => JSON.parse(JSON.stringify(require(`../fixtures/v3/${s}.json`)));
const seeds = { ZTS: '#e8731a' };

const v = C.compute(load('ZTS'), { seeds });
t.near(v.legs[0].value, 171.64, 1e-9, 'leg 1 = pe');
t.near(v.fv, (v.legs[0].value + v.legs[1].value) / 2, 1e-9, 'fv = equal-weight mean when fvWeights null');
t.eq([v.fvLow, v.fvHigh], [Math.min(v.legs[0].value, v.legs[1].value), Math.max(v.legs[0].value, v.legs[1].value)], 'fvLow/High = min/max of legs');
t.near(v.scn[1].tgt, 6.13 * Math.pow(1.08, 3) * 26, 1e-9, 'base scenario target = eps(1+g)^y × exit');
t.eq(v.d.mosText, RV.derive(v.rd, v.sm).mosText, 'view.d is RV.derive of the bridged v2 data (byte-identical formatting)');
t.eq(v.rd.v, 2, 'bridge emits report-data v2');
t.eq(Object.keys(v.rd.values).includes('scenarios'), true, 'bridge carries scenarios');
t(v.chart.min < Math.min(...v.chart.data.map((p) => p[1])) && v.chart.max > v.fv, 'chart bounds include data and fv');
t.eq(v.chart.highlight, [6, 0], 'highlight = [index of min, index of max]');
t(v.gauge.min < v.fv * 0.7 && v.gauge.max > 190, 'gauge spans mos30 … analyst target');
t.eq(v.theme.chgColor, '#c5221f', 'chart down → red chg colour (E34)');
t(v.theme.accent === '#31a60d' && v.gdots.length === 3, 'themeLegacy palette + 3 gdots');
{ const d = load('ZTS'); d.meta.themeLegacy = null; const w = C.compute(d, { seeds });
  t.eq(w.theme.accent, require('../../tools/brandtheme.js').makeTheme('#e8731a').accent, 'no themeLegacy → makeTheme(seed)'); }
t.eq(v.analysisDateText, '20 ก.ย. 2569', 'analysis date in BE');

const b = C.compute(load('BBL'), { seeds: {} });
t.eq(b.theme.accent, '#0071e3', 'themeLegacy wins over seeds');
t.eq(b.theme.chgColor, '#137333', 'chart up → green');
t.eq(b.rd.values.analystTgt, undefined, 'no analyst → no analystTgt in bridge');

{ const d = load('ZTS'); d.fvWeights = [0.75, 0.25]; const w = C.compute(d, { seeds });
  t.near(w.fv, 0.75 * w.legs[0].value + 0.25 * w.legs[1].value, 1e-9, 'explicit weights'); }
{ const d = load('ZTS'); d.market.px = -3; t.throws(() => C.compute(d, { seeds }), /market\.px/, 'schema errors surface with path'); }
{ const d = load('ZTS'); d.meta.themeLegacy = null; t.throws(() => C.compute(d, { seeds: {} }), /pick-brand\.js ZTS .*seeds\.json/, 'no theme source → clear error'); }
{ const d = load('ZTS'); d.legs[1] = { method: 'declared', label: 'SOTP', inputs: { value: 150, basis: 'sotp', extrasRef: 0 } };
  t.throws(() => C.compute(d, { seeds }), /legs\[1\]\.inputs\.extrasRef/, 'extrasRef must point at an extras table'); }
// Plan 2a Task 5 — weights / context / range
t.eq(C.weightsOf(load('ZTS')), [0.5, 0.5], 'legacy: equal weights, byte-identical to Plan 1');
{ const d = load('ZTS'); d.legs = [{ ...d.legs[0], family: 'market' }, { method: 'ddm', label: 'DDM', family: 'rg', inputs: { g: 5, r: 9 } }, { method: 'pbv', label: 'P/BV', family: 'rg', inputs: { g: 5, r: 9 } }];
  t.eq(C.weightsOf(d), [0.5, 0.25, 0.25], 'family: 1 family 1 vote, split inside the family');
  d.fvWeights = [0.6, 0.2, 0.2]; t.eq(C.weightsOf(d), [0.6, 0.2, 0.2], 'explicit fvWeights wins over family'); }
{ const d = load('ZTS'); d.legs[1].role = 'context'; const v = C.compute(d, { seeds });
  t.eq(C.weightsOf(d), [1, 0], 'context leg weighs 0');
  t.near(v.fv, v.legs[0].value, 1e-9, 'fv = the single fv leg');
  t.eq([v.fvLow, v.fvHigh], [v.legs[0].value, v.legs[0].value], 'context leg excluded from fvLow/fvHigh');
  t.eq(v.legs[1].role, 'context', 'view carries role'); }
{ const d = load('ZTS'); d.legs[0].inputs.multipleRange = [20, 34]; const v = C.compute(d, { seeds });
  t.near(v.fvLow, 0.5 * 6.13 * 20 + 0.5 * v.legs[1].value, 1e-9, 'fvLow = Σ w·lo (unranged leg uses its value)');
  t.near(v.fvHigh, 0.5 * 6.13 * 34 + 0.5 * v.legs[1].value, 1e-9, 'fvHigh = Σ w·hi');
  t.near(v.fv, (v.legs[0].value + v.legs[1].value) / 2, 1e-9, 'range does not move fv'); }
// R7 — ขา context 'current': ตัวคูณสด = ราคา ÷ ตัวตั้ง · ค่าขา ≡ ราคา · ไม่ขยับ FV
{ const d = load('ZTS'); const fv0 = C.compute(d, { seeds }).fv;
  d.legs.push({ method: 'pe', label: 'P/E ปัจจุบัน', role: 'context', inputs: { multipleSource: 'current' } }); d.fvWeights = null;
  const v = C.compute(d, { seeds }), L = v.legs[v.legs.length - 1];
  t.near(L.liveMultiple, d.market.px / d.fundamentals.eps, 1e-9, 'liveMultiple = px / eps');
  t.near(L.value, d.market.px, 1e-9, 'current leg value ≡ px');
  t.eq(L.weight, 0, 'current leg weighs 0');
  t.near(v.fv, fv0, 1e-9, 'current context leg does not move fv');
  d.market.px *= 1.1; t.near(C.compute(d, { seeds }).legs[v.legs.length - 1].liveMultiple, d.market.px / d.fundamentals.eps, 1e-9, 'liveMultiple follows the price (nothing frozen)'); }
// Plan 2a Task 10 — ยอดงบสกุลอื่นแปลงเป็นสกุลราคาก่อนเข้าสูตรทุกตัว
{ const base0 = C.compute(load('ZTS'), { seeds });
  t(base0.fq === base0.doc.fundamentals && base0.fx === 1 && base0.stmtCur === '$', 'no reportCurrency → fq is the same object (legacy path)');
  const d = load('ZTS'); d.fundamentals.reportCurrency = 'EUR'; d.fundamentals.fx = 1.2; d.legs[1].inputs.rfCurrency = 'EUR'; const v = C.compute(d, { seeds });
  t.eq([v.fq.revenue, v.fq.fcf, v.fq.netDebt], [9.4e9 * 1.2, 2.3e9 * 1.2, 5.1e9 * 1.2], 'totals converted into quote currency');
  t.eq(v.fq.eps, 6.13, 'per-share values untouched');
  t.near(v.d.ps, 120 * 443e6 / (9.4e9 * 1.2), 1e-9, 'P/S divides quote money by quote money');
  t.eq(v.stmtCur, '€', 'statement symbol'); }
{ const d = load('ZTS'); d.fundamentals.reportCurrency = 'EUR'; d.fundamentals.fx = 1.2; d.legs[1].inputs.rfCurrency = 'EUR';
  d.legs[1].override = { fcf: 2.0e9, why: 'normalised FCF (EUR)' }; const v = C.compute(d, { seeds });
  const d1 = load('ZTS'); d1.legs[1].override = { fcf: 2.4e9, netDebt: 6.12e9, why: 'same in USD' }; d1.fundamentals.netDebt = 6.12e9; d1.fundamentals.fcf = 2.76e9; d1.fundamentals.revenue = 11.28e9;
  t.near(v.legs[1].value, C.compute(d1, { seeds }).legs[1].value, 1e-6, 'override totals are statement currency and get converted too'); }
// final review (1) — family ต้องตรง method: ป้ายผิดตระกูลเคยย้าย FV เงียบ ๆ (probe: BBL-real ขา ddm/pbv → 'market' ⇒ FV 181.43, 0 error)
// ตอนนี้ compute() (validate ก่อนคิด) ปฏิเสธทุกป้ายที่ไม่ใช่ 'rg' บนขา (r,g) ⇒ FV ขยับด้วยป้ายไม่ได้อีก
{ const round2 = (x) => Math.round(x * 100) / 100;
  t.eq(round2(C.compute(load('BBL-real'), { seeds: {} }).fv), 176.77, 'BBL-real FV 176.77 with honest families');
  for (const f1 of ['market', 'rg', 'asset']) for (const f2 of ['market', 'rg', 'asset']) {
    if (f1 === 'rg' && f2 === 'rg') continue;
    const d = load('BBL-real'); d.legs[1].family = f1; d.legs[2].family = f2;
    t.throws(() => C.compute(d, { seeds: {} }), /legs\[[12]\]\.family/, `BBL-real ddm=${f1} pbv=${f2}: mislabel rejected, FV cannot move`);
  } }
// ── Plan 2b Task 5 — semanticErrors(): จุด throw ของ compute ครบในครั้งเดียว (spec §9 · #52) ──
{
  const Z = () => { const d = load('ZTS-real'); delete d._sig; return d; };
  t.eq(C.semanticErrors(Z(), { seeds: {} }), [], 'ZTS-real: no semantic errors (themeLegacy present)');
  const d = Z();
  d.meta.themeLegacy = null;                                      // (1) ไม่มีสีแบรนด์ (seeds ว่าง)
  delete d.scenarios.baseOverride; d.scenarios.driver = 'bvps'; d.scenarios.exitMetric = 'pbv';   // (2) ฐาน driver ไม่มี (ZTS-real ไม่มี fundamentals.bvps)
  d.legs[1].inputs.extrasRef = 0;                                  // (3) declared ชี้ extras[0] ที่ไม่มี
  d.legs[2].inputs.r = 5;                                          // (4) ddm r (5%) ≤ g (5.5%) → legValue throw
  t.eq(C.semanticErrors(d, { seeds: {} }).map((e) => e.path).sort(), ['legs[1].inputs.extrasRef', 'legs[2]', 'meta.themeLegacy', 'scenarios.driver'], 'four faults → four paths in one call');
  t(C.semanticErrors(d, { seeds: {} }).every((e) => e.msg && !e.msg.startsWith(e.path)), 'msg carries no duplicated path prefix');
  t.throws(() => C.compute(d, { seeds: {} }), /legs\[1\]\.inputs\.extrasRef/, 'compute() itself still throws on the first fault (unchanged)');
  t.eq(C.semanticErrors(d, { seeds: { ZTS: '#e8731a' } }).map((e) => e.path).includes('meta.themeLegacy'), false, 'a seed clears the brand-colour fault');
  const e = Z(); e.fvWeights = null; e.legs.push({ method: 'pbv', label: 'P/BV ตลาด', role: 'context', inputs: { multipleSource: 'current' } });
  t.eq(C.semanticErrors(e, { seeds: {} }).map((x) => x.path), ['legs[3].inputs.multipleSource'], "'current' leg with no bvps → path of multipleSource");
  const r = Z(); r.legs[0].inputs.multipleRange = [0.0001, 20]; r.legs[0].inputs.multiple = 14;
  t(C.semanticErrors(r, { seeds: {} }).every((x) => x.path !== 'legs[0]'), 'multipleRange that still prices > 0 is not an error');
}
// ── parity pin (24 ก.ย. 69): จุด throw ทั้ง 7 ของ compute ทีละจุด (+ exitTarget ×2 · Plan 4b Task 1) — ใบละ fault เดียว ──
// semanticErrors ต้องชี้ path นั้น (ตัวเดียว) **และ** compute() บนใบเดียวกันต้อง throw ที่ path เดียวกัน
// ⇒ ถ้าวันหน้า compute ได้จุด throw ใหม่ที่ semanticErrors ไม่รู้จัก (หรือกลับกัน) ต้องเพิ่มแถวที่นี่ — checkDoc ยังรัน compute ต่อ
//   จึงไม่มีทาง save ผ่านแต่ gate พัง ความเสี่ยงคือ #52 ไม่ครบ (fault ใหม่รายงานทีละข้อผ่าน catch ของ compute ไม่ใช่ครบในครั้งเดียว)
{
  const S = require('../../tools/v3/schema.js');
  const Z = () => { const d = load('ZTS-real'); delete d._sig; return d; };
  const SITES = [   // [ชื่อจุด throw, path ที่ต้องได้, การ mutate ที่ทำให้สะดุดจุดนั้นจุดเดียว]
    ['prepLeg extrasRef', 'legs[1].inputs.extrasRef', (d) => { d.legs[1].inputs.extrasRef = 0; }],
    ["prepLeg 'current' no base", 'legs[3].inputs.multipleSource', (d) => { d.fvWeights = null; d.legs.push({ method: 'pbv', label: 'P/BV ตลาด', role: 'context', inputs: { multipleSource: 'current' } }); }],
    ['L.legValue (ddm r ≤ g)', 'legs[2]', (d) => { d.legs[2].inputs.r = 5; }],
    ['driverStart', 'scenarios.driver', (d) => { delete d.scenarios.baseOverride; d.scenarios.driver = 'bvps'; d.scenarios.exitMetric = 'pbv'; }],
    ['themeOf', 'meta.themeLegacy', (d) => { d.meta.themeLegacy = null; }],
    // Plan 4b Task 1 — exitTarget: exit EV/Sales หักหนี้สุทธิต่อหุ้น ⇒ ต้องมี shares > 0
    // (driver revenuePerShare — schema pairs it with evsales · ZTS-real's baseOverride keeps driverStart clear of the missing shares)
    ['exitTarget evsales no shares', 'scenarios.exitMetric', (d) => { d.scenarios.driver = 'revenuePerShare'; d.scenarios.exitMetric = 'evsales'; d.fundamentals.netDebt = 0; delete d.fundamentals.shares; }],
    // fix round 1 (I-1): net debt ≥ EV in one case → named throw on that case's exitMultiple (was E51 at render)
    ['exitTarget evsales equity ≤ 0', 'scenarios.cases[0].exitMultiple', (d) => { d.scenarios.driver = 'revenuePerShare'; d.scenarios.exitMetric = 'evsales'; d.scenarios.cases[0].exitMultiple = 0.01; d.fundamentals.netDebt = 5e8; }],
  ];
  for (const [name, p, mut] of SITES) {
    const d = Z(); mut(d);
    t.eq(S.validate(d), [], `parity ${name}: the mutation passes the schema (semantic fault only)`);
    t.eq(C.semanticErrors(d, { seeds: {} }).map((e) => e.path), [p], `parity ${name}: semanticErrors names ${p} (and nothing else)`);
    t.throws(() => C.compute(d, { seeds: {} }), new RegExp(p.replace(/[.[\]]/g, '\\$&')), `parity ${name}: compute() on the same doc throws at ${p}`);
  }
  // ทางกลับ (review รอบ 1): semanticErrors ว่าง ⇒ compute ไม่ throw — ทุก mutation ในชุด + ตัวควบคุมที่ต้องสะอาด
  const CLEAN = [
    ['baseline', () => {}],
    ['seed replaces themeLegacy', (d) => { d.meta.themeLegacy = null; }, { ZTS: '#e8731a' }],
    ['multipleRange still > 0', (d) => { d.legs[0].inputs.multipleRange = [0.0001, 20]; d.legs[0].inputs.multiple = 14; }],
    ['evsales with shares', (d) => { d.scenarios.driver = 'revenuePerShare'; d.scenarios.exitMetric = 'evsales'; d.fundamentals.netDebt = 0; }],
  ];
  for (const [name, mut, sd] of [...SITES.map(([n, , m]) => [n, m]), ...CLEAN]) {
    const d = Z(); mut(d); const seeds = sd || {};
    const nSem = C.semanticErrors(d, { seeds }).length;
    let threw = null; try { C.compute(d, { seeds }); } catch (e) { threw = e; }
    t.eq(!!threw, nSem > 0, `parity ${name}: semanticErrors empty ⇔ compute() does not throw (${nSem} error, ${threw ? 'threw' : 'ok'})`);
  }
  // tripwire (review รอบ 1): จำนวนจุด throw ของ compute.js + legs.js (legs ผ่าน `${P}` = path ที่ผู้เรียกส่งมา ทุกจุด)
  // วันนี้: compute.js 8 = 6 จุดความหมาย (SITES · + exitTarget shares / equity ≤ 0 — Plan 4b Task 1) + 1 = S.validate (สคีมา — checkDoc หยุดก่อนถึง)
  //   + 1 = withBase ตัวตั้ง inputs.base หาย (Plan 4c-prep Task 2) — สคีมาปฏิเสธก่อนถึง (legs[i].inputs.base) จึงไม่มีแถว SITES · pin แยกด้านล่างเหมือน dcf stages [] · legs.js 6 จุด ทั้งหมดขึ้นต้น `${P}` (= แถว L.legValue)
  //   Plan 4b Task 2: จุดที่ 6 ของ legs.js = dcf `stages: []` — สคีมาปฏิเสธก่อนถึง (stages 1–10 ช่วง) จึงไม่มีแถว SITES (ต้องผ่านสคีมา) · pin แยกด้านล่างว่า semanticErrors/compute ยังชี้ path เดียวกัน
  // ตัวเลขขยับ = มีจุด throw ใหม่/หาย → ตรวจว่า semanticErrors ครอบหรือยัง แล้ว add a SITES row ก่อนแก้ตัวเลขนี้
  const fs = require('fs'), path = require('path');
  const src = (f) => fs.readFileSync(path.join(__dirname, '../../tools/v3', f), 'utf8');
  const count = (s, re) => (s.match(re) || []).length;
  const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');   // ตัดคอมเมนต์ (คำว่า throw ในคอมเมนต์ไม่นับ)
  const cSrc = code(src('compute.js')), lSrc = code(src('legs.js'));
  t.eq(count(cSrc, /\bthrow\b/g), 8, 'tripwire: compute.js has 8 throw sites — changed? add a SITES row');
  t.eq(count(cSrc, /throw new Error\(/g), 8, 'tripwire: compute.js throws are all `throw new Error(` — changed? add a SITES row');
  t.eq(count(lSrc, /\bthrow\b/g), 6, 'tripwire: legs.js has 6 throw sites — changed? add a SITES row');
  t.eq(count(lSrc, /throw new Error\(`\$\{P\}/g), 6, 'tripwire: every legs.js throw is funnelled through ${P} (path from the caller) — changed? add a SITES row');
  // Plan 4b Task 2 — schema-unreachable legs.js site (dcf stages: []): schema names it · semanticErrors ⇔ compute() agree on the path
  { const d = Z(); d.fvWeights = null; d.legs[2] = { method: 'dcf', label: 'DCF', family: 'rg', inputs: { stages: [], tg: 3, r: 8.5, rfCurrency: d.currency } };
    t(S.validate(d).some((e) => e.path === 'legs[2].inputs.stages'), 'dcf stages [] — schema rejects it first (why no SITES row)');
    t.eq(C.semanticErrors(d, { seeds: {} }).map((e) => e.path), ['legs[2].inputs.stages'], 'dcf stages [] — semanticErrors names legs[2].inputs.stages');
    t.throws(() => C.compute(d, { seeds: {} }), /legs\[2\]\.inputs\.stages/, 'dcf stages [] — compute() throws at the same path'); }
  // Plan 4c-prep Task 2 — schema-unreachable compute.js site (withBase: inputs.base ไม่มีตัวตั้ง): schema names it · semanticErrors ⇔ compute() agree on the path
  { const d = Z(); d.legs[0].inputs.base = 'epsForward';
    t(S.validate(d).some((e) => e.path === 'legs[0].inputs.base'), 'withBase no forward base — schema rejects it first (why no SITES row)');
    t.eq(C.semanticErrors(d, { seeds: {} }).map((e) => e.path), ['legs[0].inputs.base'], 'withBase no forward base — semanticErrors names legs[0].inputs.base');
    t.throws(() => C.compute(d, { seeds: {} }), /legs\[0\]\.inputs\.base/, 'withBase no forward base — compute() throws at the same path'); }
}
// final review 2c-ii — กระจก stock-meta ของ v3 ต้องปัด mos/upside 1 ตำแหน่งเหมือน v2 (cron เขียน ≤1dp ทั้ง 909 ใบ) — ไม่งั้นการ์ด index โชว์ −27.52% ท่ามกลาง −27.5%
{ const dp = (x) => (String(x).split('.')[1] || '').length;
  t(dp(v.sm.mos) <= 1 && dp(v.sm.upside) <= 1, `sm.mos/upside ≤ 1 dp (${v.sm.mos} / ${v.sm.upside})`);
  t.near(v.sm.mos, Math.round(v.d.mos * 10) / 10, 1e-9, 'sm.mos = round1(derived mos)');
  t.near(v.sm.upside, Math.round(v.d.upside * 10) / 10, 1e-9, 'sm.upside = round1(derived upside)'); }

// Plan 4b Task 1 — exitMetric evsales: tgt = driverEnd × m − netDebt/shares (quote currency) · driver de/fre from fundamentals
{
  const d = load('ZTS');
  d.scenarios.driver = 'revenuePerShare'; d.scenarios.exitMetric = 'evsales';
  d.fundamentals.revenue = d.fundamentals.revenue || 9.4e9; d.fundamentals.netDebt = 7.84e9; d.fundamentals.shares = d.fundamentals.shares || 4.3e8;
  const v = C.compute(d, { seeds });
  const s = d.scenarios, c = s.cases[1];
  const start = d.fundamentals.revenue / d.fundamentals.shares, end = start * Math.pow(1 + c.growth / 100, s.years);
  t.near(v.scn[1].tgt, end * c.exitMultiple - d.fundamentals.netDebt / d.fundamentals.shares, 1e-9, 'evsales exit subtracts net debt per share');
  d.scenarios.driver = 'de'; d.fundamentals.dePerShare = 3.3; d.scenarios.exitMetric = 'pe';
  t.near(C.compute(d, { seeds }).scn[0].driverStart, 3.3, 1e-12, 'driver de reads fundamentals.dePerShare');
  d.scenarios.driver = 'fre'; d.fundamentals.frePerShare = 1.7;
  t.near(C.compute(d, { seeds }).scn[0].driverStart, 1.7, 1e-12, 'driver fre reads fundamentals.frePerShare');
  delete d.fundamentals.frePerShare;
  t(C.semanticErrors(d, { seeds }).some((e) => e.path === 'scenarios.driver'), 'driver fre without fundamentals.frePerShare → semantic error on scenarios.driver');
}
// fix round 1 (M-1): fx ≠ 1 — net debt is a statement-currency total, converted to the quote currency via fq before ÷ shares
{
  const d = load('FER-real'); const f = d.fundamentals;
  d.scenarios.driver = 'revenuePerShare'; d.scenarios.exitMetric = 'evsales'; delete d.scenarios.baseOverride; f.netDebt = 5e9;
  t(f.fx !== 1 && f.reportCurrency !== d.currency, 'FER-real is a statement ≠ quote currency fixture');
  const v = C.compute(d, { seeds }), s = d.scenarios, c = s.cases[1];
  const end = f.revenue * f.fx / f.shares * Math.pow(1 + c.growth / 100, s.years);
  t.near(v.scn[1].tgt, end * c.exitMultiple - f.netDebt * f.fx / f.shares, 1e-9, 'evsales at fx ≠ 1: tgt = end×m − netDebt×fx/shares');
}

// Plan 4c-prep Task 2 (D2) — inputs.base is a computation input; legs.js untouched
{
  const L = require('../../tools/v3/legs.js');
  const d = load('ZTS'); d.fundamentals.epsForward = 6.8; d.legs[0].inputs.base = 'epsForward';
  const v1 = C.compute(d, { seeds });
  t.near(v1.legs[0].value, 6.8 * 28, 1e-9, 'base epsForward → fundamentals.epsForward × multiple');
  d.legs[0].override = { epsForward: 7.0, why: 'consensus ของผู้เขียน' };
  t.near(C.compute(d, { seeds }).legs[0].value, 7.0 * 28, 1e-9, 'override.epsForward wins over fundamentals.epsForward');
  const e = load('ZTS'); e.fundamentals.fy = { period: 'FY2025', eps: 6.5 }; e.legs[0].inputs.base = 'epsFy';
  t.near(C.compute(e, { seeds }).legs[0].value, 6.5 * 28, 1e-9, 'base epsFy → fundamentals.fy.eps × multiple');
  const z = load('ZTS');
  t(C.withBase(z.legs[0], z.fundamentals) === z.legs[0], 'no base → withBase returns the same leg object (byte-identical path)');
  t.near(C.legValueOf(d.legs[0], d.fundamentals), 7.0 * 28, 1e-9, 'legValueOf = L.legValue over withBase');
  t.eq(L.legValue.length, 3, 'L.legValue signature unchanged (leg, fundamentals, path)');
  const bad = load('ZTS'); bad.legs[0].inputs.base = 'epsForward';
  t.throws(() => C.withBase(bad.legs[0], bad.fundamentals, 'legs[0]'), /^legs\[0\]\.inputs\.base: 'epsForward' ต้องมี fundamentals\.epsForward/, 'missing forward base → path-named throw');
}
{
  const d = load('ZTS'); d.fundamentals.ebitda = 3.2e9; d.scenarios.driver = 'ebitdaPerShare'; d.scenarios.exitMetric = 'evebitda';
  d.scenarios.cases.forEach((c, i) => { c.exitMultiple = [14, 16, 18][i]; });
  const v = C.compute(d, { seeds });
  const start = 3.2e9 / 443e6, end = start * Math.pow(1.08, 3);
  t.near(v.scn[1].tgt, end * 16 - 5.1e9 / 443e6, 1e-9, 'evebitda exit: EBITDA/share end × EV/EBITDA − netDebt/share');
  d.scenarios.cases[0].exitMultiple = 0.1;
  t.throws(() => C.compute(d, { seeds }), /scenarios\.cases\[0\]\.exitMultiple: evebitda — ราคาเป้า ≤ 0/, 'evebitda target ≤ 0 → same named throw as evsales');
}
t.done();
