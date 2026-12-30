import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Analytic terrain: open sea to the south, coastline around z ≈ 240,
 * a winding river heading north inland, islands scattered in the sea.
 * One height function feeds both the visual mesh and the physics collider.
 */

export const WORLD_HALF = 2000;

// river centerline control points (south → north)
const RIVER_CTRL: [number, number][] = [
  [0, 140], [10, 300], [45, 480], [-30, 660], [-70, 860],
  [0, 1060], [70, 1260], [30, 1480], [-40, 1700], [0, 1950],
];

const ISLANDS: { x: number; z: number; r: number; h: number }[] = [
  { x: -450, z: -350, r: 130, h: 14 },
  { x: 380, z: -600, r: 90, h: 9 },
  { x: -180, z: -850, r: 70, h: 7 },
  { x: 650, z: -200, r: 110, h: 11 },
  { x: -800, z: -700, r: 160, h: 16 },
  { x: 150, z: -1200, r: 100, h: 10 },
];

// densely sampled river polyline for distance queries
const riverPts: [number, number][] = (() => {
  const pts: [number, number][] = [];
  const c = RIVER_CTRL;
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(i - 1, 0)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(i + 2, c.length - 1)];
    for (let t = 0; t < 1; t += 0.05) {
      pts.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  return pts;
})();

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - 3 * p2 + p0 - p3) * t3);
}

export function riverPoint(t: number): [number, number] {
  const i = Math.min(Math.floor(t * (riverPts.length - 1)), riverPts.length - 1);
  return riverPts[i];
}

function distToRiver(x: number, z: number): number {
  if (z < 100) return 1e9;
  let best = 1e9;
  for (const [px, pz] of riverPts) {
    const dx = x - px, dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

export function terrainHeight(x: number, z: number): number {
  // land rises northwards from the coast at z ≈ 240
  let h = Math.min((z - 240) * 0.055, 26);

  // rolling hills, only inland
  const inland = THREE.MathUtils.clamp((z - 270) / 260, 0, 1);
  h += inland * (
    Math.sin(x * 0.011 + 0.8) * Math.cos(z * 0.009 + 2.1) * 5 +
    Math.sin(x * 0.027 + 4.0) * Math.sin(z * 0.023 + 1.3) * 2.0
  );

  // carve the river channel
  const d = distToRiver(x, z);
  if (d < 130) {
    const bed = -3.2 + Math.pow(Math.min(d / 42, 1), 2) * 34;
    h = Math.min(h, bed);
  }

  // sea floor
  h = Math.max(h, -9);

  // islands rise out of the sea
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const ih = isl.h * Math.exp(-(dx * dx + dz * dz) / (isl.r * isl.r)) - 1.6;
    if (ih > h) h = ih;
  }
  return h;
}

const WET_SAND   = new THREE.Color(0xc4a86a);
const DRY_SAND   = new THREE.Color(0xe8d4a0);
const LOW_GRASS  = new THREE.Color(0x4caf50);
const MID_GRASS  = new THREE.Color(0x558b2f);
const ROCK       = new THREE.Color(0x7e7e74);
const DARK_ROCK  = new THREE.Color(0x5a5a52);
const SEABED     = new THREE.Color(0x6e6240);

const { clamp } = THREE.MathUtils;

export function buildTerrainMesh(segments = 280): THREE.Mesh {
  const size = WORLD_HALF * 2;
  const geo  = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos    = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    if      (h < -1.0) c.copy(SEABED);
    else if (h <  0.4) c.copy(SEABED).lerp(WET_SAND,  clamp((h + 1.0) / 1.4, 0, 1));
    else if (h <  1.8) c.copy(WET_SAND).lerp(DRY_SAND,  clamp((h - 0.4) / 1.4, 0, 1));
    else if (h <  4.0) c.copy(DRY_SAND).lerp(LOW_GRASS,  clamp((h - 1.8) / 2.2, 0, 1));
    else if (h < 10.0) c.copy(LOW_GRASS).lerp(MID_GRASS,  clamp((h - 4.0) / 6.0, 0, 1));
    else if (h < 16.0) c.copy(MID_GRASS).lerp(ROCK,       clamp((h - 10.0) / 6.0, 0, 1));
    else               c.copy(ROCK).lerp(DARK_ROCK,         clamp((h - 16.0) / 6.0, 0, 1));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.0 }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

/** Collider grid matches the visual mesh default (280) so shoreline contact follows the drawn terrain. Heights still come from `terrainHeight`. */
export function buildTerrainCollider(world: RAPIER.World, segments = 280) {
  const size = WORLD_HALF * 2;
  const n = segments + 1;
  const vertices = new Float32Array(n * n * 3);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = -WORLD_HALF + (ix / segments) * size;
      const z = -WORLD_HALF + (iz / segments) * size;
      const o = (iz * n + ix) * 3;
      vertices[o] = x;
      vertices[o + 1] = terrainHeight(x, z);
      vertices[o + 2] = z;
    }
  }
  const indices = new Uint32Array(segments * segments * 6);
  let k = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * n + ix, b = a + 1, c2 = a + n, d = c2 + 1;
      indices[k++] = a; indices[k++] = c2; indices[k++] = b;
      indices[k++] = b; indices[k++] = c2; indices[k++] = d;
    }
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(0.8), body);

  // outer walls so nobody sails off the map
  const wall = WORLD_HALF - 30;
  for (const [x, z, hx, hz] of [
    [0, -wall, wall, 2], [0, wall, wall, 2], [-wall, 0, 2, wall], [wall, 0, 2, wall],
  ] as const) {
    const wb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 30, hz), wb);
  }
}
