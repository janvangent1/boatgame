import { ObjectiveDef } from '../game/modes';

/**
 * Tracks a human racer's progress along a buoy course by proximity alone —
 * no driving logic, no visual side effects. Used for split-screen player 2,
 * whose boat isn't wired into the (single) ObjectiveManager that owns the
 * on-screen buoy visuals for player 1.
 */
export class RaceProgress {
  waypointIdx = 0;
  finished = false;
  /** fired the moment a waypoint is passed — lets the caller award its own score/fx, mirroring ObjectiveManager.onComplete. */
  onAdvance: ((index: number, total: number, type: string) => void) | null = null;

  constructor(private waypoints: ObjectiveDef[]) {}

  update(x: number, z: number) {
    if (this.finished || this.waypointIdx >= this.waypoints.length) return;
    const wp = this.waypoints[this.waypointIdx];
    const dx = x - wp.x, dz = z - wp.z;
    if (dx * dx + dz * dz < wp.radius * wp.radius) {
      this.waypointIdx++;
      if (this.waypointIdx >= this.waypoints.length) this.finished = true;
      this.onAdvance?.(this.waypointIdx, this.waypoints.length, wp.type);
    }
  }

  get progress() {
    return { current: Math.min(this.waypointIdx, this.waypoints.length), total: this.waypoints.length };
  }
}
