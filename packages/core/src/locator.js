// Format locator untuk disalin (LOC-04) dan baris aksi siap salin (LOC-06).
// Locator mengikuti action model: { kind, value, name?, score, dup? }.
import { pwLocator, cyLocator, CY_ROLE, xpathLit } from './generators.js';
import { envRef } from './model.js';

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
  if (step.type === 'goto') return { pw: `await page.goto(${q(v)});`, cy: `cy.visit(${q(v)});`, sej: `driver.get(${q(v)});`, sep: `driver.get(${q(v)})` }[fmt] ?? null;
  const sl = stepLocator(fmt, step);
  if (!sl || !['pw', 'cy', 'sej', 'sep'].includes(fmt)) return null;
  const L = sl.text;
  if (fmt === 'pw') {
    const val = secret ? `process.env.${secret} ?? ''` : q(v);
    return {
      click: `await ${L}.click();`, hover: `await ${L}.hover();`, fill: `await ${L}.fill(${val});`, press: `await ${L}.press(${q(v)});`,
      select: `await ${L}.selectOption(${q(v)});`, check: `await ${L}.check();`, uncheck: `await ${L}.uncheck();`, upload: `await ${L}.setInputFiles(${q('fixtures/' + v)});`,
      assertText: `await expect(${L}).toContainText(${q(v)});`, assertVisible: `await expect(${L}).toBeVisible();`, assertValue: `await expect(${L}).toHaveValue(${val});`,
    }[step.type] ?? null;
  }
  if (fmt === 'cy') {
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
