import RAPIER from '@dimforge/rapier3d-compat';

export type { RAPIER };

let initialized = false;

export async function initPhysics(): Promise<typeof RAPIER> {
  if (!initialized) {
    await RAPIER.init();
    initialized = true;
  }
  return RAPIER;
}

export function createWorld(): RAPIER.World {
  return new RAPIER.World({ x: 0, y: -9.81, z: 0 });
}

/**
 * Water-surface normal from finite differences of Gerstner `getHeight`.
 * Height stays the source of truth; this only recovers slope / tilt.
 * Out is a unit vector pointing out of the water (mostly +Y).
 */
export function sampleWaveNormal(
  getHeight: (x: number, z: number) => number,
  x: number,
  z: number,
  eps: number,
  out: { x: number; y: number; z: number },
): void {
  const hL = getHeight(x - eps, z);
  const hR = getHeight(x + eps, z);
  const hD = getHeight(x, z - eps);
  const hU = getHeight(x, z + eps);
  const dhdx = (hR - hL) / (2 * eps);
  const dhdz = (hU - hD) / (2 * eps);
  const nx = -dhdx;
  const ny = 1;
  const nz = -dhdz;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
}

export { RAPIER as R };
