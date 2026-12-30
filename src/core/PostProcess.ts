import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class PostProcess {
  private composer: EffectComposer;
  private fxaa: ShaderPass;
  private bloom: UnrealBloomPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    // Bloom: makes sharp GGX sun glints and foam crests glow
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,  // strength
      0.50,  // radius
      0.92,  // threshold — only the very brightest specular peaks
    );
    this.composer.addPass(this.bloom);

    // FXAA — removes jaggies without a full MSAA pass
    this.fxaa = new ShaderPass(FXAAShader);
    this.fxaa.uniforms['resolution'].value.set(
      1 / window.innerWidth,
      1 / window.innerHeight,
    );
    this.composer.addPass(this.fxaa);

    // OutputPass handles final tone-mapping + sRGB conversion
    this.composer.addPass(new OutputPass());
  }

  resize(w: number, h: number) {
    this.composer.setSize(w, h);
    this.fxaa.uniforms['resolution'].value.set(1 / w, 1 / h);
    this.bloom.resolution.set(w, h);
  }

  render() {
    this.composer.render();
  }
}
