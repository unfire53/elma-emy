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

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from photo_fall_dynamics import simulate, WIDTH, MU1, MU2, SPEED

OUT = ROOT / 'public' / 'assets' / 'photos-study'
REVIEW = ROOT / 'test-results' / 'photos-study'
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
configs = [(1.1, .26, .02, 0), (1.08, -.36, .02, .02), (1.12, .20, -.025, -.03)]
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
    clip = {'name': f'coupled-{variant + 1}', 'duration': (len(frames) - 1) / 60,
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

payload = struct.pack('<' + 'f' * len(floats), *floats)
(OUT / 'fall-motion.bin').write_bytes(payload)
metadata = {'version': 3, 'generator': 'Offline APW thin-card ODE + contact impulses, evaluated in Blender',
            'fps': 60, 'referenceWidth': WIDTH, 'segments': [NX, NY], 'vertexCount': len(verts),
            'stride': 7 + len(verts) * 3, 'clips': clips,
            'model': {'source': 'https://doi.org/10.1017/S0022112005005847',
                      'mu1': MU1, 'mu2': MU2, 'velocityScale': SPEED,
                      'limitations': 'Calibrated quasi-2D model, not measured stock or full 3D CFD.'}}
(OUT / 'fall-motion.json').write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
(REVIEW / 'dynamics-v3.json').write_text(json.dumps(traces), encoding='utf-8')
scene.frame_end = max(c['frames'] for c in clips)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(REVIEW / 'photo-fall-simulated.blend'))
print(f'Baked {len(clips)} clips, {len(verts)} vertices, {len(payload):,} bytes.')
