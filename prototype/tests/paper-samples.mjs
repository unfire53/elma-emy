import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const output = resolve('test-results/paper-samples');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { checks: [], errors: [], samples: [] };
const check = (name, passed, detail) => {
  report.checks.push({ name, passed, detail });
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail)}`);
};
const samples = [['smooth', '01 细滑'], ['fine', '02 细纹'], ['medium', '03 中纹'], ['coarse', '04 粗纹'], ['reference', '05 明显粗纹']];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  page.on('requestfailed', request => report.errors.push(`${request.url()}: ${request.failure()?.errorText}`));
  await page.goto('http://127.0.0.1:4321/paper-samples/');
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  await page.screenshot({ path: resolve(output, 'overview.png') });
  check('five sample buttons available', await page.locator('[data-paper-sample]').count() === 5);
  await page.locator('button[data-study-view]').click();
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  const state = () => page.evaluate(() => window.__paperStudy.inspect());
  const signature = s => JSON.stringify(s.layout, (_key, value) => typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
  const baseline = await state();
  await page.evaluate(() => { window.sampleParagraph = document.querySelector('#study-p1'); });
  for (const [id, label] of samples) {
    const before = (await state()).renders;
    await page.locator(`[data-paper-sample="${id}"]`).click();
    await page.waitForFunction(({ id, before }) => {
      const s = window.__paperStudy.inspect();
      return s.paperSample === id && s.renders > before;
    }, { id, before });
    const current = await state();
    check(`${id}: exactly one selected button`, await page.locator('[data-paper-sample][aria-pressed="true"]').count() === 1
      && await page.locator(`[data-paper-sample="${id}"]`).getAttribute('aria-pressed') === 'true');
    check(`${id}: fixed layout and camera`, signature(current) === signature(baseline) && current.cameraZoom === baseline.cameraZoom);
    check(`${id}: original text node retained`, await page.evaluate(() => window.sampleParagraph === document.querySelector('#study-p1')));
    check(`${id}: shareable URL`, new URL(page.url()).searchParams.get('stock') === id);
    await page.screenshot({ path: resolve(output, `${id}-reading.png`) });
    await page.screenshot({ path: resolve(output, `${id}-macro.png`), clip: { x: 220, y: 300, width: 450, height: 450 } });
    const crop = await page.screenshot({ path: resolve(output, `${id}-detail.png`), clip: { x: 190, y: 105, width: 1000, height: 700 } });
    const { data, info } = await sharp(crop).extract({ left: 120, top: 0, width: 760, height: 35 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const gray = [];
    for (let i = 0; i < data.length; i += info.channels) gray.push(.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]);
    const mean = gray.reduce((a, b) => a + b, 0) / gray.length;
    const stdev = Math.sqrt(gray.reduce((sum, value) => sum + (value - mean) ** 2, 0) / gray.length);
    report.samples.push({ id, label, mean, stdev, paper: current.paper });
  }
  check('texture contrast increases through all five grades', report.samples.every((sample, i) => i === 0 || sample.stdev > report.samples[i - 1].stdev), report.samples);
  check('paper white stays comparable', Math.max(...report.samples.map(s => s.mean)) - Math.min(...report.samples.map(s => s.mean)) < 6, report.samples.map(s => s.mean));
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  check('selection survives reload through URL', (await state()).paperSample === 'reference');
  await page.goto('http://127.0.0.1:4321/paper-samples/?stock=medium');
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  check('direct link restores medium grade', (await state()).paperSample === 'medium');
  await page.locator('button[data-study-light]').click();
  await page.waitForFunction(() => window.__paperStudy.inspect().light === 'soft');
  check('sample switch preserves soft light', (await state()).paperSample === 'medium');
  await page.locator('[data-paper-sample="fine"]').click();
  check('light remains soft after switching stock', (await state()).light === 'soft');
  const idleStart = (await state()).renders;
  await page.waitForTimeout(250);
  const idle = (await state()).renders;
  await page.waitForTimeout(250);
  check('samples do not introduce continuous drawing', (await state()).renders === idle && idle >= idleStart);
  const gallery = await browser.newPage({ viewport: { width: 1600, height: 450 }, deviceScaleFactor: 1 });
  const cards = await Promise.all(samples.map(async ([id, label]) => `<section><h2>${label}</h2><img src="data:image/png;base64,${(await readFile(resolve(output, `${id}-macro.png`))).toString('base64')}"></section>`));
  await gallery.setContent(`<style>*{box-sizing:border-box}body{margin:0;padding:16px;background:#e9e5df;color:#493a2b;font:14px 'Microsoft YaHei',sans-serif;display:grid;grid-template-columns:repeat(5,1fr);gap:12px;align-content:start}section{min-width:0;align-self:start;background:white;box-shadow:0 2px 10px #0001}h2{font-size:17px;font-weight:400;padding:14px;margin:0}img{display:block;width:100%}footer{padding:18px 4px;grid-column:1/-1;font-size:13px}</style>${cards.join('')}<footer>相同文字 · 相同尺寸 · 相同日光 · 从细滑到明显粗纹（近看局部）</footer>`);
  await gallery.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await gallery.screenshot({ path: resolve(output, 'five-paper-samples.png'), fullPage: true });
  check('no browser, resource or shader errors', report.errors.length === 0, report.errors);
  console.log(JSON.stringify({ passed: report.checks.length, samples: report.samples, errors: report.errors, output }));
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
