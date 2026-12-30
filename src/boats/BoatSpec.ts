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
  /** roll into turns — scales how far below COM the rudder/jet force is applied */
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

interface HullStation { z: number; halfW: number }

/**
 * Hull-following probes: chines carry the roll arm, centreline fills pitch.
 * Bow stations keep a minimum beam so a slam cannot leave only one wet chine.
 */
function hullProbes(stations: HullStation[], bottomY: number, offsetX = 0, minBeam = 0.18): ProbePoint[] {
  const pts: ProbePoint[] = [];
  for (const s of stations) {
    const w = Math.max(s.halfW, minBeam);
    pts.push({ x: offsetX - w, y: bottomY, z: s.z });
    pts.push({ x: offsetX + w, y: bottomY, z: s.z });
    if (w > 0.28) pts.push({ x: offsetX, y: bottomY, z: s.z });
  }
  return pts;
}

/** Twin-hull probes: inner + outer chine of each hull, none on the bridgedeck. */
function catamaranProbes(bottomY: number): ProbePoint[] {
  const stations: HullStation[] = [
    { z: -2.55, halfW: 0.06 },
    { z: -1.70, halfW: 0.28 },
    { z: -0.55, halfW: 0.36 },
    { z: 0.70, halfW: 0.36 },
    { z: 1.85, halfW: 0.32 },
    { z: 2.60, halfW: 0.26 },
  ];
  const pts: ProbePoint[] = [];
  for (const hx of [-1.55, 1.55]) {
    for (const s of stations) {
      const w = Math.max(s.halfW, 0.16);
      pts.push({ x: hx - w, y: bottomY, z: s.z });
      pts.push({ x: hx, y: bottomY, z: s.z });
      pts.push({ x: hx + w, y: bottomY, z: s.z });
    }
  }
  return pts;
}

/** Oval footprint matching the duck body, plus a bow probe under the beak. */
function duckProbes(bottomY: number): ProbePoint[] {
  const pts: ProbePoint[] = [{ x: 0, y: bottomY, z: -1.35 }];
  const rings: { z: number; halfW: number }[] = [
    { z: -0.85, halfW: 0.55 },
    { z: -0.20, halfW: 0.95 },
    { z: 0.45, halfW: 1.00 },
    { z: 1.05, halfW: 0.70 },
    { z: 1.45, halfW: 0.28 },
  ];
  for (const r of rings) {
    pts.push({ x: -r.halfW, y: bottomY, z: r.z });
    pts.push({ x: 0, y: bottomY, z: r.z });
    pts.push({ x: r.halfW, y: bottomY, z: r.z });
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
  rollStability: 18000,
  planing: { minSpeedMs: 8, lift: 140, dragRelief: 0.40 },
  buoyancyFactor: 3.5,
  probeDepthRef: 0.35,
  lateralDrag: 950,
  longitudinalDrag: 38,
  verticalDamp: 4.4,
  probes: hullProbes([
    { z: -2.30, halfW: 0.28 },
    { z: -1.55, halfW: 0.62 },
    { z: -0.45, halfW: 0.90 },
    { z: 0.70, halfW: 0.94 },
    { z: 1.70, halfW: 0.88 },
    { z: 2.35, halfW: 0.74 },
  ], -0.50, 0, 0.26),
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
  rollStability: 4200,
  planing: { minSpeedMs: 6, lift: 70, dragRelief: 0.45 },
  buoyancyFactor: 3.7,
  probeDepthRef: 0.28,
  lateralDrag: 380,
  longitudinalDrag: 16,
  verticalDamp: 4.0,
  probes: hullProbes([
    { z: -1.20, halfW: 0.16 },
    { z: -0.70, halfW: 0.32 },
    { z: -0.10, halfW: 0.46 },
    { z: 0.50, halfW: 0.48 },
    { z: 1.10, halfW: 0.40 },
  ], -0.42, 0, 0.16),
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
  rollStability: 72000,
  planing: { minSpeedMs: 10, lift: 55, dragRelief: 0.18 },
  buoyancyFactor: 4.0,
  probeDepthRef: 0.42,
  lateralDrag: 1500,
  longitudinalDrag: 60,
  verticalDamp: 3.8,
  probes: catamaranProbes(-0.62),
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
  probes: hullProbes([
    { z: -6.40, halfW: 0.35 },
    { z: -4.60, halfW: 1.85 },
    { z: -2.20, halfW: 2.45 },
    { z: 0.40, halfW: 2.55 },
    { z: 3.00, halfW: 2.50 },
    { z: 5.40, halfW: 2.35 },
    { z: 6.45, halfW: 2.10 },
  ], -0.65),
  stats: { speed: 0.38, handling: 0.45, stability: 1.0 },
  color: 0x1565c0,
  accentColor: 0xfafafa,
  cameraScale: 2.5,
};

export const CONTAINERSHIP: BoatSpec = {
  id: 'containership',
  name: 'Container Ship',
  emoji: '🚢',
  description: 'A loaded steel giant — slower and heavier than the liner, with a finer bow and a lazy helm.',
  halfExtents: { x: 3.0, y: 1.5, z: 7.0 },
  mass: 16500,
  enginePower: 195000,
  reverseFactor: 0.22,
  maxSpeedKmh: 42,
  rudderTorque: 78000,
  thrustVector: false,
  bankFactor: 18,
  rollStability: 155000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 5.4,
  probeDepthRef: 0.74,
  lateralDrag: 7800,
  longitudinalDrag: 460,
  verticalDamp: 7.4,
  probes: hullProbes([
    { z: -6.50, halfW: 0.12 },
    { z: -4.80, halfW: 1.35 },
    { z: -2.40, halfW: 2.30 },
    { z: 0.20, halfW: 2.55 },
    { z: 2.80, halfW: 2.55 },
    { z: 5.20, halfW: 2.40 },
    { z: 6.50, halfW: 2.15 },
  ], -0.65),
  stats: { speed: 0.22, handling: 0.26, stability: 1.0 },
  color: 0xb71c1c,
  accentColor: 0xeceff1,
  cameraScale: 2.6,
};

export const FISHINGBOAT: BoatSpec = {
  id: 'fishingboat',
  name: 'Fishing Trawler',
  emoji: '🎣',
  description: 'A hardy working trawler — heavy, wet, and built to haul nets rather than sprint.',
  halfExtents: { x: 1.45, y: 0.75, z: 3.1 },
  mass: 2900,
  enginePower: 18600,
  reverseFactor: 0.40,
  maxSpeedKmh: 46,
  rudderTorque: 6400,
  thrustVector: false,
  bankFactor: 65,
  rollStability: 28000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 3.9,
  probeDepthRef: 0.50,
  lateralDrag: 1950,
  longitudinalDrag: 98,
  verticalDamp: 4.5,
  probes: hullProbes([
    { z: -2.80, halfW: 0.10 },
    { z: -1.85, halfW: 0.78 },
    { z: -0.60, halfW: 1.18 },
    { z: 0.70, halfW: 1.22 },
    { z: 1.90, halfW: 1.12 },
    { z: 2.75, halfW: 0.95 },
  ], -0.58),
  stats: { speed: 0.30, handling: 0.46, stability: 0.70 },
  color: 0x2e5c4a,
  accentColor: 0xf5deb3,
  cameraScale: 1.25,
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
  rollStability: 1600,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 3.2,
  probeDepthRef: 0.22,
  lateralDrag: 300,
  longitudinalDrag: 14,
  verticalDamp: 3.4,
  probes: hullProbes([
    { z: -1.85, halfW: 0.14 },
    { z: -1.15, halfW: 0.28 },
    { z: -0.35, halfW: 0.38 },
    { z: 0.40, halfW: 0.38 },
    { z: 1.15, halfW: 0.28 },
    { z: 1.85, halfW: 0.14 },
  ], -0.28, 0, 0.14),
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
  rollStability: 14000,
  planing: { minSpeedMs: 999, lift: 0, dragRelief: 0 },
  buoyancyFactor: 4.2,
  probeDepthRef: 0.48,
  lateralDrag: 700,
  longitudinalDrag: 30,
  verticalDamp: 5.0,
  probes: duckProbes(-0.35),
  stats: { speed: 0.45, handling: 0.4, stability: 0.75 },
  color: 0xffd54f,
  accentColor: 0xff7043,
  cameraScale: 1.0,
};

export const ALL_BOATS: BoatSpec[] = [
  SPEEDBOAT, JETSKI, CATAMARAN, CRUISESHIP, CONTAINERSHIP, FISHINGBOAT, CANOE, DUCKBOAT,
];
