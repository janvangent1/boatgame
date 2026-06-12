import { DriveAssists } from '../boats/Boat';

export interface Difficulty {
  id: 'easy' | 'normal' | 'realistic';
  name: string;
  emoji: string;
  description: string;
  /** sea-state multiplier for the wave field */
  seaScale: number;
  assists: DriveAssists;
  /** show the big guide arrow + light beam on the next objective */
  guidance: boolean;
  scoreMultiplier: number;
  /** par times get stretched on easy */
  parTimeScale: number;
}

export const DIFFICULTIES: Difficulty[] = [
  {
    id: 'easy',
    name: 'Easy',
    emoji: '🐣',
    description: 'Calm water, gentle boats, a big arrow shows the way. Perfect for young captains!',
    seaScale: 0.35,
    assists: { speedScale: 0.55, autoStraighten: true, antiCapsize: true },
    guidance: true,
    scoreMultiplier: 1,
    parTimeScale: 1.8,
  },
  {
    id: 'normal',
    name: 'Normal',
    emoji: '⛵',
    description: 'Proper waves and full speed. Light steering help.',
    seaScale: 1.0,
    assists: { speedScale: 1.0, autoStraighten: true, antiCapsize: false },
    guidance: true,
    scoreMultiplier: 2,
    parTimeScale: 1.0,
  },
  {
    id: 'realistic',
    name: 'Realistic',
    emoji: '🌊',
    description: 'Rough seas, raw physics — you CAN capsize. No guidance. For real skippers.',
    seaScale: 1.7,
    assists: { speedScale: 1.0, autoStraighten: false, antiCapsize: false },
    guidance: false,
    scoreMultiplier: 3,
    parTimeScale: 0.9,
  },
];
