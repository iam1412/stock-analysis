// src/voice.js — เสียงผู้อ่าน: โหวตราคา (ถูก/พอดี/แพง) และขอหุ้นที่อยากให้วิเคราะห์
// เก็บเป็นยอดรวมในตารางของ DO `Counters` (object เดียวกับยอดวิว) ใบโหวตของแต่ละเบราว์เซอร์อยู่ใน src/guard.js · รายละเอียด: docs/counters.md
//   GET  /api/price-vote/<SYM>                     → { c, f, e } รวม WINDOW เดือนล่าสุด
//   POST /api/price-vote/<SYM>?to=                 → to ∈ none|c|f|e · โหวตเดิมเซิร์ฟเวอร์จำเองจาก header x-vote-id (src/guard.js)
//   GET  /api/ask                                  → { top: [[ชื่อย่อ, ตลาด, ชื่อ, จำนวน], ...] } แคช edge 60 วิ
//   POST /api/ask  { s, mk: TH|US, on: 1|0 }       → { ok, s, mk, name, n } | { have } | { no: เหตุผล }
import { toYahoo } from './ohlc.js';
import { voteId } from './guard.js';
import { bodyText } from './lists.js';

export const WINDOW = 3, MAX_ASK = 300, KEEP_ASK = 180 * 864e5, TOP = 50;
const PICK = new Set(['none', 'c', 'f', 'e']);
/** เดือนตามเวลาไทย เป็นเลขเดียวที่ลบกันได้ */
export const monthOf = (ms) => { const d = new Date(ms + 7 * 36e5); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

/** ตัวนับต่อวันต่อคีย์ในหน่วยความจำ (ต่อ isolate ไม่ใช่เพดานเป๊ะ) — ไม่เขียน IP ลงที่เก็บ */
export function dayCap(max, keys = 5000) {
  const hits = new Map(); let day = -1;
  return (key, now = Date.now()) => {
    const d = Math.floor((now + 7 * 36e5) / 864e5); if (d !== day) { hits.clear(); day = d; }
    const n = (hits.get(key) || 0) + 1; if (n > max) return false;
    if (!hits.has(key) && hits.size >= keys) hits.delete(hits.keys().next().value);
    hits.set(key, n); return true;
  };
}

export class VoiceStore {
  constructor(sql, guard) {
    this.sql = sql; this.guard = guard;
    sql.exec('CREATE TABLE IF NOT EXISTS price_votes (symbol TEXT NOT NULL, m INTEGER NOT NULL, c INTEGER NOT NULL DEFAULT 0, f INTEGER NOT NULL DEFAULT 0, e INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (symbol, m)) WITHOUT ROWID');
    sql.exec('CREATE TABLE IF NOT EXISTS asks (symbol TEXT NOT NULL, mk TEXT NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (symbol, mk)) WITHOUT ROWID');
  }
  all(q, ...p) { return this.sql.exec(q, ...p).toArray(); }

  price(symbol, now = Date.now()) {
    const m = monthOf(now), r = this.all('SELECT SUM(c) AS c, SUM(f) AS f, SUM(e) AS e FROM price_votes WHERE symbol = ? AND m > ? AND m <= ?', symbol, m - WINDOW, m)[0] || {};
    return { c: r.c || 0, f: r.f || 0, e: r.e || 0, m };
  }
  // from/to ผ่านการตรวจชื่อคอลัมน์แล้ว (PICK) จึงต่อในคำสั่งได้
  votePrice(symbol, from, fm, to, now = Date.now()) {
    if (!PICK.has(from) || !PICK.has(to)) throw new Error('bad vote');
    const m = monthOf(now);
    if (from === to && fm > m - WINDOW && fm <= m) return this.price(symbol, now); // กดซ้ำ = ไม่ต้องเขียน
    if (from !== 'none' && fm > m - WINDOW && fm <= m) this.all(`UPDATE price_votes SET ${from} = MAX(0, ${from} - 1) WHERE symbol = ? AND m = ?`, symbol, fm);
    if (to !== 'none') this.all(`INSERT INTO price_votes (symbol, m, ${to}) VALUES (?, ?, 1) ON CONFLICT(symbol, m) DO UPDATE SET ${to} = ${to} + 1`, symbol, m);
    return this.price(symbol, now);
  }
  /** โหวตราคาด้วยใบของเบราว์เซอร์นั้น → ยอดล่าสุด | { limit } */
  async castPrice(symbol, to, id, ip, now = Date.now()) {
    if (!PICK.has(to)) throw new Error('bad vote');
    const m = monthOf(now), r = await this.guard.cast('p', symbol, id, ip, to, { m, since: m - WINDOW + 1 });
    return r.limit ? r : r.same ? this.price(symbol, now) : this.votePrice(symbol, r.prev, r.m, to, now);
  }
  /** งานประจำวัน: โหวตราคาที่หมดช่วงแสดงแล้วไม่ต้องจำว่าใบไหนโหวต */
  tidy(now = Date.now()) { this.guard.expire('p', monthOf(now) - WINDOW + 1); }

  _drop(o) { this.all('DELETE FROM asks WHERE symbol = ? AND mk = ?', o.symbol, o.mk); if (this.guard) this.guard.forget('a', o.mk + ':' + o.symbol); }
  top() { return this.all('SELECT symbol, mk, name, n FROM asks ORDER BY n DESC, last DESC, symbol LIMIT ?', MAX_ASK).map((r) => [r.symbol, r.mk, r.name, r.n]); }
  /** ขอหรือยกเลิกด้วยใบของเบราว์เซอร์นั้น: ขอซ้ำไม่เพิ่ม ยกเลิกได้เฉพาะคำขอของตัวเอง → { n, name } | null (ต้องตรวจชื่อก่อน) | { limit } | { full } */
  async castAsk(symbol, mk, name, on, id, ip, now = Date.now()) {
    const row = () => this.all('SELECT name, n FROM asks WHERE symbol = ? AND mk = ?', symbol, mk)[0], had = row();
    if (on && !had && !name) return null;
    const key = mk + ':' + symbol, r = await this.guard.cast('a', key, id, ip, on ? 'on' : 'none');
    if (r.limit) return r;
    if (r.same) { const x = row(); if (x || !on) return x ? { n: x.n, name: x.name } : { n: 0, name: '' }; }
    const out = this.ask(symbol, mk, name, on, now);
    if (!out || out.full || !out.n) this.guard.forget('a', key);
    return out;
  }
  /** name = null และยังไม่มีใครขอ → คืน null ให้ผู้เรียกไปตรวจชื่อหุ้นก่อน */
  ask(symbol, mk, name, on, now = Date.now()) {
    const r = this.all('SELECT name, n FROM asks WHERE symbol = ? AND mk = ?', symbol, mk)[0];
    if (!on) {
      if (!r) return { n: 0, name: '' };
      if (r.n <= 1) this.all('DELETE FROM asks WHERE symbol = ? AND mk = ?', symbol, mk); else this.all('UPDATE asks SET n = n - 1 WHERE symbol = ? AND mk = ?', symbol, mk);
      return { n: Math.max(0, r.n - 1), name: r.name };
    }
    if (r) { this.all('UPDATE asks SET n = n + 1, last = ? WHERE symbol = ? AND mk = ?', now, symbol, mk); return { n: r.n + 1, name: r.name }; }
    if (!name) return null;
    for (const o of this.all('SELECT symbol, mk FROM asks WHERE last < ?', now - KEEP_ASK)) this._drop(o);
    if (this.all('SELECT COUNT(*) AS k FROM asks')[0].k >= MAX_ASK) {
      const old = this.all('SELECT symbol, mk FROM asks WHERE n = 1 ORDER BY last LIMIT 1')[0]; // เต็ม = ทิ้งตัวที่ขอคนเดียวและเก่าสุด
      if (!old) return { full: 1 };
      this._drop(old);
    }
    this.all('INSERT INTO asks (symbol, mk, name, n, last) VALUES (?, ?, ?, 1, ?)', symbol, mk, name, now);
    return { n: 1, name };
  }
}

/** ชื่อย่อที่พิมพ์ → รูปแบบเดียวกับในเว็บ หรือ null · หุ้นต่างประเทศ/ใบสำคัญแสดงสิทธิ/DR ของไทยไม่รับ */
export function askSym(raw, mk) {
  const s = String(raw || '').trim().toUpperCase().replace(/\.BK$/, '');
  if (mk === 'US') return /^[A-Z]{1,5}([.-][A-Z])?$/.test(s) ? s.replace('.', '-') : null;
  return mk === 'TH' && /^[A-Z0-9&]{1,8}(-[A-Z]{2,5})?$/.test(s) && !/^\d+$/.test(s) ? s : null;
}
/** คำตอบกราฟของ Yahoo → { name } หรือ { no: none|etf|otc|dr|old } */
export function quoteOf(j, sym, mk, now = Date.now()) {
  const m = j && j.chart && Array.isArray(j.chart.result) && j.chart.result[0] && j.chart.result[0].meta;
  if (!m) return { no: 'none' };
  if (m.instrumentType === 'ETF' || m.instrumentType === 'MUTUALFUND') return { no: 'etf' };
  if (m.instrumentType !== 'EQUITY' || m.currency !== (mk === 'TH' ? 'THB' : 'USD') || (mk === 'TH' && m.exchangeName !== 'SET')) return { no: 'none' };
  if (mk === 'TH' && /^[A-Z]{2,}\d\d$/.test(sym)) return { no: 'dr' };
  if (mk === 'US' && !['NMS', 'NGM', 'NCM', 'NYQ', 'ASE'].includes(m.exchangeName)) return { no: 'otc' };
  if (!(m.regularMarketTime * 1000 > now - 30 * 864e5)) return { no: 'old' };
  const name = String(m.longName || m.shortName || sym).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return { name: name || sym };
}

const newCap = dayCap(10); // ตรวจชื่อกับ Yahoo ต่อ IP ต่อวัน · เพดานโหวตและคำขออยู่ใน src/guard.js
const same = (a, b) => a.replace(/[.-]/g, '-') === b;

/** d = { json, store, known: Map ชื่อย่อ→ตลาด, sym(raw) → { sym, err }, trusted, ip, budget(), cache, later(p), lookup(ticker) → json } */
export async function handleVoice(request, url, d) {
  const { json } = d, busy = () => json({ error: 'rate_limited' }, { status: 429 }), p = url.pathname;
  const pv = p.match(/^\/api\/price-vote\/([^/]+)$/);
  if (pv) {
    const { sym, err } = await d.sym(pv[1]); if (err) return err;
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method not allowed' }, { status: 405 });
    if (!d.budget()) return busy();
    if (request.method === 'GET') return json(await d.store.price(sym));
    const q = url.searchParams, to = q.get('to') || 'none', id = voteId(request);
    if (!PICK.has(to) || !id) return json({ error: 'bad vote' }, { status: 400 });
    if (!d.trusted) return json({ error: 'forbidden' }, { status: 403 });
    const r = await d.store.castPrice(sym, to, id, d.ip); return r.limit ? busy() : json(r);
  }

  if (request.method === 'GET') {
    const hit = await d.cache.match(); if (hit) return hit;
    if (!d.budget()) return busy();
    const top = (await d.store.top()).filter(([s, mk]) => d.known.get(s) !== mk).slice(0, TOP);
    const res = json({ top }, { cache: 'public, max-age=60' }); d.later(d.cache.put(res.clone())); return res;
  }
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, { status: 405 });
  if (!d.trusted) return json({ error: 'forbidden' }, { status: 403 });
  const text = await bodyText(request, 200); if (text === null) return json({ error: 'too big' }, { status: 413 });
  let b; try { b = JSON.parse(text); } catch { /* ตรวจข้างล่าง */ }
  const id = voteId(request);
  if (!id || !b || typeof b !== 'object' || (b.mk !== 'TH' && b.mk !== 'US')) return json({ error: 'bad request' }, { status: 400 });
  const s = askSym(b.s, b.mk), on = b.on !== 0; if (!s) return json({ no: 'shape' });
  const have = [...d.known].find(([k, mk]) => mk === b.mk && same(k, s)); if (have && on) return json({ have: have[0] });
  if (!d.budget()) return busy();
  let r = await d.store.castAsk(s, b.mk, null, on, id, d.ip);
  if (!r) {
    if (!newCap(d.ip)) return busy();
    const q = quoteOf(await d.lookup(b.mk === 'TH' ? toYahoo(s, 'THB') : toYahoo(s, 'USD')), s, b.mk); if (q.no) return json({ no: q.no });
    r = await d.store.castAsk(s, b.mk, q.name, on, id, d.ip);
  }
  if (r.limit) return busy();
  return r.full ? json({ no: 'full' }) : json({ ok: 1, s, mk: b.mk, name: r.name, n: r.n });
}
