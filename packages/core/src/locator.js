// Format locator untuk disalin (LOC-04) dan baris aksi siap salin (LOC-06).
// Locator mengikuti action model: { kind, value, name?, score, dup? }.
import { pwLocator, cyLocator, CY_ROLE, xpathLit } from './generators.js';
import { envRef, viewportOf } from './model.js';

export const LOCATOR_FORMATS = { pw: 'Playwright', cy: 'Cypress', sej: 'Selenium Java', sep: 'Selenium Python', css: 'CSS', xp: 'XPath' };

const q = (s) => JSON.stringify(String(s ?? ''));
const attr = (a, v) => `[${a}=${q(v)}]`;

// Elemen yang dianggap punya role tertentu, untuk menerjemahkan role ke XPath (Selenium & XPath tidak punya getByRole).
const ROLE_XP = {
  button: "self::button or (self::input and (@type='submit' or @type='button' or @type='reset')) or @role='button'",
  link: "self::a or @role='link'",
  heading: "self::h1 or self::h2 or self::h3 or self::h4 or self::h5 or self::h6 or @role='heading'",
  textbox: "self::textarea or (self::input and (not(@type) or @type='text' or @type='email' or @type='password' or @type='tel' or @type='url')) or @role='textbox'",
  searchbox: "(self::input and @type='search') or @role='searchbox'",
  checkbox: "(self::input and @type='checkbox') or @role='checkbox'",
  radio: "(self::input and @type='radio') or @role='radio'",
  combobox: "self::select or @role='combobox'",
  img: "self::img or @role='img'",
};

function roleXpath(l) {
  const n = xpathLit(l.name ?? '');
  const is = ROLE_XP[l.value] ?? `@role=${xpathLit(l.value)}`;
  // Nama aksesibel bisa dari isi teks, aria-label, value tombol, alt, atau <label for>.
  return `//*[(${is}) and (normalize-space()=${n} or @aria-label=${n} or @value=${n} or @alt=${n} or @id=//label[normalize-space()=${n}]/@for)]`;
}

function toCss(l) {
  if (l.kind === 'testid') return attr('data-testid', l.value);
  if (l.kind === 'placeholder') return attr('placeholder', l.value);
  if (l.kind === 'css') return l.value;
  return null;
}

function toXpath(l) {
  switch (l.kind) {
    case 'xpath': return l.value;
    case 'testid': return `//*[@data-testid=${xpathLit(l.value)}]`;
    case 'placeholder': return `//*[@placeholder=${xpathLit(l.value)}]`;
    case 'text': return `//*[normalize-space(text())=${xpathLit(l.value)}]`;
    case 'label': return `//*[@id=//label[normalize-space()=${xpathLit(l.value)}]/@for]`;
    case 'role': return l.name ? roleXpath(l) : null;
    default: return null;
  }
}

// Satu locator dalam format tertentu, atau null bila jenis locator itu tidak bisa dinyatakan di format tsb.
export function formatLocator(fmt, l) {
  if (!l) return null;
  switch (fmt) {
    case 'pw': return pwLocator('page', l);
    case 'cy':
      if (l.kind === 'xpath' || l.kind === 'label') return null;
      if (l.kind === 'role' && !(CY_ROLE[l.value] && l.name)) return null;
      return cyLocator(l);
    case 'css': return toCss(l);
    case 'xp': return toXpath(l);
    case 'sej': case 'sep': {
      const css = toCss(l), xp = css == null ? toXpath(l) : null;
      if (css == null && xp == null) return null;
      if (fmt === 'sej') return css != null ? `By.cssSelector(${q(css)})` : `By.xpath(${q(xp)})`;
      return css != null ? `(By.CSS_SELECTOR, ${q(css)})` : `(By.XPATH, ${q(xp)})`;
    }
    default: return null;
  }
}

// Locator utama langkah dalam format tsb: pilihan pengguna (step.sel) bila bisa, selain itu kandidat terbaik berikutnya.
export function stepLocator(fmt, step) {
  const ls = step.locators ?? [];
  // Role di Selenium/XPath jadi XPath panjang; tanpa pilihan pengguna, dahulukan kandidat stabil yang ringkas.
  const short = (l) => l.kind !== 'role' && l.score >= 60 && (fmt === 'xp' || toCss(l) != null);
  const pref = step.sel == null && ['sej', 'sep', 'xp'].includes(fmt) ? ls.filter(short) : [];
  const order = [ls[step.sel ?? -1], ...pref, ...ls].filter(Boolean);
  for (const l of order) {
    const s = formatLocator(fmt, l);
    if (s != null) return { locator: l, text: s };
  }
  return null;
}

const KEYS = {
  cy: { Enter: '{enter}', Escape: '{esc}' },
  sej: { Enter: 'Keys.ENTER', Escape: 'Keys.ESCAPE' },
  sep: { Enter: 'Keys.ENTER', Escape: 'Keys.ESCAPE' },
};

// Satu baris aksi siap salin. Hanya untuk format kode (pw, cy, sej, sep).
export function actionLine(fmt, step) {
  const v = step.value ?? '';
  const secret = envRef(v);
  // Langkah di tab ke-n (n>0) memakai variabel page{n+1} di Playwright.
  const P = step.meta?.tab ? `page${step.meta.tab + 1}` : 'page';
  const n = Number(v) || 0, tabVar = n ? `page${n + 1}` : 'page';
  if (step.type === 'goto') return { pw: `await ${P}.goto(${q(v)});`, cy: `cy.visit(${q(v)});`, sej: `driver.get(${q(v)});`, sep: `driver.get(${q(v)})` }[fmt] ?? null;
  if (step.type === 'switchTab') return (step.meta?.newTab
    ? { pw: `await ${tabVar}.waitForLoadState();`, cy: '// Cypress tidak mendukung tab baru: link dibuka di tab yang sama', sej: `driver.switchTo().window(new ArrayList<>(driver.getWindowHandles()).get(${n}));`, sep: `driver.switch_to.window(driver.window_handles[${n}])` }
    : { pw: `await ${tabVar}.bringToFront();`, cy: null, sej: `driver.switchTo().window(new ArrayList<>(driver.getWindowHandles()).get(${n}));`, sep: `driver.switch_to.window(driver.window_handles[${n}])` })[fmt] ?? null;
  if (step.type === 'closeTab') return { pw: `await ${tabVar}.close();`, cy: null, sej: 'driver.close();', sep: 'driver.close()' }[fmt] ?? null;
  if (step.type === 'setViewport') {
    const [w, h] = viewportOf(v);
    return { pw: `await ${P}.setViewportSize({ width: ${w}, height: ${h} });`, cy: `cy.viewport(${w}, ${h});`, sej: `driver.manage().window().setSize(new Dimension(${w}, ${h}));`, sep: `driver.set_window_size(${w}, ${h})` }[fmt] ?? null;
  }
  if (step.type === 'download') return {
    pw: `expect(download.suggestedFilename()).toBe(${q(v)});`,
    cy: `cy.readFile(${q('cypress/downloads/' + v)}, { timeout: 15000 }).should('exist');`,
    sej: `new WebDriverWait(driver, Duration.ofSeconds(15)).until(d -> new File(DOWNLOADS, ${q(v)}).exists());`,
    sep: `wait.until(lambda d: (DOWNLOADS / ${q(v)}).exists())`,
  }[fmt] ?? null;
  const sl = stepLocator(fmt, step);
  if (!sl || !['pw', 'cy', 'sej', 'sep'].includes(fmt)) return null;
  const L = fmt === 'pw' ? sl.text.replace(/^page\./, P + '.') : sl.text;
  if (fmt === 'pw') {
    const val = secret ? `process.env.${secret} ?? ''` : q(v);
    // Klik yang membuka tab baru atau mengunduh file: tunggu event-nya bersamaan dengan klik.
    if (step.type === 'click' && step.meta?.newTab != null && step.meta.newTab !== true) return `const [page${step.meta.newTab + 1}] = await Promise.all([${P}.context().waitForEvent('page'), ${L}.click()]);`;
    if (step.type === 'click' && step.meta?.download) return `const [download] = await Promise.all([${P}.waitForEvent('download'), ${L}.click()]);`;
    return {
      click: `await ${L}.click();`, hover: `await ${L}.hover();`, fill: `await ${L}.fill(${val});`, press: `await ${L}.press(${q(v)});`,
      select: `await ${L}.selectOption(${q(v)});`, check: `await ${L}.check();`, uncheck: `await ${L}.uncheck();`, upload: `await ${L}.setInputFiles(${q('fixtures/' + v)});`,
      assertText: `await expect(${L}).toContainText(${q(v)});`, assertVisible: `await expect(${L}).toBeVisible();`, assertValue: `await expect(${L}).toHaveValue(${val});`,
    }[step.type] ?? null;
  }
  if (fmt === 'cy') {
    if (step.type === 'click' && step.meta?.newTab != null) return `${L}.invoke('removeAttr', 'target').click();`;
    return {
      click: `${L}.click();`, hover: `${L}.trigger('mouseover');`, press: `${L}.type(${q(KEYS.cy[v] ?? v)});`,
      fill: secret ? `${L}.clear().type(Cypress.env(${q(secret)}), { log: false });` : `${L}.clear().type(${q(v)});`,
      select: `${L}.select(${q(v)});`, check: `${L}.check();`, uncheck: `${L}.uncheck();`, upload: `${L}.selectFile(${q('cypress/fixtures/' + v)});`,
      assertText: `${L}.should('contain.text', ${q(v)});`, assertVisible: `${L}.should('be.visible');`, assertValue: `${L}.should('have.value', ${q(v)});`,
    }[step.type] ?? null;
  }
  if (fmt === 'sej') {
    const el = `driver.findElement(${L})`;
    const val = secret ? `System.getenv(${q(secret)})` : q(v);
    return {
      click: `${el}.click();`, check: `${el}.click();`, uncheck: `${el}.click();`, fill: `${el}.sendKeys(${val});`, press: `${el}.sendKeys(${KEYS.sej[v] ?? q(v)});`,
      select: `new Select(${el}).selectByValue(${q(v)});`, upload: `${el}.sendKeys(${q('/path/to/fixtures/' + v)});`, hover: `new Actions(driver).moveToElement(${el}).perform();`,
      assertText: `assertTrue(${el}.getText().contains(${q(v)}));`, assertVisible: `assertTrue(${el}.isDisplayed());`, assertValue: `assertEquals(${val}, ${el}.getAttribute("value"));`,
    }[step.type] ?? null;
  }
  const el = `driver.find_element(*${L})`;
  const val = secret ? `os.environ[${q(secret)}]` : q(v);
  return {
    click: `${el}.click()`, check: `${el}.click()`, uncheck: `${el}.click()`, fill: `${el}.send_keys(${val})`, press: `${el}.send_keys(${KEYS.sep[v] ?? q(v)})`,
    select: `Select(${el}).select_by_value(${q(v)})`, upload: `${el}.send_keys(${q('/path/to/fixtures/' + v)})`, hover: `ActionChains(driver).move_to_element(${el}).perform()`,
    assertText: `assert ${q(v)} in ${el}.text`, assertVisible: `assert ${el}.is_displayed()`, assertValue: `assert ${el}.get_attribute("value") == ${val}`,
  }[step.type] ?? null;
}

// ---------- LOC-07/08: nama elemen, page object, JSON, CSV ----------
// "Tombol Masuk" -> "tombolMasuk". Maks. 5 kata agar nama dari teks panjang tetap ringkas.
const ident = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 5)
  .map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('').replace(/^\d/, '_$&');
const constName = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();

// Elemen unik (per teks locator) dengan nama variabel yang tidak bentrok.
export function locatorList(fmt, steps) {
  const out = [], seen = new Set(), keys = new Set();
  for (const s of steps ?? []) {
    const sl = stepLocator(fmt, s);
    if (!sl || seen.has(sl.text)) continue;
    seen.add(sl.text);
    const base = ident(s.name) || 'elemen';
    let key = base;
    for (let i = 2; keys.has(key); i++) key = base + i;
    keys.add(key);
    out.push({ key, name: s.name || key, locator: sl.text, kind: sl.locator.kind, score: sl.locator.score });
  }
  return out;
}

// Page object sesuai format; null bila belum ada elemen.
export function pageObject(fmt, steps, title = '') {
  const list = locatorList(fmt, steps);
  if (!list.length) return null;
  const t = ident(title) || 'sesi';
  const cls = t[0].toUpperCase() + t.slice(1) + (/page$/i.test(t) ? '' : 'Page');
  const obj = cls[0].toLowerCase() + cls.slice(1);
  if (fmt === 'pw') return `export class ${cls} {\n  constructor(page) {\n    this.page = page;\n${list.map((l) => `    this.${l.key} = ${l.locator};`).join('\n')}\n  }\n}\n`;
  if (fmt === 'cy') return `export const ${obj} = {\n${list.map((l) => `  ${l.key}: () => ${l.locator},`).join('\n')}\n};\n`;
  if (fmt === 'sej') return `import org.openqa.selenium.By;\n\npublic class ${cls} {\n${list.map((l) => `  public static final By ${constName(l.key)} = ${l.locator};`).join('\n')}\n}\n`;
  if (fmt === 'sep') return `from selenium.webdriver.common.by import By\n\n\nclass ${cls}:\n${list.map((l) => `    ${constName(l.key)} = ${l.locator}`).join('\n')}\n`;
  return `export const ${obj} = {\n${list.map((l) => `  ${l.key}: ${q(l.locator)},`).join('\n')}\n};\n`;
}

export function locatorsJson(fmt, steps) {
  return JSON.stringify({ format: LOCATOR_FORMATS[fmt] ?? fmt, locators: locatorList(fmt, steps) }, null, 2);
}

// Sel diawali = + - @ diberi ' agar tidak dijalankan sebagai rumus di Excel/Sheets.
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function locatorsCsv(fmt, steps) {
  const rows = [['key', 'name', 'locator', 'kind', 'score'], ...locatorList(fmt, steps).map((l) => [l.key, l.name, l.locator, l.kind, l.score])];
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
