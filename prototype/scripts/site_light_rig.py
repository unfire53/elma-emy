"""Shared Cycles lighting for the three website studies and the web color field."""
from mathutils import Vector
import bpy

RIG_NAME = 'soft-window-return-v1'
FILL_POWER = 8


def add_panel(scene, name, position, target, size, color, power):
    data = bpy.data.lights.new(name, 'AREA')
    data.shape = 'RECTANGLE'
    data.size, data.size_y = size
    data.color = color
    data.energy = power
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj


def set_site_light_rig(scene):
    """Soften the original sunlight and lift the right side with diffuse fill."""
    reveal = next(obj for obj in scene.objects if obj.name.startswith('Window reveal |'))
    reveal.hide_render = reveal.hide_viewport = True
    sun = next(obj for obj in scene.objects if obj.type == 'LIGHT' and obj.data.type == 'SUN')
    sun.data.energy = 1.15
    sun.data.angle = .42
    fill = add_panel(scene, 'Site light | diffuse room return', (.23, -.27, 1.12), (.03, .07, 0),
                     (1.65, 1.25), (.98, .986, 1), FILL_POWER)
    fill.data.specular_factor = 0


def hide_still_life(scene):
    names = ('Letter', 'Photo', 'Print', 'Cappuccino', 'Corolla', 'Peduncle',
             'Pistil', 'Receptacle', 'Androecium')
    for obj in scene.objects:
        if obj.name.startswith(names):
            obj.hide_render = obj.hide_viewport = True


def use_cycles_gpu(scene):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'CUDA'
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == 'CUDA'
        scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
    except Exception:
        scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
