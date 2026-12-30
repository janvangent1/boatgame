import * as THREE from 'three';
import { DriveInput } from '../boats/Boat';
import { terrainHeight } from '../world/Terrain';

// terrain must be at least this deep for the AI to consider it open water
const SAFE_DEPTH = -1.5;
const LOOKAHEAD = 25;
const PROBE_ANGLE = 0.55;

/** heading -> unit forward vector, matching Boat's local -Z-forward convention (see steerToward). */
export function headingDir(heading: number): [number, number] {
  return [-Math.sin(heading), -Math.cos(heading)];
}

export interface SteerOpts {
  throttleLimit?: number;
  laneOffset?: number;
}

/**
 * Shared "steer toward a point" helper for AI boats.
 * Boat.ts applies yaw = -steer * rudderTorque, i.e. positive steer *decreases* heading
 * (heading() increases turning left) — so closing a positive (desired - current) gap
 * needs *negative* steer. Getting this sign wrong makes the AI drive away from its target.
 */
export function steerToward(
  boatX: number, boatZ: number, boatHeading: number,
  targetX: number, targetZ: number,
  skill: number, wobble: number,
  opts: SteerOpts = {},
): DriveInput {
  let aimX = targetX, aimZ = targetZ;
  let throttleLimit = opts.throttleLimit ?? 1;

  if (opts.laneOffset) {
    const dx = targetX - boatX, dz = targetZ - boatZ;
    const len = Math.hypot(dx, dz) || 1;
    // perpendicular to the racing line
    aimX += (-dz / len) * opts.laneOffset;
    aimZ += (dx / len) * opts.laneOffset;
  }

  const [fx, fz] = headingDir(boatHeading);
  const aheadH = terrainHeight(boatX + fx * LOOKAHEAD, boatZ + fz * LOOKAHEAD);
  if (aheadH > SAFE_DEPTH) {
    const [lx, lz] = headingDir(boatHeading - PROBE_ANGLE);
    const [rx, rz] = headingDir(boatHeading + PROBE_ANGLE);
    const leftH = terrainHeight(boatX + lx * LOOKAHEAD, boatZ + lz * LOOKAHEAD);
    const rightH = terrainHeight(boatX + rx * LOOKAHEAD, boatZ + rz * LOOKAHEAD);
    const clearHeading = boatHeading + (leftH < rightH ? -PROBE_ANGLE : PROBE_ANGLE);
    const [cx, cz] = headingDir(clearHeading);
    aimX = boatX + cx * LOOKAHEAD;
    aimZ = boatZ + cz * LOOKAHEAD;
    throttleLimit = Math.min(throttleLimit, 0.55);
  }

  const noiseAmplitude = 0.05 + (1 - skill) * 0.35;
  const desiredHeading = Math.atan2(-(aimX - boatX), -(aimZ - boatZ)) + wobble * noiseAmplitude;
  let diff = desiredHeading - boatHeading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const steerGain = 1.1 + skill * 0.9;
  const steer = THREE.MathUtils.clamp(-diff * steerGain, -1, 1);
  const throttleCap = 0.5 + skill * 0.42;
  const throttle = THREE.MathUtils.clamp(throttleCap - Math.abs(diff) * 0.35, 0.3, throttleCap) * throttleLimit;
  return { throttle, steer };
}

/** If the hull is on a beach or shoal, pick a heading toward deeper water. */
export function beachEscape(boatX: number, boatZ: number): { x: number; z: number } | null {
  const here = terrainHeight(boatX, boatZ);
  if (here < -0.35) return null;
  let bestX = boatX, bestZ = boatZ, bestH = here;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = boatX + Math.cos(a) * 28;
    const z = boatZ + Math.sin(a) * 28;
    const h = terrainHeight(x, z);
    if (h < bestH) { bestH = h; bestX = x; bestZ = z; }
  }
  return bestH < here - 0.15 ? { x: bestX, z: bestZ } : { x: boatX, z: boatZ - 40 };
}

/** Random-walk heading-noise accumulator shared by AI drivers, for imperfect steering. */
export class Wobble {
  value = 0;
  step(): number {
    this.value += (Math.random() - 0.5) * 0.15;
    this.value = THREE.MathUtils.clamp(this.value, -1, 1) * 0.98;
    return this.value;
  }
}
