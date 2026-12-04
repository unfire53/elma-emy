import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { PerspectiveCamera, Matrix4, Vector4 } from 'three';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve(process.env.STARTUP_ROOT || 'dist-site');
const out = process.env.TEST_OUTPUT || 'test-results/photo-entrance/validation';
await mkdir(out, { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (!path.startsWith('/elma-emy/')) { res.writeHead(404).end(); return; }
    const file = resolve(root, '.' + path.slice('/elma-emy'.length) + (path.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.avif': 'image/avif', '.webp': 'image/webp', '.svg': 'image/svg+xml' })[extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(4345, '127.0.0.1', r));

// Clip actual deformed triangles in homogeneous coordinates, including the
// near plane. Projected vertex bounds alone miss surfaces spanning the screen.
function coverage(state, aspect) {
  const camera = new PerspectiveCamera(22, aspect, .01, 12);
  camera.position.fromArray(state.camera);
  camera.lookAt(state.camera[0], state.camera[1], 0); camera.updateMatrixWorld();
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const geometry = state.photoGeometry[0];
  const vertices = geometry.vertices.map(v => new Vector4(...v, 1).applyMatrix4(matrix));
  const planes = [v=>v.w+v.x, v=>v.w-v.x, v=>v.w+v.y, v=>v.w-v.y, v=>v.w+v.z, v=>v.w-v.z];
  let area = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < geometry.indices.length; i += 3) {
    let polygon = geometry.indices.slice(i, i + 3).map(index => vertices[index]);
    for (const distance of planes) {
      const clipped = [];
      for (let j = 0; j < polygon.length; j++) {
        const a = polygon[j], b = polygon[(j + 1) % polygon.length], da = distance(a), db = distance(b);
        if (da >= 0) clipped.push(a);
        if ((da >= 0) !== (db >= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
      }
      polygon = clipped;
    }
    const points = polygon.map(v => ({ x: v.x / v.w, y: v.y / v.w }));
    let triangleArea = 0;
    for (let j = 0; j < points.length; j++) {
      const a = points[j], b = points[(j + 1) % points.length];
      triangleArea += a.x * b.y - b.x * a.y;
      minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
    }
    area += Math.abs(triangleArea) / 2;
  }
  return { fraction: area / 4, minX, maxX, minY, maxY };
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const results = [];
try {
  const cases = [
    ...[0,1,2,4,5,6,7,8].map((clip, i) => ({ width: 1440, height: 960, dpr: 1, clip, slot: i % 2 ? 1 : 9, photo: i % 2 ? 17 : 0 })),
    ...[0,1,2,4,5,6,7,8].map((clip, i) => ({ width: 1920, height: 1080, dpr: 1, clip, slot: i % 2 ? 4 : 14, photo: i % 2 ? 0 : 17 })),
    ...[0,2,5,8].map(clip => ({ width: 2560, height: 1080, dpr: 1, clip, slot: 0, photo: 17 })),
    ...[0,2,5,8].map(clip => ({ width: 1440, height: 960, dpr: 2, clip, slot: 1, photo: 0 })),
  ];
  for (const [index, config] of cases.entries()) {
    const context = await browser.newContext({ viewport: { width: config.width, height: config.height }, deviceScaleFactor: config.dpr });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(config => {
      let seed = 12345;
      Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
      let startup;
      Object.defineProperty(window, '__photoStartup', {
        get: () => startup,
        set(data) {
          data.pose.clip = config.clip; data.pose.slot = config.slot; data.pose.photo = config.photo;
          data.source = innerWidth > 760 && devicePixelRatio > 1.5 ? data.photos[config.photo].highSrc : data.photos[config.photo].src;
          startup = data;
        },
      });
      window.addEventListener('site-photo-started', () => {
        window.__entranceClock = { start: performance.now(), offset: 0 };
        performance.now = () => window.__entranceClock.start + window.__entranceClock.offset;
      }, { once: true });
    }, config);
    await page.goto('http://127.0.0.1:4345/elma-emy/?photoContacts', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => performance.getEntriesByName('photo:first-render-end').length > 0);
    let first;
    const frames = [];
    for (let elapsed = 0; elapsed <= 800; elapsed += 16) {
      const state = await page.evaluate(async elapsed => {
        window.__entranceClock.offset = elapsed;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        return window.__site.inspect().scene;
      }, elapsed);
      const visible = coverage(state, config.width / config.height);
      frames.push({ elapsed, visible, pose: state.photoPoses[0] });
      if (visible.fraction > .000001) {
        first = { elapsed, visible, pose: state.photoPoses[0] };
        await page.screenshot({ path: `${out}/case-${index}-entry.png` });
        break;
      }
    }
    assert(first, `No entry within 800ms: ${JSON.stringify(config)}`);
    const touchesEdge = first.visible.minX <= -.999 || first.visible.maxX >= .999 || first.visible.minY <= -.999 || first.visible.maxY >= .999;
    assert(touchesEdge, `Photo spawned inside the viewport: ${JSON.stringify({ config, first })}`);
    assert(first.visible.fraction < .12, `Photo suddenly filled the viewport: ${JSON.stringify({ config, first })}`);
    assert.deepEqual(errors, []);
    results.push({ config, first, frames });
    console.log(`PASS continuous edge entry ${index}: ${config.width}x${config.height}@${config.dpr}, clip ${config.clip}, slot ${config.slot}, visible ${(first.visible.fraction * 100).toFixed(3)}%`);
    await context.close();
  }
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify({ build: JSON.parse(await readFile(resolve(root, 'build-info.json'), 'utf8')), results }, null, 2));
  await browser.close(); await new Promise(r => server.close(r));
}
