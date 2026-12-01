"""Export the approved corner-shadow scene into the website's shared desk/light field.

Run with scenes/site-lighting-sunlit/photos.blend after saving corner.py's
approved 0.17 / 0.28 shade. The source scene is never modified by this export.
"""
from pathlib import Path
import hashlib
import json
import sys

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_light_rig import use_cycles_gpu

scene = bpy.context.scene
source = Path(bpy.data.filepath)
assert source.parent.name == 'site-lighting-sunlit' and source.name == 'photos.blend'
shade = next(o for o in scene.objects if o.name == 'Shade | corner wedge')
assert abs(shade['image_width'] - .17) < 1e-5
assert abs(shade['image_height'] - .28) < 1e-5
out = ROOT / 'prototype/public/assets/site/sunlit'
intermediate = ROOT / 'renders/site-integration/sunlit'
out.mkdir(parents=True, exist_ok=True)
intermediate.mkdir(parents=True, exist_ok=True)
use_cycles_gpu(scene)
for obj in scene.objects:
    if obj.name.startswith(('Letter', 'Photo', 'Print', 'Elma', 'Cappuccino',
                            'Corolla', 'Peduncle', 'Pistil', 'Receptacle', 'Androecium')):
        obj.hide_render = True
# Export the full metric desk; the browser crops to the same 82 cm reference.
camera_data = bpy.data.cameras.new('Site export | shared metric coordinates')
camera = bpy.data.objects.new(camera_data.name, camera_data)
scene.collection.objects.link(camera)
camera.location = (0, 0, 2)
camera_data.type, camera_data.ortho_scale = 'ORTHO', 1.6
camera_data.clip_start = .001
scene.camera = camera
scene.cycles.samples = 64
scene.render.resolution_x, scene.render.resolution_y = 3072, 2304
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.filepath = str(intermediate / 'desk.png')
bpy.ops.render.render(write_still=True)

# Linear lighting for live paper/photos, from the very same approved rig.
bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, .0006))
receiver = bpy.context.object
receiver.scale = (.8, .6, 1)
material = bpy.data.materials.new('Site export | neutral illumination receiver')
material.use_nodes = True
bsdf = material.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
bsdf.inputs['Roughness'].default_value = 1
bsdf.inputs['Specular IOR Level'].default_value = 0
receiver.data.materials.append(material)
scene.render.resolution_x, scene.render.resolution_y = 1024, 768
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '16'
scene.render.filepath = str(out / 'paper-light.exr')
bpy.ops.render.render(write_still=True)

report = {
    'source': source.relative_to(ROOT).as_posix(),
    'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'lightingRig': 'sunlit-corner-v2',
    'bounds': {'width': 1.6, 'height': 1.2, 'center': [0, 0]},
    'look': {'transform': scene.view_settings.view_transform,
             'look': scene.view_settings.look, 'exposure': scene.view_settings.exposure},
    'corner': {key: shade[key] for key in ('image_width', 'image_height', 'opacity')},
    'lights': [{'name': o.name, 'power': o.data.energy, 'enabled': not o.hide_render,
                'color': list(o.data.color)} for o in scene.objects if o.type == 'LIGHT'],
    'notes': 'Approved photos corner is shared across sections to keep the desk fixed. '
             'Same AgX display look as the shared display-lut.png. No window bars or side blind.',
}
(out / 'provenance.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print('SUNLIT_CORNER_EXPORT_COMPLETE', flush=True)
