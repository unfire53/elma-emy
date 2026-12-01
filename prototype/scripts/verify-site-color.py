"""Render a neutral/ink/color chart with the selected Blender scene, without saving it."""
from pathlib import Path
import json
import sys
import bpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_light_rig import set_site_light_rig, use_cycles_gpu

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'renders/site-color-reference'
OUT.mkdir(parents=True, exist_ok=True)
s = bpy.context.scene
assert Path(bpy.data.filepath).name == 'unified-daylight-washi-stock.blend'
set_site_light_rig(s)
for obj in s.objects:
    if obj.name.startswith(('Letter', 'Photo', 'Print', 'Cappuccino', 'Corolla', 'Peduncle', 'Pistil', 'Receptacle', 'Androecium')):
        obj.hide_render = True
use_cycles_gpu(s)
s.cycles.samples = 64
s.cycles.use_denoising = True
s.render.resolution_x, s.render.resolution_y = 1440, 960
s.render.resolution_percentage = 100
camera_data = bpy.data.cameras.new('Color verification camera')
camera = bpy.data.objects.new(camera_data.name, camera_data)
s.collection.objects.link(camera)
camera.location = (0, 0, 2)
camera.rotation_euler = (0, 0, 0)
camera_data.type, camera_data.ortho_scale = 'ORTHO', .82
s.camera = camera

def linear(value):
    value /= 255
    return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4

colors = ['faf8f1', '526e9f', '303740', '1c1c1c', '277e6a', 'bf4e36', 'f3b450', '1c3c72', 'ffffff']
patches = []
for index, color in enumerate(colors):
    x, y = (index % 3 - 1) * .12, (1 - index // 3) * .12
    rgb = [int(color[i:i+2], 16) for i in (0, 2, 4)]
    material = bpy.data.materials.new('Color verification | ' + color)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = tuple(linear(c) for c in rgb) + (1,)
    bsdf.inputs['Roughness'].default_value = 1
    bsdf.inputs['Specular IOR Level'].default_value = 0
    bpy.ops.mesh.primitive_plane_add(size=.09, location=(x, y, .00065))
    bpy.context.object.data.materials.append(material)
    patches.append({'hex': color, 'rgb': rgb, 'world': [x,y], 'pixel': [round(720+x/.82*1440),round(480-y/.82*1440)]})
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGB'
s.render.filepath = str(OUT / 'blender.png')
bpy.ops.render.render(write_still=True)
(OUT / 'chart.json').write_text(json.dumps({'patches':patches,'look':s.view_settings.look,'exposure':s.view_settings.exposure},indent=2),encoding='utf8')
print('SITE_COLOR_REFERENCE_COMPLETE')
