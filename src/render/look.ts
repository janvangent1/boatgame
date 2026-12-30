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

/** Composer + OutputPass already tone-map and encode. Sky must stay linear. */
export function linearizeSky(sky: Sky): void {
  const mat = sky.material as THREE.ShaderMaterial;
  if (mat.userData.linearized) return;
  mat.fragmentShader = mat.fragmentShader
    .replace('#include <tonemapping_fragment>', '')
    .replace('#include <colorspace_fragment>', '');
  mat.needsUpdate = true;
  mat.userData.linearized = true;
}

function tuneSky(sky: Sky, sun: THREE.Vector3): void {
  sky.scale.setScalar(SKY_SCALE);
  const su = sky.material.uniforms;
  // Clearer air than the old 4.5 / 2.2 setup, which washed the dome to white.
  su.turbidity.value = 1.5;
  su.rayleigh.value = 2.4;
  su.mieCoefficient.value = 0.0028;
  su.mieDirectionalG.value = 0.8;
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
  renderer.toneMappingExposure = 0.72;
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
  sky.material.fog = false;
  linearizeSky(sky);
  tuneSky(sky, sun);
  sky.visible = false;
  installDaySky(scene, sun);

  const fogColor = new THREE.Color(0x8eb9d6);
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.00016);
  scene.background = null;

  return {
    sky,
    sun,
    sunColor: new THREE.Color(1.02, 0.95, 0.82),
    skyColor: new THREE.Color(0.16, 0.34, 0.56),
    horizonColor: new THREE.Color(0.52, 0.62, 0.70),
    fogColor,
  };
}

const DAY_SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DAY_SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 280.0);
  float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 8.0);
  col += uSunColor * (sun * 1.8 + glow * 0.18);
  gl_FragColor = vec4(col, 1.0);
}
`;

function installDaySky(scene: THREE.Scene, sun: THREE.Vector3): void {
  let dome = scene.getObjectByName('daySky') as THREE.Mesh | undefined;
  if (!dome) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(0.10, 0.28, 0.52) },
        uHorizon: { value: new THREE.Color(0.55, 0.68, 0.76) },
        uSunDir: { value: sun.clone() },
        uSunColor: { value: new THREE.Color(1.0, 0.92, 0.78) },
      },
      vertexShader: DAY_SKY_VERT,
      fragmentShader: DAY_SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
    dome.name = 'daySky';
    dome.scale.setScalar(45000);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    scene.add(dome);
  }
  const mat = dome.material as THREE.ShaderMaterial;
  mat.uniforms.uSunDir.value.copy(sun).normalize();
}

export function setDaySkySun(scene: THREE.Scene, sun: THREE.Vector3, sunColor?: THREE.Color): void {
  const dome = scene.getObjectByName('daySky') as THREE.Mesh | undefined;
  if (!dome) return;
  const mat = dome.material as THREE.ShaderMaterial;
  mat.uniforms.uSunDir.value.copy(sun).normalize();
  if (sunColor) mat.uniforms.uSunColor.value.copy(sunColor);
}

/** Keep the sky dome centred on the camera so the horizon stays put. */
export function followSky(sky: THREE.Object3D, camera: THREE.Camera): void {
  sky.position.copy(camera.position);
  const dome = sky.parent?.getObjectByName('daySky');
  if (dome) dome.position.copy(camera.position);
}
