"""Run in background Blender with unified-daylight-balanced.blend open."""
from pathlib import Path
import bpy

base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-balanced.blend'
scene = bpy.context.scene
wood = next(m for m in bpy.data.materials if m.name.startswith('WOOD'))
nodes = wood.node_tree.nodes
link = wood.node_tree.links.new
shader = nodes.get('Principled BSDF')
rough = nodes.new('ShaderNodeMapRange')
rough.label = 'Oiled oak | scanned pore roughness'
rough.inputs['To Min'].default_value = .30
rough.inputs['To Max'].default_value = .62
link(shader.inputs['Roughness'].links[0].from_socket, rough.inputs['Value'])
link(rough.outputs['Result'], shader.inputs['Roughness'])
shader.inputs['Coat Weight'].default_value = .19
shader.inputs['Coat Roughness'].default_value = .40
shader.inputs['Specular IOR Level'].default_value = .46
tone = nodes.new('ShaderNodeHueSaturation')
tone.label = 'Oiled oak | quieter amber grain'
tone.inputs['Saturation'].default_value = .84
tone.inputs['Value'].default_value = .83
link(nodes['diffuse | official 8K'].outputs['Color'], tone.inputs['Color'])
contact = nodes['C | contact strength 0.72']
link(tone.outputs['Color'], contact.inputs['Color1'])
contact.inputs[0].default_value = .22
rough.location = (shader.location.x - 230, shader.location.y - 370)
tone.location = (contact.location.x - 200, contact.location.y + 100)
scene.camera = next(o for o in scene.objects if o.name.startswith('01 | Overview'))
scene.render.resolution_x, scene.render.resolution_y = scene.camera['resolution']
scene.render.resolution_percentage = 100
scene.render.filepath = '//renders/oiled-oak-overview.png'
bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name('unified-daylight-oiled-oak.blend')))
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'CUDA'
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == 'CUDA'
scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
bpy.ops.render.render(write_still=True)
