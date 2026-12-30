import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let loaderPromise: Promise<GLTFLoader> | null = null;

async function buildLoader(): Promise<GLTFLoader> {
  const loader = new GLTFLoader();
  await MeshoptDecoder.ready;
  loader.setMeshoptDecoder(MeshoptDecoder);

  const ktx2 = new KTX2Loader().setTranscoderPath('/basis/');
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  ktx2.detectSupport(renderer);
  renderer.dispose();
  loader.setKTX2Loader(ktx2);
  return loader;
}

/** Shared glTF loader that can read meshopt geometry and KTX2 textures. */
export function getGltfLoader(): Promise<GLTFLoader> {
  if (!loaderPromise) loaderPromise = buildLoader();
  return loaderPromise;
}

export async function loadGltfScene(url: string): Promise<THREE.Group> {
  const loader = await getGltfLoader();
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std?.map) continue;
      const name = `${mesh.name} ${std.name}`.toLowerCase();
      if (/needle|leaf|leaves|branch|foliage|frond/.test(name) || std.transparent || std.alphaTest > 0) {
        std.transparent = false;
        // Tevy foliage is alpha-masked. If the KTX2 upload loses the alpha
        // channel, a 0.5 cutoff discards the whole card and leaves bare twigs.
        std.alphaTest = 0.12;
        std.depthWrite = true;
        std.side = THREE.DoubleSide;
        std.needsUpdate = true;
      }
    }
  });
  return root;
}
