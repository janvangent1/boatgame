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
  private beam2: THREE.Mesh;
  private arrow: THREE.Group;
  private arrow2: THREE.Group;
  private guidance = true;
  private arrowClearance = 5;
  private p2Attached = false;

  constructor(private waves: GerstnerWaves) {
    this.beam = buildBeam();
    this.beam2 = buildBeam();
    this.arrow = buildArrow(0xff1e1e);
    this.arrow2 = buildArrow(0x2196f3);
  }

  setCourse(defs: ObjectiveDef[], guidance: boolean, boatCameraScale = 1) {
    this.clear();
    this.guidance = guidance;
    // keep the arrow above tall boats (e.g. the cruise ship's superstructure)
    this.arrowClearance = 5 * boatCameraScale;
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
    this.beam2.removeFromParent();
    this.arrow2.removeFromParent();
    this.p2Attached = false;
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

  /**
   * @param p2 split-screen player 2's own boat position + current waypoint index (from a
   * headless RaceProgress tracker), so they get their own guidance arrow/beam. When present,
   * a buoy only pops once BOTH players have passed it — otherwise it'd vanish out from under
   * whichever player is still behind, since both viewports render the same shared scene.
   */
  update(dt: number, boatPos: THREE.Vector3, p2?: { pos: THREE.Vector3; index: number } | null) {
    const t = this.waves.time;

    const wantP2 = !!p2 && this.objectives.length > 0;
    if (wantP2 !== this.p2Attached) {
      this.p2Attached = wantP2;
      if (wantP2) {
        this.group.add(this.beam2);
        if (this.guidance) this.group.add(this.arrow2);
      } else {
        this.beam2.removeFromParent();
        this.arrow2.removeFromParent();
      }
    }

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

    if (!this.done && this.objectives.length) {
      // passage detection for player 1's current objective
      const cur = this.objectives[this.current];
      const dx = boatPos.x - cur.def.x;
      const dz = boatPos.z - cur.def.z;
      if (dx * dx + dz * dz < cur.def.radius * cur.def.radius) {
        cur.done = true;
        this.current++;
        this.onComplete?.(this.current, this.objectives.length, cur.def.type);
      }
    }

    // highlight beam on player 1's current objective
    if (!this.done && this.objectives.length) {
      const d = this.objectives[this.current].def;
      this.beam.visible = true;
      this.beam.position.set(d.x, 28, d.z);
      (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(t * 3) * 0.08;

      if (this.guidance) {
        this.arrow.visible = true;
        const arrowY = boatPos.y + this.arrowClearance + Math.sin(t * 2.5) * 0.4;
        this.arrow.position.set(boatPos.x, arrowY, boatPos.z);
        this.arrow.lookAt(d.x, arrowY, d.z);
        this.arrow.rotateX(Math.PI / 2);
        this.arrow.scale.setScalar(1 + 0.12 * Math.sin(t * 4.5));
      }
    } else {
      this.beam.visible = false;
      this.arrow.visible = false;
    }

    // player 2's own target (split-screen only) — purely visual, no score/finish side effects here
    if (wantP2 && p2) {
      const p2Done = p2.index >= this.objectives.length;
      if (!p2Done) {
        const d2 = this.objectives[p2.index].def;
        this.beam2.visible = true;
        this.beam2.position.set(d2.x, 28, d2.z);
        (this.beam2.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(t * 3 + 1.7) * 0.08;
        if (this.guidance) {
          this.arrow2.visible = true;
          const arrowY2 = p2.pos.y + this.arrowClearance + Math.sin(t * 2.5 + 1.7) * 0.4;
          this.arrow2.position.set(p2.pos.x, arrowY2, p2.pos.z);
          this.arrow2.lookAt(d2.x, arrowY2, d2.z);
          this.arrow2.rotateX(Math.PI / 2);
          this.arrow2.scale.setScalar(1 + 0.12 * Math.sin(t * 4.5 + 1.7));
        }
      } else {
        this.beam2.visible = false;
        this.arrow2.visible = false;
      }
    }

    // a buoy only pops once every active player has passed it
    const minProgress = wantP2 && p2 ? Math.min(this.current, p2.index) : this.current;
    for (let i = 0; i < minProgress; i++) {
      const o = this.objectives[i];
      if (o.popT < 0 && o.group.visible) o.popT = 0;
    }
  }
}

function buildBeam(): THREE.Mesh {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 1.8, 60, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffd54f, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    })
  );
  beam.position.y = 28;
  return beam;
}

/** Shaft + arrowhead, tip at local +Y (lookAt+rotateX(π/2) aims the tip at target). */
function buildArrow(color: number): THREE.Group {
  const arrowMat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.0,
  });
  const arrow = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.8, 32), arrowMat);
  shaft.position.y = -0.9;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.4, 32), arrowMat);
  head.position.y = 0.7;
  arrow.add(shaft, head);
  return arrow;
}

function buildObjectiveVisual(def: ObjectiveDef): THREE.Group {
  const g = new THREE.Group();
  switch (def.type) {
    case 'ring': {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(5, 0.45, 24, 64),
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
        new THREE.CylinderGeometry(0.18, 0.25, 6, 20),
        new THREE.MeshStandardMaterial({ color: 0xffa000 })
      );
      pole.position.y = 3;
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x1e88e5, side: THREE.DoubleSide })
      );
      flag.position.set(1.1, 5.2, 0);
      const float = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.2, 0.8, 24),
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
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 9, 20), mat);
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
