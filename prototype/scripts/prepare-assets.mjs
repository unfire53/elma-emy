import sharp from 'sharp';
import { mkdir, copyFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const library = resolve(project, '..');
const target = resolve(project, 'public/assets');
await mkdir(target, { recursive: true });
await sharp(resolve(library, 'materials/web-lite/wood-map.jpg'))
  .resize({ width: 1800, withoutEnlargement: true })
  .webp({ quality: 88 })
  .toFile(resolve(target, 'oak.webp'));
await sharp(resolve(library, 'materials/paper001/Paper001_2K-JPG_Color.jpg'))
  .resize({ width: 720, withoutEnlargement: true })
  .webp({ quality: 85 })
  .toFile(resolve(target, 'paper.webp'));
for (const [source, name] of [
  ['.research/official/moonlight/slide07_re.webp', 'letters-reference.webp'],
  ['.research/official/elma/slide03.webp', 'elma-reference.webp'],
]) {
  await copyFile(resolve(library, source), resolve(target, name));
}
for (const name of ['oak.webp', 'paper.webp', 'letters-reference.webp', 'elma-reference.webp']) {
  console.log(`${name}: ${(await stat(resolve(target, name))).size} bytes`);
}
