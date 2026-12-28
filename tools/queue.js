#!/usr/bin/env node
'use strict';
/**
 * queue.js — runbook รอบ "เคลียร์คิว price-flags" (WS5 · แทนขั้นความจำ 24 ขั้นใน docs-audit §5)
 *   npm run queue -- preflight              pull --rebase · triage · snapshot ราคาเดิม · pre-patch ทั้งชุด · พิมพ์ขั้นที่ต้องทำเอง
 *   npm run queue -- ship --prepatch        รันทันทีหลัง preflight (ก่อน spawn worker ตัวแรก) — push ราคาที่ patch ให้ tree สะอาด
 *                                            → build/preserve-dates/build → push · กันตัวที่ worker วิเคราะห์ใหม่แล้ว (footer ขยับ/ไฟล์ใหม่)
 *   npm run queue -- prep <SYM>             prep-stock + มัธยฐาน + EPS screen + snapshot diff → .queue/prep/<SYM>.md ของ checkout หลัก (ใช้ร่วมทุก worktree) (prompt)
 *   npm run queue -- postcheck <SYM>        gate + spotcheck + ราคาค้าง + ai-model + pe/roe + footer
 *   npm run queue -- ship <SYM> [--tags …]  verify → commit 1 หุ้น → push · ปิด issue เมื่อคิวว่าง
 *   npm run queue -- ship --migrate "SYM…"   ใบที่ migrate-v3 convert แล้ว → verify → commit "migrate: v3 …" (−.html +.json) → push
 *   npm run queue -- news "SYM…"            ค้นข่าว/งบด้วย Haiku → .queue/news/<SYM>.json (--print = ข้อความมอบงานให้ Bot Search)
 *   npm run queue -- fast "SYM…"            อัปเดตแบบเร็ว (โค้ดคำนวณ · AI ไม่มีเครื่องมือ) · ตัวเสี่ยง → รายชื่อสำหรับ full
 *   npm run queue -- full "SYM…"            โหมดเต็มแบบประหยัด Token (โค้ดเตรียมร่าง · AI แก้เฉพาะจุด) · --classic = prompt เดิม · ผิดเกณฑ์ = ผู้ตรวจ AI ตรวจ/แก้เอง · ไม่ผ่าน = พักไว้ ไม่บันทึก
 *   npm run queue -- full "SYM…" --check    คัดหุ้นที่ผ่านด่านก่อน AI (ไม่เรียก AI ไม่บันทึก) · ใช้ก่อนส่งค้นและก่อนวิเคราะห์
 *   npm run queue -- brief "SYM…"           เทียบใบใหม่กับ HEAD ในหน้าเดียว: ขา มูลค่า ประวัติ SET ธง ข้อความ หลักฐาน (ใช้แทนการเปิดใบ JSON)
 *   npm run queue -- ship --batch "SYM…"    postcheck → verify ครั้งเดียว → commit รายหุ้น → push ครั้งเดียว
 *   npm run queue -- status                 X/Y push แล้ว / รอ push / ยังไม่เริ่ม
 * สิ่งที่ยังต้องทำเอง (script พิมพ์บอกทุกครั้ง): แนวทางหุ้นยาก · spawn worker · ยืนยันเพิกถอน · ชั้น 0 valuation · publish/skip
 */
// parseArgs อยู่นอก IIFE ข้างล่าง ⇒ error ของมัน (`--force=true` = flag ที่ไม่รับค่า) จะไม่ผ่าน .catch ท้ายไฟล์
// ต้องดักเองให้ได้ข้อความเดียวกัน ("✗ …" + exit 1) ไม่ใช่ stack ดิบ
let cmd, has, val, sym, positional;
try { ({ cmd, has, val, sym, positional } = require('./queue/args.js').parseArgs(process.argv.slice(2))); }
catch (e) { console.error('✗ ' + e.message); process.exit(1); }
const usage = `ใช้: npm run queue -- <คำสั่ง> [ตัวเลือก]
  preflight [--no-patch] [--allow-intraday] [--allow-dirty] [--age N] [--no-age] [--light-rule new|legacy]
  ship --prepatch
  ship --batch "SYM SYM…" [--no-push]
  news "SYM SYM…" [--since YYYY-MM-DD] [--jobs N] [--force] [--print --dir <โฟลเดอร์>]
  fast "SYM SYM…" [--jobs N] [--no-news] [--force] [--model id]
  full "SYM SYM…" [--jobs N] [--reason "…"] [--force] [--classic] [--check] [--model id]
  brief "SYM SYM…"
  ship --migrate "SYM SYM…" [--no-push]
  prep <SYM> [--mode NEW|UPDATE|UPDATE-LIGHT] [--brand "#hex"] [--median-spec SYM:TICKER] [--th] [--light-rule new|legacy]
  postcheck <SYM>
  ship <SYM> [--tags "slug slug"] [--message "…"] [--force] [--no-push] (commit เท่านั้น — ไม่ rebase/ไม่ push · flow branch → PR)
  status
  (--light-rule legacy = กฎ LIGHT/FULL เดิม · env LIGHT_RULE=legacy ก็ได้ · ship รับแต่ไม่ใช้)`;

const path = require('path');
const list = () => { const a = [...new Set(positional.join(' ').toUpperCase().split(/[\s,]+/).filter(Boolean))]; if (!a.length) throw new Error(usage); for (const x of a) if (!/^[A-Z0-9][A-Z0-9.\-]*$/.test(x)) throw new Error(`symbol ไม่ถูกรูป: ${x}`); return a; };
const jobs = () => { const n = val('--jobs') == null ? 6 : +val('--jobs'); if (!Number.isInteger(n) || n < 1 || n > 16) throw new Error('--jobs ต้องเป็น 1–16'); return n; };

(async () => {
  if (['prep', 'postcheck', 'ship'].includes(cmd) && sym && /\s/.test(sym)) throw new Error(`${cmd}: รับทีละตัว — ได้ "${sym}" (หลายตัวใช้ ship --batch หรือวนทีละตัว)`);
  switch (cmd) {
    case 'preflight': require('./queue/preflight.js').preflight({ noPatch: has('--no-patch'), allowIntraday: has('--allow-intraday'), allowDirty: has('--allow-dirty'), age: val('--age') != null ? +val('--age') : null, noAge: has('--no-age'), lightRule: val('--light-rule') }); break;
    case 'prep': if (!sym) throw new Error(usage); await require('./queue/prep.js').prep(sym, { mode: val('--mode'), brand: val('--brand'), medianSpec: val('--median-spec'), th: has('--th'), lightRule: val('--light-rule') }); break;
    case 'postcheck': if (!sym) throw new Error(usage); process.exitCode = require('./queue/postcheck.js').postcheck(sym).issues.length ? 1 : 0; break;
    case 'ship': {
      // เช็คก่อน require — สองโหมดนี้คนละงานกัน (ใบเดียว vs ราคาทั้งชุด) ใส่คู่กันแปลว่าพิมพ์ผิด ห้ามเดาให้
      if (has('--prepatch') && sym) throw new Error('ship: ระบุ <SYM> หรือ --prepatch อย่างใดอย่างหนึ่ง');
      const sh = require('./queue/ship.js');
      if (has('--migrate')) {   // Plan 4b: ชุด migrate v2→v3 (4c) — commit เดียวต่อชุด
        if (sym || has('--prepatch')) throw new Error('ship: --migrate ใช้เดี่ยว ๆ (ไม่คู่กับ <SYM>/--prepatch)');
        sh.shipMigrate(val('--migrate'), { noPush: has('--no-push') });
        break;
      }
      if (has('--batch')) {
        if (sym || has('--prepatch')) throw new Error('ship: --batch ใช้เดี่ยว ๆ (รายชื่อใส่ในเครื่องหมายคำพูด)');
        sh.shipBatch(val('--batch'), { noPush: has('--no-push') });
        break;
      }
      if (has('--prepatch')) sh.shipPrepatch();
      else if (sym) sh.shipStock(sym, { tags: has('--tags') ? val('--tags') : null, message: val('--message'), force: has('--force'), noPush: has('--no-push') });
      else throw new Error(usage);
      break;
    }
    case 'news': {
      const N = require('./queue/news.js'), RS = require('./report-source.js'), dir = path.join(__dirname, '..', 'reports');
      const docs = list().map((x) => { const r = RS.load(x, dir); if (!r || !r.doc) throw new Error(`${x}: ไม่มีใบ v3`); return r.doc; });
      const since = val('--since') || docs.map((d) => d.meta.analysisDate).sort()[0];
      const { parsePack, needsNews } = require('./queue/fast.js');
      const { official } = require('./queue/sec.js');
      const { pool } = require('./queue/llm.js');
      const { PREP_DIR } = require('./queue/state.js');
      const { todayBangkok } = require('./queue/footer-date.js');
      const fs = require('node:fs');
      const today = todayBangkok(), print = has('--print'), force = has('--force'), explicitSince = has('--since');
      const outputDir = val('--dir') || N.newsDir();
      const pending = await pool(docs, jobs(), async (d) => {
        const previous = print ? N.readDossier(d.symbol, outputDir) : null;
        if (N.isFresh(previous, today) && !force && !explicitSince) {
          console.log(`✓ ${d.symbol} · ใช้แฟ้มข่าวเดิม`);
          return null;
        }
        const stock = { sym: d.symbol, name: d.meta.company, exchange: d.meta.exchange,
          since: explicitSince ? since : d.meta.analysisDate, previous, needs: N.needs(d, null) };
        if (d.currency !== 'USD' || (force && !print)) return stock;
        const sec = await official(d.symbol, print ? stock.since : d.meta.analysisDate, today);
        let pack = null;
        try { pack = parsePack(fs.readFileSync(path.join(PREP_DIR, d.symbol + '.md'), 'utf8')); }
        catch (_) { /* Missing prep data keeps new filings eligible for a targeted search. */ }
        stock.needs = N.needs(d, sec, pack);
        if (force || (print && explicitSince)) return { ...stock, sec };
        if (needsNews(d, pack, sec)) return { ...stock, sec };
        console.log(`✓ ${d.symbol} · ข้อมูล SEC เพียงพอ ข้ามการค้นซ้ำ`);
        return null;
      });
      const stocks = pending.filter(Boolean);
      if (!stocks.length) break;
      if (print) { console.log(N.prepareRequest(stocks, since, today, outputDir)); break; }
      const rows = await N.searchAll(stocks, since, { jobs: jobs(), force });
      for (const r of rows) console.log(`${r.ok ? '✓' : '✗'} ${r.sym} · ${r.cost} หน่วย Haiku · ${Math.round(r.sec)} วิ${r.err ? ' · ' + r.err : ''}`);
      if (rows.some((r) => !r.ok)) process.exitCode = 1;
      break;
    }
    case 'brief': for (const s of list()) console.log(require('./queue/brief.js').brief(s)); break;
    case 'fast': case 'full': {
      if (has('--check') && (cmd !== 'full' || has('--classic'))) throw new Error('--check ใช้กับ full แบบปกติเท่านั้น');
      const rows = await require('./queue/fast.js').fast(list(), { mode: cmd, jobs: jobs(), noNews: has('--no-news'), force: has('--force'), classic: has('--classic'), check: has('--check'), model: val('--model') || undefined, reason: val('--reason') });
      if (rows.some((r) => r.status === 'FAIL')) process.exitCode = 1;
      break;
    }
    case 'status': require('./queue/ship.js').status(); break;
    default: console.error(usage); process.exit(1);
  }
})().catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
