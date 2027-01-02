'use strict';
/**
 * daily-pages.js — หน้า /all/my (หุ้นของฉัน) และ /all/today (วันนี้มีอะไรเปลี่ยน) · pure: รับรายงาน คืน HTML
 *
 * /all/today คิดใหม่ทุก build จากราคาในรายงาน + price-prev.json (ราคาวันก่อนหน้า) + tools/earnings-dates.json
 *   ข้อมูลส่วนไหนไม่มี = ไม่แสดงส่วนนั้น ห้ามเดา · หุ้นที่มีดีลซื้อกิจการค้างไม่เข้ารายการเทียบมูลค่า
 * /all/my เป็นโครงเปล่า เบราว์เซอร์เติมจากรายชื่อในเครื่อง + /data/my.json · พอร์ตอยู่ใน tools/port-page.js · ขอหุ้นอยู่ใน tools/ask-page.js + _template/my-port.js · ราคาที่รอ โน้ต ชุด ไฟล์สำรอง อยู่ใน _template/my-plus.js
 */
const fs = require('fs');
const path = require('path');
const SP = require('./site-pages.js');
const ART = require('./art.js');
const PP = require('./price-prev.js');
const PS = require('./price-sessions.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MY = { href: '/all/my', label: 'หุ้นของฉัน' }, PORT = { href: '/all/port', label: 'พอร์ตของฉัน' }, TODAY = { href: '/all/today', label: 'วันนี้มีอะไรเปลี่ยน' };
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y + 543}`; };
const LIB = fs.readFileSync(path.join(__dirname, '..', '_template', 'my.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '').replace(/\n\s+/g, '\n').trim();
// ส่วนเสริมเป็นไฟล์แยก (ชื่อมี hash) หน้ารายงานโหลดเฉพาะเมื่อกดปุ่ม จึงไม่ถ่วงทุกหน้า
const PLUS = ['my-plus.js', 'my-push.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', '_template', f), 'utf8').replace(/^\s*\/\/.*\n/gm, '').replace(/\n\s+/g, '\n').trim() + '\n').join('');
// ตัวรับแจ้งเตือน (/sw.js) และไฟล์ที่ทำให้ไอคอนบนหน้าจอโฮมเปิดเป็นแอป (iPhone ต้องมีจึงรับแจ้งเตือนได้)
const SW = fs.readFileSync(path.join(__dirname, '..', '_template', 'sw.js'), 'utf8');
const MANIFEST = JSON.stringify({ id: '/all/my', name: 'กาวหุ้น', short_name: 'กาวหุ้น', lang: 'th', start_url: '/all/my', scope: '/', display: 'standalone', background_color: '#f1f5fc', theme_color: '#102545', icons: [192, 512].map((n) => ({ src: `/static/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) }) + '\n';
const PLUS_FILE = `assets/my-plus-${require('crypto').createHash('sha256').update(PLUS).digest('hex').slice(0, 8)}.js`;
// ตัวเก็บแผนของหน้าเครื่องมือการเงิน (โหลดเมื่อกด "เก็บแผนนี้")
const KIT = LIB + '\n' + PLUS, KIT_FILE = `assets/my-kit-${require('crypto').createHash('sha256').update(KIT).digest('hex').slice(0, 8)}.js`;
const PORT_LIB = fs.readFileSync(path.join(__dirname, '..', '_template', 'my-port.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '').replace(/\n\s+/g, '\n').trim() + '\n';
const PORT_FILE = `assets/my-port-${require('crypto').createHash('sha256').update(PORT_LIB).digest('hex').slice(0, 8)}.js`;
const PASS_LIB = fs.readFileSync(path.join(__dirname, '..', '_template', 'my-pass.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '').replace(/\n\s+/g, '\n').trim() + '\n';
const PASS_FILE = `assets/my-pass-${require('crypto').createHash('sha256').update(PASS_LIB).digest('hex').slice(0, 8)}.js`;
const SOON = 14, MOVERS = 8, FRESH = 12;
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

/** แถวข้อมูลต่อหุ้นที่ทั้งสองหน้าใช้ร่วมกัน */
function rows(reports, { prev, earn, est = [], today }) {
  const guess = new Set(est);   // วันคาดการณ์จาก TradingView
  // ราคาก่อนหน้าต้องเป็นของวันทำการก่อนหน้าจริงตามปฏิทินตลาด · รอบดึงราคาหายไปหนึ่งวัน = ไม่แสดง % เพราะเป็นการเปลี่ยนแปลงสองวัน
  const day = {}, before = (mk, d) => (d ? (day[mk + d] ??= PS.previousSession(mk, d) || '') : '');
  return reports.map((r) => {
    const q = r.quote || {}, m = r.metrics || {}, px = num(q.price), p = prev[r.symbol] && prev[r.symbol][0] === before(m.market === 'TH' ? 'TH' : 'US', r.priceDate) ? prev[r.symbol] : null, chg = PP.change(p, r.priceDate, px), e = earn[r.symbol];
    return { s: r.symbol, n: SP.shortName(r.name, r.symbol), full: String(r.name || '').replace(` (${r.symbol})`, '').replace(/^วิเคราะห์หุ้น\s+/, '').trim().replace(r.symbol + ' — ', ''), mk: m.market === 'TH' ? 'TH' : 'US', cur: q.currency, px, old: chg == null ? null : p[1], chg, date: r.priceDate || null, fv: r.deal ? null : num(q.fairValue), mos: r.deal ? null : num(m.mos), pe: m.pe > 0 ? m.pe : null, dy: num(m.dividendYield), earn: e && e >= today ? e : null, est: guess.has(r.symbol), updated: r.updated, an: r.analysisDate || null };
  });
}
/** สรุปของวัน — เทียบเฉพาะหุ้นที่มีราคาของวันล่าสุดของตลาดนั้น */
function digest(xs, today) {
  const last = {}; for (const x of xs) if (x.date && (!last[x.mk] || x.date > last[x.mk])) last[x.mk] = x.date;
  const live = xs.filter((x) => x.chg != null && x.date === last[x.mk]), end = new Date(Date.parse(today) + SOON * 864e5).toISOString().slice(0, 10);
  const by = (f) => (a, b) => f(b) - f(a) || (a.s < b.s ? -1 : 1), fv = live.filter((x) => x.fv > 0);
  const top = (mk, sg) => live.filter((x) => x.mk === mk && x.chg * sg > 0).sort(by((x) => x.chg * sg)).slice(0, MOVERS);
  const days = new Map(); for (const x of xs.filter((x) => x.earn && x.earn <= end).sort((a, b) => (a.earn < b.earn ? -1 : a.earn > b.earn ? 1 : a.s < b.s ? -1 : 1))) days.set(x.earn, [...(days.get(x.earn) || []), x]);
  const week = new Date(Date.parse(today) - 6 * 864e5).toISOString().slice(0, 10);
  return {
    last, count: { TH: live.filter((x) => x.mk === 'TH').length, US: live.filter((x) => x.mk === 'US').length },
    below: fv.filter((x) => x.old > x.fv && x.px <= x.fv).sort(by((x) => 1 - x.px / x.fv)), above: fv.filter((x) => x.old <= x.fv && x.px > x.fv).sort(by((x) => x.px / x.fv - 1)),
    up: [...top('TH', 1), ...top('US', 1)], down: [...top('TH', -1), ...top('US', -1)],
    fresh: xs.slice().sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.s < b.s ? -1 : 1)).slice(0, FRESH), week: xs.filter((x) => (x.updated || '').slice(0, 10) >= week).length, days,
  };
}
const r4 = (v) => (v == null ? null : Number(v.toPrecision(6))), r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
/** /data/my.json — c = ชื่อกลุ่มธุรกิจ g = ลำดับกลุ่มของหุ้น (catOf คืนชื่อกลุ่ม) · s = [ชื่อย่อ, ชื่อ, ตลาด, ราคา, เปลี่ยน%, มูลค่า, MOS, P/E, ปันผล, วันงบ, 1 = วันงบคาดการณ์] */
const groups = (xs, catOf) => { const c = [], g = {}; for (const x of xs) { const t = catOf(x.s); if (!t) continue; let i = c.indexOf(t); if (i < 0) i = c.push(t) - 1; g[x.s] = i; } return { c, g }; };
// q = ราคาที่ใช้เทียบ "ราคาที่รอ" เมื่อราคาในรายงานไม่ใช่ราคาตลาดล่าสุด: [ราคาปิดที่เห็นจริง, วันที่] · 0 = ราคายังไม่ยืนยัน (สงสัยแตกหุ้นหรือข้อมูลเสีย) ไม่เตือน
//   ราคาในรายงานถูกค้างไว้เมื่อขยับแรงหรือทำให้บทสรุปเปลี่ยน (price-flags.json) ถ้าเทียบกับราคาที่ค้าง ผู้ใช้จะพลาดวันที่ราคาวิ่งพอดี
const SEEN = new Set(['drift-gt-10pct', 'drift-gt-15pct', 'mos-sign-flip', 'outside-gauge-range', 'patch-failed', 'patch-rejected']);
const flags = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'price-flags.json'), 'utf8')); } catch { return []; } };
const observed = (xs, last, fl) => {
  const by = new Map(fl.map((f) => [f.symbol, f])), q = {};
  for (const x of xs) {
    const f = by.get(x.s);
    if (f) q[x.s] = SEEN.has(f.reason) && f.marketPrice > 0 ? [f.marketPrice, f.marketDate || last[x.mk]] : 0;
    else if (x.px != null && x.date && x.date < last[x.mk]) q[x.s] = [r4(x.px), x.date];
  }
  return Object.keys(q).length ? { q } : {};
};
// n = หุ้นที่วิเคราะห์ใหม่ใน NEWS_DAYS วันล่าสุด { วันวิเคราะห์: 'ชื่อย่อ,ชื่อย่อ' } ให้ src/push.js แจ้งเตือน · แก้คำหรืออัปเดตราคาไม่เปลี่ยนวันวิเคราะห์ · บันทึกแบบ --light (มูลค่าไม่ได้คิดใหม่) ไม่นับ
const NEWS_DAYS = 14, PRICED = require('./analysis-price.js');
const analysed = (xs, today, known = PRICED.load()) => {
  const from = today && new Date(Date.parse(today) - NEWS_DAYS * 864e5).toISOString().slice(0, 10), n = {};
  for (const x of from ? xs : []) { const k = known[x.s]; if (x.an && x.an >= from && x.an <= today && !(k && k[0] === x.an && k[2])) (n[x.an] ??= []).push(x.s); }
  return Object.keys(n).length ? { n: Object.fromEntries(Object.keys(n).sort().map((d) => [d, n[d].sort().join()])) } : {};
};
// nk = ชื่อเรียกอื่นของหุ้น (tools/search-words.json) · fn = ชื่อเต็มเมื่อยาวกว่าชื่อที่แสดง · ให้ช่องเพิ่มหุ้นเจอตัวเดียวกับแถบบน
const NICK = require('./search-words.json').stocks, nicks = (xs) => { const nk = {}, fn = {}; for (const x of xs) { if (NICK[x.s]) nk[x.s] = NICK[x.s].join('|'); if (x.full && x.full !== x.n) fn[x.s] = x.full; } return { nk, fn }; };
const myData = (xs, last, catOf, fl = [], today, known) => ({ d: last, ...nicks(xs), ...(catOf ? groups(xs, catOf) : {}), ...observed(xs, last, fl), ...analysed(xs, today, known), s: xs.slice().sort((a, b) => (a.s < b.s ? -1 : 1)).map((x) => [x.s, x.n, x.mk, r4(x.px), r2(x.chg), r4(x.fv), r2(x.mos), r2(x.pe), r2(x.dy), x.earn, ...(x.earn && x.est ? [1] : [])]) });

const pct = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
const star = (s) => `<button type="button" class="mstar" data-my="${esc(s)}" aria-pressed="false" aria-label="เก็บ ${esc(s)} ไว้ในหุ้นของฉัน">☆</button>`;
const M = (v, c) => (v == null ? '—' : esc(SP.money(v, c)));
function table(xs, cols) {
  if (!xs.length) return '<p class="mnone">วันนี้ไม่มี</p>';
  return `<div class="mtw"><table class="mtab"><thead><tr><th>หุ้น</th>${cols.map((c) => `<th class="num">${COL[c][0]}</th>`).join('')}<th><span class="sro">เก็บ</span></th></tr></thead><tbody>` +
    xs.map((x) => `<tr data-m="${x.mk}" data-s="${esc(x.s)}"><td><a href="/${encodeURIComponent(x.s)}"><b>${esc(x.s)}</b> ${esc(x.n)}</a></td>${cols.map((c) => `<td class="num" data-l="${COL[c][2] || COL[c][0]}">${COL[c][1](x)}</td>`).join('')}<td class="mst">${star(x.s)}</td></tr>`).join('') + '</tbody></table></div>';
}
const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
const COL = {
  px: ['ราคา', (x) => M(x.px, x.cur)], old: ['ราคาก่อนหน้า', (x) => M(x.old, x.cur), 'ก่อนหน้า'], chg: ['เปลี่ยน', (x) => (x.chg == null ? '—' : `<span class="${tone(x.chg)}">${pct(x.chg)}</span>`)],
  fv: ['มูลค่าเหมาะสม', (x) => M(x.fv, x.cur), 'มูลค่า'], mos: ['MOS', (x) => (x.mos == null ? '—' : `<span class="${tone(x.mos)}">${pct(x.mos, 1)}</span>`)], upd: ['อัปเดต', (x) => thDate(x.updated.slice(0, 10))],
};
const SEC_ICON = { below: ['rank', 'undervalued'], above: ['site', 'step-compare'], up: ['rank', 'revenue-growth'], down: ['know', 'price-risk'], fresh: ['know', 'statements'], earn: ['site', 'method-future'] };
const sec = (id, h, p, body, n) => `    <section class="gsec msec" id="${id}"><h2 class="hi"><span class="aic">${ART.icon(...SEC_ICON[id], 36)}</span>${h}${n ? ` <small>${n}</small>` : ''}</h2>${p ? `<p>${p}</p>` : ''}\n    ${body}</section>`;

function todayPage(reports, ctx) {
  const xs = rows(reports, ctx), g = digest(xs, ctx.today), has = g.count.TH + g.count.US > 0;
  const when = [['TH', 'หุ้นไทย'], ['US', 'หุ้นสหรัฐ']].filter(([k]) => g.last[k]).map(([k, n]) => `${n} ${thDate(g.last[k])}`).join(' · ');
  const nDays = [...g.days.values()].reduce((a, x) => a + x.length, 0);
  const soon = [...g.days].map(([d, ys], i) => `<details class="mday" data-d="${d}"${i < 2 ? ' open' : ''}><summary><b>${thDate(d)}</b> <span>${ys.length} ตัว</span></summary><div class="mchips">${ys.map((x) => `<a href="/${encodeURIComponent(x.s)}" data-m="${x.mk}" data-s="${esc(x.s)}" title="${esc(x.n)}">${esc(x.s)}${x.est ? ' (คาดการณ์)' : ''}</a>`).join('')}</div></details>`).join('\n');
  const tiles = [['ลงมาต่ำกว่ามูลค่า', g.below.length, '#below'], ['ขึ้นไปสูงกว่ามูลค่า', g.above.length, '#above'], ['รายงานอัปเดตใน 7 วัน', g.week, '#fresh'], [`ใกล้ประกาศงบใน ${SOON} วัน`, nDays, '#earn']];
  return {
    ...TODAY, ...ART.headIcon('site', 'today'), style: CSS, h1: TODAY.label, title: 'หุ้นวันนี้มีอะไรเปลี่ยน ตัวไหนลงมาต่ำกว่ามูลค่า',
    desc: 'สรุปรายวันจากราคาปิดล่าสุด หุ้นที่ราคาเพิ่งลงมาต่ำกว่ามูลค่าเหมาะสม หุ้นที่ขึ้นลงแรง รายงานที่เพิ่งอัปเดต และหุ้นที่ใกล้ประกาศงบ',
    lead: when ? `ราคาปิด ${when}` : 'ราคาปิดล่าสุดในรายงาน', digest: g,
    body: `    <nav class="mtiles" aria-label="ไปที่ส่วน">${tiles.map(([l, n, h]) => `<a href="${h}">${ART.icon(...SEC_ICON[h.slice(1)], 52)}<span>${l}</span><b>${n.toLocaleString('en-US')}</b></a>`).join('')}</nav>
    <div class="mfil" role="group" aria-label="กรองรายการ"><button type="button" data-f="all" aria-pressed="true">ทั้งหมด</button><button type="button" data-f="TH" aria-pressed="false">หุ้นไทย</button><button type="button" data-f="US" aria-pressed="false">หุ้นสหรัฐ</button><button type="button" data-f="my" aria-pressed="false">★ หุ้นของฉัน</button><a href="${MY.href}">เปิดหุ้นของฉัน</a></div>
${has ? [
    sec('below', 'เพิ่งลงมาต่ำกว่ามูลค่า', 'ราคาปิดก่อนหน้ายังสูงกว่ามูลค่าเหมาะสมในรายงาน แต่ราคาปิดล่าสุดต่ำกว่าหรือเท่ากันแล้ว', table(g.below, ['px', 'old', 'fv', 'mos']), g.below.length + ' ตัว'),
    sec('above', 'เพิ่งขึ้นไปสูงกว่ามูลค่า', 'ราคาผ่านมูลค่าเหมาะสมขึ้นไปในวันล่าสุด ส่วนเผื่อความปลอดภัยจึงหมดแล้ว', table(g.above, ['px', 'old', 'fv', 'mos']), g.above.length + ' ตัว'),
    sec('up', 'ขึ้นแรงที่สุด', `หุ้นไทยก่อน ตามด้วยหุ้นสหรัฐ ตลาดละไม่เกิน ${MOVERS} ตัว เทียบราคาปิดก่อนหน้า เฉพาะหุ้นที่มีรายงานในเว็บ`, table(g.up, ['px', 'chg', 'fv', 'mos'])),
    sec('down', 'ลงแรงที่สุด', 'ราคาที่ลงแรงมักมีข่าว อ่านสาเหตุก่อนตัดสินใจว่าถูก', table(g.down, ['px', 'chg', 'fv', 'mos'])),
  ].join('\n') : '    <p class="rnote">ยังไม่มีราคาปิดก่อนหน้าให้เทียบ ส่วนนี้จะกลับมาหลังอัปเดตราคารอบถัดไป</p>'}
${sec('fresh', 'รายงานที่เพิ่งอัปเดต', `อัปเดตบทวิเคราะห์ใน 7 วันล่าสุด ${g.week.toLocaleString('en-US')} ตัว แสดง ${g.fresh.length} ตัวล่าสุด`, table(g.fresh, ['px', 'fv', 'mos', 'upd']))}
${nDays ? sec('earn', 'ใกล้ประกาศงบ', `หุ้นที่มีกำหนดประกาศงบใน ${SOON} วัน ตามปฏิทินของ Yahoo Finance หุ้นไทยที่ไม่มีวันที่ในนั้นใช้วันจาก TradingView และเขียนกำกับว่าคาดการณ์ ทุกวันอาจเลื่อนได้ หุ้นที่ไม่อยู่ในรายการอาจแค่ยังไม่มีข้อมูล${ctx.checked ? ` ตรวจเมื่อ ${thDate(ctx.checked)}` : ''}`, soon, nDays + ' ตัว') : ''}
    <p class="rnote">MOS เป็นบวกแปลว่าราคาต่ำกว่ามูลค่าเหมาะสม อ่านวิธีคิดได้ที่ <a href="/info/mos">MOS คืออะไร</a> มูลค่าเหมาะสมเป็นการประเมิน ไม่ใช่ราคาเป้าหมายที่รับประกัน ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p>
    <p id="mmsg" class="mmsg" role="status"></p>
    <script>${LIB}
${STAR_JS}
${TODAY_JS}</script>`,
  };
}

/** ที่ว่างระหว่างโหลด: สูงใกล้ของจริงตามจำนวนที่เก็บไว้ในเครื่อง ส่วนข้างล่างจึงไม่กระโดดเมื่อรายการขึ้น · est = โค้ดที่คืนความสูง (px) จาก s = รายชื่อหุ้น, x = my:x1, m = จอแคบ */
const loading = (id, text, est) => `<div id="${id}" class="mload"><p>${text}</p></div>
    <script>(function(){var j=function(k){try{return JSON.parse(localStorage.getItem(k))||{}}catch(e){return{}}},s=j('my:v1').s,x=j('my:x1'),m=window.innerWidth<=760,live=function(o){return Object.keys(o||{}).filter(function(k){return o[k]&&!o[k].del&&(!Array.isArray(o[k])||o[k].length>1)})};s=Array.isArray(s)?s:[];try{document.getElementById('${id}').style.minHeight=(function(){${est}})()+'px'}catch(e){}})()</script>`;

// คำอธิบายรหัส sync: ขั้นตอน · เทียบสองแบบ (ข้อดี, ข้อควรระวัง) · เรื่องที่ควรรู้ — ข้อเท็จจริงต้องตรงกับ tools/privacy-page.js
const SYNC_STEPS = [
  ['sync-key', 'สร้างด้วย Passkey', 'สแกนหน้า นิ้ว หรือใส่รหัสเครื่อง ไม่ต้องสมัครหรือจำรหัส'],
  ['sync-note', 'เก็บรหัส sync ไว้สำรอง', 'ใช้เข้าได้ถ้าเปลี่ยนค่ายมือถือหรือลบ Passkey ไปแล้ว'],
  ['sync-devices', 'เปิดในเครื่องอื่น', 'เข้าด้วย Passkey หรือใส่รหัส sync รายการจะตรงกัน'],
];
const SYNC_COMPARE = [
  ['sync-local', 'ไม่ซิงก์', 'เก็บในเบราว์เซอร์ของเครื่องนี้เท่านั้น',
    ['เว็บไม่ได้รับข้อมูลรายการของคุณ', 'เริ่มใช้ได้ทันที'],
    ['ล้างข้อมูลเบราว์เซอร์แล้วรายการจะหาย', 'Safari บน iPhone, iPad และ Mac อาจลบรายการเอง ถ้าไม่ได้เข้าเว็บนานเกิน 7 วัน']],
  ['sync-cloud', 'ซิงก์ด้วย Passkey หรือรหัส', 'เก็บในเครื่องนี้ และบนเซิร์ฟเวอร์ของเว็บ',
    ['เปิดรายการเดียวกันได้หลายเครื่อง', 'เข้าด้วย Passkey หรือรหัส sync ก็ได้ ไม่ต้องบอกชื่อหรืออีเมล', 'กู้รายการกลับมาได้ ถึงใช้เครื่องเดียว', 'พอร์ต รายการซื้อขาย ราคาที่รอ โน้ต ชื่อชุด แผนจากเครื่องมือการเงิน และบทเรียนที่อ่านแล้ว ถูกเข้ารหัสด้วยรหัสของคุณก่อนส่ง เปิดอ่านจากที่เก็บข้อมูลของเว็บไม่ได้', 'นอกนั้นเว็บเก็บแค่รายชื่อหุ้น เลขรุ่นของรายการ เวลาที่ใช้ล่าสุด และถ้าเพิ่ม Passkey จะมีรหัส sync ที่ Passkey ล็อกไว้ ชนิดเครื่อง และวันที่เพิ่ม ไม่เก็บชื่อ อีเมล หรือเลข IP ไว้กับรายการ'],
    ['ต้องเก็บรหัส sync ไว้เป็นกุญแจสำรอง ถ้าหายทั้งรหัสและ Passkey เรากู้ให้ไม่ได้']],
];
const SYNC_KNOW = [
  ['sync-key', 'รหัส sync เหมือนกุญแจบ้าน', 'ใครมีรหัสจะเห็น แก้ และลบรายการได้ อย่าโพสต์หรือส่งให้คนอื่น'],
  ['sync-local', 'Passkey ไม่ได้บอกว่าคุณเป็นใคร', 'ใบหน้าและลายนิ้วมือไม่ออกจากเครื่อง เว็บรู้แค่ว่าเป็นกุญแจดอกเดิม และใช้กับเว็บอื่นหรือเว็บปลอมไม่ได้'],
  ['noti-bell', 'แจ้งเตือนส่งไปเท่าที่ต้องใช้', 'เซิร์ฟเวอร์รู้ชื่อย่อหุ้น ราคาที่ตั้ง และที่อยู่รับข้อความของเครื่องที่คุณเปิดเท่านั้น ถ้าเปิดแจ้งบทวิเคราะห์ใหม่หรือวันประกาศงบ จะรู้ชื่อย่อหุ้นทุกตัวในรายการด้วย ไม่รู้พอร์ตหรือโน้ต และไม่ผูกกับรหัส sync'],
  ['sync-clock', 'ไม่ใช้ 12 เดือนจะลบเอง', 'นับจากครั้งสุดท้ายที่รายการถูกเปิดหรือแก้'],
  ['step-check', 'ลบเองได้ทุกเมื่อ', 'รหัสและ Passkey จะใช้ไม่ได้ทันทีและกู้คืนไม่ได้ ส่วน Cloudflare ผู้ให้บริการที่เก็บข้อมูล เก็บประวัติไว้อัตโนมัติไม่เกิน 30 วัน ซึ่งเราปิดไม่ได้'],
];

/** ทางไปต่อท้ายรายการ: [id, หน้า, ไอคอน, หัวข้อ, คำอธิบาย] · ใบที่มี id สคริปต์ซ่อนหรือเติมข้อความได้ */
const ASK_HREF = '/all/ask', LEARN_HREF = '/info/knowledge';
const NEXT = [['gport', PORT.href, ['tools', 'portfolio'], 'ใส่พอร์ตของฉัน', 'ใส่หุ้นที่ถือกับต้นทุน แล้วดูกำไรขาดทุนและปันผล'], ['', ASK_HREF, ['site', 'start-stock'], 'ขอหุ้นที่อยากให้วิเคราะห์', 'หาหุ้นที่สนใจไม่เจอ บอกชื่อไว้ได้'], ['glearn', LEARN_HREF, ['site', 'start-learn'], 'เรียนอ่านงบและประเมินหุ้น', 'อ่านจบแต่ละบทแล้วกดจำไว้ได้']];

// lessons = จำนวนบทเรียนทั้งหมด (ไม่ส่งมา = บอกเฉพาะที่อ่านแล้ว)
function myPage({ lessons = 0 } = {}) {
  return {
    ...MY, ...ART.headIcon('site', 'my'), style: CSS, head: '\n<link rel="manifest" href="/manifest.webmanifest">', h1: MY.label, title: 'หุ้นของฉัน ดูพอร์ต ราคา มูลค่า และ MOS ในหน้าเดียว', type: 'WebPage',
    desc: 'บันทึกหุ้นที่สนใจโดยไม่ต้องสมัครสมาชิก ดูกำไรขาดทุนของพอร์ต ตั้งราคาที่รอพร้อมแจ้งเตือน จดโน้ต และดูว่าตั้งแต่ครั้งก่อนมีอะไรเปลี่ยน ใช้ Passkey หรือรหัส sync เปิดรายการเดียวกันได้หลายเครื่อง',
    lead: 'เก็บหุ้นที่สนใจ ดูกำไรขาดทุนของพอร์ต ตั้งราคาที่รอแล้วให้เว็บแจ้งเตือน และจดโน้ตได้ โดยไม่ต้องสมัครสมาชิก',
    body: `    <noscript><p class="rnote">หน้านี้ต้องเปิด JavaScript เพราะรายชื่อหุ้นเก็บอยู่ในเบราว์เซอร์ของคุณ</p></noscript>
    <div class="lfind madd"><label for="mq">เพิ่มหุ้น</label><input id="mq" type="search" autocomplete="off" placeholder="ชื่อย่อหรือชื่อบริษัท เช่น PTT, NVDA" aria-controls="mhit"><div id="mhit" class="mhit"></div></div>
    <p id="mmsg" class="mmsg" role="status"></p>
    <div id="mjoin" class="mcard" hidden></div>
    <div id="mhot" hidden></div>
    ${loading('mload', 'กำลังโหลดรายการ', MY_EST)}
    <div id="mlist" hidden></div>
    <div id="mport" hidden></div>
    <div id="msince" hidden></div>
    <section class="gsec" id="plans" hidden></section>
    <section class="gsec" id="noti" hidden></section>
    <section class="gsec" id="mnext"><h2>ทำอะไรต่อได้อีก</h2><div class="mgo">${NEXT.map(([id, h, ic, t, d]) => `<a${id ? ` id="${id}"` : ''}${id === 'glearn' && lessons ? ` data-n="${lessons}"` : ''} href="${h}">${ART.icon(...ic, 52)}<span><b>${t}</b><small>${d}</small></span></a>`).join('')}</div></section>
    <section class="gsec" id="sync"><h2>ใช้หลายเครื่อง</h2><p>ดูรายการเดียวกันได้ทั้งมือถือและคอม ไม่ต้องสมัครสมาชิก</p>
    <ol class="sstep">${SYNC_STEPS.map(([ic, t, d], n) => `<li>${ART.icon('site', ic, 64)}<div><b><i>${n + 1}</i>${t}</b><span>${d}</span></div></li>`).join('')}</ol>
    <div id="msync" class="mcard"></div></section>
    <section class="gsec" id="backup"><h2>ไฟล์สำรอง</h2><div class="mcard mbk">${ART.icon('site', 'sync-note', 64)}<div><p>ดาวน์โหลดรายการ พอร์ต ราคาที่รอ โน้ต แผน และบทเรียนที่อ่านแล้วในเครื่องนี้เก็บไว้เอง ไม่ต้องมี Passkey หรือรหัส sync ก็ใช้ได้ กู้คืนได้เมื่อข้อมูลหายหรือเปลี่ยนเครื่อง ไฟล์นี้ไม่ได้เข้ารหัส ใครเปิดไฟล์ก็อ่านได้</p><p class="mrow"><button type="button" class="mbtn main" id="mbk">ดาวน์โหลดไฟล์สำรอง</button><button type="button" class="mbtn" id="mrs">กู้คืนจากไฟล์</button><input type="file" id="mrf" accept="application/json,.json" aria-label="เลือกไฟล์สำรอง" hidden></p><p id="mbs" role="status"></p></div></div></section>
    <section class="gsec" id="store"><h2>รายการของคุณเก็บไว้ที่ไหน</h2>
    <div class="scmp">${SYNC_COMPARE.map(([ic, t, d, ok, no]) => `<div class="mcard"><div class="shd">${ART.icon('site', ic, 64)}<div><h3>${t}</h3><span>${d}</span></div></div><ul>${ok.map((x) => `<li class="y">${x}</li>`).join('')}${no.map((x) => `<li class="w"><span class="sro">ข้อควรระวัง </span>${x}</li>`).join('')}</ul></div>`).join('')}</div>
    <div class="sknow">${SYNC_KNOW.map(([ic, t, d]) => `<div class="mcard">${ART.icon('site', ic, 48)}<div><h3>${t}</h3><p>${d}</p></div></div>`).join('')}</div>
    <p class="rnote">อ่านทั้งหมดได้ที่ <a href="/info/privacy">นโยบายความเป็นส่วนตัว</a></p></section>
    <section class="gsec" id="read"><h2>อ่านตารางนี้อย่างไร</h2><div class="mcard"><p>ราคาเป็นราคาปิดล่าสุด ไม่ใช่ราคาระหว่างวัน <a href="/info/mos">MOS</a> เป็นบวกแปลว่าราคาต่ำกว่ามูลค่าเหมาะสมในรายงาน กดชื่อหุ้นเพื่ออ่านเหตุผล ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p><p>อยากให้เว็บเตือนเมื่อราคาถึงที่รอ กด "+ ราคาที่รอ / โน้ต" ใต้ชื่อหุ้น ใส่ราคา แล้วเปิด "แจ้งเตือนมาที่เครื่องนี้"</p></div></section>
    <script src="/${PLUS_FILE}"></script>
    <script src="/${PORT_FILE}"></script>
    <script src="/${PASS_FILE}"></script>
    <script>${LIB}
${STAR_JS}
${FIND_JS}
${MY_JS}</script>`,
  };
}

// ค้นหุ้นแบบเดียวกับแถบบนของเว็บ (tools/site-header.js) ใช้ใน /all/my และ /all/port
const SEARCH = require('./site-header.js');
const FIND_JS = `${SEARCH.FIND_JS}
${String(SEARCH.rank)}
function findIn(d,w){var k=d.nk||{},f=d.fn||{};return rank(d.s.map(function(x){return[x[0],f[x[0]]||x[1],k[x[0]],x]}),w,1e4).map(function(r){return r[3]})}
function more8(n){return n>8?'<p>มีอีก '+(n-8)+' ตัว พิมพ์เพิ่มเพื่อให้เหลือน้อยลง</p>':''}
// วาดใหม่โดยไม่เสียที่ของแป้นพิมพ์: กลับไปที่ปุ่มเดิม ถ้าแถวนั้นหายไปแล้วไปปุ่มแบบเดียวกันของแถวถัดไป
function sig(x){return[].map.call(x.attributes,function(a){return/^(data-|href)/.test(a.name)?a.name+'='+a.value:''}).join()}
function hold(ids,draw){var a=document.activeElement,box=ids.map(function(i){return document.getElementById(i)}).filter(function(b){return b&&b!==a&&b.contains(a)})[0],all=function(q){return[].slice.call(box.querySelectorAll(q))},key,row,at,kind;if(!box)return draw();
key=sig(a);row=a.closest('tr,li');at=row?all('tr,li').indexOf(row):-1;kind=a.hasAttribute('data-p')?'[data-p="'+a.getAttribute('data-p')+'"]':[].map.call(a.attributes,function(x){return x.name}).filter(function(n){return/^data-/.test(n)}).map(function(n){return'['+n+']'})[0]||'a';draw();if(document.contains(a))return;
var t=all('a,button').filter(function(x){return sig(x)===key})[0],rs=all('tr,li');if(!t&&at>=0&&rs.length){row=rs[Math.min(at,rs.length-1)];t=row.querySelector(kind)||row.querySelector('button,a')}t=t||all('button,a')[0];if(t)t.focus({preventScroll:true})}`;

// ปุ่มดาวทุกที่ + ข้อความแจ้งผล
const STAR_JS = `var MSG={full:'เก็บได้ไม่เกิน 200 ตัว ลบบางตัวก่อน',blocked:'เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล ลองปิดโหมดส่วนตัว',net:'ยังซิงก์ไม่ได้ตอนนี้ รายการในเครื่องนี้เก็บไว้แล้ว',busy:'ตอนนี้มีคำขอมากเกินไป รอสักครู่แล้วลองใหม่ รายการในเครื่องนี้ยังอยู่',gone:'รายการที่ซิงก์ไว้ถูกลบแล้ว รหัส sync และ Passkey เดิมใช้ไม่ได้ รายการในเครื่องนี้ยังอยู่',xfull:'ข้อมูลรวมกันเกินที่ซิงก์ได้ ลบโน้ตหรือรายการซื้อขายเก่าบางส่วนก่อน'};
var sayT;function say(t,h){var e=document.getElementById('mmsg');if(!e)return;e[h?'innerHTML':'textContent']=t||'';clearTimeout(sayT);if(t)sayT=setTimeout(function(){e.textContent=''},7000)}
function stars(){var s=GM.get().s;[].forEach.call(document.querySelectorAll('[data-my]'),function(b){var on=s.indexOf(b.getAttribute('data-my'))>=0;b.setAttribute('aria-pressed',on);b.textContent=on?'★':'☆'})}
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-my]');if(!b)return;var x=b.getAttribute('data-my'),on=b.getAttribute('aria-pressed')!=='true',r=GM.set(x,on);say(r==='ok'?(on?'เก็บ '+x+' ไว้ในหุ้นของฉันแล้ว':'เอา '+x+' ออกแล้ว'):MSG[r]);document.dispatchEvent(new Event('my'));GM.sync(function(s){if(MSG[s])say(MSG[s]);document.dispatchEvent(new Event('my'))})});
document.addEventListener('my',stars);window.addEventListener('storage',function(e){if(e.key===GM.KEY)document.dispatchEvent(new Event('my'))});window.addEventListener('pageshow',function(e){if(e.persisted)document.dispatchEvent(new Event('my'))});stars();`;

const TODAY_JS = `(function(){var f='all',bs=[].slice.call(document.querySelectorAll('[data-f]')),n=new Date(),t=n.getFullYear()+'-'+('0'+(n.getMonth()+1)).slice(-2)+'-'+('0'+n.getDate()).slice(-2);
[].forEach.call(document.querySelectorAll('.mday'),function(d){if(d.getAttribute('data-d')<t)d.remove()});
function draw(){var my=GM.get().s;[].forEach.call(document.querySelectorAll('.msec [data-s]'),function(r){var s=r.getAttribute('data-s'),mine=my.indexOf(s)>=0;r.hidden=!(f==='all'||(f==='my'?mine:r.getAttribute('data-m')===f));if(r.tagName==='A')r.className=mine?'mine':''});
[].forEach.call(document.querySelectorAll('.mday'),function(d){var c=d.querySelectorAll('a:not([hidden])').length;d.hidden=!c;d.querySelector('summary span').textContent=c+' ตัว'});
[].forEach.call(document.querySelectorAll('.msec'),function(s){var any=s.querySelector('[data-s]:not([hidden])'),e=s.querySelector('.mempty'),has=s.querySelector('[data-s]');if(!has)return;if(!e){e=document.createElement('p');e.className='mnone mempty';e.textContent='ไม่มีหุ้นในตัวกรองนี้';s.appendChild(e)}e.hidden=!!any;var w=s.querySelector('.mtw');if(w)w.hidden=!any});cut()}
function cut(){[].forEach.call(document.querySelectorAll('.msec .mtw'),function(w){var c={},lim=f==='all'?4:8,all=w.getAttribute('data-all'),vis=0,rs=[].slice.call(w.querySelectorAll('tr[data-s]')),b=w.nextElementSibling;
rs.forEach(function(r){var m=f==='all'?r.getAttribute('data-m'):'x';if(r.hidden){r.classList.remove('mcut');return}vis++;c[m]=(c[m]||0)+1;r.classList.toggle('mcut',!all&&c[m]>lim)});
var left=w.querySelectorAll('tr.mcut').length;if(!b||!b.classList.contains('mmore')){b=document.createElement('button');b.type='button';b.className='mbtn mmore';w.parentNode.insertBefore(b,w.nextSibling);b.addEventListener('click',function(){var o=w.getAttribute('data-all');if(o)w.removeAttribute('data-all');else w.setAttribute('data-all','1');cut()})}
b.hidden=!left&&!(all&&vis>lim);b.setAttribute('aria-expanded',!!all);b.textContent=all?'ย่อรายการ':'ดูทั้งหมด '+vis+' ตัว'})}
bs.forEach(function(b){b.addEventListener('click',function(){f=b.getAttribute('data-f');bs.forEach(function(x){x.setAttribute('aria-pressed',x===b)});draw();say(f==='my'&&!GM.get().s.length?'ยังไม่มีหุ้นของฉัน กดดาวท้ายแถวเพื่อเก็บ':'')})});
document.addEventListener('my',draw);draw();GM.sync(function(s){if(s==='ok')document.dispatchEvent(new Event('my'))})})();`;

// วัดจากหน้าจริงที่ 390 และ 1366 px: หน้าว่าง · ต่อหนึ่งหุ้น · กล่องสรุปและหัวตาราง
const MY_EST = `var n=s.length,h=live(x.h).length,o=live(x.i).filter(function(k){return x.i[k].n&&s.indexOf(k)>=0}).length;return !n&&!h?(m?216:140):(n?(m?342+183*n:210+90*n):0)+(h?(m?430+48*h:265+21*h):0)+o*(m?70:60)`;
const MY_JS = `(function(){
var P=window.GMPlus?GMPlus(GM):null,D=null,by={},sort='',up=false,fl='',SI,$=function(i){return document.getElementById(i)},E=function(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
var MON=${JSON.stringify(MON)},day=function(d){var p=d.split('-');return +p[2]+' '+MON[p[1]-1]};
var sg=function(v,d){return(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(d)+'%'},cl=function(v){return v>0?'up':v<0?'dn':''},mn=function(v,m){return v==null?'—':(m==='TH'?'฿':'$')+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
var today=function(){var n=new Date();return n.getFullYear()+'-'+('0'+(n.getMonth()+1)).slice(-2)+'-'+('0'+n.getDate()).slice(-2)};
var C=[['หุ้น',0],['ราคา',3],['เปลี่ยน',4],['มูลค่าเหมาะสม',5],['MOS',6],['P/E',7],['ปันผล',8],['งบถัดไป',9]];
var IC=${JSON.stringify({ since: ART.icon('site', 'today', 56), hit: ART.icon('site', 'step-check', 56), port: ART.icon('tools', 'portfolio', 56) })};
var X=function(s){return P?P.get(s):null},HT={lo:function(e,x){return'ลงถึง '+mn(e.lo,x[2])+' แล้ว'},hi:function(e,x){return'ขึ้นถึง '+mn(e.hi,x[2])+' แล้ว'},m:function(e){return'MOS ถึง '+e.m+'% แล้ว'}};
// ราคาที่ใช้เทียบราคาที่รอ (ตรงกับที่ใช้ส่งแจ้งเตือน) · null = ราคายังไม่ยืนยัน
var qx=function(x){var q=D&&D.q&&D.q[x[0]];return q===0?null:q?q[0]:x[3]};
var hit=function(x){return P?P.hits(X(x[0]),qx(x),x[6]):[]},lk=function(s){return'<a href="/'+encodeURIComponent(s)+'"><b>'+E(s)+'</b></a>'};
// ใต้ชื่อหุ้น: ป้ายที่ถึงแล้ว ราคาที่ยังรอ ชุด และโน้ต
function extra(x){if(!P)return'';var e=X(x[0]),np=e&&(e.lo||e.hi)&&qx(x)==null&&x[3]==null?'<i>ไม่มีราคาของหุ้นนี้ จึงเทียบกับราคาที่รอและแจ้งเตือนไม่ได้</i>':'';if(!x[2])return np&&'<div class="mx">'+np+'</div>';var b=np,hs=hit(x),p=qx(x);if(e){b+=hs.map(function(k){return'<i class="hit">'+HT[k](e,x)+'</i>'}).join('');
if(e.lo&&hs.indexOf('lo')<0&&p!=null)b+='<i>รอลงถึง '+mn(e.lo,x[2])+' ต้องลงอีก '+((1-e.lo/p)*100).toFixed(1)+'%</i>';if(e.hi&&hs.indexOf('hi')<0&&p!=null)b+='<i>รอขึ้นถึง '+mn(e.hi,x[2])+' ต้องขึ้นอีก '+((e.hi/p-1)*100).toFixed(1)+'%</i>';if(e.m&&hs.indexOf('m')<0)b+='<i>รอ MOS '+e.m+'%</i>';
if(e.lo||e.hi){if(x[3]!=null&&p==null)b+=(e.lo?'<i>รอลงถึง '+mn(e.lo,x[2])+'</i>':'')+(e.hi?'<i>รอขึ้นถึง '+mn(e.hi,x[2])+'</i>':'')+'<i>ราคากำลังตรวจสอบ</i>';else if(p!=null&&p!==x[3])b+='<i>ราคาปิดล่าสุด '+mn(p,x[2])+' รายงานยังใช้ราคาเดิม</i>'}
if(N&&(e.lo||e.hi)&&N.on(x[0]))b+='<i>แจ้งเตือนเปิดอยู่</i>';b+=(e.l||[]).map(function(l){return'<i class="ls">'+E(l)+'</i>'}).join('')}
return own(x)+'<div class="mx">'+b+'<span class="ma"><button type="button" data-ed="'+E(x[0])+'" aria-label="'+(e?'แก้':'ตั้ง')+'ราคาที่รอและโน้ตของ '+E(x[0])+'">'+(e?'แก้ไข':'+ ราคาที่รอ / โน้ต')+'</button>'+(Q&&!HS[x[0]]?'<a href="${PORT.href}#add='+encodeURIComponent(x[0])+'">+ ใส่ในพอร์ต</a>':'')+'</span></div>'+(e&&e.n?'<p class="mn">'+E(e.n)+(e.np?'<small>ราคาตอนจด '+mn(e.np,x[2])+(e.nd?' (ราคาปิด '+day(e.nd)+')':'')+'</small>':'')+'</p>':'')}
// ตั้งแต่ครั้งก่อน: เรียกทุกครั้งที่วาด เพื่อจดหุ้นที่เพิ่งเก็บไว้เทียบครั้งหน้า (ในรอบเดียวกันสรุปไม่เปลี่ยน)
function sinceBox(){var el=$('msince'),ho=$('mhot'),my=GM.get().s;el.hidden=ho.hidden=true;if(!P||!D||!my.length)return;SI=P.since(by);var hs=my.map(function(s){return by[s]}).filter(function(x){return x&&hit(x).length}),h='';
if(hs.length)h+='<div class="mcard mnews hot">'+IC.hit+'<div><h2>ถึงจุดที่คุณรอ '+hs.length+' ตัว</h2><ul>'+hs.slice(0,8).map(function(x){var e=X(x[0]);return'<li>'+lk(x[0])+' '+hit(x).map(function(k){return HT[k](e,x)}).join(' และ')+' ราคาปิด '+mn(qx(x),x[2])+'</li>'}).join('')+'</ul>'+(hs.length>8?'<p>ดูทั้งหมดได้ด้วยตัวกรอง "ถึงจุดที่รอ" ด้านล่าง</p>':'')+'</div></div>';
ho.hidden=!h;ho.innerHTML=h;var head='<div class="mcard mnews">'+IC.since+'<div><h2>ตั้งแต่คุณเข้ามาครั้งก่อน</h2>';if(!SI)return;
var r=SI.rows.filter(function(x){return my.indexOf(x.s)>=0&&by[x.s]}),mv=r.filter(function(x){return Math.abs(x.pct)>=0.005}).sort(function(a,b){return Math.abs(b.pct)-Math.abs(a.pct)}),fv=r.filter(function(x){return x.fv}),t=today(),lim=new Date(Date.now()+${SOON}*864e5).toISOString().slice(0,10),er=my.map(function(s){return by[s]}).filter(function(x){return x&&x[9]&&x[9]>=t&&x[9]<=lim}).sort(function(a,b){return a[9]<b[9]?-1:1}),dt=new Date(SI.at),li=[];
if(mv.length)li.push('<li><b>ราคาเปลี่ยนมากสุด</b> '+mv.slice(0,4).map(function(x){return lk(x.s)+' '+(x.odd?'ราคาเปลี่ยนผิดปกติ อาจมีการแตกหรือรวมหุ้น':'<span class="'+cl(x.pct)+'">'+sg(x.pct,1)+'</span>')}).join(' · ')+'</li>');
if(fv.length)li.push('<li><b>มูลค่าเหมาะสมเปลี่ยน</b> '+fv.slice(0,4).map(function(x){var m=by[x.s][2];return lk(x.s)+' จาก '+mn(x.fv[0],m)+' เป็น '+mn(x.fv[1],m)}).join(' · ')+(fv.length>4?' และอีก '+(fv.length-4)+' ตัว':'')+'</li>');
if(er.length)li.push('<li><b>ใกล้ประกาศงบ</b> '+er.slice(0,4).map(function(x){return lk(x[0])+' '+day(x[9])+(x[10]?' (คาดการณ์)':'')}).join(' · ')+(er.length>4?' และอีก '+(er.length-4)+' ตัว':'')+'</li>');
if(!li.length)return;el.hidden=false;el.innerHTML=head+'<p>ครั้งก่อนคือ '+dt.getDate()+' '+MON[dt.getMonth()]+' '+('0'+dt.getHours()).slice(-2)+':'+('0'+dt.getMinutes()).slice(-2)+' น. '+(mv.length?'ราคาขึ้น <span class="up">'+mv.filter(function(x){return x.pct>0}).length+'</span> ตัว ลง <span class="dn">'+mv.filter(function(x){return x.pct<0}).length+'</span> ตัว':'ราคาปิดยังเป็นชุดเดิม')+'</p>'+(li.length?'<ul>'+li.join('')+'</ul>':'')+'</div></div>'}
// พอร์ต: สรุปสั้น รายละเอียดอยู่ใน /all/port
var Q=P&&window.GMPort?GMPort(P):null,HS={};
function portBox(){var el=$('mport'),d,sp,ds;HS={};if(!Q||!D){el.hidden=true;return}d=Q.holds(P.load(),by);d.forEach(function(r){if(!r.own&&r.q>0)(HS[r.s]=HS[r.s]||[]).push(r)});el.hidden=!d.length;$('gport').hidden=!!d.length;if(el.hidden)return;
var R=Q.sum(d,D,Q.rate()),head='<div class="mcard mnews mpf">'+IC.port+'<div><h2>พอร์ตของฉัน',go='<p class="mrow"><a class="mbtn main" href="${PORT.href}">ดูรายละเอียดพอร์ต</a></p></div></div>';
if(R.mixed&&Q.rate()===null){Q.askFx(function(){list()});el.innerHTML=head+'</h2><p>กำลังดึงค่าเงินเพื่อรวมเป็นบาท</p>'+go;return}
Q.watch(d,function(){list()});ds=P.load();sp=d.filter(function(r){return Q.split(ds,r)}).map(function(r){return r.s}).filter(function(s,i,a){return a.indexOf(s)===i});if(sp.length)go='<p class="pspl" style="margin:12px 0">'+Q.some(sp)+' อาจแตกพาร์หรือรวมหุ้นหลังจากที่คุณจด กำไรขาดทุนที่เห็นจึงอาจผิด ตรวจและกดปรับได้ในหน้าพอร์ต</p>'+go;
el.innerHTML=R.ps.map(function(p,i){return head+(R.ps.length>1?(p.cur==='TH'?' ส่วนที่เป็นบาท':' ส่วนที่เป็นดอลลาร์'):'')+'</h2>'+Q.tiles(p)+(i===R.ps.length-1?go:'</div></div>')}).join('')||head+'</h2><p>ยังคิดมูลค่าไม่ได้ เพราะไม่มีราคาของรายการที่ใส่ไว้</p>'+go}
function own(x){var a=HS[x[0]];if(!a)return'';var q=0,c=0,ok=1;a.forEach(function(r){q+=r.q;if(r.cost==null)ok=0;else c+=r.cost});var g=ok&&c>0&&x[3]!=null?(q*x[3]/c-1)*100:null;
return'<p class="mown">ถือ '+q.toLocaleString('en-US',{maximumFractionDigits:6})+' หุ้น'+(x[3]!=null?' มูลค่า '+mn(q*x[3],x[2]):'')+(g==null?'':' <span class="'+cl(g)+'">'+(Math.abs(g)<.05?'เท่าทุน':(g>0?'กำไร ':'ขาดทุน ')+sg(g,1))+'</span> จากทุน '+mn(c/q,x[2]))+'</p>'}
function pick(x){if(!fl)return true;if(fl==='$')return!!HS[x[0]];if(fl==='!')return hit(x).length>0;var e=X(x[0]);return!!(e&&(e.l||[]).indexOf(fl.slice(1))>=0)}
// แผนที่เก็บจากเครื่องมือการเงิน
var TL=${JSON.stringify(((T) => Object.fromEntries([...T.TOOLS.map((t) => [t.slug, t]), ...Object.entries(T.MOVED).map(([a, b]) => [a, T.TOOLS.find((t) => t.slug === b)])].map(([k, t]) => [k, [t.label, ART.icon('tools', t.slug, 44)]])))(require('./tool-pages.js')))};
// ไม่มีข้อมูลในเครื่อง = ไม่ให้โหลดไฟล์เปล่า
var NOBK='ยังไม่มีข้อมูลให้สำรอง เก็บหุ้น ใส่พอร์ต หรือเก็บแผนก่อน';
function bkn(){var f=JSON.parse(P.backup()),n=function(m){return Object.keys(f[m]||{}).length};return{s:f.s.length,h:n('h'),w:n('w'),l:n('l'),all:f.s.length+n('i')+n('p')+n('h')+n('t')+n('w')+n('l')}}
// บทเรียนที่อ่านแล้ว บนการ์ดทางไปต่อ
function learn(){var a=$('glearn'),n=P?bkn().l:0,t=+a.getAttribute('data-n');if(n)a.querySelector('small').textContent='อ่านแล้ว '+(t?Math.min(n,t)+' จาก '+t:n)+' บท'}
function bks(){if(!P)return;var no=!bkn().all,m=$('mbs');$('mbk').disabled=no;$('mbk').classList.toggle('main',!no);if(no&&!m.textContent)m.textContent=NOBK;else if(!no&&m.textContent===NOBK)m.textContent=''}
function plans(){bks();var el=$('plans'),a=P?P.plans().filter(function(p){return TL[p.t]}):[];el.hidden=!a.length;if(!a.length){el.innerHTML='';return}
el.innerHTML='<h2>แผนที่เก็บไว้ '+a.length+' แผน</h2><ul class="mplan">'+a.map(function(p){var t=TL[p.t],b=function(k,l){return'<button type="button"'+(k==='del'?' class="rm"':'')+' data-pl="'+k+'" data-id="'+E(p.id)+'" aria-label="'+l+' '+E(p.n)+'">'+l+'</button>'};return'<li>'+t[1]+'<div><a href="/tools/'+p.t+E(p.q.replace('?','#'))+'"><b>'+E(p.n)+'</b></a>'+(p.r?'<p>'+E(p.r)+'</p>':'')+'<small>'+(p.n===t[0]?'':E(t[0])+' · ')+(p.d?'เก็บเมื่อ '+day(p.d)+' '+(+p.d.slice(0,4)+543):'')+'</small></div><div class="mx"><a class="go" href="/tools/'+p.t+E(p.q.replace('?','#'))+'" aria-label="เปิดแผน '+E(p.n)+'">เปิดแผน</a>'+b('name','เปลี่ยนชื่อ')+b('del','ลบ')+'</div></li>'}).join('')+'</ul><p class="rnote">ผลที่เห็นคือผลตอนกดเก็บ เปิดแผนแล้วเว็บจะคำนวณใหม่ด้วยข้อมูลล่าสุด</p>'}
// แจ้งเตือนของเครื่องนี้ (_template/my-push.js)
var N=P&&window.GMPush?GMPush(GM,P):null,nst='',IOS=${JSON.stringify([['ios-share', 'แตะปุ่มแชร์ใน Safari', 'ถ้าใช้ iPhone รุ่นใหม่ ปุ่มอาจอยู่ในเมนูจุดสามจุด'], ['ios-add', 'เลือก เพิ่มไปยังหน้าจอโฮม', 'ถ้ามีตัวเลือก เปิดเป็นเว็บแอป ให้เปิดไว้'], ['ios-open', 'เปิดกาวหุ้นจากไอคอนใหม่', 'ถ้ารายการว่าง ให้เข้าด้วย Passkey หรือรหัส sync แล้วเปิดแจ้งเตือนในหุ้นที่ต้องการ']].map(([ic, t, d]) => [ART.icon('site', ic, 64), t, d]))};
function noti(t){var el=$('noti'),c=N?N.can():'no',a=N?N.list():[],f=N?N.news():0,any=a.length||f,sw=function(k,h,d){return'<label class="nsw"><input type="checkbox" role="switch" data-nk="'+k+'"'+(f&k?' checked':'')+'><span><b>'+h+'</b><small>'+d+'</small></span></label>'};if(t!=null)nst=t;el.hidden=!N||(!any&&((c!=='ios'&&c!=='ok')||!GM.get().s.length));if(el.hidden){el.innerHTML='';if(t&&t!=='lost')say(t);nst='';return}
var h='<h2>แจ้งเตือน</h2>';if(c==='ios')h+='<p>iPhone และ iPad รับแจ้งเตือนได้เมื่อเปิดจากไอคอนบนหน้าจอโฮม ทำครั้งเดียว 3 ขั้น</p><ol class="sstep">'+IOS.map(function(x,i){return'<li>'+x[0]+'<div><b><i>'+(i+1)+'</i>'+x[1]+'</b><span>'+x[2]+'</span></div></li>'}).join('')+'</ol>';
else h+='<div class="mcard mbk">${ART.icon('site', 'noti-bell', 64)}<div><h3>'+(nst==='lost'?'เครื่องนี้หยุดรับแจ้งเตือนแล้ว':a.length?'ราคาที่รอ เปิดอยู่ '+a.length+' ตัวในเครื่องนี้':'ส่งมาที่เครื่องนี้')+'</h3><p>'+(a.length?a.slice(0,12).map(lk).join(' · ')+(a.length>12?' และอีก '+(a.length-12)+' ตัว':''):'ราคาที่รอ ตั้งและเปิดได้ที่ปุ่มใต้ชื่อหุ้นแต่ละตัว')+'</p>'+sw(1,'มีบทวิเคราะห์ใหม่','ทุกหุ้นในรายการ ไม่รวมการแก้คำหรืออัปเดตราคา')+sw(2,'ถึงวันประกาศงบ','ทุกหุ้นในรายการ เช้าวันที่ปฏิทินระบุ วันนั้นอาจเลื่อน')+'<p>ส่งช่วง 8 โมงเช้าถึงบ่ายโมง เรื่องของเช้านั้นรวมเป็นข้อความเดียว ราคาที่ถึงหลังจากนั้นส่งแยก ไม่ส่งเรื่องเดิมซ้ำ</p><p class="mrow"'+(any?'':' hidden')+'>'+(nst==='lost'?'<button type="button" class="mbtn main" data-no="redo">เปิดใหม่</button>':'<button type="button" class="mbtn main" data-no="test">ลองส่งข้อความ</button>')+'<button type="button" class="mbtn red" data-no="stop">ปิดทั้งหมด</button></p><p id="nst" role="status">'+E(nst==='lost'?'':nst)+'</p></div></div>';el.innerHTML=h}
$('noti').addEventListener('change',function(e){var k=+e.target.getAttribute('data-nk'),on=e.target.checked;if(!k)return;var go=function(){$('nst').textContent='กำลังบันทึก';[].forEach.call($('noti').querySelectorAll('input'),function(i){i.disabled=true});N.kind(k,on,function(s){noti(s==='ok'?(on?'เปิดแล้ว นับจากเรื่องใหม่หลังจากนี้':'ปิดแล้ว'):N.MSG[s]||N.MSG.net);var b=$('noti').querySelector('[data-nk="'+k+'"]');if(b)b.focus({preventScroll:true})})};
if(!on)return go();N.ask(function(s){if(s==='ok')return go();e.target.checked=false;$('nst').textContent=N.MSG[s]||N.MSG.no})});
$('noti').addEventListener('click',function(e){var b=e.target.closest('[data-no]');if(!b)return;var k=b.getAttribute('data-no'),end=function(ok){return function(s){noti(s==='ok'?ok:s==='lost'?s:N.MSG[s]||N.MSG.net);if(s==='ok'&&k!=='test')list()}},on=function(t){b.disabled=true;$('nst').textContent=t};
if(k==='test'){on('กำลังส่ง');N.test(end('ส่งแล้ว ข้อความควรขึ้นในไม่กี่วินาที ถ้าไม่เห็น ให้ดูว่าเครื่องปิดเสียงหรือปิดแจ้งเตือนของเบราว์เซอร์อยู่ไหม'))}
if(k==='redo')N.ask(function(s){if(s!=='ok'){nst='lost';noti();$('nst').textContent=N.MSG[s]||N.MSG.no;return}on('กำลังเปิดใหม่');N.redo(end('เปิดแจ้งเตือนแล้ว'))});
if(k==='stop'&&confirm('ปิดแจ้งเตือนทั้งหมดในเครื่องนี้ใช่ไหม ราคาที่รอยังอยู่')){on('กำลังปิด');N.stop(end('ปิดแจ้งเตือนในเครื่องนี้แล้ว'))}});
// ส่งรายการล่าสุดให้เซิร์ฟเวอร์เมื่อหุ้นหรือราคาที่รอเปลี่ยน · เครื่องหยุดรับ = บอกในกล่อง
var nt;function ncheck(ms){if(!N)return;clearTimeout(nt);nt=setTimeout(function(){N.check(function(s){noti(s==='lost'?s:nst==='lost'?'':null)})},ms)}
// ของจริงพร้อมแล้ว เอาที่ว่างระหว่างโหลดออกพร้อมกันในเฟรมเดียว
function show(){var w=$('mload');if(w){w.parentNode.removeChild(w);$('mlist').hidden=false}}
function list(){hold(['mlist','mport','msince','mhot','plans','noti'],draw)}
function draw(){var my=GM.get().s,h='';plans();learn();noti();if(!D)return;show();portBox();sinceBox();
if(!my.length){$('mlist').innerHTML='<div class="mcard mhello"><b>ยังไม่มีหุ้นในรายการ</b><p>ค้นหาด้านบน หรือกดปุ่มเก็บในหน้ารายงานของหุ้นแต่ละตัว</p><p class="mtry">ลองเริ่มจาก '+['ANT','NVDA','PTT','ADVANC'].filter(function(s){return by[s]}).map(function(s){return'<button type="button" class="mbtn" data-add="'+s+'">'+s+'</button>'}).join(' ')+'</p></div>';return}
var xs=my.map(function(s){return by[s]||[s,'ไม่มีรายงานนี้ในเว็บแล้ว','',null,null,null,null,null,null,null]}),t=today(),lim=new Date(Date.now()+${SOON}*864e5).toISOString().slice(0,10),n=function(f){return xs.filter(f).length};
if(sort!==''){xs.sort(function(a,b){var p=a[sort],q=b[sort];if(p===q)return 0;if(p==null)return 1;if(q==null)return -1;return(p<q?-1:1)*(up?1:-1)})}else xs.reverse();
h='<dl class="mtiles"><div><dt>หุ้นในรายการ</dt><dd>'+xs.length+'</dd></div><div><dt>ราคาต่ำกว่ามูลค่า</dt><dd>'+n(function(x){return x[6]>0})+'</dd></div><div><dt>ขึ้น / ลง วันล่าสุด</dt><dd><span class="up">'+n(function(x){return x[4]>0})+'</span> / <span class="dn">'+n(function(x){return x[4]<0})+'</span></dd></div><div><dt>ใกล้ประกาศงบใน ${SOON} วัน</dt><dd>'+n(function(x){return x[9]&&x[9]>=t&&x[9]<=lim})+'</dd></div></dl>';
var fs=[['','ทั้งหมด',xs.length]],ho=n(function(x){return hit(x).length>0});if(ho)fs.push(['!','ถึงจุดที่รอ',ho]);var pn=n(function(x){return!!HS[x[0]]});if(pn)fs.push(['$','ในพอร์ต',pn]);if(P)P.lists().forEach(function(l){var c=n(function(x){var e=X(x[0]);return!!(e&&(e.l||[]).indexOf(l)>=0)});if(c)fs.push(['#'+l,l,c])});
if(!fs.some(function(f){return f[0]===fl}))fl='';if(fs.length>1)h+='<div class="mfil" role="group" aria-label="เลือกชุดรายการ">'+fs.map(function(f){return'<button type="button" data-fl="'+E(f[0])+'" aria-pressed="'+(f[0]===fl)+'">'+E(f[1])+' '+f[2]+'</button>'}).join('')+'</div>';xs=xs.filter(pick);
h+='<div class="mtw"><table class="mtab msort"><thead><tr>'+C.map(function(c,i){return'<th'+(i?' class="num"':'')+(sort===c[1]?' aria-sort="'+(up?'ascending':'descending')+'"':'')+'><button type="button" data-c="'+c[1]+'">'+c[0]+'</button></th>'}).join('')+'<th><span class="sro">เอาออก</span></th></tr></thead><tbody>'+xs.map(function(x){var g=function(l,v){return'<td class="num" data-l="'+l+'">'+v+'</td>'},nm='<b>'+E(x[0])+'</b> '+E(x[1]);
return'<tr><td>'+(x[2]?'<a href="/'+encodeURIComponent(x[0])+'">'+nm+'</a>':nm)+extra(x)+'</td>'+g('ราคา',mn(x[3],x[2]))+g('เปลี่ยน',x[4]==null?'—':'<span class="'+cl(x[4])+'">'+sg(x[4],2)+'</span>')+g('มูลค่า',mn(x[5],x[2]))+g('MOS',x[6]==null?'—':'<span class="'+cl(x[6])+'">'+sg(x[6],1)+'</span>')+g('P/E',x[7]==null?'—':x[7].toFixed(1))+g('ปันผล',x[8]==null?'—':x[8].toFixed(2)+'%')+g('งบถัดไป',x[9]&&x[9]>=t?day(x[9])+(x[10]?' (คาดการณ์)':''):'—')+'<td class="mst"><button type="button" class="mstar" data-del="'+E(x[0])+'" aria-label="เอา '+E(x[0])+' ออก">×</button></td></tr>'}).join('')+'</tbody></table></div><p class="rnote">ราคาปิด '+[['TH','หุ้นไทย'],['US','หุ้นสหรัฐ']].filter(function(k){return D.d[k[0]]}).map(function(k){return k[1]+' '+day(D.d[k[0]])}).join(' · ')+' วันประกาศงบมาจากปฏิทินของ Yahoo Finance และ TradingView (คาดการณ์) และอาจเลื่อน ช่องว่างแปลว่าไม่มีข้อมูล</p>';
$('mlist').innerHTML=h}
var fmt=function(c){return c.replace(/(.{4})(?=.)/g,'$1-')},ST={xfull:MSG.xfull,ok:'ตรงกันทุกเครื่องแล้ว',net:'ต่อเซิร์ฟเวอร์ไม่ได้ตอนนี้ รายการในเครื่องนี้ยังอยู่ครบ',busy:MSG.busy,full:MSG.full,blocked:MSG.blocked,gone:MSG.gone,bad:'รหัสต้องมี 16 ตัว ลองตรวจอีกครั้ง',daily:'วันนี้สร้างรหัสใหม่ครบจำนวนของเว็บแล้ว ลองใหม่พรุ่งนี้หลัง 7 โมงเช้า รหัสเดิมยังใช้ได้',ip:'วันนี้มีการสร้างรหัสจากอินเทอร์เน็ตที่คุณใช้อยู่แล้ว สร้างใหม่ได้หลัง 7 โมงเช้า หรือกดสร้างด้วย Passkey แทน ถ้ามีรหัสแล้วใช้รหัสเดิมเชื่อมเครื่องนี้ได้เลย',none:'ไม่พบรหัสนี้ อาจพิมพ์ผิดหรือถูกลบแล้ว',back:'กลับมาใช้รหัสเดิมแล้ว รายการตรงกันทุกเครื่อง',off:''};
var K=window.GMPass?GMPass(GM):null,pkOk=false,pkl,KN={iphone:'iPhone',ipad:'iPad',android:'Android',mac:'Mac',windows:'Windows',other:'เครื่องอื่น'};
ST.cancel='ยังไม่ได้ใช้ Passkey อาจกดยกเลิกหรือหมดเวลา ลองใหม่ได้';ST.again='สร้าง Passkey แล้ว เหลือยืนยันอีกครั้งเดียว กดปุ่มเพิ่ม Passkey เพื่อยืนยัน';ST.noprf='เครื่องหรือเบราว์เซอร์นี้ยังใช้ Passkey กับเว็บเราไม่ได้ ใช้รหัส sync แทนได้เลย';ST.perr='ใช้ Passkey ไม่สำเร็จ ลองใหม่หรือใช้รหัส sync';ST.pnone='เปิดด้วย Passkey นี้ไม่ได้ อาจถูกถอดไปแล้ว หรือเครื่องนี้ใช้อันเดิมร่วมกับเครื่องอื่นไม่ได้ ใส่รหัส sync แล้วเพิ่ม Passkey ของเครื่องนี้';ST.pmax='มี Passkey ครบ 10 อันแล้ว ถอดอันที่ไม่ใช้ก่อน';
function keys(){if(!K||!GM.get().code)return;K.list(function(p){pkl=p;var e=$('pkl');if(e)e.innerHTML=pks()})}
function pks(){return pkl&&pkl.length?'<ul class="pkl">'+pkl.map(function(p){var n=KN[p.k]||KN.other;return'<li><span><b>'+n+'</b><small>เพิ่มเมื่อ '+day(p.d)+' '+(+p.d.slice(0,4)+543)+'</small></span><div class="mx"><button type="button" class="rm" data-do="pdrop" data-id="'+E(p.id)+'" aria-label="ถอด Passkey ของ '+n+'">ถอด</button></div></li>'}).join('')+'</ul>':pkl===null?'<p>อ่านรายการ Passkey ไม่ได้ตอนนี้</p>':''}
function box(t){var d=GM.get(),v=$('mc')?$('mc').value:'',some=pkl&&pkl.length;
$('msync').innerHTML=d.code?'<div class="stwo"><div><h3>Passkey</h3><p>'+(pkOk?'เข้าเครื่องอื่นด้วยหน้า นิ้ว หรือรหัสเครื่อง บางเครื่องใช้อันเดิมร่วมกันไม่ได้ ให้ใส่รหัส sync ครั้งแรก แล้วเพิ่ม Passkey ของเครื่องนั้น':'เบราว์เซอร์นี้เพิ่ม Passkey ให้เว็บเราไม่ได้ ลองเปิดใน Safari หรือ Chrome รุ่นล่าสุด หรือใช้รหัส sync')+'</p><div id="pkl">'+pks()+'</div>'+(pkOk?'<p class="mrow"><button type="button" class="mbtn'+(some?'':' main')+'" data-do="padd">เพิ่ม Passkey</button></p>':'')+'</div><div class="sdiv"><h3>รหัส sync สำรอง</h3><p class="mcode">'+fmt(d.code)+'</p><p>จดรหัสหรือส่งลิงก์ให้ตัวเอง ใครมีรหัสนี้จะเห็นและแก้รายการได้ ถ้ารหัสหายเรากู้ให้ไม่ได้</p><p class="mrow"><button type="button" class="mbtn'+(pkOk&&!some?'':' main')+'" data-do="code">คัดลอกรหัส</button><button type="button" class="mbtn" data-do="link">คัดลอกลิงก์ไปเปิดอีกเครื่อง</button></p></div></div><p id="mst" role="status"></p><p class="mrow sfoot"><button type="button" class="mbtn" data-do="leave">เลิกเชื่อมเครื่องนี้</button><button type="button" class="mbtn red" data-do="wipe">ลบรายการออกจากเซิร์ฟเวอร์</button></p><div id="mdel" class="mdel" role="alertdialog" aria-labelledby="mdelh" hidden><b id="mdelh">ลบถาวร กู้คืนไม่ได้</b><p>รายการบนเซิร์ฟเวอร์จะถูกลบทันที รหัส '+fmt(d.code)+' และ Passkey ทุกอันจะใช้ไม่ได้อีก ทุกเครื่องจะหยุด sync และเรากู้คืนให้ไม่ได้ แจ้งเตือนในเครื่องนี้จะปิดด้วย หุ้นที่เก็บในแต่ละเครื่องยังอยู่</p><p>ถ้าวันนี้มีการสร้างรหัสจากอินเทอร์เน็ตนี้แล้ว จะสร้างรหัสใหม่ได้หลัง 7 โมงเช้าพรุ่งนี้ หรือสร้างด้วย Passkey แทน</p><p class="mrow"><button type="button" class="mbtn" data-do="keep">ยกเลิก</button><button type="button" class="mbtn del" data-do="wipeok">ยืนยันลบถาวร</button></p></div>':
'<div class="stwo"><div><h3>'+(pkOk?'ใช้ Passkey':'เริ่มใช้ครั้งแรก')+'</h3><p>'+(pkOk?'สแกนหน้า นิ้ว หรือใส่รหัสเครื่อง ไม่ต้องบอกชื่อหรืออีเมล':'สร้างรหัสในเครื่องที่มีรายการของคุณ')+'</p><p class="mrow">'+(pkOk?'<button type="button" class="mbtn main" data-do="pnew">สร้างด้วย Passkey</button><button type="button" class="mbtn" data-do="pin">เข้าด้วย Passkey</button>':'<button type="button" class="mbtn main" data-do="start">สร้างรหัส sync</button>')+'</p>'+(pkOk?'<p>เคยสร้างแล้วในเครื่องอื่น กดเข้าด้วย Passkey ได้เลย</p>':'')+(d.old?'<p>เครื่องนี้จำรหัสล่าสุดที่ลงท้ายด้วย <b>'+E(String(d.old).slice(-4))+'</b> ไว้ ถ้ารหัสยังใช้ได้ กดสร้างแล้วจะได้รหัสเดิม ถ้าใช้เครื่องร่วมกับคนอื่นหรือมีคนอื่นรู้รหัสนี้ ให้กดลืม</p><p class="mrow"><button type="button" class="mbtn" data-do="forget">ลืมรหัสนี้</button></p>':'')+'</div><form id="mf" class="sdiv"><h3><label for="mc">'+(pkOk?'ใช้รหัส sync':'มีรหัสอยู่แล้ว')+'</label></h3><p>ใส่รหัสจากเครื่องเดิมเพื่อใช้รายการเดียวกัน</p><div class="mrow"><input id="mc" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"><button class="mbtn">เชื่อมเครื่องนี้</button></div>'+(pkOk?'<p class="mrow"><button type="button" class="mbtn" data-do="start">สร้างรหัส sync โดยไม่ใช้ Passkey</button></p>':'')+'</form></div><p id="mst" role="status"></p>';
if($('mc'))$('mc').value=v;$('mst').textContent=t||''}
function done(s){box(ST[s]);document.dispatchEvent(new Event('my'))}
function copy(t,ok){var bad=function(){window.prompt('คัดลอกข้อความนี้',t)};if(navigator.clipboard)navigator.clipboard.writeText(t).then(function(){$('mst').textContent=ok},bad);else bad()}
$('msync').addEventListener('submit',function(e){e.preventDefault();$('mst').textContent='กำลังเชื่อม';GM.join($('mc').value,done)});
$('msync').addEventListener('click',function(e){var b=e.target.closest('[data-do]');if(!b)return;var k=b.getAttribute('data-do'),c=GM.get().code;
if(k==='pnew'){wait(b,'ทำตามที่เครื่องของคุณแสดง');K.make(plabel(),function(s){var made=!!GM.get().code,t=s==='ok'?'สร้างแล้ว จดรหัส sync ไว้สำรองด้วย':made?'สร้างรายการแล้ว แต่ยังเพิ่ม Passkey ไม่สำเร็จ กดเพิ่ม Passkey อีกครั้ง':s==='ip'?'วันนี้มีการสร้างรายการด้วย Passkey จากอินเทอร์เน็ตนี้ครบ 5 ครั้งแล้ว ลองใหม่หลัง 7 โมงเช้า ถ้าเคยสร้างแล้ว กดเข้าด้วย Passkey ได้เลย':s==='again'?'สร้าง Passkey แล้ว เหลือยืนยันอีกครั้งเดียว กดสร้างด้วย Passkey อีกครั้ง':ST[s]||ST.perr;if(!made)return box(t);document.dispatchEvent(new Event('my'));GM.sync(function(){});K.list(function(p){pkl=p;box(t)})},1)}
if(k==='padd'){padd('เพิ่ม Passkey แล้ว',b)}
if(k==='pin'){wait(b,'ทำตามที่เครื่องของคุณแสดง');K.login(function(s){if(s==='ok')pkl=undefined;done(s);if(s==='ok'){$('mst').textContent='เข้าด้วย Passkey แล้ว รายการตรงกันทุกเครื่อง';keys()}})}
if(k==='pdrop'&&confirm('ถอด Passkey นี้ใช่ไหม จะใช้เข้ารายการนี้ไม่ได้อีก เครื่องที่เชื่อมอยู่แล้วยังใช้ต่อได้จนกว่าจะกดเลิกเชื่อมในเครื่องนั้น')){b.disabled=true;K.drop(b.getAttribute('data-id'),function(s){$('mst').textContent=s==='ok'?'ถอดแล้ว ลบ Passkey ที่ค้างในเครื่องได้จากหน้าตั้งค่ารหัสผ่านของเครื่อง':ST[s]||ST.net;keys()})}
if(k==='start'){b.disabled=true;$('mst').textContent='กำลังสร้างรหัส';GM.start(function(s){done(s);if(s==='ok'){$('mst').textContent='สร้างแล้ว เก็บรหัสนี้ไว้ให้ดี';GM.sync(function(r){if(r!=='ok'&&MSG[r])say(MSG[r])})}})}
if(k==='code')copy(fmt(c),'คัดลอกรหัสแล้ว');if(k==='link')copy(location.origin+'${MY.href}#k='+c,'คัดลอกลิงก์แล้ว ลิงก์นี้มีรหัสอยู่ข้างใน อย่าโพสต์สาธารณะ');
if(k==='leave'&&confirm('เลิกเชื่อมเครื่องนี้ใช่ไหม รายการในเครื่องนี้และเครื่องอื่นยังอยู่ เครื่องนี้จะจำรหัสไว้จนกว่าคุณจะกดลืมรหัส')){GM.leave();box('เลิกเชื่อมแล้ว')}
if(k==='forget'&&confirm('ลืมรหัสนี้ใช่ไหม ถ้าไม่ได้จดไว้จะกลับมาใช้รหัสเดิมไม่ได้ และอาจสร้างรหัสใหม่ได้อีกครั้งหลัง 7 โมงเช้าพรุ่งนี้')){GM.forget();box('ลืมรหัสแล้ว')}
if(k==='wipe'){$('mdel').hidden=false;$('mdel').querySelector('button').focus()}if(k==='keep'){$('mdel').hidden=true;$('msync').querySelector('[data-do=wipe]').focus()}
if(k==='wipeok'){b.disabled=true;$('mst').textContent='กำลังลบ';GM.wipe(function(s){box(s==='ok'?'ลบถาวรแล้ว':ST[s]);if(s==='ok'&&N)N.stop(function(x){noti(x==='ok'?'ปิดแจ้งเตือนในเครื่องนี้แล้ว':N.MSG[x]||N.MSG.net)})})}});
function wait(b,t){b.disabled=true;$('mst').textContent=t}
// ชื่อที่เห็นในเครื่องตอนบันทึก Passkey = ชื่อเว็บ ไม่ใส่วันที่ (เจ้าของเว็บกำหนด)
function plabel(){return'gaohoon.com'}
function padd(ok,b){if(b)b.disabled=true;$('mst').textContent='ทำตามที่เครื่องของคุณแสดง';K.make(plabel(),function(s){K.list(function(p){pkl=p;box(s==='ok'?ok:ST[s]||ST.perr)})})}
function add(s){var r=GM.set(s,true);say(r==='ok'?'เก็บ '+s+' แล้ว':MSG[r]);document.dispatchEvent(new Event('my'));push()}
function push(){GM.sync(function(s){if(s!=='off')done(s)})}
$('mlist').addEventListener('click',function(e){var q=e.target.closest('[data-fl]'),w=e.target.closest('[data-ed]');
if(q){fl=q.getAttribute('data-fl');list();[].forEach.call(document.querySelectorAll('[data-fl]'),function(b){if(b.getAttribute('data-fl')===fl)b.focus()});return}
if(w&&P){var z=w.getAttribute('data-ed'),y=by[z];P.edit(z,{name:y[1],mk:y[2],px:y[3],date:D.d[y[2]]},function(){say('บันทึก '+z+' แล้ว');document.dispatchEvent(new Event('my'));push()});return}
var a=e.target.closest('[data-add]'),x=e.target.closest('[data-del]'),c=e.target.closest('[data-c]');if(a){add(a.getAttribute('data-add'));row(a.getAttribute('data-add'))}
if(x){var s=x.getAttribute('data-del');GM.set(s,false);say('เอา '+E(s)+' ออกแล้ว <button type="button" class="mbtn" data-undo="'+E(s)+'">เลิกทำ</button>',1);document.dispatchEvent(new Event('my'));push()}
if(c){var k=+c.getAttribute('data-c');if(sort===k)up=!up;else{sort=k;up=k===0||k===7||k===9}var hr=document.querySelector('.msort thead tr'),hx=hr.scrollLeft;list();document.querySelector('.msort thead tr').scrollLeft=hx;var hb=document.querySelector('.msort [data-c="'+k+'"]');hb.focus();hb.scrollIntoView({block:'nearest',inline:'nearest'})}});
$('mmsg').addEventListener('click',function(e){var u=e.target.closest('[data-undo]');if(u){var s=u.getAttribute('data-undo');add(s);row(s)}});
function row(s){var b=$('mlist').querySelector('[data-del="'+s+'"]');if(b)b.focus()}
function find(){var w=$('mq').value.trim(),my=GM.get().s,o=D&&w?findIn(D,w):[];
$('mhit').innerHTML=!w?'':o.length?o.slice(0,8).map(function(x){var on=my.indexOf(x[0])>=0;return'<button type="button" data-hit="'+x[0]+'"'+(on?' disabled':'')+'><b>'+x[0]+'</b> '+E(x[1])+'<i>'+(on?'เก็บแล้ว':'+ เก็บ')+'</i></button>'}).join('')+more8(o.length):D?'<p>ไม่พบหุ้นนี้ในเว็บ ลองพิมพ์ชื่อย่อ หรือ <a href="/all/ask#q='+encodeURIComponent($('mq').value.trim().slice(0,12))+'">ขอให้เราวิเคราะห์</a></p>':''}
$('mq').addEventListener('input',find);$('mq').addEventListener('keydown',function(e){if(e.key==='Enter'){var b=$('mhit').querySelector('button');if(!b)return;if(b.disabled)say(b.getAttribute('data-hit')+' อยู่ในรายการแล้ว');else b.click()}});
$('mhit').addEventListener('click',function(e){var b=e.target.closest('[data-hit]');if(b){add(b.getAttribute('data-hit'));$('mq').value='';find();$('mq').focus()}});
if(P)window.addEventListener('storage',function(e){if(e.key===P.KEY)list()});else $('backup').hidden=true;
if(P){$('mbk').addEventListener('click',function(){var n=bkn();if(!n.all){bks();return}var a=document.createElement('a'),u=URL.createObjectURL(new Blob([P.backup()],{type:'application/json'}));a.href=u;a.download='gaohoon-my-'+today()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},9e3);$('mbs').textContent='สร้างไฟล์แล้ว มี'+([n.s?'หุ้น '+n.s+' ตัว':'',n.h?'รายการในพอร์ต '+n.h+' รายการ':'',n.w?'แผน '+n.w+' แผน':'',n.l?'บทเรียนที่อ่านแล้ว '+n.l+' บท':''].filter(Boolean).join(' ')||'ราคาที่รอและโน้ต')+' เก็บไว้ในที่ที่หาเจอ'});
$('mrs').addEventListener('click',function(){$('mrf').click()});$('mrf').addEventListener('change',function(){var f=this.files[0],t=this;if(!f)return;var R=new FileReader(),no='เปิดไฟล์นี้ไม่ได้ เลือกไฟล์สำรองที่ดาวน์โหลดจากหน้านี้';if(f.size>1e6){$('mbs').textContent=no;t.value='';return}
R.onload=function(){var r=P.restore(R.result);$('mbs').textContent=r.st==='ok'?'กู้คืนแล้ว เพิ่มหุ้น '+r.n+' ตัว และข้อมูลอื่น '+r.x+' รายการ ของเดิมในเครื่องนี้ยังอยู่':MSG[r.st]||no;t.value='';if(r.st==='ok'){document.dispatchEvent(new Event('my'));push()}};R.onerror=function(){$('mbs').textContent=no;t.value=''};R.readAsText(f)})}
$('plans').addEventListener('click',function(e){var b=e.target.closest('[data-pl]');if(!b)return;var id=b.getAttribute('data-id'),p=P.plans().filter(function(x){return x.id===id})[0],ok=function(t){return function(){say(t);hold(['plans'],plans);push()}};if(!p)return;if(b.getAttribute('data-pl')==='name')P.plan({id:id},ok('เปลี่ยนชื่อแล้ว'));else if(confirm('ลบแผน "'+p.n+'" ใช่ไหม')){var r=P.put([['w',id,null]]);if(r==='ok')ok('ลบแผนแล้ว')();else say(MSG[r])}});
plans();if(location.hash==='#plans'&&!$('plans').hidden)$('plans').scrollIntoView();
document.addEventListener('my',function(){list();if(D)find();ncheck(9e3)});
function ask(){var hash=/^#k=(.+)$/.exec(location.hash);if(!hash)return;history.replaceState(null,'',location.pathname);var code=GM.clean(hash[1]);
if(!code)return box(ST.bad);if(code===GM.get().code)return box('เครื่องนี้ใช้รหัสนี้อยู่แล้ว');var had=GM.get(),j=$('mjoin');j.hidden=false;j.innerHTML='<b>เชื่อมเครื่องนี้กับรหัส '+fmt(code)+'</b><p>'+(had.s.length?'หุ้น '+had.s.length+' ตัวในเครื่องนี้จะถูกรวมเข้ากับรายการของรหัสนี้ คนที่มีรหัสจะเห็นด้วย ':'')+(had.code?'เครื่องนี้จะเลิกใช้รหัสเดิม ':'')+'กดเชื่อมเฉพาะเมื่อเป็นลิงก์ของคุณเอง</p><p class="mrow"><button type="button" class="mbtn main">เชื่อมเครื่องนี้</button><button type="button" class="mbtn">ไม่เชื่อม</button></p>';
j.onclick=function(e){if(e.target.tagName!=='BUTTON')return;var yes=e.target.classList.contains('main');j.hidden=true;if(yes)GM.join(code,done)};j.scrollIntoView({block:'center'})}
box();ask();keys();if(K)K.ready().then(function(y){if(y){pkOk=true;box($('mst').textContent)}});window.addEventListener('hashchange',ask);if(Q)Q.early(list);fetch('/data/my.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){D=d;d.s.forEach(function(x){by[x[0]]=x});if(P)P.coin(by);list();find();ncheck(2500)}).catch(function(){show();$('mlist').innerHTML='<p class="rnote">โหลดข้อมูลหุ้นไม่ได้ รายการของคุณยังอยู่ ลองเปิดหน้านี้ใหม่</p>'});
var seen=0;function pull(){if(document.visibilityState==='visible'&&Date.now()-seen>15000&&GM.get().code){seen=Date.now();push()}}document.addEventListener('visibilitychange',pull);pull();
})();`;

const CSS = `
  .up{color:#137333}.dn{color:#b3261e}.sro{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .mtiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:20px}
  .mtiles>*{display:flex;flex-direction:column;justify-content:space-between;gap:4px;padding:16px 20px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font-size:14px;line-height:1.5;text-decoration:none}
  .mtiles b,.mtiles dd{font-size:28px;line-height:1.2;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
  .mtiles a:hover{box-shadow:var(--shadow-lg)}
  .mtiles>a{position:relative;padding-right:78px}.mtiles img{position:absolute;right:16px;top:50%;transform:translateY(-50%);mix-blend-mode:multiply}.mmore{margin:12px 0 0}.mmore[hidden],.mtab tr.mcut{display:none}
  .mown{margin:4px 0 0;font-size:13.5px;line-height:1.6}.mpt{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px 24px;margin:10px 0 0}.mpt dt{font-size:14px}.mpt dd{margin:0;font-size:26px;line-height:1.3;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.mpt small{display:block;font-size:13.5px;line-height:1.5;font-weight:400;color:var(--ink-2)}
  .mps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 36px;margin-top:14px}.mnews .mbar{margin:6px 0 0;padding:0;list-style:none}.mnews .mbar li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;margin:0;padding:6px 0;border:0}.mbar span{overflow-wrap:anywhere}.mbar b{font-variant-numeric:tabular-nums}.mbar i{grid-column:1/-1;height:8px;border-radius:9px;background:#e6edf8;overflow:hidden}.mbar u{display:block;height:100%;border-radius:9px;background:#1557b0}
  .mpn{margin-top:12px}.mpn summary{min-height:44px;padding:10px 0;font-weight:600;color:#1557b0;cursor:pointer}@media(max-width:700px){.mps{grid-template-columns:minmax(0,1fr)}}a.mbtn{display:inline-flex;align-items:center;text-decoration:none}a.mbtn.main{color:#fff}
  .mgo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:12px;margin-top:12px}.mgo a{display:flex;align-items:center;gap:14px;padding:16px 18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink);text-decoration:none}.mgo a:hover{box-shadow:var(--shadow-lg)}.mgo a[hidden]{display:none}.mgo img{flex:none;mix-blend-mode:multiply}.mgo b{display:block;font-size:16px;line-height:1.5}.mgo small{display:block;font-size:14px;line-height:1.55;color:var(--ink-2)}
  .mfil{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:18px;font-size:14px}
  .mfil button,.mbtn{font:inherit;font-size:14px;font-weight:600;min-height:44px;padding:8px 18px;border:0;border-radius:99px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line-2);color:var(--ink-2);cursor:pointer}
  .mfil button[aria-pressed=true],.mbtn.main{background:#1557b0;color:#fff;box-shadow:none}
  #plans h2{margin-bottom:12px}.mplan{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:12px;margin:0;padding:0;list-style:none}.mplan li{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:1fr auto;gap:14px;padding:18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}.mplan img{flex:none}.mplan li>div>a{color:var(--ink);text-decoration:none}.mplan li>div>a:hover{text-decoration:underline}.mplan li>div{min-width:0;overflow-wrap:anywhere}.mplan p{margin:4px 0;font-size:14.5px;line-height:1.6}.mplan small{color:var(--muted)}.mplan .mx{grid-column:1/-1;margin:0;padding-top:14px;border-top:1px solid var(--line)}.mplan .mx .rm{margin-left:auto}
  .mbtn.red{color:#b3261e}.mdel{margin-top:14px;padding:14px 16px;border:1px solid #b3261e;border-radius:14px}.mdel b{color:#b3261e}.mdel .mbtn.del{background:#b3261e;border-color:#b3261e;color:#fff}.mbtn:disabled{opacity:.5}
  .mfil a{color:#1557b0;padding:10px 6px}
  .mtw{position:relative;margin-top:12px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);overflow-x:auto}
  .mtab{width:100%;border-collapse:collapse;font-size:14.5px}
  .mtab th,.mtab td{padding:10px 14px;text-align:left;border-bottom:1px solid var(--line)}
  .mtab tbody tr:last-child td{border-bottom:0}
  .mtab th{font-size:13px;color:var(--muted);white-space:nowrap}
  .mtab .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .mtab td:first-child{min-width:200px;color:var(--ink-2)}.mtab a{color:var(--ink-2);text-decoration:none}.mtab b{color:var(--ink)}.mtab a:hover{color:#1557b0}
  .mtab .mst{width:52px;padding:2px 6px 2px 0;text-align:right}
  .mstar{width:44px;height:44px;border:0;border-radius:50%;background:none;color:#7a5a00;font-size:22px;line-height:1;cursor:pointer}
  .mstar:hover{background:var(--bg)}.mstar[aria-pressed=true]{color:#a86f00}
  .mtab [hidden],.mtw[hidden],.mday[hidden],.mchips [hidden],.mcard[hidden]{display:none}
  .msort th button{all:unset;cursor:pointer}.msort th button:hover{color:#1557b0}.msort th button:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .msort th button::after{content:" ↕";color:#566580;font-weight:400}.msort th[aria-sort] button::after{color:inherit}
  .msort th[aria-sort] button{color:var(--ink)}.msort th[aria-sort=descending] button::after{content:" ▼";font-size:10px}.msort th[aria-sort=ascending] button::after{content:" ▲";font-size:10px}
  .mnone{margin:12px 4px 0;padding:14px 20px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}.mnone[hidden]{display:none}
  .mday{margin-top:10px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}
  .mday summary{min-height:44px;padding:12px 20px;cursor:pointer;color:var(--ink-2)}.mday summary b{color:var(--ink)}
  .mchips{display:flex;flex-wrap:wrap;gap:6px;padding:0 18px 18px}
  .mchips a{min-width:52px;padding:8px 12px;border-radius:12px;background:var(--bg);color:var(--ink);font-size:14px;font-weight:600;text-align:center;text-decoration:none}
  .mchips a:hover{background:#dfe5ee}.mchips a.mine{background:#fff0c9}
  .mcard{margin-top:12px;padding:18px 22px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);font-size:14.5px;line-height:1.7;color:var(--ink-2)}
  .mcard p{margin-top:8px;max-width:72ch}.mcard p:first-child{margin-top:0}.mcard p:empty{display:none}.mcard b{color:var(--ink)}
  .mcard .mrow{display:flex;flex-wrap:wrap;gap:8px}
  .mcard .mcode{margin:2px 0 0;font-family:var(--monoff);font-size:clamp(19px,5vw,26px);font-weight:600;letter-spacing:.03em;color:var(--ink);user-select:all;overflow-wrap:anywhere}
  .mcard h3{margin:0;font-family:var(--display);font-size:16.5px;line-height:1.45;color:var(--ink)}
  .stwo{display:grid;grid-template-columns:1fr 1fr;gap:28px}.stwo .sdiv{padding-left:28px;border-left:1px solid var(--line)}.stwo p{margin-top:4px}.stwo .mrow{margin-top:12px}
  .sstep,.scmp,.sknow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:12px 0 0;padding:0;list-style:none}.scmp,.sknow{grid-template-columns:repeat(2,minmax(0,1fr))}
  .pkl{margin:12px 0 0;padding:0;list-style:none}.pkl li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--line)}.pkl li span{flex:1;min-width:0}.pkl small{display:block;font-size:13px;color:var(--muted)}.pkl .mx{margin:0}.mcard p.sfoot{max-width:none;margin-top:20px;padding-top:16px;border-top:1px solid var(--line)}.stwo form .mbtn{margin-top:0}
  .sstep li{position:relative;display:flex;align-items:center;gap:16px;padding:18px 20px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}
  .sstep img,.shd img,.sknow img{flex:none}.sstep b{display:flex;align-items:center;gap:8px;font-family:var(--display);font-size:16.5px;color:var(--ink)}
  .sstep i{flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#1557b0;font-size:14px;font-style:normal;color:#fff}
  .sstep span{display:block;margin-top:4px;font-size:14.5px;line-height:1.6;color:var(--ink-2)}
  .scmp .mcard,.sknow .mcard{margin:0}.shd{display:flex;align-items:center;gap:16px;padding-bottom:14px;border-bottom:1px solid var(--line)}.shd h3{font-size:18px}
  .scmp ul{margin:14px 0 0;padding:0;list-style:none}.scmp li{position:relative;padding-left:32px}.scmp li+li{margin-top:9px}
  .scmp li::before{position:absolute;left:0;top:2px;display:grid;place-items:center;width:21px;height:21px;border-radius:50%;font-size:12.5px;font-weight:700;line-height:1}
  .scmp .y::before{content:"✓";background:#e0f2e6;color:#137333}.scmp .w::before{content:"!";background:#fff0c9;color:#7a5a00}
  .sknow .mcard{display:flex;gap:14px}.sknow p{margin-top:4px}.mcard a{color:#1557b0}#store .rnote{margin-top:14px}#read p{max-width:none}
  .mcard input{flex:1 1 230px;min-width:0;max-width:340px;min-height:44px;padding:8px 14px;border:1px solid #8a94a3;border-radius:12px;background:none;font:inherit;font-size:16px;color:var(--ink)}
  .mmsg{position:fixed;left:50%;bottom:20px;z-index:20;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 32px);padding:10px 20px;border-radius:18px;background:#102545;box-shadow:var(--shadow-lg);font-size:14.5px;line-height:1.6;color:#fff}.mmsg .mbtn{margin-left:8px;min-height:40px;color:var(--ink)}.mmsg:empty{display:none}
  .mhit button{display:flex;align-items:baseline;gap:8px;width:100%;min-height:44px;padding:9px 12px;border:0;border-top:1px solid var(--line);background:none;font:inherit;font-size:15px;text-align:left;color:var(--ink-2);cursor:pointer}
  .mhit button:first-child{margin-top:8px}.mhit b{color:var(--ink)}.mhit i{margin-left:auto;flex:none;font-style:normal;font-size:14px;color:#1557b0}.mhit button:hover{background:var(--bg)}.mhit button:disabled{opacity:.6;cursor:default}
  .mhit button+p{margin:0;padding:10px 12px 0;border-top:1px solid var(--line);font-size:14px;color:var(--muted)}
  .mload{box-sizing:border-box;margin-top:18px;padding:18px 22px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2)}
  #msince[hidden]{display:none}.mnews{display:flex;gap:16px;margin-top:18px}.mnews img{flex:none}.mnews>div{flex:1;min-width:0}.mnews h2{margin:0;font-family:var(--display);font-size:18px;line-height:1.45;color:var(--ink)}.mnews p{margin-top:2px;max-width:none}.mnews ul{margin:8px 0 0;padding:0;list-style:none}.mnews li{padding:6px 0;border-top:1px solid var(--line)}.mnews.hot{background:#e9f6ee}.mnews.hot img{mix-blend-mode:multiply}.mnews.hot li{border-color:#cbe6d5}.mnews li a{text-decoration:none;display:inline-block;padding:3px 0}.mnews li a b{color:#1557b0}
  .mx{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}.ma{display:flex;flex-wrap:wrap;align-items:center;gap:8px}@media(max-width:700px){.mtab .mx{margin-bottom:8px}.mtab .ma{flex:1 0 100%}.ma .rm{margin-left:auto}}.mx i{padding:2px 10px;border-radius:99px;background:#eef3fb;font-size:13px;font-style:normal;line-height:1.6;color:#2b4468;overflow-wrap:anywhere}.mx .hit{background:#137333;color:#fff;font-weight:600}.mx .ls{background:#fff0c9;color:#5f4700}
  .mx button,.mx a{position:relative;display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:4px 14px;border:0;border-radius:99px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line-2);font:inherit;font-size:13.5px;font-weight:600;line-height:1.4;color:#1557b0;text-decoration:none;cursor:pointer}
  .mx button::after,.mx a::after{content:"";position:absolute;inset:-4px 0}.mx button:hover,.mx a:hover{background:#eef3fb;color:#1557b0}.mx button:focus-visible,.mx a:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .mx .go{background:#1557b0;box-shadow:none;color:#fff}.mx .go:hover{background:#0f4590;color:#fff}.mx .rm{background:none;box-shadow:none;color:#b3261e}.mx .rm:hover{background:#fdecea;color:#b3261e}
  .mn{max-width:52ch;margin:2px 0 4px;padding:8px 12px;border-radius:12px;background:var(--bg);font-size:14px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere}.mn small{display:block;font-size:12.5px;color:var(--muted)}
  .nsw{display:flex;align-items:center;gap:12px;min-height:44px;margin-top:10px;padding:10px 14px;border-radius:14px;background:var(--bg);cursor:pointer}.nsw b,.nsw small{display:block}.nsw b{font-size:15px}.nsw small{font-size:13.5px;line-height:1.55}.mcard .nsw input{appearance:none;-webkit-appearance:none;flex:none;position:relative;width:48px;height:28px;min-height:0;margin:0;padding:0;border:0;border-radius:99px;background:#8a94a3;cursor:pointer}.nsw input::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s}.mcard .nsw input:checked{background:#1557b0}.nsw input:checked::after{left:23px}.nsw input:focus-visible{outline:2px solid #1557b0;outline-offset:2px}.mcard .mrow[hidden]{display:none}#noti .mbk>div{flex:1;min-width:0}
  .mbk{display:flex;gap:18px;align-items:flex-start}.mbk img{flex:none}#mrf[hidden]{display:none}
  .mtry{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  @media(max-width:900px){.sstep,.sknow,.scmp,.stwo{grid-template-columns:minmax(0,1fr)}.stwo{gap:18px}.stwo .sdiv{padding:18px 0 0;border:0;border-top:1px solid var(--line)}.sstep li{padding:14px 18px}}
  @media(max-width:760px){.mnews,.mbk{gap:12px;padding:16px 18px}.mnews img,.mbk img{width:40px;height:40px}.mtiles{grid-template-columns:1fr 1fr;gap:10px}.mtiles>*{padding:14px 16px}.mtiles b,.mtiles dd{font-size:24px}
    .mtab,.mtab tbody{display:block}.mtab thead{display:none}
    .mtab tbody tr{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:4px 8px;padding:12px 16px;border-bottom:1px solid var(--line)}.mtab tbody tr:last-child{border:0}
    .mtab td{display:block;padding:0;border:0}.mtab td:first-child{grid-column:1/-1;min-width:0;padding-right:44px;font-size:15px;line-height:1.5}
    .mtab .num{text-align:left;font-size:14px;line-height:1.45}.mtab td.num::before{content:attr(data-l);display:block;font-size:12px;color:var(--muted);white-space:normal}
    .mtab .mst{position:absolute;top:2px;right:6px;width:auto;padding:0}
    .msort thead{display:block}.msort thead tr{display:flex;gap:8px;padding:12px 16px;overflow-x:auto;border-bottom:1px solid var(--line)}.msort th{display:block;flex:none;padding:0;border:0}.msort th:last-child{display:none}
    .msort th button{display:block;padding:9px 14px;border-radius:99px;box-shadow:inset 0 0 0 1px var(--line-2);font-size:14px;color:var(--ink-2)}.msort th[aria-sort] button{background:#1557b0;color:#fff}}
`;

// ── ปุ่มเก็บในหน้ารายงาน: ใส่ในการ์ดสถิติบนหัว + สคริปต์ของตัวเอง ──
const saveBtn = `<button class="vbtn svb" id="myBtn" type="button" aria-pressed="false"><span class="n">☆ เก็บหุ้นนี้</span></button><a class="svl" id="myLink" href="${MY.href}" hidden>ดูหุ้นของฉัน</a><button class="svl svn" id="myNote" type="button" aria-label="ตั้งราคารอและจดโน้ต" hidden>ตั้งราคารอ</button>`;
// info = { name, mk, px, date } ของราคาปิดในรายงาน
const saveScript = (sym, info = {}) => `\n<script>(function(){${LIB}
var S=${JSON.stringify(sym)},b=document.getElementById("myBtn"),l=document.getElementById("myLink"),n=document.getElementById("myNote"),I=${JSON.stringify(info).replace(/</g, '\\u003c')},P;if(!b)return;
function d(){var o=GM.has(S);b.className="vbtn svb"+(o?" on":"");b.setAttribute("aria-pressed",o);b.firstChild.textContent=o?"★ เก็บแล้ว":"☆ เก็บหุ้นนี้";l.hidden=!o;if(n)n.hidden=!o}
// มีราคาที่รอหรือโน้ตอยู่แล้ว = ปุ่มบอกว่าแก้ (อ่านจากเครื่องนี้ ไม่ต้องโหลด my-plus.js)
function lb(){var e;try{e=JSON.parse(localStorage.getItem("my:x1")).i[S]}catch(x){}var h=!!e&&!e.del;n.textContent=h?"แก้ราคารอ / โน้ต":"ตั้งราคารอ";n.setAttribute("aria-label",h?"แก้ราคารอ / โน้ต":"ตั้งราคารอและจดโน้ต")}
function ed(){P=P||GMPlus(GM);P.edit(S,I,function(){n.textContent="บันทึกแล้ว";setTimeout(lb,2000);d();GM.sync(d)})}
// โหลดพลาดสองครั้ง = เว็บอัปเดตแล้วแต่หน้านี้เปิดค้างไว้ ชื่อไฟล์เก่าไม่มีแล้ว ปุ่มจึงโหลดหน้าใหม่ให้
// ปุ่มที่ปิดไว้ระหว่างโหลดเสียโฟกัส คืนให้ก่อนเปิดกล่อง บันทึกแล้วจะได้กลับมาที่ปุ่มนี้
function bk(){n.disabled=false;if(document.activeElement===document.body)n.focus({preventScroll:true})}
var bad=0;if(n)n.addEventListener("click",function(){if(bad>1)return location.reload();if(window.GMPlus)return ed();n.disabled=true;var s=document.createElement("script");s.src="/${PLUS_FILE}";s.onload=function(){bk();ed()};s.onerror=function(){bk();s.remove();n.textContent=++bad>1?"หน้านี้เก่าแล้ว โหลดหน้าใหม่":"โหลดไม่ได้ ลองกดอีกครั้ง";n.setAttribute("aria-label",n.textContent)};document.head.appendChild(s)});
// เลิกเก็บหุ้นที่เปิดแจ้งเตือนไว้ หรือรายการเปลี่ยนขณะเปิดแจ้งข่าวของทั้งรายการ = บอกเซิร์ฟเวอร์ด้วย
function off(){var x="";try{x=localStorage.getItem("my:n1")||""}catch(e){}if(!/"f":[1-3]/.test(x)&&(GM.has(S)||x.indexOf('"'+S+'"')<0))return;var g=function(){P=P||GMPlus(GM);GMPush(GM,P).check(function(){})};if(window.GMPush)return g();var s=document.createElement("script");s.src="/${PLUS_FILE}";s.onload=g;document.head.appendChild(s)}
b.addEventListener("click",function(){var r=GM.set(S,!GM.has(S));d();off();if(r!=="ok"){b.firstChild.textContent=r==="full"?"เต็ม 200 ตัวแล้ว":"เบราว์เซอร์ไม่ให้เก็บ";return}GM.sync(d)});
window.addEventListener("storage",function(e){if(e.key===GM.KEY)d();if(n&&e.key==="my:x1")lb()});window.addEventListener("pageshow",function(){d();if(n)lb()});d();if(n)lb()})();</script>\n`;

module.exports = { MY, TODAY, PORT, CSS, STAR_JS, FIND_JS, loading, MON, PORT_LIB, PORT_FILE, rows, digest, myData, flags, todayPage, myPage, thDate, saveBtn, saveScript, LIB, PLUS, PLUS_FILE, SW, MANIFEST, PASS_LIB, PASS_FILE, KIT, KIT_FILE, SOON };
