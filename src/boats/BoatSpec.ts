export interface ProbePoint { x: number; y: number; z: number }

export interface BoatSpec {
  id: 'speedboat' | 'jetski' | 'catamaran';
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
  enginePower: 16500,
  reverseFactor: 0.35,
  maxSpeedKmh: 95,
  rudderTorque: 5200,
  thrustVector: false,
  bankFactor: 1900,
  rollStability: 2600,
  planing: { minSpeedMs: 7, lift: 320, dragRelief: 0.45 },
  buoyancyFactor: 2.2,
  probeDepthRef: 0.35,
  lateralDrag: 950,
  longitudinalDrag: 38,
  verticalDamp: 3.2,
  probes: probeGrid(0.8, -0.5, 2.3, 4, 2),
  stats: { speed: 1.0, handling: 0.7, stability: 0.5 },
  color: 0xc62828,
  accentColor: 0xf5f5f5,
};

export const JETSKI: BoatSpec = {
  id: 'jetski',
  name: 'Jetski',
  emoji: '🛥️',
  description: 'Tiny and nimble — steers with its jet, so give it throttle to turn!',
  halfExtents: { x: 0.55, y: 0.5, z: 1.4 },
  mass: 320,
  enginePower: 7200,
  reverseFactor: 0.2,
  maxSpeedKmh: 80,
  rudderTorque: 2300,
  thrustVector: true,
  bankFactor: 1400,
  rollStability: 900,
  planing: { minSpeedMs: 5, lift: 140, dragRelief: 0.5 },
  buoyancyFactor: 2.3,
  probeDepthRef: 0.28,
  lateralDrag: 380,
  longitudinalDrag: 16,
  verticalDamp: 2.8,
  probes: probeGrid(0.4, -0.42, 1.15, 4, 2),
  stats: { speed: 0.8, handling: 1.0, stability: 0.3 },
  color: 0xf9a825,
  accentColor: 0x263238,
};

export const CATAMARAN: BoatSpec = {
  id: 'catamaran',
  name: 'Catamaran',
  emoji: '⛴️',
  description: 'Two hulls, rock steady — the comfy cruiser that never tips over.',
  halfExtents: { x: 1.9, y: 0.7, z: 3.0 },
  mass: 1700,
  enginePower: 14000,
  reverseFactor: 0.45,
  maxSpeedKmh: 60,
  rudderTorque: 7600,
  thrustVector: false,
  bankFactor: 350,
  rollStability: 9000,
  planing: { minSpeedMs: 9, lift: 120, dragRelief: 0.2 },
  buoyancyFactor: 2.2,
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
};

export const ALL_BOATS: BoatSpec[] = [SPEEDBOAT, JETSKI, CATAMARAN];
