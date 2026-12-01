export type PhotoShadowFootprint = {
  left: number; right: number; bottom: number; top: number;
  minZ: number; maxZ: number;
};

/** Conservative bounds in sunlight space, so airborne shadows follow the light. */
export function selectPhotoShadows(footprints: readonly (PhotoShadowFootprint | undefined)[]) {
  const casters = new Set<number>(), receivers = new Set<number>();
  for (let i = 0; i < footprints.length; i++) {
    const caster = footprints[i];
    if (!caster) continue;
    for (let j = 0; j < footprints.length; j++) {
      const receiver = footprints[j];
      if (i === j || !receiver || caster.maxZ <= receiver.minZ + .00005) continue;
      // Ignore a sub-millimetre grazing overlap; the desk projection supplies
      // the contact cue there. Bounds deliberately err toward keeping shadows.
      if (Math.min(caster.right, receiver.right) - Math.max(caster.left, receiver.left) > .00025 &&
          Math.min(caster.top, receiver.top) - Math.max(caster.bottom, receiver.bottom) > .00025) {
        casters.add(i); receivers.add(j);
      }
    }
  }
  return { casters, receivers };
}
