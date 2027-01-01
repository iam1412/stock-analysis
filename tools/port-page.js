'use strict';
/**
 * port-page.js — หน้า /all/port (พอร์ตของฉัน) · โครงเปล่า เบราว์เซอร์เติมจากของที่ผู้ใช้กรอก + /data/my.json
 * ตัวคิดและหน้าต่างกรอก: _template/my-port.js · ตัวเก็บและซิงก์: _template/my-plus.js
 */
const DP = require('./daily-pages.js');
const ART = require('./art.js');

const CSS = `${DP.CSS}
  .pbar{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}.pbar button[aria-pressed=true]{background:#1557b0;color:#fff;box-shadow:none}
  .padd{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px}.padd .lfind{flex:1 1 320px}.padd>.mbtn{margin-bottom:14px}.padd[hidden]{display:none}
  .pmt td:first-child{min-width:230px}.pmt .mx{margin-top:8px}.pmt .old{color:#a04a00}.psold td{background:#f7f9fc}.mtab .pnote,.mtab .pnote td{background:#fff8e6}.pnote p{margin:0;max-width:72ch;font-size:14.5px;line-height:1.6;color:var(--ink-2)}.pnote .mx{margin-top:8px}
  .phis{margin:0;padding:0;list-style:none}.phis li{display:flex;flex-wrap:wrap;align-items:center;gap:2px 14px;padding:8px 0;border-top:1px solid var(--line)}.phis li:first-child{border:0}.phis time{flex:none;width:104px;color:var(--muted);font-variant-numeric:tabular-nums}.phis span{flex:1 1 220px}.phis .mx{margin:0}
  .mcard p.pbig{margin-top:14px}.pfx{margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}.pfx h3{margin:0;font-size:16px;color:var(--ink)}.pfx .mrow{margin-top:10px}.mnews .pfl{margin:0}.pfl small{display:block;font-size:13.5px;line-height:1.6;color:var(--ink-2)}.pfl span,.phis span{font-variant-numeric:tabular-nums}.phow ul{margin:0;padding-left:20px}
  @media(max-width:760px){.mtab .pnote td:first-child{padding-right:0}.padd .lfind{flex-basis:100%}.padd>.mbtn{margin:0}.pmt tbody tr{grid-template-columns:repeat(3,1fr)}}`;

function page() {
  return {
    ...DP.PORT, ...ART.headIcon('tools', 'portfolio'), style: CSS, h1: DP.PORT.label, title: 'พอร์ตของฉัน ดูกำไรขาดทุนของหุ้น กองทุน ทองคำ และเงินสดในที่เดียว', type: 'WebPage', parents: [DP.MY],
    desc: 'บันทึกพอร์ตจริงของคุณโดยไม่ต้องสมัครสมาชิก ใส่ต้นทุนเองหรือจดซื้อขายทีละครั้ง แยกได้หลายพอร์ต ดูกำไรขาดทุน ปันผลต่อปี และสัดส่วนการลงทุน',
    lead: 'ใส่หุ้นและต้นทุนของคุณเอง แล้วดูกำไรขาดทุน ปันผล และสัดส่วนในที่เดียว',
    body: `    <noscript><p class="rnote">หน้านี้ต้องเปิด JavaScript เพราะพอร์ตเก็บอยู่ในเบราว์เซอร์ของคุณ</p></noscript>
    <div id="ptab" class="pbar" role="group" aria-label="เลือกพอร์ต"><button type="button" class="mbtn" aria-pressed="true">พอร์ตหลัก</button><button type="button" class="mbtn">+ เพิ่มพอร์ต</button><button type="button" class="mbtn">ตั้งค่าพอร์ตนี้</button></div>
    ${DP.loading('pload', 'กำลังโหลดพอร์ต', PORT_EST)}
    <div id="psum"></div>
    <div class="padd" id="padd" hidden><div class="lfind madd"><label for="mq">เพิ่มหุ้นเข้าพอร์ต</label><input id="mq" type="search" autocomplete="off" placeholder="ชื่อย่อหรือชื่อบริษัท เช่น PTT, NVDA" aria-controls="mhit"><div id="mhit" class="mhit"></div></div><button type="button" class="mbtn" data-p="asset">+ กองทุน ทองคำ เงินสด และอื่นๆ</button></div>
    <p id="mmsg" class="mmsg" role="status"></p>
    <div id="plist"></div>
    <div id="phist"></div>
    <section class="gsec"><h2>พอร์ตนี้เก็บไว้ที่ไหน</h2><div class="mcard mbk">${ART.icon('site', 'sync-local', 64)}<div><h3 id="pwh">อยู่ในเครื่องนี้เครื่องเดียว</h3><p id="pwt">คนอื่นไม่เห็น แต่ถ้าล้างข้อมูลเบราว์เซอร์พอร์ตจะหาย ใช้ Passkey หรือรหัส sync เพื่อเปิดพอร์ตเดียวกันในเครื่องอื่นและกู้กลับมาได้ ข้อมูลพอร์ตถูกเข้ารหัสก่อนส่ง ไม่ต้องสมัครสมาชิก</p><p class="mrow"><a class="mbtn main" id="pwa" href="${DP.MY.href}#sync">ตั้งค่า Passkey หรือรหัส sync</a><a class="mbtn" href="${DP.MY.href}#backup">ไฟล์สำรอง</a></p></div></div></section>
    <section class="gsec"><h2>ตัวเลขนี้คิดอย่างไร</h2><div class="mcard phow"><ul>
    <li>หุ้นที่มีรายงานในเว็บใช้ราคาปิดล่าสุด ไม่ใช่ราคาระหว่างวัน สินทรัพย์ที่เพิ่มเองใช้ราคาที่คุณใส่</li>
    <li>ต้นทุนใช้วิธีเฉลี่ยถ่วงน้ำหนัก รวมค่าธรรมเนียมซื้อ กำไรที่ขายแล้วหักค่าธรรมเนียมขายแล้ว</li>
    <li>ของที่เป็นดอลลาร์ใช้ค่าเงินวันนี้คิดมูลค่า และใช้ค่าเงินวันที่ซื้อคิดต้นทุน ถ้ายังไม่ได้ใส่ค่าเงินวันที่ซื้อให้ครบ ต้นทุนจะใช้ค่าเงินวันนี้ไปก่อน และยอดรวมจะเขียนไว้ว่ายังไม่รวมผลของค่าเงิน</li>
    <li>ปันผลคิดเฉพาะหุ้นที่มีรายงานในเว็บ จากอัตราล่าสุดก่อนหักภาษี ปีหน้าอาจจ่ายไม่เท่าเดิม</li>
    <li>ถ้าหุ้นแตกพาร์หรือรวมหุ้นหลังจากที่คุณจด เว็บจะบอกใต้หุ้นตัวนั้นและให้คุณกดปรับเอง ไม่ปรับให้เอง ถ้าไม่เห็นข้อความให้กด "ซื้อ / ขาย" แล้วเลือกแตกพาร์</li></ul>
    <p>ใช้ดูภาพรวมเท่านั้น ไม่ใช่เอกสารสำหรับยื่นภาษี และไม่ใช่คำแนะนำให้ซื้อหรือขาย</p></div></section>
    <script src="/${DP.PLUS_FILE}"></script>
    <script src="/${DP.PORT_FILE}"></script>
    <script>${DP.LIB}
${DP.STAR_JS}
${DP.FIND_JS}
${PORT_JS}</script>`,
  };
}

// วัดจากหน้าจริงที่ 390 และ 1366 px · มีหลายพอร์ต = ใส่ชื่อปุ่มให้ครบก่อน แถวปุ่มจึงสูงเท่าเดิม
const PORT_EST = `var h={},ps=live(x.p).filter(function(k){return k!=='main'}),T=x.t||{},P=x.p||{};live(x.h).forEach(function(k){h[k]=1});live(T).forEach(function(k){h[T[k].h||T[k][1]]=1});var n=Object.keys(h).length,t=document.getElementById('ptab'),b=t.children;if(P.main&&P.main.n)b[0].textContent=P.main.n;if(ps.length){t.removeChild(b[2]);b[0].setAttribute('aria-pressed','false');ps.map(function(k){return String(P[k].n)}).sort().concat('').forEach(function(nm){var c=b[0].cloneNode();c.textContent=nm||'ทุกพอร์ต';c.setAttribute('aria-pressed',String(!nm));t.insertBefore(c,nm?b[b.length-1]:b[0])})}
var c=Math.min(live(T).length,10),us=live(x.h).some(function(k){return x.h[k].c==='US'}),e=us?live(j('my:x2').r).length?(m?374:203):(m?170:97):0;return !n?(m?300:224):e+(m?764+260*n+167*c:518+114*(n+c))`;
const PORT_JS = `(function(){
var P=window.GMPlus?GMPlus(GM):null,Q=P&&window.GMPort?GMPort(P):null,D=null,by={},cur='',more=0,sk=4,up=false,late=0,$=function(i){return document.getElementById(i)};if(!Q){$('psum').innerHTML='<p class="mnone">โหลดหน้านี้ไม่ครบ ลองรีเฟรชอีกครั้ง</p>';return}
var E=P.esc,MON=${JSON.stringify(DP.MON)},IC=${JSON.stringify(ART.icon('tools', 'portfolio', 56))},day=function(d){var p=d.split('-');return +p[2]+' '+MON[p[1]-1]+' '+(+p[0]+543)},nq=function(v){return v.toLocaleString('en-US',{maximumFractionDigits:6})};
var pname=function(id){var a=Q.ports().filter(function(p){return p.id===id})[0];return a?a.n:''},split=function(k){var i=k.indexOf('/');return[k.slice(0,i),k.slice(i+1)]};
function bars(t,a){var m=6,top=a.slice(0,a.length>m+1?m:m+1),rest=a.slice(top.length),w=rest.reduce(function(n,o){return n+o.w},0),row=function(n,k){return'<li><span>'+n+'</span><b>'+k.toFixed(1)+'%</b><i><u style="width:'+Math.max(k,.5).toFixed(1)+'%"></u></i></li>'};return'<div><h3>'+t+'</h3><ul class="mbar">'+top.map(function(o){return row(E(o.s),o.w)}).join('')+(rest.length?row('อีก '+rest.length+' รายการ',w):'')+'</ul></div>'}
function tabs(){var ps=Q.ports(),b=function(id,n){return'<button type="button" class="mbtn" data-tab="'+id+'" aria-pressed="'+(cur===id)+'">'+E(n)+'</button>'};if(cur&&!ps.some(function(p){return p.id===cur}))cur='';if(ps.length<2)cur='main';
$('ptab').innerHTML=(ps.length>1?b('','ทุกพอร์ต'):'')+ps.map(function(p){return b(p.id,p.n)}).join('')+'<button type="button" class="mbtn" data-p="new">+ เพิ่มพอร์ต</button>'+(cur?'<button type="button" class="mbtn" data-p="name">ตั้งค่าพอร์ตนี้</button>':'')}
function draw(){hold(['ptab','psum','plist','phist'],paint)}
function show(){var w=$('pload');if(w)w.parentNode.removeChild(w);$('padd').hidden=false}
function paint(){tabs();if(!D)return;var d=P.load(),rs=Q.holds(d,by,cur),R=Q.sum(rs,D,Q.rate()),many=Q.ports().length>1,head=function(t){return'<div class="mcard mnews mpf">'+IC+'<div><h2>'+t+'</h2>'},nm=cur?E(pname(cur)):'รวมทุกพอร์ต';
// ครั้งแรกรอค่าเงินก่อนวาด หน้าจึงไม่กระโดดสองรอบ (ไม่เกิน 3 วินาที)
var us=rs.some(function(r){return r.cur==='US'&&r.kind!=='cash'});if((R.mixed||us)&&Q.rate()===null&&$('pload')&&!late){Q.askFx(draw);setTimeout(function(){if(!late){late=1;draw()}},3000);return}show();
if(us&&Q.rate()===null)Q.askFx(draw);var B=Q.baht(rs,Q.rate());if(!rs.length){$('psum').innerHTML=head(nm)+'<p>ยังไม่มีอะไรในพอร์ต ค้นหาหุ้นด้านล่าง แล้วใส่จำนวนกับต้นทุนจากแอปโบรกเกอร์ของคุณ</p></div></div>';$('plist').innerHTML='';$('phist').innerHTML='';return}
if(R.mixed&&Q.rate()===null){Q.askFx(draw);$('psum').innerHTML=head(nm)+'<p>กำลังดึงค่าเงินเพื่อรวมเป็นบาท</p></div></div>'}
else $('psum').innerHTML=R.ps.map(function(p,i){var b=p.rows[0],q=p.cats[0];return head(nm+(R.ps.length>1?(p.cur==='TH'?' ส่วนที่เป็นบาท':' ส่วนที่เป็นดอลลาร์'):''))+Q.tiles(p)+(i===R.ps.length-1&&B?Q.fxBox(B):'')+(p.n>1?'<p class="pbig">ใหญ่สุดในพอร์ตคือ <b>'+E(b.s)+'</b> '+b.w.toFixed(1)+'% กลุ่มที่ใหญ่สุดคือ <b>'+E(q.s)+'</b> '+q.w.toFixed(1)+'%</p>':'')+(p.n?'<div class="mps">'+bars('สัดส่วนแต่ละรายการ',p.rows)+bars('สัดส่วนตามกลุ่ม',p.cats)+'</div>':'')+(R.mixed?'<p class="pbig">'+(R.ps.length>1?'ดึงค่าเงินไม่ได้ตอนนี้ จึงแยกเป็นสองส่วน':'คิดที่ 1 ดอลลาร์ เท่ากับ '+Q.rate().toFixed(2)+' บาท')+'</p>':'')+(us&&!R.mixed&&!(Q.rate()>0)?'<p class="pbig">'+(Q.rate()===0?'ดึงค่าเงินไม่ได้ตอนนี้ จึงยังคิดกำไรเป็นบาทไม่ได้':'กำลังดึงค่าเงิน')+'</p>':'')+'</div></div>'}).join('');
var tot=0,fx=Q.rate(),one=!R.mixed||fx>0,val=function(r){return r.v==null?0:r.v*(R.mixed&&r.cur==='US'?fx||0:1)};rs.forEach(function(r){tot+=val(r)});
// ขายหมดแล้วอยู่ท้ายเสมอ ช่องว่างอยู่ท้ายของที่ยังถือ เทียบเงินเป็นบาทเมื่อมีสองสกุล ถ้าไม่มีค่าเงินให้แยกบาทกับดอลลาร์ก่อน
var inB=function(r,v){return v==null?null:v*(one&&R.mixed&&r.cur==='US'?fx:1)},key=function(r){var c=r.kind==='cash';return sk===0?r.label.toUpperCase():sk===1?(c?null:r.q):sk===2?inB(r,r.ac):sk===3?(c?null:inB(r,r.px)):sk===5?(r.cost!=null&&r.v!=null?inB(r,r.v-r.cost):null):inB(r,r.v)};
rs.sort(function(a,b){var h=(b.q>0)-(a.q>0)||(one?0:(a.cur==='US')-(b.cur==='US')),p=key(a),q=key(b),t=a.label<b.label?-1:a.label>b.label?1:0;if(h||p===q)return h||t;if(p==null)return 1;if(q==null)return -1;return(p<q?-1:1)*(up?1:-1)});
var g=function(l,v){return'<td class="num" data-l="'+l+'">'+v+'</td>'},now=Date.now();
Q.watch(rs,draw);$('plist').innerHTML='<div class="mtw"><table class="mtab msort pmt"><thead><tr>'+['รายการ','จำนวน','ต้นทุนเฉลี่ย','ราคาตอนนี้','มูลค่า','กำไรขาดทุน','สัดส่วน'].map(function(t,i){return'<th'+(i?' class="num"':'')+(sk===i?' aria-sort="'+(up?'ascending':'descending')+'"':'')+'><button type="button" data-c="'+i+'">'+t+'</button></th>'}).join('')+'</tr></thead><tbody>'+rs.map(function(r){var M=function(v){return v==null?'—':Q.money(v,r.cur,1)},c=r.kind==='cash',pl=r.cost!=null&&r.v!=null&&r.q>0?r.v-r.cost:null,k=E(r.key),bt=function(a,t){return'<button type="button"'+(a==='del'?' class="rm"':'')+' data-p="'+a+'" data-k="'+k+'" aria-label="'+t+' '+E(r.label)+'">'+t+'</button>'},old=r.own&&!c&&r.pd&&now-Date.parse(r.pd)>30*864e5;
return'<tr'+(r.q>0?'':' class="psold"')+'><td>'+(r.own?'<b>'+E(r.label)+'</b>'+(r.label===Q.KINDS[r.kind]?'':' '+E(Q.KINDS[r.kind])):'<a href="/'+encodeURIComponent(r.s)+'"><b>'+E(r.s)+'</b> '+E(r.name||'ไม่มีรายงานนี้ในเว็บแล้ว')+'</a>')+(r.cur?'':' <span class="old">ไม่ทราบสกุลเงิน</span>')+'<div class="mx">'+(many&&!cur?'<i>'+E(pname(r.pid))+'</i>':'')+'<span class="ma">'+(c?'':bt('trade','ซื้อ / ขาย'))+bt('edit',r.own?(c?'แก้ไข':'แก้ราคา'):'แก้ยอดตั้งต้น')+bt('del','ลบ')+'</span></div>'+(r.real!=null?'<p class="mown">กำไรที่ขายแล้ว <span class="'+Q.cls(r.real)+'">'+(r.real>0?'+':'')+M(r.real)+'</span></p>':'')+(r.own&&!c&&r.pd?'<p class="mown'+(old?' old':'')+'">ใส่ราคาเมื่อ '+day(r.pd)+(old?' เก่าเกิน 30 วันแล้ว':'')+'</p>':'')+(r.over?'<p class="mown dn">รายการขายวันที่ '+day(r.over.d)+' มากกว่าจำนวนที่มี ตรวจประวัติด้านล่าง</p>':'')+'</td>'+
(r.q>0?g('จำนวน',c?'—':nq(r.q))+g('ต้นทุนเฉลี่ย',M(r.ac))+g('ราคา',c?'—':M(r.px))+g('มูลค่า',M(r.v))+g('กำไรขาดทุน',pl==null?'—':'<span class="'+Q.cls(pl)+'">'+(pl>0?'+':'')+M(pl)+(r.cost>0?'<br>'+Q.pc(pl/r.cost*100,1):'')+'</span>')+g('สัดส่วน',one&&tot&&r.v!=null?(val(r)/tot*100).toFixed(1)+'%':'—'):'<td class="num" colspan="6" data-l="สถานะ">ขายหมดแล้ว</td>')+'</tr>'+spRow(d,r)}).join('')+'</tbody></table></div>'+[['ไม่มีราคา',function(r){return r.cur}],['ไม่ทราบสกุลเงิน กด "แก้ยอดตั้งต้น" เพื่อเลือก',function(r){return!r.cur}]].map(function(w){var a=R.miss.filter(w[1]);return a.length?'<p class="rnote">ยอดรวมไม่นับ '+Q.some(a.map(function(r){return r.label}))+' เพราะ'+w[0]+'</p>':''}).join('')+'<p class="rnote">ราคาปิด '+[['TH','หุ้นไทย'],['US','หุ้นสหรัฐ']].filter(function(k){return D.d[k[0]]}).map(function(k){return k[1]+' '+day(D.d[k[0]])}).join(' · ')+'</p>';
var ts=Q.trades(d).filter(function(t){return!cur||split(t.h)[0]===cur}).reverse(),lab={};rs.forEach(function(r){lab[r.key]=r});
$('phist').innerHTML=ts.length?'<section class="gsec"><h2>ประวัติซื้อขาย '+ts.length+' ครั้ง</h2><div class="mcard"><ul class="phis">'+ts.slice(0,more?1e4:10).map(function(t){var r=lab[t.h]||{label:split(t.h)[1],cur:''},m=function(v){return Q.money(v,r.cur,1)};return'<li><time datetime="'+t.d+'">'+day(t.d)+'</time><span><b>'+E(r.label)+'</b> '+(t.k==='x'?Q.ratio(t.q):(t.k==='b'?'ซื้อ ':'ขาย ')+nq(t.q)+' ที่ '+m(t.p)+' รวม '+m(t.q*t.p)+(t.f?' ค่าธรรมเนียม '+m(t.f):'')+(r.cur!=='US'?'':t.r?' ค่าเงิน '+t.r.toFixed(2)+(d.r[t.id].w?' (ค่าเงินตลาด)':''):t.q*t.p+t.f?' ยังไม่มีค่าเงิน':''))+(many&&!cur?' · '+E(pname(split(t.h)[0])):'')+'</span><div class="mx">'+(t.k==='x'&&Q.byApp(d,t)?'<button type="button" data-p="spun" data-k="'+E(t.h)+'" data-d="'+t.d+'">เลิกทำ</button>':'')+'<button type="button" data-p="tedit" data-k="'+E(t.h)+'" data-t="'+t.id+'" aria-label="แก้รายการ '+E(r.label)+' '+day(t.d)+'">แก้ไข</button></div></li>'}).join('')+'</ul>'+(ts.length>10?'<p><button type="button" class="mbtn" data-p="more">'+(more?'ย่อรายการ':'ดูทั้งหมด '+ts.length+' ครั้ง')+'</button></p>':'')+'</div></section>':''}
// แตกพาร์ที่ยังไม่ได้ปรับ: แถวใต้หุ้นตัวนั้น · SPD = ที่เพิ่งกดในรอบนี้ ยังเลิกทำได้ตรงนั้น (ที่ปรับแล้วเลิกทำได้ในประวัติด้วย)
var SPD={},SPF={};function spRow(d,r){var f=Q.split(d,r),k=f&&f.key+'|'+f.d,o=Object.keys(SPD).filter(function(x){return SPD[x].key===r.key}).map(function(x){return Q.note(SPD[x],SPD[x].done)});if(f)SPF[k]=f;return(f?[Q.note(f)]:[]).concat(o).map(function(h){return'<tr class="pnote"><td colspan="7">'+h+'</td></tr>'}).join('')}
function info(k){var s=split(k)[1],h=P.load().h[k],x=by[s];return s.charAt(0)==='~'?{mk:h&&h.c,px:h&&h.px,name:h&&h.n}:{mk:x?x[2]:h&&h.c||'',px:x?x[3]:null}}
function saved(){P.coin(by);draw();say('บันทึกแล้ว');GM.sync(function(s){if(MSG[s])say(MSG[s]);draw()})}
function addStock(s){var x=by[s];if(!x)return;Q.opening(cur||'main',s,{mk:x[2],px:x[3],add:1},function(){if(!GM.has(s))GM.set(s,true);saved();var b=$('plist').querySelector('[data-p=edit][data-k$="/'+s+'"]');if(b)b.focus()})}
document.addEventListener('click',function(e){if(!e.target.closest)return;var t=e.target.closest('[data-tab]'),b=e.target.closest('[data-p]'),c=e.target.closest('[data-c]');if(c){var n=+c.getAttribute('data-c');if(sk===n)up=!up;else{sk=n;up=n===0}var bar=document.querySelector('.pmt thead tr'),x=bar.scrollLeft;draw();document.querySelector('.pmt thead tr').scrollLeft=x;var hb=document.querySelector('.pmt [data-c="'+n+'"]');hb.focus();hb.scrollIntoView({block:'nearest',inline:'nearest'});return}if(t){cur=t.getAttribute('data-tab');draw();var z=document.querySelector('[data-tab="'+cur+'"]');if(z)z.focus();return}if(!b)return;
var a=b.getAttribute('data-p'),k=b.getAttribute('data-k'),q=k&&split(k);if(a==='new')Q.portEdit('',function(id){cur=id;saved()});if(a==='name')Q.portEdit(cur,function(id){cur=id||'';saved()});if(a==='asset')Q.asset(cur||'main','',saved);if(a==='more'){more=!more;draw()}if(a==='fill'){b.disabled=true;Q.fill(Q.baht(Q.holds(P.load(),by,cur),Q.rate()).nr,function(r,n,no){if(r==='ok'&&n)saved();else draw();say(r==='nofx'?'ดึงค่าเงินไม่ได้ตอนนี้ ลองใหม่อีกครั้ง':r!=='ok'?MSG[r]||MSG.blocked:'เติมค่าเงินแล้ว '+n+' ครั้ง'+(no?' ไม่มีข้อมูล '+no+' ครั้ง':'')+' แก้ได้ในประวัติซื้อขาย')})}
if(a==='sp'||a==='spno'||a==='spun'){var sk2=k+'|'+b.getAttribute('data-d'),f=SPF[sk2],u=a==='spun',st=u?Q.undo(k,b.getAttribute('data-d')):!f?'ok':a==='sp'?Q.adjust(f):Q.ignore(f);
if(st!=='ok'){say(st==='over'?'ทำไม่ได้ เพราะจำนวนจะไม่พอกับที่ขายไปหลังวันนั้น ตรวจประวัติซื้อขายก่อน':MSG[st]||MSG.blocked);return}delete SPD[sk2];if(!u&&f){f.done=a==='sp'?'a':'n';SPD[sk2]=f}saved();say(u?'กลับเป็นเหมือนเดิมแล้ว':a==='sp'?'ปรับแล้ว':'ข้ามแล้ว');var n2=[].filter.call($('plist').querySelectorAll('.pnote [data-k]'),function(x){return x.getAttribute('data-k')===k})[0];if(n2)n2.focus({preventScroll:true});return}
if(a==='spman'){var i3=info(k);i3.x=SPF[k+'|'+b.getAttribute('data-d')].k;Q.trade(q[0],q[1],i3,saved);return}
if(a==='trade')Q.trade(q[0],q[1],info(k),saved);if(a==='tedit')Q.trade(q[0],q[1],info(k),saved,b.getAttribute('data-t'));if(a==='edit'){if(q[1].charAt(0)==='~')Q.asset(q[0],q[1],saved);else Q.opening(q[0],q[1],info(k),saved)}
if(a==='del'){var n=Q.trades(P.load(),k).length,nm=info(k).name||q[1];if(confirm('ลบ '+nm+' ออกจากพอร์ตนี้ใช่ไหม'+(n?' ประวัติซื้อขาย '+n+' ครั้งจะหายไปด้วย':'')+' ถ้าขายหุ้นไปแล้ว ให้ใช้ปุ่มซื้อ / ขายแทน')){var r=Q.remove(k);if(r==='ok')saved();else say(MSG[r])}}});
function find(){var w=$('mq').value.trim(),o=D&&w?findIn(D,w):[];
$('mhit').innerHTML=!w?'':o.length?o.slice(0,8).map(function(x){return'<button type="button" data-hit="'+E(x[0])+'"><b>'+E(x[0])+'</b> '+E(x[1])+'<i>+ ใส่ในพอร์ต</i></button>'}).join('')+more8(o.length):D?'<p>ไม่พบหุ้นนี้ในเว็บ ใช้ปุ่มเพิ่มสินทรัพย์อื่นแล้วใส่ราคาเองได้</p>':''}
$('mq').addEventListener('input',find);$('mq').addEventListener('keydown',function(e){if(e.key==='Enter'){var b=$('mhit').querySelector('button');if(b)b.click()}});$('mhit').addEventListener('click',function(e){var b=e.target.closest('[data-hit]');if(b){$('mq').value='';find();addStock(b.getAttribute('data-hit'))}});
window.addEventListener('storage',function(e){if(e.key===P.KEY)draw()});
function hash(){var m=/^#add=([A-Z0-9.\\-]{1,10})$/.exec(decodeURIComponent(location.hash));if(!m)return;history.replaceState(null,'',location.pathname);addStock(m[1])}
function where(){if(!GM.get().code)return;$('pwh').textContent='ซิงก์อยู่แล้ว';$('pwt').textContent='พอร์ตนี้เก็บในเครื่องนี้ และเก็บแบบเข้ารหัสบนเซิร์ฟเวอร์ของเว็บ เปิดในเครื่องอื่นได้ด้วย Passkey ที่เพิ่มไว้ หรือรหัส sync';$('pwa').textContent='จัดการ Passkey และรหัส sync'}
where();tabs();Q.early(draw);fetch('/data/my.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){D=j;j.s.forEach(function(x){by[x[0]]=x});P.coin(by);draw();hash();GM.sync(function(s){if(s!=='off')draw()})}).catch(function(){show();$('psum').innerHTML='<p class="mnone">โหลดราคาไม่ได้ตอนนี้ ลองรีเฟรชอีกครั้ง ข้อมูลพอร์ตของคุณยังอยู่ครบ</p>'})})();`;

module.exports = { page };
