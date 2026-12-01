import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

// Adapted from yorushika_3d_web/src/desk-light.ts and src/v17/scene.ts.
// Preserve Z-up reading geometry and its HTML hit testing. Only lighting-space
// positions/directions are converted to the former Y-up room, at 2x scale.
const roomShader = /* glsl */`
varying vec3 readingRoomPosition;
uniform vec3 readingToSun;
uniform sampler2D readingIrradiance;
uniform float readingIndirectScale;
uniform sampler2D readingDisplayLut;
uniform float readingStudioIndirect;

// The inherited 512px RGBM bake contains coarse sample noise. Filter decoded
// radiance for smooth paper rather than turning that noise into paper fibers.
vec3 readingStockIrradiance(vec2 uv) {
  vec3 light = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float weight = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
      vec4 sampleLight = texture2D(readingIrradiance, uv + vec2(float(x), float(y)) / 256.0);
      light += sampleLight.rgb * sampleLight.a * weight;
    }
  }
  return light * (3.14159265359 / 16.0);
}

float readingSolarDiscCoverage(float distanceInRadii) {
  float x = clamp(distanceInRadii, -1.0, 1.0);
  return 0.5 + (asin(x) + x * sqrt(max(0.0, 1.0 - x * x))) / 3.14159265359;
}
float readingWindowVisibility() {
  vec3 p = readingRoomPosition;
  vec3 d = readingToSun;
  vec2 edgeInRadii = vec2(1000.0);
  vec2 projectedRadius = 0.0056723 * sqrt(vec2(1.0) + d.xy * d.xy / (d.z * d.z));
  for (int i = 0; i < 2; i++) {
    float z = -1.20 - float(i) * 0.08;
    float t = (z - p.z) / d.z;
    vec2 hit = p.xy + d.xy * t;
    vec2 softness = max(vec2(0.0003), abs(t) * projectedRadius);
    vec2 edge = min(hit - vec2(-0.655, 0.88), vec2(0.57, 2.5625) - hit);
    edgeInRadii = min(edgeInRadii, edge / softness);
  }
  float sillT = (-1.15 - p.z) / d.z;
  vec2 sillHit = p.xy + d.xy * sillT;
  float sillSoftness = max(0.0003, abs(sillT) * projectedRadius.y);
  edgeInRadii.y = min(edgeInRadii.y, (sillHit.y - 0.925) / sillSoftness);
  return readingSolarDiscCoverage(edgeInRadii.x) * readingSolarDiscCoverage(edgeInRadii.y);
}

// The source atlas already contains exposure and its display look. Return linear
// sRGB for Three's final output conversion, without applying ACES/exposure again.
vec3 readingAgX(vec3 color) {
  vec3 coord = clamp((log2(max(color, vec3(0.00006103515625))) + 14.0) / 22.0, 0.0, 1.0) * 63.0;
  float slice = floor(coord.b);
  vec2 uv = vec2((slice * 64.0 + coord.r + 0.5) / 4096.0, (coord.g + 0.5) / 64.0);
  vec3 a = texture2D(readingDisplayLut, uv).rgb;
  vec3 b = texture2D(readingDisplayLut, uv + vec2(min(1.0, 63.0 - slice) / 64.0, 0.0)).rgb;
  vec3 srgb = mix(a, b, fract(coord.b));
  return mix(srgb / 12.92, pow((srgb + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), srgb));
}

// Khronos PBR Neutral shoulder (also provided by Three), calibrated to the
// writing stock. Compress highlights smoothly instead of boosting/clipping the
// display-referred white. Applied to the complete shaded paper AND its ink.
vec3 readingStockDisplay(vec3 color) {
  // The soft-light comparison is an indirect-only bake, with a cooler spectrum.
  // Calibrate that illuminant too, rather than making the paper itself blue.
  #ifdef READING_STUDIO
    vec3 balance = vec3(0.72, 0.808989, 1.0);
  #else
    vec3 balance = mix(vec3(0.72, 0.755, 0.852), vec3(0.84, 0.785, 0.75),
      clamp(readingIndirectScale - 1.0, 0.0, 1.0));
  #endif
  color *= balance;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.76) return color;
  float newPeak = 1.0 - 0.0576 / (peak - 0.52);
  color *= newPeak / peak;
  float desaturation = 1.0 - 1.0 / (0.15 * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), desaturation);
}
`;

export async function createReadingLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, spreadWidth: number, options: { studio?: boolean } = {}) {
  const loader = new THREE.TextureLoader();
  const [irradiance, lut, probe, woodColor, woodNormal, woodRoughness] = await Promise.all([
    loader.loadAsync('/assets/reading-light/desk-irradiance.png'),
    loader.loadAsync('/assets/reading-light/display-lut.png'),
    new EXRLoader().loadAsync('/assets/reading-light/environment.exr'),
    loader.loadAsync('/assets/reading-light/wood-color.jpg'),
    loader.loadAsync('/assets/reading-light/wood-normal.jpg'),
    loader.loadAsync('/assets/reading-light/wood-roughness.jpg'),
  ]);
  for (const texture of [irradiance, lut, probe]) texture.colorSpace = THREE.NoColorSpace;
  // Numeric PNG rows follow the source bake's bottom-first UV convention.
  irradiance.flipY = false;
  irradiance.generateMipmaps = false;
  irradiance.minFilter = irradiance.magFilter = THREE.LinearFilter;
  lut.generateMipmaps = false;
  lut.minFilter = lut.magFilter = THREE.LinearFilter;
  probe.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(probe);
  pmrem.dispose(); probe.dispose();
  scene.environment = environment.texture;
  // Reflection directions are converted to the source coordinate system below.
  scene.environmentRotation.y = Math.PI / 2;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const toSun = new THREE.Vector3(-.14895618, .85418606, -.49817488).normalize();
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1, .89, .72), 6);
  sun.position.set(toSun.x, -toSun.z, toSun.y).multiplyScalar(3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -.52, right: .52, top: .48, bottom: -.48, near: .1, far: 6 });
  sun.shadow.bias = -.000004;
  sun.shadow.normalBias = .000015;
  sun.shadow.radius = 1.5;
  scene.add(sun, sun.target);
  const indirectScale = { value: 1 };
  const studioIndirect = { value: 1 };
  // Place the broad shadow just outside the reading area for each fixed layout.
  const roomOffset = new THREE.Vector3(spreadWidth - .196, 0, -.2);
  woodColor.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [woodColor, woodNormal, woodRoughness]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    // Source oak UVs are metric, 1.2m per tile. Match the lighting-space
    // composition rather than stretching one low-resolution tile across the box.
    texture.repeat.set(1.6 * 2 / 1.2, 2);
    texture.offset.set(.5 + roomOffset.x / 1.2 - texture.repeat.x / 2, .5 - roomOffset.z / 1.2 - 1);
    texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  }
  const applied = new Set<THREE.MeshStandardMaterial>();

  function apply(material: THREE.MeshStandardMaterial, table = false, readingPaper = material.map instanceof THREE.ExternalTexture) {
    if (applied.has(material)) return;
    applied.add(material);
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey();
    const writingPaper = material.userData.writingStock === true;
    material.onBeforeCompile = (shader, renderer) => {
      // In particular, retain ExternalTexture's explicit sRGB decoding.
      previous.call(material, shader, renderer);
      Object.assign(shader.uniforms, {
        readingToSun: { value: toSun }, readingRoomOffset: { value: roomOffset },
        readingIrradiance: { value: irradiance }, readingIndirectScale: indirectScale,
        readingDisplayLut: { value: lut },
        readingStudioIndirect: studioIndirect,
      });
      shader.vertexShader = 'varying vec3 readingRoomPosition;\nuniform vec3 readingRoomOffset;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec3 readingWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        readingRoomPosition = vec3(readingWorld.x, readingWorld.z, -readingWorld.y) * 2.0 + readingRoomOffset;`);
      shader.fragmentShader = (options.studio ? '#define READING_STUDIO\n' : '') + roomShader + shader.fragmentShader;
      if (!options.studio) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color *= readingWindowVisibility();'));
      // The probe supplies reflections only; diffuse room light is already baked.
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        vec2 roomUv = clamp(vec2((readingRoomPosition.x + 0.8) / 1.6, (0.6 - readingRoomPosition.z) / 1.2), 0.0, 1.0);
        vec4 roomBake = texture2D(readingIrradiance, roomUv);
        vec3 worldNormal = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
        // The table uses its empty-room bake. Raised book/letter surfaces use
        // the same field with directional bounce, an approximation, not a rebake.
        float bounce = ${table ? '1.0' : '0.28 + 0.72 * max(0.0, worldNormal.z)'};
        irradiance += ${options.studio ? 'vec3(1.0, 0.89, 0.72) * readingStudioIndirect' : `${writingPaper ? 'readingStockIrradiance(roomUv)' : 'roomBake.rgb * roomBake.a * 3.14159265359'} * bounce * readingIndirectScale`};
        #include <lights_fragment_end>`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',
        THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
          'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', `
          reflectVec = vec3(reflectVec.x, reflectVec.z, -reflectVec.y);
          vec3 safeDirection = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), reflectVec)) * max(abs(reflectVec), vec3(0.00001));
          vec3 farIntersections = max((vec3(-1.43, 0.0, -1.32) - readingRoomPosition) / safeDirection,
                                     (vec3(1.87, 2.8, 1.81) - readingRoomPosition) / safeDirection);
          float roomDistance = min(farIntersections.x, min(farIntersections.y, farIntersections.z));
          reflectVec = normalize(readingRoomPosition + reflectVec * max(0.0, roomDistance) - vec3(0.05, 0.03, 0.0));
          vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );`));
      // Material-local replacement avoids changing Three's global ShaderChunks.
      // Retain the room/diary look. Writing stock uses a smooth, calibrated
      // shoulder before sRGB output, with no separate fixed-color ink pass.
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>',
        writingPaper ? 'gl_FragColor.rgb = readingStockDisplay(gl_FragColor.rgb);'
          : `gl_FragColor.rgb = min(readingAgX(gl_FragColor.rgb) * ${readingPaper ? '1.45' : '1.0'}, vec3(1.0));`);
    };
    material.customProgramCacheKey = () => `reading-v17-room-4-${table}-${readingPaper}-${writingPaper}-${Boolean(options.studio)}-${previousKey}`;
    material.needsUpdate = true;
  }

  return {
    sun,
    woodColor, woodNormal, woodRoughness,
    apply,
    applyScene(tabletop: THREE.Mesh) {
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof THREE.MeshStandardMaterial) apply(material, object === tabletop);
        }
      });
    },
    setMode(mode: 'sun' | 'soft') {
      sun.intensity = mode === 'sun' ? 6 : 0;
      indirectScale.value = mode === 'sun' ? 1 : 2;
      renderer.shadowMap.needsUpdate = true;
    },
    setDirection(direction: 'left' | 'right' | 'overhead' | 'soft') {
      if (!options.studio) throw new Error('Directional comparison requires studio lighting');
      const position = direction === 'left' ? new THREE.Vector3(-1, .12, .42)
        : direction === 'right' ? new THREE.Vector3(1, .12, .42) : new THREE.Vector3(0, 0, 1);
      position.normalize();
      sun.position.copy(position).multiplyScalar(3);
      // Equal incident energy on a flat sheet keeps the comparison fair.
      sun.intensity = direction === 'soft' ? 0 : 3.0 / position.z;
      studioIndirect.value = direction === 'soft' ? 3.7 : .7;
      indirectScale.value = 1;
      renderer.shadowMap.needsUpdate = true;
    },
    inspect() { return { source: 'V17 / archive empty desk', display: 'AgX LUT', environment: !!scene.environment,
      writingStockDisplay: [...applied].some(material => material.userData.writingStock) ? 'PBR Neutral' : null,
      studio: Boolean(options.studio), studioIndirect: studioIndirect.value,
      sunDirection: sun.position.clone().normalize().toArray(),
      materials: applied.size, sunIntensity: sun.intensity, shadowSize: sun.shadow.mapSize.x, indirectScale: indirectScale.value }; },
    dispose() {
      scene.environment = null;
      irradiance.dispose(); lut.dispose(); environment.dispose(); sun.shadow.dispose();
      woodColor.dispose(); woodNormal.dispose(); woodRoughness.dispose();
    },
  };
}
