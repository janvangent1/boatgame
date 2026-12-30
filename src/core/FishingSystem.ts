import * as THREE from 'three';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { terrainHeight } from '../world/Terrain';

const CATCH_R2 = 6 * 6;
const FISH_COLORS = [0x42a5f5, 0xff7043, 0x8bc34a, 0xffca28, 0xab47bc];

interface Fish {
  x: number; z: number;
  obj: THREE.Group;
  caught: boolean;
  phase: number;
  driftAngle: number;
  homeX: number; homeZ: number;
}

/** Shared fish pool for the Fishing Derby mode — whoever drives over a fish catches it, for everyone. */
export class FishingSystem {
  group = new THREE.Group();
  private fish: Fish[] = [];

  constructor() {
    for (const [x, z] of generatePositions()) {
      const obj = buildFishMesh(FISH_COLORS[Math.floor(Math.random() * FISH_COLORS.length)]);
      obj.position.set(x, 0, z);
      this.group.add(obj);
      this.fish.push({ x, z, obj, caught: false, phase: Math.random() * Math.PI * 2, driftAngle: Math.random() * Math.PI * 2, homeX: x, homeZ: z });
    }
  }

  /** Returns true if this position caught a (still uncaught) fish. Drive-over (Easy / AI fallback). */
  checkCatch(pos: THREE.Vector3): boolean {
    const hit = this.fishInRange(pos, CATCH_R2);
    if (!hit) return false;
    hit.caught = true;
    hit.obj.visible = false;
    return true;
  }

  fishInRange(pos: THREE.Vector3, r2 = CATCH_R2): Fish | null {
    for (const f of this.fish) {
      if (f.caught) continue;
      const dx = pos.x - f.x, dz = pos.z - f.z;
      if (dx * dx + dz * dz < r2) return f;
    }
    return null;
  }

  /**
   * Normal / Realistic: boat must be slow and the player must hold catch.
   * Returns true when a fish is hauled aboard.
   */
  tryHaul(pos: THREE.Vector3, speedKmh: number, holding: boolean, maxSpeedKmh = 16): boolean {
    if (!holding || speedKmh > maxSpeedKmh) return false;
    return this.checkCatch(pos);
  }

  nearFish(pos: THREE.Vector3, radius = 16): boolean {
    return this.fishInRange(pos, radius * radius) !== null;
  }

  /** Nearest uncaught fish to (x,z), or null if the pool is empty — used by AI fishers. */
  nearest(x: number, z: number): { x: number; z: number } | null {
    let best: Fish | null = null;
    let bestD2 = Infinity;
    for (const f of this.fish) {
      if (f.caught) continue;
      const d2 = (f.x - x) ** 2 + (f.z - z) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = f; }
    }
    return best ? { x: best.x, z: best.z } : null;
  }

  get remaining() {
    return this.fish.reduce((n, f) => n + (f.caught ? 0 : 1), 0);
  }
  get total() {
    return this.fish.length;
  }

  miniDots(): { x: number; z: number; done: boolean; current: boolean }[] {
    return this.fish.map(f => ({ x: f.x, z: f.z, done: f.caught, current: false }));
  }

  update(dt: number, waves: GerstnerWaves) {
    for (const f of this.fish) {
      if (f.caught) continue;
      f.phase += dt;
      // gentle wander within a small radius of its home spot
      f.driftAngle += (Math.random() - 0.5) * dt * 0.6;
      f.x += Math.cos(f.driftAngle) * dt * 0.5;
      f.z += Math.sin(f.driftAngle) * dt * 0.5;
      const dx = f.x - f.homeX, dz = f.z - f.homeZ;
      if (dx * dx + dz * dz > 12 * 12) { f.driftAngle = Math.atan2(f.homeZ - f.z, f.homeX - f.x); }
      f.obj.position.set(f.x, waves.getHeight(f.x, f.z) + 0.15 + Math.sin(f.phase * 2.2) * 0.06, f.z);
      f.obj.rotation.y = -f.driftAngle - Math.PI / 2;
    }
  }

  dispose() {
    for (const f of this.fish) f.obj.removeFromParent();
    this.fish = [];
  }
}

function generatePositions(): [number, number][] {
  const out: [number, number][] = [];
  for (let x = -180; x <= 180; x += 45) {
    for (let z = -480; z <= -60; z += 45) {
      const jx = x + (Math.random() - 0.5) * 26;
      const jz = z + (Math.random() - 0.5) * 26;
      if (terrainHeight(jx, jz) < -1.0) out.push([jx, jz]);
    }
  }
  return out;
}

function buildFishMesh(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat);
  body.scale.set(1.0, 0.65, 1.9);
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.5, 8), mat);
  tail.rotation.x = Math.PI / 2;
  tail.position.set(0, 0, 0.75);
  g.add(tail);
  g.traverse(o => { o.castShadow = true; });
  return g;
}
