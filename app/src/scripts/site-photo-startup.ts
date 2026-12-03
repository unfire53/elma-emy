import type { createPhotoSequence } from './site-photo-sequence';
import type { MotionMetadata } from './photo-fall-motion';
export type StartupPhoto = { id: string; width: number; height: number; src: string; highSrc?: string };
export type StartupData = {
  photos: StartupPhoto[]; metadata: MotionMetadata;
  sequence: ReturnType<typeof createPhotoSequence>;
  pose: ReturnType<ReturnType<typeof createPhotoSequence>['next']>;
  source: string; claimed: boolean; motionPayload?: Promise<ArrayBuffer | undefined>;
};
declare global { interface Window { __photoStartup?: StartupData } }
export function getPhotoStartup() { return window.__photoStartup; }
export function takePhotoStartup() {
  const startup = getPhotoStartup();
  if (!startup || startup.claimed) return undefined;
  startup.claimed = true;
  return startup;
}

/** Serialized into HTML at build time. Keep this function self-contained. */
export function bootstrapPhotos(rows: (string | number)[][], root: string, metadata: MotionMetadata,
  sequenceFactory: typeof createPhotoSequence, deskRoot: string) {
  const photos = rows.map(row => ({ id: String(row[0]), width: Number(row[1]), height: Number(row[2]),
    src: row[3] ? String(row[3]) : `${root}${row[0]}.webp`,
    highSrc: row[4] ? String(row[4]) : root ? `${root}${row[0]}-2x.webp` : undefined }));
  const phone = innerWidth <= 760;
  const sequence = sequenceFactory(photos.length, phone ? 8 : 12, [0,1,2,4,5,6,7,8]);
  const pose = sequence.next();
  const photo = photos[pose.photo];
  const source = !phone && devicePixelRatio > 1.5 ? photo.highSrc ?? photo.src : photo.src;
  window.__photoStartup = { photos, metadata, sequence, pose, source, claimed: false };
  const clipFile = metadata.clipFiles?.[pose.clip];
  if (clipFile) window.__photoStartup.motionPayload = fetch(clipFile)
    .then(response => response.ok ? response.arrayBuffer() : undefined).catch(() => undefined);
  const preload = document.createElement('link');
  preload.rel = 'preload'; preload.as = 'image'; preload.crossOrigin = 'anonymous'; preload.href = source;
  document.head.append(preload);
}
