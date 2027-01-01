'use strict';
/**
 * dividend-page.js — หน้า /all/dividend (หุ้นปันผล) · pure: รับรายงาน + tools/dividends.json คืน HTML และ dist/data/dividend.json
 * แถวแรก ๆ อยู่ใน HTML · ค้นหา กรอง เรียง โหลดรายชื่อเต็มจาก /data/dividend.json · row() ใช้ร่วมกันทั้ง Node และเบราว์เซอร์ (ES5 ล้วน)
 * อัตราปันผล MOS และ P/E เป็นค่าเดียวกับในรายงาน · ประวัติปันผลมาจาก tools/update-dividends.js
 */
const ART = require('./art.js');
const PAGE = { href: '/all/dividend', label: 'หุ้นปันผล' };
const PER = 30, TAX = { TH: 10, US: 15 }, AMT = 100000, FLOOR = { TH: [5, 4], US: [4, 3] };   // FLOOR = [ปันผลสูง, ปันผลดีเมื่อราคาต่ำกว่ามูลค่า]
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const GOALS = [
  { k: 'run', ic: ['tools', 'goal'], t: 'จ่ายต่อเนื่อง', s: '10 ปีขึ้นไป' },
  { k: 'up', ic: ['rank', 'revenue-growth'], t: 'เพิ่มปันผลทุกปี', s: '5 ปีติดขึ้นไป' },
  { k: 'high', ic: ['rank', 'dividend'], t: 'ปันผลสูง', s: `ไทย ${FLOOR.TH[0]}% สหรัฐ ${FLOOR.US[0]}% ขึ้นไป` },
  { k: 'value', ic: ['rank', 'value-dividend'], t: 'ปันผลดี ราคาไม่แพง', s: 'ต่ำกว่ามูลค่า 10% ขึ้นไป' },
];
/** รายงาน + ประวัติ → แถว [ชื่อย่อ, ชื่อบริษัท, ตลาด, ปันผล %, MOS, P/E, จ่ายจากกำไร %, ปีต่อเนื่อง, ปีที่เพิ่มติดกัน, [ต่อหุ้นรายปี]|0, [เดือน XD], ป้าย]
 *  ป้าย: c = ลดปันผล h = ปีล่าสุดสูงกว่าปกติ p = จ่ายเกินกำไร · ประวัติไม่ครบ (ปันผล 12 เดือนน้อยกว่าที่รายงานใช้มาก) = ไม่แสดงประวัติ */
function rows(reports, hist, { name, noPayout = () => false }) {
  const out = [];
  for (const r of reports) {
    const m = r.metrics || {}, y = num(m.dividendYield), q = r.quote || {}, pe = num(m.pe);
    if (r.deal || !(y > 0)) continue;
    let h = hist.d[r.symbol]; if (h && q.price > 0 && h.t < (y / 100) * q.price * 0.6) h = null;
    const pay = pe > 0 && !noPayout(r) ? Math.round(y * pe) : null;
    out.push([r.symbol, name(r), m.market, r2(y), num(m.mos) == null ? null : Math.round(m.mos * 10) / 10, pe > 0 ? r2(pe) : null, pay, h ? h.run : null, h ? h.up : null, h ? h.y : 0, h ? h.m : [], (h && h.cut ? 'c' : '') + (h && h.hi ? 'h' : '') + (pay > 100 ? 'p' : '')]);
  }
  return out.sort((a, b) => b[3] - a[3] || (a[0] < b[0] ? -1 : 1));
}
/* eslint-disable no-var */
function pass(x, g, F) { return !g || (g === 'run' ? x[7] >= 10 : g === 'up' ? x[8] >= 5 : g === 'high' ? x[3] >= F[x[2]][0] : x[3] >= F[x[2]][1] && x[4] >= 10); }
function bars(ys, last) {
  var top = Math.max.apply(null, ys), n = ys.length, at = 0;
  while (at < n - 1 && !ys[at]) at++;   // ก่อนปีแรกที่จ่าย (เช่น ยังไม่เข้าตลาด) เว้นว่าง ไม่วาดเป็นปีที่ไม่จ่าย
  return '<svg class="dvb" viewBox="0 0 ' + (n * 9 - 2) + ' 30" preserveAspectRatio="xMinYMax" role="img" aria-label="ปันผลต่อหุ้นรายปี ' + ys.map(function (v, i) { return 'ปี ' + (last - n + 1 + i + 543) + ' ' + (v || 'ไม่จ่าย'); }).slice(at).join(', ') + '">' + ys.map(function (v, i) { if (i < at) return ''; var t = v ? Math.max(3, Math.round(v / top * 30)) : 1; return '<rect x="' + i * 9 + '" y="' + (30 - t) + '" width="7" height="' + t + '" rx="1.5"' + (v ? i === n - 1 ? ' class="l"' : '' : ' class="z"') + '/>'; }).join('') + '</svg>';
}
function row(x, o) {
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }, no = '<i class="dvn">ไม่มีข้อมูล</i>', th = x[2] === 'TH';
  var pc = function (v, d) { return (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%'; }, cur = th ? '฿' : '$', ys = x[9], top = ys ? ys[ys.length - 1] : 0;
  var tag = { c: 'ลดปันผล', h: 'ปีล่าสุดสูงกว่าปกติ', p: 'จ่ายเกินกำไร' }, get = Math.round(o.amt * x[3] / 100 * (1 - o.tax[x[2]] / 100));
  return '<li class="dvr"><a class="dvs" href="/' + encodeURIComponent(x[0]) + '"><b>' + esc(x[0]) + '<i class="dvf ' + (th ? 'th' : 'us') + '" role="img" aria-label="' + (th ? 'หุ้นไทย' : 'หุ้นสหรัฐ') + '"></i></b><span>' + esc(x[1]) + '</span></a>' +
    '<span class="dvy"><b>' + x[3].toFixed(2) + '%</b><small>' + (th ? 'หุ้นไทย' : 'หุ้นสหรัฐ') + '</small></span>' +
    '<span class="dvh">' + (ys ? o.bars(ys, o.last) + '<small>' + (top ? 'ปี ' + (o.last + 543) + ' จ่าย ' + cur + (top < 1 ? top.toFixed(3).replace(/0$/, '') : top.toFixed(2)) : 'ปี ' + (o.last + 543) + ' ไม่จ่าย') + '</small>' : no) + '</span>' +
    '<span class="dvc" data-l="จ่ายต่อเนื่อง">' + (x[7] == null ? no : '<b>' + (x[7] ? x[7] + (x[7] >= 20 ? '+' : '') + ' ปี' : '—') + '</b>' + (x[8] > 1 ? '<small class="up">เพิ่มติดกัน ' + x[8] + (x[8] >= 20 ? '+' : '') + ' ปี</small>' : '')) + '</span>' +
    '<span class="dvc" data-l="เดือน XD ที่ผ่านมา">' + (x[10].length ? '<b class="s">' + (x[10].length > 9 ? 'ทุกเดือน' : x[10].map(function (m) { return o.mon[m - 1]; }).join(' ')) + '</b>' : '—') + '</span>' +
    '<span class="dvc" data-l="MOS">' + (x[4] == null ? '—' : '<b class="' + (x[4] >= 0 ? 'up' : 'dn') + '">' + pc(x[4], 1) + '</b>') + '</span>' +
    '<span class="dvc" data-l="จ่ายจากกำไร">' + (x[6] == null ? '—' : '<b>' + (x[6] > 999 ? '999+' : x[6]) + '%</b>') + '</span>' +
    '<span class="dvc dvg" data-l="ได้ต่อปี"><b>฿' + get.toLocaleString('en-US') + '</b></span>' +
    (x[11] ? '<span class="dvt">' + x[11].split('').map(function (k) { return '<i class="' + k + '">' + tag[k] + '</i>'; }).join('') + '</span>' : '') + '</li>';
}
/* eslint-enable no-var */
const HEAD = [['หุ้น', 'n'], ['ปันผล', '3'], ['ปันผลต่อหุ้น 10 ปี', ''], ['จ่ายต่อเนื่อง', '7'], ['เดือน XD', ''], ['MOS', '4'], ['จ่ายจากกำไร', '6'], ['ได้ต่อปี', '']];
const SORTS = [['3-', 'ปันผลมากก่อน'], ['7-', 'จ่ายต่อเนื่องนานสุด'], ['8-', 'เพิ่มปันผลติดกันนานสุด'], ['4-', 'ราคาต่ำกว่ามูลค่ามากสุด'], ['6+', 'จ่ายจากกำไรน้อยก่อน'], ['n+', 'ชื่อย่อ A ถึง Z']];

function page(all, hist, dateText) {
  const first = all.filter((x) => pass(x, 'run', FLOOR)), o = { amt: AMT, tax: TAX, last: hist.last, mon: MON, bars }, n = (v) => v.toLocaleString('en-US');
  return {
    ...PAGE, ...ART.headIcon('rank', 'dividend'), style: CSS, type: 'CollectionPage', h1: PAGE.label, title: `หุ้นปันผล ${n(all.length)} ตัว ดูประวัติจ่าย 10 ปี ไทยและสหรัฐ`,
    desc: `หุ้นไทยและหุ้นสหรัฐที่จ่ายปันผล ${n(all.length)} ตัว ดูว่าตัวไหนจ่ายต่อเนื่อง เพิ่มปันผลทุกปี เดือนที่ขึ้น XD และเงินที่ได้หลังหักภาษี`,
    lead: `<b>${n(all.length)}</b>&nbsp;ตัวที่จ่ายปันผล เลือกแบบที่ชอบแล้วเทียบกันได้เลย`,
    body: `    <div class="dvgo" role="group" aria-label="เลือกแบบที่ต้องการ">${GOALS.map((g, i) => `<button type="button" data-g="${g.k}" aria-pressed="${!i}">${ART.icon(...g.ic, 56, true)}<span><b>${g.t}</b><small>${g.s}</small><em>${n(all.filter((x) => pass(x, g.k, FLOOR)).length)} ตัว</em></span></button>`).join('')}</div>
    <section class="dvbox" aria-label="กรองและเรียง"><div class="dvseg" role="group" aria-label="ตลาด">${[['', 'ทั้งหมด'], ['TH', 'หุ้นไทย'], ['US', 'หุ้นสหรัฐ']].map(([v, t], i) => `<button type="button" data-mk="${v}" aria-pressed="${!i}">${t}</button>`).join('')}</div>
      <label>ค้นหา<input id="dq" type="search" autocomplete="off" placeholder="ชื่อย่อหรือชื่อบริษัท"></label>
      <label>เดือนที่ขึ้น XD<select id="dm"><option value="">ทุกเดือน</option>${MON.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></label>
      <label>เรียงตาม<select id="ds">${SORTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <label>เงินลงทุน (บาท)<input id="da" type="text" inputmode="numeric" maxlength="13" value="${n(AMT)}"></label></section>
    <div class="dvn1"><p id="dn" role="status">พบ <b>${n(first.length)}</b> ตัว</p><button type="button" id="dall">ดูทุกตัวที่จ่ายปันผล</button></div>
    <div class="dvl"><div class="dvr dvhd">${HEAD.map(([t, k]) => (k ? `<button type="button" data-s="${k}"${k === '3' ? ' aria-sort="descending"' : ''}>${t}</button>` : `<span>${t}</span>`)).join('')}</div>
    <ul id="dl">
${first.slice(0, PER).map((x) => row(x, o)).join('\n')}
    </ul></div>
    <p class="dvm"><button type="button" id="dmore"${first.length > PER ? '' : ' hidden'}>ดูเพิ่ม</button></p>
    <nav class="dvgo dvnx" aria-label="ทำอะไรต่อ"><a href="/tools/dividend">${ART.icon('tools', 'dividend', 56)}<span><b>วางแผนเงินปันผล</b><small>รวมหุ้นที่ถือ ดูเงินเข้ารายเดือน</small></span></a><a href="/funds/foreign-dividend">${ART.icon('fund', 'paydiv', 56)}<span><b>กองหุ้นนอกปันผล</b><small>รับปันผลผ่านกองทุนไทย</small></span></a><a href="/info/dividend-yield">${ART.icon('know', 'value', 56)}<span><b>อัตราปันผลคืออะไร</b><small>อ่านสั้นๆ พร้อมตัวอย่าง</small></span></a></nav>
    <p class="rnote">ได้ต่อปี = เงินลงทุน × อัตราปันผล หักภาษีไทย ${TAX.TH}% สหรัฐ ${TAX.US}% โดยประมาณ · จ่ายจากกำไร = ปันผลเทียบกำไรต่อหุ้น · ประวัติจาก Yahoo Finance ถึงสิ้นปี ${hist.last + 543}${dateText ? ` ตรวจล่าสุด ${dateText}` : ''}</p>
    <script>${JS(hist.last)}</script>`,
  };
}
const JS = (last) => `(function(){
var F=${JSON.stringify(FLOOR)},N=${PER},$=function(i){return document.getElementById(i)},all=function(s){return[].slice.call(document.querySelectorAll(s))},g='run',mk='',lim=N,D=null,req=null,so=$('ds');
${pass}
${bars}
${row}
var norm=function(s){return s.toLowerCase().replace(/[\\s\\/.,()&'+–-]/g,'')};
function amt(){var v=Number($('da').value.replace(/[^0-9]/g,''));return v>0?v:0}
function load(){return req||(req=fetch('/data/dividend.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){D=d}).catch(function(e){req=null;throw e}))}
function draw(){var w=norm($('dq').value),m=+$('dm').value,k=so.value.charAt(0),up=so.value.charAt(1)==='+',i=k==='n'?0:+k;
var on=D.filter(function(x){return pass(x,g,F)&&(!mk||x[2]===mk)&&(!m||x[10].indexOf(m)>=0)&&(!w||norm(x[0]+x[1]).indexOf(w)>=0)});
on.sort(function(a,b){if(w){var p=norm(a[0]).indexOf(w)===0,q=norm(b[0]).indexOf(w)===0;if(p!==q)return p?-1:1}var c=a[i],d=b[i];if(c===d)return b[3]-a[3]||(a[0]<b[0]?-1:1);if(c==null)return 1;if(d==null)return -1;return(c<d?-1:1)*(up?1:-1)});
var o={amt:amt(),tax:${JSON.stringify(TAX)},last:${last},mon:${JSON.stringify(MON)},bars:bars};
$('dl').innerHTML=on.slice(0,lim).map(function(x){return row(x,o)}).join('');
$('dn').innerHTML=on.length?'พบ <b>'+on.length.toLocaleString('en-US')+'</b> ตัว':'ไม่พบหุ้นที่ตรงกับตัวเลือก ลองเปลี่ยนเดือนหรือกด "ดูทุกตัวที่จ่ายปันผล"';
$('dmore').hidden=on.length<=lim;$('dmore').textContent='ดูเพิ่มอีก '+Math.max(0,Math.min(N,on.length-lim))+' ตัว';
all('.dvgo button').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-g')===g)});all('.dvseg button').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-mk')===mk)});
all('.dvhd button').forEach(function(b){if(b.getAttribute('data-s')===k)b.setAttribute('aria-sort',up?'ascending':'descending');else b.removeAttribute('aria-sort')});$('dall').hidden=!g&&!mk&&!w&&!m}
function go(keep){if(!keep)lim=N;if(D)return draw();load().then(draw,function(){$('dn').textContent='โหลดรายชื่อไม่สำเร็จ ลองอีกครั้ง'})}
all('.dvgo button').forEach(function(b){b.addEventListener('click',function(){var v=b.getAttribute('data-g');g=g===v?'':v;if(g==='up')so.value='8-';else if(g==='run'||g==='high'||g==='value')so.value='3-';go()})});
all('.dvseg button').forEach(function(b){b.addEventListener('click',function(){mk=b.getAttribute('data-mk');go()})});
all('.dvhd button').forEach(function(b){b.addEventListener('click',function(){var k=b.getAttribute('data-s'),d=so.value===k+'-'?'+':so.value===k+'+'?'-':k==='n'||k==='6'?'+':'-',v=k+d;if(![].some.call(so.options,function(o){return o.value===v})){var o=document.createElement('option');o.value=v;o.textContent=b.textContent+(d==='-'?' มากก่อน':' น้อยก่อน');so.appendChild(o)}so.value=v;go()})});
$('dq').addEventListener('input',function(){if(this.value)g='';go()});$('dm').addEventListener('change',function(){go()});so.addEventListener('change',function(){go()});
$('da').addEventListener('input',function(){var v=amt();this.value=v?v.toLocaleString('en-US'):'';go(1)});
$('dall').addEventListener('click',function(){g='';mk='';$('dq').value='';$('dm').value='';go()});$('dmore').addEventListener('click',function(){lim+=N;go(1)});
var h=/^#(TH|US)?-?(run|up|high|value)?$/.exec(location.hash);if(h&&(h[1]||h[2])){mk=h[1]||'';if(h[2])g=h[2];go()}else if($('dq').value||$('dm').value||so.selectedIndex>0||amt()!==${AMT})go();
})();`;

const CSS = `
  .dvgo{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:18px}.dvnx{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:28px}
  .dvgo button,.dvgo a{display:flex;align-items:center;gap:12px;min-width:0;padding:16px;border:0;border-radius:18px;background:var(--card);box-shadow:var(--shadow);color:var(--ink-2);font:inherit;text-align:left;text-decoration:none;cursor:pointer}
  .dvgo img{flex:none}.dvgo span{min-width:0}.dvgo b{display:block;font-size:17px;line-height:1.35;color:var(--ink)}.dvgo small{display:block;font-size:13.5px;line-height:1.45}.dvgo em{display:block;margin-top:4px;font-style:normal;font-size:15px;font-weight:700;color:#1557b0}
  .dvgo button[aria-pressed=true]{background:#1557b0;color:#dce8fb}.dvgo button[aria-pressed=true] :is(b,em){color:#fff}.dvgo button[aria-pressed=true] img{padding:5px;box-sizing:border-box;border-radius:15px;background:#fff}
  .dvgo :is(button,a):hover b{color:#1557b0}.dvgo button[aria-pressed=true]:hover b{color:#fff}
  .dvbox{display:grid;grid-template-columns:auto 1.3fr 1fr 1.35fr 1fr;gap:12px;align-items:end;margin-top:12px;padding:16px 18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}
  .dvbox label{display:block;min-width:0;font-size:14px;font-weight:600;color:var(--ink)}.dvbox :is(input,select){display:block;width:100%;box-sizing:border-box;min-height:46px;margin-top:4px;padding:8px 12px;border:1px solid #8496b3;border-radius:12px;background:#fff;color:var(--ink);font:inherit;font-size:16px;font-weight:400}
  .dvseg{display:flex;gap:4px;padding:3px;border-radius:14px;background:#e7effb}.dvseg button{min-height:40px;padding:6px 14px;border:0;border-radius:11px;background:none;color:#29446a;font:inherit;font-size:15px;font-weight:600;white-space:nowrap;cursor:pointer}.dvseg button[aria-pressed=true]{background:#1557b0;color:#fff}
  .dvn1{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;margin:14px 4px 0;font-size:15px;color:var(--ink-2)}.dvn1 b{color:var(--ink);font-size:18px}.dvn1 p{margin:0}.dvn1 button{min-height:44px;padding:0;border:0;background:none;color:#1557b0;font:inherit;font-weight:600;cursor:pointer}.dvn1 button[hidden]{display:none}
  .dvl{margin-top:4px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);overflow:hidden}.dvl ul{list-style:none;margin:0;padding:0}
  .dvr{position:relative;display:grid;grid-template-columns:minmax(0,1.7fr) 84px 124px 112px minmax(92px,.9fr) 74px 92px 88px;gap:4px 14px;align-items:center;padding:12px 20px;border-top:1px solid var(--line);font-size:14.5px;line-height:1.4;color:var(--ink-2);font-variant-numeric:tabular-nums}
  .dvhd{border:0;padding-block:6px;background:#e7effb;font-size:13.5px;font-weight:600;color:#29446a}.dvhd button{min-height:36px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;white-space:nowrap;cursor:pointer}.dvhd button::after{content:" ↕";color:#566580;font-weight:400}.dvhd button[aria-sort]{color:#1557b0}.dvhd button[aria-sort=descending]::after{content:" ▼";color:inherit;font-size:10px}.dvhd button[aria-sort=ascending]::after{content:" ▲";color:inherit;font-size:10px}
  .dvs{min-width:0;color:var(--ink-2);text-decoration:none}.dvs b{display:block;font-size:17px;color:var(--ink)}.dvs span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px}.dvs::after{content:"";position:absolute;inset:0}.dvl li:hover{background:#f3f7fe}.dvs:hover b{color:#1557b0}
  .dvf{display:inline-block;width:21px;height:14px;margin-left:7px;border-radius:2.5px;box-shadow:0 0 0 1px #10254526;vertical-align:-1px}.dvf.th{background:linear-gradient(#d22f3c 16.6%,#fff 16.6% 33.3%,#27346b 33.3% 66.6%,#fff 66.6% 83.3%,#d22f3c 83.3%)}.dvf.us{background:radial-gradient(circle at 2.5px 2.5px,#fff .6px,#0000 1px),radial-gradient(circle at 6.5px 2.5px,#fff .6px,#0000 1px),radial-gradient(circle at 4.5px 4.2px,#fff .6px,#0000 1px),radial-gradient(circle at 2.5px 6px,#fff .6px,#0000 1px),radial-gradient(circle at 6.5px 6px,#fff .6px,#0000 1px),linear-gradient(#2b3a77,#2b3a77) 0 0/9px 8px no-repeat,repeating-linear-gradient(#c8313e 0 2px,#fff 2px 4px)}
  .dvy b{display:block;font-size:20px;line-height:1.25;color:#1557b0}.dvr small{display:block;font-size:12.5px;color:var(--muted);white-space:nowrap}.dvr .up{color:#137333}.dvr .dn{color:#b3261e}.dvn{font-style:normal;font-size:13px;color:var(--muted)}
  .dvb{display:block;width:102px;height:30px}.dvb rect{fill:#9dbce8}.dvb .l{fill:#1557b0}.dvb .z{fill:#c5cfdd}.dvc b{color:var(--ink);font-size:15.5px}.dvc .up{color:#137333}.dvc .dn{color:#b3261e}.dvc b.s{font-size:14px;font-weight:500}
  .dvt{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}.dvt i{padding:1px 10px;border-radius:99px;background:#eef1f6;color:#3c424e;font-style:normal;font-size:12.5px}.dvt .c{background:#fdeceb;color:#9c1f18}.dvt .p{background:#fff0d9;color:#7d4400}
  .dvm{margin:14px 0 0;text-align:center}.dvm button{min-height:46px;padding:8px 26px;border:0;border-radius:99px;background:#1557b0;color:#fff;font:inherit;font-weight:600;cursor:pointer}.dvm button[hidden]{display:none}
  :is(.dvgo,.dvbox,.dvn1,.dvhd,.dvm,.dvl) :is(button,a,input,select):focus-visible{outline:3px solid #1557b0;outline-offset:2px}
  @media(max-width:1020px){.dvgo:not(.dvnx){grid-template-columns:1fr 1fr}.dvbox{grid-template-columns:1fr 1fr 1fr}.dvseg{grid-column:1/-1}.dvseg button{flex:1}.dvbox label:nth-of-type(1){grid-column:span 2}}
  @media(max-width:940px){.dvhd{display:none}.dvr{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px;padding:14px 16px}.dvl li:first-child{border:0}.dvs{grid-column:1/3;grid-row:1}.dvy{grid-row:1;grid-column:3;text-align:right}.dvy b{font-size:22px}.dvh,.dvc{align-self:start}.dvc::before{content:attr(data-l);display:block;font-size:12.5px;color:var(--muted)}.dvb{width:96px}}
  @media(max-width:620px){.dvgo:not(.dvnx){gap:10px}.dvgo button{flex-direction:column;align-items:flex-start;gap:8px;padding:12px 13px}.dvgo button img{width:42px;height:42px}.dvgo b{font-size:15.5px}.dvgo small{font-size:13px}.dvnx{grid-template-columns:1fr;gap:10px}.dvnx a{padding:12px 14px}.dvbox{grid-template-columns:1fr 1fr;padding:14px}.dvbox label:last-child{grid-column:1/-1}.dvseg button{padding:6px 8px}}`;
module.exports = { PAGE, rows, page, pass, row, bars, FLOOR, TAX, PER, MON, CSS, JS };
