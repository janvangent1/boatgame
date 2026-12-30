import type { Lang } from '../i18n';
import type { WeatherId } from './Weather';
import type { CameraMode } from '../core/ChaseCamera';

export interface GameSettings {
  language: Lang;
  difficulty: 'easy' | 'normal' | 'realistic';
  weather: WeatherId;
  camera: CameraMode;
}

const KEY = 'bootspel/settings';

const DEFAULTS: GameSettings = {
  language: 'en',
  difficulty: 'easy',
  weather: 'breeze',
  camera: 'chase',
};

function isLang(v: unknown): v is Lang {
  return v === 'en' || v === 'nl' || v === 'fr';
}
function isDiff(v: unknown): v is GameSettings['difficulty'] {
  return v === 'easy' || v === 'normal' || v === 'realistic';
}
function isWeather(v: unknown): v is WeatherId {
  return v === 'calm' || v === 'breeze' || v === 'rain' || v === 'dusk';
}
function isCam(v: unknown): v is CameraMode {
  return v === 'chase' || v === 'far' || v === 'lookback';
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<GameSettings>;
    return {
      language: isLang(p.language) ? p.language : DEFAULTS.language,
      difficulty: isDiff(p.difficulty) ? p.difficulty : DEFAULTS.difficulty,
      weather: isWeather(p.weather) ? p.weather : DEFAULTS.weather,
      camera: isCam(p.camera) ? p.camera : DEFAULTS.camera,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: GameSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* storage full / private mode */ }
}

export function patchSettings(partial: Partial<GameSettings>): GameSettings {
  const next = { ...loadSettings(), ...partial };
  saveSettings(next);
  return next;
}
