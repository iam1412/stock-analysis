'use strict';
/**
 * jpeg-lite.js — ตัวเข้ารหัส JPEG (baseline, สี 4:2:0) ด้วย Node ล้วน สำหรับรูปแชร์รายหุ้น (og-image.js)
 *
 * ภาพ = สัมประสิทธิ์ที่ปัดแล้ว Int16Array ลำดับ MCU (16×16 จุด): Y×4, Cb, Cr บล็อกละ 64 ค่าแบบซิกแซก
 * ทุกแถว MCU จบด้วย restart marker ⇒ แถวที่ไม่มีตัวหนังสือใช้ไบต์เดิมซ้ำได้ ไม่ต้องเข้ารหัสใหม่ทุกหุ้น
 */
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const scale = (t, q) => t.map((v) => Math.min(255, Math.max(1, Math.floor((v * (q < 50 ? 5000 / q : 200 - 2 * q) + 50) / 100))));
const LUM = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const CHR = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)];
const quant = (q) => [scale(LUM, q), scale(CHR, q)];

// ตาราง Huffman มาตรฐาน (ITU T.81 ภาคผนวก K)
const AC = (counts, hex) => [counts, [...Buffer.from(hex, 'hex')]], DCV = Array.from({ length: 12 }, (_, i) => i);
const HT = [
  [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], DCV], AC([0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], '01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa'),
  [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], DCV], AC([0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], '0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa'.replace(' ', '')),
];
const codes = ([n, v]) => { const o = new Uint32Array(256); let c = 0, k = 0; for (let l = 0; l < 16; l++, c <<= 1) for (let i = 0; i < n[l]; i++) o[v[k++]] = (c++ << 5) | (l + 1); return o; };   // รหัส << 5 | จำนวนบิต
const HC = HT.map(codes);

const COS = Float64Array.from({ length: 64 }, (_, i) => Math.cos((2 * (i & 7) + 1) * (i >> 3) * Math.PI / 16) * ((i >> 3) ? 0.5 : Math.SQRT1_2 / 2)), tmp = new Float64Array(64);   // [ความถี่ u][ตำแหน่ง x]
function fdct(px, q, out, at) {   // px 64 จุด (ลบ 128 แล้ว) → สัมประสิทธิ์ที่ปัดแล้ว
  for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += px[y * 8 + x] * COS[u * 8 + x]; tmp[y * 8 + u] = s; }
  for (let k = 0; k < 64; k++) { const z = ZZ[k], u = z & 7, v = z >> 3; let s = 0; for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * COS[v * 8 + y]; out[at + k] = Math.round(s / q[z]); }
}
function idct(co, at, q, px) {
  const f = new Float64Array(64); for (let k = 0; k < 64; k++) f[ZZ[k]] = co[at + k] * q[ZZ[k]];
  for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += f[v * 8 + u] * COS[u * 8 + x]; tmp[v * 8 + x] = s; }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let s = 0; for (let v = 0; v < 8; v++) s += tmp[v * 8 + x] * COS[v * 8 + y]; px[y * 8 + x] = s; }
}

/** เข้ารหัสหนึ่งแถว MCU → Buffer (ไม่รวม restart marker) */
let bufRow = Buffer.alloc(1 << 18);
function encodeRow(co, row, perRow) {
  let n = 0, acc = 0, bits = 0; const dc = [0, 0, 0];
  const put = (v, l) => { acc = (acc << l) | v; bits += l; while (bits >= 8) { const b = (acc >> (bits - 8)) & 255; bufRow[n++] = b; if (b === 255) bufRow[n++] = 0; bits -= 8; } acc &= (1 << bits) - 1; };
  const code = (c) => put(c >>> 5, c & 31), mag = (v) => { const l = 32 - Math.clz32(Math.abs(v)); if (l) put(v < 0 ? v + (1 << l) - 1 : v, l); };
  for (let m = 0; m < perRow; m++) for (let b = 0; b < 6; b++) {
    const at = ((row * perRow + m) * 6 + b) * 64, c = b < 4 ? 0 : b - 3, h = b < 4 ? 0 : 2, d = co[at] - dc[c]; dc[c] = co[at];
    code(HC[h][32 - Math.clz32(Math.abs(d))]); mag(d);
    let run = 0, last = 63; while (last && !co[at + last]) last--;
    for (let k = 1; k <= last; k++) { const v = co[at + k]; if (!v) { run++; continue; } for (; run > 15; run -= 16) code(HC[h + 1][0xf0]); code(HC[h + 1][run << 4 | (32 - Math.clz32(Math.abs(v)))]); mag(v); run = 0; }
    if (last < 63) code(HC[h + 1][0]);
  }
  if (bits) put((1 << (8 - bits)) - 1, 8 - bits);
  return Buffer.from(bufRow.subarray(0, n));
}
const seg = (m, d) => Buffer.concat([Buffer.from([255, m, (d.length + 2) >> 8, (d.length + 2) & 255]), Buffer.from(d)]);
const header = (w, h, q) => Buffer.concat([Buffer.from([255, 0xd8]), seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...q.map((t, i) => seg(0xdb, [i, ...ZZ.map((z) => t[z])])),
  seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), ...HT.map(([n, v], i) => seg(0xc4, [(i & 1) << 4 | i >> 1, ...n, ...v])), seg(0xdd, [Math.ceil(w / 16) >> 8, Math.ceil(w / 16) & 255]), seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])]);
/** ประกอบไฟล์จากแถวที่เข้ารหัสแล้ว */
const assemble = (head, rows) => Buffer.concat([head, ...rows.flatMap((r, i) => (i < rows.length - 1 ? [r, Buffer.from([255, 0xd0 + (i & 7)])] : [r])), Buffer.from([255, 0xd9])]);

/** RGB (3 ไบต์ต่อจุด) → สัมประสิทธิ์ทั้งภาพ · ขอบที่ไม่เต็ม MCU ใช้จุดริมสุดซ้ำ */
function analyse(rgb, w, h, q) {
  const cols = Math.ceil(w / 16), rows = Math.ceil(h / 16), out = new Int16Array(cols * rows * 384), Y = new Float64Array(256), C = [new Float64Array(64), new Float64Array(64)], px = new Float64Array(64);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    C[0].fill(0); C[1].fill(0);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = (Math.min(h - 1, r * 16 + y) * w + Math.min(w - 1, c * 16 + x)) * 3, k = (y >> 1) * 8 + (x >> 1), v = ycc(rgb[i], rgb[i + 1], rgb[i + 2]);
      Y[y * 16 + x] = v[0] - 128; C[0][k] += v[1] / 4; C[1][k] += v[2] / 4;
    }
    const at = (r * cols + c) * 384;
    for (let b = 0; b < 4; b++) { for (let i = 0; i < 64; i++) px[i] = Y[((b >> 1) * 8 + (i >> 3)) * 16 + (b & 1) * 8 + (i & 7)]; fdct(px, q[0], out, at + b * 64); }
    fdct(C[0], q[1], out, at + 256); fdct(C[1], q[1], out, at + 320);
  }
  return out;
}
const ycc = (r, g, b) => [0.299 * r + 0.587 * g + 0.114 * b, -0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b];   // Cb/Cr ลบ 128 แล้ว
module.exports = { quant, fdct, idct, encodeRow, header, assemble, analyse, ycc };
