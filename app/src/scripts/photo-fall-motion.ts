import { decodeMotionFrames } from '../lib/photo-motion-codec';
import { sitePath } from '../lib/site-path';
import { Quaternion, Vector3 } from 'three';

type Clip = { name: string; duration: number; frames: number; offset: number; contactTime: number; initialHeight: number };
export type MotionMetadata = { version: number; fps: number; segments: [number, number]; vertexCount: number; stride: number; clips: Clip[]; binaryGzip?: boolean; binaryFrameXor?: boolean; clipFiles?: string[] };

/** Offline coupled dynamics, evaluated in Blender; playback only in browser. */
export class PhotoFallMotion {
  private qa = new Quaternion();
  private qb = new Quaternion();
  private clips = new Map<number, Promise<Float32Array>>();
  private loaded = new Map<number, Float32Array>();
  constructor(readonly meta: MotionMetadata, private values?: Float32Array) {}

  /** Rejected requests leave the cache so the next drop/reset can retry. */
  async ensureClip(variant: number, prefetched?: Promise<ArrayBuffer | undefined>) {
    const index = variant % this.meta.clips.length;
    if (this.values) return;
    if (!this.clips.has(index)) this.clips.set(index, (async () => {
      const url = this.meta.clipFiles?.[index];
      if (!url) throw Error('Missing photo-motion clip');
      let payload = await prefetched;
      if (!payload) {
        const response = await fetch(url);
        if (!response.ok) throw Error('Photo motion clip could not load');
        payload = await response.arrayBuffer();
      }
      const binary = await PhotoFallMotion.decode(payload);
      const clip = this.meta.clips[index];
      if (binary.byteLength !== clip.frames * this.meta.stride * 4) throw Error('Invalid photo-motion clip size');
      if (this.meta.binaryFrameXor) decodeMotionFrames(binary, [{ offset: 0, frames: clip.frames }], this.meta.stride);
      const values = new Float32Array(binary);
      this.loaded.set(index, values);
      return values;
    })().catch(error => { this.clips.delete(index); throw error; }));
    await this.clips.get(index);
  }

  private static async decode(payload: ArrayBuffer) {
    const magic = new Uint8Array(payload, 0, Math.min(2, payload.byteLength));
    return magic[0] === 0x1f && magic[1] === 0x8b
      ? new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : payload;
  }

  static async load(stem: 'fall-motion' | 'fall-candidate' | 'fall-classic' = 'fall-motion', inlineMetadata?: MotionMetadata) {
    const metadata = inlineMetadata ? undefined : await fetch(sitePath(`/assets/photos-study/${stem}.json`));
    if (metadata && !metadata.ok) throw new Error('Photo motion could not load');
    const meta: MotionMetadata = inlineMetadata ?? await metadata!.json();
    if (meta.version !== 3 || !meta.clips.length || meta.stride !== 7 + meta.vertexCount * 3 ||
      meta.vertexCount !== (meta.segments[0]+1)*(meta.segments[1]+1) ||
      meta.clips.some(c => !Number.isInteger(c.frames) || c.frames < 2 || c.duration <= 0 || !Number.isInteger(c.offset) || c.offset < 0 || !Number.isFinite(c.contactTime) || c.contactTime <= 0 || c.contactTime >= c.duration)) throw Error('Invalid photo-motion metadata');
    if (meta.clipFiles) {
      if (meta.clipFiles.length !== meta.clips.length) throw Error('Invalid photo-motion clip list');
      return new PhotoFallMotion(meta);
    }
    const response = await fetch(sitePath(`/assets/photos-study/${stem}.bin${meta.binaryGzip ? '.gz' : ''}`));
    if (!response.ok) throw new Error('Photo motion could not load');
    return this.decodeResponse(meta, response);
  }

  private static classicMetadata?: Promise<MotionMetadata>;
  static async loadClip(index: number, inlineMetadata?: MotionMetadata, prefetched?: Promise<ArrayBuffer | undefined>) {
    if (!inlineMetadata) this.classicMetadata ??= fetch(sitePath('/assets/photos-study/fall-classic.json')).then(async response => {
      if (!response.ok) throw new Error('Photo motion metadata could not load');
      return await response.json() as MotionMetadata;
    }).catch(error => { this.classicMetadata = undefined; throw error; });
    const metadata=inlineMetadata ?? await this.classicMetadata!;
    const bytes=await prefetched;
    const response=bytes ? new Response(bytes) : await fetch(metadata.clipFiles?.[index] ?? sitePath(`/assets/photos-study/fall-classic-${index}.bin.gz`));
    if (!response.ok || !metadata.clips[index]) throw new Error('Photo motion clip could not load');
    return this.decodeResponse({...metadata, clips:[{...metadata.clips[index],offset:0}]},response);
  }

  private static async decodeResponse(meta: MotionMetadata, response: Response) {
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
    const values = this.values ?? this.loaded.get(variant % this.meta.clips.length);
    if (!values) throw Error('Photo-motion clip is not ready');
    const offset = this.values ? clip.offset : 0;
    const ia = offset + a*this.meta.stride, ib = offset + b*this.meta.stride;
    const value = (n: number) => values[ia+n] + (values[ib+n]-values[ia+n])*blend;
    location.set(value(0),value(1),value(2));
    this.qa.fromArray(values,ia+3); this.qb.fromArray(values,ib+3);
    rotation.slerpQuaternions(this.qa,this.qb,blend);
    for(let i=0;i<positions.length;i++) positions[i] = value(i+7);
  }
}
