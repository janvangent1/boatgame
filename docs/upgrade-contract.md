# Upgrade contract (parallel agents)

This file is the shared contract for the Bootspel boat-game upgrade. Stay inside your owned files unless the contract says otherwise. Do not copy hockey rules, stadiums, or hockey assets into this project.

## Coordinate system
- Three.js: Y up, boat forward is local **-Z**.
- Blender: Z up. Export glTF with `export_yup=True`. After load, boats must face -Z, Y up, hull bottom at the spec probe Y.
- Units: metres.

## BoatSpec hull bottoms (local Y)
- speedboat: -0.50
- jetski: -0.42
- catamaran: -0.62
- cruiseship / containership: -0.65
- fishingboat: -0.58
- canoe: -0.28
- duckboat: -0.35

## Named nodes the game looks up
- Canoe paddle object name: `paddle`
- Funnel tops (local space, for smoke):
  - cruiseship: `(0, 7.60, 1.0)` and `(0, 7.60, 3.6)`
  - containership: keep near current `(0, 6.60, 6.15)` or export empties named `funnel_0`, `funnel_1`

## Asset paths
- Boats: `public/models/boats/{id}.glb` with id in `speedboat|jetski|catamaran|cruiseship|containership|fishingboat|canoe|duckboat`
- Env: `public/models/env/trees.glb`, `dock.glb`, `buoy.glb`, `harbour.glb`, `driver.glb`
- Loader must fall back to the current procedural models if a GLB is missing.

## File ownership
- **blender**: `tools/blender/**`, `public/models/**`, `src/boats/BoatModels.ts`, `src/boats/BoatVisuals.ts`
- **graphics**: `src/render/**`, `src/water/**`, `src/core/PostProcess.ts`, `src/world/Terrain.ts` (visual mesh/materials only), `src/fx/**`
- **physics**: `src/boats/Boat.ts`, `src/boats/BoatSpec.ts`, `src/physics/**`, `src/world/Terrain.ts` (`buildTerrainCollider` / `terrainHeight` sampling only)
- **world**: `src/world/World.ts`
- **gameplay**: `src/core/Game.ts`, `src/core/AI*.ts`, `src/core/ChaseCamera.ts`, `src/core/FishingSystem.ts`, `src/core/TreasureSystem.ts`, `src/core/PowerUpSystem.ts`, `src/core/Objectives.ts` wait — Objectives lives in `src/game/Objectives.ts`, `src/ui/**`, `src/input/**`, `src/audio/**`, `src/game/**`, `src/i18n/**`, `index.html`, `README.md`

If two owners need `Terrain.ts`, graphics owns the mesh/material; physics owns the collider function. Keep those functions separate.

## Game.ts
Gameplay owns `Game.ts`. Other agents export init/update APIs from their modules. Gameplay will wire them after merge if needed.

## Quality
Do not require WebGPU. WebGL must keep working. Expensive extras must be skippable.

## Git
Work only in your assigned worktree. Commit on your branch when your slice works. Do not merge other branches.
