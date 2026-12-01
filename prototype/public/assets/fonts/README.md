# Mobile letter handwriting

Current selection (2026-11-29): the mobile letter uses **STKaiti / 华文楷体**
through CSS `local()`, under the alias `Letter Kaiti`. No Windows font binary
is copied into this directory or delivered to phones. Devices without this
installed font use system fallbacks; identical cross-device typography is not
yet provided. The files below are earlier local studies, not the active font.

`letter-pen.woff2` is a locally served derivative of **Yozai Light v0.868**
by LXGW, derived from Y.OzFont. It is used only by the independent mobile
letter study. No font is installed on the computer and no remote font service
is contacted while reading.

- Upstream: https://github.com/lxgw/yozai-font
- Release: https://github.com/lxgw/yozai-font/releases/tag/v0.868
- Source: https://github.com/lxgw/yozai-font/releases/download/v0.868/Yozai-Light.ttf
- Source SHA-256: `0efc843308810c04ec394d8af27d0871ada3a9cc4860a226abde88a1bc67b3bd`
- License and upstream copyright notices: [Yozai-OFL.txt](Yozai-OFL.txt), SIL OFL 1.1.

The derivative's internal family name is **Letter Pen**. It uses the lighter
source weight and narrows the glyph outlines to 84% horizontally while retaining
full height. Advances are 92% of the source width, with the outlines centered.
This gives the mobile sample a slimmer pen silhouette; the DOM uses the actual
new metrics, so selection and wrapping do not depend on CSS transforms.
There are no random per-character rotations, offsets or scaling.

The subset includes current sample text, ASCII, Japanese punctuation and kana:
715 mapped characters, 153,196 bytes. It is an approximation of slender everyday
handwriting, not a recreation of the original writer's personal handwriting.
The earlier `letter-hand.woff2` is the rejected Regular-weight study and is no
longer requested by the page.

To regenerate after editing the sample content, download the source font to
an ignored authoring location (the default is
`test-results/mobile-font-source/Yozai-Light.ttf`), then run from `prototype/`:

```powershell
python scripts/prepare-mobile-letter-font.py --source test-results/mobile-font-source/Yozai-Light.ttf
```

Requires Python `fonttools` and `brotli`. The script checks Chinese glyph
coverage before saving. New formal content must regenerate the subset so
that added characters do not fall back to the device font. `--output` and
`--original-shape` are provided for local authoring comparisons.
