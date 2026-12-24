import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = (process.env.SITE_URL || 'http://127.0.0.1:4322').replace(/\/$/, '');
const output = 'test-results/release';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = [];
try {
  for (const [name, route, width, height, dpr] of [
    ['photos', '/', 1440, 960, 1], ['photos-retina', '/site/', 1440, 960, 2],
    ['photos-4k', '/site/', 3840, 2160, 2],
    ['legacy-renderer', '/site/elma/?renderer=3d', 1440, 960, 1],
    ['letters', '/site/letters/', 1440, 960, 1], ['elma', '/site/elma/', 1440, 960, 1],
    ['mobile-letters', '/site/letters/', 390, 844, 3], ['mobile-elma', '/site/elma/', 390, 844, 3],
    ['mobile-photos', '/', 390, 844, 3], ['about', '/site/about/', 1440, 960, 1],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(15000);
    console.log('Checking '+name);
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.addInitScript(() => { let seed = 123456; Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; });
    // A supported reading device may have no usable GPU/WebGL context at all.
    if (!name.includes('photos')) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        if (/webgl/i.test(type)) throw new Error('Release attempted to create WebGL');
        return original.call(this, type, ...args);
      };
    });
    await page.goto(base + route);
    await page.waitForFunction(() => window.__site?.inspect().ready === 'true');
    if (name.includes('photos')) await page.waitForFunction(() => window.__site?.inspect().scene?.photoPoses[0]?.progress === 1);
    await page.waitForLoadState('networkidle');
    const network = await page.evaluate(() => ({
      navigation: performance.getEntriesByType('navigation')[0].transferSize,
      resources: performance.getEntriesByType('resource').map(e => ({ url: e.name, transfer: e.transferSize, encoded: e.encodedBodySize })),
    }));
    const bytes = network.navigation + network.resources.reduce((sum, e) => sum + e.transfer, 0);
    const budget = name.startsWith('mobile-') && !name.includes('photos') ? 3_000_000 : 5_000_000;
    assert(bytes <= budget, `${name}: ${bytes} bytes exceeds the ${budget / 1e6}MB first-use budget`);
    assert.equal(await page.evaluate(() => window.__site.inspect().fallback), false);
    assert.equal(await page.locator('[data-scan-open], [data-mobile-scan-open]').count(), 0);
    assert.equal(await page.locator('canvas').count(), 1);
    assert.equal(await page.evaluate(() => window.__site.inspect().renderer), name.includes('photos') ? '3d' : '2d');
    if (!name.includes('photos')) assert(!network.resources.some(e => /site-scene|\.exr$/.test(e.url)), 'Reading must not load WebGL scene or HDR light');
    if(name==='about') assert.equal(await page.evaluate(()=>document.body.getBoundingClientRect().top),0,'About header must have desk texture behind it');
    await page.screenshot({ path: `${output}/${name}.png` });
    if (name.includes('letters') || name === 'elma' || name === 'mobile-elma') {
      await page.locator('[data-menu-open]').click();
      const story = page.frameLocator('.site-story-frame');
      await story.locator('.node-minor').first().waitFor();
      assert.equal(await story.locator('.node-minor').count(),78);
      // Directory must composite over the *live* reading scene, not its own desk image.
      assert.equal(await page.locator('.site-menu').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
      assert.equal(await page.locator('.site-story-frame').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
      assert.equal(await story.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
      assert.equal(await story.locator('body').evaluate(e=>getComputedStyle(e,'::before').content),'none');
      assert.equal(await story.locator('body').evaluate(e=>getComputedStyle(e,'::after').content),'none');
      assert.equal(await story.locator('html').evaluate(e=>getComputedStyle(e).colorScheme),'normal');
      assert.equal(await page.locator('.site-story-frame').evaluate(e=>getComputedStyle(e).colorScheme),'normal');
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.site-story-frame')).opacity==='1');
      assert.equal(await page.locator('.site-dom').evaluate(e=>getComputedStyle(e).filter),'none');
      assert.equal(await page.locator('.site-menu').evaluate(e=>getComputedStyle(e,'::backdrop').backdropFilter),'none');
      await page.screenshot({path:`${output}/${name}-directory-overlay.png`});
      await story.locator('#reading-size').selectOption('28');
      await page.waitForFunction(() => window.__site.inspect().reader.font === 28);
      for (const language of ['ja', 'en', 'zh-CN']) {
        await story.locator('#reading-language').selectOption(language);
        await page.waitForFunction(language => window.__site.inspect().reader.language === language, language);
      }
      await story.locator('#reading-language').selectOption('en');
      await page.waitForFunction(() => window.__site.inspect().reader.language === 'en');
      await story.locator('#search').fill('the');
      await story.locator('#search-results .body-hit').first().waitFor();
      await story.locator('#story-close').click();
      await page.waitForFunction(()=>!document.querySelector('.site-menu').open);
      assert.equal(await page.locator('.site-dom').evaluate(e=>getComputedStyle(e).filter),'none');
      await page.locator('[data-next]').click();
      assert((await page.locator('[data-counter]').textContent()).trim());
      if (!name.startsWith('mobile-')) {
        await page.waitForFunction(() => !document.body.hasAttribute('data-site-transitioning'));
        await page.locator('[data-view]').click();
        await page.waitForFunction(() => window.__site.inspect().reader.view === 'reading');
        await page.reload();
        await page.waitForFunction(() => window.__site?.inspect().ready === 'true');
        assert.equal(await page.evaluate(() => window.__site.inspect().reader.view), 'reading');
        await page.locator('[data-view]').click();
        await page.waitForFunction(() => window.__site.inspect().reader.view === 'overview');
      }
    }
    if (name === 'photos') {
      for (const section of ['letters', 'elma', 'photos']) {
        console.log('Navigate '+section);
        await page.locator(`[data-site-nav="${section}"]`).click();
        await page.waitForFunction(section => window.__site.inspect().section === section && window.__site.inspect().ready === 'true', section);
      }
      await page.locator('[data-photo-reset]').click();
      await page.waitForFunction(() => window.__site.inspect().scene.prints >= 1);
    }
    assert.deepEqual(errors, [], name);
    report.push({ name, transferBytes: bytes, network });
    console.log(`${name}: ${(bytes / 1e6).toFixed(3)} MB`);
    await context.close();
  }
} finally {
  await writeFile(`${output}/network.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
