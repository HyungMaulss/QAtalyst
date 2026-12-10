// Action model netral (REC-02). Satu langkah:
// { type, locators: [{ kind, value, name?, score }], sel, value, meta }
// kind: testid | role (value=role, name=nama aksesibel) | label | placeholder | text | css | xpath
// type: goto | click | fill | press | select | check | uncheck | hover | upload
//       | switchTab (value=index tab, meta.newTab) | closeTab (value=index tab) | download (value=nama file)
//       | setViewport (value="LEBARxTINGGI", mis. "1366x768")
//       | assertText | assertVisible | assertEnabled | assertValue | assertUrl | assertTitle | assertCount

export const FRAMEWORKS = {
  'playwright-ts': 'Playwright Test · TypeScript',
  'cypress-js': 'Cypress · JavaScript',
  'selenium-py': 'Selenium WebDriver · Python (pytest)',
};

export const STEP_TYPES = [
  'goto', 'click', 'fill', 'press', 'select', 'check', 'uncheck', 'hover', 'upload', 'switchTab', 'closeTab', 'download', 'setViewport',
  'assertText', 'assertVisible', 'assertEnabled', 'assertValue', 'assertUrl', 'assertTitle', 'assertCount',
];

// Langkah yang tidak butuh elemen.
export const PAGE_LEVEL = new Set(['goto', 'switchTab', 'closeTab', 'download', 'setViewport', 'assertUrl', 'assertTitle']);

export const WEAK_SCORE = 60;

// "1366x768" -> [1366, 768]; nilai rusak jadi 0.
export const viewportOf = (v) => String(v ?? '').split('x').map((n) => parseInt(n, 10) || 0);

export function envRef(v) {
  const m = /^\$\{([A-Z][A-Z0-9_]*)\}$/.exec(v ?? '');
  return m ? m[1] : null;
}

export function envVars(steps) {
  return [...new Set(steps.map((s) => envRef(s.value)).filter(Boolean))];
}

export function pickLocator(step, kinds) {
  const ls = step.locators ?? [];
  const sel = ls[step.sel ?? 0];
  if (sel && (!kinds || kinds.includes(sel.kind))) return sel;
  if (!kinds) return ls[0];
  for (const k of kinds) {
    const l = ls.find((x) => x.kind === k);
    if (l) return l;
  }
  return undefined;
}

export function isWeak(step) {
  if (PAGE_LEVEL.has(step.type)) return false;
  const l = pickLocator(step);
  return !l || l.score < WEAK_SCORE;
}

export function locatorLabel(l) {
  if (!l) return '(tanpa locator)';
  return l.kind === 'role' ? `role=${l.value}${l.name ? ` [name="${l.name}"]` : ''}` : `${l.kind}=${l.value}`;
}

export function describeStep(s) {
  const l = locatorLabel(pickLocator(s));
  const v = s.value ?? '';
  switch (s.type) {
    case 'goto': return `Buka ${v}`;
    case 'switchTab': return s.meta?.newTab ? `Pindah ke tab baru #${v}` : `Pindah ke tab #${v}`;
    case 'closeTab': return `Tutup tab #${v}`;
    case 'download': return `Cek file terunduh: ${v}`;
    case 'setViewport': return `Ubah ukuran layar ke ${String(v).replace('x', ' × ')}`;
    case 'fill': return `Isi ${l} dengan ${envRef(v) ? `\${${envRef(v)}}` : `"${v}"`}`;
    case 'press': return `Tekan ${v} di ${l}`;
    case 'select': return `Pilih "${v}" di ${l}`;
    case 'upload': return `Upload ${v} ke ${l}`;
    case 'assertUrl': return `Pastikan URL = ${v}`;
    case 'assertTitle': return `Pastikan judul = "${v}"`;
    case 'assertText': return `Pastikan ${l} berisi "${v}"`;
    case 'assertValue': return `Pastikan nilai ${l} = "${v}"`;
    case 'assertCount': return `Pastikan jumlah ${l} = ${v}`;
    case 'assertVisible': return `Pastikan ${l} terlihat`;
    case 'assertEnabled': return `Pastikan ${l} aktif`;
    default: return `${s.type} ${l}`;
  }
}

export function slug(s) {
  return String(s || 'test').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'test';
}
