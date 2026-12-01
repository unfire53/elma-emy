"""Two approximate material routes: reference shape-from-shading and Meshy PBR.

Numerical material-channel authoring, not a claim of recovered physical geometry.
The reference route integrates a regularized directional slope estimate, rather
than interpreting each bright pixel as a high point. Both routes strip fixed
fine-scale shading from their base colour so it is not applied twice at runtime.
"""
from pathlib import Path
import hashlib
import json
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "prototype/public/assets/study/relight-routes"
OUT.mkdir(parents=True, exist_ok=True)
REFERENCE = ROOT / "materials/writing-paper-reference-v2/blank-paper.png"
MESHY = ROOT / ".research/paper-material-candidates/meshy-rough-watercolor-paper-2k"
BASE = np.array([250., 248., 241.])


def load(path, size):
    return np.asarray(Image.open(path).convert("RGB").resize(size, Image.Resampling.LANCZOS), dtype=np.float64)


def save(name, values, gray=False):
    pixels = np.clip(np.rint(values), 0, 255).astype(np.uint8)
    image = Image.fromarray(pixels)
    image.save(OUT / name, lossless=True, method=6)


def normal_from_height(height, coverage):
    dy, dx = np.gradient(height, coverage[1] / height.shape[0], coverage[0] / height.shape[1])
    # These assets use the reading geometry's TOP-origin UVs, so map +V points
    # down the source image. All channels use flipY=false at runtime.
    normals = np.stack([-dx, -dy, np.ones_like(dx)], axis=-1)
    normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
    return normals, float(np.sqrt(np.mean(dx * dx + dy * dy)))


rgb = load(REFERENCE, (1024, 1434))
srgb = rgb / 255.
linear = np.where(srgb <= .04045, srgb / 12.92, ((srgb + .055) / 1.055) ** 2.4)
gray = linear @ np.array([.2126, .7152, .0722])
illumination = gaussian_filter(gray, 32, mode="reflect")
light = np.array([-.65, -.50, .57])
light /= np.linalg.norm(light)
residual = (gray / np.maximum(illumination, .05) - 1.) * light[2]
padding = 64
padded = np.pad(residual, padding, mode="reflect")
ky = 2 * np.pi * np.fft.fftfreq(padded.shape[0], d=.294 / gray.shape[0])[:, None]
kx = 2 * np.pi * np.fft.fftfreq(padded.shape[1], d=.21 / gray.shape[1])[None, :]
direction = light[0] * kx + light[1] * ky
denominator = direction ** 2 + .15 * (kx ** 2 + ky ** 2)
height_fft = 1j * direction * np.fft.fft2(padded) / np.maximum(denominator, 1e-12)
estimated = np.fft.ifft2(height_fft).real[padding:-padding, padding:-padding]
estimated = gaussian_filter(estimated, .45) - gaussian_filter(estimated, 48)
span = np.percentile(estimated, 99) - np.percentile(estimated, 1)
estimated *= .00016 / max(span, 1e-12)
normal, rms = normal_from_height(estimated, (.21, .294))
save("estimated-normal.webp", (normal * .5 + .5) * 255)
low, high = np.percentile(estimated, [1, 99])
save("estimated-height.png", (estimated - low) / (high - low) * 255, True)
# Keep only very weak broad reflectance variation, removing directional fine
# shading rather than multiplying the original shaded reference over new light.
reflectance = gaussian_filter(rgb, (8, 8, 0))
reflectance = BASE + (reflectance - reflectance.mean(axis=(0, 1))) * .12
save("estimated-color.webp", reflectance)
roughness = np.clip(.74 + .018 * estimated / max(estimated.std(), 1e-12), .65, .84)
save("estimated-roughness.webp", roughness * 255, True)

meshy_normal_path = MESHY / "rough-watercolor-paper_2k_normalgl.jpg"
meshy_n = load(meshy_normal_path, (1024, 1024)) / 127.5 - 1
# Remove a global tilt from the generated normal field and convert standard
# OpenGL image orientation to this reader's top-origin UV convention.
sx = meshy_n[..., 0] / np.maximum(meshy_n[..., 2], .2)
sy = -meshy_n[..., 1] / np.maximum(meshy_n[..., 2], .2)
sx = np.clip(sx - sx.mean(), -4, 4)
sy = np.clip(sy - sy.mean(), -4, 4)
meshy_n = np.stack([sx, sy, np.ones_like(sx)], axis=-1)
meshy_n /= np.linalg.norm(meshy_n, axis=-1, keepdims=True)
save("meshy-normal.webp", (meshy_n * .5 + .5) * 255)
meshy_rgb = load(MESHY / "rough-watercolor-paper_2k_color.jpg", (1024, 1024))
meshy_low = gaussian_filter(meshy_rgb, (12, 12, 0))
save("meshy-color.webp", BASE + (meshy_low - meshy_low.mean(axis=(0, 1))) * .12)
meshy_rough = np.asarray(Image.open(MESHY / "rough-watercolor-paper_2k_roughness.jpg").convert("L").resize((1024, 1024)), dtype=np.float64) / 255
save("meshy-roughness.webp", np.clip(.74 + (meshy_rough - meshy_rough.mean()) * .25, .60, .88) * 255, True)

metadata = {
    "estimated": {"source": str(REFERENCE.relative_to(ROOT)),
        "sha256": hashlib.sha256(REFERENCE.read_bytes()).hexdigest(),
        "method": "regularized small-slope shape-from-shading; Fourier directional integration",
        "assumedLightImageCoordinates": light.tolist(), "coverageMeters": [.21, .294],
        "heightPercentile1To99Meters": .00016, "rmsSlope": rms,
        "limitations": "single-image estimate, ambiguous height and reflectance; authoring scale, not measurement"},
    "meshy": {"source": "https://www.meshy.ai/textures/paper/rough-watercolor-paper",
        "license": "CC0-1.0", "generatedBy": "Meshy AI", "coverageMeters": [.25, .25],
        "normalSha256": hashlib.sha256(meshy_normal_path.read_bytes()).hexdigest(),
        "rmsSlope": float(np.sqrt(np.mean(sx * sx + sy * sy))),
        "processing": "normal tilt removed; top-origin UV orientation; base colour shading suppressed; roughness recentered"},
    "convention": "top-origin UVs, flipY=false, tangent normals (-dH/dImageX,-dH/dImageY,+1)",
    "assets": {p.name: p.stat().st_size for p in OUT.iterdir() if p.suffix in [".webp", ".png"]},
}
(OUT / "provenance.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf8")
print(json.dumps(metadata, ensure_ascii=False))
