'use strict';

/**
 * method-page.js — หน้า /info/method (วิธีประเมินมูลค่า)
 *
 * pure function ทั้งไฟล์ — build.js ส่ง view ที่ compute() ของรายงานคิดไว้แล้วเข้ามา หน้านี้ไม่คิดมูลค่าซ้ำ
 * ★ จำนวนรายงาน สัดส่วน และตัวอย่างหุ้นจริงนับใหม่ทุก build · ตัวเลขที่พิมพ์เองมีแค่ตัวอย่างสมมติในเครื่องคิดเลข
 * ★ เขียนเฉพาะสิ่งที่ระบบทำจริง (CLAUDE.md §2 §8 §9 · docs/quality-gate.md ชั้น 0) — เปลี่ยนกติกาเมื่อไรต้องแก้ที่นี่ด้วย
 */
const { BRAND, ABOUT_CSS, money, shortName } = require('./site-pages.js');
const ART = require('./art.js');
const SF = require('./site-footer.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (v) => String(Math.round(v * 100) / 100).replace('-', '−');
const pct = (v) => r2(Math.round(v * 10) / 10) + '%';
const int = (n) => n.toLocaleString('en-US');

// แถวในตาราง: วิธีในโค้ด (legs.js) → ชื่อที่คนอ่าน
const METHODS = [
  { key: 'pe', of: ['pe'], name: 'P/E', href: '/knowledge/value#g-pe', how: 'กำไรต่อหุ้น × ตัวคูณ', fit: 'บริษัทที่มีกำไรค่อนข้างสม่ำเสมอ' },
  { key: 'ddm', of: ['ddm', 'ddm2'], name: 'DDM', href: '/knowledge/value#g-ddm', how: 'เงินปันผลในอนาคตคิดกลับเป็นค่าวันนี้', fit: 'หุ้นที่จ่ายปันผลสม่ำเสมอ' },
  { key: 'dcf', of: ['dcf'], name: 'DCF', href: '/knowledge/value#g-dcf', how: 'เงินสดที่ธุรกิจจะสร้าง คิดกลับเป็นค่าวันนี้', fit: 'ธุรกิจที่คาดการณ์เงินสดได้' },
  { key: 'pbv', of: ['pbv', 'ri'], name: 'P/BV', href: '/knowledge/value#g-pbv', how: 'มูลค่าทางบัญชีต่อหุ้น × ตัวคูณ', fit: 'ธนาคาร ประกัน และธุรกิจที่เน้นสินทรัพย์' },
  { key: 'evebitda', of: ['evebitda'], name: 'EV/EBITDA', href: '/knowledge/value#g-ev-ebitda', how: 'กำไรก่อนดอกเบี้ย ภาษี และค่าเสื่อม × ตัวคูณ แล้วหักหนี้สุทธิ', fit: 'ธุรกิจที่มีหนี้หรือค่าเสื่อมมาก' },
  { key: 'pfcf', of: ['pfcf', 'fcfyield'], name: 'P/FCF', how: 'เงินสดที่เหลือหลังลงทุน × ตัวคูณ', fit: 'บริษัทที่เงินสดบอกความจริงได้ดีกว่ากำไร' },
  { key: 'sales', of: ['ps', 'evsales'], name: 'P/S และ EV/Sales', how: 'ยอดขาย × ตัวคูณ', fit: 'บริษัทที่ยังไม่มีกำไรหรือกำไรต่ำผิดปกติ' },
  { key: 'pffo', of: ['pffo'], name: 'P/FFO', how: 'กำไรที่บวกค่าเสื่อมของอาคารกลับ × ตัวคูณ', fit: 'กองทรัสต์อสังหาริมทรัพย์' },
];
// ขา declared = ค่าที่คำนวณนอกสูตรมาตรฐาน (DCF หลายช่วง มูลค่าแยกส่วน) รู้วิธีได้จากชื่อเท่านั้น · จับไม่ได้ = อื่นๆ
const DECLARED = [[/DDM/i, 'ddm'], [/DCF|คิดลด/i, 'dcf'], [/P\/T?BV?\b/i, 'pbv'], [/EV\s*\/\s*EBITDA/i, 'evebitda'], [/P\/FCF|FCF Yield/i, 'pfcf'], [/P\/S\b|EV\s*\/\s*Sales/i, 'sales'], [/P\/A?FFO/i, 'pffo'], [/P\/E\b/i, 'pe']];
function methodKey(leg) {
  const m = METHODS.find((x) => x.of.includes(leg.method));
  if (m) return m.key;
  const d = DECLARED.find(([re]) => re.test(leg.label || ''));
  return d ? d[1] : 'other';
}

// view ของ compute() → เฉพาะที่หน้านี้ใช้ (เก็บใน rec แบบ in-memory ไม่ลง reports.json)
function valuationOf(view) {
  const { doc } = view, f = doc.fundamentals, s = doc.scenarios;
  return {
    legs: view.legs.map((l) => ({ method: l.method, label: l.label, value: l.value, role: l.role, weight: l.weight, inputs: l.inputs, override: l.override })),
    fv: view.sm.fairValue, px: view.sm.price, mos: view.sm.mos, upside: view.sm.upside, currency: doc.currency,
    priceDate: doc.market.priceDate, eps: f.eps, dps: f.dps, bvps: f.bvps, beta: f.beta, fx: f.fx, shares: f.shares, ni: f.netIncome, epsBasis: f.epsBasis, reportCurrency: f.reportCurrency, de: f.debtToEquity, netDebt: f.netDebt, authored: !!doc.v2Display,
    scn: { driver: s.driver, exit: s.exitMetric, years: s.years, div: s.divIncluded, cases: view.scn.map((c, i) => ({ growth: c.growth, multiple: c.exitMultiple, start: c.driverStart, tgt: view.d.scenarios[i].tgt, total: view.d.scenarios[i].total })) },
  };
}

// items = [{ symbol, deal, val }] · หุ้นที่มีดีลค้างไม่นับ เพราะหน้ารายงานไม่แสดงมูลค่า
function methodFacts(items) {
  const xs = items.filter((x) => x.val && !x.deal), used = {}, src = { own: 0, all: 0 };
  let several = 0, mosN = 0, over0 = 0, over20 = 0, over30 = 0;
  for (const { val } of xs) {
    const fv = val.legs.filter((l) => l.role === 'fv');
    if (fv.length > 1) several++;
    for (const k of new Set(fv.map(methodKey))) used[k] = (used[k] || 0) + 1;
    for (const l of fv) if (l.inputs && l.inputs.multipleSource) { src.all++; if (/^median\d+y$/.test(l.inputs.multipleSource)) src.own++; }
    if (Number.isFinite(val.mos)) { mosN++; if (val.mos > 0) over0++; if (val.mos >= 20) over20++; if (val.mos >= 30) over30++; }
  }
  return { n: xs.length, several, single: xs.length - several, used, src, mosN, over0, over20, over30 };
}

// ตัวอย่างจริง: ต้องเป็น P/E + DDM น้ำหนักเท่ากัน เพื่อให้คนอ่านกดเครื่องคิดเลขตามได้ทุกบรรทัด
const SAMPLES = ['PTT', 'ADVANC'];
function sampleOk(x) {
  const v = x && x.val;
  if (!v || x.deal || v.authored || !(v.fv > 0) || !(v.px > 0)) return false;
  const fv = v.legs.filter((l) => l.role === 'fv'), pe = fv.find((l) => l.method === 'pe'), dd = fv.find((l) => l.method === 'ddm');
  return fv.length === 2 && !!pe && !!dd && pe.weight === dd.weight && pe.inputs.multiple > 0 && !(pe.inputs.base && pe.inputs.base !== 'eps') &&
    v.scn.driver === 'eps' && v.scn.exit === 'pe' && v.scn.cases.length === 3 && v.scn.cases.every((c) => [c.growth, c.multiple, c.start, c.tgt, c.total].every(Number.isFinite));
}
const pickSample = (items) => SAMPLES.map((s) => items.find((x) => x.symbol === s)).find(sampleOk) || items.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : 1)).find(sampleOk) || null;

const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const thDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${TH_MON[m - 1]} ${y + 543}`; };

function sampleHtml(x) {
  const v = x.val, M = (n) => money(n, v.currency), S = esc(x.symbol);
  const pe = v.legs.find((l) => l.role === 'fv' && l.method === 'pe'), dd = v.legs.find((l) => l.role === 'fv' && l.method === 'ddm');
  const eps = (pe.override && pe.override.eps) || v.eps, i = dd.inputs, dps = (dd.override && dd.override.dps) || v.dps;
  const e20 = v.fv * 0.8, rows = [['วิธี P/E', pe.value, ''], ['วิธี DDM', dd.value, ''], ['มูลค่าเหมาะสม', v.fv, 'f'], ['ราคาล่าสุด', v.px, 'p'], ['ราคาที่ MOS 20%', e20, 'e']];
  const top = Math.max(...rows.map((r) => r[1]));
  const normal = Number.isFinite(v.eps) && Math.abs(eps / v.eps - 1) > 0.05
    ? ` กำไร 12 เดือนล่าสุดคือ ${M(v.eps)} แต่รายงานไม่ใช้ตรงๆ เพราะ${v.eps > eps ? 'สูง' : 'ต่ำ'}กว่าระดับปกติที่ประเมินไว้` : '';
  const near = Math.abs(v.mos) < 0.05, side = v.mos > 0 ? 'ต่ำกว่า' : 'สูงกว่า';
  const names = ['แย่', 'ปกติ', 'ดี'];
  return `<h2 id="example">ดูของจริง: หุ้น ${S}</h2>
<p>ตัวเลขในหัวข้อนี้ดึงจาก<a href="/${encodeURIComponent(x.symbol)}">รายงานหุ้น ${S} (${esc(shortName(x.name || x.symbol, x.symbol))})</a> ใช้ราคาปิดวันที่ ${thDate(v.priceDate)} และจะเปลี่ยนตามรายงานเอง</p>
<ol>
<li><b>วิธี P/E</b> กำไรต่อหุ้น ${M(eps)} × ${r2(pe.inputs.multiple)} เท่า ได้ <b>${M(pe.value)}</b>${normal}</li>
<li><b>วิธี DDM</b> ปันผล${i.d1 != null ? `ปีหน้า ${M(i.d1)}` : ` ${M(dps)} โตอีก ${r2(i.g)}%`} ÷ (ผลตอบแทนที่ต้องการ ${r2(i.r)}% − โตปีละ ${r2(i.g)}%) ได้ <b>${M(dd.value)}</b></li>
<li><b>รวม</b> เฉลี่ยสองวิธี ได้มูลค่าเหมาะสม <b>${M(v.fv)}</b></li>
<li><b>เทียบราคา</b> ราคา ${M(v.px)} ${near ? 'ใกล้เคียงมูลค่า' : side + 'มูลค่า'} MOS จึงเท่ากับ <b>${pct(v.mos)}</b></li>
</ol>
<div class="mbar" role="img" aria-label="${esc(rows.map((r) => `${r[0]} ${M(r[1])}`).join(' · '))}">
${rows.map(([l, n, c]) => `<div><span>${l}</span><i><u${c ? ` class="${c}"` : ''} style="width:${Math.round(n / top * 1000) / 10}%"></u></i><b>${M(n)}</b></div>`).join('\n')}
</div>
<p>${near ? 'ราคาแทบเท่ากับมูลค่าที่ประเมินไว้ จึงยังไม่มีส่วนเผื่อ' : v.mos > 0 ? (v.mos >= 20 ? 'ราคาอยู่ต่ำกว่าระดับ MOS 20% แล้ว' : `ราคาต่ำกว่ามูลค่าแล้ว แต่ส่วนเผื่อยังไม่ถึง 20% ซึ่งต้องรอราคาไม่เกิน ${M(e20)}`) : `ราคานี้ยังไม่มีส่วนเผื่อ ถ้าต้องการ MOS 20% ราคาต้องไม่เกิน ${M(e20)}`} ถ้าคุณเชื่อว่ากำไรจะสูงกว่าที่รายงานใช้ มูลค่าของคุณก็จะสูงกว่านี้ เหตุผลเบื้องหลังตัวเลขจึงสำคัญกว่าตัวเลข</p>
@@SCN@@<div class="abt"><table>
<thead><tr><th scope="col">หุ้น ${S}</th>${names.map((n) => `<th scope="col">กรณี${n}</th>`).join('')}</tr></thead>
<tbody>
<tr><td>กำไรต่อหุ้นโตต่อปี</td>${v.scn.cases.map((c) => `<td>${pct(c.growth)}</td>`).join('')}</tr>
<tr><td>P/E ในปีที่ ${v.scn.years}</td>${v.scn.cases.map((c) => `<td>${r2(c.multiple)} เท่า</td>`).join('')}</tr>
<tr><td>ราคาในปีที่ ${v.scn.years}</td>${v.scn.cases.map((c) => `<td>${M(c.tgt)}</td>`).join('')}</tr>
<tr><td>ผลตอบแทนรวม ${v.scn.years} ปี${v.scn.div ? ' (รวมปันผล)' : ''}</td>${v.scn.cases.map((c) => `<td><b>${pct(c.total)}</b></td>`).join('')}</tr>
</tbody></table></div>
<p>ทั้งสามกรณีเริ่มจากกำไรต่อหุ้น ${M(v.scn.cases[0].start)} และคิดผลตอบแทนจากราคาล่าสุด</p>`;
}

const CALC = [['px', 'ราคาหุ้น', 44], ['eps', 'กำไรต่อหุ้น', 5], ['pe', 'P/E ที่เหมาะสม (เท่า)', 12], ['d', 'ปันผลปีหน้าต่อหุ้น', 2.5], ['r', 'ผลตอบแทนที่ต้องการ (%)', 9], ['g', 'ปันผลโตต่อปี (%)', 4]];
// สูตรเดียวกับ legs.js (pe · ddm แบบ d1) · build-test รันสคริปต์นี้เทียบกับ legValue
const CALC_JS = `(function(){
var f=document.getElementById('mc'),$=function(i){return document.getElementById(i)},fmt=function(v){return v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
function run(){
var v={},bad='';['px','eps','pe','d','r','g'].forEach(function(k){var t=$('m-'+k).value.trim();v[k]=t===''?NaN:Number(t)});
var a=v.eps*v.pe,b=v.d/((v.r-v.g)/100);
if(!(v.px>0))bad='ใส่ราคาหุ้นที่มากกว่า 0';
else if(!(a>0))bad='วิธี P/E ใช้ได้เมื่อกำไรและตัวคูณมากกว่า 0';
else if(!(v.d>0))bad='วิธี DDM ใช้ได้กับหุ้นที่จ่ายปันผล';
else if(!(v.r>v.g))bad='ผลตอบแทนที่ต้องการต้องมากกว่าอัตราโต ไม่เช่นนั้นสูตรใช้ไม่ได้';
var ok=!bad,m=(a+b)/2,s=ok?1-v.px/m:0,out={a:a,b:b,m:m,e2:m*0.8,e3:m*0.7};
Object.keys(out).forEach(function(k){$('o-'+k).textContent=ok?fmt(out[k]):'–'});
$('o-s').textContent=ok?(Math.round(s*1000)/10+'%').replace('-','−'):'–';
$('o-n').textContent=bad||(Math.max(a,b)/Math.min(a,b)>2?'สองวิธีห่างกันเกิน 2 เท่า ค่าเฉลี่ยนี้ยังเชื่อไม่ได้ ควรทบทวนตัวเลขที่ใส่':s>0?'ราคาต่ำกว่ามูลค่าที่คุณประเมิน':s<0?'ราคาสูงกว่ามูลค่าที่คุณประเมิน':'ราคาเท่ากับมูลค่าที่คุณประเมิน');
}
f.addEventListener('input',run);f.addEventListener('submit',function(e){e.preventDefault()});run();
})();`;
const calcHtml = () => `<h2 id="calc">ลองคิดเอง</h2>
<p>ตัวเลขที่ใส่ไว้เป็นตัวอย่างสมมติ ลองเปลี่ยนทีละช่องเพื่อดูว่ามูลค่าขยับมากแค่ไหน เช่น ลดปันผลโตต่อปีจาก 4 เป็น 3</p>
<form class="mcalc" id="mc" autocomplete="off">
<div class="mi">${CALC.map(([k, l, v]) => `<label for="m-${k}">${l}<input id="m-${k}" type="number" inputmode="decimal" step="any" value="${v}"></label>`).join('')}</div>
<div class="mo" aria-live="polite">
<dl><div><dt>วิธี P/E</dt><dd id="o-a">60.00</dd></div><div><dt>วิธี DDM</dt><dd id="o-b">50.00</dd></div><div class="big"><dt>มูลค่าเหมาะสม</dt><dd id="o-m">55.00</dd></div><div class="big"><dt>MOS</dt><dd id="o-s">20%</dd></div><div><dt>ราคาที่ MOS 20%</dt><dd id="o-e2">44.00</dd></div><div><dt>ราคาที่ MOS 30%</dt><dd id="o-e3">38.50</dd></div></dl>
<p id="o-n">ราคาต่ำกว่ามูลค่าที่คุณประเมิน</p>
</div>
</form>`;

const STEPS = [['data', 'ตรวจตัวเลข', 'เทียบราคาและกำไรจากหลายแหล่ง'], ['methods', 'เลือกวิธี', 'ให้เหมาะกับธุรกิจ'], ['combine', 'รวมผล', 'ได้มูลค่าเหมาะสมค่าเดียว'], ['mos', 'เทียบราคา', 'ได้ MOS และจุดเข้าซื้อ'], ['future', 'มองไป 3 ปี', 'กรณีแย่ ปกติ และดี']];

function methodPage(items) {
  const f = methodFacts(items), x = pickSample(items), used = (k) => f.used[k] || 0;
  const rows = METHODS.filter((m) => used(m.key)).sort((a, b) => used(b.key) - used(a.key));
  const [ex, scn] = x ? sampleHtml(x).split('@@SCN@@') : ['', ''];
  const body = `<ol class="msteps">${STEPS.map(([id, t, d], i) => `<li><a href="#${id}">${ART.icon('site', 'method-' + id, 48)}<i>${i + 1}</i><b>${t}</b><span>${d}</span></a></li>`).join('')}</ol>
<p>คำถามที่รายงานทุกหน้าพยายามตอบคือ ถ้าซื้อธุรกิจนี้ทั้งบริษัท ราคาเท่าไรจึงสมเหตุผล ตัวเลขที่ได้เรียกว่ามูลค่าเหมาะสม (Fair Value) เป็นการประมาณจากสมมติฐาน ไม่ใช่ราคาที่ตลาดต้องไปถึง</p>
<p>พบตัวเลขหรือวิธีคิดที่ผิด <a href="${SF.errorMail('วิธีประเมินมูลค่า')}">รายงานข้อผิดพลาด</a></p>
<h2 id="data">1. ตรวจตัวเลขตั้งต้น</h2>
<p>มูลค่าจะดีได้ไม่เกินตัวเลขที่ใส่เข้าไป ราคาและกำไรต่อหุ้นจึงต้องเทียบอย่างน้อย 2 แหล่ง ถ้าราคาต่างกันเกิน 5% ต้องหาแหล่งที่สามก่อนทำต่อ แหล่งที่ใช้จริงเขียนไว้ท้ายรายงานแต่ละหน้า</p>
<p>จากนั้นแยก<b>กำไรปกติ</b>ออกจากกำไรที่เกิดครั้งเดียว เช่น ขายที่ดินหรือค่าเงินช่วย ธุรกิจที่ขึ้นลงตามรอบ เช่น น้ำมันหรือเดินเรือ จะดูกำไรเฉลี่ยหลายปีแทนปีที่ดีที่สุด ไม่เช่นนั้นหุ้นจะดูถูกเกินจริงตอนที่กำไรกำลังจะลดลง</p>
<h2 id="methods">2. เลือกวิธีให้เหมาะกับธุรกิจ</h2>
<p>ไม่มีวิธีเดียวที่ใช้ได้กับทุกบริษัท ธนาคารกับบริษัทซอฟต์แวร์มีสิ่งที่ควรวัดต่างกัน ตารางนี้นับจากรายงาน ${int(f.n)} ฉบับในเว็บ${items.length > f.n ? ` ไม่รวม ${int(items.length - f.n)} ฉบับที่มีข้อเสนอซื้อกิจการ เพราะราคาอิงข้อเสนอแทนมูลค่าที่ประเมิน` : ''}</p>
<div class="abt mt"><table>
<thead><tr><th scope="col">วิธี</th><th scope="col">คิดจากอะไร</th><th scope="col">เหมาะกับ</th><th scope="col" class="n">ใช้ในรายงาน</th></tr></thead>
<tbody>
${rows.map((m) => `<tr><td><b>${m.href ? `<a href="${m.href}">${m.name}</a>` : m.name}</b></td><td data-l="คิดจาก">${m.how}</td><td data-l="เหมาะกับ">${m.fit}</td><td class="n" data-l="ใช้ในรายงาน">${int(used(m.key))} ฉบับ</td></tr>`).join('\n')}
</tbody></table></div>
<p>รายงานหนึ่งฉบับใช้ได้หลายวิธี ผลรวมในตารางจึงมากกว่าจำนวนรายงาน${used('other') ? ` อีก ${int(used('other'))} ฉบับใช้วิธีเฉพาะทาง เช่น คิดมูลค่าแยกทีละธุรกิจแล้วบวกกัน` : ''}</p>
<h3>ตัวคูณมาจากไหน</h3>
<p>ตัวคูณคือจำนวนเท่าที่ยอมจ่ายต่อกำไรหรือยอดขาย 1 บาท${f.src.all ? ` ราว ${Math.round(f.src.own / f.src.all * 100)}% ของตัวคูณในเว็บใช้ค่ากลางย้อนหลังของหุ้นตัวนั้นเอง ส่วนใหญ่ 5 ปี ที่เหลือเทียบบริษัทใกล้เคียงหรือเป็นสมมติฐานที่เขียนเหตุผลไว้` : ''} ตัวคูณของราคาวันนี้ใช้เป็นบริบทได้ แต่ไม่นำมาคิดมูลค่า เพราะจะได้ราคาวันนี้กลับมาเสมอ และบอกไม่ได้ว่าถูกหรือแพง</p>
<h3>ผลตอบแทนที่ต้องการกับอัตราโต</h3>
<p>วิธี DDM และ DCF ต้องสมมติสองอย่างนี้ ผลตอบแทนที่ต้องการคือสิ่งที่ผู้ลงทุนควรได้ต่อปีเมื่อคิดความเสี่ยงของหุ้นแล้ว ยิ่งเสี่ยงยิ่งสูง และมูลค่ายิ่งต่ำ ทั้งสองค่าเปลี่ยนนิดเดียวก็ทำให้ผลขยับมาก รายงานจึงเขียนไว้ให้เห็นว่าใช้เท่าไร</p>
<h2 id="combine">3. รวมเป็นมูลค่าเดียว</h2>
<p>รายงานแสดงผลอย่างน้อย 2 วิธีเพื่อให้ตรวจกันเอง ตอนนี้ ${int(f.several)} ฉบับนำผลมากกว่าหนึ่งวิธีมาเฉลี่ย${f.single ? ` ส่วนอีก ${int(f.single)} ฉบับมีวิธีเดียวที่น่าเชื่อถือพอ จึงแสดงวิธีอื่นไว้ประกอบเท่านั้น` : ''} หลักที่ใช้มี 3 ข้อ</p>
<ul>
<li><b>วิธีที่พึ่งสมมติฐานชุดเดียวกันนับเป็นเสียงเดียว</b> เช่น DDM กับ DCF ที่ใช้อัตราโตเดียวกัน จะไม่ได้น้ำหนักเพิ่มเพียงเพราะมีสองวิธี</li>
<li><b>ผลห่างกันเกิน 2 เท่าต้องหาสาเหตุก่อน</b> ค่าเฉลี่ยของสองตัวเลขที่ขัดกันมากไม่มีวิธีไหนรองรับจริง</li>
<li><b>MOS เกิน ±40% ต้องมีหลักฐานจากตลาดยืนยัน</b> เช่น ตัวคูณย้อนหลังที่ชี้ไปทางเดียวกัน ถ้าไม่มี ระบบจะเตือนให้ตรวจซ้ำ และควรอ่านตัวเลขนั้นอย่างระวัง</li>
</ul>
<p>เป้าหมายของนักวิเคราะห์สำนักอื่นแสดงไว้ให้เทียบ แต่ไม่นำมาคิดมูลค่า</p>
<h2 id="mos">4. เทียบราคา: MOS และจุดเข้าซื้อ</h2>
<p><b>MOS = 1 − (ราคา ÷ มูลค่าเหมาะสม)</b> คือส่วนเผื่อไว้ในกรณีที่เราประเมินผิด ค่าบวกแปลว่าราคาต่ำกว่ามูลค่า ค่าลบแปลว่าสูงกว่า</p>
<div class="abt"><table>
<thead><tr><th scope="col">MOS</th><th scope="col">ถ้ามูลค่า 100 บาท</th><th scope="col">รายงานเรียกว่า</th><th scope="col" class="n">หุ้นที่ถึงระดับนี้</th></tr></thead>
<tbody>
<tr><td>มากกว่า 0%</td><td>ต่ำกว่า 100 บาท</td><td>เริ่มทยอยสะสม</td><td class="n">${int(f.over0)} ตัว</td></tr>
<tr><td>20% ขึ้นไป</td><td>ไม่เกิน 80 บาท</td><td>น่าสนใจ</td><td class="n">${int(f.over20)} ตัว</td></tr>
<tr><td>30% ขึ้นไป</td><td>ไม่เกิน 70 บาท</td><td>ถูกมาก</td><td class="n">${int(f.over30)} ตัว</td></tr>
</tbody></table></div>
<p>นับจากหุ้น ${int(f.mosN)} ตัวที่มี MOS ตามราคาล่าสุดในเว็บ แต่ละแถวรวมแถวที่อยู่ถัดลงไปด้วย ดูรายชื่อได้ที่ <a href="/rank/th-undervalued">หุ้นไทย</a>และ<a href="/rank/us-undervalued">หุ้นสหรัฐ</a>ที่ราคาต่ำกว่ามูลค่า</p>
<p>ชื่อระดับเป็นป้ายจากสูตร ไม่ใช่คำแนะนำให้ซื้อ และจุดเข้าซื้อไม่ใช่การทำนายว่าราคาจะลงไปถึง</p>
${ex ? ex.trimEnd() + '\n' : ''}${calcHtml()}
<h2 id="future">5. มองไป 3 ปี</h2>
<p>มูลค่าเหมาะสมบอกว่าวันนี้ถูกหรือแพง ส่วนนี้ตอบอีกคำถามคือ ถ้าถือไป 3 ปีจะเป็นอย่างไร รายงานคิด 3 กรณี แต่ละกรณีกำหนดว่ากำไรโตปีละเท่าไร และตลาดให้ตัวคูณเท่าไรในปีสุดท้าย</p>
${scn}
<p>ดูกรณีแย่ก่อนเสมอ แล้วถามว่ารับได้ไหมถ้าเกิดขึ้นจริง ทั้งสามกรณีเป็นสมมติฐาน ไม่ใช่การรับประกัน และผลจริงอาจแย่กว่ากรณีแย่ได้</p>
<h2 id="updates">ตัวเลขไหนเปลี่ยนเมื่อไร</h2>
<div class="abt"><table>
<thead><tr><th scope="col">ตัวเลข</th><th scope="col">เปลี่ยนเมื่อไร</th></tr></thead>
<tbody>
<tr><td>ราคา</td><td>อัตโนมัติทุกวันด้วยราคาปิด ไม่ใช่ราคาระหว่างวัน</td></tr>
<tr><td>MOS, P/E, อัตราปันผล และผลตอบแทน 3 ปี</td><td>คิดใหม่ทันทีที่ราคาเปลี่ยน</td></tr>
<tr><td>มูลค่าเหมาะสมและสมมติฐาน</td><td>เมื่อวิเคราะห์ใหม่ เช่น หลังมีงบหรือเหตุการณ์สำคัญ ไม่ขยับตามราคารายวัน</td></tr>
</tbody></table></div>
<p>ถ้าราคาขยับเกิน 15% จากครั้งก่อน หรือดูเหมือนมีการแตกพาร์ ระบบจะเก็บค่าเดิมไว้และส่งเข้าคิวตรวจก่อน ให้ดูวันที่วิเคราะห์ในรายงานทุกครั้ง ถ้าบริษัทประกาศงบหลังวันนั้น มูลค่ายังไม่ได้นับงบใหม่</p>
<h2 id="limits">ข้อจำกัดที่ควรรู้</h2>
<ul>
<li><b>สมมติฐานผิด มูลค่าก็ผิดตาม</b> โดยเฉพาะบริษัทที่ยังไม่มีกำไรหรือโตเร็วมาก</li>
<li><b>ถูกไม่ได้แปลว่าจะขึ้น</b> บางครั้งตลาดรู้ความเสี่ยงที่รายงานยังไม่ได้นับ อ่านเรื่อง<a href="/knowledge/value#g-value-trap">กับดักหุ้นถูก</a></li>
<li><b>หุ้นที่มีดีลซื้อกิจการค้างอยู่จะไม่แสดงมูลค่าและ MOS</b> เพราะราคาขึ้นกับเงื่อนไขของดีล</li>
<li><b>บทวิเคราะห์และสมมติฐานเขียนโดย AI</b> ส่วนการคำนวณทำโดยโปรแกรม อ่านรายละเอียดที่ <a href="/info/about">เกี่ยวกับ${BRAND}</a></li>
</ul>
<p>ข้อมูลทั้งหมดมีไว้เพื่อการศึกษา ไม่ใช่คำแนะนำให้ซื้อหรือขาย</p>
<script>${CALC_JS}</script>`;
  return {
    dir: 'info', slug: 'method', href: '/info/method', label: 'วิธีประเมินมูลค่า', title: 'วิธีประเมินมูลค่าหุ้น: Fair Value, MOS และจุดเข้าซื้อ',
    desc: `วิธีที่${BRAND}หามูลค่าเหมาะสม (Fair Value) MOS และจุดเข้าซื้อ พร้อมตัวอย่างจากหุ้นจริง เครื่องคิดเลข และข้อจำกัดที่ควรรู้`,
    lead: 'จากงบการเงินถึงจุดเข้าซื้อใน 5 ขั้น พร้อมตัวอย่างหุ้นจริงและเครื่องคิดเลขให้ลองเอง',
    style: ABOUT_CSS + CSS, body,
  };
}

const CSS = `
  .doc h2{scroll-margin-top:14px;margin-top:34px;font-size:21px;line-height:1.45}
  .doc h3{font-size:17px;color:var(--ink);margin:18px 0 4px}
  .doc b{color:var(--ink)}
  .abt .n{text-align:right;white-space:nowrap;padding-right:0;font-variant-numeric:tabular-nums}
  .doc .msteps{list-style:none;padding:0;margin:14px 0 18px;max-width:none;display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
  .doc .msteps li{margin:0}
  .msteps a{display:block;height:100%;box-sizing:border-box;padding:14px;border-radius:14px;background:rgba(21,87,176,.07);color:var(--ink-2);text-decoration:none;font-size:14px;line-height:1.5}
  .msteps a:hover b{color:#1557b0}
  .msteps i{display:block;width:28px;height:28px;margin-bottom:8px;border-radius:50%;background:#1557b0;color:#fff;font-style:normal;font-weight:700;text-align:center;line-height:28px}
  .msteps b{display:block;font-size:15.5px}
  .msteps li>*{position:relative}.msteps img{position:absolute;right:10px;top:8px;width:42px;height:42px;mix-blend-mode:multiply}
  .mbar{margin:16px 0 18px;font-size:15px;line-height:1.4}
  .mbar>div{display:grid;grid-template-columns:128px 1fr 84px;gap:12px;align-items:center;padding:5px 0}
  .mbar i{display:block;height:16px;border-radius:8px;background:var(--line-2)}
  .mbar u{display:block;height:100%;border-radius:8px;background:#8fb0db}
  .mbar .f{background:#1557b0}.mbar .p{background:#c26a00}.mbar .e{background:#137333}
  .mbar b{text-align:right;font-variant-numeric:tabular-nums}
  .mcalc{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:14px 0 20px;padding:20px;border-radius:16px;background:rgba(21,87,176,.06)}
  .mi{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:end;align-content:start}
  .mi label{font-size:14px;line-height:1.4;color:var(--ink-2)}
  .mi input{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:9px 12px;border:1px solid #8a94a3;border-radius:10px;background:#fff;color:#1a1d21;font:inherit;font-size:16px}
  .mi input:focus-visible{outline:2px solid #1557b0;outline-offset:1px}
  .mo dl{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:10px 16px}
  .mo dt{font-size:14px;line-height:1.4}
  .mo dd{margin:0;font-size:17px;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
  .mo .big dd{font-size:26px;line-height:1.3;color:#1557b0}
  .doc .mo p{margin:12px 0 0;font-size:14.5px;line-height:1.6}
  @media(max-width:720px){.doc .msteps{grid-template-columns:1fr;gap:8px}.msteps a{display:grid;grid-template-columns:28px 1fr;column-gap:12px;padding:10px 14px}.msteps i{grid-row:span 2;margin:0;align-self:center}.msteps img{top:50%;transform:translateY(-50%)}.msteps li>:has(img){padding-right:68px}.mcalc{grid-template-columns:1fr;padding:16px}}
  @media(max-width:560px){.mbar>div{grid-template-columns:104px 1fr 72px;gap:8px;font-size:14px}
  .mt thead{display:none}.mt table,.mt tbody,.mt tr,.mt td{display:block}.mt tr{padding:10px 0;border-bottom:1px solid var(--line-2)}.mt td{padding:1px 0;border:0}.mt td.n{text-align:left}.mt td[data-l]::before{content:attr(data-l) ": ";color:var(--muted)}}
`;

module.exports = { METHODS, methodKey, valuationOf, methodFacts, pickSample, methodPage, CALC_JS, CSS };
