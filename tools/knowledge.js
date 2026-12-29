'use strict';

/**
 * knowledge.js — คลังความรู้การเงิน: อ่าน knowledge/*.txt → หน้ารวม /info/knowledge + หน้าหมวด /knowledge/<slug>
 *
 * รูปแบบไฟล์ (หนึ่งไฟล์ = หนึ่งหมวด เรียงตามเลขหน้าชื่อไฟล์):
 *   slug: / label: / title: / desc: / lead:     หัวไฟล์
 *   ## ชื่อกลุ่ม
 *   @ id | ชื่อไทย | ชื่ออังกฤษ *                * = ใช้ในรายงานของเรา
 *   = สูตร   : ความหมาย   + อ่านอย่างไร   ! ระวัง
 *   ~ ตัวอย่าง || นิพจน์=ผล ; นิพจน์=ผล          นิพจน์ไม่ขึ้นเว็บ มีไว้ให้ test คิดเลขซ้ำ
 *   > id, id                                       ค่าที่เกี่ยวข้อง
 */

const fs = require('fs');
const path = require('path');

const HUB = { href: '/info/knowledge', label: 'คลังความรู้การเงิน' };
const FIELD = { '=': 'formula', ':': 'mean', '+': 'read', '!': 'warn', '~': 'example', '>': 'rel' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parse(text, file = '') {
  const cat = { groups: [], terms: [] };
  let term = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim(), bad = (m) => { throw new Error(`${file}:${i + 1} ${m}: ${line}`); };
    if (!line) return;
    const head = !cat.groups.length && /^(slug|label|title|desc|lead):\s*(.+)$/.exec(line);
    if (head) { cat[head[1]] = head[2]; return; }
    if (line.startsWith('## ')) { cat.groups.push({ label: line.slice(3), terms: [] }); term = null; return; }
    if (!cat.groups.length) bad('ต้องอยู่ใต้หัวข้อกลุ่ม ##');
    if (line.startsWith('@ ')) {
      const used = line.endsWith(' *'), p = line.slice(2, used ? -2 : undefined).split(' | ').map((x) => x.trim());
      if (p.length !== 3 || !/^[a-z0-9-]+$/.test(p[0])) bad('รูปแบบ @ ผิด');
      term = { id: p[0], th: p[1], en: p[2], used, rel: [] };
      cat.groups[cat.groups.length - 1].terms.push(term); cat.terms.push(term);
      return;
    }
    const key = FIELD[line[0]];
    if (!term || !key || line[1] !== ' ') bad('อ่านบรรทัดไม่ออก');
    if (key !== 'rel' && term[key]) bad('ช่องซ้ำ');
    const v = line.slice(2).trim();
    if (key === 'rel') term.rel = v.split(',').map((x) => x.trim()).filter(Boolean);
    else if (key === 'example') { const [t, c] = v.split(' || '); term.example = t.trim(); term.check = (c || '').trim(); }
    else term[key] = v;
  });
  return cat;
}

function load(dir) {
  const cats = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().map((f) => parse(fs.readFileSync(path.join(dir, f), 'utf8'), f));
  const byId = new Map();
  for (const c of cats) {
    c.href = '/knowledge/' + c.slug;
    for (const t of c.terms) { t.cat = c; t.href = `${c.href}#${t.id}`; if (!byId.has(t.id)) byId.set(t.id, t); }
  }
  return { cats, byId, terms: cats.flatMap((c) => c.terms) };
}

// ตรวจเนื้อหา — คืนรายการปัญหา (ว่าง = ผ่าน) ใช้ใน test/build-test.js
function validate(kn) {
  const bad = [], seen = new Set(), slugs = new Set();
  for (const c of kn.cats) {
    for (const k of ['slug', 'label', 'title', 'desc', 'lead']) if (!c[k]) bad.push(`${c.slug}: ขาด ${k}`);
    if (slugs.has(c.slug)) bad.push(`${c.slug}: slug ซ้ำ`);
    slugs.add(c.slug);
    for (const g of c.groups) if (!g.terms.length) bad.push(`${c.slug}: กลุ่มว่าง ${g.label}`);
  }
  for (const t of kn.terms) {
    if (seen.has(t.id)) bad.push(`${t.id}: id ซ้ำ`);
    seen.add(t.id);
    if (!t.mean) bad.push(`${t.id}: ขาดความหมาย`);
    if (!t.rel.length) bad.push(`${t.id}: ขาดค่าที่เกี่ยวข้อง`);
    for (const r of t.rel) if (r === t.id || !kn.byId.has(r)) bad.push(`${t.id}: ลิงก์ไป ${r} ไม่ได้`);
    if (t.example && !t.check) bad.push(`${t.id}: ตัวอย่างไม่มีนิพจน์ตรวจ`);
    for (const c of (t.check || '').split(' ; ').filter(Boolean)) {
      const i = c.lastIndexOf('='), expr = c.slice(0, i), want = c.slice(i + 1);
      if (!/^(?:[\d\s+\-*/().,]|Math\.(?:sqrt|max))+$/.test(expr)) { bad.push(`${t.id}: นิพจน์มีอักขระต้องห้าม`); continue; }
      const got = Function(`"use strict";return (${expr})`)(), dec = (want.split('.')[1] || '').length;
      if (!(Math.abs(got - Number(want)) <= 0.5 * 10 ** -dec + 1e-9)) bad.push(`${t.id}: ${expr} ได้ ${got} ไม่ใช่ ${want}`);
      const shown = t.example.replace(/,/g, '').replace(/−/g, '-');
      if (!shown.includes(String(Number(want)))) bad.push(`${t.id}: ตัวอย่างไม่แสดงผลลัพธ์ ${want}`);
    }
  }
  return bad;
}

// ── ชิ้นส่วน HTML ────────────────────────────────────────────────
const formulaHtml = (s) => esc(s).replace(/\^\(([^()]+)\)/g, '<sup>$1</sup>').replace(/\^([^\s()]+)/g, '<sup>$1</sup>');
// คำค้นเทียบแบบไม่สนช่องว่างและเครื่องหมาย: "pe" ต้องเจอ "P/E"
const norm = (s) => String(s).toLowerCase().replace(/[\s/\-–−.,()&'+]/g, '');

// ชื่อไทยตามด้วยตัวย่อที่คนไทยคุ้น: "ราคาต่อกำไร (P/E)" — ไม่มีตัวย่อก็ไม่ใส่ และไม่ซ้ำกับที่อยู่ในชื่อแล้ว
function named(t) {
  const m = /\(([^()\u0E00-\u0E7F]{1,12})(?:\s[^()]*)?\)/.exec(t.en), a = m ? m[1].trim() : (/^[A-Z&/]{2,10}$/.test(t.en) || /^EV\/|^PEG/.test(t.en) ? t.en.replace(' Ratio', '') : '');
  return esc(t.th) + (a && !t.th.includes(a) ? ` (${esc(a)})` : '');
}

// คำค้นของแต่ละค่า "คำอังกฤษทีละคำ|ทั้งชื่อติดกัน|หมวด" — คำอังกฤษเทียบจากต้นคำ ไม่งั้น "pe" จะเจอ Operating ด้วย
const STOP = new Set(['per', 'and', 'of', 'the', 'to', 'vs', 'or', 'under']);
function keyOf(t) {
  const words = [...`${t.en} ${t.th}`.split(/[\s()]+/).map(norm), norm(t.id)].filter((w) => /[a-z0-9]/.test(w) && !STOP.has(w));
  return `${[...new Set(words)].join(' ')}|${norm(t.th)} ${norm(t.en)}|${norm(t.cat.label)}`;
}

function termHtml(t, kn, more) {
  const row = (lab, v, cls = '') => (v ? `<p${cls && ` class="${cls}"`}><b>${lab}</b> ${esc(v)}</p>` : '');
  const rel = t.rel.map((id) => kn.byId.get(id)).map((r) => `<a href="${r.cat === t.cat ? '#' + r.id : r.href}">${named(r)}</a>`).join('');
  const links = (more[t.id] || []).map((l) => `<a class="kfull" href="${l.href}">${esc(l.label)} →</a>`).join('');
  return `<article class="kt" id="${t.id}"><h3>${esc(t.th)} <small>${esc(t.en)}</small>${t.used ? ' <span class="kb">ใช้ในรายงาน</span>' : ''}</h3>` +
    `<p>${esc(t.mean)}</p>${t.formula ? `<p class="kf">${formulaHtml(t.formula)}</p>` : ''}` +
    row('อ่านอย่างไร', t.read) + row('ระวัง', t.warn, 'kw') + row('ตัวอย่างสมมติ', t.example, 'kx') +
    `<p class="kr"><span>เกี่ยวข้อง</span>${rel}${links}</p></article>`;
}

// หน้าหมวด · more = { id: [{ href, label }] } ลิงก์ไปบทความเต็มและหน้าอันดับ
function catPages(kn, more = {}) {
  return kn.cats.map((c, i) => {
    const prev = kn.cats[i - 1], next = kn.cats[i + 1];
    return {
      href: c.href, label: c.label, title: c.title, h1: c.title, desc: c.desc, type: 'WebPage', style: CSS,
      parents: [HUB], lead: `${esc(c.lead)} · <b>${c.terms.length}</b>&nbsp;ค่า`,
      ld: (origin) => ({ mainEntity: { '@type': 'DefinedTermSet', '@id': origin + c.href + '#terms', name: c.label, inLanguage: 'th', hasDefinedTerm: c.terms.map((t) => ({ '@type': 'DefinedTerm', '@id': origin + t.href, name: t.th, alternateName: t.en, description: t.mean })) } }),
      body: `    <p class="kback"><a href="${HUB.href}">ค้นหาทุกค่าในคลังความรู้</a></p>
    <nav class="ktoc" aria-label="ค่าในหน้านี้">${c.groups.map((g) => `<div><b>${esc(g.label)}</b>${g.terms.map((t) => `<a href="#${t.id}">${named(t)}</a>`).join('')}</div>`).join('')}</nav>
${c.groups.map((g) => `    <section class="ksec"><h2>${esc(g.label)}</h2>\n${g.terms.map((t) => termHtml(t, kn, more)).join('\n')}</section>`).join('\n')}
    <nav class="kpn" aria-label="หมวดก่อนหน้าและถัดไป">${prev ? `<a href="${prev.href}">← ${esc(prev.label)}</a>` : '<span></span>'}${next ? `<a href="${next.href}">${esc(next.label)} →</a>` : ''}</nav>
    <p class="rnote">ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ตัวเลขในตัวอย่างเป็นตัวเลขสมมติ</p>`,
    };
  });
}

// ตัวอักษรหัวดัชนี: ข้ามสระหน้า (เ แ โ ใ ไ) ให้ "เงินสด" อยู่ใต้ ง
const letterOf = (s) => { const m = /[A-Za-z\u0E01-\u0E2E]/.exec(s); return m ? m[0].toUpperCase() : '#'; };
const START = [
  ['เพิ่งเริ่มอ่านหุ้น', ['market-cap', 'eps', 'pe', 'dividend-yield', 'range-52w']],
  ['อ่านงบการเงิน', ['revenue', 'net-profit', 'equity', 'ocf', 'fcf']],
  ['ดูว่าธุรกิจดีไหม', ['gross-margin', 'roe', 'roic', 'cagr', 'net-debt-ebitda']],
  ['ดูว่าราคาถูกหรือแพง', ['fair-value', 'mos', 'pbv', 'ev-ebitda', 'dcf']],
  ['ตรวจสัญญาณเตือน', ['core-profit', 'cash-conversion', 'interest-coverage', 'dilution', 'value-trap']],
];

function hubPage(kn) {
  const n = kn.terms.length, byLetter = new Map();
  const latin = (l) => /[A-Z#]/.test(l) ? 1 : 0;
  for (const t of kn.terms) { const l = letterOf(t.th); if (!byLetter.has(l)) byLetter.set(l, []); byLetter.get(l).push(t); }
  const letters = [...byLetter.keys()].sort((a, b) => latin(a) - latin(b) || (a < b ? -1 : 1));
  const item = (t) => `<li data-k="${esc(keyOf(t))}"${t.used ? ' data-u' : ''}><a href="${t.href}"><b>${esc(t.th)}</b><span>${esc(t.en)}</span></a></li>`;
  return {
    ...HUB, style: CSS, type: 'CollectionPage', h1: 'คลังความรู้การเงิน',
    title: `คลังความรู้การเงิน: ความหมายและสูตร ${n} ค่า`,
    desc: `รวมค่าทางการเงิน ${n} ค่าใน ${kn.cats.length} หมวด ความหมาย สูตร วิธีอ่าน ข้อควรระวัง และตัวอย่างคำนวณ ตั้งแต่ P/E ROE DCF ถึงธนาคาร REIT และเศรษฐกิจ`,
    lead: `ความหมาย สูตร วิธีอ่าน และข้อควรระวังของค่าทางการเงิน <b>${n}</b>&nbsp;ค่า ใน <b>${kn.cats.length}</b>&nbsp;หมวด`,
    ld: (origin) => ({ hasPart: kn.cats.map((c) => ({ '@type': 'WebPage', name: c.label, url: origin + c.href })) }),
    body: `    <div class="kfind"><label for="kq">ค้นหาค่า</label><input id="kq" type="search" autocomplete="off" placeholder="เช่น P/E, กระแสเงินสด, NIM"><label class="kchk"><input id="ku" type="checkbox"> เฉพาะค่าที่ใช้ในรายงานของเรา</label><p id="kn" role="status"></p><ul id="ktop"></ul></div>
    <div id="kintro">
    <section class="gsec"><h2>เริ่มจากตรงไหนดี</h2><div class="kstart">${START.map(([lab, ids]) => `<div><b>${lab}</b>${ids.map((id) => kn.byId.get(id)).map((t) => `<a href="${t.href}">${named(t)}</a>`).join('')}</div>`).join('')}</div></section>
    <section class="gsec"><h2>เลือกตามหมวด</h2><ul class="tlist">
${kn.cats.map((c) => `<li><a href="${c.href}"><b>${esc(c.label)} (${c.terms.length})</b>${esc(c.lead)}</a></li>`).join('\n')}
    </ul></section></div>
    <section class="gsec" id="kindex"><h2 id="kh">ดัชนีทุกค่า</h2>
${letters.map((l) => `<div class="kl"><h3>${l}</h3><ul>${byLetter.get(l).sort((a, b) => a.th.localeCompare(b.th, 'th')).map(item).join('')}</ul></div>`).join('\n')}
    </section>
    <script>${SEARCH_JS}</script>`,
  };
}

const SEARCH_JS = `(function(){
var q=document.getElementById('kq'),u=document.getElementById('ku'),out=document.getElementById('kn'),intro=document.getElementById('kintro'),top=document.getElementById('ktop'),kh=document.getElementById('kh');
var box=[].slice.call(document.querySelectorAll('#kindex .kl')),all=document.querySelectorAll('#kindex li').length;
function norm(s){return s.toLowerCase().replace(/[\\s\\/\\-–−.,()&'+]/g,'')}
function has(k,w){return /^[a-z0-9]+$/.test(w)?(' '+k[0]).indexOf(' '+w)>=0||(w.length>4&&k[1].indexOf(w)>=0):k[1].indexOf(w)>=0||k[2].indexOf(w)>=0}
function run(){
var ws=q.value.split(/\\s+/).map(norm).filter(Boolean),one=norm(q.value),on=ws.length>0||u.checked,n=0;
top.textContent='';
box.forEach(function(b){var c=0;[].forEach.call(b.querySelectorAll('li'),function(li){
var k=li.getAttribute('data-k').split('|'),ok=(!u.checked||li.hasAttribute('data-u'))&&(!one||has(k,one)||ws.every(function(w){return has(k,w)}));
var best=ok&&one&&((' '+k[0]+' ').indexOf(' '+one+' ')>=0||k[1].split(' ')[0]===one);
if(ok)n++;if(best)top.appendChild(li.cloneNode(true)).hidden=false;
li.hidden=!ok||best;if(ok&&!best)c++});b.hidden=!c});
var rest=n-top.children.length;kh.hidden=on&&!rest;kh.textContent=!on?'ดัชนีทุกค่า':top.children.length?'ค่าอื่นที่ใกล้เคียง':'ผลการค้นหา';
intro.hidden=on;out.textContent=!on?'':n?'พบ '+n+' จาก '+all+' ค่า'+(top.children.length?' ตรงกับคำค้นที่สุด:':''):'ไม่พบค่านี้ ลองใช้ตัวย่ออังกฤษหรือคำที่สั้นลง';
}
q.addEventListener('input',run);u.addEventListener('change',run);run();
})();`;

const CSS = `
  .kback{margin:16px 4px 0;font-size:14px}
  .kback a,.kr a,.kstart a,.kpn a{color:#1557b0}
  .ktoc,.kstart{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:18px 26px;margin-top:14px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:18px 24px}
  .ktoc b,.kstart b{display:block;font-size:15px;color:var(--ink);margin-bottom:4px}
  .ktoc a,.kstart a{display:block;padding:4px 0;font-size:14px;line-height:1.5;color:#1557b0;text-decoration:none}
  .ktoc a:hover,.kstart a:hover,.kr a:hover{text-decoration:underline}
  .ksec{margin-top:32px}
  .ksec h2{font-size:20px;line-height:1.4;color:var(--ink);margin:0 4px 12px}
  .kt{background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:18px 24px;margin-top:12px;font-size:15.5px;line-height:1.75;color:var(--ink-2);scroll-margin-top:14px}
  .kt:target{outline:2px solid #1557b0}
  .kt h3{font-size:17.5px;line-height:1.45;color:var(--ink);margin:0 0 4px}
  .kt h3 small{font-size:14px;font-weight:500;color:var(--muted);margin-left:4px}
  .kt p{margin:0 0 6px;max-width:76ch}
  .kt p b{color:var(--ink)}
  .kb{display:inline-block;font-size:12px;font-weight:600;line-height:1.6;color:#1557b0;background:rgba(21,87,176,.09);border-radius:99px;padding:0 9px;vertical-align:2px;white-space:nowrap}
  .kt .kf{display:table;max-width:100%;background:rgba(21,87,176,.06);border-radius:10px;padding:8px 14px;margin:8px 0;color:var(--ink);font-weight:600;overflow-wrap:anywhere}
  .kf sup{font-size:.75em;line-height:0}
  .kt .kr{display:flex;flex-wrap:wrap;gap:2px 14px;margin:10px 0 0;font-size:14px;max-width:none}
  .kr span{color:var(--muted)}
  .kr a{text-decoration:none}
  .kr .kfull{font-weight:600}
  .kpn{display:flex;justify-content:space-between;gap:16px;margin:26px 4px 0;font-size:15px}
  .kpn a{text-decoration:none}
  .kfind{margin-top:20px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:18px 24px}
  .kfind label{display:block;font-size:14px;font-weight:600;color:var(--ink)}
  .kfind input[type=search]{width:100%;box-sizing:border-box;margin-top:6px;padding:12px 16px;font:inherit;font-size:16px;color:var(--ink);background:transparent;border:1px solid var(--line-2);border-radius:12px}
  .kfind input:focus-visible{outline:2px solid #1557b0;outline-offset:1px}
  .kfind .kchk{display:inline-flex;align-items:center;gap:8px;margin-top:10px;padding:4px 0;font-weight:500;color:var(--ink-2);cursor:pointer}
  .kfind .kchk input{width:18px;height:18px;margin:0}
  .kfind p{margin:4px 0 0;font-size:14px;color:var(--ink-2)}
  .kfind p:empty{display:none}
  .kl{margin-top:18px}
  .kl h3{font-size:16px;color:var(--muted);margin:0 4px 6px}
  #ktop:empty{display:none}
  .kl ul,#ktop{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:2px 18px}
  #ktop a{padding:6px 0;text-decoration:none;font-size:15px;line-height:1.5}
  #ktop b{color:#1557b0}
  #ktop span{display:block;font-size:13px;color:var(--muted)}
  .kl a{display:block;padding:6px 4px;font-size:14.5px;line-height:1.5;text-decoration:none;color:var(--ink-2)}
  .kl a b{display:block;font-weight:600;color:var(--ink)}
  .kl a span{font-size:13px;color:var(--muted)}
  .kl a:hover b{color:#1557b0}
  #kintro[hidden],.kl[hidden],.kl li[hidden]{display:none}
  @media(max-width:480px){.kt,.ktoc,.kstart,.kfind{padding:16px 18px}}
`;

module.exports = { HUB, START, parse, load, validate, catPages, hubPage, norm };
