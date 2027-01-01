// src/push.js — แจ้งเตือนเมื่อราคาปิดถึงที่ผู้ใช้ตั้งไว้ มีบทวิเคราะห์ใหม่ หรือถึงวันประกาศงบ (Web Push) · docs/my-list.md หัวข้อ "แจ้งเตือน"
// ส่วนบริสุทธิ์ ไม่ import อะไรของ Cloudflare → เทสด้วย Node ได้ (test/push-test.js เรียกจาก daily-test.js) · DO อยู่ใน worker.js (class Lists ชื่อ object 'push')
//
// ที่เก็บมีหนึ่งแถวต่อหนึ่งเครื่องที่กดเปิดเอง: { e, p, a: ที่อยู่และกุญแจสาธารณะที่เบราว์เซอร์ให้มา, w: { ชื่อย่อ: [ลงถึง, ขึ้นถึง, บิตที่เตือนแล้ว, ราคาครั้งก่อน] }, at }
//   เปิดข่าวของหุ้นในรายการไว้ = เพิ่ม { f: บิตของ NEWS, l: { ชื่อย่อ: [วันวิเคราะห์ล่าสุดที่รู้แล้ว, วันแรกที่เตือนงบได้] }, z: วันที่ส่งข้อความล่าสุด } (เลขวันนับจาก 1970 · ดู news)
//   ไม่มีรหัส sync ไม่มีพอร์ตหรือโน้ต ไม่มี IP และไม่เชื่อมกับรายการของรหัส sync
// ผู้ถือที่อยู่ (endpoint) = เจ้าของแถว · ที่อยู่นี้เดาไม่ได้และรู้เฉพาะเบราว์เซอร์นั้น
import { bodyText, MAX_SYMS } from './lists.js';
import { fresh } from './health.js';
export const MAX_DEV = 3000;                  // เครื่องทั้งเว็บ
export const MAX_DEV_DAY = 300;               // เครื่องใหม่ต่อวัน
export const MAX_WATCH = 50;                  // หุ้นต่อเครื่อง
export const MAX_TEST = 5;                    // ข้อความทดสอบต่อเครื่องต่อวัน
export const BATCH = 20;                      // เครื่องต่อหนึ่งรอบ alarm · แผน Free ยิงออกได้ 50 ครั้งต่อรอบ
export const KEEP_MS = 365 * 86400000;        // เครื่องที่ไม่ได้เปิดหน้าหุ้นของฉันเกินนี้ → ลบเอง
export const NEWS = { an: 1, res: 2 };        // บทวิเคราะห์ใหม่ | ถึงวันประกาศงบ · คู่กับสวิตช์ใน tools/daily-pages.js
const SAME_AN = 7;                            // วันวิเคราะห์ห่างจากเดิมไม่เกินนี้ = แก้ของรอบเดิม ไม่ใช่บทใหม่
const SAME_RES = 45;                          // เตือนวันงบแล้ว วันถูกเลื่อนภายในเท่านี้ = งบเดิม ไม่เตือนซ้ำ
const DAY = 86400000, HOUR = 3600000;
const FIRST = 1, LAST = 6;                    // ตรวจทุกชั่วโมง 01:00-06:00 UTC = 08:00-13:00 น. ไทย เพราะงานราคาขึ้นเว็บไม่ตรงเวลาทุกวัน (ส่วนใหญ่ 08:00-11:00 น.)
const ORIGIN = 'https://gaohoon.com';
const SYM = /^[A-Z0-9.\-]{1,10}$/;
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// ยิงออกเฉพาะผู้ส่งของเบราว์เซอร์ที่รู้จัก (กันใช้ Worker ยิงที่อยู่อื่น)
const HOSTS = /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

const enc = (s) => new TextEncoder().encode(s);
export const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...xs) => { const r = new Uint8Array(xs.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of xs) { r.set(x, i); i += x.length; } return r; };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const devId = async (e) => hex(await crypto.subtle.digest('SHA-256', enc('push:' + e)));
export const nextRun = (now) => { const d = now - (now % DAY), h = Math.max(FIRST, Math.floor((now - d) / HOUR) + 1); return h <= LAST ? d + h * HOUR : d + DAY + FIRST * HOUR; };
// ลายนิ้วมือของข้อมูลที่ใช้เทียบ: เหมือนรอบก่อน = ไม่ต้องอ่านทุกเครื่องซ้ำ
export const sign = (data) => fnv(JSON.stringify([data.d, data.q, data.n, data.s.map((r) => [r[0], r[3], r[9]])]));
function fnv(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + t.length.toString(36); }
// กุญแจสาธารณะแบบที่ pushManager.subscribe ใช้ (จุดบนเส้นโค้งแบบไม่ย่อ 65 ไบต์)
export const publicKey = (jwk) => b64u(cat(new Uint8Array([4]), unb(jwk.x), unb(jwk.y)));

// ── ข้อความ ──
const money = (v, m) => (m === 'TH' ? '฿' : '$') + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (iso) => { const p = String(iso || '').split('-'); return p.length === 3 ? `${+p[2]} ${MON[p[1] - 1]}` : ''; };
const wrap = (title, body, path, tag) => ({ web_push: 8030, notification: { title, body, lang: 'th', navigate: ORIGIN + path, tag } });   // รูปแบบ declarative ของ Safari ใช้ร่วมกับ sw.js
// x = { an: [ชื่อย่อ], res: [[ชื่อย่อ, 1 = วันคาดการณ์]], d: วันที่ถึงกำหนดงบ } จาก news() · ทุกเรื่องของเช้านั้นเป็นข้อความเดียว
const names = (a) => a.slice(0, 8).join(', ') + (a.length > 8 ? ` และอีก ${a.length - 8} ตัว` : '');
export function message(hits, dates, x = { an: [], res: [] }) {
  const n = x.an.length + x.res.length; if (n) return digest(hits, dates, x, n);
  // tag เดียวกัน = เครื่องแสดงแทนของเดิม → ต่างวันหรือต่างหุ้นต้องต่างกัน จะได้ไม่ทับข้อความที่ยังไม่อ่าน · ส่งซ้ำเรื่องเดิม = tag เดิม
  const tag = 'price-' + hits.map((h) => h.d || dates[h.m] || '').sort().pop() + '-' + fnv(hits.map((h) => h.s + h.k).join());
  const say = (h) => `${h.s} ${h.odd ? 'ราคาเปลี่ยนผิดปกติ' : `${h.k === 'lo' ? 'ลงถึง' : 'ขึ้นถึง'} ${money(h.t, h.m)} แล้ว`}`;
  if (hits.length === 1) {
    const h = hits[0];
    return wrap(say(h), `ราคาปิด ${money(h.px, h.m)}${day(h.d || dates[h.m]) ? ' วันที่ ' + day(h.d || dates[h.m]) : ''}${h.odd ? ' อาจมีการแตกหรือรวมหุ้น ตรวจราคาที่ตั้งไว้อีกครั้ง' : ''}`, '/' + encodeURIComponent(h.s), tag);
  }
  return wrap(`หุ้นถึงราคาที่คุณรอ ${hits.length} ตัว`, hits.slice(0, 5).map((h) => `${say(h)} ปิด ${money(h.px, h.m)}`).join('\n') + (hits.length > 5 ? `\nและอีก ${hits.length - 5} ตัว` : ''), '/all/my', tag);
}
// วันประกาศงบเป็นวันจากปฏิทินซึ่งบางส่วนเป็นวันประมาณ ⇒ ห้ามเขียนว่างบออกแล้ว
function digest(hits, dates, x, n) {
  const res = x.res.map((r) => r[0]), due = `ถึงกำหนดประกาศงบ${day(x.d) ? ' ' + day(x.d) : ''}`, tag = `news-${x.d}-` + fnv([...hits.map((h) => h.s + h.k), '', ...x.an, '', ...res].join());
  if (n === 1 && !hits.length) {
    const s = x.an[0] || res[0];
    return x.an.length ? wrap(`${s} มีบทวิเคราะห์ใหม่`, 'เปิดดูมูลค่าเหมาะสมและเหตุผลล่าสุดในรายงาน', '/' + encodeURIComponent(s), tag)
      : wrap(`${s} ${due}`, `${x.res[0][1] ? 'เป็นวันคาดการณ์' : 'เป็นวันตามปฏิทิน'} อาจเลื่อน และงบอาจยังไม่ออก`, '/' + encodeURIComponent(s), tag);
  }
  const all = new Set([...hits.map((h) => h.s), ...x.an, ...res]).size;
  const body = [hits.length ? message(hits, dates).notification : null].filter(Boolean).map((m) => (hits.length === 1 ? m.title : m.body));
  if (x.an.length) body.push('บทวิเคราะห์ใหม่: ' + names(x.an));
  if (res.length) body.push(`${due}: ${names(res)} (วันที่อาจเลื่อน งบอาจยังไม่ออก)`);
  return wrap(hits.length || (x.an.length && res.length) ? `หุ้นของคุณมีเรื่องใหม่ ${all} ตัว` : x.an.length ? `มีบทวิเคราะห์ใหม่ ${all} ตัว` : `${due} ${all} ตัว`, body.join('\n'), '/all/my', tag);
}
export const testMessage = () => wrap('แจ้งเตือนใช้ได้แล้ว', 'ข้อความจริงจะมาแบบนี้ในช่วงเช้าเมื่อมีเรื่องที่คุณเปิดไว้', '/all/my', 'test');

// ── เทียบราคา: คืน { hits, w ใหม่ } · เตือนตอนเพิ่งถึง ไม่เตือนซ้ำจนกว่าราคาจะออกไปแล้วกลับมาใหม่ ──
// px: Map ชื่อย่อ → [ตลาด, ราคา, วันที่ของราคา (ไม่มี = วันล่าสุดของตลาด)] · ไม่มีราคาหรือราคายังไม่ยืนยัน = ไม่เตือนและคงสถานะเดิม
// data = /data/my.json · q = ราคาที่เห็นจริงของหุ้นที่ราคาในรายงานถูกค้างไว้ หรือ 0 = ยังไม่ยืนยัน (tools/daily-pages.js observed)
export const prices = (data) => new Map(data.s.map((r) => { const q = (data.q || {})[r[0]]; return [r[0], q === 0 ? null : q ? [r[2], q[0], q[1]] : [r[2], r[3]]]; }));
export function judge(w, px) {
  const hits = [], out = {};
  for (const [s, [lo, hi, was, last]] of Object.entries(w)) {
    const r = px.get(s); if (!r || !(r[1] > 0)) { out[s] = [lo, hi, was, last]; continue; }
    const [m, v, d] = r, k = lo && v <= lo ? 1 : hi && v >= hi ? 2 : 0, odd = last > 0 && (v / last > 2 || v / last < 0.5);
    if (k && k !== was) hits.push({ s, m, px: v, k: k === 1 ? 'lo' : 'hi', t: k === 1 ? lo : hi, ...(d ? { d } : {}), ...(odd ? { odd: 1 } : {}) });
    out[s] = [lo, hi, k, v];
  }
  return { hits, w: out };
}

// ── ข่าวของหุ้นในรายการ ──
const dayNo = (iso) => Math.floor(Date.parse(iso) / DAY) || 0;
const thDay = (now) => Math.floor((now + 7 * HOUR) / DAY);
// data.n = { วันวิเคราะห์: 'ชื่อย่อ,ชื่อย่อ' } เฉพาะช่วงหลัง (tools/daily-pages.js) → Map ชื่อย่อ → เลขวัน · ไม่มีในนี้ = เก่ากว่านั้น
export const events = (data) => ({ an: new Map(Object.entries(data.n || {}).flatMap(([d, s]) => s.split(',').map((x) => [x, dayNo(d)]))), res: new Map(data.s.filter((r) => r[9]).map((r) => [r[0], [dayNo(r[9]), r[10] ? 1 : 0]])) });
// เริ่มติดตามหุ้นตัวหนึ่ง: สิ่งที่มีอยู่แล้วตอนเปิดถือว่ารู้แล้ว · -1 = ยังไม่รู้ว่าตอนเปิดมีอะไร (อ่านข้อมูลไม่ได้) รอบแรกจดอย่างเดียว
const begin = (s, ev, today) => [ev ? ev.an.get(s) || 0 : -1, today + 1];
// → { an, res, d, l: สถานะใหม่ } · งบเตือนเฉพาะเช้าของวันนั้น
export function news(f, l, ev, today) {
  const x = { an: [], res: [], d: new Date(today * DAY).toISOString().slice(0, 10), l: {} };
  for (const [s, [a, e]] of Object.entries(l)) {
    const c = ev.an.get(s) || 0, r = ev.res.get(s); let na = a, ne = e;
    if (f & NEWS.an) { if (a < 0) na = c; else if (c > a) { na = c; if (c - a > SAME_AN) x.an.push(s); } }
    if (f & NEWS.res && r && r[0] === today && today >= e) { ne = today + SAME_RES; x.res.push([s, r[1]]); }
    x.l[s] = [na, ne];
  }
  return x;
}

// ── เข้ารหัสและเซ็น (RFC 8291, 8188, 8292) ──
const hmac = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
// fix = { pair, salt } ใช้ในเทสเท่านั้น
export async function seal(text, p, a, fix) {
  const curve = { name: 'ECDH', namedCurve: 'P-256' }, ua = unb(p), pair = fix ? fix.pair : await crypto.subtle.generateKey(curve, true, ['deriveBits']), salt = fix ? fix.salt : crypto.getRandomValues(new Uint8Array(16));
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, curve, false, []) }, pair.privateKey, 256));
  const ikm = await hmac(unb(a), shared, cat(enc('WebPush: info\0'), ua, as), 32);
  const [cek, iv] = await Promise.all([hmac(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), hmac(salt, ikm, enc('Content-Encoding: nonce\0'), 12)]);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(enc(text), new Uint8Array([2])));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, new Uint8Array(body));
}
export async function token(jwk, aud, now) {
  const part = (o) => b64u(enc(JSON.stringify(o))), t = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: ORIGIN });
  const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return t + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc(t)));
}
// คืน 'ok' | 'gone' (เครื่องนั้นเลิกรับแล้ว) | 'fail'
export async function send(d, msg, jwk, { now = Date.now(), fetch: f = fetch, auth = new Map() } = {}) {
  try {
    const aud = new URL(d.e).origin; if (!auth.has(aud)) auth.set(aud, token(jwk, aud, now));
    const r = await f(d.e, { method: 'POST', headers: { authorization: `vapid t=${await auth.get(aud)}, k=${publicKey(jwk)}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(3 * 86400), urgency: 'normal' }, body: await seal(JSON.stringify(msg), d.p, d.a), redirect: 'manual', signal: AbortSignal.timeout(10000) });
    return r.status >= 200 && r.status < 300 ? 'ok' : r.status === 404 || r.status === 410 ? 'gone' : 'fail';
  } catch { return 'fail'; }
}

// ── ที่เก็บ: object เดียวชื่อ 'push' · แถว 'push' = { n: จำนวนเครื่อง, day, add: เครื่องใหม่วันนี้, cur: ส่งถึงแถวไหน, run/v: ลายนิ้วมือราคาของรอบที่กำลังทำ/ทำจบแล้ว, on: วันที่ตรวจครบล่าสุด, redo: มีราคาที่รอใหม่หรือส่งไม่ผ่าน } และ 'd:<id>' ต่อเครื่อง ──
// เข้าคิวทีละงาน เพราะช่วงรอส่งข้อความ คำขออื่นแทรกได้
export class PushStore {
  constructor(storage, now = Date.now) { this.st = storage; this.now = now; this.line = Promise.resolve(); }
  _q(f) { const r = this.line.then(f); this.line = r.catch(() => {}); return r; }
  async _meta() { return (await this.st.get('push')) || { n: 0, day: 0, add: 0, cur: '' }; }
  async _drop(m, id) { if (await this.st.get('d:' + id)) { await this.st.delete('d:' + id); m.n = Math.max(0, m.n - 1); } }
  // เครื่องที่ยังไม่รู้จัก = คืน 'new' ก่อนโดยไม่เขียนอะไร ให้ผู้เรียกผ่านโควตาต่อเครือข่ายแล้วส่งใหม่พร้อม d.pass
  // n = { f, s: [ชื่อย่อ] } ข่าวของหุ้นในรายการ · ไม่ส่งมา = หน้ารุ่นเก่า เก็บของเดิมไว้ · rows() → ข้อมูลของ /data/my.json ใช้จดสิ่งที่มีอยู่แล้วตอนเปิด · ไม่เหลืออะไรให้เตือน = ลบเครื่องนี้
  // ตั้งรายการของเครื่องนี้ทั้งชุด · ฝั่งที่เตือนไปแล้วและราคาไม่ได้แก้ = จำไว้ ไม่เตือนซ้ำ · คืน 'ok' | 'full' | 'new'
  put(d, w, n, rows) { return this._q(async () => {
    const id = await devId(d.e), old = await this.st.get('d:' + id), m = await this._meta(), today = Math.floor(this.now() / DAY);
    const f = n ? n.f : (old && old.f) || 0; if (!w.length && !f) { if (old) { await this._drop(m, id); await this._end(m); } return 'ok'; }
    if (!old && !d.pass) return m.n >= MAX_DEV || (m.day === today && m.add >= MAX_DEV_DAY) ? 'full' : 'new';
    if (!old) { if (m.day !== today) { m.day = today; m.add = 0; } if (m.n >= MAX_DEV || m.add >= MAX_DEV_DAY) return 'full'; m.n++; m.add++; }
    const keep = old ? old.w : {}, nw = {};
    for (const [s, lo, hi] of w) { const o = keep[s]; nw[s] = [lo, hi, o && (o[2] === 1 ? o[0] === lo : o[2] === 2 && o[1] === hi) ? o[2] : 0, o ? o[3] : 0]; }
    const nx = f ? { f, l: n ? await this._follow(old, n, rows) : old.l, ...(old && old.z ? { z: old.z } : {}) } : {};
    await this.st.put('d:' + id, { e: d.e, p: d.p, a: d.a, w: nw, at: this.now(), ...(old && old.t ? { t: old.t } : {}), ...nx });
    const redo = !m.redo && (!old || JSON.stringify(nw) !== JSON.stringify(keep)); if (redo) m.redo = 1;   // ราคาที่รอเปลี่ยน = ชั่วโมงหน้าตรวจ แม้ราคาหุ้นเท่าเดิม
    if (!old || redo) await this.st.put('push', m);
    if (!old) { if (m.n === 1) await this.st.setAlarm(nextRun(this.now())); }
    return 'ok';
  }); }
  // หุ้นที่ติดตามอยู่แล้วคงสถานะ · หุ้นใหม่หรือชนิดที่เพิ่งเปิด = เริ่มนับจากตอนนี้
  async _follow(old, n, rows) {
    const on = (old && old.f) || 0, l = (old && old.l) || {}, add = n.f & ~on, today = thDay(this.now()); let ev = null;
    if (add || n.s.some((s) => !l[s])) try { ev = events(await rows()); } catch { /* จดรอบหน้า */ }
    return Object.fromEntries(n.s.map((s) => { const b = begin(s, ev, today), o = l[s] || b; return [s, [add & NEWS.an ? b[0] : o[0], add & NEWS.res ? b[1] : o[1]]]; }));
  }
  drop(e) { return this._q(async () => { const m = await this._meta(), n = m.n; await this._drop(m, await devId(e)); if (m.n !== n) await this._end(m); }); }
  async _end(m) { if (m.n) await this.st.put('push', m); else { await this.st.deleteAlarm(); await this.st.deleteAll(); } }
  // ข้อความทดสอบ: คืน 'ok' | 'gone' | 'fail' | 'none' | 'busy'
  test(e, jwk, opt) { return this._q(async () => {
    const id = await devId(e), d = await this.st.get('d:' + id); if (!d) return 'none';
    const today = Math.floor(this.now() / DAY), t = d.t && d.t[0] === today ? d.t[1] : 0; if (t >= MAX_TEST) return 'busy';
    d.t = [today, t + 1]; await this.st.put('d:' + id, d); return send(d, testMessage(), jwk, { now: this.now(), ...opt });
  }); }
  // ทุกชั่วโมงช่วงเช้า: ราคาเหมือนรอบก่อน = จบทันที (แต่ละวันอ่านครบอย่างน้อยหนึ่งรอบ เพื่อลบเครื่องที่หมดอายุ) · ทีละ BATCH เครื่อง ไม่หมดก็ตั้งรอบถัดไปทันที · rows() → ข้อมูลของ /data/my.json · คืน false = object นี้ไม่ใช่ที่เก็บแจ้งเตือน
  async alarm(rows, jwk, opt) {
    if (!(await this.st.get('push'))) return false;
    return this._q(async () => {
      const m = await this._meta(), now = this.now();
      await this.st.setAlarm(now + HOUR);     // ล้มกลางทาง = ลองใหม่ในหนึ่งชั่วโมง
      const data = await rows(), today = Math.floor(now / DAY), v = sign(data), last = Math.floor((now % DAY) / HOUR) >= LAST, ready = last || fresh(data.d, now), td = thDay(now);
      if (!m.cur) {
        // ข่าวรอไปพร้อมราคาของเช้านี้ ให้เป็นข้อความเดียว · ราคาไม่มาจนรอบสุดท้าย = ส่งข่าวอย่างเดียว
        if (m.v === v && m.on === today && !m.redo && !(m.hold && last)) { await this.st.setAlarm(nextRun(now)); return true; }
        m.run = v; m.redo = 0; delete m.hold;
      }
      const px = prices(data), ev = events(data), auth = new Map();
      const part = [...(await this.st.list({ prefix: 'd:', limit: BATCH, ...(m.cur ? { startAfter: m.cur } : {}) })).entries()];
      await Promise.all(part.map(async ([k, d]) => {
        if (now - d.at > KEEP_MS) return this._drop(m, k.slice(2));
        const r = judge(d.w, px); let x = d.f ? news(d.f, d.l, ev, td) : null, nx = {};
        if (x && (x.an.length || x.res.length) && !(d.z !== td && (ready || r.hits.length))) { if (d.z !== td) m.hold = 1; x = null; }   // ยังไม่ถึงรอบ หรือเช้านี้ส่งไปแล้ว = ไม่จด รอบหน้าเห็นอีก
        if (x) nx = { l: x.l };
        const go = r.hits.length || (x && (x.an.length || x.res.length)), save = () => this.st.put(k, { ...d, w: r.w, ...nx, ...(go && d.f ? { z: td } : {}) });
        if (!go) { if (JSON.stringify(r.w) !== JSON.stringify(d.w) || (x && JSON.stringify(x.l) !== JSON.stringify(d.l))) await save(); return; }
        await save();                         // จดก่อนส่ง: ล้มกลางทางแล้วเริ่มใหม่ต้องไม่ส่งซ้ำ
        const st = await send(d, message(r.hits, data.d || {}, x || undefined), jwk, { now, auth, ...opt });
        if (st === 'gone') return this._drop(m, k.slice(2));
        if (st !== 'ok') { await this.st.put(k, d); m.redo = 1; }   // ส่งไม่ผ่าน = ไม่จำว่าเตือนแล้ว ชั่วโมงหน้าลองใหม่
      }));
      const more = part.length === BATCH; m.cur = more ? part[part.length - 1][0] : ''; if (!more) { m.v = m.run; m.on = today; }
      await this._end(m); if (m.n) await this.st.setAlarm(more ? now + 1000 : nextRun(now));
      return true;
    });
  }
}

// /api/push · GET → { k: กุญแจสาธารณะ } · PUT { e, p, a, w: [[ชื่อย่อ, ลงถึง|0, ขึ้นถึง|0]], n?: { f: บิตของ NEWS, s: 'ชื่อย่อ,ชื่อย่อ' } } (ไม่มีทั้ง w และ n.f = เลิก) · POST { e } → ส่งทดสอบ · DELETE { e } → เลิก
export async function handlePush(request, { store, jwk, limit, limitNew, takeNew, trusted, json }) {
  const m = request.method, out = (o, status = 200) => json(o, { status });
  if (!['GET', 'PUT', 'POST', 'DELETE'].includes(m)) return out({ error: 'method not allowed' }, 405);
  if (!trusted) return out({ error: 'forbidden' }, 403);
  if (!(await limit())) return out({ error: 'rate_limited' }, 429);
  if (!jwk && m !== 'DELETE') return out({ error: 'off' }, 503);
  if (m === 'GET') return out({ k: publicKey(jwk) });
  const t = await bodyText(request, 6000); if (t === null) return out({ error: 'too large' }, 413);
  let b, u; try { b = JSON.parse(t); u = new URL(b.e); } catch { return out({ error: 'bad body' }, 400); }
  if (typeof b.e !== 'string' || b.e.length > 1200 || u.protocol !== 'https:' || u.port || u.username || !HOSTS.test(u.hostname)) return out({ error: 'bad body' }, 400);
  if (m === 'DELETE') { await store.drop(b.e); return out({ ok: true }); }
  if (m === 'POST') {
    if (!(await limitNew())) return out({ error: 'rate_limited' }, 429);
    const r = await store.test(b.e); return r === 'ok' ? out({ ok: true }) : out({ error: r }, { none: 404, gone: 404, busy: 429 }[r] || 502);
  }
  const num = (v) => v === 0 || (typeof v === 'number' && isFinite(v) && v > 0 && v < 1e9);
  if (!/^B[A-Za-z0-9_-]{86}$/.test(b.p) || !/^[A-Za-z0-9_-]{22}$/.test(b.a) || !Array.isArray(b.w) || b.w.length > MAX_WATCH || !b.w.every((x) => Array.isArray(x) && x.length === 3 && typeof x[0] === 'string' && SYM.test(x[0]) && num(x[1]) && num(x[2]) && (x[1] || x[2]))) return out({ error: 'bad body' }, 400);
  let n; if (b.n !== undefined) {
    const s = b.n && typeof b.n.s === 'string' ? [...new Set(b.n.s.split(',').filter(Boolean))] : null;
    if (!s || !Number.isInteger(b.n.f) || b.n.f < 0 || b.n.f > (NEWS.an | NEWS.res) || s.length > MAX_SYMS || !s.every((x) => SYM.test(x))) return out({ error: 'bad body' }, 400);
    n = { f: s.length ? b.n.f : 0, s };
  }
  const d = { e: b.e, p: b.p, a: b.a }; let r = await store.put(d, b.w, n);
  if (r === 'new') r = (await takeNew()) === 'ok' ? await store.put({ ...d, pass: 1 }, b.w, n) : 'full';   // เครือข่ายเดียวเปิดเครื่องใหม่ได้วันละจำกัด (src/lists.js MAX_NEW_PUSH)
  return r === 'ok' ? out({ ok: true }) : out({ error: r }, 429);
}
