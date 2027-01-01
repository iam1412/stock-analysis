// src/lists.js — รายชื่อหุ้นที่ผู้ใช้บันทึก ซิงก์ข้ามเครื่องด้วย "รหัส sync" (ไม่มีบัญชี ไม่ยืนยันตัวตน)
// ส่วนบริสุทธิ์ ไม่ import อะไรของ Cloudflare → เทสด้วย Node ได้ (test/daily-test.js) · DO อยู่ใน worker.js
//
// ผู้ถือรหัส = เจ้าของรายการ: อ่าน แก้ ลบได้ทั้งหมด กู้รหัสไม่ได้ ⇒ รหัสต้องเดาไม่ได้ (80 บิต) และห้ามโผล่ใน URL/log
//   - รหัสส่งใน header x-list-token เท่านั้น · ฝั่งเก็บใช้ SHA-256 ของรหัสเป็นชื่อ object ไม่เก็บตัวรหัส
//   - เก็บแค่ { s: ชื่อย่อหุ้น, rev, at, x? } · x = พอร์ต ราคาที่รอ โน้ต และชุด ที่เบราว์เซอร์เข้ารหัสด้วยรหัส sync มาแล้ว (_template/my-plus.js) ที่เก็บมีแค่ก้อนเข้ารหัส โค้ดฝั่งนี้ไม่เปิดอ่านและไม่ตรวจเนื้อใน (รหัสผ่าน Worker ทุกคำขอ จึงไม่ใช่ end-to-end)
//     ห้ามเพิ่ม IP / UA / ข้อมูลส่วนตัว (ตัวนับ IP ต่อวันอยู่คนละ object ไม่เชื่อมกับรายการ)
export const MAX_SYMS = 200;
export const MAX_BODY = 4096;                 // 200 ตัว × ชื่อยาวสุด 10 ตัวอักษร + เครื่องหมาย
export const MAX_X = 96000;                   // ก้อนเข้ารหัส (base64) ต่อรหัส · คู่กับ MAXB และ big() ใน _template/my-plus.js
export const KEEP_MS = 365 * 86400000;        // ไม่ถูกใช้เกินนี้ → ลบเอง
export const MAX_NEW_DAY = 100;              // รหัสใหม่รวมทั้งเว็บต่อวัน (เจ้าของเว็บกำหนด) · ถูกยิงเต็มทุกวันทั้งปีก็ยังไม่เกินพื้นที่ 5 GB (~125 KB/รหัส รวมทุกอย่างแล้ว) (ด่านต่อ IP นับแยกตาม location จึงกันการยิงจากหลาย IP ไม่ได้)
export const MAX_PASS = 10;                   // Passkey ต่อหนึ่งรหัส
export const MAX_NEW_PASS = 5;                // รายการที่สร้างพร้อม Passkey ต่อ IP ต่อวัน นับแยกจากรหัส sync เปล่า (หนึ่งต่อวัน) แต่รวมใน MAX_NEW_DAY
export const MAX_NEW_PUSH = 10;              // เครื่องใหม่ที่เปิดแจ้งเตือนต่อ IP ต่อวัน (src/push.js) นับแยกจากรหัสทั้งหมด · เปลี่ยนเลขแล้วแก้ tools/privacy-page.js
export const PASS_MS = 30 * 86400000;         // ก้อนของ Passkey ตรวจทุก 30 วันว่ารายการยังอยู่ไหม ไม่อยู่แล้ว = ลบตาม
const DAY = 86400000;                         // วันตัดที่ 00:00 UTC = 07:00 น. ไทย พร้อมโควตาของ Cloudflare
const TOUCH_MS = 7 * 86400000;                // อ่านอย่างเดียวต่ออายุไม่เกินสัปดาห์ละครั้ง (ไม่เขียนทุกครั้งที่เปิด)
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: ไม่มี I L O U ที่อ่านสับสน
const SYM = /^[A-Z0-9.\-]{1,10}$/;

export function newCode(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return [...rand(16)].map((b) => ABC[b & 31]).join('');
}
// ที่คนพิมพ์หรือวางมา → รหัส 16 ตัว | null
export function cleanCode(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === 16 && [...c].every((x) => ABC.includes(x)) ? c : null;
}
export const nameOf = (code) => nameFor('list:' + code);
// ค่าหาก้อนของ Passkey (hex 64 ตัวที่แตกจากค่าลับใน Passkey · _template/my-pass.js) → ชื่อ object · ตัวค่าเองไม่เก็บ
export const passName = (t) => nameFor('pass:' + t);
async function nameFor(v) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// IP → คีย์สำหรับนับ "หนึ่งเครือข่าย" · IPv6 ใช้ /64 เพราะบ้านเดียวได้ทั้งช่วงและเปลี่ยนเลขท้ายเองได้
export function ipKey(ip) {
  const v = String(ip || 'anon').toLowerCase(), v4 = v.match(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
  if (v4 || !v.includes(':')) return v4 ? v4[1] : v;
  const [a, b] = v.split('::'), h = a ? a.split(':') : [], t = b ? b.split(':') : [];
  const g = b === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return g.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
// อ่านเนื้อหาคำขอ | null = ใหญ่เกิน · ดู content-length ก่อน จะได้ไม่เสีย CPU และหน่วยความจำกับก้อนใหญ่ (max นับเป็นตัวอักษร หนึ่งตัวไม่เกิน 3 ไบต์)
export async function bodyText(request, max) {
  if (Number(request.headers.get('content-length')) > max * 3) return null;
  const t = await request.text(); return t.length > max ? null : t;
}
// รายการจากผู้ใช้ → รายการสะอาด | null (รูปแบบผิดหรือเกินจำนวน = ไม่รับทั้งก้อน ไม่ตัดทิ้งเงียบ ๆ)
export function cleanSyms(a) {
  if (!Array.isArray(a) || a.length > MAX_SYMS || !a.every((x) => typeof x === 'string' && SYM.test(x))) return null;
  return [...new Set(a)];
}

const okX = (x) => typeof x === 'string' && x.length <= MAX_X && /^[A-Za-z0-9+/]+={0,2}$/.test(x);

// ตรรกะของหนึ่งรายการ · storage = ctx.storage ของ Durable Object (get/put/deleteAll/setAlarm/deleteAlarm)
export class ListStore {
  constructor(storage, now = Date.now) { this.st = storage; this.now = now; }
  async _save(d) { d.at = this.now(); await this.st.put('list', d); await this.st.setAlarm(d.at + KEEP_MS); return { rev: d.rev, s: d.s }; }
  async create(s) { return (await this.st.get('list')) ? null : this._save({ s, rev: 1 }); }
  async read() {
    const d = await this.st.get('list');
    if (!d) return null;                      // รหัสที่ไม่มีจริงต้องไม่เขียนอะไรลงที่เก็บ
    if (this.now() - d.at > TOUCH_MS) await this._save(d);
    return this._all(d);
  }
  _all(d) { return d.x ? { rev: d.rev, s: d.s, x: d.x } : { rev: d.rev, s: d.s }; }
  // base = เลขรุ่นที่เครื่องนั้นเห็นล่าสุด · ไม่ตรง = อีกเครื่องแก้ไปแล้ว → คืนของล่าสุดให้เครื่องนั้นรวมเองแล้วส่งใหม่
  // x ไม่ส่งมา = หน้าที่ไม่รู้จักส่วนเสริม → เก็บของเดิมไว้
  async write(base, s, x) {
    const d = await this.st.get('list');
    if (!d) return null;
    if (d.rev !== base) return { conflict: true, ...this._all(d) };
    const k = x === undefined ? d.x : x;
    return this._save({ s, rev: d.rev + 1, ...(k ? { x: k } : {}) });
  }
  // รหัสที่ไม่มีจริงต้องไม่เขียนอะไร (deleteAll/deleteAlarm นับเป็นการเขียน)
  // ลบทั้งหมดทันที ไม่เหลืออะไรไว้ (เจ้าของเว็บกำหนด)
  // คืนชื่อ object ของ Passkey ที่ผูกไว้ ให้ผู้เรียกลบตาม
  async wipe() { if (!(await this.st.get('list'))) return []; const p = (await this.passes()).map((x) => x.id); await this.st.deleteAlarm(); await this.st.deleteAll(); return p; }
  // ── Passkey · แถว 'pk' ในรายการ = [{ id: ชื่อ object ของก้อน, d: วันที่เพิ่ม, k: ชนิดเครื่อง }] · null = ไม่มีรายการนี้ ──
  async alive() { return !!(await this.st.get('list')); }
  async passes() { return (await this.st.get('list')) ? (await this.st.get('pk')) || [] : null; }
  async addPass(id, k) {
    const p = await this.passes(); if (!p) return 'none';
    if (p.some((x) => x.id === id)) return 'ok'; if (p.length >= MAX_PASS) return 'full';
    await this.st.put('pk', [...p, { id, d: new Date(this.now() + 7 * 3600000).toISOString().slice(0, 10), k }]); return 'ok';
  }
  async dropPass(id) { const p = await this.passes(); if (!p || !p.some((x) => x.id === id)) return false; await this.st.put('pk', p.filter((x) => x.id !== id)); return true; }
  // ใช้เฉพาะ object ของก้อน (ชื่อจาก passName): { w: รหัส sync ที่ล็อกด้วย Passkey มาแล้ว, l: ชื่อ object ของรายการ }
  async setPass(w, l) { await this.st.put('pass', { w, l }); await this.st.setAlarm(this.now() + PASS_MS); }
  async getPass() { const d = await this.st.get('pass'); return d ? d.w : null; }
  async endPass() { if (!(await this.st.get('pass'))) return; await this.st.deleteAlarm(); await this.st.deleteAll(); }
  // ใช้เฉพาะ object ชื่อ 'quota' (ชื่อของรหัสเป็น hex 64 ตัว ไม่มีทางชนกัน) · แถวเดียว { day, n, k, ips, p: สร้างด้วย Passkey, w: เปิดแจ้งเตือน (pass = 'push') }
  // หนึ่ง IP สร้างได้วันละรหัส: เก็บ hash ของ IP + เกลือสุ่มประจำวัน (k) ไม่เก็บ IP ตรง ๆ · alarm ลบทั้งแถวเมื่อจบวัน
  // เข้าคิวทีละคำขอ เพราะช่วงรอ digest คำขออื่นแทรกได้ → สองคำขอพร้อมกันจาก IP เดียวจะผ่านทั้งคู่
  take(ip, max = MAX_NEW_DAY, pass = false) { const r = (this.line || Promise.resolve()).then(() => this._take(ip, max, pass)); this.line = r.catch(() => {}); return r; }
  // คืน 'ok' | 'ip_daily' (IP นี้สร้างไปแล้ววันนี้) | 'daily_limit' (ทั้งเว็บครบแล้ว)
  async _take(ip, max, pass) {
    const day = Math.floor(this.now() / DAY), old = await this.st.get('quota'), q = old && old.day === day ? old : { day, n: 0 };
    const fresh = !q.k; if (fresh) { q.k = hex(crypto.getRandomValues(new Uint8Array(16))); q.ips = []; }
    const h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q.k + ipKey(ip)))).slice(0, 24);
    if (pass === 'push') { const w = q.w || {}; if ((w[h] || 0) >= MAX_NEW_PUSH) return 'ip_daily'; q.w = { ...w, [h]: (w[h] || 0) + 1 }; if (fresh) await this.st.setAlarm((day + 1) * DAY); await this.st.put('quota', q); return 'ok'; }
    const p = q.p || {}; if (pass ? (p[h] || 0) >= MAX_NEW_PASS : q.ips.includes(h)) return 'ip_daily';
    if (q.n >= max) return 'daily_limit';
    q.n++; if (pass) q.p = { ...p, [h]: (p[h] || 0) + 1 }; else q.ips.push(h);
    if (fresh) await this.st.setAlarm((day + 1) * DAY);
    await this.st.put('quota', q);
    return 'ok';
  }
  // alive(ชื่อ object) → รายการนั้นยังอยู่ไหม (worker.js ส่งมา)
  async alarm(alive) {
    const w = await this.st.get('pass');
    if (w) { if (await alive(w.l)) await this.st.setAlarm(this.now() + PASS_MS); else await this.st.deleteAll(); return; }
    const q = await this.st.get('quota');
    if (q) { if (this.now() >= (q.day + 1) * DAY) await this.st.deleteAll(); else await this.st.setAlarm((q.day + 1) * DAY); return; }
    const d = await this.st.get('list'), left = d ? d.at + KEEP_MS - this.now() : 0;
    if (left > 0) await this.st.setAlarm(d.at + KEEP_MS); else await this.st.deleteAll();
  }
}

// /api/list · open(code) → stub ของรหัสนั้น · deps ฉีดได้เพื่อเทส
//   POST {s} → สร้างรหัส · GET → อ่าน · PUT {base,s,x?} → เขียน (409 = มีของใหม่กว่า) · DELETE → ลบถาวร
export async function handleList(request, { open, at, limit, limitNew, takeNew, trusted, json, make = newCode }) {
  const m = request.method, out = (o, status = 200) => json(o, { status });
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(m)) return out({ error: 'method not allowed' }, 405);
  if (!trusted) return out({ error: 'forbidden' }, 403);
  if (!(await limit()) || (m === 'POST' && !(await limitNew()))) return out({ error: 'rate_limited' }, 429);
  let body = null;
  if (m === 'POST' || m === 'PUT') {
    const t = await bodyText(request, MAX_BODY + (m === 'PUT' ? MAX_X : 0));
    if (t === null) return out({ error: 'too large' }, 413);
    try { body = JSON.parse(t); } catch { return out({ error: 'bad body' }, 400); }
    const s = cleanSyms(body && body.s);
    if (!s || (m === 'PUT' && (!Number.isInteger(body.base) || !(body.x === undefined || okX(body.x))))) return out({ error: 'bad body' }, 400);
    body = { s, base: body.base, x: body.x, p: body.p === 1 };
  }
  if (m === 'POST') {
    const t = await takeNew(body.p); if (t !== 'ok') return out({ error: t }, 429);
    const code = make(), r = await (await open(code)).create(body.s);
    return r ? out({ code, ...r }, 201) : out({ error: 'retry' }, 503);
  }
  const code = cleanCode(request.headers.get('x-list-token'));
  if (!code) return out({ error: 'bad code' }, 400);
  const st = await open(code);
  if (m === 'DELETE') { for (const id of await st.wipe()) await at(id).endPass(); return out({ ok: true }); }
  const r = m === 'GET' ? await st.read() : await st.write(body.base, body.s, body.x);
  if (!r) return out({ error: 'not found' }, 404);
  return out({ rev: r.rev, s: r.s, x: r.x }, r.conflict ? 409 : 200);
}

const KINDS = ['iphone', 'ipad', 'android', 'mac', 'windows', 'other'];
const TOKEN = /^[0-9a-f]{64}$/;
// /api/pass · at(ชื่อ object) → stub · รหัส sync ใน x-list-token = เจ้าของรายการ · ค่าจาก Passkey ใน x-pass-token = เปิดก้อนได้
//   GET + x-pass-token → { w } · GET + x-list-token → { p } · PUT + ทั้งสอง {w,k} → ผูก · DELETE + x-list-token {id} → ถอด
export async function handlePass(request, { at, limit, trusted, json }) {
  const m = request.method, out = (o, status = 200) => json(o, { status }), h = (k) => request.headers.get(k);
  if (!['GET', 'PUT', 'DELETE'].includes(m)) return out({ error: 'method not allowed' }, 405);
  if (!trusted) return out({ error: 'forbidden' }, 403);
  if (!(await limit())) return out({ error: 'rate_limited' }, 429);
  const tok = TOKEN.test(h('x-pass-token') || '') ? h('x-pass-token') : null, code = cleanCode(h('x-list-token'));
  if (m === 'GET' && tok) { const w = await at(await passName(tok)).getPass(); return w ? out({ w }) : out({ error: 'not found' }, 404); }
  if (!code || (m === 'PUT' && !tok)) return out({ error: 'bad code' }, 400);
  const l = await nameOf(code), st = at(l);
  if (m === 'GET') { const p = await st.passes(); return p ? out({ p }) : out({ error: 'not found' }, 404); }
  const t = await bodyText(request, 400); let b; if (t === null) return out({ error: 'too large' }, 413);
  try { b = JSON.parse(t); } catch { return out({ error: 'bad body' }, 400); }
  if (m === 'DELETE') {
    if (!b || !TOKEN.test(b.id)) return out({ error: 'bad body' }, 400);
    if (!(await st.dropPass(b.id))) return out({ error: 'not found' }, 404);
    await at(b.id).endPass(); return out({ ok: true });
  }
  if (!b || typeof b.w !== 'string' || !/^[A-Za-z0-9+/]{56,60}={0,2}$/.test(b.w) || !KINDS.includes(b.k)) return out({ error: 'bad body' }, 400);
  const id = await passName(tok), r = await st.addPass(id, b.k);
  if (r !== 'ok') return r === 'full' ? out({ error: 'full' }, 409) : out({ error: 'not found' }, 404);
  await at(id).setPass(b.w, l); return out({ ok: true });
}
