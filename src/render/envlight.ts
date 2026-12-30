import * as THREE from 'three';

/**
 * Image-based lighting from the sky dome (PMREM). Gives hulls a sky reflection
 * without a WebGPU path. Skipped automatically on low quality by the caller.
 */

export interface EnvLight {
  texture: THREE.Texture;
  dispose(): void;
}

export function buildEnvLight(
  renderer: THREE.WebGLRenderer,
  sky: THREE.Object3D,
): EnvLight {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const clone = sky.clone();
  clone.position.set(0, 0, 0);
  envScene.add(clone);

  const target = pmrem.fromScene(envScene, 0.04, 0.1, 100000);
  pmrem.dispose();

  return {
    texture: target.texture,
    dispose() {
      target.dispose();
    },
  };
}

export function applyEnvLight(scene: THREE.Scene, env: EnvLight | null): void {
  scene.environment = env?.texture ?? null;
  scene.environmentIntensity = env ? 0.85 : 1;
}
