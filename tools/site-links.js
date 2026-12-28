'use strict';

/**
 * site-links.js — ลิงก์ภายในระหว่างหน้า (ให้คนและ Google เดินถึงทุกรายงานด้วย <a href> ธรรมดา ไม่ต้องรัน JS)
 *
 * ที่มา (29 ธ.ค. 2569): การ์ด 898 จาก 910 ใบบนหน้าแรกอยู่ใน <template> ⇒ HTML ดิบมีลิงก์หุ้นแค่ 12 ตัว
 * และหน้ารายงานไม่ลิงก์หากันเลย · ไฟล์นี้เลือก "หุ้นที่เกี่ยวข้อง" ให้แต่ละใบ — pure function ไม่แตะไฟล์
 */

const RELATED_BY_TAG = 6; // หุ้นธีมเดียวกันสูงสุดต่อใบ
const RELATED_RING = 2;   // ตัวถัดไปตามตัวอักษรในตลาดเดียวกัน (วนรอบ) ⇒ ทุกใบมีลิงก์เข้าอย่างน้อย 2 ลิงก์เสมอ

// list: [{ symbol, market, tags:[slug] }] → Map(symbol → [symbol ที่เกี่ยวข้อง])
function relatedStocks(list) {
  const sorted = list.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  const byTag = new Map(), byMarket = new Map();
  for (const r of sorted) {
    for (const t of r.tags || []) byTag.set(t, [...(byTag.get(t) || []), r]);
    byMarket.set(r.market, [...(byMarket.get(r.market) || []), r.symbol]);
  }
  const out = new Map();
  for (const r of sorted) {
    // แท็กที่สมาชิกน้อยบอกความเกี่ยวข้องได้มากกว่า (1/ขนาดกลุ่ม) · คะแนนเท่ากัน → ตลาดเดียวกันก่อน แล้วตามตัวอักษร
    const score = new Map();
    for (const t of r.tags || []) {
      const mem = byTag.get(t);
      for (const o of mem) if (o !== r) score.set(o, (score.get(o) || 0) + 1 / mem.length);
    }
    const peers = [...score.entries()]
      .sort((a, b) => (b[1] - a[1]) || ((b[0].market === r.market) - (a[0].market === r.market)) || (a[0].symbol < b[0].symbol ? -1 : 1))
      .slice(0, RELATED_BY_TAG).map(([o]) => o.symbol);
    const ring = byMarket.get(r.market), at = ring.indexOf(r.symbol);
    for (let i = 1; i <= RELATED_RING; i++) {
      const s = ring[(at + i) % ring.length];
      if (s !== r.symbol && !peers.includes(s)) peers.push(s);
    }
    out.set(r.symbol, peers);
  }
  return out;
}

module.exports = { relatedStocks, RELATED_BY_TAG, RELATED_RING };
