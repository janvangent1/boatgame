"""Build all 8 game boats and export GLBs.

Usage (from repo root):
  blender -b --factory-startup -P tools/blender/make_boats.py -- --out public/models/boats
"""

from __future__ import annotations

import argparse
import math
import os
import sys

import bpy

# Allow `blender -P tools/blender/make_boats.py` to import meshlib next to this file.
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from meshlib import (  # noqa: E402
    add_bevel,
    apply_object_scales,
    box,
    build_canoe_hull,
    build_hull,
    cleat,
    cylinder,
    empty,
    export_glb,
    nav_lights,
    outboard,
    palette,
    parent_keep,
    rail_run,
    reset_scene,
    seat_bench,
    seated_driver,
    shade_smooth,
    sphere,
    torus,
    windshield,
)


HULL_BOTTOM = {
    "speedboat": -0.50,
    "jetski": -0.42,
    "catamaran": -0.62,
    "cruiseship": -0.65,
    "containership": -0.65,
    "fishingboat": -0.58,
    "canoe": -0.28,
    "duckboat": -0.35,
}


def parse_args(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="public/models/boats")
    return p.parse_args(argv)


def finish_boat(root_name: str, extras: list) -> bpy.types.Object:
    apply_object_scales()
    root = empty(root_name, (0, 0, 0), size=0.4)
    objs = [o for o in bpy.context.scene.objects if o != root]
    parent_keep(root, objs)
    return root


def build_speedboat():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["speedboat"]
    hull = build_hull(
        "hull",
        length=5.05,
        beam=1.92,
        keel_z=keel,
        draft=0.42,
        freeboard=0.48,
        mat=m["paint"],
        n_stations=18,
        bow_taper=0.42,
        stern_taper=0.06,
        bow_min=0.06,
        stern_min=0.86,
        bow_rise=0.12,
        flare=0.07,
    )
    deck = build_hull(
        "deck",
        length=4.55,
        beam=1.62,
        keel_z=keel + 0.78,
        draft=0.04,
        freeboard=0.05,
        mat=m["paint_accent"],
        n_stations=12,
        bow_taper=0.40,
        stern_min=0.9,
        bow_min=0.12,
        bow_rise=0.04,
        flare=0.02,
    )
    cockpit = box("cockpit", (1.18, 1.55, 0.16), (0.0, -0.35, keel + 0.86), m["interior"], bevel=0.02)
    shield = windshield("windshield", 1.28, 0.40, (0.0, 0.72, keel + 1.18), m["glass"], tilt=-0.42)
    shield_frame = box("windshield_frame", (1.34, 0.05, 0.05), (0.0, 0.78, keel + 1.00), m["metal"], bevel=0.006)
    extras = [hull, deck, cockpit, shield, shield_frame]
    extras += seat_bench("seat_fwd", 1.08, (0.0, 0.05, keel + 1.02), m)
    extras += seat_bench("seat_aft", 1.08, (0.0, -0.85, keel + 1.02), m)
    extras.append(box("engine_cover", (1.12, 0.78, 0.28), (0.0, -1.95, keel + 1.08), m["paint"], bevel=0.03))
    extras += outboard("outboard", (0.0, -2.48, keel + 0.72), m, scale=1.05)
    extras += cleat("cleat_port", (-0.48, 2.05, keel + 0.92), m["metal"])
    extras += cleat("cleat_stbd", (0.48, 2.05, keel + 0.92), m["metal"])
    extras += rail_run("rail_p", -0.88, -1.6, 1.4, keel + 0.90, m["metal"], posts=6, height=0.28, post_r=0.016)
    extras += rail_run("rail_s", 0.88, -1.6, 1.4, keel + 0.90, m["metal"], posts=6, height=0.28, post_r=0.016)
    extras += nav_lights(m, 0.72, 2.15, keel + 0.95)
    extras.append(cylinder("rubrail_p", 0.03, 4.4, (-0.96, 0.0, keel + 0.78), m["rubber"], rot=(math.pi / 2, 0, 0), segs=8))
    extras.append(cylinder("rubrail_s", 0.03, 4.4, (0.96, 0.0, keel + 0.78), m["rubber"], rot=(math.pi / 2, 0, 0), segs=8))
    extras.append(cylinder("wheel", 0.14, 0.04, (0.0, 0.42, keel + 1.22), m["rubber"], rot=(1.15, 0, 0), segs=14))
    extras += seated_driver("driver", (0.0, -0.05, keel + 1.02), m, scale=0.95)
    extras.append(empty("driver_seat", (0.0, -0.05, keel + 1.02)))
    finish_boat("speedboat", extras)


def build_jetski():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["jetski"]
    hull = build_hull(
        "hull",
        length=2.75,
        beam=1.02,
        keel_z=keel,
        draft=0.28,
        freeboard=0.32,
        mat=m["paint"],
        n_stations=16,
        bow_taper=0.52,
        stern_taper=0.10,
        bow_min=0.10,
        stern_min=0.80,
        bow_rise=0.10,
        flare=0.04,
    )
    deck = build_hull(
        "deck",
        length=2.35,
        beam=0.78,
        keel_z=keel + 0.50,
        draft=0.03,
        freeboard=0.04,
        mat=m["paint_accent"],
        n_stations=12,
        bow_taper=0.48,
        bow_min=0.16,
        stern_min=0.88,
        bow_rise=0.03,
        flare=0.015,
    )
    seat = cylinder("seat", 0.20, 1.05, (0.0, -0.18, keel + 0.72), m["seat"], rot=(math.pi / 2, 0, 0), segs=14)
    seat.scale = (1.15, 1.0, 0.72)
    extras = [hull, deck, seat]
    extras.append(cylinder("stem", 0.035, 0.48, (0.0, 0.72, keel + 0.78), m["metal"], rot=(0.48, 0, 0), segs=10))
    extras.append(cylinder("bars", 0.028, 0.68, (0.0, 0.88, keel + 1.00), m["metal"], rot=(0, math.pi / 2, 0), segs=10))
    extras.append(cylinder("grip_l", 0.038, 0.10, (-0.32, 0.88, keel + 1.00), m["rubber"], rot=(0, math.pi / 2, 0), segs=8))
    extras.append(cylinder("grip_r", 0.038, 0.10, (0.32, 0.88, keel + 1.00), m["rubber"], rot=(0, math.pi / 2, 0), segs=8))
    extras.append(box("scoop", (0.52, 0.24, 0.10), (0.0, 1.18, keel + 0.38), m["metal_dark"], bevel=0.015))
    extras.append(box("sponson_l", (0.10, 0.70, 0.12), (-0.52, -0.15, keel + 0.32), m["paint_accent"], bevel=0.02))
    extras.append(box("sponson_r", (0.10, 0.70, 0.12), (0.52, -0.15, keel + 0.32), m["paint_accent"], bevel=0.02))
    extras.append(cylinder("jet_nozzle", 0.07, 0.16, (0.0, -1.32, keel + 0.22), m["metal_dark"], rot=(math.pi / 2, 0, 0), segs=12))
    extras += seated_driver("driver", (0.0, -0.12, keel + 0.70), m, scale=0.86)
    extras.append(empty("driver_seat", (0.0, -0.12, keel + 0.70)))
    finish_boat("jetski", extras)


def build_catamaran():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["catamaran"]
    extras = []
    for side, x in (("port", -1.55), ("stbd", 1.55)):
        extras.append(
            build_hull(
                f"hull_{side}",
                length=5.85,
                beam=0.86,
                keel_z=keel,
                draft=0.48,
                freeboard=0.42,
                mat=m["paint"],
                n_stations=16,
                bow_taper=0.44,
                stern_taper=0.07,
                bow_min=0.07,
                stern_min=0.84,
                bow_rise=0.10,
                flare=0.04,
                x_offset=x,
            )
        )
        extras.append(
            build_hull(
                f"stripe_{side}",
                length=5.40,
                beam=0.62,
                keel_z=keel + 0.78,
                draft=0.03,
                freeboard=0.04,
                mat=m["paint_accent"],
                n_stations=10,
                bow_taper=0.40,
                bow_min=0.12,
                stern_min=0.9,
                bow_rise=0.03,
                flare=0.015,
                x_offset=x,
            )
        )
    extras.append(box("bridgedeck", (3.55, 4.55, 0.12), (0.0, 0.0, 0.30), m["paint_accent"], bevel=0.02))
    extras.append(box("cabin", (2.40, 2.20, 0.88), (0.0, -0.25, 0.86), m["white"], bevel=0.04))
    extras.append(box("cabin_glass", (2.42, 1.85, 0.34), (0.0, -0.25, 0.98), m["glass"]))
    extras.append(box("cabin_roof", (2.70, 2.50, 0.10), (0.0, -0.25, 1.36), m["paint"], bevel=0.02))
    extras += rail_run("rail_p", -1.72, -2.4, 2.3, 0.36, m["metal"], posts=8, height=0.50)
    extras += rail_run("rail_s", 1.72, -2.4, 2.3, 0.36, m["metal"], posts=8, height=0.50)
    extras += nav_lights(m, 1.78, 2.70, 0.38)
    extras.append(cylinder("mast", 0.03, 1.15, (0.0, -0.25, 1.95), m["metal"], segs=8))
    extras.append(sphere("mast_light", 0.07, (0.0, -0.25, 2.55), m["nav_white"], segs=10, rings=8))
    extras += outboard("outboard_p", (-1.55, -2.85, keel + 0.70), m, scale=0.85)
    extras += outboard("outboard_s", (1.55, -2.85, keel + 0.70), m, scale=0.85)
    extras += seated_driver("driver", (0.0, 1.50, 0.42), m, scale=0.95)
    extras.append(empty("driver_seat", (0.0, 1.50, 0.42)))
    finish_boat("catamaran", extras)


def build_cruiseship():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["cruiseship"]
    hull = build_hull(
        "hull",
        length=13.6,
        beam=5.45,
        keel_z=keel,
        draft=0.85,
        freeboard=0.70,
        mat=m["paint"],
        n_stations=24,
        bow_taper=0.28,
        stern_taper=0.05,
        bow_min=0.22,
        stern_min=0.92,
        bow_rise=0.08,
        flare=0.10,
    )
    extras = [hull]
    extras.append(box("freeboard", (5.50, 13.5, 0.62), (0.0, 0.0, 0.55), m["white"], bevel=0.03))
    decks = [
        ("deck1", 5.35, 13.2, 1.55, 1.55),
        ("deck2", 4.95, 11.4, 1.45, 3.10),
        ("deck3", 4.35, 9.2, 1.35, 4.55),
    ]
    for name, w, length, h, z in decks:
        extras.append(box(name, (w, length, h), (0.0, -0.15, z), m["white"], bevel=0.04))
        extras.append(box(f"{name}_glass", (w + 0.02, length * 0.92, 0.28), (0.0, -0.05, z + 0.15), m["glass"]))
        extras.append(box(f"{name}_glass_b", (w + 0.02, length * 0.92, 0.22), (0.0, -0.05, z - 0.28), m["glass"]))
        nwin = 16 if name == "deck1" else 12
        for i in range(nwin):
            y = -length * 0.42 + (length * 0.84) * (i / max(nwin - 1, 1)) - 0.15
            extras.append(box(f"{name}_win_p_{i}", (0.06, 0.38, 0.30), (-w * 0.5 - 0.01, y, z + 0.12), m["glass"]))
            extras.append(box(f"{name}_win_s_{i}", (0.06, 0.38, 0.30), (w * 0.5 + 0.01, y, z + 0.12), m["glass"]))
            extras.append(box(f"{name}_winb_p_{i}", (0.06, 0.38, 0.24), (-w * 0.5 - 0.01, y, z - 0.28), m["glass"]))
            extras.append(box(f"{name}_winb_s_{i}", (0.06, 0.38, 0.24), (w * 0.5 + 0.01, y, z - 0.28), m["glass"]))
    extras.append(box("bridge", (3.75, 3.30, 1.15), (0.0, 3.05, 6.05), m["white"], bevel=0.04))
    extras.append(box("bridge_glass", (3.78, 3.05, 0.55), (0.0, 3.05, 6.10), m["glass"]))
    # Funnel tops at contract (0, 7.60, 1.0) and (0, 7.60, 3.6) in Three.js
    # Blender: Y = -Z_three, Z = Y_three
    for i, y_bl in enumerate((-1.0, -3.6)):
        extras.append(cylinder(f"funnel_{i}_body", 0.70, 1.85, (0.0, y_bl, 6.62), m["paint"], segs=16, radius2=0.58))
        extras.append(cylinder(f"funnel_{i}_rim", 0.60, 0.18, (0.0, y_bl, 7.52), m["metal_dark"], segs=16))
        extras.append(empty(f"funnel_{i}", (0.0, y_bl, 7.60), size=0.3))
    for sx in (-2.72, 2.72):
        for i, y in enumerate((-2.4, -0.4, 1.6)):
            extras.append(box(f"lifeboat_{sx}_{i}", (0.55, 1.28, 0.40), (sx, y, 4.45), m["orange"], bevel=0.04))
    extras += rail_run("prom_p", -2.68, -6.4, 6.2, 3.85, m["metal"], posts=18, height=0.50, post_r=0.025)
    extras += rail_run("prom_s", 2.68, -6.4, 6.2, 3.85, m["metal"], posts=18, height=0.50, post_r=0.025)
    extras += rail_run("deck2_p", -2.45, -5.4, 5.2, 3.82, m["metal"], posts=14, height=0.46, post_r=0.022)
    extras += rail_run("deck2_s", 2.45, -5.4, 5.2, 3.82, m["metal"], posts=14, height=0.46, post_r=0.022)
    extras += rail_run("deck3_p", -2.15, -4.3, 4.1, 5.22, m["metal"], posts=12, height=0.44, post_r=0.020)
    extras += rail_run("deck3_s", 2.15, -4.3, 4.1, 5.22, m["metal"], posts=12, height=0.44, post_r=0.020)
    extras += nav_lights(m, 2.80, 6.55, 1.35)
    extras.append(cylinder("mast", 0.055, 3.1, (0.0, 4.45, 8.05), m["metal"], segs=8))
    extras.append(sphere("mast_light", 0.11, (0.0, 4.45, 9.65), m["nav_white"], segs=10, rings=8))
    extras.append(box("pool_deck", (3.0, 3.9, 0.08), (0.0, -3.45, 4.12), m["teak"], bevel=0.01))
    extras.append(box("pool", (2.0, 2.7, 0.22), (0.0, -3.45, 4.18), m["water"], bevel=0.02))
    extras.append(cylinder("slide_l", 0.18, 2.4, (-1.7, -3.2, 4.85), m["orange"], rot=(0.7, 0.4, 0), segs=10))
    extras.append(cylinder("slide_r", 0.18, 2.4, (1.7, -3.2, 4.85), m["orange"], rot=(0.7, -0.4, 0), segs=10))
    for sx in (-0.9, 0.9):
        extras.append(cylinder(f"hawse_{sx}", 0.13, 0.12, (sx, 6.55, 0.18), m["metal_dark"], rot=(math.pi / 2, 0, 0), segs=10))
    extras.append(empty("driver_seat", (0.0, 3.2, 6.2)))
    finish_boat("cruiseship", extras)


def build_containership():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["containership"]
    hull = build_hull(
        "hull",
        length=13.6,
        beam=5.45,
        keel_z=keel,
        draft=0.90,
        freeboard=0.62,
        mat=m["paint"],
        n_stations=20,
        bow_taper=0.38,
        stern_taper=0.05,
        bow_min=0.12,
        stern_min=0.92,
        bow_rise=0.07,
        flare=0.08,
    )
    extras = [hull]
    extras.append(box("freeboard", (5.50, 13.4, 0.52), (0.0, 0.0, 0.52), m["paint"], bevel=0.025))
    extras.append(box("weather_deck", (5.25, 13.2, 0.10), (0.0, 0.0, 0.82), m["deck"], bevel=0.01))
    from meshlib import make_material
    palette_boxes = [
        make_material("container_blue", (0.10, 0.37, 0.70), roughness=0.55),
        m["orange"],
        make_material("container_red", (0.72, 0.14, 0.14), roughness=0.55),
        make_material("container_green", (0.18, 0.48, 0.22), roughness=0.55),
        make_material("container_yellow", (0.90, 0.74, 0.16), roughness=0.55),
        m["metal_dark"],
        m["shirt"],
    ]
    bay_count = 6
    bay_spacing = 1.22
    bay_start = 5.55  # bow-ward in Blender +Y? cargo sits forward of aft house
    # aft house toward -Y (Three +Z)
    row_xs = (-1.86, -0.62, 0.62, 1.86)
    for b in range(bay_count):
        y = bay_start - b * bay_spacing
        extras.append(box(f"hatch_{b}", (5.05, 1.12, 0.08), (0.0, y, 0.92), m["orange"], bevel=0.01))
        for r, x in enumerate(row_xs):
            stack_h = 2 + ((r * 2 + b) % 4)
            for layer in range(stack_h):
                mat = palette_boxes[(r + b + layer) % len(palette_boxes)]
                z = 1.28 + layer * 0.66
                extras.append(box(f"crate_{b}_{r}_{layer}", (1.12, 1.02, 0.60), (x, y, z), mat, bevel=0.015))
    # aft accommodation — Three z ≈ 4.7 → Blender y ≈ -4.7
    sz = -4.7
    extras.append(box("house1", (3.15, 2.55, 1.65), (0.0, sz, 1.70), m["white"], bevel=0.03))
    extras.append(box("house2", (2.65, 2.10, 1.15), (0.0, sz, 3.00), m["white"], bevel=0.03))
    extras.append(box("house3", (2.25, 1.80, 0.95), (0.0, sz, 4.10), m["white"], bevel=0.03))
    extras.append(box("house_glass1", (3.05, 2.00, 0.24), (0.0, sz + 0.05, 1.55), m["glass"]))
    extras.append(box("house_glass2", (2.55, 1.70, 0.22), (0.0, sz + 0.05, 2.75), m["glass"]))
    extras.append(box("house_glass3", (2.15, 1.50, 0.22), (0.0, sz + 0.05, 3.85), m["glass"]))
    # funnel top near (0, 6.60, 6.15) Three → Blender (0, -6.15, 6.60)
    extras.append(cylinder("funnel_body", 0.62, 1.85, (0.0, -6.15, 5.62), m["paint"], segs=16, radius2=0.52))
    extras.append(cylinder("funnel_rim", 0.54, 0.16, (0.0, -6.15, 6.52), m["metal_dark"], segs=16))
    extras.append(empty("funnel_0", (0.0, -6.15, 6.60), size=0.3))
    extras.append(cylinder("bridge_mast", 0.03, 0.9, (0.0, sz + 0.55, 5.05), m["metal"], segs=8))
    extras.append(box("radar", (0.40, 0.12, 0.06), (0.0, sz + 0.55, 5.48), m["metal_dark"], bevel=0.01))
    extras.append(sphere("mast_light", 0.07, (0.0, sz + 0.55, 5.58), m["nav_white"], segs=8, rings=6))
    extras.append(cylinder("foremast", 0.03, 1.35, (0.0, 5.85, 1.55), m["metal"], segs=8))
    extras.append(sphere("fore_light", 0.06, (0.0, 5.85, 2.25), m["nav_white"], segs=8, rings=6))
    extras.append(box("stern_lifeboat", (0.60, 1.25, 0.40), (0.0, sz - 1.50, 2.55), m["orange"], bevel=0.04))
    extras += nav_lights(m, 2.50, 6.35, 1.00)
    extras += rail_run("rail_p", -2.55, -6.2, 6.0, 0.88, m["metal"], posts=12, height=0.42, post_r=0.02)
    extras += rail_run("rail_s", 2.55, -6.2, 6.0, 0.88, m["metal"], posts=12, height=0.42, post_r=0.02)
    extras.append(empty("driver_seat", (0.0, sz, 4.2)))
    finish_boat("containership", extras)


def build_fishingboat():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["fishingboat"]
    hull = build_hull(
        "hull",
        length=6.15,
        beam=2.70,
        keel_z=keel,
        draft=0.62,
        freeboard=0.55,
        mat=m["paint"],
        n_stations=16,
        bow_taper=0.38,
        stern_taper=0.07,
        bow_min=0.10,
        stern_min=0.88,
        bow_rise=0.10,
        flare=0.08,
    )
    extras = [hull]
    extras.append(
        build_hull(
            "workdeck",
            length=5.50,
            beam=2.15,
            keel_z=keel + 1.00,
            draft=0.04,
            freeboard=0.05,
            mat=m["wood"],
            n_stations=12,
            bow_taper=0.36,
            bow_min=0.16,
            stern_min=0.9,
            bow_rise=0.03,
            flare=0.02,
        )
    )
    extras.append(box("wheelhouse", (1.55, 1.40, 1.05), (0.0, 0.85, keel + 1.55), m["white"], bevel=0.03))
    extras.append(box("wheelhouse_glass", (1.57, 1.38, 0.36), (0.0, 0.85, keel + 1.78), m["glass"]))
    extras.append(box("wheelhouse_roof", (1.75, 1.58, 0.08), (0.0, 0.85, keel + 2.12), m["paint"], bevel=0.015))
    extras.append(cylinder("stack", 0.09, 0.55, (0.38, 0.30, keel + 2.35), m["metal_dark"], segs=10, radius2=0.11))
    extras.append(cylinder("mast", 0.045, 1.55, (0.0, 0.85, keel + 2.85), m["wood_dark"], segs=8))
    extras.append(box("radar", (0.34, 0.12, 0.05), (0.0, 0.85, keel + 3.62), m["metal_dark"], bevel=0.008))
    extras.append(cylinder("boom_p", 0.04, 2.55, (-1.05, 0.55, keel + 2.55), m["wood_dark"], rot=(0.18, 1.05, 0), segs=8))
    extras.append(cylinder("boom_s", 0.04, 2.55, (1.05, 0.55, keel + 2.55), m["wood_dark"], rot=(0.18, -1.05, 0), segs=8))
    extras.append(cylinder("net_drum", 0.32, 1.05, (0.0, -2.30, keel + 1.45), m["wood"], rot=(0, math.pi / 2, 0), segs=14))
    extras.append(cylinder("gantry_p", 0.045, 1.28, (-0.55, -2.50, keel + 1.90), m["metal"], rot=(-0.35, 0, 0), segs=8))
    extras.append(cylinder("gantry_s", 0.045, 1.28, (0.55, -2.50, keel + 1.90), m["metal"], rot=(-0.35, 0, 0), segs=8))
    extras.append(cylinder("gantry_top", 0.04, 1.10, (0.0, -2.32, keel + 2.42), m["metal"], rot=(0, math.pi / 2, 0), segs=8))
    for i, (x, y) in enumerate(((-0.7, -1.25), (0.7, -1.25), (-0.7, -1.70), (0.7, -1.70))):
        extras.append(box(f"tote_{i}", (0.42, 0.42, 0.32), (x, y, keel + 1.22), m["orange"], bevel=0.02))
    for sx in (-1.32, 1.32):
        for i, y in enumerate((2.15, 1.05, -0.15, -1.25)):
            extras.append(torus(f"fender_{sx}_{i}", 0.16, 0.055, (sx, y, keel + 0.95), m["rubber"], rot=(0, math.pi / 2, 0), segs=12, sides=8))
    extras += nav_lights(m, 0.88, 2.70, keel + 1.12)
    extras += rail_run("rail_p", -1.22, -2.6, 1.8, keel + 1.10, m["metal"], posts=7, height=0.42, post_r=0.018)
    extras += rail_run("rail_s", 1.22, -2.6, 1.8, keel + 1.10, m["metal"], posts=7, height=0.42, post_r=0.018)
    extras += seated_driver("driver", (0.0, 0.80, keel + 1.20), m, scale=0.92)
    extras.append(empty("driver_seat", (0.0, 0.80, keel + 1.20)))
    finish_boat("fishingboat", extras)


def build_canoe():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["canoe"]
    hull = build_canoe_hull("hull", length=4.05, beam=0.84, keel_z=keel, depth=0.32, mat=m["paint"], n_stations=20)
    extras = [hull]
    extras.append(build_canoe_hull("gunwale", length=3.80, beam=0.74, keel_z=keel + 0.30, depth=0.05, mat=m["paint_accent"], n_stations=16))
    extras.append(box("thwart_fwd", (0.70, 0.08, 0.04), (0.0, 0.40, keel + 0.34), m["wood_dark"], bevel=0.008))
    extras.append(box("thwart_aft", (0.70, 0.08, 0.04), (0.0, -0.50, keel + 0.34), m["wood_dark"], bevel=0.008))
    extras.append(box("drybag", (0.30, 0.34, 0.22), (0.0, -1.35, keel + 0.38), m["metal_dark"], bevel=0.03))
    extras += seated_driver("driver", (0.0, 0.05, keel + 0.28), m, scale=0.82)
    extras.append(empty("driver_seat", (0.0, 0.05, keel + 0.28)))

    # Separate paddle object named exactly "paddle". Shaft along Blender Z → Three Y.
    # Boat.ts overwrites rotation.x / rotation.z each frame.
    shaft = cylinder("paddle_shaft", 0.028, 1.70, (0.0, 0.0, 0.0), m["wood"], segs=10)
    blade_a = box("paddle_blade_a", (0.22, 0.03, 0.52), (0.0, 0.0, 0.88), m["orange"], bevel=0.01)
    blade_b = box("paddle_blade_b", (0.22, 0.03, 0.52), (0.0, 0.0, -0.88), m["orange"], bevel=0.01)
    # Join blades into the shaft mesh so the node name stays "paddle".
    bpy.ops.object.select_all(action="DESELECT")
    shaft.select_set(True)
    blade_a.select_set(True)
    blade_b.select_set(True)
    bpy.context.view_layer.objects.active = shaft
    bpy.ops.object.join()
    shaft.name = "paddle"
    shaft.location = (0.48, 0.05, 0.78)
    extras.append(shaft)
    finish_boat("canoe", extras)


def build_duckboat():
    reset_scene()
    m = palette()
    keel = HULL_BOTTOM["duckboat"]
    # Flattened rubber-duck body. Lowest point pinned to keel.
    body = sphere("body", 1.05, (0.0, -0.12, keel + 0.78), m["paint"], segs=24, rings=16, scale=(1.18, 1.38, 0.74))
    extras = [body]
    extras.append(sphere("belly", 0.72, (0.0, -0.05, keel + 0.42), m["paint"], segs=18, rings=12, scale=(1.25, 1.35, 0.55)))
    extras.append(sphere("head", 0.52, (0.0, 1.32, keel + 1.22), m["paint"], segs=18, rings=12))
    extras.append(sphere("cheek_l", 0.18, (-0.28, 1.48, keel + 1.12), m["paint_accent"], segs=10, rings=8, scale=(1.0, 0.7, 0.8)))
    extras.append(sphere("cheek_r", 0.18, (0.28, 1.48, keel + 1.12), m["paint_accent"], segs=10, rings=8, scale=(1.0, 0.7, 0.8)))
    beak = sphere("beak", 0.28, (0.0, 1.82, keel + 1.05), m["paint_accent"], segs=14, rings=10, scale=(1.15, 1.35, 0.45))
    extras.append(beak)
    extras.append(sphere("eye_l", 0.075, (-0.22, 1.58, keel + 1.38), m["rubber"], segs=10, rings=8))
    extras.append(sphere("eye_r", 0.075, (0.22, 1.58, keel + 1.38), m["rubber"], segs=10, rings=8))
    extras.append(sphere("wing_l", 0.42, (-1.08, -0.10, keel + 0.72), m["paint"], segs=14, rings=10, scale=(0.42, 1.15, 0.72)))
    extras.append(sphere("wing_r", 0.42, (1.08, -0.10, keel + 0.72), m["paint"], segs=14, rings=10, scale=(0.42, 1.15, 0.72)))
    extras.append(sphere("tail", 0.32, (0.0, -1.48, keel + 0.95), m["paint"], segs=12, rings=8, scale=(0.85, 1.15, 0.7)))
    extras.append(box("saddle", (0.62, 0.50, 0.14), (0.0, -0.15, keel + 1.18), m["orange"], bevel=0.03))
    extras.append(cylinder("bar_stem", 0.032, 0.40, (0.0, 0.50, keel + 1.38), m["metal"], segs=8))
    extras.append(cylinder("bars", 0.028, 0.55, (0.0, 0.50, keel + 1.58), m["metal"], rot=(0, math.pi / 2, 0), segs=8))
    extras += outboard("outboard", (0.0, -1.55, keel + 0.55), m, scale=0.7)
    extras += seated_driver("driver", (0.0, -0.12, keel + 1.18), m, scale=0.88)
    extras.append(empty("driver_seat", (0.0, -0.12, keel + 1.18)))
    finish_boat("duckboat", extras)

    # Pin lowest mesh point to contract keel after scales.
    apply_object_scales()
    min_z = 1e9
    from mathutils import Vector

    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            min_z = min(min_z, (obj.matrix_world @ Vector(corner)).z)
    dz = keel - min_z
    if abs(dz) > 1e-4:
        for obj in bpy.context.scene.objects:
            if obj.parent is None:
                obj.location.z += dz


BUILDERS = {
    "speedboat": build_speedboat,
    "jetski": build_jetski,
    "catamaran": build_catamaran,
    "cruiseship": build_cruiseship,
    "containership": build_containership,
    "fishingboat": build_fishingboat,
    "canoe": build_canoe,
    "duckboat": build_duckboat,
}


def main():
    args = parse_args(sys.argv)
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)
    for boat_id, builder in BUILDERS.items():
        print(f"=== building {boat_id} ===")
        builder()
        export_glb(os.path.join(out_dir, f"{boat_id}.glb"))
    print("done")


if __name__ == "__main__":
    main()
