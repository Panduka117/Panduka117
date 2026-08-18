import * as THREE from 'three';
import { WORLD } from '../config.js';

// =====================================================================
//  Sky - a gradient dome plus distance haze.
// ---------------------------------------------------------------------
//  Rather than loading a photograph of a sky, we draw a simple vertical
//  colour fade: cool blue overhead, warm dusty orange at the horizon.
//  Combined with the fog it instantly reads as "alien planet, thin
//  atmosphere" and costs almost nothing to render.
// =====================================================================

export function createSky(scene) {
  const skyGeo = new THREE.SphereGeometry(500, 32, 16);

  // A shader is a tiny program that runs on the graphics card and
  // decides what colour each pixel is. This one blends between two
  // colours based on how high up the pixel is.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, // we are inside the sphere, so draw the inside
    depthWrite: false,
    uniforms: {
      topColor:     { value: new THREE.Color(WORLD.skyColor) },
      bottomColor:  { value: new THREE.Color(WORLD.horizonColor) },
      offset:       { value: 40.0 },
      exponent:     { value: 0.75 },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPos.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        float t = pow(max(h, 0.0), exponent);
        gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
      }
    `,
  });

  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  // Fog makes distant objects fade into the haze. This is the single
  // most effective trick for giving a small level a sense of scale.
  scene.fog = new THREE.Fog(WORLD.fogColor, WORLD.fogNear, WORLD.fogFar);

  return sky;
}
