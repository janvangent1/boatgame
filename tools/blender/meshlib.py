"""Shared Blender helpers for game-ready boat / prop export.

Blender is Z-up. glTF export uses export_yup=True, so:
  Blender (X, Y, Z) -> Three.js (X, Z, -Y)
Boats are modelled with the bow toward Blender +Y so they face Three.js -Z.
Units are metres. Hull keels sit at the BoatSpec probe Y (Blender Z).
"""

from __future__ import annotations

import math
import os
from typing import Iterable, Sequence

import bmesh
import bpy
from mathutils import Vector


# ── scene ─────────────────────────────────────────────────────────────────────

def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def collection() -> bpy.types.Collection:
    return bpy.context.scene.collection


# ── materials (Principled BSDF) ───────────────────────────────────────────────

def _bsdf(mat: bpy.types.Material):
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return bsdf


def _set_input(bsdf, names: Sequence[str], value) -> None:
    for name in names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return


def make_material(
    name: str,
    color: tuple[float, float, float],
    *,
    roughness: float = 0.45,
    metallic: float = 0.0,
    coat: float = 0.0,
    coat_roughness: float = 0.08,
    transmission: float = 0.0,
    alpha: float = 1.0,
    ior: float = 1.45,
    emission: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    mat = bpy.data.materials.new(name)
    bsdf = _bsdf(mat)
    _set_input(bsdf, ("Base Color",), (*color, 1.0))
    _set_input(bsdf, ("Roughness",), roughness)
    _set_input(bsdf, ("Metallic",), metallic)
    _set_input(bsdf, ("Coat Weight", "Clearcoat"), coat)
    _set_input(bsdf, ("Coat Roughness", "Clearcoat Roughness"), coat_roughness)
    _set_input(bsdf, ("Transmission Weight", "Transmission"), transmission)
    _set_input(bsdf, ("Alpha",), alpha)
    _set_input(bsdf, ("IOR",), ior)
    if emission is not None:
        _set_input(bsdf, ("Emission Color", "Emission"), (*emission, 1.0))
        _set_input(bsdf, ("Emission Strength",), emission_strength)
    if alpha < 0.999 or transmission > 0.01:
        mat.blend_method = "BLEND"
        if hasattr(mat, "shadow_method"):
            mat.shadow_method = "HASHED"
        mat.use_backface_culling = False
    return mat


def palette() -> dict[str, bpy.types.Material]:
    """Named materials. Loader tints anything with paint/hull, and accent separately."""
    return {
        "paint": make_material("paint", (0.72, 0.12, 0.12), roughness=0.18, coat=1.0, coat_roughness=0.06),
        "paint_accent": make_material("paint_accent", (0.93, 0.93, 0.93), roughness=0.28, coat=0.7, coat_roughness=0.08),
        "hull": make_material("hull", (0.72, 0.12, 0.12), roughness=0.22, coat=0.85, coat_roughness=0.07),
        "glass": make_material(
            "glass", (0.45, 0.72, 0.88), roughness=0.04, transmission=0.85, alpha=0.45, ior=1.45, coat=1.0
        ),
        "metal": make_material("metal", (0.78, 0.79, 0.80), roughness=0.12, metallic=0.92),
        "metal_dark": make_material("metal_dark", (0.12, 0.13, 0.14), roughness=0.38, metallic=0.7),
        "rubber": make_material("rubber", (0.06, 0.06, 0.07), roughness=0.88, metallic=0.0),
        "interior": make_material("interior", (0.12, 0.11, 0.10), roughness=0.9),
        "seat": make_material("seat", (0.28, 0.18, 0.12), roughness=0.82),
        "wood": make_material("wood", (0.45, 0.30, 0.16), roughness=0.62),
        "wood_dark": make_material("wood_dark", (0.28, 0.18, 0.10), roughness=0.7),
        "white": make_material("white", (0.95, 0.95, 0.94), roughness=0.38, coat=0.35),
        "orange": make_material("orange", (0.95, 0.45, 0.08), roughness=0.55),
        "lifevest": make_material("lifevest", (0.95, 0.42, 0.05), roughness=0.7),
        "skin": make_material("skin", (0.96, 0.76, 0.58), roughness=0.72),
        "shirt": make_material("shirt", (0.10, 0.32, 0.62), roughness=0.8),
        "nav_green": make_material(
            "nav_green", (0.05, 0.85, 0.35), roughness=0.3, emission=(0.05, 0.9, 0.4), emission_strength=4.0
        ),
        "nav_red": make_material(
            "nav_red", (0.9, 0.08, 0.12), roughness=0.3, emission=(0.95, 0.1, 0.12), emission_strength=4.0
        ),
        "nav_white": make_material(
            "nav_white", (1.0, 1.0, 1.0), roughness=0.25, emission=(1.0, 1.0, 1.0), emission_strength=5.0
        ),
        "water": make_material("water", (0.05, 0.42, 0.72), roughness=0.06, transmission=0.4, alpha=0.75, coat=1.0),
        "deck": make_material("deck", (0.55, 0.58, 0.60), roughness=0.75),
        "teak": make_material("teak", (0.62, 0.42, 0.22), roughness=0.78),
        "foliage": make_material("foliage", (0.16, 0.42, 0.18), roughness=0.85),
        "foliage_dark": make_material("foliage_dark", (0.10, 0.28, 0.12), roughness=0.88),
        "bark": make_material("bark", (0.32, 0.20, 0.12), roughness=0.9),
        "sand": make_material("sand", (0.72, 0.64, 0.48), roughness=0.9),
        "light_housing": make_material("light_housing", (0.85, 0.82, 0.55), roughness=0.4, emission=(1.0, 0.95, 0.6), emission_strength=2.0),
    }


# ── object helpers ────────────────────────────────────────────────────────────

def link(obj: bpy.types.Object) -> bpy.types.Object:
    collection().objects.link(obj)
    return obj


def empty(name: str, loc=(0.0, 0.0, 0.0), size=0.25) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = size
    obj.location = loc
    return link(obj)


def assign_mat(obj: bpy.types.Object, mat: bpy.types.Material | None) -> None:
    if mat is None or obj.type != "MESH":
        return
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def shade_smooth(obj: bpy.types.Object, angle_deg: float = 40.0) -> None:
    if obj.type != "MESH":
        return
    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(angle_deg)
    try:
        obj.data.shade_smooth()
    except Exception:
        pass


def select_only(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_modifiers(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.modifiers:
        return
    select_only(obj)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as exc:
            print(f"  warn: could not apply {mod.name} on {obj.name}: {exc}")


def add_bevel(obj: bpy.types.Object, width=0.018, segments=2, angle=30.0) -> None:
    if obj.type != "MESH":
        return
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    mod.miter_outer = "MITER_ARC"
    apply_modifiers(obj)


def set_origin_world(obj: bpy.types.Object, world_loc) -> None:
    """Move mesh data so the object origin sits at world_loc, keeping verts in place."""
    if obj.type != "MESH":
        obj.location = world_loc
        return
    mw = obj.matrix_world.copy()
    target = Vector(world_loc)
    delta = mw.inverted() @ target - mw.inverted() @ mw.translation
    # simpler: bake location into mesh then set origin
    obj.data.transform(mw)
    obj.matrix_world.identity()
    for v in obj.data.vertices:
        v.co -= target
    obj.location = target
    obj.data.update()


def mesh_from_bm(name: str, bm: bmesh.types.BMesh, mat=None, smooth=True) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    link(obj)
    assign_mat(obj, mat)
    if smooth:
        shade_smooth(obj)
    return obj


def box(name, size, loc, mat, rot=(0.0, 0.0, 0.0), bevel=0.0) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    obj = mesh_from_bm(name, bm, mat, smooth=False)
    obj.location = loc
    obj.rotation_euler = rot
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2, angle=25)
        shade_smooth(obj, 50)
    return obj


def cylinder(name, radius, depth, loc, mat, rot=(0.0, 0.0, 0.0), segs=16, radius2=None) -> bpy.types.Object:
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=r2,
        depth=depth,
    )
    obj = mesh_from_bm(name, bm, mat, smooth=True)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def cone(name, radius, depth, loc, mat, rot=(0.0, 0.0, 0.0), segs=16) -> bpy.types.Object:
    return cylinder(name, radius, depth, loc, mat, rot=rot, segs=segs, radius2=0.001)


def sphere(name, radius, loc, mat, segs=16, rings=10, scale=(1.0, 1.0, 1.0)) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    obj = mesh_from_bm(name, bm, mat, smooth=True)
    obj.location = loc
    obj.scale = scale
    return obj


def torus(name, major, minor, loc, mat, rot=(0.0, 0.0, 0.0), segs=16, sides=8) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(
        align="WORLD",
        location=loc,
        rotation=rot,
        major_radius=major,
        minor_radius=minor,
        major_segments=segs,
        minor_segments=sides,
    )
    obj = bpy.context.active_object
    obj.name = name
    assign_mat(obj, mat)
    shade_smooth(obj)
    return obj


def plane(name, size, loc, mat, rot=(0.0, 0.0, 0.0)) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.0)
    sx, sy = size
    for v in bm.verts:
        v.co.x *= sx * 0.5
        v.co.y *= sy * 0.5
    obj = mesh_from_bm(name, bm, mat, smooth=False)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


# ── hull loft ─────────────────────────────────────────────────────────────────

def hull_ring(
    y: float,
    half_w: float,
    keel_z: float,
    chine_z: float,
    sheer_z: float,
    deck_z: float,
    *,
    flare: float = 0.06,
    keel_w: float = 0.04,
) -> list[tuple[float, float, float]]:
    """Closed 10-point station, clockwise looking toward +Y (bow)."""
    hw = max(half_w, 0.012)
    kw = min(keel_w, hw * 0.35)
    chine_w = hw * 0.78
    sheer_w = hw
    deck_w = max(hw - flare, hw * 0.55)
    return [
        (0.0, y, keel_z),
        (kw, y, keel_z + 0.012),
        (chine_w, y, chine_z),
        (sheer_w, y, sheer_z),
        (deck_w, y, deck_z),
        (-deck_w, y, deck_z),
        (-sheer_w, y, sheer_z),
        (-chine_w, y, chine_z),
        (-kw, y, keel_z + 0.012),
        (0.0, y, keel_z),  # duplicate keel closed by loft; last==first avoided below
    ][:-1]


def loft_rings(name: str, rings: Sequence[Sequence[Sequence[float]]], mat, cap=True, smooth=True) -> bpy.types.Object:
    if len(rings) < 2:
        raise ValueError("loft needs at least 2 rings")
    n = len(rings[0])
    bm = bmesh.new()
    loops = []
    for ring in rings:
        if len(ring) != n:
            raise ValueError("all loft rings must have the same vertex count")
        loops.append([bm.verts.new(Vector(p)) for p in ring])
    bm.verts.ensure_lookup_table()
    for i in range(len(rings) - 1):
        a, b = loops[i], loops[i + 1]
        for j in range(n):
            j2 = (j + 1) % n
            try:
                bm.faces.new((a[j], a[j2], b[j2], b[j]))
            except ValueError:
                pass
    if cap:
        try:
            bm.faces.new(list(reversed(loops[0])))
        except ValueError:
            pass
        try:
            bm.faces.new(loops[-1])
        except ValueError:
            pass
    return mesh_from_bm(name, bm, mat, smooth=smooth)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def station_profile(
    t: float,
    *,
    bow_taper: float,
    stern_taper: float,
    bow_min: float,
    stern_min: float,
) -> float:
    """t=0 stern, t=1 bow. Returns width scale."""
    w = 1.0
    if t >= 1.0 - bow_taper:
        u = (t - (1.0 - bow_taper)) / max(bow_taper, 1e-6)
        w *= lerp(1.0, bow_min, smoothstep(u) ** 0.85)
    if t <= stern_taper:
        u = 1.0 - t / max(stern_taper, 1e-6)
        w *= lerp(1.0, stern_min, smoothstep(u))
    return w


def build_hull(
    name: str,
    *,
    length: float,
    beam: float,
    keel_z: float,
    draft: float,
    freeboard: float,
    mat,
    n_stations: int = 16,
    bow_taper: float = 0.40,
    stern_taper: float = 0.08,
    bow_min: float = 0.05,
    stern_min: float = 0.78,
    bow_rise: float = 0.10,
    stern_rise: float = 0.02,
    flare: float = 0.05,
    y_offset: float = 0.0,
    x_offset: float = 0.0,
) -> bpy.types.Object:
    """Lofted displacement hull. Bow at +Y. Keel at keel_z."""
    half_l = length * 0.5
    chine_z = keel_z + draft * 0.55
    sheer_z = keel_z + draft + freeboard * 0.72
    deck_z = keel_z + draft + freeboard
    rings = []
    for i in range(n_stations):
        t = i / (n_stations - 1)
        y = -half_l + t * length + y_offset
        wscale = station_profile(
            t, bow_taper=bow_taper, stern_taper=stern_taper, bow_min=bow_min, stern_min=stern_min
        )
        # rocker: bow and stern keel rise slightly, midships deepest
        rocker = 0.0
        if t > 0.72:
            rocker = bow_rise * smoothstep((t - 0.72) / 0.28)
        elif t < 0.12:
            rocker = stern_rise * smoothstep((0.12 - t) / 0.12)
        sheer_boost = bow_rise * 0.55 * smoothstep(max(0.0, (t - 0.6) / 0.4))
        ring = hull_ring(
            y,
            beam * 0.5 * wscale,
            keel_z + rocker,
            chine_z + rocker * 0.65,
            sheer_z + sheer_boost,
            deck_z + sheer_boost * 0.4,
            flare=flare * wscale,
        )
        if x_offset:
            ring = [(p[0] + x_offset, p[1], p[2]) for p in ring]
        rings.append(ring)
    obj = loft_rings(name, rings, mat, cap=True, smooth=True)
    add_bevel(obj, width=min(0.025, beam * 0.02), segments=2, angle=35)
    shade_smooth(obj, 45)
    return obj


def build_canoe_hull(name, *, length, beam, keel_z, depth, mat, n_stations=18) -> bpy.types.Object:
    half_l = length * 0.5
    rings = []
    for i in range(n_stations):
        t = i / (n_stations - 1)
        y = -half_l + t * length
        # pointed both ends
        u = abs(t - 0.5) * 2.0
        wscale = max(0.04, math.cos(u * math.pi * 0.5) ** 0.65)
        rocker = 0.06 * (u ** 1.6)
        sheer = keel_z + depth
        ring = hull_ring(
            y,
            beam * 0.5 * wscale,
            keel_z + rocker,
            keel_z + depth * 0.45 + rocker * 0.5,
            sheer + 0.03 * u,
            sheer + 0.05,
            flare=0.03,
            keel_w=0.02,
        )
        rings.append(ring)
    obj = loft_rings(name, rings, mat, cap=True, smooth=True)
    add_bevel(obj, width=0.012, segments=2, angle=40)
    shade_smooth(obj)
    return obj


# ── details ───────────────────────────────────────────────────────────────────

def rail_run(prefix, x, y0, y1, z_deck, mat, posts=8, height=0.48, post_r=0.022) -> list:
    objs = []
    length = abs(y1 - y0)
    for i in range(posts):
        t = i / max(posts - 1, 1)
        y = lerp(y0, y1, t)
        objs.append(cylinder(f"{prefix}_post_{i}", post_r, height, (x, y, z_deck + height * 0.5), mat, segs=8))
    rail = cylinder(
        f"{prefix}_rail",
        post_r * 0.85,
        length,
        (x, (y0 + y1) * 0.5, z_deck + height),
        mat,
        rot=(math.pi / 2, 0.0, 0.0),
        segs=8,
    )
    objs.append(rail)
    mid = cylinder(
        f"{prefix}_mid",
        post_r * 0.65,
        length,
        (x, (y0 + y1) * 0.5, z_deck + height * 0.55),
        mat,
        rot=(math.pi / 2, 0.0, 0.0),
        segs=8,
    )
    objs.append(mid)
    return objs


def windshield(name, width, height, loc, mat, tilt=-0.38) -> bpy.types.Object:
    obj = box(name, (width, 0.045, height), loc, mat, rot=(tilt, 0.0, 0.0), bevel=0.008)
    return obj


def seat_bench(name, width, loc, mats) -> list:
    cushion = box(f"{name}_cushion", (width, 0.46, 0.12), loc, mats["seat"], bevel=0.02)
    back = box(
        f"{name}_back",
        (width, 0.08, 0.32),
        (loc[0], loc[1] - 0.22, loc[2] + 0.18),
        mats["seat"],
        rot=(0.18, 0.0, 0.0),
        bevel=0.015,
    )
    return [cushion, back]


def nav_lights(mats, x, y, z) -> list:
    g = sphere("nav_green", 0.055, (x, y, z), mats["nav_green"], segs=10, rings=8)
    r = sphere("nav_red", 0.055, (-x, y, z), mats["nav_red"], segs=10, rings=8)
    return [g, r]


def cleat(name, loc, mat) -> list:
    base = box(name, (0.16, 0.05, 0.03), loc, mat, bevel=0.006)
    horn = cylinder(f"{name}_horn", 0.018, 0.14, (loc[0], loc[1], loc[2] + 0.04), mat, rot=(0.0, math.pi / 2, 0.0), segs=8)
    return [base, horn]


def outboard(prefix, loc, mats, scale=1.0) -> list:
    x, y, z = loc
    body = box(f"{prefix}_cowl", (0.28 * scale, 0.38 * scale, 0.42 * scale), (x, y, z + 0.28 * scale), mats["metal_dark"], bevel=0.03)
    mid = cylinder(f"{prefix}_leg", 0.07 * scale, 0.42 * scale, (x, y + 0.02 * scale, z - 0.02 * scale), mats["metal_dark"], segs=12)
    skeg = box(f"{prefix}_skeg", (0.04 * scale, 0.18 * scale, 0.22 * scale), (x, y + 0.04 * scale, z - 0.28 * scale), mats["metal_dark"], bevel=0.008)
    hub = cylinder(
        f"{prefix}_prop",
        0.05 * scale,
        0.08 * scale,
        (x, y + 0.10 * scale, z - 0.22 * scale),
        mats["metal"],
        rot=(math.pi / 2, 0.0, 0.0),
        segs=10,
    )
    return [body, mid, skeg, hub]


def seated_driver(prefix: str, loc, mats, scale=1.0, shirt=None) -> list:
    """Simple seated figure with life vest. loc is hip/seat origin."""
    x, y, z = loc
    s = scale
    shirt_mat = shirt or mats["shirt"]
    objs = []
    hips = sphere(f"{prefix}_hips", 0.13 * s, (x, y, z + 0.08 * s), mats["interior"], segs=12, rings=8, scale=(1.15, 0.9, 0.7))
    torso = cylinder(f"{prefix}_torso", 0.13 * s, 0.32 * s, (x, y + 0.02 * s, z + 0.30 * s), shirt_mat, segs=12)
    vest = cylinder(f"{prefix}_vest", 0.145 * s, 0.22 * s, (x, y + 0.02 * s, z + 0.32 * s), mats["lifevest"], segs=12)
    head = sphere(f"{prefix}_head", 0.11 * s, (x, y + 0.02 * s, z + 0.56 * s), mats["skin"], segs=12, rings=8)
    cap = sphere(
        f"{prefix}_cap",
        0.118 * s,
        (x, y + 0.02 * s, z + 0.60 * s),
        mats["nav_red"],
        segs=12,
        rings=6,
        scale=(1.0, 1.0, 0.55),
    )
    objs += [hips, torso, vest, head, cap]
    for side, sx in (("L", -1.0), ("R", 1.0)):
        thigh = cylinder(
            f"{prefix}_thigh_{side}",
            0.055 * s,
            0.28 * s,
            (x + sx * 0.08 * s, y + 0.16 * s, z + 0.06 * s),
            mats["interior"],
            rot=(math.pi / 2, 0.0, 0.0),
            segs=8,
        )
        shin = cylinder(
            f"{prefix}_shin_{side}",
            0.045 * s,
            0.26 * s,
            (x + sx * 0.08 * s, y + 0.30 * s, z - 0.08 * s),
            mats["interior"],
            segs=8,
        )
        arm = cylinder(
            f"{prefix}_arm_{side}",
            0.04 * s,
            0.28 * s,
            (x + sx * 0.16 * s, y + 0.10 * s, z + 0.32 * s),
            shirt_mat,
            rot=(1.1, 0.0, sx * 0.25),
            segs=8,
        )
        objs += [thigh, shin, arm]
    return objs


def parent_keep(root: bpy.types.Object, objs: Iterable[bpy.types.Object]) -> None:
    bpy.context.view_layer.update()
    for obj in objs:
        if obj is None or obj == root:
            continue
        mw = obj.matrix_world.copy()
        obj.parent = root
        obj.matrix_world = mw
    bpy.context.view_layer.update()


def all_mesh_objects() -> list[bpy.types.Object]:
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def bounds_z() -> tuple[float, float]:
    zs = []
    for obj in all_mesh_objects():
        for corner in obj.bound_box:
            zs.append((obj.matrix_world @ Vector(corner)).z)
    if not zs:
        return (0.0, 0.0)
    return (min(zs), max(zs))


def tri_count() -> int:
    total = 0
    for obj in all_mesh_objects():
        mesh = obj.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def export_glb(path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        use_selection=False,
        export_extras=True,
    )
    size = os.path.getsize(path)
    z0, z1 = bounds_z()
    print(f"exported {path}  ({size} bytes, {tri_count()} tris, z=[{z0:.3f},{z1:.3f}])")


def apply_object_scales() -> None:
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        if obj.scale[:] != (1.0, 1.0, 1.0) or obj.rotation_euler[:] != (0.0, 0.0, 0.0):
            select_only(obj)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
