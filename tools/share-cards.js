'use strict';
/**
 * share-cards.js — รูปที่ขึ้นเมื่อแชร์ลิงก์ของทุกหน้าที่ไม่ใช่รายงานหุ้น (รายงานหุ้นใช้ tools/og-image.js)
 *
 * แก้คำบนรูป = แก้ที่นี่ แล้วรัน `npm run share-cards` (ต้องมี Chrome) จะได้ไฟล์ใน static/share/ ให้ commit ไปด้วย
 * ชื่อไฟล์มีรหัสของเนื้อหา ⇒ แก้คำ = ชื่อใหม่ แอปแชตจึงไม่ค้างรูปเก่า · build ไม่ใช้ Chrome
 * หน้าที่ยังไม่มีรูปของตัวเอง (เช่นธีมใหม่) ใช้รูปรุ่นก่อนของหน้านั้น หรือรูปหน้าแรกแทน และ build พิมพ์เตือน
 * ★ ห้ามใส่ราคา จำนวนหุ้น หรือตัวเลขที่ขยับ เพราะ LINE และ Facebook เก็บรูปไว้นาน
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DESIGN = 2;            // เปลี่ยนหน้าตารูป (make-share-cards.js) = เพิ่มเลขนี้ ทุกรูปจะได้ชื่อใหม่
const W = 800, H = 420;      // 1.91:1 ตามที่ Facebook/LINE/X ใช้ · เล็กกว่า 1200×630 แต่ยังได้การ์ดใหญ่ (ขั้นต่ำ 600×315)
const DIR = path.join(__dirname, '..', 'static', 'share');

// รูปที่ออกแบบทั้งภาพ (1200×630): เปลี่ยนรูป = วางไฟล์ใหม่ทับใน tools/share-art/ แล้วรัน npm run share-cards
const ART = path.join(__dirname, 'share-art'), WHOLE = { '/tools/jepq': 'tools-jepq.jpg' };
// ฉากหลังเต็มภาพ (Images Mother): [สีของบรรทัดเล็ก, หน้าที่ใช้] · ไฟล์ = tools/share-art/scene/<ชื่อ>.jpg · เปลี่ยนไฟล์แล้วรัน npm run share-cards รูปที่ใช้ฉากนั้นได้ชื่อใหม่เอง
const SCENES = {
  home: ['#b2f4e6', '/'],
  'tools-past': ['#ffd0ad', '/tools/dca /tools/compare /tools/portfolio'],
  'tools-plan': ['#ffe0a2', '/tools /tools/goal /tools/retire /tools/dividend /tools/inflation /tools/fee /tools/pvd'],
  'tools-stock': ['#bcefff', '/tools/expect /tools/position /tools/trade'],
  'tools-home': ['#ffdab8', '/tools/home /tools/refinance /tools/car /tools/afford /tools/debt /tools/rentbuy /tools/prepay /tools/ev /tools/transfer'],
  'tools-salary': ['#ffdf99', '/tools/budget /tools/emergency /tools/networth /tools/cover /tools/deposit /tools/bond /tools/tax /tools/severance'],
  stockfund: ['#ffe3cb', '/tools/stockfund'],
  taxfund: ['#f8caff', '/tools/taxfund'],
  funds: ['#bfeddf', '/funds /funds/all /tools/fundcompare'],
  'fund-rmf': ['#e6f6b0', '/funds/rmf'],
  'fund-esg': ['#d5faa4', '/funds/thai-esg'],
  'fund-th': ['#ffe4a3', '/funds/thai-stocks'],
  'fund-us': ['#c4e3ff', '/funds/us-stocks'],
  'fund-china': ['#ffd2e8', '/funds/china-stocks'],
  'fund-japan': ['#ffd6ea', '/funds/japan-stocks'],
  'fund-india': ['#ffdeac', '/funds/india-stocks'],
  'fund-vietnam': ['#ffdfad', '/funds/vietnam-stocks'],
  'fund-asia': ['#b6eee5', '/funds/asia-stocks'],
  'fund-europe': ['#e6d5fa', '/funds/europe-stocks'],
  'fund-world': ['#c0e5ff', '/funds/world-stocks'],
  'fund-abroad': ['#c7deff', '/funds/foreign-dividend'],   // และรูปรายกองทุน
  'rank-dividend': ['#ffd5a5', '/rank/th-dividend /rank/us-dividend /all/dividend'],
  'rank-value': ['#ffc5b9', '/rank/th-undervalued /rank/us-undervalued /rank/th-low-pe /rank/us-low-pe /rank/th-value-dividend /rank/us-value-dividend /rank/th-value-high-roe /rank/us-value-high-roe'],
  'rank-roe': ['#ffd89a', '/rank/th-high-roe /rank/us-high-roe'],
  'rank-growth': ['#c8f7b0', '/rank/th-revenue-growth /rank/us-revenue-growth'],
  knowledge: ['#f7e6b0', '/info/knowledge /info/pe /info/mos /info/roe /info/dividend-yield'],   // และบทความทุกหมวด
  about: ['#ffc9a8', '/info/about /info/method /info/privacy'],
  'all-stocks': ['#cfe3ff', '/rank/th-largest /all/th /all/us /all/my /all/port /all/ask /all/tags'],
  'all-screen': ['#a7e8ce', '/all/screen'],
  'all-compare': ['#b9dcff', '/all/compare'],
  today: ['#c4f5c8', '/all/today'],
  // หมวดธุรกิจ: หน้าหมวด และธีมที่ใช้ไอคอนของหมวดนั้น
  'group-aerospace-defense': ['#ffcfa3', '/group/aerospace-defense'],
  'group-ai-chips': ['#d9c2ff', '/group/ai-chips /funds/tech-stocks'],
  'group-banking-payments': ['#f6d9a8', '/group/banking-payments'],
  'group-business-holding': ['#ffd9b8', '/group/business-holding'],
  'group-food-beverage': ['#ffc79a', '/group/food-beverage'],
  'group-healthcare': ['#bdeef7', '/group/healthcare /funds/health-stocks'],
  'group-industrials': ['#ffe08a', '/group/industrials'],
  'group-insurance': ['#e9c8ff', '/group/insurance'],
  'group-investment-markets': ['#b9f3cf', '/group/investment-markets'],
  'group-materials': ['#ffd3a1', '/group/materials'],
  'group-oil-gas': ['#ffc4a0', '/group/oil-gas'],
  'group-power-utilities': ['#c9f5c2', '/group/power-utilities'],
  'group-real-estate': ['#ffd0dc', '/group/real-estate'],
  'group-retail-brands': ['#ffd1ea', '/group/retail-brands'],
  'group-software-internet': ['#b0f5dc', '/group/software-internet'],
  'group-telecom-media': ['#f3c4ff', '/group/telecom-media'],
  'group-transport-infra': ['#ffe0a2', '/group/transport-infra'],
  'group-travel-dining': ['#ffe2ac', '/group/travel-dining'],
};
// ธีมที่ใช้ไอคอนกลาง (price-drivers) → ฉากของหมวดที่ใกล้ที่สุด
const NEAR = { 'ai-datacenter': 'software-internet', 'ai-power-demand': 'power-utilities', 'glp-1': 'healthcare', 'lng-export': 'oil-gas', 'medical-tourism': 'healthcare', 'thai-consumption': 'retail-brands', 'thai-tourism': 'travel-dining' };
const SCENE = new Map(Object.entries(SCENES).flatMap(([k, [, at]]) => at.split(' ').map((h) => [h, k]))), LOOK = 2;   // LOOK = รุ่นของแบบที่ใช้ฉาก
const sceneFile = (k) => path.join(ART, 'scene', k + '.jpg'), memo = new Map();
const scene = (k) => ({ scene: k, tint: SCENES[k][0], v: memo.get(k) || memo.set(k, sha(fs.readFileSync(sceneFile(k)))).get(k), look: LOOK });
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex').slice(0, 8);
const sizeOf = (url) => (Object.values(WHOLE).some((f) => url.includes('/share/' + f.replace('.jpg', '.'))) ? [1200, 630] : [W, H]);

const HOME = { kicker: 'รายงานวิเคราะห์หุ้น', title: 'หุ้นตัวนี้\nถูกหรือแพง?', icon: 'tools/expect' };
// [ไอคอน?, ชื่อบนรูป?] ของหน้าที่ไม่ใช้ไอคอนหรือชื่อเมนูของตัวเอง · \n = ขึ้นบรรทัดใหม่ตรงนั้น
const PAGES = {
  '/all/today': [, 'หุ้นวันนี้\nมีอะไรเปลี่ยน'],
  '/all/th': [, 'รายชื่อหุ้นไทย'],
  '/all/us': [, 'รายชื่อหุ้นสหรัฐ'],
  '/all/compare': [, 'เทียบหุ้น\nตัวต่อตัว'],
  '/all/ask': [, 'ขอหุ้นที่อยาก\nให้วิเคราะห์'],
  '/all/tags': [, 'ธีมหุ้นทั้งหมด'],
  '/tools': ['tools/budget'],
  '/tools/expect': [, 'ราคานี้\nคาดหวังอะไร'],
  '/tools/tax': [, 'คำนวณภาษีเงินได้'],
  '/tools/taxfund': [, 'กองทุน\nลดหย่อนภาษี'],
  '/tools/fundcompare': [, 'เทียบกองทุน\n2 ถึง 4 กอง'],
  '/tools/stockfund': [, 'หุ้น vs กองทุน\nเลือกอะไรดี?'],
  '/funds': [, 'ค้นหาและเทียบ\nกองทุนรวม'],
  '/funds/all': [, 'รายชื่อ\nกองทุนทั้งหมด'],
  '/funds/asia-stocks': [, 'กองหุ้นเอเชีย\nและตลาดเกิดใหม่'],
  '/funds/tech-stocks': [, 'กองทุน\nหุ้นเทคโนโลยี'],
  '/funds/foreign-dividend': [, 'กองหุ้นนอก\nปันผลและ\nขายคืนอัตโนมัติ'],
  '/info/about': ['site/step-gather'],
  '/info/method': ['site/method-combine', 'วิธีประเมิน\nมูลค่าหุ้น'],
  '/info/privacy': [, 'นโยบาย\nความเป็นส่วนตัว'],
  '/info/knowledge': ['site/start-learn'],
  '/info/pe': ['rank/low-pe'],
  '/info/mos': ['rank/undervalued'],
  '/info/roe': ['rank/high-roe'],
  '/info/dividend-yield': ['rank/dividend'],
};
const KICK = [['/funds', 'กองทุนรวม'], ['/tools', 'เครื่องมือทางการเงิน'], ['/rank/', 'จัดอันดับหุ้น'], ['/tag/', 'ธีมหุ้น'], ['/group/', 'หมวดธุรกิจ'], ['/knowledge/', 'คลังความรู้การเงิน'], ['/info/', 'ความรู้การเงิน'], ['/all/', 'กาวหุ้น']];

// จุดขึ้นบรรทัดใหม่ของชื่อยาว (\n) ไม่ให้ตัดกลางคำ (ชื่อเมนูเปลี่ยน = แถวนั้นไม่ถูกใช้ รูปยังออกปกติ)
const BREAKS = ['อากาศยาน กลาโหม\nและอวกาศ', 'บริการธุรกิจ\nและโฮลดิ้ง', 'ธนาคาร สินเชื่อ\nและการชำระเงิน', 'สุขภาพ\nและการแพทย์', 'เครื่องจักร ยานยนต์\nและอุตสาหกรรม', 'ตลาดทุนและ\nบริหารสินทรัพย์', 'วัสดุ เคมีภัณฑ์\nและเหมืองแร่', 'ไฟฟ้า น้ำ\nและสิ่งแวดล้อม', 'อสังหาริมทรัพย์\nและ REIT', 'ค้าปลีกและ\nแบรนด์ผู้บริโภค', 'AI ซอฟต์แวร์\nและอินเทอร์เน็ต', 'สื่อสาร สื่อ\nและบันเทิง', 'ขนส่งและ\nโครงสร้างพื้นฐาน', 'ท่องเที่ยว โรงแรม\nและร้านอาหาร', 'อัตราปันผล\nคืออะไร', 'วิธีประเมิน\nมูลค่าหุ้น', 'กราฟราคา\nและความเสี่ยง', 'ตรวจหนี้และ\nสัญญาณเตือน', 'ธุรกิจที่ต้อง\nดูต่างออกไป', 'ปันผล หุ้นเพิ่มทุน\nและการซื้อขาย', 'อ่านงบการเงิน\n3 งบให้เข้าใจ', 'ประเมินว่าหุ้น\nถูกหรือแพง', 'หุ้นไทย\nROE สูงและ\nต่ำกว่ามูลค่า', 'หุ้นสหรัฐ\nROE สูงและ\nต่ำกว่ามูลค่า', 'เปรียบเทียบ\nการลงทุน', 'รถไฟฟ้า\nหรือน้ำมัน', 'ค่าธรรมเนียม\nกองทุน', 'เครื่องมือ\nทางการเงิน', 'เงินเฟ้อกิน\nเงินเท่าไร', 'ถัวเฉลี่ยและ\nขนาดการซื้อ', 'กองทุนสำรอง\nเลี้ยงชีพ', 'เกษียณ\nและถอนเงิน', 'กำไรซื้อขาย\nหุ้นสุทธิ', 'ค่าโอนบ้าน\nและที่ดิน', 'โฆษณาและ\nสื่อโฆษณา', 'ห่วงโซ่\nการบินพาณิชย์', 'เกษตรต้นน้ำและ\nปัจจัยการผลิต', 'ความต้องการ\nไฟฟ้าจาก AI', 'สายการบิน\nและสนามบิน', 'เหล้า เบียร์\nและบุหรี่', 'บริหารสินทรัพย์\nทางเลือก', 'ยานยนต์\nและชิ้นส่วน', 'ความงามและ\nของใช้ส่วนตัว', 'อุปกรณ์อาคาร\nและวัสดุตกแต่ง', 'ซอฟต์แวร์\nคลาวด์องค์กร', 'บัตรเครดิตและ\nสินเชื่อบุคคล', 'ยาสามัญและ\nสุขภาพผู้บริโภค', 'บริการสำหรับ\nผู้บริโภค', 'ผู้รับฝากและ\nดูแลหลักทรัพย์', 'แพลตฟอร์มข้อมูล\nและ AI องค์กร', 'หน่วยความจำและ\nอุปกรณ์เก็บข้อมูล', 'บริหารหนี้และ\nสินทรัพย์ด้อยคุณภาพ', 'ทันตกรรม\nและความงาม', 'แล็บและ\nการวินิจฉัย', 'ค้าปลีก\nราคาประหยัด', 'แพลตฟอร์ม\nอีคอมเมิร์ซ', 'ชิ้นส่วนไฟฟ้า\nและตัวเชื่อมต่อ', 'รับจ้างผลิต\nอิเล็กทรอนิกส์', 'ให้เช่าเครื่องจักร\nและยานพาหนะ', 'ฟินเทคและ\nระบบชำระเงิน', 'แปรรูปอาหาร\nเพื่อส่งออก', 'กระจายสินค้าอาหาร\nสู่ร้านอาหาร', 'GLP-1\nและโรคอ้วน', 'งานบริการ\nภาครัฐสหรัฐ', 'ประกันสุขภาพ\nและ PBM', 'บริการสุขภาพ\nเฉพาะทาง', 'โฮลดิ้งและ\nกลุ่มธุรกิจ', 'ค้าปลีกบ้าน\nและวัสดุตกแต่ง', 'เวชภัณฑ์และระบบ\nในโรงพยาบาล', 'ระบบปรับอากาศ\nและระบายความร้อน', 'ค้าส่งและกระจาย\nสินค้าอุตสาหกรรม', 'รับเหมา\nโครงสร้างพื้นฐาน', 'แพลตฟอร์ม\nอินเทอร์เน็ตและโซเชียล', 'วาณิชธนกิจ\nและที่ปรึกษาดีล', 'บริการไอที\nและที่ปรึกษา', 'สวนสนุก คอนเสิร์ต\nและคาสิโน', 'ประกันชีวิต\nและบำนาญ', 'เครื่องมือ\nวิทยาศาสตร์ชีวภาพ', 'โลจิสติกส์และขนส่ง\nระหว่างประเทศ', 'แบรนด์หรู\nและพรีเมียม', 'ผู้ผลิตก๊าซ\nธรรมชาติ', 'ท่อส่งและ\nคลังพลังงาน', 'สำรวจและ\nผลิตปิโตรเลียม', 'ออปติก\nและโฟโตนิกส์', 'สัตว์เลี้ยงและ\nสุขภาพสัตว์', 'ปิโตรเคมี\nและพลาสติก', 'กระจายยา\nและเวชภัณฑ์', 'โครงข่ายไฟฟ้า\nและอุปกรณ์ไฟฟ้า', 'ข้อมูลและวิเคราะห์\nเชิงวิชาชีพ', 'เทคโนโลยี\nความปลอดภัย', 'ธนาคาร\nภูมิภาคสหรัฐ', 'สาธารณูปโภค\nที่ถูกกำกับ', 'REIT ศูนย์ข้อมูล\nและเสาสัญญาณ', 'REIT การแพทย์\nและผู้สูงอายุ', 'REIT อุตสาหกรรม\nและคลังสินค้า', 'REIT สำนักงาน\nและคลังเก็บของ', 'ซูเปอร์มาร์เก็ตและ\nค้าปลีกขนาดใหญ่', 'ศูนย์การค้าและ\nพื้นที่ค้าปลีกให้เช่า', 'หุ่นยนต์และ\nระบบอัตโนมัติ', 'เครื่องมือผลิตชิป\n& EDA', 'โรงงานผลิต\nและประกอบชิป', 'เซิร์ฟเวอร์และ\nระบบศูนย์ข้อมูล', 'อวกาศ\nและดาวเทียม', 'เคมีภัณฑ์\nเฉพาะทาง', 'รับเหมางานระบบ\nไฟฟ้าและดิจิทัล', 'ประกันเฉพาะทาง\nและประกันภัยต่อ', 'ผู้ให้บริการ\nโทรคมนาคม', 'เครื่องมือวัด\nและทดสอบ', 'การบริโภค\nในประเทศไทย', 'แพลตฟอร์ม\nจองการเดินทาง', 'ขนส่งทาง\nรถบรรทุก', 'จัดการขยะ\nและสิ่งแวดล้อม', 'ชิปและ\nฮาร์ดแวร์ AI', 'อาหาร เครื่องดื่ม\nและเกษตร', 'เศรษฐกิจ หุ้นกู้\nและออปชัน', 'หุ้นไทย\nปันผลสูงและ\nต่ำกว่ามูลค่า', 'หุ้นสหรัฐ\nปันผลสูงและ\nต่ำกว่ามูลค่า', 'ยานยนต์ไร้คนขับ\nและเซนเซอร์', 'อุปกรณ์และ\nเครื่องมืออุตสาหกรรม', 'โครงสร้างพื้นฐาน\nตลาดทุน', 'ผู้ป่วยต่างชาติ\nในไทย', 'ออกแบบชิปแอนะล็อก\nและเฉพาะทาง', 'โดรนและระบบ\nไร้คนขับทางทหาร', 'เครื่องจักรหนัก\nรถบรรทุก และหัวรถจักร', 'เรียกรถและ\nส่งของออนดีมานด์', 'ค้าปลีกและ\nจัดจำหน่ายไอที', 'บริหารความมั่งคั่ง\nและกองทุน', 'REIT ให้เช่า\nระยะยาวแบบสุทธิ', 'สินเชื่อทะเบียนรถ\nและเช่าซื้อรถ', 'กลาโหมและ\nการเสริมกำลังรบ', 'บริการวิจัย\nทางคลินิก (CRO)', 'บริการตามสัญญา\nให้ธุรกิจ', 'ศัลยกรรม หุ่นยนต์ผ่าตัด\nและกระดูก', 'ซอฟต์แวร์\nเฉพาะอุตสาหกรรม', 'สัมปทาน\nเก็บค่าผ่านทาง', 'คลาวด์และ\nกำลังประมวลผล AI', 'ความมั่นคงปลอดภัย\nไซเบอร์', 'ชิปประมวลผล\nAI'];
const flat = (t) => t.replace(/\s+/g, ''), BREAK = new Map(BREAKS.map((t) => [flat(t), t]));

/** ข้อมูลหน้า { href, label, icon: 'กลุ่ม/ชื่อ', card? } → เนื้อหาบนรูป · card = รูปรายกองทุน { category, manager, note, jepq } */
function spec({ href, label, icon, card }) {
  if (WHOLE[href]) return { whole: WHOLE[href], v: sha(fs.readFileSync(path.join(ART, WHOLE[href]))) };
  if (card && !card.jepq) return { kicker: card.category || 'กองทุนรวม', title: label, sub: card.manager, card, ...scene('fund-abroad') };
  if (card) return { title: label, card, look: 3 };   // look = รุ่นของแบบกองกลุ่ม JEPQ
  if (href === '/') return { ...HOME, ...scene('home') };
  const [ic, title] = PAGES[href] || [], k = KICK.find(([a]) => href.startsWith(a)) || KICK[7];
  const s = {
    kicker: href === '/tools' ? 'กาวหุ้น' : href === '/info/about' || href === '/info/privacy' ? 'เกี่ยวกับเว็บ' : k[1],
    title: title || BREAK.get(flat(label)) || label.replace(/^(หุ้นไทย|หุ้นสหรัฐ)\s*(?=.)/, href.startsWith('/rank/') ? '$1\n' : '$&'),
    icon: ic || icon || (href.startsWith('/tag/') ? 'cat/price-drivers' : HOME.icon),
  };
  const l = s.title.split('\n');   // ข้อความอยู่ใต้ภาพ จึงไม่เกิน 2 บรรทัด
  const t = l.length > 2 ? l[0] + ' ' + l.slice(1).join('\n') : s.title;
  return { ...s, title: t, ...scene(sceneOf(href, s.icon)), ...(/[ัิีึื][่้๊๋]/.test(t.split('\n')[0]) ? { up: 1 } : {}) };   // up = วรรณยุกต์ซ้อนสระ ต้องเว้นจากบรรทัดบนเพิ่ม
}
const sceneOf = (href, icon = '') => {
  if (SCENE.has(href)) return SCENE.get(href);
  if (href.startsWith('/knowledge/')) return 'knowledge';
  const g = 'group-' + (NEAR[href.slice(5)] || icon.replace('cat/', ''));
  return href.startsWith('/tag/') ? (SCENES[g] ? g : 'group-investment-markets') : 'home';
};
const nameOf = (href) => href.slice(1).replace(/\//g, '-') || 'home';
const fileOf = (href, s) => `${nameOf(href)}.${sha(JSON.stringify([DESIGN, s]))}.jpg`;

/** ตัวเลือกรูปของ build: เรียกด้วยข้อมูลหน้า คืนที่อยู่ไฟล์ · used/missing ใช้สร้างรูปและเตือน */
function picker(files = fs.existsSync(DIR) ? fs.readdirSync(DIR) : []) {
  const have = new Set(files), used = [], missing = [];
  const pick = (page) => {
    const s = spec(page), f = fileOf(page.href, s), n = nameOf(page.href);
    used.push({ href: page.href, file: f, ...s });
    if (have.has(f)) return '/static/share/' + f;
    missing.push(page.href);
    const old = files.find((x) => x.startsWith(n + '.') && x.split('.').length === 3) || (page.card && files.find((x) => x.startsWith('funds-foreign-dividend.'))) || files.find((x) => x.startsWith('home.'));
    return old ? '/static/share/' + old : '/static/og.png';
  };
  return { pick, used, missing };
}
module.exports = { spec, sceneOf, fileOf, picker, sizeOf, sceneFile, SCENES, PAGES, BREAKS, flat, W, H, DIR, ART };
