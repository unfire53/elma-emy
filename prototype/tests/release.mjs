import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.SITE_URL || 'http://127.0.0.1:4322';
const prefix = new URL(base).pathname.replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [], snapshots = [];
await mkdir('test-results/release', { recursive: true });
try {
  for (const [name, path, width, height, dpr] of [
    ['photos', '/', 1440, 960, 1],
    ['photos-retina', '/site/', 1440, 960, 2],
    ['letters', '/site/letters/', 1440, 960, 1],
    ['elma', '/site/elma/', 1440, 960, 1],
    ['mobile', '/site/letters/', 390, 844, 3],
    ['about', '/site/about/', 1440, 960, 1],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
    const requests = [];
    page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') errors.push(`${name}: ${message.text()}`); });
    page.on('response', response => { if (response.status() >= 400) errors.push(`${name}: ${response.status()} ${response.url()}`); });
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    // Exercise a host that returns the raw gzip file without Content-Encoding too.
    if (name === 'photos-retina') await page.route('**/fall-classic.bin.gz', async route => {
      await route.fulfill({ contentType: 'application/gzip', body: await readFile('dist-site/assets/photos-study/fall-classic.bin.gz') });
    });
    await page.goto(base + path);
    if (name !== 'about') {
      await page.waitForFunction(() => window.__site?.inspect().ready === 'true');
      assert.equal(await page.evaluate(() => window.__site.inspect().fallback), false);
    }
    if (name.startsWith('photos')) {
      await page.waitForFunction(() => window.__site?.inspect().scene?.prints > 0);
      assert(requests.includes(`${prefix}/assets/photos-study/fall-classic.bin.gz`));
      assert(requests.some(path => name === 'photos-retina' ? /\/photos\/.*-2x\.webp$/.test(path) : /\/photos\/(?!.*-2x).*\.webp$/.test(path)));
      await page.waitForTimeout(3500);
    }
    if (name === 'mobile') assert(!requests.some(path => /three\.module|\.exr$/.test(path)));
    if (['letters', 'elma', 'mobile'].includes(name)) {
      if (width < 761) await page.locator('[data-menu-open]').click();
      await page.locator(width < 761 ? '[data-mobile-scan-open]' : '[data-scan-open]').click();
      await page.waitForFunction(() => { const image = document.querySelector('.site-scan img'); return image?.complete && image.naturalWidth > 0; });
    }
    await page.screenshot({ path: `test-results/release/${name}.png` });
    if (name === 'photos') {
      await page.locator('[data-site-nav="letters"]').click();
      await page.waitForFunction(() => window.__site.inspect().section === 'letters' && window.__site.inspect().ready === 'true');
      assert(new URL(page.url()).pathname.startsWith(`${prefix}/site/letters/`));
      await page.reload();
      await page.waitForFunction(() => window.__site?.inspect().section === 'letters' && window.__site.inspect().ready === 'true');
    }
    snapshots.push({ name, requests });
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('Release: six desktop/mobile views, photo tiers, gzip playback and scans passed.');
} finally {
  await writeFile('test-results/release/report.json', JSON.stringify({ errors, snapshots }, null, 2));
  await browser.close();
}
