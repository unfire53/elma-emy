"""Build the washi albedo/roughness study from the selected low-window scene."""
from pathlib import Path
import bpy

base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-low-window.blend'
source = base.parents[2] / '.research/paper-material-candidates/natural-washi-paper-2k'
s = bpy.context.scene
mat = next(m for m in bpy.data.materials if m.name.startswith('LETTER |'))
nodes, links = mat.node_tree.nodes, mat.node_tree.links
shader = nodes['Principled BSDF']
ink = shader.inputs['Base Color'].links[0].from_socket
normal = shader.inputs['Normal'].links[0].from_node
normal_image = normal.inputs['Color'].links[0].from_node
coords = normal_image.inputs['Vector'].links[0].from_socket

def texture(kind, space, pos):
    node = nodes.new('ShaderNodeTexImage')
    node.location = pos
    node.image = bpy.data.images.load(str(source / f'natural-washi-paper_2k_{kind}.jpg'))
    node.image.colorspace_settings.name = space
    node.image.pack()
    links.new(coords, node.inputs['Vector'])
    return node.outputs['Color']

albedo = texture('color', 'sRGB', (-750, 530))
roughness = texture('roughness', 'Non-Color', (-750, -380))
links.new(roughness, shader.inputs['Roughness'])
# Normalize source luminance around its mean to keep the selected ivory paper white.
luma = nodes.new('ShaderNodeRGBToBW')
luma.location = (-440, 540)
links.new(albedo, luma.inputs[0])
gain = nodes.new('ShaderNodeMath')
gain.operation = 'DIVIDE'
gain.location = (-250, 540)
gain.inputs[1].default_value = .46
links.new(luma.outputs[0], gain.inputs[0])
mix = nodes.new('ShaderNodeMixRGB')
mix.blend_type = 'MULTIPLY'
mix.location = (0, 420)
# Letter image luminance masks the grain down over the dark blue ink.
links.new(ink, mix.inputs[0])
links.new(ink, mix.inputs[1])
links.new(gain.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], shader.inputs['Base Color'])
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'CUDA'
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == 'CUDA'
s.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
s.render.filepath = '//renders/washi-stock-overview.png'
bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name('unified-daylight-washi-stock.blend')))
bpy.ops.render.render(write_still=True)
s.camera = next(o for o in s.objects if o.name.startswith('06 |'))
s.render.resolution_x, s.render.resolution_y = s.camera['resolution']
s.render.filepath = '//renders/washi-stock-detail.png'
bpy.ops.render.render(write_still=True)
