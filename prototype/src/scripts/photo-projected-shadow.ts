import * as THREE from 'three';

/** Desk-only projection of the live sheet. Shares geometry; never owns it. */
export function createPhotoProjectedShadow(
  geometry: THREE.BufferGeometry,
  direction: THREE.Vector3,
  illumination: THREE.Texture,
  sunlight: THREE.Texture,
  mobile: boolean,
  contactOnly: boolean,
) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      sunDirection: { value: direction },
      illumination: { value: illumination }, sunlight: { value: sunlight },
      opacity: { value: 1 }, contactOnly: { value: contactOnly ? 1 : 0 },
      settledBlend: { value: 1 },
      exposure: { value: mobile ? .30 : .45 },
    },
    vertexShader: `
      uniform vec3 sunDirection;
      varying vec2 footprint, extent, lightUv;
      varying float altitude, feather;
      void main() {
        const float deskZ = -0.00039;
        vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
        altitude = max(0.0, world.z - deskZ);
        feather = 0.00032 + altitude * 0.045;
        vec3 axisX = modelMatrix[0].xyz, axisY = modelMatrix[1].xyz;
        extent = vec2(length(axisX), length(axisY)) + 2.0 * feather;
        // Expand before projecting; fade the extra border back to transparency.
        world += normalize(axisX) * (uv.x - .5) * 2.0 * feather
               + normalize(axisY) * (uv.y - .5) * 2.0 * feather;
        world.xy -= (world.z - deskZ) * sunDirection.xy / sunDirection.z;
        world.z = deskZ;
        footprint = uv;
        lightUv = clamp((world.xy + vec2(.8, .6)) / vec2(1.6, 1.2), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D illumination, sunlight;
      uniform float opacity, contactOnly, exposure, settledBlend;
      varying vec2 footprint, extent, lightUv;
      varying float altitude, feather;
      void main() {
        vec2 edges = min(footprint, 1.0 - footprint) * extent;
        float distance = min(edges.x, edges.y);
        float coverage = smoothstep(0.0, 2.0 * feather + fwidth(distance), distance);
        vec3 fullLight = texture2D(illumination, lightUv).rgb;
        vec3 directLight = texture2D(sunlight, lightUv).rgb;
        float sunlightShare = clamp(dot(directLight, vec3(.2126, .7152, .0722))
          / max(.001, dot(fullLight, vec3(.2126, .7152, .0722))), 0.0, .95);
        float strength = 1.0 - pow(1.0 - sunlightShare, exposure);
        if (contactOnly > .5) strength *= .20 * (1.0 - smoothstep(.001, .004, altitude));
        else strength *= settledBlend;
        gl_FragColor = vec4(0.0, 0.0, 0.0, opacity * strength * coverage);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // The vertex shader projects outside the source geometry's original bounds.
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}
