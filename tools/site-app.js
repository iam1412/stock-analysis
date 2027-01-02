'use strict';
/**
 * site-app.js — ส่วน "ติดตั้งเป็นแอป" ของเว็บ · docs/app.md
 *   APP      = _template/app.js ต่อท้าย /static/site/head.js และ home.js (ไฟล์กลาง หน้าเว็บไม่เปลี่ยน)
 *   stamp()  = ใส่เลขรุ่นในหน้าแรก ให้ /sw.js รู้ว่าหน้าที่เก็บไว้เก่าหรือยัง (เทียบทั้งหน้าไม่ได้ เพราะ Cloudflare แทรกสคริปต์ที่ต่างกันทุกครั้ง)
 *   MANIFEST = ชื่อ ไอคอน และทางลัดตอนติดตั้ง
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = '\n' + fs.readFileSync(path.join(__dirname, '..', '_template', 'app.js'), 'utf8').replace(/^\s*\/\/.*\n/gm, '').replace(/\n\s+/g, '\n').trim() + '\n';
const icon = (n, p) => ({ src: `/static/icon-${p ? p + '-' : ''}${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: p || 'any' });
// id คงเดิม: เครื่องที่ติดตั้งไว้แล้วได้ของใหม่ ไม่กลายเป็นคนละแอป
const MANIFEST = JSON.stringify({
  id: '/all/my', name: 'กาวหุ้น', short_name: 'กาวหุ้น', description: 'ดูว่าหุ้นไทยและหุ้นสหรัฐถูกหรือแพง เทียบราคากับมูลค่าเหมาะสม', lang: 'th', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#f1f5fc', theme_color: '#102545', categories: ['finance'],
  icons: [icon(192), icon(512), icon(192, 'maskable'), icon(512, 'maskable')],
  shortcuts: [['หุ้นของฉัน', '/all/my'], ['คัดกรองหุ้น', '/all/screen'], ['เครื่องมือการเงิน', '/tools']].map(([name, url]) => ({ name, url, icons: [icon(192)] })),
}) + '\n';
const stamp = (html, parts) => html.replace('</head>', () => `<meta name="gh-build" content="${crypto.createHash('sha256').update([html, ...parts].join('\0')).digest('hex').slice(0, 12)}">\n</head>`);
module.exports = { APP, MANIFEST, stamp };
