# ระบบนับยอดวิว + Like/Dislike (Worker + Durable Object)

> โครงสร้าง infra — ไม่ใช้ตอนวิเคราะห์หุ้นปกติ · รายละเอียด deploy อยู่ใน `DEPLOY.md`
> `CLAUDE.md §10` มีแค่ pointer มาที่นี่

นับ/แสดงยอดเข้าชม + 👍/👎 — หน้ารายงานนับวิวแต่ไม่แสดงยอดและไม่มีปุ่ม 👍 👎 (2 ม.ค. 70) · API เดิมยังอยู่

- **โครงสร้าง:** เว็บยังเป็น static (ไฟล์ `.html` เสิร์ฟตรงจาก edge ไม่ผ่าน Worker) มี Worker เล็ก ๆ `src/worker.js`
  ส่งต่อ `/api/*` ให้ **Durable Object `Counters` instance เดียว** (`env.COUNTERS.idFromName('global')`, SQLite-backed)
  = **source of truth** นับเป๊ะ strongly-consistent ทั่วโลก (single-threaded → ไม่มี per-colo divergence / lost update)
  - `POST /api/views/<SYM>` = +1 view · `GET …/<SYM>` = อ่าน {count,likes,dislikes} · `GET /api/views` = batch `{SYM:{c,l,d}}` (แคช edge 10 นาที + จำใน isolate 1 นาที; cache miss = 1 RPC `all()` อ่านทั้งตาราง ~1,500 แถว · API ตอบ 404 บน `stock-ai.dotent.workers.dev` เพราะที่นั่นแคชไม่ทำงาน → page size ไม่กระทบ API)
  - `POST /api/vote/<SYM>?to=` = โหวต (none|like|dislike) · header `x-vote-id` (เลขสุ่มของเบราว์เซอร์ `tools/vote-id.js`) · โหวตเดิมเซิร์ฟเวอร์จำเอง client บอกไม่ได้
- **กันปั่นยอด (`src/guard.js`)** ใช้กับวิว ไลก์ โหวตราคา และคำขอหุ้น เทสด้วย `test/guard-test.js`
  - `ballots` หนึ่งใบต่อ (ชนิด, หุ้น, เลขสุ่ม) เก็บเป็น hash · ยกเลิกหรือเปลี่ยนได้เฉพาะใบของตัวเอง · โหวตที่กดก่อน 2 ม.ค. 2570 ไม่มีใบ จึงลบออกจากยอดไม่ได้
  - `guard_ip` จำนวนต่อ IP (hash + เกลือประจำวัน) ต่อวัน: วิวหุ้นละ `VIEW_SYM` รวม `VIEW_IP` · โหวตใบใหม่เรื่องละ `BALLOT_SYM` รวม `BALLOT_IP` · ลบทั้งตารางเมื่อจบวันด้วย alarm
  - ครบโควตาวิวแล้ว API ยังตอบยอดปัจจุบัน (200) แต่ไม่เขียนอะไร · กันหลาย IP พร้อมกันไม่ได้ทั้งหมด มีแค่เพดานรวม `VIEW_DAY`
- **เสียงผู้อ่าน (`src/voice.js`)** อยู่ใน object เดียวกัน คนละตาราง เทสด้วย `test/voice-test.js`
  - `price_votes` ยอดโหวตถูก/พอดี/แพง แยกตามเดือน แสดงรวม `WINDOW` เดือนล่าสุด · `asks` หุ้นที่มีคนขอ ไม่เกิน `MAX_ASK` ตัว ไม่มีใครขอเพิ่ม 180 วันลบ · ตัวที่มีรายงานแล้วไม่แสดง
  - `/api/price-vote/<SYM>` และ `/api/ask` · ขอตัวใหม่ตรวจชื่อกับ Yahoo ก่อน (รับเฉพาะหุ้นใน SET/mai และตลาดหลักของสหรัฐ) · การตรวจชื่อกับ Yahoo จำกัดต่อ IP ต่อวันด้วยตัวนับในหน่วยความจำ
  - เบราว์เซอร์ดึงยอดโหวตเฉพาะคนที่โหวตแล้ว เพื่อไม่เพิ่มคำขอทุกครั้งที่เปิดรายงาน
- **เริ่มนับใหม่จาก 0** — ไม่ migrate เลขเก่า; DO เป็น source of truth ตั้งแต่ deploy แรก (DO SQL ใช้ placeholder `?` ธรรมดา รองรับ workerd ชัวร์)
- **D1 = mirror สำรอง:** เขียน best-effort (`waitUntil`) ไม่อ่านบน hot path — `mirrorD1()` ใน worker · เก็บเป็น backup เฉย ๆ (ไม่ต้อง setup) ถอดทิ้งทีหลังก็ได้ (ดู DEPLOY.md "ถอด D1")
- **rate limit:** binding `VOTE_LIMITER`/`VIEW_LIMITER` ที่ขอบ (กัน spam ก่อนใช้โควต้า DO) — ความไม่เป๊ะ per-colo ไม่กระทบยอดแล้ว เพราะตัวนับจริงอยู่ใน DO
- **กันบอต (`countable()` ใน worker):** view/vote นับเฉพาะคำขอ "จากหน้าเว็บเราเอง" (`Origin`/`Sec-Fetch-Site: same-origin`) + UA ไม่เข้าข่ายบอต (`BOT_RE`, รวม HeadlessChrome/curl/python ฯลฯ) — บอตได้ค่าปัจจุบัน (200) แต่ไม่ +1 · ชั้นแรกคือดีไซน์ JS-required (บอตไม่รัน JS ไม่ยิง POST อยู่แล้ว) · ระดับ Cloudflare Bot Management ต้องมี zone/แพ็กเสียเงิน
- **กันซ้ำ:** view = `sessionStorage` · vote = `localStorage` จำปุ่มที่กด ส่วนยอดใช้ใบโหวตฝั่งเซิร์ฟเวอร์ · symbol = whitelist จาก `/reports.json`
- **inject ตอน build เฉพาะใน `dist/`** (เหมือน footer ติดต่อ) — `reports/<SYMBOL>.html` ต้นฉบับไม่ต้องแก้ · route/JSON เหมือนเดิม สคริปต์ที่ inject ไม่ต้องแก้
- **ผ่าน quality gate:** inline `<script>` + `fetch()` same-origin (ห้าม `<script src>`) · ทุก `getElementById` มี element รองรับ · ไม่มี top-level await
- **deploy ครั้งเดียว (บัญชี Cloudflare):** แค่ `wrangler deploy` (push → Workers Builds รันให้เอง) — `[[migrations]] new_sqlite_classes` สร้าง DO class ให้ เริ่มนับจาก 0 ไม่ต้องตั้ง secret/seed
  - ⚠️ migration ต้องเป็น **`new_sqlite_classes`** (ไม่ใช่ `new_classes`) — KV backend เก่าเป็น paid-only; SQLite-backed DO เท่านั้นที่ฟรี
- **ขอบเขต gate:** `npm run verify` ตรวจเฉพาะ static — Worker/DO ทดสอบผ่าน `wrangler dev` (ดู `DEPLOY.md`)
- ปรับจำนวนหุ้น/หน้า (pagination) ที่ `PAGE_SIZE` ใน `build.js` (ค่าเริ่มต้น 12)
