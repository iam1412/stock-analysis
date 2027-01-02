// src/worker.js — Stock-AI: ตัวนับยอดวิว + Like/Dislike
// แหล่งข้อมูลจริง (source of truth) = Durable Object เดียวทั้งระบบ (SQLite-backed)
//   env.COUNTERS.idFromName('global') → instance เดียวทั่วโลก → นับเป๊ะ strongly-consistent
//   ไม่มี per-colo divergence แบบ rate-limit binding อีกต่อไป
//
// เส้นทาง (route/JSON เหมือนเดิมทุกอย่าง — ฝั่ง client/อินเจกต์ไม่ต้องแก้):
//   POST /api/views/<SYM>            → +1 view, คืน { symbol, count, likes, dislikes }
//   GET  /api/views/<SYM>            → อ่าน { symbol, count, likes, dislikes }
//   GET  /api/views                  → batch { "<SYM>": {c,l,d}, ... } (หน้า index — แคช edge 10 นาที)
//   POST /api/vote/<SYM>?to=         → โหวต (to ∈ none|like|dislike) โหวตเดิมเซิร์ฟเวอร์จำเองจาก header x-vote-id
//                                       คืน { symbol, likes, dislikes }
//   /api/price-vote/<SYM> · /api/ask → โหวตราคา และหุ้นที่ผู้อ่านขอ (src/voice.js)
//   GET /api/health                  → วันที่ของราคาบนเว็บ และควรเป็นวันไหน (src/health.js)
//   อื่น ๆ                            → เสิร์ฟไฟล์ static ผ่าน ASSETS
//
// กันบอต: view/vote นับเฉพาะคำขอที่ "มาจากหน้าเว็บเราเอง (Origin/Sec-Fetch) + UA ไม่ใช่บอต" (ดู countable())
//   และหนึ่งเครือข่ายนับวิวต่อหุ้นกับโหวตใบใหม่ได้จำกัดต่อวัน (src/guard.js)
//   บอตได้รับค่าปัจจุบัน (200) แต่ไม่ถูก +1 → หน้าเว็บไม่พัง แต่ยอดไม่เพี้ยนจากบอต/การยิง API ตรง
// เริ่มนับใหม่จาก 0 (ไม่ migrate เลขเก่า) — DO เป็น source of truth ตั้งแต่ deploy แรก
// D1 (ตาราง views เดิม) เหลือเป็นแค่ "mirror สำรอง" — เขียนแบบ best-effort (waitUntil) ไม่อ่านบน hot path
//   เก็บไว้เป็น backup เฉย ๆ (ไม่ต้อง setup อะไร) — จะถอดทิ้งทีหลังก็ได้ (ดู DEPLOY.md)
//
// หมายเหตุ: ไฟล์ static เสิร์ฟจาก edge cache ไม่ผ่าน Worker → ฟรี/ไม่จำกัด; มีเฉพาะ /api/* ที่เรียก Worker + DO

import { DurableObject } from 'cloudflare:workers';
import { toYahoo, transformChart, OHLC_CACHE_TTL } from './ohlc.js';
import { ListStore, handleList, handlePass, nameOf, ipKey } from './lists.js';
import { PushStore, handlePush } from './push.js';
import { VoiceStore, handleVoice } from './voice.js';
import { GuardStore, voteId } from './guard.js';
import { check as checkPrices, CACHE as HEALTH_CACHE } from './health.js';
import { histTicker, histUrl, transformHist, HIST_CACHE_TTL } from './hist.js';

const SYM_RE = /^[A-Z0-9.\-]{1,10}$/;
const NOT_FOUND = `<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ไม่พบหน้านี้ | กาวหุ้น</title>
<style>*{box-sizing:border-box;margin:0}body{font-family:system-ui,sans-serif;background:#f1f5fc;color:#fff;min-height:100vh;display:grid;place-items:center;padding:20px;line-height:1.6}
main{width:min(100%,640px);padding:28px 26px 34px;border-radius:26px;text-align:center;background:linear-gradient(120deg,#0c1c39,#153e7e)}
img{display:block;width:min(100%,420px);height:auto;margin:0 auto 8px;-webkit-mask-image:radial-gradient(closest-side,#000 72%,transparent);mask-image:radial-gradient(closest-side,#000 72%,transparent)}
h1{font-size:28px}p{color:#cfd6e2;margin:6px 0 20px}nav{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
a{color:#fff;text-decoration:none;padding:10px 18px;border-radius:99px;background:#1557b0}a:first-child{background:#fff;color:#102545;font-weight:600}</style>
<main><img src="/static/img/site/notfound-v1.webp" alt="" width="900" height="600"><h1>ไม่พบหน้านี้</h1><p>ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว</p>
<nav><a href="/">ค้นหาหุ้น</a><a href="/all/tags">หุ้นตามธีม</a><a href="/tools">เครื่องมือการเงิน</a><a href="/info/knowledge">คลังความรู้</a></nav></main></html>`;
// Merged calculators: same map as MOVED in tools/tool-pages.js. The page needs the old name to read the old values; the browser keeps the part after #.
const MOVED_TOOLS = { fee: 'fundcompare', trade: 'position', inflation: 'goal' };
const OLD_HOST = 'stock-ai.dotent.workers.dev'; // ตรงกับ OLD_HOST ใน build.js
const VOTES = new Set(['none', 'like', 'dislike']);
let KNOWN = null, KNOWN_AT = 0; // cache รายชื่อ symbol (ต่อ isolate) + เวลาโหลด — refresh ตาม TTL กัน symbol ใหม่ 404 จน isolate รีไซเคิล
const KNOWN_TTL_MS = 300000;    // 5 นาที
let ALL = null;                 // ยอดรวมทุกหุ้นล่าสุดของ isolate นี้ { map, at }

// ── กันบอต: นับ view/vote เฉพาะคำขอที่ "มาจากหน้าเว็บเราเอง + ไม่ใช่บอต" ──
// บอตที่ไม่รัน JS จะไม่ยิง POST อยู่แล้ว; 2 ด่านนี้กันบอตที่ render JS + การยิง API ตรง (curl/script)
const BOT_RE =
  /bot|crawl|spider|slurp|headless|python-requests|curl|wget|libwww|scrapy|phantom|puppeteer|playwright|lighthouse|monitor|uptime|preview|facebookexternalhit|whatsapp|telegram|discord|embedly|bingpreview|go-http|java\/|okhttp|axios|httpclient/i;
function isBot(request) {
  const ua = request.headers.get('User-Agent') || '';
  return !ua || BOT_RE.test(ua); // ไม่มี UA = ถือเป็นบอต (เบราว์เซอร์จริงส่ง UA เสมอ)
}
// เบราว์เซอร์จริงส่ง Origin (บน POST) + Sec-Fetch-Site บนคำขอ same-origin; curl/script ทั่วไปไม่ส่ง
function fromOurPage(request, url) {
  return request.headers.get('Origin') === url.origin || request.headers.get('Sec-Fetch-Site') === 'same-origin';
}
// คำขอที่ "ควรนับ" = จากหน้าเว็บเราเอง และไม่ใช่บอต
function countable(request, url) {
  return fromOurPage(request, url) && !isBot(request);
}
// รายการ Passkey และแจ้งเตือนของผู้ใช้ (/api/list /api/pass /api/push): ไม่ใช้ชื่อเบราว์เซอร์ตัดสิน เพราะมือถือบางรุ่นมีคำว่า bot ในชื่อ
//   Safari ก่อน 16.4 ไม่ส่ง Origin/Sec-Fetch-Site กับ GET → รับ header เฉพาะของเราแทน · เว็บอื่นส่ง header แบบนี้ไม่ได้ถ้าเราไม่ตอบ CORS preflight (ห้ามเพิ่ม Access-Control-Allow-*)
function ours(request, url) {
  return fromOurPage(request, url) || ['x-list-token', 'x-pass-token', 'x-gh'].some((h) => request.headers.has(h));
}

// ── เพดานหยาบต่อ IP: จำกัด "จำนวนครั้งที่วิ่งไป DO" รวมทุกหุ้นทุกเส้นทาง ──
// VOTE_LIMITER แยกโควตาราย (IP+หุ้น) → รายชื่อหุ้นเปิดสาธารณะ (/reports.json ~908 ตัว) ⇒ IP เดียวยิงถูกกติกาได้ ~4,540 ครั้ง/นาที
//   เข้า DO ตัวเดียว (single-threaded) · คำขอที่ countable() ไม่ผ่านก็ยังเรียก getOne() ⇒ สคริปต์ยังกินรอบ DO อยู่ดี
// ด่านนี้ปิดช่องนั้นก่อนแตะ DO ทุกเส้นทาง view/vote (ohlc ไม่แตะ DO + มี OHLC_LIMITER อยู่แล้ว → ไม่กินโควตานี้)
// ⚠️ นับใน isolate (ต่อ isolate/colo) ไม่ใช่ทั่วโลกจริง ๆ — ลดการขยายผลได้มาก แต่ไม่ใช่เพดานเป๊ะ; อยากเป๊ะต้องเพิ่ม ratelimit binding ใน wrangler.toml (เรื่อง deploy/บิล เจ้าของตัดสิน)
const DO_CAP = 60;              // แตะ DO ได้ 60 ครั้ง
const DO_CAP_WINDOW_MS = 60000; // ต่อ 60 วิ ต่อ IP (ผู้อ่านจริง 1 หน้า = 1 ครั้ง · โหวต 1 ครั้ง = 1 ครั้ง)
const DO_CAP_KEYS = 5000;       // เพดานจำนวน entry — isolate อยู่ยาว map ต้องไม่โตไม่จำกัด
const doHits = new Map();       // ip → { n, exp }
function doBudget(ip) {
  const now = Date.now();
  const e = doHits.get(ip);
  if (e && now < e.exp) {
    e.n++;
    return e.n <= DO_CAP; // เกินแล้วยังนับต่อ (แค่ตัวเลข) — ไม่ต่ออายุหน้าต่าง
  }
  if (doHits.size >= DO_CAP_KEYS) {
    for (const [k, v] of doHits) if (now >= v.exp) doHits.delete(k); // เก็บกวาดหน้าต่างที่หมดอายุก่อน
    while (doHits.size >= DO_CAP_KEYS) doHits.delete(doHits.keys().next().value); // ยังเต็ม (สดทั้งกระดาน) → ทิ้งตัวเก่าสุด
  }
  doHits.delete(ip); // ต้องลบก่อน set — Map.set ทับคีย์เดิมไม่ขยับลำดับ ลำดับ insert = ลำดับหมดอายุ (ใช้ตอน evict ข้างบน)
  doHits.set(ip, { n: 1, exp: now + DO_CAP_WINDOW_MS });
  return true;
}

async function knownSymbols(env, url) {
  if (KNOWN && Date.now() - KNOWN_AT < KNOWN_TTL_MS) return KNOWN;
  KNOWN_AT = Date.now(); // throttle: ลองรีเฟรชครั้งเดียวต่อ TTL แม้ล้มเหลว
  try {
    const res = await env.ASSETS.fetch(new URL('/symbols.json', url).toString());
    KNOWN = new Map(Object.entries(await res.json()));   // {SYM: 'TH'|'US'} — build.js เขียน · ห้ามกลับไปอ่าน reports.json (1.2 MB กิน CPU)
  } catch {
    if (!KNOWN) KNOWN = new Map(); // อ่านไม่ได้ครั้งแรก → ไม่ตรวจ whitelist (regex ยังกันอยู่); มีของเก่า = ใช้ stale ต่อ
  }
  return KNOWN;
}

// nosniff ต้องใส่เอง — _headers ใช้ได้เฉพาะไฟล์ที่ออกจาก ASSETS ส่วน JSON ที่ Worker สร้างเองไม่ผ่านกฎนั้น
function json(obj, { status = 200, cache = 'no-store' } = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
    },
  });
}

// Yahoo ตอบไม่ได้: จำที่ edge 60 วินาที ไม่ถามซ้ำทุกคนที่เปิดหน้า (เบราว์เซอร์ไม่เก็บ กดลองใหม่ได้)
function down(ctx, key) {
  const res = json({ error: 'upstream unavailable' }, { status: 503, cache: 'public, max-age=0, s-maxage=60' });
  ctx.waitUntil(caches.default.put(key, res.clone())); return res;
}

// ตรวจ symbol: รูปแบบถูก + อยู่ในรายชื่อจริง (ถ้าโหลดรายชื่อได้)
async function validSym(raw, env, url) {
  let sym;
  try {
    sym = decodeURIComponent(raw).toUpperCase();
  } catch {
    return { err: json({ error: 'bad symbol' }, { status: 400 }) }; // %xx พัง (เช่น /api/vote/%) → URIError → ตอบ 400 เหมือน symbol ผิดรูป ไม่ใช่ปล่อยให้ runtime พ่น error หน้าเปล่า
  }
  if (!SYM_RE.test(sym)) return { err: json({ error: 'bad symbol' }, { status: 400 }) };
  const ok = await knownSymbols(env, url);
  if (ok.size && !ok.has(sym)) return { err: json({ error: 'unknown symbol' }, { status: 404 }) };
  return { sym };
}

// เขียน mirror ลง D1 แบบ best-effort (ไม่ await บน response path, ไม่เคยอ่านกลับบน hot path)
// — ถอด [[d1_databases]] ออกเมื่อไรโค้ดนี้จะข้ามไปเอง(env.DB undefined)
function mirrorD1(env, ctx, d) {
  if (!env.DB) return;
  ctx.waitUntil(
    env.DB.prepare(
      `INSERT INTO views (symbol, count, likes, dislikes, updated) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(symbol) DO UPDATE SET count = ?2, likes = ?3, dislikes = ?4, updated = ?5`
    )
      .bind(d.symbol, d.count | 0, d.likes | 0, d.dislikes | 0, new Date().toISOString())
      .run()
      .catch(() => {})
  );
}

// ───────────────────────── Durable Object: ตัวนับเดียวทั้งระบบ ─────────────────────────
// instance เดียว (idFromName('global')) → ทุก isolate/colo ชี้มาที่เดียวกัน → single-threaded → นับไม่มีหลุด
export class Counters extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql; // SQLite-backed (ต้องสร้างด้วย new_sqlite_classes)
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS counters (
         symbol   TEXT PRIMARY KEY,
         count    INTEGER NOT NULL DEFAULT 0,
         likes    INTEGER NOT NULL DEFAULT 0,
         dislikes INTEGER NOT NULL DEFAULT 0,
         updated  TEXT
       )`
    );
    this.guard = new GuardStore(this.sql, Date.now, (t) => ctx.waitUntil(ctx.storage.setAlarm(t))); // กันปั่นยอด (src/guard.js)
    this.voice = new VoiceStore(this.sql, this.guard); // โหวตราคา + หุ้นที่ผู้อ่านขอ (src/voice.js)
  }
  alarm() { this.guard.purge(); this.voice.tidy(); }
  price(s) { return this.voice.price(s); }
  castPrice(s, to, id, ip) { return this.voice.castPrice(s, to, id, ip); }
  top() { return this.voice.top(); }
  castAsk(s, mk, name, on, id, ip) { return this.voice.castAsk(s, mk, name, on, id, ip); }

  _row(symbol) {
    const r = this.sql.exec('SELECT count, likes, dislikes FROM counters WHERE symbol = ?', symbol).toArray()[0];
    return { symbol, count: r ? r.count : 0, likes: r ? r.likes : 0, dislikes: r ? r.dislikes : 0 };
  }

  // +1 view — single-threaded read-modify-write, ไม่มี lost update
  // ใช้ placeholder `?` ธรรมดา (ส่งค่าซ้ำตามจำนวนที่อ้าง) — รองรับชัวร์ทั้ง workerd DO / D1 / sqlite
  /** นับวิวถ้าเครือข่ายนี้ยังไม่ครบโควตาของวัน · counted บอกว่ายอดเปลี่ยนไหม */
  async view(symbol, ip) { return (await this.guard.view(symbol, ip)) ? { ...this.addView(symbol), counted: true } : this._row(symbol); }
  addView(symbol) {
    const now = new Date().toISOString();
    const r = this.sql
      .exec(
        `INSERT INTO counters (symbol, count, updated) VALUES (?, 1, ?)
         ON CONFLICT(symbol) DO UPDATE SET count = count + 1, updated = ?
         RETURNING count, likes, dislikes`,
        symbol,
        now,
        now
      )
      .toArray()[0];
    return { symbol, count: r.count, likes: r.likes, dislikes: r.dislikes };
  }

  /** ไลก์ด้วยใบของเบราว์เซอร์นั้น: ส่วนต่างคิดจากสิ่งที่ใบนั้นเคยโหวตจริง → ยอด | { limit } */
  async cast(symbol, to, id, ip) {
    const r = await this.guard.cast('l', symbol, id, ip, to); if (r.limit) return r;
    if (r.same) return this._row(symbol);
    const d = (v) => (to === v ? 1 : 0) - (r.prev === v ? 1 : 0);
    return { ...this.vote(symbol, d('like'), d('dislike')), counted: true };
  }
  // โหวต: dl/dd อยู่ใน -1..1 เสมอ (คิดจากใบโหวต); ที่นี่กันยอดรวมไม่ให้ติดลบ
  vote(symbol, dl, dd) {
    if (dl === 0 && dd === 0) return this._row(symbol);
    const now = new Date().toISOString();
    const r = this.sql
      .exec(
        `INSERT INTO counters (symbol, likes, dislikes, updated)
         VALUES (?, MAX(0, ?), MAX(0, ?), ?)
         ON CONFLICT(symbol) DO UPDATE SET
           likes    = MAX(0, likes + ?),
           dislikes = MAX(0, dislikes + ?),
           updated  = ?
         RETURNING count, likes, dislikes`,
        symbol,
        dl,
        dd,
        now,
        dl,
        dd,
        now
      )
      .toArray()[0];
    return { symbol, count: r.count, likes: r.likes, dislikes: r.dislikes };
  }

  getOne(symbol) {
    return this._row(symbol);
  }

  // batch ทั้ง index — scan ตารางเดียวในเครื่องเดียวกับที่เขียน → เป๊ะเสมอ
  all() {
    const map = {};
    for (const r of this.sql.exec('SELECT symbol, count, likes, dislikes FROM counters').toArray()) {
      map[r.symbol] = { c: r.count, l: r.likes, d: r.dislikes };
    }
    return map;
  }
}

// ───────────────────────── Durable Object: รายชื่อหุ้นของผู้ใช้ (หนึ่ง object ต่อหนึ่งรหัส sync) ─────────────────────────
// ไม่มีตารางรวมทุกรหัส → ไล่ดูรายการของคนอื่นไม่ได้ · ตรรกะและกติกาข้อมูลอยู่ใน src/lists.js
// กุญแจเซ็นข้อความแจ้งเตือน = secret VAPID_KEY (JWK) ตั้งใน Cloudflare ไม่อยู่ในโค้ด · ไม่มี = ปิดระบบแจ้งเตือน
const pushKey = (env) => { try { return JSON.parse(env.VAPID_KEY); } catch { return null; } };
export class Lists extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.list = new ListStore(ctx.storage); this.push = new PushStore(ctx.storage); }
  create(s) { return this.list.create(s); }
  read() { return this.list.read(); }
  write(base, s, x) { return this.list.write(base, s, x); }
  wipe() { return this.list.wipe(); }
  take(ip, pass) { return this.list.take(ip, undefined, pass); }
  alive() { return this.list.alive(); }
  passes() { return this.list.passes(); }
  addPass(id, k) { return this.list.addPass(id, k); }
  dropPass(id) { return this.list.dropPass(id); }
  setPass(w, l) { return this.list.setPass(w, l); }
  getPass() { return this.list.getPass(); }
  endPass() { return this.list.endPass(); }
  // object ชื่อ 'push' = ที่เก็บของแจ้งเตือนราคาปิด (src/push.js)
  async rows() { const r = await this.env.ASSETS.fetch('https://gaohoon.com/data/my.json'); if (!r.ok) throw new Error('my.json ' + r.status); return r.json(); }
  pushPut(d, w, n) { return this.push.put(d, w, n, () => this.rows()); }
  pushDrop(e) { return this.push.drop(e); }
  pushTest(e) { return this.push.test(e, pushKey(this.env)); }
  async alarm() {
    if (await this.push.alarm(() => this.rows(), pushKey(this.env))) return;
    return this.list.alarm((l) => this.env.LISTS.get(this.env.LISTS.idFromName(l)).alive());
  }
}

const priceFile = (env) => () => env.ASSETS.fetch('https://gaohoon.com/data/my.json');
export default {
  // วันละครั้ง (wrangler.toml [triggers]): ราคาเก่ากว่าวันทำการล่าสุด = เขียน log ให้เห็น ไม่ส่งข้อความหาใคร
  async scheduled(event, env) {
    const h = await checkPrices(priceFile(env), event.scheduledTime);
    if (!h.ok) console.error(JSON.stringify({ event: 'price-data-late', ...h }));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    // คีย์ของเพดานทุกด่าน = หนึ่งเครือข่าย (IPv6 ใช้ /64 เพราะบ้านเดียวเปลี่ยนเลขท้ายเองได้ไม่จำกัด)
    const ip = ipKey(request.headers.get('CF-Connecting-IP'));
    // ที่อยู่เดิมเสิร์ฟหน้าเว็บอย่างเดียว (สคริปต์ในหน้าส่งต่อมาโดเมนหลัก) · API ที่นั่นไม่มี edge cache จึงยิงให้โควตาอ่านของทั้งเว็บหมดได้ · พรีวิว (<ชื่อ>-stock-ai...) ไม่โดน
    if (url.hostname === OLD_HOST && p.startsWith('/api/')) return json({ error: 'not found' }, { status: 404 });

    // Google Search Console — ไฟล์ยืนยันความเป็นเจ้าของเว็บ ต้องเสิร์ฟที่ราก /<ชื่อไฟล์> ตรง ๆ
    //   (วางใน static/ ไม่ได้ เพราะจะไปอยู่ /static/... · วางใน dist ราก gate จะจับเป็น "รายงาน")
    //   เนื้อหา = บรรทัดเดียวมาตรฐานของ Google: "google-site-verification: <ชื่อไฟล์>"
    if (p === '/googlec5cce354d9886fae.html') {
      return new Response('google-site-verification: googlec5cce354d9886fae.html', {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' },
      });
    }

    // ไม่ใช่ API → เสิร์ฟ static (ไฟล์ส่วนใหญ่ถูก edge cache ตัดไปก่อนไม่ถึง Worker อยู่แล้ว)
    if (!p.startsWith('/api/')) {
      const res = await env.ASSETS.fetch(request);
      if (res.status !== 404 || !['GET', 'HEAD'].includes(request.method)) return res;
      const old = /^\/tools\/([a-z]+)\/?$/.exec(p), now = old && Object.hasOwn(MOVED_TOOLS, old[1]) && MOVED_TOOLS[old[1]];
      if (now) { const to = new URL('/tools/' + now, url); to.search = '?from=' + old[1] + (url.search ? '&' + url.search.slice(1) : ''); return Response.redirect(to.toString(), 301); }
      // พิมพ์ชื่อหุ้นตัวเล็ก (/bbl) → หน้าจริง · ไม่พบ = หน้าบอกทางกลับ แทนหน้าว่าง
      const up = p.slice(1).toUpperCase();
      if (up !== p.slice(1) && SYM_RE.test(up) && (await knownSymbols(env, url)).has(up)) return Response.redirect(new URL('/' + up, url).toString(), 301);
      return new Response(NOT_FOUND, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
        // _headers applies to static files only, so the Worker's own page repeats them.
        'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'strict-origin-when-cross-origin', 'content-security-policy': "base-uri 'self'; object-src 'none'; frame-ancestors 'self'" } });
    }

    // GET /api/health — วันที่ของราคาบนเว็บเทียบกับวันทำการล่าสุด (src/health.js) · ข้อมูลสาธารณะเท่านั้น
    if (p === '/api/health') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, { status: 405 });
      const key = new Request(new URL('/api/health', url).toString()), hit = await caches.default.match(key); if (hit) return hit;
      const res = json(await checkPrices(priceFile(env)), { cache: `public, max-age=60, s-maxage=${HEALTH_CACHE}` });
      ctx.waitUntil(caches.default.put(key, res.clone())); return res;
    }

    // GET /api/ohlc/<SYM>?cur=USD|THB&tf=D|H — proxy Yahoo สำหรับกราฟ TA (docs/ta-chart.md)
    //   tf=D (default) = 3y/1d (warm-up EMA200) · tf=H = 1y/1h (TF 1H/4H — client resample 4H เอง)
    // ล้มเหลวฝั่งเรา/Yahoo → client fallback ไปกราฟ SVG เดิมเสมอ (สัญญา C3/C4 ใน spec)
    const mOhlc = p.match(/^\/api\/ohlc\/([^/]+)$/);
    if (request.method === 'GET' && mOhlc) {
      const v = await validSym(mOhlc[1], env, url);
      if (v.err) return v.err;
      const mk = (await knownSymbols(env, url)).get(v.sym), cur = (mk ? mk === 'TH' : url.searchParams.get('cur') === 'THB') ? 'THB' : 'USD'; // ตลาดจากรายชื่อของเรา · cur ใช้เฉพาะตอนอ่านรายชื่อไม่ได้
      const tf = url.searchParams.get('tf') === 'H' ? 'H' : 'D';
      const range = tf === 'H' ? 'range=1y&interval=1h' : 'range=3y&interval=1d';

      // cache key คงที่ต่อ (symbol, cur, tf) — ไม่อิง header ผู้ใช้
      const cacheKey = new Request(new URL(`/api/ohlc/${v.sym}?cur=${cur}&tf=${tf}`, url).toString());
      const cache = caches.default;
      const hit = await cache.match(cacheKey);
      if (hit) return hit;

      // cache miss เท่านั้นที่กินโควตา limiter — hit จาก edge ไม่ต้องผ่าน gate นี้
      const { success } = await env.OHLC_LIMITER.limit({ key: ip });
      if (!success) return json({ error: 'rate limited' }, { status: 429 });

      try {
        const y = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(toYahoo(v.sym, cur))}?${range}`,
          { headers: { 'User-Agent': 'Mozilla/5.0 (stock-ai chart)' }, signal: AbortSignal.timeout(8000) }
        );
        if (!y.ok) throw new Error('yahoo ' + y.status);
        const body = { ...transformChart(await y.json()), sym: v.sym };
        const res = json(body, { cache: `public, max-age=3600, s-maxage=${OHLC_CACHE_TTL}` });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (e) {
        // Yahoo ล่ม → ไม่มีอะไรเสิร์ฟ (edge cache หมดแล้ว) → 503 ให้ client อยู่กับ SVG เดิม
        return down(ctx, cacheKey);
      }
    }

    // GET /api/hist/<SYM|~ASSET> — ราคาปิดรายสัปดาห์ตั้งแต่เข้าตลาด + ปันผล สำหรับหน้า /tools/*
    const mHist = p.match(/^\/api\/hist\/([^/]+)$/);
    if (request.method === 'GET' && mHist) {
      let id;
      try { id = decodeURIComponent(mHist[1]).toUpperCase(); } catch { return json({ error: 'bad symbol' }, { status: 400 }); }
      let market = null;
      if (id[0] !== '~') {
        const v = await validSym(mHist[1], env, url);
        if (v.err) return v.err;
        market = (await knownSymbols(env, url)).get(v.sym);
        if (!market) return json({ error: 'symbol list unavailable' }, { status: 503 }); // ไม่รู้ตลาด = เลือก ticker ไม่ได้ ห้ามเดา
      }
      const ticker = histTicker(id, market);
      if (!ticker) return json({ error: 'unknown symbol' }, { status: 404 });
      const cacheKey = new Request(new URL(`/api/hist/${encodeURIComponent(id)}`, url).toString());
      const cache = caches.default;
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
      const { success } = await env.HIST_LIMITER.limit({ key: ip });
      if (!success) return json({ error: 'rate limited' }, { status: 429 });
      try {
        const y = await fetch(histUrl(ticker, Math.floor(Date.now() / 1000)), { headers: { 'User-Agent': 'Mozilla/5.0 (stock-ai chart)' }, signal: AbortSignal.timeout(8000) });
        if (!y.ok) throw new Error('yahoo ' + y.status);
        const res = json({ id, ...transformHist(await y.json()) }, { cache: `public, max-age=3600, s-maxage=${HIST_CACHE_TTL}` });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (e) {
        return down(ctx, cacheKey);
      }
    }

    // /api/list — รายชื่อหุ้นของผู้ใช้ ซิงก์ด้วยรหัส (header x-list-token · ห้ามรับรหัสทาง URL)
    // /api/pass — รหัส sync ที่ล็อกด้วย Passkey (_template/my-pass.js)
    if (p === '/api/list' || p === '/api/pass') {
      const key = ip, at = (name) => env.LISTS.get(env.LISTS.idFromName(name));
      try {
        if (p === '/api/pass') return await handlePass(request, { json, at, trusted: ours(request, url), limit: async () => (await env.LIST_LIMITER.limit({ key })).success });
        return await handleList(request, {
          json, at, trusted: ours(request, url),
          open: async (code) => env.LISTS.get(env.LISTS.idFromName(await nameOf(code))),
          limit: async () => (await env.LIST_LIMITER.limit({ key })).success,
          takeNew: (pass) => env.LISTS.get(env.LISTS.idFromName('quota')).take(key, pass),
          limitNew: async () => (await env.LIST_NEW_LIMITER.limit({ key })).success,
        });
      } catch {
        return json({ error: 'do' }, { status: 500 });
      }
    }

    // /api/push — แจ้งเตือนเมื่อราคาปิดถึงที่ตั้งไว้ (src/push.js)
    if (p === '/api/push') {
      const key = ip, st = env.LISTS.get(env.LISTS.idFromName('push'));
      try {
        return await handlePush(request, {
          json, jwk: pushKey(env), trusted: ours(request, url), takeNew: () => env.LISTS.get(env.LISTS.idFromName('quota')).take(key, 'push'), store: { put: (d, w, n) => st.pushPut(d, w, n), drop: (e) => st.pushDrop(e), test: (e) => st.pushTest(e) },
          limit: async () => (await env.LIST_LIMITER.limit({ key })).success, limitNew: async () => (await env.LIST_NEW_LIMITER.limit({ key })).success,
        });
      } catch {
        return json({ error: 'do' }, { status: 500 });
      }
    }

    // DO เดียวทั้งระบบ (สร้าง stub ตอนนี้ ราคาถูก ยังไม่มี I/O จนกว่าจะเรียกเมธอด)
    const stub = env.COUNTERS.get(env.COUNTERS.idFromName('global'));

    // ---- เสียงผู้อ่าน: โหวตราคา + ขอหุ้น (src/voice.js) ----
    if (p === '/api/ask' || p.startsWith('/api/price-vote/')) {
      const cacheKey = new Request(new URL('/api/ask', url).toString());
      try {
        return await handleVoice(request, url, {
          json, store: stub, known: await knownSymbols(env, url), sym: (raw) => validSym(raw, env, url), trusted: countable(request, url), ip, budget: () => doBudget(ip),
          cache: { match: () => caches.default.match(cacheKey), put: (r) => caches.default.put(cacheKey, r) }, later: (x) => ctx.waitUntil(x),
          lookup: async (t) => {
            const y = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?range=5d&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0 (stock-ai chart)' }, signal: AbortSignal.timeout(8000) });
            if (!y.ok && y.status !== 404) throw new Error('yahoo ' + y.status); // 404 = ไม่มีชื่อนี้ (ตอบเป็น JSON เหมือนกัน)
            return y.json();
          },
        });
      } catch {
        return json({ error: 'unavailable' }, { status: 503 });
      }
    }

    // ---- batch: ยอดวิว + likes ทุกตัว (หน้า index) — read-only + แคช 10 นาทีที่ edge (หนึ่งครั้งที่พลาดแคช = อ่านทั้งตาราง ~1,500 แถว) ----
    if (p === '/api/views' && request.method === 'GET') {
      const cache = caches.default;
      // cache key คงที่ — query string มั่ว ๆ ต้องไม่ทำให้หลุด cache
      const cacheKey = new Request(new URL('/api/views', url).toString());
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
      // cache miss เท่านั้นที่กินโควตา — all() สแกนทั้งตาราง แพงกว่า getOne()
      if (!doBudget(ip)) return json({ error: 'rate_limited' }, { status: 429 });
      let map;
      try {
        // จำในหน่วยความจำของ isolate ด้วย: ที่อยู่ที่ Cache API ไม่ทำงาน (พรีวิว) ก็ไม่อ่านทั้งตารางทุกคำขอ
        if (ALL && Date.now() - ALL.at < 60000) map = ALL.map; else { map = await stub.all(); ALL = { map, at: Date.now() }; }
      } catch {
        return json({ error: 'do' }, { status: 500 });
      }
      const res = json(map, { cache: 'public, max-age=60, s-maxage=600' });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }

    // ---- โหวต: /api/vote/<SYM>?to= ----
    const mv = p.match(/^\/api\/vote\/([^/]+)$/);
    if (mv) {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, { status: 405 });
      const { sym, err } = await validSym(mv[1], env, url);
      if (err) return err;
      // rate limit (edge, per-colo) — ด่านกัน spam ก่อนใช้โควต้า DO; ความเป๊ะของยอดมาจาก DO แล้ว
      // เพดานรวมทุกหุ้นมาก่อน (sync ไม่มี I/O) — คีย์ของ VOTE_LIMITER แยกรายหุ้น จึงกันการไล่ยิงทีละ symbol ไม่ได้
      if (!doBudget(ip)) return json({ error: 'rate_limited' }, { status: 429 });
      const { success } = await env.VOTE_LIMITER.limit({ key: `${ip}:${sym}` });
      if (!success) return json({ error: 'rate_limited' }, { status: 429 });
      const to = url.searchParams.get('to') || 'none', id = voteId(request);
      if (!VOTES.has(to) || !id) return json({ error: 'bad vote' }, { status: 400 });
      try {
        // กันบอต/vote stuffing: นับเฉพาะโหวตจากหน้าเว็บเราเอง — อื่น ๆ คืนค่าปัจจุบันแต่ไม่เปลี่ยน
        if (!countable(request, url)) {
          const cur = await stub.getOne(sym);
          return json({ symbol: sym, likes: cur.likes, dislikes: cur.dislikes });
        }
        const d = await stub.cast(sym, to, id, ip);
        if (d.limit) return json({ error: 'rate_limited' }, { status: 429 });
        if (d.counted) mirrorD1(env, ctx, d); // mirror เฉพาะตอนมีการเปลี่ยนจริง
        return json({ symbol: sym, likes: d.likes, dislikes: d.dislikes });
      } catch {
        return json({ error: 'do' }, { status: 500 });
      }
    }

    // ---- view รายตัว: /api/views/<SYM> ----
    const m = p.match(/^\/api\/views\/([^/]+)$/);
    if (m) {
      const { sym, err } = await validSym(m[1], env, url);
      if (err) return err;
      // เพดานรวมทุกหุ้น ครอบทั้ง GET/POST — GET เดิมไม่มีด่านเลยแต่ก็เรียก getOne() ทุกครั้ง
      if (!doBudget(ip)) return json({ error: 'rate_limited' }, { status: 429 });
      try {
        if (request.method === 'POST') {
          // rate limit (edge): 30 view-counts/60วิ ต่อ IP
          const { success } = await env.VIEW_LIMITER.limit({ key: ip });
          if (!success) return json({ error: 'rate_limited' }, { status: 429 });
          // นับเฉพาะ view จากหน้าเว็บเราเอง (กันบอต/ยิง API ตรง) — บอตได้ค่าปัจจุบันแต่ไม่ +1
          if (!countable(request, url)) {
            const cur = await stub.getOne(sym);
            return json({ symbol: sym, count: cur.count, likes: cur.likes, dislikes: cur.dislikes });
          }
          const d = await stub.view(sym, ip);
          if (d.counted) mirrorD1(env, ctx, d);
          return json({ symbol: sym, count: d.count, likes: d.likes, dislikes: d.dislikes });
        }
        if (request.method === 'GET') {
          const d = await stub.getOne(sym);
          return json({ symbol: sym, count: d.count, likes: d.likes, dislikes: d.dislikes });
        }
        return json({ error: 'method not allowed' }, { status: 405 });
      } catch {
        return json({ error: 'do' }, { status: 500 });
      }
    }

    return json({ error: 'not found' }, { status: 404 });
  },
};
