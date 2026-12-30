import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { presetFor } from '../render/quality';

export class PostProcess {
  private composer: EffectComposer;
  private fxaa: ShaderPass;
  private bloom: UnrealBloomPass;
  private renderer: THREE.WebGLRenderer;
  private width: number;
  private height: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.renderer = renderer;
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    // Threshold sits above the sky's linear brightness so the dome does not bloom white.
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.10,
      0.35,
      1.85,
    );
    this.composer.addPass(this.bloom);

    this.fxaa = new ShaderPass(FXAAShader);
    this.fxaa.uniforms['resolution'].value.set(1 / this.width, 1 / this.height);
    this.composer.addPass(this.fxaa);

    this.composer.addPass(new OutputPass());
  }

  setQuality(level: number) {
    const q = presetFor(level);
    this.bloom.enabled = q.bloom;
    this.bloom.strength = q.bloomStrength;
    this.fxaa.enabled = q.fxaa;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.resize(this.width, this.height);
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    this.fxaa.uniforms['resolution'].value.set(1 / (w * pr), 1 / (h * pr));
    this.bloom.resolution.set(w * pr, h * pr);
  }

  render() {
    this.composer.render();
  }
}
