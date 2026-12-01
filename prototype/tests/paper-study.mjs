import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

// Run against the local Astro server. Native mouse input is intentional: a
// programmatically-created Selection cannot verify WebGL hit testing.
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const output = resolve('test-results/paper-study');
await mkdir(output, { recursive: true });
const checks = [];
const errors = [];
const limitations = [
  'Installed Edge / Chromium only. No Safari, Firefox or phone acceptance is claimed.',
  'Browser find uses window.find; the native Ctrl+F user interface still needs manual review.',
];
const browser = await chromium.launch({
  headless: true,
  // Allow the browser to use its page cache where the local dev server permits it.
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
  ...(process.env.READING_BROWSER_PATH
    ? { executablePath: process.env.READING_BROWSER_PATH }
    : { channel: process.env.READING_BROWSER || 'msedge' }),
});
let activePage;
let browserVersion;

function check(name, passed, detail) {
  checks.push({ name, passed: Boolean(passed), ...(detail === undefined ? {} : { detail }) });
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail)}`);
}
const state = page => page.evaluate(() => window.__paperStudy.inspect());
const selected = page => page.evaluate(() => window.getSelection()?.toString() || '');
const clearSelection = page => page.evaluate(() => window.getSelection()?.removeAllRanges());
const screen = (page, name) => page.screenshot({ path: resolve(output, name) });

function layoutSignature(layout) {
  // Ignore insignificant floating-point noise, never text, line breaks or sizes.
  return JSON.stringify(layout, (_key, value) => typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
}

async function ready(page) {
  activePage = page;
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/paper-study/`);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  await page.waitForFunction(() => window.__paperStudy.inspect().textureUploads > 0);
  await page.waitForTimeout(300);
}

async function project(page, x, y) {
  return page.evaluate(({ x, y }) => window.__paperStudy.project(x, y), { x, y });
}

async function firstLine(page) {
  const { layout } = await state(page);
  const paragraph = layout.paragraphs.find(item => item.text.trim() && item.rects.length);
  if (!paragraph) throw new Error('No paragraph line rectangles exposed by the study inspector');
  return { text: paragraph.text, rect: paragraph.rects[0] };
}

async function dragFirstLine(page) {
  const { rect } = await firstLine(page);
  const inset = Math.min(8, rect.width / 12);
  const start = await project(page, rect.x + inset, rect.y + rect.height * .5);
  const end = await project(page, rect.x + Math.min(rect.width - inset, Math.max(120, rect.width * .65)), rect.y + rect.height * .5);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(end.x, end.y, { steps: 18 });
  const draggingCursor = await page.locator('#study-p1').evaluate(p => getComputedStyle(p).cursor);
  await page.mouse.up({ button: 'left' });
  await page.waitForTimeout(120);
  return { start, end, draggingCursor, selection: await selected(page) };
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  let clipboardAllowed = true;
  try { await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }); }
  catch (error) { clipboardAllowed = false; limitations.push(`Clipboard permission unavailable: ${error.message}`); }
  const page = await context.newPage();
  await ready(page);
  browserVersion = await page.evaluate(() => navigator.userAgent);
  const initial = await state(page);
  const signature = layoutSignature(initial.layout);
  check('single source article is inside the actual canvas', await page.locator('canvas#paper-scene > article#study-letter[drawable]').count() === 1);
  check('canvas uses a real WebGL2 context', await page.locator('#paper-scene').evaluate(canvas => canvas.getContext('webgl2') instanceof WebGL2RenderingContext));
  check('stable HTML-in-Canvas and element geometry interfaces exist', await page.locator('#paper-scene').evaluate(canvas => canvas.content === 'drawable' && typeof canvas.updateElementGeometry === 'function' && typeof canvas.requestPaint === 'function'));
  check('HTML text texture was uploaded and scene rendered', initial.textureUploads > 0 && initial.renders > 0, { textureUploads: initial.textureUploads, renders: initial.renders });
  check('paper has fixed 800 × 1120 layout', initial.layout.width === 800 && initial.layout.height === 1120, initial.layout);
  check('first view shows the entire paper', initial.view === 'overview', initial.view);
  const corners = await Promise.all([[0, 0], [800, 0], [0, 1120], [800, 1120]].map(([x, y]) => project(page, x, y)));
  check('whole paper fits the desktop viewport', corners.every(point => point.x >= 0 && point.x <= 1440 && point.y >= 0 && point.y <= 1000), corners);
  check('initialization did not create a text selection', !(await selected(page)));
  await page.waitForTimeout(200);
  const idleA = (await state(page)).renders;
  await page.waitForTimeout(200);
  const idleB = (await state(page)).renders;
  await page.waitForTimeout(200);
  const idleC = (await state(page)).renders;
  check('stationary scene stops rendering across two idle windows', idleA === idleB && idleB === idleC, { idleA, idleB, idleC });
  await screen(page, 'desktop-overview-sun.png');

  const { rect } = await firstLine(page);
  const firstText = await project(page, rect.x + Math.min(60, rect.width / 3), rect.y + rect.height / 2);
  await page.mouse.move(firstText.x, firstText.y);
  await page.waitForTimeout(150);
  check('hovering over body text creates no selection', !(await selected(page)));
  check('hover on text shows the zoom cursor', await page.locator('#study-p1').evaluate(p => getComputedStyle(p).cursor === 'zoom-in'));
  const drag = await dragFirstLine(page);
  check('holding left mouse and dragging selects actual paper text', drag.selection.length > 3, drag);
  check('drag selection does not trigger close reading', (await state(page)).view === 'overview');
  check('text cursor appears only during the left-button drag', drag.draggingCursor === 'text' && await page.locator('#study-p1').evaluate(p => getComputedStyle(p).cursor === 'zoom-in'));
  await screen(page, 'desktop-overview-selection.png');
  if (clipboardAllowed) {
    await page.keyboard.press('Control+c');
    try {
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      check('native copy preserves selected text', copied === drag.selection, { copied, selected: drag.selection });
    } catch (error) {
      if (checks.at(-1)?.name === 'native copy preserves selected text') throw error;
      limitations.push(`Clipboard read unavailable: ${error.message}`);
    }
  }

  await clearSelection(page);
  await page.mouse.click(firstText.x, firstText.y);
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  await page.waitForTimeout(450);
  const close = await state(page);
  check('single click on text enters close reading', close.view === 'reading');
  check('close reading increases camera magnification', close.cameraZoom > initial.cameraZoom, { overview: initial.cameraZoom, reading: close.cameraZoom });
  check('close reading fills 83 percent of viewport width', Math.abs(close.cameraZoom * 800 / 1440 - .83) < .005, close.cameraZoom);
  check('camera zoom does not change a line or typography', layoutSignature(close.layout) === signature);
  check('single click and camera zoom do not create a selection', !(await selected(page)));
  await screen(page, 'desktop-close-reading.png');

  const closeDrag = await dragFirstLine(page);
  check('projected text can also be dragged after moving camera', closeDrag.selection.length > 3 && closeDrag.draggingCursor === 'text', closeDrag);
  check('drag in close reading keeps camera state stable', (await state(page)).view === 'reading');
  await clearSelection(page);
  await page.mouse.wheel(0, 330);
  await page.waitForTimeout(200);
  check('close reading scrolls vertically', await page.evaluate(() => window.scrollY > 30));
  check('vertical reading keeps the identical layout', layoutSignature((await state(page)).layout) === signature);
  check('scrolling creates no text selection', !(await selected(page)));
  await screen(page, 'desktop-close-reading-scrolled.png');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__paperStudy.inspect().view === 'overview');
  await page.waitForTimeout(450);
  check('reset restores overview without changing paper layout', layoutSignature((await state(page)).layout) === signature);
  check('reset creates no selection', !(await selected(page)));
  const priorLight = (await state(page)).light;
  await page.locator('button[data-study-light]').click();
  await page.waitForTimeout(250);
  check('lighting control switches actual scene state', (await state(page)).light !== priorLight);
  check('lighting change preserves fixed text layout', layoutSignature((await state(page)).layout) === signature);
  await screen(page, 'desktop-overview-soft.png');
  const blankPaper = await project(page, 400, 1030);
  async function paperBrightness(filename) {
    const { data, info } = await sharp(resolve(output, filename)).extract({ left: Math.round(blankPaper.x) - 12, top: Math.round(blankPaper.y) - 12, width: 24, height: 24 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    for (let pixel = 0; pixel < data.length; pixel += info.channels) sum += data[pixel] * .2126 + data[pixel + 1] * .7152 + data[pixel + 2] * .0722;
    return sum / (info.width * info.height);
  }
  const sunBrightness = await paperBrightness('desktop-overview-sun.png');
  const softBrightness = await paperBrightness('desktop-overview-soft.png');
  check('changing illumination changes actual paper pixels', sunBrightness > softBrightness + 5, { sunBrightness, softBrightness });
  await page.locator('button[data-study-light]').click();
  await page.waitForTimeout(200);

  // Use an exact excerpt of the supplied sample rather than assuming future copy.
  const needle = initial.layout.paragraphs.find(item => item.text.trim().length >= 12).text.trim().slice(3, 12);
  const found = await page.evaluate(needle => window.find(needle, false, false, true), needle);
  check('browser find reaches real HTML paper text', found && (await selected(page)).includes(needle), { needle, selected: await selected(page) });
  await screen(page, 'desktop-browser-find.png');
  await clearSelection(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  const smaller = await state(page);
  check('resizing viewport preserves the fixed-spec study paper', smaller.layout.width === 800 && smaller.layout.height === 1120);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await screen(page, 'desktop-1280-overview.png');
  await page.locator('button[data-study-view]').click();
  await page.waitForTimeout(450);
  check('explicit button also enters close reading', (await state(page)).view === 'reading');
  await screen(page, 'desktop-1280-close-reading.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  check('Escape returns to overview', (await state(page)).view === 'overview');
  check('context remains available', !(await state(page)).contextLost);

  await page.evaluate(() => {
    window.__studyReturnedFromCache = false;
    addEventListener('pageshow', event => { window.__studyReturnedFromCache = event.persisted; });
  });
  await page.goto(`${base}/letters/`);
  await page.waitForSelector('html[data-reader-ready]');
  // A cached page does not emit a new load event; commit is the right boundary.
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true' && window.__paperStudy.inspect().textureUploads > 0);
  await page.waitForTimeout(250);
  const returned = await state(page);
  const restoredFromCache = await page.evaluate(() => window.__studyReturnedFromCache === true);
  await page.locator('button[data-study-light]').click();
  await page.waitForFunction(renders => window.__paperStudy.inspect().renders > renders, returned.renders);
  check('back navigation restores a scene that still responds and renders', (await state(page)).light !== returned.light && !(await state(page)).contextLost, { restoredFromCache });
  if (!restoredFromCache) limitations.push('Back navigation worked via reload; this run did not exercise an actual BFCache restore.');
  await screen(page, 'desktop-after-back.png');
  check('no uncaught browser errors', errors.length === 0, errors);
  await context.close();

  const highDpr = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  const crisp = await highDpr.newPage();
  await ready(crisp);
  const crispInitial = await state(crisp);
  check('DPR2 keeps a fixed logical paper and valid source texture', crispInitial.layout.width === 800 && crispInitial.layout.height === 1120 && crispInitial.texture.width >= 800 && crispInitial.texture.height >= 1120, { layout: { width: crispInitial.layout.width, height: crispInitial.layout.height }, texture: crispInitial.texture, dpr: await crisp.evaluate(() => devicePixelRatio) });
  const dprDrag = await dragFirstLine(crisp);
  check('DPR2 mouse coordinates select actual text without zoom', dprDrag.selection.length > 3 && (await state(crisp)).view === 'overview', dprDrag);
  await screen(crisp, 'desktop-dpr2-selection.png');
  await clearSelection(crisp);
  const dprLine = (await firstLine(crisp)).rect;
  const dprClick = await project(crisp, dprLine.x + 60, dprLine.y + dprLine.height / 2);
  await crisp.mouse.click(dprClick.x, dprClick.y);
  await crisp.waitForFunction(() => window.__paperStudy.inspect().view === 'reading');
  await crisp.waitForTimeout(250);
  check('DPR2 click enters close reading without reflow or selection', layoutSignature((await state(crisp)).layout) === layoutSignature(crispInitial.layout) && !(await selected(crisp)));
  const dprCloseDrag = await dragFirstLine(crisp);
  check('DPR2 drag selection stays aligned after camera magnification', dprCloseDrag.selection.length > 3 && (await state(crisp)).view === 'reading', dprCloseDrag);
  await screen(crisp, 'desktop-dpr2-close-selection.png');
  check('DPR2 and navigation produce no uncaught browser errors', errors.length === 0, errors);
  await highDpr.close();
  console.log(JSON.stringify({ passed: checks.length, screenshots: output, browser: browserVersion, errors, limitations }));
} catch (error) {
  if (activePage && !activePage.isClosed()) await screen(activePage, 'failure.png');
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ browser: browserVersion, checks, errors, limitations }, null, 2));
  await browser.close();
}
