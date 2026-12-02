import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

// Offline encoding only; never resize the desk or alter the baked lighting.
const source = new URL('../public/assets/site/sunlit/desk.webp', import.meta.url);
const output = new URL('../public/assets/site/sunlit/desk-detail.avif', import.meta.url);
const info = await sharp(fileURLToPath(source))
  .avif({ quality: 60, effort: 9, chromaSubsampling: '4:4:4' })
  .toFile(fileURLToPath(output));
console.log(info);
console.log('After reviewing the image, update the asset inventory with node scripts/check-assets.mjs --write.');
