export interface MotionClip { offset: number; frames: number }

/** Lossless XOR against the preceding frame exposes temporal redundancy to gzip. */
export function encodeMotionFrames(buffer: ArrayBuffer, clips: readonly MotionClip[], stride: number) {
  const values = new Uint32Array(buffer.slice(0));
  for (const clip of clips) for (let frame = clip.frames - 1; frame > 0; frame--)
    for (let i = 0; i < stride; i++) {
      const at = clip.offset + frame * stride + i;
      values[at] ^= values[at - stride];
    }
  return values.buffer;
}

export function decodeMotionFrames(buffer: ArrayBuffer, clips: readonly MotionClip[], stride: number) {
  const values = new Uint32Array(buffer);
  for (const clip of clips) for (let frame = 1; frame < clip.frames; frame++)
    for (let i = 0; i < stride; i++) {
      const at = clip.offset + frame * stride + i;
      values[at] ^= values[at - stride];
    }
  return buffer;
}
