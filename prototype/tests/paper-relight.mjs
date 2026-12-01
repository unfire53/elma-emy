import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const output = resolve('test-results/paper-relight');
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { checks: [], errors: [], images: {}, metrics: {} };
const check = (name, passed, detail) => {
  report.checks.push({ name, passed, detail });
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail)}`);
};
const directions = [['left', '左侧光'], ['right', '右侧光'], ['overhead', '正上方光'], ['soft', '均匀柔光']];
const models = [['normal', '原纹理估计法线'], ['meshy', '粗纹水彩纸成套材质'], ['reference', '原版纹理参照']];
const bands = {};
async function measure(buffer) {
  const patch = sharp(buffer).extract({ left: 260, top: 95, width: 900, height: 45 }).removeAlpha().greyscale();
  const data = await patch.clone().raw().toBuffer();
  const blurred = await patch.clone().blur(3).raw().toBuffer();
  const band = Array.from(data, (value, i) => value - blurred[i]);
  const mean = band.reduce((a, b) => a + b, 0) / band.length;
  return { band, stdev: Math.sqrt(band.reduce((sum, value) => sum + (value - mean) ** 2, 0) / band.length),
    gray: data.reduce((a, b) => a + b, 0) / data.length };
}
const correlation = (a, b) => {
  const meanA = a.reduce((x, y) => x + y, 0) / a.length;
  const meanB = b.reduce((x, y) => x + y, 0) / b.length;
  let numerator = 0, va = 0, vb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - meanA, y = b[i] - meanB;
    numerator += x * y; va += x * x; vb += y * y;
  }
  return numerator / Math.sqrt(va * vb);
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  page.on('requestfailed', request => report.errors.push(`${request.url()}: ${request.failure()?.errorText}`));
  await page.goto(`${base}/paper-relight/`);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  await page.screenshot({ path: resolve(output, 'overview.png') });
  await page.locator('button[data-study-view]').click();
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  const state = () => page.evaluate(() => window.__paperStudy.inspect());
  const baseline = await state();
  const signature = s => JSON.stringify(s.layout, (_key, value) => typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
  for (const [model] of models) {
    let renders = (await state()).renders;
    await page.locator(`[data-paper-model="${model}"]`).click();
    await page.waitForFunction(before => window.__paperStudy.inspect().renders > before, renders);
    for (const [direction] of directions) {
      renders = (await state()).renders;
      await page.locator(`[data-paper-direction="${direction}"]`).click();
      await page.waitForFunction(before => window.__paperStudy.inspect().renders > before, renders);
      const s = await state();
      check(`${model}/${direction}: same text layout and camera`, signature(s) === signature(baseline) && s.cameraZoom === baseline.cameraZoom);
      check(`${model}/${direction}: selected controls match`, s.paperModel === model && s.paperDirection === direction
        && await page.locator('[data-paper-model][aria-pressed="true"]').count() === 1
        && await page.locator('[data-paper-direction][aria-pressed="true"]').count() === 1);
      const key = `${model}-${direction}`;
      const buffer = await page.screenshot({ path: resolve(output, `${key}.png`) });
      await page.screenshot({ path: resolve(output, `${key}-detail.png`), clip: { x: 220, y: 300, width: 450, height: 450 } });
      const { band, stdev, gray } = await measure(buffer);
      bands[key] = band;
      report.images[key] = { stdev, gray, lighting: s.lighting };
    }
  }
  report.metrics.normalLeftRight = correlation(bands['normal-left'], bands['normal-right']);
  report.metrics.referenceLeftRight = correlation(bands['reference-left'], bands['reference-right']);
  report.metrics.meshyLeftRight = correlation(bands['meshy-left'], bands['meshy-right']);
  check('normal relief reverses with opposite light', report.metrics.normalLeftRight < -.25, report.metrics);
  check('reference retains its baked grain direction', report.metrics.referenceLeftRight > .5, report.metrics);
  check('downloaded coarse paper reverses with opposite light', report.metrics.meshyLeftRight < -.25, report.metrics);
  check('overhead light reduces normal relief', report.images['normal-overhead'].stdev < report.images['normal-left'].stdev * .75, report.images);
  check('uniform soft light reduces normal relief', report.images['normal-soft'].stdev < report.images['normal-left'].stdev * .5, report.images);
  check('overhead light reduces downloaded paper relief', report.images['meshy-overhead'].stdev < report.images['meshy-left'].stdev * .75, report.images);
  check('soft light reduces downloaded paper relief', report.images['meshy-soft'].stdev < report.images['meshy-left'].stdev * .5, report.images);
  await page.goto(`${base}/paper-relight/?surface=meshy&light=right`);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  check('direct link restores material and light', (await state()).paperModel === 'meshy' && (await state()).paperDirection === 'right');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  check('reload retains material and light', (await state()).paperModel === 'meshy' && (await state()).paperDirection === 'right');
  await page.locator('button[data-study-view]').click();
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  await page.locator('[data-paper-model="normal"]').click();
  await page.locator('[data-paper-direction="left"]').click();
  const line = await page.evaluate(() => {
    const d = window.__paperStudy, r = d.inspect().layout.paragraphs[0].rects[0];
    return { a: d.project(r.x + 5, r.y + r.height / 2), b: d.project(r.x + r.width - 5, r.y + r.height / 2) };
  });
  await page.mouse.move(line.a.x, line.a.y); await page.mouse.down();
  await page.mouse.move(line.b.x, line.b.y, { steps: 20 }); await page.mouse.up();
  const selected = await page.evaluate(() => getSelection().toString());
  check('native text selection on relit paper', selected.length > 5);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.keyboard.press('Control+c');
  await page.waitForFunction(async text => await navigator.clipboard.readText() === text, selected);
  check('native Ctrl+C copies the selected text', await page.evaluate(() => navigator.clipboard.readText()) === selected);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.waitForTimeout(200);
  const idle = (await state()).renders;
  await page.waitForTimeout(250);
  check('no continuous drawing', (await state()).renders === idle);
  const gallery = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  const rows = [];
  for (const [model, label] of models) {
    rows.push(`<h2>${label}</h2>`);
    for (const [direction, name] of directions) {
      const data = (await readFile(resolve(output, `${model}-${direction}-detail.png`))).toString('base64');
      rows.push(`<section><h3>${name}</h3><img src="data:image/png;base64,${data}"></section>`);
    }
  }
  await gallery.setContent(`<style>*{box-sizing:border-box}body{margin:0;padding:16px;background:#e9e5df;color:#493a2b;font:14px 'Microsoft YaHei',sans-serif;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;align-content:start}h2{grid-column:1/-1;font-weight:400;font-size:18px;margin:0;padding:5px 0}section{min-width:0;background:white}h3{font-size:15px;font-weight:400;margin:0;padding:10px 14px}img{width:100%;display:block}</style>${rows.join('')}`);
  await gallery.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await gallery.screenshot({ path: resolve(output, 'relight-comparison.png'), fullPage: true });
  check('no browser, request or shader errors', report.errors.length === 0, report.errors);
  console.log(JSON.stringify({ checks: report.checks.length, metrics: report.metrics,
    contrast: Object.fromEntries(Object.entries(report.images).map(([key, value]) => [key, value.stdev])), errors: report.errors, output }));
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
