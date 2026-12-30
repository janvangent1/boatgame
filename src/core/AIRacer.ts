import { ObjectiveDef } from '../game/modes';
import { DriveInput } from '../boats/Boat';
import { steerToward, Wobble, beachEscape, headingDir } from './AIDrive';

// AIRacer.drive is only ever called from Game's fixed-step physics loop.
const DT = 1 / 60;
const STUCK_CHECK_SEC = 1.5;
const STUCK_PROGRESS_MIN = 3;
const RECOVER_SEC = 1.6;

export interface NearbyBoat {
  x: number;
  z: number;
}

/**
 * Waypoint racer with a personal racing line, lookahead, overtaking, and beach recovery.
 * Each instance gets a lane so the fleet does not drive as one block.
 */
export class AIRacer {
  waypointIdx = 0;
  finished = false;
  private wobble = new Wobble();
  private lane: number;
  private aggression: number;

  private progressTimer = 0;
  private lastCheckDist = Infinity;
  private stuckStrikes = 0;
  private recoverTimer = 0;
  private recoverSteer = 1;
  private beachTimer = 0;

  /** skill 0..1 — low: sloppy, capped throttle, easy to beat. high: tight and fast, but never perfect. */
  constructor(
    private waypoints: ObjectiveDef[],
    private skill: number,
    laneIndex = 0,
  ) {
    // spread lanes: -2.5 .. +2.5 boat-widths so they take different lines
    this.lane = ((laneIndex % 6) - 2.5) * (3.2 + (1 - skill) * 1.4);
    this.aggression = 0.35 + skill * 0.55 + (laneIndex % 3) * 0.05;
  }

  reset() {
    this.waypointIdx = 0;
    this.finished = false;
    this.progressTimer = 0;
    this.lastCheckDist = Infinity;
    this.stuckStrikes = 0;
    this.recoverTimer = 0;
    this.beachTimer = 0;
  }

  drive(boatX: number, boatZ: number, boatHeading: number, nearby: NearbyBoat[] = []): DriveInput {
    if (this.finished || this.waypointIdx >= this.waypoints.length) return { throttle: 0, steer: 0 };

    const wp = this.waypoints[this.waypointIdx];
    const dist = Math.hypot(wp.x - boatX, wp.z - boatZ);
    if (dist < wp.radius * 0.8) {
      this.waypointIdx++;
      this.lastCheckDist = Infinity;
      this.progressTimer = 0;
      this.stuckStrikes = 0;
      if (this.waypointIdx >= this.waypoints.length) {
        this.finished = true;
        return { throttle: 0, steer: 0 };
      }
    }

    const beach = beachEscape(boatX, boatZ);
    if (beach) {
      this.beachTimer = 1.1;
      return steerToward(boatX, boatZ, boatHeading, beach.x, beach.z, this.skill, 0, { throttleLimit: 0.7 });
    }
    if (this.beachTimer > 0) {
      this.beachTimer -= DT;
    }

    if (this.recoverTimer > 0) {
      this.recoverTimer -= DT;
      return { throttle: -0.6, steer: this.recoverSteer };
    }

    this.progressTimer += DT;
    if (this.progressTimer >= STUCK_CHECK_SEC) {
      if (this.lastCheckDist - dist < STUCK_PROGRESS_MIN) {
        this.stuckStrikes++;
        if (this.stuckStrikes >= 2) {
          this.recoverTimer = RECOVER_SEC;
          this.recoverSteer = Math.random() < 0.5 ? -1 : 1;
          this.stuckStrikes = 0;
        }
      } else {
        this.stuckStrikes = 0;
      }
      this.lastCheckDist = dist;
      this.progressTimer = 0;
    }

    const target = this.aimPoint(boatX, boatZ);
    let lane = this.lane;
    const pass = this.overtakeOffset(boatX, boatZ, boatHeading, nearby);
    lane += pass.lane;
    const input = steerToward(
      boatX, boatZ, boatHeading, target.x, target.z, this.skill, this.wobble.step(),
      { laneOffset: lane, throttleLimit: pass.lift },
    );
    if (pass.lift > 1) input.throttle = Math.min(1, input.throttle * pass.lift);
    return input;
  }

  /** Blend current gate with the next so boats carve a racing line instead of stabbing each buoy. */
  private aimPoint(boatX: number, boatZ: number): { x: number; z: number } {
    const cur = this.waypoints[this.waypointIdx];
    const next = this.waypoints[this.waypointIdx + 1];
    const dist = Math.hypot(cur.x - boatX, cur.z - boatZ);
    if (!next || dist > 55) return { x: cur.x, z: cur.z };
    const blend = Math.min(0.55, (55 - dist) / 55) * (0.35 + this.skill * 0.4);
    return {
      x: cur.x + (next.x - cur.x) * blend,
      z: cur.z + (next.z - cur.z) * blend,
    };
  }

  private overtakeOffset(
    boatX: number, boatZ: number, heading: number, nearby: NearbyBoat[],
  ): { lane: number; lift: number } {
    const [fx, fz] = headingDir(heading);
    let lane = 0;
    let lift = 1;
    for (const o of nearby) {
      const dx = o.x - boatX, dz = o.z - boatZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 1 || dist > 22) continue;
      const ahead = dx * fx + dz * fz;
      if (ahead < 2) continue; // only boats in front
      const side = dx * fz - dz * fx; // left/right of our bow
      const dir = side >= 0 ? -1 : 1; // pass on the open side
      lane += dir * (10 - dist * 0.25) * this.aggression;
      if (dist < 12) lift = Math.max(lift, 1.08 + this.skill * 0.12);
    }
    return { lane, lift };
  }

  get progress() {
    return { current: Math.min(this.waypointIdx, this.waypoints.length), total: this.waypoints.length };
  }
}
