"""
Encodes the final 30.00-second 1280x720 24fps H.264 MP4 + AAC 48kHz stereo trailer
via Blender 5.2.3 LTS Video Sequence Editor (VSE).
Writes `trailer/clay_alchemist_trailer_30s.mp4` and copies it to `public/trailer.mp4`.
"""
import os
import shutil
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
FINAL_DIR = os.path.join(REPO_ROOT, "trailer", "frames", "final")
WAV_PATH = os.path.join(REPO_ROOT, "trailer", "audio", "master_mix_30s.wav")
OUT_MP4 = os.path.join(REPO_ROOT, "trailer", "clay_alchemist_trailer_30s.mp4")
PUBLIC_MP4 = os.path.join(REPO_ROOT, "public", "trailer.mp4")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = 1
    scene.frame_end = 720
    scene.render.use_sequencer = True
    scene.view_settings.view_transform = "Standard"

    # Configure MP4 (H.264 + AAC stereo) — handle Blender 5.x media_type if present
    img_set = scene.render.image_settings
    if hasattr(img_set, "media_type"):
        try:
            img_set.media_type = "VIDEO"
        except Exception:
            pass
    img_set.file_format = "FFMPEG"
    ff = scene.render.ffmpeg
    ff.format = "MPEG4"
    ff.codec = "H264"
    ff.constant_rate_factor = "HIGH"
    ff.ffmpeg_preset = "GOOD"
    ff.audio_codec = "AAC"
    ff.audio_bitrate = 192
    ff.audio_channels = "STEREO"
    ff.audio_mixrate = 48000
    scene.render.filepath = OUT_MP4

    scene.sequence_editor_create()
    se = scene.sequence_editor
    strips = se.strips if hasattr(se, "strips") else se.sequences

    # Channel 1: PNG image sequence (720 frames @ 24fps = 30.00s)
    files = sorted(f for f in os.listdir(FINAL_DIR) if f.endswith(".png"))
    if len(files) < 720:
        raise RuntimeError(f"Expected 720 final frames in {FINAL_DIR}, found {len(files)}")

    img_strip = strips.new_image(
        name="TrailerVideo",
        filepath=os.path.join(FINAL_DIR, files[0]),
        channel=1,
        frame_start=1,
    )
    for fname in files[1:]:
        img_strip.elements.append(fname)

    # Channel 2: Master 30s stereo WAV audio mix
    strips.new_sound(
        name="TrailerAudio",
        filepath=WAV_PATH,
        channel=2,
        frame_start=1,
    )

    print(f"Encoding {len(files)} frames + audio -> {OUT_MP4} ...", flush=True)
    bpy.ops.render.render(animation=True)
    if not os.path.exists(OUT_MP4):
        raise RuntimeError(f"Output MP4 missing: {OUT_MP4}")

    shutil.copyfile(OUT_MP4, PUBLIC_MP4)
    print(f"OK TRAILER_MP4={OUT_MP4} ({os.path.getsize(OUT_MP4)/1024/1024:.2f} MB)", flush=True)
    print(f"OK PUBLIC_MP4={PUBLIC_MP4} ({os.path.getsize(PUBLIC_MP4)/1024/1024:.2f} MB)", flush=True)


if __name__ == "__main__":
    main()
