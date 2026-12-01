"""Bake four motion shapes without overwriting the v3 reference."""
import bpy
import json
import struct
import sys
from math import pi
from pathlib import Path
from mathutils import Quaternion

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from photo_fall_candidate import simulate,WIDTH,RATIO,SPEED,MU1,MU2,GRAVITY
OUT=ROOT/'public/assets/photos-study'
REVIEW=ROOT/'test-results/photos-study/candidate'
OUT.mkdir(parents=True,exist_ok=True);REVIEW.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.render.fps=60;scene.unit_settings.system='METRIC'
NX,NY=12,8
verts=[((x/NX-.5)*WIDTH,(.5-y/NY)*WIDTH*RATIO,0) for y in range(NY+1) for x in range(NX+1)]
faces=[]
for y in range(NY):
 for x in range(NX):
  a=y*(NX+1)+x;faces.append((a,a+NX+1,a+NX+2,a+1))
floats=[];clips=[];traces=[]
configs=[('sideways',{}),('front-back',{'axis':pi/2}),('diagonal',{'axis':pi/4}),
         ('flip',{'axis':pi/2,'inertia':1.5,'mu1':.3,'mu2':.3})]
for name,config in configs:
 frames,hit=simulate(**config)
 mesh=bpy.data.meshes.new('Candidate photo mesh');mesh.from_pydata(verts,[],faces);mesh.update()
 card=bpy.data.objects.new('Candidate weak 3D photo',mesh);scene.collection.objects.link(card);card.rotation_mode='QUATERNION'
 card.shape_key_add(name='Basis');bow=card.shape_key_add(name='Pressure response')
 for i,(x,y,_) in enumerate(verts):bow.data[i].co.z=.0012*max(0,1-4*(x/WIDTH)**2)
 for i,f in enumerate(frames):
  card.location=f['position'];card.rotation_quaternion=Quaternion(f['quaternion']);bow.value=max(0,min(1,f['bend']/.0012))
  card.keyframe_insert(data_path='location',frame=i+1);card.keyframe_insert(data_path='rotation_quaternion',frame=i+1);bow.keyframe_insert(data_path='value',frame=i+1)
 for owner in (card,mesh.shape_keys):
  for layer in owner.animation_data.action.layers:
   for strip in layer.strips:
    for bag in strip.channelbags:
     for curve in bag.fcurves:
      for point in curve.keyframe_points:point.interpolation='LINEAR'
 offset=len(floats)
 for i,f in enumerate(frames):
  scene.frame_set(i+1)
  evaluated=card.evaluated_get(bpy.context.evaluated_depsgraph_get());evaluated_mesh=evaluated.to_mesh();q=card.rotation_quaternion
  min_z=min((q@v.co).z for v in evaluated_mesh.vertices)
  root_z=max(card.location.z,-min_z)
  floats.extend([card.location.x/WIDTH,card.location.y/WIDTH,root_z/WIDTH,q.x,q.y,q.z,q.w])
  for v in evaluated_mesh.vertices:floats.extend([v.co.x/WIDTH,v.co.y/(WIDTH*RATIO),v.co.z/WIDTH])
  evaluated.to_mesh_clear()
 clip={'name':name,'parameters':config,'duration':(len(frames)-1)/60,'frames':len(frames),'offset':offset,'contactTime':hit,'initialHeight':frames[0]['position'][2]/WIDTH}
 clips.append(clip);traces.append({'clip':clip,'states':frames})
meta={'version':3,'generator':'APW directional glide and tumble + weak cross-flow + four-corner contact, evaluated in Blender','fps':60,'referenceWidth':WIDTH,'segments':[NX,NY],'vertexCount':len(verts),'stride':7+len(verts)*3,'clips':clips,'model':{'mu1':MU1,'mu2':MU2,'velocityScale':SPEED,'gravity':GRAVITY,'limitations':'Reduced aerodynamic model, not full CFD or measured photographic stock. Fixed preset landing positions. Flat table contact; no inter-photo collisions.'}}
payload=struct.pack('<'+'f'*len(floats),*floats)
(OUT/'fall-candidate.bin').write_bytes(payload);(OUT/'fall-candidate.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
(REVIEW/'dynamics.json').write_text(json.dumps(traces,indent=2),encoding='utf-8')
scene.frame_end=max(c['frames'] for c in clips);scene.frame_set(1);bpy.ops.wm.save_as_mainfile(filepath=str(REVIEW/'photo-candidate.blend'))
print(json.dumps({'clips':clips,'bytes':len(payload)}))
