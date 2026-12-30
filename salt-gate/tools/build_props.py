"""Makes light game versions of Poly Haven props (CC0) and textures.
     python build_props.py <folder with prop/ and tex/> <assets folder>"""
import bpy, os, sys, glob, json
from PIL import Image
src, out = sys.argv[1:3]; os.makedirs(out + '/props', exist_ok=True); os.makedirs(out + '/tex', exist_ok=True)
PROPS = {'fire_hydrant': 1800, 'metal_trash_can': 1800, 'painted_wooden_bench': 700, 'concrete_road_barrier': 1200, 'outdoor_table_chair_set_01': 3500, 'planter_box_03': 1600, 'utility_box_01': 1200, 'CoffeeCart_01': 7000, 'trashbag': 1100, 'cardboard_box_01': 500, 'mid_century_lounge_chair': 3500, 'wooden_bookshelf_worn': 4000, 'WetFloorSign_01': 300, 'fern_02': 9999, 'potted_plant_01': 14000}
info = {}
for n, want in PROPS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{src}/prop/{n}/{n}.gltf')
    ms = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if n == 'fern_02': ms = ms[:1] if len(ms) > 1 else ms
    if n == 'metal_trash_can' and len(ms) > 1: ms = [max(ms, key=lambda o: o.dimensions.x * o.dimensions.y * o.dimensions.z)]
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and o not in ms: bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    tri = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tri > want: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = want / tri; bpy.ops.object.modifier_apply(modifier='d')
    b = [v.co for v in o.data.vertices]; lo = [min(v[i] for v in b) for i in range(3)]; hi = [max(v[i] for v in b) for i in range(3)]
    for v in o.data.vertices: v.co.x -= (lo[0] + hi[0]) / 2; v.co.y -= (lo[1] + hi[1]) / 2; v.co.z -= lo[2]
    for im in bpy.data.images:
        if im.size[0] > 512: im.scale(512, 512)
    o.name = n; f = f'{out}/props/{n}.glb'
    bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', export_image_format='AUTO' if n in ('fern_02', 'potted_plant_01') else 'JPEG', export_jpeg_quality=82, export_yup=True, use_selection=False)
    info[n] = [round(hi[0] - lo[0], 3), round(hi[2] - lo[2], 3), round(hi[1] - lo[1], 3)]
    print(n, tri, '->', sum(len(p.vertices) - 2 for p in o.data.polygons), info[n], os.path.getsize(f) // 1024, 'kB', len(o.data.materials), flush=True)
json.dump(info, open(out + '/props/props.json', 'w'))
for f in sorted(glob.glob(src + '/tex/*.jpg')):
    im = Image.open(f).convert('RGB'); im.save(f'{out}/tex/{os.path.basename(f)}', quality=84 if 'nor' in f else 80, optimize=True)
