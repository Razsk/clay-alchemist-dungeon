"""
Generates Shots 4 & 6 (Ken Burns + live UI + Title Card) and composites all 6 shots
into a unified 720-frame @ 24fps (exact 30.00s) cinema letterboxed sequence:
  `trailer/frames/final/frame_0001.png .. frame_0720.png`
with smooth crossfades, amber blast flash cuts, and crisp clay-styled feature captions.
"""
import json
import math
import os
import shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FRAMES_ROOT = os.path.join(ROOT, "trailer", "frames")
FINAL_DIR = os.path.join(FRAMES_ROOT, "final")
TIMINGS_PATH = os.path.join(ROOT, "trailer", "shot_timings.json")

W, H = 1280, 720
FPS = 24
BAR_H = 52


def load_font(size, bold=True):
    candidates = [
        r"C:\Windows\Fonts\trebucbd.ttf" if bold else r"C:\Windows\Fonts\trebuc.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


FONT_TITLE = load_font(68, True)
FONT_SUB = load_font(26, True)
FONT_BADGE = load_font(20, True)
FONT_CAP = load_font(22, True)
FONT_SMALL = load_font(18, False)


def cover_crop(img, zoom=1.0, pan_x=0.5, pan_y=0.5):
    iw, ih = img.size
    target_ar = W / H
    src_ar = iw / ih
    if src_ar > target_ar:
        cw = ih * target_ar
        ch = ih
    else:
        cw = iw
        ch = iw / target_ar
    cw /= zoom
    ch /= zoom
    cx = cw * 0.5 + (iw - cw) * pan_x
    cy = ch * 0.5 + (ih - ch) * pan_y
    x0 = max(0, min(iw - cw, cx - cw * 0.5))
    y0 = max(0, min(ih - ch, cy - ch * 0.5))
    return img.crop((int(x0), int(y0), int(x0 + cw), int(y0 + ch))).resize((W, H), Image.Resampling.LANCZOS)


def draw_pill_caption(img, text, sub=None, alpha=1.0, pos="bottom-left"):
    if alpha <= 0.02:
        return img
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    bbox = d.textbbox((0, 0), text, font=FONT_CAP)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    sw = 0
    if sub:
        sb = d.textbbox((0, 0), sub, font=FONT_SMALL)
        sw = sb[2] - sb[0]
    pw = max(tw, sw) + 46
    ph = th + (28 if sub else 0) + 22
    px = 46 if pos == "bottom-left" else (W - pw) // 2
    py = H - BAR_H - ph - 22
    a_bg = int(222 * alpha)
    a_bd = int(210 * alpha)
    a_tx = int(255 * alpha)
    # Warm clay pill backdrop
    d.rounded_rectangle((px, py, px + pw, py + ph), radius=14, fill=(32, 25, 36, a_bg), outline=(245, 182, 92, a_bd), width=2)
    # Accent bar
    d.rounded_rectangle((px + 10, py + 11, px + 16, py + ph - 11), radius=3, fill=(255, 146, 36, a_tx))
    d.text((px + 28, py + 9), text, font=FONT_CAP, fill=(255, 232, 188, a_tx))
    if sub:
        d.text((px + 28, py + 14 + th + 4), sub, font=FONT_SMALL, fill=(210, 198, 220, int(235 * alpha)))
    return Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")


def apply_letterbox(img):
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W, BAR_H), fill=(12, 10, 16))
    d.rectangle((0, H - BAR_H, W, H), fill=(12, 10, 16))
    return img


def generate_shot_4():
    """15.0-20.5s (132 frames): Showcase of 4 3D reagents, Nano Banana target, & live crafting UI."""
    out_dir = os.path.join(FRAMES_ROOT, "shot_4")
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir, exist_ok=True)

    img_reagents = Image.open(os.path.join(ROOT, "public", "progress", "reagents_3d_showcase.png")).convert("RGB")
    img_target = Image.open(os.path.join(ROOT, "public", "progress", "nano_banana_target_iter4.jpg")).convert("RGB")
    # Optionally include live Alchemy Station / Recipes captures via environment variables
    alchemy_shot_path = os.environ.get("TRAILER_ALCHEMY_SHOT", "")
    recipes_shot_path = os.environ.get("TRAILER_RECIPES_SHOT", "")
    img_alchemy = Image.open(alchemy_shot_path).convert("RGB") if alchemy_shot_path and os.path.exists(alchemy_shot_path) else img_target
    img_recipes = Image.open(recipes_shot_path).convert("RGB") if recipes_shot_path and os.path.exists(recipes_shot_path) else img_reagents

    n_frames = 132
    for i in range(n_frames):
        t = i / (n_frames - 1)
        if t < 0.34:
            u = t / 0.34
            fr = cover_crop(img_reagents, zoom=1.04 + u * 0.14, pan_x=0.18 + u * 0.64, pan_y=0.50)
            fr = draw_pill_caption(fr, "4 HAND-SCULPTED 3D REAGENTS", "Brimstone Sulfur • Glow-Moss • Iron Scrap • Aether Shard", alpha=min(1.0, u * 4.0))
        elif t < 0.68:
            u = (t - 0.34) / 0.34
            fr = cover_crop(img_alchemy, zoom=1.02 + u * 0.08, pan_x=0.5, pan_y=0.48)
            if u < 0.16:
                prev = cover_crop(img_reagents, zoom=1.18, pan_x=0.82, pan_y=0.50)
                fr = Image.blend(prev, fr, u / 0.16)
            fr = draw_pill_caption(fr, "8 DIVERSE CRAFTING RECIPES", "Trap Ward Kits • Gas Clouds • Kiln Overcharge Buff", alpha=min(1.0, u * 4.0))
        else:
            u = (t - 0.68) / 0.32
            fr = cover_crop(img_recipes, zoom=1.03 + u * 0.09, pan_x=0.5, pan_y=0.48)
            if u < 0.16:
                prev = cover_crop(img_alchemy, zoom=1.10, pan_x=0.5, pan_y=0.48)
                fr = Image.blend(prev, fr, u / 0.16)
            fr = draw_pill_caption(fr, "PROCEDURAL WFC DUNGEONS", "Seeded Floors • Live 3D Recipe Book • Dynamic Cutaway Walls", alpha=min(1.0, u * 4.0))
        fr.save(os.path.join(out_dir, f"frame_{i + 1:04d}.png"))
    print(f"[shot_4] generated {n_frames} frames", flush=True)


def generate_shot_6():
    """25.5-30.0s (108 frames): Glowing fade into sculpted Clay Alchemist Dungeon title card."""
    out_dir = os.path.join(FRAMES_ROOT, "shot_6")
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir, exist_ok=True)

    bg_src = Image.open(os.path.join(ROOT, "public", "progress", "nano_banana_target_iter4.jpg")).convert("RGB")
    bg_blur = bg_src.filter(ImageFilter.GaussianBlur(radius=6))

    # Load 4 transparent 3D reagent icons to flank the title card
    icons = []
    for name in ("reagent_sulfur", "reagent_moss", "reagent_iron", "reagent_aether"):
        p = os.path.join(ROOT, "public", "icons", f"{name}.png")
        if os.path.exists(p):
            icons.append(Image.open(p).convert("RGBA").resize((76, 76), Image.Resampling.LANCZOS))

    n_frames = 108
    for i in range(n_frames):
        t = i / (n_frames - 1)
        fr = cover_crop(bg_blur, zoom=1.08 + t * 0.08, pan_x=0.5, pan_y=0.48).convert("RGBA")
        # Deep indigo twilight vignette
        tint = Image.new("RGBA", (W, H), (14, 11, 22, int(172 + 40 * min(1.0, t * 2.0))))
        fr = Image.alpha_composite(fr, tint)

        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)

        # Smooth pop-in
        pop = min(1.0, t / 0.22)
        ease = 1 - (1 - pop) ** 3
        a_main = int(255 * ease)
        y_off = int((1 - ease) * 28)

        # Top badge
        badge = "HAND-SCULPTED STOP-MOTION ACTION"
        bb = d.textbbox((0, 0), badge, font=FONT_BADGE)
        bw = bb[2] - bb[0] + 38
        bx = (W - bw) // 2
        by = 178 + y_off
        d.rounded_rectangle((bx, by, bx + bw, by + 38), radius=19, fill=(255, 140, 36, int(52 * ease)), outline=(255, 178, 86, int(210 * ease)), width=2)
        d.text(((W - (bb[2] - bb[0])) // 2, by + 7), badge, font=FONT_BADGE, fill=(255, 212, 138, a_main))

        # Main Title with chunky embossed shadow
        title = "CLAY ALCHEMIST DUNGEON"
        tb = d.textbbox((0, 0), title, font=FONT_TITLE)
        tx = (W - (tb[2] - tb[0])) // 2
        ty = 250 + y_off
        d.text((tx + 5, ty + 6), title, font=FONT_TITLE, fill=(10, 6, 14, int(235 * ease)))
        d.text((tx + 2, ty + 3), title, font=FONT_TITLE, fill=(120, 48, 12, int(210 * ease)))
        d.text((tx, ty), title, font=FONT_TITLE, fill=(255, 210, 112, a_main))

        # Tagline
        sub = "SCULPT   •   BREW   •   DETONATE"
        sub_ease = max(0.0, min(1.0, (t - 0.16) / 0.22))
        sb = d.textbbox((0, 0), sub, font=FONT_SUB)
        d.text(((W - (sb[2] - sb[0])) // 2 + 2, 355), sub, font=FONT_SUB, fill=(0, 0, 0, int(190 * sub_ease)))
        d.text(((W - (sb[2] - sb[0])) // 2, 353), sub, font=FONT_SUB, fill=(255, 166, 78, int(255 * sub_ease)))

        # 4 sculpted 3D reagent icons row
        if icons:
            row_a = max(0.0, min(1.0, (t - 0.22) / 0.24))
            gap = 96
            x0 = W // 2 - (len(icons) - 1) * gap // 2
            for idx, ic in enumerate(icons):
                bob = int(math.sin(t * 9.0 + idx * 1.1) * 5)
                ic_copy = ic.copy()
                if row_a < 1.0:
                    r, g, b, a = ic_copy.split()
                    a = a.point(lambda p: int(p * row_a))
                    ic_copy.putalpha(a)
                ov.alpha_composite(ic_copy, (x0 + idx * gap - 38, 422 + bob))

        # Bottom CTA strip
        cta = "48 Blender 3D Assets   •   WFC Dungeons   •   Play Now in Browser!"
        cb = d.textbbox((0, 0), cta, font=FONT_CAP)
        ca = max(0.0, min(1.0, (t - 0.30) / 0.25))
        d.text(((W - (cb[2] - cb[0])) // 2, 535), cta, font=FONT_CAP, fill=(235, 224, 245, int(235 * ca)))

        fr = Image.alpha_composite(fr, ov).convert("RGB")
        # Gentle fade out on last 0.45s
        if t > 0.90:
            fade = max(0.0, 1.0 - (t - 0.90) / 0.10)
            arr = (np.asarray(fr, dtype=np.float32) * fade).astype(np.uint8)
            fr = Image.fromarray(arr)
        fr.save(os.path.join(out_dir, f"frame_{i + 1:04d}.png"))
    print(f"[shot_6] generated {n_frames} frames", flush=True)


def assemble_final():
    if os.path.exists(FINAL_DIR):
        shutil.rmtree(FINAL_DIR)
    os.makedirs(FINAL_DIR, exist_ok=True)

    captions = {
        "shot_1": ("HAND-SCULPTED CLAY DUNGEON", "Every brick molded in Blender • Every wall destructible"),
        "shot_2": ("WALL-BOUNCE • GAS • FRIENDLY FIRE", "Lob flasks over cover • Ignite toxic clouds • Watch your blast ring!"),
        "shot_3": ("4 TRAPS • LONE THIEF • HOLLOW CHESTS", "Spikes • Flame • Goo • Pentagram 5s Root • Gold-stuffed chests!"),
        "shot_5": ("DEMOLISH ENTIRE ROOMS!", "Breach secret vaults • Shatter Load-Bearing Keystones"),
    }

    with open(TIMINGS_PATH, "r", encoding="utf-8") as f:
        timings = json.load(f)

    # Read shot sequences with transitions
    global_idx = 0
    prev_last = None
    for s_idx, sh in enumerate(timings["shots"]):
        sid = sh["id"]
        sdir = os.path.join(FRAMES_ROOT, sid)
        n = sh["frames"]
        cap = captions.get(sid)
        is_flash = sid in ("shot_5", "shot_6")

        for i in range(n):
            p = os.path.join(sdir, f"frame_{i + 1:04d}.png")
            img = Image.open(p).convert("RGB")
            if cap:
                # Fade caption in quickly and out cleanly near shot end
                a = min(1.0, i / 12.0, (n - 1 - i) / 14.0)
                img = draw_pill_caption(img, cap[0], cap[1], alpha=a)

            # Transition from previous shot (6-frame flash cut or crossfade)
            if prev_last is not None and i < 8:
                u = (i + 1) / 8.0
                if is_flash:
                    flash = Image.new("RGB", (W, H), (255, 198, 108) if sid == "shot_5" else (255, 224, 150))
                    img = Image.blend(flash, img, min(1.0, u * 1.15))
                else:
                    img = Image.blend(prev_last, img, u)

            if sid != "shot_6":
                img = apply_letterbox(img)

            # Opening fade-in from black
            if s_idx == 0 and i < 10:
                f = (i + 1) / 10.0
                img = Image.fromarray((np.asarray(img, dtype=np.float32) * f).astype(np.uint8))

            global_idx += 1
            out_p = os.path.join(FINAL_DIR, f"frame_{global_idx:04d}.png")
            img.save(out_p)
            if i == n - 1:
                prev_last = img.copy()

    print(f"OK FINAL_SEQUENCE total={global_idx} frames ({global_idx / FPS:.2f}s) -> {FINAL_DIR}", flush=True)


if __name__ == "__main__":
    generate_shot_4()
    generate_shot_6()
    assemble_final()
