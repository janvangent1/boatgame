import * as THREE from 'three';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { Particles } from './Particles';

/**
 * Camera-facing wake ribbon plus spray. Replaces the old white circular
 * point-sprites as the main wake; Particles still handles droplets / confetti.
 */

export interface WakeBoat {
  model: THREE.Object3D;
  spec: { halfExtents: { x: number; y: number; z: number } };
  speedKmh: number;
  wetness: number;
}

interface Sample {
  x: number;
  y: number;
  z: number;
  hx: number;
  hz: number;
  age: number;
  width: number;
  life: number;
}

const MAX_SAMPLES = 72;
const MAX_LIFE = 3.4;

const VERT = /* glsl */ `
attribute float aAge;
attribute float aLife;
attribute float aEdge;
varying float vAge;
varying float vLife;
varying float vEdge;
varying vec2 vUv;
void main() {
  vAge = aAge;
  vLife = aLife;
  vEdge = aEdge;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
varying float vAge;
varying float vLife;
varying float vEdge;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  float t = clamp(vAge / max(vLife, 0.001), 0.0, 1.0);
  float fade = (1.0 - t) * (1.0 - t);
  float edge = 1.0 - abs(vEdge);
  float n = hash(floor(vUv * 28.0) + floor(uTime * 3.0));
  float foam = smoothstep(0.15, 0.85, edge) * (0.55 + 0.45 * n);
  float alpha = foam * fade * 0.72;
  if (alpha < 0.02) discard;
  vec3 col = mix(vec3(0.72, 0.84, 0.90), vec3(0.93, 0.97, 0.99), foam);
  gl_FragColor = vec4(col, alpha);
}
`;

export class Wake {
  readonly mesh: THREE.Mesh;
  private samples: Sample[] = [];
  private geo: THREE.BufferGeometry;
  private positions: Float32Array;
  private ages: Float32Array;
  private lives: Float32Array;
  private edges: Float32Array;
  private uvs: Float32Array;
  private spray: Particles;
  private ownsSpray: boolean;
  private sprayTimer = 0;
  private readonly _stern = new THREE.Vector3();
  private readonly _back = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private readonly _toCam = new THREE.Vector3();
  private readonly _side = new THREE.Vector3();
  private readonly _tangent = new THREE.Vector3();
  private readonly _foam = new THREE.Color(0.86, 0.93, 0.96);

  constructor(
    private waves: GerstnerWaves,
    particles?: Particles,
  ) {
    this.ownsSpray = !particles;
    this.spray = particles ?? new Particles();

    const vertCount = MAX_SAMPLES * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.ages = new Float32Array(vertCount);
    this.lives = new Float32Array(vertCount);
    this.edges = new Float32Array(vertCount);
    this.uvs = new Float32Array(vertCount * 2);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('aAge', new THREE.BufferAttribute(this.ages, 1));
    this.geo.setAttribute('aLife', new THREE.BufferAttribute(this.lives, 1));
    this.geo.setAttribute('aEdge', new THREE.BufferAttribute(this.edges, 1));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));

    const indices: number[] = [];
    for (let i = 0; i < MAX_SAMPLES - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
    this.geo.setIndex(indices);
    this.geo.setDrawRange(0, 0);

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  get sprayPoints(): THREE.Points {
    return this.spray.points;
  }

  update(dt: number, camera: THREE.Camera, boat: WakeBoat | null): void {
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = this.waves.time;

    for (const s of this.samples) s.age += dt;
    this.samples = this.samples.filter((s) => s.age < s.life);

    if (boat && boat.wetness > 0.05 && boat.speedKmh > 6) {
      this.emit(boat, dt);
    }

    this.rebuildRibbon(camera);
    if (this.ownsSpray) this.spray.update(dt);
  }

  private emit(boat: WakeBoat, dt: number): void {
    const q = boat.model.quaternion;
    this._fwd.set(0, 0, -1).applyQuaternion(q);
    this._back.set(0, 0, 1).applyQuaternion(q);
    this._right.set(1, 0, 0).applyQuaternion(q);

    this._stern.set(0, 0, boat.spec.halfExtents.z * 0.92).applyQuaternion(q).add(boat.model.position);
    this._stern.y = this.waves.getHeight(this._stern.x, this._stern.z) + 0.06;

    const last = this.samples[this.samples.length - 1];
    const dist = last ? Math.hypot(this._stern.x - last.x, this._stern.z - last.z) : 999;
    if (dist > 0.55) {
      this.samples.push({
        x: this._stern.x,
        y: this._stern.y,
        z: this._stern.z,
        hx: this._fwd.x,
        hz: this._fwd.z,
        age: 0,
        width: boat.spec.halfExtents.x * (1.15 + Math.min(boat.speedKmh / 80, 0.7)),
        life: MAX_LIFE,
      });
      if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    }

    this.sprayTimer += dt;
    const interval = boat.speedKmh > 28 ? 0.03 : 0.055;
    if (this.sprayTimer >= interval) {
      this.sprayTimer = 0;
      const speed = 1.4 + boat.speedKmh * 0.03;
      this.spray.spawn(
        this._stern.clone(),
        this._back.clone().multiplyScalar(speed).setY(0.4 + Math.random() * 0.6),
        this._foam,
        0.28 + Math.random() * 0.22,
        0.55 + Math.random() * 0.45,
        -2.5,
        0.8,
      );
      if (boat.speedKmh > 26 && boat.wetness > 0.35) {
        for (const side of [-1, 1]) {
          const bow = new THREE.Vector3(side * boat.spec.halfExtents.x, 0.25, -boat.spec.halfExtents.z * 0.82)
            .applyQuaternion(q)
            .add(boat.model.position);
          bow.y = this.waves.getHeight(bow.x, bow.z) + 0.2;
          const vel = this._right.clone().multiplyScalar(side * (2.2 + Math.random() * 2.4));
          vel.y = 2.2 + Math.random() * 1.8;
          vel.addScaledVector(this._fwd, 1.2);
          this.spray.spawn(bow, vel, this._foam, 0.18 + Math.random() * 0.16, 0.45 + Math.random() * 0.3, -9, 0.6);
        }
      }
    }
  }

  private rebuildRibbon(camera: THREE.Camera): void {
    const n = this.samples.length;
    if (n < 2) {
      this.geo.setDrawRange(0, 0);
      return;
    }

    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const prev = this.samples[Math.max(i - 1, 0)];
      const next = this.samples[Math.min(i + 1, n - 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tlen = Math.hypot(tx, tz) || 1;
      tx /= tlen;
      tz /= tlen;

      this._toCam.set(camera.position.x - s.x, camera.position.y - s.y, camera.position.z - s.z);
      // Camera-facing: width axis is perpendicular to both the trail and the view.
      this._tangent.set(tx, 0, tz);
      this._side.crossVectors(this._toCam, this._tangent);
      if (this._side.lengthSq() < 1e-6) this._side.set(-tz, 0, tx);
      this._side.normalize();

      const grow = 1 + s.age * 0.55;
      const w = s.width * grow;
      const y = this.waves.getHeight(s.x, s.z) + 0.05;

      const i0 = i * 2;
      const i1 = i0 + 1;
      this.positions[i0 * 3] = s.x + this._side.x * w;
      this.positions[i0 * 3 + 1] = y + this._side.y * w * 0.15;
      this.positions[i0 * 3 + 2] = s.z + this._side.z * w;
      this.positions[i1 * 3] = s.x - this._side.x * w;
      this.positions[i1 * 3 + 1] = y - this._side.y * w * 0.15;
      this.positions[i1 * 3 + 2] = s.z - this._side.z * w;
      this.ages[i0] = this.ages[i1] = s.age;
      this.lives[i0] = this.lives[i1] = s.life;
      this.edges[i0] = 1;
      this.edges[i1] = -1;
      this.uvs[i0 * 2] = i / Math.max(n - 1, 1);
      this.uvs[i0 * 2 + 1] = 1;
      this.uvs[i1 * 2] = i / Math.max(n - 1, 1);
      this.uvs[i1 * 2 + 1] = 0;
    }

    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAge.needsUpdate = true;
    this.geo.attributes.aLife.needsUpdate = true;
    this.geo.attributes.aEdge.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.geo.computeBoundingSphere();
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
