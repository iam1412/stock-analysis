// src/guard.js — กันปั่นยอดวิว ไลก์ โหวตราคา และคำขอหุ้น · อยู่ใน DO `Counters` (object เดียวทั้งเว็บ จึงนับได้เป๊ะ ไม่แยกตาม location)
// - โหวตหนึ่งใบ (ballots) ผูกกับเลขสุ่มของเบราว์เซอร์ (header x-vote-id) เซิร์ฟเวอร์จำเองว่าใบนั้นโหวตอะไร ไม่เชื่อค่าเดิมที่ client บอก
//   เก็บแค่ SHA-256 ของ ชนิด+หุ้น+เลขสุ่ม ⇒ ดูจากที่เก็บแล้วโยงโหวตข้ามหุ้นหรือโยงกับ IP ไม่ได้ · ยกเลิกโหวต = ลบใบทิ้ง
// - เลขสุ่มสร้างใหม่ได้ไม่จำกัด จึงจำกัดใบใหม่ต่อ IP ต่อวัน · IP เก็บเป็น hash + เกลือสุ่มประจำวัน ลบทั้งหมดเมื่อจบวัน (07:00 น. ไทย)
// - มือถือหลายเครื่องใช้ IP ร่วมกันได้ เพดานจึงต้องเกินหนึ่ง · เปลี่ยนเลขแล้วแก้ docs/counters.md และ tools/privacy-page.js ด้วย
import { ipKey } from './lists.js';

export const VIEW_SYM = 5;        // วิวต่อหุ้น ต่อ IP ต่อวัน
export const VIEW_IP = 300;       // วิวรวมทุกหุ้น ต่อ IP ต่อวัน
export const VIEW_DAY = 30000;    // วิวรวมทั้งเว็บต่อวัน: หนึ่งวิวเขียน 2 แถว เหลือโควตาเขียนไว้ให้รายการที่ซิงก์ (นับในหน่วยความจำ)
export const BALLOT_SYM = 3;      // โหวตใบใหม่ต่อเรื่อง ต่อ IP ต่อวัน
export const BALLOT_IP = 40;      // โหวตใหม่และเปลี่ยนใจรวมทุกเรื่อง ต่อ IP ต่อวัน (ยกเลิกไม่จำกัด)
const DAY = 86400000;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 32);
/** header x-vote-id → เลขสุ่ม | null */
export const voteId = (request) => { const v = request.headers.get('x-vote-id') || ''; return /^[0-9a-f]{32}$/.test(v) ? v : null; };

export class GuardStore {
  // wake(ms) = ตั้งเวลาปลุกให้ purge() เมื่อจบวัน
  constructor(sql, now = Date.now, wake = () => {}) {
    this.sql = sql; this.now = now; this.wake = wake; this.seen = { day: -1, n: 0 };
    sql.exec('CREATE TABLE IF NOT EXISTS guard_day (day INTEGER PRIMARY KEY, salt TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS guard_ip (k TEXT PRIMARY KEY, j TEXT NOT NULL) WITHOUT ROWID');
    sql.exec('CREATE TABLE IF NOT EXISTS ballots (k TEXT PRIMARY KEY, kind TEXT NOT NULL, s TEXT NOT NULL, v TEXT NOT NULL, m INTEGER NOT NULL) WITHOUT ROWID');
  }
  all(q, ...p) { return this.sql.exec(q, ...p).toArray(); }
  /** ลบร่องรอย IP ของวันที่จบแล้ว */
  purge() { if (this.all('SELECT day FROM guard_day WHERE day < ?', Math.floor(this.now() / DAY)).length) { this.all('DELETE FROM guard_ip'); this.all('DELETE FROM guard_day'); } }
  _salt() {
    const day = Math.floor(this.now() / DAY), r = this.all('SELECT day, salt FROM guard_day')[0];
    if (r && r.day === day) return r.salt;
    this.all('DELETE FROM guard_ip'); this.all('DELETE FROM guard_day');
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    this.all('INSERT INTO guard_day (day, salt) VALUES (?, ?)', day, salt); this.wake((day + 1) * DAY);
    return salt;
  }
  _get(k) { const r = this.all('SELECT j FROM guard_ip WHERE k = ?', k)[0]; return r ? JSON.parse(r.j) : { v: {}, n: 0, b: {}, c: 0 }; }
  _put(k, o) { const j = JSON.stringify(o); this.all('INSERT INTO guard_ip (k, j) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET j = ?', k, j, j); }
  // หลัง await เดียวนี้ทุกอย่างเป็น sync ⇒ คำขอที่ยิงพร้อมกันแทรกกลางไม่ได้
  async _ip(ip) { return sha(this._salt() + ipKey(ip)); }

  /** ควรนับวิวนี้ไหม (นับโควตาให้ด้วย) · เต็มแล้ว = ไม่เขียนอะไรเลย */
  async view(symbol, ip) {
    const k = await this._ip(ip), day = Math.floor(this.now() / DAY), o = this._get(k);
    if (this.seen.day !== day) this.seen = { day, n: 0 };
    if ((o.v[symbol] || 0) >= VIEW_SYM || o.n >= VIEW_IP || this.seen.n >= VIEW_DAY) return false;
    o.v[symbol] = (o.v[symbol] || 0) + 1; o.n++; this.seen.n++; this._put(k, o); return true;
  }

  /** ลงโหวต · kind = l ไลก์ | p ราคา | a ขอหุ้น · คืน { prev, m } = สิ่งที่ใบนี้เคยโหวต | { same } ไม่มีอะไรเปลี่ยน | { limit }
   *  since = ใบที่เก่ากว่าเดือนนี้ถือว่ายังไม่เคยโหวต (ยอดเดือนนั้นไม่แสดงแล้ว) */
  async cast(kind, s, id, ip, to, { m = 0, since = -Infinity } = {}) {
    const k = await sha(`${kind}:${s}:${id}`), i = await this._ip(ip), r = this.all('SELECT v, m FROM ballots WHERE k = ?', k)[0];
    const live = r && r.m >= since ? r : null, prev = live ? live.v : 'none';
    if (prev === to) return { same: 1 };
    if (to === 'none') { this.all('DELETE FROM ballots WHERE k = ?', k); return { prev, m: live.m }; }
    const o = this._get(i), key = kind + s;
    if (o.c >= BALLOT_IP || (!live && (o.b[key] || 0) >= BALLOT_SYM)) return { limit: 1 };
    o.c++; if (!live) o.b[key] = (o.b[key] || 0) + 1; this._put(i, o);
    this.all('INSERT INTO ballots (k, kind, s, v, m) VALUES (?, ?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = ?, m = ?', k, kind, s, to, m, to, m);
    return { prev, m: live ? live.m : 0 };
  }
  /** เรื่องนี้ถูกลบแล้ว → ลบใบโหวตตาม */
  forget(kind, s) { this.all('DELETE FROM ballots WHERE kind = ? AND s = ?', kind, s); }
  /** ลบใบโหวตราคาที่หมดช่วงแสดงแล้ว */
  expire(kind, since) { this.all('DELETE FROM ballots WHERE kind = ? AND m < ?', kind, since); }
}
