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
  for (const [index, clip] of meta.clips.entries()) {
    const file = await readFile(new URL(`fall-classic-${index}.bin.gz`, base));
    const packed = gunzipSync(file);
    const local = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength);
    decodeMotionFrames(local, [{...clip, offset: 0}], meta.stride);
    const offset = clip.offset * 4;
    assert.deepEqual(Buffer.from(local), Buffer.from(bytes, offset, clip.frames * meta.stride * 4));
  }
  assert.equal(meta.fps, 60);
  assert.deepEqual(meta.segments, [12, 8]);
  assert.equal(createHash('sha256').update(new Uint8Array(bytes)).digest('hex'), meta.decodedSha256);
  assert.deepEqual(new Uint8Array(encodeMotionFrames(bytes, meta.clips, meta.stride)), new Uint8Array(encoded));
  assert((await readFile(new URL('fall-classic.bin.gz', base))).length < 250_000);
});
