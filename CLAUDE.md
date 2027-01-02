# Stock Analysis — Project Rules

รีโปนี้เก็บ **รายงานวิเคราะห์หุ้น** เป็นไฟล์ JSON (v3) → build เป็นเว็บ static → deploy อัตโนมัติบน **Cloudflare Workers (Static Assets)** ผ่านการเชื่อม GitHub

> **ไฟล์นี้ถูก inject ให้ทั้ง session หลัก (controller) และ subagent (worker)** (วัดจริงทั้งทาง Agent tool และ workflow `analyze-wave` — ได้ทั้ง CLAUDE.md และ MEMORY.md เหมือนกัน) · หัวข้อที่ติดป้าย **[controller]** เป็นงานของ session หลักเท่านั้น **worker ห้ามทำตาม** (worker ยึด `_template/agent-prompt.md` + stock-analyzer SKILL.md · โดยเฉพาะ: worker ห้าม push · ห้ามเขียน tags.json · ห้ามเรียก skill `stock-controller`) · หัวข้อไม่ติดป้าย = ใช้ทั้งสองบทบาท

> **ไฟล์นี้เหลือแต่กฎ** — หลักฐาน/ที่มา/วันที่วัดจริง/ประวัติการแก้กติกา → **`docs/decisions.md`** (หัวข้อเรียงตามเลข § เดียวกัน) · **รายละเอียดลึกแยกไปไฟล์อ้างอิง** (อ่านเมื่อต้องใช้ ไม่โหลดทุก session): `.claude/skills/stock-analyzer/SKILL.md` (★ ขั้นตอนวิเคราะห์ต่อหุ้น — source of truth) · `.claude/skills/stock-controller/SKILL.md` (★ กติกา controller §3/§9 ฉบับเต็ม — เรียกผ่าน Skill `stock-controller` · CLAUDE.md เหลือเป็นสรุป) · `docs/orchestration.md` (รันหลายตัว/เวฟ/workflow) · `docs/quality-gate.md` (gate ทีละ error) · `docs/templates.md` (content-only template) · `docs/counters.md` (view/vote infra) · `docs/price-refresh.md` (cron ราคา) · `_template/agent-prompt.md` (wrapper prompt worker) · `DEPLOY.md` (Cloudflare)

---

## 1. โครงสร้างโฟลเดอร์

```
reports/<SYMBOL>.json   # ★ ต้นฉบับรายงาน (v3) — 1 ไฟล์ = 1 หุ้น (พิมพ์ใหญ่) เขียนผ่าน tools/report.js เท่านั้น
_template/              # skeleton-{th,us}.html, dashboard.css, engine.js, agent-prompt.md
build.js                # สแกน reports/ → index.html + reports.json → flatten ลง dist/
reports.json            # manifest (build เขียนเอง, committed) ห้ามแก้มือ
tools/  test/  docs/    # เครื่องมือ / quality gate / เอกสารอ้างอิง
wrangler.toml _headers  # Workers Static Assets / HTTP headers
dist/                   # ⚠️ build output (gitignore) — ห้ามแก้มือ
```

**ห้ามแก้มือ** (build สร้างเอง): `dist/` · `reports.json` · landing/การ์ด/footer/ช่องค้นหา (แก้ใน template ของ `build.js`) · หน้า index เรียงอัปเดตล่าสุดขึ้นก่อนอัตโนมัติ

---

## 2. วิเคราะห์หุ้นเดี่ยว (skill `stock-analyzer`)

เมื่อสั่ง "วิเคราะห์ X" / re-analysis / เคลียร์คิว price-flags (controller เรียก skill `stock-controller` §9 ก่อน แล้วต่อหุ้น) → เรียก skill **`stock-analyzer`** แล้ว**ทำตามทุกขั้น** → `npm run verify` ผ่าน <!-- gen:verify-steps -->25<!-- /gen:verify-steps --> ขั้น → **Auto-push** (§5 — controller/session หลักเท่านั้น · worker คืนงานให้ controller push)

invariant ที่ห้ามหลุดไม่ว่ากรณีใด:
- **cross-source verify ราคา+EPS ≥2 แหล่งก่อนเขียนตัวเลข** — ราคาต่าง >5% / EPS ขัดกัน → หยุด อย่าเผยแพร่ คงใบเดิมแล้วหาแหล่งที่สามผ่าน Bot Search (gate ตรวจความจริงไม่ได้)
- **(ใบ v2) หุ้นใหม่เริ่มจาก skeleton เท่านั้น · หุ้นเดิมห้าม rewrite** — กราฟ/ราคา/ป้าย % มาจาก script ห้ามแต่งเอง
- ไฟล์ = `reports/<SYMBOL>.json` พิมพ์ใหญ่ (`.html` = ใบ v2 รุ่นเก่า ตอนนี้ไม่มีเหลือแล้ว) · `stock-meta.currency` = ISO (`USD`/`THB`)
- **ใบใหม่ (NEW) = v3 `reports/<SYMBOL>.json` ผ่าน `node tools/report.js init → save` เท่านั้น** (stock-analyzer SKILL **STEP 5V**) · skeleton/`.html` ข้างบน = ใบ v2 เดิม (UPDATE ของ v2 · ใบ v3 UPDATE = `report.js export/save` — stock-analyzer STEP 5U) · **ห้ามเขียน `reports/` ตรงทุกกรณี** (hook ชั้น 1 + gate `_sig`/E50) · worker ไม่รัน `npm test` บนใบ v3 ใบใหม่ (`save ✓` = gate · `v2:E40` เป็นของ controller หลัง `tag-apply`)

> URL: `https://gaohoon.com/<SYMBOL>.html` (หรือ `/<SYMBOL>`)

---

## 3. [controller] วิเคราะห์หลายตัว / เป็นกลุ่ม (parallel agents)

> **กติกาเต็มอยู่ใน skill `stock-controller`** (`.claude/skills/stock-controller/SKILL.md` หัวข้อ §3 — เลขข้อ §3.1–§3.5 ตรงกัน) · **controller ต้องเรียก Skill `stock-controller` ก่อนสั่งวิเคราะห์หลายตัว/ธีม/เวฟ · เคลียร์คิว price-flags · แตะ cron เสมอ** · worker ห้ามเรียก skill นี้/ห้ามทำตาม (ยึด `_template/agent-prompt.md` + stock-analyzer SKILL.md ต่อหุ้น) · กลไก → `docs/orchestration.md` · ที่มา/หลักฐาน → `docs/decisions.md`
>
> **สรุปข้อที่ห้ามหลุด** (ย่อจากฉบับเต็ม — ถ้าเห็นว่าขัดกัน ให้เชื่อฉบับเต็มใน skill แล้วแจ้งเจ้าของให้แก้ stub):

1. **(§3.1) ก่อนเริ่ม**: `git pull --rebase origin main` → อ่านวันที่ footer "ข้อมูล ณ" ของแต่ละใบ (ไม่ใช่ `reports.json.updated`) · สด ≤7 วัน **ไม่ทำซ้ำ** (ธีม→หาตัวแทน · ระบุชื่อ→ข้ามพร้อมแจ้ง) · เกิน 7 วัน = UPDATE · ยังไม่มี = NEW
2. **(§3.2)** หุ้นยาก (IPO <1 ปี / spinoff / split / cyclical / pre-profit / ราคา cross-source ต่าง >5%) → worker effort **high** + controller วางแนวทางลง prompt ก่อน spawn · ตัดสิน publish/skip เอง ไม่ส่งให้เจ้าของตรวจ: ไม่มีมูลค่าที่ป้องกันได้ = คงใบเดิม (เจ้าของสั่ง 28 ธ.ค. 2569)
3. **(§3.3) โหมดขนาน**: 1 หุ้น/agent · `stocks[]` ต้องมี **1 ตัวเสมอ** (หลาย run ขนานได้ — **จำนวนที่ขนานเป็นดุลพินิจ ไม่ใช่ค่าตายตัว** เสี่ยง rate limit ทั้งชุด → ramp ขึ้นทีละขั้น เจอ rate limit ให้หาร N ครึ่ง · **verify/push รายแบตช์ ไม่ใช่รายตัว**)
4. **(§3.4) โหมดทีละตัว**: worker เสร็จ 1 ตัว → controller ตรวจ → verify + push ทันที (Bash call เดียว §5) ก่อน spawn ตัวถัดไป · จำนวนหุ้นต่อรอบไม่จำกัด · **ห้าม agent push เอง** · ห้าม push ซ้อน session
5. **(§3.5) โควตา**: ของดีไม่พอโควตา → ลดจำนวนเองได้ ไม่ต้องถาม แต่แจ้งเหตุผล

---

## 4. Token discipline

ต้นทุนจริง = **จำนวน turn × cache-read** ไม่ใช่ output · กติกา token-lean ต่อหุ้น → **stock-analyzer SKILL.md** · เป้า+ตัวเลขวัดจริง → `docs/orchestration.md` §6 + memory `token-usage-benchmarks` · ที่ controller คุมเองเพิ่ม:

- **รันยาวได้ ไม่ต้องหยุดรอ user เปิด session ใหม่** (auto-compact จัดการเอง) · คุมตัวเอง (controller · worker ห้าม push §5): รวม verify+push เป็น Bash เดียว · ไม่อ่านรายงานทั้งไฟล์ · สรุประหว่างเวฟให้สั้น
- pull --rebase + อ่านวันที่ footer "ข้อมูล ณ" ก่อน (`npm run queue -- preflight` ทำให้) — ข้ามหุ้นสด ≤7 วัน (§3.1)
- งาน mechanical → effort medium ผ่าน `analyze-wave` · หุ้นยาก → effort high
- controller **pre-fetch ผ่าน `npm run queue -- prep <SYM>` เสมอ** (รัน prep-stock + median-multiples + EPS screen + snapshot vendor แล้วประกอบ prompt ให้ที่ `.queue/prep/<SYM>.md`) — บรรทัดแรกคือ CROSS-VERIFY verdict, **exit 2 = ราคาขัดแหล่ง >5% ห้ามวิเคราะห์ต่อจนกว่าจะกระทบยอดได้ (§2)** · worker ห้ามรัน fetch ซ้ำ/ห้าม WebFetch หน้า financials เอง

---

## 5. [controller] Auto-push (กฎสำคัญ — worker ห้าม push)

หลังวิเคราะห์เสร็จ / แก้ไฟล์ใน `reports/` → **commit + push ขึ้น `main` อัตโนมัติทันที ไม่ต้องถาม**
(commit **ก่อน** pull --rebase เสมอ ไม่งั้น rebase error "Please commit or stash")

```bash
npm run verify                     # 0. quality gate <!-- gen:verify-steps -->25<!-- /gen:verify-steps --> ขั้น — error = ห้าม push
git add -A                         # 1.
git commit -m "<message>"          # 2.
git pull --rebase origin main      # 3. sync
git push origin HEAD:main          # 4. ★ worktree ต้องใช้ HEAD:main (ไม่ใช่ 'main' เปล่า)
```

มี `pre-push` hook (`.githooks/pre-push`) บังคับ verify ซ้ำ (เปิดครั้งเดียว: `git config core.hooksPath .githooks`) · รวมทั้ง 5 ขั้นเป็นคำสั่งเดียวด้วย `&&` ได้

**commit message:** **1 commit = 1 หุ้น** (ห้าม commit รวมหลายหุ้น) — หุ้นใหม่ `analyze: add <SYMBOL> stock analysis` · อัปเดต `analyze: update <SYMBOL> …` · ลงท้าย:
```
Co-Authored-By: <ป้าย ai-model ในใบ> <noreply@anthropic.com>
```
> ขอบเขต auto-push = งานใน `reports/` · แก้โครงสร้างระบบ (build.js, wrangler.toml, CLAUDE.md, docs/) → สรุปก่อน push ตามปกติ

---

## 6. Build & Deploy

- **Build:** `npm run build` (= `node build.js` · บน Cloudflare รัน `npm run verify` ก่อน ไม่ผ่าน = ไม่ deploy) — ไม่มี dependency, Node ≥22.19
- **Deploy:** Cloudflare รัน build + `wrangler deploy` อัตโนมัติเมื่อ push เข้า `main` · เว็บนี้เป็น **Worker (Static Assets)** ไม่ใช่ Pages — อย่าใช้ `wrangler pages deploy` (ดู `DEPLOY.md`)

---

## 7. ข้อห้าม / ข้อควรระวัง

- ⏰ **Time Zone = Asia/Bangkok (UTC+7)** — ทุกการคิด "วันนี้"/ความสด (header · dedup 7 วัน · staleness 45/120 วัน) ใช้เวลาไทย · วันที่ในรายงานใช้ปี พ.ศ.
- ❌ อย่า commit `dist/`, `node_modules/`, `.DS_Store` · อย่าแก้ไฟล์ใน `dist/` ตรง ๆ (แก้ต้นฉบับ)
- ❌ ชื่อไฟล์รายงาน = `<SYMBOL>.html` (v2) / `<SYMBOL>.json` (v3) พิมพ์ใหญ่ ไม่มีเว้นวรรค — ห้ามมีทั้งสองไฟล์ของหุ้นเดียว
- ✅ ทุกรายงานมี disclaimer "ไม่ใช่คำแนะนำการลงทุน" + "ราคา ณ วันที่ + แหล่งที่มา"

---

## 8. Quality gate — ก่อนเผยแพร่ (`npm run verify`)

<!-- gen:verify-steps -->25<!-- /gen:verify-steps --> ขั้น ต้องผ่านทั้งหมดก่อน push (pre-push hook บังคับซ้ำ) · ตรวจย่อในเครื่องได้ด้วย `verify:cron` <!-- gen:verify-cron-steps -->6<!-- /gen:verify-cron-steps --> ขั้น (<!-- gen:verify-cron-chain -->`check-reports` → `check-v3` → `build` → `build-test` → `engine-exec` → `check-site`<!-- /gen:verify-cron-chain -->) เพราะ unit test ของเครื่องมือล้ม ≠ ราคาพัง: · GitHub Actions และ Cloudflare Builds ตรวจเต็มก่อนเผยแพร่
<!-- gen:verify-chain -->`update-prices-test` → `dead-ticker-test` → `tag-apply-test` → `queue-test` → `docs-test` → `prep-stock-test` → `tags-test` → `report-values-test` → `v3-test` → `v2-path-test` → `check-reports` → `check-v3` → `self-test` → `ohlc-test` → `ta-engine-test` → `tools-test` → `daily-test` → `app-test` → `funds-test` → `dividend-test` → `build` → `build-test` → `engine-exec` → `skeleton-test` → `check-site`<!-- /gen:verify-chain --> (check-reports = <!-- gen:counts -->48 error + 21 warning<!-- /gen:counts -->)

> ตัวเลข/ลำดับขั้นในบล็อกนี้ generate ด้วย `node tools/gen-docs.js` จาก `package.json` + `CHECKS` — แก้มือแล้วจะถูกเขียนทับ (`--check` ฟ้องใน gate) · ที่มาของการเอา `self-test`/`docs-test` เข้า gate → `docs/decisions.md` §8

- เร็ว: `npm test -- <SYM>` = check-reports เฉพาะตัวนั้น (ใช้ตอน self-check ก่อนคืนงาน) (ใบ v2 · ใบ v3 NEW: `node tools/report.js save` ✓ แทน — worker ไม่รัน)
- gate ตรวจ **ความสอดคล้อง/ความสด/การอ้างอิง** เท่านั้น — **ตรวจความจริงของราคา/EPS ไม่ได้** (ต้อง cross-source verify §2) และ **ตรวจไม่ได้ว่าสมมติฐาน valuation สมเหตุผลไหม**
- ★ **ชั้น 0 — sanity gate ของ valuation (controller ตรวจเอง)**: cluster check (เซกเตอร์เดียวกัน ≥4 ตัว MOS ทางเดียวกัน |เฉลี่ย| >25% แต่ราคาห่าง consensus ≤15% = **พารามิเตอร์ร่วมพัง หยุด**) · |MOS| >40% ต้องมีวิธีที่ไม่ใช้ (r,g) ยืนยัน · **rf ต้องตรงสกุลกระแสเงินสด** · "2 วิธี" ที่ใช้ (r,g) ชุดเดียวกัน = วิธีเดียว → **`docs/quality-gate.md` ชั้น 0**
- ★ **ผลตอบแทนฉาก 3 ปี (หมวด 6)**: `total% = (เป้า−ราคา)/ราคา` · `%/ปี` = CAGR ของค่านั้น · จุดเข้า = ราคาปัจจุบัน · **ราคาเป้าเป็นสมมติฐาน ห้ามขยับ** · W17 + `patchDerived` ดูแลอัตโนมัติแล้ว แต่ **เงียบเมื่อสามคอลัมน์ไม่สอดคล้องกันเอง** ⇒ ใบพวกนั้นต้องให้คนอ่าน · ฐาน "รวมปันผล" ถอดจากตัวเลขที่โชว์เอง **ห้ามเชื่อคำว่า "รวมปันผล" ใน hint** (skeleton พิมพ์ติดมาทุกใบ)
- ★ **สมอตายวนกลับ (ชั้น 0.4e · `W18`)**: ตัวคูณเป้าหมายที่นิยามจาก**ตัวคูณปัจจุบัน** ("เป้า ~36x เพราะใกล้เคียง P/E ปัจจุบัน") = ขาที่คืนราคาตลาดกลับมาโดยโครงสร้าง บอกถูก/แพงไม่ได้ · เส้นแบ่ง = **"ตัวตั้ง/ตัวคูณมาจากราคา spot วันนี้ไหม"** · **controller ต้อง pre-fetch `node tools/median-multiples.js <SYM>` ให้ worker เสมอ** — คำเตือนใน prompt อย่างเดียวไม่พอ (พิสูจน์แล้ว) · ตัวชี้ที่ตัดสินอัตโนมัติไม่ได้ → `node tools/spotcheck.js <SYM>` (รันคู่ `npm test` ทุกครั้งก่อน commit)
- ★ **หุ้นวัฏจักร/โภคภัณฑ์ (ชั้น 0.4b)**: อัตราส่วนปรับฉาก anchor ที่**ราคาเฉลี่ยหน้าต่าง TTM ไม่ใช่ spot** (คิดรายบริษัท) · **ทุกขาของ FV ต้องเป็นฟังก์ชันของตัวแปรฉาก** — `P/B × BVPS` เป็นสมอตาย ใช้เป็นบริบทได้แต่ห้ามเป็นขา · ตัวคูณกับตัวตั้งต้องนิยามเดียวกัน · EV ต้องใช้ราคาสกุลเดียวกับงบ (แคนาดา = TSX/CAD) · **controller ต้อง pre-fetch ตัวคูณมัธยฐานให้ worker** (`stockanalysis.com/stocks/<SYM>/financials/ratios/`) ไม่งั้น worker จะประมาณเอง
- แก้ check ต้องเพิ่มเคสใน `test/self-test.js` + `npm run test:self` ผ่าน — **ขอบเขต = E-code/W-code ใน `test/check-reports.js` เท่านั้น** (self-test เป็น meta-test ของไฟล์นั้นไฟล์เดียว mutate รายงานจริงแล้วดูว่า check ยิงไหม) · **check ใน `test/check-site.js` ไม่เข้าข้อนี้** เพราะมันตรวจ `dist/` ที่ build แล้ว ไม่มี fixture ให้ mutate — กันตัวเองพังเงียบด้วยกฎ 2 ข้อแทน: (1) ทุก check ที่ดึงค่าด้วย regex ต้องฟ้องเมื่อ **หาไม่เจอ** ไม่ใช่ปล่อยเป็นค่าว่างแล้วผ่าน (2) คลาส CSS ที่เคยรั่วข้ามหน้าจริงต้องอยู่ใน `SHARED_CLASS_PIN`

> **รายละเอียดทุกชั้น/ทุก E-code + เกณฑ์ → `docs/quality-gate.md`**

---

## 9. [controller] Price refresh อัตโนมัติ (cron) + คิว

> **กติกาเต็มอยู่ใน skill `stock-controller` §9** — **เรียกก่อนเคลียร์คิว price-flags / แตะ cron / ตีความ price-flag เสมอ** · กลไก → `docs/price-refresh.md` · ที่มา → `docs/decisions.md` §9 · ขัดกัน = เชื่อฉบับเต็ม

- **cron** 21:17 UTC (04:17 น. ไทยวันถัดไป) เขียน **`market.*` ของใบ v3 อย่างเดียว** แล้ว verify + push เอง · ไม่แตะ prose/EPS/FV/ราคาเป้า/วันที่วิเคราะห์ · ค่าที่ผูกราคาคำนวณตอน build
- **freeze ลง `price-flags.json`**: ราคาต่าง >15% · MOS พลิกเกิน ±5 จุด · สงสัย split · gate ตก (`patch-rejected`) · ห้ามแก้ใบเพื่อให้ gate ผ่าน ถ้าต้นเหตุอยู่ที่โค้ด
- **เคลียร์คิว / อัปเดตใบเดิม (ใช้ Token น้อยสุด = ค่าเริ่มต้น)**: `queue -- preflight` → `ship --prepatch` → `prep <SYM>` → `news` (เฉพาะตัวที่ขาดข้อเท็จจริง) → `fast` → `full` เฉพาะตัวที่ fast ส่งต่อ → `ship --batch` — ขั้นตอน/เกณฑ์ → `docs/orchestration.md` §4b · **ห้าม spawn worker กับใบเดิม** · worker ใช้กับหุ้นใหม่ (NEW) เท่านั้น · `mos-sign-flip` จบที่ `ship --prepatch`
- **หุ้นตาย**: `not-on-exchange` เป็นตัวชี้ให้ไปดู ยืนยันแหล่งปฐมภูมิและเช็กเปลี่ยนชื่อก่อนลบเสมอ · `ticker-renamed` → `tools/symbol-map.json` + `node tools/tag-apply.js --rename <OLD> <NEW>` ห้ามลบ
- วิเคราะห์ระหว่างตลาดเปิดได้ ใช้ราคาปิดรอบล่าสุด (`--closed`) · **ห้าม commit ค่า `SEC_USER_AGENT`**

---

## 10. Template system + counters (สรุป)

- **รายงาน = content-only template** — CSS/engine อยู่ใน `_template/` build `expandReport()` inject ตอน build · ไฟล์เก็บแค่ `report-data` (กราฟ/gauge/theme) + เนื้อหา 8 section · เริ่มจาก `_template/skeleton-{th,us}.html` · สีแบรนด์ต่อหุ้น (`tools/seeds.json` + `brandtheme.js`) → **`docs/templates.md`** · **รายงาน v2: ตัวเลขผูกราคาอยู่ใน `report-data.values` — แก้ด้วย `apply-edits --set` · prose ใช้ `{{rd:…}}`** · `tools/pick-brand.js` อ่าน→ตรวจชน→เขียน `seeds.json` ใต้ lock (`tools/lockfile.js`) — worker ขนานรันเองได้ตาม stock-analyzer SKILL 5A (ที่มา/เคสก่อนมี lock → `docs/decisions.md` §10) · **ใบ v3 (Plan 2c+)**: ต้นฉบับ JSON · render/theme/gate ผ่าน `tools/v3/*` + `_template/v3/render.js` · เขียนด้วย `tools/report.js` เท่านั้น → `docs/superpowers/specs/2026-09-24-report-v3-json-source-design.md` §6
- **GUI brand-forward** — ระบบดีไซน์ทั้งหมด → **`DESIGN.md`** · สาระที่ห้ามหลุด: **font = Sarabun เท่านั้น 3 น้ำหนัก 400 600 800** (เจ้าของสั่งถอด Kanit กลับ และสั่งเลิกใช้ฟอนต์ตัวเลขแยก 2 ม.ค. 70 — **ห้ามเปลี่ยน typeface โดยไม่ถาม**) · โทเคนสี derive จาก accent ตอน build (`deriveTheme()` ใน build.js — สูตร/คู่ contrast ที่ E38 คุม ดู DESIGN.md) · **ตัวหนังสือขาวห้ามวางบน accent ดิบ ให้ใช้ accentDark/badge เท่านั้น** · การตกแต่งทุกอย่าง inject ตอน build — **ห้ามแก้ไฟล์รายงานเพื่อเรื่องดีไซน์** · สถิติ+โหวตของหน้ารายงานอยู่ในการ์ดบน header (`injectHeaderStats`) ไม่ใช่ footer แล้ว
- **view/vote counters** = Worker + Durable Object (`src/worker.js`) inject ตอน build เฉพาะ `dist/` → **`docs/counters.md`** + `DEPLOY.md`
- **กราฟ TA (TradingView-style)** = Worker route `/api/ohlc` proxy Yahoo + client engine (`_template/ta-engine.js`/`ta-chart.js`) + bundle inject ตอน build เฉพาะ `dist/` → **`docs/ta-chart.md`**
- **เครื่องมือทางการเงิน `/tools/*`** = `tools/tool-pages.js` + `_template/tools/` + Worker route `/api/hist` → **`docs/tools.md`**
- **กองทุนรวม `/funds/*`** = `funds.json` + `funds-nav.json` จาก `tools/fetch-funds.js` → `tools/fund-pages.js` → **`docs/funds.md`**
- **ท้ายเว็บทุกหน้า (เมนู + ข้อความ)** = `tools/site-footer.js` ที่เดียว · หน้ารวมใหม่เข้าเมนูเองตามที่อยู่ · ข้อความสองบรรทัดเจ้าของกำหนด ห้ามแต่งเพิ่ม · check-site ตรวจว่าทุกหน้ามีหนึ่งชุด
- **รูปตอนแชร์ลิงก์** (ทุกหน้ายกเว้นรายงานหุ้น) = คำและไอคอนใน `tools/share-cards.js` → `npm run share-cards` (ต้องมี Chrome) แล้ว commit `static/share/` · หน้าใหม่ที่ยังไม่มีรูปใช้รูปหน้าแรกแทน และ build เตือน · ห้ามใส่ตัวเลขที่ขยับ
- **หุ้นของฉัน + วันนี้มีอะไรเปลี่ยน** = `tools/daily-pages.js` + `src/lists.js` (Durable Object `Lists`) · ⚠️ ห้ามลบ class หรือ migration `v2` เพราะรายการของผู้ใช้จะหายถาวร → **`docs/my-list.md`** · เก็บข้อมูลผู้อ่านเพิ่ม ใส่คุกกี้ ตัววัดผล หรือโฆษณา = แก้ `tools/privacy-page.js` ในงานเดียวกัน
- **ระบบ tag ธีมการลงทุน** — `tags-vocab.json` (คลังที่อนุมัติแล้ว) + `tags.json` (symbol → slug · **ธีมแรก = ธุรกิจหลัก และกำหนดหมวดของหุ้น**) inject ตอน build ลง `dist/` เท่านั้น · ตัวช่วยเลือก `tools/tag-suggest.js <SYM>` · **ห้ามเขียน tag ลงไฟล์รายงาน** (freshHash จะทำให้ `updated` ของทุกไฟล์เด้งพร้อมกัน → พังการเรียงหน้าแรก + dedup 7 วัน + staleness) · **`tools/tag-apply.js` เป็นทางเข้าเดียวที่เขียน `tags.json`** ห้ามแก้มือ ห้าม worker เขียนเอง (ให้ controller เป็นคนเขียนเพื่อทบทวน tag ทุกครั้งก่อนลง tags.json — worker คืนบรรทัด `TAGS:` แทน) · lifecycle: NEW ติดใหม่ · UPDATE ทบทวนบังคับ (ค่าตั้งต้นคงเดิม) · UPDATE-LIGHT + cron ราคา **ไม่แตะ** · rename → `--rename` · ลบรายงาน → `--prune` → **`docs/templates.md`**
