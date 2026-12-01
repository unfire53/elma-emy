import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const out = 'test-results/photos-study/gloss-restore';
await mkdir(out, { recursive: true });
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const manifest = await readFile('public/assets/photos-study/manifest.json', 'utf8');
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const report = [];
try {
  for (const variant of ['current', 'saved', 'without-reflection']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    if (variant === 'saved') await page.route('**/assets/photos-study-saved/manifest.json', route => route.fulfill({ contentType: 'application/json', body: manifest }));
    if (variant === 'without-reflection') await page.route('**/src/scripts/photos-study.ts*', async route => {
      const response = await route.fetch();
      let body = await response.text(); if (!body.includes('shader.uniforms.photoExposure = photoExposure;')) throw Error('Unexpected photo module');
      // Diagnostic control: remove the reflected contribution, retaining the
      // same ink shading, coating attenuation, geometry and display curve.
      body = body.replace('totalDiffuse * photoExposure + totalSpecular + totalEmissiveRadiance;', 'totalDiffuse * photoExposure + totalEmissiveRadiance;');
      body = body.replace('shader.uniforms.photoExposure = photoExposure;', `shader.fragmentShader = shader.fragmentShader.replace('( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat', 'vec3(0.0)'); shader.uniforms.photoExposure = photoExposure;`);
      await route.fulfill({ response, body });
    });
    await page.addInitScript(({ saved }) => {
      const prefix = saved ? 'photos-study-saved-' : 'photos-study-';
      localStorage.setItem(prefix + 'drop-interval', '20');
      localStorage.setItem(prefix + 'fall-seconds', '5.4');
      sessionStorage.setItem(prefix + (saved ? 'classic-v1' : 'classic-hires-v1'), JSON.stringify({ cursor: 0, sequence: 8, poses: Array.from({ length: 8 }, (_, i) => ({ photo: i, slot: i, turn: 0, clip: 0 })) }));
    }, { saved: variant === 'saved' });
    await page.clock.install();
    await page.goto(base + (variant === 'saved' ? '/photos-study-saved/' : '/photos-study/') + '?motion=classic&shape=coupled-1');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => window.__photoStudy?.inspect().ready);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 30));
    await page.screenshot({ path: `${out}/${variant}-settled.png` });
    report.push({ variant, state: await page.evaluate(() => window.__photoStudy.inspect()), errors });
    if (errors.length) throw Error(JSON.stringify(errors));
    await page.close();
  }
  for (const variant of ['current', 'without-reflection']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    if (variant === 'without-reflection') await page.route('**/src/scripts/photos-study.ts*', async route => {
      const response = await route.fetch();
      let body = await response.text(); if (!body.includes('shader.uniforms.photoExposure = photoExposure;')) throw Error('Unexpected photo module');
      body = body.replace('totalDiffuse * photoExposure + totalSpecular + totalEmissiveRadiance;', 'totalDiffuse * photoExposure + totalEmissiveRadiance;');
      body = body.replace('shader.uniforms.photoExposure = photoExposure;', `shader.fragmentShader = shader.fragmentShader.replace('( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat', 'vec3(0.0)'); shader.uniforms.photoExposure = photoExposure;`);
      await route.fulfill({ response, body });
    });
    await page.addInitScript(() => { localStorage.setItem('photos-study-drop-interval', '20'); });
    await page.clock.install();
    await page.goto(base + '/photos-study/?motion=classic&shape=coupled-1');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => window.__photoStudy?.inspect().ready);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 30));
    await page.locator('#drop-interval').fill('20');
    await page.clock.runFor(20000);
    const states = [];
    let previous = 0;
    for (const time of [3200, 3800, 4200, 4500, 4800, 5100, 5800]) {
      await page.clock.runFor(time - previous); previous = time;
      await page.screenshot({ path: `${out}/${variant}-air-${time}.png` });
      states.push(await page.evaluate(() => window.__photoStudy.inspect()));
    }
    report.push({ variant: variant + '-air', states, errors });
    if (errors.length) throw Error(JSON.stringify(errors));
    await page.close();
  }
  const images = ['saved-settled', 'current-settled', 'without-reflection-settled'];
  await sharp({ create: { width: 1440, height: 320, channels: 3, background: '#fff' } }).composite(await Promise.all(images.map(async (name, i) => ({ input: await sharp(`${out}/${name}.png`).resize(480, 320).toBuffer(), left: i * 480, top: 0 })))).png().toFile(`${out}/comparison.png`);
  console.log(JSON.stringify(report.map(r => ({ variant: r.variant, errors: r.errors, count: r.state?.count, active: r.states?.map(s => s.active[0]?.progress) }))));
} finally {
  await writeFile(out + '/report.json', JSON.stringify(report, null, 2));
  await browser.close();
}
