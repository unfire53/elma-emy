"""Reopen the portable scene and check paper contact and tilted-print reflections.

This deliberately does not save the diagnostic changes back to the main blend.
"""
from pathlib import Path
import argparse
import json
import math
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'scenes/unified-daylight'
parser = argparse.ArgumentParser()
parser.add_argument('--render', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
bpy.ops.wm.open_mainfile(filepath=str(OUT/'unified-daylight-balanced.blend'))
s = bpy.context.scene
bpy.context.view_layer.update()
checks = []
def check(name, passed, detail=None):
    checks.append(dict(name=name, passed=bool(passed), detail=detail))

images = [i for i in bpy.data.images if i.source == 'FILE']
check('Every file texture is packed', all(i.packed_file for i in images), len(images))
check('No historical irradiance map, probe or LUT', not any(any(t in i.name.lower() for t in ['irradiance','environment.exr','display-lut']) for i in images))
check('Single scene', len(bpy.data.scenes) == 1)
check('Shared color management', s.view_settings.view_transform == 'AgX' and abs(s.view_settings.exposure-.15)<1e-6)
check('Six review cameras', sum(o.type=='CAMERA' for o in s.objects)==6)
check('One sun and one window area', sorted(o.data.type for o in s.objects if o.type=='LIGHT') == ['AREA','SUN'])
check('Whole coffee assembly including handle', sum(o.name.startswith('Cappuccino |') and o.type in {'MESH','CURVE'} for o in s.objects)==4)
check('One complete flower', sum(o.name.startswith(('Corolla |','Peduncle |','Androecium |','Pistil |','Receptacle |')) for o in s.objects)==11)
letter = next(o for o in s.objects if o.name.startswith('Letter |'))
front = next(o for o in s.objects if o.name.startswith('Photograph 01 |'))
back = next(o for o in s.objects if o.name.startswith('Photograph 02 |'))
check('Letter actual thickness 0.28 mm', abs(letter.modifiers[0].thickness-.00028)<1e-7)
check('Photo actual thickness 0.26 mm', abs(front.modifiers[0].thickness-.00026)<1e-7)
check('Letter uses selected mid3 physical normal', any(n.type=='NORMAL_MAP' and abs(n.inputs['Strength'].default_value-.75)<1e-7 for n in letter.data.materials[0].node_tree.nodes))
for o in [letter,front,back]:
    check(o.name+' has no emission', all(n.inputs['Emission Strength'].default_value==0 and not n.inputs['Emission Color'].is_linked for n in o.data.materials[0].node_tree.nodes if n.type=='BSDF_PRINCIPLED'))

def tree(o):
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = ev.to_mesh()
    v = [o.matrix_world@p.co for p in mesh.vertices]
    faces = [list(p.vertices) for p in mesh.polygons]
    ev.to_mesh_clear()
    return BVHTree.FromPolygons(v,faces)

behind = tree(back)
gaps = []
for v in front.data.vertices:
    p = front.matrix_world@v.co
    hit, *_ = behind.ray_cast(Vector((p.x,p.y,.02)), Vector((0,0,-1)), .025)
    if hit is not None:
        gaps.append(p.z-hit.z)
check('Overlapping prints do not intersect', not gaps or min(gaps)>=-1e-5,
      dict(overlapVertices=len(gaps), minimumBottomClearanceMm=min(gaps)*1000 if gaps else None))

if args.render:
    # The same lamp positions, powers, exposure, tone transform and material are
    # retained in both renders. Only the sheet is lifted and tilted.
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='CUDA'
    prefs.get_devices()
    for d in prefs.devices:
        d.use=d.type=='CUDA'
    s.cycles.device='GPU' if any(d.use for d in prefs.devices) else 'CPU'
    s.cycles.samples=64
    s.render.resolution_percentage=80
    s.camera=bpy.data.objects['03 | Print coating and actual paper edge']
    s.render.resolution_x=1500
    s.render.resolution_y=1100
    front.rotation_euler.x=math.radians(26)
    front.location.z=.047
    s.render.filepath=str(OUT/'renders/balanced-photo-tilt.png')
    bpy.ops.render.render(write_still=True)
    mat=front.data.materials[0]
    principled=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    principled.inputs['Specular IOR Level'].default_value=0
    principled.inputs['Coat Weight'].default_value=0
    s.render.filepath=str(OUT/'renders/diagnostic-photo-tilt-diffuse.png')
    bpy.ops.render.render(write_still=True)

report=dict(checks=checks, passed=sum(c['passed'] for c in checks), total=len(checks),
            diagnosticChangesSaved=False, scope='Blender scene verification; not a web migration or measured material certification.')
(OUT/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
assert all(c['passed'] for c in checks), 'See verification.json for failed checks'
