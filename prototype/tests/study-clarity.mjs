import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('test-results/clarity'); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const checks = [], errors = [];
function check(name, pass, detail) { checks.push({ name, pass, detail }); if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`); }
try {
  for (const kind of ['paper', 'elma']) {
    for (const dpr of [1, 2]) {
      const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: dpr });
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(`http://127.0.0.1:4321/${kind}-study/`);
      await p.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
      await p.locator(kind === 'paper' ? 'button[data-study-view]' : 'button[data-diary-side="0"]').click();
      await p.waitForTimeout(150);
      const info = await p.evaluate(kind => {
        const s = (kind === 'paper' ? window.__paperStudy : window.__elmaStudy).inspect();
        const c = document.querySelector('canvas');
        return { texture: s.texture || s.layouts[s.active].texture, buffer: [c.width, c.height], targetWidth: 800 * (s.cameraZoom || s.cameraScale) * devicePixelRatio, glError: c.getContext('webgl2').getError(), inactive: s.layouts?.[1 - s.active].texture };
      }, kind);
      check(`${kind} DPR${dpr} framebuffer matches physical pixels`, info.buffer[0] === 1440 * dpr && info.buffer[1] === 1000 * dpr, info);
      check(`${kind} DPR${dpr} texture covers enlarged text`, info.texture.width >= info.targetWidth, info);
      check(`${kind} DPR${dpr} texture within limit`, Math.max(info.texture.width, info.texture.height) <= 4096);
      check(`${kind} DPR${dpr} no WebGL upload errors`, info.glError === 0);
      if (kind === 'elma') check(`Elma DPR${dpr} inactive leaf uses less memory`, info.inactive.width < info.texture.width);
      await p.screenshot({ path: resolve(output, `${kind}-after-${dpr}.png`) });
      await p.close();
    }
  }
  const large = await browser.newPage({ viewport: { width: 3200, height: 1800 }, deviceScaleFactor: 2 });
  await large.goto('http://127.0.0.1:4321/paper-study/');
  await large.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  const pixels = await large.locator('canvas').evaluate(c => c.width * c.height);
  check('large viewport respects 8M framebuffer budget', pixels <= 8_388_608, pixels);
  check('no page errors', errors.length === 0, errors);
  await large.close();
  console.log(JSON.stringify({ passed: checks.length, errors, output }));
} finally { await writeFile(resolve(output, 'report.json'), JSON.stringify({ checks, errors }, null, 2)); await browser.close(); }
