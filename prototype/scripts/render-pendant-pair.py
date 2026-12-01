"""Open the packed oak-reflection scene in Blender to render the lamp-off/on pair."""
from pathlib import Path
import bpy

base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-oak-reflection.blend'
scene = bpy.context.scene
window = next(o for o in scene.objects if o.type == 'LIGHT' and o.light_linking.receiver_collection)
window.data.energy = .42
sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
sun.data.energy = 1.85
lamp = bpy.data.lights.new('Pendant | warm white diffuser', 'AREA')
lamp.shape = 'DISK'
lamp.size = .30
lamp.color = (1, .78, .59)
lamp.energy = 4.5
pendant = bpy.data.objects.new('Pendant | 68 cm above tabletop', lamp)
scene.collection.objects.link(pendant)
pendant.location = (.03, .24, .68)
settings = bpy.context.preferences.addons['cycles'].preferences
settings.compute_device_type = 'CUDA'
settings.refresh_devices()
for device in settings.devices:
    device.use = device.type == 'CUDA'
scene.cycles.device = 'GPU' if any(d.use for d in settings.devices) else 'CPU'
for enabled, name in [(False, 'low-window'), (True, 'low-window-pendant')]:
    pendant.hide_render = not enabled
    pendant.hide_viewport = not enabled
    scene.render.filepath = f'//renders/{name}-overview.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name(f'unified-daylight-{name}.blend')))
    bpy.ops.render.render(write_still=True)
