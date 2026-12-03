import { sitePath } from './site-path';

export type DeskVariant = { id: 'full' | 'landscape' | 'portrait'; avif: string; x: number; width: number; height: number };
type DeskLayout = (width: number, height: number) => { x: number; width: number; height: number };
type DeskImage = { variant: DeskVariant; image: HTMLImageElement };
type DeskController = {
  ready: () => Promise<DeskImage>;
  preview: HTMLImageElement;
  subscribe: (callback: (desk: DeskImage) => void) => () => void;
};
declare global { interface Window { __siteDesk?: DeskController } }

const deskPath = (name: string) => sitePath('/assets/site/sunlit/' + name);
export const deskFallback = deskPath('desk.webp');
const crop = (id: 'landscape' | 'portrait', left: number, width: number, height: number): DeskVariant =>
  ({ id, avif: deskPath('desk-' + id + '.avif'), x: (left + width / 2) / 1920 - .8, width: width / 1920, height: height / 1920 });

// Both crops are vertically centred, with the same native pixels per metre as the full 3072 × 2304 image.
export const deskVariants: DeskVariant[] = [
  { id: 'full', avif: deskPath('desk-detail.avif'), x: 0, width: 1.6, height: 1.2 },
  crop('landscape', 470, 2304, 1216),
  crop('portrait', 854, 1536, 1536),
];

// Inlined by Site.astro, before first paint. Keep dependencies explicit so the same
// selection and decoded image are shared by the CSS background and the lazy 3D scene.
export function bootstrapDesk(variants: DeskVariant[], fallback: string, layout: DeskLayout, mobileHeight: number, initialSection: string, previewUrl: string) {
  const full = variants[0];
  const listeners = new Set<(desk: DeskImage) => void>();
  const images = new Map<string, Promise<DeskImage>>();
  const style = document.documentElement.style;
  let active: DeskImage | undefined;
  let selected: DeskVariant | undefined;
  let pending: Promise<DeskImage>;
  let revision = 0;
  const preview = new Image();
  preview.src = previewUrl;
  const originalViewport = () => {
    const width = innerWidth, height = Math.max(1, innerHeight);
    const frame = layout(width, height);
    if (width <= 760) { frame.height = mobileHeight; frame.width = mobileHeight * width / height; }
    return { width, height, frame };
  };
  const pick = ({ width, height, frame }: ReturnType<typeof originalViewport>) => {
    if (new URLSearchParams(location.search).get('renderer') === '3d') return full;
    const id = width <= 760 && width <= height ? 'portrait' : width > 760 ? 'landscape' : 'full';
    const candidate = variants.find(v => v.id === id);
    // Leave a little room at the edges to load a larger variant before exposing an edge.
    return candidate && fits(candidate, frame, .012) ? candidate : full;
  };
  const fits = (variant: DeskVariant, frame: ReturnType<DeskLayout>, margin = 0) =>
    variant.height >= frame.height + margin * 2 &&
    variant.width >= frame.width + (Math.abs(frame.x - variant.x) + margin) * 2;
  function paint(variant: DeskVariant, url: string) {
    const { width, height, frame } = originalViewport();
    style.setProperty('--site-sunlit-desk-image', 'url("' + url + '")');
    style.setProperty('--site-desk-size', (variant.width / frame.width * width) + 'px ' + (variant.height / frame.height * height) + 'px');
    style.setProperty('--site-desk-x', (width / 2 + (variant.x - variant.width / 2 - frame.x) / frame.width * width) + 'px');
    document.documentElement.dataset.deskVariant = variant.id;
    // If a window grows beyond the old crop while the new image is in flight,
    // fill only the newly exposed area with a tiny, world-aligned preview.
    const underlay = variant !== full && !fits(variant, frame);
    document.documentElement.dataset.deskUnderlay = String(underlay);
    if (underlay) {
      style.setProperty('--site-desk-underlay-image', 'url("' + previewUrl + '")');
      style.setProperty('--site-desk-underlay-size', (full.width / frame.width * width) + 'px ' + (full.height / frame.height * height) + 'px');
      style.setProperty('--site-desk-underlay-x', (width / 2 - (.8 + frame.x) / frame.width * width) + 'px');
    } else style.removeProperty('--site-desk-underlay-image');
  }
  function load(variant: DeskVariant, url: string) {
    let p = images.get(url);
    if (!p) {
      const image = new Image();
      const decoded = typeof image.decode === 'function' ? undefined : new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not load desk image'));
      });
      image.src = url;
      p = (decoded ?? image.decode()).then(() => ({ variant, image })).catch(error => { images.delete(url); throw error; });
      images.set(url, p);
    }
    return p;
  }
  function update(force = false) {
    const viewport = originalViewport();
    const section = document.body?.dataset.siteSection ?? initialSection;
    // Mobile reading uses a paper background, so a direct visit needs no desk.
    if (!force && viewport.width <= 760 && section !== 'photos') return;
    const next = pick(viewport);
    if (active) paint(active.variant, active.image.src);
    if (selected === next) return;
    const initial = !selected && revision === 0;
    const ticket = ++revision;
    selected = next;
    if (initial && initialSection === 'photos') {
      const link = document.createElement('link');
      link.rel = 'preload'; link.as = 'image'; link.type = 'image/avif';
      link.fetchPriority = 'high'; link.href = next.avif; link.dataset.siteDesk = '';
      document.head.append(link);
    }
    if (!active) paint(next, next.avif);
    pending = load(next, next.avif)
      .catch(() => next === full ? load(full, fallback) : load(full, full.avif).catch(() => load(full, fallback)))
      .then(desk => {
        // Ignore a stale resize response rather than switching back to its crop.
        if (ticket === revision) {
          active = desk; paint(desk.variant, desk.image.src);
          for (const listener of listeners) listener(desk);
        }
        return desk;
      }).catch(error => {
        if (ticket === revision) selected = undefined;
        throw error;
      });
    void pending.catch(() => {});
  }
  update();
  window.addEventListener('resize', () => update(), { passive: true });
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(() => update()).observe(document.body, { attributes: true, attributeFilter: ['data-site-section'] });
    update();
  }, { once: true });
  window.__siteDesk = {
    async ready() {
      update(true);
      while (!active) {
        const current = pending;
        try {
          const desk = await current;
          if (pending === current) return desk;
        } catch (error) {
          if (pending === current) throw error;
        }
      }
      return active;
    },
    preview,
    subscribe(listener) {
      listeners.add(listener);
      if (active) listener(active);
      return () => { listeners.delete(listener); };
    },
  };
}

export function getDesk() { return window.__siteDesk!; }
