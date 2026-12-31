'use strict';

/**
 * knowledge-parts.js — เครื่องคิดเลขและตัวเลขจากหุ้นจริงที่ใช้ในคลังความรู้ (บทเรียกด้วยบรรทัด ">> calc:ชื่อ" / ">> real:ชื่อ")
 *
 * ★ สูตรของเครื่องคิดเลขเขียนที่เดียว: build คิดค่าเริ่มต้นด้วยฟังก์ชันนี้ แล้วส่งตัวฟังก์ชันเดียวกันไปรันในเบราว์เซอร์
 *   (ใช้ toString) จึงห้ามอ้างตัวแปรนอกฟังก์ชัน · คืน { o: [ผลลัพธ์], n: 'ข้อความ' } หรือ { e: 'สาเหตุที่คิดไม่ได้' }
 * ★ ตัวเลขจากหุ้นจริงคิดใหม่ทุก build จากรายงานและงบในเว็บ ไม่มีเลขพิมพ์มือ · ข้อมูลไม่พอ = คืน '' (ไม่แสดง)
 */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// in: [ชื่อ, ป้าย, ค่าเริ่มต้น] · out: [ป้าย, ชนิด(n บาท/ทศนิยม · i จำนวนเต็ม · p % · x เท่า · y ปี), เด่น]
const CALCS = {
  profit: {
    title: 'ไล่จากยอดขายถึงกำไรต่อหุ้น', hint: 'หน่วยเป็นล้านบาทและล้านหุ้น ลองเพิ่มต้นทุนขายจาก 600 เป็น 650 แล้วดูว่ากำไรหายไปเท่าไร',
    in: [['r', 'รายได้', 1000], ['c', 'ต้นทุนขาย', 600], ['s', 'ค่าใช้จ่ายขายและบริหาร', 230], ['i', 'ดอกเบี้ยจ่าย', 20], ['t', 'อัตราภาษี (%)', 20], ['h', 'จำนวนหุ้น (ล้าน)', 100]],
    out: [['กำไรสุทธิ', 'n', 1], ['กำไรต่อหุ้น (EPS)', 'n', 1], ['อัตรากำไรขั้นต้น', 'p'], ['อัตรากำไรดำเนินงาน', 'p'], ['EBIT', 'n'], ['อัตรากำไรสุทธิ', 'p']],
    fn: function (v) {
      if (!(v.r > 0 && v.h > 0)) return { e: 'รายได้และจำนวนหุ้นต้องมากกว่า 0' };
      var g = v.r - v.c, e = g - v.s, b = e - v.i, n = b > 0 ? b * (1 - v.t / 100) : b;
      return { o: [n, n / v.h, g / v.r * 100, e / v.r * 100, e, n / v.r * 100], n: b > 0 ? 'ขาย 100 บาท เหลือถึงผู้ถือหุ้น ' + (n / v.r * 100).toFixed(1) + ' บาท' : 'ขาดทุนก่อนภาษี เครื่องคิดเลขนี้จึงไม่คิดภาษี' };
    },
  },
  dupont: {
    title: 'แยก ROE ว่ามาจากไหน', hint: 'ลองลดส่วนของผู้ถือหุ้นจาก 475 เหลือ 300 ROE จะพุ่งขึ้นทั้งที่กำไรเท่าเดิม',
    in: [['n', 'กำไรสุทธิ', 120], ['r', 'รายได้', 1000], ['a', 'สินทรัพย์เฉลี่ย', 850], ['e', 'ส่วนของผู้ถือหุ้นเฉลี่ย', 475]],
    out: [['ROE', 'p', 1], ['ROA', 'p', 1], ['อัตรากำไรสุทธิ', 'p'], ['อัตราหมุนของสินทรัพย์', 'x'], ['อัตราทดจากหนี้', 'x']],
    fn: function (v) {
      if (!(v.r > 0 && v.a > 0)) return { e: 'รายได้และสินทรัพย์ต้องมากกว่า 0' };
      if (!(v.e > 0)) return { e: 'ส่วนของผู้ถือหุ้นติดลบหรือเป็นศูนย์ ROE ใช้ไม่ได้ ให้ดู ROIC แทน' };
      if (v.e > v.a) return { e: 'ส่วนของผู้ถือหุ้นต้องไม่เกินสินทรัพย์' };
      return { o: [v.n / v.e * 100, v.n / v.a * 100, v.n / v.r * 100, v.r / v.a, v.a / v.e], n: v.a / v.e > 3 ? 'สินทรัพย์มากกว่าทุนเกิน 3 เท่า ROE ส่วนใหญ่มาจากเงินของคนอื่น' : 'ROE เท่ากับ ROA คูณอัตราทดจากหนี้' };
    },
  },
  debt: {
    title: 'ทดสอบว่าหนี้รับปีแย่ได้แค่ไหน', hint: 'หน่วยเป็นล้านบาท ลองเพิ่ม EBITDA ที่หายไปจาก 50 เป็น 70',
    in: [['d', 'หนี้สุทธิ', 210], ['b', 'EBITDA ปีปกติ', 215], ['a', 'ค่าเสื่อมต่อปี', 45], ['i', 'ดอกเบี้ยจ่ายต่อปี', 20], ['x', 'EBITDA หายไป (%)', 50]],
    out: [['หนี้สุทธิต่อ EBITDA', 'x', 1], ['กำไรจ่ายดอกเบี้ยได้', 'x', 1], ['EBITDA ในปีแย่', 'n'], ['EBIT ในปีแย่', 'n']],
    fn: function (v) {
      var b = v.b * (1 - v.x / 100), e = b - v.a;
      if (!(b > 0)) return { e: 'EBITDA ในปีแย่ต้องมากกว่า 0 ถ้าติดลบ บริษัทต้องใช้เงินเก็บหรือกู้เพิ่มมาจ่ายดอกเบี้ย' };
      if (!(v.i > 0)) return { e: 'ใส่ดอกเบี้ยที่มากกว่า 0' };
      var c = e / v.i;
      return { o: [v.d / b, c, b, e], n: c < 1 ? 'กำไรในปีแย่ไม่พอจ่ายดอกเบี้ย' : c < 2 ? 'ยังจ่ายดอกเบี้ยได้ แต่แทบไม่มีส่วนเผื่อ' : 'ยังจ่ายดอกเบี้ยได้แม้ในปีแย่' };
    },
  },
  dcf: {
    title: 'ลองทำ DCF', hint: 'เริ่มจากเงินสดอิสระปีแรกแล้วให้โตเท่ากันทุกปีจนถึงปีที่ 5 ผลจึงต่างจากตัวอย่างด้านบนเล็กน้อย ลองเปลี่ยนอัตราคิดลดจาก 9 เป็น 10',
    in: [['f', 'เงินสดอิสระปีแรก (ล้านบาท)', 80], ['u', 'โตต่อปีช่วงปีที่ 2 ถึง 5 (%)', 15], ['r', 'อัตราคิดลด (%)', 9], ['g', 'โตต่อปีหลังจากนั้น (%)', 3], ['d', 'หนี้สุทธิ (ล้านบาท)', 210], ['h', 'จำนวนหุ้น (ล้าน)', 100]],
    out: [['มูลค่าต่อหุ้น', 'n', 1], ['มาจากหลังปีที่ 5', 'p', 1], ['มูลค่ากิจการ', 'n'], ['ส่วนของผู้ถือหุ้น', 'n']],
    fn: function (v) {
      if (!(v.r > v.g)) return { e: 'อัตราคิดลดต้องมากกว่าอัตราโตระยะยาว ไม่เช่นนั้นสูตรใช้ไม่ได้' };
      if (!(v.f > 0 && v.h > 0)) return { e: 'เงินสดอิสระและจำนวนหุ้นต้องมากกว่า 0' };
      var s = 0, c = v.f, k = 1 + v.r / 100;
      for (var y = 1; y <= 5; y++) { if (y > 1) c *= 1 + v.u / 100; s += c / Math.pow(k, y); }
      var t = c * (1 + v.g / 100) / ((v.r - v.g) / 100) / Math.pow(k, 5), ev = s + t, q = ev - v.d;
      return { o: [q / v.h, t / ev * 100, ev, q], n: q <= 0 ? 'หนี้มากกว่ามูลค่ากิจการที่ประเมินได้' : t / ev > 0.75 ? 'มูลค่าเกินสามในสี่มาจากช่วงที่เรารู้น้อยที่สุด ควรลองหลายสมมติฐาน' : 'ลองขยับทีละช่องเพื่อดูว่าตัวเลขไหนมีผลมากที่สุด' };
    },
  },
  pe: {
    title: 'ราคานี้คาดหวังอะไรไว้', hint: 'ใส่ P/E ที่คิดว่าตลาดจะให้ในปีที่ 5 แล้วดูว่าได้ผลตอบแทนต่อปีเท่าไร ยังไม่รวมปันผล',
    in: [['p', 'ราคาหุ้น', 18], ['e', 'กำไรต่อหุ้น', 1.2], ['g', 'กำไรโตต่อปี (%)', 8], ['x', 'P/E ในปีที่ 5 (เท่า)', 13]],
    out: [['P/E วันนี้', 'x', 1], ['ผลตอบแทนต่อปี', 'p', 1], ['กำไรต่อหุ้นปีที่ 5', 'n'], ['ราคาปีที่ 5', 'n']],
    fn: function (v) {
      if (!(v.p > 0)) return { e: 'ใส่ราคาหุ้นที่มากกว่า 0' };
      if (!(v.e > 0)) return { e: 'บริษัทขาดทุนไม่มี P/E ให้ใช้ ต้องดูตัวเลขอื่น' };
      if (!(v.x > 0 && v.g > -100)) return { e: 'P/E ในปีที่ 5 ต้องมากกว่า 0' };
      var f = v.e * Math.pow(1 + v.g / 100, 5), q = f * v.x, r = (Math.pow(q / v.p, 0.2) - 1) * 100;
      return { o: [v.p / v.e, r, f, q], n: r < v.g ? 'ได้น้อยกว่าที่กำไรโต เพราะตัวคูณลดลง' : r > v.g ? 'ได้มากกว่าที่กำไรโต เพราะคาดว่าตัวคูณจะสูงขึ้น' : 'ตัวคูณเท่าเดิม ผลตอบแทนจึงเท่ากับที่กำไรโต' };
    },
  },
  mos: {
    title: 'คิด MOS และราคาที่มีส่วนเผื่อ', hint: 'ลองลดมูลค่าเหมาะสมลง 15% แล้วดูว่าส่วนเผื่อที่มีอยู่ยังพอไหม',
    in: [['p', 'ราคาหุ้น', 75], ['f', 'มูลค่าเหมาะสม', 100], ['m', 'MOS ที่ต้องการ (%)', 20]],
    out: [['MOS', 'p', 1], ['ราคาสูงสุดที่ยอมจ่าย', 'n', 1], ['ส่วนต่างถึงมูลค่า (Upside)', 'p']],
    fn: function (v) {
      if (!(v.p > 0 && v.f > 0)) return { e: 'ราคาและมูลค่าต้องมากกว่า 0' };
      var m = (1 - v.p / v.f) * 100;
      return { o: [m, v.f * (1 - v.m / 100), (v.f / v.p - 1) * 100], n: m >= v.m ? 'ราคานี้มีส่วนเผื่อครบตามที่ต้องการ' : m > 0 ? 'ราคาต่ำกว่ามูลค่าแล้ว แต่ส่วนเผื่อยังไม่ครบ' : 'ราคานี้ไม่มีส่วนเผื่อ' };
    },
  },
  dividend: {
    title: 'ปันผลจ่ายไหวไหม และได้จริงเท่าไร', hint: 'ภาษี 10% คืออัตราหัก ณ ที่จ่ายของบุคคลธรรมดาในไทย ลองลดกำไรต่อหุ้นลงครึ่งหนึ่งแล้วดูสัดส่วนที่จ่าย',
    in: [['p', 'ราคาหุ้น', 18], ['d', 'ปันผลต่อหุ้นต่อปี', 0.7], ['e', 'กำไรต่อหุ้น', 1.2], ['t', 'ภาษีหัก ณ ที่จ่าย (%)', 10], ['g', 'ปันผลโตต่อปี (%)', 5], ['m', 'เงินที่ลงทุน', 100000]],
    out: [['อัตราปันผล', 'p', 1], ['จ่ายออกจากกำไร', 'p', 1], ['เงินปันผลหลังภาษีต่อปี', 'n'], ['ปันผลปีที่ 10 เทียบทุน', 'p']],
    fn: function (v) {
      if (!(v.p > 0 && v.d >= 0)) return { e: 'ราคาต้องมากกว่า 0 และปันผลต้องไม่ติดลบ' };
      if (!(v.e > 0)) return { e: 'บริษัทขาดทุน เงินปันผลจึงไม่ได้มาจากกำไรปีนี้' };
      var o = v.d / v.e * 100;
      return { o: [v.d / v.p * 100, o, v.m / v.p * v.d * (1 - v.t / 100), v.d * Math.pow(1 + v.g / 100, 9) / v.p * 100], n: o > 100 ? 'จ่ายมากกว่ากำไร ต้องใช้เงินเก็บหรือกู้มาจ่าย' : o > 80 ? 'จ่ายเกือบหมดกำไร ปีที่กำไรลดอาจต้องลดปันผล' : 'ยังมีกำไรเหลือเก็บ แต่ควรดูเงินสดอิสระประกอบ' };
    },
  },
  lease: {
    title: 'ผลตอบแทนจริงของกองสิทธิการเช่า', hint: 'สมมติว่าได้เงินเท่ากันทุกปีและมูลค่าเหลือศูนย์เมื่อหมดสัญญา ลองลดปีที่เหลือจาก 20 เป็น 12',
    in: [['p', 'ราคาต่อหน่วย', 10], ['d', 'เงินจ่ายต่อหน่วยต่อปี', 0.9], ['n', 'อายุสิทธิที่เหลือ (ปี)', 20]],
    out: [['อัตราจ่ายที่เห็น', 'p', 1], ['ผลตอบแทนจริงต่อปี', 'p', 1], ['เงินที่ได้รับทั้งหมด', 'n'], ['คืนทุนใน', 'y']],
    fn: function (v) {
      if (!(v.p > 0 && v.d > 0 && v.n >= 1 && v.n <= 200)) return { e: 'ใส่ราคาและเงินจ่ายที่มากกว่า 0 และอายุ 1 ถึง 200 ปี' };
      var lo = -0.99, hi = 10, n = Math.round(v.n);
      for (var k = 0; k < 200; k++) { var r = (lo + hi) / 2, s = 0; for (var y = 1; y <= n; y++) s += v.d / Math.pow(1 + r, y); if (s > v.p) lo = r; else hi = r; }
      return { o: [v.d / v.p * 100, lo * 100, v.d * n, v.p / v.d], n: lo < 0 ? 'เงินที่ได้รับทั้งหมดยังไม่ถึงราคาที่จ่าย' : 'ส่วนต่างระหว่างสองตัวเลขคือเงินต้นของเราที่ทยอยคืนมา' };
    },
  },
  size: {
    title: 'ซื้อได้กี่หุ้นโดยไม่เสียเกินที่รับได้', hint: 'ยังไม่รวมค่าธรรมเนียมและกรณีที่ราคาเปิดกระโดดข้ามจุดออก',
    in: [['m', 'เงินทั้งพอร์ต', 1000000], ['x', 'ยอมเสียต่อครั้ง (%)', 1], ['p', 'ราคาที่ซื้อ', 18], ['s', 'ราคาที่ยอมรับว่าคิดผิด', 15]],
    out: [['ซื้อได้ไม่เกิน (หุ้น)', 'i', 1], ['ใช้เงิน', 'i', 1], ['คิดเป็นส่วนของพอร์ต', 'p'], ['ขาดทุนถ้าถึงจุดออก', 'i']],
    fn: function (v) {
      if (!(v.m > 0 && v.x > 0 && v.p > 0 && v.s >= 0)) return { e: 'ใส่ตัวเลขที่มากกว่า 0' };
      if (!(v.p > v.s)) return { e: 'ราคาที่ยอมรับว่าคิดผิดต้องต่ำกว่าราคาที่ซื้อ' };
      var n = Math.floor(Math.min(v.m * v.x / 100 / (v.p - v.s), v.m / v.p) + 1e-9), c = n * v.p;
      return { o: [n, c, c / v.m * 100, n * (v.p - v.s)], n: c / v.m > 0.25 ? 'เงินก้อนนี้เกินหนึ่งในสี่ของพอร์ต จุดออกที่ใกล้เกินไปทำให้ลงเงินมากกว่าที่คิด' : 'ยิ่งจุดออกอยู่ไกล จำนวนหุ้นที่ซื้อได้ยิ่งน้อยลง' };
    },
  },
  compound: {
    title: 'ทบต้นและค่าธรรมเนียม', hint: 'ลองเพิ่มค่าธรรมเนียมจาก 1.5 เป็น 2 แล้วดูส่วนที่หายไป',
    in: [['a', 'เงินเริ่มต้น', 100000], ['s', 'ลงเพิ่มทุกสิ้นปี', 0], ['r', 'ผลตอบแทนต่อปี (%)', 8], ['f', 'ค่าธรรมเนียมต่อปี (%)', 1.5], ['y', 'จำนวนปี', 20]],
    out: [['ได้จริงหลังค่าธรรมเนียม', 'i', 1], ['หายไปกับค่าธรรมเนียม', 'i', 1], ['ถ้าไม่มีค่าธรรมเนียม', 'i'], ['เงินที่ใส่ทั้งหมด', 'i']],
    fn: function (v) {
      if (!(v.a >= 0 && v.s >= 0 && v.a + v.s > 0 && v.y >= 1 && v.y <= 100 && v.r > -100 && v.f >= 0)) return { e: 'ใส่เงินที่มากกว่า 0 และจำนวนปี 1 ถึง 100' };
      var n = Math.round(v.y), g = v.a, h = v.a;
      for (var k = 0; k < n; k++) { g = g * (1 + v.r / 100) + v.s; h = h * (1 + (v.r - v.f) / 100) + v.s; }
      return { o: [h, g - h, g, v.a + v.s * n], n: 'ผลตอบแทนที่ใส่เป็นตัวเลขสมมติ ผลจริงไม่เท่ากันทุกปี' };
    },
  },
  bond: {
    title: 'ราคาหุ้นกู้เมื่อดอกเบี้ยตลาดเปลี่ยน', hint: 'คิดแบบจ่ายดอกเบี้ยปีละครั้ง ลองเพิ่มอายุจาก 5 เป็น 15 ปี ราคาจะไวขึ้นมาก',
    in: [['c', 'ดอกเบี้ยหน้าตั๋ว (%)', 3], ['y', 'ผลตอบแทนตลาดตอนนี้ (%)', 4], ['n', 'อายุคงเหลือ (ปี)', 5]],
    out: [['ราคาต่อหน้าตั๋ว 100', 'n', 1], ['เทียบกับหน้าตั๋ว', 'p', 1], ['ผลตอบแทนปัจจุบัน', 'p'], ['Modified Duration', 'y']],
    fn: function (v) {
      if (!(v.c >= 0 && v.y > -100 && v.n >= 1 && v.n <= 100)) return { e: 'ใส่ดอกเบี้ยที่ไม่ติดลบ และอายุ 1 ถึง 100 ปี' };
      var n = Math.round(v.n), p = 0, w = 0, k = 1 + v.y / 100;
      for (var t = 1; t <= n; t++) { var a = (v.c + (t === n ? 100 : 0)) / Math.pow(k, t); p += a; w += a * t; }
      return { o: [p, p - 100, v.c / p * 100, w / p / k], n: Math.abs(v.y - v.c) < 1e-9 ? 'ดอกเบี้ยตรงกับตลาด ราคาจึงเท่ากับหน้าตั๋ว' : v.y > v.c ? 'ตลาดให้มากกว่าหน้าตั๋ว ราคาจึงต่ำกว่า 100' : 'ตลาดให้น้อยกว่าหน้าตั๋ว ราคาจึงสูงกว่า 100' };
    },
  },
};

function fmtCalc(v, t) {
  var d = t === 'i' ? 0 : t === 'n' || t === 'x' ? 2 : 1, s = v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (/^-[0.,]+$/.test(s)) s = s.slice(1);
  return s.replace('-', '−') + (t === 'p' ? '%' : t === 'x' ? ' เท่า' : t === 'y' ? ' ปี' : '');
}
const calcDefaults = (name) => Object.fromEntries(CALCS[name].in.map(([k, , v]) => [k, v]));

function calcHtml(name, tag = 'h3') {
  const c = CALCS[name], r = c.fn(calcDefaults(name));
  return `<${tag} id="c-${name}">ลองคิดเอง: ${esc(c.title)}</${tag}>
<p>${esc(c.hint)}</p>
<form class="mcalc" data-c="${name}" autocomplete="off"><div class="mi">${c.in.map(([k, l, v]) => `<label for="c-${name}-${k}">${esc(l)}<input id="c-${name}-${k}" name="${k}" type="number" inputmode="decimal" step="any" value="${v}"></label>`).join('')}</div>` +
    `<div class="mo" aria-live="polite"><dl>${c.out.map(([l, t, big], i) => `<div${big ? ' class="big"' : ''}><dt>${esc(l)}</dt><dd>${fmtCalc(r.o[i], t)}</dd></div>`).join('')}</dl><p>${esc(r.n)}</p></div></form>`;
}
// สคริปต์ของหน้า: ส่งเฉพาะเครื่องคิดเลขที่หน้านั้นใช้
function calcScript(names) {
  if (!names.length) return '';
  return `<script>(function(){var F=${fmtCalc.toString()};var C={${names.map((n) => `${n}:{t:${JSON.stringify(CALCS[n].out.map((o) => o[1]))},f:${CALCS[n].fn.toString()}}`).join(',')}};
[].forEach.call(document.querySelectorAll('form[data-c]'),function(f){var c=C[f.getAttribute('data-c')],dd=f.querySelectorAll('dd'),p=f.querySelector('.mo p');
function run(){var v={},bad=false,r;[].forEach.call(f.querySelectorAll('input'),function(i){var s=i.value.trim();v[i.name]=s===''?NaN:Number(s);if(!isFinite(v[i.name]))bad=true});
r=bad?{e:'กรอกตัวเลขให้ครบทุกช่อง'}:c.f(v);if(r.o&&!r.o.every(isFinite))r={e:'ตัวเลขชุดนี้คิดผลไม่ได้'};
[].forEach.call(dd,function(d,i){d.textContent=r.e?'–':F(r.o[i],c.t[i])});p.textContent=r.e||r.n}
f.addEventListener('input',run);f.addEventListener('submit',function(e){e.preventDefault()});run()})})();</script>`;
}

// ── ตัวเลขจากหุ้นจริง ────────────────────────────────────────────
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const median = (a) => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/^-0\.0$/, '0.0').replace('-', '−');
const PCT = (v) => r1(v) + '%', X = (v) => r1(v) + ' เท่า';
const MIN_N = 12;   // กลุ่มเล็กกว่านี้ไม่แสดงค่ากลาง
const NO_CASH = ['banking-payments', 'insurance', 'investment-markets'];   // กำไรเทียบเงินสดอิสระไม่มีความหมาย

const METRIC = {
  margin: { t: 'อัตรากำไร', f: PCT, get: (x) => { const t = x.fin && (x.fin.ttm || x.fin.fy[0]); return t && t.rev > 0 && num(t.ni) != null && Math.abs(t.ni / t.rev) <= 1 ? t.ni / t.rev * 100 : null; }, what: 'อัตรากำไรสุทธิ 12 เดือนล่าสุด' },
  roe: { t: 'ROE', f: PCT, get: (x) => (x.roe > 0 ? x.roe : null), what: 'ROE ของหุ้นที่มีค่าเป็นบวก' },
  pe: { t: 'P/E', f: X, get: (x) => (x.pe > 0 ? x.pe : null), what: 'P/E ของบริษัทที่มีกำไร' },
  pbv: { t: 'P/BV', f: X, get: (x) => (x.bvps > 0 && x.px > 0 && !x.fx ? x.px / x.bvps : null), what: 'P/BV' },
  yield: { t: 'อัตราปันผล', f: PCT, get: (x) => (x.yield > 0 ? x.yield : null), what: 'อัตราปันผลของหุ้นที่จ่ายปันผล' },
  payout: { t: 'Payout', f: PCT, get: (x) => (x.eps > 0 && x.dps > 0 && !x.fx ? x.dps / x.eps * 100 : null), what: 'สัดส่วนกำไรที่จ่ายเป็นปันผล' },
  beta: { t: 'Beta', f: (v) => (Math.round(v * 100) / 100).toFixed(2), get: (x) => num(x.beta), what: 'Beta ที่ระบุในรายงาน' },
};

// items = [{ symbol, market, cat, catLabel, deal, pe, roe, yield, px, eps, dps, bvps, beta, fx, fin }]
function facts(items) {
  const xs = items.filter((x) => !x.deal), cats = new Map();
  for (const x of xs) if (x.cat) { if (!cats.has(x.cat)) cats.set(x.cat, { slug: x.cat, label: x.catLabel, items: [] }); cats.get(x.cat).items.push(x); }
  const mid = (list, k, min = MIN_N) => { const a = list.map(METRIC[k].get).filter((v) => v != null); return a.length >= min ? { v: median(a), n: a.length } : null; };
  const by = (k) => [...cats.values()].map((c) => ({ ...c, m: mid(c.items, k) })).filter((c) => c.m).sort((a, b) => b.m.v - a.m.v || (a.slug < b.slug ? -1 : 1));
  return { xs, total: items.length, cats: [...cats.values()], mid, by, th: xs.filter((x) => x.market === 'TH'), us: xs.filter((x) => x.market === 'US') };
}

const bar = (label, from, to, max, text, cls) => `<div><span>${label}</span><i><u${cls ? ` class="${cls}"` : ''} style="margin-left:${Math.round(from / max * 1000) / 10}%;width:${Math.max(0.6, Math.round((to - from) / max * 1000) / 10)}%"></u></i><b>${text}</b></div>`;
const NOTE = 'นับเฉพาะหุ้นที่มีรายงานในเว็บ และคิดใหม่เองทุกครั้งที่ราคาหรือรายงานอัปเดต';

function byCat(F, k, say) {
  const all = F.mid(F.xs, k), g = F.by(k);
  if (!all || g.length < 6) return '';
  const pick = g.length > 9 ? [...g.slice(0, 4), ...g.slice(-4)] : g, max = Math.max(...pick.map((c) => c.m.v), all.v), f = METRIC[k].f;
  if (pick.some((c) => c.m.v < 0)) return '';
  const rows = [...pick.map((c) => ({ v: c.m.v, l: `<a href="/group/${c.slug}">${esc(c.label)}</a>` })), { v: all.v, l: 'ค่ากลางทั้งเว็บ', c: 'p' }].sort((a, b) => b.v - a.v);
  return `<h3 id="r-${k}">ดูจากหุ้นจริง: ${METRIC[k].t}ของแต่ละธุรกิจ</h3>
<p>ค่ากลางของ${METRIC[k].what} แยกตามธุรกิจ${g.length > 9 ? ' แสดงกลุ่มที่สูงที่สุดและต่ำที่สุดอย่างละ 4 กลุ่ม' : ''}</p>
<div class="mbar wide">${rows.map((r) => bar(r.l, 0, r.v, max, f(r.v), r.c)).join('\n')}</div>
<p>${say(g[0], g[g.length - 1], f)} <small>คิดจาก ${all.n.toLocaleString('en-US')} ตัวที่มีค่านี้ จากทั้งหมด ${F.total.toLocaleString('en-US')} ตัว ${NOTE}</small></p>`;
}

const FY_PICK = ['CPALL', 'ADVANC', 'PTT'];
const yearOf = (fy) => { const [y, m] = fy.end.split('-').map(Number); return (m <= 3 ? y - 1 : y) + 543; };
const okFy = (x) => x && !x.deal && x.fin && x.fin.cur === 'THB' && x.fin.fy.length >= 5 && x.fin.fy.slice(0, 5).every((y) => y.rev > 0 && y.ni > 0 && num(y.fcf) != null);
function statement(F) {
  const x = FY_PICK.map((s) => F.xs.find((i) => i.symbol === s)).find(okFy);
  if (!x) return '';
  const fy = x.fin.fy.slice(0, 5).reverse(), bn = (v) => (v / 1e9).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace('-', '−'), a = fy[0], b = fy[4], mg = (y) => y.ni / y.rev * 100;
  const sum = (k) => fy.reduce((s, y) => s + y[k], 0), cv = sum('fcf') / sum('ni') * 100, revUp = (b.rev / a.rev - 1) * 100, niUp = (b.ni / a.ni - 1) * 100, word = (v) => (v >= 0 ? 'เพิ่ม' : 'ลด') + `ราว ${Math.round(Math.abs(v))}%`;
  return `<h3 id="r-statement">ดูของจริง: ${esc(x.symbol)} 5 ปี</h3>
<p>ตัวเลขจากงบของ<a href="/${encodeURIComponent(x.symbol)}">หุ้น ${esc(x.symbol)}</a> หน่วยเป็นพันล้านบาท ลองอ่านทีละแถวก่อนดูคำอธิบายด้านล่าง</p>
<div class="gt"><table><thead><tr><th scope="col">ปี</th>${fy.map((y) => `<th scope="col" class="n">${yearOf(y)}</th>`).join('')}</tr></thead><tbody>
<tr><td>รายได้</td>${fy.map((y) => `<td class="n">${bn(y.rev)}</td>`).join('')}</tr>
<tr><td>กำไรสุทธิ</td>${fy.map((y) => `<td class="n">${bn(y.ni)}</td>`).join('')}</tr>
<tr><td>อัตรากำไรสุทธิ</td>${fy.map((y) => `<td class="n">${PCT(mg(y))}</td>`).join('')}</tr>
<tr><td>กระแสเงินสดอิสระ</td>${fy.map((y) => `<td class="n">${bn(y.fcf)}</td>`).join('')}</tr>
</tbody></table></div>
<ul>
<li><b>รายได้</b> ${word(revUp)}ใน 4 ปี ส่วน<b>กำไรสุทธิ</b> ${word(niUp)} กำไรจึงเปลี่ยน${Math.abs(niUp) > Math.abs(revUp) ? 'แรงกว่า' : 'น้อยกว่า'}ยอดขาย</li>
<li><b>อัตรากำไรสุทธิ</b> จาก ${PCT(mg(a))} เป็น ${PCT(mg(b))} หมายความว่าขาย 100 บาท เหลือ ${r1(mg(b))} บาทในปีล่าสุด</li>
<li><b>เงินสดอิสระรวม 5 ปี</b> เท่ากับ ${Math.round(cv)}% ของกำไรรวม ${cv > 150 ? 'ตัวเลขที่สูงกว่ากำไรมากแบบนี้มักมาจากค่าเสื่อมก้อนใหญ่ และค่าเช่าที่งบบันทึกเป็นการจ่ายคืนหนี้ จึงยังไม่ได้หักออก อย่าเพิ่งอ่านว่าเป็นเงินเหลือทั้งหมด' : cv >= 90 ? 'กำไรจึงกลายเป็นเงินสดจริง' : 'จึงควรดูว่าเงินไปอยู่ที่การลงทุน ลูกหนี้ หรือสินค้า'}</li>
</ul>
<p>คำถามต่อไปที่ตารางนี้ยังไม่ตอบ คือรายได้โตเพราะสาขาเดิม สาขาใหม่ หรือซื้อกิจการ และค่าเสื่อมที่บวกกลับมากแค่ไหน ต้องเปิดหมายเหตุประกอบงบดูต่อ</p>`;
}

function cash(F) {
  const xs = F.xs.filter((x) => !NO_CASH.includes(x.cat) && x.cat !== 'real-estate' && x.fin && x.fin.fy.length >= 5 && x.fin.fy.slice(0, 5).every((y) => num(y.ni) != null && num(y.fcf) != null))
    .map((x) => { const y = x.fin.fy.slice(0, 5); return { ni: y.reduce((s, v) => s + v.ni, 0), fcf: y.reduce((s, v) => s + v.fcf, 0) }; }).filter((x) => x.ni > 0);
  if (xs.length < 50) return '';
  const n = (f) => xs.filter(f).length, rows = [['เท่ากับกำไรหรือมากกว่า', n((x) => x.fcf >= x.ni), 'e'], ['ครึ่งหนึ่งถึงเกือบเท่ากำไร', n((x) => x.fcf >= x.ni / 2 && x.fcf < x.ni), ''], ['มีบ้าง แต่ไม่ถึงครึ่ง', n((x) => x.fcf >= 0 && x.fcf < x.ni / 2), 'p'], ['ติดลบ', n((x) => x.fcf < 0), 'r']];
  const max = Math.max(...rows.map((r) => r[1])), pc = (v) => Math.round(v / xs.length * 100);
  return `<h3 id="r-cash">ดูจากหุ้นจริง: กำไรกลายเป็นเงินสดแค่ไหน</h3>
<p>เทียบกระแสเงินสดอิสระรวม 5 ปีกับกำไรสุทธิรวม 5 ปี ของบริษัทที่มีกำไรรวมเป็นบวก ${xs.length} แห่ง ไม่รวมการเงิน ประกัน และอสังหาริมทรัพย์</p>
<div class="mbar wide">${rows.map(([l, v, c]) => bar(l, 0, v, max, `${v} แห่ง`, c)).join('\n')}</div>
<p>มีราว ${pc(rows[0][1])}% ที่เงินสดอิสระครบเท่ากำไร และราว ${pc(rows[3][1])}% ที่ติดลบทั้งที่รายงานกำไร กลุ่มหลังอาจกำลังลงทุนหนัก จึงยังไม่ใช่ข้อสรุปว่าแย่ แต่เป็นกลุ่มที่ต้องหาคำตอบว่าเงินไปไหน <small>${NOTE}</small></p>`;
}

function bench(F) {
  const ks = ['margin', 'roe', 'pe', 'pbv', 'yield'], rows = F.cats.map((c) => ({ c, m: ks.map((k) => F.mid(c.items, k)) })).filter((r) => r.m.filter(Boolean).length >= 4).sort((a, b) => a.c.label.localeCompare(b.c.label, 'th'));
  if (rows.length < 6) return '';
  const head = ['กำไรสุทธิ', 'ROE', 'P/E', 'P/BV', 'ปันผล'], tr = (l, m) => `<tr><td>${l}</td>${m.map((v, i) => `<td class="n">${v ? METRIC[ks[i]].f(v.v).replace(' เท่า', '') : '–'}</td>`).join('')}</tr>`;
  return `<h3 id="r-bench">ค่ากลางของแต่ละธุรกิจในเว็บ</h3>
<p>ใช้ตารางนี้เป็นจุดเทียบแรก ว่าตัวเลขของหุ้นที่ดูอยู่ต่างจากธุรกิจเดียวกันมากแค่ไหน P/E และ P/BV เป็นจำนวนเท่า ทุกช่องยกเว้นกำไรสุทธิคิดเฉพาะหุ้นที่มีค่าเป็นบวก ช่องที่เป็นขีดคือมีข้อมูลไม่ถึง ${MIN_N} ตัว</p>
<div class="gt gb"><table><thead><tr><th scope="col">ธุรกิจ</th>${head.map((h) => `<th scope="col" class="n">${h}</th>`).join('')}</tr></thead><tbody>
${rows.map((r) => tr(`<a href="/group/${r.c.slug}">${esc(r.c.label)}</a>`, r.m)).join('\n')}
${tr('ทั้งเว็บ', ks.map((k) => F.mid(F.xs, k))).replace('<tr>', '<tr class="tot">')}
</tbody></table></div>
<p>ค่ากลางไม่ใช่ค่าที่ดีหรือค่าที่ถูกต้อง หุ้นที่ต่างจากกลุ่มมากอาจถูกจริง หรือมีเหตุผลที่ตลาดให้ราคาต่างออกไป <small>${NOTE}</small></p>`;
}

const REAL = {
  statement, cash, bench,
  margin: (F) => byCat(F, 'margin', (a, z, f) => `${esc(a.label)}เหลือกำไรราว ${f(a.m.v)} ของยอดขาย ส่วน${esc(z.label)}เหลือราว ${f(z.m.v)} ความต่างนี้มาจากรูปแบบธุรกิจ ไม่ใช่ฝีมืออย่างเดียว`),
  roe: (F) => byCat(F, 'roe', (a, z, f) => `กลุ่ม${esc(a.label)}อยู่ที่ราว ${f(a.m.v)} และ${esc(z.label)}ราว ${f(z.m.v)} ก่อนบอกว่า ROE ของหุ้นตัวหนึ่งสูง ให้เทียบกับกลุ่มเดียวกันก่อน`),
  pe: (F) => byCat(F, 'pe', (a, z, f) => `ตลาดจ่ายราว ${f(a.m.v)}ให้กลุ่ม${esc(a.label)} แต่ให้กลุ่ม${esc(z.label)}ราว ${f(z.m.v)} P/E 15 เท่าจึงถูกสำหรับกลุ่มหนึ่งและแพงสำหรับอีกกลุ่มได้`),
  pbv: (F) => byCat(F, 'pbv', (a, z, f) => `กลุ่ม${esc(a.label)}ซื้อขายราว ${f(a.m.v)}ของมูลค่าบัญชี ส่วน${esc(z.label)}ราว ${f(z.m.v)} ธุรกิจที่ใช้ทุนน้อยแต่กำไรมากมักอยู่ด้านบน`),
  yield: (F) => byCat(F, 'yield', (a, z, f) => `กลุ่ม${esc(a.label)}ให้ราว ${f(a.m.v)} ส่วน${esc(z.label)}ราว ${f(z.m.v)} ธุรกิจที่โตเร็วมักเก็บกำไรไว้ลงทุนต่อ จึงจ่ายน้อย`),
  beta: (F) => byCat(F, 'beta', (a, z, f) => `กลุ่ม${esc(a.label)}อยู่ที่ราว ${f(a.m.v)} ส่วน${esc(z.label)}อยู่ที่ราว ${f(z.m.v)} ค่าเบต้าจากแต่ละแหล่งอาจใช้ดัชนีและช่วงเวลาไม่เหมือนกัน จึงควรใช้ดูคร่าวๆ มากกว่าเทียบทศนิยม`),
};
// ค่ากลางสั้นๆ สำหรับหน้ารวม: "ไทย 12.3 เท่า · สหรัฐ 24.1 เท่า"
const pair = (F, k) => { const t = F && F.mid(F.th, k), u = F && F.mid(F.us, k); return t && u ? `ไทย ${METRIC[k].f(t.v)} · สหรัฐ ${METRIC[k].f(u.v)}` : ''; };
// เว้นวรรคระหว่างไทยกับอังกฤษ/เปอร์เซ็นต์ในข้อความที่ประกอบจากชื่อกลุ่ม (ไม่แตะข้างในแท็ก)
const space = (h) => h.replace(/>[^<]+/g, (t) => t.replace(/([\u0E00-\u0E7F])([A-Za-z])/g, '$1 $2').replace(/([A-Za-z%])([\u0E00-\u0E7F])/g, '$1 $2'));
const realHtml = (name, F) => (F ? space(REAL[name](F)) : '');

// บทความ /info/pe mos dividend-yield roe ใช้ชิ้นส่วนเดียวกัน: ต่อท้ายหัวข้อ "วิธีคิด"
const LEARN = { pe: ['pe', 'pe'], mos: ['mos', null], 'dividend-yield': ['dividend', 'yield'], roe: ['dupont', 'roe'] };
function enrichLearn(p, F) {
  const [c, r] = LEARN[p.slug] || [];
  if (!c) return p;
  const at = p.body.indexOf('<h2', p.body.indexOf('<h2') + 3);
  if (at < 0) throw new Error(`บทความ ${p.slug}: หาหัวข้อที่สองไม่เจอ`);
  return { ...p, body: `${p.body.slice(0, at)}${calcHtml(c, 'h2')}\n${r ? realHtml(r, F) + '\n' : ''}${p.body.slice(at)}${calcScript([c])}` };
}

module.exports = { CALCS, REAL, METRIC, facts, realHtml, calcHtml, calcScript, calcDefaults, fmtCalc, pair, bar, enrichLearn };
