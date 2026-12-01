"""Bake paper micro-lighting in Cycles, without text, sheet edges or room shadows."""
from pathlib import Path
import hashlib
import json
import math
import argparse
import sys
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.research/selected-paper-bakes'
OUT.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser()
parser.add_argument('--standard-only', action='store_true')
parser.add_argument('--middle-only', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
if args.standard_only or args.middle_only:
    assert (OUT/'bake-report.json').exists(), 'Bake the full set before the incremental standard variant.'
scene = bpy.context.scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
scene.render.bake.margin = 0
scene.cycles.use_denoising = False
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == 'OPTIX'
scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
scene.world = bpy.data.worlds.new('中性填光')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (1,1,1,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .12
light = bpy.data.lights.new('斜侧光','SUN')
light.energy = 3.5
light.angle = .055
lamp = bpy.data.objects.new('斜侧光',light)
scene.collection.objects.link(lamp)
lamp.location = (-.4,.06,.19)
lamp.rotation_euler = (-lamp.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.mesh.primitive_plane_add(size=1)
paper = bpy.context.object
paper.name = '烘焙纸面 · 不含字、纸边或桌面'
paper.scale = (.21,.294,1)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
mat = bpy.data.materials.new('纸纹烘焙材质')
mat.use_nodes = True
paper.data.materials.append(mat)
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (.82,.82,.82,1)
bsdf.inputs['Roughness'].default_value = .85
bsdf.inputs['Specular IOR Level'].default_value = 0
uv = nodes.new('ShaderNodeTexCoord')
mapping = nodes.new('ShaderNodeVectorMath')
mapping.operation = 'MULTIPLY_ADD'
links.new(uv.outputs['UV'],mapping.inputs[0])
source = nodes.new('ShaderNodeTexImage')
links.new(mapping.outputs['Vector'],source.inputs['Vector'])
normal = nodes.new('ShaderNodeNormalMap')
normal.space = 'TANGENT'
links.new(source.outputs['Color'],normal.inputs['Color'])
links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])
width,height = 1536,2150
target = bpy.data.images.new('线性漫反射烘焙',width,height,alpha=True,float_buffer=True)
target.colorspace_settings.name = 'Non-Color'
active = nodes.new('ShaderNodeTexImage')
active.image = target
nodes.active = active

def bake():
    nodes.active = active
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT','COLOR'},use_clear=True,margin=0)
    values = np.empty(width*height*4,dtype=np.float32)
    target.pixels.foreach_get(values)
    return values.reshape(height,width,4)[:,:,:3].mean(axis=2)

sources = {
 'washi': ROOT/'.research/paper-material-candidates/natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg',
 'crumpled': ROOT/'.research/paper-material-candidates/crumpled-white-paper-2k/crumpled-white-paper_2k_normalgl.jpg',
}
variants = [dict(id=f'washi-z{zoom}-n{int(strength*10):02}',paper='washi',zoom=zoom,strength=strength)
            for zoom in (2,4,6) for strength in (.9,1.8,2.7)]
variants.append(dict(id='crumpled',paper='crumpled',zoom=1,strength=.6))
standard = dict(id='washi-standard',paper='washi',zoom=1,strength=.6)
middle = [dict(id=f'washi-mid{i}',paper='washi',zoom=zoom,strength=strength)
          for i,(zoom,strength) in enumerate([(1.17,.65),(1.33,.70),(1.5,.75),(1.67,.80),(1.83,.85)],1)]
variants = middle if args.middle_only else [standard] if args.standard_only else variants + [standard] + middle
for name,path in sources.items():
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = 'Non-Color'
    image.pack()
    sources[name] = image

saved = bpy.data.images.new('纸纹光照因子 · 0.5代表1倍',width,height,alpha=False,float_buffer=False)
saved.colorspace_settings.name = 'Non-Color'
saved.file_format = 'PNG'
report = []
for mode in ('sun','soft'):
    light.energy = 3.5 if mode == 'sun' else .65
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .12 if mode == 'sun' else .55
    source.image = sources['washi']
    normal.inputs['Strength'].default_value = 0
    baseline = float(np.median(bake()))
    assert baseline > .01, baseline
    for item in variants:
        source.image = sources[item['paper']]
        normal.inputs['Strength'].default_value = item['strength']
        coverage = .09 if item['paper']=='washi' else .21
        scale = np.array([.21/coverage,.294/coverage*source.image.size[0]/source.image.size[1],1.])
        mapping.inputs[1].default_value = tuple(scale/item['zoom'])
        mapping.inputs[2].default_value = tuple(scale*(1-1/item['zoom'])/2)
        shaded = bake()
        ratio = np.clip(shaded/baseline,.2,1.8)
        pixels = np.ones((height,width,4),dtype=np.float32)
        pixels[:,:,:3] = ratio[:,:,None]*.5
        saved.pixels.foreach_set(pixels.ravel())
        saved.filepath_raw = str(OUT/f'{item["id"]}-{mode}.png')
        saved.save()
        report.append(dict(**item,mode=mode,mean=float(ratio.mean()),stdev=float(ratio.std()),
                           clipped_fraction=float(np.mean((ratio<=.2)|(ratio>=1.8))),baseline=baseline))
        print('PAPER BAKE:',item['id'],mode,'std',round(float(ratio.std()),4),flush=True)
assert min(r['stdev'] for r in report)>0.001, 'Normal relief missing from bake'
if args.standard_only or args.middle_only:
    previous = json.loads((OUT/'bake-report.json').read_text(encoding='utf8'))
    regenerated = {(r['id'],r['mode']) for r in report}
    report = [r for r in previous['variants'] if (r['id'],r['mode']) not in regenerated] + report
(OUT/'bake-report.json').write_text(json.dumps(dict(engine='Blender Cycles DIFFUSE bake',blender=bpy.app.version_string,
    width=width,height=height,encoding='linear factor / 2, Non-Color, white=0.5',
    source_hashes={k:hashlib.sha256(Path(im.filepath).read_bytes()).hexdigest() for k,im in sources.items()},
    note='Micro-lighting only. Sheet geometry, text, desktop lighting and room shadows are not baked into these maps.',
    variants=report),ensure_ascii=False,indent=2),encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/('selected-paper-middle-baking.blend' if args.middle_only else 'selected-paper-standard-baking.blend' if args.standard_only else 'selected-paper-baking.blend')))
print('ALL PAPER BAKES COMPLETE',flush=True)
