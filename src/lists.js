// src/lists.js — รายชื่อหุ้นที่ผู้ใช้บันทึก ซิงก์ข้ามเครื่องด้วย "รหัส sync" (ไม่มีบัญชี ไม่ยืนยันตัวตน)
// ส่วนบริสุทธิ์ ไม่ import อะไรของ Cloudflare → เทสด้วย Node ได้ (test/daily-test.js) · DO อยู่ใน worker.js
//
// ผู้ถือรหัส = เจ้าของรายการ: อ่าน แก้ ลบได้ทั้งหมด กู้รหัสไม่ได้ ⇒ รหัสต้องเดาไม่ได้ (80 บิต) และห้ามโผล่ใน URL/log
//   - รหัสส่งใน header x-list-token เท่านั้น · ฝั่งเก็บใช้ SHA-256 ของรหัสเป็นชื่อ object ไม่เก็บตัวรหัส
//   - เก็บแค่ { s: ชื่อย่อหุ้น, rev, at } ห้ามเพิ่ม IP / UA / ข้อมูลส่วนตัว
export const MAX_SYMS = 200;
export const MAX_BODY = 4096;                 // 200 ตัว × ชื่อยาวสุด 10 ตัวอักษร + เครื่องหมาย
export const KEEP_MS = 365 * 86400000;        // ไม่ถูกใช้เกินนี้ → ลบเอง
export const MAX_NEW_DAY = 500;              // รหัสใหม่รวมทั้งเว็บต่อวัน · ถูกยิงเต็มทุกวันทั้งปีก็ยังไม่เกินพื้นที่ 5 GB (~20 KB/รหัส) (ด่านต่อ IP นับแยกตาม location จึงกันการยิงจากหลาย IP ไม่ได้)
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
export async function nameOf(code) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('list:' + code));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// รายการจากผู้ใช้ → รายการสะอาด | null (รูปแบบผิดหรือเกินจำนวน = ไม่รับทั้งก้อน ไม่ตัดทิ้งเงียบ ๆ)
export function cleanSyms(a) {
  if (!Array.isArray(a) || a.length > MAX_SYMS || !a.every((x) => typeof x === 'string' && SYM.test(x))) return null;
  return [...new Set(a)];
}

// ตรรกะของหนึ่งรายการ · storage = ctx.storage ของ Durable Object (get/put/deleteAll/setAlarm/deleteAlarm)
export class ListStore {
  constructor(storage, now = Date.now) { this.st = storage; this.now = now; }
  async _save(d) { d.at = this.now(); await this.st.put('list', d); await this.st.setAlarm(d.at + KEEP_MS); return { rev: d.rev, s: d.s }; }
  async create(s) { return (await this.st.get('list')) ? null : this._save({ s, rev: 1 }); }
  async read() {
    const d = await this.st.get('list');
    if (!d) return null;                      // รหัสที่ไม่มีจริงต้องไม่เขียนอะไรลงที่เก็บ
    if (this.now() - d.at > TOUCH_MS) await this._save(d);
    return { rev: d.rev, s: d.s };
  }
  // base = เลขรุ่นที่เครื่องนั้นเห็นล่าสุด · ไม่ตรง = อีกเครื่องแก้ไปแล้ว → คืนของล่าสุดให้เครื่องนั้นรวมเองแล้วส่งใหม่
  async write(base, s) {
    const d = await this.st.get('list');
    if (!d) return null;
    if (d.rev !== base) return { conflict: true, rev: d.rev, s: d.s };
    return this._save({ s, rev: d.rev + 1 });
  }
  // รหัสที่ไม่มีจริงต้องไม่เขียนอะไร (deleteAll/deleteAlarm นับเป็นการเขียน)
  async wipe() { if (!(await this.st.get('list'))) return; await this.st.deleteAlarm(); await this.st.deleteAll(); }
  // ใช้เฉพาะ object ชื่อ 'quota' (ชื่อของรหัสเป็น hex 64 ตัว ไม่มีทางชนกัน) · เก็บแถวเดียว { day, n }
  async take(max = MAX_NEW_DAY) {
    const day = Math.floor(this.now() / 86400000), q = await this.st.get('quota'), n = q && q.day === day ? q.n : 0;
    if (n >= max) return false;
    await this.st.put('quota', { day, n: n + 1 });
    return true;
  }
  async alarm() {
    const d = await this.st.get('list'), left = d ? d.at + KEEP_MS - this.now() : 0;
    if (left > 0) await this.st.setAlarm(d.at + KEEP_MS); else await this.wipe();
  }
}

// /api/list · open(code) → stub ของรหัสนั้น · deps ฉีดได้เพื่อเทส
//   POST {s} → สร้างรหัส · GET → อ่าน · PUT {base,s} → เขียน (409 = มีของใหม่กว่า) · DELETE → ลบถาวร
export async function handleList(request, { open, limit, limitNew, takeNew, trusted, json, make = newCode }) {
  const m = request.method, out = (o, status = 200) => json(o, { status });
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(m)) return out({ error: 'method not allowed' }, 405);
  if (!trusted) return out({ error: 'forbidden' }, 403);
  if (!(await limit()) || (m === 'POST' && !(await limitNew()))) return out({ error: 'rate_limited' }, 429);
  let body = null;
  if (m === 'POST' || m === 'PUT') {
    const t = await request.text();
    if (t.length > MAX_BODY) return out({ error: 'too large' }, 413);
    try { body = JSON.parse(t); } catch { return out({ error: 'bad body' }, 400); }
    const s = cleanSyms(body && body.s);
    if (!s || (m === 'PUT' && !Number.isInteger(body.base))) return out({ error: 'bad body' }, 400);
    body = { s, base: body.base };
  }
  if (m === 'POST') {
    if (!(await takeNew())) return out({ error: 'daily_limit' }, 429);
    const code = make(), r = await (await open(code)).create(body.s);
    return r ? out({ code, ...r }, 201) : out({ error: 'retry' }, 503);
  }
  const code = cleanCode(request.headers.get('x-list-token'));
  if (!code) return out({ error: 'bad code' }, 400);
  const st = await open(code);
  if (m === 'DELETE') { await st.wipe(); return out({ ok: true }); }
  const r = m === 'GET' ? await st.read() : await st.write(body.base, body.s);
  if (!r) return out({ error: 'not found' }, 404);
  return out({ rev: r.rev, s: r.s }, r.conflict ? 409 : 200);
}
