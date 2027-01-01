'use strict';
/**
 * vote-id.js — เลขสุ่มของเบราว์เซอร์นี้ ให้เซิร์ฟเวอร์รู้ว่าโหวตใบไหนเป็นของเดิม (src/guard.js) · ใส่ในสคริปต์ของหน้า แล้วเรียก vid()
 * ไม่ใช่รหัส sync และไม่ผูกกับรายการหุ้น · เก็บไม่ได้ (โหมดส่วนตัวบางแบบ) = ใช้ได้จนปิดหน้า
 */
const JS = `var vik="my:vid",vidT="";function vid(){var t="";try{t=localStorage.getItem(vik)||""}catch(e){}if(!/^[0-9a-f]{32}$/.test(t))t=vidT;if(!t){t=[].map.call(crypto.getRandomValues(new Uint8Array(16)),function(b){return("0"+b.toString(16)).slice(-2)}).join("");try{localStorage.setItem(vik,t)}catch(e){}}return vidT=t}`;
module.exports = { JS };
