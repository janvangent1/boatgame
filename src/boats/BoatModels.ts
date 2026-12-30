import * as THREE from 'three';
import { ALL_BOATS, BoatSpec } from './BoatSpec';
import { loadGltfScene } from '../render/gltf';

export const BOAT_MODEL_IDS: BoatSpec['id'][] = [
  'speedboat', 'jetski', 'catamaran', 'cruiseship',
  'containership', 'fishingboat', 'canoe', 'duckboat',
];

export const ENV_MODEL_IDS = ['trees', 'dock', 'buoy', 'harbour', 'driver'] as const;
export type EnvModelId = typeof ENV_MODEL_IDS[number];

/** Tevy boats arrive at real-world metres, Y-up, bow toward +Z. */
const REAL_SCALE_IDS = new Set<BoatSpec['id']>([
  'speedboat', 'jetski', 'cruiseship', 'containership', 'fishingboat', 'canoe',
]);

const boatCache = new Map<BoatSpec['id'], THREE.Group>();
const envCache = new Map<EnvModelId, THREE.Group>();

let boatPreload: Promise<void> | null = null;
let envPreload: Promise<void> | null = null;

function assetUrl(path: string): string {
  return `/${path}`.replace(/\/{2,}/g, '/');
}

function specById(id: BoatSpec['id']): BoatSpec {
  return ALL_BOATS.find((s) => s.id === id) ?? ALL_BOATS[0];
}

function hullBottom(spec: BoatSpec): number {
  return spec.probes[0]?.y ?? -spec.halfExtents.y;
}

function fitRealScaleBoat(root: THREE.Group, spec: BoatSpec): THREE.Group {
  const wrap = new THREE.Group();
  wrap.name = spec.id;
  root.rotation.y = Math.PI;
  wrap.add(root);
  wrap.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrap);
  const size = box.getSize(new THREE.Vector3());
  const targetLen = spec.halfExtents.z * 2;
  const scale = targetLen / Math.max(size.z, 0.001);
  wrap.scale.setScalar(scale);
  wrap.updateMatrixWorld(true);

  const fitted = new THREE.Box3().setFromObject(wrap);
  const center = fitted.getCenter(new THREE.Vector3());
  wrap.position.x -= center.x;
  wrap.position.z -= center.z;
  wrap.position.y += hullBottom(spec) - fitted.min.y;
  wrap.updateMatrixWorld(true);

  if (spec.id === 'canoe') {
    const oar = wrap.getObjectByName('oar_L') ?? wrap.getObjectByName('oar_R');
    if (oar) oar.name = 'paddle';
  }

  if (spec.id === 'cruiseship' || spec.id === 'containership') {
    const top = new THREE.Box3().setFromObject(wrap);
    const y = top.max.y - 0.15;
    const z0 = spec.id === 'cruiseship' ? 2.2 : 4.6;
    for (const [name, z] of [['funnel_0', z0], ['funnel_1', z0 + 0.4]] as const) {
      const empty = new THREE.Object3D();
      empty.name = name;
      empty.position.set(0, y, z);
      wrap.add(empty);
    }
  }

  return wrap;
}

async function loadInto<K extends string>(
  id: K,
  url: string,
  cache: Map<K, THREE.Group>,
  fit?: (root: THREE.Group) => THREE.Group,
): Promise<void> {
  if (cache.has(id)) return;
  try {
    const scene = await loadGltfScene(url);
    cache.set(id, fit ? fit(scene) : scene);
  } catch (err) {
    console.warn(`[BoatModels] missing ${url}, procedural fallback will be used`, err);
  }
}

/** Load all boat GLBs. Safe to call more than once. Missing files are skipped. */
export function preloadBoatModels(): Promise<void> {
  if (!boatPreload) {
    boatPreload = Promise.all(
      BOAT_MODEL_IDS.map((id) => loadInto(
        id,
        assetUrl(`models/boats/${id}.glb`),
        boatCache,
        REAL_SCALE_IDS.has(id) ? (root) => fitRealScaleBoat(root, specById(id)) : undefined,
      )),
    ).then(() => undefined);
  }
  return boatPreload;
}

/** Load environment GLBs (trees, dock, buoy, harbour, driver). */
export function preloadEnvModels(): Promise<void> {
  if (!envPreload) {
    envPreload = Promise.all(
      ENV_MODEL_IDS.map((id) => loadInto(id, assetUrl(`models/env/${id}.glb`), envCache)),
    ).then(() => undefined);
  }
  return envPreload;
}

export function hasBoatModel(id: BoatSpec['id']): boolean {
  return boatCache.has(id);
}

export function getEnvModel(id: EnvModelId): THREE.Group | null {
  const src = envCache.get(id);
  return src ? cloneHierarchy(src) : null;
}

function cloneMaterial(mat: THREE.Material): THREE.Material {
  const cloned = mat.clone();
  cloned.needsUpdate = true;
  return cloned;
}

function cloneHierarchy(src: THREE.Object3D): THREE.Group {
  const cloned = src.clone(true);
  cloned.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    if (Array.isArray(obj.material)) obj.material = obj.material.map(cloneMaterial);
    else if (obj.material) obj.material = cloneMaterial(obj.material);
  });
  if (cloned instanceof THREE.Group) return cloned;
  const wrap = new THREE.Group();
  wrap.add(cloned);
  return wrap;
}

function tintPaint(root: THREE.Object3D, spec: BoatSpec): void {
  if (REAL_SCALE_IDS.has(spec.id)) return;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || !('color' in mat)) continue;
      const name = (mat.name || '').toLowerCase();
      const colored = mat as THREE.MeshStandardMaterial;
      if (name.includes('accent')) colored.color.setHex(spec.accentColor);
      else if (name.includes('paint') || name.includes('hull')) colored.color.setHex(spec.color);
    }
  });
}

/** Clone a preloaded boat, tint paint/hull materials, or return null if unavailable. */
export function cloneLoadedBoatModel(spec: BoatSpec): THREE.Group | null {
  const src = boatCache.get(spec.id);
  if (!src) return null;
  const cloned = cloneHierarchy(src);
  cloned.name = spec.id;
  tintPaint(cloned, spec);
  return cloned;
}
