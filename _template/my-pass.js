// my-pass.js — Passkey ของหุ้นของฉัน: ใช้หน้า นิ้ว หรือรหัสเครื่องแทนการพิมพ์รหัส sync · โหลดเฉพาะ /all/my · ใช้คู่กับ _template/my.js (GM)
// ไม่มีบัญชีและไม่ยืนยันว่าเป็นใคร: Passkey ให้ค่าลับประจำตัว (ส่วนเสริม prf ของ WebAuthn) ออกมาในเบราว์เซอร์นี้เท่านั้น แล้วแตกเป็นสองค่า
//   id  = ชื่อสำหรับหาก้อนบนเซิร์ฟเวอร์ (/api/pass) · key = กุญแจ AES-GCM ที่ล็อกรหัส sync ไว้
// เซิร์ฟเวอร์เก็บแค่ก้อนที่ล็อกแล้ว ค่าลับและ key ไม่ถูกส่งออก · เครื่องที่ไม่มี prf ใช้รหัส sync ตามเดิม
var GMPass = function (GM) {
  var W = window, H = location.hostname, RP = H === 'localhost' ? H : /(^|\.)gaohoon\.com$/.test(H) ? 'gaohoon.com' : '', T = W.TextEncoder ? new TextEncoder() : null, S = W.crypto && W.crypto.subtle, pend = null, pc = '';
  var can = !!(RP && S && T && W.PublicKeyCredential && navigator.credentials && navigator.credentials.create), rnd = function (n) { return W.crypto.getRandomValues(new Uint8Array(n)); };
  var ext = function () { return { prf: { eval: { first: T.encode('gaohoon-sync-v1') } } }; };
  var fail = function (c) { var e = new Error(c); e.c = c; return e; };
  var first = function (c) { var r = c.getClientExtensionResults().prf; return r && r.results && r.results.first ? new Uint8Array(r.results.first) : null; };
  // เบราว์เซอร์ที่บอกชัดว่าไม่มี prf = ไม่เสนอ Passkey · ไม่บอก = ลองดูก่อน
  function ready() {
    if (!can) return Promise.resolve(false); if (!PublicKeyCredential.getClientCapabilities) return Promise.resolve(true);
    return PublicKeyCredential.getClientCapabilities().then(function (c) { return c['extension:prf'] !== false; }, function () { return true; });
  }
  function ask(id) {
    return navigator.credentials.get({ publicKey: { rpId: RP, challenge: rnd(32), timeout: 120000, userVerification: 'required', allowCredentials: id ? [{ type: 'public-key', id: id }] : [], extensions: ext() } });
  }
  function keys(prf) {
    return S.importKey('raw', prf, 'HKDF', false, ['deriveBits', 'deriveKey']).then(function (k) {
      var h = function (i) { return { name: 'HKDF', hash: 'SHA-256', salt: T.encode('gaohoon'), info: T.encode(i) }; };
      return Promise.all([S.deriveBits(h('pass-id-v1'), k, 256), S.deriveKey(h('pass-key-v1'), k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])]);
    }).then(function (r) { return { id: [].map.call(new Uint8Array(r[0]), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''), key: r[1] }; });
  }
  function call(m, h, body) {
    if (body) h['content-type'] = 'application/json';
    return fetch('/api/pass', { method: m, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }, function () { throw fail('net'); });
  }
  var bad = function (r) { return fail(r.status === 429 ? 'busy' : r.status === 404 ? 'gone' : r.status === 409 ? 'pmax' : 'net'); };
  var kind = function () { var u = navigator.userAgent; return /iPhone/.test(u) ? 'iphone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'ipad' : /Android/.test(u) ? 'android' : /Macintosh/.test(u) ? 'mac' : /Windows/.test(u) ? 'windows' : 'other'; };
  // ผู้ใช้กดยกเลิก หมดเวลา หรือเครื่องไม่ให้ใช้ → เบราว์เซอร์ตอบ NotAllowedError เหมือนกันหมด แยกไม่ได้
  var code = function (e) { return e && e.c ? e.c : e && e.name === 'NotAllowedError' ? 'cancel' : e && /^(NotSupported|Security|Constraint)Error$/.test(e.name) ? 'noprf' : 'perr'; };
  // ใช้เฉพาะกับอันที่เพิ่งสร้างแล้วผูกไม่สำเร็จ · ห้ามใช้ตอนเข้า เพราะสั่งให้เครื่องลบ Passkey ของผู้ใช้
  var unknown = function (id) { try { if (PublicKeyCredential.signalUnknownCredential) PublicKeyCredential.signalUnknownCredential({ rpId: RP, credentialId: id }).catch(function () {}); } catch (e) {} };
  // สร้าง Passkey ให้รหัสที่เครื่องนี้ใช้อยู่ · label = ชื่อที่จะเห็นในเครื่อง · บางเครื่องให้ค่าลับตอนสร้างเลย บางเครื่องต้องยืนยันอีกครั้ง
  // fresh = ยังไม่มีรายการ: ให้เครื่องสร้าง Passkey ก่อนแล้วค่อยสร้างรายการ กดยกเลิกจึงไม่มีรายการค้าง และ Safari ยังนับว่าเป็นการกดของผู้ใช้
  function make(label, cb, fresh) {
    var c = GM.get().code || ''; if (!c && !fresh) return cb('off'); if (pc !== c) { pend = null; pc = c; } // อันที่ค้างอยู่เป็นของรหัสเดิมเท่านั้น
    var made = pend ? Promise.resolve(pend) : navigator.credentials.create({ publicKey: { rp: { id: RP, name: 'กาวหุ้น' }, user: { id: rnd(16), name: label, displayName: label }, challenge: rnd(32), timeout: 120000, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, extensions: ext() } });
    made.then(function (k) {
      var p = k.getClientExtensionResults().prf, v = first(k); if (v) { pend = k; return v; }
      if (!pend && p && p.enabled === false) { unknown(k.id); throw fail('noprf'); }
      pend = k; return ask(k.rawId).then(function (g) { v = first(g); if (!v) { unknown(k.id); pend = null; throw fail('noprf'); } return v; }, function (e) { throw fail(code(e) === 'cancel' ? 'again' : code(e)); });
    }).then(keys).then(function (k) {
      return c ? k : new Promise(function (yes, no) { GM.start(function (s) { if (s === 'ok' || s === 'back') { c = pc = GM.get().code; return yes(k); } if (pend) unknown(pend.id); pend = null; no(fail(s)); }, 1); });
    }).then(function (k) {
      var iv = rnd(12); return S.encrypt({ name: 'AES-GCM', iv: iv }, k.key, T.encode(c)).then(function (b) {
        var s = '', add = function (a) { for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); }; add(iv); add(new Uint8Array(b));
        return call('PUT', { 'x-list-token': c, 'x-pass-token': k.id }, { w: btoa(s), k: kind() });
      });
    }).then(function (r) { if (r.status === 409 || r.status === 404) { if (pend) unknown(pend.id); pend = null; } if (r.status !== 200) throw bad(r); pend = null; return 'ok'; }).then(cb, function (e) { cb(code(e)); });
  }
  // เข้าด้วย Passkey: ได้รหัส sync กลับมาแล้วเชื่อมเครื่องนี้ (รวมกับหุ้นที่มีอยู่)
  function login(cb) {
    ask().then(function (c) { var v = first(c); if (!v) throw fail('noprf'); return keys(v); }).then(function (k) {
      return call('GET', { 'x-pass-token': k.id }).then(function (r) {
        if (r.status === 404) throw fail('pnone'); if (r.status !== 200) throw bad(r);
        var s = atob(r.w), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
        return S.decrypt({ name: 'AES-GCM', iv: a.subarray(0, 12) }, k.key, a.subarray(12));
      });
    }).then(function (b) { var c = GM.clean(new TextDecoder().decode(b)); if (!c) throw fail('perr'); GM.join(c, cb); }).catch(function (e) { cb(code(e)); });
  }
  // Passkey ที่ผูกกับรหัสนี้: [{ id, d: วันที่เพิ่ม, k: ชนิดเครื่อง }] | null เมื่ออ่านไม่ได้
  function list(cb) { var c = GM.get().code; if (!c) return cb([]); call('GET', { 'x-list-token': c }).then(function (r) { cb(r.status === 200 && Array.isArray(r.p) ? r.p : null); }, function () { cb(null); }); }
  function drop(id, cb) { var c = GM.get().code; if (!c) return cb('off'); call('DELETE', { 'x-list-token': c }, { id: id }).then(function (r) { cb(r.status === 200 ? 'ok' : bad(r).c); }, function () { cb('net'); }); }
  return { ready: ready, make: make, login: login, list: list, drop: drop };
};
