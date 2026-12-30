# Blender model export

Game boats use CC0 sources. Photoreal Tevy GLBs stay meshopt/KTX2; the runtime loader reads those with MeshoptDecoder and KTX2Loader (`public/basis/`).

## Sources (all CC0)

| Game asset | Source | Notes |
|---|---|---|
| speedboat | Grab3D speedboat | Tevy speedboat is meshopt+KTX2; Blender 4.5 cannot import it |
| jetski | Grab3D jet ski | Tevy PWC same import limit |
| catamaran | Mint catamaran ferry | No Tevy/Grab3D catamaran; Mint ferry reads as a twin-hull boat after scale |
| cruiseship | Grab3D cruise ship | Tevy ferry same import limit |
| containership | Grab3D cargo ship | Tevy container ship same import limit |
| fishingboat | Grab3D fishing boat | Tevy trawler same import limit |
| canoe | Grab3D canoe | Separate paddle renamed to `paddle` |
| duckboat | Grab3D rubber duck + simple seat/bars | No CC0 duck-boat hybrid |
| dock, trees, buoy, harbour, driver | custom Blender (`make_props.py`) | Tevy jetty/boathouse cannot be imported here |

Grab3D / Mint / Tevy files are CC0. Raw downloads live in `assets-bron/cc0` and are gitignored.

## Commands

From the repo root:

```powershell
& "C:\Users\jan\Tools\Blender\blender.exe" -b --factory-startup -P tools/blender/fit_cc0.py -- --src assets-bron/cc0 --boats public/models/boats
& "C:\Users\jan\Tools\Blender\blender.exe" -b --factory-startup -P tools/blender/make_props.py -- --out public/models/env
```

Custom procedural boats (fallback meshes, not the current game GLBs):

```powershell
& "C:\Users\jan\Tools\Blender\blender.exe" -b --factory-startup -P tools/blender/make_boats.py -- --out public/models/boats
```

Export uses metres, `export_yup=True` (Three.js Y-up, bow toward −Z). Hull keels match the BoatSpec probe Y values in `docs/upgrade-contract.md`. Arcade scale follows collider size, not real-world ship metres.

Fitted funnel empties (Three.js local space):

- cruiseship: `funnel_0` ≈ `(0, 5.30, 2.38)`, `funnel_1` ≈ `(0, 5.30, 2.78)`
- containership: `funnel_0` ≈ `(0.01, 5.99, 4.68)`, `funnel_1` ≈ `(0.01, 5.99, 5.08)`
