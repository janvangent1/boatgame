import * as THREE from 'three';
import { DriveAssists } from '../boats/Boat';
import { GerstnerWaves } from '../water/GerstnerWaves';
import { terrainHeight, riverPoint } from '../world/Terrain';

export type PowerUpKind = 'boost' | 'superboost' | 'shield' | 'calm' | 'timebonus' | 'anchor';

export interface PowerUpSpawnConfig { x: number; z: number; kind: PowerUpKind; }

export interface PowerUpEffect {
  kind: PowerUpKind;
  timeLeft: number;
  totalTime: number;
}

const DURATIONS: Record<PowerUpKind, number> = {
  boost: 5, superboost: 3, shield: 5, calm: 6, timebonus: 0, anchor: 4,
};

const HEX: Record<PowerUpKind, number> = {
  boost: 0xff6600, superboost: 0xffcc00, shield: 0x2196f3,
  calm: 0x4caf50, timebonus: 0xffd700, anchor: 0x78909c,
};

export const LABELS: Record<PowerUpKind, string> = {
  boost: '⚡ BOOST', superboost: '🚀 SUPER BOOST', shield: '🛡 SHIELD',
  calm: '🌊 CALM SEA', timebonus: '⏱ TIME BONUS', anchor: '⚓ ANCHOR',
};

export const CSS_COLORS: Record<PowerUpKind, string> = {
  boost: '#ff6600', superboost: '#ffcc00', shield: '#2196f3',
  calm: '#4caf50', timebonus: '#ffd700', anchor: '#78909c',
};

// All positions in the central sea corridor (x ∈ [-200,200], z < -100),
// well away from all six islands so terrain stays below -1 m everywhere.
const SEA_PICKUPS: PowerUpSpawnConfig[] = [
  { x:  20,  z:  -80, kind: 'boost'      },
  { x: -70,  z: -160, kind: 'shield'     },
  { x: 140,  z: -240, kind: 'boost'      },
  { x: -120, z: -330, kind: 'calm'       },
  { x:  60,  z: -420, kind: 'boost'      },
  { x: -50,  z: -500, kind: 'superboost' },
  { x: 170,  z: -470, kind: 'anchor'     },
  { x: -160, z: -580, kind: 'boost'      },
  { x:  90,  z: -640, kind: 'shield'     },
  { x:  10,  z: -720, kind: 'timebonus'  },
  { x: -80,  z: -800, kind: 'boost'      },
  { x: 130,  z: -770, kind: 'superboost' },
  { x: -180, z: -450, kind: 'calm'       },
  { x: -30,  z: -280, kind: 'boost'      },
];

/** Build power-up positions including river spawns via riverPoint(). */
export function makePowerRacePickups(): PowerUpSpawnConfig[] {
  const river = [
    { t: 0.14, kind: 'boost'  as PowerUpKind },
    { t: 0.38, kind: 'shield' as PowerUpKind },
  ].map(({ t, kind }) => { const [x, z] = riverPoint(t); return { x, z, kind }; });

  // Safety filter: skip any position shallower than 1 m (near island slopes / beaches).
  return [...SEA_PICKUPS, ...river].filter(c => terrainHeight(c.x, c.z) < -1.0);
}

const COLLECT_R2 = 7 * 7;

interface Pickup {
  cfg: PowerUpSpawnConfig;
  obj: THREE.Group;
  collected: boolean;
  phase: number;
}

export class PowerUpSystem {
  group = new THREE.Group();
  private pickups: Pickup[] = [];
  effect: PowerUpEffect | null = null;

  reset(configs: PowerUpSpawnConfig[]) {
    this.dispose();
    for (const cfg of configs) {
      const obj = buildPickupMesh(HEX[cfg.kind]);
      obj.position.set(cfg.x, 0, cfg.z);
      this.group.add(obj);
      this.pickups.push({ cfg, obj, collected: false, phase: Math.random() * Math.PI * 2 });
    }
  }

  checkCollection(pos: THREE.Vector3): PowerUpKind | null {
    for (const p of this.pickups) {
      if (p.collected) continue;
      const dx = pos.x - p.cfg.x, dz = pos.z - p.cfg.z;
      if (dx * dx + dz * dz < COLLECT_R2) {
        p.collected = true;
        p.obj.visible = false;
        return p.cfg.kind;
      }
    }
    return null;
  }

  activate(kind: PowerUpKind) {
    const t = DURATIONS[kind];
    if (t > 0) this.effect = { kind, timeLeft: t, totalTime: t };
  }

  getAssists(base: DriveAssists): DriveAssists {
    if (!this.effect) return base;
    switch (this.effect.kind) {
      case 'boost':      return { ...base, speedScale: base.speedScale * 1.8 };
      case 'superboost': return { ...base, speedScale: base.speedScale * 2.5 };
      case 'shield':     return { ...base, antiCapsize: true };
      case 'anchor':     return { ...base, speedScale: base.speedScale * 0.25 };
      default:           return base;
    }
  }

  getSeaScale(base: number): number {
    return this.effect?.kind === 'calm' ? base * 0.2 : base;
  }

  update(dt: number, waves: GerstnerWaves) {
    for (const p of this.pickups) {
      if (p.collected) continue;
      p.phase += dt;
      p.obj.position.y = waves.getHeight(p.cfg.x, p.cfg.z) + 0.9 + Math.sin(p.phase * 1.8) * 0.28;
      p.obj.rotation.y += dt * 1.4;
    }
    if (this.effect) {
      this.effect.timeLeft -= dt;
      if (this.effect.timeLeft <= 0) this.effect = null;
    }
  }

  dispose() {
    for (const p of this.pickups) p.obj.removeFromParent();
    this.pickups = [];
    this.effect = null;
  }
}

function buildPickupMesh(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.25, metalness: 0.5, emissive: color, emissiveIntensity: 0.55,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), mat);
  box.castShadow = true;
  const ringMat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 1.8, roughness: 0.1,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.1, 12, 36), ringMat);
  ring.rotation.x = Math.PI / 2;
  g.add(box, ring);
  return g;
}
