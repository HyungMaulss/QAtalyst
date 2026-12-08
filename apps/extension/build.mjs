// Build ekstensi ke apps/extension/dist.
//   node apps/extension/build.mjs https://qatalyst-anda.vercel.app   (produksi: hanya domain ini yang boleh memberi perintah)
//   node apps/extension/build.mjs                                     (development: http://localhost:3000)
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { recorderScript } from '../../packages/core/src/recorder.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const args = process.argv.slice(2);
const origins = (args.length ? args : ['http://localhost:3000']).map((a) => {
  const u = new URL(a);
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error(`Domain QAtalyst harus https: ${a}`);
  return u.origin;
});

// Kunci publik saja: membuat ID ekstensi tetap (hdlbpapabndbijgmdhpaldecafkhfofm) saat dipasang manual.
const KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1kRf2U15Tkp6i3m4DhYtKDBC91dvy2xlVRu0OQAS7OA5g9ZphijngjlNf6hKiiBvEj5ew0vZksyMyzFLQiy6ezH0ombQLu1wFz03QN6ULmMRhYUAcha8UL9u+jCCyCB5LOM5ZgRq/Mm+ged2w07Lzq6U1xIBSRMjS/3zro0qSWZat/H2bWIaDmKkBM7YSRcqvuqRWxVB6XfYUU7YVjB7IJReloQiGPOjlZ5kjZj9wvVC41vZUU2P+fqRFsk0S8qcAt0mqanXmKy4yWmhDlH/LWqpt5tiQflm7C+6Obwlx/QM8UOHh8gizjpuYYIZ1stiSCg+SoUw7v83uxYMhp06dQIDAQAB';

const manifest = {
  manifest_version: 3,
  name: 'QAtalyst Recorder',
  version: '0.1.0',
  description: 'Rekam klik dan isian di situs mana pun, lalu salin locator-nya di QAtalyst.',
  key: KEY,
  permissions: ['scripting'],
  optional_host_permissions: ['http://*/*', 'https://*/*'],
  background: { service_worker: 'background.js' },
  externally_connectable: { matches: origins.map((o) => o + '/*') },
};

const dist = here('./dist/');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(here('./src/'), dist, { recursive: true });
writeFileSync(dist + 'manifest.json', JSON.stringify(manifest, null, 2));
// Recorder yang sama dengan halaman latihan, tapi lewat pesan ekstensi, bukan postMessage ke iframe parent.
writeFileSync(dist + 'content.js', `(${recorderScript})({
  post: (m) => chrome.runtime.sendMessage({ qat: true, ...m }).catch(() => {}),
  listen: (f) => chrome.runtime.onMessage.addListener((m) => { if (m && m.qat) f(m); }),
});\n`);
console.log(`dist siap untuk ${origins.join(', ')}. Pasang lewat chrome://extensions > Load unpacked > ${dist}`);
