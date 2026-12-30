import * as THREE from 'three';
import { Boat } from '../boats/Boat';

/** Smooth chase camera with right-stick orbit that springs back. */
export class ChaseCamera {
  camera: THREE.PerspectiveCamera;
  /** Set to boatSpec.cameraScale before each run */
  scale = 1.0;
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

  update(dt: number, boat: Boat, camX: number, camY: number) {
    // right stick orbits; springs back to behind-the-boat when released
    if (Math.abs(camX) > 0.05) this.orbitYaw += camX * dt * 2.4;
    else this.orbitYaw *= Math.max(0, 1 - dt * 3);
    this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw, -Math.PI, Math.PI);
    if (Math.abs(camY) > 0.05) this.pitchOffset += camY * dt * 5;
    else this.pitchOffset *= Math.max(0, 1 - dt * 3);
    this.pitchOffset = THREE.MathUtils.clamp(this.pitchOffset, -4, 7);

    const heading = boat.heading();
    const dist   = (14 + boat.speedKmh * 0.06) * this.scale;
    const height = (5.5 + this.pitchOffset + boat.speedKmh * 0.02) * this.scale;
    // -forward = (sin h, cos h): directly behind the boat
    const ang = heading + this.orbitYaw;
    const bp = boat.model.position;
    this._desired.set(
      bp.x + Math.sin(ang) * dist,
      bp.y + height,
      bp.z + Math.cos(ang) * dist
    );

    // never go below the water by much
    const k = 1 - Math.exp(-dt * 5);
    this.pos.lerp(this._desired, k);
    if (this.pos.y < 1.6) this.pos.y = 1.6;

    this._target.copy(bp);
    this._target.y += 1.5 * this.scale;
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
