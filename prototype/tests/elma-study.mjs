import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
const output = resolve('test-results/elma-study');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, ignoreDefaultArgs: ['--disable-back-forward-cache'] });
const checks = [], errors = [];
function check(name, pass, detail) { checks.push({ name, pass, detail }); if (!pass) throw new Error(name + ': ' + JSON.stringify(detail)); }
const state = p => p.evaluate(() => window.__elmaStudy.inspect());
const selection = p => p.evaluate(() => getSelection().toString());
const clear = p => p.evaluate(() => getSelection().removeAllRanges());
const signature = layouts => JSON.stringify(layouts.map(({ texture, ...layout }) => layout), (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const project = (p, i, x, y) => p.evaluate(({ i, x, y }) => window.__elmaStudy.project(i, x, y), { i, x, y });
const shot = (p, name) => p.screenshot({ path: resolve(output, name + '.png') });
async function ready(p) {
  p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:4321/elma-study/');
  await p.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  await p.waitForTimeout(250);
}
async function drag(p, index) {
  const r = (await state(p)).layouts[index].paragraphs[0].rects[0];
  const a = await project(p, index, r.x + 3, r.y + r.height / 2), b = await project(p, index, r.x + Math.min(r.width - 3, 330), r.y + r.height / 2);
  await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 20 });
  check('drag cursor ' + index, await p.locator(`[data-diary-page="${index}"]`).evaluate(e => getComputedStyle(e).cursor === 'text'));
  await p.mouse.up(); await p.waitForTimeout(100);
  check('real mouse selection ' + index, (await selection(p)).length > 3, await selection(p));
}
try {
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: dpr });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4321' });
    const p = await context.newPage(); await ready(p);
    const initial = await state(p), sig = signature(initial.layouts);
    check('default spread DPR' + dpr, initial.view === 'overview' && initial.layouts.length === 2);
    check('equal fixed pages DPR' + dpr, initial.layouts.every(l => l.width === 800 && l.height === 1000));
    check('two real HTML pages in WebGL canvas DPR' + dpr, await p.locator('canvas > article[drawable]').count() === 2 && await p.locator('canvas').evaluate(c => c.getContext('webgl2') instanceof WebGL2RenderingContext));
    const a = await project(p, 0, 0, 0), b = await project(p, 1, 800, 1000);
    check('spread fits DPR' + dpr, a.x > 0 && a.y > 0 && b.x < 1440 && b.y < 1000, { a, b });
    await shot(p, `overview-dpr${dpr}`);
    const before = (await state(p)).renders; await p.waitForTimeout(250);
    check('idle rendering stops DPR' + dpr, (await state(p)).renders === before);
    for (const index of [0, 1]) {
      await clear(p); await drag(p, index);
      check('drag keeps spread ' + index, (await state(p)).view === 'overview');
      await p.keyboard.press('Control+c');
      check('native clipboard ' + index, await p.evaluate(() => navigator.clipboard.readText()) === await selection(p));
      await clear(p);
      // Click blank paper to open the chosen leaf, including the quiet page.
      const click = await project(p, index, 30, 120); await p.mouse.click(click.x, click.y);
      await p.waitForTimeout(150);
      const close = await state(p);
      check('click chooses page ' + index, close.view === 'reading' && close.active === index);
      check('no reflow on either leaf ' + index, signature(close.layouts) === sig);
      check('close view fills 83 percent width ' + index, Math.abs(close.cameraScale * 800 / 1440 - .83) < .005);
      check('zoom creates no selection ' + index, !(await selection(p)));
      await shot(p, `close-${index}-dpr${dpr}`);
      if (index === 1) { await p.mouse.wheel(0, 850); await p.waitForTimeout(200); }
      await drag(p, index);
      check('drag keeps close view ' + index, (await state(p)).view === 'reading');
      await shot(p, `selection-${index}-dpr${dpr}`);
      await clear(p); await p.keyboard.press('Escape'); await p.waitForTimeout(120);
      check('Escape restores spread ' + index, (await state(p)).view === 'overview' && signature((await state(p)).layouts) === sig);
    }
    const sun = await p.screenshot();
    await p.locator('button[data-study-light]').click(); await p.waitForTimeout(150);
    const soft = await p.screenshot();
    const luminance = async buffer => { const raw = await sharp(buffer).extract({ left: 1020, top: 350, width: 24, height: 24 }).raw().toBuffer(); return raw.reduce((a, b) => a + b, 0) / raw.length; };
    const difference = Math.abs(await luminance(sun) - await luminance(soft));
    check('physical lighting changes blank paper pixels DPR' + dpr, difference > 5, difference);
    await shot(p, `soft-dpr${dpr}`);
    check('lighting preserves both layouts DPR' + dpr, signature((await state(p)).layouts) === sig);
    check('browser find reaches quiet text DPR' + dpr, await p.evaluate(() => window.find('还没有说出口的话', false, false, true)));
    await clear(p);
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(200);
    check('resize preserves equal pages DPR' + dpr, signature((await state(p)).layouts) === sig);
    await shot(p, `1280-dpr${dpr}`);
    await p.goto('http://127.0.0.1:4321/elma/'); await p.goBack({ waitUntil: 'commit' });
    await p.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
    const returned = await state(p); await p.locator('button[data-study-light]').click(); await p.waitForTimeout(150);
    check('back navigation remains interactive DPR' + dpr, (await state(p)).renders > returned.renders);
    await context.close();
  }
  check('no uncaught errors', errors.length === 0, errors);
  console.log(JSON.stringify({ passed: checks.length, errors, output }));
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ browser: browser.version(), checks, errors, limitations: ['Desktop Edge only; no phone or other-browser acceptance.', 'Find uses window.find, not full native search UI acceptance.', 'One spread; no animated page-turn acceptance.'] }, null, 2));
  await browser.close();
}
