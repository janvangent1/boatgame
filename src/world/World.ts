import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildTerrainMesh, buildTerrainCollider, terrainHeight, riverPoint } from './Terrain';
import { GerstnerWaves } from '../water/GerstnerWaves';

interface Gull { obj: THREE.Group; cx: number; cz: number; r: number; angle: number; speed: number; height: number; flapPhase: number; heightPhase: number; wingL: THREE.Object3D; wingR: THREE.Object3D; }
interface Dolphin { obj: THREE.Group; px: number; pz: number; jumpH: number; period: number; timer: number; }
interface Whale { obj: THREE.Group; px: number; pz: number; timer: number; breachDur: number; breachT: number; active: boolean; }
interface PropBoat { obj: THREE.Group; px: number; pz: number; }

/** Static scenery: terrain, trees, docks, river channel markers, and animated wildlife. */
export class World {
  group = new THREE.Group();
  private bobbers: THREE.Object3D[] = [];
  private gulls: Gull[] = [];
  private dolphins: Dolphin[] = [];
  private whale: Whale | null = null;
  private propBoats: PropBoat[] = [];

  constructor(private waves: GerstnerWaves) {}

  build(scene: THREE.Scene, physics: RAPIER.World) {
    const terrain = buildTerrainMesh();
    this.group.add(terrain);
    buildTerrainCollider(physics);

    this.addTrees();
    this.addDock(physics, new THREE.Vector3(55, 0, 195), 0);
    const [rx, rz] = riverPoint(0.85);
    this.addDock(physics, new THREE.Vector3(rx + 30, 0, rz), Math.PI / 2);
    this.addChannelMarkers();
    this.addSeagulls();
    this.addDolphins();
    this.addWhale();
    this.addPropBoats(physics);

    scene.add(this.group);
  }

  /** simple low-poly pines + palms on land */
  private addTrees() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 3, 12);
    const leafGeo = new THREE.ConeGeometry(2.2, 5.5, 16);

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
    const postGeo = new THREE.CylinderGeometry(0.22, 0.22, 4, 12);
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

  update(dt = 0) {
    for (const b of this.bobbers) {
      b.position.y = this.waves.getHeight(b.position.x, b.position.z) - 0.15;
      b.rotation.x = Math.sin(this.waves.time * 1.3 + b.position.x) * 0.06;
      b.rotation.z = Math.cos(this.waves.time * 1.1 + b.position.z) * 0.06;
    }
    for (const pb of this.propBoats) {
      pb.obj.position.y = this.waves.getHeight(pb.px, pb.pz) + 0.25;
      pb.obj.rotation.x = Math.sin(this.waves.time * 0.7 + pb.px * 0.1) * 0.035;
      pb.obj.rotation.z = Math.cos(this.waves.time * 0.5 + pb.pz * 0.1) * 0.035;
    }
    if (dt <= 0) return;
    this.animateGulls(dt);
    this.animateDolphins(dt);
    this.animateWhale(dt);
  }

  private addSeagulls() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0xbbbbbb, roughness: 0.7 });
    const rand = mulberry32(7777);
    // Flocks near the play area (spawn at x=40,z=165, player faces -z = open sea)
    const flocks = [
      { cx: 20, cz: 80, n: 5 }, { cx: -110, cz: 30, n: 4 }, { cx: 160, cz: -60, n: 4 },
    ];
    for (const flock of flocks) {
      for (let i = 0; i < flock.n; i++) {
        const g = new THREE.Group();
        // body
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 9), mat);
        body.scale.set(1.6, 0.8, 1.0);
        g.add(body);
        // head
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat);
        head.position.set(0, 0.08, -0.32);
        g.add(head);
        // beak
        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 8), darkMat);
        beak.rotation.x = Math.PI / 2;
        beak.position.set(0, 0.05, -0.46);
        g.add(beak);
        // wings (flat boxes, pivot at root)
        const wingL = new THREE.Group();
        const wL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.35), mat);
        wL.position.x = -0.5;
        wingL.add(wL);
        wingL.rotation.z = 0.18;
        const wingR = wingL.clone();
        wingR.rotation.z = -0.18;
        wingR.children[0].position.x = 0.5;
        (wingR.children[0] as THREE.Mesh).geometry = wL.geometry;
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
      // face direction of travel (tangent to orbit circle)
      const tx = -Math.sin(g.angle) * Math.sign(g.speed);
      const tz =  Math.cos(g.angle) * Math.sign(g.speed);
      g.obj.lookAt(x + tx, y, z + tz);
      // wing flap
      const flapAngle = Math.sin(g.flapPhase) * 0.35;
      g.wingL.rotation.z =  0.18 + flapAngle;
      g.wingR.rotation.z = -0.18 - flapAngle;
      // bank into turn
      g.obj.rotation.z = -Math.sign(g.speed) * 0.22;
    }
  }

  private addDolphins() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x546e7a, roughness: 0.6 });
    const bellMat = new THREE.MeshStandardMaterial({ color: 0x90a4ae, roughness: 0.6 });
    const rand = mulberry32(3333);
    // Pods near the race area so players encounter them during normal play
    const pods = [
      { px: -80, pz: -110, n: 3 }, { px: 180, pz: -180, n: 3 }, { px: 30, pz: -320, n: 4 },
    ];
    for (const pod of pods) {
      for (let i = 0; i < pod.n; i++) {
        const d = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.55, 6, 16), mat);
        body.rotation.x = Math.PI / 2;
        const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 6, 12), bellMat);
        belly.rotation.x = Math.PI / 2;
        belly.position.y = -0.22;
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 12), mat);
        fin.position.set(0, 0.42, 0.0);
        const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 0.35), mat);
        tailL.position.set(-0.38, 0, 0.9);
        tailL.rotation.z = 0.3;
        const tailR = tailL.clone();
        tailR.position.set(0.38, 0, 0.9);
        tailR.rotation.z = -0.3;
        d.add(body, belly, fin, tailL, tailR);
        d.visible = false;
        this.group.add(d);
        this.dolphins.push({
          obj: d,
          px: pod.px + (rand() - 0.5) * 60,
          pz: pod.pz + (rand() - 0.5) * 60,
          jumpH: 2.2 + rand() * 1.4,
          period: 5 + rand() * 9,
          timer: rand() * 12,
        });
      }
    }
  }

  private animateDolphins(dt: number) {
    for (const d of this.dolphins) {
      d.timer += dt;
      const waterH = this.waves.getHeight(d.px, d.pz);
      if (d.timer >= d.period) {
        // jump arc: 0..1 through the parabola
        const jumpDur = 1.6;
        const t = (d.timer - d.period) / jumpDur;
        if (t >= 1) { d.obj.visible = false; d.timer = 0; continue; }
        const h = d.jumpH * Math.sin(t * Math.PI);
        d.obj.visible = true;
        d.obj.position.set(d.px, waterH + h, d.pz);
        // pitch to follow the arc
        const pitch = Math.cos(t * Math.PI) * 0.8;
        d.obj.rotation.x = -pitch;
        d.obj.rotation.y = Math.random() * 0.02; // tiny variation
      } else {
        d.obj.visible = false;
      }
    }
  }

  private addWhale() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.8 });
    const w = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.55, 9.0, 8, 24), mat);
    body.rotation.x = Math.PI / 2;
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.7 });
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 3.0), ridgeMat);
    ridge.position.set(0, 1.55, 0);
    const flukeL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 1.0), mat);
    flukeL.position.set(-1.5, 0, 5.2);
    flukeL.rotation.z = 0.25;
    const flukeR = flukeL.clone();
    flukeR.position.set(1.5, 0, 5.2);
    flukeR.rotation.z = -0.25;
    w.add(body, ridge, flukeL, flukeR);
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
    for (const b of boats) {
      const obj = this.buildPropBoat(b.color);
      obj.position.set(b.x, 0.25, b.z);
      obj.rotation.y = b.ry;
      this.group.add(obj);
      this.propBoats.push({ obj, px: b.x, pz: b.z });

      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.ry);
      const body = physics.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(b.x, 0.25, b.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      );
      physics.createCollider(
        RAPIER.ColliderDesc.cuboid(1.0, 0.55, 2.8).setFriction(0.3).setRestitution(0.25),
        body
      );
    }
  }

  private buildPropBoat(color: number): THREE.Group {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeceff1, roughness: 0.6 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 5.6), hullMat);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2.0), whiteMat);
    cabin.position.set(0, 1.15, -0.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 12), hullMat);
    pole.position.set(0, 2.15, -0.5);
    hull.castShadow = cabin.castShadow = true;
    g.add(hull, cabin, pole);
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
    // breach arc: rise then fall
    const h = Math.sin(t * Math.PI) * 14;
    wh.obj.visible = h > -1.5;
    wh.obj.position.set(wh.px, waterH + h - 1.5, wh.pz);
    wh.obj.rotation.x = -Math.sin(t * Math.PI) * 0.5; // pitch up then down
  }
}

export function makeBuoy(color: number): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.7, 1.0, 24),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
  );
  base.position.y = 0.5;
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.55, 0.5, 24),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
  );
  stripe.position.y = 1.2;
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 20, 16),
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
