import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const output = resolve('test-results/paper-normal-candidates');
const expectedIds = ['crumpled-white', 'white-textured', 'grey-recycled', 'paper002', 'watercolor', 'cotton', 'mulberry'];
const materials = JSON.parse(await readFile(resolve('public/paper-normal-candidates/materials.json'), 'utf8'));
for (const material of materials) {
  const normal = await readFile(resolve('public/paper-normal-candidates', material.normal));
  if (createHash('sha256').update(normal).digest('hex') !== material.sha256) throw Error(`Normal data changed: ${material.id}`);
}
if (materials.find(m => m.id === 'grey-recycled').sha256 !== materials.find(m => m.id === 'paper002').sha256) throw Error('Expected shared Paper002 normal');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', r => errors.push(`${r.url()}: ${r.failure()?.errorText}`));
  await page.goto('http://127.0.0.1:4321/paper-normal-candidates/');
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  const actualIds = await page.locator('article').evaluateAll(cards => cards.map(c => c.dataset.material));
  if (JSON.stringify(actualIds) !== JSON.stringify(expectedIds)) throw Error(`Missing or reordered candidates: ${actualIds}`);
  if (await page.locator('.shared-normal').count() !== 2) throw Error('Missing shared normal disclosure');
  const pixels = () => page.evaluate(() => Array.from(document.querySelectorAll('article canvas'), c => {
    const raw = c.getContext('2d').getImageData(0, 0, 400, 80).data;
    return Array.from(raw).filter((_, i) => i % 4 === 0);
  }));
  const left = await pixels();
  await page.screenshot({ path: resolve(output, 'comparison-left.png'), fullPage: true });
  const fourth = await page.locator('article').nth(3).boundingBox();
  await page.screenshot({ path: resolve(output, 'selected-four.png'), clip: { x: 0, y: 0, width: 1200, height: Math.ceil(fourth.y + fourth.height + 20) } });
  await page.getByRole('button', { name: '右侧', exact: true }).click();
  const right = await pixels();
  const differences = left.map((x, i) => x.reduce((sum, a, j) => sum + Math.abs(a-right[i][j]), 0) / x.length);
  if (Math.min(...differences) < .25) throw Error(`Light did not change all candidates: ${differences}`);
  await page.getByRole('button', { name: '正面', exact: true }).click();
  await page.getByRole('button', { name: '放大 2×', exact: true }).click();
  await page.locator('#strength').fill('65');
  if (await page.locator('#strength-value').textContent() !== '0.65') throw Error('Strength output');
  await page.getByRole('button', { name: '左侧', exact: true }).click();
  await page.screenshot({ path: resolve(output, 'comparison-detail.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  if (!await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) throw Error('Mobile overflow');
  await page.screenshot({ path: resolve(output, 'mobile.png'), fullPage: true });
  if (errors.length) throw Error(errors.join('\n'));
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ candidates: actualIds.length, ids: actualIds, distinctNormals: new Set(materials.map(m => m.sha256)).size, leftRightMeanPixelDifference: differences, errors, mobileOverflow: false }, null, 2));
  console.log('Seven samples loaded; source bytes, shared normal disclosure, light direction, zoom, strength and mobile layout verified.');
} finally { await browser.close(); }
