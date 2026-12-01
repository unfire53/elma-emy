import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('test-results/reading-reflow'); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const checks = [], errors = [];
function check(name, pass, detail) { checks.push({ name, pass: Boolean(pass), detail }); if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`); }
const state = page => page.evaluate(() => window.__readingSamples.inspect());
async function settled(page, desktop = false) {
  await page.waitForFunction(desktop => window.__readingSamples && document.documentElement.dataset.sampleReady === 'true'
    && (!desktop || (document.documentElement.dataset.studyReady === 'true' && !window.__readingSamples.inspect().restoring)), desktop);
  await page.waitForTimeout(220);
}
async function anchorTop(page, anchor) {
  return page.evaluate(anchor => {
    for (const p of document.querySelectorAll('[data-block]')) {
      if (p.dataset.block !== anchor.blockId) continue;
      if (p.closest('.mobile-leaf')?.inert) continue;
      const offset = Number(p.dataset.blockStart) + anchor.offset - Number(p.dataset.start);
      if (offset < 0 || offset > p.textContent.length || !p.firstChild) continue;
      const range = document.createRange(); range.setStart(p.firstChild, offset); range.setEnd(p.firstChild, Math.min(offset + 1, p.textContent.length));
      return range.getBoundingClientRect().top;
    }
    return null;
  }, anchor);
}
let active;
try {
  for (const section of ['letters', 'elma']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = active = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
    const leaf = section === 'letters' ? '06-26' : 'elma-p050';
    await page.goto(`http://127.0.0.1:4321/reading-samples/${section}/?leaf=${leaf}&lang=en&view=reading&part=0`);
    await page.waitForLoadState('networkidle'); await settled(page, true);
    await page.mouse.wheel(0, 600); await page.waitForTimeout(300);
    const before = await state(page), anchor = before.bookmark.anchor;
    const source = await page.locator('#sample-content').textContent();
    check(`${section}: progress uses a source paragraph and offset`, Boolean(anchor.blockId) && Number.isInteger(anchor.offset), anchor);
    await page.addStyleTag({ content: `#study-letter, .diary-study-page { font-family: Georgia, serif !important; font-size: 32px !important; line-height: 1.9 !important; }` });
    await page.waitForFunction(signature => window.__readingSamples.inspect().layoutSignature !== signature && !window.__readingSamples.inspect().restoring, before.layoutSignature);
    await settled(page, true);
    const after = await state(page), top = await anchorTop(page, anchor);
    check(`${section}: changing font remeasures display pagination`, after.frames.length !== before.frames.length, { before: before.frames.length, after: after.frames.length });
    check(`${section}: font change keeps the source character visible and bookmark exact`, top !== null && top >= 95 && top < 900
      && after.bookmark.anchor.blockId === anchor.blockId && after.bookmark.anchor.offset === anchor.offset, { anchor, top, after: after.bookmark });
    check(`${section}: changing font does not change the supplied manuscript`, await page.locator('#sample-content').textContent() === source);
    await page.screenshot({ path: resolve(output, `${section}-different-font.png`) });
    // A paper/ink replacement does not affect pagination or exported content.
    const version = after.generation;
    await page.addStyleTag({ content: `#study-letter, .diary-study-page { --letter-paper: #ece4cb; color: #253953; background-color: #ece4cb; }` });
    await page.waitForTimeout(150);
    check(`${section}: paper color is outside the pagination dependency`, (await state(page)).generation === version);
    const savedAnchor = (await state(page)).bookmark.anchor;
    await page.reload(); await page.waitForLoadState('networkidle'); await settled(page, true);
    const restoredTop = await anchorTop(page, savedAnchor);
    check(`${section}: refresh with original font relocates the paragraph, independent of old page number`, restoredTop !== null && restoredTop >= 95 && restoredTop < 900, { top: restoredTop, anchor: savedAnchor });
    await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = active = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:4321/reading-samples/mobile/?section=letters&leaf=06-26&lang=en');
  await page.waitForLoadState('networkidle'); await settled(page);
  await page.locator('.mobile-leaf').nth(1).evaluate(e => e.scrollTop = 700); await page.waitForTimeout(300);
  const before = await state(page), anchor = before.bookmark.anchor, content = await page.locator('#sample-content').textContent();
  await page.addStyleTag({ content: '.mobile-page[data-kind="letters"] { font-family: Georgia, serif !important; font-size: 25px !important; line-height: 1.9 !important; }' });
  await page.waitForFunction(signature => window.__readingSamples.inspect().layoutSignature !== signature, before.layoutSignature); await settled(page);
  const top = await anchorTop(page, anchor);
  check('mobile: changing font preserves current original and source character', (await state(page)).original === '06-26' && top !== null && Math.abs(top - 44) < 5, { anchor, top });
  check('mobile: changing font keeps one complete page per original', (await state(page)).pages.length === 2 && await page.locator('#sample-content').textContent() === content);
  await page.screenshot({ path: resolve(output, 'mobile-different-font.png') });
  const savedAnchor = (await state(page)).bookmark.anchor;
  await page.reload(); await page.waitForLoadState('networkidle'); await settled(page);
  check('mobile: refresh with original font restores the semantic position', Math.abs((await anchorTop(page, savedAnchor)) - 44) < 5);
  await context.close();
  check('no runtime errors', errors.length === 0, errors);
  console.log(`Passed ${checks.length} renderer independence checks.`);
} catch (error) {
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ checks, errors }, null, 2)); await browser.close();
}
