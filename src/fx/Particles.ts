import * as THREE from 'three';

/**
 * One pooled point-sprite system for wake foam, bow spray and confetti.
 */

const MAX = 1200;

export class Particles {
  points: THREE.Points;
  private positions = new Float32Array(MAX * 3);
  private colors = new Float32Array(MAX * 3);
  private sizes = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private gravity = new Float32Array(MAX);
  private next = 0;
  private geo: THREE.BufferGeometry;

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float size;
        varying vec3 vColor;
        varying float vSize;
        void main() {
          vColor = color;
          vSize = size;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * 320.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vSize;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float n = hash(floor(gl_PointCoord * 9.0));
          float r = length(p * vec2(1.0, 1.18));
          float a = smoothstep(0.50, 0.10, r + n * 0.08);
          a *= 0.55 + 0.45 * hash(gl_PointCoord * 17.0);
          if (vSize <= 0.001 || a < 0.03) discard;
          vec3 foam = mix(vColor, vec3(0.78, 0.88, 0.93), 0.22);
          gl_FragColor = vec4(foam, a * 0.62);
        }
      `,
      vertexColors: true,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.life.fill(-1);
  }

  spawn(
    pos: THREE.Vector3, vel: THREE.Vector3, color: THREE.Color,
    size: number, life: number, gravity = 0, spread = 0.5
  ) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.positions[i * 3] = pos.x;
    this.positions[i * 3 + 1] = pos.y;
    this.positions[i * 3 + 2] = pos.z;
    this.vel[i * 3] = vel.x + (Math.random() - 0.5) * spread;
    this.vel[i * 3 + 1] = vel.y + (Math.random() - 0.5) * spread;
    this.vel[i * 3 + 2] = vel.z + (Math.random() - 0.5) * spread;
    this.colors[i * 3] = color.r;
    this.colors[i * 3 + 1] = color.g;
    this.colors[i * 3 + 2] = color.b;
    this.sizes[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.gravity[i] = gravity;
  }

  confetti(pos: THREE.Vector3) {
    const c = new THREE.Color();
    for (let i = 0; i < 60; i++) {
      c.setHSL(Math.random(), 0.9, 0.6);
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        4 + Math.random() * 8,
        (Math.random() - 0.5) * 10
      );
      this.spawn(pos, v, c, 0.5 + Math.random() * 0.5, 1.4 + Math.random() * 0.8, -12, 0.5);
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] < 0) { this.sizes[i] = 0; continue; }
      this.life[i] -= dt;
      if (this.life[i] < 0) { this.sizes[i] = 0; continue; }
      this.vel[i * 3 + 1] += this.gravity[i] * dt;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      // fade out by shrinking
      const frac = this.life[i] / this.maxLife[i];
      this.sizes[i] *= frac > 0.4 ? 1 : 0.95;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}
