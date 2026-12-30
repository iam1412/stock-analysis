'use strict';

/**
 * tool-pages.js — หมวด "เครื่องมือทางการเงิน" (/tools และ /tools/*)
 *
 * pure function — build.js ส่งข้อมูลหุ้นเข้ามาและเขียนลง dist/ · สูตรอยู่ใน _template/tools/engine.js · หน้าจออยู่ใน _template/tools/ui.js
 * ★ ค่าเริ่มต้นของภาษี ค่าธรรมเนียม และเงินเฟ้อเป็นสมมติฐานที่ผู้ใช้แก้ได้ทุกช่อง ห้ามเขียนว่าเป็นอัตราทางการ
 * ★ data-k = ชื่อย่อในลิงก์แชร์ เปลี่ยนแล้วลิงก์เก่าจะเสีย
 */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HUB = { href: '/tools', label: 'เครื่องมือทางการเงิน' };

// ── ชิ้นส่วนฟอร์ม ─────────────────────────────────────────────────
const num = (k, label, v, o = {}) => `<label class="tf${o.wide ? ' w' : ''}" for="f-${k}"><span>${label}</span><span class="tin"><input id="f-${k}" data-k="${k}" type="text" inputmode="decimal" autocomplete="off" value="${v}"${o.min != null ? ` data-min="${o.min}"` : ''}${o.max != null ? ` data-max="${o.max}"` : ''}>${o.unit ? `<i${o.uid ? ` data-cur` : ''}>${o.unit}</i>` : ''}</span></label>`;
const sel = (k, label, opts, v, o = {}) => `<label class="tf${o.wide ? ' w' : ''}" for="f-${k}"><span>${label}</span><select id="f-${k}" data-k="${k}">${opts.map(([x, t]) => `<option value="${x}"${x === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const seg = (k, label, opts, v) => `<fieldset class="tseg"><legend>${label}</legend><div>${opts.map(([x, t]) => `<label><input type="radio" name="${k}" data-k="${k}" value="${x}"${x === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
const pick = (k, label, v, max, o = {}) => `<div class="tpick" data-pick="${k}" data-max="${max}"${o.only ? ` data-only="${o.only}"` : ''}><label for="p-${k}">${label}</label><div class="tchips" id="c-${k}"></div><input id="p-${k}" type="text" role="combobox" aria-expanded="false" aria-controls="l-${k}" aria-autocomplete="list" autocomplete="off" placeholder="${o.ph || 'พิมพ์ชื่อย่อหรือชื่อบริษัท'}"><ul id="l-${k}" role="listbox" hidden></ul><input type="hidden" data-k="${k}" value="${v}"></div>`;
const more = (title, body) => `<details class="tmore"><summary>${title}</summary><div class="tg">${body}</div></details>`;
const PERIOD = (v) => seg('p', 'ย้อนหลัง', [['1', '1 ปี'], ['3', '3 ปี'], ['5', '5 ปี'], ['10', '10 ปี'], ['max', 'นานสุด'], ['x', 'เลือกเอง']], v) + '<div class="tg" id="custom" hidden><label class="tf" for="f-a"><span>เริ่ม</span><input id="f-a" data-k="a" type="date"></label><label class="tf" for="f-b"><span>ถึง</span><input id="f-b" data-k="b" type="date"></label></div>';
const CURR = seg('cur', 'คิดเป็นเงิน', [['THB', 'บาท'], ['USD', 'ดอลลาร์']], 'THB');
const TAX = num('tt', 'ภาษีปันผลหุ้นไทย', 10, { unit: '%', min: 0, max: 50 }) + num('tu', 'ภาษีปันผลหุ้นสหรัฐ', 15, { unit: '%', min: 0, max: 50 });
const DIV = sel('dv', 'ปันผล', [['reinvest', 'ซื้อหุ้นเพิ่ม'], ['cash', 'เก็บเป็นเงินสด'], ['none', 'ไม่นับ']], 'reinvest');
const card = (id, title, sub, inner = '') => `<section class="tcard" id="${id}" hidden><h2>${title}</h2>${sub ? `<p class="tsub">${sub}</p>` : ''}<div class="tbody">${inner}</div></section>`;

// ── เครื่องมือ ──────────────────────────────────────────────────
const TOOLS = [
  {
    slug: 'dca', label: 'จำลอง DCA', title: 'โปรแกรมจำลอง DCA หุ้นไทย หุ้นสหรัฐ บิตคอยน์ และทองคำ', group: 'ย้อนดูอดีต',
    card: 'ถ้าลงทุนทุกเดือนตั้งแต่วันนั้น วันนี้จะมีเงินเท่าไร เทียบหุ้นกับบิตคอยน์ ทองคำ หรือเงินฝากได้พร้อมกัน',
    desc: 'จำลองการลงทุนแบบ DCA จากราคาจริงย้อนหลัง รวมปันผล ภาษี ค่าธรรมเนียม และค่าเงิน เทียบหุ้นกับบิตคอยน์ ทองคำ กองทุนดัชนี และลงก้อนเดียว',
    lead: 'ลงทุนเท่ากันทุกงวดด้วยราคาจริงในอดีต แล้วเทียบกับทางเลือกอื่นที่ใส่เงินเท่ากัน',
    form: pick('s', 'สินทรัพย์ (ตัวแรกคือตัวหลัก)', '~SPX,~SET50,~BTC,~GOLD', 6) +
      `<div class="tg">${num('m', 'ลงทุนงวดละ', '5,000', { unit: '฿', uid: 1, min: 1 })}${sel('f', 'ความถี่', [['week', 'ทุกสัปดาห์'], ['2week', 'ทุก 2 สัปดาห์'], ['month', 'ทุกเดือน'], ['quarter', 'ทุก 3 เดือน'], ['year', 'ทุกปี']], 'month')}</div>` + PERIOD('10') +
      more('ตัวเลือกเพิ่ม', num('i', 'เงินก้อนแรก', 0, { unit: '฿', uid: 1, min: 0 }) + num('st', 'เพิ่มเงินทุกปี', 0, { unit: '%', min: -50, max: 100 }) + sel('dy', 'วันที่ลงทุน', [['1', 'ต้นเดือน'], ['15', 'กลางเดือน'], ['25', 'วันที่ 25'], ['31', 'สิ้นเดือน']], '1') + DIV + num('fee', 'ค่าธรรมเนียมซื้อ', 0.2, { unit: '%', min: 0, max: 10 }) + TAX + num('dr', 'ดอกเบี้ยเงินฝากที่ใช้เทียบ', 1.5, { unit: '%', min: 0, max: 20 }) + num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: -5, max: 30 })) + CURR,
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-cmp', 'ใส่เงินเท่ากัน ใครได้มากกว่า', 'ทุกแถวใส่เงินวันเดียวกันและเท่ากัน ยกเว้นแถวลงก้อนเดียวที่ใส่เงินทั้งหมดตั้งแต่วันแรก') + card('r-roll', 'ถ้าเริ่มจังหวะอื่น', '') + card('r-strat', 'ลองเปลี่ยนวิธีซื้อ', 'เทียบสามวิธีกับสินทรัพย์ตัวหลัก แต่ละวิธีใส่เงินไม่เท่ากัน ให้ดูผลตอบแทนต่อปีเป็นหลัก', `<div class="tg">${num('dp', 'ถือว่าย่อเมื่อลงจากจุดสูงสุด 52 สัปดาห์', 20, { unit: '%', min: 1, max: 90 })}${num('dx', 'งวดที่ย่อซื้อเป็น', 2, { unit: 'เท่า', min: 1, max: 10 })}${num('vg', 'เป้าโตต่อปีของวิธีเติมตามเป้า', 6, { unit: '%', min: 0, max: 30 })}</div><div class="slot"></div>`) + card('r-year', 'รายปี', ''),
    article: `<h2>วิธีอ่านผล</h2>
<p><b>ผลตอบแทนต่อปี</b>ในหน้านี้คือ XIRR ซึ่งนับว่าเงินแต่ละงวดอยู่ในตลาดนานไม่เท่ากัน เงินงวดแรกมีเวลาโต 10 ปี แต่งวดล่าสุดเพิ่งซื้อ ถ้าเอากำไรรวมมาหารจำนวนปีตรงๆ จะได้ตัวเลขที่ต่ำกว่าความจริง</p>
<p><b>ขาดทุนหนักสุด</b>คือช่วงที่มูลค่าต่ำกว่าเงินที่ใส่ไปมากที่สุด ลองถามตัวเองว่าถ้าเห็นตัวเลขนั้นในบัญชีจริงจะยังซื้องวดต่อไปหรือไม่</p>
<h2>DCA หรือลงก้อนเดียว</h2>
<p>ถ้าสินทรัพย์มีแนวโน้มขึ้นในระยะยาว เงินก้อนเดียวมักได้มากกว่า เพราะเงินทั้งหมดอยู่ในตลาดนานกว่า แต่คนส่วนใหญ่ไม่ได้มีเงินก้อนตั้งแต่วันแรก DCA จึงเหมาะกับเงินที่ทยอยได้มา และช่วยลดความเสี่ยงที่จะซื้อทั้งหมดในจังหวะที่แพงที่สุด</p>
<h2>ทำไมต้องดู "ถ้าเริ่มจังหวะอื่น"</h2>
<p>ผลย้อนหลังช่วงเดียวบอกได้แค่เรื่องของช่วงนั้น หน้านี้จึงลองใช้แผนเดิมโดยเปลี่ยนวันเริ่มไปทุกจุดที่มีข้อมูล ถ้าผลกระจายกว้างมาก แปลว่าผลที่เห็นขึ้นกับจังหวะเริ่มมากกว่าฝีมือการเลือก</p>`,
  },
  {
    slug: 'compare', label: 'เปรียบเทียบการลงทุน', title: 'เปรียบเทียบหุ้นและสินทรัพย์ ผลตอบแทนรวมปันผลย้อนหลัง', group: 'ย้อนดูอดีต',
    card: 'วางหุ้น กองทุนดัชนี บิตคอยน์ และทองคำบนกราฟเดียว ดูทั้งผลตอบแทน ความผันผวน และช่วงที่ลงหนักที่สุด',
    desc: 'เปรียบเทียบผลตอบแทนหุ้นไทย หุ้นสหรัฐ บิตคอยน์ ทองคำ และกองทุนดัชนี รวมปันผลและค่าเงิน พร้อมความผันผวน ช่วงขาดทุนหนักสุด และความสัมพันธ์',
    lead: 'ใส่เงินก้อนเดียวเท่ากันในวันเดียวกัน แล้วดูว่าแต่ละตัวพาไปถึงไหนและต้องทนอะไรระหว่างทาง',
    form: pick('s', 'สินทรัพย์ที่จะเทียบ', '~SPX,~SET50,~GOLD,~BTC', 8) + PERIOD('10') + CURR + more('ตัวเลือกเพิ่ม', num('m', 'เงินเริ่มต้น', '100,000', { unit: '฿', uid: 1, min: 1 }) + sel('dv', 'ปันผล', [['reinvest', 'รวม (ซื้อเพิ่ม)'], ['none', 'ไม่นับ']], 'reinvest') + TAX + num('dr', 'ผลตอบแทนไร้ความเสี่ยง', 1.5, { unit: '%', min: 0, max: 20 })),
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-stat', 'ผลตอบแทนเทียบความเสี่ยง', 'กดหัวตารางเพื่อเรียงลำดับ') + card('r-risk', 'คุ้มความเสี่ยงไหม', 'ยิ่งสูงยิ่งได้มาก ยิ่งไปทางขวายิ่งเหวี่ยงแรง') + card('r-hold', 'ถ้าถือนานขึ้น', 'ลองทุกช่วงเวลาที่มีข้อมูลในระยะที่เลือก แถบคือช่วงจากแย่สุดถึงดีสุด ขีดคือค่ากลาง', `${seg('h', 'ถือกี่ปี', [['1', '1'], ['3', '3'], ['5', '5'], ['10', '10']], '1')}<div class="slot"></div>`) + card('r-year', 'ผลตอบแทนรายปี', '') + card('r-corr', 'ขึ้นลงพร้อมกันไหม', 'ใกล้ 1 คือไปทางเดียวกัน ใกล้ 0 คือแทบไม่เกี่ยวกัน ติดลบคือสวนทาง สินทรัพย์ที่ค่าต่ำช่วยกระจายความเสี่ยงได้ดีกว่า'),
    article: `<h2>วิธีอ่านผล</h2>
<p><b>ความผันผวน</b>วัดว่าราคาเหวี่ยงแรงแค่ไหนในหนึ่งปี <b>ลงหนักสุด</b>วัดจากจุดสูงสุดถึงจุดต่ำสุดในช่วงนั้น คนที่ซื้อตรงยอดจะเจอตัวเลขนี้เต็มๆ</p>
<p><b>ผลตอบแทนต่อความเสี่ยง</b>คือส่วนที่ได้เกินเงินฝาก หารด้วยความผันผวน ใช้เทียบสินทรัพย์ที่เสี่ยงไม่เท่ากัน ค่าสูงกว่าแปลว่าได้ผลตอบแทนมากกว่าต่อความเหวี่ยงที่ต้องทน</p>
<h2>เทียบให้เป็นธรรม</h2>
<ul><li>ทุกตัวเริ่มวันเดียวกัน ถ้าตัวใดเข้าตลาดทีหลัง ช่วงเวลาจะสั้นลงตามตัวนั้น</li><li>หุ้นไทยกับสินทรัพย์ดอลลาร์ต้องคิดเป็นเงินสกุลเดียวกัน ผลที่ได้จึงรวมกำไรหรือขาดทุนจากค่าเงินแล้ว</li><li>ดัชนีใช้ราคากองทุนที่ลงทุนตามดัชนีนั้น เพราะรวมปันผลและค่าบริหารกองทุนไว้แล้ว</li></ul>`,
  },
  {
    slug: 'portfolio', label: 'ทดสอบพอร์ต', title: 'ทดสอบพอร์ตลงทุนย้อนหลัง พร้อมปรับสมดุลและเติมเงิน', group: 'ย้อนดูอดีต',
    card: 'จัดสัดส่วนเอง เติมเงินทุกเดือน แล้วดูว่าการปรับสมดุลแต่ละแบบให้ผลต่างกันแค่ไหน และตัวไหนแบกความเสี่ยงของพอร์ต',
    desc: 'ทดสอบพอร์ตลงทุนย้อนหลังด้วยราคาจริง กำหนดสัดส่วนหุ้น ทองคำ ตราสารหนี้ และคริปโต เลือกวิธีปรับสมดุล เติมเงินรายเดือน และดูที่มาของความเสี่ยง',
    lead: 'ผสมหลายสินทรัพย์ในสัดส่วนที่ต้องการ แล้วดูว่าพอร์ตนี้ผ่านอดีตมาอย่างไร',
    form: `<div class="tpre" role="group" aria-label="พอร์ตตัวอย่าง"><span>เริ่มจากตัวอย่าง</span><button type="button" data-set="~WORLD:60,~BOND:40">หุ้น 60 ตราสารหนี้ 40</button><button type="button" data-set="~SPX:40,~SET50:30,~GOLD:15,~BOND:15">ไทยผสมสหรัฐ</button><button type="button" data-set="~WORLD:80,~GOLD:15,~BTC:5">หุ้นโลก ทอง และบิตคอยน์</button><button type="button" data-set="~SPX:25,~LBOND:25,~GOLD:25,~USD:25">แบ่งสี่ส่วนเท่ากัน</button></div>` + pick('s', 'สินทรัพย์ในพอร์ต', '~WORLD:60,~BOND:25,~GOLD:15', 10) + '<div id="weights"></div>' + `<div class="tg">${num('i', 'เงินเริ่มต้น', '100,000', { unit: '฿', uid: 1, min: 0 })}${num('m', 'เติมทุกเดือน', '5,000', { unit: '฿', uid: 1, min: 0 })}</div>` + sel('rb', 'ปรับสมดุล', [['none', 'ไม่ปรับ'], ['quarter', 'ทุก 3 เดือน'], ['year', 'ทุกปี'], ['band', 'เมื่อสัดส่วนหลุดเป้า']], 'year', { wide: 1 }) + PERIOD('10') + CURR + more('ตัวเลือกเพิ่ม', num('bd', 'หลุดเป้าเกิน', 5, { unit: 'จุด', min: 1, max: 50 }) + num('fee', 'ค่าธรรมเนียมซื้อขาย', 0.2, { unit: '%', min: 0, max: 10 }) + TAX + num('dr', 'ผลตอบแทนไร้ความเสี่ยง', 1.5, { unit: '%', min: 0, max: 20 })),
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-reb', 'ปรับสมดุลแบบไหนดี', 'พอร์ตเดียวกัน เงินเท่ากัน ต่างกันที่วิธีปรับสัดส่วน') + card('r-share', 'ใครแบกความเสี่ยงของพอร์ต', 'สินทรัพย์ที่ถือไม่มากอาจเป็นต้นเหตุส่วนใหญ่ของความเหวี่ยง') + card('r-drift', 'สัดส่วนเปลี่ยนไปอย่างไร', '') + card('r-year', 'ผลตอบแทนรายปี', ''),
    article: `<h2>ปรับสมดุลคืออะไร</h2>
<p>เมื่อเวลาผ่านไป สินทรัพย์ที่ขึ้นมากจะกินสัดส่วนใหญ่ขึ้นเอง พอร์ตที่ตั้งใจให้เสี่ยงปานกลางจึงอาจเสี่ยงสูงโดยไม่รู้ตัว การปรับสมดุลคือขายส่วนที่เกินไปซื้อส่วนที่ขาดให้กลับมาเท่าเป้า</p>
<p>เป้าหมายหลักคือคุมความเสี่ยง ไม่ใช่เพิ่มกำไร ในช่วงที่สินทรัพย์ตัวหนึ่งขึ้นยาว พอร์ตที่ไม่ปรับมักได้มากกว่า แต่จะลงแรงกว่าเมื่อตัวนั้นกลับทิศ</p>
<h2>ข้อควรระวัง</h2>
<p>การเลือกสัดส่วนโดยลองไปเรื่อยๆ จนได้ผลย้อนหลังสวยที่สุด มักได้พอร์ตที่เหมาะกับอดีตเท่านั้น ให้เริ่มจากเหตุผลก่อน แล้วใช้หน้านี้ดูว่าคุณทนช่วงที่แย่ที่สุดของพอร์ตนั้นได้หรือไม่</p>`,
  },
  {
    slug: 'goal', label: 'วางแผนเป้าหมาย', title: 'วางแผนออมเงินให้ถึงเป้า ต้องลงทุนเดือนละเท่าไร', group: 'วางแผนข้างหน้า',
    card: 'อยากมีเงินก้อนในอีกกี่ปี ต้องออมเดือนละเท่าไร พร้อมโอกาสถึงเป้าเมื่อผลตอบแทนไม่แน่นอน',
    desc: 'คำนวณเงินออมต่อเดือน ระยะเวลา หรือผลตอบแทนที่ต้องใช้เพื่อให้ถึงเป้าหมาย รวมเงินเฟ้อ พร้อมจำลอง 1,000 เส้นทางเพื่อดูโอกาสถึงเป้า',
    lead: 'บอกเป้าหมาย แล้วให้เครื่องมือหาตัวเลขที่ขาดให้',
    form: seg('q', 'อยากรู้อะไร', [['m', 'ต้องออมเดือนละเท่าไร'], ['y', 'ต้องใช้กี่ปี'], ['r', 'ต้องได้ผลตอบแทนเท่าไร'], ['e', 'จะมีเงินเท่าไร']], 'm') + `<div class="tg">${num('g', 'เป้าหมาย', '3,000,000', { unit: '฿', min: 1 })}${num('n', 'มีอยู่แล้ว', '100,000', { unit: '฿', min: 0 })}${num('m', 'ออมเดือนละ', '10,000', { unit: '฿', min: 0 })}${num('y', 'ระยะเวลา', 15, { unit: 'ปี', min: 1, max: 60 })}${num('r', 'ผลตอบแทนต่อปี', 6, { unit: '%', min: -20, max: 50 })}${num('v', 'ความผันผวนต่อปี', 12, { unit: '%', min: 0, max: 120 })}</div>` + pick('h', 'หรือดึงสองค่านี้จากสถิติจริงของ', '', 1, { ph: 'เช่น S&P 500, PTT, ทองคำ' }) + more('ตัวเลือกเพิ่ม', num('st', 'ออมเพิ่มทุกปี', 3, { unit: '%', min: -20, max: 50 }) + num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: 0, max: 20 }) + sel('tv', 'เป้าหมายเป็น', [['real', 'ค่าเงินวันนี้'], ['nom', 'ตัวเลขตรงๆ ในอนาคต']], 'real')),
    out: card('r-chart', 'เส้นทางที่เป็นไปได้', 'พื้นที่เข้มคือครึ่งหนึ่งของเส้นทาง พื้นที่อ่อนคือ 8 ใน 10 เส้นทาง') + card('r-table', 'ถ้าเวลาหรือผลตอบแทนเปลี่ยน', 'เงินที่ต้องออมต่อเดือนในปีแรก'),
    article: `<h2>ทำไมมีคำว่าโอกาส</h2>
<p>เครื่องคิดเลขทั่วไปสมมติว่าได้ผลตอบแทนเท่ากันทุกปี ตลาดจริงไม่เป็นอย่างนั้น หน้านี้จึงสุ่ม 1,000 เส้นทางจากผลตอบแทนและความผันผวนที่คุณใส่ แล้วนับว่ากี่เส้นทางถึงเป้า</p>
<p>แผนที่คำนวณได้พอดีเป้ามักมีโอกาสสำเร็จราวครึ่งเดียว ถ้าเป้าหมายสำคัญ เช่น ค่าเรียนลูก ควรออมเผื่อจนโอกาสสูงพอที่จะสบายใจ</p>
<h2>เป้าหมายเป็นค่าเงินวันนี้</h2>
<p>ของราคา 3 ล้านบาทวันนี้จะแพงขึ้นตามเงินเฟ้อ เครื่องมือจึงปรับเป้าให้สูงขึ้นตามเวลา ถ้าต้องการจำนวนเงินตรงๆ ให้เปลี่ยนในตัวเลือกเพิ่ม</p>`,
  },
  {
    slug: 'retire', label: 'เกษียณและถอนเงิน', title: 'เงินเกษียณพอใช้กี่ปี ถอนได้เดือนละเท่าไร', group: 'วางแผนข้างหน้า',
    card: 'มีเงินก้อนเท่านี้ ใช้เดือนละเท่านี้ จะอยู่ได้กี่ปี และถอนได้มากสุดเท่าไรโดยยังมีโอกาสพอใช้สูง',
    desc: 'จำลองเงินเกษียณ 1,000 เส้นทาง ดูโอกาสที่เงินจะพอใช้ตลอดชีวิต คำนวณเงินที่ถอนได้ต่อเดือน รวมเงินเฟ้อ เงินบำนาญ และความผันผวนของพอร์ต',
    lead: 'ดูว่าเงินที่มีจะพอใช้หรือไม่ เมื่อตลาดขึ้นลงและของแพงขึ้นทุกปี',
    form: `<div class="tg">${num('n', 'เงินที่มีตอนเกษียณ', '8,000,000', { unit: '฿', min: 1 })}${num('m', 'ใช้เดือนละ (ค่าเงินวันแรกที่เกษียณ)', '30,000', { unit: '฿', min: 0 })}${num('pn', 'รายได้อื่นต่อเดือน เช่น บำนาญ', 0, { unit: '฿', min: 0 })}${num('y', 'ต้องใช้นาน', 30, { unit: 'ปี', min: 1, max: 60 })}${num('r', 'ผลตอบแทนพอร์ตต่อปี', 5, { unit: '%', min: -10, max: 30 })}${num('v', 'ความผันผวนต่อปี', 10, { unit: '%', min: 0, max: 80 })}${num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: 0, max: 20 })}${num('c', 'อยากมั่นใจอย่างน้อย', 90, { unit: '%', min: 50, max: 99 })}</div>`,
    out: card('r-chart', 'เงินที่เหลือในแต่ละปี', 'พื้นที่เข้มคือครึ่งหนึ่งของเส้นทาง พื้นที่อ่อนคือ 8 ใน 10 เส้นทาง') + card('r-table', 'โอกาสที่เงินจะพอ', 'เปลี่ยนเงินที่ใช้และผลตอบแทนของพอร์ต'),
    article: `<h2>ลำดับปีมีผลมากกว่าค่าเฉลี่ย</h2>
<p>คนสองคนได้ผลตอบแทนเฉลี่ยเท่ากัน แต่คนที่เจอตลาดลงหนักในช่วงปีแรกๆ อาจเงินหมดก่อน เพราะต้องขายหุ้นราคาต่ำมาใช้ แล้วเหลือเงินน้อยลงตอนตลาดฟื้น การคิดด้วยค่าเฉลี่ยอย่างเดียวจึงมองไม่เห็นความเสี่ยงนี้</p>
<h2>กฎ 4% ใช้ได้แค่ไหน</h2>
<p>กฎนี้มาจากงานของ William Bengen ในปี 1994 ซึ่งใช้ข้อมูลตลาดสหรัฐกับระยะเวลา 30 ปี ผลตอบแทน เงินเฟ้อ และภาษีของคุณอาจต่างออกไป ให้ใช้เป็นจุดเริ่มต้น แล้วปรับตัวเลขในหน้านี้ให้ตรงกับชีวิตจริง</p>
<p>ในชีวิตจริงคนมักลดรายจ่ายได้เมื่อตลาดแย่ ซึ่งช่วยให้เงินอยู่ได้นานกว่าผลจำลองนี้ที่ใช้เงินเพิ่มตามเงินเฟ้อทุกปีไม่ว่าเกิดอะไรขึ้น</p>`,
  },
  {
    slug: 'dividend', label: 'วางแผนเงินปันผล', title: 'คำนวณเงินปันผลหลังภาษี รายเดือน และเครดิตภาษีเงินปันผล', group: 'วางแผนข้างหน้า',
    card: 'ใส่หุ้นที่ถือแล้วเห็นว่าปันผลเข้าเดือนไหน หลังภาษีเหลือเท่าไร และต้องมีเงินลงทุนเท่าไรจึงได้ตามเป้า',
    desc: 'คำนวณเงินปันผลหลังหักภาษีของหุ้นไทยและหุ้นสหรัฐในพอร์ต ดูเดือนที่ได้ปันผล เงินลงทุนที่ต้องมีเพื่อให้ได้ตามเป้า และความคุ้มของเครดิตภาษีเงินปันผล',
    lead: 'รวมปันผล 12 เดือนล่าสุดของหุ้นที่คุณถือ แล้วดูว่าใกล้เป้ารายได้แค่ไหน',
    form: pick('s', 'หุ้นที่ถือ', 'PTT:1000,ADVANC:200,KO:20', 15, { only: 'stock' }) + '<div id="weights"></div>' + `<div class="tg">${num('g', 'อยากได้ปันผลเดือนละ', '10,000', { unit: '฿', min: 0 })}</div>` + more('ตัวเลือกเพิ่ม', TAX),
    out: card('r-chart', 'ปันผลเข้าเดือนไหน', 'นับตามเดือนที่ขึ้นเครื่องหมาย XD ใน 12 เดือนล่าสุด เงินเข้าบัญชีจริงมักช้ากว่านั้นหลายสัปดาห์') + card('r-table', 'รายตัว', '') + card('r-credit', 'ยื่นภาษีรวมคุ้มกว่าไหม', 'เฉพาะปันผลหุ้นไทย เทียบให้หัก 10% แล้วจบ กับนำมายื่นรวมเพื่อใช้เครดิตภาษีเงินปันผล', `<div class="tg">${sel('mg', 'ขั้นภาษีสูงสุดของคุณ', [['0', '0%'], ['5', '5%'], ['10', '10%'], ['15', '15%'], ['20', '20%'], ['25', '25%'], ['30', '30%'], ['35', '35%']], '10')}${num('ct', 'บริษัทเสียภาษีนิติบุคคล', 20, { unit: '%', min: 0, max: 40 })}</div><div class="slot"></div>`),
    article: `<h2>ปันผลปีหน้าอาจไม่เท่าเดิม</h2>
<p>ตัวเลขในหน้านี้มาจากปันผลที่จ่ายไปแล้วใน 12 เดือนล่าสุด บริษัทอาจเพิ่ม ลด หรืองดจ่ายได้ หุ้นที่อัตราปันผลสูงผิดปกติมักเกิดจากราคาที่ลงแรงหรือปันผลพิเศษครั้งเดียว อ่านต่อได้ที่<a href="/info/dividend-yield">อัตราปันผลคืออะไร</a></p>
<h2>เครดิตภาษีเงินปันผล</h2>
<p>บริษัทเสียภาษีกำไรไปแล้วรอบหนึ่งก่อนจ่ายปันผล กฎหมายไทยจึงให้ผู้ถือหุ้นที่เลือกนำปันผลมายื่นรวมกับรายได้อื่นได้เครดิตส่วนนั้นคืน ถ้าขั้นภาษีของคุณต่ำกว่าที่บริษัทเสีย การยื่นรวมมักได้เงินมากกว่า</p>
<p>ผลในหน้านี้เป็นการประมาณ โดยถือว่าปันผลทั้งก้อนอยู่ในขั้นภาษีเดียวและได้เครดิตครบ ปันผลจากกิจการที่ได้รับยกเว้นภาษีอาจไม่มีเครดิต และถ้าเลือกยื่นรวมต้องยื่นปันผลที่เข้าเงื่อนไขทุกตัว ควรตรวจกับหนังสือรับรองหักภาษีและกรมสรรพากรก่อนยื่นจริง</p>`,
  },
  {
    slug: 'expect', label: 'ราคานี้คาดหวังอะไร', title: 'ราคาหุ้นตอนนี้ต้องการกำไรโตปีละเท่าไร', group: 'ก่อนซื้อหุ้น',
    card: 'กลับคำถามจากหุ้นนี้ควรราคาเท่าไร เป็นราคานี้ต้องเชื่อว่ากำไรจะโตแค่ไหน แล้วเทียบกับที่บริษัทเคยทำได้',
    desc: 'คำนวณว่าราคาหุ้นปัจจุบันคาดหวังให้กำไรโตปีละกี่เปอร์เซ็นต์ เทียบกับรายได้ที่เคยโตจริง พร้อมตารางผลตอบแทนตามกำไรและ P/E ในอนาคต',
    lead: 'แทนที่จะเดาราคาที่เหมาะสม ให้ดูว่าต้องเชื่ออะไรถึงจะซื้อที่ราคานี้',
    form: pick('s', 'หุ้น', 'AAPL', 1, { only: 'stock' }) + `<div class="tg">${num('px', 'ราคา', '', { min: 0 })}${num('eps', 'กำไรต่อหุ้น 12 เดือน', '')}${num('d', 'ปันผลต่อหุ้น 12 เดือน', '', { min: 0 })}${num('pe', 'P/E ตอนขาย', '', { unit: 'เท่า', min: 0 })}${num('r', 'ผลตอบแทนที่อยากได้ต่อปี', 10, { unit: '%', min: -20, max: 60 })}${num('y', 'ถือกี่ปี', 5, { unit: 'ปี', min: 1, max: 20 })}</div>`,
    out: card('r-table', 'ผลตอบแทนต่อปีในแต่ละกรณี', 'แนวตั้งคือกำไรโตต่อปี แนวนอนคือ P/E ตอนขาย') + card('r-chart', 'กำไรที่ราคานี้ต้องการ', ''),
    article: `<h2>ใช้อย่างไร</h2>
<p>เลือกหุ้นแล้วระบบจะเติมราคา กำไร และปันผลจากรายงานในเว็บให้ จากนั้นดูว่ากำไรต้องโตปีละเท่าไรจึงได้ผลตอบแทนที่คุณอยากได้ ถ้าต้องโต 25% ต่อปีติดกัน 5 ปี แต่บริษัทเคยโตเพียง 8% ราคานี้คาดหวังไว้สูงมาก</p>
<p><b>P/E ตอนขาย</b>มีผลพอๆ กับกำไร หุ้นที่ P/E ลดจาก 40 เหลือ 20 เท่า ต้องให้กำไรโตเท่าตัวเพื่อให้ราคาอยู่ที่เดิม ค่าเริ่มต้นใช้ P/E ปัจจุบัน ลองลดลงเพื่อดูกรณีที่ตลาดให้ค่าน้อยลง</p>
<p>หน้านี้ใช้กับบริษัทที่มีกำไรแล้วเท่านั้น หุ้นวัฏจักรที่กำไรกำลังอยู่จุดสูงสุดหรือต่ำสุดควรใส่กำไรระดับปกติแทน อ่านวิธีที่รายงานใช้ได้ที่<a href="/info/method">วิธีประเมินมูลค่า</a></p>`,
  },
  {
    slug: 'position', label: 'ถัวเฉลี่ยและขนาดการซื้อ', title: 'คำนวณถัวเฉลี่ยหุ้น จุดคุ้มทุน และจำนวนหุ้นที่ควรซื้อ', group: 'ก่อนซื้อหุ้น',
    card: 'ซื้อเพิ่มแล้วต้นทุนเหลือเท่าไร ต้องขึ้นถึงไหนจึงคุ้มทุน และควรซื้อกี่หุ้นเพื่อไม่ให้ขาดทุนเกินที่รับไหว',
    desc: 'คำนวณต้นทุนเฉลี่ยหลังซื้อหุ้นเพิ่ม จุดคุ้มทุนรวมค่าธรรมเนียม จำนวนที่ต้องซื้อให้ถึงต้นทุนเป้าหมาย และขนาดการซื้อที่เหมาะกับความเสี่ยงที่รับได้',
    lead: 'สองคำถามก่อนกดซื้อ: ซื้อเพิ่มแล้วดีขึ้นจริงไหม และซื้อเท่าไรจึงไม่เจ็บเกินไป',
    form: `<h2 class="tfh">ถัวเฉลี่ย</h2><div class="tg">${num('q', 'ถืออยู่', '1,000', { unit: 'หุ้น', min: 0 })}${num('av', 'ต้นทุนเฉลี่ย', 40, { min: 0 })}${num('ap', 'ราคาที่จะซื้อเพิ่ม', 30, { min: 0 })}${num('aq', 'ซื้อเพิ่ม', '1,000', { unit: 'หุ้น', min: 0 })}${num('tg', 'อยากให้ต้นทุนเหลือ', 34, { min: 0 })}${num('fee', 'ค่าธรรมเนียมต่อครั้ง', 0.2, { unit: '%', min: 0, max: 10 })}</div><h2 class="tfh">ขนาดการซื้อ</h2><div class="tg">${num('cp', 'เงินลงทุนทั้งหมด', '500,000', { min: 0 })}${num('rk', 'ยอมขาดทุนต่อครั้ง', 1, { unit: '%', min: 0.01, max: 100 })}${num('en', 'ราคาซื้อ', 30, { min: 0 })}${num('sl', 'ราคาที่จะตัดขาดทุน', 27, { min: 0 })}${num('tp', 'ราคาเป้าหมาย', 39, { min: 0 })}${num('mx', 'ถือตัวเดียวไม่เกิน', 20, { unit: '%', min: 1, max: 100 })}${num('lt', 'ซื้อครั้งละ', 100, { unit: 'หุ้น', min: 0.0001 })}</div>`,
    out: card('r-avg', 'ผลของการถัวเฉลี่ย', '') + card('r-size', 'ควรซื้อเท่าไร', '') + card('r-chart', 'ซื้อเพิ่มมากขึ้น ต้นทุนลดลงแค่ไหน', ''),
    article: `<h2>ถัวเฉลี่ยไม่ได้ทำให้ขาดทุนหาย</h2>
<p>ต้นทุนต่อหุ้นที่ลดลงดูเหมือนดีขึ้น แต่เงินที่เสี่ยงอยู่ในหุ้นตัวเดียวเพิ่มขึ้นด้วย คำถามที่สำคัญกว่าคือ ถ้าวันนี้ยังไม่มีหุ้นตัวนี้ คุณจะซื้อที่ราคานี้หรือไม่ ถ้าไม่ การถัวเฉลี่ยก็ไม่ใช่คำตอบ</p>
<h2>คิดจากขาดทุนก่อนกำไร</h2>
<p>วิธีคิดขนาดการซื้อเริ่มจากเงินที่ยอมเสียได้ หารด้วยขาดทุนต่อหุ้นถ้าราคาลงถึงจุดตัดขาดทุน หุ้นที่ต้องเผื่อห่างจึงควรซื้อน้อยลงโดยอัตโนมัติ ราคาจริงอาจเปิดกระโดดต่ำกว่าจุดที่ตั้งไว้ ขาดทุนจริงจึงอาจมากกว่าที่คำนวณ</p>`,
  },
].map((t) => ({ ...t, href: '/tools/' + t.slug }));

const HIST = new Set(['dca', 'compare', 'portfolio', 'dividend']);
const LIMITS = `<h2>ข้อมูลและข้อจำกัด</h2>
<ul><li>ใช้ราคาปิดรายสัปดาห์จาก Yahoo Finance ปรับการแตกพาร์แล้ว ปันผลนับในสัปดาห์ที่ขึ้นเครื่องหมาย XD ซื้อได้เศษหุ้น</li><li>ค่าเงินใช้อัตราของสัปดาห์นั้น มีข้อมูลตั้งแต่ปลายปี 2546 การเทียบข้ามสกุลจึงย้อนได้ไม่เกินนั้น</li><li>ไม่รวมสิทธิจองซื้อหุ้นเพิ่มทุนและหุ้นที่ได้จากการแยกบริษัท ข้อมูลหุ้นไทยเก่าบางช่วงอาจขาดปันผลบางครั้ง</li><li>หุ้นที่เลือกได้คือหุ้นที่ยังซื้อขายอยู่วันนี้ บริษัทที่ล้มหายไปไม่อยู่ในรายการ ผลย้อนหลังโดยรวมจึงดูดีกว่าความจริง</li><li>ภาษี ค่าธรรมเนียม ดอกเบี้ย และเงินเฟ้อเป็นค่าสมมติที่แก้ได้</li></ul>`;
const FORWARD = '<h2>ข้อจำกัด</h2>\n<p>ผลขึ้นกับตัวเลขที่ใส่ทั้งหมด ไม่รวมภาษีและค่าธรรมเนียมเว้นแต่มีช่องให้กรอก การจำลองถือว่าผลตอบแทนแต่ละเดือนไม่ขึ้นต่อกัน ตลาดจริงมีช่วงวิกฤตที่รุนแรงกว่านี้ได้</p>';
const NOTE = '<p>ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ผลในอดีตไม่ได้รับประกันอนาคต</p>';

function toolPage(t, asset, assets) {
  const others = TOOLS.filter((x) => x !== t);
  return {
    href: t.href, label: t.label, title: t.title, h1: t.label, desc: t.desc, lead: esc(t.lead), type: 'WebPage', parents: [HUB], style: CSS,
    ld: (origin) => ({ mainEntity: { '@type': 'WebApplication', name: t.title, url: origin + t.href, applicationCategory: 'FinanceApplication', operatingSystem: 'Web', inLanguage: 'th', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'THB' } } }),
    body: `    <div class="gt" id="gt" data-tool="${t.slug}">
      <form class="tform" id="tform" autocomplete="off" aria-label="ตั้งค่า">${t.form}<div class="tact"><button type="button" id="share">คัดลอกลิงก์ผลนี้</button><button type="button" id="reset">เริ่มใหม่</button></div></form>
      <div class="tout"><div class="thead" id="head" role="status" aria-live="polite"><p>กำลังเตรียมข้อมูล</p></div><noscript><p class="terr">หน้านี้ต้องเปิด JavaScript จึงคำนวณได้</p></noscript>${t.out}</div>
    </div>
    <article class="doc tdoc">
${t.article}
${HIST.has(t.slug) ? LIMITS : t.slug === 'expect' || t.slug === 'position' ? '' : FORWARD}
${NOTE}
<h2>เครื่องมืออื่น</h2>
<ul>${others.map((x) => `<li><a href="${x.href}">${x.label}</a></li>`).join('')}</ul>
    </article>
    <script>window.__GT_ASSETS__=${JSON.stringify(assets).replace(/</g, '\\u003c')}</script>
    <script src="/${asset}" defer></script>`,
  };
}
function hubPage() {
  const groups = [...new Set(TOOLS.map((t) => t.group))];
  return {
    ...HUB, h1: HUB.label, title: 'เครื่องมือทางการเงิน จำลอง DCA เปรียบเทียบหุ้น และวางแผนเกษียณ', style: CSS,
    desc: `เครื่องมือลงทุนฟรี ${TOOLS.length} ตัว จำลอง DCA เปรียบเทียบหุ้นกับบิตคอยน์และทองคำ ทดสอบพอร์ต วางแผนเกษียณ คำนวณปันผล และถัวเฉลี่ยหุ้น`,
    lead: 'ใช้ราคาจริงย้อนหลัง ปรับตัวเลขได้ทุกช่อง และส่งลิงก์ผลให้คนอื่นเปิดต่อได้',
    body: groups.map((g) => `    <section class="gsec"><h2>${g}</h2>
    <ul class="tlist">${TOOLS.filter((t) => t.group === g).map((t) => `<li><a href="${t.href}"><b>${t.label}</b>${t.card}</a></li>`).join('')}</ul></section>`).join('\n') + `\n    <p class="rnote">ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ผลในอดีตไม่ได้รับประกันอนาคต</p>`,
  };
}
// ข้อมูลหุ้นสำหรับช่องค้นหาและค่าเริ่มต้นของหน้า /tools/expect: [ชื่อย่อ, ชื่อ, ตลาด, ราคา, P/E, ปันผล%, รายได้โตต่อปี%, มูลค่าเหมาะสม]
const r4 = (v) => (typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(5)) : null);
const stockData = (reports, shortName) => reports.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : 1)).map((r) => { const m = r.metrics || {}, q = r.quote || {}; return [r.symbol, shortName(r), m.market === 'TH' ? 'TH' : 'US', r4(q.price), r4(m.pe), r4(m.dividendYield), r4(r.growth), r.deal ? null : r4(q.fairValue)]; });
// ลิงก์จากหน้ารายงาน — nofollow: ทุกลิงก์คือหน้าเดิมที่เปลี่ยนแค่ค่าเริ่มต้น ไม่ให้ Google ไล่เก็บซ้ำพันหน้า
const reportLinks = (sym, peers) => { const s = encodeURIComponent(sym); return `<p class="how">ลองต่อกับ ${esc(sym)}: <a rel="nofollow" href="/tools/dca?s=${s}">จำลอง DCA</a> <a rel="nofollow" href="/tools/compare?s=${[sym, ...peers].map(encodeURIComponent).join(',')}">${peers.length ? 'เทียบผลตอบแทนกับหุ้นใกล้เคียง' : 'เทียบผลตอบแทน'}</a> <a rel="nofollow" href="/tools/expect?s=${s}">ราคานี้คาดหวังอะไร</a></p>`; };

const CSS = `
  .gt{display:grid;grid-template-columns:minmax(300px,360px) minmax(0,1fr);gap:20px;margin-top:22px;align-items:start}
  .tform,.tcard,.gt .thead{background:var(--card);border-radius:18px;box-shadow:var(--shadow)}
  .tform{padding:20px;display:grid;gap:16px;font-size:14px;line-height:1.45}
  .tform>*{min-width:0}
  .tout{display:grid;gap:16px;min-width:0}
  .tg{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:end}
  .tg[hidden],.gt [hidden]{display:none}
  .tf{display:block;color:var(--ink-2);min-width:0}
  .tf>span:first-child{display:block;margin-bottom:4px}
  .tin{position:relative;display:block}
  .tin i{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-style:normal;color:var(--muted);pointer-events:none}
  .gt input[type=text],.gt input[type=date],.gt select{width:100%;min-height:44px;padding:8px 12px;border:1px solid #8a94a3;border-radius:11px;background:#fff;color:var(--ink);font:inherit;font-size:16px;font-variant-numeric:tabular-nums}
  .tin:has(i) input{padding-right:46px}
  .gt input.bad{border-color:#b3261e;background:#fdf3f2}
  .gt :is(input,select,button,summary):focus-visible{outline:2px solid #1557b0;outline-offset:1px}
  .tseg{border:0;min-width:0}
  .tseg legend,.tpick>label{margin-bottom:6px;color:var(--ink-2)}
  .tseg div{display:flex;flex-wrap:wrap;gap:6px}
  .tseg input{position:absolute;opacity:0;pointer-events:none}
  .tseg span{display:block;padding:9px 13px;border:1px solid var(--line-2);border-radius:99px;color:var(--ink-2);cursor:pointer}
  .tseg span:hover{border-color:#8a94a3}
  .tseg input:checked+span{background:var(--ink);border-color:var(--ink);color:#fff}
  .tseg input:focus-visible+span{outline:2px solid #1557b0;outline-offset:2px}
  .tpick{position:relative}
  .tpick>label{display:block}
  .tchips{display:flex;flex-wrap:wrap;gap:6px}
  .tchips:not(:empty){margin-bottom:8px}
  .tchips span{display:inline-flex;align-items:center;gap:6px;padding:0 0 0 12px;border-radius:99px;background:var(--bg);color:var(--ink);font-weight:600;max-width:100%}
  .tchips span::before{content:"";flex:none;width:10px;height:10px;border-radius:50%;background:var(--c,#1557b0)}
  .tchips button{all:unset;cursor:pointer;width:36px;height:38px;text-align:center;color:var(--muted);font-size:18px;line-height:38px;border-radius:99px}
  .tchips button:hover{color:var(--ink)}
  .tpick ul{position:absolute;z-index:9;left:0;right:0;top:100%;margin-top:4px;max-height:320px;overflow:auto;list-style:none;padding:6px;background:#fff;border:1px solid var(--line-2);border-radius:14px;box-shadow:var(--shadow-lg)}
  .tpick li{padding:9px 12px;border-radius:9px;cursor:pointer;color:var(--ink-2)}
  .tpick li b{color:var(--ink)}
  .tpick li.g{padding:8px 12px 2px;font-size:13px;color:var(--muted);cursor:default}
  .tpick li[aria-selected=true]{background:rgba(21,87,176,.1)}
  .tmore summary{cursor:pointer;padding:8px 0;color:#1557b0;font-weight:600}
  .tmore .tg{margin-top:8px}
  .tact{display:flex;flex-wrap:wrap;gap:8px}
  .tact button,.tpre button,.tbtn{font:inherit;font-size:14px;min-height:42px;padding:8px 15px;border:1px solid var(--line-2);border-radius:99px;background:#fff;color:var(--ink);cursor:pointer}
  .tact button:hover,.tpre button:hover,.tbtn:hover{border-color:#8a94a3}
  .tbtn[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:#fff}
  #share{background:#1557b0;border-color:#1557b0;color:#fff}
  .tpre{display:flex;flex-wrap:wrap;gap:6px}.tpre span{width:100%;color:var(--ink-2)}
  .tfh{font-size:16px;color:var(--ink)}
  .twt{display:grid;grid-template-columns:minmax(0,1fr) 118px;gap:8px 12px;align-items:center}
  .twt b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:var(--ink)}
  .twt p{grid-column:1/-1;color:var(--ink-2)}
  .gt .thead{padding:22px 26px}
  .thead p{font-size:18px;line-height:1.6;color:var(--ink);text-wrap:pretty}
  .thead .sm{font-size:14.5px;color:var(--ink-2);margin-top:6px}
  .thead dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:14px 22px;margin-top:16px}
  .thead dt{font-size:14px;line-height:1.4;color:var(--ink-2)}
  .thead dd{font-size:23px;line-height:1.35;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
  .thead dd small{display:block;font-size:13px;font-weight:500;color:var(--muted)}
  .thead a{color:#1557b0}
  .terr{padding:14px 18px;border-radius:14px;background:#fdf3f2;color:#8c1d18;font-size:15px}
  .tout.busy{opacity:.55;transition:opacity .15s .15s}
  .tcard{padding:20px 24px;min-width:0}
  .tcard h2{font-size:18px;line-height:1.4;color:var(--ink)}
  .tsub{margin-top:2px;font-size:14px;line-height:1.6;color:var(--ink-2);max-width:72ch}
  .tbody{margin-top:12px;font-size:14.5px;line-height:1.6;color:var(--ink-2)}
  .tbody .tg{grid-template-columns:repeat(auto-fit,minmax(170px,1fr));margin-bottom:14px;font-size:14px;line-height:1.4}
  .tbody .tseg{margin-bottom:12px;font-size:14px}
  .tbar{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
  .tch{position:relative;touch-action:pan-y}
  .tch svg{display:block;width:100%;overflow:visible}
  .tch text{font-family:inherit;font-size:12.5px;fill:var(--muted);font-variant-numeric:tabular-nums}
  .tch .tt{position:absolute;top:0;z-index:3;pointer-events:none;min-width:150px;max-width:260px;padding:9px 12px;border-radius:12px;background:rgba(19,21,27,.94);color:#fff;font-size:13px;line-height:1.55}
  .tt div{display:flex;justify-content:space-between;gap:14px}.tt i,.tlg i{flex:none;display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
  .tt b{font-variant-numeric:tabular-nums}
  .tlg{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px;font-size:14px}
  .tlg button{all:unset;cursor:pointer;padding:6px 0}.tlg button[aria-pressed=false]{opacity:.42;text-decoration:line-through}
  .tsc{overflow-x:auto;margin:0 -24px;padding:0 24px}
  .tt2{width:100%;border-collapse:collapse;font-size:14.5px;font-variant-numeric:tabular-nums}
  .tt2 th,.tt2 td{padding:9px 10px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap}
  .tt2 th:first-child,.tt2 td:first-child{text-align:left;padding-left:0;white-space:normal;min-width:118px;color:var(--ink);font-weight:600}
  .tt2 thead th{font-size:13px;font-weight:600;color:var(--muted);vertical-align:bottom}
  .tt2 th button{all:unset;cursor:pointer}.tt2 th button:hover{color:#1557b0}
  .tt2 th[aria-sort=descending] button::after{content:" ▼";font-size:10px}.tt2 th[aria-sort=ascending] button::after{content:" ▲";font-size:10px}
  .tt2 i.d{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px}
  .tt2 .h{border:2px solid var(--card);border-radius:8px;color:var(--ink)}
  .gt .up{color:#137333}.gt .dn{color:#b3261e}
  .tbody>p,.slot>p{margin-top:10px;max-width:72ch}
  .tdoc{margin-top:26px}
  @media(max-width:960px){.gt{grid-template-columns:minmax(0,1fr)}}
  @media(min-width:961px){.tform{position:sticky;top:14px;max-height:calc(100vh - 28px);overflow-y:auto}}
  @media(max-width:480px){.tform,.tcard{padding:16px}.gt .thead{padding:18px 16px}.tsc{margin:0 -16px;padding:0 16px}.thead p{font-size:17px}.thead dd{font-size:20px}.thead dl{grid-template-columns:1fr 1fr}.tt2{font-size:14px}.tt2 th,.tt2 td{padding:9px 7px}}
`;

module.exports = { HUB, TOOLS, HIST, toolPage, hubPage, stockData, reportLinks, CSS };
