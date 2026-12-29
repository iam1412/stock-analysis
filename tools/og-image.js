'use strict';

/**
 * og-image.js — รูปแชร์ 1200×630 ต่อหุ้น (PNG 16 สี) ประกอบจาก og-atlas.json ด้วย Node ล้วน ไม่มี dependency
 *
 * รูปมีแค่ตลาด ชื่อย่อ หมวด และชื่อเว็บ — ไม่ใส่ราคา/มูลค่า เพราะ LINE และ Facebook เก็บรูปเก่าไว้นาน ตัวเลขจะค้างผิด
 */
const zlib = require('zlib'), A = require('./og-atlas.json');
const W = 1200, H = 630, ROW = W / 2 + 1; // ไบต์แรกของแถว = ตัวกรอง PNG (0)

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8); return b; };

const cache = new Map();
const piece = (kind, k) => {
  const id = kind + ':' + k, p = Object.hasOwn(A[kind], k) ? A[kind][k] : null;
  if (p && !cache.has(id)) cache.set(id, { w: p.w, h: p.h, d: zlib.inflateRawSync(Buffer.from(p.d, 'base64')) });
  return p ? cache.get(id) : null;
};
// วางชิ้นส่วนทับพื้น: จุดที่สว่างกว่าชนะ · step > 1 = ย่อ (ชื่อย่อยาวผิดปกติ)
function put(px, p, x0, y0, step = 1) {
  for (let y = 0; y * step < p.h; y++) for (let x = 0; x * step < p.w; x++) {
    const i = Math.floor(y * step) * p.w + Math.floor(x * step), v = i & 1 ? p.d[i >> 1] & 15 : p.d[i >> 1] >> 4;
    if (!v || x0 + x >= W) continue;
    const o = (y0 + y) * ROW + 1 + ((x0 + x) >> 1), odd = (x0 + x) & 1, old = odd ? px[o] & 15 : px[o] >> 4;
    if (v > old) px[o] = odd ? (px[o] & 240) | v : (px[o] & 15) | (v << 4);
  }
}
const bases = new Map();
function base(mk) {
  if (!bases.has(mk)) { const p = piece('base', mk), b = Buffer.alloc(ROW * H); for (let y = 0; y < H; y++) p.d.copy(b, y * ROW + 1, y * W / 2, (y + 1) * W / 2); bases.set(mk, b); }
  return Buffer.from(bases.get(mk));
}
const IHDR = Buffer.alloc(13); IHDR.writeUInt32BE(W, 0); IHDR.writeUInt32BE(H, 4); IHDR[8] = 4; IHDR[9] = 3;

/** { symbol, market, category(slug), color '#rrggbb' } → Buffer PNG · อักษรที่ไม่มีแบบ = null (ผู้เรียกใช้รูปกลาง) */
function ogImage({ symbol, market, category, color }) {
  const gs = [...String(symbol).toUpperCase()].map((c) => piece('glyph', c));
  if (!gs.length || gs.some((g) => !g)) return null;
  const px = base(market === 'TH' || market === 'US' ? market : ''), total = gs.reduce((s, g) => s + g.w, 0), step = Math.max(1, total / 1040);
  let x = 80;
  for (const g of gs) { put(px, g, x, 158 + Math.round((220 - 220 / step) / 2), step); x += Math.ceil(g.w / step); }
  const cat = category && piece('cat', category);
  if (cat) put(px, cat, 80, 388);
  const rgb = /^#[0-9a-f]{6}$/i.test(color || '') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : [21, 87, 176];
  const pal = Buffer.from(Array.from({ length: 16 }, (_, i) => rgb.map((c) => Math.round(c + (255 - c) * i / 15))).flat());
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', IHDR), chunk('PLTE', pal), chunk('IDAT', zlib.deflateSync(px, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { ogImage, hasCategory: (slug) => Object.hasOwn(A.cat, slug) };
