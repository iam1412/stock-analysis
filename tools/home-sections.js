'use strict';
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
      <a href="${p.href}"><h3>${esc(p.label)}</h3></a>
      <form action="${p.href}" autocomplete="off" hidden>${mini[slug]}<button type="submit">คำนวณต่อ ›</button></form>
    </article>`;
    return `<a href="${p.href}"><img src="/static/img/site/home-v2/${slug}-320.webp" srcset="/static/img/site/home-v2/${slug}-320.webp 320w, /static/img/site/home-v2/${slug}-640.webp 640w" sizes="(max-width:759px) 100px, (max-width:1248px) 31vw, 384px" alt="" width="320" height="320" loading="lazy"><div><h3>${esc(p.title)}</h3><p>${esc(p.question)}</p></div></a>`;
  }).join('');
  const nav = `<a href="#reports">รายงานหุ้น</a><a href="#finance">เครื่องมือการเงิน</a><a href="#read">บทความ</a>${digest ? link(DP.MY) : ''}`;
  const sample = reports.find(r => r.symbol === 'PTT' && !r.deal && r.quote?.currency === 'THB' &&
    [r.quote.price, r.quote.fairValue].every(v => Number.isFinite(v) && v > 0) &&
    Number.isFinite(r.metrics?.mos) && /^\d{4}-\d{2}-\d{2}$/.test(r.priceDate));
  const example = sample ? `<aside class="quote" aria-label="ตัวอย่างราคาเทียบมูลค่า">
    <header><a href="/PTT">PTT · ปตท.</a> · ตัวอย่างรายงาน</header>
    <dl>
      <div><dt>ราคาปิด</dt><dd>${sample.quote.price.toFixed(2)} <span>บาท</span></dd></div>
      <div><dt>มูลค่าเหมาะสม</dt><dd>${sample.quote.fairValue.toFixed(2)} <span>บาท</span></dd></div>
    </dl>
    <div class="quote-meta"><time datetime="${sample.priceDate}">ราคา ณ ${DP.thDate(sample.priceDate)}</time><strong>MOS ${sample.metrics.mos > 0 ? '+' : ''}${sample.metrics.mos.toFixed(1)}%</strong></div>
  </aside>` : '';
  const hero = `<div class="mast"><a href="/" class="wordmark"><img src="/static/icon.svg" alt="" width="34" height="34">${esc(brand)}</a>
    <nav aria-label="เมนูหลัก">${nav}</nav><details><summary>เมนู</summary><nav aria-label="เมนูมือถือ">${nav}</nav></details></div>
    <header class="intro"><div><h1>หุ้นตัวนี้ถูกหรือแพง?</h1>
    <p>วิเคราะห์หุ้นไทยและหุ้นสหรัฐ ${count(reports.length)} ตัว เปรียบเทียบราคากับมูลค่าเหมาะสม ดูส่วนเผื่อความปลอดภัยและความเสี่ยง</p>
    ${search ? `<form role="search" id="findstock" action="#reports">${search}<button type="submit">ค้นหา</button></form>
    <div class="quick"><span id="matches"></span>${digest ? link(DP.TODAY) : ''}<a href="${tags}">หุ้นตามธีม</a><a href="/info/method">วิธีประเมินมูลค่า</a></div>` : ''}</div>
    ${example}</header>`;
  const more = `<nav class="directory" aria-label="รายชื่อหุ้น">${lists.map(link).join('')}<a href="${tags}">หุ้นตามธีม</a></nav>
    <section id="finance"><div class="section-title"><h2>เครื่องมือการเงิน</h2><a href="${TP.HUB.href}">ดูทั้งหมด ${TP.TOOLS.length} รายการ ›</a></div>
    <div class="resources">${featured(TP.TOOLS, ['dca','dividend','retire','tax'], 'tools')}</div></section>
    <section id="read"><div class="section-title"><h2>บทความการลงทุน</h2><a href="${KN.HUB.href}">คลังความรู้ ›</a></div>
    <div class="resources">${featured(guides, ['statements','value','price-risk'], 'know')}</div></section>
    ${ranks.length ? `<section><h2>อันดับหุ้นตามตัวชี้วัด</h2><nav class="directory">${ranks.filter(p => /-(dividend|undervalued|high-roe|low-pe)$/.test(p.href) && !p.href.includes('-value-')).map(link).join('')}</nav></section>` : ''}`;
  return { hero, more };
};
