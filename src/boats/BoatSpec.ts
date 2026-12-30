export interface ProbePoint { x: number; y: number; z: number }

export interface BoatSpec {
  id: 'speedboat' | 'jetski' | 'catamaran' | 'cruiseship' | 'containership' | 'fishingboat' | 'canoe' | 'duckboat';
  name: string;
  emoji: string;
  description: string;
  /** collider half extents (x = half width, y = half height, z = half length) */
  halfExtents: { x: number; y: number; z: number };
  mass: number;            // kg
  enginePower: number;     // N at full throttle
  reverseFactor: number;   // fraction of power in reverse
  maxSpeedKmh: number;
  /** Nm of yaw per unit steering at reference flow */
  rudderTorque: number;
  /** jetski-style: steering needs thrust, not flow */
  thrustVector: boolean;
  /** roll torque into turns (feels sporty) */
  bankFactor: number;
  /** extra righting torque — high = hard to capsize */
  rollStability: number;
  planing: { minSpeedMs: number; lift: number; dragRelief: number };
  buoyancyFactor: number;  // >1 so the hull rides high
  probeDepthRef: number;   // metres of submersion for full probe force
  lateralDrag: number;     // quadratic drag coefficients
  longitudinalDrag: number;
  verticalDamp: number;
  /** local-space buoyancy probe points (y = hull bottom) */
  probes: ProbePoint[];
  // display stats 0..1 for the select screen
  stats: { speed: number; handling: number; stability: number };
  color: number;
  accentColor: number;
  /** chase-camera distance/height multiplier (default 1.0) */
  cameraScale: number;
}

/** Rectangular probe grid helper: rows along length, cols across width. */
function probeGrid(halfW: number, bottomY: number, halfL: number, rows: number, cols: number): ProbePoint[] {
  const pts: ProbePoint[] = [];
  for (let r = 0; r < rows; r++) {
    const z = -halfL + (2 * halfL * r) / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const x = cols === 1 ? 0 : -halfW + (2 * halfW * c) / (cols - 1);
      pts.push({ x, y: bottomY, z });
    }
  }
  return pts;
}

export const SPEEDBOAT: BoatSpec = {
  id: 'speedboat',
  name: 'Speedboat',
  emoji: '🚤',
  description: 'Fast and fierce — planes across the water at high speed.',
  halfExtents: { x: 1.0, y: 0.55, z: 2.6 },
  mass: 900,
  enginePower: 29700,
  reverseFactor: 0.35,
  maxSpeedKmh: 171,
  rudderTorque: 5200,
  thrustVector: false,
  bankFactor: 220,
  // Realistic difficulty's rougher seas (1.7x wave amplitude) hit small light hulls hardest —
  // scaled up so the boat doesn't tip in chop it should be able to shrug off.
  rollStability: 40000,
  planing: { minSpeedMs: 7, lift: 320, dragRelief: 0.45 },
  buoyancyFactor: 3.5,
  probeDepthRef: 0.35,
  lateralDrag: 950,
  longitudinalDrag: 38,
  verticalDamp: 3.2,
  probes: probeGrid(1.4, -0.5, 2.3, 4, 2),
  stats: { speed: 1.0, handling: 0.7, stability: 0.5 },
  color: 0xc62828,
  accentColor: 0xf5f5f5,
  cameraScale: 1.0,
};

export const JETSKI: BoatSpec = {
  id: 'jetski',
  name: 'Jetski',
  emoji: '🛥️',
  description: 'Tiny and nimble — steers with its jet, so give it throttle to turn!',
  halfExtents: { x: 0.55, y: 0.5, z: 1.4 },
  mass: 320,
  enginePower: 12960,
  reverseFactor: 0.2,
  maxSpeedKmh: 144,
  rudderTorque: 2300,
  thrustVector: true,
  bankFactor: 160,
  rollStability: 45000,
  planing: { minSpeedMs: 5, lift: 140, dragRelief: 0.5 },
  buoyancyFactor: 3.7,
  probeDepthRef: 0.28,
  lateralDrag: 380,
  longitudinalDrag: 16,
  verticalDamp: 2.8,
  probes: probeGrid(1.1, -0.42, 1.15, 4, 2),
  stats: { speed: 0.8, handling: 1.0, stability: 0.3 },
  color: 0xf9a825,
  accentColor: 0x263238,
  cameraScale: 0.9,
};

export const CATAMARAN: BoatSpec = {
  id: 'catamaran',
  name: 'Catamaran',
  emoji: '⛴️',
  description: 'Two hulls, rock steady — the comfy cruiser that never tips over.',
  halfExtents: { x: 1.9, y: 0.7, z: 3.0 },
  mass: 1700,
  enginePower: 25200,
  reverseFactor: 0.45,
  maxSpeedKmh: 108,
  rudderTorque: 7600,
  thrustVector: false,
  bankFactor: 120,
  rollStability: 65000,
  planing: { minSpeedMs: 9, lift: 120, dragRelief: 0.2 },
  buoyancyFactor: 4.0,
  probeDepthRef: 0.42,
  lateralDrag: 1500,
  longitudinalDrag: 60,
  verticalDamp: 3.8,
  // probes only under the two hulls — wide stance = stability
  probes: [
    ...probeGrid(0, -0.62, 2.7, 4, 1).map((p) => ({ ...p, x: -1.55 })),
    ...probeGrid(0, -0.62, 2.7, 4, 1).map((p) => ({ ...p, x: 1.55 })),
  ],
  stats: { speed: 0.55, handling: 0.5, stability: 1.0 },
  color: 0x1565c0,
  accentColor: 0xeceff1,
  cameraScale: 1.4,
};

export const CRUISESHIP: BoatSpec = {
  id: 'cruiseship',
  name: 'Cruise Ship',
  emoji: '🛳️',
  description: 'A majestic ocean liner — massive, stable, and surprisingly nimble at the helm.',
  halfExtents: { x: 3.0, y: 1.5, z: 7.0 },
  mass: 8000,
  enginePower: 220000,
  reverseFactor: 0.30,
  maxSpeedKmh: 65,
  // big hulls carry huge rotational inertia, so this needs to be disproportionately
  // large just to turn in a reasonable time — tuned against catamaran's feel, not realism.
  rudderTorque: 100000,
  thrustVector: false,
  bankFactor: 50,
  rollStability: 100000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 5.0,
  probeDepthRef: 0.65,
  lateralDrag: 5500,
  longitudinalDrag: 280,
  verticalDamp: 6.0,
  probes: probeGrid(2.4, -0.65, 6.5, 4, 3),
  stats: { speed: 0.38, handling: 0.45, stability: 1.0 },
  color: 0x1565c0,
  accentColor: 0xfafafa,
  cameraScale: 2.5,
};

export const CONTAINERSHIP: BoatSpec = {
  id: 'containership',
  name: 'Container Ship',
  emoji: '🚢',
  description: 'A steel giant stacked with cargo — same unstoppable heft as the cruise ship.',
  // physics identical to the cruise ship — same mass class, same handling
  halfExtents: { x: 3.0, y: 1.5, z: 7.0 },
  mass: 8000,
  enginePower: 220000,
  reverseFactor: 0.30,
  maxSpeedKmh: 65,
  rudderTorque: 100000,
  thrustVector: false,
  bankFactor: 50,
  rollStability: 100000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 5.0,
  probeDepthRef: 0.65,
  lateralDrag: 5500,
  longitudinalDrag: 280,
  verticalDamp: 6.0,
  probes: probeGrid(2.4, -0.65, 6.5, 4, 3),
  stats: { speed: 0.38, handling: 0.45, stability: 1.0 },
  color: 0xb71c1c,
  accentColor: 0xeceff1,
  cameraScale: 2.5,
};

export const FISHINGBOAT: BoatSpec = {
  id: 'fishingboat',
  name: 'Fishing Trawler',
  emoji: '🎣',
  description: 'A hardy working trawler — handles just like the catamaran, built for hauling nets.',
  halfExtents: { x: 1.5, y: 0.75, z: 3.0 },
  // dynamics copied from the catamaran — same mass, power, and handling feel
  mass: 1700,
  enginePower: 25200,
  reverseFactor: 0.45,
  maxSpeedKmh: 108,
  rudderTorque: 7600,
  thrustVector: false,
  bankFactor: 120,
  rollStability: 65000,
  planing: { minSpeedMs: 9, lift: 120, dragRelief: 0.2 },
  buoyancyFactor: 4.0,
  probeDepthRef: 0.42,
  lateralDrag: 1500,
  longitudinalDrag: 60,
  verticalDamp: 3.8,
  probes: probeGrid(1.2, -0.58, 2.7, 4, 3),
  stats: { speed: 0.55, handling: 0.5, stability: 1.0 },
  color: 0x2e5c4a,
  accentColor: 0xf5deb3,
  cameraScale: 1.2,
};

export const CANOE: BoatSpec = {
  id: 'canoe',
  name: 'Canoe',
  emoji: '🛶',
  description: 'A slender paddle-powered canoe — light, twitchy, and fun to spin around.',
  halfExtents: { x: 0.45, y: 0.32, z: 2.0 },
  mass: 150,
  enginePower: 6000,
  reverseFactor: 0.5,
  maxSpeedKmh: 28,
  rudderTorque: 1400,
  thrustVector: false,
  bankFactor: 260,
  rollStability: 42000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 3.2,
  probeDepthRef: 0.22,
  lateralDrag: 300,
  longitudinalDrag: 14,
  verticalDamp: 2.2,
  probes: probeGrid(0.32, -0.28, 1.8, 4, 2),
  stats: { speed: 0.2, handling: 0.85, stability: 0.35 },
  color: 0x8d6e42,
  accentColor: 0xd7ccc8,
  cameraScale: 0.6,
};

export const DUCKBOAT: BoatSpec = {
  id: 'duckboat',
  name: 'Duck Boat',
  emoji: '🦆',
  description: 'A giant rubber duck you can drive — silly, round, and surprisingly stable.',
  halfExtents: { x: 1.3, y: 0.75, z: 1.6 },
  mass: 550,
  enginePower: 16000,
  reverseFactor: 0.3,
  maxSpeedKmh: 60,
  rudderTorque: 4200,
  thrustVector: false,
  bankFactor: 140,
  rollStability: 95000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 4.2,
  probeDepthRef: 0.48,
  lateralDrag: 700,
  longitudinalDrag: 30,
  verticalDamp: 4.2,
  // dense grid — a wide flat hull needs smooth buoyancy sampling or it lurches between wave crests
  probes: probeGrid(1.2, -0.35, 1.4, 4, 3),
  stats: { speed: 0.45, handling: 0.4, stability: 0.75 },
  color: 0xffd54f,
  accentColor: 0xff7043,
  cameraScale: 1.0,
};

export const ALL_BOATS: BoatSpec[] = [
  SPEEDBOAT, JETSKI, CATAMARAN, CRUISESHIP, CONTAINERSHIP, FISHINGBOAT, CANOE, DUCKBOAT,
];
