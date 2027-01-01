'use strict';

const { peerVal, THIN } = require('./site-pages.js');
// Secondary tags count too. Keep the primary industry and report timestamps intact.
const MAX_PICKS = 5;
// สีพื้นการ์ด เรียงตามธีมด้านล่าง
const TINTS = 'dce8ff e0e8fa e2f1ef e2eafd e9e6fd e3f3e9 e4ecfa e4ecff e0f1fb e3ecfb e9eafa e4e7fa dff4f8 fff2d8 e8edfc fce8e6 eaf1dd e5edfa fff0d0 e8f0e9 f0e6fc ffece0'.split(' ');
const groups = [
  ['ai','AI และโครงสร้างพื้นฐาน','ตั้งแต่ชิปและคลาวด์ไปจนถึงผู้พัฒนาโมเดลและแพลตฟอร์มข้อมูล','ai-compute-chip ai-model-developer ai-cloud-infra data-ai-platform ai-datacenter'],
  ['cyber','Cybersecurity','ความปลอดภัยไซเบอร์สำหรับเครือข่าย ข้อมูล และผู้ใช้งาน','cybersecurity'],
  ['health','สุขภาพและยา','โรงพยาบาล ยา เทคโนโลยีชีวภาพ การตรวจโรค และอุปกรณ์แพทย์','private-hospital healthcare-services pharma-branded pharma-distribution biotech-pipeline medical-devices diagnostics-labs consumer-health-otc'],
  ['chips','เซมิคอนดักเตอร์ · Semiconductor','การออกแบบชิป เครื่องมือออกแบบ เครื่องจักร และโรงงานผลิต','chip-design semiconductor-mfg semi-equipment-eda ai-compute-chip'],
  ['robots','หุ่นยนต์และระบบอัตโนมัติ','Robotics ตั้งแต่ระบบควบคุมไปจนถึงการรับรู้สภาพแวดล้อม','robotics-automation autonomous-sensing'],
  ['clean','พลังงานสะอาด','พลังงานหมุนเวียนและไฟฟ้าคาร์บอนต่ำจากนิวเคลียร์','renewable-power nuclear-smr'],
  ['datacenter','ดาต้าเซ็นเตอร์ · Data Center','ศูนย์ข้อมูล ระบบไฟฟ้า เซิร์ฟเวอร์ และระบบระบายความร้อนที่เกี่ยวข้องกับ AI','ai-datacenter ai-power-demand server-hardware'],
  ['cloud','คลาวด์และซอฟต์แวร์','บริการ Cloud และซอฟต์แวร์เฉพาะอุตสาหกรรม','cloud-software vertical-software ai-cloud-infra'],
  ['networks','โครงข่ายดิจิทัล','ผู้ให้บริการโทรคมนาคม อุปกรณ์เครือข่าย และการส่งข้อมูลด้วยแสง','telecom-carrier networking-gear optical-photonics'],
  ['finance','Fintech และการเงินดิจิทัล','ระบบชำระเงินและโครงสร้างพื้นฐานตลาดทุน','fintech-payments market-infrastructure'],
  ['medical','นวัตกรรมการแพทย์','ยากลุ่ม GLP-1 การทดลองทางคลินิก เครื่องมือวิจัย และการผ่าตัด','glp-1 cro-clinical-services life-science-tools surgery-orthopedics'],
  ['space','อวกาศและการบิน','ดาวเทียม โดรน และชิ้นส่วนอากาศยาน','space-satellite drones-unmanned aerospace-supply'],
  ['water','น้ำและสิ่งแวดล้อม','ระบบน้ำและการจัดการของเสีย','water-infrastructure waste-environment'],
  ['grid','โครงข่ายไฟฟ้า','การส่งไฟฟ้า สาธารณูปโภค และความต้องการไฟฟ้าจาก AI','power-grid regulated-utility ai-power-demand'],
  ['tourism','ท่องเที่ยวและการเดินทาง','การท่องเที่ยวไทย โรงแรม สายการบิน และแพลตฟอร์มจองทริป','thai-tourism hotel-lodging airline-travel travel-booking medical-tourism'],
  ['th-consumer','กำลังซื้อในไทย','ธุรกิจที่พึ่งพาการบริโภคภายในประเทศไทย','thai-consumption'],
  ['food','เกษตรและอาหาร','วัตถุดิบการเกษตร โปรตีน อาหารแปรรูป และการส่งออก','agribusiness agri-protein food-export-processing packaged-food'],
  ['shipping','ขนส่งและโลจิสติกส์','บริการขนส่งสินค้า รถบรรทุก และรถไฟ','logistics-freight trucking railroad-freight'],
  ['metals','ทองคำและโลหะ','โลหะมีค่าและโลหะที่ใช้ในอุตสาหกรรม','gold-precious-metals industrial-metals'],
  ['property','REIT และอสังหาฯ ให้เช่า','กองทรัสต์ในคลังสินค้า ที่อยู่อาศัย สำนักงาน สุขภาพ และโครงสร้างพื้นฐาน','reit-datacenter-tower reit-healthcare-lab reit-industrial reit-net-lease reit-office-selfstorage reit-residential'],
  ['media','เกมและสตรีมมิง','เกม อีสปอร์ต และสื่อบันเทิงออนไลน์','gaming-esports media-streaming'],
  ['commerce','อีคอมเมิร์ซและเดลิเวอรี','แพลตฟอร์มซื้อขายออนไลน์และบริการส่งตามสั่ง','ecommerce-platform ondemand-delivery'],
].map(([id,title,desc,keys],i)=>({id,title,desc,keys:keys.split(' '),tint:TINTS[i]}));

function recent(date, today, days) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return false;
  const age = (Date.parse(today)-Date.parse(date))/86400000;
  return age >= 0 && age <= days && new Date(date).toISOString().slice(0,10) === date;
}

function screen(rows,today) {
  return rows.filter(r=>{
    const {mos,market} = r.metrics || {}, pe=peerVal(r,'pe'), roe=peerVal(r,'roe');
    const {price,fairValue,currency} = r.quote || {};
    return !r.deal && ((market==='TH' && currency==='THB') || (market==='US' && currency==='USD')) &&
      recent(r.analysisDate,today,90) && recent(r.priceDate,today,7) &&
      [price,fairValue,mos,roe,pe].every(Number.isFinite) && price>0 && fairValue>0 &&
      mos>=10 && mos<100 && Math.abs((1-price/fairValue)*100-mos)<=0.11 &&
      roe>=10 && pe>0;
  }).sort((a,b)=>b.metrics.mos-a.metrics.mos || peerVal(b,'roe')-peerVal(a,'roe') || a.symbol.localeCompare(b.symbol));
}

function collections(vocab, members, lookup) {
  return groups.map(g=>{
    const keys=g.keys.filter(k=>{
      if (!vocab.has(k)) throw Error('Unknown theme: '+k);
      return members(k).length;
    });
    const rows=[...new Set(keys.flatMap(members))].map(lookup);
    return {...g,keys,rows};
  }).filter(g=>g.rows.length);
}

const shortTitle = g => g.title.split(' · ')[0];
const art = g => `<img src="/static/img/theme/${g.id}-v1.webp" alt="" width="96" height="64" loading="lazy">`;
const passText = n => n ? `${n} ตัวผ่านเกณฑ์` : 'ยังไม่มีตัวผ่าน';

const css = `
.focus-wrap{margin:24px 0;line-height:1.6;color:#172d50}
.focus-wrap h2{font-size:22px;margin:0 0 8px}
.focus-wrap p{margin:6px 0;font-size:15px}
.focus-wrap a{color:#124e9b;text-underline-offset:3px}
.focus-wrap [hidden],.focus-wrap[hidden]{display:none!important}
.focus-rules,.pick-dates{margin:8px 0 14px;font-size:14px}
.focus-rules summary,.pick-dates summary{cursor:pointer;color:#124e9b;font-weight:600;padding:6px 0}
.stock-picks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,184px),1fr));gap:10px;margin:12px 0}
.focus-wrap .focus-row{display:grid;gap:3px;align-content:start;max-width:380px;border:1px solid #d8e5f8;border-radius:14px;background:#f6f9ff;padding:12px 14px;color:#214370;text-decoration:none}
.focus-row:hover{background:#e8f0ff;border-color:#9dbcec}
.focus-row b{font-size:17px;color:#102545}
.focus-row b i{font-size:12px;font-weight:500;font-style:normal;vertical-align:2px;margin-left:6px;padding:2px 7px;border-radius:99px;background:#dfe9fb;color:#274a7c}
.focus-row small{font-size:13px;color:#425879}
.focus-row .mos-value{font-size:27px;line-height:1.25;color:#154e9f;font-variant-numeric:tabular-nums}
.mos-bar{height:9px;border-radius:9px;background:#dde7f8;overflow:hidden}
.mos-bar u{display:block;height:100%;border-radius:9px;background:#2d67c5}
@media(max-width:620px){
.stock-picks{grid-template-columns:1fr}
.focus-wrap .focus-row{max-width:none;grid-template-columns:minmax(0,1fr) auto;column-gap:8px}
.focus-row .mos-label{grid-column:1;grid-row:2}
.focus-row .mos-value{grid-column:2;grid-row:1/3;align-self:center}
.focus-row .mos-bar,.focus-row .mos-more{grid-column:1/-1}
}
`;

const hubCss = `
body{background:#f1f5fc}
header.hdt{background:linear-gradient(120deg,#0c1c39,#153e7e)}
.focus-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));grid-auto-flow:dense;gap:12px;align-items:start}
.focus-box{background:var(--tile);border:1px solid #d2dff4;border-radius:16px;min-width:0;overflow:hidden;scroll-margin-top:14px}
.focus-box>summary{display:grid;grid-template-rows:68px minmax(46px,auto) auto;justify-items:center;align-items:center;text-align:center;padding:12px 8px;min-height:152px;cursor:pointer;list-style:none;color:#102545;line-height:1.4}
.focus-box>summary::-webkit-details-marker,#business summary::-webkit-details-marker{display:none}
.focus-box>summary:hover{background:rgba(255,255,255,.45)}
.focus-box>summary img{width:96px;height:64px;object-fit:contain;mix-blend-mode:multiply}
.focus-box>summary strong{text-wrap:balance}
.focus-box>summary small{font-size:13px;color:#3b5274}
.focus-box[open]{grid-column:1/-1;border-color:#215bbb;background:#fff}
.focus-box[open]>summary{grid-template:auto auto/72px minmax(0,1fr) auto;min-height:0;justify-items:start;text-align:left;background:var(--tile);gap:0 14px;padding:10px 16px}
.focus-box[open]>summary img{width:72px;height:48px;grid-row:1/3}
.focus-box[open]>summary strong{font-size:18px;align-self:end}
.focus-box[open]>summary small{grid-column:2;align-self:start}
.focus-box[open]>summary::after{content:'ย่อ ✕';grid-column:3;grid-row:1/3;font-size:14px;color:#174b99}
.theme-panel{padding:12px 16px 16px}
.focus-links{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 0}
.focus-links a{border-radius:8px;background:#edf4ff;padding:7px 10px;font-size:14px;text-decoration:none}
.focus-links a:hover{background:#dfeaff}
#business{margin-top:34px}
#business>h2{font-size:22px;margin:0;color:#172d50}
#business>p{margin:2px 0 12px;color:#29446a}
.biz-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:dense;gap:10px;align-items:start}
.biz-grid .gsec{margin:0;background:#fff;border:1px solid #d7e4f8;border-radius:14px;padding:10px 14px;min-width:0;scroll-margin-top:14px}
.biz-grid .gsec[open]{grid-column:1/-1;border-color:#215bbb}
.biz-grid summary{cursor:pointer;list-style:none}
.biz-grid .gsec h2{font-size:16px;margin:0}
.biz-grid .gsec h2 small{display:block;margin:0}
.biz-grid .tlist a{background:#f6f9ff;box-shadow:none;border:1px solid #d8e5f8}
.focus-box>summary:focus-visible,.gsec>summary:focus-visible,.focus-row:focus-visible{outline:3px solid #1a5abe;outline-offset:-3px;border-radius:14px}
@media(max-width:980px){.focus-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.biz-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:620px){
.focus-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.focus-box>summary{min-height:140px;padding:8px 6px}
.focus-box[open]>summary{grid-template-columns:52px minmax(0,1fr) auto;gap:0 10px;padding:8px 10px}
.focus-box[open]>summary img{width:52px}
.theme-panel{padding:8px 10px 12px}
.biz-grid{grid-template-columns:1fr;gap:8px}
}
`;

function rules(today) {
  return `<details class="focus-rules"><summary>เกณฑ์คัดหุ้นและข้อจำกัด</summary>
  <p>คัด ณ ${today} · MOS ≥ 10% · ROE ≥ 10% · P/E เป็นบวก</p>
  <p>ใช้เฉพาะรายงานที่วิเคราะห์ภายใน 90 วันและมีราคาไม่เกิน 7 วัน ณ วันคัด ตัดหุ้นที่มีดีลซื้อกิจการค้างอยู่ ข้อมูลไม่ครบ หรือ MOS ไม่สอดคล้องกับราคาและมูลค่า เลือกสูงสุด ${MAX_PICKS} ตัวต่อธีม เรียงตาม MOS แล้วตาม ROE จากมากไปน้อย หากเท่ากันเรียงตามชื่อย่อ หุ้นหนึ่งตัวอยู่ได้หลายธีม</p>
  <p><a href="/info/mos">MOS</a> คือส่วนต่างระหว่างมูลค่าประเมินกับราคา เทียบกับมูลค่าประเมิน ตัวเลขนี้ขึ้นกับสมมติฐาน ROE ที่รายงานไม่ได้ระบุใช้ค่า 12 เดือนจากงบ และอาจสูงเพราะหนี้หรือส่วนทุนต่ำ และ P/E ต่างอุตสาหกรรมเทียบกันโดยตรงได้ยาก ผลคัดเพื่อศึกษาเพิ่มเติม ไม่ใช่คำแนะนำซื้อขาย</p></details>`;
}

function picks(rows,today,esc) {
  const hits=screen(rows,today), top=hits.slice(0,MAX_PICKS);
  if (!top.length) return '<p>ยังไม่มีหุ้นผ่านเกณฑ์ครบในรอบนี้</p>';
  return `<div class="stock-picks">${top.map(r=>{
      const {market,mos}=r.metrics, roe=peerVal(r,'roe'), pe=peerVal(r,'pe');
      return `<a class="focus-row" href="/${esc(r.symbol)}"><b>${esc(r.symbol)}<i>${market==='TH'?'ไทย':'สหรัฐ'}</i></b><small class="mos-label">ราคาต่ำกว่ามูลค่าประเมิน</small><strong class="mos-value">${mos.toFixed(1)}%</strong><span class="mos-bar" aria-hidden="true"><u style="width:${mos.toFixed(1)}%"></u></span><small class="mos-more">ROE ${roe.toFixed(1)}%${r.roeThin?` (${THIN})`:''} · P/E ${pe.toFixed(1)} เท่า</small></a>`;
    }).join('')}</div>
    <details class="pick-dates"><summary>วันที่ของราคาและรายงาน</summary>${top.map(r=>`<p>${esc(r.symbol)} · ราคา ${r.priceDate} · วิเคราะห์ ${r.analysisDate}</p>`).join('')}</details>`;
}

function hub(data,vocab,today,esc) {
  const boxes=data.map(g=>{
    const names=g.keys.map(k=>vocab.get(k).label), n=screen(g.rows,today).length;
    return `<details class="focus-box" id="focus-${g.id}" style="--tile:#${g.tint}" data-pass="${n}" data-symbols="${g.rows.map(r=>esc(r.symbol)).join(' ')}" data-find="${esc([g.title,g.desc,...names].join(' '))}">
      <summary>${art(g)}<strong>${esc(shortTitle(g))}</strong><small>${passText(n)}</small></summary>
      <div class="theme-panel"><p>${esc(g.desc)}${n>MAX_PICKS?` · แสดง ${MAX_PICKS} จาก ${n} ตัว`:''}</p>${picks(g.rows,today,esc)}
      <p>ดูหุ้นทั้งหมดในธีมนี้</p><nav class="focus-links" aria-label="กลุ่มธุรกิจในธีม ${esc(shortTitle(g))}">${g.keys.map((k,i)=>`<a href="/tag/${k}">${esc(names[i])}</a>`).join('')}</nav></div>
    </details>`;
  }).join('');
  return `<section class="focus-wrap" id="focus"><h2>หุ้นคัดมาให้ตามธีม</h2>
    <p>เลือกหุ้นที่ราคาต่ำกว่ามูลค่าประเมินมากที่สุด ไม่เกิน ${MAX_PICKS} ตัวต่อธีม แตะภาพเพื่อดู</p>
    <div class="focus-grid">${boxes}</div>${rules(today)}</section>
    <script>(function(){
      var themes=[].slice.call(document.querySelectorAll('.focus-box'));
      themes.forEach(function(box){
        box.firstElementChild.addEventListener('click',function(e){
          e.preventDefault();
          if(box.open){box.open=false;return}
          show(box);
        });
      });
      function show(box){
        themes.forEach(function(b){b.open=b===box});
        box.scrollIntoView({block:'start'});
      }
      // ลิงก์ตรงมาที่ธีมหรือหมวดธุรกิจ เปิดให้เลย
      function openHash(){
        var box=location.hash.length>1&&document.getElementById(location.hash.slice(1));
        if(!box||box.tagName!=='DETAILS')return;
        if(themes.indexOf(box)>=0)show(box);else{box.open=true;box.scrollIntoView()}
      }
      window.addEventListener('hashchange',openHash);
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',openHash);else openHash();
    })()</script>`;
}

// หน้าแรก: การ์ดภาพลิงก์ไปเปิดธีมในหน้ารวม
const tiles = (data,today,href,esc) => `<nav class="theme-tiles" aria-label="เลือกธีมลงทุน">${data.map(g=>`<a href="${href}#focus-${g.id}" style="--tile:#${g.tint}">${art(g)}<strong>${esc(shortTitle(g))}</strong><small>${passText(screen(g.rows,today).length)}</small></a>`).join('')}</nav>`;

function section(rows,today,esc) {
  return `<section class="focus-wrap"><h2>หุ้นคัดกรองในกลุ่มนี้</h2>${picks(rows,today,esc)}${rules(today)}<a href="/all/tags#focus">สำรวจธีมลงทุนทั้งหมด ›</a></section>`;
}
module.exports={groups,collections,screen,section,hub,tiles,css,hubCss};
