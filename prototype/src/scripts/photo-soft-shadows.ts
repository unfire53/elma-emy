import * as THREE from 'three';

/** Local PCSS for the approved sun (0.09 rad), shared by desk and live sheets.
 * Read blocker depth from BasicShadowMap; a fixed PCF radius cannot describe
 * both a print in the air and its sub-millimetre contact with the desk.
 */
export function photoSoftShadows(fragment: string, mobile: boolean) {
  const searchSamples = mobile ? 8 : 12, filterSamples = mobile ? 16 : 24;
  const source = THREE.ShaderChunk.shadowmap_pars_fragment;
  // Published Three chunks strip comments; identify the Basic overload itself.
  const start = source.lastIndexOf('float getShadow( sampler2D shadowMap');
  const end = source.indexOf('\n\t#endif', start);
  if (start < 0 || end < 0) throw new Error('Unsupported Three shadow shader');
  const replacement = `
    vec2 siteShadowDisk(int i, int count, float phi) {
      float angle = float(i) * 2.39996323 + phi;
      return sqrt((float(i) + .5) / float(count)) * vec2(cos(angle), sin(angle));
    }
    float getShadow(sampler2D map, vec2 mapSize, float intensity, float bias, float radius, vec4 coord) {
      vec3 p = coord.xyz / coord.w;
      #ifdef USE_REVERSED_DEPTH_BUFFER
        p.z = 1.0 - p.z;
      #endif
      p.z += bias;
      if (any(lessThan(p.xy, vec2(0.0))) || any(greaterThan(p.xy, vec2(1.0))) || p.z > 1.0) return 1.0;
      vec2 texel = 1.0 / mapSize;
      // Orthographic shadow camera: 1.4 x 1.3 m, depth range 6.9 m.
      vec2 angularScale = vec2(0.04503 / 1.4, 0.04503 / 1.3);
      float phi = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * PI2;
      float blockers = 0.0, depthSum = 0.0;
      // Retain sub-pixel contact shadows even when the wide search misses them.
      float centerDepth = texture2D(map, p.xy).r;
      #ifdef USE_REVERSED_DEPTH_BUFFER
        centerDepth = 1.0 - centerDepth;
      #endif
      if (centerDepth < p.z - 0.000008) { depthSum = centerDepth; blockers = 1.0; }
      for (int i = 0; i < ${searchSamples}; i++) {
        vec2 uv = p.xy + siteShadowDisk(i, ${searchSamples}, phi) * angularScale * 0.8;
        float depth = texture2D(map, clamp(uv, texel, 1.0 - texel)).r;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          depth = 1.0 - depth;
        #endif
        if (depth < p.z - 0.000008) { depthSum += depth; blockers += 1.0; }
      }
      if (blockers < 0.5) return 1.0;
      float separation = max(0.0, (p.z - depthSum / blockers) * 6.9);
      vec2 penumbra = max(texel * 0.65, angularScale * separation);
      float visibility = 0.0;
      for (int i = 0; i < ${filterSamples}; i++) {
        vec2 uv = p.xy + siteShadowDisk(i, ${filterSamples}, phi) * penumbra;
        float depth = texture2D(map, clamp(uv, texel, 1.0 - texel)).r;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          depth = 1.0 - depth;
        #endif
        visibility += step(p.z, depth);
      }
      return mix(1.0, visibility / float(${filterSamples}), intensity);
    }
  `;
  return fragment.replace('#include <shadowmap_pars_fragment>', source.slice(0, start) + replacement + source.slice(end));
}
