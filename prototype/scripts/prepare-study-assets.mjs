import sharp from 'sharp';
import { mkdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(root, 'prototype/public/assets/study');
await mkdir(output, { recursive: true });
const variants = [
  ['materials/oak-wood-planks/diffuse_8k.jpg', 'oak-color.webp', 1536],
  ['materials/oak-wood-planks/normal_4k.jpg', 'oak-normal.webp', 1024],
  ['materials/oak-wood-planks/roughness_4k.jpg', 'oak-roughness.webp', 1024],
  ['materials/paper001/Paper001_2K-JPG_NormalGL.jpg', 'paper-normal.webp', 768],
  ['materials/paper001/Paper001_2K-JPG_Roughness.jpg', 'paper-roughness.webp', 768],
];
for (const [source, name, width] of variants) {
  const destination = resolve(output, name);
  await sharp(resolve(root, source)).resize({ width, withoutEnlargement: true }).webp({ quality: 88 }).toFile(destination);
  console.log(`${name}: ${(await stat(destination)).size} bytes`);
}
