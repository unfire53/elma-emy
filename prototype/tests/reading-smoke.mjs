import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const output = resolve('test-results');
await mkdir(output, { recursive: true });
const checks = [];
const errors = [];
let activePage;
function check(name, passed, detail = '') {
  checks.push({ name, passed });
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail)}`);
}
const browser = await chromium.launch({ headless: true, ...(process.env.READING_BROWSER_PATH ? { executablePath: process.env.READING_BROWSER_PATH } : { channel: process.env.READING_BROWSER || 'msedge' }) });
async function ready(page, route) {
  activePage = page;
  await page.goto(base + route);
  await page.waitForLoadState('networkidle');
  await page.waitForSelector(route.startsWith('/preview/') ? '#reader-preview' : 'html[data-reader-ready]');
  await page.waitForTimeout(250);
}
async function view(page) { return page.locator('.reader-app').getAttribute('data-view'); }
async function screen(page, name) { await page.screenshot({ path: resolve(output, name) }); }
function observe(page) { page.on('pageerror', error => errors.push(error.message)); }
async function swipe(page, context, start, end) {
  const client = await context.newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start[0], y: start[1], id: 0 }] });
  for (let i = 1; i <= 12; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start[0] + (end[0] - start[0]) * i / 12, y: start[1] + (end[1] - start[1]) * i / 12, id: 0 }] });
    await page.waitForTimeout(14);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
  await client.detach();
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  observe(page);
  await ready(page, '/letters/');
  check('desktop letter starts in whole-paper view', await view(page) === 'overview');
  const rect = await page.locator('[data-page="letter-1"]').boundingBox();
  check('whole letter fits with wood margins', rect.x > 50 && rect.y > 70 && rect.y + rect.height < 900, rect);
  await screen(page, 'desktop-letters-overview.png');
  await page.locator('#letter-1-p1').dblclick({ position: { x: 40, y: 10 } });
  check('selecting words does not zoom', await view(page) === 'overview');
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.locator('[data-page="letter-1"]').click({ position: { x: 15, y: 100 } });
  await page.waitForTimeout(180);
  check('blank paper click enters close reading', await view(page) === 'reading');
  check('reading has a real scrollable document', await page.evaluate(() => document.documentElement.scrollHeight > innerHeight));
  await page.evaluate(() => {
    const range = document.createRange(); range.selectNodeContents(document.querySelector('#letter-1-p1'));
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
  });
  check('body text can be selected', (await page.evaluate(() => getSelection().toString())).length > 35);
  check('body is not duplicated', await page.locator('#letter-1-p1').count() === 1);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.mouse.wheel(0, 330);
  await page.waitForTimeout(270);
  check('wheel scrolls instead of zooming', await page.evaluate(() => scrollY > 100) && await view(page) === 'reading');
  await screen(page, 'desktop-letters-reading.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(160);
  check('Escape restores whole paper', await view(page) === 'overview');
  await page.locator('[data-toggle-view]').click();
  await page.goBack();
  await page.waitForTimeout(200);
  check('browser back restores view', await view(page) === 'overview');
  await page.locator('.reading-settings summary').click();
  await page.locator('[data-font-step="1"]').click();
  await page.waitForTimeout(160);
  check('font increase enters reading with larger text', await view(page) === 'reading' && await page.locator('[data-font-label]').innerText() === '22');
  await page.locator('[data-reset-settings]').click();
  await page.locator('.reading-settings summary').click();
  await page.locator('[data-page="letter-1"] [data-open-scan]').click();
  check('original reference is a separate dialog', await page.locator('.scan-dialog').evaluate(d => d.open));
  await page.locator('[data-close-scan]').click();
  check('closing reference returns to live text', await view(page) === 'reading');

  await ready(page, '/elma/');
  check('desktop diary starts as full spread', await view(page) === 'overview' && (await page.locator('[data-page-counter]').innerText()).includes('跨页'));
  const left = await page.locator('[data-page="diary-1"]').boundingBox();
  const right = await page.locator('[data-page="diary-2"]').boundingBox();
  check('two pages visible side by side', left.x > 20 && right.x > left.x && right.x + right.width < 1420, [left, right]);
  check('quiet facing page is preserved', await page.locator('#diary-2-p1').isVisible());
  await screen(page, 'desktop-elma-overview.png');
  await page.locator('[data-page="diary-2"]').click({ position: { x: 20, y: 160 } });
  await page.waitForTimeout(180);
  check('right page click reads right page', await view(page) === 'reading' && page.url().includes('leaf=diary-2'));
  await page.locator('[data-next]').click();
  await page.waitForTimeout(220);
  check('close reading turns one page', page.url().includes('leaf=diary-3'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  check('return full view keeps spread', await page.locator('[data-page-counter]').innerText() === '第 2 / 2 跨页');

  await ready(page, '/preview/');
  await page.locator('[data-section="elma"]').click();
  await page.locator('[data-device="phone"]').click();
  const frame = page.frameLocator('#reader-preview');
  await frame.locator('html[data-reader-ready]').waitFor();
  await page.waitForTimeout(300);
  check('comparison preview loads real diary', await frame.locator('.reader-app').getAttribute('data-section') === 'elma');
  check('phone comparison uses mobile layout', await frame.locator('.reader-app').getAttribute('data-view') === 'reading' && !await frame.locator('[data-toggle-view]').isVisible());
  await frame.locator('[data-next]').click();
  await page.waitForTimeout(250);
  check('comparison preview is interactive', await frame.locator('[data-page-counter]').innerText() === '第 2 / 4 页');
  await screen(page, 'comparison-preview.png');

  for (const width of [320, 390, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const phone = await context.newPage(); observe(phone);
    await ready(phone, '/letters/');
    check(`${width}px letter opens in reading`, await view(phone) === 'reading');
    check(`${width}px no horizontal document overflow`, await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    check(`${width}px no custom zoom control`, !await phone.locator('[data-toggle-view]').isVisible());
    check(`${width}px readable text size`, await phone.locator('.paper-copy').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 18);
    await phone.mouse.wheel(0, 360); await phone.waitForTimeout(230);
    check(`${width}px letter scrolls vertically`, await phone.evaluate(() => scrollY > 150));
    if (width === 390) { await phone.evaluate(() => scrollTo(0, 0)); await screen(phone, 'mobile-letters.png'); }
    await ready(phone, '/elma/');
    check(`${width}px diary opens as single page`, await view(phone) === 'reading' && await phone.locator('[data-page-counter]').innerText() === '第 1 / 4 页');
    if (width === 390) await screen(phone, 'mobile-elma.png');
    await phone.mouse.wheel(0, 330); await phone.waitForTimeout(320);
    const before = await phone.evaluate(() => scrollY);
    await phone.locator('[data-next]').click(); await phone.waitForTimeout(250);
    check(`${width}px next opens quiet facing page`, phone.url().includes('leaf=diary-2') && await phone.locator('[data-page-counter]').innerText() === '第 2 / 4 页');
    if (width === 390) await screen(phone, 'mobile-elma-quiet-page.png');
    await phone.locator('[data-previous]').click(); await phone.waitForTimeout(320);
    const after = await phone.evaluate(() => scrollY);
    check(`${width}px revisiting restores position`, Math.abs(before - after) < 75, [before, after]);
    await phone.evaluate(() => scrollTo(0, 0));
    if (width === 390) {
      await swipe(phone, context, [320, 450], [65, 454]);
      check('horizontal touch turns one page', phone.url().includes('leaf=diary-2'), phone.url());
      await swipe(phone, context, [170, 580], [174, 260]);
      check('vertical touch does not turn page', phone.url().includes('leaf=diary-2'), phone.url());
    }
    await ready(phone, '/elma/');
    const found = await phone.evaluate(() => window.find('最后一辆巴士', false, false, true));
    await phone.waitForTimeout(650);
    check(`${width}px find reaches off-screen page`, found && phone.url().includes('leaf=diary-4'), phone.url());
    const match = await phone.locator('#diary-4-p2').boundingBox();
    check(`${width}px find match is visible`, match.x >= -1 && match.x < width && match.y < 844 && match.y + match.height > 68, match);
    await ready(phone, '/elma/?leaf=diary-3&view=reading#diary-3-p3');
    check(`${width}px deep link selects page`, await phone.locator('[data-page-counter]').innerText() === '第 3 / 4 页');
    await phone.setViewportSize({ width: 844, height: width }); await phone.waitForTimeout(350);
    check(`${width}px rotation keeps mobile layout`, await view(phone) === 'reading' && !await phone.locator('[data-toggle-view]').isVisible());
    await context.close();
  }
  check('no uncaught browser errors', errors.length === 0, errors);
  await desktop.close();
  console.log(JSON.stringify({ passed: checks.length, screenshots: output, errors }));
} catch (error) {
  if (activePage && !activePage.isClosed()) await screen(activePage, 'failure.png');
  throw error;
} finally {
  await writeFile(resolve(output, 'reading-report.json'), JSON.stringify({ browser: 'Installed Microsoft Edge / Chromium', checks, errors, limitations: ['Phone dimensions and touch are emulated; real iPhone Safari and Android devices remain to be checked.', 'Find uses the browser window.find engine; the native find UI still needs manual verification.'] }, null, 2));
  await browser.close();
}
