import * as THREE from 'three';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { terrainHeight, riverPoint } from '../world/Terrain';

// All positions are in the safe central sea corridor (x ∈ [-200,200], z < -100),
// verified to be ≥ 200 m from every island centre so ih < -1.5 everywhere.
const SEA_POSITIONS: [number, number][] = [
  [  40, -110],  // near spawn
  [ -90, -200],
  [ 160, -300],
  [-140, -410],
  [  80, -510],
  [ -60, -600],
  [ 180, -570],
  [   0, -700],
  [ 100, -780],
  [ -30, -900],
];

// River chests use early t values (z ≈ 250 and z ≈ 370) — reachable by
// sailing into the river mouth and going a short distance upstream.
const RIVER_T = [0.08, 0.16];

const COLLECT_R2 = 9 * 9;

interface Chest {
  x: number; z: number;
  obj: THREE.Group;
  collected: boolean;
  phase: number;
}

export class TreasureSystem {
  group = new THREE.Group();
  private chests: Chest[] = [];
  collected = 0;
  readonly total: number;

  constructor() {
    // Safety net: drop any sea position where terrain is shallower than 1 m.
    const safe = SEA_POSITIONS.filter(([x, z]) => terrainHeight(x, z) < -1.0);
    const river = RIVER_T.map(t => riverPoint(t));
    const positions = [...safe, ...river];
    this.total = positions.length;

    for (const [x, z] of positions) {
      const obj = buildChestMesh();
      obj.position.set(x, 0, z);
      this.group.add(obj);
      this.chests.push({ x, z, obj, collected: false, phase: Math.random() * Math.PI * 2 });
    }
  }

  checkCollection(pos: THREE.Vector3): boolean {
    for (const c of this.chests) {
      if (c.collected) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      if (dx * dx + dz * dz < COLLECT_R2) {
        c.collected = true;
        c.obj.visible = false;
        this.collected++;
        return true;
      }
    }
    return false;
  }

  nearest(x: number, z: number): { x: number; z: number; dist: number } | null {
    let best: Chest | null = null;
    let bestD = Infinity;
    for (const c of this.chests) {
      if (c.collected) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best ? { x: best.x, z: best.z, dist: bestD } : null;
  }

  /** 0 = far, 1 = on top of the nearest chest. */
  heat(x: number, z: number): number {
    const n = this.nearest(x, z);
    if (!n) return 0;
    return Math.max(0, Math.min(1, 1 - n.dist / 280));
  }

  miniDots(): { x: number; z: number; done: boolean; current: boolean }[] {
    return this.chests.map(c => ({ x: c.x, z: c.z, done: c.collected, current: false }));
  }

  miniDotsNear(x: number, z: number): { x: number; z: number; done: boolean; current: boolean }[] {
    const n = this.nearest(x, z);
    return this.chests.map(c => ({
      x: c.x, z: c.z, done: c.collected,
      current: !!n && !c.collected && c.x === n.x && c.z === n.z,
    }));
  }

  update(dt: number, waves: GerstnerWaves, boatX = 0, boatZ = 0) {
    const near = this.nearest(boatX, boatZ);
    for (const c of this.chests) {
      if (c.collected) continue;
      c.phase += dt;
      const pulse = near && c.x === near.x && c.z === near.z
        ? 1 + Math.max(0, 1 - near.dist / 90) * 0.55
        : 1;
      c.obj.scale.setScalar(pulse);
      c.obj.position.y = waves.getHeight(c.x, c.z) + 0.55 + Math.sin(c.phase * 1.3) * 0.2;
      c.obj.rotation.y += dt * 0.28;
    }
  }

  dispose() {
    for (const c of this.chests) c.obj.removeFromParent();
    this.chests = [];
    this.collected = 0;
  }
}

function buildChestMesh(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7b4f2e, roughness: 0.88 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd700, roughness: 0.22, metalness: 0.88,
    emissive: 0xffd700, emissiveIntensity: 0.45,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.88, 0.9), wood);
  body.position.y = 0.44;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.9), wood);
  lid.position.y = 1.09;
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.12, 0.93), gold);
  band.position.y = 0.58;
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.14), gold);
  lock.position.set(0, 0.8, 0.48);

  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.1, 0.07, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xffd700, emissiveIntensity: 2.2 }),
  );
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.06;

  g.add(body, lid, band, lock, glowRing);
  g.traverse(o => { o.castShadow = true; });
  return g;
}
