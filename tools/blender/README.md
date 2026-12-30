# Blender model export

Headless Blender 4.5 LTS builds the game GLBs. From the repo root:

```powershell
& "C:\Users\jan\Tools\Blender\blender.exe" -b --factory-startup -P tools/blender/make_boats.py -- --out public/models/boats
& "C:\Users\jan\Tools\Blender\blender.exe" -b --factory-startup -P tools/blender/make_props.py -- --out public/models/env
```

Boats write `public/models/boats/{speedboat,jetski,catamaran,cruiseship,containership,fishingboat,canoe,duckboat}.glb`.

Props write `public/models/env/{trees,dock,buoy,harbour,driver}.glb`.

Export uses metres, `export_yup=True` (Three.js Y-up, boat bow toward −Z). Hull keels match the BoatSpec probe Y values in `docs/upgrade-contract.md`.
