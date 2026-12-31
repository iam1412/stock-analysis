'use strict';

/**
 * og-image.js — รูปแชร์ 800×420 ต่อหุ้น (JPEG): ฉากของหมวดธุรกิจ + ตลาด ชื่อย่อ และชื่อหมวด ประกอบตอน build ด้วย Node ล้วน
 *
 * รูปมีแค่ตลาด ชื่อย่อ หมวด และชื่อเว็บ — ไม่ใส่ราคา/มูลค่า เพราะ LINE และ Facebook เก็บรูปเก่าไว้นาน
 * ฉากและตัวอักษรอยู่ใน og-atlas.bin (สร้างด้วย tools/make-og-atlas.js) · เขียนใหม่เฉพาะช่องที่มีตัวหนังสือ แถวอื่นใช้ไบต์เดิม
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), J = require('./jpeg-lite.js');
const W = 800, H = 420, COLS = W / 16, ROWS = Math.ceil(H / 16), GEN = 1;   // GEN = รุ่นของแบบ อยู่ในที่อยู่รูป: เปลี่ยนแบบ = เพิ่มเลข แอปแชตจะไม่ค้างรูปเก่า
const FILE = path.join(__dirname, 'og-atlas.bin');

/** ไฟล์ = [ความยาว JSON 4 ไบต์][JSON][ก้อนข้อมูล brotli ต่อกัน] · meta: { q, scene: {k: [เริ่ม, ยาว, สี]}, text: {k: [เริ่ม, ยาว, กว้าง, สูง, ระยะเลื่อน, เส้นฐาน]} } */
let A; const cache = new Map();
const atlas = () => { if (!A) { const b = fs.readFileSync(FILE), n = b.readUInt32BE(0); A = { ...JSON.parse(b.subarray(4, 4 + n)), at: b.subarray(4 + n) }; A.Q = J.quant(A.q); A.head = J.header(W, H, A.Q); } return A; };
const blob = ([at, len]) => zlib.brotliDecompressSync(atlas().at.subarray(at, at + len));
function glyph(k) {
  if (!Object.hasOwn(atlas().text, k)) return null;
  if (!cache.has(k)) { const t = A.text[k]; cache.set(k, { a: blob(t), w: t[2], h: t[3], adv: t[4], base: t[5] }); }
  return cache.get(k);
}
function scene(k) {
  const id = 'scene ' + k;
  if (!cache.has(id)) {
    const t = atlas().scene[k], b = blob(t), n = b.length / 2, co = new Int16Array(n), blocks = n / 64;
    for (let f = 0, i = 0; f < 64; f++) for (let j = 0; j < blocks; j++, i++) co[j * 64 + f] = (b[i] | b[n + i] << 8) << 16 >> 16;   // เก็บเรียงตามความถี่ แยกไบต์ต่ำ/สูง (บีบได้เล็กกว่า)
    cache.set(id, { co, rows: Array.from({ length: ROWS }, (_, r) => J.encodeRow(co, r, COLS)), tint: [1, 3, 5].map((i) => parseInt(t[2].slice(i, i + 2), 16)) });
  }
  return cache.get(id);
}

/** วางตัวหนังสือบนฉาก: list = [{ g, x, y(เส้นฐาน), rgb, s(ย่อ) }] */
function compose(sc, list) {
  const text = new Uint8Array(W * H), who = new Uint8Array(W * H), hit = new Set();
  list.forEach(({ g, x, y, s = 1 }, n) => {
    const w = Math.floor(g.w * s), h = Math.floor(g.h * s), x0 = Math.round(x), y0 = Math.round(y - g.base * s);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = g.a[Math.floor(j / s) * g.w + Math.floor(i / s)], px = x0 + i, py = y0 + j;
      if (!v || px < 0 || px >= W || py < 0 || py >= H) continue;
      const o = py * W + px; if (v > text[o]) { text[o] = v; who[o] = n; }
      for (const d of [0, 5]) if (py + d < H) hit.add(((py + d) >> 4) * COLS + (px >> 4));   // +5 = เงา
    }
  });
  const col = list.map((t) => J.ycc(...t.rgb)), co = Int16Array.from(sc.co), Y = new Float64Array(256), C = [new Float64Array(64), new Float64Array(64)], px = new Float64Array(64);
  for (const m of hit) {
    const at = m * 384, mx = (m % COLS) * 16, my = Math.floor(m / COLS) * 16;
    for (let b = 0; b < 4; b++) { J.idct(co, at + b * 64, A.Q[0], px); for (let i = 0; i < 64; i++) Y[((b >> 1) * 8 + (i >> 3)) * 16 + (b & 1) * 8 + (i & 7)] = px[i]; }
    J.idct(co, at + 256, A.Q[1], C[0]); J.idct(co, at + 320, A.Q[1], C[1]);
    const nb = new Float64Array(64), nr = new Float64Array(64);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = y * 16 + x, k = (y >> 1) * 8 + (x >> 1), X = mx + x, yy = my + y, o = yy * W + X, a = yy < H ? text[o] / 255 : 0;
      const sh = 0.75 * Math.max(yy - 3 >= 0 && yy - 3 < H ? text[o - 3 * W] : 0, yy - 5 >= 0 && yy - 5 < H ? text[o - 5 * W] * 0.6 : 0) / 255, t = a ? col[who[o]] : null, keep = (1 - sh) * (1 - a);
      Y[i] = (Y[i] + 128) * keep + (t ? t[0] * a : 0) - 128;
      nb[k] += (C[0][k] * keep + (t ? t[1] * a : 0)) / 4; nr[k] += (C[1][k] * keep + (t ? t[2] * a : 0)) / 4;
    }
    for (let b = 0; b < 4; b++) { for (let i = 0; i < 64; i++) px[i] = Y[((b >> 1) * 8 + (i >> 3)) * 16 + (b & 1) * 8 + (i & 7)]; J.fdct(px, A.Q[0], co, at + b * 64); }
    J.fdct(nb, A.Q[1], co, at + 256); J.fdct(nr, A.Q[1], co, at + 320);
  }
  const rows = sc.rows.slice(); for (const r of new Set([...hit].map((m) => Math.floor(m / COLS)))) rows[r] = J.encodeRow(co, r, COLS);
  return J.assemble(A.head, rows);
}

/** { symbol, market, category(slug) } → Buffer JPEG · อักษรที่ไม่มีแบบ = null (ผู้เรียกใช้รูปกลาง) */
function ogImage({ symbol, market, category }) {
  const gs = [...String(symbol).toUpperCase()].map((c) => glyph('g ' + c));
  if (!gs.length || gs.some((g) => !g)) return null;
  const cat = category && hasCategory(category) ? category : '', sc = scene(cat), total = gs.reduce((s, g) => s + g.adv, 0), s = Math.min(1, 640 / total);
  const mid = (g) => (W - g.adv) / 2 - 4, top = glyph('m ' + (market === 'TH' || market === 'US' ? market : '')), sub = glyph('c ' + cat), list = [{ g: top, x: mid(top), y: 263, rgb: sc.tint }];
  let x = (W - total * s) / 2;
  for (const g of gs) { list.push({ g, x: x - 4 * s, y: 354, s, rgb: [255, 255, 255] }); x += g.adv * s; }
  list.push({ g: sub, x: mid(sub), y: 397, rgb: [255, 255, 255] });
  return compose(sc, list);
}
const hasCategory = (slug) => Object.hasOwn(atlas().scene, slug);
module.exports = { ogImage, hasCategory, GEN, W, H, FILE };
