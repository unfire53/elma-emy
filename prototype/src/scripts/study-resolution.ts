import type { WebGLRenderer } from 'three';

// Desktop reading budget: match device pixels until the framebuffer reaches
// 8M pixels. Texture density is independent of the fixed CSS text layout.
export function sizeReadingCanvas(renderer: WebGLRenderer, width: number, height: number) {
  const density = Math.min(devicePixelRatio, Math.sqrt(8_388_608 / (width * height)));
  const w = Math.max(1, Math.floor(width * density));
  const h = Math.max(1, Math.floor(height * density));
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
}

export function textRasterSize(width: number, height: number, projectedScale: number, canvas: HTMLCanvasElement, maxTextureSize: number, supersampling = 1.25) {
  const bufferDensity = canvas.width / canvas.clientWidth;
  // Modest supersampling reduces fractional-pixel interpolation on thin strokes.
  const requested = projectedScale * bufferDensity * supersampling;
  const limit = Math.min(4096, maxTextureSize);
  const scale = Math.min(Math.max(.5, requested), limit / Math.max(width, height));
  return { width: Math.min(limit, Math.ceil(width * scale)), height: Math.min(limit, Math.ceil(height * scale)) };
}
