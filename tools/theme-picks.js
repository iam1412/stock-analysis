'use strict';

// Secondary tags count too. Keep the primary industry and report timestamps intact.
const MAX_PICKS = 5;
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
].map(([id,title,desc,keys])=>({id,title,desc,keys:keys.split(' ')}));

function recent(date, today, days) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return false;
  const age = (Date.parse(today)-Date.parse(date))/86400000;
  return age >= 0 && age <= days && new Date(date).toISOString().slice(0,10) === date;
}

function screen(rows,today) {
  return rows.filter(r=>{
    const {mos,pe,roe,market} = r.metrics || {};
    const {price,fairValue,currency} = r.quote || {};
    return !r.deal && ((market==='TH' && currency==='THB') || (market==='US' && currency==='USD')) &&
      recent(r.analysisDate,today,90) && recent(r.priceDate,today,7) &&
      [price,fairValue,mos,roe,pe].every(Number.isFinite) && price>0 && fairValue>0 &&
      mos>=10 && mos<100 && Math.abs((1-price/fairValue)*100-mos)<=0.11 &&
      roe>=10 && pe>0;
  }).sort((a,b)=>b.metrics.mos-a.metrics.mos || b.metrics.roe-a.metrics.roe || a.symbol.localeCompare(b.symbol));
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

const css = `
.focus-wrap{margin:24px 0;line-height:1.6;color:#172d50}
.focus-wrap h2{font-size:22px;margin:0 0 8px}
.focus-wrap p{margin:6px 0;font-size:15px}
.focus-wrap a{color:#124e9b;text-underline-offset:3px}
.focus-wrap summary{cursor:pointer;padding:12px 0;font-weight:700}
.focus-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.focus-box{background:white;border:1px solid #cedcf0;border-radius:16px;padding:4px 18px 12px;scroll-margin-top:18px}
.focus-box:target{border-color:#1557b0}
.focus-box summary small{font-weight:400;display:block;color:#415674;margin-top:4px}
.focus-box[hidden],.focus-wrap[hidden]{display:none}
.focus-links{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
.focus-links a{border-radius:8px;background:#edf4ff;padding:7px 10px;font-size:15px;text-decoration:none}
.focus-links a:hover,.focus-row:hover{background:#dfeaff}
.focus-row{display:block;padding:10px 0;border-top:1px solid #d7e1ef;text-decoration:none}
.focus-row span,.focus-row small{display:block;color:#304565;font-size:14px}
.focus-rules{margin:8px 0 12px}
.focus-rules summary{color:#124e9b}
@media(max-width:800px){.focus-grid{grid-template-columns:1fr}.focus-box{padding-inline:12px}}
`;

function rules(today) {
  return `<p>คัด ณ ${today} · MOS ≥ 10% · ROE ≥ 10% · P/E เป็นบวก</p>
  <details class="focus-rules"><summary>วิธีคัดและข้อจำกัด</summary>
  <p>ใช้เฉพาะรายงานที่วิเคราะห์ภายใน 90 วันและมีราคาไม่เกิน 7 วัน ณ วันคัด ตัดหุ้นที่มีดีลซื้อกิจการค้างอยู่ ข้อมูลไม่ครบ หรือ MOS ไม่สอดคล้องกับราคาและมูลค่า เลือกสูงสุด ${MAX_PICKS} ตัวต่อธีม เรียงตาม MOS แล้วตาม ROE จากมากไปน้อย หากเท่ากันเรียงตามชื่อย่อ</p>
  <p><a href="/info/mos">MOS</a> คือส่วนต่างระหว่างมูลค่าประเมินกับราคา เทียบกับมูลค่าประเมิน ตัวเลขนี้ขึ้นกับสมมติฐาน ROE อาจสูงเพราะหนี้หรือส่วนทุนต่ำ และ P/E ต่างอุตสาหกรรมเทียบกันโดยตรงได้ยาก ผลคัดเพื่อศึกษาเพิ่มเติม ไม่ใช่คำแนะนำซื้อขาย</p></details>`;
}

function picks(rows,today,esc) {
  const hits=screen(rows,today);
  if (!hits.length) return '<p>ยังไม่มีหุ้นผ่านเกณฑ์ครบในรอบนี้</p>';
  return `<p>ผ่านเกณฑ์ ${hits.length} ตัว · แสดง ${Math.min(MAX_PICKS,hits.length)} ตัวแรก</p>` +
    hits.slice(0,MAX_PICKS).map(r=>{
      const {market,mos,roe,pe}=r.metrics;
      return `<a class="focus-row" href="/${esc(r.symbol)}"><b>${esc(r.symbol)} · ${market==='TH'?'ไทย':'สหรัฐ'}</b>
        <span>MOS ${mos.toFixed(1)}% · ROE ${roe.toFixed(1)}% · P/E ${pe.toFixed(2)} เท่า</span>
        <small>ราคาวันที่ ${r.priceDate} · วิเคราะห์ ${r.analysisDate}</small></a>`;
    }).join('');
}

function hub(data,vocab,today,esc) {
  const boxes=data.map(g=>{
    const th=g.rows.filter(r=>r.metrics?.market==='TH').length;
    const us=g.rows.filter(r=>r.metrics?.market==='US').length;
    const names=g.keys.map(k=>vocab.get(k).label);
    return `<details class="focus-box" id="focus-${g.id}" data-symbols="${g.rows.map(r=>esc(r.symbol)).join(' ')}" data-find="${esc([g.title,g.desc,...names].join(' '))}">
      <summary>${esc(g.title)}<small>ไทย ${th} · สหรัฐ ${us} · ผ่านเกณฑ์ ${screen(g.rows,today).length} ตัว</small></summary>
      <p>${esc(g.desc)}</p>${picks(g.rows,today,esc)}
      <p>ดูหุ้นทั้งหมดตามธุรกิจ</p><nav class="focus-links">${g.keys.map((k,i)=>`<a href="/tag/${k}">${esc(names[i])}</a>`).join('')}</nav>
    </details>`;
  }).join('');
  return `<section class="focus-wrap" id="focus"><h2>สำรวจ ${data.length} ธีมลงทุน</h2>
    <p>เลือกธีมเพื่อดูหุ้นที่ผ่านเกณฑ์และเปิดรายชื่อแต่ละธุรกิจ หุ้นหนึ่งตัวอยู่ได้หลายธีม นับครั้งเดียวภายในธีมเดียวกัน</p>
    ${rules(today)}<div class="focus-grid">${boxes}</div></section>
    <script>(function(){
      function openTheme(){
        if(!location.hash.startsWith('#focus-'))return;
        var box=document.getElementById(location.hash.slice(1));
        if(box && box.classList.contains('focus-box')){box.open=true;box.scrollIntoView()}
      }
      window.addEventListener('hashchange',openTheme);openTheme();
    })()</script>`;
}

function section(rows,today,esc) {
  return `<section class="focus-wrap"><h2>หุ้นคัดกรองในกลุ่มนี้</h2>${rules(today)}${picks(rows,today,esc)}<a href="/all/tags#focus">สำรวจธีมลงทุนทั้งหมด ›</a></section>`;
}
module.exports={groups,collections,screen,section,hub,css};
