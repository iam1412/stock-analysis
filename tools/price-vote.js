'use strict';
/**
 * price-vote.js — แถบโหวต "ราคานี้ถูกหรือแพง" ใต้กล่องสรุปของรายงาน (ใบที่มีดีลซื้อกิจการไม่มีกล่องสรุป จึงไม่มีโหวต)
 * ยอดรวมอยู่ที่ /api/price-vote (src/voice.js) · เครื่องนี้จำแค่ที่ตัวเองกด localStorage "pv:<ชื่อย่อ>" = { v: c|f|e, m: เดือนที่โหวต, p: ราคาตอนนั้น }
 * ดึงยอดเฉพาะคนที่โหวตแล้ว: ไม่เพิ่มคำขอตอนเปิดหน้า และไม่ชี้นำก่อนกด
 */
const VOTE_ID = require('./vote-id.js');
const PICKS = [['c', 'ถูก'], ['f', 'พอดี'], ['e', 'แพง']], MIN = 5;
const CSS = `.pv{margin-top:14px;padding:16px 20px;background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);font-size:15px;line-height:1.6}.pv[hidden],.pv [hidden]{display:none}.pv-q{display:flex;flex-wrap:wrap;align-items:center;gap:10px 20px}.pv-q h3{flex:1 1 260px;margin:0;font-family:var(--display);font-size:16.5px;line-height:1.45;color:var(--ink)}.pv-q h3 span{display:block;font-family:inherit;font-size:13.5px;font-weight:400;color:var(--muted)}.pv-b{display:flex;gap:8px}.pv-b button{min-width:84px;min-height:44px;padding:8px 18px;border:0;border-radius:99px;background:var(--card-2);box-shadow:inset 0 0 0 1px var(--line-2);font:inherit;font-weight:600;color:var(--ink);cursor:pointer}.pv-b button:hover{background:var(--blue-soft)}.pv-b button[aria-pressed=true]{background:#1557b0;box-shadow:none;color:#fff}.pv-b button:disabled{opacity:.6;cursor:default}.pv-b button:focus-visible{outline:2px solid #1557b0;outline-offset:2px}.pv-r{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}.pv-r dl{display:grid;gap:8px;margin:0}.pv-r dl>div{display:grid;grid-template-columns:44px minmax(0,1fr) 120px;align-items:center;gap:12px}.pv-r dt{color:var(--ink)}.pv-r dd{margin:0;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}.pv-r i{height:10px;border-radius:99px;background:var(--blue-soft);overflow:hidden}.pv-r u{display:block;height:100%;border-radius:99px;background:#1557b0}.pv p{margin:8px 0 0;max-width:none;font-size:13.5px;color:var(--muted)}.pv p:empty{display:none}@media(max-width:560px){.pv{padding:16px}.pv-q h3{flex-basis:100%}.pv-b{width:100%}.pv-b button{flex:1;min-width:0;padding:8px 6px}.pv-r dl>div{grid-template-columns:40px minmax(0,1fr) 96px;gap:10px}}`;

const html = (price) => `<div class="pv" id="pv" hidden><div class="pv-q"><h3>คุณว่าราคานี้ถูกหรือแพง<span>ราคาปิด ${price}</span></h3><div class="pv-b" role="group" aria-label="โหวตราคา">${PICKS.map(([k, t]) => `<button type="button" data-v="${k}" aria-pressed="false">${t}</button>`).join('')}</div></div><div class="pv-r" hidden></div><p id="pvm" role="status"></p></div>`;

const script = (sym, price) => `<script>(function(){var S=${JSON.stringify(sym)},P=${JSON.stringify(price)},pvk="pv:"+S,B=document.getElementById("pv"),M=document.getElementById("pvm"),R=B.querySelector(".pv-r"),T=${JSON.stringify(Object.fromEntries(PICKS))},bs=[].slice.call(B.querySelectorAll("[data-v]"));
function get(){try{var o=JSON.parse(localStorage.getItem(pvk));return o&&T[o.v]?o:null}catch(e){return null}}
function put(o){try{o?localStorage.setItem(pvk,JSON.stringify(o)):localStorage.removeItem(pvk);return true}catch(e){return false}}
function marks(){var o=get();bs.forEach(function(b){b.setAttribute("aria-pressed",!!o&&b.getAttribute("data-v")===o.v)})}
function show(d){var o=get(),n=d?d.c+d.f+d.e:0;marks();R.hidden=!o||!d;if(!o||!d)return;
R.innerHTML=(n<${MIN}?"":"<dl>"+["c","f","e"].map(function(k){var w=Math.round(d[k]/n*100);return"<div><dt>"+T[k]+"</dt><i><u style=\\"width:"+w+"%\\"></u></i><dd>"+w+"% ("+d[k].toLocaleString()+")</dd></div>"}).join("")+"</dl>")+"<p>"+(n<${MIN}?"ตอนนี้มี "+n+" เสียง ยังน้อยเกินกว่าจะสรุป":n.toLocaleString()+" เสียงใน 3 เดือนล่าสุด")+" เป็นความเห็นของผู้อ่าน ไม่ใช่คำแนะนำซื้อขาย</p>";
var q=document.createElement("p");q.textContent="คุณโหวตว่า"+T[o.v]+(o.p?" ตอนราคา "+o.p:"")+" กดปุ่มเดิมอีกครั้งเพื่อยกเลิก";R.appendChild(q)}
${VOTE_ID.JS}
function api(u,m){return fetch("/api/price-vote/"+encodeURIComponent(S)+u,{method:m,headers:m==="POST"?{"x-vote-id":vid()}:{}}).then(function(r){if(!r.ok)throw r.status;return r.json()})}
bs.forEach(function(b){b.addEventListener("click",function(){var o=get(),v=b.getAttribute("data-v"),to=o&&o.v===v?"none":v;if(!put(o)&&to!=="none"){M.textContent="เบราว์เซอร์นี้ไม่ยอมให้เก็บข้อมูล จึงโหวตไม่ได้ ลองปิดโหมดส่วนตัว";return}
bs.forEach(function(x){x.disabled=true});M.textContent="";api("?to="+to,"POST").then(function(d){put(to==="none"?null:{v:to,m:d.m,p:P});show(d);if(to==="none")M.textContent="ยกเลิกโหวตแล้ว"}).catch(function(s){M.textContent=s===429?"มีการโหวตจากอินเทอร์เน็ตที่คุณใช้อยู่ถี่เกินไปหรือครบจำนวนของวันนี้แล้ว ลองใหม่ภายหลัง":"ส่งโหวตไม่สำเร็จ ลองใหม่อีกครั้ง"}).then(function(){bs.forEach(function(x){x.disabled=false})})})});
B.hidden=false;marks();if(get())api("","GET").then(show).catch(function(){})})();</script>`;

/** ใส่ต่อจากกล่องสรุป · ไม่มีกล่องสรุปหรือไม่มีราคา = คืนหน้าเดิม */
function inject(page, sym, price) {
  const at = page.indexOf('<section id="sec1"'), sum = page.indexOf('id="summary"'), hi = page.indexOf('</head>'), end = page.lastIndexOf('</body>');
  if (!price || at < 0 || sum < 0 || sum > at || hi < 0 || end < 0) return page;
  return page.slice(0, hi) + `<style>${CSS}</style>\n` + page.slice(hi, at) + html(price) + '\n  ' + page.slice(at, end) + script(sym, price) + '\n' + page.slice(end);
}
module.exports = { inject, html, script, CSS, MIN };
