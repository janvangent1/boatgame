import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildTerrainMesh, buildTerrainCollider, terrainHeight, riverPoint } from './Terrain';
import { GerstnerWaves } from '../water/GerstnerWaves';

/** Static scenery: terrain, trees, docks, river channel markers. */
export class World {
  group = new THREE.Group();
  /** decorative buoys that bob on the waves */
  private bobbers: THREE.Object3D[] = [];

  constructor(private waves: GerstnerWaves) {}

  build(scene: THREE.Scene, physics: RAPIER.World) {
    const terrain = buildTerrainMesh();
    this.group.add(terrain);
    buildTerrainCollider(physics);

    this.addTrees();
    this.addDock(physics, new THREE.Vector3(55, 0, 195), 0);            // start dock at the coast
    const [rx, rz] = riverPoint(0.85);
    this.addDock(physics, new THREE.Vector3(rx + 30, 0, rz), Math.PI / 2); // upriver dock
    this.addChannelMarkers();

    scene.add(this.group);
  }

  /** simple low-poly pines + palms on land */
  private addTrees() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3, 6);
    const leafGeo = new THREE.ConeGeometry(2.2, 5.5, 7);

    const trees = new THREE.Group();
    let placed = 0;
    let attempts = 0;
    const rand = mulberry32(1234);
    while (placed < 260 && attempts < 4000) {
      attempts++;
      const x = (rand() - 0.5) * 3600;
      const z = (rand() - 0.5) * 3600;
      const h = terrainHeight(x, z);
      if (h < 2.2 || h > 18) continue;
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.5;
      const leaves = new THREE.Mesh(leafGeo, leafMat);
      leaves.position.y = 5.2;
      t.add(trunk, leaves);
      const s = 0.7 + rand() * 0.9;
      t.scale.setScalar(s);
      t.position.set(x, h - 0.2, z);
      trunk.castShadow = leaves.castShadow = true;
      trees.add(t);
      placed++;
    }
    this.group.add(trees);
  }

  private addDock(physics: RAPIER.World, pos: THREE.Vector3, rotY: number) {
    const dock = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.9 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 24), plankMat);
    deck.position.y = 1.0;
    deck.castShadow = deck.receiveShadow = true;
    dock.add(deck);
    const postGeo = new THREE.CylinderGeometry(0.22, 0.22, 4, 6);
    for (let i = 0; i < 6; i++) {
      for (const x of [-2.6, 2.6]) {
        const post = new THREE.Mesh(postGeo, plankMat);
        post.position.set(x, -0.6, -10 + i * 4.4);
        dock.add(post);
      }
    }
    dock.position.copy(pos);
    dock.rotation.y = rotY;
    this.group.add(dock);

    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const body = physics.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y + 1, pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    );
    physics.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.3, 12), body);
  }

  /** red/green buoys marking the river channel */
  private addChannelMarkers() {
    for (let t = 0.05; t < 0.95; t += 0.06) {
      const [x, z] = riverPoint(t);
      const [x2, z2] = riverPoint(Math.min(t + 0.02, 1));
      // direction along the river → offset sideways
      const dx = x2 - x, dz = z2 - z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      for (const [side, color] of [[1, 0xd32f2f], [-1, 0x2e7d32]] as const) {
        const buoy = makeBuoy(color);
        buoy.position.set(x + nx * 26 * side, 0, z + nz * 26 * side);
        this.group.add(buoy);
        this.bobbers.push(buoy);
      }
    }
  }

  /** make decorative objects bob on the water */
  update() {
    for (const b of this.bobbers) {
      b.position.y = this.waves.getHeight(b.position.x, b.position.z) - 0.15;
      b.rotation.x = Math.sin(this.waves.time * 1.3 + b.position.x) * 0.06;
      b.rotation.z = Math.cos(this.waves.time * 1.1 + b.position.z) * 0.06;
    }
  }
}

export function makeBuoy(color: number): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.7, 1.0, 10),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
  );
  base.position.y = 0.5;
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.55, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
  );
  stripe.position.y = 1.2;
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff176, emissive: 0xfff176, emissiveIntensity: 0.7 })
  );
  top.position.y = 1.6;
  base.castShadow = true;
  g.add(base, stripe, top);
  return g;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
