/** Independent shuffle bags prevent a fixed pairing of photos, landing spots and falls. */
export function createPhotoSequence(photoCount: number, slotCount: number, clips: readonly number[], random: () => number = Math.random) {
  function shuffled(values: readonly number[]) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function bag(values: readonly number[]) {
    let remaining: number[] = [], previous = -1;
    return () => {
      if (!remaining.length) {
        remaining = shuffled(values);
        if (remaining.length > 1 && remaining[0] === previous) [remaining[0], remaining[1]] = [remaining[1], remaining[0]];
      }
      previous = remaining.shift()!;
      return previous;
    };
  }
  if (photoCount < 1 || slotCount < 1 || clips.length < 1) throw new Error('A photo sequence needs photos, landing spots and fall clips');
  const order = shuffled(Array.from({ length: photoCount }, (_, index) => index));
  let photoCursor = 0, photoBag = order;
  const slot = bag(Array.from({ length: slotCount }, (_, index) => index)), clip = bag(clips);
  return {
    order: [...order],
    next() {
      if (photoCursor >= photoBag.length) {
        const previous = photoBag.at(-1);
        photoBag = shuffled(order);
        if (photoBag.length > 1 && photoBag[0] === previous) [photoBag[0], photoBag[1]] = [photoBag[1], photoBag[0]];
        photoCursor = 0;
      }
      return { photo: photoBag[photoCursor++], slot: slot(), clip: clip(), turn: (random() - .5) * .09 };
    },
    delay(first = false) { return Math.round(first ? 450 + random() * 500 : 5800 + random() * 3000); },
  };
}

/** Smooth opacity change; resources may be removed only after this reaches zero. */
export function photoFadeOpacity(now: number, started: number, duration = 1500) {
  const progress = Math.max(0, Math.min(1, (now - started) / duration));
  return 1 - progress * progress * (3 - 2 * progress);
}
