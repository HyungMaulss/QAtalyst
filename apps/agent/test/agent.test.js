// Uji ujung-ke-ujung: rekam interaksi di Playground (Chromium headless), lalu putar ulang action model-nya.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { record } from '../src/recorder.js';
import { replay } from '../src/replay.js';
import { aggregate } from '../src/load.js';

const ROOT = fileURLToPath(new URL('../../web/public/playground/', import.meta.url));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.csv': 'text/csv', '.pdf': 'application/pdf' };
let server, base;

before(async () => {
  server = createServer(async (req, res) => {
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
      const body = await readFile(join(ROOT, p));
      res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function rec(path, actions) {
  const steps = [];
  let stop = false;
  await record({
    url: base + path,
    headless: true,
    onStep: async (s) => { steps.push(s); },
    shouldStop: async () => stop,
    onReady: ({ page, context }) => actions(page, context).then(() => new Promise((r) => setTimeout(r, 600))).finally(() => { stop = true; }),
  });
  return steps;
}

const types = (steps) => steps.map((s) => s.type);

test('login: password di-mask, Enter, assertion Alt+klik, lalu replay lulus', async () => {
  const steps = await rec('/login.html', async (page) => {
    await page.getByTestId('login-email').fill('qa@qatalyst.dev');
    await page.locator('#password').click();
    await page.locator('#password').fill('Rahasia123');
    await page.locator('#password').press('Enter');
    await page.getByText('Halo, QA!').click({ modifiers: ['Alt'] });
  });
  assert.deepEqual(types(steps), ['goto', 'fill', 'fill', 'press', 'assertText']);
  assert.equal(steps[1].locators[0].kind, 'testid');
  assert.equal(steps[2].value, '${PASSWORD}');
  assert.deepEqual(steps[4].locators[0], { kind: 'role', value: 'heading', name: 'Halo, QA!', score: 90 });
  process.env.PASSWORD = 'Rahasia123';
  assert.equal(await replay({ steps }), 'passed');
  process.env.PASSWORD = 'salah';
  const cases = [];
  assert.equal(await replay({ steps, onCase: async (c) => cases.push(c) }), 'failed');
  assert.equal(cases.at(-1).status, 'failed');
  assert.ok(cases.at(-1).screenshot?.length > 0, 'screenshot saat gagal');
});

test('tab baru terdeteksi dan replay pindah tab', async () => {
  const steps = await rec('/tabs.html', async (page, context) => {
    const [tab] = await Promise.all([context.waitForEvent('page'), page.getByTestId('open-tab').click()]);
    await tab.waitForLoadState();
    await tab.getByRole('button', { name: 'Setujui' }).click();
    await tab.locator('#info').click({ modifiers: ['Alt'] });
  });
  assert.deepEqual(types(steps), ['goto', 'click', 'switchTab', 'click', 'assertText']);
  assert.equal(steps[2].meta.newTab, true);
  assert.equal(steps[4].value, 'Laporan disetujui');
  assert.equal(await replay({ steps }), 'passed');
});

test('download, upload, select, radio, checkbox', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'qa-fx-'));
  await writeFile(join(dir, 'bukti.txt'), 'halo');
  const files = await rec('/files.html', async (page) => {
    await Promise.all([page.waitForEvent('download'), page.getByText('Unduh CSV').click()]);
    await page.locator('#up').setInputFiles(join(dir, 'bukti.txt'));
  });
  assert.deepEqual(types(files), ['goto', 'click', 'download', 'upload']);
  assert.equal(files[2].value, 'laporan.csv');
  assert.equal(files[2].meta.size, 46);
  assert.equal(files[3].value, 'bukti.txt');
  const fc = []; await replay({ steps: files, fixturesDir: dir, onCase: async (c) => fc.push(c) });
  assert.deepEqual(fc.filter((c) => c.status !== 'passed').map((c) => c.error), []);

  const reg = await rec('/register.html', async (page) => {
    await page.getByLabel('Nama lengkap').fill('Bugi');
    await page.getByPlaceholder('nama@kantor.id').fill('bugi@kantor.id');
    await page.getByLabel('Tim').selectOption('api');
    await page.getByLabel('Senior').check();
    await page.getByText('Saya setuju').click();
    await page.getByRole('button', { name: 'Daftar' }).click();
    await page.locator('#msg').click({ modifiers: ['Alt'] });
  });
  assert.deepEqual(types(reg), ['goto', 'fill', 'fill', 'select', 'check', 'check', 'click', 'assertText']);
  assert.equal(reg.at(-1).value, 'Registrasi berhasil untuk Bugi');
  const rc = []; await replay({ steps: reg, onCase: async (c) => rc.push(c) });
  assert.deepEqual(rc.filter((c) => c.status !== 'passed').map((c) => c.name + ': ' + c.error), []);
});

test('agregasi metrik k6', () => {
  const pt = (metric, value) => JSON.stringify({ type: 'Point', metric, data: { value } });
  const m = aggregate([pt('http_req_duration', 100), pt('http_req_duration', 300), pt('http_reqs', 1), pt('http_reqs', 1), pt('http_req_failed', 0), pt('http_req_failed', 1), pt('vus', 3), 'rusak'], 2);
  assert.deepEqual({ rps: m.rps, p50: m.p50, p99: m.p99, err: m.error_rate, vus: m.vus }, { rps: 1, p50: 300, p99: 300, err: 0.5, vus: 3 });
});
