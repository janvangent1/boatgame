/**
 * Headless stability sweep for every boat.
 * Usage (from a folder where three/rapier resolve):
 *   npx tsx scripts/test-boat-stability.mts [projectRoot]
 *
 * Pass rules:
 * - idle + straight: no capsize; maxHeel < 35 deg for small boats, < 20 deg for catamaran/ships
 * - hard turns: no capsize on Normal
 * - Realistic hard turns: cruise / catamaran / container must not capsize
 */
import * as THREE from 'three';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const load = (rel: string) => import(pathToFileURL(resolve(root, rel)).href);

const { ALL_BOATS } = await load('src/boats/BoatSpec.ts');
const { Boat } = await load('src/boats/Boat.ts');
const { initPhysics, createWorld } = await load('src/physics/Physics.ts');
const { GerstnerWaves } = await load('src/water/GerstnerWaves.ts');

await initPhysics();

const DT = 1 / 60;
const REALISTIC = { speedScale: 1, autoStraighten: false, antiCapsize: false };
const NORMAL = { speedScale: 1, autoStraighten: true, antiCapsize: false };
const WIDE_IDS = new Set(['catamaran', 'cruiseship', 'containership']);

function attitude(boat: any) {
  const r = boat.body.rotation();
  const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const heel = Math.acos(THREE.MathUtils.clamp(up.y, -1, 1)) * 180 / Math.PI;
  const pitch = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)) * 180 / Math.PI;
  return { upY: up.y, heel, pitch };
}

function runCase(spec: any, sea: number, assists: any, script: (t: number) => { throttle: number; steer: number }, seconds: number, heading = 0) {
  const world = createWorld();
  const waves = new GerstnerWaves();
  waves.amplitudeScale = sea;
  const y = waves.getHeight(0, 0) + 1.0;
  const boat = new Boat(world, spec, waves, new THREE.Vector3(0, y, 0), heading);
  let maxHeel = 0;
  let maxPitch = 0;
  let minUp = 1;
  let minWet = 1;
  let maxSpeed = 0;
  let capsizeAt: number | null = null;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    waves.update(DT);
    boat.beforeStep();
    boat.applyForces(DT, script(t), assists);
    world.step();
    const a = attitude(boat);
    maxHeel = Math.max(maxHeel, a.heel);
    maxPitch = Math.max(maxPitch, Math.abs(a.pitch));
    minUp = Math.min(minUp, a.upY);
    minWet = Math.min(minWet, boat.wetness);
    maxSpeed = Math.max(maxSpeed, boat.speedKmh);
    if (boat.isCapsized && capsizeAt === null) capsizeAt = t;
  }
  const end = attitude(boat);
  boat.dispose();
  return { maxHeel, maxPitch, minUp, minWet, maxSpeed, capsizeAt, endHeel: end.heel, endUp: end.upY };
}

const cases = [
  { name: 'idle', seconds: 10, heading: 0, script: () => ({ throttle: 0, steer: 0 }) },
  { name: 'straight', seconds: 12, heading: 0, script: () => ({ throttle: 1, steer: 0 }) },
  { name: 'hard-left', seconds: 10, heading: 0, script: (t: number) => ({ throttle: 1, steer: t < 2 ? 0 : -1 }) },
  { name: 'hard-right', seconds: 10, heading: 0, script: (t: number) => ({ throttle: 1, steer: t < 2 ? 0 : 1 }) },
  { name: 'beam-idle', seconds: 10, heading: Math.PI / 2, script: () => ({ throttle: 0, steer: 0 }) },
  { name: 'weave', seconds: 12, heading: 0, script: (t: number) => ({ throttle: 1, steer: Math.sin(t * 1.4) }) },
];

const seas = [
  { name: 'normal', scale: 1.0, assists: NORMAL },
  { name: 'realistic', scale: 1.7, assists: REALISTIC },
];

console.log(`ROOT ${root}`);
console.log(['boat', 'sea', 'case', 'maxHeel', 'maxPitch', 'minUp', 'minWet', 'maxKmh', 'capsize', 'rule'].join('\t'));

let failures = 0;
const summary: Record<string, { fails: number; worstHeel: number; worstCase: string }> = {};

for (const spec of ALL_BOATS) {
  summary[spec.id] = { fails: 0, worstHeel: 0, worstCase: '' };
  const heelLimit = WIDE_IDS.has(spec.id) ? 20 : 35;
  for (const sea of seas) {
    for (const c of cases) {
      const r = runCase(spec, sea.scale, sea.assists, c.script, c.seconds, c.heading);
      const reasons: string[] = [];
      if (r.maxHeel > summary[spec.id].worstHeel) {
        summary[spec.id].worstHeel = r.maxHeel;
        summary[spec.id].worstCase = `${sea.name}/${c.name}`;
      }
      if (c.name === 'idle' || c.name === 'straight' || c.name === 'beam-idle') {
        if (r.capsizeAt !== null) reasons.push('capsize');
        if (r.maxHeel >= heelLimit) reasons.push(`heel>=${heelLimit}`);
      }
      if (c.name === 'hard-left' || c.name === 'hard-right' || c.name === 'weave') {
        if (sea.name === 'normal' && r.capsizeAt !== null) reasons.push('normal-turn-capsize');
        if (sea.name === 'realistic' && WIDE_IDS.has(spec.id) && r.capsizeAt !== null) {
          reasons.push('wide-realistic-capsize');
        }
        if (r.capsizeAt !== null && spec.id !== 'canoe' && spec.id !== 'jetski') {
          reasons.push('capsize');
        }
      }
      if (reasons.length) {
        failures++;
        summary[spec.id].fails++;
      }
      const cap = r.capsizeAt !== null ? r.capsizeAt.toFixed(2) : '-';
      console.log([
        spec.id, sea.name, c.name,
        r.maxHeel.toFixed(1), r.maxPitch.toFixed(1), r.minUp.toFixed(3),
        r.minWet.toFixed(2), r.maxSpeed.toFixed(1), cap,
        reasons.length ? reasons.join(',') : 'ok',
      ].join('\t'));
    }
  }
}

console.log('\nSUMMARY');
for (const spec of ALL_BOATS) {
  const s = summary[spec.id];
  const ok = s.fails === 0 ? 'OK' : `FAIL x${s.fails}`;
  console.log(`${ok}\t${spec.id}\tworstHeel=${s.worstHeel.toFixed(1)} @ ${s.worstCase}`);
}

if (failures) {
  console.error(`\n${failures} stability rule failure(s)`);
  process.exit(1);
}
console.log('\nAll stability rules passed');
