'use strict';

/**
 * site-links.js — ลิงก์ภายในระหว่างหน้า (ให้คนและ Google เดินถึงทุกรายงานด้วย <a href> ธรรมดา ไม่ต้องรัน JS)
 *
 * ที่มา (29 ธ.ค. 2569): การ์ด 898 จาก 910 ใบบนหน้าแรกอยู่ใน <template> ⇒ HTML ดิบมีลิงก์หุ้นแค่ 12 ตัว
 * และหน้ารายงานไม่ลิงก์หากันเลย · ไฟล์นี้เลือก "หุ้นที่เกี่ยวข้อง" ให้แต่ละใบ — pure function ไม่แตะไฟล์
 */

const RELATED_BY_TAG = 6; // หุ้นธีมเดียวกันสูงสุดต่อใบ
const BIG_TAG = 40;       // ธีมกว้างกว่านี้ (ai-datacenter 78 ตัว) ไม่บอกว่าทำธุรกิจเดียวกัน ⇒ ใช้เติมที่ว่างได้เฉพาะเมื่อเป็นธีมแรกของหุ้นนั้น
const RELATED_RING = 2;   // หุ้นไม่มีธีมร่วมกับใคร: ตัวถัดไปตามตัวอักษรในตลาดเดียวกัน (วนรอบ)

// list: [{ symbol, market, tags:[slug], cap }] → Map(symbol → [symbol ที่เกี่ยวข้อง]) · cap = มูลค่าบริษัท (สกุลเดียวกันทั้งรายการ) ไม่รู้ = null
function relatedStocks(list) {
  const size = (r) => (r.cap > 0 ? Math.log(r.cap) : null), gap = (a, b) => { const x = size(a), y = size(b); return x == null || y == null ? Infinity : Math.abs(x - y); };
  const sorted = list.slice().sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  const byTag = new Map(), byMarket = new Map();
  for (const r of sorted) {
    for (const t of r.tags || []) byTag.set(t, [...(byTag.get(t) || []), r]);
    byMarket.set(r.market, [...(byMarket.get(r.market) || []), r.symbol]);
  }
  // ทุกตัวต้องมีรายงานอื่นลิงก์มาหา: ตัวก่อนหน้าในธีมที่เล็กที่สุดของมัน (ไม่มีธีม → ในตลาดเดียวกัน) รับหน้าที่ลิงก์ให้
  const must = new Map(sorted.map((r) => [r, new Set()]));
  const bySym = new Map(sorted.map((r) => [r.symbol, r]));
  for (const r of sorted) {
    const g = (r.tags || []).map((t) => byTag.get(t)).filter((m) => m.length > 1).sort((a, b) => a.length - b.length).map((m) => (m.length > BIG_TAG ? m.filter((o) => byTag.get(o.tags[0]) === m || o === r) : m)).find((m) => m.length > 1) || byMarket.get(r.market).map((x) => bySym.get(x));
    // ตัวที่มูลค่าบริษัทเล็กกว่าหนึ่งขั้นในกลุ่ม (ตัวเล็กสุดรับจากตัวถัดขึ้นไป)
    const line = g.slice().sort((a, b) => ((size(a) ?? -1) - (size(b) ?? -1)) || (a.symbol < b.symbol ? -1 : 1)), i = line.indexOf(r), prev = line[i ? i - 1 : 1];
    if (prev) must.get(prev).add(r);
  }
  const out = new Map();
  for (const r of sorted) {
    // แท็กที่สมาชิกน้อยบอกความเกี่ยวข้องได้มากกว่า (1/ขนาดกลุ่ม) · คะแนนเท่ากัน → ตลาดเดียวกันก่อน แล้วมูลค่าบริษัทใกล้กันที่สุด
    const score = new Map();
    for (const t of r.tags || []) {
      const mem = byTag.get(t);
      if (mem.length > BIG_TAG && t !== r.tags[0]) continue;
      for (const o of mem) if (o !== r) score.set(o, (score.get(o) || 0) + 1 / mem.length);
    }
    const rank = [...score.entries()]
      .sort((a, b) => (b[1] - a[1]) || ((b[0].market === r.market) - (a[0].market === r.market)) || (gap(a[0], r) === gap(b[0], r) ? 0 : gap(a[0], r) - gap(b[0], r)) || (a[0].symbol < b[0].symbol ? -1 : 1)).map(([o]) => o);
    const due = must.get(r), keep = new Set([...due, ...rank.filter((o) => !due.has(o)).slice(0, Math.max(0, RELATED_BY_TAG - due.size))]);
    const peers = [...rank.filter((o) => keep.has(o)), ...[...due].filter((o) => !score.has(o))].map((o) => o.symbol);
    const ring = byMarket.get(r.market), at = ring.indexOf(r.symbol);
    for (let i = 1; !rank.length && i <= RELATED_RING; i++) {
      const s = ring[(at + i) % ring.length];
      if (s !== r.symbol && !peers.includes(s)) peers.push(s);
    }
    out.set(r.symbol, peers);
  }
  return out;
}

/** มูลค่าบริษัทโดยประมาณเป็นดอลลาร์ ใช้เทียบขนาดเท่านั้น ไม่แสดงบนหน้า (val = MP.valuationOf) */
const capOf = (val) => (val && val.shares > 0 && val.px > 0 ? (val.shares * val.px) / (val.currency === 'THB' ? 33 : 1) : null);

module.exports = { capOf, BIG_TAG, relatedStocks, RELATED_BY_TAG, RELATED_RING };
