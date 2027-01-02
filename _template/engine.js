(function(){
  // escape label/สกุลเงินก่อนฝังใน innerHTML ของ SVG (ค่ามาจาก report-data — กัน <img onerror>/markup หลุดเข้า DOM)
  const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  /* ---------- Price chart ---------- */
  // [label, price] approximate
  const data=__RD_DATA__;
  const cur="__RD_CURSYM__",HL=__RD_HL__;  // สัญลักษณ์สกุลเงิน ($/฿) + ดัชนีจุดที่ไฮไลต์ (ต่อหุ้น) — currency กัน '<'/'>' ที่ validateReportData แล้ว
  const el=document.getElementById("priceChart"),grid=[__RD_GRID__],mm=typeof matchMedia==="function"?matchMedia("(max-width:640px)"):null;
  const draw=()=>{
  // จอแคบ: วาดตามความกว้างจริง 1 หน่วย = 1px ตัวหนังสือจึงไม่หดตามภาพ · วันที่ 4–5 ป้าย · จอกว้างเหมือนเดิม
  const sm=!!(mm&&mm.matches),n=data.length,F=sm?12:11;
  const W=sm?Math.max(280,Math.round(el.getBoundingClientRect().width)||340):920,H=sm?230:300;
  const padL=sm?14+7.3*Math.max(...grid.map(v=>`${cur}${__RD_GRIDVAL__}`.length)):48,padR=16,padT=sm?24:18,padB=sm?42:34;
  const ns=n<12?3:4,at=sm&&n>5?[0,1,2,3,4].map(k=>Math.round(k*(n-1)/ns)):null;
  const min=__RD_MIN__,max=__RD_MAX__;
  const xs=i=>padL+(W-padL-padR)*(i/(data.length-1));
  const ys=v=>padT+(H-padT-padB)*(1-(v-min)/(max-min));
  let path="",area="";
  data.forEach((d,i)=>{const x=xs(i),y=ys(d[1]);path+=(i?"L":"M")+x.toFixed(1)+" "+y.toFixed(1)+" ";});
  area=path+`L${xs(data.length-1).toFixed(1)} ${ys(min).toFixed(1)} L${padL} ${ys(min).toFixed(1)} Z`;
  let svg=`<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="__RD_ACCENT__" stop-opacity=".22"/><stop offset="1" stop-color="__RD_ACCENT__" stop-opacity="0"/></linearGradient></defs>`;
  // gridlines
  grid.forEach(v=>{const y=ys(v);svg+=`<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="#eef1f5" stroke-width="1"/><text x="${padL-8}" y="${y+4}" text-anchor="end" font-size="${F}" fill="#6b7383" font-family="Sarabun">${cur}${__RD_GRIDVAL__}</text>`;});
  // fair value line
  const fy=ys(__RD_FAIRLINE__);svg+=`<line x1="${padL}" y1="${fy}" x2="${W-padR}" y2="${fy}" stroke="#1e8e3e" stroke-width="1.5" stroke-dasharray="6 5"/>`;
  // area + line
  svg+=`<path d="${area}" fill="url(#ag)"/><path d="${path}" fill="none" stroke="__RD_ACCENT__" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
  // points + x labels (ไฮไลต์จุดตาม HL ; จุดสุดท้ายของกราฟ = accent, จุดไฮไลต์อื่น = แดง — กฎสากลทุกรายงาน)
  data.forEach((d,i)=>{const x=xs(i),y=ys(d[1]);const hi=HL.indexOf(i)>=0;
    const far=i===n-1&&sm?"end":"middle",ex=x+(sm&&i===n-1?10:0);   // จอแคบ: ป้ายขวาสุดชิดขอบ ไม่ล้นภาพ
    svg+=`<circle cx="${x}" cy="${y}" r="${hi?5:3.2}" fill="${hi?'#ea4335':'__RD_ACCENT__'}" stroke="#fff" stroke-width="2"/>`;
    if(!at||at.indexOf(i)>=0)svg+=`<text x="${ex}" y="${H-12}" text-anchor="${far}" font-size="${F}" fill="#6b7383">${esc(d[0])}</text>`;
    const near=HL.find(j=>j!==i&&Math.abs(xs(j)-x)<66);   // จอแคบ: จุดไฮไลต์ติดกัน ราคาต่ำกว่าอยู่ใต้จุด · จุดสุดท้ายที่ราคาลงมา ป้ายอยู่ใต้เส้น
    const low=sm&&hi&&(near!=null?data[near][1]>d[1]||(data[near][1]===d[1]&&near>i):i===n-1&&i>0&&data[i-1][1]>d[1]);
    if(hi)svg+=`<text x="${sm&&!i?x-4:ex}" y="${low?y+18:y-12}" text-anchor="${sm&&!i?"start":far}" font-size="${F}" font-weight="700" fill="${i===data.length-1?'__RD_ACCENTD__':'#c5221f'}" font-family="Sarabun">${cur}${__RD_DATAVAL__}</text>`;
  });
  if(mm)el.setAttribute("viewBox",`0 0 ${W} ${H}`);
  el.innerHTML=svg;
  };
  draw();
  if(mm){let w=innerWidth;addEventListener("resize",()=>{if(innerWidth!==w&&el.getBoundingClientRect().width){w=innerWidth;draw();}});}

  /* ---------- Gauge marker positions ---------- */
  const gmin=__RD_GMIN__,gmax=__RD_GMAX__;
  const gpos=v=>Math.max(2,Math.min(98,(v-gmin)/(gmax-gmin)*100));
  document.getElementById("mCur").style.left=gpos(__RD_CUR__)+"%";
  document.getElementById("mFair").style.left=gpos(__RD_FAIR__)+"%";
  // เลื่อนป้ายตามตำแหน่งบนแถบ (ซ้ายสุดชิดซ้าย ขวาสุดชิดขวา) ป้ายจึงไม่ล้นการ์ดบนจอแคบ
  for(const id of ["mCur","mFair"]){const l=document.querySelector("#"+id+" .lab"),m=document.getElementById(id);if(l)l.style.transform="translateX(-"+m.style.left+")";}
  // nudge fair label up to avoid overlap — ป้ายนี้เป็นแค่การตกแต่ง: ไม่มี .lab (skeleton เปลี่ยน/ลบ span)
  // ต้องข้ามเฉพาะการเลื่อนป้าย ห้ามโยนทั้ง IIFE ทิ้ง ไม่งั้นเครื่องคิดเลข MOS ที่อยู่ถัดไปดับยกแผง (กราฟยังขึ้น = ดูเหมือนปกติ)
  const fairLab=document.querySelector("#mFair .lab");
  if(fairLab)fairLab.style.top="__RD_FAIRTOP__";

  /* ---------- MOS calculator ---------- */
  const FV=__RD_FV__;
  const out=document.getElementById("mosOut");
  const inp=document.getElementById("pxIn");
  function calc(){
    const p=parseFloat(inp.value);
    if(!isFinite(p)||p<=0){out.innerHTML="<span style='color:#6b7383'>กรอกราคา…</span>";return;}
    const mos=(FV-p)/FV*100;
    let c,msg;
    if(mos<=-10){c="#c5221f";msg="แพงกว่ามูลค่า — ไม่ปลอดภัย";}
    else if(mos<10){c="#a55a00";msg=mos<0?"ใกล้เคียงมูลค่า — ยังไม่มีส่วนเผื่อ":"ส่วนเผื่อบาง — ยังไม่น่าซื้อ";}
    else if(mos<20){c="#a55a00";msg="พอใช้ — ทยอยสะสมได้";}
    else if(mos<30){c="#137333";msg="น่าซื้อ — โซน Value Investor";}
    else{c="#137333";msg="ถูกมาก — เช็คว่าไม่ใช่ value trap";}
    out.innerHTML=`MOS = <span class="mono" style="color:${c};font-size:18px">${mos>0?'+':''}${mos.toFixed(1)}%</span> &nbsp;<span style="color:${c}">${msg}</span>`;
  }
  inp.addEventListener("input",calc);
  calc();
})();
