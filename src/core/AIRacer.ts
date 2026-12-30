import { ObjectiveDef } from '../game/modes';
import { DriveInput } from '../boats/Boat';
import { steerToward, Wobble } from './AIDrive';

// AIRacer.drive is only ever called from Game's fixed-step physics loop.
const DT = 1 / 60;
const STUCK_CHECK_SEC = 1.5;
const STUCK_PROGRESS_MIN = 3; // must close at least this many meters per check window
const RECOVER_SEC = 1.6;

/**
 * Simple waypoint-following driver for a single AI opponent boat.
 * Steers toward the current waypoint and advances when within its radius.
 */
export class AIRacer {
  waypointIdx = 0;
  finished = false;
  private wobble = new Wobble();

  // stuck-on-land recovery: if progress toward the waypoint stalls for too long
  // (run aground on an island or the coast), back off and turn away for a bit.
  private progressTimer = 0;
  private lastCheckDist = Infinity;
  private stuckStrikes = 0;
  private recoverTimer = 0;
  private recoverSteer = 1;

  /** skill 0..1 — low: sloppy, capped throttle, easy to beat. high: tight and fast, but never perfect. */
  constructor(private waypoints: ObjectiveDef[], private skill: number) {}

  reset() {
    this.waypointIdx = 0;
    this.finished = false;
    this.progressTimer = 0;
    this.lastCheckDist = Infinity;
    this.stuckStrikes = 0;
    this.recoverTimer = 0;
  }

  drive(boatX: number, boatZ: number, boatHeading: number): DriveInput {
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

    const target = this.waypoints[this.waypointIdx];
    return steerToward(boatX, boatZ, boatHeading, target.x, target.z, this.skill, this.wobble.step());
  }

  get progress() {
    return { current: Math.min(this.waypointIdx, this.waypoints.length), total: this.waypoints.length };
  }
}
