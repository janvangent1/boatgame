import * as THREE from 'three';
import { BoatSpec } from './BoatSpec';
import { cloneLoadedBoatModel } from './BoatModels';

export { preloadBoatModels, preloadEnvModels, getEnvModel } from './BoatModels';

/**
 * Procedural boat models with clearcoat paint materials.
 * Hull bottom sits at the spec's probe depth; model faces -Z forward.
 */

// ── materials ─────────────────────────────────────────────────────────────────

function paintMat(color: number, roughness = 0.14): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
}

function matteMat(color: number, roughness = 0.75): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.0 });
}

function chromeMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xd4d4d4, roughness: 0.08, metalness: 0.92 });
}

function glassMat(color = 0x90caf9): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.05,
    metalness: 0.0,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
}

// ── hull geometry ─────────────────────────────────────────────────────────────

/**
 * Pointed-bow extruded hull. Bow towards -Z.
 * Hull bottom is pinned exactly at `bottomY` in local space.
 */
function hullGeometry(
  halfW: number, halfL: number, depth: number,
  bottomY: number, bowFraction = 0.45,
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const bow      = -halfL;
  const bowStart = -halfL + halfL * 2 * bowFraction * 0.5;
  s.moveTo(-halfW, halfL);
  s.lineTo(-halfW, bowStart);
  s.quadraticCurveTo(-halfW * 0.88, bow + 0.35, 0, bow);
  s.quadraticCurveTo( halfW * 0.88, bow + 0.35, halfW, bowStart);
  s.lineTo(halfW, halfL);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.42,
    bevelSize: halfW * 0.22,
    bevelSegments: 3,
  });
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, bottomY - geo.boundingBox!.min.y, 0);
  return geo;
}

/** Symmetric hull pointed at both ends — canoe-style. */
function canoeHullGeometry(halfW: number, halfL: number, depth: number, bottomY: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -halfL);
  s.quadraticCurveTo(halfW, -halfL * 0.42, halfW, 0);
  s.quadraticCurveTo(halfW, halfL * 0.42, 0, halfL);
  s.quadraticCurveTo(-halfW, halfL * 0.42, -halfW, 0);
  s.quadraticCurveTo(-halfW, -halfL * 0.42, 0, -halfL);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.42,
    bevelSize: halfW * 0.22,
    bevelSegments: 3,
  });
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, bottomY - geo.boundingBox!.min.y, 0);
  return geo;
}

// ── driver figure ─────────────────────────────────────────────────────────────

function driver(skinTone = 0xffcc80, shirtColor = 0x1565c0): THREE.Group {
  const g = new THREE.Group();
  const bodyMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.18, 0.32, 6, 16),
    matteMat(shirtColor, 0.85),
  );
  bodyMesh.position.y = 0.36;
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 18), matteMat(skinTone, 0.75));
  headMesh.position.y = 0.79;
  // helmet / cap
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    matteMat(0xd32f2f, 0.65),
  );
  cap.position.y = 0.82;
  // life vest straps suggestion — two thin strips
  const vestMat = matteMat(0xf57c00, 0.8);
  for (const x of [-0.12, 0.12]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.2), vestMat);
    strap.position.set(x, 0.45, 0);
    g.add(strap);
  }
  g.add(bodyMesh, headMesh, cap);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

// ── cylinder helper ───────────────────────────────────────────────────────────

function cyl(rt: number, rb: number, h: number, mat: THREE.Material, segs = 20): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  m.castShadow = true;
  return m;
}

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ── speedboat ─────────────────────────────────────────────────────────────────

function buildSpeedboat(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(hullGeometry(0.95, 2.50, 0.52, -0.55), paintMat(spec.color));
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // deck — slightly recessed stripe along the top
  const deck = new THREE.Mesh(hullGeometry(0.78, 2.20, 0.06, 0.38), paintMat(spec.accentColor, 0.55));
  g.add(deck);

  // cockpit opening (dark interior)
  const cockpit = box(1.15, 0.18, 1.6, matteMat(0x212121, 0.95));
  cockpit.position.set(0, 0.46, 0.5);
  g.add(cockpit);

  // windshield (angled, tinted glass)
  const shield = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.38, 0.07), glassMat(0x7ecbf5));
  shield.position.set(0, 0.74, -0.62);
  shield.rotation.x = -0.38;
  g.add(shield);

  // two seats
  for (const [z, w] of [[0.18, 1.1], [1.05, 1.1]] as const) {
    const seat = box(w, 0.14, 0.48, matteMat(0x4e342e, 0.85));
    seat.position.set(0, 0.64, z);
    g.add(seat);
    // seatback
    const back = box(w, 0.32, 0.08, matteMat(0x3e2723, 0.85));
    back.position.set(0, 0.78, z - 0.22);
    back.rotation.x = 0.18;
    g.add(back);
  }

  // engine cover (stern) with chrome trim
  const engCover = box(1.08, 0.30, 0.72, paintMat(spec.color, 0.20));
  engCover.position.set(0, 0.65, 2.05);
  g.add(engCover);

  // outboard motor
  const motorBody = cyl(0.14, 0.12, 0.48, matteMat(0x263238, 0.4));
  motorBody.position.set(0, 0.30, 2.52);
  const propHub = cyl(0.07, 0.07, 0.12, chromeMat());
  propHub.rotation.x = Math.PI / 2;
  propHub.position.set(0, 0.08, 2.62);
  g.add(motorBody, propHub);

  // chrome bow cleats
  for (const x of [-0.5, 0.5]) {
    const cleat = cyl(0.04, 0.04, 0.12, chromeMat());
    cleat.rotation.z = Math.PI / 2;
    cleat.position.set(x, 0.44, -2.1);
    g.add(cleat);
  }

  const d = driver(0xffcc80, 0x1565c0);
  d.position.set(0, 0.60, 0.45);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── jetski ────────────────────────────────────────────────────────────────────

function buildJetski(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();

  // hull — narrow, with a distinctive nose scoop
  const hull = new THREE.Mesh(hullGeometry(0.50, 1.35, 0.36, -0.45, 0.58), paintMat(spec.color));
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // deck / gunwale stripe
  const topDeck = new THREE.Mesh(hullGeometry(0.38, 1.15, 0.07, 0.18, 0.55), paintMat(spec.accentColor, 0.45));
  g.add(topDeck);

  // seat — padded capsule shape
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.02, 6, 16), matteMat(spec.accentColor === 0x263238 ? 0x1a237e : 0x37474f, 0.80));
  seat.rotation.x = Math.PI / 2;
  seat.position.set(0, 0.36, 0.22);
  g.add(seat);

  // handlebar stem (chrome)
  const stem = cyl(0.045, 0.045, 0.50, chromeMat());
  stem.position.set(0, 0.55, -0.76);
  stem.rotation.x = 0.48;
  g.add(stem);

  const bar = cyl(0.035, 0.035, 0.70, chromeMat());
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.78, -0.90);
  g.add(bar);

  // rubber grips on bar ends
  for (const x of [-0.32, 0.32]) {
    const grip = cyl(0.048, 0.048, 0.09, matteMat(0x212121, 0.90));
    grip.rotation.z = Math.PI / 2;
    grip.position.set(x, 0.78, -0.90);
    g.add(grip);
  }

  // front intake scoop (decorative)
  const scoop = box(0.55, 0.12, 0.22, matteMat(0x37474f, 0.55));
  scoop.position.set(0, 0.08, -1.22);
  g.add(scoop);

  const d = driver(0xffaa66, 0x00695c);
  d.scale.setScalar(0.88);
  d.position.set(0, 0.42, 0.30);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── catamaran ─────────────────────────────────────────────────────────────────

function buildCatamaran(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();

  // twin hulls
  for (const x of [-1.55, 1.55]) {
    const hull = new THREE.Mesh(hullGeometry(0.42, 2.90, 0.52, -0.70, 0.50), paintMat(spec.color));
    hull.position.x = x;
    hull.castShadow = hull.receiveShadow = true;
    g.add(hull);
    // hull stripe
    const stripe = new THREE.Mesh(hullGeometry(0.30, 2.70, 0.06, 0.18, 0.50), paintMat(spec.accentColor, 0.55));
    stripe.position.x = x;
    g.add(stripe);
  }

  // bridgedeck platform
  const deck = box(3.60, 0.14, 4.60, paintMat(spec.accentColor, 0.60));
  deck.position.y = 0.30;
  g.add(deck);

  // cabin body
  const cabin = box(2.45, 0.90, 2.25, paintMat(0xfafafa, 0.40));
  cabin.position.set(0, 0.87, 0.30);
  g.add(cabin);

  // window strip (darker tinted glass)
  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.47, 0.36, 1.85), glassMat(0x37aee8));
  windows.position.set(0, 0.98, 0.30);
  g.add(windows);

  // roof with slight overhang
  const roof = box(2.75, 0.10, 2.55, paintMat(spec.color, 0.28));
  roof.position.set(0, 1.37, 0.30);
  g.add(roof);

  // railing system
  const railMat = chromeMat();
  for (let i = 0; i < 7; i++) {
    const z = -2.5 + i * 0.9;
    for (const x of [-1.72, 1.72]) {
      const post = cyl(0.028, 0.028, 0.50, railMat, 6);
      post.position.set(x, 0.57, z);
      g.add(post);
    }
  }
  // side rails (horizontal tubes)
  for (const x of [-1.72, 1.72]) {
    const rail = cyl(0.022, 0.022, 5.6, railMat, 6);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x, 0.80, -0.25);
    g.add(rail);
  }

  // navigation lights
  const greenLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x00e676, emissive: 0x00e676, emissiveIntensity: 2.0 }),
  );
  greenLight.position.set(1.80, 0.36, -2.80);
  const redLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xff1744, emissiveIntensity: 2.0 }),
  );
  redLight.position.set(-1.80, 0.36, -2.80);
  const mastLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.5 }),
  );
  mastLight.position.set(0, 1.82, 0.3);
  // mast
  const mast = cyl(0.03, 0.03, 1.1, chromeMat(), 6);
  mast.position.set(0, 1.65, 0.3);
  g.add(greenLight, redLight, mastLight, mast);

  const d = driver(0xffe0bd, 0x0d47a1);
  d.position.set(0, 0.44, -1.55);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── cruise ship ───────────────────────────────────────────────────────────────

function buildCruiseship(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const white = paintMat(0xfafafa, 0.35);
  const hullPaint = paintMat(spec.color, 0.40);

  // hull — very wide, blunt bow
  const hull = new THREE.Mesh(hullGeometry(2.70, 6.80, 1.40, -0.90, 0.25), hullPaint);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // white freeboard above waterline
  const freeboard = box(5.56, 0.65, 13.8, white);
  freeboard.position.set(0, 0.62, 0);
  g.add(freeboard);

  // superstructure decks (tapering upward)
  const decks: [number, number, number, number][] = [
    [5.40, 1.70, 13.4, 1.75],
    [5.00, 1.55, 11.6, 3.35],
    [4.40, 1.45,  9.4, 4.88],
  ];
  for (const [w, h, d, y] of decks) {
    const dk = box(w, h, d, white);
    dk.position.set(0, y, 0);
    g.add(dk);
  }

  // bridge (forward, top)
  const bridge = box(3.80, 1.20, 3.40, white);
  bridge.position.set(0, 6.20, -3.0);
  g.add(bridge);

  // bridge windows — panoramic strip
  const bWin = new THREE.Mesh(new THREE.BoxGeometry(3.82, 0.62, 3.10), glassMat(0x90caf9));
  bWin.position.set(0, 6.16, -3.0);
  g.add(bWin);

  // cabin window strips on each deck (two rows per deck)
  const winMat = glassMat(0xb3d9f5);
  for (const [y, w, d] of [
    [1.28, 5.42, 13.2], [1.90, 5.42, 13.2],
    [2.90, 5.02, 11.4], [3.52, 5.02, 11.4],
    [4.40, 4.42,  9.2], [5.00, 4.42,  9.2],
  ] as [number, number, number][]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, d), winMat);
    strip.position.set(0, y, 0.3);
    g.add(strip);
  }

  // funnels
  for (const fz of [1.0, 3.6]) {
    const funnel = cyl(0.62, 0.76, 1.90, hullPaint, 16);
    funnel.position.set(0, 6.55, fz);
    g.add(funnel);
    const rim = cyl(0.63, 0.63, 0.20, matteMat(0x1a1a1a, 0.9), 16);
    rim.position.set(0, 7.55, fz);
    g.add(rim);
  }

  // lifeboats (orange, both sides)
  const lbMat = matteMat(0xff8f00, 0.75);
  for (const sx of [-2.72, 2.72]) {
    for (const lz of [-1.5, 0.5, 2.5]) {
      const lb = box(0.58, 0.42, 1.30, lbMat);
      lb.position.set(sx, 4.55, lz);
      g.add(lb);
    }
  }

  // promenade deck railing
  const railMat = chromeMat();
  for (let i = 0; i < 15; i++) {
    const z = -6.6 + i;
    for (const sx of [-2.70, 2.70]) {
      const post = cyl(0.030, 0.030, 0.52, railMat, 6);
      post.position.set(sx, 4.10, z);
      g.add(post);
    }
  }
  for (const sx of [-2.70, 2.70]) {
    const rail = cyl(0.022, 0.022, 14.2, railMat, 6);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sx, 4.36, 0.5);
    g.add(rail);
  }

  // navigation lights
  const navGreen = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x00e676, emissive: 0x00e676, emissiveIntensity: 2.5 }),
  );
  navGreen.position.set(2.85, 1.4, -6.7);
  const navRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xff1744, emissiveIntensity: 2.5 }),
  );
  navRed.position.set(-2.85, 1.4, -6.7);
  const mast = cyl(0.06, 0.06, 3.2, chromeMat(), 6);
  mast.position.set(0, 8.2, -4.5);
  const mastLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3.0 }),
  );
  mastLight.position.set(0, 9.9, -4.5);
  g.add(navGreen, navRed, mast, mastLight);

  // anchor chain hawses (bow decoration)
  for (const sx of [-0.9, 0.9]) {
    const hawse = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 10), matteMat(0x263238, 0.9));
    hawse.position.set(sx, 0.12, -6.6);
    g.add(hawse);
  }

  // ── swimming pool (top of deck 2, aft area) ───────────────────────────────
  const teak = matteMat(0xc4843a, 0.82);
  // pool deck surround
  const poolDeck = box(3.0, 0.10, 4.0, teak);
  poolDeck.position.set(0, 4.11, 3.5);
  g.add(poolDeck);
  // pool basin walls & floor (blue tiles)
  const tile = matteMat(0x0288d1, 0.22);
  const poolFloor = box(2.0, 0.07, 2.8, tile);
  poolFloor.position.set(0, 4.14, 3.5);
  g.add(poolFloor);
  for (const [px, pz, w, d] of [
    [ 0,   1.5, 2.1, 0.12],
    [ 0,  -1.5, 2.1, 0.12],
    [ 1.1, 0,  0.12, 2.9],
    [-1.1, 0,  0.12, 2.9],
  ] as [number, number, number, number][]) {
    const pw = box(w, 0.30, d, tile);
    pw.position.set(px, 4.28, pz + 3.5);
    g.add(pw);
  }
  // water surface (transparent blue)
  const poolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 2.8),
    new THREE.MeshPhysicalMaterial({
      color: 0x0288d1, transparent: true, opacity: 0.82,
      roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02,
    }),
  );
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(0, 4.26, 3.5);
  g.add(poolWater);

  // ── water slides (TubeGeometry, deck 3 → pool level) ─────────────────────
  const slideMat = matteMat(0xffe082, 0.50);
  for (const sx of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 1.0, 5.80, 2.2),
      new THREE.Vector3(sx * 1.8, 5.30, 2.8),
      new THREE.Vector3(sx * 2.35, 4.60, 3.4),
      new THREE.Vector3(sx * 2.50, 3.80, 4.0),
    ]);
    const slide = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.22, 8, false), slideMat);
    g.add(slide);
  }

  // ── life raft canisters (orange cylinders on deck edges) ──────────────────
  const raftMat = matteMat(0xff6f00, 0.72);
  const raftWhite = matteMat(0xffffff, 0.65);
  for (const sx of [-2.65, 2.65]) {
    for (const [rz, ry] of [[-3.5, 2.55], [-1.5, 2.55], [0.5, 2.55], [2.5, 4.20], [0.5, 4.20]] as [number, number][]) {
      const canister = cyl(0.26, 0.26, 0.55, raftMat, 12);
      canister.rotation.z = Math.PI / 2;
      canister.position.set(sx, ry, rz);
      g.add(canister);
      // reflective white band
      const band = cyl(0.28, 0.28, 0.10, raftWhite, 12);
      band.rotation.z = Math.PI / 2;
      band.position.set(sx, ry, rz);
      g.add(band);
    }
  }

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── canoe ────────────────────────────────────────────────────────────────────

function buildCanoe(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const woodMat = matteMat(spec.color, 0.55);
  const rimMat = matteMat(spec.accentColor, 0.60);

  const hull = new THREE.Mesh(canoeHullGeometry(0.42, 2.0, 0.30, -0.24), woodMat);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // gunwale rim
  const rim = new THREE.Mesh(canoeHullGeometry(0.36, 1.85, 0.05, 0.05), rimMat);
  g.add(rim);

  // thwarts (seat bars)
  for (const z of [-0.35, 0.55]) {
    const thwart = box(0.72, 0.04, 0.08, matteMat(0x5d4037, 0.7));
    thwart.position.set(0, 0.09, z);
    g.add(thwart);
  }

  // paddler
  const d = driver(0xffcc80, 0xef6c00);
  d.scale.setScalar(0.85);
  d.position.set(0, 0.10, -0.1);
  g.add(d);

  // paddle: shaft + two blades, angled into the water on the right side.
  // Named 'paddle' so Boat animates the stroke each frame (see Boat.ts).
  const paddle = new THREE.Group();
  paddle.name = 'paddle';
  const shaft = cyl(0.028, 0.028, 1.7, matteMat(0x6d4c30, 0.6), 10);
  paddle.add(shaft);
  for (const s2 of [-0.87, 0.87]) {
    const blade = box(0.22, 0.55, 0.03, matteMat(0xef6c00, 0.55));
    blade.position.set(0, s2, 0);
    paddle.add(blade);
  }
  paddle.rotation.z = 0.95;
  paddle.rotation.x = 0.15;
  paddle.position.set(0.48, 0.55, -0.05);
  g.add(paddle);

  // small drybag at the stern
  const bag = box(0.30, 0.22, 0.34, matteMat(0x37474f, 0.7));
  bag.position.set(0, 0.14, 1.35);
  g.add(bag);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── duck boat ────────────────────────────────────────────────────────────────

function buildDuckboat(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const duckMat = matteMat(spec.color, 0.55);
  const beakMat = matteMat(spec.accentColor, 0.5);

  // main body
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 28, 20), duckMat);
  body.scale.set(1.15, 0.72, 1.35);
  body.position.set(0, 0.15, 0.15);
  g.add(body);

  // head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 16), duckMat);
  head.position.set(0, 0.85, -1.35);
  g.add(head);

  // beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.55, 16), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.72, -1.85);
  g.add(beak);

  // eyes
  for (const sx of [-0.24, 0.24]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), matteMat(0x1a1a1a, 0.3));
    eye.position.set(sx, 0.98, -1.62);
    g.add(eye);
  }

  // wings (side bumps)
  for (const sx of [-1.05, 1.05]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), duckMat);
    wing.scale.set(0.45, 0.75, 1.15);
    wing.position.set(sx, 0.25, 0.15);
    g.add(wing);
  }

  // tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 14), duckMat);
  tail.rotation.x = -Math.PI / 2.3;
  tail.position.set(0, 0.55, 1.55);
  g.add(tail);

  // rider seat / saddle
  const seat = box(0.62, 0.16, 0.5, matteMat(0xff7043, 0.6));
  seat.position.set(0, 0.72, 0.2);
  g.add(seat);

  // handlebar
  const barStem = cyl(0.035, 0.035, 0.42, chromeMat(), 8);
  barStem.position.set(0, 0.98, -0.55);
  const bar = cyl(0.03, 0.03, 0.55, chromeMat(), 8);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.16, -0.55);
  g.add(barStem, bar);

  const d = driver(0xffcc80, 0x00acc1);
  d.scale.setScalar(0.9);
  d.position.set(0, 0.75, 0.2);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── fishing trawler ───────────────────────────────────────────────────────────

function buildFishingboat(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const hullPaint = paintMat(spec.color, 0.45);
  const white = paintMat(0xf2ede1, 0.40);
  const woodMat = matteMat(spec.accentColor, 0.70);

  // hull — chunky working boat, blunter than the sport boats
  const hull = new THREE.Mesh(hullGeometry(1.35, 3.05, 0.85, -0.62, 0.42), hullPaint);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // deck stripe
  const deck = new THREE.Mesh(hullGeometry(1.05, 2.75, 0.08, 0.28, 0.42), woodMat);
  g.add(deck);

  // wheelhouse (forward), open working deck aft for net handling
  const cabin = box(1.55, 1.0, 1.35, white);
  cabin.position.set(0, 0.85, -0.85);
  g.add(cabin);
  const cabinWin = new THREE.Mesh(new THREE.BoxGeometry(1.57, 0.34, 1.37), glassMat(0x90caf9));
  cabinWin.position.set(0, 1.12, -0.85);
  g.add(cabinWin);
  const roof = box(1.75, 0.08, 1.55, hullPaint);
  roof.position.set(0, 1.42, -0.85);
  g.add(roof);

  // exhaust stack behind the wheelhouse
  const stack = cyl(0.09, 0.11, 0.55, matteMat(0x37474f, 0.6));
  stack.position.set(0.35, 1.65, -0.35);
  g.add(stack);

  // mast with trawl outrigger booms
  const mast = cyl(0.045, 0.045, 1.5, matteMat(0x4e342e, 0.7), 8);
  mast.position.set(0, 1.85, -0.85);
  g.add(mast);
  const radar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.12), matteMat(0x263238, 0.5));
  radar.position.set(0, 2.58, -0.85);
  g.add(radar);
  for (const sx of [-1, 1]) {
    const boom = cyl(0.035, 0.05, 2.6, matteMat(0x4e342e, 0.7), 8);
    boom.rotation.z = sx * 1.05;
    boom.rotation.x = 0.18;
    boom.position.set(sx * 1.1, 2.05, -0.65);
    g.add(boom);
  }

  // stern A-frame gantry + net drum
  const drum = cyl(0.32, 0.32, 1.05, matteMat(0x5d4037, 0.75), 16);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 0.92, 2.35);
  g.add(drum);
  for (const sx of [-0.55, 0.55]) {
    const leg = cyl(0.05, 0.05, 1.3, chromeMat(), 8);
    leg.rotation.x = -0.35;
    leg.position.set(sx, 1.35, 2.55);
    g.add(leg);
  }
  const gantryTop = cyl(0.045, 0.045, 1.1, chromeMat(), 8);
  gantryTop.rotation.z = Math.PI / 2;
  gantryTop.position.set(0, 1.85, 2.35);
  g.add(gantryTop);

  // fish totes on the aft deck
  const toteMat = matteMat(0xf57c00, 0.75);
  for (const [tx, tz] of [[-0.7, 1.3], [0.7, 1.3], [-0.7, 1.75], [0.7, 1.75]] as [number, number][]) {
    const tote = box(0.42, 0.32, 0.42, toteMat);
    tote.position.set(tx, 0.65, tz);
    g.add(tote);
  }

  // tire fenders along the gunwale
  const tireMat = matteMat(0x1a1a1a, 0.9);
  for (const sx of [-1.28, 1.28]) {
    for (const tz of [-2.2, -1.1, 0.2, 1.3]) {
      const tire = cyl(0.16, 0.16, 0.14, tireMat, 14);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(sx, 0.42, tz);
      g.add(tire);
    }
  }

  // navigation lights (bow)
  const navGreen = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x00e676, emissive: 0x00e676, emissiveIntensity: 2.0 }),
  );
  navGreen.position.set(0.85, 0.55, -2.75);
  const navRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xff1744, emissiveIntensity: 2.0 }),
  );
  navRed.position.set(-0.85, 0.55, -2.75);
  g.add(navGreen, navRed);

  const d = driver(0xffcc80, 0xffca28);
  d.scale.setScalar(0.92);
  d.position.set(0, 0.62, -0.85);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── container ship ───────────────────────────────────────────────────────────

// aft accommodation block + single funnel, in the container ship's local space
const CONTAINERSHIP_SUPERSTRUCTURE_Z = 4.7;
const CONTAINERSHIP_FUNNEL = new THREE.Vector3(0, 5.55, 6.15);

const CONTAINER_PALETTE = [0x1a5fb4, 0xff6f00, 0xc62828, 0x2e7d32, 0xfbc02d, 0xd81b60, 0x455a64];

function buildContainership(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  const hullPaint = paintMat(spec.color, 0.40);
  const white = paintMat(0xf5f5f5, 0.35);

  // hull — long, finer bow than the cruise liner
  const hull = new THREE.Mesh(hullGeometry(2.70, 6.80, 1.40, -0.90, 0.42), hullPaint);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  // colored topsides above the waterline
  const freeboard = box(5.56, 0.55, 13.6, hullPaint);
  freeboard.position.set(0, 0.55, 0);
  g.add(freeboard);

  // weather deck
  const deck = box(5.30, 0.10, 13.4, matteMat(0x78909c, 0.75));
  deck.position.set(0, 0.85, 0);
  g.add(deck);

  // ── cargo bays: hatch covers + stacked containers ─────────────────────────
  const bayCount = 6;
  const baySpacing = 1.25;
  const bayStartZ = -5.6;
  const rowXs = [-1.86, -0.62, 0.62, 1.86];
  const hatchMat = matteMat(0xbf360c, 0.65);
  const containerW = 1.15, containerH = 0.62, containerL = 1.05;

  for (let b = 0; b < bayCount; b++) {
    const z = bayStartZ + b * baySpacing;
    const hatch = box(5.10, 0.08, containerL + 0.12, hatchMat);
    hatch.position.set(0, 0.94, z);
    g.add(hatch);

    rowXs.forEach((x, r) => {
      const stackH = 2 + ((r * 2 + b) % 4);
      for (let layer = 0; layer < stackH; layer++) {
        const color = CONTAINER_PALETTE[(r + b + layer) % CONTAINER_PALETTE.length];
        const crate = box(containerW, containerH, containerL, matteMat(color, 0.55));
        crate.position.set(x, 1.29 + layer * (containerH + 0.04), z);
        g.add(crate);
        // top corner trim for a bit of detail
        const trim = box(containerW * 0.96, 0.05, containerL * 0.96, matteMat(0xcfd8dc, 0.4));
        trim.position.set(x, 1.29 + layer * (containerH + 0.04) + containerH / 2, z);
        g.add(trim);
      }
    });
  }

  // ── aft accommodation block + bridge ──────────────────────────────────────
  const szc = CONTAINERSHIP_SUPERSTRUCTURE_Z;
  const tiers: [number, number, number, number][] = [
    [3.20, 1.70, 2.60, 1.75],
    [2.70, 1.20, 2.15, 3.05],
    [2.30, 1.00, 1.85, 4.15],
  ];
  for (const [w, h, d, y] of tiers) {
    const tier = box(w, h, d, white);
    tier.position.set(0, y, szc);
    g.add(tier);
  }
  const winMat = glassMat(0xb3d9f5);
  for (const [y, w] of [[1.55, 3.10], [2.75, 2.60], [3.85, 2.20]] as [number, number][]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 2.02), winMat);
    strip.position.set(0, y, szc - 0.02);
    g.add(strip);
  }

  // funnel (single, hull-colored)
  const funnel = cyl(0.55, 0.68, 1.9, hullPaint, 16);
  funnel.position.copy(CONTAINERSHIP_FUNNEL);
  g.add(funnel);
  const funnelRim = cyl(0.56, 0.56, 0.18, matteMat(0x1a1a1a, 0.9), 16);
  funnelRim.position.set(CONTAINERSHIP_FUNNEL.x, CONTAINERSHIP_FUNNEL.y + 1.0, CONTAINERSHIP_FUNNEL.z);
  g.add(funnelRim);

  // mast + radar dome on the bridge roof
  const mast = cyl(0.035, 0.035, 0.90, chromeMat(), 6);
  mast.position.set(0, 5.10, szc - 0.6);
  const radar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.14), matteMat(0x263238, 0.5));
  radar.position.set(0, 5.50, szc - 0.6);
  const mastLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.5 }),
  );
  mastLight.position.set(0, 5.62, szc - 0.6);
  g.add(mast, radar, mastLight);

  // small foremast forward, for cargo-light balance
  const foremast = cyl(0.03, 0.03, 1.4, chromeMat(), 6);
  foremast.position.set(0, 1.55, -5.9);
  const foreLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.0 }),
  );
  foreLight.position.set(0, 2.27, -5.9);
  g.add(foremast, foreLight);

  // stern lifeboat on davits
  const lb = box(0.62, 0.42, 1.30, matteMat(0xff8f00, 0.75));
  lb.rotation.y = 0.15;
  lb.position.set(0, 2.65, szc + 1.55);
  g.add(lb);

  // navigation lights (bow)
  const navGreen = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x00e676, emissive: 0x00e676, emissiveIntensity: 2.5 }),
  );
  navGreen.position.set(2.55, 1.05, -6.4);
  const navRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xff1744, emissiveIntensity: 2.5 }),
  );
  navRed.position.set(-2.55, 1.05, -6.4);
  g.add(navGreen, navRed);

  // anchor hawses at the bow
  for (const sx of [-0.85, 0.85]) {
    const hawse = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 10), matteMat(0x263238, 0.9));
    hawse.position.set(sx, 0.62, -6.4);
    g.add(hawse);
  }

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

// ── public API ────────────────────────────────────────────────────────────────

/** Local-space funnel-top positions for boats that emit smoke, keyed by boat id. */
export const FUNNEL_TOPS: Partial<Record<BoatSpec['id'], THREE.Vector3[]>> = {
  cruiseship: [new THREE.Vector3(0, 7.60, 1.0), new THREE.Vector3(0, 7.60, 3.6)],
  containership: [new THREE.Vector3(CONTAINERSHIP_FUNNEL.x, CONTAINERSHIP_FUNNEL.y + 1.05, CONTAINERSHIP_FUNNEL.z)],
};

export function buildBoatModel(spec: BoatSpec): THREE.Group {
  const loaded = cloneLoadedBoatModel(spec);
  if (loaded) {
    loaded.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    return loaded;
  }
  switch (spec.id) {
    case 'speedboat':     return buildSpeedboat(spec);
    case 'jetski':        return buildJetski(spec);
    case 'catamaran':     return buildCatamaran(spec);
    case 'cruiseship':    return buildCruiseship(spec);
    case 'containership': return buildContainership(spec);
    case 'fishingboat':   return buildFishingboat(spec);
    case 'canoe':         return buildCanoe(spec);
    case 'duckboat':      return buildDuckboat(spec);
  }
}
