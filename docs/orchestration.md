# Orchestration — วิเคราะห์หลายตัว/เป็นกลุ่ม (กลไกของกติกา §3 — ฉบับเต็มอยู่ใน skill `stock-controller` · CLAUDE.md §3 = สรุปย่อ)

> ไฟล์นี้คือ "กลไก" ของกติกาใน skill `stock-controller` §3 (`CLAUDE.md §3` = สรุปย่อ) — กฎทั้งหมดอยู่ที่ skill ที่เดียว อ่านไฟล์นี้เมื่อจะรันเวฟจริง
> ขั้นตอนต่อหุ้น = `.claude/skills/stock-analyzer/SKILL.md` · prompt แม่แบบ worker = `_template/agent-prompt.md`

## 1. ก่อนเริ่ม — กันซ้ำ + ความสด

`npm run queue -- preflight` → `ship --prepatch` ทันที ทำให้: `git pull --rebase origin main` · อ่านคิว · **ความสดอ่านจากวันที่ footer "ข้อมูล ณ" ของแต่ละใบ** (ไม่ใช่ `reports.json.updated` — bulk freshHash ชนกันได้ 13 ใบ 9 ก.ย. 2569) · สด ≤7 วัน = ข้าม (ธีม/โควตา → หาตัวใหม่ · ระบุชื่อ → ข้ามพร้อมแจ้ง) · เกิน 7 วัน = UPDATE · ยังไม่มี = NEW · จากคิว price-flags → triage ตาม `tools/queue/triage.js` (PREPATCH = ราคาอย่างเดียว ไม่ส่ง LLM — `mos-sign-flip` ระยะ 1 ข้อ D / LIGHT / FULL / PLUMBING / REJECTED / DELIST)
กันซ้ำข้าม session = push รายตัวผ่าน `npm run queue -- ship <SYM>` (pull --rebase มากับลำดับ push ของทุกตัวอยู่แล้ว)

**`ship <SYM>` ตอน tree มีหลายใบค้าง (โหมดขนาน — worker เสร็จพร้อมกัน)** · แก้ 21 ก.ย. 2569:
- `git pull --rebase` ล้มทันทีเมื่อ tree ไม่สะอาด ⇒ ใบที่ไม่ใช่ใบสุดท้ายจะ **commit แล้วเลื่อน push** (พิมพ์บอก · exit 0 ไม่ใช่ error) แล้วขึ้น origin พร้อมใบถัดไปที่ tree สะอาด — เป็นพฤติกรรมที่ตั้งใจ ไม่ใช่ของเสีย
- สถานะ "push แล้ว" (`shippedAt`) **ถามจาก git** ไม่ใช่จำว่า "ship ตัวนี้ push เอง": `ship`/`status` เรียก `reconcile()` ที่เทียบ `committedSha` กับ `origin/main` (เป็น ancestor ไหม) แล้วตกมาเทียบ `committedSubject` ใน `git log origin/main --since=<วันของรอบ>` เมื่อ rebase เขียน sha ใหม่ ⇒ ใบที่ถูกใบสุดท้ายพา push ไปด้วยไม่ค้าง "รอ push" อีก
- `ship <SYM>` ซ้ำบนใบที่ขึ้น origin แล้ว = **ปรับสถานะให้อย่างเดียว** (ข้าม `npm run verify` และข้ามประตู postcheck — ประตูนั้นเป็นของการเผยแพร่ ไม่ใช่ของการแก้สมุดบัญชี) · stage ว่างแยกสามทางแล้ว: `pushed` / `unpushed` (push ต่อ) / `unknown` (worker ยังไม่ได้เขียนจริง)
- **trailer `Co-Authored-By` มาจากป้ายรุ่นในใบ** (ป้ายรุ่น = v2 `<meta name="ai-model">` / v3 `meta.aiModel` — ship อ่านผ่าน `report-source.metaLite` · รุ่นที่ worker รันจริง ประทับเอง)

## 2. หุ้นยาก — วางแนวทางก่อน spawn

> เกณฑ์หุ้นยาก + effort = skill `stock-controller` §3.2 (ที่เดียว · CLAUDE.md §3.2 = สรุปย่อ)

- controller เขียนแนวทาง valuation ลง prompt worker ก่อน spawn (แทนบรรทัด `<ยังไม่ได้วาง …>` ที่ `prep` พิมพ์ไว้) จากตัวเลขที่ cross-verified แล้ว + ตารางงบย่อ · วางแนวทางไม่ได้ → หยุดถามผู้ใช้
- worker เจอประเด็นยาก*ใหม่*กลางทาง → คืนคำถามกลับให้ controller

## 3. Spawn

- กฎ 1 หุ้น/agent · ขนานได้ · verify รายแบตช์ = skill `stock-controller` §3.3
- prompt = `_template/agent-prompt.md` — STEP 0 กัน cwd-stray + pre-fetch fundamentals/medians อยู่ในไฟล์นั้นแล้ว
- agent fail → ทำ inline ใน main session แทน (inline = fetch + เขียนเอง (v2) · ใบใหม่ = `report.js init/save` (v3))

## 4. Push รายตัว

= CLAUDE.md §5 (worker ห้าม push · controller verify+push)

## 4b. โหมดเร็ว (ใบ v3 ที่มีอยู่แล้ว · ประหยัด token)

`prep <SYM>` ทุกตัว → `queue -- news "SYM…" --print --dir <โฟลเดอร์แชร์>` → ส่งโจทย์ให้ Bot Search → ใช้ `NEWS_DIR` ชี้โฟลเดอร์เดียวกัน → `queue -- fast "SYM…"` → `queue -- full "…"` เฉพาะตัวที่ fast ส่งต่อ → `queue -- ship --batch "…"` (≤25 ใบ/ชุด)

- **fast** = โค้ดใส่งบ TTM + BVPS ลงใบเอง · AI ไม่มีเครื่องมือ รับตัวเลขที่ใช้ประเมินและข้อความพร้อม path แล้วตอบเป็น patch ถ้าแก้ตามผลตรวจ ส่งเฉพาะข้อความที่เกี่ยวข้องให้แก้ · เกณฑ์คัดออก = `LIM`/`preGate`/`postGate` ใน `tools/queue/fast.js`
- **full** = AI ใช้แฟ้มหลักฐานร่วมและกติกา STEP 3–4 ของ SKILL หากหลักฐานไม่พอจะรายงาน `NEED_WEB:` ให้ส่งช่องว่างไปที่ Bot Search · ผลเป็น `REVIEW` = พักไว้ ใบเดิมอยู่ต่อ **เอเจนต์ตามต่อเอง ไม่ส่งให้เจ้าของตรวจ** (`NEED_WEB:` → Bot Search แล้วรันใหม่ · `DEAL:` → `deals.json` · อื่น ๆ อ่านร่างใน `.queue/review` แล้วแก้)
- **ผู้ตรวจอิสระ** `tools/queue/audit.js` (เจ้าของสั่ง 28 ธ.ค. 2569: ไม่ให้งานหยุดรอคน) — ร่างที่ติดเกณฑ์ชั้น 0 ส่งให้ AI อีก prompt ตรวจทีละธง: ผ่านพร้อมหลักฐาน / แก้แล้วคำนวณใหม่ / พักไว้ (สูงสุด 3 รอบ) · โค้ดบังคับเสมอ: \|MOS\| >40% ต้องมีขา P/E ที่โค้ดเทียบกับมัธยฐานรายปีที่วัดได้เอง (ไม่เชื่อป้าย `multipleSource`) ชี้ทางเดียวกันและห่างราคาอย่างน้อยครึ่งหนึ่งของที่ FV ห่าง · ป้าย `median5y` ที่โค้ดยืนยันไม่ได้ (P/E ไม่ตรงค่าที่วัด หรือตัวคูณอื่นที่ AI เปลี่ยนจากใบเดิม) ส่งผู้ตรวจเสมอ · ขาห่างกัน >2 เท่าต้องแก้ · อัตราคิดลดเปลี่ยน ≥1.5 จุดหรือบริษัทแก้งบปีก่อน = ต้องมีหลักฐานจาก Bot Search ในแฟ้มข่าว `checks: [{type:"beta"|"recast", value, url}]` โค้ดนำค่านั้นเข้าใบก่อนคิดอัตราคิดลด และล็อกเบตา/มาร์จิ้นไม่ให้ AI แก้ (`queue news` ขอค่านี้เองผ่าน `needs`) · recast = มาร์จิ้นดำเนินงาน 12 เดือน (%)
- **full ประหยัด Token (ค่าเริ่มต้น)** `tools/queue/lean.js` — โค้ดเขียนข้อความราคา/กราฟ/MOS/แหล่งข้อมูล ใส่ WACC และ FCFF จากงบ SEC (`tools/queue/fcff.js`) แล้วรันตัวตรวจของ `report.js` บนสำเนาก่อนเรียก AI · AI รับเฉพาะข้อเท็จจริงกับข้อความพร้อม path และตอบเฉพาะจุดที่เปลี่ยน · รอบแก้ไม่ส่งข่าวกับข้อความซ้ำ · WACC ใส่คู่กับ FCFF เท่านั้น · FCF ใช้ค่าต่ำกว่าระหว่าง SEC กับตาราง และหนี้สุทธิรวมส่วนได้เสียที่ไม่มีอำนาจควบคุม · อัตราคิดลดเปลี่ยน ≥1.5 จุด = `REVIEW` ให้ตรวจเบตา · EPS ในตารางต่างจากงบ SEC >10% = `REVIEW` โดยไม่เรียก AI · กลับไปใช้ prompt เดิม: `full "…" --classic`
- **อัตราตลาด** `tools/queue/market-rates.json` (พันธบัตร 10 ปี + ERP พร้อมแหล่งและวันที่) ใช้ได้ 45 วัน / 62 วัน เกินนั้นโค้ดไม่ตั้ง WACC เอง ต้องให้ Bot Search ตรวจค่าใหม่แล้วแก้ไฟล์ · ตอนนี้มีเฉพาะ USD เบตา = ค่า 5 ปีรายเดือนที่ Yahoo และ StockAnalysis ตรงกัน (บรรทัด `[2d]` ของ prep · ช่วง 0.3–3) ไม่ใช้ AI ค้น · ไม่มี = ใช้หลักฐาน `checks` หรือเบตาเดิมของใบ · ขา P/BV·DDM·RI ที่ r ต่ำกว่า CAPM จากเบตาที่มีแหล่งเกิน 1.5 จุด โค้ดปรับขึ้นเป็น CAPM (ไม่ปรับลง) · ขา P/E ที่คูณมัธยฐานจากกำไรจริงกับกำไรคาดสูงกว่า TTM เกิน 25% ต้องผ่านผู้ตรวจ · ปันผลที่สองแหล่งตรงกันขยับ `dps` และ D₁ ให้เอง กระโดดเกิน 25% ต้องผ่านผู้ตรวจ · ทุกขาเป็นค่าที่ผู้เขียนตั้งและไม่มีมัธยฐาน P/E = พักก่อนเรียก AI · ข้อเท็จจริงที่ตอบ `NEED_WEB` ใส่ใน `facts[]` ของแฟ้มข่าว · ใบไทยคงอัตราเดิม · ใบไทยไม่มี FCFF จาก SEC จึงตรวจฐาน DCF กับค่าเฉลี่ย 3 ปีในตารางแทน
- ร่าง fast/full แทนราคา EPS มูลค่า และ MOS ที่เป็นค่าล้วนพร้อมป้ายตรงความหมายด้วย token เมื่อเลขตรงกับรายงานเดิม ข้อความอิสระยังเข้ารีวิวตามปกติ ช่วง P/E ใช้ควอไทล์จากตัวคูณรายปีในไฟล์เตรียมงานเมื่อฐานและมัธยฐานตรงกับวิธีเดิมและยังไม่มีกรอบ ร่างใส่หมายเหตุให้ทุกวิธีเมื่อการประเมินมูลค่าใช้ตระกูลเดียว
- **แฟ้มข่าว** `.queue/news/<SYM>.json` (env `NEWS_DIR`) มีอายุ 14 วัน เมื่อใช้ Bot Search ให้รัน `news "…" --print --dir <โฟลเดอร์ที่ Bot Search อ่านได้>` แล้วส่งข้อความที่ได้ครั้งเดียว ระบบสร้างแฟ้มหลักฐานรวมจาก SEC และแฟ้มข่าวเดิม ให้ค้นเฉพาะข้อมูลที่ขาดหรือใหม่กว่าที่เคยตรวจ หากแหล่งเดียวตอบได้หลายข้อ ให้เปิดครั้งเดียวและใช้ร่วมกัน เมื่อ Bot Search เขียนผลในโฟลเดอร์นั้นแล้วให้ใช้ `NEWS_DIR` เดียวกันตอนรัน `fast` / `full` · ไม่มีแฟ้ม = fast ส่งต่อ full · เหตุผลที่มาจากโครงของใบเดิม (วิธีเดียว ค่าพิมพ์เอง override) ไม่ทำให้ต้องค้นเว็บถ้างบตรงกับ SEC และไม่มีเหตุการณ์ใหม่
- **SEC (หุ้น US ที่ยื่น 10-Q/10-K)** `tools/queue/sec.js` — โค้ดดึงวันยื่นงบ · EPS TTM จาก XBRL (ตรวจทาน vendor) · รหัส 8-K ที่กระทบตัวเลขต่อหุ้น · cache ใน `.queue/sec` โดย fast/full ตรวจรายการยื่นงบ SEC ใหม่ก่อนตัดสินใจและใช้ XBRL เดิมได้เมื่อรายการยื่นงบเดิม · env `SEC_USER_AGENT` (ไม่ตั้ง = ชื่อกลาง)
- **กันงานซ้ำ**: งบ SEC เก่ากว่าวันวิเคราะห์ และไม่มีเหตุการณ์ใหม่ใน SEC หรือแฟ้มหลักฐาน = `SKIP` ไม่เรียก AI · ยื่นงบทีหลังแต่ EPS/รายได้ในใบตรงกับตารางและ SEC แล้ว = `SKIP` เช่นกัน บันทึกวันตรวจแยกจากวันวิเคราะห์ คิวตามอายุยังตรวจใหม่ได้ในวันเดียวกันเพื่อรับงบหรือหลักฐานที่เพิ่งเข้ามา · แฟ้มข่าวที่ยังสดไม่ค้นซ้ำ · `--force` = ข้ามทั้งสองข้อ
- ใบใหม่ (NEW) ยังใช้ worker เดิมตาม §3

**อัปเดตงบ 0 Token** เปิดใช้เป็นรายใบสำหรับหุ้น US v3 ที่ผู้ตรวจยืนยันว่า EPS, รายได้ หรือกำไรสุทธิที่อนุญาตให้เปลี่ยนใช้ค่าที่คำนวณจากรายงาน และข้อความกับสมมติฐานเดิมยังใช้ได้ภายในเกณฑ์ fast ทางนี้ใช้งบ SEC งวดใหม่และตัวเลข TTM ที่ตรงกับข้อมูลเตรียมงาน พร้อมแฟ้มหลักฐานของวันรันที่ระบุงวดเดียวกันโดยไม่มีประเด็นต้องตรวจเพิ่ม รหัสตรวจผูกข้อความและสมมติฐานที่ตรวจไว้ และยังต้องผ่านเกณฑ์มูลค่าและ `report.js save` ก่อนบันทึก เครดิตโมเดลเดิมยังอ้างถึงผู้เขียนข้อความ สรุปคิวแสดง Token แยกตามประเภทและจำนวนใบที่บันทึกด้วยกฎ

ตั้งค่าจากร่างของใบที่ตรวจแล้ว ตัวอย่างนี้อนุญาตเฉพาะ EPS

```sh
node tools/report.js export SYMBOL
node -e '
  const fs = require("fs");
  const { reviewHash } = require("./tools/queue/fast.js");
  const [file, ...fields] = process.argv.slice(1);
  const doc = JSON.parse(fs.readFileSync(file, "utf8"));
  doc.meta.autoUpdate = { fields, hash: reviewHash(doc, fields) };
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
' .work/SYMBOL.json eps
node tools/report.js save SYMBOL
```

อัปเดตเฉพาะราคาผ่าน [ทางอัปเดตราคาเดิม](price-refresh.md) ซึ่งอัปเดตกราฟและค่าผูกราคาโดยไม่เรียกโมเดล พร้อมเก็บวันวิเคราะห์เดิม

## 5. Workflow `analyze-wave` — spawn แบบคุม effort ได้ (ทางเลือก)

ใช้เมื่ออยากลด token ของ worker งาน mechanical (effort ต่ำลง = tool calls กระชับ/turn น้อยลง) — `Agent` tool ปกติตั้ง effort เองไม่ได้ · กติกา 1 หุ้น/agent ทุกข้อยังใช้ครบ (skill `stock-controller` §3.2–3.3 · script บังคับ `stocks.length === 1`):

1. controller เตรียม prompt ต่อหุ้นจาก `_template/agent-prompt.md` ตามปกติ (แทน `{{...}}` ครบ รวม `{{FUNDAMENTALS}}`/`{{MEDIANS}}` ที่ pre-fetch มา — ดู §3)
2. เรียก `Workflow` tool:
   ```
   Workflow { name: "analyze-wave",
              args: { stocks: [ {label:"AAPL", prompt:"<prompt เต็ม>"} ],
                      effort: "medium" } }
   ```
   - **เรียก 1 หุ้น/call** (คงพุชรายตัว — workflow คืนผลตอนจบทั้งชุด ส่งหลายตัวใน call เดียวจะพุชคั่นระหว่างตัวไม่ได้) · override รายตัว: `stocks[0].effort`
   - effort ต่อตัว + ขนาน/verify รายแบตช์/ramp เจอ rate limit = skill `stock-controller` §3.2–3.3
   - push ชนกันข้ามรัน **ไม่ใช่ปัญหา** — worker ไม่เคย push อยู่แล้ว controller เป็นคน push ⇒ serialize ผ่าน controller โดยโครงสร้าง
3. แต่ละ call เสร็จ → controller ตรวจผล (คืนสรุปราคา/FV/MOS จาก worker) → verify + push รายตัวตาม §4 → ค่อยเรียกตัวถัดไป

## 6. เกร็ดต้นทุน (วัดจริง 12 ก.ค. 2569 — ดู memory `token-usage-benchmarks`)

- ต้นทุน worker อยู่ที่ **จำนวน turn × ~70k cache-read** ไม่ใช่ output (~3-4k/ตัวเท่านั้น) → เป้า: NEW/UPDATE ~15 turns · UPDATE-LIGHT ≤10 turns
- ฝั่ง controller: cacheR/turn **ไม่คงที่** — โตตาม context (~70k session สั้น → ~139k เมื่อรัน 25 ตัวรวด) — รันยาวได้ ไม่มี chunk/session (CLAUDE.md §4) แต่คุม turn ตัวเองให้น้อย/ตอบสั้นระหว่างเวฟ
- 3 หุ้น ≈ 25k output + ~10M cache-read → เย็นเดียวเคลียร์ได้ ~15 ตัวสบาย ๆ
- ต้นทุน `npm run verify` เองต่ำมาก (วัดจริง ~3.5s @761 รายงาน) → นี่คือเหตุผลที่พุชรายตัว (§4) ทำได้โดยไม่แพง
