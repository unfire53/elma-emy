import * as THREE from 'three';

export async function loadPaperRelightRoutes(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  async function surface(id: string, coverage: [number, number], strength: number) {
    const [color, normal, roughness] = await Promise.all(['color', 'normal', 'roughness'].map(async channel => {
      const texture = await loader.loadAsync(`/assets/study/relight-routes/${id}-${channel}.webp`);
      texture.colorSpace = channel === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.flipY = false;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(.21 / coverage[0], .294 / coverage[1]);
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      textures.push(texture);
      return texture;
    }));
    return { color, normal, roughness, strength };
  }
  const [estimated, meshy] = await Promise.all([
    surface('estimated', [.21, .294], 2.5), surface('meshy', [.25, .25], .16),
  ]);
  return { estimated, meshy, dispose() { textures.forEach(texture => texture.dispose()); } };
}
