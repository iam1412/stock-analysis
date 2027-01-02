// app.js — เว็บติดตั้งลงหน้าจอได้ + โหลดหน้าถัดไปล่วงหน้า + หน้าแรกจากเครื่องเมื่อเน็ตช้า · ต่อท้าย head.js และ home.js (tools/site-app.js) หน้าเว็บจึงไม่ต้องเปลี่ยน · docs/app.md
(function () {
  var d = document, w = window, n = navigator, sw = n.serviceWorker, home = location.pathname === '/';
  var alone = n.standalone || (w.matchMedia && matchMedia('(display-mode: standalone)').matches);
  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function style(css) { var s = el('style'); s.textContent = css; d.head.appendChild(s); }
  if (!d.querySelector('link[rel=manifest]')) { var m = el('link'); m.rel = 'manifest'; m.href = '/manifest.webmanifest'; d.head.appendChild(m); }

  // ── โหลดหน้าถัดไปเมื่อชี้หรือแตะลิงก์ (Chrome, Edge) · prefetch ไม่รันสคริปต์ของหน้านั้น ยอดเข้าชมจึงไม่เพิ่ม · โหมดประหยัดเน็ต = เบราว์เซอร์ไม่ทำเอง
  if (w.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    var r = el('script'); r.type = 'speculationrules';
    r.textContent = JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/api/*' } }, { not: { selector_matches: '[download],[target=_blank]' } }] }, eagerness: 'moderate' }] });
    d.head.appendChild(r);
  }

  // ── หน้าแรกที่เก็บไว้ในเครื่อง (_template/sw.js)
  if (sw && w.isSecureContext) {
    var touched = false, keep = function () { sw.register('/sw.js', { scope: '/' }).then(function () { return sw.ready; }).then(function (g) { if (home && !sw.controller && g.active) g.active.postMessage({ t: 'keep' }); }).catch(function () {}); };
    if (d.readyState === 'complete') keep(); else w.addEventListener('load', keep);
    if (home) {
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (k) { w.addEventListener(k, function () { touched = true; }, { once: true, passive: true }); });
      var bar = null, note = function (text, act) {
        if (!bar) { style('.gh-note{box-sizing:border-box;width:max-content;position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:150;display:flex;align-items:center;min-height:48px;padding:0 20px;border:0;border-radius:24px;background:#102545;color:#fff;font:inherit;font-size:16px;font-weight:600;box-shadow:0 8px 28px #10254555;max-width:calc(100vw - 32px)}button.gh-note{cursor:pointer}.gh-note:focus-visible{outline:3px solid #1557b0;outline-offset:3px}@media print{.gh-note{display:none}}'); }
        else bar.remove();
        bar = el(act ? 'button' : 'div', 'gh-note', text); bar.setAttribute('role', act ? 'button' : 'status'); if (act) { bar.type = 'button'; bar.addEventListener('click', act); } d.body.appendChild(bar);
      };
      var again = function () { location.reload(); };
      sw.addEventListener('message', function (e) {
        var t = e.data && e.data.t;
        if (t === 'same' && bar) { bar.remove(); bar = null; }
        if (t === 'off') note('ออฟไลน์ เห็นข้อมูลครั้งก่อน');
        // ยังไม่ได้แตะอะไร = เปลี่ยนให้เลย · กำลังอ่านหรือพิมพ์อยู่ = ให้กดเอง
        if (t === 'new') { if (!touched && !location.hash && w.scrollY < 50) again(); else note('มีข้อมูลใหม่ แตะเพื่อดู', again); }
      });
      if (sw.controller) sw.controller.postMessage({ t: 'how' });
      w.addEventListener('online', function () { if (bar && bar.tagName === 'DIV') note('กลับมาออนไลน์ แตะเพื่อโหลดใหม่', again); });
    }
  }

  // ── ปุ่มติดตั้งในเมนู: ขึ้นเฉพาะเครื่องที่ติดตั้งได้และยังไม่ได้ติดตั้ง ไม่มีป้ายเด้ง
  if (alone) return;
  var ask = null, btn = null, u = n.userAgent, ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && n.maxTouchPoints > 1);
  function add(act) {
    var nav = d.querySelector('.gh-more nav, .mast details nav'); if (btn || !nav) return;
    style('.gh-app{display:flex;align-items:center;gap:8px;min-height:44px;margin:4px 0 0;padding:0;border:0;border-top:1px solid #d2dff4;background:none;color:#1557b0;font:inherit;font-weight:700;text-align:left;cursor:pointer}.gh-app img{width:24px;height:24px}');
    btn = el('button', 'gh-app'); btn.type = 'button'; var i = el('img'); i.src = '/static/icon.svg'; i.alt = ''; btn.appendChild(i); btn.appendChild(d.createTextNode('ติดตั้งเป็นแอป')); btn.addEventListener('click', act); nav.appendChild(btn);
  }
  function drop() { if (btn) { btn.remove(); btn = null; } }
  w.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); ask = e;
    add(function () { if (!ask) return; var a = ask; ask = null; a.prompt(); a.userChoice.then(function () { drop(); }); });
  });
  w.addEventListener('appinstalled', drop);
  if (ios && !/ Line\/|FBAN|FBAV|Instagram/.test(u)) add(function () {
    var box = d.querySelector('.gh-sheet');
    if (!box) {
      style('.gh-sheet{box-sizing:border-box;width:min(440px,calc(100vw - 24px));margin:auto auto max(12px,env(safe-area-inset-bottom));padding:22px 20px;border:0;border-radius:20px;color:#102545;background:#fff;font-size:16px;line-height:1.5}.gh-sheet::backdrop{background:#10254580}.gh-sheet h2{margin:0 0 6px;font-size:21px}.gh-sheet ol{margin:0;padding:0;list-style:none}.gh-sheet li{display:flex;align-items:center;gap:14px;padding:10px 0}.gh-sheet img{width:52px;height:52px;flex:none}.gh-sheet b{display:block}.gh-sheet small{font-size:14px;color:#4a5b75}.gh-sheet button{width:100%;min-height:48px;margin-top:10px;border:0;border-radius:12px;background:#1557b0;color:#fff;font:inherit;font-weight:700}');
      box = el('dialog', 'gh-sheet'); box.setAttribute('aria-label', 'วิธีติดตั้งกาวหุ้น'); box.appendChild(el('h2', '', 'ติดตั้งใน 3 ขั้น')); var ol = el('ol');
      [['ios-share', 'แตะปุ่มแชร์', 'อาจอยู่ในเมนูจุดสามจุด'], ['ios-add', 'เลือก เพิ่มไปยังหน้าจอโฮม', 'ถ้ามี เปิดเป็นเว็บแอป ให้เปิดไว้'], ['ios-open', 'เปิดกาวหุ้นจากไอคอนใหม่', 'หุ้นที่เก็บไว้ ดึงมาด้วย Passkey หรือรหัส sync']].forEach(function (x) {
        var li = el('li'), g = el('img'), t = el('div'); g.src = '/static/img/site/' + x[0] + '-v1.webp'; g.alt = ''; t.appendChild(el('b', '', x[1])); t.appendChild(el('small', '', x[2])); li.appendChild(g); li.appendChild(t); ol.appendChild(li);
      });
      var c = el('button', '', 'เข้าใจแล้ว'); c.type = 'button'; c.addEventListener('click', function () { box.close(); }); box.appendChild(ol); box.appendChild(c);
      box.addEventListener('click', function (e) { if (e.target === box) box.close(); }); d.body.appendChild(box);
    }
    var more = btn.closest('details'); if (more) more.open = false; if (box.showModal) box.showModal();
  });
})();
