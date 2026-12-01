"""Clean casement-window sunlight: a narrower west window with painted bars and a hard, warm sun."""
import bpy
from site_warm_sun import SUN_POSITION, set_warm_sun_rig

RIG_NAME = 'sunlit-casement-v1'
WINDOW_WIDTH = 1.50
WINDOW_CENTER = .637
MULLIONS = (.387, .887)
TRANSOMS = (.80,)
BAR_WIDTH = .035
WALL_X, SILL_Z, LINTEL_Z = -1.15, .20, 1.80
SUN_COLOR = (1, .84, .66)
SUN_POWER = 7
# Close to the real solar disc, so bar shadows keep a narrow penumbra.
SUN_ANGLE = .016
SKY_COLOR = (.66, .82, 1)
SKY_POWER = 11
WORLD_STRENGTH = .2


def set_sunlit_rig(scene):
    set_warm_sun_rig(scene, width=WINDOW_WIDTH, center=WINDOW_CENTER, sun_position=SUN_POSITION,
                     sun_color=SUN_COLOR, sun_power=SUN_POWER, sun_angle=SUN_ANGLE, sky_power=SKY_POWER)
    sky = next(obj for obj in scene.objects if obj.name.startswith('Window | broad cool sky'))
    sky.data.color = SKY_COLOR
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = WORLD_STRENGTH
    paint = bpy.data.materials.new('Window frame | off-white paint')
    paint.use_nodes = True
    paint.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.75, .73, .69, 1)
    bars = [(f'mullion {y:+.3f}', (WALL_X, y, (SILL_Z + LINTEL_Z) / 2), (.05, BAR_WIDTH, LINTEL_Z - SILL_Z)) for y in MULLIONS]
    bars += [(f'transom {z:.2f}', (WALL_X, WINDOW_CENTER, z), (.05, WINDOW_WIDTH, BAR_WIDTH)) for z in TRANSOMS]
    for name, location, size in bars:
        bpy.ops.mesh.primitive_cube_add(size=1, location=location)
        bar = bpy.context.object
        bar.name = 'Window frame | ' + name
        bar.scale = size
        bar.data.materials.append(paint)