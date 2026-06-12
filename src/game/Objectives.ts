import * as THREE from 'three';
import { ObjectiveDef } from './modes';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { makeBuoy } from '../world/World';

/**
 * Manages the course: builds visuals for each objective, detects passage
 * (in order), highlights the current one with a light beam.
 */

interface ObjectiveInstance {
  def: ObjectiveDef;
  group: THREE.Group;
  done: boolean;
  popT: number; // pop animation timer after completion
}

export class ObjectiveManager {
  group = new THREE.Group();
  objectives: ObjectiveInstance[] = [];
  current = 0;
  onComplete: ((index: number, total: number, type: string) => void) | null = null;

  private beam: THREE.Mesh;
  private arrow: THREE.Mesh;
  private guidance = true;

  constructor(private waves: GerstnerWaves) {
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.8, 60, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd54f, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      })
    );
    this.beam.position.y = 28;

    this.arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.8, 2.2, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb703 })
    );
    this.arrow.rotation.x = Math.PI / 2; // cone points along -Z after this
  }

  setCourse(defs: ObjectiveDef[], guidance: boolean) {
    this.clear();
    this.guidance = guidance;
    for (const def of defs) {
      const group = buildObjectiveVisual(def);
      group.position.set(def.x, 0, def.z);
      this.group.add(group);
      this.objectives.push({ def, group, done: false, popT: -1 });
    }
    this.current = 0;
    if (this.objectives.length) {
      this.group.add(this.beam);
      if (guidance) this.group.add(this.arrow);
    }
  }

  clear() {
    for (const o of this.objectives) o.group.removeFromParent();
    this.objectives = [];
    this.beam.removeFromParent();
    this.arrow.removeFromParent();
    this.current = 0;
  }

  get total() {
    return this.objectives.length;
  }

  get done() {
    return this.objectives.length > 0 && this.current >= this.objectives.length;
  }

  currentTarget(): THREE.Vector3 | null {
    if (this.done || !this.objectives.length) return null;
    const d = this.objectives[this.current].def;
    return new THREE.Vector3(d.x, 0, d.z);
  }

  update(dt: number, boatPos: THREE.Vector3) {
    const t = this.waves.time;

    // bob & spin visuals; run pop animations
    for (const o of this.objectives) {
      const h = this.waves.getHeight(o.def.x, o.def.z);
      o.group.position.y = h;
      const ring = o.group.getObjectByName('ring');
      if (ring) ring.rotation.y += dt * 0.6;
      if (o.popT >= 0) {
        o.popT += dt;
        const s = 1 + o.popT * 2.5;
        o.group.scale.setScalar(s);
        o.group.traverse((m) => {
          const mesh = m as THREE.Mesh;
          const mat = mesh.material as THREE.Material | undefined;
          if (mat) { mat.transparent = true; mat.opacity = Math.max(0, 1 - o.popT * 2); }
        });
        if (o.popT > 0.6) {
          o.group.visible = false;
          o.popT = -1;
        }
      }
    }

    if (this.done || !this.objectives.length) {
      this.beam.visible = false;
      this.arrow.visible = false;
      return;
    }

    // passage detection for the current objective
    const cur = this.objectives[this.current];
    const dx = boatPos.x - cur.def.x;
    const dz = boatPos.z - cur.def.z;
    if (dx * dx + dz * dz < cur.def.radius * cur.def.radius) {
      cur.done = true;
      cur.popT = 0;
      this.current++;
      this.onComplete?.(this.current, this.objectives.length, cur.def.type);
    }

    // highlight beam on the (new) current objective
    if (!this.done) {
      const d = this.objectives[this.current].def;
      this.beam.visible = true;
      this.beam.position.set(d.x, 28, d.z);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(t * 3) * 0.08;

      if (this.guidance) {
        // floating arrow above the boat pointing at the target
        this.arrow.visible = true;
        this.arrow.position.set(boatPos.x, boatPos.y + 5, boatPos.z);
        this.arrow.lookAt(d.x, boatPos.y + 5, d.z);
        this.arrow.rotateX(Math.PI / 2); // cone's tip is +Y by default
        this.arrow.position.y += Math.sin(t * 2.5) * 0.4;
      }
    } else {
      this.beam.visible = false;
      this.arrow.visible = false;
    }
  }
}

function buildObjectiveVisual(def: ObjectiveDef): THREE.Group {
  const g = new THREE.Group();
  switch (def.type) {
    case 'ring': {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(5, 0.45, 12, 36),
        new THREE.MeshStandardMaterial({
          color: 0xffd54f, emissive: 0xffb300, emissiveIntensity: 0.55, roughness: 0.3,
        })
      );
      ring.name = 'ring';
      ring.position.y = 2.2;
      g.add(ring);
      break;
    }
    case 'gate': {
      const left = makeBuoy(0xd32f2f);
      const right = makeBuoy(0x2e7d32);
      // place across the travel heading
      const nx = Math.cos(def.heading), nz = -Math.sin(def.heading);
      const w = def.radius;
      left.position.set(-nx * w, 0, -nz * w);
      right.position.set(nx * w, 0, nz * w);
      g.add(left, right);
      break;
    }
    case 'checkpoint': {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.25, 6, 8),
        new THREE.MeshStandardMaterial({ color: 0xffa000 })
      );
      pole.position.y = 3;
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x1e88e5, side: THREE.DoubleSide })
      );
      flag.position.set(1.1, 5.2, 0);
      const float = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.2, 0.8, 10),
        new THREE.MeshStandardMaterial({ color: 0xff7043 })
      );
      float.position.y = 0.2;
      g.add(pole, flag, float);
      break;
    }
    case 'finish': {
      // checkered gate
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const matB = new THREE.MeshStandardMaterial({ color: 0x212121 });
      const nx = Math.cos(def.heading), nz = -Math.sin(def.heading);
      const w = Math.max(def.radius, 9);
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 9, 8), mat);
        pole.position.set(nx * w * side, 4.5, nz * w * side);
        g.add(pole);
      }
      // checkered banner between poles
      const bannerLen = w * 2;
      for (let i = 0; i < 10; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(bannerLen / 10, 1.0, 0.1), i % 2 ? mat : matB);
        const t2 = -w + (i + 0.5) * (bannerLen / 10);
        seg.position.set(nx * t2, 8.4, nz * t2);
        seg.rotation.y = Math.atan2(nz, nx) * -1;
        g.add(seg);
      }
      break;
    }
  }
  g.traverse((o) => { o.castShadow = true; });
  return g;
}
