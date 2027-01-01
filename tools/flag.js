'use strict';
// flag.js — ธงไทยและสหรัฐแบบเดียวกันทั้งเว็บ วาดด้วย CSS (อีโมจิธงบน Windows แสดงเป็นตัวอักษร TH/US)
// ใช้: <i class="gflag th|us" role="img" aria-label="หุ้นไทย|หุ้นสหรัฐ"></i>
const CSS = '.gflag{display:inline-block;width:21px;height:14px;border-radius:2.5px;box-shadow:0 0 0 1px #10254526;vertical-align:-1px}.gflag.th{background:linear-gradient(#d22f3c 16.6%,#fff 16.6% 33.3%,#27346b 33.3% 66.6%,#fff 66.6% 83.3%,#d22f3c 83.3%)}.gflag.us{background:radial-gradient(circle at 2.5px 2.5px,#fff .6px,#0000 1px),radial-gradient(circle at 6.5px 2.5px,#fff .6px,#0000 1px),radial-gradient(circle at 4.5px 4.2px,#fff .6px,#0000 1px),radial-gradient(circle at 2.5px 6px,#fff .6px,#0000 1px),radial-gradient(circle at 6.5px 6px,#fff .6px,#0000 1px),linear-gradient(#2b3a77,#2b3a77) 0 0/9px 8px no-repeat,repeating-linear-gradient(#c8313e 0 2px,#fff 2px 4px)}';
module.exports = { CSS };
