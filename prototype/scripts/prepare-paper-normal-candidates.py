"""Copy verified candidate data without changing the original normal channels."""
from pathlib import Path
import hashlib
import json
import shutil

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / '.research/paper-material-candidates'
OUT = ROOT / 'prototype/public/paper-normal-candidates'
OUT.mkdir(parents=True, exist_ok=True)
candidates = [
    ('crumpled-white', '揉皱白纸 · 随机褶皱', 'ambientCG Paper003 / Meshy 分发', '近似制作 · 揉皱后展平的纸面',
     'https://www.meshy.ai/zh/textures/paper/crumpled-white-paper',
     'crumpled-white-paper-2k/crumpled-white-paper_2k_normalgl.jpg'),
    ('white-textured', '白色纹理纸 · 细密颗粒', 'ambientCG Paper001 / Meshy 分发', '近似制作 · Paper001 法线',
     'https://www.meshy.ai/zh/textures/paper/white-textured-paper',
     'white-textured-paper-2k/white-textured-paper_2k_normalgl.jpg'),
    ('grey-recycled', '灰色再生纸 · 细密纸浆纹', 'ambientCG Paper002 / Meshy 分发', '近似制作 · 此预览统一为纸白',
     'https://www.meshy.ai/zh/textures/paper/grey-recycled-paper',
     'grey-recycled-paper-2k/grey-recycled-paper_2k_normalgl.jpg'),
    ('paper002', '本色和纸 · 细密纸浆纹', 'ambientCG Paper002 / Meshy 分发', '近似制作 · Meshy 名称：本色和纸',
     'https://www.meshy.ai/zh/textures/paper/natural-washi-paper',
     'natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg'),
    ('watercolor', '水彩纸 · 密集短纹', 'Katsukagi / 3DTextures.me', '作者材质 · 制作方式未核实',
     'https://3dtextures.me/2018/11/09/watercolor-paper-001/',
     'watercolor-paper-001/Watercolor_Paper_001_NORM.jpg'),
    ('cotton', '棉纸 · 零散短纤维', 'Meshy', 'AI 生成材质',
     'https://www.meshy.ai/textures/paper/handmade-cotton-paper',
     'handmade-cotton-paper-2k/handmade-cotton-paper_2k_normalgl.jpg'),
    ('mulberry', '桑皮纸 · 交错长纤维', 'Meshy', 'AI 生成材质',
     'https://www.meshy.ai/textures/paper/mulberry-rice-paper',
     'mulberry-rice-paper-2k/mulberry-rice-paper_2k_normalgl.jpg'),
]
manifest = []
for key, name, author, technique, url, source in candidates:
    path = SOURCE / source
    shutil.copyfile(path, OUT / f'{key}-normal.jpg')
    manifest.append(dict(id=key, name=name, author=author, technique=technique, url=url,
                         normal=f'{key}-normal.jpg', license='CC0',
                         source=source, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
for material in manifest:
    material['sharedNormalWith'] = [other['name'] for other in manifest
                                   if other['id'] != material['id'] and other['sha256'] == material['sha256']]
(OUT / 'materials.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf8')
print(f'Prepared {len(manifest)} samples ({len(set(m["sha256"] for m in manifest))} distinct normal maps): original normal bytes preserved.')
