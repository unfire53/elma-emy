import sharp from 'sharp';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Calibrate the existing ambientCG Paper001 approximation as smooth writing
// stock. These are material channels, not photographs of the finished paper.
// The coverage below is an authoring convention, not a measured source size.
// Preserve the source's rectangular ratio rather than stretching fibers into
// the old square UV tile. Page-scale illumination belongs to the scene.
const root = fileURLToPath(new URL('../../', import.meta.url));
const source = resolve(root, 'materials/paper001');
const output = resolve(root, 'prototype/public/assets/study');
const width = 1024;
const height = 600;
const coverageMm = { width: 84, height: 84 * 1201 / 2048 };
const substrate = [250, 248, 241];
await mkdir(output, { recursive: true });

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const channels = name => sharp(resolve(source, `Paper001_2K-JPG_${name}.jpg`))
  .resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha();
const sources = ['Color', 'NormalGL', 'Roughness'];
const provenance = await Promise.all(sources.map(async channel => {
  const filename = `Paper001_2K-JPG_${channel}.jpg`;
  const bytes = await readFile(resolve(source, filename));
  return { filename, sha256: createHash('sha256').update(bytes).digest('hex') };
}));

const { data: color, info: colorInfo } = await channels('Color').raw().toBuffer({ resolveWithObject: true });
const colorSmooth = await channels('Color').blur(12).raw().toBuffer();
const colorMeans = Array.from({ length: 3 }, (_, channel) => {
  let sum = 0;
  for (let i = channel; i < color.length; i += 3) sum += color[i];
  return sum / (width * height);
});
for (let i = 0; i < color.length; i++) {
  const channel = i % 3;
  // Keep faint pulp distribution and restrained local fibers. The larger
  // component is still tied to source content; no random dirt is introduced.
  const broad = colorSmooth[i] - colorMeans[channel];
  const fibers = color[i] - colorSmooth[i];
  color[i] = Math.round(clamp(substrate[channel] + broad * .45 + fibers * .20,
    substrate[channel] - 4, substrate[channel] + 3));
}

const { data: normal, info: normalInfo } = await channels('NormalGL').blur(.4).raw().toBuffer({ resolveWithObject: true });
const normalMeans = [0, 0];
for (let i = 0; i < normal.length; i += 3) {
  normalMeans[0] += normal[i];
  normalMeans[1] += normal[i + 1];
}
normalMeans[0] /= width * height;
normalMeans[1] /= width * height;
for (let i = 0; i < normal.length; i += 3) {
  const x = (normal[i] - normalMeans[0]) / 127.5;
  const y = (normal[i + 1] - normalMeans[1]) / 127.5;
  const z = Math.sqrt(Math.max(.01, 1 - x * x - y * y));
  // Runtime normalScale controls relief. Here only remove the JPEG source's
  // mean tilt and reconstruct a normalized OpenGL tangent-space vector.
  normal[i] = Math.round(clamp(x * 127.5 + 127.5, 0, 255));
  normal[i + 1] = Math.round(clamp(y * 127.5 + 127.5, 0, 255));
  normal[i + 2] = Math.round(z * 127.5 + 127.5);
}

const { data: roughness, info: roughnessInfo } = await channels('Roughness').greyscale().blur(.6).raw().toBuffer({ resolveWithObject: true });
const roughnessMean = roughness.reduce((sum, value) => sum + value, 0) / roughness.length;
for (let i = 0; i < roughness.length; i++) {
  roughness[i] = Math.round(clamp(188.7 + (roughness[i] - roughnessMean) * .22, 174, 209));
}

const variants = [
  ['stock-color.webp', color, colorInfo, { quality: 97 }],
  // Lossless encoding preserves neutral XY and the low-amplitude normal data;
  // color-style lossy quantization can create visible block relief in light.
  ['stock-normal.webp', normal, normalInfo, { lossless: true }],
  ['stock-roughness.webp', roughness, roughnessInfo, { lossless: true }],
];
const assets = [];
for (const [name, data, info, encoding] of variants) {
  const destination = resolve(output, name);
  await sharp(data, { raw: info }).webp(encoding).toFile(destination);
  const stats = await sharp(destination).stats();
  assets.push({ name, width, height, bytes: (await stat(destination)).size,
    channels: stats.channels.map(({ min, max, mean, stdev }) => ({ min, max, mean, stdev })) });
}
console.log(JSON.stringify({ source: 'ambientCG Paper001 / Approximation',
  coverageMm, substrate: '#faf8f1', suggestedNormalScale: .055,
  suggestedRoughnessMultiplier: 1, provenance, assets }, null, 2));
