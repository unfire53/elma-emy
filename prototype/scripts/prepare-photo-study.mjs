import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const output = new URL('prototype/public/assets/photos-study/', root);
await mkdir(output, { recursive: true });
// Interior crops exclude the wood and photographed paper edges. Original scans
// remain untouched. These are study crops, not a complete archival reproduction.
const slides = [70, 66, 76, 65, 74, 63, 69, 72, 68, 75, 64, 77];
const manifest = [];
for (const [order, slide] of slides.entries()) {
  const name = `slide${slide}.webp`;
  const destination = new URL(name, output);
  await sharp(fileURLToPath(new URL(`.research/official/elma/${name}`, root)))
    .extract({ left: 260, top: 280, width: 2480, height: 1750 })
    .resize({ width: 1280 }).webp({ quality: 88 }).toFile(fileURLToPath(destination));
  manifest.push({ id: `elma-${slide}`, src: `/assets/photos-study/${name}`, width: 1280, height: 903,
    order, source: `https://yorushika.com/feature/elma?lang=zh-cn`, scan: name,
    crop: { left: 260, top: 280, width: 2480, height: 1750 } });
}
await writeFile(new URL('manifest.json', output), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Prepared ${manifest.length} local photo crops.`);
