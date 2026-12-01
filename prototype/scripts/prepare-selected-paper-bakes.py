"""Package genuine Cycles paper-lighting bakes as lossless data textures."""
from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / '.research/selected-paper-bakes'
OUT = ROOT / 'prototype/public/assets/study/baked-paper'
OUT.mkdir(parents=True,exist_ok=True)
report = json.loads((SOURCE/'bake-report.json').read_text(encoding='utf8'))
assert len(report['variants']) == 32
for variant in report['variants']:
    name = f'{variant["id"]}-{variant["mode"]}'
    if (OUT/(name+'.webp')).exists() and (OUT/(name+'.webp')).stat().st_mtime >= (SOURCE/(name+'.png')).stat().st_mtime:
        continue
    with Image.open(SOURCE/(name+'.png')) as image:
        assert image.size == (report['width'],report['height'])
        image.convert('RGB').save(OUT/(name+'.webp'),lossless=True,method=6)
(OUT/'provenance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print('Packaged 32 pre-baked maps. Runtime loads only the selected variant and its two light states.')
