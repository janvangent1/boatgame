import { DriveInput } from '../boats/Boat';
import { FishingSystem } from './FishingSystem';
import { steerToward, Wobble, beachEscape } from './AIDrive';

/** AI opponent for Fishing Derby — chases fish, and on harder modes slows to haul. */
export class AIFisher {
  private wobble = new Wobble();
  catching = false;

  constructor(private skill: number, private driveOver = false) {}

  drive(boatX: number, boatZ: number, boatHeading: number, fish: FishingSystem): DriveInput {
    const beach = beachEscape(boatX, boatZ);
    if (beach) {
      this.catching = false;
      return steerToward(boatX, boatZ, boatHeading, beach.x, beach.z, this.skill, 0, { throttleLimit: 0.65 });
    }
    const target = fish.nearest(boatX, boatZ);
    if (!target) {
      this.catching = false;
      return { throttle: 0, steer: 0 };
    }
    const dist = Math.hypot(target.x - boatX, target.z - boatZ);
    if (!this.driveOver && dist < 14) {
      this.catching = dist < 8;
      const input = steerToward(boatX, boatZ, boatHeading, target.x, target.z, this.skill, this.wobble.step(), {
        throttleLimit: dist < 8 ? 0.22 : 0.45,
      });
      return input;
    }
    this.catching = this.driveOver && dist < 7;
    return steerToward(boatX, boatZ, boatHeading, target.x, target.z, this.skill, this.wobble.step());
  }
}
