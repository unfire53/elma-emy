import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

// Pass a directory of approved, full-quality transparent WebPs and a different output directory.
// Original Blender renders and source images stay outside app/public.
const [, , from, to] = process.argv;
assert(from && to, 'Usage: node scripts/optimize-letter-props.mjs SOURCE_DIR DESTINATION_DIR');
const src = await realpath(resolve(from));
const dest = resolve(to);
assert.notEqual(src, dest, 'Do not recompress in place');
await mkdir(dest, { recursive: true });
assert.notEqual(src, await realpath(dest), 'Do not recompress in place');
let before = 0, after = 0;
for (const f of (await readdir(src)).filter(f => f.endsWith('.webp'))) {
  const input = await readFile(join(src, f));
  const m = await sharp(input).metadata();
  assert(m.hasAlpha && m.width && m.height, f + ': expected a transparent sprite');
  const scale = 1; // Preserve the approved native sprite resolution.
  const data = await sharp(input)
    .resize(Math.round(m.width * scale), Math.round(m.height * scale), { fit: 'fill', kernel: 'lanczos3' })
    .webp({ quality: 94, effort: 6, alphaQuality: 100, smartSubsample: true })
    .toBuffer();
  const choose = data.length < input.length ? data : input;
  assert((await sharp(choose).metadata()).hasAlpha);
  await writeFile(join(dest, f), choose);
  before += input.length; after += choose.length;
  console.log(f, input.length, '->', choose.length);
}
console.log(JSON.stringify({ before, after }));

