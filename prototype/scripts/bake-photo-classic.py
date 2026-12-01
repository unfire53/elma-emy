"""Solve coupled thin-card motion offline and bake evaluated Blender meshes.

The air model and contact solver live in photo_fall_dynamics.py. Blender only
records the computed poses and a small pressure-driven bow, not authored sway.
"""
import bpy
import json
import struct
import sys
from pathlib import Path
from mathutils import Quaternion
from math import pi

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from photo_fall_dynamics import simulate, WIDTH, MU1, MU2, SPEED
from photo_fall_classic_special import simulate as simulate_special

OUT = ROOT / 'public' / 'assets' / 'photos-study'
REVIEW = ROOT / 'test-results' / 'photos-study' / 'classic'
OUT.mkdir(parents=True, exist_ok=True)
REVIEW.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.fps = 60
scene.unit_settings.system = 'METRIC'
NX, NY, RATIO = 12, 8, 1750 / 2480
verts = [((x / NX - .5) * WIDTH, (.5 - y / NY) * WIDTH * RATIO, 0)
         for y in range(NY + 1) for x in range(NX + 1)]
faces = []
for y in range(NY):
    for x in range(NX):
        a = y * (NX + 1) + x
        faces.append((a, a + NX + 1, a + NX + 2, a + 1))

floats, clips, traces = [], [], []
configs = [(1.1, .26, .02, 0), (1.08, -.36, .02, .02), (1.12, .20, -.025, -.03),
           (.94, .38, 0, .03), (1.04, -.5, .015, -.02), (1.17, .15, -.03, .04)]
for variant, config in enumerate(configs):
    frames, hit = simulate(*config)
    end = frames[-1]
    # Once the contact solver sleeps, remove its subpixel residual tilt and
    # append a short stationary tail. No prescribed landing-angle animation.
    for i in range(12):
        frames.append({**end, 'time': end['time'] + (i + 1) / 60, 'theta': 0,
                       'z': 0, 'vx': 0, 'vz': 0, 'omega': 0, 'bend': 0})
    mesh = bpy.data.meshes.new(f'Simulated photo mesh {variant}')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    card = bpy.data.objects.new(f'Simulated photo {variant + 1}', mesh)
    scene.collection.objects.link(card)
    card.rotation_mode = 'QUATERNION'
    card.shape_key_add(name='Basis')
    bow = card.shape_key_add(name='Pressure response')
    for i, (x, y, _) in enumerate(verts):
        u = x / WIDTH
        bow.data[i].co.z = .0012 * max(0, 1 - 4 * u * u)
    for index, f in enumerate(frames):
        card.location = (f['x'], 0, f['z'])
        card.rotation_quaternion = Quaternion((0, 1, 0), -f['theta'])
        bow.value = max(0, min(1, f['bend'] / .0012))
        card.keyframe_insert(data_path='location', frame=index + 1)
        card.keyframe_insert(data_path='rotation_quaternion', frame=index + 1)
        bow.keyframe_insert(data_path='value', frame=index + 1)
    for owner in (card, mesh.shape_keys):
        for layer in owner.animation_data.action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for point in curve.keyframe_points:
                            point.interpolation = 'LINEAR'
    clip = {'name': (f'coupled-{variant + 1}' if variant < 3 else ['soft-glide','long-glide','quiet-descent'][variant-3]), 'duration': (len(frames) - 1) / 60,
            'frames': len(frames), 'offset': len(floats), 'contactTime': hit,
            'initialHeight': frames[0]['z'] / WIDTH}
    clips.append(clip)
    for index, f in enumerate(frames):
        scene.frame_set(index + 1)
        evaluated = card.evaluated_get(bpy.context.evaluated_depsgraph_get())
        evaluated_mesh = evaluated.to_mesh()
        q = card.rotation_quaternion
        # The elastic bow is decorative and millimetric; prevent its clipping
        # between rigid-body samples without changing the horizontal root path.
        min_z = min((q @ vertex.co).z for vertex in evaluated_mesh.vertices)
        root_z = max(card.location.z, -min_z)
        floats.extend([card.location.x / WIDTH, 0, root_z / WIDTH, q.x, q.y, q.z, q.w])
        for vertex in evaluated_mesh.vertices:
            floats.extend([vertex.co.x / WIDTH, vertex.co.y / (WIDTH * RATIO), vertex.co.z / WIDTH])
        evaluated.to_mesh_clear()
    traces.append({'clip': clip['name'], 'states': frames})
    print(f"{clip['name']}: {clip['duration']:.2f}s, contact {hit:.2f}s")

# Special variants use the old visual gravity scale, calibrated angular response,
# and the same photo size. They do not alter any of the six existing clips.
specials=[
 ('front-sway-short',dict(axis=pi/2,angular_scale=60,mu1=8,mu2=.5,tilt=.8,spin=0)),
 ('front-sway-partial',dict(axis=pi/2,angular_scale=100,mu1=10,mu2=.5,tilt=.8,spin=0)),
 ('steep-glide',dict(axis=pi/2,angular_scale=60,mu1=3,mu2=.5,tilt=1.1,spin=0)),
 ('turn-over',dict(axis=pi/2,angular_scale=60,mu1=8,mu2=.5,tilt=.3,spin=0,turn_impulse=22,horizontal_drag=24)),
]
for name,config in specials:
    frames,hit=simulate_special(**config)
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    card=bpy.data.objects.new(name,mesh);scene.collection.objects.link(card);card.rotation_mode='QUATERNION'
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
    clip={'name':name,'duration':(len(frames)-1)/60,'frames':len(frames),'offset':len(floats),'contactTime':hit,'initialHeight':frames[0]['position'][2]/WIDTH,'parameters':config}
    clips.append(clip)
    for i,f in enumerate(frames):
        scene.frame_set(i+1);evaluated=card.evaluated_get(bpy.context.evaluated_depsgraph_get());evaluated_mesh=evaluated.to_mesh();q=card.rotation_quaternion
        root_z=max(card.location.z,-min((q@v.co).z for v in evaluated_mesh.vertices))
        floats.extend([card.location.x/WIDTH,card.location.y/WIDTH,root_z/WIDTH,q.x,q.y,q.z,q.w])
        for v in evaluated_mesh.vertices:floats.extend([v.co.x/WIDTH,v.co.y/(WIDTH*RATIO),v.co.z/WIDTH])
        evaluated.to_mesh_clear()
    traces.append({'clip':name,'states':frames});print(name,clip['duration'],hit)

payload = struct.pack('<' + 'f' * len(floats), *floats)
original = (OUT / 'fall-motion.bin').read_bytes()
assert payload[:len(original)] == original, 'Original clips must remain byte-identical'
previous=(OUT/'fall-classic.bin').read_bytes()
first_six_bytes=(clips[5]['offset']+clips[5]['frames']*(7+len(verts)*3))*4
assert payload[:first_six_bytes]==previous[:first_six_bytes], 'All previous six clips must remain unchanged'
(OUT / 'fall-classic.bin').write_bytes(payload)
metadata = {'version': 3, 'generator': 'Offline APW thin-card ODE + contact impulses, evaluated in Blender',
            'fps': 60, 'referenceWidth': WIDTH, 'segments': [NX, NY], 'vertexCount': len(verts),
            'stride': 7 + len(verts) * 3, 'clips': clips,
            'model': {'source': 'https://doi.org/10.1017/S0022112005005847',
                      'mu1': MU1, 'mu2': MU2, 'velocityScale': SPEED,
                      'limitations': 'Calibrated quasi-2D model, not measured stock or full 3D CFD.'}}
(OUT / 'fall-classic.json').write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
(REVIEW / 'dynamics-classic.json').write_text(json.dumps(traces), encoding='utf-8')
scene.frame_end = max(c['frames'] for c in clips)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(REVIEW / 'photo-fall-simulated.blend'))
print(f'Baked {len(clips)} clips, {len(verts)} vertices, {len(payload):,} bytes.')
