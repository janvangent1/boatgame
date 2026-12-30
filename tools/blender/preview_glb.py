"""Render quick Workbench previews of GLB candidates."""
from __future__ import annotations

import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def parse_args(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    src = argv[0] if argv else ""
    out = argv[1] if len(argv) > 1 else ""
    return src, out


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bounds():
    xs, ys, zs = [], [], []
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def setup_world():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = False
    world.color = (0.18, 0.28, 0.38)


def add_camera(bb):
    xmin, xmax, ymin, ymax, zmin, zmax = bb
    cx = (xmin + xmax) * 0.5
    cy = (ymin + ymax) * 0.5
    cz = (zmin + zmax) * 0.5
    span = max(xmax - xmin, ymax - ymin, zmax - zmin, 0.5)
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    # Look from starboard-bow quarter: +X, -Y, elevated. Bow guess is -Y or +Y; this still shows silhouette.
    cam.location = (cx + span * 1.15, cy - span * 1.35, cz + span * 0.55)
    direction = Vector((cx, cy, cz)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_data.lens = 50
    # light
    light_data = bpy.data.lights.new("sun", "SUN")
    light_data.energy = 3.0
    light = bpy.data.objects.new("sun", light_data)
    bpy.context.scene.collection.objects.link(light)
    light.rotation_euler = (math.radians(45), math.radians(15), math.radians(30))


def main():
    src, out = parse_args(sys.argv)
    reset()
    setup_world()
    bpy.ops.import_scene.gltf(filepath=src)
    bb = bounds()
    print("bounds", bb)
    add_camera(bb)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.context.scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print("wrote", out)


if __name__ == "__main__":
    main()
