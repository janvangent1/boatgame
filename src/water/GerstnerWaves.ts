/**
 * Gerstner (trochoidal) wave field — the single source of truth for water height.
 * The exact same wave parameters are fed to the ocean vertex shader, so what
 * you see is what the physics feels.
 */

export const MAX_WAVES = 8;
const G = 9.81;

export interface Wave {
  dirX: number;
  dirZ: number;
  amplitude: number; // metres
  k: number;         // wavenumber 2π/λ
  omega: number;     // angular frequency (deep-water dispersion)
  q: number;         // steepness 0..1
}

/** 0 → flat (river / near coast), 1 → open sea. Mirrored in GLSL (seaMask). */
export function seaMask(x: number, z: number): number {
  // Land/river side is z > ~250 (see Terrain). Waves die towards the coast.
  const t = (z - 60) / (250 - 60);
  const s = Math.min(1, Math.max(0, t));
  return 1 - s * s * (3 - 2 * s);
}

export class GerstnerWaves {
  waves: Wave[] = [];
  time = 0;
  /** global sea-state multiplier (difficulty): 0.3 calm … 1.8 rough */
  amplitudeScale = 1.0;

  constructor(windDirectionRad = Math.PI * 0.15) {
    // Spread of wavelengths from short chop to long swell.
    const defs = [
      { len: 52, amp: 0.55, spread: 0.0 },
      { len: 31, amp: 0.32, spread: 0.6 },
      { len: 23, amp: 0.22, spread: -0.8 },
      { len: 16, amp: 0.14, spread: 1.1 },
      { len: 11, amp: 0.09, spread: -0.4 },
      { len: 7.5, amp: 0.055, spread: 0.9 },
      { len: 5.2, amp: 0.032, spread: -1.3 },
      { len: 3.6, amp: 0.02, spread: 0.3 },
    ];
    const steep = 0.62; // global steepness budget
    for (const d of defs) {
      const a = windDirectionRad + d.spread;
      const k = (Math.PI * 2) / d.len;
      this.waves.push({
        dirX: Math.cos(a),
        dirZ: Math.sin(a),
        amplitude: d.amp,
        k,
        omega: Math.sqrt(G * k),
        q: steep / (k * d.amp * defs.length),
      });
    }
  }

  update(dt: number) {
    this.time += dt;
  }

  /** Forward Gerstner displacement of a rest-position point (x, z). */
  displace(x: number, z: number, out: { dx: number; dy: number; dz: number }) {
    const mask = seaMask(x, z) * this.amplitudeScale;
    let dx = 0, dy = 0, dz = 0;
    for (const w of this.waves) {
      const a = w.amplitude * mask;
      if (a < 1e-5) continue;
      const phase = w.k * (w.dirX * x + w.dirZ * z) - w.omega * this.time;
      const c = Math.cos(phase), s = Math.sin(phase);
      dx += w.q * a * w.dirX * c;
      dz += w.q * a * w.dirZ * c;
      dy += a * s;
    }
    out.dx = dx; out.dy = dy; out.dz = dz;
  }

  private _tmp = { dx: 0, dy: 0, dz: 0 };

  /**
   * True water surface height at world (x, z).
   * Gerstner waves displace horizontally, so we invert with fixed-point iteration.
   */
  getHeight(x: number, z: number): number {
    let px = x, pz = z;
    for (let i = 0; i < 3; i++) {
      this.displace(px, pz, this._tmp);
      px = x - this._tmp.dx;
      pz = z - this._tmp.dz;
    }
    this.displace(px, pz, this._tmp);
    return this._tmp.dy;
  }

  /** Approximate vertical velocity of the surface (for damping realism). */
  getSurfaceVelocityY(x: number, z: number): number {
    const e = 0.05;
    const t0 = this.time;
    const h0 = this.getHeight(x, z);
    this.time = t0 + e;
    const h1 = this.getHeight(x, z);
    this.time = t0;
    return (h1 - h0) / e;
  }
}
