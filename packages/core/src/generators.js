import { envRef, envVars, viewportOf, pickLocator, locatorLabel, describeStep, slug, FRAMEWORKS, PAGE_LEVEL } from './model.js';

const q = (s) => JSON.stringify(String(s ?? ''));
const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };
const files = (v) => String(v ?? '').split(',').map((f) => f.trim()).filter(Boolean);
const attrSel = (attr, v) => `[${attr}=${q(v)}]`;

// ---------- Playwright Test (TypeScript) ----------
export function pwLocator(page, l) {
  switch (l.kind) {
    case 'testid': return `${page}.getByTestId(${q(l.value)})`;
    case 'role': return l.name ? `${page}.getByRole(${q(l.value)}, { name: ${q(l.name)}, exact: true })` : `${page}.getByRole(${q(l.value)})`;
    case 'label': return `${page}.getByLabel(${q(l.value)}, { exact: true })`;
    case 'placeholder': return `${page}.getByPlaceholder(${q(l.value)}, { exact: true })`;
    case 'text': return `${page}.getByText(${q(l.value)}, { exact: true })`;
    case 'xpath': return `${page}.locator(${q('xpath=' + l.value)})`;
    default: return `${page}.locator(${q(l.value)})`;
  }
}

function playwrightTs(name, steps) {
  const val = (v) => (envRef(v) ? `process.env.${envRef(v)} ?? ''` : q(v));
  const tabs = ['page'];
  let cur = 'page', dl = 0, tabN = 0;
  const lines = [], warnings = [];
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    if (next?.type === 'switchTab' && next.meta?.newTab) lines.push(`const page${tabN + 1}Promise = ${cur}.context().waitForEvent('page');`);
    if (next?.type === 'download') lines.push(`const download${dl + 1}Promise = ${cur}.waitForEvent('download');`);
    const l = PAGE_LEVEL.has(s.type) ? null : pickLocator(s);
    if (!PAGE_LEVEL.has(s.type) && !l) { warnings.push({ step: i, msg: 'Langkah tanpa locator dilewati' }); return; }
    const L = l && pwLocator(cur, l);
    switch (s.type) {
      case 'goto': lines.push(`await ${cur}.goto(${q(s.value)});`); break;
      case 'click': lines.push(`await ${L}.click();`); break;
      case 'hover': lines.push(`await ${L}.hover();`); break;
      case 'fill': lines.push(`await ${L}.fill(${val(s.value)});`); break;
      case 'press': lines.push(`await ${L}.press(${q(s.value)});`); break;
      case 'select': lines.push(`await ${L}.selectOption(${val(s.value)});`); break;
      case 'check': lines.push(`await ${L}.check();`); break;
      case 'uncheck': lines.push(`await ${L}.uncheck();`); break;
      case 'upload': lines.push(`await ${L}.setInputFiles([${files(s.value).map((f) => q('fixtures/' + f)).join(', ')}]);`); break;
      case 'switchTab':
        if (s.meta?.newTab) {
          tabN++; cur = `page${tabN}`; tabs.push(cur);
          lines.push(`const ${cur} = await ${cur}Promise;`, `await ${cur}.waitForLoadState();`);
        } else cur = tabs[Number(s.value)] ?? 'page';
        break;
      case 'closeTab': lines.push(`await ${tabs[Number(s.value)] ?? 'page'}.close();`); break;
      case 'setViewport': { const [w, h] = viewportOf(s.value); lines.push(`await ${cur}.setViewportSize({ width: ${w}, height: ${h} });`); break; }
      case 'download':
        dl++;
        lines.push(`const download${dl} = await download${dl}Promise;`, `expect(download${dl}.suggestedFilename()).toBe(${q(s.value)});`);
        break;
      case 'assertText': lines.push(`await expect(${L}).toContainText(${val(s.value)});`); break;
      case 'assertVisible': lines.push(`await expect(${L}).toBeVisible();`); break;
      case 'assertEnabled': lines.push(`await expect(${L}).toBeEnabled();`); break;
      case 'assertValue': lines.push(`await expect(${L}).toHaveValue(${val(s.value)});`); break;
      case 'assertCount': lines.push(`await expect(${L}).toHaveCount(${Number(s.value) || 0});`); break;
      case 'assertUrl': lines.push(`await expect(${cur}).toHaveURL(${q(s.value)});`); break;
      case 'assertTitle': lines.push(`await expect(${cur}).toHaveTitle(${q(s.value)});`); break;
    }
  });
  const code = `import { test, expect } from '@playwright/test';

test(${q(name)}, async ({ page }) => {
${lines.map((x) => '  ' + x).join('\n')}
});
`;
  return { code, warnings };
}

// ---------- Cypress (JavaScript) ----------
export const CY_ROLE = {
  button: 'button, [role="button"], input[type="submit"], input[type="button"]',
  link: 'a, [role="link"]',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
  tab: '[role="tab"]',
  menuitem: '[role="menuitem"]',
  option: 'option, [role="option"]',
};
const CY_KEYS = { Enter: '{enter}', Escape: '{esc}', Backspace: '{backspace}', ArrowDown: '{downArrow}', ArrowUp: '{upArrow}' };

export function cyLocator(l) {
  switch (l.kind) {
    case 'testid': return `cy.get(${q(attrSel('data-testid', l.value))})`;
    case 'placeholder': return `cy.get(${q(attrSel('placeholder', l.value))})`;
    case 'text': return `cy.contains(${q(l.value)})`;
    case 'role': return `cy.contains(${q(CY_ROLE[l.value])}, ${q(l.name)})`;
    default: return `cy.get(${q(l.value)})`;
  }
}

function cypressJs(name, steps) {
  const lines = [], warnings = [];
  const val = (v) => (envRef(v) ? `Cypress.env(${q(envRef(v))})` : q(v));
  const typeOpts = (v) => (envRef(v) ? ', { log: false, parseSpecialCharSequences: false }' : String(v).includes('{') ? ', { parseSpecialCharSequences: false }' : '');
  const firstHost = hostOf(steps.find((s) => s.type === 'goto')?.value);
  const warn = (i, msg) => { warnings.push({ step: i, msg }); lines.push(`// ⚠ QAtalyst: ${msg}`); };
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    let l = null;
    if (!PAGE_LEVEL.has(s.type)) {
      l = pickLocator(s, ['testid', 'css', 'placeholder', 'text', ...(s.locators?.[s.sel ?? 0]?.kind === 'role' && CY_ROLE[s.locators[s.sel ?? 0].value] ? ['role'] : [])]);
      if (!l) { warn(i, `Langkah ${i + 1} tidak punya locator yang didukung Cypress, dilewati`); return; }
    }
    const L = l && cyLocator(l);
    switch (s.type) {
      case 'goto':
        if (firstHost && hostOf(s.value) !== firstHost) warn(i, `Domain berbeda (${hostOf(s.value)}); bungkus langkah berikutnya dengan cy.origin()`);
        lines.push(`cy.visit(${q(s.value)});`); break;
      case 'click':
        if (next?.type === 'switchTab' && next.meta?.newTab) {
          warn(i, 'Cypress tidak mendukung multi-tab; link dibuka di tab yang sama (target dihapus)');
          lines.push(`${L}.invoke('removeAttr', 'target').click();`);
        } else lines.push(`${L}.click();`);
        break;
      case 'hover': warn(i, 'Cypress tidak punya hover asli; memakai trigger mouseover'); lines.push(`${L}.trigger('mouseover');`); break;
      case 'fill': lines.push(`${L}.clear().type(${val(s.value)}${typeOpts(s.value)});`); break;
      case 'press':
        if (!CY_KEYS[s.value]) { warn(i, `Tombol ${s.value} tidak didukung cy.type()`); break; }
        lines.push(`${L}.type(${q(CY_KEYS[s.value])});`); break;
      case 'select': lines.push(`${L}.select(${val(s.value)});`); break;
      case 'check': lines.push(`${L}.check();`); break;
      case 'uncheck': lines.push(`${L}.uncheck();`); break;
      case 'upload': lines.push(`${L}.selectFile([${files(s.value).map((f) => q('cypress/fixtures/' + f)).join(', ')}]);`); break;
      case 'switchTab':
        if (!s.meta?.newTab) { warn(i, 'Kembali ke tab sebelumnya diganti cy.go("back")'); lines.push(`cy.go('back');`); }
        break;
      case 'closeTab': warn(i, 'Cypress tidak mendukung multi-tab; langkah tutup tab dilewati'); break;
      case 'setViewport': { const [w, h] = viewportOf(s.value); lines.push(`cy.viewport(${w}, ${h});`); break; }
      case 'download': lines.push(`cy.readFile(${q('cypress/downloads/' + s.value)}, { timeout: 15000 }).should('exist');`); break;
      case 'assertText': lines.push(`${L}.should('contain.text', ${val(s.value)});`); break;
      case 'assertVisible': lines.push(`${L}.should('be.visible');`); break;
      case 'assertEnabled': lines.push(`${L}.should('be.enabled');`); break;
      case 'assertValue': lines.push(`${L}.should('have.value', ${val(s.value)});`); break;
      case 'assertCount': lines.push(`${L}.should('have.length', ${Number(s.value) || 0});`); break;
      case 'assertUrl': lines.push(`cy.url().should('eq', ${q(s.value)});`); break;
      case 'assertTitle': lines.push(`cy.title().should('eq', ${q(s.value)});`); break;
    }
  });
  const code = `describe(${q(name)}, () => {
  it(${q(name)}, () => {
${lines.map((x) => '    ' + x).join('\n')}
  });
});
`;
  return { code, warnings };
}

// ---------- Selenium WebDriver (Python, pytest) ----------
const PY_KEYS = { Enter: 'ENTER', Escape: 'ESCAPE', Tab: 'TAB', Backspace: 'BACKSPACE', ArrowDown: 'ARROW_DOWN', ArrowUp: 'ARROW_UP' };

export function xpathLit(s) {
  if (!s.includes("'")) return `'${s}'`;
  if (!s.includes('"')) return `"${s}"`;
  return `concat('${s.split("'").join(`', "'", '`)}')`;
}

function pyLocator(l) {
  switch (l.kind) {
    case 'testid': return `(By.CSS_SELECTOR, ${q(attrSel('data-testid', l.value))})`;
    case 'placeholder': return `(By.CSS_SELECTOR, ${q(attrSel('placeholder', l.value))})`;
    case 'text': return `(By.XPATH, ${q(`//*[normalize-space(text())=${xpathLit(l.value)}]`)})`;
    case 'label': return `(By.XPATH, ${q(`//*[@id=//label[normalize-space()=${xpathLit(l.value)}]/@for]`)})`;
    case 'xpath': return `(By.XPATH, ${q(l.value)})`;
    default: return `(By.CSS_SELECTOR, ${q(l.value)})`;
  }
}

function seleniumPy(name, steps) {
  const lines = [], warnings = [];
  const val = (v) => (envRef(v) ? `os.environ[${q(envRef(v))}]` : q(v));
  let tabs = 1;
  steps.forEach((s, i) => {
    let L = null;
    if (!PAGE_LEVEL.has(s.type)) {
      const l = pickLocator(s, ['testid', 'css', 'xpath', 'placeholder', 'label', 'text']);
      if (!l) { warnings.push({ step: i, msg: 'Langkah tanpa locator Selenium, dilewati' }); return; }
      L = pyLocator(l);
    }
    switch (s.type) {
      case 'goto': lines.push(`driver.get(${q(s.value)})`); break;
      case 'click': lines.push(`wait.until(EC.element_to_be_clickable(${L})).click()`); break;
      case 'hover': lines.push(`ActionChains(driver).move_to_element(el(${L})).perform()`); break;
      case 'fill': lines.push(`e = el(${L})`, 'e.clear()', `e.send_keys(${val(s.value)})`); break;
      case 'press':
        if (!PY_KEYS[s.value]) { warnings.push({ step: i, msg: `Tombol ${s.value} belum dipetakan` }); lines.push(`# ⚠ QAtalyst: tombol ${s.value} belum dipetakan`); break; }
        lines.push(`el(${L}).send_keys(Keys.${PY_KEYS[s.value]})`); break;
      case 'select': lines.push(`Select(el(${L})).select_by_value(${val(s.value)})`); break;
      case 'check': lines.push(`e = el(${L})`, 'if not e.is_selected():', '    e.click()'); break;
      case 'uncheck': lines.push(`e = el(${L})`, 'if e.is_selected():', '    e.click()'); break;
      case 'upload': lines.push(`el(${L}).send_keys("\\n".join([${files(s.value).map((f) => `str(FIXTURES / ${q(f)})`).join(', ')}]))`); break;
      case 'switchTab':
        if (s.meta?.newTab) { lines.push(`wait.until(lambda d: len(d.window_handles) > ${tabs})`, 'driver.switch_to.window(driver.window_handles[-1])'); tabs++; }
        else lines.push(`driver.switch_to.window(driver.window_handles[${Number(s.value) || 0}])`);
        break;
      case 'closeTab': lines.push(`driver.switch_to.window(driver.window_handles[${Number(s.value) || 0}])`, 'driver.close()'); break;
      case 'setViewport': { const [w, h] = viewportOf(s.value); lines.push(`driver.set_window_size(${w}, ${h})`); break; }
      case 'download': lines.push(`wait.until(lambda d: (DOWNLOADS / ${q(s.value)}).exists())`); break;
      case 'assertText': lines.push(`assert ${val(s.value)} in wait.until(EC.visibility_of_element_located(${L})).text`); break;
      case 'assertVisible': lines.push(`wait.until(EC.visibility_of_element_located(${L}))`); break;
      case 'assertEnabled': lines.push(`assert el(${L}).is_enabled()`); break;
      case 'assertValue': lines.push(`assert el(${L}).get_attribute("value") == ${val(s.value)}`); break;
      case 'assertCount': lines.push(`assert len(driver.find_elements(*${L})) == ${Number(s.value) || 0}`); break;
      case 'assertUrl': lines.push(`wait.until(EC.url_to_be(${q(s.value)}))`); break;
      case 'assertTitle': lines.push(`wait.until(EC.title_is(${q(s.value)}))`); break;
    }
  });
  const code = `import os
from pathlib import Path

from selenium.webdriver import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

FIXTURES = Path(__file__).parent.parent / "fixtures"
DOWNLOADS = Path(__file__).parent.parent / "downloads"


def test_${slug(name)}(driver):
    wait = WebDriverWait(driver, 15)

    def el(loc):
        return wait.until(EC.presence_of_element_located(loc))

${lines.map((x) => '    ' + x).join('\n')}
`;
  return { code, warnings };
}

const GENERATORS = { 'playwright-ts': playwrightTs, 'cypress-js': cypressJs, 'selenium-py': seleniumPy };

export function generateScript(framework, name, steps) {
  const gen = GENERATORS[framework];
  if (!gen) throw new Error(`Framework tidak dikenal: ${framework}`);
  return gen(name, steps);
}

export function exportLocators(steps) {
  return steps
    .filter((s) => !PAGE_LEVEL.has(s.type))
    .map((s, i) => ({ step: i + 1, action: describeStep(s), primary: locatorLabel(pickLocator(s)), fallbacks: (s.locators ?? []).map(locatorLabel) }));
}

const ciWorkflow = (setup, run) => `name: e2e
on:
  push:
  workflow_dispatch:
  schedule:
    - cron: '0 18 * * *' # 01:00 WIB
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
${setup}
      - run: ${run}
        env:
          # Isi secret di Settings > Secrets and variables > Actions
          QATALYST_ENV: staging
`;

// File proyek siap jalan untuk ZIP export. Return: { [path]: string }
export function exportProject(framework, name, steps) {
  const { code, warnings } = generateScript(framework, name, steps);
  const vars = envVars(steps);
  const uploads = [...new Set(steps.filter((s) => s.type === 'upload').flatMap((s) => files(s.value)))];
  const envExample = vars.length ? vars.map((v) => `${v}=`).join('\n') + '\n' : '# Tidak ada variabel rahasia\n';
  const manual = warnings.length ? warnings.map((w) => `- Langkah ${w.step + 1}: ${w.msg}`).join('\n') : '- Tidak ada.';
  const fixtureNote = uploads.length ? `\nSalin file upload berikut ke folder fixtures sebelum menjalankan test: ${uploads.join(', ')}.\n` : '';
  const s = slug(name);
  const out = { '.env.example': envExample, '.gitignore': 'node_modules\n.env\ntest-results\nplaywright-report\ndownloads\n__pycache__\n.venv\n' };

  if (framework === 'playwright-ts') {
    Object.assign(out, {
      [`tests/${s}.spec.ts`]: code,
      'playwright.config.ts': `import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  testDir: './tests',
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['junit', { outputFile: 'test-results/junit.xml' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
`,
      'package.json': JSON.stringify({ name: `qatalyst-${s}`, private: true, scripts: { test: 'playwright test' }, devDependencies: { '@playwright/test': '^1.56.0', '@types/node': '^22.0.0' } }, null, 2) + '\n',
      '.github/workflows/e2e.yml': ciWorkflow(`      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm install && npx playwright install --with-deps chromium`, 'npx playwright test'),
    });
    for (const f of uploads) out[`fixtures/${f}`] = '';
  } else if (framework === 'cypress-js') {
    Object.assign(out, {
      [`cypress/e2e/${s}.cy.js`]: code,
      'cypress.config.js': `const { defineConfig } = require('cypress');
const fs = require('node:fs');

if (fs.existsSync('.env')) process.loadEnvFile('.env');

module.exports = defineConfig({
  e2e: { supportFile: false, env: { ...process.env } },
  downloadsFolder: 'cypress/downloads',
  reporter: 'junit',
  reporterOptions: { mochaFile: 'test-results/junit-[hash].xml' },
});
`,
      'package.json': JSON.stringify({ name: `qatalyst-${s}`, private: true, scripts: { test: 'cypress run' }, devDependencies: { cypress: '^15.0.0' } }, null, 2) + '\n',
      '.github/workflows/e2e.yml': ciWorkflow(`      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm install`, 'npx cypress run'),
    });
    for (const f of uploads) out[`cypress/fixtures/${f}`] = '';
  } else {
    Object.assign(out, {
      [`tests/test_${s}.py`]: code,
      'conftest.py': `import os
from pathlib import Path

import pytest
from selenium import webdriver

if Path(".env").exists():
    for line in Path(".env").read_text().splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


@pytest.fixture
def driver():
    downloads = Path(__file__).parent / "downloads"
    downloads.mkdir(exist_ok=True)
    opts = webdriver.ChromeOptions()
    if os.environ.get("CI"):
        opts.add_argument("--headless=new")
    opts.add_experimental_option("prefs", {"download.default_directory": str(downloads.resolve())})
    d = webdriver.Chrome(options=opts)
    yield d
    d.quit()
`,
      'requirements.txt': 'selenium>=4.25\npytest>=8\n',
      '.github/workflows/e2e.yml': ciWorkflow(`      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install -r requirements.txt`, 'pytest --junitxml=test-results/junit.xml'),
    });
    for (const f of uploads) out[`fixtures/${f}`] = '';
  }

  const run = { 'playwright-ts': 'npm install\nnpx playwright install chromium\nnpx playwright test', 'cypress-js': 'npm install\nnpx cypress run', 'selenium-py': 'pip install -r requirements.txt\npytest' }[framework];
  out['README.md'] = `# ${name}

Dibuat oleh QAtalyst · ${FRAMEWORKS[framework]}

## Cara menjalankan

1. Salin \`.env.example\` menjadi \`.env\` lalu isi nilainya.
2. Jalankan:

\`\`\`
${run}
\`\`\`
${fixtureNote}
## Langkah yang butuh perhatian manual

${manual}

## Kirim hasil ke QAtalyst

Hasil JUnit tersimpan di \`test-results/\`. Kirim ke QAtalyst lewat menu History > Import, atau dari CI:

\`\`\`
curl -X POST "$QATALYST_URL/api/ingest" -H "Authorization: Bearer $QATALYST_INGEST_TOKEN" -H "Content-Type: application/xml" --data-binary @test-results/junit.xml
\`\`\`
`;
  return out;
}
