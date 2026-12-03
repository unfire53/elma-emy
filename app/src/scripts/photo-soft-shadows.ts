import * as THREE from 'three';

/** Local PCSS (or fixed PCF study) shared by desk and live sheets.
 * Read blocker depth from BasicShadowMap; a fixed PCF radius cannot describe
 * both a print in the air and its sub-millimetre contact with the desk.
 */
export function photoSoftShadows(fragment: string, mobile: boolean, filter: 'pcss' | 'pcf' | 'airborne' = 'pcss', deskHybrid = false) {
  const searchSamples = mobile ? 4 : filter === 'airborne' ? 6 : 12;
  const filterSamples = mobile ? 8 : filter === 'airborne' ? 12 : 24;
  const source = THREE.ShaderChunk.shadowmap_pars_fragment;
  // Published Three chunks strip comments; identify the Basic overload itself.
  const start = source.lastIndexOf('float getShadow( sampler2D shadowMap');
  const end = source.indexOf('\n\t#endif', start);
  if (start < 0 || end < 0) throw new Error('Unsupported Three shadow shader');
  const replacement = `
    ${filter === 'airborne' ? 'uniform float siteSoftPhotoReceiver;' : ''}
    ${deskHybrid ? `
    uniform vec3 siteCasterMin[24], siteCasterMax[24];
    uniform float siteCasterWeight[24];
    float siteDeskWeight(vec2 uv, float depth) {
      float weight = 0.0;
      for (int i = 0; i < 24; i++) {
        vec3 p = vec3(uv, depth);
        if (all(greaterThanEqual(p, siteCasterMin[i])) && all(lessThanEqual(p, siteCasterMax[i])))
          weight = max(weight, siteCasterWeight[i]);
      }
      return weight;
    }` : ''}
    vec2 siteReceiverUv, siteReceiverSlope, siteShadowSize;
    float siteShadowDepth(sampler2D map, vec2 uv) {
      // BasicShadowMap stores the depth at the texel centre. Compare against
      // the receiver plane at that same point, including bilinear neighbours.
      vec2 sampleUv = clamp((floor(uv * siteShadowSize) + 0.5) / siteShadowSize,
        0.5 / siteShadowSize, 1.0 - 0.5 / siteShadowSize);
      float depth = texture2D(map, sampleUv).r;
      #ifdef USE_REVERSED_DEPTH_BUFFER
        depth = 1.0 - depth;
      #endif
      return depth - dot(sampleUv - siteReceiverUv, siteReceiverSlope);
    }
    float siteShadowCompare(sampler2D map, vec2 uv, float receiver) {
      float depth = siteShadowDepth(map, uv);
      return mix(1.0, step(receiver, depth), ${deskHybrid ? 'siteDeskWeight(uv, depth)' : '1.0'});
    }
    float siteShadowBilinear(sampler2D map, vec2 uv, vec2 mapSize, float receiver) {
      vec2 pixel = uv * mapSize - 0.5;
      vec2 blend = fract(pixel), texel = 1.0 / mapSize;
      vec2 base = (floor(pixel) + 0.5) * texel;
      // Interpolate visibility, never depth: interpolated depths invent occluders.
      return mix(
        mix(siteShadowCompare(map, base, receiver), siteShadowCompare(map, base + vec2(texel.x, 0.0), receiver), blend.x),
        mix(siteShadowCompare(map, base + vec2(0.0, texel.y), receiver), siteShadowCompare(map, base + texel, receiver), blend.x), blend.y);
    }
    float siteContactShadow(sampler2D map, vec2 uv, vec2 mapSize, float receiver) {
      ${mobile ? 'return siteShadowBilinear(map, uv, mapSize, receiver);' : ''}
      vec2 halfTexel = 0.5 / mapSize;
      // A stable, sub-texel-aware tent filter for the narrow contact shadow.
      // Sixteen depth reads, within the existing mobile filtering budget.
      return 0.25 * (
        siteShadowBilinear(map, uv + halfTexel, mapSize, receiver) +
        siteShadowBilinear(map, uv - halfTexel, mapSize, receiver) +
        siteShadowBilinear(map, uv + vec2(halfTexel.x, -halfTexel.y), mapSize, receiver) +
        siteShadowBilinear(map, uv + vec2(-halfTexel.x, halfTexel.y), mapSize, receiver));
    }
    vec2 siteShadowDisk(int i, int count, float phi) {
      float angle = float(i) * 2.39996323 + phi;
      return sqrt((float(i) + .5) / float(count)) * vec2(cos(angle), sin(angle));
    }
    float getShadow(sampler2D map, vec2 mapSize, float intensity, float bias, float radius, vec4 coord) {
      vec3 p = coord.xyz / coord.w;
      #ifdef USE_REVERSED_DEPTH_BUFFER
        p.z = 1.0 - p.z;
      #endif
      // Derive the local receiver plane before branching so derivatives remain
      // valid at shadow-map boundaries. A fixed bias cannot follow tilted paper.
      vec3 dx = dFdx(p), dy = dFdy(p);
      float determinant = dx.x * dy.y - dx.y * dy.x;
      siteReceiverSlope = vec2(0.0);
      if (abs(determinant) > 1e-12) {
        siteReceiverSlope = vec2(dy.y * dx.z - dx.y * dy.z,
          dx.x * dy.z - dy.x * dx.z) / determinant;
      }
      siteReceiverUv = p.xy;
      siteShadowSize = mapSize;
      p.z += bias;
      if (any(lessThan(p.xy, vec2(0.0))) || any(greaterThan(p.xy, vec2(1.0))) || p.z > 1.0) return 1.0;
      vec2 texel = 1.0 / mapSize;
      ${filter === 'pcf' ? `
      // Fixed PCF keeps receiver-plane correction without a blocker search.
      return mix(1.0, siteContactShadow(map, p.xy, mapSize, p.z), intensity);
      ` : `
      ${filter === 'airborne' ? 'if (siteSoftPhotoReceiver < 0.5) return mix(1.0, siteContactShadow(map, p.xy, mapSize, p.z), intensity);' : ''}
      // Orthographic shadow camera: 1.4 x 1.3 m, depth range 6.9 m.
      vec2 angularScale = vec2(0.04503 / 1.4, 0.04503 / 1.3);
      float phi = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * PI2;
      float blockers = 0.0, depthSum = 0.0;
      // Retain sub-pixel contact shadows even when the wide search misses them.
      float centerDepth = siteShadowDepth(map, p.xy);
      if (centerDepth < p.z - 0.000008) { depthSum = centerDepth; blockers = 1.0; }
      for (int i = 0; i < ${searchSamples}; i++) {
        vec2 uv = p.xy + siteShadowDisk(i, ${searchSamples}, phi) * angularScale * 0.8;
        float depth = siteShadowDepth(map, clamp(uv, texel, 1.0 - texel));
        if (depth < p.z - 0.000008) { depthSum += depth; blockers += 1.0; }
      }
      // The wide blocker search can miss a contact edge between shadow texels.
      // Still filter that edge instead of switching abruptly to fully lit.
      if (blockers < 0.5) return mix(1.0, siteShadowBilinear(map, p.xy, mapSize, p.z), intensity);
      float separation = max(0.0, (p.z - depthSum / blockers) * 6.9);
      vec2 penumbra = max(texel * 0.65, angularScale * separation);
      float radiusTexels = max(penumbra.x / texel.x, penumbra.y / texel.y);
      if (radiusTexels <= 1.0) return mix(1.0, siteContactShadow(map, p.xy, mapSize, p.z), intensity);
      float visibility = 0.0;
      for (int i = 0; i < ${filterSamples}; i++) {
        vec2 uv = p.xy + siteShadowDisk(i, ${filterSamples}, phi) * penumbra;
        float depth = siteShadowDepth(map, clamp(uv, texel, 1.0 - texel));
        visibility += mix(1.0, step(p.z, depth), ${deskHybrid ? 'siteDeskWeight(uv, depth)' : '1.0'});
      }
      visibility /= float(${filterSamples});
      if (radiusTexels < 2.0) visibility = mix(siteContactShadow(map, p.xy, mapSize, p.z), visibility, smoothstep(1.0, 2.0, radiusTexels));
      return mix(1.0, visibility, intensity);
      `}
    }
  `;
  return fragment.replace('#include <shadowmap_pars_fragment>', source.slice(0, start) + replacement + source.slice(end));
}
