import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright';
import sharp from 'sharp';

const out = 'test-results/photo-contact-shadow';
await mkdir(out, { recursive: true });
const original = execFileSync('git', ['show', 'HEAD:prototype/src/scripts/photo-soft-shadows.ts'], { encoding: 'utf8' });
const baseline = ts.transpileModule(original, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const errors = [], report = [];
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const profile of [
    { name: 'desktop', width: 1280, height: 850, deviceScaleFactor: 1 },
    { name: 'retina', width: 1280, height: 850, deviceScaleFactor: 2 },
    { name: 'mobile', width: 390, height: 844, deviceScaleFactor: 1 },
  ]) for (const version of ['before', 'after']) {
    const page = await browser.newPage({ viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: profile.deviceScaleFactor, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.clock.install();
    await page.addInitScript(() => { Math.random = () => .4; });
    if (version === 'before') await page.route('**/src/scripts/photo-soft-shadows.ts*', async route => {
      const response = await route.fetch(), body = await response.text();
      const dependency = body.match(/from\s+["']([^"']*three[^"']*)["']/)?.[1];
      assert.ok(dependency, 'Reuse Vite-resolved Three dependency');
      await route.fulfill({ response, body: baseline.replace("from 'three'", `from '${dependency}'`) });
    });
    await page.goto((process.env.SITE_URL || 'http://127.0.0.1:4321') + '/site/');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => window.__site?.inspect().scene?.photoSession && !document.body.hasAttribute('data-site-transitioning'));
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await page.locator('[data-photo-reset]').click();
    const state = () => page.evaluate(() => window.__site.inspect().scene);
    const initial = await state();
    await page.clock.fastForward(initial.nextDropDelay + 10);
    await page.waitForFunction(() => window.__site.inspect().scene.sequence === 1);
    await page.clock.fastForward(1800);
    await page.waitForFunction(() => window.__site.inspect().scene.photoPoses[0]?.progress === 1);
    await page.waitForTimeout(100);
    const path = `${out}/${profile.name}-${version}.png`;
    await page.screenshot({ path });
    const snapshot = await state();
    const image = sharp(path), metadata = await image.metadata();
    // Magnify without interpolation so individual shadow steps remain inspectable.
    const crop = profile.name === 'mobile'
      ? { left: 0, top: 590, width: 300, height: 250 }
      : { left: Math.round(metadata.width * .48), top: Math.round(metadata.height * .66), width: Math.round(metadata.width * .29), height: Math.round(metadata.height * .33) };
    await image.extract(crop).resize(crop.width * 3, crop.height * 3, { kernel: 'nearest' }).toFile(`${out}/${profile.name}-${version}-detail.png`);
    report.push({ profile: profile.name, version, pose: snapshot.photoPoses[0] });
    await page.close();
  }
  for (const profile of ['desktop', 'retina', 'mobile']) {
    const pair = report.filter(row => row.profile === profile);
    assert.deepEqual(pair[0].pose, pair[1].pose, 'Compare identical settled geometry');
  }
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log(JSON.stringify({ profiles: 3, errors }));
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify({ errors, report }, null, 2));
  await browser.close();
}
