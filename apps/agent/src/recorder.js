import { chromium } from 'playwright';
import { statSync } from 'node:fs';
import { extname } from 'node:path';
import { recorderScript } from './inject.js';

// Membuka Chromium asli dan memanggil onStep untuk setiap langkah, berurutan, sampai shouldStop() true atau browser ditutup.
export async function record({ url, onStep, shouldStop, headless = false, onReady }) {
  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({ viewport: headless ? undefined : null, acceptDownloads: true });
  const pages = [];
  let current = 0;
  let queue = Promise.resolve();
  // s boleh berupa fungsi async: urutannya dipesan saat event terjadi, isinya diisi belakangan.
  const push = (s) => {
    queue = queue.then(async () => onStep({ locators: [], meta: {}, value: null, ...(typeof s === 'function' ? await s() : s) })).catch((e) => console.error('  ! gagal menyimpan langkah:', e.message));
  };

  await context.exposeBinding('__qaEmit', ({ page }, s) => {
    const tab = pages.indexOf(page);
    if (tab >= 0 && tab !== current) { current = tab; push({ type: 'switchTab', value: String(tab) }); }
    push(s);
  });
  await context.addInitScript(`(${recorderScript.toString()})()`);

  let closed;
  const done = new Promise((r) => { closed = r; });
  context.on('page', (page) => {
    pages.push(page);
    page.on('download', (d) => push(async () => {
      let size = null;
      try { size = statSync(await d.path()).size; } catch { /* download dibatalkan */ }
      return { type: 'download', value: d.suggestedFilename(), meta: { size, ext: extname(d.suggestedFilename()).slice(1) } };
    }));
    page.on('close', () => { if (context.pages().length === 0) closed(); });
    if (pages.length > 1) { current = pages.length - 1; push({ type: 'switchTab', value: String(current), meta: { newTab: true } }); }
  });
  browser.on('disconnected', closed);

  const page = await context.newPage();
  push({ type: 'goto', value: url });
  await page.goto(url).catch((e) => console.error('  ! gagal membuka URL:', e.message));
  onReady?.({ page, context });

  const timer = setInterval(async () => { if (await shouldStop().catch(() => false)) closed(); }, 1500);
  await done;
  clearInterval(timer);
  await queue;
  await browser.close().catch(() => {});
}
