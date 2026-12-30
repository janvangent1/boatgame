import * as THREE from 'three';

const SAMPLE_HZ = 20;
const SAMPLE_DT = 1 / SAMPLE_HZ;
const FLOATS = 7;
const MAX_SECONDS = 8;

/** Records the last few seconds of boat transforms for a short finish replay. */
export class ReplayRecorder {
  private frames: number[] = [];
  private accum = 0;
  private maxFrames = SAMPLE_HZ * MAX_SECONDS;

  reset() {
    this.frames = [];
    this.accum = 0;
  }

  tick(dt: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
    this.accum += dt;
    while (this.accum >= SAMPLE_DT) {
      this.accum -= SAMPLE_DT;
      this.frames.push(pos.x, pos.y, pos.z, quat.x, quat.y, quat.z, quat.w);
      const extra = this.frames.length - this.maxFrames * FLOATS;
      if (extra > 0) this.frames.splice(0, extra);
    }
  }

  snapshot(): Float32Array {
    return new Float32Array(this.frames);
  }
}

export class ReplayPlayer {
  active = false;
  done = false;
  private data: Float32Array | null = null;
  private frameCount = 0;
  private time = 0;
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  readonly position = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();

  start(data: Float32Array) {
    this.data = data;
    this.frameCount = Math.floor(data.length / FLOATS);
    this.time = 0;
    this.active = this.frameCount >= 2;
    this.done = !this.active;
    if (this.active) this.sample(0);
  }

  stop() {
    this.active = false;
    this.done = true;
    this.data = null;
  }

  advance(dt: number) {
    if (!this.active || !this.data) return;
    this.time += dt;
    const frameF = this.time * SAMPLE_HZ;
    if (frameF >= this.frameCount - 1) {
      this.sample(this.frameCount - 1);
      this.active = false;
      this.done = true;
      return;
    }
    this.sample(frameF);
  }

  private sample(frameF: number) {
    if (!this.data) return;
    const f0 = Math.min(this.frameCount - 2, Math.max(0, Math.floor(frameF)));
    const alpha = Math.min(1, Math.max(0, frameF - f0));
    const i0 = f0 * FLOATS;
    const i1 = i0 + FLOATS;
    const d = this.data;
    this.position.set(
      d[i0] + (d[i1] - d[i0]) * alpha,
      d[i0 + 1] + (d[i1 + 1] - d[i0 + 1]) * alpha,
      d[i0 + 2] + (d[i1 + 2] - d[i0 + 2]) * alpha,
    );
    this.q0.set(d[i0 + 3], d[i0 + 4], d[i0 + 5], d[i0 + 6]);
    this.q1.set(d[i1 + 3], d[i1 + 4], d[i1 + 5], d[i1 + 6]);
    this.quaternion.slerpQuaternions(this.q0, this.q1, alpha);
  }
}
