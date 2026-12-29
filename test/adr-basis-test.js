const F = require('../tools/fetch-fundamentals.js');
let bad = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) bad++; };
const page = { fd: { datekey: 0, epsdil: 1, sharesDiluted: 2, bvps: 3, revenue: 1 }, arr: [[4], [5], [6], [7], 'TTM', 0.78, 2231, 4.89] };
const out = F.toAdrBasis(page, 4), row = (p, k) => F.finRow(p, [k])[0];
ok(row(out, 'epsdil') === 3.12 && row(out, 'bvps') === 19.56 && row(out, 'sharesDiluted') === 557.75, 'DEO 1 ADR = 4: EPS/BVPS ×4 · หุ้น ÷4');
ok(row(out, 'revenue') === 0.78 && row(page, 'epsdil') === 0.78, 'แถวอื่นที่ใช้ index ร่วม และหน้าต้นฉบับ ไม่เปลี่ยน');
ok(F.toAdrBasis(page, 1) === page && F.toAdrBasis(page, null) === page, 'ratio 1/null → ไม่แตะ');
ok(F.adrRatio({ quoteEps: 3, tableEps: 0.78, tableShares: 2231e6, sharesOut: 556099281 }).ratio === 4, 'adrRatio: DEO = 4');
process.exit(bad ? 1 : 0);
