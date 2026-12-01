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
    ['letters', '/site/letters/', 1440, 960, 1], ['elma', '/site/elma/', 1440, 960, 1],
    ['mobile-letters', '/site/letters/', 390, 844, 3], ['mobile-elma', '/site/elma/', 390, 844, 3],
    ['mobile-photos', '/', 390, 844, 3], ['about', '/site/about/', 1440, 960, 1],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    await page.addInitScript(() => { let seed = 123456; Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; });
    await page.goto(base + route);
    await page.waitForFunction(() => window.__site?.inspect().ready === 'true');
    if (name.includes('photos')) await page.waitForFunction(() => window.__site.inspect().scene?.photoPoses.some(p => p.progress >= .99));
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
    if (name.startsWith('mobile-') && !name.includes('photos'))
      assert(!network.resources.some(e => /site-scene|\.exr$/.test(e.url)));
    await page.screenshot({ path: `${output}/${name}.png` });
    if (name.includes('letters') || name === 'elma' || name === 'mobile-elma') {
      await page.locator('[data-menu-open]').click();
      for (const language of ['ja', 'en', 'zh-CN']) {
        await page.locator('[data-reader-language]').selectOption(language);
        await page.waitForFunction(language => window.__site.inspect().reader.language === language, language);
      }
      await page.locator('[data-reader-language]').selectOption('en');
      await page.waitForFunction(() => window.__site.inspect().reader.language === 'en');
      await page.locator('[data-search]').fill('the');
      await page.waitForFunction(() => document.querySelector('.site-search-results')?.textContent.trim());
      await page.locator('.site-menu [data-dialog-close]').click();
      await page.locator('[data-next]').click();
      assert((await page.locator('[data-counter]').textContent()).trim());
    }
    if (name === 'photos') {
      for (const section of ['letters', 'elma', 'photos']) {
        await page.locator(`[data-site-nav="${section}"]`).click();
        await page.waitForFunction(section => window.__site.inspect().section === section && window.__site.inspect().ready === 'true', section);
      }
      await page.locator('[data-photo-reset]').click();
      await page.waitForFunction(() => window.__site.inspect().scene?.prints >= 1);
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
