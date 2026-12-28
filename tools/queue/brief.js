'use strict';
/**
 * brief — หน้าเดียวสำหรับตรวจใบที่เพิ่งวิเคราะห์ เทียบกับใบใน HEAD (ใบ JSON เต็มยาวราว 9,000 ตัวอักษรขึ้นไป และเธรดเคยเปิดซ้ำหลายรอบ)
 *   ใบบนดิสก์ไม่ต่างจาก HEAD แต่มีร่างที่พักไว้ → แสดงร่างนั้นพร้อมเหตุผล · อ่านอย่างเดียว ไม่แก้ไฟล์
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const C = require('../v3/compute.js'), S = require('./state.js'), F = require('./fast.js'), A = require('./audit.js'), H = require('./history.js'), NEWS = require('./news.js');
const { todayBangkok } = require('./footer-date.js');
const ROOT = path.join(__dirname, '..', '..');
const n2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-'), cut = (s, n = 700) => { const t = String(s ?? '').replace(/<[^>]+>/g, ''); return t.length > n ? t.slice(0, n) + '…' : t; };
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const FACTS = ['eps', 'bvps', 'dps', 'revenue', 'shares', 'roe', 'grossMargin', 'epsForward', 'beta', 'epsBasis'];

function side(tag, doc, seeds) {
  let v; try { v = C.compute(doc, { seeds }); } catch (e) { return { out: [`${tag} คำนวณไม่ได้: ${e.message.slice(0, 200)}`] }; }
  const legs = doc.legs.map((l, i) => { const { multiple, multipleSource, medianWindow, ...rest } = l.inputs || {}; const extra = Object.keys(rest).length ? ' ' + JSON.stringify(rest) : '';
    return `  [${i}] ${l.method}${l.role === 'context' ? ' (บริบท)' : ''} ${n2(v.legs[i].value)}${multiple != null ? ` · ${multiple}x ${multipleSource || ''} ${medianWindow || ''}` : ''}${extra}${l.override ? ` · override ${JSON.stringify(l.override)}` : ''}${tag === 'ใหม่' && l.note ? ` · ${cut(l.note, 220)}` : ''}`; });
  return { v, out: [`${tag} ${doc.meta.analysisDate} · ${doc.meta.aiModel} · ราคา ${doc.market.px} (${doc.market.priceDate}) · FV ${n2(v.fv)} · MOS ${n2(v.sm.mos)}%`, ...legs] };
}
/** (บริสุทธิ์) old, next = ใบ v3 พร้อม market · held = ผลที่พักไว้ | null */
function render(sym, { old, next, pack, news, held, seeds }) {
  const a = side('เดิม', old, seeds), b = side('ใหม่', next, seeds), out = [`== ${sym}${held ? ' · ร่างที่พักไว้ (ใบบนดิสก์ยังเป็นใบเดิม)' : ''}`, ...a.out, ...b.out];
  if (a.v && b.v) out.push(`FV เปลี่ยน ${((b.v.fv / a.v.fv - 1) * 100).toFixed(1)}%`);
  out.push(`ฐาน ${FACTS.filter((k) => next.fundamentals[k] != null || old.fundamentals[k] != null).map((k) => `${k} ${old.fundamentals[k] === next.fundamentals[k] ? '' : `${old.fundamentals[k] ?? '-'}→`}${next.fundamentals[k] ?? '-'}`).join(' · ')}`);
  if (pack) out.push(`ตาราง TTM ${Object.entries(pack.ttm).filter(([, x]) => x != null).map(([k, x]) => `${k} ${x}`).join(' · ')} · epsFwd ${pack.epsFwd ?? '-'}`,
    `มัธยฐาน P/E ${pack.peMedian ?? '-'} (${pack.peWindow ? 'สิ้นปี SET' : 'ราคาเฉลี่ยรายปี'}) · P/BV ${pack.pbvMedian ?? '-'}`);
  if (news?.history) out.push(`SET ${news.history.map((x) => `${x.date.slice(0, 4)} ราคา ${x.price} P/E ${x.pe ?? '-'} P/BV ${x.pbv ?? '-'} BVPS ${x.bvps ?? '-'}`).join(' | ')}`);
  if (held) out.push(`พักเพราะ ${held.why.map((x) => cut(x, 300)).join(' · ')}`, ...(held.audit || []).slice(-1).map((x) => `ผู้ตรวจ ${x.verdict}: ${cut(x.why, 400)}`));
  if (pack) { const w = A.weak(next, old, pack); out.push(`ขาที่โค้ดยืนยันไม่ได้: ${w.join(' · ') || 'ไม่มี'}`); }
  const P = next.prose || {}, Q = old.prose || {};
  for (const [k, x] of Object.entries(P)) { const list = Array.isArray(x) ? x : [x], was = [].concat(Q[k] ?? []); for (const t of list) if (typeof t === 'string' && !was.includes(t)) out.push(`${k}: ${cut(t, k === 'valuation' || k === 'verdictBody' ? 900 : 260)}`); }
  for (const k of ['oneOffs', 'events', 'facts', 'notFound']) for (const x of news?.[k] || []) out.push(`หลักฐาน ${k}: ${typeof x === 'string' ? cut(x, 220) : cut(Object.entries(x).filter(([f, y]) => f !== 'url' && typeof y !== 'boolean').map(([, y]) => (y && typeof y === 'object' ? JSON.stringify(y) : y)).join(' '), 220)}`);
  return out.join('\n');
}
function brief(sym, o = {}) {
  const old = JSON.parse(execFileSync('git', ['show', `HEAD:reports/${sym}.json`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 })), disk = json(path.join(ROOT, 'reports', sym + '.json'));
  if (!disk) throw new Error(`${sym}: ไม่มีใบ v3`);
  const saved = JSON.stringify(disk) !== JSON.stringify(old), rev = saved ? null : json(path.join(S.DIR, 'review', sym + '.json')), held = rev?.draft ? rev : null;
  const today = o.today || todayBangkok(), news = NEWS.load(sym, today, o.newsDir);
  let pack = null; try { pack = F.parsePack(fs.readFileSync(path.join(S.PREP_DIR, sym + '.md'), 'utf8')); if (disk.region === 'TH') H.apply(pack, news, today); } catch (_) { /* ไม่มี prep ก็ยังเทียบใบได้ */ }
  if (!saved && !held) return `== ${sym} · ใบเดิมไม่เปลี่ยน${rev ? ` · พักเพราะ ${rev.why.map((x) => cut(x, 300)).join(' · ')}` : ''}`;
  return render(sym, { old, next: held ? { ...held.draft, market: disk.market } : disk, pack, news, held, seeds: JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/seeds.json'), 'utf8')) });
}
module.exports = { brief, render };
