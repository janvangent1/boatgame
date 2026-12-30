import * as THREE from 'three';

/**
 * Adaptive graphics ladder, levels 0 (best) .. 5 (lightest).
 * Inspired by the hockey game's auto quality, kept simpler for this boat game.
 *
 *   0  full: bloom, FXAA, 2048 shadows, pixel ratio up to 2
 *   1  no bloom, 2048 shadows
 *   2  1024 shadows, pixel ratio up to 1.5
 *   3  shadows off, ocean grid coarser, FXAA on
 *   4  FXAA off, resolution ~85%
 *   5  resolution ~65%, cheapest ocean
 */

export const MIN_QUALITY = 0;
export const MAX_QUALITY = 5;
export const STORAGE_KEY = 'bootspel.quality';

export interface QualityPreset {
  maxPixelRatio: number;
  pixelScale: number;
  shadows: boolean;
  shadowMap: number;
  bloom: boolean;
  bloomStrength: number;
  fxaa: boolean;
  oceanSegments: number;
  envLight: boolean;
}

export const QUALITY_PRESETS: readonly QualityPreset[] = [
  { maxPixelRatio: 2.00, pixelScale: 1.00, shadows: true,  shadowMap: 2048, bloom: true,  bloomStrength: 0.22, fxaa: true,  oceanSegments: 360, envLight: true },
  { maxPixelRatio: 1.75, pixelScale: 1.00, shadows: true,  shadowMap: 2048, bloom: false, bloomStrength: 0.00, fxaa: true,  oceanSegments: 320, envLight: true },
  { maxPixelRatio: 1.50, pixelScale: 1.00, shadows: true,  shadowMap: 1024, bloom: false, bloomStrength: 0.00, fxaa: true,  oceanSegments: 280, envLight: true },
  { maxPixelRatio: 1.25, pixelScale: 1.00, shadows: false, shadowMap: 512,  bloom: false, bloomStrength: 0.00, fxaa: true,  oceanSegments: 220, envLight: false },
  { maxPixelRatio: 1.00, pixelScale: 0.85, shadows: false, shadowMap: 512,  bloom: false, bloomStrength: 0.00, fxaa: false, oceanSegments: 180, envLight: false },
  { maxPixelRatio: 1.00, pixelScale: 0.65, shadows: false, shadowMap: 512,  bloom: false, bloomStrength: 0.00, fxaa: false, oceanSegments: 140, envLight: false },
];

export interface QualityPost {
  setQuality(level: number): void;
}

export interface QualityOcean {
  setQuality(level: number): void;
}

const WINDOW = 90;
const SLOW_MS = 23.5;
const FAST_MS = 17.4;
const FAST_WINDOWS = 6;
const SETTLE_MS = 1800;

let currentLevel = MIN_QUALITY;
let locked = false;

export function clampQuality(level: number): number {
  return Math.max(MIN_QUALITY, Math.min(MAX_QUALITY, Math.round(level)));
}

export function getQualityLevel(): number {
  return currentLevel;
}

export function isQualityLocked(): boolean {
  return locked;
}

export function presetFor(level: number): QualityPreset {
  return QUALITY_PRESETS[clampQuality(level)];
}

export function readQualityLock(search = typeof location === 'undefined' ? '' : location.search): number | null {
  const raw = new URLSearchParams(search).get('quality');
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? clampQuality(n) : null;
}

export function loadQuality(): number {
  const forced = readQualityLock();
  if (forced !== null) {
    locked = true;
    currentLevel = forced;
    return currentLevel;
  }
  locked = false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const n = Number(saved);
      if (Number.isFinite(n)) {
        currentLevel = clampQuality(n);
        return currentLevel;
      }
    }
  } catch {
    /* private mode */
  }
  currentLevel = 1;
  return currentLevel;
}

export function saveQuality(level: number): void {
  currentLevel = clampQuality(level);
  if (locked) return;
  try {
    localStorage.setItem(STORAGE_KEY, String(currentLevel));
  } catch {
    /* private mode */
  }
}

export function setQualityLevel(level: number, persist = true): number {
  currentLevel = clampQuality(level);
  if (persist) saveQuality(currentLevel);
  return currentLevel;
}

/**
 * Apply a quality level to the renderer, post stack, ocean and sun shadows.
 * Game.ts (or Graphics) should call this after construction and whenever the level changes.
 */
export function applyQuality(
  renderer: THREE.WebGLRenderer,
  post: QualityPost | null,
  ocean: QualityOcean | null,
  sunLight: THREE.DirectionalLight | null,
  level = getQualityLevel(),
): void {
  const q = presetFor(level);
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  renderer.setPixelRatio(Math.min(dpr, q.maxPixelRatio) * q.pixelScale);
  if (typeof innerWidth === 'number') renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = q.shadows;
  if (sunLight) {
    sunLight.castShadow = q.shadows;
    if (sunLight.shadow.mapSize.x !== q.shadowMap) {
      sunLight.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
  }
  post?.setQuality(clampQuality(level));
  ocean?.setQuality(clampQuality(level));
}

/** Measures frame times and steps the ladder down when slow, up when smooth. */
export class QualityController {
  level: number;
  readonly locked: boolean;
  private frames = 0;
  private times = new Float32Array(WINDOW);
  private sorted = new Float32Array(WINDOW);
  private fastWindows = 0;
  private settleUntil = 0;
  private lastNow = 0;

  constructor(
    private apply: (level: number) => void,
    now = typeof performance === 'undefined' ? 0 : performance.now(),
  ) {
    this.level = loadQuality();
    this.locked = isQualityLocked();
    this.settleUntil = now + 2500;
    this.apply(this.level);
  }

  setLevel(level: number, persist = true): void {
    this.level = setQualityLevel(level, persist);
    this.fastWindows = 0;
    this.frames = 0;
    this.settleUntil = (typeof performance === 'undefined' ? 0 : performance.now()) + SETTLE_MS;
    this.apply(this.level);
  }

  /** Call once per drawn frame. `dt` is seconds. */
  sample(dt: number, now = typeof performance === 'undefined' ? 0 : performance.now()): void {
    if (this.locked) return;
    if (now < this.settleUntil) {
      this.lastNow = now;
      return;
    }
    const ms = Math.min(Math.max(dt * 1000, 0), 100);
    this.times[this.frames++] = ms;
    this.lastNow = now;
    if (this.frames < WINDOW) return;
    this.frames = 0;

    this.sorted.set(this.times);
    this.sorted.sort();
    const keep = WINDOW - Math.round(WINDOW * 0.05);
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += this.sorted[i];
    const avg = sum / keep;

    if (avg > SLOW_MS) {
      this.fastWindows = 0;
      if (this.level < MAX_QUALITY) this.setLevel(this.level + 1);
      return;
    }
    if (avg < FAST_MS) {
      this.fastWindows++;
      if (this.fastWindows >= FAST_WINDOWS && this.level > MIN_QUALITY) {
        this.fastWindows = 0;
        this.setLevel(this.level - 1);
      }
      return;
    }
    this.fastWindows = 0;
  }
}
