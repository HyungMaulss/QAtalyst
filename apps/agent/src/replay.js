import { chromium } from 'playwright';
import { join } from 'node:path';
import { describeStep, envRef, pickLocator, PAGE_LEVEL } from '@qatalyst/core';

const TIMEOUT = 10_000;

function toLocator(page, l) {
  switch (l.kind) {
    case 'testid': return page.getByTestId(l.value);
    case 'role': return page.getByRole(l.value, l.name ? { name: l.name, exact: true } : {});
    case 'label': return page.getByLabel(l.value, { exact: true });
    case 'placeholder': return page.getByPlaceholder(l.value, { exact: true });
    case 'text': return page.getByText(l.value, { exact: true });
    case 'xpath': return page.locator('xpath=' + l.value);
    default: return page.locator(l.value);
  }
}

async function until(fn, msg) {
  const end = Date.now() + TIMEOUT;
  let last;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(msg + (last ? ` (${last.message.split('\n')[0]})` : ''));
}

function resolveValue(v) {
  const name = envRef(v);
  if (!name) return v ?? '';
  if (process.env[name] === undefined) throw new Error(`Variabel ${name} belum diisi di file .env Agent`);
  return process.env[name];
}

// Menjalankan action model langsung dengan Playwright (REC-13) dan melaporkan hasil per langkah.
export async function replay({ steps, headless = true, fixturesDir = join(process.cwd(), 'fixtures'), onCase = async () => {} }) {
  const browser = await chromium.launch({ headless });
  const ctx = await browser.newContext({ acceptDownloads: true });
  ctx.setDefaultTimeout(TIMEOUT);
  let page = await ctx.newPage();
  const tabs = [page];
  let pending = null;
  let failed = false;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i], next = steps[i + 1];
    const name = describeStep(s);
    if (failed) { await onCase({ idx: i, name, status: 'skipped', duration_ms: 0 }); continue; }
    const t0 = Date.now();
    try {
      if (next?.type === 'switchTab' && next.meta?.newTab) pending = ctx.waitForEvent('page', { timeout: TIMEOUT });
      if (next?.type === 'download') pending = page.waitForEvent('download', { timeout: TIMEOUT });
      pending?.catch(() => {});
      let L = null;
      if (!PAGE_LEVEL.has(s.type)) {
        const l = pickLocator(s);
        if (!l) throw new Error('Langkah tidak punya locator');
        L = toLocator(page, l);
      }
      const v = s.value;
      switch (s.type) {
        case 'goto': await page.goto(v); break;
        case 'click': await L.click(); break;
        case 'hover': await L.hover(); break;
        case 'fill': await L.fill(resolveValue(v)); break;
        case 'press': await L.press(v); break;
        case 'select': await L.selectOption(resolveValue(v)); break;
        case 'check': await L.check(); break;
        case 'uncheck': await L.uncheck(); break;
        case 'upload': await L.setInputFiles(String(v).split(',').map((f) => join(fixturesDir, f.trim()))); break;
        case 'switchTab':
          if (s.meta?.newTab) { page = await pending; tabs.push(page); await page.waitForLoadState(); }
          else page = tabs[Number(v)] ?? tabs[0];
          await page.bringToFront();
          break;
        case 'download': {
          const d = await pending;
          if (d.suggestedFilename() !== v) throw new Error(`File terunduh "${d.suggestedFilename()}", bukan "${v}"`);
          break;
        }
        case 'assertText': await until(async () => (await L.innerText()).includes(resolveValue(v)), `Teks "${v}" tidak ditemukan`); break;
        case 'assertVisible': await L.waitFor({ state: 'visible' }); break;
        case 'assertEnabled': await until(() => L.isEnabled(), 'Elemen tidak aktif'); break;
        case 'assertValue': await until(async () => (await L.inputValue()) === resolveValue(v), `Nilai bukan "${v}"`); break;
        case 'assertCount': await until(async () => (await L.count()) === Number(v), `Jumlah elemen bukan ${v}`); break;
        case 'assertUrl': await until(() => page.url() === v, `URL ${page.url()} bukan ${v}`); break;
        case 'assertTitle': await until(async () => (await page.title()) === v, `Judul bukan "${v}"`); break;
        default: throw new Error(`Tipe langkah tidak dikenal: ${s.type}`);
      }
      await onCase({ idx: i, name, status: 'passed', duration_ms: Date.now() - t0 });
    } catch (e) {
      failed = true;
      const screenshot = await page.screenshot({ type: 'jpeg', quality: 50 }).catch(() => null);
      await onCase({ idx: i, name, status: 'failed', duration_ms: Date.now() - t0, error: e.message.split('\n').slice(0, 6).join('\n'), screenshot });
    }
  }
  await browser.close();
  return failed ? 'failed' : 'passed';
}
