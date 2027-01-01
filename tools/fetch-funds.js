#!/usr/bin/env node
'use strict';
/**
 * fetch-funds.js — กองทุนลดหย่อนภาษี (RMF · Thai ESG · Thai ESGX) และกองหุ้นไทยและต่างประเทศที่คนทั่วไปซื้อได้ จาก SEC Open Data API
 *   node tools/fetch-funds.js        ดึงครบชุด → funds.json + funds-nav.json + funds-jepq.json (รายสัปดาห์ · ราว 17,000 คำขอ 35 นาที)
 *   node tools/fetch-funds.js --nav  ดึงเฉพาะราคาต่อหน่วย → funds-nav.json (ทุกวันทำการ · 1 คำขอต่อกอง)
 * กุญแจอ่านจาก env SEC_OPEN_DATA_KEY เท่านั้น ห้ามพิมพ์ ห้ามเขียนลงไฟล์
 *
 * ★ ช่องที่ต้นทางว่าง = null เสมอ ห้ามเดาหรือเติมจากช่องอื่น หน้าเว็บจะแสดง "ไม่มีข้อมูล"
 * ★ ประเภทกอง (RMF/TESG/TESGX) อ่านจากรหัสใน specifications ราย share class · ไม่ดูจากชื่อกอง
 *   (ช่อง fund_class_tax_incentive_type และ fund_class_aimc_group_desc ในโปรไฟล์ว่างเป็นส่วนใหญ่)
 * ★ ผลตอบแทนเกิน 1 ปีเป็นค่าเฉลี่ยต่อปี — ตรวจกับ NAV จริงแล้ว (K-SELECTRMF, K-VIETNAMRMF · 1 ม.ค. 70)
 * เอกสารบอกโควตา 5,000 คำขอต่อ 300 วินาที แต่ใช้จริงโดน 429 ที่คำขอที่ 3,001 (1 ม.ค. 70) เราเว้น 110 ms ต่อคำขอ (ไม่เกิน 2,727) · 421/429 → ทุก worker หยุดรอตาม Retry-After
 */
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), FUNDS = path.join(ROOT, 'funds.json'), NAV = path.join(ROOT, 'funds-nav.json');
const API = 'https://api.sec.or.th/v2/fund/', GAP = 110, WORKERS = 6, KEEP = 0.9;
const PS = require('./price-sessions.js'), CARRY = 30, OLD_SESSIONS = 5;
const TYPES = ['RMF', 'TESG', 'TESGX'];
// กองหุ้นต่างประเทศที่คนทั่วไปซื้อได้: DIV จ่ายปันผล · RED ขายคืนอัตโนมัติ · HD ชื่อกองหรือกองหลักเน้นหุ้นปันผล แต่หน่วยนี้ไม่จ่ายปันผล (docs/funds.md)
// EQ = กองหุ้นทั่วไปที่ไม่เข้าสามแบบนั้น · กองหุ้นไทยและกองหุ้นนอกที่ไม่มีหน่วยจ่ายเงิน เก็บเฉพาะกองที่ผ่าน wanted()
const PAYOUT = ['DIV', 'RED', 'HD'], OPEN = [...PAYOUT, 'EQ'], MIN_SIZE = 1e8, KEEP_SIZE = 5e7, NOT_RETAIL = /สถาบัน|กลุ่ม|พิเศษ|เฉพาะ|ประกัน|สำรองเลี้ยงชีพ|พนักงาน|เงินลงทุนเดิม|ปี 20\d\d|ทางภาษี|ชนิด I$/, CLOSED = /ผู้ลงทุนที่เป็นกองทุนรวม|นายจ้าง|ก่อนวันที่ \d+ \S+ พ\.ศ\. \d{4} เท่านั้น/, YIELD = /ปันผล|dividend|income|อินคัม/i;
const PERIODS = { '3 months': '3m', '6 months': '6m', 'year to date': 'ytd', '1 year': '1y', '3 years': '3y', '5 years': '5y', '10 years': '10y', 'inception date': 'inc' };
const PERF = { 'ผลตอบแทนกองทุนรวม': 'f', 'ผลตอบแทนตัวชี้วัด': 'b', 'ค่าเฉลี่ยในกลุ่มเดียวกัน': 'g', 'ความผันผวนของกองทุนรวม': 'sf', 'ความผันผวนของตัวชี้วัด': 'sb' };
const FEES = [['total', /Total Fee/], ['mgmt', /Management Fee/], ['front', /Front-end/], ['back', /Back-end/], ['swin', /SWITCHING IN/], ['swout', /SWITCHING OUT/]];
const FACT = { fees: 'factsheet/fees?latest=true', perf: 'factsheet/performance?latest=true', risk: 'factsheet/risk-spectrum?latest=true', stat: 'factsheet/statistics?latest=true', bench: 'factsheet/benchmarks?latest=true', alloc: 'factsheet/asset-allocation?latest=true', top5: 'factsheet/top5-holdings?latest=true', div: 'factsheet/dividend-policy?latest=true', min: 'factsheet/subscription-redemption-minimums?latest=true', urls: 'factsheet/urls?' };

// กองไทยที่ลงทุนใน JEPQ ฉบับยุโรป (เครื่องมือ /tools/jepq) · อ่านชื่อกองหลักจากโปรไฟล์ · กองที่ไม่มี share class ไม่มีช่องบอกวิธีจ่าย จึงระบุเองจากเอกสารของกอง
const JEPQ = path.join(ROOT, 'funds-jepq.json'), MASTER = /nasdaq equity premium income/i, PAYS = { 'M-JEPQ': 'red' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => { if (v == null || String(v).trim() === '') return null; const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 1e4) / 1e4 : null; };
const text = (v) => { const s = v == null ? '' : String(v).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); return /^(-|n\/?a|ไม่มี)?$/i.test(s) ? null : s; };
const AT = { 1: 'out', 3: 'th', 4: 'mix' };
const slugOf = (abbr) => String(abbr).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
const amcOf = (s) => (text(s) || '').replace(/^บริษัทหลักทรัพย์จัดการกองทุน(รวม)?\s*/, '').replace(/\s*จำกัด(\s*\(มหาชน\))?$/, '').trim() || null;
// ต้นทางส่งแถวสลับลำดับได้ทุกครั้ง · เรียงช่องให้คงที่ เพื่อให้ diff เห็นเฉพาะค่าที่เปลี่ยนจริง
const ordered = (o, keys) => Object.fromEntries([...keys.filter((k) => k in o), ...Object.keys(o).filter((k) => !keys.includes(k)).sort()].map((k) => [k, o[k]]));
const latest = (xs, k) => xs.reduce((a, x) => (x[k] > a ? x[k] : a), '');
const seq = (k) => (a, b) => (a[k] || 0) - (b[k] || 0);
// เอกสารแก้ไขระหว่างเดือนมีวันที่ใหม่กว่า · เก็บเฉพาะชุดล่าสุดของแต่ละ share class ไม่ผสมสองชุด
const newest = (rows) => { const d = latest(rows, 'start_date'); return rows.filter((r) => r.start_date === d); };
const https = (u) => (/^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : null);

/** ชนิดหน่วยที่เปิดขายจริง (มีค่าใช้จ่ายที่เก็บจริง) ของกองที่ลงทุนใน JEPQ · kind: red ขายคืนอัตโนมัติ · div จ่ายปันผล · acc ไม่จ่ายระหว่างทาง · null ไม่ทราบ */
function jepqOf(profs, fees, divs) {
  return profs.map((q) => {
    const c = q.fund_class_name, name = c === 'main' ? q.proj_abbr_name : c, rows = newest(fees.filter((r) => r.proj_id === q.proj_id && r.fund_class_name === c)), fee = (re) => { const r = rows.find((x) => re.test(x.fee_type_desc)); return r ? num(r.actual_value) : null; }, total = fee(/Total Fee/);
    if (!(total > 0) || !MASTER.test(`${q.proj_name_en} ${q.feederfund_master_fund}`)) return null;
    const d = newest(divs.filter((r) => r.proj_id === q.proj_id && r.fund_class_name === c))[0], t = text(q.fund_class_detail) || '', sell = /สนับสนุนการขาย/.test(t);
    const kind = PAYS[name] || (/อัตโนมัติ/.test(t) ? 'red' : /ปันผล/.test(t) || (d && d.dividend_policy === 'Y') ? 'div' : /สะสมมูลค่า/.test(t) ? 'acc' : null);
    return { c: name, amc: amcOf(q.comp_name_th), kind, fx: /^ไม่ป้องกัน/.test(q.exchange_rate_protection_policy || '') ? 0 : text(q.exchange_rate_protection_policy) ? 1 : null, fee: total, front: fee(/Front-end/), at: rows[0].start_date, ...(sell ? { sell: 1 } : {}) };
  }).filter(Boolean).sort((a, b) => (a.c < b.c ? -1 : 1));
}
const dumpJepq = (o) => JSON.stringify({ ...o, funds: undefined }, null, 1).replace(/\n}$/, ',\n "funds": [\n' + o.funds.map((f) => '  ' + JSON.stringify(f)).join(',\n') + '\n ]\n}\n');

/** ชนิดหน่วยของกองหุ้น (DIV | RED | HD | EQ) หรือ null = ไม่อยู่ในขอบเขต · div = แถวนโยบายปันผลล่าสุดของหน่วย
 *  อ่านจากชื่อชนิดหน่วยก่อน แล้วคำอธิบายหน่วย แล้วช่องนโยบายปันผล · หน่วยลดหย่อนภาษี หน่วยที่คนทั่วไปซื้อไม่ได้ และหน่วยเงินตราต่างประเทศ = null */
function payoutOf(q, codes, div) {
  const d = text(q.fund_class_detail) || '', c = q.fund_class_name, name = c === 'main' ? q.proj_abbr_name : c;
  if (q.policy_desc !== 'ตราสารทุน' || q.proj_retail_type !== 'R' || q.proj_term_flag === 'Y') return null;
  if ([...TYPES, 'SSF', 'LTF'].some((x) => codes.has(x)) || /เพื่อการออม|เลี้ยงชีพ/.test(d + q.proj_name_th) || /SSF|RMF/.test(name)) return null;
  if (NOT_RETAIL.test(d.replace(/ไม่มีสิทธิประโยชน์ประกัน/, "")) || (/นิติบุคคล/.test(d) && !/บุคคลธรรมดา/.test(d)) || /ดอลลาร์|USD/i.test(d + ' ' + name)) return null;
  if (CLOSED.test(text(q.fund_class_description) || '')) return null; // หน่วยของกองทุนด้วยกัน กองทุนนายจ้าง หรือหน่วยที่ปิดรับเงินใหม่
  if (PAYS[name] === 'red') return 'RED';
  for (const t of [d, text(q.fund_class_description) || '']) {
    if (/อัตโนมัติ/.test(t)) return 'RED';
    if (/สะสมมูลค่า|ไม่(จ่าย|รับ)(เงิน)?ปันผล|ไม่มีนโยบายจ่าย(เงิน)?ปันผล/.test(t)) return YIELD.test([q.proj_name_th, q.proj_name_en, q.feederfund_master_fund].join(' ')) ? 'HD' : 'EQ';
    if (/ปันผล/.test(t)) return 'DIV';
  }
  if (div && div.dividend_policy === 'Y') return 'DIV';
  return (!d || c === 'main') && YIELD.test([q.proj_name_th, q.proj_name_en, q.feederfund_master_fund].join(' ')) ? 'HD' : 'EQ';
}
/** ชนิดของแต่ละหน่วยในกอง: { ชื่อหน่วย: ชนิด } · กองที่มีหน่วยลดหย่อนภาษีเก็บเฉพาะหน่วยลดหย่อน */
function kindsOf(profs, codes, div) {
  const tax = (c) => TYPES.find((x) => codes(c).has(x)), taxed = profs.some((q) => tax(q.fund_class_name)), out = {};
  for (const q of profs) { const c = q.fund_class_name, t = tax(c) || (taxed ? null : payoutOf(q, codes(c), div(c))); if (t) out[c] = t; }
  return out;
}
const isAlways = (ts, at) => ts.some((t) => TYPES.includes(t)) || (at === 'out' && ts.some((t) => PAYOUT.includes(t)));
/** กองหุ้นทั่วไปเก็บเมื่อขนาดถึง 100 ล้านบาทและมีผลตอบแทนอย่างน้อย 1 ปี · กองที่เก็บอยู่แล้วตัดออกเมื่อต่ำกว่า 50 ล้านบาท (กันเข้าออกทุกสัปดาห์) */
const sizeOk = (n, had) => Object.values(n || {}).reduce((a, x) => a + (x[2] || 0), 0) >= (had ? KEEP_SIZE : MIN_SIZE);
const wanted = (f, n, had) => isAlways(f.t, f.at) || (sizeOk(n, had) && f.cls.some((c) => ['1y', '3y', '5y', '10y'].some((k) => k in c.perf.f)));
/** ปันผลที่จ่ายจริงใน 12 เดือนก่อนวันที่ to ต่อหน่วย: [[วันที่จ่าย, จำนวน], …] ใหม่ก่อน · จับคู่ด้วยรหัสกองและชื่อหน่วยตรงกันเท่านั้น */
function paidOf(rows, id, name, to) {
  const from = `${+to.slice(0, 4) - 1}${to.slice(4)}`, seen = new Map();
  for (const r of rows) { const d = String(r.dividend_date || '').slice(0, 10), v = num(r.dividend_value); if (r.proj_id === id && r.class_abbr_name === name && v > 0 && d > from && d <= to) seen.set(`${d}|${v}`, [d, v]); }
  return [...seen.values()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}
/** หน่วยที่ยังไม่มีราคา = จดทะเบียนไว้แต่ยังไม่เปิดขาย ไม่แสดง (หน่วยลดหย่อนภาษีคงไว้เหมือนเดิม) */
const opened = (fs_, navs) => fs_.map((f) => ({ ...f, cls: f.cls.filter((c) => !OPEN.includes(c.t) || (navs[f.id] || {})[c.c]) })).filter((f) => f.cls.length).map((f) => ({ ...f, t: [...TYPES, ...OPEN].filter((x) => f.cls.some((c) => c.t === x)) }));
// ★ ตัดหน่วยที่ยังไม่เปิดขายก่อน แล้วค่อยดูเกณฑ์ · กองที่เหลือแต่หน่วยทั่วไปต้องผ่านเกณฑ์ขนาดและอายุเหมือนกองหุ้นทั่วไป
const keep = (fs_, navs, had = new Set()) => opened(fs_, navs).filter((f) => wanted(f, navs[f.id], had.has(f.id)));

/** รวมข้อมูลดิบของกองเดียวเป็นรูปย่อที่หน้าเว็บใช้ */
function compact(id, profs, specs, raw) {
  const p = profs[0], codes = (c) => new Set(specs.filter((s) => s.fund_class_name === c).map((s) => s.spec_code));
  const of = (k, c) => newest((raw[k] || []).filter((r) => r.fund_class_name === c)), fund = (k) => newest(raw[k] || []);
  const kinds = kindsOf(profs, codes, (c) => of('div', c)[0]);
  const cls = profs.map((q) => {
    const t = kinds[q.fund_class_name]; if (!t) return null;
    const c = q.fund_class_name, fee = {}, perf = { f: {}, b: {}, g: {}, sf: {}, sb: {} };
    for (const r of of('fees', c)) { const f = FEES.find(([, re]) => re.test(r.fee_type_desc)); if (f) fee[f[0]] = [num(r.actual_value), num(r.rate)]; }
    for (const r of of('perf', c)) { const k = PERF[r.performance_type_desc], at = PERIODS[r.reference_period] || (/^20\d\d$/.test(r.reference_period) ? r.reference_period : null), v = num(r.performance_value); if (k && at && v) perf[k][at] = v; } // ★ 0 พอดี = ต้นทางกรอกแทนช่องว่าง (กองอายุ 1.5 ปีแต่ 5 ปี = 0) ไม่ใช่ผลตอบแทนจริง
    for (const k of Object.keys(perf)) perf[k] = ordered(perf[k], Object.values(PERIODS));
    const s = of('stat', c)[0] || {}, m = of('min', c)[0] || {}, u = (raw.urls || []).filter((r) => r.fund_class_name === c).sort((a, b) => (a.as_of_date < b.as_of_date ? 1 : -1))[0] || {}, d = of('div', c)[0];
    return {
      c, t, isin: text(q.fund_class_isin_code), about: text(q.fund_class_description), at: latest(of('perf', c), 'start_date') || null, fee: ordered(fee, FEES.map(([k]) => k)), perf,
      mdd: num(s.maximum_drawdown), rec: text(s.recovering_period), sharpe: num(s.sharpe_ratio), beta: num(s.beta), te: num(s.tracking_error), fx: num(s.fx_hedging), ytm: num(s.yield_to_maturity), dur: text(s.portfolio_duration_period),
      min: m.minimum_sub == null ? null : [num(m.minimum_sub), text(m.minimum_sub_cur)], div: d ? { Y: true, N: false }[d.dividend_policy] ?? null : null, pdf: https(u.pdf_factsheet), ...(raw.paid && t === 'DIV' ? { paid: paidOf(raw.paid, id, c === 'main' ? p.proj_abbr_name : c, raw.to) } : {}),
    };
  }).filter(Boolean);
  if (!cls.length) return null;
  // 0 พอดีในค่าความเสี่ยงก็เป็นช่องว่างเช่นกัน ยกเว้นกองตลาดเงิน (ระดับ 1) ที่ไม่เคยลดลงได้จริง
  const calm = (fund('risk')[0] || {}).risk_spectrum === 'RS1';
  for (const k of cls) { k.sharpe = k.sharpe || null; k.te = k.te || null; if (!calm) k.mdd = k.mdd || null; }
  const spec = new Set(cls.flatMap((x) => [...codes(x.c)])), port = (raw.port || []).filter((r) => r.period === Math.max(...raw.port.map((x) => x.period)));
  const rs = fund('risk')[0], risk = /^RS([1-8])$/.exec((rs && rs.risk_spectrum) || '');
  return {
    id, s: slugOf(p.proj_abbr_name), a: text(p.proj_abbr_name), n: text(p.proj_name_th), e: text(p.proj_name_en), amc: amcOf(p.comp_name_th),
    t: [...TYPES, ...OPEN].filter((x) => cls.some((k) => k.t === x)), pol: text(p.policy_desc), at: AT[p.invest_country_flag] || null, idx: spec.has('IND'), complex: spec.has('HR'),
    group: text((profs.find((q) => text(q.fund_class_aimc_group_desc)) || {}).fund_class_aimc_group_desc), since: text(p.regis_date), master: text(p.feederfund_master_fund), mc: text(p.feederfund_country),
    risk: risk ? +risk[1] : null, riskText: text(rs && rs.risk_spectrum_desc), fact: latest(fund('top5').concat(fund('alloc'), fund('risk')), 'start_date') || null,
    bench: [...new Set(fund('bench').sort(seq('group_seq')).map((r) => text(r.benchmark)).filter(Boolean))],
    alloc: fund('alloc').sort(seq('asset_seq')).map((r) => [text(r.asset_name), num(r.asset_ratio)]).filter(([a, v]) => a && v !== null),
    top: fund('top5').sort(seq('asset_seq')).map((r) => [text(r.asset_name), num(r.asset_ratio)]).filter(([a, v]) => a && v !== null),
    // หุ้นไทยที่ถือ ณ สิ้นไตรมาส: [ชื่อย่อ, % ของ NAV] ใช้เชื่อมกับรายงานหุ้น
    port: port.length ? { at: port[0].as_of_date, th: port.filter((r) => r.assetliab_id === '101' && /^TH/.test(r.isin_code || '') && r.issue_code && r.percent_nav > 0).map((r) => [String(r.issue_code).trim(), Math.round(r.percent_nav * 100) / 100]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)) } : null,
    cls,
  };
}
/** ราคาต่อหน่วยล่าสุดของแต่ละ class: [วันที่, NAV, มูลค่าทรัพย์สินสุทธิ] · ค่า 0 = ต้นทางยังไม่ส่ง */
function navOf(rows, classes) {
  const out = {};
  for (const c of classes) { const r = rows.filter((x) => x.fund_class_name === c && x.last_val > 0).sort((a, b) => (a.nav_date < b.nav_date ? 1 : -1))[0]; if (r) out[c] = [r.nav_date, r.last_val, r.net_asset > 0 ? Math.round(r.net_asset) : null]; }
  return out;
}
/** หน่วยที่รอบนี้ไม่มีราคา ใช้ราคาเดิมพร้อมวันที่เดิม (ไม่เกิน CARRY วัน) · หน้าเว็บแสดงวันที่ของราคาเสมอ · wanted = { รหัสกอง: [ชื่อหน่วย] } (บริสุทธิ์) */
function carry(navs, old, wanted, today) {
  const from = new Date(Date.parse(today) - CARRY * 864e5).toISOString().slice(0, 10), out = { ...navs };
  for (const id of Object.keys(wanted)) for (const c of wanted[id]) { const o = ((old || {})[id] || {})[c]; if (o && o[0] >= from && !(out[id] || {})[c]) out[id] = { ...out[id], [c]: o }; }
  return out;
}
/** วันกลางของราคาเก่ากว่า OLD_SESSIONS วันทำการ = ต้นทางค้าง → ข้อความ | null (บริสุทธิ์) */
function stale(navs, today) {
  const ds = Object.values(navs).flatMap((n) => Object.values(n).map((x) => x[0])).sort(), mid = ds[ds.length >> 1];
  let limit = today; for (let i = 0; i < OLD_SESSIONS && limit; i++) limit = PS.previousSession('TH', limit);
  return mid && limit && mid < limit ? `median nav date ${mid} is older than ${OLD_SESSIONS} trading days` : null;
}
/** ไม่ให้ข้อมูลที่หายไปมากทับชุดเดิม · navs = ราคาที่ดึงได้จริงรอบนี้ ก่อนเติมของเดิม · คืนข้อความเมื่อไม่ผ่าน */
function guard(next, prev, navs, today) {
  const n = next.length, out = [], share = (f) => next.filter(f).length / (n || 1);
  if (prev && n < prev.length * KEEP) out.push(`funds ${prev.length} -> ${n}`);
  if (share((f) => f.cls.some((c) => Object.keys(c.perf.f).length)) < KEEP) out.push('too few funds with returns');
  if (share((f) => f.cls.some((c) => c.fee.total)) < KEEP) out.push('too few funds with fees');
  if (navs && Object.keys(navs).length < n * KEEP) out.push(`nav for ${Object.keys(navs).length} of ${n} funds`);
  const old = navs && today && stale(navs, today); if (old) out.push(old);
  if (new Set(next.map((f) => f.s)).size !== n || next.some((f) => !f.s)) out.push('duplicate or empty address');
  return out;
}
// หนึ่งกองต่อหนึ่งบรรทัด: diff อ่านได้ และ Git เก็บส่วนที่เปลี่ยนได้เล็ก
const dump = (fs_) => '[\n' + fs_.map((f) => JSON.stringify(f)).join(',\n') + '\n]\n';
const dumpNav = (o) => '{\n' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + JSON.stringify(o[k])).join(',\n') + '\n}\n';

function client(key, { fetch: f = fetch, wait = sleep, gap = GAP } = {}) {
  let next = 0; const st = { calls: 0, limited: 0 };
  const hide = (s) => String(s).split(key).join('[key]').slice(0, 200);
  async function get(p) {
    let why = '';
    for (let t = 0, busy = 0; t < 5 && busy < 12; t++) {
      const now = Date.now(), at = Math.max(now, next); next = at + gap; await wait(at - now); st.calls++;
      let r; try { r = await f(API + p, { headers: { 'Ocp-Apim-Subscription-Key': key, accept: 'application/json' }, signal: AbortSignal.timeout(40e3) }); if (r.ok && r.status !== 204) return await r.json(); } catch (e) { why = e.name; await wait(2000 * (t + 1)); continue; }
      if (r.status === 204) return { items: [] };
      why = 'HTTP ' + r.status;
      if (r.status === 421 || r.status === 429) { // หยุดทุก worker พร้อมกัน (เลื่อนคิวกลาง) ไม่ใช่แค่คำขอนี้ และไม่นับเป็นครั้งที่ล้มเหลว
        const ra = +r.headers.get('retry-after') || 0, sec = Math.min(300, Math.max(ra || 30, 10 * busy++)); t--; st.limited++; next = Math.max(next, Date.now() + sec * 1000);
        if (busy === 1) console.error(`limited: ${why} at call ${st.calls}, retry-after ${ra}, pause ${sec}s`); continue; }
      if (r.status >= 500) { await wait(3000 * (t + 1)); continue; }
      throw new Error(`${why} ${p.split('?')[0]} ${hide(await r.text())}`);
    }
    throw new Error(`${why} ${p.split('?')[0]} gave up`);
  }
  async function all(p) {
    const out = [], seen = new Set(); let c = '';
    do { const d = await get(p + (p.includes('?') ? '&' : '?') + 'page_size=100' + (c ? '&next_cursor=' + encodeURIComponent(c) : '')); if (!Array.isArray(d.items)) throw new Error('no items: ' + p.split('?')[0]); out.push(...d.items); c = d.next_cursor || ''; if (seen.has(c)) throw new Error('cursor repeats: ' + p.split('?')[0]); seen.add(c); } while (c);
    return out;
  }
  return { all, st };
}
const pool = async (jobs, run) => { const q = jobs.slice(); await Promise.all(Array.from({ length: WORKERS }, async () => { for (let j; (j = q.shift());) await run(j); })); };
const day = (ago) => new Date(Date.now() + 7 * 36e5 - ago * 864e5).toISOString().slice(0, 10);

async function main() {
  const key = process.env.SEC_OPEN_DATA_KEY; if (!key) throw new Error('SEC_OPEN_DATA_KEY is not set');
  const api = client(key), prev = fs.existsSync(FUNDS) ? JSON.parse(fs.readFileSync(FUNDS, 'utf8')) : null, oldNavs = fs.existsSync(NAV) ? JSON.parse(fs.readFileSync(NAV, 'utf8')) : {}, got = {}, onlyNav = process.argv.includes('--nav');
  const pullNav = async (id, classes) => { const n = navOf(await api.all(`daily-info/nav?proj_id=${id}&start_nav_date=${day(14)}&end_nav_date=${day(0)}`), classes); if (Object.keys(n).length) got[id] = n; };
  let navs = got, next = prev, jepq = null;
  if (onlyNav) { if (!prev) throw new Error('funds.json is missing'); await pool(prev, (f) => pullNav(f.id, f.cls.map((c) => c.c))); navs = carry(got, oldNavs, Object.fromEntries(prev.map((f) => [f.id, f.cls.map((c) => c.c)])), day(0)); }
  else {
    const [specs, profs, divAll, paid] = await Promise.all([api.all('general-info/specifications'), api.all('general-info/profiles?fund_status=Registered'), api.all(FACT.div), api.all('daily-info/dividend-history?')]);
    const by = (rows) => { const m = new Map(); for (const r of rows) (m.get(r.proj_id) || m.set(r.proj_id, []).get(r.proj_id)).push(r); return m; };
    const S = by(specs), P = by(profs), V = by(divAll), code = (id, c) => new Set((S.get(id) || []).filter((s) => s.fund_class_name === c).map((s) => s.spec_code));
    const had = new Set((prev || []).map((f) => f.id)), kinds = new Map([...P].map(([id, qs]) => [id, kindsOf(qs, (c) => code(id, c), (c) => newest((V.get(id) || []).filter((r) => r.fund_class_name === c))[0])]).filter(([, k]) => Object.keys(k).length));
    // ราคาก่อน (1 คำขอต่อกอง) แล้วดึงเอกสารเฉพาะกองที่ใหญ่พอ · กองอายุไม่ถึงปียังไม่มีผลตอบแทน 1 ปี
    await pool([...kinds.keys()], (id) => pullNav(id, Object.keys(kinds.get(id))));
    navs = carry(got, oldNavs, Object.fromEntries([...kinds].map(([id, k]) => [id, Object.keys(k)])), day(0));
    const ids = [...kinds.keys()].filter((id) => { const q = P.get(id)[0]; return isAlways(Object.values(kinds.get(id)), AT[q.invest_country_flag]) || (sizeOk(navs[id], had.has(id)) && String(q.regis_date) < day(365)); }), ym = (ago) => day(ago).slice(0, 7).replace('-', ''), raw = {};
    const jobs = ids.flatMap((id) => { raw[id] = { paid, to: day(0) }; return Object.entries({ ...FACT, port: `outstanding/portfolio?start_period=${ym(200)}&end_period=${ym(0)}` }).map(([k, p]) => [id, k, p]); });
    await pool(jobs, async ([id, k, p]) => { raw[id][k] = await api.all(`${p}${p.endsWith('?') ? '' : '&'}proj_id=${id}`); });
    next = ids.map((id) => compact(id, P.get(id), S.get(id) || [], raw[id])).filter(Boolean).sort((a, b) => (a.s < b.s ? -1 : 1));
    next = keep(next, navs, had);
    for (const id of Object.keys(navs)) if (!next.some((f) => f.id === id)) delete navs[id];
    const feeders = profs.filter((q) => MASTER.test(`${q.proj_name_en} ${q.feederfund_master_fund}`)), fees = [], divs = [];
    await pool([...new Set(feeders.map((q) => q.proj_id))], async (id) => { fees.push(...await api.all(`${FACT.fees}&proj_id=${id}`)); divs.push(...await api.all(`${FACT.div}&proj_id=${id}`)); });
    jepq = { ...JSON.parse(fs.readFileSync(JEPQ, 'utf8')), funds: jepqOf(feeders, fees, divs) };
  }
  const fresh = Object.fromEntries(next.filter((f) => got[f.id]).map((f) => [f.id, got[f.id]])), bad = guard(next, onlyNav ? null : prev, fresh, day(0)); if (jepq && jepq.funds.length < JSON.parse(fs.readFileSync(JEPQ, 'utf8')).funds.length * KEEP) bad.push(`jepq funds dropped to ${jepq.funds.length}`); if (bad.length) throw new Error('not saved: ' + bad.join('; '));
  if (!onlyNav) { fs.writeFileSync(FUNDS, dump(next)); fs.writeFileSync(JEPQ, dumpJepq(jepq)); }
  fs.writeFileSync(NAV, dumpNav(navs));
  console.log(`funds ${next.length} · nav ${Object.keys(navs).length} (fetched ${Object.keys(fresh).length}) · calls ${api.st.calls} · limited ${api.st.limited}`);
}
module.exports = { payoutOf, kindsOf, wanted, keep, sizeOk, paidOf, opened, PAYOUT, jepqOf, dumpJepq, compact, navOf, carry, guard, dump, dumpNav, client, slugOf, amcOf, num, text, TYPES };
if (require.main === module) main().catch((e) => { console.error('fetch-funds: ' + e.message); process.exit(1); });
