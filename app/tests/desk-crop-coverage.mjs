import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const base = (process.env.SITE_URL || 'http://127.0.0.1:4322/elma-emy').replace(/\/$/, '');
const out = process.env.TEST_OUTPUT || 'test-results/desk-crop-complete/coverage';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const results = [], visuals = [];
const sceneReady = page => page.waitForFunction(() => window.__site?.inspect().scene?.prints > 0);
const desk = page => page.evaluate(async () => {
  const loaded = await window.__siteDesk.ready();
  await document.fonts.ready;
  return { variant: loaded.variant, url: loaded.image.src, width: loaded.image.naturalWidth, height: loaded.image.naturalHeight,
    css: getComputedStyle(document.body).backgroundImage, size: getComputedStyle(document.body).backgroundSize,
    x: parseFloat(getComputedStyle(document.body).backgroundPositionX), underlay: document.documentElement.dataset.deskUnderlay };
});
async function check(name, fn) { await fn(); results.push(name); console.log('PASS ' + name); }

try {
  const matrix = [
    [360,800,3,true,'tiles'], [390,844,3,true,'tiles'], [430,932,3,true,'tiles'],
    [800,360,3,true,'mobile'], [844,390,3,true,'mobile'], [932,430,3,true,'mobile'],
    [760,760,2,true,'portrait'], [768,1024,2,true,'tiles'], [1024,768,2,true,'tiles'],
    [760,390,2,true,'mobile'], [761,390,2,true,'tiles'],
    [1280,850,1,false,'landscape'], [1440,960,2,false,'landscape'], [1920,1080,1,false,'landscape'],
    [2560,1080,1,false,'mobile'], [900,1200,1,false,'tiles'], [800,800,2,false,'tiles'],
    [320,1600,3,true,'tiles'], [3840,1080,1,false,'tiles'],
  ];
  for (const [width,height,dpr,touch,expected] of matrix) await check(`coverage ${width}x${height}@${dpr}, touch=${touch}: ${expected}`, async () => {
    const context = await browser.newContext({ viewport: { width,height }, deviceScaleFactor: dpr, hasTouch: touch });
    const page = await context.newPage();
    await page.route('**/*.js', r => r.abort());
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    const state = await desk(page);
    assert.equal(state.variant.id, expected);
    assert(state.css.includes(new URL(state.url).pathname));
    const [paintWidth,paintHeight] = state.size.split(',')[0].trim().split(/\s+/).map(parseFloat);
    // The extreme panorama exceeds even the original physical table. It must
    // retain the original full asset rather than stretch a crop to invent wood.
    if (width / height <= 3) {
      assert(paintWidth >= width && paintHeight >= height, JSON.stringify(state));
      assert(state.x <= .5 && state.x + paintWidth >= width - .5, JSON.stringify(state));
    } else assert(paintWidth <= width);
    if(width/height<=3)assert.equal(state.underlay, 'false');
    await context.close();
  });

  for (const [width,height] of [[360,800],[390,844],[430,932]]) await check(`rotation and address-bar resize reuse tile requests: ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width,height }, deviceScaleFactor: 3, hasTouch: true });
    const page = await context.newPage(), requests = [], errors = [];
    page.on('request', r => { if (r.url().includes('/desk-tiles/') || /\/desk(?:-[\w]+)?\.(?:avif|webp)$/.test(r.url())) requests.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/'); await sceneReady(page);
    const initial = await desk(page);
    assert.equal(initial.variant.id, 'tiles');
    for (const [w,h] of [[width,height-96],[height,width],[height-70,width],[width,height],[width,height-64]]) {
      await page.setViewportSize({ width:w,height:h });
      const current = await desk(page);
      assert.equal(current.variant.id,'tiles'); assert.equal(current.underlay, 'false');
      await page.waitForFunction(url => window.__site.inspect().scene.deskTexture.url === url, current.url);
    }
    await page.locator('[data-site-nav="about"]').click();
    await page.waitForFunction(() => window.__site.inspect().section === 'about');
    await page.locator('[data-site-nav="photos"]').click(); await sceneReady(page);
    assert.equal((await desk(page)).variant.id,'tiles');
    assert.equal(requests.length,new Set(requests).size); assert.deepEqual(errors, []);
    await context.close();
  });

  await check('suitable active full image survives breakpoint jitter without extra downloads', async () => {
    const context = await browser.newContext({ viewport: { width:900,height:1200 } });
    const page = await context.newPage(), requests = [];
    page.on('request', r => { if (r.url().includes('/desk-tiles/') || /\/desk(?:-[\w]+)?\.(?:avif|webp)$/.test(r.url())) requests.push(r.url()); });
    await page.route('**/*.js', r => r.abort());
    await page.goto(base + '/?renderer=3d'); assert.equal((await desk(page)).variant.id, 'full');
    for (const width of [759,761,760,762,758,1440,390]) {
      await page.setViewportSize({ width,height:850 });
      assert.equal((await desk(page)).variant.id, 'full');
    }
    assert.equal(requests.length, 1); await context.close();
  });

  for (const webp of [false,true]) await check(`decode failures use shared ${webp ? 'WebP' : 'full AVIF'} fallback`, async () => {
    const context = await browser.newContext({ viewport: { width:390,height:844 }, hasTouch:true });
    const page = await context.newPage();
    await page.route('**/desk-tiles/**',r=>r.abort());
    await page.route('**/desk-mobile.avif', r => r.fulfill({ status:200, contentType:'image/avif', body:'invalid image' }));
    if (webp) await page.route('**/desk-detail.avif', r => r.fulfill({ status:200, contentType:'image/avif', body:'invalid image' }));
    await page.goto(base + '/'); await sceneReady(page);
    const state = await desk(page), expected = webp ? '/desk.webp' : '/desk-detail.avif';
    assert(state.url.endsWith(expected)); assert(state.css.includes(new URL(state.url).pathname));
    assert.equal(await page.evaluate(() => window.__site.inspect().scene.deskTexture.url), state.url);
    await page.setViewportSize({width:844,height:390}); assert.equal((await desk(page)).url, state.url);
    await context.close();
  });

  for (const [width,height,dpr] of [[390,844,3],[844,390,3],[1440,960,2]]) await check(`wood registration versus full image ${width}x${height}@${dpr}`, async () => {
    const images = [];
    for (const full of [true,false]) {
      const context = await browser.newContext({ viewport:{width,height}, deviceScaleFactor:dpr, hasTouch:width<1000 });
      const page = await context.newPage(); await page.route('**/*.js', r=>r.abort());
      await page.goto(base + '/' + (full ? '?renderer=3d' : ''), {waitUntil:'domcontentloaded'});
      await desk(page); await page.waitForFunction(()=>document.querySelector('link[data-site-styles]').media==='all');
      images.push(await page.screenshot({path:`${out}/wood-${width}-${full?'full':'crop'}.png`}));
      await context.close();
    }
    const [a,b] = await Promise.all(images.map(buffer => sharp(buffer).raw().toBuffer()));
    assert.equal(a.length,b.length);
    let sum=0,max=0,squared=0;
    for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;squared+=d*d;max=Math.max(max,d);}
    const comparison={width,height,dpr,mean:sum/a.length,max,psnr:10*Math.log10(255*255/(squared/a.length))};
    visuals.push(comparison); assert(comparison.mean<3, JSON.stringify(comparison));
  });
} finally {
  await writeFile(out + '/report.json', JSON.stringify({ browser:browser.version(),build:JSON.parse(await readFile('dist-site/build-info.json','utf8')),results,visuals },null,2));
  await browser.close();
}
