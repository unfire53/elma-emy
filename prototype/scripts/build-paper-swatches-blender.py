"""Build a packed Blender scene containing seven separate paper swatches.

Run with Blender 4.5 LTS: blender -b --python this_file.py -- [--draft]
Frames 1/2: matched white paper, left/right light. Frame 3: original base colours.
Texture heights are not measured, so no uncalibrated displacement is applied.
"""
from pathlib import Path
import argparse
import json
import math
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / '.research/paper-material-candidates'
parser = argparse.ArgumentParser()
parser.add_argument('--draft', action='store_true')
parser.add_argument('--boost-selected', action='store_true', help='Three selected papers: 3x normal strength and 4x texture size.')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
OUT = ROOT / ('previews/blender-paper-swatches-boosted' if args.boost_selected else 'previews/blender-paper-swatches')
OUT.mkdir(parents=True, exist_ok=True)
BOOSTED = {'white-textured', 'grey-recycled', 'paper002'} if args.boost_selected else set()
manifest = json.loads((ROOT / 'prototype/public/paper-normal-candidates/materials.json').read_text(encoding='utf8'))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = '七种纸材 · 光影小样'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'MILLIMETERS'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24 if args.draft else 96
scene.cycles.use_denoising = True
scene.cycles.adaptive_threshold = .02
scene.render.resolution_x = 1200 if args.draft else 2400
scene.render.resolution_y = 850 if args.draft else 1700
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = .8
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new('中性环境填光')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.72, .78, .83, 1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .14

try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    active = []
    for device in prefs.devices:
        device.use = device.type == 'OPTIX'
        if device.use:
            active.append(device.name)
    if active:
        scene.cycles.device = 'GPU'
    print('RENDER DEVICES:', active or ['CPU'], flush=True)
except Exception as exc:
    print('GPU unavailable; using CPU:', exc, flush=True)

def collection(name):
    result = bpy.data.collections.new(name)
    scene.collection.children.link(result)
    return result

papers = collection('01 · 七张独立纸片')
labels = collection('02 · 纸材名称')
studio = collection('03 · 桌面、相机与灯光')
controls = collection('00 · 控制（选中查看自定义属性）')

def move_to(obj, destination):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    destination.objects.link(obj)
    return obj

ctrl = bpy.data.objects.new('纸材控制 · normal_strength / source_colour', None)
controls.objects.link(ctrl)
ctrl.empty_display_type = 'PLAIN_AXES'
ctrl.empty_display_size = .025
ctrl.location = (-.31, .23, 0)
ctrl['normal_strength'] = .6
ctrl['source_colour'] = 0.
ctrl.id_properties_ui('normal_strength').update(min=0., max=2., description='所有纸片共用的法线强度；默认0.6，未经过实物测量。')
ctrl.id_properties_ui('source_colour').update(min=0., max=1., description='0=统一纸白；1=素材原底色（可能含固定光影）。帧1/2为0，帧3为1。')

def drive(socket, prop, multiplier=1.):
    driver = socket.driver_add('default_value').driver
    variable = driver.variables.new()
    variable.name = 'setting'
    variable.targets[0].id = ctrl
    variable.targets[0].data_path = f'["{prop}"]'
    driver.expression = f'setting * {multiplier}'

def simple_material(name, color, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    return material

desk_material = simple_material('桌面 · 中性蓝灰', (.145, .185, .185), .88)
ink_material = simple_material('标题与纸材名', (.025, .035, .035), 1)
sub_material = simple_material('来源标注', (.06, .08, .08), 1)
edge_material = simple_material('纸芯 · 无纹理薄边', (.80, .79, .75), .9)

def texture(nodes, path, label, x, y, color=False):
    image = bpy.data.images.load(str(path), check_existing=True)
    image.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    image.pack()
    node = nodes.new('ShaderNodeTexImage')
    node.image = image
    node.label = label
    node.location = (x,y)
    node.extension = 'REPEAT'
    return node

def paper_material(item):
    boosted = item['id'] in BOOSTED
    normal_multiplier = 3. if boosted else 1.
    texture_zoom = 4. if boosted else 1.
    normal_path = SOURCES / item['source']
    if item['id'] == 'watercolor':
        color_path = normal_path.with_name('Watercolor_Paper_001_COLOR.jpg')
        rough_path = normal_path.with_name('Watercolor_Paper_001_ROUGH.jpg')
    else:
        color_path = normal_path.with_name(normal_path.name.replace('normalgl', 'color'))
        rough_path = normal_path.with_name(normal_path.name.replace('normalgl', 'roughness'))
    mat = bpy.data.materials.new(item['name'])
    mat.use_nodes = True
    mat['source_url'] = item['url']
    mat['normal_sha256'] = item['sha256']
    mat['license'] = 'CC0'
    mat['normal_strength_is_estimate'] = True
    mat['normal_strength_multiplier'] = normal_multiplier
    mat['texture_zoom'] = texture_zoom
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    output.location = (760,100)
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.location = (450,100)
    bsdf.inputs['IOR'].default_value = 1.46
    bsdf.inputs['Specular IOR Level'].default_value = .25
    bsdf.inputs['Roughness'].default_value = .85
    links.new(bsdf.outputs['BSDF'], output.inputs['Surface'])
    uv = nodes.new('ShaderNodeTexCoord')
    uv.location = (-1150,0)
    mapping = nodes.new('ShaderNodeVectorMath')
    mapping.operation = 'MULTIPLY_ADD'
    mapping.label = '保留纹理长宽比（覆盖尺寸为小样设定，非实测）'
    mapping.location = (-950,0)
    # A 90 x 125 mm swatch samples one source width, with isotropic image pixels.
    image_probe = bpy.data.images.load(str(normal_path), check_existing=True)
    uv_scale = (1., (125/90) * image_probe.size[0]/image_probe.size[1], 1.)
    mapping.inputs[1].default_value = tuple(s/texture_zoom for s in uv_scale)
    mapping.inputs[2].default_value = tuple(s*(1-1/texture_zoom)/2 for s in uv_scale)
    if boosted:
        mapping.label = '纹理放大 4× · 以原纹理中心取样'
    links.new(uv.outputs['UV'], mapping.inputs[0])
    normal_tex = texture(nodes, normal_path, '原始 OpenGL 法线 / Non-Color', -700,-240)
    color_tex = texture(nodes, color_path, '素材原底色 / sRGB', -700,380, True)
    rough_tex = texture(nodes, rough_path, '原始粗糙度 / Non-Color', -700,70)
    for node in (normal_tex, color_tex, rough_tex):
        links.new(mapping.outputs['Vector'], node.inputs['Vector'])
    normal = nodes.new('ShaderNodeNormalMap')
    normal.space = 'TANGENT'
    normal.uv_map = 'UVMap'
    normal.location = (-100,-240)
    normal.label = '法线强度 3×（1.8）' if boosted else '法线强度：选择控制物体可统一调整'
    drive(normal.inputs['Strength'], 'normal_strength', normal_multiplier)
    links.new(normal_tex.outputs['Color'], normal.inputs['Color'])
    links.new(normal.outputs['Normal'], bsdf.inputs['Normal'])
    mix = nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MIX'
    mix.location = (100,360)
    mix.label = '0 统一纸白 / 1 原素材底色'
    mix.inputs[1].default_value = (.82,.81,.775,1)
    drive(mix.inputs[0], 'source_colour')
    links.new(color_tex.outputs['Color'], mix.inputs[2])
    links.new(mix.outputs[0], bsdf.inputs['Base Color'])
    rough = nodes.new('ShaderNodeMapRange')
    rough.location = (-100,50)
    rough.label = '限定哑光纸范围 0.7—0.95'
    rough.inputs['To Min'].default_value = .7
    rough.inputs['To Max'].default_value = .95
    links.new(rough_tex.outputs['Color'], rough.inputs['Value'])
    links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    return mat

def paper_mesh(item, x, y):
    nx, ny = 32, 44
    width, height = .09, .125
    vertices, faces = [], []
    for j in range(ny+1):
        v = j/ny
        for i in range(nx+1):
            u = i/nx
            # Shared slight cockling and edge lift; identical geometry for comparison.
            cockle = .00010 * (math.sin(u*math.pi*2.1) * math.sin(v*math.pi*1.8))
            corner = .0014*math.exp(-((u-.96)**2/.025 + (v-.95)**2/.035))
            edge = .00055*(abs(2*u-1)**8) * (.35+.65*v)
            vertices.append(((u-.5)*width, (v-.5)*height, .00035+cockle+corner+edge))
    for j in range(ny):
        for i in range(nx):
            a = j*(nx+1)+i
            faces.append((a,a+1,a+nx+2,a+nx+1))
    mesh = bpy.data.meshes.new(item['id']+' · 90×125mm 纸片')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    uv = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        poly.use_smooth = True
        for index in poly.loop_indices:
            vertex = mesh.loops[index].vertex_index
            uv.data[index].uv = ((vertex % (nx+1))/nx, (vertex // (nx+1))/ny)
    obj = bpy.data.objects.new(item['name'], mesh)
    papers.objects.link(obj)
    obj.location = (x,y,0)
    obj.data.materials.append(paper_material(item))
    obj.data.materials.append(edge_material)
    solidify = obj.modifiers.new('纸厚 0.22 mm', 'SOLIDIFY')
    solidify.thickness = .00022
    solidify.offset = -1
    solidify.material_offset = 1
    solidify.material_offset_rim = 1
    obj['source_url'] = item['url']
    obj['sample_dimensions_mm'] = '90 × 125 × 0.22'
    obj['note'] = '纹理覆盖范围、厚度、翘曲均为展示设定，不是来源实物测量。'
    return obj

font = bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
font.pack()

def text(name, body, x, y, size, material=ink_material):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = body
    curve.font = font
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    obj = bpy.data.objects.new(name, curve)
    labels.objects.link(obj)
    obj.location = (x,y,.00025)
    # These are printed desk labels; their cast shadows would look like double text.
    obj.visible_shadow = False
    obj.data.materials.append(material)
    return obj

positions = [(-.18,.105),(-.06,.105),(.06,.105),(.18,.105),(-.12,-.095),(0,-.095),(.12,-.095)]
short_names = ['揉皱白纸','白色纹理纸','灰色再生纸','本色和纸','水彩纸','手工棉纸','桑皮纸']
source_names = ['Paper003','Paper001','Paper002 · 与和纸同法线','Paper002 · 与再生纸同法线','3DTextures.me','Meshy AI','Meshy AI']
for item, (x,y), title, subtitle in zip(manifest, positions, short_names, source_names):
    paper_mesh(item,x,y)
    text(title,title,x,y-.077,.007)
    if item['id'] in BOOSTED:
        subtitle = '法线 ×3 · 纹理尺寸 ×4'
    text(title+'来源',subtitle,x,y-.090,.0036,sub_material)

text('场景标题','纸材 · 三种纹理增强对比' if args.boost_selected else '纸材 · 七种光影小样',0,.225,.015)
text('场景说明','90 × 125 mm   /   同一侧光   /   帧 1 左光 · 帧 2 右光 · 帧 3 原纸色',0,.201,.0048,sub_material)
text('场景脚注','白色纹理纸、灰色再生纸、本色和纸：法线强度 ×3、纹理尺寸 ×4。' if args.boost_selected else '默认统一纸白。法线改变表面受光；纸厚与翘边由独立几何呈现。',0,-.23,.0048,sub_material)

bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.0001))
desk = move_to(bpy.context.object, studio)
desk.name = '承接真实阴影的哑光桌面'
desk.data.materials.append(desk_material)

def aim(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()

camera_data = bpy.data.cameras.new('总览 · 正交')
camera = bpy.data.objects.new('相机 · 七种纸片总览', camera_data)
studio.objects.link(camera)
camera.location = (0,-.52,.85)
aim(camera,(0,-.008,0))
camera_data.type = 'ORTHO'
camera_data.ortho_scale = .62
camera_data.lens = 55
scene.camera = camera

detail_data = bpy.data.cameras.new('近看 · 纹理与薄边')
detail = bpy.data.objects.new('相机 · 水彩纸与棉纸近看', detail_data)
studio.objects.link(detail)
detail.location = (-.055,-.27,.23)
aim(detail,(-.055,-.095,.001))
detail_data.type = 'ORTHO'
detail_data.ortho_scale = .245
if args.boost_selected:
    detail.name = '相机 · 白色纹理纸与再生纸近看'
    detail.location = (0,-.07,.23)
    aim(detail,(0,.105,.001))

key_data = bpy.data.lights.new('均匀斜侧光 · 可移动比较', 'SUN')
key = bpy.data.objects.new('主灯 · 左右比较', key_data)
studio.objects.link(key)
key_data.energy = 3.5
key_data.color = (1.,.97,.93)
key_data.angle = .055
scene.frame_start = 1
scene.frame_end = 3
for frame, x, source_colour, title in [(1,-.40,0.,'统一纸白 · 左侧光'),(2,.40,0.,'统一纸白 · 右侧光'),(3,-.40,1.,'素材原底色 · 左侧光')]:
    key.location = (x,-.06,.19)
    aim(key,(0,0,0))
    key.keyframe_insert('location',frame=frame)
    key.keyframe_insert('rotation_euler',frame=frame)
    ctrl['source_colour'] = source_colour
    ctrl.keyframe_insert(data_path='["source_colour"]',frame=frame)
    scene.timeline_markers.new(title,frame=frame)

readme = bpy.data.texts.new('请先看 · 小样说明')
readme.write('''七种纸材光影小样 / Blender 4.5 LTS

所有图片和中文字体已打包到 .blend，打开无需外部纹理。
帧1：统一纸白、左侧灯；帧2：同一纸白、右侧灯；帧3：原素材底色、左侧灯。
按小键盘0进入总览相机；切换相机可近看水彩纸与棉纸。
选择“纸材控制”物体，在自定义属性中调 normal_strength，默认0.6。
七张纸各90×125mm，厚0.22mm，几何翘曲相同。纸片为独立网格和独立材质。
全部使用下载包原始法线和粗糙度；法线/粗糙度按Non-Color读取，底色按sRGB读取。
UV按图片比例保持纹理不拉伸；覆盖尺寸是展示设定，尚未按实物测量校准。
粗糙度映射到0.70—0.95。默认统一白色，原底色模式可能保留素材原有固定明暗。
法线不会改变轮廓；没有把未经测量的高度图直接当作真实位移。
灰色再生纸和本色和纸的法线文件完全相同，来自ambientCG Paper002。
棉纸与桑皮纸为Meshy AI生成；ambientCG Paper001/002/003为近似制作。
来源、CC0许可与纹理SHA-256见“纸材来源清单”文本块以及各材质自定义属性。
''')
bpy.data.texts.new('纸材来源清单').write(json.dumps(manifest,ensure_ascii=False,indent=2))
if args.boost_selected:
    readme.write('\n本文件为增强对比版：白色纹理纸、灰色再生纸、本色和纸的法线强度为1.8（原版0.6的3倍），纹理尺寸放大4倍，其余四种及灯光、相机、几何均沿用原版。近景相机改为白色纹理纸和灰色再生纸。\n')

# Make the saved file pleasant to open, without running any startup Python.
scene.frame_set(1)
bpy.context.view_layer.update()
for obj in bpy.context.selected_objects:
    obj.select_set(False)
ctrl.select_set(True)
bpy.context.view_layer.objects.active = ctrl
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.shading.type = 'MATERIAL'
            area.spaces.active.shading.use_scene_lights = True
            area.spaces.active.shading.use_scene_world = True

assert len(papers.objects) == 7
assert all(obj.type == 'MESH' and len(obj.modifiers) == 1 for obj in papers.objects)
assert all(image.packed_file for image in bpy.data.images if image.source == 'FILE')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'paper-swatches.blend'))

renders = [(1,'draft-left.png')] if args.draft else [(1,'paper-swatches-left.png'),(2,'paper-swatches-right.png'),(3,'paper-swatches-original-colour.png')]
for frame, filename in renders:
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    scene.render.filepath = str(OUT/filename)
    bpy.ops.render.render(write_still=True)
if not args.draft:
    scene.frame_set(1)
    scene.camera = detail
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 1200
    scene.render.filepath = str(OUT/'paper-swatches-closeup.png')
    bpy.ops.render.render(write_still=True)
    scene.camera = camera
    scene.render.resolution_x = 2400
    scene.render.resolution_y = 1700
scene.frame_set(1)
scene.render.filepath = str(OUT/'paper-swatches-left.png')
scene.render.use_file_extension = True
scene.render.fps = 1
scene['paper_sample_count'] = 7
scene['packed_textures'] = True
scene['render_note'] = 'Normals, thickness and curvature are visual test settings, not measured paper geometry.'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'paper-swatches.blend'))
report = dict(blender=bpy.app.version_string, samples=len(papers.objects),
              packed_images=len([im for im in bpy.data.images if im.packed_file]),
              frames={1:'matched white / left',2:'matched white / right',3:'source colour / left'},
              normal_strength=ctrl['normal_strength'], sheet_mm=[90,125,.22],
              boosted_ids=sorted(BOOSTED), selected_normal_strength=1.8 if BOOSTED else None,
              selected_texture_zoom=4 if BOOSTED else None,
              normal_only_relief=True, rendered=[filename for _,filename in renders] + ([] if args.draft else ['paper-swatches-closeup.png']))
(OUT/'scene-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print('PAPER SWATCHES COMPLETE:', OUT, flush=True)
