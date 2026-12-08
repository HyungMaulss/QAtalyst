// Recorder sungguhan di Chromium headless: halaman dimuat dengan withRecorder, pesan postMessage ditampung.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { withRecorder, stepLocator, actionLine } from '../src/index.js';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { /* playwright tidak terpasang */ }
const skip = !chromium && 'playwright tidak terpasang';
let browser;
before(async () => { if (chromium) browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const PAGE = `<!doctype html><html><head><title>x</title></head><body>
<h1>Masuk</h1>
<label for="email">Email</label><input id="email" data-testid="login-email">
<label for="pw">Kata sandi</label><input id="pw" type="password">
<button data-testid="login-submit">Masuk</button>
<button>Simpan</button><button>Simpan</button>
<p id="msg">Halo, QA!</p>
<a href="produk.html">Produk</a>
<select id="size" aria-label="Ukuran"><option>150</option><option>155</option></select>
<script>document.querySelector('[data-testid=login-submit]').onclick = () => { document.querySelector('#msg').textContent = 'Berhasil masuk'; };</script>
</body></html>`;

async function open() {
  const page = await browser.newPage();
  await page.setContent(withRecorder(PAGE));
  await page.evaluate(() => { window.__m = []; addEventListener('message', (e) => e.data?.qat && window.__m.push(e.data)); });
  const mode = (m) => page.evaluate((m) => postMessage({ qat: true, type: 'mode', mode: m }, '*'), m);
  const msgs = async (type) => { await page.waitForTimeout(50); return (await page.evaluate(() => window.__m)).filter((x) => x.type === type); };
  return { page, mode, msgs };
}

test('rekam: password di-mask, urutan isian benar, Alt+klik jadi assertion', { skip }, async () => {
  const { page, mode, msgs } = await open();
  await mode('rec');
  await page.getByTestId('login-email').fill('qa@contoh.id');
  await page.locator('#pw').fill('Rahasia123');
  await page.getByTestId('login-submit').click();
  await page.getByText('Berhasil masuk').click({ modifiers: ['Alt'] });
  await page.locator('#size').selectOption('155');
  const steps = (await msgs('step')).map((m) => m.step);
  assert.deepEqual(steps.map((s) => s.type), ['fill', 'fill', 'click', 'assertText', 'select']);
  assert.equal(steps[0].locators[0].kind, 'testid');
  assert.equal(steps[1].value, '${PASSWORD}');
  assert.ok(!JSON.stringify(steps).includes('Rahasia123'), 'kata sandi bocor');
  assert.equal(steps[2].name, 'Masuk');
  assert.equal(steps[3].value, 'Berhasil masuk');
  assert.equal(actionLine('pw', steps[1]), `await page.getByRole("textbox", { name: "Kata sandi", exact: true }).fill(process.env.PASSWORD ?? '');`);
  await page.close();
});

test('pause tidak mencatat; locator kembar ditandai tidak unik', { skip }, async () => {
  const { page, mode, msgs } = await open();
  await mode('pause');
  await page.getByTestId('login-submit').click();
  assert.equal((await msgs('step')).length, 0);
  await mode('rec');
  await page.getByRole('button', { name: 'Simpan' }).first().click();
  const [s] = (await msgs('step')).map((m) => m.step);
  const role = s.locators.find((l) => l.kind === 'role');
  assert.equal(role.dup, true);
  assert.notEqual(s.locators[0].kind, 'role', 'locator kembar tidak boleh jadi pilihan utama');
  await page.close();
});

test('inspect: klik menampilkan locator tanpa menjalankan aksi; link tidak membawa halaman pergi', { skip }, async () => {
  const { page, mode, msgs } = await open();
  await mode('inspect');
  await page.getByTestId('login-submit').click();
  const [ins] = await msgs('inspect');
  assert.equal(ins.locators[0].kind, 'testid');
  assert.equal(await page.locator('#msg').textContent(), 'Halo, QA!', 'aksi seharusnya dibatalkan');
  await mode('rec');
  await page.getByRole('link', { name: 'Produk' }).click();
  const [o] = await msgs('open');
  assert.equal(o.href, 'produk.html');
  assert.equal((await msgs('step')).at(-1).step.type, 'click');
  assert.match(page.url(), /^about:blank/);
  // XPath role panjang; tanpa pilihan pengguna, teks unik yang ringkas didahulukan.
  assert.equal(stepLocator('xp', (await msgs('step')).at(-1).step).locator.kind, 'text');
  await page.close();
});
