export type WeatherId = 'calm' | 'breeze' | 'rain' | 'dusk';

export interface WeatherDef {
  id: WeatherId;
  emoji: string;
  /** multiplied with difficulty.seaScale */
  waveMul: number;
  sunIntensity: number;
  sunColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fillIntensity: number;
  exposure: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  rain: number;
  turbidity: number;
  rayleigh: number;
  /** sun elevation degrees above horizon */
  sunElev: number;
  sunAzimuth: number;
}

export const WEATHERS: WeatherDef[] = [
  {
    id: 'calm', emoji: '☀️',
    waveMul: 0.55, sunIntensity: 3.1, sunColor: 0xfff4e4,
    hemiSky: 0x8fb7d4, hemiGround: 0x2a4a42, hemiIntensity: 0.72,
    fillIntensity: 0.38, exposure: 0.62,
    fogColor: 0x7ea0b8, fogNear: 560, fogFar: 3400, rain: 0,
    turbidity: 1.5, rayleigh: 2.4, sunElev: 42, sunAzimuth: 155,
  },
  {
    id: 'breeze', emoji: '🌤️',
    waveMul: 1.0, sunIntensity: 2.9, sunColor: 0xfff1d8,
    hemiSky: 0x7eabc8, hemiGround: 0x243f3a, hemiIntensity: 0.68,
    fillIntensity: 0.34, exposure: 0.68,
    fogColor: 0x7396ad, fogNear: 420, fogFar: 2800, rain: 0,
    turbidity: 2.1, rayleigh: 1.6, sunElev: 34, sunAzimuth: 155,
  },
  {
    id: 'rain', emoji: '🌧️',
    waveMul: 1.35, sunIntensity: 1.35, sunColor: 0xc5d0dc,
    hemiSky: 0x8aa0b4, hemiGround: 0x1a3a4a, hemiIntensity: 0.7,
    fillIntensity: 0.4, exposure: 0.68,
    fogColor: 0x6d7f8e, fogNear: 90, fogFar: 780, rain: 1,
    turbidity: 12, rayleigh: 0.6, sunElev: 28, sunAzimuth: 170,
  },
  {
    id: 'dusk', emoji: '🌅',
    waveMul: 0.9, sunIntensity: 2.1, sunColor: 0xff9a4a,
    hemiSky: 0xffb07a, hemiGround: 0x1a3048, hemiIntensity: 0.55,
    fillIntensity: 0.28, exposure: 0.74,
    fogColor: 0xc47a58, fogNear: 160, fogFar: 1400, rain: 0,
    turbidity: 8.5, rayleigh: 3.4, sunElev: 8, sunAzimuth: 250,
  },
];

export function weatherById(id: string): WeatherDef {
  return WEATHERS.find((w) => w.id === id) ?? WEATHERS[1];
}

/** Easy stays calmer even if the player picks rain or dusk. */
export function weatherWaveScale(weather: WeatherDef, difficultySea: number, easy: boolean): number {
  const mul = easy ? Math.min(weather.waveMul, 0.7) : weather.waveMul;
  const cap = easy ? 0.42 : 2.4;
  return Math.min(cap, difficultySea * mul);
}
