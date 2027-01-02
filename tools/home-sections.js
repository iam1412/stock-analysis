'use strict';
const SH = require('./site-header.js');
const ART = require('./art');
const DP = require('./daily-pages');
const TP = require('./tool-pages');
const KN = require('./knowledge');
const Focus = require('./theme-picks');

module.exports = function homeSections({ esc, reports, focusThemes = [], today, digest, guides, search, brand, tags, ranks = [] }) {
  const count = n => n.toLocaleString('en-US');
  const link = p => `<a href="${p.href}">${esc(p.label)}</a>`;
  const amount = (key, label, example, min = 1) =>
    `<label>${label}<input data-field="${key}" type="text" inputmode="decimal" placeholder="${example}" data-min="${min}" maxlength="20" required></label>`;
  const mini = {
    dca: amount('m', 'ลงทุนต่อเดือน (บาท)', '5,000') +
      '<label>ย้อนหลัง<select data-field="p"><option value="1">1 ปี</option><option value="3">3 ปี</option><option value="5">5 ปี</option><option value="10" selected>10 ปี</option></select></label>',
    dividend: '<label>ชื่อย่อหุ้น<input data-field="s" placeholder="PTT" maxlength="20" list="miniStocks" required></label><datalist id="miniStocks"></datalist>' +
      amount('qty', 'จำนวนหุ้น', '1,000', 0.000001),
    retire: amount('n', 'เงินเกษียณ (บาท)', '8,000,000') + amount('m', 'ใช้ต่อเดือน (บาท)', '30,000'),
    tax: amount('inc', 'เงินเดือน (บาท)', '50,000', 0) + amount('bo', 'โบนัสต่อปี (บาท)', '0', 0).replace(' required', ''),
  };
  const tools = ['dca','dividend','retire','tax'].map(slug => {
    const p = TP.TOOLS.find(x => x.slug === slug);
    return `<article class="mini">
      <a href="${p.href}">${ART.icon('tools', slug, 56)}<h3>${esc(p.label)}</h3></a>
      <form action="${p.href}" autocomplete="off" hidden>${mini[slug]}<button type="submit">คำนวณต่อ ›</button></form>
    </article>`;
  }).join('');
  const articles = guides.map(g => `<a href="${g.href}">${ART.icon('know', g.slug, 56)}<h3>${esc(g.label)}</h3></a>`).join('');
  const nav = `<a href="#reports">รายงานหุ้น</a><a href="${tags}">ธีมหุ้น</a>${digest ? '<a href="/all/dividend">หุ้นปันผล</a>' : ''}<a href="/funds">กองทุน</a><a href="#finance">เครื่องมือการเงิน</a><a href="#read">บทความ</a>${digest ? '<a href="/all/ask">ขอหุ้น</a>' + link(DP.MY) : ''}`;
  // สี่ทางเข้าหลัก: หน้าเดิมทั้งหมด · บอกเกณฑ์ใต้ชื่อ ไม่ใช้คำว่าแนะนำ · หน้าที่ยังไม่มีไม่แสดงปุ่ม
  const big = ranks.find(p => p.slug === 'th-largest'), cheap = ranks.find(p => p.slug === 'th-undervalued');
  const starts = [
    big && [big.href, ['site', 'start-stock'], 'หุ้นไทยตัวใหญ่', `${big.items.length} อันดับแรกตามมูลค่าตลาด`],
    cheap && [cheap.href, ['rank', 'undervalued'], 'ราคาต่ำกว่ามูลค่า', 'หุ้นไทย เรียงตามส่วนเผื่อ (MOS)'],
    digest && ['/all/dividend', ['rank', 'dividend'], 'หุ้นปันผล', 'วัน XD และประวัติการจ่าย'],
    guides.length && [KN.HUB.href, ['site', 'start-learn'], 'มือใหม่เริ่มที่นี่', 'อ่านงบการเงินทีละบท'],
  ].filter(Boolean).map(([href, ic, t, d]) => `<a href="${href}">${ART.icon(...ic, 56, true)}<span><b>${t}</b><small>${d}</small></span></a>`).join('');
  const hero = `<div class="mast"><a href="/" class="wordmark"><img src="/static/icon.svg" alt="" width="34" height="34">${esc(brand)}</a>
    <nav aria-label="เมนูหลัก">${nav}</nav><details><summary>เมนู</summary><nav aria-label="เมนูมือถือ">${digest ? nav.replace('</a>', '</a>' + SH.MORE.map(([to, label]) => `<a href="${to}">${label}</a>`).join('')) : nav}</nav></details></div>
    <header class="intro" id="main" tabindex="-1"><div><h1>หุ้นตัวนี้ถูกหรือแพง?</h1>
    <p>วิเคราะห์หุ้นไทยและหุ้นสหรัฐ ${count(reports.length)} ตัว เปรียบเทียบราคากับมูลค่าเหมาะสม ดูส่วนเผื่อความปลอดภัยและความเสี่ยง</p>
    ${search ? `<form role="search" id="findstock" action="#reports">${search}<button type="submit">ค้นหา</button></form>
    <div class="quick"><span id="matches"></span>${digest ? link(DP.TODAY) : ''}<a href="/all/screen">คัดกรองหุ้น</a><a href="/all/compare">เทียบหุ้น</a><a href="${tags}">หุ้นตามธีม</a><a href="/info/method">วิธีประเมินมูลค่า</a></div>` : ''}</div>
    <img class="hero-art" src="/static/img/site/home-hero-480-v1.webp" srcset="/static/img/site/home-hero-480-v1.webp 480w, /static/img/site/home-hero-960-v1.webp 960w" sizes="(max-width:759px) 65px, (max-width:1200px) 40vw, 500px" width="480" height="320" fetchpriority="high" alt=""></header>${starts ? `
    <nav class="starts" aria-label="เริ่มจากตรงไหนดี">${starts}</nav>` : ''}`;
  const more = `${focusThemes.length ? `<section id="themes"><div class="section-title"><h2>หุ้นตามธีม</h2><a href="${tags}#focus">ดูทั้ง ${focusThemes.length} ธีม ›</a></div>
    ${Focus.tiles(focusThemes.slice(0,6), today, tags, esc)}</section>` : ''}
    <section id="finance"><div class="section-title"><h2>เครื่องมือการเงิน</h2><a href="${TP.HUB.href}">ดูทั้งหมด ${TP.TOOLS.length} รายการ ›</a></div>
    <div class="resources">${tools}</div></section>
    <section id="read"><div class="section-title"><h2>บทความการลงทุน</h2><a href="${KN.HUB.href}">คลังความรู้ ›</a></div>
    <div class="resources">${articles}</div></section>`;
  return { hero, more };
};
