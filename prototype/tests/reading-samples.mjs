import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const output = resolve('test-results/reading-samples');
await mkdir(output, { recursive: true });
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const source = {
  letters: JSON.parse(await readFile('../content-research/moonlight/letters.trilingual.json', 'utf8')).letters,
  elma: JSON.parse(await readFile('../content-research/elma/prose.trilingual.json', 'utf8')).entries,
};
const expectedIds = { letters: ['08-31-opening', '06-26'], elma: ['elma-m01', 'elma-m07', 'elma-d0827a', 'elma-d0827b'] };
const checks = [], errors = [], requests = [];
function check(name, pass, detail) { checks.push({ name, pass: Boolean(pass), detail }); if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`); }
const compact = text => text.replace(/\s/g, '');
const body = (entry, language) => { const data = entry[{ 'zh-CN': 'zhCN', ja: 'ja', en: 'en' }[language]]; return (data.paragraphs || data.text.split('\n\n')).join(''); };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const state = page => page.evaluate(() => window.__readingSamples.inspect());
async function ready(page, path, desktop = false) {
  await page.goto(base + path);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.sampleReady === 'true');
  if (desktop) await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  if (desktop) await page.waitForTimeout(150);
}
const screen = (page, name) => page.screenshot({ path: resolve(output, `${name}.png`) });
async function paperFits(page) {
  return page.evaluate(() => [...document.querySelectorAll('canvas article')].map(article => {
    const copy = article.querySelector('[data-sample-copy]'), footer = article.querySelector('[data-sample-paper-footer]');
    const paragraphs = [...copy.querySelectorAll('p')];
    return { original: article.dataset.original, width: article.offsetWidth, height: article.offsetHeight, scrollHeight: article.scrollHeight,
      copyBottom: copy.offsetTop + copy.offsetHeight, footerTop: footer.offsetTop,
      overflow: paragraphs.some(p => p.scrollWidth > p.clientWidth),
    };
  }));
}
let active;
try {
  for (const section of ['letters', 'elma']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = active = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    for (const language of ['zh-CN', 'ja', 'en']) {
      await ready(page, `/reading-samples/${section}/?lang=${language}&leaf=${section === 'letters' ? '08-31-opening' : 'elma-p002'}&part=0&view=overview`, true);
      const model = await page.locator('#sample-content').evaluate(e => JSON.parse(e.textContent));
      const initial = await state(page);
      check(`${section}/${language}: sample entry IDs and order`, JSON.stringify(model.entries.map(e => e.id)) === JSON.stringify(expectedIds[section]));
      for (const id of expectedIds[section]) {
        const text = initial.frames.flatMap(frame => frame.pieces.filter(piece => piece && model.originals.some(original => original.id === piece.original && original.entryId === id)))
          .map(piece => piece.blocks.map(block => block.text).join('')).join('');
        check(`${section}/${language}/${id}: all source text appears exactly once`, compact(text) === compact(body(source[section].find(entry => entry.id === id), language)));
      }
      for (let index = 0; index < initial.frames.length; index++) {
        const layout = await paperFits(page);
        check(`${section}/${language}: frame ${index + 1} fits fixed paper`, layout.every(item => item.width === 800 && item.height === (section === 'letters' ? 1120 : 1000) && item.scrollHeight <= item.height && !item.overflow && item.copyBottom <= item.footerTop), layout);
        if (index === 0) await screen(page, `${section}-${language}-overview`);
        if (index < initial.frames.length - 1) { await page.locator('[data-sample-next]').click(); await page.waitForTimeout(60); }
      }
      check(`${section}/${language}: end does not wrap`, await page.locator('[data-sample-next]').isDisabled());
    }
    await ready(page, `/reading-samples/${section}/?lang=zh-CN&leaf=${section === 'elma' ? 'elma-p050' : '06-26'}&part=0&view=overview`, true);
    const original = (await state(page)).original;
    await page.locator('[data-sample-menu-open]').click();
    await page.locator('[data-sample-language]').selectOption('en');
    check(`${section}: changing language keeps the original`, (await state(page)).original === original && (await state(page)).language === 'en');
    const zoomButton = section === 'letters' ? 'button[data-study-view]' : '[data-diary-side="0"]';
    await page.locator(zoomButton).click(); await page.waitForTimeout(100);
    const line = await page.evaluate(section => {
      const layout = section === 'letters' ? window.__paperStudy.inspect().layout : window.__elmaStudy.inspect().layouts[0];
      const rect = layout.paragraphs.find(p => p.rects.length).rects[0];
      const project = (x, y) => section === 'letters' ? window.__paperStudy.project(x, y) : window.__elmaStudy.project(0, x, y);
      return { a: project(rect.x + 3, rect.y + rect.height / 2), b: project(rect.x + Math.min(rect.width - 3, 220), rect.y + rect.height / 2) };
    }, section);
    await page.mouse.move(line.a.x, line.a.y); await page.mouse.down();
    await page.mouse.move(line.b.x, line.b.y, { steps: 16 }); await page.mouse.up();
    check(`${section}: native mouse selects formal text in the 3D paper`, await page.evaluate(() => (getSelection()?.toString().length || 0) > 3));
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await page.mouse.wheel(0, 600); await page.waitForTimeout(250);
    const scrollBefore = await page.evaluate(() => scrollY);
    await screen(page, `${section}-en-close`);
    await page.locator('[data-sample-scan-open]').first().click();
    const expectedScan = section === 'letters' ? 'moonlight-24.webp' : 'elma-27.webp';
    check(`${section}: current original scan`, (await page.locator('.sample-scan img').getAttribute('src')).endsWith(expectedScan));
    await page.locator('.sample-scan img').evaluate(image => image.decode());
    await page.keyboard.press('Escape');
    check(`${section}: closing original keeps close view and scroll`, await page.evaluate(before => document.documentElement.dataset.studyView === 'reading' && Math.abs(scrollY - before) < 3, scrollBefore));
    await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true'); await page.waitForTimeout(200);
    check(`${section}: refresh restores language and original`, (await state(page)).original === original && (await state(page)).language === 'en');
    check(`${section}: refresh restores close view and scroll`, await page.evaluate(before => document.documentElement.dataset.studyView === 'reading' && Math.abs(scrollY - before) < 3, scrollBefore), { before: scrollBefore, after: await page.evaluate(() => scrollY) });
    await page.keyboard.press('Escape');
    await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
    check(`${section}: Escape overview is retained after refresh`, await page.evaluate(() => document.documentElement.dataset.studyView === 'overview'));
    if (section === 'elma') {
      await page.locator('[data-sample-menu-open]').click(); await page.locator('[data-sample-entry="elma-d0827b"]').click();
      check('Elma: same-date second entry opens its own right-page text', (await state(page)).original === 'elma-p083');
    }
    await context.close();
  }

  for (const width of [320, 390, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page = active = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    for (const section of ['letters', 'elma']) for (const language of ['zh-CN', 'ja', 'en']) {
      await ready(page, `/reading-samples/mobile/?section=${section}&lang=${language}`);
      const result = await page.evaluate(() => ({
        originals: [...document.querySelectorAll('.mobile-page')].map(page => ({ original: page.dataset.original, entry: page.dataset.entry,
          text: [...page.querySelectorAll('.page-copy p')].map(p => p.textContent).join(''),
          height: page.offsetHeight, viewport: page.parentElement.clientHeight, overflow: page.scrollWidth > page.clientWidth,
        })),
      }));
      check(`mobile/${width}/${section}/${language}: original count`, result.originals.length === (section === 'letters' ? 11 : 88));
      check(`mobile/${width}/${section}/${language}: readable width and full original height`, result.originals.every(original => !original.overflow && original.height >= original.viewport), result);
      for (const id of expectedIds[section]) check(`mobile/${width}/${language}/${id}: full source text exactly once`,
        compact(result.originals.filter(original => original.entry === id).map(original => original.text).join('')) === compact(body(source[section].find(entry => entry.id === id), language)));
      if (section === 'elma') {
        check(`mobile/${width}/${language}: blank 085 preserved`, result.originals.find(original => original.original === 'elma-p085').text === '');
        check(`mobile/${width}/${language}: concluding prose belongs to 084`, result.originals.find(original => original.original === 'elma-p084').text.length > 0);
      }
    }
    await ready(page, '/reading-samples/mobile/?section=letters&lang=zh-CN&leaf=06-26');
    await page.locator('.mobile-leaf').nth(1).evaluate(leaf => leaf.scrollTo({ top: 460, behavior: 'instant' }));
    await page.waitForTimeout(220);
    const before = (await state(page)).pages[1].scrollTop;
    check(`mobile/${width}: long original scrolls without turning`, before > 300 && (await state(page)).current === 1);
    await screen(page, `mobile-${width}-long-letter`);
    await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.sampleReady === 'true');
    check(`mobile/${width}: refresh restores original and position`, (await state(page)).original === '06-26' && Math.abs((await state(page)).pages[1].scrollTop - before) < 3, await state(page));
    await page.locator('[data-sample-menu-open]').click();
    await page.locator('[data-sample-language]').selectOption('ja');
    check(`mobile/${width}: language keeps original`, (await state(page)).original === '06-26' && (await state(page)).language === 'ja');
    await page.locator('[data-sample-menu-open]').click();
    await page.locator('[data-sample-language]').selectOption('zh-CN');
    check(`mobile/${width}: language restores its own reading position`, Math.abs((await state(page)).pages[1].scrollTop - before) < 3);
    await page.locator('[data-sample-menu-open]').click(); await page.locator('[data-sample-scan-open]').click();
    await page.locator('.sample-scan img').evaluate(image => image.decode());
    check(`mobile/${width}: long letter opens correct scan`, (await page.locator('.sample-scan img').getAttribute('src')).endsWith('moonlight-24.webp'));
    await page.locator('[data-sample-scan-close]').click();
    check(`mobile/${width}: original viewer preserves position`, Math.abs((await state(page)).pages[1].scrollTop - before) < 3);
    await page.setViewportSize({ width: width === 430 ? 390 : 430, height: 760 });
    check(`mobile/${width}: resize keeps current original`, (await state(page)).original === '06-26');
    await page.setViewportSize({ width, height: 844 });
    await ready(page, '/reading-samples/mobile/?section=elma&lang=zh-CN&leaf=elma-p003');
    await screen(page, `mobile-${width}-quiet-page`);
    const quiet = await page.locator('[data-original="elma-p003"] .page-copy').evaluate(copy => ({ top: copy.offsetTop, height: copy.offsetHeight, page: copy.parentElement.offsetHeight }));
    check(`mobile/${width}: quiet page text stays low`, quiet.top + quiet.height > quiet.page * .7, quiet);
    await context.close();
  }
  check('mobile does not request Three or desktop light assets', !requests.some(url => /\/reading-light\/|\/three[./]|reading-samples-desktop/.test(url)), requests.filter(url => /reading-light|three/.test(url)));
  check('no browser runtime errors', errors.length === 0, errors);
  console.log(`Passed ${checks.length} reading sample checks.`);
} catch (error) {
  if (active && !active.isClosed()) await screen(active, 'failure').catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ checks, errors, limitations: ['Installed Edge only; mobile is browser emulation, not real-device acceptance.'] }, null, 2));
  await browser.close();
}
