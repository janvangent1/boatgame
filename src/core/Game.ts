import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { createWorld } from '../physics/Physics';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { Ocean } from '../water/Ocean';
import { World } from '../world/World';
import { Boat } from '../boats/Boat';
import { ALL_BOATS, BoatSpec } from '../boats/BoatSpec';
import { Input, InputState } from '../input/Input';
import { ChaseCamera } from './ChaseCamera';
import { ObjectiveManager } from '../game/Objectives';
import { MODES, GameMode, SPAWN } from '../game/modes';
import { DIFFICULTIES, Difficulty } from '../game/Difficulty';
import { UI, ScreenName } from '../ui/UI';
import { GameAudio } from '../audio/Audio';
import { Particles } from '../fx/Particles';

type State = 'title' | 'mode' | 'difficulty' | 'boat' | 'howto' | 'leaderboard' | 'playing' | 'paused' | 'results';

const STEP = 1 / 60;

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam: ChaseCamera;
  private sun = new THREE.Vector3();
  private sunLight: THREE.DirectionalLight;

  private physics: RAPIER.World;
  private waves = new GerstnerWaves();
  private ocean: Ocean;
  private world: World;
  private objectives: ObjectiveManager;
  private particles = new Particles();

  private input = new Input();
  private ui = new UI();
  private audio = new GameAudio();

  private state: State = 'title';
  private mode: GameMode = MODES[1];
  private difficulty: Difficulty = DIFFICULTIES[0];
  private boatSpec: BoatSpec = ALL_BOATS[0];
  private boat: Boat | null = null;

  private score = 0;
  private elapsed = 0;
  private accumulator = 0;
  private lastTime = 0;
  private prevVy = 0;
  private menuTime = 0;
  private gui: { destroy(): void } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.7;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.cam = new ChaseCamera(innerWidth / innerHeight);
    this.physics = createWorld();
    this.ocean = new Ocean(this.waves);
    this.world = new World(this.waves);
    this.objectives = new ObjectiveManager(this.waves);

    // ----- sky & light -----
    const sky = new Sky();
    sky.scale.setScalar(45000);
    const su = sky.material.uniforms;
    su.turbidity.value = 6;
    su.rayleigh.value = 1.8;
    su.mieCoefficient.value = 0.004;
    su.mieDirectionalG.value = 0.85;
    const phi = THREE.MathUtils.degToRad(90 - 32);
    const theta = THREE.MathUtils.degToRad(155);
    this.sun.setFromSphericalCoords(1, phi, theta);
    su.sunPosition.value.copy(this.sun);
    this.scene.add(sky);

    const sunColor = new THREE.Color(1.0, 0.93, 0.8);
    this.ocean.setSun(this.sun, sunColor);

    this.sunLight = new THREE.DirectionalLight(sunColor, 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sc = this.sunLight.shadow.camera;
    sc.left = sc.bottom = -60;
    sc.right = sc.top = 60;
    sc.near = 10;
    sc.far = 700;
    this.scene.add(this.sunLight, this.sunLight.target);
    this.scene.add(new THREE.HemisphereLight(0x9ec9e8, 0x3a6b8a, 0.7));

    this.ocean.addTo(this.scene);
    this.world.build(this.scene, this.physics);
    this.scene.add(this.objectives.group);
    this.scene.add(this.particles.points);

    // ----- wiring -----
    this.ui.onAction = (screen, action) => this.handleAction(screen, action);
    this.ui.onSound = (s) => { this.audio.ensure(); this.audio[s](); };
    this.input.onConnectionChange = (connected, name) => this.ui.setPadStatus(connected, name);
    this.objectives.onComplete = (idx, total, type) => this.onObjectiveComplete(idx, total, type);

    window.addEventListener('resize', () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.cam.resize(innerWidth / innerHeight);
    });
    window.addEventListener('pointerdown', () => this.audio.ensure(), { once: true });
    window.addEventListener('keydown', (e) => {
      this.audio.ensure();
      if (e.key === 'F2') this.toggleTuning();
    });

    this.ui.show('title');

    // dev/debug hooks (also used by automated verification)
    (window as unknown as Record<string, unknown>).__bootspel = {
      teleport: (x: number, z: number, heading: number) =>
        this.boat?.reset(new THREE.Vector3(x, this.waves.getHeight(x, z) + 0.5, z), heading),
      state: () => ({
        state: this.state,
        score: this.score,
        objective: this.objectives.current,
        boat: this.boat ? { x: this.boat.position.x, y: this.boat.position.y, z: this.boat.position.z, speed: this.boat.speedKmh } : null,
      }),
    };
  }

  start() {
    this.lastTime = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;
      this.update(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------- state flow

  private handleAction(screen: ScreenName, action: string) {
    this.audio.ensure();
    if (screen === 'title') {
      if (action === 'play') this.setState('mode');
      if (action === 'leaderboard') this.setState('leaderboard');
      if (action === 'howto') this.setState('howto');
    } else if (screen === 'mode') {
      if (action === 'back') return this.setState('title');
      this.mode = MODES.find((m) => m.id === action) ?? MODES[0];
      this.setState('difficulty');
    } else if (screen === 'difficulty') {
      if (action === 'back') return this.setState('mode');
      this.difficulty = DIFFICULTIES.find((d) => d.id === action) ?? DIFFICULTIES[0];
      this.setState('boat');
    } else if (screen === 'boat') {
      if (action === 'back') return this.setState('difficulty');
      this.boatSpec = ALL_BOATS.find((b) => b.id === action) ?? ALL_BOATS[0];
      this.startRun();
    } else if (screen === 'howto' || screen === 'leaderboard') {
      this.setState('title');
    } else if (screen === 'pause') {
      if (action === 'resume') { this.state = 'playing'; this.ui.show('hud'); }
      if (action === 'restart') this.startRun();
      if (action === 'quit') this.endToMenu();
    } else if (screen === 'results') {
      if (action === 'again') this.startRun();
      if (action === 'quit') this.endToMenu();
    }
  }

  private setState(s: State) {
    this.state = s;
    if (s !== 'playing' && s !== 'paused') this.ui.show(s as ScreenName);
  }

  private startRun() {
    this.boat?.dispose();
    this.waves.amplitudeScale = this.difficulty.seaScale;
    this.boat = new Boat(
      this.physics, this.boatSpec, this.waves,
      new THREE.Vector3(SPAWN.x, 0.5, SPAWN.z), SPAWN.heading
    );
    this.scene.add(this.boat.model);
    this.objectives.setCourse(this.mode.objectives, this.difficulty.guidance);
    this.score = 0;
    this.elapsed = 0;
    this.accumulator = 0;
    this.state = 'playing';
    this.ui.show('hud');
    this.ui.flashMessage(this.mode.id === 'freeroam' ? '🧭 Explore!' : '🏁 GO!');
  }

  private onObjectiveComplete(idx: number, total: number, type: string) {
    const pos = this.boat!.position.clone();
    pos.y += 2;
    if (type === 'ring') {
      this.score += 100;
      this.audio.collect();
      this.particles.confetti(pos);
      this.ui.flashMessage('⭐ +100');
    } else if (type === 'gate') {
      this.score += 100;
      this.audio.collect();
      this.ui.flashMessage('✅ +100');
    } else if (type === 'checkpoint') {
      this.score += 150;
      this.audio.checkpoint();
      this.ui.flashMessage(`📍 ${idx} / ${total}  +150`);
    } else if (type === 'finish') {
      this.score += 250;
      this.particles.confetti(pos);
      this.finishRun();
    }
  }

  private finishRun() {
    const par = this.mode.parTime * this.difficulty.parTimeScale;
    const bonus = Math.max(0, Math.round((par - this.elapsed) * 10));
    this.score = Math.max(0, this.score + bonus) * this.difficulty.scoreMultiplier;
    this.audio.fanfare();
    this.audio.stopEngine();
    this.state = 'results';
    this.ui.showResults(this.mode, this.difficulty, this.boatSpec, this.score, this.elapsed * 1000, true);
  }

  private endToMenu() {
    this.boat?.dispose();
    this.boat = null;
    this.objectives.clear();
    this.audio.stopEngine();
    this.setState('title');
  }

  // ------------------------------------------------------------- main loop

  private update(dt: number) {
    this.input.update(dt);
    const s = this.input.state;

    if (this.state === 'playing') {
      if (s.pause) {
        this.state = 'paused';
        this.ui.show('pause');
        this.audio.stopEngine();
      } else {
        this.updatePlaying(dt, s);
      }
    } else {
      // menus / pause / results
      this.ui.handleInput(s);
      if (this.state === 'paused' && s.pause) {
        this.state = 'playing';
        this.ui.show('hud');
      }
      this.menuTime += dt;
      if (this.state !== 'paused' && this.state !== 'results') {
        this.waves.update(dt);
        this.cam.cinematic(this.menuTime, new THREE.Vector3(40, 0, 100));
      }
      this.world.update();
    }

    this.particles.update(dt);
    this.ocean.update(this.cam.camera);

    // shadows follow the action
    const focus = this.boat ? this.boat.model.position : new THREE.Vector3(40, 0, 100);
    this.sunLight.position.copy(focus).addScaledVector(this.sun, 350);
    this.sunLight.target.position.copy(focus);

    this.renderer.render(this.scene, this.cam.camera);
  }

  private updatePlaying(dt: number, s: InputState) {
    const boat = this.boat!;
    this.elapsed += dt;

    // fixed-timestep physics with render interpolation
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= STEP && steps < 5) {
      boat.beforeStep();
      boat.applyForces(STEP, { throttle: s.throttle, steer: s.steer }, this.difficulty.assists);
      this.physics.step();
      this.waves.update(STEP);
      this.accumulator -= STEP;
      steps++;
    }
    boat.syncVisual(this.accumulator / STEP);

    this.cam.update(dt, boat, s.camX, s.camY);
    this.world.update();
    this.objectives.update(dt, boat.model.position);

    // ----- capsize & rescue -----
    if (boat.isCapsized) {
      this.audio.capsize();
      this.score = Math.max(0, this.score - 150);
      this.ui.flashMessage('🌊 Capsized! -150');
      const p = boat.position;
      boat.reset(new THREE.Vector3(p.x, this.waves.getHeight(p.x, p.z) + 1, p.z), boat.heading());
    }
    if (s.reset) {
      const p = boat.position;
      boat.reset(new THREE.Vector3(p.x, this.waves.getHeight(p.x, p.z) + 1, p.z), boat.heading());
      if (this.mode.id !== 'freeroam') {
        this.score = Math.max(0, this.score - 50);
        this.ui.flashMessage('🔄 Reset -50');
      }
    }
    if (s.horn) this.audio.horn();

    // ----- FX -----
    this.spawnWake(boat, dt);
    const vy = boat.body.linvel().y;
    if (this.prevVy - vy > 4.5 && boat.wetness > 0.3) this.audio.splash();
    this.prevVy = vy;

    // ----- audio -----
    const rpm = Math.min(Math.abs(s.throttle) * 0.7 + boat.speedKmh / this.boatSpec.maxSpeedKmh * 0.3, 1);
    this.audio.setEngine(rpm, Math.min(boat.speedKmh / this.boatSpec.maxSpeedKmh, 1), dt);

    // ----- HUD -----
    const objText = this.mode.id === 'freeroam'
      ? '🧭 Free Roam — explore!'
      : this.objectives.done
        ? '🏁 Finished!'
        : `${this.mode.emoji} Goal ${this.objectives.current + 1} / ${this.objectives.total}`;
    this.ui.updateHud(boat.speedKmh, this.elapsed * 1000, this.score, objText);
    this.ui.drawMinimap(
      boat.model.position.x, boat.model.position.z, boat.heading(),
      this.objectives.objectives.map((o, i) => ({
        x: o.def.x, z: o.def.z, done: o.done, current: i === this.objectives.current,
      }))
    );
  }

  private spawnWake(boat: Boat, dt: number) {
    if (boat.wetness <= 0 || boat.speedKmh < 8) return;
    const q = boat.model.quaternion;
    const sternLocal = new THREE.Vector3(0, 0, boat.spec.halfExtents.z * 0.9);
    const stern = sternLocal.applyQuaternion(q).add(boat.model.position);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const count = Math.min(Math.floor(boat.speedKmh / 12) + 1, 4);
    const foam = new THREE.Color(0.92, 0.96, 0.98);
    for (let i = 0; i < count; i++) {
      const p = stern.clone();
      p.x += (Math.random() - 0.5) * boat.spec.halfExtents.x * 1.6;
      p.y = this.waves.getHeight(p.x, p.z) + 0.15;
      this.particles.spawn(
        p, back.clone().multiplyScalar(2 + Math.random() * 2), foam,
        0.7 + Math.random() * 0.8, 1.0 + Math.random(), 0, 1.2
      );
    }
    // bow spray at speed
    if (boat.speedKmh > 30 && boat.wetness > 0.4) {
      const bowLocal = new THREE.Vector3(0, 0.3, -boat.spec.halfExtents.z * 0.8);
      const bow = bowLocal.applyQuaternion(q).add(boat.model.position);
      for (const side of [-1, 1]) {
        const sideV = new THREE.Vector3(side, 0, 0).applyQuaternion(q);
        this.particles.spawn(
          bow.clone().addScaledVector(sideV, boat.spec.halfExtents.x),
          sideV.multiplyScalar(3 + Math.random() * 3).setY(2.5 + Math.random() * 2),
          foam, 0.4 + Math.random() * 0.4, 0.8, -9, 1.5
        );
      }
    }
  }

  // ------------------------------------------------------------- dev tools

  private async toggleTuning() {
    if (this.gui) {
      this.gui.destroy();
      this.gui = null;
      return;
    }
    const { default: GUI } = await import('lil-gui');
    const gui = new GUI({ title: 'Tuning (F2)' });
    gui.add(this.waves, 'amplitudeScale', 0, 2.5).name('sea state');
    const spec = this.boatSpec;
    const f = gui.addFolder(spec.name);
    f.add(spec, 'enginePower', 1000, 40000);
    f.add(spec, 'rudderTorque', 500, 20000);
    f.add(spec, 'buoyancyFactor', 1, 2.5);
    f.add(spec, 'rollStability', 100, 15000);
    f.add(spec, 'lateralDrag', 50, 3000);
    f.add(spec, 'longitudinalDrag', 5, 200);
    f.add(spec, 'verticalDamp', 0.5, 8);
    this.gui = gui;
  }
}
