import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

// Explicit asset maintenance command; never run implicitly during a build.
// Review the output, update its declared selection cost, then register its hash.
const directory = resolve(import.meta.dirname, '../public/assets/site/sunlit');
const input = resolve(directory, 'desk.webp'), output = resolve(directory, 'desk-mobile.avif');
const original = await readFile(input), metadata = await sharp(original).metadata();
assert.equal(metadata.width, 3072); assert.equal(metadata.height, 2304);
await sharp(original).extract({ left:0,top:384,width:3072,height:1536 })
  .avif({ quality:60,effort:9,chromaSubsampling:'4:4:4' }).toFile(output);
const generated = await readFile(output);
console.log(JSON.stringify({ input, inputSha256:createHash('sha256').update(original).digest('hex'),
  output, bytes:generated.length, sha256:createHash('sha256').update(generated).digest('hex') },null,2));
