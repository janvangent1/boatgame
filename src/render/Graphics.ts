import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { PostProcess } from '../core/PostProcess';
import { Ocean } from '../water/Ocean';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { Particles } from '../fx/Particles';
import { Wake, WakeBoat } from '../fx/Wake';
import { applyLook, followSky, LookResult } from './look';
import { applyEnvLight, buildEnvLight, EnvLight } from './envlight';
import { PerfOverlay } from './perf';
import {
  applyQuality,
  getQualityLevel,
  presetFor,
  QualityController,
} from './quality';

export interface GraphicsOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  ocean: Ocean;
  sunLight: THREE.DirectionalLight;
  post: PostProcess;
  post2?: PostProcess;
  waves: GerstnerWaves;
  particles?: Particles;
  sun?: THREE.Vector3;
}

/**
 * Facade Game.ts can construct after the renderer, ocean, sun and post exist.
 *
 *   const gfx = createGraphics({ renderer, scene, camera, ocean, sunLight, post, waves });
 *   gfx.update(dt, camera, boat);
 *   gfx.setQuality(2);
 */
export class Graphics {
  readonly look: LookResult;
  readonly wake: Wake;
  readonly quality: QualityController;
  readonly perf: PerfOverlay;
  sky: Sky;
  private env: EnvLight | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private ocean: Ocean;
  private sunLight: THREE.DirectionalLight;
  private post: PostProcess;
  private post2?: PostProcess;
  private extraWakes: Wake[] = [];
  private waves: GerstnerWaves;
  private particles?: Particles;

  constructor(opts: GraphicsOptions) {
    this.renderer = opts.renderer;
    this.scene = opts.scene;
    this.ocean = opts.ocean;
    this.sunLight = opts.sunLight;
    this.post = opts.post;
    this.post2 = opts.post2;
    this.waves = opts.waves;
    this.particles = opts.particles;

    this.look = applyLook(opts.scene, opts.renderer, opts.sun);
    this.sky = this.look.sky;
    this.ocean.setSun(this.look.sun, this.look.sunColor);
    this.ocean.setAtmosphere(this.look.skyColor, this.look.horizonColor);
    this.sunLight.color.copy(this.look.sunColor);

    this.wake = new Wake(opts.waves, opts.particles);
    opts.scene.add(this.wake.mesh);
    if (!opts.particles) opts.scene.add(this.wake.sprayPoints);

    this.perf = new PerfOverlay();
    this.quality = new QualityController((level) => this.applyLevel(level));
  }

  /** Extra wake for a second boat (split-screen). */
  addWake(): Wake {
    const w = new Wake(this.waves, this.particles);
    this.scene.add(w.mesh);
    this.extraWakes.push(w);
    return w;
  }

  setQuality(level: number): void {
    this.quality.setLevel(level);
  }

  getQuality(): number {
    return getQualityLevel();
  }

  update(dt: number, camera: THREE.Camera, boat: WakeBoat | null, boat2: WakeBoat | null = null): void {
    this.quality.sample(dt);
    this.perf.update(dt, this.renderer);
    followSky(this.sky, camera);
    this.ocean.update(camera);
    this.wake.update(dt, camera, boat);
    if (boat2) {
      if (this.extraWakes.length === 0) this.addWake();
      this.extraWakes[0].update(dt, camera, boat2);
    }
  }

  private applyLevel(level: number): void {
    applyQuality(this.renderer, this.post, this.ocean, this.sunLight, level);
    this.post2?.setQuality(level);
    const wantEnv = presetFor(level).envLight;
    if (wantEnv && !this.env) {
      try {
        this.env = buildEnvLight(this.renderer, this.sky);
        applyEnvLight(this.scene, this.env);
      } catch {
        this.env = null;
        applyEnvLight(this.scene, null);
      }
    } else if (!wantEnv && this.env) {
      applyEnvLight(this.scene, null);
      this.env.dispose();
      this.env = null;
    } else if (wantEnv && this.env) {
      applyEnvLight(this.scene, this.env);
    }
  }
}

export function createGraphics(opts: GraphicsOptions): Graphics {
  return new Graphics(opts);
}

export { applyLook } from './look';
export { applyQuality, getQualityLevel, setQualityLevel } from './quality';
export { PerfOverlay } from './perf';
export { Wake } from '../fx/Wake';
