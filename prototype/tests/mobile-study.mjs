import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('test-results/mobile-study');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const checks = [], errors = [];
function check(name, pass, detail) {
  checks.push({ name, pass, detail });
  if (!pass) throw new Error(name + ': ' + JSON.stringify(detail));
}
const state = p => p.evaluate(() => window.__mobileStudy.inspect());
async function touch(page, context, start, end) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start[0], y: start[1], id: 0 }] });
  for (let i = 1; i <= 16; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start[0] + (end[0] - start[0]) * i / 16, y: start[1] + (end[1] - start[1]) * i / 16, id: 0 }] });
    await page.waitForTimeout(18);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600); await cdp.detach();
}
try {
  for (const width of [320, 390, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    for (const section of ['letters', 'elma']) {
      await page.goto(`http://127.0.0.1:4321/mobile-study/?section=${section}`);
      await page.waitForFunction(() => document.documentElement.dataset.mobileReady === 'true');
      await page.waitForLoadState('networkidle');
      const initial = await state(page);
      const originals = await page.evaluate(section => JSON.parse(document.querySelector('#mobile-content').textContent)[section].pages, section);
      check(`${width} ${section} one article per original`, initial.pages.length === originals.length);
      check(`${width} ${section} lossless content and original order`, originals.every((source, i) => initial.pages[i].original === source.id && initial.pages[i].text === source.paragraphs.map(p => p.text).join('')));
      check(`${width} ${section} paragraphs remain whole`, await page.evaluate(sources => sources.every((source, i) => {
        const page = document.querySelectorAll('.mobile-page')[i];
        return source.paragraphs.every(p => page.querySelectorAll(`[data-block="${p.id}"]`).length === 1 && page.querySelector(`[data-block="${p.id}"]`).textContent === p.text);
      }), originals));
      check(`${width} ${section} widths fit without horizontal text overflow`, initial.pages.every(p => p.width === width && !p.overflow), initial);
      check(`${width} ${section} originals retain date and title`, await page.evaluate(sources => sources.every((source, i) => {
        const page = document.querySelectorAll('.mobile-page')[i];
        return (!source.date || page.querySelector('.page-heading').textContent.includes(source.date)) && (!source.title || page.querySelector('.page-title').textContent === source.title);
      }), originals));
      check(`${width} ${section} no body overflow`, await page.evaluate(() => document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight));
      check(`${width} ${section} 18px readable native copy`, await page.locator('.page-copy').first().evaluate(e => getComputedStyle(e).fontSize === '18px' && getComputedStyle(e).userSelect !== 'none'));
      check(`${width} ${section} paper grain retains physical ratio without stretching with text`, await page.locator('.mobile-page').first().evaluate(e => {
        const tile = getComputedStyle(e).backgroundSize.split(' ').map(parseFloat);
        return tile[0] === 320 && Math.abs(tile[1] - 320 * 1201 / 2048) < .001
          && getComputedStyle(e, '::before').backgroundSize === '100% auto';
      }));
      check(`${width} ${section} original count only`, (await page.locator('[data-counter]').textContent()) === `原件 1 / ${originals.length}`);
      if (section === 'letters') {
        const cdp = await context.newCDPSession(page);
        await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument');
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.page-copy p' });
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
        check(`${width} letters actually renders selected STKaiti`, fonts.some(font => font.familyName === 'STKaiti' && font.glyphCount > 10), fonts);
        await cdp.detach();
        check(`${width} letters uses bluer pen ink`, await page.locator('.page-copy').first().evaluate(e => getComputedStyle(e).color === 'rgb(82, 110, 159)'));
        check(`${width} ruled sheet stays aligned after every paragraph`, await page.locator('.mobile-page').first().evaluate(e => {
          const origin = e.getBoundingClientRect().top + 30;
          return [...e.querySelectorAll('.page-copy p')].every(p => Math.abs((p.getBoundingClientRect().top - origin) / 34 - Math.round((p.getBoundingClientRect().top - origin) / 34)) < .01);
        }));
        check(`${width} rules are decorative and do not block text`, await page.locator('.mobile-page').first().evaluate(e => {
          const rules = getComputedStyle(e, '::after');
          return rules.content === '""' && rules.pointerEvents === 'none' && rules.backgroundImage.includes('repeating-linear-gradient');
        }));
      } else {
        check(`${width} Elma keeps original type and unruled paper`, await page.locator('.mobile-page').first().evaluate(e => !getComputedStyle(e).fontFamily.includes('Letter Kaiti') && getComputedStyle(e, '::after').content === 'none'));
      }
      await page.screenshot({ path: resolve(output, `${section}-${width}.png`) });

      // Vertical native scrolling stays inside the same original, including its bottom.
      const first = page.locator('.mobile-leaf').first();
      await first.evaluate(e => { e.scrollTop = 160; });
      const offset = (await state(page)).pages[0].scrollTop;
      check(`${width} ${section} long original scrolls continuously`, offset > 0);
      await first.evaluate(e => { e.scrollTop = e.scrollHeight; });
      await page.waitForTimeout(120);
      check(`${width} ${section} reaching bottom does not turn original`, (await state(page)).current === 0);
      await page.screenshot({ path: resolve(output, `${section}-${width}-bottom.png`) });
      await first.evaluate(e => { e.scrollTop = 160; });
      const savedOffset = (await state(page)).pages[0].scrollTop;
      await page.waitForTimeout(60);
      check(`${width} ${section} sunlight follows paper scrolling`, await page.evaluate(offset => Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--paper-offset')) - offset) < 1, savedOffset));
      await page.locator('[data-next]').click(); await page.waitForTimeout(150);
      check(`${width} ${section} next moves to next original`, (await state(page)).current === 1);
      await page.locator('[data-prev]').click(); await page.waitForTimeout(150);
      check(`${width} ${section} returning keeps vertical position`, Math.abs((await state(page)).pages[0].scrollTop - savedOffset) < 1);
      await page.setViewportSize({ width, height: 780 });
      await page.waitForTimeout(150);
      const resized = await state(page);
      check(`${width} ${section} height change resizes viewport without splitting`, resized.pages.length === originals.length && resized.pages[0].viewportHeight === 688 && resized.current === 0);
      await page.setViewportSize({ width, height: 844 });
      await first.evaluate(e => { e.scrollTop = 0; });
      if (width === 390) {
        await touch(page, context, [180, 680], [180, 240]);
        check(`${section} vertical touch scrolls same original`, (await state(page)).current === 0 && (await state(page)).pages[0].scrollTop > 0);
        await touch(page, context, [350, 380], [40, 380]);
        check(`${section} horizontal touch switches one original`, (await state(page)).current === 1, await state(page));
        await page.locator('[data-prev]').click(); await page.waitForTimeout(150);
        await first.evaluate(e => { e.scrollTop = 0; });
      }
      const rect = await page.locator('.page-copy p').first().boundingBox();
      await page.mouse.move(rect.x + 2, rect.y + 12); await page.mouse.down();
      await page.mouse.move(rect.x + 125, rect.y + 12, { steps: 12 }); await page.mouse.up();
      check(`${width} ${section} native text selection`, (await page.evaluate(() => getSelection().toString())).length > 2);
      check(`${width} ${section} selection locks horizontal page switching`, await page.locator('.mobile-pages').evaluate(e => getComputedStyle(e).overflowX === 'hidden'));
      check(`${width} ${section} selection retains vertical reading`, await first.evaluate(e => getComputedStyle(e).overflowY === 'auto'));
      await page.evaluate(() => getSelection().removeAllRanges());
      await page.waitForTimeout(60);
      check(`${width} ${section} clearing selection restores swipe`, await page.locator('.mobile-pages').evaluate(e => getComputedStyle(e).overflowX === 'auto'));
      if (section === 'elma') {
        await page.locator('[data-next]').click(); await page.waitForTimeout(150);
        check(`${width} quiet original retained`, (await state(page)).pages[1].text === originals[1].paragraphs[0].text);
        const quietRect = await page.locator('[data-source="1"] .page-copy p').boundingBox();
        check(`${width} quiet original preserves lower whitespace placement`, quietRect.y > 500, quietRect);
        await page.screenshot({ path: resolve(output, `quiet-${width}.png`) });
      }
      const beforeScan = await state(page);
      await page.locator('[data-menu-open]').click(); await page.locator('[data-scan-open]').click();
      check(`${width} ${section} supplemental scan opens`, await page.locator('.mobile-scan').evaluate(d => d.open));
      await page.locator('[data-scan-close]').click();
      const afterScan = await state(page);
      check(`${width} ${section} scan preserves original and position`, afterScan.current === beforeScan.current && afterScan.pages[beforeScan.current].scrollTop === beforeScan.pages[beforeScan.current].scrollTop);
      // Reflow across orientation changes must keep original identity and DOM paragraphs.
      await page.evaluate(() => { window.testParagraph = document.querySelector('.page-copy p'); });
      const beforeRotate = await state(page);
      await page.setViewportSize({ width: 844, height: width }); await page.waitForTimeout(150);
      check(`${width} ${section} landscape retains original and nodes`, (await state(page)).current === beforeRotate.current && await page.evaluate(() => window.testParagraph === document.querySelector('.page-copy p')));
      await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(150);
      const saved = await state(page);
      const other = section === 'letters' ? 'elma' : 'letters';
      await page.locator('[data-menu-open]').click(); await page.locator(`[data-section="${other}"]`).click();
      check(`${width} ${section} menu changes section`, (await state(page)).section === other);
      await page.locator('[data-menu-open]').click(); await page.locator(`[data-section="${section}"]`).click();
      const restored = await state(page);
      check(`${width} ${section} menu round trip preserves reading position`, restored.current === saved.current && restored.pages[saved.current].scrollTop === saved.pages[saved.current].scrollTop);
      if (width === 390) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
        await page.waitForTimeout(120);
        check(`${section} browser zoom stays enabled and locks switching`, await page.evaluate(() => visualViewport.scale > 1.4 && getComputedStyle(document.querySelector('.mobile-pages')).overflowX === 'hidden'));
        await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
        await page.waitForTimeout(120);
        check(`${section} leaving browser zoom restores switching`, await page.locator('.mobile-pages').evaluate(e => getComputedStyle(e).overflowX === 'auto'));
        await cdp.detach();
      }
    }
    check(`${width} no phone Three or PBR downloads`, !requests.some(url => /three|paper-normal|paper-roughness|stock-(color|normal|roughness)|reference-paper-v2/.test(url)));
    await context.close();
  }
  // A single very long Unicode paragraph stays whole, regardless of screen height.
  const context = await browser.newContext({ viewport: { width: 320, height: 650 }, isMobile: true });
  const page = await context.newPage();
  await page.route('**/mobile-study/**', async route => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({ response, body: html.replace('窗边的光落在桌上，木纹一点点亮起来。', '纸上的阳光🌤️。'.repeat(300)) });
  });
  await page.goto('http://127.0.0.1:4321/mobile-study/');
  await page.waitForFunction(() => document.documentElement.dataset.mobileReady === 'true');
  check('long Unicode paragraph stays in one original without splitting', await page.locator('[data-block="letter-1-p1"]').count() === 1 && (await state(page)).pages.length === 2 && (await page.locator('[data-block="letter-1-p1"]').textContent()).includes('纸上的阳光🌤️。'.repeat(300)));
  await context.close();
  check('no page errors', errors.length === 0, errors);
  console.log(JSON.stringify({ passed: checks.length, errors, output }));
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ checks, errors, limitations: ['Edge mobile emulation only. Native phone long-press, OS copy menu, Safari and physical pinch zoom require device testing.'] }, null, 2));
  await browser.close();
}
