'use strict';

/**
 * tool-pages.js — หมวด "เครื่องมือทางการเงิน" (/tools และ /tools/*)
 *
 * pure function — build.js ส่งข้อมูลหุ้นเข้ามาและเขียนลง dist/ · สูตรอยู่ใน _template/tools/engine.js · หน้าจออยู่ใน _template/tools/ui.js
 * ★ ค่าเริ่มต้นของภาษี ค่าธรรมเนียม และเงินเฟ้อเป็นสมมติฐานที่ผู้ใช้แก้ได้ทุกช่อง ห้ามเขียนว่าเป็นอัตราทางการ
 * ★ data-k = ชื่อย่อในลิงก์แชร์ เปลี่ยนแล้วลิงก์เก่าจะเสีย
 */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const RATES = require('./loan-rates.json');
const RULES = require('./tax-rules.json');
const JEPQ = require('../funds-jepq.json');
const DRS = require('./dr-ratios.json');
const ART = require('./art.js');
const TN = require('./tool-notes.js');
const HUB = { href: '/tools', label: 'เครื่องมือทางการเงิน' };

// ── ชิ้นส่วนฟอร์ม ─────────────────────────────────────────────────
const num = (k, label, v, o = {}) => `<label class="tf${o.wide ? ' w' : ''}" for="f-${k}"><span>${label}</span><span class="tin"><input id="f-${k}" data-k="${k}" type="text" inputmode="decimal" autocomplete="off" value="${v}"${o.min != null ? ` data-min="${o.min}"` : ''}${o.max != null ? ` data-max="${o.max}"` : ''}>${o.unit ? `<i${o.uid ? ` data-cur` : ''}>${o.unit}</i>` : ''}</span>${o.sl ? `<input class="tsl" type="range" data-r="${k}" min="${o.sl[0]}" max="${o.sl[1]}" step="${o.sl[2]}" aria-label="เลื่อนปรับ${label}">` : ''}</label>`;
const sel = (k, label, opts, v, o = {}) => `<label class="tf${o.wide ? ' w' : ''}" for="f-${k}"><span>${label}</span><select id="f-${k}" data-k="${k}">${opts.map(([x, t]) => `<option value="${x}"${x === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const seg = (k, label, opts, v) => `<fieldset class="tseg"><legend>${label}</legend><div>${opts.map(([x, t]) => `<label><input type="radio" name="${k}" data-k="${k}" value="${x}"${x === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
const pick = (k, label, v, max, o = {}) => `<div class="tpick" data-pick="${k}" data-max="${max}"${o.only ? ` data-only="${o.only}"` : ''}><label for="p-${k}">${label}</label><div class="tchips" id="c-${k}"></div><input id="p-${k}" type="text" role="combobox" aria-expanded="false" aria-controls="l-${k}" aria-autocomplete="list" autocomplete="off" placeholder="${o.ph || 'พิมพ์ชื่อย่อหรือชื่อบริษัท'}"><ul id="l-${k}" role="listbox" hidden></ul><input type="hidden" data-k="${k}" value="${v}">${o.quick ? `<div class="tq" data-for="${k}" data-max="${max}">${o.quick.map(([id, t]) => `<button type="button" data-quick="${id}">+ ${t}</button>`).join('')}</div>` : ''}</div>`;
const more = (title, body) => `<details class="tmore"><summary>${title}</summary><div class="tg">${body}</div></details>`;
const PERIOD = (v) => seg('p', 'ย้อนหลัง', [['1', '1 ปี'], ['3', '3 ปี'], ['5', '5 ปี'], ['10', '10 ปี'], ['max', 'นานสุด'], ['x', 'เลือกเอง']], v) + '<div class="tg" id="custom" hidden><label class="tf" for="f-a"><span>เริ่ม</span><input id="f-a" data-k="a" type="date"></label><label class="tf" for="f-b"><span>ถึง</span><input id="f-b" data-k="b" type="date"></label></div>';
const CURR = seg('cur', 'คิดเป็นเงิน', [['THB', 'บาท'], ['USD', 'ดอลลาร์']], 'THB');
const TAX = num('tt', 'ภาษีปันผลหุ้นไทย', 10, { unit: '%', min: 0, max: 50 }) + num('tu', 'ภาษีปันผลหุ้นสหรัฐ', 15, { unit: '%', min: 0, max: 50 });
const DIV = sel('dv', 'ปันผล', [['reinvest', 'ซื้อหุ้นเพิ่ม'], ['cash', 'เก็บเป็นเงินสด'], ['none', 'ไม่นับ']], 'reinvest');
const card = (id, title, sub, inner = '') => `<section class="tcard" id="${id}" hidden><h2>${title}</h2>${sub ? `<p class="tsub">${sub}</p>` : ''}<div class="tbody">${inner}</div></section>`;

const POP = [['ANT', 'ANT'], ['NVDA', 'NVDA'], ['AAPL', 'AAPL'], ['PTT', 'PTT'], ['~BTC', 'Bitcoin'], ['~GOLD', 'ทองคำ'], ['~SPX', 'S&amp;P 500'], ['~SET50', 'SET50']];
const SAMPLE = POP.slice(0, 4);
// ── เครื่องมือ ──────────────────────────────────────────────────
const TOOLS = [
  {
    slug: 'dca', try: [['ANT ตั้งแต่เข้าตลาด', 's=ANT,NVDA,~SPX&f=week&m=1000&p=max'], ['หุ้นไทย 4 ตัว 10 ปี', 's=PTT,CPALL,ADVANC,KBANK'], ['บิตคอยน์ทุกสัปดาห์', 's=~BTC,~SPX,~GOLD&f=week&m=1000&p=5'], ['S&amp;P 500 ยี่สิบปี', 's=~SPX,~SET50,~GOLD&p=max']], label: 'จำลอง DCA', title: 'โปรแกรมจำลอง DCA หุ้นไทย หุ้นสหรัฐ บิตคอยน์ และทองคำ', group: 'ย้อนดูอดีต',
    card: 'ถ้าลงทุนทุกเดือนตั้งแต่วันนั้น วันนี้จะมีเงินเท่าไร เทียบหุ้นกับบิตคอยน์ ทองคำ หรือเงินฝากได้พร้อมกัน',
    desc: 'จำลองการลงทุนแบบ DCA จากราคาจริงย้อนหลัง รวมปันผล ภาษี ค่าธรรมเนียม และค่าเงิน เทียบหุ้นกับบิตคอยน์ ทองคำ กองทุนดัชนี และลงก้อนเดียว',
    lead: 'ลงทุนเท่ากันทุกงวดด้วยราคาจริงในอดีต แล้วเทียบกับทางเลือกอื่นที่ใส่เงินเท่ากัน',
    form: pick('s', 'สินทรัพย์ (ตัวแรกคือตัวหลัก)', '~SPX,~SET50,~BTC,BRK-B,AAPL,NVDA,ADVANC', 8, { quick: [...POP.slice(0, 3), ['BRK-B', 'BRK.B'], ['ADVANC', 'ADVANC'], ...POP.slice(4)] }) +
      `<div class="tg">${num('m', 'ลงทุนงวดละ', '5,000', { unit: '฿', uid: 1, min: 1, sl: [500, 50000, 500] })}${sel('f', 'ความถี่', [['week', 'ทุกสัปดาห์'], ['2week', 'ทุก 2 สัปดาห์'], ['month', 'ทุกเดือน'], ['quarter', 'ทุก 3 เดือน'], ['year', 'ทุกปี']], 'month')}</div>` + PERIOD('10') +
      more('ตัวเลือกเพิ่ม', num('i', 'เงินก้อนแรก', 0, { unit: '฿', uid: 1, min: 0 }) + num('st', 'เพิ่มเงินทุกปี', 0, { unit: '%', min: -50, max: 100 }) + sel('dy', 'วันที่ลงทุน', [['1', 'ต้นเดือน'], ['15', 'กลางเดือน'], ['25', 'วันที่ 25'], ['31', 'สิ้นเดือน']], '1') + DIV + num('fee', 'ค่าธรรมเนียมซื้อ', 0.2, { unit: '%', min: 0, max: 10 }) + TAX + num('dr', 'ดอกเบี้ยเงินฝากที่ใช้เทียบ', 1.5, { unit: '%', min: 0, max: 20 }) + num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: -5, max: 30 })) + CURR,
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-cmp', 'ใส่เงินเท่ากัน ใครได้มากกว่า', 'ทุกแถวใส่เงินวันเดียวกันและเท่ากัน ยกเว้นแถวลงก้อนเดียวที่ใส่เงินทั้งหมดตั้งแต่วันแรก', '<div class="slot"></div><p class="tsub" style="margin:14px 0 0">หุ้นที่ตั้งไว้ให้เป็นบริษัทที่โตมาแล้ว ตอนเริ่มลงทุนไม่มีใครรู้ว่าตัวไหนจะโต ผลในอดีตไม่ได้บอกอนาคต</p>') + card('r-roll', 'ถ้าเริ่มจังหวะอื่น', '') + card('r-strat', 'ลองเปลี่ยนวิธีซื้อ', 'เทียบสามวิธีกับสินทรัพย์ตัวหลัก แต่ละวิธีใส่เงินไม่เท่ากัน ให้ดูผลตอบแทนต่อปีเป็นหลัก', `<div class="tg">${num('dp', 'ถือว่าย่อเมื่อลงจากจุดสูงสุด 52 สัปดาห์', 20, { unit: '%', min: 1, max: 90 })}${num('dx', 'งวดที่ย่อซื้อเป็น', 2, { unit: 'เท่า', min: 1, max: 10 })}${num('vg', 'เป้าโตต่อปีของวิธีเติมตามเป้า', 6, { unit: '%', min: 0, max: 30 })}</div><div class="slot"></div>`) + card('r-year', 'รายปี', ''),
    article: `<h2>วิธีอ่านผล</h2>
<p><b>ผลตอบแทนต่อปี</b>ในหน้านี้คือ XIRR ซึ่งนับว่าเงินแต่ละงวดอยู่ในตลาดนานไม่เท่ากัน เงินงวดแรกมีเวลาโต 10 ปี แต่งวดล่าสุดเพิ่งซื้อ ถ้าเอากำไรรวมมาหารจำนวนปีตรงๆ จะได้ตัวเลขที่ต่ำกว่าความจริง</p>
<p><b>ขาดทุนหนักสุด</b>คือช่วงที่มูลค่าต่ำกว่าเงินที่ใส่ไปมากที่สุด ลองถามตัวเองว่าถ้าเห็นตัวเลขนั้นในบัญชีจริงจะยังซื้องวดต่อไปหรือไม่</p>
<h2>DCA หรือลงก้อนเดียว</h2>
<p>ถ้าสินทรัพย์มีแนวโน้มขึ้นในระยะยาว เงินก้อนเดียวมักได้มากกว่า เพราะเงินทั้งหมดอยู่ในตลาดนานกว่า แต่คนส่วนใหญ่ไม่ได้มีเงินก้อนตั้งแต่วันแรก DCA จึงเหมาะกับเงินที่ทยอยได้มา และช่วยลดความเสี่ยงที่จะซื้อทั้งหมดในจังหวะที่แพงที่สุด</p>
<h2>ทำไมต้องดู "ถ้าเริ่มจังหวะอื่น"</h2>
<p>ผลย้อนหลังช่วงเดียวบอกได้แค่เรื่องของช่วงนั้น หน้านี้จึงลองใช้แผนเดิมโดยเปลี่ยนวันเริ่มไปทุกจุดที่มีข้อมูล ถ้าผลกระจายกว้างมาก แปลว่าผลที่เห็นขึ้นกับจังหวะเริ่มมากกว่าฝีมือการเลือก</p>`,
  },
  {
    slug: 'compare', try: [['ANT เทียบ NVDA และ S&amp;P 500', 's=ANT,NVDA,MSFT,~SPX&p=max'], ['หุ้นเทคใหญ่ 5 ปี', 's=NVDA,MSFT,GOOGL,AAPL,~SPX&p=5'], ['ธนาคารไทย', 's=KBANK,SCB,BBL,KTB,~SET50'], ['ทองคำกับบิตคอยน์', 's=~GOLD,~BTC,~SPX&p=5']], label: 'เปรียบเทียบการลงทุน', title: 'เปรียบเทียบหุ้นและสินทรัพย์ ผลตอบแทนรวมปันผลย้อนหลัง', group: 'ย้อนดูอดีต',
    card: 'วางหุ้น กองทุนดัชนี บิตคอยน์ และทองคำบนกราฟเดียว ดูทั้งผลตอบแทน ความผันผวน และช่วงที่ลงหนักที่สุด',
    desc: 'เปรียบเทียบผลตอบแทนหุ้นไทย หุ้นสหรัฐ บิตคอยน์ ทองคำ และกองทุนดัชนี รวมปันผลและค่าเงิน พร้อมความผันผวน ช่วงขาดทุนหนักสุด และความสัมพันธ์',
    lead: 'ใส่เงินก้อนเดียวเท่ากันในวันเดียวกัน แล้วดูว่าแต่ละตัวพาไปถึงไหนและต้องทนอะไรระหว่างทาง',
    form: pick('s', 'สินทรัพย์ที่จะเทียบ', '~SPX,~SET50,~GOLD,~BTC', 8, { quick: POP }) + PERIOD('10') + CURR + more('ตัวเลือกเพิ่ม', num('m', 'เงินเริ่มต้น', '100,000', { unit: '฿', uid: 1, min: 1 }) + sel('dv', 'ปันผล', [['reinvest', 'รวม (ซื้อเพิ่ม)'], ['none', 'ไม่นับ']], 'reinvest') + TAX + num('dr', 'ผลตอบแทนไร้ความเสี่ยง', 1.5, { unit: '%', min: 0, max: 20 })),
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-stat', 'ผลตอบแทนเทียบความเสี่ยง', 'กดหัวตารางเพื่อเรียงลำดับ') + card('r-risk', 'คุ้มความเสี่ยงไหม', 'ยิ่งสูงยิ่งได้มาก ยิ่งไปทางขวายิ่งเหวี่ยงแรง') + card('r-hold', 'ถ้าถือนานขึ้น', 'ลองทุกช่วงเวลาที่มีข้อมูลในระยะที่เลือก แถบคือช่วงจากแย่สุดถึงดีสุด ขีดคือค่ากลาง', `${seg('h', 'ถือกี่ปี', [['1', '1'], ['3', '3'], ['5', '5'], ['10', '10']], '1')}<div class="slot"></div>`) + card('r-year', 'ผลตอบแทนรายปี', '') + card('r-corr', 'ขึ้นลงพร้อมกันไหม', 'ใกล้ 1 คือไปทางเดียวกัน ใกล้ 0 คือแทบไม่เกี่ยวกัน ติดลบคือสวนทาง สินทรัพย์ที่ค่าต่ำช่วยกระจายความเสี่ยงได้ดีกว่า'),
    article: `<h2>วิธีอ่านผล</h2>
<p><b>ความผันผวน</b>วัดว่าราคาเหวี่ยงแรงแค่ไหนในหนึ่งปี <b>ลงหนักสุด</b>วัดจากจุดสูงสุดถึงจุดต่ำสุดในช่วงนั้น คนที่ซื้อตรงยอดจะเจอตัวเลขนี้เต็มๆ</p>
<p><b>ผลตอบแทนต่อความเสี่ยง</b>คือส่วนที่ได้เกินเงินฝาก หารด้วยความผันผวน ใช้เทียบสินทรัพย์ที่เสี่ยงไม่เท่ากัน ค่าสูงกว่าแปลว่าได้ผลตอบแทนมากกว่าต่อความเหวี่ยงที่ต้องทน</p>
<h2>เทียบให้เป็นธรรม</h2>
<ul><li>ปกติทุกตัวเริ่มวันเดียวกัน ถ้าตัวใดเข้าตลาดทีหลัง ช่วงเวลาจะสั้นลงตามตัวนั้น ยกเว้นตัวที่มีราคาไม่ถึงหนึ่งปีและไม่ได้เลือกไว้เป็นตัวแรก จะเริ่มนับทีหลังโดยไม่ตัดช่วงของตัวอื่น</li><li>หุ้นไทยกับสินทรัพย์ดอลลาร์ต้องคิดเป็นเงินสกุลเดียวกัน ผลที่ได้จึงรวมกำไรหรือขาดทุนจากค่าเงินแล้ว</li><li>ดัชนีใช้ราคากองทุนที่ลงทุนตามดัชนีนั้น เพราะรวมปันผลและค่าบริหารกองทุนไว้แล้ว</li></ul>`,
  },
  {
    slug: 'portfolio', try: [['ใส่ ANT 5%', 's=~WORLD:75,~BOND:20,ANT:5&p=max'], ['หุ้น 60 ตราสารหนี้ 40', 's=~WORLD:60,~BOND:40'], ['ไทยผสมสหรัฐ', 's=~SPX:40,~SET50:30,~GOLD:15,~BOND:15'], ['แบ่งสี่ส่วนเท่ากัน', 's=~SPX:25,~LBOND:25,~GOLD:25,~USD:25']], label: 'ทดสอบพอร์ต', title: 'ทดสอบพอร์ตลงทุนย้อนหลัง พร้อมปรับสมดุลและเติมเงิน', group: 'ย้อนดูอดีต',
    card: 'จัดสัดส่วนเอง เติมเงินทุกเดือน แล้วดูว่าการปรับสมดุลแต่ละแบบให้ผลต่างกันแค่ไหน และตัวไหนแบกความเสี่ยงของพอร์ต',
    desc: 'ทดสอบพอร์ตลงทุนย้อนหลังด้วยราคาจริง กำหนดสัดส่วนหุ้น ทองคำ ตราสารหนี้ และคริปโต เลือกวิธีปรับสมดุล เติมเงินรายเดือน และดูที่มาของความเสี่ยง',
    lead: 'ผสมหลายสินทรัพย์ในสัดส่วนที่ต้องการ แล้วดูว่าพอร์ตนี้ผ่านอดีตมาอย่างไร',
    form: pick('s', 'สินทรัพย์ในพอร์ต', '~WORLD:60,~BOND:25,~GOLD:15', 10, { quick: POP }) + '<div id="weights"></div>' + `<div class="tg">${num('i', 'เงินเริ่มต้น', '100,000', { unit: '฿', uid: 1, min: 0 })}${num('m', 'เติมทุกเดือน', '5,000', { unit: '฿', uid: 1, min: 0 })}</div>` + sel('rb', 'ปรับสมดุล', [['none', 'ไม่ปรับ'], ['quarter', 'ทุก 3 เดือน'], ['year', 'ทุกปี'], ['band', 'เมื่อสัดส่วนหลุดเป้า']], 'year', { wide: 1 }) + PERIOD('10') + CURR + more('ตัวเลือกเพิ่ม', num('bd', 'หลุดเป้าเกิน', 5, { unit: 'จุด', min: 1, max: 50 }) + num('fee', 'ค่าธรรมเนียมซื้อขาย', 0.2, { unit: '%', min: 0, max: 10 }) + TAX + num('dr', 'ผลตอบแทนไร้ความเสี่ยง', 1.5, { unit: '%', min: 0, max: 20 })),
    out: card('r-chart', 'เงินโตอย่างไร', '') + card('r-reb', 'ปรับสมดุลแบบไหนดี', 'พอร์ตเดียวกัน เงินเท่ากัน ต่างกันที่วิธีปรับสัดส่วน') + card('r-share', 'ใครแบกความเสี่ยงของพอร์ต', 'สินทรัพย์ที่ถือไม่มากอาจเป็นต้นเหตุส่วนใหญ่ของความเหวี่ยง') + card('r-drift', 'สัดส่วนเปลี่ยนไปอย่างไร', '') + card('r-year', 'ผลตอบแทนรายปี', ''),
    article: `<h2>ปรับสมดุลคืออะไร</h2>
<p>เมื่อเวลาผ่านไป สินทรัพย์ที่ขึ้นมากจะกินสัดส่วนใหญ่ขึ้นเอง พอร์ตที่ตั้งใจให้เสี่ยงปานกลางจึงอาจเสี่ยงสูงโดยไม่รู้ตัว การปรับสมดุลคือขายส่วนที่เกินไปซื้อส่วนที่ขาดให้กลับมาเท่าเป้า</p>
<p>เป้าหมายหลักคือคุมความเสี่ยง ไม่ใช่เพิ่มกำไร ในช่วงที่สินทรัพย์ตัวหนึ่งขึ้นยาว พอร์ตที่ไม่ปรับมักได้มากกว่า แต่จะลงแรงกว่าเมื่อตัวนั้นกลับทิศ</p>
<h2>ข้อควรระวัง</h2>
<p>การเลือกสัดส่วนโดยลองไปเรื่อยๆ จนได้ผลย้อนหลังสวยที่สุด มักได้พอร์ตที่เหมาะกับอดีตเท่านั้น ให้เริ่มจากเหตุผลก่อน แล้วใช้หน้านี้ดูว่าคุณทนช่วงที่แย่ที่สุดของพอร์ตนั้นได้หรือไม่</p>`,
  },
  {
    slug: 'goal', try: [['เก็บ 3 ล้าน', ''], ['ดาวน์บ้าน 5 แสนใน 4 ปี', 'g=500000&n=50000&y=4&r=3&v=4'], ['ล้านแรก ออมเดือนละ 8,000', 'q=y&g=1000000&n=0&m=8000'], ['ค่าเรียนลูก 15 ปี', 'g=2000000&n=0&y=15&r=5&v=9'], ['เงิน 1 ล้านในอีก 20 ปี', 'q=i&n=1000000&y=20&r=1'], ['ค่าเทอมแพงขึ้นปีละ 5%', 'q=i&n=100000&y=15&inf=5&r=4']], label: 'วางแผนเป้าหมาย', title: 'วางแผนออมเงินให้ถึงเป้า ต้องลงทุนเดือนละเท่าไร', group: 'วางแผนข้างหน้า',
    card: 'อยากมีเงินก้อนต้องออมเดือนละเท่าไร โอกาสถึงเป้าแค่ไหน และเงินวันนี้จะเหลือค่าเท่าไรเมื่อของแพงขึ้น',
    desc: 'คำนวณเงินออมต่อเดือน ระยะเวลา หรือผลตอบแทนที่ต้องใช้เพื่อให้ถึงเป้าหมาย รวมเงินเฟ้อ พร้อมจำลอง 1,000 เส้นทางเพื่อดูโอกาสถึงเป้า และคำนวณว่าเงินเฟ้อทำให้เงินวันนี้เหลือค่าเท่าไร',
    lead: 'บอกเป้าหมาย แล้วให้เครื่องมือหาตัวเลขที่ขาดให้',
    form: seg('q', 'อยากรู้อะไร', [['m', 'ต้องออมเดือนละเท่าไร'], ['y', 'ต้องใช้กี่ปี'], ['r', 'ต้องได้ผลตอบแทนเท่าไร'], ['e', 'จะมีเงินเท่าไร'], ['i', 'เงินวันนี้จะเหลือค่าเท่าไร']], 'm') + `<div class="tg">${num('g', 'เป้าหมาย', '3,000,000', { unit: '฿', min: 1, sl: [100000, 30000000, 100000] })}${num('n', 'มีอยู่แล้ว', '100,000', { unit: '฿', min: 0 })}${num('m', 'ออมเดือนละ', '10,000', { unit: '฿', min: 0, sl: [0, 100000, 500] })}${num('y', 'ระยะเวลา', 15, { unit: 'ปี', min: 1, max: 60, sl: [1, 40, 1] })}${num('r', 'ผลตอบแทนต่อปี', 6, { unit: '%', min: -20, max: 50, sl: [0, 15, 0.5] })}${num('v', 'ความผันผวนต่อปี', 12, { unit: '%', min: 0, max: 120 })}${num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: -5, max: 30, sl: [0, 10, 0.1] })}</div><div class="tgrp" id="g-sim">` + pick('h', 'หรือดึงสองค่านี้จากสถิติจริงของ', '', 1, { ph: 'เช่น S&P 500, PTT, ทองคำ' }) + more('ตัวเลือกเพิ่ม', num('st', 'ออมเพิ่มทุกปี', 3, { unit: '%', min: -20, max: 50 }) + sel('tv', 'เป้าหมายเป็น', [['real', 'ค่าเงินวันนี้'], ['nom', 'ตัวเลขตรงๆ ในอนาคต']], 'real')) + '</div>',
    out: card('r-chart', 'เส้นทางที่เป็นไปได้', 'พื้นที่เข้มคือครึ่งหนึ่งของเส้นทาง พื้นที่อ่อนคือ 8 ใน 10 เส้นทาง') + card('r-table', 'ถ้าเวลาหรือผลตอบแทนเปลี่ยน', 'เงินที่ต้องออมต่อเดือนในปีแรก') + card('r-power', 'กำลังซื้อของเงินก้อนนี้', 'คิดเป็นค่าเงินวันนี้') + card('r-idle', 'เงินที่เก็บไว้เฉยๆ เหลือค่าเท่าไร', ''),
    article: `<h2>ทำไมมีคำว่าโอกาส</h2>
<p>เครื่องคิดเลขทั่วไปสมมติว่าได้ผลตอบแทนเท่ากันทุกปี ตลาดจริงไม่เป็นอย่างนั้น หน้านี้จึงสุ่ม 1,000 เส้นทางจากผลตอบแทนและความผันผวนที่คุณใส่ แล้วนับว่ากี่เส้นทางถึงเป้า</p>
<p>แผนที่คำนวณได้พอดีเป้ามักมีโอกาสสำเร็จราวครึ่งเดียว ถ้าเป้าหมายสำคัญ เช่น ค่าเรียนลูก ควรออมเผื่อจนโอกาสสูงพอที่จะสบายใจ</p>
<h2>เป้าหมายเป็นค่าเงินวันนี้</h2>
<p>ของราคา 3 ล้านบาทวันนี้จะแพงขึ้นตามเงินเฟ้อ เครื่องมือจึงปรับเป้าให้สูงขึ้นตามเวลา ถ้าต้องการจำนวนเงินตรงๆ ให้เปลี่ยนในตัวเลือกเพิ่ม</p>
<h2>เงินเฟ้อของแต่ละคนไม่เท่ากัน</h2>
<p>ตัวเลขเงินเฟ้อที่ประกาศเป็นค่าเฉลี่ยของสินค้าหลายร้อยรายการ คนที่ใช้เงินกับค่าเรียนลูกหรือค่ารักษามักเจอราคาขึ้นเร็วกว่านั้น ลองใส่อัตราที่ตรงกับรายจ่ายหลักของคุณ</p>
<h2>ผลตอบแทนแท้จริง</h2>
<p>ได้ผลตอบแทน 5% ในปีที่ของแพงขึ้น 3% แปลว่ารวยขึ้นจริงราว 2% เท่านั้น เป้าหมายระยะยาวอย่างเกษียณจึงควรคิดเป็นค่าเงินวันนี้เสมอ หน้า<a href="/tools/retire">เกษียณ</a>คิดให้แล้ว</p>`,
  },
  {
    slug: 'retire', try: [['มี 8 ล้าน ใช้ 30,000', ''], ['มี 5 ล้าน ใช้ 20,000', 'n=5000000&m=20000'], ['มีบำนาญเดือนละ 15,000', 'pn=15000&n=4000000'], ['เกษียณเร็ว ใช้ 45 ปี', 'n=15000000&m=40000&y=45']], label: 'เกษียณและถอนเงิน', title: 'เงินเกษียณพอใช้กี่ปี ถอนได้เดือนละเท่าไร', group: 'วางแผนข้างหน้า',
    card: 'มีเงินก้อนเท่านี้ ใช้เดือนละเท่านี้ จะอยู่ได้กี่ปี และถอนได้มากสุดเท่าไรโดยยังมีโอกาสพอใช้สูง',
    desc: 'จำลองเงินเกษียณ 1,000 เส้นทาง ดูโอกาสที่เงินจะพอใช้ตลอดชีวิต คำนวณเงินที่ถอนได้ต่อเดือน รวมเงินเฟ้อ เงินบำนาญ และความผันผวนของพอร์ต',
    lead: 'ดูว่าเงินที่มีจะพอใช้หรือไม่ เมื่อตลาดขึ้นลงและของแพงขึ้นทุกปี',
    form: `<div class="tg">${num('n', 'เงินที่มีตอนเกษียณ', '8,000,000', { unit: '฿', min: 1, sl: [500000, 50000000, 100000] })}${num('m', 'ใช้เดือนละ (ค่าเงินวันแรก)', '30,000', { unit: '฿', min: 0, sl: [5000, 200000, 1000] })}${num('pn', 'รายได้อื่นต่อเดือน เช่น บำนาญ', 0, { unit: '฿', min: 0 })}${num('y', 'ต้องใช้นาน', 30, { unit: 'ปี', min: 1, max: 60, sl: [5, 50, 1] })}${num('r', 'ผลตอบแทนพอร์ตต่อปี', 5, { unit: '%', min: -10, max: 30 })}${num('v', 'ความผันผวนต่อปี', 10, { unit: '%', min: 0, max: 80 })}${num('inf', 'เงินเฟ้อต่อปี', 2, { unit: '%', min: 0, max: 20 })}${num('c', 'อยากมั่นใจอย่างน้อย', 90, { unit: '%', min: 50, max: 99 })}</div>`,
    out: card('r-chart', 'เงินที่เหลือในแต่ละปี', 'พื้นที่เข้มคือครึ่งหนึ่งของเส้นทาง พื้นที่อ่อนคือ 8 ใน 10 เส้นทาง') + card('r-table', 'โอกาสที่เงินจะพอ', 'เปลี่ยนเงินที่ใช้และผลตอบแทนของพอร์ต'),
    article: `<h2>ลำดับปีมีผลมากกว่าค่าเฉลี่ย</h2>
<p>คนสองคนได้ผลตอบแทนเฉลี่ยเท่ากัน แต่คนที่เจอตลาดลงหนักในช่วงปีแรกๆ อาจเงินหมดก่อน เพราะต้องขายหุ้นราคาต่ำมาใช้ แล้วเหลือเงินน้อยลงตอนตลาดฟื้น การคิดด้วยค่าเฉลี่ยอย่างเดียวจึงมองไม่เห็นความเสี่ยงนี้</p>
<h2>กฎ 4% ใช้ได้แค่ไหน</h2>
<p>กฎนี้มาจากงานของ William Bengen ในปี 1994 ซึ่งใช้ข้อมูลตลาดสหรัฐกับระยะเวลา 30 ปี ผลตอบแทน เงินเฟ้อ และภาษีของคุณอาจต่างออกไป ให้ใช้เป็นจุดเริ่มต้น แล้วปรับตัวเลขในหน้านี้ให้ตรงกับชีวิตจริง</p>
<p>ในชีวิตจริงคนมักลดรายจ่ายได้เมื่อตลาดแย่ ซึ่งช่วยให้เงินอยู่ได้นานกว่าผลจำลองนี้ที่ใช้เงินเพิ่มตามเงินเฟ้อทุกปีไม่ว่าเกิดอะไรขึ้น</p>
<p>กองทุนที่ออกแบบมาเพื่อเกษียณและลดหย่อนภาษีได้ ดูได้ที่<a href="/funds/rmf">กองทุน RMF</a></p>`,
  },
  {
    slug: 'dividend', try: [['PTT ADVANC KO', ''], ['ธนาคารไทย', 's=TISCO:500,SCB:300,KTB:2000'], ['หุ้นสหรัฐ', 's=KO:50,JNJ:30,PG:30,O:50']], label: 'วางแผนเงินปันผล', title: 'คำนวณเงินปันผลหลังภาษี รายเดือน และเครดิตภาษีเงินปันผล', group: 'วางแผนข้างหน้า',
    card: 'ใส่หุ้นที่ถือแล้วเห็นว่าปันผลเข้าเดือนไหน หลังภาษีเหลือเท่าไร และต้องมีเงินลงทุนเท่าไรจึงได้ตามเป้า',
    desc: 'คำนวณเงินปันผลหลังหักภาษีของหุ้นไทยและหุ้นสหรัฐในพอร์ต ดูเดือนที่ได้ปันผล เงินลงทุนที่ต้องมีเพื่อให้ได้ตามเป้า และความคุ้มของเครดิตภาษีเงินปันผล',
    lead: 'รวมปันผล 12 เดือนล่าสุดของหุ้นที่คุณถือ แล้วดูว่าใกล้เป้ารายได้แค่ไหน',
    form: pick('s', 'หุ้นที่ถือ', 'PTT:1000,ADVANC:200,KO:20', 15, { only: 'stock', quick: [['SCB', 'SCB'], ['TISCO', 'TISCO'], ['CPALL', 'CPALL'], ['JNJ', 'JNJ'], ['O', 'O']] }) + '<div id="weights"></div>' + `<div class="tg">${num('g', 'อยากได้ปันผลเดือนละ', '10,000', { unit: '฿', min: 0 })}</div>` + more('ตัวเลือกเพิ่ม', TAX),
    out: card('r-chart', 'ปันผลเข้าเดือนไหน', 'นับตามเดือนที่ขึ้นเครื่องหมาย XD ใน 12 เดือนล่าสุด เงินเข้าบัญชีจริงมักช้ากว่านั้นหลายสัปดาห์') + card('r-table', 'รายตัว', '') + card('r-credit', 'ยื่นภาษีรวมคุ้มกว่าไหม', 'เฉพาะปันผลหุ้นไทย เทียบให้หัก 10% แล้วจบ กับนำมายื่นรวมเพื่อใช้เครดิตภาษีเงินปันผล', `<div class="tg">${sel('mg', 'ขั้นภาษีสูงสุดของคุณ', [['0', '0%'], ['5', '5%'], ['10', '10%'], ['15', '15%'], ['20', '20%'], ['25', '25%'], ['30', '30%'], ['35', '35%']], '10')}${num('ct', 'บริษัทเสียภาษีนิติบุคคล', 20, { unit: '%', min: 0, max: 40 })}</div><div class="slot"></div>`),
    article: `<h2>ปันผลปีหน้าอาจไม่เท่าเดิม</h2>
<p>ตัวเลขในหน้านี้มาจากปันผลที่จ่ายไปแล้วใน 12 เดือนล่าสุด บริษัทอาจเพิ่ม ลด หรืองดจ่ายได้ หุ้นที่อัตราปันผลสูงผิดปกติมักเกิดจากราคาที่ลงแรงหรือปันผลพิเศษครั้งเดียว อ่านต่อได้ที่<a href="/info/dividend-yield">อัตราปันผลคืออะไร</a></p>
<h2>เครดิตภาษีเงินปันผล</h2>
<p>บริษัทเสียภาษีกำไรไปแล้วรอบหนึ่งก่อนจ่ายปันผล กฎหมายไทยจึงให้ผู้ถือหุ้นที่เลือกนำปันผลมายื่นรวมกับรายได้อื่นได้เครดิตส่วนนั้นคืน ถ้าขั้นภาษีของคุณต่ำกว่าที่บริษัทเสีย การยื่นรวมมักได้เงินมากกว่า</p>
<p>ผลในหน้านี้เป็นการประมาณ โดยถือว่าปันผลทั้งก้อนอยู่ในขั้นภาษีเดียวและได้เครดิตครบ ปันผลจากกิจการที่ได้รับยกเว้นภาษีอาจไม่มีเครดิต และถ้าเลือกยื่นรวมต้องยื่นปันผลที่เข้าเงื่อนไขทุกตัว ควรตรวจกับหนังสือรับรองหักภาษีและกรมสรรพากรก่อนยื่นจริง</p>
<p>อยากได้ปันผลจากหุ้นต่างประเทศโดยไม่ต้องเปิดบัญชีหุ้นนอก ดูยอดที่แต่ละกองจ่ายจริงได้ที่<a href="/funds/foreign-dividend">กองหุ้นนอกปันผล</a></p>`,
  },
  {
    slug: 'expect', try: [['ANT รายได้ต้องโตเท่าไร', 's=ANT'], ['NVDA', 's=NVDA'], ['TSLA', 's=TSLA'], ['CPALL', 's=CPALL']], label: 'ราคานี้คาดหวังอะไร', title: 'ราคาหุ้นตอนนี้ต้องการกำไรโตปีละเท่าไร', group: 'ก่อนซื้อหุ้น',
    card: 'กลับคำถามจากหุ้นนี้ควรราคาเท่าไร เป็นราคานี้ต้องเชื่อว่ากำไรจะโตแค่ไหน แล้วเทียบกับที่บริษัทเคยทำได้',
    desc: 'คำนวณว่าราคาหุ้นปัจจุบันคาดหวังให้กำไรโตปีละกี่เปอร์เซ็นต์ เทียบกับรายได้ที่เคยโตจริง พร้อมตารางผลตอบแทนตามกำไรและ P/E ในอนาคต',
    lead: 'แทนที่จะเดาราคาที่เหมาะสม ให้ดูว่าต้องเชื่ออะไรถึงจะซื้อที่ราคานี้',
    form: pick('s', 'หุ้น', 'AAPL', 1, { only: 'stock', quick: [['ANT', 'ANT'], ['NVDA', 'NVDA'], ['TSLA', 'TSLA'], ['PTT', 'PTT'], ['CPALL', 'CPALL']] }) + seg('md', 'คิดจาก', [['eps', 'กำไร'], ['rev', 'รายได้ (ยังไม่มีกำไร)']], 'eps') + `<div class="tg">${num('px', 'ราคา', '', { min: 0 })}${num('eps', 'กำไรต่อหุ้น 12 เดือน', '')}${num('d', 'ปันผลต่อหุ้น 12 เดือน', '', { min: 0 })}${num('pe', 'P/E ตอนขาย', '', { unit: 'เท่า', min: 0 })}${num('rps', 'รายได้ต่อหุ้น 12 เดือน', '', { min: 0 })}${num('mg', 'กำไรต่อรายได้ในปีที่ขาย', 20, { unit: '%', min: 0.1, max: 90 })}${num('xp', 'P/E ตอนขาย', 25, { unit: 'เท่า', min: 0.1 })}${num('r', 'ผลตอบแทนที่อยากได้ต่อปี', 10, { unit: '%', min: -20, max: 60, sl: [0, 30, 1] })}${num('y', 'ถือกี่ปี', 5, { unit: 'ปี', min: 1, max: 20, sl: [1, 15, 1] })}</div>`,
    out: card('r-table', 'ผลตอบแทนต่อปีในแต่ละกรณี', '') + card('r-chart', 'สิ่งที่ราคานี้ต้องการ', ''),
    article: `<h2>ใช้อย่างไร</h2>
<p>เลือกหุ้นแล้วระบบจะเติมราคา กำไร และปันผลจากรายงานในเว็บให้ จากนั้นดูว่ากำไรต้องโตปีละเท่าไรจึงได้ผลตอบแทนที่คุณอยากได้ ถ้าต้องโต 25% ต่อปีติดกัน 5 ปี แต่บริษัทเคยโตเพียง 8% ราคานี้คาดหวังไว้สูงมาก</p>
<p><b>P/E ตอนขาย</b>มีผลพอๆ กับกำไร หุ้นที่ P/E ลดจาก 40 เหลือ 20 เท่า ต้องให้กำไรโตเท่าตัวเพื่อให้ราคาอยู่ที่เดิม ค่าเริ่มต้นใช้ P/E ปัจจุบัน ลองลดลงเพื่อดูกรณีที่ตลาดให้ค่าน้อยลง</p>
<p>บริษัทที่ยังไม่มีกำไรให้เลือกคิดจากรายได้ แล้วใส่อัตรากำไรและ P/E ที่คาดในปีที่ขาย หุ้นวัฏจักรที่กำไรกำลังอยู่จุดสูงสุดหรือต่ำสุดควรใส่กำไรระดับปกติแทน อ่านวิธีที่รายงานใช้ได้ที่<a href="/info/method">วิธีประเมินมูลค่า</a></p>`,
  },
  {
    slug: 'position', try: [['ซื้อเพิ่มตอนราคาลง', ''], ['ติดดอยอยู่ 40%', 'md=avg&q=2000&av=50&ap=30&aq=2000&tg=38'], ['ซื้อหุ้นสหรัฐทีละหุ้น', 'md=size&cp=200000&en=5000&sl=4500&tp=6500&lt=1'], ['ขาย 1,000 หุ้น', 'md=net'], ['ซื้อเล็ก มีขั้นต่ำ 50 บาท', 'md=net&q=100&bp=20&sp=21&mn=50'], ['ได้ปันผลระหว่างถือ', 'md=net&dv=1500&sp=31']], label: 'ต้นทุนและกำไรหุ้น', title: 'คำนวณถัวเฉลี่ยหุ้น จำนวนที่ควรซื้อ และกำไรหลังค่าคอม', group: 'ก่อนซื้อหุ้น',
    card: 'ซื้อเพิ่มแล้วต้นทุนเหลือเท่าไร ควรซื้อกี่หุ้น และขายแล้วเหลือกำไรจริงเท่าไรหลังค่าคอม',
    desc: 'คำนวณต้นทุนเฉลี่ยหลังซื้อหุ้นเพิ่ม จุดคุ้มทุนรวมค่าธรรมเนียม จำนวนที่ต้องซื้อให้ถึงต้นทุนเป้าหมาย ขนาดการซื้อที่เหมาะกับความเสี่ยงที่รับได้ และกำไรสุทธิหลังค่านายหน้าขั้นต่ำ ภาษีมูลค่าเพิ่ม และปันผล',
    lead: 'เช็กต้นทุน จำนวนที่ควรซื้อ และกำไรหลังค่าใช้จ่าย ก่อนกดซื้อหรือขาย',
    form: seg('md', 'อยากรู้อะไร', [['avg', 'ซื้อเพิ่มแล้วต้นทุนเหลือเท่าไร'], ['size', 'ควรซื้อกี่หุ้น'], ['net', 'ขายแล้วกำไรจริงเท่าไร']], 'avg') + `<div class="tg">${num('q', 'ถืออยู่', '1,000', { unit: 'หุ้น', min: 0 })}${num('av', 'ต้นทุนเฉลี่ย', 40, { min: 0 })}${num('ap', 'ราคาที่จะซื้อเพิ่ม', 30, { min: 0 })}${num('aq', 'ซื้อเพิ่ม', '1,000', { unit: 'หุ้น', min: 0 })}${num('tg', 'อยากให้ต้นทุนเหลือ', 34, { min: 0 })}${num('cp', 'เงินลงทุนทั้งหมด', '500,000', { min: 0 })}${num('rk', 'ยอมขาดทุนต่อครั้ง', 1, { unit: '%', min: 0.01, max: 100 })}${num('en', 'ราคาซื้อ', 30, { min: 0 })}${num('sl', 'ราคาที่จะตัดขาดทุน', 27, { min: 0 })}${num('tp', 'ราคาเป้าหมาย', 39, { min: 0 })}${num('mx', 'ถือตัวเดียวไม่เกิน', 20, { unit: '%', min: 1, max: 100 })}${num('lt', 'ซื้อครั้งละ', 100, { unit: 'หุ้น', min: 0.0001 })}${num('fee', 'ค่าธรรมเนียมต่อครั้ง', 0.2, { unit: '%', min: 0, max: 10 })}${num('bp', 'ราคาซื้อ', 30, { min: 0.0001 })}${num('sp', 'ราคาขาย', 33, { min: 0 })}${num('dv', 'ปันผลที่ได้รับสุทธิ', 0, { min: 0 })}${num('fe', 'ค่านายหน้าและค่าธรรมเนียม', 0.16, { unit: '%', min: 0, max: 10 })}${num('mn', 'ขั้นต่ำต่อครั้ง', 0, { min: 0 })}${num('vt', 'ภาษีมูลค่าเพิ่ม', 7, { unit: '%', min: 0, max: 30 })}</div>`,
    out: card('r-avg', 'ผลของการถัวเฉลี่ย', '') + card('r-size', 'ควรซื้อเท่าไร', '') + card('r-chart', 'ซื้อเพิ่มมากขึ้น ต้นทุนลดลงแค่ไหน', '') + card('r-table', 'รายละเอียด', '') + card('r-goal', 'อยากได้กำไรเท่านี้ ต้องขายที่ราคาไหน', '') + card('r-small', 'ซื้อเล็กเสียค่าใช้จ่ายกี่เปอร์เซ็นต์', ''),
    article: `<h2>ถัวเฉลี่ยไม่ได้ทำให้ขาดทุนหาย</h2>
<p>ต้นทุนต่อหุ้นที่ลดลงดูเหมือนดีขึ้น แต่เงินที่เสี่ยงอยู่ในหุ้นตัวเดียวเพิ่มขึ้นด้วย คำถามที่สำคัญกว่าคือ ถ้าวันนี้ยังไม่มีหุ้นตัวนี้ คุณจะซื้อที่ราคานี้หรือไม่ ถ้าไม่ การถัวเฉลี่ยก็ไม่ใช่คำตอบ</p>
<h2>คิดจากขาดทุนก่อนกำไร</h2>
<p>วิธีคิดขนาดการซื้อเริ่มจากเงินที่ยอมเสียได้ หารด้วยขาดทุนต่อหุ้นถ้าราคาลงถึงจุดตัดขาดทุน หุ้นที่ต้องเผื่อห่างจึงควรซื้อน้อยลงโดยอัตโนมัติ ราคาจริงอาจเปิดกระโดดต่ำกว่าจุดที่ตั้งไว้ ขาดทุนจริงจึงอาจมากกว่าที่คำนวณ</p>
<h2>ค่านายหน้าขั้นต่ำสำคัญกว่าอัตรา</h2>
<p>ซื้อหุ้น 2,000 บาทแล้วเสียขั้นต่ำ 50 บาท เท่ากับเสีย 2.5% ตั้งแต่กดซื้อ และเสียอีกครั้งตอนขาย คนที่ทยอยซื้อทีละน้อยจึงควรเลือกบัญชีที่ไม่มีขั้นต่ำ หรือรวมเงินซื้อให้ก้อนใหญ่ขึ้น</p>
<h2>ใส่ตัวเลขของบัญชีคุณ</h2>
<p>อัตราที่ตั้งไว้เป็นตัวอย่าง ดูอัตราจริงได้จากใบยืนยันการซื้อขายของโบรกเกอร์ หุ้นต่างประเทศมีส่วนต่างค่าเงินตอนแลกไปและกลับเพิ่มด้วย ให้บวกรวมในช่องค่านายหน้า ราคาที่คำนวณได้อาจต้องปัดขึ้นตามช่วงราคาของตลาด</p>`,
  },
  ...require('./loan-tools.js')({ num, sel, seg, more, card, esc }, RATES),
  ...require('./money-tools.js')({ num, sel, seg, more, card, esc, pick }, RULES, JEPQ),
].map((t) => ({ ...t, href: '/tools/' + t.slug }));
// เครื่องมือที่รวมเข้าหน้าอื่นแล้ว: src/worker.js ส่งต่อที่อยู่เดิมพร้อม ?from=<ชื่อเดิม> และ ui.js (adopt) แปลงค่าในลิงก์เดิม
const MOVED = { fee: 'fundcompare', trade: 'position', inflation: 'goal' };
// ลิงก์ท้ายหน้าอื่นทั้งเว็บ: เฉพาะตัวหลัก ครบทุกตัวอยู่ที่ /tools
const NAV = ['dca', 'compare', 'expect', 'home', 'refinance', 'car', 'tax', 'budget', 'goal', 'retire', 'dividend'].map((s) => TOOLS.find((t) => t.slug === s));
const GROUPS = [['ย้อนดูอดีต', 'g1', 'ใช้ราคาจริงย้อนหลัง รวมปันผลและค่าเงิน'], ['ก่อนซื้อหุ้น', 'g4', 'เช็กราคาและจำนวนก่อนกดซื้อ'], ['บ้าน รถ และหนี้', 'g3', 'ค่างวด ดอกเบี้ย และทางเลือกที่เสียน้อยที่สุด'], ['เงินรายเดือนและเงินออม', 'g5', 'งบ เงินสำรอง เงินฝาก และความคุ้มครอง'], ['วางแผนข้างหน้า', 'g2', 'ออม เกษียณ และผลของเวลา']];
const toneOf = (t) => GROUPS.find((g) => g[0] === t.group)[1];
const icon = (t, n) => ART.icon('tools', t.slug, n);

const HIST = new Set(['dca', 'compare', 'portfolio', 'dividend']);
const LIMITS = `<h2>ข้อมูลและข้อจำกัด</h2>
<ul><li>ใช้ราคาปิดรายสัปดาห์จาก Yahoo Finance ปรับการแตกพาร์แล้ว ปันผลนับในสัปดาห์ที่ขึ้นเครื่องหมาย XD ซื้อได้เศษหุ้น</li><li>ค่าเงินใช้อัตราของสัปดาห์นั้น มีข้อมูลตั้งแต่ปลายปี 2546 การเทียบข้ามสกุลจึงย้อนได้ไม่เกินนั้น</li><li>ไม่รวมสิทธิจองซื้อหุ้นเพิ่มทุนและหุ้นที่ได้จากการแยกบริษัท ข้อมูลหุ้นไทยเก่าบางช่วงอาจขาดปันผลบางครั้ง</li><li>หุ้นที่เลือกได้คือหุ้นที่ยังซื้อขายอยู่วันนี้ บริษัทที่ล้มหายไปไม่อยู่ในรายการ ผลย้อนหลังโดยรวมจึงดูดีกว่าความจริง</li><li>ภาษีปันผล 15% ใช้กับบริษัทสหรัฐ หุ้นบริษัทต่างชาติที่ซื้อขายในสหรัฐ (ADR) อาจถูกหักอัตราอื่น ดูอัตราจากรายการปันผลของโบรกเกอร์แล้วแก้ในช่องภาษีปันผลหุ้นสหรัฐ</li><li>ภาษี ค่าธรรมเนียม ดอกเบี้ย และเงินเฟ้อเป็นค่าสมมติที่แก้ได้</li></ul>`;
const FORWARD = '<h2>ข้อจำกัด</h2>\n<p>ผลขึ้นกับตัวเลขที่ใส่ทั้งหมด ไม่รวมภาษีและค่าธรรมเนียมเว้นแต่มีช่องให้กรอก การจำลองถือว่าผลตอบแทนแต่ละเดือนไม่ขึ้นต่อกัน ตลาดจริงมีช่วงวิกฤตที่รุนแรงกว่านี้ได้</p>';
const NOTE = '<p>ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย ผลในอดีตไม่ได้รับประกันอนาคต</p>\n<p>ตัวเลขที่กรอกคำนวณในเบราว์เซอร์ของคุณ เราไม่บันทึกไว้ เว้นแต่คุณกด "เก็บแผนนี้" แผนจะอยู่ในเครื่องของคุณ และถ้าซิงก์ด้วย Passkey หรือรหัส sync จะถูกเข้ารหัสแล้วส่งไปเก็บบนเซิร์ฟเวอร์ด้วย ตัวเลขอยู่ในลิงก์ของหน้านี้ด้วย คนที่ได้ลิงก์จึงเห็น อ่านเพิ่มที่ <a href="/info/privacy">นโยบายความเป็นส่วนตัว</a></p>';

const tcard = (t) => `<li><a class="${toneOf(t)}" href="${t.href}"><i>${icon(t, 72)}</i><span><b>${t.label}</b>${t.card}</span></a></li>`;
const FWD = new Set(['goal', 'retire']);
const articleOf = (t) => TN.render(t.slug, `${t.article}\n${HIST.has(t.slug) ? LIMITS : FWD.has(t.slug) ? FORWARD : ''}`, HIST.has(t.slug) ? '*hist' : FWD.has(t.slug) ? '*forward' : null);
function toolPage(t, asset, assets) {
  const mates = TOOLS.filter((x) => x.group === t.group), others = [...mates.filter((x) => x !== t), ...TOOLS.filter((x) => x.group !== t.group)].slice(0, 6);
  return {
    href: t.href, label: t.label, title: t.title, h1: t.label, desc: t.desc, lead: esc(t.lead), type: 'WebPage', parents: [HUB], style: CSS, ...ART.headIcon('tools', t.slug),
    ld: (origin) => ({ mainEntity: { '@type': 'WebApplication', name: t.title, url: origin + t.href, applicationCategory: 'FinanceApplication', operatingSystem: 'Web', inLanguage: 'th', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'THB' } } }),
    body: `    <nav class="tnav" aria-label="เครื่องมือในกลุ่มเดียวกัน">${mates.map((x) => `<a href="${x.href}"${x === t ? ' aria-current="page"' : ''}>${icon(x, 28)}${x.label}</a>`).join('')}<a href="/tools">ทั้งหมด</a></nav>
    <div class="gt ${toneOf(t)}" id="gt" data-tool="${t.slug}">
      <div class="ttry" role="group" aria-label="ตัวอย่าง"><span>ลองตัวอย่าง</span>${t.try.map(([n, q]) => `<button type="button" data-try="${esc(q)}">${n}</button>`).join('')}</div>
      <form class="tform" id="tform" autocomplete="off" aria-label="ตั้งค่า">${t.form}<div class="tact"><button type="button" id="save" data-n="${esc(t.label)}">เก็บแผนนี้</button><button type="button" id="share">คัดลอกลิงก์ผลนี้</button><button type="button" id="reset">เริ่มใหม่</button><a id="plans" href="/all/my#plans" hidden>ดูแผนที่เก็บไว้</a></div></form>
      <div class="tout"><div class="thead" id="head" role="status" aria-live="polite"><p>กำลังเตรียมข้อมูล</p></div><noscript><p class="terr">หน้านี้ต้องเปิด JavaScript จึงคำนวณได้</p></noscript>${t.out}</div>
      <button type="button" class="tbarm" id="tgo"><b id="tbarm"><span></span></b><i>ดูผล</i></button>
    </div>
    <article class="doc tdoc">
${articleOf(t)}
<div class="tnote">${NOTE}</div>
    </article>
    <section class="gsec"><h2>เครื่องมืออื่น</h2>
    <ul class="tcs">${others.map(tcard).join('')}</ul></section>
    <script>window.__GT_ASSETS__=${JSON.stringify(assets).replace(/</g, '\\u003c')}${t.rates || t.rules ? `;window.__GT_RATES__=${JSON.stringify(t.slug === 'jepq' ? { ...RULES, jepq: JEPQ } : t.slug === 'dr' ? { ...RULES, dr: DRS } : t.rules ? RULES : RATES).replace(/</g, '\\u003c')}` : ''}</script>
    <script src="/${asset}" defer></script>`,
  };
}
const PICKS = [['ANT เทียบ NVDA และ S&amp;P 500', '/tools/compare?s=ANT,NVDA,MSFT,~SPX&amp;p=max'], ['ผ่อนบ้าน 3 ล้าน', '/tools/home'], ['DCA บิตคอยน์ 5 ปี', '/tools/dca?s=~BTC,~SPX,~GOLD&amp;f=week&amp;m=1000&amp;p=5'], ['ANT รายได้ต้องโตเท่าไร', '/tools/expect?s=ANT'], ['ปลดหนี้บัตรเครดิต', '/tools/debt'], ['ภาษีเงินเดือน 50,000', '/tools/tax'], ['เกษียณมี 8 ล้านพอไหม', '/tools/retire']];
// หน้าที่ไม่ใช่เครื่องคิดเลขแต่ใช้ก่อนซื้อหุ้นเหมือนกัน (อยู่ใน /all/)
const LIST_TOOLS = [
  { ...require('./screener-page.js').PAGE, group: 'ก่อนซื้อหุ้น', ic: 'step-analyse', card: 'ตั้ง MOS P/E ปันผล ROE หรือธุรกิจที่ต้องการ แล้วดูว่าหุ้นตัวไหนตรงบ้าง' },
  { ...require('./versus-page.js').PAGE, group: 'ก่อนซื้อหุ้น', ic: 'step-compare', card: 'วางหุ้น 2 ถึง 4 ตัวข้างกัน ดูราคา มูลค่าเหมาะสม P/E ปันผล การเติบโต และหนี้' },
];
function hubPage() {
  return {
    ...HUB, h1: HUB.label, title: 'เครื่องมือทางการเงิน จำลอง DCA ผ่อนบ้าน ผ่อนรถ และวางแผนเกษียณ', style: CSS, ...ART.headHero(ART.src('tools', 'hero'), 534),
    desc: `เครื่องมือการเงินฟรี ${TOOLS.length} ตัว จำลอง DCA เปรียบเทียบหุ้น บิตคอยน์ ทองคำ คำนวณผ่อนบ้าน รีไฟแนนซ์ ผ่อนรถ ปลดหนี้ ภาษีเงินได้ เงินฝาก และวางแผนเกษียณ`,
    lead: `${TOOLS.length} เครื่องมือสำหรับลงทุน ผ่อนบ้าน ผ่อนรถ และวางแผนเงิน ปรับตัวเลขแล้วเห็นผลทันที ส่งลิงก์ผลให้คนอื่นเปิดต่อได้`,
    body: `    <div class="ttry thub"><span>ลองเลย</span>${PICKS.map(([n, h]) => `<a rel="nofollow" href="${h}">${n}</a>`).join('')}</div>\n` + GROUPS.map(([g, c, d]) => `    <section class="gsec"><h2>${g}</h2><p>${d}</p>
    <ul class="tcs">${TOOLS.filter((t) => t.group === g).map(tcard).join('')}${LIST_TOOLS.filter((t) => t.group === g).map((t) => `<li><a class="${toneOf(t)}" href="${t.href}"><i>${ART.icon('site', t.ic, 72)}</i><span><b>${t.label}</b>${t.card}</span></a></li>`).join('')}</ul></section>`).join('\n') + `\n    <p class="rnote">ข้อมูลเพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อ ขาย หรือกู้ ผลในอดีตไม่ได้รับประกันอนาคต</p>`,
  };
}
// ข้อมูลหุ้นสำหรับช่องค้นหาและค่าเริ่มต้นของหน้า /tools/expect: [ชื่อย่อ, ชื่อ, ตลาด, ราคา, P/E, ปันผล%, รายได้โตต่อปี%, มูลค่าเหมาะสม, รายได้ต่อหุ้น (เฉพาะหุ้นที่ไม่มี P/E)]
const r4 = (v) => (typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(5)) : null);
// รายได้ต่อหุ้นใช้เมื่อไม่มี P/E เท่านั้น · ข้ามเมื่องบเป็นคนละสกุลกับราคา หรือ P/S หลุดช่วง 0.1 ถึง 100 (หน่วยในงบมักผิด)
const rpsOf = (r, m, q, f) => { if (m.pe > 0 || !f || !(f.shares > 0 && f.revenue > 0 && q.price > 0)) return null; const v = f.revenue / f.shares, ps = q.price / v; return ps >= 0.1 && ps <= 100 ? r4(v) : null; };
const stockData = (reports, shortName, fundOf = () => null) => reports.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : 1)).map((r) => { const m = r.metrics || {}, q = r.quote || {}; return [r.symbol, shortName(r), m.market === 'TH' ? 'TH' : 'US', r4(q.price), r4(m.pe), r4(m.dividendYield), r4(r.growth), r.deal ? null : r4(q.fairValue), rpsOf(r, m, q, fundOf(r.symbol))].slice(0, m.pe > 0 ? 8 : 9); });
// ลิงก์จากหน้ารายงาน — nofollow: ทุกลิงก์คือหน้าเดิมที่เปลี่ยนแค่ค่าเริ่มต้น ไม่ให้ Google ไล่เก็บซ้ำพันหน้า
// ท้ายรายงานหุ้น: การ์ดเครื่องมือที่ใส่หุ้นตัวนั้นให้แล้ว (สไตล์ .rtool อยู่ใน build.js)
const reportLinks = (sym, peers) => {
  const s = encodeURIComponent(sym), S = esc(sym);
  const card = (ic, href, name, sub) => `<a rel="nofollow" href="${href}">${ART.icon('tools', ic, 52)}<span><b>${name}</b><small>${sub}</small></span></a>`;
  return `<h2>ลองคำนวณต่อกับ ${S}</h2><div class="rtool">` +
    card('dca', `/tools/dca?s=${s}`, 'จำลอง DCA', `ถ้าซื้อ ${S} ทุกเดือน วันนี้จะมีเงินเท่าไร`) +
    card('compare', `/tools/compare?s=${[sym, ...peers].map(encodeURIComponent).join(',')}`, 'เทียบผลตอบแทน', peers.length ? `${S} กับ ${peers.map(esc).join(' ')}` : `${S} กับหุ้นหรือดัชนีที่คุณเลือก`) +
    card('expect', `/tools/expect?s=${s}`, 'ราคานี้คาดหวังอะไร', 'กำไรต้องโตแค่ไหนจึงคุ้มกับราคาตอนนี้') +
    card('stockfund', `/tools/stockfund?s=${s}`, 'หุ้น vs กองทุน', `ซื้อ ${S} เอง หรือลงทุนผ่านกองทุน`) + '</div>';
};

const CSS = `
  .gt{display:grid;grid-template-columns:minmax(300px,360px) minmax(0,1fr);gap:20px;margin-top:22px;align-items:start}
  .tform,.tcard,.gt .thead{background:var(--card);border-radius:18px;box-shadow:var(--shadow)}
  .tform{padding:20px;display:grid;gap:16px;font-size:14px;line-height:1.45}
  .tform>*{min-width:0}.tgrp{display:grid;gap:16px}.tgrp>*{min-width:0}#r-tax ul{margin:4px 0 14px;padding-left:20px}#r-tax li{margin:4px 0}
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
  .tseg input:checked+span{background:#1557b0;border-color:#1557b0;color:#fff}
  .tseg input:focus-visible+span{outline:2px solid #1557b0;outline-offset:2px}
  .tpick{position:relative}
  .tpick>label{display:block}
  .tchips{display:flex;flex-wrap:wrap;gap:6px}
  .tchips:not(:empty){margin-bottom:8px}
  .tchips span{display:inline-flex;align-items:center;gap:6px;padding:0 0 0 12px;border-radius:99px;background:var(--bg);color:var(--ink);font-weight:600;max-width:100%}
  .tchips span::before{content:"";flex:none;width:10px;height:10px;border-radius:50%;background:var(--c,#1557b0)}
  .tchips .mk::before{content:none}.tchips .mk b{color:var(--c)}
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
  .tact #save{background:#1557b0;border-color:#1557b0;color:#fff;font-weight:600}.tact a{display:inline-flex;align-items:center;min-height:42px;padding:0 6px;font-size:14px;font-weight:600;color:#1557b0}.tact a[hidden]{display:none}
  .tact #save:hover{background:#0f4590}.tact #share:hover,.tact #reset:hover,.tpre button:hover,.tbtn:hover{border-color:#8a94a3}
  .tbtn[aria-pressed=true]{background:#1557b0;border-color:#1557b0;color:#fff}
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
  .vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .tsc{position:relative;overflow-x:auto;margin:0 -24px;padding:0 24px}
  .tt2{width:100%;border-collapse:collapse;font-size:14.5px;font-variant-numeric:tabular-nums}
  .tt2 th,.tt2 td{padding:9px 10px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap}
  .tt2 th:first-child,.tt2 td:first-child{text-align:left;padding-left:0;white-space:normal;min-width:118px;color:var(--ink);font-weight:600}
  #r-plan .tt2 th:first-child,#r-plan .tt2 td:first-child{min-width:74px}
  .tt2 thead th{font-size:13px;font-weight:600;color:var(--muted);vertical-align:bottom}
  .tt2 th button{all:unset;cursor:pointer}.tt2 th button:hover{color:#1557b0}
  .tt2 th[aria-sort=descending] button::after{content:" ▼";font-size:10px}.tt2 th[aria-sort=ascending] button::after{content:" ▲";font-size:10px}
  .tt2 i.d{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px}
  .tt2 .h{border:2px solid var(--card);border-radius:8px;color:var(--ink)}
  .gt .up{color:#137333}.gt .dn{color:#b3261e}
  .tbody>p,.slot>p{margin-top:10px;max-width:72ch}
  ${ART.FIG_CSS}${TN.CSS}  .doc .tduo{display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:none;padding:0;list-style:none}.tduo li{margin:0;padding:16px 18px;border-radius:16px;background:#f3f7fe}.tduo img{display:block;margin-bottom:6px}@media(max-width:640px){.doc .tduo{grid-template-columns:1fr}}
  .fcn{color:var(--muted);font-weight:400;font-size:14px}.fcb{display:grid;grid-template-columns:1fr 1fr;gap:12px}.fcb>div{min-width:0;padding:12px 14px;border-radius:14px;background:#f1f5fc}
  .fcb h3,#r-info h3{margin:0 0 6px;font-size:17px;color:var(--ink)}.fcb h3 small{font-weight:400;font-size:14px;color:var(--ink-2)}#r-info h3{margin-top:22px}#r-info h3:first-child{margin-top:0}
  .fcr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;margin-top:8px;font-size:14.5px}.fcr>span{font-weight:600;overflow-wrap:anywhere}.fcr>b{color:var(--ink);font-variant-numeric:tabular-nums}.fcr i{grid-column:1/-1;position:relative;height:12px;border-radius:4px;background:#e1e9f6}.fcr u{position:absolute;top:-2px;bottom:-2px;width:2px;margin-left:-1px;background:#405977;z-index:1}.fcr s{position:absolute;top:0;bottom:0;border-radius:3px}
  .k0{background:#1557b0}.k1{background:repeating-linear-gradient(135deg,#965500 0 5px,#d9a45c 5px 8px)}.k2{background:repeating-linear-gradient(90deg,#006b58 0 4px,#7cc0b2 4px 7px)}.k3{background:repeating-linear-gradient(45deg,#842d79 0 3px,#cf9ac8 3px 6px)}
  .fct{width:100%;border-collapse:collapse;table-layout:fixed;font-size:15px}.fct th,.fct td{padding:9px 8px;text-align:left;vertical-align:top;border-bottom:1px solid #d7e2f4;overflow-wrap:anywhere;font-weight:400}.fct thead th{background:#e7effb;font-weight:700}.fct tbody th{color:var(--ink);font-weight:600}.fct td{color:var(--ink)}.fct em{display:none}
  @media(max-width:700px){.fcb{grid-template-columns:1fr}.fct thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.fct,.fct tbody,.fct tr,.fct tbody th,.fct td{display:block}.fct tr{margin-top:10px;border:1px solid #d7e2f4;border-radius:12px;overflow:hidden}.fct tbody th{background:#e7effb;border:0}.fct td{display:grid;grid-template-columns:1fr 1fr;gap:10px}.fct tr td:last-child{border:0}.fct em{display:block;font-style:normal;font-weight:600}}
  .sv{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .sv>div{min-width:0;padding:14px 16px;border-radius:14px;background:#f1f5fc;border-top:4px solid #1557b0}.sv>.sv2{border-top:4px dashed #874900}
  .sv b{display:block;color:#1557b0;overflow-wrap:anywhere}.sv .sv2 b{color:#874900}.sv small{color:var(--ink-2);font-size:14px}
  .sv strong{display:block;font-size:28px;line-height:1.3;color:var(--ink);font-variant-numeric:tabular-nums}
  .sv dl{margin:8px 0 0}.sv dl div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 8px;padding:6px 0;border-top:1px solid #d9e2f0;font-size:14px}.sv dt{color:var(--ink-2)}.sv dd{margin:0;font-weight:700;color:var(--ink);text-align:right}
  .svb{font-size:18px}.svt td,.svt th{white-space:normal;text-align:left!important;vertical-align:top}.svt{table-layout:fixed;min-width:0!important}
  @media(max-width:560px){.sv{gap:8px}.sv>div{padding:12px 10px}.sv strong{font-size:22px}}
  .jw{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
  .jw>div{padding:14px 16px;border-radius:14px;background:#f1f5fc;color:var(--ink-2)}
  .jw b{color:var(--ink)}.jw strong{display:block;font-size:24px;line-height:1.35;color:var(--ink);font-variant-numeric:tabular-nums}
  .jw .me{box-shadow:inset 0 0 0 2px #1557b0} #r-even ul{margin:4px 0 12px;padding-left:20px}
  .jb{margin-top:14px}.jb:first-child{margin-top:0}.jb>b{color:var(--ink)}
  .jb>div{display:flex;height:18px;margin:6px 0;border-radius:9px;overflow:hidden}
  .jb ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:2px 18px;list-style:none;padding:0}
  .jb li{display:flex;gap:8px;align-items:center}.jb li span{margin-left:auto;color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
  .jb li i{flex:none;width:12px;height:12px;border-radius:3px}
  .j1{background:repeating-linear-gradient(135deg,#965500 0 4px,#e2b983 4px 6px)}.j2{background:repeating-linear-gradient(90deg,#842d79 0 4px,#ddb1d7 4px 6px)}.j3{background:#56657a}.j4{background:#1557b0}
  .g1{--ac:#1557b0;--tint:#e8effa}.g2{--ac:#137333;--tint:#e4f3e8}.g3{--ac:#a04f00;--tint:#fdf0df}.g4{--ac:#5b57c7;--tint:#eeedfb}.g5{--ac:#0b6b76;--tint:#e0f3f5}
  .tnav{display:flex;gap:6px;margin:8px -8px -8px;padding:8px;overflow-x:auto;scrollbar-width:none}
  .tnav::-webkit-scrollbar{display:none}
  .tnav a{flex:none;display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 16px 6px 10px;border-radius:99px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font-size:14px;text-decoration:none}
  .tnav a:last-child{padding-left:16px;color:#1557b0}
  .tnav a:hover{color:#1557b0}
  .tnav a[aria-current]{background:#1557b0;color:#fff}
  .tnav img{width:28px;height:28px;border-radius:9px;background:#fff}
  .gt{grid-template-areas:"try try" "form out"}
  .ttry{grid-area:try;display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:14px;color:var(--ink-2)}
  .ttry span{margin-right:4px}
  .ttry button,.ttry a{font:inherit;min-height:40px;padding:8px 15px;border:0;border-radius:99px;background:var(--card);box-shadow:inset 0 0 0 1.5px var(--tint,#d5e2f7),0 1px 4px rgba(19,21,27,.05);color:var(--ac,#1557b0);font-weight:600;cursor:pointer;text-decoration:none;line-height:24px}
  .ttry button:hover,.ttry a:hover{background:var(--tint,#e8effa)}
  .ttry button[aria-pressed=true]{background:var(--ac);color:#fff}
  .thub{margin:20px 4px 0}
  .tform{grid-area:form}.tout{grid-area:out}
  .tq{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .tq button{font:inherit;font-size:13.5px;min-height:34px;padding:4px 11px;border:1px dashed #8a94a3;border-radius:99px;background:none;color:var(--ink-2);cursor:pointer}
  .tq button:hover{border-style:solid;color:var(--ac)}
  .gt .tsl{-webkit-appearance:none;appearance:none;display:block;width:100%;height:28px;margin:2px 0 -6px;background:none;cursor:pointer;touch-action:pan-y}
  .tsl::-webkit-slider-runnable-track{height:6px;border-radius:9px;background:linear-gradient(90deg,var(--ac) var(--p,0%),#dfe4ec var(--p,0%))}
  .tsl::-moz-range-track{height:6px;border-radius:9px;background:linear-gradient(90deg,var(--ac) var(--p,0%),#dfe4ec var(--p,0%))}
  .tsl::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-8px;border-radius:50%;background:#fff;border:2px solid var(--ac);box-shadow:0 1px 5px rgba(19,21,27,.22)}
  .tsl::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#fff;border:2px solid var(--ac);box-shadow:0 1px 5px rgba(19,21,27,.22)}
  .t4{grid-template-columns:repeat(4,1fr);gap:8px}
  .t4 .tf{font-size:13px}.t4 input{padding:8px 6px 8px 9px}.gt .t4 .tin:has(i) input{padding-right:20px}.t4 .tin i{right:8px}
  .tbank{padding:14px;border-radius:14px;background:var(--tint)}
  .tbank p{margin-top:8px;font-size:13.5px;line-height:1.6;color:var(--ink-2)}
  .gt a{color:#1557b0}
  .tdebt{border:1px solid var(--line-2);border-radius:14px;padding:6px 12px 12px;min-width:0}
  .tdebt legend{padding:0 6px;font-weight:600;color:var(--ink)}
  .tdebt div{display:grid;grid-template-columns:1.25fr .9fr 1.1fr;gap:8px;align-items:end}
  .tdebt .tf{font-size:13px}.gt .tdebt input{padding:8px 8px;font-size:15px}.gt .tdebt .tin:has(i) input{padding-right:22px}.tdebt .tin i{right:8px}
  .gt .thead{position:relative;overflow:hidden;background:linear-gradient(135deg,var(--tint) 0,var(--card) 62%)}
  .thead>p:first-child:not(.terr) b:last-of-type{display:block;margin:2px 0;font-size:clamp(30px,4.6vw,42px);line-height:1.25;letter-spacing:-.01em;color:var(--ac);font-variant-numeric:tabular-nums}
  .thead dl{gap:8px}
  .thead dl>div{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.75);box-shadow:inset 0 0 0 1px rgba(19,21,27,.06)}
  .thead dd{font-size:20px}
  .tcard h2{display:flex;align-items:center;gap:10px}
  .tcard h2::before{content:"";flex:none;width:8px;height:8px;border-radius:3px;background:var(--ac)}
  .tt2 tbody tr:hover td:not(.h){background:var(--bg)}
  .tt2 small{font-weight:400;font-size:13px;color:var(--muted)}
  .tlg span{display:inline-flex;align-items:center}
  .tbtn[data-bk]{min-height:36px;padding:4px 13px}
  .tcs{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px;margin-top:14px}
  .tcs a{display:flex;align-items:center;gap:16px;height:100%;padding:16px;border-radius:20px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font-size:14px;line-height:1.55;text-decoration:none;transition:transform .18s,box-shadow .18s}
  .tcs a:hover{transform:translateY(-2px);box-shadow:var(--shadow-lg)}
  .tcs i{flex:none;width:88px;height:88px;border-radius:20px;background:var(--tint);display:grid;place-items:center}
  .tcs img{width:70px;height:70px;mix-blend-mode:multiply}
  .tcs b{display:block;margin-bottom:2px;color:var(--ink);font-size:17px;line-height:1.4}
  .tcs a:hover b{color:var(--ac)}
  .tbarm{display:none}
  @media(prefers-reduced-motion:reduce){.tcs a{transition:none}.tcs a:hover{transform:none}}
  @media(max-width:960px){.gt{grid-template-columns:minmax(0,1fr);grid-template-areas:"try" "form" "out"}
    .gt:has(#tbarm.on) .tbarm{position:fixed;z-index:20;left:12px;right:12px;bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:8px 10px 8px 18px;border:0;border-radius:18px;background:#102545;color:#fff;font:inherit;box-shadow:0 8px 30px rgba(19,21,27,.35);cursor:pointer}
    .tbarm b{font-size:21px;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .tbarm i{flex:none;font-style:normal;font-size:14px;font-weight:600;padding:9px 16px;border-radius:12px;background:#fff;color:#102545}}
  @media(max-width:720px){
    .ttry{flex-wrap:nowrap;overflow-x:auto;margin-right:-4px;scrollbar-width:none}.ttry>*{flex:none}.ttry::-webkit-scrollbar{display:none}
    .tcs{grid-template-columns:minmax(0,1fr);gap:10px}.tcs a{padding:12px;gap:14px}.tcs i{width:72px;height:72px;border-radius:17px}.tcs img{width:58px;height:58px}.tcs b{font-size:16px}}
  @media(min-width:961px){.tform{position:sticky;top:14px;max-height:calc(100vh - 28px);overflow-y:auto;scrollbar-width:thin}}
  @media(max-width:480px){.tform,.tcard{padding:16px}.gt .thead{padding:18px 16px}.tsc{margin:0 -16px;padding:0 16px}.thead p{font-size:17px}.thead dd{font-size:18px}.thead dl{grid-template-columns:1fr 1fr}.thead dl>div{padding:10px 12px}.tt2{font-size:14px}.tt2 th,.tt2 td{padding:9px 7px}}
`;

module.exports = { MOVED, HUB, TOOLS, NAV, RATES, HIST, toolPage, hubPage, stockData, reportLinks, CSS };
