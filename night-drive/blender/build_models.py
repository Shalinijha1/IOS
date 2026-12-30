"""Builds every 3D model of Night Drive and exports each one as a GLB file.

Run it in the background, without opening Blender's window:

    blender --background --python build_models.py

The files go to ../public/models. Sizes are in metres. Every model stands on the
ground (z = 0) with its FRONT towards +Y. In the GLB file that becomes -Z, which is
the direction the car drives in the scene. Wheels are separate objects whose centre
is the hub, so they can spin around their own X axis.
"""
import json
import math
import os

import bpy  # must come before bmesh when Blender runs as a Python module
import bmesh
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models")
with open(os.path.join(OUT, "materials.json"), encoding="utf-8") as f:
    SURFACES = json.load(f)

parts = []  # the pieces of the object that is being built now


# ---------------------------------------------------------------- materials

def linear(hex_color):
    values = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values] + [1.0]


def material(name):
    found = bpy.data.materials.get(name)
    if found:
        return found
    s = SURFACES[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    node.inputs["Base Color"].default_value = linear(s["color"])
    node.inputs["Roughness"].default_value = s["roughness"]
    node.inputs["Metallic"].default_value = s["metalness"]
    node.inputs["Coat Weight"].default_value = s.get("clearcoat", 0)
    if "glow" in s:
        node.inputs["Emission Color"].default_value = linear(s["glow"])
        node.inputs["Emission Strength"].default_value = s["glowStrength"]
    return mat


# ---------------------------------------------------------------- building pieces

def add(verts, faces, mats, bevel=0.0, segments=2, sharp=35):
    """Adds one piece. mats is one name, or one name per face."""
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    names = [mats] * len(faces) if isinstance(mats, str) else mats
    slots = sorted(set(names))
    for name in slots:
        mesh.materials.append(material(name))
    for poly, name in zip(mesh.polygons, names):
        poly.material_index = slots.index(name)
        poly.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.collection.objects.link(obj)
    if bevel:
        # Rounded edges catch the light. Hardened normals keep the big faces flat.
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(28)
        mod.harden_normals = True
    else:
        mesh.set_sharp_from_angle(angle=math.radians(sharp))
    parts.append(obj)
    return obj


CUBE_FACES = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def box(center, size, mat, bevel=0.0, segments=2, rot=(0, 0, 0)):
    m = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4()
    verts = [m @ Vector((x * size[0] / 2, y * size[1] / 2, z * size[2] / 2))
             for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    return add(verts, CUBE_FACES, mat, bevel, segments)


def beam(a, b, width, depth, mat, bevel=0.0):
    """A straight bar from a to b."""
    a, b = Vector(a), Vector(b)
    m = Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat("Z", "X").to_matrix().to_4x4()
    length = (b - a).length
    verts = [m @ Vector((x * width / 2, y * depth / 2, z * length / 2))
             for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    return add(verts, CUBE_FACES, mat, bevel, 1)


def lathe(profile, sides, mat, center=(0, 0, 0), axis="Z", sharp=35):
    """Spins a list of (radius, height) points around an axis."""
    verts, faces, mats = [], [], []
    for r, h in profile:
        for i in range(sides):
            a = 2 * math.pi * i / sides
            p = (h, r * math.cos(a), r * math.sin(a)) if axis == "X" else (r * math.cos(a), r * math.sin(a), h)
            verts.append(Vector(center) + Vector(p))
    for k in range(len(profile) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
            mats.append(mat if isinstance(mat, str) else mat[k])
    return add(verts, faces, mats, sharp=sharp)


def tube(points, radii, sides, mat):
    """A round bar along a list of points."""
    verts, faces = [], []
    points = [Vector(p) for p in points]
    for i, p in enumerate(points):
        way = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        q = way.to_track_quat("Z", "Y")
        for s in range(sides):
            a = 2 * math.pi * s / sides
            verts.append(p + q @ Vector((radii[i] * math.cos(a), radii[i] * math.sin(a), 0)))
    for i in range(len(points) - 1):
        for s in range(sides):
            t = (s + 1) % sides
            faces.append((i * sides + s, i * sides + t, (i + 1) * sides + t, (i + 1) * sides + s))
    faces.append(tuple(range(sides)))
    faces.append(tuple(range((len(points) - 1) * sides, len(points) * sides)))
    return add(verts, faces, mat, sharp=50)


def text(words, size, depth, center, rot, mat, stacked=False):
    curve = bpy.data.curves.new("words", "FONT")
    curve.body = "\n".join(words) if stacked else words
    curve.size = size
    curve.extrude = depth / 2
    curve.resolution_u = 2
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    if stacked:
        curve.space_line = 0.85
    temp = bpy.data.objects.new("words", curve)
    bpy.context.collection.objects.link(temp)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(temp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(temp)
    mesh.transform(Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4())
    mesh.materials.clear()
    mesh.materials.append(material(mat))
    obj = bpy.data.objects.new("words", mesh)
    bpy.context.collection.objects.link(obj)
    parts.append(obj)


def join(name, origin=(0, 0, 0), parent=None):
    """Turns all pieces made so far into one object."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    done = []
    for obj in parts:
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
        new = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(new)
        done.append(new)
    for obj in parts:
        bpy.data.objects.remove(obj)
    parts.clear()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in done:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = done[0]
    bpy.ops.object.join()
    result = bpy.context.view_layer.objects.active
    result.name = name
    result.data.transform(Matrix.Translation(-Vector(origin)))
    result.location = origin
    result.parent = parent
    return result


def start(name):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    return root


def export(name):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_apply=True, export_yup=True,
        export_extras=True, export_texcoords=False, export_animations=False)
    count = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            count += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"MODEL {name}: {count} triangles, {os.path.getsize(path) // 1024} KB")


# ---------------------------------------------------------------- cars

def curve(points):
    """A smooth line through (y, value) points."""
    points = sorted(points)

    def value(y):
        if y <= points[0][0]:
            return points[0][1]
        for (y0, v0), (y1, v1) in zip(points, points[1:]):
            if y <= y1:
                t = (y - y0) / (y1 - y0)
                return v0 + (v1 - v0) * t * t * (3 - 2 * t)
        return points[-1][1]
    return value


def wheel(name, side, center, r, width, sides, spokes, parent):
    """side is 1 on the right and -1 on the left. The nice face looks outwards."""
    o = side * width / 2  # outer side
    lathe([(r * .62, -o), (r * .9, -o), (r * .985, -o * .8), (r, -o * .45), (r, o * .45), (r * .985, o * .8),
           (r * .92, o), (r * .72, o * .98)], sides, "rubber", axis="X", sharp=50)
    lathe([(r * .72, o * .98), (r * .69, o * 1.0), (r * .65, o * .9), (r * .62, o * .2), (0.001, o * .15)],
          sides, ["rim", "rim", "plastic", "plastic"], axis="X", sharp=50)
    lathe([(r * .17, o * .4), (r * .17, o * .86), (r * .12, o * .95), (0.001, o * .95)], 10, "chrome", axis="X")
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        way = Vector((0, math.cos(a), math.sin(a)))
        beam(way * r * .12 + Vector((o * .78, 0, 0)), way * r * .68 + Vector((o * .86, 0, 0)), r * .16, abs(o) * .3, "rim")
    obj = join(name, parent=parent)
    obj.location = center
    return obj


def car(name, c):
    root = start(name)
    front, back = c["length"] / 2, -c["length"] / 2
    r, sill = c["wheel"], c["sill"]
    axles = {"F": c["axle_front"], "R": c["axle_rear"]}
    half, shoulder, deck = curve(c["half"]), curve(c["shoulder"]), curve(c["deck"])
    lift = curve([(back, sill + .1), (back + .5, sill), (front - .5, sill), (front, sill + .04)])
    segs = c.get("segments", 1)
    arch = r + c.get("arch", .06)

    # Cuts through the body along its length: some evenly spaced, more around the wheel arches.
    cuts = {round(back + (front - back) * i / c["cuts"], 4) for i in range(c["cuts"] + 1)}
    for y in axles.values():
        cuts = {v for v in cuts if abs(v - y) > arch + .03}
        low = math.asin(max(-1, (sill - r) / arch))
        for i in range(c["arch_cuts"] + 1):
            a = low + (math.pi - 2 * low) * i / c["arch_cuts"]
            cuts.add(round(y + arch * math.cos(a), 4))
    cuts = sorted(cuts)

    def bottom(y):
        z = lift(y)
        for wy in axles.values():
            d = abs(y - wy)
            if d < arch:
                z = max(z, r + math.sqrt(arch * arch - d * d))
        return z

    def section(y):
        """Right half of one cut, from the bottom edge to the middle of the top."""
        w, b, s, d = half(y), bottom(y), shoulder(y), deck(y)
        b = min(b, s - .06)
        return [(w - .2, b), (w - .025, b), (w, b + (s - b) * .4), (w - .012, b + (s - b) * .74),
                (w - .07, s), (w * .6, d), (0, d + .015)]

    verts, faces, mats = [], [], []
    rings = []
    for y in cuts:
        right = section(y)
        ring = right + [(-x, z) for x, z in reversed(right[:-1])]
        rings.append(range(len(verts), len(verts) + len(ring)))
        verts += [(x, y, z) for x, z in ring]
    n = len(rings[0])
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        middle = (cuts[i] + cuts[i + 1]) / 2
        for k in range(n - 1):
            faces.append((a[k], a[k + 1], b[k + 1], b[k]))
            row = min(k, n - 2 - k)
            white = c.get("white_doors") and row < 4 and c["doors"][-1] < middle < c["doors"][0]
            mats.append("plastic" if row == 0 else "paint_white" if white else "paint")
    for ring in (rings[0], rings[-1]):  # close the nose and the tail
        for k in range(n // 2):
            j = n - 1 - k
            faces.append((ring[k], ring[k + 1], ring[j - 1], ring[j]) if k + 1 < j - 1 else (ring[k], ring[k + 1], ring[j]))
            mats.append("paint")
    add(verts, faces, mats, .022, segs)
    # Dark inside, so nobody can look through the wheel arches.
    inner = min(half(axles["F"]), half(axles["R"])) - .24
    box((0, 0, sill + .13), (inner * 2, front - back - .3, .26), "plastic")
    for y in axles.values():
        roof = min(r + .08 + arch * .75, min(shoulder(y - arch), shoulder(y + arch)) - .07)  # stay under the bonnet
        box((0, y, (sill + roof) / 2), (inner * 2, arch * 1.9, roof - sill), "plastic")

    # Door lines: thin dark strips that follow the side of the body.
    for y in c["doors"]:
        for s in (-1, 1):
            line = section(y)[1:5]
            add([(s * (x + .003), y + e, z) for x, z in line for e in (-.007, .007)],
                [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(3)], "plastic")
    for y in c["handles"]:
        for s in (-1, 1):
            box((s * (half(y) + .006), y, shoulder(y) - .1), (.03, .17, .028), "chrome", .008, 1)

    # Cabin: dark glass, a painted roof and painted pillars.
    ya, yb, yc, yd = c["cabin"]
    belt, top, wb, wr = c["belt"], c["roof"], c["cabin_half"], c["roof_half"]
    low, high = [(ya, wb * .93), (yd, wb * .93)], [(yb, wr), (yc, wr)]
    v = [(s * w, y, belt) for y, w in low for s in (-1, 1)] + [(s * w, y, top - .02) for y, w in high for s in (-1, 1)]
    mid = (ya + yd) / 2
    add(v, [(0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5), (4, 5, 7, 6), (0, 2, 3, 1)], "glass", .03, segs)
    rows = 4
    roof_v, roof_f = [], []
    for i in range(rows + 1):
        y = yb + .03 + (yc - yb - .06) * i / rows
        bow = .035 * math.sin(math.pi * i / rows)
        for x, z in ((-wr - .012, -.045), (-wr - .004, 0), (-wr * .55, .03), (wr * .55, .03), (wr + .004, 0), (wr + .012, -.045)):
            roof_v.append((x, y, top + z + bow))
    for i in range(rows):
        roof_f += [(i * 6 + k, i * 6 + k + 1, i * 6 + k + 7, i * 6 + k + 6) for k in range(5)]
    roof_f += [tuple(range(6)), tuple(range(rows * 6, rows * 6 + 6))]
    add(roof_v, roof_f, "paint", .012, segs)
    for s in (-1, 1):
        beam((s * wb * .93, ya, belt), (s * wr, yb, top - .02), .05, .06, "paint", .012)
        beam((s * wb * .93, yd, belt), (s * wr, yc, top - .02), c.get("rear_pillar", .08), .07, "paint", .012)
        for t in c["pillars"]:
            beam((s * (wb * .93 + .002), yd + (ya - yd) * t, belt), (s * (wr + .002), yc + (yb - yc) * t, top - .02), .03, .07, "plastic")
        box((s * (wb + .1), ya - .22, belt + .1), (.2, .1, .13), "paint", .03, segs)  # mirror
        box((s * (wb + .1), ya - .275, belt + .1), (.16, .01, .09), "chrome")

    # Lamps, grille, bumpers and number plates.
    hx, hz, hw, hh = c["head"]
    tx, tz, tw, th = c["tail"]
    for s in (-1, 1):
        box((s * hx, front - .03, hz), (hw, .12, hh), "headlight", .02, segs)
        box((s * hx, front - .045, hz), (hw + .05, .11, hh + .05), "plastic", .015, 1)
        box((s * tx, back + .03, tz), (tw, .12, th), "taillight", .02, segs)
    box((0, front - .02, c["grille"][0]), (c["grille"][1], .1, c["grille"][2]), "plastic", .015, 1)
    end = half(back)
    box((0, front - .04, sill + .13), (half(front) * 1.94, .16, .14), "plastic", .035, segs)
    box((0, back + .04, sill + .19), (end * 1.94, .16, .16), "plastic", .035, segs)
    for y, z in ((back - .012, c["plate"]), (front + .015, sill + .2)):
        box((0, y, z), (.46, .02, .12), "paint_white", .006, 1)
    for x in c["exhausts"]:
        lathe([(.045, .1), (.045, 0), (.036, 0), (.036, .08)], 12, "chrome")
        parts[-1].data.transform(Matrix.Translation((x, back - .06, sill + (.13 if name != "car_sports" else .2))) @ Euler((-math.pi / 2, 0, 0)).to_matrix().to_4x4())

    if "extras" in c:
        c["extras"](c, front, back, half)
    body = join(name + "_body", parent=root)

    for end_name, y in axles.items():
        for side_name, s in (("R", 1), ("L", -1)):
            width = c["tyre"]
            wheel(f"wheel_{end_name}{side_name}", s, (s * (half(y) - width / 2 - .025), y, r), r, width,
                  c["wheel_sides"], c["spokes"], root)
    if c.get("beacons"):  # separate, so the two colours can flash in turn
        for s, colour in ((-1, "beacon_red"), (1, "beacon_blue")):
            box((s * .33, -.12, top + .125), (.5, .24, .11), colour, .03, 2)
            join(colour, parent=root)
    export(name)
    return body


def sports_extras(c, front, back, half):
    # Rear wing, air intakes, diffuser fins and a light strip.
    box((0, back + .2, 1.03), (1.62, .3, .035), "paint", .014, 3, rot=(-.12, 0, 0))
    for s in (-1, 1):
        beam((s * .55, back + .3, .82), (s * .55, back + .2, 1.03), .1, .03, "plastic", .006)
        box((s * .815, back + .2, 1.04), (.025, .34, .14), "paint", .01, 2)
        box((s * .975, -.72, .56), (.05, .42, .2), "plastic", .03, 2, rot=(0, 0, s * .1))
    box((0, back + .015, .7), (1.0, .08, .025), "taillight", .008, 1)
    box((0, back + .16, .22), (1.5, .3, .12), "plastic", .03, 2)
    for x in (-.6, -.45, -.12, .12, .45, .6):
        box((x, back + .02, .215), (.02, .14, .1), "plastic", .005, 1)


def police_extras(c, front, back, half):
    top = c["roof"]
    box((0, -.12, top + .06), (1.24, .3, .05), "plastic", .015, 2)
    box((0, -.12, top + .125), (.14, .24, .1), "chrome", .02, 2)
    for s in (-1, 1):  # push bar on the nose
        beam((s * .32, front + .1, .3), (s * .32, front + .1, .78), .05, .05, "chrome", .012)
    for z in (.4, .7):
        beam((-.42, front + .1, z), (.42, front + .1, z), .05, .05, "chrome", .012)
    for s in (-1, 1):
        text("POLICE", .27, .006, (s * (half(0) + .006), -.12, .66), (math.pi / 2, 0, s * math.pi / 2), "decal")


SEDAN = dict(
    length=4.7, sill=.24, wheel=.33, tyre=.21, axle_front=1.42, axle_rear=-1.38, cuts=12, arch_cuts=8,
    half=[(-2.35, .8), (-1.6, .91), (0, .92), (1.5, .91), (2.35, .76)],
    shoulder=[(-2.35, .84), (-1.4, .93), (0, .92), (1.3, .86), (2.35, .66)],
    deck=[(-2.35, .93), (-1.5, 1.0), (.9, .97), (1.6, .9), (2.35, .72)],
    cabin=(1.12, .35, -.95, -1.62), belt=.92, roof=1.44, cabin_half=.82, roof_half=.63, pillars=[.46],
    doors=[.98, -.08, -1.0], handles=[.08, -.86],
    head=(.56, .62, .34, .13), tail=(.6, .76, .36, .14), grille=(.55, .66, .12), plate=.66, exhausts=[.55],
    wheel_sides=16, spokes=7)

CARS = {
    "car_sports": dict(
        length=4.5, sill=.16, wheel=.345, tyre=.29, arch=.05, axle_front=1.32, axle_rear=-1.3, cuts=26, arch_cuts=18,
        half=[(-2.25, .9), (-1.4, .985), (-.4, .93), (.3, .92), (1.3, .96), (1.9, .9), (2.25, .72)],
        shoulder=[(-2.25, .8), (-1.35, .87), (-.3, .76), (.5, .74), (1.3, .78), (2.25, .47)],
        deck=[(-2.25, .85), (-1.4, .93), (-.6, .88), (.7, .8), (1.4, .72), (2.25, .5)],
        cabin=(.95, .08, -.62, -1.62), belt=.78, roof=1.17, cabin_half=.8, roof_half=.54, pillars=[.42], rear_pillar=.12,
        doors=[.78, -.5], handles=[-.32],
        head=(.52, .5, .34, .06), tail=(.67, .7, .4, .085), grille=(.33, .9, .12), plate=.5, exhausts=[-.34, -.24, .24, .34],
        wheel_sides=40, spokes=10, segments=3, extras=sports_extras),
    "car_sedan": SEDAN,
    "car_hatch": dict(
        SEDAN, length=3.95, wheel=.31, tyre=.19, axle_front=1.22, axle_rear=-1.25,
        half=[(-1.975, .77), (-1.3, .86), (0, .87), (1.2, .86), (1.975, .72)],
        shoulder=[(-1.975, .92), (-1.2, .95), (0, .92), (1.1, .87), (1.975, .68)],
        deck=[(-1.975, 1.0), (-1.3, 1.02), (.8, .98), (1.3, .92), (1.975, .74)],
        cabin=(1.08, .4, -1.4, -1.86), belt=.93, roof=1.5, cabin_half=.78, roof_half=.62, pillars=[.36, .7],
        doors=[.9, -.35], handles=[-.2], tail=(.62, .86, .24, .24), plate=.7, exhausts=[.5], spokes=5),
    "car_suv": dict(
        SEDAN, length=4.75, sill=.32, wheel=.38, tyre=.24, axle_front=1.45, axle_rear=-1.4,
        half=[(-2.375, .86), (-1.6, .95), (0, .96), (1.5, .95), (2.375, .84)],
        shoulder=[(-2.375, 1.08), (-1.4, 1.1), (0, 1.08), (1.4, 1.04), (2.375, .92)],
        deck=[(-2.375, 1.14), (-1.5, 1.16), (.9, 1.14), (1.6, 1.1), (2.375, .98)],
        cabin=(1.15, .6, -1.95, -2.25), belt=1.09, roof=1.72, cabin_half=.87, roof_half=.72, pillars=[.32, .62],
        head=(.62, .84, .32, .16), tail=(.72, .98, .17, .3), grille=(.72, .8, .2), plate=.82, spokes=6),
    "car_police": dict(
        SEDAN, length=4.85, half=[(-2.425, .82), (-1.6, .92), (0, .93), (1.5, .92), (2.425, .78)],
        shoulder=[(-2.425, .86), (-1.4, .94), (0, .92), (1.3, .88), (2.425, .7)],
        deck=[(-2.425, .95), (-1.5, 1.01), (.9, .97), (1.6, .92), (2.425, .76)],
        white_doors=True, beacons=True, extras=police_extras, spokes=8),
}


# ---------------------------------------------------------------- hotels and towers

def rounded_slab(w, d, z0, z1, radius, mat, cap="roof", bevel=.06):
    """A block with rounded front corners. It fills x = +-w/2 and y = -d/2 .. d/2."""
    outline = [(-w / 2, -d / 2), (w / 2, -d / 2)]
    steps = 5
    for i in range(steps + 1):
        a = math.pi / 2 * i / steps
        outline.append((w / 2 - radius + radius * math.cos(a), d / 2 - radius + radius * math.sin(a)))
    for i in range(steps + 1):
        a = math.pi / 2 + math.pi / 2 * i / steps
        outline.append((-w / 2 + radius + radius * math.cos(a), d / 2 - radius + radius * math.sin(a)))
    n = len(outline)
    verts = [(x, y, z) for z in (z0, z1) for x, y in outline]
    faces = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n)), tuple(range(n, 2 * n))]
    add(verts, faces, [mat] * n + [mat, cap], bevel, 2)


class Windows:
    """Places for windows. The scene fills them with one InstancedMesh."""

    def __init__(self):
        self.list = []

    def front(self, x, y, z, w, h):
        self.list.append([round(v, 3) for v in (x, z, -y, w, h)] + [0])  # GLB axes: x, up, -y

    def side(self, x, y, z, w, h):
        self.list.append([round(v, 3) for v in (x, z, -y, w, h)] + [1])


def hotel(name, sign, w, d, floors, columns, style, neon, letters):
    root = start(name)
    win = Windows()
    ground, step, radius = 4.0, 3.1, 1.6
    top = ground + floors * step + .5
    f = d / 2
    rounded_slab(w, d, 0, ground, radius, "wall")
    rounded_slab(w, d, ground, top, radius, "wall")
    rounded_slab(w + .5, d + .5, ground - .15, ground + .25, radius + .25, "wall_trim")  # belt above the porch
    rounded_slab(w + .3, d + .3, top - .1, top + .3, radius + .15, "wall_trim")
    rounded_slab(w + .56, d + .56, ground - .02, ground + .06, radius + .28, neon, neon, 0)

    # Entrance: glowing lobby, columns and a thin canopy.
    box((0, f + .02, 1.6), (w * .62, .1, 2.7), "lobby", .02)
    box((w / 2 + .02, 1.2, 1.7), (.1, d * .45, 2.2), "lobby", .02)
    for i in range(6):
        x = -w * .31 + w * .62 * i / 5
        box((x, f + .08, 1.6), (.12, .1, 2.8), "window_frame", .02, 1)
        if i % 5 == 0 or i in (2, 3):
            lathe([(.24, 0), (.24, .25), (.17, .32), (.17, 3.2), (.24, 3.35), (.24, 3.6)], 12, "wall_trim", (x, f + 1.5, 0))
    rounded_slab(w * .74, 2.0, 3.55, 3.85, .7, "wall_trim", "wall_trim", .05)
    parts[-1].data.transform(Matrix.Translation((0, f + 1.0, 0)))

    middle = w * .17  # half width of the centre bay
    for k in range(floors):
        z = ground + .5 + step * k + 1.35
        for i in range(columns):
            x = -w / 2 + 1.7 + (w - 3.4) * i / (columns - 1)
            if abs(x) < middle + .5:
                continue
            win.front(x, f + .01, z, 1.55, 1.6)
        for y in [f - 3 - 2.6 * i for i in range(int((d - 4) // 2.6))]:
            win.side(w / 2 + .01, y, z, 1.45, 1.6)
        if style != "fins":  # "eyebrows": thin sun roofs above each row of windows
            for s in (-1, 1):
                span = w / 2 - middle - .3
                box((s * (middle + .3 + span / 2), f + .3, z + 1.0), (span, .75, .14), "wall_trim", .05)
            box((w / 2 + .28, .4, z + 1.0), (.7, d * .72, .14), "wall_trim", .05)

    # Centre bay that climbs over the roof in steps: the art deco signature.
    peak = top + (3.6 if style == "tower" else 2.4)
    for i, (part, rise) in enumerate(((1, 0), (.68, .55), (.36, 1.0))):
        box((0, f + .1 + .16 * i, (ground + top + (peak - top) * rise) / 2), (middle * 2 * part, .9, top + (peak - top) * rise - ground),
            "wall" if i % 2 == 0 else "wall_trim", .07)
    if style == "tower":
        for k in range(floors):
            z = ground + 1.7 + step * k
            lathe([(.62, 0), (.62, .16), (.46, .16), (.46, .04)], 20, "wall_trim")  # portholes
            parts[-1].data.transform(Matrix.Translation((0, f + .84, z)) @ Euler((-math.pi / 2, 0, 0)).to_matrix().to_4x4())
            lathe([(.47, .06), (.001, .06)], 20, "lobby")
            parts[-1].data.transform(Matrix.Translation((0, f + .84, z)) @ Euler((-math.pi / 2, 0, 0)).to_matrix().to_4x4())
    if style == "fins":
        for i in range(columns + 1):
            x = -w / 2 + 1.7 + (w - 3.4) * (i - .5) / (columns - 1)
            if middle + .3 < abs(x) < w / 2 - .5:
                box((x, f + .2, (ground + top) / 2 + .5), (.22, .5, top - ground + 1.2), "wall_trim", .06)
    for s in (-1, 1):  # neon lines up the centre bay
        box((s * middle * .68, f + .62, (ground + top) / 2 + .6), (.07, .08, top - ground - .4), neon, .015, 1)
    # Stepped roof line and a small roof house.
    for i, width in enumerate((.62, .46)):
        rounded_slab(w * width, d * .5, top + .2 + i * 1.0, top + 1.2 + i * 1.0, 1.0, "wall")

    # Neon signs: the name over the entrance, on the roof, and on a blade sign that
    # sticks out over the sidewalk, so it can be read while driving past.
    text(sign, 1.05, .08, (0, f + 2.06, 4.3), (math.pi / 2, 0, math.pi), letters)
    roof = peak + 1.35
    text(sign, 2.1, .16, (0, f + .2, roof), (math.pi / 2, 0, math.pi), letters)
    for s in (-1, 1):
        box((s * len(sign) * .5, f, peak - .2), (.12, .12, 2.4), "pole", .02, 1)
    box((0, f + .05, roof - 1.0), (len(sign) * 1.5, .1, .1), neon, .02, 1)
    bx, high = w / 2 - 2.6, 1.02 * len(sign) + .8
    base = max(ground + .8, top - high + 2.2)
    box((bx, f + 1.3, base + high / 2), (.3, 1.7, high), "sign_board", .06)
    for y in (f + .42, f + 2.18):
        box((bx, y, base + high / 2), (.36, .08, high + .1), neon, .02, 1)
    for z in (base - .05, base + high + .05):
        box((bx, f + 1.3, z), (.36, 1.84, .08), neon, .02, 1)
    text(list(sign), 1.2, .07, (bx + .18, f + 1.3, base + high / 2), (math.pi / 2, 0, math.pi / 2), letters, stacked=True)

    body = join(name + "_body", parent=root)
    body["windows"] = json.dumps(win.list)
    export(name)


def tower(name, w, d, steps):
    root = start(name)
    win = Windows()
    z = 0
    for i, (part, floors) in enumerate(steps):
        sw, sd, high = w * part, d * part, floors * 3.6 + 1.2
        box((0, 0, z + high / 2), (sw, sd, high), "wall", .12)
        box((0, 0, z + high), (sw + .5, sd + .5, .5), "wall_trim", .1)
        columns = max(3, round(sw / 3.1))
        for c in range(columns):
            x = -sw / 2 + sw * (c + .5) / columns
            y = -sd / 2 + sd * (c + .5) / columns
            for k in range(floors):
                win.front(x, sd / 2 + .01, z + 2.4 + k * 3.6, 1.5, 2.3)
                win.side(sw / 2 + .01, y, z + 2.4 + k * 3.6, 1.4, 2.3)
        for c in range(columns + 1):  # upright ribs
            x, y = -sw / 2 + sw * c / columns, -sd / 2 + sd * c / columns
            box((x, sd / 2 + .1, z + high / 2 + .4), (.4, .5, high + .8), "wall_trim", .08, 1)
            box((sw / 2 + .1, y, z + high / 2 + .4), (.5, .4, high + .8), "wall_trim", .08, 1)
        z += high
    lathe([(1.0, z), (1.0, z + 1.2), (.4, z + 1.6), (.12, z + 6), (.02, z + 9)], 10, "pole")
    lathe([(.02, z + 9.5), (.16, z + 9.25), (.02, z + 9.0)], 8, "beacon_red")
    body = join(name + "_body", parent=root)
    body["windows"] = json.dumps(win.list)
    export(name)


def window():
    """One window, 1 x 1 metre. The scene stretches it to the size it needs."""
    root = start("window")
    add([(-.5, .02, -.5), (.5, .02, -.5), (.5, .02, .5), (-.5, .02, .5)], [(3, 2, 1, 0)], "window_glass")
    rings = [(.54, 0), (.52, .09), (.47, .09), (.46, .02)]  # frame: outside, front, inside
    verts = [(sx * r, y, sz * r) for r, y in rings for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(k * 4 + i, k * 4 + (i + 1) % 4, k * 4 + (i + 1) % 4 + 4, k * 4 + i + 4) for k in range(3) for i in range(4)]
    add(verts, faces, "window_frame")
    bar = [(x, y, z) for z in (-.47, .47) for x, y in ((-.03, .02), (-.02, .08), (.02, .08), (.03, .02))]
    add(bar, [(i, i + 1, i + 5, i + 4) for i in range(3)], "window_frame")
    for obj in parts:  # everything faces the street
        if sum(p.normal.y * p.area for p in obj.data.polygons) < 0:
            obj.data.flip_normals()
    join("window_body", parent=root)
    export("window")


# ---------------------------------------------------------------- palm and street light

def palm():
    root = start("palm")
    height, points, radii = 7.6, [], []
    for i in range(23):  # a slightly curved trunk with rings
        t = i / 22
        points.append((.55 * t * t, 0, height * t))
        radii.append(.13 + .13 * (1 - t) ** 3 + (.022 if i % 2 else 0))
    tube(points, radii, 8, "trunk")
    crown = Vector(points[-1])
    lathe([(.1, -.35), (.26, -.1), (.2, .2), (.02, .35)], 8, "trunk", crown)
    count = 19
    for n in range(count):
        dry = n % 7 == 6
        angle = n * 2.39996  # golden angle: fronds never line up
        level = n / (count - 1)
        rise = 1.05 - 1.5 * level if not dry else -1.0
        length = (2.7 + .5 * math.sin(n * 1.7)) * (.8 if dry else 1)
        out, across = Vector((math.cos(angle), math.sin(angle), 0)), Vector((-math.sin(angle), math.cos(angle), 0))
        steps = 11
        rib = []
        pos, pitch = crown.copy(), rise
        for i in range(steps + 1):
            rib.append((pos.copy(), pitch))
            pos += (out * math.cos(pitch) + Vector((0, 0, math.sin(pitch)))) * length / steps
            pitch = max(pitch - .17 - .012 * i, -1.45)
        verts, faces = [], []
        for i in range(steps):  # one leaflet on each side of the rib, per step
            (a, pa), (b, _) = rib[i], rib[i + 1]
            t = (i + .5) / steps
            size = .78 * math.sin(math.pi * min(1, .16 + t * .86)) ** .7 + .05
            along = (b - a).normalized()
            for s in (-1, 1):
                tip = (a + b) / 2 + across * s * size * .86 + along * size * .62 + Vector((0, 0, -size * (.38 + .25 * t)))
                k = len(verts)
                verts += [a, b + along * .04, tip]
                faces.append((k, k + 1, k + 2))
        for i in range(steps):
            k = len(verts)
            verts += [rib[i][0] + across * .03, rib[i][0] - across * .03, rib[i + 1][0] - across * .02, rib[i + 1][0] + across * .02]
            faces.append((k, k + 1, k + 2, k + 3))
        add(verts, faces, "leaf_dry" if dry else "leaf")
    join("palm_body", parent=root)
    export("palm")


def street_light():
    """The arm reaches forward (+Y) over the road."""
    root = start("street_light")
    lathe([(.3, 0), (.3, .12), (.2, .2), (.17, .9), (.11, 1.0)], 12, "pole")
    lathe([(.24, 1.0), (.24, 1.06), (.1, 1.12)], 12, "chrome")
    arm = [(0, 0, 1), (0, 0, 4), (0, 0, 6.3)]
    arm += [(0, 1.0 - 1.0 * math.cos(a), 6.3 + 1.0 * math.sin(a)) for a in (.4, .8, 1.2, math.pi / 2)] + [(0, 1.75, 7.34)]
    tube(arm, [.1, .085, .07, .065, .06, .055, .05, .05], 8, "pole")
    box((0, 2.1, 7.3), (.34, .95, .13), "pole", .045, 2)
    box((0, 2.12, 7.225), (.25, .72, .05), "lamp", .015, 1)
    join("street_light_body", parent=root)
    export("street_light")


# ---------------------------------------------------------------- helicopter and drawbridge

def helicopter():
    """Nose towards +Y. The rotors and the searchlight are separate parts, so they can move."""
    root = start("helicopter")
    rings = [  # y, half width, bottom, top
        (2.55, .10, .95, 1.15), (2.3, .48, .68, 1.45), (1.7, .78, .5, 1.88), (.8, .92, .42, 2.18),
        (-.4, .92, .45, 2.25), (-1.3, .72, .75, 2.2), (-2.1, .36, 1.35, 2.05), (-3.2, .2, 1.6, 2.0), (-5.6, .11, 1.75, 1.97)]
    sides, verts, faces, mats = 16, [], [], []
    for y, w, low, high in rings:
        for i in range(sides):
            a = 2 * math.pi * i / sides
            c, s = math.cos(a), math.sin(a)
            verts.append((w * math.copysign(abs(c) ** .8, c), y, (low + high) / 2 + (high - low) / 2 * math.copysign(abs(s) ** .8, s)))
    for k in range(len(rings) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, k * sides + j, (k + 1) * sides + j, (k + 1) * sides + i))
            up = math.sin(2 * math.pi * (i + .5) / sides)
            mats.append("glass" if k in (0, 1, 2) and up > -.25 else "heli_white" if k in (3, 4) and -.5 < up < .3 else "heli_paint")
    faces.append(tuple(range(sides)))
    mats.append("heli_paint")
    faces.append(tuple(range((len(rings) - 1) * sides, len(rings) * sides)))
    mats.append("heli_paint")
    add(verts, faces, mats, sharp=40)
    box((0, -.4, 2.36), (.8, 1.9, .42), "heli_paint", .14, 3)  # engine cover
    lathe([(.1, 2.5), (.08, 2.95), (.001, 2.98)], 10, "chrome")
    lathe([(.13, -1.75), (.13, -1.3)], 10, "plastic", (.3, 0, 2.36), "X")
    box((0, -5.45, 2.35), (.08, .7, 1.15), "heli_paint", .03, 2)
    box((0, -5.0, 1.88), (1.5, .4, .06), "heli_paint", .02, 1)
    for s in (-1, 1):
        text("POLICE", .4, .01, (s * .925, .0, 1.28), (math.pi / 2, 0, s * math.pi / 2), "decal")
        tube([(s * 1.0, 2.0, .2), (s * 1.0, 1.7, .06), (s * 1.0, -1.5, .06)], [.045] * 3, 8, "plastic")  # skids
        for y in (1.1, -.8):
            tube([(s * .5, y, .62), (s * .85, y, .4), (s * 1.0, y, .06)], [.035] * 3, 8, "plastic")
    lathe([(.001, .1), (.07, .07), (.07, -.02), (.001, -.05)], 10, "beacon_red", (0, -5.8, 2.3))
    lathe([(.001, -.08), (.09, -.04), (.09, .04)], 10, "beacon_blue", (0, .2, .4))
    join("heli_body", parent=root)
    for i in range(4):
        a = math.pi / 2 * i
        way, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        add([way * .15 + side * .1, way * .15 - side * .1, way * 4.6 - side * .13, way * 4.6 + side * .13,
             way * .15 + side * .1 + Vector((0, 0, .035)), way * .15 - side * .1 + Vector((0, 0, .035)),
             way * 4.6 - side * .13 + Vector((0, 0, .02)), way * 4.6 + side * .13 + Vector((0, 0, .02))],
            [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "rotor")
    lathe([(.2, -.06), (.2, .1), (.06, .14)], 10, "chrome")
    join("rotor_main", parent=root).location = (0, 0, 2.9)
    for i in range(3):
        a = 2 * math.pi * i / 3
        way = Vector((0, math.cos(a), math.sin(a)))
        beam(way * .05, way * .72, .03, .12, "rotor", .008)
    join("rotor_tail", parent=root).location = (.13, -5.5, 2.35)
    # The searchlight looks along +Y (which is -Z in the scene).
    lathe([(.08, -.28), (.24, -.16), (.27, .16), (.23, .17)], 16, "plastic")
    parts[-1].data.transform(Euler((-math.pi / 2, 0, 0)).to_matrix().to_4x4())
    lathe([(.23, .15), (.001, .17)], 16, "searchlight")
    parts[-1].data.transform(Euler((-math.pi / 2, 0, 0)).to_matrix().to_4x4())
    join("searchlight", parent=root).location = (0, 1.5, .22)
    export("helicopter")


def bridge_leaf():
    """One half of the drawbridge. It turns around x = y = z = 0, its road reaches 12 m towards +Y."""
    root = start("bridge_leaf")
    box((0, 6, -.09), (14, 12, .18), "bridge_deck", .02, 1)
    box((0, 6, .006), (.14, 12, .006), "road_paint")
    for s in (-1, 1):
        box((s * 3.5, 5, .006), (.13, 4, .006), "road_paint")
        box((s * 6.35, 6, .1), (.5, 12, .2), "bridge_steel", .03, 1)
        verts = [(s * 6.2 + x, y, z) for x in (-.16, .16) for y, z in ((0, -.18), (12, -.18), (12, -.5), (0, -1.5))]
        add(verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "bridge_steel", .02, 1)
        for z in (.65, 1.1):
            beam((s * 6.75, .1, z), (s * 6.75, 11.9, z), .07, .07, "bridge_steel", .015)
        for i in range(9):
            beam((s * 6.75, .15 + 11.7 * i / 8, 0), (s * 6.75, .15 + 11.7 * i / 8, 1.1), .08, .08, "bridge_steel", .015)
        lathe([(.09, 1.1), (.13, 1.16), (.13, 1.32), (.001, 1.4)], 10, ["bridge_steel", "beacon_red", "beacon_red"], (s * 6.75, 11.8, 0))
        box((s * 6.72, 6, .98), (.05, 11.4, .05), "neon_aqua")
    box((0, 11.95, -.03), (13.6, .12, .1), "bridge_hazard", .01, 1)
    for i in range(5):
        box((0, 1.4 + 2.4 * i, -.35), (12.2, .16, .35), "bridge_steel", .02, 1)
    join("bridge_leaf_body", parent=root)
    export("bridge_leaf")


def bridge_base():
    """Both banks of the canal: quay walls, railings, and the two houses of the bridge keeper.
    The canal runs along x. The road runs along y through the middle, the city is at -x."""
    root = start("bridge_base")
    for s in (-1, 1):
        y = s * 12
        box((-14, y + s * .15, -1.1), (52, .5, 2.55), "bridge_concrete", .05, 1)  # quay walls
        for x0, x1 in ((-40, -7.3), (7.3, 11.8)):
            count = max(2, round((x1 - x0) / 2))
            for z in (.75, 1.2):
                beam((x0, y + s * .35, z), (x1, y + s * .35, z), .07, .07, "bridge_steel", .015)
            for i in range(count + 1):
                x = x0 + (x1 - x0) * i / count
                beam((x, y + s * .35, .1), (x, y + s * .35, 1.2), .08, .08, "bridge_steel", .015)
    # On the city side: a round-cornered tower with the name in neon.
    for s in (-1, 1):
        x, y = -11.4, s * 15.2
        box((x, y, 3.2), (3.6, 3.6, 6.4), "wall_trim", .5, 3)
        box((x, y, 6.9), (4.5, 4.5, .3), "bridge_concrete", .12, 2)
        box((x, y, 8.1), (3.7, 3.7, 2.2), "lobby", .3, 2)
        for a in (-1, 1):
            for b in (-1, 1):
                box((x + a * 1.65, y + b * 1.65, 8.1), (.45, .45, 2.3), "bridge_steel", .08, 1)
        box((x, y, 9.4), (4.7, 4.7, .4), "bridge_concrete", .18, 3)
        box((x, y, 9.75), (3.0, 3.0, .4), "wall_trim", .15, 2)
        box((x, y, 7.12), (4.56, 4.56, .1), "neon_aqua", .02, 1)
        lathe([(.06, 9.9), (.03, 12.4)], 8, "pole", (x, y, 0))
        lathe([(.001, 12.7), (.13, 12.55), (.001, 12.4)], 8, "beacon_red", (x, y, 0))
    x, y = -11.4, -15.2  # the side you come from
    text("SALT GATE", 1.5, .12, (x + 1.2, y - 1.6, 11.0), (math.pi / 2, 0, 0), "neon_pink")
    box((x + 1.2, y - 1.5, 10.1), (8.6, .1, .1), "neon_gold", .02, 1)
    for a in (-1.2, 1.2):
        box((x + a, y - 1.45, 10.3), (.1, .1, 1.4), "pole", .02, 1)
    join("bridge_base_body", parent=root)
    export("bridge_base")



for car_name, settings in CARS.items():
    car(car_name, settings)
hotel("hotel_velmare", "VELMARE", 17, 14, 4, 6, "tower", "neon_pink", "neon_aqua")
hotel("hotel_orisol", "ORISOL", 18, 13, 3, 7, "brows", "neon_aqua", "neon_gold")
hotel("hotel_lunetta", "LUNETTA", 15, 14, 5, 6, "fins", "neon_violet", "neon_pink")
hotel("hotel_zefira", "ZEFIRA", 17.5, 13, 4, 7, "brows", "neon_gold", "neon_violet")
tower("tower_a", 18, 16, [(1, 7), (.8, 3), (.58, 2)])
tower("tower_b", 15, 15, [(1, 5), (.84, 5), (.62, 4)])
window()
palm()
street_light()
helicopter()
bridge_leaf()
bridge_base()
print("ALL MODELS DONE")
