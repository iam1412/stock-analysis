'use strict';
/**
 * site-footer.js — ท้ายเว็บของทุกหน้า (หน้าแรก · หน้ารวม · หน้าแท็ก · รายงานหุ้นทุกตัว) แก้ที่ไฟล์นี้ที่เดียว
 *
 * เมนู  = GROUPS: หัวคอลัมน์ + ที่อยู่ที่ขึ้นต้นด้วยอะไรให้เข้าคอลัมน์นั้น · หน้ารวมใหม่จึงเข้าเมนูเอง ไม่ต้องพิมพ์เพิ่ม
 *         ลิงก์ที่อยากเพิ่มเองใส่ใน `extra: [{ href, label }]` ของคอลัมน์ · ซ่อนลิงก์ไหนใส่ที่อยู่ใน HIDE
 * ข้อความ = lines(): สองบรรทัดที่เจ้าของกำหนด (12 และ 14 ส.ค. 69) ห้ามแต่งเพิ่มโดยไม่ถาม
 *         หน้ารายงานต่างแค่ชื่อโมเดลที่วิเคราะห์ใบนั้น และวันที่ของข้อมูล
 * build.js แทรกตอนสร้าง dist เท่านั้น ⇒ แก้ไฟล์นี้แล้ววันที่อัปเดตของรายงานไม่ขยับ
 */
const EMAIL = 'talk@gaohoon.com';
/** mailto แจ้งตัวเลขผิด · about = ชื่อย่อหุ้นหรือชื่อหน้า ใส่ไว้ในหัวเรื่องให้แล้ว */
const errorMail = (about) => `mailto:${EMAIL}?subject=${encodeURIComponent('แจ้งข้อผิดพลาด ' + about)}`;
const COPYRIGHT = 'Copyright © กาวหุ้น (gaohoon.com)';
const GROUPS = [
  { title: 'รายชื่อหุ้น', at: '/all/' },
  { title: 'อันดับหุ้นไทย', at: '/rank/th-' },
  { title: 'อันดับหุ้นสหรัฐ', at: '/rank/us-' },
  { title: 'กองทุน', at: '/funds', extra: [{ href: '/tools/taxfund', label: 'สิทธิลดหย่อนที่เหลือ' }, { href: '/knowledge/funds', label: 'กองทุนรวมเบื้องต้น' }] },
  { title: 'เครื่องมือ', at: '/tools' },
  { title: 'ความรู้และวิธีคิด', at: '/info/' },
];
// หมวดย่อยของกองทุนเข้าจาก /funds · ไม่ให้ท้ายเว็บยาวเกินไป
const HIDE = ['/funds/all', ...['japan', 'vietnam', 'india', 'asia', 'europe', 'tech', 'health', 'world'].map((x) => '/funds/' + x + '-stocks')];

const CSS = `  .fnav{margin-top:40px;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:20px 22px;font-size:14px;line-height:1.55}
  .fnav b{display:block;margin-bottom:4px;color:var(--ink);font-weight:700}
  .fnav a{display:block;padding:4px 0;color:#3c424e;text-decoration:none}
  .fnav a:hover{color:#1557b0}
  footer.sft{margin-top:40px;text-align:center;color:var(--muted);font-size:12px;line-height:1.9;font-weight:300}
  .sft a{color:#3c424e;text-decoration:none;border-bottom:1px solid var(--line-2)}
  .sft b{font-weight:500;color:#3c424e}
  @media(max-width:1000px){.fnav{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media(max-width:760px){.fnav{grid-template-columns:1fr 1fr}.fnav a{padding:10px 0}.sft a{display:inline-block;padding:12px 4px;border:0;text-decoration:underline;text-underline-offset:3px}}
  @media print{.fnav{display:none}}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** เมนูคอลัมน์ · links = ลิงก์หน้ารวมทั้งหมด · self = หน้านี้ (ไม่ลิงก์หาตัวเอง) */
function menu(links, self) {
  const cols = GROUPS.map((g) => [g.title, [...links.filter((l) => l.href.startsWith(g.at)), ...(g.extra || [])].filter((l) => l.href !== self && !HIDE.includes(l.href))]).filter(([, ls]) => ls.length);
  return cols.length ? `<nav class="fnav" aria-label="เมนูท้ายเว็บ">${cols.map(([t, ls]) => `<div><b>${esc(t)}</b>${ls.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join('')}</div>`).join('')}</nav>\n    ` : '';
}
/** ข้อความสองบรรทัด · date = วันที่ของข้อมูล (เฉพาะหน้ารายงาน) */
const lines = ({ model = 'Claude', maker = 'Anthropic', date } = {}) => `<footer class="sft">
      ${COPYRIGHT}${date ? ` · ข้อมูล ณ ${date}` : ''} · 🤖 วิเคราะห์และจัดทำด้วย AI · <b>${model}</b> · ${maker} · ติดต่อ <a href="mailto:${EMAIL}">${EMAIL}</a><br>
      เพื่อการศึกษาและเป็นข้อมูลประกอบเท่านั้น มิใช่คำแนะนำการลงทุน — การลงทุนมีความเสี่ยง โปรดใช้วิจารณญาณ
    </footer>`;
const html = (links, self, o) => menu(links, self) + lines(o);
/** หน้ารายงาน: เปลี่ยน footer ของใบเป็นท้ายเว็บกลาง โดยยกวันที่และโมเดลของใบมาด้วย · อ่านสองอย่างนี้ไม่ได้ → คงของเดิม ใส่แค่เมนู */
function swap(page, links) {
  if (page.includes('class="fnav"')) return page;
  const a = page.lastIndexOf('<footer'), z = page.indexOf('</footer>', a), hi = page.indexOf('</head>');
  if (a === -1 || z === -1 || hi === -1) return page;
  const old = page.slice(a, z + 9), m = old.match(/🤖[^<]*<b>([^<]+)<\/b>\s*·\s*([^<•·]+)/), d = old.match(/ข้อมูล ณ\s+([^•<]+?)\s*•/);
  const foot = m && d && !/id="(?:viewCount|voteBar)"/.test(old) ? lines({ model: m[1], maker: m[2].trim(), date: d[1] }) : old;
  return page.slice(0, hi) + `<style>${CSS}</style>\n` + page.slice(hi, a) + menu(links) + foot + page.slice(z + 9);
}
module.exports = { EMAIL, errorMail, COPYRIGHT, GROUPS, CSS, menu, lines, html, swap };
