import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
try {
  for (const width of [1280, 390]) for (const mode of ['pcf-contact', 'projected']) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${process.env.SITE_URL || 'http://127.0.0.1:4321'}/site/?photoShadows=${mode}`);
    await page.waitForFunction(() => window.__site?.inspect().scene?.photoPoses[0]?.progress === 1);
    const original = await page.evaluate(() => window.__site.inspect().scene);
    await page.evaluate(() => window.__site.navigate('/site/letters/'));
    await page.waitForFunction(() => window.__site.inspect().section === 'letters' && !document.body.hasAttribute('data-site-transitioning'));
    await page.evaluate(() => window.__site.navigate('/site/'));
    await page.waitForFunction(() => window.__site.inspect().scene.photoPoses[0]?.progress === 1 && !document.body.hasAttribute('data-site-transitioning'));
    const returned = await page.evaluate(() => window.__site.inspect().scene);
    assert.equal(returned.sceneId, original.sceneId);
    assert.equal(returned.photoShadows, mode);
    assert.notEqual(returned.photoSession, original.photoSession);
    assert.equal(returned.prints, 1);
    await page.locator('[data-photo-reset]').click();
    await page.waitForFunction(id => window.__site.inspect().scene.photoSession !== id, returned.photoSession);
    await page.waitForFunction(() => window.__site.inspect().scene.photoPoses[0]?.progress === 1);
    assert.equal((await page.evaluate(() => window.__site.inspect().scene)).geometries, returned.geometries, 'Reset does not leak projection geometry');
    await page.close();
    console.log(`Navigation and reset: ${mode}, ${width}px`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
