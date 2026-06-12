import * as THREE from 'three';
import { GerstnerWaves, MAX_WAVES } from './GerstnerWaves';

/**
 * Camera-following ocean grid displaced by the same Gerstner waves the
 * physics uses, plus a huge flat skirt out to the horizon.
 */

const VERT = /* glsl */ `
uniform float uTime;
uniform float uAmpScale;
uniform int uNumWaves;
uniform vec4 uWaveA[${MAX_WAVES}]; // dirX, dirZ, amplitude, k
uniform vec2 uWaveB[${MAX_WAVES}]; // omega, q

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;

float seaMask(vec2 p) {
  float t = clamp((p.y - 60.0) / 190.0, 0.0, 1.0);
  return 1.0 - t * t * (3.0 - 2.0 * t);
}

void main() {
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  float mask = seaMask(wp.xz) * uAmpScale;

  vec3 disp = vec3(0.0);
  vec3 nrm = vec3(0.0, 1.0, 0.0);
  float crest = 0.0;

  for (int i = 0; i < ${MAX_WAVES}; i++) {
    if (i >= uNumWaves) break;
    vec2 dir = uWaveA[i].xy;
    float a = uWaveA[i].z * mask;
    float k = uWaveA[i].w;
    float omega = uWaveB[i].x;
    float q = uWaveB[i].y;

    float phase = k * dot(dir, wp.xz) - omega * uTime;
    float c = cos(phase);
    float s = sin(phase);

    disp.x += q * a * dir.x * c;
    disp.z += q * a * dir.y * c;
    disp.y += a * s;

    nrm.x -= dir.x * k * a * c;
    nrm.z -= dir.y * k * a * c;
    nrm.y -= q * k * a * s;
    crest += q * k * a * s;
  }

  vWorldPos = wp + disp;
  vNormal = normalize(nrm);
  vCrest = crest;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uCamPos;
uniform float uTime;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;

// small ripple detail so the surface sparkles up close
vec3 detailNormal(vec2 p, float t) {
  float n1 = sin(p.x * 1.7 + t * 1.9) * cos(p.y * 1.3 - t * 1.4);
  float n2 = sin((p.x + p.y) * 2.9 - t * 2.6);
  return normalize(vec3(n1 * 0.06 + n2 * 0.03, 1.0, n1 * 0.04 - n2 * 0.05));
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 dn = detailNormal(vWorldPos.xz, uTime);
  n = normalize(vec3(n.x + dn.x, n.y, n.z + dn.z));

  vec3 viewDir = normalize(uCamPos - vWorldPos);
  float ndv = max(dot(n, viewDir), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

  // reflected sky colour by reflected-ray elevation
  vec3 r = reflect(-viewDir, n);
  float skyT = clamp(r.y * 1.6, 0.0, 1.0);
  vec3 skyRefl = mix(uHorizonColor, uSkyColor, skyT);

  // water body colour — deeper where we look along the surface
  float depthMix = pow(ndv, 0.6);
  vec3 water = mix(uDeepColor, uShallowColor, depthMix * 0.55);

  // sun glints
  vec3 h = normalize(viewDir + uSunDir);
  float spec = pow(max(dot(n, h), 0.0), 240.0) * 2.2;
  spec += pow(max(dot(n, h), 0.0), 40.0) * 0.25;

  // foam at steep crests
  float foam = smoothstep(0.55, 0.95, vCrest);
  foam *= 0.55 + 0.45 * sin(vWorldPos.x * 3.1 + vWorldPos.z * 2.7 + uTime * 2.0);

  vec3 col = mix(water, skyRefl, fresnel);
  col += uSunColor * spec;
  col = mix(col, vec3(0.92, 0.96, 0.98), clamp(foam, 0.0, 0.8));

  // distance fog towards horizon
  float dist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-dist * 0.00035);
  col = mix(col, uHorizonColor, fog);

  gl_FragColor = vec4(col, 1.0);
}
`;

export class Ocean {
  mesh: THREE.Mesh;
  skirt: THREE.Mesh;
  material: THREE.ShaderMaterial;
  private gridSize = 700;
  private segments = 360;

  constructor(public waves: GerstnerWaves) {
    const waveA: THREE.Vector4[] = [];
    const waveB: THREE.Vector2[] = [];
    for (let i = 0; i < MAX_WAVES; i++) {
      const w = waves.waves[i];
      waveA.push(w ? new THREE.Vector4(w.dirX, w.dirZ, w.amplitude, w.k) : new THREE.Vector4());
      waveB.push(w ? new THREE.Vector2(w.omega, w.q) : new THREE.Vector2());
    }

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uAmpScale: { value: 1 },
        uNumWaves: { value: waves.waves.length },
        uWaveA: { value: waveA },
        uWaveB: { value: waveB },
        uSunDir: { value: new THREE.Vector3(0.3, 0.6, 0.2).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.92, 0.75) },
        uSkyColor: { value: new THREE.Color(0.25, 0.55, 0.85) },
        uHorizonColor: { value: new THREE.Color(0.75, 0.87, 0.95) },
        uDeepColor: { value: new THREE.Color(0.012, 0.10, 0.18) },
        uShallowColor: { value: new THREE.Color(0.05, 0.42, 0.55) },
        uCamPos: { value: new THREE.Vector3() },
      },
    });

    const geo = new THREE.PlaneGeometry(this.gridSize, this.gridSize, this.segments, this.segments);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;

    // flat far skirt with the same material (waves fade out via fog anyway)
    const skirtGeo = new THREE.PlaneGeometry(20000, 20000, 24, 24);
    skirtGeo.rotateX(-Math.PI / 2);
    this.skirt = new THREE.Mesh(skirtGeo, this.material);
    this.skirt.position.y = -0.25; // tucked under the detailed grid
    this.skirt.frustumCulled = false;
  }

  addTo(scene: THREE.Scene) {
    scene.add(this.mesh);
    scene.add(this.skirt);
  }

  update(camera: THREE.Camera) {
    const u = this.material.uniforms;
    u.uTime.value = this.waves.time;
    u.uAmpScale.value = this.waves.amplitudeScale;
    u.uCamPos.value.copy((camera as THREE.PerspectiveCamera).position);

    // follow the camera, snapped to the vertex grid to avoid swimming
    const step = this.gridSize / this.segments;
    const cx = Math.round(camera.position.x / step) * step;
    const cz = Math.round(camera.position.z / step) * step;
    this.mesh.position.set(cx, 0, cz);
    this.skirt.position.set(camera.position.x, -0.25, camera.position.z);
  }

  setSun(dir: THREE.Vector3, color: THREE.Color) {
    this.material.uniforms.uSunDir.value.copy(dir).normalize();
    this.material.uniforms.uSunColor.value.copy(color);
  }
}
