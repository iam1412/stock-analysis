'use strict';
/**
 * screener-page.js — หน้า /all/screen คัดกรองหุ้นด้วยตัวเลข
 * โครงและตัวกรองอยู่ใน HTML ผลลัพธ์สร้างในเบราว์เซอร์จาก /data/screen.json (tools/screen-data.js)
 * ผลคือ "หุ้นที่ตรงกับตัวกรอง" ไม่ใช่คำแนะนำ: ไม่มีคะแนน ค่าเริ่มต้นเรียงตามชื่อย่อ และบอกจำนวนหุ้นที่ไม่มีข้อมูลทุกครั้ง
 */
const ART = require('./art.js'), SD = require('./screen-data.js');
const PAGE = { href: '/all/screen', label: 'คัดกรองหุ้น' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const PRESETS = [
  ['MOS 20% ขึ้นไป', 'mos=20..&sort=-mos'],
  ['ปันผล 5% ขึ้นไป', 'yield=5..&sort=-yield'],
  ['P/E ไม่เกิน 10', 'pe=..10&sort=pe'],
  ['ROE 20% ขึ้นไป', 'roe=20..&sort=-roe'],
  ['MOS 10% และปันผล 3% ขึ้นไป', 'mos=10..&yield=3..&sort=-yield'],
  ['หุ้นไทย 1 แสนล้านบาทขึ้นไป', 'market=TH&cap=100000..&sort=-cap'],
];
// [คีย์, ชื่อ, หน่วย, ตัวอย่างต่ำสุด, ตัวอย่างสูงสุด, คำอธิบายสั้น]
const RANGES = [
  ['mos', 'MOS', '%', '20', '', 'ราคาต่ำกว่ามูลค่าเหมาะสมเท่าไร'],
  ['pe', 'P/E', 'เท่า', '', '15', 'ราคาเทียบกำไรต่อหุ้น'],
  ['yield', 'ปันผล', '%', '3', '', 'ปันผลต่อปีเทียบราคา'],
  ['roe', 'ROE', '%', '15', '', 'กำไรเทียบเงินของผู้ถือหุ้น'],
  ['cap', 'มูลค่าตลาด', 'ล้าน', '', '', 'เลือกตลาดก่อน เพราะคนละสกุลเงิน'],
];

const CSS = `
  .scf{margin-top:20px;background:var(--card);border-radius:18px;box-shadow:var(--shadow)}
  .scf>summary{display:flex;align-items:center;min-height:56px;padding:8px 22px;box-sizing:border-box;cursor:pointer;list-style:none;font-size:17px;font-weight:700;color:var(--ink)}
  .scf>summary::-webkit-details-marker{display:none}
  .scf>summary small{margin-left:8px;font-size:14px;font-weight:500;color:#3b5274}
  .scf>summary::after{content:"";flex:none;width:8px;height:8px;margin:-5px 4px 0 auto;border:solid #1557b0;border-width:0 2px 2px 0;transform:rotate(45deg)}.scf[open]>summary::after{transform:rotate(-135deg);margin-top:5px}
  .scb{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 26px;padding:2px 22px 20px}
  .scb fieldset{min-width:0;margin:0;padding:0;border:0}.scb legend,.scb .scl{display:block;padding:0;font-size:15px;font-weight:600;color:var(--ink)}
  .scb small{display:block;font-size:13.5px;line-height:1.5;color:var(--muted)}
  .scr{display:flex;align-items:center;gap:8px;margin-top:6px;color:var(--ink-2);font-size:15px}
  .scb :is(input[type=text],select){width:100%;min-width:0;min-height:44px;box-sizing:border-box;padding:8px 12px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #8a94a3;border-radius:11px}
  .scb select{margin-top:6px}.scb input[aria-invalid=true]{border:2px solid #b3261e;background:#fdf3f2}.scb input:disabled{background:#eef1f6;color:#566580}
  .scr i{flex:none;font-style:normal;min-width:1.6em}
  .scm{display:flex;gap:6px;margin-top:6px}.scm label{position:relative;flex:1}.scm input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
  .scm span{display:flex;align-items:center;justify-content:center;min-height:44px;padding:4px 8px;box-sizing:border-box;border-radius:11px;border:1px solid #8a94a3;font-size:15px;font-weight:600;color:var(--ink-2)}
  .scm input:checked+span{background:#1557b0;border-color:#1557b0;color:#fff}
  .scb .ck{display:flex;align-items:center;gap:10px;min-height:44px;font-size:15px;color:var(--ink-2);cursor:pointer}.scb .ck input{width:20px;height:20px;margin:0;accent-color:#1557b0}
  .sce{grid-column:1/-1;margin:0;font-size:14.5px;color:#a3231a}.sce:empty{display:none}
  .scp{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}.scp a,.scbt{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 16px;box-sizing:border-box;border:1px solid #c3d4ee;border-radius:12px;background:#eef4fd;color:#1557b0;font:600 15px/1.4 var(--display);text-decoration:none;cursor:pointer}
  .scbt[hidden]{display:none}.scp a:hover,.scbt:hover{background:#dce8fb}.scp a[aria-current]{background:#1557b0;border-color:#1557b0;color:#fff}
  .sch{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:26px 4px 0}.sch h2{flex:1 1 260px;margin:0;font-size:21px;line-height:1.4;color:var(--ink)}
  .scs{display:none;align-items:center;gap:8px;font-size:15px;color:var(--ink-2)}.scs select{min-height:44px;padding:6px 10px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #8a94a3;border-radius:11px}
  .scn{margin:6px 4px 0;font-size:14.5px;line-height:1.65;color:var(--ink-2);max-width:88ch}.scn:empty{display:none}.scn button{all:unset;cursor:pointer;color:#1557b0;text-decoration:underline;text-underline-offset:3px;padding:10px 0}
  :is(.scf,.scp,.sch,.scn,.sct,.scw) :focus-visible,.scm input:focus-visible+span,.scbt:focus-visible{outline:3px solid #1557b0;outline-offset:2px}
  .sct{margin-top:14px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);overflow-x:auto}.sct:empty{display:none}.sct[aria-busy=true]:empty{display:block;min-height:100vh}
  .sct table{width:100%;border-collapse:collapse;font-size:15px}
  .sct :is(th,td){padding:9px 12px;text-align:right;white-space:nowrap;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;color:var(--ink)}
  .sct :is(th,td):first-child{text-align:left;white-space:normal;padding-left:20px}.sct td:first-child{min-width:190px}.sct tr:last-child td{border-bottom:0}
  .sct thead th{font-size:13.5px;font-weight:600;background:#e7effb;color:#29446a}.sct th button{all:unset;cursor:pointer;min-height:44px;white-space:nowrap}.sct th button::after{content:" ↕";color:#566580;font-weight:400}.sct th[aria-sort] button{color:#1557b0}.sct th[aria-sort=descending] button::after{content:" ▼";color:inherit}.sct th[aria-sort=ascending] button::after{content:" ▲";color:inherit}
  .sct a{color:var(--ink-2);text-decoration:none;line-height:1.45}.sct a b{color:var(--ink);margin-right:5px}.sct a:hover,.sct a:hover b{color:#1557b0}
  .sct td small{display:block;font-size:12.5px;line-height:1.4;color:#566580}.sct .gflag{display:inline-block;vertical-align:-2px;margin-right:7px}
  .scw{margin-top:14px;padding:30px 22px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);text-align:center;color:var(--ink-2);font-size:16px;line-height:1.7}.scw[hidden]{display:none}.scw .scbt{margin-top:10px}
  .scx{display:flex;justify-content:center;margin-top:16px}.scx[hidden]{display:none}
  @media(max-width:1023px){.scb{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(max-width:759px){
    .scf>summary{padding:8px 18px}.scb{grid-template-columns:minmax(0,1fr);gap:16px;padding:2px 18px 18px}
    .scs{display:flex}.sch h2{flex-basis:100%;font-size:19px}
    .sct{background:none;box-shadow:none;border-radius:0;overflow:visible}.sct table,.sct tbody{display:block}.sct thead{display:none}
    .sct tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 10px;margin-bottom:10px;padding:13px 16px;border-radius:16px;background:var(--card);box-shadow:var(--shadow)}
    .sct td{padding:0;border:0;text-align:left;white-space:normal;font-size:16px;line-height:1.4}.sct td:first-child{grid-column:1/-1;padding:0;min-width:0}.sct td:first-child a{display:flex;align-items:center;min-height:32px}
    .sct td[data-l]::before{content:attr(data-l);display:block;font-size:13px;color:#566580}.sct td:nth-child(2){order:0}
  }`;

const range = ([k, label, unit, lo, hi, sub]) => `<fieldset><legend>${label}</legend><small id="sd-${k}">${sub}</small><div class="scr">` +
  ['ต่ำสุด', 'สูงสุด'].map((w, i) => `<input type="text"${k === 'mos' ? '' : ' inputmode="decimal"'} data-k="${k}" data-i="${i}" maxlength="14" autocomplete="off" placeholder="${[lo, hi][i] ? 'เช่น ' + [lo, hi][i] : w}" aria-label="${label} ${w}" aria-describedby="sd-${k}">`).join('ถึง') + `<i${k === 'cap' ? ' id="scu"' : ''}>${unit}</i></div></fieldset>`;

/** o = { total, cats:[{slug,label,n}], themes:[{slug,label,category,n}] } */
function page(o) {
  const own = (c) => o.themes.filter((t) => t.category === c), left = o.themes.filter((t) => !o.cats.some((c) => c.slug === t.category));
  const opt = (t) => `<option value="t:${t.slug}">${esc(t.label)} (${t.n})</option>`;
  return {
    ...PAGE, ...ART.headIcon('site', 'step-analyse'), h1: PAGE.label, type: 'WebPage', style: CSS,
    title: 'คัดกรองหุ้นไทยและหุ้นสหรัฐ ด้วย MOS P/E ปันผล และ ROE',
    desc: `คัดกรองหุ้นไทยและหุ้นสหรัฐ ${o.total.toLocaleString('en-US')} ตัว ตามธุรกิจ ธีม MOS P/E อัตราปันผล ROE และมูลค่าตลาด ใช้ฟรี ส่งลิงก์ผลให้คนอื่นเปิดต่อได้`,
    lead: `ใส่ตัวเลขที่ต้องการ แล้วดูว่าหุ้นตัวไหนตรงบ้าง จากรายงาน <b>${o.total.toLocaleString('en-US')}</b>&nbsp;ตัว`,
    body: `    <noscript><p class="rnote">หน้านี้ต้องเปิด JavaScript เพื่อคัดกรอง หรือดูตารางทั้งหมดที่ <a href="/all/th">หุ้นไทย</a> และ <a href="/all/us">หุ้นสหรัฐ</a></p></noscript>
    <nav class="scp" id="scp" aria-label="ตัวกรองสำเร็จรูป">${PRESETS.map(([n, q]) => `<a rel="nofollow" href="${PAGE.href}?${esc(q)}">${esc(n)}</a>`).join('')}</nav>
    <details class="scf" id="scf" open><summary>ตัวกรอง<small id="sca"></small></summary><form class="scb" id="scb">
      <fieldset><legend>ตลาด</legend><div class="scm">${[['', 'ทั้งหมด'], ['TH', 'ไทย'], ['US', 'สหรัฐ']].map(([v, n], i) => `<label><input type="radio" name="mk" value="${v}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('')}</div></fieldset>
      <div><label class="scl" for="scg">ธุรกิจหรือธีม</label><select id="scg" autocomplete="off"><option value="">ทุกธุรกิจ</option>${o.cats.map((c) => `<optgroup label="${esc(c.label)}"><option value="g:${c.slug}">ทั้งหมวด${esc(c.label)} (${c.n})</option>${own(c.slug).map(opt).join('')}</optgroup>`).join('')}${left.length ? `<optgroup label="อื่นๆ">${left.map(opt).join('')}</optgroup>` : ''}</select></div>
      ${RANGES.map(range).join('\n      ')}
      <div><span class="scl">หุ้นที่กำลังถูกซื้อกิจการ</span><label class="ck"><input type="checkbox" id="scd">รวมด้วย (ไม่มีค่า MOS)</label></div>
      <p class="sce" id="sce" role="alert"></p>
    </form></details>
    <script>if(matchMedia('(max-width:759px)').matches)document.getElementById('scf').open=false</script>
    <div class="sch"><h2 id="sch" role="status">กำลังโหลดข้อมูลหุ้น</h2><label class="scs">เรียง <select id="sco" autocomplete="off"><option value="">ชื่อย่อ</option><option value="-mos">MOS มากไปน้อย</option><option value="pe">P/E น้อยไปมาก</option><option value="-yield">ปันผลมากไปน้อย</option><option value="-roe">ROE มากไปน้อย</option><option value="-cap">มูลค่าตลาดมากไปน้อย</option></select></label><button type="button" class="scbt" id="scc" hidden>ล้างตัวกรอง</button><button type="button" class="scbt" id="scl">คัดลอกลิงก์</button></div>
    <p class="scn" id="scn"></p>
    <div class="sct" id="sct" aria-busy="true"></div>
    <div class="scw" id="scw" hidden></div>
    <div class="scx" id="scx" hidden><button type="button" class="scbt">ดูเพิ่ม</button></div>
    <p class="rnote" id="scq"></p>
    <p class="rnote">อยากดูสองสามตัวให้ละเอียดขึ้น วางตัวเลขข้างกันได้ที่<a href="/all/compare">เทียบหุ้นตัวต่อตัว</a></p>
    <p class="rnote">รายชื่อนี้มาจากตัวเลขที่คุณเลือกเท่านั้น ไม่ใช่คำแนะนำให้ซื้อหรือขาย ตัวเลขที่ดูดีอาจมาจากกำไรครั้งเดียวหรือราคาที่ตกแรง อ่านรายงานของหุ้นนั้นก่อนตัดสินใจ อ่านความหมายได้ที่ <a href="/info/mos">MOS</a> <a href="/info/pe">P/E</a> <a href="/info/roe">ROE</a> และ<a href="/info/dividend-yield">อัตราปันผล</a></p>
    <script>${JS}</script>`,
  };
}

const JS = `(function(){
${[SD.readScreen, SD.screenQuery, SD.runScreen].map(String).join('\n')}
var $=function(i){return document.getElementById(i)},MON=${JSON.stringify(MON)},D=null,F=null,err=false,dirty=false,timer=0,NAME={mos:'MOS',pe:'P/E',yield:'ปันผล',roe:'ROE',cap:'มูลค่าตลาด'};
var HEAD=[['หุ้น'],['ราคา'],['มูลค่าเหมาะสม'],['MOS','mos'],['P/E','pe'],['ปันผล','yield'],['ROE','roe'],['มูลค่าตลาด','cap']];
var fm=function(v,n){return v.toLocaleString('en-US',{minimumFractionDigits:n||0,maximumFractionDigits:n==null?2:n})};
function day(s){var a=s.split('-');return +a[2]+' '+MON[a[1]-1]+' '+(+a[0]+543)}
function sg(v,n){return(v<0?'−':'')+fm(Math.abs(v),n)+'%'}
function cap(v,mk){return(mk?'$':'฿')+(v>=1e6?fm(v/1e6)+' ล้านล้าน':fm(v,0)+' ล้าน')}
function el(t,x,c){var e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e}
function cell(l,v,note,role){var t=el('td',v);t.setAttribute('role','cell');t.setAttribute('data-l',l);if(note)t.appendChild(el('small',note));return t}
function none(r,k){var x=r[12];return k==='mos'&&x.indexOf('D')>=0?'มีดีลซื้อกิจการ':k==='pe'&&x.indexOf('L')>=0?'ขาดทุน':k==='pe'&&x.indexOf('O')>=0?'กำไรไม่ตรงงบล่าสุด':''}
function line(r){var tr=el('tr'),td=el('td'),a=el('a'),c=r[2]?'$':'฿',i=el('i',null,'gflag '+(r[2]?'us':'th')),s=el('span');tr.setAttribute('role','row');td.setAttribute('role','cell');
i.setAttribute('role','img');i.setAttribute('aria-label',r[2]?'หุ้นสหรัฐ':'หุ้นไทย');a.href='/'+encodeURIComponent(r[0]);s.appendChild(el('b',r[0]));if(r[1]!==r[0])s.appendChild(document.createTextNode(r[1]));a.appendChild(i);a.appendChild(s);td.appendChild(a);
if(r[12].indexOf('D')>=0)td.appendChild(el('small','กำลังถูกซื้อกิจการ'));tr.appendChild(td);
function pr(x){return c+fm(x,x<1?3:2)}
function v(x,f){return x===null?'ไม่มีข้อมูล':f(x)}
function w(k,x,f,n){var t=none(r,k);return cell(NAME[k],x===null?t||'ไม่มีข้อมูล':f(x),x===null?'':n)}
tr.appendChild(cell('ราคา',v(r[3],pr),r[13]?'ราคาวันที่ '+day(r[13]):''));
tr.appendChild(cell('มูลค่าเหมาะสม',r[4]===null&&r[12].indexOf('D')>=0?'มีดีลซื้อกิจการ':v(r[4],pr)));
tr.appendChild(w('mos',r[5],function(x){return sg(x,1)}));tr.appendChild(w('pe',r[6],function(x){return fm(x,2)}));tr.appendChild(w('yield',r[7],function(x){return sg(x,2)}));
tr.appendChild(w('roe',r[8],function(x){return sg(x,1)},r[12].indexOf('T')>=0?'ทุนต่ำมาก':''));tr.appendChild(w('cap',r[9],function(x){return cap(x,r[2])}));return tr}
function table(rows){var t=el('table'),h=el('thead'),tr=el('tr'),b=el('tbody');[t,h,tr,b].forEach(function(e,i){e.setAttribute('role',['table','rowgroup','row','rowgroup'][i])});t.setAttribute('aria-label','หุ้นที่ตรงกับตัวกรอง');
HEAD.forEach(function(x){var c=el('th'),k=x[1],now=F.sort.replace('-','');c.setAttribute('role','columnheader');c.scope='col';if(!k||(k==='cap'&&!F.mk))c.textContent=x[0];else{var z=el('button',x[0]);z.type='button';z.setAttribute('data-s',k);c.appendChild(z);if(now===k)c.setAttribute('aria-sort',F.sort.charAt(0)==='-'?'descending':'ascending')}tr.appendChild(c)});
h.appendChild(tr);t.appendChild(h);rows.forEach(function(r){b.appendChild(line(r))});t.appendChild(b);return t}
function active(){return Object.keys(F.r).length+(F.mk?1:0)+(F.t>=0||F.g>=0?1:0)}
function draw(){if(!D||!F)return;var o=runScreen(D.rows,F),n=o.hit.length,box=$('sct'),k=document.activeElement&&document.activeElement.getAttribute('data-s'),miss=Object.keys(o.miss).filter(function(x){return o.miss[x]}),say=$('scn'),w=$('scw');
box.textContent='';box.removeAttribute('aria-busy');if(n)box.appendChild(table(o.hit.slice(0,F.n)));if(k&&box.querySelector('[data-s='+k+']'))box.querySelector('[data-s='+k+']').focus();
$('sch').textContent=n?(active()?'ตรงกับตัวกรอง ':'หุ้นทั้งหมด ')+fm(n)+' ตัว'+(active()?' จาก '+fm(o.pool)+' ตัว':''):'ไม่มีหุ้นที่ตรงกับตัวกรอง';
say.textContent=[err?'ลิงก์นี้มีตัวกรองบางข้อที่ใช้ไม่ได้ เราจึงข้ามข้อนั้นไป':'',(miss.length?'ไม่นับหุ้นที่ไม่มีค่าให้กรอง: '+miss.map(function(x){return NAME[x]+' '+fm(o.miss[x])+' ตัว'+(x==='pe'?' (ขาดทุน ไม่มีข้อมูล หรือกำไรไม่ตรงงบล่าสุด)':'')}).join(', '):''),o.deals?'เว้นหุ้นที่กำลังถูกซื้อกิจการ '+o.deals+' ตัว':''].filter(Boolean).join(' · ');
w.hidden=!!n;if(!n){w.textContent='';w.appendChild(el('div',Object.keys(F.r).length>1?'ลองเอาตัวกรองออกทีละข้อ หรือขยายช่วงตัวเลข':'ลองขยายช่วงตัวเลข หรือเลือกธุรกิจอื่น'));var b=el('button','ล้างตัวกรองทั้งหมด','scbt');b.type='button';b.onclick=clear;w.appendChild(b)}
$('scx').hidden=n<=F.n;$('scx').firstChild.textContent='ดูเพิ่มอีก '+Math.min(50,n-F.n)+' ตัว จากที่เหลือ '+fm(n-F.n);
$('scc').hidden=!active()&&!F.deal;$('sca').textContent=active()?'ใช้อยู่ '+active()+' ข้อ':'';
$('scq').textContent='ราคาปิดล่าสุดที่ใช้: '+(F.mk!=='US'&&D.d.TH?'หุ้นไทย '+day(D.d.TH):'')+(!F.mk&&D.d.TH&&D.d.US?' · ':'')+(F.mk!=='TH'&&D.d.US?'หุ้นสหรัฐ '+day(D.d.US):'')+' ตัวที่ราคาเก่ากว่านี้มีวันที่กำกับไว้';
var cur=new URLSearchParams(screenQuery('',F,D));cur['delete']('n');cur.sort();[].forEach.call($('scp').children,function(a){var p=new URLSearchParams(a.search);p.sort();if(p.toString()===cur.toString())a.setAttribute('aria-current','true');else a.removeAttribute('aria-current')})}
function fill(){var f=$('scb');[].forEach.call(f.elements.mk,function(x){x.checked=x.value===F.mk});$('scg').value=F.t>=0?'t:'+D.t[F.t]:F.g>=0?'g:'+D.g[F.g]:'';$('scd').checked=F.deal;
[].forEach.call(f.querySelectorAll('[data-k]'),function(x){var r=F.r[x.getAttribute('data-k')],v=r?r[x.getAttribute('data-i')]:null;x.value=v==null?'':v.toLocaleString('en-US',{maximumFractionDigits:4});x.removeAttribute('aria-invalid')});$('sce').textContent='';unit()}
function unit(){var off=!F.mk;[].forEach.call(document.querySelectorAll('[data-k=cap]'),function(x){x.disabled=off});$('scu').textContent=F.mk==='TH'?'ล้านบาท':F.mk==='US'?'ล้านดอลลาร์':'ล้าน';$('sd-cap').textContent=off?'เลือกตลาดก่อน เพราะคนละสกุลเงิน':F.mk==='TH'?'หน่วยเป็นล้านบาท':'หน่วยเป็นล้านดอลลาร์';
var o=$('sco');o.querySelector('[value="-cap"]').disabled=off;if(F.sort&&!o.querySelector('[value="'+F.sort+'"]')){var k=F.sort.replace('-','');o.add(new Option(NAME[k]+(F.sort.charAt(0)==='-'?' มากไปน้อย':' น้อยไปมาก'),F.sort))}o.value=F.sort}
function save(push){clearTimeout(timer);timer=0;if(!D)return;var u=location.pathname+screenQuery(location.search,F,D);if(u===location.pathname+location.search)return;try{history[push?'pushState':'replaceState'](null,'',u)}catch(e){}}
function parse(x){var s=x.value.replace(/[,%\\s]/g,'').replace(/[−–]/,'-').replace(/[๐-๙]/g,function(c){return c.charCodeAt(0)-3664});if(!s)return null;return/^-?\\d{1,9}(\\.\\d{1,4})?$/.test(s)?+s:NaN}
function take(){if(!D){dirty=true;return}var f=$('scb'),g=$('scg').value,bad='',mk=F.mk;[].forEach.call(f.elements.mk,function(x){if(x.checked)F.mk=x.value});F.t=g.charAt(0)==='t'?D.t.indexOf(g.slice(2)):-1;F.g=g.charAt(0)==='g'?D.g.indexOf(g.slice(2)):-1;F.deal=$('scd').checked;F.n=50;F.r={};err=false;
if(mk!==F.mk){[].forEach.call(f.querySelectorAll('[data-k=cap]'),function(x){x.value=''});if(!F.mk&&/cap$/.test(F.sort))F.sort=''}
['mos','pe','yield','roe','cap'].forEach(function(k){var x=f.querySelectorAll('[data-k='+k+']'),a=parse(x[0]),b=parse(x[1]),e0=a!==a,e1=b!==b,e=a!==null&&b!==null&&a>b;x[0].setAttribute('aria-invalid',String(e0||e));x[1].setAttribute('aria-invalid',String(e1||e));
if(e0||e1)bad+=NAME[k]+' ต้องเป็นตัวเลข ';else if(e)bad+=NAME[k]+' ค่าต่ำสุดมากกว่าค่าสูงสุด ';else if(a!==null||b!==null)F.r[k]=[a,b]});$('sce').textContent=bad&&bad+'เราจึงยังไม่ใช้ข้อนี้';unit();draw()}
function clear(){F=readScreen('',D);err=false;fill();draw();save(true);$('sch').scrollIntoView({block:'nearest'})}
function read(){F=readScreen(location.search,D);err=F.bad;fill();draw()}
var f=$('scb');f.addEventListener('submit',function(e){e.preventDefault()});
f.addEventListener('input',function(e){if(e.target.type==='text'){clearTimeout(timer);timer=setTimeout(function(){take();save()},250)}});
f.addEventListener('change',function(e){take();save()});
$('scp').addEventListener('click',function(e){var a=e.target.closest('a');if(!a||!D||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();F=readScreen(a.search,D);err=false;fill();draw();save(true)});
$('sct').addEventListener('click',function(e){var b=e.target.closest('[data-s]'),a=e.target.closest('a');if(b){var k=b.getAttribute('data-s'),first=k==='pe'?k:'-'+k,other=k==='pe'?'-'+k:k;F.sort=F.sort===first?other:F.sort===other?'':first;F.n=50;unit();draw();save()}else if(a){try{history.replaceState({y:scrollY},'')}catch(x){}}});
$('sco').addEventListener('change',function(){F.sort=this.value;F.n=50;draw();save()});
$('scx').firstChild.addEventListener('click',function(){var n=F.n;F.n+=50;draw();save();var r=document.querySelectorAll('#sct tbody tr')[n];if(r)r.querySelector('a').focus({preventScroll:true})});
$('scc').addEventListener('click',clear);
$('scl').addEventListener('click',function(){var b=this,done=function(t){b.textContent=t;setTimeout(function(){b.textContent='คัดลอกลิงก์'},2500)};if(timer){take();save()}if(navigator.clipboard)navigator.clipboard.writeText(location.href).then(function(){done('คัดลอกแล้ว')},function(){done('คัดลอกจากแถบที่อยู่แทน')});else done('คัดลอกจากแถบที่อยู่แทน')});
document.addEventListener('click',function(){if(timer){take();save()}},true);
window.addEventListener('popstate',function(){if(D)read()});
function load(n){return fetch('/data/screen.json').then(function(r){if(!r.ok)throw r.status;return r.json()}).catch(function(e){if(n)return load(n-1);throw e})}
function go(){var w=$('scw');w.hidden=true;$('sch').textContent='กำลังโหลดข้อมูลหุ้น';load(1).then(function(d){D=d;if(dirty){F=readScreen('',D);take();save()}else read();var y=history.state&&history.state.y;if(y)scrollTo(0,y)},function(){$('sch').textContent='โหลดข้อมูลหุ้นไม่สำเร็จ';$('sct').removeAttribute('aria-busy');w.textContent='';w.hidden=false;w.appendChild(el('div','ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'));var b=el('button','ลองใหม่','scbt');b.type='button';b.onclick=go;w.appendChild(b)})}
go()})();`;

module.exports = { PAGE, PRESETS, CSS, page, JS };
