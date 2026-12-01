import * as THREE from 'three';

// Authoring coverage, not a measured size of the ambientCG approximation.
// Keep the rectangular source ratio; never stretch it into a square tile.
export const writingStock = {
  width: .084, height: .084 * 1201 / 2048,
  color: '#faf8f1', normalScale: .055, thickness: .00028,
};

export async function loadWritingStock(renderer: THREE.WebGLRenderer, width = .21, height = .294) {
  const loader = new THREE.TextureLoader();
  const [color, normal, roughness] = await Promise.all(
    ['color', 'normal', 'roughness'].map(channel => loader.loadAsync(`/assets/study/stock-${channel}.webp`)),
  );
  // Reference-led, generated blank paper. Its fine-scale side lighting is
  // already present: retain it as a shaded detail layer, not physical albedo.
  const relief = await loader.loadAsync('/assets/study/reference-paper-v2.webp');
  relief.colorSpace = THREE.NoColorSpace;
  relief.flipY = false;
  relief.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  color.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [color, normal, roughness]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(width / writingStock.width, height / writingStock.height);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return { color, normal, roughness, relief, extent: new THREE.Vector2(width / .21, height / .294),
    dispose() { color.dispose(); normal.dispose(); roughness.dispose(); relief.dispose(); },
  };
}

type Stock = {
  color: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture; relief: THREE.Texture;
  extent: THREE.Vector2; dispose(): void;
};
type TextSurface = { texture: THREE.Texture; paperColor: string; inkColor: string };
type RelightSurface = { normal: THREE.Texture; color?: THREE.Texture; roughness?: THREE.Texture; strength?: number };

// Appearance studies, not measured grades of commercial paper. Compare the
// same substrate, dye, shape and light while changing relief and reflectance.
export const paperSamples = [
  { id: 'smooth', label: '细滑', description: '纹理很轻，略有柔和光泽', contrast: .08, blur: .0018, normal: .015, roughness: .76, specular: .45 },
  { id: 'fine', label: '细纹', description: '细小纸纹，适合长时间阅读', contrast: .28, blur: .0009, normal: .025, roughness: .84, specular: .39 },
  { id: 'medium', label: '中纹', description: '能看清纤维起伏，纹理与字迹平衡', contrast: .53, blur: .00035, normal: .04, roughness: .92, specular: .35 },
  { id: 'coarse', label: '粗纹', description: '纸面起伏明显，偏哑光', contrast: .78, blur: .0001, normal: .05, roughness: .97, specular: .33 },
  { id: 'reference', label: '明显粗纹', description: '当前中文译图参照版，凹凸感最明显', contrast: 1, blur: 0, normal: .055, roughness: 1, specular: .32 },
] as const;

export function setWritingSample(material: THREE.MeshPhysicalMaterial, id: string) {
  const sample = paperSamples.find(item => item.id === id) ?? paperSamples[4];
  const uniforms = material.userData.writingSample;
  uniforms.contrast.value = sample.contrast;
  uniforms.blur.value = sample.blur;
  material.normalScale.set(sample.normal, sample.normal);
  material.roughness = sample.roughness;
  material.specularIntensity = sample.specular;
  return sample;
}

export function createWritingMaterial(stock: Stock, text?: TextSurface, relightInput?: THREE.Texture | RelightSurface) {
  const relight = relightInput instanceof THREE.Texture ? { normal: relightInput } : relightInput;
  const relightNormal = relight?.normal;
  const fiberColor = relight?.color ?? stock.color;
  const strength = relightNormal ? relight?.strength ?? 1 : writingStock.normalScale;
  const material = new THREE.MeshPhysicalMaterial({
    map: text?.texture ?? fiberColor, normalMap: relightNormal ?? stock.normal,
    normalScale: new THREE.Vector2(strength, strength),
    roughnessMap: relight?.roughness ?? stock.roughness, roughness: 1, specularIntensity: .32,
    side: THREE.FrontSide,
  });
  // Opt into the shared calibrated paper display curve, including authoring bakes.
  material.userData.writingStock = true;
  material.userData.writingRelight = Boolean(relightNormal);
  const sampleUniforms = { contrast: { value: 1 }, blur: { value: 0 } };
  material.userData.writingSample = sampleUniforms;
  material.onBeforeCompile = shader => {
    shader.uniforms.writingColor = { value: fiberColor };
    shader.uniforms.writingBase = { value: new THREE.Color(writingStock.color) };
    shader.uniforms.writingRepeat = { value: (relightNormal ?? stock.normal).repeat };
    shader.uniforms.writingRelief = { value: stock.relief };
    shader.uniforms.writingExtent = { value: stock.extent };
    shader.uniforms.writingReliefContrast = sampleUniforms.contrast;
    shader.uniforms.writingReliefBlur = sampleUniforms.blur;
    const paper = new THREE.Color(text?.paperColor ?? writingStock.color).convertLinearToSRGB();
    const ink = new THREE.Color(text?.inkColor ?? '#526e9f').convertLinearToSRGB();
    shader.uniforms.writingChroma = { value: new THREE.Vector2(paper.b - paper.r, ink.b - ink.r) };
    shader.fragmentShader = /* glsl */`
      uniform sampler2D writingColor;
      uniform vec3 writingBase;
      uniform vec2 writingRepeat;
      uniform sampler2D writingRelief;
      uniform vec2 writingExtent;
      uniform float writingReliefContrast;
      uniform float writingReliefBlur;
      uniform vec2 writingChroma;
      // Very weak page-scale formation, separate from the repeated fibers.
      // It belongs to material reflectance, so changing light still works.
      float writingFormation(vec2 uv) {
        return 0.975 + 0.012 * sin(uv.x * 8.7 + uv.y * 3.1)
          + 0.008 * sin(uv.y * 15.2 - uv.x * 4.4)
          + 0.006 * sin(uv.x * 26.0 + uv.y * 18.0);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #ifdef USE_MAP
        vec4 writingSample = texture2D(map, vMapUv);
        ${text ? `
          // External RGBA8 DOM snapshots require an explicit sRGB decode.
          diffuseColor *= sRGBTransferEOTF(writingSample);
          vec3 writingFiber = texture2D(writingColor, vNormalMapUv).rgb;
          diffuseColor.rgb *= writingFiber / writingBase;
          float writingCoverage = clamp((writingSample.b - writingSample.r - writingChroma.x)
            / max(0.001, writingChroma.y - writingChroma.x), 0.0, 1.0);
          // Convert the native display-blue swatch to dye reflectance BEFORE
          // illumination; shadows and changing light still affect every stroke.
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.96, 0.86, 0.72), writingCoverage);
          // Faint absorbency variation follows the same fibers as the paper.
          // No post-lighting fixed-color replacement or simulated glyph movement.
          float writingAbsorption = clamp(dot(writingFiber / writingBase, vec3(0.333333)), 0.97, 1.03);
          diffuseColor.rgb *= mix(1.0, writingAbsorption, writingCoverage * 0.65);
        ` : 'diffuseColor *= writingSample;'}
        diffuseColor.rgb *= writingFormation(vNormalMapUv / writingRepeat);
      #endif
    `);
    // Preserve the reference's highlight/recess pairs after the display
    // shoulder; otherwise bright sunlight erases them. The sheet, ink and
    // geometric shadows still share the scene illumination. This is a hybrid
    // appearance layer, not a claim of measured, fully relightable paper BSDF.
    if (!relightNormal) shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', /* glsl */`
      vec2 writingReliefUv = vNormalMapUv / writingRepeat * writingExtent;
      vec3 writingReliefRgb = texture2D(writingRelief, writingReliefUv).rgb;
      if (writingReliefBlur > 0.0) {
        vec2 writingOffset = vec2(writingReliefBlur, writingReliefBlur * 0.7142857);
        writingReliefRgb = (writingReliefRgb * 4.0
          + texture2D(writingRelief, writingReliefUv + writingOffset).rgb
          + texture2D(writingRelief, writingReliefUv - writingOffset).rgb
          + texture2D(writingRelief, writingReliefUv + vec2(writingOffset.x, -writingOffset.y)).rgb
          + texture2D(writingRelief, writingReliefUv + vec2(-writingOffset.x, writingOffset.y)).rgb) / 8.0;
      }
      // Center contrast around a shared paper white, so choosing a smoother
      // surface does not merely make the entire sample brighter.
      float writingReliefValue = dot(writingReliefRgb, vec3(0.2126, 0.7152, 0.0722));
      float writingReliefShade = clamp((0.951 + (writingReliefValue - 0.951) * writingReliefContrast) / 0.975, 0.72, 1.0);
      gl_FragColor.rgb *= pow(writingReliefShade, 2.2);
      #include <colorspace_fragment>
    `);
  };
  material.customProgramCacheKey = () => `writing-stock-reference-3-${Boolean(text)}-${Boolean(relightNormal)}`;
  return material;
}

export function createWritingSheet(width = .21, height = .294) {
  const thickness = writingStock.thickness;
  const tableZ = -.0005;
  // Almost in contact: a 15 micrometre clearance prevents depth fighting.
  const surfaceZ = tableZ + thickness + .000015;
  const front = new THREE.PlaneGeometry(width, height, 96, 128);
  const positions = front.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i);
    const nx = x / (width / 2), ny = y / (height / 2);
    const right = Math.max(0, (nx - .88) / .12);
    const left = Math.max(0, (-nx - .88) / .12);
    const top = Math.max(0, (ny - .90) / .10);
    const bottom = Math.max(0, (-ny - .90) / .10);
    // Sub-millimetre cockling has actual shading normals and real contact
    // regions. In the fixed, vertical orthographic camera, displacement ONLY
    // along Z leaves every glyph's projected X/Y and native hit area unchanged.
    const swell = Math.max(0, Math.sin(x * 37 + y * 23 + .7)
      + .32 * Math.sin(y * 71 - x * 19) - .55);
    const lift = .00020 * swell * swell
      + .00065 * right ** 2 * (.12 + .88 * Math.exp(-Math.pow((ny - .64) / .42, 2)))
      + .000035 * left ** 2 * (.5 + .5 * Math.sin(y * 39 + .8))
      + .00017 * top ** 2 * (.3 + .7 * Math.exp(-Math.pow((nx - .45) / .7, 2)))
      + .00013 * bottom ** 2 * (.2 + .8 * Math.exp(-Math.pow((nx + .55) / .35, 2)));
    // Cut-edge irregularities stay in the blank margin and below a pixel.
    const dx = (right + left) * .000025 * Math.sin(y * 853 + Math.sin(y * 227));
    const dy = (top + bottom) * .000022 * Math.sin(x * 971 + Math.sin(x * 319));
    positions.setXYZ(i, x + dx, y + dy, surfaceZ + lift);
  }
  front.computeVertexNormals();
  const back = front.clone();
  back.translate(0, 0, -thickness);
  // Traverse the boundary in order and close the two faces with real thin edges.
  const boundary: number[] = [];
  for (let col = 0; col <= 96; col++) boundary.push(col);
  for (let row = 1; row <= 128; row++) boundary.push(row * 97 + 96);
  for (let col = 95; col >= 0; col--) boundary.push(128 * 97 + col);
  for (let row = 127; row > 0; row--) boundary.push(row * 97);
  const vertices: number[] = [];
  for (let i = 0; i < boundary.length; i++) {
    const a = boundary[i], b = boundary[(i + 1) % boundary.length];
    const ax = positions.getX(a), ay = positions.getY(a), az = positions.getZ(a);
    const bx = positions.getX(b), by = positions.getY(b), bz = positions.getZ(b);
    vertices.push(ax, ay, az, bx, by, bz, ax, ay, az - thickness,
      bx, by, bz, bx, by, bz - thickness, ax, ay, az - thickness);
  }
  const edge = new THREE.BufferGeometry();
  edge.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  edge.computeVertexNormals();
  return { front, back, edge, surfaceZ, thickness };
}
