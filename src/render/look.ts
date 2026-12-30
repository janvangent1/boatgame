import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

/**
 * Daylight look: blue sky, readable exposure, light fog so the coast stays visible.
 * Game can call applyLook() instead of rolling its own Sky uniforms.
 */

export interface LookResult {
  sky: Sky;
  sun: THREE.Vector3;
  sunColor: THREE.Color;
  skyColor: THREE.Color;
  horizonColor: THREE.Color;
  fogColor: THREE.Color;
}

const SKY_SCALE = 45000;

function findSky(scene: THREE.Scene): Sky | null {
  for (const child of scene.children) {
    if ((child as THREE.Object3D & { isSky?: boolean }).isSky) return child as Sky;
    const mat = (child as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (mat?.uniforms?.sunPosition && mat.uniforms.rayleigh) return child as Sky;
  }
  return null;
}

function tuneSky(sky: Sky, sun: THREE.Vector3): void {
  sky.scale.setScalar(SKY_SCALE);
  const su = sky.material.uniforms;
  // Clearer air than the old 4.5 / 2.2 setup, which washed the dome to white.
  su.turbidity.value = 2.4;
  su.rayleigh.value = 1.55;
  su.mieCoefficient.value = 0.0035;
  su.mieDirectionalG.value = 0.76;
  su.sunPosition.value.copy(sun);
}

/**
 * Install or retune sky, sun direction, exposure and light fog.
 * Safe to call on a scene that already has a Three Sky.
 */
export function applyLook(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  existingSun?: THREE.Vector3,
): LookResult {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.58;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const sun = existingSun?.clone() ?? new THREE.Vector3();
  if (!existingSun) {
    const phi = THREE.MathUtils.degToRad(90 - 38);
    const theta = THREE.MathUtils.degToRad(155);
    sun.setFromSphericalCoords(1, phi, theta);
  } else {
    sun.normalize();
  }

  let sky = findSky(scene);
  if (!sky) {
    sky = new Sky();
    scene.add(sky);
  }
  tuneSky(sky, sun);

  const fogColor = new THREE.Color(0x8eb9d6);
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.00016);
  scene.background = null;

  return {
    sky,
    sun,
    sunColor: new THREE.Color(1.02, 0.95, 0.82),
    skyColor: new THREE.Color(0.22, 0.48, 0.82),
    horizonColor: new THREE.Color(0.62, 0.76, 0.88),
    fogColor,
  };
}

/** Keep the sky dome centred on the camera so the horizon stays put. */
export function followSky(sky: THREE.Object3D, camera: THREE.Camera): void {
  sky.position.copy(camera.position);
}
