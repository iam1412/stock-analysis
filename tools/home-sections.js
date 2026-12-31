'use strict';
const ART = require('./art');
const DP = require('./daily-pages');
const TP = require('./tool-pages');
const KN = require('./knowledge');

module.exports = function homeSections({ esc, reports, digest, guides, lists, ranks, search, brand, tags }) {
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
  const featured = (data, slugs, group) => slugs.map(slug => {
    const p = data.find(x => x.slug === slug);
    if (group === 'tools') return `<article class="mini">
      <a href="${p.href}">${ART.icon(group, slug, 48)}<h3>${esc(p.label)}</h3></a>
      <form action="${p.href}" autocomplete="off" hidden>${mini[slug]}<button type="submit">คำนวณต่อ ›</button></form>
    </article>`;
    return `<a href="${p.href}">${ART.icon(group, slug, 48)}<div><h3>${esc(p.title)}</h3><p>${esc(p.question)}</p></div></a>`;
  }).join('');
  const nav = `<a href="#reports">รายงานหุ้น</a><a href="#finance">เครื่องมือการเงิน</a><a href="#read">บทความ</a>${digest ? link(DP.MY) : ''}`;
  const hero = `<div class="mast"><a href="/" class="wordmark"><img src="/static/icon.svg" alt="" width="34" height="34">${esc(brand)}</a>
    <nav aria-label="เมนูหลัก">${nav}</nav><details><summary>เมนู</summary><nav aria-label="เมนูมือถือ">${nav}</nav></details></div>
    <header class="intro"><div><h1>หุ้นตัวนี้ถูกหรือแพง?</h1>
    <p>วิเคราะห์หุ้นไทยและหุ้นสหรัฐ ${count(reports.length)} ตัว เปรียบเทียบราคากับมูลค่าเหมาะสม ดูส่วนเผื่อความปลอดภัยและความเสี่ยง</p>
    ${search ? `<form role="search" id="findstock" action="#reports">${search}<button type="submit">ค้นหา</button></form>
    <div class="quick"><span id="matches"></span><a href="${tags}">หุ้นตามธีม</a><a href="/info/method">วิธีประเมินมูลค่า</a></div>` : ''}</div>
    <img class="hero-art" src="/static/img/site/home-hero-480-v1.webp" srcset="/static/img/site/home-hero-480-v1.webp 480w, /static/img/site/home-hero-960-v1.webp 960w" sizes="(max-width:1023px) 320px, 450px" width="480" height="320" alt="" fetchpriority="high"></header>`;
  const markets = digest ? lists.map(({ market, items, href }) => {
    const date = digest.last[market];
    const move = (a, cls, label) => {
      const x = a.find(v => v.mk === market);
      return x ? `<a href="/${esc(x.s)}">${label} <b>${esc(x.s)}</b> <strong class="${cls}">${x.chg > 0 ? '+' : ''}${x.chg.toFixed(2)}%</strong></a>` : '';
    };
    return `<article><a class="market-link" href="${href}" data-pick-market="${market}"><h3>หุ้น${market === 'TH' ? 'ไทย' : 'สหรัฐ'}</h3><b>${count(items.length)} <small>ตัว ›</small></b></a>
      <p>${date ? 'ราคาล่าสุด ' + DP.thDate(date) : 'ยังไม่มีราคาล่าสุด'} · เทียบได้ ${count(digest.count[market])} ตัว</p>
      <div class="moves">${move(digest.up, 'gain', 'ขึ้นมากสุด')}${move(digest.down, 'loss', 'ลงมากสุด')}</div></article>`;
  }).join('') : '';
  const summary = digest ? `<section class="snapshot"><div class="section-title"><h2>ภาพรวมหุ้นที่ติดตาม</h2><a href="${DP.TODAY.href}">วันนี้มีอะไรเปลี่ยน ›</a></div>
    <div class="markets">${markets}</div>
    <a class="pulse" href="${DP.TODAY.href}"><span>รายงานอัปเดตใน 7 วัน <b>${count(digest.week)}</b> ตัว</span>
    ${digest.count.TH + digest.count.US ? `<span>ราคาลงมาเท่ากับหรือต่ำกว่ามูลค่า <b>${digest.below.length}</b> ตัว</span><span>ราคาข้ามเหนือมูลค่า <b>${digest.above.length}</b> ตัว</span>` : '<span>ยังไม่มีราคาเทียบกับวันก่อน</span>'}</a></section>` : '';
  const more = `<nav class="directory" aria-label="รายชื่อหุ้น">${lists.map(link).join('')}<a href="${tags}">หุ้นตามธีม</a></nav>
    <section id="finance"><div class="section-title"><h2>เครื่องมือการเงิน</h2><a href="${TP.HUB.href}">ดูทั้งหมด ${TP.TOOLS.length} รายการ ›</a></div>
    <div class="resources">${featured(TP.TOOLS, ['dca','dividend','retire','tax'], 'tools')}</div></section>
    <section id="read"><div class="section-title"><h2>บทความการลงทุน</h2><a href="${KN.HUB.href}">คลังความรู้ ›</a></div>
    <div class="resources">${featured(guides, ['statements','value','price-risk'], 'know')}</div></section>
    ${ranks.length ? `<section><h2>อันดับหุ้นตามตัวชี้วัด</h2><nav class="directory">${ranks.filter(p => /-(dividend|undervalued|high-roe|low-pe)$/.test(p.href) && !p.href.includes('-value-')).map(link).join('')}</nav></section>` : ''}`;
  return { hero, summary, more };
};
