import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.SITE_URL || 'http://127.0.0.1:4321';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.goto(`${base}/site/about/`);
  // A slower old route must not reset a newer route's transition or commit its paint.
  const interrupted = await page.evaluate(async () => {
    const { ForegroundTransitions } = await import('/src/scripts/site-transitions.ts');
    const timeline = new ForegroundTransitions();
    const commits = [];
    let release;
    const waiting = new Promise(resolve => { release = resolve; });
    const first = timeline.run('route', async () => { commits.push('old'); await waiting; });
    while (!commits.length) await new Promise(resolve => setTimeout(resolve, 10));
    const latest = timeline.run('route', () => { commits.push('new'); });
    release();
    const results = await Promise.all([first, latest]);
    return { results, commits, final: timeline.snapshot(), blocked: document.body.hasAttribute('data-site-transitioning') };
  });
  assert.deepEqual(interrupted.results, [false, true]);
  assert.deepEqual(interrupted.commits, ['old', 'new']);
  assert.equal(interrupted.final.opacity, 1);
  assert.equal(interrupted.final.offset, 0);
  assert.equal(interrupted.blocked, false);

  await page.goto(`${base}/site/letters/?entry=08-31-opening&lang=zh-CN`);
  await page.waitForFunction(() => window.__site?.inspect().ready === 'true');
  const before = await page.evaluate(() => window.__site.inspect());
  await page.locator('[data-next]').click();
  await page.waitForFunction(before => {
    const state = window.__site.inspect();
    return !document.body.hasAttribute('data-site-transitioning') &&
      (state.reader.entry !== before.reader.entry || state.reader.frame !== before.reader.frame);
  }, before);
  const after = await page.evaluate(() => window.__site.inspect());
  assert.deepEqual(after.scene.deskRenderCamera, before.scene.deskRenderCamera, 'page transition must keep desk fixed');
  assert.equal(after.scene.sceneId, before.scene.sceneId);

  await page.locator('[data-site-nav="elma"]').click();
  await page.waitForFunction(() => window.__site.inspect().section === 'elma' &&
    window.__site.inspect().reader.section === 'elma' && !document.body.hasAttribute('data-site-transitioning'));
  const elma = await page.evaluate(() => window.__site.inspect());
  assert.deepEqual(elma.scene.deskRenderCamera, before.scene.deskRenderCamera, 'all sections share the photo-page desk crop');
  assert.equal(elma.scene.sceneId, before.scene.sceneId);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(async () => {
    const { ForegroundTransitions } = await import('/src/scripts/site-transitions.ts');
    const timeline = new ForegroundTransitions();
    const states = []; timeline.subscribe(state => states.push(state));
    let changed = false;
    await timeline.run('page', () => { changed = true; });
    return { changed, states };
  });
  assert.equal(reduced.changed, true);
  assert.ok(reduced.states.every(state => state.opacity === 1 && state.offset === 0 && !state.active));
  console.log('Transitions: interrupted async route, stable desk and renderer, desktop page/route changes, reduced motion passed.');
} finally { await browser.close(); }
