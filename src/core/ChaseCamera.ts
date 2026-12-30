import * as THREE from 'three';
import { Boat } from '../boats/Boat';

export type CameraMode = 'chase' | 'far' | 'lookback';

export const CAMERA_MODES: CameraMode[] = ['chase', 'far', 'lookback'];

export function nextCameraMode(mode: CameraMode): CameraMode {
  const i = CAMERA_MODES.indexOf(mode);
  return CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
}

/** Smooth chase camera with right-stick orbit that springs back. Modes: chase, far, look-back. */
export class ChaseCamera {
  camera: THREE.PerspectiveCamera;
  /** Set to boatSpec.cameraScale before each run */
  scale = 1.0;
  mode: CameraMode = 'chase';
  private orbitYaw = 0;
  private pitchOffset = 0;
  private pos = new THREE.Vector3(0, 8, 20);
  private look = new THREE.Vector3();
  private _target = new THREE.Vector3();
  private _desired = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 24000);
    this.camera.position.copy(this.pos);
  }

  setMode(mode: CameraMode) {
    this.mode = mode;
  }

  cycle() {
    this.mode = nextCameraMode(this.mode);
    return this.mode;
  }

  update(dt: number, boat: Boat, camX: number, camY: number) {
    this.updateFromPose(dt, boat.model.position, boat.heading(), boat.speedKmh, camX, camY);
  }

  /** Replay / cinematic follow using a recorded pose instead of a live Boat. */
  updateFromPose(
    dt: number, bp: THREE.Vector3, heading: number, speedKmh: number, camX: number, camY: number,
  ) {
    if (Math.abs(camX) > 0.05) this.orbitYaw += camX * dt * 2.4;
    else this.orbitYaw *= Math.max(0, 1 - dt * 3);
    this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw, -Math.PI, Math.PI);
    if (Math.abs(camY) > 0.05) this.pitchOffset += camY * dt * 5;
    else this.pitchOffset *= Math.max(0, 1 - dt * 3);
    this.pitchOffset = THREE.MathUtils.clamp(this.pitchOffset, -4, 7);

    let dist: number;
    let height: number;
    let lookAhead = 0;
    let ang = heading + this.orbitYaw;
    if (this.mode === 'far') {
      dist = (26 + speedKmh * 0.08) * this.scale;
      height = (12 + this.pitchOffset + speedKmh * 0.03) * this.scale;
    } else if (this.mode === 'lookback') {
      dist = (11 + speedKmh * 0.04) * this.scale;
      height = (4.2 + this.pitchOffset) * this.scale;
      ang = heading + Math.PI + this.orbitYaw;
      lookAhead = -2 * this.scale;
    } else {
      dist = (14 + speedKmh * 0.06) * this.scale;
      height = (5.5 + this.pitchOffset + speedKmh * 0.02) * this.scale;
    }

    this._desired.set(
      bp.x + Math.sin(ang) * dist,
      bp.y + height,
      bp.z + Math.cos(ang) * dist,
    );

    const k = 1 - Math.exp(-dt * 5);
    this.pos.lerp(this._desired, k);
    if (this.pos.y < 1.6) this.pos.y = 1.6;

    this._target.copy(bp);
    this._target.y += 1.5 * this.scale;
    if (lookAhead !== 0) {
      this._target.x += Math.sin(heading) * lookAhead;
      this._target.z += Math.cos(heading) * lookAhead;
    }
    this.look.lerp(this._target, 1 - Math.exp(-dt * 8));

    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  /** slow cinematic orbit for the menus */
  cinematic(time: number, center: THREE.Vector3) {
    const a = time * 0.08;
    this.camera.position.set(
      center.x + Math.sin(a) * 60,
      14 + Math.sin(time * 0.3) * 3,
      center.z + Math.cos(a) * 60
    );
    this.camera.lookAt(center.x, 0, center.z);
    this.pos.copy(this.camera.position);
    this.look.set(center.x, 0, center.z);
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
