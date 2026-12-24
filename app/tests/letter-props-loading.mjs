import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = (process.env.SITE_URL || 'http://127.0.0.1:4322/elma-emy').replace(/\/$/, '');
const pathFor = id => base + '/site/letters/?entry=' + id + '&lang=zh-CN&production-decor=1';
const desk = { viewport: { width: 1920, height: 960 }, reducedMotion: 'reduce' };
const isDecor = url => /\/assets\/(?:site\/letter-(?:props|photos)|photos)\/[^/?]+\.webp$/.test(url);
const name = url => new URL(url).pathname.split('/').pop();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
async function check(options, connection, fn) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.addInitScript(c => {
      const connection = Object.assign(new EventTarget(), c);
      Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
    }, connection);
    const requests = [], originalPhotos = [], failed = [], errors = [];
    page.on('request', req => {
      if (isDecor(req.url())) requests.push(name(req.url()));
      if (/\/assets\/photos\/.+\.webp$/.test(req.url())) originalPhotos.push(req.url());
    });
    page.on('requestfailed', req => { if (isDecor(req.url())) failed.push(name(req.url())); });
    page.on('pageerror', error => errors.push(error.message));
    const ready = id => page.waitForFunction(id => {
      const state = window.__site?.inspect();
      const paper = document.querySelector('.site-dom > .site-letter:not([hidden])');
      return state?.ready === 'true' && state.reader?.entry === id && paper?.textContent?.trim().length > 10;
    }, id);
    const open = async id => { await page.goto(pathFor(id)); await ready(id); };
    const change = async id => {
      await page.locator('[data-menu-open]').click();
      await page.frameLocator('.site-story-frame').locator('a[data-entry="' + id + '"]').first().click();
      await ready(id);
    };
    const shown = key => page.waitForFunction(key => !!document.querySelector('[data-prop="' + key + '"]')?.naturalWidth, key);
    await fn({ page, open, change, shown, requests, originalPhotos, failed });
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
const fast = { effectiveType: '4g', saveData: false, downlink: 10 };

try {
  if (new URL(base).hostname === '127.0.0.1' && new URL(base).port === '4402') {
    await check(desk, {effectiveType:'3g',saveData:false,downlink:.9}, async ({page,shown})=>{
      await page.goto(base+'/site/letters/?entry=08-31-opening&lang=zh-CN');
      await shown('platinum-chartres-51');
      await shown('stone-wall-bench');
    });
    console.log('Local preview: slow internet estimate does not block local decorations');
  }
  await check(desk, fast, async ({ page, open, change, shown, requests, originalPhotos }) => {
    await open('08-31-closing');
    assert.deepEqual(requests, [], 'Paper must be ready before decor starts');
    await shown('hand-tied-bouquet');
    await shown('xiaohongshu-auntie-03');
    assert.deepEqual([...requests].sort(), ['hand-tied-bouquet.webp','xiaohongshu-auntie-03.webp']);
    const oldPhoto = page.locator('[data-prop="xiaohongshu-auntie-03"]');
    const photoBox = await oldPhoto.boundingBox(), flowerBox = await page.locator('[data-prop="hand-tied-bouquet"]').boundingBox();
    const paperBox = await page.locator('.site-dom > .site-letter:not([hidden])').boundingBox();
    assert(photoBox.x > paperBox.x + paperBox.width && flowerBox.x + flowerBox.width < paperBox.x);
    assert(await oldPhoto.evaluate(img => img.naturalWidth === 800));
    assert(await page.locator('[data-prop="hand-tied-bouquet"]').evaluate(img => img.naturalWidth >= 1200));
    const arrows=await page.locator('[data-prev], [data-next]').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
    assert(originalPhotos.some(url => url.endsWith('/photos/xiaohongshu-auntie-03.webp')));
    await change('04-20');
    assert.deepEqual(await page.locator('[data-prev], [data-next]').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})),arrows);
    assert.equal(await oldPhoto.count(), 0);
    await shown('bilibili-lokeyli-02');
    assert.deepEqual(requests.slice(2), ['bilibili-lokeyli-02.webp']);
    await change('05-06');
    await shown('dusk-building-front');
    assert(await page.locator('[data-letter-photo=dusk-building-front]').evaluate(img => img.naturalWidth === 560));
    assert(!originalPhotos.some(url => url.endsWith('/photos/dusk-building-front.webp')));
    console.log('Normal: paper first, only current letter, existing photos reused, newer photo compressed, no overlap');
  });
  await check({ ...desk, deviceScaleFactor: 2 }, fast, async ({ page, open, shown, requests, originalPhotos }) => {
    await open('05-06');
    await shown('dusk-building-front');
    const widths = await page.locator('[data-letter-photo=dusk-building-front]').evaluate(img => [img.width,img.naturalWidth]);
    assert(widths[0] > 300 && widths[1] >= 800, JSON.stringify(widths));
    assert.equal(requests.filter(x => x.startsWith('dusk-building-front')).length, 1);
    assert(originalPhotos.some(url => url.includes('/photos/dusk-building-front')));
    console.log('Dense screen: one larger photo on a fast connection');
  });
  await check({ ...desk, viewport: { width: 1280, height: 720 } }, fast, async ({ page, open, shown }) => {
    await open('08-31-closing');
    await shown('hand-tied-bouquet');
    const flower=await page.locator('[data-prop="hand-tied-bouquet"]').boundingBox();
    const paper=await page.locator('.site-dom > .site-letter:not([hidden])').boundingBox();
    assert(flower.width>400 && flower.x+flower.width <= paper.x);
    console.log('Narrow desktop: bouquet fits while keeping the letter fully readable');
  });
  await check({ ...desk, deviceScaleFactor: 2 }, fast, async ({ page, open, shown, requests }) => {
    await open('08-31-closing');
    await shown('hand-tied-bouquet');
    assert(await page.locator('[data-prop="hand-tied-bouquet"]').evaluate(img=>img.naturalWidth>=1500));
    assert.equal(requests.filter(x=>x.startsWith('hand-tied-bouquet')).length,1);
    console.log('Dense screen: one high-resolution bouquet, no duplicate fetch');
  });
  // Real Chromium on a normal connection had an estimate of 1.35 Mbps; the
  // previous hard cutoff made every prop disappear. Moderate/unknown speed must
  // attempt compact assets, independent of the estimated downlink.
  for (const connection of [{ ...fast, downlink:1.35 }, { ...fast, effectiveType:'3g', downlink:.9 }]) {
    await check({ ...desk, viewport:{width:1440,height:960} }, connection, async ({page,open,shown})=>{
      await open('05-06'); await shown('pilot-tsuki-yo');
      await page.locator('[data-menu-open]').click();
      await page.frameLocator('.site-story-frame').locator('#story-close').waitFor();
      assert.equal(await page.locator('[data-prop="pilot-tsuki-yo"]').count(),1);
      await page.frameLocator('.site-story-frame').locator('#story-close').click();
      await page.waitForFunction(()=>!document.querySelector('.site-menu').open);
      assert.equal(await page.locator('[data-prop="pilot-tsuki-yo"]').count(),1);
    });
  }
  console.log('Moderate network estimates: decorations load and remain beneath the directory');
  for (const connection of [{ ...fast, saveData: true }, { ...fast, effectiveType: '2g', downlink: .15 }]) {
    await check(desk, connection, async ({ page, open, requests }) => {
      await open('08-31-closing');
      await page.waitForTimeout(600);
      assert.deepEqual(requests, []);
      assert.equal(await page.locator('#letter-desk-props').count(), 0);
    });
  }
  console.log('Save-Data and 2g: no decoration requests');
  await check({ ...desk, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, fast,
    async ({ page, open, requests }) => {
      await open('08-31-closing');
      await page.waitForTimeout(600);
      assert.deepEqual(requests, []);
    });
  console.log('Mobile: no decoration requests');
  await check(desk, {}, async ({ page, open, shown, requests, failed }) => {
    await page.route('**/letter-props/hand-tied-bouquet.webp', async route => {
      await wait(9000);
      await route.continue().catch(() => {});
    });
    await open('08-31-closing');
    await shown('xiaohongshu-auntie-03');
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(x => x.name.endsWith('/hand-tied-bouquet.webp')),
      undefined, { timeout: 8500 }).catch(() => {});
    await page.waitForTimeout(850);
    assert(requests.includes('hand-tied-bouquet.webp'));
    assert(failed.includes('hand-tied-bouquet.webp'), 'Slow decoration was not abandoned');
    assert.equal(await page.locator('[data-prop="hand-tied-bouquet"]').count(), 0);
    assert(await page.locator('.site-dom > .site-letter:not([hidden])').isVisible());
  });
  console.log('Unknown connection + delayed response: aborts; leaves paper and fast decoration visible');
  await check(desk, fast, async ({ page, open, change, shown, requests, failed }) => {
    await page.route('**/photos/xiaohongshu-auntie-03.webp', async route => {
      await wait(1500);
      await route.continue().catch(() => {});
    });
    await open('08-31-closing');
    await shown('hand-tied-bouquet');
    assert(requests.includes('xiaohongshu-auntie-03.webp'));
    await change('04-20');

    await shown('bilibili-lokeyli-02');
    await page.waitForTimeout(1500);
    assert(failed.includes('xiaohongshu-auntie-03.webp'));
    assert.equal(await page.locator('[data-prop="xiaohongshu-auntie-03"]').count(), 0);
  });
  console.log('Changing letter aborts in-flight decoration; old photo cannot appear on new letter');
  await check({...desk,reducedMotion:'no-preference'},fast,async ({page,open,change,shown})=>{
    await open('05-06');await shown('pilot-tsuki-yo');
    assert.equal(await page.locator('[data-prop=pilot-tsuki-yo]').evaluate(e=>getComputedStyle(e).animationName),'site-letter-prop-in');
    await shown('dusk-building-front');
    for (const [key,sign] of [['pilot-tsuki-yo',-1],['dusk-building-front',1]]) {
      const motion = await page.locator('[data-prop="'+key+'"]').evaluate(e=>{
        const a=e.getAnimations().find(a=>a.animationName==='site-letter-prop-in');
        a.pause();
        const read=t=>{
          a.currentTime=t;
          const css=getComputedStyle(e);
          const [x,y]=css.translate.split(' ').map(v=>parseFloat(v)||0);
          return {x,y:y||0, opacity:Number(css.opacity),rotation:css.transform};
        };
        const start=read(0), middle=read(160), end=read(420);
        a.play();
        return {start,middle,end};
      });
      assert.equal(motion.start.x,sign*24);
      assert.equal(motion.start.y,-sign*18);
      assert(motion.middle.x*sign>0 && motion.middle.x*sign<24);
      assert(motion.middle.y*(-sign)>0 && motion.middle.y*(-sign)<18);
      assert(motion.middle.opacity>0 && motion.middle.opacity<1);
      assert.equal(motion.end.x,0);
      assert.equal(motion.end.y,0);
      assert.equal(motion.end.opacity,1);
      assert.equal(motion.start.rotation,motion.end.rotation);
    }
    await page.evaluate(()=>{
      window.__propFades=[];
      const o=new MutationObserver(()=>{
        const e=document.querySelector('.site-letter-prop-leaving');
        if(e)window.__propFades.push({anim:getComputedStyle(e).animationName,active:e.hasAttribute('data-prop')});
      });
      o.observe(document.body,{subtree:true,attributes:true,childList:true});
    });
    await change('04-20');await page.waitForTimeout(340);
    assert(await page.evaluate(()=>window.__propFades.some(f=>f.anim==='site-letter-prop-out'&&!f.active)));
    assert.equal(await page.locator('.site-letter-prop-leaving').count(),0);
    console.log('Transitions: slide diagonally inward from each side while fading, preserve photo rotation; outgoing decorations lose their active identity, then are removed');
  });
  await check(desk,fast,async ({page,open,shown})=>{
    await open('05-06');await shown('pilot-tsuki-yo');
    assert.equal(await page.locator('[data-prop=pilot-tsuki-yo]').evaluate(e=>getComputedStyle(e).animationName),'none');
    console.log('Reduced-motion: decoration transitions are disabled');
  });
} finally { await browser.close(); }

