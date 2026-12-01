import * as THREE from 'three';
import { siteTransitions } from './site-transitions';

/** Composite only the foreground: the desk is already painted by its own fixed camera. */
export class ForegroundCompositor {
  private target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();
  private clearColor = new THREE.Color();
  private material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { image: { value: this.target.texture }, opacity: { value: 1 }, offset: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
    fragmentShader: `uniform sampler2D image; uniform float opacity, offset; varying vec2 vUv;
      void main(){ vec2 uv=vUv-vec2(offset,0.0); if(uv.x<0.0||uv.x>1.0)discard;
        gl_FragColor=texture2D(image,uv);
        if(gl_FragColor.a>0.0)gl_FragColor.rgb/=gl_FragColor.a;
        gl_FragColor.a*=opacity;
        #include <colorspace_fragment>
      }`,
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
  constructor() { this.scene.add(this.quad); }
  async prepare(renderer: THREE.WebGLRenderer, objects: THREE.Object3D[], camera: THREE.Camera, scene: THREE.Scene) {
    const previousTarget = renderer.getRenderTarget();
    const programs = objects.map(object => renderer.compileAsync(object, camera, scene));
    try {
      // Transitions use an offscreen target with a different output color space.
      // Prepare that shader variant too, before it is first drawn in a fade.
      renderer.setRenderTarget(this.target);
      programs.push(...objects.map(object => renderer.compileAsync(object, camera, scene)));
    } finally { renderer.setRenderTarget(previousTarget); }
    await Promise.all(programs);
  }
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, state = siteTransitions.snapshot()) {
    if (state.kind === 'text' || !state.active || (state.opacity === 1 && state.offset === 0)) { renderer.render(scene, camera); return; }
    if (state.opacity <= 0) return;
    renderer.getDrawingBufferSize(this.size);
    if (this.target.width !== this.size.x || this.target.height !== this.size.y) this.target.setSize(this.size.x, this.size.y);
    const previousTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    const clearAlpha = renderer.getClearAlpha(); renderer.getClearColor(this.clearColor);
    try {
      renderer.setRenderTarget(this.target); renderer.setClearColor(0x000000, 0); renderer.autoClear = true;
      renderer.render(scene, camera);
      renderer.setRenderTarget(previousTarget); renderer.setClearColor(this.clearColor, clearAlpha); renderer.autoClear = false;
      this.material.uniforms.opacity.value = state.opacity;
      this.material.uniforms.offset.value = state.offset * renderer.getPixelRatio() / this.size.x;
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.setRenderTarget(previousTarget); renderer.setClearColor(this.clearColor, clearAlpha); renderer.autoClear = autoClear;
    }
  }
  dispose() { this.target.dispose(); this.quad.geometry.dispose(); this.material.dispose(); }
}
