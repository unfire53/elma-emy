"""Derive the integrated site's fixed-coordinate desk from the selected packed scene.

Run Blender with unified-daylight-washi-stock.blend, then --python this file.
Never saves over the source scene. Runtime maps share a 1.6 x 1.2 m coordinate system.
"""
from pathlib import Path
import json, hashlib, sys
import bpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_light_rig import RIG_NAME, set_site_light_rig, use_cycles_gpu
from site_warm_sun import WINDOW_WIDTH, set_warm_sun_rig
import site_sunlit

ROOT = Path(__file__).resolve().parents[2]
options = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sunlit = '--sunlit' in options
# Both sunlight variants export only a desk and light field into their own folder.
warm_sun = sunlit or '--warm-sun' in options
VARIANT = 'sunlit' if sunlit else 'warm-sun'
desk_only = '--desk-only' in options
lighting_only = warm_sun or '--lighting-only' in options
if warm_sun and desk_only:
    raise ValueError('Warm sunlight export requires both the desk and the light field')
OUT = ROOT / ('prototype/public/assets/site/' + VARIANT if warm_sun else 'prototype/public/assets/site')
OUT.mkdir(parents=True, exist_ok=True)
INTERMEDIATE = ROOT / ('renders/site-integration/' + VARIANT if warm_sun else 'renders/site-integration')
INTERMEDIATE.mkdir(parents=True, exist_ok=True)
s = bpy.context.scene
source = Path(bpy.data.filepath)
assert source.name == 'unified-daylight-washi-stock.blend'
provenance = OUT / 'provenance.json'
source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
if warm_sun:
    report = {'source': source.relative_to(ROOT).as_posix(), 'sha256': source_hash,
              'windowWidthMeters': site_sunlit.WINDOW_WIDTH if sunlit else WINDOW_WIDTH,
              'bounds': {'width': 1.6, 'height': 1.2, 'center': [0, 0]},
              'look': {'transform': s.view_settings.view_transform, 'look': s.view_settings.look,
                       'exposure': s.view_settings.exposure}}
elif desk_only or lighting_only:
    report = json.loads(provenance.read_text(encoding='utf8'))
    if report['sha256'] != source_hash:
        raise RuntimeError('The source Blend changed. Use the full site export.')
    if desk_only and report.get('lightingRig') != RIG_NAME:
        raise RuntimeError('The lighting rig changed. Update both the desk and light field with --lighting-only.')
use_cycles_gpu(s)
if sunlit:
    site_sunlit.set_sunlit_rig(s)
elif warm_sun:
    set_warm_sun_rig(s)
else:
    set_site_light_rig(s)
s.cycles.samples = 48
s.render.resolution_x, s.render.resolution_y = 3072, 2304
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.color_depth = '8'
camera_data = bpy.data.cameras.new('Site export | shared metric coordinates')
camera = bpy.data.objects.new(camera_data.name, camera_data)
s.collection.objects.link(camera)
camera.location = (0, 0, 2)
camera.rotation_euler = (0, 0, 0)
camera_data.type, camera_data.ortho_scale = 'ORTHO', 1.6
camera_data.clip_start = .001
s.camera = camera

table = next(o for o in s.objects if o.name.startswith('Warm wooden tabletop'))
letter = next(o for o in s.objects if o.name.startswith('Letter |'))
paper = next(m for m in bpy.data.materials if m.name.startswith('LETTER |'))
for obj in s.objects:
    if obj.name.startswith(('Letter', 'Photo', 'Print')):
        obj.hide_render = True
props = [o for o in s.objects if o.type in {'MESH', 'CURVE', 'SURFACE'} and o.name.startswith(('Cappuccino', 'Corolla', 'Peduncle', 'Pistil', 'Receptacle', 'Androecium'))]
# Keep the reading area clear; the cup and flower stay at the desk's right edge.
for obj in props:
    obj.matrix_world.translation.x += .095 if obj.name.startswith('Cappuccino') else -.07
    obj.matrix_world.translation.y += .04 if obj.name.startswith('Cappuccino') else -.02
for obj in props:
    obj.hide_render = True
s.render.film_transparent = False
s.render.filepath = str(INTERMEDIATE / 'desk.png')
bpy.ops.render.render(write_still=True)
if desk_only:
    sys.exit(0)

# A white receiver captures the linear room field without a second wood grain.
bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, .0006))
receiver = bpy.context.object
receiver.name = 'Site export | white illumination receiver'
receiver.scale = (.8, .6, 1)
mat = bpy.data.materials.new('Site export | neutral receiver')
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
bsdf.inputs['Roughness'].default_value = 1
bsdf.inputs['Specular IOR Level'].default_value = 0
receiver.data.materials.append(mat)
s.render.resolution_x, s.render.resolution_y = 1024, 768
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_mode = 'RGB'
s.render.image_settings.color_depth = '16'
s.render.filepath = str(OUT / 'paper-light.exr')
bpy.ops.render.render(write_still=True)
receiver.hide_render = True

lights = [{'name': obj.name, 'power': obj.data.energy, 'enabled': not obj.hide_render,
           'color': list(obj.data.color)} for obj in s.objects if obj.type == 'LIGHT']
if lighting_only:
    report.update(lightingRig=(site_sunlit.RIG_NAME if sunlit else 'warm-sun') if warm_sun else RIG_NAME, deskExposureEV=0, lights=lights)
    provenance.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
    sys.exit(0)

for obj in props:
    obj.hide_render = False
table.is_shadow_catcher = True
for obj in s.objects:
    if obj.type == 'MESH' and obj not in props and obj != table:
        obj.visible_camera = False
s.render.film_transparent = True
s.render.resolution_x, s.render.resolution_y = 2048, 1536
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.color_depth = '8'
s.render.filepath = str(INTERMEDIATE / 'props.png')
bpy.ops.render.render(write_still=True)

# Shadow catchers also include the room/window shadow. Export the same catcher
# without props so packaging can remove that baseline instead of darkening the
# already shaded desk a second time.
for obj in props:
    obj.hide_render = True
s.render.filepath = str(INTERMEDIATE / 'props-room-shadow.png')
bpy.ops.render.render(write_still=True)

# Export packed washi channels, preserving the source texture's aspect ratio.
channels = {}
for kind in ['color', 'normalgl', 'roughness']:
    candidates = [i for i in bpy.data.images if 'natural-washi' in i.name and kind in i.name]
    if not candidates:
        raise RuntimeError('Missing packed washi ' + kind)
    image = candidates[0].copy()
    ratio = min(1, 1536 / max(image.size))
    image.scale(round(image.size[0] * ratio), round(image.size[1] * ratio))
    image.filepath_raw = str(INTERMEDIATE / ('washi-' + kind + '.png'))
    image.file_format = 'PNG'
    image.save()
    channels[kind] = [image.size[0], image.size[1]]

# Bake the actual selected Blender AgX look into a small log-domain display LUT.
lut = bpy.data.images.new('Site export | AgX display LUT', width=4096, height=64, float_buffer=True)
values = []
for green in range(64):
    for blue in range(64):
        for red in range(64):
            values.extend([2 ** (-14 + red / 63 * 22), 2 ** (-14 + green / 63 * 22), 2 ** (-14 + blue / 63 * 22), 1])
lut.pixels.foreach_set(values)
lut.save_render(str(OUT / 'display-lut.png'), scene=s)
report = {'source': str(source.relative_to(ROOT)), 'sha256': source_hash, 'lightingRig': RIG_NAME, 'deskExposureEV': 0,
          'bounds': {'width': 1.6, 'height': 1.2, 'center': [0, 0]}, 'channels': channels,
          'look': {'transform': s.view_settings.view_transform, 'look': s.view_settings.look, 'exposure': s.view_settings.exposure},
          'lights': lights,
          'props': [o.name for o in props], 'notes': 'Static desk and props are pre-rendered; props-room-shadow removes the duplicate room shadow from the transparent overlay; paper/ink share the linear room field; falling photos retain live geometry and shadows.'}
provenance.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print('SITE_EXPORT_COMPLETE', json.dumps(report, ensure_ascii=False))
