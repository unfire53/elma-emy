import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// Dedicated authored height data, not brightness from the shaded reference.
// The source is ambientCG's approximation; the metric scale is our calibration.
const source = resolve('../materials/paper001/Paper001_2K-JPG_Displacement.jpg');
const output = resolve('public/assets/study');
await mkdir(output, { recursive: true });
const width = 1024, height = 600;
const coverage = { width: .084, height: .084 * 1201 / 2048 };
const heightSpan = .00009;
const { data } = await sharp(source).resize(width, height).greyscale().blur(.55).raw().toBuffer({ resolveWithObject: true });
const normal = Buffer.alloc(width * height * 3);
const at = (x, y) => data[((y + height) % height) * width + (x + width) % width] / 255 * heightSpan;
let slopeSquared = 0;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) / (2 * coverage.width / width);
    const dy = (at(x, y + 1) - at(x, y - 1)) / (2 * coverage.height / height);
    const length = Math.hypot(dx, dy, 1);
    const i = (y * width + x) * 3;
    normal[i] = Math.round((-dx / length * .5 + .5) * 255);
    normal[i + 1] = Math.round((dy / length * .5 + .5) * 255);
    normal[i + 2] = Math.round((1 / length * .5 + .5) * 255);
    slopeSquared += dx * dx + dy * dy;
  }
}
await sharp(data, { raw: { width, height, channels: 1 } }).png().toFile(resolve(output, 'relight-height.png'));
await sharp(normal, { raw: { width, height, channels: 3 } }).webp({ lossless: true }).toFile(resolve(output, 'relight-normal.webp'));
const provenance = { source: 'ambientCG Paper001 / Approximation / Displacement',
  sourceSha256: createHash('sha256').update(await readFile(source)).digest('hex'),
  width, height, coverage, heightSpan, rmsSlope: Math.sqrt(slopeSquared / (width * height)),
  convention: 'OpenGL tangent-space; -dH/dU, +dH/dImageY, +Z',
  note: 'Authoring scale, not measured paper. No shaded reference pixels are converted to height.' };
await writeFile(resolve(output, 'relight-provenance.json'), JSON.stringify(provenance, null, 2));
console.log(JSON.stringify(provenance));
