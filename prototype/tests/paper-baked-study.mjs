import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const out = resolve('test-results/paper-baked-study');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { checks: [], errors: [], variants: {} };
function check(name, value, detail) {
  report.checks.push({ name, passed: Boolean(value), detail });
  if (!value) throw Error(`${name}: ${JSON.stringify(detail)}`);
}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('requestfailed', r => report.errors.push(`${r.url()}: ${r.failure()?.errorText}`));
  const state = () => page.evaluate(() => window.__paperStudy.inspect());
  const signature = s => JSON.stringify(s.layout, (_key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
  const ready = () => page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true' && document.body.dataset.bakeReady === 'true');
  async function click(selector, asset) {
    const renders = (await state()).renders;
    await page.locator(selector).click();
    await page.waitForFunction(({ renders, asset }) => {
      const s = window.__paperStudy.inspect();
      return s.renders > renders && s.bakedPaper.ready === 'true' && s.bakedPaper.asset === asset;
    }, { renders, asset });
  }
  async function energy(buffer) {
    const points = await page.evaluate(() => [window.__paperStudy.project(50, 16), window.__paperStudy.project(750, 48)]);
    const patch = sharp(buffer).extract({ left: Math.ceil(points[0].x), top: Math.ceil(points[0].y), width: Math.floor(points[1].x-points[0].x)-2, height: Math.floor(points[1].y-points[0].y)-2 }).greyscale();
    const raw = await patch.clone().raw().toBuffer(), blur = await patch.clone().blur(2).raw().toBuffer();
    return Math.sqrt(raw.reduce((sum, v, i) => sum + (v-blur[i])**2, 0)/raw.length);
  }
  async function detail(name) {
    const [a,b] = await page.evaluate(() => [window.__paperStudy.project(70,190),window.__paperStudy.project(730,390)]);
    await page.screenshot({ path: resolve(out,`detail-${name}.png`), clip: { x: a.x, y: a.y, width: b.x-a.x, height: b.y-a.y } });
  }
  await page.goto(`${base}/paper-baked-study/`);
  await ready();
  const initial = await state(), layout = signature(initial);
  check('dedicated route and controls', await page.locator('[data-paper-baked] .paper-baked-panel').count() === 1);
  check('single native text article', await page.locator('canvas > article[drawable]').count() === 1);
  check('fixed native text layout', initial.layout.width === 800 && initial.layout.height === 1120);
  check('default is middle step 3', initial.bakedPaper.paper === 'washi-mid3');
  const middleSettings = [[1.17,.65],[1.33,.7],[1.5,.75],[1.67,.8],[1.83,.85]];
  for (const [index,[zoom,strength]] of middleSettings.entries()) {
    const id = `washi-mid${index+1}`;
    await click(`[data-baked-middle="${id}"]`, `${id}-sun`);
    const s = await state();
    check(`${id}: baked parameters match UI`, s.bakedPaper.zoom === zoom && s.bakedPaper.strength === strength && signature(s) === layout);
    check(`${id}: selected step and hidden coarse controls`, await page.locator(`[data-baked-middle="${id}"][aria-pressed="true"]`).count() === 1 && !await page.locator('[data-baked-coarse]').evaluate(el => el.open));
    const image = await page.screenshot({ path: resolve(out,`${id}-sun.png`) });
    report.variants[`${id}-sun`] = await energy(image);
    await detail(id);
    await click('button[data-study-light]', `${id}-soft`);
    report.variants[`${id}-soft`] = await energy(await page.screenshot());
    check(`${id}: soft bake reduces relief`, report.variants[`${id}-soft`] < report.variants[`${id}-sun`] * .75);
    await click('button[data-study-light]', `${id}-sun`);
  }
  check('five middle steps progress in visible contrast', middleSettings.every((_,i) => i === 0 || report.variants[`washi-mid${i+1}-sun`] > report.variants[`washi-mid${i}-sun`]));
  await click('[data-baked-middle="washi-mid3"]','washi-mid3-sun');
  await page.reload(); await ready();
  check('middle selection survives reload', (await state()).bakedPaper.asset === 'washi-mid3-sun');
  await click('[data-baked-paper="washi"]', 'washi-z4-n18-sun');
  for (const zoom of [2, 4, 6]) {
    await click(`[data-baked-zoom="${zoom}"]`, `washi-z${zoom}-n${Math.round((await state()).bakedPaper.strength * 10)}-sun`);
    for (const strength of [.9, 1.8, 2.7]) {
      const id = `washi-z${zoom}-n${String(Math.round(strength * 10)).padStart(2, '0')}`;
      await click(`[data-baked-strength="${strength}"]`, `${id}-sun`);
      check(`${id}: same text and camera`, signature(await state()) === layout && (await state()).cameraZoom === initial.cameraZoom);
      for (const light of ['sun', 'soft']) {
        if ((await state()).light !== light) await click('button[data-study-light]', `${id}-${light}`);
        const buffer = await page.screenshot({ path: resolve(out, `${id}-${light}.png`) });
        report.variants[`${id}-${light}`] = await energy(buffer);
        if(id === 'washi-z2-n09' && light === 'sun') await detail('previous-minimum');
        check(`${id}/${light}: controls and data agree`, (await state()).bakedPaper.asset === `${id}-${light}`);
      }
      check(`${id}: soft bake reduces relief`, report.variants[`${id}-soft`] < report.variants[`${id}-sun`] * .75);
      await click('button[data-study-light]', `${id}-sun`);
    }
    check(`zoom ${zoom}: strength increases visible detail`, report.variants[`washi-z${zoom}-n09-sun`] < report.variants[`washi-z${zoom}-n18-sun`] && report.variants[`washi-z${zoom}-n18-sun`] < report.variants[`washi-z${zoom}-n27-sun`]);
  }
  await click('[data-baked-paper="washi-standard"]', 'washi-standard-sun');
  check('standard washi uses original scale and strength', (await state()).bakedPaper.zoom === 1 && (await state()).bakedPaper.strength === .6);
  check('standard washi disables adjustable settings', await page.locator('[data-baked-zoom]:disabled, [data-baked-strength]:disabled').count() === 6);
  check('standard preset does not show enhanced parameters as selected', await page.locator('[data-baked-zoom][aria-pressed="true"], [data-baked-strength][aria-pressed="true"]').count() === 0);
  check('standard washi preserves native layout', signature(await state()) === layout);
  await page.screenshot({ path: resolve(out, 'washi-standard-overview.png') });
  report.variants['washi-standard-sun'] = await energy(await page.screenshot());
  await detail('standard');
  check('all middle steps sit between standard and previous minimum', middleSettings.every((_,i) => report.variants[`washi-mid${i+1}-sun`] > report.variants['washi-standard-sun'] && report.variants[`washi-mid${i+1}-sun`] < report.variants['washi-z2-n09-sun']));
  await click('button[data-study-light]', 'washi-standard-soft');
  await page.screenshot({ path: resolve(out, 'washi-standard-soft.png') });
  await page.reload(); await ready();
  check('standard washi and soft light survive reload', (await state()).bakedPaper.asset === 'washi-standard-soft' && (await state()).light === 'soft');
  await click('button[data-study-light]', 'washi-standard-sun');
  await click('[data-baked-paper="washi"]', 'washi-z6-n27-sun');
  check('adjustable washi settings survive standard preset and reload', (await state()).bakedPaper.zoom === 6 && (await state()).bakedPaper.strength === 2.7);
  await click('[data-baked-paper="crumpled"]', 'crumpled-sun');
  check('washi-only settings disabled on crumpled paper', await page.locator('[data-baked-zoom]:disabled, [data-baked-strength]:disabled').count() === 6);
  await page.screenshot({ path: resolve(out, 'crumpled-overview.png') });
  await click('button[data-study-light]', 'crumpled-soft');
  await page.reload(); await ready();
  check('paper, lighting and URL survive reload', (await state()).light === 'soft' && (await state()).bakedPaper.asset === 'crumpled-soft');
  await click('button[data-study-light]', 'crumpled-sun');
  await click('[data-baked-paper="washi"]', 'washi-z6-n27-sun');
  await click('[data-baked-zoom="4"]', 'washi-z4-n27-sun');
  await click('[data-baked-strength="1.8"]', 'washi-z4-n18-sun');
  await page.screenshot({ path: resolve(out, 'washi-overview.png') });
  await page.locator('button[data-study-view]').click();
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  check('near view preserves line breaks', signature(await state()) === layout);
  const right = await page.evaluate(() => window.__paperStudy.project(800, 0).x);
  const panel = await page.locator('.paper-baked-panel').boundingBox();
  check('controls do not cover near-reading paper', right < panel.x);
  const s = await state(), line = s.layout.paragraphs.find(p => p.rects.length).rects[0];
  const [a,b] = await page.evaluate(r => [window.__paperStudy.project(r.x+8,r.y+r.height/2), window.__paperStudy.project(r.x+Math.min(r.width-8,280),r.y+r.height/2)], line);
  await page.mouse.move(a.x,a.y); await page.mouse.down(); await page.mouse.move(b.x,b.y,{ steps: 18 }); await page.mouse.up();
  const selection = await page.evaluate(() => getSelection().toString());
  check('actual mouse drag selects native text', selection.length > 5, selection);
  await page.keyboard.press('Control+c');
  check('native clipboard contains selected text', await page.evaluate(() => navigator.clipboard.readText()) === selection);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.screenshot({ path: resolve(out, 'washi-reading.png') });
  await page.waitForTimeout(250); const idle = (await state()).renders;
  await page.waitForTimeout(300); check('stationary scene stops painting', idle === (await state()).renders);
  await page.goto(`${base}/paper-study/`);
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  check('original page has no bake UI or selected-paper state', await page.locator('.paper-baked-panel').count() === 0 && !(await state()).bakedPaper);
  const after = await page.screenshot({ path: resolve(out, 'original-page-after.png') });
  try {
    const before = await readFile(resolve(out, 'original-page-before.png'));
    const x = await sharp(before).raw().toBuffer(), y = await sharp(after).raw().toBuffer();
    const mean = x.reduce((sum, v, i) => sum + Math.abs(v-y[i]), 0)/x.length;
    check('original page pixels match pre-change baseline', mean < .05, mean);
  } catch (error) { if (String(error).includes('ENOENT')) report.baseline = 'No pre-change screenshot available'; else throw error; }
  check('no browser errors', report.errors.length === 0, report.errors);
  console.log(`${report.checks.length} baked-paper checks passed.`);
} finally {
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}

