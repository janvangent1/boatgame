import { DriveInput } from '../boats/Boat';
import { FishingSystem } from './FishingSystem';
import { steerToward, Wobble } from './AIDrive';

/** AI opponent for Fishing Derby — always chases the nearest uncaught fish. */
export class AIFisher {
  private wobble = new Wobble();

  constructor(private skill: number) {}

  drive(boatX: number, boatZ: number, boatHeading: number, fish: FishingSystem): DriveInput {
    const target = fish.nearest(boatX, boatZ);
    if (!target) return { throttle: 0, steer: 0 };
    return steerToward(boatX, boatZ, boatHeading, target.x, target.z, this.skill, this.wobble.step());
  }
}
