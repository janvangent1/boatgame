"""Build environment props and export GLBs.

Usage (from repo root):
  blender -b --factory-startup -P tools/blender/make_props.py -- --out public/models/env
"""

from __future__ import annotations

import argparse
import math
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from meshlib import (  # noqa: E402
    apply_object_scales,
    box,
    cone,
    cylinder,
    empty,
    export_glb,
    palette,
    parent_keep,
    reset_scene,
    seated_driver,
    sphere,
    torus,
)


def parse_args(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="public/models/env")
    return p.parse_args(argv)


def root_named(name: str):
    apply_object_scales()
    root = empty(name, (0, 0, 0), size=0.35)
    objs = [o for o in __import__("bpy").context.scene.objects if o != root]
    parent_keep(root, objs)
    return root


def build_pine(m, origin=(0.0, 0.0, 0.0)):
    ox, oy, oz = origin
    objs = []
    objs.append(cylinder("pine_trunk", 0.22, 2.4, (ox, oy, oz + 1.2), m["bark"], segs=10, radius2=0.16))
    layers = [(2.15, 2.3, 2.55), (1.75, 2.1, 4.15), (1.30, 1.9, 5.55), (0.85, 1.6, 6.75)]
    for i, (r, h, z) in enumerate(layers):
        objs.append(cone(f"pine_needles_{i}", r, h, (ox, oy, oz + z), m["foliage_dark" if i % 2 else "foliage"], segs=12))
    return objs


def build_broadleaf(m, origin=(0.0, 0.0, 0.0)):
    ox, oy, oz = origin
    objs = []
    objs.append(cylinder("leaf_trunk", 0.28, 2.8, (ox, oy, oz + 1.4), m["bark"], segs=10, radius2=0.18))
    objs.append(cylinder("leaf_branch_l", 0.08, 1.3, (ox - 0.55, oy, oz + 2.7), m["bark"], rot=(0.0, 0.7, 0.2), segs=8, radius2=0.05))
    objs.append(cylinder("leaf_branch_r", 0.08, 1.2, (ox + 0.50, oy + 0.1, oz + 2.85), m["bark"], rot=(0.15, -0.65, 0.0), segs=8, radius2=0.05))
    canopy = [
        (0.0, 0.0, 4.15, 1.85),
        (-0.85, 0.25, 3.85, 1.25),
        (0.90, -0.15, 3.95, 1.30),
        (0.15, 0.70, 4.55, 1.15),
        (-0.20, -0.65, 4.40, 1.10),
        (0.35, 0.10, 5.15, 1.05),
    ]
    for i, (x, y, z, r) in enumerate(canopy):
        mat = m["foliage"] if i % 2 == 0 else m["foliage_dark"]
        objs.append(sphere(f"leaf_canopy_{i}", r, (ox + x, oy + y, oz + z), mat, segs=12, rings=8, scale=(1.05, 1.0, 0.82)))
    return objs


def export_trees(out_dir: str):
    reset_scene()
    m = palette()
    pine_root = empty("pine", (-2.4, 0.0, 0.0), size=0.4)
    leaf_root = empty("broadleaf", (2.4, 0.0, 0.0), size=0.4)
    pine_objs = build_pine(m, origin=(-2.4, 0.0, 0.0))
    leaf_objs = build_broadleaf(m, origin=(2.4, 0.0, 0.0))
    apply_object_scales()
    parent_keep(pine_root, pine_objs)
    parent_keep(leaf_root, leaf_objs)
    export_glb(os.path.join(out_dir, "trees.glb"))


def export_dock(out_dir: str):
    reset_scene()
    m = palette()
    extras = []
    # Match World dock footprint: ~6 x 24 m deck, top near y=1.2
    extras.append(box("dock_beam_l", (0.22, 24.0, 0.28), (-2.7, 0.0, 0.78), m["wood_dark"], bevel=0.015))
    extras.append(box("dock_beam_r", (0.22, 24.0, 0.28), (2.7, 0.0, 0.78), m["wood_dark"], bevel=0.015))
    for i in range(16):
        y = -11.25 + i * 1.5
        extras.append(box(f"plank_{i}", (5.9, 1.35, 0.10), (0.0, y, 1.00), m["wood" if i % 2 == 0 else "teak"], bevel=0.008))
    for i in range(7):
        y = -10.5 + i * 3.5
        for x in (-2.6, 2.6):
            extras.append(cylinder(f"pile_{i}_{x}", 0.20, 3.6, (x, y, -0.55), m["wood_dark"], segs=10, radius2=0.22))
            extras.append(cylinder(f"pile_cap_{i}_{x}", 0.24, 0.10, (x, y, 1.18), m["wood"], segs=10))
    extras.append(box("cleat_a", (0.18, 0.08, 0.08), (-2.4, 8.5, 1.12), m["metal"], bevel=0.01))
    extras.append(box("cleat_b", (0.18, 0.08, 0.08), (2.4, 8.5, 1.12), m["metal"], bevel=0.01))
    extras.append(cylinder("bollard_l", 0.12, 0.45, (-2.3, -9.5, 1.28), m["metal_dark"], segs=10))
    extras.append(cylinder("bollard_r", 0.12, 0.45, (2.3, -9.5, 1.28), m["metal_dark"], segs=10))
    extras.append(box("fender_board", (0.08, 23.6, 0.22), (-3.05, 0.0, 0.55), m["rubber"]))
    extras.append(box("fender_board_r", (0.08, 23.6, 0.22), (3.05, 0.0, 0.55), m["rubber"]))
    root_named("dock")
    export_glb(os.path.join(out_dir, "dock.glb"))


def export_buoy(out_dir: str):
    reset_scene()
    m = palette()
    extras = []
    extras.append(cylinder("buoy_hull", 0.62, 0.95, (0.0, 0.0, 0.42), m["paint"], segs=18, radius2=0.50))
    extras.append(cylinder("buoy_stripe", 0.48, 0.28, (0.0, 0.0, 1.05), m["white"], segs=18, radius2=0.42))
    extras.append(cylinder("buoy_top", 0.40, 0.38, (0.0, 0.0, 1.36), m["paint_accent"], segs=16, radius2=0.22))
    extras.append(sphere("buoy_lamp", 0.16, (0.0, 0.0, 1.68), m["light_housing"], segs=12, rings=8))
    extras.append(torus("buoy_ring", 0.18, 0.035, (0.0, 0.0, 0.08), m["metal"], segs=12, sides=8))
    extras.append(cylinder("buoy_keel", 0.08, 0.35, (0.0, 0.0, -0.18), m["metal_dark"], segs=8, radius2=0.04))
    root_named("buoy")
    export_glb(os.path.join(out_dir, "buoy.glb"))


def export_harbour(out_dir: str):
    reset_scene()
    m = palette()

    shed = empty("shed", (-8.0, 0.0, 0.0), size=0.4)
    shed_objs = [
        box("shed_body", (6.2, 4.4, 2.6), (-8.0, 0.0, 1.4), m["paint"], bevel=0.04),
        box("shed_roof", (6.8, 5.0, 0.18), (-8.0, 0.0, 2.85), m["paint_accent"], rot=(0.12, 0, 0), bevel=0.02),
        box("shed_door", (1.4, 0.08, 2.0), (-8.0, 2.22, 1.05), m["wood_dark"], bevel=0.015),
        box("shed_window", (1.3, 0.06, 0.8), (-6.2, 2.22, 1.7), m["glass"]),
        box("shed_window_b", (1.3, 0.06, 0.8), (-9.8, 2.22, 1.7), m["glass"]),
        box("shed_step", (1.8, 0.7, 0.16), (-8.0, 2.55, 0.08), m["wood"], bevel=0.01),
    ]

    light = empty("lighthouse", (8.0, 0.0, 0.0), size=0.4)
    light_objs = [
        cylinder("lh_base", 1.35, 0.45, (8.0, 0.0, 0.22), m["white"], segs=16, radius2=1.25),
        cylinder("lh_tower", 1.05, 7.2, (8.0, 0.0, 4.00), m["white"], segs=16, radius2=0.78),
        cylinder("lh_stripe", 0.92, 0.7, (8.0, 0.0, 3.4), m["paint"], segs=16, radius2=0.88),
        cylinder("lh_gallery", 1.15, 0.12, (8.0, 0.0, 7.70), m["metal"], segs=16),
        cylinder("lh_lamp", 0.55, 0.85, (8.0, 0.0, 8.20), m["glass"], segs=12),
        sphere("lh_bulb", 0.22, (8.0, 0.0, 8.20), m["light_housing"], segs=10, rings=8),
        cone("lh_roof", 0.85, 0.9, (8.0, 0.0, 9.05), m["paint"], segs=12),
        cylinder("lh_rail", 1.12, 0.04, (8.0, 0.0, 7.95), m["metal"], segs=16),
    ]

    pier = empty("pier", (0.0, 8.0, 0.0), size=0.4)
    pier_objs = [
        box("pier_deck", (3.2, 10.0, 0.16), (0.0, 8.0, 1.05), m["wood"], bevel=0.015),
        box("pier_beam", (0.18, 10.0, 0.22), (-1.4, 8.0, 0.82), m["wood_dark"]),
        box("pier_beam_r", (0.18, 10.0, 0.22), (1.4, 8.0, 0.82), m["wood_dark"]),
    ]
    for i, y in enumerate((4.0, 8.0, 12.0)):
        for x in (-1.3, 1.3):
            pier_objs.append(cylinder(f"pier_pile_{i}_{x}", 0.16, 3.2, (x, y, -0.4), m["wood_dark"], segs=8))

    pier_end = empty("pier_end", (0.0, 14.2, 0.0), size=0.3)
    pier_end_objs = [
        box("pier_end_deck", (4.4, 2.4, 0.16), (0.0, 14.2, 1.05), m["teak"], bevel=0.015),
        cylinder("pier_end_bollard", 0.12, 0.5, (1.6, 14.8, 1.35), m["metal_dark"], segs=10),
        box("pier_end_bench", (1.6, 0.4, 0.12), (0.0, 14.2, 1.28), m["wood"], bevel=0.015),
    ]

    apply_object_scales()
    parent_keep(shed, shed_objs)
    parent_keep(light, light_objs)
    parent_keep(pier, pier_objs)
    parent_keep(pier_end, pier_end_objs)
    export_glb(os.path.join(out_dir, "harbour.glb"))


def export_driver(out_dir: str):
    reset_scene()
    m = palette()
    seated_driver("driver", (0.0, 0.0, 0.0), m, scale=1.0)
    empty("driver_seat", (0.0, 0.0, 0.0))
    root_named("driver")
    export_glb(os.path.join(out_dir, "driver.glb"))


def main():
    args = parse_args(sys.argv)
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)
    print("=== trees ===")
    export_trees(out_dir)
    print("=== dock ===")
    export_dock(out_dir)
    print("=== buoy ===")
    export_buoy(out_dir)
    print("=== harbour ===")
    export_harbour(out_dir)
    print("=== driver ===")
    export_driver(out_dir)
    print("done")


if __name__ == "__main__":
    main()
