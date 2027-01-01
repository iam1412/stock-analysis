'use strict';

/**
 * knowledge.js — คลังความรู้การเงิน: บทอ่าน knowledge/guide/*.txt + คำศัพท์ knowledge/*.txt
 *   → หน้ารวม /info/knowledge + หน้าบท /knowledge/<slug> (คำศัพท์ของหมวดใน cats: พับอยู่ท้ายบท)
 *
 * บทอ่าน: หัวไฟล์ slug/label/title/desc/question/cats/lead แล้วตามด้วย
 *   ## หัวข้อใหญ่   ### หัวข้อย่อย {id, id}        id = คำศัพท์ที่อธิบายละเอียดตรงนี้ (ผลค้นหาจะพามาที่นี่)
 *   | ตาราง |   - รายการ   1. ลำดับ   = สูตร   ! ระวัง   * สรุป   นอกนั้นคือย่อหน้า
 *   : ป้ายสั้น | คำอธิบาย | กลุ่ม/ไอคอน          ใต้ ## = ขึ้นแถบขั้นตอนบนสุดของบท (หัวข้อได้เลขลำดับเอง)
 *   + ข้อสั้น                                   ใต้บรรทัด : = กล่อง "จำแค่นี้" ของหัวข้อ 2 ถึง 4 ข้อ (ทุกหัวข้อที่มีเลขต้องมี)
 *   & ป้าย: ข้อความ                              กล่องอ่านเร็ว เช่น ดูคู่กับ / หลอกตาเมื่อ
 *   %% ชื่อกราฟ  แล้วตามด้วย  % ป้าย | เริ่ม | จบ | ข้อความ | สี(e เขียว r แดง p ส้ม)
 *   ^ ชื่อ | สุดสเกล | ถึงค่า:คำอ่าน:สี(e m r), ... | ค่า | ข้อความ      แถบบอกว่าค่าอยู่ช่วงไหน
 *   >> calc:ชื่อ   >> real:ชื่อ                    เครื่องคิดเลข / ตัวเลขจากหุ้นจริง (knowledge-parts.js)
 *   >> pic:กลุ่ม/ชื่อ | คำบอกรูป | คำบรรยาย       ภาพอธิบาย static/img/<กลุ่ม>/<ชื่อ>-v1.webp
 *   **หนา**   [[id]] ลิงก์คำศัพท์   [ข้อความ](/ลิงก์)   ~ นิพจน์=ผล ; ...  (ไม่ขึ้นเว็บ มีไว้ให้ test คิดเลขซ้ำ)
 *
 * คำศัพท์ (หนึ่งไฟล์ = หนึ่งหมวด เรียงตามเลขหน้าชื่อไฟล์):
 *   slug: / label: / title: / desc: / lead:     หัวไฟล์
 *   ## ชื่อกลุ่ม
 *   @ id | ชื่อไทย | ชื่ออังกฤษ *                * = ใช้ในรายงานของเรา
 *   = สูตร   : ความหมาย   + อ่านอย่างไร   ! ระวัง
 *   ~ ตัวอย่าง || นิพจน์=ผล ; นิพจน์=ผล          นิพจน์ไม่ขึ้นเว็บ มีไว้ให้ test คิดเลขซ้ำ
 *   > id, id                                       ค่าที่เกี่ยวข้อง
 */

const fs = require('fs');
const path = require('path');
const KP = require('./knowledge-parts.js');
const ART = require('./art.js');
const { CSS: METHOD_CSS } = require('./method-page.js');   // แถบขั้นตอน กราฟแท่ง เครื่องคิดเลข หน้าตาเดียวกับหน้าวิธีประเมินมูลค่า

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

function parseGuide(text, file = '') {
  const g = { blocks: [], sections: [] };
  let sec = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const head = !g.blocks.length && /^(slug|label|title|desc|question|cats|lead):\s*(.+)$/.exec(line);
    if (head) { g[head[1]] = head[1] === 'cats' ? head[2].split(',').map((x) => x.trim()) : head[2]; return; }
    const h = /^(##|###) (.+?)(?: \{([^}]+)\})?$/.exec(line);
    if (h) {
      const ids = (h[3] || '').split(',').map((x) => x.trim()).filter(Boolean);
      sec = { type: h[1] === '##' ? 'h2' : 'h3', text: h[2], ids, id: ids.length ? 'g-' + ids[0] : 's' + (g.sections.length + 1), raw: '', checks: [] };
      g.sections.push(sec); g.blocks.push(sec);
      return;
    }
    if (!sec) throw new Error(`${file}:${i + 1} ต้องอยู่ใต้หัวข้อ: ${line}`);
    if (line.startsWith(': ')) {
      const [t, d, ic] = line.slice(2).split(' | ');
      if (sec.type !== 'h2' || !/^[a-z]+\/[a-z-]+$/.test(ic || '') || sec.raw) throw new Error(`${file}:${i + 1} ป้ายขั้นต้องอยู่ใต้ ## ทันที: ${line}`);
      sec.step = { t, d, ic: ic.split('/'), n: g.sections.filter((x) => x.step).length + 1 }; sec.key = [];
      return;
    }
    if (line.startsWith('+ ')) { if (!sec.key || sec.raw) throw new Error(`${file}:${i + 1} ข้อจำแค่นี้ต้องอยู่ใต้ป้ายขั้นทันที: ${line}`); sec.key.push(line.slice(2)); return; }
    const pic = /^>> pic:([a-z]+)\/([a-z-]+) \| ([^|]+) \| ([^|]+)$/.exec(line);
    if (pic) { g.blocks.push({ type: 'pic', group: pic[1], name: pic[2], alt: pic[3], cap: pic[4] }); return; }
    const use = /^>> (calc|real):([a-z]+)$/.exec(line);
    if (use) {
      if (!(use[1] === 'calc' ? KP.CALCS : KP.REAL)[use[2]]) throw new Error(`${file}:${i + 1} ไม่มี ${line}`);
      g.blocks.push({ type: use[1], name: use[2] }); return;
    }
    if (line.startsWith('~ ')) { sec.checks.push(...line.slice(2).split(' ; ')); return; }
    sec.raw += line + '\n';
    if (line.startsWith('%% ')) { g.blocks.push({ type: 'chart', title: line.slice(3), items: [] }); return; }
    const m = /^(\||- |\d+\. |= |! |\* |& |% |\^ )/.exec(line), type = !m ? 'p' : { '|': 'table', '- ': 'ul', '= ': 'formula', '! ': 'warn', '* ': 'sum', '& ': 'facts', '% ': 'chart', '^ ': 'scale' }[m[1]] || 'ol';
    if (type === 'chart') {
      const c = g.blocks[g.blocks.length - 1], [l, a, b, t, k] = line.slice(2).split('|').map((x) => x.trim());
      if (c.type !== 'chart' || !(Number(b) > Number(a)) || !t) throw new Error(`${file}:${i + 1} แถวกราฟผิด: ${line}`);
      c.items.push({ l, a: Number(a), b: Number(b), t, k }); return;
    }
    const v = type === 'table' ? line.replace(/^\||\|$/g, '').split('|').map((x) => x.trim()) : m ? line.slice(m[1].length) : line;
    const last = g.blocks[g.blocks.length - 1];
    if (['table', 'ul', 'ol', 'facts'].includes(type) && last.type === type) last.items.push(v);
    else g.blocks.push({ type, items: [v] });
  });
  return g;
}

const readDir = (dir, fn) => fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().map((f) => fn(fs.readFileSync(path.join(dir, f), 'utf8'), f));

function load(dir) {
  const guides = readDir(path.join(dir, 'guide'), parseGuide);
  const files = readDir(dir, parse), bySlug = new Map(files.map((c) => [c.slug, c])), byId = new Map();
  for (const g of guides) { g.href = '/knowledge/' + g.slug; g.list = g.cats.map((s) => bySlug.get(s)).filter(Boolean); for (const c of g.list) c.guide = g; }
  for (const c of files) for (const t of c.terms) {
    t.cat = c; t.href = `${c.guide ? c.guide.href : ''}#${t.id}`; t.best = t.href;
    if (!byId.has(t.id)) byId.set(t.id, t);
  }
  // คำที่บทอ่านอธิบายละเอียดแล้ว: ลิงก์และผลค้นหาพาไปที่บทก่อน
  for (const g of guides) for (const s of g.sections) for (const id of s.ids) { const t = byId.get(id); if (t && t.best === t.href) { t.best = `${g.href}#${s.id}`; t.deep = s.text; } }
  return { guides, cats: files, byId, terms: files.flatMap((c) => c.terms) };
}

// คิดเลข "นิพจน์=ผล" ซ้ำ แล้วดูว่าผลนั้นแสดงอยู่ในข้อความจริง — คืนข้อความปัญหา
function checkMath(c, text) {
  const i = c.lastIndexOf('='), expr = c.slice(0, i).trim(), want = c.slice(i + 1).trim();
  if (!/^(?:[\d\s+\-*/().,]|Math\.(?:sqrt|max|pow|round))+$/.test(expr)) return 'นิพจน์มีอักขระต้องห้าม';
  const got = Function(`"use strict";return (${expr})`)(), dec = (want.split('.')[1] || '').length;
  if (!(Math.abs(got - Number(want)) <= 0.5 * 10 ** -dec + 1e-9)) return `${expr} ได้ ${got} ไม่ใช่ ${want}`;
  const shown = text.replace(/,/g, '').replace(/−/g, '-');
  return shown.includes(String(Number(want))) ? '' : `ตัวอย่างไม่แสดงผลลัพธ์ ${want}`;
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
    for (const c of (t.check || '').split(' ; ').filter(Boolean)) { const m = checkMath(c, t.example); if (m) bad.push(`${t.id}: ${m}`); }
  }
  const used = new Set(), inCat = new Map();
  for (const g of kn.guides || []) {
    for (const k of ['slug', 'label', 'title', 'desc', 'question', 'cats', 'lead']) if (!g[k]) bad.push(`บท ${g.slug}: ขาด ${k}`);
    if (slugs.has(g.slug)) bad.push(`บท ${g.slug}: ชื่อชนกับหมวดเดิมที่ต้องส่งต่อ`);
    for (const c of g.cats || []) { if (!slugs.has(c)) bad.push(`บท ${g.slug}: ไม่มีหมวด ${c}`); if (inCat.has(c)) bad.push(`หมวด ${c} อยู่สองบท`); inCat.set(c, g.slug); }
    for (const s of g.sections) {
      if (used.has(g.slug + s.id)) bad.push(`บท ${g.slug}: หัวข้อซ้ำ ${s.id}`);
      used.add(g.slug + s.id);
      for (const id of [...s.ids, ...[...s.raw.matchAll(/\[\[([a-z0-9-]+)/g)].map((m) => m[1])]) if (!kn.byId.has(id)) bad.push(`บท ${g.slug}: ไม่มีคำ ${id}`);
      if (s.key && (s.key.length < 2 || s.key.length > 4)) bad.push(`บท ${g.slug} "${s.text}": จำแค่นี้ต้องมี 2 ถึง 4 ข้อ`);
      for (const c of s.checks) { const m = checkMath(c, s.raw); if (m) bad.push(`บท ${g.slug} "${s.text}": ${m}`); }
    }
  }
  if (kn.guides) for (const c of slugs) if (!inCat.has(c)) bad.push(`หมวด ${c} ไม่อยู่ในบทไหน`);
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
  const rel = t.rel.map((id) => kn.byId.get(id)).map((r) => `<a href="${r.best}">${named(r)}</a>`).join('');
  const links = (more[t.id] || []).map((l) => `<a class="kfull" href="${l.href}">${esc(l.label)} →</a>`).join('');
  return `<div class="kt" id="${t.id}"><h4>${esc(t.th)} <small>${esc(t.en)}</small>${t.used ? ' <span class="kb">ใช้ในรายงาน</span>' : ''}</h4>` +
    `<p>${esc(t.mean)}</p>${t.formula ? `<p class="kf">${formulaHtml(t.formula)}</p>` : ''}` +
    row('อ่านอย่างไร', t.read) + row('ระวัง', t.warn, 'kw') + row('ตัวอย่างสมมติ', t.example, 'kx') +
    `<p class="kr">${t.deep ? `<a class="kfull" href="${t.best}">อ่านคำอธิบายละเอียด →</a>` : ''}${links}<span>เกี่ยวข้อง</span>${rel}</p></div>`;
}

const inline = (s, kn) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/\[\[([a-z0-9-]+)\]\]/g, (_, id) => `<a href="${kn.byId.get(id).best}">${named(kn.byId.get(id))}</a>`)
  .replace(/\[([^\]]+)\]\((\/[a-z0-9/-]+)\)/g, '<a href="$2">$1</a>');

// สีของการ์ดข้อมูลสั้น: ดี = เขียว · ต้องระวัง = ส้ม (ป้ายเขียนบอกอยู่แล้ว สีเป็นตัวช่วย)
const tone = (s) => (/หลอกตา|สงสัย|ระวัง|ชั่วคราว|เหตุอื่น/.test(s) ? 'w' : /^(?:ดีเพราะ|ดีขึ้นเพราะ|สั้นลงเพราะ|โตแบบแข็งแรง|สูงเพราะเก่ง|สูงแบบน่าสนใจ)/.test(s) ? 'y' : '');
const VISUAL = new Set(['pic', 'chart', 'scale', 'table', 'facts', 'formula', 'ol', 'ul']);
// บท = การ์ดละหัวข้อใหญ่ · หัวข้อย่อยพับได้: มีภาพ ตาราง หรือรายการ = เปิดไว้, มีแต่ข้อความ = พับไว้ (ใจความอยู่ใน "จำแค่นี้" แล้ว)
function chapterHtml(g, kn, real) {
  const out = []; let open = false, sub = null;
  const endSub = () => { if (!sub) return; out.push(`<details class="kh"${sub.v ? ' open' : ''}><summary>${sub.h}</summary>\n${sub.b.join('\n')}</details>`); sub = null; };
  for (const b of g.blocks) {
    const html = blockHtml(b, kn, real);
    if (b.type === 'h2') { endSub(); if (open) out.push('</section>'); open = true; out.push(`<section class="ks">${b.step ? `<div class="ksh">${ART.icon(...b.step.ic, 64)}${html}</div>\n<div class="kkey"><b>จำแค่นี้</b><ul>${b.key.map((v) => `<li>${inline(v, kn)}</li>`).join('')}</ul></div>` : html}`); }
    else if (b.type === 'h3') { endSub(); sub = { h: html, b: [], v: false }; }
    else if (!html) continue;
    else if (sub && b.type !== 'calc' && b.type !== 'real' && b.type !== 'sum') { sub.b.push(html); if (VISUAL.has(b.type)) sub.v = true; }
    else { endSub(); out.push(html); }
  }
  endSub(); if (open) out.push('</section>');
  return out.join('\n');
}

function blockHtml(b, kn, real) {
  const t = (v) => inline(v, kn);
  if (b.type === 'h2' || b.type === 'h3') return `<${b.type} id="${b.id}">${b.step ? b.step.n + '. ' : ''}${esc(b.text)}</${b.type}>`;
  if (b.type === 'pic') return ART.fig(b.group, b.name, esc(b.alt), esc(b.cap));
  if (b.type === 'calc') return KP.calcHtml(b.name);
  if (b.type === 'real') return KP.realHtml(b.name, real);
  if (b.type === 'facts') return `<dl class="gf">${b.items.map((v) => { const i = v.indexOf(': '), k = tone(v.slice(0, i)); return `<div${k && ` class="${k}"`}><dt>${t(v.slice(0, i))}</dt><dd>${t(v.slice(i + 2))}</dd></div>`; }).join('')}</dl>`;
  if (b.type === 'chart') {
    const max = Math.max(...b.items.map((x) => x.b));
    return `<p class="gct">${t(b.title)}</p>\n<div class="mbar">${b.items.map((x) => KP.bar(esc(x.l), x.a, x.b, max, esc(x.t), x.k)).join('\n')}</div>`;
  }
  if (b.type === 'scale') {
    const [title, max, zones, val, text] = b.items[0].split(' | ');
    let from = 0;
    const zs = zones.split(', ').map((z) => { const [to, l, k] = z.split(':'), w = (Number(to) - from) / max * 100, lab = `${from}–${to}`; from = Number(to); return `<i class="${k}" style="width:${Math.round(w * 10) / 10}%"><b>${esc(l)}</b><span>${lab}</span></i>`; }).join('');
    return `<div class="gsc" role="img" aria-label="${esc(title)} ${esc(text)}"><p>${t(title)}</p><div class="gm"><em style="left:${Math.round(val / max * 1000) / 10}%">${esc(text)}</em></div><div class="gz">${zs}</div></div>`;
  }
  if (b.type === 'ul' || b.type === 'ol') return `<${b.type}>${b.items.map((v) => `<li>${t(v)}</li>`).join('')}</${b.type}>`;
  if (b.type === 'table') {
    const [head, ...rows] = b.items, isNum = (v) => /^(?:\*\*)?−?[\d,.]+(?:%| เท่า)?(?:\*\*)?$/.test(v) || v === '';
    const num = head.map((_, i) => i > 0 && rows.every((r) => isNum(r[i] || '')));
    const cls = (i) => (num[i] ? ' class="n"' : '');
    return `<div class="gt"><table><thead><tr>${head.map((v, i) => `<th scope="col"${cls(i)}>${t(v)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r[0].startsWith('**') ? ' class="tot"' : ''}>${r.map((v, i) => `<td${cls(i)}>${t(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const v = t(b.items[0]);
  return { p: `<p>${v}</p>`, formula: `<p class="kf">${v}</p>`, warn: `<p class="gw"><b>ระวัง</b> ${v}</p>`, sum: `<p class="gs"><b>จำไว้</b> ${v}</p>` }[b.type];
}

// หน้าบท: เนื้อหาอ่านต่อเนื่อง แล้วคำศัพท์ที่พับไว้ท้ายบท · more = { id: [{ href, label }] } ลิงก์ไปบทความเต็มและหน้าอันดับ
// real = KP.facts(...) ตัวเลขจากหุ้นในเว็บ — ไม่ส่งมา = บทไม่มีส่วน "ดูจากหุ้นจริง"
// kit = ที่อยู่ไฟล์ตัวเก็บ (DP.KIT_FILE) ของปุ่ม "อ่านบทนี้จบแล้ว" · ไม่ส่งมา = ไม่มีปุ่ม
function catPages(kn, more = {}, real = null, kit = '') {
  return kn.guides.map((g, i) => {
    const prev = kn.guides[i - 1], next = kn.guides[i + 1], terms = g.list.flatMap((c) => c.terms);
    return {
      href: g.href, label: g.label, title: g.title, h1: g.title, desc: g.desc, type: 'WebPage', style: METHOD_CSS + CSS, ...ART.headIcon('know', g.slug),
      parents: [HUB], lead: `<b>บทที่ ${i + 1} จาก ${kn.guides.length}</b> · ${esc(g.lead)}`,
      ld: (origin) => ({ mainEntity: { '@type': 'DefinedTermSet', '@id': origin + g.href + '#terms', name: g.label, inLanguage: 'th', hasDefinedTerm: terms.map((t) => ({ '@type': 'DefinedTerm', '@id': origin + t.href, name: t.th, alternateName: t.en, description: t.mean })) } }),
      body: `    <article class="doc kdoc">
    <nav aria-label="หัวข้อในบทนี้"><ol class="msteps">${g.sections.filter((s) => s.step).map((s) => `<li><a href="#${s.id}">${ART.icon(...s.step.ic, 48)}<i>${s.step.n}</i><b>${esc(s.step.t)}</b><span>${esc(s.step.d)}</span></a></li>`).join('')}</ol></nav>
${chapterHtml(g, kn, real)}
    </article>
${kit ? `    <div class="kfin" id="kfin" hidden><p id="kfs" role="status">อ่านจบแล้วกดไว้ ครั้งหน้าจะรู้ว่าถึงบทไหน</p><button type="button" id="kfb" aria-pressed="false">อ่านบทนี้จบแล้ว</button></div>\n` : ''}    <nav class="kpn" aria-label="บทก่อนหน้าและถัดไป">${prev ? `<a href="${prev.href}">← บทที่ ${i}: ${esc(prev.label)}</a>` : `<a href="${HUB.href}">← ${HUB.label}</a>`}${next ? `<a class="nx" href="${next.href}">อ่านต่อบทที่ ${i + 2}: ${esc(next.label)} →</a>` : `<a class="nx" href="${HUB.href}">กลับ${HUB.label} →</a>`}</nav>
    <section class="ksec" id="terms"><h2>คำศัพท์ของเรื่องนี้</h2>
    <p>เปิดดูเมื่อเจอคำที่ไม่รู้จัก ไม่จำเป็นต้องอ่านทั้งหมด หรือ<a href="${HUB.href}#find">ค้นหาจากทุกบท</a></p>
${g.list.map((c) => `    <details class="kd"><summary>${esc(c.label)} <span>${c.terms.length} คำ</span></summary>\n${c.groups.map((x) => `<h3>${esc(x.label)}</h3>\n${x.terms.map((t) => termHtml(t, kn, more)).join('\n')}`).join('\n')}</details>`).join('\n')}
    </section>
    <p class="rnote">ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย กาวฟู้ดเป็นบริษัทสมมติ และตัวเลขในตัวอย่างเป็นตัวเลขสมมติ ยกเว้นหัวข้อที่เขียนว่าดูจากหุ้นจริงหรือดูของจริง</p>
    <script>${OPEN_JS}</script>${kit ? `<script>${doneJs(g.slug, kit)}</script>` : ''}${KP.calcScript(g.blocks.filter((b) => b.type === 'calc').map((b) => b.name))}`,
    };
  });
}

// ลิงก์มาที่คำศัพท์ที่พับอยู่: เปิดกล่องแล้วเลื่อนไปหา
const OPEN_JS = `(function(){function go(){var e=location.hash.length>1&&document.getElementById(decodeURIComponent(location.hash.slice(1))),d=e&&e.closest('details');if(d&&!d.open){d.open=true;e.scrollIntoView()}}addEventListener('hashchange',go);go()})();`;

// หมวดเดิม 20 หน้า (29 ธ.ค. 2569) → บทที่รวมหมวดนั้น
const redirects = (kn) => kn.cats.map((c) => `/knowledge/${c.slug} ${c.guide.href} 301`);
const CORE = 4;   // บทแรกที่ควรอ่านตามลำดับ ที่เหลือเลือกอ่าน

// ตัวอักษรหัวดัชนี: ข้ามสระหน้า (เ แ โ ใ ไ) ให้ "เงินสด" อยู่ใต้ ง
const letterOf = (s) => { const m = /[A-Za-z\u0E01-\u0E2E]/.exec(s); return m ? m[0].toUpperCase() : '#'; };
// ตัวเลขที่เจอในรายงานทุกหน้า: [คำ, ชื่อสั้น, คำถามที่ตอบ, ค่ากลางที่แสดง]
const KEYS = [['pe', 'P/E', 'จ่ายกี่บาทเพื่อกำไร 1 บาท', 'pe'], ['pbv', 'P/BV', 'จ่ายกี่เท่าของทุนในบัญชี', 'pbv'], ['mos', 'MOS', 'ราคาต่ำกว่ามูลค่ากี่เปอร์เซ็นต์'], ['roe', 'ROE', 'เงินเจ้าของ 100 บาท ทำกำไรได้กี่บาท', 'roe'], ['net-margin', 'อัตรากำไรสุทธิ', 'ขาย 100 บาท เหลือกี่บาท', 'margin'], ['eps', 'EPS', 'หุ้นหนึ่งหุ้นมีส่วนในกำไรเท่าไร'], ['fcf', 'FCF', 'เงินสดที่เหลือใช้จริงหลังลงทุน'], ['net-debt-ebitda', 'หนี้สุทธิต่อ EBITDA', 'หนี้หนักแค่ไหนเทียบกับแรงหาเงิน'], ['dividend-yield', 'อัตราปันผล', 'ได้เงินสดกี่เปอร์เซ็นต์ของราคา', 'yield'], ['payout', 'Payout', 'จ่ายปันผลออกกี่ส่วนของกำไร', 'payout'], ['ev-ebitda', 'EV/EBITDA', 'เทียบบริษัทที่มีหนี้ไม่เท่ากัน'], ['beta', 'Beta', 'แกว่งแรงแค่ไหนเทียบกับตลาด', 'beta']];
function hubPage(kn, real = null) {
  const calcs = kn.guides.flatMap((g, i) => g.blocks.filter((b) => b.type === 'calc').map((b) => ({ href: `${g.href}#c-${b.name}`, t: KP.CALCS[b.name].title, n: i + 1 })));
  const n = kn.terms.length, byLetter = new Map();
  const latin = (l) => /[A-Z#]/.test(l) ? 1 : 0;
  for (const t of kn.terms) { const l = letterOf(t.th); if (!byLetter.has(l)) byLetter.set(l, []); byLetter.get(l).push(t); }
  const letters = [...byLetter.keys()].sort((a, b) => latin(a) - latin(b) || (a < b ? -1 : 1));
  const item = (t) => `<li data-k="${esc(keyOf(t))}"${t.used ? ' data-u' : ''}><a href="${t.best}"><b>${esc(t.th)}</b><span>${esc(t.en)}</span></a></li>`;
  return {
    ...HUB, ...ART.hero('knowledge'), style: METHOD_CSS + CSS, type: 'CollectionPage', h1: 'คลังความรู้การเงิน',
    title: `คลังความรู้การเงิน: อ่านงบ อ่านตัวเลข และประเมินหุ้น`,
    desc: `สอนอ่านงบการเงินและประเมินมูลค่าหุ้นใน ${kn.guides.length} บท พร้อมค่ากลางจากหุ้นจริง เครื่องคิดเลข ${calcs.length} ชุด และคำศัพท์การเงิน ${n} คำ`,
    lead: `อ่านงบเป็น เข้าใจว่าตัวเลขแต่ละตัวบอกอะไร แล้วลองคิดเองได้ เริ่มจากบทที่ 1 หรือกดไปที่ตัวเลขที่สงสัยได้เลย`,
    ld: (origin) => ({ hasPart: kn.guides.map((g) => ({ '@type': 'WebPage', name: g.label, url: origin + g.href })) }),
    body: `    <div class="kprog" id="kprog" hidden><p><b id="kpt"></b><i><u id="kpb"></u></i></p><a id="kpa" href="${kn.guides[0].href}"></a></div>
    <section class="gsec"><h2>อ่านงบและประเมินหุ้นเป็นใน ${CORE} บท</h2><p>อ่านตามลำดับ แต่ละบทใช้ตัวเลขต่อจากบทก่อนหน้า</p>
    <ol class="gch">${kn.guides.slice(0, CORE).map(chap).join('')}</ol></section>
    <section class="gsec" id="numbers"><h2>ตัวเลขที่เจอบ่อยในรายงาน</h2><p>กดเพื่ออ่านว่าคิดอย่างไร ดูคู่กับอะไร และหลอกตาเมื่อไร${real ? ' ตัวเลขใต้ชื่อคือค่ากลางของหุ้นในเว็บตอนนี้' : ''}</p>
    <ul class="gk">${KEYS.map(([id, l, q, k]) => { const m = k ? KP.pair(real, k) : ''; return `<li><a href="${kn.byId.get(id).best}"><b>${l}</b><span>${q}</span>${m ? `<small>${m}</small>` : ''}</a></li>`; }).join('')}</ul></section>
    <section class="gsec"><h2>เลือกอ่านเพิ่มตามเรื่องที่สนใจ</h2>
    <ol class="gch gx" start="${CORE + 1}">${kn.guides.slice(CORE).map((g, i) => chap(g, i + CORE)).join('')}</ol></section>
    <section class="gsec" id="calcs"><h2>ลองคิดเอง</h2><p>เครื่องคิดเลข ${calcs.length} ชุด ใส่ตัวเลขของหุ้นที่สนใจแล้วเห็นผลทันที</p>
    <ul class="gcl">${calcs.map((c) => `<li><a href="${c.href}"><b>${esc(c.t)}</b><span>บทที่ ${c.n}</span></a></li>`).join('')}</ul></section>
    <section class="gsec" id="find"><h2>เจอคำที่ไม่รู้จัก ค้นที่นี่</h2>
    <div class="kfind"><label for="kq">พิมพ์ชื่อไทย ชื่ออังกฤษ หรือตัวย่อ</label><input id="kq" type="search" autocomplete="off" placeholder="เช่น P/E, กระแสเงินสด, NIM"><p id="kn" role="status"></p><ul id="ktop"></ul></div>
    <details class="kd" id="kindex"><summary><span id="kh">ดูคำศัพท์ทั้งหมด</span> <span>${n} คำ</span></summary>
${letters.map((l) => `<div class="kl"><h3>${l}</h3><ul>${byLetter.get(l).sort((a, b) => a.th.localeCompare(b.th, 'th')).map(item).join('')}</ul></div>`).join('\n')}
    </details></section>
    <script>${SEARCH_JS}</script><script>${PROG_JS}</script>`,
  };
}
const chap = (g, i) => `<li data-l="${g.slug}"><a href="${g.href}"><span class="gci">${ART.icon('know', g.slug, 62)}<i>${i + 1}</i></span><span><b>${esc(g.label)}</b>${esc(g.question)}</span></a></li>`;

// บทที่อ่านจบเก็บใน my:x1 ช่อง l (_template/my-plus.js) · เปิดหน้า = อ่านค่าตรง ๆ กดปุ่มเท่านั้นจึงโหลดตัวเก็บ
const READ_JS = `function rd(){try{var l=(JSON.parse(localStorage.getItem('my:x1'))||{}).l||{},o={};Object.keys(l).forEach(function(k){if(l[k]&&l[k].d&&!l[k].del)o[k]=1});return o}catch(e){return{}}}`;
const doneJs = (slug, kit) => `(function(){${READ_JS}
var S='${slug}',B=document.getElementById('kfin'),b=document.getElementById('kfb'),m=document.getElementById('kfs'),P;
function draw(t){var on=!!rd()[S];b.setAttribute('aria-pressed',on);b.textContent=on?'✓ อ่านจบแล้ว':'อ่านบทนี้จบแล้ว';if(t)m.textContent=t}
function go(){b.disabled=false;P=P||GMPlus(GM);var on=!!rd()[S],n=new Date(),r=P.put([['l',S,on?null:{d:n.getFullYear()+'-'+('0'+(n.getMonth()+1)).slice(-2)+'-'+('0'+n.getDate()).slice(-2)}]]);draw(r==='ok'?on?'เอาออกแล้ว':'จำไว้แล้ว ดูความคืบหน้าได้ที่หน้ารวมบทเรียน':r==='xfull'?'ที่เก็บเต็ม ลบโน้ตหรือรายการซื้อขายเก่าในหน้าหุ้นของฉันก่อน':'เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล ลองปิดโหมดส่วนตัว');if(r==='ok')GM.sync(function(){})}
var bad=0;b.addEventListener('click',function(){if(bad>1)return location.reload();if(window.GMPlus)return go();b.disabled=true;var s=document.createElement('script');s.src='/${kit}';s.onload=go;s.onerror=function(){b.disabled=false;s.remove();if(++bad>1){b.textContent='โหลดหน้าใหม่';m.textContent='หน้านี้เก่าแล้ว'}else m.textContent='โหลดไม่ได้ ลองกดอีกครั้ง'};document.head.appendChild(s)});
B.hidden=false;draw()})();`;
const PROG_JS = `(function(){${READ_JS}
function draw(){var o=rd(),xs=[].slice.call(document.querySelectorAll('.gch li[data-l]')),n=0,nx=null,at=0;xs.forEach(function(x,i){var on=!!o[x.getAttribute('data-l')];x.classList.toggle('rd',on);if(on)n++;else if(!nx){nx=x;at=i+1}});
var p=document.getElementById('kprog'),a=document.getElementById('kpa');p.hidden=!n;if(!n)return;document.getElementById('kpt').textContent='อ่านแล้ว '+n+' จาก '+xs.length+' บท';document.getElementById('kpb').style.width=(n/xs.length*100)+'%';a.hidden=!nx;if(nx){a.href=nx.querySelector('a').getAttribute('href');a.textContent='อ่านต่อบทที่ '+at+': '+nx.querySelector('b').textContent}}
draw();window.addEventListener('pageshow',draw)})();`;

const SEARCH_JS = `(function(){
var q=document.getElementById('kq'),out=document.getElementById('kn'),top=document.getElementById('ktop'),kh=document.getElementById('kh'),dx=document.getElementById('kindex'),was=false;
var box=[].slice.call(dx.querySelectorAll('.kl')),all=dx.querySelectorAll('li').length;
function norm(s){return s.toLowerCase().replace(/[\\s\\/\\-–−.,()&'+]/g,'')}
function has(k,w){return /^[a-z0-9]+$/.test(w)?(' '+k[0]).indexOf(' '+w)>=0||(w.length>4&&k[1].indexOf(w)>=0):k[1].indexOf(w)>=0||k[2].indexOf(w)>=0}
function run(){
var ws=q.value.split(/\\s+/).map(norm).filter(Boolean),one=norm(q.value),on=ws.length>0,n=0;
top.textContent='';
box.forEach(function(b){var c=0;[].forEach.call(b.querySelectorAll('li'),function(li){
var k=li.getAttribute('data-k').split('|'),ok=!one||has(k,one)||ws.every(function(w){return has(k,w)});
var best=ok&&one&&((' '+k[0]+' ').indexOf(' '+one+' ')>=0||k[1].split(' ')[0]===one);
if(ok)n++;if(best){var x=li.cloneNode(true);x.hidden=false;top.insertBefore(x,k[0].split(' ').pop()===one?top.firstChild:null)}
li.hidden=!ok||best;if(ok&&!best)c++});b.hidden=!c});
var rest=n-top.children.length;dx.hidden=on&&!rest;kh.textContent=!on?'ดูคำศัพท์ทั้งหมด':top.children.length?'คำอื่นที่ใกล้เคียง':'ผลการค้นหา';kh.nextElementSibling.textContent=(on?rest:all)+' คำ';
if(on!==was||on&&!top.children.length){dx.open=on&&!top.children.length;was=on}
out.textContent=!on?'':n?'พบ '+n+' คำ'+(top.children.length?' ตรงกับคำค้นที่สุด:':''):'ไม่พบคำนี้ ลองใช้ตัวย่ออังกฤษหรือคำที่สั้นลง';
}
q.addEventListener('input',run);run();
})();`;

const CSS = ART.FIG_CSS + `
  .kr a,.kpn a,.ksec>p a{color:#1557b0}
  .kdoc.doc{padding:0;background:none;box-shadow:none;border-radius:0;font-size:16.5px;line-height:1.8}
  .ks{margin-top:16px;padding:24px max(30px,calc(50% - 410px));border-radius:20px;background:var(--card);box-shadow:var(--shadow)}
  .ksh{display:flex;align-items:center;gap:16px;margin-bottom:14px}.ksh img{flex:none;mix-blend-mode:multiply}
  .kdoc h2{font-size:23px;line-height:1.4;margin:0;scroll-margin-top:20px;text-wrap:balance}.ks>h2{margin-bottom:10px}
  .kkey{padding:16px 20px;border-radius:16px;background:#eaf2fd;margin-bottom:16px}.kkey>b{display:block;margin-bottom:6px;font-size:15px;color:#1557b0}
  .kdoc .kkey ul{list-style:none;margin:0;padding:0;max-width:none;display:grid;gap:7px}
  .kdoc .kkey li{position:relative;margin:0;padding-left:30px;color:var(--ink);font-weight:500;line-height:1.6}
  .kkey li::before{content:"✓";position:absolute;left:0;top:3px;display:grid;place-items:center;width:21px;height:21px;border-radius:50%;background:#1557b0;color:#fff;font-size:12px;font-weight:700;line-height:1}
  .kh{border-top:1px solid var(--line-2)}.kh>summary{display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 0;cursor:pointer;list-style:none}
  .kh>summary::-webkit-details-marker{display:none}.kh>summary::after{content:"";flex:none;width:8px;height:8px;margin:-5px 6px 0 auto;border:solid #1557b0;border-width:0 2px 2px 0;transform:rotate(45deg)}
  .kh[open]>summary::after{transform:rotate(-135deg);margin-top:5px}.kh[open]{padding-bottom:8px}.kh>summary:hover h3{color:#1557b0}.kh>summary:focus-visible{outline:2px solid #1557b0;outline-offset:2px;border-radius:8px}
  .kdoc h3{font-size:18px;line-height:1.5;color:var(--ink);margin:24px 0 6px;scroll-margin-top:14px}.kdoc summary h3{margin:0}
  .kdoc p,.kdoc ul,.kdoc ol{max-width:72ch;margin:0 0 14px}
  .kdoc ol{padding-left:24px}
  .kdoc li{margin-bottom:5px}
  .kdoc b{color:var(--ink)}
  .kdoc a{text-decoration:none}
  .kdoc p a{text-decoration:underline;text-underline-offset:3px}
  .kdoc a:hover,.kr a:hover,.kpn a:hover{text-decoration:underline}
  .gt{overflow-x:auto;margin:6px 0 18px}
  .gt table{border-collapse:collapse;min-width:min(100%,430px);font-size:15.5px;line-height:1.55}
  .gt th,.gt td{text-align:left;vertical-align:top;padding:8px 22px 8px 0;border-bottom:1px solid var(--line-2)}
  .gt th{font-size:14px;font-weight:600;color:var(--muted)}
  .gt .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .gt .tot td{color:var(--ink);font-weight:600}
  .kdoc .gw,.kdoc .gs{position:relative;max-width:none;border-radius:14px;padding:13px 18px 13px 50px;font-size:15.5px;line-height:1.7}
  .gw{background:#fff5e3;box-shadow:inset 0 0 0 1.5px #f0d9ae}.gs{background:#e6f5ea}
  .gw::before,.gs::before{content:"!";position:absolute;left:17px;top:16px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#a35a00;color:#fff;font-size:13px;font-weight:700;line-height:1}.gs::before{content:"✓";background:#137333}.kdoc .gw b{color:#7d4400}
  .kdoc .msteps{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));padding:0;margin:0 0 4px}.kdoc .msteps a{background:var(--card);box-shadow:var(--shadow)}
  .kdoc .msteps a:hover{text-decoration:none}
  .kdoc .mcalc p{margin-bottom:0}
  .kdoc small{font-size:14px;color:var(--muted)}
  .mbar.wide>div{grid-template-columns:200px 1fr 84px}
  .mbar .r{background:#c5493c}
  .kdoc .gct{margin:18px 0 4px;font-size:15px;font-weight:600;color:var(--ink)}
  .gf{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px;margin:8px 0 18px;font-size:15px;line-height:1.65}
  .gf>div{min-width:0;padding:13px 16px;border-radius:14px;background:#f1f5fc}.gf>.y{background:#e6f5ea}.gf>.w{background:#fff5e3}
  .gf dt{margin-bottom:2px;font-weight:700;color:var(--ink)}
  .gf dd{margin:0}
  .gsc{margin:14px 0 20px;font-size:14px;line-height:1.45}
  .kdoc .gsc p{margin:0 0 6px;font-size:15px;font-weight:600;color:var(--ink)}
  .gm{position:relative;height:30px}
  .gm em{position:absolute;bottom:0;padding-left:8px;border-left:3px solid var(--ink);font-style:normal;font-weight:700;color:var(--ink);white-space:nowrap;line-height:28px}
  .gz{display:flex;gap:3px}
  .gz i{font-style:normal;box-sizing:border-box;padding:7px 9px;color:var(--ink-2)}
  .gz i:first-child{border-radius:10px 0 0 10px}.gz i:last-child{border-radius:0 10px 10px 0}
  .gz b{display:block}.gz .e{background:rgba(19,115,51,.16)}.gz .m{background:rgba(194,106,0,.17)}.gz .r{background:rgba(197,73,60,.17)}
  .gb table{width:100%}
  .gk,.gcl{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))}
  .gk a,.gcl a{display:block;height:100%;box-sizing:border-box;background:var(--card);border-radius:16px;box-shadow:var(--shadow);padding:15px 18px;text-decoration:none;color:var(--ink-2);font-size:14.5px;line-height:1.55}
  .gk b,.gcl b{display:block;font-size:17px;line-height:1.45;color:var(--ink)}
  .gcl b{font-size:15.5px}
  .gk small{display:block;margin-top:6px;font-size:13.5px;color:#1557b0;font-variant-numeric:tabular-nums}
  .gk a:hover b,.gcl a:hover b{color:#1557b0}
  .gk a:focus-visible,.gcl a:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .gch{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:12px}
  .gx{grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr))}
  .gch a{display:flex;gap:16px;align-items:flex-start;height:100%;box-sizing:border-box;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:18px 22px;text-decoration:none;color:var(--ink-2);font-size:15.5px;line-height:1.65}
  .gch i{flex:none;width:34px;height:34px;border-radius:50%;background:rgba(21,87,176,.1);color:#1557b0;font-style:normal;font-weight:700;text-align:center;line-height:34px}
  .gch .gci{position:relative;flex:none;width:76px;height:76px;border-radius:19px;background:rgba(21,87,176,.08);display:grid;place-items:center}.gch .gci img{mix-blend-mode:multiply}
  .gch .gci i{position:absolute;left:-6px;top:-6px;width:26px;height:26px;line-height:26px;font-size:14px;background:#1557b0;color:#fff}
  .gch b{display:block;font-size:18px;line-height:1.45;color:var(--ink)}
  .gch a:hover b{color:#1557b0}
  .ksec{margin-top:40px}
  .ksec h2{font-size:20px;line-height:1.4;color:var(--ink);margin:0 4px 4px}
  .ksec>p{margin:0 4px;font-size:15px;line-height:1.7;color:var(--ink-2)}
  .kd{background:var(--card);border-radius:18px;box-shadow:var(--shadow);margin-top:12px;padding:0 24px}
  .kd summary{cursor:pointer;padding:16px 0;font-size:16.5px;font-weight:600;color:var(--ink)}
  .kd summary span:last-child{font-size:14px;font-weight:500;color:var(--muted);margin-left:4px}
  .kd summary:focus-visible,.gch a:focus-visible{outline:2px solid #1557b0;outline-offset:2px}
  .kd[open]{padding-bottom:18px}
  .kd>h3{font-size:16px;color:var(--ink);margin:18px 0 0}
  .kt{border-top:1px solid var(--line-2);padding:14px 0;margin-top:10px;font-size:15.5px;line-height:1.75;color:var(--ink-2);scroll-margin-top:14px}
  .kt:target h4{color:#1557b0}
  .kt h4{font-size:16.5px;line-height:1.45;color:var(--ink);margin:0 0 4px}
  .kt h4 small{font-size:14px;font-weight:500;color:var(--muted);margin-left:4px}
  .kt p{margin:0 0 6px;max-width:76ch}
  .kt p b{color:var(--ink)}
  .kb{display:inline-block;font-size:12px;font-weight:600;line-height:1.6;color:#1557b0;background:rgba(21,87,176,.09);border-radius:99px;padding:0 9px;vertical-align:2px;white-space:nowrap}
  .kt .kf,.kdoc .kf{display:table;max-width:100%;background:rgba(21,87,176,.06);border-radius:10px;padding:8px 14px;margin:8px 0 14px;color:var(--ink);font-weight:600;overflow-wrap:anywhere}
  .kf sup{font-size:.75em;line-height:0}
  .kt .kr{display:flex;flex-wrap:wrap;gap:2px 14px;margin:10px 0 0;font-size:14px;max-width:none}
  .kr span{color:var(--muted)}
  .kr a{text-decoration:none}
  .kr .kfull{font-weight:600}
  .kfin,.kprog{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px;margin-top:20px;padding:16px 24px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}.kfin[hidden],.kprog[hidden],.kprog [hidden]{display:none}.kfin p,.kprog p{flex:1 1 240px;margin:0;color:var(--ink-2)}
  .kfin button,.kprog a{min-height:44px;box-sizing:border-box;padding:10px 20px;border:0;border-radius:99px;background:#1557b0;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.kfin button[aria-pressed=true]{background:#e0f2e6;color:#137333}.kfin button:focus-visible{outline:2px solid #1557b0;outline-offset:2px}.kfin button:disabled{opacity:.6}
  .kprog b{color:var(--ink)}.kprog i{display:block;height:10px;margin-top:8px;border-radius:99px;background:#dbe7f8;overflow:hidden}.kprog u{display:block;height:100%;border-radius:99px;background:#1557b0}.gch .rd .gci i{background:#137333}.gch .rd b::after{content:" ✓ อ่านแล้ว";font-size:13.5px;font-weight:600;color:#137333}
  .kpn{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 24px;margin:24px 4px 0;font-size:16px}
  .kpn a{text-decoration:none;padding:9px 0}
  .kpn .nx{font-weight:600;margin-left:auto}
  .kfind{margin-top:20px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);padding:18px 24px}
  .kfind label{display:block;font-size:14px;font-weight:600;color:var(--ink)}
  .kfind input[type=search]{width:100%;box-sizing:border-box;margin-top:6px;padding:12px 16px;font:inherit;font-size:16px;color:var(--ink);background:transparent;border:1px solid var(--line-2);border-radius:12px}
  .kfind input:focus-visible{outline:2px solid #1557b0;outline-offset:1px}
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
  .kd[hidden],.kl[hidden],.kl li[hidden]{display:none}
  @media(min-width:721px){.kdoc .msteps:has(li:nth-child(6)){grid-template-columns:repeat(3,1fr)}.kdoc .msteps:has(li:nth-child(7)){grid-template-columns:repeat(4,1fr)}}
  @media(max-width:720px){.kdoc .msteps{grid-template-columns:1fr}}
  @media(max-width:560px){.mbar.wide>div{grid-template-columns:128px 1fr 66px}.gz i{padding:6px}.gz b{font-size:13px}}
  @media(max-width:480px){.gk,.gcl{grid-template-columns:1fr 1fr;gap:10px}.gk a,.gcl a{padding:12px 13px}.kfind{padding:16px 18px}.kd{padding:0 18px}.ks{padding:18px 16px}.ksh{gap:12px}.ksh img{width:52px;height:52px}.kdoc h2{font-size:20px}.kkey{padding:14px 15px}.kdoc{font-size:16px}.gch a{padding:16px 18px}.gt th,.gt td{padding-right:12px}.gt table{font-size:14.5px}.gt th{font-size:13px}.gt th.n{white-space:normal}.gt th:last-child,.gt td:last-child{padding-right:0}.gb th,.gb td{padding-right:9px}.gb table{font-size:13.5px}}
`;

module.exports = { HUB, CSS, parse, parseGuide, redirects, load, validate, catPages, hubPage, norm };
