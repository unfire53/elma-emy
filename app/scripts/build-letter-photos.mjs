import assert from 'node:assert/strict';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

// Small editions specifically for the letter desk. Do not overwrite homepage files.
const ids = ['stone-wall-bench', 'dusk-building-front', 'bilibili-lokeyli-09'];
const root = resolve(import.meta.dirname, '..', 'public', 'assets');
const out = join(root, 'site', 'letter-photos');
await mkdir(out, { recursive: true });
const report = [];
for (const id of ids) {
  const input = join(root, 'photos', id + '.webp');
  const output = join(out, id + '.webp');
  const bytesBefore = (await stat(input)).size;
  const heightOpts = { width: 560, withoutEnlargement: true };
  const buf = await sharp(input).resize(heightOpts).webp({quality: 66, effort: 6}).toBuffer();
  // Do not enlarge a tiny original that is already efficiently encoded.
  const source = buf.length < bytesBefore ? buf : await readFile(input);
  assert(source.length <= 42000, id + ' exceeds the reading-photo budget');
  await writeFile(output, source);
  report.push({id, before: bytesBefore, after: source.length, width:(await sharp(source).metadata()).width});
}
console.table(report);
console.log(JSON.stringify({ before: report.reduce((a,b)=>a+b.before,0), after: report.reduce((a,b)=>a+b.after,0) }));

