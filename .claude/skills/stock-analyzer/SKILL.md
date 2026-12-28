---
name: stock-analyzer
description: วิเคราะห์หุ้นรายตัว (ไทย/US) เป็นรายงาน dashboard (ใบใหม่ = reports/<SYMBOL>.json v3 ผ่าน tools/report.js · ใบเดิม = reports/<SYMBOL>.html v2) — cross-source verify, Fair Value ≥2 วิธี, MOS, Bear/Base/Bull 3 ปี · โหมด NEW (หุ้นใหม่ — v3 STEP 5V) / UPDATE (แก้รายงานเดิมเฉพาะจุด) / UPDATE-LIGHT (refresh เร็วจากคิว price-flags) · ใช้เมื่อสั่ง "วิเคราะห์ <SYM>", "analyze <SYM>", re-analysis, เคลียร์คิว price-flags
---

# Stock Analyzer — วิเคราะห์หุ้น 1 ตัว → NEW: `reports/<SYMBOL>.json` (v3) · UPDATE: ใบ v2 = `reports/<SYMBOL>.html` (STEP 5B/5C) · ใบ v3 = `reports/<SYMBOL>.json` ผ่าน `report.js export/save` (STEP 5U)

**Single source of truth** ของขั้นตอนวิเคราะห์ต่อหุ้น — ใช้ทั้ง session หลักและ worker agent (agent อ่านไฟล์นี้ตรง ๆ ผ่าน `_template/agent-prompt.md`)
กติกา orchestration (controller เป็นคน push) อยู่ `CLAUDE.md §3–5` + `docs/orchestration.md` — รอบเคลียร์คิวใช้ runbook `npm run queue` — skill นี้คือ "ทำ 1 หุ้นให้ถูกและประหยัด token"
เวลา = Asia/Bangkok (UTC+7) · วันที่ในรายงานใช้ปี พ.ศ. · ชื่อไฟล์ = `<SYMBOL>` พิมพ์ใหญ่เสมอ — NEW = `.json` ที่ `report.js save` เขียนให้ (worker ไม่ตั้งชื่อไฟล์เอง) · UPDATE = `.html` เดิม (override ชื่อ default อื่นทุกแบบ)
**★ batch tool calls:** เรียก tool ที่อิสระต่อกันหลายตัวใน**ข้อความเดียว**เสมอ (เช่น รัน script 2 ตัว + อ่านไฟล์พร้อมกัน) — ต้นทุนจริงอยู่ที่จำนวน turn (~70k cache-read/turn) ไม่ใช่ output

## STEP 0 — เลือกโหมด

- มี `reports/<SYMBOL>.html` อยู่แล้ว → **UPDATE** (แก้เฉพาะจุด **ห้าม rewrite/ห้ามเริ่ม skeleton ใหม่**) · มี `reports/<SYMBOL>.json` → **UPDATE/UPDATE-LIGHT ของใบ v3 = STEP 5U** (export → แก้ draft → save [--light] · ห้ามเขียน `reports/` ตรง · ราคาเป็นของ cron)
- ยังไม่มีทั้งสอง → **NEW = v3 เท่านั้น (STEP 5V)** — ห้ามเริ่มจาก skeleton `.html` (STEP 5A เป็นทางเดิมของใบ v2 เก็บไว้อ้างอิง) · ห้ามก๊อปรายงานหุ้นอื่น
- **มาจากคิว price-flags** — triage ตามเหตุผลใน `price-flags.json`:
  - `mos-sign-flip` → **ไม่ส่ง worker** (ระยะ 1 ข้อ D · 12 ก.ย. 2569): runbook pre-patch ราคา + `ship --prepatch` จบ — cron เป็นเจ้าของช่องสรุปแล้ว ไม่มี prose ให้ขัด · preflight ยกเป็น **UPDATE-LIGHT** เองเมื่ออายุ footer >90 วัน และ **ไม่มีงบใหม่** หลังวันที่ footer · ถ้ามีงบใหม่หรือไม่รู้วันงบ → **UPDATE เต็ม** (กฎ LIGHT/FULL ใหม่ 22 ก.ย. 69 — EPS ต่าง vendor เป็นแค่คำเตือนใน prep ไม่เปลี่ยนโหมด)
  - `drift-gt-*` (ตลาดขยับ ไม่ใช่ธุรกิจเปลี่ยน — flip ใน dead-band ±5 จุด กับราคาหลุดขอบ gauge cron patch เองแล้ว ไม่เข้าคิว ตั้งแต่ 2 ส.ค. 2569) → **UPDATE-LIGHT** (STEP 5C · ใบ v3 → STEP 5U) เมื่อไม่มีงบไตรมาส/ปีใหม่หลังวันที่ footer · มีงบใหม่/ไม่รู้วันงบ/ราคาขยับ >30% → **UPDATE เต็ม** (runbook ตัดสินให้ใน triage/prep — `--light-rule legacy` = กฎเดิม)
  - `suspect-split-or-data` → **UPDATE เต็ม** + ตรวจ split/ticker ก่อนเขียนเลขใด ๆ
  - `fetch-failed` / `patch-failed` → **อ่าน `detail` ของ flag ก่อนเสมอ** (cron patch ใบ v2 ได้แล้วตั้งแต่ระยะ 2 ส่วน D — `patch-failed` บนใบ v2 คือ tripwire ที่ตั้งใจให้ดัง **ห้ามปล่อยรอ**):
    - ใบ v2 (`report-data.v === 2`) + `detail` ขึ้นต้นด้วยข้อความของทาง v2 → **โครงไฟล์ใบนั้นต้องแก้** (ไม่ใช่ plumbing ไม่ใช่ราคา): `derivedPassV2: ลำดับ token…` (token `{{rd:…}}` งอก/หาย/สลับหลังประกอบกลับ) · `keepMap: ต่างกันเกิน…` (pass derived แก้ไฟล์เยอะผิดปกติ) · `derivedPassV2: ไม่มี override แต่ render(ผล) ≠ view…` (token ถูกวางผิดที่) · `derivedPassV2: วันที่ราคาที่โชว์ ≠ values.priceDate…` (วันที่ literal ในหัวรายงาน/วงเล็บทวน/.disc ที่ cron เขียนกลับไม่ได้ — แก้ข้อความรอบวันที่นั้นให้เป็น `{{rd:priceDate}}` หรือรูปที่ตัวอ่านรู้จัก) · `report-data.values.… ` / `ไม่มีบล็อก stock-meta` (สคีมา v2 เสีย) → แจ้ง controller พร้อม `detail` เต็ม · ตรวจซ้ำได้ offline ด้วย `node tools/update-prices.js --heal-derived <SYM>` (ใบที่ throw ขึ้น `⛔ <ไฟล์> <ข้อความ>` และ **exit code 1** — ใช้ยืนยันว่าแก้หายแล้ว)
    - `detail` อื่นทั้งหมด (ทั้งใบ v1 และ v2) → ปัญหา plumbing ตามเดิม (ticker เปลี่ยน/เพิกถอน/ประวัติกราฟ/`ไม่เจอ pattern: …` ของใบ v1) — **ไม่ใช่งานวิเคราะห์** แจ้ง controller ไปแก้ `tools/symbol-map.json` หรือเช็คเพิกถอน
  - `no-stock-meta` / `currency-mismatch` → plumbing เช่นกัน: บล็อก `stock-meta` หาย/JSON เสีย หรือ `currency` ไม่ตรง Yahoo (ADR/ticker ผิดกระดาน) — แก้ในไฟล์/`symbol-map` ไม่ใช้ agent
  - `bad-chart` → **ซีรีส์กราฟจาก Yahoo ผสมสองฐาน** (split ที่ Yahoo ยังไม่ปรับย้อนหลังให้ครบ — เคส MNST 12 ส.ค. 2569 split 2:1: ก.ย.–ธ.ค. 25 ยังไม่ปรับ ปนกับ ม.ค. 26 ที่ปรับแล้ว) · อาการถ้าปล่อยผ่าน = กราฟมีหน้าผา −50% ปลอม + **ป้าย % รอบปีพลิกเครื่องหมาย** และ **gate จับไม่ได้** (E36 เทียบป้ายกับปลายกราฟ = ผิดพร้อมกันทั้งคู่จึงผ่าน) · `detail` ในคิวบอกจุดที่หลุดกรอบ 52 สัปดาห์ให้แล้ว — ทำตามลำดับ:
    1. **ยืนยัน split จากแหล่งปฐมภูมิก่อน** (IR / SEC 8-K / ประกาศตลาด) — เอาอัตราส่วน + วันมีผลมาให้ชัด ห้ามอนุมานจากตัวเลขที่เห็น
    2. เปิด `reports/<SYM>.html` ดู `report-data.chart.data`: **ฐานเดียวอยู่แล้ว** (เคยแก้มือรอบก่อน) → **ไม่ต้องทำอะไร ห้าม re-analyze** — flag หายเองเมื่อ Yahoo ปรับ adjclose ครบ
    3. **กราฟในไฟล์ยังผสมฐาน** → **UPDATE เต็ม** เหมือน `suspect-split-or-data`: คูณจุดก่อนวันมีผลด้วยตัวคูณ split ให้เป็นฐานเดียวกับราคาปัจจุบัน แล้วไล่แก้ EPS/FV/P-E/scenario ที่อิงราคาเก่าให้ครบ (ตัวเลขต่อหุ้นทั้งหมดเปลี่ยนฐาน ไม่ใช่แค่กราฟ)
    - ★ `node tools/update-prices.js --write --force --closed <SYM>` ยัง**ใช้ได้ตามปกติ** ตอน bad-chart (ใบ v2 · ใบ v3 = controller ทำ ไม่ใช่ worker) — มันจะประทับราคา/วันที่/MOS ให้ แต่ **คงกราฟเดิมในไฟล์ไว้** (price-only) จึงไม่ลากฐานที่สองกลับเข้ามา · `fetch-facts.js` กับ `prep-stock.js` จะ **exit 2 หยุดให้เอง** ห้าม spawn worker ต่อจนกว่าจะแก้
  - `bad-price` / `bad-report-price` → ข้อมูลเสีย ไม่ใช่ตลาดขยับ: `bad-price` = quote ที่ดึงมาไม่ใช่ตัวเลขบวก · `bad-report-price` = `stock-meta.price` ในรายงานเองเสีย (0/ติดลบ/ไม่ใช่ตัวเลข) → **แก้ตัวเลขในรายงานให้ถูกก่อน** แล้วค่อย refresh ราคา — ห้าม re-analyze โดยเชื่อราคาเดิมในไฟล์ (`--force` ข้าม flag คู่นี้ไม่ได้โดยตั้งใจ)
  - `patch-rejected` → cron patch ราคาแล้ว gate ตก (detail บอกรหัส) — **ไม่ใช่งานวิเคราะห์** แก้ไฟล์ให้ `npm test -- <SYM>` ผ่าน (detail บอก "ค้างก่อน patch" = หนี้เก่าของใบนั้น) แล้ว cron รอบถัดไป patch เอง
  - `not-on-exchange` → **สงสัยหุ้นตาย ห้าม re-analyze ห้าม UPDATE-LIGHT** (วิเคราะห์หุ้นที่เลิกเทรดแล้วคือการเผยแพร่ข้อมูลผิด) — งานคือ **ยืนยันสถานะจากแหล่งปฐมภูมิ** (SEC Form 25/8-K · ประกาศตลาด/SET · IR) แล้ว:
    - เพิกถอน/ควบบริษัท (ผู้ถือหุ้นได้เงินสดหรือหุ้นนิติบุคคลใหม่) → **ลบ `reports/<SYM>.html`** + บันทึกใน memory delisted-stocks + **เก็บกวาด entry ค้างใน `tags.json`**: `node tools/tag-apply.js --prune` · **ห้ามใส่ `symbol-map`** (ไม่ใช่การเปลี่ยนชื่อ — เคส BPP→BANPU ratio 0.80208:1 ถ้า map จะทำให้ cron patch ราคา NewCo ทับ = drift ปลอม)
    - เปลี่ยนชื่อ/ticker แบบ 1:1 บริษัทเดิม → `tools/symbol-map.json` (แบบ BKI→BKIH, STEC→STECON, LANC→MZTI, THCOM→GST — คงชื่อไฟล์เดิม) · `node tools/tag-apply.js --rename <OLD> <NEW>` **เฉพาะเมื่อย้ายไฟล์รายงานเป็นชื่อใหม่ด้วย**
    - ★ **เช็คเปลี่ยนชื่อก่อนลบเสมอ** (TradingView symbol-search · Yahoo search `prevName` · หน้าตลาด) — แท่งรายวันของ Yahoo ใต้ ticker เดิม **ไม่ใช่หลักฐานว่ายังเทรด** (relink ไป ticker ใหม่ได้)
  - `ticker-renamed` → canary/cron เจอ ISIN เดิมที่ ticker ใหม่แล้ว (detail) — **ห้าม re-analyze ห้ามลบ** · งาน controller: ยืนยันหน้าตลาด → เพิ่ม `tools/symbol-map.json` → cron ปลด flag เอง (หรือ `--alive <SYM>`)
    - ยังเทรดอยู่จริง (แค่ provider mapping เพี้ยน) → แจ้ง controller ปรับ candidate ใน `tools/dead-ticker-canary.js` (หรือเติม `tv`/`sa` ใน `tools/symbol-map.json`) แล้วปลด flag + refresh ราคาด้วย `node tools/update-prices.js --write --alive <SYM>` (`--alive` เท่านั้น — `--force` ที่ใช้ประจำใน re-analysis **ไม่ปลด** flag นี้โดยตั้งใจ) — **ห้ามลบรายงาน**
    - ยืนยันไม่ได้ (เอกสารตลาดเข้าไม่ถึง) → **หยุด ถาม user** ห้ามเดาทั้งสองทาง
- ความสด: วันที่ footer "ข้อมูล ณ" ≤7 วัน → ไม่วิเคราะห์ซ้ำ (runbook preflight เช็คให้ · `reports.json.updated` ใช้ไม่ได้ — freshHash ชนกัน 9 ก.ย. 69 · กติกา dedup อยู่ CLAUDE.md §3.1)

## STEP 1 — เก็บข้อมูล (token-lean — จุดชี้ขาดค่าใช้จ่าย)

ตลาดเปิดก็เริ่มวิเคราะห์ได้ ใช้ราคาปิดล่าสุดตามวันซื้อขายเป็นฐานของรายงานและคำนวณ MOS จากราคาฐานเดียวกัน ให้ Cron รับช่วงราคาปิดถัดไป หากเทียบราคาปิดสองแหล่งไม่ได้ ให้เตรียมร่างก่อนเผยแพร่

- **ราคา + กราฟ ~1 ปี + ป้าย % รอบปี + สี** — ห้ามดึง Yahoo เอง / ห้ามคำนวณกราฟ-bounds เอง / ห้ามแต่งจุด:
  - NEW → **prompt มีบล็อก `=== FACTS ===` แล้ว = ห้ามรันซ้ำ ใช้เลย** (controller pre-fetch ผ่าน `prep-stock.js` มาแล้ว) · ไม่มีจึงรัน `node tools/fetch-facts.js <SYMBOL>` (หุ้นไทยเติม `--th` — ★ บังคับ กัน ticker ไทยชนหุ้น US เคส AIT/ORI) — ได้บล็อก chart+ป้าย+สี พร้อมวาง (= แหล่งราคาที่ 1) · **ใบ v3: บล็อก chart/ราคา/ป้าย % ไม่ต้องวางที่ไหน** — อยู่ใน sidecar `.queue/prep/<SYM>.json` แล้ว `report.js save` รวมเข้าใบให้เอง (บรรทัด "วางใน report-data" ในผลลัพธ์ script = ใบ v2)
  - UPDATE → ราคา/กราฟ/MOS ถูก patch มาแล้วโดย runbook (บล็อก "บันทึกจาก runbook" ใน prompt บอกไว้) — **รันซ้ำเฉพาะเมื่อบันทึกบอกว่ายังไม่ได้ patch**: `node tools/update-prices.js --write --force --closed <SYMBOL>` (ปลอดภัยแล้ว — price-flags มี lock) · **ไม่มีบล็อก "บันทึกจาก runbook" ใน prompt = ยังไม่ได้ patch ⇒ รัน `node tools/update-prices.js --write --force --closed <SYM>` ตามเดิม** — patch ราคา header/วันที่ราคา/กราฟ/ป้าย %/gauge.cur/MOS/pxIn/stock-meta ลงไฟล์เดิมให้เลย (= แหล่งราคาที่ 1) · ราคาหลุดขอบ gauge script ขยาย `gauge.min/max` ให้เอง — แต่ถ้า **FV เปลี่ยน** ต้องแก้โซน scale (MOS 20/30 = FV×0.8/0.7) เองใน STEP 5B ตามเดิม · **ใบ v3 (มี reports/<SYM>.json): ไม่รัน update-prices ไม่ว่ากรณีใด** — market.* เป็นของ cron/controller (บันทึกจาก runbook บอกว่าสดหรือยัง · ยังไม่สด = controller pre-patch ก่อน spawn) → ไปต่อ STEP 5U
- **EPS(TTM)/forward / P/E / ปันผล / เป้านักวิเคราะห์ / 52wk + งบย้อนหลัง 5 ปี — แหล่งเดียวจบ**: `fetch-fundamentals`
  - **★ เช็คก่อนรัน: prompt มีบล็อก `FUNDAMENTALS` พร้อมตัวเลขจริงแล้ว → ห้ามรันซ้ำ** ใช้เลขนั้น cross-verify ได้เลย (controller รันมาแล้ว — รันซ้ำ = เสีย turn เปล่า วัดจริง 13 ก.ค. 2569: worker 3/3 รันซ้ำทั้งที่ block ครบ) · บล็อกว่าง/ไม่มีตัวเลขเท่านั้น → รันเอง: `node tools/fetch-fundamentals.js <SYMBOL> [--th]` ใน batch เดียวกับ script ราคาข้างบน
  - output = Yahoo quoteSummary + StockAnalysis พร้อมบรรทัด Δ เทียบสองแหล่ง **+ ตารางงบ 5 ปี + TTM [3]** (รายได้/margin/NI/EPS/FCF/shares/cash/debt/D-E/ROE) — ใช้เขียน section งบ/แนวโน้ม/scenario ได้เลย **ห้าม WebFetch หน้า financials/balance-sheet/ratios/cash-flow/statistics ของ stockanalysis ซ้ำ** (จูนรอบ 5: เดิม leak 3-6 call/หุ้นตรงนี้)
  - script ล่มแหล่งไหน (ขึ้น ✗) → WebFetch targeted เฉพาะแหล่งนั้นแทน (host ที่ใช้ได้/ห้ามลอง → ลิสต์ใน STEP 2) — prompt:
    > "Return ONLY these as short lines, no prose: current price + as-of date, EPS (TTM), forward P/E, dividend/yield, analyst target, 52-week range, latest fiscal period."
- เก็บเข้า context เฉพาะ **ตัวเลขสรุป** ไม่เก็บ HTML ดิบ · แหล่ง authoritative 2 อันพอ อย่ายิง 5

## STEP 2 — cross-source verify (บังคับก่อนเขียนตัวเลข — gate ตรวจความจริงไม่ได้)

- **ราคา**: Yahoo (script STEP 1) vs StockAnalysis ต่าง ≤~2% → ผ่าน · ระบุ "ราคา ณ วันที่ + แหล่ง" ในรายงาน
- **EPS(TTM)**:
  - NEW → ต้อง **≥2 แหล่งอิสระ** — `fetch-fundamentals` ให้ครบแล้ว (Yahoo + StockAnalysis = 2 แหล่ง) · ยิง WebFetch เพิ่ม**เฉพาะเมื่อ**แหล่งใดล่ม (✗) หรือเลขสองแหล่งขัดกัน
  - UPDATE → EPS จาก StockAnalysis ≈ EPS ในรายงานเดิม (±2%) = ยังไม่มีงบใหม่ **ถือว่ายืนยันแล้ว** (ค่าเดิมผ่าน 2 แหล่งรอบก่อน) · ต่างเกินนั้น = มีงบใหม่ → ยืนยันแหล่งที่ 2 เหมือน NEW
- **host สำหรับ WebFetch สำรอง** (วัดจริงเวฟ robotics 13 ก.ค. 2569 ตอน Yahoo ล่มทั้งเวฟ): ที่ใช้ได้จริง = `stockanalysis.com`, `google.com/finance` (+Yahoo เมื่อไม่ล่ม) · **ห้ามลอง** `wsj.com` / `marketwatch.com` (โดน block เสมอ) · **เลี่ยง** `nasdaq.com` / `barchart.com` (timeout บ่อย) — host นอกลิสต์นี้ = เสีย turn เปล่า
- ราคาต่าง >5% หรือ EPS ขัดกัน → **หยุด** — worker: รายงานกลับ controller · session หลัก: คงใบเดิมแล้วหาแหล่งที่สามผ่าน Bot Search · **อย่าเดา อย่าเผยแพร่**
- หุ้นยาก (IPO <1 ปี / spinoff / split / cyclical) → normalize EPS ให้ถูกก่อนเขียน (cyclical ใช้ EPS เฉลี่ยรอบวัฏจักร ไม่ใช่ peak)

## STEP 3 — Fair Value (เลือก ≥2 วิธีให้เหมาะกับหุ้น → เฉลี่ยเป็น FV + กรอบ FV_LOW–FV_HIGH)

| วิธี | สูตร | เหมาะกับ |
|---|---|---|
| **P/E Valuation** | EPS(TTM หรือ normalized) × P/E เป้าหมาย (อิงค่าเฉลี่ยประวัติ/กลุ่ม) | หุ้นกำไรปกติแทบทุกตัว |
| **DDM / Gordon Growth** | D₁/(r−g) | หุ้นปันผลสม่ำเสมอ · REIT ใช้คู่ NAV |
| **Justified P/BV** | (ROE−g)/(r−g) × BVPS | ธนาคาร/การเงิน (คู่ Residual income) |

- (v2) ธนาคาร → เน้น P/BV + Residual income · REIT → DDM/NAV (Occupancy/DPU) · หุ้นไม่ปันผล → ตัด DDM ใช้ P/E + DCF/Justified P/BV · หุ้นขาดทุน → ตัดการ์ด P/E + `stock-meta.pe/roe = null`
- (v2) gate เช็คคณิตเฉพาะวิธีชื่อ "P/E" (E21) และ "Justified P/BV" (E22) — ตั้งชื่อวิธีให้ตรงถ้าใช้
- (v2) **เซลล์ P/E เขียนสัญลักษณ์สกุลเงินของใบ (`stock-meta.currency` — USD → `$` · THB → `฿`) นำหน้า EPS เสมอ** (`EPS adj. $8.44 × P/E 20x` / `EPS ฿2.10 × P/E 15x` — ขึ้นต้นด้วยปี parser จะคว้าปีเป็น EPS)
- (v2) ★ **การ์ด P/E ที่โชว์ตัวคูณ "ที่วัดได้"** (ราคาเฉลี่ยของปีงบที่ผ่านมา ÷ EPS ของปีนั้น) **ต้องมี `วัดได้` / `measured` / `ราคาเฉลี่ย ÷` ใน LABEL ของการ์ด** — ไม่งั้น healer ราคา (`patchDerived`) จะคำนวณใหม่ด้วยราคา spot แล้วทับเลขที่วัดจริง · การ์ดที่ label เป็น Forward / NTM / FY…E คือ spot ÷ EPS ล่วงหน้า อัปเดตตามราคาได้ถูกต้อง
- **(v3)** สิ่งที่ตรงกันของ 4 ข้อข้างบน: หุ้นขาดทุน → ไม่ใส่ขา `pe`/การ์ด `pe` (schema ตัดสิน `stock-meta.pe` จาก `eps` เอง) · ชื่อวิธี = `method` ของขา (`pe`/`pbv`/`ddm`/…) ไม่ใช่ข้อความ · สกุลเงินมาจาก `currency` ของใบ ไม่ต้องพิมพ์นำหน้า EPS · การ์ด "วัดได้" = `multipleSource: 'median5y'/'median10y'` ใส่ `medianWindow` (ไม่มีป้ายให้พิมพ์)
- ★ **เฉลี่ย FV ต้องถ่วงตาม "ตระกูลสมมติฐาน" ไม่ใช่ตามจำนวนวิธี (กฎ 0.4c-bis)** — **DDM กับ Justified P/BV ใช้ (r,g) ชุดเดียวกัน = ตระกูลเดียว นับได้เสียงเดียว** ⇒ ถ้าใช้ 3 วิธีคือ P/E + DDM + Justified P/BV ให้คิดเป็น `FV = (P/E + ค่าเฉลี่ยของ DDM กับ JPBV)/2` **ไม่ใช่เฉลี่ยทั้งสามตรง ๆ** (ไม่งั้นสมมติฐาน r/g ชุดเดียวจะถ่วง 2 ต่อ 1 เหนือขาที่ยึดตลาด) · วิธีที่เหลือในตระกูลเดียวกันเขียนเป็น **"บริบท"** ในย่อหน้า full-disclosure · **ต่างกันเกิน 2.0 เท่า ⇒ ห้ามเฉลี่ยเลย** ใช้ขายึดตลาดเป็น headline (กฎ 0.4c) → `docs/quality-gate.md` §0.4c
- ★ **วัดได้จริงตระกูลเดียว (ไม่มีขายึดตลาดเลย) — อนุญาต (เจ้าของตัดสิน 22 ก.ย. 69, RULE-TENSION-001)**: ข้อยกเว้นของกฎ "ต้องมีอย่างน้อย 1 วิธีที่ไม่รับ (r,g) เป็น input" (`docs/quality-gate.md` §0.4) — E17 ยังบังคับ ≥2 การ์ด `.vmethod` เหมือนเดิม แต่ทำได้โดยใช้ **2 การ์ดตระกูลเดียวกัน** (เช่น DDM + Justified P/BV ทั้งคู่ (r,g) หรือ EV/Sales + P/S ชุดราคา/รายได้เดียวกัน) — เงื่อนไข **ต้องครบทั้ง 3 ข้อ**: (1) แต่ละการ์ดต้องเขียนกำกับชัดใน mdesc ว่า **"ตระกูลเดียวกัน นับเป็นหนึ่งเสียง"** (2) ต้องมีย่อหน้า full-disclosure สรุป FV/กรอบ + เหตุผลว่าทำไมไม่มีขายึดตลาด (3) **ต้องมีบรรทัดความไวเสมอ** (เงื่อนไขของการอนุญาต ไม่ใช่แค่บางกรณี): ตระกูล (r,g) → `FV ที่ r ± 0.5pp` (โดยเฉพาะเมื่อ `r − g` แคบกว่า ~5pp ที่ตัวคูณไวมาก) · ตระกูลตัวคูณ (P/S, EV/Sales ฯลฯ) → `FV ที่ตัวคูณ ± ช่วงประวัติที่วัดจริง` (เช่น เปอร์เซ็นไทล์ 25/75 ของมัธยฐานย้อนหลัง) — **★ ไม่ใช่ทางลัดเลี่ยงกฎ `|MOS| > 40% ต้องมีพยานที่ไม่ใช่ (r,g)` (§8 ชั้น 0)** ถ้า MOS เกิน 40% ยังต้องหาขาที่ไม่ใช่ (r,g)/ตระกูลเดียวมายืนยันเสมอ (ดูเคส GULF ที่แก้ด้วย SOTP แทนการใช้ข้อยกเว้นนี้) — เคสอ้างอิงที่ทำถูกแล้ว: `VLTO` (ตระกูล DCF — บรรทัดความไวสองด้าน กรณีฐาน/ระมัดระวัง) · `PDYN` (ตระกูลตัวคูณ — บรรทัดความไวสองด้าน ต่ำ/สูง) — **`COCOCO` ไม่ใช้เป็นแบบ**: บรรทัดความไวที่มีชี้ทางขึ้นอย่างเดียว (ROE/payout/g สูงขึ้น → FV สูงขึ้น) ไม่มีด้านลง จึงไม่ตรงเงื่อนไข (3) เต็มรูป — ต้องเติมด้านลงก่อนอ้างอิงเป็นแบบ
- ★★ **ตัวคูณเป้าหมายห้ามลอกมาจากตัวคูณปัจจุบัน (สมอตายวนกลับ · กฎ 0.4e · `W18`)** — "P/E เป้าหมาย ~36x เพราะใกล้เคียง P/E ปัจจุบัน 36x" ทำให้ขานั้น**คืนราคาตลาดกลับมาโดยโครงสร้าง** อ่านแล้วเหมือนมี valuation แต่บอกไม่ได้ว่าถูกหรือแพง (เคส ODFL 9 ก.ย. 69: ขาห่างราคา 0.1% · gate เดิมผ่าน 43/43) · เส้นแบ่งคือ **"ตัวตั้ง/ตัวคูณมาจากราคาวันนี้ไหม"** — ย้อนคำนวณ EBITDA จาก EV/EBITDA ปัจจุบัน หรือถอด EPS จาก ราคา ÷ fwd P/E ก็เข้าข่ายเดียวกัน
  ⇒ **ตัวคูณต้องมีสมอที่วัดจริง**: มัธยฐานย้อนหลังของหุ้นตัวเอง (controller ส่งมาให้ในบล็อก `=== ตัวคูณมัธยฐานย้อนหลัง: <SYM> ===` ใต้ FUNDAMENTALS — ถ้ามี **ห้ามประมาณเอง ห้ามรันซ้ำ**) หรือ peer ที่วัดจริง · อ้างตัวคูณปัจจุบันเป็น **บริบทเปรียบเทียบ** ได้ แต่ห้ามเป็นที่มาของเป้า
- **MOS** = (FV − ราคา)/FV · จุดซื้อ MOS20 = FV×0.8, MOS30 = FV×0.7 · metric อื่นปรับตามเซกเตอร์ได้อิสระ (gate บังคับแค่ครบ 8 section + เลขสอดคล้องกันเอง)

## STEP 4 — คาดการณ์ผลตอบแทน 3 ปี (Bear / Base / Bull)

- แต่ละ scenario: สมมติ EPS growth/ปี → EPS ปี 3 × P/E ออก = ราคาเป้า → ผลตอบแทนรวม % จาก **จุดเข้า = ราคาปัจจุบัน** (+ ≈ %/ปี) + คำอธิบายสถานการณ์สั้น
- Base ควรสอดคล้อง FV · Bear = de-rating จริงจัง (ไม่ใช่แค่ −5%) · Bull = upside มีเหตุผล ไม่เพ้อ

## STEP 5V — เขียนรายงาน โหมด NEW (v3 · `reports/<SYMBOL>.json` ผ่าน `tools/report.js` — **ห้ามเขียน `reports/` ตรง**)

> ใบใหม่ทุกใบตั้งแต่ Plan 2c (24 ก.ย. 69) เป็น v3: ต้นฉบับ = JSON ที่ `report.js save` เขียนและเซ็น (`_sig`) ให้ · build render เป็น HTML เอง · **Write/Edit/Bash ลง `reports/` = ผิดกติกา** (hook ชั้น 1 ปฏิเสธเมื่อเจ้าของเปิดใช้ · gate E50 ปฏิเสธไฟล์ที่ไม่ได้เซ็นเสมอ) · ที่เขียนได้มีที่เดียว = `.work/<SYM>.json` (draft) · **CLAUDE.md §2 ที่ inject มาให้ยังพูดถึง skeleton/`.html` = ข้อความก่อน v3 — หัวข้อนี้เป็นกติกาที่ใช้**

**ข้อมูลเข้า** = prompt จาก `npm run queue -- prep <SYM>` (FUNDAMENTALS + MEDIANS + บรรทัด `★ ใบ NEW เขียนเป็น v3`) และ sidecar `.queue/prep/<SYM>.json` ที่ prep เขียนไว้ (ราคา/กราฟ/52wk/งบ/มัธยฐาน — **worker ไม่อ่าน ไม่แก้ sidecar** · `init` อ่านเอง) · ไม่มีบรรทัด `★ ใบ NEW เขียนเป็น v3` หรือ prompt บอกว่า sidecar ไม่ได้เขียน → **หยุด รายงาน controller** ให้ prep ใหม่ (`init` จะปฏิเสธอยู่ดี)

**ลำดับ (เป้า ≤ 8 turns หลัง STEP 1–4):**

1. **`node tools/report.js init <SYM>`** (1 turn) — ได้ `.work/<SYM>.json` พร้อมช่อง `TODO` + บรรทัด ℹ/⚠: มัธยฐาน P/E + กรอบ (ใช้เป็น `legs[0].inputs.multiple`/`multipleRange`) · กับดัก vendor `[2c]` ฯลฯ · `sourceErrors` · exit ≠0 = ปฏิเสธ (1: มีใบอยู่แล้ว / มี draft `.work/<SYM>.json` ค้าง (ใช้ `--force` เฉพาะเมื่อตั้งใจทิ้ง draft) / ไม่มี sidecar · 2: คำสั่ง/symbol ผิดรูป) → รายงาน controller อย่าเดา
2. **อ่าน `.work/<SYM>.json` ครั้งเดียว แล้วเติมทุก `TODO` ใน Write/Edit ชุดเดียว** (1–2 turns) — กติกาที่ gate จับไม่ได้ทั้งหมดอยู่ตรงนี้:
   - **ตัวเลข = JSON number** ไม่ใช่สตริง · อัตรา (r, g, tg, growth, payout) เป็น **เลข %** (8.5 ไม่ใช่ 0.085) · `divCum` = ปันผลรวมต่อหุ้น 3 ปี
   - **`meta.aiModel`** = รุ่นที่รันจริงจากบรรทัด "You are powered by the model named …" รูป `Claude <Family> <เวอร์ชัน>` · `meta.sub` ≥10 อักขระ คำโปรยธุรกิจจริง · `meta.headerTags` 0–2 · `meta.sources[2]` = แหล่งที่ 3 ที่ใช้จริง · `meta.priceNote` ถ้า init ทิ้ง TODO (ราคา 2 แหล่งต่าง >2%) · **TH: ยืนยันกระดานที่ set.or.th** — Yahoo ให้ `exchange: "SET"` ทั้ง SET และ mai ⇒ mai ต้องแก้เป็น `"MAI"` เอง · `exchange` เป็น TODO = เติมจากแหล่งปฐมภูมิ
   - **ทุกขา `legs[]`**: `method` (`pe`/`pbv`/`ddm`/`ddm2`/`dcf`/`ri`/`fcfyield`/`ps`/`evsales`/`evebitda`/`pfcf`/`pffo`/`declared`) · `label` ธรรมดา (ห้าม `{ } < >`) · **`inputs` ครบชุดของ method นั้นตาม `S.LEG_INPUTS`** (`tools/v3/schema.js`) — ขาที่ init ทิ้ง `method: TODO` มี `inputs: {}` ว่าง **ต้องเติมเอง** (เช่น `ddm` = `{g, r}` · `dcf` = `{g1, years1, tg, r, rfCurrency}` · `declared` = `{value, basis}`) — จุดที่ e2e ล้มครั้งแรก · `role: "fv"` (ขาที่เข้าเฉลี่ย) หรือ `"context"` (ขาเปรียบเทียบ — ห้ามเข้าเฉลี่ย · `multipleSource: "current"` ใช้ได้เฉพาะ context) · **`family` บนทุกขา `fv`** (`rg` = ddm/ddm2/dcf/ri/pbv {g,r}/multipleSource justified (ทุกตัวคูณ)/declared rnpv · `market` = ตัวคูณที่วัดจริง (pe/ps/evsales/evebitda/pfcf/pffo/pbv ที่ multipleSource ≠ justified) · `asset` = declared sotp/nav · declared other/fcfyield = เลือกเองแล้วเขียนเหตุผลใน note) — **ไม่ใส่ = ขาถ่วงเท่ากันเงียบ ๆ ขัดกฎ 0.4c-bis** (STEP 3) · ขาเดียวกันตระกูล (r,g) ต้อง `family: "rg"` ทั้งคู่ · `note` = ที่มาของสมมติฐาน
   - **`legs[0].inputs.multiple` มาจาก MEDIANS** (บรรทัด ℹ ของ init) **ไม่ใช่ P/E ปัจจุบัน** (W18) · `multipleSource: "median5y"` + `medianWindow` ตามที่ init ใส่ · ตัวคูณปัจจุบันเป็นบริบทได้ในขา `context` เท่านั้น
   - `scenarios.cases[3]` = `growth` %/ปี · `exitMultiple` · `divCum` · `desc` · `scenarios.note` — Base สอดคล้อง FV · Bear de-rating จริง (STEP 4)
   - ขา `declared` basis sotp/nav ต้องมี `inputs.extrasRef` ชี้ตาราง `extras[]` ที่มี `sumCol` (E52 ตรวจผลรวม ±1%) — รูปตารางดู `tools/v3/schema.js` (extras) · หุ้นขาดทุน (EPS ≤ 0): เติม `scenarios.driver`/`exitMetric` ตามค่าที่ TODO ระบุ (ห้ามใช้ eps/pe)
   - `prose` 8 ช่อง · `catalysts`/`risks` ≥3 · `analyst.rating` ถ้า TODO · `fundamentals.epsBasis` แก้ถ้าฐานไม่ใช่ GAAP TTM (`adj-ttm`/`fy`/`ifrs`) · `fundamentals.epsForward` เติมเองเมื่อ init ไม่ใส่เพราะกับดัก `[2c]` (ใช้ **FY ถัดไปจริง** ไม่ใช่ FY ถัดไปอีกปี)
   - **ห้ามเขียน** `market` · `_sig` · `meta.themeLegacy` · `{{rd:…}}` (ไวยากรณ์ v2 = E51) · `fvWeights` (ปล่อย null ให้ family ถ่วง — ใส่เองเฉพาะกรณี 0.4c ที่ต้องอธิบาย) · markup ใน prose ได้แค่ `<b> <i> <br>` และ `**…**`
3. **สีแบรนด์**: `node tools/pick-brand.js <SYM> "#hex" --auto` **ครั้งเดียว** (เลือก hex จาก `tools/brand-colors.md` · ชนแล้วสคริปต์สลับเฉดให้เอง) — **ไม่ต้อง copy theme/GDOTS** ที่มันพิมพ์ (ใบ v2) · save/build อ่าน `tools/seeds.json` เอง · prompt มี "=== BRAND … ลง seeds.json แล้ว" = ข้ามขั้นนี้ · ห้ามแก้ seeds.json มือ
4. **`node tools/report.js show <SYM>`** (1 turn) — ตาราง token ทุกตัวพร้อมค่าที่ render (`{{px}}` `{{fv}}` `{{fvLow}}` `{{fvHigh}}` `{{mos}}` `{{mos20}}` `{{mos30}}` `{{upside}}` `{{pe}}` `{{yield}}` `{{mcap}}` `{{chg}}` `{{priceDate}}` `{{baseEps}}` `{{analyst.target}}` `{{analyst.pct}}` `{{scn.bear|base|bull.tgt|ret|div|end|exit}}` `{{leg1..4}}` `{{leg1..4.multiple}}` `{{analysisDate}}` `{{range52w.lo|hi}}` …) — **ตัวเลขผูกราคา/FV/MOS/เป้า/ขา/ฉาก ทุกตัวใน prose/note/desc/hint/catalysts/risks ต้องเป็น token** ไม่ใช่เลขพิมพ์เอง (กติกา B จับแค่ทศนิยมตรงเป๊ะ — เลขจำนวนเต็ม `MOS 16%` หรือค่าขา `$86.80` หลุด gate แต่ **ยังผิดกติกา** และจะค้างเมื่อราคาเปลี่ยน) · เลขที่มีหน่วย (M/B/ล้าน/พันล้าน) พิมพ์ได้ · เลขประวัติที่บังเอิญเท่าค่าปัจจุบัน → `{{lit:<ตัวเลขตามที่จะแสดง>}}` เช่น `{{lit:$86.80}}` + `meta.litReasons["$86.80"]` = เหตุผล ≥5 อักขระ (ข้อความใน lit คือสิ่งที่พิมพ์บนหน้า — ห้ามใส่ชื่อตัวแปร) · ≤2 ตัวไม่งั้น W30
5. **`node tools/report.js save <SYM>`** (1–2 turns) — พิมพ์ **ทุก** error พร้อม path ในรอบเดียว (`✗ [E51] legs[1].inputs.value: …`) → แก้ทุกจุดใน Edit ชุดเดียวแล้ว save ใหม่ · `⚠ [กติกา B] path: "…" ใกล้ {{tok}}` = แปลงเป็น token · ผ่าน = `✓ reports/<SYM>.json — FV … · MOS …` และไฟล์ถูกเซ็นแล้ว · **`save ✓` = gate ของ worker จบ** — **ไม่ต้องรัน `npm test -- <SYM>`** (มันรัน gate ตัวเดียวกันแต่ปล่อย `v2:E40` ที่แดงเสมอจนกว่า controller จะ `tag-apply`) · ห้ามแก้ `reports/<SYM>.json` ที่ save แล้วด้วยมือ — แก้ draft แล้ว save ใหม่ (save ปฏิเสธ `--light` บนใบใหม่)
6. **คืนงาน**: `reports/<SYM>.json` บันทึกแล้ว · FV/กรอบ/MOS · แหล่งที่ใช้ · `meta.aiModel` ที่ประทับ · hex ของ seed · บรรทัด `TAGS: <slug> <slug>` (1–3 slug จากรายการในบล็อก `=== TAGS` ของ prompt · **ตัวแรก = ธุรกิจหลัก** — **ห้ามเขียน `tags.json`**) · **ไม่ git** — controller เป็นคน `tag-apply` → `postcheck` → ship

**คำเตือน gate ที่จะเห็นบ่อย**: `E51 … sentinel TODO` (เติมไม่ครบ/ใส่สตริงในช่องตัวเลข) · `E51 legs[i].inputs.<k>` (inputs ไม่ครบชุดของ method) · `E51 legs: family` (ขา fv มี family ไม่ครบ/ไม่ตรง method) · `E17` (ขา fv <2) · `W18` (ตัวคูณเป้า ≈ ตัวคูณปัจจุบัน ≤7% — เปลี่ยนที่มาของตัวคูณ) · `W25` (forward P/E ≈ ตัวคูณเป้า — ถ้าเป็นความบังเอิญของหุ้นตัวนั้น คงขามัธยฐานแล้วเขียนกำกับใน note) · `W32` (|MOS|>40% ต้องมีขา fv ที่ไม่ใช่ rg) · `W31` (มีตัวเลขเงินไม่มีหน่วยที่ไม่ใช่ token แม้ตัวเดียว — แปลงเป็น token หรือ {{lit:}}) · `meta.themeLegacy: ไม่มีสีแบรนด์` (ยังไม่รัน pick-brand)

## STEP 5U — เขียนรายงาน โหมด UPDATE / UPDATE-LIGHT ของใบ v3 (`reports/<SYMBOL>.json` ผ่าน `tools/report.js` — **ห้ามเขียน `reports/` ตรง**)

> ใช้เมื่อ prompt มีบรรทัด `★ ใบ v3 UPDATE …` หรือ `★ ใบ v3 UPDATE-LIGHT …` (Plan 4a · 25 ก.ย. 69) · กติกาเดียวกับ STEP 5V ทุกข้อ (JSON number · token · family · `meta.aiModel` ของรอบนี้) ต่างที่จุดเริ่ม = ใบเดิม ไม่ใช่ sidecar · **ราคา/กราฟ/52wk (`market.*`) เป็นของ cron** — worker ไม่แตะ ไม่รัน `update-prices` (บันทึกจาก runbook บอกว่าสดหรือยัง · ยังไม่สด = controller pre-patch ให้ก่อน spawn) · ไม่รัน `pick-brand` (สีอยู่ใน seeds.json แล้ว) · `apply-edits.js`/`{{rd:…}}`/Write/Edit ลง `reports/` = ผิดกติกา (E50 ปฏิเสธไฟล์ที่ไม่ได้เซ็น)

**ลำดับ (เป้า ≤ 6 turns หลัง STEP 1–4):**

1. **`node tools/report.js export <SYM>`** (1 turn) — ได้ `.work/<SYM>.json` = ใบเดิมตัด `market` + `_sig` · มี draft ค้าง = exit 1 (ใช้ `--force` เฉพาะเมื่อตั้งใจทิ้ง draft เดิม) · อ่าน draft ครั้งเดียวพร้อม `node tools/report.js show <SYM>` (ตาราง token + ค่าที่ render จากราคาสดของ cron)
2. **แก้ทุกจุดใน Edit ชุดเดียว** (1–2 turns):
   - **UPDATE เต็ม**: ประเมิน EPS/FV/มุมมองใหม่ตาม STEP 2–4 → แก้ `fundamentals.*` · `legs[].inputs`/`note` · `fvWeights` (เฉพาะ 0.4c) · `scenarios` · `prose` 8 ช่อง · `catalysts`/`risks` · `analyst` · `meta.analysisDate` = วันนี้ (ISO · ปี ค.ศ. ในช่องนี้ — render แปลงเป็น พ.ศ. ตาม `dateEra`) · `meta.aiModel` = รุ่นที่รันจริง · **ทบทวน tag** (คืน `TAGS:` บรรทัดเดียว ค่าตั้งต้นคงเดิม — STEP 5B ข้อ 4)
   - **UPDATE-LIGHT**: แก้ได้เฉพาะ allowlist ของ `--light`: `meta.analysisDate` · `meta.aiModel` · `meta.sources` · `meta.priceNote` · `analyst.*` · `fundamentals.dps` · ทุกช่องข้อความที่ `proseFields` คืน (`prose.*` · `text.*` · `meta.sub` · `meta.priceNote` · `metrics.hint` · `metrics.notes.*` · `metrics.custom[].value/.note` · `legs[].note` · `scenarios.cases[].desc` · `scenarios.note` · `catalysts[]` · `risks[]` · `extras[].title/.note/rows` — `tools/v3/prose.js`) — **FV/EPS/ตัวคูณห้ามแตะ** (save --light ปฏิเสธพร้อม path) · LIGHT ยัง "ต้องแก้ไฟล์" เสมอ: `meta.analysisDate` = วันนี้ + `meta.aiModel` + ประโยค verdict/กราฟที่อ้างสถานการณ์เก่า · ไม่แตะ tag
   - เลขผูกราคา/FV/MOS/เป้า/ขา/ฉากใน prose = token เสมอ (`show` บอกชื่อ) · ห้ามพิมพ์ราคาสดเป็น literal (กติกา B/W31)
3. **`node tools/report.js save <SYM>`** หรือ **`save <SYM> --light`** (1–2 turns) — พิมพ์ทุก error รอบเดียว → แก้ draft แล้ว save ใหม่ · ผ่าน = `✓ reports/<SYM>.json — FV … · MOS …` (เซ็นแล้ว) · **`save ✓` = gate ของ worker** — `npm test -- <SYM>` รันได้ (ใบเดิมมี tag แล้ว ไม่แดง `v2:E40`) แต่ไม่บังคับ
4. **คืนงาน**: `reports/<SYM>.json` save ✓ · FV/กรอบ/MOS ใหม่ (หรือ "FV เดิมยืน" ใน LIGHT) · แหล่งที่ใช้ · `meta.aiModel` · บรรทัด `TAGS: คงเดิม` / `TAGS: เปลี่ยน — …` (UPDATE) · **ไม่ git** — controller `postcheck` → `ship`

**ที่ต่างจากใบ v2 (STEP 5B/5C) ที่พลาดบ่อย**: ไม่มี footer "ข้อมูล ณ" ให้แก้ (มาจาก `meta.analysisDate`) · ไม่มี `{{rd:…}}`/E44 (token v3 คือ `{{px}}` `{{fv}}` … ตาม `show`) · ไม่มี `update-prices --write --force` ในงานของ worker · ไม่รัน `pick-brand` (สีอยู่ใน seeds.json แล้ว) · ไม่มี apply-edits

## STEP 5A — (v2 · ใบเดิมเท่านั้น — ใบใหม่ใช้ STEP 5V) เขียนรายงาน โหมด NEW แบบ skeleton (**Write ทั้งไฟล์ครั้งเดียว**)

> ⛔ ตั้งแต่ Plan 2c (24 ก.ย. 69) ใบใหม่ทุกใบเป็น v3 — หัวข้อนี้เก็บไว้เพื่ออ่านกติกา prose/W08/E44 ที่ยังใช้ร่วมกัน ห้ามใช้เขียนไฟล์ · hook ชั้น 1 (เมื่อเจ้าของ paste) ปฏิเสธ · gate ไม่จับ .html ใบใหม่ — controller ตรวจว่าได้ `reports/<SYM>.json` ก่อน ship (ยกเว้นเรื่อง token — v3 ห้าม `{{rd:}}` ใช้ตาราง `report.js show`)

1. **อ่าน** `_template/skeleton-{th|us}.html` ใช้เป็นโครง (TH → `skeleton-th.html` ฿/SET · US → `skeleton-us.html` $/NASDAQ·NYSE) — ห้ามก๊อปรายงานหุ้นอื่น (เลขเดิมจะติดมา) · ห้าม `cp` แล้วไล่แทน token ทีหลัง
2. **เตรียมเนื้อหาให้ครบทุก STEP ก่อนเขียน** — ราคา/chart/ป้าย % จาก script (STEP 1) · FV/MOS (STEP 3) · scenario (STEP 4) · theme/การ์ดทุกใบ/prose 8 section — **หน้าตาบล็อก filled จริงทุกก้อน (report-data · การ์ด vmethod ทุกทรง · gauge+scale · mos-verdict · stock-meta ปกติ+เคส pe:null/ปันผล 0 · ai-model/gdots · px-meta/disc/footer) + สูตรสีแบรนด์ 3 บรรทัด → `docs/templates.md` §"ตัวอย่าง filled (NEW)"** — อ่านที่เดียวจบ
   - **ห้าม Read/grep/sed ไฟล์ใน `reports/` ตัวอื่นทุกกรณี** — ทุกบล็อกที่ต้องใช้อยู่ใน §ตัวอย่าง filled (NEW) ครบแล้ว · หาไม่เจอในนั้น = ใส่ตามแบบตัวอย่างที่ใกล้สุดที่มี แล้วให้ gate จับ (วัดจริง 13 ก.ค. 2569: worker เผา 5–6 turns ขุดรายงาน sibling หา format ที่มีในเอกสารอยู่แล้ว) · ห้ามทดลอง `node -e` หา format เอง
   - **อ่านตาราง `docs/quality-gate.md` ครั้งเดียวทั้ง section** ตอน compose — ห้าม grep กลับไปกลับมาทีละ code (วัดจริง: grep 5 ครั้งก่อนเขียน = turn ทิ้งเปล่า)
3. **Write `reports/<SYMBOL>.html` เต็มใบครั้งเดียว** ตามโครง skeleton ที่อ่านมา — แทนทุก `{{TOKEN}}` ด้วยข้อมูลจริง + ตัด comment "วิธีใช้" หัวไฟล์ออก:
   - **pre-write เช็ค 2 จุดที่สะดุดหลัง Write บ่อยสุด (เช็คตอน compose ถูกกว่าวนลูป test→แก้ 2–4 turns):**
     - **W08**: บรรทัด `ที่มา:` ใน header มีชื่อแหล่ง **≥3** (คั่นด้วย `,` หรือ `•`) + เนื้อหารายงานมีคำว่า **"เป้า/นักวิเคราะห์"** + **"52 สัปดาห์"** + **งวดงบ (FY20xx/ไตรมาส)** ครบทั้งสาม
     - **E21**: ตัวเลขวิธี P/E ต้องคูณลงตัว — `.mval` = EPS × P/E **ตามเลขที่พิมพ์ใน `.mdesc`** (คลาดได้ ≤3%) — กดเครื่องคิดเลขคูณก่อนเขียน อย่าปัดเศษ EPS/P/E ใน mdesc จนคูณแล้วไม่ตรง mval
   - ห้ามเหลือ `{{...}}` ค้าง (gate E13 บล็อก) · ครบ 8 section
  - **ช่อง "ส่วนต่างจากราคา" (vcell หมวด 8) เขียนได้รูปเดียว: `MOS ~ ±X%` เท่ากับ `.big`** — cron เขียนทับทั้งช่องทุกวัน (ระยะ 1 ข้อ D) · คำว่าถูก/แพง/เต็มมูลค่าอยู่ใน `.txt` ของกล่อง verdict
    **ไม่ต้องเลือกสีช่องนี้เอง** — skeleton ให้ `<div class="v">` เปล่า (ไม่มี `style`/class สี) cron จะเติม `class="v bad|ok|good"` ให้เองตาม `mosBand(mos)` ตอน patch รอบแรก (open-items #43) — ห้ามใส่ `style="color:#…"` มือ ไม่งั้นจะชนะ class ด้วย specificity แล้วค้างสีเดิมตลอดไป
   - **v2:** ตัวเลขผูกราคา/FV กรอก**ครั้งเดียว**ใน `report-data.values` (+`fv`) · ช่องที่เป็น `{{rd:…}}` ห้ามกรอก build render ให้ · `stock-meta` ยังเป็นกระจก กรอกให้ตรง values (E30)
   - **★ E44 (error · ใบใหม่ทุกใบตั้งแต่ 14 ก.ย. 2569): ในย่อหน้า (`<p>` `<li>` `.txt` `.hint`) ห้ามพิมพ์ตัวเลขผูกราคาเป็นตัวเลข — ต้องเป็น token**
     `{{rd:px}}` (ราคาปัจจุบัน/ล่าสุด/ตลาด/จุดเข้า) · `{{rd:fv}}` (มูลค่าเหมาะสม/Fair Value) · `{{rd:mos}}` (MOS ปัจจุบัน) · `{{rd:mos20}}`/`{{rd:mos30}}` (โซน MOS 20/30%) · `{{rd:analystTgt}} ({{rd:analystPct}})` (เป้าเฉลี่ยนักวิเคราะห์ + % จากราคา) · `{{rd:upside}}`
     เขียนได้ปกติ: ✅ `ราคาปัจจุบัน {{rd:px}} ต่ำกว่ามูลค่าเหมาะสม {{rd:fv}} ({{rd:mos}}) · รอโซน MOS 20% ที่ {{rd:mos20}}` — ❌ `ราคาปัจจุบัน ฿191 … มูลค่าเหมาะสม ฿195 (MOS ~2%) … MOS 20% (฿156)`
     - **ป้าย "เจ้าของ" ห้ามตามด้วยตัวเลขเด็ดขาด** (`ราคาปัจจุบัน/ล่าสุด/ตลาด/ปิด` · `จุดเข้า` · `MOS/ส่วนเผื่อ ~X%`) — **ไม่มีข้อยกเว้นให้ "ราคาในอดีต"**: E44 ฟ้องแม้เลขนั้นไม่ใช่ค่าของไฟล์ (และ token ก็ตอบแทนไม่ได้) ⇒ จะเล่าราคาในอดีตต้อง**เรียบเรียงประโยคใหม่ให้ไม่มีป้ายนั้น** เช่น `ราคาปิดวันที่ 5 ส.ค. 2569 อยู่ที่ $95.20` (ระบุวัน) ไม่ใช่ `ราคาปิด $95.20`
     - **ป้ายที่ชี้ได้หลายค่ายังพิมพ์ตัวเลขได้ ถ้าเลขนั้นไม่เท่าค่าฐานของไฟล์** (FV ของฉาก sensitivity · เป้าสูงสุด/ต่ำสุดของช่วง · โซน MOS ของ peer · เกณฑ์ "MOS 20%" ที่ไม่มีราคาต่อท้าย) — ⚠ **แต่ถ้ามันบังเอิญเท่ากับค่าฐานเป๊ะ E44 จะฟ้องและ healer จะแปลงเป็น token ให้** (แล้วเลขนั้นจะวิ่งตามค่าฐานตลอดไป) ⇒ เขียนเลขให้ต่าง หรือย้ายประโยคนั้นออกนอก `<p>`/`<li>`/`.txt`/`.hint`
     - **ขอบเขตที่ gate จับได้ ≠ ขอบเขตของกติกา**: ตัวจับต้องการให้ป้ายอยู่ชิดตัวเลข (~10–16 อักขระ ไม่ข้ามคำที่เปลี่ยนเจ้าของ) ⇒ ประโยคยาว (`ราคาปัจจุบันของหุ้นตัวนี้อยู่ที่ $188.00`) **หลุด gate แต่ยังผิดกติกา** — ต้องเขียนเป็น token เหมือนกัน
     - **★ footer "ข้อมูล ณ" ต้องเป็นวันที่เดียวที่ parse ได้** (`ข้อมูล ณ 14 ก.ย. 2569`) — **ห้ามเดือนล้วน** ("มิถุนายน 2569") **ห้ามช่วงข้ามเดือน** ("31 ก.ค. – 2 ส.ค. 2026" · ช่วงวันในเดือนเดียวกัน "22–23 มิ.ย. 2569" ใช้ได้) · เขียนผิดรูป = **W24 ฟ้อง และ E44 ข้ามทั้งใบ** (gate จะไม่บล็อก แต่ใบนั้นหลุดกติกา prose ไปทั้งใบ — คลังมีของจริงแบบนี้อยู่ 12 ใบ — 11 ใบเป็น v2 ที่ W24 ฟ้อง + MU ซึ่งเป็น v1 จึงอยู่นอกขอบเขต W24/E44 โดยดีไซน์)
     เผลอพิมพ์ไปแล้ว: **(1)** `node tools/update-prices.js --heal-derived <SYM>` (ไม่ใส่ `--write`) เพื่อดูว่าจุดไหนตรงทุก byte **(2)** แทนจุดที่เหลือเป็น token เอง **(3)** ค่อยปิดท้ายด้วย `--write` — ★ `--heal-derived --write` เขียนไฟล์ก็ต่อเมื่อ **gate ของไฟล์นั้นสะอาดหมดแล้ว** เหลือ E44 แม้จุดเดียว = ไม่เขียนอะไรเลย (คลังจริง: เคลียร์ได้ในรอบเดียว 27/550 ใบ)
   - **เกณฑ์ความสอดคล้องของเลขทุกตัว (E21/E22 ±3% · โซน MOS W04 · W06 ฯลฯ) อ่านจากตาราง `docs/quality-gate.md` เท่านั้น — ห้ามเปิด/grep `test/check-reports.js` ทั้งก่อนและหลังเขียน** (วัดจริง 13 ก.ค. 2569: worker เผา 8 turns ขุด test/ หา threshold ก่อน Write — ตารางมีเกณฑ์+วิธีแก้ครบทุก code แล้ว)
   - วัดจริงเวฟ robotics 13 ก.ค. 2569: Write ครั้งเดียว = 1 turn + แก้ตามผล `npm test` อีก 1–2 turns ผ่าน gate 37/37 เท่ากัน · เส้นทาง cp+แทนค่าแบบเก่า ~20 turns — **โหมด NEW ห้ามใช้ `apply-edits.js`/Edit ไล่แทนค่าเป็นชุด** (`apply-edits.js` ยังบังคับตามเดิมใน STEP 5B/5C ซึ่งเป็นการแก้ไฟล์เดิมเฉพาะจุด)
- **chart/ป้าย .chg/สี** → วางจากผลลัพธ์ fetch-facts ตรง ๆ (`gauge.min/max` หลุดช่วง `values.px`/`fv` → คำนวณ bounds ใหม่รวม FV — v2 ไม่มี `chart.fairLine` แล้ว engine bake เส้น FV จาก `values.px`/`fv` เอง)
- **4 บล็อกบังคับ**:
  1. `<meta name="ai-model" content="Claude <รุ่นที่รันจริง>">` — **รุ่นที่รันจริง = อ่านจากบรรทัด "You are powered by the model named …" ใน system prompt ของตัวเอง** (เช่น `Claude Sonnet 5`, `Claude Opus 5`) · รูปแบบบังคับ `Claude <Fable|Mythos|Opus|Sonnet|Haiku> <เวอร์ชัน>` (E28) · ห้ามคง `{{AI_MODEL}}` จากโครง ห้ามคัดลอกจากรายงานตัวอื่น — build ใช้ทำเครดิต footer
  2. `<script type="application/json" id="stock-meta">` = `{symbol, currency, price, fairValue, mos, upside, pe, dividendYield, roe}` · **`currency` = ISO 3 ตัว `"USD"`/`"THB"` ไม่ใช่ `"$"`** · เลขต้องตรงกับที่โชว์ในรายงาน
  3. `<div class="sub">` ติดใต้ `</h1>` = **คำโปรยธุรกิจจริง** คั่นด้วย `•` (เช่น `iPhone • Mac • Services`) — ไม่ใช่ "วิเคราะห์หุ้น X" ซ้ำ
  4. ป้าย `.chg` = ผลตอบแทน **รอบปี** `▲ +X.X% (รอบปี)` / `▼ −X.X% (รอบปี)` / `≈ ทรงตัว (รอบปี)` · IPO <1 ปี ใช้ `(ตั้งแต่ IPO)` · % = ผลตอบแทนปลายกราฟ section 2 · สี ขึ้น=เขียว/ลง=แดง (fetch-facts ให้ครบแล้ว)
- **สีแบรนด์** ใน `report-data.theme` เลือกตามลักษณะหุ้น ห้ามปล่อยน้ำเงิน default — เลือก hex ตาม `tools/brand-colors.md` → รัน `node tools/pick-brand.js <SYM> "#hex" --auto` **ครั้งเดียวจบ** (ตรวจสีชน + ลง seeds.json + พิมพ์ theme 8 คีย์และบรรทัด `{{GDOTS}}` ให้ copy — **ชนแล้ว `--auto` สลับเป็นเฉดว่างใกล้แบรนด์สุดให้เองในคำสั่งเดียว** ห้ามเดาเฉดใหม่วนลูปเอง · แบรนด์ร่วมจริงเท่านั้นจึงใช้ `--force`) · ห้ามอ่าน brandtheme.js / ห้าม `node -e` ทดลองเอง / ห้ามแก้ seeds.json มือ
- disclaimer "ไม่ใช่คำแนะนำการลงทุน" + "ราคา ณ วันที่ + แหล่งที่มา" (มีใน skeleton แล้ว — เติมให้ครบ)
- **ติด tag ธีมการลงทุน (บังคับ)** — เลือก 1–3 slug จากรายการในบล็อก `=== TAGS` ของ prompt (ไม่มี → `tags-vocab.json` · ห้ามคิด slug ใหม่) **ตัวแรก = ธุรกิจที่ทำรายได้/กำไรมากสุด และกำหนดหมวดของหุ้น** · เลือกธีมที่แคบที่สุดที่ตรงจริง · กลุ่มปัจจัยขับเคลื่อนใส่ได้เฉพาะลำดับ 2–3 เมื่อเป็นปัจจัยหลักจริง แล้วรายงานท้ายงานเป็นบรรทัด
  `TAGS: <slug> <slug>` — **ห้ามเขียน `tags.json` เอง** (ไฟล์เดียวหลาย writer = entry ทับหาย แบบเดียวกับ `pick-brand.js`)
  controller เป็นคนรัน `node tools/tag-apply.js <SYM> <slug…>` ให้ · ไม่มีธีมไหนตรง → ใช้ธีมใกล้ที่สุด และเขียนต่อท้ายว่า `ขอธีมใหม่: <ชื่อธีม>` ให้ controller เข้าคิว `--request`
  (ไม่คืนบรรทัดนี้ = postcheck/ship ไม่ผ่าน)

## STEP 5B — เขียนรายงาน โหมด UPDATE (แก้เฉพาะจุด) (ใบ v3 → STEP 5U)

1. อ่าน `reports/<SYMBOL>.html` (ราคา/กราฟ/วันที่ราคา สดแล้วจาก STEP 1) → ประเมิน EPS/FV/มุมมอง เปลี่ยนไหม
2. **แก้เฉพาะจุดที่เปลี่ยนจริง** (หลายจุด → รวมยิงใน Bash เดียวผ่าน `tools/apply-edits.js` แบบ STEP 5C ข้อ 3):
   - EPS / FV ทุกวิธี / จุดซื้อ MOS20-30 / scenario + `stock-meta` (fairValue, pe, eps, dividendYield, roe — **(v1) ยกเว้น price/mos/upside ที่ `update-prices.js --write --force` คำนวณให้อัตโนมัติตอนรันซ้ำ** — v2 ดูข้อถัดไป)
   - **v2:** แก้ตัวเลขผูกราคา = `node tools/apply-edits.js reports/<SYM>.html --set fv=<ใหม่> --set values.eps=<ใหม่> …` (ยิงเดี่ยว ๆ ไม่ต้องมี stdin) · **compose กับบล็อก `@@` (prose/การ์ดที่เป็น literal) ในคำสั่งเดียว → ต้องเติมแฟล็ก `--stdin` เสมอ**: `node tools/apply-edits.js reports/<SYM>.html --stdin --set fv=<ใหม่> <<'EOF' … EOF` (ลืม `--stdin` = สคริปต์ไม่อ่าน stdin เลย บล็อก `@@` หายเงียบ ไม่ error — ตั้งใจ กันเดาจังหวะแล้วค้าง/ดรอปข้อมูล) · หลังแก้ `fv` **ไม่ต้อง**รัน update-prices ซ้ำ (`{{rd:…}}` ในเนื้อหา render เอง) · **`stock-meta` บน v2 ซิงก์ให้เองในคำสั่งเดียวกัน**: หลัง `--set`/`--del` ใด ๆ บนใบ v2 สคริปต์รันกระจกตัวเดียวกับ cron (`price/mos/upside/fairValue` คำนวณจาก `values.px` + `fv`) ⇒ `--set fv=<ใหม่>` คำเดียวจบ ไม่ต้องคิด mos/upside เอง · **ห้าม `--set-meta` สี่คีย์นี้บน v2** (สคริปต์ปฏิเสธ — เป็นกระจก เขียนตรงแล้วไม่มีอะไรซิงก์กลับ) · `--set-meta` บน v2 ใช้ได้เฉพาะคีย์ที่ไม่ใช่กระจก: `roe` / `pe` / `dividendYield` (สองตัวหลังคือค่าที่การ์ด P/E / ปันผลที่เลือกโชว์ยืนอยู่ — cron ดูแลต่อจากฐานนั้น)
   - **prose ทุกประโยคที่อ้างเลขเก่า** (จุดเข้า / "แพง~X%" / เป้า / คำบรรยายกราฟ-ทิศทาง) + มุมมอง/catalyst ที่เปลี่ยน
   - **★ E44 มีผลกับใบเก่าทันทีที่แตะ** (re-analysis ทุกโหมดต้องขยับ footer "ข้อมูล ณ" เป็นวันนี้ ⇒ ใบนั้นกลายเป็น "ใบใหม่" ในสายตา gate):
     ตัวเลขผูกราคาใน `<p>`/`<li>`/`.txt`/`.hint` ต้องกลายเป็น `{{rd:…}}` ทั้งหมด (รายการ token + ข้อยกเว้น + ขอบเขตที่ gate จับได้ อยู่ใน STEP 5A ข้อ 3)
     **ลำดับที่ใช้ได้จริง — แก้มือก่อน แล้วค่อย heal ปิดท้าย** (สลับลำดับแล้วจะเสีย turn ฟรี):
     1. `node tools/update-prices.js --heal-derived <SYM>` **ไม่ใส่ `--write`** → ได้รายการจุดที่ literal ตรงกับ token ทุก byte (คลังจริงเฉลี่ย ~30% ของจุด)
     2. แทน**ทุกจุด**เป็น token เองในบล็อก `@@` เดียวกับที่แก้ prose อยู่แล้ว — **เลขที่ค้างอยู่แปลว่าประโยครอบ ๆ ก็อาจไม่จริงแล้ว ต้องอ่านแล้วเขียนใหม่ ไม่ใช่สลับแค่ตัวเลข**
     3. (ถ้าอยากให้เครื่องช่วยปิดท้าย) `--heal-derived --write <SYM>` — ★ ตัวมันเขียนไฟล์ **ก็ต่อเมื่อ gate ของไฟล์นั้นสะอาดหมดแล้ว** เหลือ E44 แม้จุดเดียว = ทิ้งงานที่ heal ไปทั้งไฟล์ ไม่เขียนอะไรเลย (คลังจริง: 27/550 ใบเท่านั้นที่จบในรอบเดียว) ⇒ **อย่านับว่า 30% ถูกแก้ไปแล้ว**
   - **ช่อง "ส่วนต่างจากราคา" (vcell หมวด 8) ห้ามแก้มือ** — รูปเดียวคือ `MOS ~ ±X%` เท่ากับ `.big` และ cron เขียนทับทั้งช่องทุกวัน (ระยะ 1 ข้อ D) · คำว่าถูก/แพงอยู่ใน `.txt` ของกล่อง verdict
   - วันที่วิเคราะห์ footer "ข้อมูล ณ …" = วันนี้ · `meta ai-model` = โมเดลที่รันจริง
   - **รูป footer ต้อง parse ได้เป็นวันที่เดียว** (`ข้อมูล ณ 14 ก.ย. 2569`) — ห้ามเดือนล้วน/ช่วงข้ามเดือน ไม่งั้น W24 ฟ้องและ E44 ข้ามทั้งใบ (ดู STEP 5A ข้อ 3)
   - gauge min/max: ราคาหลุดขอบ script ขยายให้เองแล้วใน STEP 1 — เหลือหน้าที่เดียวคือ **FV เปลี่ยน** → ปรับขอบ/โซน scale ให้สอดคล้อง FV ใหม่
3. **v1: ถ้าแก้ `stock-meta.fairValue`** → รัน `node tools/update-prices.js --write --force --closed <SYMBOL>` ซ้ำ (MOS/upside/ป้าย MOS คำนวณใหม่จาก FV ใหม่ให้เอง — ห้ามแก้เลขพวกนี้มือ) · **v2: ไม่ต้องรันซ้ำ** — ดูข้อ 2 (`--set fv=…` คำเดียว stock-meta ซิงก์ fairValue/mos/upside ให้เอง · `--set-meta` เฉพาะ roe/pe/dividendYield)
4. **ทบทวน tag (บังคับทุกครั้ง):** ค่าตั้งต้นคือ **คงเดิม** — เปลี่ยนได้เฉพาะเมื่อธุรกิจเปลี่ยนธีมจริง
   (ขาย/ซื้อกิจการ · เปลี่ยนธุรกิจหลัก · spinoff) ราคาขยับไม่นับ · รายงานท้ายงานบรรทัดเดียว:
   - `TAGS: คงเดิม`
   - `TAGS: เปลี่ยน — <เหตุผล + ธีมที่ควรเป็น>` (บอกเป็นคำอธิบายได้ ไม่ต้องรู้ slug)
   ต้องการธีมที่ยังไม่มีในคลัง → บอก controller ให้เข้าคิวด้วย `tag-apply.js <SYM> --request "<ธีม>"`

## STEP 5C — โหมด UPDATE-LIGHT (refresh จากคิว price-flags — เป้า ≤10 turns)

> **ใบ v3 → STEP 5U (LIGHT) ไม่ใช่หัวข้อนี้**

ใช้เมื่อ STEP 0 ชี้ UPDATE-LIGHT (ราคาขยับแรงแต่ไม่มีสัญญาณธุรกิจเปลี่ยน) — ทำแค่นี้ **ห้ามรื้อรายงาน/ห้ามคิด FV ใหม่โดยไม่จำเป็น**:

1. **batch เดียว**: (ราคา patch แล้วโดย runbook — ห้ามรัน update-prices ซ้ำ เว้นแต่บันทึกใน prompt บอกว่ายังไม่ได้ patch) · **ไม่มีบล็อก "บันทึกจาก runbook" ใน prompt = ยังไม่ได้ patch ⇒ รัน `node tools/update-prices.js --write --force --closed <SYM>` ตามเดิม** + `node tools/fetch-fundamentals.js <SYM> [--th]` (**ข้าม — ห้ามรันซ้ำ** ถ้า prompt มีบล็อก `FUNDAMENTALS` พร้อมตัวเลขแล้ว) + อ่าน `reports/<SYM>.html`
2. **จุดตัดสิน (กฎใหม่ 22 ก.ย. 69)**: **LIGHT ⇔ ไม่มีงบไตรมาส/ปีที่ประกาศหลังวันที่ footer "ข้อมูล ณ" เดิม** — runbook (`preflight`/`prep`) ตัดสินโหมดให้แล้ว ถ้าหัว prompt บอก UPDATE-LIGHT = FV เดิมยืน ไปข้อ 3 · **FULL** ถ้ามีงบใหม่ · วันงบไม่ทราบ · ราคาขยับ >30% จากวันก่อน · split · ปันผลถูกตัด · ("งบ" = รายไตรมาส/ปีเท่านั้น 8-K/guidance/M&A ไม่นับ — ช่องโหว่ที่รู้แล้ว ⇒ เจอสัญญาณเหล่านี้เองระหว่างทำ **ยกระดับเป็น UPDATE เต็ม** STEP 2→5B)
   - EPS(TTM) vendor ต่างจากใบ >2% = **คำเตือนใน prep เท่านั้น ไม่เปลี่ยนโหมดแล้ว** — prep พิมพ์สองฐาน (EPS ฐานของใบ vs vendor GAAP TTM) ให้ดูว่าต่างเพราะฐานคนละแบบ (adj vs GAAP) หรือเพราะงวดใหม่จริง
   - **UPDATE-LIGHT ยัง "ต้องแก้ไฟล์" เสมอ**: ประทับวันที่ footer ("ข้อมูล ณ") และวันที่ใน disclaimer เป็นวันนี้ · ถ้า gate E44 ยิง (ใบ v2 ที่ footer ผ่าน 2026-09-14) ให้แปลงเลขผูกราคาในย่อหน้าเป็น token `{{rd:…}}` · run LIGHT ที่ไม่แก้อะไรเลย = ไม่ถูกต้อง (ใช้ไม่ได้)
3. **แก้ไฟล์ — 2 turns เท่านั้น**: turn แรก `grep -n` หา**ทุกจุด**ที่อ้างเลขเก่าในไฟล์ (จุดเข้า / "แพง~X%" / คำบรรยายทิศกราฟ / gauge ถ้า script เตือนหลุดช่วง / วันที่ footer / `meta ai-model`) **+ `sed -n 'X,Yp'` ดึงบรรทัดจริงของทุกจุดใน Bash เดียวกัน** → turn ถัดไป apply ทุกจุดใน **Bash call เดียว** ผ่าน `tools/apply-edits.js` (all-or-nothing — จุดไหนหาไม่เจอ/ไม่ unique = ไม่เขียนไฟล์เลย script บอกทุกจุดที่พัง แก้ block แล้วรันใหม่):
   ```bash
   node tools/apply-edits.js reports/<SYM>.html <<'EOF'
   @@
   ข้อความเดิม verbatim (หลายบรรทัดได้ ไม่ต้อง escape)
   @@=
   ข้อความใหม่
   @@end
   @@
   (บล็อกถัดไป — กี่จุดก็ได้ในคำสั่งเดียว · `@@all` แทน `@@` = replace ทุก occurrence)
   @@=
   ...
   @@end
   EOF
   ```
   ⚠ **ข้อความ "เดิม" ใน block ต้อง copy verbatim จากบรรทัดจริง (ผล `sed -n`) — ห้ามพิมพ์จากความจำ/จัดเว้นวรรคใหม่เอง** (วัดจริงเวฟ 25 ตัว 12 ก.ค. 2569: "หาไม่เจอ" 21 ครั้ง เสีย ~2-3 turns/ครั้ง = leak อันดับ 1) · ถ้า fail: error พิมพ์บรรทัดจริงที่ใกล้เคียงสุดมาให้แล้ว — copy ไปแก้ block แล้วรันใหม่ทั้งชุดได้เลย **ไม่ต้อง grep กู้เพิ่ม**
   ⚠ **ห้ามใช้ Edit tool ทีละจุดทีละ turn** — วัดจริง 12 ก.ค. 2569: worker ยิงทีละ turn 12–16 ครั้ง = +~1M cache-read/ตัว กินเป้า ≤10 turns หมด (Edit tool = fallback เฉพาะเมื่อ apply-edits fail ซ้ำ และต้องยิงทุกจุดในข้อความเดียว)
   ⚠ ห้าม grep/สำรวจ `_template/` `build.js` `test/` — สงสัยความหมาย class/gauge → `docs/templates.md` ครั้งเดียวพอ · E/W code จาก gate → `docs/quality-gate.md` เฉพาะ code นั้น
   ⚠ **E44 (ใบ v2 ที่ขยับ footer เป็นวันนี้)**: ตัวเลขผูกราคาในย่อหน้าต้องเป็น `{{rd:…}}` — รวมไว้ใน `grep -n` รอบแรกและบล็อก `@@` รอบเดียวกันนี้เลย (รายละเอียด/รายการ token: STEP 5B ข้อ 2 · STEP 5A ข้อ 3) · อย่าปล่อยให้ไปโผล่ตอน `npm test` แล้วเสียอีก 2 turns
4. `npm test -- <SYM>` **ครั้งเดียว** → เขียว → คืนงาน (ไม่แตะ FV/EPS = ไม่ต้องรัน update-prices ซ้ำ)
5. **ห้ามแตะ tag** — UPDATE-LIGHT คือ "ราคาขยับแรงแต่ไม่มีสัญญาณธุรกิจเปลี่ยน" และ tag เป็น
   ฟังก์ชันของธุรกิจไม่ใช่ของราคา · ถ้ายกระดับเป็น UPDATE เต็ม (EPS เกิน ±2%) ให้ใช้กฎ STEP 5B

## STEP 6 — self-check ก่อนจบ

```
npm test -- <SYMBOL>      # ใบ v2 เท่านั้น — ใบ v3 = report.js save ✓ (NEW: STEP 5V ข้อ 5 · UPDATE: STEP 5U ข้อ 3)
```
**ใบ v2 (UPDATE/UPDATE-LIGHT)**: ต้อง **0 error** (พลาดบ่อย: E13 token ค้าง · E28 ai-model · E29 currency ISO · E32 .sub) · **ใบ v3 NEW: ไม่รันคำสั่งนี้** — `node tools/report.js save <SYM>` ผ่านคือ gate ของ worker (คำสั่ง `npm test` บนใบ v3 ใบใหม่จะแดง `[v2:E40]` เสมอจนกว่า controller จะ `tag-apply` — ไม่ใช่งานของ worker) · **ใบ v3 UPDATE/LIGHT (STEP 5U): `save ✓` คือ gate เช่นกัน — รัน `npm test -- <SYM>` ได้ (ใบเดิมมี tag) แต่ไม่บังคับ** · แดงตรงไหนแก้ให้เขียว · code ไหนไม่เข้าใจ → อ่าน `docs/quality-gate.md` เฉพาะหัวข้อนั้น (**ห้ามขุด `test/check-reports.js`** — วัดจริง: FN เสีย ~12 turns ตรงนี้)
- session หลัก: ต่อด้วย `npm run verify` + auto-push ตาม CLAUDE.md §5
- worker agent: **ห้าม push** — รายงานกลับ controller สั้น ๆ (ราคา/FV/MOS + แหล่งที่ใช้)
