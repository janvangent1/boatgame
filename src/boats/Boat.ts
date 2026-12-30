import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { BoatSpec } from './BoatSpec';
import { buildBoatModel } from './BoatVisuals';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { sampleWaveNormal } from '../physics/Physics';
import { createHullColliders } from '../physics/HullCollider';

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
const WAVE_EPS = 0.40;

export class Boat {
  body: RAPIER.RigidBody;
  model: THREE.Group;
  spec: BoatSpec;

  /** wetted fraction 0..1 — used by FX/audio */
  wetness = 0;
  forwardSpeed = 0;
  capsizedTime = 0;

  /** canoe-only: the 'paddle' sub-object, animated with a stroke each physics step */
  private paddle: THREE.Object3D | null = null;
  private paddleT = 0;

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
  private _n = { x: 0, y: 1, z: 0 };
  private _stern = new THREE.Vector3();
  private _rel = new THREE.Vector3();
  private _omega = new THREE.Vector3();
  private _pointVel = new THREE.Vector3();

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
      .setAngularDamping(spec.mass < 400 ? 3.2 : spec.mass > 5000 ? 2.4 : 3.6)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(desc);

    for (const col of createHullColliders(spec)) {
      world.createCollider(col, this.body);
    }
    // Keel ballast: shifts COM toward the keel so boats don't tip at every ripple.
    // Tiny ball stays inside the hull — no extra collision surface.
    const ballast = RAPIER.ColliderDesc.ball(0.01)
      .setTranslation(0, -spec.halfExtents.y * 0.75, 0)
      .setMass(spec.mass * 0.6)
      .setFriction(0)
      .setRestitution(0);
    world.createCollider(ballast, this.body);

    this.model = buildBoatModel(spec);
    this.paddle = this.model.getObjectByName('paddle') ?? null;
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
    this._omega.set(av.x, av.y, av.z);

    const heightAt = (x: number, z: number) => this.waves.getHeight(x, z);

    // ---------- buoyancy probes + wave slope ----------
    const n = s.probes.length;
    const forcePerProbe = (s.mass * 9.81 * s.buoyancyFactor) / n;
    let submerged = 0;
    let sternWet = false;
    let slopeW = 0;
    let pushX = 0, pushZ = 0;
    for (let i = 0; i < n; i++) {
      const pr = s.probes[i];
      const p = this._p.set(pr.x, pr.y, pr.z).applyQuaternion(this._q);
      p.x += t.x; p.y += t.y; p.z += t.z;
      const h = this.waves.getHeight(p.x, p.z);
      const depth = h - p.y;
      if (depth <= 0) continue;
      submerged++;
      if (pr.z > 0) sternWet = true;

      sampleWaveNormal(heightAt, p.x, p.z, WAVE_EPS, this._n);
      slopeW += 1;

      const sub = Math.min(depth / s.probeDepthRef, 1.45);
      const lift = forcePerProbe * sub;
      let f = lift;

      // damp vertical motion relative to the moving wave surface
      const vpy = lv.y + av.z * (p.x - t.x) - av.x * (p.z - t.z);
      const surfVy = this.waves.getSurfaceVelocityY(p.x, p.z);
      f -= s.verticalDamp * (vpy - surfVy) * (s.mass / n);
      // spawn / slam: extra heave damping so the +1 m drop does not bounce into a roll
      if (lv.y < -1.2) f -= 2.4 * (lv.y - surfVy) * (s.mass / n);

      // vertical lift at the probe: uneven heights pitch and roll the hull
      body.applyImpulseAtPoint({ x: 0, y: f * dt, z: 0 }, p, true);

      // wave-face push uses lift only (not damper spikes) and is applied at COM
      pushX += this._n.x * lift;
      pushZ += this._n.z * lift;
    }
    const wet = submerged / n;
    this.wetness = wet;

    if (slopeW > 0 && wet > 0) {
      const slopeGain = 0.22;
      body.applyImpulse({ x: pushX * slopeGain * dt, y: 0, z: pushZ * slopeGain * dt }, true);
    }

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

      // planing lift near midships so the bow cannot wheelie or launch the hull
      if (planingActive && wet > 0.4 && bodyUp.y > 0.72) {
        const lift = Math.min((vF - s.planing.minSpeedMs) * s.planing.lift, s.mass * 2.0);
        body.applyImpulse({ x: 0, y: lift * dt, z: 0 }, true);
      }
    }

    // ---------- propulsion (boat-space, at the stern) ----------
    const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1) * assists.speedScale;
    const rudderDrop = 0.10 + s.bankFactor / 2800;
    const stern = this._stern.set(0, -rudderDrop, s.halfExtents.z * 0.85).applyQuaternion(this._q);
    stern.x += t.x; stern.y += t.y; stern.z += t.z;

    if (Math.abs(throttle) > 0.02) {
      const maxMs = (s.maxSpeedKmh / 3.6) * assists.speedScale;
      const ratio = Math.max(this.forwardSpeed, 0) / maxMs;
      const governor = THREE.MathUtils.clamp(1 - ratio * ratio, 0, 1);
      const power = throttle > 0 ? s.enginePower * governor : s.enginePower * s.reverseFactor;
      const inWater = sternWet ? 1 : 0.1; // propeller out of the water barely pushes
      const f = throttle * power * inWater;
      this._f.copy(fwd).multiplyScalar(f);
      // drive in the boat's horizontal heading so a pitched hull is not launched
      body.applyImpulseAtPoint({ x: this._f.x * dt, y: 0, z: this._f.z * dt }, stern, true);
    }

    // ---------- rudder / jet in boat space, from flow over the stern ----------
    this._rel.set(stern.x - t.x, stern.y - t.y, stern.z - t.z);
    this._pointVel.copy(this._omega).cross(this._rel).add(vel);
    const flowF = this._pointVel.dot(fwd);
    const lever = Math.max(s.halfExtents.z * 0.85, 0.4);
    const rudderForce = s.rudderTorque / lever;

    let authority: number;
    if (s.thrustVector) {
      // jetski: the jet steers — no throttle, (almost) no turning
      authority = THREE.MathUtils.clamp(this.forwardSpeed / 6, -1, 1) * 0.2 + throttle * 1.1;
    } else {
      // rudder needs water flowing over it (ahead or astern)
      authority = THREE.MathUtils.clamp(flowF / 6, -1, 1);
    }
    if (wet > 0 && Math.abs(input.steer) > 0.02 && Math.abs(authority) > 0.01) {
      // positive steer → force to local -X at the stern → bow yaws right
      const lat = -input.steer * rudderForce * authority * wet;
      this._f.copy(right).multiplyScalar(lat);
      // boat-space yaw force; keep it horizontal so heel does not add a lift/roll kick
      body.applyImpulseAtPoint({ x: this._f.x * dt, y: 0, z: this._f.z * dt }, stern, true);
    }

    // ---------- righting torque (stability) ----------
    if (assists.antiCapsize) {
      // Easy mode: dead zone of ~8° lets the boat sway naturally; only correct beyond that.
      const tilt = this._f.copy(bodyUp).cross(UP);
      const tiltMag = tilt.length();
      const avNow = body.angvel();
      if (tiltMag > 0.14) {
        tilt.multiplyScalar(1 / tiltMag);
        const corrRate = Math.min((tiltMag - 0.14) * 4.5, 1.2);
        body.setAngvel({
          x: avNow.x * 0.88 + tilt.x * corrRate,
          y: avNow.y,
          z: avNow.z * 0.88 + tilt.z * corrRate,
        }, true);
      } else {
        body.setAngvel({ x: avNow.x * 0.96, y: avNow.y, z: avNow.z * 0.96 }, true);
      }
    } else {
      this.applyAttitudeStability(dt, bodyUp, fwd, right, wet);
    }

    // ---------- assists ----------
    if (assists.autoStraighten && Math.abs(input.steer) < 0.05 && wet > 0) {
      const a = body.angvel();
      body.setAngvel({ x: a.x, y: a.y * (1 - Math.min(3.5 * dt, 0.9)), z: a.z }, true);
    }

    // ---------- capsize tracking ----------
    if (bodyUp.y < 0.15) this.capsizedTime += dt;
    else this.capsizedTime = 0;

    // ---------- paddle stroke (canoe) ----------
    if (this.paddle) {
      const pace = 1.6 + Math.min(Math.abs(throttle), 1) * 2.2;
      this.paddleT += dt * pace;
      this.paddle.rotation.x = 0.15 + Math.sin(this.paddleT) * 0.45;
      this.paddle.rotation.z = 0.95 + Math.cos(this.paddleT) * 0.18;
    }
  }

  /**
   * Pitch + roll spring/damper sized from mass, beam and length.
   * Damper is capped so explicit Euler stays stable on light hulls.
   */
  private applyAttitudeStability(
    dt: number,
    bodyUp: THREE.Vector3,
    fwd: THREE.Vector3,
    right: THREE.Vector3,
    wet: number,
  ) {
    const s = this.spec;
    const body = this.body;
    const m = body.mass();
    const beam = s.halfExtents.x * 2;
    const height = s.halfExtents.y * 2;
    const length = s.halfExtents.z * 2;
    const Iroll = Math.max(m * (beam * beam + height * height) / 11, 8);
    const Ipitch = Math.max(m * (length * length + height * height) / 11, 8);

    // Light hulls stay lively; heavy ships keep a slower, heavier righting feel.
    const heavy = s.id === 'cruiseship' || s.id === 'containership';
    const wide = s.id === 'catamaran';
    const omegaRoll = heavy ? 3.6 : wide ? 4.8 : 5.4 + (1 - s.stats.stability) * 1.6;
    const omegaPitch = heavy ? 3.2 : wide ? 4.2 : 4.8 + (1 - s.stats.stability) * 1.2;
    const zeta = 0.92;
    const kRoll = Iroll * omegaRoll * omegaRoll;
    const kPitch = Ipitch * omegaPitch * omegaPitch;
    const cMaxRoll = 0.62 * Iroll / dt;
    const cMaxPitch = 0.62 * Ipitch / dt;
    const cRoll = Math.min(2 * zeta * Iroll * omegaRoll, cMaxRoll);
    const cPitch = Math.min(2 * zeta * Ipitch * omegaPitch, cMaxPitch);

    const pitch = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1));
    const roll = Math.atan2(right.y, bodyUp.y);
    const av = body.angvel();
    const pitchRate = av.x * right.x + av.y * right.y + av.z * right.z;
    const rollRate = av.x * fwd.x + av.y * fwd.y + av.z * fwd.z;

    const wetScale = 0.35 + 0.65 * wet;
    let tauPitch = (-kPitch * pitch - cPitch * pitchRate) * wetScale;
    // roll = atan2(right.y, up.y); +k*roll restores, damper opposes rollRate
    let tauRoll = (kRoll * roll - cRoll * rollRate) * wetScale;

    // inverted equilibrium: bodyUp × UP vanishes near 180°, so add a breakaway roll
    if (bodyUp.y < 0.2) {
      const side = right.y >= 0 ? -1 : 1;
      tauRoll += side * kRoll * 0.55;
    }

    this._f.copy(right).multiplyScalar(tauPitch).addScaledVector(fwd, tauRoll);
    body.applyTorqueImpulse({ x: this._f.x * dt, y: this._f.y * dt, z: this._f.z * dt }, true);

    const avPost = body.angvel();
    const rate = Math.hypot(avPost.x, avPost.z);
    if (rate > 6) {
      const scale = 6 / rate;
      body.setAngvel({ x: avPost.x * scale, y: avPost.y, z: avPost.z * scale }, true);
    }
  }

  get angvel(): THREE.Vector3 {
    const a = this.body.angvel();
    return new THREE.Vector3(a.x, a.y, a.z);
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
