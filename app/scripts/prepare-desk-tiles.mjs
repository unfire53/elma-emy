import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../public/assets/site/sunlit/', import.meta.url);
const source = await readFile(new URL('desk.webp', root));
for (let level = 0; level <= 3; level++) {
  const scale = 2 ** (level - 3);
  const width = 3072 * scale, height = 2304 * scale;
  const pixels = await sharp(source).resize(width, height).removeAlpha().raw().toBuffer();
  const dir = new URL('desk-tiles/' + level + '/', root);
  await mkdir(dir, { recursive: true });
  for (let y = 0; y * 512 < height; y++) {
    for (let x = 0; x * 512 < width; x++) {
      const left = Math.max(0, x * 512 - 2), top = Math.max(0, y * 512 - 2);
      const right = Math.min(width, (x + 1) * 512 + 2), bottom = Math.min(height, (y + 1) * 512 + 2);
      const image = await sharp(pixels, { raw: { width, height, channels: 3 } })
        .extract({ left, top, width: right - left, height: bottom - top })
        .avif({ quality: 60, effort: 4, chromaSubsampling: '4:4:4' }).toBuffer();
      await writeFile(new URL(x + '_' + y + '.avif', dir), image);
    }
  }
}
