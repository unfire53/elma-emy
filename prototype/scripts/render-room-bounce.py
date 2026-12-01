"""Render the room-bounce lighting from the packed balanced Blender scene."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector

base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-balanced.blend'
scene = bpy.context.scene
scene.camera = next(o for o in scene.objects if o.name.startswith('01 | Overview'))
scene.render.resolution_x, scene.render.resolution_y = scene.camera['resolution']
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'CUDA'
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == 'CUDA'
scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'

sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
sun.data.energy = 1.5
# Outside the overview frame. Sunlight from the left reaches this pale matte reveal.
bpy.ops.mesh.primitive_plane_add(size=1, location=(-.09, .67, .82))
wall = bpy.context.object
wall.name = 'Room | sunlit plaster return beyond tabletop'
wall.rotation_euler = Vector((-.88, -.45, -.08)).to_track_quat('Z', 'Y').to_euler()
wall.scale = (.55, .48, 1)
wall.data.materials.append(next(m for m in bpy.data.materials if m.name.startswith('ROOM | neutral warm plaster')))
# A thin satin finish lets the low-contrast room reflection read across the grain.
wood = next(m for m in bpy.data.materials if m.name.startswith('WOOD'))
shader = wood.node_tree.nodes['Principled BSDF']
shader.inputs['Coat Weight'].default_value = .23
shader.inputs['Coat Roughness'].default_value = .23
if '--final' in sys.argv:
    scene.render.resolution_percentage = 100
    scene.render.filepath = '//renders/room-bounce-overview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name('unified-daylight-room-bounce.blend')))
    bpy.ops.render.render(write_still=True)
else:
    scene.render.resolution_percentage = 50
    scene.cycles.samples = 64
    for glossy in (False, True):
        wall.visible_glossy = glossy
        scene.render.filepath = f'//drafts/room-bounce-glossy-{int(glossy)}.png'
        bpy.ops.render.render(write_still=True)


