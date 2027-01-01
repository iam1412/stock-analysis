'use strict';
/**
 * ask-page.js — หน้า /all/ask (ขอหุ้นที่อยากให้วิเคราะห์) · โครงเปล่า เบราว์เซอร์เติมจาก /api/ask (src/voice.js) + /data/my.json
 * เครื่องนี้จำว่าตัวเองขออะไรไว้ localStorage "my:ask1" = { "TH:XYZ": { d: วันที่ขอ, n: ชื่อ } } ไม่ซิงก์ · เซิร์ฟเวอร์เก็บแค่ยอดรวมต่อหุ้น
 */
const DP = require('./daily-pages.js'), VOTE_ID = require('./vote-id.js');
const ART = require('./art.js');
const ASK = { href: '/all/ask', label: 'ขอหุ้นที่อยากให้วิเคราะห์' };

const CSS = `${DP.CSS}
  .mcard.akf{margin-top:20px}.sstep+.rnote{margin-top:16px}
  .akf{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px}.akf fieldset{display:flex;gap:8px;margin:0;padding:0;border:0}.akf legend{padding:0 0 4px;font-size:14px;font-weight:600;color:var(--ink)}
  .akf fieldset label{position:relative}.akf fieldset input{position:absolute;inset:0;width:100%;min-width:0;height:100%;margin:0;opacity:0;cursor:pointer}.akf fieldset span{display:flex;align-items:center;min-height:44px;padding:8px 18px;border-radius:99px;box-shadow:inset 0 0 0 1px var(--line-2);font-weight:600;color:var(--ink-2)}
  .akf fieldset input:checked+span{background:#1557b0;box-shadow:none;color:#fff}.akf fieldset input:focus-visible+span{outline:2px solid #1557b0;outline-offset:2px}
  .akq{flex:1 1 240px;max-width:380px}.akq label{display:block;margin-bottom:4px;font-size:14px;font-weight:600;color:var(--ink)}.mcard .akq input{width:100%;max-width:none;box-sizing:border-box}
  .akl{margin:12px 0 0;padding:0;list-style:none;border-radius:18px;background:var(--card);box-shadow:var(--shadow)}.akl li{display:flex;align-items:center;gap:12px 16px;padding:12px 20px;border-top:1px solid var(--line)}.akl li:first-child{border:0}
  .akl li>span{flex:1;min-width:0;overflow-wrap:anywhere;color:var(--ink-2);line-height:1.5}.akl b{color:var(--ink)}.akl small{display:block;font-size:13.5px;color:var(--muted)}.akl em{flex:none;font-style:normal;font-size:14.5px;font-variant-numeric:tabular-nums;color:var(--ink-2)}.akl .mx{flex:none;margin:0}.akl .mx button,.akl .mx a{min-height:44px}
  .akl .mx button[aria-pressed=true]{background:#e0f2e6;box-shadow:none;color:#137333}
  @media(max-width:560px){.akf .mbtn{width:100%}.akl li{padding:12px 16px;gap:10px}}`;
const STEPS = [['start-stock', 'บอกชื่อหุ้น', 'หุ้นไทยหรือหุ้นสหรัฐที่ยังไม่มีในเว็บ'], ['step-compare', 'คนอื่นกดขอตามได้', 'ตัวที่มีคนขอมากจะอยู่ด้านบน'], ['step-analyse', 'เราเลือกไปวิเคราะห์', 'ดูจากจำนวนคนขอและข้อมูลงบที่หาได้ จึงไม่ได้ทำครบทุกตัว']];

function page() {
  return {
    ...ASK, ...ART.headIcon('site', 'start-stock'), style: CSS, h1: ASK.label, title: 'ขอหุ้นที่อยากให้วิเคราะห์ โหวตให้ตัวที่อยากอ่าน', type: 'WebPage', parents: [DP.MY],
    desc: 'หาหุ้นไทยหรือหุ้นสหรัฐที่สนใจไม่เจอ บอกชื่อไว้ได้ที่นี่ หรือกดขอตามหุ้นที่คนอื่นเสนอ โดยไม่ต้องสมัครสมาชิก',
    lead: 'หาหุ้นที่สนใจไม่เจอ บอกชื่อไว้ได้เลย ไม่ต้องสมัครสมาชิก',
    body: `    <noscript><p class="rnote">หน้านี้ต้องเปิด JavaScript เพื่อส่งคำขอ</p></noscript>
    <form class="mcard akf" id="akf"><fieldset><legend>ตลาด</legend><label><input type="radio" name="mk" value="TH" checked><span>หุ้นไทย</span></label><label><input type="radio" name="mk" value="US"><span>หุ้นสหรัฐ</span></label></fieldset><div class="akq"><label for="akq">ชื่อย่อหุ้น</label><input id="akq" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="เช่น ABC"></div><button class="mbtn main">ขอหุ้นตัวนี้</button></form>
    <div id="akr" role="status"></div>
    <p id="mmsg" class="mmsg" role="status"></p>
    <section class="gsec" id="akmy" hidden></section>
    <section class="gsec"><h2>หุ้นที่มีคนขอมากที่สุด</h2><div id="aktop"><p class="rnote">กำลังโหลด</p></div></section>
    <section class="gsec"><h2>ขอแล้วเกิดอะไรขึ้น</h2><ol class="sstep">${STEPS.map(([ic, t, d], n) => `<li>${ART.icon('site', ic, 64)}<div><b><i>${n + 1}</i>${t}</b><span>${d}</span></div></li>`).join('')}</ol>
    <p class="rnote">จำนวนคนขอบอกแค่ว่ามีคนอยากอ่าน ไม่ได้บอกว่าหุ้นน่าซื้อ เราไม่เก็บชื่อหรือบัญชีของคนขอ อ่านเพิ่มที่<a href="/info/privacy">นโยบายความเป็นส่วนตัว</a></p></section>
    <script>${JS}</script>`,
  };
}

const JS = `(function(){
var akk='my:ask1',$=function(i){return document.getElementById(i)},E=function(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})},MK={TH:'หุ้นไทย',US:'หุ้นสหรัฐ'},top=null,have={},busy=false,MON=${JSON.stringify(DP.MON)};
var NO={shape:'ชื่อย่อนี้ไม่ตรงรูปแบบของตลาดที่เลือก ตรวจตัวสะกดหรือเปลี่ยนตลาด',none:'ไม่พบหุ้นชื่อนี้ในตลาดที่เลือก ตรวจตัวสะกดหรือเปลี่ยนตลาด',etf:'ตัวนี้เป็นกองทุน เว็บนี้วิเคราะห์เฉพาะหุ้นของบริษัท',otc:'ตัวนี้ซื้อขายนอกตลาดหลัก งบมักไม่ครบ เราจึงยังไม่รับ',dr:'ตัวนี้เป็น DR ขอหุ้นต้นทางในตลาดสหรัฐแทนได้',old:'ตัวนี้ไม่มีการซื้อขายมานานกว่า 30 วัน',full:'ตอนนี้รายการคำขอเต็มแล้ว กดขอตามหุ้นที่มีอยู่ได้'};
${VOTE_ID.JS}
function mine(){try{var o=JSON.parse(localStorage.getItem(akk));return o&&typeof o==='object'&&!Array.isArray(o)?o:{}}catch(e){return{}}}
function keep(o){try{localStorage.setItem(akk,JSON.stringify(o));return true}catch(e){return false}}
var sayT;function say(t){$('mmsg').textContent=t;clearTimeout(sayT);sayT=setTimeout(function(){$('mmsg').textContent=''},7000)}
function res(h){$('akr').innerHTML=h?'<div class="mcard">'+h+'</div>':''}
function link(s){return'<a href="/'+encodeURIComponent(s)+'"><b>'+E(s)+'</b></a>'}
function bt(s,mk,on){return'<div class="mx"><button type="button" data-s="'+E(s)+'" data-mk="'+mk+'" aria-pressed="'+on+'" aria-label="'+(on?'ยกเลิกคำขอ ':'ขอ ')+E(s)+'">'+(on?'✓ ขอแล้ว':'ขอด้วย')+'</button></div>'}
function site(s,mk){return have[mk+':'+s]}
function draw(){var me=mine(),ks=Object.keys(me).filter(function(k){return/^(TH|US):[A-Z0-9&-]{1,14}$/.test(k)&&me[k]}).sort(function(a,b){return(me[b].d||'')<(me[a].d||'')?-1:1});
$('akmy').hidden=!ks.length;$('akmy').innerHTML=ks.length?'<h2>ที่คุณขอ</h2><ul class="akl">'+ks.map(function(k){var mk=k.slice(0,2),s=k.slice(3),h=site(s,mk),d=/^\\d{4}-\\d\\d-\\d\\d$/.test(me[k].d)?me[k].d.split('-'):null;return'<li><span>'+(h?link(h):'<b>'+E(s)+'</b>')+' '+E(me[k].n||'')+'<small>'+(h?'มีรายงานแล้ว':MK[mk]+(d?' ขอเมื่อ '+ +d[2]+' '+MON[d[1]-1]:''))+'</small></span>'+(h?'<div class="mx"><a class="go" href="/'+encodeURIComponent(h)+'">อ่านรายงาน</a></div>':bt(s,mk,true))+'</li>'}).join('')+'</ul>':'';
if(!top)return;var xs=top.filter(function(r){return!site(r[0],r[1])&&r[3]>0}).sort(function(a,b){return b[3]-a[3]});$('aktop').innerHTML=xs.length?'<ul class="akl">'+xs.map(function(r){return'<li><span><b>'+E(r[0])+'</b> '+E(r[2])+'<small>'+(MK[r[1]]||'')+'</small></span><em>'+Number(r[3]).toLocaleString()+' คน</em>'+bt(r[0],r[1],!!me[r[1]+':'+r[0]])+'</li>'}).join('')+'</ul>':'<div class="mcard"><p>ยังไม่มีใครขอหุ้น เสนอตัวแรกได้ด้านบน</p></div>'}
function send(s,mk,on,typed){if(busy)return;var me=mine(),k=mk+':'+s;if(on&&me[k]){res('<p>คุณขอ <b>'+E(s)+'</b> ไว้แล้ว</p>');return}if(!keep(me)){say('เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล จึงส่งคำขอไม่ได้ ลองปิดโหมดส่วนตัว');return}busy=true;if(typed)res('<p>กำลังตรวจชื่อหุ้น</p>');
fetch('/api/ask',{method:'POST',headers:{'content-type':'application/json','x-vote-id':vid()},body:JSON.stringify({s:s,mk:mk,on:on?1:0})}).then(function(r){if(!r.ok)throw r.status;return r.json()}).then(function(d){if(d.have){have[mk+':'+s]=d.have;res('<p>'+link(d.have)+' มีรายงานแล้ว <a href="/'+encodeURIComponent(d.have)+'">เปิดอ่านได้เลย</a></p>');draw();return}if(d.no){var om=mk==='TH'?'US':'TH',oh=(d.no==='shape'||d.no==='none')&&site(om==='US'?s.replace('.','-'):s,om);res('<p>'+(oh?link(oh)+' เป็น'+MK[om]+' มีรายงานแล้ว <a href="/'+encodeURIComponent(oh)+'">เปิดอ่านได้เลย</a>':NO[d.no]||NO.none)+'</p>');return}
var n=new Date(),me=mine();k=d.mk+':'+d.s;if(on)me[k]={d:n.getFullYear()+'-'+('0'+(n.getMonth()+1)).slice(-2)+'-'+('0'+n.getDate()).slice(-2),n:d.name};else delete me[k];keep(me);top=(top||[]).filter(function(r){return r[0]!==d.s||r[1]!==d.mk});if(d.n>0)top.push([d.s,d.mk,d.name,d.n]);if(typed){$('akq').value='';res('<p>รับคำขอ <b>'+E(d.s)+'</b> '+E(d.name)+' แล้ว ตอนนี้มีคนขอ '+d.n.toLocaleString()+' คน</p>')}else{res('');say(on?'ขอ '+d.s+' แล้ว':'ยกเลิกคำขอ '+d.s+' แล้ว')}draw()})
.catch(function(s){var t=s===429?'ส่งคำขอถี่เกินไปหรือครบจำนวนของวันนี้แล้ว ลองใหม่ภายหลัง':'ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง';if(typed)res('<p>'+t+'</p>');else say(t)}).then(function(){busy=false})}
function mk(){return $('akf').elements.mk.value}
$('akf').addEventListener('submit',function(e){e.preventDefault();var s=$('akq').value.trim().toUpperCase().replace(/\\.BK$/,''),m=mk();if(m==='US')s=s.replace('.','-');if(!s){$('akq').focus();return}var h=site(s,m);if(h){res('<p>'+link(h)+' มีรายงานแล้ว <a href="/'+encodeURIComponent(h)+'">เปิดอ่านได้เลย</a></p>');return}send(s,m,true,true)});
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-mk]');if(b)send(b.getAttribute('data-s'),b.getAttribute('data-mk'),b.getAttribute('aria-pressed')!=='true')});
function hash(){var m=/^#q=(.+)/.exec(location.hash);if(!m)return;try{$('akq').value=decodeURIComponent(m[1]).slice(0,12).toUpperCase();$('akq').focus()}catch(e){}}
hash();window.addEventListener('hashchange',hash);draw();
fetch('/api/ask').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){top=d.top||[];draw()}).catch(function(){$('aktop').innerHTML='<div class="mcard"><p>โหลดรายการไม่ได้ตอนนี้ ยังส่งคำขอด้านบนได้</p></div>'});
fetch('/symbols.json').then(function(r){return r.json()}).then(function(d){Object.keys(d).forEach(function(s){have[d[s]+':'+s]=s});draw()}).catch(function(){});
})();`;
module.exports = { ASK, page, JS, CSS };
