"""
Batch-generate game SFX and Special Room ambience loops for Clay Alchemist Dungeon
via VoiceStudio's MOSS-SoundEffect-v2.0 backend (/api/sfx/generate), post-process
with ffmpeg (leading-silence trim for zero-latency one-shots, peak normalization,
seamless equal-power loop crossfade for ambience beds, Ogg/Opus encoding), and
write public/audio/sfx/manifest.json + docs/SFX_CLIPS.md.

Resumable: skips clips that already exist on disk unless --force is passed.
"""
import argparse
import hashlib
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_PATH = os.path.join(ROOT, "scripts", "sfx_catalog.json")
SFX_ROOT = os.path.join(ROOT, "public", "audio", "sfx")
MANIFEST_PATH = os.path.join(SFX_ROOT, "manifest.json")
DOCS_PATH = os.path.join(ROOT, "docs", "SFX_CLIPS.md")

BASE_URL = os.environ.get("VOICESTUDIO_URL", "https://shadow-0pedk9ic.tailc4d35f.ts.net").rstrip("/")
API_KEY = os.environ.get("OMNIVOICE_API_KEY", "")


def api_headers(json_body=False):
    h = {}
    if API_KEY:
        h["Authorization"] = f"Bearer {API_KEY}"
    if json_body:
        h["Content-Type"] = "application/json"
    return h


def http_json(path, method="GET", payload=None, timeout=180):
    url = f"{BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=api_headers(payload is not None), method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_bytes(url_or_path, timeout=60):
    url = url_or_path if url_or_path.startswith("http") else f"{BASE_URL}{url_or_path}"
    req = urllib.request.Request(url, headers=api_headers(False), method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def wait_for_sfx_ready(poll_s=10, max_wait_s=900):
    t0 = time.time()
    while True:
        status = http_json("/api/sfx/status", timeout=15)
        if status.get("available"):
            print(f"[SFX] Ready: {status.get('engine_id')} ({status.get('model_repo')})", flush=True)
            return status
        elapsed = int(time.time() - t0)
        if elapsed > max_wait_s:
            raise RuntimeError(f"Timed out waiting for SFX engine: {status}")
        try:
            inst = http_json("/models/install/status", timeout=15)
            jobs = inst.get("jobs") or []
            if jobs:
                j = jobs[0]
                done = j.get("bytes_done", 0)
                total = max(1, j.get("total_bytes", 1))
                pct = 100.0 * done / total
                rate_mb = (j.get("rate") or 0) / (1024 * 1024)
                print(
                    f"[SFX] Installing ({j.get('state')}): {pct:.1f}% "
                    f"({done/1e9:.2f}/{total/1e9:.2f} GB, {rate_mb:.1f} MB/s)",
                    flush=True,
                )
            else:
                print(f"[SFX] Waiting for engine ({status.get('reason')})... {elapsed}s", flush=True)
        except Exception:
            print(f"[SFX] Waiting... {elapsed}s", flush=True)
        time.sleep(poll_s)


def deterministic_seed(clip_id, variant_idx):
    h = hashlib.sha256(f"clay-alchemist-sfx:{clip_id}:{variant_idx}".encode("utf-8")).digest()
    return int.from_bytes(h[:4], "big") % 2147483647


def run_ffmpeg(args):
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"] + args
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {proc.stderr.strip()}")


def read_wav_mono_or_stereo(wav_path):
    with wave.open(wav_path, "rb") as w:
        ch = w.getnchannels()
        sr = w.getframerate()
        sw = w.getsampwidth()
        frames = w.readframes(w.getnframes())
    if sw != 2:
        raise RuntimeError(f"Expected 16-bit PCM WAV, got {sw * 8}-bit")
    total_samples = len(frames) // 2
    ints = struct.unpack(f"<{total_samples}h", frames)
    floats = [s / 32768.0 for s in ints]
    return floats, sr, ch


def write_wav_pcm16(wav_path, floats, sr, ch):
    clamped = [max(-32767, min(32767, int(round(x * 32767.0)))) for x in floats]
    raw = struct.pack(f"<{len(clamped)}h", *clamped)
    with wave.open(wav_path, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(raw)


def postprocess_oneshot(in_bytes, out_ogg_path, target_dur):
    with tempfile.TemporaryDirectory() as td:
        raw_in = os.path.join(td, "in.audio")
        wav_pcm = os.path.join(td, "pcm.wav")
        wav_out = os.path.join(td, "out.wav")
        with open(raw_in, "wb") as f:
            f.write(in_bytes)

        # Decode to 44.1kHz stereo 16-bit PCM
        run_ffmpeg(["-i", raw_in, "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", wav_pcm])
        samples, sr, ch = read_wav_mono_or_stereo(wav_pcm)
        n_frames = len(samples) // ch
        if n_frames == 0:
            raise RuntimeError("Empty audio returned from SFX engine")

        # Measure peak
        peak = max(abs(x) for x in samples)
        if peak < 1e-5:
            raise RuntimeError("Silent audio returned from SFX engine")

        # Trim leading silence (threshold = -36 dB relative to peak, keep 8ms pre-roll)
        thresh_start = peak * 0.016
        start_frame = 0
        for i in range(n_frames):
            base = i * ch
            if max(abs(samples[base + c]) for c in range(ch)) >= thresh_start:
                start_frame = max(0, i - int(0.008 * sr))
                break

        # Cap to target_dur + 0.35s headroom, then trim trailing silence (-46 dB)
        max_frames = int((target_dur + 0.35) * sr)
        end_limit = min(n_frames, start_frame + max_frames)
        thresh_end = peak * 0.005
        end_frame = end_limit
        for i in range(end_limit - 1, start_frame, -1):
            base = i * ch
            if max(abs(samples[base + c]) for c in range(ch)) >= thresh_end:
                end_frame = min(end_limit, i + int(0.045 * sr))
                break

        if end_frame - start_frame < int(0.12 * sr):
            end_frame = min(n_frames, start_frame + int(target_dur * sr))

        sliced = samples[start_frame * ch : end_frame * ch]
        out_frames = len(sliced) // ch

        # Peak normalize to -1.5 dBFS (~0.84)
        cur_peak = max(abs(x) for x in sliced) or 1.0
        gain = 0.84 / cur_peak
        sliced = [max(-0.98, min(0.98, x * gain)) for x in sliced]

        # Short anti-click fades (4ms in, 30ms out)
        fade_in = min(out_frames // 6, int(0.004 * sr))
        fade_out = min(out_frames // 3, int(0.030 * sr))
        for i in range(fade_in):
            g = i / max(1, fade_in)
            for c in range(ch):
                sliced[i * ch + c] *= g
        for i in range(fade_out):
            g = 1.0 - (i / max(1, fade_out))
            idx = (out_frames - fade_out + i) * ch
            for c in range(ch):
                sliced[idx + c] *= g

        write_wav_pcm16(wav_out, sliced, sr, ch)
        os.makedirs(os.path.dirname(out_ogg_path), exist_ok=True)
        run_ffmpeg(["-i", wav_out, "-c:a", "libopus", "-b:a", "96k", "-vbr", "on", out_ogg_path])
        return round(out_frames / sr, 3)


def postprocess_loop(in_bytes, out_ogg_path, target_dur=8.0, xfade_s=1.0):
    with tempfile.TemporaryDirectory() as td:
        raw_in = os.path.join(td, "in.audio")
        wav_pcm = os.path.join(td, "pcm.wav")
        wav_out = os.path.join(td, "out.wav")
        with open(raw_in, "wb") as f:
            f.write(in_bytes)

        run_ffmpeg(["-i", raw_in, "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", wav_pcm])
        samples, sr, ch = read_wav_mono_or_stereo(wav_pcm)
        n_frames = len(samples) // ch
        xf_frames = int(xfade_s * sr)
        loop_frames = min(int(target_dur * sr), max(int(2.0 * sr), n_frames - xf_frames))

        if n_frames <= xf_frames + int(1.0 * sr):
            xf_frames = max(1, n_frames // 6)
            loop_frames = n_frames - xf_frames

        # Equal-power overlap-add of tail [loop_frames : loop_frames + xf_frames] onto head [0 : xf_frames]
        out = samples[: loop_frames * ch]
        for i in range(xf_frames):
            t = i / max(1, xf_frames - 1)
            g_head = math.sin(t * math.pi * 0.5)
            g_tail = math.cos(t * math.pi * 0.5)
            for c in range(ch):
                h_val = out[i * ch + c]
                t_val = samples[(loop_frames + i) * ch + c]
                out[i * ch + c] = h_val * g_head + t_val * g_tail

        # Gentle RMS/peak normalization for ambient beds (-4 dBFS peak ceiling)
        cur_peak = max(abs(x) for x in out) or 1.0
        gain = min(2.5, 0.63 / cur_peak)
        out = [max(-0.92, min(0.92, x * gain)) for x in out]

        write_wav_pcm16(wav_out, out, sr, ch)
        os.makedirs(os.path.dirname(out_ogg_path), exist_ok=True)
        run_ffmpeg(["-i", wav_out, "-c:a", "libopus", "-b:a", "80k", "-vbr", "on", out_ogg_path])
        return round(loop_frames / sr, 3)


def generate_one_clip(prompt, duration, seed):
    req_dur = max(1.0, min(30.0, float(duration)))
    res = http_json(
        "/api/sfx/generate",
        method="POST",
        payload={"prompt": prompt, "duration": req_dur, "seed": seed},
        timeout=240,
    )
    # Extract audio URL or audio_id from response
    audio_url = res.get("audio_url") or res.get("url")
    if not audio_url:
        aid = res.get("audio_id") or res.get("id")
        if aid:
            audio_url = f"/audio/{aid}.ogg"
    if not audio_url:
        raise RuntimeError(f"Unexpected /api/sfx/generate response: {res}")
    return download_bytes(audio_url, timeout=90), res


def probe_duration_s(path):
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        path,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode == 0 and proc.stdout.strip():
        try:
            return round(float(proc.stdout.strip()), 3)
        except ValueError:
            pass
    return 0.0


def rel_file_for(spec, variant_idx):
    group = spec["group"]
    cid = spec["id"]
    if spec.get("variants", 1) > 1:
        return f"{group}/{cid}_{variant_idx}.ogg"
    return f"{group}/{cid}.ogg"


def build_manifest_and_docs(catalog):
    manifest_clips = {}
    doc_rows = {1: [], 2: [], 3: []}
    total_files = 0
    total_bytes = 0

    for spec in catalog["clips"]:
        cid = spec["id"]
        variants = int(spec.get("variants", 1))
        existing_files = []
        file_meta = []
        for v in range(variants):
            rel = rel_file_for(spec, v)
            full = os.path.join(SFX_ROOT, rel.replace("/", os.sep))
            if os.path.isfile(full) and os.path.getsize(full) > 256:
                existing_files.append(rel)
                sz = os.path.getsize(full)
                dur = probe_duration_s(full)
                total_files += 1
                total_bytes += sz
                file_meta.append((rel, dur, sz, deterministic_seed(cid, v)))

        if existing_files:
            entry = {
                "files": existing_files,
                "group": spec["group"],
                "gain": spec.get("gain", 0.8),
                "pitchJitter": spec.get("pitchJitter", 0.04),
            }
            if spec.get("room"):
                entry["room"] = spec["room"]
            if spec.get("loop"):
                entry["loop"] = True
            manifest_clips[cid] = entry

        doc_rows[spec["phase"]].append((spec, file_meta))

    manifest = {
        "version": 1,
        "generator": "MOSS-SoundEffect-v2.0 (VoiceStudio)",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "clip_count": len(manifest_clips),
        "file_count": total_files,
        "clips": manifest_clips,
    }
    os.makedirs(SFX_ROOT, exist_ok=True)
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    # Write docs/SFX_CLIPS.md
    lines = [
        "# Clay Alchemist Dungeon — Generated SFX & Ambience Catalog",
        "",
        f"- **Generator:** `OpenMOSS-Team/MOSS-SoundEffect-v2.0` via Shadow PC VoiceStudio (`/api/sfx/generate`)",
        f"- **Format:** Ogg/Opus (`44.1 kHz` stereo, 96 kbps one-shots / 80 kbps seamless loops)",
        f"- **Manifest:** `public/audio/sfx/manifest.json`",
        f"- **Total Generated:** **{len(manifest_clips)}** logical IDs / **{total_files}** `.ogg` files ({total_bytes / 1024:.1f} KB total)",
        f"- **Engine Integration:** `ClayAudio` (`src/game/audio.js`) with automatic procedural Web Audio fallback, `SpecialRoomManager` (`src/game/specialRooms.js`), `EntityManager` (`src/game/entities.js`), and proximity ambience loop updates in `src/main.js`.",
        "",
    ]

    phase_titles = {
        1: "Phase 1 — Core Gameplay & Claymation Foley (`public/audio/sfx/core/`)",
        2: "Phase 2 — Special Rooms One-Shot SFX (`public/audio/sfx/special/`)",
        3: "Phase 3 — Special Room Ambience Loops & Boss SFX (`ambience/` & `boss/`)",
    }

    for phase in (1, 2, 3):
        lines.append(f"## {phase_titles[phase]}")
        lines.append("")
        lines.append("| Clip ID | Scope / Room | Files (Duration, Size, Seed) | Gain / Jitter | Loop | Prompt |")
        lines.append("| :--- | :--- | :--- | :--- | :--- | :--- |")
        for spec, file_meta in doc_rows[phase]:
            scope = spec.get("room") or spec["group"]
            if file_meta:
                f_str = "<br>".join(
                    f"`{rel}` ({dur:.2f}s, {sz/1024:.1f} KB, seed `{seed}`)"
                    for rel, dur, sz, seed in file_meta
                )
            else:
                f_str = "*(not generated)*"
            gj = f"`{spec.get('gain', 0.8):.2f}` / `±{int(spec.get('pitchJitter', 0)*100)}%`"
            lp = "Yes (8s xfade)" if spec.get("loop") else "No"
            prompt = spec["prompt"].replace("|", "\\|")
            lines.append(f"| `{spec['id']}` | `{scope}` | {f_str} | {gj} | {lp} | {prompt} |")
        lines.append("")

    os.makedirs(os.path.dirname(DOCS_PATH), exist_ok=True)
    with open(DOCS_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"[Manifest] Wrote {MANIFEST_PATH} ({len(manifest_clips)} IDs, {total_files} files) & {DOCS_PATH}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Generate SFX clips via VoiceStudio MOSS-SoundEffect")
    parser.add_argument("--phase", default="all", choices=["1", "2", "3", "all"])
    parser.add_argument("--only", default=None, help="Generate only this clip id")
    parser.add_argument("--force", action="store_true", help="Regenerate even if file exists")
    parser.add_argument("--wait-install", action="store_true", help="Wait for model install before starting")
    parser.add_argument("--manifest-only", action="store_true", help="Only rebuild manifest.json and docs/SFX_CLIPS.md")
    args = parser.parse_args()

    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    if args.manifest_only:
        build_manifest_and_docs(catalog)
        return

    if args.wait_install:
        wait_for_sfx_ready()

    targets = []
    for spec in catalog["clips"]:
        if args.only and spec["id"] != args.only:
            continue
        if args.phase != "all" and str(spec["phase"]) != args.phase:
            continue
        targets.append(spec)

    print(f"[SFX] Phase={args.phase} | {len(targets)} logical clips queued", flush=True)
    done_count = 0
    fail_count = 0

    for spec in targets:
        cid = spec["id"]
        variants = int(spec.get("variants", 1))
        is_loop = bool(spec.get("loop", False))
        target_dur = float(spec.get("duration", 1.5))
        # Generate slightly longer audio for loops so we have clean 1.0s overlap-add crossfade tail
        gen_dur = (target_dur + 1.2) if is_loop else max(1.0, target_dur + 0.3)

        for v in range(variants):
            rel = rel_file_for(spec, v)
            out_path = os.path.join(SFX_ROOT, rel.replace("/", os.sep))
            if not args.force and os.path.isfile(out_path) and os.path.getsize(out_path) > 256:
                print(f"  [SKIP] {rel} (exists)", flush=True)
                continue

            seed = deterministic_seed(cid, v)
            t0 = time.time()
            try:
                raw_bytes, meta = generate_one_clip(spec["prompt"], gen_dur, seed)
                if is_loop:
                    final_dur = postprocess_loop(raw_bytes, out_path, target_dur=target_dur, xfade_s=1.0)
                else:
                    final_dur = postprocess_oneshot(raw_bytes, out_path, target_dur=target_dur)
                sz = os.path.getsize(out_path)
                elapsed = time.time() - t0
                done_count += 1
                print(
                    f"  [OK] {rel} -> {final_dur:.2f}s ({sz/1024:.1f} KB, seed={seed}, {elapsed:.1f}s)",
                    flush=True,
                )
            except Exception as exc:
                fail_count += 1
                print(f"  [ERR] {rel}: {exc}", flush=True)

        # Keep manifest & docs updated incrementally after each logical clip
        build_manifest_and_docs(catalog)

    print(f"[SFX] Finished Phase={args.phase}: generated={done_count}, errors={fail_count}", flush=True)
    if fail_count > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
