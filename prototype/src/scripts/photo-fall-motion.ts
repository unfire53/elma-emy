import { sitePath } from '../lib/site-path';
import { Quaternion, Vector3 } from 'three';
import { decodeMotionFrames } from '../lib/photo-motion-codec';

type Clip = { name: string; duration: number; frames: number; offset: number; contactTime: number; initialHeight: number };
type Metadata = { version: number; fps: number; segments: [number, number]; vertexCount: number; stride: number; clips: Clip[]; binaryGzip?: boolean; binaryFrameXor?: boolean };

/** Offline coupled dynamics, evaluated in Blender; playback only in browser. */
export class PhotoFallMotion {
  private qa = new Quaternion();
  private qb = new Quaternion();
  constructor(readonly meta: Metadata, private values: Float32Array) {}

  static async load(stem: 'fall-motion' | 'fall-candidate' | 'fall-classic' = 'fall-motion') {
    const metadata = await fetch(sitePath(`/assets/photos-study/${stem}.json`));
    if (!metadata.ok) throw new Error('Photo motion could not load');
    const meta: Metadata = await metadata.json();
    const response = await fetch(sitePath(`/assets/photos-study/${stem}.bin${meta.binaryGzip ? '.gz' : ''}`));
    if (!response.ok) throw new Error('Photo motion could not load');
    // Explicit gzip payload works on static hosts without Content-Encoding configuration.
    const payload = await response.arrayBuffer();
    const magic = new Uint8Array(payload, 0, Math.min(2, payload.byteLength));
    // Some static hosts label .gz with Content-Encoding and fetch decodes it already.
    const binary = meta.binaryGzip && magic[0] === 0x1f && magic[1] === 0x8b
      ? await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : payload;
    if (meta.version !== 3 || !meta.clips.length || meta.stride !== 7 + meta.vertexCount * 3 ||
      meta.vertexCount !== (meta.segments[0]+1)*(meta.segments[1]+1) ||
      meta.clips.some(c => c.frames < 2 || c.duration <= 0 || !Number.isFinite(c.contactTime) || c.contactTime <= 0 || c.contactTime >= c.duration || (c.offset+c.frames*meta.stride)*4 > binary.byteLength)) {
      throw new Error('Invalid photo-motion asset');
    }
    if (meta.binaryFrameXor) decodeMotionFrames(binary, meta.clips, meta.stride);
    return new PhotoFallMotion(meta, new Float32Array(binary));
  }

  duration(variant: number) { return this.meta.clips[variant % this.meta.clips.length].duration * 1000; }

  /** Scale the airborne phase; contact and friction retain their recorded speed. */
  elapsedAt(variant: number, progress: number, scale: number, preserveContact: boolean) {
    const clip = this.meta.clips[variant % this.meta.clips.length];
    const time = Math.max(0, Math.min(1, progress)) * clip.duration;
    return 1000 * (preserveContact
      ? Math.min(time, clip.contactTime) * scale + Math.max(0, time-clip.contactTime)
      : time * scale);
  }

  progressAt(variant: number, elapsed: number, scale: number, preserveContact: boolean) {
    const clip = this.meta.clips[variant % this.meta.clips.length];
    const seconds = Math.max(0, elapsed) / 1000;
    const time = preserveContact && seconds > clip.contactTime * scale
      ? clip.contactTime + seconds - clip.contactTime * scale : seconds / scale;
    return Math.min(1, time / clip.duration);
  }

  sample(variant: number, progress: number, positions: Float32Array, location: Vector3, rotation: Quaternion) {
    const clip = this.meta.clips[variant % this.meta.clips.length];
    const time = Math.max(0, Math.min(1, progress)) * (clip.frames-1);
    const a = Math.floor(time), b = Math.min(a+1, clip.frames-1), blend = time-a;
    const ia = clip.offset + a*this.meta.stride, ib = clip.offset + b*this.meta.stride;
    const value = (n: number) => this.values[ia+n] + (this.values[ib+n]-this.values[ia+n])*blend;
    location.set(value(0),value(1),value(2));
    this.qa.fromArray(this.values,ia+3); this.qb.fromArray(this.values,ib+3);
    rotation.slerpQuaternions(this.qa,this.qb,blend);
    for(let i=0;i<positions.length;i++) positions[i] = value(i+7);
  }
}
