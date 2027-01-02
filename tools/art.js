'use strict';

/**
 * art.js — ไอคอนและภาพประกอบของหน้ารวม (หมวด อันดับ ความรู้ เกี่ยวกับเรา วิธีประเมิน)
 *
 * ไฟล์อยู่ที่ static/img/<กลุ่ม>/<ชื่อ>-v1.webp · cache แบบ immutable (_headers) → แก้รูป = เพิ่มเลขรุ่นใน VER
 * ★ รูปเป็นของตกแต่ง ข้อความข้าง ๆ บอกความหมายครบแล้ว จึงใช้ alt="" ทุกที่
 */
const VER = 1;
const NEWER = { 'tools/jepq': 2 };   // รูปที่แก้ทีหลังรูปเดียว: เลขรุ่นของตัวเอง
const SAME = { 'tools/foreigntax': 'fee', 'tools/dr': 'jepq' };   // ยังไม่มีรูปของตัวเอง: ใช้รูปที่มีอยู่ไปก่อน ได้รูปใหม่แล้วลบบรรทัดนี้
const src = (group, name) => { const n = SAME[`${group}/${name}`] || name; return `/static/img/${group}/${n}-v${NEWER[`${group}/${n}`] || VER}.webp`; };
// n = ขนาดที่แสดง (px) · eager ใช้เฉพาะรูปในหัวหน้าเว็บ
const icon = (group, name, n, eager) => `<img src="${src(group, name)}" alt="" width="${n}" height="${n}"${eager ? '' : ' loading="lazy"'}>`;
// ส่วนหัวของหน้า: กล่องไอคอน หรือภาพกว้าง — คืน { hd, hdClass } ให้ pageHtml
const headIcon = (group, name) => ({ hdClass: 'hdt', hd: `<span class="hic">${icon(group, name, 96, true)}</span>` });
const headHero = (file, h = 600) => ({ hdClass: 'hdh', hd: `<img class="hero" src="${file}" alt="" width="900" height="${h}" fetchpriority="high">` });
// ภาพอธิบาย 960×480 พร้อมคำบรรยาย (หน้ากองทุน เครื่องมือ บทอ่าน)
const fig = (group, name, alt, cap) => `<figure class="apic"><img src="${src(group, name)}" alt="${alt}" width="960" height="480" loading="lazy">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
const FIG_CSS = `
  .apic{margin:14px 0 18px;padding:12px 16px 14px;border-radius:16px;background:#f3f7fe}.apic img{display:block;width:100%;max-width:560px;height:auto;margin:0 auto}.apic figcaption{max-width:62ch;margin:8px auto 0;font-size:15px;line-height:1.6;color:var(--ink-2);text-align:center}
`;
const hero = (name) => headHero(src('site', name));

const HEAD_CSS = `
  header.hdt{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:22px;align-items:center}
  .hdt .crumb{grid-column:1/-1}
  .hdt .hic{grid-row:2/4;width:96px;height:96px;border-radius:26px;background:#fff;display:grid;place-items:center;margin-top:6px}
  .hdt .hic img{width:78px;height:78px}
  .hdt h1{align-self:end}.hdt .lead{align-self:start}
  header.hdh{position:relative;overflow:hidden;min-height:250px;padding-right:min(46%,470px)}
  .hdh .hero{position:absolute;right:0;top:50%;transform:translateY(-50%);width:min(46%,460px);height:auto;-webkit-mask-image:radial-gradient(closest-side,#000 72%,transparent);mask-image:radial-gradient(closest-side,#000 72%,transparent)}
  @media(max-width:720px){header.hdh{padding-right:22px;padding-bottom:24px;min-height:0}.hdh .hero{position:static;transform:none;display:block;width:min(100%,360px);margin:0 auto}
    header.hdt{column-gap:14px}.hdt .hic{width:64px;height:64px;border-radius:18px}.hdt .hic img{width:52px;height:52px}.hdt .lead{grid-column:1/-1}.hdt .hic{grid-row:2}.hdt h1{align-self:center}}
`;
// ไอคอนในเนื้อหา: .aic = กล่องสีอ่อนข้างหัวข้อหรือการ์ด
const BODY_CSS = `
  .aic{flex:none;display:inline-grid;place-items:center;width:44px;height:44px;border-radius:13px;background:rgba(21,87,176,.08)}
  .aic img{width:36px;height:36px;mix-blend-mode:multiply}
  .gsec h2.hi{display:flex;align-items:center;gap:12px}
`;
module.exports = { VER, src, icon, headIcon, headHero, hero, fig, FIG_CSS, HEAD_CSS, BODY_CSS };
