import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { BoatSpec } from './BoatSpec';
import { buildBoatModel } from './BoatVisuals';
import { GerstnerWaves } from '../water/GerstnerWaves';

export interface DriveAssists {
  /** scales engine power (Easy slows the boats down) */
  speedScale: number;
  /** extra yaw damping when not steering */
  autoStraighten: boolean;
  /** huge righting torque — boat cannot flip */
  antiCapsize: boolean;
}

export interface DriveInput {
  throttle: number; // -1..1
  steer: number;    // -1..1 (right positive)
}

const UP = new THREE.Vector3(0, 1, 0);

export class Boat {
  body: RAPIER.RigidBody;
  model: THREE.Group;
  spec: BoatSpec;

  /** wetted fraction 0..1 — used by FX/audio */
  wetness = 0;
  forwardSpeed = 0;
  capsizedTime = 0;

  private prevPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private curPos = new THREE.Vector3();
  private curQuat = new THREE.Quaternion();

  // scratch
  private _q = new THREE.Quaternion();
  private _fwd = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _up = new THREE.Vector3();
  private _v = new THREE.Vector3();
  private _p = new THREE.Vector3();
  private _f = new THREE.Vector3();

  constructor(
    private world: RAPIER.World,
    spec: BoatSpec,
    private waves: GerstnerWaves,
    position: THREE.Vector3,
    headingRad = 0
  ) {
    this.spec = spec;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setRotation(quatFromHeading(headingRad))
      .setLinearDamping(0.08)
      .setAngularDamping(1.4)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(desc);
    const col = RAPIER.ColliderDesc.cuboid(spec.halfExtents.x, spec.halfExtents.y, spec.halfExtents.z)
      .setMass(spec.mass)
      .setFriction(0.4)
      .setRestitution(0.15);
    world.createCollider(col, this.body);

    this.model = buildBoatModel(spec);
    this.syncImmediate();
  }

  /** Call once per physics step, before world.step(). */
  applyForces(dt: number, input: DriveInput, assists: DriveAssists) {
    const s = this.spec;
    const body = this.body;
    const t = body.translation();
    const r = body.rotation();
    this._q.set(r.x, r.y, r.z, r.w);
    const fwd = this._fwd.set(0, 0, -1).applyQuaternion(this._q);
    const right = this._right.set(1, 0, 0).applyQuaternion(this._q);
    const bodyUp = this._up.set(0, 1, 0).applyQuaternion(this._q);

    const lv = body.linvel();
    const av = body.angvel();
    const vel = this._v.set(lv.x, lv.y, lv.z);
    this.forwardSpeed = vel.dot(fwd);

    // ---------- buoyancy probes ----------
    const n = s.probes.length;
    const forcePerProbe = (s.mass * 9.81 * s.buoyancyFactor) / n;
    let submerged = 0;
    let sternWet = false;
    for (let i = 0; i < n; i++) {
      const pr = s.probes[i];
      const p = this._p.set(pr.x, pr.y, pr.z).applyQuaternion(this._q);
      p.x += t.x; p.y += t.y; p.z += t.z;
      const h = this.waves.getHeight(p.x, p.z);
      const depth = h - p.y;
      if (depth <= 0) continue;
      submerged++;
      if (pr.z > 0) sternWet = true;

      const sub = Math.min(depth / s.probeDepthRef, 1.6);
      let f = forcePerProbe * sub;

      // damp vertical motion relative to the moving wave surface
      const vpy = lv.y + (av.z * (p.x - t.x) - av.x * (p.z - t.z)) * -1; // ω×r, y component
      const surfVy = this.waves.getSurfaceVelocityY(p.x, p.z);
      f -= s.verticalDamp * (vpy - surfVy) * (s.mass / n);

      body.applyImpulseAtPoint({ x: 0, y: f * dt, z: 0 }, p, true);
    }
    const wet = submerged / n;
    this.wetness = wet;

    // ---------- hull drag (keel effect: huge sideways, small forwards) ----------
    if (wet > 0) {
      const vF = this.forwardSpeed;
      const vR = vel.dot(right);
      const planingActive = vF > s.planing.minSpeedMs;
      const longDrag = s.longitudinalDrag * (planingActive ? 1 - s.planing.dragRelief : 1);
      const dragF = -(longDrag * vF * Math.abs(vF) + 60 * vF) * wet;
      const dragR = -(s.lateralDrag * vR * Math.abs(vR) + s.lateralDrag * 0.4 * vR) * wet;
      this._f.copy(fwd).multiplyScalar(dragF).addScaledVector(right, dragR);
      body.applyImpulse({ x: this._f.x * dt, y: 0, z: this._f.z * dt }, true);

      // planing lift at the bow — the boat rises and skims
      if (planingActive) {
        const lift = Math.min((vF - s.planing.minSpeedMs) * s.planing.lift, s.mass * 5);
        const bow = this._p.set(0, 0, -s.halfExtents.z * 0.7).applyQuaternion(this._q);
        bow.x += t.x; bow.y += t.y; bow.z += t.z;
        body.applyImpulseAtPoint({ x: 0, y: lift * dt, z: 0 }, bow, true);
      }
    }

    // ---------- propulsion ----------
    const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1) * assists.speedScale;
    if (Math.abs(throttle) > 0.02) {
      const maxMs = (s.maxSpeedKmh / 3.6) * assists.speedScale;
      const ratio = Math.max(this.forwardSpeed, 0) / maxMs;
      const governor = THREE.MathUtils.clamp(1 - ratio * ratio, 0, 1);
      const power = throttle > 0 ? s.enginePower * governor : s.enginePower * s.reverseFactor;
      const inWater = sternWet ? 1 : 0.1; // propeller out of the water barely pushes
      const f = throttle * power * inWater;
      const stern = this._p.set(0, -0.15, s.halfExtents.z * 0.85).applyQuaternion(this._q);
      stern.x += t.x; stern.y += t.y; stern.z += t.z;
      this._f.copy(fwd).multiplyScalar(f);
      body.applyImpulseAtPoint({ x: this._f.x * dt, y: 0, z: this._f.z * dt }, stern, true);
    }

    // ---------- steering ----------
    let authority: number;
    if (s.thrustVector) {
      // jetski: the jet steers — no throttle, (almost) no turning
      authority = THREE.MathUtils.clamp(this.forwardSpeed / 6, -1, 1) * 0.2 + throttle * 1.1;
    } else {
      // rudder needs water flowing over it
      authority = THREE.MathUtils.clamp(this.forwardSpeed / 6, -1, 1);
    }
    if (wet > 0 && Math.abs(input.steer) > 0.02) {
      const yaw = -input.steer * s.rudderTorque * authority;
      body.applyTorqueImpulse({ x: 0, y: yaw * dt, z: 0 }, true);

      // lean into the turn
      const bank = -input.steer * s.bankFactor * THREE.MathUtils.clamp(Math.abs(this.forwardSpeed) / 8, 0, 1);
      this._f.copy(fwd).multiplyScalar(bank);
      body.applyTorqueImpulse({ x: this._f.x * dt, y: this._f.y * dt, z: this._f.z * dt }, true);
    }

    // ---------- righting torque (stability) ----------
    const stab = s.rollStability * (assists.antiCapsize ? 8 : 1);
    this._f.copy(bodyUp).cross(UP).multiplyScalar(stab * -1); // torque pulling bodyUp towards world up
    // damp roll/pitch rates
    this._f.x -= av.x * stab * 0.12;
    this._f.z -= av.z * stab * 0.12;
    body.applyTorqueImpulse({ x: this._f.x * dt, y: 0, z: this._f.z * dt }, true);

    // ---------- assists ----------
    if (assists.autoStraighten && Math.abs(input.steer) < 0.05 && wet > 0) {
      const a = body.angvel();
      body.setAngvel({ x: a.x, y: a.y * (1 - Math.min(3.5 * dt, 0.9)), z: a.z }, true);
    }

    // ---------- capsize tracking ----------
    if (bodyUp.y < 0.15) this.capsizedTime += dt;
    else this.capsizedTime = 0;
  }

  get isCapsized() {
    return this.capsizedTime > 2;
  }

  get speedKmh() {
    return Math.abs(this.forwardSpeed) * 3.6;
  }

  get position(): THREE.Vector3 {
    const t = this.body.translation();
    return this.curPos.set(t.x, t.y, t.z);
  }

  heading(): number {
    const r = this.body.rotation();
    this._q.set(r.x, r.y, r.z, r.w);
    this._fwd.set(0, 0, -1).applyQuaternion(this._q);
    return Math.atan2(-this._fwd.x, -this._fwd.z);
  }

  reset(position: THREE.Vector3, headingRad: number) {
    this.body.setTranslation({ x: position.x, y: position.y, z: position.z }, true);
    this.body.setRotation(quatFromHeading(headingRad), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.capsizedTime = 0;
    this.syncImmediate();
  }

  /** snapshot the transform before stepping, for render interpolation */
  beforeStep() {
    this.prevPos.copy(this.curPos);
    this.prevQuat.copy(this.curQuat);
    const t = this.body.translation();
    const r = this.body.rotation();
    this.curPos.set(t.x, t.y, t.z);
    this.curQuat.set(r.x, r.y, r.z, r.w);
  }

  syncVisual(alpha: number) {
    this.model.position.lerpVectors(this.prevPos, this.curPos, alpha);
    this.model.quaternion.slerpQuaternions(this.prevQuat, this.curQuat, alpha);
  }

  private syncImmediate() {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.curPos.set(t.x, t.y, t.z);
    this.curQuat.set(r.x, r.y, r.z, r.w);
    this.prevPos.copy(this.curPos);
    this.prevQuat.copy(this.curQuat);
    this.model.position.copy(this.curPos);
    this.model.quaternion.copy(this.curQuat);
  }

  dispose() {
    this.world.removeRigidBody(this.body);
    this.model.removeFromParent();
  }
}

function quatFromHeading(headingRad: number) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, headingRad);
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}
