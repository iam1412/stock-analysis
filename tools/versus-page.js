'use strict';
/**
 * versus-page.js — หน้า /all/compare เทียบหุ้น 2 ถึง 4 ตัวข้างกัน (คนละหน้ากับ /tools/compare ที่เทียบผลตอบแทนย้อนหลัง)
 * ข้อมูล: /data/screen.json + /data/compare.json (tools/screen-data.js) · ค้นชื่อด้วยฟังก์ชันเดียวกับแถบบน (tools/site-header.js)
 * ไม่มีผู้ชนะ ไม่มีคะแนน ไม่ระบายสีว่าตัวไหนดีกว่า · ถ้าสกุลเงิน วันที่ราคา หรือฐานกำไรต่างกันต้องบอกก่อนตาราง
 */
const ART = require('./art.js'), SD = require('./screen-data.js'), SH = require('./site-header.js');
const PAGE = { href: '/all/compare', label: 'เทียบหุ้นตัวต่อตัว' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const BASIS = { 'gaap-ttm': 'กำไรตามงบ 12 เดือน (GAAP)', ifrs: 'กำไรตามงบ 12 เดือน (IFRS)', 'adj-ttm': 'กำไรปรับรายการพิเศษ 12 เดือน', fy: 'กำไรทั้งปีบัญชีล่าสุด' };
const SETS = [['แบงก์ใหญ่ไทย', ['KBANK', 'SCB', 'BBL', 'KTB']], ['มือถือไทย', ['ADVANC', 'TRUE']], ['น้ำอัดลม', ['KO', 'PEP']], ['บัตรจ่ายเงิน', ['V', 'MA']]];

const CSS = `
  .vsf{position:relative;margin-top:20px;padding:16px 22px 18px;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}
  .vsf label{display:block;font-size:16px;font-weight:700;color:var(--ink)}.vsf input{width:100%;max-width:520px;min-height:48px;box-sizing:border-box;margin-top:8px;padding:8px 14px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #8a94a3;border-radius:12px}.vsf input:disabled{background:#eef1f6;color:#566580}
  .vsl{max-width:520px;margin:6px 0 0;padding:0;list-style:none}.vsl:empty{display:none}.vsl button{display:flex;align-items:center;gap:8px;width:100%;min-height:46px;padding:6px 14px;border:0;border-radius:10px;background:none;font:inherit;font-size:16px;line-height:1.4;text-align:left;color:var(--ink-2);cursor:pointer}.vsl button:hover,.vsl button:focus{background:#eef4fd}.vsl b{flex:none;color:var(--ink)}.vsl button:disabled{color:#566580;cursor:default}
  .vsm{margin:8px 0 0;font-size:15px;line-height:1.6;color:var(--ink-2)}.vsm:empty{display:none}
  .vsp{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px;font-size:15px;color:var(--ink-2)}.vsp a,.vsb{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 16px;box-sizing:border-box;border:1px solid #c3d4ee;border-radius:12px;background:#eef4fd;color:#1557b0;font:600 15px/1.4 var(--display);text-decoration:none;cursor:pointer}.vsp a:hover,.vsb:hover{background:#dce8fb}
  .vsh{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:26px 4px 0}.vsh h2{flex:1 1 240px;margin:0;font-size:21px;line-height:1.4;color:var(--ink)}.vsh [hidden],.vsp[hidden],.vsn[hidden]{display:none}
  .vsn{margin:12px 0 0;padding:14px 20px 14px 38px;border-radius:14px;background:#fff6e0;color:#5c3d00;font-size:15px;line-height:1.65}
  .vst{margin-top:14px;background:var(--card);border-radius:18px;box-shadow:var(--shadow);overflow-x:auto;-webkit-overflow-scrolling:touch}.vst:empty{display:none}
  .vst table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:17px;min-width:calc(190px + var(--n)*170px)}
  .vst :is(th,td){padding:13px 16px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);color:var(--ink);line-height:1.45;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.vst tr:last-child>*{border-bottom:0}
  .vst :is(th,td):first-child{position:sticky;left:0;z-index:1;width:190px;background:#f6f9fe;font-size:15px;font-weight:600;border-right:1px solid var(--line)}
  .vst thead th{background:#e7effb;font-weight:400;font-size:15px}.vst thead th:first-child{background:#e7effb;font-size:14px;color:#29446a}
  .vst small{display:block;margin-top:2px;font-size:13.5px;font-weight:400;line-height:1.5;color:#566580}.vst td b{font-weight:600}.vst td.na{font-size:15px;color:#566580}.vst td .df{color:#7a4b00}
  .vst thead a{display:block;color:var(--ink);text-decoration:none}.vst thead a b{font-size:20px}.vst thead a span{display:block;font-size:14px;color:var(--ink-2);line-height:1.45}.vst thead a:hover b{color:#1557b0;text-decoration:underline}
  .vst thead button{min-height:44px;margin:4px 0 0 -10px;padding:4px 10px;border:0;border-radius:10px;background:none;font:600 14.5px/1.4 var(--display);color:#1557b0;cursor:pointer}.vst thead button:hover{background:#dce8fb}.vst .gflag{margin-left:8px;vertical-align:1px}
  .vsw{margin-top:14px;padding:30px 22px;border-radius:18px;background:var(--card);box-shadow:var(--shadow);text-align:center;font-size:16px;line-height:1.7;color:var(--ink-2)}.vsw[hidden]{display:none}.vsw .vsb{margin-top:10px}
  :is(.vsf,.vsp,.vsh,.vst,.vsw) :focus-visible,.vst:focus-visible{outline:3px solid #1557b0;outline-offset:2px}.vst :focus-visible{outline-offset:-3px}
  @media(max-width:759px){.vsf{padding:14px 16px 16px}.vst table{font-size:16px;min-width:calc(100px + var(--n)*114px)}.vst :is(th,td){padding:11px 10px}.vst :is(th,td):first-child{width:100px;padding:11px 10px;font-size:14px}.vst small{font-size:13px}.vst thead a b{font-size:18px}}`;

/** o = { total, has(sym), cats:{slug:label} } */
function page(o) {
  const sets = SETS.filter(([, s]) => s.every(o.has));
  return {
    ...PAGE, ...ART.headIcon('site', 'step-compare'), h1: PAGE.label, type: 'WebPage', style: CSS, parents: [{ label: 'คัดกรองหุ้น', href: '/all/screen' }],
    title: 'เทียบหุ้นตัวต่อตัว ราคา มูลค่าเหมาะสม P/E ปันผล และการเติบโต',
    desc: 'เลือกหุ้นไทยหรือหุ้นสหรัฐ 2 ถึง 4 ตัวมาวางข้างกัน ดูราคา มูลค่าเหมาะสม MOS P/E P/BV ปันผล ROE รายได้และกำไรย้อนหลัง พร้อมบอกเมื่อสกุลเงินหรือฐานกำไรต่างกัน',
    lead: 'เลือก 2 ถึง 4 ตัว แล้วดูตัวเลขเดียวกันข้างกัน',
    body: `    <noscript><p class="rnote">หน้านี้ต้องเปิด JavaScript เพื่อเทียบหุ้น หรือดูตารางทั้งหมดที่ <a href="/all/th">หุ้นไทย</a> และ <a href="/all/us">หุ้นสหรัฐ</a></p></noscript>
    <form class="vsf" id="vsf"><label for="vsq">เพิ่มหุ้น</label><input id="vsq" type="search" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ชื่อย่อหรือชื่อบริษัท" aria-controls="vsl" aria-describedby="vsm"><ul class="vsl" id="vsl"></ul><p class="vsm" id="vsm" role="status"></p></form>
    ${sets.length ? `<nav class="vsp" id="vsp" aria-label="ตัวอย่างการเทียบ">ตัวอย่าง ${sets.map(([n, s]) => `<a rel="nofollow" href="${PAGE.href}?s=${s.map(encodeURIComponent).join(',')}">${esc(n)}</a>`).join('')}</nav>` : ''}
    <div class="vsh"><h2 id="vsh" role="status">กำลังโหลดข้อมูลหุ้น</h2><button type="button" class="vsb" id="vsc" hidden>คัดลอกลิงก์</button></div>
    <ul class="vsn" id="vsn" hidden></ul>
    <div class="vst" id="vst" tabindex="0" role="region" aria-label="ตารางเทียบหุ้น เลื่อนไปด้านข้างได้" aria-busy="true"></div>
    <div class="vsw" id="vsw" hidden></div>
    <p class="rnote">ตารางนี้วางตัวเลขข้างกันเท่านั้น ไม่ได้บอกว่าตัวไหนดีกว่าหรือควรซื้อ ธุรกิจต่างกันใช้ตัวเลขเดียวกันตัดสินไม่ได้ เช่น ธนาคารและประกันมีหนี้สูงตามลักษณะธุรกิจ อ่านความหมายได้ที่ <a href="/info/mos">MOS</a> <a href="/info/pe">P/E</a> <a href="/info/roe">ROE</a> และ<a href="/info/dividend-yield">อัตราปันผล</a> อยากเทียบผลตอบแทนย้อนหลัง ใช้<a href="/tools/compare">เครื่องมือเทียบผลตอบแทน</a></p>
    <script>${js(o)}</script>`,
  };
}

const js = (o) => `(function(){
${SH.FIND_JS}
${SD.readCompare}
var $=function(i){return document.getElementById(i)},MON=${JSON.stringify(MON)},BASIS=${JSON.stringify(BASIS)},CAT=${JSON.stringify(o.cats).replace(/</g, '\\u003c')},R=null,G=null,X=null,S=[],names=null,nameWait=0;
function fm(v,n){return v.toLocaleString('en-US',{minimumFractionDigits:n||0,maximumFractionDigits:n||0})}
function day(s){var a=s.split('-');return +a[2]+' '+MON[a[1]-1]+' '+(+a[0]+543)}
function pc(v,n){return(v<0?'−':'')+fm(Math.abs(v),n)+'%'}
function big(v,us){return(us?'$':'฿')+(v>=1e6?fm(v/1e6,2)+' ล้านล้าน':fm(v)+' ล้าน')}
function el(t,x,c){var e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e}
function NO(t){return{t:t||'ไม่มีข้อมูล',na:1}}
function pr(v,us){return(us?'$':'฿')+fm(v,v<1?3:2)}
function dealt(r){return r[12].indexOf('D')>=0}
function uneq(f){var a=S.map(function(s){return f(R[s],X[s])}).filter(function(v){return v!=null&&v!==''});return a.some(function(v){return v!==a[0]})}
function pdate(r){return r[13]||G.d[r[2]?'US':'TH']}
var GROW={a:'จากกำไรเป็นขาดทุน',b:'จากขาดทุนเป็นกำไร',c:'ขาดทุนทั้งปีแรกและปีล่าสุด'};
function span(x){return x[4]?'งบปี '+(+x[4].slice(0,4)+543)+' ถึง '+(+x[5].slice(0,4)+543):''}
var ROWS=[
['ราคาล่าสุด','',function(r){return r[3]===null?NO():{t:pr(r[3],r[2]),s:'ปิดวันที่ '+day(pdate(r)),d:uneq(pdate)}}],
['สกุลเงิน','',function(r,x){return{t:r[2]?'ดอลลาร์สหรัฐ':'บาท',s:x[9]?'งบเป็น '+x[9]:'',d:uneq(function(a){return a[2]})}}],
['มูลค่าเหมาะสม','จากรายงานของเรา',function(r){return dealt(r)?NO('ไม่แสดง เพราะกำลังถูกซื้อกิจการ'):r[4]===null?NO():{t:pr(r[4],r[2])}}],
['MOS','ราคาต่ำกว่ามูลค่าเหมาะสม',function(r){return dealt(r)?NO('ไม่แสดง เพราะกำลังถูกซื้อกิจการ'):r[5]===null?NO():{t:pc(r[5],1),s:r[5]<0?'ราคาสูงกว่ามูลค่า':''}}],
['P/E','ราคาเทียบกำไรต่อหุ้น',function(r,x){return r[6]===null?NO(r[12].indexOf('L')>=0?'ขาดทุน จึงไม่มีค่า':r[12].indexOf('O')>=0?'กำไรในรายงานไม่ตรงงบล่าสุด':''):{t:fm(r[6],2)+' เท่า',s:BASIS[x[0]]||'ไม่ระบุฐานกำไร',d:uneq(function(a,b){return a[6]===null?null:b[0]||'-'})}}],
['P/BV','ราคาเทียบมูลค่าบัญชี',function(r,x){return x[1]===null?NO():x[1]==='neg'?NO('ทุนติดลบ จึงไม่มีค่า'):{t:fm(x[1],2)+' เท่า'}}],
['ปันผลต่อปี','เทียบราคาล่าสุด',function(r){return r[7]===null?NO():r[7]===0?{t:'ไม่จ่าย'}:{t:pc(r[7],2)}}],
['ROE','กำไรเทียบเงินผู้ถือหุ้น',function(r){return r[8]===null?NO():{t:pc(r[8],1),s:r[12].indexOf('T')>=0?'ทุนต่ำมาก ตัวเลขจึงสูงผิดปกติ':''}}],
['รายได้โตต่อปี','เฉลี่ยจากงบปีที่มี ไม่เกิน 5 ปี',function(r,x){return x[2]===null?NO():{t:pc(x[2],1),s:span(x),d:uneq(function(a,b){return b[2]===null?null:b[4]+b[5]})}}],
['กำไรโตต่อปี','เฉลี่ยจากงบปีที่มี ไม่เกิน 5 ปี',function(r,x){return x[3]===null?NO():typeof x[3]==='string'?{t:GROW[x[3]],s:span(x),na:1}:{t:pc(x[3],1),s:span(x)}}],
['หนี้สินต่อทุน (D/E)','แต่ละแหล่งนับหนี้ต่างกันได้',function(r,x){return x[6]===null?NO():x[6]==='neg'?NO('ทุนติดลบ จึงไม่มีค่า'):{t:fm(x[6],2)+' เท่า'}}],
['หนี้สุทธิ','หนี้หักเงินสด',function(r,x){return x[7]===null?NO():x[7]<0?{t:'เงินสดมากกว่าหนี้',s:big(-x[7],r[2])}:{t:big(x[7],r[2])}}],
['มูลค่าตลาด','',function(r){return r[9]===null?NO():{t:big(r[9],r[2])}}],
['ธุรกิจ','',function(r){return CAT[G.g[r[10]]]?{t:CAT[G.g[r[10]]]}:NO()}],
['งบปีล่าสุด','',function(r,x){return x[8]?{t:'สิ้นสุด '+day(x[8])}:NO()}]];
function notes(){var out=[],by=function(f){return S.map(function(s){return s+' '+f(R[s],X[s])}).join(', ')};
if(uneq(function(r){return r[2]}))out.push('คนละสกุลเงิน จึงเทียบราคา มูลค่าตลาด และหนี้ตรงๆ ไม่ได้ เทียบได้เฉพาะแถวที่เป็น % หรือเท่า');
if(uneq(function(r,x){return r[6]===null?null:x[0]||'-'}))out.push('P/E คิดจากกำไรคนละแบบ ดูฐานกำไรใต้ตัวเลขก่อนเทียบ');
if(uneq(pdate))out.push('ราคาคนละวัน: '+by(function(r){return day(pdate(r))}));
if(uneq(function(r,x){return x[2]===null?null:x[4]+x[5]}))out.push('การเติบโตมาจากช่วงงบคนละช่วง ดูปีใต้ตัวเลข');
S.forEach(function(s){if(dealt(R[s]))out.push(s+' กำลังถูกซื้อกิจการ ราคาจึงขึ้นกับเงื่อนไขของดีล')});return out}
function draw(msg){var box=$('vst'),w=$('vsw'),n=S.length,u=$('vsn');box.textContent='';box.removeAttribute('aria-busy');u.textContent='';
$('vsh').textContent=n>1?'เทียบ '+S.join(' กับ '):n?S[0]+' เพิ่มอีกอย่างน้อย 1 ตัวเพื่อเทียบ':'ยังไม่ได้เลือกหุ้น';document.title=(n>1?'เทียบ '+S.join(' กับ '):${JSON.stringify(PAGE.label)})+' | กาวหุ้น';
var ns=n>1?notes():[];ns.forEach(function(t){u.appendChild(el('li',t))});u.hidden=!ns.length;$('vsc').hidden=!n;w.hidden=!!n;if(!n){w.textContent='พิมพ์ชื่อหุ้นในช่องด้านบน หรือกดดูจากตัวอย่าง'}
$('vsq').disabled=n>3;$('vsq').placeholder=n>3?'ครบ 4 ตัวแล้ว เอาออกก่อนจึงเพิ่มได้':'ชื่อย่อหรือชื่อบริษัท';if(msg!=null)$('vsm').textContent=msg;if(!n)return;
var t=el('table'),h=el('thead'),tr=el('tr'),b=el('tbody');t.style.setProperty('--n',n);var c=el('th','ตัวเลข');c.scope='col';tr.appendChild(c);
S.forEach(function(s){var r=R[s],c=el('th'),a=el('a'),i=el('i',null,'gflag '+(r[2]?'us':'th')),x=el('button','เอาออก');c.scope='col';a.href='/'+encodeURIComponent(s);a.appendChild(el('b',s));i.setAttribute('role','img');i.setAttribute('aria-label',r[2]?'หุ้นสหรัฐ':'หุ้นไทย');a.appendChild(i);if(r[1]!==s)a.appendChild(el('span',r[1]));x.type='button';x.setAttribute('data-x',s);x.setAttribute('aria-label','เอา '+s+' ออก');c.appendChild(a);c.appendChild(x);tr.appendChild(c)});h.appendChild(tr);
ROWS.forEach(function(w){var tr=el('tr'),l=el('th',w[0]);l.scope='row';if(w[1])l.appendChild(el('small',w[1]));tr.appendChild(l);S.forEach(function(s){var v=w[2](R[s],X[s]),d=el('td',null,v.na?'na':'');d.appendChild(v.na?document.createTextNode(v.t):el('b',v.t));if(v.s)d.appendChild(el('small',v.s,v.d&&n>1?'df':''));tr.appendChild(d)});b.appendChild(tr)});
t.appendChild(h);t.appendChild(b);box.appendChild(t)}
function save(){var p=new URLSearchParams(location.search);p['delete']('s');var q=p.toString(),u=(S.length?'?s='+S.map(encodeURIComponent).join(','):'')+(q?(S.length?'&':'?')+q:'');if(u===location.search)return;try{history.pushState(null,'',location.pathname+u)}catch(e){}}
function read(){var o=readCompare(location.search,function(s){return Object.prototype.hasOwnProperty.call(R,s)}),m=[];S=o.ok;if(o.no.length)m.push('ไม่พบรายงานของ '+o.no.slice(0,4).join(', ')+(o.no.length>4?' และอีก '+(o.no.length-4)+' ชื่อ':''));if(o.more)m.push('เทียบได้ไม่เกิน 4 ตัว เราจึงใช้ 4 ตัวแรก');draw(m.join(' · '))}
function add(s){if(!R||S.indexOf(s)>=0||S.length>3)return;S.push(s);$('vsq').value='';list();draw('เพิ่ม '+s+' แล้ว'+(S.length>3?' ครบ 4 ตัว':''));save();if($('vsq').disabled)$('vst').focus();else $('vsq').focus()}
function hits(){var q=$('vsq').value.trim();return q&&names?scored(names,q).slice(0,6).map(function(x){return x[1]}):[]}
function list(){var u=$('vsl'),q=$('vsq').value.trim(),a=hits();u.textContent='';if(!q)return;if(!names){$('vsm').textContent='กำลังโหลดรายชื่อ';return}
a.forEach(function(r){var li=el('li'),b=el('button'),on=S.indexOf(r[0])>=0;b.type='button';b.setAttribute('data-a',r[0]);b.disabled=on;b.appendChild(el('b',r[0]));b.appendChild(el('span',(r[1]===r[0]?'':r[1])+(on?' (เลือกแล้ว)':'')));li.appendChild(b);u.appendChild(li)});
$('vsm').textContent=a.length?'':'ไม่พบหุ้นชื่อนี้ในรายงานของเรา'}
function load(u,n){return fetch(u).then(function(r){if(!r.ok)throw r.status;return r.json()}).catch(function(e){if(n)return load(u,n-1);throw e})}
function nick(){if(nameWait||!R)return;nameWait=1;load('${o.list}',1).then(function(d){names=d.s;list()},function(){names=names||Object.keys(R).map(function(s){return[s,R[s][1]]});nameWait=0;list()})}
$('vsq').addEventListener('focus',nick);$('vsq').addEventListener('input',function(){nick();list()});
$('vsq').addEventListener('keydown',function(e){if(e.key==='ArrowDown'){var b=$('vsl').querySelector('button:not([disabled])');if(b){e.preventDefault();b.focus()}}});
$('vsl').addEventListener('keydown',function(e){if(e.key!=='ArrowDown'&&e.key!=='ArrowUp'&&e.key!=='Escape')return;e.preventDefault();var b=[].slice.call(this.querySelectorAll('button:not([disabled])')),i=b.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1);if(e.key==='Escape'||i<0)$('vsq').focus();else if(b[i])b[i].focus()});
$('vsf').addEventListener('submit',function(e){e.preventDefault();var a=hits().filter(function(r){return S.indexOf(r[0])<0});if(a.length)add(a[0][0]);else if($('vsq').value.trim()&&names)list()});
$('vsl').addEventListener('click',function(e){var b=e.target.closest('[data-a]');if(b)add(b.getAttribute('data-a'))});
$('vst').addEventListener('click',function(e){var b=e.target.closest('[data-x]');if(!b)return;var s=b.getAttribute('data-x');S=S.filter(function(x){return x!==s});draw('เอา '+s+' ออกแล้ว');save();list();$('vsq').focus()});
if($('vsp'))$('vsp').addEventListener('click',function(e){var a=e.target.closest('a');if(!a||!R||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();S=readCompare(a.search,function(s){return Object.prototype.hasOwnProperty.call(R,s)}).ok;draw('');save()});
$('vsc').addEventListener('click',function(){var b=this,done=function(t){b.textContent=t;setTimeout(function(){b.textContent='คัดลอกลิงก์'},2500)};if(navigator.clipboard)navigator.clipboard.writeText(location.href).then(function(){done('คัดลอกแล้ว')},function(){done('คัดลอกจากแถบที่อยู่แทน')});else done('คัดลอกจากแถบที่อยู่แทน')});
window.addEventListener('popstate',function(){if(R)read()});
function go(){var w=$('vsw');w.hidden=true;$('vsh').textContent='กำลังโหลดข้อมูลหุ้น';Promise.all([load('/data/screen.json',1),load('/data/compare.json',1)]).then(function(d){G=d[0];X=d[1];var o={};G.rows.forEach(function(r){if(X[r[0]])o[r[0]]=r});R=o;read();if($('vsq').value||document.activeElement===$('vsq'))nick()},function(){$('vsh').textContent='โหลดข้อมูลหุ้นไม่สำเร็จ';$('vst').removeAttribute('aria-busy');w.hidden=false;w.textContent='';w.appendChild(el('div','ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'));var b=el('button','ลองใหม่','vsb');b.type='button';b.onclick=go;w.appendChild(b)})}
go()})();`;

module.exports = { PAGE, CSS, SETS, page, js };
