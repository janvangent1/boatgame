import * as THREE from 'three';

const COUNT = 900;

/** Simple camera-following rain streaks — CPU positions, GPU lines. Skippable. */
export class RainFx {
  readonly lines: THREE.LineSegments;
  private pos: Float32Array;
  private vel: Float32Array;
  enabled = false;

  constructor() {
    this.pos = new Float32Array(COUNT * 6);
    this.vel = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) this.respawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xc5d4e0, transparent: true, opacity: 0.45, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(geo, mat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.lines.visible = on;
  }

  update(dt: number, cam: THREE.Camera) {
    if (!this.enabled) return;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    for (let i = 0; i < COUNT; i++) {
      const o = i * 6;
      this.pos[o + 1] -= this.vel[i] * dt;
      this.pos[o + 4] -= this.vel[i] * dt;
      this.pos[o] += 4 * dt;
      this.pos[o + 3] += 4 * dt;
      if (this.pos[o + 1] < cy - 8) this.respawn(i, false, cx, cy, cz);
    }
    (this.lines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private respawn(i: number, scatter: boolean, cx = 0, cy = 12, cz = 0) {
    const o = i * 6;
    const x = cx + (Math.random() - 0.5) * 70;
    const y = cy + (scatter ? Math.random() * 28 : 18 + Math.random() * 10);
    const z = cz + (Math.random() - 0.5) * 70;
    const len = 0.7 + Math.random() * 0.9;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.pos[o + 3] = x + 0.15; this.pos[o + 4] = y - len; this.pos[o + 5] = z;
    this.vel[i] = 22 + Math.random() * 16;
  }
}
