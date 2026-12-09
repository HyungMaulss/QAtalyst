// Script yang disuntikkan ke halaman yang direkam (halaman latihan atau proyek impor).
// Halaman itu berjalan di iframe sandbox tanpa allow-same-origin, jadi satu-satunya jalur keluar
// adalah postMessage ke parent. Parent mengirim { qat: 'mode', mode } untuk mengatur perekaman.
// Mode: idle (tidak mencatat), rec (mencatat langkah), pause (tidak mencatat), inspect (klik = tampilkan locator, aksi dibatalkan).
// Alt+klik saat rec = assertion, bukan klik.
// io (opsional, dipakai ekstensi di tab sungguhan): { post(m), listen(fn) }. Di sana mode awal 'off'
// (setara idle, pintasan tidak diambil) sampai ekstensi menyatakan tab ini tab rekaman.
export function recorderScript(io) {
  if (window.__qaRec) return;
  window.__qaRec = true;

  let mode = io ? 'off' : 'idle';
  const post = io ? io.post : (m) => parent.postMessage({ qat: true, ...m }, '*');
  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const esc = (v) => JSON.stringify(String(v));
  const TEXT_INPUT = /^(text|email|password|search|tel|url|number|date|datetime-local|month|time|week)$/;
  const isTextField = (el) => el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT_INPUT.test((el.type || 'text').toLowerCase())) || el.isContentEditable;
  const isField = (el) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
  const SECRET = /pass|token|secret|otp|pin|apikey|api_key/i;
  const DYNAMIC = /\d{4,}|[a-f0-9]{8,}|^(ember|react|mui|css)-|:r\d/i;
  const NAME_FROM_CONTENT = new Set(['button', 'link', 'heading', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'cell', 'columnheader', 'rowheader', 'gridcell', 'row', 'treeitem', 'tooltip']);
  const ROLE_QS = 'a,button,input,textarea,select,h1,h2,h3,h4,h5,h6,img,[role]';

  function implicitRole(el) {
    const r = el.getAttribute('role');
    if (r) return r.split(' ')[0];
    const t = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (t === 'button' || (t === 'input' && ['button', 'submit', 'reset', 'image'].includes(type))) return 'button';
    if (t === 'a' && el.hasAttribute('href')) return 'link';
    if (t === 'input') {
      const m = { checkbox: 'checkbox', radio: 'radio', range: 'slider', search: 'searchbox', number: 'spinbutton', file: null, hidden: null };
      return type in m ? m[type] : 'textbox';
    }
    if (t === 'textarea') return 'textbox';
    if (t === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (/^h[1-6]$/.test(t)) return 'heading';
    if (t === 'img' && el.getAttribute('alt')) return 'img';
    return null;
  }
  function labelOf(el) {
    if (el.labels && el.labels.length) return norm(el.labels[0].innerText);
    const ids = el.getAttribute('aria-labelledby');
    if (ids) return norm(ids.split(/\s+/).map((id) => document.getElementById(id)?.innerText || '').join(' '));
    return '';
  }
  function accName(el) {
    const aria = norm(el.getAttribute('aria-label'));
    if (aria) return aria;
    const lab = labelOf(el);
    if (lab) return lab;
    if (isField(el)) return el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type) ? norm(el.value) : '';
    if (el.tagName === 'IMG') return norm(el.getAttribute('alt'));
    // Sesuai ARIA, hanya role tertentu yang namanya diambil dari isi teks.
    if (!NAME_FROM_CONTENT.has(implicitRole(el))) return norm(el.getAttribute('title'));
    return norm(el.innerText).slice(0, 80) || norm(el.getAttribute('title'));
  }
  const all = (sel) => { try { return document.querySelectorAll(sel); } catch { return []; } };
  const uniq = (sel) => all(sel).length === 1;

  function cssPath(el) {
    if (el.id && !DYNAMIC.test(el.id) && uniq('#' + CSS.escape(el.id))) return { v: '#' + CSS.escape(el.id), s: 60 };
    for (const a of ['data-test', 'data-qa', 'data-cy', 'name']) {
      const v = el.getAttribute(a);
      if (v && uniq(`${el.tagName.toLowerCase()}[${a}=${esc(v)}]`)) return { v: `${el.tagName.toLowerCase()}[${a}=${esc(v)}]`, s: a === 'name' ? 65 : 95 };
    }
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let part = cur.tagName.toLowerCase();
      if (cur.id && !DYNAMIC.test(cur.id)) { parts.unshift('#' + CSS.escape(cur.id)); break; }
      const sib = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : [];
      if (sib.length > 1) part += `:nth-of-type(${sib.indexOf(cur) + 1})`;
      parts.unshift(part);
      if (uniq(parts.join(' > '))) break;
      cur = cur.parentElement;
    }
    return { v: parts.join(' > '), s: 40 };
  }
  function xpath(el) {
    const parts = [];
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      const sib = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : [];
      parts.unshift(cur.tagName.toLowerCase() + (sib.length > 1 ? `[${sib.indexOf(cur) + 1}]` : ''));
    }
    return '/' + parts.join('/');
  }
  // Kandidat locator, urut dari paling stabil (LOC-01). dup = cocok dengan lebih dari satu elemen (LOC-02).
  function locators(el) {
    const out = [];
    const tid = el.getAttribute('data-testid');
    if (tid) out.push({ kind: 'testid', value: tid, score: uniq(`[data-testid=${esc(tid)}]`) ? 100 : 35, dup: !uniq(`[data-testid=${esc(tid)}]`) || undefined });
    const role = implicitRole(el), name = accName(el);
    if (role && name) {
      const n = [...all(ROLE_QS)].filter((e) => implicitRole(e) === role && accName(e) === name).length;
      out.push({ kind: 'role', value: role, name, score: n === 1 ? 90 : 35, dup: n > 1 || undefined });
    }
    const lab = isField(el) ? labelOf(el) : '';
    if (lab && [...all('input,textarea,select')].filter((e) => labelOf(e) === lab).length === 1) out.push({ kind: 'label', value: lab, score: 85 });
    const ph = el.getAttribute('placeholder');
    if (ph && uniq(`[placeholder=${esc(ph)}]`)) out.push({ kind: 'placeholder', value: ph, score: 80 });
    const txt = norm(el.innerText);
    if (txt && txt.length <= 60 && !isField(el)) {
      const same = [...all('body *')].filter((e) => norm(e.innerText) === txt);
      const n = same.filter((e) => !same.some((o) => o !== e && e.contains(o))).length;
      out.push({ kind: 'text', value: txt, score: n === 1 ? 70 : 25, dup: n > 1 || undefined });
    }
    const c = cssPath(el);
    out.push({ kind: 'css', value: c.v, score: c.s }, { kind: 'xpath', value: xpath(el), score: 20 });
    return out.sort((a, b) => b.score - a.score);
  }
  const describe = (el) => accName(el) || el.getAttribute('placeholder') || norm(el.innerText).slice(0, 40) || el.tagName.toLowerCase();
  const target = (e) => {
    const t = e.composedPath ? e.composedPath()[0] : e.target;
    const el = t.nodeType === 1 ? t : t.parentElement;
    return el.closest('button,a,input,select,textarea,label,summary,[role],[data-testid],[onclick]') || el;
  };

  const filled = new WeakMap();
  const valueOf = (el) => (el.isContentEditable ? el.innerText : el.value);
  const pending = (el) => (filled.has(el) ? filled.get(el) !== valueOf(el) : valueOf(el) !== (el.defaultValue ?? ''));
  function step(type, el, value, meta) {
    if (mode !== 'rec') return;
    // Isian field yang masih fokus dicatat dulu agar urutan langkah benar.
    const a = document.activeElement;
    if (a && a !== el && isTextField(a) && pending(a)) emitFill(a);
    post({ type: 'step', step: { type, locators: el ? locators(el) : [], value: value ?? null, meta: meta || {}, name: el ? describe(el) : '' } });
  }
  function emitFill(el) {
    if (mode !== 'rec') return; // jangan tandai tercatat saat idle/jeda, supaya isian yang sama tetap tercatat nanti
    const v = valueOf(el);
    if (filled.get(el) === v) return;
    filled.set(el, v);
    const key = `${el.name || ''} ${el.id || ''} ${el.autocomplete || ''}`;
    // REC-08: nilai kata sandi tidak pernah dikirim keluar halaman.
    if (el.type === 'password' || SECRET.test(key)) {
      const name = (el.type === 'password' ? 'PASSWORD' : (el.name || el.id || 'SECRET')).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^(\d)/, '_$1');
      step('fill', el, '${' + name + '}', { masked: true });
    } else step('fill', el, v);
  }

  // Sorotan elemen di bawah kursor (REC-06).
  const style = document.createElement('style');
  style.textContent = '.__qat-hl{outline:2.5px solid #FF6B1A!important;outline-offset:2px!important;cursor:crosshair!important}';
  (document.head || document.documentElement).appendChild(style);
  let hl = null;
  const clearHl = () => { hl?.classList.remove('__qat-hl'); hl = null; };
  document.addEventListener('mouseover', (e) => {
    if (mode !== 'rec' && mode !== 'inspect') return;
    const el = target(e);
    if (el === hl || el === document.body || el === document.documentElement) return;
    clearHl(); hl = el; el.classList.add('__qat-hl');
    post({ type: 'hover', locator: locators(el)[0], name: describe(el) });
  }, true);
  document.addEventListener('mouseleave', clearHl);

  let lastEnter = 0;
  document.addEventListener('click', (e) => {
    const el = target(e);
    const a = el.closest('a[href]');
    if (mode === 'inspect') {
      e.preventDefault(); e.stopPropagation();
      post({ type: 'inspect', locators: locators(el), name: describe(el) });
      return;
    }
    // Link ke luar halaman tidak boleh membawa iframe pergi; parent yang memutuskan (buka file proyek lain).
    if (!io && a && !a.getAttribute('href').startsWith('#') && !a.hasAttribute('download')) {
      e.preventDefault();
      if (!e.altKey) {
        if (mode === 'rec' && e.isTrusted) step('click', el, null, a.target === '_blank' ? { newTab: true } : {});
        post({ type: 'open', href: a.getAttribute('href'), newTab: a.target === '_blank' });
        return;
      }
    }
    if (mode !== 'rec' || !e.isTrusted) return;
    // Enter di input memicu klik sintetis (detail 0) ke tombol submit; sudah tercatat sebagai press Enter.
    if (e.detail === 0 && Date.now() - lastEnter < 300) return;
    if (e.altKey) {
      e.preventDefault(); e.stopPropagation();
      const txt = norm(el.innerText);
      if (isField(el)) step('assertValue', el, el.value);
      else if (txt) step('assertText', el, txt.slice(0, 120));
      else step('assertVisible', el);
      return;
    }
    if (isTextField(el) || el.tagName === 'SELECT' || el.tagName === 'OPTION') return;
    if (el.tagName === 'INPUT' && ['checkbox', 'radio', 'file'].includes(el.type)) return;
    if (el.tagName === 'LABEL' && el.control && ['checkbox', 'radio', 'file'].includes(el.control.type)) return;
    // Di halaman latihan unduhan dibatalkan (sandbox tanpa izin unduh); di situs sungguhan file tetap diunduh.
    if (a && a.hasAttribute('download')) { if (!io) e.preventDefault(); step('click', el, null, { download: a.getAttribute('download') || a.getAttribute('href').split('/').pop() }); return; }
    step('click', el);
  }, true);

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.tagName) return;
    if (el.tagName === 'SELECT') step('select', el, el.value);
    else if (el.type === 'checkbox' || el.type === 'radio') step(el.checked ? 'check' : 'uncheck', el);
    else if (el.type === 'file') step('upload', el, [...el.files].map((f) => f.name).join(', '));
    else if (isTextField(el)) emitFill(el);
  }, true);
  // change tidak menembus shadow DOM dan tidak terjadi di contenteditable; focusout menembus keduanya.
  document.addEventListener('focusout', (e) => {
    const el = e.composedPath ? e.composedPath()[0] : e.target;
    if (el?.nodeType === 1 && isTextField(el) && pending(el)) emitFill(el);
  }, true);
  // Isian terakhir sebelum klik di luar kotak (Jeda/Selesai) atau sebelum halaman pindah tanpa blur (submit otomatis).
  const flush = () => { const a = document.activeElement; if (a && isTextField(a) && pending(a)) emitFill(a); };
  window.addEventListener('blur', flush);
  window.addEventListener('pagehide', flush);

  document.addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    // REC-10: Alt+Shift+R/P/S diteruskan ke recorder, tidak dicatat sebagai langkah.
    if (mode !== 'off' && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && /^Key[RPS]$/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); post({ type: 'key', key: e.code.slice(3) }); return; }
    const el = e.target;
    if (e.key === 'Enter' && el.tagName === 'INPUT' && isTextField(el)) { emitFill(el); step('press', el, 'Enter'); lastEnter = Date.now(); }
    else if (e.key === 'Escape') step('press', el.nodeType === 1 && el !== document.body ? el : document.body, 'Escape');
  }, true);

  // Di halaman latihan/impor form tidak dikirim (sandbox juga memblokirnya). Di situs sungguhan (io: proxy/ekstensi) form harus jalan, misalnya untuk login.
  if (!io) document.addEventListener('submit', (e) => e.preventDefault(), true);

  // ---------- Putar ulang: parent mengirim { type: 'run', rid, step }, halaman membalas { type: 'ran', rid, ok, msg } ----------
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  function findAll(l) {
    switch (l.kind) {
      case 'testid': return [...all(`[data-testid=${esc(l.value)}]`)];
      case 'role': return [...all(ROLE_QS)].filter((e) => implicitRole(e) === l.value && (!l.name || accName(e) === l.name));
      case 'label': return [...all('input,textarea,select')].filter((e) => labelOf(e) === l.value);
      case 'placeholder': return [...all(`[placeholder=${esc(l.value)}]`)];
      case 'text': { const same = [...all('body *')].filter((e) => norm(e.innerText) === l.value); return same.filter((e) => !same.some((o) => o !== e && e.contains(o))); }
      case 'xpath': { const r = document.evaluate(l.value, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null); return Array.from({ length: r.snapshotLength }, (_, i) => r.snapshotItem(i)); }
      default: return [...all(l.value)];
    }
  }
  // Locator pilihan dulu, lalu kandidat lain sebagai cadangan; elemen yang terlihat diutamakan.
  function find(st) {
    const ls = st.locators || [];
    for (const l of [ls[st.sel ?? 0], ...ls].filter(Boolean)) {
      let els = [];
      try { els = findAll(l); } catch { continue; }
      const v = els.find(visible);
      if (v || els[0]) return v || els[0];
    }
    return null;
  }
  function setVal(el, v) {
    if (el.isContentEditable) el.textContent = v;
    else {
      // Setter bawaan agar framework seperti React melihat perubahannya.
      const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      if (d && d.set) d.set.call(el, v); else el.value = v;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const mouse = (el, types) => types.forEach((t) => el.dispatchEvent(new (t.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, composed: true, view: window })));
  function act(el, st) {
    const v = st.value ?? '';
    switch (st.type) {
      case 'click': mouse(el, ['pointerdown', 'mousedown']); el.focus?.(); mouse(el, ['pointerup', 'mouseup']); el.click(); break;
      case 'hover': mouse(el, ['pointerover', 'mouseover', 'mouseenter', 'mousemove']); break;
      case 'fill': el.focus?.(); setVal(el, v); break;
      case 'select': setVal(el, v); break;
      case 'check': case 'uncheck': if (el.checked !== (st.type === 'check')) el.click(); break;
      case 'press': {
        const k = { key: v, code: v, bubbles: true, cancelable: true };
        const go = el.dispatchEvent(new KeyboardEvent('keydown', k));
        el.dispatchEvent(new KeyboardEvent('keyup', k));
        // Enter sintetis tidak mengirim form, jadi kirim sendiri seperti browser.
        if (go && v === 'Enter' && el.tagName === 'INPUT' && el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
        break;
      }
    }
  }
  function verify(el, st) {
    const v = st.value ?? '';
    if (st.type === 'assertText') return norm(el.innerText).includes(norm(v)) || `Teksnya "${norm(el.innerText).slice(0, 60)}", bukan "${v}"`;
    if (st.type === 'assertValue') return el.value === v || `Nilainya "${el.value}", bukan "${v}"`;
    if (st.type === 'assertVisible') return visible(el) || 'Elemen ada tapi tidak terlihat';
    return true;
  }
  async function run(st, rid) {
    const t0 = Date.now();
    let why = 'Elemen tidak ditemukan dalam 5 detik';
    while (Date.now() - t0 < 5000) {
      const el = find(st);
      if (el && st.type === 'upload') { post({ type: 'ran', rid, ok: null, msg: 'Unggah file tidak bisa diputar ulang di browser, langkah dilewati' }); return; }
      if (el && st.type.startsWith('assert')) {
        const r = verify(el, st);
        if (r === true) { flash(el); post({ type: 'ran', rid, ok: true }); return; }
        why = r;
      } else if (el && el.disabled && ['click', 'fill', 'select', 'check', 'uncheck'].includes(st.type)) why = 'Elemen ditemukan tapi nonaktif';
      else if (el) {
        try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); flash(el); act(el, st); post({ type: 'ran', rid, ok: true }); }
        catch (e) { post({ type: 'ran', rid, ok: false, msg: String(e?.message || e) }); }
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    post({ type: 'ran', rid, ok: false, msg: why });
  }
  const flash = (el) => { el.classList.add('__qat-hl'); setTimeout(() => { if (el !== hl) el.classList.remove('__qat-hl'); }, 700); };

  const onCmd = (m) => {
    if (m.type === 'run') { run(m.step, m.rid); return; }
    // Saat berhenti merekam, isian terakhir yang belum di-blur (mis. Alt+Shift+S) dicatat dulu.
    if (m.type === 'mode') { if (mode === 'rec' && m.mode !== 'rec') flush(); mode = m.mode; if (mode !== 'rec' && mode !== 'inspect') clearHl(); }
    if (m.type === 'back') history.back();
    if (m.type === 'go') location.hash = m.path;
  };
  if (io) io.listen(onCmd);
  else window.addEventListener('message', (e) => { if (e.source === parent && e.data?.qat === true) onCmd(e.data); });
  const nav = () => post({ type: 'nav', path: io ? location.href : location.hash.slice(1) || '/' });
  window.addEventListener('hashchange', nav);
  nav();
  post({ type: 'ready' });
}

// Sisipkan recorder di awal <head> dokumen HTML (string).
export function withRecorder(html) {
  const tag = `<script>(${recorderScript.toString()})()<\/script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
}
