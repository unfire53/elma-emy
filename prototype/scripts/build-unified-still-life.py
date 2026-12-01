"""One editable Cycles scene for oak, washi, low-gloss prints, porcelain and petals.

Run with the local Blender executable, --python this-file -- --draft.
Inputs: node prototype/scripts/prepare-still-life-inputs.mjs. All images are packed.
No historical irradiance map, display LUT or per-object exposure is used.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'scenes/unified-daylight'
INPUT = OUT / 'inputs'
parser = argparse.ArgumentParser()
parser.add_argument('--draft', action='store_true')
parser.add_argument('--cpu', action='store_true', help='Use CPU instead of the local CUDA device')
parser.add_argument('--preset', choices=['balanced', 'soft', 'warm'], default='balanced')
parser.add_argument('--views', default='overview,top,photo,paper,coffee')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Unified daylight | oak, letter, prints, coffee, single poppy'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24 if args.draft else 128
scene.cycles.adaptive_threshold = .035 if args.draft else .008
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 10
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 6
scene.cycles.transmission_bounces = 8
scene.cycles.seed = 17
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '8'
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .15
scene.view_settings.gamma = 1
bpy.context.preferences.filepaths.save_version = 0
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'CUDA'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'CUDA'
    scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
except Exception:
    scene.cycles.device = 'CPU'
if args.cpu:
    scene.cycles.device = 'CPU'

def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

assets = collection('01 | Table and objects · all dimensions in metres')
papers = collection('02 | Letter and photographs · actual thickness')
room = collection('03 | Room and single window · reflected in every surface')
lights = collection('04 | Shared daylight · no object-specific light linking')
cameras = collection('05 | Review cameras · one exposure for every view')

def move_collection(obj, dest):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    dest.objects.link(obj)

def srgb(values):
    if isinstance(values, str):
        values = [int(values[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in values) + (1,)

def material(name, color, roughness=.7, specular=.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = srgb(color)
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Specular IOR Level'].default_value = specular
    return m, p

def cube(name, location, dimensions, mat, dest=room):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    o = bpy.context.object
    o.name = name
    o.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    move_collection(o, dest)
    return o

def append_asset(id, position, angle=0, desired_width=None):
    path = ROOT / 'models' / id / f'{id}.blend'
    with bpy.data.libraries.load(str(path), link=False) as (source, target):
        target.objects = list(source.objects)
    objects = [o for o in target.objects if o]
    for o in objects:
        assets.objects.link(o)
    scene.frame_set(60)
    bpy.context.view_layer.update()
    transforms = {o: o.matrix_world.copy() for o in objects}
    for o in objects:
        o.animation_data_clear()
        o.constraints.clear()
        o.parent = None
        o.matrix_world = transforms[o]
    drawable = [o for o in objects if o.type in {'MESH', 'CURVE'}]
    points = [o.matrix_world @ Vector(c) for o in drawable for c in o.bound_box]
    low = Vector([min(p[i] for p in points) for i in range(3)])
    high = Vector([max(p[i] for p in points) for i in range(3)])
    factor = desired_width / (high.x-low.x) if desired_width else 1
    origin = Vector(((low.x+high.x)/2, (low.y+high.y)/2, low.z))
    transform = Matrix.Translation(Vector(position)) @ Matrix.Rotation(angle, 4, 'Z') @ Matrix.Scale(factor, 4) @ Matrix.Translation(-origin)
    root = bpy.data.objects.new(f'{id} | move complete assembly', None)
    assets.objects.link(root)
    for o in drawable:
        world = transform @ transforms[o]
        o.parent = root
        o.matrix_world = world
    for o in objects:
        if o not in drawable:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
    return root, drawable

# Preserve the existing oak asset and native PBR nodes, normalize actual bounds.
table_root, table_parts = append_asset('oak-tabletop', (0, 0, -.03))
# Some source assets store old scene transforms on parents. Normalization above
# uses evaluated world bounds, including the source cup and saucer hierarchy.
cup_root, cup_parts = append_asset('coffee-photo-rosetta', (.155, .17, .00015), angle=math.radians(-22), desired_width=.176)
for mat in {m for o in cup_parts for m in o.data.materials if m}:
    if 'porcelain' in mat.name.lower():
        p = mat.node_tree.nodes.get('Principled BSDF')
        if p:
            p.inputs['Roughness'].default_value = .235
            p.inputs['Specular IOR Level'].default_value = .45
            p.inputs['Coat Weight'].default_value = .12
            p.inputs['Coat Roughness'].default_value = .18

# Keep the blossom intact and lay the flexible stem along the wood. Petals
# remain facing upward so translucency and veining are visible from above.
flower_root, flower_parts = append_asset('iceland-poppy', (0, 0, 0))
original_center = Vector((0, 0, .125))
blossom_center = Vector((.342, -.005, .017))
tilt = Matrix.Rotation(math.radians(16), 4, 'X').to_3x3()
blossom = [o for o in flower_parts if not o.name.startswith('Peduncle |')]
lowest = min((tilt @ (v.co-original_center)).z for o in blossom for v in o.data.vertices)
blossom_center.z = max(.014, .0004-lowest)
axis = tilt @ Vector((.04, -.28, .959)).normalized()
base = Vector((.329, -.177, .00185))
control_a = Vector((.348, -.117, .00175))
control_b = blossom_center - .028*axis
control_b.z = max(.0018, control_b.z)
def source_point(t):
    def stem(t):
        return Vector((-.012*math.sin(math.pi*t)-.018*(1-t), .016*math.sin(math.pi*t*.98), .002+.123*t))
    return stem(t) + t**18 * (original_center-stem(1))
def target_point(t):
    u = 1-t
    return u**3*base + 3*u*u*t*control_a + 3*u*t*t*control_b + t**3*blossom_center
for o in flower_parts:
    o.matrix_world = Matrix.Identity(4)
    for vertex in o.data.vertices:
        p = vertex.co.copy()
        if o in blossom:
            vertex.co = blossom_center + tilt @ (p-original_center)
        else:
            t = min(1, max(0, (p.z-.002)/.123))
            rotation = (source_point(t+.001)-source_point(t-.001)).normalized().rotation_difference((target_point(t+.001)-target_point(t-.001)).normalized())
            q = target_point(t) + rotation @ (p-source_point(t))
            q.z = max(.00015, q.z)
            vertex.co = q
    o.data.update()
bpy.context.view_layer.update()
# Match the pale apricot cultivar in the asset reference while retaining its
# vein, pigment variation and thin-petal transmitted shader in the new room.
for mat in {m for o in blossom for m in o.data.materials if m}:
    if 'apricot petal' in mat.name:
        ramp = next(n for n in mat.node_tree.nodes if n.type == 'VALTORGB')
        for element in ramp.color_ramp.elements:
            pigment = element.color[:]
            element.color = tuple(.60*pigment[i]+.40*(.96,.82,.68)[i] for i in range(3))+(1,)

def image_node(mat, path, non_color=False):
    n = mat.node_tree.nodes.new('ShaderNodeTexImage')
    n.image = bpy.data.images.load(str(path), check_existing=True)
    n.image.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
    n.interpolation = 'Linear'
    return n

paper_mat, paper_bsdf = material('LETTER | chosen washi mid3 · physical normal, no baked light', '#faf8f1', .95, .12)
ink = image_node(paper_mat, INPUT / 'letter-ink.png')
paper_mat.node_tree.links.new(ink.outputs['Color'], paper_bsdf.inputs['Base Color'])
normal = image_node(paper_mat, ROOT / '.research/paper-material-candidates/natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg', True)
uv = paper_mat.node_tree.nodes.new('ShaderNodeTexCoord')
mapping = paper_mat.node_tree.nodes.new('ShaderNodeVectorMath')
mapping.operation = 'MULTIPLY'
mapping.inputs[1].default_value = (.21/.135, .294/(.135*2048/1588), 1)
paper_mat.node_tree.links.new(uv.outputs['UV'], mapping.inputs[0])
paper_mat.node_tree.links.new(mapping.outputs['Vector'], normal.inputs['Vector'])
normal_map = paper_mat.node_tree.nodes.new('ShaderNodeNormalMap')
normal_map.inputs['Strength'].default_value = .75
paper_mat.node_tree.links.new(normal.outputs['Color'], normal_map.inputs['Color'])
paper_mat.node_tree.links.new(normal_map.outputs['Normal'], paper_bsdf.inputs['Normal'])
edge_mat, _ = material('PAPER | cut edge and uncoated reverse', '#e8e5da', .88, .25)

def sheet(name, width, height, center, turn, mat, thickness, curl):
    nx, ny = 64, 80
    vertices, faces = [], []
    for j in range(ny+1):
        v = j/ny
        for i in range(nx+1):
            u = i/nx
            # Real sub-millimetre edge lift; no displacement texture in geometry.
            z = .00004 + curl*(max(0, (u-.77)/.23)**3 * max(0, (.45-v)/.45)**2
                             + .32*max(0, (.15-u)/.15)**3 * max(0, (v-.60)/.4)**2)
            z += .000045 * (math.sin(u*9+v*4)**2)
            vertices.append(((u-.5)*width, (v-.5)*height, z))
    for j in range(ny):
        for i in range(nx):
            k = j*(nx+1)+i
            faces.append((k, k+1, k+nx+2, k+nx+1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    layer = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        co = mesh.vertices[loop.vertex_index].co
        layer.data[loop.index].uv = (co.x/width+.5, co.y/height+.5)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    papers.objects.link(obj)
    obj.location = center
    obj.rotation_euler.z = math.radians(turn)
    mesh.materials.append(mat)
    mesh.materials.append(edge_mat)
    solid = obj.modifiers.new('Real paper thickness · closed edge and reverse', 'SOLIDIFY')
    solid.thickness = thickness
    solid.offset = 1
    solid.material_offset = 1
    solid.material_offset_rim = 1
    return obj

letter = sheet('Letter | 210 × 294 mm · selected mid3 washi', .21, .294, (-.135, .015, .00002), 5, paper_mat, .00028, .00065)

def photo_material(id):
    m, p = material(f'PRINT | {id} · restrained satin coating', '#ffffff', .44, .35)
    p.inputs['IOR'].default_value = 1.47
    p.inputs['Coat Weight'].default_value = .12
    p.inputs['Coat Roughness'].default_value = .36
    tex = image_node(m, INPUT / f'{id}.png')
    m.node_tree.links.new(tex.outputs['Color'], p.inputs['Base Color'])
    # Microscopic coating texture, much finer and weaker than writing paper.
    coord = m.node_tree.nodes.new('ShaderNodeTexCoord')
    noise = m.node_tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 5200
    noise.inputs['Detail'].default_value = 2
    bump = m.node_tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .12
    bump.inputs['Distance'].default_value = .000008
    m.node_tree.links.new(coord.outputs['Object'], noise.inputs['Vector'])
    m.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    m.node_tree.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    return m

photo_a = photo_material('stockholm-main')
photo_b = photo_material('gotland-wall')
print_back = sheet('Photograph 02 | Gotland · resting on oak', .21, .21*1750/2480, (.203, -.043, .00004), -11, photo_b, .00026, .0009)
print_front = sheet('Photograph 01 | Stockholm · resting over second print', .21, .21*1750/2480, (.135, -.158, .00055), 9, photo_a, .00026, .00125)

# A real neutral room provides shared diffuse bounce and a coherent glossy
# environment. No old room EXR or empty-desk lightmap is reused.
plaster, _ = material('ROOM | neutral warm plaster', '#d6d5ce', .9, .18)
floor_mat, _ = material('ROOM | quiet neutral floor', '#aaa8a0', .9, .2)
cube('Floor | 76 cm below tabletop', (0, 0, -.80), (5, 5, .06), floor_mat)
cube('Far wall', (0, 1.6, .7), (4.3, .06, 3.0), plaster)
cube('Right wall', (1.5, 0, .7), (.06, 3.2, 3.0), plaster)
cube('Ceiling | ends at window wall', (.175, 0, 2.15), (2.65, 3.2, .06), plaster)
# Left wall aperture: x=-1.15, y=[-1.0,1.15], z=[.20,1.80].
cube('Window wall | sill below aperture', (-1.15, 0, -.3), (.08, 3.2, 1.0), plaster)
cube('Window wall | lintel', (-1.15, 0, 2.05), (.08, 3.2, .5), plaster)
cube('Window wall | near jamb', (-1.15, -1.30, 1.0), (.08, .60, 1.60), plaster)
cube('Window wall | far jamb', (-1.15, 1.40, 1.0), (.08, .5, 1.60), plaster)
cube('Window sill | depth for soft occlusion', (-1.12, .075, .19), (.22, 2.23, .04), plaster)

scene.world = bpy.data.worlds.new('Outside | cool diffuse daylight')
scene.world.use_nodes = True
background = scene.world.node_tree.nodes['Background']
background.inputs['Color'].default_value = (.70, .82, 1, 1)
background.inputs['Strength'].default_value = .28

def lamp(name, kind, location, target, power, color, size=None):
    data = bpy.data.lights.new(name, kind)
    data.energy = power
    data.color = color
    if kind == 'AREA':
        data.shape = 'RECTANGLE'
        data.size, data.size_y = size
    obj = bpy.data.objects.new(name, data)
    lights.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj

settings = {
    'balanced': dict(sun=2.2, angle=.085, window=14, color=(1, .925, .83)),
    'soft': dict(sun=1.15, angle=.14, window=24, color=(1, .95, .88)),
    'warm': dict(sun=2.6, angle=.07, window=10, color=(1, .86, .71)),
}[args.preset]
sun = lamp('Sun | warm oblique daylight', 'SUN', (-3, 1.6, 3.5), (0, 0, 0), settings['sun'], settings['color'])
sun.data.angle = settings['angle']
window = lamp('Window | broad cool sky opening', 'AREA', (-1.10, .12, 1.08), (0, 0, 0), settings['window'], (.79, .88, 1), (1.75, 1.30))

def camera(name, location, target, scale, dimensions):
    data = bpy.data.cameras.new(name)
    data.type = 'ORTHO'
    data.ortho_scale = scale
    data.clip_start = .005
    data.clip_end = 30
    data.lens = 50
    data.dof.use_dof = False
    obj = bpy.data.objects.new(name, data)
    cameras.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()
    obj['resolution'] = list(dimensions)
    return obj

views = {
    'overview': camera('01 | Overview · all five materials', (.06, -.51, .94), (.035, .005, 0), .82, (1800, 1200)),
    'top': camera('02 | Top · website composition reference', (.045, 0, 1.4), (.045, 0, 0), .82, (1800, 1200)),
    'photo': camera('03 | Print coating and actual paper edge', (.22, -.41, .29), (.155, -.115, .001), .37, (1500, 1100)),
    'paper': camera('04 | Washi and ink · one shared light', (-.13, -.20, .30), (-.13, .015, 0), .275, (1300, 1500)),
    'coffee': camera('05 | Porcelain and thin petals', (.31, -.13, .34), (.24, .105, .025), .40, (1500, 1200)),
    'fiber': camera('06 | Washi close detail · 90 mm field', (-.12, -.035, .25), (-.12, .015, 0), .09, (1300, 1300)),
}
scene.camera = views['overview']
scene.render.resolution_x, scene.render.resolution_y = views['overview']['resolution']
scene.render.resolution_percentage = 55 if args.draft else 100
scene['Purpose'] = 'Unified authoring light study; not yet a browser lighting migration.'
scene['Paper source'] = 'Selected washi-mid3: normal strength .75; coverage 135 x 174.1058 mm; no previously baked lighting.'
scene['Print finish'] = 'Artist-tuned low-gloss photographic print; native sRGB images, no gamma/exposure/emission fix.'
scene['Color management'] = 'AgX / Medium High Contrast / +0.15 EV, identical for every material and every camera.'
scene['Preset'] = args.preset
scene['Source credit'] = 'Existing project assets; coffee photographic foam adapted from Maxstein5, CC BY-SA 4.0. See SOURCES.md.'

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.clip_start = .001

bpy.context.view_layer.update()
report = {
    'preset': args.preset, 'device': scene.cycles.device, 'samples': scene.cycles.samples,
    'colorManagement': dict(view='AgX', look=scene.view_settings.look, exposure=scene.view_settings.exposure),
    'lightSettings': settings, 'objects': [], 'images': [],
    'paper': dict(width=.21, height=.294, thickness=.00028, normalStrength=.75, coverageWidth=.135),
    'photo': dict(roughness=.44, specular=.35, coat=.12, coatRoughness=.36, thickness=.00026, localExposure=False),
    'scope': 'Cycles reference scene only. Existing web pages, shared lighting code and motion assets are unchanged.',
}
report['sources'] = [dict(path=str(path.relative_to(ROOT)), sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    for path in [*(ROOT/'models'/id/f'{id}.blend' for id in ['oak-tabletop','coffee-photo-rosetta','iceland-poppy']),
                 ROOT/'.research/paper-material-candidates/natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg',
                 INPUT/'letter-ink.png', INPUT/'stockholm-main.png', INPUT/'gotland-wall.png']]
for o in list(assets.objects)+list(papers.objects):
    if o.type in {'MESH', 'CURVE'}:
        pts = [o.matrix_world@Vector(c) for c in o.bound_box]
        report['objects'].append(dict(name=o.name, bounds=[[min(p[i] for p in pts), max(p[i] for p in pts)] for i in range(3)], materials=[m.name for m in o.data.materials if m]))
for img in bpy.data.images:
    if img.source == 'FILE':
        img.pack()
        report['images'].append(dict(name=img.name, size=list(img.size), packed=bool(img.packed_file)))
assert len(cup_parts) >= 4, 'Cup, saucer, foam and handle must all be imported'
assert len(flower_parts) == 11, 'Single flower must contain every original mesh'
assert all(i['packed'] for i in report['images']), 'Every image must be portable'
assert all(o['bounds'][2][0] >= -.00001 for o in report['objects'] if o['name'].startswith(('Corolla', 'Peduncle', 'Cappuccino'))), 'Prop penetrates tabletop'
scene.render.filepath = f'//renders/{args.preset}-overview.png'
blend = OUT / ('drafts' if args.draft else '') / f'unified-daylight-{args.preset}.blend'
blend.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
report['blend'] = str(blend)
report['renders'] = []
render_dir = OUT / ('drafts' if args.draft else 'renders')
render_dir.mkdir(exist_ok=True)
for view in args.views.split(','):
    scene.camera = views[view]
    scene.render.resolution_x, scene.render.resolution_y = views[view]['resolution']
    destination = render_dir / f'{args.preset}-{view}.png'
    scene.render.filepath = str(destination)
    bpy.ops.render.render(write_still=True)
    report['renders'].append(str(destination))
report_path = render_dir / f'{args.preset}-report.json'
report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print('STILL_LIFE_COMPLETE', str(report_path), flush=True)
