import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadGltfScene } from '../render/gltf';
import { cloneLoadedBoatModel } from '../boats/BoatModels';
import { CANOE, FISHINGBOAT, JETSKI, SPEEDBOAT } from '../boats/BoatSpec';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildTerrainMesh, buildTerrainCollider, terrainHeight, riverPoint } from './Terrain';
import { GerstnerWaves } from '../water/GerstnerWaves';

interface Gull {
  obj: THREE.Group; cx: number; cz: number; r: number; angle: number; speed: number;
  height: number; flapPhase: number; heightPhase: number;
  wingL: THREE.Object3D; wingR: THREE.Object3D;
}
interface Dolphin { obj: THREE.Group; px: number; pz: number; jumpH: number; period: number; timer: number; heading: number; }
interface Whale { obj: THREE.Group; px: number; pz: number; timer: number; breachDur: number; breachT: number; active: boolean; }
interface PropBoat { obj: THREE.Group; px: number; pz: number; }
interface ReedClump { obj: THREE.Object3D; px: number; pz: number; phase: number; wet: boolean; }
interface TreePlacement { x: number; y: number; z: number; scale: number; rotY: number; variant: number; }

interface MeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  local: THREE.Matrix4;
}

/** Contract paths for env GLBs. Missing files fall back to procedural meshes. */
export const ENV_MODELS = {
  trees: '/models/env/trees.glb',
  dock: '/models/env/dock.glb',
  buoy: '/models/env/buoy.glb',
  harbour: '/models/env/harbour.glb',
} as const;

let buoyTemplate: THREE.Object3D | null = null;

/**
 * Load a GLB if it exists. Returns null on 404 / parse failure so callers can
 * keep the procedural fallback. Safe to call from graphics or gameplay later.
 */
export async function loadEnvGltf(url: string): Promise<THREE.Group | null> {
  try {
    const probe = await fetch(url, { method: 'GET' });
    if (!probe.ok) return null;
    return await loadGltfScene(url);
  } catch {
    return null;
  }
}

/** Static scenery: terrain, trees, docks, harbour, river markers, wildlife. */
export class World {
  group = new THREE.Group();
  private bobbers: THREE.Object3D[] = [];
  private gulls: Gull[] = [];
  private dolphins: Dolphin[] = [];
  private whale: Whale | null = null;
  private propBoats: PropBoat[] = [];
  private reeds: ReedClump[] = [];
  private treePlacements: TreePlacement[] = [];
  private treeRoot = new THREE.Group();
  private dockRoots: THREE.Group[] = [];
  private harbourRoot = new THREE.Group();
  private channelRoot = new THREE.Group();
  private harbourBuoys: THREE.Group[] = [];
  private harbourBoats: PropBoat[] = [];

  constructor(private waves: GerstnerWaves) {}

  build(scene: THREE.Scene, physics: RAPIER.World) {
    const terrain = buildTerrainMesh();
    this.group.add(terrain);
    buildTerrainCollider(physics);

    this.addTrees();
    this.addDock(physics, new THREE.Vector3(55, 0, 195), 0);
    const [rx, rz] = riverPoint(0.85);
    this.addDock(physics, new THREE.Vector3(rx + 30, 0, rz), Math.PI / 2);
    this.addHarbour(physics);
    this.addChannelMarkers();
    this.addShoreLife();
    this.addSeagulls();
    this.addDolphins();
    this.addWhale();
    this.addPropBoats(physics);

    scene.add(this.group);
    void this.upgradeFromModels();
  }

  /** Instanced pines / broadleaf / palms. GLB swap happens later if trees.glb exists. */
  private addTrees() {
    this.treeRoot.name = 'trees';
    this.group.add(this.treeRoot);

    const rand = mulberry32(1234);
    let placed = 0;
    let attempts = 0;
    while (placed < 260 && attempts < 4000) {
      attempts++;
      const x = (rand() - 0.5) * 3600;
      const z = (rand() - 0.5) * 3600;
      const h = terrainHeight(x, z);
      if (h < 1.6 || h > 18) continue;
      const variant = h < 5.4 && rand() > 0.42 ? 2 : rand() > 0.72 ? 1 : 0;
      this.treePlacements.push({
        x, y: h - 0.15, z,
        scale: 0.72 + rand() * 0.85,
        rotY: rand() * Math.PI * 2,
        variant,
      });
      placed++;
    }
    this.buildProceduralTreeInstances();
  }

  private buildProceduralTreeInstances() {
    this.clearGroup(this.treeRoot);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.92 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x3d5a32, roughness: 0.86 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f5a32, roughness: 0.84 });
    const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x8d6e4c, roughness: 0.9 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x4a6234, roughness: 0.8, side: THREE.DoubleSide });

    const byVariant: TreePlacement[][] = [[], [], []];
    for (const p of this.treePlacements) byVariant[p.variant].push(p);

    this.addInstancedParts(this.treeRoot, byVariant[0], [
      { geometry: translateGeo(new THREE.CylinderGeometry(0.18, 0.34, 3.1, 8), 0, 1.55, 0), material: trunkMat, tint: false },
      { geometry: pineCrownGeometry(), material: pineMat, tint: true },
    ]);
    this.addInstancedParts(this.treeRoot, byVariant[1], [
      { geometry: translateGeo(new THREE.CylinderGeometry(0.2, 0.36, 2.6, 8), 0, 1.3, 0), material: trunkMat, tint: false },
      { geometry: broadleafCrownGeometry(), material: leafMat, tint: true },
    ]);
    this.addInstancedParts(this.treeRoot, byVariant[2], [
      { geometry: palmTrunkGeometry(), material: palmTrunkMat, tint: false },
      { geometry: palmFrondGeometry(), material: frondMat, tint: true },
    ]);
  }

  private addInstancedParts(
    parent: THREE.Object3D,
    placements: TreePlacement[],
    parts: { geometry: THREE.BufferGeometry; material: THREE.Material; tint: boolean }[],
  ) {
    if (!placements.length) return;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (part.tint) {
          tint.setHSL(0.28 + (i % 7) * 0.008, 0.45, 0.32 + (i % 5) * 0.02);
          mesh.setColorAt(i, tint);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }

  private addDock(physics: RAPIER.World, pos: THREE.Vector3, rotY: number) {
    const dock = new THREE.Group();
    dock.name = 'dock';
    dock.add(buildDockVisual(6, 24));
    dock.position.copy(pos);
    dock.rotation.y = rotY;
    this.group.add(dock);
    this.dockRoots.push(dock);
    this.addDockCollider(physics, pos, rotY, 3, 0.3, 12, pos.y + 1);
  }

  private addDockCollider(
    physics: RAPIER.World, pos: THREE.Vector3, rotY: number,
    hx: number, hy: number, hz: number, y: number,
  ) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const body = physics.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, y, pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    physics.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
  }

  /** Small marina around the spawn dock at (55, 195). Spawn stays at (40, 165). */
  private addHarbour(physics: RAPIER.World) {
    this.harbourRoot.name = 'harbour';
    this.group.add(this.harbourRoot);

    const wood = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.88 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.9 });
    const shedWall = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.7 });
    const shedRoof = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.75 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x455a64, roughness: 0.45, metalness: 0.35 });
    const lampGlow = new THREE.MeshStandardMaterial({
      color: 0xfff3c4, emissive: 0xffe082, emissiveIntensity: 0.85, roughness: 0.35,
    });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xa1887f, roughness: 0.85 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.55, metalness: 0.2 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xd7ccc8, roughness: 0.9 });

    // Boardwalk from the spawn dock north onto the beach.
    const boardwalk = new THREE.Group();
    boardwalk.add(buildDockVisual(3.4, 46, 1.15));
    boardwalk.position.set(55, 0, 230);
    this.harbourRoot.add(boardwalk);
    this.addDockCollider(physics, new THREE.Vector3(55, 0, 230), 0, 1.7, 0.28, 23, 1.15);

    // Cross pier east of the boardwalk — extra berths, clear of spawn.
    const cross = new THREE.Group();
    cross.add(buildDockVisual(3.2, 28, 1.1));
    cross.position.set(71, 0, 214);
    cross.rotation.y = Math.PI / 2;
    this.harbourRoot.add(cross);
    this.addDockCollider(physics, new THREE.Vector3(71, 0, 214), Math.PI / 2, 1.6, 0.28, 14, 1.1);

    const shedX = 96, shedZ = 262;
    const shedY = terrainHeight(shedX, shedZ);
    const shed = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.4, 5.4), shedWall);
    walls.position.y = 1.7;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.28, 6.2), shedRoof);
    roof.position.y = 3.55;
    roof.rotation.z = 0.08;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.08), darkWood);
    door.position.set(0, 1.1, 2.74);
    const window = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x81d4fa, roughness: 0.2, metalness: 0.1 }),
    );
    window.position.set(-2.1, 2.0, 2.74);
    walls.castShadow = roof.castShadow = true;
    walls.receiveShadow = true;
    shed.add(walls, roof, door, window);
    shed.position.set(shedX, shedY, shedZ);
    this.harbourRoot.add(shed);
    const shedBody = physics.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(shedX, shedY + 1.7, shedZ),
    );
    physics.createCollider(RAPIER.ColliderDesc.cuboid(3.6, 1.7, 2.7), shedBody);

    const lampSpots: [number, number, number][] = [
      [52.2, 1.0, 186], [57.8, 1.0, 186], [52.2, 1.0, 204], [57.8, 1.0, 204],
      [53.4, 1.15, 222], [56.6, 1.15, 238], [53.4, 1.15, 250],
      [64, 1.1, 214], [78, 1.1, 214], [86, 1.1, 214],
    ];
    for (const [x, deckY, z] of lampSpots) {
      this.harbourRoot.add(makeLampPost(x, deckY, z, metal, lampGlow));
    }

    const crateSpots: [number, number, number, number][] = [
      [57.4, 1.22, 192, 0.2], [57.6, 1.22, 193.1, -0.4], [52.6, 1.22, 200, 0.5],
      [93.2, shedY + 0.4, 258.4, 0.3], [94.4, shedY + 0.4, 259.2, -0.2],
    ];
    for (const [x, y, z, ry] of crateSpots) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.85), crateMat);
      crate.position.set(x, y, z);
      crate.rotation.y = ry;
      crate.castShadow = crate.receiveShadow = true;
      this.harbourRoot.add(crate);
    }
    for (const [x, y, z] of [[52.5, 1.45, 188], [90.6, shedY + 0.55, 259.5], [91.5, shedY + 0.55, 258.6]] as const) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.9, 12), barrelMat);
      barrel.position.set(x, y, z);
      barrel.castShadow = true;
      this.harbourRoot.add(barrel);
    }

    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.5), wood);
    bench.position.set(98.6, shedY + 0.55, 258.2);
    const benchLegL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.45), darkWood);
    benchLegL.position.set(97.9, shedY + 0.25, 258.2);
    const benchLegR = benchLegL.clone();
    benchLegR.position.x = 99.3;
    this.harbourRoot.add(bench, benchLegL, benchLegR);

    const bollardGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.55, 10);
    for (const [x, z] of [[52.4, 190], [57.6, 190], [52.4, 202], [57.6, 202], [66, 212.4], [80, 215.6]] as const) {
      const b = new THREE.Mesh(bollardGeo, metal);
      b.position.set(x, 1.35, z);
      b.castShadow = true;
      this.harbourRoot.add(b);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 12), ropeMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(x, 1.18, z);
      this.harbourRoot.add(coil);
    }

    // Moored dinghies along the cross pier — bob with the waves.
    const moored = [
      { x: 68, z: 208.5, ry: 0.15, color: 0x1565c0 },
      { x: 76, z: 219.6, ry: Math.PI + 0.1, color: 0xc62828 },
      { x: 84, z: 208.8, ry: -0.2, color: 0xf9a825 },
    ];
    for (const [i, m] of moored.entries()) {
      const obj = this.buildPropBoat(m.color, i);
      obj.scale.setScalar(0.72);
      obj.position.set(m.x, 0.2, m.z);
      obj.rotation.y = m.ry;
      this.harbourRoot.add(obj);
      const parked = { obj, px: m.x, pz: m.z };
      this.propBoats.push(parked);
      this.harbourBoats.push(parked);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.ry);
      const body = physics.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(m.x, 0.2, m.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      physics.createCollider(
        RAPIER.ColliderDesc.cuboid(0.75, 0.4, 2.0).setFriction(0.3).setRestitution(0.25),
        body,
      );
    }

    for (const [x, z, color] of [[48, 178, 0xf9a825], [63, 178, 0xf9a825]] as const) {
      const buoy = makeBuoy(color);
      buoy.position.set(x, 0, z);
      this.harbourRoot.add(buoy);
      this.bobbers.push(buoy);
      this.harbourBuoys.push(buoy);
    }
  }

  /** red/green buoys marking the river channel */
  private addChannelMarkers() {
    this.channelRoot.name = 'channel';
    this.group.add(this.channelRoot);
    for (let t = 0.05; t < 0.95; t += 0.06) {
      const [x, z] = riverPoint(t);
      const [x2, z2] = riverPoint(Math.min(t + 0.02, 1));
      const dx = x2 - x, dz = z2 - z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      for (const [side, color] of [[1, 0xd32f2f], [-1, 0x2e7d32]] as const) {
        const buoy = makeBuoy(color);
        buoy.position.set(x + nx * 26 * side, 0, z + nz * 26 * side);
        this.channelRoot.add(buoy);
        this.bobbers.push(buoy);
      }
    }
  }

  /** Rocks and reeds along the river mouth and nearby shore. */
  private addShoreLife() {
    const rand = mulberry32(4242);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7a72, roughness: 0.95 });
    const darkRock = new THREE.MeshStandardMaterial({ color: 0x5c5c56, roughness: 0.93 });
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x5a6e38, roughness: 0.85 });
    const reedHead = new THREE.MeshStandardMaterial({ color: 0x8d6e4c, roughness: 0.8 });

    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    let rocks = 0;
    for (let i = 0; i < 900 && rocks < 70; i++) {
      const x = -90 + rand() * 200;
      const z = 120 + rand() * 160;
      const h = terrainHeight(x, z);
      if (h < -0.35 || h > 2.4) continue;
      const [rx, rz] = riverPoint(0.0);
      const distMouth = Math.hypot(x - rx, z - 150);
      if (distMouth > 95 && Math.abs(x - 55) > 50) continue;
      const rock = new THREE.Mesh(rockGeo, rand() > 0.5 ? rockMat : darkRock);
      const s = 0.45 + rand() * 1.3;
      rock.scale.set(s * (0.8 + rand() * 0.6), s * (0.45 + rand() * 0.4), s * (0.8 + rand() * 0.5));
      rock.position.set(x, h + s * 0.18, z);
      rock.rotation.set(rand() * 0.6, rand() * Math.PI, rand() * 0.5);
      rock.castShadow = rock.receiveShadow = true;
      this.group.add(rock);
      rocks++;
    }

    const stemGeo = new THREE.CylinderGeometry(0.025, 0.04, 1.35, 5);
    let clumps = 0;
    for (let i = 0; i < 700 && clumps < 48; i++) {
      const x = -70 + rand() * 150;
      const z = 125 + rand() * 150;
      const h = terrainHeight(x, z);
      if (h < -0.8 || h > 1.15) continue;
      const clump = new THREE.Group();
      const n = 5 + Math.floor(rand() * 6);
      for (let k = 0; k < n; k++) {
        const stem = new THREE.Mesh(stemGeo, reedMat);
        stem.position.set((rand() - 0.5) * 0.7, 0.67, (rand() - 0.5) * 0.7);
        stem.rotation.z = (rand() - 0.5) * 0.25;
        stem.rotation.x = (rand() - 0.5) * 0.25;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), reedHead);
        head.scale.set(0.7, 1.6, 0.7);
        head.position.set(stem.position.x, 1.38, stem.position.z);
        clump.add(stem, head);
      }
      const wet = h < 0.15;
      clump.position.set(x, wet ? 0 : h, z);
      this.group.add(clump);
      this.reeds.push({ obj: clump, px: x, pz: z, phase: rand() * Math.PI * 2, wet });
      clumps++;
    }
  }

  update(dt = 0) {
    const t = this.waves.time;
    for (const b of this.bobbers) {
      b.position.y = this.waves.getHeight(b.position.x, b.position.z) - 0.15;
      b.rotation.x = Math.sin(t * 1.3 + b.position.x) * 0.06;
      b.rotation.z = Math.cos(t * 1.1 + b.position.z) * 0.06;
    }
    for (const pb of this.propBoats) {
      pb.obj.position.y = this.waves.getHeight(pb.px, pb.pz) + 0.25;
      pb.obj.rotation.x = Math.sin(t * 0.7 + pb.px * 0.1) * 0.035;
      pb.obj.rotation.z = Math.cos(t * 0.5 + pb.pz * 0.1) * 0.035;
    }
    for (const reed of this.reeds) {
      if (reed.wet) reed.obj.position.y = this.waves.getHeight(reed.px, reed.pz) - 0.15;
      reed.obj.rotation.z = Math.sin(t * 1.4 + reed.phase) * 0.1;
      reed.obj.rotation.x = Math.cos(t * 1.1 + reed.phase) * 0.08;
    }
    if (dt <= 0) return;
    this.animateGulls(dt);
    this.animateDolphins(dt);
    this.animateWhale(dt);
  }

  private addSeagulls() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.65 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xeceff1, roughness: 0.7 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x546e7a, roughness: 0.7 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf9a825, roughness: 0.55 });
    const rand = mulberry32(7777);
    const flocks = [
      { cx: 20, cz: 80, n: 5 }, { cx: -110, cz: 30, n: 4 }, { cx: 160, cz: -60, n: 4 },
    ];
    for (const flock of flocks) {
      for (let i = 0; i < flock.n; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.38, 4, 10), mat);
        body.rotation.x = Math.PI / 2;
        body.scale.set(1.15, 1, 0.85);
        g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat);
        head.position.set(0, 0.08, -0.34);
        g.add(head);
        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 7), beakMat);
        beak.rotation.x = Math.PI / 2;
        beak.position.set(0, 0.05, -0.48);
        g.add(beak);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.22), wingMat);
        tail.position.set(0, 0.02, 0.32);
        g.add(tail);

        const wingL = makeGullWing(wingMat, tipMat, -1);
        const wingR = makeGullWing(wingMat, tipMat, 1);
        g.add(wingL, wingR);

        const angle = (i / flock.n) * Math.PI * 2;
        const cx = flock.cx + (rand() - 0.5) * 40;
        const cz = flock.cz + (rand() - 0.5) * 40;
        g.position.set(cx + Math.cos(angle) * 35, 7 + rand() * 5, cz + Math.sin(angle) * 35);
        this.group.add(g);
        this.gulls.push({
          obj: g, cx, cz, r: 28 + rand() * 18, angle,
          speed: (0.22 + rand() * 0.15) * (rand() > 0.5 ? 1 : -1),
          height: 7 + rand() * 5, flapPhase: rand() * Math.PI * 2,
          heightPhase: rand() * Math.PI * 2, wingL, wingR,
        });
      }
    }
  }

  private animateGulls(dt: number) {
    for (const g of this.gulls) {
      g.angle += g.speed * dt;
      g.flapPhase += dt * 2.8;
      g.heightPhase += dt * 0.4;
      const x = g.cx + Math.cos(g.angle) * g.r;
      const z = g.cz + Math.sin(g.angle) * g.r;
      const y = g.height + Math.sin(g.heightPhase) * 1.8;
      g.obj.position.set(x, y, z);
      const tx = -Math.sin(g.angle) * Math.sign(g.speed);
      const tz = Math.cos(g.angle) * Math.sign(g.speed);
      g.obj.lookAt(x + tx, y, z + tz);
      const flapAngle = Math.sin(g.flapPhase) * 0.42;
      g.wingL.rotation.z = 0.18 + flapAngle;
      g.wingR.rotation.z = -0.18 - flapAngle;
      g.obj.rotation.z = -Math.sign(g.speed) * 0.22;
    }
  }

  private addDolphins() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x546e7a, roughness: 0.45 });
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.5 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x212121, roughness: 0.3 });
    const rand = mulberry32(3333);
    const pods = [
      { px: -80, pz: -110, n: 3 }, { px: 180, pz: -180, n: 3 }, { px: 30, pz: -320, n: 4 },
    ];
    for (const pod of pods) {
      for (let i = 0; i < pod.n; i++) {
        const d = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.45, 6, 14), mat);
        body.rotation.x = Math.PI / 2;
        const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.85, 5, 10), bellMat);
        belly.rotation.x = Math.PI / 2;
        belly.position.y = -0.2;
        const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 10), mat);
        snout.rotation.x = -Math.PI / 2;
        snout.position.set(0, -0.02, -1.15);
        const melon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat);
        melon.scale.set(1, 0.85, 1.1);
        melon.position.set(0, 0.08, -0.78);
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 8), mat);
        fin.position.set(0, 0.46, 0.05);
        fin.rotation.x = -0.25;
        const pecL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.22), mat);
        pecL.position.set(-0.38, -0.08, -0.25);
        pecL.rotation.z = 0.45;
        const pecR = pecL.clone();
        pecR.position.x = 0.38;
        pecR.rotation.z = -0.45;
        const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.32), mat);
        tailL.position.set(-0.38, 0, 0.95);
        tailL.rotation.z = 0.3;
        const tailR = tailL.clone();
        tailR.position.set(0.38, 0, 0.95);
        tailR.rotation.z = -0.3;
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
        eyeL.position.set(-0.22, 0.08, -0.7);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.22;
        d.add(body, belly, snout, melon, fin, pecL, pecR, tailL, tailR, eyeL, eyeR);
        d.visible = false;
        this.group.add(d);
        this.dolphins.push({
          obj: d,
          px: pod.px + (rand() - 0.5) * 60,
          pz: pod.pz + (rand() - 0.5) * 60,
          jumpH: 2.2 + rand() * 1.4,
          period: 5 + rand() * 9,
          timer: rand() * 12,
          heading: rand() * Math.PI * 2,
        });
      }
    }
  }

  private animateDolphins(dt: number) {
    for (const d of this.dolphins) {
      d.timer += dt;
      const waterH = this.waves.getHeight(d.px, d.pz);
      if (d.timer >= d.period) {
        const jumpDur = 1.6;
        const t = (d.timer - d.period) / jumpDur;
        if (t >= 1) { d.obj.visible = false; d.timer = 0; continue; }
        const h = d.jumpH * Math.sin(t * Math.PI);
        d.obj.visible = true;
        d.obj.position.set(d.px, waterH + h, d.pz);
        const pitch = Math.cos(t * Math.PI) * 0.8;
        d.obj.rotation.x = -pitch;
        d.obj.rotation.y = d.heading;
      } else {
        d.obj.visible = false;
      }
    }
  }

  private addWhale() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.7 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x78909c, roughness: 0.65 });
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.7 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 });
    const w = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.55, 9.0, 8, 20), mat);
    body.rotation.x = Math.PI / 2;
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(1.15, 6.5, 6, 14), bellyMat);
    belly.rotation.x = Math.PI / 2;
    belly.position.y = -0.45;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 3.0), ridgeMat);
    ridge.position.set(0, 1.55, 0);
    const blow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), ridgeMat);
    blow.position.set(0, 1.45, -2.4);
    const pecL = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.9), mat);
    pecL.position.set(-1.9, -0.4, -1.2);
    pecL.rotation.z = 0.35;
    const pecR = pecL.clone();
    pecR.position.x = 1.9;
    pecR.rotation.z = -0.35;
    const flukeL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 1.0), mat);
    flukeL.position.set(-1.5, 0, 5.2);
    flukeL.rotation.z = 0.25;
    const flukeR = flukeL.clone();
    flukeR.position.set(1.5, 0, 5.2);
    flukeR.rotation.z = -0.25;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), eyeMat);
    eyeL.position.set(-1.35, 0.25, -3.3);
    const eyeR = eyeL.clone();
    eyeR.position.x = 1.35;
    w.add(body, belly, ridge, blow, pecL, pecR, flukeL, flukeR, eyeL, eyeR);
    w.visible = false;
    this.group.add(w);
    this.whale = {
      obj: w, px: -500, pz: -700,
      timer: 12 + Math.random() * 20,
      breachDur: 5.5, breachT: 0, active: false,
    };
  }

  private addPropBoats(physics: RAPIER.World) {
    const boats = [
      { x: 155, z: 20, ry: 0.4, color: 0x8d4e0a },
      { x: -95, z: -65, ry: -1.2, color: 0x1a5276 },
      { x: 90, z: -185, ry: 2.1, color: 0x641e16 },
      { x: -55, z: -255, ry: 0.9, color: 0x1d6a39 },
      { x: 225, z: -115, ry: -0.6, color: 0x4a235a },
    ];
    for (const [i, b] of boats.entries()) {
      const obj = this.buildPropBoat(b.color, i);
      obj.position.set(b.x, 0.25, b.z);
      obj.rotation.y = b.ry;
      this.group.add(obj);
      this.propBoats.push({ obj, px: b.x, pz: b.z });

      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.ry);
      const body = physics.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(b.x, 0.25, b.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      physics.createCollider(
        RAPIER.ColliderDesc.cuboid(1.0, 0.55, 2.8).setFriction(0.3).setRestitution(0.25),
        body,
      );
    }
  }

  private buildPropBoat(color: number, variant = 0): THREE.Group {
    const specs = [SPEEDBOAT, FISHINGBOAT, CANOE, JETSKI];
    const loaded = cloneLoadedBoatModel(specs[variant % specs.length]);
    if (loaded) return loaded;
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeceff1, roughness: 0.5 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 5.4), hullMat);
    hull.position.y = 0.1;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.3, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.1, -3.2);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2.0), whiteMat);
    cabin.position.set(0, 1.15, -0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 2.15), hullMat);
    roof.position.set(0, 1.9, -0.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 8), hullMat);
    pole.position.set(0, 2.15, -0.5);
    hull.castShadow = cabin.castShadow = true;
    g.add(hull, bow, cabin, roof, pole);
    return g;
  }

  private animateWhale(dt: number) {
    const wh = this.whale;
    if (!wh) return;
    wh.timer -= dt;
    if (wh.timer <= 0 && !wh.active) {
      wh.active = true;
      wh.breachT = 0;
      wh.px = (Math.random() - 0.5) * 350;
      wh.pz = -80 - Math.random() * 380;
    }
    if (!wh.active) return;
    wh.breachT += dt;
    const t = wh.breachT / wh.breachDur;
    if (t >= 1) {
      wh.obj.visible = false;
      wh.active = false;
      wh.timer = 60 + Math.random() * 90;
      return;
    }
    const waterH = this.waves.getHeight(wh.px, wh.pz);
    const h = Math.sin(t * Math.PI) * 14;
    wh.obj.visible = h > -1.5;
    wh.obj.position.set(wh.px, waterH + h - 1.5, wh.pz);
    wh.obj.rotation.x = -Math.sin(t * Math.PI) * 0.5;
  }

  /** Swap in GLBs when the blender slice has published them. Procedural meshes stay if not. */
  private async upgradeFromModels() {
    const [trees, pine, spruce, plane, dock, buoy, harbour, lighthouse, rockL, rockM, rockS] = await Promise.all([
      loadEnvGltf(ENV_MODELS.trees),
      loadEnvGltf('/models/env/pine.glb'),
      loadEnvGltf('/models/env/spruce.glb'),
      loadEnvGltf('/models/env/plane.glb'),
      loadEnvGltf(ENV_MODELS.dock),
      loadEnvGltf(ENV_MODELS.buoy),
      loadEnvGltf(ENV_MODELS.harbour),
      loadEnvGltf('/models/env/lighthouse.glb'),
      loadEnvGltf('/models/env/rock-large.glb'),
      loadEnvGltf('/models/env/rock-medium.glb'),
      loadEnvGltf('/models/env/rock-small.glb'),
    ]);
    const realisticTrees = [pine, spruce, plane].filter((t): t is THREE.Group => !!t);
    if (realisticTrees.length) this.applyRealisticTrees(realisticTrees);
    else if (trees) this.applyTreeGltf(trees);
    if (dock) this.applyDockGltf(dock);
    if (buoy) this.applyBuoyGltf(buoy);
    if (harbour) this.applyHarbourGltf(harbour);
    if (lighthouse) this.applyLighthouseGltf(lighthouse);
    const rocks = [rockL, rockM, rockS].filter((r): r is THREE.Group => !!r);
    if (rocks.length) this.applyRockGltf(rocks);
  }

  private applyRealisticTrees(variants: THREE.Group[]) {
    this.clearGroup(this.treeRoot);
    const buckets: TreePlacement[][] = variants.map(() => []);
    for (const p of this.treePlacements) buckets[p.variant % variants.length].push(p);
    const dummy = new THREE.Object3D();
    for (let v = 0; v < variants.length; v++) {
      const placements = buckets[v];
      if (!placements.length) continue;
      const source = variants[v];
      source.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(source);
      const height = Math.max(box.max.y - box.min.y, 0.001);
      const fit = 12.5 / height;
      source.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, placements.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        const local = mesh.matrixWorld.clone();
        const placed = new THREE.Matrix4();
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          dummy.position.set(p.x, p.y - box.min.y * fit * p.scale, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.setScalar(fit * p.scale);
          dummy.updateMatrix();
          placed.multiplyMatrices(dummy.matrix, local);
          inst.setMatrixAt(i, placed);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        this.treeRoot.add(inst);
      });
    }
  }

  private applyTreeGltf(scene: THREE.Group) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    if (size.x > 80 || size.z > 80) {
      this.clearGroup(this.treeRoot);
      scene.position.y = 0;
      this.treeRoot.add(scene);
      return;
    }

    const variants = extractVariants(scene).filter((v) => {
      let meshes = 0;
      v.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
      return meshes > 0;
    });
    if (!variants.length) return;
    this.clearGroup(this.treeRoot);

    const buckets: TreePlacement[][] = variants.map(() => []);
    for (const p of this.treePlacements) buckets[p.variant % variants.length].push(p);

    const dummy = new THREE.Object3D();
    const inst = new THREE.Matrix4();
    for (let v = 0; v < variants.length; v++) {
      const placements = buckets[v];
      if (!placements.length) continue;
      const parts = collectMeshParts(variants[v]);
      if (!parts.length) {
        for (const p of placements) {
          const clone = cloneSkinned(variants[v]) as THREE.Object3D;
          clone.position.set(p.x, p.y, p.z);
          clone.rotation.y = p.rotY;
          clone.scale.setScalar(p.scale);
          this.treeRoot.add(clone);
        }
        continue;
      }
      for (const part of parts) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          inst.multiplyMatrices(dummy.matrix, part.local);
          mesh.setMatrixAt(i, inst);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.treeRoot.add(mesh);
      }
    }
  }

  private applyDockGltf(scene: THREE.Group) {
    scene.updateMatrixWorld(true);
    const raw = new THREE.Box3().setFromObject(scene);
    const rawSize = raw.getSize(new THREE.Vector3());
    if (rawSize.x > 40 || rawSize.z > 40 || rawSize.y > 20) {
      const longest = Math.max(rawSize.x, rawSize.z, 0.001);
      scene.scale.multiplyScalar(12 / longest);
    }
    alignModel(scene, -0.15);
    for (const dock of this.dockRoots) {
      this.clearGroup(dock);
      const clone = cloneSkinned(scene) as THREE.Object3D;
      dock.add(clone);
    }
  }

  private applyBuoyGltf(scene: THREE.Group) {
    alignModel(scene, -0.35);
    buoyTemplate = scene;
    const swap = (root: THREE.Object3D, current: THREE.Object3D, color: number) => {
      const pos = current.position.clone();
      const bob = this.bobbers.indexOf(current);
      root.remove(current);
      const next = makeBuoy(color);
      next.position.copy(pos);
      root.add(next);
      if (bob >= 0) this.bobbers[bob] = next;
      return next;
    };
    for (const child of [...this.channelRoot.children]) {
      swap(this.channelRoot, child, guessBuoyColor(child));
    }
    this.harbourBuoys = this.harbourBuoys.map((buoy) => swap(this.harbourRoot, buoy, 0xf9a825));
  }

  private applyHarbourGltf(scene: THREE.Group) {
    alignModel(scene, 0);
    const harbourBoatObjs = new Set(this.harbourBoats.map((b) => b.obj));
    this.propBoats = this.propBoats.filter((b) => !harbourBoatObjs.has(b.obj));
    this.bobbers = this.bobbers.filter((b) => !this.harbourBuoys.includes(b as THREE.Group));
    this.harbourBoats = [];
    this.harbourBuoys = [];
    this.clearGroup(this.harbourRoot);
    scene.position.set(55, 0, 210);
    scene.traverse((o) => {
      const n = o.name.toLowerCase();
      if (n.includes('lighthouse') || n.startsWith('lh_') || n.includes('shed')) o.visible = false;
    });
    this.harbourRoot.add(scene);
    scene.traverse((o) => {
      const n = o.name.toLowerCase();
      if (n.includes('boat') || n.includes('buoy') || n.includes('dinghy')) {
        this.bobbers.push(o);
      }
    });
  }

  private applyLighthouseGltf(scene: THREE.Group) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const height = Math.max(box.max.y - box.min.y, 0.001);
    const scale = 16 / height;
    scene.scale.setScalar(scale);
    scene.updateMatrixWorld(true);
    const fitted = new THREE.Box3().setFromObject(scene);
    const center = fitted.getCenter(new THREE.Vector3());
    const x = 92;
    const z = 248;
    scene.position.set(x - center.x, terrainHeight(x, z) - fitted.min.y, z - center.z);
    this.harbourRoot.add(scene);
  }

  private applyRockGltf(variants: THREE.Group[]) {
    const doomed: THREE.Object3D[] = [];
    for (const child of this.group.children) {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry?.type === 'IcosahedronGeometry') doomed.push(child);
    }
    for (const rock of doomed) this.group.remove(rock);

    const rand = mulberry32(4242);
    const placements: { x: number; y: number; z: number; s: number; ry: number; v: number }[] = [];
    for (let i = 0; i < 900 && placements.length < 70; i++) {
      const x = -90 + rand() * 200;
      const z = 120 + rand() * 160;
      const h = terrainHeight(x, z);
      if (h < -0.35 || h > 2.4) continue;
      const [rx] = riverPoint(0.0);
      const distMouth = Math.hypot(x - rx, z - 150);
      if (distMouth > 95 && Math.abs(x - 55) > 50) continue;
      placements.push({
        x, y: h - 0.08, z,
        s: 0.55 + rand() * 0.9,
        ry: rand() * Math.PI * 2,
        v: placements.length % variants.length,
      });
    }

    const dummy = new THREE.Object3D();
    for (let v = 0; v < variants.length; v++) {
      const source = variants[v];
      source.updateMatrixWorld(true);
      const bucket = placements.filter((p) => p.v === v);
      if (!bucket.length) continue;
      source.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, bucket.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        const local = mesh.matrixWorld.clone();
        const placed = new THREE.Matrix4();
        for (let i = 0; i < bucket.length; i++) {
          const p = bucket[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.ry, 0);
          dummy.scale.setScalar(p.s);
          dummy.updateMatrix();
          placed.multiplyMatrices(dummy.matrix, local);
          inst.setMatrixAt(i, placed);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        this.group.add(inst);
      });
    }
  }

  private clearGroup(g: THREE.Object3D) {
    for (const child of [...g.children]) g.remove(child);
  }
}

export function makeBuoy(color: number): THREE.Group {
  if (buoyTemplate) {
    const g = new THREE.Group();
    const clone = cloneSkinned(buoyTemplate) as THREE.Object3D;
    tintBuoy(clone, color);
    g.add(clone);
    return g;
  }
  return makeProceduralBuoy(color);
}

function makeProceduralBuoy(color: number): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.5, metalness: 0.2 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.72, 0.95, 16), bodyMat);
  base.position.y = 0.48;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.38, 16), whiteMat);
  stripe.position.y = 1.12;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.18, 12), darkMat);
  collar.position.y = 1.4;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.55, 8), darkMat);
  mast.position.y = 1.72;
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff176, emissive: 0xfff176, emissiveIntensity: 0.7 }),
  );
  top.position.y = 2.05;
  const mark = color === 0x2e7d32
    ? new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 8), bodyMat)
    : new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8), bodyMat);
  mark.position.y = 1.58;
  base.castShadow = true;
  g.add(base, stripe, collar, mast, top, mark);
  return g;
}

function buildDockVisual(width: number, length: number, deckY = 1.0): THREE.Group {
  const g = new THREE.Group();
  const plankA = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.88 });
  const plankB = new THREE.MeshStandardMaterial({ color: 0x795548, roughness: 0.9 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.92 });
  const nPlanks = Math.max(6, Math.round(length / 0.55));
  const plankLen = length / nPlanks;
  for (let i = 0; i < nPlanks; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, plankLen * 0.92), i % 2 ? plankA : plankB);
    plank.position.set(0, deckY, -length / 2 + plankLen * (i + 0.5));
    plank.castShadow = plank.receiveShadow = true;
    g.add(plank);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.15, 0.16, length), postMat);
  beam.position.y = deckY - 0.16;
  g.add(beam);
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 4.1, 8);
  const posts = Math.max(3, Math.round(length / 4.2));
  for (let i = 0; i < posts; i++) {
    const z = -length / 2 + 0.6 + i * ((length - 1.2) / Math.max(1, posts - 1));
    for (const x of [-width / 2 + 0.28, width / 2 - 0.28]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, deckY - 2.15, z);
      post.castShadow = true;
      g.add(post);
    }
  }
  const railMat = postMat;
  for (const x of [-width / 2 + 0.08, width / 2 - 0.08]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, length), railMat);
    rail.position.set(x, deckY + 0.55, 0);
    g.add(rail);
  }
  return g;
}

function makeLampPost(
  x: number, deckY: number, z: number,
  metal: THREE.Material, glow: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), metal);
  pole.position.y = 1.6;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.55), metal);
  arm.position.set(0, 3.15, 0.22);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), glow);
  bulb.position.set(0, 3.02, 0.46);
  pole.castShadow = true;
  g.add(pole, arm, bulb);
  g.position.set(x, deckY, z);
  return g;
}

function makeGullWing(wingMat: THREE.Material, tipMat: THREE.Material, side: number): THREE.Group {
  const wing = new THREE.Group();
  const inner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.035, 0.28), wingMat);
  inner.position.x = side * 0.32;
  const outer = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.2), tipMat);
  outer.position.x = side * 0.78;
  wing.add(inner, outer);
  wing.rotation.z = side * -0.18;
  return wing;
}

function pineCrownGeometry(): THREE.BufferGeometry {
  const layers = [
    translateGeo(new THREE.ConeGeometry(2.25, 3.0, 8), 0, 3.55, 0),
    translateGeo(new THREE.ConeGeometry(1.7, 2.5, 8), 0, 5.15, 0),
    translateGeo(new THREE.ConeGeometry(1.1, 2.1, 8), 0, 6.55, 0),
  ];
  return mergeGeometries(layers, false) ?? layers[0];
}

function broadleafCrownGeometry(): THREE.BufferGeometry {
  const blobs = [
    translateGeo(new THREE.IcosahedronGeometry(1.55, 0), 0, 3.5, 0),
    translateGeo(new THREE.IcosahedronGeometry(1.15, 0), 0.7, 4.15, 0.2),
    translateGeo(new THREE.IcosahedronGeometry(1.05, 0), -0.65, 4.05, -0.25),
  ];
  return mergeGeometries(blobs, false) ?? blobs[0];
}

function palmTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.12, 0.22, 4.4, 7);
  geo.translate(0, 2.2, 0);
  geo.rotateZ(0.08);
  return geo;
}

function palmFrondGeometry(): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const frond = new THREE.ConeGeometry(0.28, 2.3, 5);
    frond.scale(1, 1, 0.18);
    frond.rotateX(Math.PI / 2.4);
    frond.rotateY((i / 7) * Math.PI * 2);
    frond.translate(0, 4.35, 0);
    fronds.push(frond);
  }
  return mergeGeometries(fronds, false) ?? fronds[0];
}

function translateGeo(geo: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  geo.translate(x, y, z);
  return geo;
}

function extractVariants(scene: THREE.Object3D): THREE.Object3D[] {
  const kids = scene.children.filter((c) => {
    const n = c.name.toLowerCase();
    const cam = c as THREE.Camera;
    const light = c as THREE.Light;
    return !n.includes('camera') && !n.includes('light') && !cam.isCamera && !light.isLight;
  });
  const named = kids.filter((c) => /tree|pine|palm|oak|fir/i.test(c.name));
  if (named.length) return named;
  if (kids.length >= 2 && kids.length <= 8) return kids;
  return [scene];
}

function collectMeshParts(root: THREE.Object3D): MeshPart[] {
  const parts: MeshPart[] = [];
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const local = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    parts.push({ geometry: mesh.geometry, material: mesh.material, local });
  });
  return parts;
}

function alignModel(root: THREE.Object3D, sitY: number) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  // Contract units are metres; a huge bbox usually means the GLB was authored in centimetres.
  if (size.y > 40 || size.x > 80) root.scale.multiplyScalar(0.01);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  const center = box2.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y += sitY - box2.min.y;
}

function guessBuoyColor(obj: THREE.Object3D): number {
  let color = 0xd32f2f;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (mat && mat.color) {
      const hsl = { h: 0, s: 0, l: 0 };
      mat.color.getHSL(hsl);
      if (hsl.s > 0.25 && hsl.h > 0.2 && hsl.h < 0.45) color = 0x2e7d32;
    }
  });
  return color;
}

function tintBuoy(root: THREE.Object3D, color: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material;
    const mats = Array.isArray(src) ? src : [src];
    const next = mats.map((m) => {
      const cloned = (m as THREE.MeshStandardMaterial).clone();
      const n = (cloned.name || mesh.name || '').toLowerCase();
      if (n.includes('light') || n.includes('lamp') || n.includes('white') || n.includes('stripe')) return cloned;
      if (cloned.color) {
        const hsl = { h: 0, s: 0, l: 0 };
        cloned.color.getHSL(hsl);
        if (hsl.s > 0.2) cloned.color.set(color);
      }
      return cloned;
    });
    mesh.material = Array.isArray(src) ? next : next[0];
  });
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
