import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, readdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

// A production-like local server: gzip text, preserve already compressed assets.
// Each sample launches a fresh browser, disables its cache and uses a fixed RNG
// so image/clip selection does not obscure comparisons between runs.
const root = resolve(process.env.STARTUP_ROOT || 'dist-site');
const out = process.env.TEST_OUTPUT || 'test-results/cold-start';
const repeats = Number(process.env.PROFILE_RUNS || 5);
const experiment = process.env.PROFILE_EXPERIMENT || 'baseline';
const sceneFile = (await readdir(resolve(root, '_astro'))).find(name => /^site-scene\..*\.js$/.test(name));
await mkdir(out, { recursive: true });
const files = new Map();
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/elma-emy/')) { res.writeHead(404).end(); return; }
    const path = url.pathname.slice('/elma-emy'.length);
    const file = resolve(root, '.' + decodeURIComponent(path) + (path.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    let entry = files.get(file);
    if (!entry) {
      const ext = extname(file);
      let raw = await readFile(file);
      if (ext === '.html' && (experiment === 'early-assets' || experiment === 'early-module')) {
        const hints = `<link rel="modulepreload" href="/elma-emy/_astro/${sceneFile}">` + (experiment === 'early-assets' ?
          ['photo-environment.exr', 'photo-sun.exr', 'paper-light.exr'].map(name => `<link rel="preload" as="fetch" crossorigin="anonymous" href="/elma-emy/assets/site/sunlit/${name}">`).join('') +
          '<link rel="preload" as="image" crossorigin="anonymous" href="/elma-emy/assets/site/display-lut.png">' : '');
        raw = Buffer.from(raw.toString().replace('</head>', hints + '</head>'));
      }
      const compressed = /\.(html|js|css|json|svg)$/.test(file);
      entry = { body: compressed ? gzipSync(raw) : raw, compressed, type: ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.webp': 'image/webp', '.png': 'image/png' })[ext] || 'application/octet-stream' };
      files.set(file, entry);
    }
    res.setHeader('Content-Type', entry.type);
    if (entry.compressed) res.setHeader('Content-Encoding', 'gzip');
    res.end(entry.body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(4337, '127.0.0.1', r));
const profiles = [
  { name: 'desktop-local', width: 1440, height: 960, dpr: 1, cpu: 1 },
  { name: 'desktop-network', width: 1440, height: 960, dpr: 1, cpu: 1, mbps: 10, latency: 40 },
  { name: 'mobile-network', width: 390, height: 844, dpr: 3, cpu: 1, mbps: 4, latency: 80 },
  { name: 'mobile-cpu4', width: 390, height: 844, dpr: 3, cpu: 4, mbps: 4, latency: 80 },
].filter(p => !process.env.PROFILE_FILTER || p.name === process.env.PROFILE_FILTER);
for (const profile of profiles) { if (profile.mbps) { profile.mbps = Number(process.env.PROFILE_MBPS || profile.mbps); profile.latency = Number(process.env.PROFILE_LATENCY || profile.latency); } }
const samples = [];
try {
  for (const profile of profiles) for (let run = 0; run < repeats; run++) {
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: profile.dpr });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      if (profile.mbps) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.latency, downloadThroughput: profile.mbps * 1e6 / 8, uploadThroughput: profile.mbps * 1e6 / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
      await page.addInitScript(({ glProbe, entranceProbe }) => {
        let seed = 12345;
        Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
        window.__profile = { longTasks: [], lcp: [] };
        if (entranceProbe) window.addEventListener('site-photo-started', () => {
          window.__frameClock = { time: performance.now() };
          performance.now = () => window.__frameClock.time;
        }, { once: true });
        if (glProbe) {
          window.__profile.glCalls = [];
          let phase = 'bootstrap';
          const mark = performance.mark.bind(performance);
          performance.mark = (name, ...args) => { phase = name; return mark(name, ...args); };
          const names = ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getUniformLocation', 'getAttribLocation', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap', 'bufferData', 'renderbufferStorage', 'renderbufferStorageMultisample', 'checkFramebufferStatus', 'drawElements', 'drawArrays', 'clear'];
          for (const name of names) {
            const original = WebGL2RenderingContext.prototype[name];
            WebGL2RenderingContext.prototype[name] = function(...args) {
              const start = performance.now();
              const result = original.apply(this, args);
              const duration = performance.now() - start;
              if (window.__profile.glCalls.length < 10000) window.__profile.glCalls.push({ name, phase, start, duration, parameter: name === 'getProgramParameter' || name === 'getShaderParameter' ? args[1] : undefined });
              return result;
            };
          }
        }
        new PerformanceObserver(list => window.__profile.longTasks.push(...list.getEntries().map(e => ({ start: e.startTime, duration: e.duration })))).observe({ type: 'longtask', buffered: true });
        new PerformanceObserver(list => window.__profile.lcp.push(...list.getEntries().map(e => ({ start: e.startTime, size: e.size, url: e.url })))).observe({ type: 'largest-contentful-paint', buffered: true });
        document.addEventListener('DOMContentLoaded', () => {
          window.__siteDesk?.subscribe(() => { if (!performance.getEntriesByName('profile:desk-decoded').length) performance.mark('profile:desk-decoded'); });
          const observer = new MutationObserver(() => {
            if (!document.querySelector('[data-photo-reset]')?.disabled && !performance.getEntriesByName('profile:reset-enabled').length) performance.mark('profile:reset-enabled');
          });
          observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
        }, { once: true });
        window.addEventListener('site-photo-started', () => performance.mark('profile:photo-started'), { once: true });
      }, { glProbe: process.env.PROFILE_GL === '1', entranceProbe: process.env.PROFILE_ENTRANCE === '1' });
      const query = new URLSearchParams(process.env.PROFILE_QUERY || '');
      if (process.env.PROFILE_ENTRANCE === '1') query.set('photoContacts', '');
      await page.goto('http://127.0.0.1:4337/elma-emy/' + (query.size ? '?' + query : ''), { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => performance.getEntriesByName('photo:first-render-end').length > 0, null, { timeout: 60000 });
      await page.waitForTimeout(200);
      if (process.env.PROFILE_ENTRANCE === '1') {
        const frames = [];
        let previous = 0;
        for (const elapsed of [0, 16, 32, 64, 100, 150, 200, 300, 500, 800]) {
          await page.evaluate(delta => { window.__frameClock.time += delta; }, elapsed - previous);
          previous = elapsed;
          await page.waitForTimeout(60);
          frames.push({ elapsed, state: await page.evaluate(() => window.__site.inspect()) });
          await page.screenshot({ path: `${out}/${profile.name}-frame-${elapsed}.png` });
        }
        await writeFile(`${out}/${profile.name}-frames.json`, JSON.stringify(frames, null, 2));
      }
      const result = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const marks = Object.fromEntries([...new Set(performance.getEntriesByType('mark').map(e => e.name))].map(name => [name, performance.getEntriesByName(name)[0].startTime]));
        return {
          navigation: { ttfb: nav.responseStart, htmlEnd: nav.responseEnd, domReady: nav.domContentLoadedEventEnd },
          paints: Object.fromEntries(performance.getEntriesByType('paint').map(e => [e.name, e.startTime])), marks,
          resources: performance.getEntriesByType('resource').filter(e => !e.name.startsWith('data:')).map(e => ({ url: new URL(e.name).pathname, initiator: e.initiatorType, start: e.startTime, end: e.responseEnd, duration: e.duration, transferred: e.transferSize, encoded: e.encodedBodySize, decoded: e.decodedBodySize })),
          ...window.__profile,
          selection: { photo: window.__photoStartup.pose.photo, clip: window.__photoStartup.pose.clip, source: window.__photoStartup.source },
          renderer: { vendor: (() => { const gl = document.querySelector('canvas').getContext('webgl2'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })() },
        };
      });
      if (run === 0) {
        if (process.env.PROFILE_SETTLED === '1') {
          await page.evaluate(() => window.__siteDesk.ready());
          await page.waitForFunction(() => window.__site?.inspect().scene?.photoPoses[0]?.progress === 1);
          await page.waitForTimeout(500);
        }
        await page.screenshot({ path: `${out}/${profile.name}.png` });
      }
      samples.push({ profile, run, errors, ...result });
      console.log(JSON.stringify({ profile: profile.name, run, fcp: result.paints['first-contentful-paint'], desk: result.marks['profile:desk-decoded'], firstPhoto: result.marks['photo:first-render-end'], errors }));
    } finally { await browser.close(); }
  }
} finally {
  await new Promise(r => server.close(r));
  const median = values => { const sorted = values.filter(Number.isFinite).sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };
  const summary = profiles.map(profile => {
    const runs = samples.filter(s => s.profile.name === profile.name);
    return { profile, n: runs.length, median: Object.fromEntries(['fcp', 'desk', 'sceneEnter', 'webgl', 'baseReady', 'lightingReady', 'pmremReady', 'resetEnabled', 'printReady', 'firstRenderStart', 'firstRenderEnd'].map(key => {
      const mark = { desk: 'profile:desk-decoded', sceneEnter: 'photo:scene-enter', webgl: 'photo:webgl-ready', baseReady: 'photo:base-assets-ready', lightingReady: 'photo:lighting-loaded', pmremReady: 'photo:pmrem-ready', resetEnabled: 'profile:reset-enabled', printReady: 'photo:print-ready', firstRenderStart: 'photo:first-render-start', firstRenderEnd: 'photo:first-render-end' }[key];
      return [key, median(runs.map(s => key === 'fcp' ? s.paints['first-contentful-paint'] : s.marks[mark]))];
    })) };
  });
  const build = JSON.parse(await readFile(resolve(root, 'build-info.json'), 'utf8'));
  await writeFile(`${out}/report.json`, JSON.stringify({ measuredAt: new Date().toISOString(), experiment, build, conditions: 'Fresh Edge process/context each sample, cache disabled, gzip text on localhost; network/CPU simulated via CDP. Fixed random seed. Browser/GPU OS caches are not flushed; not a real handset or public CDN measurement.', summary, samples }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}
