import * as THREE from 'three';

interface Puff {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/** Drifting diesel-smoke puffs rising from funnel(s), given in the boat model's local space. */
export class FunnelSmoke {
  /** Attach this to the scene (world-space particles). */
  group = new THREE.Group();
  private puffs: Puff[] = [];
  private timer = 0;
  private _wp = new THREE.Vector3();

  constructor(private funnelTops: THREE.Vector3[]) {
    const count = Math.max(24, funnelTops.length * 16);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x666666,
        transparent: true,
        opacity: 0,
        roughness: 1.0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.40, 6, 5), mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.puffs.push({ mesh, mat, vel: new THREE.Vector3(), age: 9999, maxAge: 3.0 });
    }
  }

  private spawn(worldPos: THREE.Vector3) {
    const p = this.puffs.find(q => q.age >= q.maxAge);
    if (!p) return;
    p.age = 0;
    p.maxAge = 2.5 + Math.random() * 1.5;
    p.mesh.position.set(
      worldPos.x + (Math.random() - 0.5) * 0.35,
      worldPos.y,
      worldPos.z + (Math.random() - 0.5) * 0.35,
    );
    p.vel.set(
      (Math.random() - 0.5) * 0.6,
      2.2 + Math.random() * 1.0,
      (Math.random() - 0.5) * 0.6,
    );
    p.mesh.scale.setScalar(0.7);
    p.mat.opacity = 0.60;
    p.mat.color.setRGB(0.35, 0.35, 0.35);
    p.mesh.visible = true;
  }

  update(dt: number, boatModel: THREE.Object3D) {
    this.timer += dt;
    if (this.timer > 0.28) {
      this.timer = 0;
      boatModel.updateMatrixWorld(true);
      for (const local of this.funnelTops) {
        this._wp.copy(local).applyMatrix4(boatModel.matrixWorld);
        this.spawn(this._wp);
      }
    }

    for (const p of this.puffs) {
      if (p.age >= p.maxAge) continue;
      p.age += dt;
      const t = Math.min(p.age / p.maxAge, 1);
      p.mesh.position.addScaledVector(p.vel, dt);
      // slight drift slow-down
      p.vel.x *= 0.995;
      p.vel.z *= 0.995;
      // expand & fade
      p.mesh.scale.setScalar(0.7 + t * 5.5);
      p.mat.opacity = 0.55 * (1 - t * t);
      // lighten from dark to white as it dissipates
      const g = 0.35 + t * 0.60;
      p.mat.color.setRGB(g, g, g);
      if (p.age >= p.maxAge) p.mesh.visible = false;
    }
  }

  dispose() {
    for (const p of this.puffs) {
      p.mesh.geometry.dispose();
      p.mat.dispose();
    }
    this.group.removeFromParent();
  }
}
