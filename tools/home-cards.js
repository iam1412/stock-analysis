'use strict';
// การ์ดหุ้นหน้าแรก — แม่แบบเดียวใช้ทั้งตอน build และในเบราว์เซอร์ (ฝังด้วย String(fn) แบบเดียวกับ tag-lib)
// หน้าแรกมี HTML แค่หน้าแรกของการ์ด ที่เหลือเป็นข้อมูลใน /data/cards.json แล้วสร้างเฉพาะใบที่กำลังแสดง
// คำโปรยยาวกว่าครึ่งของข้อมูล จึงแยกไว้ใน /data/card-text.json { ชื่อย่อ: คำโปรย } โหลดเมื่อค้นหาหรือเปิดการ์ดใบอื่น
// ★ ฟังก์ชันที่ฝัง (homeCard, cardOf) ต้องเป็น ES5 ล้วนและไม่มี closure
const KEYS = ['s', 'n', 'c', 'k', 'm', 'mk', 't', 'u', 'h'];

// แถวข้อมูล → วัตถุ: s ชื่อย่อ · n ชื่อ · c/k สี · m [MOS, P/E, Yield, ROE] · mk ตลาด · t แท็ก · u วันที่ · h ป้ายเด่น [คลาส, ค่า, คำอธิบาย] · d คำโปรย (เติมทีหลัง)
function cardOf(a) {
  return { s: a[0], n: a[1], c: a[2], k: a[3], m: a[4], mk: a[5], t: a[6], u: a[7], h: a[8] };
}
const packCard = (o) => KEYS.map((k) => (o[k] == null ? 0 : o[k]));

function homeCard(o) {
  function e(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var D = [['mos', 'MOS', '%'], ['pe', 'P/E', ''], ['yield', 'Yield', '%'], ['roe', 'ROE', '%']];
  var at = '', ms = '', i, v, s = e(o.s), u = e(o.u);
  if (o.m) {
    for (i = 0; i < 4; i++) {
      v = o.m[i];
      if (v != null) at += ' data-' + D[i][0] + '="' + v + '"';
      ms += '<span class="cm' + (!i && v ? (v > 0 ? ' pos' : ' neg') : '') + '" data-m="' + D[i][0] + '">' + D[i][1] + ' <b>' + (v == null ? '—' : Math.round(v * 100) / 100 + D[i][2]) + '</b></span>';
    }
    ms = '<div class="cmetrics">' + ms + '</div>';
  }
  if (o.mk) at += ' data-market="' + e(o.mk) + '"';
  if (o.t) at += ' data-tags="' + e(o.t) + '"';
  return '<a class="card" style="--c:' + e(o.c) + ';--cd:' + e(o.k) + '"' + at + ' href="/' + encodeURIComponent(o.s) + '">' +
    '<div class="ctop"><div class="badge">' + s + '</div>' +
    (o.h ? '<div class="hl hl-' + e(o.h[0]) + '">' + (o.h[1] ? '<span class="hl-v">' + e(o.h[1]) + '</span>' : '') + '<span class="hl-d">' + e(o.h[2]) + '</span></div>' : '') +
    (o.mk === 'TH' ? '<i class="cflag gflag th" role="img" aria-label="หุ้นไทย" title="ตลาดไทย (SET)"></i>' : o.mk === 'US' ? '<i class="cflag gflag us" role="img" aria-label="หุ้นสหรัฐ" title="ตลาดสหรัฐ"></i>' : '') + '</div>' +
    '<div class="cbody"><div class="cname">' + e(o.n) + '</div><div class="ctitle">' + e(o.d || '') + '</div>' + ms +
    '<div class="cmeta"><span class="go">รายงาน →</span><span class="cdate" data-updated="' + u + '" title="อัปเดต ' + u + '">' + u + '</span></div></div></a>';
}

/**
 * placeScores — คะแนน 0–1 ของค่าแต่ละตัวตาม "ลำดับที่" ในกลุ่ม ไม่ใช่ระยะห่างจากค่าสูงสุด (ROE 2,679% ตัวเดียวจึงไม่กลบตัวอื่น)
 * low = ค่าน้อยดีกว่า (P/E) และค่าที่ไม่เกิน 0 ไม่นับ · ไม่มีค่า = 0 · ค่าเท่ากันได้คะแนนเท่ากัน
 * ★ ES5 ไม่มี closure — ฝังลงหน้าแรกด้วย String(fn)
 */
function placeScores(vals, low) {
  var ok = vals.filter(function (v) { return v !== null && !(low && v <= 0); }).sort(function (a, b) { return low ? b - a : a - b; }), at = {};
  ok.forEach(function (v, i) { if (!(v in at)) at[v] = (i + 1) / ok.length; });
  return vals.map(function (v) { return v === null || (low && v <= 0) ? 0 : at[v]; });
}

module.exports = { placeScores, homeCard, cardOf, packCard };
