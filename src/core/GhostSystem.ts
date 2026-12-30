import * as THREE from 'three';
import { buildBoatModel } from '../boats/BoatVisuals';
import { BoatSpec } from '../boats/BoatSpec';

const SAMPLE_HZ = 20; // frames per second to record
const SAMPLE_DT = 1 / SAMPLE_HZ;
const FLOATS_PER_FRAME = 7; // x y z qx qy qz qw

const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();

export class GhostRecorder {
  private frames: number[] = [];
  private accum = 0;

  reset() {
    this.frames = [];
    this.accum = 0;
  }

  tick(dt: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
    this.accum += dt;
    while (this.accum >= SAMPLE_DT) {
      this.accum -= SAMPLE_DT;
      this.frames.push(pos.x, pos.y, pos.z, quat.x, quat.y, quat.z, quat.w);
    }
  }

  save(key: string, boatId: string) {
    if (this.frames.length < FLOATS_PER_FRAME) return;
    const raw = new Float32Array(this.frames);
    const bytes = new Uint8Array(raw.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    try {
      localStorage.setItem(key, JSON.stringify({ v: 1, boatId, data: btoa(bin) }));
    } catch { /* storage full */ }
  }
}

export class GhostPlayer {
  model: THREE.Group | null = null;
  active = false;

  private data: Float32Array | null = null;
  private frameCount = 0;
  private time = 0;

  load(key: string, scene: THREE.Scene, getSpec: (boatId: string) => BoatSpec): boolean {
    this.dispose(scene);
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as { v: number; boatId: string; data: string };
      const bin = atob(parsed.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      this.data = new Float32Array(bytes.buffer);
      this.frameCount = Math.floor(this.data.length / FLOATS_PER_FRAME);
      this.time = 0;
      this.model = buildBoatModel(getSpec(parsed.boatId));
      applyGhostMaterial(this.model);
      scene.add(this.model);
      this.active = true;
      return true;
    } catch {
      return false;
    }
  }

  advance(dt: number) {
    if (!this.active || !this.data || !this.model) return;
    this.time += dt;
    const frameF = this.time * SAMPLE_HZ;
    const f0 = Math.floor(frameF);
    if (f0 >= this.frameCount - 1) {
      this.model.visible = false;
      return;
    }
    this.model.visible = true;
    const alpha = frameF - f0;
    const i0 = f0 * FLOATS_PER_FRAME;
    const i1 = i0 + FLOATS_PER_FRAME;
    const d = this.data;
    this.model.position.set(
      d[i0]   + (d[i1]   - d[i0])   * alpha,
      d[i0+1] + (d[i1+1] - d[i0+1]) * alpha,
      d[i0+2] + (d[i1+2] - d[i0+2]) * alpha,
    );
    _q0.set(d[i0+3], d[i0+4], d[i0+5], d[i0+6]);
    _q1.set(d[i1+3], d[i1+4], d[i1+5], d[i1+6]);
    this.model.quaternion.slerpQuaternions(_q0, _q1, alpha);
  }

  dispose(scene: THREE.Scene) {
    if (this.model) { scene.remove(this.model); this.model = null; }
    this.data = null;
    this.frameCount = 0;
    this.time = 0;
    this.active = false;
  }
}

function applyGhostMaterial(group: THREE.Group) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x5599ff,
    emissive: 0x1133aa,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.material = mat;
      obj.castShadow = false;
    }
  });
}
