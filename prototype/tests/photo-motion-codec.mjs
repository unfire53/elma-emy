import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { encodeMotionFrames, decodeMotionFrames } from '../src/lib/photo-motion-codec.ts';
test('every original animation byte is restored, with the original frame rate and geometry', async () => {
  const base = new URL('../public/assets/photos-study/', import.meta.url);
  const meta = JSON.parse(await readFile(new URL('fall-classic.json', base), 'utf8'));
  const encoded = gunzipSync(await readFile(new URL('fall-classic.bin.gz', base)));
  const bytes = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
  decodeMotionFrames(bytes, meta.clips, meta.stride);
  assert.equal(meta.fps, 60);
  assert.deepEqual(meta.segments, [12, 8]);
  assert.equal(createHash('sha256').update(new Uint8Array(bytes)).digest('hex'), meta.decodedSha256);
  assert.deepEqual(new Uint8Array(encodeMotionFrames(bytes, meta.clips, meta.stride)), new Uint8Array(encoded));
  assert((await readFile(new URL('fall-classic.bin.gz', base))).length < 250_000);
});
