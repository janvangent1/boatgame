import * as THREE from 'three';
import { BoatSpec } from './BoatSpec';

/**
 * Procedural low-poly boat models. Each is built so the hull bottom sits at the
 * spec's probe depth and the model faces -Z forward (Three.js convention).
 */

function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...opts });
}

/**
 * Pointed-bow hull from an extruded deck-plan shape. Bow towards -Z,
 * aligned so the hull bottom sits exactly at `bottomY` (boat local space).
 */
function hullGeometry(halfW: number, halfL: number, depth: number, bottomY: number, bowFraction = 0.45): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const bow = -halfL;
  const bowStart = -halfL + halfL * 2 * bowFraction * 0.5;
  s.moveTo(-halfW, halfL);                  // stern left
  s.lineTo(-halfW, bowStart);               // side
  s.quadraticCurveTo(-halfW * 0.9, bow + 0.4, 0, bow); // curved bow left
  s.quadraticCurveTo(halfW * 0.9, bow + 0.4, halfW, bowStart);
  s.lineTo(halfW, halfL);                   // stern right
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.45,
    bevelSize: halfW * 0.25,
    bevelSegments: 2,
  });
  // shape XY → deck plan XZ, extrusion downwards; then pin the bottom at bottomY
  geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, bottomY - geo.boundingBox!.min.y, 0);
  return geo;
}

function driver(color = 0xffcc80): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.3, 4, 8), mat(0x2e7d32));
  body.position.y = 0.35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mat(color));
  head.position.y = 0.78;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(0xd84315));
  cap.position.y = 0.8;
  g.add(body, head, cap);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

function buildSpeedboat(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  // hull spans y ≈ -0.55 .. +0.4
  const hull = new THREE.Mesh(hullGeometry(0.95, 2.5, 0.5, -0.55), mat(spec.color, { roughness: 0.35 }));
  g.add(hull);

  const deck = new THREE.Mesh(hullGeometry(0.8, 2.2, 0.06, 0.38), mat(spec.accentColor, { roughness: 0.6 }));
  g.add(deck);

  // windshield
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.4, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x90caf9, transparent: true, opacity: 0.5, roughness: 0.1 })
  );
  shield.position.set(0, 0.72, -0.7);
  shield.rotation.x = -0.35;
  g.add(shield);

  // seats
  for (const z of [0.1, 1.0]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.55), mat(0x4e342e));
    seat.position.set(0, 0.62, z);
    g.add(seat);
  }
  // engine cover at stern
  const engine = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.32, 0.7), mat(spec.color, { roughness: 0.3 }));
  engine.position.set(0, 0.64, 2.0);
  g.add(engine);

  const d = driver();
  d.position.set(0, 0.6, 0.45);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

function buildJetski(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  // hull spans y ≈ -0.45 .. +0.2
  const hull = new THREE.Mesh(hullGeometry(0.5, 1.35, 0.35, -0.45, 0.6), mat(spec.color, { roughness: 0.3 }));
  g.add(hull);

  // seat
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.0, 4, 8), mat(spec.accentColor));
  seat.rotation.x = Math.PI / 2;
  seat.position.set(0, 0.38, 0.25);
  g.add(seat);

  // handlebar
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5), mat(0x37474f));
  stem.position.set(0, 0.55, -0.75);
  stem.rotation.x = 0.5;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65), mat(0x37474f));
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.76, -0.88);
  g.add(stem, bar);

  const d = driver();
  d.scale.setScalar(0.9);
  d.position.set(0, 0.45, 0.35);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

function buildCatamaran(spec: BoatSpec): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-1.55, 1.55]) {
    // each hull spans y ≈ -0.7 .. +0.25
    const hull = new THREE.Mesh(hullGeometry(0.42, 2.9, 0.5, -0.7, 0.5), mat(spec.color, { roughness: 0.4 }));
    hull.position.x = x;
    g.add(hull);
  }
  // deck platform
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 4.6), mat(spec.accentColor, { roughness: 0.7 }));
  deck.position.y = 0.32;
  g.add(deck);

  // cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 2.2), mat(0xffffff, { roughness: 0.5 }));
  cabin.position.set(0, 0.85, 0.3);
  g.add(cabin);
  const windows = new THREE.Mesh(
    new THREE.BoxGeometry(2.42, 0.34, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x4fc3f7, roughness: 0.15 })
  );
  windows.position.set(0, 0.97, 0.3);
  g.add(windows);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.1, 2.5), mat(spec.color));
  roof.position.set(0, 1.35, 0.3);
  g.add(roof);

  // railing posts
  const railMat = mat(0xb0bec5, { metalness: 0.6, roughness: 0.3 });
  for (let i = 0; i < 6; i++) {
    const z = -2 + i * 0.85;
    for (const x of [-1.7, 1.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5), railMat);
      post.position.set(x, 0.65, z);
      g.add(post);
    }
  }

  const d = driver();
  d.position.set(0, 0.42, -1.6);
  g.add(d);

  g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

export function buildBoatModel(spec: BoatSpec): THREE.Group {
  switch (spec.id) {
    case 'speedboat': return buildSpeedboat(spec);
    case 'jetski': return buildJetski(spec);
    case 'catamaran': return buildCatamaran(spec);
  }
}
