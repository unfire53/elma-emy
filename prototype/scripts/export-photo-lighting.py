"""Bake live-photo lighting from the latest approved scene, without saving it.

blender -b scenes/site-lighting-sunlit/photos.blend --python this-file
The probe uses Three's equirectangular axes directly (Y up, +X at u=.5).
"""
from pathlib import Path
import hashlib
import json
import math
import sys
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_light_rig import use_cycles_gpu

scene = bpy.context.scene
source = Path(bpy.data.filepath)
assert source == ROOT / 'scenes/site-lighting-sunlit/photos.blend'
out = ROOT / 'prototype/public/assets/site/sunlit'
use_cycles_gpu(scene)
scene.cycles.samples = 48
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '16'
lights = [o for o in scene.objects if o.type == 'LIGHT' and not o.hide_render]
sun = next(o for o in lights if o.data.type == 'SUN')
direction = sun.rotation_euler.to_matrix() @ Vector((0, 0, 1))
for obj in scene.objects:
    if obj.name.startswith(('Letter', 'Photo', 'Print', 'Elma', 'Cappuccino',
                            'Corolla', 'Peduncle', 'Pistil', 'Receptacle', 'Androecium')):
        obj.hide_render = True

# Cycles area lamps are invisible to camera rays. Include their emitting faces
# in the panorama, without adding a second source of bounced illumination.
panels = []
for light in lights:
    if light.data.type != 'AREA' or light.data.specular_factor == 0:
        continue
    data = light.data
    width = data.size
    height = data.size_y if data.shape == 'RECTANGLE' else width
    bpy.ops.mesh.primitive_plane_add(size=1)
    panel = bpy.context.object
    panel.name = 'Photo export | visible ' + light.name
    panel.matrix_world = light.matrix_world.copy()
    panel.scale = (width, height, 1)
    material = bpy.data.materials.new(panel.name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    path = nodes.new('ShaderNodeLightPath')
    transparent = nodes.new('ShaderNodeBsdfTransparent')
    emission = nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (*data.color, 1)
    emission.inputs['Strength'].default_value = data.energy / (math.pi * width * height)
    mix = nodes.new('ShaderNodeMixShader')
    output = nodes.new('ShaderNodeOutputMaterial')
    links = material.node_tree.links
    links.new(path.outputs['Is Camera Ray'], mix.inputs[0])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs['Surface'])
    panel.data.materials.append(material)
    panels.append(panel)

# Capture the actual room, window and wood at the middle of a falling print.
camera_data = bpy.data.cameras.new('Photo export | reflection probe')
camera = bpy.data.objects.new(camera_data.name, camera_data)
scene.collection.objects.link(camera)
camera.location = (.045, 0, .12)
# Forward +X, up +Y, right +Z: exactly Three's equirectUv convention.
camera.rotation_euler = (0, -math.pi / 2, 0)
camera_data.type = 'PANO'
camera_data.panorama_type = 'EQUIRECTANGULAR'
scene.camera = camera
scene.render.resolution_x, scene.render.resolution_y = 512, 256
scene.render.filepath = str(out / 'photo-environment.exr')
bpy.ops.render.render(write_still=True)
for panel in panels:
    panel.hide_render = True

# Isolate sunlight on a white Lambert receiver, retaining static room occlusion.
# Subtract this from the existing full field at runtime to preserve sky/bounce.
camera_data.type, camera_data.ortho_scale = 'ORTHO', 1.6
camera.location, camera.rotation_euler = (0, 0, 2), (0, 0, 0)
camera_data.clip_start = .001
bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, .0006))
receiver = bpy.context.object
receiver.scale = (.8, .6, 1)
mat = bpy.data.materials.new('Photo export | white Lambert receiver')
mat.use_nodes = True
nodes = mat.node_tree.nodes
nodes.clear()
diffuse = nodes.new('ShaderNodeBsdfDiffuse')
diffuse.inputs['Color'].default_value = (1, 1, 1, 1)
diffuse.inputs['Roughness'].default_value = 0
output = nodes.new('ShaderNodeOutputMaterial')
mat.node_tree.links.new(diffuse.outputs[0], output.inputs['Surface'])
receiver.data.materials.append(mat)
for obj in lights:
    if obj != sun:
        obj.hide_render = True
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
scene.cycles.max_bounces = 0
scene.render.resolution_x, scene.render.resolution_y = 1024, 768
scene.render.filepath = str(out / 'photo-sun.exr')
bpy.ops.render.render(write_still=True)
report = {
    'source': source.relative_to(ROOT).as_posix(),
    'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'probePosition': [.045, 0, .12],
    'sunDirection': list(direction), 'sunColor': list(sun.data.color),
    'sunEnergy': sun.data.energy, 'sunAngle': sun.data.angle,
    'enabledLights': [o.name for o in lights],
    'notes': 'Linear room reflection and isolated direct sunlight; original scene is not saved. '
             'The existing paper-light.exr supplies total illumination. '
             'One local probe approximates reflections throughout the photo spread.',
}
(out / 'photo-lighting.json').write_text(json.dumps(report, indent=2), encoding='utf8')
print('PHOTO_LIGHTING_EXPORT_COMPLETE', flush=True)
