"""Make a small local webfont for the current mobile letter sample.

Usage: python scripts/prepare-mobile-letter-font.py --source path/to/Yozai-Light.ttf
Requires fonttools and brotli. No font is installed system-wide.
"""
import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

project = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source', type=Path, default=project / 'test-results/mobile-font-source/Yozai-Light.ttf')
parser.add_argument('--output', type=Path, default=project / 'public/assets/fonts/letter-pen.woff2')
parser.add_argument('--original-shape', action='store_true', help='Keep the source proportions for authoring comparisons')
args = parser.parse_args()

font = TTFont(args.source)
cmap = font.getBestCmap()
text = ''.join((project / path).read_text(encoding='utf-8') for path in [
    'src/data/readings.ts', 'src/scripts/mobile-study.ts',
])
requested = {ord(char) for char in text if not char.isspace()}
requested.update(range(0x20, 0x7f))
requested.update(range(0x3000, 0x3100))  # Japanese punctuation, hiragana and katakana.
missing = {code for code in requested if code >= 0x3400 and code not in cmap}
if missing:
    raise ValueError('Missing source glyphs: ' + ', '.join(f'U+{code:04X}' for code in sorted(missing)))

options = subset.Options()
options.layout_features = ['*']
options.name_IDs = ['*']
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=requested & cmap.keys())
subsetter.subset(font)
if not args.original_shape:
    # A slim pen silhouette, kept at full height for phone legibility. Adjust
    # glyph outlines and advances together; DOM layout and selection use the
    # real metrics, with no CSS transform or per-character random rotations.
    source_glyphs = font.getGlyphSet()
    outlines = {}
    for name in font.getGlyphOrder():
        advance, bearing = font['hmtx'][name]
        offset = advance * (.92 - .84) / 2
        recording = DecomposingRecordingPen(source_glyphs)
        source_glyphs[name].draw(recording)
        pen = TTGlyphPen(None)
        recording.replay(TransformPen(pen, (.84, 0, 0, 1, offset, 0)))
        outlines[name] = pen.glyph()
        font['hmtx'][name] = (round(advance * .92), round(bearing * .84 + offset))
    for name, glyph in outlines.items():
        font['glyf'][name] = glyph
# A subset is a derivative: use a distinct internal name, keep the copyrights
# and the full upstream OFL alongside it.
names = {1: 'Letter Pen', 2: 'Regular', 3: 'Letter Pen sample subset 0.868',
         4: 'Letter Pen Regular', 6: 'LetterPen-Regular', 16: 'Letter Pen', 17: 'Regular'}
for record in font['name'].names:
    if record.nameID in names:
        record.string = names[record.nameID].encode(record.getEncoding())
font.flavor = 'woff2'
destination = args.output
font.save(destination)
print(f'{destination.name}: {len(font.getBestCmap())} characters, {destination.stat().st_size} bytes')
