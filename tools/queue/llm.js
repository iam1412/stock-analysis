'use strict';
/** เรียก Claude Code แบบเบา (ไม่มี CLAUDE.md/skill/MCP/hook) — อินพุตทาง stdin · คืน { text, usage, sec, err } ไม่ throw
 *  tools = '' (ไม่มีเครื่องมือ) หรือรายชื่อคั่น , เช่น 'WebSearch,WebFetch' · cwd = โฟลเดอร์ว่างนอก repo */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

function ask({ model, effort, system, input, tools, timeoutMs }) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'fast-llm-'));
  const args = ['-p', '--model', model, '--effort', effort || 'medium', '--tools', tools || '', '--system-prompt', system,
    '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json'];
  if (tools) args.push('--allowedTools', tools);
  return new Promise((resolve) => {
    const t0 = Date.now(), c = spawn('claude', args, { cwd });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => { late = true; c.kill('SIGTERM'); }, timeoutMs || 600000);
    const done = (r) => { clearTimeout(timer); fs.rmSync(cwd, { recursive: true, force: true }); resolve({ sec: (Date.now() - t0) / 1000, ...r }); };
    c.on('error', (e) => done({ text: '', usage: {}, err: e.message }));
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
    c.on('close', () => {
      try { const j = JSON.parse(out); done({ text: String(j.result || ''), usage: j.usage || {}, turns: j.num_turns, err: j.is_error ? String(j.result || 'error').slice(0, 300) : null }); }
      catch (_) { done({ text: '', usage: {}, err: late ? 'หมดเวลา' : (err || out || 'ไม่มีผลลัพธ์').slice(0, 300) }); }
    });
    c.stdin.on('error', () => {}); c.stdin.end(input);
  });
}
/** JSON object ตัวนอกสุดในคำตอบ · อ่านไม่ได้ = null */
function parseJson(t) { const s = String(t), a = s.indexOf('{'), b = s.lastIndexOf('}'); try { return a < 0 ? null : JSON.parse(s.slice(a, b + 1)); } catch (_) { return null; } }
/** หน่วยต้นทุนเทียบ: input 1 · เขียน cache 1.25 · อ่าน cache 0.1 · output 5 (สัดส่วนสมมติ ไม่ใช่โควตาจริง) */
const weigh = (u) => Math.round((u.input_tokens || 0) + 1.25 * (u.cache_creation_input_tokens || 0) + 0.1 * (u.cache_read_input_tokens || 0) + 5 * (u.output_tokens || 0));
/** ทำทีละ n งานพร้อมกัน — ผลเรียงตามอินพุต */
async function pool(items, n, fn) {
  const out = []; let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i]); } }));
  return out;
}
module.exports = { ask, parseJson, weigh, pool };
