"""Open the low-window scene, then widen the patch of daylight across the oak."""
from pathlib import Path
import bpy

base = Path(bpy.data.filepath)
assert base.name == 'unified-daylight-low-window.blend'
scene = bpy.context.scene
objects = scene.objects
reveal = next(o for o in objects if o.name.startswith('Window reveal |'))
reveal.location.x -= .095
lintel = next(o for o in objects if o.name.startswith('Window wall | lintel'))
# Raise the underside 15 cm while keeping the top of the wall in place.
lintel.dimensions.z -= .15
lintel.location.z += .075
for jamb in (o for o in objects if o.name.startswith(('Window wall | near jamb', 'Window wall | far jamb'))):
    jamb.dimensions.z += .15
    jamb.location.z += .075
scene.render.filepath = '//renders/open-window-overview.png'
bpy.ops.wm.save_as_mainfile(filepath=str(base.with_name('unified-daylight-open-window.blend')))
bpy.ops.render.render(write_still=True)
