import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Buffer } from 'node:buffer';

// Authoring only: use the same stock and room/display transform as the desktop.
// Phones receive a restrained fiber tile and one non-repeating low-frequency
// paper/illumination layer, never Three.js or the source material channels.
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const output = resolve('public/assets/study');
const width = 960, sheetHeight = 1344, extendedHeight = 2078;
const coverage = { width: .084, height: .084 * 1201 / 2048 };
const tileHeight = Math.round(width * coverage.height / coverage.width);
const ivory = [250, 248, 241];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base + '/mobile-study/');
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => document.documentElement.dataset.mobileReady === 'true');
  const images = await page.evaluate(async ({ width, sheetHeight, coverage, tileHeight }) => {
    // Authoring imports are served by Vite and never enter the mobile bundle.
    const T = await import('/node_modules/three/build/three.module.js');
    const { createReadingLight } = await import('/src/scripts/reading-light.ts');
    const { loadWritingStock, createWritingMaterial, createWritingSheet } = await import('/src/scripts/writing-paper.ts');
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    // The cut edge can fall inside a pixel. Never bake black clear-color AA
    // into a paper background that will be displayed edge to edge on a phone.
    renderer.setClearColor('#faf8f1', 1);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.NoToneMapping;
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-.105, .105, .147, -.147, .01, 3);
    camera.position.z = 1;
    const lighting = await createReadingLight(renderer, scene, .21);
    const tileStock = await loadWritingStock(renderer, coverage.width, coverage.height);
    const fullStock = await loadWritingStock(renderer, .21, .294);
    const tileMaterial = createWritingMaterial(tileStock);
    const fullMaterial = createWritingMaterial(fullStock);
    const topOrigin = geometry => {
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      return geometry;
    };
    const paper = new T.Mesh(topOrigin(new T.PlaneGeometry(coverage.width, coverage.height)), tileMaterial);
    scene.add(paper);
    lighting.apply(tileMaterial, false, true);
    lighting.apply(fullMaterial, false, true);
    camera.left = -coverage.width / 2; camera.right = coverage.width / 2;
    camera.top = coverage.height / 2; camera.bottom = -coverage.height / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(width, tileHeight, false);
    renderer.render(scene, camera);
    const grain = renderer.domElement.toDataURL('image/png').split(',')[1];

    paper.geometry.dispose();
    const fullSheet = createWritingSheet();
    fullSheet.back.dispose(); fullSheet.edge.dispose();
    paper.geometry = topOrigin(fullSheet.front);
    paper.material = fullMaterial;
    camera.left = -.105; camera.right = .105;
    camera.top = .147; camera.bottom = -.147;
    camera.updateProjectionMatrix();
    renderer.setSize(width, sheetHeight, false);
    renderer.render(scene, camera);
    const sunlight = renderer.domElement.toDataURL('image/png').split(',')[1];
    const glError = renderer.getContext().getError();
    lighting.dispose(); tileMaterial.dispose(); fullMaterial.dispose();
    tileStock.dispose(); fullStock.dispose(); paper.geometry.dispose(); renderer.dispose();
    return { grain, sunlight, glError };
  }, { width, sheetHeight, coverage, tileHeight });
  if (errors.length || images.glError) throw new Error(JSON.stringify({ errors, glError: images.glError }));

  const tile = Buffer.from(images.grain, 'base64');
  const { data: grain, info } = await sharp(tile).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const smooth = await sharp(tile).removeAlpha().blur(16).raw().toBuffer();
  // Keep only local fiber contrast; broad formation and illumination are baked
  // once over the sheet below. A 1x residual avoids the former 3.5x embossing.
  for (let i = 0; i < grain.length; i++) grain[i] = Math.max(0, Math.min(255,
    Math.round(ivory[i % 3] + grain[i] - smooth[i])));
  const texture = await sharp(grain, { raw: info }).webp({ quality: 97 }).toBuffer();
  await writeFile(resolve(output, 'mobile-paper-grain.webp'), texture);

  const { data: illumination } = await sharp(Buffer.from(images.sunlight, 'base64'))
    .removeAlpha().blur(8).raw().toBuffer({ resolveWithObject: true });
  const rgb = Buffer.alloc(width * extendedHeight * 3);
  const clamp = value => Math.max(0, Math.min(255, Math.round(value)));
  const tail = [0, 0, 0];
  // A page of arbitrary text length cannot stretch or repeat a photographed
  // daylight pattern. Continue its last broad illumination into a uniform field.
  for (let y = sheetHeight - 64; y < sheetHeight; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) tail[c] += illumination[(y * width + x) * 3 + c] / (width * 64);
    }
  }
  const tailFactor = tail.map((value, c) => clamp(value * 255 / ivory[c]));
  const smoothstep = t => t * t * (3 - 2 * t);
  let clippedSamples = 0;
  for (let y = 0; y < extendedHeight; y++) {
    const blend = smoothstep(Math.max(0, (y - sheetHeight + 64) / (extendedHeight - sheetHeight + 64)));
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        const sample = illumination[(Math.min(y, sheetHeight - 1) * width + x) * 3 + c];
        const factor = sample * 255 / ivory[c];
        if (y < sheetHeight && factor > 255) clippedSamples++;
        const light = clamp(factor);
        rgb[(y * width + x) * 3 + c] = clamp(light * (1 - blend) + tailFactor[c] * blend);
      }
    }
  }
  const sunlight = await sharp(rgb, { raw: { width, height: extendedHeight, channels: 3 } }).webp({ quality: 97 }).toBuffer();
  await writeFile(resolve(output, 'mobile-paper-sunlight.webp'), sunlight);
  // Keep pages longer than the image continuous with its final uniform row.
  const stylesheet = resolve('src/styles/mobile-study.css');
  const css = await readFile(stylesheet, 'utf8');
  await writeFile(stylesheet, css.replace(/--paper-light-tail:\s*rgb\([^)]*\);/,
    `--paper-light-tail: rgb(${tailFactor.join(', ')});`));
  console.log(JSON.stringify({ grain: { width, height: tileHeight, bytes: texture.length },
    sunlight: { width, height: extendedHeight, bytes: sunlight.length }, tailFactor,
    clippedFraction: clippedSamples / (width * sheetHeight * 3),
    cssTile: { width: 320, height: 320 * coverage.height / coverage.width },
    errors, glError: images.glError }));
} finally { await browser.close(); }
