import { riverPoint } from '../world/Terrain';

export type ObjectiveType = 'ring' | 'gate' | 'checkpoint' | 'finish';

export interface ObjectiveDef {
  type: ObjectiveType;
  x: number;
  z: number;
  radius: number;
  /** travel heading in radians (gates orient across it) */
  heading: number;
}

export interface GameMode {
  id: string;
  name: string;
  emoji: string;
  description: string;
  /** par time in seconds (before difficulty scaling) */
  parTime: number;
  objectives: ObjectiveDef[];
  /** hard timer in seconds — the round ends here regardless of objectives (e.g. Fishing Derby) */
  durationSec?: number;
  /** restricts the boat-select screen to a single boat id and skips it (e.g. Fishing Derby) */
  fixedBoatId?: string;
}

/** boat spawn next to the coast dock, facing the open sea (south) */
export const SPAWN = { x: 40, z: 165, heading: Math.PI }; // heading π = towards -z? see note below

// NOTE on heading: Boat forward is local -Z. heading 0 = facing -Z (south = decreasing z).
// Our sea is at z < 200, so facing south = heading 0.
SPAWN.heading = 0;

function ringRun(): ObjectiveDef[] {
  const defs: ObjectiveDef[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    const x = 40 - 170 * t + Math.sin(t * 6.0) * 70;
    const z = 110 - 720 * t;
    const heading = Math.atan2(0, 1); // roughly south; rings are round anyway
    defs.push({ type: i === n - 1 ? 'finish' : 'ring', x, z, radius: 7, heading });
  }
  return defs;
}

function slalom(): ObjectiveDef[] {
  const defs: ObjectiveDef[] = [];
  const n = 8;
  let px = 40, pz = 110;
  for (let i = 0; i < n; i++) {
    const x = -20 + (i % 2 === 0 ? 70 : -70);
    const z = 40 - i * 120;
    const heading = Math.atan2(-(x - px), -(z - pz));
    defs.push({ type: i === n - 1 ? 'finish' : 'gate', x, z, radius: 11, heading });
    px = x; pz = z;
  }
  return defs;
}

function checkpointRace(): ObjectiveDef[] {
  const sea: [number, number][] = [
    [0, -120], [260, -380], [430, -700], [120, -900], [-250, -780], [-420, -480], [-200, -150],
  ];
  const defs: ObjectiveDef[] = [];
  let prev: [number, number] = [40, 165];
  for (const [x, z] of sea) {
    const heading = Math.atan2(-(x - prev[0]), -(z - prev[1]));
    defs.push({ type: 'checkpoint', x, z, radius: 18, heading });
    prev = [x, z];
  }
  // into the river and upstream
  for (const t of [0.08, 0.25, 0.42, 0.6, 0.75]) {
    const [x, z] = riverPoint(t);
    const [x2, z2] = riverPoint(t + 0.02);
    const heading = Math.atan2(-(x2 - x), -(z2 - z));
    defs.push({ type: 'checkpoint', x, z, radius: 16, heading });
  }
  const [fx, fz] = riverPoint(0.84);
  defs.push({ type: 'finish', x: fx, z: fz, radius: 16, heading: 0 });
  return defs;
}

export const MODES: GameMode[] = [
  {
    id: 'freeroam',
    name: 'Free Roam',
    emoji: '🧭',
    description: 'No rules — explore the sea, the islands and the river.',
    parTime: 0,
    objectives: [],
  },
  {
    id: 'ringrun',
    name: 'Ring Run',
    emoji: '🎯',
    description: 'Pop the golden rings! Great for young captains.',
    parTime: 110,
    objectives: ringRun(),
  },
  {
    id: 'slalom',
    name: 'Buoy Slalom',
    emoji: '🥨',
    description: 'Weave through the buoy gates as fast as you can.',
    parTime: 130,
    objectives: slalom(),
  },
  {
    id: 'race',
    name: 'Checkpoint Race',
    emoji: '🏁',
    description: 'Race around the islands and up the river to the finish dock.',
    parTime: 340,
    objectives: checkpointRace(),
  },
  {
    id: 'powerrace',
    name: 'Power Race',
    emoji: '⚡',
    description: 'Race the full course — grab glowing crates for boosts, shields and surprises!',
    parTime: 340,
    objectives: checkpointRace(),
  },
  {
    id: 'treasurehunt',
    name: 'Treasure Hunt',
    emoji: '💰',
    description: 'Find 12 golden chests hidden across the sea and up the river. Fastest wins!',
    parTime: 360,
    objectives: [],
  },
  {
    id: 'fishing',
    name: 'Fishing Derby',
    emoji: '🎣',
    description: 'Fishing Trawler only — catch as many fish as you can before time\'s up. 2 AI boats want them too!',
    parTime: 0,
    objectives: [],
    durationSec: 180,
    fixedBoatId: 'fishingboat',
  },
  {
    id: 'buoyrace',
    name: 'Buoy Race',
    emoji: '🏎️',
    description: 'Race an AI boat through the buoy slalom — first to the finish wins!',
    parTime: 130,
    objectives: slalom(),
  },
];
