import { sitePath } from './site-path';

// One source for the HTML preload, CSS fallback and WebGL texture.
// Keep the full 3072px width: the camera only shows part of the baked desk.
export const sunlitDesk = {
  avif: sitePath('/assets/site/sunlit/desk-detail.avif'),
  fallback: sitePath('/assets/site/sunlit/desk.webp'),
};
export const sunlitDeskBackground = `image-set(url("${sunlitDesk.avif}") type("image/avif"),url("${sunlitDesk.fallback}") type("image/webp"))`;
