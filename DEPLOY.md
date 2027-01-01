# Deploy ขึ้น Cloudflare Workers (Static Assets + Durable Object)

เว็บนี้เป็น static site — Cloudflare ดึงโค้ดจาก GitHub → รัน `npm run build` → `wrangler deploy`
เสิร์ฟไฟล์ในโฟลเดอร์ `dist/` เป็นเว็บ static (ไฟล์ `.html` เสิร์ฟตรงจาก edge ไม่ผ่าน Worker → ฟรี/ไม่จำกัด)

มี Worker เล็ก ๆ (`src/worker.js`) + **Durable Object** (`Counters`, SQLite-backed) เป็น **source of truth**
ของยอดวิว/ไลก์ — นับเป๊ะ strongly-consistent ทั่วโลก (instance เดียว) ทำงานเฉพาะเส้นทาง `/api/*`
(ดูหัวข้อ "ระบบนับยอดวิว" ด้านล่าง) · **D1** ตาราง `views` เดิมเหลือเป็นแค่ *mirror สำรอง* ชั่วคราว

## โครงสร้างโปรเจกต์

```
stock-analysis/
├─ reports/            ← ต้นฉบับรายงาน 1 หุ้น = 1 ไฟล์ JSON (เขียนผ่าน tools/report.js เท่านั้น)
│  ├─ GOOGL.json
│  └─ ...
├─ _template/          ← โครงร่วม (v3/render.js, dashboard.css, engine.js) — build ใช้สร้างหน้า HTML
├─ build.js            ← สคริปต์ build (render รายงาน + สร้าง index + screener + เครดิตโมเดล + inject ตัวนับวิว)
├─ reports.json        ← manifest (committed — เก็บ hash/วันที่อัปเดต) ห้ามแก้มือ
├─ package.json        ← npm run build / verify
├─ wrangler.toml       ← Worker + [assets] directory = "./dist" + DO + D1 + rate limit
├─ src/worker.js       ← Worker: route /api/* → Durable Object (ตัวนับวิว/ไลก์)
├─ schema.sql · migrate-votes.sql  ← D1 (mirror สำรอง)
├─ _headers            ← HTTP headers
├─ static/             ← og.png (รูปแชร์สำรอง) · share/ (รูปแชร์ต่อหน้า — tools/share-cards.js)
├─ test/               ← quality gate (check-reports, build-test, engine-exec, skeleton-test, check-site)
├─ tools/              ← report.js, queue.js, update-prices.js ฯลฯ
├─ .githooks/pre-push  ← บล็อก push ถ้า gate ไม่ผ่าน (เปิดใช้: git config core.hooksPath .githooks)
└─ dist/               ← ผลลัพธ์ build (gitignore — Cloudflare สร้างเอง)
```

## build.js ทำอะไร

1. อ่านรายงาน `reports/<SYMBOL>.json` ทั้งหมด คำนวณ FV/MOS แล้ว render เป็น HTML (`_template/v3/render.js` + `dashboard.css` + `engine.js`)
2. ติดตามวันที่อัปเดตผ่าน `reports.json` (เนื้อหาวิเคราะห์เปลี่ยน → ประทับเวลาใหม่; เปลี่ยนแค่ราคาหรือชื่อโมเดลไม่นับ)
3. สร้างหน้า `index.html` (เรียงหุ้นที่อัปเดตล่าสุดขึ้นก่อน) — ดึง `stock-meta` ของแต่ละไฟล์ไปทำ **screener** (ปุ่มเรียง MOS/Upside/P-E/Yield/ROE + ป้าย "จุดเด่น"/มงกุฎ) + แทนเครดิตโมเดล AI ใน footer (จาก meta `ai-model`) + inject สคริปต์ตัวนับวิว/ไลก์
4. คัดลอกรายงานแบบ **flatten** ลง `dist/` (`/<SYMBOL>.html` และ `/<SYMBOL>`) + คัดลอก `_headers` + เขียน `dist/reports.json` และ `dist/symbols.json` (รายชื่อย่อที่ Worker ใช้)

> **เพิ่มหุ้นใหม่:** ทำตาม [README](README.md) หัวข้อ "เพิ่มหุ้นใหม่" — หน้า index อัปเดตเองตอน build (ปรับจำนวนหุ้น/หน้าได้ที่ `PAGE_SIZE` ใน `build.js`, ค่าเริ่มต้น 12)

## URL หลัง deploy

```
https://gaohoon.com/            → หน้ารวมรายงาน
https://gaohoon.com/GOOGL.html  → รายงาน GOOGL
https://gaohoon.com/GOOGL       → ได้เหมือนกัน (clean URL)
```

## รัน build ในเครื่อง (ทดสอบ)

```bash
npm run build      # หรือ: node build.js
npm run dev        # เปิดดูในเครื่อง (ลิงก์เป็น /<SYM> จึงต้องมีเซิร์ฟเวอร์)
```

ไม่ต้องติดตั้ง dependency ใด ๆ (ใช้แค่ Node.js ≥ 22.19)

## Quality gate ก่อน push (บังคับ)

`push → main` คือสิ่งที่ trigger ให้ Cloudflare deploy · บน Cloudflare `npm run build` จะรัน `npm run verify` ก่อน ไม่ผ่าน = ไม่ deploy → **ตรวจในเครื่องให้ผ่านก่อนเสมอ**:

```bash
npm run verify     # รายการขั้นทั้งหมดอยู่ใน docs/quality-gate.md
```

เปิด git pre-push hook (ครั้งเดียวต่อ clone) ให้บล็อก `git push` อัตโนมัติถ้า gate ไม่ผ่าน:

```bash
git config core.hooksPath .githooks   # .githooks/pre-push รันชุดเดียวกับ npm run verify
```

> มี error = ห้าม push · รายละเอียด gate ดู `CLAUDE.md` ข้อ 8 · gate ตรวจเฉพาะ static — Worker/DO ต้องทดสอบผ่าน `wrangler dev`

---

## ตั้งค่าบน Cloudflare (UI ใหม่ — ใช้ Workers)

### 1. ลบโปรเจกต์เดิมที่พังก่อน (กันชื่อชนกัน)

**Workers & Pages** → คลิกโปรเจกต์ `stock-analysis` → **Settings** → ล่างสุด → **Delete**
(ลบให้หมดทุกตัวที่ชื่อ `stock-analysis`)

### 2. สร้าง Worker จาก GitHub

**Workers & Pages → Create → Workers → Import a repository** (หรือ "Deploy from Git")
→ เลือก repo `iam1412/stock-analysis`

### 3. ตั้งค่า build

| ช่อง | ค่า |
|------|-----|
| **Build command** | `npm run build` |
| **Deploy command** | `npx wrangler deploy` |
| **Branch** | `main` |

`wrangler.toml` มี `[assets] directory = "./dist"` อยู่แล้ว → `wrangler deploy` จะอัปโหลดไฟล์ใน `dist/` เป็นเว็บ static อัตโนมัติ

### 4. กด Save and Deploy

หลังจากนี้ทุกครั้งที่ push ขึ้น `main` → Cloudflare build & deploy ใหม่อัตโนมัติ

---

### Deploy ตรงจากเครื่อง (สำรอง)

```bash
npm install -g wrangler
wrangler login
npm run build
wrangler deploy        # อ่าน [assets] จาก wrangler.toml
```

ผูก custom domain ได้ที่ **Worker → Settings → Domains & Routes**

---

## ระบบนับยอดวิว + Like/Dislike (Worker + Durable Object)

แสดงยอดเข้าชม + 👍/👎 ในแต่ละหน้า report (footer) และต่อการ์ดในหน้า index (👁 + 👍 + 👎)

**สถาปัตยกรรม** (ดู `src/worker.js`):
- ไฟล์ `.html` ยังเสิร์ฟตรงจาก edge cache — Worker ไม่ถูกเรียก (`run_worker_first=false`)
- มีเฉพาะ `/api/*` ที่เรียก Worker → ส่งต่อให้ **Durable Object `Counters` instance เดียว** (`idFromName('global')`)
  ทุก isolate/colo ชี้มาที่เดียวกัน → single-threaded SQLite → **นับเป๊ะ ไม่มี per-colo divergence**:
  - `POST /api/views/<SYM>` → +1 view, คืน `{count, likes, dislikes}` (report เปิดครั้งแรกของ session)
  - `GET  /api/views/<SYM>` → อ่าน `{count, likes, dislikes}`
  - `GET  /api/views` → batch ทุกตัว `{SYM:{c,l,d}}` (index ยิงครั้งเดียว/โหลด — แคช edge 10 นาที; cache miss = 1 RPC `all()`)
  - `GET  /api/health` → `{ok, data, expected, late}` วันที่ของราคาบนเว็บเทียบกับวันทำการล่าสุด (`src/health.js`) · cron `30 7 * * *` ตรวจเรื่องเดียวกันวันละครั้ง ถ้าเก่าเขียน `console.error` ชื่อ `price-data-late` (ดูใน Cloudflare Logs ไม่ส่งข้อความหาใคร)
  - `POST /api/vote/<SYM>?to=` → โหวต (to ∈ none|like|dislike) พร้อม header `x-vote-id`; **เซิร์ฟเวอร์จำโหวตเดิมเอง** (`docs/counters.md`)
- กันนับวิวซ้ำด้วย `sessionStorage` · กันโหวตซ้ำด้วย `localStorage` (toggle/สลับได้) · กัน symbol ขยะด้วย whitelist จาก `/reports.json`
- **rate limit** (binding `VOTE_LIMITER` 5/60วิ, `VIEW_LIMITER` 30/60วิ) ยังอยู่ที่ขอบ — เป็นด่านกัน spam ก่อนใช้โควต้า DO
  (ความ "ไม่เป๊ะ per-colo" ของมันไม่กระทบยอดอีกต่อไป เพราะตัวนับจริงอยู่ใน DO ที่ double-count ไม่ได้)
- **กันบอต** (`countable()`): นับ view/vote เฉพาะคำขอที่มาจากหน้าเว็บเราเอง (`Origin`/`Sec-Fetch-Site: same-origin`) + UA ไม่ใช่บอต
  → บอต/การยิง API ตรง (curl, headless, crawler) ได้ค่าปัจจุบันแต่ไม่ถูกนับ · ชั้นแรกคือ JS-required (บอตไม่รัน JS ไม่ยิง POST)
- **เริ่มนับใหม่จาก 0** — ไม่ migrate เลขเก่า; DO เป็น source of truth ตั้งแต่ deploy แรก
- **D1 = mirror สำรอง**: ทุก view/vote เขียน D1 แบบ best-effort (`waitUntil`) ไม่อ่านกลับบน hot path —
  เก็บไว้เป็น backup เฉย ๆ (ไม่ต้อง setup) · จะถอดทิ้งทีหลังก็ได้ (ดู "ถอด D1" ท้ายหัวข้อ)

**Deploy ครั้งเดียว (ต้องใช้บัญชี Cloudflare) — แค่ deploy จบ ไม่ต้องตั้ง secret/seed:**

```bash
npx wrangler login
npx wrangler deploy   # [[migrations]] new_sqlite_classes=["Counters"] จะสร้าง DO class ให้เอง (SQLite, ฟรี)
                      # เริ่มนับจาก 0 ทันที — view/like/dislike ทำงานครบ
```

> ⚠️ migration ต้องเป็น **`new_sqlite_classes`** (ไม่ใช่ `new_classes`) — KV backend แบบเก่าเป็น **paid-only**;
> มีแต่ SQLite-backed DO ที่สร้างได้บน Free plan · deploy ครั้งแรกสร้าง class เอง ไม่ต้องรันคำสั่งแยก
> (push ขึ้น GitHub → Workers Builds รัน `wrangler deploy` ให้เองอยู่แล้ว ไม่ต้องรันมือ)

**ทดสอบในเครื่อง:**

```bash
npm run build
npx wrangler dev          # workerd จริง + SQLite DO local → เปิด http://localhost:8787/GOOGL เห็นตัวนับเด้ง
# ยิง: curl -X POST localhost:8787/api/views/GOOGL ; curl localhost:8787/api/views
```

**โควต้า Free plan (เหลือเฟือ — ใช้ ~1–4%):** DO ~100,000 req/วัน · เขียน ~100,000 แถว/วัน (1 แถว/การเขียน ไม่มี amplification) ·
อ่าน ~5M แถว/วัน · storage 5GB · compute ~13,000 GB-s/วัน — เงื่อนไขเดียวที่ต้องรักษา = **อย่าถอด edge cache 10 นาที ออกจาก `GET /api/views`** (หนึ่งครั้งที่พลาดแคช = ~1,500 แถว)
(ไฟล์ static ไม่นับโควต้า) · `npm run verify` ตรวจเฉพาะ static — ตัว Worker/DO ทดสอบผ่าน `wrangler dev`

**ถอด D1 (ออปชัน — ทำเมื่อไม่อยากเก็บ backup แล้ว):** ลบโค้ด `mirrorD1()` + การเรียกใน `src/worker.js`,
ลบบล็อก `[[d1_databases]]` ใน `wrangler.toml`, ลบ `schema.sql`/`migrate-votes.sql` + สคริปต์ `d1:*` ใน `package.json`
แล้วค่อยลบ D1 database ใน dashboard — หลังจากนั้น DO เป็นที่เก็บข้อมูลที่เดียวล้วน ๆ
