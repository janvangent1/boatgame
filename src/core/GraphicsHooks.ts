import type * as THREE from 'three';
import type { WeatherDef } from '../game/Weather';

/**
 * Named integration points for the graphics/quality agent.
 * If those modules are absent, every call is a no-op and WebGL keeps working.
 *
 * Expected optional modules (do not create them from gameplay):
 *   src/render/Quality.ts   — applyQuality(renderer, scene, preset?)
 *   src/render/WeatherLook.ts — applyWeatherLook(scene, weather)
 *   src/fx/Rain.ts          — optional rain override
 */

export interface GraphicsQualityApi {
  applyQuality?: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, preset?: string) => void;
  setQuality?: (preset: string) => void;
}

export interface WeatherLookApi {
  applyWeatherLook?: (scene: THREE.Scene, weather: WeatherDef) => void;
}

async function tryImport<T>(path: string): Promise<T | null> {
  try {
    return await import(/* @vite-ignore */ path) as T;
  } catch {
    return null;
  }
}

/** Call once after the renderer exists. Safe if graphics files are missing. */
export async function tryInitGraphicsQuality(
  _renderer: THREE.WebGLRenderer,
  _scene: THREE.Scene,
): Promise<void> {
  // quality.ts is already driven by createGraphics(). A Windows path lookup of
  // Quality.ts resolves to that same file, whose applyQuality() needs the post
  // stack rather than the scene, so this hook stays a no-op.
}

/** Call whenever weather changes. Graphics may replace fog/light; gameplay still sets a baseline. */
export async function tryApplyWeatherLook(scene: THREE.Scene, weather: WeatherDef): Promise<void> {
  const look = await tryImport<WeatherLookApi>('../render/WeatherLook.ts')
    ?? await tryImport<WeatherLookApi>('../render/WeatherLook');
  look?.applyWeatherLook?.(scene, weather);
}

/**
 * Optional GLB boat preload. BoatModels.ts is owned by the blender agent and
 * may not exist in this worktree — skip quietly if the import fails.
 */
export async function tryPreloadBoatModels(): Promise<void> {
  try {
    const spec = '../boats/BoatModels';
    const mod = await import(/* @vite-ignore */ spec) as {
      preload?: () => Promise<void> | void;
      preloadBoatModels?: () => Promise<void> | void;
      preloadAll?: () => Promise<void> | void;
    };
    const fn = mod.preloadBoatModels ?? mod.preload ?? mod.preloadAll;
    if (fn) await fn();
  } catch {
    /* BoatModels.ts not in this worktree yet */
  }
}
