import RAPIER from '@dimforge/rapier3d-compat';
import { BoatSpec } from '../boats/BoatSpec';

/** Hull-bottom Y from the upgrade contract, used as the collider keel. */
const HULL_BOTTOM: Record<BoatSpec['id'], number> = {
  speedboat: -0.50,
  jetski: -0.42,
  catamaran: -0.62,
  cruiseship: -0.65,
  containership: -0.65,
  fishingboat: -0.58,
  canoe: -0.28,
  duckboat: -0.35,
};

function push(pts: number[], x: number, y: number, z: number) {
  pts.push(x, y, z);
}

function smoothstep(u: number) {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
}

/**
 * Pointed-bow hull point cloud. Bow is local -Z.
 * Stations run bow → stern; width follows a smooth taper so the convex hull
 * is a wedge, not a cuboid.
 */
function pointedHullPoints(
  halfW: number,
  halfL: number,
  bottomY: number,
  topY: number,
  bowFraction: number,
  offsetX = 0,
): Float32Array {
  const pts: number[] = [];
  const stations = 8;
  for (let i = 0; i < stations; i++) {
    const t = i / (stations - 1);
    const z = -halfL + t * 2 * halfL;
    let w: number;
    if (t < bowFraction) {
      w = halfW * (0.05 + 0.95 * smoothstep(t / bowFraction));
    } else {
      const sternT = (t - bowFraction) / Math.max(1e-4, 1 - bowFraction);
      w = halfW * (1 - 0.10 * sternT);
    }
    const x0 = offsetX;
    push(pts, x0, bottomY, z);
    push(pts, x0 - w, bottomY + 0.03, z);
    push(pts, x0 + w, bottomY + 0.03, z);
    push(pts, x0 - w * 0.90, topY, z);
    push(pts, x0 + w * 0.90, topY, z);
    push(pts, x0, topY, z);
  }
  push(pts, offsetX, (bottomY + topY) * 0.45, -halfL);
  push(pts, offsetX, topY * 0.35, halfL);
  return new Float32Array(pts);
}

/** Canoe: pointed at both bow and stern. */
function canoeHullPoints(halfW: number, halfL: number, bottomY: number, topY: number): Float32Array {
  const pts: number[] = [];
  const stations = 9;
  for (let i = 0; i < stations; i++) {
    const t = i / (stations - 1);
    const z = -halfL + t * 2 * halfL;
    const u = Math.abs(t * 2 - 1); // 1 at ends, 0 amidships
    const w = halfW * (0.06 + 0.94 * (1 - u * u));
    push(pts, 0, bottomY, z);
    push(pts, -w, bottomY + 0.02, z);
    push(pts, w, bottomY + 0.02, z);
    push(pts, -w * 0.88, topY, z);
    push(pts, w * 0.88, topY, z);
  }
  push(pts, 0, (bottomY + topY) * 0.4, -halfL);
  push(pts, 0, (bottomY + topY) * 0.4, halfL);
  return new Float32Array(pts);
}

/** Squashed ellipsoid samples for the duck hull. */
function duckHullPoints(bottomY: number): Float32Array {
  const pts: number[] = [];
  const rx = 1.18, ry = 0.52, rz = 1.38;
  const cy = bottomY + ry;
  const cz = 0.12;
  const rings = 6;
  const segs = 10;
  for (let i = 0; i <= rings; i++) {
    const v = i / rings;
    const phi = v * Math.PI; // 0 top → π bottom
    const y = cy + Math.cos(phi) * ry;
    const r = Math.sin(phi);
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * Math.PI * 2;
      push(pts, Math.cos(th) * rx * r, y, cz + Math.sin(th) * rz * r);
    }
  }
  // beak stub so the bow is slightly pointed
  push(pts, 0, bottomY + 0.22, -1.72);
  push(pts, 0.12, bottomY + 0.18, -1.55);
  push(pts, -0.12, bottomY + 0.18, -1.55);
  return new Float32Array(pts);
}

function hullDesc(
  points: Float32Array,
  mass: number,
  fallback: { hx: number; hy: number; hz: number },
): RAPIER.ColliderDesc {
  const hull = RAPIER.ColliderDesc.convexHull(points);
  const desc = hull ?? RAPIER.ColliderDesc.cuboid(fallback.hx, fallback.hy, fallback.hz);
  return desc.setMass(mass).setFriction(0.4).setRestitution(0.15);
}

/**
 * Hull-shaped Rapier colliders for a boat. Catamaran is two hulls;
 * other boats are a single convex hull matching the visual plan.
 */
export function createHullColliders(spec: BoatSpec): RAPIER.ColliderDesc[] {
  const bottomY = HULL_BOTTOM[spec.id];
  // Keep collider height close to the old cuboid so roll/pitch inertia stays in the same range.
  const topY = Math.max(spec.halfExtents.y, bottomY + spec.halfExtents.y * 1.6);
  const mass = spec.mass;
  const fb = { hx: spec.halfExtents.x, hy: spec.halfExtents.y, hz: spec.halfExtents.z };

  switch (spec.id) {
    case 'catamaran': {
      const half = mass * 0.5;
      return [
        hullDesc(pointedHullPoints(0.40, 2.85, bottomY, topY, 0.50, -1.55), half, fb),
        hullDesc(pointedHullPoints(0.40, 2.85, bottomY, topY, 0.50, 1.55), half, fb),
      ];
    }
    case 'canoe':
      return [hullDesc(canoeHullPoints(0.42, 1.95, bottomY, topY), mass, fb)];
    case 'duckboat':
      return [hullDesc(duckHullPoints(bottomY), mass, fb)];
    case 'jetski':
      return [hullDesc(pointedHullPoints(0.50, 1.35, bottomY, topY, 0.58), mass, fb)];
    case 'speedboat':
      return [hullDesc(pointedHullPoints(0.95, 2.50, bottomY, topY, 0.45), mass, fb)];
    case 'fishingboat':
      return [hullDesc(pointedHullPoints(1.32, 3.00, bottomY, topY, 0.40), mass, fb)];
    case 'cruiseship':
      return [hullDesc(pointedHullPoints(2.70, 6.80, bottomY, topY, 0.25), mass, fb)];
    case 'containership':
      return [hullDesc(pointedHullPoints(2.70, 6.80, bottomY, topY, 0.42), mass, fb)];
    default:
      return [hullDesc(pointedHullPoints(spec.halfExtents.x, spec.halfExtents.z, bottomY, topY, 0.4), mass, fb)];
  }
}
