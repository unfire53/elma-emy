"""Widen the west window and aim warm outdoor sunlight across the oak desk."""
from mathutils import Vector

WINDOW_WIDTH = 2.72
WINDOW_CENTER = .075
SUN_POSITION = (-3, 1.60, 2.85)
SUN_COLOR = (1, .86, .72)
SUN_POWER = 3.60
SUN_ANGLE = .14
SKY_POWER = 23


def set_warm_sun_rig(scene, *, width=WINDOW_WIDTH, sun_position=SUN_POSITION,
                     sun_color=SUN_COLOR, sun_power=SUN_POWER, sun_angle=SUN_ANGLE,
                     sky_power=SKY_POWER, center=WINDOW_CENTER):
    near = next(obj for obj in scene.objects if obj.name.startswith('Window wall | near jamb'))
    far = next(obj for obj in scene.objects if obj.name.startswith('Window wall | far jamb'))
    near_outer = near.location.y - near.dimensions.y / 2
    far_outer = far.location.y + far.dimensions.y / 2
    near_inner = center - width / 2
    far_inner = center + width / 2
    if not near_outer < near_inner < far_inner < far_outer:
        raise ValueError(f'Window width {width:g} m exceeds the wall bounds')
    for jamb, start, end in ((near, near_outer, near_inner), (far, far_inner, far_outer)):
        jamb.location.y = (start + end) / 2
        jamb.dimensions.y = end - start
    sill = next(obj for obj in scene.objects if obj.name.startswith('Window sill |'))
    sill.location.y = center
    sill.dimensions.y = width + .08
    reveal = next(obj for obj in scene.objects if obj.name.startswith('Window reveal |'))
    reveal.hide_render = reveal.hide_viewport = True
    return_light = next(obj for obj in scene.objects if obj.name.startswith('Window return |'))
    return_light.hide_render = return_light.hide_viewport = True

    sun = next(obj for obj in scene.objects if obj.type == 'LIGHT' and obj.data.type == 'SUN')
    sun.location = sun_position
    sun.rotation_euler = (-Vector(sun_position)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.color = sun_color
    sun.data.energy = sun_power
    sun.data.angle = sun_angle

    sky = next(obj for obj in scene.objects if obj.name.startswith('Window | broad cool sky'))
    sky.location = (-1.22, center, 1.00)
    sky.rotation_euler = Vector((1, 0, 0)).to_track_quat('-Z', 'Y').to_euler()
    sky.data.size, sky.data.size_y = width - .10, 1.40
    sky.data.color = (.88, .94, 1)
    sky.data.energy = sky_power
