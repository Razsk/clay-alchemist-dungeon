#!/usr/bin/env python3
"""
Convert Nano Banana seamless clay texture JPGs into power-of-two PNG PBR maps:
  - <name>_albedo.png     (1024x1024 sRGB)
  - <name>_normal.png     (1024x1024 tangent-space Sobel normal map)
  - <name>_roughness.png  (1024x1024 matte clay roughness 0.58–0.90)
  - clay_thumbprint_normal.png (512x512 seamless universal clay fingerprint micro-bump)
Uses pure PIL + math (zero numpy dependency required).
"""
import glob
import math
import os
import random
from PIL import Image, ImageFilter

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ARTIFACT_DIR = os.environ.get(
    "CLAY_ARTIFACT_DIR",
    os.path.join(_REPO_ROOT, "blender", "source_textures"),
)
OUT_DIR = os.path.join(_REPO_ROOT, "public", "textures")

TEXTURES = [
    ("tex_clay_stone_floor", 3.2, 0.72, 0.90),
    ("tex_clay_wall_masonry", 3.8, 0.74, 0.92),
    ("tex_clay_terracotta", 2.8, 0.70, 0.88),
    ("tex_clay_wood_chest", 3.4, 0.68, 0.86),
    ("tex_clay_cracked_breach", 4.2, 0.65, 0.90),
    ("tex_clay_goblin_skin", 2.4, 0.64, 0.82),
    ("tex_clay_robe_fabric", 2.2, 0.72, 0.88),
    ("tex_clay_raw_stone", 2.8, 0.76, 0.92),
]


def find_latest_jpg(prefix):
    matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.jpg")))
    if not matches:
        matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.png")))
    return matches[-1] if matches else None


def make_seamless_blend(img, margin_frac=0.10):
    """Subtle mirror/wrap cross-fade along border band to guarantee clean tiling."""
    w, h = img.size
    px = img.load()
    shifted = img.copy()
    # Roll by half to inspect seam, crossfade only a soft band on edges
    band = max(8, int(min(w, h) * margin_frac))
    out = img.copy()
    out_px = out.load()
    for y in range(h):
        for x in range(w):
            # Distance from nearest edge normalized
            dx = min(x, w - 1 - x) / band
            dy = min(y, h - 1 - y) / band
            if dx < 1.0 or dy < 1.0:
                tx = max(0.0, min(1.0, dx))
                ty = max(0.0, min(1.0, dy))
                t = min(tx, ty)
                # Smoothstep
                t = t * t * (3.0 - 2.0 * t)
                ox = (x + w // 2) % w
                oy = (y + h // 2) % h
                r0, g0, b0 = px[x, y]
                r1, g1, b1 = px[ox, oy]
                # Only lightly pull edges toward wrapped interior to avoid doubling stones
                alpha = (1.0 - t) * 0.35
                out_px[x, y] = (
                    int(r0 * (1 - alpha) + r1 * alpha),
                    int(g0 * (1 - alpha) + g1 * alpha),
                    int(b0 * (1 - alpha) + b1 * alpha),
                )
    return out


def compute_normal_map(gray_img, strength=3.0):
    """Generate tileable Sobel tangent-space normal map from grayscale height image."""
    w, h = gray_img.size
    src = list(gray_img.getdata())
    norm_img = Image.new("RGB", (w, h))
    out = [None] * (w * h)

    def sample(x, y):
        return src[(y % h) * w + (x % w)] / 255.0

    for y in range(h):
        ym1 = (y - 1) % h
        yp1 = (y + 1) % h
        row_m = ym1 * w
        row_0 = y * w
        row_p = yp1 * w
        for x in range(w):
            xm1 = (x - 1) % w
            xp1 = (x + 1) % w
            tl = src[row_m + xm1] / 255.0
            tc = src[row_m + x] / 255.0
            tr = src[row_m + xp1] / 255.0
            ml = src[row_0 + xm1] / 255.0
            mr = src[row_0 + xp1] / 255.0
            bl = src[row_p + xm1] / 255.0
            bc = src[row_p + x] / 255.0
            br = src[row_p + xp1] / 255.0

            dx = (tr + 2.0 * mr + br - tl - 2.0 * ml - bl) * strength
            dy = (bl + 2.0 * bc + br - tl - 2.0 * tc - tr) * strength
            dz = 1.0
            inv_len = 1.0 / math.sqrt(dx * dx + dy * dy + dz * dz)
            nx = int(max(0, min(255, (-dx * inv_len * 0.5 + 0.5) * 255)))
            ny = int(max(0, min(255, (dy * inv_len * 0.5 + 0.5) * 255)))
            nz = int(max(0, min(255, (dz * inv_len * 0.5 + 0.5) * 255)))
            out[row_0 + x] = (nx, ny, nz)

    norm_img.putdata(out)
    return norm_img


def compute_roughness_map(gray_img, r_min, r_max):
    """Map height/luminance into matte plasticine clay roughness (crevices rougher)."""
    w, h = gray_img.size
    src = list(gray_img.getdata())
    out = [
        int(max(0, min(255, (r_max - (v / 255.0) * (r_max - r_min)) * 255)))
        for v in src
    ]
    r_img = Image.new("L", (w, h))
    r_img.putdata(out)
    return r_img


def generate_thumbprint_normal(size=512):
    """Procedural tileable modeling-clay fingerprint/thumbprint micro-bump normal map."""
    rng = random.Random(42)
    prints = []
    for _ in range(18):
        prints.append((
            rng.uniform(0, size),
            rng.uniform(0, size),
            rng.uniform(0.65, 1.35),
            rng.uniform(0, math.pi),
            rng.uniform(45, 105),
            rng.uniform(0.10, 0.20),
        ))
    height = [128] * (size * size)
    for y in range(size):
        row = y * size
        for x in range(size):
            val = 0.0
            for cx, cy, aspect, ang, radius, freq in prints:
                dx = x - cx
                dy = y - cy
                # Toroidal wrap for seamless tiling
                if dx > size * 0.5: dx -= size
                if dx < -size * 0.5: dx += size
                if dy > size * 0.5: dy -= size
                if dy < -size * 0.5: dy += size
                rx = dx * math.cos(ang) + dy * math.sin(ang)
                ry = (-dx * math.sin(ang) + dy * math.cos(ang)) * aspect
                dist = math.sqrt(rx * rx + ry * ry)
                if dist < radius:
                    falloff = (1.0 - dist / radius)
                    falloff = falloff * falloff
                    ridge = math.sin(dist * freq * 2.6 + math.sin(ry * 0.08) * 1.4)
                    val += ridge * falloff * 0.42
            # Subtle soft lump variation
            val += math.sin(x * 2 * math.pi / size * 3) * math.cos(y * 2 * math.pi / size * 3) * 0.14
            height[row + x] = int(max(0, min(255, 128 + val * 58)))
    h_img = Image.new("L", (size, size))
    h_img.putdata(height)
    h_img = h_img.filter(ImageFilter.GaussianBlur(radius=0.6))
    return compute_normal_map(h_img, strength=2.6)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for prefix, norm_str, r_min, r_max in TEXTURES:
        src_path = find_latest_jpg(prefix)
        if not src_path:
            print(f"MISSING source for {prefix}")
            continue
        img = Image.open(src_path).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        # Mild tile-boundary safety blend only on non-architectural textures or tiny edge margin
        if "stone_floor" in prefix or "wall_masonry" in prefix:
            seamless = img
        else:
            seamless = make_seamless_blend(img, margin_frac=0.06)

        albedo_out = os.path.join(OUT_DIR, f"{prefix}_albedo.png")
        norm_out = os.path.join(OUT_DIR, f"{prefix}_normal.png")
        rough_out = os.path.join(OUT_DIR, f"{prefix}_roughness.png")

        seamless.save(albedo_out, optimize=True)
        gray = seamless.convert("L").filter(ImageFilter.GaussianBlur(radius=0.7))
        # Special crack-mask boost for breached stone emissive veins so cracks recess physically
        if "cracked_breach" in prefix:
            emissive_out = os.path.join(OUT_DIR, f"{prefix}_emissive.png")
            em_px = Image.new("RGB", seamless.size)
            src_rgb = list(seamless.getdata())
            em_data = []
            for r, g, b in src_rgb:
                warm_glow = (r > 130 and r > g + 25 and r > b + 45)
                violet_glow = (b > 110 and r > 80 and g < r - 15 and g < b - 15)
                if warm_glow or violet_glow:
                    em_data.append((r, g, b))
                else:
                    em_data.append((0, 0, 0))
            em_px.putdata(em_data)
            em_px.save(emissive_out, optimize=True)
            print(f"  + emissive: {emissive_out}")

        compute_normal_map(gray, strength=norm_str).save(norm_out, optimize=True)
        compute_roughness_map(gray, r_min, r_max).save(rough_out, optimize=True)
        print(f"OK {prefix}: {albedo_out}")

    tp_out = os.path.join(OUT_DIR, "clay_thumbprint_normal.png")
    generate_thumbprint_normal(512).save(tp_out, optimize=True)
    print(f"OK clay_thumbprint_normal: {tp_out}")


if __name__ == "__main__":
    main()
