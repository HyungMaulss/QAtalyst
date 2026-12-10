import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateScript, exportProject, envVars, fromCurl, importRequests, k6Script, jmeterPlan,
  parseJUnit, parsePlaywrightJson, parseK6Summary, PRESETS, totalDuration, maxVus, actionLine,
} from '../src/index.js';

const steps = [
  { type: 'goto', value: 'https://example.com/login' },
  { type: 'fill', locators: [{ kind: 'label', value: 'Email', score: 85 }, { kind: 'css', value: '#email', score: 60 }], value: 'qa@x.id' },
  { type: 'fill', locators: [{ kind: 'css', value: '#password', score: 60 }], value: '${PASSWORD}' },
  { type: 'click', locators: [{ kind: 'role', value: 'button', name: 'Masuk', score: 90 }, { kind: 'css', value: 'button.primary', score: 40 }] },
  { type: 'click', locators: [{ kind: 'testid', value: 'open-tab', score: 100 }] },
  { type: 'switchTab', value: 1, meta: { newTab: true } },
  { type: 'click', locators: [{ kind: 'text', value: "It's a file", score: 70 }] },
  { type: 'download', value: 'laporan.csv' },
  { type: 'assertText', locators: [{ kind: 'css', value: 'h1', score: 40 }], value: 'Halo' },
];

test('playwright: tab baru & download memakai promise sebelum aksi', () => {
  const { code, warnings } = generateScript('playwright-ts', 'Login', steps);
  assert.equal(warnings.length, 0);
  assert.match(code, /const page1Promise = page\.context\(\)\.waitForEvent\('page'\);\n\s+await page\.getByTestId\("open-tab"\)\.click\(\);/);
  assert.match(code, /const download1Promise = page1\.waitForEvent\('download'\);/);
  assert.match(code, /fill\(process\.env\.PASSWORD \?\? ''\)/);
  assert.match(code, /getByRole\("button", \{ name: "Masuk", exact: true \}\)/);
});

test('cypress: peringatan multi-tab dan role diganti css', () => {
  const { code, warnings } = generateScript('cypress-js', 'Login', steps);
  assert.ok(warnings.some((w) => /multi-tab/.test(w.msg)));
  assert.match(code, /invoke\('removeAttr', 'target'\)\.click\(\)/);
  assert.ok(code.includes('cy.contains("button, [role=\\"button\\"]') && code.includes('"Masuk").click()'));
  assert.match(code, /cy\.contains\("It's a file"\)/);
  assert.match(code, /Cypress\.env\("PASSWORD"\)/);
});

test('selenium: xpath literal dengan kutip & switch window', () => {
  const { code } = generateScript('selenium-py', 'Login', steps);
  assert.match(code, /normalize-space\(text\(\)\)=\\"It's a file\\"/);
  assert.match(code, /driver\.switch_to\.window\(driver\.window_handles\[-1\]\)/);
  assert.match(code, /os\.environ\["PASSWORD"\]/);
});

test('export proyek berisi env, workflow, README', () => {
  assert.deepEqual(envVars(steps), ['PASSWORD']);
  for (const fw of ['playwright-ts', 'cypress-js', 'selenium-py']) {
    const f = exportProject(fw, 'Login', steps);
    assert.equal(f['.env.example'], 'PASSWORD=\n');
    assert.ok(f['.github/workflows/e2e.yml']);
    assert.ok(f['README.md'].includes('Cara menjalankan'));
  }
});

test('cURL multi-baris dengan bearer & JSON', () => {
  const [r] = fromCurl(`curl 'https://api.x.id/v1/login' \\\n  -H 'Authorization: Bearer abc' \\\n  -H "Content-Type: application/json" \\\n  --data-raw '{"u":"a"}'`);
  assert.equal(r.method, 'POST');
  assert.equal(r.url, 'https://api.x.id/v1/login');
  assert.deepEqual(r.auth, { type: 'bearer', token: 'abc' });
  assert.equal(r.bodyType, 'json');
});

test('import otomatis Postman & OpenAPI', () => {
  const pm = importRequests(JSON.stringify({ info: {}, item: [{ name: 'F', item: [{ name: 'Get', request: { method: 'GET', url: { raw: '{{base}}/a' } } }] }] }));
  assert.equal(pm.source, 'Postman');
  assert.equal(pm.requests[0].url, '{{base}}/a');
  const oa = importRequests(JSON.stringify({ openapi: '3.0.0', servers: [{ url: 'https://s.id/' }], paths: { '/items/{id}': { get: {}, delete: {} } } }));
  assert.equal(oa.requests.length, 2);
  assert.equal(oa.requests[0].url, 'https://s.id/items/{{id}}');
});

test('preset & batas durasi', () => {
  assert.equal(totalDuration(PRESETS.load(10)), 300);
  assert.equal(maxVus(PRESETS.stress(10)), 30);
});

const loadCfg = {
  requests: [
    { name: 'login', method: 'POST', url: 'https://s.id/login', headers: {}, query: {}, bodyType: 'json', body: '{"u":"a`b"}', auth: { type: 'none' }, extract: { token: 'data.token' } },
    { name: 'me', method: 'GET', url: 'https://s.id/me', headers: {}, query: { q: '1' }, bodyType: 'none', body: '', auth: { type: 'bearer', token: '{{token}}' }, extract: {} },
  ],
  stages: [{ duration: 5, target: 2 }],
  thresholds: { p95: 500, errorRate: 1 },
};

test('k6 script valid menurut k6 inspect', (t) => {
  const s = k6Script(loadCfg);
  assert.match(s, /Authorization": `Bearer \$\{vars\["token"\]\}`/);
  assert.match(s, /'rate<0\.01'/);
  const dir = mkdtempSync(join(tmpdir(), 'qa-k6-'));
  writeFileSync(join(dir, 's.js'), s);
  try { execFileSync('k6', ['version'], { stdio: 'ignore' }); } catch { return t.skip('k6 tidak terpasang'); }
  const out = JSON.parse(execFileSync('k6', ['inspect', join(dir, 's.js')], { encoding: 'utf8' }));
  assert.equal(out.stages[0].target, 2);
});

test('jmx memakai ${var} dan XML aman', () => {
  const x = jmeterPlan(loadCfg);
  assert.match(x, /Bearer \$\{token\}/);
  assert.match(x, /<stringProp name="ThreadGroup.num_threads">2<\/stringProp>/);
  assert.match(x, /<stringProp name="HTTPSampler.path">\/me\?q=1<\/stringProp>/);
});

test('{{env.X}} dibaca dari environment, bukan ditulis di skrip', () => {
  const cfg = { ...loadCfg, requests: [{ ...loadCfg.requests[1], auth: { type: 'bearer', token: '{{env.TOKEN}}' } }] };
  assert.match(k6Script(cfg), /Bearer \$\{__ENV\["TOKEN"\]\}/);
  assert.match(jmeterPlan(cfg), /Bearer \$\{__P\(TOKEN\)\}/);
});

test('parser laporan', () => {
  const j = parseJUnit(`<testsuite><testcase classname="a" name="ok" time="0.5"/><testcase name="bad &amp; x" time="1"><failure message="boom"/></testcase><testcase name="s"><skipped/></testcase></testsuite>`);
  assert.equal(j.status, 'failed');
  assert.deepEqual(j.cases.map((c) => c.status), ['passed', 'failed', 'skipped']);
  assert.equal(j.cases[1].name, 'bad & x');
  const p = parsePlaywrightJson({ config: {}, suites: [{ title: 'a.spec.ts', specs: [{ title: 't', tests: [{ status: 'flaky', results: [{ duration: 10 }] }] }] }] });
  assert.equal(p.status, 'flaky');
  const k = parseK6Summary({ metrics: { http_req_duration: { 'p(95)': 120, med: 50, thresholds: { 'p(95)<100': true } }, http_reqs: { count: 10, rate: 2 } } });
  assert.equal(k.status, 'failed');
  assert.equal(k.summary.p95, 120);
});

test('locator: 6 format, fallback bila jenis locator tidak didukung format', async () => {
  const { formatLocator, stepLocator, actionLine } = await import('../src/index.js');
  const tid = { kind: 'testid', value: 'login', score: 100 };
  const role = { kind: 'role', value: 'button', name: "Beli 'Flex'", score: 90 };
  const label = { kind: 'label', value: 'Email', score: 85 };
  assert.equal(formatLocator('pw', tid), 'page.getByTestId("login")');
  assert.equal(formatLocator('cy', tid), 'cy.get("[data-testid=\\"login\\"]")');
  assert.equal(formatLocator('sej', tid), 'By.cssSelector("[data-testid=\\"login\\"]")');
  assert.equal(formatLocator('sep', tid), '(By.CSS_SELECTOR, "[data-testid=\\"login\\"]")');
  assert.equal(formatLocator('css', tid), '[data-testid="login"]');
  assert.equal(formatLocator('xp', tid), "//*[@data-testid='login']");
  // Role dengan petik tunggal di nama: XPath memakai petik ganda.
  assert.match(formatLocator('xp', role), /normalize-space\(\)="Beli 'Flex'"/);
  assert.equal(formatLocator('css', role), null);
  assert.equal(formatLocator('cy', label), null);
  // CSS tidak bisa menyatakan label -> jatuh ke kandidat css berikutnya.
  const step = { type: 'fill', locators: [label, { kind: 'css', value: '#email', score: 60 }], value: 'a@b.c' };
  assert.equal(stepLocator('css', step).text, '#email');
  assert.equal(stepLocator('cy', step).text, 'cy.get("#email")');
  assert.equal(actionLine('cy', step), 'cy.get("#email").clear().type("a@b.c");');
  // Selenium tanpa pilihan pengguna: CSS #email lebih ringkas daripada XPath label.
  assert.equal(actionLine('sep', { ...step, value: '${PASSWORD}' }), 'driver.find_element(*(By.CSS_SELECTOR, "#email")).send_keys(os.environ["PASSWORD"])');
  assert.equal(actionLine('sep', { ...step, sel: 0, value: '${PASSWORD}' }), 'driver.find_element(*(By.XPATH, "//*[@id=//label[normalize-space()=\'Email\']/@for]")).send_keys(os.environ["PASSWORD"])');
  assert.equal(actionLine('css', step), null);
  assert.equal(actionLine('sej', { type: 'goto', value: 'https://x.id' }), 'driver.get("https://x.id");');
});

test('locator: page object, JSON, CSV (LOC-07/08)', async () => {
  const { locatorList, pageObject, locatorsJson, locatorsCsv } = await import('../src/index.js');
  const steps = [
    { type: 'goto', locators: [], value: '/login', name: '' },
    { type: 'fill', name: 'Alamat email', locators: [{ kind: 'css', value: '#email', score: 60 }] },
    { type: 'click', name: 'Alamat email', locators: [{ kind: 'css', value: '#email', score: 60 }] },
    { type: 'click', name: 'Alamat  email!', locators: [{ kind: 'testid', value: 'x', score: 100 }] },
    { type: 'click', name: '=HYPERLINK("a")', locators: [{ kind: 'css', value: 'a, b', score: 40 }] },
  ];
  const list = locatorList('css', steps);
  assert.deepEqual(list.map((l) => l.key), ['alamatEmail', 'alamatEmail2', 'hyperlinkA']);
  assert.equal(pageObject('pw', steps, 'Halaman Login'), 'export class HalamanLoginPage {\n  constructor(page) {\n    this.page = page;\n    this.alamatEmail = page.locator("#email");\n    this.alamatEmail2 = page.getByTestId("x");\n    this.hyperlinkA = page.locator("a, b");\n  }\n}\n');
  assert.match(pageObject('sep', steps, 'login page'), /class LoginPage:\n    ALAMAT_EMAIL = \(By.CSS_SELECTOR, "#email"\)/);
  assert.match(pageObject('sej', steps), /public class SesiPage \{\n  public static final By ALAMAT_EMAIL = By.cssSelector\("#email"\);/);
  assert.equal(pageObject('xp', steps), `export const sesiPage = {\n  alamatEmail: "//*[@data-testid='x']",\n};\n`);
  assert.equal(pageObject('pw', [steps[0]]), null);
  assert.equal(JSON.parse(locatorsJson('css', steps)).locators[1].locator, '[data-testid="x"]');
  const csv = locatorsCsv('css', steps).split('\r\n');
  assert.equal(csv[0], 'key,name,locator,kind,score');
  assert.equal(csv[3], `hyperlinkA,"'=HYPERLINK(""a"")","a, b",css,40`);
});

test('baris aksi: klik pembuka tab/unduhan menunggu event, langkah di tab lain memakai page2', () => {
  const btn = [{ kind: 'role', value: 'button', name: 'Ekspor', score: 90 }];
  assert.equal(actionLine('pw', { type: 'click', locators: btn, meta: { download: 'a.xlsx' } }), `const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole("button", { name: "Ekspor", exact: true }).click()]);`);
  assert.equal(actionLine('pw', { type: 'download', locators: [], value: 'a.xlsx', meta: {} }), 'expect(download.suggestedFilename()).toBe("a.xlsx");');
  assert.match(actionLine('pw', { type: 'click', locators: btn, meta: { newTab: 1 } }), /^const \[page2\] = await Promise\.all\(\[page\.context\(\)\.waitForEvent\('page'\)/);
  assert.match(actionLine('pw', { type: 'click', locators: btn, meta: { tab: 1 } }), /^await page2\.getByRole/);
  assert.equal(actionLine('pw', { type: 'closeTab', locators: [], value: '1', meta: {} }), 'await page2.close();');
  assert.equal(actionLine('sep', { type: 'download', locators: [], value: 'a.xlsx', meta: {} }), 'wait.until(lambda d: (DOWNLOADS / "a.xlsx").exists())');
});

test('ukuran layar jadi langkah di baris aksi dan di semua generator', () => {
  const vp = { type: 'setViewport', locators: [], value: '1366x768', meta: {} };
  assert.equal(actionLine('pw', vp), 'await page.setViewportSize({ width: 1366, height: 768 });');
  assert.equal(actionLine('cy', vp), 'cy.viewport(1366, 768);');
  assert.equal(actionLine('sej', vp), 'driver.manage().window().setSize(new Dimension(1366, 768));');
  assert.equal(actionLine('sep', vp), 'driver.set_window_size(1366, 768)');
  const list = [vp, { type: 'goto', value: 'https://example.com' }];
  assert.match(generateScript('playwright-ts', 'a', list).code, /await page\.setViewportSize\(\{ width: 1366, height: 768 \}\);\n  await page\.goto/);
  assert.match(generateScript('cypress-js', 'a', list).code, /cy\.viewport\(1366, 768\);/);
  const py = generateScript('selenium-py', 'a', list);
  assert.match(py.code, /driver\.set_window_size\(1366, 768\)/);
  assert.equal(py.warnings.length, 0);
});

test('rencana load test dari teks: kalimat bebas, request, dan pulang-pergi ke form', async () => {
  const { parseLoadText, loadText, parseDuration } = await import('../src/loadtext.js');
  assert.equal(parseDuration('1m30s'), 90);
  assert.equal(parseDuration('2 menit'), 120);
  assert.equal(parseDuration('1,5 jam'), 5400);
  const txt = `# login dulu
POST https://s.id/api/login
Content-Type: application/json
ambil token = data.token

{"email": "qa@s.id",
 "pass": "{{env.PASSWORD}}"}

GET https://s.id/api/me?x=1
bearer {{token}}

selama 2 menit 20 user, p95 < 0.5s, gagal < 1%
jeda 0.5s`;
  const { cfg, errors, notes } = parseLoadText(txt);
  assert.deepEqual(errors, []);
  assert.deepEqual(notes, []);
  assert.equal(cfg.requests.length, 2);
  assert.equal(cfg.requests[0].bodyType, 'json');
  assert.equal(cfg.requests[0].body, '{"email": "qa@s.id",\n "pass": "{{env.PASSWORD}}"}');
  assert.deepEqual(cfg.requests[0].extract, { token: 'data.token' });
  assert.deepEqual(cfg.requests[1].auth, { type: 'bearer', token: '{{token}}' });
  assert.equal(cfg.vus, 20);
  assert.deepEqual(cfg.stages, [{ duration: 12, target: 20 }, { duration: 108, target: 20 }]);
  assert.deepEqual(cfg.thresholds, { p95: 500, errorRate: 1 });
  assert.equal(cfg.sleep, 0.5);
  const back = parseLoadText(loadText(cfg));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.cfg, cfg);

  const it = parseLoadText('https://s.id/\n5 user, iterasi 100').cfg;
  assert.equal(it.iterations, 100);
  assert.match(k6Script(it), /vus: 5,\n  iterations: 100,/);
  assert.match(jmeterPlan(it), /LoopController.loops">20</);
  assert.deepEqual(parseLoadText(loadText(it)).cfg, it);

  const pola = parseLoadText('GET https://s.id/\npola stress\n10 vu');
  assert.equal(pola.cfg.preset, 'stress');
  assert.equal(pola.cfg.stages.length, 4);
  assert.deepEqual(parseLoadText(loadText(pola.cfg)).cfg, pola.cfg);

  const bad = parseLoadText('halo\nGET https://s.id/\npola kilat');
  assert.equal(bad.errors[0].line, 1);
  assert.match(bad.errors[1].msg, /kilat/);
  assert.equal(parseLoadText('').cfg, null);
});

test('jalankan di sini: beban, token antar request, iterasi pas, berhenti saat dibatalkan', async () => {
  const { runLoad, runLimits } = await import('../src/loadrun.js');
  const http = await import('node:http');
  const srv = http.createServer((q, s) => {
    if (q.url === '/login') return s.end('{"data":{"token":"t1"}}');
    if (q.url === '/me') { s.statusCode = q.headers.authorization === 'Bearer t1' ? 200 : 401; return s.end('{}'); }
    s.statusCode = 500; s.end();
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const send = async ({ method, url, headers, body, signal }) => { const r = await fetch(url, { method, headers, body, signal }); return { status: r.status, text: await r.text() }; };
  const reqs = [
    { name: 'login', method: 'POST', url: base + '/login', headers: {}, query: {}, bodyType: 'none', body: '', auth: { type: 'none' }, extract: { token: 'data.token' } },
    { name: 'me', method: 'GET', url: base + '/me', headers: {}, query: {}, bodyType: 'none', body: '', auth: { type: 'bearer', token: '{{token}}' }, extract: {} },
  ];
  try {
    const ticks = [];
    const a = await runLoad({ requests: reqs, stages: [{ duration: 2, target: 3 }], thresholds: { p95: 1000, errorRate: 1 }, sleep: 0.1 }, { send, onTick: (t) => ticks.push(t) });
    assert.ok(a.summary.requests > 4, `request ${a.summary.requests}`);
    assert.equal(a.summary.error_rate, 0);
    assert.equal(a.status, 'passed');
    assert.ok(ticks.length >= 2 && a.timeline.length === ticks.length);
    assert.deepEqual(a.requests.map((r) => r.name), ['login', 'me']);

    const b = await runLoad({ requests: reqs, vus: 3, iterations: 7, stages: [], sleep: 0 }, { send });
    assert.equal(b.summary.iterations, 7);
    assert.equal(b.summary.requests, 14);

    const ac = new AbortController();
    setTimeout(() => ac.abort(), 900);
    const t = Date.now();
    const c = await runLoad({ requests: [{ ...reqs[1], url: base + '/x', auth: { type: 'none' } }], stages: [{ duration: 1, target: 2 }, { duration: 30, target: 2 }], thresholds: { errorRate: 1 }, sleep: 0.05 }, { send, signal: ac.signal });
    assert.ok(Date.now() - t < 3000);
    assert.equal(c.stopped, true);
    assert.equal(c.status, 'failed');
    assert.equal(c.errors[0].msg, 'HTTP 500');

    assert.deepEqual(runLimits({ requests: reqs, stages: [{ duration: 300, target: 80 }] }), ['Paling banyak 50 VU untuk dijalankan di sini; rencana ini 80 VU.', 'Paling lama 120 detik untuk dijalankan di sini; rencana ini 300 detik.']);
  } finally { srv.close(); }
});
