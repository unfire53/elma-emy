import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const base = process.env.SITE_URL || 'http://127.0.0.1:4321';
const out = 'test-results/photo-lighting/validation';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [], report = [];
const state = page => page.evaluate(() => window.__site.inspect().scene);
const watch = page => {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
};
try {
  // Same photo, motion and times. The control removes optical reflection only.
  for (const variant of ['coated', 'matte-control']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    watch(page);
    await page.clock.install();
    await page.addInitScript(() => { Math.random = () => .4; });
    await page.route('**/assets/photos-study/fall-classic.json', async route => {
      const response = await route.fetch(), meta = await response.json();
      meta.clips[5] = meta.clips[0];
      await route.fulfill({ response, json: meta });
    });
    if (variant === 'matte-control') await page.route('**/src/scripts/site-scene.ts*', async route => {
      const response = await route.fetch(), original = await response.text();
      assert.ok(original.includes('front.envMapIntensity = back.envMapIntensity = 1;'));
      const body = original.replace('front.envMapIntensity = back.envMapIntensity = 1;',
        'front.envMapIntensity = back.envMapIntensity = 0; front.specularIntensity = back.specularIntensity = 0; front.clearcoat = back.clearcoat = 0;');
      await route.fulfill({ response, body });
    });
    await page.goto(base + '/site/');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => window.__site?.inspect().scene?.photoSession && !document.body.hasAttribute('data-site-transitioning'));
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await page.locator('[data-photo-reset]').click();
    await page.clock.runFor((await state(page)).nextDropDelay + 30);
    await page.waitForFunction(() => window.__site.inspect().scene.sequence === 1);
    let previous = 0;
    for (const elapsed of [2600, 3000, 3400, 3800, 4200, 4600, 5100]) {
      await page.clock.runFor(elapsed - previous); previous = elapsed;
      // HTML-in-Canvas paints asynchronously even while the JS clock is paused.
      // Flush its presentation before comparing the same geometry across pages.
      await page.waitForTimeout(120);
      await page.screenshot({ path: `${out}/${variant}-${elapsed}.png` });
      report.push({ variant, elapsed, state: await state(page) });
    }
    await page.close();
  }
  const reflections = [];
  for (const elapsed of [2600, 3000, 3400, 3800, 4200, 4600, 5100]) {
    const a = await sharp(`${out}/coated-${elapsed}.png`).removeAlpha().raw().toBuffer();
    const b = await sharp(`${out}/matte-control-${elapsed}.png`).removeAlpha().raw().toBuffer();
    let changedPixels = 0, peak = 0;
    for (let i = 0; i < a.length; i += 3) {
      const delta = Math.max(a[i] - b[i], a[i+1] - b[i+1], a[i+2] - b[i+2]);
      if (delta > 5) changedPixels++;
      peak = Math.max(peak, delta);
    }
    reflections.push({ elapsed, changedPixels, peak });
  }
  assert.ok(reflections.some(frame => frame.changedPixels > 1000 && frame.peak > 15), 'A broad reflection must be visible during the fall');

  for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    watch(page);
    await page.goto(base + '/site/');
    await page.waitForFunction(() => window.__site?.inspect().scene?.photoPoses.some(p => p.progress === 1));
    await page.screenshot({ path: `${out}/settled-${viewport.width}.png` });
    const before = await state(page);
    await page.locator('[data-photo-reset]').click();
    await page.waitForFunction(session => window.__site.inspect().scene.photoSession !== session, before.photoSession);
    assert.equal((await state(page)).prints, 0);
    await page.evaluate(() => window.__site.navigate('/site/letters/'));
    await page.waitForFunction(() => window.__site.inspect().section === 'letters');
    await page.screenshot({ path: `${out}/letters-${viewport.width}.png` });
    await page.evaluate(() => window.__site.navigate('/site/'));
    await page.waitForFunction(() => window.__site.inspect().scene?.section === 'photos');
    await page.close();
  }
  const metadata = JSON.parse(await readFile('public/assets/site/sunlit/photo-lighting.json', 'utf8'));
  assert.equal(metadata.source, 'scenes/site-lighting-sunlit/photos.blend');
  assert.deepEqual(metadata.enabledLights, ['Sun | warm oblique daylight', 'Window | broad cool sky opening']);
  assert.equal(errors.length, 0, errors.join('\n'));
  await writeFile(`${out}/report.json`, JSON.stringify({ errors, reflections, metadata, frames: report }, null, 2));
  console.log(JSON.stringify({ errors, reflections, viewports: [1440, 390] }));
} finally { await browser.close(); }
