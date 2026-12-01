"""Make the window-return study from the packed balanced scene in background Blender."""
import argparse
from pathlib import Path
import sys

import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument('--final', type=float, metavar='WATTS')
parser.add_argument('--oak-reflection', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-balanced.blend'
scene = bpy.context.scene
scene.camera = next(o for o in scene.objects if o.name.startswith('01 | Overview'))
scene.render.resolution_x, scene.render.resolution_y = scene.camera['resolution']
settings = bpy.context.preferences.addons['cycles'].preferences
settings.compute_device_type = 'CUDA'
settings.refresh_devices()
for device in settings.devices:
    device.use = device.type == 'CUDA'
scene.cycles.device = 'GPU' if any(d.use for d in settings.devices) else 'CPU'

# A window reveal outside the frame casts a soft daylight boundary along the left margin.
bpy.ops.mesh.primitive_cube_add(size=1, location=(-.94, .24, .48))
reveal = bpy.context.object
reveal.name = 'Window reveal | daylight cutoff at left edge'
reveal.dimensions = (.52, 1.6, .025)
reveal.data.materials.append(next(m for m in bpy.data.materials if m.name.startswith('ROOM | neutral warm plaster')))

# A sky return at the far side reflects into the overview camera across the upper grain.
light = bpy.data.lights.new('Soft window return', 'AREA')
light.shape = 'RECTANGLE'
light.size, light.size_y = .44, .17
light.color = (.91, .95, 1.0)
obj = bpy.data.objects.new('Window return | shared across the still life', light)
scene.collection.objects.link(obj)
obj.location = (-.13, .36, .34)
obj.rotation_euler = (Vector((-.08, .15, 0)) - obj.location).to_track_quat('-Z', 'Y').to_euler()

variant = 'window-return'
if args.oak_reflection:
    variant = 'oak-reflection'
    light.diffuse_factor = 0
    light.transmission_factor = 0
    light.volume_factor = 0
    light.size, light.size_y = .32, .11
    obj.location = (-.06, .38, .32)
    obj.rotation_euler = (Vector((-.045, .18, 0)) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    receivers = bpy.data.collections.new('Window reflection | oak only')
    receivers.objects.link(next(o for o in scene.objects if o.name.startswith('Warm wooden tabletop')))
    obj.light_linking.receiver_collection = receivers

if args.final is None:
    scene.render.resolution_percentage = 48
    scene.cycles.samples = 32
    for watts in [2, 5, 10]:
        light.energy = watts
        scene.render.filepath = f'//drafts/{variant}-{watts}W.png'
        bpy.ops.render.render(write_still=True)
else:
    light.energy = args.final
    scene.render.resolution_percentage = 100
    scene.render.filepath = f'//renders/{variant}-overview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name(f'unified-daylight-{variant}.blend')))
    bpy.ops.render.render(write_still=True)

