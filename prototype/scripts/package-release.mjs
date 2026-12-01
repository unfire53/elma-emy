import { cp, mkdir, readFile, writeFile, readdir, stat, rm } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import sharp from 'sharp';

// Run after astro build. Source assets and historical studies remain untouched.
const root = resolve(import.meta.dirname, '..');
const input = resolve(root, 'dist'), output = resolve(root, 'dist-site');
const base = (process.env.PAGES_BASE || '/').replace(/\/$/, '');
assert(!base || /^\/[A-Za-z0-9._-]+$/.test(base), 'PAGES_BASE must be / or /repository-name/');
assert.equal(output, root + sep + 'dist-site');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
async function copy(path) {
  const target = join(output, path);
  await mkdir(resolve(target, '..'), { recursive: true });
  await cp(join(input, path), target, { recursive: true });
}
for (const path of ['index.html', 'site', 'api/reading', 'assets/site']) await copy(path);

// Follow the production HTML/CSS/JS dependency graph, including lazy scene imports.
const bundles = new Set();
async function visit(path) {
  if (bundles.has(path)) return;
  bundles.add(path); await copy(path);
  const text = await readFile(join(input, path), 'utf8');
  for (const match of text.matchAll(/["'`](?:\/?_astro\/|\.\/)([^"'`]+\.(?:js|css))["'`]/g))
    await visit('_astro/' + match[1]);
}
for (const path of ['index.html', 'site/index.html', 'site/letters/index.html', 'site/elma/index.html', 'site/about/index.html']) {
  const html = await readFile(join(input, path), 'utf8');
  for (const match of html.matchAll(/(?:src|href)="[^"?]*?\/(\_astro\/[^"?]+)"/g)) await visit(match[1]);
}

// Original scans are only downloaded when the reader opens the scan dialog.
for (const name of await readdir(join(input, 'assets/reading-samples')))
  if (name.endsWith('.webp')) await copy('assets/reading-samples/' + name);
for (const name of ['grain.webp', 'illumination.webp']) await copy('assets/study/mobile-washi-mid3/' + name);

const manifest = JSON.parse(await readFile(join(input, 'assets/photos-study/manifest.json'), 'utf8'));
await mkdir(join(output, 'assets/photos'), { recursive: true });
for (const photo of manifest) {
  const source = join(input, photo.src.replace(/^\//, ''));
  for (const [suffix, width, quality] of [['', 1600, 85], ['-2x', 2560, 90]]) {
    await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality, effort: 6 })
      .toFile(join(output, `assets/photos/${photo.id}${suffix}.webp`));
  }
  photo.src = `${base}/assets/photos/${photo.id}.webp`;
  photo.highSrc = `${base}/assets/photos/${photo.id}-2x.webp`;
  // Keep author/source attribution; omit machine-specific authoring paths.
  delete photo.sourceProject;
}
await mkdir(join(output, 'assets/photos-study'), { recursive: true });
await writeFile(join(output, 'assets/photos-study/manifest.json'), JSON.stringify(manifest));
const motion = await readFile(join(input, 'assets/photos-study/fall-classic.bin'));
const compressed = gzipSync(motion, { level: 9 });
assert.deepEqual(gunzipSync(compressed), motion);
await writeFile(join(output, 'assets/photos-study/fall-classic.bin.gz'), compressed);
const metadata = JSON.parse(await readFile(join(input, 'assets/photos-study/fall-classic.json'), 'utf8'));
metadata.binaryGzip = true;
await writeFile(join(output, 'assets/photos-study/fall-classic.json'), JSON.stringify(metadata));
await writeFile(join(output, '.nojekyll'), '');
async function measure(dir) {
  let bytes = 0, files = 0;
  for (const name of await readdir(dir)) {
    const path = join(dir, name), info = await stat(path);
    if (info.isDirectory()) { const child = await measure(path); bytes += child.bytes; files += child.files; }
    else { bytes += info.size; files++; }
  }
  return { bytes, files };
}
console.log(JSON.stringify({ full: await measure(input), release: await measure(output), bundles: bundles.size }, null, 2));
