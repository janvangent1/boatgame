import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { PostProcess } from './PostProcess';
import { createWorld } from '../physics/Physics';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { Ocean } from '../water/Ocean';
import { World } from '../world/World';
import { Boat } from '../boats/Boat';
import { ALL_BOATS, BoatSpec } from '../boats/BoatSpec';
import { Input, InputState } from '../input/Input';
import { TouchControls } from '../input/TouchControls';
import { ChaseCamera, type CameraMode } from './ChaseCamera';
import { ObjectiveManager } from '../game/Objectives';
import { MODES, GameMode, SPAWN } from '../game/modes';
import { DIFFICULTIES, Difficulty } from '../game/Difficulty';
import { UI, ScreenName } from '../ui/UI';
import { GameAudio, BoatEngineType } from '../audio/Audio';
import { Particles } from '../fx/Particles';
import { GhostRecorder, GhostPlayer } from './GhostSystem';
import { buildBoatModel, FUNNEL_TOPS } from '../boats/BoatVisuals';
import { createGraphics, type Graphics } from '../render/Graphics';
import { setDaySkySun } from '../render/look';
import { PowerUpSystem, PowerUpKind, makePowerRacePickups } from './PowerUpSystem';
import { TreasureSystem } from './TreasureSystem';
import { FunnelSmoke } from '../fx/CruiseSmoke';
import { AIRacer } from './AIRacer';
import { AIFisher } from './AIFisher';
import { FishingSystem } from './FishingSystem';
import { DriveAssists } from '../boats/Boat';
import { RaceProgress } from './RaceProgress';
import { weatherById, weatherWaveScale, type WeatherId } from '../game/Weather';
import { loadSettings, patchSettings, type GameSettings } from '../game/Settings';
import { tryApplyWeatherLook } from './GraphicsHooks';
import { RainFx } from './RainFx';
import { ReplayRecorder, ReplayPlayer } from './ReplaySystem';
import { t } from '../i18n';

/**
 * AI opponents never capsize — they should lose (or win) on driving skill, not bad luck.
 * speedScale must still match the player's difficulty cap (e.g. easy: 0.55), otherwise
 * the AI cruises at full speed while the player is capped and an "easy" race is unwinnable.
 */
function aiAssists(playerAssists: DriveAssists): DriveAssists {
  return { speedScale: playerAssists.speedScale, autoStraighten: true, antiCapsize: true };
}
const AI_SPAWN_OFFSET_X = 10;
/** easy: sloppy and slow, easy to beat. realistic: tight and fast, but never perfect. */
const AI_SKILL: Record<string, number> = { easy: 0.25, normal: 0.55, realistic: 0.85 };
/** Buoy Race fields a small fleet rather than a single opponent. */
const RACE_AI_COUNT = 6;
const RACE_AI_SPAWN_OFFSETS = [-36, -24, -12, 12, 24, 36];
/** split-screen player 2 spawns clear of the AI grid above */
const PLAYER2_SPAWN_OFFSET_X = 54;
/** hull / accent paint per AI boat, so the fleet reads as distinct rivals, not one boat x6 */
const RACE_AI_COLORS: { color: number; accentColor: number }[] = [
  { color: 0xe53935, accentColor: 0xffffff },
  { color: 0xfb8c00, accentColor: 0x263238 },
  { color: 0xfdd835, accentColor: 0x263238 },
  { color: 0x00897b, accentColor: 0xffffff },
  { color: 0x8e24aa, accentColor: 0xffffff },
  { color: 0x1e88e5, accentColor: 0xffffff },
];

type State = 'title' | 'mode' | 'players' | 'difficulty' | 'weather' | 'boat' | 'howto' | 'leaderboard' | 'settings' | 'learn' | 'playing' | 'paused' | 'replay' | 'results';

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };
function rankLabel(rank: number): string {
  const suffix = rank % 100 >= 11 && rank % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th';
  return `${MEDALS[rank] ?? ''}${rank}${suffix}`;
}

const STEP = 1 / 60;
const DIRS = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'] as const;

function compassDir(fromX: number, fromZ: number, toX: number, toZ: number): string {
  const ang = Math.atan2(toX - fromX, -(toZ - fromZ));
  const i = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return t(DIRS[i]);
}

function headingFromQuat(q: THREE.Quaternion): number {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-fwd.x, -fwd.z);
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam: ChaseCamera;
  private cam2: ChaseCamera;
  private sun = new THREE.Vector3();
  private sunLight: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private fill: THREE.DirectionalLight;
  private sky: Sky;

  private physics: RAPIER.World;
  private waves = new GerstnerWaves();
  private ocean: Ocean;
  private world: World;
  private objectives: ObjectiveManager;
  private particles = new Particles();
  private rain = new RainFx();

  private input = new Input();
  private input2 = new Input('gamepad');
  private touch = new TouchControls();
  private p1RestrictedToKeyboard = false;
  private ui = new UI();
  private audio = new GameAudio();

  private state: State = 'title';
  private mode: GameMode = MODES[1];
  private difficulty: Difficulty = DIFFICULTIES[0];
  private weatherId: WeatherId = 'breeze';
  private cameraMode: CameraMode = 'chase';
  private boatSpec: BoatSpec = ALL_BOATS[0];
  private boat: Boat | null = null;
  private settings: GameSettings = loadSettings();

  private playerCount: 1 | 2 = 1;
  private boatSpec2: BoatSpec = ALL_BOATS[0];
  private boat2: Boat | null = null;
  private boatPickStage: 1 | 2 = 1;
  private p2Progress: RaceProgress | null = null;
  private prevVy2 = 0;
  private lastLayoutKey = '';
  private splitSwapped = false;

  private score = 0;
  private score2 = 0;
  private elapsed = 0;
  private accumulator = 0;
  private lastTime = 0;
  private prevVy = 0;
  private menuTime = 0;
  private gui: { destroy(): void } | null = null;
  private post!: PostProcess;
  private post2!: PostProcess;
  private gfx: Graphics | null = null;

  private ghostRecorder = new GhostRecorder();
  private ghostPlayer = new GhostPlayer();
  private replayRecorder = new ReplayRecorder();
  private replayPlayer = new ReplayPlayer();
  private pendingFinish: (() => void) | null = null;

  private powerUps: PowerUpSystem | null = null;
  private treasures: TreasureSystem | null = null;
  private funnelSmoke: FunnelSmoke | null = null;
  private baseSeaScale = 1.0;

  private aiRacers: { boat: Boat; ai: AIRacer }[] = [];

  private fishing: FishingSystem | null = null;
  private aiFishers: { boat: Boat; ai: AIFisher; caught: number }[] = [];
  private playerFishCaught = 0;
  private learnStep = 0;
  private tipsEnabled = false;

  constructor(canvas: HTMLCanvasElement) {
    this.settings = loadSettings();
    this.weatherId = this.settings.weather;
    this.cameraMode = this.settings.camera;
    this.difficulty = DIFFICULTIES.find((d) => d.id === this.settings.difficulty) ?? DIFFICULTIES[0];

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2.0));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x7ea8c4, 1);

    this.cam = new ChaseCamera(innerWidth / innerHeight);
    this.cam2 = new ChaseCamera(innerWidth / innerHeight);
    this.cam.setMode(this.cameraMode);
    this.cam2.setMode(this.cameraMode);
    this.physics = createWorld();
    this.ocean = new Ocean(this.waves);
    this.world = new World(this.waves);
    this.objectives = new ObjectiveManager(this.waves);

    this.sky = new Sky();
    this.sky.scale.setScalar(45000);
    this.sky.material.fog = false;
    this.scene.add(this.sky);

    const sunColor = new THREE.Color(1.05, 0.94, 0.78);
    this.ocean.setSun(this.sun, sunColor);

    this.sunLight = new THREE.DirectionalLight(sunColor, 3.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0005;
    const sc = this.sunLight.shadow.camera;
    sc.left = sc.bottom = -70;
    sc.right = sc.top = 70;
    sc.near = 10; sc.far = 800;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.hemi = new THREE.HemisphereLight(0xadd8f7, 0x1a6b8a, 0.90);
    this.scene.add(this.hemi);

    this.fill = new THREE.DirectionalLight(0xcde8f9, 0.55);
    this.scene.add(this.fill);

    this.ocean.addTo(this.scene);
    this.world.build(this.scene, this.physics);
    this.scene.add(this.objectives.group);
    this.scene.add(this.particles.points);
    this.scene.add(this.rain.lines);

    this.post = new PostProcess(this.renderer, this.scene, this.cam.camera);
    this.post2 = new PostProcess(this.renderer, this.scene, this.cam2.camera);
    this.sky.material.fog = false;
    this.gfx = createGraphics({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.cam.camera,
      ocean: this.ocean,
      sunLight: this.sunLight,
      post: this.post,
      post2: this.post2,
      waves: this.waves,
      particles: this.particles,
    });
    this.sky = this.gfx.sky;

    this.input.attachTouch(this.touch);
    this.ui.onAction = (screen, action) => this.handleAction(screen, action);
    this.ui.onSound = (s) => { this.audio.ensure(); this.audio[s](); };
    this.ui.onSettingsChanged = (s) => this.applySettings(s);
    this.ui.onScoreSubmitted = (modeId, diffId) => {
      const key = `bootspel/ghost/${modeId}/${diffId}/${this.boatSpec.id}`;
      this.ghostRecorder.save(key, this.boatSpec.id);
    };
    this.input.onConnectionChange = (connected, name) => {
      if (this.playerCount === 1) this.ui.setPadStatus(connected, name);
    };
    this.input2.onConnectionChange = (connected) => {
      if (this.playerCount === 2) this.ui.setPadStatusSplit(connected);
    };
    this.objectives.onComplete = (idx, total, type) => this.onObjectiveComplete(idx, total, type);

    window.addEventListener('resize', () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.lastLayoutKey = '';
    });
    window.addEventListener('pointerdown', () => this.audio.ensure(), { once: true });
    window.addEventListener('keydown', (e) => {
      this.audio.ensure();
      if (e.key === 'F2') this.toggleTuning();
    });

    this.applyWeather();
    this.ui.show('title');
    this.touch.setLabels(t('touchCatch'), t('touchHorn'), t('touchCam'));

    (window as unknown as Record<string, unknown>).__bootspel = {
      teleport: (x: number, z: number, heading: number) =>
        this.boat?.reset(new THREE.Vector3(x, this.waves.getHeight(x, z) + 1.0, z), heading),
      teleportAI: (index: number, x: number, z: number, heading: number) =>
        this.aiRacers[index]?.boat.reset(new THREE.Vector3(x, this.waves.getHeight(x, z) + 1.0, z), heading),
      state: () => ({
        state: this.state,
        score: this.score,
        objective: this.objectives.current,
        boatId: this.boatSpec.id,
        difficulty: this.difficulty.id,
        weather: this.weatherId,
        camera: this.cameraMode,
        boat: this.boat ? { x: this.boat.position.x, y: this.boat.position.y, z: this.boat.position.z, speed: this.boat.speedKmh, heading: this.boat.heading(), capsized: this.boat.isCapsized, capsizedTime: this.boat.capsizedTime, wetness: this.boat.wetness, angvelY: this.boat.angvel.y } : null,
        ai: this.aiRacers.map(r => ({ x: r.boat.position.x, z: r.boat.position.z, speed: r.boat.speedKmh, waypoint: r.ai.waypointIdx, finished: r.ai.finished })),
        fishing: this.fishing ? {
          playerCaught: this.playerFishCaught,
          remaining: this.fishing.remaining,
          total: this.fishing.total,
          aiCaught: this.aiFishers.map(f => f.caught),
        } : null,
      }),
    };
  }

  /** Graphics are created with the renderer; re-apply weather so it wins over the daylight look. */
  async finishBoot() {
    this.applyWeather();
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

  private applySettings(s: GameSettings) {
    this.settings = s;
    this.weatherId = s.weather;
    this.cameraMode = s.camera;
    this.cam.setMode(s.camera);
    this.cam2.setMode(s.camera);
    this.difficulty = DIFFICULTIES.find((d) => d.id === s.difficulty) ?? this.difficulty;
    this.applyWeather();
    this.touch.setLabels(t('touchCatch'), t('touchHorn'), t('touchCam'));
  }

  private funnelTopsFor(model: THREE.Object3D, id: BoatSpec['id']): THREE.Vector3[] | null {
    const named: THREE.Vector3[] = [];
    model.updateMatrixWorld(true);
    for (const name of ['funnel_0', 'funnel_1']) {
      const node = model.getObjectByName(name);
      if (!node) continue;
      const local = new THREE.Vector3();
      node.getWorldPosition(local);
      model.worldToLocal(local);
      named.push(local);
    }
    if (named.length) return named;
    return FUNNEL_TOPS[id] ?? null;
  }

  private applyWeather() {
    const w = weatherById(this.weatherId);
    const su = this.sky.material.uniforms;
    su.turbidity.value = w.turbidity;
    su.rayleigh.value = w.rayleigh;
    su.mieCoefficient.value = 0.003;
    su.mieDirectionalG.value = 0.88;
    const phi = THREE.MathUtils.degToRad(90 - w.sunElev);
    const theta = THREE.MathUtils.degToRad(w.sunAzimuth);
    this.sun.setFromSphericalCoords(1, phi, theta);
    su.sunPosition.value.copy(this.sun);

    const sunColor = new THREE.Color(w.sunColor);
    this.ocean.setSun(this.sun, sunColor);
    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = w.sunIntensity;
    this.hemi.color.setHex(w.hemiSky);
    this.hemi.groundColor.setHex(w.hemiGround);
    this.hemi.intensity = w.hemiIntensity;
    this.fill.intensity = w.fillIntensity;
    this.fill.position.set(-this.sun.x, this.sun.y * 0.5, -this.sun.z);
    this.renderer.toneMappingExposure = w.exposure;
    this.scene.fog = new THREE.Fog(w.fogColor, w.fogNear, w.fogFar);
    this.scene.background = null;
    this.sky.material.fog = false;
    this.sky.visible = false;
    setDaySkySun(this.scene, this.sun, sunColor);
    this.rain.setEnabled(w.rain > 0);
    void tryApplyWeatherLook(this.scene, w);
  }

  private handleAction(screen: ScreenName, action: string) {
    this.audio.ensure();
    if (screen === 'title') {
      if (action === 'play') this.setState('mode');
      if (action === 'leaderboard') this.setState('leaderboard');
      if (action === 'howto') this.setState('howto');
      if (action === 'settings') this.setState('settings');
      if (action === 'learn') { this.learnStep = 0; this.ui.setLearnStep(0); this.setState('learn'); }
    } else if (screen === 'mode') {
      if (action === 'back') return this.setState('title');
      this.mode = MODES.find((m) => m.id === action) ?? MODES[0];
      this.playerCount = 1;
      this.setState(this.mode.id === 'buoyrace' ? 'players' : 'difficulty');
    } else if (screen === 'players') {
      if (action === 'back') return this.setState('mode');
      this.playerCount = action === '2p' ? 2 : 1;
      if (this.playerCount === 2) this.ui.setPadStatusSplit(this.input2.state.gamepadConnected);
      this.setState('difficulty');
    } else if (screen === 'difficulty') {
      if (action === 'back') return this.setState(this.mode.id === 'buoyrace' ? 'players' : 'mode');
      this.difficulty = DIFFICULTIES.find((d) => d.id === action) ?? DIFFICULTIES[0];
      this.ui.rememberDifficulty(this.difficulty.id);
      this.setState('weather');
    } else if (screen === 'weather') {
      if (action === 'back') return this.setState('difficulty');
      this.weatherId = (action as WeatherId) || this.weatherId;
      this.ui.rememberWeather(this.weatherId);
      this.applyWeather();
      if (this.mode.fixedBoatId) {
        this.boatSpec = ALL_BOATS.find((b) => b.id === this.mode.fixedBoatId) ?? ALL_BOATS[0];
        this.startRun();
      } else {
        this.boatPickStage = 1;
        this.ui.setBoatHeader(this.playerCount === 2 ? t('player1Boat') : t('chooseBoat'));
        this.setState('boat');
      }
    } else if (screen === 'boat') {
      if (action === 'back') {
        if (this.playerCount === 2 && this.boatPickStage === 2) {
          this.boatPickStage = 1;
          this.ui.setBoatHeader(t('player1Boat'));
          this.ui.show('boat');
          return;
        }
        return this.setState('weather');
      }
      const chosen = ALL_BOATS.find((b) => b.id === action) ?? ALL_BOATS[0];
      if (this.playerCount === 2 && this.boatPickStage === 1) {
        this.boatSpec = chosen;
        this.boatPickStage = 2;
        this.ui.setBoatHeader(t('player2Boat'));
        this.ui.show('boat');
        return;
      }
      if (this.playerCount === 2) this.boatSpec2 = chosen; else this.boatSpec = chosen;
      this.boatPickStage = 1;
      this.startRun();
    } else if (screen === 'howto' || screen === 'leaderboard' || screen === 'settings') {
      this.setState('title');
    } else if (screen === 'learn') {
      if (action === 'skip' || (action === 'next' && this.learnStep >= 4)) {
        this.difficulty = DIFFICULTIES[0];
        this.ui.rememberDifficulty('easy');
        this.setState('mode');
        return;
      }
      if (action === 'next') {
        this.learnStep++;
        this.ui.setLearnStep(this.learnStep);
        this.ui.show('learn');
      }
      if (action === 'back') this.setState('title');
    } else if (screen === 'pause') {
      if (action === 'resume') { this.state = 'playing'; this.ui.show('hud'); this.touch.setPlaying(true); }
      if (action === 'restart') this.startRun();
      if (action === 'quit') this.endToMenu();
      if (action === 'swap') {
        this.splitSwapped = !this.splitSwapped;
        this.ui.setSplitSwapped(this.splitSwapped);
        this.lastLayoutKey = '';
      }
    } else if (screen === 'results') {
      if (action === 'again') this.startRun();
      if (action === 'quit') this.endToMenu();
    }
  }

  private setState(s: State) {
    this.state = s;
    this.touch.setPlaying(s === 'playing' || s === 'replay');
    if (s !== 'playing' && s !== 'paused' && s !== 'replay') this.ui.show(s as ScreenName);
  }

  private startRun() {
    this.boat?.dispose();
    this.boat2?.dispose();
    this.boat2 = null;
    this.p2Progress = null;
    this.ghostPlayer.dispose(this.scene);
    this.ghostRecorder.reset();
    this.replayRecorder.reset();
    this.replayPlayer.stop();
    this.pendingFinish = null;
    this.audio.setBoatType(this.boatSpec.id as BoatEngineType);
    this.cam.scale = this.boatSpec.cameraScale;
    this.cam.setMode(this.cameraMode);
    this.funnelSmoke?.dispose();
    this.funnelSmoke = null;
    this.applyWeather();
    this.baseSeaScale = weatherWaveScale(weatherById(this.weatherId), this.difficulty.seaScale, this.difficulty.id === 'easy');
    this.waves.amplitudeScale = this.baseSeaScale;

    this.powerUps?.dispose();
    if (this.powerUps) { this.powerUps.group.removeFromParent(); this.powerUps = null; }
    if (this.mode.id === 'powerrace') {
      this.powerUps = new PowerUpSystem();
      this.powerUps.reset(makePowerRacePickups());
      this.scene.add(this.powerUps.group);
    }

    this.treasures?.dispose();
    if (this.treasures) { this.treasures.group.removeFromParent(); this.treasures = null; }
    if (this.mode.id === 'treasurehunt') {
      this.treasures = new TreasureSystem();
      this.scene.add(this.treasures.group);
    }
    const spawnY = this.waves.getHeight(SPAWN.x, SPAWN.z) + 1.0;
    this.boat = new Boat(
      this.physics, this.boatSpec, this.waves,
      new THREE.Vector3(SPAWN.x, spawnY, SPAWN.z), SPAWN.heading
    );
    this.scene.add(this.boat.model);
    const funnelTops = this.funnelTopsFor(this.boat.model, this.boatSpec.id);
    if (funnelTops) {
      this.funnelSmoke = new FunnelSmoke(funnelTops);
      this.scene.add(this.funnelSmoke.group);
    }
    this.objectives.setCourse(this.mode.objectives, this.difficulty.guidance, this.boatSpec.cameraScale);

    for (const r of this.aiRacers) r.boat.dispose();
    this.aiRacers = [];
    if (this.mode.id === 'buoyrace') {
      const baseSkill = AI_SKILL[this.difficulty.id] ?? 0.55;
      for (let i = 0; i < RACE_AI_COUNT; i++) {
        const aiX = SPAWN.x + RACE_AI_SPAWN_OFFSETS[i % RACE_AI_SPAWN_OFFSETS.length];
        const aiSpawnY = this.waves.getHeight(aiX, SPAWN.z) + 1.0;
        const aiSpec = { ...this.boatSpec, ...RACE_AI_COLORS[i % RACE_AI_COLORS.length] };
        const aiBoat = new Boat(
          this.physics, aiSpec, this.waves,
          new THREE.Vector3(aiX, aiSpawnY, SPAWN.z), SPAWN.heading
        );
        this.scene.add(aiBoat.model);
        const skill = THREE.MathUtils.clamp(baseSkill + (Math.random() - 0.5) * 0.18, 0, 1);
        this.aiRacers.push({ boat: aiBoat, ai: new AIRacer(this.mode.objectives, skill, i) });
      }
    }

    if (this.mode.id === 'buoyrace' && this.playerCount === 2) {
      const p2x = SPAWN.x + PLAYER2_SPAWN_OFFSET_X;
      const p2SpawnY = this.waves.getHeight(p2x, SPAWN.z) + 1.0;
      this.boat2 = new Boat(
        this.physics, this.boatSpec2, this.waves,
        new THREE.Vector3(p2x, p2SpawnY, SPAWN.z), SPAWN.heading
      );
      this.scene.add(this.boat2.model);
      this.cam2.scale = this.boatSpec2.cameraScale;
      this.cam2.setMode(this.cameraMode);
      this.p2Progress = new RaceProgress(this.mode.objectives);
      this.p2Progress.onAdvance = (idx, total, type) => this.onP2ObjectiveComplete(idx, total, type);
      this.prevVy2 = 0;
    }

    this.fishing?.dispose();
    this.fishing = null;
    for (const f of this.aiFishers) f.boat.dispose();
    this.aiFishers = [];
    this.playerFishCaught = 0;
    if (this.mode.id === 'fishing') {
      this.fishing = new FishingSystem();
      this.scene.add(this.fishing.group);
      const skill = AI_SKILL[this.difficulty.id] ?? 0.55;
      const driveOver = this.difficulty.id === 'easy';
      for (const dx of [AI_SPAWN_OFFSET_X, -AI_SPAWN_OFFSET_X]) {
        const aiX = SPAWN.x + dx;
        const aiSpawnY = this.waves.getHeight(aiX, SPAWN.z) + 1.0;
        const aiBoat = new Boat(
          this.physics, this.boatSpec, this.waves,
          new THREE.Vector3(aiX, aiSpawnY, SPAWN.z), SPAWN.heading
        );
        this.scene.add(aiBoat.model);
        this.aiFishers.push({ boat: aiBoat, ai: new AIFisher(skill, driveOver), caught: 0 });
      }
    }

    this.score = 0;
    this.score2 = 0;
    this.elapsed = 0;
    this.accumulator = 0;
    this.state = 'playing';
    this.tipsEnabled = this.difficulty.id === 'easy';
    const ghostKey = `bootspel/ghost/${this.mode.id}/${this.difficulty.id}/${this.boatSpec.id}`;
    this.ghostPlayer.load(ghostKey, this.scene, (boatId) => {
      return ALL_BOATS.find(b => b.id === boatId) ?? this.boatSpec;
    });
    this.ui.setSplitMode(this.playerCount === 2);
    this.ui.setSplitSwapped(this.splitSwapped);
    this.lastLayoutKey = '';
    this.ui.show('hud');
    this.touch.setPlaying(true);
    this.touch.setCatchVisible(this.mode.id === 'fishing' && this.difficulty.id !== 'easy');
    this.ui.flashMessage(this.mode.id === 'freeroam' ? t('explore') : this.mode.id === 'fishing' ? t('fishGo') : t('go'));
  }

  private onObjectiveComplete(idx: number, total: number, type: string) {
    const pos = this.boat!.position.clone();
    pos.y += 2;
    if (type === 'ring') {
      this.score += 100;
      this.audio.collect();
      this.particles.confetti(pos);
      this.ui.flashMessage(t('plus100'));
    } else if (type === 'gate') {
      this.score += 100;
      this.audio.collect();
      this.ui.flashMessage(t('gate100'));
    } else if (type === 'checkpoint') {
      this.score += 150;
      this.audio.checkpoint();
      this.ui.flashMessage(t('checkpoint', { idx, total }));
    } else if (type === 'finish') {
      this.score += 250;
      this.particles.confetti(pos);
      this.finishRun('player1');
    }
  }

  private onP2ObjectiveComplete(idx: number, total: number, type: string) {
    if (type === 'ring' || type === 'gate') {
      this.score2 += 100;
      this.audio.collect();
      this.ui.flashMessage(t('p2Plus'));
    } else if (type === 'checkpoint') {
      this.score2 += 150;
      this.audio.checkpoint();
      this.ui.flashMessage(t('p2Checkpoint', { idx, total }));
    } else if (type === 'finish') {
      this.score2 += 250;
    }
  }

  private activatePowerUp(kind: PowerUpKind) {
    this.powerUps!.activate(kind);
    this.audio.collect();
    switch (kind) {
      case 'boost':      this.ui.flashMessage(t('boost'), 1.4); break;
      case 'superboost': {
        this.ui.flashMessage(t('superboost'), 1.4);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.boat!.model.quaternion);
        this.boat!.body.applyImpulse({ x: fwd.x * 9000, y: 0, z: fwd.z * 9000 }, true);
        const pos = this.boat!.model.position.clone(); pos.y += 2;
        this.particles.confetti(pos);
        break;
      }
      case 'shield':    this.ui.flashMessage(t('shield'), 1.4); break;
      case 'calm':      this.ui.flashMessage(t('calmSea'), 1.4); break;
      case 'timebonus': this.score += 500; this.ui.flashMessage(t('timeBonus'), 1.8); break;
      case 'anchor':    this.ui.flashMessage(t('anchor'), 1.8); break;
    }
  }

  private finishRun(winner: 'player1' | 'player2' | 'ai' = 'player1') {
    if (this.state === 'replay' || this.state === 'results') return;
    this.audio.stopEngine();
    this.pendingFinish = () => this.showFinishResults(winner);
    const snap = this.replayRecorder.snapshot();
    if (snap.length >= 14 && this.boat) {
      this.state = 'replay';
      this.replayPlayer.start(snap);
      this.ui.flashMessage(t('replay'), 2.2);
      this.touch.setPlaying(false);
    } else {
      this.pendingFinish();
      this.pendingFinish = null;
    }
  }

  private showFinishResults(winner: 'player1' | 'player2' | 'ai') {
    const par = this.mode.parTime * this.difficulty.parTimeScale;
    const bonus = Math.max(0, Math.round((par - this.elapsed) * 10));
    this.score = Math.max(0, this.score + bonus) * this.difficulty.scoreMultiplier;
    this.state = 'results';
    this.touch.setPlaying(false);
    const playerWon = winner !== 'ai';
    if (this.mode.id === 'buoyrace') {
      if (playerWon) this.audio.fanfare(); else this.audio.capsize();
      const title = this.playerCount === 2
        ? winner === 'player1' ? t('p1Wins') : winner === 'player2' ? t('p2Wins') : t('aiWon')
        : playerWon ? t('youBeatAi') : t('aiWon');
      this.ui.showResults(
        this.mode, this.difficulty, this.boatSpec, this.score, this.elapsed * 1000, this.playerCount === 1,
        title,
      );
    } else if (this.mode.id === 'fishing') {
      if (playerWon) this.audio.fanfare(); else this.audio.capsize();
      this.ui.showResults(
        this.mode, this.difficulty, this.boatSpec, this.score, this.elapsed * 1000, true,
        playerWon ? t('bestAngler') : t('aiOutfished'),
      );
    } else {
      this.audio.fanfare();
      this.ui.showResults(this.mode, this.difficulty, this.boatSpec, this.score, this.elapsed * 1000, true);
    }
  }

  private endToMenu() {
    this.boat?.dispose();
    this.boat = null;
    this.boat2?.dispose();
    this.boat2 = null;
    this.p2Progress = null;
    this.playerCount = 1;
    this.boatPickStage = 1;
    this.splitSwapped = false;
    this.ui.setSplitMode(false);
    this.ui.setSplitSwapped(false);
    for (const r of this.aiRacers) r.boat.dispose();
    this.aiRacers = [];
    this.fishing?.dispose();
    this.fishing = null;
    for (const f of this.aiFishers) f.boat.dispose();
    this.aiFishers = [];
    this.ghostPlayer.dispose(this.scene);
    this.objectives.clear();
    this.audio.stopEngine();
    this.waves.amplitudeScale = this.baseSeaScale;
    this.powerUps?.dispose();
    if (this.powerUps) { this.powerUps.group.removeFromParent(); this.powerUps = null; }
    this.treasures?.dispose();
    if (this.treasures) { this.treasures.group.removeFromParent(); this.treasures = null; }
    this.funnelSmoke?.dispose();
    this.funnelSmoke = null;
    this.replayPlayer.stop();
    this.pendingFinish = null;
    this.ui.setTip(null);
    this.ui.setCompass(null);
    this.touch.setPlaying(false);
    this.setState('title');
  }

  private update(dt: number) {
    const wantKeyboardOnly = this.playerCount === 2 && (this.state === 'playing' || this.state === 'replay');
    if (wantKeyboardOnly !== this.p1RestrictedToKeyboard) {
      this.p1RestrictedToKeyboard = wantKeyboardOnly;
      this.input.setSource(wantKeyboardOnly ? 'keyboard' : 'auto');
    }
    this.input.update(dt);
    if (this.playerCount === 2) this.input2.update(dt);
    Input.endFrame();
    const s = this.input.state;
    const pausePressed = s.pause || (this.playerCount === 2 && this.input2.state.pause);

    if (this.state === 'playing') {
      if (pausePressed) {
        this.state = 'paused';
        this.ui.setPauseSwapVisible(this.playerCount === 2);
        this.ui.show('pause');
        this.touch.setPlaying(false);
        this.audio.stopEngine();
      } else {
        this.updatePlaying(dt, s);
      }
    } else if (this.state === 'replay') {
      this.updateReplay(dt, s);
    } else {
      this.ui.handleInput(s);
      if (this.state === 'paused' && pausePressed) {
        this.state = 'playing';
        this.ui.show('hud');
        this.touch.setPlaying(true);
      }
      this.menuTime += dt;
      if (this.state !== 'paused' && this.state !== 'results') {
        this.waves.update(dt);
        this.cam.cinematic(this.menuTime, new THREE.Vector3(40, 0, 100));
      }
      this.world.update(dt);
    }

    this.particles.update(dt);
    this.rain.update(dt, this.cam.camera);
    if (this.gfx) this.gfx.update(dt, this.cam.camera, this.boat, this.boat2);
    else this.ocean.update(this.cam.camera);

    const focus = this.boat && this.boat2
      ? this.boat.model.position.clone().add(this.boat2.model.position).multiplyScalar(0.5)
      : this.boat ? this.boat.model.position : new THREE.Vector3(40, 0, 100);
    this.sunLight.position.copy(focus).addScaledVector(this.sun, 350);
    this.sunLight.target.position.copy(focus);

    this.ensureViewports();
    this.renderFrame();
  }

  private updateReplay(dt: number, s: InputState) {
    if (s.confirm || s.pause || s.back) {
      this.replayPlayer.stop();
    } else {
      this.replayPlayer.advance(dt);
    }
    this.waves.update(dt);
    this.world.update(dt);
    if (this.boat) {
      this.boat.model.position.copy(this.replayPlayer.position);
      this.boat.model.quaternion.copy(this.replayPlayer.quaternion);
      const heading = headingFromQuat(this.replayPlayer.quaternion);
      this.cam.updateFromPose(dt, this.replayPlayer.position, heading, 20, 0, 0);
    }
    if (!this.replayPlayer.active && this.pendingFinish) {
      const done = this.pendingFinish;
      this.pendingFinish = null;
      done();
    }
  }

  private ensureViewports() {
    const W = innerWidth, H = innerHeight;
    const split = this.playerCount === 2 && (this.state === 'playing' || this.state === 'paused') && !!this.boat2;
    const key = `${split}|${this.splitSwapped}|${W}|${H}`;
    if (key === this.lastLayoutKey) return;
    this.lastLayoutKey = key;
    if (split) {
      const halfW = Math.round(W / 2), rightW = W - halfW;
      const [leftCam, rightCam] = this.splitSwapped ? [this.cam2, this.cam] : [this.cam, this.cam2];
      const [leftPost, rightPost] = this.splitSwapped ? [this.post2, this.post] : [this.post, this.post2];
      leftCam.resize(halfW / H);
      leftPost.resize(halfW, H);
      rightCam.resize(rightW / H);
      rightPost.resize(rightW, H);
    } else {
      this.cam.resize(W / H);
      this.post.resize(W, H);
    }
  }

  private renderFrame() {
    const split = this.playerCount === 2 && this.state === 'playing' && !!this.boat2;
    const W = innerWidth, H = innerHeight;
    if (!split) {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, W, H);
      this.post.render();
      return;
    }
    const halfW = Math.round(W / 2);
    const [leftPost, rightPost] = this.splitSwapped ? [this.post2, this.post] : [this.post, this.post2];
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, halfW, H);
    this.renderer.setScissor(0, 0, halfW, H);
    leftPost.render();
    this.renderer.setViewport(halfW, 0, W - halfW, H);
    this.renderer.setScissor(halfW, 0, W - halfW, H);
    rightPost.render();
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, W, H);
  }

  private nearbyFor(self: Boat): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    if (this.boat && this.boat !== self) out.push({ x: this.boat.position.x, z: this.boat.position.z });
    if (this.boat2 && this.boat2 !== self) out.push({ x: this.boat2.position.x, z: this.boat2.position.z });
    for (const r of this.aiRacers) {
      if (r.boat !== self) out.push({ x: r.boat.position.x, z: r.boat.position.z });
    }
    return out;
  }

  private updatePlaying(dt: number, s: InputState) {
    const boat = this.boat!;
    const boat2 = this.boat2;
    const s2 = this.input2.state;
    this.elapsed += dt;

    if (s.cycleCam) {
      this.cameraMode = this.cam.cycle();
      this.cam2.setMode(this.cameraMode);
      this.ui.rememberCamera(this.cameraMode);
      patchSettings({ camera: this.cameraMode });
    }

    if (this.powerUps) {
      const kind = this.powerUps.checkCollection(boat.model.position);
      if (kind !== null) this.activatePowerUp(kind);
      this.powerUps.update(dt, this.waves);
      this.waves.amplitudeScale = this.powerUps.getSeaScale(this.baseSeaScale);
    }

    const assists = this.powerUps?.getAssists(this.difficulty.assists) ?? this.difficulty.assists;
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= STEP && steps < 5) {
      boat.beforeStep();
      boat.applyForces(STEP, { throttle: s.throttle, steer: s.steer }, assists);
      if (boat2) {
        boat2.beforeStep();
        boat2.applyForces(STEP, { throttle: s2.throttle, steer: s2.steer }, assists);
      }
      for (const r of this.aiRacers) {
        r.boat.beforeStep();
        const aiPos = r.boat.position;
        const aiInput = r.ai.drive(aiPos.x, aiPos.z, r.boat.heading(), this.nearbyFor(r.boat));
        r.boat.applyForces(STEP, aiInput, aiAssists(assists));
      }
      if (this.fishing) {
        for (const f of this.aiFishers) {
          f.boat.beforeStep();
          const p = f.boat.position;
          const input = f.ai.drive(p.x, p.z, f.boat.heading(), this.fishing);
          f.boat.applyForces(STEP, input, aiAssists(assists));
        }
      }
      this.physics.step();
      this.waves.update(STEP);
      this.accumulator -= STEP;
      steps++;
    }
    boat.syncVisual(this.accumulator / STEP);
    boat2?.syncVisual(this.accumulator / STEP);
    for (const r of this.aiRacers) r.boat.syncVisual(this.accumulator / STEP);
    for (const f of this.aiFishers) f.boat.syncVisual(this.accumulator / STEP);
    this.ghostRecorder.tick(dt, boat.model.position, boat.model.quaternion);
    this.replayRecorder.tick(dt, boat.model.position, boat.model.quaternion);
    this.ghostPlayer.advance(dt);

    this.cam.update(dt, boat, s.camX, s.camY);
    if (boat2) this.cam2.update(dt, boat2, s2.camX, s2.camY);
    this.funnelSmoke?.update(dt, boat.model);
    this.world.update(dt);
    if (boat2 && this.p2Progress) this.p2Progress.update(boat2.model.position.x, boat2.model.position.z);
    this.objectives.update(dt, boat.model.position, boat2 && this.p2Progress
      ? { pos: boat2.model.position, index: this.p2Progress.waypointIdx }
      : null);

    if (this.state === 'playing' && this.aiRacers.some(r => r.ai.finished)) this.finishRun('ai');
    else if (this.state === 'playing' && this.p2Progress?.finished) this.finishRun('player2');

    if (this.fishing) {
      const easyFish = this.difficulty.id === 'easy';
      const caughtNow = easyFish
        ? this.fishing.checkCatch(boat.model.position)
        : this.fishing.tryHaul(boat.model.position, boat.speedKmh, s.catchHeld);
      if (caughtNow) {
        this.playerFishCaught++;
        this.score += 50;
        this.audio.collect();
        const pos = boat.model.position.clone(); pos.y += 2;
        this.particles.confetti(pos);
        this.ui.flashMessage(t('caught', { n: this.playerFishCaught }));
      }
      for (const f of this.aiFishers) {
        const aiCaught = easyFish
          ? this.fishing.checkCatch(f.boat.model.position)
          : this.fishing.tryHaul(f.boat.model.position, f.boat.speedKmh, f.ai.catching);
        if (aiCaught) f.caught++;
      }
      this.fishing.update(dt, this.waves);
      if (this.state === 'playing' && this.mode.durationSec && this.elapsed >= this.mode.durationSec) {
        const bestAi = Math.max(0, ...this.aiFishers.map(f => f.caught));
        this.finishRun(this.playerFishCaught >= bestAi ? 'player1' : 'ai');
      }
    }

    if (boat.isCapsized) {
      this.audio.capsize();
      this.score = Math.max(0, this.score - 150);
      this.ui.flashMessage(t('capsized'));
      const p = boat.position;
      boat.reset(new THREE.Vector3(p.x, this.waves.getHeight(p.x, p.z) + 1.0, p.z), boat.heading());
    }
    if (s.reset) {
      const spawnY = this.waves.getHeight(SPAWN.x, SPAWN.z) + 1.0;
      boat.reset(new THREE.Vector3(SPAWN.x, spawnY, SPAWN.z), SPAWN.heading);
      if (this.mode.id !== 'freeroam') {
        this.score = Math.max(0, this.score - 50);
        this.ui.flashMessage(t('reset'));
      }
    }
    if (s.horn) { if (this.boatSpec.id === 'duckboat') this.audio.quack(); else this.audio.horn(); }

    if (boat2) {
      if (boat2.isCapsized) {
        this.audio.capsize();
        this.score2 = Math.max(0, this.score2 - 150);
        this.ui.flashMessage(t('p2Capsized'));
        const p = boat2.position;
        boat2.reset(new THREE.Vector3(p.x, this.waves.getHeight(p.x, p.z) + 1.0, p.z), boat2.heading());
      }
      if (s2.reset) {
        const p2x = SPAWN.x + PLAYER2_SPAWN_OFFSET_X;
        const spawnY = this.waves.getHeight(p2x, SPAWN.z) + 1.0;
        boat2.reset(new THREE.Vector3(p2x, spawnY, SPAWN.z), SPAWN.heading);
        this.score2 = Math.max(0, this.score2 - 50);
        this.ui.flashMessage(t('p2Reset'));
      }
      if (s2.horn) { if (this.boatSpec2.id === 'duckboat') this.audio.quack(); else this.audio.horn(); }
    }

    this.spawnWake(boat, dt);
    const vy = boat.body.linvel().y;
    if (this.prevVy - vy > 4.5 && boat.wetness > 0.3) this.audio.splash();
    this.prevVy = vy;
    if (boat2) {
      this.spawnWake(boat2, dt);
      const vy2 = boat2.body.linvel().y;
      if (this.prevVy2 - vy2 > 4.5 && boat2.wetness > 0.3) this.audio.splash();
      this.prevVy2 = vy2;
    }

    const rpm = Math.min(Math.abs(s.throttle) * 0.7 + boat.speedKmh / this.boatSpec.maxSpeedKmh * 0.3, 1);
    this.audio.setEngine(rpm, Math.min(boat.speedKmh / this.boatSpec.maxSpeedKmh, 1), dt);

    if (this.treasures) {
      if (this.treasures.checkCollection(boat.model.position)) {
        this.score += 500;
        this.audio.collect();
        const pos = boat.model.position.clone(); pos.y += 2;
        this.particles.confetti(pos);
        this.ui.flashMessage(t('treasureFound', { n: this.treasures.collected, total: this.treasures.total }));
        if (this.treasures.collected >= this.treasures.total) this.finishRun();
      }
      this.treasures.update(dt, this.waves, boat.model.position.x, boat.model.position.z);
    }

    const objText = this.mode.id === 'freeroam'
      ? t('freeRoamObj')
      : this.mode.id === 'treasurehunt'
        ? t('treasuresObj', { n: this.treasures?.collected ?? 0, total: this.treasures?.total ?? 12 })
        : this.mode.id === 'fishing'
          ? t('fishingObj', {
              caught: this.playerFishCaught,
              left: this.fishing?.remaining ?? 0,
              sec: Math.max(0, Math.ceil((this.mode.durationSec ?? 0) - this.elapsed)),
            })
          : this.objectives.done
            ? t('finishedObj')
            : t('raceObj', { emoji: this.mode.emoji, cur: this.objectives.current + 1, total: this.objectives.total })
            + (this.aiRacers.length
                ? t('raceLead', { n: Math.max(...this.aiRacers.map(r => r.ai.progress.current)), total: this.mode.objectives.length })
                : '');

    let posText = '—';
    if (this.aiRacers.length || this.mode.objectives.length) {
      const rank = this.soloRank(boat);
      posText = t('posOf', { rank: rank.rank, total: rank.total });
    } else if (this.mode.id === 'fishing') {
      const ranked = [this.playerFishCaught, ...this.aiFishers.map((f) => f.caught)].sort((a, b) => b - a);
      posText = t('posOf', { rank: ranked.indexOf(this.playerFishCaught) + 1, total: ranked.length });
    } else if (this.treasures) {
      posText = `${this.treasures.collected}/${this.treasures.total}`;
    }

    this.ui.updateHud(boat.speedKmh, this.elapsed * 1000, this.score, objText, posText);
    this.updateTips(boat, s);
    this.updateTreasureCue(boat);
    if (boat2) this.ui.updateHud2(boat2.speedKmh);
    this.ui.showPowerup(this.powerUps?.effect ?? null);
    const miniDots = this.treasures
      ? this.treasures.miniDotsNear(boat.model.position.x, boat.model.position.z)
      : this.fishing
        ? this.fishing.miniDots()
        : this.objectives.objectives.map((o, i) => ({
            x: o.def.x, z: o.def.z, done: o.done, current: i === this.objectives.current,
          }));
    const aiMarkers = this.aiRacers.length
      ? this.aiRacers.map(r => ({ x: r.boat.model.position.x, z: r.boat.model.position.z }))
      : this.aiFishers.map(f => ({ x: f.boat.model.position.x, z: f.boat.model.position.z }));
    this.ui.drawMinimap(boat.model.position.x, boat.model.position.z, boat.heading(), miniDots, aiMarkers);
    if (boat2 && this.p2Progress) {
      const p2Idx = this.p2Progress.waypointIdx;
      const miniDots2 = this.mode.objectives.map((o, i) => ({
        x: o.x, z: o.z, done: i < p2Idx, current: i === p2Idx,
      }));
      this.ui.drawMinimap2(boat2.model.position.x, boat2.model.position.z, boat2.heading(), miniDots2, aiMarkers);

      const { p1Rank, p2Rank, total } = this.liveStandings(boat, boat2);
      this.ui.updateSplitStanding(
        `${rankLabel(p1Rank)}/${total} · ${this.score} pts`,
        `${rankLabel(p2Rank)}/${total} · ${this.score2} pts`,
      );
    }
  }

  private updateTips(boat: Boat, s: InputState) {
    if (!this.tipsEnabled) {
      if (this.fishing && this.difficulty.id !== 'easy' && this.fishing.nearFish(boat.model.position)) {
        this.ui.setTip(boat.speedKmh > 16 ? t('fishingSlow') : t('tipFish'));
      } else {
        this.ui.setTip(null);
      }
      return;
    }
    if (this.elapsed < 6 && Math.abs(s.throttle) < 0.1 && boat.speedKmh < 4) this.ui.setTip(t('tipThrottle'));
    else if (this.elapsed < 12 && this.objectives.currentTarget()) this.ui.setTip(t('tipSteer'));
    else if (this.mode.id === 'treasurehunt') this.ui.setTip(t('tipTreasure'));
    else if (this.mode.id === 'fishing') this.ui.setTip(this.difficulty.id === 'easy' ? t('fishGo') : t('tipFish'));
    else if (this.elapsed < 18) this.ui.setTip(t('tipCamera'));
    else this.ui.setTip(null);
  }

  private updateTreasureCue(boat: Boat) {
    if (!this.treasures) { this.ui.setCompass(null); return; }
    const n = this.treasures.nearest(boat.model.position.x, boat.model.position.z);
    if (!n) { this.ui.setCompass(null); return; }
    const dir = compassDir(boat.model.position.x, boat.model.position.z, n.x, n.z);
    this.ui.setCompass(t('treasureCue', { dist: Math.round(n.dist), dir }), this.treasures.heat(boat.model.position.x, boat.model.position.z));
  }

  private soloRank(boat: Boat): { rank: number; total: number } {
    const distToWaypoint = (pos: THREE.Vector3, idx: number) => {
      const wp = this.mode.objectives[idx];
      return wp ? Math.hypot(pos.x - wp.x, pos.z - wp.z) : 0;
    };
    const entries: { me: boolean; idx: number; dist: number }[] = [
      { me: true, idx: this.objectives.current, dist: distToWaypoint(boat.model.position, this.objectives.current) },
    ];
    for (const r of this.aiRacers) {
      entries.push({ me: false, idx: r.ai.waypointIdx, dist: distToWaypoint(r.boat.model.position, r.ai.waypointIdx) });
    }
    entries.sort((a, b) => b.idx - a.idx || a.dist - b.dist);
    return { rank: entries.findIndex((e) => e.me) + 1, total: entries.length };
  }

  private liveStandings(boat: Boat, boat2: Boat): { p1Rank: number; p2Rank: number; total: number } {
    const entries: { key: 'p1' | 'p2' | 'ai'; idx: number; dist: number }[] = [];
    const distToWaypoint = (pos: THREE.Vector3, idx: number) => {
      const wp = this.mode.objectives[idx];
      return wp ? Math.hypot(pos.x - wp.x, pos.z - wp.z) : 0;
    };
    entries.push({ key: 'p1', idx: this.objectives.current, dist: distToWaypoint(boat.model.position, this.objectives.current) });
    entries.push({ key: 'p2', idx: this.p2Progress!.waypointIdx, dist: distToWaypoint(boat2.model.position, this.p2Progress!.waypointIdx) });
    for (const r of this.aiRacers) {
      entries.push({ key: 'ai', idx: r.ai.waypointIdx, dist: distToWaypoint(r.boat.model.position, r.ai.waypointIdx) });
    }
    entries.sort((a, b) => b.idx - a.idx || a.dist - b.dist);
    return {
      p1Rank: entries.findIndex((e) => e.key === 'p1') + 1,
      p2Rank: entries.findIndex((e) => e.key === 'p2') + 1,
      total: entries.length,
    };
  }

  private spawnWake(boat: Boat, dt: number) {
    void dt;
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
