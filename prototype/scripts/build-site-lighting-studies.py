"""Build and render the three editable website lighting studies from the packed still life."""
from pathlib import Path
import json
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_light_rig import hide_still_life, set_site_light_rig, use_cycles_gpu
from site_warm_sun import set_warm_sun_rig
from site_sunlit import set_sunlit_rig

ROOT = Path(__file__).resolve().parents[2]
INPUT = ROOT / 'scenes/site-lighting/inputs'
PUBLIC = ROOT / 'prototype/public'

# Same 82 cm desk framing as the site. The two reading layouts project
# their contents through independent cameras on the site, so scale the
# Blender subjects to match their proportions in the composed 1440×960 view.
DESK_HEIGHT = .82 / 1.5
READING_FRACTION = 800 / 960
VIEW_CENTER = .045


def srgb(hex_color):
    def linear(channel):
        return channel / 12.92 if channel <= .04045 else ((channel + .055) / 1.055) ** 2.4
    return tuple(linear(int(hex_color[i:i+2], 16) / 255) for i in (0, 2, 4)) + (1,)


def plain_material(name, color, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = srgb(color)
    shader.inputs['Roughness'].default_value = roughness
    return material


def make_sheet(name, width, height, location, material, edge, thickness, curve):
    # Real edge and local paper bend, with UVs mapped to the printed content.
    nx, ny = 40, 20
    verts = []
    for iy in range(ny + 1):
        for ix in range(nx + 1):
            u, v = ix / nx, iy / ny
            verts.append(((u-.5)*width, (v-.5)*height, curve(u, v)))
    faces = []
    for iy in range(ny):
        for ix in range(nx):
            a = iy*(nx+1)+ix
            faces.append((a, a+1, a+nx+2, a+nx+1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    uv = mesh.uv_layers.new(name='Print coordinates')
    for polygon in mesh.polygons:
        polygon.use_smooth = True
        for index in polygon.loop_indices:
            vertex_index = mesh.loops[index].vertex_index
            uv.data[index].uv = (vertex_index % (nx+1) / nx, vertex_index // (nx+1) / ny)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    mesh.materials.append(material)
    mesh.materials.append(edge)
    solid = obj.modifiers.new('Paper thickness', 'SOLIDIFY')
    solid.thickness = thickness
    solid.material_offset = solid.material_offset_rim = 1
    return obj


def box(name, location, dimensions, material, bevel):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name, obj.dimensions = name, dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    modifier = obj.modifiers.new('Soft edge', 'BEVEL')
    modifier.width, modifier.segments = bevel, 3
    obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return obj


def page_material(template, name, texture, scale):
    mat = template.copy()
    mat.name = name
    mat.node_tree.nodes['Image Texture'].image = bpy.data.images.load(str(INPUT / texture), check_existing=True)
    repeats = mat.node_tree.nodes['Vector Math'].inputs[1]
    repeats.default_value = tuple(value * scale for value in repeats.default_value)
    return mat


def letter_scene(template, edge):
    scale = DESK_HEIGHT * READING_FRACTION / .294
    material = page_material(template, 'Letter | washi and blue ink', 'letter.png', scale)
    make_sheet('Letter | single sheet', .21*scale, .294*scale, (VIEW_CENTER, 0, .00065), material, edge, .00028,
               lambda u,v: .00055 * max(abs(u-.5)*2, abs(v-.5)*2)**9)


def elma_scene(template, edge):
    scale = DESK_HEIGHT * READING_FRACTION / .276
    cover = plain_material('Elma | burgundy book cloth', '57323f', .83)
    leaves = plain_material('Elma | stacked paper edge', 'e5e1d5', .87)
    cover_nodes = cover.node_tree.nodes
    noise = cover_nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 540
    bump = cover_nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .22
    bump.inputs['Distance'].default_value = .00016
    cover.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    cover.node_tree.links.new(bump.outputs['Normal'], cover_nodes['Principled BSDF'].inputs['Normal'])
    for sign, side in [(-1,'left'),(1,'right')]:
        x = VIEW_CENTER + sign*.109*scale
        box(f'Elma | {side} cover', (x,0,.0021), (.226*scale,.276*scale,.004), cover, .0018)
        for layer in range(13):
            z = .0042+layer*.00054
            box(f'Elma | {side} leaf {layer+1}', (x+sign*.002*scale,0,z),
                ((.213-layer*.00019)*scale,(.269-layer*.00018)*scale,.00052), leaves, .00013)
        material = page_material(template, f'Elma | {side} washi and ink', f'elma-{side}.png', scale)
        def curl(u,v):
            inner = u if sign < 0 else 1-u
            return -.0048 * max(0, (inner-.90)/.10)**2 + .0006*(2*v-1)**8
        make_sheet(f'Elma | {side} printed page', .21*scale, .2625*scale, (x,0,.0114), material, edge, .00028, curl)
    box('Elma | central cloth spine', (VIEW_CENTER,0,.0032), (.0075*scale,.273*scale,.006), cover, .0022)


def photo_scene(template, edge):
    photos = json.loads((PUBLIC/'assets/photos-study/manifest.json').read_text(encoding='utf8'))
    # Representative settled spread, with blue sky, shaded streets and light-colored prints.
    poses = [(.30,-.25,-.23,3), (-.25,-.26,.13,4), (.18,.10,-.22,18), (-.32,.27,.13,0),
             (-.25,-.05,.24,2), (.26,.27,-.16,17), (.31,-.02,-.14,7),
             (-.09,-.32,-.17,6), (-.05,.01,-.25,8), (.13,-.02,.18,5)]
    for rank, (x,y,angle,index) in enumerate(poses):
        photo = photos[index]
        mat = template.copy()
        mat.name = f"Photo | {photo['id']} satin print"
        mat.node_tree.nodes['Image Texture'].image = bpy.data.images.load(str(PUBLIC/photo['src'].lstrip('/')), check_existing=True)
        shader = mat.node_tree.nodes['Principled BSDF']
        shader.inputs['Specular IOR Level'].default_value = .20
        shader.inputs['Coat Weight'].default_value = .05
        obj = make_sheet(f"Photo {rank+1:02} | {photo['id']}", .21, .21*photo['height']/photo['width'],
                         (VIEW_CENTER+x*.82,y*DESK_HEIGHT,.00070+rank*.0011), mat, edge, .00026,
                         lambda u,v: .0007*(2*u-1)**6+.00035*(2*v-1)**8)
        obj.rotation_euler.z = angle


def render_study(section, build, warm_sun):
    scene = bpy.context.scene
    use_cycles_gpu(scene)
    hide_still_life(scene)
    if sunlit:
        set_sunlit_rig(scene)
    elif warm_sun:
        set_warm_sun_rig(scene)
    else:
        set_site_light_rig(scene)
    scene.name = f"Site study | {'Sunlit casement' if sunlit else 'Warm sun' if warm_sun else 'Soft window'} | {section}"
    scene.camera = next(obj for obj in scene.objects if obj.name.startswith('02 | Top'))
    scene.render.resolution_x, scene.render.resolution_y = 1440, 960
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.film_transparent = False
    scene.cycles.samples = 56
    letter = next(mat for mat in bpy.data.materials if mat.name.startswith('LETTER |'))
    photo = next(mat for mat in bpy.data.materials if mat.name.startswith('PRINT |'))
    edge = next(mat for mat in bpy.data.materials if mat.name.startswith('PAPER |'))
    bpy.ops.object.select_all(action='DESELECT')
    build(photo if section == 'photos' else letter, edge)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_perspective = 'CAMERA'
    bpy.ops.file.pack_all()
    scene.render.filepath = f'//renders/{section}.png'
    output = ROOT / ('scenes/site-lighting-sunlit' if sunlit else 'scenes/site-lighting-warm' if warm_sun else 'scenes/site-lighting')
    (output / 'renders').mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output / f'{section}.blend'))
    bpy.ops.render.render(write_still=True)


source = Path(bpy.data.filepath)
assert source.name == 'unified-daylight-washi-stock.blend'
studies = {'photos': photo_scene, 'letters': letter_scene, 'elma': elma_scene}
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
warm_sun = '--warm-sun' in args
sunlit = '--sunlit' in args
sections = [arg for arg in args if arg not in ('--warm-sun', '--sunlit')]
if len(sections) != 1 or sections[0] not in studies:
    raise SystemExit('Choose photos, letters, or elma after --, optionally with --warm-sun or --sunlit')
section = sections[0]
render_study(section, studies[section], warm_sun)
