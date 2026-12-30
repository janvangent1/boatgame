import * as THREE from 'three';
import { GerstnerWaves, MAX_WAVES } from './GerstnerWaves';
import { terrainHeight, WORLD_HALF } from '../world/Terrain';
import { presetFor } from '../render/quality';

/**
 * Camera-following ocean grid displaced by the same Gerstner waves the
 * physics uses, plus a huge flat skirt out to the horizon.
 */

const HEIGHT_N = 384;

const VERT = /* glsl */ `
uniform float uTime;
uniform float uAmpScale;
uniform int   uNumWaves;
uniform vec4  uWaveA[${MAX_WAVES}]; // dirX, dirZ, amplitude, k
uniform vec2  uWaveB[${MAX_WAVES}]; // omega, q

varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vCrest;
varying float vDepth;   // 0 = flat calm, 1 = steep wave

float seaMask(vec2 p) {
  float t = clamp((p.y - 60.0) / 190.0, 0.0, 1.0);
  return 1.0 - t * t * (3.0 - 2.0 * t);
}

void main() {
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  float mask = seaMask(wp.xz) * uAmpScale;

  vec3  disp  = vec3(0.0);
  vec3  nrm   = vec3(0.0, 1.0, 0.0);
  float crest = 0.0;

  for (int i = 0; i < ${MAX_WAVES}; i++) {
    if (i >= uNumWaves) break;
    vec2  dir   = uWaveA[i].xy;
    float a     = uWaveA[i].z * mask;
    float k     = uWaveA[i].w;
    float omega = uWaveB[i].x;
    float q     = uWaveB[i].y;

    float phase = k * dot(dir, wp.xz) - omega * uTime;
    float c = cos(phase), s = sin(phase);

    disp.x += q * a * dir.x * c;
    disp.z += q * a * dir.y * c;
    disp.y += a * s;

    nrm.x -= dir.x * k * a * c;
    nrm.z -= dir.y * k * a * c;
    nrm.y -= q * k * a * s;
    crest  += q * k * a * s;
  }

  vWorldPos = wp + disp;
  vNormal   = normalize(nrm);
  vCrest    = crest;
  vDepth    = clamp(disp.y / max(uAmpScale * 0.4, 0.01), 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform vec3  uSkyColor;
uniform vec3  uHorizonColor;
uniform vec3  uDeepColor;
uniform vec3  uShallowColor;
uniform vec3  uShoreColor;
uniform vec3  uCamPos;
uniform float uTime;
uniform float uQuality;
uniform sampler2D uHeightMap;
uniform float uWorldHalf;

varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vCrest;
varying float vDepth;

vec3 rippleNormal(vec2 p, float t) {
  float u = 0.0, v = 0.0;
  u += 0.048 * sin(p.x * 1.80 + t * 1.60) * cos(p.y * 1.40 - t * 1.20);
  v += 0.048 * cos(p.x * 1.60 - t * 1.30) * sin(p.y * 2.10 + t * 0.90);
  u += 0.022 * sin(p.x * 4.70 + p.y * 2.30 - t * 2.80);
  v += 0.022 * cos(p.x * 3.10 - p.y * 4.90 + t * 2.10);
  if (uQuality < 3.5) {
    u += 0.010 * sin(p.x * 11.3 + p.y * 7.70 + t * 5.10);
    v += 0.010 * cos(p.y * 13.7 - p.x * 9.10 - t * 4.30);
  }
  return normalize(vec3(u, 1.0, v));
}

float ggxD(float NdH, float alpha) {
  float a2 = alpha * alpha;
  float d  = NdH * NdH * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-6);
}

float foamNoise(vec2 p, float t) {
  float n = 0.0;
  n += 0.500 * abs(sin(p.x * 2.10 + p.y * 1.70 + t * 1.10));
  n += 0.250 * abs(sin(p.x * 4.50 - p.y * 3.20 - t * 1.70));
  n += 0.125 * abs(sin(p.x * 9.10 + p.y * 5.60 + t * 2.40));
  n += 0.063 * abs(sin(p.x * 17.3 - p.y * 12.8 - t * 3.10));
  return n;
}

float groundHeight(vec2 xz) {
  vec2 uv = (xz + uWorldHalf) / (2.0 * uWorldHalf);
  uv = clamp(uv, 0.001, 0.999);
  return texture2D(uHeightMap, uv).r;
}

void main() {
  float ground = groundHeight(vWorldPos.xz);
  float column = vWorldPos.y - ground;
  if (column < -0.08) discard;

  vec3 gN = normalize(vNormal);
  float dist = length(uCamPos - vWorldPos);
  float detail = 1.0 - smoothstep(50.0, 180.0, dist);
  if (uQuality > 3.5) detail *= 0.35;
  vec3 dN = rippleNormal(vWorldPos.xz * 0.20, uTime);
  vec3 n  = normalize(vec3(gN.x + dN.x * detail, gN.y, gN.z + dN.z * detail));

  vec3 viewDir = normalize(uCamPos - vWorldPos);

  float cosV    = max(dot(n, viewDir), 0.0);
  float fresnel = 0.02 + 0.86 * pow(1.0 - cosV, 4.2);

  vec3 refl  = reflect(-viewDir, n);
  float skyT = clamp(refl.y * 2.0 + 0.15, 0.0, 1.0);
  vec3 skyRefl = mix(uHorizonColor, uSkyColor, skyT);
  float sunDisk = pow(max(dot(refl, uSunDir), 0.0), 1400.0);
  skyRefl += uSunColor * sunDisk * 3.2;

  float lookAngle = 1.0 - cosV;
  float shallowT = 1.0 - smoothstep(0.25, 4.2, column);
  vec3 waterCol = mix(uDeepColor, uShallowColor, pow(max(1.0 - lookAngle, 0.0), 0.85) * 0.22);
  waterCol = mix(waterCol, uShallowColor, shallowT * 0.48);
  waterCol = mix(waterCol, uShoreColor, smoothstep(1.1, 0.08, column) * 0.42);

  vec3  h   = normalize(viewDir + uSunDir);
  float NdH = max(dot(n, h), 0.0);
  float spec = ggxD(NdH, 0.018) * 0.16
             + ggxD(NdH, 0.090) * 0.035;
  float specF = 0.02 + 0.98 * pow(1.0 - max(dot(viewDir, h), 0.0), 5.0);
  vec3 specCol = uSunColor * spec * specF * 0.85;

  float sssView  = pow(max(dot(viewDir, -uSunDir), 0.0), 3.5);
  float sssCrest = smoothstep(0.25, 0.85, vCrest) * 0.5;
  float sss = (sssView * 0.14 + sssCrest * 0.08) * (1.0 - fresnel);
  vec3 sssCol = vec3(0.03, 0.22, 0.24) * sss * uSunColor * 0.55;

  float noise    = foamNoise(vWorldPos.xz * 0.055, uTime * 0.45);
  float crestFoam = smoothstep(0.62, 0.96, vCrest) * (0.28 + 0.32 * noise);
  float wispFoam  = smoothstep(0.42, 0.68, vCrest) * noise * 0.14;
  float shoreFoam = smoothstep(1.05, 0.06, column) * (0.32 + 0.40 * noise);
  shoreFoam *= 0.55 + 0.45 * sin(uTime * 1.7 + vWorldPos.x * 0.35 + vWorldPos.z * 0.28);
  float totalFoam = clamp(crestFoam + wispFoam + shoreFoam, 0.0, 0.90);
  vec3 foamCol = mix(vec3(0.78, 0.86, 0.90), vec3(0.93, 0.96, 0.97), noise);

  vec3 col = mix(waterCol, skyRefl, fresnel);
  col += specCol;
  col += sssCol;
  col  = mix(col, foamCol, totalFoam);

  float fog = 1.0 - exp(-dist * 0.000028);
  vec3 flatView = normalize(viewDir * vec3(1.0, 0.0, 1.0));
  float sunGlaze = pow(max(dot(flatView, normalize(uSunDir * vec3(1.0, 0.0, 1.0))), 0.0), 5.0);
  vec3 horizonGlow = mix(uHorizonColor, uSunColor * 0.55, sunGlaze * 0.28);
  col = mix(col, horizonGlow, fog * 0.32);

  float alpha = smoothstep(-0.08, 0.18, column);
  gl_FragColor = vec4(col, alpha);
}
`;

function buildHeightMap(): THREE.DataTexture {
  const data = new Float32Array(HEIGHT_N * HEIGHT_N);
  const size = WORLD_HALF * 2;
  for (let iz = 0; iz < HEIGHT_N; iz++) {
    const z = -WORLD_HALF + (iz / (HEIGHT_N - 1)) * size;
    for (let ix = 0; ix < HEIGHT_N; ix++) {
      const x = -WORLD_HALF + (ix / (HEIGHT_N - 1)) * size;
      data[iz * HEIGHT_N + ix] = terrainHeight(x, z);
    }
  }
  const tex = new THREE.DataTexture(data, HEIGHT_N, HEIGHT_N, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  tex.flipY = false;
  return tex;
}

export class Ocean {
  mesh: THREE.Mesh;
  skirt: THREE.Mesh;
  material: THREE.ShaderMaterial;
  private gridSize = 700;
  private segments = 360;
  private heightMap: THREE.DataTexture;

  constructor(public waves: GerstnerWaves) {
    const waveA: THREE.Vector4[] = [];
    const waveB: THREE.Vector2[] = [];
    for (let i = 0; i < MAX_WAVES; i++) {
      const w = waves.waves[i];
      waveA.push(w ? new THREE.Vector4(w.dirX, w.dirZ, w.amplitude, w.k) : new THREE.Vector4());
      waveB.push(w ? new THREE.Vector2(w.omega, w.q) : new THREE.Vector2());
    }

    this.heightMap = buildHeightMap();

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime:         { value: 0 },
        uAmpScale:     { value: 1 },
        uNumWaves:     { value: waves.waves.length },
        uWaveA:        { value: waveA },
        uWaveB:        { value: waveB },
        uSunDir:       { value: new THREE.Vector3(0.3, 0.6, 0.2).normalize() },
        uSunColor:     { value: new THREE.Color(1.02, 0.94, 0.80) },
        uSkyColor:     { value: new THREE.Color(0.18, 0.38, 0.62) },
        uHorizonColor: { value: new THREE.Color(0.55, 0.66, 0.74) },
        uDeepColor:    { value: new THREE.Color(0.012, 0.07, 0.11) },
        uShallowColor: { value: new THREE.Color(0.04, 0.20, 0.24) },
        uShoreColor:   { value: new THREE.Color(0.16, 0.28, 0.24) },
        uCamPos:       { value: new THREE.Vector3() },
        uQuality:      { value: 0 },
        uHeightMap:    { value: this.heightMap },
        uWorldHalf:    { value: WORLD_HALF },
      },
    });

    this.mesh = new THREE.Mesh(this.makeGrid(this.segments), this.material);
    this.mesh.frustumCulled = false;

    const skirtGeo = new THREE.PlaneGeometry(20000, 20000, 1, 1);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshBasicMaterial({ color: 0x0c3344 });
    this.skirt = new THREE.Mesh(skirtGeo, skirtMat);
    this.skirt.position.y = -12;
    this.skirt.frustumCulled = false;
  }

  private makeGrid(segments: number): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(this.gridSize, this.gridSize, segments, segments);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  addTo(scene: THREE.Scene) {
    scene.add(this.mesh, this.skirt);
  }

  update(camera: THREE.Camera) {
    const u = this.material.uniforms;
    u.uTime.value     = this.waves.time;
    u.uAmpScale.value = this.waves.amplitudeScale;
    u.uCamPos.value.copy((camera as THREE.PerspectiveCamera).position);

    const step = this.gridSize / this.segments;
    const cx = Math.round(camera.position.x / step) * step;
    const cz = Math.round(camera.position.z / step) * step;
    this.mesh.position.set(cx, 0, cz);
    this.skirt.position.set(camera.position.x, -12, camera.position.z);
  }

  setSun(dir: THREE.Vector3, color: THREE.Color) {
    this.material.uniforms.uSunDir.value.copy(dir).normalize();
    this.material.uniforms.uSunColor.value.copy(color);
  }

  setAtmosphere(sky: THREE.Color, horizon: THREE.Color) {
    this.material.uniforms.uSkyColor.value.copy(sky);
    this.material.uniforms.uHorizonColor.value.copy(horizon);
  }

  setQuality(level: number) {
    this.material.uniforms.uQuality.value = level;
    const segs = presetFor(level).oceanSegments;
    if (segs === this.segments) return;
    this.segments = segs;
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.makeGrid(segs);
  }
}
