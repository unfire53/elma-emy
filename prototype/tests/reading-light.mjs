import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const output = resolve('test-results/reading-light');
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { checks: [], errors: [], scenes: {} };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass, detail });
  if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`);
};
// Measure pixels from an actual projected body-text line, including browser
// antialiasing and material shading, rather than checking CSS color strings.
async function inkContrast(page, kind, buffer) {
  const rect = await page.evaluate(kind => {
    const d = kind === 'paper' ? window.__paperStudy : window.__elmaStudy;
    const s = d.inspect();
    const line = (kind === 'paper' ? s.layout : s.layouts[0]).paragraphs[0].rects[0];
    const project = (x, y) => kind === 'paper' ? d.project(x, y) : d.project(0, x, y);
    const a = project(line.x, line.y), b = project(line.x + line.width, line.y + line.height);
    return { left: Math.ceil(a.x), top: Math.ceil(a.y), width: Math.floor(b.x - a.x) - 2, height: Math.floor(b.y - a.y) - 2 };
  }, kind);
  const { data } = await sharp(buffer).extract(rect).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const linear = x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  const luminance = [];
  for (let i = 0; i < data.length; i += 3) luminance.push(.2126 * linear(data[i]) + .7152 * linear(data[i + 1]) + .0722 * linear(data[i + 2]));
  luminance.sort((a, b) => a - b);
  const ink = luminance[Math.floor(luminance.length * .05)], paper = luminance[Math.floor(luminance.length * .95)];
  return { ratio: (paper + .05) / (ink + .05), paperLuminance: paper, inkLuminance: ink };
}
try {
  for (const kind of ['paper', 'elma']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const assets = new Set();
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
    page.on('requestfailed', request => report.errors.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on('response', response => {
      if (response.url().includes('/assets/reading-light/')) {
        if (!response.ok()) report.errors.push(`${response.status()} ${response.url()}`);
        assets.add(new URL(response.url()).pathname.split('/').pop());
      }
    });
    await page.goto(`${base}/${kind}-study/`);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
    const inspect = () => page.evaluate(kind => (kind === 'paper' ? window.__paperStudy : window.__elmaStudy).inspect(), kind);
    const state = await inspect();
    check(`${kind}: six lighting and oak assets loaded`, assets.size === 6, [...assets]);
    check(`${kind}: migrated material pipeline active`, state.lighting.environment && state.lighting.materials >= 3 && state.lighting.display === 'AgX LUT', state.lighting);
    check(`${kind}: no shader, request or page errors`, report.errors.length === 0, report.errors);
    check(`${kind}: WebGL state valid`, await page.locator('canvas').evaluate(c => c.getContext('webgl2').getError()) === 0);
    const sun = await page.screenshot({ path: resolve(output, `${kind}-after.png`) });
    await page.locator('button[data-study-light]').click();
    await page.waitForFunction(kind => (kind === 'paper' ? window.__paperStudy : window.__elmaStudy).inspect().light === 'soft', kind);
    await page.waitForTimeout(150);
    const soft = await page.screenshot({ path: resolve(output, `${kind}-soft.png`) });
    const mean = async buffer => {
      const { data } = await sharp(buffer).extract({ left: kind === 'paper' ? 700 : 1020, top: 350, width: 24, height: 24 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return data.reduce((sum, value) => sum + value, 0) / data.length;
    };
    const sunMean = await mean(sun), softMean = await mean(soft);
    check(`${kind}: real paper illumination changes`, sunMean > softMean + 5, { sunMean, softMean });
    await page.locator('button[data-study-light]').click();
    await page.locator(kind === 'paper' ? 'button[data-study-view]' : 'button[data-diary-side="0"]').click();
    await page.waitForTimeout(150);
    const close = await page.screenshot({ path: resolve(output, `${kind}-close.png`) });
    const sunContrast = await inkContrast(page, kind, close);
    check(`${kind}: sunlit page has a light paper white`, sunContrast.paperLuminance > .75, sunContrast);
    // Letter stock now uses the user's lighter mobile blue at 24px (large text).
    // Keep the diary's previous dark-ink requirement independently.
    check(`${kind}: actual sunlit ink meets stock contrast`, sunContrast.ratio > (kind === 'paper' ? 3 : 7), sunContrast);
    await page.locator('button[data-study-light]').click();
    await page.waitForTimeout(150);
    const softContrast = await inkContrast(page, kind, await page.screenshot());
    check(`${kind}: actual soft-lit ink meets stock contrast`, softContrast.ratio > (kind === 'paper' ? 3 : 7), softContrast);
    const beforeIdle = (await inspect()).renders;
    await page.waitForTimeout(300);
    check(`${kind}: lighting does not introduce continuous drawing`, (await inspect()).renders === beforeIdle);
    report.scenes[kind] = { lighting: state.lighting, sunMean, softMean, sunContrast, softContrast };
    await page.close();
  }
  check('all scenes: no browser errors', report.errors.length === 0, report.errors);
  console.log(JSON.stringify({ checks: report.checks.length, errors: report.errors, output }));
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
