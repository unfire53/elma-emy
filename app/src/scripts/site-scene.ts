import { getPhotoStartup, takePhotoStartup } from './site-photo-startup';
import { sitePath } from '../lib/site-path';
import { getDesk, type DeskVariant } from '../lib/site-desk';
import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PhotoFallMotion } from './photo-fall-motion';
import { createPhotoSequence, photoFadeOpacity } from './site-photo-sequence';
import { sizeReadingCanvas, textRasterSize } from './study-resolution';
import type { SiteReader, SiteSection } from './site-reader';
import { deskLayout, paperLayout, MOBILE_DESK_HEIGHT, DESKTOP_PHOTO_WORLD_WIDTH, READING_OBJECT_SCALE, READING_ORIGIN_X } from './site-layout';
import { siteTransitions } from './site-transitions';
import { ForegroundCompositor } from './site-foreground-compositor';
import { photoSoftShadows } from './photo-soft-shadows';
import { createPhotoProjectedShadow } from './photo-projected-shadow';
import { selectPhotoShadows, type PhotoShadowFootprint } from './photo-shadow-selection';
import { PhotoSupport, resolvePhotoContacts } from './photo-support';

interface DrawableCanvas extends HTMLCanvasElement { requestPaint(): void; updateElementGeometry(element: Element, options: { canvasTransform: DOMMatrix }): void }
interface DrawableGL extends WebGL2RenderingContext { texElementSubImage2D(target: number, level: number, x: number, y: number, element: Element, options: { width: number; height: number }): void }
type Surface = { element: HTMLElement; mesh: THREE.Mesh; raw: WebGLTexture | null; texture: THREE.Texture; width: number; height: number; cssHeight: number };
type Photo = { id: string; src: string; highSrc?: string; width: number; height: number };
type Pose = { photo: number; slot: number; clip: number; turn: number };
type Print = { pose: Pose; motion: PhotoFallMotion; mesh: THREE.Group; geometry: THREE.PlaneGeometry; front: THREE.MeshPhysicalMaterial; back: THREE.MeshPhysicalMaterial; softReceiver: { value: number }; deskShadow?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; shadowFootprint?: PhotoShadowFootprint; start: number; progress: number; screenEntry?: boolean; settledAt?: number; shadowBlend?: number; fadeStart?: number; contacts?: number; maxPenetration?: number; substeps?: number };
const desktopPoints = [[-.04,-.02,-.19],[.14,.09,.13],[-.05,-.18,-.08],[.27,-.19,.25],[-.30,-.12,-.29],[.02,.25,.16],[.29,.20,-.23],[-.20,-.28,.11],[.04,-.04,-.24],[.18,-.32,.08],[-.34,.28,.12],[.35,-.02,-.15],[.01,.10,.22],[-.11,-.32,-.13],[.20,.30,-.12],[-.28,.01,.26]];
const phonePoints = [[-.04,-.02,-.15],[.10,.02,.18],[-.09,-.22,-.12],[.14,.27,-.24],[-.17,-.04,.20],[.13,-.32,.12],[-.13,.29,.10],[.13,-.12,-.18],[-.02,.10,-.28],[.01,-.35,.22]];
const allowedClips = [0,1,2,4,5,6,7,8];
const photoRestHeight = .00005;

function paperContactShadow(width: number, height: number, spread: number, opacity: number) {
  const size = new THREE.Vector2(width, height);
  const extent = size.clone().addScalar(2 * spread);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      size: { value: size }, extent: { value: extent },
      spread: { value: spread }, strength: { value: opacity },
      tint: { value: new THREE.Color('#39251b') },
    },
    vertexShader: `
      varying vec2 footprint;
      void main() {
        footprint = uv - 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 footprint;
      uniform vec2 size, extent;
      uniform float spread, strength;
      uniform vec3 tint;
      void main() {
        const float radius = 0.002;
        vec2 edge = abs(footprint * extent) - size * 0.5 + radius;
        float distanceToEdge = length(max(edge, 0.0)) + min(max(edge.x, edge.y), 0.0) - radius;
        float feather = 1.0 - smoothstep(-0.0005, spread, distanceToEdge);
        gl_FragColor = vec4(tint, strength * feather * feather);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(extent.x, extent.y), material);
  mesh.position.set(.00065, -.00045, -.0003);
  mesh.renderOrder = 1;
  return mesh;
}

const displayShader = `
uniform sampler2D siteDisplay;
vec3 siteAgX(vec3 color) {
  vec3 coord = clamp((log2(max(color, vec3(0.00006103515625))) + 14.0) / 22.0, 0.0, 1.0) * 63.0;
  float slice = floor(coord.b);
  vec2 uv = vec2((slice * 64.0 + coord.r + 0.5) / 4096.0, (coord.g + 0.5) / 64.0);
  vec3 srgb = mix(texture2D(siteDisplay, uv).rgb, texture2D(siteDisplay, uv + vec2(min(1.0, 63.0 - slice) / 64.0, 0.0)).rgb, fract(coord.b));
  return mix(srgb / 12.92, pow((srgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), srgb));
}`;

/** One renderer, desk, camera and world origin survive every in-site navigation. */
export async function createSiteScene(canvas: DrawableCanvas, reader: () => SiteReader | undefined, light: 'soft' | 'warm' | 'sunlit', opening?: Promise<{photos: Photo[]; sequence: ReturnType<typeof createPhotoSequence>; image: HTMLImageElement; pose: Pose} | undefined>) {
  // The sunlit rig shares the warm rig's sun direction and paper shading.
  const warmSun = light !== 'soft', sunlit = light === 'sunlit';
  const requestedShadows = new URLSearchParams(location.search).get('photoShadows');
  const photoShadows = !sunlit ? 'pcss' : requestedShadows === 'pcss' || requestedShadows === 'pcf-contact' ? requestedShadows : 'projected';
  const photoShadowFilter = photoShadows === 'pcss' ? 'pcss' : 'pcf';
  const loader = new THREE.TextureLoader();
  const deskLoader = new THREE.TextureLoader();
  Reflect.deleteProperty(deskLoader, 'crossOrigin');
  const lightingAssets = sitePath(sunlit ? '/assets/site/sunlit' : warmSun ? '/assets/site/warm-sun' : '/assets/site');
  let photoLighting: Promise<THREE.DataTexture[]> | undefined;
  function loadPhotoLighting() {
    if (!photoLighting) {
      performance.mark('photo:lighting-start');
      photoLighting = Promise.all([
        new EXRLoader().loadAsync(`${lightingAssets}/photo-environment.exr`),
        new EXRLoader().loadAsync(`${lightingAssets}/photo-sun.exr`),
      ]);
    }
    return photoLighting;
  }
  // Download independently of context creation; attach rejection handlers now,
  // while preserving activation's error handling and retry behavior.
  if (sunlit) void loadPhotoLighting().catch(() => {});
  performance.mark('photo:base-assets-start');
  const baseAssets = Promise.all([
    (sunlit ? getDesk().ready().then(({ image, variant }) => ({ texture: new THREE.Texture(image), variant }))
      : deskLoader.loadAsync(lightingAssets + '/desk.webp').then(texture => ({ texture, variant: undefined }))),
    new EXRLoader().loadAsync(`${lightingAssets}/paper-light.exr`), loader.loadAsync(sitePath('/assets/site/display-lut.png')),
  ]);
  void baseAssets.catch(() => {});
  performance.mark('photo:scene-enter');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  performance.mark('photo:webgl-ready');
  const foregroundCompositor = new ForegroundCompositor();
  const textOpacity = { value: 1 };
  const textOffset = { value: 0 };
  const paperBackground = { value: new THREE.Color('#faf8f1') };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = sunlit ? THREE.BasicShadowMap : THREE.PCFShadowMap;
  const gl = renderer.getContext() as DrawableGL;
  const nativeText = 'content' in canvas && typeof canvas.updateElementGeometry === 'function' && typeof gl.texElementSubImage2D === 'function'
    && new URL(location.href).searchParams.get('render') !== 'dom';
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#493a2b');
  const deskScene = new THREE.Scene(); deskScene.background = scene.background;
  scene.background = null;
  const camera = new THREE.PerspectiveCamera(22, 1, .01, 12);
  // Match CSS/preload's same-origin request mode, reusing the same desk image.
  // This comes from the full development version; texture data stays unchanged.
  // Lighting is attached to world positions, so it follows the same physical
  // projection as the table and paper when the single camera approaches.
  const deskView = { value: new THREE.Vector4(.045, 0, .82, .82 / 1.5) }, deskPixels = { value: new THREE.Vector2(1, 1) };
  const clips = new Map<number, Promise<PhotoFallMotion>>();
  function loadClip(index: number) {
    let pending = clips.get(index);
    if (!pending) {
      const startup=getPhotoStartup();
      const payload=startup?.pose.clip===index ? startup.motionPayload : undefined;
      if(payload)startup!.motionPayload=undefined;
      pending = PhotoFallMotion.loadClip(index,startup?.metadata,payload).catch(error => {
        clips.delete(index);
        throw error;
      });
      clips.set(index, pending);
    }
    return pending;
  }
  void opening?.then(prepared => prepared && loadClip(prepared.pose.clip)).catch(() => {});
  const [initialDesk, illumination, display] = await baseAssets;
  let desk = initialDesk.texture;
  desk.needsUpdate = true;
  performance.mark('photo:base-assets-ready');
  desk.colorSpace = THREE.SRGBColorSpace; display.colorSpace = THREE.NoColorSpace;
  display.generateMipmaps = false; display.minFilter = display.magFilter = THREE.LinearFilter;
  illumination.colorSpace = THREE.NoColorSpace;
  const photoSun = { value: null as THREE.Texture | null };
  const photoShadowMode = { value: 0 };
  const deskCasterMin = { value: Array.from({length:24}, () => new THREE.Vector3(2,2,2)) };
  const deskCasterMax = { value: Array.from({length:24}, () => new THREE.Vector3(-2,-2,-2)) };
  const deskCasterWeight = { value: Array(24).fill(0) as number[] };
  let photoEnvironment: THREE.WebGLRenderTarget | undefined;
  const table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: desk, toneMapped: false }));
  function placeDesk(variant?: DeskVariant) {
    table.position.set(variant?.x ?? 0, 0, -.0005);
    table.scale.set(variant?.width ?? 1.6, variant?.height ?? 1.2, 1);
  }
  placeDesk(initialDesk.variant); deskScene.add(table);
  const deskPreview = sunlit ? getDesk().preview : undefined;
  const previewTexture = deskPreview ? new THREE.Texture(deskPreview) : undefined;
  const previewPlane = previewTexture ? new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2),
    new THREE.MeshBasicMaterial({ map: previewTexture, toneMapped: false })) : undefined;
  if (previewTexture && previewPlane && deskPreview) {
    previewTexture.colorSpace = THREE.SRGBColorSpace;
    const previewReady = () => { previewTexture.needsUpdate = true; };
    if (deskPreview.complete && deskPreview.naturalWidth) previewReady();
    else deskPreview.addEventListener('load', previewReady, { once: true });
    previewPlane.position.z = -.00051;
    previewPlane.visible = false; deskScene.add(previewPlane);
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.ShadowMaterial({ opacity: .18, depthWrite: false }));
  if (sunlit) {
    shadow.material.onBeforeCompile = shader => {
      shader.uniforms.sitePhotoSun = photoSun;
      shader.uniforms.siteIllumination = { value: illumination };
      shader.uniforms.sitePhotoShadows = photoShadowMode;
      shader.uniforms.siteCasterMin = deskCasterMin;
      shader.uniforms.siteCasterMax = deskCasterMax;
      shader.uniforms.siteCasterWeight = deskCasterWeight;
      shader.vertexShader = 'varying vec3 siteWorld;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nsiteWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 siteWorld;\nuniform sampler2D sitePhotoSun, siteIllumination;\nuniform float sitePhotoShadows;\n' + shader.fragmentShader;
      shader.fragmentShader = photoSoftShadows(shader.fragmentShader, innerWidth <= 760, photoShadows === 'projected' ? 'pcss' : photoShadowFilter, photoShadows === 'projected');
      shader.fragmentShader = shader.fragmentShader.replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', `
        float strength = opacity;
        if (sitePhotoShadows > 0.5) {
          vec2 uv = clamp((siteWorld.xy + vec2(.8, .6)) / vec2(1.6, 1.2), 0.0, 1.0);
          vec3 fullLight = texture2D(siteIllumination, uv).rgb;
          vec3 directLight = texture2D(sitePhotoSun, uv).rgb;
          float sunlightShare = clamp(dot(directLight, vec3(.2126, .7152, .0722)) / max(.001, dot(fullLight, vec3(.2126, .7152, .0722))), 0.0, .95);
          // Only remove the sun; the sky and room bounce remain in the shadow.
          strength = 1.0 - pow(1.0 - sunlightShare, ${innerWidth <= 760 ? '.30' : '.45'});
        }
        gl_FragColor = vec4(color, strength * (1.0 - getShadowMask()));
      `);
    };
  }
  shadow.position.z = -.0004; shadow.receiveShadow = true; scene.add(shadow);
  const sunDirection = new THREE.Vector3(-3, 1.6, warmSun ? 2.85 : 3.5).normalize();
  const sun = new THREE.DirectionalLight(sunlit ? new THREE.Color(1,.9,.76) : warmSun ? new THREE.Color(1,.86,.72) : new THREE.Color(1,.925,.83), 1.15);
  sun.position.copy(sunDirection).multiplyScalar(3); sun.castShadow = true;
  const shadowMapSize = photoShadows !== 'pcf-contact' ? (innerWidth <= 760 ? 2048 : 4096) : (innerWidth <= 760 ? 1024 : 2048);
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  Object.assign(sun.shadow.camera, { left:-.7, right:.7, top:.65, bottom:-.65, near:.1, far:7 });
  sun.shadow.bias = -.000005; sun.shadow.normalBias = .00002; sun.shadow.radius = 1.5;
  scene.add(sun, sun.target);
  const ambient = new THREE.HemisphereLight('#d5e4f4','#b8a18a', .2); scene.add(ambient);
  const papers = new THREE.Group(), book = new THREE.Group(), photographs = new THREE.Group();
  scene.add(papers, book, photographs);
  papers.scale.setScalar(READING_OBJECT_SCALE);
  book.scale.setScalar(READING_OBJECT_SCALE);
  papers.position.x=book.position.x=READING_ORIGIN_X;
  const letterContact = warmSun ? paperContactShadow(.21, .294, .0026, .24) : undefined;
  if (letterContact) papers.add(letterContact);
  if (warmSun) book.add(paperContactShadow(.434, .276, .0048, .28));
  let surfaces: Surface[] = [], paperPromise: Promise<void> | undefined;
  let activationGeneration=0;
  let suspended=false, activating=false;
  let current: SiteSection = 'photos', framePending = false, raf = 0, disposed = false;
  let frustumHeight = .4, frustumWidth = .6, renders = 0, uploads = 0, sceneId = crypto.randomUUID();
  let paintRetries=0, failed=false, textDirty=true;
  // Only the reading camera moves; paper geometry and the fixed desk camera do not.
  let cameraPose: { x: number; y: number; height: number; z: number } | undefined;
  let cameraTween: { from: { x: number; y: number; height: number; z: number }; start: number } | undefined;
  let cameraView = '', cameraMoving = false;

  const disposables: THREE.Texture[] = [illumination, display];
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const photoTextures = new Map<number, Promise<THREE.Texture>>();
  let photos: Photo[] = [], prints: Print[] = [], photoPromise: Promise<void> | undefined;
  const photoSupports = new Map<Print, PhotoSupport>();
  let photoShadowsDirty = true, photoShadowCasters = 0, photoShadowReceivers = 0, photoSoftReceivers = 0, photoShadowUpdates = 0;
  let cursor = 0, sequence = 0, dropTimer = 0, dropping = false, photoGeneration = 0, failureCount = 0;
  const sampledLocation = new THREE.Vector3(), sampledRotation = new THREE.Quaternion(), yawRotation = new THREE.Quaternion();
  const dom = document.querySelector<HTMLElement>('.site-dom')!;
  const scrollArea = document.querySelector<HTMLElement>('.site-scroll')!;
  const mobile = () => innerWidth <= 760;
  const cap = () => mobile() ? 8 : 12;
  let photoSequence: ReturnType<typeof createPhotoSequence> | undefined, nextPose: Pose | undefined;
  let photoSession = '', nextDropDelay = 0;
  function applyDisplay(material: THREE.MeshStandardMaterial, kind: 'paper' | 'photo' | 'back' | 'cloth' | 'edge', external = false, color?: THREE.Texture, gutter = false, softReceiver?: { value: number }) {
    material.onBeforeCompile = shader => {
      if (kind === 'paper' && external) {
        shader.uniforms.siteTextOpacity = textOpacity;
        shader.uniforms.siteTextOffset = textOffset;
        shader.uniforms.sitePaperBackground = paperBackground;
        shader.fragmentShader = 'uniform float siteTextOpacity, siteTextOffset; uniform vec3 sitePaperBackground;\n' + shader.fragmentShader;
      }
      shader.uniforms.siteDisplay = { value: display }; shader.uniforms.siteIllumination = { value: illumination };
      if (color) shader.uniforms.siteFiber = { value: color };
      shader.uniforms.siteSunDirection = { value: sunDirection };
      shader.uniforms.siteDeskFrame = deskView; shader.uniforms.siteDeskPixels = deskPixels;
      shader.vertexShader = 'varying vec3 siteWorld;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nsiteWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = displayShader + '\nvarying vec3 siteWorld;\nuniform sampler2D siteIllumination;\nuniform sampler2D siteFiber;\nuniform vec3 siteSunDirection;\nuniform vec4 siteDeskFrame;\nuniform vec2 siteDeskPixels;\n' + shader.fragmentShader;
      if (warmSun) shader.fragmentShader = shader.fragmentShader.replace(
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
      );
      if (sunlit && (kind === 'photo' || kind === 'back')) {
        const filter = softReceiver && photoShadows === 'projected' ? 'airborne' : photoShadowFilter;
        if (filter === 'airborne') shader.uniforms.siteSoftPhotoReceiver = softReceiver!;
        shader.fragmentShader = photoSoftShadows(shader.fragmentShader, mobile(), filter);
      }
      if (external) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\ndiffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));\n#endif');
      if (kind === 'paper' && external) shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));',
        `vec2 sitePrintUv = vMapUv - vec2(siteTextOffset, 0.0);
         float sitePrintMask = step(0.0, sitePrintUv.x) * step(sitePrintUv.x, 1.0);
         vec4 sitePrint = sRGBTransferEOTF(texture2D(map, clamp(sitePrintUv, 0.0, 1.0)));
         diffuseColor *= vec4(mix(sitePaperBackground, sitePrint.rgb, siteTextOpacity * sitePrintMask), sitePrint.a);`);
      if (sunlit && (kind === 'photo' || kind === 'back')) {
        shader.uniforms.sitePhotoSun = photoSun;
        shader.fragmentShader = 'uniform sampler2D sitePhotoSun;\n' + shader.fragmentShader;
        const photoField = `
          vec2 photoUv = clamp((siteWorld.xy + vec2(.8, .6)) / vec2(1.6, 1.2), 0.0, 1.0);
          vec2 projected = siteWorld.xy - max(0.0, siteWorld.z) * siteSunDirection.xy / siteSunDirection.z;
          vec2 sunUv = clamp((projected + vec2(.8, .6)) / vec2(1.6, 1.2), 0.0, 1.0);
          vec3 flatSun = texture2D(sitePhotoSun, sunUv).rgb;
          vec3 flatBounce = max(vec3(0.0), texture2D(siteIllumination, photoUv).rgb - texture2D(sitePhotoSun, photoUv).rgb);
          vec3 worldNormal = inverseTransformDirection(geometryNormal, viewMatrix);
          float incidence = max(0.0, dot(worldNormal, siteSunDirection)) / siteSunDirection.z;
          vec3 photoIrradiance = flatBounce * (.25 + .75 * max(0.0, worldNormal.z))
            + flatSun * incidence * getShadowMask();
        `;
        // Preserve the full physical base reflection and clear coat. The old
        // path attenuated base specular by .24 and had no room to reflect.
        shader.fragmentShader = shader.fragmentShader.replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `
          ${photoField}
          vec3 outgoingLight = diffuseColor.rgb * photoIrradiance + totalSpecular;
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
          THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `
            getDirectionalLightInfo(directionalLight, directLight);
            vec2 projectedSun = siteWorld.xy - max(0.0, siteWorld.z) * siteSunDirection.xy / siteSunDirection.z;
            vec3 fieldSun = texture2D(sitePhotoSun, clamp((projectedSun + vec2(.8, .6)) / vec2(1.6, 1.2), 0.0, 1.0)).rgb;
            float windowVisibility = clamp(fieldSun.r / (6.4 * siteSunDirection.z / PI), 0.0, 1.0);
            directLight.color *= (6.4 / 1.15) * windowVisibility;
          `));
        shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = siteAgX(gl_FragColor.rgb);');
        return;
      }
      const fiber = kind === 'paper' ? `
        vec3 fiber = texture2D(siteFiber, vNormalMapUv).rgb;
        float formation = clamp(dot(fiber, vec3(0.333333)) / .46, .82, 1.18);
        ${warmSun ? `
          vec3 lightDirView = mat3(viewMatrix) * siteSunDirection;
          float relief = mix(1.0, clamp(dot(geometryNormal, lightDirView) / siteSunDirection.z, .52, 1.25), .48);
        ` : 'float relief = clamp(dot(geometryNormal, vec3(-.615,.328,.718)) / .718, .74, 1.26);'}
      ` : kind === 'cloth' ? `
        vec2 thread = siteWorld.xy * vec2(3800.0, 4100.0);
        vec2 resolved = 1.0 - smoothstep(vec2(0.75), vec2(2.8), fwidth(thread));
        float formation = 1.0 + 0.028 * dot(cos(thread), resolved);
        float relief = 1.0;
      ` : 'float formation = 1.0; float relief = 1.0;';
      const shadowShare = kind === 'photo' || kind === 'back' ? .37 : .16;
      const diffuseShadow = warmSun ? `mix(1.0, getShadowMask(), ${shadowShare.toFixed(2)})` : '1.0';
      const gutterShade = gutter ? `1.0 - 0.20 * exp(-abs(siteWorld.x - ${READING_ORIGIN_X.toFixed(3)}) / 0.008)`
        : kind === 'cloth' ? `1.0 - 0.36 * exp(-abs(siteWorld.x - ${READING_ORIGIN_X.toFixed(3)}) / 0.0035)` : '1.0';
      shader.fragmentShader = shader.fragmentShader.replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `
        vec2 lightPoint = siteWorld.xy;
        vec2 roomUv = clamp(vec2((lightPoint.x + .8) / 1.6, (lightPoint.y + .6) / 1.2), 0.0, 1.0);
        vec3 siteLight = texture2D(siteIllumination, roomUv).rgb;
        ${fiber}
        vec3 outgoingLight = diffuseColor.rgb * siteLight * formation * relief * (${diffuseShadow}) * (${gutterShade})
          + totalSpecular * ${kind === 'photo' || kind === 'back' ? '.24' : '.08'};
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = siteAgX(gl_FragColor.rgb);');
    };
    material.customProgramCacheKey = () => `site-display-${light}-${kind}-${external}-${gutter}`;
  }
  async function ensurePapers() {
    if (import.meta.env.PUBLIC_RELEASE === 'true') return;
    if (mobile()) return;
    if (!paperPromise) paperPromise = (async () => {
      const [normal, roughness, color] = await Promise.all(['normalgl','roughness','color'].map(kind => loader.loadAsync(sitePath(`/assets/site/washi-${kind}.webp`))));
      if (disposed) { [normal,roughness,color].forEach(t => t.dispose()); return; }
      color.colorSpace = THREE.SRGBColorSpace;
      for (const t of [normal,roughness,color]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(.21/.135, .294 / (.135 * 1536/1191)); t.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy()); }
      disposables.push(normal, roughness, color);
      surfaces = ['site-letter','site-diary-0','site-diary-1'].map((id,index) => {
        const element = document.getElementById(id)!;
        const height = index ? .2625 : .294, cssHeight = index ? 1000 : 1120;
        const geometry = new THREE.PlaneGeometry(.21,height,index?40:24,index?50:32), positions = geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          const x = positions.getX(i), y = positions.getY(i);
          const inner = index ? Math.max(0, ((index === 1 ? x : -x)/.105-(warmSun ? .77 : .9))/(warmSun ? .23 : .1)) : 0;
          const edge = Math.max(0,(Math.abs(x)/.105-.95)/.05);
          // Keep the gutter above the supporting page stack: the former 5.5mm
          // dip cut through its top leaves, exposing disconnected rectangles.
          positions.setZ(i, -.00045*inner*inner + .00045*edge*edge + .0002*(Math.abs(y)/(height/2))**8);
        }
        geometry.computeVertexNormals();
        let raw: WebGLTexture | null = null;
        let texture: THREE.Texture;
        if (nativeText) {
          raw = gl.createTexture(); if (!raw) throw new Error('无法分配正文纹理');
          texture = new THREE.ExternalTexture(raw); texture.colorSpace = THREE.SRGBColorSpace;
          const uv = geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i,1-uv.getY(i));
        } else {
          texture = new THREE.DataTexture(new Uint8Array([250,248,241,255]),1,1); texture.needsUpdate=true;
        }
        const material = new THREE.MeshPhysicalMaterial({ map:texture, normalMap:normal, normalScale:new THREE.Vector2(.75,.75), roughnessMap:roughness, roughness:1, specularIntensity:.06, side:THREE.DoubleSide });
        applyDisplay(material, 'paper', nativeText, color, warmSun && index > 0);
        const mesh = new THREE.Mesh(geometry,material); mesh.position.set(index===1?-.107:index===2?.107:0,0,index?.010:.00065); mesh.castShadow=mesh.receiveShadow=true; papers.add(mesh);
        return {element,mesh,raw,texture,width:0,height:0,cssHeight};
      });
      const coverMaterial = warmSun
        ? new THREE.MeshPhysicalMaterial({ color: '#503039', roughness: .9, specularIntensity: .26 })
        : new THREE.MeshStandardMaterial({ color: '#57323f', roughness: .9 });
      const leafMaterial = warmSun
        ? new THREE.MeshPhysicalMaterial({ color: '#e5e1d5', roughness: 1, specularIntensity: 0 })
        : new THREE.MeshStandardMaterial({ color: '#e5e1d5', roughness: 1 });
      if (warmSun) {
        applyDisplay(coverMaterial, 'cloth');
        applyDisplay(leafMaterial, 'edge');
      }
      for (const x of [-.107,.107]) {
        const coverGeometry = warmSun ? new RoundedBoxGeometry(.22,.276,.003,2,.0012) : new THREE.BoxGeometry(.22,.276,.003);
        const cover = new THREE.Mesh(coverGeometry, coverMaterial);
        cover.position.set(x,0,.001); cover.castShadow = true; cover.receiveShadow = warmSun; book.add(cover);
        for (let layer=0;layer<15;layer++) { const leaf=new THREE.Mesh(new THREE.BoxGeometry(.21-layer*.00004,.267-layer*.00016,.0004),leafMaterial);leaf.position.set(x+Math.sign(x)*.00008*(14-layer),0,.003+layer*.00044);leaf.castShadow=true;leaf.receiveShadow=warmSun;book.add(leaf); }
      }
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(.002,.002,.272,24),coverMaterial); spine.position.z=.002; spine.receiveShadow=warmSun; book.add(spine);
      requestFrame();
    })();
    return paperPromise;
  }
  let readingPreparation: Promise<void> | undefined;
  let readingPrepared = false;
  function prepareReading() {
    if (import.meta.env.PUBLIC_RELEASE === 'true') return Promise.resolve();
    if (mobile() || disposed) return Promise.resolve();
    if (!readingPreparation) readingPreparation = (async () => {
      await ensurePapers();
      if (disposed) return;
      const previousType = renderer.shadowMap.type;
      let programs: Promise<unknown>[];
      try {
        renderer.shadowMap.type = THREE.PCFShadowMap;
        programs = [foregroundCompositor.prepare(renderer, [papers, book], camera, scene)];
      } finally { renderer.shadowMap.type = previousType; }
      await Promise.all(programs);
      readingPrepared = true;
    })().catch(error => { readingPreparation = undefined; throw error; });
    return readingPreparation;
  }
  function updateCamera() {
    const w=canvas.clientWidth || innerWidth,h=canvas.clientHeight || innerHeight, aspect=w/h, state=reader()?.active()?reader()!.state():undefined;
    const reading = state && current!=='photos' && state.view==='reading' && !mobile();
    const deskFrame=deskLayout(w,h);
    const layout=current==='photos'?undefined:paperLayout(current,reading?'reading':'overview',w,h);
    const targetHeight = mobile() ? MOBILE_DESK_HEIGHT : layout?.height ?? deskFrame.height;
    const targetY = layout&&!mobile() ? layout.pageHeight/2-targetHeight/2+layout.top*targetHeight/h-scrollY*targetHeight/h : 0;
    const targetX = reading ? READING_ORIGIN_X + (current==='elma' ? (state.side===0?-.107:.107)*READING_OBJECT_SCALE : 0) : deskFrame.x;
    const target={x:targetX,y:targetY,height:targetHeight,z:reading?(current==='elma'?.010:.00065)*READING_OBJECT_SCALE:0};
    const key=current==='photos'||mobile()?current:`${current}:${state?.view}:${state?.side}`;
    if(cameraView!==key) {
      // A section change gets its own foreground transition. Camera interpolation
      // is reserved for looking closer / returning to the complete paper.
      const sameSection=cameraView.split(':')[0]===current;
      cameraTween=sameSection&&cameraPose&&!reduced.matches?{from:{...cameraPose},start:performance.now()}:undefined;
      cameraView=key;
    }
    let pose=target;
    if(cameraTween) {
      const t=Math.min(1,(performance.now()-cameraTween.start)/520),eased=t*t*(3-2*t);
      pose={x:THREE.MathUtils.lerp(cameraTween.from.x,target.x,eased),y:THREE.MathUtils.lerp(cameraTween.from.y,target.y,eased),height:THREE.MathUtils.lerp(cameraTween.from.height,target.height,eased),z:THREE.MathUtils.lerp(cameraTween.from.z,target.z,eased)};
      if(t===1)cameraTween=undefined;
    }
    cameraMoving=Boolean(cameraTween);cameraPose=pose;
    frustumHeight=pose.height;frustumWidth=frustumHeight*aspect;
    // Dolly a fixed-FOV lens toward the paper plane. No paper/group scaling is
    // involved, and the actual paper elevation defines the projection distance.
    camera.fov=22;
    const distance=frustumHeight/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    camera.aspect=aspect;camera.position.set(pose.x,pose.y,pose.z+distance);camera.up.set(0,1,0);camera.lookAt(pose.x,pose.y,0);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    if(mobile())deskView.value.set(pose.x,pose.y,frustumWidth,frustumHeight);else deskView.value.set(deskFrame.x,0,deskFrame.width,deskFrame.height);
    scrollArea.style.height=`${layout&&!mobile()?layout.scrollHeight:h}px`;
  }
  function syncText(geometryOnly = false) {
    if (import.meta.env.PUBLIC_RELEASE === 'true') {
      papers.visible = book.visible = false;
      photographs.visible = current === 'photos';
      return;
    }
    const state=reader()?.active()?reader()!.state():undefined;
    const phoneReading=mobile() && current!=='photos';
    canvas.hidden=phoneReading;
    papers.visible=current!=='photos'&&!mobile();book.visible=current==='elma'&&!mobile();photographs.visible=current==='photos';
    if (letterContact) letterContact.visible = current === 'letters';
    for(const surface of surfaces) {
      const visible=current==='letters'?surface.cssHeight===1120:current==='elma'?surface.cssHeight===1000:false;
      surface.mesh.visible=visible&&!mobile();
      if(!visible||mobile()) continue;
      const height=surface.cssHeight===1120?.294:.2625;
      const matrix=new THREE.Matrix4().set(.21/800,0,0,-.105,0,-height/surface.cssHeight,0,height/2,0,0,1,0,0,0,0,1);
      const viewport=new THREE.Matrix4().set(canvas.clientWidth/2,0,0,canvas.clientWidth/2,0,-canvas.clientHeight/2,0,canvas.clientHeight/2,0,0,1,0,0,0,0,1);
      const transform=viewport.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(surface.mesh.matrixWorld).multiply(matrix);
      // The paper plane has constant homogeneous W. Normalize to CSS-pixel
      // affine coordinates so native selection and the GPU projection agree.
      transform.multiplyScalar(1 / transform.elements[15]);
      const e=transform.elements;
      if(nativeText && geometryOnly)canvas.updateElementGeometry(surface.element,{canvasTransform:new DOMMatrix([e[0],e[1],e[4],e[5],e[12],e[13]])});
      else if(!nativeText) {
        const top=new THREE.Vector3(-.105,height/2,0).applyMatrix4(surface.mesh.matrixWorld).project(camera);
        const bottom=new THREE.Vector3(.105,-height/2,0).applyMatrix4(surface.mesh.matrixWorld).project(camera);
        const scale=(bottom.x-top.x)*canvas.clientWidth/2/800;
        surface.element.style.transform=`translate(${(top.x+1)*canvas.clientWidth/2}px,${(1-top.y)*canvas.clientHeight/2}px) scale(${scale})`;
      }
      if(!nativeText||geometryOnly)continue;
      // Reuse the current text texture throughout the camera move. Rasterising
      // and reallocating both pages every frame stalls the main thread/GPU.
      if(cameraMoving && surface.width>0 && !textDirty)continue;
      renderer.resetState();gl.bindTexture(gl.TEXTURE_2D,surface.raw);
      const projected=height*READING_OBJECT_SCALE/frustumHeight*canvas.clientHeight/surface.cssHeight;
      const size=textRasterSize(800,surface.cssHeight, state?.view==='reading'&&current==='elma'&&surface!==surfaces[state.side+1]?Math.min(projected,.65):projected,canvas,renderer.capabilities.maxTextureSize,state?.view==='overview'?2.5:1.25);
      if(!textDirty && surface.width===size.width && surface.height===size.height)continue;
      if(surface.width!==size.width||surface.height!==size.height) {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,size.width,size.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        surface.width=size.width;surface.height=size.height;
      }
      gl.texElementSubImage2D(gl.TEXTURE_2D,0,0,0,surface.element,size); uploads++;
    }
    if(!geometryOnly)textDirty=false;
  }
  function requestFrame() {
    if(suspended||disposed||failed||document.hidden||framePending)return;
    framePending=true;
    if(nativeText)canvas.requestPaint();else raf=requestAnimationFrame(draw);
  }
  function selectLivePhotoShadows() {
    const { casters, receivers, softReceivers } = selectPhotoShadows(
      prints.map(print => print.fadeStart === undefined ? print.shadowFootprint : undefined),
      prints.map(print => print.progress < 1),
    );
    // Keep desk casters until their post-settle transition has finished.
    prints.forEach((print, index) => {
      if (print.fadeStart === undefined && (print.shadowBlend ?? 0) < 1) casters.add(index);
    });
    photoShadowCasters = casters.size; photoShadowReceivers = receivers.size;
    photoSoftReceivers = softReceivers.size;
    prints.forEach((print, index) => {
      print.softReceiver.value = softReceivers.has(index) ? 1 : 0;
      for (const face of print.mesh.children) if (face instanceof THREE.Mesh && face !== print.deskShadow) {
        face.castShadow = casters.has(index);
        face.receiveShadow = receivers.has(index);
      }
    });
  }
  function updateDeskShadowBlend() {
    // Finish the authored bounce, hold for 120 ms, then fade for 300 ms.
    const now = performance.now();
    scene.updateMatrixWorld(true);
    sun.shadow.updateMatrices(sun);
    deskCasterWeight.value.fill(0);
    const point = new THREE.Vector3();
    let transitioning = false;
    prints.forEach((print, index) => {
      if (print.progress < 1) print.settledAt = undefined;
      else print.settledAt ??= now;
      const blend = print.progress < 1 ? 0 : reduced.matches ? 1
        : THREE.MathUtils.smoothstep(now - print.settledAt!, 120, 420);
      if ((blend < 1) !== ((print.shadowBlend ?? 0) < 1)) photoShadowsDirty = true;
      print.shadowBlend = blend;
      if (print.deskShadow) print.deskShadow.material.uniforms.settledBlend.value = blend;
      transitioning ||= blend < 1 && print.progress === 1;
      if (index >= 24) return;
      const min = deskCasterMin.value[index].set(Infinity,Infinity,Infinity);
      const max = deskCasterMax.value[index].set(-Infinity,-Infinity,-Infinity);
      const vertices = print.geometry.attributes.position;
      for (let i=0;i<vertices.count;i++) {
        point.fromBufferAttribute(vertices,i).applyMatrix4(print.mesh.matrixWorld).applyMatrix4(sun.shadow.matrix);
        min.min(point); max.max(point);
      }
      // Include depth bias and the thin reverse face in the caster bounds.
      min.addScalar(-.00015); max.addScalar(.00015);
      deskCasterWeight.value[index] = print.fadeStart === undefined ? 1-blend : 0;
    });
    return transitioning;
  }
  function draw() {
    framePending=false;
    if(suspended||disposed||document.hidden||activating)return;
    if(current!=='photos'&&!mobile() && (!reader()?.active() || reader()!.state().section!==current))return;
    updateCamera();scene.updateMatrixWorld(true);
    try {
      syncText();paintRetries=0;
    } catch(error) {
      // Moving an article back from mobile DOM invalidates its cached paint
      // record until the next browser paint. Keep the previous frame meanwhile.
      if(error instanceof DOMException && error.name==='InvalidStateError' && /No cached paint record|nearest ancestor <canvas>/.test(error.message) && ++paintRetries<=3) {
        requestAnimationFrame(requestFrame);return;
      }
      failed=true;
      console.error('正文绘制失败，切换为纸面阅读。',error);
      window.dispatchEvent(new CustomEvent('site-render-failed'));return;
    }
    renderer.resetState();
    let moving=false;
    if(current==='photos')for(const print of [...prints]) {
      if(print.progress<1) {
        // Every pose is sampled afresh and projected against the complete overlap
        // regions. Intermediate projections are discarded by the next sample;
        // solve the displayed pose once instead of amplifying slow frames.
        print.progress=print.motion.progressAt(print.pose.clip,performance.now()-print.start,1,false);
        print.substeps=1;
        place(print,prints.indexOf(print));
        moving ||= print.progress<1;
      }
      if(print.fadeStart!==undefined) {
        const opacity=photoFadeOpacity(performance.now(),print.fadeStart,reduced.matches?200:1500);
        print.front.opacity=print.back.opacity=opacity;
        if(print.deskShadow)print.deskShadow.material.uniforms.opacity.value=opacity;
        // A nearly transparent print must also stop casting an opaque shadow.
        print.mesh.traverse(object=>{if(object instanceof THREE.Mesh && object.castShadow){object.castShadow=false;photoShadowsDirty=true;}});
        if(opacity===0)removePrint(print);else moving=true;
      }
    }
    if (current === 'photos' && photoShadows === 'projected') moving = updateDeskShadowBlend() || moving;
    if(!canvas.hidden){
      photoShadowMode.value = current === 'photos' && photoSun.value ? 1 : 0;
      const projectedPhotos = current === 'photos' && photoShadows === 'projected';
      const nextShadowType = sunlit && current === 'photos' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
      const shadowTypeChanged = renderer.shadowMap.type !== nextShadowType;
      renderer.shadowMap.type = nextShadowType;
      if(projectedPhotos && photoShadowsDirty)selectLivePhotoShadows();
      shadow.visible = !projectedPhotos || photoShadowCasters > 0;
      // Airborne cards and overlaps need live shadows. Camera and UI paints
      // reuse the map once geometry and lifetime stop changing.
      const updateShadows = projectedPhotos
        ? photoShadowCasters > 0 && (photoShadowsDirty || shadowTypeChanged || !sun.shadow.map || sun.shadow.needsUpdate)
        : current === 'photos' || shadowTypeChanged || renderer.shadowMap.needsUpdate;
      renderer.getDrawingBufferSize(deskPixels.value);
      renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=updateShadows;
      sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=updateShadows;
      const firstPhotoFrame = current === 'photos' && prints.length > 0 && !performance.getEntriesByName('photo:first-render-end').length;
      if(firstPhotoFrame)performance.mark('photo:first-render-start');
      if (previewPlane) previewPlane.visible = document.documentElement.dataset.deskUnderlay === 'true' && Boolean(deskPreview?.naturalWidth);
      renderer.autoClear=true;renderer.render(deskScene,camera);
      renderer.autoClear=false;renderer.clearDepth();foregroundCompositor.render(renderer,scene,camera);renderer.autoClear=true;
      if(projectedPhotos) {
        if(updateShadows && !sun.shadow.needsUpdate)photoShadowUpdates++;
        if(!photoShadowCasters || !sun.shadow.needsUpdate)photoShadowsDirty=false;
      }
      if(firstPhotoFrame)performance.mark('photo:first-render-end');
      renders++;if(nativeText)syncText(true);
      canvas.setAttribute('data-frame-ready', '');
    }
    document.documentElement.dataset.siteSceneReady='true';
    if(current!=='photos'&&!canvas.hidden&&!cameraMoving)window.dispatchEvent(new Event('site-scene-painted'));
    if(moving||cameraMoving)requestFrame();
  }
  if(nativeText)canvas.addEventListener('paint',draw);
  function photoTexture(index:number) {
    const photo = photos[index];
    const startup=getPhotoStartup();
    const source = startup?.pose.photo===index ? startup.source : !mobile() && devicePixelRatio > 1.5 ? photo.highSrc ?? photo.src : photo.src;
    if(!photoTextures.has(index))photoTextures.set(index,loader.loadAsync(source).then(t=>{if(disposed){t.dispose();throw Error('Scene closed');}t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;}).catch(error=>{photoTextures.delete(index);throw error;}));
    return photoTextures.get(index)!;
  }
  function samplePose(print: Print) {
    const points=mobile()?phonePoints:desktopPoints,[x,y,angle]=points[print.pose.slot%points.length];
    const width=mobile()?Math.min(.21,Math.max(.145,frustumWidth*.62)):DESKTOP_PHOTO_WORLD_WIDTH,height=width*photos[print.pose.photo].height/photos[print.pose.photo].width;
    print.motion.sample(print.pose.clip,print.progress,print.geometry.attributes.position.array as Float32Array,sampledLocation,sampledRotation);
    if (sunlit) {
      const settle = THREE.MathUtils.smoothstep(print.progress, .86, 1);
      const position = print.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        const curl = .0007 * (2 * position.getX(i)) ** 6 + .00035 * (2 * position.getY(i)) ** 8;
        position.setZ(i, position.getZ(i) + settle * curl / width);
      }
    }
    const direction=x<0?-1:1;sampledLocation.x*=direction;sampledRotation.y*=direction;sampledRotation.z*=direction;
    const yaw=angle+print.pose.turn;
    print.mesh.position.set(x*frustumWidth+width*(sampledLocation.x*Math.cos(yaw)-sampledLocation.y*Math.sin(yaw)),y*frustumHeight+width*(sampledLocation.x*Math.sin(yaw)+sampledLocation.y*Math.cos(yaw)),photoRestHeight+sampledLocation.z*width);
    print.mesh.scale.set(width,height,width);yawRotation.setFromAxisAngle(new THREE.Vector3(0,0,1),yaw);print.mesh.quaternion.multiplyQuaternions(yawRotation,sampledRotation);
    if (print.screenEntry) {
      // The recorded release is above the camera. Keep that opening segment
      // above the top view plane, then smoothly join the authored trajectory
      // once the photo is safely in front of the lens. This changes only the
      // desktop opening's screen entry, never its landing or contact motion.
      const blend = THREE.MathUtils.smoothstep(print.mesh.position.z, camera.position.z * .25, camera.position.z * .8);
      if (blend > 0) {
        const point = new THREE.Vector3();
        const vertices = print.geometry.attributes.position;
        const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        let clearance = 0;
        for (let i = 0; i < vertices.count; i++) {
          point.fromBufferAttribute(vertices, i).multiply(print.mesh.scale).applyQuaternion(print.mesh.quaternion).add(print.mesh.position);
          const top = camera.position.y + Math.max(camera.near, camera.position.z - point.z) * tangent;
          clearance = Math.max(clearance, top - point.y);
        }
        print.mesh.position.y += (clearance + frustumHeight * .05) * blend;
      }
    }
    print.mesh.updateMatrix();
  }
  function openingOffset(print: Print) {
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    const point = new THREE.Vector3(), bounds = new THREE.Box3();
    const vertices = print.geometry.attributes.position;
    const duration = print.motion.duration(print.pose.clip);
    for (let elapsed = 0; elapsed < duration; elapsed += 60) {
      print.progress = elapsed / duration;
      samplePose(print);
      bounds.makeEmpty();
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(print.mesh.matrix);
        if (print.screenEntry) bounds.expandByPoint(point);
        else if (frustum.containsPoint(point)) return Math.max(0, elapsed - 150);
      }
      // A triangle can cover the viewport even when none of its vertices are
      // inside it. Use a conservative surface bound so entry is never skipped.
      if (print.screenEntry && frustum.intersectsBox(bounds)) return Math.max(0, elapsed - 150);
    }
    return 0;
  }
  function place(print:Print,rank:number) {
    samplePose(print);
    const width = print.mesh.scale.x;
    // Solve the whole overlapping triangle regions, not just sampled vertices.
    // Move contact vertices locally in world Z, preserving the authored pose
    // and edge curl away from contact instead of raising the entire card.
    const vertices = print.geometry.attributes.position;
    const worldPoints=Array.from({length:vertices.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(vertices,i).applyMatrix4(print.mesh.matrix));
    const reverseOffset=new THREE.Vector3(0,0,-.001*width).applyQuaternion(print.mesh.quaternion);
    // Build a support only when a newer print needs it. Falling prints change
    // every frame; indexing their triangles before anyone uses them is wasted.
    const supports=prints.slice(0,rank).map(older=>{
      let surface=photoSupports.get(older);
      if(!surface){
        const offset=new THREE.Vector3(0,0,-.001*older.mesh.scale.x).applyQuaternion(older.mesh.quaternion);
        surface=new PhotoSupport(older.geometry,older.mesh.matrix,offset);
        photoSupports.set(older,surface);
      }
      return surface;
    });
    const contact=resolvePhotoContacts(worldPoints,print.geometry.index!.array,supports,reverseOffset,-.00037);
    print.contacts=contact.contacts;print.maxPenetration=contact.maxPenetration;
    const inverse=print.mesh.matrix.clone().invert();
    const footprint:PhotoShadowFootprint={left:Infinity,right:-Infinity,bottom:Infinity,top:-Infinity,minZ:Infinity,maxZ:-Infinity};
    worldPoints.forEach((point,i)=>{
      const x=point.x-point.z*sunDirection.x/sunDirection.z,y=point.y-point.z*sunDirection.y/sunDirection.z;
      footprint.left=Math.min(footprint.left,x);footprint.right=Math.max(footprint.right,x);
      footprint.bottom=Math.min(footprint.bottom,y);footprint.top=Math.max(footprint.top,y);
      footprint.minZ=Math.min(footprint.minZ,point.z);footprint.maxZ=Math.max(footprint.maxZ,point.z);
      point.applyMatrix4(inverse);vertices.setXYZ(i,point.x,point.y,point.z);
    });
    print.shadowFootprint=footprint;photoShadowsDirty=true;
    photoSupports.delete(print);
    print.geometry.attributes.position.needsUpdate=true;print.geometry.computeVertexNormals();
    print.front.opacity=print.back.opacity=print.fadeStart===undefined?1:photoFadeOpacity(performance.now(),print.fadeStart,reduced.matches?200:1500);
    if(print.deskShadow)print.deskShadow.material.uniforms.opacity.value=print.front.opacity;
  }
  function removePrint(print:Print) {
    const rank=prints.indexOf(print);if(rank<0)return;
    photographs.remove(print.mesh);print.geometry.dispose();print.front.dispose();print.back.dispose();
    print.deskShadow?.material.dispose();
    prints.splice(rank,1);
    photoShadowsDirty=true;
    photoSupports.delete(print);
    // Recompute local support after retirement; there are no fixed stack slots.
    for(let index=rank;index<prints.length;index++)place(prints[index],index);
  }
  async function makePrint(pose:Pose,falling:boolean,generation:number) {
    performance.mark('photo:print-assets-start');
    const [texture, motion] = await Promise.all([photoTexture(pose.photo), loadClip(pose.clip)]);
    if(generation!==photoGeneration||disposed||current!=='photos')return;
    performance.mark('photo:print-assets-ready');
    // Keep both faces in the opaque depth-tested queue. Alpha hashing handles
    // retirement without transparent-object sorting or depth-write holes.
    const geometry=new THREE.PlaneGeometry(1,1,...motion.meta.segments),front=new THREE.MeshPhysicalMaterial({map:texture,roughness:.44,specularIntensity:.20,clearcoat:.05,clearcoatRoughness:.36,alphaHash:true});
    const back=new THREE.MeshPhysicalMaterial({color:'#e9e6dc',roughness:.85,side:THREE.BackSide,alphaHash:true});
    if (photoEnvironment) {
      front.envMap = back.envMap = photoEnvironment.texture;
      // Blender's Specular IOR Level is neutral at .5, Three's multiplier at 1.
      // Match Blender's own glTF exporter: .20 * 2 = .40, with the same IOR.
      front.specularIntensity = .40;
      front.envMapIntensity = back.envMapIntensity = 1;
      front.ior = 1.47;
    }
    const softReceiver = { value: 0 };
    applyDisplay(front,'photo',false,undefined,false,softReceiver);
    applyDisplay(back,'back',false,undefined,false,softReceiver);
    const group=new THREE.Group(),a=new THREE.Mesh(geometry,front),b=new THREE.Mesh(geometry,back);a.castShadow=a.receiveShadow=true;b.castShadow=true;b.receiveShadow=warmSun;b.position.z=-.001;group.add(a,b);
    const deskShadow = photoShadows !== 'pcss' && photoSun.value
      ? createPhotoProjectedShadow(geometry,sunDirection,illumination,photoSun.value,mobile(),photoShadows==='pcf-contact') : undefined;
    if(deskShadow)group.add(deskShadow);
    if (prints.length === 0) {
      // The first projected photo has no other photo to receive a shadow from.
      // Compile its actual first-frame variants together instead of blocking
      // once per material inside renderer.render(). Keep the animation clock
      // and live scene untouched until preparation finishes.
      if (photoShadows === 'projected') a.receiveShadow = b.receiveShadow = false;
      performance.mark('photo:programs-start');
      try {
        await Promise.all([
          renderer.compileAsync(group, camera, scene),
          renderer.compileAsync(shadow, camera, scene),
          renderer.compileAsync(deskScene, camera),
        ]);
      } catch (error) {
        geometry.dispose(); front.dispose(); back.dispose(); deskShadow?.material.dispose();
        throw error;
      }
      performance.mark('photo:programs-ready');
      if(generation!==photoGeneration||disposed||current!=='photos') {
        geometry.dispose(); front.dispose(); back.dispose(); deskShadow?.material.dispose();
        return;
      }
    }
    photographs.add(group);
    const print:Print={pose,motion,mesh:group,geometry,front,back,softReceiver,deskShadow,start:performance.now(),progress:falling?0:1,screenEntry:falling&&prints.length===0&&!mobile()};
    if (falling && prints.length === 0) {
      const offset = openingOffset(print);
      print.progress = offset / print.motion.duration(pose.clip);
      print.start = performance.now() - offset;
    }
    prints.push(print);
    place(print, prints.length - 1);
    if(falling)document.documentElement.dataset.photoOpening=prints.filter(item=>item.fadeStart===undefined).length>=5?'crowded':'started';
    performance.mark('photo:print-ready');
    if(falling)window.dispatchEvent(new Event('site-photo-started'));
    return print;
  }
  let openingPose: Pose | undefined;
  let openingSequence: ReturnType<typeof createPhotoSequence> | undefined;
  async function ensurePhotos() {
    if(!photoPromise)photoPromise=(async()=>{
      const catalogRequest = async () => {
        const prepared = await opening;
        const startup=getPhotoStartup();
        openingSequence = prepared?.sequence;
        openingPose = prepared?.pose;
        if (startup) return startup.photos;
        if (prepared) return prepared.photos;
        const response = await fetch(sitePath('/assets/photos-study/manifest.json'));
        if (!response.ok) throw new Error('照片清单未能载入');
        return response.json() as Promise<Photo[]>;
      };
      const [manifest, lighting] = await Promise.all([
        catalogRequest(),
        sunlit && !photoEnvironment ? loadPhotoLighting() : undefined,
      ]);
      performance.mark('photo:lighting-loaded');
      photos = manifest;
      if (lighting) {
        const [probe, direct] = lighting;
        if (disposed) { probe.dispose(); direct.dispose(); return; }
        probe.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        performance.mark('photo:pmrem-start');
        try { photoEnvironment = pmrem.fromEquirectangular(probe); performance.mark('photo:pmrem-ready'); }
        finally { pmrem.dispose(); probe.dispose(); }
        direct.colorSpace = THREE.NoColorSpace;
        photoSun.value = direct;
        disposables.push(direct);
      }
    })().catch(error=>{photoPromise=undefined;photoLighting=undefined;throw error;});
    return photoPromise;
  }
  function schedule(delay=photoSequence?.delay()??7200) {
    clearTimeout(dropTimer);nextDropDelay=delay;
    if(!suspended&&current==='photos'&&!document.hidden&&!disposed)dropTimer=window.setTimeout(()=>void drop(),delay);
  }
  function trimTextures() {
    const needed=new Set([...prints.map(p=>p.pose.photo),...(nextPose?[nextPose.photo]:[])]);
    for(const[index,texture]of photoTextures)if(!needed.has(index)){
      photoTextures.delete(index);void texture.then(value=>value.dispose()).catch(()=>{});
    }
  }
  async function resetPhotos() {
    settle();const generation=photoGeneration;
    await ensurePhotos();
    if(disposed||generation!==photoGeneration||current!=='photos')return;
    for(const print of [...prints])removePrint(print);
    delete document.documentElement.dataset.photoOpening;
    const startup=takePhotoStartup();
    photoSequence=startup?.sequence ?? openingSequence ?? createPhotoSequence(photos.length,cap(),allowedClips);
    openingSequence=undefined; opening=undefined;
    photoSession=crypto.randomUUID();sequence=0;failureCount=0;
    nextPose=startup?.pose ?? openingPose ?? photoSequence.next(); openingPose=undefined;cursor=nextPose.photo;
    trimTextures();requestFrame();
    void photoTexture(cursor).catch(()=>{});
    schedule(photoSequence.delay(true));
  }
  async function drop() {
    if(dropping||!nextPose||current!=='photos'||document.hidden||disposed)return;
    dropping=true;const generation=photoGeneration;
    try {
      const points=mobile()?phonePoints:desktopPoints;
      const activeBefore=prints.filter(item=>item.fadeStart===undefined);
      // At capacity, reuse the oldest card's place, never a newer occupied one.
      const retiring=activeBefore.length>=cap()?activeBefore[0]:undefined;
      const occupied=activeBefore.filter(item=>item!==retiring);
      const available=points.map((_,index)=>index).filter(index=>!occupied.some(item=>item.pose.slot===index));
      let slot=nextPose.slot;
      let best=-Infinity;
      for(const candidate of available) {
        const [x,y]=points[candidate];
        // Prefer separation from recent cards; keep the shuffled choice on ties.
        const clearance=occupied.length?Math.min(...occupied.slice(-5).map(item=>{
          const [px,py]=points[item.pose.slot];
          return Math.hypot((x-px)*frustumWidth,(y-py)*frustumHeight);
        })):0;
        const score=clearance+(candidate===nextPose.slot?1e-6:0);
        if(score>best){best=score;slot=candidate;}
      }
      const pose={...nextPose,slot};
      const print=await makePrint(pose,true,generation);
      if(!print)return;
      // Keep the retired image alive for the fade; dispose only at opacity zero.
      const active=prints.filter(item=>item.fadeStart===undefined);
      while(active.length>cap())active.shift()!.fadeStart=performance.now();
      sequence++;failureCount=0;
      nextPose=photoSequence!.next();cursor=nextPose.photo;
      if(document.hidden){print.progress=1;place(print,prints.length-1);}
      requestFrame();schedule();trimTextures();
      void loadClip(nextPose.clip).catch(() => {});
      void photoTexture(cursor).catch(()=>{});
    } catch(error) {
      console.warn('照片暂未就绪，保留当前桌面。',error);
      if(generation===photoGeneration){if(++failureCount>=3){nextPose=photoSequence!.next();cursor=nextPose.photo;failureCount=0;}schedule();}
    } finally {
      dropping=false;
      // A reset can finish while an old texture request is still in flight.
      // Give the new session a timer if its first drop was blocked by that request.
      if(generation!==photoGeneration&&current==='photos'&&nextPose&&!disposed)schedule(photoSequence?.delay(true));
    }
  }
  function settle() {
    if(disposed)return;photoGeneration++;clearTimeout(dropTimer);
    for(const print of [...prints]){
      if(print.fadeStart!==undefined)removePrint(print);
      else {print.progress=1;place(print,prints.indexOf(print));}
    }
  }
  async function activate(section:SiteSection) {
    suspended=false;
    const ticket=++activationGeneration;
    activating=true;settle();current=section;canvas.removeAttribute('data-frame-ready');canvas.hidden=mobile()&&section!=='photos';updateCamera();
    if(section==='photos'){await resetPhotos();if(ticket!==activationGeneration)return;}
    else if(!mobile()) {
      await prepareReading();
      if(ticket!==activationGeneration||disposed)return;
      for(const surface of surfaces) {
        const host=nativeText?canvas:dom;
        if(nativeText)surface.element.style.removeProperty('transform');
        if(surface.element.parentElement!==host)host.append(surface.element);
      }
    }
    activating=false;renderer.shadowMap.needsUpdate=true;
    resize();requestFrame();
  }
  function resize() {
    textDirty=true;
    if(mobile()){renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(2_000_000/(innerWidth*innerHeight))));renderer.setSize(innerWidth,innerHeight,false);}else sizeReadingCanvas(renderer,innerWidth,innerHeight);
    updateCamera();prints.forEach(place);requestFrame();
  }
  window.addEventListener('resize',resize);window.addEventListener('scroll',requestFrame,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)settle();else{requestFrame();if(current==='photos')schedule();}});
  reduced.addEventListener('change',()=>{settle();requestFrame();if(current==='photos')schedule();});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();settle();document.documentElement.dataset.siteSceneReady='lost';window.dispatchEvent(new CustomEvent('site-render-failed'));});
  window.addEventListener('pagehide',event=>{
    settle();if(event.persisted)return;disposed=true;cancelAnimationFrame(raf);
    textObserver.disconnect();document.fonts.removeEventListener('loadingdone',invalidateText);
    unsubscribeTransitions();unsubscribeDesk?.();desk.dispose();previewTexture?.dispose();foregroundCompositor.dispose();
    if (!photoEnvironment) void photoLighting?.then(textures => textures.forEach(texture => texture.dispose())).catch(() => {});
    photoEnvironment?.dispose();
    for(const print of [...prints])removePrint(print);
    for(const root of [scene,deskScene])root.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});
    surfaces.forEach(s=>{s.texture.dispose();if(s.raw)gl.deleteTexture(s.raw);});disposables.forEach(t=>t.dispose());photoTextures.forEach(p=>void p.then(t=>t.dispose()).catch(()=>{}));sun.shadow.dispose();renderer.dispose();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted){requestFrame();if(current==='photos')schedule();}});
  const invalidateText=()=>{textDirty=true;requestFrame();};
  const textObserver=new MutationObserver(invalidateText);
  // Child and text changes cover pagination, language and font reflow. Ignore
  // projection styles, which change each frame in the DOM-compatible renderer.
  for(const paper of document.querySelectorAll('.site-paper'))textObserver.observe(paper,{childList:true,characterData:true,subtree:true});
  document.fonts.addEventListener('loadingdone',invalidateText);
  document.addEventListener('selectionchange',invalidateText);
  const unsubscribeTransitions = siteTransitions.subscribe(state => {
    textOpacity.value = state.kind === 'text' ? state.opacity : 1;
    textOffset.value = state.kind === 'text' ? state.offset / 800 : 0;
    requestFrame();
  });
  const unsubscribeDesk = sunlit ? getDesk().subscribe(({ image, variant }) => {
    if (desk.image === image || disposed) return;
    const previous = desk;
    desk = new THREE.Texture(image);
    desk.colorSpace = THREE.SRGBColorSpace; desk.needsUpdate = true;
    table.material.map = desk; placeDesk(variant);
    previous.dispose(); requestFrame();
  }) : undefined;
  const debugPhotoContacts = new URLSearchParams(location.search).has('photoContacts');
  return { activate, prepareReading, resetPhotos, suspend(){ suspended=true; ++activationGeneration; settle(); cancelAnimationFrame(raf); framePending=false; canvas.hidden=true; canvas.removeAttribute('data-frame-ready'); }, refresh:requestFrame, resize,
    inspect(){const frame=deskLayout(canvas.clientWidth||innerWidth,canvas.clientHeight||innerHeight);return{sceneId,section:current,nativeText,readingPrepared,sharedHeight:frame.height,sharedWidth:frame.width,camera:camera.position.toArray(),deskCamera:camera.position.toArray(),deskRenderCamera:camera.position.toArray(),sharedCamera:true,contentHeight:frustumHeight,cameraMoving,cameraFov:camera.fov,paperPositions:surfaces.map(s=>s.mesh.position.toArray()),paperScales:surfaces.map(s=>s.mesh.scale.toArray()),gutterClearance:surfaces.filter(s=>s.cssHeight===1000).map(s=>s.mesh.position.z+Math.min(...Array.from((s.mesh.geometry as THREE.PlaneGeometry).attributes.position.array).filter((_,i)=>i%3===2))-(.003+14*.00044+.0002)),propsVisible:false,deskExposureEV:0,paperExposureEV:0,photoExposureEV:0,deskSize:[1.6,1.2],deskTexture:{url:desk.image?.currentSrc||desk.image?.src,width:desk.image?.width,height:desk.image?.height},deskRepeat:desk.repeat.toArray(),deskOffset:desk.offset.toArray(),renders,uploads,prints:prints.length,cursor,sequence,
      photoShadowBlends:prints.map(p=>p.shadowBlend??0),photoShadows,shadowMapSize,photoShadowCasters,photoShadowReceivers,photoSoftReceivers,photoShadowUpdates,photoSession,photoOrder:photoSequence?.order??[],photoPoses:prints.map(p=>({...p.pose,opacity:p.front.opacity,progress:p.progress,z:p.mesh.position.z,contacts:p.contacts,maxPenetration:p.maxPenetration,substeps:p.substeps,transparent:p.front.transparent})),
      photoGeometry:debugPhotoContacts?prints.map(p=>({
        vertices:Array.from({length:p.geometry.attributes.position.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(p.geometry.attributes.position,i).applyMatrix4(p.mesh.matrix).toArray()),
        indices:Array.from(p.geometry.index!.array), reverseOffset:new THREE.Vector3(0,0,-.001*p.mesh.scale.z).applyQuaternion(p.mesh.quaternion).toArray(),
      })):undefined,
      fadingPhotos:prints.filter(p=>p.fadeStart!==undefined).length,nextDropDelay,photos:photos.map(p=>p.id),clips:allowedClips,photoWidths:prints.map(p=>p.mesh.scale.x),paperWidths:surfaces.map(s=>(s.mesh.geometry as THREE.PlaneGeometry).parameters.width),textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries};},
  };
}
export type SiteScene = Awaited<ReturnType<typeof createSiteScene>>;
