"""Fit CC0 source boats to arcade BoatSpec scale and export game GLBs.

Tevy sources need EXT_meshopt_compression + KHR_texture_basisu. Blender 4.5
cannot import those, so this script uses Grab3D / Mint CC0 equivalents.

Usage (from repo root):
  blender -b --factory-startup -P tools/blender/fit_cc0.py -- --src assets-bron/cc0 --boats public/models/boats
"""

from __future__ import annotations

import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from meshlib import (  # noqa: E402
    box,
    cylinder,
    empty,
    export_glb,
    palette,
    reset_scene,
)

ROOT = os.path.abspath(os.path.join(_HERE, "..", ".."))

# Target arcade sizes from BoatSpec / upgrade contract.
BOATS = {
    "speedboat": {
        "src": "grab3d-speedboat.glb",
        "length": 5.2,
        "keel": -0.50,
        "yaw": math.pi,  # Grab3D bow is Blender -Y; game bow is +Y / Three -Z
        "body": "speedboat_body",
    },
    "jetski": {
        "src": "grab3d-jet-ski.glb",
        "length": 2.8,
        "keel": -0.42,
        "yaw": math.pi,
        "body": "jet-ski_body",
    },
    "catamaran": {
        "src": "mint-catamaran-ferry.glb",
        "length": 6.0,
        "keel": -0.62,
        "yaw": 0.0,  # decided after preview if needed
        "body": "Mesh",
        "auto_yaw": True,
    },
    "cruiseship": {
        "src": "grab3d-cruise-ship.glb",
        "length": 14.0,
        "keel": -0.65,
        "yaw": math.pi,
        "body": "cruise-ship_body",
        "funnels": 2,
    },
    "containership": {
        "src": "grab3d-cargo-ship.glb",
        "length": 14.0,
        "keel": -0.65,
        "yaw": math.pi,
        "body": "cargo-ship_body",
        "funnels": 2,
    },
    "fishingboat": {
        "src": "grab3d-fishing-boat.glb",
        "length": 6.0,
        "keel": -0.58,
        "yaw": math.pi,
        "body": "fishing-boat_body",
    },
    "canoe": {
        "src": "grab3d-canoe.glb",
        "length": 4.0,
        "keel": -0.28,
        "yaw": 0.0,  # double-ended
        "body": "canoe_body",
        "paddle": "canoe_paddle",
    },
    "duckboat": {
        "src": "grab3d-rubber-duck.glb",
        "length": 3.2,
        "keel": -0.35,
        "yaw": math.pi,  # beak currently toward -Y
        "body": "rubber-duck_body",
        "duck_seat": True,
    },
}


def parse_args(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--src", default=os.path.join(ROOT, "assets-bron", "cc0"))
    p.add_argument("--boats", default=os.path.join(ROOT, "public", "models", "boats"))
    p.add_argument("--only", default="")
    return p.parse_args(argv)


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def world_bounds(objs=None):
    objs = objs or mesh_objects()
    xs, ys, zs = [], [], []
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def flatten_scene():
    bpy.ops.object.select_all(action="SELECT")
    if bpy.context.selected_objects:
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def rotate_z(angle):
    """Yaw around Z. Imported glTF objects use quaternion mode, so euler writes are ignored."""
    if abs(angle) < 1e-8:
        return
    from mathutils import Matrix
    rot = Matrix.Rotation(angle, 4, "Z")
    for o in mesh_objects():
        o.data.transform(rot)
        o.data.update()
    bpy.context.view_layer.update()


def narrower_end_is_positive_y():
    """True if the +Y end of the hull is narrower (typical bow)."""
    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    y_cut_pos = ymax - (ymax - ymin) * 0.18
    y_cut_neg = ymin + (ymax - ymin) * 0.18
    xs_pos, xs_neg = [], []
    for o in mesh_objects():
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            if w.y >= y_cut_pos:
                xs_pos.append(abs(w.x))
            elif w.y <= y_cut_neg:
                xs_neg.append(abs(w.x))
    if not xs_pos or not xs_neg:
        return True
    return (sum(xs_pos) / len(xs_pos)) < (sum(xs_neg) / len(xs_neg))


def translate(dx, dy, dz):
    for o in list(bpy.context.scene.objects):
        if o.parent is None:
            o.location.x += dx
            o.location.y += dy
            o.location.z += dz
    bpy.context.view_layer.update()
    flatten_scene()


def scale_uniform(factor):
    for o in list(bpy.context.scene.objects):
        if o.parent is None:
            o.scale *= factor
    bpy.context.view_layer.update()
    flatten_scene()


def body_keel_z(body_name):
    body = bpy.data.objects.get(body_name)
    objs = [body] if body and body.type == "MESH" else mesh_objects()
    return world_bounds(objs)[4]


def rename_paddle(src_name):
    obj = bpy.data.objects.get(src_name)
    if obj is None:
        for o in bpy.context.scene.objects:
            if "paddle" in o.name.lower() or "oar" in o.name.lower():
                obj = o
                break
    if obj is None:
        print("  warn: no paddle object found")
        return
    obj.name = "paddle"
    if obj.type == "MESH":
        # Origin at paddle centre so Boat.ts rotation is a stroke, not a swing around the canoe root.
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")


def add_funnel_empties(count):
    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    # Collect high vertices, prefer aft half (stern is -Y after fitting? after yaw, bow is +Y, stern -Y)
    highs = []
    z_cut = zmin + (zmax - zmin) * 0.78
    for o in mesh_objects():
        if "crane" in o.name.lower() or "window" in o.name.lower():
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            if w.z >= z_cut and abs(w.x) < 1.2:
                highs.append(w)
    if not highs:
        highs = [Vector((0.0, ymin + 1.0, zmax))]
    positions = []
    # After fitting, bow is +Y and stern is -Y. Funnels sit on the aft house.
    stern = [p for p in highs if p.y < 0.5]
    use = stern or highs
    top_z = max(p.z for p in use)
    top = [p for p in use if p.z >= top_z - 0.20]
    cx = sum(p.x for p in top) / len(top)
    cy = sum(p.y for p in top) / len(top)
    if count == 1:
        positions = [Vector((cx, cy, top_z))]
    else:
        positions = [Vector((cx, cy, top_z)), Vector((cx, cy - 0.40, top_z))]
    empties = []
    for i, pos in enumerate(positions):
        e = empty(f"funnel_{i}", (pos.x, pos.y, pos.z), size=0.35)
        empties.append(e)
        print(f"  funnel_{i} blender=({pos.x:.3f},{pos.y:.3f},{pos.z:.3f}) three=({pos.x:.3f},{pos.z:.3f},{-pos.y:.3f})")
    return empties


def add_duck_seat():
    m = palette()
    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    cx = (xmin + xmax) * 0.5
    cy = (ymin + ymax) * 0.5 - 0.15
    seat_z = zmin + (zmax - zmin) * 0.62
    box("duck_seat", (0.62, 0.48, 0.12), (cx, cy, seat_z), m["orange"], bevel=0.03)
    cylinder("duck_bar_stem", 0.03, 0.32, (cx, cy + 0.42, seat_z + 0.18), m["metal"], segs=8)
    cylinder("duck_bars", 0.025, 0.50, (cx, cy + 0.42, seat_z + 0.34), m["metal"], rot=(0.0, math.pi / 2, 0.0), segs=8)
    empty("driver_seat", (cx, cy, seat_z + 0.08), size=0.2)
    return


def fit_boat(boat_id, cfg, src_dir, out_dir):
    reset_scene()
    path = os.path.join(src_dir, cfg["src"])
    print(f"=== {boat_id} from {cfg['src']} ===")
    bpy.ops.import_scene.gltf(filepath=path)
    flatten_scene()

    if cfg.get("auto_yaw"):
        # Mint meshes: rotate so the narrower end faces +Y (bow).
        if not narrower_end_is_positive_y():
            rotate_z(math.pi)
            print("  auto yaw 180 so bow faces +Y")
        else:
            print("  auto yaw kept, bow already +Y")
    else:
        rotate_z(cfg.get("yaw", 0.0))

    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    length = max(ymax - ymin, 1e-6)
    factor = cfg["length"] / length
    print(f"  source length {length:.3f} beam {xmax-xmin:.3f} -> scale {factor:.4f}")
    scale_uniform(factor)

    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    cx = (xmin + xmax) * 0.5
    cy = (ymin + ymax) * 0.5
    keel = body_keel_z(cfg.get("body", ""))
    translate(-cx, -cy, cfg["keel"] - keel)

    if cfg.get("paddle"):
        rename_paddle(cfg["paddle"])
    if cfg.get("funnels"):
        add_funnel_empties(cfg["funnels"])
    if cfg.get("duck_seat"):
        add_duck_seat()
        # Re-pin keel after adding seat (seat is above water).
        keel = body_keel_z(cfg.get("body", ""))
        translate(0.0, 0.0, cfg["keel"] - keel)

    if bpy.data.objects.get("driver_seat") is None:
        empty("driver_seat", (0.0, 0.0, cfg["keel"] + 0.7), size=0.2)

    xmin, xmax, ymin, ymax, zmin, zmax = world_bounds()
    print(
        f"  fitted bbox x[{xmin:.3f},{xmax:.3f}] y[{ymin:.3f},{ymax:.3f}] "
        f"z[{zmin:.3f},{zmax:.3f}] keel_target={cfg['keel']}"
    )
    out = os.path.join(out_dir, f"{boat_id}.glb")
    export_glb(out)


def main():
    args = parse_args(sys.argv)
    src = os.path.abspath(args.src)
    out = os.path.abspath(args.boats)
    os.makedirs(out, exist_ok=True)
    ids = [args.only] if args.only else list(BOATS)
    for boat_id in ids:
        fit_boat(boat_id, BOATS[boat_id], src, out)
    print("done")


if __name__ == "__main__":
    main()
