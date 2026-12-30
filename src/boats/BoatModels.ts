import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BoatSpec } from './BoatSpec';

export const BOAT_MODEL_IDS: BoatSpec['id'][] = [
  'speedboat', 'jetski', 'catamaran', 'cruiseship',
  'containership', 'fishingboat', 'canoe', 'duckboat',
];

export const ENV_MODEL_IDS = ['trees', 'dock', 'buoy', 'harbour', 'driver'] as const;
export type EnvModelId = typeof ENV_MODEL_IDS[number];

const boatCache = new Map<BoatSpec['id'], THREE.Group>();
const envCache = new Map<EnvModelId, THREE.Group>();
const loader = new GLTFLoader();

let boatPreload: Promise<void> | null = null;
let envPreload: Promise<void> | null = null;

function assetUrl(path: string): string {
  return `/${path}`.replace(/\/{2,}/g, '/');
}

function loadGltf(url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        resolve(root);
      },
      undefined,
      (err) => reject(err),
    );
  });
}

async function loadInto<K extends string>(
  id: K,
  url: string,
  cache: Map<K, THREE.Group>,
): Promise<void> {
  if (cache.has(id)) return;
  try {
    const scene = await loadGltf(url);
    cache.set(id, scene);
  } catch (err) {
    console.warn(`[BoatModels] missing ${url}, procedural fallback will be used`, err);
  }
}

/** Load all boat GLBs. Safe to call more than once. Missing files are skipped. */
export function preloadBoatModels(): Promise<void> {
  if (!boatPreload) {
    boatPreload = Promise.all(
      BOAT_MODEL_IDS.map((id) => loadInto(id, assetUrl(`models/boats/${id}.glb`), boatCache)),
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
