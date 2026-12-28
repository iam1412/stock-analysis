# 📊 Stock Analysis

เว็บรวม **รายงานวิเคราะห์หุ้นไทยและสหรัฐฯ** ที่ [gaohoon.com](https://gaohoon.com/) แต่ละใบบอกมูลค่าเหมาะสม (Fair Value) ส่วนเผื่อความปลอดภัย (MOS) จุดเข้าซื้อ และผลตอบแทนคาดการณ์ 3 ปี

- **ต้นฉบับ 1 หุ้น = 1 ไฟล์ JSON** (`reports/<SYMBOL>.json`) เก็บข้อเท็จจริง สมมติฐาน และข้อความ ส่วน FV, MOS, P/E และตัวเลขที่ผูกกับราคา `build` คำนวณให้ทั้งหมด
- **หน้าแรก** ค้นหา กรองตลาดและธีม เรียงตาม MOS · P/E · Yield · ROE · Upside ได้ในเบราว์เซอร์ พร้อมป้ายจุดเด่นรายหุ้น
- **กราฟแท่งเทียน** พร้อม EMA, RSI และเส้นมูลค่า
- **ราคาอัปเดตเองทุกวัน** ด้วยสคริปต์ที่ไม่ใช้ AI
- **บทวิเคราะห์อัปเดตผ่านคิว** โค้ดเตรียมตัวเลขและตรวจผล AI ทำเฉพาะส่วนที่ต้องใช้ดุลพินิจ เพื่อลด Token
- **ยอดเข้าชมและโหวต** นับด้วย Cloudflare Durable Object ตัวเดียวทั้งเว็บ

> ⚠️ ข้อมูลทั้งหมดเพื่อการศึกษาเท่านั้น **ไม่ใช่คำแนะนำการลงทุน**

| หน้า | ที่อยู่ |
|---|---|
| หน้ารวม | `https://gaohoon.com/` |
| รายงานรายหุ้น | `https://gaohoon.com/GOOGL` หรือ `/GOOGL.html` |
| รายชื่อหุ้นทั้งหมด (JSON) | [`/reports.json`](reports.json) |

## 🚦 เริ่มใช้งานเร็ว

ต้องมี Node ≥ 20.19 งาน build และ test ไม่ต้องติดตั้ง dependency

```bash
npm run build            # สร้างเว็บลง dist/ (โฟลเดอร์นี้ห้ามแก้มือ)
open dist/index.html     # ดูหน้า static (ตัวนับ = 0 และกราฟเป็นแบบ SVG เพราะ /api/* ไม่ทำงาน)
npm install && npm run dev   # wrangler dev ใช้เมื่อต้องทดสอบตัวนับ โหวต หรือกราฟแท่งเทียน
npm run verify           # ★ ชุดตรวจครบ ต้องผ่านก่อน push
git config core.hooksPath .githooks   # เปิด pre-push hook ครั้งเดียวต่อ clone
```

## 📁 โครงสร้าง

จัดกลุ่มตามหน้าที่ ไม่ใช่รายชื่อครบทุกไฟล์

```
# ── ข้อมูล ──
reports/<SYMBOL>.json   # ★ ต้นฉบับรายงาน (v3) เขียนผ่าน tools/report.js คิว หรือ cron เท่านั้น มีลายเซ็น _sig ห้ามแก้มือ
reports.json            # รายชื่อและวันที่อัปเดต build เขียนเอง ห้ามแก้มือ
price-flags.json        # คิวหุ้นที่ราคาขยับแรงหรือข้อมูลน่าสงสัย · price-refresh-state.json = รอบราคาที่ตรวจแล้ว
deals.json              # หุ้นที่มีดีลซื้อกิจการค้างอยู่ หน้าเว็บแสดงป้ายดีลแทน MOS จนกว่าจะลบรายการ
tags.json               # ธีมของแต่ละหุ้น เขียนผ่าน tools/tag-apply.js เท่านั้น · tags-vocab.json = คำที่ใช้ได้

# ── หน้าเว็บ ──
build.js                # อ่าน reports/ → หน้า HTML + index + reports.json ลง dist/
_template/              # v3/render.js · dashboard.css · engine.js · ta-engine.js + ta-chart.js · vendor/ (lightweight-charts)
                        #   skeleton-{th,us}.html = โครงรุ่นเก่า (v2) ที่ชุดทดสอบยังใช้
fonts/ static/          # Sarabun + IBM Plex Mono / รูปตอนแชร์ลิงก์
src/worker.js ohlc.js   # /api/* ตัวนับ โหวต และข้อมูลกราฟ
wrangler.toml _headers schema.sql   # ตั้งค่า Cloudflare / HTTP headers / ตาราง D1 สำรอง

# ── เครื่องมือ ──
tools/report.js         # สร้างและแก้รายงาน: init · export · save · show · diff
tools/v3/               # สคีมา การคำนวณ FV/MOS และตัวตรวจข้อความของใบ v3
tools/queue.js queue/   # คิววิเคราะห์: preflight · prep · news · fast · full · postcheck · ship · status
tools/prep-stock.js     # ดึงราคา/งบและเทียบ 2 แหล่ง · fetch-facts.js · fetch-fundamentals.js · median-multiples.js
tools/update-prices.js  # อัปเดตราคา · price-sessions.js (ปฏิทินตลาด) · ship-price-cron.sh (ขั้นตอนของ cron)
tools/dead-ticker-canary.js   # หาหุ้นที่ถูกเพิกถอนหรือเปลี่ยนชื่อ · symbol-map.json = ชื่อใหม่ที่ประกาศแล้ว
tools/pick-brand.js     # สีประจำหุ้น → seeds.json
tools/gen-docs.js       # เติมตัวเลขในเอกสารจากโค้ด (ช่วงที่มี marker gen:)

# ── ตรวจสอบและเอกสาร ──
test/  .githooks/pre-push  .github/workflows/
CLAUDE.md               # กฎสำหรับ AI ที่ทำงานในรีโป · .claude/skills/ = ขั้นตอนวิเคราะห์ฉบับเต็ม
docs/  DESIGN.md  DEPLOY.md
.queue/  .work/         # ไฟล์ทำงานในเครื่อง ไม่ขึ้น git
```

## 🏗️ สถาปัตยกรรมระบบ

หน้าเว็บเป็น **static** (เสิร์ฟตรงจาก edge — ฟรี/ไม่จำกัด) แต่มี **ตัวนับยอดวิว + 👍/👎 แบบ real-time**
ที่นับ **เป๊ะระดับโลก** ด้วยของใหม่ของ Cloudflare: **Durable Objects (SQLite-backed)**

```mermaid
flowchart TD
    U(["👤 ผู้ใช้ / เบราว์เซอร์"])
    U -->|"GET /SYMBOL.html"| CACHE["⚡ Edge Cache — ไฟล์ static<br/>ฟรี/ไม่จำกัด · ไม่เรียก Worker"]
    U -->|"/api/views · /api/vote · /api/ohlc"| W{{"🛠️ Worker · src/worker.js<br/>ตรวจ symbol + rate-limit ที่ขอบ"}}
    W ==>|"RPC → DO instance เดียว"| DO[("🏛️ Durable Object — Counters<br/>SQLite · instance เดียวทั่วโลก<br/>นับเป๊ะ strongly-consistent")]
    DO -.->|"mirror best-effort"| D1[("🗄️ D1 · ตาราง views · backup")]
    W -.->|"/api/ohlc · cache miss เท่านั้น<br/>แคชขอบ 1 ชม."| Y["📈 Yahoo Finance chart API<br/>ข้อมูลแท่งเทียนกราฟ TA"]
```

**ไอเดียหลัก:** ทุกคำขอ `/api/*` จากทั่วโลก map ไปที่ **Durable Object instance เดียวกัน** (`idFromName('global')`)
→ การนับเป็น single-threaded read-modify-write บนเครื่องเดียว → **ไม่นับซ้ำ/ไม่หล่นหาย ไม่มี per-colo divergence**
(ต่างจาก rate-limit binding ที่นับแยกแต่ละ edge แล้ว eventually-consistent)

| ชั้น | บทบาท |
|---|---|
| **Static Assets** (`dist/*.html`) | หน้าเว็บทั้งหมด — เสิร์ฟตรงจาก edge cache, Worker ไม่ถูกเรียก (ฟรี) |
| **Worker** (`src/worker.js`) | จัดการเฉพาะ `/api/*` — validate symbol (whitelist), rate-limit, ส่งต่อ DO |
| **`/api/ohlc/<SYM>`** | proxy Yahoo (3 ปี รายวัน) ให้กราฟ TA — เช็ค Cache API ก่อนเสมอ, cache miss ถึงกินโควตา (20 req/60 วิ), แคชขอบ 1 ชม. |
| **Durable Object `Counters`** | **source of truth** — SQLite ในตัว เก็บ count/likes/dislikes ทุกหุ้นในตารางเดียว |
| **D1** (`views`) | mirror สำรอง — เขียน best-effort, ไม่อ่านบน hot path |
| **Rate Limit binding** | กัน spam ที่ขอบก่อนถึง DO (ประหยัดโควต้า) |
| **กันบอต** (`countable()`) | นับเฉพาะคำขอจากหน้าเว็บเราเอง (`Origin`/`Sec-Fetch`) + UA ไม่ใช่บอต — บอต/ยิง API ตรง ไม่ถูกนับ |

**Endpoints:** `POST /api/views/<SYM>` (+1 วิว) · `GET /api/views/<SYM>` · `GET /api/views` (batch ทั้ง index, แคช edge 60 วิ) · `POST /api/vote/<SYM>?from=&to=` (server คิด delta เอง ∈ −1..1) · `GET /api/ohlc/<SYM>?cur=USD|THB&tf=D|H` (ข้อมูลแท่งเทียนกราฟ TA)

> 🆓 อยู่ใน **Cloudflare Free tier** สบาย ๆ (ใช้โควต้า DO ~1–4%) · กันนับซ้ำฝั่ง client: วิว = `sessionStorage`, โหวต = `localStorage`
> รายละเอียด deploy / ถอด D1 ดูที่ [DEPLOY.md](DEPLOY.md) · โครงสร้างระบบนับดูที่ [`docs/counters.md`](docs/counters.md)

### 📈 กราฟ TA (TradingView-style)

กราฟ SVG เดิมใน section 2 ถูกยกระดับเป็น **แท่งเทียน + volume + EMA 7/30/200 + RSI14 + เส้น FV / MOS 20% / MOS 30%**
โครงสร้างราคา (BOS · CHoCH · divergence) สรุปเป็น chips ใต้กราฟ · **toolbar โต้ตอบได้**: TF 1H/4H/D/W ·
range 1M–3Y (default 6M) · ซูม/รีเซ็ต/log scale · toggle เส้นแต่ละเส้น · บันทึกรูป PNG

- **ไม่แตะไฟล์รายงานแม้แต่ไฟล์เดียว** — `build.js` (`injectTA`) ต่อท้าย `dist/<SYM>.html` ตอน build: `window.__TA_CFG__` + `<script defer src="/assets/ta-<hash>.js">` (bundle เดียวทั้งเว็บ, immutable cache)
- **progressive enhancement** — โหลดเมื่อกราฟใกล้เข้าจอแล้ว swap ทีเดียว · พลาดเมื่อไหร่ = คงกราฟ SVG เดิม ผู้ใช้ไม่เห็นพัง
- **คำนวณ TA ฝั่ง client ทั้งหมด** (`ta-engine.js` = pure function ตรึงนิยามด้วย `test/ta-engine-test.js`) · chips สัญญาณคิดจากรายวันเสมอ ไม่แกว่งตาม TF ที่กดเล่น

> สถาปัตยกรรมเต็ม + นิยาม TA ทุกตัว + เคสทดสอบ: [`docs/ta-chart.md`](docs/ta-chart.md)

## ➕ เพิ่มหุ้นใหม่

```bash
npm run queue -- prep AAPL            # ดึงราคา งบ และตัวคูณย้อนหลัง เทียบ 2 แหล่ง (หุ้นไทยเติม --th)
                                      #   ราคาสองแหล่งต่างกัน >5% = หยุด อย่าเผยแพร่
node tools/report.js init AAPL        # สร้างร่าง .work/AAPL.json ช่องที่ต้องวิเคราะห์มีคำว่า TODO
#   เติมทุก TODO ในร่าง
node tools/pick-brand.js AAPL "#rrggbb" --auto   # สีประจำหุ้น (ข้ามได้ถ้า prep ลงสีให้แล้ว)
node tools/report.js show AAPL        # ดู FV/MOS และตัวแปรที่ใช้ในข้อความได้
node tools/report.js save AAPL        # ตรวจและบันทึก reports/AAPL.json
npm run queue -- postcheck AAPL
npm run queue -- ship AAPL --tags "slug slug"    # ตรวจครบชุด → commit → push → deploy
```

- ใช้อย่างน้อย 2 วิธีประเมินมูลค่าที่เหมาะกับธุรกิจ และห้ามตั้งตัวคูณเป้าหมายจากตัวคูณปัจจุบัน
- ตัวเลขที่ผูกกับราคาในข้อความต้องเขียนเป็นตัวแปร เช่น `{{px}}` `{{fv}}` `{{mos}}` เพื่อให้ขยับตามราคาเอง
- ขั้นตอนเต็มอยู่ใน [`stock-analyzer`](.claude/skills/stock-analyzer/SKILL.md) (STEP 5V = ใบใหม่ · 5U = ใบเดิม) และ [`docs/templates.md`](docs/templates.md)

## 🧠 อัปเดตบทวิเคราะห์ (คิวแบบประหยัด Token)

```mermaid
flowchart LR
    P["prep<br/>ดึงและเทียบข้อมูล"] --> N["news<br/>เฉพาะตัวที่ขาดข้อเท็จจริง"]
    N --> F{"fast<br/>งานตรงไปตรงมา"}
    F -->|"เข้าเกณฑ์"| C["postcheck"]
    F -->|"มีจุดเสี่ยง"| U["full<br/>โค้ดเตรียม · AI แก้เฉพาะจุด"]
    U -->|"ติดเกณฑ์มูลค่า"| A["ผู้ตรวจ AI อีก prompt<br/>+ เงื่อนไขที่โค้ดบังคับ"]
    U -->|"ผ่าน"| C
    A -->|"ผ่าน"| C
    A -->|"หลักฐานไม่พอ"| R["พักร่างไว้<br/>ใบเดิมอยู่ต่อ"]
    C --> S["ship --batch<br/>verify → commit → push"]
```

```bash
npm run queue -- preflight                     # ดึง main ล่าสุด จัดประเภทคิว และอัปเดตราคา
npm run queue -- ship --prepatch               # push ราคาที่อัปเดตก่อนเริ่มวิเคราะห์
npm run queue -- prep AAPL                     # ทีละตัว
npm run queue -- news "AAPL MSFT" --print --dir <โฟลเดอร์>   # พิมพ์โจทย์ค้นข้อมูลที่ยังขาด
NEWS_DIR=<โฟลเดอร์> npm run queue -- fast "AAPL MSFT"
npm run queue -- full "MSFT" --check --force                  # คัดก่อน ไม่เรียก AI ไม่บันทึก
NEWS_DIR=<โฟลเดอร์> npm run queue -- full "MSFT"             # เฉพาะตัวที่ fast ส่งต่อ
NEWS_DIR=<โฟลเดอร์> npm run queue -- brief "MSFT"            # สรุปใบใหม่เทียบใบเดิมในหน้าเดียว
npm run queue -- ship --batch "AAPL MSFT"
npm run queue -- status
```

**จุดที่หยุดก่อนเรียก AI (ไม่เสีย Token)**

- ไม่มีงบหรือเหตุการณ์ใหม่ (เฉพาะเมื่อไม่ใส่ `--force`)
- EPS 12 เดือนไม่ตรงงบ SEC (หุ้น US) หรือกำไร 12 เดือนไม่ตรงผลรวม 4 ไตรมาส (หุ้นไทย)
- งบคนละสกุลเงินกับราคา หรือไม่มีวิธีประเมินที่วัดได้เลย
- เคยพักไว้ด้วยข้อมูลชุดเดียวกัน และราคาขยับไม่เกิน 10% ระบบคืนเหตุผลเดิมแม้ใส่ `--force` จะรันใหม่เองเมื่องบ หลักฐาน หรือกติกาในโค้ดเปลี่ยน ถ้าต้องการบังคับ ให้ลบ `.queue/review/<SYM>.json`

**เงื่อนไขที่โค้ดบังคับ แม้ผู้ตรวจ AI บอกว่าผ่าน**

- MOS เกิน ±40% ต้องมี P/E ที่โค้ดวัดจากประวัติจริงชี้ทางเดียวกัน
- DCF ที่อัตราคิดลดห่างจากการเติบโตระยะยาวไม่ถึง 3 จุด ไม่บันทึก
- เหลือวิธีเดียวที่อิงสมมติฐานและไม่มีเบตารองรับ แล้วมูลค่าขยับเกิน 25% ไม่บันทึก
- หนี้ใน DCF ไม่นับสัญญาเช่าดำเนินงานซ้ำ และใช้อัตราคิดลดจากแหล่งที่ลงวันที่ไว้ใน `tools/queue/market-rates.json` (ตอนนี้มีเฉพาะ USD)

ร่างที่ไม่ผ่านอยู่ใน `.queue/review/<SYM>.json` พร้อมเหตุผล รายงานบนเว็บไม่เปลี่ยน · กลไกเต็ม: [`docs/orchestration.md` §4b](docs/orchestration.md) · เกณฑ์มูลค่า: [`docs/quality-gate.md`](docs/quality-gate.md)

## 🔄 ราคาอัตโนมัติทุกวัน

GitHub Actions ([`update-prices.yml`](.github/workflows/update-prices.yml)) ตั้งไว้ **04:17 น. ไทย** (21:17 UTC) และ GitHub อาจเริ่มช้ากว่านั้น

1. ใช้ปฏิทินตลาดไทยและสหรัฐฯ เลือกวันซื้อขายที่ปิดแล้ว ดึงราคาจาก Yahoo และลองซ้ำเฉพาะตัวที่ขาด
2. เขียนเฉพาะช่อง `market` ของรายงาน ส่วน MOS, P/E, ปันผล %, กราฟ และผลตอบแทนคาดการณ์คำนวณใหม่ตอน build
3. รัน `npm run verify` ครบชุดและตรวจว่าไม่มีส่วนอื่นเปลี่ยน แล้ว commit และ push เอง

**ไม่แตะ** บทวิเคราะห์ EPS มูลค่าเหมาะสม และวันที่วิเคราะห์ · หุ้นที่ราคาต่าง **>15%** · MOS พลิกเครื่องหมายเกิน ±5 จุด · สงสัยแตกพาร์ (**>25%**) หรือไม่ผ่านชุดตรวจ จะคงใบเดิมและเข้าคิว [`price-flags.json`](price-flags.json) พร้อม GitHub Issue

```bash
node tools/update-prices.js AAPL           # ดูว่าจะเปลี่ยนอะไร ไม่เขียนไฟล์
node tools/update-prices.js --write AAPL   # เขียนจริง
npm run test:prices                        # ทดสอบแบบไม่ต่อเน็ต
```

มีตัวเฝ้าแหล่งข้อมูลทุกวันจันทร์ พบปัญหาแล้วเปิด GitHub Issue: [`fundamentals-canary.yml`](.github/workflows/fundamentals-canary.yml) (09:00 น.) ตรวจว่ายังดึงงบได้ครบ และ [`dead-ticker-canary.yml`](.github/workflows/dead-ticker-canary.yml) (09:23 น.) ตรวจว่าหุ้นยังซื้อขายอยู่ เพราะ Yahoo ส่งราคาวันสุดท้ายของหุ้นที่เพิกถอนต่อไปโดยไม่แจ้ง

รายละเอียด: [`docs/price-refresh.md`](docs/price-refresh.md)

## ✅ Quality gate (ตรวจก่อนเผยแพร่)

`npm run verify` ตรวจ <!-- gen:verify-steps -->20<!-- /gen:verify-steps --> ขั้นตามลำดับนี้ — มี error เมื่อไหร่ push ไม่ได้:

<!-- gen:verify-list -->
1. **`update-prices-test`** (unit-test cron ราคา, offline): `decide` freeze/patch • `detectStaleQuotes`/`capByCohort`/`unverifiedCohorts` (ยืนยันหุ้นตายสองชั้น) • `mergeFlags` • `patchReport` • `commitBody`
2. **`dead-ticker-test`** (unit-test canary หุ้นตาย, offline): `tvBaseName`/`tvCandidates` (symbol-map + หุ้นสองคลาส) • `parseRows`/`classify` • `mergeDeadFlags` • `shouldAbort` • retry ตอน scanner สะอึก
3. **`tag-apply-test`** (unit-test CLI ที่เขียน `tags.json`, offline): `applyTags`/`renameSymbol`/`pruneMissing` แบบ all-or-nothing
4. **`queue-test`** (unit-test runbook เคลียร์คิว, offline): triage/footer-date/market/prompt/ship helpers + ลำดับขั้นใน `verify` ↔ `.githooks/pre-push` ต้องตรงกัน
5. **`docs-test`** (docs ↔ code, offline): `gen-docs.check()` ต้องว่าง • วลีที่ยกเลิกแล้วต้องไม่กลับมา • ตัวเลขที่ marker เป็นเจ้าของห้ามพิมพ์มือ • ไม่มีช่อง `_(เติม)_` ค้าง → [รายละเอียด](docs/quality-gate.md)
6. **`prep-stock-test`** (unit-test `prep-stock.js`/`fetch-fundamentals.js` + `median-multiples-test`, offline): CROSS-VERIFY verdict/exit code • EPS ตาราง↔quote • ตัวคูณมัธยฐาน → [รายละเอียด](docs/quality-gate.md)
7. **`tags-test`** (corpus check ของ `tags.json` ทั้งคลัง ไม่ใช่แค่ unit test): schema คลัง + `validateAssignment`/`matchTagQuery` + ครบทุกไฟล์ใน `reports/` · ไม่มี entry ค้าง · ไม่มี slug หลุดคลัง
8. **`report-values-test`** (unit-test schema v2 `report-data.values`, offline): `validateValues` • `derive`/`TOKENS`/`renderValues` (`{{rd:…}}`) • ศักราชวันที่ BE/CE • ตัวจัดรูปตัวเลข → [รายละเอียด](docs/quality-gate.md)
9. **`v3-test`** (unit-test v3, offline): `schema.validate`/`CARD_KEYS` • `compute.js` derive จาก fundamentals/override • `render.js` toV2Source byte-identical กับ RV/DV formatter • `cards`/`legs`/`prose`/`scale`/`io` • corpus round-trip ของ fixture จริง → [รายละเอียด](docs/quality-gate.md)
10. **`v2-path-test`** (ทาง v2 ไม่อ่าน/ไม่เขียนช่องสำเนาด้วย regex, offline): สตับตัวอ่าน v1 ของ gate + ตัวเขียนสำเนาของ cron แล้ว fixture v2 ต้องยังผ่าน • **+ `migrate-v2-test`** (ไม่ใช่การอ้างว่า regex = 0) → [รายละเอียด](docs/quality-gate.md)
11. **`check-reports`** (source ทีละไฟล์ — <!-- gen:counts -->48 error + 21 warning<!-- /gen:counts -->): โครงสร้างครบ • ตัวเลขสอดคล้องกันเอง (FV/MOS/จุดซื้อ/scenario) • `stock-meta` = เลขที่โชว์จริง • % รอบปี ↔ กราฟ ~1 ปี • WCAG AA • ความสดของราคา → [ตาราง E/W](docs/quality-gate.md)
12. **`check-v3`** (gate ของใบ v3 `reports/*.json` + fixture ใบจริง `test/fixtures/v3/*-real.json`): E50 ลายเซ็น • E51 สคีมา/compute/render • E52 ขา declared ↔ ตาราง SOTP • E17/E27/W07/W09/W18/W25 คิดจาก JSON • W30 `{{lit:}}` • W31 literal เงินค้าง • W32 |MOS| > 40% ไม่มีขานอกตระกูล (r,g) ยืนยัน • โค้ดที่เหลือผ่าน gate v2 บนหน้าที่ render (`v2:<id>`) → [รายละเอียด](docs/quality-gate.md)
13. **`self-test`** (meta-test ของ `check-reports`): ฉีด defect ลงรายงานจริงแล้วยืนยันว่า check ที่คู่กัน "ยิงจริง" — ปิดช่องที่ check เลิกแมตช์เงียบ ๆ แล้ว gate รายงานว่าสะอาด • require `fixture-lint`/`parser-lint`
14. **`ohlc-test`**: `src/ohlc.js` แปลง Yahoo JSON → payload แท่งเทียนถูกต้อง (ตัดแท่ง null, ปัดทศนิยม)
15. **`ta-engine-test`**: ตรึงนิยาม TA ด้วย fixture (`ema`/`rsi`/`findPivots`/`labelStructure`/`detectBreaks`/`detectDivergence`/`summarizeSignals`) + รัน `ta-chart.js` จริงใน mock DOM + stub LightweightCharts (เดิม syntax-check เฉย ๆ) → [ชั้น TA](docs/quality-gate.md)
16. **`build`**: expand ทุก report + `injectTA` + สร้าง index/manifest ลง `dist/` ต้องไม่พัง
17. **`build-test`** (unit-test build.js): `freshHash` • เครดิตโมเดล AI ต่อ report • `extractMetrics`/`pickHighlight`/`computeLeaders` • `injectTA` • `validateReportData` กัน render พังเงียบ → [ชั้น 1.5](docs/quality-gate.md)
18. **`engine-exec`** (รัน engine ทุกรายงานใน mock DOM): กราฟ · เข็ม gauge · เครื่องคิดเลข MOS ต้อง render จริง ไม่ throw ไม่มีพิกัด NaN/Infinity → [ชั้น 1.7](docs/quality-gate.md)
19. **`skeleton-test`**: โครงต้นแบบ TH/US เติมข้อมูลจริง (ไทย = HMPRO) แล้วต้องผ่าน gate + engine รันได้
20. **`check-site`** (หลัง build, ระดับเว็บไซต์): ทุก report อยู่ใน index/manifest ครบ • `<script>` ไม่พัง + id ครบ • footer = meta `ai-model` • การ์ด index `data-*` = `stock-meta` • external = Google Fonts เท่านั้น → [ชั้น 2](docs/quality-gate.md)
<!-- /gen:verify-list -->

```bash
npm test                 # check-reports อย่างเดียว        npm test -- BBL       # เฉพาะบางตัว
npm run test:prices      # cron ราคา (offline)             npm run test:dead     # canary หุ้นตาย (offline)
npm run test:tagapply    # CLI ที่เขียน tags.json           npm run test:queue    # runbook เคลียร์คิว
npm run test:docs        # docs ↔ code                     npm run test:prep     # prep-stock + มัธยฐานตัวคูณ
npm run test:tags        # tags.json ทั้งคลัง (corpus)      npm run test:values   # schema v2 report-data.values
npm run test:self        # meta-test ของ check-reports     npm run test:ohlc     # แปลง Yahoo OHLC
npm run test:ta          # นิยาม TA engine                 npm run test:build    # unit-test build.js
npm run test:engine      # รัน engine ใน mock DOM (-- BBL = เฉพาะตัว)  npm run test:skeleton # โครงต้นแบบ TH/US
npm run test:v3          # สคีมา/คำนวณ/render ของใบ v3      npm run check:v3      # gate ของใบ v3 ทั้งคลัง
npm run check:site       # ระดับเว็บไซต์ (build ก่อน)     node test/v2-path-test.js  # ขั้นเดียวที่ไม่มี npm script
# --- เครื่องมือ controller (ไม่ใช่เทส) ---
npm run spotcheck -- AAPL               # ตัวชี้ที่ gate ตัดสินอัตโนมัติไม่ได้ (รันคู่ npm test ก่อน commit)
npm run medians -- AAPL                 # ตัวคูณมัธยฐานย้อนหลัง (กัน "สมอตายวนกลับ")
npm run verify:cron                     # ประตูย่อยสำหรับตรวจแบบเร็วในเครื่อง
git config core.hooksPath .githooks     # เปิดใช้ pre-push hook (ครั้งเดียวต่อ clone)
```

> ⚠️ gate ตรวจ "ความสอดคล้อง + ความสด + การอ้างอิง" ได้ แต่ **ตรวจ "ความถูกต้องตามจริง" ของราคา/งบเทียบตลาดไม่ได้** — ส่วนนั้นต้อง cross-source verify ≥2 แหล่งตอนเตรียมข้อมูล + ด่านตรวจมูลค่าของคิว (หัวข้อ "อัปเดตบทวิเคราะห์")

> รายละเอียดทุกชั้น / ทุก E-code + env threshold + คำอธิบายเต็มของแต่ละขั้น: [`docs/quality-gate.md`](docs/quality-gate.md)

## 🚀 Deploy

push เข้า `main` → Cloudflare Workers Builds รัน `npm run build` ซึ่งบน Cloudflare จะรัน `npm run verify` ก่อน **ไม่ผ่าน = ไม่ deploy** (Workers + Static Assets ไม่ใช่ Pages) · [`verify.yml`](.github/workflows/verify.yml) รันชุดเดียวกันบน GitHub ทุก PR และทุก push เข้า `main`

deploy มือ = `npm run deploy` · ตั้งค่าครั้งแรก: [DEPLOY.md](DEPLOY.md)

## 📚 เอกสาร

| เรื่อง | ไฟล์ |
|---|---|
| ขั้นตอนวิเคราะห์ต่อหุ้น / หลายหุ้น | [`stock-analyzer`](.claude/skills/stock-analyzer/SKILL.md) / [`stock-controller`](.claude/skills/stock-controller/SKILL.md) |
| คิวและการลด Token | [`docs/orchestration.md`](docs/orchestration.md) |
| ชุดตรวจทุกข้อ | [`docs/quality-gate.md`](docs/quality-gate.md) |
| ราคาอัตโนมัติ | [`docs/price-refresh.md`](docs/price-refresh.md) |
| แหล่งข้อมูลสำรอง | [`docs/data-source-fallbacks.md`](docs/data-source-fallbacks.md) |
| กราฟ / ตัวนับ | [`docs/ta-chart.md`](docs/ta-chart.md) / [`docs/counters.md`](docs/counters.md) |
| หน้าตาเว็บ / โครงรายงาน | [`DESIGN.md`](DESIGN.md) / [`docs/templates.md`](docs/templates.md) |
| ที่มาของกฎ / งานค้าง | [`docs/decisions.md`](docs/decisions.md) / [`docs/open-items.md`](docs/open-items.md) |

ไฟล์ `*-DISCOVERY*.md`, `US-GAP-124.md` และ `THAI-*.md` เป็นบันทึกการสำรวจหุ้นที่ปิดแล้ว

## ✉️ ติดต่อ

talk@gaohoon.com
