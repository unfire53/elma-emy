import { cp, mkdir, readFile, writeFile, readdir, stat, rm } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve(import.meta.dirname, '..');
const input = join(root, 'dist'), output = join(root, 'dist-site');
const base = (process.env.PAGES_BASE || '/').replace(/\/$/, '');
assert(!base || /^\/[A-Za-z0-9._-]+$/.test(base), 'PAGES_BASE must be / or /repository-name/');
assert.equal(output, root + sep + 'dist-site');
await mkdir(output, { recursive: true });
// Keep the directory itself: a Windows preview may use it as its cwd.
for (const name of await readdir(output)) await rm(join(output, name), { recursive: true, force: true });
async function copy(path) {
  const target = join(output, path);
  await mkdir(resolve(target, '..'), { recursive: true });
  await cp(join(input, path), target, { recursive: true });
}
for (const path of ['index.html', 'site', 'api/reading', 'assets', 'build-info.json']) await copy(path);
// Photo motion and HDR assets remain required by the hybrid photo scene.
// Follow every production chunk, including dynamic imports.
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
  assert(!html.includes('data-scan-open'), 'Public builds must omit scan dialogs');
  for (const match of html.matchAll(/(?:src|href)="[^"?]*?\/(\_astro\/[^"?]+)"/g)) await visit(match[1]);
}
// Resolve the hashed scene chunk from this build, rather than hard-coding a URL.
// Only photo entry pages prepare it; direct reading stays independent of WebGL.
const sceneChunk = [...bundles].find(path => /^_astro\/site-scene\.[^/]+\.js$/.test(path));
assert(sceneChunk, 'Photo scene chunk missing');
for (const path of ['index.html', 'site/index.html']) {
  const target = join(output, path);
  const html = await readFile(target, 'utf8');
  const hints = `<link rel="modulepreload" href="${base}/${sceneChunk}">` +
    ['paper-light.exr', 'photo-sun.exr', 'photo-environment.exr'].map(name =>
      `<link rel="preload" as="fetch" crossorigin="anonymous" href="${base}/assets/site/sunlit/${name}">`).join('') +
    `<link rel="preload" as="image" crossorigin="anonymous" href="${base}/assets/site/display-lut.png">`;
  await writeFile(target, html.replace('</head>', hints + '</head>'));
}
const manifestPath = join(output, 'assets/photos-study/manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const photo of manifest) {
  for (const key of ['src', 'highSrc']) {
    const local = photo[key];
    assert(/^\/assets\/photos\/[\w-]+\.webp$/.test(local), `Invalid photo path: ${local}`);
    await stat(join(output, local.slice(1)));
    photo[key] = base + local;
  }
}
await writeFile(manifestPath, JSON.stringify(manifest));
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
console.log(JSON.stringify({ release: await measure(output), bundles: bundles.size }, null, 2));
